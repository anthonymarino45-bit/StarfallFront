// The enemy's special characters: their powers, and how the blade fighters hunt.
import { G, V, rand, dampAng, los, walkLine } from './core.js';
import { WEP, physMove, hurt } from './agents.js';
import { MOVES } from './blades.js';
import { storm, throwBlade } from './powers.js';
import { fx } from './fx.js';
import { sfx } from './audio.js';
const near = a => G.player && Math.hypot(G.player.pos.x - a.pos.x, G.player.pos.z - a.pos.z) < 35, tint = a => G.side[a.fac] === 'c' ? 0x58d8ff : 0xff6a20;
/** Commanders: a burst around them when enemies crowd in. */
export function commander(a) {
  if (G.time < (a.powT || 0)) return; let n = 0; for (const t of G.agents) if (t.alive && t.fac !== a.fac && Math.hypot(t.pos.x - a.pos.x, t.pos.z - a.pos.z) < 7 && Math.abs(t.pos.y - a.pos.y) < 2) n++; if (!n) { a.powT = G.time + .4; return; } a.powT = G.time + rand(9, 13);
  const { x, y, z } = a.pos; fx.ring(x, y, z, tint(a), .8); if (a.cls[4] === 'd') fx.explode(x, y + .4, z, 1.2); else for (let i = 0; i < 12; i++) fx.flash(x + Math.sin(i * .524) * 4, y + .9, z + Math.cos(i * .524) * 4, 2.4, 'c'); sfx.boom(a.pos, .8); if (near(a)) fx.shake = Math.max(fx.shake, .4); for (const t of [...G.agents]) { const d = Math.hypot(t.pos.x - x, t.pos.y - y, t.pos.z - z); if (t.alive && t.fac !== a.fac && d < 8) shove(a, t, 5, 90); }
}
function shove(a, t, f, dmg) { if (!t.on) { const dx = t.pos.x - a.pos.x, dz = t.pos.z - a.pos.z, d = Math.hypot(dx, dz) || 1; t.vel.x = dx / d * f; t.vel.z = dz / d * f; t.vy = 4; t.pos.y += .05; t.pushT = G.time + .6; t.path = null; } hurt(t, dmg, a, false); }
/** Blade fighters run straight at whoever is nearest, turning shots aside in spells. */
export function mystic(a, dt) {
  if (G.duel?.a === a || G.fin?.a === a) return; const now = G.time, c = a.ch, w = WEP[a.weapon]; a.skip ||= new Map(); a.cd -= dt; a.lean = a.lx = a.lz = 0; a.crouch = false;
  if ((a.bT = (a.bT || 0) - dt) <= 0) {
    a.bT = .4; let b = null, bs = 1e9; for (const t of G.agents) { if (!t.alive || t.fac === a.fac || G.armored(t.on) || now < (a.skip.get(t) || 0)) continue; const s = Math.hypot(t.pos.x - a.pos.x, t.pos.z - a.pos.z) + Math.abs(t.pos.y - a.pos.y) * 4 - (t === a.target ? 4 : 0) - (t.isPlayer && t.hero?.mys ? 22 : 0); if (s < bs) { bs = s; b = t; } } a.target = b;
    if (b) { const d = Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z); a.direct = d < 16 && Math.abs(b.pos.y - a.pos.y) < .6 && walkLine(a.pos.x, a.pos.z, b.pos.x, b.pos.z); if (a.direct) a.path = null; else if (!a.path || now > (a.rpT || 0)) { a.rpT = now + (d > 40 ? 3 : 1.2); if (!a.go(b.pos.x, b.pos.z)) a.skip.set(b, now + 5); } }
  }
  const t = a.target?.alive ? a.target : null; let wx = 0, wz = 0, dx = 0, dz = 0, d = 99, see = false; if (t) { dx = t.pos.x - a.pos.x; dz = t.pos.z - a.pos.z; d = Math.hypot(dx, dz) || .01; see = d < 30 && los(a.pos.x, a.pos.y + 1.4, a.pos.z, t.pos.x, t.pos.y + 1.2, t.pos.z); }
  a.guard = see && d > 3.5 && (now + a.home) % 3.4 < 1.9 && !(c.swing > .6); const sp = a.guard ? 3.8 : 5.7;
  if (t && a.direct) { if (d > 1.7) { wx = dx / d * sp; wz = dz / d * sp; } } else if (a.path) { const q = a.path[a.pi], x = q.x - a.pos.x, z = q.z - a.pos.z, l = Math.hypot(x, z); if (l < .6) { if (++a.pi >= a.path.length) a.path = null; } else { wx = x / l * sp; wz = z / l * sp; } if (a.path && a.speed < .35) { if ((a.stuck += dt) > 1) { a.stuck = 0; a.path = null; a.pos.x += rand(-.2, .2); a.pos.z += rand(-.2, .2); } } else a.stuck = 0; }
  physMove(a, wx, wz, dt, 10); if (see && d < 18) a.yaw = dampAng(a.yaw, Math.atan2(dx, dz), 10, dt); else if (a.speed > .4) a.yaw = dampAng(a.yaw, Math.atan2(a.vel.x, a.vel.z), 9, dt);
  const level = t && Math.abs(t.pos.y - a.pos.y) < 2;
  if (see && level && d > 4 && d < 13 && now > (a.stT || 8) && !a.thr) { a.stT = now + rand(11, 16); a.guard = false; storm(a, 1); }
  else if (see && level && d > 8 && d < 16 && now > (a.thT || 5) && !a.storm) { a.thT = now + rand(8, 13); a.yaw = Math.atan2(dx, dz); throwBlade(a, Math.min(16, d + 3)); }
  if (see && level && d < 2.9 && a.cd <= 0 && !a.thr) { const k = a.combo = ((a.combo ?? -1) + 1) % 3; a.cd = k === 2 ? 1.5 : .8; a.hm = MOVES[k]; a.hitT = now + a.hm.dur * a.hm.hit; c.attack(k); if (near(a)) sfx.swing(); }
  else if (see && a.direct && d > 4.2 && d < 7.5 && a.cd <= 0 && now > (a.leapT || 0) && !a.air) { a.leapT = now + rand(5, 8); a.cd = 1.5; a.hm = MOVES[3]; a.hitT = now + a.hm.dur * a.hm.hit; c.attack(3); a.vy = 5; a.pos.y += .05; a.vel.x = dx / d * (d - 1.4) / .7; a.vel.z = dz / d * (d - 1.4) / .7; a.pushT = now + .7; if (near(a)) sfx.swing(); }
  if (a.hitT && now > a.hitT) { a.hitT = 0; if (a.hm === MOVES[3]) { fx.ring(a.pos.x, a.pos.y, a.pos.z, tint(a), .5); if (near(a)) { sfx.boom(a.pos, .4); fx.shake = Math.max(fx.shake, .3); } } const sx = Math.sin(a.yaw), cz = Math.cos(a.yaw); for (const q of [...G.agents]) { const x = q.pos.x - a.pos.x, z = q.pos.z - a.pos.z, l = Math.hypot(x, z); if (!q.alive || q.fac === a.fac || l > 3.2 || Math.abs(q.pos.y - a.pos.y) > 2 || (l > .8 && (x * sx + z * cz) / l < a.hm.arc + .1) || !los(a.pos.x, a.pos.y + 1.3, a.pos.z, q.pos.x, q.pos.y + 1.1, q.pos.z)) continue; fx.hit(q.pos.x, q.pos.y + 1.2, q.pos.z, G.side[a.fac]); G.bladeHit(a, q, 110 * Math.min(1.5, a.hm.dmg)); } }
  if (see && d > 3 && d < 11 && now > (a.powT || 0) && !a.storm) { a.powT = now + rand(8, 12); c.throwT = .6; if (near(a)) sfx.wave(); for (let l = 1.5; l < 11; l += 2) fx.flash(a.pos.x + dx / d * l, a.pos.y + 1.1, a.pos.z + dz / d * l, 1 + l * .16, G.side[a.fac]); for (const q of [...G.agents]) { const x = q.pos.x - a.pos.x, z = q.pos.z - a.pos.z, l = Math.hypot(x, z); if (q.alive && q.fac !== a.fac && l < 12 && (x * dx + z * dz) / (l * d || 1) > .7 && los(a.pos.x, a.pos.y + 1.4, a.pos.z, q.pos.x, q.pos.y + 1.2, q.pos.z)) shove(a, q, 9, 55); } }
  const cs = Math.cos(a.yaw), sn = Math.sin(a.yaw), run = !see && a.speed > 3.5; c.pose({ vx: a.vel.x * cs - a.vel.z * sn, vz: a.vel.x * sn + a.vel.z * cs, aim: !run, guard: a.guard && !(c.swing > 0), pitch: 0, sprint: run, air: a.air }, dt); c.root.position.copy(a.pos); c.root.rotation.set(0, a.yaw, 0);
}
