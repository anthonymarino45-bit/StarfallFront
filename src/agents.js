// Soldiers of both sides: movement, energy bolts, damage, grenades and explosions.
import * as THREE from 'three';
import { G, V, lv, clamp, lerp, rand, ray, los, moveCircle, groundAt, findPath } from './core.js';
import { Char, kindFor } from './char.js';
import { hitMachine, hurtMachine, dismount } from './machines.js';
import { fx } from './fx.js';
import { sfx } from './audio.js';
import { hud } from './hud.js';

/* v: bolt speed, z: field of view when aiming, rl: reload time, blast: [radius, damage] */
export const WEP = {
  rifle: { n: 'VX-9 Pulse Rifle', dmg: 22, rate: .14, mag: 40, res: 200, spread: .011, rec: .0065, rl: 1.8, auto: 1, v: 130, range: 95, z: 44 },
  pistol: { n: 'Kestrel Sidearm', dmg: 27, rate: .19, mag: 14, res: 84, spread: .011, rec: .012, rl: 1.3, v: 120, range: 70, z: 50 },
  launcher: { n: 'Hammerfall Launcher', dmg: 60, rate: .6, mag: 1, res: 6, spread: .003, rec: .035, rl: 2.5, v: 46, range: 140, z: 44, blast: [6, 190] },
  rep: { n: 'Thresher Repeater', dmg: 17, rate: .105, mag: 60, res: 240, spread: .026, rec: .005, rl: 2.6, auto: 1, v: 115, range: 80, z: 48 },
  sniper: { n: 'Longlight Rifle', dmg: 90, rate: 1.2, mag: 6, res: 36, spread: .0008, rec: .03, rl: 2.3, v: 330, range: 200, z: 15 },
  scatter: { n: 'Breaker Scattergun', dmg: 11, rate: .75, mag: 8, res: 48, spread: .042, rec: .03, rl: 2.2, v: 110, range: 34, z: 50, pel: 8 },
  carb: { n: 'Paragon Carbine', dmg: 31, rate: .13, mag: 45, res: 225, spread: .008, rec: .005, rl: 1.7, auto: 1, v: 150, range: 105, z: 40 },
  swarm: { n: 'Hornet Autogun', dmg: 20, rate: .085, mag: 50, res: 300, spread: .018, rec: .004, rl: 1.5, auto: 1, v: 125, range: 70, z: 48 },
  lance: { n: 'Dawn Lance', dmg: 85, rate: .2, mag: 40, res: 400, spread: .003, rec: .006, rl: 1.3, auto: 1, v: 230, range: 150, z: 36 },
  forge: { n: 'Furnace Cannon', dmg: 60, rate: .42, mag: 14, res: 140, spread: .006, rec: .014, rl: 1.6, auto: 1, v: 75, range: 120, z: 46, blast: [4.5, 130] },
  glaive: { n: 'Crystal Glaive  ·  hold right mouse to turn shots back', melee: 3.4, dmg: 150, rate: .46, mag: 1, res: 0, spread: .01, rec: 0, rl: 1, auto: 1, v: 100, range: 4, z: 58 },
  glaived: { n: 'Crystal Glaive  ·  hold right mouse to turn shots back', melee: 3.4, dmg: 150, rate: .46, mag: 1, res: 0, spread: .01, rec: 0, rl: 1, auto: 1, v: 100, range: 4, z: 58 },
  turret: { n: 'Field Turret', dmg: 25, rate: .12, heat: .05, spread: .006, v: 140, range: 130, z: 46 },
  tank: { n: 'Siege Cannon', dmg: 90, rate: 1.3, heat: .3, spread: .004, v: 90, range: 170, z: 50, blast: [5.5, 200] },
  tank2: { n: 'Tank Guns', dmg: 22, rate: .1, heat: .03, spread: .01, v: 140, range: 110, z: 50 },
  walk: { n: 'Walker Cannons', dmg: 90, rate: .55, heat: .16, spread: .004, v: 105, range: 185, z: 50, blast: [5, 170] },
  walk2: { n: 'Walker Guns', dmg: 26, rate: .09, heat: .028, spread: .01, v: 150, range: 120, z: 50 },
  skim: { n: 'Skimmer Cannons', dmg: 24, rate: .15, heat: .055, spread: .008, v: 140, range: 110, z: 56 }
};
export const CLS = {
  rifle: { n: 'Trooper', w: ['rifle', 'pistol'], hp: 100, sp: 1, nades: 3, d: 'Pulse rifle and grenades. Good at any range.' },
  heavy: { n: 'Heavy', w: ['rep', 'launcher'], hp: 130, sp: .88, nades: 2, d: 'Repeater and rockets. Breaks skimmers, turrets and crowds. Slow.' },
  sniper: { n: 'Marksman', w: ['sniper', 'pistol'], hp: 85, sp: 1.04, nades: 1, d: 'Scoped long rifle. Kills from far away, fragile up close.' },
  eng: { n: 'Engineer', w: ['scatter', 'pistol'], hp: 100, sp: 1, nades: 2, d: 'Scattergun. Drops supply packs, repairs turrets and skimmers.' },
  van: { n: 'Vanguard', w: ['carb', 'launcher'], hp: 190, sp: 1.04, nades: 4, d: 'Elite soldier. Nearly twice the armour, a stronger rifle, and rockets.' },
  jump: { n: 'Jump Trooper', w: ['swarm', 'pistol'], hp: 130, sp: 1.12, nades: 3, d: 'Elite raider. Very fast, rapid fire, and a jetpack: hold Space to fly.' },
  heroc: { hero: 1, n: 'Captain Ilara Vance', w: ['lance', 'pistol'], hp: 650, sp: 1.2, nades: 4, pow: 'Shock pulse' },
  herod: { hero: 1, n: 'Forgemaster Drosk', w: ['forge', 'rep'], hp: 800, sp: 1.08, nades: 4, pow: 'Ground slam' },
  herocm: { hero: 1, mys: 1, n: 'Sera Lune, Tidecaller', w: ['glaive'], hp: 700, sp: 1.3, nades: 0, pow: 'Mind wave' },
  herodm: { hero: 1, mys: 1, n: 'Azhek, Ashcaller', w: ['glaived'], hp: 700, sp: 1.3, nades: 0, pow: 'Mind wave' }
};
export const FACTION = { c: { n: 'Meridian Compact', a: 'COMPACT' }, d: { n: 'Ossuran Directorate', a: 'DIRECTORATE' } };
const DM = () => lv('dm'), a1 = V(), a2 = V(), a3 = V();
export const live = () => G.state === 'play' || G.state === 'dead' || G.state === 'spawn';

const bodies = {};
function body(kind) { const c = bodies[kind]?.pop() || new Char(kind); Object.assign(c, { kind, fall: 0, cr: 0, aim: 0, kick: 0, throwT: 0, swing: 0, mv: null, ln: 0, side: 1, hs: 1, mvx: 0, mvz: 0, flinch: 0, fallDir: Math.random() < .6 ? -1 : 1 }); c.root.visible = true; c.root.rotation.set(0, 0, 0); return c; }
/** Puts a soldier in another body, where they stand. */
export function recast(a, cls) { const o = a.ch; G.scene.remove(o.root); (bodies[o.kind] ||= []).push(o); a.cls = cls; a.ch = body(kindFor(G.side[a.fac], cls)); a.ch.setWeapon(a.weapon); a.ch.root.position.copy(a.pos); a.ch.root.rotation.set(0, a.yaw, 0); G.scene.add(a.ch.root); }
export class Agent {
  constructor(o) {
    const cl = CLS[o.cls]; Object.assign(this, { hp: cl.hp * (G.mods?.[o.fac].hp || 1), weapon: cl.w[0], yaw: 0, pitch: 0, crouch: false, alive: true, path: null, pi: 0, target: null, vis: false, cd: rand(.3, 1), burst: 0, reloadT: 0, next: rand(0, .4), nextMove: 0, vy: 0, speed: 0, stuck: 0, lastHit: -9, lastSeen: -9, supp: 0, peeks: 0, bound: 3, phT: 0, tac: null, cov: null, on: null, nadeT: rand(6, 16), rkT: G.time + rand(3, 10), lane: Math.floor(rand(0, 3)), bold: Math.random() < .35, flanker: Math.random() < .35, home: rand(0, 99), acc: rand(.85, 1.2), sight: o.cls === 'sniper' ? 95 : 58 }, o);
    this.maxHp = this.hp; this.pos = V(o.x, o.y || 0, o.z); this.vel = V(); this.ch = body(kindFor(G.side[this.fac], this.cls)); this.ch.setWeapon(this.weapon); this.mag = WEP[this.weapon].mag; this.ch.root.position.copy(this.pos); G.scene.add(this.ch.root); G.agents.push(this);
  }
  get h() { return this.crouch === 2 ? .98 : this.crouch ? 1.22 : 1.78; }
  eye() { return this.pos.y + (this.crouch ? 1.0 : 1.45); }
  ok() { return this.alive; }
  /** Somebody real, here or on another computer. */
  get human() { return !!(this.isPlayer || this.remote); }
  remove() { if (this.gone) return; G.scene.remove(this.ch.root); this.gone = true; (bodies[this.ch.kind] ||= []).push(this.ch); }
  go(x, z) { const p = findPath(this.pos.x, this.pos.z, x, z); this.path = p; this.pi = 0; this.dest = { x, z }; return !!p; }
}
export function physMove(a, wx, wz, dt, acc = 12) {
  if (a.pushT > G.time) { acc = .6; wx = wz = 0; }
  const k = 1 - Math.exp(-acc * dt); a.vel.x += (wx - a.vel.x) * k; a.vel.z += (wz - a.vel.z) * k; const ox = a.pos.x, oz = a.pos.z;
  const n = Math.ceil(Math.hypot(a.vel.x, a.vel.z) * dt / .2) || 1; for (let i = 0; i < n; i++) { a.pos.x += a.vel.x * dt / n; a.pos.z += a.vel.z * dt / n; moveCircle(a.pos, .34, 1.7); }
  for (const o of G.agents) { if (o === a || !o.alive || Math.abs(o.pos.y - a.pos.y) > 1.5) continue; const dx = a.pos.x - o.pos.x, dz = a.pos.z - o.pos.z, d = dx * dx + dz * dz; if (d < .42 && d > 1e-6) { const l = Math.sqrt(d), p = (.65 - l) * (a.isPlayer ? .25 : .5); a.pos.x += dx / l * p; a.pos.z += dz / l * p; } }
  const g = groundAt(a.pos.x, a.pos.y, a.pos.z); if (a.pos.y > g + .02 || a.vy > 0) { if (a.vy <= 0 && a.pos.y < g + .4) { a.pos.y = lerp(a.pos.y, g, 1 - Math.exp(-14 * dt)); a.vy = 0; a.air = false; } else { a.vy -= 13 * dt; a.pos.y += a.vy * dt; a.air = a.pos.y > g + .25; if (a.pos.y <= g) { if (a.vy < -4 && a.isPlayer) sfx.foot(1); a.pos.y = g; a.vy = 0; a.air = false; } } } else { a.pos.y = lerp(a.pos.y, g, 1 - Math.exp(-18 * dt)); a.vy = 0; a.air = false; }
  a.speed = Math.hypot(a.pos.x - ox, a.pos.z - oz) / Math.max(dt, .001);
}
/* ---------- energy bolts: real projectiles ---------- */
export function hitAgents(ox, oy, oz, dx, dy, dz, max, fac) {
  let best = null, bt = max, head = false;
  for (const t of G.agents) {
    if (!t.alive || t.fac === fac || G.armored(t.on)) continue; const px = ox - t.pos.x - (t.lx || 0), pz = oz - t.pos.z - (t.lz || 0), A = dx * dx + dz * dz, Bq = px * dx + pz * dz, r = .34, C = px * px + pz * pz - r * r, D = Bq * Bq - A * C; if (D < 0 || A < 1e-6) continue; const k = (-Bq - Math.sqrt(D)) / A; if (k < 0 || k > bt) continue; const tm = -Bq / A, y = oy + dy * tm - t.pos.y; if (y < 0 || y > t.h + .06) continue; const lat = Math.sqrt(Math.max(0, px * px + pz * pz - Bq * Bq / A)); const hd = y > t.h - .3; if (hd && lat > .19) continue; best = t; bt = k; head = hd;
  }
  return best ? { a: best, t: bt, head } : null;
}
G.bolts = [];
/** s: shooter, o/d: true path, from: where it appears to leave the gun. */
export function fireBolt(s, o, d, w, from, dmgK = 1) {
  if (G.bolts.length > 260) G.bolts.shift();
  G.bolts.push({ s, fac: s.fac, st: G.side[s.fac] || 'd', w, k: dmgK * (G.mods?.[s.fac]?.dmg || 1), x: o.x, y: o.y, z: o.z, dx: d.x, dy: d.y, dz: d.z, ex: from.x - o.x, ey: from.y - o.y, ez: from.z - o.z, gone: 0, own: s.isPlayer });
  if (G.net.on) G.net.fired(s, o, d, w, from); G.heard?.(s);
  const wl = ray(o.x, o.y, o.z, d.x, d.y, d.z, w.range), t = wl ? wl.t : w.range;
  for (const q of G.agents) if (q.fac !== s.fac && q.alive && !q.human) { a3.set(q.pos.x - o.x, q.pos.y + 1.2 - o.y, q.pos.z - o.z); const k = clamp(a3.dot(d), 0, t); a3.addScaledVector(d, -k); if (a3.length() < 1.7) q.supp = Math.min(1.2, q.supp + (w.pel ? .06 : w.auto || w.heat ? .13 : .22)); }
}
export function updateBolts(dt) {
  const B = G.bolts, P = G.player; for (let i = B.length - 1; i >= 0; i--) {
    const b = B[i], l = Math.min(b.w.v * dt, b.w.range - b.gone), r = ray(b.x, b.y, b.z, b.dx, b.dy, b.dz, l), rc = r && r.c; let t = r ? r.t : l, n = r ? [r.nx, r.ny, r.nz] : null; const h = hitAgents(b.x, b.y, b.z, b.dx, b.dy, b.dz, t, b.fac), m = hitMachine(b.x, b.y, b.z, b.dx, b.dy, b.dz, h ? h.t : t, b.fac); let end = !!r || !!h || !!m; if (m) t = m.t; else if (h) t = h.t;
    if (P && P.alive && b.fac !== 'r' && !b.wz) { a3.set(P.pos.x - b.x, P.pos.y + 1.4 - b.y, P.pos.z - b.z); a1.set(b.dx, b.dy, b.dz); const k = a3.dot(a1); if (k > 0 && k < l) { a3.addScaledVector(a1, -k); if (a3.length() < 1.8) { b.wz = 1; sfx.whiz(); } } }
    b.x += b.dx * t; b.y += b.dy * t; b.z += b.dz * t; b.gone += t; if (b.w.blast && !end) fx.trail(b.x, b.y, b.z);
    if (!end) { if (b.gone >= b.w.range - .01) B.splice(i, 1); continue; }
    B.splice(i, 1); if (h?.a.guard && !m && -(b.dx * Math.sin(h.a.yaw) + b.dz * Math.cos(h.a.yaw)) > .15) { // a mystic turns the shot back
      a1.set(-b.dx, -b.dy, -b.dz); if (b.s?.alive) a1.set(b.s.pos.x - b.x, b.s.pos.y + 1.2 - b.y, b.s.pos.z - b.z); a1.x += rand(-.6, .6); a1.y += rand(-.3, .3); a1.z += rand(-.6, .6); a1.normalize(); a2.set(b.x, b.y, b.z).addScaledVector(a1, .5); fireBolt(h.a, a2.clone(), a1.clone(), b.w, a2, 1); fx.hit(b.x, b.y, b.z, G.side[h.a.fac]); h.a.ch.mv = null; h.a.ch.swing = .5; h.a.ch.sdir = -(h.a.ch.sdir || 1); if (h.a.isPlayer || (P && Math.hypot(P.pos.x - b.x, P.pos.z - b.z) < 35)) sfx.parry(); continue; }
    if (b.w.blast) { if (m) hurtMachine(m.m, b.w.blast[1] * 1.1, b.s, m.leg, 1); else if (rc) G.breakHit?.(rc, 900, b); explode(b.x - b.dx * .2, b.y - b.dy * .2, b.z - b.dz * .2, ...b.w.blast, b.s, .85); continue; }
    if (m) { fx.hit(b.x, b.y, b.z, b.st); hurtMachine(m.m, b.w.dmg * b.k * .7, b.s, m.leg); if (b.own) { if (!b.w.heat) G.stats.hits++; hud.hit(false, m.m.back > 0); sfx.hit(false); } } else if (h) { if (b.own && !b.w.heat) G.stats.hits++; fx.hit(b.x, b.y, b.z, b.st); hurt(h.a, b.w.dmg * b.k * (h.head ? b.w.pel ? 1.4 : 2 : 1), b.s, h.head); } else { if (rc) G.breakHit?.(rc, b.w.dmg * b.k, b); fx.impact(b.x, b.y, b.z, n[0], n[1], n[2], b.st); sfx.ric(b); }
  }
}
export function hurt(a, dmg, src, head) {
  if (!a.alive || !live()) return; if (G.net.on && G.net.hurt(a, dmg, src, head)) return; if (src && src.fac === a.fac && src !== a) return; if (G.armored(a.on) && dmg < 900) return; if (G.time < (a.safeT || 0)) return; a.lastHit = G.time; a.ch.flinch = 1;
  if (a.isPlayer) { dmg *= dmg > 900 ? 1 : DM() * (src?.boss && !src.boss.mys ? .65 : 1); if (head) dmg *= .6; a.hp -= dmg; hud.hurt(src ? src.pos : null, dmg); sfx.hurt(); fx.shake = Math.max(fx.shake, .12); }
  else { a.hp -= dmg; if (src && src !== a && src.pos && !src.beast) a.hitBy = src; }
  if (src && src.isPlayer && src !== a) { hud.hit(head, a.hp <= 0); sfx.hit(head); } if (a.hp <= 0 && a.hero) return G.endHero(a, src); if (a.hp <= 0 && a.boss && src?.isPlayer && G.finish?.(a, src)) return; if (a.hp <= 0) die(a, src, head);
}
export function die(a, src, head) { a.hp = 0; a.alive = false; a.deadT = G.time; if (a.on) { const p = a.on; dismount(a); if (G.armored(p)) a.pos.y = groundAt(a.pos.x, p.pos.y + .5, a.pos.z); } a.ch.setWeapon(a.weapon); a.path = null; G.onDeath(a, src, head); }
/* ---------- grenades ---------- */
let ng, nm; export function throwNade(a, vx, vy, vz) { ng ||= new THREE.IcosahedronGeometry(.075, 1); nm ||= [0, 1].map(i => new THREE.MeshStandardMaterial({ color: 0x30343a, emissive: i ? 0xff5a20 : 0x30b8ff, emissiveIntensity: 1.6, roughness: .5 })); const m = new THREE.Mesh(ng, nm[G.side[a.fac] === 'c' ? 0 : 1]); m.castShadow = true; m.position.set(a.pos.x, a.pos.y + 1.6, a.pos.z); G.scene.add(m); G.nades.push({ m, v: V(vx, vy, vz), t: 2.4, src: a }); a.ch.throwT = .6; if (G.net.on) G.net.threw(a, vx, vy, vz); }
export function updateNades(dt) {
  for (let i = G.nades.length - 1; i >= 0; i--) {
    const n = G.nades[i]; n.t -= dt; n.v.y -= 11 * dt; const p = n.m.position, l = n.v.length() * dt; if (l > 1e-4) { a1.copy(n.v).normalize(); const h = ray(p.x, p.y, p.z, a1.x, a1.y, a1.z, l + .08); if (h) { a2.set(h.nx, h.ny, h.nz); const k = n.v.dot(a2); n.v.addScaledVector(a2, -1.4 * k).multiplyScalar(.55); } else p.addScaledVector(n.v, dt); } if (p.y < .07) { p.y = .07; n.v.y = Math.abs(n.v.y) * .3; n.v.x *= .8; n.v.z *= .8; }
    if (n.t <= 0) { G.scene.remove(n.m); G.nades.splice(i, 1); explode(p.x, p.y, p.z, 6.5, 140, n.src); }
  }
}
export function explode(x, y, z, R, dmg, src, k = 1) {
  fx.explode(x, y, z, k); sfx.boom({ x, z }, k); for (const a of [...G.agents]) { if (!a.alive || G.armored(a.on) || (a.boss && a === src)) continue; const d = Math.hypot(a.pos.x - x, a.pos.y + .8 - y, a.pos.z - z); if (d > R) continue; if (src && src.fac === a.fac && a !== src) continue; if (d > 2.5 && !los(x, y + .5, z, a.pos.x, a.pos.y + 1, a.pos.z)) continue; hurt(a, dmg * (1 - d / R * .75) * (a === src ? .6 : 1), src, false); a.supp = Math.min(1.2, a.supp + .6); }
  G.breakBlast?.(x, z, R, dmg, src); if (G.onBlast) G.onBlast(x, z, R, dmg, src);
}
