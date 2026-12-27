// Playing together over the internet. One player hosts and gets a short code; friends type it in.
// The host's computer runs the soldiers, posts, machines, beasts and weather. Everybody runs their own character:
// what I shoot I decide and report, what shoots me the host decides and tells me.
import { Peer } from 'peerjs';
import * as THREE from 'three';
import { G, V, clamp, damp, dampAng, groundAt } from './core.js';
import { Agent, CLS, WEP, fireBolt, throwNade, hurt, die, recast } from './agents.js';
import { B, reward, put, score } from './battle.js';
import { updateAgent, spotted } from './ai.js';
import { GUNS } from './char.js';
import { mount, dismount, seat, ridePose, hurtMachine, placeSkim } from './machines.js';
import { breakLeg, placeTitan, destroy } from './titans.js';
import { packBeast, netBeast } from './beasts.js';
import { storm, throwBlade } from './powers.js';
import { packWeather, netWeather, netStrike, netRock } from './weather.js';
import { bring, wreckNow } from './wreck.js';
import { BRK } from './props.js';
import { fx } from './fx.js';
import { sfx } from './audio.js';
import { hud } from './hud.js';
const VER = 2, PRE = 'starfall-front-v1-', ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', MAX = 4, CK = Object.keys(CLS), WK = Object.keys(WEP), WN = new Map(WK.map(k => [WEP[k].n, k])), GK = GUNS();
const $ = id => document.getElementById(id), now = () => performance.now() / 1000, R = (v, k = 100) => Math.round(v * k) / k;
const N = Object.assign(G.net, { on: false, host: false, guest: false, apply: false, show: false, rec: 0, slot: 0, code: '', name: 'Player', hooks: {}, names: {} });
let peer = null, link = null, guests = new Map(), inbox = [], out = [], ids = new Map(), last = 0, idN = 0, spawnN = 0, seq = 0, seen = 0, snapT = 0, slowT = 0, flushT = 0, lastShot = new Map(), tags = {}, timer = null;
const mine = s => !!s && (s === G.player || s.wasPlayer);
/** Is this computer the one that decides what s does? */
N.auth = s => !N.on || (N.guest ? mine(s) : !s?.remote);
/* ---------- sending ---------- */
/** Queues an event for everyone else (a guest's go to the host, who passes on what the others need). */
const ev = e => { if (N.on) out.push(e); }; N.ev = ev;
const raw = (c, m) => { try { if (c?.open) c.send(m); } catch (e) { console.warn('send', e.message); } };
function batch(c, list) { let b = [], n = 0; for (const e of list) { const l = JSON.stringify(e).length; if (n + l > 11000) { raw(c, { e: b }); b = []; n = 0; } b.push(e); n += l + 1; } if (b.length) raw(c, { e: b }); }
/** Sends to one guest only. */
N.to = (slot, e) => { const g = guests.get(slot); if (g) (g.out ||= []).push(e); };
function flush() {
  if (N.guest) { if (out.length && link) batch(link.r, out); } else for (const g of guests.values()) { if (g.ready && out.length) batch(g.r, out.filter(e => e.from !== g.slot)); if (g.out?.length) { batch(g.r, g.out); g.out = []; } } out = [];
}
const fast = (g, m) => { const c = g.f?.open ? g.f : g.r; if (c?.open && !(c.dataChannel?.bufferedAmount > 60000)) raw(c, m); };
/* ---------- who is who ---------- */
/** An agent's number on the wire. The host hands them out, announcing each new face. */
function nid(a) { if (!a) return 0; if (a.beast) return -1; if (a.nid) return a.nid; if (!N.host || !a.ch || !a.maxHp) return 0; a.nid = ++idN; ids.set(a.nid, a); ev(face(a)); return a.nid; }
const face = a => ['+', a.nid, a.fac, a.cls, a.isPlayer ? N.name : a.name || '', a.isPlayer ? 1 : a.remote || 0, a.boss ? 1 : 0, Math.round(a.maxHp), R(a.pos.x), R(a.pos.y), R(a.pos.z), R(a.yaw), a.spawnN || 0];
const who = n => n === -1 ? G.beast?.user || null : ids.get(n) || null;
/* ---------- the rules of who decides ---------- */
/** Returns true when this blow is not ours to deal (and passes it on if somebody else must). */
N.hurt = (a, dmg, src, head) => {
  if (N.guest) {
    if (N.show) return true; if (a === G.player) return !(N.apply || src === a); if (!mine(src) || !a.nid || src.fac === a.fac || (G.armored(a.on) && dmg < 900)) return true;
    a.hp -= dmg; a.ch.flinch = 1; const done = a.hp <= 0; hud.hit(head, done); sfx.hit(head); if (done && a.boss) { a.hp = 1; if (G.finish?.(a, src)) return true; } ev(['h', a.nid, R(dmg, 10), head ? 1 : 0]); return true;
  }
  if (a.remote) { if ((N.apply || !src?.remote) && a.alive && !(src && src.fac === a.fac) && !(G.armored(a.on) && dmg < 900) && G.time >= (a.safeT || 0)) { a.lastHit = G.time; a.ch.flinch = 1; N.to(a.remote, ['h', nid(src), R(dmg, 10), head ? 1 : 0]); } return true; }
  return !!src?.remote && !N.apply;
};
N.hurtM = (m, dmg, src, leg, blast) => {
  if (N.guest) { if (!N.show && mine(src) && m.back <= 0 && !m.dead) ev(['m', G.machines.indexOf(m), R(Math.min(dmg, 1e6), 10), leg ?? -1, blast ? 1 : 0]); return true; }
  if (src?.remote && !N.apply) return true; if (m.user?.remote) N.to(m.user.remote, ['mh', R(dmg, 10)]); return false;
};
/** Damage to the scenery: true when it is not ours to do. */
N.hold = (src, e) => { if (N.guest) { if (!N.show && mine(src) && e) ev(e); return true; } return !!src?.remote && !N.apply; };
N.broke = (t, dx, dz, src) => { if (N.host) ev(['w', BRK.indexOf(t), R(dx), R(dz), nid(src)]); };
N.dead = (m, src) => { if (N.host) ev(['md', G.machines.indexOf(m), nid(src)]); };
N.fired = (s, o, d, w, from) => { if (N.auth(s)) ev(['b', nid(s), WK.indexOf(WN.get(w.n)), R(o.x), R(o.y), R(o.z), R(d.x, 1e4), R(d.y, 1e4), R(d.z, 1e4), R(from.x), R(from.y), R(from.z)]); };
N.threw = (a, x, y, z) => { if (N.auth(a)) ev(['n', nid(a), R(x), R(y), R(z)]); };
N.power = (k, s, v) => { if (N.auth(s)) ev([k, nid(s), R(v)]); };
N.killed = (a, src, head) => ev(['k', nid(src && src !== a ? src : null), nid(a), head ? 1 : 0, a.on || a.wasOn ? 1 : 0]);
N.blade = (s, q, dmg) => { if (q.alive && G.time >= (q.safeT || 0)) N.to(q.remote, ['bl', nid(s), R(dmg, 10)]); };
N.repair = m => ev(['rp', G.machines.indexOf(m)]);
/** Something that is only mine to feel, even though an enemy did it. */
N.self = f => { const q = N.apply; N.apply = true; try { f(); } finally { N.apply = q; } };
N.quiet = f => { const q = N.rec; N.rec = 0; try { f(); } finally { N.rec = q; } };
/** Runs f, letting the others see and hear the effects it makes. */
N.shared = (p, f) => { if (!N.on) return f(); const q = N.rec, o = N.at; N.rec = 1; N.at = p; try { return f(); } finally { N.rec = q; N.at = o; } };
/* effects worth sharing: [object, name, needs somewhere to come from] */
const FX = [[fx, 'ring'], [fx, 'flash'], [fx, 'hit'], [fx, 'explode'], [fx, 'trail'], [fx, 'dust'], [sfx, 'boom'], [sfx, 'stomp'], [sfx, 'crumble'], [sfx, 'roar'], [sfx, 'swing', 1], [sfx, 'parry', 1], [sfx, 'wave', 1]], ALL = [[hud, 'event'], [sfx, 'post'], [sfx, 'horn']], play = {};
for (const [o, n, near] of FX) { const f = play[n] = o[n].bind(o); o[n] = (...a) => { if (N.on && N.rec) ev(['f', n, near ? [R(N.at?.x || 0), R(N.at?.z || 0)] : a.map(v => typeof v === 'number' ? R(v) : v && v.x !== undefined ? { x: R(v.x), y: R(v.y || 0), z: R(v.z) } : v)]); return f(...a); }; if (near) play[n] = (x, z) => { const p = G.player?.pos; if (p && Math.hypot(p.x - x, p.z - z) < 30) f(); }; }
for (const [o, n] of ALL) { const f = play[n] = o[n].bind(o); o[n] = (...a) => { if (N.host) ev(['f', n, a]); return f(...a); }; }
play.banner = hud.banner.bind(hud); hud.banner = (a, b, all) => { if (N.host && all) ev(['f', 'banner', [a, b]]); play.banner(a, b); };
/* ---------- packing people and machines ---------- */
function pack(a) {
  const c = a.ch, s = c.ps || {}, f = 1 | (a.crouch ? 2 : 0) | (s.aim ? 4 : 0) | (s.sprint ? 8 : 0) | (a.air ? 16 : 0) | (s.reload ? 32 : 0) | (a.guard || s.guard ? 64 : 0) | (c.throwT > .2 ? 128 : 0) | (c.side < 0 ? 256 : 0) | (a.crouch === 2 ? 512 : 0) | (a.fac === 'o' && spotted(a) ? 1024 : 0) | (G.time < (a.safeT || 0) ? 2048 : 0) | (a.stunT > G.time ? 4096 : 0);
  return [nid(a), CK.indexOf(a.cls), GK.indexOf(c.wt), R(a.pos.x), R(a.pos.y), R(a.pos.z), R(a.yaw), R(s.pitch || 0), f, Math.ceil(a.hp), a.on ? G.machines.indexOf(a.on) + 1 : 0, (c.atk || 0) % 1000 * 8 + (c.atkM ?? 7), R(s.lean || 0)];
}
function unpack(a, r) {
  const [, cls, wt, x, y, z, yaw, pitch, f, hp, on, atk, lean] = r, t = now(), o = a.q, dt = o ? t - o.at : 0; let vx = 0, vy = 0, vz = 0; if (o && dt > .01 && dt < .6) { const k = 1 / Math.max(dt, .04); vx = clamp((x - o.x) * k, -30, 30); vy = clamp((y - o.y) * k, -15, 15); vz = clamp((z - o.z) * k, -30, 30); if (Math.hypot(x - o.x, z - o.z) > 4) vx = vy = vz = 0; }
  a.q = { x, y, z, yaw, pitch, f, lean, atk, at: t, vx: o ? (o.vx + vx) / 2 : 0, vy, vz: o ? (o.vz + vz) / 2 : 0 };
  if (CK[cls] && CK[cls] !== a.cls) { recast(a, CK[cls]); a.maxHp = CLS[a.cls].hp; if (a.remote && CLS[a.cls].mys && N.host) B.rival = G.time + 12; } a.hero = a.remote && CLS[a.cls].hero ? CLS[a.cls] : null; a.hp = hp; a.maxHp = Math.max(a.maxHp, hp);
  a.crouch = f & 512 ? 2 : !!(f & 2); a.guard = !!(f & 64); a.air = !!(f & 16); a.spot = !!(f & 1024); a.sprint = !!(f & 8); a.ch.side = f & 256 ? -1 : 1; if (f & 2048) a.safeT = G.time + .3; if (f & 128 && !(o?.f & 128)) a.ch.throwT = .6; if (o && atk !== o.atk) a.ch.attack(atk % 8);
  const g = GK[wt]; if (g) { if (WEP[g] && g !== 'turret') a.weapon = g; if (a.ch.wt !== g) a.ch.setWeapon(g); } return on;
}
const packM = (m, i) => { const p = m.pos || m, t = m.kind === 'turret', k = m.kind === 'skim'; let q = 0; if (m.rig) for (const l of m.rig.legs) if (l.off) q |= 1 << l.i; return [i, 0, Math.ceil(m.hp), m.back > 0 ? 1 : 0, R(p.x), R(p.y), R(p.z), R(m.yaw), R(t ? m.pitch : k ? m.roll : m.hy), R(t ? 0 : k ? m.tilt || 0 : m.gp), R(m.vel?.x || 0), R(m.vel?.z || 0), q]; };
/** Is somebody on another computer moving this machine? */
N.drives = m => N.guest ? !G.player || m.user !== G.player : !!m.user?.remote;
/** Eases a machine towards where its driver says it is. */
N.move = (m, dt) => {
  const q = m.nq; if (!q) return; const [, , , , x, y, z, yaw, a, b, vx, vz] = q, k = m.kind; m.yaw = dampAng(m.yaw, yaw, 12, dt); if (k === 'turret') { m.pitch = damp(m.pitch, a, 12, dt); return; }
  const age = Math.min(.25, now() - m.nat), tx = x + vx * age, tz = z + vz * age, p = m.pos; if (Math.hypot(tx - p.x, tz - p.z) > 5) { p.set(x, y, z); m.yaw = yaw; if (m.titan) { m.hy = a; m.rig?.legs.forEach(l => l.off || (l.t = 1)); m.rig && !m.rig.lost && m.rig.reset(p, yaw); } } else { p.x = damp(p.x, tx, 10, dt); p.z = damp(p.z, tz, 10, dt); if (Math.abs(p.y - y) > .8) p.y = damp(p.y, y, 8, dt); } m.vel.set(vx, 0, vz);
  if (k === 'skim') { m.roll = damp(m.roll, a, 10, dt); m.tilt = damp(m.tilt || 0, b, 10, dt); } else { m.hy = dampAng(m.hy, a, 12, dt); m.gp = damp(m.gp, b, 12, dt); }
};
/** Guest: the host's word on a machine. */
function syncM(r) {
  const m = G.machines?.[r[0]]; if (!m || m.beast) return; m.nq = r; m.nat = now(); m.hp = r[2]; const gone = r[3];
  if (gone && !(m.back > 0)) { m.back = 999; if (m.kind !== 'turret' && !m.ft) m.g.visible = false; } else if (!gone && m.back > 0 && now() - (m.mdT || -9) > 1.5) { if (m.kind === 'turret') m.back = 0; else if (m.kind === 'skim') placeSkim(m); else placeTitan(m, { x: r[4], z: r[6], yaw: r[7] }); }
  if (m.rig && m.back <= 0 && !m.dead) { let fix = false; for (const l of m.rig.legs) { const off = !!(r[12] >> l.i & 1); if (off && !l.off) breakLeg(m, l, null); else if (!off && l.off) fix = true; } if (fix) m.rig.reset(m.pos, m.yaw); }
}
/** Seats a mirrored soldier on whatever the other computer says. */
function sit(a, on) { const m = on ? G.machines[on - 1] : null; if (a.on === m) return; if (a.on) { if (a.on.user === a) a.on.user = null; a.on = null; a.ch.root.visible = true; a.ch.root.rotation.set(0, a.yaw, 0); } if (!m || m.user === G.player && G.player) return; if (m.user && m.user !== a) m.user.on = null; m.user = a; a.on = m; }
/* ---------- moving mirrored people ---------- */
N.puppet = (a, dt) => {
  if (!a.alive || a.gone) return updateAgent(a, dt);
  if (a.pushT > G.time || (N.guest && a.stunT > G.time)) { const e = ['i', nid(a), R(a.vel.x), R(a.vy), R(a.vel.z), R(Math.max(0, a.pushT - G.time) || 0), R(Math.max(0, a.stunT - G.time) || 0)]; if (N.host) N.to(a.remote, e); else ev(e); a.pushT = a.stunT = a.vy = 0; }
  if (G.duel?.a === a || G.fin?.a === a) return; const q = a.q, c = a.ch, m = a.on; if (!q) { c.pose({ vx: 0, vz: 0 }, dt); return; }
  if (m) { a.lx = a.lz = a.lean = 0; if (m.kind === 'skim') ridePose(a, m, dt); else if (m.kind === 'turret') { const s = seat(m); a.pos.set(s.x, groundAt(s.x, m.y + .4, s.z), s.z); a.vel.set(0, 0, 0); a.yaw = m.yaw; c.pose({ vx: 0, vz: 0, aim: true, pitch: m.pitch * .3 }, dt); c.root.position.copy(a.pos); c.root.rotation.set(0, a.yaw, 0); } return; }
  const g = Math.min(.18, now() - q.at), p = a.pos, x = q.x + q.vx * g, y = q.y + q.vy * g, z = q.z + q.vz * g, ox = p.x, oz = p.z; if (Math.hypot(x - p.x, z - p.z) > 4 || Math.abs(y - p.y) > 6) { p.set(q.x, q.y, q.z); a.vel.set(0, 0, 0); } else { const k = 1 - Math.exp(-13 * dt); p.x += (x - p.x) * k; p.y += (y - p.y) * k; p.z += (z - p.z) * k; const i = 1 / Math.max(dt, .004); a.vel.x = damp(a.vel.x, (p.x - ox) * i, 12, dt); a.vel.z = damp(a.vel.z, (p.z - oz) * i, 12, dt); }
  a.speed = Math.hypot(a.vel.x, a.vel.z); a.yaw = dampAng(a.yaw, q.yaw, 16, dt); a.pitch = q.pitch; const f = q.f, cs = Math.cos(a.yaw), sn = Math.sin(a.yaw); a.lean = q.lean; a.lx = -cs * .5 * q.lean; a.lz = sn * .5 * q.lean; a.rl = f & 32 ? Math.min(.99, (a.rl || 0) + dt / (WEP[a.weapon]?.rl || 2)) : 0; if (f & 4096) c.flinch = .7;
  c.root.visible = true; c.pose({ vx: a.vel.x * cs - a.vel.z * sn, vz: a.vel.x * sn + a.vel.z * cs, crouch: a.crouch, aim: !!(f & 4), pitch: q.pitch, sprint: a.sprint, air: a.air, guard: a.guard && !(c.swing > 0), reload: a.rl, lean: q.lean }, dt); c.root.position.copy(p); c.root.rotation.set(0, a.yaw, 0);
};
/** Host: a special character caught in a guest's blade lock or finishing move stands where the guest puts them. */
N.held = (a, dt) => { if (!(a.held > G.time)) return false; a.vel.set(0, 0, 0); a.ch.pose({ vx: 0, vz: 0, guard: a.heldG, aim: true }, dt); a.ch.root.position.copy(a.pos); a.ch.root.rotation.set(0, a.yaw, 0); return true; };
/* ---------- what comes in ---------- */
function shotFx(s, wk, o, d) { const big = wk === 'walk' || wk === 'tank', gun = big || ['walk2', 'tank2', 'turret', 'skim'].includes(wk), w = WEP[wk]; if (now() - (lastShot.get(s) || 0) < .03) return; lastShot.set(s, now()); fx.muzzle(o, d.x, d.y, d.z, G.side[s.fac], big ? 3 : w.blast ? 2.2 : 1.1); if (big) sfx.cannon(o); else sfx.shot(gun ? 'turret' : wk, o, false); if (s.ch) s.ch.kick = w.blast ? 2 : 1; }
const RELAY = new Set(['b', 'n', 'f', 'st', 'tb', 'sup']);
/** Events both sides understand. s: the guest it came from, if any. */
function common(e, g) {
  const k = e[0];
  if (k === 'f') { play[e[1]]?.(...e[2]); return true; } const a = g && k !== 'rp' ? g.a : who(e[1]);
  if (k === 'b') { const w = WEP[WK[e[2]]]; if (!a || !w || !a.ch) return true; const o = V(e[3], e[4], e[5]), d = V(e[6], e[7], e[8]), f = V(e[9], e[10], e[11]); fireBolt(a, o, d, w, f, 1); shotFx(a, WK[e[2]], f, d); return true; }
  if (k === 'n') { if (a?.ch) { throwNade(a, e[2], e[3], e[4]); const p = G.player; if (a.fac === 'o' && p?.alive && Math.hypot(a.pos.x + e[2] * 1.2 - p.pos.x, a.pos.z + e[4] * 1.2 - p.pos.z) < 8) hud.toast('GRENADE!'); } return true; }
  if (k === 'st') { if (a?.alive && !a.storm) storm(a, e[2]); return true; } if (k === 'tb') { if (a?.alive && !a.thr) throwBlade(a, e[2]); return true; } if (k === 'sup') { if (a) G.supply(a); return true; } return false;
}
function push(p, e) { p.vel.x = e[2]; p.vel.z = e[4]; p.vy = e[3]; p.pos.y += .05; if (e[5]) p.pushT = G.time + e[5]; if (e[6]) p.stunT = G.time + e[6]; p.path = null; }
/** Host: something a guest did. */
function fromGuest(g, e) {
  const k = e[0], a = g.a; if (!g.slot) return; if (k === 'rdy') return welcome(g); if (k === 'bye') return drop(g, 'left'); if (k === 'gm' || k === 'gb') return N.hooks.asked?.(g.slot, g.name, e); if (!B.on || !g.ready) return;
  if (RELAY.has(k)) { if (k !== 'f' && a) e[1] = a.nid; const c = e.slice(); c.from = g.slot; out.push(c); common(e, g); return; }
  if (k === 'sp') { if (a && !a.gone) { if (a.on) dismount(a); if (a.alive) { a.alive = false; a.remove(); } } if (!CLS[e[1]]) return; const q = g.a = new Agent({ fac: 'r', cls: e[1], x: e[2], y: e[3], z: e[4], yaw: e[5] }); Object.assign(q, { remote: g.slot, puppet: true, name: g.name, spawnN: e[6], safeT: G.time + 2.5 }); nid(q); return; }
  if (!a) return; if (k === 'x') { if (a.on) dismount(a); a.alive = false; a.remove(); g.a = null; return; }
  if (k === 'd') { if (a.alive) die(a, who(e[1]), e[2]); return; }
  N.apply = true; try {
    if (k === 'h') { const t = ids.get(e[1]); if (t && t.alive && !t.gone) { if (e[2] > 5000) t.safeT = 0; hurt(t, e[2], a, !!e[3]); } } else if (k === 'm') { const m = G.machines[e[1]]; if (m) hurtMachine(m, e[2], a, e[3] < 0 ? undefined : e[3], e[4]); }
    else if (k === 'i') { const t = ids.get(e[1]); if (t?.alive && !t.on && !t.remote) push(t, e); } else if (k === 'bb') G.breakBlast(e[1], e[2], e[3], e[4], a); else if (k === 'bh') { const t = BRK[e[1]]; if (t) G.breakHit({ brk: t }, e[2], { dx: e[3], dz: e[4], s: a, own: true }); } else if (k === 'cr') G.crush(e[1], e[2], e[3], e[4], a);
    else if (k === 'rp') { const m = G.machines[e[1]]; if (m && !m.user) { m.hp = m.max; if (m.kind !== 'skim') { if (!m.titan) m.back = 0; } m.rig?.reset(m.pos, m.yaw); } }
  } finally { N.apply = false; }
}
/** Host: where a guest is right now. */
function guestState(g, s) {
  const a = g.a; if (!a || !a.alive || a.spawnN !== s.c || s.n <= (g.seq || 0)) return; g.seq = s.n; const on = unpack(a, s.p), m = on ? G.machines[on - 1] : null;
  if (a.on && a.on !== m) dismount(a); if (m && a.on !== m && !(m.back > 0)) { const u = m.user; if (u && (u.isPlayer || u.remote)) N.to(g.slot, ['off']); else { if (u) { dismount(u); u.noRide = G.time + 30; } mount(a, m); } } if (a.on && s.m) { a.on.nq = s.m; a.on.nat = now(); }
  if (s.h) { const b = ids.get(s.h[0]); if (b?.alive) { b.held = G.time + .35; b.heldG = s.h[5]; b.safeT = G.time + .2; b.pos.set(s.h[1], s.h[2], s.h[3]); b.yaw = s.h[4]; b.storm && (b.storm.t = 0); } }
}
/** Guest: something the host says. */
function fromHost(e) {
  const k = e[0], p = G.player;
  if (k === 'wel') { N.slot = e[1]; N.names = e[2]; N.code = e[3]; N.hooks.joined?.(); return; } if (k === 'no') { fail(e[1]); return; } if (k === 'names') { N.names = e[1]; if (e[2]) hud.pick(e[2]); N.hooks.room?.(); return; }
  if (k === 'bye') return N.leave('The host ended the game.'); if (k === 'start') { N.live = false; ids.clear(); N.hooks.start?.({ map: e[1], side: e[2], diff: e[3], war: e[4] }); return; } if (k === 'halt') { N.live = false; ids.clear(); if (!e[1]) N.hooks.wait?.(); return; } if (k === 'gal') { N.live = false; ids.clear(); N.hooks.galaxy?.(e[1]); return; } if (k === 'init') { N.live = true; B.max = e[1]; wreckNow(e[2]); return; } if (!N.live) return;
  if (k === '+') { const [, n, fac, cls, name, own, boss, max, x, y, z, yaw, sn] = e; if (own === N.slot) { if (p && sn === spawnN) { p.nid = n; ids.set(n, p); } return; } if (ids.has(n)) return; const a = new Agent({ fac, cls, x, y, z, yaw }); Object.assign(a, { nid: n, puppet: true, name, remote: own, hp: max, maxHp: max, boss: boss ? CLS[cls] : null, qt: now() }); ids.set(n, a); return; }
  if (common(e)) return;
  if (k === 'k') { const s = who(e[1]), a = who(e[2]); if (!a) return; const ride = !!e[4]; if (a !== p && a.alive !== false) { sit(a, 0); a.hp = 0; a.alive = false; a.deadT = G.time; a.guard = false; a.ch.setWeapon(a.weapon); } hud.kill(s && s !== a ? s : null, a, e[3]); if (mine(s) && s !== a) reward(a, s, e[3], ride); if (a === B.boss) B.boss = null; return; }
  if (k === 'w') { const t = BRK[e[1]]; if (t) { N.show = true; try { bring(t, e[2], e[3], who(e[4])); } finally { N.show = false; } } return; }
  if (k === 'md') { const m = G.machines[e[1]]; if (!m) return; N.show = true; m.mdT = now(); try { if (m.titan) { m.g.visible = true; m.back = 0; destroy(m, who(e[2])); } else { m.back = 0; m.boom(who(e[2])); } } finally { N.show = false; } return; }
  if (k === 'dr') { put('kit', { x: e[1], y: e[2], z: e[3] }, 25); return; } if (k === 'sc') { score(e[1], e[2]); if (e[3] && p && !p.hero) B.hk = Math.min(B.hn, B.hk + e[3]); return; }
  if (k === 'wb') return netStrike(e[1]); if (k === 'wr') return netRock(e[1]); if (k === 'T') return slow(e);
  if (k === 'end') { B.over = true; B.why = e[2]; G.time = e[3]; B.t.r = e[4]; B.t.o = e[5]; N.live = false; G.onEnd(!!e[1]); return; }
  if (!p?.alive) return; if (k === 'h') { N.self(() => hurt(p, e[2], who(e[1]), !!e[3])); return; } if (k === 'bl') { const s = who(e[1]); if (s) N.self(() => G.bladeHit(s, p, e[2])); return; }
  if (k === 'mh') { fx.shake = Math.max(fx.shake, .15); if (p.on) hud.hurt(null, Math.min(6, e[1] * .1)); return; } if (k === 'i') { if (!p.on) push(p, e); return; } if (k === 'off') { if (p.on) dismount(p); hud.toast('Somebody else has it'); }
}
/** Host: tickets, posts and weather, a few times a second. */
const slowPack = () => ['T', R(B.t.r), R(B.t.o), B.posts.map(p => [p.own || 0, R(p.cap, 1e3), p.busy ? 1 : 0, p.nr, p.no, p.lead || 0]), B.boss ? nid(B.boss) : 0, R(B.noPost.r), R(B.noPost.o), B.bleed?.r ? 1 : 0, B.bleed?.o ? 1 : 0, packWeather()];
function slow(e) {
  B.t.r = e[1]; B.t.o = e[2]; const P = G.player; e[3].forEach((q, i) => { const p = B.posts[i]; if (!p) return; const own = q[0] || null, me = P?.alive && Math.hypot(P.pos.x - p.x, P.pos.z - p.z) < p.r; if (own !== p.own && N.seeded) { if (own === 'r' && me) { G.stats.caps++; score(50, 'Post captured'); } else if (!own && p.own === 'o' && me) score(20, 'Post neutralised'); } Object.assign(p, { own, cap: q[1], busy: !!q[2], nr: q[3], no: q[4], lead: q[5] || null }); }); N.seeded = true;
  B.boss = e[4] ? who(e[4]) : null; B.noPost.r = e[5]; B.noPost.o = e[6]; (B.bleed ||= {}).r = !!e[7]; B.bleed.o = !!e[8]; netWeather(e[9]);
}
function snap(s) { if (!N.live || s.n <= seen) return; seen = s.n; last = now(); const t = now(); for (const r of s.a) { const a = ids.get(r[0]); if (!a || a === G.player || !a.alive || a.gone) continue; a.qt = t; sit(a, unpack(a, r)); } for (const r of s.m) syncM(r); if (s.b) netBeast(s.b); for (const [n, a] of ids) if (a !== G.player && (a.gone || (a.alive && t - a.qt > 2.5))) { sit(a, 0); if (a.alive) { a.alive = false; a.remove(); } ids.delete(n); } }
/** Deals with everything that arrived since the last frame. */
N.pump = () => {
  if (!inbox.length || G.state === 'load') return; const l = inbox; inbox = []; for (let i = 0; i < l.length; i++) { const [g, m] = l[i]; if (!N.on && !N.joining) return; try { if (N.host) { g.heard = now(); if (m.e) for (const e of m.e) fromGuest(g, e); else if (m.p && B.on && g.ready) guestState(g, m); else if (m.hi) hello(g, m); } else { last = now(); if (m.e) for (const e of m.e) fromHost(e); else if (m.a) snap(m); } } catch (e) { console.error('net', e); } if (G.state === 'load') { inbox = [...l.slice(i + 1), ...inbox]; return; } }
};
/** Sends our side of things. Called at the end of every frame. */
N.update = dt => {
  if (!N.on) return; const t = now(), run = B.on && G.state !== 'menu';
  if (N.host) {
    if (t - (N.beat || 0) > 2) { N.beat = t; for (const g of guests.values()) raw(g.r, { k: 1 }); } for (const g of [...guests.values()]) if (g.heard && t - g.heard > 12) drop(g, 'lost connection'); if (run && !B.over && guests.size) { if (t - slowT > .25) { slowT = t; ev(slowPack()); }
      if (t - snapT > .062) { snapT = t; const a = G.agents.filter(q => q.alive && !q.gone).map(pack), users = m => m; let m = []; G.machines.forEach((q, i) => { if (q.beast) return; const r = users(packM(q, i)), s = r.join(); if (s !== q.sent || t - (q.sentT || 0) > 1) { q.sent = s; q.sentT = t; m.push(r); } }); const s = { n: ++seq, a, m, b: packBeast() }; for (const g of guests.values()) if (g.ready) fast(g, s); } }
  } else {
    const p = G.player; if (last && t - last > 15) return N.leave('Lost the connection to the host.'); if (t - snapT > .048) { snapT = t; if (N.live && p?.alive && p.nid) { const s = { n: ++seq, c: spawnN, p: pack(p) }; if (p.on) s.m = packM(p.on, 0); const D = G.duel || G.fin; if (D?.a.puppet) { const q = D.a; s.h = [q.nid, R(q.pos.x), R(q.pos.y), R(q.pos.z), R(q.yaw), G.duel ? 1 : 0]; } fast(link, s); } else if (t - (N.beat || 0) > 1) { N.beat = t; raw(link?.r, { k: 1 }); } }
  }
  if (t - flushT > .03) { flushT = t; flush(); } label();
};
/* ---------- names over friends ---------- */
const v3 = new THREE.Vector3();
function label() { const E = $('tags'), use = new Set(); if (G.state === 'play') for (const a of G.agents) if (a.remote && a.alive && !a.isPlayer) { use.add(a.remote); let e = tags[a.remote]; if (!e) { e = tags[a.remote] = document.createElement('div'); e.innerHTML = '<span></span><i><b></b></i>'; E.append(e); } v3.set(a.pos.x, a.pos.y + (a.on?.titan ? a.on.camH || 4 : 2.15), a.pos.z).project(G.camera); const s = v3.z < 1 && Math.abs(v3.x) < 1.05 && Math.abs(v3.y) < 1.05; e.style.display = s ? '' : 'none'; if (s) { e.style.transform = `translate(${((v3.x * .5 + .5) * innerWidth).toFixed(1)}px,${((.5 - v3.y * .5) * innerHeight).toFixed(1)}px) translate(-50%,-100%)`; if (e.firstChild.textContent !== a.name) e.firstChild.textContent = a.name; e.lastChild.firstChild.style.width = clamp(a.hp / a.maxHp, 0, 1) * 100 + '%'; } } for (const k in tags) if (!use.has(+k)) { tags[k].remove(); delete tags[k]; } }
/* ---------- rooms ---------- */
const mk = id => new Peer(id, { debug: 0 }), clean = s => String(s || '').replace(/[<>&]/g, '').trim().slice(0, 14) || 'Player', roll = () => Array.from({ length: 5 }, () => ABC[Math.floor(Math.random() * ABC.length)]).join('');
const crew = msg => { N.names = { 1: N.name }; for (const g of guests.values()) if (g.name) N.names[g.slot] = g.name; for (const g of guests.values()) if (g.name) batch(g.r, [['names', N.names, msg || '']]); if (msg) hud.pick(msg); N.hooks.room?.(); };
/** Opens a room. Resolves with its code. */
N.open = name => new Promise((ok, bad) => {
  N.leave(); N.name = clean(name); let tries = 0, done = false; const go = () => {
    const code = roll(), p = peer = mk(PRE + code); const t = setTimeout(() => { if (!done && peer === p) { p.destroy(); bad(Error('The meeting server did not answer. Check your internet and try again.')); } }, 15000);
    p.on('open', () => { if (done) return; done = true; clearTimeout(t); Object.assign(N, { on: true, host: true, guest: false, slot: 1, code, names: { 1: N.name } }); ticking(true); ok(code); }); p.on('disconnected', () => { if (N.host && peer === p && !p.destroyed) setTimeout(() => { try { if (peer === p && p.disconnected && !p.destroyed) p.reconnect(); } catch { } }, 1500); });
    p.on('error', e => { if (e.type === 'unavailable-id' && tries++ < 4) { clearTimeout(t); p.destroy(); go(); } else if (!done) { clearTimeout(t); p.destroy(); bad(Error('Could not open a room. Check your internet and try again.')); } });
    p.on('connection', c => { let g; if (c.label === 'f') { const at = () => { g = [...guests.values()].find(q => q.peer === c.peer); if (g) g.f = c; }; c.on('open', at); c.on('data', m => { if (!g) at(); if (g) inbox.push([g, m]); }); return; } g = { r: c, peer: c.peer, slot: 0, heard: now() }; c.on('data', m => inbox.push([g, m])); c.on('close', () => { if (guests.get(g.slot) === g) drop(g, 'left'); }); });
  }; go();
});
function hello(g, m) {
  if (g.name) return; let s = 2; while (guests.has(s)) s++; const no = m.v !== VER ? 'That game is a different version. Both of you should refresh the page.' : s > MAX ? 'That battle is full (4 players).' : ''; if (no) { batch(g.r, [['no', no]]); setTimeout(() => g.r.close(), 800); return; }
  g.slot = s; g.name = clean(m.hi); guests.set(s, g); batch(g.r, [['wel', s, N.names, N.code]]); crew(`${g.name} joined`); if (B.on && !B.over) batch(g.r, [startMsg()]); else { const p = N.hooks.map?.(); if (p) batch(g.r, [['gal', p]]); }
}
/** Host: the star map, for everyone. */
N.map2 = p => { flush(); for (const g of guests.values()) if (g.name) batch(g.r, [['gal', p]]); };
const startMsg = () => ['start', N.map, G.side.r, G.diff, N.war];
/** Host: the battle has begun; bring everybody along. */
N.begin = (map, war) => { N.map = map; N.war = war ? { name: war.name, classes: war.classes, mods: war.mods } : null; if (!N.host) return; idN = 0; ids.clear(); out = []; for (const g of guests.values()) { g.a = null; g.ready = false; batch(g.r, [startMsg()]); } };
/** Host: a guest has the battlefield loaded: tell them everything so far. */
function welcome(g) { if (!B.on || B.over) return; flush(); g.ready = true; g.a = null; const l = [['init', B.max, BRK.map((t, i) => t.dead ? i : -1).filter(i => i >= 0)]]; for (const a of G.agents) if (!a.gone && a.alive) { if (!a.nid) nid(a); l.push(face(a)); } l.push(slowPack()); batch(g.r, l); for (const m of G.machines) m.sent = ''; }
N.ended = (w, why) => { if (N.host) { ev(['end', w ? 1 : 0, why, R(G.time), Math.ceil(B.t.r), Math.ceil(B.t.o)]); flush(); for (const g of guests.values()) { g.ready = false; g.a = null; } } };
N.halt = quiet => { flush(); for (const g of guests.values()) { if (g.ready) batch(g.r, [['halt', quiet ? 1 : 0]]); g.ready = false; g.a = null; } };
function drop(g, why) { if (guests.get(g.slot) !== g) return; guests.delete(g.slot); if (g.a && !g.a.gone) { if (g.a.on) dismount(g.a); g.a.alive = false; g.a.remove(); } try { g.r.close(); g.f?.close(); } catch { } crew(`${g.name} ${why}`); }
let failJoin = null; const fail = m => { const f = failJoin; failJoin = null; N.leave(); if (f) f(Error(m)); else N.hooks.left?.(m); };
/** Joins the room with this code. Resolves once the host has let us in. */
N.join = (code, name) => new Promise((ok, bad) => {
  N.leave(); N.name = clean(name); code = String(code).toUpperCase().replace(/[^A-Z0-9]/g, ''); if (code.length !== 5) return bad(Error('A code has 5 letters and numbers.')); N.joining = true; failJoin = bad; const p = peer = mk(), t = setTimeout(() => { if (N.joining && peer === p) fail('Could not reach that battle. Check the code and try again.'); }, 20000); N.hooks.joined = () => { clearTimeout(t); failJoin = null; N.joining = false; Object.assign(N, { on: true, guest: true, host: false }); last = now(); ticking(true); ok(); };
  p.on('error', e => { if (!N.joining) return; clearTimeout(t); fail(e.type === 'peer-unavailable' ? 'No battle has that code. Check it with your friend.' : 'Could not connect. Check your internet and try again.'); });
  p.on('open', () => { const r = p.connect(PRE + code, { label: 'r', reliable: true, serialization: 'json' }); link = { r }; r.on('open', () => { raw(r, { hi: N.name, v: VER }); const f = p.connect(PRE + code, { label: 'f', reliable: false, serialization: 'json' }); f.on('open', () => { if (link?.r === r) link.f = f; }); f.on('data', m => inbox.push([0, m])); }); r.on('data', m => inbox.push([0, m])); r.on('close', () => { if (link?.r === r && N.on) N.leave('The host ended the game.'); }); });
});
/** Guest: the battlefield is built. */
N.ready = () => { seen = 0; N.seeded = false; ev(['rdy']); };
N.spawned = p => { if (!N.guest) return; spawnN++; ev(['sp', p.cls, R(p.pos.x), R(p.pos.y), R(p.pos.z), R(p.yaw), spawnN]); };
/** Leaves or closes the room. msg: tell the player why. */
N.leave = msg => { const was = N.on; if (was) { try { if (N.guest) batch(link?.r, [['bye']]); else for (const g of guests.values()) batch(g.r, [['bye']]); } catch { } } const p = peer; peer = null; link = null; guests = new Map(); inbox = []; out = []; ids.clear(); seen = seq = last = 0; Object.assign(N, { on: false, host: false, guest: false, joining: false, live: false, apply: false, show: false, rec: 0, code: '', names: {} }); for (const k in tags) { tags[k].remove(); delete tags[k]; } ticking(false); if (p) setTimeout(() => p.destroy(), was ? 400 : 0); if (was) { N.hooks.room?.(); if (msg) N.hooks.left?.(msg); } };
addEventListener('pagehide', () => { if (N.on) { N.leave(); } });
/** Browsers stop drawing a hidden tab; the battle must go on for the others. */
function ticking(on) { timer?.terminate(); timer = null; if (!on) return; try { const u = URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)'])); timer = new Worker(u); URL.revokeObjectURL(u); let t = 0; timer.onmessage = () => { const n = performance.now(); if (document.hidden && !G.manual) N.hooks.step?.(Math.min(.05, (n - t) / 1000)); t = n; }; } catch { } }
N.debug = () => ({ ids, guests, inbox, out, seen, link });
