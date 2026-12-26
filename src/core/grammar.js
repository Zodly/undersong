// Turns a sung sentence into something that can be reasoned about.
//
//   sentence  { words, register, open }
//   meaning   { ok, tense: 'before'|'now'|'notyet', open, particle: 'YES'|'NO'|null, clauses: [clause], bare }
//   clause    { subj: [thing], preds: [{ p, neg, more, obj: thing|null }] }
//   thing     { ref, head, mods, place, more }
//
// `ref` says who or what in the world is meant: 'deep' (the singer), 'station' (the player, the house, the hum),
// 'calf', 'kin' (others of its kind), 'ship', 'seal', 'lamp', 'moon', 'light', 'dark', 'storm', 'cold', 'warm',
// 'food', 'hunger', 'bell', 'soft', 'above', 'below', 'sound', 'silent', 'big', 'small'.
import { WORDS, mirror } from './lexicon.js';

export const MAX_WORDS = 6;
export const TENSE = { low: 'before', mid: 'now', high: 'notyet' };
export const REGISTER = { before: 'low', now: 'mid', notyet: 'high' };

// How readily each word can be the thing a sentence is about.
const HEAD = { ME: 0, YOU: 0, KIN: 0, STRANGER: 0, LIGHT: 0, FOOD: 0, DARK: .2, COLD: .5, WARM: .7, HARD: .6, SOFT: .6,
  ABOVE: .8, BELOW: .8, SOUND: 1.2, SILENT: 1.4, HUNGER: 1.2, BIG: 1.5, SMALL: 1.5 };
const MOD = { BIG: 0, SMALL: 0, HARD: 0, SOFT: 0, WARM: .2, COLD: .2, LIGHT: .4, DARK: .3, SILENT: .4, SOUND: .5, HUNGER: .4 };
const TAKES = { HOLD: 0, LETGO: 0, COME: .3, GO: .4, SOUND: .5, FOOD: .4, LIGHT: .9, WARM: .7 };
const PLACE = new Set(['ABOVE', 'BELOW']);
const PRON = new Set(['ME', 'YOU']);

export function validSentence(s) {
  return !!s && Array.isArray(s.words) && s.words.length >= 1 && s.words.length <= MAX_WORDS
    && s.words.every(w => typeof w === 'string' && Object.hasOwn(WORDS, w)) && Object.hasOwn(TENSE, s.register) && typeof s.open === 'boolean';
}

// COLD COLD is one word said harder.
function squeeze(words) {
  const out = [];
  for (const w of words) out.length && out.at(-1).w === w ? out.at(-1).more++ : out.push({ w, more: 1 });
  return out;
}

const clash = list => list.some((a, i) => list.some((b, j) => j > i && mirror(a) === b));

function* nps(t, i) {
  // zero or more describing words, a head, perhaps a place
  const mods = []; let cost = 0;
  for (let k = i; k < t.length; k++) {
    const w = t[k].w;
    if (w in HEAD && !clash([...mods.map(m => m.w), w])) {
      const base = { head: w, mods: mods.map(m => m.w), place: null, more: Math.max(t[k].more, ...mods.map(m => m.more)) };
      yield { np: base, end: k + 1, cost: cost + HEAD[w] + (PRON.has(w) ? .8 * mods.length : 0) };
      const n = t[k + 1];
      if (n && PLACE.has(n.w) && !PLACE.has(w) && !PRON.has(w)) yield { np: { ...base, place: n.w }, end: k + 2, cost: cost + HEAD[w] + .1 };
    }
    if (!(w in MOD)) return;
    mods.push(t[k]); cost += MOD[w];
  }
}

function* preds(t, i) {
  let neg = false, k = i, cost = 0;
  while (t[k] && (t[k].w === 'NO' || t[k].w === 'YES')) {
    if (t[k].w === 'NO') neg = !neg; else cost += .6;
    cost += .1; k++;
  }
  const x = t[k];
  if (!x) return;
  if (!PRON.has(x.w)) {
    yield { pred: { p: x.w, neg, more: x.more, obj: null }, end: k + 1, cost };
    if (x.w in TAKES) for (const o of nps(t, k + 1)) yield { pred: { p: x.w, neg, more: x.more, obj: o.np }, end: o.end, cost: cost + TAKES[x.w] + o.cost };
  }
  // "you small kin": being something, not doing something
  for (const o of nps(t, k)) if (o.np.mods.length || PRON.has(o.np.head)) {
    yield { pred: { p: o.np.head, neg, more: o.np.more, obj: null, is: o.np }, end: o.end, cost: cost + (o.np.mods.length ? .1 : .5) + o.cost };
  }
}

function* predLists(t, i, max = 3) {
  for (const a of preds(t, i)) {
    yield { list: [a.pred], end: a.end, cost: a.cost };
    if (max > 1) for (const b of predLists(t, a.end, max - 1)) yield { list: [a.pred, ...b.list], end: b.end, cost: a.cost + b.cost + .3
      + (a.pred.obj && PRON.has(a.pred.obj.head) ? .6 : 0) + (b.list.some(q => q.p === a.pred.p) ? 2 : 0) }; // "I sound, you sound" is two things said
  }
}

function* clauses(t, i) {
  for (const a of nps(t, i)) {
    yield { clause: { subj: [a.np], preds: [] }, end: a.end, cost: a.cost + .4 };
    for (const v of predLists(t, a.end)) yield { clause: { subj: [a.np], preds: v.list }, end: v.end, cost: a.cost + v.cost };
    for (const b of nps(t, a.end)) {
      if (!PRON.has(b.np.head) && !PRON.has(a.np.head)) continue; // "you and I", "I and the kin"
      yield { clause: { subj: [a.np, b.np], preds: [] }, end: b.end, cost: a.cost + b.cost + .8 };
      for (const v of predLists(t, b.end)) yield { clause: { subj: [a.np, b.np], preds: v.list }, end: v.end, cost: a.cost + b.cost + v.cost + .3 };
    }
  }
  for (const v of predLists(t, i)) yield { clause: { subj: [], preds: v.list }, end: v.end, cost: v.cost + .6 };
}

function best(t, i, depth = 3, memo = new Map()) {
  if (i === t.length) return { list: [], cost: 0 };
  if (!depth) return null;
  const key = i * 10 + depth;
  if (memo.has(key)) return memo.get(key);
  let win = null;
  for (const c of clauses(t, i)) {
    if (win && c.cost >= win.cost) continue;
    const rest = best(t, c.end, depth - 1, memo);
    if (!rest) continue;
    const cost = c.cost + rest.cost + (i ? .9 : 0);
    if (!win || cost < win.cost) win = { list: [c.clause, ...rest.list], cost };
  }
  memo.set(key, win);
  return win;
}

// The same thing said the other way about: a clause as found, made into the plain one it stands for.
const thing = (head, mods = []) => ({ head, mods, place: null, more: 1 });
const VERBS = new Set(['HOLD', 'LETGO', 'SOUND', 'COME', 'GO', 'FOOD']);
const being = (n, neg) => ({ p: n.head, neg, more: n.more, obj: null, ...(n.mods.length ? { is: { ...n, place: null } } : {}) });
function settle(c) {
  const one = c.subj.length === 1 ? c.subj[0] : null, [a, b] = c.preds;
  // "stranger, me": it is I who am the stranger
  if (one && c.preds.length === 1 && PRON.has(a.p) && !PRON.has(one.head) && !a.obj) return [{ subj: [thing(a.p)], preds: [being(one, a.neg)] }];
  // "I, soft stranger, go": one of us, and what one is, and not two who are going
  const who = c.subj.length === 2 && c.subj.find(x => PRON.has(x.head)), what = who && c.subj.find(x => x !== who);
  if (what && what.head === 'STRANGER' && !what.place && !what.mods.some(x => x === 'HARD' || x === 'BIG')) return settle({ subj: [who], preds: [being(what, false), ...c.preds] });
  // "I, no, your kin" and "your kin, not I"
  if (one && c.preds.length === 2 && PRON.has(one.head)) {
    if (a.neg && PRON.has(a.p) && b.p === 'KIN' && !b.neg) return [{ subj: [one], preds: [{ ...b, neg: true }] }];
    if (a.p === 'KIN' && !a.neg && b.neg && PRON.has(b.p)) return [{ subj: [thing(b.p)], preds: [{ ...a, neg: true }] }];
  }
  // "you sound kin": to them, not as them
  if (b && VERBS.has(a.p) && !a.obj && !a.neg && b.p === 'KIN' && !b.neg && !b.is) return settle({ ...c, preds: [{ ...a, obj: thing('KIN') }, ...c.preds.slice(2)] });
  // "I above, small kin below" is two things said; "your small kin below" is one, about the small one
  const low = c.preds.findIndex(q => q.is?.head === 'KIN' && q.is.place === 'BELOW' && !q.neg);
  if (low >= 0) {
    const rest = c.preds.filter((_, i) => i !== low), below = { subj: [{ ...c.preds[low].is, place: null }], preds: [{ p: 'BELOW', neg: false, more: 1, obj: null }] };
    return rest.length ? [{ ...c, preds: rest }, below] : [below];
  }
  return [c];
}

// Who or what a phrase points at, given who is singing.
export function refer(np, speaker = 'station') {
  const has = w => np.mods.includes(w) || np.head === w, other = speaker === 'station' ? 'deep' : 'station';
  switch (np.head) {
    case 'ME': return speaker;
    case 'YOU': return other;
    case 'KIN':
      if (has('SMALL')) return np.place === 'BELOW' || has('SILENT') ? 'calf' : 'station';
      if (has('SILENT') && np.place === 'BELOW') return 'calf';
      if (has('HARD')) return 'station';
      return has('BIG') && speaker === 'station' && !np.place ? 'deep' : 'kin';
    case 'STRANGER': return has('SOFT') || np.place === 'BELOW' ? 'seal' : 'ship';
    case 'LIGHT': return has('SMALL') ? 'lamp' : has('BIG') || np.place === 'ABOVE' ? 'moon' : 'light';
    case 'COLD': return has('BIG') || np.place === 'ABOVE' ? 'storm' : 'cold';
    case 'HARD': return np.place === 'ABOVE' ? 'ship' : 'bell';
    default: return np.head.toLowerCase();
  }
}

export function parse(sentence, speaker = 'station') {
  const m = { ok: false, tense: TENSE[sentence.register], open: !!sentence.open, particle: null, clauses: [], bare: false, words: [...sentence.words] };
  if (!validSentence(sentence)) return m;
  let t = squeeze(sentence.words);
  const mark = x => x && (x.w === 'YES' || x.w === 'NO');
  if (t.every(mark)) { m.particle = t.at(-1).w; m.stress = t.at(-1).more; t = []; }
  else if (mark(t[0]) && !(t[0].w === 'NO' && t.length > 1 && t[0].more === 1 && sentence.words.length === 2 && !mark(t[1]))) { m.particle = t[0].w; m.stress = t[0].more; t = t.slice(1); }
  else if (t.length > 1 && mark(t.at(-1))) {
    // a trailing NO denies what came before it; a trailing YES insists on it
    m.particle = t.at(-1).w; m.trailing = true; t = t.slice(0, -1);
  }
  if (!t.length) { m.ok = m.bare = true; return m; }
  const p = best(t, 0);
  if (!p) return m;
  m.ok = true;
  m.clauses = p.list;
  m.clauses = m.clauses.flatMap(settle).map(c => ({ ...c,
    subj: c.subj.map(n => ({ ...n, ref: refer(n, speaker) })),
    preds: c.preds.map(q => ({ ...q, obj: q.obj && { ...q.obj, ref: refer(q.obj, speaker) }, is: q.is && { ...q.is, ref: refer(q.is, speaker) } })) }));
  if (m.trailing && m.particle === 'NO') {
    for (const c of m.clauses) for (const q of c.preds) q.neg = !q.neg;
    if (m.clauses.some(c => c.preds.length)) m.particle = null; else { m.clauses[0].denied = true; m.particle = null; }
  }
  // Two small ones. The one below is the silent one.
  for (const c of m.clauses) for (const s of c.subj) {
    const is = p => c.preds.some(q => q.p === p && !q.neg);
    if (s.ref === 'kin' && is('SILENT') && (s.place === 'BELOW' || is('BELOW'))) s.ref = 'calf';
    if (s.ref === 'ship' && !s.mods.includes('HARD') && is('SOFT')) s.ref = 'seal';
    if (s.ref !== 'station' || s.head !== 'KIN') continue;
    if (is('BELOW') || (m.tense === 'before' && (is('SILENT') || is('COLD') || is('GO')))) s.ref = 'calf';
  }
  return m;
}

export const grammatical = s => validSentence(s) && parse(s).ok;

// Small questions script.js and mind.js ask of a meaning.
// says(m, { who, p, neg, tense }) : does any clause say this? who may be a ref, a list, or null for "nobody named".
export function says(m, { who, p, neg = false, tense, obj }) {
  const refs = who === undefined ? null : [].concat(who), ps = [].concat(p);
  if (tense && ![].concat(tense).includes(m.tense)) return false;
  return m.clauses.some(c => {
    const named = c.subj.map(s => s.ref);
    // "DARK." on its own is a whole statement; so is "SMALL KIN."
    if (!neg && !c.denied && refs?.includes(null) && !c.preds.length && c.subj.length === 1 && ps.includes(c.subj[0].head)) return true;
    if (refs && !(named.length ? named.some(r => refs.includes(r)) : refs.includes(null))) return false;
    if (c.preds.some(q => ps.includes(q.p) && !!q.neg === neg && (!obj || (q.obj && [].concat(obj).includes(q.obj.ref))))) return true;
    return false;
  });
}
// "I, no kin", "no kin, I" and "no: I, small kin" all deny it.
export const deniesKin = m => says(m, { who: 'station', p: 'KIN', neg: true })
  || (m.particle === 'NO' && !m.open && m.clauses.some(c => c.subj.some(x => x.ref === 'station') && (c.preds.some(q => q.p === 'KIN' && !q.neg) || (!c.preds.length && c.subj.some(x => x.head === 'KIN')))));
// The same, however it is put: "I, stranger", "no small kin above", "I, no small kin", "no kin, I".
// Not "you, no kin", which is about the singer, nor "no" to something else that happens to have a kin in it.
export function denies(m) {
  if (!m.ok || m.open) return false;
  if (deniesKin(m) || says(m, { who: 'station', p: 'STRANGER' })) return true;
  const w = m.words, i = w.indexOf('NO');
  if (i < 0 || !w.includes('KIN') || !w.every(x => ['NO', 'ME', 'SMALL', 'KIN', 'ABOVE', 'HARD'].includes(x))) return false;
  return w.filter(x => x === 'NO').length % 2 === 1 && (w.includes('ME') || w.includes('SMALL') || w.join(' ') === 'NO KIN' || w.join(' ') === 'KIN NO');
}
// "A stranger sings." "Stranger above." With nobody else about, that is the one at the keys.
export const outsider = m => m.ok && !m.open && m.tense !== 'before' && m.clauses.length === 1 && m.clauses[0].subj.length === 1
  && (x => x.head === 'STRANGER' && x.place !== 'BELOW' && !x.mods.some(k => ['HARD', 'BIG'].includes(k)))(m.clauses[0].subj[0])
  && (m.clauses[0].preds.length ? m.clauses[0].preds.every(q => !q.neg && (['SOUND', 'ABOVE', 'HOLD'].includes(q.p) || (q.p === 'GO' && m.clauses[0].subj[0].mods.includes('SOFT')) || (q.p === 'HARD' && m.clauses[0].preds.some(x => x.p === 'HOLD')))) : m.clauses[0].subj[0].place === 'ABOVE');
// The describing words used of a thing count as said of it: "SMALL KIN SOUND" says small.
export const uses = (m, w) => m.words.includes(w);

export const sing = (register, text) => {
  const words = text.trim().split(/\s+/), open = words.at(-1) === '~';
  if (open) words.pop();
  return { words, register, open };
};
// Shorthand used all through the script: '_' low, '^' high, nothing for middle, trailing '~' left open.
export const line = text => (text[0] === '_' ? sing('low', text.slice(1)) : text[0] === '^' ? sing('high', text.slice(1)) : sing('mid', text));
export const key = s => ({ low: '_', mid: '', high: '^' }[s.register]) + s.words.join(' ') + (s.open ? ' ~' : '');
