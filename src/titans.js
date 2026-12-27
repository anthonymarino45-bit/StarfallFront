// War machines: siege tanks, and the giant walkers. Fronts face +Z. The Compact's walker stands on three tall legs, the Directorate's crawls on six.
import * as THREE from 'three';
import { Kit } from './kit.js';
import { G, V, clamp, lerp, damp, dampAng, rand, wrap, moveCircle, groundAt, los, nearestFree, isFree, flowPath, flowDist } from './core.js';
import { WEP, fireBolt, explode, hurt } from './agents.js';
import { shell, mount, dismount, hurtMachine } from './machines.js';
import { POSTS } from './world.js';
import { fx } from './fx.js';
import { sfx } from './audio.js';
import { hud } from './hud.js';
const PI = Math.PI, Y = V(0, 1, 0), a1 = V(), a2 = V(), a3 = V(), h = V(), f = V(), d = V(), q0 = new THREE.Quaternion(), ez = t => t * t * (3 - 2 * t);
/* ---------- legs that plant their feet ---------- */
/** o: hips [x y z] in the hull's frame, rest [x z] where each foot likes to stand, L1 L2 lengths, up/lo/foot model makers, step, dur, lift; ky, kb: which way knees bend */
export class Rig {
  constructor(g, o) { Object.assign(this, o); this.legs = o.hips.map((hp, i) => { const l = { i, hp, rest: o.rest[i], p: V(), a: V(), b: V(), t: 1, knee: V(), hip: V(), up: o.up(i), lo: o.lo(i), ft: o.foot(i), hp0: o.hp || 1 }; g.add(l.up, l.lo, l.ft); return l; }); }
  target(l, pos, yaw, vel, out) { const c = Math.cos(yaw), s = Math.sin(yaw), x = pos.x + l.rest[0] * c + l.rest[1] * s + vel.x * this.dur * 1.1, z = pos.z - l.rest[0] * s + l.rest[1] * c + vel.z * this.dur * 1.1; return out.set(x, groundAt(x, pos.y + 2.4, z), z); }
  reset(pos, yaw) { const v = V(); for (const l of this.legs) { l.off = false; l.hp0 = this.hp || 1; l.up.visible = l.lo.visible = l.ft.visible = true; this.target(l, pos, yaw, v, l.p); l.t = 1; } }
  get lost() { return this.legs.reduce((n, l) => n + (l.off ? 1 : 0), 0); }
  /** hull: model the hips ride on (its matrixWorld must be current). land(leg): a foot came down. */
  update(dt, hull, pos, yaw, vel, land) {
    const n = this.legs.length, pair = this.pair || 1, busy = this.legs.filter(l => l.t < 1 && !l.off).length, start = busy < pair ? this.legs.filter(l => l.t >= 1 && !l.off).map(l => [this.target(l, pos, yaw, vel, a1).distanceTo(l.p), l]).sort((a, b) => b[0] - a[0]) : [];
    for (const [dd, l] of start) { if (dd < this.step) break; const L = this.legs[(l.i + 1) % n], R = this.legs[(l.i + n - 1) % n]; if (n > 3 && (L.t < .7 || R.t < .7)) continue; l.t = 0; l.a.copy(l.p); this.target(l, pos, yaw, vel, l.b); if (this.legs.filter(q => q.t < 1).length >= pair) break; }
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (const l of this.legs) {
      if (l.t < 1 && !l.off) { l.t = Math.min(1, l.t + dt / this.dur); const u = ez(l.t); l.p.lerpVectors(l.a, l.b, u); l.p.y += Math.sin(u * PI) * this.lift; if (l.t >= 1) { l.p.copy(l.b); land?.(l); } }
      l.hip.set(...l.hp).applyMatrix4(hull.matrixWorld); if (l.off) { // a stump hanging from the hip
        d.set(l.rest[0] * .1, -1, l.rest[1] * .1).normalize().transformDirection(hull.matrixWorld); l.up.position.copy(l.hip); l.up.quaternion.setFromUnitVectors(Y, d); l.knee.copy(l.hip).addScaledVector(d, this.L1); l.p.copy(l.knee); continue; }
      f.copy(l.p); f.y += this.ankle || 0; d.subVectors(f, l.hip); const D = clamp(d.length(), .3, this.L1 + this.L2 - .02); d.normalize(); const ca = clamp((this.L1 * this.L1 + D * D - this.L2 * this.L2) / (2 * this.L1 * D), -1, 1), sa = Math.sqrt(1 - ca * ca);
      const ox = l.hp[0] * (this.kx ?? 1), oz = l.hp[2] * (this.kz ?? 1) + (this.kb?.[l.i] || 0); h.set(ox * c + oz * s, this.ky ?? 2, -ox * s + oz * c); h.addScaledVector(d, -h.dot(d)).normalize(); l.knee.copy(l.hip).addScaledVector(d, this.L1 * ca).addScaledVector(h, this.L1 * sa);
      l.up.position.copy(l.hip); l.up.quaternion.setFromUnitVectors(Y, a2.subVectors(l.knee, l.hip).normalize()); l.lo.position.copy(l.knee); a2.copy(l.hip).addScaledVector(d, D); l.lo.quaternion.setFromUnitVectors(Y, a3.subVectors(a2, l.knee).normalize()); l.ft.position.copy(l.p); l.ft.rotation.y = yaw;
    }
  }
  /** Spheres along the legs, for being shot at. */
  hits(out, r) { for (const l of this.legs) if (!l.off) for (const [a, b] of [[l.hip, l.knee], [l.knee, l.p]]) { const n = Math.ceil(a.distanceTo(b) / 1.1); for (let i = 0; i < n; i++) { const u = (i + .5) / n; out.push({ x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), z: lerp(a.z, b.z, u), r, leg: l.i }); } } return out; }
}
/* ---------- models ---------- */
const limb = (c, a, L, r0, r1, lamp) => () => { const k = new Kit(false); k.cyl('paint', c, 0, L * .5, 0, r1, r0, L * .9, 20); for (const y of [.06, .94]) { const r = (y < .5 ? r0 : r1) * 1.35; k.sph('metal', 0x35322f, 0, L * y, 0, r, r, r, 0, 18); } k.box('paint', a, 0, L * .62, r0 * .72, r0 * 1.1, L * .5, r0 * .5); k.box('metal', 0x2c2a28, 0, L * .4, -r0 * .9, r0 * .5, L * .55, r0 * .4); for (const y of [.25, .5, .75]) k.cyl('metal', 0x46443f, 0, L * y, 0, r0 * 1.08, r0 * 1.08, .12, 20); if (lamp) k.box(lamp, 0xffffff, 0, L * .62, r0 * 1.0, r0 * .3, L * .2, .04); return k.build(); };
const pad = (c, r) => () => { const k = new Kit(false); k.cyl('metal', 0x2e2c2a, 0, .16, 0, r * .9, r, .32, 24); k.cyl('paint', c, 0, .5, 0, r * .35, r * .75, .5, 24); k.sph('metal', 0x35322f, 0, .75, 0, r * .4, r * .4, r * .4, 0, 16); for (let i = 0; i < 4; i++) k.at(0, 0, 0, i * PI / 2, () => k.box('metal', 0x3c3a38, 0, .18, r * .95, r * .5, .3, r * .5)); return k.build(); };
const gunTube = (k, x, y, z, r, L, li) => { k.cyl('metal', 0x35322f, x, y, z + L / 2, r, r * 1.15, L, 20, PI / 2); k.cyl('metal', 0x1c1a18, x, y, z + L, r * 1.35, r * 1.35, r * 2, 20, PI / 2); k.cyl(li, 0xffffff, x, y, z + L + r, r * .7, r * .7, .06, 16, PI / 2); for (const u of [.2, .4, .6]) k.cyl('metal', 0x55514a, x, y, z + L * u, r * 1.3, r * 1.3, .14, 20, PI / 2); };
const PAL = { c: [0x7c8a92, 0xc8782c, 'cyan'], d: [0x62493e, 0x9a2c1c, 'red'] };
function walkerModel(st) {
  const [c, a, li] = PAL[st], g = new THREE.Group(), hull = new THREE.Group(), head = new THREE.Group(), gun = new THREE.Group(); hull.rotation.order = head.rotation.order = 'YXZ'; let o;
  if (st === 'c') { // the Tidestrider: a round pod high on three legs, one great eye
    const k = new Kit(false); k.cyl('metal', 0x35322f, 0, -1.3, 0, 1.5, 1.1, 1.2, 28); k.cyl('metal', 0x46443f, 0, -.7, 0, 1.9, 1.7, .5, 28); for (let i = 0; i < 3; i++) k.at(0, 0, 0, i * 2.0944, () => { k.box('paint', c, 0, -1.2, 1.5, 1, .9, 1.3); k.sph('metal', 0x2c2a28, 0, -1.2, 2.1, .62, .62, .62, 0, 18); }); k.cyl(li, 0xffffff, 0, -.42, 0, 1.75, 1.75, .06, 32); hull.add(k.build());
    const b = new Kit(false); b.sph('paint', c, 0, .9, 0, 2.5, 1.55, 3.1, 0, 36); b.geo('paint', a, new THREE.TorusGeometry(1, .07, 10, 60).rotateX(PI / 2), 0, .9, 0, 2.52, 2, 3.12); b.cyl('metal', 0x35322f, 0, 2.3, -.5, .8, 1.2, .5, 24); b.box('paint', c, 0, 2.65, -.6, 1.2, .5, 1.6); b.cyl('metal', 0x55514a, .4, 3.9, -1, .04, .07, 2.6, 8); b.sph('red', 0xffffff, .4, 5.2, -1, .09); b.sph('glass', 0x141c22, 0, 1.05, 2.45, 1.15, .62, .85, 0, 28); b.sph(li, 0xffffff, 0, 1.05, 3.02, .42, .3, .32, 0, 20); for (const s of [-1, 1]) { b.box('metal', 0x35322f, s * 1.7, .2, 1.6, .5, .3, 1.4); b.box('metal', 0x2c2a28, s * 1.2, 1.9, -1.6, .8, .2, 1.4, 0, .3); b.cyl('metal', 0x1c1a18, s * .8, .6, -2.9, .34, .42, .5, 18, PI / 2); b.cyl(li, 0xffffff, s * .8, .6, -3.12, .24, .24, .1, 16, PI / 2); b.box('paint', a, s * 2.3, 1.2, -.4, .3, .5, 1.6); } head.add(b.build());
    const w = new Kit(false); for (const s of [-1, 1]) { w.sph('paint', c, s * 2.75, 0, .2, .55, .6, 1, 0, 20); w.box('paint', a, s * 2.75, .5, .1, .5, .16, 1.2); gunTube(w, s * 2.75, 0, .9, .22, 2.3, li); w.cyl('metal', 0x35322f, s * 2.4, 0, 0, .3, .3, .8, 16, 0, PI / 2); w.cyl('metal', 0x2c2a28, s * .5, -.75, 2.8, .08, .1, 1.2, 12, PI / 2); } gun.add(w.build()); gun.position.y = .7;
    const R3 = [0, 1, 2].map(i => i * 2.0944 + PI); o = { H: 8, muz: [[-2.75, 0, 3.5], [2.75, 0, 3.5]], alt: [[-.5, -.75, 3.5], [.5, -.75, 3.5]], ball: [[0, .7, 0, 2.5], [0, 1, 1.6, 1.8], [0, 1, -1.6, 1.8]], rig: new Rig(g, { hips: R3.map(t => [Math.sin(t) * 2.1, -1.2, Math.cos(t) * 2.1]), rest: R3.map(t => [Math.sin(t) * 4.4, Math.cos(t) * 4.4]), L1: 4.6, L2: 6, up: limb(c, a, 4.6, .42, .36, li), lo: limb(c, 0x4a4844, 6, .34, .26), foot: pad(c, 1), ankle: .7, step: 1.7, dur: .6, lift: 1.5, pair: 1, hp: 620 }), need: 2, n: 'Tidestrider' };
    hull.children[0].rotation.y = PI;
  } else { // the Colossus: a furnace-hearted crawler on six legs with one siege gun
    const k = new Kit(false), b = shell([[-4.6, .7, 1.4], [-3.4, 1.7, 2.5], [-1, 2.2, 2.9], [1.6, 2, 2.6], [3.6, 1.2, 1.9], [4.8, .4, .8]], 0, 4.5, 2.6, .9); k.geo('paint', c, b.geo(44, 34), 0, 0, 0); for (const t of [.5, PI - .5]) k.geo('paint', a, b.patch(-3, 2.8, t - .1, t + .1, .03), 0, 0, 0); k.geo('glass', 0x1c0c08, b.patch(3.4, 4.4, 1.1, 2.04, .04), 0, 0, 0); k.box('red', 0xffffff, 0, .55, 4.72, .9, .14, .2);
    for (const s of [-1, 1]) { for (let i = -1; i <= 1; i++) { k.box('metal', 0x35322f, s * 2.5, -.1, i * 2.4, .9, .9, 1.2); k.sph('metal', 0x2c2a28, s * 3, -.2, i * 2.4, .6, .6, .6, 0, 18); k.box('amber', 0xffffff, s * 2.72, .62, i * 2.4 + 1.2, .1, .2, .5); } k.cyl('metal', 0x2c2624, s * 1.1, 2.7, -2.9, .3, .42, 2, 18, -.25); k.cyl('metal', 0x1a1614, s * 1.1, 3.7, -3.15, .38, .38, .3, 18, -.25); k.cyl('amber', 0xffffff, s * 1.1, 3.82, -3.2, .26, .26, .12, 16, -.25); k.cyl('metal', 0x2c2a28, s * 1, -.1, 4.6, .1, .12, 1.2, 12, PI / 2); } for (let i = 0; i < 5; i++) k.box('metal', 0x2e2824, 0, 1.75 - i * .12, -3.1 - i * .3, 2.4, .12, .16); k.box('amber', 0xffffff, 0, -.75, 0, 1.6, .1, 4); hull.add(k.build());
    const t = new Kit(false); t.cyl('metal', 0x35322f, 0, 2.1, .2, 1.5, 1.8, .5, 30); t.box('paint', c, 0, 2.9, .1, 2.6, 1.3, 3); t.box('paint', a, 0, 3.6, -.2, 2.1, .3, 2); for (const s of [-1, 1]) { t.box('paint', c, s * 1.5, 2.8, .4, .5, 1, 2.2); t.box('metal', 0x2c2a28, s * 1.2, 3.75, -1, .5, .5, .7); t.box('red', 0xffffff, s * 1.2, 3.8, -.63, .3, .16, .04); } head.add(t.build());
    const w = new Kit(false); w.box('metal', 0x3a3632, 0, 0, .9, 1.3, .9, 1.6); gunTube(w, 0, 0, 1.4, .36, 3.6, li); w.cyl('metal', 0x4a4640, 0, .42, 2.6, .12, .12, 2.6, 12, PI / 2); gun.add(w.build()); gun.position.y = 2.9;
    const hp = [], rs = []; for (const i of [1, 0, -1]) { hp.push([3, -.2, i * 2.4]); rs.push([5.6, i * 4]); } for (const i of [-1, 0, 1]) { hp.push([-3, -.2, i * 2.4]); rs.push([-5.6, i * 4]); }
    o = { H: 4.6, muz: [[0, 0, 5.4]], alt: [[-1, -3, 5], [1, -3, 5]], ball: [[0, .8, 2, 2], [0, .9, -1, 2.5], [0, .8, -3.2, 1.8], [0, 3, .2, 1.6]], rig: new Rig(g, { hips: hp, rest: rs, L1: 3.6, L2: 4.8, up: limb(c, a, 3.6, .4, .32), lo: limb(c, 0x3a3430, 4.8, .34, .16, li), foot: pad(c, .7), ankle: .5, step: 1.5, dur: .42, lift: 1.1, pair: 3, ky: 4, hp: 480 }), need: 3, n: 'Colossus' };
  }
  head.add(gun); hull.add(head); g.add(hull); return { g, hull, head, gun, st, ...o };
}
function tankModel(st) {
  const [c, a, li] = PAL[st], g = new THREE.Group(), hull = new THREE.Group(), head = new THREE.Group(), gun = new THREE.Group(), k = new Kit(false); hull.rotation.order = 'YXZ';
  if (st === 'c') { // floats on four pods
    const b = shell([[-2.9, 1, 1], [-2.2, 1.5, 1.45], [0, 1.6, 1.55], [1.8, 1.35, 1.35], [3, .8, .6]], .75, 4, 2.6, .3); k.geo('paint', c, b.geo(40, 30), 0, 0, 0); for (const t of [.4, PI - .4]) k.geo('paint', a, b.patch(-2, 1.6, t - .1, t + .1, .02), 0, 0, 0);
    for (const s of [-1, 1]) { for (const z of [-1.8, 1.4]) { k.sph('paint', c, s * 1.75, .72, z, .55, .42, 1.1, 0, 22); k.cyl('metal', 0x2c2a28, s * 1.75, .42, z, .42, .5, .22, 22); k.cyl(li, 0xffffff, s * 1.75, .3, z, .34, .34, .06, 20); } k.box('metal', 0x35322f, s * 1.5, .75, -.2, .4, .3, 2); k.box('white', 0xffffff, s * .6, .95, 2.65, .3, .1, .1); k.cyl('metal', 0x1c1a18, s * .6, 1.05, -2.8, .22, .28, .3, 16, PI / 2); k.cyl(li, 0xffffff, s * .6, 1.05, -2.95, .16, .16, .08, 14, PI / 2); }
  } else { // runs on tracks
    k.box('paint', c, 0, 1.05, 0, 2.3, .9, 5.4); k.box('paint', c, 0, 1.2, 2.5, 2.2, .7, 1.2, 0, .5); k.box('paint', a, 0, 1.52, -1.9, 1.8, .1, 1.2);
    for (const s of [-1, 1]) { k.box('rubber', 0x1c1a18, s * 1.5, .62, 0, .8, 1.1, 5.8); for (let z = -2.4; z <= 2.5; z += .96) { k.cyl('metal', 0x3a3632, s * 1.92, .55, z, .42, .42, .12, 20, 0, PI / 2); k.cyl('metal', 0x24211f, s * 1.96, .55, z, .16, .16, .14, 12, 0, PI / 2); } for (let z = -2.8; z <= 2.8; z += .3) k.box('metal', 0x2a2826, s * 1.5, 1.19, z, .84, .06, .14); k.box('paint', c, s * 1.5, 1.3, -.2, .9, .12, 4.8); k.box('red', 0xffffff, s * .8, 1.15, 2.9, .3, .1, .1); k.cyl('metal', 0x2c2624, s * .9, 1.7, -2.5, .13, .16, .8, 12); }
  } hull.add(k.build());
  const t = new Kit(false); if (st === 'c') { t.sph('paint', c, 0, .4, 0, 1.2, .62, 1.45, 0, 28); t.cyl('metal', 0x35322f, 0, 0, 0, 1.05, 1.15, .24, 28); t.box(li, 0xffffff, 0, .5, 1.3, .5, .08, .1); } else { t.box('paint', c, 0, .45, 0, 2, .8, 2.2); t.box('paint', a, 0, .9, -.4, 1.2, .12, .9); t.cyl('metal', 0x35322f, 0, 0, 0, 1.1, 1.2, .24, 28); } t.cyl('metal', 0x55514a, -.6, 1.6, -.6, .02, .04, 1.6, 6); head.add(t.build());
  const w = new Kit(false); w.box('metal', 0x3a3632, 0, 0, .8, .6, .5, .9); gunTube(w, 0, 0, 1.1, .15, 2.6, li); w.cyl('metal', 0x24211f, .34, .05, 1.6, .05, .05, 1.2, 10, PI / 2); gun.add(w.build()); gun.position.y = .45; head.position.y = st === 'c' ? 1.5 : 1.6; head.add(gun); hull.add(head); g.add(hull);
  return { g, hull, head, gun, st, muz: [[0, 0, 3.9]], alt: [[.34, .05, 2.3]], ball: [[0, 1, 1.3, 1.45], [0, 1, -1.3, 1.45], [0, 1.9, 0, 1.2]], n: st === 'c' ? 'hover tank' : 'siege tank' };
}
let pool = null;
/** Both sides' tanks and walkers for a new battle. */
export function startTitans() {
  if (!pool) { pool = ['c', 'd'].flatMap(st => [{ kind: 'tank', ...tankModel(st) }, { kind: 'walk', ...walkerModel(st) }]); for (const m of pool) { G.scene.add(m.g); m.pos = V(); m.vel = V(); } }
  for (const m of pool) {
    const W = m.kind === 'walk'; Object.assign(m, { titan: 1, sideOf: G.side.r === m.st ? 'r' : 'o', yaw: 0, hy: 0, gp: 0, hp: 1, max: W ? 3000 : 1500, user: null, heat: 0, hot: false, cd: 0, cd2: 0, side: 0, back: W ? rand(55, 75) : 0, r: W ? 2.5 : 2, ay: W ? m.H : 1.4, camH: W ? m.H + 3.4 : 3.6, camD: W ? 14 : 8, dead: false, ft: 0, idle: 0, in: {}, hits: [], charge: null, tick, hurt: harm }); m.g.visible = false; if (!m.back) placeTitan(m); G.machines.push(m); }
}
export function clearTitans() { for (const m of pool || []) { m.g.visible = false; m.user = null; } }
/** Sets a machine down: at a given spot, or a good one near its side's post. */
export function placeTitan(m, at) {
  if (at) return setDown(m, at, at.yaw);
  const hm = POSTS.find(p => p.home === m.st) || POSTS[0], vf = G.level.vflow[POSTS.indexOf(hm)], W = m.kind === 'walk', t = V(); let best = null, bs = -1e9;
  for (let i = 0; i < 160; i++) { const a = rand(0, 6.3), q = rand(9, 30), x = hm.x + Math.sin(a) * q, z = hm.z + Math.cos(a) * q; if (!isFree(x, z)) continue; t.set(x, W ? 3.6 : 0, z); moveCircle(t, W ? 2.6 : 2.3, 3); let s = -Math.hypot(t.x - x, t.z - z) * 20 - Math.abs(x) * .1 - (vf && flowDist(vf, x, z) > 1e8 ? 30 : 0) + rand(0, 3); for (const o of G.machines) if (o !== m && o.pos && o.back <= 0 && Math.hypot(o.pos.x - x, o.pos.z - z) < 7) s -= 40; if (s > bs) { bs = s; best = { x, z }; } }
  best ||= nearestFree(hm.x + 8, hm.z); setDown(m, best);
  if (W && G.battle?.on) { sfx.horn(); hud.event(m.sideOf === 'r' ? `Our ${m.n} walker has landed at ${hm.n}. Get in!` : `Enemy ${m.n} walker on the field`, m.sideOf); }
}
function setDown(m, best, yaw) {
  const W = m.kind === 'walk'; m.pos.set(best.x, groundAt(best.x, 1, best.z), best.z); m.vel.set(0, 0, 0); m.yaw = m.hy = yaw ?? Math.atan2(-best.x * .4, -best.z); Object.assign(m, { hp: m.max, dead: false, ft: 0, back: 0, heat: 0, hot: false, user: null, idle: 0, charge: null, by: 0 }); m.g.visible = true; m.g.position.set(0, 0, 0); m.g.quaternion.identity(); m.hull.position.set(best.x, m.pos.y + (m.H || 0), best.z); m.hull.rotation.set(0, m.yaw, 0); m.rig?.reset(m.pos, m.yaw);
}
/* ---------- being shot ---------- */
function harm(dmg, src, leg, blast) {
  const m = this; if (m.dead || m.back > 0) return; if (src && src.fac === (m.user ? m.user.fac : m.sideOf)) return;
  m.hp -= dmg * (blast ? 1 : m.kind === 'walk' ? .16 : .3) * (leg != null ? .5 : 1); if (m.user?.isPlayer) { fx.shake = Math.max(fx.shake, .15); hud.hurt(src?.pos || null, Math.min(6, dmg * .1)); } if (m.hp <= 0) return destroy(m, src);
  if (leg != null && m.rig) { const l = m.rig.legs[leg]; if (l && !l.off) { l.hp0 -= dmg * (blast ? 1 : .4); if (l.hp0 <= 0) breakLeg(m, l, src); } }
}
export function breakLeg(m, l, src) { l.off = true; l.lo.visible = l.ft.visible = false; fx.explode(l.knee.x, l.knee.y, l.knee.z, 1); sfx.boom(l.knee, .9); for (let i = 0; i < 10; i++) fx.hit(l.knee.x + rand(-.5, .5), l.knee.y + rand(-.5, .5), l.knee.z + rand(-.5, .5), m.st); G.scoreFor(src, 25, 'Leg destroyed'); if (m.rig.lost >= m.need && !G.net.guest) destroy(m, src); else if (m.user?.isPlayer) hud.toast('Leg lost!'); }
export function destroy(m, src) {
  if (m.dead) return; if (G.net.on) { G.net.dead(m, src); if (G.net.rec) return G.net.quiet(() => destroy(m, src)); } m.dead = true; m.hp = 0; m.ft = .001; m.back = m.kind === 'walk' ? 150 : 100; const u = m.user, p = m.pos; a1.set(p.x - (src?.pos?.x ?? p.x + 1), 0, p.z - (src?.pos?.z ?? p.z)).normalize(); m.fx = a1.x || 1; m.fz = a1.z; if (u) { dismount(u); u.safeT = 0; if (u.isPlayer) { u.hp = Math.max(1, Math.min(u.hp, u.maxHp * .4)); u.safeT = G.time + 2.5; u.vy = 7; u.pos.y += .2; u.vel.set(rand(-5, 5), 0, rand(-5, 5)); u.pushT = G.time + .8; hud.toast('Thrown clear!'); } else if (!u.puppet) { u.hp = Math.min(u.hp, 1); hurt(u, 999, src); } }
  G.scoreFor(src, m.kind === 'walk' ? 100 : 50, m.kind === 'walk' ? 'Walker destroyed' : 'Tank destroyed');
  if (m.kind === 'walk') { hud.event(m.sideOf === 'r' ? `We lost the ${m.n}` : `Enemy ${m.n} is coming down!`, m.sideOf === 'r' ? 'o' : 'r'); sfx.horn(); explode(p.x, p.y + m.H, p.z, 4, 60, src?.alive ? src : null, 1.6); } else { explode(p.x, p.y + 1, p.z, 7, 150, src?.alive ? src : null, 1.7); m.hull.rotation.z = rand(-.15, .15); m.head.rotation.set(.1, m.head.rotation.y + .6, .2); m.head.position.x = .5; }
}
/* ---------- every frame ---------- */
function tick(dt) {
  const m = this; if (m.ft) return dying(m, dt); if (m.back > 0) { if (G.net.guest) return; m.back -= dt; if (m.back <= 0 && G.battle?.on && !G.battle.over) placeTitan(m); else if (m.back <= 0) m.back = 1; return; }
  const I = m.in, p = m.pos, W = m.kind === 'walk', u = m.user, lame = W ? 1 - m.rig.lost / m.need * .5 : 1; m.cd2 -= dt; let wv = 0, ws = 0;
  if (u) { m.idle = 0; if (I.f || I.s) m.yaw += clamp(wrap(I.yaw - m.yaw) * 3, -1, 1) * (W ? .75 : 1.5) * dt; wv = (I.f || 0) * (W ? I.boost ? 5.6 : 4 : I.boost ? 11 : 8) * lame; ws = (I.s || 0) * (W ? 2 : m.st === 'c' ? 5 : 2); } else m.idle += dt;
  const nt = G.net.on && G.net.drives(m); if (nt) G.net.move(m, dt); const s = Math.sin(m.yaw), c = Math.cos(m.yaw), k = 1 - Math.exp(-(W ? 1.8 : 2.6) * dt); if (!nt) { m.vel.x += (s * wv - c * ws - m.vel.x) * k; m.vel.z += (c * wv + s * ws - m.vel.z) * k; } const sp = Math.hypot(m.vel.x, m.vel.z), ox = p.x, oz = p.z;
  if (sp > .05 && !nt) { a1.set(p.x, W ? p.y + 3.4 : p.y, p.z); const n = Math.ceil(sp * dt / .3) || 1; if (!W && u && sp > 1 && (m.cr = (m.cr || 0) + dt) > .1) { m.cr = 0; G.crush(p.x + m.vel.x / sp * 2, p.z + m.vel.z / sp * 2, 1.5, p.y + 2.2, u); } for (let i = 0; i < n; i++) { a1.x += m.vel.x * dt / n; a1.z += m.vel.z * dt / n; moveCircle(a1, W ? 2.4 : 1.75, W ? 5 : 2.2); } p.x = a1.x; p.z = a1.z; m.real = damp(m.real || 0, Math.hypot(p.x - ox, p.z - oz) / dt, 4, dt); } else m.real = damp(m.real || 0, 0, 4, dt);
  if (!nt) for (const o of G.machines) if (o !== m && o.titan && !o.beast && o.back <= 0) { const dx = p.x - o.pos.x, dz = p.z - o.pos.z, dd = Math.hypot(dx, dz), R = m.r + o.r; if (dd < R && dd > .01) { p.x += dx / dd * (R - dd) * .5; p.z += dz / dd * (R - dd) * .5; } }
  if (u && I.tx != null) { const dx = I.tx - p.x, dz = I.tz - p.z, tr = W ? 1.5 : 2; m.hy += clamp(wrap(Math.atan2(dx, dz) - m.hy) * 5, -tr, tr) * dt; m.gp = damp(m.gp, clamp(Math.atan2(I.ty - p.y - (W ? m.H + (m.st === 'd' ? 2.9 : .7) : 1.95), Math.hypot(dx, dz)), W ? -.9 : -.2, .5), 6, dt); } else if (!u && !nt) m.hy = dampAng(m.hy, m.yaw, 1, dt);
  if (W) {
    let y = 0, n = 0; for (const l of m.rig.legs) if (!l.off) { y += l.t < 1 ? Math.min(l.a.y, l.b.y) : l.p.y; n++; } p.y = damp(p.y, y / (n || 1), 3, dt); m.bob = (m.bob || 0) + dt * (1 + sp); const hurtK = m.rig.lost ? 1 : 0; m.hull.position.set(p.x, p.y + m.H * (hurtK ? .88 : 1) + Math.sin(m.bob * 1.6) * .12, p.z); m.hull.rotation.set(hurtK * .1 + Math.sin(m.bob * .8) * .02, m.yaw, Math.cos(m.bob * .8) * .025 + hurtK * .08); m.head.rotation.y = m.hy - m.yaw; m.gun.rotation.x = -m.gp; m.hull.updateMatrixWorld(true);
    m.rig.update(dt, m.hull, p, m.yaw, m.vel, l => {
      sfx.stomp(l.p, m.st === 'c' ? 1 : .6); for (let i = 0; i < 5; i++) fx.dust(l.p.x + rand(-.8, .8), l.p.y + .2, l.p.z + rand(-.8, .8)); const dc = G.camera.position.distanceTo(l.p); if (dc < 30) fx.shake = Math.max(fx.shake, (1 - dc / 30) * .25);
      if (u) { G.crush(l.p.x, l.p.z, 1.2, l.p.y + 2.4, u); for (const a of [...G.agents]) if (a.alive && a.fac !== u.fac && !a.on && Math.abs(a.pos.y - l.p.y) < 1.5 && Math.hypot(a.pos.x - l.p.x, a.pos.z - l.p.z) < 1.7) hurt(a, 300, u, false); }
    });
    m.hits.length = 0; for (const [x, y2, z, r] of m.ball) { a2.set(x, y2, z).applyMatrix4(m.hull.matrixWorld); m.hits.push({ x: a2.x, y: a2.y, z: a2.z, r }); } m.rig.hits(m.hits, m.st === 'c' ? .55 : .5); if (m.hp < m.max * .4 && Math.random() < dt * 10) fx.smoke(p.x + rand(-1, 1), p.y + m.H + 1, p.z + rand(-1, 1), 1.6);
  } else {
    p.y = damp(p.y, groundAt(p.x, p.y + .2, p.z), 8, dt); m.hull.position.set(p.x, p.y + (m.st === 'c' ? .25 + Math.sin(G.time * 1.9) * .06 : 0), p.z); const fw = m.vel.x * s + m.vel.z * c; m.tl = damp(m.tl || 0, clamp((wv - fw) * -.012, -.06, .06), 4, dt); m.hull.rotation.set(m.tl, m.yaw, m.st === 'c' ? clamp(ws * .015, -.08, .08) : 0); m.head.position.x = 0; m.head.rotation.set(0, m.hy - m.yaw, 0); m.gun.rotation.x = -m.gp; m.gun.position.z = damp(m.gun.position.z, 0, 5, dt); m.hull.updateMatrixWorld(true); if (sp > 2 && Math.random() < dt * 22) fx.dust(p.x - s * 2.6 + rand(-1.2, 1.2), p.y + .2, p.z - c * 2.6 + rand(-1.2, 1.2)); if (m.hp < m.max * .4 && Math.random() < dt * 10) fx.smoke(p.x, p.y + 1.8, p.z, 1);
    if (u && sp > 2.5) for (const a of [...G.agents]) if (a.ok() && a.fac !== u.fac && !a.on && Math.abs(a.pos.y - p.y) < 1.6) { const dx = a.pos.x - p.x, dz = a.pos.z - p.z; if (Math.abs(dx * c - dz * s) < 1.9 && Math.abs(dx * s + dz * c) < 3) hurt(a, 300, u, false); }
    m.hits.length = 0; for (const [x, y2, z, r] of m.ball) { a2.set(x, y2, z).applyMatrix4(m.hull.matrixWorld); m.hits.push({ x: a2.x, y: a2.y, z: a2.z, r }); }
  }
  if (m.user !== u) return; if (u) { u.pos.copy(p); u.vel.copy(m.vel); u.speed = sp; u.ch.root.visible = false; u.ch.root.position.copy(p); u.yaw = m.yaw; if (I.fire) cannon(m, u, I); if (I.alt) chain(m, u, I); }
  if (m.charge && G.time > m.charge.t) { const q = m.charge, l = m.rig.legs[q.leg], s2 = q.src?.alive ? q.src : null; m.charge = null; G.net.shared(p, () => explode(l.p.x, l.p.y + 1.4, l.p.z, 4, 120, s2, 1.1)); if (!l.off) hurtMachine(m, 900, s2, q.leg, 1); } else if (m.charge && Math.sin(G.time * 18) > .6) { const l = m.rig.legs[m.charge.leg]; fx.flash(l.p.x, l.p.y + 1.4, l.p.z, 1, 'd'); }
  m.in = {}; if (!u && !G.net.guest && G.battle?.on && !G.battle.over && G.state !== 'menu') { const P = G.player, mine = m.sideOf === 'r', by = P?.alive && mine && Math.hypot(P.pos.x - p.x, P.pos.z - p.z) < 18; if (m.idle > (mine ? by ? 40 : W ? 22 : 30 : W ? 4 : 18)) { m.idle = 0; G.crew?.(m); } }
}
function dying(m, dt) {
  m.ft += dt; const p = m.pos; if (m.kind === 'walk') { // topples over like a tree
    const T = 1.9, u = Math.min(1, m.ft / T), C = m.st === 'c'; a3.set(m.fz, 0, -m.fx); q0.setFromAxisAngle(a3, u * u * (C ? 1.35 : .5)); m.g.quaternion.copy(q0); a1.copy(p).applyQuaternion(q0); m.g.position.set(p.x - a1.x, p.y - a1.y - u * u * (C ? .6 : 3.2) - Math.max(0, m.ft - 10) * 1.1, p.z - a1.z); if (Math.random() < dt * 16 && m.ft < 8) { const y = m.H * (1 - u * .7), x = p.x + m.fx * u * m.H * .8 + rand(-2, 2), z = p.z + m.fz * u * m.H * .8 + rand(-2, 2); fx.hit(x, p.y + y, z, 'd'); fx.smoke(x, p.y + y, z, 2); }
    if (u >= 1 && !m.by) { m.by = 1; m.ex = p.x + m.fx * m.H * (C ? .95 : .2); m.ez = p.z + m.fz * m.H * (C ? .95 : .2); explode(m.ex, p.y + 1, m.ez, 9, 220, null, 2.2); G.crush(m.ex, m.ez, 4, 4); fx.shake = Math.max(fx.shake, clamp(1.3 - G.camera.position.distanceTo(a2.set(m.ex, 1, m.ez)) / 45, 0, 1.2)); } if (m.ft > T + .8 && m.by === 1) { m.by = 2; explode(m.ex + rand(-2, 2), p.y + 1.5, m.ez + rand(-2, 2), 5, 80, null, 1.5); }
  } else { if (Math.random() < dt * 14) fx.smoke(p.x + rand(-1, 1), p.y + 1.4, p.z + rand(-1, 1), 1.6); if (m.ft > 10) m.g.position.y -= dt * .8; }
  if (m.ft > 14) { m.ft = 0; m.g.visible = false; m.hits.length = 0; }
}
/* ---------- guns ---------- */
const muzzle = (m, L) => { m.gun.updateWorldMatrix(true, false); return V(...L[m.side++ % L.length]).applyMatrix4(m.gun.matrixWorld); }, soft = {}, weak = w => soft[w.n] ||= { ...w, blast: [w.blast[0] * .85, w.blast[1] * .55] };
/** Points a mounted gun; returns the way out, or null if it cannot bear yet. */
function bear(m, u, I, L, w, own, cone) { const o = muzzle(m, L), v = V(I.tx - o.x, I.ty - o.y, I.tz - o.z).normalize(); a2.set(0, 0, 1).transformDirection(m.gun.matrixWorld); if (a2.dot(v) < cone) return null; const sp = u.isPlayer ? own : I.sp || .03; v.x += rand(-sp, sp); v.y += rand(-sp, sp) * .6; v.z += rand(-sp, sp); v.normalize(); m.heat += w.heat; if (m.heat >= 1) { m.hot = true; if (u.isPlayer) sfx.vent(); } return { o, v }; }
function cannon(m, u, I) { const w = WEP[m.kind]; if (m.cd > 0 || m.hot) return; const q = bear(m, u, I, m.muz, w, .002, u.isPlayer ? .86 : .95); if (!q) return; m.cd = w.rate; fireBolt(u, q.o, q.v, u.isPlayer ? w : weak(w), q.o, 1); fx.muzzle(q.o, q.v.x, q.v.y, q.v.z, G.side[u.fac], 3); sfx.cannon(u.isPlayer ? null : q.o); if (m.kind === 'tank') m.gun.position.z = -.45; if (u.isPlayer) fx.shake = Math.max(fx.shake, .3); }
function chain(m, u, I) { const w = WEP[m.kind + '2']; if (m.cd2 > 0 || m.hot) return; const q = bear(m, u, I, m.alt, w, .008, .7); if (!q) return; m.cd2 = w.rate; fireBolt(u, q.o, q.v, w, q.o, u.isPlayer ? 1 : .7); fx.muzzle(q.o, q.v.x, q.v.y, q.v.z, G.side[u.fac], 1.2); sfx.shot('turret', u.isPlayer ? null : q.o, u.isPlayer); }
/* ---------- crews ---------- */
export function crewAI(a) {
  const m = a.on, now = G.time, p = m.pos, W = m.kind === 'walk', g = a.goal ?? 2, post = G.battle.posts[g], pd = Math.hypot(post.x - p.x, post.z - p.z), dt = 1 / 60; a.ch.root.visible = false;
  if (now > (a.tT || 0)) { a.tT = now + .5; let b = null, bs = 1e9; for (const t of G.beast?.user.alive ? [...G.agents, G.beast.user] : G.agents) { if (!t.alive || t.fac === a.fac || now < (t.safeT || 0)) continue; const dd = Math.hypot(t.pos.x - p.x, t.pos.z - p.z); if (dd > 80 * (G.vis || 1) || dd < (W ? 3 : 0)) continue; const s = dd - (t === a.target ? 8 : 0) - (t.on?.titan ? 25 : 0) - (t.human ? 3 : 0); if (s < bs && los(p.x, p.y + m.ay + .6, p.z, t.pos.x, t.pos.y + (t.on?.ay || 1.2), t.pos.z)) { bs = s; b = t; } } a.target = b; a.vis = !!b; }
  if (now > (a.vpT || 0)) { a.vpT = now + .4; a.vp = flowPath(G.level.vflow[g], p.x, p.z, 16) || (W ? flowPath(G.level.flow[g][1], p.x, p.z, 16) : null); }
  const t = a.target?.alive ? a.target : null, q = a.vp && (a.vp.find(w => Math.hypot(w.x - p.x, w.z - p.z) > (W ? 5 : 4)) || a.vp.at(-1)), td = t ? Math.hypot(t.pos.x - p.x, t.pos.z - p.z) : 99, I = m.in; I.yaw = m.yaw; const hold = pd < (W ? 13 : 16) || (t && (td < 14 || (t.on?.titan && td < 28)));
  if (q && !hold) { I.yaw = Math.atan2(q.x - p.x, q.z - p.z); const e = Math.abs(wrap(I.yaw - m.yaw)); I.f = e < .5 ? t && td < 40 ? .65 : 1 : e < 1.2 ? .35 : .06; }
  if (now < (a.revT || 0)) { I.f = -.8; I.yaw = m.yaw + a.revS * .6; } else if (I.f > .3 && (m.real || 0) < .5) { if ((a.jam = (a.jam || 0) + dt) > 2) { a.jam = 0; a.revT = now + 1.5; a.revS = Math.random() < .5 ? -1 : 1; G.crush(p.x + Math.sin(m.yaw) * 2.5, p.z + Math.cos(m.yaw) * 2.5, 2.4, 3.6, a); } } else a.jam = 0;
  if (t) {
    const v = t.vel || m.vel, k = td / WEP[m.kind].v; I.tx = t.pos.x + v.x * k; I.tz = t.pos.z + v.z * k; I.ty = t.pos.y + (t.on?.ay || .5); I.sp = t.human ? [.05, .036, .026][G.diff] : .034;
    if (Math.abs(wrap(Math.atan2(t.pos.x - p.x, t.pos.z - p.z) - m.hy)) < .12) { if (now > (a.cnT || 0)) { I.fire = 1; if (m.cd <= 0) a.cnT = now + (W ? rand(1.1, 2.4) : rand(2, 3.4)); } else if (td < 70) { if ((a.bst = (a.bst || 0) - dt) < -1.2) a.bst = rand(.6, 1.4); if (a.bst > 0) { I.ty = t.pos.y + (t.on?.ay || 1.1); I.alt = 1; } } }
  } else { I.tx = p.x + Math.sin(m.yaw) * 30; I.tz = p.z + Math.cos(m.yaw) * 30; I.ty = p.y + m.ay; }
  if (post.own === a.fac && pd < 24 && !post.busy) a.goalT = 0;
}
/** The player at the controls. */
export function playerTitan(p, m, mx, mz, cam, ms, key, at) { Object.assign(m.in, { f: mz, s: mx, yaw: cam.yaw, boost: key.ShiftLeft || key.ShiftRight, tx: at.x, ty: at.y, tz: at.z, fire: ms.l, alt: ms.r }); p.pos.copy(m.pos); }
/* ---------- what E does beside one ---------- */
export function titanAct(p, m) {
  const foe = m.user ? m.user.fac !== 'r' : false, what = m.kind === 'walk' ? m.n + ' walker' : m.n; if (m.user?.isPlayer) return null;
  if (!foe) { if (p.cls === 'eng' && m.hp < m.max * .9 && !m.user) return { id: m, hold: 2, label: `Repair ${what}`, fn: () => { m.hp = m.max; m.rig?.reset(m.pos, m.yaw); if (G.net.guest) G.net.repair(m); G.score?.(20, 'Repair'); sfx.pickup(); } }; return { id: m, hold: 0, tap: 1, label: m.user ? `Take over the ${what}` : `Drive the ${what}`, fn: () => { if (m.user) { const u = m.user; dismount(u); u.noRide = G.time + 30; } mount(p, m); sfx.mount(); hud.hint('Left mouse: cannon.  Right mouse: rapid guns.  Shift: faster.  E: get out'); } }; }
  if (p.hero?.mys) return { id: m, hold: 0, tap: 1, label: 'Leap up and cut it open', fn: () => cutIn(p, m) };
  if (m.kind === 'walk' && p.nades > 0 && !m.charge) { let b = null, bd = 4; for (const l of m.rig.legs) if (!l.off) { const dd = Math.hypot(l.p.x - p.pos.x, l.p.z - p.pos.z); if (dd < bd) { bd = dd; b = l; } } if (b) return { id: m, hold: 1, label: 'Plant a charge on the leg', fn: () => { p.nades--; m.charge = { t: G.time + 2.6, leg: b.i, src: p }; sfx.click(700); hud.toast('Charge set. Run!'); } }; }
  return null;
}
/* ---------- blade heroes: up the side and through the roof ---------- */
function cutIn(p, m) { p.cut = { m, t: 0, o: p.pos.clone(), k: 0, n: 0 }; p.guard = false; p.ch.attack(3); sfx.swing(); }
export function cutStep(p, dt) {
  const C = p.cut, m = C.m; C.t += dt; p.safeT = G.time + .3; p.vel.set(0, 0, 0); p.vy = 0; p.air = true; const gone = m.dead || m.back > 0; a1.set(0, m.kind === 'walk' ? m.st === 'c' ? 2.9 : 3.9 : 2.4, -.4).applyMatrix4(m.hull.matrixWorld);
  if (C.t < .9) { const u = C.t / .9; p.pos.lerpVectors(C.o, a1, ez(u)); p.pos.y += Math.sin(u * PI) * 3; } else { p.pos.copy(a1); if ((C.n -= dt) <= 0) { C.n = .32; p.ch.attack(C.k++ % 3); sfx.swing(); sfx.parry(); hurtMachine(m, m.max * .045, p, null, 1); } for (let i = 0; i < 2; i++) fx.hit(p.pos.x + Math.sin(p.yaw) * .7 + rand(-.3, .3), p.pos.y + .2, p.pos.z + Math.cos(p.yaw) * .7 + rand(-.3, .3), G.side.r); fx.shake = Math.max(fx.shake, .15); }
  p.yaw += dt * .6; p.ch.pose({ vx: 0, vz: 0, aim: true, air: C.t < .9, pitch: -.4 }, dt); p.ch.root.position.copy(p.pos); p.ch.root.rotation.set(0, p.yaw, 0);
  if (C.t > 2.9 || gone) { p.cut = null; if (!gone) hurtMachine(m, 1e6, p, null, 1); G.stop = .35; p.vy = 8; p.vel.set(Math.sin(p.yaw) * -9, 0, Math.cos(p.yaw) * -9); p.pushT = G.time + 1.2; p.safeT = G.time + 4; p.ch.attack(3); p.cd = .6; }
}
