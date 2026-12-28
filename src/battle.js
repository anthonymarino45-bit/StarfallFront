// The battle: command posts, reinforcements, spawning, the two commanders, supply packs and who wins.
import * as THREE from 'three';
import { G, lv, clamp, rand, pick, d2, nearestFree, isFree, floorAt, flowDist, los } from './core.js';
import { POSTS } from './world.js';
import { Agent, CLS, WEP, live, hurt, recast, explode } from './agents.js';
import { resetAI } from './ai.js';
import { startMachines, mount, dismount, seat } from './machines.js';
import { startTitans, clearTitans, titanAct } from './titans.js';
import { clearPowers } from './powers.js';
import { startBeast, clearBeast } from './beasts.js';
import { resetWeather } from './weather.js';
import { fx } from './fx.js';
import { sfx } from './audio.js';
import { hud } from './hud.js';
export const B = { on: false, t: { r: 0, o: 0 }, max: 180, posts: [], size: 18, noPost: { r: 0, o: 0 } };
export const COL = { r: 0x4aa8ff, o: 0xff5230, n: 0xd8d2c0 };
const other = f => f === 'r' ? 'o' : 'r';
const NAMES = 'Vasik,Orrin,Tamsin,Juno,Keddar,Maro,Ilsa,Brandt,Sefa,Corwin,Dace,Halloran,Pell,Rusk,Tovey,Wren,Anson,Bexley,Crane,Dorin,Esk,Farrow,Gault,Hesper,Ives,Jarrow,Kestrin,Lorne,Mund,Noll'.split(',');

/* ---------- command post: a pad, three prongs, a light column, a turning emblem and the capture ring ---------- */
let vis = null;
function buildPosts() {
  const steel = new THREE.MeshStandardMaterial({ color: 0x4a4844, roughness: .5, metalness: .6 }), dark = new THREE.MeshStandardMaterial({ color: 0x242526, roughness: .6, metalness: .5 });
  vis = POSTS.map(p => {
    const g = new THREE.Group(), col = new THREE.Color(), glow = new THREE.MeshBasicMaterial({ color: 0xffffff }), add = o => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, ...o });
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.5, .16, 40), steel); pad.position.y = .08; const pad2 = new THREE.Mesh(new THREE.CylinderGeometry(.75, .85, .14, 32), dark); pad2.position.y = .22; const lit = new THREE.Mesh(new THREE.CylinderGeometry(.6, .6, .03, 32), glow); lit.position.y = .3; const ringL = new THREE.Mesh(new THREE.TorusGeometry(1.1, .03, 6, 48).rotateX(Math.PI / 2), glow); ringL.position.y = .17; g.add(pad, pad2, lit, ringL);
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(.34, 0); sh.quadraticCurveTo(.3, .9, -.12, 1.5); sh.lineTo(-.2, 1.46); sh.quadraticCurveTo(.06, .8, 0, 0); const pg = new THREE.ExtrudeGeometry(sh, { depth: .16, bevelSize: .02, bevelThickness: .02, bevelSegments: 2 }).translate(1.02, .1, -.08); for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(pg, steel); m.rotation.y = i * 2.094 + .5; m.castShadow = true; g.add(m); const t = new THREE.Mesh(new THREE.SphereGeometry(.05, 10, 8), glow); t.position.set(Math.cos(m.rotation.y) * .86, 1.6, -Math.sin(m.rotation.y) * .86); g.add(t); } pad.castShadow = pad.receiveShadow = true;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(.62, .5, 15, 28, 1, true).translate(0, 7.6, 0), new THREE.ShaderMaterial({ uniforms: { c: { value: col }, t: { value: 0 }, near: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 u;varying vec3 n,v;void main(){u=uv;n=normalMatrix*normal;vec4 m=modelViewMatrix*vec4(position,1.);v=-m.xyz;gl_Position=projectionMatrix*m;}', fragmentShader: 'varying vec2 u;varying vec3 n,v;uniform vec3 c;uniform float t,near;void main(){float f=abs(dot(normalize(n),normalize(v)));float a=pow(1.-u.y,2.)*f*.34*(.8+.2*sin(u.y*70.-t*5.));gl_FragColor=vec4(c*1.4,a*near);}' }));
    const em = new THREE.Group(); em.position.y = 2.5; const hm = add({ opacity: .5 }), hw = add({ opacity: .9, wireframe: true }); const og = new THREE.OctahedronGeometry(.46, 0); og.scale(1, 1.35, 1); const oc = new THREE.Mesh(og, hm), ow = new THREE.Mesh(og, hw), tr = new THREE.Mesh(new THREE.TorusGeometry(.78, .018, 6, 60), hm), tr2 = new THREE.Mesh(new THREE.TorusGeometry(.92, .012, 6, 60), hm); tr2.rotation.x = 1.2; em.add(oc, ow, tr, tr2);
    const ring = new THREE.Mesh(new THREE.RingGeometry(p.r - .14, p.r, 96).rotateX(-Math.PI / 2), add({ opacity: .5 })); ring.position.y = .06; const prog = new THREE.Mesh(new THREE.BufferGeometry(), add({ opacity: .8 })); prog.position.y = .07; g.add(beam, em, ring, prog); for (const m of [beam, em, ring, prog, lit, ringL]) m.traverse(o => o.userData.noAO = true);
    g.position.set(p.x, p.y, p.z); G.scene.add(g); return { g, col, mats: [hm, hw, ring.material, prog.material], glow, beam, em, tr, prog, k: -1 };
  });
}
function postVis(dt) {
  const tc = new THREE.Color(); B.posts.forEach((p, i) => {
    const v = vis[i], own = p.own || 'n', hot = p.busy ? .5 + .5 * Math.sin(G.time * 8) : 0; tc.set(COL[own]); if (p.busy) tc.lerp(new THREE.Color(COL[p.lead || 'n']), hot * .7); v.col.lerp(tc, 1 - Math.exp(-5 * dt)); for (const m of v.mats) m.color.copy(v.col); v.glow.color.copy(v.col).multiplyScalar(2); v.beam.material.uniforms.t.value = G.time; const cp = G.camera.position, nr = clamp((Math.hypot(cp.x - p.x, cp.z - p.z) - 2) / 6, 0, 1); v.beam.material.uniforms.near.value = nr * nr; v.mats[0].opacity = .04 + .46 * nr; v.mats[1].opacity = .15 + .75 * nr; v.em.rotation.y += dt * .9; v.tr.rotation.x += dt * .7; v.em.position.y = 2.5 + Math.sin(G.time * 1.4 + i) * .08;
    const k = Math.round(Math.abs(p.cap) * 40); if (k !== v.k) { v.k = k; v.prog.geometry.dispose(); v.prog.geometry = k && k < 40 ? new THREE.RingGeometry(1.7, 1.95, 48, 1, 0, k / 40 * Math.PI * 2).rotateX(-Math.PI / 2) : new THREE.BufferGeometry(); } v.prog.material.color.set(p.cap > 0 ? COL.r : COL.o);
  });
}
/* ---------- start ---------- */
/** Another map is loading: forget the old posts. */
export function resetPosts() { if (vis) for (const v of vis) G.scene.remove(v.g); vis = null; }
/** o: galaxy battle settings {r, o: reinforcements, mods, classes}. */
export function startBattle(side, o = {}) {
  clearBattle(); G.mods = o.mods || null; B.classes = o.classes || null; B.foes = o.foes || null; B.hk = 0; B.hn = 10; B.ek = 0; B.en = lv('boss'); B.boss = null; B.rival = 0; B.bossM = Math.random() < .5; G.side = { r: side, o: side === 'c' ? 'd' : 'c' }; G.time = 0; G.stats = { kills: 0, heads: 0, caps: 0, deaths: 0, pts: 0, run: 0, best: 0, multi: 0, last: -9, shots: 0, hits: 0 }; G.lastBark = 0; resetAI(); if (!vis) buildPosts(); startMachines(); startTitans(); startBeast();
  B.posts = POSTS.map(p => { const own = p.home ? p.home === side ? 'r' : 'o' : null; return { ...p, own, cap: own === 'r' ? 1 : own === 'o' ? -1 : 0, nr: 0, no: 0, busy: false }; }); B.max = Math.max(o.r || 180, o.o || 180); if (o.r) B.max = Math.max(o.r, o.o); B.t = { r: o.r || B.max, o: o.o || B.max }; B.noPost = { r: 0, o: 0 }; B.wait = { r: [], o: [] }; B.push = { r: 2, o: 2 }; B.pushT = { r: 0, o: 0 }; B.on = true; B.cmd = 0; B.warn = {}; B.over = false; G.battle = B; B.lead = null;
  if (o.net) return; for (let i = 0; i < B.size; i++) { if (i || !G.diff) spawnAI('r'); spawnAI('o'); } for (let i = 0; i < lv('more'); i++) spawnAI('o'); command(true);
}
/** Somebody climbs into an idle war machine. */
G.crew = m => { if (G.net.guest || m.back > 0 || m.dead || m.user) return; const f = m.sideOf, a = new Agent({ fac: f, cls: 'rifle', x: m.pos.x, y: m.pos.y, z: m.pos.z, yaw: m.yaw }); a.name = pick(NAMES); mount(a, m); assign(a, count(f)); };
export function clearBattle() { clearTitans(); clearPowers(); clearBeast(); resetWeather(); for (const a of G.agents) { if (a.on) dismount(a); a.remove(); } G.agents.length = 0; for (const n of G.nades || []) G.scene.remove(n.m); G.nades = []; for (const d of G.drops || []) G.scene.remove(d.m); G.drops = []; G.bolts.length = 0; G.player = null; B.on = false; }
export function spawnPoint(p, fac) { // somewhere open near the post, on the friendly side of it, away from enemies
  const hm = POSTS.find(q => q.home === G.side[fac]), an = Math.atan2(hm.x - p.x, hm.z - p.z); let best = null, bs = -1e9; for (let i = 0; i < 22; i++) { const a = p.home ? rand(0, 6.28) : an + rand(-1.5, 1.5), q = rand(4, p.r + 4), x = p.x + Math.sin(a) * q, z = p.z + Math.cos(a) * q; if (!isFree(x, z) || flowDist(G.level.flow[p.i][0], x, z) > 60) continue; let s = rand(0, 2); for (const o of G.agents) if (o.alive) { const d = Math.hypot(o.pos.x - x, o.pos.z - z); if (o.fac !== fac) s -= Math.max(0, 20 - d); else if (d < 1.2) s -= 8; } if (s > bs) { bs = s; best = { x, z }; } } best ||= nearestFree(p.x + 3, p.z + 3); return { ...best, y: floorAt(best.x, best.z) };
}
export const canSpawn = (p, fac = 'r') => p.own === fac && !(p.busy && Math.abs(p.cap) < .45);
const MIX = ['rifle', 'rifle', 'van', 'rifle', 'heavy', 'eng', 'sniper', 'jump', 'rifle', 'heavy', 'eng'];
let mixI = { r: 0, o: 5 };
function spawnAI(fac) {
  const lead = fac === 'o' && B.ek >= B.en && !B.boss;
  const ps = B.posts.filter(p => canSpawn(p, fac)); if (!ps.length) return false; // usually the front-most posts
  const w = ps.map(p => { let d = 1e9; for (const q of B.posts) if (q.own !== fac) d = Math.min(d, Math.hypot(p.x - q.x, p.z - q.z)); return 1 / (30 + d) + (p.busy ? .01 : 0); }); let r = Math.random() * w.reduce((a, b) => a + b, 0), k = 0; while (k < ps.length - 1 && (r -= w[k]) > 0) k++;
  const p = ps[k], s = spawnPoint(p, fac), q0 = MIX[mixI[fac]++ % MIX.length], q = fac === 'o' && !B.foes && q0 === 'rifle' && Math.random() < lv('pro') ? Math.random() < .6 ? 'van' : 'jump' : q0, a = new Agent({ fac, cls: lead ? 'hero' + G.side.o + (B.bossM ? 'm' : '') : (fac === 'r' ? B.classes : B.foes) && !(fac === 'r' ? B.classes : B.foes).includes(q) ? 'rifle' : q, ...s, yaw: Math.atan2(-p.x - s.x * .1, -p.z) || 0 }); a.name = pick(NAMES); a.safeT = G.time + 1.5; if (lead) { B.boss = a; B.bossM = !B.bossM; B.ek = 0; a.boss = CLS[a.cls]; a.name = a.boss.n.split(',')[0]; a.hp = a.maxHp = a.maxHp * .85; hud.banner(a.boss.n, 'An enemy special character has joined the battle', 1); sfx.post(-1); } assign(a, count(fac)); return true;
}
/* ---------- each side's commander ---------- */
const count = fac => { const n = B.posts.map(() => 0); for (const a of G.agents) if (a.alive && a.fac === fac && a.goal != null) n[a.goal]++; return n; };
function assign(a, n) {
  let b = 0, bs = 1e9; B.posts.forEach((p, i) => { const foe = a.fac === 'r' ? p.no : p.nr; let s = Math.min(400, flowDist(G.level.flow[i][a.lane], a.pos.x, a.pos.z)) * .7 + n[i] * 11 + rand(0, 26); if (p.own === a.fac) s += foe || p.busy ? 5 + (n[i] > 4 ? 40 : 0) : n[i] < 1 && !p.home ? 45 : 110; else if (!p.own) s -= 12; else if (i === B.push[a.fac]) s -= 38; else if (p.home && B.posts.some(q => !q.home && q.own !== a.fac)) s += 45; if (!(G.off && G.off.f === a.fac && (!G.off.k || G.off.k === 'goal'))) { const us = a.fac === 'r' ? p.nr : p.no; if (p.own === a.fac && foe > us) s -= 40 * Math.min(1, 60 / (20 + Math.hypot(p.x - a.pos.x, p.z - a.pos.z))) * (n[i] > foe + 2 ? .2 : 1); else if (p.own !== a.fac && foe > 3 && n[i] < foe - 1) s += 14; if (p.own !== a.fac && us > foe && foe >= 0 && n[i] < 6) s -= 8; if (p.own !== a.fac && !foe) s -= 10; } if (s < bs) { bs = s; b = i; } });
  if (a.goal != null) n[a.goal]--; if (b !== a.goal) { a.goal = b; if (!a.tac) a.path = null; } n[b]++; a.goalT = G.time + rand(22, 40);
}
function command(all) { for (const f of ['r', 'o']) {
    if (all || G.time > B.pushT[f]) { // the main effort: one post both worth having and within reach, changed every so often
      B.pushT[f] = G.time + rand(40, 65); let bs = 1e9; B.posts.forEach((p, i) => { if (p.own === f) return; let d = 1e9; for (const q of B.posts) if (q.own === f) d = Math.min(d, Math.hypot(p.x - q.x, p.z - q.z)); const s = d + rand(0, 45) + (p.home ? 40 : 0) - (p.own ? 0 : 20); if (s < bs) { bs = s; B.push[f] = i; } });
    } const n = count(f); for (const a of G.agents) { if (!a.alive || a.fac !== f || a.human || a.on?.kind === 'turret') continue; const p = B.posts[a.goal ?? 0], done = p.own === f && Math.abs(p.cap) > .99 && !(f === 'r' ? p.no : p.nr); if (all || a.goal == null || G.time > a.goalT || (done && n[a.goal] > 1 && Math.random() < .5)) assign(a, n); } } }
/* ---------- the player ---------- */
export function spawnPlayer(cls, post) {
  const p = B.posts[post], s = spawnPoint(p, 'r'); if (G.player) { const o = G.player; o.isPlayer = false; o.wasPlayer = true; if (!o.gone) o.remove(); G.agents.splice(G.agents.indexOf(o), 1); }
  const C = CLS[cls], a = new Agent({ fac: 'r', cls, ...s, yaw: Math.atan2(-s.x, -s.z), isPlayer: true, name: 'You' }); a.slotsW = [...C.w]; a.inv = {}; for (const w of C.w) a.inv[w] = { mag: WEP[w].mag, res: WEP[w].res }; a.nades = C.nades; a.kits = cls === 'eng' ? 0 : 1; a.packT = 0; a.safeT = G.time + 2.5; a.cd = 0; G.player = a; return a;
}
/* ---------- special characters: earned with kills, played until their strength runs out ---------- */
export const heroOf = () => CLS['hero' + G.side.r];
export function becomeHero(m = '') {
  const p = G.player; if (!p?.alive || p.hero || B.over || B.hk < B.hn) return; if (p.on) return hud.toast('Get off first');
  const c = 'hero' + G.side.r + m, C = CLS[c]; p.was = { cls: p.cls, maxHp: p.maxHp, slotsW: p.slotsW, inv: p.inv, nades: p.nades, kits: p.kits }; p.hero = C; p.hp = p.maxHp = C.hp; p.slotsW = [...C.w]; p.weapon = C.w[0]; p.inv = {}; for (const w of C.w) p.inv[w] = { mag: WEP[w].mag, res: WEP[w].res }; p.nades = C.nades; p.packT = G.time + 1; p.reloadT = 0; p.safeT = G.time + 1; recast(p, c); B.hk = 0; if (C.mys) { p.ch.attack(4); p.cd = .5; p.combo = 0; sfx.swing(); p.pw = {}; B.rival = G.time + 12; hud.hint('Q: throw your blade.  R: pull.  G: storm lightning.  F: mind wave.  Tap right mouse just before a blade hits to parry'); }
  hud.banner(C.n, `F: ${C.pow}. Kills restore your strength`); const col = G.side.r === 'c' ? 0x58d8ff : 0xff6a20; fx.ring(p.pos.x, p.pos.y, p.pos.z, col, 1.2); fx.flash(p.pos.x, p.pos.y + 1.2, p.pos.z, 5, G.side.r); fx.shake = Math.max(fx.shake, .5); sfx.deploy(); sfx.boom(p.pos, .5);
}
G.endHero = p => {
  if (p.on) dismount(p); const w = p.was, n = p.hero.n; p.hero = p.was = null; p.guard = false; p.slam = false; Object.assign(p, { maxHp: w.maxHp, hp: w.maxHp, slotsW: w.slotsW, inv: w.inv, nades: w.nades, kits: w.kits, weapon: w.slotsW[0], packT: 0, reloadT: 0, safeT: G.time + 1.5 }); recast(p, w.cls); B.hn = 15; fx.flash(p.pos.x, p.pos.y + 1.2, p.pos.z, 4, G.side.r); hud.toast(`${n.split(',')[0]} falls back. 15 kills to call again`); sfx.vent();
};
export function heroPower() {
  const p = G.player; if (G.time < p.packT || p.on) return; p.packT = G.time + (p.hero.mys ? 6 : 10);
  if (p.hero.mys) { // throws everyone ahead off their feet
    const { x, y, z } = p.pos, sx = Math.sin(p.yaw), cz = Math.cos(p.yaw), st = G.side.r; sfx.wave(); fx.shake = Math.max(fx.shake, .5); p.ch.throwT = .6; for (let d = 1.5; d < 13; d += 1.6) for (const s of [-.35, 0, .35]) fx.flash(x + (sx * Math.cos(s) + cz * Math.sin(s)) * d, y + 1.1, z + (cz * Math.cos(s) - sx * Math.sin(s)) * d, .8 + d * .16, st); fx.ring(x + sx * 4, y, z + cz * 4, st === 'c' ? 0x80ffe8 : 0xff8030, .6);
    for (const a of [...G.agents]) { const dx = a.pos.x - x, dz = a.pos.z - z, d = Math.hypot(dx, dz); if (!a.alive || a.fac === p.fac || a.on || d > 14 || (d > 2 && (dx * sx + dz * cz) / d < .6) || !los(x, y + 1.4, z, a.pos.x, a.pos.y + 1.2, a.pos.z)) continue; a.vel.x = dx / (d || 1) * 11; a.vel.z = dz / (d || 1) * 11; a.vy = 4.5; a.pos.y += .05; a.pushT = G.time + .8; a.path = null; a.supp = 1.2; hurt(a, 110, p, false); }
    G.onBlast?.(x + sx * 5, z + cz * 5, 5, 120, p); return;
  }
  if (p.cls === 'herod') { p.slam = true; p.vy = 6.5; p.pos.y += .06; p.vel.x += Math.sin(p.yaw) * 7; p.vel.z += Math.cos(p.yaw) * 7; return sfx.mount(); }
  const { x, y, z } = p.pos; fx.ring(x, y, z, 0x58d8ff, .7); fx.ring(x, y + .6, z, 0xbff2ff, .5); for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283; fx.flash(x + Math.sin(a) * 4, y + .9, z + Math.cos(a) * 4, 2.6, 'c'); } fx.shake = Math.max(fx.shake, .6); sfx.boom(p.pos, .8); blast(p, 10, 170);
}
const blast = (p, R, dmg) => { for (const a of [...G.agents]) { const d = Math.hypot(a.pos.x - p.pos.x, a.pos.y - p.pos.y, a.pos.z - p.pos.z); if (a.alive && a.fac !== p.fac && d < R) { hurt(a, dmg * (1 - d / R * .5), p, false); a.supp = 1.2; } } G.onBlast?.(p.pos.x, p.pos.z, R, dmg, p); };
function updateHero(dt) { const p = G.player; if (!p?.alive || !p.hero) return; if (p.slam && !p.air && p.vy <= 0) { p.slam = false; const s = p.safeT; p.safeT = G.time + .2; explode(p.pos.x, p.pos.y + .4, p.pos.z, 9, 320, p, 1.5); p.safeT = Math.max(s, G.time); fx.ring(p.pos.x, p.pos.y, p.pos.z, 0xff6a20, .7); fx.shake = 1; } p.hp -= p.maxHp / 75 * dt; if (p.hp <= 0) G.endHero(p); }
/* ---------- deaths ---------- */
G.onDeath = (a, src, head) => {
  if (!B.on || B.over) return; if (G.net.guest) { if (a.isPlayer) { G.net.ev(['d', src && src !== a ? src.beast ? -1 : src.nid || 0 : 0, head ? 1 : 0]); G.stats.deaths++; G.killer = src && src !== a ? src : null; G.onPlayerDeath(); } return; }
  if (G.net.host) G.net.killed(a, src, head); B.t[a.fac] = Math.max(0, B.t[a.fac] - 1); const me = src && src.isPlayer && src !== a;
  hud.kill(src && src !== a ? src : null, a, head); if (me) reward(a, src, head, a.on);
  if (a.fac === 'r' && !B.boss) B.ek++; if (a === B.boss) { B.boss = null; B.ek = 0; hud.event(`${a.name} is defeated`, 'r'); sfx.post(1); }
  if (a.isPlayer) { G.stats.deaths++; G.killer = src && src !== a ? src : null; G.onPlayerDeath(); } else { if (!a.remote) B.wait[a.fac].push(G.time + rand(6, 13)); if (Math.random() < .22) drop(a.pos); }
};
/** What the player gets for a kill. */
export function reward(a, src, head, ride) {
  G.stats.kills++; if (head) G.stats.heads++; if (src.hero) src.hp = Math.min(src.maxHp, src.hp + src.maxHp * .08); else if (B.hk < B.hn && ++B.hk === B.hn) { hud.banner('Special characters ready', `H: ${heroOf().n}   J: ${CLS['hero' + G.side.r + 'm'].n}`); sfx.fanfare(false); } score(head ? 15 : 10, head ? 'Headshot' : ride ? 'Vehicle kill' : 'Enemy down');
  const s = G.stats; s.run++; s.best = Math.max(s.best, s.run); s.multi = G.time - s.last < 4 ? s.multi + 1 : 1; s.last = G.time; if (s.multi > 1) score(5 * (s.multi - 1), ['Double kill', 'Triple kill', 'Quad kill'][s.multi - 2] || 'Rampage'); if (s.run % 5 === 0) { score(s.run, `${s.run} in a row`); hud.event(`${s.run} kills in a row`, 'r'); }
  if (a.boss) { score(50, 'Special character defeated'); if (!src.hero && B.hk < B.hn) { B.hk = Math.min(B.hn, B.hk + 4); if (B.hk === B.hn) hud.banner('Special characters ready', `H: ${heroOf().n}   J: ${CLS['hero' + G.side.r + 'm'].n}`); } }
}
export const score = (n, why) => { G.stats.pts += n; hud.points(n, why); }; G.score = score;
/** Points for whoever did it, on whichever computer they are. */
G.scoreFor = (s, n, why, hk) => { if (G.net.guest) return; if (s?.isPlayer) score(n, why); else if (s?.remote) G.net.to(s.remote, ['sc', n, why, hk || 0]); };
/* ---------- supplies ---------- */
let kg, sg; function drop(pos) { put('kit', { x: pos.x + rand(-.5, .5), y: pos.y, z: pos.z + rand(-.5, .5) }, 25); }
function packMesh(c, s) { const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: c, roughness: .5, metalness: .3 }), l = new THREE.MeshBasicMaterial({ color: new THREE.Color(.6, 2.4, 1.1) }); const b = (w, h, d, y, mt) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mt); q.position.y = y; q.castShadow = true; g.add(q); }; b(.42, .2, .3, .1, m); b(.44, .03, .32, .12, l); b(.1, .05, .2, .22, m); b(.2, .012, .06, .208, l); b(.06, .012, .2, .208, l); g.scale.setScalar(s); return g; }
export function put(type, pos, life, fac, src) { if (type === 'kit') { kg ||= packMesh(0x5a6a5a, .75); if (G.net.host) G.net.ev(['dr', pos.x, pos.y, pos.z].map(v => typeof v === 'number' ? Math.round(v * 100) / 100 : v)); } else sg ||= packMesh(0x3f6a70, 1.15); const m = (type === 'kit' ? kg : sg).clone(); m.position.set(pos.x, pos.y + .02, pos.z); m.rotation.y = rand(0, 6); G.scene.add(m); G.drops.push({ m, type, t: G.time + life, fac, src }); }
G.supply = a => { if (G.net.on) G.net.power('sup', a, 0); put('supply', a.pos, 14, a.fac, a); };
function ammo(p, k) { for (const w of p.slotsW) { const i = p.inv[w], W = WEP[w], m = W.res; i.f = (i.f || 0) + m * k; const n = Math.floor(i.f); i.f -= n; i.res = Math.min(m, i.res + n); } }
function drops(dt) {
  const P = G.player; for (let i = G.drops.length - 1; i >= 0; i--) {
    const d = G.drops[i], p = d.m.position; let end = G.time > d.t; if (d.type === 'kit') { if (P?.alive && d2(P.pos, p) < 1.3 && Math.abs(P.pos.y - p.y) < 1.5 && !P.on) { end = true; P.hp = Math.min(P.maxHp, P.hp + 30); ammo(P, .25); P.nades = Math.min(CLS[P.cls].nades, P.nades + 1); sfx.pickup(); hud.pick('Field kit: health, ammo, grenade'); } }
    else for (const a of G.agents) if (a.alive && a.fac === d.fac && d2(a.pos, p) < 3.4) { if (a.hp < a.maxHp && d.src?.isPlayer && a !== d.src && Math.random() < dt * .6) score(2, 'Resupply'); a.hp = Math.min(a.maxHp, a.hp + 16 * dt); if (a.isPlayer) ammo(a, .12 * dt); }
    if (end) { G.scene.remove(d.m); G.drops.splice(i, 1); }
  }
  if (P?.alive) { const q = !P.hero && B.posts.find(p => p.own === 'r' && !p.busy && Math.hypot(p.x - P.pos.x, p.z - P.pos.z) < 4); P.atPost = !!q; if (q) { P.hp = Math.min(P.maxHp, P.hp + 9 * dt); ammo(P, .08 * dt); if ((P.nt = (P.nt || 0) + dt) > 8) { P.nt = 0; P.nades = Math.min(CLS[P.cls].nades, P.nades + 1); if (P.cls !== 'eng') P.kits = 1; } } }
}
/* ---------- each frame ---------- */
export function updateBattle(dt) {
  if (!B.on) return; postVis(dt); if (B.over || !live()) return; const P = G.player;
  if (G.net.guest) { const n = { r: 0, o: 0 }; for (const p of B.posts) if (p.own) n[p.own]++; B.n = n; clock(n); drops(dt); G.net.shared(P?.pos, () => updateHero(dt)); mood(P, dt); return; }
  for (const p of B.posts) {
    p.nr = p.no = 0; for (const a of G.agents) if (a.alive && !G.armored(a.on) && Math.abs(a.pos.y - p.y) < 3.2 && Math.hypot(a.pos.x - p.x, a.pos.z - p.z) < p.r) p[a.fac === 'r' ? 'nr' : 'no']++;
    const net = clamp(p.nr - p.no, -3, 3), was = p.cap, mine = P?.alive && Math.hypot(P.pos.x - p.x, P.pos.z - p.z) < p.r; let v = 0; if (net) v = Math.sign(net) * (.085 + .035 * Math.abs(net)); else if (!p.nr && !p.no) { const h = p.own === 'r' ? 1 : p.own === 'o' ? -1 : 0; v = clamp(h - p.cap, -.06, .06); if (Math.abs(h - p.cap) < .06 * dt) { p.cap = h; v = 0; } }
    p.cap = clamp(p.cap + v * dt, -1, 1); p.lead = net > 0 ? 'r' : net < 0 ? 'o' : null; p.busy = (p.own === 'r' ? p.no > 0 && (p.cap < .99) : p.own === 'o' ? p.nr > 0 && p.cap > -.99 : net !== 0 && Math.abs(p.cap) < 1) || (p.nr > 0 && p.no > 0);
    if (p.own && (p.own === 'r' ? p.cap <= 0 : p.cap >= 0) && was !== p.cap) { const f = p.own; p.own = null; hud.event(f === 'r' ? `We lost ${p.n}` : `${p.n} neutralised`, f === 'r' ? 'o' : 'r'); sfx.post(f === 'r' ? -1 : 0); if (f === 'o' && mine) score(20, 'Post neutralised'); }
    if (!p.own && Math.abs(p.cap) >= .999) { p.own = p.cap > 0 ? 'r' : 'o'; hud.event(p.own === 'r' ? `${p.n} captured` : `Enemy captured ${p.n}`, p.own); sfx.post(p.own === 'r' ? 1 : -1); fx.ring(p.x, p.y, p.z, COL[p.own]); if (p.own === 'r' && mine) { G.stats.caps++; score(50, 'Post captured'); } command(); }
  }
  const n = { r: 0, o: 0 }; for (const p of B.posts) if (p.own) n[p.own]++; B.n = n;
  for (const f of ['r', 'o']) { const e = other(f); B.bleed ||= {}; B.bleed[f] = n[e] >= 3 && n[e] > n[f]; if (B.bleed[f]) B.t[f] = Math.max(0, B.t[f] - .13 * (n[e] - n[f]) * dt);
    // no posts left: hold on for twenty seconds or lose
    if (!n[f]) { B.noPost[f] += dt; } else B.noPost[f] = 0;
    for (const lim of [75, 30, 10]) { const k = f + lim; if (B.t[f] <= lim && !B.warn[k]) { B.warn[k] = 1; hud.event(f === 'r' ? `${lim} reinforcements left` : `Enemy down to ${lim} reinforcements`, e); } }
    const alive = G.agents.reduce((q, a) => q + (a.alive && a.fac === f), 0), W = B.wait[f], cap = B.size + (f === 'r' ? G.diff ? 0 : 1 : lv('more') + G.agents.reduce((q, a) => q + (a.remote ? 1 : 0), 0)); if (W.length && G.time > W[0] && alive < Math.min(cap, Math.ceil(B.t[f])) && spawnAI(f)) W.shift(); else if (!W.length && alive < Math.min(cap - (f === 'r' ? 1 : 0), Math.ceil(B.t[f])) && G.time > 20) W.push(G.time + 3); while (W.length > cap) W.pop();
    if (B.t[f] <= 0 || B.noPost[f] > 20) { B.over = true; B.why = B.t[f] <= 0 ? 'tickets' : 'posts'; return G.onEnd(f === 'o'); } }
  clock(n);
  if ((B.cmd -= dt) < 0) { B.cmd = 2; command(); } drops(dt); G.net.shared(P?.pos, () => updateHero(dt)); if (B.rival && G.time > B.rival) { if (!G.agents.some(a => a.human && a.alive && CLS[a.cls].mys) || B.boss) B.rival = 0; else { B.ek = B.en; B.bossM = true; if (spawnAI('o')) B.rival = 0; } }
  mood(P, dt);
}
const clock = n => hud.timer(n.r ? n.o ? '' : 'HOLD EVERY POST' : 'RETAKE A COMMAND POST', n.r ? n.o ? 0 : 20 - B.noPost.o : 20 - B.noPost.r);
/** How tense the music is. */
function mood(P, dt) {
  let heat = 0; if (P) for (const a of G.agents) if (a.alive && a.fac === 'o' && d2(a.pos, P.pos) < 38) heat += .16; sfx.setIntensity(clamp(heat + (P && G.time - P.lastHit < 4 ? .4 : 0) + (Math.min(B.t.r, B.t.o) < 30 ? .3 : 0), .05, 1), dt);
}
/* ---------- what E does here ---------- */
export function interactAt() {
  const p = G.player; if (!p?.alive) return null; if (p.on) return { id: p.on, hold: 0, tap: 1, label: 'Leave', fn: () => dismount(p) };
  let b = null, bd = 2.6; for (const m of G.machines) if (m.titan && !m.beast && m.back <= 0 && Math.hypot(m.pos.x - p.pos.x, m.pos.z - p.pos.z) < (m.kind === 'walk' ? 8.5 : 4)) { const t = titanAct(p, m); if (t) return t; } for (const m of G.machines) { if (m.titan) continue; const s = seat(m), d = Math.min(Math.hypot(s.x - p.pos.x, s.z - p.pos.z), Math.hypot((m.pos || m).x - p.pos.x, (m.pos || m).z - p.pos.z)); if (d < bd && Math.abs((m.pos || m).y - p.pos.y) < 2 && !(m.kind === 'skim' && m.back > 0)) { bd = d; b = m; } } if (!b) return null; const n = b.kind === 'turret' ? 'turret' : 'skimmer';
  if (p.cls === 'eng' && !b.user && (b.hp < b.max - 1 || b.back > 0)) return { id: b, hold: 2, label: `Repair ${n}`, fn: () => { b.hp = b.max; b.back = 0; if (G.net.guest) G.net.repair(b); score(15, 'Repair'); sfx.pickup(); } };
  if (b.back > 0 || b.user) return null; return { id: b, hold: 0, tap: 1, label: b.kind === 'turret' ? 'Man turret' : 'Ride skimmer', fn: () => { mount(p, b); sfx.mount(); } };
}
