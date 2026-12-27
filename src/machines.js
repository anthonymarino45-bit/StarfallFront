// Ships, gun turrets and the hover skimmer. Fronts face +Z.
import * as THREE from 'three';
import { Kit } from './kit.js';
import { G, V, clamp, damp, dampAng, rand, d2, wrap, moveCircle, groundAt, nearestFree } from './core.js';
import { fireBolt, explode, hurt, WEP } from './agents.js';
import { fx } from './fx.js';
import { sfx } from './audio.js';
const PI = Math.PI, lerp = (a, b, t) => a + (b - a) * t;
/** Loft through rows of points. Its materials are double sided, so winding never matters. */
export function loft(rows, flat) { const p = [], ix = [], n = rows[0].length; for (const r of rows) for (const q of r) p.push(...q); for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + n; ix.push(a, a + 1, b, a + 1, b + 1, b); } let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); if (flat) g = g.toNonIndexed(); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; }
function keyed(K, z) { let i = 0; while (i < K.length - 2 && z > K[i + 1][0]) i++; const a = K[Math.max(0, i - 1)], b = K[i], c = K[i + 1], d = K[Math.min(K.length - 1, i + 2)], t = Math.min(1, Math.max(0, (z - b[0]) / (c[0] - b[0] || 1))); return b.map((_, k) => k ? .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3) : z); }
/** Arched body surface: K rows are [z, top, halfWidth]; px/py square the corners; yl drops a belly. */
export function shell(K, yb, px, py, yl = 0) { const at = (z, th, o = 0) => { const [, yt, w] = keyed(K, z), c = Math.cos(th), s = Math.sin(th), q = Math.pow(Math.abs(s), 2 / py); return [(w + o) * Math.sign(c) * Math.pow(Math.abs(c), 2 / px), s >= 0 ? yb + (yt + o - yb) * q : yb - yl * q * Math.min(1, w), z]; }; const z0 = K[0][0], z1 = K.at(-1)[0], full = yl ? 2 : 1; return { at, geo: (nz = 40, nt = 32) => loft([...Array(nz + 1)].map((_, j) => [...Array(nt * full + 1)].map((_, i) => at(lerp(z0, z1, j / nz), PI * i / nt)))), patch: (za, zb, ta, tb, o = .02, n = 12) => loft([...Array(n + 1)].map((_, j) => [...Array(n + 1)].map((_, i) => at(lerp(za, zb, j / n), lerp(ta, tb, i / n), o)))) }; }
/** Flat blade: root and tip chords [x, y, z0, z1, thickness]. */
const blade = (a, b) => loft([a, b].map(([x, y, z0, z1, t]) => [[x, y, z0], [x, y + t, lerp(z0, z1, .35)], [x, y + t * .7, lerp(z0, z1, .75)], [x, y, z1], [x, y - t * .6, lerp(z0, z1, .6)], [x, y, z0]]), true);

/* ---------- parked dropships and the fleet overhead ---------- */
export function dropship(k, x, y, z, ry, st) {
  const C = st === 'c', c = C ? 0x7f8c94 : 0x57463f, a = C ? 0xc8782c : 0x8e2a1c, li = C ? 'cyan' : 'red';
  k.at(x, y, z, ry, () => {
    const b = shell(C ? [[-6.2, 2.3, 1.1], [-5, 3.5, 2], [-2, 4.1, 2.3], [2, 4, 2.25], [4, 3.5, 1.95], [5.6, 2.7, 1.35], [6.5, 1.9, .6]] : [[-6, 2.2, 1.8], [-4, 4, 2.5], [0, 4.4, 2.4], [3, 3.4, 1.8], [6, 2.1, .9], [7.6, 1.4, .2]], 1.3, C ? 3.6 : 2.2, C ? 3 : 2, .5);
    k.geo('hull', c, b.geo(44, 30), 0, 0, 0); k.geo('glass', 0x141c22, b.patch(C ? 4 : 3.2, C ? 5.6 : 5.2, 1.0, 2.14, .03), 0, 0, 0); for (const s of [.25, PI - .25]) k.geo('paint', a, b.patch(-4.6, 2.5, s - .12, s + .12, .02), 0, 0, 0); k.geo('metal', 0x35322f, loft([[...Array(21)].map((_, i) => b.at(C ? -6.2 : -6, i / 20 * PI)), [...Array(21)].map(() => [0, 1.5, C ? -6.3 : -6.1])]), 0, 0, 0);
    for (const s of [-1, 1]) {
      k.geo('hull', c, blade([s * 1.8, 2.8, -3.6, 2, .34], C ? [s * 6.6, 3.5, -3.4, -1, .14] : [s * 6.4, 1.9, -5, -2.6, .12]), 0, 0, 0); k.geo('paint', a, blade([s * 5.4, C ? 3.36 : 2.12, -3.3, -.7, .22], [s * 6, C ? 3.44 : 2, -3.3, -.9, .2]), 0, 0, 0);
      k.cyl('hull', c, s * 4, 2.6, -1.6, .95, .85, 4.2, 26, PI / 2); k.cyl('metal', 0x2c2a28, s * 4, 2.6, .7, .7, .98, .6, 26, PI / 2); k.cyl('metal', 0x1c1a18, s * 4, 2.6, -3.9, .9, .7, .6, 26, PI / 2); k.cyl(li, 0xffffff, s * 4, 2.6, -4.1, .52, .52, .3, 22, PI / 2); for (const q of [-2.6, -.6]) k.cyl('metal', 0x4a4844, s * 4, 2.6, q, 1, 1, .22, 26, PI / 2);
      k.geo('hull', c, blade([s * 1.2, 3.4, -6, -3.6, .2], [s * 2.2, 5.8, -6.6, -5.2, .08]), 0, 0, 0); for (const q of [-3.4, 3]) { k.box('metal', 0x3c3a38, s * 1.7, .7, q, .22, 1.5, .3, 0, 0, s * .18); k.box('metal', 0x2e2c2a, s * 1.85, .08, q, .7, .16, .9); } k.cyl('metal', 0x2e2c2a, s * .9, 1.3, C ? 6 : 6.2, .09, .09, 2, 10, PI / 2); k.solid(s * 4, -1.6, 2, 5, .6, 3.6); k.box(li, 0xffffff, s * 2.05, 1.6, 1.5, .06, .08, 1.6);
    } k.solid(0, 0, 4.4, 12.4, 0, 4);
  });
}
export function warship(st) {
  const k = new Kit(false), C = st === 'c', c = C ? 0x9aa6ac : 0x6e5f58, dk = C ? 0x5c686e : 0x3e3430, li = C ? 'cyan' : 'amber'; let q = 5; const r = () => (q = q * 16807 % 2147483647) / 2147483647;
  const b = (m, x, y, z, w, h, d, col = c) => k.geo(m, col, new THREE.BoxGeometry(w, h, d), x, y, z), taper = (x, y, z, w, h, d, kw, kh) => { const g = new THREE.BoxGeometry(w, h, d), p = g.attributes.position; for (let n = 0; n < p.count; n++) if (p.getZ(n) > 0) { p.setX(n, p.getX(n) * kw); p.setY(n, p.getY(n) * kh); } g.computeVertexNormals(); k.geo('hull', c, g, x, y, z); };
  if (C) { // a long spine between two slab hulls, a fork at the bow
    b('hull', 0, 0, -8, 7, 8, 92); for (const t of [-1, 1]) { b('hull', t * 9, 0, -14, 8, 13, 58); taper(t * 9, 0, 28, 8, 13, 26, .55, .4); b('metal', t * 4.7, 0, -14, 2, 7, 60, dk); b('hull', t * 6, -1, 52, 2.2, 3, 30); b('hull', t * 13.4, 3, -24, 1.2, 4, 30, 0xb0763a); } b('hull', 0, 10, -30, 9, 6, 22); b('hull', 0, 14.5, -34, 14, 3, 9); b('hull', 0, 18, -36, 5, 5, 4); b('metal', 0, 24, -36, .6, 9, .6, dk);
  } else { // a hammerhead on a thick keel
    b('hull', 0, 0, -4, 12, 11, 70); taper(0, 0, 42, 34, 9, 18, .8, .5); b('hull', 0, 0, 29, 40, 12, 8); b('hull', 0, -11, -8, 6, 12, 52); taper(0, -12, 24, 6, 10, 14, .6, .3); for (const t of [-1, 1]) { b('hull', t * 10, 1, -26, 9, 14, 34); b('metal', t * 17, 4, 29, 4, 3, 15, dk); b('hull', t * 6.6, 3, 0, 1.4, 3, 40, 0x7a2a1c); } b('hull', 0, 9, -22, 8, 8, 20); b('hull', 0, 14, -24, 18, 3, 6);
  }
  for (let n = 0; n < 60; n++) { const t = r() < .5 ? -1 : 1, z = -46 + r() * 70; b(r() < .5 ? 'metal' : 'hull', t * (C ? 12.8 : 6.3 + (z < -10 ? 8 : 0)) * (.97 + r() * .04), -5 + r() * 10, z, .8 + r(), 1 + r() * 2, 2 + r() * 5, dk); b('hull', (r() - .5) * (C ? 22 : 12), C ? 6.7 : 5.8, z, 1 + r() * 4, .8 + r() * 1.2, 2 + r() * 5, r() < .3 ? dk : c); }
  for (const t of [-1, 1]) { for (let n = 0; n < 22; n++) b(li, t * (C ? 13.15 : 14.6), -3 + (n % 3) * 2.6, -40 + n * 1.7 * (C ? 1 : .8), .3, .4, r() * 1.2 + .3, 0xffffff); for (const y of [-3, 3]) { k.cyl('metal', 0x2c2a28, t * (C ? 9 : 10), y, C ? -45 : -45, 2.7, 2.1, 5, 20, PI / 2); k.cyl(C ? 'cyan' : 'red', 0xffffff, t * (C ? 9 : 10), y, -47.6, 2, 2, .4, 20, PI / 2); } }
  const g = k.build(); g.traverse(o => { o.castShadow = false; }); return g;
}

/* ---------- gun turrets: anyone may man them ---------- */
export const TURRETS = [[-8.6, 74, PI], [12, -69.5, 0], [-41, 8.5, 1.9], [41, -8.5, -1.24], [14, 4, PI / 2 + .4], [-14, -4, -PI / 2 + .4]].map(([x, z, yaw]) => ({ x, z, yaw, y: 0 })), setTurrets = l => l.forEach(([x, z, yaw], i) => Object.assign(TURRETS[i], { x, z, yaw }));
function turretMesh() {
  const b = new Kit(false); b.cyl('metal', 0x3e3c3a, 0, .1, 0, .62, .75, .2, 20); for (let i = 0; i < 3; i++) b.at(0, 0, 0, i * 2.094, () => { b.box('metal', 0x46443f, 0, .22, .55, .22, .16, .9, 0, .25); b.box('metal', 0x2e2c2a, 0, .06, .95, .34, .12, .3); }); b.cyl('metal', 0x55514a, 0, .6, 0, .2, .3, .9, 18); b.cyl('amber', 0xffffff, 0, .95, 0, .215, .215, .04, 18);
  const h = new Kit(false); h.box('paint', 0x6b675e, 0, .1, 0, .5, .34, .7); for (const s of [-1, 1]) { h.geo('paint', 0x7c766a, loft([[[s * .1, -.35, .3], [s * .1, .62, .22]], [[s * .5, -.4, .26], [s * .5, .5, .16]], [[s * .78, -.3, .02], [s * .72, .3, -.04]]]), 0, 0, 0); h.box('metal', 0x2c2a28, s * .16, -.05, -.42, .05, .05, .3); h.cyl('rubber', 0x1a1816, s * .16, -.02, -.58, .03, .03, .16, 10, .2); h.box('metal', 0x3a3836, s * .2, .08, .5, .16, .2, .5); h.cyl('metal', 0x2a2826, s * .2, .1, 1.1, .045, .055, .9, 14, PI / 2); h.cyl('metal', 0x1c1a18, s * .2, .1, 1.52, .065, .065, .2, 14, PI / 2); for (let i = 0; i < 4; i++) h.cyl('metal', 0x46443f, s * .2, .1, .85 + i * .13, .07, .07, .04, 14, PI / 2); } h.box('glass', 0x2a4a50, 0, .48, .12, .34, .2, .03); h.box('red', 0xffffff, 0, .29, -.3, .12, .03, .02);
  const g = new THREE.Group(), base = b.build(), head = h.build(); head.position.y = 1.12; head.rotation.order = 'YXZ'; g.add(base, head); return { g, head };
}
/* ---------- hover skimmer ---------- */
export const SKIMS = [[-17, 69, PI], [-23, 70, PI], [17, -69, 0], [23, -70, 0]].map(([x, z, yaw]) => ({ x, z, yaw, y: 0, home: z > 0 ? 'c' : 'd' }));
function skimMesh(st) {
  const C = st === 'c', c = C ? 0x6f8088 : 0x5e463c, a = C ? 0xc8782c : 0x9a2c1c, li = C ? 'cyan' : 'red', k = new Kit(false);
  const b = shell([[-1.9, .5, .3], [-1.5, .74, .5], [-.8, .7, .5], [-.1, .62, .42], [.5, .8, .44], [1.1, .78, .4], [1.9, .56, .26], [2.4, .38, .1]], .34, 3, 2.4, .26);
  k.geo('paint', c, b.geo(44, 24), 0, 0, 0); k.geo('paint', a, b.patch(.9, 2.2, 1.3, 1.84, .008), 0, 0, 0); k.box('rubber', 0x191715, 0, .72, -.42, .42, .14, 1); k.box('rubber', 0x191715, 0, .84, -.98, .4, .3, .14, 0, -.25); k.box('metal', 0x2c2a28, 0, .88, .42, .3, .2, .2, 0, .4); k.geo('glass', 0x5a7a80, loft([[...Array(9)].map((_, i) => [(i / 8 - .5) * .7, .74 + .02 * Math.sin(i / 8 * PI), .95 - .2 * Math.abs(i / 4 - 1)]), [...Array(9)].map((_, i) => [(i / 8 - .5) * .56, 1.16 - .1 * Math.abs(i / 4 - 1) ** 2, .62 - .15 * Math.abs(i / 4 - 1)])]), 0, 0, 0);
  for (const s of [-1, 1]) {
    k.cyl('metal', 0x2e2c2a, s * .26, .98, .34, .025, .025, .34, 10, 0, PI / 2 + s * .25); k.cyl('rubber', 0x151312, s * .36, 1.0, .32, .034, .034, .14, 10, 0, PI / 2 + s * .25);
    k.geo('paint', c, blade([s * .36, .36, -1.5, .7, .1], [s * 1.12, .22, -1.5, -.1, .05]), 0, 0, 0); k.cyl('metal', 0x35322f, s * 1.1, .26, -.75, .2, .16, 1.9, 18, PI / 2); k.cyl('metal', 0x1c1a18, s * 1.1, .26, -1.78, .2, .16, .2, 18, PI / 2); k.cyl(li, 0xffffff, s * 1.1, .26, -1.85, .12, .12, .1, 16, PI / 2); k.sph('paint', a, s * 1.1, .26, .26, .18, .18, .4, 0, 16);
    k.box('metal', 0x3a3836, s * .52, .4, .9, .16, .16, .7); k.cyl('metal', 0x242220, s * .52, .4, 1.6, .035, .045, .9, 12, PI / 2); k.cyl('metal', 0x161412, s * .52, .4, 2.02, .052, .052, .14, 12, PI / 2); k.box(li, 0xffffff, s * .3, .5, 2.0, .1, .03, .2); k.box('metal', 0x2e2c2a, s * .42, .42, -.2, .1, .08, .5);
  } k.cyl('metal', 0x1c1a18, 0, .5, -1.95, .24, .3, .3, 20, PI / 2); k.cyl(li, 0xffffff, 0, .5, -2.08, .2, .2, .1, 18, PI / 2); return k.build();
}
let pool = null; const _o = V(), _d = V(), _m = V();
G.armored = m => m && (m.kind === 'skim' || m.titan);
/** Fresh turrets and skimmers for a battle. */
export function startMachines() {
  if (!pool) pool = { t: TURRETS.map(s => { const m = turretMesh(); m.g.position.set(s.x, s.y, s.z); G.scene.add(m.g); return m; }), s: SKIMS.map(s => { const g = skimMesh(s.home); g.rotation.order = 'YXZ'; G.scene.add(g); return g; }) };
  G.machines = [...TURRETS.map((s, i) => ({ kind: 'turret', ...pool.t[i], x: s.x, y: s.y, z: s.z, home: s.yaw, yaw: s.yaw, pitch: 0, hp: 240, max: 240, user: null, heat: 0, hot: false, cd: 0, side: 1, back: 0 })), ...SKIMS.map((s, i) => ({ kind: 'skim', g: pool.s[i], fac: s.home, sp: s, pos: V(s.x, 0, s.z), vel: V(), yaw: s.yaw, roll: 0, hp: 420, max: 420, user: null, heat: 0, hot: false, cd: 0, side: 1, back: 0 }))];
  pool.t.forEach((m, i) => { m.g.position.set(TURRETS[i].x, TURRETS[i].y, TURRETS[i].z); m.head.rotation.set(0, TURRETS[i].yaw, 0); }); for (const m of G.machines) { m.g.visible = true; m.boom = s => wreck(m, s); if (m.kind === 'skim') placeSkim(m); }
}
export const placeSkim = m => { m.pos.set(m.sp.x, 0, m.sp.z); m.vel.set(0, 0, 0); m.yaw = m.sp.yaw; m.hp = m.max; m.user = null; m.back = 0; m.heat = 0; m.hot = false; m.g.visible = true; };
export const seat = m => m.kind === 'turret' ? { x: m.x - Math.sin(m.yaw) * .98, z: m.z - Math.cos(m.yaw) * .98 } : m.pos;
export function mount(a, m) { if (m.user || m.back > 0) return false; m.user = a; a.on = m; a.path = null; a.cov = a.tac = a.micro = null; a.ch.setWeapon(m.kind === 'turret' ? 'grips' : 'bars'); a.lean = a.lx = a.lz = 0; a.crouch = false; return true; }
export function dismount(a) { const m = a.on; if (!m) return; m.user = null; a.on = null; if (m.kind === 'skim') { const n = nearestFree(m.pos.x - Math.cos(m.yaw) * 1.6, m.pos.z + Math.sin(m.yaw) * 1.6); a.pos.x = n.x; a.pos.z = n.z; a.pos.y = groundAt(n.x, m.pos.y + .3, n.z); } else if (m.titan) { m.in = {}; a.ch.root.visible = true; const n = nearestFree(m.pos.x - Math.cos(m.yaw) * 3.6, m.pos.z + Math.sin(m.yaw) * 3.6); a.pos.x = n.x; a.pos.z = n.z; a.pos.y = groundAt(n.x, m.pos.y + .5, n.z); } else { const n = nearestFree(a.pos.x, a.pos.z); a.pos.x = n.x; a.pos.z = n.z; } a.vel.set(0, 0, 0); a.ch.root.rotation.set(0, a.yaw, 0); if (a.ok()) a.ch.setWeapon(a.weapon); }
/** Fires a mounted gun at a world point. Returns true if it shot. */
export function mountFire(m, a, tx, ty, tz, spread = .006) {
  if (m.cd > 0 || m.hot) return false; const w = WEP[m.kind]; m.cd = w.rate; m.heat += w.heat; if (m.heat >= 1) { m.hot = true; if (a.isPlayer) sfx.vent(); } m.side = -m.side; const c = Math.cos(m.yaw), s = Math.sin(m.yaw);
  if (m.kind === 'turret') _o.set(m.x + c * .2 * m.side + s * 1.6 * Math.cos(m.pitch), m.y + 1.2 + Math.sin(m.pitch) * 1.6, m.z - s * .2 * m.side + c * 1.6 * Math.cos(m.pitch)); else _o.set(m.pos.x + c * .52 * m.side + s * 2, m.pos.y + .85, m.pos.z - s * .52 * m.side + c * 2);
  _d.set(tx - _o.x, ty - _o.y, tz - _o.z).normalize(); _d.x += rand(-1, 1) * spread; _d.y += rand(-1, 1) * spread; _d.z += rand(-1, 1) * spread; _d.normalize(); fireBolt(a, _o, _d, w, _o, a.isPlayer ? 1 : .75); fx.muzzle(_o, _d.x, _d.y, _d.z, G.side[a.fac], 1.2); sfx.shot('turret', a.isPlayer ? null : _o, a.isPlayer); if (a.isPlayer) fx.shake = Math.max(fx.shake, .05); return true;
}
/** Nearest machine struck by a ray: only skimmers with an enemy aboard stop small arms. */
export function hitMachine(ox, oy, oz, dx, dy, dz, max, fac) { let b = null, bt = max, leg; for (const m of G.machines || []) { if (m.titan) { if (m.back > 0 || m.dead || (m.user ? m.user.fac : m.sideOf) === fac) continue; const X = ox - m.pos.x, Z = oz - m.pos.z; if (Math.abs(X * dz - Z * dx) > (m.wide || 9) * Math.hypot(dx, dz)) continue; for (const s of m.hits) { const px = ox - s.x, py = oy - s.y, pz = oz - s.z, B = px * dx + py * dy + pz * dz, D = B * B - (px * px + py * py + pz * pz - s.r * s.r); if (D < 0) continue; const t = -B - Math.sqrt(D); if (t > 0 && t < bt) { bt = t; b = m; leg = s.leg; } } continue; } if (m.kind !== 'skim' || m.back > 0 || !m.user || m.user.fac === fac) continue; const px = ox - m.pos.x, py = oy - m.pos.y - .85, pz = oz - m.pos.z, B = px * dx + py * dy + pz * dz, C = px * px + py * py + pz * pz - 1.35, D = B * B - C; if (D < 0) continue; const t = -B - Math.sqrt(D); if (t > 0 && t < bt) { bt = t; b = m; leg = undefined; } } return b ? { m: b, t: bt, leg } : null; }
export function hurtMachine(m, dmg, src, leg, blast) {
  if (G.net.on && G.net.hurtM(m, dmg, src, leg, blast)) return; if (m.hurt) return m.hurt(dmg, src, leg, blast);
  if (m.back > 0) return; m.hp -= dmg; m.src = src; if (m.user?.isPlayer) { fx.shake = Math.max(fx.shake, .15); } if (m.hp > 0) return; if (G.net.on) { G.net.dead(m, src); G.net.quiet(() => wreck(m, src)); } else wreck(m, src);
}
function wreck(m, src) {
  const u = m.user, x = m.kind === 'skim' ? m.pos.x : m.x, y = m.kind === 'skim' ? m.pos.y : m.y, z = m.kind === 'skim' ? m.pos.z : m.z; if (u) { dismount(u); u.safeT = 0; u.hp = Math.min(u.hp, 1); hurt(u, 999, src); } m.back = m.kind === 'skim' ? 30 : 40; if (m.kind === 'skim') m.g.visible = false; explode(x, y + .6, z, 5, 90, src || { fac: null, pos: { x, y, z } }, 1.3);
}
G.onBlast = (x, z, R, dmg, src) => { for (const m of G.machines || []) { const p = m.pos || m, d = Math.max(0, Math.hypot(p.x - x, p.z - z) - (m.titan ? m.r : 0)); if (m.titan && m.back <= 0 && m.rig) { let L = null, ld = R * .6; for (const l of m.rig.legs) if (!l.off) { const q = Math.hypot(l.p.x - x, l.p.z - z); if (q < ld) { ld = q; L = l; } } if (L) { hurtMachine(m, dmg * .8, src, L.i, 1); continue; } } if (m.back > 0 || d > R * .8 || (src && m.user && m.user.fac === src.fac)) continue; hurtMachine(m, dmg * (1 - d / R * .6), src, undefined, 1); } };
/** Sits a rider on a skimmer. */
export function ridePose(a, m, dt) { const c = a.ch, s = Math.sin(m.yaw), k = Math.cos(m.yaw); a.pos.copy(m.pos); a.vel.copy(m.vel); a.speed = Math.hypot(m.vel.x, m.vel.z); a.yaw = m.yaw; c.side = 1; c.pose({ vx: 0, vz: 0, ride: 1, aim: true, pitch: 0 }, dt); c.root.rotation.order = 'YXZ'; c.root.position.set(m.g.position.x - s * .16, m.g.position.y + .2, m.g.position.z - k * .16); c.root.rotation.copy(m.g.rotation); }
/** Someone at the controls of a skimmer. inp: {f, s, boost, yaw} */
export function drive(m, inp, dt) {
  const turn = wrap(inp.yaw - m.yaw); m.yaw += clamp(turn * 4, -2.4, 2.4) * dt; const s = Math.sin(m.yaw), c = Math.cos(m.yaw), top = inp.boost && inp.f > 0 ? 26 : 19; m.vel.x += (s * inp.f * top - c * inp.s * 9) * dt * 1.15; m.vel.z += (c * inp.f * top + s * inp.s * 9) * dt * 1.15; const fw = m.vel.x * s + m.vel.z * c, lx = m.vel.x - s * fw, lz = m.vel.z - c * fw, kl = Math.exp(-2.6 * dt), kf = Math.exp(-1.05 * dt); m.vel.x = s * fw * kf + lx * kl; m.vel.z = c * fw * kf + lz * kl;
  m.roll = damp(m.roll, clamp(turn * .9, -.4, .4) + inp.s * .12, 5, dt); m.tilt = damp(m.tilt || 0, clamp(inp.f * .06 - fw * .004, -.1, .1), 4, dt);
}
export function updateMachines(dt) {
  for (const m of G.machines || []) {
    m.cd -= dt; m.heat = Math.max(0, m.heat - dt * (m.hot ? .45 : .17)); if (m.hot && m.heat <= .05) m.hot = false; if (m.user && !m.user.ok()) { const u = m.user; m.user = null; u.on = null; }
    if (m.titan) { m.tick(dt); continue; } const nt = G.net.on && G.net.drives(m), gs = G.net.guest; if (m.kind === 'turret') { if (m.back > 0) { if (!gs) m.back -= dt; m.head.rotation.set(.5, m.yaw, .2); if (Math.random() < dt * 5) fx.smoke(m.x, 1.1, m.z, .7); if (m.back <= 0) m.hp = m.max; } else { if (nt) G.net.move(m, dt); else if (!m.user) { m.yaw = dampAng(m.yaw, m.home, 1, dt); m.pitch = damp(m.pitch, 0, 1, dt); } m.head.rotation.set(-m.pitch, m.yaw, 0); } continue; }
    if (m.back > 0) { if (gs) continue; m.back -= dt; if (m.back <= 0) placeSkim(m); continue; }
    if (nt) G.net.move(m, dt); const p = m.pos, ox = p.x, oz = p.z; if (!m.user && !nt) { const k = Math.exp(-2 * dt); m.vel.multiplyScalar(k); m.roll *= k; } const sp = Math.hypot(m.vel.x, m.vel.z), n = nt ? 0 : Math.ceil(sp * dt / .25) || 1; for (let i = 0; i < n; i++) { p.x += m.vel.x * dt / n; p.z += m.vel.z * dt / n; moveCircle(p, 1.1, 1.4); } if (sp > .5 && !nt) { m.vel.x = lerp(m.vel.x, (p.x - ox) / dt, .6); m.vel.z = lerp(m.vel.z, (p.z - oz) / dt, .6); }
    p.y = damp(p.y, groundAt(p.x, p.y + .1, p.z), 9, dt); m.g.position.set(p.x, p.y + .38 + Math.sin(G.time * 2.2 + m.sp.x) * .05, p.z); m.g.rotation.set(m.tilt || 0, m.yaw, -m.roll);
    if (sp > 4 && Math.random() < dt * 24) fx.dust(p.x - Math.sin(m.yaw) * 1.6, p.y + .1, p.z - Math.cos(m.yaw) * 1.6); if (m.hp < m.max * .45 && Math.random() < dt * 14) fx.smoke(p.x, p.y + .8, p.z, .7);
    if (m.user && sp > 6.5) for (const a of G.agents) if (a.ok() && a.fac !== m.user.fac && !a.on && Math.abs(a.pos.y - p.y) < 1.2 && d2(a.pos, p) < 1.45) hurt(a, 300, m.user); // run down
    if (!m.user && !gs && Math.hypot(p.x - m.sp.x, p.z - m.sp.z) > 25) { m.idle = (m.idle || 0) + dt; if (m.idle > 45) { m.idle = 0; placeSkim(m); } } else m.idle = 0;
  }
}
