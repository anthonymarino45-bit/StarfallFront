// Shared state, maths, collision world and navigation grid.
import * as THREE from 'three';
/* What each difficulty changes. dm: damage you take, aim: spread of shots at a player, ally: and at your soldiers, pace: pause between bursts, nade: between grenades, boss: kills before their champion comes, more: extra enemies, pro: how many of their troopers are elites, rest and heal: your own recovery */
const LV = { dm: [.32, .66, .85, 1.1], aim: [.052, .032, .025, .019], ally: [.04, .036, .032, .028], pace: [1.2, .88, .75, .6], nade: [1.2, .9, .7, .55], boss: [28, 18, 13, 9], more: [0, 1, 2, 3], pro: [0, .1, .25, .4], rest: [5, 6, 7, 8], heal: [.6, .6, .5, .4], skim: [.04, .027, .02, .016], gun: [.026, .019, .014, .012], big: [.05, .032, .024, .018], lock: [.2, .29, .37, .43], odds: [.12, 0, -.1, -.2] };
export const lv = k => LV[k][G.diff];
export const G = { net: {}, agents: [], time: 0, state: 'menu', diff: 1, stats: {} };
if (typeof window !== 'undefined') window.__G = G;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, l, dt) => lerp(a, b, 1 - Math.exp(-l * dt));
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = a => a[Math.floor(Math.random() * a.length)];
export const wrap = a => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
export const dampAng = (a, b, l, dt) => a + wrap(b - a) * (1 - Math.exp(-l * dt));
export const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15;
export function seeded(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/* ---------- map bounds ---------- */
export const BX = 88, BZ = 122;
/* ---------- colliders: yaw-rotated boxes in a flat grid ---------- */
export const cols = [];
const CS = 8, G0 = -160, GN = 40, cells = Array.from({ length: GN * GN }, () => []), NONE = [];
/** What is being built right now, if it can be knocked down later. */
export const TAG = { cur: null };
export function addCol(x, z, w, d, y0, y1, th = 0, o = {}) {
  const c = { x, z, hx: w / 2, hz: d / 2, y0, y1, c: Math.cos(th), s: Math.sin(th), r: Math.hypot(w, d) / 2, th, off: false, q: 0, ...o }; cols.push(c); if (TAG.cur) { c.brk = TAG.cur; TAG.cur.cols.push(c); }
  const ex = Math.abs(c.c) * c.hx + Math.abs(c.s) * c.hz + 1.6, ez = Math.abs(c.s) * c.hx + Math.abs(c.c) * c.hz + 1.6, q = v => clamp(Math.floor((v - G0) / CS), 0, GN - 1);
  for (let j = q(z - ez); j <= q(z + ez); j++) for (let i = q(x - ex); i <= q(x + ex); i++) cells[j * GN + i].push(c); return c;
}
/** Empty the collision world before building another map. */
export function resetWorld() { cols.length = 0; for (const c of cells) c.length = 0; }
const near = (x, z) => { const i = Math.floor((x - G0) / CS), j = Math.floor((z - G0) / CS); return i < 0 || j < 0 || i >= GN || j >= GN ? NONE : cells[j * GN + i]; };

const hit = { t: 0, nx: 0, ny: 0, nz: 0, c: null }; let stamp = 0;
/** Ray against the world, walking only the grid squares it crosses. Returns a shared hit object or null. */
export function ray(ox, oy, oz, dx, dy, dz, max) {
  let best = max, f = false; if (dy < -1e-6) { const t = -oy / dy; if (t > 0 && t < best) { best = t; f = true; hit.nx = 0; hit.ny = 1; hit.nz = 0; hit.c = null; } }
  const hl = Math.hypot(dx, dz); stamp++; let i = Math.floor((ox - G0) / CS), j = Math.floor((oz - G0) / CS); const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1, di = dx ? CS / Math.abs(dx) : 1e9, dj = dz ? CS / Math.abs(dz) : 1e9; let ti = dx ? ((i + (dx > 0 ? 1 : 0)) * CS + G0 - ox) / dx : 1e9, tj = dz ? ((j + (dz > 0 ? 1 : 0)) * CS + G0 - oz) / dz : 1e9, t = 0;
  while (t < best && i >= 0 && j >= 0 && i < GN && j < GN) {
    for (const c of cells[j * GN + i]) {
      if (c.q === stamp) continue; c.q = stamp; if (c.off || c.ghost) continue;
      const rx = ox - c.x, rz = oz - c.z; if (Math.abs(rx * dz - rz * dx) > c.r * hl + 1e-4) continue;
      const lx = rx * c.c - rz * c.s, lz = rx * c.s + rz * c.c, ex = dx * c.c - dz * c.s, ez = dx * c.s + dz * c.c; let t0 = -1e9, t1 = best, ax = -1, sg = 0;
      if (Math.abs(ex) < 1e-9) { if (Math.abs(lx) > c.hx) continue; } else { const a = (-c.hx - lx) / ex, b = (c.hx - lx) / ex, lo = Math.min(a, b), h2 = Math.max(a, b); if (lo > t0) { t0 = lo; ax = 0; sg = -Math.sign(ex); } if (h2 < t1) t1 = h2; if (t0 > t1) continue; }
      if (Math.abs(ez) < 1e-9) { if (Math.abs(lz) > c.hz) continue; } else { const a = (-c.hz - lz) / ez, b = (c.hz - lz) / ez, lo = Math.min(a, b), h2 = Math.max(a, b); if (lo > t0) { t0 = lo; ax = 2; sg = -Math.sign(ez); } if (h2 < t1) t1 = h2; if (t0 > t1) continue; }
      if (Math.abs(dy) < 1e-9) { if (oy < c.y0 || oy > c.y1) continue; } else { const a = (c.y0 - oy) / dy, b = (c.y1 - oy) / dy, lo = Math.min(a, b), h2 = Math.max(a, b); if (lo > t0) { t0 = lo; ax = 1; sg = -Math.sign(dy); } if (h2 < t1) t1 = h2; if (t0 > t1) continue; }
      if (t0 <= 0 || t0 >= best) continue; best = t0; f = true; hit.c = c;
      if (ax === 1) { hit.nx = 0; hit.ny = sg; hit.nz = 0; } else { const nx = ax === 0 ? sg : 0, nz = ax === 2 ? sg : 0; hit.ny = 0; hit.nx = nx * c.c + nz * c.s; hit.nz = -nx * c.s + nz * c.c; }
    }
    if (ti < tj) { t = ti; ti += di; i += si; } else { t = tj; tj += dj; j += sj; }
  }
  if (!f) return null; hit.t = best; return hit;
}
export function los(ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz); if (l < .01) return true;
  const h = ray(ax, ay, az, dx / l, dy / l, dz / l, l - .05); return !h;
}
export function moveCircle(p, r, h) {
  for (let it = 0; it < 2; it++) for (const c of near(p.x, p.z)) {
    if (c.off || c.y1 <= p.y + .46 || c.y0 >= p.y + h) continue;
    const rx = p.x - c.x, rz = p.z - c.z; const lx = rx * c.c - rz * c.s, lz = rx * c.s + rz * c.c;
    const qx = clamp(lx, -c.hx, c.hx), qz = clamp(lz, -c.hz, c.hz); let dx = lx - qx, dz = lz - qz; const dd = dx * dx + dz * dz;
    if (dd > r * r) continue; let nx, nz;
    if (dd > 1e-8) { const l = Math.sqrt(dd); nx = qx + dx / l * r; nz = qz + dz / l * r; }
    else { const px = c.hx - Math.abs(lx), pz = c.hz - Math.abs(lz); nx = lx; nz = lz; if (px < pz) nx = Math.sign(lx || 1) * (c.hx + r); else nz = Math.sign(lz || 1) * (c.hz + r); }
    p.x = c.x + nx * c.c + nz * c.s; p.z = c.z - nx * c.s + nz * c.c;
  }
  p.x = clamp(p.x, -BX, BX); p.z = clamp(p.z, -BZ, BZ);
}
export function groundAt(x, y, z) {
  let g = 0;
  for (const c of near(x, z)) { if (c.off || c.ghost || c.y1 > y + .5 || c.y1 <= g) continue; const rx = x - c.x, rz = z - c.z; const lx = rx * c.c - rz * c.s, lz = rx * c.s + rz * c.c; if (Math.abs(lx) < c.hx + .15 && Math.abs(lz) < c.hz + .15) g = c.y1; }
  return g;
}
/* ---------- navigation: 1 m squares, each with a floor height so ramps and decks work ---------- */
export const NX = -BX - 4, NZ = -BZ - 4, NW = BX * 2 + 8, NH = BZ * 2 + 8;
export const nav = new Uint8Array(NW * NH), navH = new Float32Array(NW * NH); const wideNav = new Uint8Array(NW * NH), STEP = .47;
const inside = (c, x, z, g) => { const rx = x - c.x, rz = z - c.z, dx = Math.max(0, Math.abs(rx * c.c - rz * c.s) - c.hx), dz = Math.max(0, Math.abs(rx * c.s + rz * c.c) - c.hz); return dx * dx + dz * dz <= g * g; };
const linked = (k, n) => nav[n] === 1 && Math.abs(navH[k] - navH[n]) < STEP;
/** Floor height of a square, or -1 if nobody can stand there. */
function probe(k) { const x = NX + (k % NW) + .5, z = NZ + Math.floor(k / NW) + .5, l = near(x, z); if (Math.abs(x) >= BX - .6 || Math.abs(z) >= BZ - .6) return -1; let h = 0; for (const c of l) if (c.walk && !c.off && c.y1 > h && inside(c, x, z, .02)) h = c.y1; for (const c of l) if (!c.off && c.y1 > h + .5 && c.y0 < h + 1.6 && inside(c, x, z, .4)) return -1; return h; }
/** Something came down here: open the ground it stood on. flows: distance fields to carry on into it. */
export function patchNav(x, z, r, flows) {
  const i0 = clamp(Math.floor(x - r - NX), 2, NW - 3), i1 = clamp(Math.ceil(x + r - NX), 2, NW - 3), j0 = clamp(Math.floor(z - r - NZ), 2, NH - 3), j1 = clamp(Math.ceil(z + r - NZ), 2, NH - 3), fresh = []; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * NW + i; if (nav[k]) continue; const h = probe(k); if (h >= 0) { navH[k] = h; fresh.push(k); } }
  for (let go = true; go;) { go = false; for (const k of fresh) if (!nav[k]) { for (const n of [k - 1, k + 1, k - NW, k + NW]) if (linked(k, n)) { if (!nav[k]) { nav[k] = 1; go = true; } for (const F of flows) if (F[n] + 1.4 < F[k]) F[k] = F[n] + 1.4; } } }
  for (let j = j0 - 1; j <= j1 + 1; j++) for (let i = i0 - 1; i <= i1 + 1; i++) { const k = j * NW + i; let ok = nav[k]; for (const d of [1, -1, NW, -NW, NW + 1, NW - 1, 1 - NW, -1 - NW]) if (ok && !linked(k, k + d)) ok = 0; wideNav[k] = ok; }
  const X0 = NX + i0 - 1, X1 = NX + i1 + 2, Z0 = NZ + j0 - 1, Z1 = NZ + j1 + 2; for (const [b, l] of buckets) if (l.some(q => q.x > X0 && q.x < X1 && q.z > Z0 && q.z < Z1)) buckets.set(b, l.filter(q => !(q.x > X0 && q.x < X1 && q.z > Z0 && q.z < Z1)));
  for (let j = j0 - 1; j <= j1 + 1; j++) for (let i = i0 - 1; i <= i1 + 1; i++) { const k = j * NW + i; if (nav[k] && (!nav[k - 1] || !nav[k + 1] || !nav[k - NW] || !nav[k + NW])) { const x = cx(k), z = cz(k), b = bk(x, z); if (Math.abs(x) > BX - 2 || Math.abs(z) > BZ - 2) continue; (buckets.get(b) || buckets.set(b, []).get(b)).push({ x, z, y: navH[k] }); } }
}
export function buildNav() {
  for (let j = 0; j < NH; j++) for (let i = 0; i < NW; i++) {
    const k = j * NW + i, h = probe(k); nav[k] = h < 0 ? 0 : 1; navH[k] = Math.max(0, h);
  }
  const s = cell(0, 70), q = [s], seen = new Uint8Array(NW * NH); seen[s] = 1; // keep only what can be reached on foot
  while (q.length) { const k = q.pop(); for (const n of [k - 1, k + 1, k - NW, k + NW]) if (!seen[n] && linked(k, n)) { seen[n] = 1; q.push(n); } }
  nav.set(seen); buildCover(); for (let k = NW; k < NW * (NH - 1); k++) { let ok = nav[k]; for (const d of [1, -1, NW, -NW, NW + 1, NW - 1, 1 - NW, -1 - NW]) if (ok && !linked(k, k + d)) ok = 0; wideNav[k] = ok; }
}
export const cell = (x, z) => clamp(Math.floor(z - NZ), 0, NH - 1) * NW + clamp(Math.floor(x - NX), 0, NW - 1);
export const isFree = (x, z) => nav[cell(x, z)] === 1, floorAt = (x, z) => navH[cell(x, z)];
const cx = k => NX + (k % NW) + .5, cz = k => NZ + Math.floor(k / NW) + .5;
export function nearestFree(x, z) {
  if (isFree(x, z)) return { x, z }; let b = null, bd = 1e9;
  for (let r = 1; r < 14 && !b; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; if (isFree(x + i, z + j)) { const dd = i * i + j * j; if (dd < bd) { bd = dd; const k = cell(x + i, z + j); b = { x: cx(k), z: cz(k) }; } } }
  return b || { x, z };
}
const N = NW * NH, gS = new Float32Array(N), from = new Int32Array(N), mark = new Uint32Array(N), closed = new Uint32Array(N); let run = 0;
const heapK = new Int32Array(N * 4), heapF = new Float32Array(N * 4);
export function walkLine(ax, az, bx, bz) {
  const l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l / .4), px = -(bz - az) / (l || 1) * .3, pz = (bx - ax) / (l || 1) * .3; let h = floorAt(ax, az);
  for (let i = 0; i <= n; i++) { const t = n ? i / n : 0, x = lerp(ax, bx, t), z = lerp(az, bz, t); if (!isFree(x + px, z + pz) || !isFree(x - px, z - pz)) return false; const q = floorAt(x, z); if (Math.abs(q - h) > STEP) return false; h = q; } return true;
}
/* Cover spots, bucketed into 8 m squares */
const CB = 8, buckets = new Map(), bk = (x, z) => Math.floor((x + 400) / CB) * 1000 + Math.floor((z + 400) / CB);
function buildCover() { buckets.clear(); for (let j = 1; j < NH - 1; j++) for (let i = 1; i < NW - 1; i++) { const k = j * NW + i; if (nav[k] && (!nav[k - 1] || !nav[k + 1] || !nav[k - NW] || !nav[k + NW])) { const x = cx(k), z = cz(k), b = bk(x, z); if (Math.abs(x) > BX - 2 || Math.abs(z) > BZ - 2) continue; (buckets.get(b) || buckets.set(b, []).get(b)).push({ x, z, y: navH[k] }); } } }
export function coverNear(x, z, r) { const out = []; for (let a = x - r; a < x + r + CB; a += CB) for (let b = z - r; b < z + r + CB; b += CB) { const l = buckets.get(bk(a, b)); if (l) for (const q of l) if (Math.hypot(q.x - x, q.z - z) <= r) out.push(q); } return out; }
export function findPath(ax, az, bx, bz, danger) {
  const A = nearestFree(ax, az), B = nearestFree(bx, bz), s = cell(A.x, A.z), e = cell(B.x, B.z); run++;
  let hn = 0; const ei = e % NW, ej = Math.floor(e / NW);
  const H = k => { const i = Math.abs(k % NW - ei), j = Math.abs(Math.floor(k / NW) - ej); return Math.max(i, j) + .414 * Math.min(i, j); };
  const push = (k, f) => { let i = hn++; while (i) { const p = (i - 1) >> 1; if (heapF[p] <= f) break; heapF[i] = heapF[p]; heapK[i] = heapK[p]; i = p; } heapF[i] = f; heapK[i] = k; };
  const pop = () => { const r = heapK[0], f = heapF[--hn], k = heapK[hn]; let i = 0; for (; ;) { let c = i * 2 + 1; if (c >= hn) break; if (c + 1 < hn && heapF[c + 1] < heapF[c]) c++; if (heapF[c] >= f) break; heapF[i] = heapF[c]; heapK[i] = heapK[c]; i = c; } heapF[i] = f; heapK[i] = k; return r; };
  gS[s] = 0; mark[s] = run; from[s] = -1; push(s, H(s));
  while (hn) {
    const k = pop(); if (k === e) break; if (closed[k] === run) continue; closed[k] = run;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue; const n = k + dj * NW + di; if (!linked(k, n)) continue; if (di && dj && (!linked(k, k + di) || !linked(k, k + dj * NW))) continue;
      const st = di && dj ? 1.414 : 1, g = gS[k] + st * (danger ? 1 + danger(cx(n), cz(n)) : 1); if (mark[n] === run && gS[n] <= g) continue; mark[n] = run; gS[n] = g; from[n] = k; push(n, g + H(n));
    }
  }
  if (mark[e] !== run) return null;
  const pts = []; for (let k = e; k !== -1; k = from[k]) pts.push({ x: cx(k), z: cz(k) }); pts.reverse(); pts[pts.length - 1] = { x: B.x, z: B.z };
  const out = []; let i = 0; while (i < pts.length - 1) { let j = Math.min(pts.length - 1, i + 14); while (j > i + 1 && !walkLine(pts[i].x, pts[i].z, pts[j].x, pts[j].z)) j--; out.push(pts[j]); i = j; }
  if (!out.length) out.push({ x: B.x, z: B.z }); return out;
}

/* Flow fields: walking distance from everywhere to one place, so long marches cost nothing. Lanes differ in which ground they favour, so groups spread out. */
/** lane -1: room for a skimmer. */
export function flowField(x, z, lane) {
  const D = new Float32Array(N).fill(1e9), n = nearestFree(x, z), s = cell(n.x, n.z), B = []; const cost = k => { if (lane < 0) return 1; const a = Math.cos(cx(k) * [.06, .03, -.05][lane] + cz(k) * [.015, .05, .035][lane]); /* even in x,z: both ends get the same lanes */ return 1.45 + a * .75; };
  const put = (k, d) => { const b = Math.floor(d); (B[b] ||= []).push(k); D[k] = d; }; put(s, 0);
  for (let b = 0; b < B.length; b++) for (let q = 0; B[b] && q < B[b].length; q++) { const k = B[b][q]; if (Math.floor(D[k]) !== b) continue; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const m = k + dj * NW + di; if (!linked(k, m) || (di && dj && (!linked(k, k + di) || !linked(k, k + dj * NW)))) continue; const d = D[k] + (di && dj ? 1.414 : 1) * cost(m); if (lane < 0 && !wideNav[m] && d > 9) continue; if (d < D[m] - .001) put(m, d); } }
  return D;
}
export const flowDist = (F, x, z) => F[cell(x, z)];
/** Up to len metres of route down a flow field, as waypoints. */
export function flowPath(F, x, z, len) {
  const A = nearestFree(x, z); let k = cell(A.x, A.z); const pts = [{ x: A.x, z: A.z }]; for (let i = 0; i < len; i++) { let b = -1, bd = F[k]; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const m = k + dj * NW + di; if ((!di && !dj) || !linked(k, m) || (di && dj && (!linked(k, k + di) || !linked(k, k + dj * NW))) || F[m] >= bd) continue; bd = F[m]; b = m; } if (b < 0) break; k = b; pts.push({ x: cx(k), z: cz(k) }); }
  const out = []; let i = 0; while (i < pts.length - 1) { let j = Math.min(pts.length - 1, i + 12); while (j > i + 1 && !walkLine(pts[i].x, pts[i].z, pts[j].x, pts[j].z)) j--; out.push(pts[j]); i = j; } return out.length ? out : null;
}

/** Drifting cloud shadow, shared by every lit material. */
export const SKYU = { cloudT: { value: 0 }, cloudK: { value: 1 } };
