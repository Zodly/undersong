// The strip recorder: chart paper, a pen on an arm, and every shape drawn anywhere in the game.
// What is drawn is pitchAt() and nothing else, so the paper is exactly the pitch that is heard.
import { WORDS, BREATH, pitchAt } from '../core/lexicon.js';
import { describe } from '../core/describe.js';

export const INK = { deep: '#17243f', you: '#a33d16', tape: '#5b564e', carbon: '#6d7384' };
export const PENCIL = '#46454a';
const PAPER = '#f2e9d3', PLY = '#e4d9bd', GRID = '198,70,54';
const HAND = "'Kalam', 'Segoe Print', cursive", TYPE = "'Courier Prime', 'Courier New', monospace";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hash = n => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const smoothNoise = x => { const i = Math.floor(x), f = x - i, k = f * f * (3 - 2 * f); return hash(i) * (1 - k) + hash(i + 1) * k; };
const wordOf = id => (id === '~' ? BREATH : WORDS[id]);

// ---------------------------------------------------------------- words for the eye that cannot see them

/** The contour in words, shared with the text harness. Never what it means, never an id. */
export const describeShape = describe;
const BAND_NAME = { low: 'low', mid: 'middle', high: 'high' };
export function describeSentence(s, glosses = {}) {
  const words = s.words.map(id => describeShape(id) + (glosses[id] ? ` (you wrote: ${glosses[id]})` : ''));
  if (s.open) words.push(describe('~'));
  return `In the ${BAND_NAME[s.register]} band: ${words.join('; ')}.`;
}

// ---------------------------------------------------------------- time

export const WORD_GAP = 0.3;   // the same proportions as the synth's timeline, so its u lands exactly here
/** Where each word sits in a sentence, in paper seconds. */
export function timeline(sentence) {
  const parts = []; let t = 0;
  const ids = sentence.open ? [...sentence.words, '~'] : sentence.words;
  ids.forEach((id, i) => { if (i) t += WORD_GAP; const dur = wordOf(id).dur; parts.push({ id, start: t, dur }); t += dur; });
  return { total: t || 0.001, parts };
}

// ---------------------------------------------------------------- ink

const pathCache = new Map();
// One word as a filled outline at the origin: broad where the pen dwells, thin where it runs.
function inkPath(id, w, h, weight, reveal) {
  const whole = reveal >= 1, key = `${id}|${w.toFixed(1)}|${h.toFixed(1)}|${weight.toFixed(2)}`;
  if (whole && pathCache.has(key)) return pathCache.get(key);
  const word = wordOf(id), path = new Path2D(), seed = id.charCodeAt(0) * 7 + id.length * 31;
  const n = Math.max(24, Math.ceil(w * 2.2)), runs = []; let run = null;
  for (let i = 0; i <= n; i++) {
    const t = i / n; if (t > reveal) break;
    const v = pitchAt(word, t);
    if (v === null) { run = null; continue; }
    if (!run) runs.push(run = []);
    run.push({ x: t * w, y: h / 2 - v * h / 2 });
  }
  for (const r of runs) {
    if (r.length < 2) { if (r[0]) path.arc(r[0].x, r[0].y, weight * .55, 0, 7); continue; }
    let len = 0; const L = [], Rr = [];
    const total = r.reduce((s, p, i) => i ? s + Math.hypot(p.x - r[i - 1].x, p.y - r[i - 1].y) : 0, 0);
    for (let i = 0; i < r.length; i++) {
      const a = r[Math.max(0, i - 1)], b = r[Math.min(r.length - 1, i + 1)], p = r[i];
      if (i) len += Math.hypot(p.x - r[i - 1].x, p.y - r[i - 1].y);
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, flat = Math.abs(dx / d);
      let hw = weight * .5 * (.5 + .95 * Math.pow(flat, .9));
      hw *= .9 + .22 * smoothNoise(len / 9 + seed);                       // paper drinks unevenly
      hw *= 1 + .2 * Math.exp(-len / (weight * 1.6));                    // the pen lands
      if (whole || run !== r) hw *= clamp((total - len) / (weight * 1.4) + .42, 0, 1);   // and leaves
      const nx = -dy / d, ny = dx / d;
      L.push([p.x + nx * hw, p.y + ny * hw]); Rr.push([p.x - nx * hw, p.y - ny * hw]);
      if (i > 1 && i < r.length - 1) {                                    // ink gathers where it turns
        const ux = p.x - a.x, uy = p.y - a.y, vx = b.x - p.x, vy = b.y - p.y;
        const cos = (ux * vx + uy * vy) / ((Math.hypot(ux, uy) * Math.hypot(vx, vy)) || 1);
        if (cos < .8) { const c = weight * .56; path.moveTo(p.x + c, p.y); path.arc(p.x, p.y, c, 0, 7, true); }
      }
    }
    path.moveTo(...L[0]); for (const q of L) path.lineTo(...q);
    for (let i = Rr.length - 1; i >= 0; i--) path.lineTo(...Rr[i]);
    path.closePath();
    const s = r[0], sw = Math.hypot(L[0][0] - s.x, L[0][1] - s.y) * 1.04; path.moveTo(s.x + sw, s.y); path.arc(s.x, s.y, sw, 0, 7, true);
  }
  if (whole) { if (pathCache.size > 700) pathCache.clear(); pathCache.set(key, path); }
  return path;
}

function drawBreath(ctx, x, y, w, h, ink, weight, reveal) {
  weight = Math.max(weight, 2.9);
  const cy = y + h / 2, step = Math.max(5, weight * 2.1), n = Math.floor(w / step);
  ctx.save(); ctx.fillStyle = ink;
  for (let i = 0; i < n; i++) {
    const t = i / n; if (t > reveal) break;
    const j = hash(i * 3.3 + 5), fade = 1 - .35 * t;
    ctx.globalAlpha = (.55 + .4 * j) * fade;
    ctx.beginPath();
    ctx.ellipse(x + (i + .5) * step, cy + (hash(i + 40) - .5) * weight * .4, weight * (.3 + .28 * j), weight * (.24 + .12 * j), 0, 0, 7);
    ctx.fill();
    if (j > .45) {                                                        // dry nib skipping on the tooth of the paper
      ctx.globalAlpha *= .4; ctx.fillRect(x + (i + .7) * step, cy + (j - .7) * weight, step * .35, .8);
    }
  }
  ctx.restore();
}

/** Draws one shape (or '~', the breath) in the box x, y, w, h. The box height is the full register band. */
export function drawWord(ctx, wordId, x, y, w, h, { ink = INK.deep, reveal = 1, weight } = {}) {
  if (reveal <= 0) return;
  const wt = weight || clamp(h * .056, 2.2, 7);
  if (wordId === '~') return drawBreath(ctx, x, y, w, h, ink, wt, reveal);
  const p = inkPath(wordId, w, h, wt, Math.min(1, reveal));
  ctx.save(); ctx.translate(x, y); ctx.lineJoin = 'round';
  ctx.fillStyle = ctx.strokeStyle = ink;
  ctx.globalAlpha *= .15; ctx.lineWidth = wt * .75; ctx.stroke(p);        // feathering
  ctx.globalAlpha /= .15; ctx.fill(p);
  ctx.restore();
}

/** Pencil under a shape, wrapped to two lines and shrunk before it is cut. */
export function drawGloss(ctx, text, cx, y, maxW, size, lines = 2, halo = false, least = 13) {
  if (!text) return;
  ctx.save(); ctx.fillStyle = PENCIL; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  let out = [text], s = size;
  const wrap = () => {
    ctx.font = `${s}px ${HAND}`;
    const o = ['']; for (const w of text.split(/\s+/)) { const n = o.length - 1, tryIt = o[n] ? o[n] + ' ' + w : w; if (o[n] && ctx.measureText(tryIt).width > maxW) o.push(w); else o[n] = tryIt; }
    return o;
  };
  const fits = o => o.length <= lines && o.every(l => ctx.measureText(l).width <= maxW);
  for (; s >= Math.min(size, least); s -= 1) { out = wrap(); if (fits(out)) break; }
  if (!fits(out) && lines > 1) {                                          // one long word is broken rather than cut
    ctx.font = `${least}px ${HAND}`; const o = ['']; for (const c of text) { const n = o.length - 1; if (ctx.measureText(o[n] + c + '-').width > maxW) { if (/\w$/.test(o[n]) && /\w/.test(c)) o[n] += '-'; o.push(c.trim()); } else o[n] += c; }
    if (o.length <= lines) { out = o; s = least; }
  }
  if (!fits(out)) {
    s = Math.max(s, least); out = wrap(); const cut = out.length > lines; out = out.slice(0, lines);
    out = out.map((l, i) => { let q = l, more = cut && i === lines - 1; while (q.length > 1 && ctx.measureText(q + (more ? '…' : '')).width > maxW) { q = q.slice(0, -1); more = true; } return more ? q.trimEnd() + '…' : q; });
  }
  if (halo) { ctx.strokeStyle = PAPER; ctx.lineWidth = 5; ctx.lineJoin = 'round'; out.forEach((l, i) => ctx.strokeText(l, cx, y + i * s * 1.02)); }   // the print gives way to the pencil
  out.forEach((l, i) => ctx.fillText(l, cx, y + i * s * 1.02));
  ctx.restore();
}

/** A whole sentence in its band, scaled to fit. Used by the notebook, the title and the endings. Returns the word boxes. */
export function drawSentence(ctx, sentence, x, y, w, h, { ink = INK.deep, glosses = null, bands = true, reveal = 1, pps = 0, glossSize = 16, foot = 24, labels = true } = {}) {
  const tl = timeline(sentence), scale = pps ? Math.min(pps, w / tl.total) : w / tl.total, bh = (h - foot) / 3;
  if (bands) paintBands(ctx, x - 1, y, w + 2, bh, 0, labels);
  const by = y + bh * { high: 0, mid: 1, low: 2 }[sentence.register], now = reveal * tl.total, boxes = [];
  for (const p of tl.parts) {
    const px = x + p.start * scale, pw = p.dur * scale;
    drawWord(ctx, p.id, px, by, pw, bh, { ink, reveal: clamp((now - p.start) / p.dur, 0, 1) });
    if (glosses && glosses[p.id] && now >= p.start + p.dur - .001) drawGloss(ctx, glosses[p.id], px + pw / 2, by + bh + 2, pw + WORD_GAP * scale * .8, glossSize, 1);
    boxes.push({ id: p.id, x: px, y: by, w: pw, h: bh });
  }
  return boxes;
}
function paintBands(ctx, x, y, w, bh, step, labels) {
  ctx.save();
  ctx.fillStyle = `rgba(${GRID},.06)`; ctx.fillRect(x, y + bh, w, bh);
  ctx.strokeStyle = `rgba(${GRID},.55)`; ctx.lineWidth = 1; ctx.beginPath();
  for (let i = 0; i <= 3; i++) { const yy = Math.round(y + i * bh) + .5; ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); }
  ctx.stroke(); ctx.strokeStyle = `rgba(${GRID},.17)`; ctx.beginPath();
  for (let i = 0; i < 3; i++) { const yy = Math.round(y + (i + .5) * bh) + .5; ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); }
  for (let gx = x + 12; gx < x + w; gx += 12) { ctx.moveTo(Math.round(gx) + .5, y); ctx.lineTo(Math.round(gx) + .5, y + bh * 3); }
  ctx.stroke(); ctx.restore();
}

// ---------------------------------------------------------------- the recorder

export function createStrip(canvas, opts = {}) {
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1, pps = 120, penX = 0, ml = 0, mt = 0, mb = 0, bh = 0, tile = null, tileW = 0, scale = null, call = false, aim = null;
  let songs = [], glosses = {}, torn = null, live = null, dirty = true, reduced = !!opts.reducedMotion, hum = 0, clockT = 0;
  let feed = 0, shown = 0, back = 0, backTo = 0, hover = null, drag = null, cbTear = opts.onTear, cbPick = opts.onPick;
  const pens = { deep: { y: 0, lift: 1 }, you: { y: 0, lift: 1 } };

  const host = canvas.parentElement || document.body;
  const keys = document.createElement('div');
  keys.className = 'strip-keys'; keys.setAttribute('role', 'group');
  keys.setAttribute('aria-label', 'Recorder paper. Left and right arrows move between shapes, Enter takes one to the notebook.');
  canvas.after(keys); canvas.setAttribute('aria-hidden', 'true');

  // -- geometry
  const bandTop = r => mt + bh * { high: 0, mid: 1, low: 2 }[r];
  const X = t => penX + (t - shown + back) * pps;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    dpr = Math.min(2, window.devicePixelRatio || 1); W = w; H = h;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ml = Math.round(clamp(W * .1, 70, 124)); canvas.parentElement.style.setProperty('--scale-w', ml + 'px');   // the fixed scale; the paper runs out from under it
    penX = Math.round(W - clamp(W * .15, 60, 270));
    pps = Math.round(clamp((penX - ml) / 6.5, 66, 230));
    mt = Math.round(clamp(H * .11, 28, 46)); mb = Math.round(clamp(H * .13, 34, 62)); bh = (H - mt - mb) / 3; canvas.parentElement.style.setProperty('--scale-t', mt + 'px');
    makeTile(); makeScale(); placeKeys(); dirty = true;
    for (const k in pens) pens[k].y = parkY(k);
  }
  const parkY = k => (k === 'deep' ? mt * .5 : H - mb * .38);

  function makeTile() {
    tileW = pps * 5; tile = document.createElement('canvas'); tile.width = tileW * dpr; tile.height = H * dpr;
    const c = tile.getContext('2d'); c.scale(dpr, dpr);
    c.fillStyle = PAPER; c.fillRect(0, 0, tileW, H);
    for (let i = 0; i < tileW * H / 160; i++) {                            // tooth and fibres
      const x = hash(i) * tileW, y = hash(i + .5) * H, d = hash(i * 1.7);
      c.fillStyle = d > .5 ? 'rgba(120,96,52,.075)' : 'rgba(255,255,255,.2)';
      c.fillRect(x, y, d > .93 ? 5 : 1.4, d > .93 ? .6 : 1.2);
    }
    c.fillStyle = `rgba(${GRID},.06)`; c.fillRect(0, mt + bh, tileW, bh);
    const line = (x1, y1, x2, y2, a, w = 1) => { c.strokeStyle = `rgba(${GRID},${a})`; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };
    for (let i = 0; i < 50; i++) { const x = Math.round(i * pps / 10) + .5; line(x, mt, x, H - mb, i % 5 ? .15 : .36); }
    for (let b = 0; b < 3; b++) for (let k = 1; k < 7; k++) { const y = Math.round(mt + bh * (b + k / 7)) + .5; line(0, y, tileW, y, .15); }
    for (let b = 0; b <= 3; b++) { const y = Math.round(mt + bh * b) + .5; line(0, y, tileW, y, .72, 1.4); if (b && b < 3) line(0, y + 3, tileW, y + 3, .35); }
    for (let i = 0; i < 10; i++) for (const y of [7, H - 7]) {              // sprocket holes
      const x = (i + .25) * pps / 2;
      c.fillStyle = '#1b2422'; c.beginPath(); c.roundRect(x, y - 2.6, 7, 5.2, 2); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x + 1, y + 3.4); c.lineTo(x + 6, y + 3.4); c.stroke();
    }
  }

  // The scale is a plate bolted to the frame. It does not move, and nothing is ever printed on the paper itself.
  function makeScale() {
    scale = document.createElement('canvas'); scale.width = ml * dpr; scale.height = H * dpr; const c = scale.getContext('2d'); c.scale(dpr, dpr);
    let g = c.createLinearGradient(0, 0, ml, 0); g.addColorStop(0, '#33493f'); g.addColorStop(.12, '#42594f'); g.addColorStop(.9, '#3b5249'); g.addColorStop(1, '#22322c'); c.fillStyle = g; c.fillRect(0, 0, ml, H);
    c.fillStyle = 'rgba(255,226,160,.07)'; c.fillRect(0, mt + bh, ml, bh);
    const small = ml < 76, fs = small ? 12 : clamp(Math.round(bh * .24), 15, 19), ns = small ? 12 : clamp(Math.round(bh * .19), 13, 16), nums = ['622', '277', '123', '55'];
    c.textBaseline = 'middle';
    for (let b = 0; b <= 3; b++) {
      const y = Math.round(mt + bh * b); c.fillStyle = 'rgba(243,235,213,.95)'; c.fillRect(ml - 13, y, 13, 1.6);
      c.font = `${ns}px ${TYPE}`; c.textAlign = 'right'; c.fillStyle = 'rgba(243,235,213,.8)'; c.fillText(nums[b] + (b === 3 && !small ? ' Hz' : ''), ml - 17, y + (b ? 1 : ns * .55));
      if (b < 3) for (let k = 1; k < 7; k++) { c.fillStyle = 'rgba(243,235,213,.42)'; c.fillRect(ml - 6, Math.round(y + bh * k / 7), 6, 1); }
    }
    c.textAlign = 'left'; c.font = `700 ${fs}px ${TYPE}`; ['HIGH', 'MIDDLE', 'LOW'].forEach((n, b) => { c.fillStyle = '#f6eeda'; c.fillText(n, small ? 5 : 11, mt + bh * (b + .5) + 1); });
  }
  function paintScale() {
    const g = ctx.createLinearGradient(ml, 0, ml + 16, 0); g.addColorStop(0, 'rgba(16,20,18,.62)'); g.addColorStop(.35, 'rgba(16,20,18,.2)'); g.addColorStop(1, 'rgba(16,20,18,0)'); ctx.fillStyle = g; ctx.fillRect(ml, 0, 16, H);
    ctx.drawImage(scale, 0, 0, ml, H);
    if (aim) { const y = bandTop(aim) + bh / 2, s = clamp(bh * .12, 6, 10); ctx.fillStyle = '#ef8a4a'; ctx.beginPath(); ctx.moveTo(ml - 1, y); ctx.lineTo(ml - 1 - s * 1.5, y - s); ctx.lineTo(ml - 1 - s * 1.5, y + s); ctx.fill(); }   // where the keyer is set to sing
  }

  // -- songs on the paper
  function put(sentence, { from = 'deep', clock, night, timeline: tl, at }) {
    const last = songs[songs.length - 1], t = tl || timeline(sentence);
    const newNight = night != null && last && last.night != null && last.night !== night;
    const s = { sentence, from, clock, night, tl: t, t0: at + (newNight ? .5 : 0), u: 0, done: false, torn: new Set(), newNight };
    songs.push(s); if (songs.length > 30) songs.shift();
    return s;
  }
  const endOf = s => s.t0 + s.tl.total;
  const isTorn = id => (torn ? torn.has(id) : songs.some(s => [...s.torn].some(i => s.tl.parts[i].id === id)));

  function draw(sentence, o = {}) {
    if (live) finish(live);
    const last = songs[songs.length - 1], s = put(sentence, { clock: opts.clock && opts.clock(), ...o, at: Math.max(feed, last ? endOf(last) + .8 : 0) });
    live = s; feed = Math.max(feed, s.t0); backTo = 0; hover = null; dirty = true;
    return {
      progress(u) { if (s.done) return; s.u = clamp(u, s.u, 1); if (live === s) feed = s.t0 + s.u * s.tl.total; dirty = true; },
      done() { finish(s); },
      describe: () => describeSentence(sentence, glosses),
    };
  }
  function finish(s) {
    if (s.done) return; s.done = true; s.u = 1;
    if (live === s) { live = null; feed = endOf(s) + .35; }
    buildKeys(); dirty = true;
  }
  function history(list) {
    songs = []; live = null; feed = 0;
    for (const e of (list || []).slice(-30)) { const s = put(e.sentence, { ...e, at: songs.length ? endOf(songs[songs.length - 1]) + .75 : 1 }); s.done = true; s.u = 1; }
    feed = shown = songs.length ? endOf(songs[songs.length - 1]) + .35 : 0; back = backTo = 0;
    buildKeys(); dirty = true;
  }

  // -- the keyboard's way in: one roving button per shape, laid over the ink
  let roving = null, btns = [];
  function buildKeys() {
    const had = keys.contains(document.activeElement);
    keys.textContent = ''; btns = [];
    for (const s of songs) if (s.done) s.tl.parts.forEach((p, i) => {
      if (p.id === '~') return;
      const b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1; b.className = 'strip-key';
      const it = { s, i, p, b }; btns.push(it);
      b.addEventListener('focus', () => { roving = it; reveal(it); });
      b.addEventListener('click', () => take(it.s, it.i));
      b.addEventListener('keydown', e => {
        const k = btns.indexOf(it), to = { ArrowLeft: k - 1, ArrowRight: k + 1, Home: 0, End: btns.length - 1 }[e.key];
        if (to === undefined) return; e.preventDefault(); e.stopPropagation(); btns[clamp(to, 0, btns.length - 1)].b.focus({ preventScroll: true });
      });
      keys.append(b);
    });
    labelKeys(); placeKeys();
    if (!btns.includes(roving)) { const s = songs.filter(q => q.done).pop(); roving = btns.find(b => b.s === s) || btns[0]; }
    if (roving) { roving.b.tabIndex = 0; if (had) roving.b.focus({ preventScroll: true }); }
  }
  function labelKeys() {
    for (const { s, i, p, b } of btns) {
      const who = { deep: 'from below', you: 'yours', tape: 'from the tape' }[s.from] || '', n = s.sentence.words.length;
      const tail = isTorn(p.id) ? 'In the notebook.' : 'Tear off.';
      b.setAttribute('aria-label', `${s.clock ? s.clock + ', ' : ''}${who}, ${BAND_NAME[s.sentence.register]} band, shape ${i + 1} of ${n}${s.sentence.open && i === n - 1 ? ', left open after' : ''}: ${describeShape(p.id)}.${glosses[p.id] ? ` You wrote: ${glosses[p.id]}.` : ''} ${tail}`);
    }
  }
  function placeKeys() {
    for (const { s, p, b } of btns) {
      const x = X(s.t0 + p.start); if (x < -pps * 2 || x > W + pps) { b.style.visibility = roving && roving.b === b ? 'visible' : ''; }
      b.style.cssText = `left:${x - 4}px;top:${bandTop(s.sentence.register) - 1}px;width:${p.dur * pps + 8}px;height:${bh + 2}px`;
    }
  }
  function reveal(it) {
    const t = it.s.t0 + it.p.start, x = penX + (t - feed + backTo) * pps;
    btns.forEach(b => { b.b.tabIndex = b === it ? 0 : -1; });
    if (x < ml + 12) backTo = feed - t - (penX - ml - 24) / pps; else if (x + it.p.dur * pps > W - 20) backTo = Math.max(0, backTo - (x + it.p.dur * pps - penX) / pps);
    backTo = Math.max(0, backTo); dirty = true;
  }

  // -- taking a shape
  const boxOf = (s, i) => { const p = s.tl.parts[i]; return { x: X(s.t0 + p.start) - 4, y: bandTop(s.sentence.register), w: p.dur * pps + 8, h: bh }; };
  const client = b => { const r = canvas.getBoundingClientRect(); return { left: r.left + b.x, top: r.top + b.y, width: b.w, height: b.h }; };
  function take(s, i, rect) {
    const id = s.tl.parts[i].id;
    if (isTorn(id)) { if (cbPick) cbPick(id); return; }
    const r = rect || client(boxOf(s, i));
    s.torn.add(i); if (torn) torn.add(id); hover = null; dirty = true;
    if (cbTear) cbTear(id, { rect: r, ink: INK[s.from] || INK.deep });
    labelKeys();
  }
  function hit(e) {
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; if (x < ml) return null;
    for (const s of songs) if (s.done) for (let i = 0; i < s.tl.parts.length; i++) {
      if (s.tl.parts[i].id === '~') continue; const b = boxOf(s, i);
      if (x >= b.x && x <= b.x + b.w && y >= b.y - 4 && y <= b.y + b.h + (glosses[s.tl.parts[i].id] ? 20 : 4)) return { s, i };
    }
    return null;
  }
  const maxBack = () => Math.max(0, feed - (songs[0] ? songs[0].t0 - .4 : 0) - (penX - ml - 20) / pps);
  function move(e) {
    if (drag && e.pointerId !== drag.id) return;
    if (!drag) { const h = hit(e); if ((h && h.s) !== (hover && hover.s) || (h && h.i) !== (hover && hover.i)) { hover = h; dirty = true; canvas.style.cursor = h ? 'pointer' : maxBack() ? 'grab' : ''; } return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.mode) {
      if (Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(dy)) { drag.mode = 'scroll'; canvas.style.cursor = 'grabbing'; }
      else if (Math.abs(dy) > 9 && drag.hit && !isTorn(drag.hit.s.tl.parts[drag.hit.i].id)) { drag.mode = 'tear'; ghost(); }
    }
    if (drag.mode === 'scroll') { back = backTo = clamp(drag.back + dx / pps, 0, maxBack()); dirty = true; }
    if (drag.mode === 'tear') { drag.el.style.transform = `translate(${dx}px,${dy}px) rotate(${clamp(dx * .04, -7, 7) - 2}deg)`; }
  }
  function ghost() {
    const { s, i } = drag.hit, r = client(boxOf(s, i)), c = document.createElement('canvas');
    c.className = 'slip-flying'; c.width = r.width * dpr; c.height = r.height * dpr;
    c.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
    const g = c.getContext('2d'); g.scale(dpr, dpr); paintSlip(g, s.tl.parts[i].id, r.width, r.height, { ink: INK[s.from] });
    document.body.append(c); drag.el = c; s.torn.add(i); dirty = true;
  }
  function up(e) {
    if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; canvas.style.cursor = '';
    if (d.mode === 'tear') {
      const r = d.el.getBoundingClientRect(); d.el.remove(); d.hit.s.torn.delete(d.hit.i); dirty = true;
      if (e.type === 'pointerup' && Math.abs(e.clientY - d.y) > 16) take(d.hit.s, d.hit.i, r);
    } else if (!d.mode && d.hit && e.type === 'pointerup') take(d.hit.s, d.hit.i);
  }
  const down = e => { if (drag || e.button) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY, back, hit: hit(e), mode: null }; try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ } };
  const wheel = e => { const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? -e.deltaX : -e.deltaY, m = maxBack(); if (!m) return; const n = clamp(backTo + d / pps * .8, 0, m); if (n !== backTo) { backTo = n; dirty = true; e.preventDefault(); } };
  const leave = () => { if (!drag && hover) { hover = null; dirty = true; } };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up); canvas.addEventListener('lostpointercapture', up); canvas.addEventListener('pointerleave', leave); canvas.addEventListener('wheel', wheel, { passive: false });

  // -- one frame
  function frame(dt = 0) {
    if (dt > 4) dt /= 1000; dt = Math.min(dt, .1); if (!W) { resize(); if (!W) return; }
    const ease = (a, b, k) => { const n = b + (a - b) * Math.exp(-dt * k); return Math.abs(n - b) < .0008 ? b : n; };
    const before = shown + back * 7;
    if (reduced && !live) shown = feed;
    else if (live && shown >= live.t0 - .02) { shown = ease(shown, feed, 30); } else shown = ease(shown, feed, 7);
    back = reduced ? backTo : ease(back, backTo, 12);
    if (before !== shown + back * 7) dirty = true;
    for (const k of ['deep', 'you']) {
      const pen = pens[k], mine = live && (live.from === 'you') === (k === 'you') && back < .02; let ty = parkY(k), lift = 1;
      if (mine) {
        const t = shown - live.t0, part = live.tl.parts.find(p => t >= p.start && t <= p.start + p.dur);
        const v = part ? pitchAt(wordOf(part.id), (t - part.start) / part.dur) : null, top = bandTop(live.sentence.register);
        if (v !== null) { ty = top + bh / 2 - v * bh / 2; lift = part.id === '~' ? .12 : 0; pen.y = shown > live.t0 + .05 ? ty : ease(pen.y, ty, 40); }
        else { const nx = live.tl.parts.find(p => p.start > t) || part || live.tl.parts[0]; ty = top + bh / 2 - (pitchAt(wordOf(nx.id), nx === part ? 1 : 0) || 0) * bh / 2; lift = .35; }
      }
      const y0 = pen.y, l0 = pen.lift; pen.y = ease(pen.y, ty, mine ? 34 : 7); pen.lift = ease(pen.lift, lift, 22);
      if (y0 !== pen.y || l0 !== pen.lift) dirty = true;
    }
    clockT += dt; if (hum > .02 && !reduced) dirty = true;                 // the generator shivers the pens
    if (call && !reduced) dirty = true;
    if (!dirty) return; dirty = false; render();
    if (document.activeElement && keys.contains(document.activeElement)) placeKeys();
  }

  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const t0 = shown - back - penX / pps; let x = -(((t0 * pps) % tileW) + tileW) % tileW; x = Math.round(x * dpr) / dpr;
    for (; x < W; x += tileW) ctx.drawImage(tile, x, 0, tileW, H);
    for (const s of songs) if (X(endOf(s)) > -60 && X(s.t0) < W + 60) paintSong(s);
    paintLight(); paintScale(); paintPens();
  }

  function paintSong(s) {
    const x0 = X(s.t0), ink = INK[s.from] || INK.deep, top = bandTop(s.sentence.register), now = s.done ? 1e9 : shown - s.t0;
    // the top edge: the clock, and whose hand it was
    if (now > 0) {
      ctx.save(); ctx.font = `700 ${clamp(H * .045, 13, 17)}px ${TYPE}`; ctx.textBaseline = 'middle'; ctx.fillStyle = ink;
      const y = mt * .5 + 3, d = s.from === 'you' ? -1 : 1, label = [s.clock, s.from === 'you' ? 'SKARV' : s.from === 'tape' ? 'TAPE' : ''].filter(Boolean).join(' ');
      ctx.beginPath(); ctx.moveTo(x0, y - 4 * d); ctx.lineTo(x0 + 9, y - 4 * d); ctx.lineTo(x0 + 4.5, y + 4 * d); ctx.fill();
      ctx.fillText(label, x0 + 14, y + 1); ctx.fillRect(x0, mt - 3, 1.4, 7); ctx.restore();
      if (s.newNight) { ctx.save(); ctx.strokeStyle = 'rgba(70,69,74,.6)'; ctx.setLineDash([5, 4]); ctx.beginPath(); const nx = x0 - pps * .42; ctx.moveTo(nx, mt); ctx.lineTo(nx, H - mb); ctx.stroke(); ctx.restore(); }
    }
    s.tl.parts.forEach((p, i) => {
      const x = x0 + p.start * pps, w = p.dur * pps, r = clamp((now - p.start) / p.dur, 0, 1); if (r <= 0) return;
      const gone = s.torn.has(i), hot = hover && hover.s === s && hover.i === i;
      if (gone) { ragged(ctx, x - 5, top + 1, w + 10, bh - 2, PLY); drawWord(ctx, p.id, x, top, w, bh, { ink: INK.carbon, weight: clamp(bh * .036, 1.6, 4) }); }
      else {
        if (hot && s.done) { ctx.save(); ctx.fillStyle = 'rgba(255,252,240,.6)'; ctx.fillRect(x - 5, top + 1, w + 10, bh - 2); ctx.restore(); }
        drawWord(ctx, p.id, x, top, w, bh, { ink, reveal: r });
      }
      if (p.id !== '~' && s.done && !gone && !isTorn(p.id)) perforate(x - 5, top + 1, w + 10, bh - 2, hot, call && !drag);
      if (r >= 1 && glosses[p.id]) drawGloss(ctx, glosses[p.id], x + w / 2, top + bh + 3, w + WORD_GAP * pps * .85, clamp(H * .056, 16, 23), H > 330 || s.sentence.register !== 'low' ? 2 : 1, true);
    });
  }
  function perforate(x, y, w, h, hot, calls) {
    ctx.save(); if (calls) { const a = reduced ? .8 : .55 + .35 * Math.sin(clockT * 3.2); ctx.fillStyle = `rgba(255,214,120,${a * .3})`; ctx.fillRect(x, y, w, h); ctx.strokeStyle = `rgba(186,104,10,${a})`; ctx.lineWidth = 3; ctx.strokeRect(x, y, w, h); }
    ctx.strokeStyle = hot ? 'rgba(40,40,46,.85)' : 'rgba(70,62,50,.38)'; ctx.lineWidth = hot ? 1.8 : 1.3; ctx.setLineDash([3, 4]); ctx.strokeRect(x, y, w, h); ctx.setLineDash([]);
    if (hot) {                                                            // a corner comes up under the thumb
      const c = Math.min(20, h * .26), rx = x + w, ry = y + h;
      ctx.fillStyle = PLY; ctx.beginPath(); ctx.moveTo(rx + 1, ry - c); ctx.lineTo(rx + 1, ry + 1); ctx.lineTo(rx - c, ry + 1); ctx.fill();
      const g = ctx.createLinearGradient(rx - c, ry - c, rx - c * .3, ry - c * .3); g.addColorStop(0, '#fffaf0'); g.addColorStop(1, '#d8cba9');
      ctx.fillStyle = g; ctx.shadowColor = 'rgba(30,24,12,.45)'; ctx.shadowBlur = 5; ctx.shadowOffsetX = -1; ctx.shadowOffsetY = 2;
      ctx.beginPath(); ctx.moveTo(rx, ry - c); ctx.lineTo(rx - c, ry); ctx.lineTo(rx - c * .92, ry - c * .92); ctx.fill();
    }
    ctx.restore();
  }

  function paintLight() {
    let g = ctx.createRadialGradient(W * .52, -H * .2, H * .1, W * .52, -H * .1, W * .74);   // multiplied, so ink stays ink
    g.addColorStop(0, '#fff3d8'); g.addColorStop(.3, '#fff8ea'); g.addColorStop(.62, '#dcdad0'); g.addColorStop(1, '#8d9693');
    ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore();
    const rw = clamp(W * .05, 22, 62), x = W - rw; g = ctx.createLinearGradient(x, 0, W, 0);  // the supply roll
    g.addColorStop(0, 'rgba(30,24,14,.32)'); g.addColorStop(.1, 'rgba(30,24,14,.05)'); g.addColorStop(.36, 'rgba(255,248,226,.42)'); g.addColorStop(.7, 'rgba(60,48,28,.22)'); g.addColorStop(1, 'rgba(14,14,12,.78)');
    ctx.fillStyle = g; ctx.fillRect(x, 0, rw, H);
    g = ctx.createLinearGradient(0, 0, 0, 12); g.addColorStop(0, 'rgba(12,16,16,.42)'); g.addColorStop(1, 'rgba(12,16,16,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, 12);
  }

  function paintPens() {
    const away = Math.min(1, back / 1.2) * (W - penX + 90), px = W - clamp(W * .045, 14, 74) + away, order = live && live.from === 'you' ? ['deep', 'you'] : ['you', 'deep'];
    for (const k of order) {
      const pen = pens[k], sh = hum && !reduced ? Math.sin(clockT * 157 + (k === 'you' ? 1 : 0)) * .5 * hum * pen.lift : 0;
      paintArm(px, k === 'deep' ? H * .36 : H * .7, penX + away + pen.lift * pen.lift * 12, pen.y + sh, pen.lift, INK[k], clamp(H / 245, .85, 1.7) * (W < 560 ? .72 : 1));
    }
  }
  // A tube through a pivoting collar: it slides as it swings, so the nib writes a true vertical.
  function paintArm(px, py, tx, ty, lift, ink, k) {
    const a = Math.atan2(ty - py, tx - px), len = Math.hypot(tx - px, ty - py), full = (W - clamp(W * .045, 14, 74) - penX) * 1.16 + 26 * k;
    const body = shadow => {
      ctx.save();
      if (shadow) { ctx.translate(2 + lift * 6, 5 * k + lift * 12); ctx.globalAlpha = .26 - lift * .1; ctx.filter = `blur(${1.2 + lift * 2.6}px)`; }
      ctx.translate(px, py); ctx.rotate(a);
      const tube = ctx.createLinearGradient(0, -4 * k, 0, 4 * k), dark = '#151a19'; const up2 = Math.cos(a) < 0;   // rotated half a turn: light side is +y
      (up2 ? ['#5d6663', '#aab3ae', '#f2f3ec'] : ['#f2f3ec', '#aab3ae', '#5d6663']).forEach((c, i) => tube.addColorStop(i / 2, c));
      const cap = Math.min(40 * k, len * .34), nib = 13 * k;
      ctx.fillStyle = shadow ? dark : tube;
      ctx.beginPath(); ctx.moveTo(len - nib - cap, -2 * k); ctx.lineTo(len - full, -3.1 * k); ctx.lineTo(len - full, 3.1 * k); ctx.lineTo(len - nib - cap, 2 * k); ctx.fill();   // tube and tail
      const bx = len - full; ctx.fillStyle = shadow ? dark : '#8c6a34'; ctx.beginPath(); ctx.roundRect(bx - 5 * k, -6.5 * k, 11 * k, 13 * k, 2.5 * k); ctx.fill();                   // counterweight
      if (!shadow) { ctx.fillStyle = 'rgba(255,232,170,.5)'; ctx.fillRect(bx - 3 * k, (up2 ? 3 : -5.4) * k, 7 * k, 2 * k); }
      ctx.fillStyle = shadow ? dark : 'rgba(222,232,228,.72)'; ctx.beginPath(); ctx.roundRect(len - nib - cap, -5.4 * k, cap, 10.8 * k, 5 * k); ctx.fill();                               // glass
      if (!shadow) {
        ctx.fillStyle = ink; ctx.beginPath(); ctx.roundRect(len - nib - cap * .72, -4 * k, cap * .7, 8 * k, 3.6 * k); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.fillRect(len - nib - cap * .86, (up2 ? 2 : -3.2) * k, cap * .68, 1.3 * k);
        ctx.strokeStyle = 'rgba(40,50,48,.55)'; ctx.lineWidth = .8; ctx.beginPath(); ctx.roundRect(len - nib - cap, -5.4 * k, cap, 10.8 * k, 5 * k); ctx.stroke();
      }
      ctx.fillStyle = shadow ? dark : '#c39a4e'; ctx.beginPath(); ctx.moveTo(len - nib - 1, -3.4 * k); ctx.lineTo(len, -.5); ctx.lineTo(len, .5); ctx.lineTo(len - nib - 1, 3.4 * k); ctx.fill();   // nib
      if (!shadow) { ctx.strokeStyle = '#4a3511'; ctx.lineWidth = .8; ctx.beginPath(); ctx.moveTo(len - nib * .75, 0); ctx.lineTo(len - 1, 0); ctx.stroke(); }
      ctx.restore();
    };
    body(true);
    ctx.save(); ctx.fillStyle = 'rgba(14,16,14,.35)'; ctx.beginPath(); ctx.arc(px + 2, py + 5 * k, 14 * k, 0, 7); ctx.fill();
    let g = ctx.createLinearGradient(0, py - 13 * k, 0, py + 13 * k); g.addColorStop(0, '#87a096'); g.addColorStop(1, '#3f5750');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, 13.5 * k, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(12,20,18,.6)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
    body(false);
    ctx.save(); ctx.translate(px, py); ctx.rotate(a); ctx.fillStyle = '#46423a'; ctx.beginPath(); ctx.roundRect(-8 * k, -6.4 * k, 16 * k, 12.8 * k, 2 * k); ctx.fill();
    g = ctx.createRadialGradient(-1, 1, 1, 0, 0, 6 * k); g.addColorStop(0, '#f0d28c'); g.addColorStop(1, '#8c6a34'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 4.8 * k, 0, 7); ctx.fill();
    ctx.strokeStyle = '#4a3511'; ctx.lineWidth = 1.2 * k; ctx.rotate(.6 - a); ctx.beginPath(); ctx.moveTo(-3.4 * k, 0); ctx.lineTo(3.4 * k, 0); ctx.stroke(); ctx.restore();
  }

  resize();
  if (document.fonts && document.fonts.load) Promise.all([document.fonts.load(`16px ${HAND}`), document.fonts.load(`700 14px ${TYPE}`), document.fonts.load(`14px ${TYPE}`)]).then(() => { if (W) { makeTile(); makeScale(); dirty = true; } }).catch(() => {});

  return {
    draw, history, resize, frame,
    setGlosses(map) { glosses = map instanceof Map ? Object.fromEntries(map) : { ...(map || {}) }; labelKeys(); dirty = true; },
    /** The shapes already in the notebook: they lose their perforation, and picking one calls onPick instead. */
    setTorn(ids) { torn = new Set(ids); labelKeys(); dirty = true; },
    setHum(v) { hum = clamp(v || 0, 0, 1); dirty = true; },
    setReducedMotion(v) { reduced = !!v; dirty = true; },
    onTear(cb) { cbTear = cb; }, onPick(cb) { cbPick = cb; },
    /** Lights every shape that can still be torn off, when that is what is wanted. */
    setCall(v) { if (call !== !!v) { call = !!v; dirty = true; } },
    /** The height the keyer is set to, marked on the scale; null when there is nothing on the keyer. */
    setAim(r) { if (aim !== r) { aim = r; dirty = true; } },
    /** Pulls the paper: 1 back by most of a sheet, 0 to where the pen is. */
    pull(d) { backTo = d ? clamp(backTo + (penX - ml) / pps * .7, 0, maxBack()) : 0; dirty = true; }, get older() { return maxBack() - backTo > .4; },
    lookBack(seconds) { backTo = clamp(seconds, 0, maxBack()); dirty = true; },
    focus() { if (roving) roving.b.focus({ preventScroll: true }); },
    get busy() { return !!live; }, get away() { return backTo > .05 || (!!drag && drag.mode); },
    destroy() { keys.remove(); for (const [n, f] of [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['lostpointercapture', up], ['pointerleave', leave], ['wheel', wheel]]) canvas.removeEventListener(n, f); },
  };
}

// ---------------------------------------------------------------- loose paper

export function ragged(ctx, x, y, w, h, fill, { shade = true, bite = 1.6 } = {}) {
  ctx.save(); ctx.beginPath(); const s = 4;
  const n = i => (hash(i * 1.3 + w) - .5) * 2 * bite;
  let k = 0; ctx.moveTo(x + n(k++), y + n(k++));
  for (let i = s; i < w; i += s) ctx.lineTo(x + i, y + n(k++)); for (let i = 0; i < h; i += s) ctx.lineTo(x + w + n(k++), y + i);
  for (let i = w; i > 0; i -= s) ctx.lineTo(x + i, y + h + n(k++)); for (let i = h; i > 0; i -= s) ctx.lineTo(x + n(k++), y + i);
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  if (shade) { ctx.clip(); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(50,38,16,.28)'; ctx.translate(1.4, 2.2); ctx.stroke(); }
  ctx.restore();
}
/** A torn slip with its shape: the one piece of paper used in the hand, the notebook and the air. */
export function paintSlip(ctx, id, w, h, { ink = INK.deep, back = false, through = 1, tab = 0 } = {}) {
  ragged(ctx, 2, 2, w - 4, h - 4, back ? '#efe3c4' : PAPER, { shade: false, bite: 1.3 });
  ctx.save(); ctx.beginPath(); ctx.rect(3, 3, w - 6, h - 6); ctx.clip();
  ctx.strokeStyle = `rgba(${GRID},${back ? .09 : .2})`; ctx.lineWidth = 1; ctx.beginPath();
  for (let x = 9.5; x < w; x += 10) { ctx.moveTo(x, 0); ctx.lineTo(x, h); } for (let y = 9.5; y < h; y += 10) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
  ctx.stroke(); ctx.restore();
  const word = wordOf(id), px = Math.max(8, w * .08), full = w - tab - px * 2, ww = full * clamp(.45 + word.dur * .6, .6, 1), py = Math.max(6, h * .1);
  ctx.save(); ctx.globalAlpha = through; drawWord(ctx, id, (w - tab - ww) / 2, py, ww, h - py * 2, { ink }); ctx.restore();
}
/** Sizes a canvas for the screen and hands back a context in CSS pixels. */
export function fit(canvas, w, h) {
  const d = Math.min(2, window.devicePixelRatio || 1); canvas.width = Math.round(w * d); canvas.height = Math.round(h * d);
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; const c = canvas.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h); return c;
}
