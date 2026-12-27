// Blade heroes: thrown blades, storm lightning, the pull, parries, blade locks and finishing moves. Also the lightning everything else uses.
import * as THREE from 'three';
import { G, V, clamp, damp, lerp, rand, wrap, ray, los, groundAt, moveCircle } from './core.js';
import { hurt, live } from './agents.js';
import { weaponMesh } from './char.js';
import { hurtMachine } from './machines.js';
import { fx } from './fx.js';
import { sfx } from './audio.js';
import { hud } from './hud.js';
const $ = id => document.getElementById(id), tint = f => G.side[f] === 'c' ? 0x58d8ff : 0xff6a20, near = (x, z, r = 40) => G.player && Math.hypot(G.player.pos.x - x, G.player.pos.z - z) < r;
/* ---------- lightning ---------- */
const MAX = 48, SEG = 14, arcs = []; let am, ap, ac; const a = V(), b = V(), side = V(), cv = V(), dir = V();
/** A jagged bolt from one point to another. col: rgb, w: width, life in seconds. */
export function arc(ax, ay, az, bx, by, bz, col = [.7, 1.6, 4], w = .05, life = .14, jag = .12) { if (arcs.length >= MAX) arcs.shift(); const L = Math.hypot(bx - ax, by - ay, bz - az), J = []; for (let i = 0; i <= SEG; i++) { const k = Math.sin(i / SEG * Math.PI) ** .5 * L * jag * (i % 2 ? 1 : .5); J.push([rand(-k, k), rand(-k, k), rand(-k, k)]); } arcs.push({ ax, ay, az, bx, by, bz, J, col, w, t: 0, life }); }
fx.arc = arc;
export function drawArcs(dt) {
  if (!am) { const g = new THREE.BufferGeometry(), n = MAX * (SEG + 1) * 2, ix = []; ap = new THREE.BufferAttribute(new Float32Array(n * 3), 3); ac = new THREE.BufferAttribute(new Float32Array(n * 3), 3); g.setAttribute('position', ap); g.setAttribute('color', ac); for (let k = 0; k < MAX; k++) for (let i = 0; i < SEG; i++) { const q = (k * (SEG + 1) + i) * 2; ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } g.setIndex(ix); am = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false })); am.frustumCulled = false; am.userData.noAO = true; am.renderOrder = 7; G.scene.add(am); }
  for (let i = arcs.length - 1; i >= 0; i--) if ((arcs[i].t += dt) > arcs[i].life) arcs.splice(i, 1);
  am.visible = arcs.length > 0; if (!am.visible) return; am.geometry.setDrawRange(0, arcs.length * SEG * 6); const C = G.camera.position;
  arcs.forEach((q, k) => { const f = (1 - q.t / q.life) * (Math.random() < .2 ? .4 : 1); dir.set(q.bx - q.ax, q.by - q.ay, q.bz - q.az).normalize(); for (let i = 0; i <= SEG; i++) { const u = i / SEG, j = q.J[i], x = lerp(q.ax, q.bx, u) + j[0], y = lerp(q.ay, q.by, u) + j[1], z = lerp(q.az, q.bz, u) + j[2]; cv.set(C.x - x, C.y - y, C.z - z); const far = Math.max(1, cv.length() / 22); side.crossVectors(dir, cv).normalize().multiplyScalar(q.w * far * (1 - u * .4)); const v = (k * (SEG + 1) + i) * 2; ap.setXYZ(v, x + side.x, y + side.y, z + side.z); ap.setXYZ(v + 1, x - side.x, y - side.y, z - side.z); for (const o of [0, 1]) ac.setXYZ(v + o, q.col[0] * f, q.col[1] * f, q.col[2] * f); } }); ap.needsUpdate = ac.needsUpdate = true;
}
const AC = { c: [.8, 2, 4.5], d: [4, 1.1, .5] };
/* ---------- powers: Q throws the blade, R pulls, G calls the storm ---------- */
const CD = { q: 6, r: 7, g: 9 }, foes = (s, R, cos, fn) => { const sx = Math.sin(s.yaw), cz = Math.cos(s.yaw); for (const t of [...G.agents]) { const dx = t.pos.x - s.pos.x, dz = t.pos.z - s.pos.z, d = Math.hypot(dx, dz); if (t.alive && t.fac !== s.fac && !G.armored(t.on) && d < R && (d < 1.5 || (dx * sx + dz * cz) / d > cos) && los(s.pos.x, s.pos.y + 1.4, s.pos.z, t.pos.x, t.pos.y + 1.2, t.pos.z)) fn(t, d, dx, dz); } };
export function mysKey(c) {
  const p = G.player, k = { KeyQ: 'q', KeyR: 'r', KeyG: 'g' }[c]; if (!k) return c === 'Digit1' || c === 'Digit2'; p.pw ||= {}; if (G.time < (p.pw[k] || 0) || p.thr || p.storm) return true;
  p.yaw = G.camYaw(); if (k === 'q') throwBlade(p, 16); else if (k === 'g') storm(p, 1.2); else if (!pull(p)) return true; p.pw[k] = G.time + CD[k]; return true;
}
const thrown = [];
export function throwBlade(s, reach) { if (G.net.on) G.net.power('tb', s, reach); const m = weaponMesh(s.weapon).clone(); G.scene.add(m); const y = s.pos.y + 1.25, sx = Math.sin(s.yaw), cz = Math.cos(s.yaw), h = ray(s.pos.x, y, s.pos.z, sx, 0, cz, reach); s.thr = { s, m, t: 0, x: s.pos.x, y, z: s.pos.z, sx, cz, reach: h ? Math.max(1, h.t - .5) : reach, hit: new Map(), ch: s.ch }; thrown.push(s.thr); s.ch.wep.visible = false; s.ch.throwT = .6; s.cd = Math.max(s.cd, 1); if (near(s.pos.x, s.pos.z)) sfx.swing(); }
function updateThrown(dt) {
  for (let i = thrown.length - 1; i >= 0; i--) { const t = thrown[i], s = t.s, p = t.m.position, ox = p.x, oz = p.z; t.t += dt; const out = t.t < .45, u = out ? 1 - (1 - t.t / .45) ** 2 : 0; if (out) p.set(t.x + t.sx * t.reach * u, t.y, t.z + t.cz * t.reach * u); else { a.set(s.pos.x, s.pos.y + 1.25, s.pos.z).sub(p); const l = a.length(), v = (18 + (t.t - .45) * 30) * dt; if (l > v) p.addScaledVector(a, v / l); else t.end = 1; }
    t.m.rotation.set(0, t.t * 26, 0); if (Math.floor(t.t * 40) !== Math.floor((t.t - dt) * 40)) fx.flash(p.x, p.y, p.z, 1.1, G.side[s.fac]); if (near(p.x, p.z) && Math.floor(t.t * 5) !== Math.floor((t.t - dt) * 5)) sfx.swing();
    for (const q of [...G.agents]) if (q.alive && q.fac !== s.fac && !G.armored(q.on) && t.hit.get(q) !== out && Math.abs(q.pos.y + .9 - p.y) < 1.7 && Math.hypot(q.pos.x - p.x, q.pos.z - p.z) < 1.35) { t.hit.set(q, out); fx.hit(p.x, p.y, p.z, G.side[s.fac]); sfx.parry(); if (q.guard && (Math.sin(q.yaw) * t.sx + Math.cos(q.yaw) * t.cz) * (out ? 1 : -1) < -.2) { hurt(q, 15, s, false); t.t = Math.max(t.t, .45); } else hurt(q, s.isPlayer ? 140 : 90, s, false); }
    if (s.isPlayer) for (const q of G.machines) if (q.titan && q.back <= 0 && !q.dead && !t.hit.get(q)) { const h = q.hits.find(h => Math.hypot(h.x - p.x, h.y - p.y, h.z - p.z) < h.r + .6); if (h) { t.hit.set(q, 1); hurtMachine(q, 150, s, h.leg, 1); fx.hit(p.x, p.y, p.z, G.side.r); t.t = Math.max(t.t, .45); } }
    if (t.end || t.t > 2.4 || !s.alive || s.gone || s.ch !== t.ch) { G.scene.remove(t.m); t.ch.wep.visible = true; s.thr = null; thrown.splice(i, 1); if (s.isPlayer) { s.cd = 0; sfx.click(900); } } }
}
const storms = [];
export function storm(s, t) { if (G.net.on) G.net.power('st', s, t); s.storm = { s, t, n: 0 }; storms.push(s.storm); }
function updateStorms(dt) {
  for (let i = storms.length - 1; i >= 0; i--) { const q = storms[i], s = q.s; q.t -= dt; if (q.t <= 0 || !s.alive || (s.isPlayer && !s.hero) || s.stunT > G.time || G.duel) { storms.splice(i, 1); s.storm = null; continue; }
    s.ch.throwT = Math.max(s.ch.throwT, .3); if (s.isPlayer) { s.yaw = G.camYaw(); fx.shake = Math.max(fx.shake, .12); } if ((q.n -= dt) > 0) continue; q.n = .1; const col = AC[G.side[s.fac]], sx = Math.sin(s.yaw), cz = Math.cos(s.yaw), hx = s.pos.x + sx * .55 - cz * .25, hy = s.pos.y + 1.4, hz = s.pos.z + cz * .55 + sx * .25; let n = 0;
    foes(s, 15, .72, (t, d) => { if (n++ > 3) return; for (let k = 0; k < 2; k++) arc(hx, hy, hz, t.pos.x + rand(-.2, .2), t.pos.y + rand(.7, 1.5), t.pos.z + rand(-.2, .2), col, .035); fx.flash(t.pos.x, t.pos.y + 1.1, t.pos.z, 1.2, G.side[s.fac]); if (!G.net.auth?.(s) && G.net.on) return; t.stunT = Math.max(t.stunT || 0, G.time + (t.boss ? .12 : .35)); if (t.guard) fx.hit(t.pos.x, t.pos.y + 1.2, t.pos.z, G.side[t.fac]); hurt(t, (s.isPlayer ? 24 : 13) * (t.guard ? .25 : 1), s, false); });
    if (s.isPlayer) for (const m of G.machines) if (m.titan && m.back <= 0 && !m.dead && (m.user ? m.user.fac : m.sideOf) !== s.fac) { const h = m.hits.find(h => { const x = h.x - hx, z = h.z - hz, d = Math.hypot(x, z); return d < 15 && (x * sx + z * cz) / d > .85; }); if (h) { n++; arc(hx, hy, hz, h.x, h.y, h.z, col, .05); hurtMachine(m, 34, s, h.leg, 1); } }
    while (n++ < 3) { const g = rand(-.4, .4), L = rand(4, 11), X = sx * Math.cos(g) + cz * Math.sin(g), Z = cz * Math.cos(g) - sx * Math.sin(g), h = ray(hx, hy, hz, X, 0, Z, L), l = h ? h.t : L; arc(hx, hy, hz, hx + X * l, Math.max(groundAt(hx + X * l, hy, hz + Z * l), hy - rand(0, 1.4)), hz + Z * l, col, .025, .1); } fx.light(a.set(hx + sx, hy, hz + cz), 14, G.side[s.fac] === 'c' ? 0x70b8ff : 0xff7040); if (near(hx, hz)) sfx.zap(s.isPlayer ? null : s.pos); }
}
function pull(s) {
  let best = null, bd = 22; foes(s, 22, .86, (t, d, dx, dz) => { const g = Math.abs(wrap(Math.atan2(dx, dz) - s.yaw)), k = d * (1 + g * 3); if (!t.on && k < bd && d > 2) { bd = k; best = [t, d, dx, dz]; } }); if (!best) { hud.pick('Nobody in reach'); return false; }
  const [t, d, dx, dz] = best, v = (d - 1.7) / .62 * 1.2 * (t.boss ? .7 : 1); t.vel.x = -dx / d * v; t.vel.z = -dz / d * v; t.vy = 3.4; t.pos.y += .05; t.pushT = G.time + .6; t.stunT = G.time + (t.boss ? .9 : 1.7); t.path = null; s.ch.throwT = .6; sfx.wave(); for (let u = 0; u < 1; u += .12) fx.flash(s.pos.x + dx * u, s.pos.y + 1.2, s.pos.z + dz * u, .7, G.side[s.fac]); hurt(t, 15, s, false); return true;
}
/** Reeling: cannot do anything until it passes. */
export function stunned(q, dt, physMove) { physMove(q, 0, 0, dt, 5); q.guard = false; q.hitT = 0; q.ch.flinch = .7; q.ch.pose({ vx: 0, vz: 0, air: q.air }, dt); q.ch.root.position.copy(q.pos); q.ch.root.rotation.set(0, q.yaw, 0); }
/* ---------- blade against blade ---------- */
let lockT = 0; const bladed = p => p.isPlayer && p.hero?.mys && !p.thr && !p.on, spark = (x, y, z, n = 4) => { for (let i = 0; i < n; i++) fx.hit(x + rand(-.12, .12), y + rand(-.12, .12), z + rand(-.12, .12), i % 2 ? 'c' : 'd'); };
const fling = (q, o, v) => { const dx = q.pos.x - o.pos.x, dz = q.pos.z - o.pos.z, d = Math.hypot(dx, dz) || 1; q.vel.x = dx / d * v; q.vel.z = dz / d * v; q.vy = 2.6; q.pos.y += .05; q.pushT = G.time + .45; };
const canLock = () => !G.duel && !G.fin && G.time > lockT && live() && G.state === 'play';
/** An enemy's blade comes down on somebody. */
G.bladeHit = (s, q, dmg) => {
  if (G.net.host && q.remote) return G.net.blade(s, q, dmg);
  if (bladed(q) && !G.duel && !G.fin) { const dx = s.pos.x - q.pos.x, dz = s.pos.z - q.pos.z, d = Math.hypot(dx, dz) || 1, face = (dx * Math.sin(q.yaw) + dz * Math.cos(q.yaw)) / d > .1, x = q.pos.x + dx * .45, y = q.pos.y + 1.4, z = q.pos.z + dz * .45; if (face && q.guard) { spark(x, y, z); sfx.parry(); if (G.time - (q.guardT || -9) < .3) { hud.pick('Perfect parry!'); G.stop = .18; s.stunT = G.time + 1.5; s.cd = 1.2; fling(s, q, 5); fx.ring(q.pos.x, q.pos.y, q.pos.z, tint(q.fac), .35); fx.shake = Math.max(fx.shake, .35); return; } if (canLock() && Math.random() < .5) return lock(s, q); q.ch.mv = null; q.ch.swing = .5; fling(q, s, 2.5); dmg *= .2; } else if (face && (q.blow || q.ch.swing > .3) && canLock()) return lock(s, q); }
  hurt(q, dmg, s, false);
};
/** The player's blade comes down on an enemy blade fighter. Returns how much of the blow gets through. */
export function parried(q, p, k) { if (q.stunT > G.time) return 1.35; const x = (q.pos.x + p.pos.x) / 2, y = q.pos.y + 1.4, z = (q.pos.z + p.pos.z) / 2; if (canLock() && Math.random() < .4) { lock(q, p); return 0; } if (k !== 3 && Math.random() < .45) { spark(x, y, z); sfx.parry(); q.ch.mv = null; q.ch.swing = .5; q.ch.sdir = -(q.ch.sdir || 1); q.guard = true; return .2; } return 1; }
function lock(s, p) { if (!p.alive || Math.abs(s.pos.y - p.pos.y) > 1) return; G.duel = { a: s, p, t: 0, v: .5, sp: 0, hint: 0 }; storms.length = 0; s.storm = p.storm = null; s.hitT = 0; p.blow = null; p.ch.swing = s.ch.swing = 0; p.ch.mv = s.ch.mv = null; sfx.parry(); $('duel').classList.add('on'); }
G.duelPush = () => { const D = G.duel; if (!D || G.state !== 'play') return false; D.v += .06; D.kick = .12; fx.shake = Math.max(fx.shake, .1); return true; };
function endLock(win) {
  const { a: s, p } = G.duel; G.duel = null; lockT = G.time + 9; $('duel').classList.remove('on'); if (!s.alive || !p.alive || win == null) return; const x = (s.pos.x + p.pos.x) / 2, z = (s.pos.z + p.pos.z) / 2; spark(x, p.pos.y + 1.4, z, 8); fx.ring(x, p.pos.y, z, tint(win ? 'r' : 'o'), .5); fx.shake = Math.max(fx.shake, .6); sfx.wave(); sfx.parry(); p.safeT = G.time + .3;
  if (win) { fling(s, p, 8); s.stunT = G.time + 1.8; p.cd = 0; G.stop = .2; hurt(s, 170, p, false); hud.toast('You broke their guard!'); } else { fling(p, s, 8); p.safeT = 0; const f = () => hurt(p, 170, s, false); G.net.on ? G.net.self(f) : f(); s.cd = .4; hud.toast('Overpowered!'); }
}
function facing(p, q, gap, dt) { const dx = q.pos.x - p.pos.x, dz = q.pos.z - p.pos.z, d = Math.hypot(dx, dz) || 1, e = (d - gap) / 2 * (1 - Math.exp(-12 * dt)); p.pos.x += dx / d * e; p.pos.z += dz / d * e; q.pos.x -= dx / d * e; q.pos.z -= dz / d * e; p.yaw = Math.atan2(dx, dz); q.yaw = p.yaw + Math.PI; for (const o of [p, q]) { moveCircle(o.pos, .34, 1.7); o.pos.y = damp(o.pos.y, groundAt(o.pos.x, o.pos.y, o.pos.z), 14, dt); o.vel.set(0, 0, 0); o.vy = 0; o.air = false; } }
const show = (o, f, dt) => { o.ch.pose({ vx: 0, vz: 0, ...f }, dt); o.ch.root.position.copy(o.pos); o.ch.root.rotation.set(f.lean || 0, o.yaw, 0, 'YXZ'); o.ch.root.visible = true; };
function updateLock(dt) {
  const D = G.duel, { a: s, p } = D; D.t += dt; if (!s.alive || !p.alive || !p.hero || s.gone) return endLock(null); p.safeT = s.safeT = G.time + .1; D.v -= ([.2, .28, .36][G.diff] + D.t * .02) * dt; facing(p, s, 1.45, dt); const k = (D.v - .5) * .5, sn = Math.sin(p.yaw), cs = Math.cos(p.yaw); p.pos.x += sn * k * dt * 1.5; p.pos.z += cs * k * dt * 1.5; s.pos.x += sn * k * dt * 1.5; s.pos.z += cs * k * dt * 1.5;
  D.kick = Math.max(0, (D.kick || 0) - dt); show(p, { guard: true, aim: true, lean: .12 + k * .3 + D.kick }, dt); show(s, { guard: true, aim: true, lean: .12 - k * .3 }, dt); const x = (p.pos.x + s.pos.x) / 2, z = (p.pos.z + s.pos.z) / 2, y = p.pos.y + 1.45; if ((D.sp -= dt) < 0) { D.sp = .1; spark(x, y, z, 1); fx.flash(x, y, z, rand(.15, .35), Math.random() < .5 ? 'c' : 'd'); fx.light(a.set(x, y, z), 5, 0xfff0d0); } if (D.t > .3 && Math.random() < dt * 5) sfx.zap(null); fx.shake = Math.max(fx.shake, .06); $('duelb').style.width = clamp(D.v, 0, 1) * 100 + '%'; if (D.v >= 1) endLock(true); else if (D.v <= 0) endLock(false); else if (D.t > 6) endLock(D.v > .5);
}
/** The last blow against an enemy special character. Returns true if it is taking over. */
G.finish = (q, p) => { if (G.fin || G.duel || q.finD || !bladed(p) || q.on || G.state !== 'play' || Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) > 5 || Math.abs(q.pos.y - p.pos.y) > 1.5) return false; q.hp = 1; G.fin = { a: q, p, t: 0, k: 0, o: p.pos.clone() }; q.hitT = 0; q.guard = false; p.blow = null; p.ch.attack(1); sfx.swing(); return true; };
function updateFin(dt) {
  const F = G.fin, { a: q, p } = F; F.t += dt; if (!p.alive || q.gone) { G.fin = null; return; } p.safeT = G.time + .6; if (q.alive) q.safeT = G.time + .1; facing(p, q, 1.5, dt); const x = q.pos.x, y = q.pos.y + 1.2, z = q.pos.z;
  if (F.k === 0 && F.t > .22) { F.k = 1; spark(x, y, z, 5); sfx.parry(); p.ch.attack(2); sfx.swing(); G.stop = .12; } if (F.k === 1 && F.t > .5) { F.k = 2; spark(x, y, z, 5); sfx.parry(); p.ch.attack(3); sfx.swing(); } const up = F.k === 2 ? Math.sin(clamp((F.t - .5) / .6, 0, 1) * Math.PI) * 1.5 : 0;
  show(q, { air: false }, dt); q.ch.flinch = .8; show(p, { aim: true, air: up > .2 }, dt); p.ch.root.position.y += up;
  if (F.k === 2 && F.t > 1.1) { F.k = 3; G.stop = .7; fx.ring(x, q.pos.y, z, tint(p.fac), .8); fx.ring(x, q.pos.y + 1, z, 0xffffff, .5); spark(x, y, z, 10); for (let i = 0; i < 6; i++) arc(x, y, z, x + rand(-3, 3), q.pos.y + rand(0, 3), z + rand(-3, 3), AC[G.side[p.fac]], .04, .4); fx.flash(x, y, z, 6, G.side[p.fac]); fx.shake = .9; sfx.boom(q.pos, .9); sfx.thunder(q.pos, .6); q.safeT = 0; q.finD = 1; hurt(q, 9999, p, false); G.score?.(50, 'Finishing move'); p.hp = Math.min(p.maxHp, p.hp + p.maxHp * .25); }
  if (F.t > 1.75) { G.fin = null; lockT = G.time + 4; }
}
/** Side-on camera for locks and finishing moves. Returns true while it has the camera. */
export function duelCam(dt) {
  const D = G.duel || G.fin; if (!D) return false; const c = G.camera, { a: s, p } = D, mx = (s.pos.x + p.pos.x) / 2, my = p.pos.y + 1.35, mz = (s.pos.z + p.pos.z) / 2; D.ca ??= p.yaw + Math.PI / 2; D.ca += dt * (G.fin ? .9 : .22); const R = G.fin ? 4.2 : 3.1, sx = Math.sin(D.ca), sz = Math.cos(D.ca), h = ray(mx, my + .2, mz, sx, .1, sz, R + .3), r = h ? Math.max(1, h.t - .3) : R; c.position.lerp(b.set(mx + sx * r, my + .25 + r * .08, mz + sz * r), 1 - Math.exp(-(D.t > .4 ? 14 : 7) * dt)); c.lookAt(mx, my - .15, mz); const S = fx.shake; if (S > .001) { c.rotateX(rand(-1, 1) * S * .02); c.rotateZ(rand(-1, 1) * S * .02); } if (Math.abs(c.fov - 50) > .1) { c.fov = damp(c.fov, 50, 6, dt); c.updateProjectionMatrix(); } p.ch.root.visible = true; $('cross').style.opacity = 0; c.updateMatrixWorld(); return true;
}
export function clearPowers() { for (const t of thrown) { G.scene.remove(t.m); t.ch.wep.visible = true; t.s.thr = null; } thrown.length = storms.length = arcs.length = 0; G.duel = G.fin = null; lockT = 0; $('duel')?.classList.remove('on'); }
export function updatePowers(dt) {
  drawArcs(dt); if (!live()) { if (G.state !== 'pause') $('duel').classList.remove('on'); return; } updateThrown(dt); updateStorms(dt); if (G.duel) G.net.shared(G.player?.pos, () => updateLock(dt)); if (G.fin) G.net.shared(G.player?.pos, () => updateFin(dt));
  const p = G.player, on = !!p?.alive && !!p.hero?.mys, e = $('pow'); e.style.display = on ? '' : 'none'; $('nd').parentElement.style.display = on ? 'none' : ''; if (on) { const w = p.pw || {}, f = (k, K, n) => { const t = Math.ceil((w[k] || 0) - G.time); return `${K} ${n}${t > 0 ? ' ' + t + 's' : ''}`; }, s = [f('q', 'Q', 'Blade throw'), f('r', 'R', 'Pull'), f('g', 'G', 'Storm')].join('   '); if (e._v !== s) e.textContent = e._v = s; }
}
