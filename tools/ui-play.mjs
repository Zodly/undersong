// The real page, played through pictures. One headless browser per name; it stays open between commands, and the game goes on in it.
//   node tools/ui-play.mjs <name> shot              a picture of what is on the screen
//   node tools/ui-play.mjs <name> click <x> <y>     press there (in picture pixels)
//   node tools/ui-play.mjs <name> move <x> <y>      only point there
//   node tools/ui-play.mjs <name> drag <x> <y> <x2> <y2>
//   node tools/ui-play.mjs <name> type "text"       type into whatever has the cursor
//   node tools/ui-play.mjs <name> key <K>           Enter, Escape, Space, Backspace, a, Control+Enter ...
//   node tools/ui-play.mjs <name> wait <ms>         let some time pass (at most 60000)
//   node tools/ui-play.mjs <name> scroll <dy> [x y] turn the wheel, there or where the pointer is
//   node tools/ui-play.mjs <name> start [w h]       optional: a window of another size (1280 by 720 otherwise)
//   node tools/ui-play.mjs <name> stop              close this browser, and forget its game
// Every command prints the path of a new picture in shots/ui-<name>/ and nothing else. It plays dist/undersong.html (node tools/build.mjs makes it).
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe', root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), page0 = pathToFileURL(path.join(root, 'dist', 'undersong.html')).href;
const [name, cmd, ...args] = process.argv.slice(2), COMMANDS = ['shot', 'click', 'move', 'drag', 'type', 'key', 'wait', 'scroll', 'start', 'stop'];
const fail = t => { console.error(t); process.exit(1); };
if (!name || !/^[\w-]+$/.test(name) || !COMMANDS.includes(cmd)) fail(`usage: node tools/ui-play.mjs <name> ${COMMANDS.join('|')} ...`);
const num = (i, what) => { const v = Number(args[i]); if (args[i] === undefined || !Number.isFinite(v)) fail(`${cmd} needs ${what}`); return v; };
const dir = path.join(root, 'shots', 'ui-' + name), home = path.join(os.tmpdir(), 'undersong-ui-' + name), card = home + '.json', nap = ms => new Promise(r => setTimeout(r, ms));
let at = existsSync(card) ? JSON.parse(readFileSync(card, 'utf8')) : null;
const keep = () => writeFileSync(card, JSON.stringify(at));

async function begin(w, h) {
  if (!existsSync(path.join(root, 'dist', 'undersong.html'))) fail('there is no dist/undersong.html yet: node tools/build.mjs');
  const port = await new Promise(r => { const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const child = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${home}`, `--window-size=${w},${h}`, '--mute-audio', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-extensions', page0], { detached: true, stdio: 'ignore', windowsHide: true });
  child.unref(); at = { port, pid: child.pid, x: w / 2, y: h / 2 }; keep();
  const browser = await join(60); if (!browser) fail('the browser did not start');
  const page = await tab(browser), cdp = await page.context().newCDPSession(page), { windowId } = await cdp.send('Browser.getWindowForTarget'), inner = await page.evaluate(() => [innerWidth, innerHeight]);
  if (inner[0] !== w || inner[1] !== h) await cdp.send('Browser.setWindowBounds', { windowId, bounds: { width: w + w - inner[0], height: h + h - inner[1] } });   // the picture is the page and nothing round it
  await nap(1800); return browser;
}
async function join(tries) { for (let i = 0; i < tries; i++) { try { return await chromium.connectOverCDP(`http://127.0.0.1:${at.port}`, { timeout: 4000 }); } catch { await nap(200); } } return null; }
async function tab(browser) { for (let i = 0; i < 50; i++) { const p = browser.contexts()[0]?.pages().find(q => q.url().startsWith('file:')); if (p) { await p.waitForLoadState(); return p; } await nap(100); } fail('the page is gone; use stop and begin again'); }

if (cmd === 'stop') {
  const b = at && await join(2);
  if (b) { try { await (await b.newBrowserCDPSession()).send('Browser.close'); } catch { /* it has gone */ } }
  for (let i = 0; i < 20; i++) { await nap(200); try { rmSync(home, { recursive: true, force: true }); break; } catch { /* still letting go of its files */ } }
  rmSync(card, { force: true }); console.log('stopped'); process.exit(0);
}
let browser = at && await join(3);
if (browser && cmd === 'start') fail('already running; stop it first');
if (!browser) browser = await begin(cmd === 'start' && args[0] ? num(0, 'a width') : 1280, cmd === 'start' && args[1] ? num(1, 'a height') : 720);
const page = await tab(browser), spot = (x, y) => { at.x = x; at.y = y; keep(); };
if (cmd === 'click') { const x = num(0, 'x and y'), y = num(1, 'x and y'); await page.mouse.move(x, y); await page.mouse.down(); await nap(40); await page.mouse.up(); spot(x, y); await nap(500); }
if (cmd === 'move') { const x = num(0, 'x and y'), y = num(1, 'x and y'); await page.mouse.move(x, y); spot(x, y); await nap(300); }
if (cmd === 'drag') { const [x, y, a, b] = [0, 1, 2, 3].map(i => num(i, 'two places')); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(a, b, { steps: 14 }); await page.mouse.up(); spot(a, b); await nap(500); }
if (cmd === 'type') { await page.keyboard.type(args.join(' '), { delay: 25 }); await nap(300); }
if (cmd === 'key') { try { await page.keyboard.press(args[0] || ''); } catch { fail(`no such key: ${args[0]}`); } await nap(500); }
if (cmd === 'wait') await nap(Math.min(60000, Math.max(0, num(0, 'milliseconds'))));
if (cmd === 'scroll') { const dy = num(0, 'a distance'); if (args[2]) spot(num(1, 'x'), num(2, 'y')); await page.mouse.move(at.x, at.y); await page.mouse.wheel(0, dy); await nap(500); }
mkdirSync(dir, { recursive: true });
const n = readdirSync(dir).reduce((m, f) => Math.max(m, parseInt(f, 10) || 0), 0) + 1, file = path.join(dir, String(n).padStart(4, '0') + '.png');
await page.screenshot({ path: file }); console.log(file); process.exit(0);
