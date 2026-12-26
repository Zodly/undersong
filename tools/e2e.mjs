// Plays dist/undersong.html in headless Chrome, through the interface a player has, and fails on any error.
//   node tools/e2e.mjs            everything
//   node tools/e2e.mjs play       one of: play, keyboard, reload, sizes, desk, window, lessons, mishaps, places, sandbox, endings
// The page's clock is run fast for the long play; nothing else about it is changed. The answers come from test/solver.js. SPEED=1 in the environment plays it at its own pace, TRACE=1 says where it is, PAGE=<file> plays another build.
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BEATS } from '../src/core/script.js';
import { line } from '../src/core/grammar.js';
import { WORDS, ROOTS, mirror } from '../src/core/lexicon.js';
import { describe } from '../src/core/describe.js';
import { ANSWERS } from '../test/solver.js';
import { createGame } from '../src/core/game.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), shots = path.join(root, 'shots');
const file = process.env.PAGE || path.join(root, 'dist', 'undersong.html'), url = pathToFileURL(file).href;
mkdirSync(shots, { recursive: true });
const only = process.argv[2], wants = k => !only || only === k;
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--autoplay-policy=user-gesture-required', '--use-angle=d3d11'] });
const problems = [], passed = [];
const check = (ok, what) => { if (ok) passed.push(what); else { problems.push(what); console.log('FAILED  ' + what); } return ok; };
const assert = (ok, what) => { if (!ok) throw new Error(what); };

// ---------------------------------------------------------------- a page, watched
async function open({ width = 1280, height = 720, speed = 1, save, reduced = false, name = 'page', to = url } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: reduced ? 'reduce' : 'no-preference' }), page = await ctx.newPage();
  page.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader|GL Driver Message/i.test(m.text())) check(false, `${name}: console ${m.type()}: ${m.text()}`); });
  page.on('pageerror', e => check(false, `${name}: page error: ${e.stack || e}`));
  page.on('request', r => { if (/^https?:/.test(r.url())) check(false, `${name}: asked the network for ${r.url()}`); });
  if (speed !== 1) await page.addInitScript(k => {
    const now = performance.now.bind(performance), raf = requestAnimationFrame.bind(window), st = setTimeout.bind(window);
    performance.now = () => now() * k; window.requestAnimationFrame = f => raf(t => f(t * k)); window.setTimeout = (f, ms = 0, ...a) => st(f, ms / k, ...a);
  }, speed);
  if (save) await page.addInitScript(s => { if (!localStorage.getItem('undersong.save')) for (const [k, v] of Object.entries(s)) localStorage.setItem('undersong.' + k, JSON.stringify(v)); }, save);
  await page.goto(to); await page.waitForSelector('.screen.title');
  return page;
}
const shot = (page, name) => page.screenshot({ path: path.join(shots, `play-${name}.png`) });
const peek = page => page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('undersong.save') || 'null'), q = x => document.querySelector(x), vis = e => !!e && !!e.offsetParent;
  return { beat: s?.state.beat, step: s?.state.step, prompt: s?.state.prompt, ending: s?.state.ending, shapes: s?.state.shapes, order: s?.state.order, winch: s?.state.world.winch, lampOn: s?.state.world.lampOn, night: s?.shown.night, queue: s?.queue.length,
    screen: q('.screen')?.className || null, book: vis(q('.book')), go: q('.tt-go').textContent, goes: !q('.tt-go').disabled, at: (r => [r.left + r.width / 2, r.top + r.height / 2])(q('.tt-go').getBoundingClientRect()), turning: !!q('.turn-stage'), wait: vis(q('.tt-wait')) };
});
const byShape = (kind, id) => ({ slip: `.notebook .slip-use[aria-label^="Put on the keyer: ${describe(id)}."]`, turn: `.notebook .slip-turn[aria-label="Turn over: ${describe(id)}"]` })[kind];

// ---------------------------------------------------------------- nothing may give a word away
const IDS = Object.keys(WORDS).filter(w => !['ME', 'NO'].includes(w)), GLOSSES = ROOTS.flatMap(r => [r.gloss, r.oppGloss]).filter(g => g.includes(','));
const leaks = page => page.evaluate(({ ids, glosses }) => {
  const seen = [document.body.innerText, document.title];
  for (const e of document.querySelectorAll('*')) { if (/^(SCRIPT|STYLE)$/.test(e.tagName)) continue; for (const a of e.attributes) if (!['style', 'd', 'src', 'href'].includes(a.name)) seen.push(`${a.name}=${a.value}`); if (e.value && typeof e.value === 'string') seen.push(e.value); }
  const all = seen.join('\n'), low = all.toLowerCase(); // ids are all capitals; a word written in capitals by anybody else is suspicious too
  return [...ids.filter(w => new RegExp(`\\b${w}\\b`).test(all)), ...glosses.filter(g => low.includes(g))];
}, { ids: IDS, glosses: GLOSSES });

/** The game as it stands at the first `kind` of prompt in a beat, made into a save. */
async function savedAt(beat, kind = 'reply', change) {
  const { move } = await import('../test/solver.js'), g = createGame(); let n = 0; while (BEATS[g.state.beat].id !== beat || g.state.prompt.kind !== kind) { if (++n > 900) throw new Error(`never came to ${beat}`); move(g); } if (change) change(g);
  const v = g.view(); return { save: { state: g.state, queue: [], shown: { scene: v.scene, echoes: v.echoes, clock: v.clock, night: v.night, title: v.title }, talk: [{ who: 'anders', text: 'There is a form for this.' }], final: null, ended: false } };
}
const says = page => page.locator('.tt-roll').innerText();

// ---------------------------------------------------------------- a player who knows the answers
async function keepShape(page, id) {
  if (await page.locator(byShape('slip', id)).count()) return;
  const found = await page.evaluate(d => { const b = [...document.querySelectorAll('.strip-key')].reverse().find(x => x.getAttribute('aria-label').includes(`: ${d}.`)); if (!b) return null; b.focus({ preventScroll: true }); return true; }, describe(id));
  if (found) { await page.waitForTimeout(150); await page.keyboard.press('Enter'); }
  else { // it has gone off the paper: cut it out of an old song, or turn over its other side
    const s = await peek(page); if (process.env.TRACE) console.log(BEATS[s.beat]?.id, s.step, s.prompt?.kind, s.prompt?.want || '', s.queue, s.go, s.goes, s.screen || '', s.book);
    if (s.shapes[id]) { await page.click('.tab-songs'); const cut = page.locator(`.song-piece[aria-label="Tear off: ${describe(id)}"]`).first(); const nights = await page.locator('.nights button').count();
      for (let n = 0; n < Math.max(1, nights) && !(await cut.count()); n++) { if (nights) await page.locator('.nights button').nth(n).click(); for (let y = 0; y < 60 && !(await cut.count()); y++) { await page.evaluate(k => { document.querySelector('.book-body').scrollTop = k * 300; }, y); await page.waitForTimeout(40); } } await cut.click(); await page.keyboard.press('Escape'); }
    else { await keepShape(page, mirror(id)); await page.waitForTimeout(250); await page.locator(byShape('turn', mirror(id))).click(); }
  }
  await page.locator(byShape('slip', id)).waitFor({ timeout: 15000 });
  await page.waitForFunction(() => !document.querySelector('.turn-stage') && !document.querySelector('.slip-flying'), null, { timeout: 15000 });
}
async function sing(page, text) {
  const s = line(text);
  for (const w of new Set(s.words)) await keepShape(page, w);
  for (const w of s.words) await page.locator(byShape('slip', w)).click();
  await page.click(`.reg-${s.register}`); if (s.open) await page.click('.key-open');
  await page.click('.btn-send');
}
const WINCH = { n2_lamp: 'lamp', n3_bell: 'bell', n4_hunger: 'herring', n5_warm: 'lamp' };
async function answer(page, s, last) {
  const p = s.prompt, b = BEATS[s.beat];
  if (s.ending) return last?.after ? sing(page, last.after) : page.click('.tt-wait');
  if (p.free) return page.click('.tt-wait');
  if (p.want === 'tear') return keepShape(page, s.order.find(id => !s.shapes[id].torn));
  if (p.want === 'winch') { if (s.winch) { await page.click(`.hook-${s.winch}`); return; } return page.click(`.hook-${WINCH[b.id]}`); }
  if (p.want === 'lamp') return page.click(s.winch === 'lamp' ? '.switch' : '.hook-lamp');
  if (p.want === 'restart') return page.click('.restart');
  if (b.id === 'n7_question') return last?.sings ? sing(page, last.sings) : page.click('.tt-wait');
  return sing(page, ANSWERS[b.steps[s.step].reply?.id] ?? ANSWERS[b.id]);
}
const PENCIL = { ME: 'I / it', COME: 'rising?', SOUND: 'here', YOU: 'me?', GO: 'leaving', LIGHT: 'the lamp', ABOVE: 'up top', BELOW: 'deep', YES: 'yes', KIN: 'its own', SMALL: 'little', HARD: 'iron', HOLD: 'hanging on' };

/** Goes on until `until(state)`; `see(state)` is called whenever the player is being waited for. */
async function play(page, { until = () => false, see, last, say = {} } = {}) {
  let still = 0, sameAt = '', tries = 0; const extra = { ...say };
  for (;;) {
    const s = await peek(page); if (process.env.TRACE) console.log(BEATS[s.beat]?.id, s.step, s.prompt?.kind, s.prompt?.want || '', s.queue, s.go, s.goes, s.screen || '', s.book);
    if (until(s)) return s;
    if (s.screen) {
      if (/title|settings/.test(s.screen)) return s;
      if (see) await see(s); if (/final/.test(s.screen)) return s; await page.locator('.screen .btn-key').last().click(); await page.waitForTimeout(60); continue;
    }
    if (s.book) { if (see) await see(s); for (let i = 0; i < 12 && (await peek(page)).book; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(60); } check(!(await peek(page)).book, 'Space puts a page down when it has been read'); continue; }
    if (s.goes) { if (s.go === 'Continue' && see) await see(s); await page.mouse.click(...s.at); await page.waitForTimeout(12); still = 0; continue; }
    if (s.turning || s.prompt?.kind === 'advance' || s.queue) { if (++still > 1500) throw new Error(`stuck: ${JSON.stringify({ ...s, shapes: 0, order: 0 })}`); await page.waitForTimeout(20); continue; }
    if (s.prompt?.kind === 'reply' || s.prompt?.kind === 'act') {
      still = 0; const key = `${s.beat}.${s.step}.${s.winch}.${s.lampOn}.${s.ending?.id}`; tries = key === sameAt ? tries + 1 : 0; sameAt = key;
      if (tries > 9) throw new Error(`no way on at ${BEATS[s.beat].id}: ${JSON.stringify(s.prompt)}`);
      if (see) await see(s);
      const b = BEATS[s.beat].id; if (extra[b]?.length) { await sing(page, extra[b].shift()); tries = 0; } else await answer(page, s, last);
      await page.waitForTimeout(30); continue;
    }
    if (++still > 1500) throw new Error('stuck: ' + JSON.stringify({ ...s, shapes: 0, order: 0 })); await page.waitForTimeout(20);
  }
}
/** What a paper label lies across that it should not: slips, pencil, hooks, or the shapes on the keys and the recorder's middle band. */
const covered = page => page.evaluate(() => { const t = document.querySelector('.tape'); if (!t || !t.offsetParent) return []; const a = t.getBoundingClientRect(), out = [];
  for (const e of document.querySelectorAll('.slip, .hook-item, .hook-name, .switch, .regs, .keyer-keys button, .rail-word canvas, .nb-tab, .tt-go')) { if (!e.offsetParent) continue; const b = e.getBoundingClientRect(); if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 3 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3) out.push(`${t.className} on ${e.className || e.parentElement.className}`); }
  if (a.right > innerWidth || a.left < 0) out.push(`${t.className} off the side`); return out; });
const begin = async page => { await page.locator('.title [data-first]').click(); };

// ---------------------------------------------------------------- the parts
const parts = {
  // Seven nights at 1280 by 720, with some free talk on the way, to the end.
  async play() {
    const page = await open({ speed: +process.env.SPEED || 7, name: 'play' }), lies = new Map(), moved = new Set(), taken = new Set(), pencilled = new Set(), leaked = new Set(); let looks = 0;
    await page.waitForTimeout(2200); await shot(page, '0-title');
    await page.locator('.title-keys button', { hasText: 'Settings' }).click(); await page.waitForTimeout(100); await shot(page, '0-settings'); await page.keyboard.press('Escape');
    check(!(await page.locator('.settings').count()), 'Escape closes the settings');
    await begin(page);
    const see = async s => {
      for (const [k, at] of await page.locator('.notebook .slip').evaluateAll(a => a.map(e => [e.querySelector('.slip-gloss').getAttribute('aria-label'), `${e.offsetLeft},${e.offsetTop},${e.offsetWidth}`]))) { if (lies.has(k) && lies.get(k) !== at) moved.add(`${k}: ${lies.get(k)} to ${at}`); lies.set(k, at); }
      const b = BEATS[s.beat]?.id, over = s.screen && /final/.test(s.screen);
      if (!over) { for (const l of await leaks(page)) leaked.add(l); looks++; }
      const at = s.screen ? `${/nightcard/.test(s.screen) ? 'card' : /ending/.test(s.screen) ? 'ending' : 'final'}-${s.night}` : s.book ? `log-${b}` : s.prompt?.kind === 'reply' || s.prompt?.kind === 'act' ? b : null;
      const said = await page.evaluate(() => [...document.querySelectorAll(".tt-roll .line")].slice(-4).map(e => e.innerText).join(" ")), sight = /small boat with one lamp comes/.test(said) ? 'boat' : /floor drops an inch/.test(said) ? 'cable' : /ore carrier/i.test(said) ? 'carrier' : '';
      if (sight && !taken.has(sight)) { taken.add(sight); await page.waitForTimeout(1500); await shot(page, `night-${s.night}-sight-${sight}`); }
      if (at && !taken.has(at) && (s.screen || s.book || b.startsWith('n'))) { taken.add(at); await page.waitForTimeout(s.screen || s.book ? 700 : 350); await shot(page, `night-${s.night}-${at}`); }
      if (!s.screen && !s.book && s.prompt?.kind === 'reply') for (const [id, t] of Object.entries(PENCIL)) if (!pencilled.has(id) && await page.locator(byShape('slip', id)).count()) {
        pencilled.add(id); await page.locator(`.notebook .slip-gloss[aria-label="Your meaning for the shape: ${describe(id)}"]`).fill(t); await page.keyboard.press('Enter');
      }
      if (b === 'n1_talk') check(!(await page.locator('.slip-turn:visible').count()), 'on the first night there is nothing to turn paper over with');
    };
    await play(page, { see, last: { sings: '^SMALL KIN SILENT', after: 'KIN' }, say: { n1_talk: ['ME SOUND', 'YOU ~'], n2_talk: ['LIGHT BELOW ~', 'DARK ABOVE'], n3_talk: ['_BIG HARD STRANGER ABOVE'], n4_talk: ['YOU BIG KIN', 'ME HUNGER'], n6_talk: ['YOU HOLD'], n7_orders: ['ME STRANGER', '^ME SILENT'] } });
    const s = await peek(page); check(s.ending?.id === 'truth' && s.ending.done, 'the whole game can be played to an ending');
    check(lies.size > 15 && !moved.size, `no slip ever moved in the notebook, of ${lies.size}${moved.size ? ': ' + [...moved].slice(0, 3).join(' | ') : ''}`);
    check(!leaked.size, `no word was given away in ${looks} looks${leaked.size ? ': ' + [...leaked].join(' | ') : ''}`);
    check((await page.locator('.final .pair').count()) === 12 && /kin, one of mine/.test(await page.locator('.final').innerText()), 'the last page sets both meanings side by side');
    await page.evaluate(() => { document.querySelector('.screen').scrollTop = 1e5; }); await page.waitForTimeout(100); await shot(page, 'final-foot');
    check(await page.evaluate(() => JSON.parse(localStorage.getItem('undersong.save')).state.ending.heard.length) === 3, 'three things could be said after the last answer'); await page.locator('.final .btn-key').click(); await page.waitForSelector('.screen.title'); await page.waitForTimeout(1600); await shot(page, 'title-after');
    await page.click('text=Sit the last hour again');
    await play(page, { until: x => x.prompt?.kind === 'reply' && BEATS[x.beat].id === 'n7_question' && !x.queue }); const again = await play(page, { last: { sings: 'ME STRANGER' }, until: x => /ending/.test(x.screen || '') });
    check(again.ending?.id === 'confession', 'the last hour can be sat again, to another end'); await page.waitForTimeout(700); await shot(page, 'ending-confession');
    await page.context().close();
  },

  // The first night with the keyboard and nothing else, at its own speed.
  async keyboard() {
    const page = await open({ name: 'keyboard' }), press = (...k) => k.reduce((p, x) => p.then(() => page.keyboard.press(x)), Promise.resolve());
    const focus = () => page.evaluate(() => { const e = document.activeElement; return `${e.className} | ${e.getAttribute('aria-label') || e.textContent.slice(0, 40)}`; });
    const tabTo = async (re, max = 90) => { for (let i = 0; i < max; i++) { if (re.test(await focus())) return; await press('Tab'); } throw new Error(`Tab never reached ${re}; at ${await focus()}`); };
    let stop = false; await page.exposeFunction('mouseUsed', () => { stop = true; }); await page.evaluate(() => addEventListener('pointerdown', () => window.mouseUsed()));
    await press('Enter'); await page.waitForSelector('.nightcard'); await page.waitForTimeout(300); await press('Enter');
    const slip = id => new RegExp(`slip-use \\| Put on the keyer: ${describe(id)}\\.`), t0 = Date.now(); let sent = 0, torn = false;
    for (;;) {
      if (Date.now() - t0 > 420000) throw new Error('the first night took too long by keyboard');
      const s = await peek(page);
      if (s.night === 2 || /nightcard/.test(s.screen || '') && s.beat > 3) break;
      if (s.screen) { await press('Enter'); await page.waitForTimeout(200); continue; }
      if (s.book) { await press('Escape'); await page.waitForTimeout(100); continue; }
      if (s.goes) { await press((await page.evaluate(() => document.activeElement === document.body)) ? "Space" : "c"); await page.waitForTimeout(500); continue; }
      if (s.queue || !s.prompt || s.prompt.kind === 'advance') { await page.waitForTimeout(100); continue; }
      const keep = async id => { if (await page.locator(byShape('slip', id)).count()) return; await press('p', 'End'); for (let i = 0; i < 60 && !(await focus()).includes(`: ${describe(id)}.`); i++) await press('ArrowLeft'); await press('Enter'); await page.locator(byShape('slip', id)).waitFor(); await page.waitForTimeout(1000); torn = true; };
      if (s.prompt.want === 'tear') { await keep('SOUND'); continue; }
      if (s.prompt.free) { if (!sent++) { await keep('COME'); await tabTo(slip('COME')); await press('Enter', '1', 'o', 'Control+Enter'); await page.waitForTimeout(400); continue; } await tabTo(/tt-wait/); await press('Enter'); await page.waitForTimeout(300); continue; }
      const t = line(ANSWERS[BEATS[s.beat].id]); for (const w of t.words) { await keep(w); await tabTo(slip(w)); await press('Enter'); }
      await press('Control+Enter'); await page.waitForTimeout(400);
    }
    check(torn && !stop, `the first night can be played with the keyboard alone (${Math.round((Date.now() - t0) / 1000)} s at real speed, skipping)`);
    await shot(page, 'keyboard-night-2'); await page.context().close();
  },

  // Reloaded in the middle of a night, in the middle of a song.
  async reload() {
    let page = await open({ speed: 6, name: 'reload' }); await begin(page);
    await play(page, { until: s => s.beat >= 5 && s.go === 'Skip' && s.queue > 1 });
    await page.evaluate(() => dispatchEvent(new Event('pagehide')));
    const raw = await page.evaluate(() => localStorage.getItem('undersong.save')), was = JSON.parse(raw), ctx = page.context();
    const names = await page.locator('.notebook .slip-use').evaluateAll(a => a.map(x => x.getAttribute('aria-label')));
    await page.reload(); await page.waitForSelector('.screen.title');
    check(/Go back to night 2/.test(await page.locator('.title').innerText()), 'the title offers the night that was left');
    const saved = JSON.parse(await page.evaluate(() => localStorage.getItem('undersong.save')));
    check(saved.state.beat === was.state.beat && saved.queue.length === was.queue.length, 'what had not been shown yet is kept');
    await begin(page); await page.waitForTimeout(500);
    check(JSON.stringify(await page.locator('.notebook .slip-use').evaluateAll(a => a.map(x => x.getAttribute('aria-label')))) === JSON.stringify(names), 'the notebook is as it was');
    check(await page.locator('.tt-roll .line').count() > 0, 'the last things said are still on the teletype');
    const s = await play(page, { until: x => x.beat > was.state.beat + 1 }); check(s.beat > was.state.beat, 'and the night goes on from there'); await shot(page, 'after-reload'); await ctx.close();
    // a save that makes no sense must not stop anybody
    page = await open({ name: 'broken save', save: { save: { state: { version: 1 }, nonsense: true } } }); check(/Take the watch/.test(await page.locator('.title').innerText()), 'a broken save is set aside'); await page.context().close();
  },

  // Narrow windows.
  async sizes() {
    const g = createGame(); const { move } = await import('../test/solver.js'); while (BEATS[g.state.beat].id !== 'n4_name' || g.state.prompt.kind !== 'reply') move(g);
    for (const [i, id] of ['ME', 'BIG', 'SOFT', 'KIN', 'SMALL', 'SOUND', 'HARD'].entries()) g.dispatch({ type: 'gloss', shape: id, text: ['I', 'big?', 'soft', 'mine', 'little', 'here', 'iron'][i] });
    const v = g.view(), save = { save: { state: g.state, queue: [], shown: { scene: v.scene, echoes: v.echoes, clock: v.clock, night: v.night, title: v.title }, talk: [{ who: 'anders', text: 'There is a form for this.' }, { who: 'narration', text: 'Then it draws two short ones, about something else, and stops.' }], final: null, ended: false } };
    for (const [width, height] of [[400, 860], [720, 1100], [1280, 720], [1920, 1080], [1024, 768]]) {
      const page = await open({ width, height, save, name: `${width} wide` }), wide = async where => { const o = await page.evaluate(() => { const w = innerWidth; return { over: document.documentElement.scrollWidth - w, cut: [...document.querySelectorAll('button,h1,h2,select')].filter(e => { const r = e.getBoundingClientRect(); return e.offsetParent && !e.closest('.strip-keys') && r.width && (r.right > w + 1 || r.left < -1); }).map(e => e.textContent || e.className) }; }); check(o.over <= 0 && !o.cut.length, `${width} wide, ${where}: nothing runs off the side${o.cut.length ? ' ' + o.cut : ''}`); };
      await page.waitForTimeout(9000); await wide('title'); await shot(page, `${width}-title`); await begin(page); await page.waitForTimeout(1500); await wide('desk'); await page.screenshot({ path: path.join(shots, `play-${width}-desk.png`), fullPage: true });
      for (const t of ['songs', 'log', 'open']) { await page.click(`.nb-tabs .tab-${t}`); await page.waitForTimeout(350); await wide(t); if (t === 'songs') check(await page.evaluate(() => document.querySelector('.page-top').getBoundingClientRect().top - document.querySelector('.book-body').getBoundingClientRect().top < 2), `${width} wide: no song shows above the nights`); if (t !== 'open' || width < 800) await shot(page, `${width}-${t}`); await page.keyboard.press('Escape'); }
      await page.click('.nb-tabs .tab-songs'); const again = page.locator('.song-play').last(); await again.click(); await page.waitForTimeout(250); const on = await again.innerText(); await again.click(); await page.waitForTimeout(250);
      check(on === 'Stop' && await again.innerText() === 'Play', `${width} wide: an old song can be played over and stopped`); await page.keyboard.press('Escape');
      if (width < 1180) { // the shapes are at the keys
        const small = await page.evaluate(() => [...document.querySelectorAll('.keyer button, .keyer .reg, .tt-bar button, .pick-gloss, .gear, .strip-again')].filter(e => e.offsetParent).map(e => [e.className, e.getBoundingClientRect()]).filter(([, r]) => r.height < 43.5 || r.width < 43.5).map(([c, r]) => `${c} ${r.width.toFixed(0)}x${r.height.toFixed(0)}`)); check(!small.length, `${width} wide: everything at the keys can be touched${small.length ? ': ' + small.slice(0, 5) : ''}`);
        await page.locator('.keyer').scrollIntoViewIfNeeded(); for (const w of ['SMALL', 'KIN']) { await keepShape(page, w); await page.locator(`.pick[aria-label^="Add to your song: ${describe(w)}."]`).click(); } await page.locator('.pick-gloss').fill('family'); check(await page.locator('.rail-word').count() === 2 && await page.locator('.notebook .slip-gloss').evaluateAll(a => a.some(x => x.value === 'family')), `${width} wide: shapes can be picked and pencilled at the keys`); await page.waitForTimeout(500); await shot(page, `${width}-picked`); await page.click('.btn-send');
      } else await sing(page, 'SMALL KIN');
      await page.waitForTimeout(3500); const s = await peek(page); check(BEATS[s.beat].id === 'n4_name' && s.prompt.kind === 'advance', `${width} wide: a song can be composed and sent`); await wide('singing'); await page.context().close();
    }
  },

  // Everything the notebook can hold lies open at once, the words are never cut through, and the paper is kept clean.
  async desk() {
    const g = createGame(), { move } = await import('../test/solver.js'); while (BEATS[g.state.beat].id !== 'n2_talk' || g.state.prompt.kind !== 'reply') move(g);
    const bundle = n => { const s = JSON.parse(JSON.stringify(g.state)); if (n) { s.order = Object.keys(WORDS).slice(0, n); s.shapes = Object.fromEntries(s.order.map(id => [id, { heard: true, torn: true, turned: false, gloss: 'some words', sung: true }])); }
      const v = createGame(s).view(), talk = Array.from({ length: 9 }, (_, i) => ({ who: ['narration', 'anders', 'you', 'tove'][i % 4], text: 'The strip hangs over the edge of the desk and moves a little in the draught, as if somebody had just let go of it. '.repeat(1 + i % 2).trim() })); return { save: { state: s, queue: [], shown: { scene: v.scene, echoes: v.echoes, clock: v.clock, night: v.night, title: v.title }, talk, final: null, ended: false } }; };
    for (const [n, width, height] of [[3, 1280, 720], [12, 1280, 720], [24, 1280, 720], [24, 1200, 720], [24, 1366, 768], [24, 1920, 1080]]) {
      const page = await open({ width, height, save: bundle(n), name: `${n} shapes` }); await begin(page); await page.waitForTimeout(1300);
      const r = await page.evaluate(() => { const p = document.querySelector('.nb-page'), box = p.getBoundingClientRect(), all = [...p.querySelectorAll('.slip')].map(s => ({ s: s.getBoundingClientRect(), use: s.querySelector('.slip-use').getBoundingClientRect(), turn: s.querySelector('.slip-turn').getBoundingClientRect(), g: s.querySelector('.slip-gloss').getBoundingClientRect() }));
        const hit = (r, c) => !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest(c);
        return { n: all.length, scrolls: p.scrollHeight - p.clientHeight, out: all.filter(a => a.s.bottom > box.bottom + 1 || a.s.right > box.right + 1).length, w: Math.min(...all.map(a => a.use.width)), turnW: Math.min(...all.map(a => a.turn.width)), h: Math.min(...all.map(a => a.use.height)), hits: all.every(a => hit(a.g, '.slip-gloss') && hit(a.turn, '.slip-turn')), page: document.querySelector('.undersong').scrollHeight - innerHeight }; });
      check(r.n === n && r.scrolls <= 0 && !r.out && r.hits && r.h >= 38 && r.turnW >= 20 && r.page <= 0, `${n} shapes at ${width} by ${height} all lie on the page (${r.w} by ${r.h})${r.scrolls > 0 || r.page > 0 || r.out ? ' ' + JSON.stringify(r) : ''}`);
      await shot(page, `desk-${n}-${width}`);
      if (n === 3) { await page.click('.strip-older'); await page.waitForTimeout(700); check(await page.locator('.strip-latest').isVisible(), 'the paper can be pulled back'); await page.click('.strip-latest'); await page.waitForTimeout(700); check(!(await page.locator('.strip-latest').isVisible()), 'and let go again'); }
      const cut = await page.evaluate(async () => { // every line of the sheet is either whole or not there, at any height it is rolled to
        const roll = document.querySelector('.tt-roll'), bad = []; let least = 99;
        for (let y = roll.scrollHeight; y >= 0; y -= 13) { roll.scrollTop = y; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); const R = roll.getBoundingClientRect(), m = roll.style.clipPath.match(/[\d.]+(?=px)/g) || [0], T = R.top + +m[0], B = R.bottom - (m[2] ?? m[0]); let whole = 0;
          for (const p of roll.querySelectorAll('.line')) { const t = p.querySelector('.tt-text'), lh = parseFloat(getComputedStyle(p).lineHeight), a = p.getBoundingClientRect(), end = a.bottom - parseFloat(getComputedStyle(p).paddingBottom), from = a.top + parseFloat(getComputedStyle(p).paddingTop) + (p.querySelector('.tt-who')?.offsetHeight || 0); if (!t) continue;
            for (let l = from; l < end - 2; l += lh) { if (l < T - 2 && l + lh > T + 2) bad.push(['top', y]); if (l < B - 2 && l + lh > B + 2) bad.push(['foot', y]); if (l >= T - 2 && l + lh <= B + 2) whole++; } }
          least = Math.min(least, whole); }
        return { bad: bad.length, first: bad[0], least }; });
      check(!cut.bad, `${width} by ${height}: no line of words is cut through${cut.bad ? ' ' + JSON.stringify(cut) : ''}`); if (n === 24) check(cut.least >= 7, `${width} by ${height}: at least seven lines can be read at once (${cut.least})`);
      await page.context().close();
    }
  },

  // The window: looked out of on purpose, and growing by itself when there is something to see.
  async window() {
    const g = createGame(); g.dispatch({ type: 'advance' }); const v = g.view(), base = { weather: 'clear', ship: null, moon: .5, ice: .3, lampDepth: null, lampOn: false, hum: .6, dawn: 0, surfaced: 0, strain: .3 };
    const all = BEATS.flatMap(b => b.steps), words = f => all.find(x => x.who === 'narration' && x.text && x.scene && f(x.scene)).text;   // what the scene itself says at such a moment
    const TEXT = { freighter: words(s => s.ship?.x > .3 && s.ship.x < .7 && !s.ship.tow), storm: words(s => s.weather === 'storm'), dark: words(s => s.hum === 0), back: words(s => s.surfaced), tow: words(s => s.ship?.tow), dawn: words(s => s.dawn >= .4) }, wide = p => p.locator('.window-frame.is-wide').count();
    for (const [what, set] of Object.entries({ freighter: { ship: { kind: 'freighter', x: .5 } }, storm: { weather: 'storm' }, dark: { hum: 0 }, back: { surfaced: 1 }, tow: { ship: { kind: 'freighter', x: .5, engine: false, tow: { kind: 'boat', x: .76 } } }, dawn: { dawn: .45, weather: 'cloud' } })) {
      const text = TEXT[what], save = { save: { state: g.state, queue: [{ type: 'scene', set }, { type: 'text', who: 'narration', text }], shown: { scene: base, echoes: v.echoes, clock: v.clock, night: 3, title: 'A look' }, talk: [], final: null, ended: false } };
      const page = await open({ save, name: `window ${what}`, reduced: what === 'dawn' }); await begin(page); await page.waitForTimeout(3000);
      check(await wide(page) && await page.locator('.look-said').innerText() === text, `the window grows by itself: ${what}`); await shot(page, `look-${what}`);
      await page.keyboard.press('Space'); await page.waitForTimeout(1100); check(!(await wide(page)) && (await page.locator('.tt-roll').innerText()).includes(text), `and one key ends it, with the words on the teletype: ${what}`);
      if (what === 'freighter') {
        await page.mouse.click(300, 90); await page.waitForTimeout(900); check(await wide(page) && await page.evaluate(() => innerWidth - document.querySelector('.window-frame canvas').getBoundingClientRect().width) < 1, 'pressing the glass fills the room with the window'); check(!(await page.locator('.look-said').isVisible()), 'and nothing is said about it that the scene does not say');
        await page.mouse.click(300, 300); await page.waitForTimeout(900); check(!(await wide(page)), 'pressing it again comes back'); await page.keyboard.press('w'); await page.waitForTimeout(900); check(await wide(page), 'so does the W key'); await page.keyboard.press('Escape'); await page.waitForTimeout(900); check(!(await wide(page)) && !(await page.evaluate(() => document.querySelector('.desk').inert)), 'and Escape comes back to a desk that works');
      }
      await page.context().close();
    }
  },

  // The first ten minutes: one label at a time, where it is needed, gone when it has been used.
  async lessons() {
    const page = await open({ name: 'lessons', speed: 4 }), tape = () => page.evaluate(() => { const t = document.querySelectorAll('.tape'); return t.length > 1 ? 'two at once' : t[0] && t[0].offsetParent ? t[0].className.replace('tape tape-', '') : ''; }), seen = [], covers = new Set(); await begin(page);
    const note = async () => { const t = await tape(); if (t && seen.at(-1) !== t) seen.push(t); for (const c of await covered(page)) covers.add(c); };
    const first = await play(page, { until: s => !s.queue && s.prompt?.want === 'tear', see: note }); await page.waitForTimeout(300); await note(); check(first.prompt.want === 'tear' && seen.at(-1) === 'tear', 'the paper says that it tears when it is time to tear it');
    await keepShape(page, 'ME'); await play(page, { until: s => !s.queue && s.prompt?.kind === 'reply', see: note }); await page.waitForTimeout(300); await note(); check(/Your turn/.test(await page.locator('.keyer-state').innerText()) && seen.at(-1) === 'pick', 'the keys say whose turn it is, and what to press');
    check(await page.locator('.btn-send').isDisabled() && /Nothing to send/.test(await page.locator('.btn-send').getAttribute('title')), 'Send says why it does nothing'); await page.locator(byShape('slip', 'ME')).click(); await page.waitForTimeout(200); await note(); await page.click('.btn-send'); await page.waitForTimeout(100);
    const why = await page.locator('.keyer-state').innerText(); check(why && !/Your turn/.test(why), `while something is happening the keys say what: ${why}`);
    await play(page, { until: s => !s.queue && s.prompt?.kind === 'reply', see: note }); await page.waitForTimeout(300); await note(); await page.locator(byShape('slip', 'ME')).click(); await page.waitForTimeout(200); await note();
    check(!covers.size, `no label lies on what it speaks of${covers.size ? ': ' + [...covers].join(', ') : ''}`);
    check(['go', 'tear', 'gloss', 'pick', 'send', 'more', 'height'].every(k => seen.includes(k)) && !seen.includes('two at once'), 'the labels came one at a time: ' + seen.join(', '));
    await page.click('text=Clear'); await play(page, { until: s => seen.includes('songs') || s.night === 2, see: note, say: { n1_talk: ['ME'] } }); await note(); check(seen.includes('songs'), 'in passing, on the first night, the player is told about the Songs page');
    await page.click('.nb-tabs .tab-songs'); await page.waitForTimeout(100); await page.keyboard.press('Escape'); await page.waitForTimeout(100); check((await tape()) !== 'songs', 'and not once it has been opened');
    await page.locator('.notebook .slip-gloss').first().fill('it'); await page.waitForTimeout(100); check((await tape()) !== 'gloss', 'and go when they have been used'); await page.context().close();
  },

  // Where things lie: slips, pencil, songs, labels, the instruments and the handle.
  async places() {
    let page = await open({ save: await savedAt('n2_talk'), name: 'places' }); await begin(page); await page.waitForTimeout(900);
    const lie = () => page.locator('.notebook .slip').evaluateAll(a => Object.fromEntries(a.map(e => [e.querySelector('.slip-gloss').getAttribute('aria-label'), [e.offsetLeft, e.offsetTop]]))), key = id => `Your meaning for the shape: ${describe(id)}`;
    let was = await lie(), same = true; for (const id of ['BELOW', 'YES', 'GO', 'COME']) { await keepShape(page, id); await page.waitForTimeout(100); const now = await lie(); for (const k in was) if (String(was[k]) !== String(now[k])) same = false; was = now; } check(same, 'a new slip moves none of the others');
    if (await page.locator(byShape('turn', 'BELOW')).count()) { await page.locator(byShape('turn', 'BELOW')).click(); await page.waitForFunction(() => document.querySelector('.turn-stage')); await page.waitForFunction(() => !document.querySelector('.turn-stage')); }
    const now = await lie(); check(now[key('ABOVE')] && now[key('ABOVE')][1] === now[key('BELOW')][1] && Math.abs(now[key('ABOVE')][0] - now[key('BELOW')][0]) < 100, 'the other side is laid beside the first');
    check(!(await page.locator(byShape('turn', 'BELOW')).isVisible()), 'and a slip with both its sides out has no key left to press by mistake');
    await page.evaluate(() => dispatchEvent(new Event('pagehide'))); await page.reload(); await page.waitForSelector('.title'); await begin(page); await page.waitForTimeout(900); check(JSON.stringify(await lie()) === JSON.stringify(now), 'every slip is where it was after a reload'); await page.context().close();
    // pencil
    page = await open({ save: await savedAt('n4_name', 'reply', g => { g.state.order.length = 0; for (const [i, id] of Object.keys(WORDS).entries()) { g.state.order.push(id); g.state.shapes[id] = { heard: true, torn: true, turned: i % 3 === 0, gloss: ['other/stranger', 'understandings', 'come and arrive'][i % 3], sung: true }; } }), name: 'pencil' }); await begin(page); await page.waitForTimeout(1200);
    const cut = await page.locator('.notebook .slip-gloss').evaluateAll(a => a.filter(e => e.classList.contains('is-cut') || e.scrollHeight > e.clientHeight + 2 || e.scrollWidth > e.clientWidth + 2).map(e => `${e.value} ${e.style.fontSize} ${e.scrollHeight}/${e.clientHeight}`)); check(!cut.length, `fourteen letters can be read whole on every one of 24 slips${cut.length ? ': ' + cut : ''}`);
    const long = page.locator('.notebook .slip-gloss').first(); await long.fill('the one who sings, perhaps the whale itself, me'); await page.locator('.notebook .slip-gloss').nth(9).focus(); await page.waitForTimeout(60); check(await long.evaluate(e => e.classList.contains('is-cut')), 'too long a meaning is cut'); await long.hover(); await page.waitForTimeout(100); check(await long.evaluate(e => e.classList.contains('is-open') && e.scrollHeight <= e.clientHeight + 2), 'and opens out under the pointer');
    await shot(page, 'pencil-24'); for (const i of [0, 4, 8, 13]) await page.locator('.notebook .slip-use').nth(i).click(); await page.mouse.move(640, 300); await page.waitForTimeout(200); check(await page.evaluate(() => { const r = document.querySelector('.rail-paper').getBoundingClientRect(); return [...document.querySelectorAll('.rail-word')].every(e => e.getBoundingClientRect().right <= r.right - 2); }), 'four shapes lie inside the paper on the keys'); await shot(page, 'keys-4');
    // songs
    await page.click('.nb-tabs .tab-songs'); await page.waitForTimeout(400); const night = () => page.locator('.nights [aria-pressed=true]').innerText(), foot = () => page.evaluate(() => { const b = document.querySelector('.book-body'); return b.scrollHeight - b.clientHeight - b.scrollTop; });
    check(await night() === 'Night 4' && await foot() < 2 && await page.locator('.nights').isVisible() && await page.evaluate(() => document.querySelector('.nights').getBoundingClientRect().top > document.querySelector('.book-body').getBoundingClientRect().top), 'the songs open on tonight, at the newest, with the nights in sight');
    await page.locator('.nights button').nth(1).click(); await page.waitForTimeout(150); const ink = await page.locator('.nights [aria-pressed=true]').evaluate(e => { const c = getComputedStyle(e), l = s => { const [r, g, b] = s.match(/[\d.]+/g).map(Number); return (r + g + b) / 3; }; return Math.abs(l(c.color) - l(c.backgroundColor)); }); check(await night() === 'Night 2' && ink > 120, 'the night that is open can be read under the pointer');
    await page.keyboard.press('Escape'); await page.click('.nb-tabs .tab-songs'); await page.waitForTimeout(150); check(await night() === 'Night 4', 'and tonight is what opens again'); await shot(page, 'songs-tonight'); await page.context().close();
    // the panel
    page = await open({ save: await savedAt('n2_lamp', 'act'), name: 'panel', speed: 4 }); await begin(page); await page.waitForTimeout(700); check(!(await covered(page)).length, 'the label by the winch does not lie on the lamp: ' + await covered(page)); await shot(page, 'panel-label'); await page.click('.hook-lamp');
    await play(page, { until: s => s.prompt?.want === 'lamp' && !s.queue && s.lampOn }); await page.waitForTimeout(300); check(await page.evaluate(() => { const p = document.querySelector('.desk-tools').getBoundingClientRect(), s = document.querySelector('.switch'), r = document.createRange(); r.selectNodeContents(s); const b = r.getBoundingClientRect(); return b.width > 20 && b.right <= p.right - 4 && b.left >= p.left && b.bottom <= p.bottom; }) && !(await covered(page)).length, 'the lamp and its switch are inside the panel, and nothing lies on them'); await shot(page, 'panel-switch'); await page.context().close();
    // the handle
    page = await open({ save: await savedAt('n6_fail', 'act'), name: 'handle' }); await begin(page); await page.waitForTimeout(700); const b = await page.locator('.crank svg').boundingBox(), k = Math.min(b.width / 164, b.height / 176), x = b.x + b.width / 2, y = b.y + b.height / 2 - 6 * k;
    await page.mouse.move(x, y + 60 * k); await page.mouse.down(); for (let i = 0; i <= 6; i++) await page.mouse.move(x + 60 * k * Math.cos(Math.PI / 2 + i * .26), y + 60 * k * Math.sin(Math.PI / 2 + i * .26)); await shot(page, 'handle'); await page.mouse.up(); await page.waitForTimeout(300); check(!/coughs/.test(await says(page)), 'a quarter turn of the handle starts nothing');
    await page.waitForTimeout(700); await page.mouse.move(x, y + 60 * k); await page.mouse.down(); for (let i = 0; i <= 26; i++) await page.mouse.move(x + 60 * k * Math.cos(Math.PI / 2 + i * .26), y + 60 * k * Math.sin(Math.PI / 2 + i * .26)); await page.mouse.up(); await page.waitForTimeout(1500); check(/You get the hatch up/.test(await says(page)) && await page.locator('.restart').isVisible(), 'once round does, and the handle stays in its socket');
    await play(page, { until: s => s.prompt?.want === 'restart' && !s.queue && !s.goes }); await page.waitForSelector('.restart:not(:disabled)'); await page.locator('.restart').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(1500); check((await peek(page)).prompt?.want !== 'restart', 'a key swings it too'); await page.context().close();
    // the dotted line and the words on the empty paper
    page = await open({ save: await savedAt('n4_name'), name: 'open line' }); await begin(page); await page.waitForTimeout(700); await page.click('.key-open'); await page.waitForTimeout(300); check(await page.evaluate(() => { const a = document.querySelector('.rail-note').getBoundingClientRect(), b = document.querySelector('.rail-breath').getBoundingClientRect(), y = (b.top + b.bottom) / 2; return a.height > 10 && (a.bottom < y - 3 || a.top > y + 3); }), 'the dotted line does not run through the words'); await page.context().close();
  },

  // Things that go wrong around a game: impatience, two windows, reloads, a damaged save.
  async mishaps() {
    const wait = ms => new Promise(r => setTimeout(r, ms)), read = page => page.evaluate(() => JSON.parse(localStorage.getItem('undersong.save')));
    // everything torn off before anybody has said that it can be
    let page = await open({ speed: 5, name: 'eager' }); await begin(page); const eager = async () => { for (let i = 0; i < 6; i++) { const left = await page.evaluate(() => { const b = [...document.querySelectorAll('.strip-key')].reverse().find(x => /Tear off\.$/.test(x.getAttribute('aria-label'))); if (b) b.click(); return !!b; }); if (!left) break; } };
    let ok = false; try { const s = await play(page, { until: x => x.beat >= 2 || (x.prompt?.want === 'tear' && !x.queue && x.order.every(id => x.shapes[id].torn) && !x.goes), see: eager }); ok = s.beat >= 2; if (!ok) { await page.locator('.notebook .slip-gloss').first().fill('me'); await page.waitForTimeout(400); ok = (await peek(page)).goes; check(ok, 'writing under a slip moves the story on when it should'); } } catch (e) { console.log(String(e).slice(0, 200)); } check(ok, 'somebody who tears everything off at once is not stuck'); await page.context().close();

    // the first press during a song marks the key, the second loses the rest
    const songSave = async () => { const s = await savedAt('n4_name'); s.save.queue = [{ type: 'song', from: 'deep', sentence: line('BIG KIN HOLD SMALL KIN'), id: 9001 }, { type: 'text', who: 'narration', text: 'It is quiet again.' }]; return s; };
    page = await open({ save: await songSave(), name: 'patience' }); await begin(page); await page.waitForTimeout(1300); const busy = () => page.locator('.keyer-state').innerText(); await page.keyboard.press('Space'); await page.waitForTimeout(700);
    check(/pen is moving/.test(await busy()) && /again/.test(await page.locator('.tt-go').innerText()), 'one press does not cut a song off, and the key says what a second would do'); await page.keyboard.press('Space'); await page.waitForTimeout(300); check(!/pen is moving/.test(await busy()), 'a second press does'); await page.context().close();
    page = await open({ save: await songSave(), name: 'over it' }); await begin(page); await page.waitForTimeout(1200); await page.locator('.notebook .slip-use').first().click(); check(await page.locator('text=Hear it first').isDisabled(), 'nothing can be played over what is being sung'); await page.keyboard.press('h'); await page.waitForTimeout(500); check(/pen is moving/.test(await busy()), 'and the key for it does nothing either'); await page.context().close();

    // two windows on one notebook
    page = await open({ save: await savedAt('n1_talk'), name: 'first window' }); await begin(page); await page.waitForTimeout(600); const b = await page.context().newPage(); await b.goto(url); await b.waitForSelector('.title'); await b.click('.title [data-first]'); await b.waitForTimeout(900);
    check(/another window/.test(await page.locator('.screen').innerText()), 'the older window puts its pen down'); await shot(page, 'other-window'); await b.locator('.notebook .slip-gloss').first().fill('new'); await b.waitForTimeout(800); await page.close({ runBeforeUnload: false }); check(Object.values((await read(b)).state.shapes).some(s => s.gloss === 'new'), 'and closing it takes nothing away');
    await b.evaluate(() => { const s = JSON.parse(localStorage.getItem('undersong.save')); s.by = 'somebody'; localStorage.setItem('undersong.save', JSON.stringify(s)); }); await b.locator('.notebook .slip-gloss').first().fill('old'); await b.waitForTimeout(800); check(!Object.values((await read(b)).state.shapes).some(s => s.gloss === 'old') && await b.locator('.elsewhere').count(), 'nor does a window that was never told'); await b.click('.elsewhere .btn-key'); await b.waitForSelector('.title'); await b.click('.title [data-first]'); await b.waitForTimeout(500); check(await b.locator('.notebook .slip').count() > 0, 'it can be taken back'); await b.context().close();

    // beginning again
    page = await open({ save: await savedAt('n4_name'), name: 'again' }); await page.locator('.title-keys button', { hasText: 'Begin again' }).dblclick(); await page.waitForTimeout(200); check((await read(page)).state.night === 4 && await page.locator('.title').count(), 'a double click does not throw the old game away'); await page.reload(); await page.waitForSelector('.title'); await page.locator('.title-keys button', { hasText: 'Begin again' }).click(); check(await page.evaluate(() => document.activeElement.textContent) === 'Keep it', 'and keeping it is what is in hand');
    await page.waitForTimeout(800); await page.locator('.title-keys button', { hasText: 'Begin again' }).click(); await page.waitForTimeout(400); check(await page.evaluate(() => JSON.parse(localStorage.getItem('undersong.previous')).state.night) === 4, 'the old one is put by when a new one is begun');
    // reloads: a line that was half written, and the card of a night
    await page.waitForSelector('.nightcard'); await page.reload(); await page.waitForSelector('.title'); await begin(page); await page.waitForTimeout(300); check(await page.locator('.nightcard').count(), 'the card of a night is still there after a reload'); await page.locator('.nightcard .btn-key').click(); await page.waitForTimeout(1900); check(/Station Skarv/.test(await says(page)), 'the first line is being written'); await page.reload(); await page.waitForSelector('.title'); await begin(page); await page.waitForTimeout(1500);
    check((await page.locator('.tt-roll .line-narration').count()) === 1, 'a line cut short by a reload is written once'); await page.context().close();

    // Escape, from wherever the focus is
    page = await open({ save: await savedAt('n4_name'), name: 'escape' }); const drop = () => page.evaluate(() => document.activeElement.blur());
    const settings = page.locator('.title-keys button', { hasText: 'Settings' }); await settings.click(); await page.click('.set-keys summary'); await page.waitForTimeout(100); const box = await page.locator('.settings .card').boundingBox(); check(box.y >= 0 && box.y + box.height <= 720, `the settings fit, keys and all (${Math.round(box.height)})`); await shot(page, 'settings-keys');
    for (let i = 0; i < 14; i++) await page.keyboard.press('Shift+Tab'); check(await page.evaluate(() => !!document.activeElement.closest('.settings')), 'Tab stays in the settings'); await drop(); await page.keyboard.press('Escape'); check(!(await page.locator('.settings').count()) && !(await page.evaluate(() => document.querySelector('.title').inert)), 'Escape shuts the settings with the focus lost');
    await settings.click(); await page.click('.settings h1'); await page.keyboard.press('Escape'); check(!(await page.locator('.settings').count()), 'and after a click on the heading'); await begin(page); await page.waitForTimeout(700); await page.click('.gear'); await drop(); await page.keyboard.press('Escape'); check(!(await page.locator('.settings').count()), 'and on the desk');
    const book = () => page.locator('.book').isVisible(); await page.keyboard.press('n'); await page.mouse.click(760, 40); await page.keyboard.press('Escape'); check(!(await book()), 'Escape shuts the notebook after a click on nothing'); await page.keyboard.press('n'); await page.locator('.slip-find:not(:disabled)').first().click(); await page.click('text=Show all songs'); await page.keyboard.press('Escape'); check(!(await book()), 'and after all the songs are shown again');
    await sing(page, 'SMALL'); await page.click('.nb-tabs .tab-songs'); await page.locator('.song-play').first().focus(); await page.evaluate(() => { document.querySelector('.book-body').scrollTop = 0; }); const n = await page.locator('.song').count(); await page.waitForFunction(k => document.querySelectorAll('.song').length > k, n, { timeout: 20000 }); check(await page.evaluate(() => document.querySelector('.book-body').scrollTop === 0 && !!document.activeElement.closest('.song-play')), 'a song that arrives while the old ones are read moves nothing'); await page.keyboard.press('Escape'); check(!(await book()), 'and Escape still works'); await page.context().close();

    // a page of the log is always put in the hand, whatever was open
    const paged = await savedAt('n4_name'); paged.save.queue = [{ type: 'text', who: 'narration', text: 'One moment more.' }, { type: 'text', who: 'log', text: 'x', title: 'April, second year', page: 'building' }]; page = await open({ save: paged, name: 'page' }); await begin(page); await page.waitForTimeout(200); await page.keyboard.press('n'); await page.waitForTimeout(3500); check(await page.locator('.book-body.page-shapes').count(), 'the notebook stays where it was'); await page.keyboard.press('Escape'); await page.waitForTimeout(700); check(await page.locator('.page-log .log-down').isVisible(), 'and the page is put in the hand when it is closed'); await page.context().close();

    // looking away at once
    const storm = await savedAt('n5_storm'); storm.save.shown.scene.weather = 'clear'; storm.save.queue = [{ type: 'scene', set: { weather: 'storm' } }, { type: 'text', who: 'narration', text: 'It comes in from the north-west with no introduction.' }]; page = await open({ save: storm, name: 'away' }); await begin(page); await page.waitForSelector('.look:not([hidden])'); await page.waitForTimeout(120); await page.keyboard.press('Escape'); await page.waitForTimeout(900); check(/north-west/.test(await says(page)), 'looking away at once goes straight on'); await page.context().close();

    // damaged saves
    for (const [what, f] of Object.entries({ 'no world': s => { s.shown = {}; }, 'a hole in the queue': s => { s.queue = [null]; }, 'a hole in the talk': s => { s.talk = [null]; }, 'an unknown shape': s => { s.queue = [{ type: 'song', from: 'deep', sentence: { words: ['BOAT'], register: 'mid' } }]; }, 'a step too far': s => { s.state.step = BEATS[s.state.beat].steps.length; } })) {
      const s = await savedAt('n4_name'); f(s.save); page = await open({ save: s, name: what }); await page.locator('.title [data-first]').click(); await page.waitForTimeout(500); check(await page.locator('.nightcard').count(), `a save with ${what} is set aside, and the watch can be taken`); await page.context().close();
    }
    // saves from before the script was rearranged: gone back to the top of the scene with everything the player had
    for (const [k, state] of Object.entries(JSON.parse(readFileSync(path.join(root, 'test', 'saves-v2.json'), 'utf8')))) {
      const scene = { weather: 'clear', moon: .5, ice: .3, hum: .6, dawn: 0, ...state.scene }, kept = Object.values(state.shapes).filter(s => s.torn).length; page = await open({ save: { save: { state, queue: [{ type: 'text', who: 'narration', text: 'Half said.' }], shown: { scene, echoes: Object.values(state.echoes), clock: '23:00', night: state.night, title: state.title }, talk: [], final: null, ended: false } }, name: `old save ${k}`, speed: 4 });
      check((await page.locator('.title').innerText()).includes(`Go back to night ${state.night}`), `an old save (${k}) is offered`); await begin(page); await page.waitForTimeout(300); const n = await page.locator('.notebook .slip').count(); await play(page, { until: s => !s.queue && ['reply', 'act'].includes(s.prompt?.kind) }); check(n === kept, `and has its shapes, and goes on (${n} of ${kept})`); await page.context().close();
    }
    // the system's wish for less movement
    page = await open({ save: { ...await savedAt('n4_name'), settings: { master: .5, song: .5, room: .5, textSpeed: 'normal', reducedMotion: false } }, reduced: true, name: 'still' }); const still = () => page.locator('.undersong.reduced').count(); check(await still(), 'less movement is honoured though settings were saved'); await page.emulateMedia({ reducedMotion: 'no-preference' }); await page.waitForTimeout(80); check(!(await still()), 'and a change is noticed'); await settings_(page); await page.click('.set-check input'); await page.keyboard.press('Escape'); check(await still(), 'and what the player says goes'); await page.context().close();
    async function settings_(p) { await p.locator('.title-keys button', { hasText: 'Settings' }).click(); }

    // a second pointer during a tear
    page = await open({ save: await savedAt('n4_name'), name: 'pointers' }); await begin(page); await page.waitForTimeout(900); const spot = await page.evaluate(() => { const b = [...document.querySelectorAll('.strip-key')].find(x => /Tear off\.$/.test(x.getAttribute('aria-label')) && x.getBoundingClientRect().left > 120); b?.focus(); const r = b?.getBoundingClientRect(); return r && [r.left + r.width / 2, r.top + r.height / 2]; }); assert(spot, 'something to tear');
    await page.evaluate(([x, y]) => { const c = document.querySelector('.strip-canvas'), f = (t, id, dy) => c.dispatchEvent(new PointerEvent(t, { pointerId: id, clientX: x, clientY: y + dy, bubbles: true, button: t === 'pointermove' ? -1 : 0 })); f('pointerdown', 11, 0); f('pointermove', 11, 20); f('pointermove', 11, 40); f('pointerdown', 12, 0); f('pointerup', 12, 0); f('pointerup', 11, 40); }, spot); await page.waitForTimeout(1500); check(!(await page.locator('.slip-flying').count()), 'no slip is left in the air by a second finger'); await page.context().close();

    // sound held up in the middle of a song
    page = await open({ save: { ...await savedAt('n4_name'), settings: { master: 1, song: 1, room: 0, textSpeed: 'normal' } }, name: 'held up' });
    await page.evaluate(() => { const to = AudioNode.prototype.connect; AudioNode.prototype.connect = function (d, ...a) { if (d === this.context.destination && !window._ear) { window._ctx = this.context; window._ear = this.context.createAnalyser(); to.call(this, window._ear); } return to.call(this, d, ...a); }; window._loud = () => { const b = new Float32Array(2048); window._ear.getFloatTimeDomainData(b); return Math.sqrt(b.reduce((s, v) => s + v * v, 0) / b.length); }; });
    await begin(page); await page.waitForTimeout(900); await page.click('.strip-again'); await page.waitForTimeout(700); const heard = await page.evaluate(() => window._loud ? window._loud() : -1); await page.evaluate(() => window._ctx.suspend()); await page.waitForFunction(() => document.querySelector('.strip-again').textContent === 'Again', null, { timeout: 15000 }); await page.waitForTimeout(300); await page.evaluate(() => window._ctx.resume()); await page.waitForTimeout(700); const after = await page.evaluate(() => window._loud()); check(heard > .004 && after < heard * .25, `a song held up in the middle does not come out later (${heard.toFixed(3)}, then ${after.toFixed(4)})`); await page.context().close(); await wait(1);
  },

  // In a frame that is allowed scripts and nothing else.
  async sandbox() {
    const host = path.join(path.dirname(file), '.frame.html'); writeFileSync(host, '<!doctype html><title>frame</title><style>body{margin:0}iframe{border:0;width:100vw;height:100vh}</style><iframe sandbox="allow-scripts" src="' + path.basename(file) + '"></iframe>');
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }), page = await ctx.newPage();
    page.on('console', m => { if (m.type() === 'error') check(false, `sandbox: console: ${m.text()}`); }); page.on('pageerror', e => check(false, `sandbox: ${e}`));
    await page.goto(pathToFileURL(host).href); const f = page.frameLocator('iframe'); await f.locator('.title').waitFor();
    check(/cannot keep your place/.test(await f.locator('.title').innerText()), 'without storage, the title says so'); await f.locator('.title [data-first]').click(); await f.locator('.nightcard .btn-key').click();
    await f.locator('.tt-go.is-lit').waitFor({ timeout: 20000 }); await f.locator('.tt-go').click(); await page.waitForTimeout(800); check(await f.locator('.tt-roll .line').count() >= 2, 'the game runs in a sandboxed frame without storage'); await ctx.close();
    const { unlinkSync } = await import('node:fs'); unlinkSync(host);
  },

  // Every ending, from the last question, through the page.
  async endings() {
    const g = createGame(); const { move, ENDING_SONGS } = await import('../test/solver.js'); while (BEATS[g.state.beat].id !== 'n7_question' || g.state.prompt.kind !== 'reply') move(g);
    const v = g.view(), save = { save: { state: g.state, queue: [], shown: { scene: v.scene, echoes: v.echoes, clock: v.clock, night: 7, title: v.title }, talk: [], final: null, ended: false } };
    for (const [id, songs] of Object.entries(ENDING_SONGS)) {
      const page = await open({ save, speed: 7, name: `ending ${id}` }); await begin(page); let mid = false;
      const s = await play(page, { last: { sings: songs[0] }, until: x => /ending/.test(x.screen || ''), see: async x => { if (x.ending && !mid && !x.screen && ['invitation', 'hold', 'leaving'].includes(id)) { if (id !== 'invitation' || await page.evaluate(() => /much bigger than its mark/.test(document.querySelector('.tt-roll').innerText))) { mid = true; await page.waitForTimeout(900); await shot(page, `ending-${id}-scene`); } } } });
      check(s.ending?.id === id, `ending through the page: ${id}`); await page.waitForTimeout(900); await shot(page, `ending-${id}`); await page.context().close();
    }
  },
};

const started = Date.now();
for (const [k, f] of Object.entries(parts)) if (wants(k)) { const t = Date.now(); try { await f(); } catch (e) { check(false, `${k}: ${e.stack || e}`); for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: path.join(shots, 'play-failed.png') }).catch(() => {}); } for (const c of browser.contexts()) await c.close().catch(() => {}); console.log(`${k}: ${((Date.now() - t) / 1000).toFixed(0)} s`); }
await browser.close();
console.log(`\n${passed.length} checks passed, ${problems.length} failed, ${Math.round((Date.now() - started) / 1000)} s`); for (const p of passed) console.log('  ok  ' + p); for (const p of problems) console.log('  NO  ' + p);
process.exit(problems.length ? 1 : 0);
