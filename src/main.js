// Starfall Front: boot, rendering, post-processing, menus and main loop.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { G, clamp, rand, flowDist, isFree, SKYU } from './core.js';
import { buildMaterials, installHaze, LOOK, M } from './textures.js';
import { THEMES } from './themes.js';
import { galaxy } from './galaxy.js';
import { buildWorld, POSTS, MAPS } from './world.js';
import { Char, CHAR_KINDS, GUNS, weaponMesh } from './char.js';
import { CLS, FACTION, WEP, updateBolts, updateNades } from './agents.js';
import { B, startBattle, clearBattle, updateBattle, spawnPlayer, canSpawn, resetPosts } from './battle.js';
import { startMachines, updateMachines, dismount } from './machines.js';
import { updateAgent } from './ai.js';
import { bindInput, updatePlayer, updateCamera, resetCam, letGo, cam } from './player.js';
import { updateBlades } from './blades.js';
import { initCover, coverQuality, surveyCover, updateCover } from './cover.js';
import { updatePowers, drawArcs } from './powers.js';
import { setBase, updateWeather } from './weather.js';
import { fx } from './fx.js';
import { sfx } from './audio.js';
import { hud, drawMap, mapAt } from './hud.js';
import './net.js';
const N = G.net, $ = id => document.getElementById(id);
const rv = new THREE.Vector3(); const rays0 = { k: 0 }; let rays, renderer, hemi, pmrem, groundE, war = null, at = {}, envs = {}, composer, gtao, grade, sun, sky, cast = [], fno = 0, slow = 0, menuT = 0, quality = 1, acc = 0, frames = 0, pr = 1, endT = 0, won = false, mapT = 0;
const pick = { map: 0, side: 'c', cls: 'rifle', post: 0 };
const SUN = new THREE.Vector3(-.72, .4, .3).normalize(), store = { get(k, d) { try { return localStorage.getItem('sff_' + k) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('sff_' + k, v); } catch { } } };
G.camYaw = () => cam.yaw;

/** Draws the scene once into an antialiased buffer whose depth is shared with the ambient-occlusion pass. */
class ScenePass extends Pass {
  constructor(scene, camera) { super(); this.s = scene; this.c = camera; this.rt = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(8, 8, THREE.UnsignedIntType) }); this.q = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: this.rt.texture }, opacity: { value: 1 } }, vertexShader: CopyShader.vertexShader, fragmentShader: CopyShader.fragmentShader, depthTest: false, depthWrite: false })); }
  setSize(w, h) { this.rt.setSize(w, h); }
  render(r, write) { r.setRenderTarget(this.rt); r.clear(); r.render(this.s, this.c); r.setRenderTarget(this.renderToScreen ? null : write); this.q.render(r); }
}
/** Compile every shader and upload every model up front, so nothing stalls mid-fight. */
function warm() {
  const tmp = new THREE.Group(), was = [], chars = CHAR_KINDS().map(k => new Char(k)); for (const c of chars) tmp.add(c.root); for (const g of GUNS()) tmp.add(weaponMesh(g)); tmp.position.set(0, -60, 0); G.scene.add(tmp);
  G.scene.traverse(o => { was.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; }); for (const l of ['hi', 'mid', 'lo']) { for (const c of chars) c.mesh.geometry = c.gg[l]; fno = 0; render(); } for (const [o, v, f] of was) { o.visible = v; o.frustumCulled = f; }
  G.scene.remove(tmp); for (const c of chars) c.mesh.skeleton.dispose(); fno = 0;
}
const SKY = `varying vec3 d;uniform vec3 s;uniform float t,pR,pK,cS,wK;uniform vec3 wC;uniform vec3 cA,cB,cC,cD,cG,cP,cQ,cN,cL;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}float fb(vec2 p){float a=.5,r=0.;for(int i=0;i<5;i++){r+=a*n(p);p=p*2.03+7.;a*=.5;}return r;}
void main(){vec3 v=normalize(d);float y=max(v.y,0.);float m=max(dot(v,s),0.);
vec3 c=mix(cA,cB,smoothstep(0.,.22,y));c=mix(c,cC,smoothstep(.12,.5,y));c=mix(c,cD,smoothstep(.4,1.,y));
c+=cG*pow(m,5.)*.42+(cG*.6+.4)*pow(m,50.)*.7*cS;
vec2 sq=v.xz/(.25+y)*75.;vec2 si=floor(sq);float st=step(.986,h(si))*smoothstep(.16,.0,length(fract(sq)-.5))*smoothstep(.25,.75,y)*(1.+cN.b*6.);c+=st*vec3(.8,.9,1.)*(.4+.6*h(si+3.));
float neb=fb(v.xz/(y+.35)*2.2+9.);c+=cN*smoothstep(.5,.85,neb)*smoothstep(.15,.6,y);
/* the ringed giant */
vec3 P=normalize(vec3(.42,.36,-.84)),X=normalize(cross(vec3(0.,1.,0.),P)),Y=cross(P,X);float sa=.34,R=pR;vec2 q=vec2(dot(v,X),dot(v,Y))/R;q=vec2(q.x*cos(sa)-q.y*sin(sa),q.x*sin(sa)+q.y*cos(sa));float fr=step(0.,dot(v,P)),pr=length(q);
vec2 rq=vec2(q.x,q.y/.24);float rr=length(rq),ring=smoothstep(1.32,1.4,rr)*(1.-smoothstep(2.1,2.2,rr))*(.35+.65*n(vec2(rr*26.,1.)))*(1.-.8*smoothstep(.04,.0,abs(rr-1.78)))*fr*pK;
float disc=(1.-smoothstep(.985,1.,pr))*fr;vec3 pn=vec3(q,sqrt(max(0.,1.-pr*pr)));vec3 sl=normalize(vec3(-.72,.1,.42));float li=smoothstep(-.12,.75,dot(pn,sl));float bn=q.y*7.+fb(vec2(q.x*1.6/(.4+pn.z),q.y*9.))*1.1;vec3 pc=mix(cP,cQ,.5+.5*sin(bn*2.4));pc=mix(pc,cP*1.1+.05,smoothstep(.5,.9,n(vec2(bn*1.7,3.))));pc*=li*1.05;pc*=1.-.5*smoothstep(.14,.0,abs(q.y+.16+pn.z*.05))*li;
vec3 hz=c;c=mix(c,pc*.85+c*.5,disc*.92);c+=vec3(.5,.6,.7)*pow(max(0.,1.-abs(pr-1.)*9.),2.)*.12*li*fr;float rs=1.-.85*step(pr,1.)*step(q.y,0.)*0.;float behind=step(0.,q.y)*step(pr,1.);c=mix(c,cP*.75+hz*.3,ring*(1.-behind)*.62*rs);
/* thin high cloud */
vec2 cq=v.xz/(y+.14)*.9+t*.004;vec2 c1=cq*vec2(1.1,1.5)+fb(cq*.6)*.5;float k=fb(c1),k2=fb(c1+normalize(s.xz)*.16),cl=smoothstep(.44,.74,k)*smoothstep(.015,.14,y)*(1.-smoothstep(.6,.95,y)),li2=clamp(.5+(k-k2)*3.2,0.,1.);float wisp=smoothstep(.5,.9,fb(cq*vec2(.5,2.4)+20.))*smoothstep(.03,.2,y)*.3;vec3 sh2=mix(cB,cA,.35)*.62,lt=mix(cB*1.05,cL,.45+.55*pow(m*.5+.5,2.));vec3 cc=mix(sh2,lt,li2*(1.-.45*smoothstep(.6,.85,k)));c=mix(c,lt,wisp);c=mix(c,cc,cl*.8);
float sd=smoothstep(.9986,.9992,m);c+=(cG*.4+.6)*sd*12.*cS;c=mix(c,wC,wK);gl_FragColor=vec4(c,1.);}`;
function boot() {
  const canvas = $('c'); renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.15; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  installHaze(SUN); const scene = G.scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0x9c8d80, .0034); G.camera = new THREE.PerspectiveCamera(62, 1, .1, 1200);
  sky = new THREE.Mesh(new THREE.SphereGeometry(560, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { s: { value: SUN }, t: { value: 0 }, wK: { value: 0 }, wC: { value: new THREE.Vector3() }, ...Object.fromEntries(Object.keys(THEMES.ochre.sky).map(k => [k, { value: Array.isArray(THEMES.ochre.sky[k]) ? new THREE.Vector3() : 0 }])) }, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: SKY })); sky.renderOrder = -5; scene.add(sky);
  scene.add(hemi = new THREE.HemisphereLight()); sun = new THREE.DirectionalLight(); sun.castShadow = true; const q = sun.shadow.camera; q.left = q.bottom = -44; q.right = q.top = 44; q.near = 10; q.far = 200; sun.shadow.bias = -.0004; sun.shadow.normalBias = .035; sun.shadow.radius = 1.6; scene.add(sun, sun.target);
  buildMaterials(); G.side = { r: 'c', o: 'd' }; G.nades = []; G.drops = []; fx.init(scene); initCover(scene); loadWorld(0, 'ochre');
  const rt = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer: false }); composer = new EffectComposer(renderer, rt); const sp = new ScenePass(scene, G.camera); composer.addPass(sp); scene.matrixWorldAutoUpdate = false; renderer.shadowMap.autoUpdate = false; gtao = new GTAOPass(scene, G.camera, 8, 8, { depthTexture: sp.rt.depthTexture }); const gs = gtao.setSize; gtao.setSize = function (w, h) { const k = quality > 1 ? .75 : .5; gs.call(this, Math.ceil(w * k), Math.ceil(h * k)); }; gtao.updateGtaoMaterial({ radius: .9, distanceExponent: 1.3, thickness: 1.2, scale: 1.3, samples: 12 }); gtao.blendIntensity = 1; gtao._overrideVisibility = function () { this.scene.traverse(o => { if (o.visible && (o.isPoints || o.isLine || o.userData.noAO)) { o.visible = false; this._visibilityCache.push(o); } }); }; composer.addPass(gtao); rays = new ShaderPass({ uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, sp: { value: new THREE.Vector2() }, k: { value: 0 }, asp: { value: 1.6 }, col: { value: new THREE.Color() } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `uniform sampler2D tDiffuse,tDepth;uniform vec2 sp;uniform float k,asp;uniform vec3 col;varying vec2 u;
float sk(vec2 q){return step(.99999,texture2D(tDepth,q).x)*step(0.,q.x)*step(q.x,1.)*step(0.,q.y)*step(q.y,1.);}
void main(){vec4 c=texture2D(tDiffuse,u);vec2 a=vec2(asp,1.);vec2 d=(sp-u)*.94/16.;vec2 q=u+d*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));float s=0.,w=1.,t=0.;for(int i=0;i<16;i++){s+=sk(q)*w;t+=w;w*=.95;q+=d;}s/=t;float l=length((u-sp)*a);float own=sk(u);
c.rgb+=col*s*k*(exp(-l*2.6)*.75+exp(-l*9.)*.5)*(1.-.75*own);
float v=(sk(sp)+sk(sp+vec2(.006,0.))+sk(sp-vec2(.006,0.))+sk(sp+vec2(0.,.01)))*.25;if(v>0.){vec2 ax=vec2(.5)-sp;for(int i=0;i<4;i++){float f=float(i);vec2 p=sp+ax*(.7+f*.5);float r=.025+.03*mod(f*1.7,2.);float m=length((u-p)*a)/r;c.rgb+=mix(col,vec3(.3,.7,1.),f*.28)*v*k*.05*(1.-smoothstep(.8,1.,min(m,2.)))*(.35+.65*min(m,1.));}}
gl_FragColor=vec4(min(max(c.rgb,0.),60.),1.);}` }); rays.uniforms.tDepth.value = sp.rt.depthTexture; composer.addPass(rays); G.rays = rays; composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), .36, .62, 1.1)); composer.addPass(new OutputPass());
  grade = new ShaderPass({ uniforms: { tDiffuse: { value: null }, t: { value: 0 }, dm: { value: 0 }, px: { value: new THREE.Vector2(1, 1) }, lo: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `uniform sampler2D tDiffuse;uniform float t,dm,lo;uniform vec2 px;varying vec2 u;float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2))+t)*43758.5);}void main(){vec3 c=texture2D(tDiffuse,u).rgb;vec3 bl=(texture2D(tDiffuse,u+vec2(px.x,0.)).rgb+texture2D(tDiffuse,u-vec2(px.x,0.)).rgb+texture2D(tDiffuse,u+vec2(0.,px.y)).rgb+texture2D(tDiffuse,u-vec2(0.,px.y)).rgb)*.25;c=clamp(c+clamp((c-bl)*.45,-.08,.08),0.,1.);float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,mix(1.16,.25,lo));c=mix(c,c*c*(3.-2.*c),.85);c*=mix(vec3(.97,1.0,1.03),vec3(1.015,1.0,.98),smoothstep(0.,.7,l));vec2 q=u-.5;float v=dot(q,q);c*=1.-v*.38;c=mix(c,vec3(.45,.04,.01),clamp(v*1.5*dm+v*lo*.6,0.,.85));c+=(h(u)-.5)*.018;gl_FragColor=vec4(c,1.);}` }); composer.addPass(grade);
  bindInput(canvas); addEventListener('resize', size); menus(); setQuality(+store.get('q', 1)); size(); lineup(); warm(); $('load').style.display = 'none'; show('menu'); requestAnimationFrame(loop);
}
/** Takes some of the colour out. */
function calm(c, k) { const l = c.r * .3 + c.g * .59 + c.b * .11; c.r += (l - c.r) * k; c.g += (l - c.g) * k; c.b += (l - c.b) * k; }
/** Builds battlefield n under theme t (does nothing if that is already there). */
function loadWorld(n, t) {
  if (at.n === n && at.t === t && !G.wrecked) return; resetWreck(); at = { n, t }; const T = THEMES[t]; T.id = G.themeId = t; const scene = G.scene, u = sky.material.uniforms; clearBattle(); for (const k in T.sky) { if (Array.isArray(T.sky[k])) u[k].value.set(...T.sky[k]); else u[k].value = T.sky[k]; } for (const k in T.ground) { if (Array.isArray(T.ground[k])) LOOK[k].value.set(...T.ground[k]); else LOOK[k].value = T.ground[k]; }
  LOOK.uWet.value = T.ground.uWet || 0; scene.fog.color.set(T.fog[0]); scene.fog.density = T.fog[1] * (t === 'cave' ? 1.25 : .78); hemi.color.set(T.hemi[0]); hemi.groundColor.set(T.hemi[1]); hemi.intensity = T.hemi[2] * .74; sun.color.set(T.sun[0]); sun.intensity = T.sun[1] * 1.18; renderer.toneMappingExposure = T.exp * (t === 'cave' ? 1.05 : 1.38); calm(hemi.color, .55); calm(hemi.groundColor, .45); calm(scene.fog.color, .5); calm(sun.color, t === 'night' || t === 'ash' ? .5 : .22); for (const q of ['cA', 'cB', 'cC', 'cG', 'cL']) { const v = u[q].value, l = v.x * .3 + v.y * .59 + v.z * .11; v.lerp(new THREE.Vector3(l, l, l), .25); } M.crystal.emissive.set(T.cryE); fx.th = T.fx; SKYU.cloudK.value = Math.min(1, T.sky.cS) * (T.sky.cL[0] > .15 ? 1 : 0); rays0.k = T.sky.cS * (T.sky.cL[0] > .15 ? 1 : .25); setBase(sun, hemi, sky, rays0, T);
  if (!envs[t]) { const pm = pmrem ||= new THREE.PMREMGenerator(renderer), es = new THREE.Scene(), gr = new THREE.Mesh(new THREE.CircleGeometry(400, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: T.env })); gr.position.y = -3; const sc = sky.clone(); sc.position.set(0, 0, 0); es.add(sc, gr); envs[t] = pm.fromScene(es, 0, .1, 900).texture; } scene.environment = envs[t];
  resetPosts(); G.level = buildWorld(scene, n, T.tint); surveyCover(renderer, G.level.root, t); hud.newMap(); fx.clearEmitters(); for (const e of [...G.level.smoke, [120, 8, -150, { rate: 1.2, size: 6 }], [-140, 8, 60, { rate: 1.2, size: 6 }]]) fx.emitter(...e); startMachines(); fno = 0;
}
/** Same, but with a loading notice if it takes a moment. */
function travel(n, t, name, then) { if (at.n === n && at.t === t && !G.wrecked) return then(); const l = $('load'); l.textContent = 'Dropping onto ' + name + '…'; l.style.display = ''; G.state = 'load'; setTimeout(() => { loadWorld(n, t); l.style.display = 'none'; then(); }, 60); }
/** Soldiers standing on the title screen. */
function lineup() {
  const L = [['c_rifle2', 'rifle', -1.35, 66.4, .5], ['c_heavy', 'rep', -.3, 65.2, .15], ['c_eng', 'scatter', .9, 64.6, -.1], ['d_rifle', 'rifle', 2.5, 64.9, .05], ['d_heavy', 'launcher', 3.6, 65.6, -.2], ['d_sniper', 'sniper', 4.6, 66.7, -.45]];
  for (const [k, w, x, z, y] of L) { const c = new Char(k); c.setWeapon(w); c.root.position.set(x, 0, z); c.root.rotation.y = y; G.scene.add(c.root); cast.push(c); }
}
function size() { const w = innerWidth, h = innerHeight; G.camera.aspect = w / h; G.camera.updateProjectionMatrix(); renderer.setPixelRatio(pr); renderer.setSize(w, h, false); composer.setPixelRatio(pr); composer.setSize(w, h); grade.uniforms.px.value.set(1 / (w * pr), 1 / (h * pr)); }
function setQuality(q) { quality = q; coverQuality(q); store.set('q', q); B.size = [12, 18, 24][q]; gtao.enabled = q >= 1; pr = Math.min(devicePixelRatio, [.75, 1.25, 2][q]); const s = [1024, 3072, 4096][q]; if (sun.shadow.mapSize.x !== s) { sun.shadow.mapSize.set(s, s); sun.shadow.map?.dispose(); sun.shadow.map = null; } document.querySelectorAll('[data-q]').forEach(b => b.classList.toggle('sel', +b.dataset.q === q)); size(); }
G.lock = () => { const c = $('c'); try { const r = c.requestPointerLock({ unadjustedMovement: true }); r?.catch?.(() => { try { const z = c.requestPointerLock(); z?.catch?.(() => G.noLock = true); } catch { G.noLock = true; } }); } catch { G.noLock = true; } };
function show(id) { G.menu = id === 'pause' && N.on; for (const s of ['menu', 'coop', 'galaxy', 'pause', 'spawn', 'end']) $(s).classList.toggle('on', s === id); $('hud').classList.toggle('on', !id); for (const c of cast) c.root.visible = id === 'menu' || id === 'coop'; room(id); }
G.pause = () => { $('bquit').textContent = war ? 'Star map' : 'Main menu'; if (N.on) $('bquit').textContent = N.host ? 'End the game' : 'Leave the game'; $('brestart').style.display = N.guest ? 'none' : ''; $('ptitle').textContent = N.on ? 'The battle goes on' : 'Paused'; if (G.state !== 'play') return; if (N.on) letGo(); else G.state = 'pause'; show('pause'); document.exitPointerLock?.(); };
function resume() { if (N.on && G.state !== 'play') return show(null); G.state = 'play'; show(null); G.lock(); }
function quit() { if (N.on) { N.leave(); G.diff = clamp(+store.get('d', 1) || 0, 0, 3); } clearBattle(); hud.clear(); document.exitPointerLock?.(); if (war) return starmap(); menu(); }
function menu() { loadWorld(0, MAPS[0].theme); G.state = 'menu'; show('menu'); }
function starmap() { G.state = 'galaxy'; show('galaxy'); galaxy.open(); }
/* ---------- playing together ---------- */
function coop(msg = '') { sfx.init(); if (G.state !== 'menu') { clearBattle(); hud.clear(); loadWorld(0, MAPS[0].theme); G.state = 'menu'; } war = null; show('coop'); $('cname').value ||= store.get('name', ''); say(msg); }
const say = (t, bad = 1) => { $('cmsg').textContent = t; $('cmsg').classList.toggle('bad', !!bad); }, busy = v => { for (const i of ['chost', 'cjoin', 'cname', 'ccode']) $(i).disabled = v; }, called = () => { const n = $('cname').value.trim(); store.set('name', n); return n; };
async function host() { sfx.init(); sfx.ui(); busy(true); say('Opening a room…', 0); try { await N.open(called()); busy(false); war = null; pick.side = store.get('side', 'c'); begin(); } catch (e) { busy(false); say(e.message); } }
async function join() { sfx.init(); sfx.ui(); busy(true); say('Looking for the battle…', 0); try { await N.join($('ccode').value, called()); if (!B.on && G.state === 'menu') say(`You are in. ${N.names[1] || 'The host'} is choosing the battlefield…`, 0); room('coop'); } catch (e) { busy(false); say(e.message); } }
/** The card with the code and who is here. */
function room(id) { if (id !== undefined) room.id = id; id = room.id; const e = $('room'), on = N.on && !!id; e.classList.toggle('on', on); if (!on) return; const at = { spawn: 'stitle', coop: 'cmsg', pause: 'ptitle', end: 'ewait' }[id]; if (!at) return e.classList.remove('on'); $(at).after(e); $('rcode').textContent = N.code; const l = $('rlist'); l.innerHTML = ''; for (const k in N.names) { const i = document.createElement('li'); i.textContent = N.names[k] + (+k === N.slot ? ' (you)' : +k === 1 ? ' (host)' : ''); l.append(i); } $('rhint').textContent = Object.keys(N.names).length > 3 ? 'The room is full.' : 'Friends choose Play together and type this code. They can join at any time.'; }
N.hooks.room = () => room(); N.hooks.step = dt => step(dt); N.hooks.left = m => { G.diff = clamp(+store.get('d', 1) || 0, 0, 3); document.exitPointerLock?.(); busy(false); if (G.state === 'load') return setTimeout(() => N.hooks.left(m), 300); coop(m); };
N.hooks.wait = () => { document.exitPointerLock?.(); coop(); say(`${N.names[1] || 'The host'} is choosing the next battlefield…`, 0); };
N.hooks.start = o => { G.diff = o.diff; war = null; pick.map = clamp(o.map | 0, 0, MAPS.length - 1); pick.side = o.side === 'd' ? 'd' : 'c'; clearBattle(); hud.clear(); const m = MAPS[pick.map]; travel(pick.map, m.theme, m.n, () => { if (!N.guest) return; busy(false); startBattle(pick.side, { net: 1 }); drawArcs(0); G.killer = null; pick.post = -1; spawnScreen(); N.ready(); }); };
function single() { war = null; pick.side = store.get('side', 'c'); begin(); }
/* ---------- spawn screen ---------- */
function begin() { sfx.init(); if (N.host && B.on) N.halt(); clearBattle(); hud.clear(); const n = war ? war.map : pick.map, t = war ? war.theme : MAPS[n].theme; if (war) pick.side = war.side; if (B.classes = war?.classes || null) if (!B.classes.includes(pick.cls)) pick.cls = 'rifle'; travel(n, t, war ? war.name : MAPS[n].n, () => { clearBattle(); startMachines(); G.side = { r: pick.side, o: pick.side === 'c' ? 'd' : 'c' }; preview(); pick.post = -1; spawnScreen(); }); }
function preview() { B.posts = POSTS.map(p => ({ ...p, own: p.home ? p.home === pick.side ? 'r' : 'o' : null, cap: 0 })); }
function spawnScreen() {
  G.state = 'spawn'; hud.toggleMap(false); $('scope').classList.remove('on'); show('spawn'); document.exitPointerLock?.(); const first = !B.on, fresh = N.guest && !G.player; $('stitle').textContent = fresh ? `Battle for ${MAPS[pick.map].n}` : first ? war ? `Battle for ${war.name}` : 'Choose your side' : 'Redeploy'; $('stk').style.display = first ? 'none' : ''; $('facs').style.display = $('maps').style.display = first && !war ? '' : 'none'; $('snote').textContent = first ? 'Stand near a command post to capture it. Holding more posts than the enemy drains their reinforcements.' : G.killer ? G.killer.beast ? `Killed by the ${G.killer.name}.` : `Killed by ${G.killer.name}, ${FACTION[G.side[G.killer.fac]].n}.` : ''; $('sback').textContent = N.on ? N.host ? 'End the game' : 'Leave the game' : war ? 'Star map' : 'Main menu';
  const cards = (el, o, cur, fn) => { el.innerHTML = ''; for (const [k, h] of o) { const b = document.createElement('button'); b.innerHTML = h; b.classList.toggle('sel', k === cur); b.onclick = () => { sfx.ui(); fn(k); for (const x of el.children) x.classList.toggle('sel', x === b); }; el.append(b); } };
  cards($('maps'), MAPS.map((m, i) => [i, `<b>${m.w}</b><small>${m.n}</small>`]), pick.map, k => { pick.map = k; begin(); });
  cards($('facs'), [['c', '<b>Meridian Compact</b><small>Settlers and traders. Blue-grey armour, cyan bolts.</small>'], ['d', '<b>Ossuran Directorate</b><small>The mining fleet. Bronze armour, orange bolts.</small>']], pick.side, k => { pick.side = k; store.set('side', k); G.side = { r: k, o: k === 'c' ? 'd' : 'c' }; preview(); pick.post = -1; points(); });
  cards($('classes'), Object.entries(CLS).filter(q => !q[1].hero).map(([k, c]) => [k, `<b>${c.n}</b><small>${c.d}</small><u>${c.w.map(w => WEP[w].n).join(', ')}</u>`]), pick.cls, k => { pick.cls = k; store.set('cls', k); }); if (B.classes) Object.keys(CLS).filter(k => !CLS[k].hero).forEach((k, i) => { const b = $('classes').children[i]; if (!B.classes.includes(k)) { b.disabled = true; b.querySelector('u').textContent = 'Not unlocked: buy it on the star map'; } }); points();
}
function points() {
  const E = $('pts2'), ok = B.posts.filter(p => canSpawn(p)); if (!ok.some(p => p.i === pick.post)) pick.post = ok.length ? (ok.slice().sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0]).i : -1; const sig = B.posts.map(p => (p.own || 'n') + (canSpawn(p) ? 1 : 0)).join() + pick.post + G.side.r + at.n; $('bdeploy').disabled = pick.post < 0; if (E._s === sig) return; E._s = sig; E.innerHTML = '';
  for (const p of B.posts) { const [u, v] = mapAt(p.x, p.z), b = document.createElement('button'), s = document.createElement('span'); b.className = 'pt ' + (p.own || 'n') + (p.i === pick.post ? ' sel' : ''); b.innerHTML = `<i>${p.l}</i>`; b.title = p.n; b.disabled = !canSpawn(p); b.onclick = () => { pick.post = p.i; sfx.ui(); points(); }; for (const e of [b, s]) { e.style.left = u * 100 + '%'; e.style.top = v * 100 + '%'; } s.textContent = p.n; E.append(b, s); }
}
function deploy() {
  if (pick.post < 0) return; const first = !B.on; if (first) { if (N.guest) return; startBattle(pick.side, war || undefined); if (N.host) N.begin(pick.map); hud.clear(); drawArcs(0); renderer.setRenderTarget(composer.passes[0].rt); renderer.compile(G.scene, G.camera); renderer.setRenderTarget(null); } const pt = B.posts[pick.post]; if (!canSpawn(pt)) { points(); return; } const p = spawnPlayer(pick.cls, pick.post); N.spawned(p); resetCam(Math.atan2(-p.pos.x * .6, p.pos.z > 0 ? -1 : 1) || (p.pos.z > 0 ? Math.PI : 0)); const tg = B.posts.filter(q => q.own !== 'r').sort((a, b) => Math.hypot(a.x - p.pos.x, a.z - p.pos.z) - Math.hypot(b.x - p.pos.x, b.z - p.pos.z))[0]; if (tg) cam.yaw = p.yaw = Math.atan2(tg.x - p.pos.x, tg.z - p.pos.z);
  G.state = 'play'; show(null); G.lock(); sfx.deploy(); if (first) { hud.banner(war ? war.name : MAPS[at.n].n, `${FACTION[G.side.r].n}: take the command posts`); setTimeout(() => G.state === 'play' && hud.hint('Follow a letter marker and stand inside its ring to capture it'), 5200); }
}
G.onPlayerDeath = () => { G.state = 'dead'; hud.prompt(null); hud.toggleMap(false); sfx.fanfare(true); setTimeout(() => { if (G.state === 'dead') spawnScreen(); }, 2300); };
G.onEnd = w => {
  N.ended?.(w, B.why); $('bagain').style.display = N.guest ? 'none' : ''; $('ewait').textContent = N.guest ? 'Waiting for the host to start the next battle…' : ''; if (war) galaxy.resolve(w); $('bagain').textContent = war ? 'To the star map' : 'Fight again'; $('bmenu').style.display = war ? 'none' : '';
  won = w; G.state = 'end'; endT = 0; if (G.player?.on) dismount(G.player); sfx.fanfare(!w); hud.clear(); $('hud').classList.remove('on'); $('spawn').classList.remove('on'); document.exitPointerLock?.(); const t = Math.floor(G.time), s = G.stats; $('etitle').textContent = w ? 'Victory' : 'Defeat'; $('esub').textContent = w ? B.why === 'posts' ? 'Every command post is ours. The battlefield is taken.' : `The ${FACTION[G.side.o].n} has no one left to send. The field is ours.` : B.why === 'posts' ? 'We lost every command post. The field is gone.' : 'Our reinforcements are spent. The battle is lost.';
  $('stats').innerHTML = [['Battle time', `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`], ['Score', s.pts], ['Kills', s.kills], ['Headshots', s.heads], ['Posts captured', s.caps], ['Deaths', s.deaths], ['Reinforcements left', `${Math.ceil(B.t.r)} to ${Math.ceil(B.t.o)}`]].map(a => `<div><span>${a[0]}</span><b>${a[1]}</b></div>`).join(''); setTimeout(() => { if (G.state === 'end') show('end'); }, 3200);
};
function menus() {
  pick.side = store.get('side', 'c'); pick.cls = CLS[store.get('cls', 'rifle')] && !CLS[store.get('cls', 'rifle')].hero ? store.get('cls', 'rifle') : 'rifle'; $('bplay').onclick = single; $('brestart').onclick = begin; $('bagain').onclick = () => war ? quit() : begin(); $('bgal').onclick = () => { sfx.init(); sfx.ui(); starmap(); }; galaxy.init({ store, fight: o => { war = o; begin(); }, menu: () => { war = null; menu(); } }); $('bresume').onclick = resume; $('bquit').onclick = $('bmenu').onclick = $('sback').onclick = quit; $('bdeploy').onclick = deploy; $('bclass').onclick = () => { const p = G.player; if (p.on) dismount(p); p.alive = false; p.deadT = G.time; p.hp = 0; G.killer = null; if (N.guest) N.ev(['x']); spawnScreen(); };
  $('bcoop').onclick = () => { sfx.init(); sfx.ui(); coop(); }; $('chost').onclick = host; $('cjoin').onclick = join; $('cback').onclick = () => { busy(false); quit(); }; $('ccode').oninput = e => e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); $('ccode').onkeydown = e => { if (e.key === 'Enter') join(); }; $('rcopy').onclick = () => { navigator.clipboard?.writeText(N.code).then(() => { $('rcopy').textContent = 'Copied'; setTimeout(() => $('rcopy').textContent = 'Copy', 1500); }, () => { }); };
  document.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { G.diff = +b.dataset.d; store.set('d', G.diff); dnote(); document.querySelectorAll('[data-d]').forEach(x => x.classList.toggle('sel', x === b)); sfx.init(); sfx.ui(); }); G.diff = clamp(+store.get('d', 1) || 0, 0, 3); document.querySelector(`[data-d="${G.diff}"]`).classList.add('sel'); dnote();
  document.querySelectorAll('[data-q]').forEach(b => b.onclick = () => setQuality(+b.dataset.q)); const bind = (id, k, d, fn) => document.querySelectorAll('.' + id).forEach(e => { e.value = store.get(k, d); fn(+e.value); e.oninput = () => { fn(+e.value); store.set(k, e.value); }; }); bind('sens', 's', 1, v => cam.sens = v); bind('vol', 'v', 1, v => sfx.volume(v)); bind('mus', 'm', .5, v => sfx.music(v));
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && G.state === 'play' && !G.noLock) G.pause(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) G.pause(); });
}
export function step(dt) {
  N.pump(); if (N.on) G.stop = 0; if (G.stop > 0) { G.stop -= dt; dt *= .1; } // a beat of slow motion when a big blow lands
  if (G.state === 'galaxy') { galaxy.draw(dt); sfx.tick(); return; } if (G.state === 'load') return;
  sky.material.uniforms.t.value += dt; SKYU.cloudT.value += dt; const S = G.state, c = G.camera; for (const s of G.level.ships) s.translateZ(dt * .6);
  if (S === 'play' || S === 'dead' || S === 'end' || (S === 'spawn' && B.on)) { G.time += dt; if (S !== 'end') N.shared(G.player?.pos, () => updatePlayer(dt)); else if (G.player?.alive) { G.player.vel.set(0, 0, 0); G.player.ch.root.visible = true; G.player.ch.pose({ vx: 0, vz: 0 }, dt); } for (const a of G.agents) if (!a.isPlayer) { if (a.puppet) N.puppet(a, dt); else if (!N.host) updateAgent(a, dt); else if (!N.held(a, dt)) N.shared(a.pos, () => updateAgent(a, dt)); } if (G.agents.some(a => a.gone)) G.agents = G.agents.filter(a => !a.gone || a.isPlayer); updateBolts(dt); updateNades(dt); updateMachines(dt); if (N.on) { N[N.host ? 'apply' : 'show'] = true; updateWreck(dt); N.apply = N.show = false; } else updateWreck(dt); updateWeather(dt); updateBattle(dt);  } else if (S === 'menu') { G.time += dt; updateMachines(dt); for (const q of cast) q.pose({ vx: 0, vz: 0, hy: Math.sin(G.time * .3 + q.ph) * .3 }, dt); }
  menuT += dt; if (S === 'menu') { c.fov = 40; c.position.set(-1.6 + Math.sin(menuT * .12) * .5, 1.5, 72.2); c.lookAt(-.2, 1.55, 60); c.updateProjectionMatrix(); } else if (S === 'spawn') { const a = menuT * .03; c.fov = 52; c.position.set(Math.sin(a) * 95, 52, Math.cos(a) * 95); c.lookAt(0, 0, 0); c.updateProjectionMatrix(); $('str').textContent = Math.ceil(B.t.r); $('sto').textContent = Math.ceil(B.t.o); if ((mapT += dt) > .12) { mapT = 0; drawMap($('smap'), 2); if (G.state === 'spawn') points(); } } else if (S === 'end') { endT += dt; const p = G.player?.pos || { x: 0, y: 0, z: 0 }, a = endT * .12 + cam.yaw; c.fov = 50; c.position.set(p.x - Math.sin(a) * (5 + endT), 3 + endT * .9, p.z - Math.cos(a) * (5 + endT)); c.lookAt(p.x, 1.5, p.z); c.updateProjectionMatrix(); } else if (G.player) updateCamera(dt);
  const f = S === 'menu' ? { x: 0, z: 66 } : S === 'spawn' ? { x: 0, z: 0 } : G.player?.pos || c.position, g = 88 / sun.shadow.mapSize.x * 8, x = Math.round(f.x / g) * g, z = Math.round(f.z / g) * g; sun.target.position.set(x, 0, z); sun.position.set(x, 0, z).addScaledVector(SUN, 100); sky.position.copy(c.position); updateCover();
  if (S !== 'pause') { updateBlades(dt); updatePowers(dt); fx.update(dt, innerHeight * pr / (2 * Math.tan(c.fov * Math.PI / 360))); if (Math.random() < dt * 1.2) { const s = G.level.ships[Math.floor(rand(0, 3))].position; fx.flash(s.x + rand(-50, 50), s.y + rand(-14, 14), s.z + rand(-50, 50), rand(6, 16), Math.random() < .5 ? 'c' : 'd'); } } if (S === 'play' || S === 'dead') hud.update(dt); grade.uniforms.t.value = (grade.uniforms.t.value + dt) % 10; grade.uniforms.dm.value = S === 'play' || S === 'dead' ? hud.dmg : 0; grade.uniforms.lo.value = S === 'dead' ? 1 : S === 'play' ? clamp((30 - G.player.hp) / 30, 0, 1) * .7 : 0; sfx.tick(); N.update(dt);
}
import { bring, resetWreck, updateWreck } from './wreck.js';
import { BRK } from './props.js';
G.brk = BRK; G.bring = bring;
export const render = () => { if (G.state === 'galaxy' || G.state === 'load') return; updateCover(); G.scene.updateMatrixWorld(); { const c = G.camera; rv.copy(SUN).multiplyScalar(300).add(c.position).project(c); const f = c.getWorldDirection(new THREE.Vector3()).dot(SUN); rays.enabled = quality > 0 && f > .15 && rays0.k > 0; if (rays.enabled) { const U = rays.uniforms; U.sp.value.set(rv.x * .5 + .5, rv.y * .5 + .5); U.k.value = rays0.k * clamp((f - .15) * 2.2, 0, 1) * .42; U.asp.value = c.aspect; U.col.value.copy(sun.color); } } if (!(fno++ & 1)) renderer.shadowMap.needsUpdate = true; composer.render(); };
let lastT = 0; function loop(t) {
  requestAnimationFrame(loop); const raw = (t - lastT) / 1000 || .016, dt = Math.min(.05, raw); lastT = t; if (G.manual) return; step(dt); render();
  if (G.state !== 'play' || raw > .4 || G.menu) { acc = frames = 0; return; } acc += raw; frames++; if (acc < 1.5) return;
  const fps = G.fps = frames / acc; acc = frames = 0; slow = fps < 52 ? slow + 1 : 0; if (slow < 2) return; slow = 0; // two slow spells in a row: ease off the resolution, then the occlusion, then the head count
  if (pr > .7) { pr = Math.max(.7, pr - .15); size(); fno = 0; } else if (gtao.enabled && fps < 45) gtao.enabled = false; else if (B.size > 10 && fps < 40) B.size--;
}
G.dbg = { step, render, begin, deploy, B, cam, pick, info: () => renderer.info, spawnScreen, galaxy, loadWorld, MAPS, flowDist, isFree };
setTimeout(() => { try { boot(); } catch (e) { console.error(e); $('load').textContent = 'Could not start: ' + e.message; } }, 60);

function dnote() { document.getElementById('dnote').textContent = ['A gentle start: you can take a lot of hits.', 'They hit hard. Use cover and stay with your squad.', 'Outnumbered. They aim well and rush you with elites.', 'Everything they have. A few hits and you are down.'][G.diff]; }
