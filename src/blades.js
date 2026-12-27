// Blade work: the attack moves, as keyframes, and the ribbon of light a swing leaves behind.
import * as THREE from 'three';
import { G, clamp, lerp } from './core.js';
/* k: [time 0..1, grip x y z (chest space, right-handed), blade direction x y z, chest turn, chest bow]; hit: when it lands; spin, flip: whole-body turns [from, to]; reach, arc: what it hits */
export const MOVES = [
  { dur: .4, hit: .48, reach: 3.4, arc: .1, dmg: 1, k: [[0, -.22, .5, .24, -.5, .75, -.2, -.5, 0], [.26, -.28, .6, .1, -.45, .6, -.65, -1, -.15], [.44, -.06, .46, .4, -.35, .5, .8, -.1, .1], [.6, .2, .22, .34, .85, -.3, .45, .8, .25], [1, .2, .16, .27, .85, -.55, -.1, .9, .2]] },
  { dur: .38, hit: .5, reach: 3.4, arc: .1, dmg: 1, k: [[0, .2, .16, .27, .85, -.55, -.1, .9, .2], [.28, .22, .14, .22, .85, -.45, -.4, 1.1, .25], [.48, 0, .34, .42, .25, .1, 1, 0, .05], [.64, -.25, .52, .3, -.85, .5, .3, -.8, -.1], [1, -.28, .56, .18, -.7, .65, -.4, -.9, -.1]] },
  { dur: .56, hit: .4, reach: 3.8, arc: -2, dmg: 1.15, spin: [.12, .82], k: [[0, -.28, .5, .18, -.7, .5, -.4, -.8, 0], [.15, -.2, .4, .34, -.75, .1, .6, -.5, .15], [.85, -.12, .36, .38, -.7, 0, .7, -.2, .15], [1, -.16, .4, .34, -.4, .7, .5, 0, 0]] },
  { dur: .84, hit: .72, reach: 4.4, arc: -.1, dmg: 2, flip: [.04, .56], k: [[0, -.12, .5, .3, -.2, .9, .2, 0, -.1], [.2, -.03, .66, .2, 0, .8, -.6, 0, .1], [.58, -.02, .76, .12, 0, .5, -.86, 0, -.35], [.68, 0, .56, .4, 0, .6, .8, 0, .2], [.76, 0, .2, .42, 0, -.4, .9, 0, .65], [1, 0, .2, .4, 0, -.35, .9, 0, .5]] },
  { dur: 1.1, hit: 9, twirl: 1, k: [[0, -.26, .34, .36, -.2, .9, .3, -.15, 0], [1, -.26, .34, .36, -.2, .9, .3, -.15, 0]] }
];
const ez = t => t * t * (3 - 2 * t), P = new THREE.Vector3(), Dv = new THREE.Vector3(), BASE = new THREE.Vector3(0, .707, .707), BQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 4), Q = new THREE.Quaternion();
/** Poses the sword (and turns the body) for the move under way. Returns {spin, flip}. */
const body = { spin: 0, flip: 0 };
export function slash(c, w, spine, H) {
  body.spin = body.flip = 0; const m = MOVES[c.mv]; if (!m || !(c.swing > 0)) { c.mv = null; return body; } const t = 1 - c.swing, K = m.k; let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const a = K[i], b = K[i + 1], u = ez(clamp((t - a[0]) / (b[0] - a[0]), 0, 1)), v = j => lerp(a[j], b[j], u), on = Math.min(1, t * m.dur / .05) * Math.min(1, (1 - t) / .14);
  P.set(v(1) * H, v(2), v(3)); if (m.twirl) { const r = t * 12.566; Dv.set(-.25 * H, Math.cos(r), Math.sin(r)); } else Dv.set(v(4) * H, v(5), v(6)); Dv.normalize(); Q.setFromUnitVectors(BASE, Dv).multiply(BQ); w.position.lerp(P, on); w.quaternion.slerp(Q, on); spine.rotation.y += v(7) * H * on; spine.rotation.x += v(8) * on;
  const g = r => r ? ez(clamp((t - r[0]) / (r[1] - r[0]), 0, 1)) * Math.PI * 2 : 0; body.spin = g(m.spin) * H; body.flip = g(m.flip); return body;
}
/* ---------- the ribbon ---------- */
const N = 64, LIFE = .24, pool = [], live = new Map(), o = new THREE.Vector3(), d = new THREE.Vector3(); let mat;
function ribbon() {
  mat ||= new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }); const g = new THREE.BufferGeometry(), ix = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 9), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 9), 3)); for (let i = 0; i < N - 1; i++) { const a = i * 3; ix.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4); } g.setIndex(ix); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.userData.noAO = true; m.renderOrder = 4; return { m, s: [] };
}
const RGB = { c: [.25, 1, 2.2], d: [2.4, .55, .12] };
export function updateBlades(dt) {
  for (const a of G.agents || []) { const c = a.ch; if (!a.alive || !WT[c.wt] || !(c.swing > 0)) continue; let r = live.get(c); if (!r) { r = pool.pop() || ribbon(); r.s.length = 0; r.col = RGB[G.side[a.fac]] || RGB.c; live.set(c, r); G.scene.add(r.m); }
    c.wep.updateWorldMatrix(true, false); o.set(0, 0, .13).applyMatrix4(c.wep.matrixWorld); d.set(0, 0, 1.18).applyMatrix4(c.wep.matrixWorld).sub(o); const L = d.length(), q = r.s[0]; if (q && q.age < .06 && o.distanceTo(q.o) < 1.5) { const n = Math.min(5, Math.ceil(d.angleTo(q.d) / .12)); for (let i = 1; i < n; i++) { const u = i / n; r.s.unshift({ o: q.o.clone().lerp(o, u), d: q.d.clone().lerp(d, u).setLength(L), age: dt * (1 - u) }); } } r.s.unshift({ o: o.clone(), d: d.clone(), age: 0 }); }
  for (const [c, r] of live) {
    for (const s of r.s) s.age += dt; while (r.s.length && (r.s.length > N || r.s[r.s.length - 1].age > LIFE)) r.s.pop(); if (r.s.length < 2 && !(c.swing > 0)) { G.scene.remove(r.m); live.delete(c); pool.push(r); continue; }
    const p = r.m.geometry.attributes.position, k = r.m.geometry.attributes.color, n = r.s.length; for (let i = 0; i < N; i++) { const s = r.s[Math.min(i, n - 1)], f = !s || i >= n ? 0 : Math.max(0, 1 - s.age / LIFE) ** 1.6; if (!s) continue; [[.15, .04], [.78, .3], [1, 1]].forEach(([e, b], j) => { p.setXYZ(i * 3 + j, s.o.x + s.d.x * e, s.o.y + s.d.y * e, s.o.z + s.d.z * e); k.setXYZ(i * 3 + j, r.col[0] * f * b, r.col[1] * f * b, r.col[2] * f * b); }); } p.needsUpdate = k.needsUpdate = true; r.m.geometry.setDrawRange(0, Math.max(0, n - 1) * 12);
  }
}
const WT = { glaive: 1, glaived: 1 };
