// Makes dist/undersong.html: one file with everything in it, which opens by double-click and runs in a sandboxed frame.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), at = f => path.join(root, f);
const common = { bundle: true, minify: true, write: false, legalComments: 'none', logLevel: 'warning', target: ['chrome100', 'firefox102', 'safari15.4'] };
const [js, css] = await Promise.all([
  build({ ...common, entryPoints: [at('src/ui/main.js')], format: 'iife', charset: 'utf8' }),
  build({ ...common, entryPoints: [at('src/ui/style.css')], loader: { '.woff2': 'dataurl' } }),
]);
const fonts = readdirSync(at('src/ui/fonts')).filter(f => f.endsWith('.txt')).map(f => readFileSync(at('src/ui/fonts/' + f), 'utf8').trim()).join('\n\n');
const once = (html, from, to) => { if (html.split(from).length !== 2) throw new Error(`index.html should hold this once: ${from}`); return html.split(from).join(to); };

let html = readFileSync(at('index.html'), 'utf8');
html = once(html, '<link rel="stylesheet" href="./src/ui/style.css">', `<style>${css.outputFiles[0].text.replace(/<\/style/gi, '<\\/style').trim()}</style>`);
html = once(html, '<script type="module" src="./src/ui/main.js"></script>', `<script>${js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--').trim()}</script>`);
html = html.trimEnd() + `\n<!--\nThe typefaces in this file are used under the SIL Open Font License.\n\n${fonts.replace(/--+/g, '- -')}\n-->\n`;
const left = html.replace(/<!--[\s\S]*-->\s*$/, '').match(/(?:src|href)="(?!data:)[^"]+"|url\((?!["']?(?:data:|#|%23))[^)]{0,60}\)/g);
if (left) throw new Error('not self-contained: ' + left.join(', '));
mkdirSync(at('dist'), { recursive: true });
writeFileSync(at('dist/undersong.html'), html);
console.log(`dist/undersong.html  ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB`);
