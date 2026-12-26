// Listens to src/ui/synth.js without ears. Renders it through OfflineAudioContext in headless Chrome, then measures.
//   node tools/listen.mjs            measure everything, write pictures to shots/, exit 1 if anything is out of bounds
//   node tools/listen.mjs --wav      also write a dozen WAV files to shots/audio/ for a person to listen to
//   node tools/listen.mjs --quick    one voice in one register, no pictures
//   node tools/listen.mjs --pitch    all voices and registers against pitchAt, nothing else
//   node tools/listen.mjs --levels   loudness and character only: no pitch, no pictures
//   node tools/listen.mjs --wav-only only write the WAV files
import { chromium } from 'playwright-core';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { WORDS, REGISTERS, SPAN_SEMITONES, pitchAt } from '../src/core/lexicon.js';
import { sentenceTimeline, voicedSpans } from '../src/ui/synth.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const SR = 44100;
const problems = [];
const fail = m => { problems.push(m); console.log('  OUT OF BOUNDS: ' + m); };
const db = x => 20 * Math.log10(Math.max(x, 1e-9));
const f1 = x => (Number.isFinite(x) ? x.toFixed(1) : '-').padStart(7);
const quantile = (a, q) => { const s = Float64Array.from(a).sort(); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : NaN; };

// ------------------------------------------------------------ rendering
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
page.on('pageerror', e => fail('page error: ' + e.message));
page.on('console', m => { if (m.type() === 'error') fail('console: ' + m.text()); });
await page.route('**/*', async route => {
  const p = new URL(route.request().url()).pathname;
  if (p === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><link rel="icon" href="data:,"><body style="margin:0;background:#f3ecd8">' });
  try { return route.fulfill({ contentType: 'text/javascript', body: await readFile(path.join(root, p)) }); }
  catch { return route.fulfill({ status: 404, body: '' }); }
});
await page.goto('http://undersong.test/');
await page.evaluate(async () => {
  const synth = await import('/src/ui/synth.js');
  // events: { at, do:'sing'|'ambience'|'sfx'|'stop'|'stopVoice'|'stopSfx'|'volume', arg, opt }
  window.render = async ({ seconds, sampleRate, events, water = true, mono = false }) => {
    const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
    const e = synth.createEngine(ctx, { seed: 5, water });
    const act = (ev, t) => {
      if (ev.do === 'sing') e.sing(ev.arg, { ...ev.opt, t: t + 0.05 });
      if (ev.do === 'ambience') { e.ambience(ev.arg, { ...ev.opt, t }); }
      if (ev.do === 'sfx') e.sfx(ev.arg, { ...ev.opt, t: t + 0.01 });
      if (ev.do === 'stop') e.stopSong();
      if (ev.do === 'stopVoice') e.stopSong({ tail: true });
      if (ev.do === 'stopSfx') e.stopSfx();
      if (ev.do === 'volume') e.setVolume(ev.arg);
    };
    const later = new Map();
    for (const ev of events) {
      if (!ev.at) act(ev, 0);
      else later.set(ev.at, [...(later.get(ev.at) || []), ev]);
    }
    for (const [at, evs] of later) ctx.suspend(at).then(() => { evs.forEach(ev => act(ev, ctx.currentTime)); ctx.resume(); });
    e.tick(seconds);
    const buf = await ctx.startRendering();
    const pack = f => { const b = new Uint8Array(f.buffer, f.byteOffset, f.byteLength); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
    const l = buf.getChannelData(0), r = buf.getChannelData(1);
    if (mono) { for (let i = 0; i < l.length; i++) l[i] = (l[i] + r[i]) / 2; return [pack(l)]; }
    return [pack(l), pack(r)];
  };
});
async function render(o) {
  const ch = await page.evaluate(o => window.render(o), { sampleRate: SR, ...o });
  return ch.map(s => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); });
}

// ------------------------------------------------------------ measuring
function biquad(x, [b0, b1, b2, a1, a2]) {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
function highpass(x, f, q = Math.SQRT1_2) {
  const w = (2 * Math.PI * f) / SR, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
  return biquad(x, [(1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0, (-2 * c) / a0, (1 - al) / a0]);
}
// What is left after a small laptop speaker: fourth order, 250 Hz.
const laptop = x => highpass(highpass(x, 250, 0.54), 250, 1.31);
function kWeight(x) { // BS.1770 shelf then high-pass, coefficients derived for this sample rate
  const f0 = 1681.97, G = 3.99984, Q = 0.70718, K = Math.tan((Math.PI * f0) / SR), Vh = 10 ** (G / 20), Vb = Vh ** 0.49967, a0 = 1 + K / Q + K * K;
  const s = biquad(x, [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0]);
  const k = Math.tan((Math.PI * 38.1355) / SR), q = 0.50033, d = 1 + k / q + k * k;
  return biquad(s, [1, -2, 1, (2 * (k * k - 1)) / d, (1 - k / q + k * k) / d]);
}
// Loudness: gated integrated, and the loudest 400 ms.
function loudness(ch, pre = x => x) {
  const k = ch.map(c => kWeight(pre(c))), block = Math.floor(0.4 * SR), hop = Math.floor(0.1 * SR), p = [];
  for (let i = 0; i + block <= k[0].length; i += hop) {
    let e = 0;
    for (const c of k) for (let j = i; j < i + block; j++) e += c[j] * c[j];
    p.push(e / block);
  }
  const l = e => -0.691 + 10 * Math.log10(e + 1e-12), mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);
  const abs = p.filter(e => l(e) > -70), gate = l(mean(abs)) - 10;
  return { lufs: l(mean(abs.filter(e => l(e) > gate))), max: l(Math.max(...p)) };
}
const peak = ch => { let m = 0; for (const c of ch) for (const v of c) if (Math.abs(v) > m) m = Math.abs(v); return m; };
// A click is broadband energy above 7 kHz in one 1 ms frame that its neighbours (3 to 12 ms away) do not have.
// The voices are dark up there, so even a small step shows. Returns the worst: level, and how far above its surroundings.
function clicks(ch) {
  const h = highpass(highpass(highpass(ch[0], 7000), 7000), 7000), n = Math.floor(SR / 1000), e = [];
  for (let i = 0; i + n <= h.length; i += n) { let m = 0; for (let j = i; j < i + n; j++) m = Math.max(m, Math.abs(h[j])); e.push(m); }
  let worst = { level: -200, over: 0, at: 0 };
  for (let i = 12; i < e.length - 12; i++) {
    let near = 1e-6;
    for (let d = 3; d <= 12; d++) near = Math.max(near, e[i - d], e[i + d]);
    const level = db(e[i]), over = level - db(near);
    if (level > -72 && over > 12 && level > worst.level) worst = { level, over, at: i / 1000 };
  }
  return worst;
}
const isClick = c => c.level > -72;

// Pitch by YIN, window centred on t, over the whole register's range and three semitones past it on either side.
function trackPitch(x, t, hz) {
  const lo = hz * 2 ** (-10 / 12), hi = hz * 2 ** (10 / 12);
  const W = Math.floor(SR * Math.max(0.012, 1.6 / hz)), tMin = Math.floor(SR / hi), tMax = Math.ceil(SR / lo), c = Math.round(t * SR);
  if (c - tMax - W < 0 || c + tMax + W >= x.length) return null;
  const d = new Float64Array(tMax + 2);
  let sum = 0;
  for (let tau = 1; tau <= tMax + 1; tau++) {
    const a = c - ((tau + W) >> 1);
    let s = 0;
    for (let j = 0; j < W; j++) { const v = x[a + j] - x[a + j + tau]; s += v * v; }
    sum += s;
    d[tau] = (s * tau) / (sum || 1);
  }
  let best = tMin;
  for (let tau = tMin; tau <= tMax; tau++) if (d[tau] < d[best]) best = tau;
  for (let tau = tMin + 1; tau < tMax; tau++) if (d[tau] < d[best] + 0.08 && d[tau] <= d[tau - 1] && d[tau] < d[tau + 1]) { best = tau; break; }
  const a = d[best - 1], b = d[best], e = d[best + 1], den = a - 2 * b + e;
  return { hz: SR / (best + (den ? clamp1((a - e) / (2 * den)) : 0)), clarity: 1 - b };
}
const clamp1 = x => Math.max(-1, Math.min(1, x));
const toUnit = (f, hz) => (12 * Math.log2(f / hz)) / SPAN_SEMITONES;

function trackWord(x, id, from, register, step = 0.01) {
  const { hz } = REGISTERS[register], tl = sentenceTimeline({ words: [id] }, { from }), out = [];
  for (const s of voicedSpans(tl)) {
    for (let t = s.t0 + 0.03; t < s.t1 - 0.02; t += step) {
      const p = trackPitch(x, t + 0.05, hz);
      if (p) out.push({ u: t / tl.total, want: pitchAt(s.word, t / tl.total), got: toUnit(p.hz, hz), clarity: p.clarity });
    }
  }
  return out;
}
// An untrained matcher: which of the 24 shapes is nearest to what came out of the speaker?
function nearestWord(frames) {
  const cost = id => {
    let s = 0;
    for (const f of frames) { const v = pitchAt(WORDS[id], f.u); s += v === null ? 0.5 : Math.min(1, (v - f.got) ** 2); }
    return s / frames.length;
  };
  const ranked = Object.keys(WORDS).map(id => [id, cost(id)]).sort((a, b) => a[1] - b[1]);
  return { id: ranked[0][0], margin: ranked[1][1] / Math.max(1e-4, ranked[0][1]) };
}
const corr = (a, b) => {
  const m = v => v.reduce((s, x) => s + x, 0) / v.length, ma = m(a), mb = m(b);
  let n = 0, x = 0, y = 0;
  for (let i = 0; i < a.length; i++) { n += (a[i] - ma) * (b[i] - mb); x += (a[i] - ma) ** 2; y += (b[i] - mb) ** 2; }
  return n / Math.sqrt(x * y);
};

// ------------------------------------------------------------ 1. every word
const wavOnly = args.has('--wav-only'), levels = args.has('--levels'), pitchOnly = args.has('--pitch');
const quick = args.has('--quick') || levels || wavOnly || pitchOnly;
const voices = levels || wavOnly ? [] : quick && !pitchOnly ? ['deep'] : ['deep', 'you', 'tape'], registers = quick && !pitchOnly ? ['low'] : ['low', 'mid', 'high'];
const sheets = {};
if (voices.length) console.log('\nPITCH: tracked against pitchAt, all 24 words. "bare" is the voice alone; "laptop" is the full mix with its echo through a 250 Hz small speaker.');
if (voices.length) console.log('voice register |  bare: median  p95 cents | laptop: median  p95 cents | named right | mirror corr (worst) | gap depth dB | stray frames');
for (const from of voices) for (const register of registers) {
  const bare = [], small = [], tracks = {}, wrong = [], gaps = [];
  for (const id of Object.keys(WORDS)) {
    const total = sentenceTimeline({ words: [id] }, { from }).total, ev = [{ do: 'sing', arg: { words: [id], register, open: false }, opt: { from, seed: 11 } }];
    const [dry] = await render({ seconds: total + 0.4, events: ev, water: false, mono: true });
    const [full] = await render({ seconds: total + 0.4, events: ev, mono: true });
    const lap = laptop(full), a = trackWord(dry, id, from, register), b = trackWord(lap, id, from, register);
    const cents = f => Math.abs(f.got - f.want) * SPAN_SEMITONES * 100;
    a.forEach(f => bare.push(cents(f)));
    b.forEach(f => small.push(cents(f)));
    tracks[id] = b;
    const n = nearestWord(b);
    if (n.id !== id) wrong.push(`${id} heard as ${n.id}`);
    if (id === 'HARD' || id === 'SOFT') { // is the silence inside the word still a silence, echo and all?
      const rms = (u0, u1) => { let s = 0, c = 0; for (let i = Math.floor((u0 * total + 0.05) * SR); i < (u1 * total + 0.05) * SR; i++, c++) s += lap[i] * lap[i]; return Math.sqrt(s / c); };
      gaps.push(db(rms(0.05, 0.18)) - db(rms(0.335, 0.375)));
    }
  }
  sheets[from + register] = tracks;
  // Mirrors are compared after a five-frame (50 ms) median, about what an ear holds on to. Lone octave slips of the tracker are counted apart, as "stray".
  const smooth = id => { const g = tracks[id].map(f => f.got); return g.map((_, i) => quantile(g.slice(Math.max(0, i - 2), i + 3), 0.5)); };
  const mc = Object.keys(WORDS).filter(id => !WORDS[id].flipped).map(id => corr(smooth(id), smooth(WORDS[id].mirror)));
  const oct = small.filter(c => c > 300).length / small.length;
  const total = Object.keys(WORDS).length, m = [quantile(bare, 0.5), quantile(bare, 0.95), quantile(small, 0.5), quantile(small, 0.95)];
  console.log(`${from.padEnd(5)} ${register.padEnd(8)} |      ${f1(m[0])} ${f1(m[1])}      |        ${f1(m[2])} ${f1(m[3])}      |    ${total - wrong.length}/${total}    |        ${Math.max(...mc).toFixed(3)}       | ${f1(Math.min(...gaps))}      | ${(oct * 100).toFixed(1)}%`);
  if (oct > 0.01) fail(`${from}/${register}: ${(oct * 100).toFixed(1)}% of frames read more than 3 semitones off`);
  if (m[0] > 15) fail(`${from}/${register}: bare median pitch error ${m[0].toFixed(1)} cents`);
  if (m[1] > 80) fail(`${from}/${register}: bare p95 pitch error ${m[1].toFixed(1)} cents`);
  if (m[2] > 30) fail(`${from}/${register}: laptop median pitch error ${m[2].toFixed(1)} cents`);
  if (wrong.length) fail(`${from}/${register}: ${wrong.join('; ')}`);
  if (Math.max(...mc) > -0.9) {
    const id = Object.keys(WORDS).filter(id => !WORDS[id].flipped)[mc.indexOf(Math.max(...mc))];
    const far = i => tracks[i].filter(f => Math.abs(f.got - f.want) > 0.4).map(f => `u ${f.u.toFixed(2)} want ${f.want.toFixed(2)} got ${f.got.toFixed(2)}`).slice(0, 6).join(', ');
    fail(`${from}/${register}: ${id} and its mirror are not opposite enough (${Math.max(...mc).toFixed(2)}; ${(oct * 100).toFixed(1)}% of all frames stray) ${far(id)} | ${far(WORDS[id].mirror)}`);
  }
  if (Math.min(...gaps) < 8) fail(`${from}/${register}: the gaps inside a word fill up (${Math.min(...gaps).toFixed(1)} dB)`);
}

// ------------------------------------------------------------ 2. loudness, peaks, clicks
const S = (words, register = 'mid', open = false) => ({ words: words.split(' '), register, open });
const sing = (s, from = 'deep', at = 0, opt = {}) => ({ do: 'sing', arg: s, opt: { from, ...opt }, at });
const report = (name, ch, { quietClicks = true, loud = -14 } = {}) => {
  const l = loudness(ch), lap = loudness(ch, laptop), p = db(peak(ch)), c = clicks(ch);
  let dc = 0; for (const v of ch[0]) dc += v; dc = Math.abs(dc / ch[0].length);
  console.log(`${name.padEnd(30)} ${f1(l.lufs)} ${f1(l.max)} ${f1(lap.max)} ${f1(p)}   ${isClick(c) ? `${c.level.toFixed(0)} dB, +${c.over.toFixed(0)} at ${c.at.toFixed(2)} s` : 'none'}`);
  if (p > -2) fail(`${name}: peak ${p.toFixed(1)} dBFS`);
  if (l.max > loud) fail(`${name}: loudest moment ${l.max.toFixed(1)} LUFS`);
  if (quietClicks && isClick(c)) fail(`${name}: click at ${c.at.toFixed(2)} s`);
  if (dc > 0.002) fail(`${name}: DC ${dc.toFixed(4)}`);
  return { ...l, lap: lap.max, peak: p };
};
const head = t => console.log(`\n${t}\n${''.padEnd(30)}    LUFS  loudest  laptop    peak   clicks`);

const got = {};
if (!wavOnly && !pitchOnly) {
head('SONG (a six-word sentence of varied shapes, left open)');
for (const from of ['deep', 'you', 'tape']) for (const reg of ['low', 'mid', 'high']) {
  const s = S('SMALL KIN SOUND HARD YES COLD', reg, true), total = sentenceTimeline(s, { from }).total;
  got[from + reg] = report(`${from} ${reg}`, await render({ seconds: total + 2, events: [sing(s, from)] }));
}
got.breath = report('deep breath alone', await render({ seconds: 4, events: [sing(S('~'), 'deep')] }));
if (got.breath.lufs > got.deepmid.lufs - 2) fail('the breath is as loud as the voice');
const near = report('deep mid, right under us', await render({ seconds: 9, events: [sing(S('ME HOLD YOU'), 'deep', 0, { distance: 0 })] }));
const farr = report('deep mid, very far down', await render({ seconds: 9, events: [sing(S('ME HOLD YOU'), 'deep', 0, { distance: 1 })] }));
if (near.lufs - farr.lufs < 3) fail('distance hardly changes the level');
for (const from of ['deep', 'you', 'tape']) {
  const v = ['low', 'mid', 'high'].map(r => got[from + r]);
  const spread = k => Math.max(...v.map(x => x[k])) - Math.min(...v.map(x => x[k]));
  console.log(`  ${from}: registers spread ${spread('lufs').toFixed(1)} LU, ${spread('lap').toFixed(1)} LU on a laptop`);
  if (spread('lufs') > 3) fail(`${from}: registers differ by ${spread('lufs').toFixed(1)} LU`);
  if (spread('lap') > 5) fail(`${from}: registers differ by ${spread('lap').toFixed(1)} LU on a laptop`);
}

head('ROOM (20 s, last 12 measured)');
const after = (ch, s) => ch.map(c => c.slice(Math.floor(s * SR)));
const rooms = {
  'hum alone': { weather: null, hum: 1 }, 'calm, no hum': { weather: 'calm', hum: 0 }, 'calm and hum': { weather: 'calm', hum: 1 },
  'snow and hum': { weather: 'snow', hum: 1 }, 'wind and hum': { weather: 'wind', hum: 1 }, 'storm and hum': { weather: 'storm', hum: 1 },
  'ice, no hum': { weather: 'ice', hum: 0 }, 'ship near, calm, hum': { weather: 'calm', hum: 1, ship: 1 }, 'ship alone': { weather: null, hum: 0, ship: 1 },
};
for (const [name, arg] of Object.entries(rooms)) got[name] = report(name, after(await render({ seconds: 20, events: [{ do: 'ambience', arg }] }), 8), { quietClicks: !name.startsWith('ice') });
const hole = got['calm and hum'].lufs - got['calm, no hum'].lufs, holeLap = got['calm and hum'].lap - got['calm, no hum'].lap;
console.log(`  the hum going out drops the room by ${hole.toFixed(1)} LU (${holeLap.toFixed(1)} on a laptop)`);
if (hole < 5 || holeLap < 4) fail('the silence on night 6 would not be felt');
console.log(`  song over room: ${(got.deepmid.lufs - got['calm and hum'].lufs).toFixed(1)} LU calm, ${(got.deepmid.lufs - got['storm and hum'].lufs).toFixed(1)} LU storm`);
if (got.deepmid.lufs - got['storm and hum'].lufs < 5) fail('the storm would bury the song');
if (got.deepmid.lufs - got['calm and hum'].lufs < 10) fail('the room is too loud under the song');

head('DESK');
for (const n of ['pen', 'tear', 'turn', 'teletype', 'winch', 'switch', 'bell', 'lamp']) {
  got[n] = report(n, await render({ seconds: n === 'bell' ? 8 : 3.5, events: [{ do: 'sfx', arg: n, at: 0.5 }] }), { quietClicks: false, loud: -18 });
  if (got[n].max < -46) fail(`${n} is too quiet to notice`);
}
got.type = report('teletype, 20 keys', await render({ seconds: 3.5, events: [{ do: 'sfx', arg: 'teletype', opt: { count: 20 }, at: 0.5 }] }), { quietClicks: false, loud: -18 });

head('INTERRUPTIONS (none may click)');
const s6 = S('BIG COLD ABOVE COME', 'mid', true);
for (const from of ['deep', 'you', 'tape']) {
  const ch = await render({ seconds: 4, events: [sing(s6, from), { do: 'stop', at: 1.6 }] });
  report(`stop ${from} mid-word`, ch);
  const rest = db(peak(after(ch, 2.1)));
  if (rest > -80) fail(`stop leaves ${from} sounding at ${rest.toFixed(0)} dBFS`);
}
{ // does the click detector work? Cut the same songs dead with scissors and it must notice, every time.
  let found = 0;
  for (const [i, from] of ['deep', 'you', 'tape'].entries()) for (const reg of ['low', 'mid', 'high']) {
    const ch = await render({ seconds: 2.5, events: [sing(S('BIG COLD ABOVE COME', reg), from)] });
    for (const c of ch) c.fill(0, Math.floor(SR * (1.2 + i * 0.013)));
    if (isClick(clicks(ch))) found++;
  }
  console.log(`  (detector check: ${found} of 9 deliberate cuts noticed)`);
  if (found < 8) fail('the click detector is deaf');
}
report('a new song over an old one', await render({ seconds: 6, events: [sing(s6), { do: 'stopVoice', at: 1.6 }, sing(S('YES'), 'you', 1.6)] }));
report('hum fails, then restarts', await render({ seconds: 16, events: [{ do: 'ambience', arg: { weather: 'calm', hum: 1 } }, { do: 'ambience', arg: { hum: 0 }, at: 6 }, { do: 'ambience', arg: { hum: 1 }, at: 12 }] }));
report('volume pulled to nothing', await render({ seconds: 4, events: [sing(s6), { do: 'volume', arg: { master: 0 }, at: 1.5 }] }));
const cut = await render({ seconds: 5, events: [{ do: 'sfx', arg: 'winch', at: 0.2 }, { do: 'sfx', arg: 'bell', at: 0.3 }, { do: 'stopSfx', at: 1.2 }] });
report('desk stopped', cut, { quietClicks: false });
if (db(peak(after(cut, 2))) > -70) fail('stopSfx leaves something sounding');
report('everything at once', await render({ seconds: 14, events: [{ do: 'ambience', arg: { weather: 'storm', hum: 1, ship: 1 } }, sing(s6, 'deep', 4, { distance: 0 }), { do: 'sfx', arg: 'bell', at: 6 }, { do: 'sfx', arg: 'winch', at: 6.2 }, { do: 'sfx', arg: 'teletype', opt: { count: 20 }, at: 6.4 }] }), { quietClicks: false, loud: -12 });

// ------------------------------------------------------------ 2b. is it alive? Numbers for things people say about sounds.
const band = (x, lo, hi) => { const y = highpass(highpass(x, lo), lo), w = (2 * Math.PI * hi) / SR, c = Math.cos(w), al = Math.sin(w) / Math.SQRT2, a0 = 1 + al, k = [(1 - c) / 2 / a0, (1 - c) / a0, (1 - c) / 2 / a0, (-2 * c) / a0, (1 - al) / a0]; return biquad(biquad(y, k), k); };
const rmsOver = (x, t0, t1) => { let s = 0, c = 0; for (let i = Math.floor(t0 * SR); i < Math.min(x.length, t1 * SR); i++, c++) s += x[i] * x[i]; return Math.sqrt(s / (c || 1)); };
console.log('\nCHARACTER');
{ // On a dead level note a synthesizer's colour stands still. ABOVE has two level halves; follow the balance of its bands through the first.
  const ids = 'ABOVE', tl = sentenceTimeline(S(ids)), spans = voicedSpans(tl);
  for (const from of ['deep', 'you']) for (const reg of ['low', 'mid', 'high']) {
    const [x] = await render({ seconds: tl.total + 1, events: [sing(S(ids, reg), from, 0, { seed: 11 })], water: false, mono: true });
    const t0 = spans[0].t0 + 0.12, t1 = t0 + 0.4 * tl.total * (from === 'deep' ? 1 : 0.7), bands = [[100, 300], [300, 700], [700, 1500]].map(([a, b]) => band(x, a, b)), move = [];
    for (let t = t0; t < t1; t += 0.04) { const e = bands.map(b => db(rmsOver(b, t, t + 0.06))); move.push([e[1] - e[0], e[2] - e[1]]); }
    const range = k => quantile(move.map(m => m[k]), 0.95) - quantile(move.map(m => m[k]), 0.05), r = Math.max(range(0), range(1));
    console.log(`  ${from} ${reg.padEnd(5)} colour moves ${r.toFixed(1)} dB across one level note`);
    if (from === 'deep' && r < 3) fail(`deep/${reg}: the colour of a held note stands still (${r.toFixed(1)} dB)`);
  }
}
{ // Size: how much of the voice is pressure below any note it sings.
  for (const reg of ['mid', 'high']) {
    const [x] = await render({ seconds: 6, events: [sing(S('ME HOLD YOU', reg), 'deep')], mono: true });
    console.log(`  deep ${reg.padEnd(5)} water moved below 60 Hz: ${(db(rmsOver(band(x, 20, 60), 0, 5)) - db(rmsOver(x, 0, 5))).toFixed(1)} dB under the voice`);
  }
}
{ // The stop: how fast the hum goes, what the next three seconds are like, and whether the room comes back.
  const x = (await render({ seconds: 26, events: [{ do: 'ambience', arg: { weather: 'calm', hum: 1 } }, { do: 'ambience', arg: { hum: 0 }, at: 12 }], mono: true }))[0];
  const lufs = (a, b) => loudness([x.slice(a * SR, b * SR), x.slice(a * SR, b * SR)]).lufs, line = (f, a, b) => { let c = 0, q = 0; const n = (b - a) * SR; for (let i = 0; i < n; i++) { const w = x[Math.floor(a * SR) + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)), p = (2 * Math.PI * f * i) / SR; c += w * Math.cos(p); q += w * Math.sin(p); } return db(Math.hypot(c, q) / n); }; // one mains harmonic
  const was = lufs(8, 11.9), hole = lufs(14, 15.6), later = lufs(22, 26), gone = line(200, 11, 11.5) - line(200, 12.2, 12.7);
  console.log(`  the hum stops: ${gone.toFixed(1)} dB less of the 200 Hz line after 0.2 s; room ${was.toFixed(1)}, then ${hole.toFixed(1)}, ten seconds on ${later.toFixed(1)} LUFS`);
  if (gone < 20 || was - hole < 14) fail('the hum stopping is not a shock');
  if (later - hole < 4) fail('the room does not come back after the hum stops');
}
{ // The last page must not speak. Nothing in it may glide, and no part of it may be shaped like a word or a breath.
  const [l, r] = await render({ seconds: 90, events: [{ do: 'ambience', arg: { weather: null, hum: 0, coda: 1 } }] });
  const res = report('coda alone', after([l, r], 15)), x = l;
  let clear = 0, frames = 0, run = 0, longest = 0;
  for (const reg of ['low', 'mid', 'high']) { run = 0; for (let t = 15; t < 88; t += 0.05) { const p = trackPitch(x, t, REGISTERS[reg].hz); frames++; if (p && p.clarity > 0.8) { clear++; run++; longest = Math.max(longest, run); } else run = 0; } }
  console.log(`  coda: ${((100 * clear) / frames).toFixed(1)}% of moments have a trackable pitch, never for longer than ${(longest * 0.05).toFixed(2)} s (the shortest word lasts 0.83)`);
  if (longest * 0.05 > 0.4) fail('the coda holds a pitch long enough to be taken for a word');
  if (res.lufs > got.deepmid.lufs - 10) fail('the coda is too loud');
  const low = []; for (let t = 15; t < 86; t += 2) low.push(loudness([x.slice(t * SR, (t + 2) * SR), r.slice(t * SR, (t + 2) * SR)]).lufs);
  const tide = quantile(low, 0.9) - quantile(low, 0.1);
  console.log(`  coda: comes and goes by ${tide.toFixed(1)} LU`);
  if (tide < 6) fail('the coda is a drone');
}
}

// ------------------------------------------------------------ 3. the live wrapper, in a real (muted) AudioContext
if (!quick) {
  console.log('\nLIVE WRAPPER');
  const r = await page.evaluate(async () => {
    const { createSynth } = await import('/src/ui/synth.js');
    const s = createSynth(), out = {}, t0 = () => performance.now();
    const run = async (sentence, o) => { const us = []; const a = t0(); const done = await s.sing(sentence, { ...o, onProgress: u => us.push(u) }); return { done, ms: t0() - a, n: us.length, last: us[us.length - 1], rises: us.every((u, i) => !i || u >= us[i - 1]) }; };
    s.ambience({ weather: 'calm', hum: 1 });
    s.sfx('pen');
    out.silent = await run({ words: ['YES'], register: 'mid', open: false });
    const u0 = t0(); const un = s.unlock(); out.unlockBlocksMs = Math.round(t0() - u0); out.unlock = await un;
    out.sung = await run({ words: ['YES'], register: 'mid', open: false });
    const p = run({ words: ['ME', 'KIN'], register: 'low', open: true }); setTimeout(() => s.stop(), 300); out.stopped = await p;
    const a = run({ words: ['ME', 'KIN'], register: 'low', open: true }); await new Promise(r => setTimeout(r, 200)); const b = run({ words: ['NO'], register: 'high', open: false }, { from: 'you' });
    out.replaced = [await a, await b];
    out.empty = await run({ words: [], register: 'mid', open: false });
    for (const mood of [{ coda: 1 }, { hum: 0 }, { hum: 0.6 }, { hum: 0 }, { coda: 0, weather: 'storm' }]) { s.ambience(mood); await new Promise(r => setTimeout(r, 250)); }
    out.sfx = ['pen', 'tear', 'paper turn', 'nonsense'].map(n => !!s.sfx(n));
    s.stop({ all: true }); s.destroy(); out.afterDestroy = await run({ words: ['YES'], register: 'mid', open: false });
    return out;
  });
  const want = sentenceTimeline(S('YES')).total * 1000, late = x => Math.abs(x.ms - want) > 300;
  for (const [k, v] of Object.entries(r)) console.log('  ' + k.padEnd(13), JSON.stringify(v));
  if (!r.unlock) fail('did not unlock');
  if (!r.silent.done || late(r.silent) || !r.sung.done || late(r.sung) || !r.sung.rises || r.sung.last !== 1) fail('sing() timing');
  if (r.stopped.done || r.stopped.ms > 450 || r.replaced[0].done || !r.replaced[1].done || !r.empty.done || !r.afterDestroy.done) fail('sing() does not settle as promised');
}

// ------------------------------------------------------------ 4. pictures, and files for someone with ears
if (!quick) {
  await mkdir(path.join(root, 'shots'), { recursive: true });
  await page.evaluate(() => {
    window.board = (w, h) => { document.body.innerHTML = ''; const c = document.createElement('canvas'); c.width = w; c.height = h; c.style.display = 'block'; document.body.append(c); const g = c.getContext('2d'); g.fillStyle = '#f3ecd8'; g.fillRect(0, 0, w, h); g.font = '13px Consolas'; return window.g = g; };
    const fft = (re, im) => {
      const n = re.length;
      for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
      for (let len = 2; len <= n; len <<= 1) { const a = (-2 * Math.PI) / len; for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k), p = i + k, q = p + len / 2, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; } }
    };
    window.spectro = (b64, sr, x0, y0, w, h, title, line) => {
      const raw = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), x = new Float32Array(raw.buffer), N = 4096, img = g.createImageData(w, h), F0 = 40, F1 = 6000;
      for (let px = 0; px < w; px++) {
        const c = Math.floor((px / w) * x.length) - N / 2, re = new Float32Array(N), im = new Float32Array(N);
        for (let i = 0; i < N; i++) re[i] = (x[c + i] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
        fft(re, im);
        for (let py = 0; py < h; py++) {
          const b = (F0 * (F1 / F0) ** (1 - py / h) * N) / sr, i = Math.floor(b), f = b - i, m = k => Math.hypot(re[k], im[k]);
          const d = 20 * Math.log10((m(i) * (1 - f) + m(i + 1) * f) / (N / 4) + 1e-9), v = Math.max(0, Math.min(1, (d + 95) / 70)), o = (py * w + px) * 4;
          img.data[o] = 243 - v * 225; img.data[o + 1] = 236 - v * 205; img.data[o + 2] = 216 - v * 150; img.data[o + 3] = 255;
        }
      }
      g.putImageData(img, x0, y0);
      g.strokeStyle = '#c9b9a0'; g.strokeRect(x0 + 0.5, y0 + 0.5, w, h);
      g.fillStyle = '#7a2b20';
      for (const f of [100, 300, 1000, 3000]) g.fillText(String(f), x0 + 3, y0 + h * (1 - Math.log(f / F0) / Math.log(F1 / F0)) + 4);
      g.fillStyle = '#1b2438'; g.fillText(title, x0 + 40, y0 - 6);
      if (line) { g.fillStyle = '#d0402a'; for (const [u, f] of line) g.fillRect(x0 + u * w, y0 + h * (1 - Math.log(f / F0) / Math.log(F1 / F0)), 1.5, 1.5); }
    };
  });
  const b64 = c => Buffer.from(c.buffer, c.byteOffset, c.byteLength).toString('base64');
  const picture = async (file, panels, w = 1380, h = 200) => {
    await page.setViewportSize({ width: w + 20, height: panels.length * (h + 26) + 10 });
    await page.evaluate(([w, h]) => { board(w, h); }, [w + 20, panels.length * (h + 26) + 10]);
    for (const [i, p] of panels.entries()) {
      const ch = await render({ seconds: p.seconds, events: p.events, mono: true });
      await page.evaluate(a => spectro(...a), [b64(ch[0]), SR, 10, 22 + i * (h + 26), w, h, p.title, p.line || null]);
    }
    await page.screenshot({ path: path.join(root, 'shots', file) });
    console.log('  shots/' + file);
  };
  const songPanel = (title, s, from, seconds) => {
    const tl = sentenceTimeline(s, { from }), hz = REGISTERS[s.register].hz, line = [];
    for (const sp of voicedSpans(tl)) for (let t = sp.t0; t < sp.t1; t += 0.03) line.push([(t + 0.05) / seconds, hz * 2 ** ((pitchAt(sp.word, sp.u0 + ((t - sp.t0) / (sp.t1 - sp.t0)) * (sp.u1 - sp.u0) || 1e-9) * SPAN_SEMITONES) / 12)]);
    return { title, seconds, events: [sing(s, from)], line };
  };
  console.log('\nPICTURES (red dots are pitchAt; the scale is 40 Hz to 6 kHz)');
  const q = r => S('SMALL KIN SOUND HARD', r, true);
  await picture('synth-voices.png', [songPanel('deep, low', q('low'), 'deep', 13), songPanel('deep, middle', q('mid'), 'deep', 13), songPanel('deep, high', q('high'), 'deep', 13), songPanel('you, middle', q('mid'), 'you', 13), songPanel('tape, middle', q('mid'), 'tape', 13)]);
  await picture('synth-mirrors.png', ['COME GO', 'KIN STRANGER', 'WARM COLD', 'BIG SMALL', 'SOUND SILENT'].map(p => songPanel('mirror pair, middle: ' + p, S(p), 'deep', 6)));
  await picture('synth-room.png', [
    { title: 'calm; the generator fails at 8 s and is restarted at 18 s', seconds: 28, events: [{ do: 'ambience', arg: { weather: 'calm', hum: 1 } }, { do: 'ambience', arg: { hum: 0 }, at: 8 }, { do: 'ambience', arg: { hum: 1 }, at: 18 }] },
    { title: 'storm', seconds: 28, events: [{ do: 'ambience', arg: { weather: 'storm', hum: 1 } }] },
    { title: 'ice, generator off', seconds: 28, events: [{ do: 'ambience', arg: { weather: 'ice', hum: 0 } }] },
    { title: 'freighter passing', seconds: 28, events: [{ do: 'ambience', arg: { weather: 'calm', hum: 1 } }, { do: 'ambience', arg: { ship: 1 }, at: 6 }, { do: 'ambience', arg: { ship: null }, at: 17 }] },
    { title: 'desk: pen, tear, turn, teletype, winch, switch, lamp, bell', seconds: 18, events: [['pen', 0.5], ['tear', 1.5], ['turn', 3], ['teletype', 4.2, { count: 12 }], ['winch', 6.2], ['switch', 9.4], ['lamp', 10.3], ['bell', 12]].map(([arg, at, opt]) => ({ do: 'sfx', arg, at, opt })) },
  ]);
  // Every word as tracked from the laptop mix, over the shape on the paper.
  const cols = 8, cw = 172, chh = 116, rows = 3;
  for (const [key, label] of [['deeplow', 'deep-low'], ['youmid', 'you-mid']]) {
    await page.setViewportSize({ width: cols * cw + 10, height: rows * chh + 10 });
    const cells = Object.keys(WORDS).map(id => ({ id, f: sheets[key][id].map(f => [f.u, f.want, f.got]) }));
    await page.evaluate(({ cells, cols, cw, chh, rows }) => {
      board(cols * cw + 10, rows * chh + 10);
      cells.forEach(({ id, f }, i) => {
        const x = 8 + (i % cols) * cw, y = 8 + Math.floor(i / cols) * chh;
        g.strokeStyle = '#d8c7ab'; g.strokeRect(x, y, cw - 10, chh - 10); g.fillStyle = '#1b2438'; g.fillText(id, x + 4, y + 13);
        const at = v => y + (chh - 10) * (0.56 - v * 0.36);
        for (const [u, w, v] of f) { g.fillStyle = '#d9a79a'; g.fillRect(x + 6 + u * (cw - 24), at(w) - 2.5, 3, 5); g.fillStyle = '#1b2438'; g.fillRect(x + 6 + u * (cw - 24), at(v) - 0.8, 1.8, 1.8); }
      });
    }, { cells, cols, cw, chh, rows });
    await page.screenshot({ path: path.join(root, 'shots', `synth-tracked-${label}.png`) });
    console.log(`  shots/synth-tracked-${label}.png  (pink: pitchAt; ink: tracked, laptop mix)`);
  }
}

if (args.has('--wav') || wavOnly) {
  const dir = path.join(root, 'shots', 'audio');
  await mkdir(dir, { recursive: true });
  const wav = async (name, seconds, events) => {
    const SR = 32000, ch = await render({ seconds, events, sampleRate: SR }), n = ch[0].length, b = Buffer.alloc(44 + n * 4);
    b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
    b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
    for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) b.writeInt16LE(Math.round(clamp1(ch[c][i]) * 32767), 44 + i * 4 + c * 2);
    await writeFile(path.join(dir, name + '.wav'), b);
    console.log('  shots/audio/' + name + '.wav');
  };
  console.log('\nWAV');
  const calm = { do: 'ambience', arg: { weather: 'calm', hum: 1 } }, room = (arg, at = 0) => ({ do: 'ambience', arg, at });
  await wav('01-deep-question-high', 17, [sing(S('SMALL KIN SOUND', 'high', true))]);
  await wav('02-deep-low', 15, [sing(S('ME HOLD YOU', 'low'))]);
  await wav('03-deep-middle-far', 15, [sing(S('YOU KIN', 'mid'), 'deep', 0, { distance: 0.9 })]);
  await wav('04-mirrors', 18, [sing(S('COME GO WARM COLD', 'mid'))]);
  await wav('05-you-answer', 12, [sing(S('SMALL KIN SOUND', 'mid', true), 'you')]);
  await wav('06-tape', 10, [sing(S('ME HOLD SMALL KIN', 'mid'), 'tape')]);
  await wav('07-call-and-answer-calm', 26, [calm, sing(S('YOU COME', 'mid', true), 'deep', 3), sing(S('YES'), 'you', 13), sing(S('WARM'), 'deep', 16)]);
  await wav('08-storm', 20, [room({ weather: 'storm', hum: 1 }), sing(S('ME HOLD', 'mid'), 'deep', 8)]);
  await wav('09-hum-fails', 26, [calm, room({ hum: 0 }, 8), sing(S('SMALL KIN SILENT', 'mid', true), 'deep', 14)]);
  await wav('10-freighter', 24, [calm, room({ ship: 1 }, 5), room({ ship: null }, 15)]);
  await wav('11-desk', 20, [['pen', 0.5], ['tear', 1.5], ['turn', 3], ['teletype', 4.2, { count: 12 }], ['winch', 6.2], ['switch', 9.4], ['lamp', 10.3], ['bell', 12]].map(([arg, at, opt]) => ({ do: 'sfx', arg, at, opt })));
  await wav('12-same-words-three-times', 26, [sing(S('ME HOLD', 'low'), 'deep', 0.2), sing(S('ME HOLD', 'mid'), 'deep', 8.4), sing(S('ME HOLD', 'high'), 'deep', 16.6)]);
  await wav('13-breath-alone', 6, [sing(S('~'), 'deep', 0.3)]);
  await wav('14-room-at-night', 24, [room({ weather: 'snow', hum: 0.9 })]);
  await wav('15-room-without-the-hum', 24, [room({ weather: 'snow', hum: 0 })]);
  if ((await readFile(path.join(root, 'src/ui/synth.js'), 'utf8')).includes('coda')) await wav('16-coda', 45, [room({ weather: 'calm', hum: 0, coda: 1 })]);
}

await browser.close();
console.log(problems.length ? `\n${problems.length} OUT OF BOUNDS\n- ${problems.join('\n- ')}` : '\nAll measurements within bounds.');
process.exitCode = problems.length ? 1 : 0;
