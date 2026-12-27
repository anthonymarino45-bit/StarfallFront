// The battlefields. South (+z) is the Compact's end, north the Directorate's. Units are metres.
import * as THREE from 'three';
import { Kit } from './kit.js';
import { MAPS, edge } from './maps.js';
import './maps2.js';
export { MAPS };
import { M } from './textures.js';
import { warship, TURRETS, SKIMS, setTurrets } from './machines.js';
import { addCol, buildNav, cols, flowField, resetWorld, BX, BZ } from './core.js';
import { PI, R, rr, rp, useKit, put, flush, TINT, rock, crystal, barrier, cargo } from './props.js';
/** The command posts of the battlefield in play. `home`: which end owns it at the start (c Compact, d Directorate). `y`: floor height. */
export const POSTS = [...MAPS[0].posts];

function ground(scene, type) {
  if (type === 'none') return;
  const n = 130, S = 720, p = [], u = [], c = [], ix = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = (i / n - .5) * S, z = (j / n - .5) * S, e = Math.max(0, Math.max(Math.abs(x) - BX - 12, Math.abs(z) - BZ - 12)), y = e <= 0 || type === 'flat' ? 0 : Math.min(1, e / 30) * (3 + 7 * (Math.sin(x * .031 + 1) * Math.sin(z * .027) + .6) + 4 * Math.sin(x * .07 + z * .05)); p.push(x, Math.max(0, y) - (type === 'low' ? .5 : 0), z); u.push(x * .28, -z * .28); c.push(.5, .49, .475); } for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); g.computeVertexNormals(); const m = new THREE.Mesh(g, M.ground); m.receiveShadow = true; scene.add(m);
}
const clearOf = (x, z, r) => { if (POSTS.some(p => Math.hypot(p.x - x, p.z - z) < 6 + r * .3)) return false; for (const c of cols) { const rx = x - c.x, rz = z - c.z, dx = Math.max(0, Math.abs(rx * c.c - rz * c.s) - c.hx), dz = Math.max(0, Math.abs(rx * c.s + rz * c.c) - c.hz); if (dx * dx + dz * dz < r * r) return false; } return true; };

const BASE = { ...TINT }; let root = null, k;
/** Builds battlefield `n` in place of any other. */
export function buildWorld(parent, n = 0, tint = {}) {
  if (root) { parent.remove(root); root.traverse(o => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); }); } resetWorld(); const W = MAPS[n], scene = root = new THREE.Group(); parent.add(root); POSTS.splice(0, 9, ...W.posts); setTurrets(W.tu); SKIMS.forEach((s, i) => { const q = i < 2 ? 1 : -1, [x, z] = W.sk[i % 2]; s.x = x * q; s.z = z * q; }); Object.assign(TINT, BASE, tint);
  k = new Kit(); useKit(k, W.seed); ground(scene, W.ground);
  for (const [x, z, w, d] of [[-BX - 3, 0, 5, BZ * 2 + 10], [BX + 3, 0, 5, BZ * 2 + 10], [0, -BZ - 3, BX * 2 + 10, 5], [0, BZ + 3, BX * 2 + 10, 5]]) addCol(x, z, w, d, 0, 14);
  edge(W.edge); W.build();
  for (const t of TURRETS) addCol(t.x, t.z, .9, .9, t.y, t.y + 1); for (const s of SKIMS) addCol(s.x, s.z, 1, 1, 0, 0);
  /* ---- the ground between ---- */
  for (const s of [0, PI]) k.at(0, 0, 0, s, () => { for (const [x, z, q] of W.crys) crystal(x, z, q); });
  let cnt = 0; for (let i = 0; i < 2600 && cnt < W.scat[3]; i++) {
    const x = rr(-BX + 4, BX - 4), z = rr(-BZ + 4, BZ - 4); if (!clearOf(x, z, 4.6) || POSTS.some(p => p.home && Math.hypot(p.x - x, p.z - z) < 24) || Math.hypot(x, z) < 9) continue; cnt++; const q = R();
    if (q < W.scat[0]) rock(x, z, rr(.9, 2), rr(.9, 1.9)); else if (q < W.scat[1]) barrier(x, z, rp([2.6, 3.2]), rr(0, 3)); else if (q < W.scat[2]) { cargo(x, z, 1.15, R() * 2); if (R() < .6) cargo(x + 1.3, z + .3, rr(.8, 1.1), R()); } else crystal(x, z, rr(.6, 1.3));
  }
  if (!W.bare) for (let i = 0; i < 1500; i++) { const x = rr(-BX, BX), z = rr(-BZ, BZ); if (!clearOf(x, z, .4)) continue; if (R() < W.quill && Math.sin(x * .06) * Math.sin(z * .05 + 2) > -.1) { const s = rr(.35, .95); put('quill', x, 0, z, s, s * rr(.7, 1.2), s, R() * 6, rp(TINT.quill)); } else { const s = rr(.05, .22); put('peb', x, 0, z, s, s * .8, s * rr(.7, 1.2), R() * 6, rp(TINT.peb)); } }
  scene.add(k.build()); flush(scene); buildNav();
  const L = { root, ships: [], smoke: W.smoke, vflow: POSTS.map(p => flowField(p.x, p.z, -1)) }; for (const [x, y, z, ry, st, s] of [[-430, 250, -560, 1.2, 'd', 1.35], [270, 310, -600, -1.1, 'c', 1.35], [560, 270, 290, 2.4, 'd', 1.35]]) { const g = warship(st); g.position.set(x, y, z); g.rotation.y = ry; g.scale.setScalar(s); scene.add(g); L.ships.push(g); }
  L.flow = POSTS.map(p => [0, 1, 2].map(l => flowField(p.x, p.z, l))); return L;
}
