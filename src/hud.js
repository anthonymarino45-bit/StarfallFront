// DOM heads-up display, minimap, battle map and the spawn map.
import * as THREE from 'three';
import { G, clamp, cols, NX, NZ, NW, NH, wrap } from './core.js';
import { WEP, CLS } from './agents.js';
import { B } from './battle.js';
import { spotted } from './ai.js';
const $ = id => document.getElementById(id), T = {};
const flash = (id, ms, fn) => { const e = $(id); if (fn) fn(e); e.classList.add('on'); clearTimeout(T[id]); T[id] = setTimeout(() => e.classList.remove('on'), ms); };
const set = (id, v) => { const e = $(id); if (e._v !== v) { e._v = v; e.textContent = v; } };
let base, mapOn = false, mk = [], dmgA = 0, mm = 0, pts = 0, ptsT = 0;
const PX = 4, _v = new THREE.Vector3(), OWN = { r: '#4aa8ff', o: '#ff5230', n: '#d8d2c0' };
function drawBase() {
  base = document.createElement('canvas'); base.width = NW * PX; base.height = NH * PX; const g = base.getContext('2d'); g.fillStyle = '#12242a'; g.fillRect(0, 0, base.width, base.height); g.strokeStyle = 'rgba(120,190,200,.09)'; g.lineWidth = 1; for (let i = 0; i < NW; i += 10) { g.beginPath(); g.moveTo(i * PX + .5, 0); g.lineTo(i * PX + .5, base.height); g.stroke(); } for (let j = 0; j < NH; j += 10) { g.beginPath(); g.moveTo(0, j * PX + .5); g.lineTo(base.width, j * PX + .5); g.stroke(); }
  for (const c of cols) { if (c.off || c.ghost || c.y1 < .5 || c.y0 > 2.2) continue; g.save(); g.translate((c.x - NX) * PX, (c.z - NZ) * PX); g.rotate(-c.th); g.fillStyle = c.walk ? '#24444a' : c.y1 > 2.4 ? '#5f8288' : '#3c5a60'; g.fillRect(-c.hx * PX, -c.hz * PX, c.hx * 2 * PX, c.hz * 2 * PX); g.restore(); }
}
/** Battle map contents. rot: extra turn so letters stay upright. */
function dots(g, rot, big) {
  const k = PX, at = (x, z, r, c) => { g.fillStyle = c; g.beginPath(); g.arc((x - NX) * k, (z - NZ) * k, r, 0, 7); g.fill(); };
  for (const p of B.posts) { const x = (p.x - NX) * k, z = (p.z - NZ) * k, c = OWN[p.own || 'n']; g.strokeStyle = c; g.globalAlpha = .55; g.lineWidth = 2; g.beginPath(); g.arc(x, z, p.r * k, 0, 7); g.stroke(); g.globalAlpha = 1; if (big === 2) continue; g.save(); g.translate(x, z); g.rotate(rot); const q = big ? 17 : 10; g.fillStyle = p.busy && Math.sin(performance.now() / 130) > 0 ? '#fff' : c; g.beginPath(); g.moveTo(0, -q); g.lineTo(q, 0); g.lineTo(0, q); g.lineTo(-q, 0); g.closePath(); g.fill(); g.fillStyle = '#06121a'; g.font = `700 ${big ? 18 : 11}px Bahnschrift,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(p.l, 0, 1); g.restore(); }
  for (const m of G.machines || []) if (m.back <= 0 && !m.user) { const q = m.pos || m; g.strokeStyle = '#d8d2c0'; g.lineWidth = 1.5; g.strokeRect((q.x - NX) * k - 4, (q.z - NZ) * k - 4, 8, 8); }
  for (const m of G.machines || []) if (m.titan && !m.beast && m.back <= 0 && m.user && !m.user.isPlayer) { const q = m.pos; g.fillStyle = OWN[m.user.fac]; g.fillRect((q.x - NX) * k - 8, (q.z - NZ) * k - 8, 16, 16); } if (G.beast?.user.alive) { const q = G.beast.user.pos; at(q.x, q.z, big ? 14 : 11, '#000'); at(q.x, q.z, big ? 11 : 8, '#ffae20'); }
  for (const a of G.agents) { if (!a.alive || a.isPlayer) continue; if (a === B.boss) { at(a.pos.x, a.pos.z, big ? 11 : 8, '#fff'); at(a.pos.x, a.pos.z, big ? 9 : 6, '#ff2a10'); continue; } if (a.fac === 'r') at(a.pos.x, a.pos.z, a.remote ? big ? 8 : 6 : big ? 5 : 3.6, a.remote ? '#ffd36a' : '#7cc4ff'); else if (spotted(a)) at(a.pos.x, a.pos.z, big ? 5 : 3.6, '#ff5230'); }
  const p = G.player; if (!p?.alive) return; g.save(); g.translate((p.pos.x - NX) * k, (p.pos.z - NZ) * k); g.rotate(Math.PI - G.camYaw()); g.fillStyle = '#fff'; g.beginPath(); const q = big ? 1.4 : .9; g.moveTo(0, -11 * q); g.lineTo(7 * q, 8 * q); g.lineTo(0, 4 * q); g.lineTo(-7 * q, 8 * q); g.closePath(); g.fill(); g.restore();
}
const CROP = { x: 4 * PX, y: 4 * PX }; // the cliffs' margin
export function drawMap(C, big) {
  if (!base) drawBase(); const w = base.width, h = base.height, flip = G.side?.r === 'd'; if (C.width !== w) { C.width = w; C.height = h; } const g = C.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.save(); if (flip) { g.translate(w, h); g.rotate(Math.PI); } g.drawImage(base, 0, 0); dots(g, flip ? Math.PI : 0, big); g.restore();
}
/** Where a world point falls on the battle map, 0..1. */
export const mapAt = (x, z) => { let u = (x - NX) / NW, v = (z - NZ) / NH; return G.side?.r === 'd' ? [1 - u, 1 - v] : [u, v]; };
const safe = s => s.replace(/[<&]/g, '');
export const hud = { newMap() { base = null; },
  toast(t) { flash('toast', 2600, e => e.textContent = t); }, hint(t) { flash('hint', 9000, e => e.textContent = t); }, pick(t) { flash('pick', 1700, e => e.textContent = t); },
  bark(n, t) { flash('bark', 2800, e => { e.innerHTML = ''; const b = document.createElement('b'); b.textContent = n + '  '; e.append(b, t); }); },
  banner(a, b) { flash('banner', 4200, e => { e.children[0].textContent = a; e.children[1].textContent = b; }); },
  event(t, f) { flash('event', 3400, e => { e.textContent = t; e.dataset.f = f; }); },
  hit(head, kill) { flash('hm', kill ? 260 : 110, e => e.className = (kill ? 'kill ' : '') + (head ? 'head' : '')); },
  hurt(src, dmg) { dmgA = Math.min(1, dmgA + dmg / 28); if (src) { const a = Math.atan2(src.x - G.player.pos.x, src.z - G.player.pos.z), e = document.createElement('i'); e.style.transform = `rotate(${wrap(G.camYaw() - a)}rad)`; $('dmg').append(e); setTimeout(() => e.remove(), 900); } },
  get dmg() { return dmgA; },
  points(n, why) { if (performance.now() > ptsT) pts = 0; pts += n; ptsT = performance.now() + 1800; flash('pts', 1800, e => { e.innerHTML = `<b>+${pts}</b> ${safe(why)}`; }); },
  kill(s, a, head) { const F = $('feed'), e = document.createElement('div'), nm = x => `<span class="${x.fac}${x.isPlayer ? ' me' : x.remote ? ' pal' : ''}">${safe(x.name || 'Soldier')}</span>`; e.innerHTML = (s ? nm(s) + `<i>${head ? '◎' : '▸'}</i>` : '') + nm(a); if (s?.isPlayer || a.isPlayer) e.className = 'mine'; F.append(e); while (F.children.length > 5) F.firstChild.remove(); setTimeout(() => e.remove(), 6000); },
  prompt(i, p) { const e = $('prompt'); if (!i) { e.classList.remove('on'); return; } e.classList.add('on'); set('ptx', (i.hold > .7 ? 'Hold: ' : '') + i.label); $('pbar').style.width = clamp(p, 0, 1) * 100 + '%'; },
  timer(l, t) { const e = $('timer'); e.classList.toggle('on', t > 0); if (t > 0) set('timer', `${l}  ${Math.ceil(t)}`); },
  cross(sp, foe, fov, p, blk, sc) { const g = clamp(sp / Math.tan(fov * Math.PI / 360) * innerHeight / 2 * .9, 4, 70), c = $('cross'); c.style.setProperty('--g', g.toFixed(1) + 'px'); c.classList.toggle('foe', foe && !blk); c.classList.toggle('blk', blk); c.style.opacity = sc ? 0 : p.alive && !p.sprint ? 1 : .15; $('scope').classList.toggle('on', !!sc); },
  toggleMap(v) { mapOn = v ?? !mapOn; $('map').classList.toggle('on', mapOn); },
  clear() { $('feed').innerHTML = ''; $('marks').innerHTML = ''; mk = []; dmgA = 0; mapOn = false; $('map').classList.remove('on'); $('dmg').innerHTML = ''; $('scope').classList.remove('on'); for (const i of ['rel', 'nw', 'died', 'toast', 'bark', 'hint', 'pick', 'event', 'banner', 'prompt', 'timer', 'pts', 'boss']) $(i).classList.remove('on'); },
  /** tickets and posts along the top: shown while fighting and on the spawn screen */
  top() {
    for (const f of ['r', 'o']) { set('tk' + f, String(Math.ceil(B.t[f]))); $('tb' + f).style.width = B.t[f] / B.max * 100 + '%'; $('t' + f).classList.toggle('bleed', !!B.bleed?.[f]); }
    const E = $('posts'); if (E.children.length !== B.posts.length) E.innerHTML = B.posts.map(p => `<div class="pd"><b>${p.l}</b></div>`).join(''); const fl = G.side?.r === 'd'; B.posts.forEach((p, i) => { const e = E.children[fl ? B.posts.length - 1 - i : i]; e.className = 'pd ' + (p.own || 'n') + (p.busy ? ' busy' : ''); e.firstChild.textContent !== p.l && (e.firstChild.textContent = p.l); });
  },
  /** Around the crosshair: reloading and ammo, a grenade at your feet, and who got you. */
  near(p, i, on) {
    const w = WEP[p.weapon], up = p.alive && !on && !w.melee, rl = up && p.reloadT > 0, low = up && !rl && i.mag <= w.mag * .25 && w.mag > 1, R = $('rel'); R.classList.toggle('on', rl || low); R.classList.toggle('bar0', !rl); if (rl) { set('relt', 'Reloading'); $('relb').style.width = clamp(1 - p.reloadT / w.rl, 0, 1) * 100 + '%'; } else if (low) set('relt', i.res > 0 ? 'R to reload' : i.mag ? 'Last shots' : 'Out of ammo');
    let n = null, bd = 7.5; if (p.alive && !G.armored(on)) for (const q of G.nades) { const m = q.m.position, d = Math.hypot(m.x - p.pos.x, m.y - p.pos.y, m.z - p.pos.z); if (d < bd && (q.src?.fac !== 'r' || (q.src === p && q.t < 1.4))) { bd = d; n = m; } } $('nw').classList.toggle('on', !!n); if (n) $('nwa').style.transform = `rotate(${wrap(G.camYaw() - Math.atan2(n.x - p.pos.x, n.z - p.pos.z))}rad)`;
    const K = G.state === 'dead' ? G.killer : null; $('died').classList.toggle('on', G.state === 'dead'); if (G.state === 'dead') { set('diedn', K ? K.name || 'Enemy soldier' : 'You are down'); set('diedt', K ? 'Killed by' : ''); set('diedw', !K || K.beast ? '' : ((WEP[K.on?.kind] || WEP[K.weapon])?.n || '').split('  ·')[0] + (K.pos ? `, ${Math.round(Math.hypot(K.pos.x - p.pos.x, K.pos.z - p.pos.z))} m away` : '') + (K.alive && K.hp > 0 ? `, ${Math.ceil(K.hp / K.maxHp * 100)}% health left` : '')); }
  },
  update(dt) {
    const p = G.player, i = p.inv[p.weapon], on = p.on; dmgA = Math.max(0, dmgA - dt * 1.1); this.top(); set('hpn', String(Math.ceil(p.hp))); $('hpb').style.width = clamp(p.hp / p.maxHp, 0, 1) * 100 + '%'; $('bl').classList.toggle('lo', p.hp < p.maxHp * .35); $('bl').classList.toggle('hero', !!p.hero); $('hk').style.display = p.hero ? 'none' : ''; { const rd = B.hk >= B.hn, H = CLS['hero' + G.side.r].n; $('hk').classList.toggle('rd', rd); set('hkt', rd ? `H: ${H}   J: ${CLS['hero' + G.side.r + 'm'].n.split(',')[0]}` : `Special character  ${B.hk}/${B.hn} kills`); $('hkb').style.width = B.hk / B.hn * 100 + '%'; } $('jet').style.display = p.cls === 'jump' ? '' : 'none'; if (p.cls === 'jump') set('jetn', Math.round((p.fuel ?? 1) * 100) + '%'); set('cn', CLS[p.cls].n); set('nd', String(p.nades)); const eng = p.cls === 'eng', cd = Math.ceil(p.packT - G.time); set('kn', p.hero ? p.hero.pow + ' ' : eng ? 'Supply pack ' : 'Medkit '); set('kt', eng || p.hero ? cd > 0 ? cd + 's' : 'ready' : String(p.kits));
    $('br').classList.toggle('ride', !!on); if (on) { set('mag', on.hot ? 'VENTING' : on.kind === 'skim' || on.kind === 'tank' ? Math.round(p.speed * 3.6) + ' km/h' : 'READY'); set('res', ''); set('wn', WEP[on.kind].n + '  ·  E to leave'); $('heat').style.width = clamp(on.heat, 0, 1) * 100 + '%'; $('heat').classList.toggle('hot', on.hot); $('mhp').style.width = clamp(on.hp / on.max, 0, 1) * 100 + '%'; $('mag').classList.toggle('lo', on.hot); } else { set('mag', WEP[p.weapon].melee ? '' : String(i.mag)); set('res', WEP[p.weapon].melee ? '' : String(i.res)); set('wn', WEP[p.weapon].n + (p.reloadT > 0 ? '  ·  reloading' : '')); $('mag').classList.toggle('lo', !WEP[p.weapon].melee && i.mag <= WEP[p.weapon].mag * .25); }
    this.near(p, i, on);
    { const u = G.beast?.user, nr = q => q?.alive && Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) < 60, b = nr(B.boss) ? B.boss : u, on = nr(b); $('boss').classList.toggle('on', !!on); if (on) { set('bossn', b.boss?.n || b.name); $('bossb').style.width = clamp(b.hp / b.maxHp, 0, 1) * 100 + '%'; } }
    const W = innerWidth, HH = innerHeight, put = []; let here = null; for (const q of B.posts) { if (p.alive && Math.hypot(q.x - p.pos.x, q.z - p.pos.z) < q.r && Math.abs(q.y - p.pos.y) < 3.2) here = q; let e = mk[q.i]; if (!e) { e = mk[q.i] = document.createElement('div'); e.innerHTML = `<b><i>${q.l}</i></b><span></span>`; $('marks').append(e); } e.className = 'mk ' + (q.own || 'n') + (q.busy ? ' busy' : ''); _v.set(q.x, q.y + 4.4, q.z); const d = Math.hypot(q.x - p.pos.x, q.z - p.pos.z); _v.project(G.camera); const bh = _v.z > 1; let x = (bh ? -_v.x : _v.x) * .5 + .5, y = .5 - _v.y * .5; const side = bh || x < .04 || x > .96; x = clamp(x, .04, .96); y = clamp(y, .13, .84); if (side) y = clamp(y, .48, .58); else if (y > .68 && (x * W < 310 || (1 - x) * W < 290)) y = .68;
      if (here !== q) { for (let n = 0; n < 5; n++) { const o = put.find(o => Math.abs(o[0] - x) * W < 44 && Math.abs(o[1] - y) * HH < 54); if (!o) break; y = o[1] - 56 / HH; } put.push([x, y]); } const under = x * W > W - 220 && y * HH < 250; e.style.transform = `translate(${(x * innerWidth).toFixed(1)}px,${(y * innerHeight).toFixed(1)}px) translate(-50%,-100%)`; e.style.opacity = here === q || under ? 0 : p.aiming || (Math.abs(x - .5) * W < 90 && Math.abs(y - .5) * HH < 100) ? .3 : .9; const t = Math.round(d) + ' m', s = e.lastChild; if (s.textContent !== t) s.textContent = t; }
    const C = $('cap'); C.classList.toggle('on', !!here); if (here) { const own = here.own === 'r', full = own && here.cap > .99; set('capt', `${here.l}: ${here.n}`); set('caps', here.nr && here.no ? 'CONTESTED' : full ? p.hp < p.maxHp || p.atPost ? 'SECURED: resupplying at the pad' : 'SECURED' : here.own === 'o' ? 'NEUTRALISING' : 'CAPTURING'); const w = (here.cap + 1) / 2; $('capb').style.left = Math.min(.5, w) * 100 + '%'; $('capb').style.width = Math.abs(here.cap) * 50 + '%'; $('capb').style.background = here.cap > 0 ? OWN.r : OWN.o; }
    if ((mm += dt) < .05) return; mm = 0; if (!base) drawBase();
    const M = $('mini'), g = M.getContext('2d'), yaw = G.camYaw(), S = 1.15; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 220, 220); g.save(); g.beginPath(); g.arc(110, 110, 108, 0, 7); g.clip(); g.fillStyle = '#0b171c'; g.fillRect(0, 0, 220, 220); g.translate(110, 110); g.rotate(yaw - Math.PI); g.scale(S * .55, S * .55); g.translate(-(p.pos.x - NX) * PX, -(p.pos.z - NZ) * PX); g.drawImage(base, 0, 0); g.save(); dots(g, Math.PI - yaw, 1); g.restore(); g.restore();
    if (mapOn) drawMap($('bigmap'), 1);
  }
};
