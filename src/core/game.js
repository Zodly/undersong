// The state machine. One plain JSON object, one way to change it, nothing hidden: no clock, no chance but the seed in the state.
// A game made from a saved state goes on exactly as the original would have.
import { WORDS, ROOTS, mirror } from './lexicon.js';
import { validSentence, parse, line, sing, key } from './grammar.js';
import { BEATS, PAGES, ENDINGS } from './script.js';
import { newWorld, newMind, respond, notice, learn, complete } from './mind.js';

export const VERSION = 3;
const HISTORY = 500, GLOSS = 80;
const ITEMS = ['lamp', 'herring', 'bell'];
const copy = x => JSON.parse(JSON.stringify(x));

const toMinutes = t => { const [h, m] = t.split(':').map(Number); return (h < 12 ? h + 24 : h) * 60 + m; };
const toClock = v => `${String(Math.floor(v / 60) % 24).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;

const fresh = seed => ({
  version: VERSION, seed: seed >>> 0, night: 1, beat: 0, step: 0, entered: false, nightDone: 0,
  minutes: toMinutes('22:10'), title: '',
  prompt: { kind: 'advance' }, turn: null, tag: null,
  scene: { weather: 'snow', ship: null, moon: 0, ice: .15, lampDepth: null, lampOn: false, hum: .6, dawn: 0, surfaced: 0, strain: .3 },
  echoes: {}, items: [], shapes: {}, order: [], history: [], songs: 0, hints: {}, log: [], wires: [],
  world: newWorld(), mind: newMind(), choices: {}, quotes: {}, canTurn: false, ending: null, endStep: 0,
});

function sound(s) {
  const obj = x => x && typeof x === 'object' && !Array.isArray(x);
  return obj(s) && s.version === VERSION && Number.isInteger(s.beat) && s.beat >= 0 && s.beat < BEATS.length && Number.isInteger(s.step) && s.step >= 0 && s.step <= BEATS[s.beat].steps.length
    && obj(s.world) && obj(s.world.past) && obj(s.world.soon) && obj(s.mind) && Array.isArray(s.mind.vocab) && Array.isArray(s.mind.strays) && obj(s.scene) && obj(s.echoes) && obj(s.shapes) && obj(s.prompt) && obj(s.hints) && obj(s.quotes)
    && [s.order, s.history, s.log, s.items, s.wires].every(Array.isArray) && s.order.every(id => Object.hasOwn(WORDS, id) && obj(s.shapes[id])) && (s.ending === null || obj(s.ending));
}

export function createGame(save, { seed = 1907 } = {}) {
  let st = null;
  try { const s = typeof save === 'string' ? JSON.parse(save) : save; if (sound(s)) st = copy(s); } catch { /* an unreadable save is no save */ }
  st ??= fresh(seed);
  let out = [];

  const rand = () => {
    st.seed = (st.seed + 0x6D2B79F5) >>> 0;
    let t = Math.imul(st.seed ^ (st.seed >>> 15), 1 | st.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const beat = () => BEATS[st.beat];
  const step = () => beat().steps[st.step];
  // in an ending, what was sung to bring it about can still be asked after
  const ctx = (sem = st.ending?.said && parse(st.ending.said, 'station')) => ({ w: st.world, m: st.mind, tag: st.tag, choices: st.choices, sem, sung: x => !!st.shapes[x]?.sung });
  const deciding = () => !st.ending && st.prompt.kind !== 'advance';

  const lastly = () => (st.ending && !st.ending.done && st.ending.last ? ENDINGS[st.ending.id].steps[st.endStep].last : null); // one more thing to say
  const keyer = () => !!lastly() || deciding() && st.order.length > 0 && !step().act?.noSing;

  // ------------------------------------------------------------ emitting
  const emit = e => { out.push(e); return e; };
  const text = (who, t, more) => { if (who === 'anders') st.wires.push({ night: st.night, clock: toClock(st.minutes), who, text: t }); emit({ type: 'text', who, text: t, ...more }); };

  function meet(id) {
    if (!WORDS[id]) return;
    const known = st.shapes[id];
    if (known) { known.heard = true; return; }
    st.shapes[id] = { heard: true, torn: false, turned: false, gloss: '', sung: false };
    st.order.push(id);
    emit({ type: 'newShape', shape: id });
  }
  function song(from, sentence) {
    const id = ++st.songs;
    emit({ type: 'song', from, sentence: copy(sentence), id });
    st.history.push({ id, from, sentence: copy(sentence), clock: toClock(st.minutes), night: st.night });
    if (st.history.length > HISTORY) st.history.shift();
    for (const w of sentence.words) { if (from === 'you') st.shapes[w] && (st.shapes[w].sung = true); else meet(w); }
    if (from !== 'you') learn(st.mind, sentence.words);
  }

  function scene(set) {
    const w = st.world;
    Object.assign(st.scene, copy(set));
    for (const k of ['hum', 'moon', 'dawn', 'lampOn']) if (k in set) w[k] = set[k];
    if ('weather' in set) w.storm = set.weather === 'storm';
    if ('ship' in set) w.ship = set.ship ? set.ship.kind : null;
    emit({ type: 'scene', set: copy(set) });
  }
  function echo(change) {
    for (const [id, e] of Object.entries(change)) {
      if (e === null) delete st.echoes[id];
      else st.echoes[id] = { ...(st.echoes[id] || { id }), ...e };
    }
    const s = st.echoes.singer;
    if (s) { st.world.depth = s.depth; st.world.x = s.x; }
    emit({ type: 'sounder', echoes: copy(Object.values(st.echoes)) });
  }
  function lower(item) {
    st.world.winch = item;
    const depth = item === 'lamp' ? .4 : item === 'bell' ? .3 : .26;
    if (item) { st.world.past[item === 'herring' ? 'food' : item] = true; scene({ lampDepth: item === 'lamp' ? depth : null, lampOn: item === 'lamp', winch: item }); echo({ winch: { kind: 'winch', depth, x: .54, size: .07 } }); }
    else { if (st.scene.winch || st.scene.lampOn) scene({ lampDepth: null, lampOn: false, winch: null }); if (st.echoes.winch) echo({ winch: null }); }
  }

  // everything about a step that is not itself a line to read or a song to hear
  function quiet(x) {
    if (x.clock) st.minutes = Math.max(st.minutes, toMinutes(x.clock));
    if (x.allow === 'turn') st.canTurn = true;
    if (x.items) st.items = [...x.items];
    if (x.vocab) learn(st.mind, x.vocab);
    if (x.do === 'raise' || x.winch === null) lower(null);
    if (x.world) { Object.assign(st.world, x.world); if (x.world.holding) st.world.past.hold = true; if (x.world.shoal === false && st.echoes.shoal) echo({ shoal: null }); }
    for (const k of x.past || []) st.world.past[k] = true;
    for (const k of x.soon || []) st.world.soon[k] = true;
    for (const k of x.soonNot || []) delete st.world.soon[k];
    if (x.scene && Object.keys(x.scene).length) scene(x.scene);
    if (x.echo) echo(x.echo);
  }
  // returns true if there was something to stop for
  function play(x) {
    if (x.if && !x.if(ctx())) return false;
    quiet(x);
    if (x.page) {
      const p = PAGES[x.page];
      if (!st.log.includes(x.page)) st.log.push(x.page);
      text('log', p.lines.join('\n'), { title: p.title, page: x.page, shapes: copy(p.shapes || []) });
      for (const g of p.shapes || []) for (const w of g.words) meet(w);
      return true;
    }
    if (x.text) { text(x.who, x.text, x.hush ? { hush: x.hush } : undefined); return true; }
    if (x.quote) { song('deep', st.quotes[x.quote] || line('^STRANGER COME')); return true; }
    if (x.song) { song(x.from || 'deep', line(x.song)); return true; }
    return false;
  }
  const playAll = list => { for (const x of list) play(x); };

  function prompt(p) { st.prompt = p; emit({ type: 'prompt', ...p }); }
  function ask(list) {
    for (const t of list || []) song('deep', line(t));
    const last = list?.length ? line(list.at(-1)) : null;
    st.mind.asked = last?.open ? last : null;
  }

  // ------------------------------------------------------------ going on
  function open(x) {
    const kind = x.reply || x.free ? 'reply' : 'act', d = x.reply || x.free || x.act;
    st.turn = { tries: 0, waits: 0, near: [], sung: 0, moment: 0, due: false };
    prompt({ kind, note: d.note, ...(x.act ? { want: d.want } : {}), wait: x.free ? d.end : d.waited ? 'Say nothing' : 'Let a minute pass', free: !!x.free });
  }
  function shut() { st.turn = null; st.step++; st.mind.asked = null; st.prompt = { kind: 'advance' }; }

  function enter() {
    const b = beat();
    if (b.night !== st.night) { st.night = st.world.night = b.night; st.minutes = 0; st.world.shoal = st.world.holding = false; st.mind.pending = null; st.mind.promised = []; st.mind.strays = []; }
    st.entered = true; st.title = b.title; st.tag = null;
    if (!st.world.shoal && st.echoes.shoal) delete st.echoes.shoal;
    const c = b.steps.find(x => x.clock);
    if (c) st.minutes = Math.max(st.minutes, toMinutes(c.clock));
    emit({ type: 'beat', id: b.id, night: b.night, title: b.title });
  }

  function advance() {
    if (st.ending) return advanceEnding();
    if (!st.entered) enter();
    for (;;) {
      if (st.step >= beat().steps.length) {
        const next = BEATS[st.beat + 1];
        if (next.night !== st.night && st.nightDone < st.night) { st.nightDone = st.night; emit({ type: 'nightEnd', night: st.night }); return prompt({ kind: 'advance' }); }
        st.beat++; st.step = 0; enter();
        continue;
      }
      const x = step();
      if (x.reply || x.act || x.free) { if (!x.if || x.if(ctx())) return open(x); st.step++; continue; }
      st.step++;
      if (play(x)) {
        const y = step(); // do not make anyone press on twice to be asked something
        if (y && (y.reply || y.act || y.free) && !y.if) return open(y);
        return prompt({ kind: 'advance' });
      }
    }
  }

  function end(id, said = null) { st.ending = { id, done: false, said: copy(said) }; st.endStep = 0; st.mind.asked = null; st.turn = null; st.prompt = { kind: 'advance' }; advanceEnding(); }
  function advanceEnding() {
    if (st.ending.done) return;
    const e = ENDINGS[st.ending.id];
    while (st.endStep < e.steps.length) {
      const x = e.steps[st.endStep];
      if (x.last) { st.ending.last = true; return prompt({ kind: 'reply', note: x.last.note, wait: x.last.wait, free: false }); }
      st.endStep++;
      if (play(x)) return prompt({ kind: 'advance' });
    }
    if (e.coda && !st.ending.coda) { st.ending.coda = true; song('tape', line(e.coda)); }
    st.ending.done = true;
    st.prompt = { kind: 'end' };
    emit({ type: 'ending', id: st.ending.id, title: e.title, epilogue: [...e.epilogue] });
  }

  // ------------------------------------------------------------ the player's turn
  // Time passes when the player does something, and never far enough to matter.
  function tick() {
    const later = beat().steps.slice(st.step).concat(...BEATS.slice(st.beat + 1).filter(b => b.night === st.night).map(b => b.steps)).find(x => x.clock);
    const cap = later ? toMinutes(later.clock) - 1 : beat().id === 'n7_question' ? toMinutes('05:55') : toMinutes(beat().steps.findLast(x => x.clock).clock) + 140;
    st.minutes = Math.max(st.minutes, Math.min(st.minutes + 2, cap));
  }

  function effect(e) {
    const w = st.world;
    if (e.depth !== undefined && st.echoes.singer) echo({ singer: { depth: +e.depth.toFixed(3), ...(e.atCalf ? { x: .5 } : {}) } });
    if (e.cable !== undefined) { w.holding = e.cable; if (e.cable) w.past.hold = true; if (st.echoes.singer) echo({ singer: { depth: e.cable ? .35 : .25, x: e.cable ? .5 : .56 } }); }
    if (e.shoal) { w.shoal = true; w.past.food = true; echo({ shoal: { kind: 'shoal', depth: .15, x: .6, size: .35 } }); }
    if (e.fed) { w.hungry = false; w.past.food = w.past.hunger = true; }
    if (e.pause) text('narration', 'Flat paper, for about as long as it can bear.');
    if (e.visit) {
      const was = st.world.depth;
      if (st.echoes.singer) echo({ singer: { depth: .84, x: .5 } });
      text('narration', VISIT[(w.visits = (w.visits || 0) + 1) % VISIT.length]);
      if (st.echoes.singer) echo({ singer: { depth: was } });
    }
    if (e.soft) w.soft = true;
    if (e.look) { echo({ singer: { depth: .04, x: .48 } }); scene({ surfaced: 1 }); text('narration', LOOK); scene({ surfaced: 0 }); echo({ singer: { depth: .16, x: .5 } }); }
    if (e.still === 'under' && st.echoes.singer) echo({ singer: { depth: .06, x: .5 } });
    if (e.still) { const seen = (w.stills ??= {}), k = seen[e.still] || 0; seen[e.still] = k + 1; text('narration', STILL[e.still][k % STILL[e.still].length]); }
    if (e.call) text('narration', CALL[(w.calls = (w.calls || 0) + 1) % CALL.length]);
  }
  // some things are noticed before it answers, and some after
  function answer(r) { for (const e of r.effects) if (!e.after) effect(e); for (const s of r.songs) song('deep', s); for (const e of r.effects) if (e.after) effect(e); }
  const talk = sentence => {
    if (st.world.shoal && !step().reply && rand() < .4) { st.world.shoal = false; echo({ shoal: null }); }
    answer(respond(st.world, st.mind, sentence, rand, { brief: !step().free }));
  };

  function moments(x) {
    const f = x.free;
    if (st.turn.sung % (f.every || 3) === 0) st.turn.due = true;
    if (!f.moments || !st.turn.due || st.mind.hush || st.turn.moment >= f.moments.length) return; // nothing barges in on something heavy
    st.turn.due = false; playAll(f.moments[st.turn.moment++]);
  }
  // The question is put again after anything that was not an answer to it.
  function again(d) { if (d.ask) ask(d.ask); prompt(st.prompt); }

  function doSing({ sentence }) {
    if (!keyer() || !validSentence(sentence) || !sentence.words.every(w => st.shapes[w])) return;
    const l = lastly();
    if (l) {
      song('you', { words: [...sentence.words], register: sentence.register, open: sentence.open });
      const r = l.reply(parse(sentence, 'station'));
      if (r.to) return end(r.to, sentence); // it was told one thing, and now it has been told another
      playAll(r);
      st.ending.last = false; st.endStep++;
      return prompt({ kind: 'advance' });
    }
    const x = step();
    song('you', { words: [...sentence.words], register: sentence.register, open: sentence.open });
    tick();
    if (x.free || x.act) {
      talk(sentence); st.turn.sung++;
      if (x.free) { moments(x); return prompt(st.prompt); }
      return again(x.act);
    }
    const d = x.reply, asked = d.ask?.length ? parse(line(d.ask.at(-1)), 'deep') : null;
    const sem = complete(parse(sentence, 'station'), asked, !!d.finishes);
    const tag = sem.ok && d.accept(sem, ctx(sem));
    if (tag) {
      learn(st.mind, sentence.words);
      if (d.final) return end(tag, sentence);
      st.tag = st.choices[beat().id] = tag;
      if (d.keep) st.quotes[d.keep] = copy(sentence);
      shut();
      return advance();
    }
    const near = sem.ok ? (d.near || []).findIndex((k, i) => (k.always || !st.turn.near.includes(i)) && k.if(sem, ctx(sem))) : -1;
    learn(st.mind, sentence.words);
    if (near >= 0) { st.turn.near.push(near); playAll(d.near[near].do); }
    else {
      const before = st.world.depth;
      st.mind.asked = d.ask?.length && line(d.ask.at(-1)).open ? line(d.ask.at(-1)) : null;
      talk(sentence);
      if (d.evidence?.length) playAll(d.evidence[st.turn.tries % d.evidence.length]);
      if (st.echoes.singer && Math.abs(st.world.depth - before) > .02) echo({ singer: { depth: before, x: .5 } });
    }
    st.turn.tries++;
    again(d);
  }

  function doWait() {
    if (lastly()) { st.ending.last = false; st.endStep++; return advanceEnding(); }
    if (!deciding()) return;
    const x = step();
    if (x.free) { shut(); return advance(); }
    const d = x.reply || x.act, waits = d.waits || [];
    if (d.waited && st.turn.waits >= waits.length) return end(d.waited);
    tick();
    if (waits.length) playAll(waits[st.turn.waits % waits.length]);
    else text('narration', WAITING[Math.floor(rand() * WAITING.length)]);
    st.turn.waits++;
    again(d);
  }

  // For an `act` step: was this the thing? If so the script goes on.
  function did(action) {
    const x = deciding() && step();
    if (!x?.act || !x.act.accept(action, ctx())) return false;
    shut(); advance();
    return true;
  }

  function doWinch({ item }) {
    if (!deciding() || !(item === null || st.items.includes(item)) || item === st.world.winch) return;
    if (st.world.hum === 0) return; // no power, no winch
    const was = st.world.winch, x = step();
    tick(); lower(item);
    if (item && did({ type: 'winch', item })) return;
    if (st.world.present) {
      const wrong = x.act?.wrongFor?.[item];
      if (wrong) { playAll(wrong); }
      else if (item === null) answer(notice(st.world, st.mind, { kind: 'raised', item: was }, rand));
      else answer(notice(st.world, st.mind, { kind: item === 'lamp' ? 'lampOn' : item === 'bell' ? 'bell' : st.world.hungry ? 'herringFed' : 'herringFull' }, rand));
    }
    if (item && x.act?.wrong) playAll(x.act.wrong[st.turn.tries++ % x.act.wrong.length]);
    x.free ? prompt(st.prompt) : again(x.reply || x.act);
  }
  function doLamp({ on }) {
    if (!deciding() || st.world.winch !== 'lamp' || typeof on !== 'boolean' || on === st.world.lampOn || st.world.hum === 0) return;
    const x = step();
    tick(); scene({ lampOn: on, lampDepth: on ? .4 : null }); // the window only knows of a light if it is lit
    if (did({ type: 'lamp', on })) return;
    if (st.world.present) answer(notice(st.world, st.mind, { kind: on ? 'lampOn' : 'lampOff' }, rand));
    x.free ? prompt(st.prompt) : again(x.reply || x.act);
  }
  function doRestart() {
    if (!deciding() || st.world.hum !== 0) return;
    const x = step();
    if (x.act?.want !== 'restart') return;
    st.turn.tries++;
    if (st.turn.tries < x.act.tries) { playAll(x.act.failed); return prompt({ ...st.prompt, ...(x.act.after ? { note: x.act.after } : {}) }); }
    did({ type: 'restartGenerator' });
  }
  function doHint() {
    const left = hintsLeft();
    if (!left) return;
    const b = beat(), used = st.hints[b.id] || 0;
    st.hints[b.id] = used + 1;
    text('anders', b.hints[used], { hint: true });
    prompt(st.prompt);
  }
  const hintsLeft = () => (deciding() ? Math.max(0, beat().hints.length - (st.hints[beat().id] || 0)) : 0);

  function tear(id) { if (st.shapes[id]) st.shapes[id].torn = true; }
  function doTear({ shape }) {
    if (!st.shapes[shape] || st.shapes[shape].torn) return;
    tear(shape); did({ type: 'tear', shape });
  }
  function doTurn({ shape }) {
    if (!st.shapes[shape] || st.shapes[shape].turned) return;
    if (!st.canTurn) return text('narration', THICK); // the good roll does not show its back
    tear(shape); st.shapes[shape].turned = true;
    const o = mirror(shape);
    if (!st.shapes[o]) {
      st.shapes[o] = { heard: false, torn: true, turned: true, gloss: '', sung: false };
      st.order.push(o);
      emit({ type: 'newShape', shape: o });
    } else { tear(o); st.shapes[o].turned = true; }
    did({ type: 'turn', shape });
  }
  function doGloss({ shape, text: t }) {
    if (!st.shapes[shape] || typeof t !== 'string') return;
    tear(shape);
    st.shapes[shape].gloss = t.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, GLOSS);
    if (deciding()) did({ type: 'tear', shape });
  }

  const DO = {
    advance: () => { if (st.prompt.kind === 'advance') advance(); },
    sing: doSing, tear: doTear, turn: doTurn, gloss: doGloss, winch: doWinch, lamp: doLamp, hint: doHint, restartGenerator: doRestart, wait: doWait,
  };

  return {
    get state() { return st; },
    // Changes the game. An action that is not possible just now does nothing and returns [].
    dispatch(action) {
      out = [];
      if (action && Object.hasOwn(DO, action.type)) DO[action.type](action);
      const events = out; out = [];
      return events;
    },
    view() {
      const e = st.ending;
      return copy({
        night: st.night, clock: toClock(st.minutes), title: st.title, scene: st.scene, echoes: Object.values(st.echoes),
        shapes: st.order.map(id => ({ id, heard: st.shapes[id].heard, torn: st.shapes[id].torn, turned: st.shapes[id].turned, gloss: st.shapes[id].gloss })),
        history: st.history, prompt: st.prompt,
        winch: { available: st.items.length > 0 && deciding() && st.world.hum > 0, items: ITEMS.filter(i => st.items.includes(i)), item: st.world.winch, lampOn: st.world.lampOn },
        canSing: keyer(), canTurn: st.canTurn, canRestart: deciding() && st.world.hum === 0 && step().act?.want === 'restart',
        hintsLeft: hintsLeft(),
        logPages: st.log.map(id => ({ id, ...PAGES[id] })),
        wires: st.wires,
        // Only once it is over: the player's own words beside the real ones.
        ending: e?.done ? { id: e.id, title: ENDINGS[e.id].title, epilogue: ENDINGS[e.id].epilogue,
          glosses: ROOTS.flatMap(r => [r.id, r.opp]).map(id => ({ id, met: !!st.shapes[id], yours: st.shapes[id]?.gloss || '', real: WORDS[id].gloss })) } : null,
      });
    },
  };
}

const THICK = 'You hold it up and turn it round. It is good thick paper, and nothing shows.';
const VISIT = [
  'It has been down there again. You only see it on the sounder. The pen has nothing to say about it.',
  'The large mark goes to the bottom, to the small one, and comes back, before the paper has moved a hand\'s breadth.',
  'The large mark goes down beside the small one, and you watch the two of them until the paper needs feeding. Then it is back.',
];
const LOOK = 'The back comes up beside the landing, and rolls, and there is an eye. It looks at your lit window for some time. You cannot tell whether it sees anybody in it.';
const STILL = {
  hush: ['On the sounder the large mark, which is never quite still, is quite still.', 'Nothing moves on the sounder. The pen waits with it.'],
  lift: ['The pen lifts, and is a long time coming down again.', 'The pen goes to draw something, and does not, and then does.'],
  blank: ['The paper runs on, blank. It has heard you.', 'You get a yard of paper back with nothing on it. The mark has not gone anywhere.', 'Nothing. It stays where it can hear you.'],
  under: ['It comes right up under the boards, until you could tap on the floor and touch it.', 'It is so close under the floor that the sounder gives up, and draws one thick line for the two of you.'],
  leg: ['There is a long slow scrape along the iron. It has laid its side against the leg of the station, and left it there.', 'It leans on the station. You feel it in the chair.'],
  round: ['The large mark goes once round the legs, and comes back to where it was.', 'It goes round the legs again, all four, close to.'],
  two: ['It is at the bottom, beside the small mark. Nothing is drawn. You sit with the two of them until the paper wants feeding.', 'It has gone down to the small mark. You watch them both, and after a time you find you have turned your lamp down.'],
};
const CALL = [
  'It turns away from you to draw that, and waits, and draws nothing else.',
  'It has turned right away from the station to sing that, and it is a good deal louder than it ever is with you. Then it listens. Nothing out there answers.',
  'It sends that out to the west, and then to the south, and listens after each. Flat paper.',
];
const WAITING = [
  'You wait. The pen draws a long flat line and seems content to.',
  'You wait. Something settles in the stove.',
  'You wait. The generator goes on being what you hear instead of nothing.',
  'You wait. So does it. It is better at this than you are.',
];
export { sing, line, key };
