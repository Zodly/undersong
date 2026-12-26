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
  deep: { a: 0.13, r1: 0.02, r2: 0.22 },
  tape: { a: 0.13, r1: 0.02, r2: 0.22 },
  you:  { a: 0.014, r1: 0.006, r2: 0.022 },
};
export const CONTROL_RATE = 400;
const TAIL = 0.9; // control curves run this long past the last word

// The curves that drive one sung sentence, sampled at CONTROL_RATE. `freq` is the contour, in hertz. Everything else is the
// animal around it: loudness, air, the two moving resonances of its throat (f1, f2), the water it pushes (sub), where it is
// (pan), and the closing breath. This is the whole performance; the graph only gives it a body.
export function controlCurves(sentence, { from = 'deep', rate = 1, seed = 1 } = {}) {
  const timeline = sentenceTimeline(sentence, { from, rate });
  const spans = voicedSpans(timeline);
  const seconds = timeline.total + TAIL;
  const n = Math.ceil(seconds * CONTROL_RATE) + 1;
  const hz = (REGISTERS[sentence.register] || REGISTERS.mid).hz;
  const machine = from === 'you';
  const shape = SHAPE[from] || SHAPE.deep;
  const rng = makeRng(seed);
  const slow = wander(rng, 0.8, seconds), quick = wander(rng, 4.5, seconds), jitter = wander(rng, 60, seconds);
  const swell = wander(rng, 1.3, seconds), rough = wander(rng, 11, seconds);
  const throat = wander(rng, 0.9, seconds), tongue = wander(rng, 1.7, seconds), drift = wander(rng, 0.16, seconds);
  const slack = wander(rng, 2.2, seconds);
  const wowPhase = rng() * 6.283;
  // How each stretch is delivered: how wide the mouth opens, when it is widest, how hard it leans. Chance, never the word:
  // the voice must not say more than the paper does.
  const manner = spans.map(() => ({ wide: 0.6 + 0.4 * rng(), when: 0.4 + 0.3 * rng(), lean: 0.86 + 0.14 * rng() }));

  const make = () => new Float32Array(n);
  const freq = make(), amp = make(), air = make(), bright = make(), breath = make(), f1 = make(), f2 = make(), sub = make(), send = make(), pan = make(), loose = make();
  const valueIn = (s, t) => pitchAt(s.word, clamp((t - s.t0) / (s.t1 - s.t0) * (s.u1 - s.u0) + s.u0, s.u0 + 1e-9, s.u1 - 1e-9));
  // A release may be long, but never so long that it fills the silence after it.
  const release = spans.map((s, i) => (spans[i + 1] ? Math.min(shape.r2, (spans[i + 1].t0 - s.t1) * 0.6) : shape.r2));
  const b = timeline.segments.find(s => s.breath);
  let k = 0, open = 0.1, push = 0, trail = 0;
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
          const leave = Math.min(s.t1 + release[k] + 0.02, next.t0 - 0.02), arrive = next.t0 - 0.005;
          if (t > leave) v += (valueIn(next, next.t0) - v) * ease((t - leave) / Math.max(0.001, arrive - leave));
        }
      }
    }
    // Living irregularity, in cents: small enough never to bend a contour.
    let cents = machine ? 0 : slow(t) * 6 + quick(t) * 5 + jitter(t) * 7;
    if (from === 'tape') cents += 9 * Math.sin(6.283 * 0.55 * t + wowPhase) + 3 * Math.sin(6.283 * 6.3 * t);
    freq[i] = hz * 2 ** ((v * SPAN_SEMITONES) / 12 + cents / 1200);

    let a = 0, arc = 0, mouth = 0.08, lean = 1, lag = 0, tailward = 1;
    for (let j = Math.max(0, k - 1); j <= Math.min(spans.length - 1, k + 1); j++) {
      const p = spans[j], len = p.t1 - p.t0, rise = Math.min(shape.a, len * 0.35), r2 = release[j];
      if (t >= p.t0 && t < p.t1 + r2 * 1.5) lag = Math.max(lag, ease((t - p.t0) / rise) * (1 - ease((t - p.t1) / (r2 * 1.5))));
      if (t < p.t0 || t > p.t1 + r2) continue;
      const e = ease((t - p.t0) / rise) * (1 - ease((t - (p.t1 - shape.r1)) / (shape.r1 + r2)));
      if (e > a) {
        a = e;
        const u = clamp((t - p.t0) / len, 0, 1), m = manner[j];
        arc = Math.sin(Math.PI * u);
        mouth = 0.08 + m.wide * (u < m.when ? ease(u / m.when) : 1 - 0.75 * ease((u - m.when) / (1 - m.when)));
        lean = m.lean;
        tailward = clamp((t - p.t1 + 0.05) / 0.09, 0, 1);
      }
    }
    if (machine) {
      // The oscillator does its best: it catches on the second try, and then the supply sags a little under it.
      const on = s ? Math.max(0, t - s.t0) : 0, stumble = 1 - 0.4 * Math.exp(-on / 0.06) * (0.5 - 0.5 * Math.cos(6.283 * 27 * on));
      amp[i] = a * (0.86 + 0.14 * Math.exp(-on / 0.12)) * stumble * (1 + 0.03 * rough(t));
      continue;
    }
    if (b && t > b.start - 0.1) {
      // Taking a breath in, and keeping it: the throat opens slowly and does not close again.
      mouth = 0.1 + 0.9 * ease((t - b.start) / (b.dur * 0.5));
    }
    open += (mouth - open) * 0.03;              // about 80 ms: a mouth this size is heavy
    push += (a - push) * (a > push ? 0.012 : 0.004);
    bright[i] = 0.15 + 1.1 * open + 0.2 * throat(t);
    amp[i] = a * lean * (0.6 + 0.4 * arc) * (1 + 0.14 * swell(t) + 0.08 * quick(t + 0.7) + 0.06 * rough(t) + 0.04 * jitter(t + 0.3));
    air[i] = lag * (0.55 + 0.45 * (1 - arc)) * (1 + 0.3 * swell(t + 0.4) + 0.2 * rough(t + 0.2));
    // Resonances of one large body, the same at every register. They only move aside for a note that climbs above them.
    const note = freq[i];
    f1[i] = Math.hypot(180 + 230 * open + 40 * throat(t), 0.85 * note);
    f2[i] = Math.hypot(500 + 520 * open + 190 * tongue(t), 1.15 * note);
    sub[i] = push * (0.8 + 0.35 * rough(t) * 0.5 + 0.2 * swell(t));
    // The sea keeps the end of a word better than its beginning: the echo opens as each note is let go, not under it.
    trail += (tailward - trail) * 0.02;
    send[i] = trail;
    pan[i] = 0.42 * drift(t);
    loose[i] = -4 + 7 * slack(t);
  }
  if (b) {
    const out = machine ? 0.05 : 0.75;
    for (let i = 0; i < n; i++) {
      const t = i / CONTROL_RATE - b.start, u = t / b.dur;
      if (t < 0 || t > b.dur + out) continue;
      if (machine) {
        // It has no lungs. It winds a small bellows up, tooth by tooth, holds it as long as it can, and lets go.
        const teeth = 9, x = clamp(u / 0.62, 0, 1) * teeth, tooth = Math.floor(x);
        breath[i] = Math.min(1, (tooth + ease((x - tooth) * 4)) / teeth) * (1 - ease((u - 0.97) / 0.05)) * (1 + 0.08 * rough(t));
      } else {
        // Drawn in, a catch, and then kept. It trembles with the effort of keeping still, and is never let out.
        const drawn = clamp(u / 0.46, 0, 1) ** 1.6;
        breath[i] = drawn * (1 - 0.72 * ease((u - 0.46) / 0.07)) * (1 - ease((t - b.dur + 0.35) / (out + 0.35)))
          * (1 + 0.1 * rough(t) + 0.1 * swell(t));
        // Under it, twice, something slow and very large: two beats of a heart.
        for (const at of [0.36, 0.8]) for (const [d, g] of [[0, 0.75], [0.27, 0.45]]) {
          const x = (t - at * b.dur - d) / 0.085;
          if (Math.abs(x) < 3) sub[i] += g * Math.exp(-x * x);
        }
      }
    }
  }
  for (const c of [amp, air, breath, sub]) { c[0] = 0; for (let i = 0; i < 20; i++) c[n - 1 - i] *= i / 20; }
  return { timeline, spans, freq, amp, air, bright, breath, f1, f2, sub, send, pan, loose, seconds: (n - 1) / CONTROL_RATE, hz };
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
  deep: { low: 0.59, mid: 0.52, high: 0.45 },
  tape: { low: 0.37, mid: 0.36, high: 0.25 },
  you:  { low: 0.98, mid: 0.83, high: 0.6 },
};

// What the singer's folds make before the body shapes it. `core` is always there; `edge` comes and goes as the mouth opens.
// In the low register the fundamental is weak on purpose: a laptop cannot make 82 Hz, but the ear rebuilds it from harmonics
// three to ten. Kept dark: a voice rich in harmonics all the way up is what a synthesizer does.
const FOLDS = {
  low:  { core: [0.5, 0.8, 1, 0.95, 0.75, 0.5, 0.3, 0.16], edge: [0, 0, 0.3, 0.6, 0.9, 1, 1, 0.9, 0.75, 0.6, 0.45, 0.33, 0.24, 0.17, 0.12, 0.08] },
  mid:  { core: [1, 0.55, 0.32, 0.1, 0.05], edge: [0, 0.2, 0.9, 0.9, 0.95, 0.55, 0.36, 0.22, 0.13, 0.07] },
  high: { core: [1, 0.25, 0.07], edge: [0, 0.7, 1, 0.6, 0.3, 0.14, 0.06] },
};
// The keyer is a reed in a tin horn: mostly odd harmonics, and no real bottom.
const REED = {
  low:  [0.6, 0.45, 1, 0.6, 0.85, 0.52, 0.62, 0.4, 0.44, 0.28, 0.3, 0.18, 0.2, 0.1, 0.13],
  mid:  [0.7, 0.16, 1, 0.16, 0.6, 0.1, 0.3, 0.05, 0.12],
  high: [1, 0.12, 0.45, 0.06, 0.14],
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
  const vary = (x, by = 0.08) => x * (1 - by + rng() * 2 * by);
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
      // The keyer: one reedy oscillator, mains ripple, and a tin horn the size of a hand lowered into the same sea.
      const o = osc(wave('you' + register, REED[register]), 0);
      const key = driven(curves.amp);
      const ripple = ctx.createOscillator(), depth = gain(0.02), am = gain(0.98);
      ripple.frequency.value = 100;
      chain(ripple, depth, am.gain);
      sources.push(ripple);
      const horn = filter('highpass', 160, -3);
      const valve = shaper(x => (Math.tanh(1.5 * x + 0.3) - Math.tanh(0.3)) / 1.05);
      chain(o, gain(0.6), valve, filter('highpass', 30), am, key, horn);
      chain(horn, filter('peaking', 1200, 1.3, 6), filter('lowpass', 2500, -3), gain(0.3), level);
      // A relay closes for every stroke and opens after it.
      const relay = gain(0.6 / TRIM.you[register], horn);
      for (const p of curves.spans) {
        burst(relay, t + p.t0, { dur: 0.05, f: vary(1050), q: 2.2, g: 0.5, a: 0.003 });
        burst(relay, t + p.t1 + 0.012, { dur: 0.045, f: vary(760), q: 2.2, g: 0.4, a: 0.003 });
      }
      if (hasBreath) {
        chain(breathNoise, filter('bandpass', 880, 1.6), breathGain, gain(0.42 / TRIM.you[register]), horn);
        sources.push(breathNoise);
        const b = timeline.segments.find(x => x.breath);
        for (let i = 0; i < 9; i++) burst(relay, t + b.start + b.dur * 0.62 * i / 9, { dur: 0.035, f: vary(900), q: 3, g: 0.16, a: 0.003 });
        burst(relay, t + b.start + b.dur, { dur: 0.05, f: 700, q: 2.2, g: 0.4, a: 0.003 });
      }
      level.connect(gain(0.86, out));
      level.connect(gain(0.24, songWater().input));
    } else {
      // The singer. A pair of folds, one a little slack, and air dragged between them; then a throat that is always moving.
      const voiced = driven(curves.amp), folds = gain(1);
      const core = wave('core' + register, FOLDS[register].core), twin = osc(core, 0);
      osc(core, 0).connect(gain(0.62, folds));
      twin.connect(gain(0.24, folds));
      control(curves.loose).connect(twin.detune);
      const edge = driven(curves.bright);
      osc(wave('edge' + register, FOLDS[register].edge), 2).connect(edge);
      edge.connect(gain({ low: 0.4, mid: 0.38, high: 0.42 }[register], folds));
      folds.connect(voiced);
      // The body: fixed bones, and two resonances that travel as the mouth opens and shuts. The same ones at every register.
      const mouth = gain(1), body = gain(1);
      const f1 = control(curves.f1), f2 = control(curves.f2);
      const moving = (track, q, dB) => { const f = filter('peaking', 0, q, dB); track.connect(f.frequency); return f; };
      chain(voiced, mouth, moving(f1, 1, 5), moving(f2, 1.8, 10), filter('peaking', 1500, 1.5, -3), body);
      const resonance = (track, q, g, times, from) => {
        const f = filter('bandpass', 0, q);
        track.connect(times === 1 ? f.frequency : gain(times, f.frequency));
        chain(from, f, gain(g), body);
      };
      // The air is chopped by the folds, so it belongs to the note instead of lying on top of it.
      const airNoise = noiseSource(0.8), chopped = gain(0.5), airGain = driven(curves.air);
      folds.connect(gain(0.7, chopped.gain));
      chain(airNoise, filter('highpass', 220, -3), filter('lowpass', 2600, -3), chopped, airGain, gain(0.24), mouth);
      sources.push(airNoise);
      // The water it moves: pressure, not a note. This is most of its size, the same at every register.
      // It goes past the echo: a rumble that hung in the water would fill the silences, and turn the animal into a ship.
      const deepNoise = noiseSource(0.5);
      chain(deepNoise, filter('lowpass', 58, 1), filter('highpass', 24, -3), driven(curves.sub), gain(voice === 'tape' ? 0 : (register === 'low' ? 0.42 : 0.65) * (1 - 0.5 * d)), out);
      sources.push(deepNoise);
      if (hasBreath) { // the same breath, through the same throat, in every register
        // narrower than the singing voice, so that it is a hollow being filled and not a wind
        const hollow = gain(3.7 * TRIM.deep.mid / TRIM.deep[register]);
        chain(breathNoise, filter('highpass', 130, -3), filter('lowpass', 2300, -3), breathGain, hollow);
        resonance(f1, 3, 0.8, 1, hollow);
        resonance(f2, 4, 1.1, 1, hollow);
        resonance(f2, 4, 0.6, 1.9, hollow);
        sources.push(breathNoise);
      }
      // It is never quite still: the echo off its own back slides against the voice, and it turns as it sings.
      const back = ctx.createDelay(0.05), roll = ctx.createOscillator();
      back.delayTime.value = 0.0062;
      roll.frequency.value = 0.09 + 0.05 * rng();
      chain(roll, gain(0.0016), back.delayTime);
      sources.push(roll);
      const far = filter('lowpass', 4400 - 2900 * d, -3);
      body.connect(far);
      chain(body, back, gain(0.2), far);
      chain(far, gain(0.34 * (1.1 - 0.3 * d)), level);

      if (voice === 'tape') {
        // The same throat, years ago: its own water, then a tired machine.
        const head = gain(1.5), water = makeWater(head);
        made.push(water);
        level.connect(gain(0.8, head));
        level.connect(gain(0.22, water.input));
        const reel = gain(0);
        chain(head, shaper(x => Math.tanh(1.6 * x) / 1.6), filter('highpass', 230, -3), filter('highpass', 110, -3), filter('peaking', 1300, 0.9, 4), filter('lowpass', 3000, -3), reel, out);
        const hiss = noiseSource();
        chain(hiss, filter('highpass', 1400, -3), filter('lowpass', 6500, -3), gain(0.0065), reel);
        sources.push(hiss);
        tail = 1.3;
        reel.gain.setValueAtTime(0, t);
        reel.gain.linearRampToValueAtTime(1, t + 0.05);
        reel.gain.setValueAtTime(1, t + seconds);
        reel.gain.linearRampToValueAtTime(0, t + seconds + 1.2);
      } else {
        const side = ctx.createStereoPanner();
        control(curves.pan).connect(side.pan);
        chain(level, gain(0.95 - 0.55 * d), side, out);
        // A little less echo under the note itself, or the old notes muddy the end of a glide; most of all in the high register.
        const clear = 1 - (1 - d) * { low: 0.3, mid: 0.23, high: 0.38 }[register], lingering = driven(curves.send);
        level.connect(gain((0.2 + 0.58 * d) * clear, songWater().input));
        level.connect(lingering);
        lingering.connect(gain((0.3 + 0.6 * d) * clear, songWater().input));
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

    // The stove. It needs no electricity, so it is what is left when the generator goes.
    const stove = layer('stove'), draught = gain(0.7);
    chain(loop(0.5), filter('bandpass', 155, 0.8), gain(1.3), draught, stove);
    chain(loop(0.8), filter('bandpass', 420, 0.7), gain(0.3), draught);
    src.push(lfo(0.21, 0.16, draught.gain), lfo(0.083, 0.14, draught.gain), lfo(1.7, 0.06, draught.gain));

    // The generator, under the floor, two rooms away. `current` is what it powers (coils, and the hiss of every set in the
    // room), and goes the instant it fails; `engine` is iron, and has to run down.
    const hum = layer('hum'), current = gain(1, hum), iron = gain(1, hum), floor = filter('lowpass', 700, -3), shaft = ctx.createConstantSource();
    shaft.offset.value = 1;
    const humOsc = (f, w, g) => {
      const o = ctx.createOscillator();
      o.frequency.value = 0;
      if (w) o.setPeriodicWave(w);
      shaft.connect(gain(f, o.frequency));
      chain(o, gain(g), floor);
      src.push(o);
    };
    const coil = wave('hum', [0.4, 1, 0.16, 0.8, 0.1, 0.62, 0.05, 0.32, 0.02, 0.12]);
    humOsc(50, coil, 0.7);
    humOsc(50.11, coil, 0.24);
    const settle = gain(0.93);
    chain(floor, settle, current);
    src.push(lfo(0.19, 0.05, settle.gain));
    const chug = gain(0.5), beat = ctx.createOscillator();
    beat.frequency.value = 0;
    shaft.connect(gain(12.5, beat.frequency));
    chain(beat, gain(0.45), chug.gain);
    chain(loop(0.6), filter('bandpass', 190, 0.9), gain(1.15), chug, iron);
    chain(loop(1), filter('bandpass', 2600, 0.5), gain(0.05), current);
    src.push(shaft, beat);
    Object.assign(L, { shaft, current, iron });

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
    Object.assign(L, { diesel: engine, screw: bladeOsc });

    // For the title and the last page: the same water with nobody in it. Five fixed resonances, tuned to nothing, each coming
    // and going over half a minute. They never slide, because in this game anything that slides is a word.
    const coda = layer('coda'), depths = [[61, 0.7, 0.031], [97, 0.75, 0.043], [149, 0.7, 0.027], [233, 0.6, 0.037], [379, 0.4, 0.021]];
    const still = loop(0.55);
    for (const [f, g, rate] of depths) {
      const come = gain(0), tide = ctx.createOscillator();
      tide.frequency.value = rate;
      chain(tide, shaper(x => (0.5 + 0.5 * x) ** 3)).connect(come.gain); // away for longer than it is there
      chain(still, filter('bandpass', f, 5), gain(g * 4.6), come, coda);
      src.push(tide);
    }

    L.ice = layer('ice');
    for (const x of src) x.buffer ? startNoise(x, t) : x.start(t);
    room = { L, src, state: { weather: 'calm', hum: 0, ship: null, ice: 0, coda: 0 }, iceNext: t + 2.5, iceLevel: 0, stoveNext: t + 1.5, stoveLevel: 0, codaNext: t + 7 };
  }

  const LEVEL = { wind: 0.16, whistle: 0.1, sea: 0.13, spray: 0.03, hum: 0.05, ship: 0.13, ice: 0.12, stove: 0.032, coda: 0.1 };

  // Partial: only the keys given change. `ramp` scales how slowly.
  function ambience(partial = {}, { t = ctx.currentTime, ramp = 1 } = {}) {
    const first = !room;
    if (first) buildRoom(t);
    const { L, state } = room, was = { ...state };
    for (const k of ['weather', 'hum', 'ship', 'ice', 'coda']) if (partial[k] !== undefined) state[k] = partial[k];
    if (!first && JSON.stringify(was) === JSON.stringify(state)) return; // may be called every frame
    const w = weatherLevels(state.weather, state.ice);
    room.level = room.level || {};
    const coda = clamp(Number(state.coda) || 0, 0, 1);
    for (const k of ['sea', 'wind']) w[k] *= 1 - 0.45 * coda;
    const go = (name, x, tc) => {
      if (room.level[name] === x * LEVEL[name] && !first) return; // leave whatever it is in the middle of
      L[name].gain.cancelScheduledValues(t); // anything still to come belongs to the old weather
      L[name].gain.setTargetAtTime(room.level[name] = x * LEVEL[name], t, tc * ramp);
    };
    go('wind', w.wind, 1.6); go('sea', w.sea, 1.8); go('whistle', w.whistle, 2.2); go('spray', w.spray, 1.8);
    L.windBand.frequency.setTargetAtTime(w.pitch, t, 2 * ramp);
    go('ice', w.ice, 1.5);
    room.iceLevel = w.ice;
    room.stoveLevel = w.sea || w.wind ? 1 - 0.8 * coda : 0; // on the last page nobody is sitting by it
    go('stove', room.stoveLevel, 1.5);
    go('coda', coda, 4);
    if (coda > 0 && !room.codaWater) room.codaWater = makeWater(L.coda);
    go('ship', shipLevel(state.ship) ** 1.5, 2.2);
    if (state.ship) { // a small boat is a small engine going faster, not a large one further off
      const small = !!state.ship.small;
      L.diesel.frequency.setTargetAtTime(small ? 71 : 38.5, t, 0.05); L.screw.frequency.setTargetAtTime(small ? 12.5 : 6.4, t, 0.05);
    }
    const hum = clamp(Number(state.hum) || 0, 0, 1), before = clamp(Number(was.hum) || 0, 0, 1);
    if (hum !== before || partial.hum !== undefined) {
      const speed = hum > 0 ? 0.86 + 0.14 * hum : 0.3;
      if (first) { go('hum', hum, 0.9); L.shaft.offset.setValueAtTime(speed, t); } // already running when we walk in
      else if (hum === 0 && before > 0.15) humStops(t, before);
      else {
        if (hum === 0 || before === 0) for (const p of [L.current.gain, L.iron.gain]) { p.cancelScheduledValues(t); p.setTargetAtTime(1, t, 0.05); } // it may be started again before it has finished stopping
        go('hum', hum, hum < before ? 0.75 : 0.9);
        L.shaft.offset.setTargetAtTime(speed, t, (hum < before ? 1.5 : 0.7) * ramp);
      }
    }
  }

  // It does not fade. The contactor drops, everything it was powering goes in the same instant, the iron turns over a few more
  // times, slower, and stops. Then for a moment even the weather is not there; it comes back as the ears do.
  function humStops(t, was) {
    room.level.hum = 0;
    const { L } = room, out = gain(0.75 * Math.sqrt(was), roomBus);
    L.current.gain.cancelScheduledValues(t);
    L.current.gain.setTargetAtTime(0, t, 0.018);
    L.shaft.offset.setTargetAtTime(0.12, t, 0.75);
    L.iron.gain.cancelScheduledValues(t);
    L.iron.gain.setTargetAtTime(0.6, t, 0.03);
    L.iron.gain.setTargetAtTime(0, t + 0.7, 0.13);
    L.hum.gain.setTargetAtTime(0, t + 1.7, 0.05);
    burst(out, t, { dur: 0.09, f: 620, q: 1.2, g: 0.34, a: 0.003 });
    burst(out, t + 0.012, { dur: 0.4, type: 'lowpass', f: 150, q: 1, g: 1, a: 0.006 });
    burst(out, t + 1.15, { dur: 0.45, type: 'lowpass', f: 115, q: 1, g: 0.6, a: 0.01 });
    for (const name of ['wind', 'sea', 'stove', 'spray', 'whistle']) {
      const g = L[name].gain, level = room.level[name];
      g.cancelScheduledValues(t);
      g.setTargetAtTime(level * 0.22, t, 0.12);
      g.setTargetAtTime(level, t + 3.6, 2.4);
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
    while (room.stoveNext < until) { // a stick settling: one soft tick, sometimes three
      const t = Math.max(room.stoveNext, ctx.currentTime + 0.02);
      if (room.stoveLevel) for (let i = 0, at = t, n = rng() < 0.3 ? 3 : 1; i < n; i++, at += 0.05 + rng() * 0.16) {
        burst(room.L.stove, at, { dur: 0.03 + rng() * 0.03, f: 260 + rng() * 420, q: 1.4, g: 1.2 + rng() * 2.6, a: 0.004 });
      }
      room.stoveNext = t + 2.5 + rng() ** 2 * 11;
    }
    while (room.codaNext < until) { // one far thing at a time, and a long wait after it
      const t = Math.max(room.codaNext, ctx.currentTime + 0.02);
      if (room.codaWater && clamp(Number(room.state.coda) || 0, 0, 1) > 0.02) {
        if (rng() < 0.6) burst(room.codaWater.input, t, { dur: 0.7, type: 'lowpass', f: 130 + rng() * 90, q: 1, g: 5, a: 0.02 });
        else burst(room.codaWater.input, t, { dur: 0.09, f: 850 + rng() * 500, q: 5, g: 3, a: 0.006 });
      }
      room.codaNext = t + 11 + rng() * 15;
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
          if (completed && handle && !live()) handle.stop();   // the sound was held up on the way: it must not come out later
          else if (!completed && handle) keepTail ? handle.stop() : engine.stopSong();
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
    for (const k of ['weather', 'hum', 'ship', 'ice', 'coda']) if (partial[k] !== undefined) mood[k] = partial[k];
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
        if (all) { engine.stopSfx(); ambience({ weather: null, hum: 0, ship: null, ice: 0, coda: 0 }); }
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
