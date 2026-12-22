// Procedural sound: every effect is synthesized with Web Audio, so no files are needed.
// Swap in recorded sounds later (for example from ElevenLabs) by replacing these functions.

let ctx = null, master = null, enabled = true, noiseBuf = null, ambience = null;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.8;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp); comp.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  startAmbience();
  loadSamples();
}

// Recorded sounds (shared with the Erde Rhelm game). Each falls back to the synthesized version until it has loaded.
const SAMPLE_FILES = Object.fromEntries(['block', 'parry', 'swing', 'swing_heavy', 'hit_flesh', 'hit_slice1', 'hit_slice2', 'heavy_hit', 'hit_armor', 'dodge',
  'hurt1', 'hurt2', 'death', 'felled', 'great_felled', 'wind', 'unsheath', 'walk_grass', 'run_grass', 'breath_m', 'levelup'].map(k => [k, `assets/sfx/${k}.mp3`]));
const SAMPLES = {};
function loadSamples() {
  for (const [k, url] of Object.entries(SAMPLE_FILES))
    fetch(url).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(b => ctx.decodeAudioData(b)).then(buf => { SAMPLES[k] = buf; if (k === 'wind') startWind(); }).catch(() => {});
}
// a real wind bed under everything (replaces most of the synthesized hiss)
let wind = null;
function startWind() {
  if (wind || !SAMPLES.wind) return;
  const src = ctx.createBufferSource(); src.buffer = SAMPLES.wind; src.loop = true;
  const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(0.32, ctx.currentTime, 2);
  src.connect(g); g.connect(master); src.start(); wind = { src, g };
  if (ambience) ambience.g.gain.setTargetAtTime(0.015, ctx.currentTime, 2);
}
// streamed music (only the boss theme for now)
let music = null;
export function playMusic(name, vol = 0.45) {
  if (!ctx) return;
  stopMusic(0.5);
  const el = new Audio(`assets/sfx/${name}.mp3`); el.loop = true; el.crossOrigin = 'anonymous';
  const src = ctx.createMediaElementSource(el), g = ctx.createGain(); g.gain.value = 0;
  src.connect(g); g.connect(master); g.gain.setTargetAtTime(vol, ctx.currentTime, 1.2);
  el.play().catch(() => {}); music = { el, g };
}
export function stopMusic(fade = 2) {
  if (!music || !ctx) return;
  const m = music; music = null; m.g.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
  setTimeout(() => { m.el.pause(); m.el.src = ''; }, fade * 1000 + 200);
}
const pick = (...k) => k[Math.floor(Math.random() * k.length)];
// single footfalls cut from the walk and run recordings, muffled a little so they sit on stone and ash
const STEPS = { walk_grass: [[0.17, 0.42], [0.8, 0.28]], run_grass: [[0.14, 0.22], [0.41, 0.22], [0.67, 0.22], [0.93, 0.22], [1.19, 0.2], [1.38, 0.22], [1.72, 0.2]] };
function footfall(run, gain) {
  const name = run ? 'run_grass' : 'walk_grass', buf = SAMPLES[name]; if (!ctx || !buf) return false;
  const [off, dur] = pick(...STEPS[name]);
  const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = 0.88 + Math.random() * 0.14;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2600;
  const g = ctx.createGain(), t = ctx.currentTime; g.gain.setValueAtTime(gain * (run ? 2.2 : 1) * (0.8 + Math.random() * 0.4), t); g.gain.setTargetAtTime(0, t + dur * 0.7, 0.03);
  src.connect(f); f.connect(g); g.connect(master); src.start(t, off, dur + 0.05);
  return true;
}
// play a recording with a little pitch and level variety so repeats never sound identical
function sample(name, { gain = 1, rate = 1, vary = 0.08, when = 0 } = {}) {
  if (!ctx || !SAMPLES[name]) return false;
  const src = ctx.createBufferSource(); src.buffer = SAMPLES[name];
  src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary);
  const g = ctx.createGain(); g.gain.value = gain * (0.85 + Math.random() * 0.3);
  src.connect(g); g.connect(master); src.start(ctx.currentTime + when);
  return true;
}

export function setSound(on) { enabled = on; if (master) master.gain.value = on ? 0.8 : 0; }
export function soundOn() { return enabled; }

function noise(dur, { type = 'bandpass', f0 = 1200, f1 = 600, q = 1, gain = 0.5, attack = 0.005, when = 0 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const src = ctx.createBufferSource(); src.buffer = noiseBuf;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t, Math.random()); src.stop(t + dur + 0.05);
}

function tone(freq, dur, { type = 'sine', gain = 0.3, when = 0, slide = 1, attack = 0.002 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide !== 1) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}

export const sfx = {
  swing(weight = 1) {   // whoosh, heavier = lower and longer
    if (sample(weight > 1.4 ? 'swing_heavy' : 'swing', { gain: 0.55 + 0.1 * Math.min(weight, 2), rate: 1.08 - Math.min(weight, 2.5) * 0.08 })) return;
    noise(0.18 + 0.12 * weight, { f0: 2400 / weight, f1: 500 / weight, q: 1.4, gain: 0.25 + 0.1 * weight, attack: 0.04 });
  },
  hitFlesh(weight = 1) {  // ash-flesh impact: thump plus crunch
    if (sample(pick('hit_slice1', 'hit_slice2', 'hit_flesh'), { gain: 0.85 })) { if (weight > 1.3) sample('heavy_hit', { gain: 0.55 * Math.min(weight, 2), rate: 0.95 }); return; }
    tone(90 / weight, 0.16, { type: 'sine', gain: 0.5, slide: 0.5 });
    noise(0.12, { type: 'lowpass', f0: 1800, f1: 300, gain: 0.5 });
    noise(0.25, { type: 'highpass', f0: 3000, f1: 2000, gain: 0.08, when: 0.02 });
  },
  block() {
    if (sample('block', { gain: 0.8 })) return;
    tone(420, 0.25, { type: 'triangle', gain: 0.18 }); tone(630, 0.2, { type: 'square', gain: 0.05 });
    noise(0.1, { f0: 3000, f1: 1500, q: 2, gain: 0.3 });
  },
  parry(perfect) {     // bright ringing clang
    if (sample('parry', { gain: perfect ? 1 : 0.8, rate: perfect ? 1.06 : 0.96, vary: 0.03 })) { if (perfect) tone(1960, 0.9, { gain: 0.04 }); return; }
    const base = perfect ? 980 : 760;
    [1, 2.76, 5.4, 8.9].forEach((m, i) => tone(base * m, perfect ? 1.1 : 0.6, { type: 'sine', gain: 0.22 / (i + 1) }));
    noise(0.08, { f0: 6000, f1: 3000, q: 1, gain: 0.5 });
    tone(140, 0.2, { gain: 0.35, slide: 0.6 });
  },
  playerHurt() { if (sample(pick('hurt1', 'hurt2'), { gain: 0.8 })) { sample('hit_armor', { gain: 0.35 }); return; } tone(160, 0.25, { type: 'sawtooth', gain: 0.12, slide: 0.5 }); noise(0.2, { type: 'lowpass', f0: 900, f1: 200, gain: 0.45 }); },
  dodge() { if (sample('dodge', { gain: 0.6 })) return; noise(0.25, { type: 'lowpass', f0: 700, f1: 200, gain: 0.25, attack: 0.03 }); },
  postureBreak() { sample('heavy_hit', { gain: 0.8, rate: 0.85 }); tone(220, 0.6, { type: 'triangle', gain: 0.3, slide: 0.5 }); noise(0.5, { type: 'lowpass', f0: 2500, f1: 200, gain: 0.4 }); },
  finisher() { sample('heavy_hit', { gain: 1, rate: 0.8 }); sample(pick('hit_slice1', 'hit_slice2'), { gain: 0.8, when: 0.05 }); tone(60, 0.8, { gain: 0.6, slide: 0.5 }); noise(0.6, { type: 'lowpass', f0: 3000, f1: 100, gain: 0.6 }); },
  glint() { tone(2600, 0.18, { gain: 0.05 }); tone(3900, 0.12, { gain: 0.03, when: 0.02 }); },
  telegraph() { tone(300, 0.35, { type: 'sawtooth', gain: 0.07, slide: 1.8 }); tone(310, 0.35, { type: 'sawtooth', gain: 0.07, slide: 1.8 }); },
  flame() { noise(0.9, { type: 'lowpass', f0: 400, f1: 4000, gain: 0.55, attack: 0.05 }); tone(70, 0.9, { gain: 0.5, slide: 0.6 }); },
  heal() { [523, 659, 784].forEach((f, i) => tone(f, 0.6, { gain: 0.08, when: i * 0.08 })); },
  step(heavy = false, sp = 0) { if (!heavy && footfall(sp > 3.6, 0.55)) { noise(0.06, { type: 'lowpass', f0: 260, f1: 90, gain: 0.08 }); return; } noise(0.08, { type: 'lowpass', f0: heavy ? 300 : 600, f1: 100, gain: heavy ? 0.5 : 0.12 }); },
  slam() { tone(45, 1.0, { gain: 0.7, slide: 0.6 }); noise(0.8, { type: 'lowpass', f0: 1500, f1: 60, gain: 0.7 }); },
  bossRoar() { tone(70, 1.6, { type: 'sawtooth', gain: 0.15, slide: 0.7, attack: 0.2 }); noise(1.6, { type: 'bandpass', f0: 300, f1: 120, q: 3, gain: 0.4, attack: 0.2 }); },
  shrine() { [392, 494, 587, 784].forEach((f, i) => tone(f, 1.4, { gain: 0.07, when: i * 0.12, attack: 0.05 })); },
  death() { if (sample('death', { gain: 0.9, vary: 0 })) return; tone(110, 2.0, { type: 'triangle', gain: 0.25, slide: 0.5, attack: 0.1 }); },
  // footsteps of others, quieter with distance: 'man' armoured, 'beast' heavy enough to feel
  enemyStep(kind, near) {
    if (near <= 0.02) return;
    if (kind === 'beast') { noise(0.35, { type: 'lowpass', f0: 260, f1: 45, gain: 0.7 * near, attack: 0.004 }); tone(48, 0.3, { gain: 0.35 * near, slide: 0.7 }); return; }
    if (kind === 'paw') { noise(0.05, { type: 'lowpass', f0: 900, f1: 200, gain: 0.12 * near }); return; }
    if (!footfall(false, 0.32 * near)) noise(0.07, { type: 'lowpass', f0: 500, f1: 100, gain: 0.1 * near });
    if (kind === 'man' && Math.random() < 0.5) noise(0.05, { type: 'bandpass', f0: 3800, f1: 2600, q: 3, gain: 0.04 * near, when: 0.02 });   // a rattle of mail
  },
  // an ash hound's howl: a voice that rises, wavers and falls, with breath under it
  howl(near = 1) {
    if (!ctx || near <= 0.02) return;
    const t = ctx.currentTime, f0 = 330 + Math.random() * 60, dur = 1.6 + Math.random() * 0.4;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0 * 0.7, t); o.frequency.exponentialRampToValueAtTime(f0 * 1.25, t + 0.35); o.frequency.setValueAtTime(f0 * 1.25, t + dur * 0.6); o.frequency.exponentialRampToValueAtTime(f0 * 0.75, t + dur);
    const vib = ctx.createOscillator(); vib.frequency.value = 5.5; const vg = ctx.createGain(); vg.gain.value = f0 * 0.025; vib.connect(vg); vg.connect(o.frequency);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f0 * 2.2; bp.Q.value = 2.2;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16 * near, t + 0.25); g.gain.setValueAtTime(0.16 * near, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(bp); bp.connect(lp); lp.connect(g); g.connect(master); o.start(t); vib.start(t); o.stop(t + dur + 0.05); vib.stop(t + dur + 0.05);
    noise(dur * 0.8, { type: 'bandpass', f0: 1400, f1: 900, q: 1.2, gain: 0.05 * near, attack: 0.2 });
  },
  // a snarl (hound) or a deep rumble (the beast): a rough voice shaken by a fast tremor
  growl(near = 1, deep = false) {
    if (!ctx || near <= 0.02) return;
    const t = ctx.currentTime, dur = deep ? 0.9 : 0.45, f0 = deep ? 55 + Math.random() * 10 : 120 + Math.random() * 30;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * (deep ? 0.8 : 1.3), t + dur);
    const am = ctx.createOscillator(); am.frequency.value = deep ? 18 : 28; const amg = ctx.createGain(); amg.gain.value = 0.5;
    const g = ctx.createGain(); g.gain.value = 0;
    const vca = ctx.createGain(); vca.gain.value = 0.5; am.connect(amg); amg.connect(vca.gain);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = deep ? 420 : 900; lp.Q.value = 3;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime((deep ? 0.5 : 0.22) * near, t + 0.06); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(vca); vca.connect(lp); lp.connect(g); g.connect(master); o.start(t); am.start(t); o.stop(t + dur + 0.05); am.stop(t + dur + 0.05);
    noise(dur * 0.7, { type: 'bandpass', f0: deep ? 300 : 1200, f1: deep ? 160 : 700, q: 1.5, gain: (deep ? 0.12 : 0.06) * near, attack: 0.03 });
  },
  heartbeat(f = 1) { tone(52, 0.12, { gain: 0.35 * f, slide: 0.8 }); tone(48, 0.1, { gain: 0.25 * f, slide: 0.8, when: 0.17 }); },
  breathless() { sample('breath_m', { gain: 0.5, vary: 0.03 }); },
  reward() { sample('levelup', { gain: 0.55, vary: 0 }); },
  felled(great) { sample(great ? 'great_felled' : 'felled', { gain: 0.8, vary: 0 }); },
  unsheath() { sample('unsheath', { gain: 0.6 }); },
  thud() { noise(0.28, { type: 'lowpass', f0: 380, f1: 55, gain: 0.55, attack: 0.004 }); },
  crumble() { noise(0.6, { type: 'lowpass', f0: 1200, f1: 100, gain: 0.35, attack: 0.02 }); },
};

function startAmbience() {
  // Low wind and a distant drone; very quiet so combat sounds stay readable.
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 320; f.Q.value = 0.6;
  const g = ctx.createGain(); g.gain.value = 0.05;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.08;
  const lg = ctx.createGain(); lg.gain.value = 180;
  lfo.connect(lg); lg.connect(f.frequency); lfo.start();
  src.connect(f); f.connect(g); g.connect(master); src.start();
  const drone = ctx.createOscillator(); drone.type = 'sine'; drone.frequency.value = 55;
  const dg = ctx.createGain(); dg.gain.value = 0.03;
  drone.connect(dg); dg.connect(master); drone.start();
  // running water: two filtered noise layers, loud only near the river (see setRiver)
  const rs = ctx.createBufferSource(); rs.buffer = noiseBuf; rs.loop = true; rs.playbackRate.value = 0.7;
  const rf = ctx.createBiquadFilter(); rf.type = 'bandpass'; rf.frequency.value = 900; rf.Q.value = 0.5;
  const rf2 = ctx.createBiquadFilter(); rf2.type = 'highshelf'; rf2.frequency.value = 3000; rf2.gain.value = -12;
  const rg = ctx.createGain(); rg.gain.value = 0;
  const bl = ctx.createOscillator(); bl.frequency.value = 0.7; const blg = ctx.createGain(); blg.gain.value = 260; bl.connect(blg); blg.connect(rf.frequency); bl.start();   // babble
  rs.connect(rf); rf.connect(rf2); rf2.connect(rg); rg.connect(master); rs.start();
  ambience = { g, dg, rg, f };
}

export function setRiver(near) {   // 0 far .. 1 standing on the bank
  if (!ambience || !ctx) return;
  ambience.rg.gain.setTargetAtTime(near * 0.22, ctx.currentTime, 0.4);
}
export function setWind(gust) {   // swell the wind with the gusts that bend the grass
  if (!ambience || !ctx) return;
  if (wind) { wind.g.gain.setTargetAtTime(0.24 + gust * 0.3, ctx.currentTime, 0.8); ambience.g.gain.setTargetAtTime(0.01 + gust * 0.02, ctx.currentTime, 0.6); return; }
  ambience.g.gain.setTargetAtTime(0.04 + gust * 0.07, ctx.currentTime, 0.6);
}

// a fire crackling nearby: a soft roar of breath and the odd sharp pop of resin, louder the closer you stand
let fire = null;
export function setFire(near) {
  if (!ctx || !noiseBuf) return;
  if (!fire) {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true; src.playbackRate.value = 0.6;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 0.5;
    const g = ctx.createGain(); g.gain.value = 0; src.connect(f); f.connect(g); g.connect(master); src.start();
    fire = { g, near: 0 };
  }
  fire.near = near;
  fire.g.gain.setTargetAtTime(near * 0.09, ctx.currentTime, 0.4);
  if (near > 0.05 && Math.random() < near * 0.12) noise(0.015 + Math.random() * 0.02, { type: 'highpass', f0: 2500 + Math.random() * 3000, f1: 1800, gain: (0.08 + Math.random() * 0.18) * near, attack: 0.001 });
}

// a great bell somewhere in the capital, far off and muffled, every minute or so
let bellT = 25;
export function ambientTick(dt, calm = 1) {
  if (!ctx || !enabled) return;
  bellT -= dt; if (bellT > 0) return;
  bellT = 55 + Math.random() * 40;
  if (calm < 0.5) return;
  const t0 = ctx.currentTime, f0 = 98 + Math.random() * 6;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.connect(master);
  for (let k = 0; k < 3; k++) {   // three slow strokes
    const t = t0 + k * 3.2;
    [[1, 0.05], [2, 0.03], [2.4, 0.022], [3, 0.015], [4.2, 0.01], [5.4, 0.006]].forEach(([m, g]) => {
      const o = ctx.createOscillator(); o.frequency.value = f0 * m * (1 + (Math.random() - 0.5) * 0.004);
      const gn = ctx.createGain(); gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(g, t + 0.02);
      gn.gain.exponentialRampToValueAtTime(0.0001, t + 6 - m * 0.6);
      o.connect(gn); gn.connect(lp); o.start(t); o.stop(t + 6.2);
    });
  }
}

export function setTension(level) {   // 0 calm .. 1 boss
  if (!ambience || !ctx) return;
  ambience.dg.gain.setTargetAtTime(0.03 + level * 0.06, ctx.currentTime, 1.5);
}

// the Android app silences the game when you leave it
window.__gothAudio = { suspend() { try { ctx && ctx.suspend(); } catch (e) { } }, resume() { try { ctx && ctx.resume(); } catch (e) { } } };
