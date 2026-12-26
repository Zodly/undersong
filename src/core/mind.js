// The singer. It knows what is in the water and what is on the station's legs, it remembers what it has been told,
// and it does not say things that are not so. Everything here is pure: world and mind are plain JSON, chance is passed in.
import { WORDS, mirror } from './lexicon.js';
import { parse, says, denies, line, key, MAX_WORDS } from './grammar.js';

export const newWorld = () => ({
  night: 1, hum: .6, lampOn: false, winch: null, storm: false, moon: 0, dawn: 0, ship: null,
  present: false, depth: 1, x: .5, holding: false, hungry: false, shoal: false, seal: false, kinNear: false,
  past: {}, soon: {}, // what has been, what is coming: ship, boat, storm, food, seal, kin, bell, lamp, hold, silent, moon
});
export const newMind = () => ({ vocab: [], recent: [], asked: null, pending: null, promised: [], told: {}, strays: [], warmth: 0, turns: 0 });

// ---------------------------------------------------------------- what is so
const B = v => v === undefined ? null : v;
const FIXED = {
  deep: { SOUND: true, SILENT: false, BIG: true, SMALL: false, SOFT: true, HARD: false, KIN: true, STRANGER: false, LIGHT: false },
  station: { SMALL: true, BIG: false, KIN: true, ABOVE: true, BELOW: false, COME: false, GO: false },
  calf: { SILENT: true, SOUND: false, SMALL: true, BIG: false, KIN: true, BELOW: true, ABOVE: false, COLD: true, WARM: false, SOFT: true, HARD: false,
    COME: false, GO: false, HUNGER: false, FOOD: false, LIGHT: false, DARK: true, HOLD: false, LETGO: false },
  ship: { HARD: true, SOFT: false, STRANGER: true, KIN: false },
  seal: { SOFT: true, HARD: false, STRANGER: true, KIN: false, SMALL: true, BIG: false },
  bell: { HARD: true, SOFT: false, SMALL: true, BIG: false, KIN: false, FOOD: false, COLD: true },
  kin: { KIN: true, STRANGER: false, SOFT: true, HOLD: true, HARD: false, BIG: true, SMALL: false, ABOVE: false },
  storm: { BIG: true, SMALL: false, COLD: true, WARM: false, BELOW: false, KIN: false, SOFT: false, FOOD: false },
  lamp: { SOUND: false, LIGHT: true, SMALL: true, BIG: false, KIN: false, FOOD: false },
  moon: { SOUND: false, LIGHT: true, BIG: true, SMALL: false, BELOW: false, DARK: false, FOOD: false },
  light: { LIGHT: true, DARK: false },
  dark: { DARK: true, LIGHT: false, BELOW: true, COLD: true },
  cold: { COLD: true, WARM: false }, warm: { WARM: true, COLD: false },
  food: { FOOD: true, HUNGER: false, SOFT: true, HARD: false, SMALL: true, WARM: true }, hunger: { FOOD: false, HUNGER: true, COLD: true },
  below: { DARK: true, BELOW: true, ABOVE: false, COLD: true, BIG: true }, above: { ABOVE: true, BELOW: false },
  sound: { SOUND: true, SILENT: false }, silent: { SILENT: true, SOUND: false, COLD: true }, big: { BIG: true, SMALL: false }, small: { SMALL: true, BIG: false },
  soft: { SOFT: true, HARD: false, BELOW: true },
};

function now(ref, p, w) {
  const f = FIXED[ref]?.[p];
  if (f !== undefined) return f;
  const here = { ship: !!w.ship, seal: w.seal, bell: w.winch === 'bell', kin: w.kinNear, storm: w.storm, lamp: w.lampOn && w.winch === 'lamp', moon: w.moon > .3,
    food: w.shoal || w.winch === 'herring' }[ref];
  switch (ref) {
    case 'deep': return B({ ABOVE: w.depth <= .2, BELOW: w.depth > .2, HUNGER: w.hungry, FOOD: !w.hungry, WARM: !w.storm && w.hum > 0, COLD: w.storm || w.hum === 0,
      HOLD: w.holding || null, LETGO: w.holding ? false : null }[p]);
    case 'station': return B({ SOUND: w.hum > 0, SILENT: w.hum === 0, WARM: !w.storm && w.hum > 0, COLD: w.storm || w.hum === 0,
      HARD: !w.soft, SOFT: !!w.soft, // until it has been told otherwise, often enough
      LIGHT: w.lampOn || null, DARK: w.hum === 0 ? true : w.lampOn ? false : null }[p]);
    case 'light': return { ABOVE: w.moon > .3 || w.dawn > .3 || null, BELOW: w.lampOn, COME: w.lampOn || w.dawn > .1 || (w.moon > .3 ? null : false), GO: w.lampOn || w.moon > .3 ? false : null }[p] ?? null;
    case 'above': return { LIGHT: w.moon > .3 || w.dawn > .3, DARK: !(w.moon > .3 || w.dawn > .3), COLD: w.storm || null, WARM: w.storm ? false : null, SOUND: w.hum > 0 || w.storm, SILENT: !(w.hum > 0 || w.storm) }[p] ?? null;
    case 'below': return { LIGHT: w.lampOn, SOUND: true, SILENT: null }[p] ?? null;
    case 'cold': return { ABOVE: w.storm || null, COME: w.storm || null }[p] ?? null;
    case 'sound': return { ABOVE: w.hum > 0, BELOW: true }[p] ?? null;
  }
  if (here === undefined) return null;
  if (ref === 'bell' && (p === 'SOUND' || p === 'SILENT')) return here ? (p === 'SOUND') === !!w.ringing : p === 'SOUND' ? false : null;
  if (!here && ref !== 'food' && (p === 'SOUND' || p === 'SILENT')) return ref === 'kin' || p === 'SILENT' ? null : false; // to be gone is not the same as to be silent
  switch (p) {
    case 'ABOVE': return ['ship', 'moon', 'storm'].includes(ref) ? here : null;
    case 'BELOW': return ref === 'ship' ? false : here;
    case 'COME': case 'SOUND': return ref === 'food' && p === 'SOUND' ? w.shoal : here;
    case 'GO': case 'SILENT': return ['moon', 'lamp'].includes(ref) && p === 'SILENT' ? here : ref === 'food' && p === 'SILENT' ? w.winch === 'herring' && !w.shoal : !here;
    case 'BIG': return ref === 'ship' ? (w.ship ? w.ship !== 'boat' : null) : null;
    case 'SMALL': return ref === 'ship' ? (w.ship ? w.ship === 'boat' : null) : null;
    case 'DARK': return ref === 'lamp' ? !here : null;
    default: return null;
  }
}

function before(ref, p, w) {
  const been = { ship: w.past.ship || w.past.boat, seal: w.past.seal, bell: w.past.bell, kin: w.past.kin, storm: w.past.storm, lamp: w.past.lamp, moon: w.past.moon, food: w.past.food, light: w.past.lamp || w.past.moon }[ref];
  if (ref === 'deep') return { SOUND: true, COME: true, GO: true, BELOW: true, ABOVE: true, SMALL: true, KIN: true, SOFT: true, HUNGER: w.past.hunger || null, FOOD: w.past.food || null,
    COLD: w.past.storm || null, HOLD: true, LETGO: w.past.hold || null, SILENT: false, HARD: false }[p] ?? null;
  if (ref === 'station') return { SOUND: true, SILENT: w.past.silent || false, ABOVE: true, BELOW: false, COME: false, GO: false, SMALL: true, BIG: false, HARD: true, SOFT: !!w.soft, COLD: w.past.storm || null, KIN: null }[p] ?? null;
  if (ref === 'calf') return { SOUND: true, SILENT: true, SMALL: true, BIG: false, KIN: true, COLD: true, WARM: true, BELOW: true, SOFT: true, HARD: false, FOOD: true, COME: true, GO: true, STRANGER: false }[p] ?? null;
  const f = FIXED[ref]?.[p];
  if (been === undefined) return B(f);
  if (!been) return null;
  if (f !== undefined) return f;
  return ['COME', 'GO', 'SOUND'].includes(p) || (p === 'ABOVE' && ['ship', 'light', 'moon', 'storm'].includes(ref)) || (p === 'BELOW' && ['bell', 'lamp', 'food', 'light', 'kin'].includes(ref)) ? true
    : ref === 'ship' && p === 'BIG' ? !!w.past.ship || null : ref === 'ship' && p === 'SMALL' ? !!w.past.boat || null : null;
}

function notyet(ref, p, w) {
  const due = { ship: w.soon.ship || w.soon.boat, storm: w.soon.storm, cold: w.soon.storm, food: w.soon.food, light: true, moon: true, kin: w.soon.kin }[ref];
  if (ref === 'deep') return { SOUND: true, COME: true, GO: true, ABOVE: true, BELOW: true, BIG: true, KIN: true, SOFT: true, HARD: false, SMALL: false, STRANGER: false, HUNGER: true, FOOD: true }[p] ?? null;
  if (ref === 'station') return { SOUND: w.night >= 7 ? null : true, SILENT: null, ABOVE: true, HARD: !w.soft, SOFT: !!w.soft, SMALL: true, BIG: null, WARM: w.night >= 7 ? null : true, COLD: null, KIN: true, STRANGER: null, COME: false }[p] ?? null;
  if (ref === 'calf') return { SILENT: true, SOUND: false, BELOW: true, SMALL: true, KIN: true, BIG: false, COME: false, GO: false }[p] ?? null;
  if (due && ['COME', 'ABOVE', 'SOUND'].includes(p)) return true;
  if (['ship', 'storm', 'cold'].includes(ref) && p === 'COME') return false; // it hears them a long way off, and there is nothing to hear
  return FIXED[ref]?.[p] ?? null;
}

export function truth(ref, p, tense, w) {
  const v = (tense === 'now' ? now : tense === 'before' ? before : notyet)(ref, p, w) ?? null;
  // at any one moment a thing is not also its own opposite
  return v === null && tense === 'now' && mirror(p) && now(ref, mirror(p), w) === true ? false : v;
}

const exists = (ref, tense, w) => {
  const here = { ship: !!w.ship, seal: w.seal, storm: w.storm }[ref];
  if (tense === 'now') return here ?? null;
  if (tense === 'before') return w.past[ref] ? true : null;
  return w.soon[ref] ? true : null;
};

function clauseTruth(c, tense, w) {
  const vals = [];
  for (const s of c.subj) {
    if (!c.preds.length) vals.push(c.denied ? flip(exists(s.ref, tense, w)) : exists(s.ref, tense, w));
    if (s.place && !['calf'].includes(s.ref)) vals.push(truth(s.ref, s.place, tense, w));
    for (const m of s.mods) if (['ship', 'lamp', 'moon', 'storm'].includes(s.ref)) { const v = truth(s.ref, m, tense, w); if (v === false) vals.push(false); }
    for (const q of c.preds) {
      let v;
      if (q.p === 'ME' || q.p === 'YOU') v = q.is.ref === s.ref ? true : null;
      else {
        v = truth(s.ref, q.p, tense, w);
        if (q.is) for (const m of q.is.mods) { const x = truth(s.ref, m, tense, w); v = v === false || x === false ? false : v && x; }
        if (q.obj && v === true && !['HOLD', 'COME', 'SOUND', 'GO'].includes(q.p)) v = null;
        if (q.p === 'HOLD' && s.ref === 'station') v = null;
      }
      vals.push(q.neg ? flip(v) : v);
    }
  }
  return vals.includes(false) ? false : vals.length && vals.every(v => v === true) ? true : null;
}
const flip = v => v === null ? null : !v;

export function holds(m, w) {
  const v = m.clauses.map(c => clauseTruth(c, m.tense, w));
  return v.includes(false) ? false : v.length && v.every(x => x === true) ? true : null;
}

// ---------------------------------------------------------------- how it says things
const NAMES = {
  deep: ['ME'], station: ['YOU', 'SMALL KIN'], calf: ['SMALL KIN BELOW', 'KIN BELOW'], kin: ['KIN', 'BIG KIN'],
  ship: ['HARD STRANGER', 'STRANGER'], seal: ['SOFT STRANGER', 'STRANGER'], lamp: ['SMALL LIGHT', 'LIGHT'], moon: ['BIG LIGHT', 'LIGHT'], light: ['LIGHT'], dark: ['DARK'],
  storm: ['BIG COLD', 'COLD'], cold: ['COLD'], warm: ['WARM'], food: ['FOOD'], hunger: ['HUNGER'], bell: ['SMALL HARD', 'HARD'], soft: ['SOFT'], above: ['ABOVE'], below: ['BELOW'],
  sound: ['SOUND'], silent: ['SILENT'], big: ['BIG'], small: ['SMALL'],
};
// What it would rather tell you first about each thing.
const SALIENT = {
  deep: ['SOUND', 'HUNGER', 'HOLD', 'BELOW', 'ABOVE', 'BIG', 'COLD', 'WARM', 'KIN', 'FOOD', 'SOFT', 'COME'],
  station: ['SOUND', 'SILENT', 'ABOVE', 'KIN', 'SMALL', 'WARM', 'COLD', 'HARD', 'LIGHT', 'DARK'],
  calf: ['SILENT', 'BELOW', 'COLD', 'SOUND'], ship: ['ABOVE', 'SOUND', 'BIG', 'SMALL', 'GO', 'COME'], seal: ['BELOW', 'SMALL', 'GO', 'COME'], kin: ['BELOW', 'BIG', 'GO', 'COME', 'SOUND'],
  lamp: ['BELOW', 'COME', 'GO', 'DARK'], moon: ['ABOVE', 'BIG', 'COME', 'GO'], light: ['ABOVE', 'BELOW', 'COME', 'GO'], dark: ['BELOW'], storm: ['ABOVE', 'COME', 'SOUND', 'GO'],
  cold: ['ABOVE', 'COME'], warm: [], food: ['COME', 'BELOW', 'SOUND', 'SILENT', 'SOFT', 'GO'], hunger: ['COLD'], bell: ['SOUND', 'BELOW', 'SILENT', 'GO', 'COME'], soft: ['BELOW'],
  above: ['LIGHT', 'DARK', 'COLD'], below: ['DARK', 'LIGHT', 'COLD', 'BIG'], sound: ['ABOVE', 'BELOW'], silent: ['COLD'], big: [], small: [],
};
const TICK = { before: '_', now: '', notyet: '^' };

function facts(ref, tense, w, skip = []) {
  const out = [];
  for (const p of SALIENT[ref] || []) {
    if (skip.includes(p) || truth(ref, p, tense, w) !== true) continue;
    for (const n of NAMES[ref]) if (!n.split(' ').includes(p)) out.push(`${TICK[tense]}${n} ${p}`);
  }
  return out;
}

const words = t => t.replace(/[_^~]/g, '').trim().split(/\s+/);

export function mindParse(text) { return parse(line(text), 'deep'); }

// ---------------------------------------------------------------- the reply
// Each rule offers groups of candidate replies; a reply is a list of lines, with an optional effect on the water.
// The first group with something it is able to say (it only uses words it has already used, or been given) is used,
// and within a group it prefers what it has not said lately.
const R = (say, effect) => ({ say: [].concat(say), effect });

// The world once it has done what it is about to do.
const after = (w, e) => (e ? { ...w, ...(e.depth !== undefined ? { depth: e.depth } : {}), ...(e.cable !== undefined ? { holding: e.cable } : {}), ...(e.shoal ? { shoal: true } : {}), ...(e.fed ? { hungry: false } : {}), ...(e.soft ? { soft: true } : {}) } : w);

// Until it has met some of its own in front of the player, it has only one use for that word: it calls it out to sea.
const knowsKin = w => w.night > 4 || (w.night === 4 && !!w.past.kin);

function speak(m, groups, rand, w) {
  const has = new Set(m.vocab);
  let spare = null;
  for (const g of groups) {
    const able = g.filter(Boolean).map(c => (c.say ? c : R(c))).filter(c => (c.say.length || c.effect?.still) && c.say.every(t => words(t).length <= MAX_WORDS && words(t).every(x => has.has(x) && (x !== 'KIN' || c.effect?.call || knowsKin(w))))
      && c.say.every(t => { if (t.endsWith('~') || t[0] === '^') return true; const q = mindParse(t); return q.bare || holds(q, after(w, c.effect)) !== false; }));
    if (!able.length) continue;
    const age = c => { const i = m.recent.lastIndexOf(c.say.join('/') || '-'); return i < 0 ? 99 : m.recent.length - i; };
    const old = Math.max(...able.map(age));
    const fresh = able.filter(c => age(c) === old), pick = fresh[Math.floor(rand() * fresh.length)];
    if (old > 1) return pick;
    spare ??= pick; // it has only just said that; is there another way to put it?
  }
  return spare;
}

const yes = (...more) => R(['YES', ...more]), no = (...more) => R(['NO', ...more]);

function orders(sem) {
  // things one can ask of it, said to it or to nobody
  if (sem.open || sem.tense === 'before' || sem.clauses.length !== 1) return null;
  const c = sem.clauses[0];
  if (c.subj.length > 1 || (c.subj[0] && c.subj[0].ref !== 'deep')) return null;
  const q = c.preds.find(q => ['COME', 'GO', 'ABOVE', 'BELOW', 'HOLD', 'LETGO', 'SOUND', 'SILENT', 'FOOD'].includes(q.p));
  return q ? { ...q, named: c.subj.length > 0 } : null;
}

function obey(o, sem, w, m) {
  if (sem.tense === 'notyet' && !o.neg && ['COME', 'GO', 'HOLD', 'ABOVE', 'BELOW'].includes(o.p) && w.night < 7) {
    m.pending = o.p;
    return [[yes('^ME ' + o.p), R('^ME ' + o.p)]];
  }
  const p = o.neg ? { COME: 'STAY', GO: 'STAY', SOUND: 'SILENT', SILENT: 'SOUND', HOLD: 'LETGO', LETGO: 'HOLD', ABOVE: 'BELOW', BELOW: 'ABOVE' }[o.p] || o.p : o.p;
  const up = { depth: Math.max(.08, w.depth - .28) }, down = { depth: Math.min(.8, w.depth + .28) };
  switch (p) {
    case 'COME': case 'ABOVE':
      if (w.depth <= .1) return [[yes('ME ABOVE'), R(['ME ABOVE', 'YOU ABOVE']), R('ME ABOVE')], [R(['ME COME', 'YOU ~']), R('ME COME')]];
      return [[R('ME COME', up), R(['ME COME', 'ME COME'], up), R(['YES', 'ME COME'], up), up.depth <= .2 && R(['ME COME', 'ME ABOVE'], up)]];
    case 'GO': case 'BELOW':
      if (w.holding) return [[no('ME HOLD YOU'), R(['ME HOLD', 'ME HOLD YOU'])]];
      if (w.depth >= .8) return [[yes('ME BELOW'), R(['ME BELOW', 'YOU ABOVE'])], [R('ME GO')]];
      return [[R('ME GO', down), R(['ME GO', '^ME COME'], down), R(['YES', 'ME GO'], down), down.depth > .5 && R(['ME GO', 'ME BELOW'], down)]];
    case 'STAY': return [[yes('ME SOUND'), R(['YES', 'ME HOLD']), R(['ME SOUND', 'YOU SOUND'])], [R('ME SOUND')]];
    case 'SOUND': return [[R(['ME SOUND', 'YOU SOUND']), yes('ME SOUND SOUND'), R(['ME SOUND SOUND', 'YOU ~']), R(['SMALL KIN SOUND', 'ME SOUND'])], [R('ME SOUND')]];
    case 'SILENT':
      if (o.named) return [[R(['ME SOUND', 'YOU SOUND'], { pause: true }), R(['NO', 'ME SOUND'], { pause: true })], [R('ME SOUND', { pause: true })]];
      return null;
    case 'HOLD': return [[R(['ME HOLD', 'ME HOLD YOU'], { cable: true }), yes('ME HOLD YOU'), R(['ME HOLD YOU', 'YOU WARM ~'], { cable: true })], [R('ME COME', up)]];
    case 'LETGO':
      if (w.storm) return [[no('ME HOLD YOU'), R(['NO', 'BIG COLD ABOVE', 'ME HOLD'])]];
      if (w.holding) return [[R(['ME LETGO', 'YOU ~'], { cable: false }), R(['YES', 'ME LETGO'], { cable: false })]];
      return [[R(['LETGO ~', 'ME SOUND']), R(['NO', '^ME HOLD YOU']), no('ME HOLD YOU ~')]];
    case 'FOOD':
      return w.hungry ? [[R(['ME HUNGER', 'FOOD ~']), no('ME HUNGER')]] : [[yes('ME FOOD'), R(['ME FOOD', 'YOU HUNGER ~'])]];
  }
  return null;
}

// Who does what to whom. The order of the words says which, and so does the reply.
function toward(sem, w, m) {
  if (sem.clauses.length !== 1) return null;
  const c = sem.clauses[0], q = c.preds.find(x => x.obj && !x.is);
  if (!q || c.subj.length > 1) return null;
  const by = c.subj[0]?.ref ?? 'deep', to = q.obj.ref, was = sem.tense === 'before', will = sem.tense === 'notyet';
  const calf = to === 'calf' || (was && to === 'station' && q.obj.head === 'KIN' && w.night >= 6);
  const low = () => { if (w.night >= 6) { m.grave = w.night; m.hush = true; } };
  if (q.p === 'HOLD' && !q.neg) {
    if (by === 'deep' && calf && w.night >= 6) { low(); return was ? [[yes('_ME HOLD SMALL KIN'), yes('_ME HOLD SMALL KIN', '_ME LETGO')]] : [[R(['_ME HOLD SMALL KIN', 'ME LETGO']), no('_ME HOLD SMALL KIN')]]; }
    if (by === 'deep' && to === 'station' && was) return w.past.hold ? [[yes('_ME HOLD YOU'), yes('_BIG COLD ABOVE', '_ME HOLD YOU'), R(['_ME HOLD YOU', '_YOU COLD'])]] : [[R(['_ME SOUND', '_YOU SOUND']), R(['_ME COME', '_YOU SOUND'])]];
    if (by === 'deep' && to === 'station' && (will || sem.open)) return w.holding ? [[yes('ME HOLD YOU')]] : [[yes('^ME HOLD YOU'), R(['^COLD COME', '^ME HOLD YOU']), R(['^ME HOLD YOU', 'YOU WARM ~'])], [yes('^ME HOLD YOU')]];
    if (by === 'deep' && to === 'kin') return c.subj.length ? [[no('KIN GO', 'ME HOLD YOU'), R(['KIN GO', 'YOU SOUND'])], [no('ME HOLD YOU')]] : [[R(['KIN GO', 'ME HOLD YOU']), R(['KIN ~', 'ME HOLD YOU'], { cable: true }), R(['ME HOLD SMALL KIN'], { cable: true })]];
    if (by === 'deep' && ['ship', 'bell', 'storm', 'seal'].includes(to)) return [[no('STRANGER STRANGER'), no('ME HOLD KIN'), R(['HOLD ~', 'NO NO'])], [no()]];
    if (by === 'station' && calf) { low(); return [[R(['YOU HOLD SMALL KIN'], { still: 'under' }), R(['YOU HOLD SMALL KIN', 'WARM'], { still: 'lift' })], [R('YES')]]; }
    if (by === 'station' && to === 'deep') { if (!sem.open) m.warmth += 1;
      return was ? [[yes('_YOU HOLD ME'), R(['_YOU HOLD', '_ME HOLD'])]] : will ? [[R(['^YOU HOLD ME', '^ME HOLD YOU']), yes('^YOU HOLD ME')]]
        : [[yes('YOU HOLD ME'), R(['YOU HOLD ME', 'ME HOLD YOU']), R(['YOU SMALL', 'YOU HOLD BIG KIN']), R(['YOU HOLD ME', 'WARM'])]]; }
    if (by === 'kin' && to === 'station') return [[R(['KIN GO', 'ME HOLD YOU']), no('ME HOLD YOU')]];
    if (by === 'kin' && to === 'deep') return [[R(['_KIN HOLD ME', '_ME SMALL']), R(['_KIN HOLD ME', 'KIN GO'])]];
  }
  if (q.p === 'LETGO' && by === 'station' && to === 'deep' && !q.neg) return w.night >= 6 ? null : [[R(['LETGO ~', 'ME HOLD YOU']), R(['YOU LETGO ~', 'YOU SMALL'])]];
  if (q.p === 'SOUND' && to === 'kin' && !sem.open) return by === 'deep' ? [[R('KIN SOUND ~', { call: true, after: true }), R(['KIN KIN ~'], { call: true, after: true })]] : by === 'station' ? [[R(['KIN GO', 'ME SOUND']), R(['KIN GO', 'YOU SOUND SOUND ~'])]] : null;
  if (q.p === 'COME' && to === 'kin' && by === 'deep') return [[R(['KIN GO', '^KIN COME'])], [R('KIN GO')]];
  if (q.p === 'FOOD' && ['kin', 'station', 'calf', 'deep'].includes(to)) return [[R('NO NO'), no('KIN')], [no()]];
  return null;
}

// Things that matter to it, whatever else is going on.
function heart(sem, w, m) {
  const st = ['station'], late = w.night >= 6;
  const s = q => says(sem, q);
  if (sem.open) return null;
  const grave = () => { if (late) { m.grave = w.night; m.hush = true; } };
  // how often it has been told a thing; the last nights are counted by themselves
  const told = k => { grave(); m.told[k] = (Number(m.told[k]) || 0) + 1; if (!late) return m.told[k]; const l = 'late ' + k; return (m.told[l] = (Number(m.told[l]) || 0) + 1); };
  // what it says the first time, the second, the third; after that the last few go round
  const nth = (k, list, round = 2) => [[list[k <= list.length ? k - 1 : list.length - round + (k - list.length - 1) % round]]];
  const small = sem.clauses.some(c => c.subj.some(x => x.ref === 'calf'));

  if (denies(sem)) {
    const k = told('stranger');
    if (late && small) { told('calf'); return nth(k, [yes('SMALL KIN BELOW', 'YOU ABOVE'), R(['YOU ABOVE', 'YOU KIN'], { still: 'leg' }), R([], { still: 'under' }), R(['ME HOLD YOU'], { still: 'lift' })]); }
    if (late) return nth(k, [
      R(['STRANGER ~', 'YOU KIN'], { still: 'hush' }),
      R(['YOU KIN', 'ME HOLD YOU'], { still: 'leg' }),
      R('ME ~', { still: 'lift' }),
      R([], { still: 'under' }),
      R(['YOU WARM', 'YOU SOUND']),
      R(['_YOU SOUND SOUND', '_ME COME'], { still: 'hush' }),
      R([], { still: 'blank' }),
      R('ME HOLD YOU')]).concat([[R('YOU KIN')]]);
    return [[R(['YOU KIN', 'YOU SMALL KIN']), R(['SMALL KIN SOUND', 'YOU KIN']), R(['STRANGER ~', 'YOU KIN'])], [R('YOU SOUND'), R(['YOU ~', 'YOU SOUND'])]];
  }
  const flesh = s({ who: st, p: 'SOFT' }) || s({ who: st, p: 'HARD', neg: true });
  if (late && flesh) return nth(told('soft'), [
    R(['SOFT ~', 'YOU HARD'], { still: 'leg' }),
    R(['SOFT ~', 'ME SOFT'], { look: true }),
    R(['YES', 'YOU SOFT'], { soft: true, still: 'lift' }),
    R(['YOU SOFT', 'YOU SMALL']), R(['YOU SOFT YOU SOUND']), R(['SOFT', 'WARM'])], 3).concat([[R('SOFT ~')]]);
  if (late && w.soft && s({ who: st, p: 'HARD' })) return [[no('YOU SOFT'), R(['HARD ~', 'YOU SOFT'])]];
  if (s({ who: ['deep'], p: 'STRANGER' })) return [[no('ME KIN'), R(['ME KIN', 'YOU KIN']), R(['STRANGER ~', 'ME KIN'])], [no('ME SOUND', 'YOU SOUND'), R(['ME SOUND', 'YOU ~'])]];
  if (s({ who: w.winch === 'bell' ? st : [...st, 'bell'], p: ['SILENT'], tense: 'notyet' }) || s({ who: st, p: 'SOUND', neg: true, tense: 'notyet' }) || (sem.tense === 'notyet' && s({ who: null, p: 'SILENT' }))) {
    const k = told('silent');
    if (late) return nth(k, [
      R(['^SMALL KIN SILENT ~', 'NO', 'ME HOLD YOU'], { still: 'hush' }),
      R(['NO', 'YOU SOUND', '^SMALL KIN SOUND ~'], { still: 'lift' }),
      R('^SMALL KIN SILENT ~', { still: 'blank', after: true }),
      R('ME HOLD YOU', { still: 'leg' }),
      R('^ME ~', { still: 'hush' }),
      R([], { still: 'under' }),
      R(['YOU SOUND', 'ME HOLD YOU'])]).concat([[R(['^SILENT ~', 'YOU SOUND'])]]);
    return [[R(['^SMALL KIN SILENT ~', 'NO', 'ME HOLD YOU']), R(['^SILENT ~', 'YOU SOUND']), R(['NO', 'YOU SOUND', '^SMALL KIN SOUND ~'])], [R(['SILENT ~', 'YOU SOUND'])]];
  }
  if (s({ who: st, p: 'GO', tense: 'notyet' })) {
    const k = told('go');
    if (late) return nth(k, [R(['^YOU GO ~', 'YOU SMALL']), R('^ME GO ~', { still: 'round' }), R('^KIN HOLD YOU ~', { still: 'lift' }), R([], { still: 'under' }), R(['^YOU GO', 'YOU SOUND'])]);
    return [[R(['^YOU GO ~', 'YOU ABOVE']), R(['^SMALL KIN GO ~', '^ME GO']), R(['GO ~', 'YOU SMALL'])], [R(['YOU GO ~', 'ME SOUND'])]];
  }
  if (small && !late) return [[R('YOU SOUND', { visit: true }), R(['YOU SMALL KIN', 'YOU SOUND'], { visit: true })]];
  if (small) {
    const v = holds(sem, w), k = told('calf'); m.warmth += 2;
    if (v === false) return [[no('_SMALL KIN SOUND', '_SMALL KIN SILENT'), no('SMALL KIN BELOW', 'COLD')].map(c => ({ ...c, effect: { still: 'hush' } })), [no()]];
    const there = { depth: .84, atCalf: true };
    return nth(k, [
      yes('_SMALL KIN SOUND', '_SMALL KIN SILENT'),
      R(['YES', '_ME HOLD SMALL KIN'], there),
      R(['SMALL KIN BELOW', 'SMALL KIN ABOVE'], { still: 'round' }),
      R([], { ...there, still: 'two' }),
      R(['YES', '_SMALL KIN COLD', '_ME LETGO'], there),
      R(['YES', 'COLD']),
      R([], { ...there, still: 'hush' })], 3).concat([[yes()]]);
  }
  const aimed = toward(sem, w, m);
  if (aimed) return aimed;
  if (w.hum === 0 && w.present) { // whatever is said to it in the dark, it is the noise it is listening for
    if (s({ who: st, p: 'SILENT' }) || s({ who: st, p: 'SOUND', neg: true }) || s({ who: null, p: 'SILENT' })) return [[R(['NO', 'NO NO']), R(['NO', 'SOUND ~'])]];
    if (sem.clauses.some(c => c.subj.some(x => x.ref === 'station') || !c.subj.length)) return [[R(['SOUND ~', 'YOU SOUND ~'], { still: 'under' }), R(['YOU ~', 'SOUND SOUND ~']), R(['ME HOLD YOU', 'SOUND ~'], { still: 'leg' })]];
  }
  const both = sem.clauses.some(c => c.subj.length > 1 && c.subj.some(x => x.ref === 'deep') && c.subj.some(x => x.ref === 'station') && c.preds.some(q => q.p === 'KIN' && !q.neg));
  if (both || (s({ who: ['deep', ...st], p: 'KIN' }) && sem.tense !== 'before')) {
    if (sem.clauses.some(c => c.subj.some(x => x.ref === 'deep') && c.preds.some(q => q.is?.mods.includes('SMALL')))) return [[no('ME BIG KIN'), R(['ME BIG', 'YOU SMALL KIN']), R(['_ME SMALL KIN', 'ME BIG KIN'])], [R('ME BIG')]];
    if (sem.clauses.some(c => c.subj.some(x => x.ref === 'station') && c.preds.some(q => q.is?.mods.includes('BIG')))) return [[R(['BIG ~', 'YOU SMALL KIN']), R(['YOU SMALL', '^YOU BIG KIN']), no('YOU SMALL KIN')], [R('YOU SMALL')]];
    m.warmth += 2;
    return [[yes('KIN'), R(['YES', 'ME YOU KIN'], { depth: .12 }), R(['KIN KIN', 'YOU SOUND']), R(['YES', 'ME KIN', 'YOU KIN'], { depth: .12 })], [R(['YOU SOUND', 'ME SOUND'])]];
  }
  if (late && !w.holding && sem.tense !== 'before' && (s({ who: ['deep', null], p: 'LETGO' }) || s({ who: st, p: 'LETGO' }))) return nth(told('letgo'), [
    no('^ME HOLD YOU'),
    R(['LETGO ~', 'ME HOLD YOU'], { still: 'hush' }),
    R(['_ME LETGO', '_SMALL KIN SILENT'], { still: 'lift' }),
    R([], { still: 'leg' }),
    R(['ME HOLD YOU ~']), R([], { still: 'blank' })]).concat([[R(['LETGO ~', 'NO'])]]);
  if (s({ who: st, p: 'HOLD' })) { m.warmth += 1; return [[yes('YOU HOLD', 'ME HOLD'), R(['YOU HOLD', 'ME HOLD YOU']), R(['YOU SMALL', 'YOU HOLD BIG KIN ~']), R(['HOLD HOLD', 'WARM'])], [yes('ME SOUND')]]; }
  if (s({ who: st, p: 'LETGO' })) return [[R(['LETGO ~', 'ME HOLD YOU ~']), no('ME HOLD YOU'), R(['YOU LETGO ~', '^ME HOLD YOU'])], [R(['YOU ~', 'YOU SOUND'])]];
  if (sem.tense === 'now' && (s({ who: st, p: 'COLD' }) || s({ who: st, p: 'WARM', neg: true }))) return [[R(['ME COME', 'ME HOLD YOU'], { cable: true }), R(['COLD ~', 'ME COME', 'ME WARM'], { depth: .1 }), w.storm && R(['YES', 'COLD ABOVE', 'ME HOLD YOU'], { cable: true })], [R('ME COME', { depth: .15 })]];
  if (s({ who: st, p: 'WARM' }) && sem.tense === 'now') { if (w.storm) return [[no('COLD ABOVE', 'ME HOLD YOU'), R(['WARM ~', 'BIG COLD ABOVE'])], [no()]];
    m.warmth += 1; return [[yes('YOU WARM', 'ME WARM'), R(['WARM', 'YOU SOUND']), R(['YOU WARM', 'YOU SOUND', 'WARM WARM'])], [yes('YOU SOUND')]]; }
  if (s({ who: ['deep'], p: 'WARM' }) && !w.storm && w.hum > 0 && sem.tense === 'now') { m.warmth += 1; return [[yes('ME WARM', 'YOU SOUND'), R(['ME WARM', 'YOU WARM ~'])], [yes('ME SOUND')]]; }
  if (sem.tense === 'now' && (s({ who: st, p: 'HUNGER' }) || s({ who: st, p: 'FOOD', neg: true }))) { m.told.hungry = true; return [[R(['^FOOD COME', 'ME GO'], { shoal: true }), R(['HUNGER ~', '^FOOD COME'], { shoal: true }), yes('FOOD COME', 'YOU FOOD')], [R('YOU ~')]]; }
  if (sem.tense === 'now' && s({ who: st, p: 'FOOD' })) return [[yes('YOU FOOD', 'WARM'), R(['YOU FOOD', w.hungry ? 'ME HUNGER' : 'ME FOOD']), yes('FOOD FOOD')], [R('YOU SOUND')]];
  if (s({ who: st, p: 'SILENT', tense: 'now' }) || s({ who: st, p: 'SOUND', neg: true, tense: 'now' }))
    return late ? nth(told('now silent'), [R(['NO', 'YOU SOUND'], { still: 'hush' }), R(['_SMALL KIN SILENT', 'SMALL KIN SOUND']), R(['YOU SOUND', 'ME HOLD YOU'], { still: 'leg' })], 2)
      : [[no('YOU SOUND'), R(['YOU SOUND', 'ME ~']), R(['NO NO', 'YOU SOUND', 'WARM'])], [R('YOU SOUND')]];
  return null;
}

// It does not know. It says what it does know, or goes to look, or listens for them. Only now and then does it hand the question back.
function dunno(ref, tense, w, told = []) {
  const f = p => facts(ref, p, w), out = [];
  if (ref === 'kin') return [[R(['KIN GO', '_KIN SOUND']), R('KIN SOUND ~', { call: true, after: true }), R(['_KIN COME', '_KIN GO'])], [R('KIN ~')]];
  if (tense === 'notyet') out.push([...f('now').slice(0, 2).map(t => R(t)), ...f('before').slice(0, 2).map(t => R(t))]);
  if (tense === 'before') out.push([...f('before').slice(0, 3).map(t => R(t)), R(['_ME BELOW', '_ME SOUND'])]);
  if (tense === 'now') out.push([...f('now').slice(0, 3).map(t => R(t)), ...(w.depth > .15 && !w.holding && ['moon', 'light', 'above'].includes(ref) ? f('before').slice(0, 2).map(t => R(t, { depth: .1 })) : f('before').slice(0, 2).map(t => R(t)))]);
  return [...out, told.slice(0, 2).map(t => R([t + ' ~', 'YOU ~'])), [R('YOU ~')]];
}

// What it has to say when somebody holds out a name and a flat line. Kept short, and only what it would know.
const KNOWS = {
  now: {
    deep: w => [w.night >= 4 && R(['ME BIG', 'ME SOFT']), w.holding && R(['ME HOLD', 'ME HOLD YOU'])],
    station: w => [R(['YOU ABOVE', 'YOU SOUND']), w.night >= 4 && R(['YOU SMALL KIN', 'YOU SOUND']), !w.soft && R(['YOU HARD', 'YOU WARM'])],
    kin: w => [w.past.kin && R(['KIN GO', '_KIN SOUND']), w.past.kin && R(['BIG KIN', 'BIG KIN GO'])],
    ship: w => [w.past.seal && !w.ship && R(['_HARD STRANGER ABOVE', '_SOFT STRANGER COME'])],
    storm: w => [w.past.storm && !w.storm && R(['_BIG COLD ABOVE', '_ME HOLD YOU'])],
  },
  before: {
    deep: w => [w.night >= 4 && R(['_ME SMALL', '_KIN HOLD ME']), w.night >= 4 && R(['_ME KIN KIN', '_KIN GO']), R(['_ME COME', '_YOU SOUND'])],
    station: () => [R(['_YOU SOUND', '_ME COME']), R(['_YOU SOUND SOUND', '_ME ABOVE'])],
    storm: w => [w.past.hold && R(['_BIG COLD ABOVE', '_ME HOLD YOU'])],
  },
  notyet: {
    deep: w => [R(['^ME GO', '^ME COME']), w.night >= 5 && R(['^ME HOLD YOU'])],
    kin: () => [R(['^KIN COME ~'], { call: true, after: true })],
  },
};

function answerOpen(sem, w, m) {
  const T = TICK[sem.tense], c = sem.clauses[0];
  // "light above?" asks whether it is; so does "dark cold?"
  if (sem.clauses.length === 1 && c.subj.length === 1 && !c.preds.length) {
    const x = c.subj[0], last = x.mods.at(-1);
    if (x.place) { c.preds = [{ p: x.place, neg: false, more: 1, obj: null }]; x.place = null; }
    else if (['COLD', 'WARM', 'DARK', 'LIGHT'].includes(x.head) && last && !['BIG', 'SMALL'].includes(last)) { c.preds = [{ p: x.head, neg: false, more: 1, obj: null }]; c.subj = [{ head: last, mods: x.mods.slice(0, -1), place: null, more: 1, ref: last === 'HARD' ? 'bell' : last.toLowerCase() }]; }
  }
  const aimed = toward(sem, w, m);
  if (aimed) return aimed;
  if (c.preds.length) {
    if (!c.subj.length) {
      const p = c.preds[0].p, who = ['deep', 'station', 'ship', 'storm', 'moon', 'lamp', 'seal', 'kin', 'food', 'bell', 'calf', 'below', 'above'];
      const line1 = who.filter(r => truth(r, p, sem.tense, w) === true && !(r === 'calf' && w.night < 6))
        .flatMap(r => NAMES[r].filter(n => !n.split(' ').includes(p)).map(n => `${T}${n} ${p}`));
      const strong = line1.slice(0, 4).map(t => R(t));
      const opp = mirror(p) && who.filter(r => truth(r, mirror(p), sem.tense, w) === true && r !== 'calf').map(r => R(['NO', `${T}${NAMES[r][0]} ${mirror(p)}`]));
      return [strong, opp, [R([`${p} ~`, `YOU ${p} ~`]), R([`${p} ~`, 'ME SOUND'])]];
    }
    const v = holds(sem, w), ref = c.subj[0].ref, q = (v === false && c.preds.find(k => truth(c.subj[0].ref, k.p, sem.tense, w) === !!k.neg)) || c.preds[0], N = NAMES[ref] || ['YOU'];
    if (ref === 'station' && q.p === 'STRANGER' ) { m.told.stranger = (Number(m.told.stranger) || 0) + 1; return [[R('YOU KIN'), R(['STRANGER ~', 'YOU KIN'])], [R(['YOU ~']), R('YOU SOUND')]]; }
    if (ref === 'station' && sem.tense === 'notyet' && (q.p === 'SOUND' || q.p === 'SILENT' || q.p === 'GO')) return w.night >= 7
      ? [[R([`^SMALL KIN ${q.p} ~`, '^YOU ~']), R(['^YOU ~', 'YOU SOUND'])]] : q.p === 'SOUND' && !q.neg ? [[R(['^YOU SOUND', '^ME SOUND']), yes('^YOU SOUND')], [R(['^YOU ~'])]] : [[R(['NO NO', '^YOU SOUND']), no('^YOU SOUND', '^ME SOUND')], [R(['^YOU SOUND'])]];
    if (ref === 'deep' && ['COME', 'GO', 'HOLD', 'LETGO'].includes(q.p) && sem.tense !== 'before') return obey(q, { ...sem, open: false }, w, m);
    if (ref === 'station' && c.subj[0].head === 'KIN' && sem.tense === 'before' && q.p === 'WARM' && w.night >= 6) { m.grave = w.night; m.hush = true; return [[yes('_SMALL KIN COLD')], [R('_SMALL KIN COLD')]]; }
    if (ref === 'calf' && w.night < 6) return [[R('YOU SOUND', { visit: true }), R(['YOU SMALL KIN', 'YOU SOUND'], { visit: true })]];
    if (ref === 'calf') {
      m.grave = w.night; m.hush = true;
      const v = holds(sem, w);
      if (v !== null) return [[(v ? yes : no)(q.neg === v ? `${T}SMALL KIN ${mirror(q.p)}` : `${T}SMALL KIN ${q.p}`)], [(v ? yes : no)('SMALL KIN BELOW', 'COLD'), (v ? yes : no)('_SMALL KIN SOUND', '_SMALL KIN SILENT')]];
      return [[R(['_SMALL KIN SOUND', '_SMALL KIN SILENT']), R(['SMALL KIN BELOW', 'COLD'])], [R('YOU ~')]];
    }
    const told = N.filter(n => !n.split(' ').includes(q.p)).map(n => `${T}${n}${q.neg ? ' NO' : ''} ${q.p}`);
    if (v === true) return [told.flatMap(t => [yes(t), R(['YES', 'YES'])]), told.map(t => R(t)), facts(ref, sem.tense, w).map(t => R(t))];
    if (v === false) {
      const other = mirror(q.p), t2 = N.filter(() => truth(ref, other, sem.tense, w) === true).map(n => `${T}${n} ${other}`);
      const then = sem.tense === 'before' ? [] : N.filter(n => !n.split(' ').includes(q.p) && truth(ref, q.p, 'before', w) === true && !w[ref]).map(n => no(`_${n} ${q.p}`));
      return [t2.map(t => (q.neg ? yes(t) : no(t))), sem.tense === 'notyet' ? then : [], facts(ref, sem.tense, w, [q.p]).map(t => no(t)), facts(ref, sem.tense, w).map(t => no(t)), [no()]];
    }
    return dunno(ref, sem.tense, w, told);
  }
  const s = c.subj[0], ref = s.ref;
  if (c.subj.length > 1) return [[R('ME YOU KIN'), R(['ME SOUND YOU SOUND']), R(['ME BELOW', 'YOU ABOVE'])], [R('ME SOUND')]];
  if (ref === 'calf' && sem.tense === 'before') return [w.night >= 6 && [R(['_SMALL KIN SOUND', '_SMALL KIN SILENT']), R(['_ME HOLD SMALL KIN'])], [R('_SMALL KIN SOUND')], [R('YOU SOUND')]].filter(Boolean);
  if (ref === 'station' && sem.tense === 'before') return [KNOWS.before.station(w), [R('_YOU SOUND')], [R('YOU SOUND')]];
  if (ref === 'station' && sem.tense === 'notyet') return w.night >= 7 ? [[R(['^SMALL KIN ~', '^SOUND ~']), R('^YOU ~')]] : [[R('^YOU SOUND'), R(['^YOU SOUND', '^ME COME'])], [R('^YOU ~')]];
  const more = (KNOWS[sem.tense][ref]?.(w) || []).filter(Boolean);
  const f = facts(ref, sem.tense, w);
  if (!f.length && !more.length) return dunno(ref, sem.tense, w);
  const last = t => t.split(' ').at(-1), pairs = f.map((t, i) => { const o = f.slice(i + 1).find(x => last(x) !== last(t)); return o ? R([t, o]) : R(t); });
  return [[...more, ...f.slice(0, 5).map(t => R(t)), ...pairs.slice(0, 2)], facts(ref, 'before', w).slice(0, 3).map(t => R(t)), facts(ref, 'notyet', w).slice(0, 2).map(t => R(t)),
    [R([`${NAMES[ref]?.[0] || s.head} ~`, 'ME SOUND']), R([`${s.head} ~`, 'YOU ~'])]];
}

// "DARK." "COLD COLD." Said of nothing in particular: so, is anything?
function remark(sem, w) {
  const q = sem.clauses[0].preds[0] || { p: sem.clauses[0].subj[0].head, neg: sem.clauses[0].denied }, T = TICK[sem.tense];
  const who = ['below', 'above', 'storm', 'moon', 'ship', 'deep', 'station', 'seal', 'bell', 'food'];
  const tell = p => who.filter(r => truth(r, p, sem.tense, w) === true && !NAMES[r][0].split(' ').includes(p)).slice(0, 4).map(r => `${T}${NAMES[r][0]} ${p}`);
  const so = tell(q.p), other = tell(mirror(q.p));
  return q.neg ? [other.map(t => yes(t)), so.map(t => no(t))] : [so.map(t => yes(t)), other.map(t => no(t))];
}

function weigh(sem, w, m) {
  if (sem.clauses.length === 1) {
    const { subj, preds } = sem.clauses[0];
    if (!subj.length || (!preds.length && subj.length === 1 && !subj[0].place && !subj[0].mods.length && !['ME', 'YOU', 'KIN', 'STRANGER'].includes(subj[0].head))) return [...remark(sem, w), ...judge(sem, w, m)];
  }
  return judge(sem, w, m);
}

function judge(sem, w, m) {
  const c = sem.clauses[0], q = c.preds[0], T = TICK[sem.tense];
  // told that something is coming, it does not argue: it has known you to be right about that
  const word = sem.tense === 'notyet' && q?.p === 'COME' && !q.neg && ['ship', 'storm', 'cold'].includes(c.subj[0]?.ref);
  const v = word ? truth(c.subj[0].ref, 'COME', 'notyet', w) || null : holds(sem, w);
  const ref = c.subj[0]?.ref ?? 'deep', N = NAMES[ref];
  const about = facts(ref, sem.tense, w, q ? [q.p] : []);
  if (!q && !c.denied && sem.tense === 'now' && sem.clauses.length === 1 && c.subj.length === 1 && ['station', 'kin'].includes(ref) && c.subj[0].head === 'KIN' && knowsKin(w))
    return ref === 'station' ? [[yes('SMALL KIN SOUND'), R(['SMALL KIN', 'YOU SMALL KIN']), yes('YOU SMALL KIN')]] : [[R(['KIN ~', 'KIN GO']), R(['KIN GO', '_KIN SOUND'])], [R('KIN ~')]];
  const own = q && !q.is ? N.filter(n => !n.split(' ').includes(q.p)).map(n => `${T}${n}${q.neg ? ' NO' : ''} ${q.p}`) : N.map(n => `${T}${n}`);
  if (v === true) {
    if (sem.clauses.length > 1) return [[yes('ME YOU KIN'), yes('ME SOUND YOU SOUND'), yes('YOU SOUND')], [R(['YOU SOUND'])]];
    const known = [KNOWS[sem.tense][ref]].flatMap(f => (f && ref !== 'deep' && ref !== 'station' ? f(w).filter(Boolean).map(c => ({ ...c, say: ['YES', ...c.say] })) : []));
    return [[...known, ...own.map(t => yes(t)), ...about.slice(0, 2).map(t => R(!own[0] || own[0] === t ? [t] : [own[0], t]))], own.map(t => R(t)), about.slice(0, 4).map(t => yes(t)), about.map(t => R(t))];
  }
  if (v === false) {
    const wrong = sem.clauses.find(k => clauseTruth(k, sem.tense, w) === false) || c, of = k => truth(wrong.subj[0]?.ref ?? 'deep', k.p, sem.tense, w), x = wrong.preds.find(k => of(k) === !!k.neg) || wrong.preds.find(k => of(k) !== null) || wrong.preds[0];
    const r = wrong.subj[0]?.ref ?? 'deep', out = [];
    if (x) {
      const other = mirror(x.p), NN = NAMES[r].filter(n => !n.split(' ').some(k => k === x.p || k === other));
      if (!x.neg && truth(r, other, sem.tense, w) === true) out.push(...NN.map(n => no(`${T}${n} ${other}`)));
      if (x.neg && truth(r, x.p, sem.tense, w) === true) out.push(...NN.map(n => no(`${T}${n} ${x.p}`)));
      // right thing, wrong time
      for (const t of ['before', 'now', 'notyet']) if (t !== sem.tense && !x.neg && truth(r, x.p, t, w) === true) out.push(...NN.map(n => R(['NO', `${TICK[t]}${n} ${x.p}`])));
    }
    const f = facts(r, sem.tense, w, x ? [x.p] : []);
    return [out.slice(0, 2), out.slice(2, 6), f.slice(0, 4).map(t => no(t)), facts(r, 'before', w).slice(0, 3).map(t => no(t)), f.map(t => R(t)), [no('YOU ~'), no()]];
  }
  // It cannot tell. It takes your word for it, or goes and looks, or says what it does know.
  if (sem.tense === 'notyet') {
    if (ref === 'station') return [[...own.slice(0, 1).map(t => R([t + ' ~', 'YOU SOUND'])), R(['^YOU SOUND', '^ME SOUND']), R(['^ME COME', '^YOU SOUND'])], [R('^YOU SOUND')]];
    if (ref !== 'deep' && q) { const k = ref + ':' + q.p; if (!m.promised.some(p => p.k === k)) m.promised.push({ k, ref, p: q.p, night: w.night }); }
    return [[...own.map(t => R([t, 'YES'])), ...own.map(t => R(t)), ...own.slice(0, 1).map(t => R(['YES', t, t]))], [R(['^ME SOUND'])]];
  }
  if (sem.tense === 'before') return [[...facts(ref, 'before', w).slice(0, 2).map(t => R(t)), R(['_ME BELOW', '_ME SOUND']), R(['_ME BELOW', '_YOU SOUND'])], [R('_ME SOUND')]];
  const look = ['ship', 'seal', 'kin', 'food', 'moon', 'light'].includes(ref) && w.depth > .15 && !w.holding ? { depth: .1 } : undefined;
  return [[...about.slice(0, 3).map(t => R(t, look)), ...own.slice(0, 1).map(t => R([t + ' ~', ref === 'station' ? 'YOU SOUND' : 'ME SOUND'], look))], [R('YOU ~')]];
}

function followUp(w, m, rand, said = []) {
  const near = [];
  const add = (cond, ...t) => cond && near.push(...t.map(x => R(x)));
  if (w.night >= 6) { // it has other things on its mind
    add(w.hungry, 'ME HUNGER'); add(true, 'SMALL KIN SOUND', 'YOU SOUND', 'YOU WARM ~'); add(w.night === 6, '_SMALL KIN SILENT'); add(w.dawn < .1, 'DARK ABOVE');
  } else {
    add(w.night < 4, 'YOU ~');
    add(w.depth > .4, 'ME BELOW'); add(w.depth <= .2, 'ME ABOVE');
    add(w.hungry, 'ME HUNGER'); add(!w.hungry && w.night >= 4, 'YOU HUNGER ~');
    add(w.moon > .4, 'BIG LIGHT ABOVE'); add(w.lampOn && w.winch === 'lamp', 'SMALL LIGHT BELOW'); add(w.moon <= .1 && w.dawn < .1, 'DARK ABOVE');
    add(w.storm, 'BIG COLD ABOVE', 'YOU COLD ~'); add(!w.storm && w.night >= 5, 'YOU WARM ~', '_BIG COLD ABOVE');
    add(w.night === 3, '_BIG HARD STRANGER ABOVE'); add(w.night >= 4 && !!w.past.kin, '_KIN COME'); add(w.night >= 4, 'SMALL KIN SOUND');
  }
  const fresh = near.filter(c => !m.strays.includes(c.say[0]) && !words(c.say[0]).every(x => said.includes(x))); // it does not bring the same thing up twice in a night
  if (!fresh.length) return null;
  const f = speak(m, [fresh], rand, w);
  if (f) m.strays.push(f.say[0]);
  return f;
}

const mark = ws => ws.includes('SMALL') && ws.includes('BELOW') && ws.length <= 3 && ws.every(x => ['SMALL', 'BELOW', 'HARD', 'SOFT'].includes(x));

// w is read, m is changed. Returns { songs: [sentence], effects: [{...}] }.
// `brief` is for when somebody is still waiting for the answer to something else: it does not start a new subject.
export function respond(w, m, sentence, rand, { brief = false } = {}) {
  let sem = parse(sentence, 'station');
  const asked = m.asked && parse(m.asked, 'deep');
  const songs = [], effects = [];
  const put = c => { if (!c) return false; songs.push(...c.say.map(line)); if (c.effect) effects.push(c.effect); m.recent.push(c.say.join('/') || '-'); if (m.recent.length > 24) m.recent.shift(); return true; };
  m.turns++;
  for (const x of sentence.words) if (!m.vocab.includes(x)) m.vocab.push(x);

  const due = m.pending; m.pending = null; m.hush = false; // something it said it would do
  let groups;
  if (!sem.ok) {
    const w0 = sentence.words;
    groups = [[R(`${w0[0]} ~`), R(`${w0.at(-1)} ~`), R([`${w0.slice(0, 2).join(' ')} ~`, 'YOU ~'])]];
  } else if (sentence.words.includes('KIN') && !knowsKin(w)) {
    groups = [[R('KIN ~', { call: true, after: true }), R('KIN SOUND ~', { call: true, after: true }), R(['KIN ~', 'KIN KIN ~'], { call: true, after: true })]];
  } else if (sem.tense !== 'before' && ['YOU', 'KIN', 'GO'].every(x => sentence.words.includes(x)) && !['SMALL', 'NO', 'ME'].some(x => sentence.words.includes(x))) {
    // go with them
    groups = [[R(['KIN GO', 'ME HOLD YOU']), R(['KIN GO', 'ME SOUND'])]];
  } else if (w.night >= 3 && w.winch !== 'bell' && sem.tense === 'now' && mark(sentence.words)) {
    // the thing on the bottom that the chart has down as rock
    if (w.night >= 6) { m.grave = w.night; m.hush = true; }
    groups = w.night >= 6 && !sentence.words.includes('HARD') && (m.told.mark = (Number(m.told.mark) || 0) + 1) > 1 ? heart(parse(line('SMALL KIN BELOW'), 'station'), w, m)
      : [[(sentence.words.includes('HARD') ? no : yes)('SMALL SOFT BELOW')].map(c => ({ ...c, effect: { visit: true, after: true } }))];
  } else if (sem.bare) {
    if (asked?.clauses.length && asked.clauses[0].preds.length && !sem.open) {
      // yes or no to what it asked: the same as saying the thing itself
      const a = { ...asked, open: false, particle: null, clauses: asked.clauses.map(c => ({ ...c, preds: c.preds.map(q => ({ ...q, neg: sem.particle === 'NO' ? !q.neg : q.neg })) })) };
      groups = [...(heart(a, w, m) || []), ...weigh(a, w, m)];
    } else if (sem.open) groups = [[R([`${sem.particle} ~`, 'YOU ~']), yes('YOU SOUND'), yes('ME SOUND')]];
    else groups = sem.particle === 'YES' ? [[yes('YOU SOUND'), yes('ME SOUND'), R(['YES', 'YES']), R(['YES', 'YOU ~'])]] : [[R(['NO ~', 'YOU ~']), R(['NO ~', 'YOU SOUND']), R(['YOU ~', 'ME SOUND'])]];
  } else {
    sem = complete(sem, asked);
    const o = orders(sem);
    groups = (sem.particle === 'NO' && !sem.open && sem.clauses[0].preds.length && !denies(sem) && w.night < 6 ? null : heart(sem, w, m)) || (o && obey(o, sem, w, m)) || (sem.open ? answerOpen(sem, w, m) : weigh(sem, w, m));
    if (!sem.open) groups = groups.concat(weigh(sem, w, m));
  }
  const last = [[R('YOU SOUND'), R('ME SOUND'), R(['ME SOUND', 'YOU ~'])]];
  const got = speak(m, groups.filter(g => g && g.length), rand, w) || speak(m, w.hum > 0 ? last : [[R('YOU ~'), R('ME SOUND')]], rand, w) || R(sentence.words[0] + ' ~');
  put(got);
  const moved = effects.some(e => e.depth !== undefined || e.cable !== undefined || e.visit);
  if (!songs.length) { m.asked = null; return { songs, effects }; } // it has heard, and that is all
  if (brief) { while (songs.length > 1 && songs.at(-1).open) songs.pop(); }
  else if (due && !moved && !m.hush && !(w.holding && due !== 'HOLD') && !(sem.ok && orders(sem))) {
    const up = due === 'COME' || due === 'ABOVE';
    put(speak(m, [[R('ME ' + due, due === 'HOLD' ? { cable: true } : { depth: up ? Math.max(.08, w.depth - .3) : Math.min(.8, w.depth + .3) })]], rand, w));
  } else if (songs.length < 3 && !songs.at(-1).open && !sem.open && !m.hush && m.turns - (m.strayed ?? -9) > 2 && rand() < .35) {
    // now and then, a new subject; never hard on the heels of a question, or of anything that matters
    const w2 = { ...w, ...(effects.at(-1)?.depth ? { depth: effects.at(-1).depth } : {}) };
    const f = followUp(w2, m, rand, [...songs, sentence].flatMap(s => s.words));
    if (f && !songs.some(s => key(s) === f.say[0])) { put(f); m.strayed = m.turns; }
  }
  m.asked = songs.at(-1).open ? songs.at(-1) : null;
  return { songs, effects };
}

// What it says when something happens in the water that nobody sang about.
export function notice(w, m, what, rand) {
  if (what.kind === 'bell') w = { ...w, ringing: true };
  const T = {
    lampOn: [[R(['LIGHT COME', 'SMALL LIGHT']), R('LIGHT COME'), R('LIGHT BELOW'), R(['LIGHT', 'LIGHT', 'YOU LIGHT ~'])], [R('LIGHT')]],
    lampOff: [[R(['LIGHT GO', 'DARK']), R('DARK BELOW'), R(['DARK', 'ME SOUND']), R(['_LIGHT BELOW', 'DARK'])], [R('LIGHT GO')]],
    herringFed: [[R(['FOOD COME', 'ME FOOD'], { fed: true }), R(['FOOD FOOD', '_ME HUNGER', 'ME FOOD'], { fed: true })]],
    herringFull: [[R(['ME FOOD', 'YOU HUNGER ~']), R(['FOOD SILENT', 'ME FOOD']), R(['ME FOOD', 'YOU FOOD ~'])]],
    bell: [[R(['HARD COME', 'HARD SOUND']), R(['SMALL HARD', 'SMALL HARD SOUND']), R(['HARD BELOW', 'ME SOUND', 'HARD SOUND'])]],
    raised: [[R(what.item === 'lamp' ? 'LIGHT GO' : what.item === 'bell' ? 'HARD GO' : 'FOOD GO')]],
  }[what.kind];
  // somebody said that this would happen
  const ref = { lampOn: ['lamp', 'light', 'moon'], herringFed: ['food'], herringFull: ['food'], bell: ['bell'] }[what.kind] || [], kept = m.promised.findIndex(p => ref.includes(p.ref) && p.p === 'COME');
  if (kept >= 0) { m.promised.splice(kept, 1); T.unshift([R(['YES', what.kind === 'bell' ? 'HARD COME' : ref[0] === 'food' ? 'FOOD COME' : 'LIGHT COME', 'YES'], what.kind === 'herringFed' ? { fed: true } : undefined)]); }
  const c = speak(m, [...T, [R('YOU ~'), R('ME SOUND')]], rand, w);
  if (!c) return { songs: [], effects: [] };
  m.recent.push(c.say.join('/')); if (m.recent.length > 24) m.recent.shift();
  const songs = c.say.map(line);
  m.asked = songs.at(-1).open ? songs.at(-1) : null;
  return { songs, effects: c.effect ? [c.effect] : [] };
}

export const learn = (m, list) => { for (const x of list) if (WORDS[x] && !m.vocab.includes(x)) m.vocab.push(x); };

// One creature starts a sentence and another finishes it. Fills in who or what an answer is about from the question it answers.
// With `inherit`, an answer in the ordinary register to a question about before or not yet is about that time as well.
export function complete(sem, asked, inherit = true) {
  if (!sem.ok || sem.open || sem.clauses.length !== 1 || !asked?.clauses.length) return sem;
  const c = sem.clauses[0], q = asked.clauses[0];
  if (!q.subj.length || q.preds.length) return sem;
  if (!c.subj.length) c.subj = q.subj;
  else if (!c.preds.length && c.subj.length === 1 && !c.subj[0].place && !['ME', 'YOU', 'STRANGER'].includes(c.subj[0].head) && c.subj[0].head !== q.subj[0].head) {
    const h = c.subj[0];
    c.preds = [{ p: h.head, neg: !!c.denied, more: h.more, obj: null, ...(h.mods.length ? { is: h } : {}) }];
    c.subj = q.subj;
  } else return sem;
  if (inherit && sem.tense === 'now') sem.tense = asked.tense;
  if (sem.tense === 'before' && c.preds.some(p => !p.neg && ['SILENT', 'COLD', 'BELOW', 'GO'].includes(p.p))) c.subj = c.subj.map(s => (s.ref === 'station' && s.head === 'KIN' ? { ...s, ref: 'calf' } : s));
  return sem;
}
