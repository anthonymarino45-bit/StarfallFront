// Destruction: cover that chips away, walls and houses that cave in, towers that topple, and the rubble left behind.
import * as THREE from 'three';
import { G, rand, clamp, V, groundAt, patchNav } from './core.js';
import { BRK } from './props.js';
import { hurt, explode } from './agents.js';
import { fx } from './fx.js';
import { sfx } from './audio.js';
import { hud } from './hud.js';
const N = 260, bits = []; let im, bi = 0; const falls = [], _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = V(), _s = V(), _c = new THREE.Color(), _ax = V();
function chunks() {
  if (im) return; const g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * 1.1, p.getY(i) * .62, p.getZ(i) * .85); g.computeVertexNormals(); im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: .95 }), N); im.frustumCulled = false; im.castShadow = im.receiveShadow = true; _m.makeScale(0, 0, 0); for (let i = 0; i < N; i++) { im.setMatrixAt(i, _m); im.setColorAt(i, _c.set(0xffffff)); } G.scene.add(im);
}
/** Throws a lump of rubble, which stays where it lands. */
export function lump(x, y, z, s, col, k = 1) { chunks(); const i = bi++ % N; bits[i] = { x, y, z, s, vx: rand(-5, 5) * k, vy: rand(2, 7) * k, vz: rand(-5, 5) * k, rx: rand(0, 6), ry: rand(0, 6), w: rand(-7, 7), w2: rand(-7, 7), sq: rand(.6, 1.1), on: true, n: 0 }; im.setColorAt(i, _c.set(col).multiplyScalar(rand(.6, 1))); im.instanceColor.needsUpdate = true; }
const NONE = new THREE.Matrix4().makeScale(0, 0, 0), flows = () => [...G.level.flow.flat(), ...G.level.vflow];
/** Average colour of a thing, for its rubble. */
function tint(t) { if (t.col) return t.col; const c = new THREE.Color(.4, .37, .34); for (const [m, l] of t.tri) { const a = m.geometry.attributes.color; if (a && l.length) { c.setRGB(a.getX(l[0] * 3), a.getY(l[0] * 3), a.getZ(l[0] * 3)).multiplyScalar(.75); break; } } if (t.ins[0]) c.set(t.ins[0].c).multiplyScalar(.55); return t.col = c; }
/** Lifts a thing's triangles out of the merged world; returns them as a loose model standing on (x, 0, z). */
function detach(t, keep) {
  const grp = keep ? new THREE.Group() : null;
  for (const [m, l] of t.tri) {
    const G0 = m.geometry, P = G0.attributes.position, Nn = G0.attributes.normal, U = G0.attributes.uv, C = G0.attributes.color;
    if (grp) { const p = [], n = [], u = [], c = []; for (const f of l) for (let j = f * 3; j < f * 3 + 3; j++) { p.push(P.getX(j) - t.x, P.getY(j) - t.y0, P.getZ(j) - t.z); n.push(Nn.getX(j), Nn.getY(j), Nn.getZ(j)); u.push(U.getX(j), U.getY(j)); c.push(C.getX(j), C.getY(j), C.getZ(j)); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); const q = new THREE.Mesh(g, m.material); q.castShadow = q.receiveShadow = true; grp.add(q); }
    let a = 1e9, b = 0; for (const f of l) { a = Math.min(a, f * 9); b = Math.max(b, f * 9 + 9); P.array.fill(0, f * 9, f * 9 + 9); for (let j = 1; j < 9; j += 3) P.array[f * 9 + j] = -40; } P.addUpdateRange(a, b - a); P.needsUpdate = true;
  }
  for (const q of t.ins) if (q.m) { if (grp && q.m.geometry) { const o = new THREE.Mesh(q.m.geometry, q.m.material); q.m.getMatrixAt(q.i, _m); _m.decompose(o.position, o.quaternion, o.scale); o.position.x -= t.x; o.position.z -= t.z; o.userData.shared = 1; o.castShadow = true; const im1 = new THREE.InstancedMesh(q.m.geometry, q.m.material, 1); im1.setMatrixAt(0, new THREE.Matrix4().compose(o.position, o.quaternion, o.scale)); im1.setColorAt(0, _c.set(q.c)); im1.castShadow = true; im1.frustumCulled = false; im1.userData.shared = 1; grp.add(im1); } q.m.setMatrixAt(q.i, NONE); q.m.instanceMatrix.needsUpdate = true; }
  return grp;
}
/** Brings a thing down. dx, dz: which way it was pushed. */
export function bring(t, dx = 0, dz = 0, src) {
  if (t.dead || (G.net.guest && !G.net.show)) return; if (G.net.on) G.net.broke(t, dx, dz, src); t.dead = true; G.wrecked = true; for (const c of t.cols) c.off = true; const col = tint(t), H = t.y1 - t.y0, big = t.kind === 'sink' || t.kind === 'fall', far = G.camera.position.distanceTo(_p.set(t.x, 1, t.z)); const g = detach(t, big); patchNav(t.x, t.z, t.r + 2, flows()); hud.newMap();
  if (g) { const l = Math.hypot(dx, dz); if (l < .01) { const a = rand(0, 6.3); dx = Math.sin(a); dz = Math.cos(a); } else { dx /= l; dz /= l; } g.position.set(t.x, t.y0, t.z); G.scene.add(g); falls.push({ t, g, dx, dz, a: 0, w: t.kind === 'fall' ? .12 : 0, s: 0, H, src, done: false }); sfx.crumble?.({ x: t.x, z: t.z }, t.kind === 'fall' ? 1 : .8); }
  else { const n = clamp(Math.round(t.r * H * 5), 4, 12); for (let i = 0; i < n; i++) lump(t.x + rand(-t.hx, t.hx) * .8, t.y0 + rand(.2, H), t.z + rand(-t.hz, t.hz) * .8, rand(.12, .3) * Math.min(1.5, .6 + t.r * .4), col, .6); if (far < 90) for (let i = 0; i < 6; i++) fx.dust(t.x + rand(-t.hx, t.hx), t.y0 + rand(.2, H), t.z + rand(-t.hz, t.hz)); sfx.crumble?.({ x: t.x, z: t.z }, .35); }
  if (t.kind === 'boom') explode(t.x, t.y0 + .5, t.z, 5, 130, src?.alive ? src : null, .9);
  for (const q of BRK) if (!q.dead && q !== t && q.y0 > t.y0 + .3 && Math.abs(q.y0 - t.y1) < .35 && Math.hypot(q.x - t.x, q.z - t.z) < t.r) bring(q, dx, dz, src); // whatever stood on it
}
export function harm(t, dmg, dx, dz, src) {
  if (!t || t.dead || G.net.guest || t.ok === false || dmg <= 0) return; const k0 = Math.ceil(t.hp / t.max * 3); t.hp -= dmg; if (t.hp <= 0) return bring(t, dx, dz, src);
  if (Math.ceil(t.hp / t.max * 3) < k0) for (let i = 0; i < 4; i++) { lump(t.x + rand(-t.hx, t.hx), t.y0 + rand(.4, 1) * (t.y1 - t.y0), t.z + rand(-t.hz, t.hz), rand(.08, .18), tint(t), .5); fx.dust(t.x, t.y0 + 1, t.z); }
}
/** A bolt or shell striking something breakable. */
G.breakHit = (c, dmg, b) => { const t = c?.brk; if (t && t.gun) { if (G.net.on && G.net.hold(b.s, ['bh', BRK.indexOf(t), Math.round(dmg), +b.dx.toFixed(2), +b.dz.toFixed(2)])) return; harm(t, dmg * t.gun * (b.own ? 1 : .35), b.dx, b.dz, b.s); } };
/** A blast: wears down everything near it. */
G.breakBlast = (x, z, R, dmg, src) => { if (G.net.on && G.net.hold(src, ['bb', +x.toFixed(2), +z.toFixed(2), R, Math.round(dmg)])) return; for (const t of [...BRK]) { if (t.dead) continue; const d = Math.hypot(Math.max(0, Math.abs(t.x - x) - t.hx), Math.max(0, Math.abs(t.z - z) - t.hz)); if (d < R * .75) harm(t, dmg * 1.5 * (1 - d / R * .8), t.x - x, t.z - z, src); } };
/** Something huge pushing through: flattens whatever is lower than top. */
G.crush = (x, z, r, top, src) => { let n = 0; if (G.net.on) { const any = BRK.some(t => !t.dead && t.y1 < top && Math.hypot(Math.max(0, Math.abs(t.x - x) - t.hx), Math.max(0, Math.abs(t.z - z) - t.hz)) < r); if (!any) return 0; if (G.net.hold(src, ['cr', +x.toFixed(2), +z.toFixed(2), r, +top.toFixed(2)])) return 1; } for (const t of BRK) if (!t.dead && t.y1 < top && Math.hypot(Math.max(0, Math.abs(t.x - x) - t.hx), Math.max(0, Math.abs(t.z - z) - t.hz)) < r) { bring(t, t.x - x, t.z - z, src); n++; } return n; };
/** Already fallen before we joined: just take these away. */
export function wreckNow(l) { for (const i of l) { const t = BRK[i]; if (!t || t.dead) continue; t.dead = true; G.wrecked = true; for (const c of t.cols) c.off = true; detach(t, false); } if (l.length) hud.newMap(); }
/** Clears rubble when another battlefield loads. */
export function resetWreck() { for (const f of falls) { G.scene.remove(f.g); for (const o of f.g.children) if (!o.userData.shared) o.geometry.dispose(); } falls.length = 0; if (im) { for (let i = 0; i < N; i++) im.setMatrixAt(i, NONE); im.instanceMatrix.needsUpdate = true; } bits.length = 0; G.wrecked = false; }
export function updateWreck(dt) {
  let ch = false; for (let i = 0; i < bits.length; i++) { const b = bits[i]; if (!b?.on) continue; ch = true; b.vy -= 14 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.rx += b.w * dt; b.ry += b.w2 * dt; const g = groundAt(b.x, b.y, b.z) + b.s * .3; if (b.y < g) { b.y = g; b.vy *= -.28; b.vx *= .55; b.vz *= .55; b.w *= .4; b.w2 *= .4; if (++b.n > 3) b.on = false; } im.setMatrixAt(i, _m.compose(_p.set(b.x, b.y, b.z), _q.setFromEuler(_e.set(b.rx, b.ry, 0)), _s.set(b.s, b.s * b.sq, b.s))); }
  if (ch) im.instanceMatrix.needsUpdate = true;
  for (let i = falls.length - 1; i >= 0; i--) {
    const f = falls[i], t = f.t; f.s += dt;
    if (t.kind === 'fall') {
      if (!f.done) { f.w += (.25 + f.a * 1.6) * dt * Math.min(1.6, 9 / Math.max(4, f.H)); f.a += f.w * dt * 3; _ax.set(f.dz, 0, -f.dx); f.g.quaternion.setFromAxisAngle(_ax, Math.min(1.5, f.a)); if (Math.random() < dt * 20) fx.dust(t.x + rand(-t.hx, t.hx), .4, t.z + rand(-t.hz, t.hz)); if (f.a > 1.5) { f.done = true; f.s = 0; crash(f); } }
      else if (f.s > 5) { f.g.position.y -= dt * .5; if (f.s > 9) end(i); }
    } else { // caves in on itself
      const u = Math.min(1, f.s / 1.3); f.g.position.y = t.y0 - f.H * u * u * .96; f.g.rotation.set(f.dz * u * .22, 0, -f.dx * u * .22); f.g.position.x = t.x + rand(-.04, .04) * (1 - u); if (Math.random() < dt * 60) fx.dust(t.x + rand(-t.hx, t.hx) * 1.2, rand(.2, 1.4), t.z + rand(-t.hz, t.hz) * 1.2); if (!f.done && u >= 1) { f.done = true; const n = clamp(Math.round(t.r * 4), 8, 22); for (let j = 0; j < n; j++) lump(t.x + rand(-t.hx, t.hx), t.y0 + .6, t.z + rand(-t.hz, t.hz), rand(.2, .55), tint(t), .4); fx.shake = Math.max(fx.shake, clamp(.8 - G.camera.position.distanceTo(_p.set(t.x, 1, t.z)) / 40, 0, .6)); } if (f.s > 6) f.g.position.y -= dt * .3; if (f.s > 9) end(i);
    }
  }
}
function end(i) { const f = falls[i]; G.scene.remove(f.g); for (const o of f.g.children) if (!o.userData.shared) o.geometry.dispose(); falls.splice(i, 1); }
function crash(f) {
  const t = f.t, W = Math.max(1.4, t.r * .8), col = tint(t); sfx.boom({ x: t.x + f.dx * f.H * .6, z: t.z + f.dz * f.H * .6 }, clamp(f.H / 9, .3, 1)); if (f.H < 5.5 && t.r < 1) return; fx.shake = Math.max(fx.shake, clamp(1.1 - G.camera.position.distanceTo(_p.set(t.x, 1, t.z)) / 40, 0, .9));
  for (let l = 1; l < f.H; l += 1) { const x = t.x + f.dx * l, z = t.z + f.dz * l; for (let j = 0; j < 2; j++) fx.dust(x + rand(-W, W), .3, z + rand(-W, W)); if (Math.random() < .7) lump(x + rand(-W, W) * .6, .6, z + rand(-W, W) * .6, rand(.15, .45), col, .6); }
  for (const a of [...G.agents]) { if (!a.alive || a.pos.y > 4) continue; const x = a.pos.x - t.x, z = a.pos.z - t.z, l = x * f.dx + z * f.dz, w = Math.abs(x * f.dz - z * f.dx); if (l > 0 && l < f.H + .5 && w < W) hurt(a, 260, f.src?.alive && f.src.fac !== a.fac ? f.src : null, false); }
  for (const q of [...BRK]) { if (q.dead) continue; const x = q.x - t.x, z = q.z - t.z, l = x * f.dx + z * f.dz, w = Math.abs(x * f.dz - z * f.dx); if (l > 0 && l < f.H && w < W + q.r * .6) harm(q, 700, f.dx, f.dz, f.src); }
}
