// All sound is synthesised live with WebAudio, including an original adaptive score.
import { G, clamp, rand } from './core.js';
let ac, out, wet, noise, musicG, sfxG, next = 0, step = 0, inten = 0, hov, ready = { v: 1, m: .5 }; const last = {};
const env = (g, t, a, d, v) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); };
function chain(pos, vol) {
  const g = ac.createGain(), f = ac.createBiquadFilter(), p = ac.createStereoPanner(); f.type = 'lowpass'; let d = 0, pan = 0;
  if (pos && G.camera) { const c = G.camera, dx = pos.x - c.position.x, dz = pos.z - c.position.z; d = Math.hypot(dx, dz); const e = c.matrixWorld.elements; pan = d > 1 ? clamp((dx * e[0] + dz * e[2]) / d, -1, 1) * .75 : 0; }
  g.gain.value = vol / (1 + d / 11); f.frequency.value = 600 + 15000 * Math.exp(-d / 26); p.pan.value = pan; g.connect(f); f.connect(p); p.connect(sfxG); const s = ac.createGain(); s.gain.value = .18 + clamp(d / 60, 0, .5); p.connect(s); s.connect(wet); return g;
}
function nz(dst, t, dur, type, f0, f1, v, q = .7, at = .001) { const s = ac.createBufferSource(); s.buffer = noise; s.loop = true; const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); const g = ac.createGain(); env(g, t, at, dur, v); s.connect(f); f.connect(g); g.connect(dst); s.start(t, Math.random() * 1.5); s.stop(t + dur + .1); }
function tone(dst, t, dur, type, f0, f1, v, at = .002) { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + dur); env(g, t, at, dur, v); o.connect(g); g.connect(dst); o.start(t); o.stop(t + dur + .1); }
const ok = (k, gap) => { if (!ac) return false; const t = ac.currentTime; if (t - (last[k] || -9) < gap) return false; last[k] = t; return true; };
export const sfx = {
  init() {
    if (ac) { ac.resume(); return; }
    try { ac = new AudioContext(); } catch { return; }
    out = ac.createDynamicsCompressor(); out.threshold.value = -16; out.ratio.value = 5; const m = ac.createGain(); m.gain.value = .85; out.connect(m); m.connect(ac.destination); sfxG = ac.createGain(); sfxG.gain.value = ready.v; sfxG.connect(out); musicG = ac.createGain(); musicG.gain.value = ready.m; musicG.connect(out); 
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ir = ac.createBuffer(2, ac.sampleRate * 2.2, ac.sampleRate); for (let c = 0; c < 2; c++) { const q = ir.getChannelData(c); for (let i = 0; i < q.length; i++) { const t = i / q.length; q[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.5) * (t < .02 ? .3 : 1); } } wet = ac.createConvolver(); wet.buffer = ir; const wg = ac.createGain(); wg.gain.value = .55; wet.connect(wg); wg.connect(out);
    const w = ac.createBufferSource(); w.buffer = noise; w.loop = true; const wf = ac.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 320; const wG = ac.createGain(); wG.gain.value = .03; w.connect(wf); wf.connect(wG); wG.connect(sfxG); w.start(); const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = .11; lg.gain.value = 140; lfo.connect(lg); lg.connect(wf.frequency); lfo.start(); const ho = [62, 93.5].map(q => { const z = ac.createOscillator(); z.type = 'sawtooth'; z.frequency.value = q; z.start(); return z; }), hf = ac.createBiquadFilter(), hg = ac.createGain(); hf.type = 'lowpass'; hf.frequency.value = 300; hg.gain.value = 0; for (const z of ho) z.connect(hf); hf.connect(hg); hg.connect(sfxG); hov = { ho, hf, hg, t: 0 }; next = ac.currentTime + .2;
  },
  volume(v) { ready.v = v; if (sfxG) sfxG.gain.value = v; }, music(v) { ready.m = v; if (musicG) musicG.gain.value = v; },
  /* blasters: a falling sweep, a crack of noise and a body thump. [duration, from Hz, to Hz, level, thump, wave] */
  shot(w, pos, own) {
    if (!ok('s' + (own ? 'o' : w), own ? 0 : .03)) return; if (pos && G.camera && Math.hypot(pos.x - G.camera.position.x, pos.z - G.camera.position.z) > 95) return; const t = ac.currentTime, c = chain(own ? null : pos, own ? .5 : .62), r = rand(.94, 1.06), [du, f0, f1, v, th, wv] = { pistol: [.13, 2300, 420, .5, 150, 'square'], rifle: [.15, 1900, 260, .55, 120, 'sawtooth'], rep: [.1, 1500, 220, .5, 110, 'square'], sniper: [.42, 3400, 120, .8, 90, 'sawtooth'], scatter: [.2, 900, 90, .8, 80, 'square'], launcher: [.5, 500, 60, .7, 60, 'sawtooth'], turret: [.16, 1250, 130, .65, 85, 'square'], carb: [.16, 1700, 210, .62, 105, 'sawtooth'], swarm: [.09, 2100, 380, .45, 130, 'square'], lance: [.26, 2800, 160, .8, 80, 'sawtooth'], forge: [.36, 700, 60, .85, 55, 'sawtooth'] }[w];
    tone(c, t, du, wv, f0 * r, f1, v * .34); tone(c, t, du * .8, 'sine', f0 * 1.5 * r, f1 * 1.2, v * .4); nz(c, t, du * .5, 'bandpass', f0 * 1.6, f1 * 2, v * .9, .8); nz(c, t, .02, 'highpass', 4000, 2500, v * .5); tone(c, t, .12, 'sine', th * 2, th * .4, v); if (w === 'launcher') nz(c, t + .02, .9, 'lowpass', 1800, 200, .9); if (w === 'sniper') nz(c, t + .05, .8, 'bandpass', 1400, 300, .22, 2);
  },
  swing() { if (!ac) return; const t = ac.currentTime, c = chain(null, .4); nz(c, t, .26, 'bandpass', 500, 2400, .9, 1.5, .06); tone(c, t, .34, 'sawtooth', 95, 150, .3, .08); tone(c, t, .34, 'sawtooth', 97, 148, .3, .08); },
  parry() { if (!ok('py', .05)) return; const t = ac.currentTime, c = chain(null, .4); tone(c, t, .3, 'sine', 1800, 1500, .3); tone(c, t, .22, 'triangle', 2730, 2600, .2); nz(c, t, .05, 'highpass', 5000, 3000, .5); },
  crumble(pos, k = 1) { if (!ok('cr', .12)) return; const t = ac.currentTime, c = chain(pos, 1.1 * k); nz(c, t, 1.4 * k + .3, 'lowpass', 900, 90, 1, .7, .03); nz(c, t + .1, .9, 'bandpass', 420, 160, .6, 1.2, .05); for (let i = 0; i < 4; i++) nz(c, t + .1 + i * rand(.1, .25), .1, 'bandpass', rand(400, 1200), 200, .5, 2); },
  stomp(pos, k = 1) { if (!ok('sp', .08)) return; const t = ac.currentTime, c = chain(pos, 1.3 * k); tone(c, t, .5, 'sine', 70, 24, 1.3); nz(c, t, .25, 'lowpass', 500, 60, .9); nz(c, t + .04, .1, 'bandpass', 1400, 700, .16, 4); },
  roar(pos, k = 1) { if (!ok('rr', .6)) return; const t = ac.currentTime, c = chain(pos, 2.2 * k); for (const [f, v] of [[58, .6], [87, .5], [117, .3], [61, .6]]) { tone(c, t, 1.9, 'sawtooth', f * 1.5, f * .6, v, .25); } nz(c, t, 2, 'bandpass', 700, 180, 1, 1.2, .2); nz(c, t + .1, 1.5, 'lowpass', 400, 80, 1.2, .7, .2); },
  thunder(pos, k = 1) { if (!ok('th', .15)) return; const t = ac.currentTime, c = chain(pos, 1.6 * k); nz(c, t, .16, 'highpass', 3500, 800, .9); nz(c, t + .03, 2.8, 'lowpass', 900, 40, 1.4); tone(c, t, 1.4, 'sine', 62, 22, .9); },
  zap(pos) { if (!ok('zp', .07)) return; const t = ac.currentTime, c = chain(pos, .6); tone(c, t, .12, 'sawtooth', rand(900, 2600), rand(80, 200), .35); nz(c, t, .12, 'highpass', 4200, 1500, .8); },
  cannon(pos) { if (!ok('cn', .08)) return; const t = ac.currentTime, c = chain(pos, 1.1); tone(c, t, .6, 'sine', 140, 28, 1.2); nz(c, t, .5, 'lowpass', 2600, 120, 1); tone(c, t, .3, 'sawtooth', 620, 70, .35); },
  horn() { if (!ac) return; const t = ac.currentTime, c = chain(null, .5); for (const [f, d] of [[73, 0], [110, 0], [73, .9], [98, .9]]) tone(c, t + d, 1.1, 'sawtooth', f, f * .98, .3, .12); },
  /** storm wind, 0..1 */
  wind(v) { if (!ac) return; if (!this.wg) { const s = ac.createBufferSource(), f = ac.createBiquadFilter(); s.buffer = noise; s.loop = true; f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = .6; this.wg = ac.createGain(); this.wg.gain.value = 0; s.connect(f); f.connect(this.wg); this.wg.connect(sfxG); s.start(); const l = ac.createOscillator(), g = ac.createGain(); l.frequency.value = .23; g.gain.value = 260; l.connect(g); g.connect(f.frequency); l.start(); } this.wg.gain.setTargetAtTime(v * .22, ac.currentTime, .4); },
  wave() { if (!ac) return; const t = ac.currentTime, c = chain(null, .6); tone(c, t, .7, 'sine', 160, 40, .9); nz(c, t, .6, 'lowpass', 1600, 150, .9); },
  vent() { if (!ac) return; const t = ac.currentTime, c = chain(null, .5); nz(c, t, .9, 'highpass', 5000, 1500, .5); tone(c, t, .5, 'square', 880, 440, .08); },
  mount() { if (!ac) return; const t = ac.currentTime, c = chain(null, .4); tone(c, t, .35, 'sawtooth', 90, 240, .25, .05); nz(c, t, .1, 'bandpass', 900, 500, .6); },
  hover(sp) { if (!hov) return; hov.t = ac.currentTime; hov.hg.gain.setTargetAtTime(.1 + Math.min(.08, sp * .004), ac.currentTime, .1); hov.hf.frequency.setTargetAtTime(280 + sp * 45, ac.currentTime, .1); hov.ho.forEach((o, i) => o.frequency.setTargetAtTime([62, 93.5][i] + sp * 3, ac.currentTime, .12)); },
  /** command post changing hands: 1 ours, -1 theirs, 0 neutral */
  post(k) { if (!ac) return; const t = ac.currentTime, c = chain(null, .34), n = k > 0 ? [440, 554, 659, 880] : k < 0 ? [415, 392, 311] : [440, 523]; n.forEach((f, i) => { tone(c, t + i * .13, .5, 'triangle', f, f, .5, .01); tone(c, t + i * .13, .5, 'sine', f * 2, f * 2, .2, .01); }); },
  ui() { if (!ac) return; const t = ac.currentTime, c = chain(null, .2); tone(c, t, .06, 'sine', 1200, 1500, .5); },
  deploy() { if (!ac) return; const t = ac.currentTime, c = chain(null, .35); tone(c, t, .5, 'sawtooth', 110, 330, .2, .1); tone(c, t + .1, .5, 'sine', 660, 990, .35, .05); nz(c, t, .5, 'bandpass', 400, 3000, .3, 1, .2); },
  boom(pos, k = 1) { if (!ok('b', .05)) return; const t = ac.currentTime, c = chain(pos, 1.7 * k); nz(c, t, 1.5, 'lowpass', 2200, 50, 1.2); tone(c, t, .9, 'sine', 95, 22, 1.4); nz(c, t, .12, 'highpass', 1500, 800, .6); nz(c, t + .3, 1.8, 'bandpass', 500, 160, .2); },
  hit(head) { if (!ok('h', .03)) return; const t = ac.currentTime, c = chain(null, .3); tone(c, t, .05, 'square', head ? 1900 : 1250, head ? 1500 : 800, .35); if (head) tone(c, t + .04, .08, 'sine', 2400, 2300, .4); },
  heart(k) { if (!ok('ht', .62 + k * 1.4)) return; const t = ac.currentTime, c = chain(null, .55); tone(c, t, .13, 'sine', 68, 40, .9, .012); tone(c, t + .19, .15, 'sine', 58, 34, .65, .012); },
  hurt() { if (!ok('u', .12)) return; const t = ac.currentTime, c = chain(null, .7); tone(c, t, .13, 'sine', 130, 55, 1); nz(c, t, .08, 'lowpass', 900, 200, .6); },
  ric(pos) { if (Math.random() > .4 || !ok('r', .07)) return; const t = ac.currentTime, c = chain(pos, .4); nz(c, t, .09, 'bandpass', 2600, 500, .7, 1.5); tone(c, t, .08, 'sine', rand(700, 1100), 160, .35); },
  whiz() { if (!ok('w', .14)) return; const t = ac.currentTime, c = chain(null, .34); nz(c, t, .14, 'bandpass', 3600, 700, .7, 5); tone(c, t, .16, 'sawtooth', 1300, 380, .12); },
  foot(run, pos) { if (!ok('f', .1)) return; const t = ac.currentTime, c = chain(pos, run ? .26 : .15); nz(c, t, .06, 'lowpass', rand(700, 1000), 160, .8); nz(c, t + .012, .03, 'bandpass', 2300, 1800, .16); },
  click(f = 1800) { if (!ac) return; const t = ac.currentTime, c = chain(null, .25); nz(c, t, .03, 'bandpass', f, f * .7, 1, 5); tone(c, t, .03, 'square', f * .3, f * .2, .1); },
  reload() { if (!ac) return; [0, .32, .95, 1.2].forEach((d, i) => setTimeout(() => sfx.click([1300, 900, 1600, 2300][i]), d * 1000)); },
  pickup() { if (!ac) return; const t = ac.currentTime, c = chain(null, .25); tone(c, t, .08, 'triangle', 500, 520, .6); tone(c, t + .07, .14, 'triangle', 750, 760, .6); },
  fanfare(minor) { if (!ac) return; const t = ac.currentTime, c = chain(null, .4); (minor ? [220, 207, 174, 146] : [293, 370, 440, 587]).forEach((f, i) => { for (const m of [1, 1.5, 2]) tone(c, t + i * .22, i === 3 ? 1.8 : .4, 'sawtooth', f * m, f * m, .13 / m, .03); }); },
  setIntensity(v, dt) { inten += (v - inten) * (1 - Math.exp(-.8 * dt)); },
  /* Original score: a slow C-minor theme for horns and pads over a pulsing synth bass; drums come in with the fighting. */
  tick() {
    if (!ac || ac.state !== 'running') return; if (hov && ac.currentTime - hov.t > .2) hov.hg.gain.setTargetAtTime(0, ac.currentTime, .15); const s16 = 60 / 108 / 4; if (next < ac.currentTime - 1) next = ac.currentTime + .1;
    while (next < ac.currentTime + .15) {
      const bar = Math.floor(step / 16) % 16, s = step % 16, t = next, I = inten, CH = [[65.4, 3], [65.4, 3], [51.9, 4], [58.3, 4], [65.4, 3], [77.8, 4], [43.65, 3], [49, 4]][bar % 8], R = CH[0];
      const pad = (f, L, v, cut) => { for (const det of [-6, 5]) { const o = ac.createOscillator(), fl = ac.createBiquadFilter(), g = ac.createGain(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det; fl.type = 'lowpass'; fl.frequency.setValueAtTime(cut * .5, t); fl.frequency.linearRampToValueAtTime(cut, t + L * .4); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + L * .35); g.gain.linearRampToValueAtTime(.0001, t + L * 1.15); o.connect(fl); fl.connect(g); g.connect(musicG); g.connect(wet); o.start(t); o.stop(t + L * 1.2); } };
      if (s === 0) for (const iv of [12, 12 + CH[1], 19, 24]) pad(R * 2 ** (iv / 12), s16 * 16, .019, 500 + I * 800);
      const mel = { 0: [0, 10, 24], 1: [0, 8, 27], 2: [0, 12, 31], 4: [0, 10, 31], 5: [0, 8, 34], 6: [0, 8, 29], 7: [0, 14, 26] }[bar - 8]; if (mel && s === mel[0]) pad(65.4 * 2 ** (mel[2] / 12), s16 * mel[1], .04, 1500);
      if (s % 2 === 0) tone(musicG, t, .14, 'sawtooth', R * (s === 6 || s === 14 ? 1.5 : s % 8 === 4 ? 2 : 1), R, .02 + .06 * I, .004);
      if (I > .15) { if ([0, 3, 8, 11].includes(s)) { tone(musicG, t, .3, 'sine', 96, 36, .5 * I); nz(musicG, t, .07, 'lowpass', 600, 90, .22 * I); } } if (I > .4) { if ([4, 12].includes(s) || (bar % 4 === 3 && s > 11)) nz(musicG, t, .13, 'bandpass', 1900, 1100, .24 * I, .8); if (s % 2) nz(musicG, t, .03, 'highpass', 7000, 6000, .06 * I); }
      next += s16; step++;
    }
  }
};
