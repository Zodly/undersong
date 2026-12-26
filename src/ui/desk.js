// The desk: window, lamp, teletype, recorder, notebook, keyer, instruments, and the pages before and after the watch.
// Nothing here knows the rules. It shows what it is given and reports what was touched.
import { createStrip, drawSentence, drawWord, drawGloss, describeShape, describeSentence, paintSlip, fit, timeline, INK } from './strip.js';
import { createNotebook, h } from './notebook.js';
import { ROOTS, WORDS } from '../core/lexicon.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hash = n => { const s = Math.sin(n * 91.7 + 3.1) * 43758.5453; return s - Math.floor(s); };
const svg = s => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstChild; };
const btn = (cls, label, onclick, props = {}) => h('button', { type: 'button', class: cls, onclick, ...props }, label);
const REG = [['high', 'High'], ['mid', 'Middle'], ['low', 'Low']];
export const DEFAULT_SETTINGS = { master: .8, song: .9, room: .7, textSpeed: 'normal', reducedMotion: null };   // null: as the system wishes

// ================================================================ teletype: the home of every word in the game
export function createTeletype(root, cb = {}) {
  const CPS = { slow: 26, normal: 50, fast: 110, instant: Infinity }, NAME = { anders: 'Anders', tove: 'Tove', log: "Tove's log", you: 'You' };
  let speed = 'normal', current = null, lastWho = null, reduced = false, waiting = false, unread = false;
  const roll = h('div', { class: 'tt-roll', tabIndex: 0, role: 'log', 'aria-label': 'What has been said', 'aria-live': 'off' });
  const live = h('div', { class: 'sr', 'aria-live': 'polite' });
  const go = btn('btn-key tt-go', 'Continue', () => press(), { title: 'Continue (Space)' });
  const hint = btn('btn-plate tt-hint', '', () => cb.onHint && cb.onHint()), wait = btn('btn-plate tt-wait', 'Let time pass', () => cb.onWait && cb.onWait());
  const note = h('p', { class: 'tt-note', hidden: true }); roll.append(note);   // what the moment asks for; it always stays at the foot of the paper
  const older = btn('tt-turn', 'Earlier', () => leaf(-1), { title: 'Earlier words' }), newer = btn('tt-turn', 'Latest', () => { down(); trim(); }, { title: 'Back to the latest words' });
  const el = h('section', { class: 'teletype', 'aria-label': 'Teletype' }, cb.head, h('div', { class: 'tt-paper', onclick: e => { if (e.target.closest('button') || String(getSelection())) return; if (current || waiting) press(); } }, h('div', { class: 'tt-edge' }, older, newer), roll), h('div', { class: 'tt-bar' }, hint, wait, go), live);
  root.append(el);
  const down = () => { roll.scrollTop = roll.scrollHeight; };
  const leaf = d => roll.scrollTo({ top: roll.scrollTop + d * (roll.clientHeight - 48), behavior: reduced ? 'auto' : 'smooth' });
  let atFoot = true; roll.addEventListener('scroll', () => { atFoot = roll.scrollHeight - roll.clientHeight - roll.scrollTop < 6; trim(); });
  // No line is ever shown cut through: the sheet begins and ends between two lines, wherever it has been rolled to.
  function trim() {
    const T = roll.scrollTop, B = T + roll.clientHeight, over = roll.scrollHeight - roll.clientHeight; let top = 0, foot = 0;
    for (const p of over > 0 ? roll.children : []) {
      if (p.hidden) continue; const y0 = p.offsetTop, y1 = y0 + p.offsetHeight; if (y1 <= T || y0 >= B || (y0 >= T && y1 <= B)) continue;
      const cs = getComputedStyle(p), lh = parseFloat(cs.lineHeight), who = p.querySelector('.tt-who'), a = y0 + parseFloat(cs.paddingTop), b = a + (who ? who.offsetHeight : 0);
      const above = y => (y <= a ? a : y <= b ? b : b + Math.ceil((y - b - .8) / lh) * lh), below = y => (y < b ? Math.min(y, y0) : b + Math.floor((y - b + .8) / lh) * lh);
      if (y0 < T) top = Math.max(0, Math.min(y1, above(T)) - T); if (y1 > B) foot = Math.max(0, B - below(B));
    }
    roll.style.clipPath = top || foot ? `inset(${top.toFixed(1)}px 0 ${foot.toFixed(1)}px 0)` : '';
    older.style.visibility = over > 6 && T > 12 ? '' : 'hidden'; newer.style.visibility = over > 6 && over - T > 12 ? '' : 'hidden';
  }
  if (window.ResizeObserver) new ResizeObserver(() => { if (atFoot && !current) down(); trim(); }).observe(roll);   // the bar below may take a second row
  function press() {
    if (current) return current.finish();
    const more = roll.scrollHeight - roll.clientHeight - roll.scrollTop;   // a long paragraph is read to its end first
    if (waiting && unread && more > 12) { roll.scrollTo({ top: roll.scrollTop + Math.min(more, roll.clientHeight - 30), behavior: reduced ? 'auto' : 'smooth' }); return; }
    unread = false; if (cb.onAdvance) cb.onAdvance();
  }
  /** On the paper at once, as something said before. */
  function put(line) { const p = say(line); if (current) current.finish(); return p; }
  function say({ who = 'narration', text = '' }) {
    if (current) current.finish();
    const shown = h('span'), rest = h('span', { class: 'tt-rest' }, text), p = h('p', { class: `line line-${who}` }), said = h('span', { class: 'tt-text' }, shown, rest);
    if (NAME[who] && lastWho !== who) p.append(h('span', { class: 'tt-who' }, NAME[who]));
    lastWho = who; unread = true; p.append(said); roll.insertBefore(p, note); note.hidden = true; while (roll.children.length > 400) roll.firstChild.remove();
    live.textContent = (NAME[who] ? NAME[who] + ': ' : '') + text; roll.scrollTop = Math.min(roll.scrollHeight, p.offsetTop - 6); trim(); if (cb.onSay) cb.onSay({ who, text });   // a long line shows its beginning
    return new Promise(resolve => {
      let n = 0, acc = 0, prev = performance.now(), raf = 0, tick = 0;
      const finish = () => { cancelAnimationFrame(raf); if (!current || current.finish !== finish) return; current = null; said.textContent = text; el.classList.remove('is-typing'); resolve(); };
      current = { finish }; el.classList.add('is-typing');
      const step = t => {
        const dt = Math.min(.1, (t - prev) / 1000); prev = t; acc += dt * CPS[speed];
        while (acc >= 1 && n < text.length) { const c = text[n++]; acc -= /[.?!]/.test(c) ? 9 : /[,;:]/.test(c) ? 4 : 1; }
        shown.textContent = text.slice(0, n); rest.textContent = text.slice(n);
        if (cb.sfx && who === 'anders' && n - tick > 2) { tick = n; cb.sfx('teletype'); }
        if (n >= text.length) finish(); else raf = requestAnimationFrame(step);
      };
      if (CPS[speed] === Infinity || !text) finish(); else raf = requestAnimationFrame(step);
    });
  }
  function skipping(v) { go.textContent = v ? 'Skip' : 'Continue'; go.title = v ? 'Hurry this along (Space or C)' : 'Continue (Space or C)'; }
  /** One press during a song has been felt, and does nothing by itself. */
  function setAsk(v) { if (!v && !go.classList.contains('is-asking')) return; go.classList.toggle('is-asking', v); if (v) go.textContent = 'Press again to skip'; else skipping(go.title.startsWith('Hurry')); }
  let hints; function setHints(n) { if (hints === n) return; hints = n; hint.hidden = n == null; hint.disabled = !n; hint.textContent = 'Wire Anders'; hint.append(h('span', { class: 'pips', 'aria-hidden': 'true' }, [0, 1, 2].map(i => h('i', { class: i < n ? 'on' : '' })))); hint.setAttribute('aria-label', n ? `Wire Anders. He has ${n} more to say about this` : 'Wire Anders. He has nothing more to say about this'); }
  setHints(null); wait.hidden = true;
  return {
    el, say, put, press, get count() { return roll.querySelectorAll('.line').length; }, get typing() { return !!current; }, finish() { if (current) current.finish(); },
    setSpeed(s) { speed = CPS[s] ? s : 'normal'; }, setReducedMotion(v) { reduced = v; }, setHints, setAsk,
    setWaiting(v) { waiting = v; if (v) skipping(false); go.classList.toggle('is-lit', v); go.disabled = !v; },
    /** While something is being sung or said the same key hurries it along. */
    setSkip(v) { skipping(v); go.disabled = !v && !waiting; }, setCanWait(v) { wait.hidden = !v; if (typeof v === 'string') wait.textContent = v; },
    setNote(t) { if (note.textContent === (t || '') && note.hidden === !t) return; note.textContent = t || ''; note.hidden = !t; down(); trim(); if (t) live.append(' ' + t); },
    clear() { if (current) current.finish(); roll.replaceChildren(note); lastWho = null; trim(); },
    /** A new evening on the same roll: what was said before can still be read back. */
    rule(text) { if (current) current.finish(); if (roll.children.length > 1) roll.insertBefore(h('p', { class: 'line line-night' }, text), note); lastWho = null; note.hidden = true; down(); trim(); },
  };
}

// ================================================================ keyer
export function createKeyer(root, cb = {}) {
  let words = [], register = 'mid', openEnd = false, gloss = {}, enabled = true, why = '', turn = false, sounding = false, kept = [], current = null, turnable = false;
  const MAX = 6, FOOT = 32, name = `reg-${Math.floor(performance.now() * 1000)}`;
  const radios = REG.map(([v, t]) => h('label', { class: `reg reg-${v}` }, h('input', { type: 'radio', name, value: v, checked: v === 'mid', onchange: () => { register = v; draw(); } }), h('span', {}, t)));
  const row = h('div', { class: 'rail-row' }), note = h('p', { class: 'rail-note' });
  const rail = h('div', { class: 'rail', 'aria-label': 'Your song', role: 'group' }, h('div', { class: 'rail-paper' }, h('i'), h('i'), h('i'), row), note);
  const lamp = h('span', { class: 'jewel', 'aria-hidden': 'true' }), state = h('span', { class: 'keyer-state', 'aria-live': 'polite' });
  const open = btn('btn-plate key-open', h('span', { class: 'open-mark', 'aria-hidden': 'true' }), () => { openEnd = !openEnd; draw(); }, { 'aria-pressed': 'false', title: 'End on a breath, unfinished (O)' }); open.append('Leave it open');
  const hear = btn('btn-plate', 'Hear it first', () => valid() && cb.onHear && cb.onHear(get()), { title: 'Hear it first (H)' }), undo = btn('btn-plate', 'Undo', () => back(), { title: 'Undo (Backspace)' });
  const clear = btn('btn-plate', 'Clear', () => { words = []; openEnd = false; draw(); }), send = btn('btn-send', h('span', {}, 'Send'), () => submit(), { title: 'Send it down (Ctrl+Enter)' });
  // Where the notebook is out of reach (a narrow window) the kept shapes lie under the keys as well, with a line to write on for the one in hand.
  const picks = h('div', { class: 'picks', role: 'group', 'aria-label': 'Your shapes' }), pickFace = h('canvas', { 'aria-hidden': 'true' });
  const pickGloss = h('input', { type: 'text', class: 'pick-gloss', maxLength: 48, placeholder: 'means…', autocomplete: 'off', spellcheck: false, oninput: e => current && cb.onGloss && cb.onGloss(current, e.target.value), onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } if (e.key !== 'Escape') e.stopPropagation(); } });
  const pickTurn = btn('btn-plate pick-turn', 'Turn over', () => current && cb.onTurn && cb.onTurn(current, inHand)), inHand = h('div', { class: 'pick-hand', hidden: true }, pickFace, pickGloss, pickTurn), picker = h('div', { class: 'picker' }, inHand, picks);
  const el = h('section', { class: 'keyer', 'aria-label': 'Keyer' }, h('header', { class: 'plate-head' }, h('h2', { class: 'sr' }, 'Keyer'), lamp, state, undo, clear),
    h('div', { class: 'keyer-top' }, h('div', { class: 'regs', role: 'radiogroup', 'aria-label': 'Where on the paper to sing it' }, radios), rail), h('div', { class: 'keyer-keys' }, open, hear, send), picker);
  root.append(el);
  function hold(id) {
    current = id && kept.some(k => k.id === id) ? id : kept.length ? kept[kept.length - 1].id : null; inHand.hidden = !current; if (!current) return;
    paintSlip(fit(pickFace, 78, 44), current, 78, 44); if (document.activeElement !== pickGloss) pickGloss.value = gloss[current] || ''; pickGloss.setAttribute('aria-label', `Your meaning for the shape: ${describeShape(current)}`); pickTurn.hidden = !turnable; pickTurn.setAttribute('aria-label', `Turn over: ${describeShape(current)}`);
    for (const b of picks.children) b.classList.toggle('is-held', b.dataset.n === String(kept.findIndex(k => k.id === current)));
  }
  let faces = '';
  function layPicks() {
    const key = kept.map(k => k.id + '=' + (gloss[k.id] || '')).join('|'); if (key === faces) return hold(current); faces = key; const had = picks.contains(document.activeElement) ? [...picks.children].indexOf(document.activeElement) : -1;
    picks.replaceChildren(...kept.map((k, i) => { const c = h('canvas', { 'aria-hidden': 'true' }), g = fit(c, 58, 32); drawWord(g, k.id, 7, 4, 44, 24, { ink: INK.deep, weight: 2.4 });
      return h('button', { type: 'button', class: 'pick', 'data-n': String(i), 'aria-label': `Add to your song: ${describeShape(k.id)}.${gloss[k.id] ? ` You wrote: ${gloss[k.id]}.` : ''}`, onclick: () => { hold(k.id); if (add(k.id) && cb.onPicked) cb.onPicked(k.id); } }, c, h('span', {}, gloss[k.id] || '')); }));
    if (had >= 0) picks.children[had]?.focus({ preventScroll: true }); hold(current);
  }
  const get = () => ({ words: [...words], register, open: openEnd }), valid = () => words.length > 0;
  function back() { if (openEnd) openEnd = false; else words.pop(); draw(); }
  function submit() { if (!valid() || !enabled) return; const s = get(); if (cb.onSend && cb.onSend(s) === false) return; words = []; openEnd = false; register = 'mid'; draw(); }
  function add(id) {
    if (words.length >= MAX) { note.textContent = 'Six shapes is as long as a breath lasts.'; note.classList.add('is-loud'); setTimeout(() => { note.classList.remove('is-loud'); draw(); }, 2200); return false; }
    words.push(id); draw(words.length - 1); return true;
  }
  function draw(fresh = -1) {
    const had = row.contains(document.activeElement) ? [...row.children].indexOf(document.activeElement) : -1;
    row.textContent = ''; row.dataset.reg = register; const bh = rail.firstChild.clientHeight ? (rail.firstChild.clientHeight - FOOT) / 3 : 34, W = Math.max(120, (rail.firstChild.clientWidth || 360) - 14);
    const s = get(), tl = timeline({ ...s, words: [...words, ...Array(Math.max(0, 3 - words.length)).fill('ME')] }), px = Math.min(bh * 2.1, W / (tl.total + .3));
    row.style.setProperty('--band', bh + 'px');
    words.forEach((id, i) => {
      const w = WORDS[id].dur * px, c = h('canvas', { 'aria-hidden': 'true' }), cw = w + .3 * px, g = fit(c, cw, bh + FOOT); drawWord(g, id, .15 * px, 0, w, bh, { ink: INK.you }); drawGloss(g, gloss[id], cw / 2, bh + 2, cw - 2, 15, 2, false, 11);
      row.append(btn(`rail-word${i === fresh ? ' is-new' : ''}`, c, () => { words.splice(i, 1); draw(); }, { 'aria-label': `Take off: shape ${i + 1}, ${describeShape(id)}${gloss[id] ? `, you wrote ${gloss[id]}` : ''}`, title: gloss[id] ? `${gloss[id]} (press to take it off)` : 'Take it off' }));
    });
    if (openEnd) { const c = h('canvas', { class: 'rail-breath', 'aria-hidden': 'true' }), w = 1.4 * px; drawWord(fit(c, w, bh), '~', 0, 0, w, bh, { ink: INK.you }); row.append(c); }
    if (had >= 0) (row.children[Math.min(had, words.length - 1)] || send).focus?.();
    note.textContent = words.length ? '' : !turn ? '' : kept.length ? 'Press a shape to begin.' : 'Tear a shape off the paper first.'; note.classList.toggle('is-clear', openEnd && !words.length && register === 'mid'); rail.dataset.reg = register; open.setAttribute('aria-pressed', String(openEnd));
    radios.forEach(r => { r.firstChild.checked = r.firstChild.value === register; }); rail.setAttribute('aria-label', words.length ? `Your song. ${describeSentence(s, gloss)}` : 'Your song, empty');
    hear.disabled = !valid() || sounding; undo.disabled = clear.disabled = !words.length && !openEnd; send.disabled = !valid() || !enabled; send.title = !enabled ? why || 'Not just now' : valid() ? 'Send it down (Ctrl+Enter)' : 'Nothing to send yet'; send.classList.toggle('is-lit', valid() && enabled && turn); if (cb.onChange) cb.onChange(s);
  }
  draw();
  return {
    el, add, undo: back, submit, get sentence() { return get(); }, resize: () => draw(),
    hear() { hear.click(); }, toggleOpen() { open.click(); },
    register(d) { const i = clamp(REG.findIndex(r => r[0] === register) + d, 0, 2); register = REG[i][0]; draw(); },
    load(s) { words = s.words.slice(0, MAX); register = s.register; openEnd = !!s.open; draw(); }, clear() { words = []; openEnd = false; draw(); },
    setGlosses(m) { gloss = { ...m }; draw(); layPicks(); }, setEnabled(v) { if (enabled === v) return; enabled = v; draw(); },
    /** The shapes in the notebook, and whether they can be turned over yet. */
    setKept(a, canTurn) { kept = a; turnable = canTurn; layPicks(); draw(); }, hold, write(id) { hold(id); if (current) { inHand.scrollIntoView({ block: 'nearest' }); pickGloss.focus({ preventScroll: true }); } }, setHearing(v) { hear.textContent = v ? 'Stop' : 'Hear it first'; },
    /** While the story is singing, nothing is heard over it. */
    setSounding(v) { if (sounding === v) return; sounding = v; hear.disabled = !valid() || v; },
    /** Whose turn it is, and if it is not the player's, why not. */
    setTurn(v, text) { why = v ? '' : text || ''; if (turn !== v) { turn = v; el.classList.toggle('is-turn', v); draw(); } if (state.textContent !== text) state.textContent = text || ''; send.title = send.disabled && why ? why : send.title; },
  };
}

// ================================================================ echo sounder: a stylus sweeping damp paper
export function createSounder(root, { depth = 160 } = {}) {
  const canvas = h('canvas', { role: 'img', 'aria-label': 'Echo sounder paper' }), el = h('div', { class: 'sounder' }, h('div', { class: 'sounder-frame' }, canvas));
  root.append(el); const ctx = canvas.getContext('2d'); let W = 0, H = 0, dpr = 1, echoes = [], paper = null, p = null, x = 0, pass = 0, reduced = false; const ML = 30;
  function resize() {
    const w = canvas.clientWidth, ht = canvas.clientHeight; if (!w || !ht || (w === W && ht === H && dpr === Math.min(2, devicePixelRatio || 1))) return; W = w; H = ht; dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = W * dpr; canvas.height = H * dpr; paper = document.createElement('canvas'); paper.width = canvas.width; paper.height = canvas.height; p = paper.getContext('2d'); p.scale(dpr, dpr);
    blank(0, W, 1); x = ML; for (let i = ML; i < W; i++) column(i); show();
  }
  function blank(x0, w, a) {
    p.globalAlpha = a; p.fillStyle = '#d3cab4'; p.fillRect(x0, 0, w, H); p.globalAlpha = 1;
    p.fillStyle = 'rgba(92,72,44,.22)'; for (let d = 0; d <= 4; d++) p.fillRect(x0, Math.round(8 + (H - 16) * d / 4), w, 1);
  }
  const Y = d => 8 + (H - 16) * d;
  const mark = (cx, y, ht, a) => { if (ht <= 0) return; for (let k = 0; k < ht; k += 1) { const r = hash(cx * 3.7 + (y + k) * 17.3 + pass * 5.1); if (r < a) { p.fillStyle = `rgba(38,28,20,${.45 + .5 * r})`; p.fillRect(cx, y + k, 1.2, 1.15); } } };
  function column(cx) {
    blank(cx, 1, .62); const u = (cx - ML) / (W - ML), bed = Y(.945) + (hash(Math.floor(cx / 7)) - .5) * 2 + Math.sin(cx * .05) * 2.4;
    mark(cx, 8 + hash(cx + pass) * 1.5, 2 + hash(cx * 2 + pass) * 2.5, .8);                                  // surface clutter
    mark(cx, bed, 3, .97); mark(cx, bed + 3, H - bed, .42);                                                // the bottom
    for (const e of echoes) {
      const s = clamp(e.size ?? .3, .02, 1), y = Y(clamp(e.depth, 0, 1));
      if (e.kind === 'winch') { if (Math.abs(cx - (ML + (W - ML) * e.x)) < .8) mark(cx, 9, y - 9, .5); const d = Math.abs(u - e.x) * (W - ML); if (d < 3 + s * 6) mark(cx, y - 2, 4 + s * 4, .95); continue; }
      const half = { singer: .05 + s * .2, shoal: .04 + s * .15, ship: .07 + s * .16, still: .012 + s * .1 }[e.kind] || s * .15, d = (u - e.x) / half; if (Math.abs(d) > 1) continue;
      const c = Math.sqrt(1 - d * d);
      if (e.kind === 'singer') { const y0 = y + d * d * (4 + s * 9), t = c * (3 + s * H * .1); mark(cx, y0 - t * .45, t * .55, .97); mark(cx, y0 + t * .1, t * .7, .6); }
      else if (e.kind === 'shoal') { const t = c * (4 + s * H * .13); mark(cx, y - t, t * 2, .3 + .16 * hash(cx >> 2)); }
      else if (e.kind === 'ship') { mark(cx, y - 2, Math.pow(c, .4) * (5 + s * H * .06), .96); mark(cx, y + 5 + s * H * .05, 16 * c, .16); }
      else { const t = c * (3 + s * H * .11), yb = Math.min(bed, y + t * .5); mark(cx, yb - t, t + 1, 1); mark(cx, yb - t, t + 1, .8); }
    }
  }
  function show() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.drawImage(paper, 0, 0, W, H); ctx.fillStyle = '#d3cab4'; ctx.fillRect(0, 0, ML - 1, H); ctx.fillStyle = 'rgba(60,46,28,.9)'; ctx.fillRect(ML - 1, 0, 1, H);
    ctx.font = "13px 'Courier Prime', monospace"; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; for (let d = 0; d <= 4; d++) { const y = Y(d / 4); ctx.fillRect(ML - 4, Math.round(y), 4, 1); if (d < 4 || H > 90) ctx.fillText(String(depth * d / 4), ML - 6, clamp(y, 7, H - 6)); }
    ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(70,69,74,.95)'; ctx.font = "15px 'Kalam', cursive"; for (const e of echoes) if (e.label) { // pencilled beside its mark, and clear of anything lying over it
      const over = echoes.find(o => o.kind === 'singer' && Math.abs(o.x - e.x) < .1 + (o.size ?? .3) * .1 && o.depth > .7), left = ML + (W - ML) * (over ? over.x + .05 + (over.size ?? .3) * .2 : e.x) + (over ? 5 : 9);
      ctx.fillText(e.label, Math.min(left, W - ctx.measureText(e.label).width - 4), Y(e.depth) - (over ? 5 : 12)); }
    if (!reduced) { const g = ctx.createLinearGradient(x - 2, 0, x + 16, 0); g.addColorStop(0, 'rgba(90,70,40,.3)'); g.addColorStop(1, 'rgba(90,70,40,0)'); ctx.fillStyle = g; ctx.fillRect(x, 0, 16, H); ctx.fillStyle = '#7c6a48'; ctx.fillRect(x, 0, 1.6, H); ctx.fillStyle = '#c9a65b'; ctx.fillRect(x - 2.5, 0, 6.5, 6); }
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(255,226,164,.13)'); g.addColorStop(1, 'rgba(20,28,28,.26)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  function describeEchoes() {
    const where = d => (d < .12 ? 'at the surface' : d < .38 ? 'shallow' : d < .66 ? 'halfway down' : d < .86 ? 'deep' : 'on the bottom'), side = v => (v < .35 ? 'left' : v > .65 ? 'right' : 'centre');
    const body = { singer: 'a long solid mark', shoal: 'a speckled cloud', ship: 'a hard flat mark', still: 'a small solid mark that does not move', winch: 'a thin line with a point at its end' };
    return echoes.length ? 'Echo sounder. ' + echoes.map(e => `${(e.size ?? 0) > .6 ? 'Large: ' : ''}${body[e.kind] || 'a mark'}, ${where(e.depth)}, ${side(e.x)}`).join('; ') + '.' : 'Echo sounder. Only the bottom.';
  }
  return {
    el, resize, set(list) { echoes = list || []; canvas.setAttribute('aria-label', describeEchoes()); if (reduced && W) { pass++; blank(0, W, 1); for (let i = ML; i < W; i++) column(i); show(); } }, setReducedMotion(v) { reduced = v; if (W) show(); },
    frame(dt) { if (!W) resize(); if (!W || reduced) return; let n = dt * (W - ML) / 3.6; const to = x + n; for (let i = Math.floor(x) + 1; i <= to; i++) if (i < W) column(i); x = to; if (x >= W) { x = ML; pass++; } show(); },
  };
}

// ================================================================ winch and hum
const ICON = {
  lamp: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M14 9a6 6 0 0 1 12 0" fill="none" stroke="#c9cdc2" stroke-width="2"/><path d="M13 9h14l2 5H11z" fill="#8c6a34"/><path class="glass" d="M12.5 14h15l1.5 15h-18z" fill="#cfc7a4"/><path class="flame" d="M20 17c3 4 3.4 5.5 3.4 7.2a3.4 3.4 0 0 1-6.8 0C16.6 22.5 18 20.5 20 17z" fill="#8d8468"/><path d="M11 29h18l1.5 5h-21z" fill="#8c6a34"/><path d="M16 14l-1 15M24 14l1 15M11.5 21.5h17" stroke="#5a4522" stroke-width="1.3" fill="none"/></svg>',
  herring: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M8 17c4-7 10-7 13-1 1.5-2 3-3 4.5-3l-1.5 5 2 4c-2 0-3.5-1-5-2-4 4-9 3-13-3z" fill="#aebdc0"/><path d="M17 13c5-5 11-3 13 2 1.3-1 2.5-2 4.5-2l-2 4.5 1 4c-2 0-3-1-4-2-3 3-8 3-12-2z" fill="#8ea3a9"/><circle cx="11.5" cy="16.5" r="1" fill="#1d2625"/><path d="M4 20h32l-2 14H6z" fill="#9a7748"/><path d="M4 20h32l-.6 4H4.6zM5.3 28.5h29.4" fill="#b58f5a" stroke="#5a4522" stroke-width="1.2"/><path d="M12 20v14M28 20v14" stroke="#5a4522" stroke-width="1.2"/></svg>',
  bell: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 4v5" stroke="#c9cdc2" stroke-width="3"/><path d="M13 13c0-6 14-6 14 0 0 9 2 12 5 16H8c3-4 5-7 5-16z" fill="#5d6663"/><path d="M15.5 12c.5-3 4-3.5 5-3.3-3 1.5-3 12-6.5 19.3h-3c3-5 4.5-9 4.5-16z" fill="#9aa5a0"/><path d="M7 29h26v3H7z" fill="#46504d"/><circle cx="20" cy="34" r="3" fill="#8c6a34"/></svg>',
};
export function createWinch(root, cb = {}) {
  let item = null, lampOn = false; const names = { lamp: 'Lamp', herring: 'Herring', bell: 'Bell' };
  const keys = Object.keys(names).map(k => { const b = btn(`hook hook-${k}`, h('span', { class: 'hook-line', 'aria-hidden': 'true' }), () => { const next = item === k ? null : k; if (cb.sfx) cb.sfx('winch'); if (cb.onWinch) cb.onWinch(next); }); b.append(h('span', { class: 'hook-item' }, svg(ICON[k])), h('span', { class: 'hook-name' }, names[k])); return b; });
  const lit = btn('switch', h('span', { class: 'switch-way', 'aria-hidden': 'true' }, h('i')), () => { if (cb.sfx) cb.sfx('switch'); if (cb.onLamp) cb.onLamp(!lampOn); }, { role: 'switch', 'aria-checked': 'false' }); lit.append('Lamp light');
  const hooks = h('div', { class: 'hooks', role: 'group', 'aria-label': 'Winch' }, keys), state = h('span', { class: 'winch-state', 'aria-live': 'polite' }), el = h('div', { class: 'winch' }, h('div', { class: 'winch-head' }, h('span', { class: 'plate-label' }, 'Winch'), state), h('div', { class: 'winch-drum', 'aria-hidden': 'true' }), hooks, lit); root.append(el);
  function set(w) {
    const o = w && typeof w === 'object' ? w : { item: w || null }; if ('item' in o) item = o.item; if ('lampOn' in o) lampOn = !!o.lampOn; else if ('on' in o) lampOn = !!o.on; const can = Array.isArray(o.available) ? o.available : o.items, locked = o.locked || o.available === false;
    Object.keys(names).forEach((k, i) => { const down = item === k; keys[i].setAttribute('aria-pressed', String(down)); keys[i].hidden = !!can && !can.includes(k); keys[i].disabled = !!locked; keys[i].setAttribute('aria-label', down ? `Raise the ${names[k].toLowerCase()}` : `Lower the ${names[k].toLowerCase()}`); keys[i].title = keys[i].getAttribute('aria-label'); });
    hooks.dataset.n = keys.filter(k => !k.hidden).length; el.classList.toggle('is-down', !!item); el.classList.toggle('lamp-on', lampOn); lit.setAttribute('aria-checked', String(lampOn)); lit.hidden = item !== 'lamp'; lit.disabled = !!locked; state.textContent = item ? 'Down' : ''; root.classList.toggle('no-winch', !!can && !can.length);
  }
  set(null); return { el, set };
}
// Two needles: what the generator hums, and what the cable carries. Both read nought to ten.
function createDial(root, { name, unit, red, label }) {
  const deg = v => -62 + v * 12.4, at = (v, r) => { const a = deg(v) * Math.PI / 180; return `${(50 + Math.sin(a) * r).toFixed(1)} ${(57 - Math.cos(a) * r).toFixed(1)}`; };
  let ticks = '', nums = ''; for (let v = 0; v <= 10; v++) ticks += `<path d="M${at(v, 46)}L${at(v, v % 2 ? 42 : 39)}" stroke-width="${v % 2 ? 1 : 1.7}"/>`;
  for (const v of [0, 2, 4, 6, 8, 10]) { const [x, y] = at(v, 32).split(' '); nums += `<text x="${x}" y="${+y + 3.4}">${v}</text>`; }
  const dial = svg(`<svg viewBox="0 0 100 61" aria-hidden="true"><rect width="100" height="61" rx="6" fill="#141b1a"/><path d="M4 57V9a5 5 0 0 1 5-5h82a5 5 0 0 1 5 5v48z" fill="#ece3cb"/>${red ? `<path d="M${at(red, 44)}A44 44 0 0 1 ${at(10.3, 44)}" fill="none" stroke="#b5391f" stroke-width="5"/>` : ''}<g stroke="#2a2a28">${ticks}</g><g class="dial-num">${nums}</g><text class="dial-name" x="50" y="46">${name}</text><g class="needle"><path d="M50 57V15" stroke="#8d2f16" stroke-width="1.7"/></g><path d="M41 57a9 8 0 0 1 18 0z" fill="#141b1a"/><path d="M8 7h42L26 56H8z" fill="#fff" opacity=".13"/></svg>`);
  const needle = dial.querySelector('.needle'), el = h('div', { class: 'dial', role: 'meter', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': '10', 'aria-valuenow': '0' }, dial); root.append(el);
  let v = 0, pos = 0, t = 0, reduced = false, last = '';
  return {
    el, setReducedMotion(b) { reduced = b; },
    set(x) { v = clamp(x || 0, 0, 10.2); el.setAttribute('aria-valuenow', v.toFixed(0)); el.setAttribute('aria-valuetext', `${v.toFixed(0)} ${unit}`); },
    frame(dt, shiver) { t += dt; pos = reduced ? v : v + (pos - v) * Math.exp(-dt * 2.6); const r = deg(pos + (reduced ? 0 : (Math.sin(t * 31) * .05 + Math.sin(t * 1.3) * .08) * shiver * Math.min(1, pos))).toFixed(1); if (r !== last) { last = r; needle.setAttribute('transform', `rotate(${r} 50 57)`); } },
  };
}
// The script says what the load dial reads at each strain (four on a calm night, seven held, nine in the storm, ten at the red line).
const LOAD = [[0, 0], [.3, 4], [.55, 6], [.65, 7], [.75, 9], [1, 10]];
export const loadTonnes = s => { const x = clamp(s || 0, 0, 1), i = Math.max(1, LOAD.findIndex(p => x <= p[0])), [a, b] = [LOAD[i - 1], LOAD[i]]; return b[1] - (b[0] - x) / (b[0] - a[0]) * (b[1] - a[1]); };
export function createDials(root, cb = {}) {
  const el = h('div', { class: 'dials' }), hum = createDial(el, { name: 'HUM', unit: 'of 10', label: 'Generator hum' }), load = createDial(el, { name: 'LOAD', unit: 'tonnes', red: 9.8, label: 'Load on the cable' }); root.append(el);
  const crank = createCrank(root, cb); let strain = 0, humming = 1;
  return { el, setHum(x) { hum.set(x * 10); humming = x; if (x > 0) crank.show(false); }, setStrain(x) { strain = x; load.set(loadTonnes(x)); },
    setRestart(b) { if (b) crank.show(true); else if (humming > 0) crank.show(false); crank.enable(!!b); }, reset() { humming = 1; crank.show(false); },   // the handle stays in its socket until the thing has caught
    setReducedMotion(b) { hum.setReducedMotion(b); load.setReducedMotion(b); crank.setReducedMotion(b); }, frame(dt) { hum.frame(dt, 1); load.frame(dt, strain > .5 ? 4 * strain : .4); crank.frame(dt); } };
}
// The starting handle. It is taken hold of and turned once round, or pressed, and then it swings by itself.
function createCrank(root, cb = {}) {
  const spokes = [0, 72, 144, 216, 288].map(d => `<path d="M80 80V24" transform="rotate(${d} 80 80)"/>`).join(''), bolts = [45, 135, 225, 315].map(d => `<circle cx="80" cy="3" r="2.6" transform="rotate(${d} 80 80)"/>`).join('');
  const face = svg(`<svg viewBox="-2 -2 164 176" aria-hidden="true"><defs><linearGradient id="crank-iron" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#87a096"/><stop offset="1" stop-color="#2f4640"/></linearGradient><linearGradient id="crank-grip" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c98f55"/><stop offset=".45" stop-color="#a4682f"/><stop offset="1" stop-color="#5d3512"/></linearGradient></defs>
    <circle cx="80" cy="80" r="80" fill="#182320"/><circle cx="80" cy="80" r="78" fill="url(#crank-iron)"/><circle cx="80" cy="80" r="70" fill="#141d1b"/><g fill="#c9cdc2">${bolts}</g>
    <g class="crank-turns"><circle cx="80" cy="80" r="59" fill="none" stroke="#7a2f20" stroke-width="13"/><circle cx="80" cy="80" r="64" fill="none" stroke="#a8503a" stroke-width="2"/><g stroke="#7a2f20" stroke-width="7">${spokes}</g><circle cx="80" cy="80" r="17" fill="#5f2417"/>
      <path d="M70 82L74 150H86L90 82A10 10 0 0 0 70 82z" fill="#aab3ae" stroke="#2a3330" stroke-width="1.5"/><path d="M76 86L78 148" stroke="#f2f3ec" stroke-width="2.4"/><circle cx="80" cy="80" r="9" fill="#c39a4e" stroke="#4a3511" stroke-width="1.5"/>
      <circle cx="80" cy="150" r="17" fill="url(#crank-grip)" stroke="#3a1f0a" stroke-width="1.5"/><circle cx="80" cy="150" r="6" fill="#c39a4e" stroke="#4a3511" stroke-width="1.2"/></g></svg>`);
  const arm = face.querySelector('.crank-turns'); let shown = false, reduced = false, a = 0, v = 0, mode = 'rest', from = 0, hand = null, dragged = false, tick = 0, last = '';
  const el = btn('restart', h('span', { class: 'crank' }, face), e => { if (dragged && e.detail) { dragged = false; return; } swing(); }, { hidden: true, title: 'Take the handle and turn it round, or press it' }); el.append(h('span', { class: 'restart-name' }, 'Start the generator')); root.append(el);
  const fire = () => { mode = 'coast'; if (cb.sfx) cb.sfx('switch'); if (cb.onRestart) cb.onRestart(); };
  function swing() { if (mode === 'swing' || el.disabled) return; if (reduced) return fire(); mode = 'swing'; from = a; v = 120; }
  const angle = e => { const r = arm.ownerSVGElement.getBoundingClientRect(), k = r.width / 164; return Math.atan2(e.clientY - r.top - 82 * k, e.clientX - r.left - 82 * k) * 180 / Math.PI; };
  el.addEventListener('pointerdown', e => { dragged = false; if (e.button || hand || el.disabled || mode === 'swing') return; hand = { id: e.pointerId, at: angle(e), turned: 0 }; mode = 'hand'; try { el.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ } });
  el.addEventListener('pointermove', e => { if (!hand || e.pointerId !== hand.id) return; const n = angle(e); let d = n - hand.at; d -= Math.round(d / 360) * 360; hand.at = n; hand.turned += d; a += d; if (Math.abs(hand.turned) > 10) dragged = true; if (Math.abs(hand.turned) >= 330) { v = 500 * Math.sign(hand.turned); hand = null; fire(); } });
  const drop = e => { if (!hand || e.pointerId !== hand.id) return; hand = null; if (mode === 'hand') mode = 'rest'; }; for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, drop);
  return {
    show(b) { if (shown === !!b) return; shown = !!b; el.hidden = !b; root.classList.toggle('can-restart', shown); a = v = 0; mode = 'rest'; hand = null; }, enable(b) { el.disabled = !b; if (!b) hand = null; }, setReducedMotion(b) { reduced = b; },
    frame(dt) {
      if (!shown) return; dt = Math.min(dt, .1);
      if (mode === 'swing') { v += 1500 * dt; a += v * dt; if (a - from >= 360) fire(); }
      else if (mode === 'coast') { a += v * dt; v *= Math.exp(-dt * 2.4); if (Math.abs(v) < 70) mode = 'rest'; }
      else if (mode === 'rest') { const to = Math.round(a / 360) * 360; a = Math.abs(a - to) < .2 ? (a = 0) : to + (a - to) * Math.exp(-dt * 6); }   // its own weight takes it back to the bottom
      const n = Math.floor(a / 60); if (n !== tick) { tick = n; if (mode !== 'rest' && cb.sfx) cb.sfx('switch'); }
      const t = a.toFixed(1); if (t !== last) { last = t; arm.setAttribute('transform', `rotate(${t} 80 80)`); }
    },
  };
}

// ================================================================ the pages before, between and after
export function createScreens(root, cb = {}) {
  let stop = null, back = null, reduced = false;
  const host = h('div', { class: 'screens' }); root.append(host);
  function put(cls, label, ...kids) { clear(false); back = document.activeElement; const s = h('div', { class: `screen ${cls}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': label, tabIndex: -1 }, kids); host.append(s); if (cb.onScreen) cb.onScreen(true); if (window.self === window.top || !navigator.userActivation || navigator.userActivation.hasBeenActive) (s.querySelector('[data-first]') || s).focus({ preventScroll: true });   // a page in a frame may not take the focus unasked
    return s; }
  function clear(refocus = true) { if (stop) stop(); stop = null; const had = host.children.length; host.textContent = ''; if (had && cb.onScreen) cb.onScreen(false); if (refocus && back && back.isConnected) back.focus({ preventScroll: true }); }
  host.addEventListener('keydown', e => { if (e.key !== 'Tab') return; const f = [...(host.lastElementChild || host).querySelectorAll('button,input,select,[tabindex="0"]')].filter(x => x.offsetParent && !x.disabled); if (!f.length) return; const i = f.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); } });
  // A canvas that is drawn by a pen over `secs`, and drawn whole on resize or when motion is reduced.
  function pen(canvas, secs, paint) {
    let raf = 0, t0 = 0, u = reduced ? 1 : 0; const go = () => { const r = canvas.parentElement; if (r && r.clientWidth) { const w = r.clientWidth, ht = r.clientHeight; paint(fit(canvas, w, ht), w, ht, u); } };
    const step = t => { t0 = t0 || t; u = Math.min(1, (t - t0) / 1000 / secs); go(); if (u < 1) raf = requestAnimationFrame(step); };
    const ro = new ResizeObserver(go); ro.observe(canvas.parentElement); if (u < 1) raf = requestAnimationFrame(step); document.fonts && document.fonts.ready.then(go); return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }
  function title({ canContinue = false, night = null, ended = false, last = false, kept = true } = {}) {
    canContinue = canContinue || ended;
    const c = h('canvas', { 'aria-hidden': 'true' }), act = k => () => cb.onTitle && cb.onTitle(k);
    const fresh = btn(canContinue ? 'btn-plate big' : 'btn-key big', canContinue ? 'Begin again' : 'Take the watch', () => (canContinue ? doubt() : act('new')()), canContinue ? {} : { 'data-first': '' });
    // Asked properly, and not to be answered by the second half of a double click.
    function doubt() {
      const row = fresh.parentElement, was = [...row.childNodes], asked = performance.now(), keep = btn('btn-key big', 'Keep it', () => { row.replaceChildren(...was); fresh.focus(); });
      row.replaceChildren(h('p', { class: 'title-ask', role: 'status' }, 'Begin again from the first night, and lose the old notebook?'), keep, btn('btn-plate big', 'Begin again', e => { if (e.detail > 1 || performance.now() - asked < 700) return keep.focus(); act('new')(); })); keep.focus();
    }
    put('title', 'Undersong', h('div', { class: 'title-head' }, h('p', { class: 'title-plate' }, 'Station Skarv', h('span', {}, 'Hydrophone post')), h('h1', {}, 'Undersong'), h('p', { class: 'title-foot' }, 'Seven nights. Headphones help, but everything that is sung is also written down.' + (kept ? '' : ' This page cannot keep your place, so leave it open until you are done.')),
      h('div', { class: 'title-keys' }, canContinue ? btn('btn-key big', ended ? 'Read the last page again' : night ? `Go back to night ${night}` : 'Go back to the watch', act('continue'), { 'data-first': '' }) : null, ended && last ? btn('btn-plate big', 'Sit the last hour again', act('last')) : null, fresh, btn('btn-plate big', 'Settings', act('settings')))), h('div', { class: 'title-paper' }, c));
    stop = pen(c, 9, (g, w, ht, u) => { // an unbroken song across the whole sheet, half of it left open
      const phone = w < 620, px = phone ? w / 5.8 : w / 10.4, x = phone ? 14 : w * .06, bh = ht - 52; drawSentence(g, { words: phone ? ['BIG', 'HOLD', 'SOUND'] : ['BIG', 'COME', 'HOLD', 'SOUND', 'ME', 'WARM'], register: 'low', open: true }, x, 26 - bh * 2, w - x - 8, bh * 3, { bands: false, reveal: u, pps: px, foot: 0, ink: INK.deep });
    });
  }
  function night({ night: n, title: t = '', date = '', note = '', button = 'Begin the watch' }) {
    return new Promise(done => { const go = () => { clear(); done(); }; put('nightcard', `Night ${n}. ${t}`, h('div', { class: 'card' }, h('p', { class: 'card-no' }, `Night ${n} of 7`), h('h1', {}, t), date ? h('p', { class: 'card-date' }, date) : null, note ? h('p', { class: 'card-note' }, note) : null, h('div', { class: 'card-tally', 'aria-hidden': 'true' }, [1, 2, 3, 4, 5, 6, 7].map(i => h('i', { class: i < n ? 'gone' : i === n ? 'now' : '' }))), btn('btn-key big', button, go, { 'data-first': '' }))); });
  }
  function settings(values, onChange) {
    if (host.querySelector('.settings')) return; const s = { ...DEFAULT_SETTINGS, ...values }, was = host.lastElementChild, focus = document.activeElement, up = () => onChange && onChange({ ...s });
    const slide = (k, label) => { const out = h('output', {}, Math.round(s[k] * 100)); return h('label', { class: 'set-row' }, h('span', {}, label), h('input', { type: 'range', min: '0', max: '100', step: '5', value: String(Math.round(s[k] * 100)), oninput: e => { s[k] = e.target.value / 100; out.textContent = e.target.value; up(); } }), out); };
    const speed = h('fieldset', { class: 'set-speed' }, h('legend', {}, 'Text speed'), [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast'], ['instant', 'All at once']].map(([v, t]) => h('label', {}, h('input', { type: 'radio', name: 'tspeed', checked: s.textSpeed === v, onchange: () => { s.textSpeed = v; up(); } }), h('span', {}, t))));
    const keys = [['Space', 'Continue'], ['C', 'Continue, wherever you are'], ['1 2 3', 'Low, middle, high'], ['O', 'Leave it open'], ['H', 'Hear it first'], ['Backspace', 'Undo'], ['Ctrl Enter', 'Send'], ['P', 'Go to the paper'], ['R', 'Play the last song again'], ['N', 'Notebook'], ['W', 'Look out of the window'], ['Esc', 'Close']];
    const close = () => { panel.remove(); if (was) was.inert = false; if (cb.onScreen && !host.children.length) cb.onScreen(false); if (focus && focus.isConnected) focus.focus(); };
    const panel = h('div', { class: 'screen settings', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Settings', tabIndex: -1, onkeydown: e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } } }, h('div', { class: 'card card-steel' }, h('h1', {}, 'Settings'), slide('master', 'Everything'), slide('song', 'Song'), slide('room', 'Room and weather'), speed,
      h('label', { class: 'set-check' }, h('input', { type: 'checkbox', checked: s.reducedMotion ?? reduced, onchange: e => { s.reducedMotion = e.target.checked; reduced = s.reducedMotion; up(); } }), h('span', {}, 'Less movement')), h('details', { class: 'set-keys' }, h('summary', {}, 'Keys'), h('dl', {}, keys.map(([k, t]) => h('div', {}, h('dt', {}, k), h('dd', {}, t))))), btn('btn-key big', 'Done', close, { 'data-first': '' })));
    panel._close = close; if (was) was.inert = true; host.append(panel); if (!was && cb.onScreen) cb.onScreen(true); panel.querySelector('input').focus(); return { close };
  }
  /** Somebody has sat down to the same notebook in another window. */
  function away() {
    return new Promise(done => { put('nightcard elsewhere', 'The watch is being kept in another window', h('div', { class: 'card' }, h('h1', {}, 'The watch is being kept in another window'), h('p', { class: 'card-note' }, 'There is one notebook, and it is open there. Nothing in it has been lost.'), btn('btn-key big', 'Take it back here', done, { 'data-first': '' }))); });
  }
  function ending({ title: t = '', epilogue = '', sentence = null, glosses = {}, right = false, button = 'The last page' } = {}) {
    return new Promise(done => {
      const text = (Array.isArray(epilogue) ? epilogue : String(epilogue).split(/\n+/)).filter(Boolean), c = sentence && h('canvas', { role: 'img', 'aria-label': describeSentence(sentence, glosses) });
      put('ending' + (right ? ' is-right' : ''), t || 'Afterwards', h('article', { class: 'card card-long' }, c ? h('div', { class: 'ending-song' }, c) : null, t ? h('h1', {}, t) : null, text.map(p => h('p', {}, p)), btn('btn-key big', button, () => { clear(); done(); }, { 'data-first': '' })));
      if (c) stop = pen(c, 5, (g, w, ht, u) => drawSentence(g, sentence, 12, 4, w - 24, ht - 8, { ink: INK.you, glosses, reveal: u, pps: 104, foot: 26 }));
    });
  }
  /** Only after the ending: the player's meanings beside the real ones. */
  function final({ shapes = [], glosses = null, button = 'Close the notebook' } = {}) {
    return new Promise(done => {
      const mine = id => { const s = shapes.find(x => x.id === id), g = glosses && glosses.find(x => x.id === id); return g ? { ...s, gloss: g.yours, met: g.met } : s || null; };
      const side = id => { const s = mine(id), c = h('canvas', { role: 'img', 'aria-label': describeShape(id) }); paintSlip(fit(c, 108, 66), id, 108, 66); return h('div', { class: 'pair-side' }, c, h('div', { class: 'pair-words' }, s && s.gloss ? h('p', { class: 'pair-mine' }, h('span', { class: 'sr' }, 'You wrote: '), s.gloss) : h('p', { class: 'pair-none' }, s && (s.torn || s.turned) ? 'left blank' : s && s.met !== false ? 'never kept' : 'never heard'), h('p', { class: 'pair-true' }, h('span', { class: 'sr' }, 'It meant: '), WORDS[id].gloss))); };
      const where = [['high', 'not yet'], ['mid', 'now'], ['low', 'before']].map(([r, t]) => { const c = h('canvas', { 'aria-hidden': 'true' }); drawSentence(fit(c, 132, 78), { words: ['COME'], register: r, open: false }, 6, 3, 120, 72, { foot: 0, pps: 66 }); return h('div', {}, c, h('p', { class: 'pair-true' }, `${{ high: 'High', mid: 'Middle', low: 'Low' }[r]}: ${t}`)); });
      const br = h('canvas', { 'aria-hidden': 'true' }); drawWord(fit(br, 132, 78), '~', 6, 3, 120, 72, { weight: 3 });
      put('final', 'What you wrote, and what it meant', h('article', { class: 'card card-wide' }, h('h1', {}, 'What you wrote, and what it meant'), h('p', { class: 'final-key' }, h('span', { class: 'pair-mine' }, 'Your pencil'), h('span', { class: 'pair-true' }, 'The word')), h('div', { class: 'pairs' }, ROOTS.map(r => h('section', { class: 'pair' }, side(r.id), side(r.opp)))), h('div', { class: 'final-where' }, where, h('div', {}, br, h('p', { class: 'pair-true' }, 'Left open: finish it for me'))), btn('btn-key big', button, () => { clear(); done(); })));
      host.lastChild.scrollTop = 0;
    });
  }
  return { title, night, settings, away, closeSettings() { const p = host.querySelector('.settings'); if (p) p._close(); return !!p; }, ending, final, clear, get active() { return host.children.length > 0; }, get overSea() { return !!host.querySelector('.title,.nightcard,.ending,.final'); }, setReducedMotion(v) { reduced = v; }, destroy() { host.remove(); } };
}

// ================================================================ the whole desk
const GEAR = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h9M19 7h1M4 17h3M13 17h7"/><circle cx="16" cy="7" r="2.6"/><circle cx="10" cy="17" r="2.6"/></svg>';
const BUSY = { deep: 'The pen is moving', you: 'Going out', tape: 'The tape is running', text: 'Read first', quiet: 'Listening' };

export function createDesk(root, cb = {}) {
  let settings = { ...DEFAULT_SETTINGS }, prompt = null, history = [], night = null, screenUp = false, stripSeen = false, gloss = {}, view = null;
  let strip = null, canTurn = false, busy = null, songsSung = 0; const used = { height: false, open: false, look: false, songs: false }, slim = matchMedia('(max-width: 1180px)');
  const sfx = n => cb.sfx && cb.sfx(n), windowCanvas = h('canvas', { role: 'img', 'aria-label': 'The window' }), stripCanvas = h('canvas', { class: 'strip-canvas' });
  const looker = btn('window-look', h('span', {}, 'Look out'), () => { used.look = true; look(); teach(); }, { title: 'Look out of the window (W)', 'aria-label': 'Look out of the window' });
  const digits = h('span', { class: 'clock', role: 'timer', 'aria-label': 'Clock' }), title = h('span', { class: 'bezel-title' }), sr = h('div', { class: 'sr', 'aria-live': 'polite' });
  const again = btn('btn-plate strip-again', 'Again', () => history.length && cb.onReplay && cb.onReplay(history[history.length - 1]), { title: 'Play the last song again (R)', 'aria-label': 'Play the last song again', disabled: true }), set = btn('btn-plate gear', svg(GEAR), () => openSettings(), { title: 'Settings', 'aria-label': 'Settings' });
  const frameEl = h('div', { class: 'window-frame' }, windowCanvas, looker), top = h('div', { class: 'desk-window' }, frameEl), deep = h('div', { class: 'desk-sounder' }), pool = h('div', { class: 'pool', 'aria-hidden': 'true' }), talk = h('div', { class: 'desk-talk' });
  const older = btn('btn-plate strip-older', 'Older', () => strip.pull(1), { title: 'Pull the paper back', 'aria-label': 'Pull the paper back', hidden: true }), latest = btn('btn-plate strip-latest', 'Latest', () => strip.pull(0), { title: 'Let the paper go', 'aria-label': 'Back to the latest song', hidden: true });
  const recorder = h('section', { class: 'recorder', 'aria-label': 'Strip recorder' }, h('div', { class: 'strip-well' }, stripCanvas, again, older, latest));
  const book = h('div', { class: 'desk-notebook' }), key = h('div', { class: 'desk-keyer' }), tools = h('section', { class: 'desk-tools', 'aria-label': 'Instruments' });
  const desk = h('main', { class: 'desk' }, top, deep, talk, recorder, book, key, tools, pool), said = h('p', { class: 'look-said' });
  const lookEl = h('div', { class: 'look', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Out of the window', hidden: true, onclick: () => leave() }, said, btn('btn-key look-back', 'Back to the desk', e => { e.stopPropagation(); leave(); }, { title: 'Back to the desk (W or Esc)' })), wrap = h('div', { class: 'undersong' }, desk, lookEl, sr); root.append(wrap);
  const announce = t => { sr.textContent = ''; requestAnimationFrame(() => { sr.textContent = t; }); };

  const screens = createScreens(wrap, { onTitle: k => (k === 'settings' ? openSettings() : cb.onTitle && cb.onTitle(k)), onScreen: v => { screenUp = v; if (v && looking) lookAway(); inert(); widen(); } });
  const inert = () => { desk.inert = screenUp || looking || notebook.isOpen; };
  // -- the window. It is one painting; it can fill the room, behind the pages or because somebody is looking out of it.
  let looking = false, lookDone = null, wide = false, moving = 0, shrink = 0;
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), still = () => settings.reducedMotion ?? calm.matches, repaint = () => { if (cb.onResize) cb.onResize(); };
  const inset = () => { const r = top.getBoundingClientRect(); return `inset(${Math.max(0, r.top)}px ${Math.max(0, innerWidth - r.right)}px ${Math.max(0, innerHeight - r.bottom)}px ${Math.max(0, r.left)}px round 9px)`; };
  let framing = ''; const frame_ = k => { if (k === framing) return; framing = k; if (cb.onFraming) cb.onFraming(k); };   // who is looking: 'pages', 'look' or 'desk'
  function widen() {
    const want = looking || screens.overSea; clearTimeout(shrink); if (want) frame_(screens.overSea ? 'pages' : 'look'); if (want === wide) { if (want) frameEl.classList.remove('is-closing'); return; }
    if (!want) { shrink = setTimeout(close, 60); return; }   // a page may be about to follow the last one
    wide = true; const id = ++moving, from = inset(); frameEl.classList.add('is-wide'); repaint();
    if (!still() && document.contains(frameEl) && cb.settled && cb.settled()) frameEl.animate([{ clipPath: from }, { clipPath: 'inset(0px 0px 0px 0px round 0px)' }], { duration: 620, easing: 'cubic-bezier(.35,0,.15,1)' });
    function close() {
      wide = false; frame_('desk'); const mine = ++moving, end = () => { if (mine !== moving) return; frameEl.classList.remove('is-wide', 'is-closing'); repaint(); };
      if (still()) return end(); frameEl.classList.add('is-closing');
      frameEl.animate([{ clipPath: 'inset(0px 0px 0px 0px round 0px)' }, { clipPath: inset() }], { duration: 560, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).finished.then(a => { end(); a.cancel(); }).catch(() => {});
    }
  }
  /** The window fills the room until lookAway(), or until the player has seen enough. */
  function look({ text = '' } = {}) {
    if (screenUp || notebook.isOpen) return Promise.resolve(); caption(text); if (looking) return Promise.resolve();
    looking = true; lookEl.hidden = false; for (const a of frameEl.getAnimations()) a.cancel(); inert(); widen(); lookEl.lastChild.focus({ preventScroll: true }); return new Promise(r => { lookDone = r; });
  }
  function lookAway() { if (!looking) return; looking = false; lookEl.hidden = true; inert(); widen(); if (!screenUp) (lookFrom && lookFrom.isConnected ? lookFrom : looker).focus({ preventScroll: true }); if (lookDone) lookDone(); lookDone = null; }
  const leave = () => { lookAway(); if (cb.onLookAway) cb.onLookAway(); };
  function caption(t) { said.textContent = t; said.hidden = !t; }
  let lookFrom = null; wrap.addEventListener('focusout', e => { if (!lookEl.contains(e.target) && !looking) lookFrom = e.target === looker ? null : e.target; });
  const teletype = createTeletype(talk, { head: h('header', { class: 'tt-head' }, digits, title, set), onSay: l => { if (looking) caption(l.text); }, onAdvance: () => cb.onAdvance && cb.onAdvance(), onHint: () => cb.onHint && cb.onHint(), onWait: () => cb.onWait && cb.onWait(), sfx });
  const keyer = createKeyer(key, { onSend: s => (cb.onSing ? cb.onSing(s) : undefined), onHear: s => cb.onHear && cb.onHear(s), onPicked: () => sfx('pen'), onGloss: (id, text) => writeGloss(id, text), onTurn: (id, from) => notebook.turnOver(id, { from }),
    onChange: s => { if (!strip) return; strip.setAim(s.words.length || prompt === 'reply' ? s.register : null); if (s.words.length && s.register !== 'mid') used.height = true; if (s.words.length && s.open) used.open = true; teach(); } });
  function writeGloss(id, text) { notebook.write(id, text); }
  const notebook = createNotebook(book, { overlayRoot: wrap, onTear: id => cb.onTear && cb.onTear(id), onUse: id => { keyer.hold(id); if (keyer.add(id)) sfx('pen'); if (notebook.isOpen) announce('Added to the keyer.'); }, onTurn: id => cb.onTurn && cb.onTurn(id), onTurned: id => keyer.hold(id), onReplay: e => cb.onReplay && cb.onReplay(e), sfx, announce,
    onGloss: (id, text) => { gloss[id] = text; strip.setGlosses(gloss); keyer.setKept(notebook.kept, canTurn); keyer.setGlosses(gloss); if (cb.onGloss) cb.onGloss(id, text); teach(); }, onPage: k => { if (k === 'songs') { used.songs = true; teach(); } }, onOpen: k => { if (looking) lookAway(); inert(); if (cb.onNotebook) cb.onNotebook(k); }, onClose: () => inert() });
  strip = createStrip(stripCanvas, { clock: () => digits.dataset.t, onPick: id => (slim.matches ? keyer.write(id) : notebook.focusShape(id)), onTear: (id, info) => { sfx('tear'); if (cb.onTear) cb.onTear(id); notebook.receive(id, info); keyer.hold(id); } });
  const sounder = createSounder(deep), hum = createDials(tools, { onRestart: () => cb.onRestart && cb.onRestart(), sfx }), winch = createWinch(tools, { onWinch: i => cb.onWinch && cb.onWinch(i), onLamp: v => cb.onLamp && cb.onLamp(v), sfx });

  function setClock(t) { t = t || '--:--'; if (digits.dataset.t === t) return; digits.dataset.t = t; digits.setAttribute('aria-label', `Clock, ${t}`); digits.textContent = ''; for (const c of t) digits.append(h('span', { class: c === ':' ? 'colon' : 'digit', 'aria-hidden': 'true' }, c)); }
  function applySettings(s) { settings = { ...settings, ...s }; const r = still(); wrap.classList.toggle('reduced', r); for (const m of [strip, notebook, teletype, sounder, hum, screens]) m.setReducedMotion(r); teletype.setSpeed(settings.textSpeed); }
  function openSettings() { screens.settings(settings, s => { applySettings(s); if (cb.onSettings) cb.onSettings({ ...settings }); }); }
  /** A kind, or the whole prompt { kind, note, want, wait }. */
  function setPrompt(p) {
    const o = p && p.kind ? p : { kind: p }, k = prompt = o.kind, tearing = k === 'act' && (o.want === 'tear' || o.want === 'turn');
    teletype.setWaiting(k === 'advance'); teletype.setNote(o.note); teletype.setCanWait(k === 'advance' || k === 'end' ? false : o.wait); want = k === 'act' ? o.want : null; if (k === 'advance' || k === 'end') teletype.setHints(null);
    const at = k === 'advance' ? 'read' : k === 'reply' ? 'sing' : tearing ? (o.want === 'turn' ? 'book' : 'tear') : k === 'act' ? 'tools' : 'none'; if (k) busy = null;
    keyer.setTurn(k === 'reply', k === 'reply' ? 'Your turn' : k === 'advance' ? 'Read on first' : tearing ? 'The paper first' : k === 'act' ? (o.want === 'restart' ? 'No power' : 'The winch first') : BUSY[busy] || 'One moment');
    strip.setCall(at === 'tear' || at === 'sing' && !notebook.kept.length); strip.setAim(k === 'reply' || keyer.sentence.words.length ? keyer.sentence.register : null);
    const was = desk.dataset.turn; desk.dataset.turn = at; if (k && was !== at && slim.matches && !screenUp && !looking) bringUp({ read: talk, sing: key, tear: recorder, book, tools }[at]);
    teach();
  }
  /** What is going on while nothing can be done: 'deep', 'you' or 'tape' while a song is drawn, 'text' while somebody writes. */
  function setBusy(what) { busy = what; keyer.setSounding(what === 'deep' || what === 'you' || what === 'tape'); if (!prompt) keyer.setTurn(false, BUSY[what] || 'One moment'); if (looking && (what === 'deep' || what === 'you' || what === 'tape')) caption('Behind you, the pen is moving.'); }
  function bringUp(el) { const f = document.activeElement; if (!el || (f && f.matches('input[type=text],textarea'))) return; requestAnimationFrame(() => el.scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' })); }

  // -- Tove labelled things for whoever came next. One label at a time, where it is needed, until it has been.
  const tape = h('p', { class: 'tape', hidden: true }); let want = null, stuck = '';
  const margin = () => (slim.matches ? key.querySelector('.picker') : book.querySelector('.nb-head'));   // beside the slips, never on them
  const LABELS = {
    go: [() => teletype.el.querySelector('.tt-bar'), 'For the next line.'],
    tear: [() => recorder.firstChild, 'Press a shape and it tears off. It is yours to keep.'],
    gloss: [margin, 'Write under it what you think it is. In pencil.'],
    pick: [margin, 'Press a shape and it goes on the keys.'],
    more: [() => recorder.firstChild, 'They all tear off. Pull the paper back for older ones.'],
    songs: [() => (slim.matches ? recorder.firstChild : margin()), 'Songs keeps every song. Tear from there too.'],
    send: [() => key.querySelector('.rail'), 'Then Send. It goes down the leg.'],
    height: [() => key.querySelector('.rail'), 'These move it up or down.'],
    open: [() => key.querySelector('.rail'), 'Open, it ends on a held breath.'],
    turn: [margin, 'The small key holds a slip up to the lamp.'],
    winch: [() => winch.el, 'Press one: it goes down. Press again: up.'],
    lamp: [() => winch.el, 'The lamp has its own switch.'],
    look: [() => frameEl, 'Press the glass to look out properly.'],
  };
  let told = 0;   // how many times the player has been told, in passing, where the old songs are
  function lesson() {
    const kept = (view && view.shapes || []).filter(s => s.torn || s.turned), pencil = Object.values(gloss).some(Boolean), on = keyer.sentence.words.length, turned = (view && view.shapes || []).some(s => s.turned);
    if (!prompt || screenUp) return ''; if (prompt === 'act') return want === 'tear' ? 'tear' : want === 'turn' ? 'turn' : want === 'lamp' && night <= 2 ? 'lamp' : want === 'winch' && night <= 2 ? 'winch' : '';
    if (prompt === 'advance') return night === 1 && !history.length && teletype.count < 4 ? 'go' : kept.length && !pencil && songsSung < 2 ? 'gloss' : night === 1 && songsSung && !used.songs && told < 6 ? 'songs' : '';
    if (prompt !== 'reply') return ''; if (!kept.length) return 'tear';
    if (on) return !songsSung ? 'send' : !used.height && songsSung < 4 ? 'height' : used.height && !used.open && songsSung < 7 ? 'open' : '';
    const loose = (view && view.shapes || []).some(s => s.heard && !s.torn && !s.turned);
    return !songsSung ? 'pick' : kept.length < 3 && loose && night === 1 ? 'more' : !pencil && songsSung < 3 ? 'gloss' : night === 1 && !used.songs && told < 6 ? 'songs' : canTurn && !turned ? 'turn' : !used.look && songsSung > 1 && night <= 2 ? 'look' : '';
  }
  function teach() {
    const k = lesson(); if (k === 'songs' && stuck !== k) told++; if (k === stuck && (!k || tape.isConnected)) return; stuck = k; tape.hidden = !k; if (!k) return tape.remove();
    const [host, text] = LABELS[k]; tape.className = `tape tape-${k}`; tape.textContent = text; const at = host(); if (at) at.append(tape);
  }
  function setView(v) {
    view = { ...view, ...v }; if (v.clock) setClock(v.clock); if (v.night != null) { night = v.night; notebook.setNight(v.night); title.replaceChildren(`Night ${v.night}`, v.title ? h('span', {}, `. ${v.title}`) : ''); }
    if ('canTurn' in v) { canTurn = v.canTurn; notebook.setCanTurn(canTurn); }
    if (v.shapes) { gloss = Object.fromEntries(v.shapes.filter(s => s.gloss).map(s => [s.id, s.gloss])); notebook.setShapes(v.shapes); strip.setTorn(v.shapes.filter(s => s.torn || s.turned).map(s => s.id)); strip.setGlosses(gloss); keyer.setKept(notebook.kept, canTurn); keyer.setGlosses(gloss); }
    if (v.history) { history = v.history; const mine = history.filter(e => e.from === 'you'); songsSung = mine.length; if (mine.some(e => e.sentence.register !== 'mid')) used.height = true; if (mine.some(e => e.sentence.open)) used.open = true; notebook.setHistory(history); again.disabled = !history.length; if (!stripSeen) { stripSeen = true; strip.history(history); } }
    if (v.logPages) notebook.setLogPages(v.logPages); if (v.wires) notebook.setWires(v.wires); if ('winch' in v) winch.set(v.winch); if (v.echoes) sounder.set(v.echoes.map(e => (e.kind === 'still' ? { label: 'rock', ...e } : e)));   // somebody wrote that on the chart, in pencil, long ago
    if ('hintsLeft' in v) teletype.setHints(v.hintsLeft);
    if (v.scene && v.scene.hum != null) { hum.setHum(v.scene.hum); strip.setHum(v.scene.hum); } if (v.scene && v.scene.strain != null) hum.setStrain(v.scene.strain); if ('canSing' in v) keyer.setEnabled(v.canSing); if ('canRestart' in v) hum.setRestart(v.canRestart); if ('prompt' in v) setPrompt(v.prompt); else teach();
  }
  function resize() { if (!strip) return; strip.resize(); sounder.resize(); keyer.resize(); if (cb.onResize) cb.onResize(); }
  const ro = new ResizeObserver(() => resize()); ro.observe(stripCanvas.parentElement); ro.observe(tools); ro.observe(deep); ro.observe(top);
  function keydown(e) {
    // Escape shuts whatever is open, wherever the focus has got to.
    if (e.key === 'Escape' && !e.defaultPrevented) { if (screens.closeSettings()) { e.preventDefault(); return; } if (!screenUp && notebook.isOpen) { e.preventDefault(); notebook.close(); return; } }
    if (e.repeat && [' ', 'Enter', 'c'].includes(e.key) && !(e.target.matches && e.target.matches('input,textarea'))) { e.preventDefault(); return; }
    if (looking && !e.altKey && !e.metaKey && !e.ctrlKey) { const k = e.key.toLowerCase(); if (k === 'escape' || k === 'w') { e.preventDefault(); leave(); } else if (k === ' ' || k === 'enter' || k === 'c') { if (e.target.closest('.look-back') && k !== 'c') return; e.preventDefault(); if (cb.onLookNext && cb.onLookNext()) return; leave(); } return; }
    if (screenUp || notebook.isOpen || e.altKey || e.metaKey) return; const el = e.target, typing = el.matches && el.matches('input:not([type=radio]),textarea,select'), button = el.closest && el.closest('button,summary,a');
    if (e.ctrlKey) { if (e.key === 'Enter') { e.preventDefault(); keyer.submit(); } return; } if (typing) return;
    const k = e.key.toLowerCase(), on = { 1: () => pick('low'), 2: () => pick('mid'), 3: () => pick('high'), o: () => keyer.toggleOpen(), h: () => keyer.hear(), n: () => notebook.open('shapes'), r: () => again.click(), p: () => strip.focus(), c: () => teletype.press(), w: () => looker.click(), backspace: () => keyer.undo() };
    if ((k === ' ' || k === 'enter') && !button) { if (el.type === 'radio') return; e.preventDefault(); teletype.press(); return; } if (on[k]) { e.preventDefault(); on[k](); }
  }
  const pick = r => { const o = ['high', 'mid', 'low']; keyer.register(-9); keyer.register(o.indexOf(r)); };
  document.addEventListener('keydown', keydown); setClock(null); applySettings({}); setPrompt(null);
  const motion = () => { applySettings({}); if (cb.onMotion) cb.onMotion(still()); }; calm.addEventListener('change', motion);

  return {
    el: wrap, look: o => { used.look = true; return look(o); }, lookAway, setBusy, get looking() { return looking; }, windowCanvas, stripCanvas, strip, notebook, keyer, teletype, sounder, winch, hum, screens, setView, setClock, setPrompt, applySettings, openSettings, announce, resize,
    get settings() { return { ...settings }; }, /** Whether things should keep still. */ get still() { return still(); }, askSkip(v) { teletype.setAsk(v); if (looking) caption(v ? 'Behind you, the pen is moving. Press again to skip it.' : ''); }, say(line) { if (line.who === 'anders') notebook.addWire({ ...line, night, clock: digits.dataset.t }); return teletype.say(line); },
    /** Draws a song on the paper and tells a screen reader what was drawn. */
    song(sentence, from, { clock = digits.dataset.t } = {}) { const c = strip.draw(sentence, { from, clock, night }); return { progress: c.progress, done() { c.done(); announce(`${{ you: 'You', deep: 'From below', tape: 'From the tape' }[from] || ''}. ${describeSentence(sentence, gloss)}`); } }; },
    describeWindow(t) { windowCanvas.setAttribute('aria-label', t); }, setGenerator({ canRestart }) { hum.setRestart(!!canRestart); }, setCanWait: v => teletype.setCanWait(v), setCanSing: v => keyer.setEnabled(v),
    showTitle: o => screens.title(o), showNight: o => screens.night(o), showEnding: o => screens.ending({ glosses: gloss, ...o }), showFinal: o => screens.final({ shapes: (view && view.shapes) || [], glosses: view && view.ending && view.ending.glosses, ...o }), closeScreens: () => screens.clear(), showAway: () => screens.away(),
    /** For scene and sounder events played one by one, between views. */
    setScene(s) { setView({ scene: s }); }, setEchoes(e) { setView({ echoes: e }); },
    frame(dt) { if (dt > 4) dt /= 1000; strip.frame(dt); const o = strip.busy || !strip.older, l = !strip.away; if (older.hidden !== o) older.hidden = o; if (latest.hidden !== l) latest.hidden = l; sounder.frame(dt); hum.frame(dt); },
    /** Says which button is playing something back, so that it can be pressed again to stop. */
    setHearing(what, id) { notebook.setHearing(what === 'strip' ? id : null); again.textContent = what === 'strip' ? 'Stop' : 'Again'; keyer.setHearing(what === 'keyer'); },
    /** Clears the desk for a different game. */
    reset() { lookAway(); stripSeen = false; busy = null; songsSung = 0; Object.assign(used, { height: false, open: false, look: false, songs: false }); told = 0; hum.reset(); winch.set({ item: null, lampOn: false }); keyer.setSounding(false); teletype.setAsk(false); history = []; view = null; gloss = {}; teletype.clear(); keyer.clear(); keyer.register(-9); keyer.register(1); setPrompt(null); },
    destroy() { ro.disconnect(); calm.removeEventListener('change', motion); document.removeEventListener('keydown', keydown); strip.destroy(); notebook.destroy(); wrap.remove(); },
  };
}
