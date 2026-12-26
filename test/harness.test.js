import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/core/game.js';
import { createHarness } from '../tools/play.mjs';
import { BEATS, ENDINGS } from '../src/core/script.js';
import { WORDS } from '../src/core/lexicon.js';
import { ANSWERS, ALL, rng, move } from './solver.js';

const IDS = new RegExp(`(?<![A-Za-z])(${ALL.filter(w => w !== 'NO').join('|')}|NO)(?![A-Za-z])`);
const GLOSSES = Object.values(WORDS).map(w => w.gloss).filter(g => g.includes(','));  // the one-word ones are ordinary English and are bound to turn up
const clean = (out, cmd) => { assert.doesNotMatch(out, IDS, `${cmd}\n${out.match(IDS)?.[0]} in: ${out.slice(0, 600)}`); for (const g of GLOSSES) assert.ok(!out.includes(g), `${cmd}: "${g}"`); assert.ok(!/undefined|NaN|\[object|null/.test(out), out); };

test('a whole game through the harness, with everything looked at, leaks nothing', () => {
  let g = createGame(), h = createHarness(g); const r = rng(4); let n = 0;
  const run = c => { g = createGame(JSON.stringify(g.state)); h = createHarness(g); const o = h.run(c); clean(o, c); n++; return o; };
  run(''); run('help');
  for (let i = 0; i < 1500 && !g.state.ending; i++) {
    const p = g.state.prompt, count = g.state.order.length, any = () => 1 + Math.floor(r() * count);
    if (p.kind === 'advance') { run(r() < .5 ? 'next' : 'go'); continue; }
    for (const c of ['desk', 'notebook', 'history 40', 'log', 'nonsense', 'wire']) if (r() < .5) run(c);
    for (const c of [`look ${any()}`, `turn ${any()}`, `gloss ${any()} some words`, `replay ${g.state.songs}`, 'winch lamp', 'lamp off', 'winch up', 'winch bell', `sing ${any()} ${any()} ${['low', 'middle', 'high'][i % 3]} ${i % 2 ? '?' : ''}`, 'sing 99', 'sing', 'restart']) if (r() < .35 && g.state.prompt.kind !== 'advance' && !g.state.ending) run(c);
    if (g.state.prompt.kind !== 'advance' && !g.state.ending) move(g);
  }
  assert.ok(g.state.ending && n > 200, `${n}`);
});
test('no line of the script or of any hint contains an id or a gloss', () => {
  const all = [...BEATS.flatMap(b => [...b.hints, JSON.stringify(b.steps, (k, v) => (['song', 'words', 'ask', 'then', 'vocab'].includes(k) ? undefined : v))]), ...Object.values(ENDINGS).map(e => [...e.epilogue, ...e.steps.map(s => s.text || '')].join('\n'))];
  for (const t of all) { assert.doesNotMatch(t, IDS); for (const g of GLOSSES) assert.ok(!t.includes(g), g); assert.doesNotMatch(t, /[\u2013\u2014]/); }
});
test('turning a shape over shows a new numbered shape, drawn the other way up', () => {
  const g = createGame(); while (!g.state.canTurn) move(g); const h = createHarness(g); h.run('go'); const id = g.state.order.indexOf('LIGHT') + 1, next = g.state.order.length + 1, o = h.run(`turn ${id}`);
  assert.match(o, new RegExp(`a new shape\\. Call it #${next}\\b`)); const a = h.run(`look ${id}`).split('\n').slice(1), b = h.run(`look ${next}`).split('\n').slice(1);
  assert.deepEqual(a.map(l => l.replace(/\./g, ' ')).reverse(), b.map(l => l.replace(/\./g, ' ')));
});
test('before the thin paper, nothing says that a shape can be turned over, and trying it gives nothing away', () => {
  const g = createGame(), h = createHarness(g); h.run('go');
  assert.doesNotMatch(h.run('help') + h.run(''), /\bturn (<n>|the paper)|restart|bell|herring|lamp/);
  const n = g.state.order.length; assert.match(h.run('turn 1'), /nothing shows/); assert.equal(g.state.order.length, n);
});
export { ANSWERS };
test('the crate can be asked for by any of its names', () => {
  const g = createGame(); while (BEATS[g.state.beat].id !== 'n4_hunger' || g.state.prompt.kind !== 'act') move(g);
  for (const c of ['winch crate', 'winch herring', 'winch fish', 'winch down crate', 'winch the crate']) { const h = createGame(JSON.stringify(g.state)); createHarness(h).run(c); assert.equal(h.state.beat === g.state.beat && h.state.step === g.state.step, false, c); }
  const h = createHarness(createGame(JSON.stringify(g.state))); assert.match(h.run('winch'), /On the hooks/); assert.match(h.run('winch up'), /already/); assert.match(h.run('winch kettle'), /cannot do that/);
});
test('lines that were cut stay cut', () => {
  const all = JSON.stringify([BEATS, ENDINGS]); for (const x of ['odd feeling', 'two things about itself', 'no dignity', 'every sign of enjoyment', 'three and a half hours', 'nothing on the water. And at four', 'There is an hour']) assert.ok(!all.includes(x), x);
  const g = createGame(), h = createHarness(g); assert.doesNotMatch(h.run('sing 1'), /still moving/);
});
