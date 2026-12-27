// Procedural skinned characters: one draw call each, animated with two-bone IK.
import * as THREE from 'three';
import { G, clamp, lerp, damp, rand } from './core.js';
import { SPEC as WM, weaponMesh } from './guns.js';
export { weaponMesh };
import { MOVES, slash } from './blades.js';
import { humanGeo, clothTex, realism } from './human.js';
const B = ['hips', 'spine', 'head', 'uaL', 'laL', 'haL', 'uaR', 'laR', 'haR', 'ulL', 'llL', 'ftL', 'ulR', 'llR', 'ftR'];
const PAR = { spine: 'hips', head: 'spine', uaL: 'spine', laL: 'uaL', uaR: 'spine', laR: 'uaR', haL: 'laL', haR: 'laR', ulL: 'hips', llL: 'ulL', ftL: 'llL', ulR: 'hips', llR: 'ulR', ftR: 'llR' };
const UL = .45, LL = .42, UA = .29, LA = .26, HIP = .93;
// Characters face +Z, so their left side is +X.
const OFF = { hips: [0, HIP, 0], spine: [0, .06, 0], head: [0, .517, .012], uaL: [.172, .44, -.004], laL: [0, -UA, 0], uaR: [-.172, .44, -.004], laR: [0, -UA, 0], haL: [0, -LA, 0], haR: [0, -LA, 0], ulL: [.1, -.03, 0], llL: [0, -UL, 0], ftL: [0, -LL, 0], ulR: [-.1, -.03, 0], llR: [0, -UL, 0], ftR: [0, -LL, 0] };
const WP = {}; for (const b of B) { const p = PAR[b] ? WP[PAR[b]] : [0, 0, 0]; WP[b] = OFF[b].map((v, i) => v + p[i]); }

/* Two armies, four trades each. c: Meridian Compact. d: Ossuran Directorate. */
const C0 = { fac: 'c', top: 0x2c3136, leg: 0x30353a, plate: 0x66767f, trim: 0x3d4a52, accent: 0xc8742a, glow: 0x58d8ff }, D0 = { fac: 'd', top: 0x1e1b1a, leg: 0x211d1b, plate: 0x4a3a30, trim: 0x8c7a5c, accent: 0x7a2016, glow: 0xff4208 };
const KINDS = {
  c_rifle: { ...C0, cls: 'rifle', skin: 0xc49578 }, c_rifle2: { ...C0, cls: 'rifle', fem: 1, hair: 0x5a3820, eye: 0x44583a, skin: 0xd0a288 }, c_heavy: { ...C0, cls: 'heavy', accent: 0xb89a3a, plate: 0x5f6c70, skin: 0x8a5c3e, hair: 0x14100c, beard: 1 }, c_sniper: { ...C0, cls: 'sniper', accent: 0x6f7c56, plate: 0x6c766c, cloak: 0x5a5440, fem: 1, hair: 0x1c1410, skin: 0xb07e5e }, c_eng: { ...C0, cls: 'eng', accent: 0x2f9a9a, plate: 0x838a86, old: 1, skin: 0xbf8f70, eye: 0x5a6a78, hair: 0x6a625a },
  c_van: { ...C0, cls: 'rifle', big: 1, accent: 0x2f7ad0, plate: 0x8e9aa4, trim: 0x2c3d5a, skin: 0xa87858, hair: 0x201812, beard: 1 }, c_jump: { ...C0, cls: 'jump', fem: 1, accent: 0xd8b83a, plate: 0x4e5c66, skin: 0xd8ae90, hair: 0x8a4a20, eye: 0x3a5a6a },
  c_hero: { ...C0, cls: 'hero', cape: 1, cloak: 0x1f4f86, fem: 1, plate: 0x7f95b0, trim: 0xb08a38, accent: 0xd8a23c, top: 0x24364e, leg: 0x24303e, glow: 0x9aeaff, skin: 0x8e5e42, hair: 0x18110c, eye: 0x4a3420 }, d_hero: { ...D0, cls: 'hero', cape: 1, big: 1, cloak: 0x5a140c, plate: 0x2a2422, trim: 0xb0803a, accent: 0xb83a14, glow: 0xffa020 },
  c_mys: { ...C0, cls: 'mys', cape: 1, hood: 1, cloak: 0x8a9a96, top: 0x3a5058, leg: 0x2c3c44, plate: 0x46606a, trim: 0x8aa0a0, accent: 0x4a8c90, fem: 1, skin: 0xa8764e, hair: 0x2a1c14, eye: 0x4c8c9a, glow: 0x80ffe8 }, d_mys: { ...D0, cls: 'mys', cape: 1, hood: 1, cloak: 0x1c1614, plate: 0x4c1812, trim: 0x8c5a30, accent: 0xc0401a, glow: 0xffc040 },
  d_van: { ...D0, cls: 'rifle', big: 1, plate: 0x5a2a20, trim: 0xb09058, accent: 0x9a8a5c }, d_jump: { ...D0, cls: 'jump', plate: 0x5e4c34, accent: 0xc08020 },
  d_rifle: { ...D0, cls: 'rifle' }, d_heavy: { ...D0, cls: 'heavy', plate: 0x3c322c, accent: 0x8a6a2c }, d_sniper: { ...D0, cls: 'sniper', plate: 0x443a30, accent: 0x6a5a40, cloak: 0x3e3228, hood: 1 }, d_eng: { ...D0, cls: 'eng', plate: 0x544030, accent: 0xa8661e }
};
export const kindFor = (fac, cls) => cls.startsWith('hero') ? cls[4] + (cls[5] ? '_mys' : '_hero') : cls === 'rifle' && fac === 'c' && Math.random() < .5 ? 'c_rifle2' : fac + '_' + cls;
const gc = {}; let mat;

/* ---------- two-bone IK ---------- */
const DN = new THREE.Vector3(0, -1, 0), _d = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Vector3(), _f = new THREE.Vector3(), _q = new THREE.Quaternion();
function ik(S, T, a, b, pole, up, lo, tot) {
  _d.subVectors(T, S); let l = _d.length() || .001; _d.divideScalar(l); l = clamp(l, Math.abs(a - b) + .02, a + b - .002);
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize(); const ca = (a * a + l * l - b * b) / (2 * a * l), sa = Math.sqrt(Math.max(0, 1 - ca * ca));
  _e.copy(_d).multiplyScalar(a * ca).addScaledVector(_p, a * sa); _f.copy(_d).multiplyScalar(l).sub(_e).normalize(); _e.normalize();
  up.quaternion.setFromUnitVectors(DN, _e); lo.quaternion.setFromUnitVectors(DN, _f); if (tot) tot.copy(lo.quaternion); lo.quaternion.premultiply(_q.copy(up.quaternion).invert());
}
const KNEE = new THREE.Vector3(0, 0, 1), ELR = new THREE.Vector3(-.4, -1, -.3), ELL = new THREE.Vector3(.32, -1, -.05), tS = new THREE.Vector3(), tT = new THREE.Vector3(), tQ = new THREE.Quaternion();

/* Hand bones: fingers run along -Y, the index finger is at +Z, and the palm faces inward (-X on the left hand, +X on the right). HOLD is the middle of the closed fist. */
const HOLD = new THREE.Vector3(.03, -.083, .003), hP = new THREE.Vector3(), hP2 = new THREE.Vector3(), hQ = new THREE.Quaternion(), hQ2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _pole = new THREE.Vector3(), _m = new THREE.Matrix4(), hx1 = new THREE.Vector3(), hy1 = new THREE.Vector3(), hz1 = new THREE.Vector3(), holds = new Map();
/** Wrist position and hand orientation, in gun space, for hand sd (1 left, -1 right) firing or supporting. */
function hold(g, sd, fire, P, Q) {
  let c = holds.get(g); if (!c) holds.set(g, c = {}); const key = sd + (fire ? 'f' : 's');
  if (!c[key]) {
    const under = !fire && g.under, n = under ? hx1.set(.3 * sd, .95, 0) : hx1.set(-sd, 0, 0), pt = fire ? g.grip : g.fore, F = under ? hy1.set(-.62 * sd, .3, .7) : hy1.set(fire || g.wrap ? 0 : -.0, fire ? Math.sin(g.tilt) : g.wrap ? -.1 : .12, fire ? Math.cos(g.tilt) : 1); n.normalize(); F.addScaledVector(n, -F.dot(n)).normalize();
    n.multiplyScalar(-sd); F.negate(); hz1.crossVectors(n, F); const q = new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(n, F, hz1)); const p = new THREE.Vector3(-sd * HOLD.x, HOLD.y, HOLD.z).applyQuaternion(q).negate().add(new THREE.Vector3(...pt)); if (!fire && g.wrap) p.x += sd * .022; c[key] = { p, q };
  }
  P.copy(c[key].p); Q.copy(c[key].q);
}
export const CHAR_KINDS = () => Object.keys(KINDS), GUNS = () => Object.keys(WM);
export class Char {
  constructor(kind) {
    if (!mat) { const [ct, cn] = clothTex(); mat = realism([new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .95, map: ct, normalMap: cn, normalScale: new THREE.Vector2(.55, .55), sheen: .35, sheenRoughness: .8, sheenColor: new THREE.Color(.4, .38, .34) }), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .56 }), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .08 }), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .3, side: THREE.DoubleSide })], WP); mat.push(new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.9, 1.9, 1.9) })); }
    this.root = new THREE.Group(); const gg = gc[kind] || (gc[kind] = { lo: humanGeo({ id: kind, ...KINDS[kind], q: .22, lo: 1 }, B, WP), hi: humanGeo({ id: kind, ...KINDS[kind] }, B, WP), mid: humanGeo({ id: kind, ...KINDS[kind], q: .5 }, B, WP) }), g = gg.hi; this.gg = gg; this.mesh = new THREE.SkinnedMesh(g, mat); this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .9, 0), 1.6); this.mesh.castShadow = this.mesh.receiveShadow = true; this.b = {};
    const bones = B.map(n => { const o = new THREE.Bone(); o.position.set(...OFF[n]); this.b[n] = o; return o; }); for (const n of B) (PAR[n] ? this.b[PAR[n]] : this.mesh).add(this.b[n]);
    this.root.add(this.mesh); this.root.updateMatrixWorld(true); this.mesh.bind(new THREE.Skeleton(bones)); this.mesh.scale.setScalar(rand(.965, 1.03)); this.wep = new THREE.Group(); this.b.spine.add(this.wep);
    this.ph = Math.random() * 6; this.aim = 0; this.cr = 0; this.kick = 0; this.throwT = 0; this.fall = 0; this.fallDir = Math.random() < .6 ? -1 : 1; this.mvx = 0; this.mvz = 0; this.spd = 0; this.sway = Math.random() * 9; this.flinch = 0; this.rl = 0; this.side = this.hs = 1; this.ln = 0;
  }
  setWeapon(t) { if (this.wt === t && t) return; this.wt = t; this.wep.clear(); if (t) this.wep.add(weaponMesh(t)); }
  /** Starts blade move m. */
  attack(m) { this.mv = this.atkM = m; this.swing = 1; this.atk = (this.atk || 0) + 1; }
  muzzle(out) { const w = WM[this.wt]; this.wep.updateWorldMatrix(true, false); return out.set(0, .03, w ? w.muz : .3).applyMatrix4(this.wep.matrixWorld); }
  /** s: {vx,vz (local m/s), crouch, aim, pitch, reload(0..1), sprint, down, dead, air} */
  pose(s, dt) {
    this.ps = s;
    if (G.camera) { const dd = this.root.position.distanceTo(G.camera.position) * G.camera.fov / 62, cur = this.mesh.geometry, w = dd > (cur === this.gg.lo ? 32 : 36) ? this.gg.lo : dd > (cur === this.gg.hi ? 9 : 8) ? this.gg.mid : this.gg.hi; if (this.mesh.geometry !== w) this.mesh.geometry = w; }
    const b = this.b; this.mvx = damp(this.mvx, s.vx, 10, dt); this.mvz = damp(this.mvz, s.vz, 10, dt); const sp = this.spd = Math.hypot(this.mvx, this.mvz);
    this.cr = damp(this.cr, s.crouch === 2 ? 1.4 : s.crouch ? 1 : 0, 9, dt); this.aim = damp(this.aim, s.aim ? 1 : 0, 14, dt); this.kick = damp(this.kick, 0, 16, dt); this.flinch = damp(this.flinch, 0, 8, dt); this.sway += dt; this.throwT = Math.max(0, this.throwT - dt);
    const lying = s.dead || s.down; this.fall = lying ? Math.min(1, this.fall + dt * 1.9) : Math.max(0, this.fall - dt * 2.5);
    const stride = .46 + .125 * sp, mov = clamp(sp / 1.2, 0, 1); const tn = this.tn = damp(this.tn || 0, s.turn || 0, 8, dt) * (1 - mov * .0), step = Math.max(mov, tn * .55 * (1 - mov)); this.ph += dt * (sp * Math.PI / stride + tn * (1 - mov) * 6.5); const run = clamp((sp - 2.5) / 3, 0, 1);
    const ride = s.ride ? 1 : 0, bob = Math.abs(Math.sin(this.ph)) * (.03 + run * .035) * mov; const hipY = ride ? .62 : lerp(HIP - .015, .56, this.cr) - run * .035 + bob - .02 * mov + (this.ez = damp(this.ez || 0, s.waiting ? 1 : 0, 4, dt)) * (1 - this.cr) * (.05 - .025 * mov);
    const H = this.hs = damp(this.hs, this.side, 11, dt), sw = 1 - H * H; this.ln = damp(this.ln, s.lean || 0, 10, dt); const hx = -this.ln * .14; const ws = Math.sin(this.ph) * .022 * mov * (1 - run * .4) + Math.sin(this.sway * .37) * .016 * (1 - mov) * (1 - this.aim) + (this.wt8 || 0) * .045; this.wt8 = damp(this.wt8 || 0, (s.shift || 0) * (1 - mov), 2.2, dt); this.hy = damp(this.hy || 0, s.hy || 0, 3.5, dt); this.hp = damp(this.hp || 0, s.hp || 0, 3.5, dt); this.cy = damp(this.cy || 0, s.carry || 0, 4, dt); if (s.gest) { if (!this.gk || this.gw < .05) { this.gk = s.gest; this.gt = 0; } } this.gw = damp(this.gw || 0, s.gest && s.gest === this.gk ? 1 : 0, 4, dt); this.gt = (this.gt || 0) + dt; this.look = (s.waiting ? .25 : 1) * (1 - this.aim) * (1 - run); b.hips.position.set(hx + ws, hipY, -.07 * this.cr); const ux = sp > .05 ? this.mvx / sp : 0, uz = sp > .05 ? this.mvz / sp : 1;
    b.hips.rotation.y = Math.sin(this.ph) * .1 * mov;
    for (const sd of [1, -1]) {
      const L = sd > 0 ? 'L' : 'R', ph = this.ph + (sd > 0 ? 0 : Math.PI), c = Math.cos(ph) * stride * .5 * mov, lift = Math.max(0, -Math.sin(ph)) * (.1 + run * .2) * step + (s.air ? .22 : 0);
      tS.set(OFF['ul' + L][0], OFF['ul' + L][1], 0); tT.set(sd * (.1 + .05 * this.cr) + ux * c - hx - ws, .085 + lift - hipY, uz * c + .07 * this.cr + (this.cr * (sd * H * .18 - .02)) * (1 - mov * .6) - run * Math.max(0, -Math.sin(ph)) * .18);
      KNEE.set(sd * .12, 0, 1); if (ride) { tT.set(sd * .29, -.45, .12); KNEE.x = sd * .5; } ik(tS, tT, UL, LL, KNEE, b['ul' + L], b['ll' + L], tQ); b['ft' + L].quaternion.copy(tQ.invert()); b['ft' + L].rotateY(sd * .16); b['ft' + L].rotateX(Math.max(0, -Math.sin(ph)) * .55 * mov * (uz >= 0 ? 1 : -.4));
    }
    const pistol = this.wt === 'pistol' || this.wt === 'launcher' || !!(WM[this.wt] || WM.rifle).none, lean = run * .17 * uz + this.cr * .3 + ride * .42; const pit = -(s.pitch || 0) * .75; b.spine.rotation.set(lean + Math.sin(this.sway * 1.6) * .009 + pit * this.aim - this.kick * .07 + this.flinch * .25, -Math.sin(this.ph) * .12 * mov * (1 - this.aim) - (WM[this.wt] || WM.rifle).tw * this.aim * H, -ux * run * .06 + this.ln * .34);
    b.head.position.set(OFF.head[0] - H * this.aim * (pistol ? 0 : .022), OFF.head[1] - this.aim * (pistol ? 0 : .018), OFF.head[2] + this.aim * .012); b.head.rotation.set(-lean * .8 + this.aim * (pistol ? .03 : .16) + pit * (1 - this.aim) * .7 + Math.sin(this.ph * 2) * .02 * mov + Math.sin(this.sway * .51) * .04 * this.look, (WM[this.wt] || WM.rifle).tw * this.aim * H + (Math.sin(this.sway * .43) + Math.sin(this.sway * .97 + 1)) * .16 * this.look + Math.sin(this.ph) * .1 * mov * (1 - this.aim), this.aim * (pistol ? 0 : .2) * H - this.ln * .2);
    const gk = this.gk, gw = this.gw, ge = n => gk === n ? gw : 0, gT = this.gt, down = ge('check') * .42 + ge('watch') * .4 + ge('rub') * .3; b.spine.rotation.y += this.hy * .22; b.spine.rotation.z -= this.wt8 * .045; b.head.rotation.x += this.hp * (1 - gw) + down; b.head.rotation.y += this.hy * .78 * (1 - (gk === 'neck' ? .6 : .85) * gw) + ge('watch') * .25 + ge('check') * -.1; b.head.rotation.z += ge('neck') * Math.sin(gT * 2.1) * .28; b.head.rotation.x += ge('neck') * Math.cos(gT * 2.1) * .16;
    const w = this.wep, br = Math.sin(this.sway * 1.6) * .006, A = this.aim; this.rs = damp(this.rs || 0, s.sprint ? 1 : 0, 8, dt); const R = this.rs * (1 - A);
    const rp = s.reload ? Math.min(1, s.reload) : 0, rl = Math.sin(rp * Math.PI) ** .6 || 0, at = (q, i) => lerp(lerp(q.low[i], q.run[i], R), q.aim[i], A), gun = WM[this.wt] || WM.rifle, tw = gun.tw;
    w.position.set(H * at(gun, 0), at(gun, 1) + br - .07 * sw - rl * .05, at(gun, 2) - this.kick * .055 + sw * .06);
    w.rotation.set(lerp(lerp(gun.lowR[0], gun.runR[0], R), -lean * .9 - (s.pitch || 0) * .25, A) - rl * .22 - this.kick * .065, H * (lerp(lerp(gun.lowR[1], gun.runR[1], R), tw, A)), H * rl * .25 - this.ln * .3 * A);
    w.position.y += Math.sin(this.ph * 2) * .012 * mov * (1 - A); this.swing = Math.max(0, (this.swing || 0) - dt / (MOVES[this.mv]?.dur || .38)); if (gun.melee) { w.rotation.x -= A * (.8 - .15 * Math.min(1, this.swing * 2.5)); const g = this.gd = damp(this.gd || 0, s.guard ? 1 : 0, 14, dt); if (g > .01) { w.position.lerp(_v.set(-.02, .4, .32), g); w.rotation.y = lerp(w.rotation.y, 1.25, g); w.rotation.x = lerp(w.rotation.x, -.5, g); } if (this.swing > 0 && this.mv == null) { const t = 1 - this.swing, q = (this.sdir || 1) * (t < .2 ? -t / .2 : t < .6 ? -1 + (t - .2) / .4 * 2 : 1 - (t - .6) / .4); w.rotation.y += q * 1.6; w.position.x += q * .16; w.position.y += .14 * (1 - Math.abs(q)); w.rotation.x += Math.abs(q) * -.25; b.spine.rotation.y += q * .45; } }
    const bw = gun.melee ? slash(this, w, b.spine, H) : null;
    const cy = this.cy, ck = ge('check'); if (ck > .01) { w.position.lerp(_v.set(-.07, .3, .34), ck); w.rotation.x = lerp(w.rotation.x, -.15, ck); w.rotation.y = lerp(w.rotation.y, .85, ck); w.rotation.z = lerp(w.rotation.z, Math.sin(gT * 1.3) * .45 - .2, ck); }
    if (cy > .01) { w.position.lerp(_v.set(-.2, .2 + Math.sin(this.ph * 2) * .008 * mov, .24), cy); w.rotation.x = lerp(w.rotation.x, -2.05, cy); w.rotation.y = lerp(w.rotation.y, 0, cy); w.rotation.z = lerp(w.rotation.z, .05, cy); }
    const lf = sd => sd > 0 ? Math.max(cy, ge('watch'), ge('brow')) : 0;
    const k = (1 + H) / 2; // 1: right hand fires, 0: left hand fires
    for (const sd of [-1, 1]) {
      const L = sd > 0 ? 'L' : 'R', u = sd < 0 ? k : 1 - k; tS.set(...OFF['ua' + L]);
      hold(gun, sd, true, hP, hQ); hold(gun, sd, false, hP2, hQ2); hP.lerp(hP2, 1 - u); hQ.slerp(hQ2, 1 - u);
      if (rl > 0) { const fire = u > .5; if (!fire) { const m = gun.mag; hP2.set(m[0], m[1], m[2]); hP.lerp(hP2.add(_v.set(sd * .03, -HOLD.y * -.5, -.03)), rl); } }
      tT.copy(hP).applyQuaternion(w.quaternion).add(w.position); hQ.premultiply(w.quaternion);
      if (rl > 0 && u < .5) tT.lerp(_v.set(sd * .13, .04, .17), Math.sin(clamp((rp - .25) / .4, 0, 1) * Math.PI)); // fresh cell from the pouch
      let free = 0; if (sd < 0 && this.throwT > 0) { const t = 1 - this.throwT / .6; tT.set(-.25, lerp(.35, .85, Math.sin(t * 2)), lerp(-.3, .45, t)); free = 1; }
      const fr = lf(sd); if (fr > .01) { _v.set(.25, -.06, .05 + Math.sin(this.ph + Math.PI) * .17 * mov); _v.lerp(hP2.set(.04, .27 + Math.sin(gT * 2) * .008, .3), ge('watch')); _v.lerp(hP2.set(.05 + Math.sin(gT * 3.2) * .05, .6, .19), ge('brow')); tT.lerp(_v, fr); }
      _pole.set(sd * lerp(.18, .75, u), -1, lerp(0, -.15, u)); ik(tS, tT, UA, LA, _pole, b['ua' + L], b['la' + L]);
      const ha = b['ha' + L]; if (free || !this.wt) ha.quaternion.identity(); else ha.quaternion.copy(b['ua' + L].quaternion).multiply(b['la' + L].quaternion).invert().multiply(hQ).slerp(_q.identity(), fr);
    }
    {
      if (!this.wt) { for (const sd of [1, -1]) { const L = sd > 0 ? 'L' : 'R'; tS.set(...OFF['ua' + L]); tT.set(sd * .26, -.02 + (s.hands ? .55 : 0), Math.sin(this.ph + (sd > 0 ? Math.PI : 0)) * .22 * mov + .06); if (sd > 0) tT.lerp(_v.set(.05 + Math.sin(gT * 3.2) * .05, .6, .19), ge('brow')); tT.lerp(_v.set(sd * .035, .22 + sd * Math.sin(gT * 7) * .015, .27 + sd * Math.sin(gT * 7) * .02), ge('rub')); ik(tS, tT, UA, LA, sd > 0 ? ELL : ELR, b['ua' + L], b['la' + L]); } }
    }
    this.mesh.rotation.y = bw?.spin || 0; const f = this.fall; if (f > 0) {
      const e = f < .7 ? (f / .7) ** 2 : 1 - Math.sin((f - .7) / .3 * Math.PI) * .05, dir = this.fallDir;
      this.mesh.rotation.x = dir * e * Math.PI / 2; this.mesh.position.y = e * (dir < 0 ? .13 : .16); this.mesh.position.z = -dir * e * .55; b.hips.position.y = lerp(hipY, HIP - .02, e); b.hips.rotation.z = e * .12;
      const set = (n, x, z) => { b[n].quaternion.slerp(_q.setFromEuler(new THREE.Euler(x, 0, z)), e); };
      set('uaL', .2, 1.1); set('laL', -.5, .2); set('uaR', -.3, -.9); set('laR', -.7, 0); set('ulL', s.down ? -.9 : -.15, .18); set('llL', s.down ? 1.4 : .25, 0); set('ulR', .02, -.2); set('llR', .35, 0); b.spine.rotation.set(0, .12 * e, .08 * e); b.head.rotation.set(dir * .1, .5 * e, 0); w.visible = !s.dead; if (s.down) b.head.rotation.x = Math.sin(this.sway * 2) * .1 - .25;
    } else { const fl = bw?.flip || 0; this.mesh.rotation.x = fl; this.mesh.position.set(0, .95 - .95 * Math.cos(fl), -.95 * Math.sin(fl)); b.hips.rotation.z = 0; w.visible = true; }
  }
}
