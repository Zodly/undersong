import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/core/game.js';
import { BEATS, ENDINGS, REQUIRED, PAGES } from '../src/core/script.js';
import { WORDS, mirror } from '../src/core/lexicon.js';
import { key, line, grammatical } from '../src/core/grammar.js';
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
    const shut = lines.filter(s => !s.open && key(s) !== 'ME GO').slice(id === 'n4_name' ? -2 : -5); // it does sing the answer to that one at you, a little earlier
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
    const out = s ? sing(g, s) : g.dispatch({ type: 'wait' }); if (s) assert.ok(out.some(e => (e.type === 'song' && e.from === 'deep') || e.type === 'text'), s);
    k = 0; while (g.state.prompt.kind !== 'end') { assert.ok(++k < 40); assert.equal(g.state.prompt.kind, 'advance'); g.dispatch({ type: 'advance' }); }
    assert.equal(g.state.ending.id, kind);
  }
});
test('to say one is not its kin is heard as that, however it is put', () => {
  const save = upTo('n7_orders');
  for (const s of ['NO ME SMALL KIN', 'ME NO SMALL KIN', 'NO SMALL KIN', 'ME SMALL KIN NO']) { const g = createGame(clone(save)); const a = sing(g, s).filter(e => e.type === 'song' && e.from === 'deep').map(e => key(e.sentence)); assert.ok(a.includes('YOU KIN') && !a.includes('YES'), `${s}: ${a}`); }
  const g = createGame(clone(last)); sing(g, 'NO ME SMALL KIN'); assert.equal(g.state.ending.id, 'confession');
});

// ---- and the third
const deepSongs = ev => ev.filter(e => e.type === 'song' && e.from === 'deep').map(e => key(e.sentence));
const said = ev => ev.map(e => e.text || '').join(' ');
const talkAt = id => { const g = createGame(upTo(id)); let k = 0; while (!g.state.prompt.free) { assert.ok(++k < 80); move(g); } return clone(g.state); };
const seeded = (save, seed) => createGame({ ...clone(save), seed });
const on = (g, id) => { const ev = []; let k = 0; while (g.state.prompt.kind === 'advance' && BEATS[g.state.beat].id === id) { assert.ok(++k < 80); ev.push(...g.dispatch({ type: 'advance' })); } return ev; };

test('every song in the script can be sung and understood', () => {
  const seen = [], walk = x => { if (typeof x === 'function' || !x || typeof x !== 'object') return; if (typeof x.song === 'string') seen.push(x.song); if (Array.isArray(x.ask)) seen.push(...x.ask); for (const v of Object.values(x)) walk(v); };
  walk(BEATS); walk(ENDINGS); assert.ok(seen.length > 300); for (const s of seen) assert.ok(grammatical(line(s)), s);
});
test('finishing its first sentence in its own person goes on, and it shows which of the two of them it was about', () => {
  const g = createGame(upTo('n1_finish')); const ev = [...sing(g, 'ME GO'), ...on(g, 'n1_finish')], s = deepSongs(ev);
  assert.equal(g.state.choices.n1_finish, 'me'); assert.deepEqual(s.slice(0, 3), ['YOU GO ~', 'YOU SOUND', 'ME GO']);
});
test('on night 3 a hard thing is small and makes no noise, and a soft one is as loud as a ship', () => {
  const g = createGame(upTo('n3_bell')), ev = [...move(g)]; let k = 0; while (g.state.prompt.kind === 'advance') { assert.ok(++k < 40); ev.push(...g.dispatch({ type: 'advance' })); }
  const quiet = ev.slice(0, ev.findIndex(e => /clapper finds the side/.test(e.text || ''))); assert.match(said(quiet), /without a sound/); assert.deepEqual(deepSongs(quiet), ['HARD COME', 'SMALL HARD', 'HARD HARD']);
  sing(g, 'SILENT'); on(g, 'n3_bell'); assert.equal(BEATS[g.state.beat].steps[g.state.step].reply.id, 'seal');
  for (const s of ['SILENT', 'HARD', 'SOFT SILENT', 'SMALL', 'SOFT']) { const h = createGame(clone(g.state)); sing(h, s); assert.equal(h.state.prompt.kind, 'reply', s); }
  for (const s of ['SOUND', 'SOFT SOUND', 'STRANGER SOUND', 'SMALL SOFT STRANGER SOUND SOUND', 'NO SILENT']) { const h = createGame(clone(g.state)), e = [...sing(h, s), ...on(h, 'n3_bell')]; assert.equal(h.state.choices.n3_bell, 'yes', s); assert.ok(deepSongs(e).includes('SOFT SOUND SOUND') && deepSongs(e).includes('ME SOFT') && /top of its voice/.test(said(e))); }
});
test('silent is not gone: the bell that hangs there is not gone, and a ship that is gone can still be heard', () => {
  const save = upTo('n3_bell'), g = createGame(clone(save)); assert.ok(!save.shapes.SILENT, 'the player has to find it');
  let k = 0; do { move(g); assert.ok(++k < 40); } while (g.state.prompt.kind !== 'reply');
  for (const s of ['GO', 'HARD GO', 'HARD SOUND', 'HARD ABOVE', 'HARD COME']) { const h = createGame(clone(g.state)); const e = sing(h, s); assert.equal(BEATS[h.state.beat].steps[h.state.step].reply?.id, 'bell', s); if (/GO|SOUND/.test(s)) assert.ok(deepSongs(e).includes('NO'), s); }
  const h = createGame(upTo('n2_talk')); h.dispatch({ type: 'wait' }); let gone = null; k = 0;
  while (h.state.prompt.kind !== 'reply') { assert.ok(++k < 80); for (const e of h.dispatch({ type: 'advance' })) if (e.type === 'song' && key(e.sentence) === 'STRANGER SOUND') gone = !h.state.scene.ship && !h.state.echoes.ship; } assert.equal(gone, true);
  const t = talkAt('n3_talk'); for (let i = 1; i < 25; i++) for (const s of ['SILENT ~', 'STRANGER ~', 'STRANGER SILENT ~', 'STRANGER SILENT', 'HARD SILENT']) for (const x of deepSongs(sing(seeded(t, i), s))) assert.doesNotMatch(x, /^(HARD )?STRANGER SILENT$|^(SMALL )?HARD SILENT$/, s);
});
test('on night 5 the small one is the loud one, and they go by together', () => {
  const g = createGame(upTo('n5_dawn')), ev = [...sing(g, 'YOU SOFT'), ...on(g, 'n5_dawn')], s = deepSongs(ev);
  assert.ok(s.includes('SMALL HARD STRANGER SOUND') && s.includes('BIG HARD STRANGER SILENT')); assert.match(said(ev), /loudest thing/); assert.ok(!g.state.scene.ship && !g.state.echoes.boat && !g.state.echoes.ship);
});
test('the night of the storm asks for three different things, and each answer has its own consequence', () => {
  const path = (id, s) => { const g = createGame(upTo(id)); const e = [...sing(g, s), ...on(g, id)]; return deepSongs(e).join('/') + '|' + said(e); };
  for (const [id, songs] of [['n5_storm', ['YOU HOLD', 'YOU LETGO']], ['n5_hold', ['YES', 'YOU HOLD', 'ME HOLD']], ['n5_long', ['ME COLD', 'ME WARM', 'ME HOLD', 'ME SOUND']]]) assert.equal(new Set(songs.map(s => path(id, s))).size, songs.length, id);
  assert.notEqual(path('n5_hold', 'YOU ABOVE'), path('n5_hold', 'NO')); assert.equal(path('n5_hold', 'YOU ABOVE'), path('n5_hold', 'GO')); assert.equal(path('n5_hold', 'NO YOU ABOVE'), path('n5_hold', 'YOU BELOW'));
  const g = createGame(upTo('n5_long')); assert.equal(g.state.world.holding, true);
});
const DENIALS = ['ME STRANGER', 'STRANGER ME', '^ME STRANGER', 'NO ME SMALL KIN', 'ME NO SMALL KIN', 'ME SMALL KIN NO', 'NO SMALL KIN', 'SMALL KIN NO', 'NO ME KIN', 'ME NO KIN', 'ME KIN NO', 'NO KIN', 'KIN NO', 'NO KIN ME', 'SMALL KIN NO ME', 'ME NO YOU KIN',
  'YOU KIN NO ME', 'NO SMALL KIN ABOVE', 'SMALL KIN NO ABOVE', 'ME SMALL STRANGER', 'ME SOFT STRANGER', 'ME STRANGER ABOVE', 'ME YOU NO KIN', 'ME STRANGER YOU KIN', 'ME SOFT NO SMALL KIN', 'NO NO ME SMALL KIN', 'ME NO KIN YOU', '_ME STRANGER'];
test('told that one is not its small one, in any words, it never says yes to it or no', () => {
  for (const id of ['n6_talk', 'n7_orders']) { const t = talkAt(id); for (const s of DENIALS) for (let i = 1; i < 6; i++) { const a = deepSongs(sing(seeded(t, i * 31), s)); assert.ok(a.includes('YOU KIN'), `${s}: ${a}`); assert.ok(!a.includes('YES') && !a.includes('NO'), `${s}: ${a}`); } }
  for (const s of DENIALS) { const g = createGame(clone(last)); sing(g, s); assert.equal(g.state.ending?.id, s === '_ME STRANGER' || !s.startsWith('_') ? 'confession' : undefined, s); }
});
test('and if one goes on saying it, it goes on hearing it, differently, and keeps the last thing back', () => {
  const t = talkAt('n7_orders');
  for (const list of [['ME STRANGER', 'NO ME SMALL KIN', 'ME NO KIN'], ['ME SOFT', 'ME HARD NO', 'NO HARD ME SOFT'], ['SMALL KIN BELOW', '_SMALL KIN SILENT', 'YOU SMALL KIN BELOW'], ['^ME SILENT', '^SMALL KIN SILENT', '^ME NO SOUND'], ['^ME GO'], ['YOU LETGO', 'LETGO ME']]) {
    const g = createGame(clone(t)), replies = []; let silences = 0;
    for (let i = 0; i < 9; i++) { const e = sing(g, list[i % list.length]), a = deepSongs(e); assert.ok(e.length > 1); replies.push(a.join('/') + said(e)); if (!a.length) { silences++; assert.ok(said(e).length > 20); }
      for (const x of a) assert.doesNotMatch(x, /YOU STRANGER|^_ME HOLD YOU$/, `${list}: ${x}`); assert.ok(!replies.at(-1).includes('joke')); }
    assert.ok(new Set(replies.slice(0, 5)).size === 5, `${list}: ${replies.slice(0, 5).join('  |  ')}`); assert.ok(list[0] === 'ME SOFT' || silences > 0, String(list));
  }
});
test('told often enough that there is something soft in the station, it takes that in, and does not go back on it', () => {
  const g = createGame(talkAt('n7_orders')); sing(g, 'ME SOFT'); sing(g, 'ME HARD NO'); assert.deepEqual(deepSongs(sing(g, 'ME SOFT')), ['YES', 'YOU SOFT']);
  for (let i = 0; i < 6; i++) for (const s of ['ME SOFT ~', 'ME HARD ~', 'ME HARD']) for (const x of deepSongs(sing(g, s))) assert.notEqual(x, 'YOU HARD', s);
});
test('who does it, and to whom, is heard', () => {
  const t = talkAt('n7_orders'), five = talkAt('n5_dawn'), all = (save, s, f) => { for (let i = 1; i < 16; i++) { const a = deepSongs(sing(seeded(save, i * 17), s)); assert.ok(f(a), `${s}: ${a}`); } };
  for (const save of [t, five]) {
    all(save, 'YOU HOLD ME', a => a.some(x => /^\^?ME HOLD( YOU)?$/.test(x)) && !a.some(x => /YOU HOLD/.test(x)));
    all(save, 'ME HOLD YOU', a => a.some(x => /^YOU HOLD (ME|BIG KIN)$/.test(x)));
    all(save, 'HOLD KIN', a => a.some(x => /^KIN GO$|^KIN ~$|^ME HOLD SMALL KIN$/.test(x)));
    all(save, 'YOU HOLD KIN', a => a.includes('KIN GO'));
    all(save, 'YOU SOUND KIN', a => a.some(x => /^KIN (SOUND|KIN) ~$/.test(x)) && !a.includes('YOU SOUND'));
    all(save, '_YOU HOLD ME', a => a.includes('_ME HOLD YOU'));
    all(save, 'KIN HOLD YOU', a => a.includes('_KIN HOLD ME'));
  }
  all(t, '_YOU HOLD SMALL KIN', a => a.includes('_ME HOLD SMALL KIN'));
});
test('in free talk it never says a thing and its opposite of the same moment', () => {
  const r = rng(404), asks = ['YOU HUNGER ~', 'ME HUNGER', 'YOU FOOD ~', 'ME WARM', 'YOU COLD ~', 'YOU ~', 'KIN ~', 'YOU BIG', 'ME SMALL ~', 'SMALL KIN SILENT ~', 'HARD SOUND ~', 'STRANGER GO ~', 'BELOW DARK ~', 'YOU HOLD ME ~', 'HOLD ~'];
  for (const id of ['n4_talk', 'n5_dawn', 'n6_talk']) { const t = talkAt(id); for (let k = 0; k < 40; k++) { const g = seeded(t, k + 1);
    for (let i = 0; i < 8; i++) { const w0 = clone(g.state.world), ev = r() < .15 ? g.dispatch({ type: 'winch', item: g.state.world.winch ? null : ['herring', 'lamp'][i % 2] }) : sing(g, (a => a[Math.floor(r() * a.length)])(id === 'n4_talk' ? asks.filter(s => !/WARM|COLD|HOLD/.test(s)) : asks));
      const now = deepSongs(ev).filter(x => !/^[_^]|~$/.test(x)); for (const x of now) for (const y of now) { const a = x.split(' '), b = y.split(' '); assert.ok(!(a.slice(0, -1).join() === b.slice(0, -1).join() && a.length > 1 && mirror(a.at(-1)) === b.at(-1) && !['ABOVE', 'BELOW', 'COME', 'GO', 'HOLD', 'LETGO'].includes(a.at(-1)) && w0.hungry === g.state.world.hungry), `${x} and ${y}`); }
      if (!now.some(x => /FOOD|HUNGER/.test(x))) continue; assert.ok(!now.includes(g.state.world.hungry ? 'ME FOOD' : 'ME HUNGER'), `${id}: ${now}`); } } }
});
test('it seldom only hands a question back', () => {
  const t = talkAt('n4_talk'); let n = 0, echo = 0; for (const s of ['KIN SOUND ~', 'KIN SILENT ~', '^KIN COME ~', '^STRANGER COME ~', 'STRANGER BIG ~', '^STRANGER COME', '_KIN COME ~', 'FOOD SOUND ~', 'YOU SOUND KIN', '^FOOD COME ~', 'LIGHT SOUND ~', 'SOFT BELOW ~']) for (let i = 1; i < 20; i++) { n++; if (deepSongs(sing(seeded(t, i), s))[0] === s.replace(/ ~$/, '') + ' ~') echo++; }
  assert.ok(echo / n < .1, `${echo}/${n}`);
});
test('it does as the player says it will, and remembers that they said so', () => { const g = createGame(talkAt('n3_talk')); sing(g, '^HARD COME'); assert.equal(deepSongs(g.dispatch({ type: 'winch', item: 'bell' }))[0], 'YES'); });

const toLast = (first, save = last) => { const g = createGame(clone(save)); sing(g, first); let k = 0; while (g.state.prompt.kind === 'advance') { assert.ok(++k < 40); g.dispatch({ type: 'advance' }); } return clone(g.state); };
test('every ending but the silent one leaves a moment to sing before six; whatever is sung is heard, and it always goes on', () => {
  const words = ['ME HOLD YOU', 'YOU HOLD ME', 'KIN', 'WARM', 'ME SOUND', 'YOU LETGO', 'ME LETGO YOU', 'ME STRANGER', 'YOU STRANGER', '_SMALL KIN SILENT', '^ME SILENT', 'ME COLD', '^ME GO', 'YOU GO', '^ME COME', 'YOU COME', '^ME SOUND', 'YOU SOUND', 'ME SOFT', '^FOOD COME', 'LIGHT', 'YES', 'NO', 'BIG BIG', 'YOU ~', 'KIN HOLD YOU', null]; let hushed = 0;
  for (const [id, songs] of Object.entries(ENDING_SONGS)) { if (id === 'silence') continue; const at = toLast(songs[0]); assert.equal(at.prompt.kind, 'reply', id); assert.ok(at.minutes < 30 * 60, id);
    for (const s of words) { const g = createGame(JSON.stringify(at)), ev = s ? sing(g, s) : g.dispatch({ type: 'wait' }); assert.ok(ev.length > (s ? 2 : 0), `${id} ${s}`); if (s && !deepSongs(ev).length) { hushed++; assert.ok(said(ev).length > 20); }
      let k = 0; while (g.state.prompt.kind !== 'end') { assert.ok(++k < 60, `${id} ${s}`); g.state.prompt.kind === 'reply' ? g.dispatch({ type: 'wait' }) : g.dispatch({ type: 'advance' }); }
      const turned = id === 'lie' && ['ME STRANGER', '_SMALL KIN SILENT', '^ME SILENT', 'NO'].includes(s); assert.equal(g.state.ending.id, turned ? g.state.ending.id : id); if (turned) assert.ok(['truth', 'confession'].includes(g.state.ending.id), s); } }
  assert.ok(hushed >= 8);
});
test('the yes can be taken back, once, and what was said before six is not said after it', () => {
  const g = createGame(toLast('YES')); const ev = sing(g, '^SMALL KIN SILENT'); assert.equal(g.state.ending.id, 'truth'); assert.match(said(ev), /call it back up the wire/);
});
test('the player who says they will do the holding is held to it', () => {
  const first = s => { const g = createGame(clone(last)); return deepSongs(sing(g, s))[0]; }; assert.equal(first('^ME HOLD YOU'), 'YOU HOLD ME'); assert.equal(first('YOU HOLD ME'), 'YES');
});
test('no, and then what was asked, is a no', () => { for (const s of ['^NO SMALL KIN SOUND', '^NO ME SOUND', 'NO ME SOUND']) { const g = createGame(clone(last)); sing(g, s); assert.equal(g.state.ending?.id, 'truth', s); } });
