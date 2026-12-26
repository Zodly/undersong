import test from 'node:test';
import assert from 'node:assert/strict';
import { respond, newMind, newWorld, holds, learn, mindParse, truth } from '../src/core/mind.js';
import { line, key, grammatical, validSentence } from '../src/core/grammar.js';
import { ALL, rng } from './solver.js';

const world = (over = {}) => ({ ...newWorld(), night: 5, present: true, depth: .3, ...over });
const mind = () => { const m = newMind(); learn(m, ALL); return m; };
const say = (w, text, seed = 1, m = mind()) => respond(w, m, line(text), rng(seed)).songs.map(key);

test('it corrects what is not so', () => {
  for (let i = 0; i < 20; i++) {
    assert.match(say(world(), 'YOU SMALL', i).join('/'), /^NO|BIG/);
    assert.match(say(world(), 'HARD STRANGER ABOVE', i)[0], /^NO/);
    assert.match(say(world(), 'ME SILENT', i).join('/'), /NO|YOU SOUND/);
  }
});
test('it answers what it is asked', () => {
  for (let i = 0; i < 20; i++) {
    assert.match(say(world({ hungry: true }), 'YOU HUNGER ~', i).join('/'), /^YES/);
    assert.match(say(world({ hungry: false }), 'YOU HUNGER ~', i).join('/'), /^NO/);
    assert.match(say(world({ storm: true }), 'COLD ~', i).join('/'), /BIG COLD|COLD/);
  }
});
test('it does as it is asked when it can, and the sounder shows it', () => {
  const r = respond(world({ depth: .6 }), mind(), line('YOU COME'), rng(3)); assert.ok(r.effects.some(e => e.depth < .6));
  assert.ok(respond(world({ depth: .3 }), mind(), line('GO'), rng(3)).effects.some(e => e.depth > .3));
  assert.match(say(world({ storm: true, holding: true }), 'YOU LETGO').join('/'), /NO/);
});
test('told it is no kin, or that you are a stranger, it never says no', () => {
  for (let i = 0; i < 60; i++) for (const t of ['ME STRANGER', '^ME STRANGER', 'ME NO KIN', 'ME STRANGER ~']) { const a = say(world(), t, i).join('/'); assert.doesNotMatch(a, /NO/, `${t} -> ${a}`); assert.match(a, /YOU KIN/); }
});
test('every grammatical sentence gets a valid reply, true in the world, mostly not a stock one', () => {
  const r = rng(77); let stock = 0, total = 0; const lines = new Set(), lies = {};
  const worlds = [{}, { hungry: true }, { storm: true, holding: true }, { hum: 0, night: 6 }, { ship: 'freighter', night: 3 }, { moon: .8, lampOn: true, winch: 'lamp' }, { shoal: true, seal: true, depth: .7 }, { night: 7 }];
  for (let i = 0; i < 12000; i++) {
    const s = { words: Array.from({ length: 1 + Math.floor(r() * 6) }, () => ALL[Math.floor(r() * 24)]), register: ['low', 'mid', 'high'][Math.floor(r() * 3)], open: r() < .3 };
    const w = world(worlds[i % worlds.length]), m = mind(), a = respond(w, m, s, r);
    assert.ok(a.songs.length >= 1 && a.songs.length <= 6, key(s)); for (const x of a.songs) assert.ok(validSentence(x) && grammatical(x), key(x));
    if (!grammatical(s)) continue;
    total++; const k = a.songs.map(key).join('/'); lines.add(k); if (['YOU SOUND', 'ME SOUND', 'ME SOUND/YOU ~'].includes(k)) stock++;
    const after = { ...w }; for (const e of a.effects) { if (e.depth !== undefined) after.depth = e.depth; if (e.cable !== undefined) after.holding = e.cable; if (e.shoal) after.shoal = true; if (e.soft) after.soft = true; }
    for (const x of a.songs) { const q = mindParse(key(x)); if (!x.open && x.register === 'mid' && !q.bare && !['HOLD', 'BELOW', 'ABOVE'].some(p => x.words.includes(p)) && holds(q, after) === false) (lies[key(x)] ??= []).push(key(s)); }
  }
  assert.deepEqual(lies, {}); assert.ok(stock / total < .06, `stock ${stock}/${total}`); assert.ok(lines.size > 700, `${lines.size} different replies`);
});
test('it does not repeat itself to the same remark', () => { const m = mind(), w = world(), r = rng(9); const a = Array.from({ length: 6 }, () => respond(w, m, line('ME KIN'), r).songs.map(key).join('/')); assert.ok(new Set(a).size >= 4, a.join('  ')); });
test('what is true changes with the time it is said of', () => { const w = world({ past: { ship: true }, soon: {} }); assert.equal(truth('ship', 'ABOVE', 'now', w), false); assert.equal(truth('ship', 'ABOVE', 'before', w), true); });
test('asked or told something true of the small one that died, on the last nights, it agrees', () => {
  const w = world({ night: 6, past: { silent: true } });
  for (let i = 0; i < 30; i++) for (const t of ['_SMALL KIN SILENT', 'SMALL KIN BELOW', '_SMALL KIN COLD', 'SMALL KIN SILENT BELOW ~']) assert.match(say(w, t, i)[0], /^YES/, t);
});
test('a question is answered, and nothing else is brought up', () => {
  for (let i = 0; i < 200; i++) for (const t of ['YOU WARM ~', 'BELOW WARM ~', 'YOU HARD ~', 'DARK COLD ~']) assert.ok(say(world({ moon: .8, hungry: true }), t, i).length <= 2, t);
});
