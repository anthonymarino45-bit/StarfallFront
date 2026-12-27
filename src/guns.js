// Procedural energy weapons. Grip at the origin, barrel along +Z, the shooter's right side is -X.
import * as THREE from 'three';
import { SKYU } from './core.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { NOISE } from './human.js';
/* How each gun is held. grip/fore: what the hands wrap (gun space); under: palm-up support hand, otherwise wrapped upright; tilt: angle of the firing hand; none: nothing to draw (mounted controls);
   aim/low/run: gun position in chest space for a right-hander and [pitch, yaw]; mag: where the free hand goes to reload. */
export const SPEC = {
  rifle: { muz: .67, grip: [0, -.06, -.006], tilt: .12, fore: [0, .012, .38], under: 1, aim: [-.055, .485, .285], low: [-.06, .32, .29], lowR: [.72, .6], run: [-.1, .2, .26], runR: [-.5, .95], tw: .5, mag: [0, -.12, .17] },
  rep: { muz: .83, grip: [0, -.06, -.006], tilt: .12, fore: [0, -.012, .31], under: 1, aim: [-.05, .47, .3], low: [-.06, .29, .29], lowR: [.62, .6], run: [-.1, .2, .26], runR: [-.4, .95], tw: .5, mag: [0, -.13, .15] },
  sniper: { muz: 1.08, grip: [0, -.06, -.006], tilt: .12, fore: [0, .016, .34], under: 1, aim: [-.05, .488, .3], low: [-.06, .33, .3], lowR: [.72, .6], run: [-.1, .2, .27], runR: [-.5, .95], tw: .5, mag: [0, -.09, .15] },
  scatter: { muz: .53, grip: [0, -.06, -.006], tilt: .12, fore: [0, -.004, .32], under: 1, aim: [-.055, .48, .285], low: [-.06, .32, .29], lowR: [.72, .6], run: [-.1, .2, .26], runR: [-.5, .95], tw: .5, mag: [.06, .02, .05] },
  launcher: { muz: .57, grip: [0, -.085, -.004], tilt: .12, fore: [0, -.085, .216], under: 0, aim: [-.17, .545, .16], low: [-.1, .34, .24], lowR: [.45, .5], run: [-.12, .26, .22], runR: [-.5, .8], tw: .3, mag: [0, .03, .5] },
  pistol: { muz: .26, grip: [0, -.04, -.006], tilt: .1, fore: [0, -.05, .012], under: 0, wrap: 1, aim: [-.025, .545, .43], low: [-.06, .26, .33], lowR: [.8, .2], run: [-.16, .2, .26], runR: [.3, .2], tw: .1, mag: [0, -.13, -.015] },
  grips: { none: 1, muz: .3, grip: [-.16, 0, 0], tilt: .3, fore: [.16, 0, 0], under: 0, aim: [0, .12, .4], low: [0, .12, .4], lowR: [0, 0], run: [0, .12, .4], runR: [0, 0], tw: 0, mag: [0, 0, 0] },
  glaive: { melee: 1, muz: 1.2, grip: [0, 0, .01], tilt: 1.35, fore: [0, 0, -.1], under: 0, wrap: 1, aim: [-.2, .4, .32], low: [-.1, .16, .3], lowR: [-.55, .35], run: [-.18, .12, .22], runR: [-.5, .6], tw: .25, mag: [0, 0, 0] },
  bars: { none: 1, muz: .3, grip: [-.34, 0, 0], tilt: .2, fore: [.34, 0, 0], under: 0, aim: [0, .26, .42], low: [0, .26, .42], lowR: [0, 0], run: [0, .26, .42], runR: [0, 0], tw: 0, mag: [0, 0, 0] }
};
const BLUE = 0x2b3036, DARK = 0x16181b, STEEL = 0x83868a, GREY = 0x3a3f45, BLACK = 0x050505, SHELL = 0x6f7672, SAND = 0x8a7d66, RUB = 0x1c1c1e, GLOW = 0x58d8ff, HOT = 0xff8a3a;
function maker() {
  const P = [], N = [], C = [], M = [], col = new THREE.Color();
  // kind: 0 metal, 1 painted shell, 2 rubber, 3 glowing
  const put = (g, c, kind = 0) => { if (g.index) g = g.toNonIndexed(); col.set(c); for (const v of g.attributes.position.array) P.push(v); for (const v of g.attributes.normal.array) N.push(v); for (let i = 0; i < g.attributes.position.count; i++) { C.push(col.r, col.g, col.b); M.push(kind); } };
  return {
    box(c, x, y, z, w, h, d, kind, rx = 0, ry = 0, rz = 0) { const g = new RoundedBoxGeometry(w, h, d, 1, Math.min(w, h, d) * .24); g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); put(g.translate(x, y, z), c, kind); },
    /** tube along Z from z0 to z1, optionally tapered */
    rod(c, x, y, z0, z1, r0, r1 = r0, kind = 0, seg = 18) { put(new THREE.CylinderGeometry(r1, r0, z1 - z0, seg).rotateX(Math.PI / 2).translate(x, y, (z0 + z1) / 2), c, kind); },
    /** hollow muzzle end */
    bore(x, y, z, r) { put(new THREE.CylinderGeometry(r, r, .004, 14).rotateX(Math.PI / 2).translate(x, y, z), BLACK); },
    /** revolved profile [z, radius] */
    turn(c, x, y, pts, kind = 0, seg = 20) { put(new THREE.LatheGeometry(pts.map(q => new THREE.Vector2(q[1], q[0])), seg).rotateX(Math.PI / 2).translate(x, y, 0), c, kind); },
    /** side silhouette [z, y] extruded to a width with rounded edges */
    plate(c, pts, w, kind = 0, bev = .008, x = 0, smooth = false) { const s = new THREE.Shape(); if (smooth) { s.setFromPoints(new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(q[0], q[1], 0)), true, 'catmullrom', .25).getPoints(pts.length * 4).map(v => new THREE.Vector2(v.x, v.y))); } else s.setFromPoints(pts.map(q => new THREE.Vector2(q[0], q[1]))); const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(.001, w - bev * 2), bevelEnabled: true, bevelThickness: bev, bevelSize: bev * .8, bevelOffset: -bev * .8, bevelSegments: 3, steps: 1 }); g.translate(0, 0, -Math.max(.001, w - bev * 2) / 2); g.rotateY(-Math.PI / 2); put(g.translate(x, 0, 0), c, kind); },
    wire(c, pts, r, kind = 0, closed = false) { put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(...q)), closed, 'catmullrom', .3), pts.length * 4, r, 7, closed), c, kind); },
    ball(c, x, y, z, r, kind = 0) { put(new THREE.SphereGeometry(r, 12, 9).translate(x, y, z), c, kind); },
    /** rod across X */
    pin(c, x, y, z, len, r, kind = 0) { put(new THREE.CylinderGeometry(r, r, len, 12).rotateZ(Math.PI / 2).translate(x, y, z), c, kind); },
    done() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('kind', new THREE.Float32BufferAttribute(M, 1)); g.computeBoundingSphere(); return g; }
  };
}
const guard = (m, z, y, l = .075, h = .034) => { m.wire(BLUE, [[0, y, z - l / 2], [0, y - h * .85, z - l * .36], [0, y - h, z], [0, y - h * .85, z + l * .36], [0, y, z + l / 2]], .0036); m.wire(STEEL, [[0, y, z], [0, y - h * .4, z + .006], [0, y - h * .75, z - .001]], .003); };
const vents = (m, x, y, z0, n, st, h = .02) => { for (let i = 0; i < n; i++) for (const s of [-1, 1]) m.box(BLACK, s * x, y, z0 + i * st, .004, h, st * .5, 0, .4); };
const grip = (m, z = 0, c = RUB) => { m.plate(c, [[z - .012, -.008], [z + .026, -.008], [z + .008, -.112], [z - .036, -.108], [z - .024, -.05]], .032, 2, .01, 0, true); for (let i = 0; i < 5; i++) m.box(BLACK, 0, -.036 - i * .013, z - .004 - i * .0055, .0335, .003, .024, 2); };
const scope = (m, z, l, y, r) => { m.turn(DARK, 0, y, [[z, r * .8], [z + .005, r], [z + l * .3, r], [z + l * .4, r * .72], [z + l * .65, r * .72], [z + l * .75, r * 1.15], [z + l, r * 1.2], [z + l + .004, r]]); m.bore(0, y, z + l, r * .95); m.rod(GLOW, 0, y, z + l - .002, z + l + .003, r * .4, r * .4, 3); m.rod(0x2a5a66, 0, y, z - .002, z + .002, r * .7, r * .7, 3); m.box(GREY, 0, y - r - .006, z + l * .5, .018, .018, l * .4); };
const BUILD = {
  glaive(m) { // a machined hilt; the blade itself is light, added in weaponMesh
    m.turn(STEEL, 0, 0, [[-.17, .001], [-.17, .02], [-.155, .024], [-.14, .019]]); m.rod(DARK, 0, 0, -.145, .08, .019); for (let z = -.13; z < .04; z += .022) m.rod(RUB, 0, 0, z, z + .014, .0225, .0225, 2); m.turn(0xa07c40, 0, 0, [[.045, .02], [.05, .027], [.065, .027], [.07, .021]]); m.turn(STEEL, 0, 0, [[.07, .021], [.1, .022], [.12, .027], [.135, .024], [.135, .012]]); for (let q = 0; q < 3; q++) m.box(0x9ff0ff, Math.cos(q * 2.094) * .022, Math.sin(q * 2.094) * .022, .088, .006, .006, .02, 3);
  },
  rifle(m) { // carbine with a drop-in energy cell
    m.plate(SHELL, [[-.2, -.048], [-.205, .052], [-.1, .066], [.2, .068], [.3, .056], [.31, .006], [.13, -.006], [.1, -.018], [-.05, -.02], [-.13, -.034]], .048, 1, .009); m.plate(BLUE, [[-.06, .05], [-.04, .078], [.26, .078], [.3, .056]], .03, 0, .004); m.plate(RUB, [[-.222, -.056], [-.222, .058], [-.2, .056], [-.198, -.05]], .042, 2, .006); m.box(GREY, 0, .084, .1, .018, .012, .3); for (let i = 0; i < 11; i++) m.box(DARK, 0, .092, -.03 + i * .026, .02, .006, .012);
    m.plate(GREY, [[.28, .058], [.3, .06], [.46, .05], [.47, .02], [.46, .0], [.3, -.004]], .04, 0, .008); vents(m, .0205, .03, .32, 5, .028); m.turn(BLUE, 0, .03, [[.44, .014], [.6, .0125], [.602, .018], [.66, .018], [.668, .013]]); m.bore(0, .03, .668, .009); for (let i = 0; i < 3; i++) m.rod(BLACK, 0, .03, .612 + i * .016, .618 + i * .016, .0187); m.rod(STEEL, 0, .004, .44, .55, .006);
    m.box(DARK, 0, -.055, .165, .034, .13, .064, 0, -.12); m.box(GREY, 0, -.118, .172, .04, .02, .07, 0, -.12); for (const s of [-1, 1]) { m.box(GLOW, s * .0175, -.06, .165, .003, .07, .012, 3, -.12); m.box(GLOW, s * .0248, .04, .03, .002, .006, .14, 3); m.box(DARK, s * .025, .02, -.1, .004, .03, .1); m.pin(STEEL, s * .02, .004, .05, .014, .006); }
    grip(m); guard(m, .058, -.014, .075, .034); m.box(RUB, 0, -.004, .38, .03, .014, .12, 2); scope(m, .0, .13, .112, .016);
  },
  rep(m) { // heavy repeater with a drum cell
    m.plate(BLUE, [[-.26, -.07], [-.265, .056], [-.1, .07], [.26, .072], [.28, .05], [.28, -.016], [-.05, -.02], [-.14, -.05]], .062, 0, .01); m.plate(SAND, [[-.05, .066], [-.03, .1], [.2, .1], [.24, .066]], .054, 1, .008); m.plate(RUB, [[-.285, -.08], [-.285, .062], [-.262, .058], [-.258, -.072]], .052, 2, .006); m.wire(GREY, [[0, .1, .0], [0, .15, .03], [0, .155, .12], [0, .1, .17]], .011);
    for (const [x, y] of [[0, .06], [-.026, .014], [.026, .014]]) { m.turn(DARK, x, y, [[.27, .014], [.76, .0125], [.765, .0175], [.82, .0175], [.826, .012]]); m.bore(x, y, .826, .009); } for (const z of [.36, .52, .68]) m.turn(GREY, 0, .03, [[z, .02], [z + .001, .052], [z + .022, .052], [z + .023, .02]]); m.plate(GREY, [[.27, -.03], [.27, .09], [.36, .08], [.36, -.02]], .06, 0, .01); vents(m, .032, .04, .1, 6, .026, .03);
    m.turn(GREY, 0, -.07, [[.09, .002], [.091, .062], [.1, .068], [.2, .068], [.209, .062], [.21, .002]]); for (const z of [.12, .165]) m.rod(HOT, 0, -.07, z, z + .008, .0685, .0685, 3); m.box(RUB, 0, -.028, .31, .05, .03, .16, 2); grip(m); guard(m, .06, -.014, .08, .036); m.box(GREY, 0, .11, .24, .01, .03, .012);
  },
  sniper(m) { // long coil rifle
    m.plate(SAND, [[-.28, -.09], [-.285, .03], [-.2, .046], [-.06, .03], [-.02, .05], [.22, .056], [.42, .05], [.43, .012], [.14, -.004], [.1, -.02], [-.04, -.022], [-.12, -.02], [-.16, -.05], [-.23, -.06]], .042, 1, .01); m.plate(RUB, [[-.302, -.096], [-.302, .036], [-.282, .034], [-.28, -.09]], .038, 2, .006); m.box(RUB, 0, .054, -.2, .03, .016, .13, 2);
    for (const s of [-1, 1]) { m.plate(DARK, [[.4, .044], [.4, .022], [.98, .026], [1.0, .034], [.98, .042]], .008, 0, .002, s * .017); m.box(GLOW, s * .0215, .03, .1, .002, .008, .16, 3); } m.turn(BLUE, 0, .033, [[.38, .011], [1.0, .0088], [1.004, .014], [1.07, .014], [1.076, .009]]); m.bore(0, .033, 1.076, .0065); for (let i = 0; i < 8; i++) m.turn(i % 2 ? GREY : 0x7a5a38, 0, .033, [[.46 + i * .065, .01], [.461 + i * .065, .0165], [.481 + i * .065, .0165], [.482 + i * .065, .01]]);
    m.box(DARK, 0, -.05, .15, .03, .09, .07); m.box(GLOW, .0158, -.05, .15, .002, .05, .01, 3); m.wire(STEEL, [[-.02, .036, .0], [-.045, .034, .0], [-.056, .026, -.004]], .006); grip(m); guard(m, .058, -.014, .07, .032); scope(m, -.04, .26, .1, .021); for (const s of [-1, 1]) m.wire(GREY, [[s * .012, .012, .5], [s * .03, -.02, .47], [s * .035, -.03, .38]], .006);
  },
  scatter(m) { // engineer's breaching gun
    m.plate(BLUE, [[-.2, -.06], [-.205, .046], [-.06, .062], [.22, .064], [.24, .03], [.22, -.012], [-.05, -.018], [-.12, -.036]], .054, 0, .01); m.plate(SAND, [[-.02, .058], [0, .082], [.2, .08], [.22, .06]], .044, 1, .006); m.plate(RUB, [[-.222, -.066], [-.222, .052], [-.2, .048], [-.198, -.06]], .046, 2, .006);
    for (const s of [-1, 1]) { m.turn(DARK, s * .021, .042, [[.22, .019], [.46, .0185], [.462, .023], [.53, .025], [.532, .018]]); m.bore(s * .021, .042, .531, .017); } m.box(GREY, 0, .042, .34, .026, .05, .2); m.plate(GREY, [[.22, .012], [.24, -.022], [.4, -.018], [.42, .012]], .058, 0, .008); for (let i = 0; i < 6; i++) m.box(BLACK, 0, -.018, .265 + i * .025, .06, .008, .01, 2);
    for (let i = 0; i < 4; i++) { m.rod(GREY, .034, .03, -.06 + i * .052, -.02 + i * .052, .012); m.rod(HOT, .034, .03, -.028 + i * .052, -.022 + i * .052, .0125, .0125, 3); } grip(m); guard(m, .058, -.014, .075, .034); m.box(GREY, 0, .09, .5, .008, .02, .012); m.box(GREY, 0, .09, .0, .022, .016, .012);
  },
  launcher(m) { // shoulder rocket tube
    m.turn(SHELL, 0, .03, [[-.5, .05], [-.498, .072], [-.44, .062], [-.42, .052], [.4, .052], [.42, .066], [.56, .072], [.57, .062]], 1, 26); m.bore(0, .03, .566, .06); m.bore(0, .03, -.499, .05); for (const z of [-.3, -.1, .28]) m.turn(DARK, 0, .03, [[z, .03], [z + .001, .058], [z + .03, .058], [z + .031, .03]], 0, 24); m.turn(HOT, 0, .03, [[.36, .04], [.361, .0535], [.372, .0535], [.373, .04]], 3, 24); m.turn(RUB, 0, .03, [[-.22, .03], [-.219, .06], [-.13, .06], [-.129, .03]], 2, 24);
    m.box(BLUE, 0, -.03, .06, .04, .05, .3); m.box(BLUE, .06, .07, .1, .05, .06, .2); m.rod(GLOW, .06, .075, .2, .204, .018, .018, 3); m.box(DARK, .06, .105, .08, .02, .012, .12); for (const [z] of [[0], [.22]]) m.plate(RUB, [[z - .012, -.04], [z + .022, -.04], [z + .008, -.14], [z - .03, -.136]], .032, 2, .009); m.wire(BLUE, [[0, -.05, .03], [0, -.085, .05], [0, -.085, .08], [0, -.05, .1]], .0036); m.box(GLOW, -.041, -.02, .06, .002, .01, .1, 3);
  },
  pistol(m) {
    m.plate(SHELL, [[-.02, .026], [-.026, .06], [.02, .072], [.16, .068], [.19, .05], [.18, .026], [.06, .02]], .032, 1, .007); m.turn(BLUE, 0, .046, [[.17, .014], [.23, .012], [.232, .0155], [.262, .0155], [.265, .01]]); m.bore(0, .046, .265, .008); vents(m, .0165, .052, .07, 4, .022, .016); for (const s of [-1, 1]) m.box(GLOW, s * .0165, .036, .03, .002, .006, .05, 3); m.plate(BLUE, [[-.018, .026], [.06, .024], [.05, .008], [.026, 0], [.006, -.1], [-.036, -.096], [-.022, -.03]], .026, 0, .006); for (let i = 0; i < 5; i++) m.box(RUB, 0, -.02 - i * .014, -.004 - i * .004, .0285, .008, .03, 2); guard(m, .058, .012, .06, .032); m.box(DARK, 0, .076, .14, .006, .01, .014); m.box(DARK, 0, .076, .0, .016, .01, .012);
  }
};
/* stronger guns share a frame with an ordinary one */
const LIKE = { carb: 'rifle', swarm: 'scatter', lance: 'sniper', glaived: 'glaive', forge: 'rep' }; for (const t in LIKE) { SPEC[t] = SPEC[LIKE[t]]; BUILD[t] = BUILD[LIKE[t]]; }
const cache = {}; let mat;
/** A blade of light: a white-hot core inside two soft shells. */
function blade(o, [c, w]) { for (const [r, col, op] of [[.012, w, 1], [.019, c, .7], [.028, c, .3], [.038, c, .14], [.05, c, .06]]) { const l = 1.02, m = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 6, 16).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(op === 1 ? 2.4 : 1.6), transparent: op < 1, opacity: op, depthWrite: op === 1, blending: op < 1 ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false })); m.position.z = .13 + l / 2; m.userData.noAO = true; o.add(m); } }
export function weaponMesh(t) {
  if (SPEC[t].none) return new THREE.Group();
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .4, metalness: .85 }); mat.onBeforeCompile = sh => { Object.assign(sh.uniforms, SKYU);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float kind;varying float vK;varying vec3 vB,vBN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvK=kind;vB=position;vBN=normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vK;varying vec3 vB,vBN;float gW=0.,gRf=.4,gMt=.8,gH=0.;\n' + NOISE)
        .replace('#include <color_fragment>', `#include <color_fragment>
{float wood=step(.5,vK)*step(vK,1.5),hide=step(1.5,vK)*step(vK,2.5),nr=1.-smoothstep(5.,10.,length(vViewPosition));float sm1=rn(vB*38.),scr=rn(vB*vec3(700.,700.,60.)),bl=rn(vB*90.+7.);
if(wood>.5){float chip=clamp(length(fwidth(vBN))*.35,0.,1.)*nr*smoothstep(.35,.7,bl)+smoothstep(.8,.92,rn(vB*70.+4.))*.6*nr;diffuseColor.rgb*=.82+.32*sm1;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.2,.2,.21),clamp(chip,0.,1.)*.85);gRf=.48+.2*sm1;gMt=.1+.6*chip;gH=nr*bl*.0001;}
else if(hide>.5){diffuseColor.rgb*=.7+.5*sm1;gRf=.5+.25*bl;gMt=0.;gH=nr*bl*.0003;}
else{float edge=clamp(length(fwidth(vBN))*.35,0.,1.)*nr;float wear=clamp(edge*smoothstep(.3,.7,bl)+smoothstep(.83,.97,scr)*.28*nr+smoothstep(.72,.9,sm1)*.18,0.,1.);float oil=rn(vB*vec3(22.,22.,11.)+3.);diffuseColor.rgb*=.8+.4*oil;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.33,.34),wear*.8);float rust=0.;gRf=clamp(.3+.22*oil-.1*wear+rust*.5,.16,.9);gMt=.82-rust*.6;gH=nr*scr*.00006;}}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRf;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gMt;')
        .replace('#include <emissivemap_fragment>','if(vK>2.5)totalEmissiveRadiance+=diffuseColor.rgb*2.6;').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif(length(vViewPosition)<10.)normal=rbump(normal,-vViewPosition,gH);');
    }; mat.customProgramCacheKey = () => 'gunmetal';
  }
  if (!cache[t]) { const m = maker(); if (LIKE[t]) cache[t] = weaponMesh(LIKE[t]).geometry; else { BUILD[t](m); cache[t] = m.done(); } }
  const o = new THREE.Mesh(cache[t], mat); o.castShadow = true; if (SPEC[t].melee) blade(o, t === 'glaived' ? [0xff5a20, 0xffe0c0] : [0x30a8ff, 0xdcf4ff]); return o;
}
