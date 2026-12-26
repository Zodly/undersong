// A player who knows everything. Used to prove the game can be finished from wherever it happens to be.
import { BEATS } from '../src/core/script.js';
import { line } from '../src/core/grammar.js';
import { WORDS, mirror } from '../src/core/lexicon.js';

export const ANSWERS = { n1_breath: 'ME', n1_finish: 'YOU GO', bell: 'SILENT', seal: 'SOUND', boat: 'NO', side: 'SOFT', tow: 'WARM', n2_below: 'BELOW', n2_dark: 'DARK', n3_low: '_HARD STRANGER GO', n3_warn: '^STRANGER COME', n4_bring: 'ME HUNGER',
  n4_name: 'SMALL KIN', n4_friend: 'BIG KIN', n5_storm: 'YOU LETGO', n5_hold: 'YOU ABOVE', n5_long: 'ME COLD', n6_still: 'SILENT', n7_question: '^SMALL KIN SILENT' };
const WINCH = { n2_lamp: 'lamp', n3_bell: 'bell', n4_hunger: 'herring', n5_warm: 'lamp' };

export const ENDING_SONGS = { lie: ['YES', '^SMALL KIN SOUND', '^ME SOUND', 'SOUND', '^ME WARM'], truth: ['^SMALL KIN SILENT', 'SILENT', 'NO', '^ME SILENT', '^ME NO SOUND', 'DARK', '^HARD SILENT'],
  leaving: ['^ME GO', '^SMALL KIN GO', 'ME GO', '^ME BIG', '^SMALL KIN BIG'], confession: ['ME STRANGER', '^ME STRANGER', 'STRANGER', 'ME NO KIN', '_SMALL KIN SILENT', 'SMALL KIN BELOW', 'KIN BELOW SILENT'],
  letgo: ['YOU LETGO', 'LETGO', 'LETGO ME', '^YOU GO'], hold: ['YOU HOLD', 'HOLD ME', '^ME HOLD YOU', 'HOLD'], invitation: ['YOU COME', 'COME ABOVE', '^YOU COME', '^ME COME'], kin: ['ME KIN', 'YOU KIN', 'ME YOU KIN', '^YOU KIN'], silence: [] };

export function sing(g, text) {
  const s = line(text), out = [];
  for (const w of s.words) if (!g.state.shapes[w]) {
    if (!g.state.shapes[mirror(w)]) throw new Error(`${w} cannot be known yet at ${BEATS[g.state.beat].id}`);
    out.push(...g.dispatch({ type: 'turn', shape: mirror(w) }));
  }
  return [...out, ...g.dispatch({ type: 'sing', sentence: s })];
}

// One sensible move. `last` is the final sentence, or null to say nothing.
export function move(g, last = ANSWERS.n7_question) {
  const p = g.state.prompt, b = BEATS[g.state.beat];
  if (p.kind === 'advance') return g.dispatch({ type: 'advance' });
  if (p.kind === 'end') return [];
  if (p.free) return g.dispatch({ type: 'wait' });
  if (p.want === 'tear') return g.dispatch({ type: 'tear', shape: g.state.order.find(id => !g.state.shapes[id].torn) ?? '' }).concat(g.state.prompt.want === 'tear' ? g.dispatch({ type: 'turn', shape: g.state.order.find(id => !g.state.shapes[id].turned) }) : []);
  if (p.want === 'winch') { if (g.state.world.winch) g.dispatch({ type: 'winch', item: null }); return g.dispatch({ type: 'winch', item: WINCH[b.id] }); }
  if (p.want === 'lamp') {
    if (g.state.world.winch !== 'lamp') return g.dispatch({ type: 'winch', item: 'lamp' });
    return g.dispatch({ type: 'lamp', on: !g.state.world.lampOn });
  }
  if (p.want === 'restart') return g.dispatch({ type: 'restartGenerator' });
  if (b.id === 'n7_question') return last ? sing(g, last) : g.dispatch({ type: 'wait' });
  return sing(g, ANSWERS[b.steps[g.state.step].reply?.id] ?? ANSWERS[b.id]);
}
export function finish(g, last, limit = 1200) {
  let k = 0;
  while (g.state.prompt.kind !== 'end') { if (++k > limit) throw new Error(`stuck at ${BEATS[g.state.beat].id} step ${g.state.step}`); move(g, last); }
  return k;
}
export const ALL = Object.keys(WORDS);
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
