import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, line, says, grammatical, validSentence } from '../src/core/grammar.js';
import { describe, ascii } from '../src/core/describe.js';
import { ALL, rng } from './solver.js';

const show = (text, who) => { const m = parse(line(text), who); return m.clauses.map(c => c.subj.map(s => s.ref + (s.place ? '@' + s.place : '')).join('+') + ':' + c.preds.map(p => (p.neg ? '!' : '') + p.p + (p.obj ? `(${p.obj.ref})` : '') + (p.more > 1 ? '*' + p.more : '')).join(',')).join(' | '); };
const cases = [
  ['ME COME', 'station:COME'], ['YOU SOUND', 'deep:SOUND'], ['ME HOLD YOU', 'station:HOLD(deep)'], ['SMALL KIN SOUND', 'station:SOUND'],
  ['SMALL KIN BELOW SILENT', 'calf@BELOW:SILENT'], ['SMALL KIN SILENT BELOW', 'calf:SILENT,BELOW'], ['_SMALL KIN SILENT', 'calf:SILENT'], ['SMALL KIN SILENT', 'station:SILENT'],
  ['HARD STRANGER ABOVE COME', 'ship@ABOVE:COME'], ['BIG COLD ABOVE COME', 'storm@ABOVE:COME'], ['SMALL LIGHT GO', 'lamp:GO'], ['COLD COLD', ':COLD*2'], ['SOUND', ':SOUND'],
  ['ME SOUND YOU SOUND', 'station:SOUND | deep:SOUND'], ['ME YOU KIN', 'station+deep:KIN'], ['ME NO SOUND', 'station:!SOUND'], ['SMALL KIN SOUND NO', 'station:!SOUND'], ['NO SOUND', ':!SOUND'],
  ['ME HOLD SMALL KIN', 'station:HOLD(station)'], ['LETGO ME', ':LETGO(station)'], ['YOU BIG KIN', 'deep:KIN'], ['SOFT STRANGER GO', 'seal:GO'], ['YOU COME ABOVE', 'deep:COME,ABOVE'],
];
for (const [t, want] of cases) test(`grammar: ${t}`, () => assert.equal(show(t), want));
test('the same words mean the other party when the singer sings them', () => { assert.equal(show('ME HOLD YOU', 'deep'), 'deep:HOLD(station)'); });
test('register is time, the breath is a question', () => {
  assert.equal(parse(line('_ME SOUND')).tense, 'before'); assert.equal(parse(line('^ME SOUND')).tense, 'notyet'); assert.ok(parse(line('YOU ~')).open);
  assert.ok(parse(line('NO')).bare); assert.equal(parse(line('YES ME SOUND')).particle, 'YES');
  assert.ok(says(parse(line('DARK')), { who: null, p: 'DARK' }));
});
test('nonsense from outside is refused', () => { for (const s of [null, {}, { words: [], register: 'mid', open: false }, { words: ['constructor'], register: 'mid', open: false }, { words: Array(7).fill('ME'), register: 'mid', open: false }, { words: ['ME'], register: 'toString', open: true }]) assert.equal(validSentence(s), false); });
test('random strings of words never break the parser, and most of them mean something', () => {
  const r = rng(5); let ok = 0;
  for (let i = 0; i < 20000; i++) ok += grammatical({ words: Array.from({ length: 1 + Math.floor(r() * 6) }, () => ALL[Math.floor(r() * 24)]), register: ['low', 'mid', 'high'][i % 3], open: i % 4 === 0 });
  assert.ok(ok > 15000, `${ok} of 20000`);
});
test('no two shapes share a description or a drawing', () => { assert.equal(new Set(ALL.map(describe)).size, 24); assert.equal(new Set(ALL.map(id => ascii(id))).size, 24); });
