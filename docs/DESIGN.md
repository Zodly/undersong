# Undersong: design and build contract

A browser game, 60 to 90 minutes, about working out a language by listening. Seven nights alone at Station Skarv,
a hydrophone post on a rock in the far north, in the winter it is being closed. Something sings below. It sings
sentences. They mean something, and the player can learn to sing back.

**Feeling:** patience, then recognition, then tenderness, then a hard choice. Quiet and dry-humoured on the surface.
Never horror, never twee. **The player is never told what a word means.** Not by UI, Anders, or any log.

## 1. The language (src/core/lexicon.js is the truth; do not change it without the lead's say)
- Twelve root shapes. **Turn a shape over and it means the opposite.** 24 words. What is seen on the paper is exactly the pitch heard.
- **Register is time.** Whole sentence sung low = before; middle = now; high = not yet.
- **A sentence ending in the breath `~` is a question.** The listener finishes it. Polite creatures finish each other's sentences.
- Order: who or what first, then what is so of it. Describing words go before the thing: SMALL KIN. There are no nouns for
  human things, so it builds them: a ship is HARD STRANGER ABOVE, the lamp is SMALL LIGHT, a storm is BIG COLD ABOVE.
- Saying a word twice makes it more: COLD COLD.
- 1 to 6 words a sentence.

## 2. The truth of the story (the player assembles this; nobody states it)
- The singer had a calf. It died, years ago. On the sounder there is a small still shape on the seabed under the station,
  marked "rock" on the chart. It is there from night 1.
- That same season the station's generator was switched on. A small thing, above, that never moves and never stops humming.
  The singer has looked after the station ever since. SMALL KIN is the station. It keeps the cable clear and brings food.
- Tove Halloran, operator for nineteen years, answered it. Her log glosses are good but have honest mistakes: she read SMALL KIN
  as "friend", and thought YOU meant the station building. Her last weeks of entries get short. She knew.
- The player relieves Tove for the last seven nights. On the seventh the generator is shut down for good. The hum will stop.
  To the singer, a thing that stops sounding has died. SILENT is the same word.
- Last secret: **it always knew the station was not its calf.** Only heard if the player tells it the truth on night 7:
  low: YOU STRANGER. low: ME HOLD YOU. mid: YOU KIN. It needs tense, mirroring and every word learnt; no translation is offered.

## 3. How the player learns (every word needs at least two independent groundings before it is required)
Grounding comes from things the player can see happening while it sings: the window (ships, moon, storm, ice, dawn), the echo sounder
(depth and size of everything in the water, including the singer), the winch (lower the lamp, a crate of herring, or an iron bell),
the hum gauge, and the singer's reaction to whatever the player sings.

| Night | Happens | New roots | The realisation |
|---|---|---|---|
| 1 Relief | Handover. It rises, sings, sinks. It leaves a sentence open. | ME, COME, SOUND | It is waiting for me to answer. |
| 2 Lamp | Lower the lamp; put it out. An answer is needed that has never been heard. | LIGHT, ABOVE, YES | Turn the paper over. |
| 3 Traffic | A freighter: it sings of it high before the ship shows, mid as it passes, low after. | HARD, KIN (as STRANGER), BIG | High is not yet. Low is before. |
| 4 Herring | Food both ways. It calls you something. Tove's log disagrees with what you see. | FOOD, KIN, SMALL used | Tove was wrong about a word. |
| 5 Weather | The storm. The cable strains. It wraps itself round the cable and holds, all night. | WARM/COLD, HOLD | It is protecting the station. |
| 6 Two minutes | The generator fails. What it sings in the dark. The still shape. You restart it. | none; SILENT, BELOW matter | Oh. |
| 7 Last watch | Shutdown at 06:00. It asks, high: SMALL KIN SOUND ~ | none | You have to finish the sentence. |

Night 7: the final sentence is composed freely. Endings, chosen from what is actually sung (grammar-aware, not keyword):
the kind lie, the plain truth (silent), the leaving (grown, going far), the confession (stranger; opens the last secret), let go / hold, the invitation,
and saying nothing until 06:00. Each gets its reply in the song, then up to three more things may be sung before six (a plain truth or a confession
can still turn the kind lie or the leaving), then a short written epilogue. None is marked best.

## 4. Play
One screen, a desk at night. **Top:** the window and sea. **Middle:** the strip recorder, paper moving, a pen drawing the song live; it is the
largest and loveliest thing on screen. **Bottom:** the keyer (compose a reply), the instruments (sounder, winch, hum), the notebook.
- Any shape heard can be **torn off** into the notebook. In the notebook a shape can be **turned over** against the lamp; that yields the
  mirror as a singable shape. A short clear animation. The game shows that paper can be turned over; it never says what that does to meaning.
- The player writes **their own meaning** in free text for each shape. It then appears in pencil under that shape everywhere, always.
  The game never says right or wrong. After the ending, a page sets their glosses beside the real ones.
- Keyer: pick shapes in order, pick register (low/middle/high), optionally leave it open, send. Hear it go out. Undo, clear, replay.
- Any grammatical sentence gets a considered reply at any time outside a fixed beat. That is the free conversation, and it should be deep.
- No fail states, no timers the player can lose to (night 7 counts down only by their own actions). Wrong answers get an in-world reply that gives new
  evidence. Stuck: **wire Anders** on the mainland, up to three nudges per beat, each pointing at evidence, never giving a meaning.
- Skippable text, adjustable text speed, replay of any past sentence, fully playable muted and by keyboard, reduced-motion respected, autosave.
- People: Anders (night dispatcher, dry, kind, eats at his desk) by teletype; Tove by log pages. Writing: plain, specific, short, funny when it can be.

## 5. Look
A real place: painted steel in chalky marine green, cream chart paper with a fine red grid, blue-black ink, one warm lamp. Outside: slate sea, snow light,
changing each night. Objects have true proportions and one light direction. No neon, no sonar-green CRT, no purple, no glassmorphism, no emoji.
Fonts are bundled (OFL, via @fontsource), three at most: a teletype face, a humane text face, a handwriting face for pencil that stays legible.
Readable at 1280x720 and up; usable at 400px wide by stacking. Body text 16px+.

## 6. Architecture (vanilla ES modules, no framework, no runtime dependencies)
`src/core/` is pure: no DOM, no Date, no Math.random (seeded RNG in state). `src/ui/` draws. Dev-only deps allowed: esbuild, playwright-core, @fontsource/*.

```js
// core/game.js
export function createGame(save /* optional JSON */) -> game
game.state                 // plain JSON, serialisable; treat as read-only outside core
game.dispatch(action)      // returns GameEvent[]; the only way to change anything
game.view()                // everything the UI may show the player now (and nothing they should not know)
// Sentence: { words: ['SMALL','KIN'], register: 'low'|'mid'|'high', open: boolean }
// actions
{type:'advance'}                      // continue: next event of the beat (the UI calls it when a line or song has finished, or on click)
{type:'sing', sentence}               // only shapes in view().shapes
{type:'tear', shape} {type:'turn', shape} {type:'gloss', shape, text}
{type:'winch', item:'lamp'|'herring'|'bell'|null}  {type:'lamp', on:boolean}
{type:'hint'} {type:'restartGenerator'} {type:'wait'}
// events (in order; UI plays them one after another)
{type:'song', from:'deep'|'you'|'tape', sentence, id}
{type:'text', who:'anders'|'tove'|'log'|'you'|'narration', text}
{type:'scene', set:{ weather, ship, moon, moonLow:0..1, aurora:0..1, ice, lampDepth, hum:0..1, dawn:0..1, ... }}   // partial, merged into view().scene
{type:'sounder', echoes:[{id, kind:'singer'|'shoal'|'ship'|'still'|'winch', depth:0..1, x:0..1, size:0..1}]}  // UI labels none of them
{type:'beat', id, night, title} {type:'nightEnd', night} {type:'newShape', shape} {type:'ending', id, epilogue} {type:'prompt', kind:'reply'|'act'|'advance'}
// view()
{ night, clock, title, scene, echoes, shapes:[{id, heard, torn, turned, gloss}], history:[{from,sentence,clock,night}], prompt, winch, hintsLeft, logPages:[...], ending }
```
Word ids are internal. **The UI and the harness must never show ids or true glosses to the player before the ending** (use opaque handles such as "shape 7"
in the harness; in the DOM never put an id in visible text, title or aria-label: describe the contour instead, for example "rises then falls").

UI modules: `ui/synth.js`, `ui/scene.js`, `ui/strip.js`, `ui/notebook.js`, `ui/desk.js`, `ui/main.js`, `ui/style.css`, `index.html`.
```js
createSynth() -> { unlock(), sing(sentence, {from, onProgress(u), rate}) -> Promise, stop(), ambience({weather,hum,ship,ice,coda}), sfx(name), setVolume({master,song,room}) }
createScene(canvas) -> { set(partialScene + view:'window'|'outside', glass:0..1), setEchoes(list), resize(), frame(dt), destroy() }      // window view
createStrip(canvas) -> { draw(sentence, {from}) -> controller with progress(u) and done(), history(list), setGlosses(map), onTear(cb), resize(), frame(dt) }
drawWord(ctx, wordId, x, y, w, h, {ink, reveal:0..1})   // exported by strip.js and used everywhere a shape appears
```
`tools/build.mjs` makes `dist/undersong.html`: one file, everything inlined, opens by double-click with no server, and runs in a sandboxed iframe
(localStorage may throw; no alert/confirm; audio starts only from a click). `tools/play.mjs` is a text harness for blind players.

## 7. House rules for every builder
Work only in this folder and only on your own files. Do not commit. Use the browser headless only, never a visible window. No outside services, no telemetry.
C: has little free space: keep node_modules small, do not download browsers (Chrome is at C:/Program Files/Google/Chrome/Application/chrome.exe).
Report plainly what works, what you verified, and what does not.
