// Buildings, barricades, rocks and wreckage for maps.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { M } from './textures.js';
import { loft } from './machines.js';
import { seeded, addCol, TAG } from './core.js';
/** Everything on this battlefield that can be knocked down. kind: burst (small), sink (buildings), fall (towers), boom (fuel). gun: whether rifle fire wears it away. */
export const BRK = []; export function brk(kind, hp, gun, fn) { if (TAG.cur) return fn(); const t = TAG.cur = { kind, hp, max: hp, gun, cols: [], tri: new Map(), ins: [] }; fn(); TAG.cur = null; if (!t.cols.length || t.cols.some(c => c.walk)) { for (const c of t.cols) c.brk = null; t.ok = false; return; } t.ok = true; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9; for (const c of t.cols) { const ex = Math.abs(c.c) * c.hx + Math.abs(c.s) * c.hz, ez = Math.abs(c.s) * c.hx + Math.abs(c.c) * c.hz; x0 = Math.min(x0, c.x - ex); x1 = Math.max(x1, c.x + ex); z0 = Math.min(z0, c.z - ez); z1 = Math.max(z1, c.z + ez); y0 = Math.min(y0, c.y0); y1 = Math.max(y1, c.y1); } Object.assign(t, { x: (x0 + x1) / 2, z: (z0 + z1) / 2, y0, y1, r: Math.hypot(x1 - x0, z1 - z0) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2 }); BRK.push(t); }
export const PI = Math.PI, E = PI / 2, R = () => rng(), rr = (a, b) => a + R() * (b - a), rp = a => a[Math.floor(R() * a.length)];
export let k; let rng = seeded(7341); export const useKit = (q, seed = 7341) => { k = q; rng = seeded(seed); for (const t in inst) delete inst[t]; BRK.length = 0; TAG.cur = null; };
/** Rock, stone, crystal and plant colours; each world sets its own. */
export const TINT = { bas: [0x8d857e, 0x7d7672, 0x99908a, 0x86807e], rock: [0xa58f7c, 0x8f8078, 0xb09a84], cry: [0x58b8c8, 0x74d0d4, 0x4a9ac0], quill: [0x7a3f4c, 0x8a4a3a, 0x5f3a50], peb: [0xa58f7c, 0x7d7672] };

/* ---------- instanced nature: basalt columns, stones, pebbles, quill-grass ---------- */
const inst = {}; export const put = (t, x, y, z, sx, sy, sz, ry = 0, c = 0xffffff, rx = 0, rz = 0) => { const q = { x, y, z, sx, sy, sz, ry, rx, rz, c }; (inst[t] ||= []).push(q); if (TAG.cur) TAG.cur.ins.push(q); };
const white = g => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count; g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3)); if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2)); return g; };
function stone(seed, d = 3) {
  const g = new THREE.IcosahedronGeometry(1, d); g.deleteAttribute('uv'); g.deleteAttribute('normal'); const m = mergeVertices(g, 1e-3), p = m.attributes.position, r = seeded(seed), v = new THREE.Vector3();
  const cut = [...Array(8)].map(() => [new THREE.Vector3(r() - .5, r() - .35, r() - .5).normalize(), .52 + r() * .3]);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); for (const [n, q] of cut) { const dd = v.dot(n); if (dd > q) v.addScaledVector(n, (q - dd) * .88); } const w = 1 + .05 * Math.sin(v.x * 7 + seed) * Math.sin(v.y * 9) * Math.sin(v.z * 8 + 2); p.setXYZ(i, v.x * w, Math.max(-.4, v.y * w), v.z * w); } m.computeVertexNormals(); return white(m);
}
function quills() {
  const P = [], N = [], U = []; for (let i = 0; i < 9; i++) { const a = i * .7, t = .15 + (i % 3) * .2, c = new THREE.ConeGeometry(.02, 1, 4, 3).translate(0, .5, 0), p = c.attributes.position; for (let j = 0; j < p.count; j++) { const y = p.getY(j); p.setX(j, p.getX(j) + y * y * t); } c.computeVertexNormals(); c.rotateY(a).translate(Math.cos(a) * .06, 0, -Math.sin(a) * .06); const n = c.toNonIndexed(); P.push(...n.attributes.position.array); N.push(...n.attributes.normal.array); U.push(...n.attributes.uv.array); }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); return white(o);
}
/** A mass of leaves: cards facing every way, lit as one soft shape. */
function crown() { const r = seeded(77), P = [], N = [], U = [], C = [], v = new THREE.Vector3(), q = new THREE.Quaternion(), o = new THREE.Vector3(), e = new THREE.Euler(); for (let i = 0; i < 64; i++) { const a = r() * 6.283, z = r() * 2 - 1, s = Math.sqrt(1 - z * z), R0 = .62 + r() * .42; o.set(Math.cos(a) * s, z, Math.sin(a) * s).multiplyScalar(R0); q.setFromEuler(e.set(r() * 6, r() * 6, r() * 6)); const sz = .36 + r() * .22, sh = .55 + .45 * Math.min(1, Math.max(0, o.y * .6 + .55)); for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { v.set(x * sz, y * sz, 0).applyQuaternion(q).add(o); P.push(v.x, v.y, v.z); N.push(...o.clone().setY(o.y + .25).normalize().toArray()); U.push(x * .5 + .5, y * .5 + .5); C.push(sh, sh, sh); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g; }
/** A tree trunk, one unit tall: buttressed at the foot, ridged all the way up. */
function trunk() { const g = new THREE.CylinderGeometry(1, 1, 1, 22, 14).translate(0, .5, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), f = Math.max(0, 1 - y / .16), k = (1 - y * .34) * (1 + f * f * (.5 + .45 * Math.sin(a * 5 + 1))) * (1 + .06 * Math.sin(a * 9 + y * 5) + .04 * Math.sin(a * 17 - y * 11)); p.setX(i, x * k); p.setZ(i, z * k); } g.computeVertexNormals(); return white(g); }
const hsh = (a, b) => { const s = Math.sin(a * 12.99 + b * 78.2) * 43758.5; return s - Math.floor(s); };
/** Leaves at a place in the kit's frame. */
export function leafy(c, x, y, z, sx, sy, sz) { const [a, b] = k.toWorld(x, z); put('crown', a, k.y + y, b, sx * 1.25, sy * 1.5, sz * 1.25, hsh(a, b) * 6, c); put('crown', a, k.y + y, b, sx * .8, sy, sz * .8, hsh(b, a) * 6, c); }
export function flush(scene) {
  const K = { hex: [white(new THREE.CylinderGeometry(.95, 1, 1, 6).translate(0, .5, 0)), M.rock], r0: [stone(3), M.rock], r1: [stone(11), M.rock], r2: [stone(29), M.rock], peb: [stone(5, 1), M.rock], quill: [quills(), M.leaf], crown: [crown(), M.foliage], trunk: [trunk(), M.rock] }, d = new THREE.Object3D(), c = new THREE.Color(); d.rotation.order = 'YXZ';
  for (const t in inst) { const cell = new Map(), S = t === 'hex' ? 60 : 40; for (const q of inst[t]) { const key = Math.floor(q.x / S) + ',' + Math.floor(q.z / S); (cell.get(key) || cell.set(key, []).get(key)).push(q); } for (const l of cell.values()) { const m = new THREE.InstancedMesh(...K[t], l.length); l.forEach((q, i) => { d.position.set(q.x, q.y, q.z); d.rotation.set(q.rx, q.ry, q.rz); d.scale.set(q.sx, q.sy, q.sz); d.updateMatrix(); m.setMatrixAt(i, d.matrix); m.setColorAt(i, c.set(q.c)); q.m = m; q.i = i; }); m.castShadow = t !== 'quill' && t !== 'peb'; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); } }
}
/** A block of hexagonal basalt columns. */
export function mesa(x, z, w, d, h0, h1, ry = 0, r = 1.15) {
  const cs = Math.cos(ry), sn = Math.sin(ry), dx = r * 1.74, dz = r * 1.5; let row = 0;
  for (let b = -d / 2; b <= d / 2; b += dz, row++) for (let a = -w / 2 + (row % 2) * dx / 2; a <= w / 2; a += dx) { const e = Math.min(1 - Math.abs(a) / (w / 2 + .1), 1 - Math.abs(b) / (d / 2 + .1)), n = .5 + .5 * Math.sin(a * .9 + x) * Math.sin(b * .8 + z), h = e < .22 && R() < .4 ? h0 * rr(.55, .9) : h0 + (h1 - h0) * n * Math.min(1, e * 2.5) + rr(-.2, .5); put('hex', x + a * cs + b * sn, -.2, z - a * sn + b * cs, r * 1.02, h, r * 1.02, ry, rp(TINT.bas), rr(-.02, .02), rr(-.02, .02)); }
  addCol(x, z, w + r, d + r, 0, h0 * .9, ry);
}
export function rock(...a) { brk('burst', 520, 0.12, () => rock_(...a)); }
function rock_(x, z, s, h = s * .8) { const ry = R() * 6; put('r' + Math.floor(R() * 3), x, h * .22, z, s, h, s * rr(.8, 1), ry, rp(TINT.rock)); addCol(x, z, s * 1.5, s * 1.35, 0, h * 1.0, ry); for (let i = 0; i < 4; i++) { const a = R() * 7; put('peb', x + Math.cos(a) * s * 1.1, 0, z + Math.sin(a) * s * 1.1, rr(.1, .28), rr(.1, .2), rr(.1, .28), R() * 6, rp(TINT.peb)); } }
const cryG = new THREE.CylinderGeometry(.62, .8, 1, 6).translate(0, .5, 0), cryT = new THREE.ConeGeometry(.62, .55, 6).translate(0, 1.275, 0);
export function crystal(x, z, s) { const n = 5 + Math.floor(R() * 3); for (let i = 0; i < n; i++) { const a = i / n * 6.28 + R(), t = i ? rr(.25, .6) : .08, l = s * (i ? rr(.7, 1.4) : 2.1), w = s * rr(.22, .36) * (i ? .8 : 1.1), c = rp(TINT.cry), px = x + (i ? Math.cos(a) * s * .35 : 0), pz = z + (i ? Math.sin(a) * s * .35 : 0); for (const g of [cryG, cryT]) k.geo('crystal', c, g, px, -.1, pz, w, l, w, Math.sin(a) * t, 0, -Math.cos(a) * t); } const [a, b] = k.toWorld(x, z); put('peb', a, 0, b, s * .9, .22, s * .9, 1, 0x6a6460); k.solid(x, z, s * 1.2, s * 1.2, 0, s * 1.9); }

/* ---------- field works ---------- */
const bg = {}; export const barG = l => bg[l] ||= (() => { const s = new THREE.Shape([[-.36, 0], [.36, 0], [.36, .22], [.2, .5], [.17, 1.02], [.12, 1.08], [-.12, 1.08], [-.17, 1.02], [-.2, .5], [-.36, .22]].map(q => new THREE.Vector2(...q))); return new THREE.ExtrudeGeometry(s, { depth: l, bevelEnabled: false }).translate(0, 0, -l / 2).rotateY(E); })();
/** Battlefield barricade, chest high. */
export function barrier(...a) { brk('burst', 420, 0.4, () => barrier_(...a)); }
function barrier_(x, z, l, ry = 0, c = 0x8e877c, a = 0xb8762e) {
  k.at(x, 0, z, ry, () => {
    k.geo('panel', c, barG(l), 0, 0, 0); for (const s of [-1, 1]) { k.box('metal', 0x3c3e40, s * (l / 2 - .06), .52, 0, .14, 1.06, .46); k.box('metal', 0x34363a, s * (l / 2 - .06), .13, 0, .2, .26, .84); for (const t of [-1, 1]) k.box('paint', a, s * l * .25, .78, t * .184, l * .22, .1, .03); }
    k.box('metal', 0x44474a, 0, 1.09, 0, l * .7, .05, .16); k.solid(0, 0, l, .5, 0, 1.1);
  });
}
export function cargo(...a) { brk('burst', 260, 0.5, () => cargo_(...a)); }
function cargo_(x, z, s = 1.15, ry = 0, y = 0, c = rp([0x5d6b70, 0x7a6a50, 0x6a5348, 0x586258])) {
  k.at(x, y, z, ry, () => {
    const q = s * .47; k.box('paint', c, 0, s / 2, 0, s * .92, s * .92, s * .92);
    for (const a of [-1, 1]) for (const b of [-1, 1]) { k.box('metal', 0x3a3c3e, a * q, s / 2, b * q, s * .12, s, s * .12); for (const t of [.06, .94]) { k.box('metal', 0x46484a, 0, s * t, b * q, s * .9, s * .1, s * .1); k.box('metal', 0x46484a, a * q, s * t, 0, s * .1, s * .1, s * .9); } }
    k.box('metal', 0x2c2e30, 0, s * .52, s * .47, s * .5, s * .3, s * .04); k.box(R() < .5 ? 'amber' : 'cyan', 0xffffff, s * .16, s * .58, s * .495, s * .12, s * .035, .01); k.box('metal', 0x2c2e30, 0, s * .5, -s * .47, s * .6, s * .12, s * .04); k.solid(0, 0, s, s, 0, s);
  });
}
export function container(...a) { brk('sink', 900, 0.1, () => container_(...a)); }
function container_(x, z, ry, c) {
  k.at(x, 0, z, ry, () => {
    k.box('paint', c, 0, 1.35, 0, 2.3, 2.5, 5.9); for (let i = -9; i <= 9; i++) for (const s of [-1, 1]) k.box('paint', c, s * 1.17, 1.35, i * .31, .07, 2.3, .15);
    for (const a of [-1, 1]) for (const b of [-1, 1]) { k.box('metal', 0x3c3a38, a * 1.16, 1.33, b * 2.95, .2, 2.66, .2); k.box('metal', 0x3c3a38, 0, b > 0 ? 2.6 : .08, a * 2.95, 2.4, .16, .2); k.box('metal', 0x3c3a38, a * 1.16, b > 0 ? 2.6 : .08, 0, .18, .16, 5.8); k.cyl('metal', 0x6a6864, a * .28 + b * .12, 1.3, 2.99, .03, .03, 2.2, 8); }
    k.box('white', 0xffffff, .9, 2.3, 3.0, .3, .05, .03); k.solid(0, 0, 2.5, 6.1, 0, 2.7);
  });
}
export function canister(...a) { brk('boom', 60, 1, () => canister_(...a)); }
function canister_(x, z, c = 0x8a5a34) { k.cyl('paint', c, x, .5, z, .3, .3, .86, 18); for (const y of [.08, .92]) k.cyl('metal', 0x3a3c3e, x, y, z, .33, .33, .14, 18); k.cyl('amber', 0xffffff, x, .5, z, .306, .306, .04, 18); k.cyl('metal', 0x55585a, x, 1.04, z, .08, .12, .1, 10); k.solid(x, z, .56, .56, 0, 1.05); }
export function lamp(...a) { brk('fall', 160, 0.4, () => lamp_(...a)); }
function lamp_(x, z, t = 'white') { k.cyl('metal', 0x4a4a4a, x, 2.4, z, .06, .11, 4.8, 8); k.cyl('metal', 0x3a3a3a, x, .12, z, .26, .32, .24, 10); for (const s of [-1, 1]) { k.box('metal', 0x3a3c3e, x + s * .4, 4.75, z, .8, .1, .24, 0, 0, s * .15); k.box(t, 0xffffff, x + s * .46, 4.69, z, .5, .03, .16, 0, 0, s * .15); } k.solid(x, z, .3, .3, 0, 4.8); }

/* ---------- buildings ---------- */
export function wall(...a) { brk('sink', 900, 0.12, () => wall_(...a)); }
function wall_(x, z, l, ry = 0, h = 3.4, c = 0x968c7e) {
  k.at(x, 0, z, ry, () => {
    k.box('panel', c, 0, h / 2, 0, l, h, .55); k.box('panel', c, 0, .4, 0, l + .05, .8, 1); k.box('metal', 0x46443f, 0, h + .06, 0, l + .1, .16, .75); const n = Math.max(1, Math.round((l - .8) / 4));
    for (let i = 0; i <= n; i++) { const a = -l / 2 + .4 + i * (l - .8) / n; k.box('panel', c, a, h / 2, 0, .5, h - .1, .95); for (const s of [-1, 1]) k.box('metal', 0x3c3a38, a, h * .72, s * .49, .3, .5, .06); } k.solid(0, 0, l, .95, 0, h);
  });
}
/** Open to the rear and both flanks; a firing slit to the front (+z). */
export function bunker(x, z, ry, w = 9, d = 6, c = 0x928a7e) {
  k.at(x, 0, z, ry, () => {
    const H = 3.1; for (const [y, h] of [[.58, 1.16], [2.62, .96]]) k.bx('panel', c, 0, y, d / 2, w, h, .6); for (const s of [-1, 0, 1]) k.bx('panel', c, s * (w / 2 - .3), 1.6, d / 2, .6, 1.1, .6); k.geo('panel', c, barG(w), 0, 0, d / 2 + .3, 1, .9, 1);
    for (const s of [-1, 1]) { k.bx('panel', c, s * w / 2, H / 2, d / 4 + .3, .6, H, d / 2 - .6); k.bx('panel', c, s * w / 2, H / 2, -d / 2 + .4, .6, H, .8); k.box('metal', 0x4a4844, s * (w / 2 + .35), H + .2, 0, .4, .3, d + 1.2, 0, 0, s * .5); }
    k.bx('panel', c, 0, H / 2, -d / 2, w * .4, H, .6); k.bx('panel', 0x857d72, 0, H + .2, 0, w + 1, .42, d + 1); k.box('metal', 0x3c3a38, 0, H + .45, 0, w * .8, .1, d * .8); k.box('white', 0xffffff, 0, H - .03, 0, w * .5, .04, .14);
  });
}
export function tower(...a) { brk('fall', 1500, 0.1, () => tower_(...a)); }
function tower_(x, z, h, c, t) {
  k.at(x, 0, z, 0, () => {
    k.box('panel', c, 0, h / 2, 0, 4, h, 4); k.box('panel', c, 0, .6, 0, 4.8, 1.2, 4.8); k.solid(0, 0, 4.6, 4.6, 0, h); for (const a of [-1, 1]) for (const b of [-1, 1]) k.box('metal', 0x3e3c3a, a * 1.95, h / 2, b * 1.95, .5, h + .3, .5);
    k.box('metal', 0x4a4844, 0, h - 1.6, 0, 5, .3, 5); k.box('glass', 0x202a2c, 0, h - .8, 0, 4.3, .8, 4.3); k.box('panel', c, 0, h + .2, 0, 5, .6, 5);
    for (let i = 0; i < 4; i++) k.at(0, 0, 0, i * E, () => { k.box(t, 0xffffff, 0, h * .55, 2.02, .16, h * .5, .04); k.box(t, 0xffffff, 1.3, h - 1.82, 2.3, .5, .04, .3); }); k.cyl('metal', 0x555555, 1.2, h + 2.2, 1.2, .03, .06, 4, 6); k.sph('red', 0xffffff, 1.2, h + 4.2, 1.2, .1);
  });
}
/** Walkable slab. */
export function deck(x, z, w, d, h, c = 0x7d7a74) { k.box('deck', c, x, h - .12, z, w, .24, d); k.box('panel', 0x7a7268, x, (h - .24) / 2, z, w - .3, h - .24, d - .3); for (const s of [-1, 1]) { k.box('metal', 0x46443f, x, h - .1, z + s * d / 2, w + .1, .34, .16); k.box('metal', 0x46443f, x + s * w / 2, h - .1, z, .16, .34, d + .1); } k.solid(x, z, w, d, 0, h, 0, { walk: 1 }); }
/** Climbs toward +z in its own frame. */
export function ramp(x, z, w, l, h, ry) {
  k.at(x, 0, z, ry, () => {
    const n = Math.ceil(h / .1), a = Math.atan2(h, l), L = Math.hypot(l, h); for (let i = 0; i < n; i++) k.solid(0, -l / 2 + (i + .5) * l / n, w, l / n + .02, 0, (i + 1) * h / n, 0, { walk: 1 }); k.box('deck', 0x7d7a74, 0, h / 2 - .06, 0, w, .16, L, 0, -a);
    for (const s of [-1, 1]) { k.box('metal', 0x46443f, s * w / 2, h / 2 - .06, 0, .14, .3, L, 0, -a); k.geo('panel', 0x7a7268, new THREE.ExtrudeGeometry(new THREE.Shape([[-l / 2, 0], [l / 2, 0], [l / 2, h - .1]].map(q => new THREE.Vector2(...q))), { depth: .1, bevelEnabled: false }).rotateY(-E), s * (w / 2 - .06), 0, 0); }
  });
}
export function rail(x, z, l, ry, y) { k.at(x, y, z, ry, () => { const n = Math.round(l / 1.6); for (let i = 0; i <= n; i++) k.box('metal', 0x4a4844, -l / 2 + i * l / n, .5, 0, .08, 1, .08); k.box('metal', 0x6a6560, 0, 1, 0, l, .07, .1); k.box('panel', 0x7d766c, 0, .5, 0, l - .1, .72, .05); k.solid(0, 0, l, .16, 0, 1.02); }); }
export function tank(x, z, r, h, c) {
  k.cyl('hull', c, x, h / 2, z, r, r, h, 40); k.sph('hull', c, x, h, z, r, r * .35, r, 0, 28); k.cyl('panel', 0x7a7268, x, .25, z, r + .5, r + .6, .5, 40); for (const y of [h * .33, h * .72]) k.cyl('metal', 0x4a4844, x, y, z, r + .12, r + .12, .25, 40);
  k.geo('metal', 0x5a5650, new THREE.TorusGeometry(r + .55, .05, 6, 48).rotateX(E), x, h - .2, z); k.cyl('metal', 0x5a5650, x, h - 1.1, z, r + .6, r + .6, .08, 40); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; k.cyl('metal', 0x5a5650, x + Math.cos(a) * (r + .55), h - .65, z + Math.sin(a) * (r + .55), .03, .03, .9, 5); } k.cyl('amber', 0xffffff, x, h * .52, z, r + .03, r + .03, .1, 40); for (let i = 0; i < 3; i++) k.solid(x, z, r * 1.78, r * 1.1, 0, h, i * PI / 3);
}
export function pipe(x0, z0, x1, z1, y, r, c = 0x7a6a56) {
  const l = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(x1 - x0, z1 - z0); k.at((x0 + x1) / 2, 0, (z0 + z1) / 2, ry, () => {
    k.cyl('metal', c, 0, y, 0, r, r, l, 18, E); for (let a = -l / 2 + .5; a <= l / 2; a += 3.2) k.cyl('metal', 0x44423e, 0, y, a, r + .07, r + .07, .18, 18, E);
    for (let a = -l / 2 + 2; a <= l / 2 - 1; a += 6.4) for (const s of [-1, 1]) { k.box('metal', 0x3c3a38, s * (r + .15), y / 2, a, .14, y, .14); k.box('metal', 0x3c3a38, 0, y - r - .08, a, r * 2 + .4, .14, .2); if (y > 1.5 && r > .2) k.solid(s * (r + .15), a, .25, .25, 0, y); } if (y < 1.5) k.solid(0, 0, r * 2, l, 0, y + r);
  });
}
export function dish(x, y, z, r, ry, tilt) { k.geo('hull', 0xb8b2a6, new THREE.SphereGeometry(1, 36, 10, 0, 6.283, 0, 1.05).rotateX(E + tilt).rotateY(ry), x - Math.sin(ry) * r * .6, y, z - Math.cos(ry) * r * .6, r, r, r); k.cyl('metal', 0x4a4844, x, y - r * .1, z, .12, .2, r * .9, 10, .3); }
export function lattice(...a) { brk('fall', 900, 0.15, () => lattice_(...a)); }
function lattice_(x, z, h) {
  k.at(x, 0, z, 0, () => {
    const w = y => 2.2 - 1.7 * y / h; for (let y = 0; y < h; y += 2.4) { for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const w0 = w(y), w1 = w(y + 2.4); k.box('metal', 0x57534c, a * (w0 + w1) / 2, y + 1.2, b * (w0 + w1) / 2, .18, 2.42, .18, 0, b * (w1 - w0) / 2.4, -a * (w1 - w0) / 2.4); } for (let i = 0; i < 4; i++) k.at(0, 0, 0, i * E, () => { k.box('metal', 0x4a463f, 0, y + 2.4, w(y + 2.4), w(y + 2.4) * 2, .1, .1); k.box('metal', 0x4a463f, 0, y + 1.2, w(y + 1.2), .08, Math.hypot(2.4, w(y) * 2), .08, 0, 0, Math.atan2(w(y) * 2, 2.4) * (i % 2 ? 1 : -1)); }); }
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.solid(a * 2, b * 2, .7, .7, 0, 5); k.sph('red', 0xffffff, 0, h + .4, 0, .25); k.cyl('metal', 0x57534c, 0, h + 2, 0, .04, .1, 5, 6);
  });
}
/** One length of broken ship's hull: an arch you can run through. */
function arch(z0, z1, t0, t1, jag0, jag1, c) {
  const W = 6, H = 6.6, w = 5.2, h = 5.6, n = 30, m = Math.max(2, Math.round((z1 - z0) / .8)), P = (W, H, t) => { const c = Math.cos(t), s = Math.sin(t); return [W * Math.sign(c) * Math.pow(Math.abs(c), .62), H * Math.pow(Math.max(0, s), .62)]; }, J = (t, j) => j * (.5 * Math.sin(t * 7 + z0) + .35 * Math.sin(t * 17 + z1) + .3 * Math.sin(t * 31));
  const row = (W, H) => [...Array(m + 1)].map((_, j) => [...Array(n + 1)].map((_, i) => { const t = t0 + (t1 - t0) * i / n, u = j / m, z = z0 + (z1 - z0) * u + J(t, jag0) * Math.max(0, 1 - u * 3) + J(t, jag1) * Math.max(0, u * 3 - 2), [x, y] = P(W, H, t); return [x, y, z]; }));
  const A = row(W, H), B = row(w, h), L = (q, f, col = 0x33302d, mt = 'metal') => k.geo(mt, col, loft(q, f), 0, 0, 0); L(A, 0, c, 'hull'); L(B, 0, 0x5a5652, 'hull'); L([A[0], B[0]]); L([A.at(-1), B.at(-1)]); L([A.map(r => r[0]), B.map(r => r[0])]); L([A.map(r => r.at(-1)), B.map(r => r.at(-1))]);
  for (let z = z0 + 1; z < z1; z += 2.6) { const q = d => [...Array(n + 1)].map((_, i) => P(w - d, h - d, t0 + (t1 - t0) * i / n)), f = (d, s) => q(d).map(p => [...p, z + s]); L([f(0, -.18), f(.4, -.14), f(.4, .14), f(0, .18)], true, 0x4a4642); }
}
export const wreck = (x = 0, z = 0) => k.at(x, 0, z, 0, wreckage);
function wreckage() {
  const c = 0x8f9394, side = (z0, z1) => { for (const s of [-1, 1]) k.solid(s * 5.55, (z0 + z1) / 2, 1.1, z1 - z0, 0, 4.6); k.solid(0, (z0 + z1) / 2, 10.4, z1 - z0, 4.9, 6.6); };
  k.at(0, 0, 0, .42, () => {
    for (const s of [1, -1]) k.at(0, 0, 0, s > 0 ? 0 : PI, () => {
      arch(9, 17, 0, PI, 1.3, 0, c); side(9, 17); arch(17, 20.5, .3 * PI, .7 * PI, 0, 0, c); k.solid(0, 18.75, 8, 3.5, 4.6, 6.6); arch(20.5, 28, 0, PI, 0, s > 0 ? 1.4 : .2, c); side(20.5, 28); k.box('deck', 0x6a6660, 0, .03, 18.5, 9.8, .06, 19);
      for (const q of [-1, 1]) { k.box('cyan', 0xffffff, q * 4.9, .3, 13, .04, .06, 6); k.box('hull', 0x2f6f78, q * 5.98, 2.3, 13, .12, .5, 7); k.box('hull', 0x2f6f78, q * 5.98, 2.3, 24, .12, .5, 6); } cargo(2.6, 14, 1.2, .3); cargo(-2.8, 23.5, 1.2, .1); cargo(-2.2, 24.8, .9, .6); barrier(-1.6, 11, 2.6, 0);
    });
    for (const s of [-1, 1]) k.at(s * 8.4, 0, -22, 0, () => { // engines
      k.cyl('hull', 0x7d7f80, 0, 2.1, 0, 2.2, 2, 9, 32, E); k.cyl('metal', 0x2e2c2a, 0, 2.1, -5, 1.7, 2.25, 1.6, 32, E); k.cyl('metal', 0x1a1816, 0, 2.1, -5.6, 1.4, 1.4, .6, 28, E); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; k.box('metal', 0x46433f, Math.cos(a) * 1.5, 2.1 + Math.sin(a) * 1.5, -5.7, .1, .6, .9, 0, 0, a + E); } k.geo('metal', 0x3e3b38, new THREE.SphereGeometry(1, 24, 12), 0, 2.1, 4.4, 2, 2, 1.6); for (const z of [-2.5, 0, 2.5]) k.cyl('metal', 0x4a4844, 0, 2.1, z, 2.3, 2.3, .4, 32, E); k.solid(0, -.4, 4.2, 11, 0, 4.2); k.box('hull', 0x8f9394, -s * 1.8, 3.4, 0, 2.6, .5, 4, 0, 0, s * .3);
    });
    k.at(1.5, 0, 35.5, .5, () => { // cockpit, torn off
      const rows = [[-3.6, 2.9, 3.1], [-2, 2.9, 3.2], [0, 2.6, 3], [2, 2.1, 2.4], [3.6, 1.3, 1.5], [4.4, .5, .7]].map(([z, w, h]) => [...Array(21)].map((_, i) => { const t = PI * i / 20; return [w * Math.cos(t), h * Math.pow(Math.max(0, Math.sin(t)), .7), z]; })); k.geo('hull', 0x8f9394, loft(rows), 0, 0, 0); k.geo('metal', 0x24211f, loft([rows[0], rows[0].map(() => [0, 1, -3.4])]), 0, 0, 0); for (const s of [-1, 1]) { k.box('glass', 0x18222a, s * .8, 2.35, 1.9, 1.3, .1, 2, 0, .42, -s * .3); k.box('hull', 0x2f6f78, s * 2.75, 1.5, -.6, .2, .4, 3, s * .12); } k.solid(0, 0, 4.8, 7.4, 0, 2.6);
    });
  });
  for (let i = 0; i < 26; i++) { const a = R() * 6.28, q = rr(10, 34), s = rr(.4, 1.6); k.box('hull', rp([0x7d7f80, 0x4a4844, 0x2f6f78]), Math.cos(a) * q, rr(.05, .3), Math.sin(a) * q, s, .06, s * rr(.4, 1.2), R() * 6, rr(-.5, .5), rr(-.5, .5)); }
}
