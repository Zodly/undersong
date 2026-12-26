// Puts the game on the desk. The core says what happens; this file decides when: a song is drawn as it is heard, words wait
// for it to end, the world changes before anybody remarks on it, and some silences are left alone.
import { createGame } from '../core/game.js';
import { createDesk } from './desk.js';
import { createScene } from './scene.js';
import { createSynth } from './synth.js';

const HUM = .6, FIRST = { weather: 'snow', moon: 0, ice: .15, hum: .6, dawn: 0 };                                   // what the gauge reads on an ordinary night
const NIGHTS = {                                  // the top line of the recorder log, as the operator would write it
  1: 'Snow, wind north and not much of it. Relief came by boat at dusk.',
  2: 'Cloud. Said to be lifting.',
  3: 'Clear. Moon past the half. Nothing expected.',
  4: 'Snow again. Sea quiet under it.',
  5: 'Ice on the ladder. Forecast moderate, easing.',
  6: 'Clear, very still. No moon.',
  7: 'Clear. Generator off at 06:00.',
};
// What the sea does while the last pages are read. The light only ever goes one way.
const AFTER = { truth: { weather: 'snow', dawn: .62 }, leaving: { weather: 'clear', dawn: 1 }, invitation: { weather: 'clear', dawn: .9 }, letgo: { weather: 'cloud', dawn: .7 }, silence: { weather: 'clear', dawn: .6 } };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const say = JSON.stringify;

// ---------------------------------------------------------------- keeping things
// Storage may be missing or refuse (a sandboxed frame, a private window). Then the game is kept only as long as the page is.
const store = (() => {
  let disk = null; const memory = new Map();
  try { disk = window.localStorage; disk.setItem('undersong.try', '1'); disk.removeItem('undersong.try'); } catch { disk = null; }
  return {
    get kept() { return !!disk; },
    get(k) { try { return JSON.parse(memory.get(k) ?? (disk && disk.getItem('undersong.' + k)) ?? 'null'); } catch { return null; } },
    set(k, v) { const s = say(v); if (disk) try { disk.setItem('undersong.' + k, s); memory.delete(k); return; } catch { /* full: hold it in the hand instead */ } memory.set(k, s); },
    drop(k) { memory.delete(k); if (disk) try { disk.removeItem('undersong.' + k); } catch { /* as it was */ } },
  };
})();

// ---------------------------------------------------------------- what the window is told
function toWindow(s) {
  const out = { ...s }, w = s.weather;
  if ('hum' in s) out.hum = clamp(s.hum / HUM, 0, 1);
  if (w) out.swell = { storm: 1, snow: .16, cloud: .26, clear: .13, fog: .08 }[w] ?? .2;
  return out;
}
function toEar(s, all = s) {
  const out = {};
  if ('weather' in s) out.weather = s.weather; if ('ice' in s) out.ice = s.ice; if ('hum' in s) out.hum = clamp(s.hum / HUM, 0, 1);
  if ('ship' in s || 'engine' in s) { // a ship is heard for as long as her engine runs, seen or not, and one on a rope is not heard at all
    const v = all.ship; out.ship = !v ? (all.engine ? .32 : null) : v.kind === 'boat' ? { near: .32, small: true } : v.engine === false ? (v.tow ? { near: .42, small: true } : null) : { x: v.x };
  }
  return out;
}
function windowInWords(s) {
  const sky = { clear: s.dawn > .3 ? 'Clear sky, getting light' : s.moon > .3 ? 'Clear night, moon on the water' : 'Clear night, stars', cloud: s.dawn > .3 ? 'Grey morning, cloud' : 'Low cloud', snow: 'Snow falling', storm: 'Storm, great seas, spray on the glass', fog: 'Fog' }[s.weather];
  return ['The window. ' + sky, s.ship && (s.ship.kind === 'boat' ? 'A small boat with one lamp' : s.ship.tow ? 'A small boat with one lamp, and behind it on a rope a freighter' : 'A freighter, all her lamps lit'), s.surfaced && 'A long grey back in the water', s.lampOn && 'A glow under the water where the winch rope goes in', s.hum === 0 && 'The mast lamp is out', s.ice > .5 && 'Ice on the rails'].filter(Boolean).join('. ') + '.';
}

// ---------------------------------------------------------------- the watch
const root = document.getElementById('undersong'), synth = createSynth();
let game = null, queue = [], playing = false, gone = 0;          // `gone` changes when a different game is sat down to
let shown = null, talk = [], final = null, ended = false;        // what the player has actually seen, as against what is already so
let nudge = null, before = null, replaying = null;
let looked = false, sights = new Set(), settled = false;   // the window filling the room by itself, and what it has already done that for
let runsOn = false;                               // whether what was last heard or read leads straight on

const desk = createDesk(root, {
  onAdvance: press, onSing: s => { if (playing || !game.view().canSing) return false; act({ type: 'sing', sentence: s }); },
  onHear: s => replay(s, 'you', 'keyer', 'keyer'), onReplay: e => replay(e.sentence, e.from, 'strip', e.id),
  onTear: id => act({ type: 'tear', shape: id }), onTurn: id => act({ type: 'turn', shape: id }), onGloss: (shape, text) => { game.dispatch({ type: 'gloss', shape, text }); keepSoon(); },
  onWinch: item => { if (!playing) act({ type: 'winch', item }); }, onLamp: on => { if (!playing) act({ type: 'lamp', on }); },
  onHint: () => { if (!playing) act({ type: 'hint' }); }, onRestart: () => { if (!playing) act({ type: 'restartGenerator' }); }, onWait: () => { if (!playing) act({ type: 'wait' }); },
  onSettings: settle, onTitle: choose, onResize: () => scene && scene.resize(), onFraming: k => { framing = k; frameSea(); }, settled: () => !!scene && settled, onLookAway: () => { if (looked) press(); }, onLookNext: () => { if (looked || nudge) { press(); return true; } if (!playing && game.state.prompt.kind === 'advance') { press(); return true; } return false; }, sfx: name => synth.sfx(name),
});
let scene = null, framing = 'pages';
// Behind the pages the station is seen from the water. From the desk, or by somebody at the glass, the sea is seen from the station.
function frameSea(how) {
  if (!scene) return; const pages = framing === 'pages', tall = innerHeight > innerWidth && shown && shown.scene.surfaced;   // on a tall screen the hut would stand in front of her
  scene.set({ view: pages && !tall ? 'outside' : 'window', glass: framing === 'desk' ? 1 : pages ? 0 : .3 }, how || { instant: !settled || desk.settings.reducedMotion });
}
const settings = store.get('settings');
if (settings) desk.applySettings(settings);
settle(desk.settings, false);

function settle(s, write = true) {
  synth.setVolume({ master: s.master, song: s.song, room: document.hidden ? 0 : s.room });
  if (scene) scene.setReducedMotion(s.reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (write) store.set('settings', s);
}
for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => synth.unlock(), { capture: true });
document.addEventListener('visibilitychange', () => { settle(desk.settings, false); if (document.hidden) keep(); });
addEventListener('pagehide', keep);

// -- time that can be cut short
function pause(ms, guard = 0) {
  const started = performance.now(), mine = gone;
  return new Promise(done => {
    const t = setTimeout(end, ms);
    function end() { clearTimeout(t); if (nudge === end) nudge = null; done(mine === gone); }
    nudge = () => { if (performance.now() - started >= guard) end(); };
  });
}
function press() {
  if (nudge) return nudge();
  if (!playing && game && game.state.prompt.kind === 'advance') act({ type: 'advance' });
}

// -- saving: what is so, what has been shown of it, and what is still to be shown
let later = 0;
function keep() { clearTimeout(later); later = 0; if (game && shown) store.set('save', bundle()); }
function keepSoon() { if (!later) later = setTimeout(keep, 500); }
const bundle = () => ({ state: game.state, queue, shown, talk, final, ended });

function act(action) {
  const had = game.state.ending && { ...game.state.ending }, events = game.dispatch(action), v = game.view();
  if (game.state.ending && (!had || had.id !== game.state.ending.id)) final = action.type === 'sing' ? action.sentence : null;   // the last thing sung can still change it
  desk.setView({ shapes: v.shapes });             // the notebook looks for a new slip at once
  if (action.type === 'advance' && events.length) queue.push({ type: 'clock', clock: v.clock });
  queue.push(...events);
  const at = events.findIndex(e => e.type === 'beat' && e.id === 'n7_question');
  if (at >= 0) store.set('last', { ...bundle(), queue: events.slice(at) });
  keep();
  if (playing) return;
  if (events.some(e => e.type !== 'newShape')) play(); else sync();
}

// Everything is as the core says it is, and the player may do something about it.
function sync() {
  const v = game.view(); shown = { scene: v.scene, echoes: v.echoes, clock: v.clock, night: v.night, title: v.title };
  desk.teletype.setSkip(false); desk.setView(v);
}
const past = () => { const due = new Set(queue.filter(e => e.type === 'song').map(e => e.id)); return game.view().history.filter(h => !due.has(h.id)); };

function hold() {                                 // hands off while something is happening
  const v = game.view();
  desk.setBusy('quiet'); desk.setPrompt(null); desk.setView({ canSing: false, canRestart: false, hintsLeft: null, winch: { ...v.winch, item: shown.scene.winch ?? null, lampOn: !!shown.scene.lampOn, available: false } });
  desk.teletype.setSkip(true);
}

async function play() {
  if (playing) return; playing = true;
  const mine = gone; before = null; runsOn = false;
  hold();
  for (;;) {
    while (queue.length) {
      const e = queue[0]; await perform(e); if (mine !== gone) return;
      queue.shift(); if (e.type === 'song' || e.type === 'text') before = e;
      if (e.type === 'song') desk.setView({ history: past() });
      keepSoon();
    }
    // Songs follow one another by themselves, as they do; words wait to have been read.
    if (game.state.prompt.kind !== 'advance' || !runsOn) break;
    await pause(runsOn === 'song' ? 1000 : 250); if (mine !== gone) return;
    if (!(await clear(mine))) return;
    if (game.state.prompt.kind !== 'advance' || queue.length) continue;
    act({ type: 'advance' });
  }
  playing = false; nudge = null; sync(); keep();
}
// Wait for anybody who is writing in the notebook, looking back along the paper, or hearing something again.
const occupied = () => desk.notebook.isOpen || desk.screens.active || desk.strip.away || replaying || (document.activeElement && document.activeElement.matches('.slip-gloss'));
async function clear(mine) {
  if (!occupied()) return true;
  let on = false; desk.teletype.setSkip(false); desk.teletype.setWaiting(true);
  while (!on && occupied()) { await new Promise(r => { const t = setTimeout(r, 200); nudge = () => { if (desk.notebook.isOpen || desk.screens.active) return; on = true; clearTimeout(t); r(); }; }); nudge = null; if (mine !== gone) return false; }
  desk.teletype.setWaiting(false); desk.teletype.setSkip(true);
  if (!on) await pause(700);
  return mine === gone;
}

// A few things are worth looking up for. The window fills the room for some seconds, and any key or press ends it.
function sight(set) {
  const was = shown.scene, n = shown.night, x = set.ship && set.ship.kind === 'freighter' ? set.ship.x : null;
  const k = set.weather === 'storm' && was.weather !== 'storm' ? ['storm', 6500] : set.hum === 0 && was.hum > 0 ? ['dark', 5000] : x > .3 && x < .7 ? ['ship', 7000] : set.surfaced && !was.surfaced ? ['back', 5500] : set.dawn >= .4 && (was.dawn || 0) < .4 ? ['dawn', 7000] : null;
  if (!k || sights.has(k[0] + n)) return 0; sights.add(k[0] + n); return k[1];
}
async function lookUp(ms) {                       // what is said about it is read under it
  const next = queue.slice(1).find(e => !['scene', 'sounder', 'clock'].includes(e.type)), said = next && next.type === 'text' && next.who === 'narration' && !next.page ? next : null;
  looked = true; desk.look({ text: said ? said.text : '' });
  await pause(said ? Math.max(ms, 2600 + said.text.length * 45) : ms, 500); looked = false; desk.lookAway(); if (said) said.seen = true;
}

function setWorld(set, how) {
  const was = shown.scene; shown.scene = { ...was, ...set };
  scene.set(toWindow(set), how); synth.ambience(toEar(set, shown.scene)); desk.setScene(set); desk.describeWindow(windowInWords(shown.scene));
  if ('winch' in set || 'lampOn' in set) desk.setView({ winch: { ...game.view().winch, item: shown.scene.winch ?? null, lampOn: !!shown.scene.lampOn, available: false } });
  if (how) return;
  if ('winch' in set && set.winch === null && was.winch) synth.sfx('winch', { dur: 1.8 });
  if (set.winch === 'bell') setTimeout(() => synth.sfx('bell'), 1900);
  if (set.lampOn && !was.lampOn) synth.sfx('lamp');
}

async function perform(e) {
  switch (e.type) {
    case 'clock': shown.clock = e.clock; desk.setClock(e.clock); return;
    case 'beat': {
      const night = e.night !== shown.night; shown.night = e.night; shown.title = e.title; runsOn = false;
      if (night) { // the next evening is got ready behind the card
        const mark = { who: 'night', text: `Night ${e.night}` }; talk.push(mark); desk.teletype.rule(mark.text); scene.setEchoes([]);
        const card = desk.showNight({ night: e.night, title: e.title, note: NIGHTS[e.night] });
        for (const x of queue.slice(1)) { if (x.type === 'scene') setWorld(x.set, { instant: true }); else if (x.type === 'sounder') setEchoes(x.echoes); else if (x.type !== 'clock') break; }
        desk.setView({ night: e.night, title: e.title });
        await card; synth.unlock(); return pause(700);
      }
      desk.setView({ night: e.night, title: e.title }); return;
    }
    case 'scene': {
      const died = e.set.hum === 0 && shown.scene.hum > 0, ms = desk.looking || occupied() ? 0 : sight(e.set); setWorld(e.set);
      if (ms) return lookUp(ms);
      if (died) await pause(3200, 400);           // nobody says anything at all for a moment
      return;
    }
    case 'sounder': return setEchoes(e.echoes);
    case 'song': return song(e);
    case 'text': return words(e);
    case 'nightEnd': runsOn = true; return pause(900);
    case 'ending': return ending(e);
  }
}
function setEchoes(list) { shown.echoes = list; scene.setEchoes(list); desk.setEchoes(list); }

async function song(e) {
  const mine = gone, clock = game.state.history.find(h => h.id === e.id)?.clock ?? shown.clock;
  const wait = e.from === 'you' ? 150 : before && before.type === 'song' && before.from === 'you' ? (game.state.ending && !game.state.ending.last ? 3400 : 1300) : before && before.type === 'text' ? 700 : 350;
  if (!(await pause(wait))) return;
  if (replaying) replaying.stop();
  shown.clock = clock; desk.setClock(clock); runsOn = 'song';
  desk.setBusy(e.from); const c = desk.song(e.sentence, e.from, { clock }), deep = shown.echoes.find(x => x.id === 'singer'), began = performance.now();
  nudge = () => { if (performance.now() - began > 450) synth.stop(); };
  await synth.sing(e.sentence, { from: e.from, onProgress: c.progress, distance: e.from === 'deep' ? (deep ? clamp(.12 + deep.depth * .7, 0, 1) : .95) : undefined });
  nudge = null; c.done(); desk.setBusy('quiet'); if (mine === gone) await pause(250);
}

async function words(e) {
  const mine = gone; runsOn = false;
  // when all that follows a song is what was seen, it was heard in silence, and the silence comes first
  if (before && before.type === 'song') if (!(await pause(before.from === 'you' && e.who === 'narration' ? (game.state.ending ? 3000 : 1700) : 550))) return;
  // the last thing said has to have been read before the next is
  if (before && before.type === 'text' && !before.seen) if (!(await pause(clamp(500 + before.text.length * 28, 900, 4200)))) return;
  if (e.page) {                                   // a page of the log is a page: it is read in the hand
    talk.push({ who: 'log', text: e.title }); desk.teletype.put({ who: 'log', text: e.title });
    desk.setView({ logPages: game.view().logPages }); synth.sfx('turn');
    if (!desk.notebook.isOpen) desk.notebook.open('log', { inHand: true }); runsOn = true;
    while (desk.notebook.isOpen && mine === gone) await new Promise(r => setTimeout(r, 120));
    return;
  }
  talk.push({ who: e.who, text: e.text }); while (talk.length > 120) talk.shift();
  if (e.seen) { runsOn = true; desk.teletype.put({ who: e.who, text: e.text }); return; }   // it has been read already, under the window
  desk.setBusy('text');
  nudge = () => desk.teletype.finish(); await desk.say({ who: e.who, text: e.text }); nudge = null;
  if (e.hush && mine === gone) { runsOn = true; await pause(e.hush * 1000, 400); }
}

async function ending(e) {
  const mine = gone; ended = true; keep(); await pause(1200); if (mine !== gone) return;
  desk.setView(game.view()); await lastPages(e);
}
async function lastPages(e) {                    // it goes on getting light while the page is read
  const after = AFTER[e.id] || { weather: 'clear', dawn: .78 }; synth.ambience({ weather: after.weather, hum: 0, ship: null, coda: 1 }); scene.set({ weather: after.weather, dawn: Math.max(shown.scene.dawn || 0, after.dawn) });
  await desk.showEnding({ title: e.title, epilogue: e.epilogue, sentence: final, right: !!shown.scene.surfaced });   // the page is laid where it hides nobody
  await desk.showFinal(); front();
}

// -- hearing something again
async function replay(sentence, from, where, id) {
  if (replaying) { const same = replaying.id === id; replaying.stop(); if (same) return; }
  if (playing && !occupied() && where !== 'keyer') return;
  const me = replaying = { id, stop: () => synth.stop() };
  desk.setHearing(where, id);
  await synth.sing(sentence, { from });
  if (replaying === me) { replaying = null; desk.setHearing(null); }
}

// ---------------------------------------------------------------- sitting down, and getting up
function sit(saved) {
  gone++; synth.stop(); looked = false; sights = new Set(); playing = false; nudge = null; queue = []; talk = []; final = null; ended = false; replaying = null;
  game = createGame(saved && saved.state); desk.reset();
  if (saved) ({ queue, shown, talk, final, ended } = saved); else { const v = game.view(); shown = { scene: v.scene, echoes: v.echoes, clock: v.clock, night: 0, title: '' }; }
  const v = game.view(); desk.closeScreens();
  desk.setView({ ...v, ...shown, history: past(), prompt: null, canSing: false, hintsLeft: null, winch: { ...v.winch, available: false } });
  scene.set({ lampDepth: null, ship: null, ...toWindow(shown.scene) }, { instant: true }); scene.setEchoes(shown.echoes); synth.ambience({ ship: null, ...toEar(shown.scene), coda: ended ? 1 : 0, ...(ended ? { hum: 0 } : {}) }); desk.describeWindow(windowInWords(shown.scene));
  for (const t of talk) t.who === 'night' ? desk.teletype.rule(t.text) : desk.teletype.put(t);
  if (ended && v.ending) return lastPages(v.ending);
  if (queue.length) play(); else if (!saved) act({ type: 'advance' }); else sync();
}
function good(s) { return s && s.state && s.shown && Array.isArray(s.queue) && Array.isArray(s.talk) && createGame(s.state).state.songs === s.state.songs && createGame(s.state).state.beat === s.state.beat ? s : null; }
function front() {
  const s = good(store.get('save')), last = good(store.get('last'));
  synth.ambience({ weather: 'calm', hum: 0, ship: null, coda: .8 });
  scene.set({ lampDepth: null, ship: null, surfaced: 0, ...(s ? toWindow(s.shown.scene) : toWindow(FIRST)) }, { instant: !settled });   // the sea behind the title is the one that was left
  desk.showTitle({ canContinue: !!s && !s.ended, night: s && s.shown.night, ended: !!s && s.ended, last: !!last && !!s && s.ended, kept: store.kept });
}
function choose(what) {
  synth.unlock();
  if (what === 'new') { store.drop('last'); return sit(null); }
  sit(good(store.get(what === 'last' ? 'last' : 'save')));
}

const flat = /[?&]flat\b/.test(location.search);
requestAnimationFrame(() => setTimeout(() => {
  scene = createScene(desk.windowCanvas, { reducedMotion: desk.settings.reducedMotion || undefined, flat });
  front(); settled = true;
  let was = performance.now();
  requestAnimationFrame(function loop(t) { const dt = clamp((t - was) / 1000, 0, .25); was = t; scene.frame(dt || .001); desk.frame(dt); requestAnimationFrame(loop); });
}, 0));
