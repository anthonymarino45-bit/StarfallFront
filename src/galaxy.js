// Galaxy Conquest: the star map, two fleets, credits, upgrades and turns.
import { G, lv, rand, clamp } from './core.js';
import { CLS, FACTION } from './agents.js';
import { MAPS } from './world.js';
import { fbm } from './textures.js';
import { sfx } from './audio.js';
const $ = id => document.getElementById(id);
/* x, y: where on the map (0 to 1). The battlefield is the map of the same name. pay: credits a turn. col: the planet's colours */
export const WORLDS = [
  { n: 'Meridia', x: 0.065, y: 0.455, pay: 70, col: [[60, 105, 80], [150, 160, 110], [215, 225, 220]], d: 'Green lowlands and old sea walls. Capital of the Meridian Compact.' },
  { n: 'Talvane', x: 0.165, y: 0.24, pay: 40, col: [[150, 92, 52], [190, 140, 90], [100, 80, 76]], d: 'A mining moon. Its crystal runs every warship in the sector.' },
  { n: 'Isk', x: 0.165, y: 0.66, pay: 40, col: [[140, 170, 195], [225, 235, 242], [90, 120, 160]], d: 'A frozen moon with an array that can hear the whole sector.' },
  { n: 'Cairn', x: 0.415, y: 0.36, pay: 50, col: [[78, 66, 128], [130, 104, 176], [50, 48, 84]], d: 'A world that never sees full day. Every route crosses it.' },
  { n: 'Emberreach', x: 0.595, y: 0.24, pay: 40, col: [[52, 38, 36], [84, 56, 48], [230, 92, 30]], d: 'Smelters built over open lava. Short of air, rich in steel.' },
  { n: 'Pallas', x: 0.595, y: 0.66, pay: 40, col: [[190, 170, 132], [222, 206, 172], [150, 130, 104]], d: 'A bright salt desert, dotted with abandoned works.' },
  { n: 'Ossura', x: 0.695, y: 0.455, pay: 70, col: [[96, 48, 38], [140, 72, 52], [60, 44, 44]], d: 'Foundry world and seat of the Ossuran Directorate.' },
  { n: 'Thalassa', x: .245, y: .455, pay: 40, col: [[40, 78, 104], [70, 120, 140], [210, 205, 180]], d: 'An ocean moon. Twice a day the sea goes out and leaves the rigs standing dry.' },
  { n: 'Verdis', x: .345, y: .18, pay: 40, col: [[36, 70, 38], [74, 110, 52], [110, 92, 60]], d: 'One forest, pole to pole, with trees the size of towers.' },
  { n: 'Halcyon', x: .515, y: .455, pay: 50, col: [[96, 108, 122], [140, 152, 166], [70, 140, 190]], d: 'A cold highland at the crossing of four lanes, held by one walled fortress of steel halls.' },
  { n: 'Umbra', x: .415, y: .71, pay: 40, col: [[40, 40, 58], [66, 60, 92], [60, 160, 164]], d: 'Dead on the surface. Underneath, caverns lit by crystal and fungus.' },
  { n: 'Ravel', x: .345, y: .54, pay: 40, col: [[120, 78, 62], [160, 112, 92], [84, 84, 96]], d: 'Where warships go to be cut up. The scrap is worth more than the planet.' }
], LINKS = [[0, 1], [0, 2], [0, 7], [1, 7], [2, 7], [1, 8], [2, 10], [7, 3], [7, 11], [8, 3], [11, 10], [9, 3], [9, 11], [4, 8], [5, 10], [4, 9], [5, 9], [6, 4], [6, 5], [6, 9]];
const FIELD = n => MAPS.findIndex(m => m.w === n);
const near = i => LINKS.flatMap(([a, b]) => a === i ? [b] : b === i ? [a] : []);
const UNITS = { eng: 200, sniper: 250, heavy: 300, jump: 450, van: 550 }, UP = { tr: { n: 'Training', c: [300, 450, 600], d: 'All your soldiers get 10% more health, for good' }, wp: { n: 'Weapons', c: [300, 450, 600], d: 'All your soldiers hit 10% harder, for good' } }, BONUS = {
  res: { n: 'Reserves', c: 150, d: '40 extra reinforcements' }, arm: { n: 'Field armour', c: 150, d: 'Your side has 25% more health' }, sab: { n: 'Saboteurs', c: 150, d: 'The enemy starts 30 troops short' }
};
/* ---------- sharing the map: the host commands the fleet, friends watch it live, suggest worlds and shop with the same credits ---------- */
const NET = G.net; let own = null, mirrored = false, marks = {}, sent = '', stage = '';
const pack = () => ({ s: S, an: anim && { f: anim.f, a: anim.a, b: anim.b }, busy, marks, stage });
/** Host: tells everyone what the map looks like, if it changed. */
function share(st = '') { if (!NET.host) return; stage = st; const p = pack(), j = JSON.stringify(p); if (j === sent) return; sent = j; NET.map2(p); }
const boss = () => NET.names[1] || 'The host';
/** Guest: shows the map as the host has it. Our own saved campaign is put aside, never written to. */
function mirror(p) {
  if (!mirrored) { mirrored = true; own = S; sel = p.s?.fl.r || 0; shop(false); } const was = S?.pend; S = p.s; marks = p.marks || {}; stage = p.stage; busy = !!p.busy; if (p.an) { if (!anim || anim.b !== p.an.b || anim.f !== p.an.f) { anim = { ...p.an, t: 0, done() { } }; sel = p.an.b; sfx.ui(); } shop(false); } else anim = null; if (S?.pend && !was) sel = S.pend.at; paint();
  const w = [['Leave the game', io.menu]]; if (!S) return ask('New campaign', `${boss()} is choosing a side…`, w); if (S.over) return ask(...endText(), w); if (S.pend) { shop(false); const [a, b] = battleText(); return ask(a, `${b} ${stage ? `${boss()} is choosing where to land. Get ready.` : `${boss()} gives the order.`}`, w); } hide();
}
/** Buys something for the campaign, for us or for the friend called who. */
function buy(kind, k, who) {
  if (NET.guest) return NET.ev(['gb', kind, k]); if (!S || busy || S.pend || S.next || S.over || G.state !== 'galaxy') return; let n;
  const pay = c => c > 0 && S.cr >= c && ((S.cr -= c), true);
  if (kind === 'u' && Object.hasOwn(UNITS, k)) { if (S.cls.includes(k) || !pay(UNITS[k])) return; S.cls.push(k); n = CLS[k].n; } else if (kind === 'p' && Object.hasOwn(UP, k)) { const l = S[k] || 0; if (!pay(UP[k].c[l])) return; S[k] = l + 1; n = UP[k].n + ' ' + ['I', 'II', 'III'][l]; } else if (kind === 'b' && Object.hasOwn(BONUS, k)) { if (S.inv[k] || !pay(BONUS[k].c)) return; S.inv[k] = 1; S.eq.push(k); n = BONUS[k].n; } else return;
  if (NET.on) S.log = `${who || NET.name} bought ${n}.`; save(); paint();
}
const COL = { r: '#4aa8ff', o: '#ff5230', n: '#b8b4a6' };
let S = null, io, sel = 0, t = 0, pl = [], stars = null, anim = null, busy = false;
const save = () => io.store.set('war', JSON.stringify(S)), count = f => S.own.filter(o => o === f).length, income = f => S.own.reduce((q, o, i) => q + (o === f ? WORLDS[i].pay : 0), 0), name = f => FACTION[f === 'r' ? S.side : S.side === 'c' ? 'd' : 'c'].n;
function fresh(side) { const c = side === 'c' ? 'r' : 'o', d = side === 'c' ? 'o' : 'r'; S = { v: 1, side, turn: 1, cr: 200, own: WORLDS.map((_, i) => i < 3 ? c : i > 3 && i < 7 ? d : null), fl: side === 'c' ? { r: 0, o: 6 } : { r: 6, o: 0 }, cls: ['rifle'], inv: { res: 0, arm: 0, sab: 0 }, eq: [], pend: null, log: '' }; sel = S.fl.r; save(); }
/* ---------- a battle ---------- */
function strength() { const p = S.pend, e = k => S.eq.includes(k), def = p.by === 'r' ? 'o' : 'r', dock = S.fl[def] === p.at ? 20 : 0; return { r: 120 + (e('res') ? 40 : 0) + (def === 'r' ? dock : 0), o: 100 + count('o') * 4 - (e('sab') ? 30 : 0) + (def === 'o' ? dock : 0) }; }
function odds() { const s = strength(); return clamp(.5 + (s.r - s.o) / 250 + (S.eq.includes('arm') ? .12 : 0) + ((S.tr || 0) + (S.wp || 0)) * .03 + (S.cls.length - 1) * .03 + lv('odds'), .1, .9); }
function fight() { const p = S.pend, w = WORLDS[p.at], s = strength(); hide(); io.fight({ map: FIELD(w.n), theme: MAPS[FIELD(w.n)].theme, name: w.n, side: S.side, r: s.r, o: s.o, classes: [...S.cls], foes: ['rifle', 'heavy', 'eng', 'sniper', ...(S.turn > 4 ? ['jump'] : []), ...(S.turn > 7 ? ['van'] : [])], mods: { r: { hp: (S.eq.includes('arm') ? 1.25 : 1) * (1 + .1 * (S.tr || 0)), dmg: 1 + .1 * (S.wp || 0) }, o: { hp: 1 + Math.min(.2, (S.turn - 1) * .01) } } }); }
function flee(f) { const ok = i => S.own[i] === f, a = near(S.fl[f]).filter(ok), any = S.own.map((o, i) => i).filter(ok); if (a.length || any.length) S.fl[f] = (a.length ? a : any)[0]; }
/** The battle is over: hand over the world, pay the winner, and say what happens next. */
function resolve(win) {
  const p = S.pend; if (!p) return; const w = WORLDS[p.at], f = win ? 'r' : 'o', def = p.by === 'r' ? 'o' : 'r', pay = win ? 120 : 50; for (const k of S.eq) S.inv[k] = Math.max(0, S.inv[k] - 1); S.eq = []; S.cr += pay; S.pend = null;
  if (f === p.by) { S.own[p.at] = f; S.fl[p.by] = p.at; if (S.fl[def] === p.at) flee(def); S.log = win ? `${w.n} is ours.` : `The ${name('o')} took ${w.n}.`; } else { S.fl[p.by] = p.from; S.log = win ? `We held off the attack on ${w.n}.` : `Our attack on ${w.n} failed.`; } S.log += ` ${pay} credits earned.`;
  sel = p.at; S.next = p.by === 'r' ? 'o' : 'r'; if (!count('r') || !count('o')) { S.over = count('r') ? 'win' : 'lose'; S.next = null; } save();
}
/* ---------- turns ---------- */
function go(i) { if (busy) return; const from = S.fl.r; sail('r', i, () => { if (S.own[i] === 'r') { S.fl.r = i; S.log = `Fleet moved to ${WORLDS[i].n}.`; S.next = 'o'; save(); carryOn(); } else { S.pend = { at: i, by: 'r', from }; S.fl.r = i; if (S.fl.o === i) S.fl.o = i; save(); askBattle(); } }); }
function sail(f, to, done) { busy = true; if (f === 'r') marks = {}; shop(false); anim = { f, a: S.fl[f], b: to, t: 0, done }; sfx.ui(); paint(); }
function enemyTurn() {
  const at = S.fl.o, opt = near(at).filter(i => S.own[i] !== 'o'), val = i => rand(0, 3) + (S.own[i] === 'r' ? .8 : 1.6) - (S.fl.r === i ? 1.5 : 0) + (near(i).some(j => S.own[j] === 'r') ? .4 : 0); let to = opt.sort((a, b) => val(b) - val(a))[0];
  // now and then hang back: to guard a world our fleet is beside, or just to refit
  if (to != null && Math.random() < .15) to = null; if (to == null && !opt.length) { const seen = new Map([[at, -1]]), q = [at]; for (const i of q) { if (S.own[i] !== 'o') { let j = i; while (seen.get(j) !== at) j = seen.get(j); to = j; break; } for (const j of near(i)) if (!seen.has(j)) { seen.set(j, i); q.push(j); } } }
  if (to == null) return newTurn(`The ${name('o')} fleet holds at ${WORLDS[at].n}.`); sel = to;
  sail('o', to, () => { const from = S.fl.o; S.fl.o = to; if (S.own[to] === 'o') return newTurn(`The ${name('o')} fleet moved to ${WORLDS[to].n}.`); S.pend = { at: to, by: 'o', from }; save(); askBattle(); });
}
function newTurn(log) { S.turn++; const g = income('r'); S.cr += g; S.next = null; S.log = `${log ? log + ' ' : ''}Your worlds paid ${g} credits.`; save(); paint(); }
/** Picks up wherever the war was left. */
function carryOn() { paint(); if (S.over) return end(); if (S.pend) return askBattle(); if (S.next === 'o') { busy = true; paint(); setTimeout(() => { busy = false; if (G.state === 'galaxy' && S.next === 'o') enemyTurn(); }, 900); } else if (S.next === 'r') newTurn(S.log); }
/* ---------- panels ---------- */
const btn = (p, html, fn, cls = '', off = false) => { const b = document.createElement('button'); b.innerHTML = html; b.className = cls; b.disabled = off; b.onclick = () => { sfx.ui(); fn(); }; p.append(b); return b; };
const hide = () => $('gask').classList.remove('on'), shop = v => $('gshop').classList.toggle('on', v);
function ask(title, text, opts) { const E = $('gask'); E.innerHTML = '<div><h2></h2><p></p><div class="row"></div></div>'; E.querySelector('h2').textContent = title; E.querySelector('p').textContent = text; opts.forEach(([l, fn], i) => btn(E.querySelector('.row'), l, fn, (i && l !== FACTION.d.n) || l === 'Leave the game' ? '' : 'big')); E.classList.add('on'); }
function battleText() { const p = S.pend, w = WORLDS[p.at], s = strength(), neutral = !S.own[p.at]; const dock = p.by === 'r' ? S.fl.o === p.at : S.fl.r === p.at;
  return [p.by === 'r' ? `Attack on ${w.n}` : `${w.n} is under attack`, `${p.by === 'r' ? neutral ? `The ${name('o')} has landed troops here too.` : `The ${name('o')} holds this world.` : neutral ? `The ${name('o')} is landing on ${w.n}. We can contest it.` : `The ${name('o')} is landing on our world.`} ${dock ? `${p.by === 'r' ? 'Their' : 'Our'} fleet is in orbit, which adds 20 troops. ` : ''}Reinforcements: ${s.r} for us, ${s.o} for them.${S.eq.length ? ` Using: ${S.eq.map(k => BONUS[k].n).join(', ')}.` : ''}`]; }
function askBattle() {
  paint(); const p = S.pend; ask(...battleText(), [['Fight', fight], [`Skip the battle (${Math.round(odds() * 100)}% to win)`, () => { resolve(Math.random() < odds()); hide(); carryOn(); }], ...(p.by === 'r' ? [['Call it off', () => { S.fl.r = p.from; S.pend = null; save(); hide(); paint(); }]] : [])]);
}
function endText() { const w = S.over === 'win'; return [w ? 'The sector is yours' : 'The war is lost', w ? `It took ${S.turn} turns. The ${name('o')} has no world left to stand on.` : `After ${S.turn} turns, the ${name('r')} has no world left to stand on.`]; }
function end() { ask(...endText(), [['New campaign', choose], ['Main menu', io.menu]]); }
function choose() { ask('New campaign', 'Choose a side. You start with three worlds, one fleet and a company of Troopers. Take every enemy world to win.', [[FACTION.c.n, () => { fresh('c'); hide(); paint(); }], [FACTION.d.n, () => { fresh('d'); hide(); paint(); }], ['Main menu', io.menu]]); }
function paint() {
  if (G.state === 'galaxy') share(); const guest = NET.guest;
  if (!S) { for (const i of ['gtop', 'gside', 'gshop', 'gnodes']) $(i).innerHTML = ''; return; } const T = $('gtop'); T.innerHTML = `<h2>Galaxy Conquest</h2><span>Turn<b>${S.turn}</b></span><span class="cr">Credits<b>${S.cr}</b></span><span>Income<b>${income('r')}</b></span><span>Worlds<b>${count('r')} to ${count('o')}</b></span>`; btn(T, 'Store', () => shop(true), 'big', busy); if (!guest) btn(T, 'New campaign', () => ask('Start over?', 'This campaign will be lost.', [['Start over', choose], ['Keep playing', () => { hide(); carryOn(); }]]), '', busy).style.marginLeft = '-24px'; btn(T, guest ? 'Leave the game' : NET.on ? 'End the game' : 'Main menu', io.menu).style.marginLeft = '-24px';
  const N = $('gnodes'); N.innerHTML = ''; WORLDS.forEach((w, i) => { const o = S.own[i] || 'n', b = btn(N, `<span>${w.n}<small style="color:${COL[o]}">${o === 'r' ? 'Ours' : o === 'o' ? 'Enemy' : 'Unclaimed'}</small>${Object.keys(marks).filter(k => marks[k] === i && NET.names[k]).map(k => `<em>${NET.names[k]} says go here</em>`).join('')}</span>`, () => { sel = i; paint(); }); b.style.left = w.x * 100 + '%'; b.style.top = w.y * 100 + '%'; b.setAttribute('aria-label', w.n); });
  const E = $('gside'), w = WORLDS[sel], o = S.own[sel], adj = near(S.fl.r).includes(sel), off = busy || !!S.pend || !!S.next; E.innerHTML = `<h3>${w.n}</h3><p>${w.d}</p><p>Battlefield: ${MAPS[FIELD(w.n)].n}<br>Pays ${w.pay} credits a turn<br>${[S.fl.r === sel && 'Our fleet is here', S.fl.o === sel && 'The enemy fleet is here'].filter(Boolean).join('<br>') || 'No fleet here'}</p>`;
  if (guest) { const on = marks[NET.slot] === sel; btn(E, on ? 'Take back suggestion' : 'Suggest this world', () => NET.ev(['gm', on ? -1 : sel]), 'big', off); const p = document.createElement('p'); p.textContent = `${boss()} commands the fleet. You can suggest worlds and buy from the store.`; E.append(p); } else if (S.fl.r === sel) btn(E, 'Hold here and end turn', () => { S.next = 'o'; S.log = 'Fleet held position.'; save(); carryOn(); }, 'big', off); else if (adj) btn(E, o === 'r' ? 'Move fleet here' : 'Attack', () => go(sel), 'big', off); else { const p = document.createElement('p'); p.textContent = 'Out of reach. Your fleet moves one lane a turn.'; E.append(p); } if (S.next === 'o') S.log || 0; const l = document.createElement('p'); l.style.color = 'var(--amb)'; l.textContent = busy || S.next === 'o' ? `${S.log} The enemy is moving…` : S.log; if (l.textContent) E.append(l);
  const W = $('gshop'); W.innerHTML = `<div class="sh"><h2>Store</h2><span>Credits <b>${S.cr}</b></span></div>`; btn(W.firstChild, 'Close', () => shop(false)); let Q; const row = (l, d) => { const h = document.createElement('p'); h.innerHTML = `<b>${l}</b> ${d}`; Q = document.createElement('div'); Q.className = 'shr'; W.append(h, Q); }; row('Soldiers', 'Unlock once. You can play as them, and they join your army.'); for (const k in UNITS) { const own = S.cls.includes(k); btn(Q, `<b>${CLS[k].n}</b><small>${CLS[k].d}</small><u>${own ? 'Unlocked' : `Unlock for ${UNITS[k]}`}</u>`, () => buy('u', k), '', own || S.cr < UNITS[k]); }
  row('Upgrades', 'They last the whole campaign.'); for (const k in UP) { const u = UP[k], l = S[k] || 0, c = u.c[l]; btn(Q, `<b>${u.n} ${['', 'I', 'II', 'III'][l]}</b><small>${u.d}</small><u>${c ? `Level ${l + 1} for ${c}` : 'Fully upgraded'}</u>`, () => buy('p', k), '', !c || S.cr < c); }
  row('Next battle only', ''); for (const k in BONUS) { const b = BONUS[k], have = S.inv[k]; btn(Q, `<b>${b.n}</b><small>${b.d}</small><u>${have ? 'Ready for next battle' : `Buy for ${b.c}`}</u>`, () => buy('b', k), have ? 'sel' : '', !!have || S.cr < b.c); if (have) Q.lastChild.style.opacity = 1; }
}
/* ---------- the picture ---------- */
function planet(w, i) { // a lit globe, drawn once
  const n = 150, C = document.createElement('canvas'); C.width = C.height = n; const g = C.getContext('2d'), im = g.createImageData(n, n), R = n / 2 - 14, [a, b, c] = w.col;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const px = (x - n / 2) / R, py = (y - n / 2) / R, r = Math.hypot(px, py), k = (y * n + x) * 4; if (r > 1) { const q = Math.max(0, 1 - (r - 1) * 5.5), l = clamp(.55 - px * .5 - py * .4, 0, 1); im.data[k] = b[0]; im.data[k + 1] = b[1]; im.data[k + 2] = b[2] * 1.1; im.data[k + 3] = q * q * l * 130; continue; } const z = Math.sqrt(1 - r * r), u = Math.atan2(px, z) / 6.283 + .5 + i * .137, v = Math.asin(py) / 3.14159 + .5, f = fbm(u, v, 7, 5, 31 + i), h = fbm(u + .3, v, 12, 4, 91 + i), m = clamp((f - .42) * 6, 0, 1), m2 = clamp((h - .58) * 9, 0, 1), l = Math.pow(clamp(px * -.62 + py * -.5 + z * .6, 0, 1), .8) * 1.15 + .025, sh = .75 + h * .5; for (let q = 0; q < 3; q++) im.data[k + q] = clamp(((a[q] * (1 - m) + b[q] * m) * (1 - m2) + c[q] * m2) * l * sh + (1 - z) ** 3 * l * 60, 0, 255); im.data[k + 3] = clamp((1 - r) * R, 0, 1) * 255; }
  g.putImageData(im, 0, 0); return C;
}
function backdrop(w, h) { const C = document.createElement('canvas'); C.width = w; C.height = h; const g = C.getContext('2d'), n = 200, q = document.createElement('canvas'); q.width = q.height = n; const z = q.getContext('2d'), im = z.createImageData(n, n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n, v = y / n, f = fbm(u, v, 3, 5, 4), e = fbm(u, v, 4, 4, 40), band = Math.exp(-Math.pow((v - .5 - (u - .5) * .3) * 3.2, 2)), d = clamp((f - .38) * 2.6, 0, 1) * band, k = (y * n + x) * 4; im.data[k] = 4 + d * (30 + e * 70); im.data[k + 1] = 7 + d * (30 + e * 24); im.data[k + 2] = 13 + d * (62 - e * 14); im.data[k + 3] = 255; } z.putImageData(im, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(q, 0, 0, w, h); for (let i = 0; i < 1100; i++) { const b = Math.random() ** 3; g.fillStyle = `rgba(${200 + rand(0, 55)},${215 + rand(0, 40)},255,${.15 + b * .8})`; const s = .5 + b * 1.4; g.fillRect(rand(0, w), rand(0, h), s, s); } return C; }
/** A fleet: one cruiser and two escorts, seen from above. */
function fleet(g, x, y, ang, f) { g.save(); g.translate(x, y); g.rotate(ang); for (const [a, b, s] of [[0, 0, 1], [-15, -13, .55], [-15, 13, .55]]) { g.save(); g.translate(a, b); g.scale(s, s); g.fillStyle = '#0a1218'; g.strokeStyle = g.shadowColor = COL[f]; g.shadowBlur = 9; g.lineWidth = 2; g.beginPath(); g.roundRect(-15, -4, 26, 8, 4); g.moveTo(16, 0); g.arc(11, 0, 5.5, 0, 7); g.roundRect(-12, -10, 11, 4, 2); g.roundRect(-12, 6, 11, 4, 2); g.fill(); g.stroke(); g.fillStyle = COL[f]; g.fillRect(-19, -2, 4, 4); g.restore(); } g.restore(); }
function draw(dt) {
  t += dt; const C = $('gmap'), w = innerWidth, h = innerHeight, r = Math.min(devicePixelRatio, 2); if (C.width !== Math.round(w * r) || C.height !== Math.round(h * r) || !stars) { C.width = Math.round(w * r); C.height = Math.round(h * r); stars = backdrop(C.width, C.height); } const g = C.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(stars, 0, 0); g.setTransform(r, 0, 0, r, 0, 0); if (!pl.length) pl = WORLDS.map(planet);
  const X = i => WORLDS[i].x * w, Y = i => WORLDS[i].y * h; g.lineWidth = 1.5; for (const [a, b] of LINKS) { const mine = S && !busy && !S.pend && !S.next && (a === S.fl.r || b === S.fl.r); g.setLineDash(mine ? [8, 7] : [2, 8]); g.lineDashOffset = mine ? (a === S.fl.r ? -1 : 1) * t * 16 : 0; g.strokeStyle = mine ? 'rgba(130,200,255,.85)' : 'rgba(190,215,215,.35)'; g.beginPath(); g.moveTo(X(a), Y(a)); g.lineTo(X(b), Y(b)); g.stroke(); } g.setLineDash([]);
  WORLDS.forEach((q, i) => { const x = X(i), y = Y(i), o = S?.own[i] || 'n', s = i === 0 || i === 6 ? 104 : 86; g.drawImage(pl[i], x - s / 2, y - s / 2, s, s); g.strokeStyle = COL[o]; g.globalAlpha = o === 'n' ? .45 : .95; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, s * .5, 0, 7); g.stroke(); g.globalAlpha = 1; if (S && i === sel) { g.strokeStyle = '#fff'; g.lineWidth = 2; for (let k = 0; k < 4; k++) { const a = t * .4 + k * Math.PI / 2; g.beginPath(); g.arc(x, y, s * .5 + 8, a, a + .5); g.stroke(); } } }); if (!S) return;
  if (anim) { anim.t += dt / 1.5; if (anim.t >= 1) { const d = anim.done; anim = null; busy = false; d(); } }
  for (const f of ['r', 'o']) { const sx = f === 'r' ? -38 : 38, p = i => [X(i) + sx, Y(i) - 62]; let [x, y] = p(S.fl[f]), an = f === 'r' === (S.side === 'c') ? 0 : Math.PI; if (anim?.f === f) { const [bx, by] = p(anim.b), u = anim.t * anim.t * (3 - 2 * anim.t); an = Math.atan2(by - y, bx - x); x += (bx - x) * u; y += (by - y) * u; } fleet(g, x, y + Math.sin(t * 1.4 + (f === 'r' ? 0 : 2)) * 2, an, f); }
}
export const galaxy = {
  init(o) { io = o; try { const q = JSON.parse(o.store.get('war', 'null')); if (q?.v === 1) { S = q; while (S.own.length < WORLDS.length) S.own.push(null); /* a campaign from before there were twelve worlds */ sel = S.fl.r; } } catch { } }, draw, resolve, mirror, share, pack, get state() { return S; }, repaint() { if (G.state === 'galaxy') paint(); },
  /** Host: a friend suggests a world or buys something. */
  asked(slot, who, e) { if (e[0] === 'gb') return buy(e[1], e[2], who); if (!S || busy || S.pend || S.next) return; if (WORLDS[e[1]]) marks[slot] = e[1]; else delete marks[slot]; if (G.state === 'galaxy') paint(); },
  open() { if (mirrored) { mirrored = false; S = own; own = null; sel = S ? S.fl.r : 0; } marks = {}; sent = ''; hide(); shop(false); anim = null; busy = false; if (!S) { paint(); return choose(); } carryOn(); }
};
