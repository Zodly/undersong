// Words for what a contour looks like, and an ASCII drawing of it. Never what it means.
// The harness and the UI's aria text both use this, so a player who cannot see the paper gets what the paper shows.
import { WORDS, pitchAt } from './lexicon.js';

const level = y => (y > .5 ? 'high' : y < -.5 ? 'low' : 'the middle line');
const span = d => (d < .25 ? 'quickly' : d > .45 ? 'slowly' : '');

export function describe(id) {
  if (id === '~') return 'a long flat line along the middle, thinning out: an unfinished breath';
  const w = WORDS[id], p = w.pts, out = [];
  const gaps = p.filter(q => !q).length;
  if (gaps) {
    const parts = [[]];
    for (const q of p) q ? parts.at(-1).push(q) : parts.push([]);
    return `${parts.length} separate flat strokes: ` + parts.map(s => level(s[0][1])).join(', ');
  }
  if (w.trill) return p[0][1] < p.at(-1)[1]
    ? 'one long wavering line, climbing steadily from low to high'
    : 'one long wavering line, falling steadily from high to low';
  out.push(`starts ${p[0][1] === 0 ? 'on the middle line' : level(p[0][1])}`);
  for (let i = 1; i < p.length; i++) {
    const [t0, a] = p[i - 1], [t1, b] = p[i], d = t1 - t0;
    if (Math.abs(a - b) < .05) out.push(`runs flat ${d > .45 ? 'for a good while' : 'for a little'}`);
    else if (d < .06) out.push(`steps straight ${b > a ? 'up' : 'down'} to ${level(b)}`);
    else {
      const verb = b > a ? (w.curve ? 'swells up' : 'climbs') : (w.curve ? 'rolls down' : 'falls');
      out.push([verb, span(d), 'to', level(b)].filter(Boolean).join(' '));
    }
  }
  return out.join(', ');
}

export function ascii(id, width = 44, height = 9) {
  const grid = Array.from({ length: height }, () => Array(width).fill(' '));
  const mid = (height - 1) / 2;
  for (let x = 0; x < width; x += 2) grid[mid][x] = '.';
  const row = v => Math.max(0, Math.min(height - 1, Math.round(mid - v * mid)));
  let last = null;
  for (let x = 0; x < width; x++) {
    const t = x / (width - 1);
    const v = id === '~' ? 0 : pitchAt(WORDS[id], t);
    if (v == null) { last = null; continue; }
    const r = row(v);
    if (last != null) for (let k = Math.min(last, r) + 1; k < Math.max(last, r); k++) grid[k][x] = '#';
    grid[r][x] = '#';
    last = r;
  }
  return grid.map(l => '|' + l.join('') + '|').join('\n');
}
