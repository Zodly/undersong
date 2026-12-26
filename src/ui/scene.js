// The view from the window of Station Skarv: sea, sky, and the few things the station owns outside.
//
//   createScene(canvas, { reducedMotion }) -> { set(partialScene, {instant}), setEchoes(list), resize(), frame(dt), destroy() }
//
// How it is made. Distances are metres and heights are true: the eye is 7.5 m over the sea, the rail stands 8 m away, the freighter
// passes at 900 m. A fragment shader works out sea and sky; every pixel first asks a baked sheet of brush strokes "which stroke am I
// part of?" and takes its colour from that stroke's place, which is what makes it paint and not a render. The station itself (rail,
// mast, winch) is painted once per size with a 2D canvas, as pigment plus how much each light reaches it, so one painting can stand
// in any weather. The window looks south: moon and dawn are both to the left, and that is where the key light always comes from.
//
// Without WebGL the same palette, layout and station are drawn with a plain 2D context, more simply and a few times a second.

// ------------------------------------------------------------------ measures
const EYE = 7.5;           // metres above the sea
const FOCAL = 1.7;         // in canvas heights
const HORIZON = 0.5;       // canvas heights from the bottom
const RAIL_Z = 8;          // the plane the station's ironwork stands in
const EYE_DECK = 2.4;      // eye above the deck
const SHIP_Z = 900, SHIP_LEN = 130;
const BACK_Z = 650, ENTRY_Z = 72;
const TAU = Math.PI * 2;

const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const css = (c, a = 1) => `rgba(${c.map(v => Math.round(clamp(v) * 255)).join(',')},${a})`;

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Where things stand for a given shape of window (x in canvas heights from the centre).
function layoutFor(aspect) {
  const wide = smooth(1, 3.2, aspect);
  const mast = 0.29 * aspect + mix(0.035, 0, wide);
  const winch = mast - mix(0.34, 0.52, wide);
  const head = winch - mix(0.17, 0.24, wide);
  return {
    aspect, mast, winch, head,
    headY: HORIZON + (3.55 - EYE_DECK) / RAIL_Z * FOCAL,
    entry: head - mix(0.1, 0.42, wide), entryZ: ENTRY_Z,
    moon: [-0.255 * aspect, 0.835],
    dawn: -0.3 * aspect,
    back: -0.255 * aspect + mix(0.2, 0.4, wide),
    orion: mix(0.06, -0.07 * aspect, wide),
    ring: -0.375 * aspect,
    lamp: [0.462 * aspect, 0.4],
    hills: mix(0.02, 0.28, wide),
    skerry: -0.43 * aspect,
  };
}

// ------------------------------------------------------------------ palette
// zenith, middle, horizon, cloud light, cloud dark, deep water, key light, ambient
const PAL = {};
for (const [k, v] of Object.entries({
  dark:   ['#0b131b', '#13202a', '#2c3e46', '#2c3b43', '#0c141b', '#0a141b', '#5c6e74', '#2b3b43'],
  clear:  ['#1a2834', '#2e4353', '#5b727c', '#9aa9a8', '#2b3b47', '#14222c', '#d8dccb', '#4e636d'],
  cloud:  ['#33404a', '#46555e', '#7d8b87', '#93a09a', '#2a353e', '#17232b', '#aab5ae', '#60727a'],
  snow:   ['#46545e', '#5c6b74', '#7b898e', '#98a4a2', '#46545d', '#24333b', '#bcc6c4', '#74858c'],
  storm:  ['#1c262d', '#2d3942', '#64757a', '#839189', '#141c22', '#101b21', '#a3b1ab', '#54666c'],
  fog:    ['#46545b', '#54636a', '#5f6e73', '#6b797c', '#4b5a61', '#33434a', '#7f8d8f', '#5d6d73'],
  first:  ['#223845', '#43646d', '#b4b394', '#8c9890', '#30444e', '#1b303a', '#b9b49a', '#587079'],
  dawn:   ['#5a7986', '#9fb0a8', '#edc79a', '#f0c4a0', '#66797f', '#33525c', '#f6d2a2', '#93a6a8'],
  dawnDull: ['#5b6b73', '#7b898c', '#a9aea6', '#b3b6ac', '#59686f', '#33474f', '#c3c0b0', '#84949a'],
})) PAL[k] = v.map(hex);
const blend = (a, b, t) => a.map((c, i) => mix3(c, b[i], t));

function paletteFor(s) {
  const lit = smooth(0, 0.75, s.moon);
  const night = { clear: blend(PAL.dark, PAL.clear, lit) };
  for (const k of ['cloud', 'snow', 'storm', 'fog']) night[k] = blend(blend(PAL.dark, PAL[k], 0.62), PAL[k], lit * 0.6 + 0.4 * s.hum);
  let p = night.clear.map(() => [0, 0, 0]);
  for (const k of WEATHERS) p = p.map((c, i) => c.map((v, j) => v + night[k][i][j] * s[k]));
  const dull = clamp(s.cloud * 0.55 + s.snow * 0.85 + s.storm * 0.9 + s.fog);
  const d1 = smooth(0, 0.45, s.dawn), d2 = smooth(0.35, 1, s.dawn);
  p = blend(p, blend(PAL.first, PAL.dawnDull, dull * 0.7), d1);
  p = blend(p, blend(PAL.dawn, PAL.dawnDull, dull), d2);
  return p;
}

const WEATHERS = ['clear', 'cloud', 'snow', 'storm', 'fog'];

// ------------------------------------------------------------------ baked sheets
// Tileable noise: R slow billow, G finer billow, B paper tooth, A ice floes (0 at the leads, high mid-floe).
function bakeNoise(N) {
  const out = new Uint8Array(N * N * 4), r = rng(41);
  const lattice = n => { const a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = r(); return a; };
  const fbm = (base, oct) => {
    const acc = new Float32Array(N * N); let amp = 1, sum = 0;
    for (let o = 0, n = base; o < oct; o++, n *= 2, amp *= 0.52) {
      const L = lattice(n); sum += amp;
      for (let y = 0; y < N; y++) {
        const fy = y / N * n, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty), a = y0 * n, b = ((y0 + 1) % n) * n;
        for (let x = 0; x < N; x++) {
          const fx = x / N * n, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % n;
          acc[y * N + x] += amp * mix(mix(L[a + x0], L[a + x1], sx), mix(L[b + x0], L[b + x1], sx), sy);
        }
      }
    }
    let lo = 1e9, hi = -1e9; for (const v of acc) { if (v < lo) lo = v; if (v > hi) hi = v; }
    return acc.map(v => (v - lo) / (hi - lo));
  };
  const a = fbm(4, 6), b = fbm(9, 5), tooth = fbm(128, 3);
  const C = 13, px = [], py = [], sz = [];
  for (let i = 0; i < C * C; i++) { px.push(r()); py.push(r()); sz.push(r()); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const gx = x / N * C + (a[i] - 0.5) * 1.1, gy = y / N * C + (b[i] - 0.5) * 1.1, cx = Math.floor(gx), cy = Math.floor(gy);
    let f1 = 9, f2 = 9, id = 0;
    for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const q = ((cy + j + C) % C) * C + ((cx + k + C) % C);
      const ex = cx + k + px[q] - gx, ey = cy + j + py[q] - gy, d = Math.sqrt(ex * ex + ey * ey);
      if (d < f1) { f2 = f1; f1 = d; id = q; } else if (d < f2) f2 = d;
    }
    out[i * 4] = a[i] * 255; out[i * 4 + 1] = b[i] * 255; out[i * 4 + 2] = tooth[i] * 255;
    out[i * 4 + 3] = clamp((f2 - f1) * (0.55 + 0.6 * sz[id])) * 255;
  }
  return out;
}

// Tileable wave slopes: many small wind waves summed. RG slope, B height.
function bakeWaves(N) {
  const r = rng(7), h = new Float32Array(N * N), sx = new Float32Array(N * N), sy = new Float32Array(N * N);
  const sin = new Float32Array(N), cos = new Float32Array(N);
  for (let i = 0; i < N; i++) { sin[i] = Math.sin(i / N * TAU); cos[i] = Math.cos(i / N * TAU); }
  for (let w = 0; w < 46; w++) {
    const k = 2 + Math.pow(r(), 1.7) * 26, th = -1.15 + (r() + r() - 1) * 1.1;
    const kx = Math.round(Math.cos(th) * k), ky = Math.round(Math.sin(th) * k), ph = (r() * N) | 0, kk = Math.hypot(kx, ky) || 1;
    const amp = 1 / Math.pow(kk, 1.25);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const q = (((kx * x + ky * y + ph) % N) + N) % N, i = y * N + x;
      h[i] += amp * sin[q]; sx[i] += amp * kx * cos[q]; sy[i] += amp * ky * cos[q];
    }
  }
  const max = a => { let m = 0; for (const v of a) m = Math.max(m, Math.abs(v)); return m; };
  const mh = max(h), ms = Math.max(max(sx), max(sy)), out = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    out[i * 4] = 127.5 + 127.5 * sx[i] / ms; out[i * 4 + 1] = 127.5 + 127.5 * sy[i] / ms; out[i * 4 + 2] = 127.5 + 127.5 * h[i] / mh; out[i * 4 + 3] = 255;
  }
  return out;
}

const makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; };

// Tileable sheet of brush strokes. RG: where in its stroke's neighbourhood this pixel looks. B: the stroke's tone. A: ridge of the bristles.
function bakeStrokes(N) {
  const r = rng(1913), A = makeCanvas(N, N), B = makeCanvas(N, N);
  const a = A.getContext('2d', { willReadFrequently: true }), b = B.getContext('2d', { willReadFrequently: true });
  a.fillStyle = '#808080'; a.fillRect(0, 0, N, N); b.fillStyle = '#808080'; b.fillRect(0, 0, N, N);
  a.lineCap = b.lineCap = 'round';
  const k = N / 1024;
  const pass = (count, len0, len1, w0, w1) => {
    for (let i = 0; i < count; i++) {
      const L = mix(len0, len1, r()) * k, w = mix(w0, w1, r()) * k, x = r() * N, y = r() * N, an = (r() - 0.5) * 0.34, bend = (r() - 0.5) * L * 0.16;
      const c = [r(), r(), 0.5 + (r() - 0.5) * 0.9].map(v => v * 255 | 0);
      const dx = Math.cos(an) * L / 2, dy = Math.sin(an) * L / 2;
      const hairs = []; for (let h = 0; h < 7; h++) hairs.push([(h / 6 - 0.5) * w * 0.92, r(), r() * 0.3, 0.7 + r() * 0.3]);
      for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
        const X = x + ox, Y = y + oy;
        if (X < -L || X > N + L || Y < -L * 0.4 - w || Y > N + L * 0.4 + w) continue;
        const path = (g, off, t0, t1) => {
          const P = t => [X + dx * (t * 2 - 1) - Math.sin(an) * off, Y + dy * (t * 2 - 1) + Math.cos(an) * off + bend * (1 - (t * 2 - 1) ** 2)];
          const p0 = P(t0), pm = P((t0 + t1) / 2), p1 = P(t1);
          g.beginPath(); g.moveTo(p0[0], p0[1]); g.quadraticCurveTo(2 * pm[0] - (p0[0] + p1[0]) / 2, 2 * pm[1] - (p0[1] + p1[1]) / 2, p1[0], p1[1]); g.stroke();
        };
        a.strokeStyle = `rgba(${c},.86)`; a.lineWidth = w * 0.86; path(a, 0, 0.05, 0.95);
        b.strokeStyle = 'rgba(112,112,112,.75)'; b.lineWidth = w; path(b, 0, 0.03, 0.97);
        for (const [off, v, t0, t1] of hairs) {
          a.strokeStyle = `rgba(${c},.9)`; a.lineWidth = w * 0.16; path(a, off, t0, t1);
          const g = 70 + v * 150 | 0; b.strokeStyle = `rgba(${g},${g},${g},.7)`; b.lineWidth = w * 0.12; path(b, off, t0, t1);
        }
      }
    }
  };
  pass(900, 130, 240, 20, 40); pass(2600, 60, 150, 9, 22); pass(1400, 26, 70, 5, 11);
  const da = a.getImageData(0, 0, N, N).data, db = b.getImageData(0, 0, N, N).data, out = new Uint8Array(N * N * 4);
  for (let i = 0; i < out.length; i += 4) { out[i] = da[i]; out[i + 1] = da[i + 1]; out[i + 2] = da[i + 2]; out[i + 3] = db[i]; }
  return out;
}

// The freighter, seen from starboard, bow to the right. Upper half pigment, lower half what shines. 130 m long, 8 px to the metre.
function paintShip() {
  const W = 1088, H = 256, M = 8, c = makeCanvas(W, H * 2), g = c.getContext('2d'), r = rng(88);
  const X = m => (m + 3) * M, Y = m => 208 - m * M;      // metres from the stern, metres above the water
  const poly = (pts, f) => { g.fillStyle = f; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))); g.closePath(); g.fill(); };
  const box = (x, y, w, h, f) => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], f);
  // hull, with sheer rising to the bow
  g.fillStyle = '#4a5a60'; g.beginPath(); g.moveTo(X(0.5), Y(-3)); g.lineTo(X(0), Y(9)); g.lineTo(X(26), Y(8.6)); g.quadraticCurveTo(X(80), Y(7.2), X(112), Y(8.8));
  g.lineTo(X(113), Y(11)); g.quadraticCurveTo(X(122), Y(11.6), X(130), Y(13)); g.quadraticCurveTo(X(125), Y(5), X(122.5), Y(-3)); g.closePath(); g.fill();
  g.save(); g.clip();
  box(0, -3, 130, 4.4, '#7a4a3c'); box(0, 1.3, 130, 0.35, '#a9aca0');
  for (let i = 0; i < 70; i++) { const x = r() * 128, y = 2 + r() * 7; g.fillStyle = r() < 0.4 ? 'rgba(130,84,64,.28)' : 'rgba(30,40,46,.2)'; g.fillRect(X(x), Y(y), 2 + r() * 3, (1 + r() * 4) * M); }
  g.restore();
  // hatches and coamings
  for (let i = 0; i < 4; i++) { box(31 + i * 20, 7.4, 17, 2.6, '#5d6c6c'); box(31 + i * 20, 10, 17, 0.5, '#7d8a86'); }
  // two deck cranes, jibs stowed
  for (const x of [49, 89]) { box(x, 8, 2.4, 11, '#8a8f80'); box(x - 0.8, 18, 4.2, 3, '#9a9d8c'); poly([[x + 2, 19.4], [x + 2, 18.4], [x + 24, 13.6], [x + 24, 14.2]], '#8a8f80'); }
  // the house, aft
  box(5, 9, 20, 5.6, '#a5aa9f'); box(6, 14.6, 17, 2.8, '#b0b4a8'); box(7, 17.4, 15.5, 2.8, '#b3b7ab'); box(7.6, 20.2, 15.2, 2.8, '#b9bdb0');
  box(4.6, 23, 20.6, 0.7, '#8b938c'); box(9, 23.6, 5.6, 5.6, '#7c5a49'); box(9, 27.2, 5.6, 0.9, '#c3c4b4');
  box(20, 23.5, 0.5, 7, '#9aa098'); box(18.6, 28.6, 3.4, 0.4, '#9aa098'); box(117, 12, 0.55, 9, '#9aa098');
  box(2, 9, 0.3, 4, '#8b938c');
  g.strokeStyle = '#8b938c'; g.lineWidth = 1.2; g.beginPath(); for (let x = 26; x < 112; x += 2) { g.moveTo(X(x), Y(7.8)); g.lineTo(X(x), Y(9.3)); } g.moveTo(X(26), Y(9.6)); g.lineTo(X(112), Y(9.6)); g.stroke();
  // what shines: accommodation windows, bridge kept dark as it should be at night, two deck floods
  g.fillStyle = '#000'; g.fillRect(0, H, W, H);
  const lit = (x, y, w, h, f) => { g.fillStyle = f; g.fillRect(X(x), H + Y(y + h), w * M, h * M); };
  for (const [y, n, x0] of [[10.2, 9, 6], [12.6, 9, 6], [15.4, 8, 7], [18.2, 7, 8]]) for (let i = 0; i < n; i++) if (r() > 0.28) lit(x0 + i * 1.95, y, 0.95, 0.95, r() < 0.7 ? '#ffd79a' : '#fff0cf');
  lit(8.6, 21.3, 13.6, 0.8, '#3d2a18');
  return c;
}

// ------------------------------------------------------------------ the station's ironwork
// Three canvases of the same picture: pigment, light (R key, G the room's lamp, B open sky), and what settles (R snow, G hanging ice).
const KEY = (() => { const v = [-0.78, 0.56, 0.28], l = Math.hypot(...v); return v.map(x => x / l); })();

function paintStation(W, H, lay) {
  const pig = makeCanvas(W, H), lit = makeCanvas(W, H), set = makeCanvas(W, H);
  const a = pig.getContext('2d'), b = lit.getContext('2d'), c = set.getContext('2d'), r = rng(5);
  const S = FOCAL * H / RAIL_Z;                          // pixels to the metre in the plane of the rail
  const X = m => W / 2 + m * S, Y = h => H * (1 - HORIZON) - (h - EYE_DECK) * S, x_ = s => s * RAIL_Z / FOCAL;
  const light = (nx, ny, nz, occ = 1) => {
    const k = Math.max(0, nx * KEY[0] + ny * KEY[1] + nz * KEY[2]), room = Math.max(0, nz * 0.86 - ny * 0.2 + 0.05), sky = 0.35 + 0.65 * (ny * 0.5 + 0.5);
    return `rgb(${[k * occ, room * occ, sky * occ].map(v => clamp(v) * 255 | 0)})`;
  };
  // a round bar between two points
  const tube = (x0, h0, x1, h1, d, col, o = {}) => {
    const ax = X(x0), ay = Y(h0), bx = X(x1), by = Y(h1), L = Math.hypot(bx - ax, by - ay) || 1, w = Math.max(d * S, 1);
    const tx = (bx - ax) / L, ty = (by - ay) / L, nx = -ty, ny = tx, R = w / 2;
    const quad = (g, f) => { g.fillStyle = f; g.beginPath(); g.moveTo(ax + nx * R, ay + ny * R); g.lineTo(bx + nx * R, by + ny * R); g.lineTo(bx - nx * R, by - ny * R); g.lineTo(ax - nx * R, ay - ny * R); g.closePath(); g.fill(); };
    quad(a, col); if (!o.behind) { c.globalCompositeOperation = 'destination-out'; quad(c, '#000'); c.globalCompositeOperation = 'source-over'; }
    const gr = b.createLinearGradient(ax + nx * R, ay + ny * R, ax - nx * R, ay - ny * R);
    for (let i = 0; i <= 8; i++) { const u = 1 - i / 4, z = Math.sqrt(Math.max(0, 1 - u * u)); gr.addColorStop(i / 8, light(nx * u, -ny * u, z, o.occ)); }
    quad(b, gr);
    // brush wear along the bar
    a.save(); a.beginPath(); a.moveTo(ax + nx * R, ay + ny * R); a.lineTo(bx + nx * R, by + ny * R); a.lineTo(bx - nx * R, by - ny * R); a.lineTo(ax - nx * R, ay - ny * R); a.closePath(); a.clip();
    for (let i = 0, n = L / S * 7; i < n; i++) {
      const t = r() * L, l = (0.05 + r() * 0.35) * S, off = (r() - 0.5) * w;
      a.strokeStyle = r() < 0.5 ? `rgba(225,232,218,${0.05 + r() * 0.13})` : `rgba(24,34,34,${0.05 + r() * 0.16})`; a.lineWidth = w * (0.12 + r() * 0.3);
      a.beginPath(); a.moveTo(ax + tx * t + nx * off, ay + ty * t + ny * off); a.lineTo(ax + tx * (t + l) + nx * off, ay + ty * (t + l) + ny * off); a.stroke();
    }
    for (let i = 0, n = (o.rust ?? 1) * L / S * 1.4; i < n; i++) {
      const t = r() * L, off = (r() - 0.5) * w, q = (0.006 + r() * r() * 0.03) * S;
      a.fillStyle = `rgba(${r() < 0.6 ? '122,74,52' : '92,58,44'},${0.45 + r() * 0.4})`; a.beginPath(); for (let j = 0; j < 9; j++) { const an = j / 9 * TAU, rr = q * (0.45 + r() * 1.1); a.lineTo(ax + tx * t + nx * off + Math.cos(an) * rr, ay + ty * t + ny * off + Math.sin(an) * rr * (Math.sin(an) > 0 ? 1.9 : 1)); } a.fill();
    }
    a.restore();
    if (o.snow) snowOn(ax, ay - R * Math.abs(ny), bx, by - R * Math.abs(ny), o.snow * S);
    if (o.icicles) hang(ax, ay + R * 0.7, bx, by + R * 0.7, o.icicles * S);
  };
  const plate = (pts, col, n, o = {}) => {
    const path = g => { g.beginPath(); pts.forEach(([x, h], i) => i ? g.lineTo(X(x), Y(h)) : g.moveTo(X(x), Y(h))); g.closePath(); };
    path(a); a.fillStyle = col; a.fill(); c.globalCompositeOperation = 'destination-out'; path(c); c.fillStyle = '#000'; c.fill(); c.globalCompositeOperation = 'source-over'; path(b); b.fillStyle = light(n[0], n[1], n[2], o.occ); b.fill();
    const xs = pts.map(p => p[0]), hs = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), h0 = Math.min(...hs), h1 = Math.max(...hs);
    a.save(); path(a); a.clip();
    for (let i = 0, k = 10 + (x1 - x0) * (h1 - h0) * 160; i < k; i++) {
      const x = mix(x0, x1, r()), h = mix(h0, h1, r()), l = 0.04 + r() * 0.16;
      a.strokeStyle = r() < 0.5 ? `rgba(225,232,218,${0.04 + r() * 0.12})` : r() < 0.75 ? `rgba(24,34,34,${0.05 + r() * 0.14})` : `rgba(122,74,52,${0.1 + r() * 0.3})`;
      a.lineWidth = Math.max(1, S * (0.008 + r() * 0.03)); a.beginPath(); a.moveTo(X(x), Y(h)); a.lineTo(X(x + (r() - 0.5) * 0.03), Y(h - l)); a.stroke();
    }
    a.restore();
  };
  const disc = (x, h, rad, col, n, o = {}) => {
    if (!o.keep) { c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; c.beginPath(); c.arc(X(x), Y(h), rad * S, 0, TAU); if (o.hole) c.arc(X(x), Y(h), o.hole * S, 0, TAU, true); c.fill(); c.globalCompositeOperation = 'source-over'; }
    for (const [g, f] of [[a, col], [b, null]]) {
      let fill = f;
      if (!f) { fill = g.createLinearGradient(X(x - rad), Y(h + rad), X(x + rad), Y(h - rad)); fill.addColorStop(0, light(-0.6, 0.55, 0.55, o.occ)); fill.addColorStop(0.35, light(n[0], n[1], n[2], o.occ)); fill.addColorStop(1, light(0.5, -0.5, 0.6, (o.occ ?? 1) * 0.8)); }
      g.fillStyle = fill; g.beginPath(); g.arc(X(x), Y(h), rad * S, 0, TAU); if (o.hole) g.arc(X(x), Y(h), o.hole * S, 0, TAU, true); g.fill();
    }
  };
  const wire = (x0, h0, x1, h1, d, col, sag = 0) => {
    const w = Math.max(0.7, d * S);
    for (const [g, f] of [[a, col], [b, light(-0.5, 0.45, 0.5)]]) { g.strokeStyle = f; g.lineWidth = w; g.beginPath(); g.moveTo(X(x0), Y(h0)); g.quadraticCurveTo(X((x0 + x1) / 2), Y((h0 + h1) / 2 - sag * 2), X(x1), Y(h1)); g.stroke(); }
  };
  // Snow lying along an edge. Its value falls from the metal upward, so raising one number in the shader makes it deepen.
  function snowOn(ax, ay, bx, by, t) {
    const L = Math.abs(bx - ax); if (L < 1) return;
    const n = Math.max(6, Math.round(L / S * 16)), lump = []; let v = 0.7;
    for (let i = 0; i <= n; i++) { v = clamp(v + (r() - 0.5) * 0.34, 0.3, 1); lump.push(v * Math.min(1, Math.min(i, n - i) / 2.5 + 0.1) * (r() < 0.03 ? 0.25 : 1)); }
    for (let k = 8; k >= 1; k--) {
      c.fillStyle = `rgb(${(1 - k / 8) * 215 + 12 | 0},0,0)`; c.beginPath(); c.moveTo(ax, ay + t * 0.22);
      lump.forEach((l, i) => c.lineTo(mix(ax, bx, i / n), mix(ay, by, i / n) - l * t * k / 8)); c.lineTo(bx, by + t * 0.22); c.closePath(); c.fill();
    }
  }
  function hang(ax, ay, bx, by, len) {
    const n = Math.round(Math.abs(bx - ax) / S * 13);
    for (let i = 0; i < n; i++) {
      const u = (i + r()) / n, x = mix(ax, bx, u), y = mix(ay, by, u), l = len * (0.12 + Math.pow(r(), 2.4)), w = Math.max(0.6, S * (0.006 + r() * 0.009));
      const gr = c.createLinearGradient(0, y, 0, y + l); gr.addColorStop(0, 'rgb(0,225,0)'); gr.addColorStop(1, 'rgb(0,60,0)');
      c.fillStyle = gr; c.beginPath(); c.moveTo(x - w, y); c.lineTo(x + w, y); c.lineTo(x + w * 0.1, y + l); c.closePath(); c.fill();
    }
  }

  const GREEN = '#86a196', GREEN2 = '#6d8a7f', STEEL = '#8b9290', CREAM = '#c9c5ae', DARK = '#3c4947';
  const half = lay.aspect / 2 * RAIL_Z / FOCAL + 0.3, mast = x_(lay.mast), win = x_(lay.winch), head = x_(lay.head), ring = x_(lay.ring);
  const step = 1.5, gate = win - 0.62;

  // guys first, they stand behind
  wire(mast, 4.0, mast + 3.4, -0.15, 0.012, '#9aa19b', 0.03); wire(mast, 4.0, mast - 3.2, -0.15, 0.012, '#9aa19b', 0.03);
  // rail: posts, middle rail, top rail
  for (let i = -Math.ceil(half / step) - 1; i <= half / step + 1; i++) {
    const x = gate + i * step;
    if (Math.abs(x) > half) continue;
    tube(x, -0.1, x, 1.08, 0.048, GREEN2);
    plate([[x - 0.055, 0.5], [x + 0.055, 0.5], [x + 0.055, 0.61], [x - 0.055, 0.61]], GREEN2, [0, 0.1, 1]);
  }
  tube(-half, 0.555, half, 0.555, 0.034, GREEN2, { snow: 0.06, icicles: 0.16 });
  tube(-half, 1.1, half, 1.1, 0.052, GREEN, { snow: 0.105, icicles: 0.3 });
  for (let i = -Math.ceil(half / step) - 1; i <= half / step + 1; i++) { const x = gate + i * step; if (Math.abs(x) < half) disc(x, 1.1, 0.036, GREEN, [-0.1, 0.3, 0.9], { keep: true }); }

  // lifebuoy, 75 cm, lashed to the rail
  disc(ring, 0.79, 0.375, '#c8c2ab', [-0.1, 0.2, 0.95], { hole: 0.22 });
  for (const [g, f] of [[a, '#a4553f'], [b, null]]) if (f) for (let q = 0; q < 4; q++) { g.strokeStyle = f; g.lineWidth = 0.155 * S; g.beginPath(); g.arc(X(ring), Y(0.79), 0.2975 * S, q * Math.PI / 2 + 0.52, q * Math.PI / 2 + 1.05); g.stroke(); }
  { // its round section: lit upper left outside, lower right inside
    for (let i = 0; i < 120; i++) { const t0 = i / 120 * TAU, ux = Math.cos(t0), uy = -Math.sin(t0);
      for (let k = 0; k < 11; k++) { const u = (k - 5) / 5.4, z = Math.sqrt(1 - u * u); b.strokeStyle = light(ux * u, uy * u, z); b.lineWidth = 0.02 * S; b.beginPath(); b.arc(X(ring), Y(0.79), (0.2975 + (k - 5) * 0.0143) * S, t0 - 0.01, t0 + TAU / 120 + 0.01); b.stroke(); } }
    a.fillStyle = '#2e3b3d'; a.font = `600 ${0.088 * S}px Georgia, serif`; a.textAlign = 'center'; a.textBaseline = 'middle';
    const word = (s, mid, dir) => [...s].forEach((ch, i) => { const an = mid + dir * (i - (s.length - 1) / 2) * 0.21; a.save(); a.translate(X(ring) + Math.cos(an) * 0.2975 * S, Y(0.79) + Math.sin(an) * 0.2975 * S); a.rotate(an + dir * Math.PI / 2); a.fillText(ch, 0, 0); a.restore(); });
    word('SKARV', -Math.PI / 2, 1);
    const sx = X(ring), sy = Y(0.79); c.save(); c.beginPath(); c.rect(0, 0, W, sy); c.clip();
    for (let k = 6; k >= 1; k--) { c.strokeStyle = `rgb(${(1 - k / 6) * 210 + 14 | 0},0,0)`; c.lineWidth = 0.07 * S * k / 6; c.beginPath(); c.arc(sx, sy, 0.368 * S + 0.03 * S * k / 6, -2.45 + 0.09 * k, -0.7 - 0.09 * k); c.stroke(); } c.restore();
  }

  // mast: painted tube, collar, yard, rungs, conduit, light box
  tube(mast, -0.1, mast, 3.5, 0.114, CREAM, { rust: 0.7 }); tube(mast, 3.5, mast, 4.15, 0.07, CREAM, { rust: 0.5 });
  plate([[mast - 0.08, 3.46], [mast + 0.08, 3.46], [mast + 0.08, 3.53], [mast - 0.08, 3.53]], DARK, [0, 0.2, 1]);
  for (let h = 0.3; h < 3.3; h += 0.3) { tube(mast - 0.17, h, mast - 0.05, h, 0.02, STEEL, { rust: 0 }); tube(mast + 0.05, h + 0.15, mast + 0.17, h + 0.15, 0.02, STEEL, { rust: 0 }); }
  wire(mast + 0.075, 0, mast + 0.075, 3.3, 0.02, DARK);
  tube(mast - 0.62, 3.86, mast + 0.62, 3.86, 0.045, CREAM, { snow: 0.06, icicles: 0.12 });
  tube(mast - 0.55, 3.86, mast - 0.55, 4.06, 0.026, STEEL, { rust: 0 });                         // spindle of the cup anemometer
  tube(mast + 0.55, 3.86, mast + 0.55, 4.12, 0.026, STEEL, { rust: 0 });                         // wind vane
  plate([[mast + 0.32, 4.1], [mast + 0.55, 4.125], [mast + 0.55, 4.1]], STEEL, [-0.2, 0.3, 0.9]); plate([[mast + 0.55, 4.09], [mast + 0.76, 4.02], [mast + 0.78, 4.22], [mast + 0.55, 4.13]], CREAM, [-0.2, 0.3, 0.9]);
  wire(mast - 0.3, 3.86, mast - 0.07, 0.92, 0.008, '#a39d86', 0.03);                             // signal halyard, made fast to the mast
  plate([[mast - 0.075, 4.15], [mast + 0.075, 4.15], [mast + 0.06, 4.19], [mast - 0.06, 4.19]], DARK, [0, 0.2, 1]);
  plate([[mast - 0.055, 4.19], [mast + 0.055, 4.19], [mast + 0.055, 4.32], [mast - 0.055, 4.32]], CREAM, [-0.2, 0.1, 1]);
  plate([[mast - 0.08, 4.32], [mast + 0.08, 4.32], [mast, 4.39]], DARK, [-0.2, 0.7, 0.6]);
  snowOn(X(mast - 0.07), Y(4.34), X(mast + 0.07), Y(4.34), 0.07 * S);

  // davit: post, swan neck, stay, sheave
  const hx = head + 0.13, hh = 3.55;
  tube(win, -0.1, win, 2.55, 0.15, GREEN, { rust: 1.4 });
  { const neck = []; let px = win, ph = 2.55; for (let i = 1; i <= 26; i++) { const t = i / 26, u = 1 - t, qx = u * u * win + 2 * u * t * (win + 0.02) + t * t * hx, qh = u * u * 2.55 + 2 * u * t * 3.72 + t * t * (hh + 0.16); const ex = (qx - px) * 0.3, eh = (qh - ph) * 0.3; tube(px - ex, ph - eh, qx + ex, qh + eh, mix(0.15, 0.1, t), GREEN, { rust: 0.5 }); if (t > 0.5) neck.push([X(qx), Y(qh) - mix(0.075, 0.05, t) * S]); px = qx; ph = qh; }
    for (let k = 8; k >= 1; k--) { c.strokeStyle = `rgb(${(1 - k / 8) * 215 + 12 | 0},0,0)`; c.lineWidth = 0.06 * S * k / 8; c.lineCap = 'round'; c.beginPath(); neck.forEach((q, i) => i ? c.lineTo(q[0], q[1] - 0.024 * S * k / 8) : c.moveTo(q[0], q[1])); c.stroke(); } }
  for (const h of [1.5, 1.62]) plate([[win - 0.075, h], [win + 0.075, h], [win + 0.075, h + 0.06], [win - 0.075, h + 0.06]], CREAM, [-0.1, 0.1, 1]);
  plate([[hx - 0.05, hh + 0.2], [hx + 0.05, hh + 0.2], [hx + 0.04, hh - 0.04], [hx - 0.04, hh - 0.04]], DARK, [-0.1, 0, 1]);
  disc(hx, hh, 0.13, STEEL, [-0.2, 0.2, 0.9]); disc(hx, hh, 0.095, DARK, [0, 0, 0.7]); disc(hx, hh, 0.03, CREAM, [-0.3, 0.3, 0.9]);

  // winch: two cheeks, a drum of wound cable, gear case, brake lever
  const wx = win + 0.66;
  wire(wx - 0.02, 0.72, hx + 0.12, hh + 0.02, 0.024, '#5d6764');
  plate([[wx - 0.62, 0.02], [wx + 0.9, 0.02], [wx + 0.9, 0.12], [wx - 0.62, 0.12]], GREEN2, [0, 0.5, 0.7]);
  plate([[wx - 0.36, 0.2], [wx + 0.36, 0.2], [wx + 0.36, 0.92], [wx - 0.36, 0.92]], '#59625f', [0, 0, 1]);
  { const gr = b.createLinearGradient(0, Y(0.92), 0, Y(0.2)); for (let i = 0; i <= 8; i++) { const u = 1 - i / 4; gr.addColorStop(i / 8, light(0, u, Math.sqrt(1 - u * u), 0.9)); } b.fillStyle = gr; b.fillRect(X(wx - 0.36), Y(0.92), 0.72 * S, 0.72 * S); }
  a.lineWidth = Math.max(0.7, 0.008 * S); for (let i = 0; i < 27; i++) { const x = wx - 0.35 + i * 0.027; a.strokeStyle = 'rgba(24,32,32,.75)'; a.beginPath(); a.moveTo(X(x), Y(0.2)); a.lineTo(X(x + 0.012), Y(0.92)); a.stroke(); a.strokeStyle = 'rgba(190,196,184,.3)'; a.beginPath(); a.moveTo(X(x + 0.011), Y(0.2)); a.lineTo(X(x + 0.023), Y(0.92)); a.stroke(); }
  tube(wx - 0.41, 0.1, wx - 0.41, 1.02, 0.085, GREEN, { rust: 2 }); tube(wx + 0.41, 0.1, wx + 0.41, 1.02, 0.085, GREEN, { rust: 2 });
  snowOn(X(wx - 0.455), Y(1.02), X(wx - 0.365), Y(1.02), 0.05 * S); snowOn(X(wx + 0.365), Y(1.02), X(wx + 0.455), Y(1.02), 0.05 * S); snowOn(X(wx - 0.35), Y(0.92), X(wx + 0.35), Y(0.92), 0.05 * S);
  plate([[wx + 0.46, 0.12], [wx + 0.88, 0.12], [wx + 0.88, 0.78], [wx + 0.8, 0.86], [wx + 0.46, 0.86]], GREEN2, [-0.05, 0.1, 1]);
  plate([[wx + 0.46, 0.86], [wx + 0.8, 0.86], [wx + 0.83, 0.83], [wx + 0.46, 0.83]], GREEN, [-0.2, 0.95, 0.2]);
  plate([[wx + 0.56, 0.52], [wx + 0.76, 0.52], [wx + 0.76, 0.66], [wx + 0.56, 0.66]], CREAM, [0, 0, 1]);
  a.fillStyle = '#3c4947'; for (let i = 0; i < 3; i++) a.fillRect(X(wx + 0.585), Y(0.635 - i * 0.04), (i === 2 ? 0.09 : 0.15) * S, Math.max(1, 0.012 * S));
  snowOn(X(wx + 0.46), Y(0.86), X(wx + 0.82), Y(0.86), 0.09 * S);
  tube(wx - 0.46, 0.1, wx - 0.64, 1.22, 0.03, STEEL, { rust: 0.5 }); disc(wx - 0.645, 1.25, 0.042, '#a4553f', [-0.2, 0.3, 0.9]);
  return { pig, lit, set };
}

// Stars. R those the desk lamp cannot hide, G all the rest. Orion stands to the south, where he should.
function paintStars(W, hz, lay, H) {
  const c = makeCanvas(W, hz), g = c.getContext('2d'), r = rng(1066);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, hz); g.globalCompositeOperation = 'lighter';
  const slope = -0.42, bandX = W / 2 + lay.orion * H - 0.62 * H;             // the winter milky way passes to the left of him (the shader paints its light)
  const band = (x, y) => { const d = (x - bandX - (y - hz * 0.5) * slope * 1.6) / H; return Math.exp(-d * d / 0.05); };
  const dot = (x, y, rad, v, ch) => { const n = clamp(v) * 255 | 0, col = ch === 'R' ? `${n},${n},0` : `0,${n},0`; const q = g.createRadialGradient(x, y, 0, x, y, rad * 2.1); q.addColorStop(0, `rgb(${col})`); q.addColorStop(0.42, `rgba(${col},.75)`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.fillRect(x - rad * 2.1, y - rad * 2.1, rad * 4.2, rad * 4.2); };
  const u = Math.max(H / 360, 0.8);
  const n = Math.round(5200 * W / H / 3.55);
  for (let i = 0; i < n; i++) {
    const x = r() * W, y = r() * hz; if (r() > 0.42 + 0.8 * band(x, y)) continue;
    const m = Math.pow(r(), 9); dot(x, y, (0.33 + m * 0.34) * u, 0.08 + Math.sqrt(m) * 0.72 + r() * 0.12, m > 0.72 ? 'R' : 'G');
  }
  // Orion, offsets in degrees from the belt, drawn at four fifths so that he fits the window; Sirius just risen behind him
  const deg = FOCAL * H * Math.PI / 180 * 0.72, ox = W / 2 + lay.orion * H, oy = hz - 0.262 * H;
  for (const [dx, dy, m] of [[-5.0, 8.4, 1], [3.0, 7.2, 0.72], [0.3, 11.1, 0.36], [-1.35, -0.75, 0.74], [0, 0, 0.78], [1.3, 0.8, 0.68], [-3.0, -8.6, 0.62], [5.3, -7.0, 1], [0.1, -3.6, 0.3], [0.15, -4.5, 0.42], [0.2, -5.1, 0.3]])
    if (oy - dy * deg > 0) dot(ox + dx * deg, oy - dy * deg, (0.5 + m * 0.62) * u, 0.45 + m * 0.55, 'R');
  return c;
}

// ------------------------------------------------------------------ the shader
const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const FRAG = `
precision highp float;
uniform sampler2D uNoise,uWaves,uStroke,uPig,uLit,uSet,uShipT,uStars;
uniform vec2 uRes,uMoonP,uHead,uVane,uLampP;
uniform float uAsp,uMoon,uIce,uRime,uHum,uLampOn,uDawn,uSwell,uBack,uDawnX,uBackX,uHillX,uSkerryX,uEntryX,uSag,uTaut,uCups,uSeas,uSnowT,uTooth;
uniform float uBandX,uClear,uCloud,uSnow,uStorm,uFog,uTw;
uniform vec3 uBoat;      // the battery boat: x, visible, how she sits on the swell
uniform vec4 uShip;      // x centre, visible, roll, lift
uniform vec2 uLamp;      // depth, strength
uniform vec2 uSlick;     // x, strength
uniform vec2 uDrift[2],uRip[3];
uniform vec4 uWk0,uWk1;  // wave number x,z  amplitude  phase
uniform vec4 uWk2,uWk3,uWk4;
uniform vec3 uZen,uMid,uHor,uCL,uCD,uDeep,uKey,uAmb;

const float HZ=${HORIZON.toFixed(3)}, F=${FOCAL.toFixed(3)}, E=${EYE.toFixed(3)};
const vec3 LAMP=vec3(1.,.74,.42);

float sat(float x){return clamp(x,0.,1.);}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}

// ---- sky without its clouds. e is height over the horizon in canvas heights.
vec3 skyBase(float x,float e){
  float t=sat(e/.5);
  vec3 c=mix(uHor,uMid,smoothstep(0.,.42,t));
  c=mix(c,uZen,smoothstep(.25,1.05,t));
  // dawn lies along the horizon on the left and thins to the right
  float side=exp(-pow((x-uDawnX)/1.05,2.));
  float low=exp(-t*mix(9.,3.6,uDawn));
  c=mix(c,mix(uMid,uZen,.35),(1.-side)*uDawn*.55*low);
  c+=vec3(.20,.10,.0)*side*exp(-t*13.)*smoothstep(.25,1.,uDawn)*(uClear+.25*uCloud);
  // the moon lights the air round it
  float d=length(vec2(x,e+HZ)-uMoonP);
  float open=uClear+.5*uCloud+.16*uSnow+.22*uStorm+.12*uFog;
  c+=uKey*(.30*exp(-d*7.5)+.17*exp(-d*2.6))*uMoon*open*(1.-uDawn*.8);
  return c;
}

float hills(float x,float s){
  float a=1.-abs(2.*texture2D(uNoise,vec2(x*.21+s,.37+s)).r-1.), b=1.-abs(2.*texture2D(uNoise,vec2(x*.34+s,.71)).r-1.), c=texture2D(uNoise,vec2(x*.8+s,.23)).r;
  return .10+a*a*.42+b*b*b*.40+.14*(c-.5);
}

float wave(vec4 w,vec2 q,float foot,inout vec2 g){
  float ph=dot(w.xy,q)+w.w, k=length(w.xy), fade=1./(1.+pow(foot*k*.45,2.));
  float s=exp(sin(ph)-1.)*fade*w.z;
  g+=w.xy*cos(ph)*s*1.6; return s*1.6-.75*w.z*fade;
}
float swellH(vec2 q,out vec2 g){
  g=vec2(0.); float foot=q.y*q.y/(E*F*uRes.y)*1.3;
  float far=mix(.60,1.,smoothstep(20.,130.,q.y));
  float h=wave(uWk0,q,foot,g)+wave(uWk1,q,foot,g)+wave(uWk2,q,foot,g)+wave(uWk3,q,foot,g)+wave(uWk4,q,foot,g);
  g*=far; return h*far;
}

void main(){
  vec2 uv=gl_FragCoord.xy/uRes;
  vec2 p=vec2((uv.x-.5)*uAsp,uv.y);
  float px=1./uRes.y, e=p.y-HZ;

  // which stroke is this?
  vec4 sk=texture2D(uStroke,mat2(.96,-.28,.28,.96)*p*vec2(.52,.66)+uDrift[0]*.35);
  float dd=max(-e,0.);
  vec4 ss=texture2D(uStroke,vec2(p.x*.2/(dd+.2),log(dd+.035)*.40)+vec2(.3,0.));
  float ridgeS=sk.a, ridgeW=ss.a;

  vec3 col; float haze=0.;
  float clampE=max(e,0.);

  // ---------------------------------------------------------------- sky
  vec2 q=p+(sk.rg-.5)*vec2(.13,.045);
  float qe=max(q.y-HZ,.0);
  vec3 sky=skyBase(q.x,qe);
  float skyMask=step(-.09,e);
  float cover=0.;
  if(skyMask>.5){
    float pz=1./(qe+.13);
    vec2 cu=vec2(q.x*pz*.075,pz*.115);
    float n1=texture2D(uNoise,cu+uDrift[0]).r, n2=texture2D(uNoise,cu*2.7+uDrift[1]).g;
    float n=n1*.68+n2*.32;
    vec2 tl=normalize(uMoonP-p+vec2(.0001))*.028; tl.x*=1.6;
    float m1=texture2D(uNoise,cu+uDrift[0]+tl*vec2(.75,-1.)).r*.68+n2*.32;
    float shade=sat(.46+(n-m1)*4.2);
    // clear: a few long bars low down. cloud, storm: a lid. snow, fog: nothing but weight.
    float bar=smoothstep(.54,.80,n+.16*(sk.b-.5))*(1.-smoothstep(.16,.44,qe))*smoothstep(.02,.09,qe)*.72;
    float lid=smoothstep(.24,.60,n+.13*(sk.b-.5)+.10*smoothstep(.0,.3,qe));
    float rag=smoothstep(.22,.56,n+.2*(sk.b-.5)+.16*qe);
    cover=bar*uClear+lid*uCloud*.95+rag*uStorm+.55*lid*uSnow+.3*lid*uFog;
    float md=length((p-uMoonP)*vec2(.8,1.));
    float thin=exp(-md*3.4)*uMoon*(1.-uDawn);
    vec3 cc=mix(uCD,uCL,shade*(.5+.5*n2)+.0);
    cc=mix(cc,mix(uCD,uMid,.6),uSnow*.7+uFog*.8);
    cc+=uKey*thin*(.30*uClear+.34*uCloud*(1.1-.75*lid)+.20*uStorm*(1.-rag)+.1*uSnow);
    // the dawn is under the clouds and lights them from beneath
    float side=exp(-pow((p.x-uDawnX)/1.25,2.));
    cc=mix(cc,mix(uCL,uHor,.4),uDawn*side*exp(-qe*4.5)*.75*(uClear+.4*uCloud));
    // under the lid a band of older light at the horizon
    float gap=exp(-qe*(uCloud>.3?17.:22.));
    cover*=1.-gap*(.75*uCloud+.55*uStorm);
    // stars go behind all that
    vec3 st=texture2D(uStars,vec2(uv.x,(p.y-HZ)/(1.-HZ))).rgb;
    float dark=(1.-uHum)*(1.-uMoon*.75)*(1.-smoothstep(.05,.4,uDawn));
    float ext=smoothstep(.0,.13,e)*.9+.1;
    float tw=.78+.44*texture2D(uNoise,p*vec2(1.7,1.9)+uTw).r;
    vec3 stars=vec3(.93,.94,.88)*(st.r*(.62*(1.-uDawn)*(1.-smoothstep(.1,.5,uDawn))*(1.-.35*uMoon)+.5*dark)*tw+st.g*dark*.95*tw);
    stars*=smoothstep(.03,.1,length(p-uMoonP));
    vec2 bp=q-vec2(uBandX,HZ+.25); float across=(bp.x+bp.y*.67)/1.2, along=bp.y*.83-bp.x*.55;
    float dust=texture2D(uNoise,vec2(along*.55,across*1.1)+.2).r*.6+texture2D(uNoise,vec2(along*1.3,across*2.2)+.6).g*.4;
    float river=exp(-across*across/.018)*(1.-.75*smoothstep(.10,.0,abs(across-.012+(dust-.5)*.16))*smoothstep(.62,.42,dust));
    stars+=vec3(.50,.54,.51)*river*dark*.62*smoothstep(.18,.80,dust+.16*(sk.b-.5))*ext;
    sky+=stars*ext*(1.-sat(cover*1.25))*(1.-uFog)*(1.-uSnow)*(1.-.7*uCloud)*step(0.,e);
    sky=mix(sky,cc,sat(cover));
    // the moon herself
    float r=length(p-uMoonP)+(sk.r-.5)*.0016, R=.0315;
    if(r<R*1.5&&uMoon>.002){
      vec2 m=(p-uMoonP)/R; float ed=1.-smoothstep(R-px*1.2,R+px*.8,r);
      float ph=1.-2.*sat(uMoon*1.02), term=smoothstep(-.10,.14,-m.x-ph*-1.*0.-(ph)*sqrt(max(0.,1.-m.y*m.y)));
      float mare=texture2D(uNoise,m*.11+vec2(.43,.18)).r*.7+texture2D(uNoise,m*.3+.6).g*.3;
      vec3 mc=mix(vec3(.72,.74,.70),vec3(.985,.965,.88),smoothstep(.34,.60,mare+(sk.b-.5)*.1))*(1.-.10*dot(m,m));
      mc=mix(mc,sky*1.15,uDawn*.72);
      float veil=(1.-sat(cover*(1.25*uClear+1.02*uCloud+1.15*uStorm)))*(1.-.7*uCloud)*(1.-uStorm);
      sky=mix(sky,mc,ed*term*smoothstep(0.,.12,uMoon)*veil*(1.-uFog)*(1.-uSnow));
    }
    sky*=1.+((sk.b-.5)*.085+(ridgeS-.45)*.07)*(1.-.45*uDawn);
    // far country to the south-west
    float vis=(1.-uFog)*(1.-uSnow*.96)*(1.-uStorm*.9);
    if(e<.13&&vis>.01){
      vec2 jq=p+(sk.rg-.5)*vec2(.012,.004);
      float land=smoothstep(uHillX,uHillX+.55,jq.x);
      for(int i=0;i<2;i++){
        float fi=float(i), H=(hills(jq.x*(1.15-.3*fi),.13+fi*.31)*.128+.004)*land*(1.-.42*fi);
        float dH=hills((jq.x+.022)*(1.15-.3*fi),.13+fi*.31)*.128*land*(1.-.42*fi)-(H-.004*land*(1.-.42*fi));
        float in_=smoothstep(px,-px,p.y-HZ-H);
        float faceL=smoothstep(-.012,.012,dH+.010*(sk.b-.5)), rock=texture2D(uNoise,vec2(jq.x*2.2+(H-e)*(faceL*2.-1.)*2.6,(e-H)*2.4+fi*.4)).g;
        vec3 snowC=mix(uAmb*.62,uKey*mix(.62,.86,uDawn),faceL*(.25+.75*max(uMoon,uDawn)));
        snowC=mix(snowC,snowC*vec3(1.0,.88,.80),smoothstep(.3,.8,uDawn)*faceL*uClear);
        vec3 h=mix(snowC,uDeep*1.25,smoothstep(.56,.72,rock+.10*(.5-faceL))*.8);
        h=mix(h,uHor,.44-.20*fi+.22*exp(-max(e,0.)*70.)+.1*uDawn);
        sky=mix(sky,h,in_*vis*step(.004,H));
      }
      // one lit window over there
      vec2 wl=p-vec2(uHillX+.62*(uAsp*.5-uHillX),HZ+.0045);
      sky+=LAMP*exp(-dot(wl,wl)/(px*px*1.1+2e-6))*.75*vis*(1.-smoothstep(.4,.8,uDawn));
    }
  }
  col=sky;

  // ---------------------------------------------------------------- sea
  vec2 sj=(ss.rg-.5)*vec2(.05+.10*dd,(.004+.052*dd)*(1.-.62*smoothstep(.4,1.,uSwell)));
  vec2 sp=vec2(p.x+sj.x,e+sj.y*step(.0015,dd)), g=vec2(0.); if(e<0.)sp.y=min(sp.y,-.0012);
  float A=uWk0.z+uWk1.z+uWk2.z+uWk3.z+uWk4.z, sl=sp.y/F, zhit=-1., h=0.;
  float zA,zB;
  if(e<0.){ zA=max((E-A)/-sl,14.); zB=min((E+A)/-sl,5000.); } else { zA=30.; zB=(A>E&&e<.06)?min((A-E)/max(sl,.0004),900.):0.; }
  bool hidden=uSwell>.80&&e<-.055;                                         // the storm's own seas will cover this pixel entirely
  if(hidden){} else if(zB>zA){
    float rr=pow(zB/zA,1./20.), z=zA, pd=1e3, pz=zA; vec2 gg;
    for(int i=0;i<21;i++){
      h=swellH(vec2(sp.x*z/F,z),gg); float d=E+z*sl-h;
      if(d<0.){ zhit=mix(z,pz,sat(-d/(pd-d))); break; }
      pd=d; pz=z; z*=rr;
    }
    if(zhit<0.&&e<0.) zhit=E/-sl;
  } else if(e<0.) zhit=E/-sl;

  if(zhit>0.){
    float z=min(zhit,6000.); vec2 w=vec2(sp.x*z/F,z);
    h=swellH(w,g);
    float farF=smoothstep(60.,1400.,z), big=smoothstep(.45,1.,uSwell);
    float hn=h/max(A*mix(.60,1.,smoothstep(20.,130.,z)),.4), rear=sat(.46+1.9*g.y+.5*g.x);      // rear: the side of the sea that leans toward us
    vec4 t1=texture2D(uWaves,w/17.+uRip[0]), t2=texture2D(uWaves,w.yx*vec2(1.,-1.)/71.+uRip[1]), t3=texture2D(uWaves,w/260.+uRip[2]);
    float chop=mix(.10,.44,uSwell)*(1.-.75*uIce);
    float lull=texture2D(uNoise,w*vec2(.0011,.0032)+uRip[2]*.35).r;           // cat's paws: wind on the water in patches
    chop*=mix(.45,1.45,smoothstep(.25,.75,lull));
    vec2 rs=((t1.rg-.5)*1.1+(vec2(t2.g,-t2.r)+vec2(-.5,.5))*1.3+(t3.rg-.5)*.9)*chop*1.55;
    vec2 slope=g+rs;
    vec3 N=normalize(vec3(-slope.x,1.,-slope.y));
    vec3 V=normalize(vec3(-w.x,E-h,-z));
    float nv=sat(dot(N,V)+.02);
    vec3 Rf=reflect(-V,N); Rf.y=abs(Rf.y)+.01+.10*chop;
    float re=Rf.y/max(.25,Rf.z)*F, rx=Rf.x/max(.25,Rf.z)*F;
    float fr=.04+.92*pow(1.-nv,mix(3.4,4.6,uSwell));
    fr=mix(fr,.60,farF*.5);
    vec3 refl=skyBase(clamp(rx,-3.,3.),min(re*.8,.5));
    // the sky it mirrors has the weather in it
    vec3 lidC=mix(uCD,uCL,.34+.3*lull);
    refl=mix(refl,lidC,.5*uCloud+.62*uStorm+.3*uSnow);
    vec3 deep=uDeep*(.85+.35*lull);
    // light through the top of a big sea
    deep+=vec3(.02,.085,.075)*smoothstep(.8,4.5,h)*(.35+.65*max(uMoon,uDawn))*(uStorm+.4*uCloud);
    col=mix(deep,refl,fr);
    col=mix(col,mix(uCL*.92,uDeep*.62,smoothstep(.12,.86,rear+.20*(ss.b-.5)+.14*(ss.a-.5))),big*.80*(1.-.55*farF));
    col+=vec3(.015,.10,.085)*big*smoothstep(.12,.42,hn)*smoothstep(.35,.75,rear)*(.45+.6*max(uMoon,uDawn));
    col*=1.+(ss.b-.5)*.13+(ridgeW-.45)*.09;

    // sea ice, pancakes and brash, drifting on the set
    if(uIce>.004){
      vec2 iw=vec2((p.x+sj.x*.3)*z/F,min(E*F/max(dd+sj.y*.3,.0012),6000.))+rs*1.1;
      float f1=texture2D(uNoise,iw/46.+uRip[2]*.5).a, f2=texture2D(uNoise,iw/163.+uRip[2]*.5+.31).a, lead=texture2D(uNoise,w*vec2(.0021,.0041)+uRip[2]*.12+.5).r;
      float th=mix(.98,.13,pow(uIce,.62))+(lead-.42)*mix(.3,1.5,uIce), soft=.05+.5*farF;
      float a1=smoothstep(th,th+soft,f1+.10*(ss.b-.5)), a2=smoothstep(th+.08,th+.08+soft,f2);
      float fl=mix(max(a1,a2*.0),max(a1*.5,a2),smoothstep(90.,420.,z));
      float edge=a1*(1.-smoothstep(th+soft,th+soft+.11,f1))*(1.-farF);
      vec3 icec=uAmb*.92+uKey*(.24*uMoon+.36*uDawn)*(.7+.6*f1);
      icec=mix(icec,uAmb*.52,smoothstep(.4,.75,texture2D(uNoise,iw/21.).g)*.5);
      icec=mix(icec,uKey*.86,edge*.5*max(uMoon,uDawn));
      icec*=1.+(ss.b-.5)*.16+(ridgeW-.45)*.12;
      col=mix(col,icec,fl*.88*smoothstep(0.,.06,uIce));
    }

    // broken water
    float wind=uStorm+.10*uCloud*uSwell+.18*uSnow*uSwell;
    if(wind>.01){
      float crest=smoothstep(.05,.36,hn+.42*(t2.b-.5)+.20*(lull-.5));
      float lace=texture2D(uNoise,w/vec2(9.,15.)+rs*.35).g*.6+texture2D(uNoise,w/vec2(31.,52.)+.4).g*.4;
      float foam=smoothstep(.66,.44,lace+.42*(1.-crest)-.16*(ss.a-.4));
      float streak=smoothstep(.56,.80,texture2D(uNoise,vec2(w.x/95.,w.y/11.+w.x/40.)+uRip[2]).g+.2*(ss.a-.5))*.42;
      float f=sat(foam*crest*1.25+streak*(.3+.7*(1.-crest)));
      f*=1.-.55*farF;
      vec3 fc=(uAmb*1.15+uKey*(.40*uMoon+.36*uDawn)+.08)*mix(1.12,.74,rear);
      col=mix(col,fc,sat(f*wind*.92));
    }

    // moon on the water, laid on in dabs
    if(uMoon>.003){
      vec3 L=normalize(vec3(uMoonP.x,uMoonP.y-HZ,F));
      vec3 Hh=normalize(L+V); vec2 hs=vec2(-Hh.x,-Hh.z)/max(Hh.y,.05)-slope;
      float vr=.0016+.030*chop*chop+.0035*farF;
      float sp1=exp(-dot(hs*vec2(1.,.55),hs*vec2(1.,.55))/vr);
      float path=exp(-pow((p.x-uMoonP.x*(1.+dd*.1))/(.05+.30*dd+.10*uSwell),2.));
      float dab=smoothstep(.30,.62,sp1*.62+.38*path*ss.a+.26*(ss.b-.5)*path);
      float cl=uClear+.32*uCloud+.03*uSnow+.14*uStorm;
      col+=uKey*uMoon*(1.-uDawn)*cl*(dab*(.34+.50*path)+path*.12)*(1.-.45*uIce);
    }
    // dawn on the water
    { float path=exp(-pow((p.x-uDawnX)/(.62+.5*dd),2.));
      float dab=smoothstep(.40,.66,.5+.5*(t2.b-.5)*2.*.7+.45*(ss.a-.45)+.25*(ss.b-.5));
      col+=uHor*path*uDawn*uDawn*(uClear+.35*uCloud)*(.10+.26*dab)*(1.-.6*dd); }
    // starlight lies on still water
    col+=vec3(.05,.065,.07)*(1.-uHum)*(1.-uMoon)*(1.-uDawn)*uClear*exp(-dd*4.)*(.6+.8*ss.a);

    // the glaze a large body leaves above itself
    if(uSlick.y>.003){ vec2 sq=(w-vec2(uSlick.x*150./F,150.))/vec2(34.,42.); float r=length(sq)+.25*(lull-.5); float s=1.-smoothstep(.75,1.,r);
      col=mix(col,mix(uDeep,skyBase(p.x,.10),.42),s*uSlick.y*.6); col+=uAmb*.16*uSlick.y*smoothstep(.16,0.,abs(r-.98))*(.4+ss.a); }

    // the lamp going down the cable
    if(uLamp.y>.002){
      float D=uLamp.x, zc=${ENTRY_Z.toFixed(1)}; vec2 lq=(w+rs*(9.+16.*D)-vec2(uEntryX*zc/F,zc-2.-3.*D));
      float R=3.2+9.5*D; float d2=dot(lq*vec2(1.,.62),lq*vec2(1.,.62));
      float core=exp(-d2/(R*R*.30)), halo=exp(-sqrt(d2)/(R*1.45));
      vec3 lc=mix(vec3(1.,.80,.48),vec3(.52,.66,.50),smoothstep(0.,.75,D));
      float br=mix(1.,.34,pow(D,.7));
      col+=lc*(core*.62+halo*.50)*br*uLamp.y*(.80+.40*ss.a)*(1.-.4*uIce);
    }
    // the ship's lights stand in the water below her
    if(uShip.y>.002){
      float bz=SHIPZ; float m=F/bz; float under=dd-E*m;
      if(under>0.){
        vec2 wob=vec2((t2.r-.5)*.030+(t1.r-.5)*.018,0.)*(1.+dd*4.);
        float x=p.x-uShip.x+wob.x, wd=.0032+under*.030, fall=exp(-under*(9.-4.*uSwell))*(.35+.9*ss.a);
        float house=exp(-pow((x+50.*m)/(8.*m+wd),2.)), fore=exp(-pow((x-52.5*m)/wd,2.)), aft=exp(-pow((x+45.*m)/wd,2.)), gr=exp(-pow((x+42.*m)/wd,2.));
        col+=(LAMP*house*.30+vec3(1.,.95,.82)*(fore*.36+aft*.42)+vec3(.25,.75,.5)*gr*.16)*fall*uShip.y*(1.-uDawn*.8)*(1.-uSnow*.4);
        col*=1.-.30*uShip.y*exp(-under*60.)*smoothstep(66.*m,60.*m,abs(x));
      }
    }
    haze=1.-exp(-z*(uClear*.00016+uCloud*.0005+uSnow*.0052+uStorm*.0036+uFog*.017));
    vec3 hc=mix(skyBase(p.x,.0),lidC,.25*uCloud+.5*uStorm);
    hc=mix(hc,mix(uHor,uMid,.25),uSnow*.8+uFog);
    col=mix(col,hc,haze*.94);
    // the far line
    col=mix(col,uDeep*1.15,.36*exp(-dd*46.)*(uClear+uCloud*.8)*(1.-uDawn*.45));
  }
  // in snow and fog the line between the two is lost
  float veil=(uSnow*.85+uFog)*exp(-abs(e)*mix(13.,7.,uFog));
  col=mix(col,mix(uHor,uMid,.25)*(1.+(sk.b-.5)*.05),sat(veil));
  float solid=(1.-uFog*.92)*(1.-uSnow*.55)*(1.-uStorm*.35);

  // ---------------------------------------------------------------- a skerry, 230 m out
  { float m=F/230.; vec2 k=vec2(p.x-uSkerryX,p.y-(HZ-E*m))/m+(sk.rg-.5)*vec2(1.2,.7);
    if(abs(k.x)<34.&&k.y<18.&&k.y>-3.){
      float n=texture2D(uNoise,vec2(k.x*.013+.21,.63)).r, n2=texture2D(uNoise,k*vec2(.035,.06)+.1).g;
      float jag=texture2D(uNoise,vec2(k.x*.031+.4,.18)).g, st1=k.x+(jag-.5)*9.;
      float top=(4.6*exp(-pow((st1+9.)/9.5,2.))+7.6*exp(-pow((st1-6.)/7.5,2.))+2.6*exp(-pow((st1-21.)/5.,2.)))*(.70+.5*n)+(jag-.5)*2.2-.7;
      float in_=smoothstep(-.12,.12,top-k.y)*smoothstep(-.5+h*.3,.1+h*.3,k.y+.4);
      vec3 rk=mix(uDeep*.60,uAmb*.50,smoothstep(.35,.75,jag+.25*(sk.b-.5))*.8);
      float lie=smoothstep(.55,.0,(top-k.y)/2.4-n2*.9+.05)*smoothstep(1.1,2.2,k.y);
      rk=mix(rk,uAmb*.88+uKey*(.22*uMoon+.3*uDawn)*sat(.7-k.x*.05),lie*mix(.42,.95,max(uRime,uSnow)));
      rk=mix(rk,uKey*.7,smoothstep(.55,.05,top-k.y)*sat(.25-k.x*.05)*.5*max(uMoon*uClear,uDawn));
      float hz=1.-exp(-230.*(uClear*.0004+uCloud*.0011+uSnow*.0052+uStorm*.0034+uFog*.017));
      col=mix(col,mix(rk,mix(uHor,uMid,.25),hz),in_);
      // the iron perch on top of it, which says rock and not whale
      vec2 pk=p-vec2(uSkerryX+7.*m,HZ-E*m); float pole=smoothstep(px*.9,0.,abs(pk.x)-.12*m)*step(5.*m,pk.y)*step(pk.y,14.5*m);
      float cage=smoothstep(px,0.,max(abs(pk.x)-.75*m,abs(pk.y-14.6*m)-.9*m));
      col=mix(col,mix(uDeep*.62,mix(uHor,uMid,.25),hz),max(pole*.9,cage));
      float surf=smoothstep(.9,.0,abs(k.y+.15-(n2-.5)*(1.+5.*uStorm)))*smoothstep(26.,17.,abs(k.x-1.))*(.35+.65*uSwell)*step(-1.4,k.y);
      col=mix(col,uAmb*1.05+uKey*.18*uMoon,surf*.62*(1.-hz)*(1.-.6*uIce));
    } }

  // ---------------------------------------------------------------- her back
  if(uBack>.002){
    float m=F/BACKZ; vec2 b=vec2(p.x-uBackX,p.y-(HZ-E*m))/m+(ss.rg-.5)*vec2(5.,1.1);
    if(abs(b.x)<215.&&b.y<46.&&b.y>-60.){
      float x=b.x/160.;
      float xx=x<-.22?(x+.22)/.80:(x+.22)/1.12, prof=36.*pow(max(0.,1.-xx*xx),1.45);
      prof+=1.9*pow(max(0.,sin(b.x*.17)),.7)*smoothstep(-.05,.3,x)*smoothstep(.80,.5,x);                        // the knuckles of the spine
      float tail=9.*max(0.,1.-pow((x-1.09)/.17,2.));                                                      // and further off, more of the same animal
      float sink=(1.-uBack)*41.;
      float top=max(prof,tail)-sink, dp=(prof-sink)-b.y;
      float n=texture2D(uNoise,vec2(b.x*.006,b.y*.028+uBack*.35)).g, sheet=texture2D(uNoise,vec2((b.x+b.y*x*1.6)*.017,b.y*.0045+uBack*.8)).g;
      float in_=smoothstep(-.35,.35,top-b.y)*smoothstep(-.4,.4,b.y);
      float face=sat(.62-x*.62), upd=sat(1.-(top-b.y)/max(top,1.));
      vec3 bc=mix(uDeep*.50,uDeep*.95+uAmb*.26,smoothstep(.15,1.,upd)*.8+.30*(n-.5));
      bc=mix(bc,uAmb*.72,smoothstep(.54,.80,sheet+.18*(ss.a-.5))*(.55-.25*upd));                        // water still running off
      float rim=smoothstep(3.6,.3,top-b.y)*step(0.,top-b.y);
      bc=mix(bc,uKey*(.40+.52*max(uMoon*(uClear+.5*uCloud),uDawn))+uAmb*.18,rim*(.10+.90*face*face)*smoothstep(.18,.62,n+.35*(ss.a-.3))*.92);
      bc+=uKey*.16*face*upd*max(uMoon,uDawn);
      bc*=1.+(ss.b-.5)*.22;
      col=mix(col,mix(bc,mix(uHor,uMid,.25),1.-solid*.93),in_);
      // white water where it leaves the sea, and its shadow lying toward us
      float wd=smoothstep(1.12,.92,abs(x+.04)*(1.-.10*step(1.,x)));
      float white=smoothstep(2.6+2.*uBack,.0,abs(b.y+.6+(n-.5)*5.))*wd*smoothstep(.30,.56,sheet*.5+ss.a*.6);
      col=mix(col,uAmb*1.15+uKey*.35*uMoon,white*.85*smoothstep(0.,.25,uBack)*solid);
      float sh=step(b.y,0.)*exp(b.y/max(3.,top*1.1+3.))*smoothstep(-2.,8.,top+(n-.5)*6.);
      col=mix(col,uDeep*.62,sh*.60*(.55+.45*ss.a)*solid);
      float ringw=smoothstep(.10,.0,abs(length(vec2(x,b.y/46.))-1.12-.05*n))*step(b.y,-1.)*uBack;
      col+=uAmb*.16*ringw*(ss.a+.2);
    } }

  // ---------------------------------------------------------------- the freighter
  if(uShip.y>.002){
    float m=F/SHIPZ; vec2 k=vec2(p.x-uShip.x,p.y-(HZ-E*m)-uShip.w*m)/m;
    k=vec2(k.x-k.y*uShip.z,k.y+k.x*uShip.z)+(sk.rg-.5)*vec2(.9,.35);
    vec2 t=vec2((k.x+65.+3.)/136.,(k.y+6.)/32.);
    float dim=mix(1.,.42,uFog)*(1.-.35*uSnow)*(1.-.25*uStorm);
    if(t.x>0.&&t.x<1.&&t.y>0.&&t.y<1.){
      vec4 a=texture2D(uShipT,vec2(t.x,.5+t.y*.5)); vec3 em=texture2D(uShipT,vec2(t.x,t.y*.5)).rgb;
      vec3 al=a.rgb/max(a.a,.01);
      vec3 body=al*(uAmb*.62+uKey*(.18*uMoon*(uClear+.4*uCloud)+.45*uDawn));
      body+=al*LAMP*.34*exp(-pow((k.x+48.)/20.,2.))*exp(-max(k.y-6.,0.)*.09)*(1.-uDawn*.7);             // her own deck lights on her paint
      body=mix(body,uHor,.20+.62*(1.-solid)); 
      float keel=smoothstep(-.6,.5,k.y+(ss.a-.5)*1.3);
      col=mix(col,body,a.a*uShip.y*keel*mix(1.,.55,uFog));
      col=mix(col,em,sat(em.r*1.5)*uShip.y*keel*dim*(1.-uDawn*.65));
    }
    float on=uShip.y*dim*(1.-uDawn*.55), w0=px*px*1.6+3.2e-6;
    vec2 l1=(k-vec2(52.6,21.4))*m, l2=(k-vec2(-44.7,31.))*m, l3=(k-vec2(-41.5,22.6))*m, l4=(k-vec2(-48.,15.))*m;
    col+=vec3(1.,.96,.84)*(exp(-dot(l1,l1)/w0)+exp(-dot(l2,l2)/w0)+.075*exp(-length(l1)*95.)+.095*exp(-length(l2)*80.))*on;
    col+=vec3(.22,.78,.50)*(.85*exp(-dot(l3,l3)/w0)+.055*exp(-length(l3)*110.))*on;
    col+=LAMP*.15*exp(-length(l4*vec2(.8,1.2))*mix(26.,13.,uSnow+uFog))*on;
  }

  // ---------------------------------------------------------------- a small boat with one lamp, seventy metres off
  if(uBoat.y>.002){
    float m=F/70.; vec2 k=vec2(p.x-uBoat.x,p.y-(HZ-E*m)-uBoat.z*.22*m)/m;
    k=vec2(k.x-k.y*uBoat.z*.05,k.y+k.x*uBoat.z*.05)+(sk.rg-.5)*vec2(.16,.10); float a=px*.9/m;
    float sheer=.95+.045*k.x+.020*k.x*k.x, bow=4.3+.55*k.y, stern=-3.9-.08*k.y;
    float hull=smoothstep(a,-a,k.y-sheer)*smoothstep(-.1,.12,k.y+(ss.a-.5)*.3)*smoothstep(a,-a,k.x-bow)*smoothstep(-a,a,k.x-stern);
    float house=smoothstep(a,-a,abs(k.x+1.7)-.95+.06*k.y)*smoothstep(a,-a,k.y-2.75)*step(.6,k.y);
    float roof=smoothstep(a,-a,abs(k.x+1.62)-1.2)*smoothstep(a,-a,abs(k.y-2.80)-.09);
    float mast=smoothstep(a+.03,.03-a*.5,abs(k.x+.55))*step(.9,k.y)*step(k.y,4.3);
    float pane=smoothstep(a,-a,abs(k.x+1.35)-.42)*smoothstep(a,-a,abs(k.y-2.15)-.24);
    vec3 lightOn=uAmb*.62+uKey*(.2*uMoon*(uClear+.4*uCloud)+.45*uDawn); float near=exp(-length(k-vec2(-.55,4.2))*.42);
    vec3 hc=mix(vec3(.17,.26,.27),vec3(.55,.54,.48),smoothstep(.16,.08,abs(k.y-sheer+.14)));
    col=mix(col,vec3(.48,.47,.42)*(lightOn+LAMP*.34*near),max(house,mast)*uBoat.y);
    col=mix(col,vec3(.10,.13,.13)*(lightOn+LAMP*.5*near),roof*uBoat.y);
    col=mix(col,LAMP*.34,pane*house*uBoat.y);
    col=mix(col,hc*(lightOn+LAMP*.42*near),hull*uBoat.y);
    vec2 l=(k-vec2(-.55,4.38))*m; col+=vec3(1.,.93,.76)*(exp(-dot(l,l)/(px*px*2.6+5.e-6))+.10*exp(-length(l)*42.))*uBoat.y;
    float under=(HZ-E*m)-p.y; if(under>0.) col+=LAMP*.34*exp(-pow((p.x-uBoat.x+.55*m+(ss.r-.5)*.05*(1.+under*5.))/(.006+under*.05),2.))*exp(-under*8.)*(.3+ss.a)*uBoat.y;
  }

  // ---------------------------------------------------------------- the great seas of a storm, farthest first
  float great=smoothstep(.42,.80,uSwell);
  if(great>.003&&e<.09){
    for(int i=0;i<6;i++){
      float fi=float(i), Z=430.*pow(.585,fi), m=F/Z;                       // 430 m out to 30 m, each hiding the foot of the last
      float jx=(ss.r-.5)*.035, X=(p.x+jx)*Z/F-uSeas*(5.+1.1*fi)+fi*61.7;
      float swayA=.5+.5*sin(uSeas*(.42+.05*fi)+fi*2.1+X*.006), len=mix(.052,.105,fi/5.);
      float th=X*len+.5*sin(X*len*.37+fi); th+=.42*cos(th+.35);                          // steeper on the lee side, about to go over
      float big1=exp(2.3*(sin(th)-1.)), big2=exp(sin(X*len*2.3+fi*1.7+uSeas*.5)-1.);
      float n0=texture2D(uNoise,vec2(X*.011,fi*.17+uSeas*.004)).g;
      float amp=mix(13.,3.9,smoothstep(1.,5.,fi))*uSwell;
      float H=amp*(.16+.84*big1*(.45+.55*swayA)+.20*big2-.10)+(n0-.5)*2.0;
      float u=(HZ+(H-E)*m+(ss.g-.5)*.010-p.y)/m;                                    // metres below the crest
      float in_=smoothstep(-px*.8/m,px*.8/m,u)*great;
      if(in_<.002) continue;
      float slope=cos(th)*big1*1.25;                              // which shoulder: the left one has the light
      float tall=sat(H/amp);
      vec2 fall=vec2(X*.018+u*.010*sign(slope),u*.035-X*slope*.004);                      // paint and foam run down the shoulders
      float n1=texture2D(uNoise,fall*vec2(1.,.8)+fi*.23).g, n2=texture2D(uNoise,fall*vec2(2.7,2.4)+fi*.4+uSeas*.01).g;
      float depthS=smoothstep(0.,mix(9.,5.,fi/5.),u);
      vec3 body=mix(mix(uDeep*1.5,uCL*.62,.35+.25*n1),uDeep*.50,depthS);
      body=mix(body,uCL*.80,sat(slope*.8+.05)*.42*(1.-depthS*.6)*(.5+n1));                  // light on the shoulder
      body+=vec3(.012,.085,.070)*smoothstep(.45,.95,tall)*exp(-pow((u-2.2)/2.4,2.))*(.7+.6*max(uMoon,uDawn)); // and through the thin top
      float n3=texture2D(uNoise,vec2(X*.09+u*.10*sign(slope),u*.16)+fi*.7).g;
      float cap=smoothstep(.42,.85,tall+.25*(n1-.5)), white=cap*smoothstep(.0,.30,1.12-u/(.35+(1.2+2.6*fi/5.*n3+3.4*n2*n2)*tall)+.6*(ss.a-.5)+.5*(n3-.5));
      white*=mix(1.,smoothstep(.30,.56,n3+.30*(1.-smoothstep(.0,1.6,u))),.25+.13*fi);
      float lace=smoothstep(.55,.68,n1*.40+n2*.35+n3*.25+.14*(ss.a-.5)+.10*cap)*(.66-.42*depthS);
      vec3 fc=uAmb*1.08+uKey*(.30*uMoon+.32*uDawn)+.05;
      body=mix(body,fc*mix(.72,1.12,sat(.5+slope)),sat(max(white*.95,lace*uStorm*.62)));
      body*=1.+(ss.b-.5)*.20+(ss.a-.45)*.14;
      body=mix(body,mix(uHor,uMid,.35),(1.-exp(-Z*.0034))*.92);
      col=mix(col,body,in_);
      // spindrift torn off the top, downwind
      float blow=exp(u*.55)*step(u,0.)*smoothstep(.55,.95,tall)*smoothstep(.42,.70,texture2D(uNoise,vec2(X*.02+u*.03-uSeas*.12,u*.06+fi*.3)).g+.12*(sk.b-.5));
      col=mix(col,fc,blow*.55*great*uStorm*exp(-Z*.0030));
    }
    if(uLamp.y>.002){ vec2 k=(p-vec2(uEntryX,HZ-E*F/${ENTRY_Z.toFixed(1)}))*vec2(1.,2.4); col+=mix(vec3(1.,.80,.48),vec3(.52,.66,.50),uLamp.x)*exp(-length(k)*mix(26.,9.,uLamp.x))*mix(.6,.22,uLamp.x)*uLamp.y*great; }
  }

  // ---------------------------------------------------------------- snow and sleet, the far half of it
  float fall=max(uSnow,uStorm*.75); vec3 flakes=vec3(0.); float fa=0.,fn=0.;
  if(fall>.004){
    for(int i=0;i<5;i++){
      float fi=float(i), sc=mix(46.,8.5,fi/4.);
      vec2 dir=normalize(mix(vec2(.34,-1.),vec2(1.,-.36),uStorm));
      vec2 pp=p+vec2(sin(p.y*5.+uSnowT*.7+fi*2.)*.018*uSnow,0.);
      vec2 a=vec2(dot(pp,vec2(-dir.y,dir.x)),dot(pp,dir)-uSnowT*(.055+.050*fi)*(1.+uStorm*5.));
      a*=sc*vec2(1.,mix(1.,.20,uStorm));
      vec2 id=floor(a), fr2=fract(a)-.5; float hs=hash(id+fi*17.3);
      if(hs<mix(.36,.15,fi/4.)*fall){
        vec2 o=(vec2(hash(id+3.1+fi),hash(id+7.7+fi))-.5)*.62;
        vec2 dv=(fr2-o)/vec2(1.,mix(1.,.20,uStorm)); dv.y*=mix(1.,.22,uStorm);
        float R=(.10+.13*hash(id+11.))*mix(1.,.42,uStorm), v=smoothstep(R,R*.45,length(dv*vec2(1.,1.+.5*hs))*(.72+.7*texture2D(uNoise,dv*.32+hs*7.).g));
        v*=mix(.34,.80,fi/4.)*mix(1.,.55,uStorm);
        if(i<3) fa=max(fa,v); else fn=max(fn,v);
      }
    }
    col=mix(col,uAmb*.72+uKey*.42+.06,fa*.85);
  }

  // ---------------------------------------------------------------- the cable, sheave to sea
  { vec2 a=uHead, b=vec2(uEntryX,HZ-E*F/${ENTRY_Z.toFixed(1)}); float t=(p.x-a.x)/(b.x-a.x);
    if(t>=0.&&t<=1.){
      float s=uSag*(1.-.72*uTaut), tr=uTaut*.0011*sin(t*44.+uSnowT*31.)*sin(t*3.1416);
      // near the ship's side it falls faster than it runs: height goes with one over distance
      float zt=mix(${RAIL_Z.toFixed(1)},${ENTRY_Z.toFixed(1)},pow(t,1.9)), k=(1./zt-1./${ENTRY_Z.toFixed(1)})/(1./${RAIL_Z.toFixed(1)}-1./${ENTRY_Z.toFixed(1)});
      float y=mix(b.y,a.y,mix(1.-t,k,.42*(1.-.75*uTaut)))-s*4.*t*(1.-t)*.06+tr;
      float dyx=(a.y-b.y)/(a.x-b.x)*1.1, d=abs(p.y-y)/sqrt(1.+dyx*dyx);
      float wd=max(.0032*mix(1.,.34,t),px*.55), al=smoothstep(wd+px*.7,wd-px*.35,d)*mix(1.,.80,t);
      vec3 cc=uAmb*.20+uDeep*.35; float up=smoothstep(-wd,wd,(p.y-y));
      cc=mix(cc,uAmb*.62+uKey*(.35*uMoon+.4*uDawn),up*.62); cc+=LAMP*.10*uHum*(1.-t);
      cc=mix(cc,uAmb*1.05+uKey*.2,uRime*up*.7);
      col=mix(col,cc,al);
    }
    vec2 k=(p-b)*vec2(1.,4.6); float r=length(k), rp=sin(r*230.-uSnowT*2.2)*.5+.5;                       // where it goes in
    col+=(uAmb*.22+uKey*.10*uMoon)*smoothstep(.045,.004,r)*rp*(1.-uIce*.7);
    vec2 fl=(p-b-vec2(0.,.0022))/vec2(.0062,.0054); float fd=length(fl);                                 // a float the size of a bucket keeps the bight up
    vec3 fc2=mix(vec3(.50,.25,.18),vec3(.70,.68,.58),smoothstep(-.1,.1,fl.y))*(uAmb*.95+uKey*.8*max(uMoon,uDawn)*sat(.4-fl.x*.5+fl.y*.4));
    col=mix(col,fc2,smoothstep(1.12,.88,fd)*step(-.55,fl.y));
  }

  // ---------------------------------------------------------------- the station
  vec4 pg=texture2D(uPig,uv); vec4 st=texture2D(uSet,uv);
  vec3 keyL=uKey*(1.45*uMoon*(uClear+.42*uCloud+.12*uSnow+.25*uStorm+.1*uFog)*(1.-uDawn)+1.35*uDawn*(1.-.5*(uCloud+uSnow+uStorm+uFog)));
  float spill=uHum*(1.-.55*uDawn)*(.55+.45*smoothstep(1.,.05,uv.y));
  if(pg.a>.003){
    vec4 lt=texture2D(uLit,uv); vec3 al=pg.rgb/pg.a, L=lt.rgb/max(lt.a,.01);
    vec3 c=al*(uAmb*mix(.52,.92,max(uHum,max(uMoon,uDawn)))*L.b+keyL*L.r+LAMP*.18*L.g*spill);
    c=mix(c,uAmb*.95*L.b+keyL*L.r,uRime*.34*smoothstep(.45,.85,texture2D(uNoise,p*3.1).g+.25*L.r));       // hoar
    col=mix(col,c,pg.a);
  }
  if(st.a>.01){
    float s=st.r/st.a*step(.02,st.r), ic=st.g/st.a, need=1.-uRime;
    float sa=smoothstep(need-.08,need+.03,s)*st.a*step(.01,uRime);
    float up=smoothstep(.0,.5,s-need);
    vec3 sc=uAmb*mix(1.34,1.10,up)+.04+keyL*mix(.62,.40,up)+LAMP*.15*spill;
    col=mix(col,sc*(1.+(sk.b-.5)*.12),sa*step(ic,s));
    float in2=1.-smoothstep(.25,.95,uIce*.75+uRime*.35), ia=smoothstep(in2-.03,in2+.10,ic)*st.a*step(.01,uIce+uRime-.25);
    col=mix(col,uAmb*.95+keyL*.40+LAMP*.12*spill,ia*.62*step(s,ic));
  }
  // cups of the anemometer
  { vec2 k=(p-uVane); if(abs(k.x)<.075&&abs(k.y)<.03){
      vec3 c=uAmb*.42+keyL*.22+LAMP*.10*spill;
      for(int i=0;i<3;i++){ float an=uCups+float(i)*2.0944; vec2 o=vec2(cos(an)*.036,sin(an)*.0055);
        float arm=smoothstep(px,0.,abs(k.y-o.y*sat(k.x/o.x))-.0011)*step(0.,k.x*o.x)*step(abs(k.x),abs(o.x));
        vec2 cq=(k-o)/vec2(.0066+.0052*abs(sin(an)),.0100); float cup=smoothstep(1.15,.85,length(cq));
        col=mix(col,c,max(arm,cup)); col=mix(col,c*1.6+uAmb*.1,cup*smoothstep(.1,-.6,cq.x-cq.y*.6)*.6); }
  } }
  // the mast light burns while the generator does
  { vec2 k=p-uLampP; float r=length(k);
    col+=vec3(1.,.90,.68)*uLampOn*(exp(-dot(k*vec2(1.,.8),k*vec2(1.,.8))/6e-5)*1.1+.13*exp(-r*30.)+(.07+.12*(uSnow+uFog))*exp(-r*8.))*(1.-.6*uDawn);
    if(fall>.004) col+=vec3(1.,.9,.7)*max(fa,fn)*.5*exp(-r*7.)*uLampOn; }
  if(fall>.004) col=mix(col,uAmb*.80+uKey*.40+.07+LAMP*.12*spill,fn*.82);

  // ---------------------------------------------------------------- the pane: the desk behind us
  if(uHum>.003){
    vec2 k=p-vec2(uAsp*.5-.27,.385);
    float glow=exp(-dot(k*vec2(.8,1.),k*vec2(.8,1.))*5.5), low=exp(-p.y*3.4);
    float halfw=mix(.115,.046,smoothstep(-.04,.052,k.y+.05)); vec2 sh=vec2(abs(k.x)-halfw,abs(k.y+.004)-.048);
    float shade=smoothstep(.007,-.004,max(sh.x,sh.y)), bulb=exp(-dot((k+vec2(0.,.058))*vec2(.75,2.6),(k+vec2(0.,.058))*vec2(.75,2.6))*170.);
    float gone=1.-.72*uDawn;
    float arm=smoothstep(.004,.0,abs(k.x-.02-(k.y-.045)*.35))*step(.045,k.y)*smoothstep(.30,.05,k.y);
    float mouth=smoothstep(1.,.75,length((k+vec2(0.,.052))/vec2(.108,.0135)));
    col+=LAMP*uHum*gone*(.040*glow+.020*low+shade*(.125-.60*(k.y+.05))+.075*arm+.05*bulb+.095*mouth);
    col=mix(col,vec3(.21,.195,.165),.055*uHum*gone);
  }

  // ---------------------------------------------------------------- paper
  float tooth=texture2D(uNoise,gl_FragCoord.xy*uTooth).b-.5;
  float lum=dot(col,vec3(.3,.55,.15));
  col+=col*tooth*.12+tooth*.020;
  col=mix(vec3(lum),col,.93); col*=1.+.16*uStorm+.06*uCloud*(1.-uDawn);
  vec2 vg=(uv-.5)*vec2(1.,1.05); col*=1.-.26*pow(dot(vg,vg)*2.,1.6);
  col=col/(1.+max(vec3(0.),col-.72)*.55);
  gl_FragColor=vec4(col,1.);
}`.replace(/SHIPZ/g, SHIP_Z.toFixed(1)).replace(/BACKZ/g, BACK_Z.toFixed(1));

// ------------------------------------------------------------------ the scene's own clockwork
const DEFAULTS = { weather: 'clear', moon: 0.9, ice: 0, ship: null, boat: null, lampDepth: null, hum: 1, dawn: 0, swell: 0.2, surfaced: 0 };
// seconds to do about two thirds of the way
const EASE = { weather: 3.2, moon: 3, ice: 4, hum: 0.22, humUp: 0.7, dawn: 6, swell: 4, surfaced: 3.4, lamp: 1.6, lampOn: 0.7, shipSeen: 1.6, rime: 9 };
// wind waves: length in metres, heading, share of the height, speed factor
const SWELL = [[112, 1.40, 0.36], [67, 1.02, 0.27], [41, 1.80, 0.19], [25, 0.74, 0.11], [14, 1.5, 0.07]];

export function createScene(canvas, options = {}) {
  const mq = options.reducedMotion === undefined && typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const still = () => options.reducedMotion ?? !!(mq && mq.matches);
  const want = { ...DEFAULTS }, cur = { clear: 1, cloud: 0, snow: 0, storm: 0, fog: 0, moon: 0.9, ice: 0, hum: 1, dawn: 0, swell: 0.2, surfaced: 0, lamp: 0, lampOn: 0, shipX: 0, shipV: 0, shipSeen: 0, boatX: 0, boatSeen: 0, rime: 0, slick: 0, slickX: 0 };
  const T = { sea: 0, snow: 0, cups: 0, tw: 0, c1: [0.13, 0.4], c2: [0.7, 0.2], rip: [[0, 0], [0, 0], [0, 0]], ph: SWELL.map((_, i) => i * 1.9), flick: 0 };
  const slick = { on: 0, x: 0 };
  let fresh = true, dirty = true, dead = false, lay = layoutFor(3.5), W = 0, H = 0, scale = 1, view = null, slow = 0, seen = 0, skip = 0, every = 1, since = -1.5, tries = 0, held = 0;

  function set(part, how = {}) {
    if (!part) return;
    const n = (v, d) => typeof v === 'number' && isFinite(v) ? clamp(v) : d;
    if (WEATHERS.includes(part.weather)) want.weather = part.weather;
    for (const k of ['moon', 'ice', 'hum', 'dawn', 'swell', 'surfaced']) if (k in part) want[k] = n(part[k], want[k]);
    if ('lampDepth' in part) want.lampDepth = part.lampDepth == null ? null : n(part.lampDepth, 0);
    if ('ship' in part) want.boat = part.ship && part.ship.kind === 'boat' ? { x: n(part.ship.x, .4) } : null;
    if ('ship' in part) { const x = part.ship && part.ship.kind !== 'boat' && n(part.ship.x, null); if (x == null) want.ship = null; else { if (want.ship == null && cur.shipSeen < 0.05) { cur.shipX = x; cur.shipV = 0; } want.ship = { x }; } }
    if (fresh || how.instant) settle();
    dirty = true;
  }

  function settle() {
    for (const w of WEATHERS) cur[w] = w === want.weather ? 1 : 0;
    for (const k of ['moon', 'ice', 'hum', 'dawn', 'swell', 'surfaced']) cur[k] = want[k];
    if (want.lampDepth != null) cur.lamp = want.lampDepth; cur.lampOn = want.lampDepth == null ? 0 : 1;
    if (want.ship) cur.shipX = want.ship.x; cur.shipV = 0; cur.shipSeen = want.ship ? 1 : 0;
    if (want.boat) cur.boatX = want.boat.x; cur.boatSeen = want.boat ? 1 : 0;
    cur.rime = rimeGoal(); cur.slick = slick.on; cur.slickX = slick.x; dirty = true;
  }
  const rimeGoal = () => clamp(Math.max(want.ice * 0.55, want.weather === 'snow' ? 0.82 : 0, want.weather === 'storm' ? 0.22 : 0));

  function setEchoes(list) {
    // A very large thing just under the surface smooths the water over itself. That is all the window ever shows of it.
    const s = (list || []).filter(e => e && e.kind === 'singer').sort((a, b) => a.depth - b.depth)[0];
    slick.on = s && s.depth < 0.24 ? smooth(0.24, 0.08, s.depth) : 0;
    if (slick.on) { slick.x = (clamp(s.x) - 0.5) * lay.aspect * 0.55; if (cur.slick < 0.02) cur.slickX = slick.x; }
    dirty = true;
  }

  // returns true while anything is still changing
  function step(dt) {
    let moving = false;
    const go = (k, to, tau) => { const d = to - cur[k]; if (Math.abs(d) < 5e-4) { cur[k] = to; return; } cur[k] += d * (1 - Math.exp(-dt / tau)); moving = true; };
    for (const w of WEATHERS) go(w, w === want.weather ? 1 : 0, EASE.weather);
    for (const k of ['moon', 'ice', 'dawn', 'swell', 'surfaced']) go(k, want[k], EASE[k]);
    go('hum', want.hum, want.hum < cur.hum ? EASE.hum : EASE.humUp);
    if (want.lampDepth != null) { if (cur.lampOn < 0.02) cur.lamp = Math.min(want.lampDepth, 0.02); go('lamp', want.lampDepth, EASE.lamp); }
    go('lampOn', want.lampDepth == null ? 0 : 1, EASE.lampOn);
    go('shipSeen', want.ship ? 1 : 0, EASE.shipSeen); go('rime', rimeGoal(), EASE.rime); go('slick', slick.on, 1.8); go('slickX', slick.x, 5);
    if (want.boat && cur.boatSeen < 0.02) cur.boatX = want.boat.x + 0.3; // round the rock, and in
    go('boatSeen', want.boat ? 1 : 0, 1.3); if (want.boat) go('boatX', want.boat.x, 4.5);
    if (want.ship) { // she has way on: no sudden starts, no sudden stops
      const w = 0.55, d = want.ship.x - cur.shipX;
      if (Math.abs(d) > 2e-4 || Math.abs(cur.shipV) > 1e-4) { const a = w * w * d - 2 * w * cur.shipV; cur.shipV += a * dt; cur.shipX += cur.shipV * dt; moving = true; }
    }
    return moving;
  }

  function tick(dt) {
    const wind = cur.clear * 0.3 + cur.cloud * 0.55 + cur.snow * 0.4 + cur.storm * 2.6 + cur.fog * 0.08, wrap = v => v - Math.floor(v);
    T.sea += dt; T.snow += dt; T.tw = wrap(T.tw + dt * 0.02); T.cups = (T.cups - dt * (0.5 + wind * 4.6)) % TAU;
    T.c1[0] = wrap(T.c1[0] - dt * 0.0017 * wind); T.c1[1] = wrap(T.c1[1] + dt * 0.0006 * wind); T.c2[0] = wrap(T.c2[0] - dt * 0.0054 * wind); T.c2[1] = wrap(T.c2[1] + dt * 0.0013 * wind);
    const f = 0.55 + cur.swell * 0.7;
    T.rip[0][0] = wrap(T.rip[0][0] - dt * 0.035 * f); T.rip[0][1] = wrap(T.rip[0][1] + dt * 0.055 * f);
    T.rip[1][0] = wrap(T.rip[1][0] + dt * 0.016 * f); T.rip[1][1] = wrap(T.rip[1][1] + dt * 0.012 * f);
    T.rip[2][0] = wrap(T.rip[2][0] - dt * 0.0022 * f); T.rip[2][1] = wrap(T.rip[2][1] + dt * 0.0042 * f);
    SWELL.forEach(([L], i) => { T.ph[i] = (T.ph[i] + dt * Math.sqrt(9.81 * TAU / L) * 0.86) % TAU; });
    if (T.snow > 1000) T.snow -= 1000;
  }

  // everything a painter of either kind needs to know this instant
  function facts() {
    const amp = 0.16 + 5.2 * Math.pow(cur.swell, 1.8);
    const waves = SWELL.map(([L, th, share], i) => { const k = TAU / L; return [Math.cos(th) * k, Math.sin(th) * k, amp * share * 0.92, T.ph[i]]; });
    const span = lay.aspect / 2 + 0.16, roll = Math.sin(T.ph[1] * 1) * 0.05 * cur.swell * cur.swell, lift = Math.sin(T.ph[0]) * 2.2 * cur.swell * cur.swell;
    // the lamps sag before they go: the mast light follows the current with a small shiver while it is changing
    const shiver = Math.abs(cur.hum - want.hum) > 0.03 && !still() ? 0.75 + 0.25 * Math.sin(T.snow * 41) * Math.sin(T.snow * 17.3) : 1;
    return { pal: paletteFor({ ...cur }), waves, ship: [mix(-span, span, cur.shipX), cur.shipSeen, roll, lift], boat: [mix(-span, span, cur.boatX), cur.boatSeen, Math.sin(T.ph[1]) * .8 + Math.sin(T.ph[2] * 1.3) * .4], hum: cur.hum * shiver };
  }

  // ---------------------------------------------------------------- WebGL
  function glView(gl) {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s; };
    const pr = gl.createProgram(), vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, FRAG);
    gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(pr) || 'link');
    gl.useProgram(pr);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    const loc = {}, U = n => n in loc ? loc[n] : (loc[n] = gl.getUniformLocation(pr, n));
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    const names = ['uNoise', 'uWaves', 'uStroke', 'uPig', 'uLit', 'uSet', 'uShipT', 'uStars'], tex = names.map((n, i) => { gl.uniform1i(U(n), i); return gl.createTexture(); });
    const data = (i, N, px) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[i]); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4); };
    const image = (i, c) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[i]); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); };
    data(0, 512, bakeNoise(512)); data(1, 256, bakeWaves(256)); data(2, 1024, bakeStrokes(1024)); image(6, paintShip());
    return {
      paint(w, h) { const s = paintStation(w, h, lay); image(3, s.pig); image(4, s.lit); image(5, s.set); image(7, paintStars(w, Math.ceil(h * (1 - HORIZON)), lay, h)); },
      draw() {
        const f = facts(), one = (n, v) => gl.uniform1f(U(n), v), two = (n, v) => gl.uniform2f(U(n), v[0], v[1]);
        gl.viewport(0, 0, canvas.width, canvas.height);
        two('uRes', [canvas.width, canvas.height]); one('uAsp', lay.aspect); two('uMoonP', lay.moon); one('uDawnX', lay.dawn); one('uBackX', lay.back); one('uHillX', lay.hills); one('uBandX', lay.orion - 0.62); one('uSkerryX', lay.skerry); one('uEntryX', lay.entry);
        two('uHead', [lay.head, lay.headY]);
        const M = FOCAL / RAIL_Z, mastTop = HORIZON + (4.255 - EYE_DECK) * M; two('uLampP', [lay.mast, mastTop]); two('uVane', [lay.mast - 0.55 * M, HORIZON + (4.08 - EYE_DECK) * M]);
        for (const [n, k] of [['uClear', 'clear'], ['uCloud', 'cloud'], ['uSnow', 'snow'], ['uStorm', 'storm'], ['uFog', 'fog'], ['uMoon', 'moon'], ['uIce', 'ice'], ['uRime', 'rime'], ['uDawn', 'dawn'], ['uSwell', 'swell'], ['uBack', 'surfaced']]) one(n, cur[k]);
        one('uHum', f.hum); one('uLampOn', f.hum); one('uSag', 1); one('uTaut', cur.storm); one('uCups', T.cups); one('uSeas', T.sea); one('uSnowT', T.snow); one('uTw', T.tw);
        one('uTooth', (canvas.height > 700 ? 0.6 : 1) / 512);
        gl.uniform4f(U('uShip'), ...f.ship); gl.uniform3f(U('uBoat'), ...f.boat); two('uLamp', [cur.lamp, cur.lampOn]); two('uSlick', [cur.slickX, cur.slick]);
        gl.uniform2fv(U('uDrift[0]'), [...T.c1, ...T.c2]); gl.uniform2fv(U('uRip[0]'), T.rip.flat());
        f.waves.forEach((w, i) => gl.uniform4f(U('uWk' + i), ...w));
        ['uZen', 'uMid', 'uHor', 'uCL', 'uCD', 'uDeep', 'uKey', 'uAmb'].forEach((n, i) => gl.uniform3f(U(n), ...f.pal[i]));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
      drop() { tex.forEach(t => gl.deleteTexture(t)); gl.deleteBuffer(buf); gl.deleteProgram(pr); gl.deleteShader(vs); gl.deleteShader(fs); },
    };
  }

  // ---------------------------------------------------------------- plain 2D, for machines without WebGL
  function flatView(g) {
    const ship = paintShip(); let st = null, stars = null, tint = null, lastKey = '', r0 = [];
    { const r = rng(12); for (let i = 0; i < 900; i++) r0.push([r(), r(), r(), r()]); }
    // one dab of the brush: pointed where it lands, ragged where it lifts
    const dab = (x, y, L, t, tilt = 0) => { const k = tilt * L; g.beginPath(); g.moveTo(x - L, y + k); g.quadraticCurveTo(x - L * 0.35, y - t * 1.5, x + L * 0.7, y - k - t * 0.5); g.lineTo(x + L * 0.48, y - k); g.lineTo(x + L, y - k + t * 0.2); g.quadraticCurveTo(x + L * 0.1, y + t * 1.3, x - L, y + k); g.fill(); };
    return {
      flat: true,
      paint(w, h) { st = paintStation(w, h, lay); stars = paintStars(w, Math.ceil(h * (1 - HORIZON)), lay, h); const d = stars.getContext('2d'), im = d.getImageData(0, 0, stars.width, stars.height); for (let i = 0; i < im.data.length; i += 4) { const v = Math.max(im.data[i], im.data[i + 1]); im.data[i + 3] = v; im.data[i] = im.data[i + 1] = 236; im.data[i + 2] = 224; } d.putImageData(im, 0, 0); tint = null; },
      draw() {
        const w = canvas.width, h = canvas.height, f = facts(), [zen, mid, hor, cl, cd, deep, key, amb] = f.pal, hz = h * (1 - HORIZON), X = x => w / 2 + x * h, Y = y => (1 - y) * h;
        const grad = (y0, y1, stops) => { const q = g.createLinearGradient(0, y0, 0, y1); stops.forEach(([t, c]) => q.addColorStop(t, c)); return q; };
        g.globalAlpha = 1; g.fillStyle = grad(0, hz, [[0, css(zen)], [0.55, css(mid)], [1, css(hor)]]); g.fillRect(0, 0, w, hz + 1);
        g.globalAlpha = clamp((1 - cur.dawn * 2.4) * cur.clear * (0.35 + 0.65 * (1 - f.hum)) * (1 - 0.6 * cur.moon)); if (g.globalAlpha > 0.01) g.drawImage(stars, 0, 0, w, hz);
        const glow = (x, y, rad, c, a) => { const q = g.createRadialGradient(x, y, 0, x, y, rad); q.addColorStop(0, css(c, a)); q.addColorStop(0.35, css(c, a * 0.4)); q.addColorStop(1, css(c, 0)); g.globalAlpha = 1; g.fillStyle = q; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); };
        const open = cur.clear + 0.5 * cur.cloud + 0.2 * cur.storm, [mx, my] = [X(lay.moon[0]), Y(lay.moon[1])];
        glow(mx, my, h * 0.6, key, 0.5 * cur.moon * open * (1 - cur.dawn)); if (cur.dawn > 0.02) glow(X(lay.dawn), hz, h * 1.1, [1, 0.83, 0.6], 0.5 * cur.dawn * cur.clear);
        if (cur.moon > 0.02) { g.globalAlpha = cur.moon * (cur.clear + 0.25 * cur.cloud) * (1 - 0.6 * cur.dawn); g.fillStyle = '#f4eedb'; g.beginPath(); g.arc(mx, my, 0.0315 * h, 0, TAU); g.fill(); }
        // cloud in long dabs
        const cov = 0.10 * cur.clear + 0.75 * cur.cloud + 0.9 * cur.storm + 0.5 * cur.snow + 0.3 * cur.fog;
        for (let i = 0; i < 260; i++) { const [a, b, c, d] = r0[i]; g.globalAlpha = 0.32 * cov * (0.4 + 0.6 * d); g.fillStyle = css(mix3(cd, cl, c * c)); const y = Math.pow(b, 0.8) * hz * 0.93, L = (0.1 + 0.4 * c) * h * (0.4 + 0.6 * (1 - y / hz)); const cx = ((a + T.c1[0] * (1 + d)) % 1) * w * 1.2 - w * 0.1; for (let j = 0; j < 4; j++) dab(cx + (j * 0.37 % 1 - 0.5) * L, y + (j - 1.5) * L * 0.055, L * (0.55 + 0.2 * j % 0.5), L * 0.035, 0.07); }
        // far country, and the skerry with its perch
        const land = clamp((1 - cur.fog) * (1 - cur.snow) * (1 - 0.8 * cur.storm)), x0 = X(lay.hills);
        for (let k = 0; k < 2; k++) { g.globalAlpha = land * 0.9; g.fillStyle = css(mix3(mix3(amb, key, 0.35 * Math.max(cur.moon, cur.dawn) - 0.1 * k), hor, 0.5 - 0.2 * k)); g.beginPath(); g.moveTo(x0, hz); for (let i = 0; i <= 60; i++) { const u = i / 60, m = Math.min(1, u * 3) * (0.045 + 0.016 * Math.sin(u * 17 + k * 2) + 0.010 * Math.sin(u * 41 + k * 5) + 0.008 * r0[i + 70 * k][0]) * (1 - 0.45 * k); g.lineTo(mix(x0, w, u), hz - m * h); } g.lineTo(w, hz); g.fill(); }
        // sea
        g.globalAlpha = 1; g.fillStyle = grad(hz, h, [[0, css(mix3(hor, deep, 0.35))], [0.3, css(mix3(mid, deep, 0.6))], [1, css(deep)]]); g.fillRect(0, hz, w, h - hz);
        for (let i = 0; i < 640; i++) {
          const [a, b, c, d] = r0[i], dd = Math.pow(b, 1.9), y = hz + dd * (h - hz), L = (0.01 + dd * 0.16) * h * (0.4 + c), lift = Math.sin(T.ph[i % 5] + a * 40) * dd * h * 0.05 * cur.swell, x = ((a + T.rip[2][0] * (1 + d)) % 1) * w;
          const pathv = Math.exp(-(((x - mx) / (h * (0.05 + 0.3 * dd))) ** 2)) * cur.moon * open * (1 - cur.dawn), foam = cur.storm * (d > 0.62 ? 1 : 0);
          const ice = d < cur.ice * 0.4 ? 1 : 0, col = foam || ice ? mix3(amb, key, 0.3) : mix3(mix3(deep, mid, c), key, clamp(pathv));
          g.globalAlpha = clamp(0.16 + pathv * 0.6 + foam * 0.35 + ice * 0.5); g.fillStyle = css(col); dab(x, y + lift, L, Math.max(0.6, L * (0.035 + 0.05 * foam + 0.06 * ice)));
        }
        { const m = FOCAL / 230 * h, sx = X(lay.skerry), sy = Y(HORIZON - EYE * FOCAL / 230); g.globalAlpha = clamp(1 - 0.6 * cur.snow - 0.8 * cur.fog); g.fillStyle = css(mix3(deep, amb, 0.12)); g.beginPath(); g.moveTo(sx - 27 * m, sy); for (const [a, b] of [[-19, 2.2], [-12, 3], [-7, 5], [-2, 5.4], [1, 8.6], [5, 9.4], [9, 7], [13, 3.4], [19, 2.4], [26, 0]]) g.lineTo(sx + a * m, sy - b * m); g.fill(); g.fillRect(sx + 6 * m, sy - 15 * m, Math.max(1, 0.3 * m), 9 * m); g.fillRect(sx + 5.2 * m, sy - 16 * m, 1.9 * m, 2 * m); }
        if (cur.surfaced > 0.01) { const m = FOCAL / BACK_Z * h, by = Y(HORIZON - EYE * FOCAL / BACK_Z); g.save(); g.beginPath(); g.rect(0, 0, w, by); g.clip(); g.globalAlpha = 1; g.translate(X(lay.back), by + (1 - cur.surfaced) * 40 * m); g.fillStyle = css(mix3(deep, [0, 0, 0], 0.4)); g.strokeStyle = css(mix3(amb, key, 0.7)); g.lineWidth = Math.max(1, 0.005 * h); g.beginPath(); g.moveTo(-165 * m, 0); g.bezierCurveTo(-120 * m, -46 * m, -20 * m, -34 * m, 135 * m, 0); g.fill(); g.stroke(); g.restore(); }
        if (cur.boatSeen > 0.01) {
          const m = FOCAL / 70 * h, bx = X(f.boat[0]), by = Y(HORIZON - EYE * FOCAL / 70); g.save(); g.globalAlpha = cur.boatSeen; g.fillStyle = '#5c615a'; g.fillRect(bx - 2.65 * m, by - 2.8 * m, 1.9 * m, 2.2 * m); g.fillRect(bx - .6 * m, by - 4.3 * m, Math.max(1, .08 * m), 3.6 * m);
          g.fillStyle = '#26383a'; g.beginPath(); g.moveTo(bx - 3.9 * m, by); g.lineTo(bx - 4 * m, by - 1.1 * m); g.lineTo(bx, by - .95 * m); g.lineTo(bx + 4.9 * m, by - 1.6 * m); g.lineTo(bx + 4.2 * m, by); g.fill(); g.restore(); glow(bx - .55 * m, by - 4.4 * m, .03 * h, [1, .93, .76], .9 * cur.boatSeen);
        }
        if (cur.shipSeen > 0.01) {
          const m = FOCAL / SHIP_Z * h, sw = 136 * m, shh = 32 * m, sx = X(f.ship[0]) - 68 * m, sy = Y(HORIZON - EYE * FOCAL / SHIP_Z) - 26 * m; g.save(); g.beginPath(); g.rect(0, 0, w, sy + 26 * m); g.clip();
          g.globalAlpha = cur.shipSeen; g.drawImage(ship, 0, 0, 1088, 256, sx, sy, sw, shh); g.globalCompositeOperation = 'screen'; g.globalAlpha = cur.shipSeen * 0.8; g.drawImage(ship, 0, 256, 1088, 256, sx, sy, sw, shh); g.restore();
          glow(sx + 120.6 * m, sy + 4.6 * m, 0.022 * h, [1, 0.96, 0.85], 0.9 * cur.shipSeen); glow(sx + 23.3 * m, sy - 5 * m, 0.022 * h, [1, 0.96, 0.85], 0.9 * cur.shipSeen);
        }
        if (cur.lampOn > 0.01) { g.save(); g.translate(X(lay.entry), Y(HORIZON - EYE * FOCAL / ENTRY_Z)); g.scale(1, 0.24); glow(0, 0, h * (0.16 + 0.3 * cur.lamp), mix3([1, 0.8, 0.5], [0.42, 0.7, 0.55], cur.lamp), cur.lampOn * mix(0.95, 0.35, cur.lamp)); g.restore(); }
        if (cur.snow + cur.fog + cur.storm > 0.01) { g.globalAlpha = clamp(0.75 * cur.snow + 0.9 * cur.fog + 0.3 * cur.storm); g.fillStyle = grad(hz - 0.3 * h, hz + 0.35 * h, [[0, css(hor, 0)], [0.46, css(hor)], [1, css(hor, 0)]]); g.fillRect(0, hz - 0.3 * h, w, 0.65 * h); }
        g.globalAlpha = 0.9; g.strokeStyle = css(mix3(deep, amb, 0.45)); g.lineWidth = Math.max(1, 0.0045 * h); g.beginPath(); g.moveTo(X(lay.head), Y(lay.headY)); g.quadraticCurveTo(X(mix(lay.head, lay.entry, 0.5)), Y(0.39), X(lay.entry), Y(HORIZON - EYE * FOCAL / ENTRY_Z)); g.stroke();
        // the station: pigment times light, remade only when the light has changed
        const k = [key, amb, [f.hum, cur.dawn, cur.moon]].flat().map(v => Math.round(v * 40)).join();
        if (!tint || k !== lastKey) {
          lastKey = k; tint = makeCanvas(w, h); const t = tint.getContext('2d'); t.drawImage(st.lit, 0, 0); const im = t.getImageData(0, 0, w, h), pg = st.pig.getContext('2d').getImageData(0, 0, w, h).data, ks = 1.3 * Math.max(cur.moon * open, cur.dawn), hs = 0.3 * f.hum, warm = [1, 0.74, 0.42];
          for (let i = 0; i < pg.length; i += 4) if (pg[i + 3]) { const a = im.data[i] / 255, b = im.data[i + 1] / 255, c = im.data[i + 2] / 255; for (let j = 0; j < 3; j++) im.data[i + j] = pg[i + j] * (amb[j] * 0.6 * c + key[j] * a * ks + warm[j] * b * hs); im.data[i + 3] = pg[i + 3]; }
          t.putImageData(im, 0, 0);
        }
        g.globalAlpha = 1; g.drawImage(tint, 0, 0);
        for (const [q, v] of [[0.03, 0.9], [0.13, 0.22]]) glow(X(lay.mast), Y(HORIZON + (4.255 - EYE_DECK) * FOCAL / RAIL_Z), q * h, [1, 0.9, 0.68], v * f.hum);
        const fall = Math.max(cur.snow, cur.storm * 0.7); if (fall > 0.01) { g.strokeStyle = g.fillStyle = css(mix3(amb, key, 0.6)); for (let i = 0; i < 420; i++) { const [a, b, c, d] = r0[i + 400], z = 0.3 + c, x = ((a + T.snow * 0.02 * z * (1 + 14 * cur.storm)) % 1) * w, y = ((b + T.snow * 0.09 * z * (1 + cur.storm * 2)) % 1) * h, q = 0.0042 * h * z; g.globalAlpha = fall * (0.3 + 0.5 * d); g.beginPath(); g.ellipse(x, y, q * (1 + 5 * cur.storm), q * (1 - 0.6 * cur.storm), 0.35, 0, TAU); g.fill(); } }
        if (f.hum > 0.01) glow(w - 0.3 * h, 0.72 * h, 0.6 * h, [1, 0.74, 0.42], 0.09 * f.hum * (1 - 0.7 * cur.dawn));
        g.globalAlpha = 1;
      },
      drop() {},
    };
  }

  let gl = null;
  function begin() {
    const attrs = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' };
    if (!options.flat) {
      // try the shader on a spare canvas first: once a canvas has given out a WebGL context it can never give out a 2D one
      try { const probe = makeCanvas(4, 4), t = probe.getContext('webgl', attrs); if (t) { const hp = t.getShaderPrecisionFormat(t.FRAGMENT_SHADER, t.HIGH_FLOAT); if (hp && hp.precision >= 20 && t.getParameter(t.MAX_TEXTURE_IMAGE_UNITS) >= 8) gl = canvas.getContext('webgl', attrs); t.getExtension('WEBGL_lose_context')?.loseContext(); } } catch { gl = null; }
    }
    if (gl) { try { view = glView(gl); return; } catch (err) { console.warn('scene: the shader would not run', err); view = null; return; } }
    const g = canvas.getContext('2d'); if (g) view = flatView(g);
  }
  const lost = e => { e.preventDefault(); view = null; }, back = () => { try { view = glView(gl); W = 0; resize(); } catch (err) { console.warn(err); } };
  canvas.addEventListener('webglcontextlost', lost); canvas.addEventListener('webglcontextrestored', back);

  function resize() {
    if (dead) return;
    const cw = canvas.clientWidth || canvas.width, ch = canvas.clientHeight || canvas.height; if (!cw || !ch) return;
    let d = Math.min((typeof devicePixelRatio === 'number' && devicePixelRatio) || 1, 2); d = Math.min(d, Math.sqrt((view && view.flat ? 0.6e6 : 1.2e6) / (cw * ch)));
    const w = Math.max(2, Math.round(cw * d)), h = Math.max(2, Math.round(ch * d));
    if (w !== W || h !== H) { W = w; H = h; lay = layoutFor(w / h); if (view) view.paint(W, H); }
    fit(); dirty = true;
  }
  function fit() { const w = Math.max(2, Math.round(W * scale)), h = Math.max(2, Math.round(H * scale)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } }

  function frame(dt) {
    if (dead) return;
    if (!W) resize(); if (!W) return;
    dt = typeof dt === 'number' && dt > 0 ? dt : 1 / 60; if (dt >= 1) dt /= 1000;   // seconds or milliseconds, whichever the caller keeps
    // if the machine cannot keep up, paint fewer pixels, then fewer frames; when it has had room for a while, try again
    if (options.adaptive !== false && !still() && view && !view.flat && dt < 1 && ++seen > 8) {
      slow = mix(slow, Math.min(dt, 0.12), 0.1); since += dt;
      if (slow > 0.0235 && since > 1.2) {
        if (scale > 0.41) { scale = Math.max(0.4, scale * clamp(Math.sqrt(0.017 / slow), 0.6, 0.88)); fit(); } else every = Math.min(4, every + 1);
        since = 0; slow = 0.017;
      } else if (slow < 0.0178 && since > 15 && tries < 2 && (scale < 1 || every > 1)) { tries++; every = 1; scale = tries === 1 ? 1 : Math.min(1, scale * 1.2); fit(); since = 0; }
    }
    const d = Math.min(dt, 0.1), moving = step(d);
    if (still()) { if (!moving && !dirty) return; } else tick(d);
    held += dt;
    if (view && view.flat && held < 0.12 && !dirty) return;
    if (every > 1 && ++skip % every && !dirty) return;
    held = 0; dirty = false; fresh = false;
    if (view) view.draw();
  }

  function destroy() { if (dead) return; dead = true; canvas.removeEventListener('webglcontextlost', lost); canvas.removeEventListener('webglcontextrestored', back); if (view) view.drop(); view = null; }

  begin(); resize();
  return { set, setEchoes, resize, frame, destroy, setReducedMotion(v) { options.reducedMotion = !!v; dirty = true; } };
}
