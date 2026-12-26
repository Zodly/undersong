// The notebook. The page lying open on the desk holds the slips; the whole book lifts up for old songs, the log and the wires.
import { describeShape, describeSentence, drawSentence, drawWord, paintSlip, fit, timeline, INK } from './strip.js';
import { mirror } from '../core/lexicon.js';

export const h = (tag, props = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'class') el.className = v;
    else if (k in el && k !== 'list' && !k.startsWith('aria')) el[k] = v; else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(c => c != null && c !== false)); return el;
};
const wait = ms => new Promise(r => setTimeout(r, ms));
const svg = s => { const t = document.createElement('template'); t.innerHTML = s; return t.content.firstChild; };
const TURN = () => svg('<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h18" stroke-dasharray="2.4 2.8"/><path d="M6 8.5V4h12v4.5M6 15.5V20h12v-4.5"/></svg>');
const FIND = () => svg('<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/></svg>');
const SORTS = [['heard', 'As they came'], ['pairs', 'Both sides together'], ['blank', 'Unwritten first'], ['az', 'By my meanings']];
const TABS = [['shapes', 'Shapes'], ['songs', 'Songs'], ['log', "Tove's log"], ['wires', 'Wires']];
const FROM = { deep: 'from below', you: 'from the station', tape: 'from the tape' };

export function createNotebook(root, cb = {}) {
  const overlay = cb.overlayRoot || document.body;
  let shapes = [], history = [], pages = [], wires = [], gloss = {}, sort = 'heard', reduced = false;
  let tab = 'shapes', isOpen = false, only = null, night = null, pageNo = 0, returnTo = null, hidden = new Set(), turning = null, hearing = null;
  const slips = { tray: new Map(), book: new Map() };
  const narrow = matchMedia('(max-width: 1180px)');   // the same width as in style.css: there the page grows and the window scrolls
  let size = { w: 112, h: 62, tab: 27, cols: 4 };

  // ------------------------------------------------------------ the page on the desk
  let page; const list = h('ul', { class: 'slips' }), empty = h('p', { class: 'nb-empty' }, 'Nothing in the notebook yet. When something is on the paper, tear a shape off and it will be kept here.');
  const sorter = () => h('label', { class: 'nb-sort' }, h('span', {}, 'Sort'), h('select', { onchange: e => { sort = e.target.value; root.querySelectorAll('select').forEach(sync); book.querySelectorAll('.nb-sort select').forEach(sync); layout(); } }, SORTS.map(([v, t]) => h('option', { value: v }, t))));
  const sync = s => { s.value = sort; };
  const tray = h('section', { class: 'notebook', 'aria-label': 'Notebook' },
    h('header', { class: 'nb-head' }, h('h2', { class: 'sr' }, 'Notebook'), sorter(),
      h('div', { class: 'nb-tabs' }, TABS.slice(1).map(([k, t]) => h('button', { type: 'button', class: `nb-tab tab-${k}`, onclick: e => open(k, { from: e.currentTarget }) }, t)),
        h('button', { type: 'button', class: 'nb-tab tab-open', 'aria-label': 'Open the notebook', title: 'Open the notebook (N)', onclick: e => open('shapes', { from: e.currentTarget }) }, 'Notebook'))),
    page = h('div', { class: 'nb-page' }, empty, list));
  root.append(tray);

  // ------------------------------------------------------------ the whole book
  const body = h('div', { class: 'book-body', role: 'tabpanel', tabIndex: -1 });
  const tabs = TABS.map(([k, t]) => h('button', { type: 'button', role: 'tab', class: `book-tab tab-${k}`, id: `book-tab-${k}`, onclick: () => show(k) }, t));
  const book = h('div', { class: 'veil', hidden: true, onpointerdown: e => { if (e.target === book) close(); }, onkeydown: trap },
    h('div', { class: 'book', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Notebook' },
      h('div', { class: 'book-tabs', role: 'tablist', onkeydown: e => {
        const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; const i = (TABS.findIndex(t => t[0] === tab) + d + TABS.length) % TABS.length; show(TABS[i][0]); tabs[i].focus();
      } }, tabs, h('button', { type: 'button', class: 'book-close', onclick: () => close() }, 'Close')), body));
  overlay.append(book);
  function trap(e) {
    if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
    if (handed && (e.key === ' ' || e.key === 'Enter' || e.key.toLowerCase() === 'c') && !e.target.closest('button,input')) { // a page put in the hand is read to its end, then put down, with the key that goes on everywhere else
      e.preventDefault(); if (e.repeat) return; const more = body.scrollHeight - body.clientHeight - body.scrollTop; if (more > 12) body.scrollBy({ top: body.clientHeight - 60, behavior: reduced ? 'auto' : 'smooth' }); else close(); return;
    }
    if (e.key !== 'Tab') return;
    const f = [...book.querySelectorAll('button,input,select,textarea,[tabindex="0"]')].filter(x => x.tabIndex >= 0 && x.offsetParent); if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  }

  // ------------------------------------------------------------ slips
  const kept = () => shapes.filter(s => s.torn || s.turned);
  function ordered() {
    const a = kept();
    if (sort === 'pairs') { const out = [], seen = new Set(); for (const s of a) { if (seen.has(s.id)) continue; seen.add(s.id); out.push(s); const m = a.find(x => x.id === mirror(s.id)); if (m) { seen.add(m.id); out.push(m); } } return out; }
    if (sort === 'blank') return [...a.filter(s => !gloss[s.id]), ...a.filter(s => gloss[s.id])];
    if (sort === 'az') return [...a].sort((p, q) => (gloss[p.id] || '\uffff').localeCompare(gloss[q.id] || '\uffff'));
    return a;
  }
  const songsWith = id => history.filter(e => e.sentence.words.includes(id)).length;
  function slip(id, big) {
    const c = h('canvas', { 'aria-hidden': 'true' });
    const use = h('button', { type: 'button', class: 'slip-use', onclick: () => cb.onUse && cb.onUse(id) }, c);
    const input = h('input', { type: 'text', class: 'slip-gloss', maxLength: 48, placeholder: 'means…', autocomplete: 'off', spellcheck: false,
      oninput: e => { gloss[id] = e.target.value; for (const m of Object.values(slips)) { const o = m.get(id); if (o && o.input !== e.target) o.input.value = e.target.value; } relabel(); cb.onGloss && cb.onGloss(id, e.target.value); },
      onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); use.focus(); } e.key !== 'Escape' && e.stopPropagation(); } });
    const turn = h('button', { type: 'button', class: 'slip-turn', title: 'Turn it over', onclick: () => turnOver(id) }, TURN());
    const find = big && h('button', { type: 'button', class: 'slip-find', onclick: () => { only = id; show('songs'); body.focus(); } }, FIND(), h('span', {}));
    const el = h('li', { class: 'slip' }, use, turn, input, find);
    const paint = () => { const [w, ht, tab] = big ? [166, 96, 34] : [size.w, size.h, tray.classList.contains('no-turning') ? 0 : size.tab]; paintSlip(fit(c, w, ht), id, w, ht, { tab }); }; paint();
    return { el, use, input, turn, find, paint };
  }
  // Every slip that has been kept lies on the open page at once. The page is ruled for so many; when it is full the slips are laid
  // closer, a few times in the whole game and not at every new one.
  function arrange(n) {
    const W = list.clientWidth || page.clientWidth - 22, H = page.clientHeight - 18, gx = 7, foot = 26; if (W < 60) return;
    let best = null;
    if (narrow.matches) { const cols = Math.max(2, Math.floor((W + gx) / 122)), w = Math.min(150, Math.floor((W - gx * (cols - 1)) / cols)); best = { w, h: Math.round(w * .54), tab: 44, cols }; }
    else {
      const cap = [4, 8, 12, 18, 24].find(c => c >= n) || n;
      for (let cols = 2; cols <= Math.min(12, cap); cols++) {
        const rows = Math.ceil(cap / cols), ht = Math.min(104, Math.floor((H - 5 * (rows - 1)) / rows - foot)), w = Math.min(Math.floor((W - gx * (cols - 1)) / cols), Math.round(ht * 2.15), 190), h2 = Math.min(ht, Math.round(w * .62));
        if (h2 > 20 && (!best || w * h2 > best.w * best.h * 1.03)) best = { w, h: h2, tab: Math.round(Math.max(24, Math.min(34, w * .25))), cols };
      }
    }
    if (!best) return; const same = ['w', 'h', 'tab', 'cols'].every(k => best[k] === size[k]); size = best;
    list.style.setProperty('--cols', size.cols); list.style.setProperty('--slip', size.w + 'px'); list.style.setProperty('--slip-h', size.h + 'px'); list.style.setProperty('--slip-tab', size.tab + 'px');
    if (!same) for (const s of slips.tray.values()) s.paint();
  }
  if (window.ResizeObserver) new ResizeObserver(() => arrange(kept().length)).observe(page);
  function relabel() {
    for (const [where, m] of Object.entries(slips)) for (const [id, s] of m) {
      const d = describeShape(id), g = gloss[id];
      s.use.setAttribute('aria-label', `Put on the keyer: ${d}.${g ? ` You wrote: ${g}.` : ' No meaning written.'}`); s.use.title = 'Put it on the keyer';
      s.input.setAttribute('aria-label', `Your meaning for the shape: ${d}`); s.turn.setAttribute('aria-label', `Turn over: ${d}`);
      if (where === 'book') { const n = songsWith(id); s.find.lastChild.textContent = n === 1 ? 'in 1 song' : `in ${n} songs`; s.find.setAttribute('aria-label', `Show the ${n} songs with this shape: ${d}`); s.find.disabled = !n; }
    }
  }
  function layout() {
    const order = ordered(); empty.hidden = order.length > 0; arrange(order.length);
    for (const [where, m] of Object.entries(slips)) {
      const ul = where === 'tray' ? list : bookList; if (where === 'book' && !(isOpen && tab === 'shapes')) continue;
      for (const [id, s] of m) if (!order.some(o => o.id === id)) { s.el.remove(); m.delete(id); }
      const focus = document.activeElement;
      order.forEach((o, i) => {
        if (!m.has(o.id)) m.set(o.id, slip(o.id, where === 'book'));
        const s = m.get(o.id); if (ul.children[i] !== s.el) ul.insertBefore(s.el, ul.children[i] || null);
        if (document.activeElement !== s.input) s.input.value = gloss[o.id] || '';
        s.el.classList.toggle('is-away', hidden.has(o.id));
      });
      if (focus && ul.contains(focus) && document.activeElement !== focus) focus.focus({ preventScroll: true });
    }
    relabel();
  }
  const bookList = h('ul', { class: 'slips slips-big' });

  // ------------------------------------------------------------ the pages of the book
  function show(k) {
    tab = k; TABS.forEach(([t], i) => { tabs[i].setAttribute('aria-selected', String(t === k)); tabs[i].tabIndex = t === k ? 0 : -1; });
    body.setAttribute('aria-labelledby', `book-tab-${k}`); body.className = `book-body page-${k}`; body.textContent = ''; body.scrollTop = 0;
    ({ shapes: pageShapes, songs: pageSongs, log: pageLog, wires: pageWires })[k](); if (cb.onPage) cb.onPage(k);
  }
  function pageShapes() {
    const s = sorter(); sync(s.querySelector('select'));
    body.append(h('div', { class: 'page-top' }, h('h2', {}, 'Shapes'), h('p', {}, 'Write what you think each one means. It is only ever your word for it.'), s), bookList);
    if (!kept().length) body.append(h('p', { class: 'nb-empty' }, 'No slips yet.')); layout();
  }
  function pageSongs() {
    const nights = [...new Set(history.map(e => e.night).filter(n => n != null))];
    if (night === null || !nights.includes(night)) night = nights[nights.length - 1] ?? null;
    const top = h('div', { class: 'page-top' }, h('h2', {}, 'Songs'));
    if (only) {
      const c = h('canvas', { 'aria-hidden': 'true' }); paintSlip(fit(c, 92, 54), only, 92, 54);
      top.append(h('p', { class: 'filter' }, 'Every song with', c, h('span', { class: 'sr' }, describeShape(only)), gloss[only] ? h('em', { class: 'hand' }, gloss[only]) : ''), h('button', { type: 'button', class: 'btn-paper', onclick: () => { only = null; show('songs'); } }, 'Show all songs'));
    } else if (nights.length > 1) top.append(h('div', { class: 'nights', role: 'group', 'aria-label': 'Night' }, nights.map(n => h('button', { type: 'button', class: 'btn-paper', 'aria-pressed': String(n === night), onclick: () => { night = n; show('songs'); body.querySelector('[aria-pressed=true]').focus(); } }, `Night ${n}`))));
    body.append(top);
    const rows = history.filter(e => (only ? e.sentence.words.includes(only) : night === null || e.night === night));
    if (!rows.length) { body.append(h('p', { class: 'nb-empty' }, 'Nothing has been sung yet.')); return; }
    const ol = h('ol', { class: 'songs' }), eye = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting) { eye.unobserve(x.target); x.target._paint(); } }), { root: body, rootMargin: '300px' }) : null;
    let shownNight = null;
    for (const e of rows) {
      if (only && e.night !== shownNight && e.night != null) { shownNight = e.night; ol.append(h('li', { class: 'songs-night' }, `Night ${e.night}`)); }
      const c = h('canvas', { role: 'img', 'aria-label': describeSentence(e.sentence, gloss) }), box = h('div', { class: 'song-paper' }, c);
      ol.append(h('li', { class: `song from-${e.from}` }, h('div', { class: 'song-meta' }, h('span', { class: 'song-clock' }, e.clock || ''), h('span', {}, FROM[e.from] || '')), box,
        h('button', { type: 'button', class: 'btn-paper song-play', 'data-song': e.id, 'aria-label': `Play again, ${e.clock || ''} ${FROM[e.from] || ''}`, onclick: () => cb.onReplay && cb.onReplay(e) }, hearing === e.id ? 'Stop' : 'Play')));
      box._paint = () => { const w = Math.max(200, box.clientWidth - 2), ht = 152, g = fit(c, w, ht), px = Math.min(92, (w - 20) / timeline(e.sentence).total); drawSentence(g, e.sentence, 10, 4, w - 20, ht - 8, { ink: INK[e.from], glosses: gloss, pps: px, foot: 25 }); if (only) underline(g, e.sentence, px); pieces(box, e.sentence, px, (ht - 8 - 25) / 3); };
      if (eye) eye.observe(box); else requestAnimationFrame(box._paint);
    }
    body.append(ol); if (!only) body.scrollTop = body.scrollHeight;
  }
  // An old song can still have a shape cut out of it, if it was let go by at the time.
  function pieces(box, s, px, bh) {
    box.querySelectorAll('.song-piece').forEach(b => b.remove()); const have = new Set(kept().map(k => k.id));
    timeline(s).parts.forEach(p => {
      if (p.id === '~' || have.has(p.id)) return;
      const b = h('button', { type: 'button', class: 'song-piece', title: 'Tear it off', 'aria-label': `Tear off: ${describeShape(p.id)}`, onclick: () => { if (cb.sfx) cb.sfx('tear'); if (cb.onTear) cb.onTear(p.id); body.querySelectorAll('.song-paper').forEach(x => x._paint && x.querySelector('.song-piece') && x._paint()); body.focus({ preventScroll: true }); if (cb.announce) cb.announce('In the notebook.'); } });
      b.style.cssText = `left:${10 + p.start * px - 5}px;top:${4 + bh * { high: 0, mid: 1, low: 2 }[s.register]}px;width:${p.dur * px + 10}px;height:${bh}px`; box.append(b);
    });
  }
  function underline(g, s, px) { // a pencil ring round the shape being looked for
    const bh = (144 - 25) / 3, y = 4 + bh * { high: 0, mid: 1, low: 2 }[s.register];
    g.strokeStyle = 'rgba(70,69,74,.75)'; g.lineWidth = 1.6;
    for (const p of timeline(s).parts) if (p.id === only) { g.beginPath(); g.ellipse(10 + (p.start + p.dur / 2) * px, y + bh / 2, p.dur * px / 2 + 7, bh / 2 + 5, -.03, .2, 6.6); g.stroke(); }
  }
  // A log page is { title, date?, lines:[...], shapes?:[{ words, note }] } (or a string, or { text, notes:[{ shape|sentence, text }] }). Shapes are drawn, never named.
  function pageLog() {
    if (!pages.length) { body.append(h('p', { class: 'nb-empty' }, "Tove's log is still in its drawer.")); return; }
    pageNo = Math.max(0, Math.min(pageNo, pages.length - 1)); const p = typeof pages[pageNo] === 'string' ? { text: pages[pageNo] } : pages[pageNo];
    const go = d => { pageNo += d; show('log'); (body.querySelector(d > 0 ? '.next:not(:disabled)' : '.prev:not(:disabled)') || body).focus(); };
    const page = h('article', { class: 'log-page' }, h('header', {}, h('h2', {}, p.title || p.date || 'From the log'), p.title && p.date ? h('span', { class: 'log-date' }, p.date) : null));
    for (const t of p.lines || String(p.text || '').split(/\n+/).filter(Boolean)) page.append(h('p', {}, t));
    const notes = [...(p.shapes || []), ...(p.notes || p.glosses || []), ...(p.shape ? [{ shape: p.shape, text: '' }] : []), ...(p.sentence ? [{ sentence: p.sentence, text: '' }] : [])];
    if (notes.length) page.append(h('ul', { class: 'log-notes' }, notes.map(n => {
      if (n.words) return h('li', {}, h('div', { class: 'log-slips' }, n.words.map(w => { const k = h('canvas', { role: 'img', 'aria-label': describeShape(w) }); paintSlip(fit(k, 118, 70), w, 118, 70); return k; })), h('span', {}, n.note || ''));
      const s = n.sentence, id = n.shape || n.id, c = h('canvas', { role: 'img', 'aria-label': s ? describeSentence(s) : id ? describeShape(id) : '' });
      if (s) drawSentence(fit(c, 340, 112), s, 8, 4, 324, 104, { ink: INK.deep, foot: 4, pps: 74 }); else if (id) paintSlip(fit(c, 118, 70), id, 118, 70);
      return h('li', {}, c, h('span', {}, n.text || n.gloss || ''));
    })));
    body.append(page, h('nav', { class: 'log-nav', 'aria-label': 'Log pages' }, h('button', { type: 'button', class: 'btn-paper prev', disabled: pageNo === 0, onclick: () => go(-1) }, 'Earlier page'), h('span', {}, `${pageNo + 1} of ${pages.length}`), h('button', { type: 'button', class: 'btn-paper next', disabled: pageNo === pages.length - 1, onclick: () => go(1) }, 'Later page')));
    if (handed) body.append(h('p', { class: 'log-down' }, h('button', { type: 'button', class: 'btn-key', title: 'Put it down (Space)', onclick: () => close() }, 'Put it down')));
  }
  function pageWires() {
    if (!wires.length) { body.append(h('p', { class: 'nb-empty' }, 'No wires from the mainland yet.')); return; }
    let n = null; const roll = h('div', { class: 'wire-roll' }, h('h2', { class: 'sr' }, 'Wires'));
    for (const w of wires) { if (w.night != null && w.night !== n) { n = w.night; roll.append(h('h3', {}, `Night ${n}`)); } roll.append(h('p', { class: w.who === 'you' ? 'wire-out' : '' }, w.clock ? h('span', { class: 'wire-clock' }, w.clock) : null, w.text)); }
    body.append(roll); body.scrollTop = body.scrollHeight;
  }

  let handed = false;
  function open(k = 'shapes', { shape = null, from = null, inHand = false } = {}) {
    handed = inHand;
    returnTo = from || document.activeElement; if (k === 'songs') only = shape; if (k === 'log' && !isOpen) pageNo = Math.max(0, pages.length - 1);
    isOpen = true; book.hidden = false; show(k); (inHand ? body : tabs[TABS.findIndex(t => t[0] === k)]).focus({ preventScroll: true }); if (cb.onOpen) cb.onOpen(k);
  }
  function close() {
    if (!isOpen) return; isOpen = false; book.hidden = true; if (returnTo && returnTo.isConnected) returnTo.focus({ preventScroll: true }); if (cb.onClose) cb.onClose();
  }

  // ------------------------------------------------------------ paper in the air
  const target = id => { const m = isOpen && tab === 'shapes' ? slips.book : slips.tray; return m.get(id); };
  /** A slip torn from the recorder flies to its place on the page. Call after setShapes() knows about it. */
  async function receive(id, { rect, ink = INK.deep } = {}) {
    const t = target(id); if (!t) return;
    if (!narrow.matches) t.el.scrollIntoView({ block: 'nearest' }); if (isOpen) return;
    const to = t.use.getBoundingClientRect(), seen = tray.getBoundingClientRect();
    if (rect && !reduced && seen.top < innerHeight && seen.bottom > 0) {
      hidden.add(id); layout();
      const w = size.w, ht = size.h, c = h('canvas', { class: 'slip-flying' }); paintSlip(fit(c, w, ht), id, w, ht, { ink, tab: tray.classList.contains('no-turning') ? 0 : size.tab });
      Object.assign(c.style, { left: '0', top: '0' }); document.body.append(c);
      const at = (x, y, sx, r) => `translate(${x}px,${y}px) scale(${sx}) rotate(${r}deg)`, s0 = rect.width / w, mx = (rect.left + to.left) / 2, my = Math.min(rect.top, to.top) - 26;
      await c.animate([
        { transform: at(rect.left, rect.top, s0, 0), easing: 'cubic-bezier(.3,0,.6,1)' },
        { transform: at(rect.left + 5, rect.top - 11, s0 * 1.04, -4), offset: .2, easing: 'cubic-bezier(.5,0,.6,.6)' },
        { transform: at(mx, my, 1.12, 5), offset: .58, easing: 'cubic-bezier(.4,.4,.4,1)' },
        { transform: at(to.left, to.top, 1, 0) }], { duration: 780, fill: 'forwards' }).finished.catch(() => {});
      c.remove(); hidden.delete(id); layout();
    }
    settle(id);
  }
  function settle(id) { const t = target(id); if (!t) return; t.el.classList.remove('just'); void t.el.offsetWidth; t.el.classList.add('just'); setTimeout(() => t.el.classList.remove('just'), 1600); }

  // Lifted to the lamp, rolled over its long edge, held so the ink shows through, laid down beside the first.
  async function turnOver(id, { from: hand = null } = {}) {
    if (turning) return turning;
    const other = mirror(id), had = kept().some(s => s.id === other), start = hand || target(id)?.use; if (!start) return;
    const r0 = (hand ? hand.firstChild : start).getBoundingClientRect(), panel = (hand ? hand.parentElement : isOpen ? body : tray).getBoundingClientRect();
    return turning = (async () => {
      const big = Math.min(300, panel.width - 60, 420), W = big, H = Math.round(W * .56);
      const top = Math.max(8, Math.min(innerHeight - H - 60, Math.max(panel.top, 0) + (Math.min(panel.bottom, innerHeight) - Math.max(panel.top, 0) - H) / 2)), left = panel.left + (panel.width - W) / 2;
      const face = (word, cls, o) => { const c = h('canvas', { class: `turn-face ${cls}` }); paintSlip(fit(c, W, H), word, W, H, o); return c; };
      const sheet = h('div', { class: 'turn-sheet' }, face(id, 'front', {}), face(other, 'back', { back: true, through: .5 }), face(other, 'back inked', { back: true }));
      Object.assign(sheet.style, { width: W + 'px', height: H + 'px' });
      const glow = h('div', { class: 'turn-glow' }), stage = h('div', { class: 'turn-stage', 'aria-hidden': 'true' }, glow, h('div', { class: 'turn-at' }, sheet));
      Object.assign(stage.style, { left: panel.left + 'px', top: panel.top + 'px', width: panel.width + 'px', height: panel.height + 'px' });
      const seat = stage.lastChild; Object.assign(seat.style, { left: left - panel.left + 'px', top: top - panel.top + 'px' });
      document.body.append(stage); const inked = sheet.lastChild;
      const from = r => `translate(${r.left + r.width / 2 - left - W / 2}px,${r.top + r.height / 2 - top - H / 2}px) scale(${r.width / W})`;
      if (cb.sfx) cb.sfx('turn');
      const land = () => { if (!had) hidden.add(other); if (cb.onTurn) cb.onTurn(id); layout(); };
      if (reduced) { // both sides, one after the other, nothing swinging
        sheet.classList.add('still'); glow.style.opacity = 1; await wait(500); sheet.classList.add('show-back'); land(); await wait(900);
      } else {
        glow.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, fill: 'forwards' });
        await seat.animate([{ transform: from(r0) }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,.1,.2,1)' }).finished;
        await wait(160);
        await sheet.animate([{ transform: 'rotateX(0deg)' }, { transform: 'rotateX(-14deg)', offset: .12 }, { transform: 'rotateX(188deg)', offset: .86 }, { transform: 'rotateX(180deg)' }], { duration: 980, easing: 'cubic-bezier(.5,.05,.35,1)', fill: 'forwards' }).finished;
        land(); await inked.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, fill: 'forwards' }).finished; await wait(320);
        const t = target(other), to = () => (hand ? hand.firstChild : t.use).getBoundingClientRect(); if (t) { if (!hand) t.el.scrollIntoView({ block: 'nearest' }); glow.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, fill: 'forwards' }); await seat.animate([{ transform: 'none' }, { transform: from(to()) }], { duration: 440, easing: 'cubic-bezier(.5,0,.4,1)', fill: 'forwards' }).finished; }
      }
      stage.remove(); hidden.delete(other); layout(); settle(other);
      const t = target(other); if (t && !hand) t.use.focus({ preventScroll: true }); if (cb.onTurned) cb.onTurned(other); if (cb.announce) cb.announce(`The other side: ${describeShape(other)}.`);
    })().catch(() => { document.querySelectorAll('.turn-stage').forEach(x => x.remove()); hidden.clear(); layout(); }).finally(() => { turning = null; });
  }

  layout();
  return {
    el: tray, open, close, receive, turnOver,
    get isOpen() { return isOpen; },
    get glosses() { return { ...gloss }; },
    setShapes(a) { shapes = a || []; for (const s of shapes) { const f = document.activeElement, typing = [...Object.values(slips)].some(m => m.get(s.id) && m.get(s.id).input === f); if (!typing) gloss[s.id] = s.gloss || ''; } layout(); },
    setHistory(a) { const n = history.length; history = a || []; if (isOpen && tab === 'songs' && history.length !== n) show('songs'); else relabel(); },
    setLogPages(a) { const n = pages.length; pages = a || []; tray.querySelector('.tab-log').classList.toggle('has-news', pages.length > n && n > 0); if (isOpen && tab === 'log' && pages.length !== n) show('log'); },
    setWires(a) { wires = a || []; if (isOpen && tab === 'wires') show('wires'); },
    addWire(w) { wires.push(w); if (isOpen && tab === 'wires') show('wires'); },
    /** A meaning written somewhere else than on the slip. */
    write(id, text) { gloss[id] = text; for (const m of Object.values(slips)) { const o = m.get(id); if (o) o.input.value = text; } relabel(); if (cb.onGloss) cb.onGloss(id, text); },
    focusShape(id) { const t = target(id); if (t) { t.el.scrollIntoView({ block: 'nearest' }); t.input.focus({ preventScroll: true }); settle(id); } },
    /** Until there is thin paper, nothing can be seen through it, and there is no button for it. */
    setCanTurn(v) { if (tray.classList.contains('no-turning') === !v) return; for (const el of [tray, book]) el.classList.toggle('no-turning', !v); for (const m of Object.values(slips)) for (const s of m.values()) s.paint(); },
    /** The kept shapes in the order they lie in. */
    get kept() { return ordered().map(s => ({ id: s.id, gloss: gloss[s.id] || '' })); },
    /** The song being played over again has a button to stop it. */
    setHearing(id) { hearing = id == null ? null : id; for (const b of book.querySelectorAll('.song-play')) b.textContent = hearing !== null && b.dataset.song === String(hearing) ? 'Stop' : 'Play'; },
    setReducedMotion(v) { reduced = !!v; },
    repaint() { for (const m of Object.values(slips)) for (const s of m.values()) s.paint(); },
    destroy() { tray.remove(); book.remove(); },
  };
}
export { drawWord };
