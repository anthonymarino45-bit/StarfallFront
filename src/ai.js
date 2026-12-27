// Tactical AI, identical for both sides.
// March on an objective; in contact: cover -> hide -> peek & fire -> hide, then bound to better cover while comrades shoot.
import { G, V, lv, clamp, lerp, rand, wrap, damp, dampAng, d2, gauss, ray, los, groundAt, floorAt, findPath, isFree, walkLine, coverNear, flowDist, flowPath } from './core.js';
import { WEP, CLS, physMove, fireBolt, throwNade } from './agents.js';
import { mystic, commander } from './boss.js';
import { POSTS } from './world.js';
import { seat, mount, dismount, mountFire, drive, ridePose } from './machines.js';
import { crewAI } from './titans.js';
import { stunned } from './powers.js';
import { fx } from './fx.js';
import { sfx } from './audio.js';
import { hud } from './hud.js';
const a1 = V(), a2 = V(), known = { r: new Map(), o: new Map() };
export function resetAI() { known.r.clear(); known.o.clear(); dCache.r = dCache.o = null; }
const MEM = 6; // seconds a sighting is shared with the side
const spot = (fac, t) => known[fac].set(t, { x: t.pos.x + (t.lx || 0), y: t.pos.y, z: t.pos.z + (t.lz || 0), t: G.time });
export const spotted = t => { if (t.spot) return true; const k = known.r.get(t); return k && G.time - k.t < 3; };
export const markSpotted = t => spot('r', t);
function bark(a, s) { if (a.fac === 'r' && G.state === 'play' && G.time - (G.lastBark || 0) > 5 && G.player && d2(a.pos, G.player.pos) < 24) { G.lastBark = G.time; hud.bark(a.name, s); } }
/* G.dumb: a side left without the newer tricks, for comparing in tests */
const smart = (a, k) => !(G.off && G.off.f === a.fac && (!G.off.k || G.off.k === k));
/** Gunfire gives a position away to anyone in earshot. */
G.heard = s => { if (G.time < (s.loudT || 0) || !s.pos) return; s.loudT = G.time + .8; const f = s.fac === 'r' ? 'o' : 'r'; if (!smart({ fac: f }, 'hear') || !known[f]) return; const k = known[f].get(s); if (k && G.time - k.t < 1.2) return; for (const o of G.agents) if (o.alive && o.fac === f && d2(o.pos, s.pos) < 34) { known[f].set(s, { x: s.pos.x + rand(-1.5, 1.5), y: s.pos.y, z: s.pos.z + rand(-1.5, 1.5), t: G.time - 1.5 }); return; } };
/** Who fights how: the two closest to an enemy pin it down, the rest work round its sides. */
function squad(a, P) { if (G.time < (a.sqT || 0)) return; a.sqT = G.time + rand(1.5, 2.2); let rank = 0, n = 0; for (const o of G.agents) { if (o === a || !o.alive || o.fac !== a.fac || o.human || d2(o.pos, a.pos) > 26) continue; n++; if (Math.hypot(o.pos.x - P.x, o.pos.z - P.z) < P.d) rank++; } a.mates = n; a.flanker = n > 1 ? rank > 1 || (rank === 1 && n === 2) : a.hp > a.maxHp * .7 && Math.random() < .3; a.fside = rank & 1 ? 1 : -1; }
/** A guarding blade fighter facing us only sends shots back. */
const shielded = (a, t) => t.guard && Math.sin(t.yaw) * (a.pos.x - t.pos.x) + Math.cos(t.yaw) * (a.pos.z - t.pos.z) > d2(a.pos, t.pos) * .3;
const blade = t => CLS[t.cls]?.mys;
/** Known threats near an agent: shared sightings, closest first. */
function threats(a, max = 4) {
  const out = [], R = a.cls === 'sniper' ? 85 : 55; for (const [t, k] of known[a.fac]) { if (!t.alive || G.time - k.t > MEM) { known[a.fac].delete(t); continue; } const d = Math.hypot(k.x - a.pos.x, k.z - a.pos.z); if (d < R) out.push({ t, x: k.x, z: k.z, y: k.y + 1.45, d }); } return out.sort((p, q) => p.d - q.d).slice(0, max);
}
/* Danger field: how many known threats can see a 2 m tile. Lazily evaluated, refreshed every 1.2 s. */
const dCache = { r: null, o: null };
function danger(a, th) {
  if (!th.length) return null; let c = a.dc; if (!c || G.time - c.t > 1.2) c = a.dc = { t: G.time, m: new Map(), th: th.slice(0, 2) };
  return (x, z) => { const k = Math.floor(x / 2) * 4096 + Math.floor(z / 2); let v = c.m.get(k); if (v === undefined) { v = 0; for (const t of c.th) if (los(t.x, t.y, t.z, x, floorAt(x, z) + 1.1, z)) v++; c.m.set(k, v); } return v * 2.2; };
}
function travel(a, x, z, th) { const p = findPath(a.pos.x, a.pos.z, x, z, danger(a, th)); a.path = p; a.pi = 0; a.dest = { x, z }; return !!p; }
const taken = (a, x, z) => { for (const o of G.agents) if (o !== a && o.alive && o.fac === a.fac) { if (o.human ? Math.hypot(o.pos.x - x, o.pos.z - z) < 1 : Math.hypot((o.cov || o.pos).x - x, (o.cov || o.pos).z - z) < 1.4) return true; } return false; };
/** Corner lean: the smallest sidestep from which head and gun clear the corner while the body stays behind it. side: 1 right hand, -1 left hand. */
const LEAN = .5;
function leanFrom(x, z, th) {
  const dx = th.x - x, dz = th.z - z, l = Math.hypot(dx, dz) || 1, px = -dz / l, pz = dx / l, y = floorAt(x, z) + 1.45; let free = [1, 1];
  for (const q of [0, .3, .6, .9, 1.2]) for (const s of Math.random() < .5 ? [1, -1] : [-1, 1]) { const i = s > 0 ? 0 : 1; if (!free[i]) continue; const X = x + px * s * q, Z = z + pz * s * q; if (q && !(isFree(X, Z) && walkLine(x, z, X, Z))) { free[i] = 0; continue; } const sx = X + px * s * LEAN, sz = Z + pz * s * LEAN; if (!los(th.x, th.y, th.z, sx, y, sz) || ray(X, y, Z, px * s, 0, pz * s, LEAN + .06)) continue; return { x: X, z: Z, sx, sz, side: s }; }
  return null;
}
function peekFrom(x, z, th) { const n = leanFrom(x, z, th); if (n) return n; const dx = th.x - x, dz = th.z - z, l = Math.hypot(dx, dz) || 1, px = -dz / l, pz = dx / l, y = floorAt(x, z) + 1.45; for (const s of Math.random() < .5 ? [1, -1] : [-1, 1]) for (const q of [.9, 1.5]) { const X = x + px * s * q, Z = z + pz * s * q; if (isFree(X, Z) && walkLine(x, z, X, Z) && los(th.x, th.y, th.z, X, y, Z)) return { x: X, z: Z }; } return null; }
const PREF = { rifle: 18, rep: 16, sniper: 36, scatter: 9 };
/**
 * Pick cover. o: {x,z,rad} search area, goal? to advance on, retreat?, flank?
 * Protection from every known threat comes first; then a firing position, short exposed travel, sensible range.
 */
function findCover(a, th, o) {
  const P = th[0], pref = PREF[a.weapon] || 16, c = []; for (const q of coverNear(o.x, o.z, o.rad)) { const dt = Math.hypot(q.x - P.x, q.z - P.z); if (dt < (o.retreat ? 12 : 5)) continue; const da = Math.hypot(q.x - a.pos.x, q.z - a.pos.z); let s = da * .7 + Math.abs(dt - pref) * .35 + rand(0, 3); if (o.goal) s += Math.hypot(q.x - o.goal.x, q.z - o.goal.z) * 1.1; if (o.retreat) s -= dt * .7; if (o.flank != null) { const an = wrap(Math.atan2(q.x - P.x, q.z - P.z) - o.flank) * (smart(a, 'squad') && a.fside || 1); s -= smart(a, 'squad') ? clamp(an, -.4, 1.7) * 8 : Math.min(Math.abs(an), 1.6) * 7; } c.push([s, q]); }
  c.sort((p, q) => p[0] - q[0]); let best = null, bs = 1e9;
  for (let i = 0; i < Math.min(20, c.length); i++) {
    let [s, q] = c[i]; if (s - 30 > bs || taken(a, q.x, q.z)) continue; let open = 0, primary = false; for (let j = 0; j < th.length; j++) if (los(th[j].x, th[j].y, th[j].z, q.x, q.y + .62, q.z)) { open++; s += j ? 13 : 32; if (!j) primary = true; } if (primary) continue;
    const hi = los(P.x, P.y, P.z, q.x, q.y + 1.5, q.z); let mode = 'hide', pk = null; if (hi) mode = 'low'; else if (!o.retreat && s < bs + 12 && (pk = peekFrom(q.x, q.z, P))) mode = 'side'; if (mode === 'hide' && !o.retreat) s += 14; if (mode === 'low') s -= 5; if (pk && pk.side) s -= 4; if (s < bs) { bs = s; best = { x: q.x, z: q.z, y: q.y, mode, pk, open }; }
  } return best;
}
const flow = a => G.level.flow[a.goal ?? 2][a.lane];
/** A point `step` metres along the route to a goal, so groups advance in short bounds. */
function alongRoute(a, g, step, th) { if (g.post != null) { const p = flowPath(G.level.flow[g.post][a.lane], a.pos.x, a.pos.z, Math.round(step)); return p && p[p.length - 1]; } const p = findPath(a.pos.x, a.pos.z, g.x, g.z, danger(a, th)); if (!p) return null; let x = a.pos.x, z = a.pos.z; for (const q of p) { const l = Math.hypot(q.x - x, q.z - z); if (l >= step) return { x: x + (q.x - x) * step / l, z: z + (q.z - z) * step / l }; step -= l; x = q.x; z = q.z; } return { x, z }; }
function mayMove(a) { let n = 0, m = 0; for (const o of G.agents) if (o !== a && o.fac === a.fac && o.alive && !o.human && d2(o.pos, a.pos) < 22 && o.cov) { n++; if (o.tac === 'move') m++; } return m < Math.max(1, Math.ceil(n / 2)); }
function takeCover(a, cov, th) { if (!cov) return false; a.cov = cov; a.peeks = 0; a.bound = 1 + Math.floor(rand(0, 3)); a.micro = null; if (Math.hypot(cov.x - a.pos.x, cov.z - a.pos.z) < .5) { a.tac = 'hide'; a.phT = G.time + rand(.2, .6); return true; } if (!travel(a, cov.x, cov.z, th)) { a.cov = null; return false; } a.tac = 'move'; a.moveT = G.time; return true; }
function leave(a) { a.tac = null; a.cov = null; a.micro = null; }
const covered = (c, t) => !los(t.x, t.y, t.z, c.x, (c.y || 0) + .62, c.z);

/* ---------- combat decision, ~4x per second ---------- */
function fight(a, th, area) {
  const now = G.time, P = th[0]; if (smart(a, 'squad')) squad(a, P);
  if (a.tac === 'move') { if (a.path && now - a.moveT < 9) { if (!a.retreating && now - (a.reT || 0) > 1.5) { a.reT = now; if (a.cov && !covered(a.cov, P)) { const c = findCover(a, th, area); if (c) takeCover(a, c, th); } } return; } a.tac = 'hide'; a.retreating = false; a.phT = now + rand(.2, .7); a.micro = null; }
  // badly hurt: break contact and recover
  if (a.hp < a.maxHp * .35 && now > (a.retT || 0) && !area.nofall) { a.retT = now + 14; const c = findCover(a, th, { x: a.pos.x, z: a.pos.z, rad: 18, retreat: true }); if (c) { a.retreating = true; bark(a, 'I’m hit! Falling back!'); return void takeCover(a, c, th); } }
  const out = a.cov && Math.hypot(a.cov.x - area.x, a.cov.z - area.z) > area.rad + 4;
  let need = !a.cov || out; if (!need && now > (a.chk || 0)) { a.chk = now + .7; need = a.cov.mode !== 'open' ? !covered(a.cov, P) : true; const y = (a.cov.y || 0) + 1.45; if (a.cov.mode === 'side' && a.cov.pk && !los(P.x, P.y, P.z, a.cov.pk.sx ?? a.cov.pk.x, y, a.cov.pk.sz ?? a.cov.pk.z)) a.cov.pk = peekFrom(a.cov.x, a.cov.z, P) || a.cov.pk; if (!need && a.cov.mode === 'low' && !los(P.x, P.y, P.z, a.cov.x, y + .05, a.cov.z) && now - a.lastSeen > 4) a.peeks += 1; }
  if (need && now > (a.findT || 0)) { a.findT = now + .9; const c = findCover(a, th, out ? area : { ...area, x: lerp(a.pos.x, area.x, area.goal ? 0 : .3), z: lerp(a.pos.z, area.z, area.goal ? 0 : .3), rad: Math.min(area.rad, 14), goal: null }) || findCover(a, th, area) || (a.hp < a.maxHp * .6 && findCover(a, th, { x: a.pos.x, z: a.pos.z, rad: 20, retreat: true })); if (c && takeCover(a, c, th)) return; if (!a.cov || out) { a.cov = { x: a.pos.x, z: a.pos.z, y: a.pos.y, mode: 'open' }; a.tac = 'peek'; a.phT = now + 1.5; } return; }
  // bound forward once this position has been worked, while others cover
  if (a.peeks >= a.bound && a.hp > a.maxHp * .45 && a.supp < .6 && now > (a.bndT || 0) && mayMove(a)) {
    a.bndT = now + (smart(a, 'squad') && a.flanker ? rand(.8, 2) : rand(1.5, 3.5)); if (a.cls === 'jump' && smart(a, 'hop') && !a.air) { a.vy = 4.6; a.pos.y += .05; } let ar = area; const fl = a.flanker ? Math.atan2(a.pos.x - P.x, a.pos.z - P.z) : undefined; if (area.goal) { const q = alongRoute(a, area.goal, rand(9, 13), th); if (q) ar = { x: q.x, z: q.z, rad: 8, goal: area.goal }; } else if (P.d > 14) { const q = alongRoute(a, P, Math.min(10, P.d - 10), th); if (q) ar = { x: q.x, z: q.z, rad: 8 }; } const c = findCover(a, th, { ...ar, flank: fl }); if (c && Math.hypot(c.x - a.pos.x, c.z - a.pos.z) > 2) { if (takeCover(a, c, th) && Math.random() < .3) bark(a, a.flanker ? 'Flanking. Cover me!' : 'Moving up. Cover me!'); } else a.peeks = 0;
  }
}
/* hide <-> peek rhythm, every frame */
function rhythm(a) {
  const now = G.time; if (a.tac === 'hide') { const ready = a.reloadT <= 0 && a.supp < .75; a.micro = a.cov && a.cov.mode === 'side' ? a.cov : null; if (now > a.phT && ready && a.cov.mode !== 'hide') { a.tac = 'peek'; a.phT = now + (a.weapon === 'rep' ? rand(2.2, 3.6) : rand(1.3, 2.3)); a.next = Math.min(a.next, .12); a.burst = 0; a.cd = Math.min(a.cd, rand(.15, .35)); if (a.cov.mode === 'side') { a.micro = a.cov.pk; const q = a.cov.pk, h = q && q.side && threats(a, 1)[0], y = (a.cov.y || 0) + 1.45; a.leanOk = !!h && !los(h.x, h.y, h.z, q.x, y, q.z) && los(h.x, h.y, h.z, q.sx, y, q.sz); } } else if (now > a.phT + 2.5 && ready && a.cov.mode === 'hide') { a.peeks = 99; a.phT = now + 2; } }
  else if (a.tac === 'peek' && a.cov?.mode !== 'open') { const hit = now - a.lastHit < .25; if (now > a.phT || hit || a.mag <= 0 || a.supp > .95) { a.tac = 'hide'; a.peeks++; a.phT = now + rand(.7, 1.5) + a.supp + (hit ? .7 : 0); if (a.cov.mode === 'side') a.micro = a.cov; } }
}
/* ---------- senses ---------- */
const sees = (a, t) => { const x = a.pos.x + (a.lx || 0), z = a.pos.z + (a.lz || 0), y = a.pos.y + 1.5; return (t.lean > .3 && los(x, y, z, t.pos.x + t.lx, t.eye(), t.pos.z + t.lz)) || los(x, y, z, t.pos.x, t.pos.y + (t.crouch ? .85 : 1.3), t.pos.z) || (t.tac === 'peek' && los(x, y, z, t.pos.x, t.pos.y + 1.5, t.pos.z)); };
function pickTarget(a) {
  const c = [], rk = a.cls === 'heavy' || a.cls === 'van'; for (const t of G.beast?.user.alive ? [...G.agents, G.beast.user] : G.agents) { if (t.fac === a.fac || !t.alive || G.time < (t.safeT || 0)) continue; const d = d2(a.pos, t.pos); if (d > a.sight * (G.vis || 1)) continue; let s = d - (t === a.target ? 4 : 0) - (t === a.hitBy ? 6 : 0) + (t.tac === 'hide' ? 9 : 0) + (t.on?.titan && !t.beast ? rk ? -15 : 14 : 0); if (smart(a, 'target')) { let f = 0; for (const o of G.agents) if (o !== a && o.fac === a.fac && o.alive && o.target === t && o.vis && ++f > 2) break; s -= Math.min(f, 2) * .8 + (1 - t.hp / t.maxHp) * 4; if ((t.boss || t.hero) && d < 30) s -= 4; if (shielded(a, t)) s += 18; if (blade(t) && d < 12) s -= 14; } c.push([s, t]); }
  c.sort((p, q) => p[0] - q[0]); for (let i = 0; i < Math.min(6, c.length); i++) if (sees(a, c[i][1])) return c[i][1]; return null;
}
function evade(a) {
  // keep away from blades, and from each other while one is about
  if (smart(a, 'blade') && !a.boss && G.time > (a.bladeT || 0)) for (const t of G.agents) { if (!t.alive || t.fac === a.fac || !blade(t)) continue; const d = d2(a.pos, t.pos); if (d > 8.5 || Math.abs(t.pos.y - a.pos.y) > 2) continue; a.bladeT = G.time + .7; let b = null, bs = -1e9; const away = Math.atan2(a.pos.x - t.pos.x, a.pos.z - t.pos.z); for (let i = -3; i <= 3; i++) { const an = away + i * .42, x = a.pos.x + Math.sin(an) * 5, z = a.pos.z + Math.cos(an) * 5; if (!isFree(x, z) || !walkLine(a.pos.x, a.pos.z, x, z)) continue; let s = -Math.abs(i) * .7 + rand(0, 1.5); for (const o of G.agents) if (o !== a && o.alive && o.fac === a.fac && Math.hypot(o.pos.x - x, o.pos.z - z) < 2.5) s -= 2; if (s > bs) { bs = s; b = { x, z }; } } if (b) { leave(a); a.path = [b]; a.pi = 0; a.dest = b; a.runT = G.time + .9; bark(a, 'Blade! Keep your distance!'); spot(a.fac, t); a.target = t; a.vis = sees(a, t); return true; } }
  for (const m of G.machines) if (m.kind === 'skim' && m.user && m.user.fac !== a.fac) { const dx = a.pos.x - m.pos.x, dz = a.pos.z - m.pos.z, d = Math.hypot(dx, dz), v = Math.hypot(m.vel.x, m.vel.z); if (d > 15 || v < 7 || (dx * m.vel.x + dz * m.vel.z) / (d * v) < .9) continue; const sg = Math.sign(dx * m.vel.z - dz * m.vel.x) || 1; for (const s of [sg, -sg]) { const b = { x: a.pos.x + m.vel.z / v * 3.5 * s, z: a.pos.z - m.vel.x / v * 3.5 * s }; if (!isFree(b.x, b.z) || !walkLine(a.pos.x, a.pos.z, b.x, b.z)) continue; leave(a); a.path = [b]; a.pi = 0; a.dest = b; a.evT = G.time + .8; return true; } } for (const n of G.nades) { const p = n.m.position, d = Math.hypot(p.x - a.pos.x, p.z - a.pos.z); if (d < 6.5 && n.t < 2 && n.src.fac !== a.fac) { let b = null, bs = -1e9; for (let i = 0; i < 14; i++) { const an = i / 14 * 6.28, x = a.pos.x + Math.sin(an) * 7, z = a.pos.z + Math.cos(an) * 7; if (!isFree(x, z) || !walkLine(a.pos.x, a.pos.z, x, z)) continue; const s = Math.hypot(x - p.x, z - p.z) + (los(p.x, p.y + .4, p.z, x, floorAt(x, z) + 1, z) ? 0 : 5); if (s > bs) { bs = s; b = { x, z }; } } if (b) { leave(a); a.path = [b]; a.pi = 0; a.dest = b; a.evT = G.time + 1.6; bark(a, 'Grenade! Move!'); return true; } } } return false; }

function thinkAgent(a, dt) {
  const now = G.time; if (now < (a.evT || 0)) return; const t = pickTarget(a); if (t) { spot(a.fac, t); a.lastSeen = now; if (!a.vis) bark(a, t.beast ? 'What IS that thing?!' : t.on?.kind === 'walk' ? 'Walker! Hit the legs!' : t.on?.kind === 'tank' ? 'Enemy tank!' : t.on?.kind === 'skim' ? 'Enemy skimmer!' : 'Contact!'); } a.vis = !!t; a.target = t;
  const th = threats(a);
  if (a.on?.kind === 'skim') return;
  if (a.on) { const m = a.on; if (th.length) a.manT = now; if (now - (a.manT || 0) > 7 || (th[0] && th[0].d < 6) || a.hp < a.maxHp * .35) { dismount(a); a.noGun = now + 20; } return; }
  if (evade(a)) return;
  const p = POSTS[a.goal ?? 2], pd = Math.hypot(p.x - a.pos.x, p.z - a.pos.z), inZ = pd < p.r - 1.5;
  // engineers look after whoever is hurt nearby
  if (a.cls === 'eng' && now > (a.packT || 0)) { for (const o of G.agents) if (o.alive && o.fac === a.fac && o.hp < o.maxHp * .65 && d2(o.pos, a.pos) < 5) { a.packT = now + 18; G.supply(a); bark(a, 'Supplies here!'); break; } }
  {
    // engineers go to the wounded; the wounded go to supplies
    if (smart(a, 'eng') && a.cls === 'eng' && !a.path && now > (a.packT || 0) && !(th[0]?.d < 15)) for (const o of G.agents) if (o !== a && o.alive && o.fac === a.fac && o.hp < o.maxHp * .6 && d2(o.pos, a.pos) < 18) { leave(a); if (travel(a, o.pos.x, o.pos.z, th)) { a.runT = now + 2; bark(a, 'Hold on, I’m coming!'); return; } }
    if (now < (a.runT || 0) && a.path) return;
    if (smart(a, 'eng') && a.hp < a.maxHp * .5 && now > (a.supT || 0)) { a.supT = now + 3; for (const d of G.drops) if (d.type === 'supply' && d.fac === a.fac && d2(a.pos, d.m.position) < 20 && d2(a.pos, d.m.position) > 3) { leave(a); if (travel(a, d.m.position.x, d.m.position.z, th)) { a.runT = now + 4; return; } } }
    if (smart(a, 'hear') && a.hitBy?.alive && now - a.lastHit < .6 && a.hitBy.fac !== a.fac) { const k = known[a.fac].get(a.hitBy); if (!k || now - k.t > 1) known[a.fac].set(a.hitBy, { x: a.hitBy.pos.x + rand(-2, 2), y: a.hitBy.pos.y, z: a.hitBy.pos.z + rand(-2, 2), t: now - 1 }); }
    // caught in the open: never stand still
    if (smart(a, 'strafe') && a.tac === 'peek' && a.cov?.mode === 'open' && now > (a.strT || 0) && t) { a.strT = now + rand(.5, 1.1); a.sdir = Math.random() < .7 ? -(a.sdir || 1) : a.sdir || 1; const dx = t.pos.x - a.pos.x, dz = t.pos.z - a.pos.z, l = Math.hypot(dx, dz) || 1, q = rand(1.4, 2.6); for (const s of [a.sdir, -a.sdir]) { const m = { x: a.pos.x - dz / l * q * s, z: a.pos.z + dx / l * q * s }; if (isFree(m.x, m.z) && walkLine(a.pos.x, a.pos.z, m.x, m.z)) { a.micro = m; a.sdir = s; break; } } }
    // wait for friends before walking into a held post
    const bp = G.battle?.posts[a.goal ?? 2], foes = bp ? a.fac === 'r' ? bp.no : bp.nr : 0; if (G.grp && bp && bp.own !== a.fac && foes > 1 && pd > 22 && pd < 55 && !th.length && !a.gunner && !a.boss) { let n = 0; for (const o of G.agents) if (o !== a && o.alive && o.fac === a.fac && d2(o.pos, a.pos) < 20) n++; if (n < Math.min(3, foes) && now > (a.grpEnd || 0) + 25) { if (!(a.grpT > now - 12)) { a.grpT = now; a.path = null; const c = coverNear(a.pos.x, a.pos.z, 8).filter(q => !taken(a, q.x, q.z))[0]; if (c) a.go(c.x, c.z); bark(a, 'Wait for the others'); } if (now - a.grpT < 6) return; a.grpEnd = now; } }
  }
  // take a free gun when there is something to shoot
  if (th.length && th[0].d > 16 && !a.boss && !a.gunner && now > (a.noGun || 0) && a.cls !== 'sniper') for (const m of G.machines) if (m.kind === 'turret' && !m.user && m.back <= 0 && !(m.want?.alive && m.want.gunner === m) && Math.hypot(m.x - a.pos.x, m.z - a.pos.z) < 13 && Math.abs(wrap(Math.atan2(th[0].x - m.x, th[0].z - m.z) - m.home)) < 1.9) { m.want = a; a.gunner = m; a.gunT = now; leave(a); const s = seat(m); travel(a, s.x, s.z, th); break; }
  if (wantsRide(a, th, pd)) return;
  if (a.gunner) { const m = a.gunner, s = seat(m); if (m.user || m.back > 0 || now - a.gunT > 8) { a.gunner = null; a.noGun = now + 15; } else if (Math.hypot(s.x - a.pos.x, s.z - a.pos.z) < 1.6) { a.gunner = null; if (mount(a, m)) { a.manT = now; a.weaponWas = a.weapon; } return; } else { if (!a.path) travel(a, s.x, s.z, th); return; } }
  // progress check: a stalled attack rushes
  const fd = flowDist(flow(a), a.pos.x, a.pos.z); if (a.pgGoal !== a.goal || fd < (a.pg ?? 1e9) - 5 || inZ) { a.pg = fd; a.pgGoal = a.goal; a.pgT = now; } if (now - a.pgT > (a.bold ? 10 : 16)) { a.pgT = now; a.rushT = now + rand(5, 8); leave(a); a.path = null; }
  const rush = now < (a.rushT || 0), near = th.length ? th[0].d : 999, hot = now - a.lastHit < 2 || a.supp > .4;
  const contact = th.length && (rush ? near < 7 : near < (a.bold ? 17 : 28) || hot || (inZ && near < 45) || (a.cls === 'sniper' && t && pd < 90));
  if (contact) {
    fight(a, th, inZ ? { x: p.x, z: p.z, rad: p.r, nofall: true } : { x: a.pos.x, z: a.pos.z, rad: 14, goal: { x: p.x, z: p.z, post: a.goal ?? 2 } });
    if (a.tac && a.tac !== 'move' && (a.nadeT -= dt) < 0) { const k = th[0]; if (k.d > 9 && k.d < 24 && a.supp < .7) { a.nadeT = (smart(a, 'nade') ? rand(13, 24) : rand(20, 36)) * (a.fac === 'o' ? lv('nade') : 1); lob(a, k, k.d); } else a.nadeT = 2; } return;
  }
  if (a.tac && now - a.lastSeen < 2 && !rush) return; if (a.tac) { leave(a); a.path = null; }
  if (inZ) { if (!a.path && now > a.nextMove) { a.nextMove = now + rand(4, 8); const c = coverNear(p.x, p.z, p.r - 1.8).filter(q => !taken(a, q.x, q.z)); const q = c.length ? c[Math.floor(Math.random() * c.length)] : null; if (q) travel(a, q.x, q.z, th); else a.go(p.x + rand(-4, 4), p.z + rand(-4, 4)); } return; }
  if (!a.path) { const q = flowPath(flow(a), a.pos.x, a.pos.z, 16); a.path = q; a.pi = 0; a.dest = q ? q[q.length - 1] : null; if (!q) a.go(p.x, p.z); }
}
function lob(a, p, d) { const tt = clamp(d / 13, .8, 1.6), dx = (p.x + rand(-1.5, 1.5) - a.pos.x) / tt, dz = (p.z + rand(-1.5, 1.5) - a.pos.z) / tt; throwNade(a, dx, .5 * 11 * tt - 1.5 / tt, dz); if (a.fac === 'o' && G.player && d2(G.player.pos, p) < 8) hud.toast('GRENADE!'); }
/* rockets: heavies shoulder the launcher for skimmers and bunched-up enemies */
function rockets(a, dt) {
  if (a.cls !== 'heavy' && !(a.cls === 'van' && smart(a))) return false; if (a.rk > 0) { a.rk -= dt; const t = a.rkAt; if (a.rk < .5 && !a.rkDone) { a.rkDone = 1; if (t && t.alive && a.vis) { const d = d2(a.pos, t.pos), lead = d / WEP.launcher.v, tv = t.on?.kind === 'skim' ? t.on.vel : t.vel; a.ch.muzzle(a2); a1.set(t.pos.x + tv.x * lead - a.pos.x, t.pos.y + (t.on?.titan ? t.on.ay : .35) - a.pos.y - 1.5, t.pos.z + tv.z * lead - a.pos.z).normalize(); a1.x += gauss() * .03; a1.y += gauss() * .012; a1.z += gauss() * .03; a1.normalize(); const o = V(a.pos.x, a.pos.y + 1.55, a.pos.z); fireBolt(a, o, a1.clone(), WEP.launcher, a2, .9); fx.muzzle(a2, a1.x, a1.y, a1.z, G.side[a.fac], 2); sfx.shot('launcher', a.pos); a.ch.kick = 2; } } if (a.rk <= 0) a.ch.setWeapon(a.weapon); return true; }
  const t = a.target; if (!a.vis || !t || !t.alive || a.reloadT > 0 || a.tac === 'move' || G.time < a.rkT) return false; const d = d2(a.pos, t.pos); if (d < 12 || d > 65) return false; let n = t.on || (smart(a) && t.maxHp > 300) ? 3 : 0; if (shielded(a, t)) return false; for (const o of G.agents) if (o.alive && o.fac !== a.fac && d2(o.pos, t.pos) < 6) n++; if (n < 2) return false;
  a.rkT = G.time + (t.on?.titan ? rand(6, 10) : rand(16, 28)); a.rk = 1.5; a.rkAt = t; a.rkDone = 0; a.ch.setWeapon('launcher'); a.phT = Math.max(a.phT, G.time + 1.6); return true;
}
/* ---------- per-frame ---------- */
export function updateAgent(a, dt) {
  const c = a.ch; if (a.gone) return;
  if (!a.alive) { a.lean = a.lx = a.lz = 0; const t = G.time - a.deadT; if (t > 10.5) return a.remove(); c.pose({ vx: 0, vz: 0, dead: true }, dt); a.pos.y = lerp(a.pos.y, groundAt(a.pos.x, a.pos.y, a.pos.z), .1); c.root.position.copy(a.pos); if (t > 8) c.root.position.y -= (t - 8) * .25; c.root.rotation.set(0, a.yaw, 0); return; }
  a.supp = Math.max(0, a.supp - dt * .45); if (G.time - a.lastHit > 8) a.hp = Math.min(a.maxHp, a.hp + dt * 5);
  if (G.duel?.a === a || G.fin?.a === a) return; if (a.stunT > G.time && !a.on && G.duel?.a !== a && G.fin?.a !== a) return stunned(a, dt, physMove); if (a.boss) { if (a.boss.mys) return mystic(a, dt); commander(a); }
  if (a.on?.titan) return crewAI(a);
  a.next -= dt; if (a.next <= 0) { const st = rand(.2, .3); a.next = st; thinkAgent(a, st); }
  if (a.on) return a.on.kind === 'turret' ? gunner(a, dt) : pilot(a, dt);
  if (a.cov && a.tac !== 'move') rhythm(a);
  let wx = 0, wz = 0; const def = WEP[a.weapon], rk = rockets(a, dt), eng = a.vis && a.target && a.target.alive, moving = a.tac === 'move' || G.time < (a.evT || 0) || G.time < (a.rushT || 0) || !!a.gunner;
  if (a.path) {
    const w = a.path[a.pi], dx = w.x - a.pos.x, dz = w.z - a.pos.z, d = Math.hypot(dx, dz); if (d < (a.pi === a.path.length - 1 ? .3 : .6)) { if (++a.pi >= a.path.length) { a.path = null; if (!a.tac) a.next = 0; } } else { const sp = (moving || G.time < (a.runT || 0) ? 5.2 : eng ? 3 : 4.5) * CLS[a.cls].sp * (rk ? .4 : 1); wx = dx / d * sp; wz = dz / d * sp; }
    if (a.path && a.speed < .35) { a.stuck += dt; if (a.stuck > 1) { a.stuck = 0; const q = a.dest; a.path = null; if (q) { a.pos.x += rand(-.2, .2); a.pos.z += rand(-.2, .2); a.go(q.x, q.z); } } } else a.stuck = 0;
  } else if (a.micro) { const dx = a.micro.x - a.pos.x, dz = a.micro.z - a.pos.z, d = Math.hypot(dx, dz); if (d > .12) { const sp = Math.min(3.2, d * 7); wx = dx / d * sp; wz = dz / d * sp; } }
  physMove(a, wx, wz, dt, 10);
  const pk = a.cov && a.cov.mode === 'side' && a.tac !== 'move' && !a.path ? a.cov.pk : null, out = pk && pk.side && a.leanOk && a.tac === 'peek' && Math.hypot(pk.x - a.pos.x, pk.z - a.pos.z) < .3;
  if (!(a.lean > .1)) c.side = pk && pk.side || 1; a.lean = damp(a.lean || 0, out && c.side === pk.side ? 1 : 0, out ? 7 : 11, dt); if (a.lean < .01) a.lean = 0; a.lx = -Math.cos(a.yaw) * c.side * LEAN * a.lean; a.lz = Math.sin(a.yaw) * c.side * LEAN * a.lean;
  const k = eng ? { x: a.target.pos.x + (a.target.lx || 0), z: a.target.pos.z + (a.target.lz || 0) } : a.tac && a.tac !== 'move' ? threats(a, 1)[0] : null; let aim = false, crouch = false;
  if (a.reloadT > 0) { a.reloadT -= dt; if (a.reloadT <= 0) a.mag = def.mag; } else if (a.mag <= 0 || (!eng && a.mag < def.mag * .5)) a.reloadT = def.rl;
  if (a.tac === 'hide') crouch = 2; else if (a.tac === 'peek' && a.cov?.mode === 'open') crouch = 1; else if (!a.path && !a.tac && POSTS[a.goal ?? 2] && a.home > 40) crouch = 1; a.crouch = crouch;
  if (k && (!moving || eng)) {
    const dx = k.x - a.pos.x, dz = k.z - a.pos.z, d = Math.hypot(dx, dz), runPast = moving && (!def.auto || d > 30); if (!runPast) a.yaw = dampAng(a.yaw, Math.atan2(dx, dz), 9, dt); else a.yaw = dampAng(a.yaw, Math.atan2(a.vel.x, a.vel.z), 9, dt); aim = (!!eng || a.lean > .2) && !runPast && a.tac !== 'hide';
    if (eng) { const tt = a.target, ty = tt.pos.y + (tt.on?.titan ? tt.on.ay : tt.on?.kind === 'skim' ? .9 : tt.crouch ? tt.crouch === 2 ? .62 : .8 : 1.2); a.pitch = Math.atan2(ty - a.eye(), d); a.cd -= dt; const face = Math.abs(wrap(Math.atan2(dx, dz) - a.yaw)) < .16, up = c.cr < .55 || crouch === 1;
      if (aim && !rk && face && up && !(smart(a) && d > 4 && shielded(a, tt)) && a.cd <= 0 && a.reloadT <= 0 && a.mag > 0 && d < def.range && !(moving && d > 26)) { if (a.burst <= 0) a.burst = def.auto ? Math.floor(rand(3, a.weapon === 'rep' ? 12 : 7)) : 1; a.burst--; a.mag--; aiShoot(a, def, ty, moving, d); a.cd = a.burst > 0 ? def.rate : (def.auto ? 0 : def.rate) + (def.auto ? (a.tac === 'peek' ? rand(.3, .7) : rand(.6, 1.3)) : rand(.4, 1.1)) * (a.fac === 'o' ? lv('pace') : 1); } } else {
      a.pitch *= .95; a.cd -= dt; // pinning fire: keep their heads down where they were last seen
      if (smart(a, 'supp') && a.tac === 'peek' && def.auto && !rk && k.t && a.mag > def.mag * .3 && a.reloadT <= 0 && a.cd <= 0 && k.d < 45 && k.d > 8 && Math.floor(a.phT * 7) % 10 < 6 && Math.abs(wrap(Math.atan2(dx, dz) - a.yaw)) < .2) { aim = true; if (a.burst <= 0) a.burst = Math.floor(rand(3, 6)); a.burst--; a.mag--; const keep = a.target; a.target = { pos: { x: k.x, z: k.z }, vel: { x: 0, z: 0 }, speed: 0, human: k.t.human }; aiShoot(a, def, k.y - .35, false, k.d); a.target = keep; a.cd = a.burst > 0 ? def.rate : rand(.5, 1); } else if (smart(a, 'supp') && a.tac === 'peek') aim = true;
    }
  } else {
    a.burst = 0; a.pitch *= .95; if (a.speed > .4) a.yaw = dampAng(a.yaw, Math.atan2(a.vel.x, a.vel.z), 9, dt); else if (a.hitBy && G.time - a.lastHit < 3) a.yaw = dampAng(a.yaw, Math.atan2(a.hitBy.pos.x - a.pos.x, a.hitBy.pos.z - a.pos.z), 4, dt); else { const p = POSTS[a.goal ?? 2]; a.yaw = dampAng(a.yaw, Math.atan2(a.pos.x - p.x, a.pos.z - p.z) + Math.sin(G.time * .4 + a.home) * .9, 2, dt); }
  }
  const cs = Math.cos(a.yaw), sn = Math.sin(a.yaw); c.pose({ vx: a.vel.x * cs - a.vel.z * sn, vz: a.vel.x * sn + a.vel.z * cs, crouch, aim, pitch: a.pitch, reload: a.reloadT > 0 ? 1 - a.reloadT / def.rl : 0, lean: a.lean * c.side, sprint: !aim && a.speed > 3.5 }, dt); c.root.position.copy(a.pos); c.root.rotation.set(0, a.yaw, 0);
}
/* riding a skimmer: take one for a long trip, strafe and run people down on the way, get off to capture */
function wantsRide(a, th, pd) {
  if (a.boss || a.gunner || pd < 50 || a.cls === 'sniper' || a.tac || G.time < (a.noRide || 0) || (th.length && th[0].d < 22)) return false;
  for (const m of G.machines) { if (m.kind !== 'skim' || m.user || m.back > 0 || m.hp < m.max * .4 || (m.want?.alive && m.want.gunner === m) || d2(m.pos, a.pos) > 24) continue; if (a.fac === 'r') { const P = G.player; if (P?.alive && d2(P.pos, m.pos) < 35 && G.machines.filter(q => q.kind === 'skim' && !q.user && q.back <= 0 && d2(q.pos, m.pos) < 30).length < 2) continue; /* leave the last one for the player */ } m.want = a; a.gunner = m; a.gunT = G.time; travel(a, m.pos.x, m.pos.z, th); return true; } return false;
}
const roomy = (ax, az, bx, bz) => { const l = Math.hypot(bx - ax, bz - az) || 1, x = -(bz - az) / l * 1.1, z = (bx - ax) / l * 1.1; return walkLine(ax + x, az + z, bx + x, bz + z) && walkLine(ax - x, az - z, bx - x, bz - z); };
function pilot(a, dt) {
  const m = a.on, now = G.time, g = a.goal ?? 2, p = G.battle.posts[g], sp = Math.hypot(m.vel.x, m.vel.z), pd = Math.hypot(p.x - m.pos.x, p.z - m.pos.z), t = a.vis && a.target?.alive ? a.target : null; if (a.rideM !== m) { a.rideM = m; a.rideT = now; a.vst = a.vs = 0; a.revT = 0; a.vp = null; a.vpT = 0; }
  if (now > a.vpT) { a.vpT = now + .22; a.vp = flowPath(G.level.vflow[g], m.pos.x, m.pos.z, 14); a.ram = t && !t.on && d2(t.pos, m.pos) < 30 && Math.abs(t.pos.y - m.pos.y) < .8 && roomy(m.pos.x, m.pos.z, t.pos.x, t.pos.z); }
  let q = null; if (a.ram && t) q = { x: t.pos.x + t.vel.x * .3, z: t.pos.z + t.vel.z * .3 }; else if (a.vp) q = a.vp.find(w => Math.hypot(w.x - m.pos.x, w.z - m.pos.z) > 3.5) || a.vp[a.vp.length - 1];
  const stop = p.own !== a.fac && pd < 13 && !(a.ram && t && now - a.rideT < 30); let f = 0, yaw = m.yaw, boost = false; if (q && !stop) { yaw = Math.atan2(q.x - m.pos.x, q.z - m.pos.z); const e = Math.abs(wrap(yaw - m.yaw)); f = e < .45 ? 1 : e < 1.1 ? (sp > 7 ? -.2 : .45) : sp > 3 ? -.6 : .12; boost = e < .2 && pd > 45; if (pd < 24 && !a.ram) f = Math.min(f, sp > 9 ? -.3 : .5); }
  if (now < a.revT) { f = -1; yaw = m.yaw + .5 * (a.lane - 1 || 1); } else if (f > .1 && sp < 1.2) { if ((a.vs += dt) > 1.2) { a.vs = 0; a.vst++; a.revT = now + .9; } } else a.vs = 0;
  if (stop && sp > 4) f = -1; drive(m, { f, s: 0, boost, yaw }, dt);
  a.cd -= dt; if (t && !m.hot) { const d = d2(t.pos, m.pos), an = Math.abs(wrap(Math.atan2(t.pos.x - m.pos.x, t.pos.z - m.pos.z) - m.yaw)); if (d < 75 && d > 4 && an < .4) { if ((a.burst -= dt) < -rand(.4, 1)) a.burst = rand(.6, 1.5); const k = d / WEP.skim.v, v = t.on?.kind === 'skim' ? t.on.vel : t.vel; if (a.burst > 0) mountFire(m, a, t.pos.x + v.x * k, t.pos.y + (t.crouch ? .7 : 1.05), t.pos.z + v.z * k, t.human ? lv('skim') : .028); } }
  if (p.own === a.fac && pd < 20) a.goalT = 0; // nothing to do here: ask for somewhere else
  ridePose(a, m, dt); if ((stop && sp < 6) || m.hp < m.max * .3 || a.vst > 2 || now - a.rideT > 80 || (!q && sp < 1 && now - a.rideT > 3)) { a.noRide = now + (a.vst > 2 ? 40 : 20); dismount(a); a.path = null; a.ch.root.rotation.set(0, a.yaw, 0); if (a.fac === 'r') bark(a, 'Dismounting!'); }
}
/* manning a turret */
function gunner(a, dt) {
  const m = a.on, s = seat(m); a.pos.x = s.x; a.pos.z = s.z; a.pos.y = groundAt(s.x, m.y + .4, s.z); a.vel.set(0, 0, 0); a.speed = 0; a.crouch = false; a.cd -= dt; const t = a.vis && a.target?.alive ? a.target : null;
  if (t) { const lead = d2(a.pos, t.pos) / WEP.turret.v, tv = t.on?.kind === 'skim' ? t.on.vel : t.vel, x = t.pos.x + tv.x * lead * .8, z = t.pos.z + tv.z * lead * .8, y = t.pos.y + (t.crouch ? .8 : 1.1), want = Math.atan2(x - m.x, z - m.z), d = Math.hypot(x - m.x, z - m.z); m.yaw += clamp(wrap(want - m.yaw) * 5, -1.8, 1.8) * dt; m.pitch = damp(m.pitch, Math.atan2(y - m.y - 1.2, d), 6, dt); if (a.cd <= 0) { if ((a.burst -= dt) < -rand(.5, 1.3)) a.burst = rand(.7, 1.8); if (a.burst > 0 && Math.abs(wrap(want - m.yaw)) < .1) mountFire(m, a, x, y, z, a.fac === 'o' ? lv('gun') : .021); } }
  a.yaw = m.yaw; a.ch.pose({ vx: 0, vz: 0, aim: true, pitch: m.pitch * .3 }, dt); a.ch.root.position.copy(a.pos); a.ch.root.rotation.set(0, a.yaw, 0);
}
let WEAK;
function aiShoot(a, def, ty, moving, d) {
  if (def === WEP.forge) def = WEAK ||= { ...WEP.forge, blast: [3.5, 75] };
  a.lastFireT = G.time; const t = a.target, fl = t.human ? lv('aim') : a.fac === 'o' ? lv('ally') : .036, sp = (fl * (t.speed > 2.5 ? 1.6 : 1) * (a.cls === 'sniper' ? .42 : 1) * a.acc + (moving ? .035 : a.speed > 1 ? .015 : 0)) * (1 + a.supp * .8), ax = a.pos.x + (a.lx || 0), az = a.pos.z + (a.lz || 0), lead = d / def.v * (smart(a, 'lead') ? .95 : .75), tv = t.on?.kind === 'skim' ? t.on.vel : t.vel, dx = t.pos.x + (t.lx || 0) + tv.x * lead - ax, dz = t.pos.z + (t.lz || 0) + tv.z * lead - az, y0 = a.eye(), m = a.ch.muzzle(V());
  for (let i = 0; i < (def.pel || 1); i++) { const q = def.pel ? def.spread * .7 + sp * .4 : sp; a1.set(dx, ty - y0, dz).normalize(); a1.x += gauss() * q; a1.y += gauss() * q * .7; a1.z += gauss() * q; a1.normalize(); a2.set(ax + a1.x * .4, y0, az + a1.z * .4); fireBolt(a, a2, a1.clone(), def, m, a.cls === 'sniper' ? .6 : .8); }
  fx.muzzle(m, a1.x, a1.y, a1.z, G.side[a.fac], 1); a.ch.kick = 1; sfx.shot(a.weapon, a.pos);
}
