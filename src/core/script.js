// The seven nights, as data.
//
// A beat is a list of steps. Each step does one thing:
//   { who, text }                       someone writes or something is noticed (`hush`: seconds of nothing after it)
//   { song, from, echo }                a song in shorthand ('_' low, '^' high, trailing '~' open); echo moves marks as it sings
//   { scene, echo, past, soon, world }  the world changes, without a pause
//   { page }                            a page of Tove's log comes to hand
//   { clock }  { vocab }  { items }     time; words it may use in free talk; what the winch may carry
//   { allow: 'turn' }                   from here on the paper can be turned over
//   { last }                            in an ending: up to three more things the player may sing before six (see `once`)
//   { quote }  { recall }               the singer sings back something the player once sent: the answer to a reply with `keep`;
//                                       or what it was told in free talk ('silent': of silence; 'self': of who they are)
//   { reply }  { act }  { free }        the player's turn
// `if` on any step decides, when the step is reached, whether it happens.
//
// A reply is judged by what it means (accept), never by its spelling. A miss gets a true answer from the singer,
// then the next piece of evidence, then the question again (in other words, if the near miss has its own `ask`, or the reply has a `then`).
// A reply or act may carry its own `hints`; otherwise the beat's are for it. Nothing here ever says what a shape means.
import { says, denies, outsider } from './grammar.js';

const n = (text, more) => ({ who: 'narration', text, ...more });
const a = (text, more) => ({ who: 'anders', text, ...more });
const s = (song, echo, more) => ({ song, echo, ...more });
const tape = (song, from = 'tape') => ({ song, from });
const clock = t => ({ clock: t });
const at = (depth, x) => ({ singer: { depth, ...(x === undefined ? {} : { x }) } });
const tag = t => c => c.tag === t;
const known = c => !!c.knows, unknown = c => !c.knows; // whether it has been told who is up here
const light = c => c.m.grave !== c.w.night && !c.latest.some(x => ['KIN', 'HOLD', 'SILENT', 'STRANGER', 'LETGO'].includes(x)); // nobody has said anything heavy tonight

const SELF = ['station', null], IT = ['deep', null];
const any = () => 'any';
const BACK = (depth, x) => ({ singer: { kind: 'singer', depth, x, size: .55 } }), AWAY = { singer: null };
const sizes = (m, w) => m.words.includes(w);

// ------------------------------------------------------------------ Tove's pages
export const PAGES = {
  handover: { title: 'Left on the desk', lines: [
    'To whoever they send.',
    'Generator wants feeding at eight and at four. The kettle sticks; hit it on the left. The herring in the cold store is not for you.',
    'If something turns up on the paper, tear off the pieces and write down what you think. I am not going to tell you what I think. I was wrong about one of them for eleven years and very sure.',
    'T. Halloran'] },
  paper: { title: 'February, ninth year', lines: [
    'Supply boat late again. Out of chart paper, so I have been running the backs of old rolls.',
    'It is thin stuff. With the lamp behind it you can read Tuesday straight through Wednesday, the wrong way up. Spent most of the night looking at that instead of doing the inventory.'] },
  building: { title: 'April, second year', lines: [
    'It sings this one at the legs of the station, never at the boat, never at the bell. So: the building.',
    'Neat. Pleased with that.'], shapes: [{ words: ['YOU'], note: 'the building' }] },
  spring: { title: 'November, fourth year', lines: [
    'Everything on the strip tonight is down at the bottom edge. Took the pen carriage apart. Cleaned it, changed the spring, put it back.',
    'Next song, bottom edge. It is not the spring.'] },
  friend: { title: 'May, fifth year', lines: [
    'It has something it calls me. Two pieces, always together. I have it down as friend.',
    'So I call it the same thing back. It goes quiet when I do. Manners, I expect.'], shapes: [{ words: ['SMALL', 'KIN'], note: 'friend' }] },
  herring: { title: 'March, seventh year', lines: [
    'Landing covered in herring again. Third time this month. Gulls beside themselves.',
    'Wrote to the mainland to ask if it is a known phenomenon. They wrote back to ask how many herring.'] },
  overspec: { title: 'June, twelfth year', lines: [
    'They have sent an engineer to find out why our cable is the only one on this coast that did not part in January.',
    'He measured it for two days. He has written "overspecified". He is a nice man. I gave him some herring.'] },
  tea: { title: 'October, this year', lines: ['Read back through all nineteen years today.', 'Made tea. Did not drink it.'] },
  rock: { title: 'October, first year', lines: [
    'New generator went in on Tuesday. Runs like a sewing machine and never stops. I expect I will stop hearing it.',
    'Large animal close in all week. Does not feed, does not leave.',
    'New mark on the sounder, small, on the bottom, right under the legs. It is not on the chart. Put it down as rock.'] },
  last: { title: 'November, this year', lines: [
    'Asked to be relieved a week early. They did not ask why, which was kind, or it was the weekend.',
    'There is a thing I ought to have sung a long time ago. I have it as far as the breath.',
    'Be good to it. Feed the generator.'] },
};

// ------------------------------------------------------------------ meanings asked for
const isSound = m => says(m, { who: SELF, p: 'SOUND' });
const arrives = m => m.tense === 'notyet' && !m.open && (says(m, { who: ['ship', 'bell', 'big', 'small', 'light', 'lamp', 'seal'], p: ['COME', 'ABOVE', 'SOUND', 'HARD', 'STRANGER', 'BIG', 'SMALL'] })
  || m.clauses.some(c => !c.preds.length && c.subj.some(x => x.ref === 'ship' || x.ref === 'seal')));
const shipThing = c => c.subj.some(x => ['ship', 'bell', 'seal'].includes(x.ref));
const shipIs = (m, ps, no = []) => m.clauses.some(c => (shipThing(c) || !c.subj.length) && (c.preds.some(q => (q.neg ? no : ps).includes(q.p)) || (!c.preds.length && ps.includes('ABOVE') && c.subj.some(x => x.place === 'ABOVE'))));
const wasShip = m => !m.open && m.tense === 'before' && shipIs(m, ['COME', 'GO', 'ABOVE', 'SOUND']);
const quiet = m => shipIs(m, ['SILENT']) || says(m, { who: ['ship', null], p: 'SOUND', neg: true });
const shipGone = m => !m.open && m.tense === 'now' && shipIs(m, ['GO', 'SILENT'], ['ABOVE', 'COME', 'SOUND']);

// "YOU ~" "SMALL KIN": what the player says it, or they, are.
const calls = (m, who) => {
  for (const c of m.clauses) {
    if (c.subj.length && !c.subj.some(x => x.ref === who)) continue;
    const words = [...c.subj.flatMap(x => (x.head === 'KIN' ? [x.head, ...x.mods] : x.mods)), ...c.preds.flatMap(q => (q.neg ? [] : q.is ? [q.is.head, ...q.is.mods] : [q.p]))];
    if (words.length) return words;
  }
  return [];
};

// ------------------------------------------------------------------ the last sentence
// What was sung, taken as an answer to the last question. null: it was something else, and the question stands.
export function classify(m) {
  if (!m.ok || m.open) return null;
  const has = q => says(m, q), later = m.tense !== 'before';
  const S = ['station', null];
  // "no: me, small kin" is not a yes with a cough in front of it
  if (denies(m) || outsider(m)) return 'confession';
  const bare = m.clauses.every(c => !c.subj.length || (!c.preds.length && c.subj.length === 1 && !['ME', 'YOU', 'KIN'].includes(c.subj[0].head)));        // it only finishes the sentence, so the sentence's own time holds
  const ahead = m.tense === 'notyet' || (bare && m.tense === 'now');
  if (has({ who: null, p: 'STRANGER' }) && later) return 'confession';
  if (has({ who: 'calf', p: ['SILENT', 'BELOW', 'COLD', 'DARK'] }) || m.clauses.some(c => c.subj.some(x => x.ref === 'calf' && x.place)) || (m.tense !== 'notyet' && m.clauses.some(c => !c.preds.length && c.subj.some(x => x.ref === 'calf')))) return 'confession';
  if (ahead && has({ who: [...S, 'bell'], p: 'SILENT' })) return 'truth'; // whatever else is in the sentence, that is in it
  if (later && (has({ p: 'LETGO', who: ['deep', 'station', null] }) || has({ who: ['deep', 'station', null], p: 'HOLD', neg: true }) || has({ who: 'deep', p: 'GO' }))) return 'letgo';
  if (later && has({ p: 'HOLD', who: ['deep', 'station', null] })) return 'hold';
  if (later && has({ p: ['COME', 'ABOVE'], who: ['deep', null] })) return 'invitation';
  if (later && has({ p: 'COME', who: 'station' })) return 'invitation';
  if (later && (has({ who: S, p: 'GO' }) || (m.tense === 'notyet' && (has({ who: S, p: 'BIG' }) || m.clauses.some(c => c.subj.some(x => x.ref === 'deep' && x.head === 'KIN' && !c.preds.length)))))) return 'leaving';
  if (ahead && (has({ who: [...S, 'bell'], p: ['SILENT', 'DARK', 'COLD'] }) || has({ who: S, p: ['SOUND', 'WARM'], neg: true }))) return 'truth';
  if (m.bare) return m.particle === 'NO' ? 'truth' : 'lie';
  // "no, small kin sound": no to what was asked, and then what was asked
  if (later && m.particle === 'NO' && has({ who: S, p: ['SOUND', 'WARM'] })) return 'truth';
  if (later && (m.clauses.some(c => c.preds.some(q => (q.p === 'KIN' || (q.p === 'SOUND' && q.obj?.head === 'KIN')) && !q.neg) && c.subj.every(x => ['station', 'deep'].includes(x.ref))) || m.words.every(x => x === 'KIN'))) return 'kin';
  if (ahead && has({ who: S, p: ['SOUND', 'WARM', 'LIGHT'] })) return 'lie';
  if (ahead && m.particle === 'NO' && has({ who: S, p: 'SILENT', neg: true })) return 'lie';
  return null;
}

// ------------------------------------------------------------------ the nights
const SWITCH = ['The switch is on the same panel as the winch.', 'Off, then on. I am aware of how it sounds.'];
export const BEATS = [

// ============================== NIGHT ONE
{ id: 'n1_relief', night: 1, title: 'Relief', steps: [
  clock('22:10'),
  { scene: { weather: 'snow', hum: .6, moon: 0, ice: .15, dawn: 0, lampDepth: null, lampOn: false, ship: null, strain: .3, surfaced: 0 }, echo: { still: { kind: 'still', depth: .93, x: .5, size: .12 } } },
  n('Station Skarv is one room on four steel legs, on a rock, with the sea on every side of it. The boat that brought you took Tove Halloran away. You passed each other on the ladder. She had one bag.'),
  n('She looked at the water, not at you, and said the kettle sticks.'),
  a('Skarv, this is mainland. Anders, night desk. You will be the relief.'),
  a('Seven nights, then we switch her off and somebody comes for you with a boat. Nothing to do but keep the recorder inked and the generator fed.'),
  n('The generator is under the floor. You stopped hearing it about a minute after you came in. The gauge on the wall still hears it.'),
  n('There are two other instruments that matter. The recorder draws whatever the hydrophone picks up: a pen, a roll of cream paper, a flat blue-black line. The sounder draws whatever is in the water.'),
  n('Tonight that is one mark. Small, on the bottom, directly under the station. On the chart somebody has written rock, in pencil.'),
  { page: 'handover' },
  a('She was out there nineteen years. Do not move her mug.'),
], hints: [] },

{ id: 'n1_rise', night: 1, title: 'Something on the paper', steps: [
  clock('23:35'),
  n('At twenty-five to twelve there is a second mark on the sounder. It is a great deal larger than the first, and very deep, and it is not where it was a minute ago.', { echo: { singer: { kind: 'singer', depth: .86, x: .72, size: .55 } }, world: { present: true } }),
  s('ME COME', at(.68, .66)),
  n('The pen has stopped drawing a flat line.'),
  s('ME COME', at(.46, .58)),
  n('The mark is half way up the paper. It stops there.'),
  s('ME SOUND', at(.46, .55)),
  s('ME SOUND'),
  n('It has not moved since. The pen has.'),
  a('Is that the whale? That is Tove\'s whale. We have it down as a whale.'),
  a('She used to tear the strip up and keep the bits. There is a notebook in the drawer, unless she took it. If she took it there is another notebook in the drawer.'),
  { if: c => !c.torn(), act: { note: 'The strip hangs over the edge of the desk. Tear a shape off it and keep it.', want: 'tear', noSing: true, accept: x => x.type === 'tear' || x.type === 'turn' } },
  { if: tag('done'), ...n('It comes away cleanly along the grid. You could write under it, if you had an opinion.') },
  { if: c => c.tag !== 'done', ...n('There is a piece of tonight on the desk already. It came away cleanly along the grid. You could write under it, if you had an opinion.') },
], hints: [
  'The paper tears. That is the whole of the training.',
  'Pick any shape off the strip and tear it. Your choice. I will not be marking it.',
  'Go to a shape on the strip or in the notebook and tear it off. Then you own it.'] },

{ id: 'n1_breath', night: 1, title: 'A flat line', steps: [
  clock('23:50'),
  s('ME SOUND'),
  s('YOU ~'),
  n('The pen runs out flat, the way it does when somebody holds a breath, and lifts.'),
  n('Nothing. The mark on the sounder is quite still.'),
  s('YOU ~'),
  n('Under the recorder there is a row of brass keys, wired to a transducer on the leg of the station. The brass is worn through to a different metal in the middle.'),
  { reply: { note: 'The pen is waiting. So is the mark on the sounder.', ask: ['YOU ~'], accept: m => !m.open && says(m, { p: 'COME' }) ? 'come' : 'yes', waits: [[s('ME SOUND')]] } },
  // it takes a wrong word up, looks into it, and puts the right one in its place
  { if: tag('come'), ...s('COME ~') },
  { if: tag('come'), ...n('It goes and looks along the landing, and round all four legs. Nothing has moved. Nothing here ever does.', { echo: at(.4, .5) }) },
  s('YOU SOUND', at(.22, .52)),
  n('It has come up forty metres in the time it took to draw that.'),
  s('YOU SOUND YOU SOUND'),
], hints: [
  'Tove said it used to stop half way through things. She said it was the most patient thing she had ever met, and she had met me.',
  'It has gone quiet at the same place twice. What do you do when somebody on the telephone goes quiet?',
  'Never mind what. Press some keys and send it. The worst it can do is be a whale.'] },

{ id: 'n1_finish', night: 1, title: 'The rest of it', steps: [
  clock('00:20'),
  s('ME GO', at(.24, .92)),
  n('It has gone out sideways, over the edge of the paper. The sounder has the small mark on it and nothing else.', { echo: AWAY }),
  s('ME SOUND'),
  s('ME SOUND'),
  n('There is nothing on the sounder for that to have come from.'),
  s('ME COME', BACK(.24, .62)),
  n('It stays long enough for you to be sure of it. Then it slides out over the edge a second time, and this time the pen draws the front of a line and no more.', { echo: AWAY }),
  s('ME ~'),
  { reply: { note: 'Nothing on the sounder but the small mark. The line has been left flat.', ask: ['ME ~'],
    accept: m => !m.open && m.clauses.length === 1 && m.clauses[0].preds.every(q => q.p === 'GO') && (says(m, { who: IT, p: 'GO' }) ? 'yes' : says(m, { who: 'station', p: 'GO' }) && 'me'),
    near: [
      { if: m => says(m, { who: 'deep', p: 'COME' }), always: true, do: [s('ME COME', BACK(.2, .56)), n('It is back almost before your keys have stopped. It looks the station over, finds nothing the matter, and slides out over the edge again.', { echo: AWAY })] },
      { if: m => says(m, { who: 'deep', p: 'SOUND' }), do: [s('ME SOUND'), n('It seems to have no quarrel with that. The sounder is still empty.')] },
    ],
    evidence: [
      [s('ME COME', BACK(.24, .66)), s('ME GO', at(.24, .95)), n('And over the edge.', { echo: AWAY })],
      [n('You run the sounder paper back and lay it beside the strip. There is a place where the large mark comes in, and a place where it goes over the edge, and a long place where it does neither. The pen was drawing at all three.')],
      [s('ME COME', BACK(.3, .7)), n('It waits a moment, where you can see it.'), s('ME GO', at(.3, .95)), n('Then you cannot.', { echo: AWAY })],
    ] } },
  // sung in its own words, and so, from the station, about the station: it comes to see, and then says which of the two of them it was
  { if: tag('me'), ...n('It is back at once, a good deal faster than it left, and goes round the legs of the station. All four are where they were.', { echo: BACK(.14, .5) }) },
  { if: tag('me'), ...s('YOU GO ~') },
  { if: tag('me'), ...s('YOU SOUND') },
  { if: tag('me'), ...n('Then it slides out over the edge a third time.', { echo: AWAY }) },
  s('ME GO'),
  n('It draws that from wherever it is.'),
  s('ME COME', BACK(.12, .5)),
  n('Then the pen stops. The mark does not go anywhere. For five minutes by the clock it hangs there, close enough to hit with a boot, and there is nothing on the paper at all.'),
  s('ME SOUND'),
  n('That is what it draws as soon as it is drawing again.'),
  s('YOU SOUND'),
  s('ME SOUND YOU SOUND'),
  n('The mark has come up so close under the floor that the sounder draws the two of you as one thing.'),
  a('You have gone quiet. Are you talking to it? She did that.'),
], hints: [
  'I had an aunt like that. She would start a sentence and look at you until you had finished it. You learned to.',
  'Watch the sounder, not the paper. What had it just done when it stopped half way through the line?',
  'It has done that once already tonight, and that time it finished the line itself.'] },

{ id: 'n1_talk', night: 1, title: 'Small hours', steps: [
  clock('01:05'),
  n('It does not seem to be in a hurry. Neither are you until eight.'),
  { free: { note: 'The keys are yours. When you have had enough, let it go.', end: 'Let it go for the night', every: 2, moments: [
    [a('If you are going to be up all night with it, eat something. I have a pie.')],
    [n('Snow against the window. The mug by the kettle says Bodo Rowing Club, and has been glued.')],
  ] } },
  s('ME GO', at(.4)),
  s('ME GO', at(.7, .6)),
  n('The large mark goes down the paper and off the edge of it. The small one is where it always is.', { echo: { singer: null }, world: { present: false } }),
  a('Quiet again? Go to bed. One down.'),
], hints: [
  'Watch the sounder while you sing at it, not the paper. The paper only tells you what you said.',
  'There is one it drew going over the edge of your sounder and one it drew as it came back. I would be curious what happens if you draw them.',
  'When you are done, let it go for the night. It will be back. She said it was always back.'] },

// ============================== NIGHT TWO
{ id: 'n2_lamp', night: 2, title: 'Lamp', steps: [
  clock('22:00'),
  { scene: { weather: 'cloud', moon: 0, hum: .6 }, items: ['lamp'] },
  { page: 'building' },
  a('Evening. I have a list. You are to test everything we are about to throw away. Item one, the underwater lamp. It is on the winch. Put it down and tell me if it lights.'),
  { act: { note: 'Anders wants the lamp put down on the winch.', want: 'winch', accept: x => x.type === 'winch' && x.item === 'lamp' } },
  n('The drum turns. A yellow-white patch goes down through the dark water and gets smaller and greener.', { past: ['lamp'], echo: { singer: { kind: 'singer', depth: .7, x: .7, size: .55 } }, world: { present: true } }),
  s('LIGHT COME', at(.55, .6)),
  n('The large mark comes in from the side and goes round under the lamp, slowly, once.'),
  s('LIGHT BELOW'),
  a('Lit, good. Now the switch. Off, please, and then on again. They want to know the switch works. On a lamp they are scrapping.'),
  { act: { note: 'Anders wants the switch tested. Off first.', want: 'lamp', hints: SWITCH, accept: x => x.type === 'lamp' && !x.on } },
  s('LIGHT GO'),
  { act: { note: 'And on again.', want: 'lamp', hints: SWITCH, accept: x => x.type === 'lamp' && x.on } },
  s('LIGHT COME'),
  s('LIGHT LIGHT'),
  a('Switch works. I have written "switch works".'),
], hints: [
  'The winch is the drum by the window with the handle on it. The lamp is the thing that looks like a lamp.',
  'Down first. We will come to the switch.',
  'The lamp, on the hook, in the water. Nobody has ever failed this one.'] },

{ id: 'n2_below', night: 2, title: 'Up and down', steps: [
  clock('23:10'),
  n('You wind the lamp back in. About eleven the cloud comes off the moon, and there is suddenly a sea out there.', { scene: { weather: 'clear', moon: .7 }, winch: null, past: ['moon'] }),
  s('LIGHT ABOVE', at(.3, .5)),
  n('Beside the landing there is a back in the water. It is grey and wet and roughly the length of a boat shed.', { scene: { surfaced: 1 }, echo: at(.05, .48) }),
  s('ME ABOVE'),
  n('Then there is only water, closing.', { scene: { surfaced: 0 }, echo: at(.6, .5) }),
  s('ME BELOW'),
  s('YOU ABOVE'),
  s('ME ~'),
  { reply: { note: 'It is a long way down on the sounder, and it has left the line flat.', ask: ['YOU ABOVE', 'ME ~'],
    accept: m => !m.open && says(m, { who: IT, p: 'BELOW' }) && 'yes',
    near: [
      { if: m => says(m, { who: 'station', p: 'BELOW' }), do: [n('A long pause. The mark comes up, looks over the legs of the station, and goes back down to where it was.'), s('YOU ABOVE')] },
      { if: m => says(m, { who: IT, p: 'ABOVE' }), do: [n('It comes up at once and breaks the surface by the landing, as though to be fair to you.', { scene: { surfaced: 1 }, echo: at(.05) }), s('ME ABOVE'), n('And goes down again.', { scene: { surfaced: 0 }, echo: at(.6) })] },
    ],
    evidence: [
      [s('ME ABOVE', at(.06)), s('ME BELOW', at(.6)), n('Up, and down. The pen draws one shape at the top of the climb and another at the bottom of it.')],
      [s('LIGHT ABOVE'), n('The moon has not moved. The mark has not either.')],
    ] } },
  s('YES', at(.45)),
  s('YES'),
  s('ME BELOW'),
], hints: [
  'Where is it, on the sounder? And where was it when the pen drew the other one?',
  'It has told you where one of you is. I would look at the drawing it made at the bottom of the dive.',
  'You have heard the word you need. It sang it twice, both times from the same place.'] },

{ id: 'n2_dark', night: 2, title: 'Tuesday through Wednesday', steps: [
  clock('00:30'),
  n('The good roll runs out at half past twelve. The only other one in the cupboard is thin and grey, and one side of it has already been used.'),
  { page: 'paper' },
  n('A strip of the thin paper has blown against the shade of the desk lamp and stuck there, wrong side out. The ink shows through perfectly well.', { allow: 'turn' }),
  { do: 'raise' },
  s('LIGHT ABOVE', at(.35, .5)),
  s('LIGHT ABOVE'),
  n('It goes down past where the lamp was. It goes down past where the lamp could have reached. The moon does not get that far either.', { echo: at(.78, .5) }),
  s('BELOW ~'),
  { reply: { note: 'It is as deep as the paper goes. It has left the line flat.', ask: ['LIGHT ABOVE', 'BELOW ~'],
    accept: m => !m.open && (says(m, { who: ['below', 'deep', 'light', null], p: 'DARK' }) || says(m, { who: ['below', null], p: 'LIGHT', neg: true })
      || m.clauses.some(c => c.subj.some(x => x.ref === 'dark') || (c.denied && c.subj.some(x => x.ref === 'light')))) && 'yes',
    near: [
      { if: m => says(m, { who: ['deep'], p: 'BELOW' }) || (m.clauses.some(c => c.subj.some(x => x.ref === 'below') && c.preds.some(q => q.p === 'YOU'))), do: [s('YES'), s('ME BELOW'), n('It waits, politely. That was true. It does not seem to have been the end of the sentence.')] },
      { if: m => says(m, { who: ['station', 'light', 'moon'], p: 'ABOVE' }), do: [s('YES'), n('It agrees with you about that. It stays where it is, at the bottom.')] },
      { if: m => says(m, { who: ['below', 'deep', null], p: 'LIGHT' }), do: [n('The mark goes all the way to the bottom and along it and back, like somebody checking under a bed.'), s('LIGHT ~')] },
    ],
    evidence: [
      [s('ME ABOVE', at(.1)), s('ME BELOW', at(.78)), n('Those two are side by side on the strip now. The desk lamp is behind it.')],
      [s('LIGHT COME'), n('A ragged edge of cloud goes over the moon. The room dims.', { scene: { moon: .1 } }), s('LIGHT GO'), n('And off it again.', { scene: { moon: .7 } })],
      [n('It starts again from further back, slowly, leaving gaps.'), s('ME YOU'), s('COME GO'), s('ABOVE BELOW'), s('LIGHT ~')],
      [n('It draws a pair, waits, draws another pair, waits. Laid over each other against the lamp, the two halves of each pair would be the same strip of paper.'), s('ABOVE BELOW'), s('LIGHT ~')],
    ] } },
  s('YES', at(.5)),
  { if: c => c.sung('DARK'), ...n('You look back along the strip for that one, to see where you got it. It is not there.') },
  s('DARK'),
  s('BELOW DARK'),
  s('LIGHT BELOW ~'),
  s('NO'),
  s('DARK DARK'),
  a('You are using a lot of paper for a quiet night.'),
], hints: [
  'Do you know what I liked about her reports? She did both sides of the page.',
  'Take two that you are sure go together. Put one against the lamp, back to front, and look at the other.',
  'It does not expect you to have heard this one. It expects you to have it already, in the notebook, the wrong way up.'] },

{ id: 'n2_talk', night: 2, title: 'Small hours', steps: [
  clock('01:40'),
  { vocab: ['NO', 'YES', 'DARK'] },
  n('It comes up to where it was last night and stays, a little under the floor.', { echo: at(.22, .52) }),
  { free: { note: 'The keys are yours, and the winch. When you have had enough, let it go.', end: 'Let it go for the night', every: 2, moments: [
    [n('Behind the snow showers there is a green band low in the sky. It moves the way curtains do.', { scene: { aurora: 1 } }), s('LIGHT ABOVE'), s('LIGHT LIGHT ABOVE')],
    [a('Pie is finished. I am on to the biscuits I keep for visitors. There are no visitors.')],
    [n('The moon goes behind something and stays there.', { scene: { moon: 0, weather: 'cloud', aurora: 0 } }), s('LIGHT GO'), s('DARK ABOVE')],
  ] } },
  s('ME GO', at(.7, .6)),
  n('The mark goes down into the part of the paper where it lives.', { echo: { singer: null }, world: { present: false }, do: 'raise' }),
  a('Two. Sleep.'),
], hints: [
  'You have a lamp and a switch and something down there with opinions. I would put those together.',
  'Try telling it something that is plainly not so. People are very informative when they are correcting you.',
  'When you are done, let it go for the night. I will be here. I am always here, it is in the contract.'] },

// ============================== NIGHT THREE
{ id: 'n3_high', night: 3, title: 'Nothing on the list', steps: [
  clock('21:50'),
  { scene: { weather: 'clear', moon: .55, ice: .25, aurora: 0, moonLow: 0 }, echo: { singer: { kind: 'singer', depth: .4, x: .5, size: .55 } }, world: { present: true }, soon: ['ship'], items: ['lamp', 'bell'] },
  { page: 'spring' },
  n('It is here before you have your coat off.'),
  s('BIG LIGHT ABOVE'),
  n('That was the ordinary place on the paper. The next is not. The pen goes up to the top edge of the strip and draws there.'),
  s('^STRANGER COME'),
  s('^HARD STRANGER ABOVE'),
  n('You look out. Moon, water, water.'),
  a('Traffic tonight, one moment. No. Nothing on my list for your side. Why, what have you got?'),
  s('^BIG HARD STRANGER COME'),
  n('You watch an empty sea for twenty minutes with your hands in your sleeves.'),
  clock('22:15'),
  n('Then there is a light on the horizon, and then there are eleven.', { scene: { ship: { kind: 'freighter', x: .1 } }, echo: { ship: { kind: 'ship', depth: .02, x: .1, size: .8 } }, past: ['ship'], soonNot: ['ship'] }),
  s('STRANGER COME', at(.55)),
  a('Ah. Bulk carrier, ore, eight hours late and running with everything lit. She has just been put on my list. How did you know?'),
  n('She goes by to the south, long as a street.', { scene: { ship: { kind: 'freighter', x: .5 } }, echo: { ship: { kind: 'ship', depth: .02, x: .5, size: .8 } } }),
  s('BIG HARD STRANGER ABOVE'),
  s('BIG BIG'),
  n('You can feel her in the floor. Every cup on the shelf is talking.'),
  s('HARD SOUND SOUND'),
  n('The mark has gone in behind the legs, and keeps the station between itself and the noise.'),
  s('HARD STRANGER GO', null, { scene: { ship: { kind: 'freighter', x: .92 } }, echo: { ship: { kind: 'ship', depth: .02, x: .92, size: .8 } } }),
  n('The last of her lights goes under the edge of the sea, and her mark goes off the edge of the sounder.', { scene: { ship: null, engine: true }, echo: { ship: null } }),
  s('STRANGER GO'),
  n('The cups have not stopped. You can hear her engine in the floor for ten minutes after there is nothing left of her to look at.'),
  s('STRANGER SOUND'),
], hints: [] },

{ id: 'n3_bell', night: 3, title: 'Item two', steps: [
  clock('23:20'),
  { scene: { engine: false } },
  a('Since you are up. Item two is an iron bell on a rope. They used to dip it in fog, to tell ships where the rock was. Dunk it, please, and I will tick it.'),
  n('It hangs by the window with a grey sock tied round the clapper.'),
  { act: { hints: ['It is iron, it is on a rope, and it is bell-shaped. Same winch as the lamp, different hook.'], note: 'Anders wants the iron bell put down on the winch.', want: 'winch', accept: x => x.type === 'winch' && x.item === 'bell',
    wrong: [[a('That was not a bell. I heard that it was not a bell.')]] } },
  n('It goes down without a sound. You turn the hydrophone up until you can hear the rope getting wet. Nothing from the bell at all.', { past: ['bell'] }),
  s('HARD COME'),
  s('SMALL HARD', at(.3, .56)),
  n('The large mark lays its chin against it, and leans. The bell does not give.'),
  s('HARD HARD'),
  a('For the form, I have to hear it ring. Is there something in it?'),
  n('There is. The sock works loose as you are reading that, and the clapper finds the side, once, twice.'),
  s('HARD SOUND'),
  s('SMALL HARD SOUND'),
  n('Then the rope steadies, and the clapper hangs straight down in the middle and touches nothing. The bell is still there. You can see it on the sounder.'),
  s('HARD ~'),
  { reply: { id: 'bell', note: 'The bell is on its rope, down where you put it. The line is flat.', ask: ['HARD ~'],
    accept: m => !m.open && (says(m, { who: ['bell', null], p: 'SILENT' }) || says(m, { who: ['bell', null], p: 'SOUND', neg: true })) && 'yes',
    near: [
      { if: m => says(m, { who: ['bell', null], p: 'SOUND' }), do: [n('The mark comes in close to the bell, and you turn up the hydrophone, and both of you listen to it. The rope drips.'), s('SOUND ~'), s('NO')] },
      { if: (m, c) => c.w.winch === 'bell' && says(m, { who: ['bell', null], p: 'GO' }), always: true, do: [n('It puts its nose to the bell and pushes, so that the rope leans. Then it lets the rope hang again.'), s('NO'), s('HARD BELOW')] },
      { if: m => says(m, { who: ['bell', null], p: 'GO' }), do: [s('YES'), n('The bell is up on its hook, dripping. But it is the other thing it was asking you, the thing it asked while the bell was still down there.')] },
      { if: m => says(m, { who: ['bell', null], p: ['BELOW', 'SMALL', 'HARD', 'DARK'] }), do: [s('YES'), n('That was so. It goes on attending to the bell.')] },
    ],
    evidence: [
      [n('It gives the rope a push. The clapper finds the side again.'), s('HARD SOUND'), n('And hangs. The mark of the bell has not moved.')],
      [n('It goes once round the bell, close to.'), s('HARD BELOW'), n('It stops, and listens to it, with some attention.')],
      [n('It draws you a pair, waits, and draws another pair. It did this on the night of the thin paper.'), s('COME GO'), s('LIGHT DARK'), s('SOUND ~')],
      [s('ME SOUND'), s('YOU SOUND'), n('It turns to the bell, and holds the line for it, exactly as it did for you.')],
    ] } },
  s('YES'),
  s('HARD SILENT'),
  n('A third mark, small and quick, has come to see about the bell.', { echo: { seal: { kind: 'shoal', depth: .3, x: .62, size: .1 } }, world: { seal: true }, past: ['seal'] }),
  s('STRANGER COME'),
  n('A seal puts its head up by the landing and shouts at you. It has a voice like a saw in a wet plank. You cannot hear the generator over it, and it does not stop.', { echo: { seal: { kind: 'shoal', depth: .02, x: .6, size: .1 } } }),
  s('SMALL SOFT STRANGER'),
  s('HARD SILENT'),
  s('SOFT ~'),
  { reply: { id: 'seal', hints: ['Two things out there, I gather. One of them is on your winch, and one of them I can hear from here.',
    'It has just told you about the bell. Now it is asking about the other one. Is it the same?',
    'I would hold the microphone up to the seal, if I were you. I would not need to. Good God.'], note: 'The bell hangs where it was. The seal has a good deal to say. The line is flat.', ask: ['HARD SILENT', 'SOFT ~'],
    accept: m => !m.open && (says(m, { who: ['seal', 'soft', 'ship', null], p: 'SOUND' }) || says(m, { who: ['seal', 'soft', 'ship', null], p: 'SILENT', neg: true })) && 'yes',
    near: [
      { if: m => says(m, { who: ['seal', 'soft', 'ship', null], p: 'SILENT' }), do: [n('It waits, politely, for the seal to draw breath. The seal draws breath and goes on.'), s('NO')] },
      { if: m => says(m, { who: ['seal', 'soft', 'ship', null], p: 'HARD' }), do: [s('NO'), n('It goes and leans on the bell, which says nothing and does not give.'), s('HARD')] },
      { if: m => says(m, { who: ['seal', 'soft', 'ship', null], p: ['STRANGER', 'SMALL', 'SOFT', 'ABOVE', 'COME'] }), do: [s('YES'), n('Nobody could dispute it. The seal is still going.')] },
    ],
    evidence: [
      [n('The pencils have begun to walk along the desk.'), s('SOFT STRANGER ABOVE')],
      [n('It nudges the bell, which rings, once.'), s('HARD SOUND'), n('And is done. Nobody has nudged the seal.'), s('HARD SILENT')],
      [s('ME SOUND'), s('YOU SOUND'), n('It turns to the seal, and holds the line for it.')],
    ] } },
  s('YES'),
  s('SOFT SOUND SOUND'),
  n('Then a long grey back comes up beside it, and goes on coming up. You could put the seal on it and lose it there. The seal stops in the middle of a word.', { scene: { surfaced: 1 }, echo: at(.04, .52) }),
  s('ME BIG'),
  n('It has its head out for the next one, and sings it at the top of its voice. Every cup on the shelf is talking, as they did for the ore carrier.'),
  s('ME SOFT'),
  s('SOFT STRANGER GO', null, { scene: { surfaced: 0 }, echo: { seal: null, singer: { depth: .3, x: .5 } }, world: { seal: false } }),
  { do: 'raise' },
  a('Ticked. They are giving the bell to a museum. Nobody has told the museum.'),
], hints: [
  'It has said what the bell is. Now it is asking what the bell is doing.',
  'I heard it ring from here. Do you hear it now? It has not gone anywhere, I take it.',
  'If you have not got the piece you want, you may have to make it out of one you have. You did that last night, with a lamp.'] },

{ id: 'n3_low', night: 3, title: 'Empty', steps: [
  clock('00:50'),
  n('Nothing out there now but the moon. No bell, no seal, and nothing in the floor but your own generator. The pen drops to the bottom edge of the paper, and stays down there, and draws, small and dark.'),
  s('_HARD STRANGER ~'),
  { reply: { note: 'The window is empty. The pen is down at the bottom edge, and has left the line flat.', ask: ['_HARD STRANGER ~'],
    accept: m => wasShip(m) && 'yes',
    near: [
      { if: shipGone, do: [s('YES'), s('HARD STRANGER GO'), n('It draws that in the ordinary place, and agrees with it. Then the pen goes back down to where it was.')] },
      { if: m => m.tense === 'before' && shipIs(m, ['BIG', 'HARD', 'STRANGER']), do: [s('YES'), s('_BIG HARD STRANGER'), n('You both know what she was. It does not take the pen up from the bottom edge.')] },
      { if: m => m.tense === 'now' && m.clauses.some(shipThing), do: [n('It goes up and looks. You see the back turn over once in the moonlight, and nothing else out there at all.', { scene: { surfaced: 1 }, echo: at(.05) }), s('NO', at(.05)), s('STRANGER GO', null, { scene: { surfaced: 0 }, echo: at(.4) })] },
      { if: m => m.tense === 'notyet', do: [n('It turns to face the empty west, and waits, for some time.'), s('^HARD STRANGER COME ~'), n('Nothing comes. It drops the pen to the bottom edge again.'), s('_HARD STRANGER COME')] },
    ],
    evidence: [
      [s('_HARD STRANGER ABOVE'), n('The window is empty. At half past ten it was not.')],
      [s('_LIGHT BELOW'), n('Your lamp has been on its hook since yesterday.')],
      [n('You pull tonight\'s strip back across the desk as far as ten to ten, and then forward again, slowly, as far as now.'), s('_HARD STRANGER COME'), s('_HARD STRANGER GO')],
    ] } },
  s('YES'),
  s('_BIG HARD STRANGER GO'),
  n('It has not finished down there.'),
  s('_SMALL SOFT STRANGER COME'),
  s('_SMALL SOFT STRANGER GO'),
  a('I have asked how a hydrophone station saw a ship before the coastguard did. I have been told to stop asking things after ten.'),
], hints: [
  'Get the whole evening\'s strip out on the desk, and put your watch next to it.',
  'Same shapes, three heights on the paper. What was in your window each time?',
  'There is a slide on the side of the keyer that moves everything you send up or down the paper. It is not for volume.'] },

{ id: 'n3_warn', night: 3, title: 'The mooring', steps: [
  clock('02:40'),
  a('One real thing. There is a boat coming out to you for the old batteries. Small, wooden seats, iron everything else. Four o\'clock.'),
  a('Skipper rang. He has you on his own sounder from last week and he says something the size of a bus was lying across the mooring. He has a propeller, and it has a back.'),
  n('It is lying across the mooring now.', { echo: at(.08, .5) }),
  a('Can you let it know?'),
  n('Outside there is nothing on the water yet.'),
  { reply: { note: 'A small boat, at four o\'clock. It is twenty to three, and the mark is lying across the mooring.', ask: ['YOU ~'], keep: 'boat',
    accept: m => arrives(m) && (sizes(m, 'SMALL') && !sizes(m, 'BIG') && m.particle !== 'NO' ? 'told' : 'yes'),
    near: [
      { if: m => m.tense === 'now' && m.clauses.some(shipThing), do: [n('It lifts its head out and looks all the way round the horizon. It takes this seriously.', { scene: { surfaced: 1 }, echo: at(.04) }), s('NO', null, { scene: { surfaced: 0 } }), s('STRANGER GO', at(.08))] },
      { if: m => m.tense === 'before' && m.clauses.some(shipThing), do: [s('YES'), s('_HARD STRANGER ABOVE'), n('It agrees with you completely, and does not move.')] },
      { if: m => says(m, { who: IT, p: ['GO', 'BELOW'] }), do: [s('ME GO', at(.5, .5)), n('Down it goes. You are reaching for the teletype to be congratulated when it comes back up, like somebody who left their hat.'), s('ME COME', at(.08, .5))] },
      { if: m => m.tense === 'notyet' && says(m, { who: ['deep', 'station', null], p: 'COME' }), do: [s('^COME ~'), n('It looks at the station, and then to the west, and then at the station.')] },
    ],
    evidence: [
      [n('It seems to be showing you something. The pen goes to the top edge.'), s('^ME BELOW'), n('A moment. Then it dives, and the pen drops to the middle.', { echo: at(.6) }), s('ME BELOW'), n('Then it is back across the mooring, and the pen is at the bottom edge.', { echo: at(.08) }), s('_ME BELOW')],
      [n('A cloud is about to go over the moon.'), s('^LIGHT GO'), n('It goes over the moon.', { scene: { moon: .1 } }), s('LIGHT GO'), n('And off again.', { scene: { moon: .55 } })],
      [n('You find the first yard of tonight\'s strip, from before there was any ship to see. The pen is riding along the top. You put it next to the keyer.')],
    ] } },
  n('A pause. You can see it look at an empty sea, and then take your word for it.'),
  { if: tag('told'), ...s('^SMALL HARD STRANGER COME', at(.12)) },
  { if: tag('yes'), ...s('^STRANGER COME', at(.12)) },
  s('YES'),
  { if: tag('yes'), ...n('It goes in behind the legs of the station, where it went for the ore carrier, and puts the pen back to the top edge.', { echo: at(.3, .44) }) },
  { if: tag('yes'), ...s('^BIG HARD STRANGER COME ~') },
  { if: tag('yes'), reply: { id: 'boat', hints: ['It got behind the legs for the ore carrier as well. Ask yourself what it thinks is coming.',
    'Four seats, I said. I have been in it. My knees were in the skipper\'s lunch.',
    'It has put a word in front that you have seen in front of one ship tonight. Does it belong in front of this one?'], note: 'It has got in behind the legs again, as it did for the ore carrier. The line is flat.', ask: ['^BIG HARD STRANGER COME ~'],
    accept: m => {
      if (m.open) return false;
      const no = sizes(m, 'NO');
      if (sizes(m, 'SMALL')) return no && m.particle !== 'NO' ? 'big' : 'small';
      if (sizes(m, 'BIG')) return no ? 'small' : 'big';
      return no ? 'small' : m.particle === 'YES' && 'big';
    },
    evidence: [
      [s('_BIG HARD STRANGER ABOVE'), n('She was twenty minutes going past the window, and you had felt her in the floor.')],
      [s('SMALL HARD'), n('The bell is back on its hook by the window. It is about the size of a bucket.')],
      [n('Four wooden seats, Anders said, and iron everything else. You try to picture it beside the other one.'), s('BIG ~')],
    ] } },
  { if: tag('small'), ...s('YES') },
  { if: tag('small'), ...s('SMALL STRANGER') },
  { if: tag('small'), ...n('It comes out from behind the legs, and has a look at all that empty water, and listens to it. It clears the mooring, but not by very much.') },
  { if: c => c.tag !== 'big', ...s('ME GO', at(.4, .36)) },
  { if: tag('told'), ...n('It clears the mooring without being asked twice.') },
  { if: tag('big'), ...s('ME GO', at(.86, .3)) },
  { if: tag('big'), ...n('It goes right down to the bottom, a long way off, and stays there. Whatever it is expecting, it is not expecting four seats and a lamp.') },
  clock('04:02'),
  n('At two minutes past four a small boat with one lamp comes round the rock, talking to itself, and ties up so close under the window that you cannot hear the kettle.', { scene: { ship: { kind: 'boat', x: .4 } }, echo: { ship: { kind: 'ship', depth: .02, x: .5, size: .2 } }, past: ['boat'] }),
  { if: tag('big'), ...s('BIG ~', at(.5, .4)) },
  { if: tag('big'), ...s('NO') },
  s('SMALL HARD STRANGER ABOVE'),
  n('Forty minutes, eleven batteries. The large mark stays down and to one side the whole time.'),
  n('By ten to five it is one light, a long way out, and you cannot hear it at all.', { scene: { ship: { kind: 'boat', x: .95 } }, echo: { ship: null } }),
  s('SMALL HARD STRANGER GO', at(.2, .5)),
  { scene: { ship: null } },
  s('_YOU SOUND'),
  s('_STRANGER COME'),
  s('YES YES'),
  a('Skipper says clear water all the way in. He says thank you, which I have never seen written down before.'),
], hints: [
  'If you tell it there is a boat, it will look for the boat. There is no boat.',
  'It told you about the ore carrier. How far ahead, would you say? And whereabouts on the paper?',
  'You have everything it sang at ten to ten, with nothing in your window, and you have the bell, and that carrier. I would look at what goes in front of which.'] },

{ id: 'n3_talk', night: 3, title: 'Small hours', steps: [
  clock('04:56'),
  { vocab: ['SMALL', 'BIG', 'SOFT', 'SILENT'] },
  { free: { note: 'The keys are yours: any height on the paper. When you have had enough, let it go.', end: 'Let it go for the night', every: 2, moments: [
    [n('The moon is low now and very large.', { scene: { moon: .6, moonLow: 1 } }), s('BIG LIGHT ABOVE')],
    [a('The kettle here does not stick. I mention it only because I have nothing else to be proud of tonight.')],
  ] } },
  s('ME GO', at(.7, .6)),
  s('^ME COME'),
  n('That last one is drawn along the top edge. By the time you have seen it, there is nothing on the sounder but the small mark.', { echo: { singer: null }, world: { present: false }, do: 'raise' }),
  a('Three. You are nearly half way through being the last person there.'),
], hints: [
  'Ask it about the ship. Then ask it about the ship from the other edge of the paper.',
  'Tell it you will put the lamp down, and then put the lamp down. I do that with my children. It works on everybody.',
  'When you are done, let it go for the night.'] },

// ============================== NIGHT FOUR
{ id: 'n4_hunger', night: 4, title: 'Herring', steps: [
  clock('22:00'),
  { scene: { weather: 'snow', moon: .1, ice: .35, ship: null, aurora: 0, moonLow: 0 }, world: { present: true, hungry: true }, past: ['hunger'], echo: { singer: { kind: 'singer', depth: .3, x: .5, size: .55 } } },
  { items: ['lamp', 'herring', 'bell'] },
  n('It comes in slowly tonight, and lower than usual, and does not go round the legs.'),
  s('ME HUNGER'),
  s('HUNGER HUNGER'),
  a('Item three. The inventory says four crates of herring, frozen, monthly, for nineteen years. Purpose: blank. Do you know anything about that?'),
  n('The three things that go on the winch hang in a row by the window: the lamp, the bell, and an iron crate that smells.'),
  s('ME HUNGER'),
  { act: { note: 'It is right under the winch.', want: 'winch', ask: ['ME HUNGER'], accept: x => x.type === 'winch' && x.item === 'herring',
    wrongFor: { lamp: [s('LIGHT'), s('NO'), n('It goes round the lamp once, for politeness.')], bell: [s('HARD'), s('NO'), n('It nudges the bell, which rings. It does not seem to have been what was wanted.')] } } },
  n('The crate goes down smoking with cold. The large mark is under it before it stops.', { past: ['food'], echo: at(.32, .5) }),
  s('FOOD COME'),
  n('The rope jumps. The rope goes on jumping for a while.'),
  s('FOOD SILENT', null, { world: { hungry: false } }),
  s('FOOD FOOD'),
  s('ME FOOD'),
  s('_ME HUNGER'),
  { do: 'raise' },
  a('I will put "purpose: herring".'),
], hints: [
  'You have three things to put on that hook. It has seen two of them.',
  'She ordered those crates herself for nineteen years, and she did not like herring.',
  'The crate. Put the crate down.'] },

{ id: 'n4_bring', night: 4, title: 'Room service', steps: [
  clock('23:20'),
  n('Then it leaves, quite fast, to the west, and the sounder is empty for an hour.', { echo: { singer: null }, world: { present: false }, soon: ['food'] }),
  { page: 'herring' },
  clock('00:20'),
  n('When it comes back it is pushing something. On the sounder it looks like smoke.', { echo: { singer: { kind: 'singer', depth: .4, x: .8, size: .55 }, shoal: { kind: 'shoal', depth: .3, x: .66, size: .4 } }, world: { present: true, shoal: true } }),
  s('FOOD SOUND'),
  n('The hydrophone picks them up as well, a crackle, like rain on a tent, louder than the generator. Thousands of them, all in a very bad mood.'),
  s('SMALL SOFT SOUND SOUND'),
  s('^FOOD COME'),
  s('YOU HUNGER ~'),
  { reply: { note: 'It is holding the smoke in place, some way off. It has left the line flat.', ask: ['YOU HUNGER ~'],
    accept: m => {
      if (m.open) return false;
      if (m.bare) return m.particle === 'YES' ? 'hungry' : 'full';
      if (says(m, { who: SELF, p: 'HUNGER' }) || says(m, { who: SELF, p: 'FOOD', neg: true })) return 'hungry';
      if (says(m, { who: SELF, p: 'HUNGER', neg: true }) || says(m, { who: SELF, p: 'FOOD' })) return 'full';
      if (says(m, { who: 'food', p: ['COME', 'ABOVE'] }) || says(m, { who: SELF, p: 'COME', obj: 'food' })) return 'hungry';
      if (says(m, { who: 'food', p: ['GO', 'BELOW'] }) || says(m, { who: 'food', p: 'COME', neg: true })) return 'full';
      return m.particle === 'YES' ? 'hungry' : false;
    },
    evidence: [
      [n('It lets a few of them go, on purpose, toward the landing, and watches the station.'), s('FOOD COME')],
      [s('_ME HUNGER'), s('_YOU FOOD COME'), s('ME FOOD'), n('The crate is still dripping on its hook.')],
      [n('It takes one mouthful off the edge of the smoke, very deliberately.'), s('ME FOOD')],
    ] } },
  { if: tag('hungry'), ...s('FOOD COME', { singer: { depth: .2, x: .56 }, shoal: { kind: 'shoal', depth: .06, x: .5, size: .5 } }) },
  { if: tag('hungry'), ...n('It drives the whole cloud up under the station. For half a minute the sea by the landing is solid silver and roaring. Then the landing is, too.') },
  { if: tag('full'), ...s('YES', { singer: { depth: .3, x: .6 }, shoal: { kind: 'shoal', depth: .2, x: .8, size: .3 } }) },
  { if: tag('full'), ...n('It thinks about this and lets most of them go. Then it brings some anyway. You find them on the landing in a neat heap, about a dozen, as you would leave something out for a person who says they are fine.') },
  s('YOU FOOD'),
  { scene: { }, echo: { shoal: null }, world: { shoal: false }, soonNot: ['food'] },
  a('Butter, not oil. Two minutes a side. I am having crackers, since you ask.'),
], hints: [
  'You put something down for it. Now it is back with something. I do not have a form for this.',
  'It drew one of these about itself, before the crate, and it does not draw it about itself now. Now it is asking somebody else.',
  'There is no wrong answer to this one except keeping it waiting. Are you, or are you not?'] },

{ id: 'n4_name', night: 4, title: 'Passing through', steps: [
  clock('01:30'),
  n('Two more marks come on to the sounder, far out, travelling. Each of them is as large as yours.', { echo: { kin1: { kind: 'singer', depth: .5, x: .06, size: .55 }, kin2: { kind: 'singer', depth: .58, x: .14, size: .5 } }, world: { kinNear: true }, past: ['kin'] }),
  s('KIN'),
  s('BIG KIN COME', at(.4, .42)),
  n('It goes out to them. The three marks turn round each other for a time, and the pen cannot keep up.', { echo: at(.5, .16) }),
  s('KIN KIN'),
  s('KIN SOUND'),
  n('Then the two go on south, and the one does not.', { echo: { kin1: null, kin2: null, singer: { depth: .25, x: .5 } }, world: { kinNear: false } }),
  s('KIN GO'),
  n('There is nothing of them on the sounder now, not even at the edge. You can hear them, all the same, for another half an hour.'),
  s('KIN SOUND'),
  n('It comes back in under the floor, and settles, and sings this at the legs of the station.'),
  s('SMALL KIN'),
  s('SMALL KIN SOUND'),
  n('Then it draws two short ones, about something else, and stops.'),
  s('ME BIG'),
  s('ME SOFT'),
  s('YOU ~'),
  { reply: { note: 'It is back in its place under the floor. The line is flat.', ask: ['ME BIG', 'ME SOFT', 'YOU ~'],
    // any of the things it is, will do, and it says the rest itself. It believes that you are iron, and says so.
    accept: m => {
      if (m.open) return false;
      const k = calls(m, 'station'), soft = k.includes('SOFT') || says(m, { who: SELF, p: 'HARD', neg: true });
      if (k.includes('BIG') || k.includes('STRANGER')) return false;
      if (k.includes('SMALL') || says(m, { who: SELF, p: 'BIG', neg: true })) return soft ? 'half' : 'yes';
      return soft ? false : k.includes('HARD') ? 'hard' : k.includes('KIN') && 'kin';
    },
    near: [
      { if: m => says(m, { who: SELF, p: 'BIG' }) || calls(m, 'station').includes('BIG'), do: [n('The large mark swims the length of the station. It takes no time at all. It swims its own length, which takes rather longer.'), s('YOU BIG ~'), s('NO')] },
      { if: m => calls(m, 'station').includes('STRANGER'), do: [n('It does not answer straight away.'), s('YOU KIN')] },
      { if: m => calls(m, 'station').includes('SOFT') || says(m, { who: SELF, p: 'HARD', neg: true }), ask: ['ME BIG', 'YOU ~'], do: [n('It bumps a leg of the station, gently, and the whole room rings.'), s('NO'), s('YOU HARD'), n('So that is that one settled. It goes back to the other.')] },
    ],
    evidence: [
      [s('_SMALL HARD STRANGER ABOVE'), s('_BIG HARD STRANGER ABOVE'), n('One of those took forty minutes over eleven batteries. The other took twenty to go past the window.')],
      [s('SMALL KIN SOUND'), n('It draws that at the legs of the station. It has not drawn it at anything else.')],
      [n('It rises until the two marks on the sounder lie side by side, its own and the thin one of the station\'s legs. You could fit the one inside the other several times.', { echo: at(.1) }), s('ME BIG'), s('SMALL KIN')],
    ] } },
  { if: tag('yes'), ...s('YES', at(.14)) },
  { if: tag('hard'), ...s('YES', at(.14)) },
  { if: tag('hard'), ...s('YOU HARD') },
  { if: tag('hard'), ...n('It bumps a leg of the station, gently, and the whole room rings. That seems to have been all it wanted from you. It does the rest itself.') },
  { if: tag('half'), ...s('YOU SMALL', at(.14)) },
  { if: tag('half'), ...s('SOFT ~') },
  { if: tag('half'), ...n('It bumps a leg of the station, gently, and the whole room rings.') },
  { if: tag('half'), ...s('YOU HARD') },
  { if: tag('kin'), ...s('YES', at(.14)) },
  { if: tag('kin'), ...n('It seems to think that you have only told it half of it, and puts the other half in front.') },
  s('YOU SMALL KIN'),
  n('It goes out until there is only the front half of it on the sounder, as far off as it has been all night, and draws two more from there.', { echo: at(.3, .96) }),
  s('ME BIG'),
  s('YOU SMALL'),
  s('ME COME', at(.25, .5)),
], hints: [
  'It drew two of those about itself. I would do them one at a time. She once told me she was five foot one.',
  'Get out last night\'s strip. An ore carrier went by, and then a boat with one lamp. It did not draw those the same.',
  'It has been singing the same two pieces at your floor for ten minutes. You have met the first of them before, next to other things.'] },

{ id: 'n4_friend', night: 4, title: 'Manners, I expect', steps: [
  clock('02:30'),
  { page: 'friend' },
  n('There is a tape with that page, in a tobacco tin. The label says friend, year five. You put it on. First there are the keys, and somebody taking care over them.'),
  { song: 'YOU SMALL KIN', from: 'tape' },
  n('Then eleven seconds of nothing. Then, a long way off:', { hush: 11 }),
  { song: 'NO', from: 'tape' },
  n('Then a chair, and a kettle being hit. She must have been filling it.'),
  s('YOU SMALL KIN', at(.2, .5)),
  s('ME ~'),
  { reply: { note: 'The tape has run out. The strip has not, and the line is flat.', ask: ['YOU SMALL KIN', 'ME ~'],
    accept: m => { if (m.open) return false; const k = calls(m, 'deep'); return !k.includes('SMALL') && !k.includes('STRANGER') && k.includes('BIG') && 'yes'; },
    near: [
      { if: m => calls(m, 'deep').includes('SMALL') || (calls(m, 'station').includes('SMALL') && calls(m, 'station').includes('KIN')), do: [n('It goes quiet. The paper runs on, blank, for as long as it takes to feel you have trodden on something.'), s('NO'), s('ME SMALL ~'), s('_ME SMALL')] },
      { if: m => calls(m, 'deep').includes('STRANGER'), do: [s('NO'), s('ME KIN')] },
      { if: m => calls(m, 'deep').includes('KIN'), do: [s('YES'), s('ME KIN'), n('It does not go quiet. It does not go on, either. There were two pieces to what it called you.')] },
    ],
    evidence: [
      [s('BIG KIN GO'), n('The two marks that went by to the south were each the size of this one.')],
      [n('You read Tove\'s page again. Two pieces, always together. You look at the two pieces separately. You have seen one of them drawn at a boat, and a bell, and a seal. She would have had the same strips.'), s('SMALL HARD'), s('SMALL KIN')],
      [n('It swims the whole length of itself past the hydrophone, slowly. It takes most of a minute.')],
    ] } },
  n('It does not go quiet.'),
  s('YES'),
  s('ME BIG KIN'),
  n('It turns to the south for the next one, where the other two went.'),
  s('BIG KIN GO'),
  n('Then it comes up until its mark runs into the mark of the station\'s legs, and stays there.', { echo: at(.08, .5) }),
  s('YOU SMALL KIN'),
  n('In the margin of Tove\'s page, next to friend, there is a question mark in a much newer pen.'),
], hints: [
  'I have heard that tape. I always thought she had been rude to it by accident.',
  'She read two pieces as one word. You have met both of them with other company. What was the first one drawn next to?',
  'Whatever it calls you, it is not what you call it. My mother would not have liked it either.'] },

{ id: 'n4_talk', night: 4, title: 'Small hours', steps: [
  clock('03:30'),
  { free: { note: 'The keys are yours, and the winch. When you have had enough, let it go.', end: 'Let it go for the night', every: 2, moments: [
    [n('A gull walks up and down the landing, unable to believe it.')],
    [a('There is a form for unexplained fish. I found it. It has her handwriting on it. It just says "yes".')],
  ] } },
  { if: unknown, ...s('SMALL KIN SOUND') },
  { if: known, ...s('YOU SOUND') },
  s('ME GO', at(.7, .6)),
  n('It goes, but tonight it stops half way and hangs there a while, as if it had thought of something. Then it goes.', { echo: { singer: null }, world: { present: false, shoal: false }, do: 'raise' }),
  a('Four. Eat your fish.'),
], hints: [
  'You know what it calls you and what it calls them. There is a good deal one can say with those.',
  'If you tell it you have an empty stomach, I would stand clear of the landing.',
  'When you are done, let it go for the night.'] },

// ============================== NIGHT FIVE
{ id: 'n5_warm', night: 5, title: 'The outfall', steps: [
  clock('20:30'),
  { scene: { weather: 'cloud', moon: .15, ice: .6, strain: .35, aurora: 0, moonLow: 0 }, echo: { singer: { kind: 'singer', depth: .16, x: .56, size: .55 } }, world: { present: true, hungry: false }, soon: ['storm'] },
  n('Ice on the ladder tonight, and a skin of it on the water round the legs. There is one clear patch, by the pipe where the generator\'s cooling water comes out. Something large is lying in it, not doing anything.'),
  s('ME WARM'),
  s('WARM WARM'),
  n('It puts its back up through the ice at the edge, and takes it down again rather quickly.', { scene: { surfaced: 1 }, echo: at(.04) }),
  s('HARD COLD ABOVE', at(.16), { scene: { surfaced: 0 } }),
  s('COLD COLD'),
  s('ME WARM'),
  n('Two pieces of ice come down past the legs. One is the size of a dinner plate, and one is the size of the landing. Neither of them makes a sound.'),
  s('SMALL HARD'),
  s('BIG HARD'),
  n('It puts its chin on the big one, which does not give, and then lies back in the open water, which does.'),
  s('SOFT WARM'),
  n('Then the ice by the ladder splits, with a noise like a gun. The large mark is in against the legs of the station before you have put your cup down.', { echo: at(.3, .44) }),
  s('ME COLD'),
  n('It is still in the warm water when it draws that. It was only the ice. After a minute it comes to the same conclusion, and lies back.', { echo: at(.16, .56) }),
  s('ME WARM'),
  a('Last item. Winch brake. Put something down on it, anything, and see if the brake holds.'),
  { act: { note: 'Anders wants the winch brake tested. Put anything down.', want: 'winch', accept: x => x.type === 'winch' && !!x.item } },
  n('It goes down six metres and stops. The brake has not been touched. The rope is as tight as a wire.', { echo: at(.3, .5) }),
  s('ME HOLD'),
  n('You try the handle. It will not go round either way.'),
  s('HOLD HOLD'),
  n('Then the rope goes slack, all at once, and whatever is on it swings.'),
  s('ME LETGO'),
  a('Does it hold?'),
  s('ME HOLD'),
  n('Tight again. You write to Anders that something does.'),
  s('ME LETGO'),
  { do: 'raise' },
], hints: [
  'Lamp, bell or fish. The brake does not mind.',
  'Put any one of them down on the winch.',
  'Anything at all. Then leave the handle alone and watch the rope.'] },

{ id: 'n5_storm', night: 5, title: 'Weather', steps: [
  clock('21:40'),
  s('^BIG COLD COME'),
  s('^BIG COLD ABOVE'),
  a('Forecast for you is moderate, easing. Lovely night.'),
  n('The barometer by the door has a needle you can watch move.'),
  s('^BIG COLD COME COME'),
  clock('23:10'),
  a('Forecast has changed.'),
  n('It comes in from the north-west with no introduction. The window goes white, then black, then white.', { scene: { weather: 'storm', moon: 0, strain: .75, hum: .55 }, past: ['storm'], soonNot: ['storm'] }),
  s('BIG COLD ABOVE', at(.3, .5)),
  n('The power and the hydrophone share one cable, down the leg and out along the bottom. There is a dial for the load on it. It says nine tonnes. There is a red line at ten.'),
  a('I can see your load from here and I do not like it. If that goes, you have no light, no heat and no me.'),
  n('The floor drops an inch and comes back up. Then something else has hold of the cable.', { scene: { strain: .65 }, echo: at(.42, .5), world: { holding: true } }),
  s('ME HOLD'),
  s('ME HOLD YOU'),
  a('There is something on your cable. If that is your animal, get it off. I mean it. It weighs what a house weighs.'),
  { reply: { note: 'Anders wants it off the cable. The load dial says seven.', ask: ['ME HOLD YOU'],
    accept: m => {
      if (m.open) return false;
      if (says(m, { who: ['deep', 'station', null], p: 'LETGO' }) || says(m, { who: ['deep', 'station', null], p: 'HOLD', neg: true }) || says(m, { who: IT, p: ['GO'] })) return 'off';
      if (says(m, { who: ['deep', 'station', null], p: 'HOLD' })) return 'hold';
      if (m.bare) return m.particle === 'NO' ? 'off' : 'hold';
      return false;
    },
    evidence: [
      [n('Seven tonnes. It was nine before.'), s('BIG COLD ABOVE'), s('ME HOLD')],
      [n('A sea goes clean over the roof. The dial goes to eight, and is brought back to seven, hand over hand, by something with no hands.')],
      [a('Is it off?'), n('The rope on the winch is tight as well. It appears to have taken hold of everything you own.'), s('HOLD HOLD')],
    ] } },
  { if: tag('hold'), ...n('You do not send Anders a copy.') },
  { if: tag('hold'), ...s('YES') },
  { if: tag('hold'), ...a('It is not getting off, is it.') },
  { if: tag('off'), ...s('NO') },
  { if: tag('off'), ...s('NO NO') },
  { if: tag('off'), ...s('ME HOLD SMALL KIN') },
  { if: tag('off'), ...n('Then a sea gets under it and tears it off anyway. You feel the station take the weight. Seven. Nine. Ten.', { scene: { strain: 1 }, echo: at(.55, .7), world: { holding: false } }) },
  { if: tag('off'), ...n('The red line. The lights go brown.', { scene: { hum: .3 } }) },
  { if: tag('off'), ...s('ME COME ME HOLD', at(.42, .5), { world: { holding: true } }) },
  { if: tag('off'), ...n('Eight. Seven. The lights come back.', { scene: { hum: .55, strain: .65 } }) },
], hints: [
  'I have a dial and you have a dial. Mine only tells me the load. Yours has a clock next to it. When did it start going down?',
  'Tell it what I said, or do not. But look at the dial before, and look at it after.',
  'You saw the rope tonight, tight and then slack, and what it drew each time. One of those is what I am asking you for. I am less sure than I was.'] },

{ id: 'n5_hold', night: 5, title: 'An hour and a half', steps: [
  clock('00:40'),
  n('It goes up to breathe every quarter of an hour. You have four nights of sounder paper that say so. Tonight there is one straight line, along the cable, and it has not been up since ten past eleven.'),
  a('Just under seven here, and steady. I take back what I wired. Do not let it move.'),
  s('ME HOLD'),
  n('The mark stirs, and is still again.'),
  s('ME ABOVE ~'),
  { reply: { note: 'It has not breathed for an hour and a half. The dial says seven, and there is a red line at ten. The line is flat.', ask: ['ME HOLD', 'ME ABOVE ~'],
    accept: m => {
      if (m.open) return false;
      if (m.bare) return m.particle === 'YES' ? 'up' : 'stay';
      if (says(m, { who: 'station', p: 'HOLD' })) return 'mine';
      const up = ['ABOVE', 'GO', 'COME', 'LETGO'], stay = ['HOLD', 'BELOW'];
      if (says(m, { who: IT, p: up })) return m.particle === 'NO' ? 'stay' : 'up';
      if (says(m, { who: IT, p: stay, neg: true })) return 'up';
      return (says(m, { who: IT, p: stay }) || says(m, { who: IT, p: up, neg: true })) && 'stay';
    },
    near: [
      { if: m => says(m, { who: ['above', 'storm', 'cold', null], p: ['COLD', 'DARK', 'ABOVE', 'SOUND', 'BIG'] }) || m.clauses.some(c => c.subj.some(x => x.ref === 'storm')), do: [s('YES'), n('It can hear what it is like up there. That was not what it asked.')] },
      { if: m => says(m, { who: 'station', p: ['COLD', 'SOUND', 'ABOVE', 'WARM', 'SMALL'] }), do: [s('YOU SOUND'), n('The dial shakes, and is steadied.')] },
    ],
    evidence: [
      [n('You unroll the sounder paper to find the last place where the line touches the top. You have to unroll a good deal of it.'), s('ME BELOW')],
      [a('How long can they stay down? I have asked round the office. Nobody has ever needed to know.')],
      [n('It slips, half a metre, and takes a fresh grip. The dial hiccups.'), s('ME HOLD')],
    ] } },
  { if: tag('mine'), ...s('YOU HOLD') },
  { if: c => c.tag !== 'stay', ...s('ME LETGO', at(.3, .5), { world: { holding: false } }) },
  { if: c => c.tag !== 'stay', ...n('Eight. Nine. The floor leans. You find that you have hold of the desk with both hands, and are not breathing either.', { scene: { strain: .95 } }) },
  { if: c => c.tag !== 'stay', ...s('ME ABOVE', at(.04, .5)) },
  { if: c => c.tag !== 'stay', ...n('You hear it through the wall, over the whole of that wind. One breath out, one breath in.') },
  { if: tag('stay'), ...s('YES') },
  { if: tag('stay'), ...s('ME HOLD') },
  { if: tag('stay'), ...n('It stays because you said so. It stays for twenty minutes more, and the line on the sounder begins to shake.') },
  { if: tag('stay'), ...n('Then it goes up without asking anybody. You hear it come out of the water, through the wall, like a door coming off. The dial stands at nine and a half for as long as it takes to breathe.', { scene: { strain: .95 }, echo: at(.04, .5), world: { holding: false } }) },
  s('ME COME ME HOLD', at(.42, .5), { world: { holding: true } }),
  n('Nine. Eight. Seven.', { scene: { strain: .65 } }),
  a('I had nine and a half for a minute there. I have aged.'),
], hints: [
  'I have never thought about it. What does it do the rest of the time, on your sounder? How often?',
  'It is asking your leave for something. I would look at where it is, and how long it has been there.',
  'I said not to let it move. I have been wrong about it once tonight already. It is your cable, and your animal.'] },

{ id: 'n5_long', night: 5, title: 'All night', steps: [
  clock('02:50'),
  n('It goes up when it needs to, after that, and each time you both know what it will cost. About three the wind comes down the chimney and puts the stove out.'),
  s('ME COLD'),
  s('YOU ~'),
  { reply: { note: 'The stove will not light again. The line is flat.', ask: ['ME COLD', 'YOU ~'],
    accept: m => {
      if (m.open) return false;
      if (says(m, { who: SELF, p: 'COLD' }) || says(m, { who: SELF, p: 'WARM', neg: true })) return 'cold';
      if (says(m, { who: SELF, p: 'HOLD' })) return 'hold';
      if (says(m, { who: SELF, p: 'WARM' }) || says(m, { who: SELF, p: 'COLD', neg: true })) return 'warm';
      if (says(m, { who: SELF, p: ['SOUND', 'KIN', 'SMALL', 'HUNGER', 'FOOD', 'LIGHT', 'ABOVE', 'DARK'] })) return 'here';
      return m.particle === 'YES' && 'here';
    },
    evidence: [
      [n('The generator coughs, and picks up.'), s('YOU SOUND')],
      [n('You put on the other jumper, over the first one. You can see your breath.'), s('YOU COLD ~')],
      [n('The desk is shaking the pen, so that everything it draws tonight looks old.'), s('ME COLD')],
    ] } },
  { if: tag('cold'), ...s('COLD') },
  { if: tag('cold'), ...s('ME COME', at(.12, .5)) },
  { if: tag('cold'), ...n('It brings the cable up with it, and lies along the underside of the floor. There is nothing it can do about a stove. After a while the boards are not quite so cold to stand on.') },
  { if: tag('hold'), ...s('YOU HOLD') },
  { if: tag('hold'), ...s('ME HOLD YOU HOLD') },
  { if: tag('warm'), ...s('YES') },
  { if: tag('warm'), ...s('YOU WARM') },
  { if: tag('warm'), ...n('It sounds easier. You put on the other jumper, quietly, as if it could hear wool.') },
  { if: tag('here'), ...s('YOU SOUND') },
  { if: tag('here'), ...s('ME SOUND YOU SOUND') },
  n('About every ten minutes until morning it draws one line, and waits until it has had one back. You have eleven yards of that.'),
], hints: [
  'It wants to know how you are. So do I, but it asked first.',
  'You need not be brave on my account. On its account is another matter, and that one is up to you.',
  'What was it like by the outfall, and what was it like up through the ice? Which is it in there?'] },

{ id: 'n5_dawn', night: 5, title: 'Easing', steps: [
  clock('07:40'),
  n('Then there is a grey line where the sea stops, and the noise has a bottom to it, and then it has gone somewhere else.', { scene: { weather: 'cloud', dawn: .45, strain: .3, hum: .6 }, soonNot: ['storm'] }),
  s('LIGHT COME'),
  s('_BIG COLD ABOVE'),
  s('_ME HOLD YOU'),
  n('The stove is still out. You can still see your breath.'),
  s('YOU WARM'),
  s('ME LETGO', at(.4, .55), { world: { holding: false, hungry: true } }),
  n('The dial goes to four and stays there. The mark comes away from the cable slowly, and not quite straight. There is a good deal of your paint on it, going by the leg, and a good deal of it on your leg.'),
  s('YOU HARD'),
  s('ME ~'),
  { reply: { id: 'side', hints: ['You have had it up against you all night. You must have some idea by now.', 'It has told you what the leg is. I take it the two of them are not the same.', 'You had this one from it with its head out of the water, the night of the bell. I heard it. I was not even listening.'], note: 'It is lying along the leg it was up against all night. The line is flat.', ask: ['YOU HARD', 'ME ~'],
    accept: m => {
      if (m.open) return false;
      if (says(m, { who: IT, p: 'SOFT' }) || says(m, { who: IT, p: 'HARD', neg: true })) return 'soft';
      return says(m, { who: IT, p: ['HUNGER', 'BIG', 'KIN', 'SOUND', 'LETGO', 'BELOW'] }) && 'other';
    },
    near: [
      { if: m => says(m, { who: IT, p: 'HARD' }), do: [n('It leans its side against the iron and rubs along it, the whole length, so that you can hear. It hardly makes a sound. The iron does.'), s('NO')] },
      { if: m => says(m, { who: IT, p: 'COLD' }), do: [s('_ME COLD'), n('Along the bottom edge. It seems to consider that dealt with.')] },
      { if: m => says(m, { who: IT, p: ['HOLD', 'WARM'] }), do: [s('YES'), n('It stays as it is, against the leg.')] },
    ],
    evidence: [
      [n('You have a strip from the night of the bell, when there was a seal by the landing, and then a good deal more than a seal. It drew one about itself with its head out of the water, and you had to pick up the pencils.'), s('ME BIG')],
      [n('It rolls a little. On the hydrophone there is a long low scrape: your rivets, and whatever it is that rivets do that to.'), s('YOU HARD HARD')],
      [s('SMALL STRANGER GO'), n('Two boots\' length of seal goes past, in a hurry. The large mark does not look up.')],
    ] } },
  { if: tag('soft'), ...s('YES') },
  { if: tag('soft'), ...s('ME SOFT YOU HARD') },
  { if: tag('other'), ...s('YES') },
  { if: tag('other'), ...s('ME SOFT') },
  n('Its side is against the iron as it sings that, and the iron carries it up through the floor. It is the loudest thing there has ever been in this room. A cup walks off the shelf.'),
  s('SOFT SOUND SOUND'),
  clock('08:10'),
  a('You are about to have traffic. Our friend the ore carrier. She lost her engine at four this morning, and somebody is bringing her in. They have to pass close under you. It is the only deep water.'),
  n('They come at a walk. In front, on the end of a rope, is the boat that came for your batteries, making a noise like somebody emptying a cutlery drawer. Behind it is the whole length of the other one, and out of all of that, not a sound.', { scene: { ship: { kind: 'freighter', x: .5, engine: false, tow: { kind: 'boat', x: .76 } } }, echo: { ship: { kind: 'ship', depth: .02, x: .45, size: .8 }, boat: { kind: 'ship', depth: .02, x: .76, size: .2 } } }),
  s('SMALL HARD STRANGER SOUND'),
  s('BIG HARD STRANGER SILENT'),
  s('SMALL HOLD BIG'),
  a('The skipper would like it known that he is the one at the front.'),
  n('The large mark has got in behind the legs. There is no wind left, and it is lying against the warm pipe.', { echo: at(.3, .44) }),
  s('ME COLD'),
  s('BIG HARD STRANGER ~'),
  // the first time that what a thing is like matters more than how it feels to the hand
  { reply: { id: 'tow', note: 'The long ship is going by, very close, without a sound. The large mark is behind the legs, and has left the line flat.', ask: ['ME COLD', 'BIG HARD STRANGER ~'], then: ['ME COLD', 'HARD STRANGER WARM ~'],
    hints: ['It has seen her before. It hid then too. What is different about her this morning?', 'It is lying in warm water and it says it is not. I do not think it means the water.', 'I can tell you she is harmless, but I am not the one it is asking.'],
    accept: (m, c) => {
      if (m.open) return false;
      if (m.bare) return c.narrowed && (m.particle === 'YES' ? 'warm' : 'cold');
      if (says(m, { who: 'deep', p: 'WARM' }) || says(m, { who: 'deep', p: 'COLD', neg: true })) return 'warm'; // "you are all right"
      const w = ['ship', 'station', 'storm', 'cold', null], has = (p, neg) => says(m, { who: w, p, neg }) || (!neg && m.clauses.some(c => c.subj.some(x => x.ref === 'ship' && (x.mods.includes(p)))));
      if (has('WARM', false) || has('COLD', true)) return 'warm';
      return (has('COLD', false) || has('WARM', true)) && 'cold';
    },
    near: [
      { if: quiet, always: true, do: [s('YES'), s('SILENT SILENT'), n('You are agreed about that. It seems to be exactly what is worrying it.')] },
      { if: m => shipIs(m, ['HARD', 'BIG', 'STRANGER', 'ABOVE', 'COME', 'GO']), always: true, do: [s('YES'), n('It can see that for itself. It puts its nose out past the leg, and takes it in again.')] },
      { if: m => shipIs(m, ['SOUND']), do: [s('NO'), n('It listens again, to be fair to you. The cutlery goes by. The other one goes by behind it, and there is nothing there to hear.')] },
      { if: m => says(m, { who: 'deep', p: 'COLD' }) || says(m, { who: 'deep', p: 'WARM', neg: true }), do: [s('YES'), n('It presses up against the leg. That much you had understood.')] },
      { if: m => says(m, { who: 'station', p: ['HOLD', 'KIN', 'SOUND', 'ABOVE'] }), do: [s('YES'), n('It leans on the leg a little. It is still looking at the ship.')] },
    ],
    evidence: [
      [n('It puts its nose out past the leg, and takes it in again. The ship goes on not making a sound.')],
      [n('You run back along last night\'s strip, to where the wind got in under the roof, and forward again to where it stopped.'), s('_BIG COLD ABOVE'), s('YOU WARM')],
      [n('It presses up against the leg, as it did for the ore carrier the first time, when she was making all that noise. It seems to like her less without it.'), s('SILENT'), s('COLD')],
    ] } },
  { if: tag('warm'), ...s('WARM ~') },
  { if: tag('warm'), ...n('It thinks about it. Then it comes out from behind the legs, and goes along the whole length of her, slowly, close enough to touch, and has a look at the back.', { echo: at(.12, .6) }) },
  { if: tag('warm'), ...s('STRANGER WARM', at(.16, .54)) },
  { if: tag('warm'), ...n('You had not noticed how it was holding itself until it stopped.') },
  { if: tag('cold'), ...s('COLD COLD') },
  { if: tag('cold'), ...s('ME GO', at(.84, .3)) },
  { if: tag('cold'), ...n('It goes straight to the bottom, and gets the whole of the rock between itself and her. It took your word for it. The skipper waves.') },
  s('STRANGER GO', null, { scene: { ship: { kind: 'freighter', x: .9, engine: false, tow: { kind: 'boat', x: .98 } } }, echo: { ship: { kind: 'ship', depth: .02, x: .86, size: .8 }, boat: null } }),
  { scene: { ship: null }, echo: { ship: null } },
  { if: tag('cold'), clock: '09:00' },
  { if: tag('cold'), ...n('It is most of an hour before it will come up again, and it has a good look round first.', { echo: at(.3, .5) }) },
  { if: tag('cold'), ...s('_ME COLD', at(.2, .5)) },
  { page: 'overspec' },
  a('Six other stations on this coast lost their cable last night. I have been asked what is special about yours. I said it was overspecified.'),
  { vocab: ['COLD', 'WARM', 'HOLD', 'LETGO'] },
  { if: c => c.w.hungry, ...n('It has not gone back out to where the fish are. It is lying right under the winch, where it lay the night before last.', { echo: at(.24, .53) }) },
  { if: c => c.w.hungry, ...s('ME HUNGER') },
  { free: { note: 'Morning. It has had a long night, and it is still here. The keys are yours, and the winch.', end: 'Let it go and sleep', every: 2, moments: [
    [n('One of the scrapes down its side is exactly the green of the station door.')],
    [a('Go to bed. That is not an order, I cannot give orders, I have checked.')],
  ] } },
  s('ME GO', at(.7, .6)),
  { if: unknown, ...s('SMALL KIN WARM') },
  { if: known, ...s('YOU WARM') },
  n('It takes longer than usual to reach the bottom of the paper.', { echo: { singer: null }, world: { present: false }, do: 'raise' }),
  a('Five.'),
], hints: [
  'I expect it is tired. I expect it has not eaten. That is only me looking at a clock.',
  'You have somebody to thank and four crates of herring.',
  'When you are done, let it go and get some sleep.'] },

// ============================== NIGHT SIX
{ id: 'n6_fail', night: 6, title: 'Two minutes', steps: [
  clock('23:00'),
  { scene: { weather: 'clear', moon: 0, ice: .7, dawn: 0, strain: .3, hum: .6, aurora: 0, moonLow: 0 }, echo: { singer: { kind: 'singer', depth: .22, x: .5, size: .55 } }, world: { present: true, hungry: false } },
  n('The storm has scrubbed everything. There is no moon, and there are a great many stars.'),
  s('SMALL KIN SOUND'),
  s('WARM'),
  a('Fuel pump on that generator has been making a noise since year eleven. Nobody has to fix it now. I find that restful.'),
  { page: 'tea' },
  s('ME WARM YOU WARM'),
  clock('00:47'),
  n('At thirteen minutes to one the generator stops.', { scene: { hum: 0, lampOn: false }, past: ['silent'], do: 'raise' }),
  n('The lamp goes brown and out. The recorder has its own battery, and goes on. You had not known how much of the room was that noise.'),
  s('SMALL KIN ~'),
  s('SMALL KIN SOUND ~', at(.12, .5)),
  n('It has never come up that fast.'),
  s('SMALL KIN SOUND ~'),
  s('SILENT ~'),
  s('NO', at(.06, .5)),
  s('NO NO'),
  n('The floor moves. It is under the station, against the legs, pushing up. Not hard. The way you would push at somebody\'s shoulder.'),
  s('ME COLD'),
  n('There is not a breath of wind. It is lying in the warm water from the pipe when it draws that.'),
  { act: { note: 'The generator has stopped. The starting handle is under the floor hatch.', want: 'restart', accept: x => x.type === 'restartGenerator', tries: 2,
    ask: ['SMALL KIN SOUND ~'],
    failed: [n('You get the hatch up and the handle on and swing it. It coughs, turns over twice, and dies.'), s('SOUND ~'), s('SMALL KIN ~')], after: 'It coughed. The handle is still on it.',
    waits: [
      [n('The pen draws a line along the very bottom of the paper.'), s('_SMALL KIN SILENT'), s('_COLD COLD')],
      [n('The large mark goes straight down, to the small one, and straight back up. You would not have thought there was time.', { echo: at(.88, .5) }), s('_SMALL KIN BELOW'), s('SMALL KIN ABOVE ~', at(.08, .5))],
      [s('ME HOLD YOU'), s('YOU SOUND ~')],
    ] } },
  n('It catches. It shakes the cups. The needle comes up off its pin, goes back, and comes up again.', { scene: { hum: .35 } }),
  s('SOUND'),
  n('The lamp comes up yellow, and then white.', { scene: { hum: .6 } }),
  s('SMALL KIN SOUND'),
  s('SMALL KIN SOUND SOUND'),
  s('YOU SOUND YOU SOUND'),
  n('The water in the pipe has gone cold by now. It is lying in it just the same.'),
  s('WARM WARM', at(.1, .5)),
  n('Eleven minutes to one. It goes on like that for the rest of a yard of paper.', { clock: '00:49' }),
  a('I lost you for two minutes. Everything all right?'),
], hints: [
  'I have your gauge at nothing. The handle is under the hatch in the floor.',
  'It never starts on the first swing. She used to talk to it. The generator, I mean.',
  'Hatch, handle, swing it. If it coughs, that is it saying good morning. Swing it again.'] },

{ id: 'n6_still', night: 6, title: 'The chart', steps: [
  clock('02:10'),
  n('About two it leaves the legs, and goes down. It does not go out to the west, where the fish are. It goes to the bottom, under the station, and stops at the small mark.', { echo: at(.86, .5) }),
  s('_SMALL KIN SOUND'),
  n('The pen is down at the bottom edge.'),
  s('_ME HOLD SMALL KIN'),
  s('_SMALL KIN ~'),
  { reply: { note: 'It is on the bottom, beside the small mark. The line is flat.', finishes: true, ask: ['_SMALL KIN SOUND', '_SMALL KIN ~'],
    accept: (m, c) => {
      if (m.open) return false;
      const w = ['calf', null, 'below', ...(m.tense === 'before' ? ['station'] : [])];
      if (m.bare) return false;
      return (says(m, { who: w, p: ['SILENT', 'COLD', 'DARK'] }) || says(m, { who: w, p: 'SOUND', neg: true }) || (c.narrowed && (says(m, { who: w, p: 'BELOW' }) || says(m, { who: ['calf', null], p: ['GO', 'LETGO'] })))) && 'yes';
    },
    near: [
      // true, and not all of it. Said again, or said better, it goes on
      { if: m => says(m, { who: ['calf', 'below', null, ...(m.tense === 'before' ? ['station'] : [])], p: ['BELOW', 'GO', 'LETGO'] }), ask: ['_SMALL KIN SOUND', '_SMALL KIN ~'], do: [s('YES'), n('It goes on listening to the small mark. That was so, and it does not seem to have been the end of the sentence.')] },
      { if: m => says(m, { who: 'station', p: 'SILENT' }) && m.tense === 'now', do: [n('It is up under the floor before you have taken your hand off the keys.', { echo: at(.1) }), s('SMALL KIN SOUND ~'), n('The generator runs. It listens to that for a while. Then it goes back down.', { echo: at(.86) }), s('YOU SOUND')] },
      { if: m => says(m, { who: ['station'], p: ['SOUND', 'WARM', 'ABOVE', 'KIN'] }) && m.tense === 'now', do: [s('YES'), s('YOU SMALL KIN ABOVE'), s('SMALL KIN BELOW'), n('It has not moved from the small mark.')] },
      { if: m => says(m, { who: ['calf', 'station', null], p: 'SOUND' }), do: [s('YES'), s('_SMALL KIN SOUND'), n('That was drawn along the bottom edge. So was the next one, the one it did not finish.')] },
    ],
    evidence: [
      [n('There are two marks at the bottom of the paper, one large, one small. Only one of them has ever moved.'), s('SMALL KIN BELOW')],
      [s('YOU SMALL KIN ABOVE'), s('SMALL KIN BELOW'), n('You check the sounder against the first night\'s. The small mark is where it was. It has been where it was for as long as there has been a chart.')],
      [n('You find what it drew at thirteen minutes to one, when the gauge was on its pin. You put that strip beside this one.')],
    ] } },
  s('YES'),
  s('_SMALL KIN SILENT'),
  s('_ME HOLD SMALL KIN'),
  s('_ME LETGO'),
  n('Nothing on the paper then, for a long time, but the line the pen makes when it is only the sea.'),
  s('YOU SOUND', at(.3, .5)),
  s('ME HOLD YOU'),
  { page: 'rock' },
  n('You put the page back where it was.'),
], hints: [
  'Your sounder has two marks on it at the bottom. I have only ever had one of them on my chart. I have it down as rock.',
  'You have had that name sung at your floor for two nights. Where is it singing it now?',
  'Get out the strip from when I lost you. It drew the front half of that line then as well. What was the gauge doing at the time?'] },

{ id: 'n6_talk', night: 6, title: 'Small hours', steps: [
  clock('03:40'),
  a('Tomorrow at six, then. In the morning. I have it in front of me with a stamp on it.'),
  { free: { note: 'The keys are yours, and the winch. When you have had enough, let it go.', end: 'Let it go for the night', every: 2, moments: [
    [n('The needle on the gauge stands where the paint has worn away behind it.'), s('SMALL KIN SOUND')],
    [a('I have been trying to find out whether they could leave it running. I have not found the person you ask.')],
  ] } },
  s('ME GO', at(.5, .5)),
  s('^ME COME'),
  n('It goes no further than the bottom. When you put the light out there are two marks there, side by side.', { echo: at(.86, .5), do: 'raise' }),
  a('Six.'),
], hints: [
  'You found something out down there tonight, I think. You could ask it about that, or tell it something it does not know. It has all night.',
  'It answers differently from the bottom edge of the paper. You will have noticed that.',
  'When you are done, let it go for the night. There is one more.'] },

// ============================== NIGHT SEVEN
{ id: 'n7_orders', night: 7, title: 'Last watch', steps: [
  clock('02:30'),
  { scene: { weather: 'clear', moon: .32, ice: .6, dawn: 0, hum: .6, strain: .3, aurora: 0, moonLow: 0 }, echo: { singer: { kind: 'singer', depth: .3, x: .5, size: .55 } }, world: { present: true, hungry: false }, soon: ['boat'] },
  a('Good evening. Six o\'clock, it goes off. It is done from here, there is a relay. You do not have to touch anything. The boat is at nine.'),
  a('I did ask if it could be left running. I got as far as a man who told me it was a generator.'),
  { page: 'last' },
  n('You have washed the mug and put it back where it was.'),
  { if: unknown, ...s('SMALL KIN SOUND') },
  { if: known, ...s('YOU SOUND') },
  s('ME COME', at(.16, .5)),
  a('I will leave the line to you. I am here. I have not brought anything to eat.'),
  { free: { note: 'Until six. The keys are yours, and the winch.', end: 'Sit down at the desk', every: 2, moments: [
    [s('YOU WARM')],
    [n('Then neither of you has anything to say for a while. It is not an awkward while. The paper runs, and the stove ticks, and when you next look up you have both been sitting there for well over an hour.'), clock('04:00'), n('Four o\'clock. You feed the generator. There is a mark on the tank in pencil, for how much. You give it that much.')],
    [{ if: light, ...s('_YOU SMALL') }, { if: light, ...s('YOU SMALL') }, { if: light, ...n('You could swear that was a joke.') }, { if: c => !light(c), ...n('It has stopped going round the legs. The mark lies along under the floor and stays there.') }, { if: c => !light(c), ...s('ME YOU') }],
  ] } },
], hints: [
  'I have nothing useful tonight. She never told me either.',
  'If there is anything you wanted to ask it, there is a while yet.',
  'When you are ready, sit down at the desk. I will not say there is no hurry. I will say I am not hurrying you.'] },

{ id: 'n7_question', night: 7, title: 'As far as the breath', steps: [
  clock('05:18'),
  n('You turn the lamp down, and the two of you keep the rest of the watch without sending anything.'),
  { if: c => c.w.winch, do: 'raise', ...n('You wind the winch in, to leave it tidy for whoever scraps it.') },
  n('At eighteen minutes past five the needle on the gauge dips, comes back, dips, and comes back.', { scene: { hum: .25, dawn: .08 } }),
  a('That was us, testing the relay. I am sorry. I should have said.', { scene: { hum: .6 } }),
  { if: unknown, ...s('SMALL KIN ~', at(.08, .5)) },
  { if: known, ...s('YOU ~', at(.08, .5)) },
  s('YOU SOUND'),
  n('It stays there, right under the floor, for some minutes.'),
  { if: c => c.sent.silent, recall: 'silent' },
  { if: known, recall: 'self' },
  { if: c => c.sent.silent && !c.knows, ...n('You sent it that, some time before tonight\'s test. It has kept it.') },
  { if: c => c.knows && !c.sent.silent, ...n('You sent it that. It turns it over once, and puts it down again.') },
  { if: c => c.knows && c.sent.silent, ...n('You sent it that, and you sent it the one before. It has kept them both.') },
  n('Then the pen goes to the top edge of the paper, and draws something in a hand you know.'),
  { quote: 'boat' },
  n('Your own. The third night, twenty to three.'),
  s('YES'),
  n('It goes back up to the top edge.'),
  // told who is up here, it does not use the old name for the question. It nearly does.
  { if: known, ...s('^SMALL KIN ~') },
  { if: known, ...n('It leaves that one lying. It starts again, a little further along the paper, with something shorter.') },
  { if: known, ...s('^YOU SOUND ~') },
  { if: unknown, ...s('^SMALL KIN SOUND ~') },
  { reply: { note: 'The line is flat. It will wait as long as you do.', ask: c => (c.knows ? ['^YOU SOUND ~'] : ['^SMALL KIN SOUND ~']), final: true,
    accept: m => classify(m) || false,
    near: [
      { if: (m, c) => !m.open && c.w.soft && says(m, { who: 'station', p: 'SOFT' }), do: [s('YES'), s('YOU SOFT'), n('It has that already, and has not let go of it. The pen goes back up to the top edge.')] },
      { if: (m, c) => !m.open && !c.w.soft && (says(m, { who: 'station', p: 'SOFT' }) || says(m, { who: 'station', p: 'HARD', neg: true })), tell: 'soft', do: [s('SOFT ~'), n('It has come right up under the boards. It waits, in case there is more of that. Then the pen goes back up to the top edge.')] },
      { if: m => m.tense === 'now' && says(m, { who: 'station', p: ['SOUND', 'WARM'] }), do: [s('YES'), s('YOU SOUND'), n('The gauge agrees. But the pen goes back up to the top edge.')] },
      { if: m => m.tense === 'now' && says(m, { who: 'station', p: ['SILENT', 'COLD', 'DARK'] }), do: [n('It listens to the generator for a moment.'), s('NO'), s('YOU SOUND'), n('Then the pen goes back up to the top edge.')] },
      { if: m => m.tense === 'before', do: [s('YES'), s('_ME HOLD YOU'), n('It was not asking about that. The pen goes to the top.')] },
      { if: m => m.open, do: [s('^ME ~'), n('It does not know either. That is why it asked.')] },
    ],
    evidence: [
      [n('The needle stands where it stands. It is a little lighter in the south-east than it was.', { scene: { dawn: .16 } })],
      [n('Under the floor, nothing moves. It has all its attention on you.')],
      [n('There is a strip pinned over the desk that you had taken for a blank. It has one shape on it, a second shape, and then a flat line to the edge. It is in Tove\'s handwriting, if keys have handwriting.')],
    ],
    waits: [
      [clock('05:35'), n('You do not touch the keys. The pen draws the sea.', { scene: { dawn: .2 } })],
      [clock('05:50'), n('Ten minutes. You could still say something. It has not gone anywhere.', { scene: { dawn: .3 } })],
    ], waited: 'silence' } },
], hints: [
  'I cannot help you with this one. I can only tell you what time it is.',
  'She had it half written for a year. I do not think the half she was missing was a word she did not know.',
  'I do not think there is a right one. I think there is only whichever you can stand behind at six o\'clock.'] },
];

// ------------------------------------------------------------------ the endings
const off = (text, more = {}) => n(text, { scene: { hum: 0, lampOn: false, dawn: .55 }, past: ['silent'], ...more });
const six = clock('06:00');

// Up to three more things, before six (game.js counts them). Each is heard, and answered, or, where that is the better answer, only heard.
// What was meant, roughly, in the order in which it matters.
export function parting(m) {
  if (!m.ok) return 'else';
  const has = q => says(m, q), I = 'station', IT_ = ['deep', null], later = m.tense === 'notyet';
  if (m.bare) return m.particle === 'NO' ? 'no' : 'yes';
  if (has({ who: 'deep', p: 'STRANGER' })) return 'you-stranger';
  if (denies(m) || has({ who: null, p: 'STRANGER' })) return 'stranger';
  if (m.clauses.some(c => c.subj.some(x => x.ref === 'calf') || c.preds.some(q => q.obj?.ref === 'calf'))) return 'calf';
  if (has({ who: I, p: 'HOLD' })) return 'held';
  if (has({ who: I, p: 'LETGO' })) return 'loosed';
  if (has({ who: IT_, p: 'LETGO' }) || has({ who: IT_, p: 'HOLD', neg: true })) return 'letgo';
  if (has({ who: IT_, p: 'HOLD' })) return 'holdme';
  if (m.words.includes('KIN') && (m.words.every(x => ['KIN', 'BIG', 'SMALL', 'ME', 'YOU', 'YES'].includes(x)))) return 'kin';
  if (has({ who: [I, null, 'bell'], p: ['SILENT', 'DARK'] }) || has({ who: [I, null], p: 'SOUND', neg: true })) return 'silent';
  if (has({ who: [I, null], p: 'COLD' }) || has({ who: I, p: 'WARM', neg: true })) return 'cold';
  if (has({ p: 'WARM' })) return 'warm';
  if (has({ who: I, p: 'GO' })) return 'mego';
  if (has({ who: IT_, p: ['GO', 'BELOW'] })) return 'yougo';
  if (has({ who: I, p: 'COME' })) return 'mecome';
  if (has({ who: IT_, p: ['COME', 'ABOVE'] })) return 'come';
  if (has({ who: I, p: ['SOUND', 'ABOVE'] })) return later ? 'will' : 'here';
  if (has({ who: IT_, p: 'SOUND' })) return 'sing';
  if (has({ who: I, p: 'SOFT' })) return 'soft';
  if (has({ p: ['FOOD', 'HUNGER'] })) return 'food';
  if (m.words.includes('LIGHT')) return 'light';
  return 'else';
}
const PARTING = {
  held: [s('YOU HOLD ME')],
  holdme: [s('YES'), s('ME HOLD YOU')],
  letgo: [s('^ME LETGO'), s('ME HOLD YOU')],
  loosed: [n('It thinks about that for the length of a hand of paper.'), s('^ME HOLD YOU')],
  kin: [s('KIN')],
  stranger: [n('The paper runs on, blank, for about as long as it takes to read a page of a log.'), s('YOU SOUND')],
  'you-stranger': [s('NO'), s('ME KIN')],
  calf: [s('_SMALL KIN SOUND'), s('_ME HOLD SMALL KIN')],
  silent: [n('Nothing is drawn for that. The mark on the sounder comes up the last little way.')],
  cold: [s('ME COME', at(.04, .5)), n('It lies along the underside of the floor. The boards creak, and are still.')],
  warm: [s('YOU WARM'), s('ME WARM')],
  mego: [s('^ME HOLD YOU')],
  yougo: [s('NO'), n('That was quick. It must have had it ready.')],
  mecome: [s('YES'), s('YOU COME')],
  come: [s('ME COME', at(.04, .5)), n('It is as far up as it can come, with a floor in the way.')],
  here: [s('YOU SOUND'), n('It has its side against the leg for that one, so that you get it through your feet as well.')],
  will: [s('YES')],
  sing: [s('ME SOUND YOU SOUND')],
  soft: [n('It lays its side along the iron, and takes it away again.'), s('YES')],
  food: [s('^FOOD COME')],
  light: [n('You both look at it. It is not much yet. It is over the sea to the south-east, about a finger wide.'), s('LIGHT COME')],
  yes: [s('YES')],
  no: [n('It waits, to see if there is more of that. There is not.'), s('YOU SOUND')],
  else: [n('It takes that slowly, from one end to the other, the way you used to take its own.'), s('YOU SOUND')],
};
const AGAIN = [[n('It has that one from you already, and has not put it down.')], [n('Nothing is drawn. It has not gone anywhere.')]];
const ELSE = [[n('It takes that one slowly too.'), s('ME SOUND YOU SOUND')], [n('It has all of that. The pen rests on the paper, and stays there.')]];
// `turns`: the endings which a last word can still change. The two that leave it believing something comfortable need that.
const once = (note, wait, over = {}, turns = []) => ({ last: { note, wait, reply: (m, heard) => {
  const to = turns.length && classify(m), k = parting(m), was = heard.filter(x => x === k).length;
  return to && turns.includes(to) ? { to } : { k, steps: was ? (k === 'else' ? ELSE : AGAIN)[was - 1] : over[k] ?? PARTING[k] };
} } });
const mine = c => !!c.sem && says(c.sem, { who: 'station', p: 'HOLD' }); // it was the player who said they would do the holding

// `told` is one more line for the last page, and where it goes, if it had been told who was up there.
export const ENDINGS = {
  lie: { title: 'Yes', steps: [
    s('YES'),
    { if: unknown, ...s('^SMALL KIN SOUND') },
    { if: known, ...s('^YOU SOUND') },
    n('You would not have thought a pen could sound relieved.'),
    s('WARM'),
    once('It believes you. It is not six yet, and the keys are yours until then.', 'Leave it at that', {
      held: [s('YOU HOLD'), s('^ME COME')],
      letgo: [s('YES'), n('It has not got hold of anything. It seems to take it as a manner of speaking.')],
      yougo: [s('YES'), s('^FOOD COME')],
      here: [s('YES'), s('YOU SOUND')],
      silent: [s('NO'), s('YOU SOUND')],
      come: [s('ME COME', at(.05, .5)), s('^ME COME'), n('Both of those, one after the other, in case you should worry.')],
    }, ['truth', 'confession']),
    s('ME GO', at(.5, .7)),
    s('^ME COME', at(.6, .95)),
    { if: known, ...s('YOU KIN') },
    n('It goes out to the west, where the fish are, at a good pace.', { echo: { singer: null }, world: { present: false } }),
    six,
    off('At six the needle lies down. There is nothing on the sounder but the small mark to hear it.'),
    a('That is it off. Did it take it all right?'),
  ], epilogue: [
    'The boat came at nine. You told Anders it had gone out before six, and that it had seemed happy, and both of those were true.',
    'In March a man went out to take the door off its hinges and bring in the stove. He had to dig his way up from the landing. It was herring, to the second rung, thousands of them, and all quite fresh.',
    'He asked the mainland if this was a known phenomenon. Anders asked him how many.',
    'There was a new lot every morning for the nine days he was there.'],
  told: [3, 'You had told it, before the end, who was really up there. It does not seem to have made any difference to the herring.'] },

  truth: { title: 'What was so', steps: [
    n('You take your hand off the keys. It has all gone out. There is no way to call it back up the wire.'),
    { if: unknown, ...s('^SMALL KIN SILENT ~') },
    { if: known, ...s('^YOU SILENT ~') },
    n('It does not ask twice.'),
    s('_SMALL KIN SILENT', at(.12, .5)),
    n('The needle on the load dial moves. Not up.'),
    s('ME HOLD YOU', at(.3, .5), { world: { holding: true } }),
    n('It is not six yet. The keys are still there.'),
    once('It has hold of the cable. The keys are yours until six, if you want them.', 'Sit with it until six', {
      held: [s('YOU HOLD'), s('ME HOLD')],
      here: [s('YES'), s('YOU SOUND')],
      will: [n('It listens to that one. It has had the other one from you already, and that is the one it keeps.')],
      warm: [s('YES'), s('WARM')],
      silent: [n('It knows. The needle on the load dial moves a little further down.')],
      yes: [n('Nothing is drawn. The cable hums, once, as if something had taken a better grip.')],
    }),
    six,
    s('ME HOLD YOU'),
    off('At six the needle on the gauge lies down. The other needle, the one for the cable, stays where it is.'),
    { if: unknown, ...s('SMALL KIN SILENT') },
    { if: known, ...s('YOU SILENT') },
    { if: unknown, ...s('ME HOLD') },
    { if: known, ...s('ME HOLD YOU') },
    a('That is it off. Your cable is reading light. Is that right?'),
  ], epilogue: [
    'You wired back that it was right.',
    'The load cell on the Skarv cable had its own small battery, and nobody had thought to put it on a list. Anders kept the dial on his desk. He said it was no trouble, it was only a dial.',
    'It read light for nine days. On the tenth, a little after four in the morning, it went slowly up to what a cable weighs.',
    'He wrote down the time. He sent it to you, and he sent it to Tove, and he did not put anything else in the envelope.'],
  told: [2, 'You had told it, before that, that there was only you in there. You did not mention this to anybody.'] },

  leaving: { title: 'Grown', steps: [
    { if: unknown, ...s('^SMALL KIN GO ~') },
    { if: known, ...s('^YOU GO ~') },
    n('It comes round the legs of the station, slowly, all four of them, as you might walk round somebody in a new coat.', { echo: at(.1, .56) }),
    { if: unknown, ...s('YOU BIG ~') },
    { if: unknown, ...s('YES') },
    { if: known, ...s('YOU SOFT') },
    { if: known, ...s('YOU KIN') },
    { if: unknown, ...s('^YOU BIG KIN') },
    { if: known, ...s('^KIN HOLD YOU') },
    s('^YOU GO'),
    once('It has stopped just clear of the legs. If there was anything else, it is still listening.', 'Let it go on ahead', {
      held: [s('YES'), s('^YOU HOLD KIN')],
      holdme: [s('_ME HOLD YOU'), n('It draws that along the bottom edge.')],
      letgo: [s('YES')],
      kin: [s('YES'), s('BIG KIN')],
      stranger: [n('It lets that one go past it.'), s('^YOU GO KIN')],
      silent: [s('NO'), s('^YOU GO')],
      cold: [{ if: unknown, ...s('YOU BIG') }, { if: known, ...s('YOU SOFT') }, n('It is what you might say to somebody about a scarf.')],
      warm: [s('^YOU WARM')],
      mego: [s('YES'), s('^YOU GO')],
      yougo: [s('YES'), s('ME GO')],
      come: [n('It comes back at once, all the way, and has another look at you.', { echo: at(.08, .52) }), { if: unknown, ...s('YOU BIG') }, { if: known, ...s('YOU KIN') }],
      here: [s('YOU SOUND'), s('^YOU SOUND')],
    }, ['truth', 'confession']),
    s('ME LETGO', at(.4, .62)),
    six,
    n('It is a good way off by then. It has gone first, so as not to make it difficult.', { echo: at(.6, .92) }),
    off('At six the needle lies down.', { echo: { singer: null }, world: { present: false } }),
    a('That is it off. Nothing on your sounder at all?'),
  ], epilogue: [
    'Nothing but the rock, you told him.',
    'In April the station at Hinna, two hundred miles south, reported three large animals travelling together. Hinna has never had an operator who was any good with the paper. He sent the strip in with the fuel receipts, and Anders sent it on to you.',
    'It is one phrase, over and over, drawn along the bottom edge. It is the first thing you ever read straight off, without the notebook.',
    'You have it over your desk. People ask if it is a mountain range.'],
  told: [3, 'Further down the same roll, in the middle of the paper, is one line in your own hand, the one about who you are. It has kept every wobble.'], coda: '_SMALL KIN SOUND' },

  confession: { title: 'The other thing', steps: [
    n('It does not move. The sounder draws the two marks, yours and its own, one line and then another, for a long time.'),
    n('Then the pen drops to the bottom edge.'),
    { if: known, ...s('YES') },
    s('_YOU STRANGER'),
    s('_ME HOLD YOU'),
    n('And rises to the middle of the paper.'),
    s('YOU KIN', at(.06, .5)),
    once('It is right under the floor. The keys are yours until six, if you want them.', 'Sit with it until six', {
      kin: [n('Nothing is drawn. The mark comes up the last little way, until the sounder cannot tell you which of you is which.')],
      stranger: [s('YES'), s('YOU KIN')],
      letgo: [n('It has heard. It stays exactly where it is.')],
      silent: [s('YES'), s('ME HOLD YOU')],
      yes: [n('Nothing is drawn. There does not seem to be anything the matter with that.')],
    }),
    six,
    s('YOU KIN'),
    off('At six the needle lies down.'),
    n('The large mark does not go to the bottom. It stays where it is, under the floor, until the boat comes.'),
  ], epilogue: [
    'You did not send that strip to the mainland. You sent it to an address in Bodo, care of the rowing club.',
    'The answer came by wire, late, on Anders\'s shift. It said: the first of the three, which edge of the paper?',
    'You told her.',
    'Anders says the line stayed open for four minutes with nobody on it. Then she wrote thank you, and that the kettle there sticks too.'],
  told: [1, 'You told her that you had said it more than once, and that it had let you.'] },

  letgo: { title: 'Slack', steps: [
    { if: unknown, ...s('LETGO ~') },
    { if: known, ...s('LETGO YOU ~') },
    n('The rope on the winch comes tight. The cable comes tight. It has hold of everything, very gently, all at once.', { echo: at(.3, .5), world: { holding: true } }),
    s('_ME HOLD YOU'),
    s('_ME HOLD SMALL KIN'),
    n('You wait. You have learned to do that here.'),
    s('ME LETGO', null, { world: { holding: false } }),
    n('The rope swings. The needle on the load dial comes up by itself to four tonnes and stops, and that is the station, standing on its own legs.'),
    once('It has let go of everything, and it has not gone. The keys are yours until it does.', 'Let it go', {
      held: [s('YOU HOLD'), n('The rope stirs, and stays slack.')],
      holdme: [s('_ME HOLD YOU'), n('It is a little while before it moves again.')],
      letgo: [n('It has. There is nothing on the dial now but you.')],
      loosed: [s('YES'), s('YES')],
      mego: [s('YES'), s('ME GO')],
      yougo: [s('YES')],
      come: [s('ME COME', at(.05, .5)), s('YOU ABOVE'), n('It stays up there with you for as long as it can be said to be passing.')],
      silent: [s('YES'), s('_ME HOLD YOU')],
    }),
    s('ME LETGO', at(.4, .7)),
    six,
    off('At six the other needle lies down.', { echo: at(.55, .95) }),
    s('ME GO'),
    n('It is drawn in the middle of the paper, quite steadily.'),
    { if: known, ...s('YOU KIN') },
    n('After that there is only the sea.', { echo: { singer: null }, world: { present: false } }),
  ], epilogue: [
    'The cable parted in the first gale of the next winter, as cables on that coast do.',
    'The survey ship went over in the spring to redraw the chart. They found no large animals. They found the legs of the station, and beneath them a small mark on the bottom, and the officer on watch noted that it did not look very like rock.',
    'He asked whether anybody knew what it was.',
    'You and Tove each wrote to him, separately. The new chart does not say rock. It does not say anything. There is just a little space left round it.'],
  told: [4, 'You put in your letter to Tove that you had told it who you were, and that it had held on a while longer after that. You left it out of the one to the ship.'] },

  hold: { title: 'Kept', steps: [
    { if: mine, ...s('YOU HOLD ME') },
    { if: c => !mine(c), ...s('YES') },
    s('ME HOLD YOU', at(.3, .5), { world: { holding: true } }),
    n('The load dial goes down to six, on a flat calm morning, with not a breath of wind.'),
    s('^ME HOLD YOU'),
    once('It has hold of the cable, and does not look like moving. The keys are yours until six.', 'Sit with it until six', {
      held: [s('YOU HOLD ME'), n('Five and a half, says the dial, as if you had helped.')],
      holdme: [s('HOLD HOLD')],
      letgo: [s('NO')],
      silent: [s('^ME HOLD YOU'), n('It draws that one twice, in case the first was not clear.'), s('^ME HOLD YOU')],
      yes: [n('Nothing is drawn. The dial does not so much as tremble.')],
    }),
    six,
    off('At six the needle on the gauge lies down. The room goes very large.'),
    s('YOU ~'),
    n('You tap one key. Any key.'),
    s('YES'),
    { if: unknown, ...s('ME HOLD YOU') },
    { if: known, ...s('KIN HOLD KIN') },
    a('That is it off. The boat says it is having trouble getting you to come down the ladder.'),
  ], epilogue: [
    'In June they sent a barge for the cable. It is good copper, and there is eleven miles of it.',
    'They got ten miles and a bit. The last piece, by the rock, would not come. They put on a bigger winch. Then they put down a camera, and looked at what it showed them, and had a short meeting on deck.',
    'The report says: final section obstructed, not economical to recover, left in place.',
    'Anders has it framed. He says it is the best thing the company ever wrote.'],
  told: [3, 'Nobody at the meeting asked whether it knew what it was holding. You could have told them. It had been told.'] },

  invitation: { title: 'Without your coat', steps: [
    s('ME COME', at(.05, .5)),
    s('ME ABOVE', null, { scene: { surfaced: 1 } }),
    once('It is lying along the landing with its back out of the water. The keys are in here.', 'Go out to it', {
      mecome: [s('YES'), s('YES')],
      come: [s('ME ABOVE'), s('YOU ~')],
      here: [s('ME SOUND'), n('That one does not need the hydrophone. It comes in through the window.')],
      kin: [s('KIN'), s('YOU COME ~')],
      cold: [s('ME WARM'), s('YOU COME ~')],
      silent: [s('YOU COME ~')],
    }),
    n('You go out on to the landing without your coat. You had not planned to. It is not yet six.', { scene: { dawn: .4 } }),
    n('It is much bigger than its mark. It lies along the landing with the water running off it. There is a long scrape of paint down one side, station paint, and older scrapes under that one, a good many. One eye is about on a level with your boots.'),
    n('There are no keys out here. You say good morning.'),
    n('It breathes out. It smells very strongly of herring.'),
    six,
    off('You are out there for some time. When you go back in for your coat the needle is lying on its pin, and neither of you could say when it did that.'),
    { if: unknown, ...s('ME ABOVE YOU ABOVE') },
    { if: known, ...s('SMALL SOFT KIN') },
  ], epilogue: [
    'The boat came at nine, and stood off for a while, because the skipper did not like to interrupt.',
    'You told Anders you had missed the end of it. He asked how you could miss the end of a noise that had been going for nineteen years. You said you had been talking to somebody.',
    'You go back most summers. The skipper takes you out for the price of the fuel, and stops the engine a long way off without being asked.',
    'You bring a bell, an iron one. The museum never did find out.'],
  told: [3, 'It has not used the old name since. There is a new one, three pieces long. You have not written it down for anybody.'] },

  kin: { title: 'Three edges', steps: [
    n('The pen drops to the bottom edge of the paper.'),
    s('_KIN', at(.12, .5)),
    n('It rises to the middle.'),
    s('KIN'),
    n('It goes up to the top, to the place it draws in when the window is still empty.'),
    s('^KIN'),
    once('It has used all three edges of the paper. It is waiting to see if you want one.', 'Sit with it until six', {
      kin: [n('It lets that stand. You have both said it now, and nobody has had to be corrected.')],
      letgo: [s('^ME LETGO'), s('^KIN')],
      stranger: [s('KIN'), n('It is drawn very firmly.')],
      silent: [s('YES'), s('^KIN')],
    }),
    six,
    off('At six the needle lies down.'),
    { if: unknown, ...s('SMALL KIN ~') },
    { if: known, ...s('KIN ~') },
    n('You put your hand on the keys and find it already knows the way.'),
    { song: 'ME KIN', from: 'you' },
    s('YES'),
    s('KIN'),
  ], epilogue: [
    'The recorder ran on its battery until the boat came, and the two of you used all the paper there was.',
    'You took that roll home. It is forty yards long. Once, for a bet, you laid it down the corridor at the mainland office, and Anders walked along it in his socks from one end to the other with a sandwich in his hand.',
    'He did not ask what it said. He stopped near the end, where there are two hands on the paper, turn and turn about, and stood there until the sandwich was finished.',
    '"It goes on a bit," he said, "doesn\'t it." He was very careful how he stepped off.'],
  told: [3, 'You showed him the place where you had told it who you were. He looked for some time at the next line, which is not yours.'] },

  silence: { title: 'The breath', steps: [
    six,
    n('It is still waiting when the clock gets there.', { scene: { dawn: .45 } }),
    off('The needle lies down.'),
    { if: unknown, ...s('SMALL KIN ~') },
    s('YOU ~'),
    n('It was the second thing it ever sang to you. The line runs out flat, the way it does when somebody holds a breath.'),
    s('YOU ~'),
    a('That is it off. Are you there?'),
    a('Skarv, are you there?'),
  ], epilogue: [
    'The recorder had a battery of its own. When they brought it in, in the summer, there were eleven hours on the roll after six o\'clock.',
    'You asked for it, and they let you have it. Most of it is one line, perfectly flat. Anyone would say it was blank.',
    'Tove came to see it. She went along it with her finger, not quite touching, all the way to where the ink gives out.',
    '"No," she said. "It\'s only waiting." Then she asked if you still had the keys.'],
  told: [3, 'A long way back on the same roll is the place where you told it who you were. She stopped there as well.'] },
};

// Words a player must be able to choose, for the first time, at each of these beats. Checked by the tests against what they have heard.
export const REQUIRED = {
  n1_finish: ['GO'], n2_below: ['BELOW'], n2_dark: ['DARK'], n3_bell: ['SILENT', 'SOUND'], n3_low: ['COME', 'GO'], n3_warn: ['STRANGER', 'COME'],
  n4_bring: ['HUNGER', 'YES'], n4_name: ['SMALL'], n4_friend: ['BIG', 'KIN'], n5_storm: ['HOLD', 'LETGO'], n5_hold: ['ABOVE', 'HOLD', 'YES'], n5_long: ['COLD', 'WARM'], n5_dawn: ['SOFT', 'WARM', 'HUNGER'], n6_still: ['SILENT', 'BELOW'],
};
