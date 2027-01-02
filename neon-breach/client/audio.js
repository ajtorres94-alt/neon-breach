// Sounds are recordings mixed by art/sounds.py (client/sounds); each one has a synthesised stand-in below that plays until it has loaded, or if it is missing.
// Procedural audio, designed to sit closer to a AAA shooter mix than a chiptune: layered gunshots (crack + body + sub thump +
// reverberant tail), metallic reload foley, convolution reverb on a send bus, a soft-clip "punch" stage on weapons, and a
// cyberpunk score: synthwave / dark-electro with four-on-the-floor kick, rolling bass, arps and lead stabs (menu 130 bpm, match 170 bpm).
// Buses: master -> { sfx, ui, music } ; sfx and music also feed a shared reverb.

let ctx = null, buses = null, noiseBuf = null, rainNodes = null, musicTimer = null, gunBus = null, musicMode = null;
const vol = { master: 0.8, sfx: 1, ui: 0.8, music: 0.5 };

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC({ latencyHint: 'interactive' });
  const master = ctx.createGain(), sfx = ctx.createGain(), ui = ctx.createGain(), music = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.22;
  sfx.connect(master); ui.connect(master); music.connect(master); master.connect(comp); comp.connect(ctx.destination);
  buses = { master, sfx, ui, music };
  // 4 s of noise, pink-ish (smoother than white) so filtered noise sounds less hissy
  const len = ctx.sampleRate * 4;
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.28 * 0.5 + w * 0.5; }
  // three places to stand, each with its own echo: an open street between brick walls, a small room, a tunnel. The listener's place decides which one hears the sounds
  const space = (secs, decay, bright, early, seed) => {
    const n = Math.floor(ctx.sampleRate * secs), ir = ctx.createBuffer(2, n, ctx.sampleRate); let r = seed; const rnd = () => (r = (r * 16807) % 2147483647) / 1073741823.5 - 1;
    for (let c = 0; c < 2; c++) { const ch = ir.getChannelData(c); let lp1 = 0; for (let i = 0; i < n; i++) { const u = i / n; lp1 += (rnd() - lp1) * bright * (1 - 0.75 * u); ch[i] = lp1 * Math.exp(-decay * u) * (i < ctx.sampleRate * 0.012 ? 0.15 : 1); } for (const [d, g] of early) { const at = Math.floor((d + c * 0.0017) * ctx.sampleRate); for (let k = 0; k < 40 && at + k < n; k++) ch[at + k] += g * (c ? -1 : 1) * rnd() * (1 - k / 40) * 2.2; } }
    const v = ctx.createConvolver(); v.buffer = ir; return v;
  };
  buses.revIn = ctx.createGain(); buses.spaces = {};
  for (const [k, v, w] of [['street', space(2.2, 6.2, 0.42, [[0.041, 0.5], [0.073, 0.42], [0.118, 0.3], [0.19, 0.2]], 11), 0.5], ['room', space(0.6, 5.5, 0.6, [[0.006, 0.6], [0.011, 0.5], [0.017, 0.4], [0.026, 0.3]], 23), 0.55], ['tunnel', space(3.4, 5.6, 0.34, [[0.013, 0.6], [0.027, 0.5], [0.043, 0.45], [0.066, 0.35], [0.1, 0.3]], 37), 0.6]]) { const g = ctx.createGain(), wet = ctx.createGain(); g.gain.value = k === 'street' ? 1 : 0; wet.gain.value = w; buses.revIn.connect(g); g.connect(v); v.connect(wet); wet.connect(sfx); buses.spaces[k] = g; }
  // weapon "punch" stage: soft saturation then a gentle high shelf for bite
  const shaper = ctx.createWaveShaper(), curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 2.2) / Math.tanh(2.2); }
  shaper.curve = curve; shaper.oversample = '2x';
  gunBus = ctx.createGain(); gunBus.gain.value = 0.9; gunBus.connect(shaper); shaper.connect(sfx);
  setVolumes(vol);
  loadSamples();
}

export function setVolumes(v) {
  Object.assign(vol, v);
  if (!buses) return;
  buses.master.gain.value = vol.master; buses.sfx.gain.value = vol.sfx; buses.ui.gain.value = vol.ui; buses.music.gain.value = vol.music;
}

/** Route a node to a bus with optional pan and reverb send. */
function out(node, bus, pan = 0, send = 0) {
  let n = node;
  if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); n.connect(p); n = p; }
  n.connect(bus === 'gun' ? gunBus : buses[bus]);
  if (send > 0 && buses.revIn) { const s = ctx.createGain(); s.gain.value = send; n.connect(s); s.connect(buses.revIn); }
}

function adsr(g, t, a, peak, d, hold = 0) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), t + a);
  if (hold) g.gain.setValueAtTime(Math.max(0.0002, peak), t + a + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + d);
}

/** Filtered noise burst. o: {q, a (attack), send, curveHold} */
function noise(bus, t, dur, peak, type, f0, f1, pan = 0, o = {}) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = o.q || 0.7;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain(); adsr(g, t, o.a || 0.002, peak, dur);
  src.connect(f); f.connect(g); out(g, bus, pan, o.send || 0);
  src.start(t, Math.random() * 3); src.stop(t + dur + (o.a || 0.002) + 0.05);
}

/** Oscillator note. o: {a, send, detune, hold, lp (low-pass cutoff)} */
function tone(bus, t, f0, f1, dur, peak, type = 'sine', pan = 0, o = {}) {
  const osc = ctx.createOscillator(); osc.type = type; osc.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + (o.slide || dur));
  if (o.detune) osc.detune.value = o.detune;
  const g = ctx.createGain(); adsr(g, t, o.a || 0.004, peak, dur, o.hold || 0);
  let n = osc; if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; osc.connect(f); n = f; }
  n.connect(g); out(g, bus, pan, o.send || 0);
  osc.start(t); osc.stop(t + (o.a || 0.004) + (o.hold || 0) + dur + 0.05);
}

// ------------------------------------------------------------------ weapons
// crack: bright transient; body: mid "blast"; thump: sub; tail: reverberant decay length; bright: crack cutoff
const GP = {
  pistol:   { crack: 0.7, body: 0.55, thump: 0.5, tail: 0.5, bright: 5200, bodyF: 1400, tf: 150, len: 0.09 },
  smg:      { crack: 0.6, body: 0.5, thump: 0.4, tail: 0.35, bright: 5600, bodyF: 1700, tf: 170, len: 0.07 },
  rifle:    { crack: 0.85, body: 0.8, thump: 0.8, tail: 0.9, bright: 4200, bodyF: 1000, tf: 110, len: 0.12 },
  shotgun:  { crack: 0.8, body: 1.0, thump: 1.1, tail: 0.9, bright: 3200, bodyF: 700, tf: 85, len: 0.2 },
  sniper:   { crack: 1.0, body: 0.95, thump: 1.2, tail: 1.8, bright: 3600, bodyF: 800, tf: 70, len: 0.22 },
  revolver: { crack: 0.9, body: 0.95, thump: 1.0, tail: 1.1, bright: 3800, bodyF: 800, tf: 95, len: 0.16 },
  deagle:   { crack: 1.0, body: 1.0, thump: 1.1, tail: 1.2, bright: 4000, bodyF: 850, tf: 85, len: 0.18 },
  mp5:      { crack: 0.55, body: 0.5, thump: 0.4, tail: 0.35, bright: 5000, bodyF: 1600, tf: 180, len: 0.07 },
  p90:      { crack: 0.45, body: 0.4, thump: 0.3, tail: 0.3, bright: 6600, bodyF: 2200, tf: 220, len: 0.06 },
  aug:      { crack: 0.8, body: 0.7, thump: 0.7, tail: 0.8, bright: 4600, bodyF: 1100, tf: 120, len: 0.11 },
  m4:       { crack: 0.85, body: 0.75, thump: 0.75, tail: 0.85, bright: 4400, bodyF: 1050, tf: 115, len: 0.11 },
  mossberg: { crack: 0.85, body: 1.05, thump: 1.15, tail: 1.0, bright: 3000, bodyF: 650, tf: 80, len: 0.22 },
  spas:     { crack: 0.8, body: 1.0, thump: 1.1, tail: 0.9, bright: 3300, bodyF: 720, tf: 85, len: 0.2 },
};
function shot(t, v, p, c, extra = {}) {
  const pk = v * (extra.gain || 1);
  noise('gun', t, 0.03 + c.len * 0.15, 0.9 * c.crack * pk, 'highpass', c.bright, c.bright * 0.5, p, { q: 0.5, a: 0.0008, send: 0.1 });     // supersonic crack
  noise('gun', t, c.len, 0.85 * c.body * pk, 'bandpass', c.bodyF * 1.8, c.bodyF * 0.35, p, { q: 0.9, a: 0.0015, send: 0.25 });             // blast body
  tone('gun', t, c.tf * 1.9, c.tf * 0.42, 0.12 + c.thump * 0.1, 0.9 * c.thump * pk, 'sine', p, { a: 0.001, slide: 0.12 });                // chest thump
  tone('gun', t, c.tf * 0.7, c.tf * 0.3, 0.2 + c.thump * 0.12, 0.45 * c.thump * pk, 'triangle', p, { a: 0.003, lp: 400 });                // sub
  noise('sfx', t + 0.02, 0.25 + c.tail * 0.5, 0.35 * c.tail * pk, 'lowpass', 1800, 140, p, { q: 0.4, a: 0.01, send: 0.9 });                // room tail
  if (extra.mech) extra.mech(t + (extra.mechDelay || 0.11), pk, p);
}
const clack = (t, v, p, f = 2600) => { noise('sfx', t, 0.025, 0.28 * v, 'bandpass', f, f * 0.6, p, { q: 3, a: 0.0005 }); tone('sfx', t, f * 0.5, f * 0.3, 0.03, 0.12 * v, 'triangle', p, { a: 0.0005 }); };
const GUN = {
  pistol: (t, v, p) => shot(t, v, p, GP.pistol), smg: (t, v, p) => shot(t, v, p, GP.smg), rifle: (t, v, p) => shot(t, v, p, GP.rifle),
  mp5: (t, v, p) => shot(t, v, p, GP.mp5), p90: (t, v, p) => shot(t, v, p, GP.p90), aug: (t, v, p) => shot(t, v, p, GP.aug), m4: (t, v, p) => shot(t, v, p, GP.m4),
  revolver: (t, v, p) => shot(t, v, p, GP.revolver), deagle: (t, v, p) => shot(t, v, p, GP.deagle),
  shotgun: (t, v, p) => shot(t, v, p, GP.shotgun, { mech: (tt, pk, pp) => { clack(tt, pk, pp, 1800); clack(tt + 0.09, pk, pp, 2400); }, mechDelay: 0.16 }),
  mossberg: (t, v, p) => shot(t, v, p, GP.mossberg, { mech: (tt, pk, pp) => { noise('sfx', tt, 0.09, 0.3 * pk, 'bandpass', 1200, 700, pp, { q: 2 }); clack(tt + 0.07, pk, pp, 1500); clack(tt + 0.17, pk, pp, 2200); }, mechDelay: 0.22 }),
  spas: (t, v, p) => shot(t, v, p, GP.spas, { mech: (tt, pk, pp) => { clack(tt, pk, pp, 1700); clack(tt + 0.1, pk, pp, 2300); }, mechDelay: 0.18 }),
  sniper: (t, v, p) => shot(t, v, p, GP.sniper, { mech: (tt, pk, pp) => { clack(tt, pk, pp, 1400); clack(tt + 0.12, pk, pp, 2000); clack(tt + 0.5, pk, pp, 1600); clack(tt + 0.62, pk, pp, 2600); }, mechDelay: 0.35 }),
  launcher: (t, v, p) => {
    noise('sfx', t, 0.5, 0.6 * v, 'bandpass', 5000, 600, p, { q: 0.6, a: 0.01, send: 0.4 });                  // backblast whoosh
    noise('gun', t, 0.12, 0.8 * v, 'lowpass', 3000, 300, p, { a: 0.001 });
    tone('gun', t, 110, 36, 0.5, 0.9 * v, 'sine', p, { a: 0.002 });
    noise('sfx', t + 0.05, 1.3, 0.3 * v, 'lowpass', 1500, 120, p, { a: 0.05, send: 1 });
  },
  golden: (t, v, p) => {
    shot(t, v, p, GP.deagle, { gain: 1.05 });
    for (const [f, d] of [[1760, 0.9], [2637, 0.6], [3520, 0.4]]) tone('sfx', t + 0.01, f, f * 0.995, 0.7, 0.07 * v * d, 'sine', p, { send: 0.6 });   // ringing shimmer
  },
};

// ------------------------------------------------------------------ everything else
const mV = (v) => (v == null ? 1 : v);
const SOUNDS = {
  // magazine out, mag in, bolt/charging handle
  reload: (t, v, p) => {
    noise('sfx', t + 0.05, 0.05, 0.3 * v, 'bandpass', 900, 400, 0, { q: 2 }); tone('sfx', t + 0.05, 220, 120, 0.06, 0.18 * v, 'triangle');   // release + mag slides out
    clack(t + 0.12, v, 0, 3200);
    noise('sfx', t + 0.58, 0.07, 0.35 * v, 'lowpass', 900, 250, 0, { a: 0.001 }); tone('sfx', t + 0.58, 150, 70, 0.08, 0.4 * v, 'sine');     // mag seated
    clack(t + 0.6, v, 0, 2200);
    noise('sfx', t + 0.9, 0.12, 0.3 * v, 'bandpass', 2400, 900, 0, { q: 1.5 }); clack(t + 0.98, v, 0, 2900); clack(t + 1.06, v * 0.8, 0, 1900);   // charging handle
  },
  // reload cues, fired by the first-person reload animation (client/reload.js) at the moment each action happens
  magout: (t, v) => { noise('sfx', t, 0.04, 0.3 * v, 'bandpass', 900, 400, 0, { q: 2 }); tone('sfx', t, 240, 120, 0.06, 0.18 * v, 'triangle'); noise('sfx', t + 0.05, 0.09, 0.14 * v, 'bandpass', 1600, 700, 0, { q: 1.2, a: 0.01 }); },
  magin: (t, v) => { noise('sfx', t, 0.06, 0.4 * v, 'lowpass', 900, 250, 0, { a: 0.001 }); tone('sfx', t, 150, 70, 0.08, 0.42 * v, 'sine'); clack(t + 0.015, v, 0, 2300); },
  rack: (t, v) => { noise('sfx', t, 0.1, 0.3 * v, 'bandpass', 2400, 900, 0, { q: 1.5 }); clack(t + 0.07, v, 0, 2900); clack(t + 0.14, v * 0.8, 0, 1900); },
  cyl: (t, v) => { clack(t, v, 0, 1400); noise('sfx', t + 0.03, 0.07, 0.2 * v, 'bandpass', 1800, 900, 0, { q: 2 }); },
  eject: (t, v) => { clack(t, v, 0, 2800); for (let i = 0; i < 4; i++) tone('sfx', t + 0.06 + i * 0.05 + Math.random() * 0.03, 3600 + Math.random() * 1500, 3200, 0.1, 0.09 * v, 'sine', 0, { a: 0.0005, send: 0.3 }); },
  loader: (t, v) => { noise('sfx', t, 0.06, 0.28 * v, 'bandpass', 2200, 800, 0, { q: 2 }); clack(t + 0.02, v, 0, 2000); clack(t + 0.06, 0.7 * v, 0, 2600); },
  cylclose: (t, v) => { noise('sfx', t, 0.05, 0.3 * v, 'lowpass', 1300, 300, 0, { a: 0.001 }); clack(t + 0.02, v, 0, 1500); tone('sfx', t, 190, 90, 0.07, 0.3 * v, 'sine'); },
  shell: (t, v) => { tone('sfx', t, 1100, 700, 0.06, 0.16 * v, 'triangle', 0, { a: 0.001 }); clack(t + 0.01, 0.7 * v, 0, 1700); noise('sfx', t, 0.05, 0.1 * v, 'bandpass', 900, 500, 0, { q: 2 }); },
  pump: (t, v) => { noise('sfx', t, 0.1, 0.3 * v, 'bandpass', 1200, 700, 0, { q: 2 }); clack(t + 0.07, v, 0, 1500); clack(t + 0.2, v, 0, 2200); tone('sfx', t + 0.2, 160, 80, 0.07, 0.25 * v, 'sine'); },
  boltup: (t, v) => { clack(t, v, 0, 1200); noise('sfx', t + 0.02, 0.05, 0.14 * v, 'bandpass', 2000, 900, 0, { q: 2 }); },
  boltback: (t, v) => { noise('sfx', t, 0.14, 0.24 * v, 'bandpass', 1500, 600, 0, { q: 1.5, a: 0.03 }); clack(t + 0.14, v, 0, 1800); },
  boltfwd: (t, v) => { noise('sfx', t, 0.12, 0.24 * v, 'bandpass', 1500, 600, 0, { q: 1.5, a: 0.03 }); clack(t + 0.12, v, 0, 2000); tone('sfx', t + 0.12, 140, 70, 0.07, 0.3 * v, 'sine'); },
  bolt: (t, v) => { clack(t, v, 0, 1500); clack(t + 0.05, 0.7 * v, 0, 2400); },
  rocketin: (t, v) => { noise('sfx', t, 0.4, 0.22 * v, 'bandpass', 800, 400, 0, { q: 1, a: 0.12 }); tone('sfx', t + 0.38, 120, 60, 0.12, 0.4 * v, 'sine'); clack(t + 0.38, v, 0, 1200); },
  rocketlock: (t, v) => { clack(t, v, 0, 1300); clack(t + 0.06, 0.8 * v, 0, 2100); tone('sfx', t + 0.1, 1500, 1500, 0.05, 0.08 * v, 'sine'); },
  // other players dying: a short grunt, then the body hitting the floor
  dieo: (t, v, p) => { const f = 0.9 + Math.random() * 0.3; noise('sfx', t, 0.32, 0.4 * v, 'bandpass', 650 * f, 280, p, { q: 2.5, a: 0.03 }); tone('sfx', t, 150 * f, 70, 0.3, 0.3 * v, 'sawtooth', p, { a: 0.02, lp: 700 }); noise('sfx', t + 0.05, 0.2, 0.12 * v, 'highpass', 2500, 1500, p, { a: 0.04 }); },
  thud: (t, v, p) => { tone('sfx', t, 80, 36, 0.28, 0.6 * v, 'sine', p, { a: 0.002 }); noise('sfx', t, 0.16, 0.38 * v, 'lowpass', 650, 120, p, { a: 0.002, send: 0.3 }); noise('sfx', t + 0.01, 0.06, 0.15 * v, 'bandpass', 2200, 900, p, { q: 1.5 }); },
  empty: (t, v) => { clack(t, 0.8 * v, 0, 1800); tone('sfx', t, 260, 140, 0.04, 0.12 * v, 'triangle'); },
  // you hit something: meat, never a beep (the recordings are in client/sounds; these stand in until they have loaded)
  hit: (t) => { noise('ui', t, 0.05, 0.35, 'lowpass', 1100, 300, 0, { a: 0.0008 }); tone('ui', t, 170, 80, 0.07, 0.35, 'sine', 0, { a: 0.001 }); },
  headshot: (t) => { noise('ui', t, 0.03, 0.4, 'bandpass', 2600, 900, 0, { q: 1, a: 0.0005 }); noise('ui', t + 0.015, 0.12, 0.4, 'lowpass', 1500, 250, 0, { a: 0.002 }); tone('ui', t, 150, 60, 0.12, 0.45, 'sine', 0, { a: 0.001 }); },
  kill: (t) => { tone('ui', t, 130, 42, 0.26, 0.6, 'sine', 0, { a: 0.001 }); noise('ui', t, 0.09, 0.5, 'lowpass', 1400, 260, 0, { a: 0.001 }); noise('ui', t + 0.05, 0.22, 0.28, 'bandpass', 900, 320, 0, { q: 1.4, a: 0.02 }); },
  killhead: (t) => { SOUNDS.kill(t); noise('ui', t, 0.035, 0.5, 'bandpass', 2300, 800, 0, { q: 1, a: 0.0005 }); },
  hurt: (t, v) => { noise('sfx', t, 0.18, 0.5, 'lowpass', 1200, 200, 0, { a: 0.002 }); tone('sfx', t, 110, 50, 0.2, 0.55, 'sine'); noise('sfx', t, 0.08, 0.25, 'bandpass', 2500, 900, 0, { q: 1.5, a: 0.001 }); },
  die: (t) => { tone('sfx', t, 90, 34, 1.2, 0.7, 'sine', 0, { send: 0.5 }); noise('sfx', t, 0.9, 0.4, 'lowpass', 900, 80, 0, { a: 0.02, send: 0.8 }); noise('sfx', t + 0.15, 0.25, 0.25, 'bandpass', 1800, 400, 0, { q: 1 }); },
  pickup: (t) => { tone('ui', t, 880, 880, 0.18, 0.22, 'sine', 0, { send: 0.4 }); tone('ui', t + 0.07, 1320, 1320, 0.28, 0.2, 'sine', 0, { send: 0.4 }); noise('ui', t, 0.05, 0.15, 'bandpass', 4000, 2000, 0, { q: 2 }); },
  weapon: (t, v, p) => { clack(t, 1.1, 0, 2000); clack(t + 0.06, 0.9, 0, 3000); tone('ui', t, 200, 120, 0.1, 0.3, 'triangle'); tone('ui', t + 0.1, 1175, 1175, 0.3, 0.14, 'sine', 0, { send: 0.4 }); },
  jump: (t, v) => { noise('sfx', t, 0.1, 0.12 * v, 'bandpass', 700, 1400, 0, { q: 0.6, a: 0.02 }); },
  land: (t, v) => { tone('sfx', t, 90, 40, 0.18, 0.55 * v, 'sine', 0, { a: 0.002 }); noise('sfx', t, 0.14, 0.3 * v, 'lowpass', 900, 150, 0, { a: 0.002 }); noise('sfx', t + 0.01, 0.07, 0.12 * v, 'bandpass', 2500, 1200, 0, { q: 1 }); },
  step: (t, v) => {
    const j = 0.85 + Math.random() * 0.3;
    tone('sfx', t, 95 * j, 45, 0.07, 0.22 * v, 'sine', 0, { a: 0.001 }); noise('sfx', t, 0.07, 0.16 * v, 'lowpass', 1100 * j, 300, 0, { a: 0.001 }); noise('sfx', t + 0.015, 0.05, 0.05 * v, 'bandpass', 3000 * j, 1500, 0, { q: 1 });
  },
  mine: (t, v) => { clack(t, v, 0, 1500); tone('sfx', t + 0.1, 1200, 1200, 0.07, 0.15 * v, 'sine'); tone('sfx', t + 0.2, 1600, 1600, 0.07, 0.15 * v, 'sine'); },
  beep: (t, v) => tone('sfx', t, 1500, 1500, 0.05, 0.1 * v, 'sine', 0, { a: 0.002 }),
  boom: (t, v, p) => {
    tone('gun', t, 120, 28, 1.6, 1.0 * v, 'sine', p, { a: 0.003, slide: 1.4, send: 0.5 });                       // sub drop
    noise('gun', t, 0.35, 1.0 * v, 'lowpass', 4000, 300, p, { a: 0.001, send: 0.5 });                              // blast
    noise('sfx', t + 0.05, 2.2, 0.55 * v, 'lowpass', 1400, 60, p, { a: 0.06, send: 1, q: 0.5 });                     // rumble + room
    for (let i = 0; i < 7; i++) noise('sfx', t + 0.2 + Math.random() * 1.0, 0.05, 0.12 * v, 'bandpass', 1500 + Math.random() * 3500, 800, p, { q: 2, send: 0.4 });   // debris
  },
  flag: (t) => { tone('ui', t, 392, 392, 0.4, 0.2, 'triangle', 0, { send: 0.5, lp: 2000 }); tone('ui', t + 0.1, 587, 587, 0.5, 0.2, 'triangle', 0, { send: 0.5, lp: 2000 }); },
  capture: (t) => { [392, 523, 659, 784].forEach((f, i) => { tone('ui', t + i * 0.1, f, f, 0.8, 0.18, 'sawtooth', 0, { send: 0.7, lp: 1800, a: 0.02 }); tone('ui', t + i * 0.1, f / 2, f / 2, 0.8, 0.15, 'sine'); }); tone('ui', t, 70, 40, 0.6, 0.5, 'sine'); },
  lost: (t) => { tone('ui', t, 220, 165, 1.0, 0.25, 'sawtooth', 0, { lp: 700, send: 0.7, a: 0.05 }); tone('ui', t, 55, 45, 1.2, 0.5, 'sine'); },
  tick: (t) => { noise('ui', t, 0.025, 0.25, 'bandpass', 3500, 2500, 0, { q: 3, a: 0.0005 }); tone('ui', t, 900, 600, 0.03, 0.12, 'sine'); },
  pinggo: (t, v) => { tone('ui', t, 760, 760, 0.07, 0.17 * v, 'sine', 0, { send: 0.25 }); tone('ui', t + 0.065, 1140, 1140, 0.16, 0.15 * v, 'sine', 0, { send: 0.3 }); },
  pingbad: (t, v) => { for (const d of [0, 0.1]) { tone('ui', t + d, 620, 470, 0.09, 0.2 * v, 'triangle', 0, { send: 0.2 }); tone('ui', t + d, 1240, 940, 0.06, 0.06 * v, 'square', 0, { lp: 2200 }); } },
  pingack: (t, v) => { tone('ui', t, 980, 980, 0.05, 0.13 * v, 'sine', 0, { send: 0.2 }); tone('ui', t + 0.05, 1470, 1470, 0.1, 0.12 * v, 'sine', 0, { send: 0.25 }); },
  callout: (t) => { tone('ui', t, 880, 880, 0.12, 0.2, 'sine', 0, { send: 0.3 }); tone('ui', t + 0.09, 1320, 1320, 0.2, 0.2, 'sine', 0, { send: 0.3 }); },
  camalert: (t) => { for (let i = 0; i < 3; i++) { tone('ui', t + i * 0.16, 1500, 1500, 0.09, 0.16, 'square', 0, { lp: 3200, send: 0.3 }); tone('ui', t + i * 0.16 + 0.08, 1000, 1000, 0.07, 0.12, 'square', 0, { lp: 2600 }); } },
  vote: (t) => { tone('ui', t, 660, 660, 0.12, 0.18, 'sine', 0, { send: 0.3 }); },
  start: (t) => { tone('ui', t, 55, 38, 1.4, 0.7, 'sine', 0, { send: 0.4 }); noise('ui', t, 0.9, 0.3, 'bandpass', 600, 4000, 0, { a: 0.3, q: 0.5, send: 0.6 }); [196, 294, 392].forEach(f => tone('ui', t + 0.05, f, f, 1.1, 0.12, 'sawtooth', 0, { lp: 1200, a: 0.05, send: 0.6 })); },
  win: (t) => { [262, 330, 392, 523, 659].forEach((f, i) => tone('ui', t + i * 0.13, f, f, 1.4, 0.16, 'sawtooth', 0, { lp: 1600, a: 0.03, send: 0.8 })); tone('ui', t, 65, 40, 1.8, 0.6, 'sine'); noise('ui', t, 0.2, 0.3, 'lowpass', 3000, 200, 0, { send: 0.5 }); },
  melee: (t, v) => noise('sfx', t, 0.2, 0.32 * mV(v), 'bandpass', 600, 2800, 0, { q: 1, a: 0.04 }),
  meleehit: (t, v) => { noise('sfx', t, 0.1, 0.5 * mV(v), 'lowpass', 1000, 150, 0, { a: 0.001 }); tone('sfx', t, 130, 55, 0.14, 0.6 * mV(v), 'sine', 0, { a: 0.001 }); noise('sfx', t, 0.05, 0.25 * mV(v), 'bandpass', 3000, 1500, 0, { q: 2 }); },
  throw: (t, v) => noise('sfx', t, 0.25, 0.3 * mV(v), 'bandpass', 900, 3600, 0, { q: 1.2, a: 0.06 }),
  tink: (t, v) => { tone('sfx', t, 3200, 3000, 0.25, 0.18 * mV(v), 'sine', 0, { a: 0.0005, send: 0.4 }); tone('sfx', t, 4800, 4600, 0.15, 0.08 * mV(v), 'sine', 0, { a: 0.0005 }); },
  laser: (t, v) => { clack(t, v, 0, 1800); tone('sfx', t + 0.1, 900, 1800, 0.25, 0.1 * mV(v), 'sine', 0, { a: 0.02 }); tone('sfx', t + 0.4, 1800, 1800, 0.06, 0.1 * mV(v), 'sine'); },
  click: (t) => { noise('ui', t, 0.02, 0.18, 'bandpass', 3000, 2000, 0, { q: 3, a: 0.0005 }); tone('ui', t, 700, 500, 0.03, 0.08, 'sine'); },
};

// ------------------------------------------------------------------ optional recorded samples
// Drop licensed / royalty-free audio files into client/sounds/ and list them in client/sounds/manifest.json:
//   { "gun:m4": ["m4_1.ogg", "m4_2.ogg"], "reload": "reload.wav", "boom": "explosion.ogg" }
// Any sound with an entry plays the recording (random variant, slight pitch jitter) instead of the synthesised one.
const samples = new Map();                       // name -> [AudioBuffer]
const loopAt = new Map();                        // name -> [start, end] of a seamless loop, in seconds
const LAST = /^(mus_|amb_|far)/;                 // the big ones are fetched after everything that has to be heard at once
async function loadSamples() {
  let man; try { const r = await fetch('sounds/manifest.json', { cache: 'no-cache' }); if (!r.ok) return; man = await r.json(); } catch { return; }      // no manifest: everything stays synthesised
  const jobs = []; for (const [name, spec] of Object.entries(man)) { const isLoop = spec && spec.f; for (const [i, f] of (isLoop ? [spec.f] : Array.isArray(spec) ? spec : [spec]).entries()) if (typeof f === 'string' && /^[\w .\-/]+$/.test(f) && !f.includes('..')) jobs.push({ name, f, loop: isLoop ? spec.loop : null, rank: (LAST.test(name) ? 100 : /^(gun:|groan|snarl|step|zdie|hurt|melee)/.test(name) ? 0 : 10) + i }); }
  jobs.sort((x, y) => x.rank - y.rank);
  const work = async () => { for (let j; (j = jobs.shift());) try { const r = await fetch('sounds/' + j.f); if (!r.ok) continue; const buf = await ctx.decodeAudioData(await r.arrayBuffer()); if (j.loop) loopAt.set(j.name, j.loop); if (!samples.has(j.name)) samples.set(j.name, []); samples.get(j.name).push(buf); if (j.name.startsWith('mus_') || j.name.startsWith('amb_')) refresh(); } catch { /* skip a bad file */ } };
  await Promise.all([1, 2, 3, 4].map(work));
}
const UI = new Set(['hit', 'headshot', 'kill', 'killhead', 'weapon', 'flag', 'capture', 'lost', 'tick', 'callout', 'pinggo', 'pingbad', 'pingack', 'camalert', 'vote', 'start', 'win', 'click', 'sting', 'stinghorde']);
const LEVEL = { 'gun:shotgun': 0.95, 'gun:spas': 0.95, 'gun:mossberg': 0.95, 'gun:sniper': 1, step: 0.42, stepin: 0.42, hit: 0.42, headshot: 0.62, kill: 0.8, killhead: 0.9, brass: 0.35, eject: 0.6, groan: 0.8, claw: 0.75, melee: 0.8, rasp: 0.9, far: 1, farin: 1, sting: 0.75, stinghorde: 0.9, win: 0.9, lost: 0.9 };
let voices = 0; const lastAt = new Map(), lastTake = new Map();
/** o: { vol, pan, occ (0..1 how much wall is in the way), d (metres), delay, rate } */
function playSample(name, v, p, o = {}) {
  const bufs = samples.get(name); if (!bufs) return false; const now = ctx.currentTime, big = v > 0.5;
  if (now - (lastAt.get(name) || -1) < (name.startsWith('gun:') ? 0.012 : 0.03) || voices > (big ? 60 : 38)) return true; lastAt.set(name, now);                      // thirty claws in one frame are heard as one
  let k = Math.floor(Math.random() * bufs.length); if (bufs.length > 1 && k === lastTake.get(name)) k = (k + 1) % bufs.length; lastTake.set(name, k);
  const src = ctx.createBufferSource(), ui = UI.has(name), g = ctx.createGain(), at = now + (o.delay || 0); src.buffer = bufs[k]; src.playbackRate.value = (o.rate || 1) * (ui ? 1 : 0.955 + Math.random() * 0.09); g.gain.value = v * (LEVEL[name] ?? 0.9); src.connect(g);
  let n = g; const cut = Math.min(20000, 21000 / (1 + (o.d || 0) * 0.05)) * (o.occ ? 1 - 0.955 * o.occ : 1);                                                         // air takes the top off far sounds, walls take nearly all of it
  if (cut < 17000) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.max(260, cut); f.Q.value = 0.4; g.connect(f); n = f; }
  out(n, ui ? 'ui' : 'sfx', p, ui ? 0 : name.startsWith('far') ? 0.15 : 0.14 + Math.min(0.5, (o.d || 0) * 0.022) + (o.occ ? 0.15 : 0));
  voices++; src.onended = () => { voices--; }; src.start(at); return true;
}

/** True when a recorded sample overrides this sound name. */
export const hasSample = (name) => samples.has(name);

/** Play a named sound. opts: {vol (0..1), pan (-1..1), occ, d, delay, rate} */
export function play(name, opts = {}) {
  if (!ctx || !buses) return;
  const v = opts.vol == null ? 1 : opts.vol, p = opts.pan || 0; if (!(v >= 0) || !isFinite(v)) return;
  if (samples.size && playSample(name, v, p, opts)) return;
  const t = ctx.currentTime + (opts.delay || 0);
  if (name.startsWith('gun:')) { const g = GUN[name.slice(4)]; if (g) g(t, v, p); return; }
  const s = SOUNDS[name]; if (s) s(t, v, p);
}

// ------------------------------------------------------------------ beds: loops whose level follows the game (the crowd, its feet, fires, your heart, the wind, the four layers of the score)
const beds = new Map();
function bed(name, level, pan = 0, tau = 0.4, bus = 'sfx') {
  if (!ctx || !samples.has(name)) return; let b = beds.get(name);
  if (!b) {
    if (level < 0.004) return; const src = ctx.createBufferSource(), g = ctx.createGain(), q = ctx.createStereoPanner ? ctx.createStereoPanner() : null, L = loopAt.get(name) || [0, 0]; src.buffer = samples.get(name)[0]; src.loop = true; if (L[1]) { src.loopStart = L[0]; src.loopEnd = L[1]; } g.gain.value = 0; src.connect(g);
    if (q) { g.connect(q); q.connect(buses[bus]); } else g.connect(buses[bus]); src.start(0, L[0]); beds.set(name, b = { src, g, q, quiet: 0 });
  }
  b.g.gain.setTargetAtTime(level, ctx.currentTime, tau); if (b.q) b.q.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), ctx.currentTime, 0.15);
  if (level < 0.004) { if (!b.quiet) b.quiet = ctx.currentTime; else if (ctx.currentTime - b.quiet > tau * 6 + 1 && !name.startsWith('mus_')) { b.src.stop(); beds.delete(name); } } else b.quiet = 0;
}
/** Levels for this moment: { roar (how loud the horde on its way is), roarNear (0 streets away, 1 on top of you), horde, hordePan, feet, fire, firePan, heart } (0..1). */
export function setBeds(o) { const rr = o.roar || 0, rn = o.roarNear || 0; bed('roarfar', rr * Math.cos(rn * 1.5708) * 1.0, (o.hordePan || 0) * 0.75, 0.7); bed('roarloop', rr * Math.sin(rn * 1.5708) * 1.15, (o.hordePan || 0) * 0.7, 0.45); bed('screechloop', Math.min(1, rr * 1.25) * Math.pow(Math.sin(rn * 1.5708), 0.8) * 0.95, (o.hordePan || 0) * 0.45, 0.45); bed('hordeloop', (o.horde || 0) * 0.85, (o.hordePan || 0) * 0.6, 0.5); bed('feetloop', (o.feet || 0) * 0.7, (o.hordePan || 0) * 0.6, 0.35); bed('fireloop', (o.fire || 0) * 0.55, o.firePan || 0, 0.25); bed('heartloop', (o.heart || 0) * 0.95, 0, 0.5); bed('heliloop', (o.heli || 0) * 1.0, o.heliPan || 0, 0.12); bed('sirenloop', o.siren || 0, o.sirenPan || 0, 1.2); }
let ambMap = null;
/** The air of a place: wind in the streets, machines and drips underground, the sea. Null = silence. */
export function setAmbience(map) { if (map === ambMap) return; const old = ambMap; ambMap = map; if (old) bed('amb_' + old, 0, 0, 0.8); if (map) bed('amb_' + map, 0.34, 0, 1.5); }
function refresh() { if (ambMap) bed('amb_' + ambMap, 0.34, 0, 1.5); }
let spaceNow = 'street';
/** Where the listener stands: 'street' (long, open echo), 'room' (short and close) or 'tunnel' (long and hard). */
export function setSpace(k) { if (!buses || !buses.spaces || k === spaceNow) return; spaceNow = k; for (const [n, g] of Object.entries(buses.spaces)) g.gain.setTargetAtTime(n === k ? 1 : 0, ctx.currentTime, 0.18); }

/** Rain on/off, in four layers: the hiss of it far and wide, drops close by, the patter on a roof over your head, and water running. mixRain says how they stand to each other. */
export function setRain(on) {
  if (!ctx) return;
  if (on && !rainNodes) {
    const mk = (type, f, q, sway = 0) => { const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(); g.gain.value = 0.0001; src.connect(fl); fl.connect(g); g.connect(buses.sfx); const L = [src]; if (sway) { const o = ctx.createOscillator(), a = ctx.createGain(); o.frequency.value = sway; a.gain.value = f * 0.25; o.connect(a); a.connect(fl.frequency); o.start(); L.push(o); } src.start(0, Math.random() * 3); return { L, g }; };
    rainNodes = { hiss: mk('bandpass', 4200, 0.35, 0.07), near: mk('highpass', 6800, 0.4, 0.11), roof: mk('bandpass', 620, 0.7, 0.09), low: mk('lowpass', 320, 0.5), at: 0 }; mixRain(0, 0);
  } else if (!on && rainNodes) { for (const k of ['hiss', 'near', 'roof', 'low']) for (const s of rainNodes[k].L) { try { s.stop(); } catch (e) { /* already stopped */ } } rainNodes = null; }
}
/** under: 0 out in it, 1 under a roof. Under a roof the hiss goes dull and far away, the roof drums, and single drops fall nearby. */
export function mixRain(under, t) {
  if (!ctx || !rainNodes) return; const u = under, set = (k, v) => rainNodes[k].g.gain.setTargetAtTime(v, ctx.currentTime, 0.12); set('hiss', 0.085 - 0.065 * u); set('near', 0.030 * (1 - u)); set('roof', 0.018 + 0.095 * u); set('low', 0.10 + 0.03 * u);
  if (t > rainNodes.at) { rainNodes.at = t + 0.12 + Math.random() * (u > 0.5 ? 0.9 : 0.35); play('drip', { vol: 0.25 + Math.random() * 0.5, pan: Math.random() * 1.6 - 0.8 }); }
}

// ------------------------------------------------------------------ music
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
/** A string-section pad chord: detuned saws through a slow low-pass, with a soft octave and a bowed bass. */
function pad(t, notes, dur, gain, bright = 1400) {
  for (const m of notes) {
    const f = mtof(m);
    for (const det of [-9, 0, 9]) tone('music', t, f, f, dur, gain * 0.22, 'sawtooth', (Math.random() - 0.5) * 0.6, { a: Math.min(1.6, dur * 0.35), detune: det, lp: bright, send: 0.7, hold: dur * 0.35 });
    tone('music', t, f * 2, f * 2, dur * 0.8, gain * 0.05, 'sine', 0, { a: 0.8, send: 0.6 });
  }
  const bassF = mtof(notes[0] - 12);
  tone('music', t, bassF, bassF, dur, gain * 0.55, 'sawtooth', 0, { a: 0.5, lp: 260, hold: dur * 0.4 });
  tone('music', t, bassF / 2, bassF / 2, dur, gain * 0.5, 'sine', 0, { a: 0.5, hold: dur * 0.4 });
}
const timpani = (t, f, g) => { tone('music', t, f * 1.5, f, 0.5, 0.9 * g, 'sine', 0, { a: 0.002, slide: 0.12, send: 0.5 }); noise('music', t, 0.08, 0.5 * g, 'lowpass', 900, 200, 0, { a: 0.001, send: 0.4 }); noise('music', t, 0.9, 0.12 * g, 'lowpass', 300, 80, 0, { a: 0.02, send: 0.8 }); };
const brass = (t, m, dur, g) => { const f = mtof(m); for (const det of [-6, 6]) tone('music', t, f, f, dur, g * 0.12, 'sawtooth', 0, { a: 0.18, detune: det, lp: 1100, send: 0.6, hold: dur * 0.3 }); };

// Cyberpunk score: driving synthwave / dark-electro. C minor, chords as [root, third, fifth, seventh] MIDI notes.
const PROG = [[48, 51, 55, 58], [44, 48, 51, 55], [46, 50, 53, 56], [43, 46, 50, 53]];        // Cm7  Abmaj7  Bb  Gm7
const PROG2 = [[48, 51, 55, 58], [44, 48, 51, 55], [51, 55, 58, 62], [46, 50, 53, 58]];       // Cm7  Abmaj7  Ebmaj7  Bb
const kick = (t, g = 1) => { tone('music', t, 150, 45, 0.28, 1.0 * g, 'sine', 0, { a: 0.001, slide: 0.09 }); noise('music', t, 0.02, 0.35 * g, 'highpass', 2500, 2500, 0, { a: 0.0005 }); };
const clap = (t, g = 1) => { for (const o of [0, 0.011, 0.022]) noise('music', t + o, 0.09, 0.3 * g, 'bandpass', 1500, 1500, 0, { a: 0.001, q: 0.9, send: 0.25 }); noise('music', t, 0.28, 0.1 * g, 'bandpass', 1800, 1200, 0, { a: 0.002, q: 0.7, send: 0.6 }); };
const hat = (t, g, open) => noise('music', t, open ? 0.2 : 0.03, g, 'highpass', 8000, 8000, 0, { a: 0.0005 });
/** Rolling 16th-note bass: saw + sub through a low-pass that pumps with each note. */
const bassNote = (t, m, len, g) => { const f = mtof(m); tone('music', t, f, f, len, 0.24 * g, 'sawtooth', 0, { a: 0.003, lp: 700, send: 0.05 }); tone('music', t, f, f, len, 0.3 * g, 'sine', 0, { a: 0.004 }); };
/** Detuned saw stab / lead. */
const lead = (t, m, len, g, lp = 3200) => { const f = mtof(m); for (const det of [-12, 0, 12]) tone('music', t, f, f, len, 0.06 * g, 'sawtooth', det / 40, { a: 0.006, detune: det, lp, send: 0.45, hold: len * 0.3 }); };

const LAYERS = ['mus_dread', 'mus_unease', 'mus_horde', 'mus_brute'], step01 = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
/** The recorded score: dread is always there; unease, the horde and the Brute come in over it as the danger grows, and leave slowly. */
function score() {
  const mix = () => { const menu = musicMode === 'menu', T = menu ? 0 : tensionLvl, B = !menu && bruteOn ? 1 : 0, h = step01(0.5, 0.78, T) * (1 - B), u = step01(0.10, 0.34, T) * (1 - 0.75 * h) * (1 - B);
    for (const [n, v] of [['mus_dread', 1.25 - 0.75 * Math.max(h, B)], ['mus_unease', u * 1.5], ['mus_horde', h * 1.25], ['mus_brute', B]]) { const b = beds.get(n), up = !b || v > b.want; bed(n, v, 0, up ? 0.9 : 3.2, 'music'); if (beds.get(n)) beds.get(n).want = v; } };
  mix(); musicTimer = setInterval(mix, 250);
}
/** mode: 'menu' (130 bpm, moody but moving) | 'match' (170 bpm, full-throttle) */
export function setMusic(mode) {
  if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  musicMode = mode;
  if (ctx && mode !== 'dread') { setAmbience(null); setBeds({}); setSpace('street'); }
  if (!ctx || !mode) return;
  if (mode === 'dread' || mode === 'menu') { if (samples.has('mus_dread')) return score(); if (mode === 'dread') dreadMusic(); const wait = setInterval(() => { if (musicMode !== mode) return clearInterval(wait); if (samples.has('mus_dread')) { clearInterval(wait); if (musicTimer) { clearInterval(musicTimer); musicTimer = null; } score(); } }, 700); return; }
  for (const n of LAYERS) bed(n, 0, 0, 0.6, 'music');
  const menu = mode === 'menu', bpm = menu ? 130 : 170, beat = 60 / bpm, barLen = beat * 4, s16 = beat / 4;
  const prog = menu ? PROG : PROG2;
  const ARP = [0, 2, 1, 3, 2, 1, 3, 2, 0, 3, 1, 2, 3, 1, 2, 3];                         // chord-tone order for the 16th arp
  const RHY = [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0];                         // syncopated bass accents
  let bar = 0, next = ctx.currentTime + 0.1;
  const schedule = () => {
    while (next < ctx.currentTime + 1.2) {
      const t = next, ch = prog[Math.floor(bar / 2) % prog.length], phrase = bar % 8;
      // pad underneath, one chord every two bars
      if (bar % 2 === 0) pad(t, ch.slice(0, 3).map(m => m + 12), barLen * 2.05, menu ? 0.5 : 0.35, menu ? 1500 : 1900);
      // bass: 16th rolling pulse, octave jumps on the syncopated hits
      for (let i = 0; i < 16; i++) {
        if (menu && i % 2) continue;
        const m = ch[0] - 12 + (RHY[i] && i % 8 ? 12 : 0) + (i === 14 && bar % 2 ? 3 : 0);
        bassNote(t + i * s16, m, s16 * 0.9, menu ? 0.8 : (i % 4 === 0 ? 1 : 0.75));
      }
      // drums
      for (let b = 0; b < 4; b++) {
        if (!menu || b % 2 === 0) kick(t + b * beat, menu ? 0.7 : 1);
        if (b % 2 === 1) clap(t + b * beat, menu ? 0.7 : 1);
        hat(t + b * beat + beat / 2, menu ? 0.05 : 0.09, true);
      }
      if (!menu) for (let i = 0; i < 16; i++) if (i % 2) hat(t + i * s16, 0.03 + (i % 4 === 3 ? 0.02 : 0), false);
      // arpeggio: bright square-ish pluck, filter opens across the phrase
      for (let i = 0; i < 16; i++) {
        if (menu && i % 2) continue;
        const m = ch[ARP[i]] + 24 + (i >= 8 && ARP[i] === 0 ? 12 : 0), f = mtof(m);
        tone('music', t + i * s16, f, f, s16 * 1.6, menu ? 0.035 : 0.05, 'square', (i % 4 - 1.5) * 0.25, { a: 0.003, lp: 1500 + phrase * 260, send: 0.5 });
      }
      // hook: detuned lead stabs on the second half of every phrase
      if (!menu && phrase >= 4) { const hook = [0, 7, 10, 12, 10, 7, 3, 7]; hook.forEach((h, i) => { if (RHY[i * 2] || i % 4 === 0) lead(t + i * beat / 2, ch[0] + 24 + h - (h > 11 ? 12 : 0), beat * 0.45, 1); }); }
      if (menu && bar % 2 === 0) lead(t + beat * 2.5, ch[2] + 24, beat * 1.4, 0.8, 2200);
      // riser + snare roll into the next phrase
      if (phrase === 7) {
        noise('music', t + beat * 2, beat * 2, 0.2, 'bandpass', 400, 7000, 0, { a: beat * 1.9, q: 0.6, send: 0.5 });
        if (!menu) for (let i = 0; i < 8; i++) clap(t + beat * 3 + i * beat / 8, 0.25 + i * 0.05);
      }
      next += barLen; bar++;
    }
  };
  schedule(); musicTimer = setInterval(schedule, 250);
}

export function audioCtx() { return ctx; }

// ------------------------------------------------------------------ Outbreak: the infected, the horde and a dread score
// Every special infected has a sound you learn to listen for (the Lurker's shriek, the Tether's wet cough, the Bloater's
// gurgle, the Spitter's hiss, the Weeper's sobbing), because in a game like this the ears warn you before the eyes do.
const growl = (t, v, p, f, dur, rough = 1) => {
  tone('sfx', t, f, f * 0.7, dur, 0.22 * v, 'sawtooth', p, { a: 0.04, lp: 700 + f * 2, send: 0.35 });
  tone('sfx', t, f * 0.5, f * 0.4, dur, 0.18 * v, 'square', p, { a: 0.05, lp: 400, send: 0.2 });
  noise('sfx', t, dur, 0.18 * v * rough, 'bandpass', f * 3, f * 1.6, p, { q: 2.5, a: 0.03, send: 0.35 });
};
Object.assign(SOUNDS, {
  vanguard: (t, v, p) => { growl(t, v * 1.4, p, 70, 1.2, 1.5); for (let i = 0; i < 2; i++) tone('sfx', t + 0.5 + i * 0.28, 120, 60, 0.12, 0.4 * v, 'sine', p, { a: 0.002 }); },
  block:  (t, v, p) => { noise('sfx', t, 0.05, 0.5 * v, 'bandpass', 1500, 600, p, { q: 1.2, a: 0.0006 }); tone('sfx', t, 190, 90, 0.07, 0.35 * v, 'sine', p, { a: 0.001 }); },
  exthiss: (t, v, p) => { noise('sfx', t, 1.8, 0.7 * v, 'highpass', 2200, 1500, p, { a: 0.01 }); tone('sfx', t, 420, 160, 0.12, 0.4 * v, 'triangle', p, { a: 0.001 }); },
  tableflip: (t, v, p) => { noise('sfx', t, 0.12, 0.7 * v, 'lowpass', 900, 200, p, { a: 0.001 }); tone('sfx', t, 110, 50, 0.2, 0.6 * v, 'sine', p, { a: 0.002 }); },
  tablehit: (t, v, p) => { noise('sfx', t, 0.07, 0.6 * v, 'lowpass', 1200, 300, p, { a: 0.001 }); tone('sfx', t, 150, 70, 0.1, 0.5 * v, 'sine', p, { a: 0.001 }); },
  tablebreak: (t, v, p) => { noise('sfx', t, 0.4, 0.9 * v, 'bandpass', 1400, 300, p, { q: 0.7, a: 0.001 }); tone('sfx', t, 100, 40, 0.3, 0.7 * v, 'sine', p, { a: 0.002 }); },
  bash:   (t, v, p) => { growl(t, v, p, 90, 0.4, 1.6); tone('sfx', t, 90, 36, 0.3, 0.8 * v, 'sine', p, { a: 0.002 }); noise('sfx', t, 0.2, 0.5 * v, 'lowpass', 900, 160, p, { a: 0.002 }); },
  groan:  (t, v, p) => growl(t, v * 0.8, p, 90 + Math.random() * 40, 0.9 + Math.random() * 0.6),
  snarl:  (t, v, p) => { growl(t, v, p, 140 + Math.random() * 60, 0.45, 1.6); noise('sfx', t + 0.05, 0.3, 0.12 * v, 'highpass', 2500, 1500, p, { a: 0.01 }); },
  zdie:   (t, v, p) => { growl(t, v * 0.7, p, 120, 0.35, 1.2); tone('sfx', t + 0.05, 160, 60, 0.3, 0.12 * v, 'sine', p); },
  sdie:   (t, v, p) => { growl(t, v, p, 200, 0.8, 1.4); tone('sfx', t, 520, 120, 0.7, 0.12 * v, 'sawtooth', p, { lp: 1600, send: 0.5 }); },
  ...Object.fromEntries(['m', 'f'].flatMap(g => { const f = g === 'f' ? 620 : 380, ah = (t, v, p, k, d, lp) => { tone('sfx', t, f * k, f * k * 0.75, d, 0.18 * v, 'sawtooth', p, { a: 0.03, lp, send: 0.3, slide: d }); noise('sfx', t, d, 0.10 * v, 'bandpass', 1300, 1000, p, { q: 2, a: 0.03 }); }; return [['scream_' + g, (t, v, p) => ah(t, v, p, 1.1, 1.1, 3200)], ['cry_' + g, (t, v, p) => ah(t, v, p, 0.95, 0.45, 2800)], ['choke_' + g, (t, v, p) => { for (let i = 0; i < 4; i++) ah(t + i * 0.16, v * 0.7, p, 0.6, 0.1, 900); }]]; })),
  swipe: (t, v, p) => { noise('sfx', t, 0.16, 0.4 * v, 'bandpass', 2400, 900, p, { q: 1.4, a: 0.01 }); noise('sfx', t + 0.07, 0.16, 0.45 * v, 'lowpass', 1800, 300, p, { a: 0.003 }); },
  pinalert: (t, v, p) => { for (const d of [0, 0.17]) tone('sfx', t + d, 200, 70, 0.25, 0.4 * v, 'square', p, { a: 0.002, lp: 900 }); },
  lurker: (t, v, p) => { tone('sfx', t, 900, 1700, 0.35, 0.16 * v, 'sawtooth', p, { a: 0.02, lp: 3000, send: 0.6, slide: 0.25 }); noise('sfx', t, 0.4, 0.2 * v, 'bandpass', 2600, 3800, p, { q: 3, a: 0.02, send: 0.6 }); },
  tether: (t, v, p) => { for (let i = 0; i < 3; i++) { noise('sfx', t + i * 0.16, 0.12, 0.3 * v, 'bandpass', 600, 300, p, { q: 1.5, a: 0.005, send: 0.4 }); tone('sfx', t + i * 0.16, 180, 110, 0.12, 0.12 * v, 'square', p, { lp: 600 }); } },
  bloater:(t, v, p) => { for (let i = 0; i < 4; i++) tone('sfx', t + i * 0.12, 70 + Math.random() * 30, 50, 0.22, 0.25 * v, 'sine', p, { a: 0.02, send: 0.3 }); noise('sfx', t, 0.6, 0.14 * v, 'lowpass', 500, 150, p, { a: 0.05, send: 0.3 }); },
  spitter:(t, v, p) => { noise('sfx', t, 0.7, 0.22 * v, 'highpass', 3500, 6000, p, { a: 0.1, send: 0.4 }); tone('sfx', t, 420, 260, 0.6, 0.1 * v, 'sawtooth', p, { lp: 1800, send: 0.4 }); },
  rammer: (t, v, p) => { growl(t, v * 1.5, p, 85, 1.0, 1.7); tone('sfx', t, 70, 130, 0.8, 0.35 * v, 'sawtooth', p, { a: 0.03, lp: 500, send: 0.5 }); for (let i = 0; i < 5; i++) noise('sfx', t + 0.55 + i * 0.13, 0.09, 0.35 * v, 'lowpass', 260, 90, p, { a: 0.003 }); },
  crawler:(t, v, p) => { growl(t, v, p, 190, 0.5, 2); noise('sfx', t, 0.5, 0.2 * v, 'bandpass', 1600, 700, p, { q: 3, a: 0.02, send: 0.4 }); },
  rasp:   (t, v, p) => { noise('sfx', t, 1.1, 0.12 * v, 'bandpass', 700, 420, p, { q: 5, a: 0.4, send: 0.3 }); },
  sob:    (t, v, p) => { for (let i = 0; i < 3; i++) { const f = 480 + Math.random() * 80; tone('sfx', t + i * 0.55, f, f * 0.78, 0.42, 0.11 * v, 'triangle', p, { a: 0.06, lp: 1800, send: 0.8, slide: 0.35 }); noise('sfx', t + i * 0.55, 0.2, 0.05 * v, 'bandpass', 1500, 1200, p, { q: 3, a: 0.02, send: 0.7 }); } },
  weeperrage: (t, v, p) => { tone('sfx', t, 700, 1600, 1.0, 0.25 * v, 'sawtooth', p, { a: 0.01, lp: 4000, send: 0.8, slide: 0.4 }); noise('sfx', t, 1.0, 0.25 * v, 'bandpass', 2000, 3500, p, { q: 2, a: 0.01, send: 0.8 }); },
  brute:  (t, v, p) => { growl(t, v * 1.6, p, 55, 1.8, 1.8); tone('sfx', t, 40, 28, 1.6, 0.6 * v, 'sine', p, { a: 0.05, send: 0.5 }); },
  horde:  (t, v, p) => { for (let i = 0; i < 6; i++) growl(t + Math.random() * 0.8, v * 0.7, p + (Math.random() - 0.5) * 0.6, 110 + Math.random() * 120, 1.2 + Math.random() * 0.8, 1.6); },
  hordebig: (t, v, p) => { SOUNDS.horde(t, v, p); SOUNDS.horde(t + 0.6, v * 0.8, -p); tone('music', t, 55, 41, 2.5, 0.35 * v, 'sawtooth', 0, { a: 0.4, lp: 300, send: 0.6 }); },
  downed: (t, v, p) => { tone('sfx', t, 300, 140, 0.5, 0.2 * v, 'triangle', p, { a: 0.01, send: 0.4 }); noise('sfx', t, 0.3, 0.2 * v, 'lowpass', 900, 200, p, { a: 0.005 }); },
  heal:   (t, v) => { noise('sfx', t, 0.5, 0.15 * v, 'bandpass', 3000, 1200, 0, { q: 1 }); tone('ui', t + 0.4, 660, 880, 0.3, 0.12 * v, 'sine', 0, { send: 0.4 }); },
  pills:  (t, v) => { for (let i = 0; i < 5; i++) clack(t + i * 0.05, v * 0.6, 0, 4000 + i * 200); tone('ui', t + 0.3, 520, 780, 0.25, 0.1 * v, 'sine', 0, { send: 0.3 }); },
  bile:   (t, v, p) => { noise('sfx', t, 0.6, 0.35 * v, 'lowpass', 1200, 200, p, { a: 0.01, send: 0.3 }); tone('sfx', t, 90, 60, 0.5, 0.25 * v, 'sine', p); },
  pop:    (t, v, p) => { noise('sfx', t, 0.25, 0.6 * v, 'lowpass', 2500, 300, p, { a: 0.002, send: 0.4 }); tone('sfx', t, 120, 40, 0.35, 0.5 * v, 'sine', p, { a: 0.002 }); },
  acid:   (t, v, p) => noise('sfx', t, 1.2, 0.2 * v, 'highpass', 4000, 2500, p, { a: 0.05, send: 0.2 }),
  punch:  (t, v, p) => { tone('sfx', t, 110, 40, 0.3, 0.9 * v, 'sine', p, { a: 0.002 }); noise('sfx', t, 0.12, 0.5 * v, 'lowpass', 1800, 300, p, { a: 0.001, send: 0.3 }); },
  claw:   (t, v, p) => noise('sfx', t, 0.09, 0.25 * v, 'bandpass', 2600, 1400, p, { q: 1.2, a: 0.002 }),
  alarm:  (t, v) => { for (let i = 0; i < 10; i++) { tone('sfx', t + i * 0.6, 880, 660, 0.3, 0.18 * v, 'square', 0, { lp: 2500, send: 0.6 }); tone('sfx', t + i * 0.6 + 0.3, 660, 880, 0.3, 0.18 * v, 'square', 0, { lp: 2500, send: 0.6 }); } },
  radio:  (t, v) => { noise('ui', t, 0.4, 0.15 * v, 'bandpass', 2000, 2000, 0, { q: 0.8 }); for (let i = 0; i < 4; i++) tone('ui', t + 0.4 + i * 0.18, 1200, 1200, 0.1, 0.08 * v, 'square', 0, { lp: 2500 }); },
  rescue: (t, v) => { tone('music', t, 98, 98, 3, 0.3 * v, 'sawtooth', 0, { a: 0.3, lp: 600, send: 0.6, hold: 1 }); tone('music', t + 0.5, 147, 147, 2.5, 0.2 * v, 'sawtooth', 0, { a: 0.3, lp: 800, send: 0.6, hold: 1 }); tone('sfx', t, 60, 60, 3, 0.2 * v, 'sine', 0, { a: 1, hold: 1 }); },
  squeak: (t, v, p) => { for (let i = 0; i < 3; i++) tone('sfx', t + i * 0.27, 720 + (i % 2) * 130, 1250, 0.09, 0.16 * v, 'triangle', p, { a: 0.01, send: 0.3 }); },
  whistle: (t, v, p) => { for (const [d, l] of [[0, 0.12], [0.2, 0.5]]) { tone('sfx', t + d, 2350, 2280, l, 0.1 * v, 'square', p, { a: 0.01, send: 0.4 }); tone('sfx', t + d, 2440, 2390, l, 0.09 * v, 'square', p, { a: 0.01, send: 0.4 }); } },
  drip: (t, v, p) => { const f = 900 + Math.random() * 1500; tone('sfx', t, f, f * 1.7, 0.035, 0.05 * v, 'sine', p || 0, { a: 0.001, send: 0.35 }); noise('sfx', t, 0.014, 0.05 * v, 'highpass', 4200, 3000, p || 0, { a: 0.0006, send: 0.2 }); },
  stepwet: (t, v) => { const f = 0.85 + Math.random() * 0.3; noise('sfx', t, 0.09, 0.20 * v, 'lowpass', 620 * f, 160, 0, { a: 0.002 }); noise('sfx', t + 0.006, 0.17, 0.17 * v, 'bandpass', 2600 * f, 900, 0, { a: 0.008, q: 0.7, send: 0.08 }); noise('sfx', t + 0.07, 0.11, 0.07 * v, 'highpass', 5200, 3200, 0, { a: 0.02 }); },
  hornhi: (t, v, p) => { for (const f of [440, 554]) tone('sfx', t, f, f * 0.99, 0.27, 0.15 * v, 'sawtooth', p, { a: 0.006, send: 0.45 }); tone('sfx', t, 2600, 1900, 0.25, 0.035 * v, 'square', p, { a: 0.01, send: 0.3 }); },
  hornlo: (t, v, p) => { for (const f of [392, 494]) tone('sfx', t, f, f * 0.99, 0.27, 0.16 * v, 'sawtooth', p, { a: 0.006, send: 0.45 }); tone('sfx', t, 1900, 2600, 0.25, 0.035 * v, 'square', p, { a: 0.01, send: 0.3 }); },
  barslide: (t, v, p) => { noise('sfx', t, 0.40, 0.30 * v, 'bandpass', 520, 900, p, { a: 0.05, q: 2.2, send: 0.2 }); noise('sfx', t + 0.03, 0.34, 0.10 * v, 'bandpass', 2300, 1700, p, { a: 0.06, q: 1.4 }); for (const d of [0.05, 0.17, 0.30]) tone('sfx', t + d, 210 + d * 130, 170, 0.05, 0.10 * v, 'triangle', p, { a: 0.002 }); },
  bardrop: (t, v, p) => { for (const [d, k, f] of [[0, 1, 240], [0.16, 0.55, 310], [0.27, 0.3, 275]]) { tone('sfx', t + d, f, f * 0.6, 0.09, 0.42 * v * k, 'triangle', p, { a: 0.001, send: 0.25 }); noise('sfx', t + d, 0.06, 0.34 * v * k, 'lowpass', 1500, 400, p, { a: 0.001, send: 0.2 }); } },
  bonebreak: (t, v, p) => { for (const d of [0, 0.045, 0.07]) noise('sfx', t + d, 0.035, 0.55 * v, 'bandpass', 2600 - d * 9000, 900, p || 0, { a: 0.0008, q: 1.2, send: 0.12 }); tone('sfx', t, 130, 55, 0.14, 0.5 * v, 'triangle', p || 0, { a: 0.001 }); noise('sfx', t + 0.05, 0.16, 0.22 * v, 'lowpass', 700, 180, p || 0, { a: 0.004 }); },
  door:   (t, v, p) => { noise('sfx', t, 0.5, 0.25 * v, 'lowpass', 600, 200, p, { a: 0.02, send: 0.3 }); clack(t + 0.45, v, p, 1400); },
  molotov:(t, v, p) => { noise('sfx', t, 0.2, 0.5 * v, 'highpass', 3000, 1500, p, { a: 0.001 }); noise('sfx', t + 0.05, 1.5, 0.25 * v, 'lowpass', 1600, 400, p, { a: 0.1, send: 0.4 }); },
});
// how each of them strikes (stand-ins for hit_<kind>, flesh, rip and the cars)
SOUNDS.flesh = (t, v, p) => { noise('sfx', t, 0.12, 0.5 * v, 'lowpass', 1500, 300, p, { a: 0.001 }); tone('sfx', t, 130, 50, 0.16, 0.5 * v, 'sine', p, { a: 0.002 }); }; SOUNDS.rip = (t, v, p) => { noise('sfx', t, 0.24, 0.35 * v, 'bandpass', 2400, 700, p, { q: 0.8, a: 0.01 }); SOUNDS.flesh(t + 0.03, v * 0.7, p); };
['lurker', 'tether', 'bloater', 'spitter', 'rammer', 'crawler', 'vanguard', 'weeper', 'spider', 'brute'].forEach((k, i) => { const f = [3200, 1800, 260, 3800, 320, 900, 620, 4200, 2600, 180][i], n = [2, 1, 1, 1, 1, 3, 2, 5, 2, 1][i]; SOUNDS['hit_' + k] = (t, v, p) => { for (let j = 0; j < n; j++) noise('sfx', t + j * 0.09, 0.1, 0.4 * v, 'bandpass', f, f * 0.4, p, { q: 1, a: 0.001 }); tone('sfx', t, f * 0.12 + 50, 40, 0.18, 0.4 * v, 'sine', p, { a: 0.002 }); }; });
SOUNDS.ram = (t, v, p) => SOUNDS.punch(t, v * 1.1, p); SOUNDS.carhit = (t, v, p) => { noise('sfx', t, 0.9, 0.6 * v, 'lowpass', 3200, 200, p, { a: 0.001, send: 0.5 }); tone('sfx', t, 90, 32, 0.7, 0.8 * v, 'sine', p, { a: 0.002 }); }; SOUNDS.carwall = (t, v, p) => { noise('sfx', t, 0.4, 0.5 * v, 'lowpass', 2200, 250, p, { a: 0.001, send: 0.4 }); };
// two voices each: waiting or moving about, and striking (recordings in client/sounds; these are the stand-ins)
SOUNDS.spider = (t, v, p) => { for (let i = 0; i < 9; i++) noise('sfx', t + i * 0.05, 0.025, 0.3 * v, 'bandpass', 2600, 1800, p, { q: 3, a: 0.001 }); tone('sfx', t + 0.3, 1100, 1900, 0.5, 0.12 * v, 'sawtooth', p, { a: 0.02, lp: 4000, send: 0.5 }); };
for (const k of ['lurker', 'tether', 'bloater', 'spitter', 'rammer', 'crawler', 'vanguard', 'spider', 'brute']) { SOUNDS[k + '_idle'] = (t, v, p) => SOUNDS[k](t, v * 0.55, p); SOUNDS[k + '_atk'] = (t, v, p) => { SOUNDS[k](t, v, p); growl(t, v * 0.7, p, 150, 0.4, 1.6); }; }

// The dread score: a low minor drone and slow heartbeat. tension (0..1) brings in toms, a string ostinato and stabs;
// the Brute gets its own brass and drums.
let tensionLvl = 0, bruteOn = false;
export function setTension(v, brute) { tensionLvl = Math.max(0, Math.min(1, v)); bruteOn = !!brute; }
const DREAD = [[38, 41, 45], [36, 39, 43], [34, 38, 41], [37, 40, 44]];
function dreadMusic() {
  const beat = 60 / 84, bar = beat * 4;
  let n = 0, next = ctx.currentTime + 0.1;
  const schedule = () => {
    if (musicMode !== 'dread') return;
    while (next < ctx.currentTime + 1.4) {
      const t = next, ch = DREAD[Math.floor(n / 2) % DREAD.length], T = tensionLvl;
      if (n % 2 === 0) for (const m of ch) { const f = mtof(m); tone('music', t, f, f, bar * 2.1, 0.06 + T * 0.03, 'sawtooth', (Math.random() - 0.5) * 0.4, { a: 1.2, lp: 500 + T * 900, send: 0.8, hold: bar * 0.8 }); }
      tone('music', t, mtof(ch[0] - 12), mtof(ch[0] - 12), bar, 0.25, 'sine', 0, { a: 0.6, hold: bar * 0.4 });
      for (let b = 0; b < 4; b++) {                                                        // heartbeat
        if (b % 2 === 0) { tone('music', t + b * beat, 60, 38, 0.25, 0.35 + T * 0.3, 'sine', 0, { a: 0.003, slide: 0.15 }); tone('music', t + b * beat + 0.22, 55, 36, 0.22, 0.25 + T * 0.25, 'sine', 0, { a: 0.003, slide: 0.15 }); }
        if (T > 0.35) { tone('music', t + b * beat + beat / 2, 110, 70, 0.3, 0.25 * T, 'sine', 0.3, { a: 0.002, slide: 0.12, send: 0.4 }); noise('music', t + b * beat + beat / 2, 0.12, 0.15 * T, 'lowpass', 900, 200, 0.3, { a: 0.001, send: 0.3 }); }
      }
      if (T > 0.5) for (let i = 0; i < 8; i++) { const m = ch[i % 3] + 12 + (i % 4 === 3 ? 12 : 0), f = mtof(m); tone('music', t + i * beat / 2, f, f, beat * 0.4, 0.05 * T, 'sawtooth', (i % 2 ? 0.3 : -0.3), { a: 0.005, lp: 1800, send: 0.5 }); }
      if (bruteOn) { for (let b = 0; b < 4; b++) { tone('music', t + b * beat, 70, 30, 0.4, 0.6, 'sine', 0, { a: 0.002, slide: 0.2 }); noise('music', t + b * beat, 0.25, 0.3, 'lowpass', 600, 120, 0, { a: 0.001, send: 0.4 }); } brass(t, ch[0] + 12, bar * 0.45, 1.2); brass(t + bar / 2, ch[1] + 12, bar * 0.45, 1.1); }
      if (n % 4 === 3 && Math.random() < 0.4 + T * 0.4) noise('music', t + bar * 0.6, bar * 0.4, 0.08 + T * 0.1, 'bandpass', 300, 5000, 0, { a: bar * 0.35, q: 0.7, send: 0.8 });
      next += bar; n++;
    }
  };
  schedule(); musicTimer = setInterval(schedule, 300);
}
