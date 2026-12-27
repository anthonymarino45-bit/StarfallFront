// What grows and lies on the ground: grass and gravel that follow the camera, rooted to the world, only where bare earth shows.
import * as THREE from 'three';
import { G, SKYU, BX, BZ, seeded } from './core.js';
/* per world: g grass [colour at the root, at the tip], d how thickly it grows, h how tall; s stone colours */
const LAND = {
  ochre: { g: [0x4a3a22, 0xa08a56], d: -.1, h: .7, s: [0x8a6a50, 0x6a564a] }, bone: { g: [0x6a5c3c, 0xb8a874], d: -.14, h: .6, s: [0xa89c84, 0x8c806c] }, scrap: { g: [0x4a3a26, 0x927848], d: -.12, h: .6, s: [0x76604f, 0x564c46] },
  moss: { g: [0x46502a, 0x76863e], d: .34, h: 1, s: [0x76766a, 0x5c5e54] }, jungle: { g: [0x2c3a1a, 0x547234], d: .3, h: 1.25, s: [0x4a4634, 0x3a3424] }, tide: { g: [0x38402a, 0x8a8a5c], d: -.1, h: 1, s: [0x807a6e, 0x60625e] },
  ice: { s: [0xc4ced8, 0x8c98a4] }, ash: { s: [0x4a4442, 0x332e2c] }, night: { g: [0x241e34, 0x5c5078], d: -.06, h: .8, s: [0x6c687c, 0x54526a] }, iron: { s: [0x5c544e, 0x463f3a] }, dawn: null, cave: { g: [0x123436, 0x3c8c88], d: -.12, h: .6, s: [0x565668, 0x444456] }
};
const M0 = 1024, U = { uCam: { value: new THREE.Vector3() }, uMask: { value: null }, uBox: { value: new THREE.Vector4(-BX, -BZ, BX * 2, BZ * 2) }, uGA: { value: new THREE.Color() }, uGB: { value: new THREE.Color() }, uGD: { value: 0 }, uGH: { value: 1 }, uSA: { value: new THREE.Color() }, uSB: { value: new THREE.Color() } };
const HEAD = `attribute vec4 iR;uniform vec3 uCam,uGA,uGB,uSA,uSB;uniform vec4 uBox;uniform sampler2D uMask;uniform float uGD,uGH,cloudT;varying vec3 vTint;
float gh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float gn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x),f.y);}
float bare(vec2 w){vec2 q=(w-uBox.xy)/uBox.zw;if(min(q.x,q.y)<.004||max(q.x,q.y)>.996)return 0.;return smoothstep(.55,.95,texture2D(uMask,q).r);}
vec2 spot(float B){return mod(iR.xy*B-uCam.xz,B)-B*.5+uCam.xz;}\n`;
function inst(geo, n, seed) { const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); const r = seeded(seed), a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = r(); g.setAttribute('iR', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n; return g; }
function mat(o, key, normal, begin) {
  const m = new THREE.MeshStandardMaterial({ roughness: .95, ...o }); m.onBeforeCompile = sh => { Object.assign(sh.uniforms, SKYU, U); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <beginnormal_vertex>', normal).replace('#include <begin_vertex>', begin); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=vTint;').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n' + (key === 'grass' ? 'normal=normalize(vNormal);' : '')); }; m.customProgramCacheKey = () => 'cover' + key; return m;
}
function tuft() { // seven bent blades
  const p = [], n = [], ix = [], r = seeded(5); for (let b = 0; b < 7; b++) { const a = b * .9 + r() * .5, ca = Math.cos(a), sa = Math.sin(a), h = .1 + r() * .2, w = .005 + r() * .004, bend = .06 + r() * .16, ox = (r() - .5) * .34, oz = (r() - .5) * .34, st = p.length / 3; for (let j = 0; j < 3; j++) { const u = j / 2, W = w * (1 - u * .8), x = bend * u * u; for (const s of j < 2 ? [-1, 1] : [0]) { p.push(ox + x * ca - s * W * sa, h * u * (1 - .12 * u), oz + x * sa + s * W * ca); n.push(0, 1, 0); } } ix.push(st, st + 1, st + 2, st + 1, st + 3, st + 2, st + 2, st + 3, st + 4); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix); return g;
}
function chip() { const g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), s = 1 + .3 * Math.sin(x * 5 + z * 3) * Math.cos(y * 4 + x); p.setXYZ(i, x * s, y * s * .7, z * s * .85); } g.deleteAttribute('uv'); g.computeVertexNormals(); return g; }
let grass, stones, rt, cam, probe;
export function initCover(scene) {
  const add = (g, m) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.receiveShadow = true; o.userData.noAO = true; scene.add(o); return o; };
  grass = add(inst(tuft(), 26000, 3), mat({ side: THREE.DoubleSide }, 'grass', 'vec3 objectNormal=normalize(vec3(sin(iR.w*6.28)*.35,1.,cos(iR.w*6.28)*.35));', `vec2 w=spot(60.);float dc=distance(w,uCam.xz),cl=smoothstep(.36,.66,gn(w*.13+11.)*.6+gn(w*.45)*.4+uGD),s=bare(w)*cl*(1.-smoothstep(20.,29.5,dc))*(.45+iR.z*1.1)*uGH;float c0=cos(iR.w*6.28),s0=sin(iR.w*6.28);vec3 q=vec3(position.x*c0-position.z*s0,position.y,position.x*s0+position.z*c0);float wind=sin(cloudT*1.9+w.x*.45+w.y*.3)+.5*sin(cloudT*4.3+w.x*1.7);q.xz+=vec2(.8,.35)*wind*.5*q.y*q.y*2.;vec2 aw=w-uCam.xz;vTint=mix(uGA,uGB,clamp(position.y*3.8,0.,1.))*(.7+.6*gh(floor(w*3.)+iR.z))*mix(vec3(1.),vec3(1.2,1.02,.75),gn(w*.2+5.)*.7);vec3 transformed=q*s+vec3(w.x,s<.02?-9.:0.,w.y);`));
  stones = add(inst(chip(), 6500, 9), mat({ roughness: .9 }, 'stone', 'float ca=cos(iR.w*6.28),sa=sin(iR.w*6.28);vec3 objectNormal=vec3(normal.x*ca-normal.z*sa,normal.y,normal.x*sa+normal.z*ca);', `vec2 w=spot(46.);float dc=distance(w,uCam.xz),cl=.25+.75*smoothstep(.4,.65,gn(w*.22+31.)),s=bare(w)*cl*(1.-smoothstep(15.,22.5,dc))*(.008+.055*iR.z*iR.z*iR.z*iR.z*iR.z);vec3 q=vec3(position.x*ca-position.z*sa,position.y,position.x*sa+position.z*ca);vTint=mix(uSA,uSB,fract(iR.w*7.))*(.75+.5*fract(iR.z*31.));vec3 transformed=q*s+vec3(w.x,s*.25-(s<.002?9.:0.),w.y);`));
  rt = new THREE.WebGLRenderTarget(M0 / 2, M0 / 2 * Math.round(BZ / BX * 8) / 8 | 0, { depthBuffer: true }); U.uMask.value = rt.texture; cam = new THREE.OrthographicCamera(-BX, BX, BZ, -BZ, .01, 8); cam.position.set(0, 4, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  probe = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying float h;void main(){vec4 p=vec4(position,1.);\n#ifdef USE_INSTANCING\np=instanceMatrix*p;\n#endif\np=modelMatrix*p;h=p.y;gl_Position=projectionMatrix*viewMatrix*p;}', fragmentShader: 'varying float h;void main(){gl_FragColor=vec4(vec3(step(h,.008)*step(-.1,h)),1.);}' });
}
/** Photographs the battlefield from above to learn where the ground is bare. */
export function surveyCover(renderer, world, id) {
  const L = LAND[id]; grass.visible = !!L?.g; stones.visible = !!L; if (!L) return; if (L.g) { U.uGA.value.set(L.g[0]); U.uGB.value.set(L.g[1]); U.uGD.value = L.d; U.uGH.value = L.h * 1.35; } U.uSA.value.set(L.s[0]); U.uSB.value.set(L.s[1]);
  const s = new THREE.Scene(), par = world.parent, au = renderer.shadowMap.needsUpdate; s.overrideMaterial = probe; s.add(world); const old = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); renderer.setRenderTarget(rt); renderer.setClearColor(0, 1); renderer.clear(); world.updateMatrixWorld(true); renderer.render(s, cam); renderer.setClearColor(cc, ca); renderer.setRenderTarget(old); renderer.shadowMap.needsUpdate = au; par.add(world);
  U.uBox.value.set(-BX, BZ, BX * 2, -BZ * 2);
}
export const updateCover = () => { const c = G.camera.position; U.uCam.value.copy(c); };
export const coverQuality = q => { if (!grass) return; grass.geometry.instanceCount = [6000, 18000, 26000][q]; stones.geometry.instanceCount = [2000, 5000, 6500][q]; };
