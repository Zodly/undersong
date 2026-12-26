// All sound in Undersong. WebAudio only: nothing here is a recording.
//
// Three layers:
//   1. pure helpers      sentenceTimeline, controlCurves, makeImpulse, makeNoise, weatherLevels (no WebAudio, no clock)
//   2. createEngine(ctx) builds the graph on any BaseAudioContext, so tools/listen.mjs can render the same sound offline
//   3. createSynth()     the live wrapper the game uses (contract: docs/DESIGN.md section 6)
//
// Every sung pitch comes from pitchAt(). Nothing else decides a contour.
import { WORDS, BREATH, REGISTERS, SPAN_SEMITONES, pitchAt } from '../core/lexicon.js';

// ---------------------------------------------------------------- 1. pure

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

// Smooth wandering value in -1..1, `rate` new targets a second.
function wander(rng, rate, seconds) {
  const knots = Array.from({ length: Math.ceil(seconds * rate) + 3 }, () => rng() * 2 - 1);
  return t => {
    const x = Math.max(0, t) * rate, i = Math.min(knots.length - 2, Math.floor(x));
    return knots[i] + (knots[i + 1] - knots[i]) * ease(x - i);
  };
}

// How fast each voice speaks, as a multiple of the lexicon's own word lengths. The big one is slow.
export const TEMPO = { deep: 1.5, tape: 1.5, you: 1.15 };
// The pause between words, in the same units as word.dur.
export const WORD_GAP = 0.3;

// Where every word falls in time, in seconds. `u` in onProgress is time / total on exactly this timeline.
export function sentenceTimeline(sentence, { from = 'deep', rate = 1 } = {}) {
  const scale = (TEMPO[from] || TEMPO.deep) / (rate > 0 ? rate : 1);
  const words = (sentence.words || []).map(id => (id === '~' ? BREATH : WORDS[id])).filter(Boolean);
  if (sentence.open && words[words.length - 1] !== BREATH) words.push(BREATH);
  const segments = [];
  let t = 0;
  words.forEach((word, index) => {
    if (index) t += WORD_GAP * scale;
    const dur = word.dur * scale;
    segments.push({ index, id: word.id, word, start: t, dur, breath: !!word.breath });
    t += dur;
  });
  return { segments, total: t, scale };
}

// Which word is sounding at u (0..1), and how far through it we are. For anything that has to stay with the voice.
export function locate(timeline, u) {
  const t = u * timeline.total;
  for (const s of timeline.segments) {
    if (t < s.start) return { index: s.index, t: 0 };
    if (t <= s.start + s.dur) return { index: s.index, t: s.dur ? (t - s.start) / s.dur : 1 };
  }
  return { index: Math.max(0, timeline.segments.length - 1), t: 1 };
}

// The stretches where the voice sounds. Gaps inside a word (null in pts) split it.
export function voicedSpans(timeline) {
  const spans = [];
  for (const s of timeline.segments) {
    if (s.breath) continue;
    let run = [];
    const flush = () => {
      if (run.length > 1) {
        const u0 = run[0][0], u1 = run[run.length - 1][0];
        spans.push({ word: s.word, index: s.index, u0, u1, t0: s.start + u0 * s.dur, t1: s.start + u1 * s.dur });
      }
      run = [];
    };
    for (const p of s.word.pts) p ? run.push(p) : flush();
    flush();
  }
  return spans;
}

const SHAPE = { // seconds: attack, release before the end of the span, release after it
  deep: { a: 0.075, r1: 0.015, r2: 0.14 },
  tape: { a: 0.075, r1: 0.015, r2: 0.14 },
  you:  { a: 0.014, r1: 0.006, r2: 0.022 },
};
export const CONTROL_RATE = 400;
const TAIL = 0.5; // control curves run this long past the last word

// The curves that drive one sung sentence, sampled at CONTROL_RATE: frequency in hertz, loudness, air, brightness,
// and the closing breath. This is the whole performance; the graph only gives it a throat.
export function controlCurves(sentence, { from = 'deep', rate = 1, seed = 1 } = {}) {
  const timeline = sentenceTimeline(sentence, { from, rate });
  const spans = voicedSpans(timeline);
  const seconds = timeline.total + TAIL;
  const n = Math.ceil(seconds * CONTROL_RATE) + 1;
  const hz = (REGISTERS[sentence.register] || REGISTERS.mid).hz;
  const machine = from === 'you';
  const shape = SHAPE[from] || SHAPE.deep;
  const rng = makeRng(seed);
  const slow = wander(rng, 0.8, seconds), quick = wander(rng, 4.5, seconds);
  const swell = wander(rng, 1.3, seconds), rough = wander(rng, 11, seconds), throat = wander(rng, 0.9, seconds);
  const wowPhase = rng() * 6.283;

  const freq = new Float32Array(n), amp = new Float32Array(n), air = new Float32Array(n);
  const bright = new Float32Array(n), breath = new Float32Array(n);
  const valueIn = (s, t) => pitchAt(s.word, clamp((t - s.t0) / (s.t1 - s.t0) * (s.u1 - s.u0) + s.u0, s.u0 + 1e-9, s.u1 - 1e-9));
  const hold = shape.r2 + 0.02;
  let k = 0;
  for (let i = 0; i < n; i++) {
    const t = i / CONTROL_RATE;
    while (k < spans.length - 1 && t >= spans[k + 1].t0) k++;
    const s = spans[k], next = spans[k + 1];
    let v = 0;
    if (s) {
      if (t <= s.t1) v = valueIn(s, t);
      else {
        // The voice has stopped. Hold the last pitch while it dies away, then move, silently, to where the next begins.
        v = valueIn(s, s.t1);
        if (next) {
          const leave = Math.min(s.t1 + hold, next.t0 - 0.02), arrive = next.t0 - 0.005;
          if (t > leave) v += (valueIn(next, next.t0) - v) * ease((t - leave) / Math.max(0.001, arrive - leave));
        }
      }
    }
    // Living irregularity, in cents: small enough never to bend a contour.
    let cents = machine ? 0 : slow(t) * 6 + quick(t) * 3;
    if (from === 'tape') cents += 9 * Math.sin(6.283 * 0.55 * t + wowPhase) + 3 * Math.sin(6.283 * 6.3 * t);
    freq[i] = hz * 2 ** ((v * SPAN_SEMITONES) / 12 + cents / 1200);

    let a = 0, arc = 0;
    for (let j = Math.max(0, k - 1); j <= Math.min(spans.length - 1, k + 1); j++) {
      const p = spans[j], len = p.t1 - p.t0, rise = Math.min(shape.a, len * 0.35);
      if (t < p.t0 || t > p.t1 + shape.r2) continue;
      const e = ease((t - p.t0) / rise) * (1 - ease((t - (p.t1 - shape.r1)) / (shape.r1 + shape.r2)));
      if (e > a) { a = e; arc = Math.sin(Math.PI * clamp((t - p.t0) / len, 0, 1)); }
    }
    if (machine) {
      amp[i] = a;
      bright[i] = 1;
    } else {
      amp[i] = a * (0.84 + 0.16 * arc) * (1 + 0.07 * swell(t) + 0.045 * rough(t));
      bright[i] = 0.62 + 0.24 * arc + 0.14 * throat(t);
      air[i] = a * (0.75 + 0.25 * swell(t + 0.4));
    }
  }
  const b = timeline.segments.find(s => s.breath);
  if (b) {
    // Held, toneless, with a slow pulse in it like something keeping still. It does not resolve; it only thins.
    const swellIn = machine ? 0.05 : Math.min(0.5, b.dur * 0.3), out = machine ? 0.12 : 0.45;
    for (let i = 0; i < n; i++) {
      const t = i / CONTROL_RATE - b.start;
      if (t < 0 || t > b.dur + out) continue;
      const pulse = machine ? 1 : 1 - 0.2 * (0.5 - 0.5 * Math.cos((6.283 * 2 * t) / b.dur));
      breath[i] = ease(t / swellIn) * (1 - ease((t - (b.dur - (machine ? 0 : 0.25))) / (out + (machine ? 0 : 0.25)))) * pulse
        * (machine ? 1 : 1 + 0.06 * rough(t));
    }
  }
  amp[n - 1] = air[n - 1] = breath[n - 1] = 0;
  return { timeline, spans, freq, amp, air, bright, breath, seconds: (n - 1) / CONTROL_RATE, hz };
}

// Water: a long dark tail. High sound dies first, and the seabed and the surface answer a few times before it blurs.
export function makeImpulse(sampleRate, seconds = 6.5, seed = 77) {
  const n = Math.floor(sampleRate * seconds), channels = [];
  for (let c = 0; c < 2; c++) {
    const rng = makeRng(seed + c * 101), out = new Float32Array(n);
    let l1 = 0, l2 = 0, low = 0;
    const hp = 1 - Math.exp((-2 * Math.PI * 55) / sampleRate);
    for (let i = 0; i < n; i++) {
      const t = i / sampleRate;
      const cut = 260 + 2600 * Math.exp(-t * 1.7);
      const k = 1 - Math.exp((-2 * Math.PI * cut) / sampleRate);
      l1 += k * (rng() * 2 - 1 - l1);
      l2 += k * (l1 - l2);
      low += hp * (l2 - low);
      const body = ease(t / 0.09) * Math.exp(-t * 1.25);
      out[i] = ((l2 - low) / Math.sqrt(k)) * body * (1 - ease((t - seconds + 1) / 1));
    }
    for (const [at, g] of [[0.031, 0.8], [0.083, 0.6], [0.171, 0.5], [0.342, 0.35], [0.61, 0.22]]) {
      const i0 = Math.floor((at + c * 0.0043 * (1 + at * 3)) * sampleRate), w = Math.floor(sampleRate * 0.0022);
      for (let j = -w; j <= w; j++) out[i0 + j] += g * 0.05 * (0.5 + 0.5 * Math.cos((Math.PI * j) / w));
    }
    let e = 0;
    for (const x of out) e += x * x;
    // The tail's energy sits in about 700 Hz of bandwidth; this makes a steady tone there come back about as loud as it went in.
    const g = Math.sqrt((2 * 700) / sampleRate / e);
    for (let i = 0; i < n; i++) out[i] *= g;
    channels.push(out);
  }
  return channels;
}

export function makeNoise(length, seed) {
  const rng = makeRng(seed), out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = rng() * 2 - 1;
  return out;
}

// Weather words to layer levels. Unknown words fall back to a quiet night. Composite names ("snow-wind") take the roughest part.
const WEATHER = [
  [/storm|hurricane/, { wind: 1, sea: 1, whistle: 1, spray: 1, ice: 0, pitch: 430 }],
  [/gale|rough|squall|blizzard/, { wind: 0.72, sea: 0.75, whistle: 0.5, spray: 0.45, ice: 0, pitch: 380 }],
  [/wind|breez|swell|build|sleet/, { wind: 0.42, sea: 0.5, whistle: 0.12, spray: 0.12, ice: 0, pitch: 330 }],
  [/snow/, { wind: 0.26, sea: 0.28, whistle: 0, spray: 0.05, ice: 0.25, pitch: 290 }],
  [/ice|frost|frozen|freez/, { wind: 0.13, sea: 0.12, whistle: 0, spray: 0, ice: 1, pitch: 300 }],
  [/fog|mist|overcast|cloud/, { wind: 0.1, sea: 0.3, whistle: 0, spray: 0, ice: 0, pitch: 240 }],
];
const QUIET = { wind: 0.17, sea: 0.32, whistle: 0, spray: 0, ice: 0, pitch: 270 };
const NOTHING = { wind: 0, sea: 0, whistle: 0, spray: 0, ice: 0, pitch: 270 };

export function weatherLevels(weather, ice) {
  let w = QUIET;
  if (weather === null || weather === false || weather === 'none') w = NOTHING;
  else if (typeof weather === 'number') {
    const x = clamp(weather, 0, 1);
    w = { wind: 0.12 + 0.88 * x, sea: 0.25 + 0.75 * x, whistle: ease((x - 0.4) / 0.6), spray: ease((x - 0.3) / 0.7), ice: 0, pitch: 260 + 170 * x };
  } else if (weather) {
    const hit = WEATHER.find(([re]) => re.test(String(weather).toLowerCase()));
    if (hit) w = hit[1];
  }
  const more = ice === true ? 0.8 : typeof ice === 'number' ? clamp(ice, 0, 1) : 0;
  return { ...w, ice: Math.max(w.ice, more), sea: w.sea * (1 - 0.6 * more) };
}

// A ship may be a boolean, a closeness 0..1, or an object with near/closeness, or dist/distance, or a place across the window x 0..1.
export function shipLevel(ship) {
  if (!ship) return 0;
  if (typeof ship === 'number') return clamp(ship, 0, 1);
  if (typeof ship === 'object') {
    if (ship.visible === false && ship.near === undefined) return 0.25;
    for (const k of ['near', 'closeness', 'level']) if (typeof ship[k] === 'number') return clamp(ship[k], 0, 1);
    for (const k of ['dist', 'distance']) if (typeof ship[k] === 'number') return clamp(1 - ship[k], 0.08, 1);
    if (typeof ship.x === 'number') return clamp(1.1 - Math.abs(ship.x - 0.5) * 1.5, 0.15, 1);
    return 0.8;
  }
  const s = String(ship).toLowerCase();
  if (/none|gone/.test(s)) return 0;
  if (/far|distant|horizon|coming|leaving|approach|away|soon/.test(s)) return 0.35;
  return 0.85;
}

// ---------------------------------------------------------------- 2. graph

// Loudness trims, set from tools/listen.mjs so that no voice or register jumps out (K-weighted, dry and wet together).
const TRIM = {
  deep: { low: 0.89, mid: 0.76, high: 0.53 },
  tape: { low: 0.56, mid: 0.56, high: 0.33 },
  you:  { low: 0.77, mid: 0.87, high: 0.54 },
};

// Harmonic recipes. In the low register the fundamental is weak on purpose: a laptop cannot make 82 Hz,
// but the ear rebuilds it from harmonics three to ten.
const SPECTRA = {
  deep: {
    low:  { core: [0.5, 0.8, 1, 0.95, 0.75, 0.5, 0.3, 0.16], throat: [0, 0, 0.3, 0.6, 0.9, 1, 1, 0.9, 0.75, 0.6, 0.45, 0.33, 0.24, 0.17, 0.12, 0.08] },
    mid:  { core: [1, 0.62, 0.58, 0.24, 0.16, 0.05], throat: [0, 0.2, 0.9, 0.9, 0.95, 0.55, 0.36, 0.22, 0.13, 0.07] },
    high: { core: [1, 0.36, 0.13, 0.05], throat: [0, 0.7, 1, 0.6, 0.3, 0.14, 0.06] },
  },
  you: {
    low:  [0.6, 0.45, 1, 0.6, 0.85, 0.52, 0.62, 0.4, 0.44, 0.28, 0.3, 0.18, 0.2, 0.1, 0.13],
    mid:  [1, 0.22, 0.6, 0.15, 0.36, 0.1, 0.2, 0.06, 0.1],
    high: [1, 0.2, 0.38, 0.1, 0.14, 0.04],
  },
};

const dB = x => 10 ** (x / 20);

export function createEngine(ctx, { seed = 1, water = true } = {}) {
  const rng = makeRng(seed);
  const waves = new Map();
  let songs = 0;

  // --- shared material
  const noise = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 7.3), ctx.sampleRate);
  for (let c = 0; c < 2; c++) noise.copyToChannel(makeNoise(noise.length, 900 + c), c);
  let impulse = null;
  const impulseBuffer = () => {
    if (impulse) return impulse;
    const [l, r] = makeImpulse(ctx.sampleRate);
    impulse = ctx.createBuffer(2, l.length, ctx.sampleRate);
    impulse.copyToChannel(l, 0);
    impulse.copyToChannel(r, 1);
    return impulse;
  };

  // --- small builders
  const gain = (v, ...to) => { const g = ctx.createGain(); g.gain.value = v; to.forEach(d => g.connect(d)); return g; };
  const filter = (type, f, q, g) => {
    const b = ctx.createBiquadFilter();
    b.type = type; b.frequency.value = f;
    if (q !== undefined) b.Q.value = q;
    if (g !== undefined) b.gain.value = g;
    return b;
  };
  const chain = (...nodes) => { for (let i = 1; i < nodes.length; i++) nodes[i - 1].connect(nodes[i]); return nodes[nodes.length - 1]; };
  const noiseSource = (rate = 1) => {
    const s = ctx.createBufferSource();
    s.buffer = noise; s.loop = true; s.playbackRate.value = rate;
    return s;
  };
  const startNoise = (s, t) => s.start(t, rng() * (noise.duration - 0.5));
  const shaper = f => {
    const n = 4097, c = new Float32Array(n);
    for (let i = 0; i < n; i++) c[i] = f((i / (n - 1)) * 2 - 1);
    const w = ctx.createWaveShaper();
    w.curve = c;
    return w;
  };
  const wave = (key, amps) => {
    if (!waves.has(key)) {
      const r = makeRng(hash(key)), re = new Float32Array(amps.length + 1), im = new Float32Array(amps.length + 1);
      amps.forEach((a, i) => { const p = r() * 6.283; re[i + 1] = a * Math.cos(p); im[i + 1] = a * Math.sin(p); });
      waves.set(key, ctx.createPeriodicWave(re, im));
    }
    return waves.get(key);
  };

  // --- output. Levels are set to stay under this; the last stage is straight up to 0.8 and bends gently after, so nothing can clip.
  const CEIL = 4;
  const safety = shaper(x => {
    const v = x * CEIL, a = Math.abs(v), knee = 0.8, room = 0.97 - knee;
    return a <= knee ? v : Math.sign(v) * (knee + room * (1 - Math.exp(-(a - knee) / room)));
  });
  const master = gain(1);
  chain(master, gain(1 / CEIL), safety, ctx.destination);
  const songBus = gain(1, master);
  const roomBus = gain(1, master);
  const duck = gain(1, roomBus);          // ambience leans back while something sings
  const sfxBus = gain(1, roomBus);

  // --- water
  const makeWater = out => {
    const input = gain(1), wet = gain(water ? 1 : 0, out); // water:false is for measuring the bare voice
    const delay = ctx.createDelay(0.2);
    delay.delayTime.value = 0.04;
    const conv = ctx.createConvolver();
    conv.normalize = false;
    conv.buffer = impulseBuffer();
    chain(input, delay, conv, wet);
    return { input, wet, end() { input.disconnect(); wet.disconnect(); } };
  };
  let sea = null;
  const songWater = () => sea || (sea = makeWater(songBus));
  let sfxSea = null;
  const sfxWater = () => sfxSea || (sfxSea = makeWater(sfxBus));

  // ---------------------------------------------------------------- the voices
  const playing = new Set();

  function sing(sentence, { from = 'deep', rate = 1, t = ctx.currentTime + 0.08, distance = 0.35, seed: s } = {}) {
    const register = REGISTERS[sentence.register] ? sentence.register : 'mid';
    const voice = from === 'you' || from === 'tape' ? from : 'deep';
    const curves = controlCurves(sentence, { from: voice, rate, seed: s ?? hash(sentence.words.join() + register) + songs++ });
    const { timeline, seconds } = curves;
    const d = clamp(distance, 0, 1), made = [], sources = [];
    const out = gain(1, songBus);               // stop() only ever touches this
    const level = gain(TRIM[voice][register]);

    const control = curve => {
      const c = ctx.createConstantSource();
      c.offset.value = 0;
      c.offset.setValueCurveAtTime(curve, t, seconds);
      sources.push(c);
      return c;
    };
    const driven = curve => { const g = gain(0); control(curve).connect(g.gain); return g; };
    const pitch = control(curves.freq);
    const osc = (w, cents) => {
      const o = ctx.createOscillator();
      o.setPeriodicWave(w);
      o.frequency.value = 0;
      o.detune.value = cents;
      pitch.connect(o.frequency);
      sources.push(o);
      return o;
    };
    const breathNoise = noiseSource(), breathGain = driven(curves.breath);
    const hasBreath = timeline.segments.some(x => x.breath);
    let tail = 6.6;

    if (voice === 'you') {
      // The keyer: one valve oscillator, a little mains ripple, a small horn lowered into the same sea.
      const o = osc(wave('you' + register, SPECTRA.you[register]), 0);
      const key = driven(curves.amp);
      const ripple = ctx.createOscillator(), depth = gain(0.05), am = gain(0.95);
      ripple.frequency.value = 100;
      chain(ripple, depth, am.gain);
      sources.push(ripple);
      const horn = filter('highpass', 150, -3);
      const valve = shaper(x => (Math.tanh(1.9 * x + 0.35) - Math.tanh(0.35)) / 1.15);
      chain(o, gain(0.6), valve, filter('highpass', 30), am, key, horn);
      chain(horn, filter('peaking', 900, 1.4, 6), filter('lowpass', 2900, -3), gain(0.3), level);
      if (hasBreath) {
        chain(breathNoise, filter('bandpass', 1250, 1.1), breathGain, gain(0.34), level);
        sources.push(breathNoise);
      }
      level.connect(gain(0.8, out));
      level.connect(gain(0.36, songWater().input));
    } else {
      // The singer. A warm core, a slightly slack twin beside it, and a throat that opens and closes.
      const spec = SPECTRA.deep[register], voiced = driven(curves.amp);
      osc(wave('core' + register, spec.core), 0).connect(gain(0.62, voiced));
      osc(wave('core' + register, spec.core), -5).connect(gain(0.22, voiced));
      const throat = driven(curves.bright);
      osc(wave('throat' + register, spec.throat), 2).connect(throat);
      throat.connect(gain(register === 'low' ? 0.4 : 0.2, voiced));
      // Size: broad resonances that belong to the body, not to the note.
      const body = gain(1);
      const chest = chain(body, filter('peaking', 150, 1, 3), filter('peaking', 330, 1.2, 3.5), filter('peaking', 720, 1.3, 3), filter('peaking', 1500, 1.5, -3));
      voiced.connect(body);
      const airNoise = noiseSource(0.8), airBand = filter('bandpass', 0, 0.9), airGain = driven(curves.air);
      pitch.connect(gain(register === 'low' ? 6 : register === 'mid' ? 3.4 : 2, airBand.frequency));
      chain(airNoise, airBand, airGain, gain(0.075), body);
      sources.push(airNoise);
      if (hasBreath) {
        chain(breathNoise, filter('bandpass', 420, 0.55), breathGain);
        chain(breathNoise, filter('bandpass', 1150, 0.7), gain(0.6), breathGain);
        chain(breathGain, filter('lowpass', 1500, -3), gain(0.5 * TRIM.deep.mid / TRIM.deep[register]), level); // the same breath in every register
        sources.push(breathNoise);
      }
      const far = filter('lowpass', 4200 - 2900 * d, -3);
      chain(chest, far, gain(0.34), level);

      if (voice === 'tape') {
        // The same throat, years ago: its own water, then a tired machine.
        const head = gain(1.5), water = makeWater(head);
        made.push(water);
        level.connect(gain(0.8, head));
        level.connect(gain(0.3, water.input));
        const reel = gain(0);
        chain(head, shaper(x => Math.tanh(1.6 * x) / 1.6), filter('highpass', 230, -3), filter('highpass', 160, -3), filter('peaking', 1300, 0.9, 4), filter('lowpass', 3000, -3), reel, out);
        const hiss = noiseSource();
        chain(hiss, filter('highpass', 1400, -3), filter('lowpass', 6500, -3), gain(0.0065), reel);
        sources.push(hiss);
        tail = 1.3;
        reel.gain.setValueAtTime(0, t);
        reel.gain.linearRampToValueAtTime(1, t + 0.05);
        reel.gain.setValueAtTime(1, t + seconds);
        reel.gain.linearRampToValueAtTime(0, t + seconds + 1.2);
      } else {
        level.connect(gain(1 - 0.5 * d, out));
        // Less echo in the high register: there the old notes ring an octave under the new ones and muddy the end of a rise.
        level.connect(gain((0.22 + 0.5 * d) * (register === 'high' ? 0.75 : 1), songWater().input));
      }
    }

    const stopAt = t + seconds + (voice === 'tape' ? 1.25 : 0.02);
    for (const x of sources) {
      if (x.buffer) startNoise(x, t); else x.start(t);
      x.stop(stopAt);
    }
    duck.gain.cancelScheduledValues(t);
    duck.gain.setTargetAtTime(0.6, t, 0.25);
    duck.gain.setTargetAtTime(1, t + seconds + 0.4, 0.9);

    const handle = {
      start: t, total: timeline.total, end: t + timeline.total, timeline, curves,
      stop(at = ctx.currentTime, fade = 0.09) {
        if (!playing.delete(handle)) return;
        out.gain.setValueAtTime(1, at);
        out.gain.linearRampToValueAtTime(0, at + fade);
        level.gain.setTargetAtTime(0, at, fade / 4); // also what it sends into the water
        for (const x of sources) { try { x.stop(at + fade + 0.1); } catch { /* already over */ } }
        duck.gain.cancelScheduledValues(at);
        duck.gain.setTargetAtTime(1, at, 0.4);
      },
    };
    playing.add(handle);
    // Let go of the graph once everything, tail included, is over.
    let fading = stopAt + tail;
    sources[0].onended = () => {
      playing.delete(handle);
      const wait = Math.max(0, fading - ctx.currentTime) * 1000;
      if (typeof window !== 'undefined' && !ctx.startRendering) setTimeout(() => { out.disconnect(); level.disconnect(); made.forEach(w => w.end()); }, wait);
    };
    return handle;
  }

  // Silence the song. With tail:false the water goes quiet as well.
  function stopSong({ at = ctx.currentTime, tail = false } = {}) {
    for (const h of [...playing]) h.stop(at);
    if (!tail && sea) {
      const old = sea;
      sea = null;
      old.wet.gain.setValueAtTime(1, at);
      old.wet.gain.linearRampToValueAtTime(0, at + 0.35);
      if (!ctx.startRendering) setTimeout(() => old.end(), 700);
    }
  }

  // ---------------------------------------------------------------- the room
  // Everything here runs all the time at a level that may be zero, so changing the weather is only ever a slow fade.
  let room = null;
  const lfo = (f, depth, param) => { const o = ctx.createOscillator(); o.frequency.value = f; chain(o, gain(depth)).connect(param); return o; };

  function buildRoom(t) {
    const src = [], L = {};
    const layer = name => (L[name] = gain(0, duck));
    const loop = rate => { const n = noiseSource(rate); src.push(n); return n; };

    // Wind: air finding the edges of the hut. Three slow cycles that never line up make the gusts.
    const wind = layer('wind'), windBand = filter('bandpass', 270, 0.8), gust = gain(0.62);
    chain(loop(0.9), windBand, gust, gain(1.5), wind);
    src.push(lfo(0.071, 0.17, gust.gain), lfo(0.117, 0.13, gust.gain), lfo(0.31, 0.07, gust.gain), lfo(0.071, 60, windBand.frequency), lfo(0.193, 35, windBand.frequency));
    L.windBand = windBand;
    // The aerial wires, only when it really blows.
    const whistle = layer('whistle'), wire = filter('bandpass', 690, 14), wire2 = filter('bandpass', 1040, 18), sway = gain(0.45);
    const wn = loop(1);
    chain(wn, wire, sway); chain(wn, wire2, gain(0.5), sway); chain(sway, whistle);
    src.push(lfo(0.13, 0.3, sway.gain), lfo(0.071, 70, wire.frequency), lfo(0.097, 90, wire2.frequency));
    // Sea: swell against rock, in long breaths, with the hiss of it draining.
    const sw = layer('sea'), swell = gain(0.55), drain = gain(0.3);
    chain(loop(0.7), filter('lowpass', 210, -3), gain(1.7), swell, sw);
    chain(loop(1.1), filter('bandpass', 950, 0.5), gain(0.16), drain, sw);
    src.push(lfo(0.103, 0.28, swell.gain), lfo(0.067, 0.14, swell.gain), lfo(0.1035, -0.2, drain.gain));
    const spray = layer('spray'), sp = gain(0.6);
    chain(loop(1.2), filter('highpass', 1900, -3), filter('lowpass', 5200, -3), sp, spray);
    src.push(lfo(0.117, 0.25, sp.gain), lfo(0.43, 0.12, sp.gain));

    // The generator, under the floor. Mostly even harmonics of the shaft, a slow beat, a diesel's tick, and the hiss of everything it powers.
    const hum = layer('hum'), floor = filter('lowpass', 1000, -3), shaft = ctx.createConstantSource();
    shaft.offset.value = 1;
    const humOsc = (f, w, g) => {
      const o = ctx.createOscillator();
      o.frequency.value = 0;
      if (w) o.setPeriodicWave(w);
      shaft.connect(gain(f, o.frequency));
      chain(o, gain(g), floor);
      src.push(o);
    };
    const coil = wave('hum', [0.35, 1, 0.16, 0.9, 0.1, 0.68, 0.06, 0.42, 0.03, 0.2]);
    humOsc(50, coil, 0.7);
    humOsc(50.17, coil, 0.3);
    floor.connect(hum);
    const chug = gain(0.5), beat = ctx.createOscillator();
    beat.frequency.value = 0;
    shaft.connect(gain(12.5, beat.frequency));
    chain(beat, gain(0.4), chug.gain);
    chain(loop(0.8), filter('bandpass', 230, 1.1), gain(0.8), chug, hum);
    chain(loop(1), filter('bandpass', 3100, 0.6), gain(0.055), hum);
    src.push(shaft, beat);
    L.shaft = shaft;

    // The freighter's screw: four blades, one of them a little bent, over a slow diesel.
    const ship = layer('ship'), blades = gain(0.32), turn = gain(1);
    chain(loop(0.6), filter('bandpass', 170, 0.7), gain(2.1), blades, turn, ship);
    chain(loop(0.9), filter('bandpass', 520, 0.8), gain(0.5), blades);
    const bladeOsc = ctx.createOscillator(), pulse = shaper(x => (0.5 + 0.5 * x) ** 3);
    bladeOsc.frequency.value = 6.4;
    chain(bladeOsc, pulse, gain(1.15), blades.gain);
    src.push(bladeOsc, lfo(1.6, 0.3, turn.gain));
    const engine = ctx.createOscillator();
    engine.setPeriodicWave(wave('ship', [1, 0.9, 0.6, 0.55, 0.3, 0.3, 0.14, 0.1]));
    engine.frequency.value = 38.5;
    chain(engine, gain(0.16), turn);
    src.push(engine);

    L.ice = layer('ice');
    for (const x of src) x.buffer ? startNoise(x, t) : x.start(t);
    room = { L, src, state: { weather: 'calm', hum: 0, ship: null, ice: 0 }, iceNext: t + 2.5, iceLevel: 0 };
  }

  const LEVEL = { wind: 0.16, whistle: 0.1, sea: 0.13, spray: 0.03, hum: 0.05, ship: 0.13, ice: 0.12 };

  // Partial: only the keys given change. `ramp` scales how slowly.
  function ambience(partial = {}, { t = ctx.currentTime, ramp = 1 } = {}) {
    const first = !room;
    if (first) buildRoom(t);
    const { L, state } = room, was = { ...state };
    for (const k of ['weather', 'hum', 'ship', 'ice']) if (partial[k] !== undefined) state[k] = partial[k];
    if (!first && JSON.stringify(was) === JSON.stringify(state)) return; // may be called every frame
    const w = weatherLevels(state.weather, state.ice);
    const go = (name, x, tc) => L[name].gain.setTargetAtTime(x * LEVEL[name], t, tc * ramp);
    go('wind', w.wind, 1.6); go('sea', w.sea, 1.8); go('whistle', w.whistle, 2.2); go('spray', w.spray, 1.8);
    L.windBand.frequency.setTargetAtTime(w.pitch, t, 2 * ramp);
    go('ice', w.ice, 1.5);
    room.iceLevel = w.ice;
    go('ship', shipLevel(state.ship) ** 1.5, 2.2);
    const hum = clamp(Number(state.hum) || 0, 0, 1), before = clamp(Number(was.hum) || 0, 0, 1);
    if (hum !== before || partial.hum !== undefined) {
      // It does not fade, it runs down: the pitch sags as it goes, and then there is a hole where it was.
      const dying = hum < before;
      go('hum', hum, dying ? 0.75 : 0.9);
      const speed = hum > 0 ? 0.86 + 0.14 * hum : 0.25;
      if (first) L.shaft.offset.setValueAtTime(speed, t); // already running when we walk in
      else L.shaft.offset.setTargetAtTime(speed, t, (dying ? 1.5 : 0.7) * ramp);
    }
  }

  // Ice: low knocks and dry creaks, never a glide, so it can't be taken for a word.
  function tick(until) {
    if (!room) return;
    while (room.iceNext < until) {
      const t = Math.max(room.iceNext, ctx.currentTime + 0.02);
      if (room.iceLevel > 0.02) iceEvent(t, room.L.ice);
      room.iceNext = t + 2.5 + rng() * 8 / Math.max(0.25, room.iceLevel);
    }
  }
  function iceEvent(t, out) {
    if (rng() < 0.45) {
      const f = 70 + rng() * 50;
      for (let i = 0, n = 1 + Math.floor(rng() * 3); i < n; i++) {
        const at = t + i * (0.11 + rng() * 0.2), g = 0.9 / (i + 1);
        burst(out, at, { dur: 0.5, type: 'lowpass', f: f * 4, q: 1, g, a: 0.006 });
        ring(out, at, { f: f * 1.9, dur: 0.35, g: g * 0.3, a: 0.006 });
      }
    } else {
      // A creak is a run of tiny slips, close together, then further apart.
      let at = t, step = 0.012 + rng() * 0.012;
      const f = 480 + rng() * 700, n = 14 + Math.floor(rng() * 22);
      for (let i = 0; i < n; i++) {
        burst(out, at, { dur: 0.045, type: 'bandpass', f: f * (0.94 + rng() * 0.12), q: 7, g: 1.1 * Math.sin((Math.PI * (i + 1)) / (n + 1)), a: 0.003 });
        at += step * (0.8 + rng() * 0.5);
        step *= 1.045;
      }
    }
  }

  // ---------------------------------------------------------------- small things on the desk
  const envelope = (t, a, dur, g) => {
    const e = gain(0);
    e.gain.setValueAtTime(0, t);
    e.gain.linearRampToValueAtTime(g, t + a);
    e.gain.setTargetAtTime(0, t + a, Math.max(0.002, (dur - a) / 6));
    return e;
  };
  function burst(out, t, { dur, type = 'bandpass', f, q = 1, g, a = 0.003, to }) {
    const n = noiseSource(), b = filter(type, f, q);
    if (to) { b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(to, t + dur); }
    chain(n, b, envelope(t, a, dur, g), out);
    startNoise(n, t);
    n.stop(t + dur * 1.5 + 0.02);
  }
  function ring(out, t, { f, dur, g, a = 0.003, type = 'sine' }) {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.value = f;
    chain(o, envelope(t, a, dur, g), out);
    o.start(t);
    o.stop(t + dur * 1.5 + 0.02);
  }
  // A held noise with a hand-drawn loudness: [[time, level], ...]
  function drawn(out, t, points, ...nodes) {
    const n = noiseSource(), e = gain(0);
    e.gain.setValueAtTime(0, t);
    for (const [at, v] of points) e.gain.linearRampToValueAtTime(v, t + at);
    chain(n, ...nodes, e, out);
    startNoise(n, t);
    n.stop(t + points[points.length - 1][0] + 0.02);
  }
  const vary = (x, by = 0.08) => x * (1 - by + rng() * 2 * by);

  // Each returns how long it sounds. `o` may carry dur (winch, pen) or count (teletype).
  const SFX = {
    pen(out, t, o) { // a nib on cream paper
      const dur = o.dur || vary(0.22, 0.25), pts = [];
      for (let x = 0.02; x < dur; x += 0.022) pts.push([x, 0.1 + 0.16 * rng()]);
      pts.push([dur + 0.03, 0]);
      drawn(out, t, pts, filter('bandpass', vary(2900), 1.3), filter('lowpass', 5200, -3));
      return dur + 0.05;
    },
    tear(out, t) { // slow at first, then it gives
      const pts = [], dur = vary(0.62);
      for (let x = 0.012; x < dur; x += 0.009) {
        const u = x / dur;
        pts.push([x, (0.1 + 0.36 * u * u + (rng() < 0.3 ? 0.22 * u : 0)) * (0.5 + 0.5 * rng())]);
      }
      pts.push([dur + 0.05, 0]);
      const band = filter('bandpass', 1500, 0.6);
      band.frequency.setValueAtTime(1300, t);
      band.frequency.linearRampToValueAtTime(2900, t + dur);
      drawn(out, t, pts, band, filter('lowpass', 7000, -3));
      burst(out, t + dur, { dur: 0.12, f: 900, q: 0.7, g: 0.2, a: 0.006 });
      return dur + 0.3;
    },
    turn(out, t) { // a sheet lifted, swung over, and laid down
      const lift = filter('bandpass', 1900, 0.7);
      lift.frequency.setValueAtTime(1500, t);
      lift.frequency.linearRampToValueAtTime(3300, t + 0.16);
      lift.frequency.linearRampToValueAtTime(1000, t + 0.42);
      drawn(out, t, [[0.03, 0.12], [0.09, 0.06], [0.17, 0.21], [0.24, 0.1], [0.34, 0.16], [0.46, 0]], lift);
      burst(out, t + 0.38, { dur: 0.16, type: 'lowpass', f: 620, q: 0, g: 0.42, a: 0.008 });
      return 0.65;
    },
    teletype(out, t, o) {
      const count = clamp(Math.round(o.count || 1), 1, 80);
      let at = t;
      for (let i = 0; i < count; i++) {
        const g = vary(1, 0.2);
        burst(out, at, { dur: 0.045, f: vary(2300), q: 1.2, g: 0.3 * g, a: 0.002 });
        burst(out, at + 0.004, { dur: 0.07, f: vary(640), q: 2, g: 0.42 * g, a: 0.003 });
        ring(out, at, { f: vary(172, 0.04), dur: 0.06, g: 0.13 * g, a: 0.003, type: 'triangle' });
        at += vary(0.102, 0.12);
      }
      return at - t + 0.12;
    },
    winch(out, t, o) { // an electric motor taking up a load, pawl ticking over the ratchet
      const dur = clamp(o.dur || 2.4, 0.6, 12), e = gain(0, out);
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(1, t + 0.18);
      e.gain.setValueAtTime(1, t + dur - 0.3);
      e.gain.linearRampToValueAtTime(0, t + dur);
      const m = ctx.createOscillator(), low = filter('lowpass', 900, 0);
      m.setPeriodicWave(wave('motor', [0.6, 1, 0.5, 0.75, 0.3, 0.4, 0.2, 0.2, 0.1]));
      m.frequency.setValueAtTime(46, t);
      m.frequency.setTargetAtTime(71, t, 0.16);
      m.frequency.setTargetAtTime(50, t + dur - 0.35, 0.15);
      chain(m, gain(0.17), low, e);
      m.start(t); m.stop(t + dur + 0.02);
      const n = noiseSource(0.7);
      chain(n, filter('bandpass', 380, 0.8), gain(0.16), e);
      startNoise(n, t); n.stop(t + dur + 0.02);
      for (let at = 0.14; at < dur - 0.16; at += vary(0.088, 0.05)) {
        burst(e, t + at, { dur: 0.05, f: vary(1250), q: 3, g: 0.3, a: 0.002 });
      }
      burst(out, t + dur - 0.1, { dur: 0.2, type: 'lowpass', f: 420, q: 0, g: 0.5, a: 0.005 });
      return dur + 0.25;
    },
    switch(out, t) { // bakelite, over the centre and home
      burst(out, t, { dur: 0.03, f: 1500, q: 2, g: 0.2, a: 0.002 });
      burst(out, t + 0.045, { dur: 0.06, f: 1050, q: 1.8, g: 0.5, a: 0.002 });
      ring(out, t + 0.045, { f: 240, dur: 0.08, g: 0.13, type: 'triangle' });
      return 0.2;
    },
    bell(out, t) { // iron, struck under water: dull, slow to beat, a long way to go
      const water = gain(0.5, sfxWater().input);
      const dry = gain(0.8, out);
      const near = filter('lowpass', 2400, -3);
      near.connect(dry); near.connect(water);
      for (const [r, g, dur] of [[0.5, 0.5, 5], [1, 1, 4.2], [1.183, 0.7, 3.4], [1.506, 0.42, 2.6], [2, 0.5, 2.2], [2.67, 0.26, 1.3], [3.35, 0.18, 0.8], [4.6, 0.1, 0.45]]) {
        ring(near, t, { f: 262 * r, dur, g: g * 0.075, a: 0.005 });
        ring(near, t, { f: 262 * r + 0.55 + r * 0.4, dur: dur * 0.9, g: g * 0.05, a: 0.005 });
      }
      burst(near, t, { dur: 0.05, f: 1400, q: 1, g: 0.2, a: 0.003 });
      return 7.5;
    },
    lamp(out, t) { // a relay, then a filament waking: glass ticks once as it warms
      burst(out, t, { dur: 0.05, f: 900, q: 1.6, g: 0.42, a: 0.002 });
      ring(out, t, { f: 150, dur: 0.1, g: 0.15, a: 0.004 });
      const o = ctx.createOscillator(), e = gain(0);
      o.setPeriodicWave(wave('lamp', [0.5, 1, 0.2, 0.6, 0.1, 0.3]));
      o.frequency.value = 100;
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(0.055, t + 0.16);
      e.gain.setTargetAtTime(0, t + 0.2, 0.17);
      chain(o, filter('lowpass', 900, 0), e, out);
      o.start(t); o.stop(t + 1.4);
      ring(out, t + 0.34, { f: 2750, dur: 0.07, g: 0.028, a: 0.002 });
      return 1.4;
    },
  };
  const ALIAS = {
    tear: 'tear', papertear: 'tear', teardown: 'tear', turn: 'turn', paperturn: 'turn', paper: 'turn', flip: 'turn', page: 'turn', pageturn: 'turn',
    pen: 'pen', pencil: 'pen', write: 'pen', teletype: 'teletype', type: 'teletype', key: 'switch', click: 'switch', switch: 'switch', relay: 'switch',
    winch: 'winch', bell: 'bell', lamp: 'lamp',
  };
  // Relative levels of the desk, measured against the hum and the song.
  const SFX_LEVEL = { pen: 0.75, tear: 0.62, turn: 0.85, teletype: 1, winch: 0.6, switch: 1.1, bell: 0.75, lamp: 1 };
  const active = new Set(), lastAt = {};

  function sfx(name, { t = ctx.currentTime + 0.01, gain: g = 1, ...o } = {}) {
    const id = ALIAS[String(name).toLowerCase().replace(/[^a-z]/g, '')];
    if (!id || t - (lastAt[id] ?? -1) < 0.03) return null; // unknown, or the same thing twice at once
    lastAt[id] = t;
    const out = gain(SFX_LEVEL[id] * g, sfxBus), len = SFX[id](out, t, o);
    const h = {
      name: id, end: t + len,
      stop(at = ctx.currentTime) {
        if (!active.delete(h)) return;
        out.gain.setTargetAtTime(0, at, 0.02);
      },
    };
    active.add(h);
    if (!ctx.startRendering) setTimeout(() => { active.delete(h); out.disconnect(); }, (t - ctx.currentTime + len + 0.5) * 1000);
    return h;
  }
  function stopSfx(at = ctx.currentTime) {
    for (const h of [...active]) h.stop(at);
    if (sfxSea) {
      const old = sfxSea;
      sfxSea = null;
      old.wet.gain.setTargetAtTime(0, at, 0.05);
      if (!ctx.startRendering) setTimeout(() => old.end(), 600);
    }
  }

  // Build the water before it is needed, so the first song starts on time.
  const warm = () => { songWater(); };

  function setVolume({ master: m, song, room: r } = {}, t = ctx.currentTime) {
    const set = (node, v) => { if (typeof v === 'number' && v >= 0) node.gain.setTargetAtTime(clamp(v, 0, 1.5), t, 0.04); };
    set(master, m); set(songBus, song); set(roomBus, r);
  }

  return { ctx, warm, sing, stopSong, ambience, tick, sfx, stopSfx, setVolume, names: Object.keys(SFX) };
}

// ---------------------------------------------------------------- 3. live

// createSynth() never throws and never blocks the game. With no audio at all (muted, refused, or before the first click)
// sing() still runs its onProgress and resolves on time, so the pen draws exactly as it would have.
export function createSynth() {
  let ctx = null, engine = null, unlocking = null, ticker = null, seq = 0;
  let current = null;                       // the song now sounding: { finish(completed) }
  const volume = { master: 1, song: 1, room: 1 };
  const mood = {};
  const now = () => performance.now() / 1000;
  const live = () => !!engine && ctx.state === 'running';

  function unlock() {                        // call from a click or a key press; safe to call every time
    if (live()) return Promise.resolve(true);
    if (unlocking) { try { ctx?.resume()?.catch(() => {}); } catch { /* keep waiting */ } return unlocking; }
    try {
      if (!ctx) {
        const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!AC) return Promise.resolve(false);
        ctx = new AC({ latencyHint: 'interactive' });
        engine = createEngine(ctx, { seed: (Date.now() & 0xffffff) | 1 });
        engine.warm();
        engine.setVolume(volume);
        if (Object.keys(mood).length) engine.ambience(mood);
        ticker = setInterval(() => { if (live()) engine.tick(ctx.currentTime + 2.2); }, 1000);
      }
      const giveUp = new Promise(r => setTimeout(r, 1200));
      unlocking = Promise.race([ctx.resume(), giveUp]).catch(() => {}).then(() => { unlocking = null; return live(); });
      return unlocking;
    } catch {
      ctx = engine = null;
      return Promise.resolve(false);
    }
  }

  // Resolves true when sung to the end, false when stopped. onProgress(u, { index, t }) follows the ear, not the scheduler.
  function sing(sentence, { from = 'deep', onProgress, rate = 1, distance } = {}) {
    current?.finish(false, true);
    const me = ++seq;
    return new Promise(resolve => {
      let handle = null, frame = 0, timer = 0, over = false, begun = 0, startIn = 0;
      const timeline = sentenceTimeline(sentence, { from, rate });
      const say = u => { try { onProgress?.(u, locate(timeline, u)); } catch (e) { console.error(e); } };
      const job = {
        finish(completed, keepTail) {
          if (over) return;
          over = true;
          if (frame) cancelAnimationFrame(frame);
          clearTimeout(timer);
          if (current === job) current = null;
          if (!completed && handle) keepTail ? handle.stop() : engine.stopSong();
          resolve(completed);
        },
      };
      current = job;
      const step = () => {
        frame = 0;
        clearTimeout(timer);
        if (over) return;
        const u = timeline.total ? clamp((now() - begun) / timeline.total, 0, 1) : 1;
        say(u);
        if (over) return;
        if (u >= 1) return job.finish(true);
        // rAF for smoothness, a timer beside it because hidden tabs get no frames.
        frame = requestAnimationFrame(step);
        timer = setTimeout(() => { if (frame) cancelAnimationFrame(frame); step(); }, 120);
      };
      const begin = () => {
        if (over || me !== seq) return;
        begun = now();
        if (live()) {
          try {
            startIn = 0.08;
            handle = engine.sing(sentence, { from, rate, distance, t: ctx.currentTime + startIn });
            begun += startIn + (ctx.outputLatency || ctx.baseLatency || 0);
          } catch (e) { console.error(e); handle = null; }
        }
        step();
      };
      if (unlocking) Promise.race([unlocking, new Promise(r => setTimeout(r, 500))]).then(begin);
      else begin();
    });
  }

  function ambience(partial = {}) {
    for (const k of ['weather', 'hum', 'ship', 'ice']) if (partial[k] !== undefined) mood[k] = partial[k];
    if (engine) engine.ambience(partial);
  }

  return {
    unlock,
    sing,
    stop({ all = false } = {}) {             // the song and its echo; with all:true everything on the desk as well
      const wasSinging = !!current;
      current?.finish(false);
      if (engine) {
        if (!wasSinging) engine.stopSong();
        if (all) { engine.stopSfx(); ambience({ weather: null, hum: 0, ship: null, ice: 0 }); }
      }
    },
    ambience,
    sfx(name, opts) { return live() ? engine.sfx(name, opts) : null; },
    setVolume(v = {}) {
      for (const k of ['master', 'song', 'room']) if (typeof v[k] === 'number') volume[k] = clamp(v[k], 0, 1.5);
      engine?.setVolume(volume);
    },
    get ready() { return live(); },
    destroy() {
      current?.finish(false);
      clearInterval(ticker);
      ctx?.close?.().catch(() => {});
      ctx = engine = null;
    },
  };
}
