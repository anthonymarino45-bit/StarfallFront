// Storms that roll in mid-battle: sand, snow, thunder, falling stars and cave-ins.
import * as THREE from 'three';
import { G, V, clamp, lerp, rand, ray, groundAt, BX, BZ } from './core.js';
import { hurt, explode } from './agents.js';
import { fx } from './fx.js';
import { sfx } from './audio.js';
import { hud } from './hud.js';
import { arc } from './powers.js';
/* fog: thickness added, sun: light left, vis: how far soldiers can see, vel/len/al: the streaks on the wind */
const K = {
  sand: { n: 'Sandstorm', s: 'Nobody can see far. Get in close', fog: .05, sun: .4, hemi: .8, sky: .95, vis: .4, wind: 1, vel: [24, -1.2, 6], len: .9, al: .3, gust: 14 },
  snow: { n: 'Blizzard', s: 'Nobody can see far. Get in close', fog: .042, sun: .4, hemi: .85, sky: .95, vis: .4, wind: .9, vel: [12, -5, 3], len: .16, al: .85, gust: 8 },
  rain: { n: 'Thunderstorm', s: 'When the ground sparks, run: lightning is coming', fog: .008, sun: .25, hemi: .55, sky: .85, vis: .75, wind: .6, vel: [4, -27, 2], len: .8, al: .28, bolt: 1 },
  star: { n: 'Meteor shower', s: 'Keep moving and watch the sky', fog: 0, sun: .75, hemi: .85, sky: .25, vis: 1, wind: .25, fall: 1 },
  rock: { n: 'Cave-in', s: 'The ceiling is coming down. Keep moving', fog: .01, sun: .8, hemi: .85, sky: .2, vis: .8, wind: .3, fall: 2 }
};
const OF = { ochre: 'sand', bone: 'sand', scrap: 'sand', iron: 'sand', ice: 'snow', moss: 'rain', jungle: 'rain', tide: 'rain', ash: 'star', night: 'star', dawn: 'star', cave: 'rock' };
let k = null, st = 0, t = 0, w = 0, next = 0, hit = 0, flash = 0, streak, rocks = [], bolts = [], roofT = 0, roof = 1, rm, base = null, seen = 0; const col = new THREE.Color(), tmp = V();
function build() {
  const n = 1500, p = new Float32Array(n * 6), e = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const a = [Math.random(), Math.random(), Math.random()]; p.set(a, i * 6); p.set(a, i * 6 + 3); e[i * 2 + 1] = 1; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('e', new THREE.BufferAttribute(e, 1));
  streak = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: { value: V() }, o: { value: V() }, d: { value: V() }, col: { value: new THREE.Color() }, al: { value: 0 } }, vertexShader: 'attribute float e;uniform vec3 c,o,d;varying float a;void main(){vec3 B=vec3(34.,20.,34.);vec3 p=mod(position*B+o-c,B)-B*.5+c;vec3 q=abs(p-c)/(B*.5);a=(1.-smoothstep(.7,1.,max(q.x,max(q.y,q.z))))*(1.-e*.8);gl_Position=projectionMatrix*viewMatrix*vec4(p-d*e,1.);}', fragmentShader: 'uniform vec3 col;uniform float al;varying float a;void main(){gl_FragColor=vec4(col,a*al);}' })); streak.frustumCulled = false; streak.renderOrder = 4; streak.visible = false; streak.userData.o = V(); G.scene.add(streak);
  rm = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: .95, emissive: 0xff5a18, emissiveIntensity: 0 }); const rg = new THREE.IcosahedronGeometry(.8, 1), q = rg.attributes.position; for (let i = 0; i < q.count; i++) { const s = 1 + Math.sin(q.getX(i) * 7 + q.getY(i) * 5) * .16 + Math.sin(q.getZ(i) * 9) * .1; q.setXYZ(i, q.getX(i) * s, q.getY(i) * s, q.getZ(i) * s); } rg.computeVertexNormals(); for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(rg, rm); m.visible = false; m.castShadow = true; G.scene.add(m); rocks.push({ m }); }
}
/** The look of this world with no weather on it. */
export function setBase(sun, hemi, sky, rays, T) { const f = G.scene.fog; base = { sun, hemi, u: sky.material.uniforms, rays, si: sun.intensity, hi: hemi.intensity, fd: f.density, fc: f.color.clone(), rk: rays.k, T, sky: f.color.clone() }; }
function apply() {
  if (!base) return; const f = G.scene.fog, q = k || K.star, b = base, dust = k === K.sand ? col.setRGB(...b.T.fx.d).multiplyScalar(.45) : k === K.snow ? col.set(0xa8b6c2) : k === K.rain ? col.set(0x3c464c) : col.copy(b.fc).multiplyScalar(.6); f.density = b.fd + q.fog * w; f.color.copy(b.fc).lerp(dust, q.fog ? w : 0); b.sun.intensity = b.si * lerp(1, q.sun, w) + flash * 2; b.hemi.intensity = b.hi * lerp(1, q.hemi, w) + flash * 3; b.rays.k = b.rk * (1 - w * (q.fog ? .95 : .4)); b.u.wK.value = w * q.sky; b.u.wC.value.set(dust.r, dust.g, dust.b).multiplyScalar(1 + flash * 3); G.vis = lerp(1, q.vis, w);
}
export function resetWeather() { if (!base) return; if (!streak) build(); k = null; st = 0; w = flash = 0; t = 0; apply(); next = rand(60, 100); bolts.length = 0; if (streak) streak.visible = false; for (const r of rocks) { r.on = 0; r.m.visible = false; } sfx.wind(0); }
/** Where the sky should strike: usually somewhere the player will see it. */
function spot() { const P = G.player, c = Math.random() < .6 && P ? P.pos : (G.agents.length ? G.agents[Math.floor(rand(0, G.agents.length))].pos : { x: 0, z: 0 }), a = rand(0, 6.3), r = c === P?.pos ? rand(4, 30) : rand(0, 8), x = clamp(c.x + Math.sin(a) * r, -BX + 4, BX - 4), z = clamp(c.z + Math.cos(a) * r, -BZ + 4, BZ - 4); return { x, z, y: groundAt(x, 40, z) }; }
function thunder(s) {
  const { x, y, z } = s, h = 70, ox = x + rand(-14, 14), oz = z + rand(-14, 14); for (let i = 0; i < 3; i++) arc(ox, y + h, oz, x, y, z, [3, 4, 6], i ? .06 : .16, .34, .06); for (let i = 0; i < 5; i++) { const a = rand(0, 6.3); arc(x, y + .2, z, x + Math.sin(a) * 4, y + .1, z + Math.cos(a) * 4, [1.4, 2.2, 5], .04, .3); } fx.ring(x, y, z, 0x9cc8ff, .5); fx.flash(x, y + .6, z, 5, 'c'); fx.light(tmp.set(x, y + 2, z), 500, 0xbcd8ff); for (let i = 0; i < 8; i++) fx.dust(x + rand(-1, 1), y + .2, z + rand(-1, 1)); flash = 1; sfx.thunder(s, 1); const d = G.camera.position.distanceTo(tmp); fx.shake = Math.max(fx.shake, clamp(1 - d / 40, 0, .8));
  for (const a of [...G.agents]) if (a.alive && Math.abs(a.pos.y - y) < 4 && Math.hypot(a.pos.x - x, a.pos.z - z) < 4) { hurt(a, 130, null, false); a.stunT = G.time + .8; } G.breakBlast?.(x, z, 3, 220, null); G.onBlast?.(x, z, 4, 160, null);
}
export function updateWeather(dt) {
  if (!base || !G.battle?.on) return; if (!streak) build(); t += dt; flash = Math.max(0, flash - dt * 5);
  if (G.net.guest) { } else if (st === 0 && t > next) { st = 1; t = 0; k = K[OF[base.T.id] || 'sand']; hud.banner(k.n + ' coming', k.s); sfx.horn(); } else if (st === 1 && t > 8) { st = 2; t = 0; next = rand(40, 55); hit = 1; } else if (st === 2 && t > next) { st = 3; t = 0; } else if (st === 3 && t > 9) { st = 0; t = 0; next = rand(70, 120); k = null; }
  const go = st === 1 ? Math.max(0, t - 2) / 6 : st === 2 ? 1 : st === 3 ? 1 - t / 9 : 0; w = go * go * (3 - 2 * go); if (!k && !flash && seen === w) return; seen = w; apply(); sfx.wind(k ? k.wind * w : 0); if (!k) { streak.visible = false; return; }
  const c = G.camera.position; if (k.vel) { if ((roofT -= dt) < 0) { roofT = .25; seen = -1; roof = ray(c.x, c.y, c.z, .12, .99, .06, 14) ? .12 : 1; } const U = streak.material.uniforms; streak.visible = w > .02; tmp.set(...k.vel); streak.userData.o.addScaledVector(tmp, dt); const o = streak.userData.o; o.set(o.x % 34, o.y % 20, o.z % 34); U.o.value.copy(o); U.c.value.copy(c); U.d.value.copy(tmp).normalize().multiplyScalar(k.len); U.al.value += (k.al * w * roof - U.al.value) * Math.min(1, dt * 5); if (k === K.sand) U.col.value.setRGB(...base.T.fx.d); else U.col.value.set(k === K.snow ? 0xeef4fa : 0x9cb4c4);
    if (k.gust && Math.random() < dt * k.gust * w) fx.gust(c.x - rand(5, 22), c.y + rand(-1.5, 3), c.z + rand(-18, 18), k === K.snow ? [.85, .9, .95] : base.T.fx.d); } else streak.visible = false;
  if (st === 2 && !G.net.guest && (hit -= dt) < 0) {
    if (k.bolt) { hit = rand(2, 5); const s = spot(); bolts.push({ ...s, t: 1.1 }); if (G.net.host) G.net.ev(['wb', s]); } if (k.fall) { hit = rand(.7, 1.9); const r = rocks.find(q => !q.on); if (r) { const s = spot(), T = k.fall === 1 ? 1.7 : 1.3, H = k.fall === 1 ? 75 : 24; const q = { T, x: s.x, y: s.y, z: s.z, ox: k.fall === 1 ? rand(25, 45) : rand(-1, 1), oz: k.fall === 1 ? rand(-20, 20) : 0, H, fire: k.fall === 1 }; netRock(q); if (G.net.host) G.net.ev(['wr', q]); } }
  }
  for (let i = bolts.length - 1; i >= 0; i--) { const b = bolts[i]; b.t -= dt; if (Math.random() < dt * 16) { const a = rand(0, 6.3), r = rand(1, 3); arc(b.x, b.y + .1, b.z, b.x + Math.sin(a) * r, b.y + rand(.1, 1.4), b.z + Math.cos(a) * r, [1.2, 2, 4.5], .02, .12); if (Math.random() < .3) sfx.zap(b); } if (b.t <= 0) { bolts.splice(i, 1); thunder(b); } }
  for (const r of rocks) if (r.on) { r.t += dt; const u = r.t / r.T, v = 1 - (r.fire ? u : u * u), x = r.x + r.ox * v, y = r.y + r.H * v, z = r.z + r.oz * v; r.m.position.set(x, y, z); r.m.rotation.set(r.t * 4, r.t * 3, 0); if (r.fire) { fx.trail(x, y, z); fx.trail(x + r.ox * .012, y + r.H * .012, z + r.oz * .012); fx.flash(x, y, z, 3.4, 'd'); } else if (Math.random() < dt * 30) fx.dust(r.x + rand(-1, 1), y, r.z + rand(-1, 1)); if (Math.random() < dt * 14) { const a = rand(0, 6.3); fx.flash(r.x + Math.sin(a) * 2, r.y + .15, r.z + Math.cos(a) * 2, .5, 'd'); } if (u >= 1) { r.on = 0; r.m.visible = false; if (r.fire) explode(r.x, r.y + .3, r.z, 6, 150, null, 1.5); else { sfx.crumble(r, 1); explode(r.x, r.y + .3, r.z, 3.8, 120, null, .5); for (let i = 0; i < 12; i++) fx.dust(r.x + rand(-1.5, 1.5), r.y + .3, r.z + rand(-1.5, 1.5)); } } }
}
/** Playing together: the host's sky is everybody's sky. */
export const netStrike = s => bolts.push({ ...s, t: 1.1 });
export function netRock(o) { const r = rocks.find(q => !q.on); if (!r) return; Object.assign(r, { on: 1, t: 0 }, o); r.m.visible = true; r.m.scale.setScalar(r.fire ? rand(.9, 1.5) : rand(1, 1.6)); rm.emissiveIntensity = r.fire ? 2.4 : 0; }
export const packWeather = () => [st, Math.round(t * 10) / 10, k ? Object.keys(K).find(q => K[q] === k) : 0];
export function netWeather([s, T, n]) { if (s === 1 && st !== 1 && K[n]) hud.banner(K[n].n + ' coming', K[n].s); if (s !== st || Math.abs(T - t) > 1) t = T; st = s; k = K[n] || null; }
/** For testing. */
G.storm = id => { k = null; OF[base.T.id] = id || OF[base.T.id]; st = 0; t = 1e3; };
