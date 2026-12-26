// Undersong without a picture. One command per call; the save is the only thing kept between calls.
//   node tools/play.mjs <saveName> [command ...]
// It prints what somebody at the desk would see and hear, and nothing else. Shapes are numbered in the order this player met them.
import { mkdirSync, readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createGame } from '../src/core/game.js';
import { describe, ascii } from '../src/core/describe.js';

const EDGE = { low: 'bottom edge of the paper', mid: 'middle of the paper', high: 'top edge of the paper' };
const REG = { low: 'low', bottom: 'low', l: 'low', middle: 'mid', mid: 'mid', m: 'mid', high: 'high', top: 'high', h: 'high' };
const wrap = (t, ind = '', w = 100) => t.split('\n').map(p => { const out = []; let l = ''; for (const x of p.split(' ')) { if (l && (l + ' ' + x).length > w) { out.push(l); l = x; } else l = l ? l + ' ' + x : x; } out.push(l); return out.map(x => ind + x).join('\n'); }).join('\n');

export function createHarness(game) {
  const num = id => game.state.order.indexOf(id) + 1;
  const byNum = n => /^\d+$/.test(String(n)) ? game.state.order[Number(n) - 1] : undefined;
  const mark = id => { const g = game.state.shapes[id]?.gloss; return `#${num(id)}${g ? `("${g}")` : ''}`; };
  const strip = s => s.words.map(mark).join('  ') + (s.open ? '  ______ (the line runs out flat, unfinished)' : '');

  function deep(d) { return d < .12 ? 'right at the surface' : d < .25 ? 'just under the station floor' : d < .45 ? 'a third of the way down' : d < .65 ? 'about half way down' : d < .82 ? 'deep' : 'at the bottom'; }
  function side(x) { return x < .2 ? 'far out to the left' : x < .42 ? 'off to the left' : x <= .58 ? 'directly under the station' : x < .8 ? 'off to the right' : 'far out to the right'; }
  function size(e) { return e.kind === 'shoal' && e.size > .25 ? 'a loose cloud, like smoke' : e.size > .7 ? 'a very long mark' : e.size > .4 ? 'a large mark' : e.size > .15 ? 'a middling mark' : 'a small mark'; }
  const sounder = list => (list.length ? list.map(e => `${size(e)}, ${deep(e.depth)}, ${side(e.x)}${e.kind === 'winch' ? ', on the end of your winch rope' : ''}`).join('; ') : 'nothing at all');
  function window_(s) {
    const o = [{ snow: 'snow falling', clear: 'clear night', cloud: 'heavy cloud', storm: 'a storm: spray and black water over the glass', fog: 'fog' }[s.weather]];
    if (s.weather !== 'storm') o.push(s.moon > .5 ? 'the moon out, bright on the water' : s.moon > .25 ? 'some moon' : 'no moon to speak of');
    if (s.dawn > .4) o.push('grey daylight'); else if (s.dawn > .05) o.push('a paler line low in the south-east');
    if (s.ice > .5) o.push('ice round the legs');
    if (s.ship) o.push(s.ship.tow ? 'a small boat, and on a rope behind it a long ship, passing together' : s.ship.kind === 'boat' ? (s.ship.x > .8 ? 'one small light, a long way out' : 'a small boat with one lamp, close in') : `a long ship lit from end to end, ${s.ship.x < .3 ? 'coming up on the left' : s.ship.x > .8 ? 'going away on the right' : 'passing in front of you'}`);
    else o.push('no ships');
    if (s.surfaced) o.push('a long grey back in the water by the landing');
    if (s.lampDepth && s.lampOn) o.push('your lamp glowing green under the water');
    return o.join(', ');
  }
  const gauge = h => (h === 0 ? 'the needle is on its pin; the generator is silent and the room is dark' : h < .4 ? 'the needle is low and shaking' : 'the needle is steady where it always is');
  const load = s => (s >= .95 ? 'on the red line' : s > .6 ? 'high' : s > .45 ? 'a little high' : 'ordinary');

  function render(events) {
    const out = []; let last = null;
    for (const e of events) {
      if (e.type === 'beat') out.push(`\n=== Night ${e.night}. ${e.title} ===`);
      if (e.type === 'text') out.push(e.who === 'log' ? `\n[a page of Tove's log: ${e.title}]\n${wrap(e.text, '    ')}${e.shapes.map(s => `\n    (drawn beside it:  ${s.words.map(mark).join('  ')}   and in her writing: "${s.note}")`).join('')}\n`
        : e.who === 'anders' ? wrap(`ANDERS, by wire: ${e.text}`, '  ') : wrap(e.text));
      if (e.type === 'song') out.push(`  ${{ deep: '~ the pen draws', you: '> you send', tape: '- on the tape' }[e.from]}, ${EDGE[e.sentence.register]}:   ${strip(e.sentence)}`);
      if (e.type === 'newShape') out.push(`    (a shape you have not met before: #${num(e.shape)}. ${describe(e.shape)}.)`);
      if (e.type === 'sounder') { const t = sounder(e.echoes); if (t !== last) out.push(`  [sounder: ${t}]`); last = t; }
      if (e.type === 'scene') {
        const s = e.set, bits = [];
        if ('weather' in s || 'ship' in s || 'moon' in s || 'surfaced' in s || 'dawn' in s || 'lampOn' in s) bits.push(`window: ${window_(game.state.scene)}`);
        if ('hum' in s) bits.push(`gauge: ${gauge(s.hum)}`);
        if ('strain' in s) bits.push(`cable load: ${load(s.strain)}`);
        if (bits.length) out.push(`  [${bits.join('. ')}]`);
      }
      if (e.type === 'nightEnd') out.push(`\n=== End of night ${e.night} ===`);
      if (e.type === 'ending') out.push(`\n=== ${e.title} ===\n\n${e.epilogue.map(p => wrap(p)).join('\n\n')}\n\n(That is the end. "notebook" now shows your words beside the real ones.)`);
    }
    // a new shape is announced as it is drawn, after the line it is in
    return out.join('\n');
  }

  function asks() {
    const v = game.view(), p = v.prompt;
    if (p.kind === 'end') return '';
    if (p.kind === 'advance') return '\n[next] to go on.';
    const can = [v.canSing ? `sing <shape numbers> [low|middle|high] [?]` : '', p.want === 'restart' ? 'restart' : '', p.want === 'tear' ? 'tear <n>' : '',
      v.winch.available ? `winch ${[...v.winch.items.filter(i => i !== v.winch.item), ...(v.winch.item ? ['up'] : [])].join('|')}` : '', v.winch.available && v.winch.item === 'lamp' ? `lamp ${v.winch.lampOn ? 'off' : 'on'}` : '',
      `wait (${p.wait.toLowerCase()})`, v.hintsLeft ? `wire (ask Anders; he has ${['', 'one more thing', 'two more things', 'three more things'][v.hintsLeft]} to say about what is wanted now)` : ''].filter(Boolean);
    return `\n${v.clock}. ${p.note}\nYou can: ${can.join(', ')}. Also: look <n>, ${v.canTurn ? 'turn <n>, ' : ''}gloss <n> <words>, notebook, history, desk, log, help.`;
  }

  const drawing = id => `Shape #${num(id)}: ${describe(id)}.\n${ascii(id)}`;
  const help = v => `You are alone at a desk, at night, on a rock in the sea. A pen draws what an underwater microphone hears.
What it hears is made of shapes. Work out what they mean. Nobody will tell you, and nothing will say if you are right.
  next                 go on to the next line or song
  go                   go on until something is wanted of you
  sing 3 1 high ?      send shapes in that order. Height on the paper: low, middle (if you say nothing) or high.
                       A trailing ? leaves the line running out flat, unfinished. One to six shapes; a shape may repeat.
  look <n>             see a shape drawn, and described
  tear <n>             tear a shape off the strip into your notebook
${v.canTurn ? '  turn <n>             turn the paper over against the lamp and see what is there\n' : ''}  gloss <n> <words>    pencil your own words under a shape ("gloss 3" alone rubs them out)
  notebook             every shape you have, with your words
  history [count]      past lines on the strip     replay <line number>
  desk                 what is in front of you
${v.winch.items.length ? `  winch ${v.winch.items.join('|')}|up     put something down on the winch, or wind it in\n${v.winch.items.includes('lamp') ? '  lamp on|off          the lamp\'s switch, when it is down\n' : ''}` : ''}${v.canRestart ? '  restart              swing the starting handle\n' : ''}  wire                 ask Anders on the mainland for a nudge
  wait                 let time pass; at the end of a night, this ends it
  log                  the pages of Tove's log you have found`;

  function run(line) {
    const [cmd = '', ...args] = line.trim().split(/\s+/), c = cmd.toLowerCase(), v = game.view();
    const act = a => { const e = game.dispatch(a); return e.length ? render(e) + '\n' + asks() : null; };
    const idle = why => why + '\n' + asks();
    const shape = () => byNum(String(args[0] ?? '').replace('#', ''));
    const noShape = () => idle(`You have no shape with that number. You have ${v.shapes.length ? `1 to ${v.shapes.length}` : 'none yet'}.`);
    switch (c) {
      case '': return `${v.title ? `Night ${v.night}, ${v.clock}. ${v.title}.` : 'Undersong. A chair, a desk, a window with the sea in it. Type help for what you can do.'}\n${asks()}`;
      case 'help': return help(v) + '\n' + asks();
      case 'next': case 'n': return v.prompt.kind === 'advance' ? act({ type: 'advance' }) : idle(v.prompt.kind === 'end' ? 'It is over.' : 'Nothing goes on until you do something.');
      case 'go': {
        if (v.prompt.kind !== 'advance') return idle(v.prompt.kind === 'end' ? 'It is over.' : 'Nothing goes on until you do something.');
        const ev = []; while (game.state.prompt.kind === 'advance') { const e = game.dispatch({ type: 'advance' }); ev.push(render(e)); if (e.some(x => x.type === 'nightEnd')) break; }
        return ev.join('\n') + '\n' + asks();
      }
      case 'sing': case 's': {
        if (!v.canSing) return idle(v.prompt.kind === 'end' ? 'It is over.' : v.prompt.kind === 'advance' ? 'Not yet. There is more on the strip to come first.' : 'Not just yet.');
        let register = 'mid', open = false; const words = [];
        for (const a of args.join(' ').replace(/\?/g, ' ? ').replace(/,/g, ' ').split(/\s+/).filter(Boolean)) {
          if (a === '?' || a === '~') open = true; else if (Object.hasOwn(REG, a.toLowerCase())) register = REG[a.toLowerCase()];
          else { const id = byNum(a.replace('#', '')); if (!id) return idle(`"${a}" is not a shape you have, or a height. For example: sing 1 3 low ?`); words.push(id); }
        }
        if (!words.length) return idle('Sing which shapes? For example: sing 1 3');
        if (words.length > 6) return idle('Six shapes is as many as the keyer will send at once.');
        return act({ type: 'sing', sentence: { words, register, open } });
      }
      case 'look': case 'l': { const id = shape(); return id ? drawing(id) : noShape(); }
      case 'tear': { const id = shape(); if (!id) return noShape(); if (v.shapes.find(s => s.id === id).torn) return idle(`Shape #${num(id)} is already in your notebook.`); const r = act({ type: 'tear', shape: id }); return `You tear off shape #${num(id)} and keep it.` + (r ? '\n' + r : ''); }
      case 'turn': {
        const id = shape(); if (!id) return noShape();
        if (!v.canTurn) return act({ type: 'turn', shape: id }) || idle('Nothing shows.');
        const count = v.shapes.length, r = game.dispatch({ type: 'turn', shape: id });
        const s = game.view().shapes, o = s.length > count ? s.at(-1).id : flip(id);
        return `You turn shape #${num(id)} over against the lamp. The ink shows through, upside down.\nWhat you see is ${s.length > count ? `a new shape. Call it #${num(o)}. You can send it.` : `a shape you already have: #${num(o)}.`}\n${drawing(o)}`
          + (r.some(e => e.type !== 'newShape') ? '\n' + render(r.filter(e => e.type !== 'newShape')) + '\n' + asks() : '');
      }
      case 'gloss': case 'g': { const id = shape(); if (!id) return noShape(); const t = args.slice(1).join(' '), r = act({ type: 'gloss', shape: id, text: t }); return (t ? `In pencil, under shape #${num(id)}: ${game.view().shapes.find(s => s.id === id).gloss}` : `You rub out what was under shape #${num(id)}.`) + (r ? '\n' + r : ''); }
      case 'notebook': case 'shapes': {
        if (v.ending) return v.ending.glosses.filter(g => g.met).map(g => `#${num(g.id)}  yours: ${g.yours || '(nothing)'}   |   real: ${g.real}`).join('\n');
        return v.shapes.length ? v.shapes.map(s => `#${num(s.id)}  ${describe(s.id)}${s.turned ? `  [turned over: #${num(flip(s.id))}]` : ''}${s.heard ? '' : '  [never heard, only seen through the paper]'}\n      your words: ${s.gloss || '(none)'}`).join('\n') : 'Empty.';
      }
      case 'history': { const k = Math.max(1, Math.min(200, Number(args[0]) || 25)); return v.history.slice(-k).map(h => `${String(h.id).padStart(4)}. night ${h.night} ${h.clock}  ${{ deep: 'it  ', you: 'you ', tape: 'tape' }[h.from]}  ${({ low: 'low   ', mid: 'middle', high: 'high  ' })[h.sentence.register]}  ${strip(h.sentence)}`).join('\n') || 'The strip is blank.'; }
      case 'replay': { const h = v.history.find(x => x.id === Number(args[0])); return h ? `${h.from === 'you' ? 'You' : 'It'}, ${EDGE[h.sentence.register]}:  ${strip(h.sentence)}\n` + h.sentence.words.map(w => drawing(w)).join('\n') : 'No line with that number. See history.'; }
      case 'desk': case 'window': case 'sounder': case 'status':
        return `Night ${v.night}, ${v.clock}.\nWindow: ${window_(v.scene)}.\nSounder: ${sounder(v.echoes)}.\nGauge: ${gauge(v.scene.hum)}.\nCable load: ${load(v.scene.strain)}.${v.winch.items.length ? `\nWinch: ${v.winch.item ? `${v.winch.item} lowered${v.winch.item === 'lamp' ? (v.winch.lampOn ? ', lit' : ', switched off') : ''}` : 'wound in'}; on the hooks: ${v.winch.items.join(', ')}.` : ''}\n${asks()}`;
      case 'winch': { if (args[0] === 'lamp' && ['on', 'off'].includes(args[1])) return run(`lamp ${args[1]}`);
        const said = args.map(a => a.toLowerCase()).filter(a => !['the', 'down', 'iron', 'of', 'lower', 'a'].includes(a)), i = said[0] || '';
        if (!i) return idle(v.winch.items.length ? `Put what down? On the hooks: ${v.winch.items.join(', ')}.` : 'There is nothing to put on the winch.');
        const item = ['up', 'raise', 'none', 'in'].includes(i) ? null : ['crate', 'herring', 'fish', 'box'].includes(i) ? 'herring' : i; // it is a crate, and it is of herring
        if (item === v.winch.item && v.winch.available) return idle(item ? 'It is already down there.' : 'The winch is wound in already.'); return (v.winch.available && (item === null || v.winch.items.includes(item)) && act({ type: 'winch', item })) || idle('The winch cannot do that just now.'); }
      case 'lamp': return (['on', 'off'].includes(args[0]) && act({ type: 'lamp', on: args[0] === 'on' })) || idle('The switch does nothing just now. The lamp has to be down on the winch, and the switch is either on or off.');
      case 'restart': return act({ type: 'restartGenerator' }) || idle('The generator does not need you.');
      case 'wire': case 'hint': return act({ type: 'hint' }) || idle(v.prompt.kind === 'advance' ? 'Anders is still busy with the last thing. There is more to come first.' : 'Anders has said all he has to say about this.');
      case 'wait': return act({ type: 'wait' }) || idle('Use next to go on.');
      case 'log': return v.logPages.length ? v.logPages.map(p => `[${p.title}]\n${wrap(p.lines.join('\n'), '    ')}${(p.shapes || []).map(s => `\n    (drawn beside it:  ${s.words.map(mark).join('  ')}   and in her writing: "${s.note}")`).join('')}`).join('\n\n') : 'No pages yet.';
      default: return idle(`There is no "${cmd}" on this desk. Type help.`);
    }
  }
  // the other side of the same piece of paper, once the player has looked at it
  const flip = id => MIRROR(id);
  return { run, asks };
}
import { mirror as MIRROR } from '../src/core/lexicon.js';

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [name, ...rest] = process.argv.slice(2);
  if (!name || !/^[\w-]{1,60}$/.test(name)) { console.log('usage: node tools/play.mjs <saveName> [command]   (letters, digits, - and _ in the name)'); process.exit(1); }
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'saves'), file = path.join(dir, name + '.json');
  mkdirSync(dir, { recursive: true });
  const game = createGame(existsSync(file) ? readFileSync(file, 'utf8') : null);
  console.log(createHarness(game).run(rest.join(' ').replaceAll('C:/Program Files/Git/', '/')));   // Git Bash rewrites a lone slash; put it back
  writeFileSync(file + '.tmp', JSON.stringify(game.state)); renameSync(file + '.tmp', file);
}
