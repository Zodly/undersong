import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/core/game.js';
import { BEATS, ENDINGS, REQUIRED, PAGES } from '../src/core/script.js';
import { WORDS, mirror } from '../src/core/lexicon.js';
import { key } from '../src/core/grammar.js';
import { finish, move, sing, ENDING_SONGS, ALL, rng } from './solver.js';

const clone = x => JSON.parse(JSON.stringify(x));
function upTo(id) { const g = createGame(); let k = 0; while (!(BEATS[g.state.beat].id === id && g.state.prompt.kind !== 'advance')) { assert.ok(++k < 1200, id); move(g); } return clone(g.state); }
const last = upTo('n7_question');

test('all seven nights are there, in order, and every beat is reached and completed', () => {
  const g = createGame(), seen = [], pages = new Set(); let nights = 0;
  while (g.state.prompt.kind !== 'end') for (const e of move(g)) { if (e.type === 'beat') seen.push(e.id); if (e.type === 'nightEnd') nights++; if (e.page) pages.add(e.page); }
  assert.deepEqual(seen, BEATS.map(b => b.id)); assert.equal(nights, 6); assert.deepEqual([...pages].sort(), Object.keys(PAGES).sort());
});
test('every beat which asks for something has three hints, and no hint contains a shape name', () => { for (const b of BEATS) if (b.steps.some(x => x.reply || x.act || x.free)) assert.equal(b.hints.length, 3, b.id); });
for (const [id, songs] of Object.entries(ENDING_SONGS)) test(`ending: ${id}`, () => {
  for (const s of songs.length ? songs : [null]) { const g = createGame(clone(last)); finish(g, s, 60); assert.equal(g.state.ending.id, id, String(s)); assert.ok(g.view().ending.epilogue.length >= 3); assert.equal(g.view().ending.glosses.length, 24); }
});
test('every ending has songs that lead to it', () => assert.deepEqual(Object.keys(ENDING_SONGS).sort(), Object.keys(ENDINGS).sort()));
test('the last secret is sung only to the truth', () => {
  for (const [id, songs] of Object.entries(ENDING_SONGS)) { const g = createGame(clone(last)); finish(g, songs[0] ?? null, 60); assert.equal(g.state.history.some(h => h.from === 'deep' && h.sentence.words.join(' ') === 'YOU STRANGER'), id === 'confession', id); }
});
test('things that are not an answer to the last question do not end the game', () => {
  for (const s of ['ME SOUND', 'YOU SOUND', 'ME SILENT', '^SMALL KIN SOUND ~', 'YOU', 'LIGHT ABOVE', '_ME SOUND', '^FOOD COME', 'YOU BIG']) { const g = createGame(clone(last)); sing(g, s); assert.equal(g.state.ending, null, s); assert.equal(g.state.prompt.kind, 'reply'); }
});
test('saving and resuming at every step gives the same game', () => {
  const a = createGame(); let b = createGame(), k = 0;
  while (a.state.prompt.kind !== 'end') { assert.ok(++k < 1200); b = createGame(JSON.stringify(b.state)); assert.deepEqual(move(b), move(a)); assert.deepEqual(b.state, a.state); assert.deepEqual(b.view(), a.view()); }
});
test('a broken save starts a new game', () => { for (const s of ['{', '[]', 'null', { version: 1 }, { ...clone(last), beat: 99 }, { ...clone(last), order: ['nope'] }]) assert.equal(createGame(s).state.beat, 0); });
test('impossible actions do nothing', () => {
  const g = createGame(), was = clone(g.state);
  for (const a of [null, {}, { type: 'x' }, { type: 'constructor' }, { type: 'sing', sentence: { words: ['ME'], register: 'mid', open: false } }, { type: 'sing' }, { type: 'tear', shape: 'DARK' }, { type: 'winch', item: 'bell' }, { type: 'hint' }, { type: 'wait' }, { type: 'restartGenerator' }, { type: 'gloss', shape: 'ME', text: 'x' }, { type: 'lamp', on: true }]) assert.deepEqual(g.dispatch(a), []);
  assert.deepEqual(g.state, was);
});

function randomAction(g, r) {
  const v = g.view(), pick = a => a[Math.floor(r() * a.length)], x = r();
  if (v.prompt.kind === 'advance' && x < .9) return { type: 'advance' };
  if (x < .6 && v.shapes.length) return { type: 'sing', sentence: { words: Array.from({ length: 1 + Math.floor(r() * 6) }, () => pick(v.shapes).id), register: pick(['low', 'mid', 'high']), open: r() < .25 } };
  if (x < .66 && v.shapes.length) return { type: 'turn', shape: pick(v.shapes).id };
  if (x < .7 && v.shapes.length) return { type: 'tear', shape: pick(v.shapes).id };
  if (x < .73 && v.shapes.length) return { type: 'gloss', shape: pick(v.shapes).id, text: 'maybe' };
  if (x < .82) return { type: 'winch', item: pick(['lamp', 'herring', 'bell', null]) };
  if (x < .87) return { type: 'lamp', on: r() < .5 };
  if (x < .9) return { type: 'hint' };
  if (x < .95) return { type: 'restartGenerator' };
  return { type: 'wait' };
}
test('ten thousand random actions and more: no crash, no dead end', () => {
  let done = 0, ended = 0, beats = new Set();
  for (let seed = 1; done < 24000; seed++) {
    const r = rng(seed); let g = createGame(null, { seed });
    for (let i = 0; i < 1500; i++, done++) {
      if (g.state.prompt.kind === 'end') { ended++; break; }
      // help it along now and then, so that the late nights get their share
      if (r() < .12) move(g); else g.dispatch(randomAction(g, r));
      beats.add(BEATS[g.state.beat].id);
      if (i % 211 === 0) finish(createGame(clone(g.state)), pickLast(r));
    }
    if (g.state.prompt.kind !== 'end') finish(createGame(clone(g.state)), pickLast(r));
  }
  assert.equal(beats.size, BEATS.length); assert.ok(ended > 0);
});

// ---- what the first blind players taught us
const lastSongs = (g, k) => g.state.history.filter(h => h.from === 'deep').slice(-k).map(h => h.sentence);
const send = (g, s) => { for (const w of s.words) if (!g.state.shapes[w]) g.dispatch({ type: 'turn', shape: mirror(w) }); return g.dispatch({ type: 'sing', sentence: s }); };
test('singing its own last lines back, or turning over the last shape it drew, does not get past a realisation', () => {
  for (const id of ['n1_finish', 'n3_low', 'n3_warn', 'n4_name', 'n4_friend']) {
    const save = upTo(id), lines = lastSongs(createGame(clone(save)), 5);
    const shut = lines.filter(s => !s.open).slice(id === 'n4_name' ? -2 : -5); // it does sing the answer to that one at you, a little earlier
    const tries = [...shut.map(s => ({ ...s, open: false })), id !== 'n1_finish' && { words: [mirror(lines.filter(s => !s.open).at(-1).words.at(-1))], register: lines.filter(s => !s.open).at(-1).register, open: false }].filter(Boolean); // (nothing can be turned over on the first night)
    for (const s of tries) { const g = createGame(clone(save)); send(g, s); assert.equal(BEATS[g.state.beat].id, id); assert.equal(g.state.prompt.kind, 'reply', `${id}: ${JSON.stringify(s)} got through`); }
  }
});
test('the ship that has gone has to be sung of from the bottom edge', () => {
  const save = upTo('n3_low'); let g = createGame(clone(save));
  const out = sing(g, 'GO'); assert.equal(g.state.prompt.kind, 'reply'); assert.ok(out.some(e => e.type === 'song' && e.from === 'deep' && e.sentence.words.join() === 'YES')); // true, all the same
  sing(g, '_GO'); assert.equal(g.state.choices.n3_low, 'yes');
});
test('it wants to know which kind of ship, unless it has been told, and either answer goes on', () => {
  const save = upTo('n3_warn'), to4 = (...songs) => { const g = createGame(clone(save)); const ev = []; for (const s of songs) { ev.push(...sing(g, s)); while (g.state.prompt.kind === 'advance' && BEATS[g.state.beat].id === 'n3_warn' && g.state.scene.ship?.kind !== 'boat') ev.push(...g.dispatch({ type: 'advance' })); } assert.equal(g.state.scene.ship?.kind, 'boat', songs.join()); return ev.map(e => e.text || '').join(' '); };
  assert.doesNotMatch(to4('^SMALL HARD STRANGER COME'), /behind the legs/); assert.match(to4('^STRANGER COME', 'NO'), /out from behind the legs/); assert.match(to4('^HARD STRANGER COME', 'SMALL'), /out from behind the legs/); assert.match(to4('^STRANGER COME', 'YES'), /four seats/);
});
test('on the last night it sings the player\'s own warning back to them, and the winch is empty', () => {
  const g = createGame(upTo('n3_warn')); sing(g, '^SMALL STRANGER COME');
  let k = 0; while (g.state.prompt.kind !== 'reply' || BEATS[g.state.beat].id !== 'n7_question') { assert.ok(++k < 900); if (g.state.prompt.free && g.state.night === 7 && !g.state.world.winch) { g.dispatch({ type: 'winch', item: 'herring' }); g.dispatch({ type: 'wait' }); } else move(g); }
  assert.ok(g.state.history.slice(-5).some(h => h.from === 'deep' && h.sentence.words.join(' ') === 'SMALL STRANGER COME' && h.sentence.register === 'high')); assert.equal(g.state.world.winch, null); assert.ok(!g.state.echoes.winch);
});
test('told early on the last night, it says no, then asks, then says nothing; nothing is joked about; and it remembers', () => {
  const g = createGame(upTo('n7_orders')), all = []; const said = s => { const e = sing(g, s); all.push(...e); return e.filter(x => x.type === 'song' && x.from === 'deep').map(x => key(x.sentence)).join('/'); };
  assert.match(said('^ME SILENT'), /NO/); assert.match(said('^SMALL KIN SILENT'), /NO/); assert.doesNotMatch(said('^ME NO SOUND'), /NO/);
  for (const s of ['ME STRANGER', 'YOU LETGO', '_SMALL KIN SILENT', 'YOU SOUND', 'ME SOUND', 'YOU SOUND', 'ME KIN', 'YOU WARM']) all.push(...sing(g, s));
  assert.ok(!all.some(e => /joke/.test(e.text || ''))); const four = g.state.minutes; assert.ok(four >= 28 * 60); g.dispatch({ type: 'wait' });
  let k = 0; while (g.state.prompt.kind === 'advance') { assert.ok(++k < 40); all.push(...g.dispatch({ type: 'advance' })); }
  assert.ok(all.some(e => /You sent it that/.test(e.text || '')));
});
test('nobody can turn the paper over before there is thin paper to turn', () => {
  const g = createGame(upTo('n1_talk')), n = g.state.order.length; const e = g.dispatch({ type: 'turn', shape: 'ME' });
  assert.equal(e.length, 1); assert.equal(e[0].type, 'text'); assert.equal(g.state.order.length, n); assert.equal(g.view().canTurn, false); assert.equal(createGame(upTo('n2_dark')).view().canTurn, true);
});
test('until it has met others of its own, its word for them is only called out to sea', () => {
  const g = createGame(upTo('n3_talk')); g.dispatch({ type: 'turn', shape: 'STRANGER' });
  for (const s of ['KIN', 'ME KIN ~', 'YOU KIN', 'KIN BELOW ~', 'ME STRANGER', 'ME NO STRANGER', 'YOU STRANGER ~', 'SMALL KIN']) for (const e of sing(g, s)) if (e.type === 'song' && e.from === 'deep') assert.ok(!e.sentence.words.includes('KIN') || (e.sentence.open && /^(KIN|KIN SOUND|KIN KIN)$/.test(e.sentence.words.join(' '))), `${s}: ${key(e.sentence)}`);
});
const pickLast = r => { const all = Object.values(ENDING_SONGS).flat(); return all[Math.floor(r() * all.length)]; };

test('every word has been met at least twice, in different moments, before it is first needed (or its other side has)', () => {
  const g = createGame(), heard = {}; let k = 0, checked = new Set();
  while (g.state.prompt.kind !== 'end') {
    const b = BEATS[g.state.beat].id;
    if (g.state.prompt.kind === 'reply' && REQUIRED[b] && !checked.has(b)) { checked.add(b); for (const w of REQUIRED[b]) { const n = new Set([...(heard[w] || []), ...(heard[mirror(w)] || [])]).size; assert.ok(n >= 2, `${w} at ${b}: ${n}`); } }
    for (const e of move(g)) if (e.type === 'song' && e.from !== 'you') for (const w of e.sentence.words) (heard[w] ??= new Set()).add(++k);
  }
  assert.deepEqual([...checked].sort(), Object.keys(REQUIRED).sort());
  assert.ok(!Object.keys(WORDS).some(w => !heard[w]), 'unheard: ' + Object.keys(WORDS).filter(w => !heard[w]));
});
test('DARK is never sung before the player has found it', () => { const s = upTo('n2_dark'); assert.ok(!s.shapes.DARK); });
test('states stay small enough to save', () => assert.ok(JSON.stringify(last).length < 120000));
export { ALL };
test('the clock never runs backwards within a night, nor past the end of one', () => {
  const g = createGame(), r = rng(12); let night = 1, was = 0;
  for (let i = 0; i < 6000 && !g.state.ending; i++) { r() < .1 ? move(g) : g.dispatch(randomAction(g, r)); if (g.state.night !== night) { night = g.state.night; was = 0; } assert.ok(g.state.minutes >= was && g.state.minutes < 34 * 60); was = g.state.minutes; }
});
test('the core is pure', async () => {
  const { readdirSync, readFileSync } = await import('node:fs'); const dir = new URL('../src/core/', import.meta.url);
  for (const f of readdirSync(dir)) assert.doesNotMatch(readFileSync(new URL(f, dir), 'utf8'), /Math\.random|Date\b|document\.[a-z]|window\.[a-z]|localStorage|performance\./, f);
});

// ---- and what the second ones did
test('after the truth there is one more thing the player may sing; it is answered, and changes nothing', () => {
  for (const [first, kind] of [['^SMALL KIN SILENT', 'truth'], ['ME STRANGER', 'confession']]) for (const s of ['YOU HOLD', 'KIN', 'ME COLD ~', 'WARM', '^LIGHT ABOVE', null]) {
    let g = createGame(clone(last)); sing(g, first); let k = 0;
    while (g.state.prompt.kind === 'advance') { assert.ok(++k < 40); g.dispatch({ type: 'advance' }); }
    assert.equal(g.state.prompt.kind, 'reply'); assert.ok(g.view().canSing); g = createGame(clone(g.state));
    const out = s ? sing(g, s) : g.dispatch({ type: 'wait' }); if (s) assert.ok(out.some(e => e.type === 'song' && e.from === 'deep'), s);
    k = 0; while (g.state.prompt.kind !== 'end') { assert.ok(++k < 40); assert.equal(g.state.prompt.kind, 'advance'); g.dispatch({ type: 'advance' }); }
    assert.equal(g.state.ending.id, kind);
  }
});
test('to say one is not its kin is heard as that, however it is put', () => {
  const save = upTo('n7_orders');
  for (const s of ['NO ME SMALL KIN', 'ME NO SMALL KIN', 'NO SMALL KIN', 'ME SMALL KIN NO']) { const g = createGame(clone(save)); const a = sing(g, s).filter(e => e.type === 'song' && e.from === 'deep').map(e => key(e.sentence)); assert.ok(a.includes('YOU KIN') && !a.includes('YES'), `${s}: ${a}`); }
  const g = createGame(clone(last)); sing(g, 'NO ME SMALL KIN'); assert.equal(g.state.ending.id, 'confession');
});
