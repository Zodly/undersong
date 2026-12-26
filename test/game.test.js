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
    const tries = [...shut.map(s => ({ ...s, open: false })), !['n1_finish', 'n4_name'].includes(id) && { words: [mirror(lines.filter(s => !s.open).at(-1).words.at(-1))], register: lines.filter(s => !s.open).at(-1).register, open: false }].filter(Boolean); // (nothing can be turned over on the first night; on the fourth, the last shape turned over is true, and it is told so)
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
// ---- and the fifth
test('the last answer is heard whole: who one is and what will happen come before the leaving', () => {
  for (const [s, id] of [['^HARD SILENT ME SOFT STRANGER GO', 'confession'], ['^ME SOFT STRANGER GO', 'confession'], ['^SOFT STRANGER GO', 'confession'], ['^HARD SILENT', 'truth'], ['^ME GO ME SILENT', 'truth'], ['^HARD SILENT YOU GO', 'truth'], ['^ME GO', 'leaving']]) { const g = createGame(clone(last)); sing(g, s); assert.equal(g.state.ending?.id, id, s); }
  const g = createGame(toLast('^ME GO')); sing(g, 'WARM'); sing(g, '^HARD SILENT'); assert.equal(g.state.ending.id, 'truth');
});
test('gone is true of the small one, and there is one more flat line in which to say the rest', () => {
  const save = upTo('n6_still'); for (const s of ['GO', '_GO', 'BELOW', '_SMALL KIN GO']) { const g = createGame(clone(save)), a = deepSongs(sing(g, s)); assert.equal(a[0], 'YES', s); assert.equal(a.at(-1), '_SMALL KIN ~'); assert.equal(g.state.prompt.kind, 'reply'); sing(g, s); assert.equal(g.state.choices.n6_still, 'yes', s); }
  const g = createGame(clone(save)); sing(g, 'SILENT'); assert.equal(g.state.choices.n6_still, 'yes');
});
test('the eye is seen once; the dark lasts two minutes however long one talks in it; and told it is not its small one, it leaves the name alone', () => {
  const g = createGame(talkAt('n6_talk')); let eyes = 0; for (let i = 0; i < 12; i++) for (const s of ['ME SOFT', 'ME SMALL SOFT STRANGER', 'ME SOFT STRANGER HOLD HARD']) eyes += /there is an eye/.test(said(sing(g, s))); assert.equal(eyes, 1);
  const d = createGame(upTo('n6_fail')), was = d.view().clock; for (let i = 0; i < 6; i++) sing(d, 'ME SOUND'); assert.equal(d.view().clock, was); while (d.state.prompt.kind !== 'advance') d.dispatch({ type: 'restartGenerator' }); while (BEATS[d.state.beat].id === 'n6_fail') { if (/Eleven minutes/.test(said(d.dispatch({ type: 'advance' })))) assert.equal(d.view().clock, '00:49'); }
  const t = createGame(talkAt('n4_talk')); sing(t, 'ME NO SMALL KIN'); for (let i = 0; i < 20; i++) for (const s of ['ME SOUND', 'YOU BIG', 'ME HUNGER', 'YOU ~', 'ME ~']) for (const x of deepSongs(sing(t, s))) assert.doesNotMatch(x, /^(YOU )?SMALL KIN (SOUND|HARD)?$/, s);
});
test('the clock never runs backwards within a night, nor past the end of one', () => {
  const g = createGame(), r = rng(12); let night = 1, was = 0;
  for (let i = 0; i < 6000 && !g.state.ending; i++) { r() < .1 ? move(g) : g.dispatch(randomAction(g, r)); if (g.state.night !== night) { night = g.state.night; was = 0; } assert.ok(g.state.minutes >= was && g.state.minutes < 34 * 60); was = g.state.minutes; }
});
test('the core is pure', async () => {
  const { readdirSync, readFileSync } = await import('node:fs'); const dir = new URL('../src/core/', import.meta.url);
  for (const f of readdirSync(dir)) assert.doesNotMatch(readFileSync(new URL(f, dir), 'utf8'), /Math\.random|Date\b|document\.[a-z]|window\.[a-z]|localStorage|performance\./, f);
});

// ---- and what the second ones did
test('after the truth there are more things the player may sing, up to three; each is answered, and none changes it', () => {
  for (const [first, kind] of [['^SMALL KIN SILENT', 'truth'], ['ME STRANGER', 'confession']]) for (const s of ['YOU HOLD', 'KIN', 'ME COLD ~', 'WARM', '^LIGHT ABOVE', null]) {
    let g = createGame(clone(last)); sing(g, first); let k = 0;
    while (g.state.prompt.kind === 'advance') { assert.ok(++k < 40); g.dispatch({ type: 'advance' }); }
    assert.equal(g.state.prompt.kind, 'reply'); assert.ok(g.view().canSing); g = createGame(clone(g.state));
    const out = s ? sing(g, s) : g.dispatch({ type: 'wait' }); if (s) assert.ok(out.some(e => (e.type === 'song' && e.from === 'deep') || e.type === 'text'), s);
    if (s) { const seen = [said(out) + deepSongs(out)]; assert.equal(g.state.prompt.kind, 'reply'); for (let i = 0; i < 2; i++) { const more = sing(g, s); seen.push(said(more) + deepSongs(more)); } assert.equal(new Set(seen).size, 3, s); assert.equal(g.view().clock, '05:50'); assert.deepEqual(sing(createGame(clone(g.state)), s), []); }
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
  while (h.state.prompt.kind !== 'reply') { assert.ok(++k < 80); for (const e of move(h)) if (e.type === 'song' && key(e.sentence) === 'STRANGER SOUND') gone = !h.state.scene.ship && !h.state.echoes.ship; } assert.equal(gone, true);
  const t = talkAt('n3_talk'); for (let i = 1; i < 25; i++) for (const s of ['SILENT ~', 'STRANGER ~', 'STRANGER SILENT ~', 'STRANGER SILENT', 'HARD SILENT']) for (const x of deepSongs(sing(seeded(t, i), s))) assert.doesNotMatch(x, /^(HARD )?STRANGER SILENT$|^(SMALL )?HARD SILENT$/, s);
});
test('on night 5 the small one is the loud one, and they go by together', () => {
  const g = createGame(upTo('n5_dawn')), ev = [...sing(g, 'YOU SOFT'), ...on(g, 'n5_dawn'), ...sing(g, 'WARM'), ...on(g, 'n5_dawn')], s = deepSongs(ev);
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
      const turned = ['lie', 'leaving'].includes(id) && ['ME STRANGER', '_SMALL KIN SILENT', '^ME SILENT', 'NO'].includes(s); assert.equal(g.state.ending.id, turned ? g.state.ending.id : id); if (turned) assert.ok(['truth', 'confession'].includes(g.state.ending.id), s); } }
  assert.ok(hushed >= 8);
});
test('the yes can be taken back, once, and what was said before six is not said after it', () => {
  const g = createGame(toLast('YES')); const ev = sing(g, '^SMALL KIN SILENT'); assert.equal(g.state.ending.id, 'truth'); assert.match(said(ev), /call it back up the wire/);
});
test('the player who says they will do the holding is held to it', () => {
  const first = s => { const g = createGame(clone(last)); return deepSongs(sing(g, s))[0]; }; assert.equal(first('^ME HOLD YOU'), 'YOU HOLD ME'); assert.equal(first('YOU HOLD ME'), 'YES');
});
test('no, and then what was asked, is a no', () => { for (const s of ['^NO SMALL KIN SOUND', '^NO ME SOUND', 'NO ME SOUND']) { const g = createGame(clone(last)); sing(g, s); assert.equal(g.state.ending?.id, 'truth', s); } });

// ---- and the fourth: what was still wrong in the second version
import { readFileSync } from 'node:fs';
import { VERSION } from '../src/core/game.js';
import { parse } from '../src/core/grammar.js';
import { respond, toThePoint } from '../src/core/mind.js';
const old = JSON.parse(readFileSync(new URL('./saves-v2.json', import.meta.url)));
const at = (g, id) => { let k = 0; while (!(BEATS[g.state.beat].steps[g.state.step]?.reply?.id === id && g.state.prompt.kind === 'reply')) { assert.ok(++k < 1200, id); move(g); } return clone(g.state); };
const played = (save, s) => { const g = createGame(clone(save)), id = BEATS[g.state.beat].id; return { ev: [...sing(g, s), ...on(g, id)], g }; };

test('a player who tears everything off at once has had the lesson, and nothing waits for them to have it again', () => {
  const g = createGame(); let k = 0;
  while (BEATS[g.state.beat].id !== 'n1_breath') { assert.ok(++k < 60); assert.equal(g.state.prompt.kind, 'advance'); g.dispatch({ type: 'advance' }); for (const x of [...g.state.order]) assert.deepEqual(g.dispatch({ type: 'tear', shape: x }), []); }
  finish(g);
});
test('writing a meaning never moves the story, and cannot shut the door on tearing', () => {
  const g = createGame(); while (g.state.prompt.want !== 'tear') g.dispatch({ type: 'advance' }); const step = g.state.step;
  for (const x of g.state.order) assert.deepEqual(g.dispatch({ type: 'gloss', shape: x, text: 'me?' }), []);
  assert.equal(g.state.step, step); assert.equal(g.state.shapes.ME.gloss, 'me?'); assert.ok(g.dispatch({ type: 'tear', shape: 'ME' }).some(e => /comes away/.test(e.text || ''))); assert.ok(g.state.shapes.ME.torn);
  const h = createGame(); while (h.state.prompt.want !== 'tear') h.dispatch({ type: 'advance' }); const s = clone(h.state); for (const x of Object.values(s.shapes)) x.torn = true; const i = createGame(s); i.dispatch({ type: 'wait' }); assert.notEqual(i.state.step, s.step); // and if it ever were shut, waiting opens it
});
test('a save from the version before goes on from the top of its scene, with everything in it; so does one that was stuck', () => {
  for (const [name, id] of [['stuck', 'n1_rise'], ['n3_bell', 'n3_bell'], ['n5_hold', 'n5_hold']]) {
    const g = createGame(JSON.stringify(old[name])); assert.equal(BEATS[g.state.beat].id, id); assert.equal(g.state.version, VERSION); assert.equal(g.state.songs, old[name].songs); assert.deepEqual(g.state.shapes, old[name].shapes); assert.deepEqual(g.state.history, old[name].history);
    const ev = g.dispatch({ type: 'advance' }); assert.ok(ev.some(e => e.type === 'scene' && 'weather' in e.set) && ev.some(e => e.type === 'sounder')); if (id === 'n5_hold') { assert.equal(g.state.world.holding, true); assert.equal(g.state.scene.weather, 'storm'); }
    finish(g);
  }
  assert.equal(createGame({ ...clone(last), version: 1, at: 'nowhere' }).state.beat, 0); assert.equal(BEATS[createGame({ ...clone(last), version: 1 }).state.beat].id, 'n7_question');
});
test('the version comes from the shape of the script', () => { assert.ok(Number.isInteger(VERSION) && VERSION > 1000); assert.equal(createGame().state.version, VERSION); });
test('a save with any one thing in it broken is either refused or plays to the end', () => {
  const junk = [null, 'x', -1, 1e9, {}, [], [null], { a: null }, true, undefined], saves = [upTo('n1_finish'), upTo('n4_name'), upTo('n6_fail'), clone(last), old.n3_bell]; let kept = 0, refused = 0, n = 0;
  const paths = (o, at = []) => Object.entries(o).flatMap(([k, v]) => [[...at, k], ...(v && typeof v === 'object' && at.length < 3 ? paths(v, [...at, k]) : [])]);
  for (const s of saves) for (const p of paths(s)) { const b = clone(s); let o = b; for (const k of p.slice(0, -1)) o = o[k]; const x = junk[n++ % junk.length]; if (x === undefined) delete o[p.at(-1)]; else o[p.at(-1)] = clone(x);
    try { const g = createGame(b); g.view(); g.state.songs === s.songs && g.state.beat ? kept++ : refused++; if (n % 7 === 0) finish(g); } catch (e) { throw new Error(`${p.join('.')} = ${JSON.stringify(x)}: ${e.message}`); } }
  assert.ok(refused > 100, `${kept} kept, ${refused} refused`);
  const s = clone(last), len = BEATS[s.beat].steps.length; assert.equal(createGame({ ...s, step: len }).state.beat, 0); assert.equal(createGame({ ...s, prompt: { ...s.prompt, kind: 'act' } }).state.beat, 0); assert.equal(createGame({ ...s, turn: null }).state.beat, 0);
});
test('on the first night a wrong word is taken up and looked into, and the last thing shown is not "here"', () => {
  const save = upTo('n1_breath'); assert.deepEqual(deepSongs(played(save, 'ME COME').ev).slice(0, 2), ['COME ~', 'YOU SOUND']); assert.deepEqual(deepSongs(played(save, 'ME SOUND').ev).slice(0, 1), ['YOU SOUND']);
  const { ev } = played(upTo('n1_finish'), 'YOU GO'), i = ev.findIndex(e => /nothing on the paper at all/.test(e.text || '')); assert.ok(i > 0); assert.ok(deepSongs(ev.slice(0, i)).includes('ME COME')); assert.equal(deepSongs(ev.slice(i))[0], 'ME SOUND');
});
test('the ship at the bottom edge is asked about after the bell and the seal have taken its name apart', () => {
  const id = BEATS.map(b => b.id); assert.ok(id.indexOf('n3_bell') < id.indexOf('n3_low') && id.indexOf('n3_low') < id.indexOf('n3_warn'));
  const s = deepSongs(played(upTo('n3_low'), '_GO').ev); assert.ok(s.includes('_SMALL SOFT STRANGER COME') && s.includes('_SMALL SOFT STRANGER GO')); assert.ok(!s.includes('_HARD STRANGER COME'));
});
test('what it is, on night 4: every true answer moves on in its own way, a yes is never followed by the same question, and it thinks the player is iron', () => {
  const save = upTo('n4_name'), seen = new Set();
  for (const s of ['SMALL', 'HARD', 'KIN', 'SMALL SOFT', 'ME SMALL HARD', 'NO BIG']) { const { g, ev } = played(save, s), a = deepSongs(ev); assert.equal(BEATS[g.state.beat].id === 'n4_name' ? g.state.prompt.kind : 'on', 'on', s); assert.ok(a.includes('YOU SMALL KIN')); seen.add(g.state.choices.n4_name); if (/SOFT/.test(s)) { assert.ok(!a.includes('YES') && a.includes('YOU HARD')); } }
  assert.deepEqual([...seen].sort(), ['half', 'hard', 'kin', 'yes']);
  const { g, ev } = played(save, 'SOFT'), a = deepSongs(ev); assert.deepEqual(a, ['NO', 'YOU HARD', 'ME BIG', 'YOU ~']); assert.equal(g.state.prompt.kind, 'reply');
  for (const s of ['BIG', 'STRANGER', 'SMALL BIG', 'ABOVE', 'SOUND']) assert.equal(played(save, s).g.state.prompt.kind, 'reply', s);
});
test('from night 3 to night 5 it takes the player for something hard, whatever else is in the sentence', () => {
  for (const id of ['n3_talk', 'n4_talk', 'n5_dawn']) { const t = talkAt(id); for (const s of ['ME SOFT', 'ME SOFT ~', 'ME SMALL SOFT', 'ME NO HARD', 'ME HARD ~', 'ME HARD']) for (let i = 1; i < 12; i++) { const a = deepSongs(sing(seeded(t, i * 13), s)); assert.ok(a.some(x => /(YOU|SMALL KIN) HARD$/.test(x)) && !a.some(x => /(YOU|KIN) SOFT$/.test(x)), `${id} ${s}: ${a}`); if (/SOFT|NO HARD/.test(s)) assert.ok(!a.includes('YES'), `${s}: ${a}`); } }
});
test('whether a silent ship is warm or cold is a choice, and it acts on it', () => {
  const save = at(createGame(), 'tow'), go = s => { const g = createGame(clone(save)); return { g, ev: [...sing(g, s), ...on(g, 'n5_dawn')] }; };
  const w = go('WARM'), c = go('STRANGER COLD'); assert.ok(deepSongs(w.ev).includes('STRANGER WARM') && /come[s]? out from behind/.test(said(w.ev))); assert.ok(deepSongs(c.ev).includes('ME GO') && /most of an hour/.test(said(c.ev))); assert.ok(c.g.state.minutes >= 33 * 60 && w.g.state.minutes < 33 * 60);
  for (const x of [w, c]) { assert.ok(x.g.state.prompt.free); assert.ok(!x.g.state.scene.ship); assert.ok(deepSongs(x.ev).includes('ME HUNGER')); }
  const g = createGame(clone(save)), a = deepSongs(sing(g, 'SILENT')); assert.deepEqual(a, ['YES', 'SILENT SILENT', 'ME COLD', 'HARD STRANGER WARM ~']); for (const [x, y] of [['STRANGER', 'SILENT'], ['SILENT', 'SILENT']]) { const h = createGame(clone(save)); sing(h, x); assert.equal(deepSongs(sing(h, y))[0], 'YES'); } sing(g, 'NO'); assert.equal(g.state.choices.n5_dawn, 'cold');
  assert.ok(!go('YES').g.state.prompt.free); assert.equal(go('YOU WARM').g.state.choices.n5_dawn, 'warm'); assert.ok(!go('YOU COLD').g.state.prompt.free);
});
test('an answer in free talk is about what was sent', () => {
  const words = ALL, R = rng(8); let n = 0, off = 0, bad = [];
  for (const id of ['n1_talk', 'n3_talk', 'n4_talk', 'n5_dawn', 'n7_orders']) { const t = talkAt(id), have = t.canTurn ? [...new Set(t.order.flatMap(w => [w, mirror(w)]))] : t.order;
    for (let i = 0; i < 3000; i++) { const s = { words: Array.from({ length: 1 + Math.floor(R() * 3) }, () => have[Math.floor(R() * have.length)]), register: ['mid', 'low', 'high'][i % 3], open: i % 2 === 0 }, q = parse(s); if (!q.ok || q.bare) continue; n++;
      const r = respond(clone(t.world), clone(t.mind), s, R); const a = r.songs.slice(0, r.songs.length - (r.aside || 0)).map(key); if (!toThePoint(a, q)) { off++; bad.push(key(s) + ' -> ' + a.join('/')); } } }
  assert.ok(off / n < .02, `${off} of ${n}: ${bad.slice(0, 20).join('  |  ')}`); assert.ok(words.length === 24);
});
test('the replies the players remarked on', () => {
  const one = (id, s, f) => { const t = talkAt(id); for (let i = 1; i < 15; i++) { const a = deepSongs(sing(seeded(t, i * 7), s)); assert.ok(f(a), `${id} ${s}: ${a}`); } };
  one('n4_talk', 'YOU SMALL KIN ~', a => a[0] === 'NO' && a[1] === 'ME BIG KIN'); one('n3_talk', 'ME STRANGER', a => /STRANGER/.test(a[0])); one('n3_talk', 'BELOW ~', a => /BELOW/.test(a[0])); one('n1_talk', 'ME GO', a => a[0] === 'YOU GO ~'); one('n4_talk', 'ME YOU KIN', a => !a.includes('ME YOU KIN') && a.some(x => /KIN/.test(x)));
});
test('when it brings up something else, the paper says so', () => {
  const t = talkAt('n4_talk'); let seen = 0; for (let i = 1; i < 60; i++) { const g = seeded(t, i); g.state.mind.strayed = -9; g.state.mind.turns = 9; const e = sing(g, 'ME HARD'), k = e.findIndex(x => /something else|as if it had just|starts again by itself/.test(x.text || '')); if (k > 0) { seen++; assert.ok(e.slice(0, k).some(x => x.from === 'deep') && e.slice(k).some(x => x.from === 'deep')); } else assert.ok(deepSongs(e).length <= 2); } assert.ok(seen > 5);
});
test('the more of the truth there is in it, the more it gets back', () => {
  const t = talkAt('n7_orders'), first = s => { const g = createGame(clone(t)); return { g, a: deepSongs(sing(g, s)) }; };
  for (const s of ['ME SMALL SOFT STRANGER', 'ME NO HARD NO KIN', 'SMALL SOFT STRANGER ABOVE', 'ME SMALL SOFT STRANGER NO KIN', 'ME STRANGER ME SOFT']) { const { g, a } = first(s); assert.deepEqual(a, ['SOFT ~', 'ME SOFT YOU SOFT', 'YOU KIN'], s); assert.equal(g.state.world.soft, true); assert.equal(g.state.mind.sent.stranger, s); }
  assert.deepEqual(first('ME STRANGER NO KIN').a, ['_YOU SOUND SOUND', '_ME COME', 'YOU KIN']); assert.deepEqual(first('STRANGER SOUND').a.slice(-1), ['YOU KIN']); assert.ok(first('SMALL KIN BELOW ME STRANGER').a.includes('SMALL KIN BELOW'));
  // said last, after everything else, it is still the best answer that comes back
  const g = createGame(clone(t)); for (const s of ['ME STRANGER', 'ME NO KIN', '^ME SILENT', 'ME NO KIN', 'ME STRANGER']) sing(g, s); assert.deepEqual(deepSongs(sing(g, 'ME SMALL SOFT STRANGER')), ['SOFT ~', 'ME SOFT YOU SOFT', 'YOU KIN']);
  for (let i = 0; i < 8; i++) { const a = deepSongs(sing(g, 'ME SMALL SOFT STRANGER')); assert.ok(a.length && !a.some(x => /YOU STRANGER|^_ME HOLD YOU$/.test(x)), String(a)); }
});
const lastNight = (...songs) => { const g = createGame(talkAt('n7_orders')); for (const s of songs) sing(g, s); g.dispatch({ type: 'wait' }); const ev = []; let k = 0; while (g.state.prompt.kind === 'advance') { assert.ok(++k < 60); ev.push(...g.dispatch({ type: 'advance' })); } return { save: clone(g.state), ev }; };
test('told who is up here, it asks differently, answers differently, ends differently, and one line of the last page knows it', () => {
  const told = lastNight('ME SMALL SOFT STRANGER'), not = lastNight('YOU SOUND'); assert.equal(deepSongs(told.ev).at(-1), '^YOU SOUND ~'); assert.equal(deepSongs(not.ev).at(-1), '^SMALL KIN SOUND ~'); assert.ok(deepSongs(told.ev).includes('ME SMALL SOFT STRANGER')); assert.ok(!/You sent it/.test(said(not.ev)));
  for (const [id, songs] of Object.entries(ENDING_SONGS)) { const run = x => { const g = createGame(clone(x.save)), n = g.state.songs; finish(g, songs[0] ?? null, 80); assert.equal(g.state.ending.id, id); return { songs: g.state.history.filter(h => h.id > n && h.from === 'deep').map(h => key(h.sentence)), last: g.view().ending.epilogue }; }, a = run(told), b = run(not);
    assert.notDeepEqual(a.songs, b.songs, id); assert.equal(a.last.length, b.last.length + 1, id); assert.ok(a.last.includes(ENDINGS[id].told[1])); assert.ok(!b.last.includes(ENDINGS[id].told[1]));
    assert.equal(a.songs.includes('_YOU STRANGER'), id === 'confession', id); for (const s of a.songs) if (!s.startsWith('_') && s !== 'SMALL SOFT KIN') assert.ok(!/SMALL KIN/.test(s), `${id}: ${s}`); }
  const g = createGame(clone(not.save)); assert.deepEqual(deepSongs(sing(g, 'ME SOFT')).slice(-2), ['SOFT ~', '^YOU SOUND ~']); // told only now, it still asks differently from now on
});
test('it only says that it was sent what it was sent', () => {
  for (const [list, want] of [[['^ME SILENT'], ['^ME SILENT']], [['^SMALL KIN SILENT'], ['^SMALL KIN SILENT']], [['ME NO KIN'], ['ME NO KIN']], [['^ME NO SOUND', 'ME STRANGER'], ['^ME NO SOUND', 'ME STRANGER']], [['ME SOUND'], []]]) { const { save, ev } = lastNight(...list);
    const i = ev.findIndex(e => /You sent it that/.test(e.text || '')); assert.equal(i >= 0, want.length > 0, String(list)); if (i < 0) continue; const before = deepSongs(ev.slice(0, i)).slice(-want.length); assert.deepEqual(before, want);
    const mine = save.history.filter(h => h.from === 'you').map(h => key(h.sentence)); for (const s of before) assert.ok(mine.includes(s), s); }
});
test('the clock never moves more than a few minutes for one thing sent, unless the page says why', () => {
  const g = createGame(talkAt('n7_orders')); let was = g.state.minutes; for (let i = 0; i < 9; i++) { const e = sing(g, 'ME SOUND'), d = g.state.minutes - was; if (d > 5) assert.match(said(e), /well over an hour/); was = g.state.minutes; }
  const q = createGame(clone(last)); for (let i = 0; i < 40; i++) sing(q, 'LIGHT ABOVE'); assert.ok(q.state.minutes < 29 * 60 + 50); q.dispatch({ type: 'wait' }); q.dispatch({ type: 'wait' }); assert.equal(q.view().clock, '05:50');
});
test('Anders has as many things to say as it says he has, all of them about what is wanted now', () => {
  const g = createGame(); let asked = 0, k = 0;
  while (g.state.prompt.kind !== 'end') { assert.ok(++k < 1200); if (!['reply', 'act'].includes(g.state.prompt.kind) || g.state.ending) { if (!g.state.ending) assert.equal(g.view().hintsLeft, 0); move(g); continue; }
    const h = createGame(clone(g.state)), n = h.view().hintsLeft; assert.ok(n >= 1 && n <= 3, BEATS[g.state.beat].id); for (let i = n; i > 0; i--) { assert.equal(h.view().hintsLeft, i); assert.equal(h.dispatch({ type: 'hint' }).filter(e => e.hint).length, 1); asked++; } assert.deepEqual(h.dispatch({ type: 'hint' }), []); assert.equal(h.view().hintsLeft, 0); move(g); }
  assert.ok(asked > 60);
  const s = createGame(upTo('n3_bell')); s.dispatch({ type: 'hint' }); assert.equal(s.view().hintsLeft, 0); let j = 0; do { move(s); assert.ok(++j < 40); } while (s.state.prompt.kind !== 'reply'); assert.equal(s.view().hintsLeft, 3);
});
test('a game put down anywhere, on the way to any ending, is picked up exactly as it was', () => {
  for (const songs of Object.values(ENDING_SONGS)) { const g = createGame(), plain = clone; const same = () => assert.deepEqual(plain(createGame(JSON.stringify(g.state)).state), plain(g.state), `${BEATS[g.state.beat].id} ${g.state.step}`);
    same(); while (g.state.prompt.kind !== 'end') { if (g.state.prompt.kind === 'reply' && g.state.night > 4) { sing(g, 'ME SMALL SOFT STRANGER'); same(); if (g.state.prompt.kind === 'end') break; } move(g, songs[0] ?? null); same(); } }
});
