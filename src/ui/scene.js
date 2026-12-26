// The view from the window of Station Skarv: sea, sky, and the few things the station owns outside.
//
//   createScene(canvas, { reducedMotion, flat, adaptive }) -> { set(partialScene, {instant}), setEchoes(list), resize(), frame(dt), destroy() }
//
// Besides the fields of the game's own scene (weather, moon, ice, ship, lampDepth, hum, dawn, swell, surfaced), set() takes some of its own:
//   view: 'window' (default)   what the operator sees over the rail. Good at any shape, a strip of a desk or the whole screen.
//         'outside'            the station itself from the water, small and lit on its rock, for a title, a night card or an ending. Everything
//                              else works the same in it: weather, moon, dawn, hum (the windows go dark), surfaced (she lies alongside).
//                              Station on the right, moon on the left; the quiet sky for words is the upper middle and right.
//                              Changing view dips to black and up again in about a second; with {instant:true} it is a cut.
//   aurora: 0..1 (default 0)   a green band low in the sky with snow showers in front of it. Wants weather 'clear'.
//   moonLow: 0..1 (default 0)  the moon going down: low, large and yellow. A cloud passes while she is moved.
//   moon is both her shape and her light. If it falls by nearly half or more while the player is watching, a cloud has gone over her and
//                              her shape is kept; it changes only with {instant:true}, or when the number does not fall that far.
//   glass: 0..1 (default 1)    the desk lamp's reflection in the pane. 0 when the picture is shown without the desk in front of it.
// The canvas is painted at up to 2.1 million pixels and fewer if the machine cannot keep up. Call resize() when its box changes.
//
// How it is made. Distances are metres and heights are true: the eye is 7.5 m over the sea, the rail stands 8 m away, the singer comes up
// at 50 m and the freighter passes at 900 m. A fragment shader works out sea and sky; every pixel first asks a baked sheet of brush strokes
// "which stroke am I part of?" and takes its colour from that stroke's place, which is what makes it paint and not a render. The station
// itself (rail, mast, winch, or the hut on its rock) is painted once per size with a 2D canvas, as pigment plus how much each light reaches
// it, so one painting can stand in any weather. The window looks south: moon and dawn are both to the left, and the key light comes from there.
//
// Without WebGL the same palette, layout and station are drawn with a plain 2D context, more simply and a few times a second.

// ------------------------------------------------------------------ measures
const EYE = 7.5;           // metres above the sea
const FOCAL = 1.7;         // in canvas heights
const HORIZON = 0.5;       // canvas heights from the bottom
const RAIL_Z = 8;          // the plane the station's ironwork stands in
const EYE_DECK = 2.4;      // eye above the deck
const ROCK_Z = 60;         // from outside, the station on its rock
const DECK = EYE - EYE_DECK; // the deck above the sea
const SHIP_Z = 900, SHIP_LEN = 130;
const TOW_Z = 560;         // the boat ahead of her on a rope: a little nearer than the truth, or she would be three pixels
const BACK_Z = 50, ENTRY_Z = 72;   // on a narrow window she lies farther off, or there would be nothing in it but her side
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
function layoutFor(aspect, view) {
  if (view === 'outside') return outsideFor(aspect);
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
    back: -0.255 * aspect + mix(0.32, 0.46, wide), backZ: mix(66, BACK_Z, smooth(0.8, 1.7, aspect)),
    orion: mix(0.06, -0.07 * aspect, wide),
    ring: -0.375 * aspect,
    lamp: [0.462 * aspect, 0.4],
    hills: mix(0.02, 0.28, wide),
    skerry: -0.43 * aspect,
  };
}

// The same place seen from a boat to the south-west of it: the hut, the deck on its iron legs, the mast, and a great deal of weather.
function outsideFor(aspect) {
  const inside = layoutFor(aspect), at = mix(0.02, 0.225 * aspect, smooth(0.6, 1.5, aspect)), M = FOCAL / ROCK_Z, X = m => at + m * M, Y = h => HORIZON + (h - EYE) * M;
  return { ...inside, view: 'outside', at, skerry: at + 1 * M, mast: X(-6.2), lampY: Y(DECK + 4.255), win: [X(-2.5), X(3.4), Y(DECK + 1.6)], hills: mix(0.02, 0.05 * aspect, smooth(1, 2, aspect)),
    entry: X(-16.5), back: at - mix(0.62, 1.0, smooth(1, 2.6, aspect)), backZ: 62, moon: [-0.27 * aspect, 0.80], orion: mix(-0.1, -0.06 * aspect, smooth(1, 3.2, aspect)) };
}

// ------------------------------------------------------------------ palette
// zenith, middle, horizon, cloud light, cloud dark, deep water, key light, ambient
const PAL = {};
for (const [k, v] of Object.entries({
  dark:   ['#0a131d', '#14232f', '#2d434d', '#2f4049', '#0c151d', '#0a151d', '#5c6e74', '#2d3f48'],
  clear:  ['#1a2834', '#2e4353', '#5b727c', '#9aa9a8', '#2b3b47', '#14222c', '#d8dccb', '#4e636d'],
  cloud:  ['#2a3741', '#40505a', '#83928d', '#9aa8a1', '#222d36', '#131f27', '#b6c1b9', '#5e7179'],
  snow:   ['#2b3943', '#465761', '#86969b', '#93a0a0', '#2d3b45', '#15242d', '#c4cecb', '#7b8d94'],
  storm:  ['#141d24', '#28353d', '#7d8f90', '#98a69d', '#10181f', '#0c181e', '#b6c3bb', '#5e7177'],
  fog:    ['#46545b', '#54636a', '#5f6e73', '#6b797c', '#4b5a61', '#33434a', '#7f8d8f', '#5d6d73'],
  first:  ['#1b3547', '#456b7c', '#a7b7a7', '#97a3a2', '#364b58', '#152d39', '#c9b89e', '#5b7683'],
  dawn:   ['#6791a5', '#b3c7bd', '#f4d1a2', '#f8d2b0', '#7c95a2', '#2c5763', '#ffdaa6', '#9fb7bd'],
  dawnDull: ['#647a85', '#92a2a2', '#cacbba', '#c8cabd', '#687e89', '#34505b', '#dbd0b5', '#94a7ac'],
})) PAL[k] = v.map(hex);
const blend = (a, b, t) => a.map((c, i) => mix3(c, b[i], t));

function paletteFor(s) {
  const lit = smooth(0, 0.75, s.moon);
  const night = { clear: blend(PAL.dark, PAL.clear, lit) };
  for (const k of ['cloud', 'snow', 'storm', 'fog']) night[k] = blend(blend(PAL.dark, PAL[k], 0.62), PAL[k], lit * 0.6 + 0.4 * s.hum);
  let p = night.clear.map(() => [0, 0, 0]);
  for (const k of WEATHERS) p = p.map((c, i) => c.map((v, j) => v + night[k][i][j] * s[k]));
  const dull = clamp(s.cloud * 0.45 + s.snow * 0.85 + s.storm * 0.9 + s.fog);
  const d1 = smooth(0, 0.45, s.dawn), d2 = smooth(0.35, 1, s.dawn);
  p = blend(p, blend(PAL.first, PAL.dawnDull, dull * 0.6), d1);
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
  const out = lay.view === 'outside', S = FOCAL * H / (out ? ROCK_Z : RAIL_Z);   // pixels to the metre in the plane of the rail
  const X = m => W / 2 + m * S + (out ? lay.at * H : 0), Y = h => H * (1 - HORIZON) - (h - EYE_DECK) * S, x_ = s => s * RAIL_Z / FOCAL;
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
    for (let i = 0, k = 10 + (x1 - x0) * (h1 - h0) * (out ? 7 : 160); i < k; i++) {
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

  if (out) { outside(); return { pig, lit, set }; }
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
      for (let k = 0; k < 31; k++) { const u = (k - 15) / 16, z = Math.sqrt(1 - u * u); b.strokeStyle = light(ux * u, uy * u, z); b.lineWidth = 0.012 * S; b.beginPath(); b.arc(X(ring), Y(0.79), (0.2975 + (k - 15) * 0.00485) * S, t0 - 0.01, t0 + TAU / 120 + 0.01); b.stroke(); } }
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

  // Heights are above the deck, as inside; the sea is DECK below. The hut is nine metres by five, and painted like a boat.
  function outside() {
    const GREEN = '#86a196', GREEN2 = '#5f7a70', STEEL = '#8b9290', CREAM = '#c9c5ae', DARK = '#3c4947', RED = '#70463b', ROOF = '#4a5553';
    const box = (x0, h0, x1, h1, col, n, o) => plate([[x0, h0], [x1, h0], [x1, h1], [x0, h1]], col, n, o);
    const glowing = (x0, h0, x1, h1, v = 255) => { c.fillStyle = `rgb(0,0,${v})`; c.fillRect(X(x0), Y(h1), (x1 - x0) * S, (h1 - h0) * S); };
    const L = -14.2, E0 = -4.3, E1 = 5.2;
    // aerial, its stays, and the wire from it to the hut
    tube(7.6, -0.4, 7.6, 7.2, 0.10, STEEL); wire(7.6, 7.1, 11.8, -1, 0.03, '#9aa19b', 0.05); wire(7.6, 7.1, 2.6, 3.7, 0.03, '#9aa19b', 0.05); wire(7.6, 5.4, 4.6, 3.2, 0.03, '#9aa19b', 0.05);
    for (const h of [6.9, 6.3, 5.7]) tube(7.6 - 0.75, h, 7.6 + 0.75, h, 0.05, STEEL);
    // the legs: down through the tide to the rock, braced
    for (const [x, d, o] of [[-13.4, 0.26, 1], [-10.2, 0.26, 1], [-7.0, 0.26, 1]]) tube(x, -DECK - 0.25, x, -0.2, d, GREEN2, { occ: 0.75 * o, rust: 2.4 });
    for (const [a0, a1] of [[-13.4, -10.2], [-10.2, -7.0]]) { tube(a0, -DECK + 0.7, a1, -0.6, 0.09, GREEN2, { occ: 0.6 }); tube(a1, -DECK + 0.7, a0, -0.6, 0.09, GREEN2, { occ: 0.6 }); tube(a0, -DECK + 0.75, a1, -DECK + 0.75, 0.1, GREEN2, { occ: 0.6 }); }
    for (let h = -DECK - 0.1; h < 1.1; h += 0.36) box(-12.65, h, -12.1, h + 0.06, STEEL, [0, 0.4, 0.8]); tube(-12.68, -DECK - 0.2, -12.68, 1.1, 0.06, STEEL); tube(-12.07, -DECK - 0.2, -12.07, 1.1, 0.06, STEEL);
    // deck, and the hut's footings on the rock
    box(L, -0.42, E1 + 0.5, -0.14, '#4b5a56', [0, 0, 0.7], { occ: 0.7 }); box(L, -0.14, E1 + 0.5, 0, GREEN, [0, 0.7, 0.6]); snowOn(X(L), Y(0), X(E0), Y(0), 0.20 * S);
    for (const x of [-3.6, -1.2, 1.2, 3.6]) box(x - 0.18, -0.8, x + 0.18, -0.4, '#7a7f79', [0, 0, 0.8]);
    // the hut: weatherboard, a door, two windows with someone in, a stove pipe
    box(E0, 0, E1, 2.55, RED, [-0.12, 0.05, 1]); { a.save(); a.beginPath(); a.rect(X(E0), Y(2.55), (E1 - E0) * S, 2.55 * S); a.clip(); a.strokeStyle = 'rgba(26,20,20,.34)'; a.lineWidth = Math.max(0.7, 0.035 * S); for (let h = 0.18; h < 2.5; h += 0.19) { a.beginPath(); a.moveTo(X(E0), Y(h)); a.lineTo(X(E1), Y(h)); a.stroke(); } a.restore(); }
    box(E0, 0, E0 + 0.14, 2.55, CREAM, [-0.5, 0.1, 0.8]); box(E1 - 0.14, 0, E1, 2.55, CREAM, [0.1, 0.1, 0.9]);
    plate([[E0 - 0.35, 2.45], [E1 + 0.35, 2.45], [E1 - 0.15, 3.95], [E0 + 0.15, 3.95]], ROOF, [-0.1, 0.72, 0.6]); box(E0 - 0.35, 2.36, E1 + 0.35, 2.50, CREAM, [-0.1, 0.1, 0.9]);
    { const n = 13; for (let k = n; k >= 1; k--) { const f = k / n; c.fillStyle = `rgb(${(1 - f) * 190 + 20 | 0},0,0)`; c.beginPath(); c.moveTo(X(E0 - 0.35), Y(2.50)); c.lineTo(X(E1 + 0.35), Y(2.50)); c.lineTo(X(E1 - 0.15 - 0.02 * k), Y(2.50 + 1.62 * (0.42 + 0.58 * f))); for (let i = 1; i < 9; i++) c.lineTo(X(mix(E1 - 0.15, E0 + 0.15, i / 9)), Y(2.50 + (1.58 + (0.10 + 0.55 * (1 - f)) * (r() - 0.35)) * (0.42 + 0.58 * f))); c.lineTo(X(E0 + 0.15 + 0.02 * k), Y(2.50 + 1.62 * (0.42 + 0.58 * f))); c.closePath(); c.fill(); } }
    hang(X(E0 - 0.3), Y(2.38), X(E1 + 0.3), Y(2.38), 0.55 * S);
    tube(3.7, 3.4, 3.7, 4.75, 0.24, DARK); box(3.5, 4.72, 3.9, 4.82, DARK, [0, 0.5, 0.7]); snowOn(X(3.52), Y(4.82), X(3.88), Y(4.82), 0.10 * S);
    box(0.0, 0.02, 0.95, 2.08, GREEN2, [0, 0, 1]); box(0.18, 1.35, 0.77, 1.85, CREAM, [0, 0, 1]); glowing(0.26, 1.42, 0.69, 1.78, 150);
    for (const x of [-2.5, 3.4]) { const w = x < 0 ? 0.95 : 0.62; box(x - w - 0.1, 0.98, x + w + 0.1, 2.16, CREAM, [-0.1, 0.1, 1]); box(x - w, 1.08, x + w, 2.06, DARK, [0, 0, 1]); const p = w * 2 / 3; for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) glowing(x - w + i * p + 0.04, 1.08 + j * 0.49 + 0.03, x - w + (i + 1) * p - 0.04, 1.08 + (j + 1) * 0.49 - 0.03, 236 - 26 * ((i + j) % 2)); }
    // what the windows throw on the deck and the rail goes in with the lamp's light
    b.save(); b.globalCompositeOperation = 'lighter'; for (const [x, w] of [[-2.5, 2.6], [3.4, 1.6]]) { const q = b.createRadialGradient(X(x), Y(0.8), 0, X(x), Y(0.8), w * 1.7 * S); q.addColorStop(0, 'rgba(0,210,0,1)'); q.addColorStop(1, 'rgba(0,0,0,0)'); b.fillStyle = q; b.globalCompositeOperation = 'lighter'; b.fillRect(X(x - w * 1.7), Y(2.4), w * 3.4 * S, 2.9 * S); } b.restore();
    b.globalCompositeOperation = 'destination-in'; b.drawImage(pig, 0, 0); b.globalCompositeOperation = 'source-over';
    // oil drums behind the hut, for scale
    for (const x of [6.0, 6.7]) { box(x - 0.29, -0.5, x + 0.29, 0.4, x < 6.5 ? '#6d8a7f' : '#8b7f63', [-0.3, 0.1, 0.9]); snowOn(X(x - 0.29), Y(0.4), X(x + 0.29), Y(0.4), 0.12 * S); }
    // mast, rail, davit and winch: the same ones the window looks out on
    const mast = -6.2; wire(mast, 4.0, -13.6, 0, 0.03, '#9aa19b', 0.03); wire(mast, 4.0, E0 + 0.2, 2.5, 0.03, '#9aa19b', 0.02);
    tube(mast, 0, mast, 4.15, 0.13, CREAM); tube(mast - 0.62, 3.86, mast + 0.62, 3.86, 0.06, CREAM, { snow: 0.07 }); box(mast - 0.09, 4.15, mast + 0.09, 4.34, CREAM, [0, 0, 1]); plate([[mast - 0.14, 4.34], [mast + 0.14, 4.34], [mast, 4.46]], DARK, [0, 0.6, 0.7]);
    for (let x = L + 0.1; x < E0; x += 1.5) tube(x, 0, x, 1.08, 0.06, GREEN); tube(L + 0.05, 0.55, E0, 0.55, 0.045, GREEN); tube(L + 0.05, 1.1, E0, 1.1, 0.065, GREEN, { snow: 0.14, icicles: 0.3 });
    disc(-8.4, 0.72, 0.375, '#c8c2ab', [-0.1, 0.2, 0.95], { hole: 0.2 });
    const win = -11.4, hx = -14.9; tube(win, 0, win, 2.55, 0.17, GREEN); { let px = win, ph = 2.55; for (let i = 1; i <= 16; i++) { const t = i / 16, u = 1 - t, qx = u * u * win + 2 * u * t * (win - 0.1) + t * t * hx, qh = u * u * 2.55 + 2 * u * t * 4.1 + t * t * 3.6; tube(px, ph, qx, qh, mix(0.17, 0.11, t), GREEN, { rust: 0.3 }); px = qx; ph = qh; } }
    disc(hx, 3.45, 0.14, DARK, [-0.2, 0.2, 0.9]); box(-10.9, 0.05, -9.7, 0.95, GREEN2, [-0.1, 0.1, 1]); snowOn(X(-10.9), Y(0.95), X(-9.7), Y(0.95), 0.13 * S);
    wire(hx - 0.12, 3.4, -16.5, -DECK - 0.1, 0.05, '#5d6764', 0.1); wire(hx + 0.1, 3.4, -10.4, 0.9, 0.035, '#5d6764');
  }
}

// Stars. R those the desk lamp cannot hide, G all the rest. Orion stands to the south, where he should.
function paintStars(W, hz, lay, H) {
  const c = makeCanvas(W, hz), g = c.getContext('2d'), r = rng(1066);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, hz); g.globalCompositeOperation = 'lighter';
  const slope = -0.42, bandX = W / 2 + lay.orion * H - 0.62 * H;             // the winter milky way passes to the left of him (the shader paints its light)
  const band = (x, y) => { const d = (x - bandX - (y - hz * 0.5) * slope * 1.6) / H; return Math.exp(-d * d / 0.05); };
  const dot = (x, y, rad, v, ch) => { const n = clamp(v) * 255 | 0, col = ch === 'R' ? `${n},${n},0` : `0,${n},0`; const q = g.createRadialGradient(x, y, 0, x, y, rad * 2.1); q.addColorStop(0, `rgb(${col})`); q.addColorStop(0.42, `rgba(${col},.75)`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.fillRect(x - rad * 2.1, y - rad * 2.1, rad * 4.2, rad * 4.2); };
  const u = Math.max(H / 360, 0.8);
  const n = Math.round(9500 * W / H / 3.55);
  for (let i = 0; i < n; i++) {
    const x = r() * W, y = r() * hz; if (r() > 0.26 + 0.9 * band(x, y)) continue;
    const m = Math.pow(r(), 11); dot(x, y, (0.33 + m * 0.34) * u, 0.08 + Math.sqrt(m) * 0.72 + r() * 0.12, m > 0.72 ? 'R' : 'G');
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
uniform float uBandX,uClear,uCloud,uSnow,uStorm,uFog,uTw,uGlass,uOut,uLid;
uniform vec3 uWin;       // outside: the two lit windows, x and x, and their height
uniform vec4 uBoat;      // the battery boat: x, visible, how she sits on the swell, how far off
uniform float uPhase,uMoonR,uAurora,uAurT;     // the shape of the moon apart from how much of her gets through, how large she stands, the green light
uniform float uBackZ,uChurn;                  // how far off the singer lies, and how much she is moving the water
uniform vec3 uRoll;      // how she lies: metres up, metres up per metre along her, and turned about her own length
uniform vec2 uWake;      // what is left on the water when she has gone: strength, and how far it has closed
uniform float uTow;      // she has the freighter on a rope
uniform vec4 uShip;      // x centre, visible, roll, lift
uniform vec2 uLamp;      // depth, strength
uniform vec2 uSlick;     // x, strength
uniform vec3 uBlow;      // her breath: age 0..1, strength, and how much water is still running off her
uniform vec2 uDrift[2],uRip[3];
uniform vec4 uWk0,uWk1;  // wave number x,z  amplitude  phase
uniform vec4 uWk2,uWk3,uWk4;
uniform vec3 uZen,uMid,uHor,uCL,uCD,uDeep,uKey,uAmb;

const float HZ=${HORIZON.toFixed(3)}, F=${FOCAL.toFixed(3)}, E=${EYE.toFixed(3)};
const vec3 LAMP=vec3(1.,.74,.42);
float gBig;              // 0 on an ordinary night, 1 when the seas are great

float sat(float x){return clamp(x,0.,1.);}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
// The noise sheet read with a curve instead of straight lines between its dots: for what lies so near that the dots would show.
vec4 smoothTex(sampler2D s,vec2 uv){
  vec2 q=uv*512.-.5, f=fract(q); q-=f;
  vec2 f2=f*f, f3=f2*f, w0=(1.-f)*(1.-f)*(1.-f)/6., w1=(4.-6.*f2+3.*f3)/6., w3=f3/6., w2=1.-w0-w1-w3, g0=w0+w1, g1=w2+w3;
  vec2 a=(q-.5+w1/g0)/512., b=(q+1.5+w3/g1)/512.;
  return (texture2D(s,a)*g0.x+texture2D(s,vec2(b.x,a.y))*g1.x)*g0.y+(texture2D(s,vec2(a.x,b.y))*g0.x+texture2D(s,b)*g1.x)*g1.y;
}
float smax(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return max(a,b)+h*h*k*.25;}

// ---- sky without its clouds. e is height over the horizon in canvas heights.
vec3 skyBase(float x,float e){
  float t=sat(e/.5);
  vec3 c=mix(uHor,uMid,smoothstep(0.,.42,t));
  c=mix(c,uZen,smoothstep(.22,1.05,t));
  // dawn lies along the horizon on the left and thins to the right
  float open=uClear+.62*uCloud, side=exp(-pow((x-uDawnX)/1.05,2.)), d1=smoothstep(.12,.6,uDawn);
  float low=exp(-t*mix(9.,3.6,uDawn));
  c=mix(c,mix(uMid,uZen,.35),(1.-side)*uDawn*.60*low);
  c=mix(c,vec3(.80,.60,.53),.42*d1*open*exp(-pow((t-.27)/.17,2.))*(.35+.65*side));                       // rose over the gold
  c+=vec3(.34,.145,.0)*side*exp(-t*10.)*d1*open;
  c+=vec3(.36,.13,-.02)*exp(-pow((x-uDawnX)/.75,2.))*exp(-t*26.)*smoothstep(.03,.30,uDawn)*(1.-.7*smoothstep(.45,.9,uDawn))*(open+.4*uSnow);   // first of all a thin line, where it will be
  c+=vec3(.42,.27,.10)*exp(-length(vec2((x-uDawnX)*.55,e))*9.)*smoothstep(.35,1.,uDawn)*open;
  // the moon lights the air round it
  float d=length(vec2(x,e+HZ)-uMoonP);
  float air=uClear+.55*uCloud+.16*uSnow+.25*uStorm+.12*uFog;
  c+=uKey*(.34*exp(-d*9.)+.20*exp(-d*2.4))*uMoon*air*(1.-uDawn*.85);
  // a storm has a hole in it somewhere, low down
  c+=(uCL-c)*uStorm*.62*exp(-pow((x-uMoonP.x*.55)/1.1,2.))*exp(-t*5.5);
  return c;
}

float hills(float x,float s){
  float a=1.-abs(2.*texture2D(uNoise,vec2(x*.21+s,.37+s)).r-1.), b=1.-abs(2.*texture2D(uNoise,vec2(x*.34+s,.71)).r-1.), c=texture2D(uNoise,vec2(x*.8+s,.23)).r;
  return .10+a*a*.42+b*b*b*.40+.14*(c-.5);
}

// ---- cloud: broad masses, the lumps on them, and the frayed edge
float puff(vec2 c){ return texture2D(uNoise,c+uDrift[0]).r*.58+texture2D(uNoise,c*2.5+uDrift[1]).g*.28+texture2D(uNoise,c*6.1+uDrift[1]*2.+.4).r*.14; }
// a bank standing on the horizon: how far inside it this point is
float bank(vec2 q){
  float top=.030+.19*pow(texture2D(uNoise,vec2(q.x*.115+uDrift[0].x*.6+.56,.29)).r,1.4);
  float lump=texture2D(uNoise,vec2(q.x*.42+uDrift[0].x*1.6,q.y*.95)).r*.62+texture2D(uNoise,vec2(q.x*1.25+uDrift[0].x*2.4,q.y*2.6)+.3).g*.38;
  return (top-q.y)*(4.2+2.5*uStorm)+(lump-.5)*1.05;
}

// ---- the sea
float wave(vec4 w,vec2 q,float foot,inout vec2 g){
  float ph=dot(w.xy,q)+w.w, k=length(w.xy), fade=1./(1.+pow(foot*k*.45,2.));
  ph+=.55*gBig*cos(ph);                                                       // steeper on the lee side, about to go over
  float s=exp((1.+1.15*gBig)*(sin(ph)-1.))*fade*w.z;
  g+=w.xy*cos(ph)*s*(1.6+1.9*gBig); return s*1.6-(.75-.22*gBig)*w.z*fade;
}
float farUp(float z){ return mix(mix(.60,1.,smoothstep(20.,130.,z)),mix(.95,2.9,smoothstep(20.,105.,z)),gBig); }
float swellH(vec2 q,out vec2 g){
  g=vec2(0.); float foot=q.y*q.y/(E*F*uRes.y)*1.3;
  vec2 b=q+gBig*vec2(15.*sin(q.y*.023+q.x*.009),13.*sin(q.x*.029+1.3)+6.*sin(q.x*.071+q.y*.02));             // no sea runs in ruled lines
  float set=1.-gBig*.36*(.5+.5*sin(q.x*.021-uSeas*.11+2.*sin(q.y*.013)));                                    // and they come in sets
  float far=farUp(q.y)*set;
  float h=wave(uWk0,b,foot,g)+wave(uWk1,b,foot,g)+wave(uWk2,b,foot,g)+wave(uWk3,b,foot,g)+wave(uWk4,b,foot,g);
  g*=far; return h*far;
}

// ---- the singer's back, metres. x along her, the answer is height over the water when she is all the way up.
float backLine(float x){
  float b=8.6*pow(max(0.,1.-pow(abs((x-1.)/(x<1.?20.:30.)),2.1)),.92);
  float hd=4.5*pow(max(0.,1.-pow((x+18.6)/9.6,2.)),.55);
  float k=smax(b,hd,3.4)-.9;                                                                                // the head, the dip of the neck, the long back
  k+=.50*exp(-pow((x+17.4)/1.25,2.));                                                                       // the lip of the blowhole
  float f=sat((x-13.)/4.2); k+=1.05*f*f*(3.-2.*f)*(1.-smoothstep(16.9,18.9,x));                                       // a fin, small for the size of her, worn over to one side
  k+=.30*pow(max(0.,sin(x*1.45)),.8)*smoothstep(19.6,21.2,x)*smoothstep(29.,25.,x);                         // the knuckles of the spine
  return k;
}

void main(){
  vec2 uv=gl_FragCoord.xy/uRes;
  vec2 p=vec2((uv.x-.5)*uAsp,uv.y);
  float px=1./uRes.y, e=p.y-HZ;
  gBig=smoothstep(.45,.95,uSwell);

  // which stroke is this? a broad one, and a finer one laid over it
  vec4 sk=texture2D(uStroke,mat2(.96,-.28,.28,.96)*p*vec2(.52,.66)+uDrift[0]*.35);
  vec4 sf=texture2D(uStroke,mat2(.99,-.12,.12,.99)*p*vec2(1.35,1.75)+uDrift[0]*.6+.37);
  float dd=max(-e,0.);
  vec2 su=vec2(p.x*.2/(dd+.2),log(dd+.035)*.40-max(e,0.)*5.)+vec2(.3,0.);
  vec4 ss=texture2D(uStroke,su), sg=texture2D(uStroke,su*2.6+.5);
  float ridgeS=sk.a, ridgeW=ss.a;

  vec3 col; float haze=0., spray=0., rock=0.;

  // ---------------------------------------------------------------- sky
  vec2 q=p+(sk.rg-.5)*vec2(.075,.026)+(sf.rg-.5)*vec2(.036,.014);
  float qe=max(q.y-HZ,.0);
  vec3 sky=skyBase(mix(p.x,q.x,.6),qe);
  float skyMask=step(-.09,e), cover=0.;
  if(skyMask>.5){
    // light comes from the moon until the day takes over from it, and then from under the edge of the sea
    vec2 lp=mix(uMoonP,vec2(uDawnX,HZ-.03),smoothstep(.15,.45,uDawn)), toL=lp-q; float md=length(toL*vec2(.8,1.)); vec2 dir=toL/max(length(toL),.001);
    float lit=max(uMoon*(1.-uDawn),smoothstep(.1,.6,uDawn));
    float pz=1./(qe+.13);
    vec2 cu=vec2(q.x*.082,.125)*pz, ds=dir*.026, dc=vec2(.082*pz*(ds.x-q.x*pz*ds.y),-.125*pz*pz*ds.y);
    float n=puff(cu), n1=puff(cu+dc), n2=texture2D(uNoise,cu+dc*3.2+uDrift[0]).r;
    float shade=sat(.40+(n-n1)*4.6+(texture2D(uNoise,cu+uDrift[0]).r-n2)*1.5);
    float thick=smoothstep(.40,.78,n);
    float high=smoothstep(.56,.76,n+.10*(sf.b-.5))*smoothstep(.06,.2,qe)*(1.-.55*smoothstep(.2,.5,qe));     // clear: a little high cloud
    float lid=smoothstep(.27,.50,n+.08*(sf.b-.5)+.05*smoothstep(.0,.3,qe));                                 // cloud: a lid with holes in it
    float rag=smoothstep(.20,.46,n+.10*(sf.b-.5)+.12*qe);                                                   // storm: a roof
    cover=high*uClear*mix(.62,.90,uDawn)+lid*uCloud*.96+rag*uStorm+.62*lid*uSnow+.3*lid*uFog;
    float gap=exp(-qe*mix(17.,11.,uStorm)); cover*=1.-gap*(.70*uCloud+.92*uStorm);                            // under the lid, a band of older light
    vec3 cc=mix(uCD,uCL,shade*(1.-.50*thick)+.10*(1.-thick));
    cc*=1.-uStorm*(.10+.52*smoothstep(.06,.42,qe)*(1.-.55*shade));
    cc=mix(cc,mix(uCD,uMid,.55+.35*shade),uSnow*.75+uFog*.8);
    float through=sat(uMoon/max(uPhase,.02)), mc0=length((p-uMoonP)*vec2(.55,1.))+(n-.5)*.42;                 // a cloud of her own, when she is hidden
    cover=max(cover,(1.-through)*smoothstep(.20,.02,mc0)*.96*(1.-uSnow)*(1.-uFog)*step(.02,uPhase*(1.-uDawn)));
    float thin=exp(-md*3.2)*uMoon*(1.-uDawn);
    cc+=uKey*thin*(1.-thick*.8)*(.46*uClear+.50*uCloud+.16*uStorm+.08*uSnow)*(.35+.9*shade);
    // the dawn is under the clouds and lights them from beneath
    float side=exp(-pow((p.x-uDawnX)/1.35,2.)), day=smoothstep(.24,.90,uDawn);
    vec3 fire=mix(mix(vec3(.62,.40,.40),vec3(1.,.70,.47),smoothstep(.4,.9,uDawn)),mix(vec3(.44,.38,.45),vec3(.86,.60,.55),smoothstep(.4,.9,uDawn)),sat(qe*3.4));
    vec3 body=mix(uMid*.80,uCD*1.15,.55); float und=smoothstep(.30,.74,shade+.22*(1.-thick));
    cc=mix(cc,mix(body,fire*(.80+.34*shade),und*(.25+.75*side)*exp(-qe*1.6)),day*(uClear*.95+.62*uCloud));

    // stars go behind all that
    vec3 st=texture2D(uStars,vec2(uv.x,(p.y-HZ)/(1.-HZ))).rgb;
    float dark=(1.-uHum*.86)*(1.-uMoon*.75)*(1.-smoothstep(.05,.4,uDawn));
    float ext=smoothstep(.0,.13,e)*.9+.1;
    float tw=.74+.52*texture2D(uNoise,p*vec2(1.7,1.9)+uTw).r;
    vec3 stars=mix(vec3(.80,.90,1.),vec3(1.,.93,.80),st.b)*(st.r*(.72*(1.-uDawn)*(1.-smoothstep(.1,.5,uDawn))*(1.-.30*uMoon)+.5*dark)*tw+st.g*dark*tw);
    stars*=smoothstep(uMoonR*.95,uMoonR*3.2,length(p-uMoonP));
    vec2 bp=p+(sf.rg-.5)*vec2(.012,.020)-vec2(uBandX,HZ+.25); float across=(bp.x+bp.y*.67)/1.2, along=bp.y*.83-bp.x*.55;
    float dust=texture2D(uNoise,vec2(along*.55,across*1.1)+.2).r*.55+texture2D(uNoise,vec2(along*1.5,across*2.6)+.6).g*.45;
    float rift=smoothstep(.11,.0,abs(across-.015+(dust-.5)*.20))*smoothstep(.60,.40,dust);
    float river=exp(-across*across/.020)*(1.-.85*rift)+.35*exp(-across*across/.10);
    stars+=vec3(.42,.47,.48)*river*dark*.50*smoothstep(.20,.80,dust)*ext*(.75+.5*texture2D(uNoise,p*3.7).g);
    sky+=vec3(.075,.115,.112)*dark*uClear*exp(-qe*6.);                                                          // the air itself, very faintly
    sky+=stars*ext*(1.-sat(cover*1.3))*(1.-uFog)*(1.-uSnow)*(1.-.8*uCloud)*(1.-uStorm)*step(0.,e);
    if(uAurora>.003){
      // low down, drawn along the sky like a curtain on a rail: sharp at the foot, frayed at the head, and always being moved
      float w0=texture2D(uNoise,vec2(p.x*.16+uAurT*.0035,.62)).r, w1=texture2D(uNoise,vec2(p.x*.52-uAurT*.0075,.18)).g, green=0.;
      for(int i=0;i<2;i++){ float fi=float(i), foot=.085+.045*fi+(w0-.5)*(.11-.05*fi)+(w1-.5)*.030, up=qe-foot;
        float ray=texture2D(uNoise,vec2(p.x*(1.5+.8*fi)+(w1-.5)*.34+uAurT*.010*(1.-1.7*fi),.4+.3*fi+uAurT*.0021)).g, tall=.030+.085*ray*ray;
        green+=smoothstep(-.012,.010,up)*exp(-max(up,0.)/tall)*(.30+.95*ray)*(1.-.45*fi)*smoothstep(.22,.55,texture2D(uNoise,vec2(p.x*.23-uAurT*.0028+fi*.4,.83)).r+.12); }
      green*=(.94+.12*sk.b)*(1.-uCloud*.6)*(1.-uSnow)*(1.-uStorm)*(1.-uFog);
      sky+=mix(vec3(.17,.34,.17),vec3(.38,.46,.32),sat(green*.55))*green*uAurora*1.12*step(0.,e);
    }
    sky=mix(sky,cc,sat(cover));

    // the moon herself, with cloud going over her
    float r=length(p-uMoonP), R=uMoonR;
    if(r<R*1.5&&uMoon>.002){
      vec2 m=(p-uMoonP)/R; float ed=1.-smoothstep(R-px*1.2,R+px*.6,r);
      float ph=1.-2.*sat(uPhase*1.02), term=smoothstep(-.10,.14,-m.x-ph*sqrt(max(0.,1.-m.y*m.y)));
      float mare=texture2D(uNoise,m*.11+vec2(.43,.18)).r*.7+texture2D(uNoise,m*.3+.6).g*.3;
      vec3 mc=mix(vec3(.70,.72,.69),vec3(1.0,.985,.91),smoothstep(.34,.58,mare+(sf.b-.5)*.08))*(1.-.08*dot(m,m));
      mc*=mix(vec3(1.),vec3(1.02,.88,.66),sat((uMoonR-.0315)*38.));                                             // low, she is the colour of old paper
      mc=mix(mc,sky*1.15,uDawn*.60);
      float veil=(1.-sat(cover*(1.15*uClear+.86*uCloud+1.15*uStorm)))*(1.-.45*uCloud)*(1.-uStorm);
      sky=mix(sky,mc,ed*term*smoothstep(0.,.75,through)*veil*(1.-uFog)*(1.-uSnow));
    }

    // a bank of cloud standing on the sea, with the light catching its shoulders
    float bw=(.94*uClear*(1.-.55*dark)+.80*uCloud)*(1.-.92*sat((uMoonR-.0315)*38.)*exp(-pow((p.x-uMoonP.x)/.34,2.)))+uStorm*.96+.25*uSnow;
    if(e<.36&&bw>.01){
      vec2 bq=vec2(q.x,qe); float b0=bank(bq), in_=smoothstep(-.03,.15,b0)*bw;
      if(in_>.002){
        float b1=bank(bq+dir*vec2(.022,.020)+vec2(0.,.004)), b2=bank(bq+dir*.055);
        float sh=sat(.34+(b0-b1)*2.1+(b0-b2)*.55), edge=smoothstep(.42,.0,b0);
        vec3 bc=mix(mix(uCD,uMid,.42),mix(uCL,uKey,.45*lit),sh*(.45+.55*lit)*(.60+.40*edge));
        bc+=uKey*edge*exp(-md*2.6)*.30*uMoon*(1.-uDawn)*(uClear+.4*uCloud);
        bc=mix(bc,mix(uCD*1.05+vec3(.05,.02,.03),fire*1.12,smoothstep(.26,.66,sh+edge*.16)*(.35+.65*side)),day*.92*(uClear+.6*uCloud));
        bc=mix(bc,skyBase(p.x,.004),.62*exp(-qe*24.)+.10);                                                        // its foot is in the haze
        sky=mix(sky,bc,sat(in_));
        cover=max(cover,in_);
      }
    }
    // the first edge of the sun, only at the very end of it
    if(uDawn>.86){ float up=smoothstep(.86,1.,uDawn); vec2 s=p-vec2(uDawnX,HZ-.016+.013*up); float r2=length(s);
      sky=mix(sky,vec3(1.,.95,.80),smoothstep(.0225,.0205,r2)*step(0.,e)*up*uClear); sky+=vec3(.55,.34,.13)*(exp(-r2*17.)+.35*exp(-abs(s.y)*60.-abs(s.x)*3.))*up*(uClear+.2*uCloud); }
    if(uAurora>.003){ // and the snow showers it stands behind
      float a=p.x*.60+qe*.26-uAurT*.0016, sh=smoothstep(.44,.60,texture2D(uNoise,vec2(a,.47)).r+.05*(sf.b-.5))*smoothstep(.36,.10,qe+.10*texture2D(uNoise,vec2(a*3.,.2)).g)*uAurora;
      sky=mix(sky,mix(uCD,uHor,.50)*(.92+.16*texture2D(uNoise,vec2(a*7.,qe*.5+uAurT*.01)).g),sh*.86*step(0.,e)); }
    sky*=1.+((sk.b-.5)*.060+(sf.b-.5)*.055+(ridgeS-.45)*.055+(sf.a-.45)*.045)*(1.-.4*uDawn);

    // far country to the south-west
    float vis=(1.-uFog)*(1.-uSnow*.96)*(1.-uStorm*.9);
    if(e<.16&&vis>.01){
      vec2 jq=p+(sk.rg-.5)*vec2(.010,.003)+(sf.rg-.5)*vec2(.006,.003);
      float land=smoothstep(uHillX,uHillX+.55,jq.x);
      for(int i=0;i<2;i++){
        float fi=float(i), hs=.146*land*(1.-.42*fi), H=(hills(jq.x*(1.15-.3*fi),.13+fi*.31))*hs+.004*land;
        float dH=hills((jq.x+.022)*(1.15-.3*fi),.13+fi*.31)*hs+.004*land-H;
        float in_=smoothstep(px,-px,p.y-HZ-H);
        if(in_*H<.0001) continue;
        float spur=texture2D(uNoise,vec2(jq.x*3.1+(H-e)*2.2,(e-H)*1.3+fi*.4)).g-texture2D(uNoise,vec2(jq.x*3.1+(H-e)*2.2+.03,(e-H)*1.3+fi*.4)).g;
        float faceL=smoothstep(-.012,.012,dH+spur*.05+.006*(sf.b-.5)), rock=texture2D(uNoise,vec2(jq.x*2.2+(H-e)*(faceL*2.-1.)*2.6,(e-H)*2.4+fi*.4)).g;
        vec3 snowC=mix(uAmb*.46,uKey*mix(.78,.94,uDawn),faceL*(.16+.84*max(uMoon,uDawn)));
        snowC=mix(snowC,snowC*vec3(1.06,.84,.76),smoothstep(.2,.7,uDawn)*faceL*uClear);
        vec3 h=mix(snowC,mix(uDeep,uAmb*.45,.35),smoothstep(.54,.68,rock+.12*(.5-faceL))*.85);
        h=mix(h,uHor,.34-.18*fi+.26*exp(-max(e,0.)*60.)+.1*uDawn);
        sky=mix(sky,h,in_*vis*step(.004,H));
      }
      // one lit window over there
      vec2 wl=p-vec2(uHillX+.62*(uAsp*.5-uHillX),HZ+.0045);
      sky+=LAMP*exp(-dot(wl,wl)/(px*px*1.1+2e-6))*.85*vis*(1.-smoothstep(.4,.8,uDawn));
    }
  }
  col=sky;

  // ---------------------------------------------------------------- sea
  vec2 sj=(ss.rg-.5)*vec2(.04+.075*dd,(.003+.036*dd)*(1.-.45*gBig))+(sg.rg-.5)*vec2(.018+.03*dd,(.001+.014*dd)*(1.-.3*gBig));
  vec2 sp=vec2(p.x+sj.x,e+sj.y*step(.0015,dd)), g=vec2(0.); if(e<0.)sp.y=min(sp.y,-.0012);
  float A0=uWk0.z+uWk1.z+uWk2.z+uWk3.z+uWk4.z, A=A0*mix(1.,2.9,gBig), sl=sp.y/F, zhit=-1., h=0., near=1e3, nearZ=0., nearH=0.;
  float zA,zB;
  if(e<0.){ zA=max((E-A)/-sl,14.); zB=min((E+A)/-sl,mix(5000.,1100.,step(.01,gBig))); } else { zA=36.; zB=(A>E&&e<.16)?min((A-E)/max(sl,.0004),900.):0.; }
  if(zB>zA){
    float rr=pow(zB/zA,1./20.), z=zA, pd=1e3, pz=zA, lim=.45+.75*gBig-sl; vec2 gg;
    for(int i=0;i<46;i++){
      if(gBig<=0.&&i>20) break;
      h=swellH(vec2(sp.x*z/F,z),gg); float d=E+z*sl-h;
      if(d<0.){ zhit=mix(z,pz,sat(-d/max(pd-d,1e-4))); break; }
      float c=d-.030*z*max(0.,.55-h/(A*farUp(z)+.01)*1.6); if(gBig>.2&&c<near&&h>1.6){ near=c; nearZ=z; nearH=h; }
      pd=d; pz=z; z=gBig>0.?z+max(d/lim,z*.0125+.2):z*rr;
      if(z>zB) break;
    }
    if(zhit<0.&&e<0.) zhit=E/-sl;
  } else if(e<0.) zhit=E/-sl;

  if(zhit>0.){
    float z=min(zhit,6000.); vec2 w=vec2(sp.x*z/F,z);
    h=swellH(w,g);
    float farF=smoothstep(60.,1400.,z), up=farUp(z);
    float hn=h/max(A0*up,.4);                                                       // -.5 in a trough, about .8 on a crest
    vec4 t1=texture2D(uWaves,w/17.+uRip[0]), t2=texture2D(uWaves,w.yx*vec2(1.,-1.)/71.+uRip[1]), t3=texture2D(uWaves,w/260.+uRip[2]);
    float chop=mix(.10,.36,uSwell)*(1.-.75*uIce);
    float lull=texture2D(uNoise,w*vec2(.0011,.0032)+uRip[2]*.35).r;           // cat's paws: wind on the water in patches
    chop*=mix(.38,1.5,smoothstep(.25,.75,lull));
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
    vec3 lidC=mix(uCD,uCL,.30+.34*lull);
    refl=mix(refl,lidC,.5*uCloud+.50*uStorm+.3*uSnow);
    vec3 deep=uDeep*(.72+.45*lull);
    col=mix(deep,refl,fr);
    col*=1.+((ss.b-.5)*.12+(sg.b-.5)*.10+(ridgeW-.45)*.08);

    if(gBig>.001){
      // a great sea is a hill: a side toward us, a side toward the light, a thin top the light comes through
      vec3 n2=normalize(vec3(-g.x*1.25-rs.x*.55,.62,-g.y*1.25-rs.y*.55));
      float toUs=smoothstep(.05,.75,g.y+.2*rs.y), left=sat(dot(n2,normalize(vec3(-.80,.50,.30)))), top=smoothstep(.10,.62,hn);
      vec3 b=mix(uDeep*.42,mix(uDeep,uCL,.40),sat(left*1.15-.36+.16*(ss.b-.5)+.10*(sg.b-.5)));
      b=mix(b,refl*.86,sat(fr)*(1.-.88*toUs)*.85);
      b*=mix(.62,1.18,smoothstep(-.45,.45,hn))*mix(1.40,1.,smoothstep(20.,80.,z));
      b+=vec3(.030,.165,.140)*top*toUs*(.65+.45*max(uMoon,uDawn))*(.7+.6*lull);
      b*=1.+((ss.b-.5)*.20+(sg.b-.5)*.16+(ridgeW-.45)*.10);
      col=mix(col,b,gBig);
    }

    // sea ice, pancakes and brash, drifting on the set
    if(uIce>.004){
      vec2 iw=vec2((p.x+sj.x*.3)*z/F,min(E*F/max(dd+sj.y*.3,.0012),6000.))+rs*1.1;
      float nigh=smoothstep(75.,28.,z); vec2 fu=iw/46.+uRip[2]*.5;
      if(nigh>0.) fu+=((smoothTex(uNoise,iw/9.).rg-.5)*.34+(texture2D(uNoise,iw/2.6).rg-.5)*.075)/46.*nigh*2.2;       // near to, their edges are chewed
      float f1=nigh>0.?smoothTex(uNoise,fu).a:texture2D(uNoise,fu).a, f2=texture2D(uNoise,iw/163.+uRip[2]*.5+.31).a, lead=texture2D(uNoise,w*vec2(.0021,.0041)+uRip[2]*.12+.5).r;
      float th=mix(.98,.13,pow(uIce,.62))+(lead-.42)*mix(.3,1.5,uIce), soft=mix(.035,.022,nigh)+.5*farF;
      float a1=smoothstep(th,th+soft,f1+.07*(sg.b-.5)), a2=smoothstep(th+.08,th+.08+soft,f2);
      float fl=mix(a1,max(a1*.5,a2),smoothstep(90.,420.,z));
      float rim=a1*(1.-smoothstep(th+soft,th+soft+mix(.12,.05,nigh),f1))*(1.-farF);
      vec3 icec=uAmb*.86+uKey*(.30*uMoon+.40*uDawn)*(.7+.6*f1);
      icec=mix(icec,uAmb*.50,smoothstep(.42,.72,texture2D(uNoise,iw/21.).g)*.55);
      icec=mix(icec,uAmb*.45+uKey*.74*max(uMoon,uDawn),rim*(.25+.55*max(uMoon,uDawn)));
      icec*=1.+(ss.b-.5)*.12+(sg.b-.5)*.14+(ridgeW-.45)*.10;
      // each floe sits in its own dark
      float under=smoothstep(th-.16,th,f1)*(1.-a1)*(1.-smoothstep(60.,200.,z)); col*=1.-.20*under*smoothstep(0.,.1,uIce);
      col=mix(col,icec,fl*.90*smoothstep(0.,.06,uIce));
    }

    // broken water
    float wind=uStorm+.10*uCloud*uSwell+.18*uSnow*uSwell+.06*uClear*uSwell;
    if(wind>.01){
      vec2 fw=w+rs*2.; 
      float c1=texture2D(uNoise,fw/vec2(30.,38.)+uRip[2]*1.3).a, c2=texture2D(uNoise,fw/vec2(74.,96.)+.37).a, n0=texture2D(uNoise,fw/vec2(23.,41.)+.1).g;
      float near1=1.-smoothstep(60.,240.,z);
      float web=max(smoothstep(.20,.02,c1)*near1,smoothstep(.17,.02,c2)*.9*(1.-smoothstep(80.,190.,z)));                                   // foam lies in a net
      float cap=smoothstep(.36,.68,hn+.34*(n0-.5)+.14*(sg.a-.45)+.08*(ss.b-.5));                                // and in a mass where it breaks
      float skirt=smoothstep(-.10,.42,hn+.25*(n0-.5));
      float wisp=smoothstep(.60,.82,texture2D(uNoise,vec2(w.x/70.+w.y/60.,w.y/9.)+uRip[2]).g+.14*(sg.a-.5))*.30;
      float holes=smoothstep(.16,.46,texture2D(uNoise,fw/vec2(17.,24.)+.6).g+.30*cap-.10*near1);
      float f=sat(cap*mix(1.,holes,near1)*(.70+.5*web)*(.66+.6*sg.a)+web*skirt*(.10+.60*smoothstep(.40,.62,lull+.2*(n0-.5)))+wisp*(1.-.6*gBig)*(.25+.75*(1.-skirt)));
      float torn=smoothstep(.34,.62,texture2D(uNoise,vec2(w.x*.012+e*1.5,w.y*.005-e*6.)).g*.55+sf.a*.30+ss.a*.22+.20*cap); f=mix(f,sat(cap*(.25+.80*torn)+.10*skirt*torn),smoothstep(70.,170.,z));
      vec3 fc=(uAmb*.95+uCL*.30+uKey*(.30*uMoon+.34*uDawn)+.05)*mix(.80,1.12,sat(.45-g.x*.9+.5*cap-rs.x*1.6+rs.y*1.1));
      col=mix(col,fc,sat(f*wind*.96));
    }

    // moon on the water: a wide sheen, and dabs in it where a face turns the right way
    if(uMoon>.003){
      vec3 L=normalize(vec3(uMoonP.x,uMoonP.y-HZ,F));
      vec3 Hh=normalize(L+V); vec2 hs=vec2(-Hh.x,-Hh.z)/max(Hh.y,.05);
      vec2 a=(hs-g*.8-rs*.55)*vec2(1.,.50), b=(hs-g*.6)*vec2(1.,.42);
      float vr=.0011+.030*chop*chop+.0030*farF, sheen=exp(-dot(b,b)/(.010+.05*chop+.02*uSwell));
      float cx=(p.x-uMoonP.x*(1.+dd*.1)), path=exp(-pow(cx/(.040+.26*dd+.10*uSwell),2.)), wide=exp(-pow(cx/(.16+.75*dd),2.));
      float fine=texture2D(uWaves,w/6.3+uRip[0]*2.7).b, k=exp(-dot(a,a)/vr);
      float dab=smoothstep(.40,.58,k*.50+.34*path+(ss.a-.45)*.20*path+(fine-.5)*.55*mix(.6,1.,path)+(sg.b-.5)*.24);
      float spark=smoothstep(.72,.86,fine*.62+.34*wide+.10*sg.a)*wide;
      float cl=uClear+.34*uCloud+.03*uSnow+.12*uStorm;
      col+=uKey*uMoon*(1.-uDawn)*cl*(dab*(.20+.72*path)*(path*.9+.1*wide)+path*.13+wide*.055+sheen*.05+spark*.22)*(1.-.40*uIce);
    }
    // dawn on the water: the colour of the sky where the faces lie back, the dark of the sea where they stand up
    if(uDawn>.01){ float cx=p.x-uDawnX, wide=exp(-pow(cx/(.80+.7*dd),2.)), path=exp(-pow(cx/(.075+.30*dd),2.)), day=smoothstep(.1,.65,uDawn), full=smoothstep(.45,1.,uDawn);
      float fine=texture2D(uWaves,w/7.1+uRip[0]*2.1).b;
      float dab=smoothstep(.40,.62,.5+(t2.b-.5)*.6+.40*(ss.a-.45)+.22*(sg.b-.5)+(fine-.5)*.45);
      vec3 gold=mix(vec3(.98,.66,.36),vec3(1.,.82,.58),smoothstep(.5,1.,uDawn));
      col+=gold*day*(uClear+.30*uCloud)*(wide*(.03+.15*dab)*mix(.45,1.,full)*exp(-dd*mix(5.,2.4,full))+path*(.05+.42*dab*mix(.45,1.,full)))*(1.-.35*uIce); }
    col+=vec3(.12,.30,.19)*uAurora*uClear*exp(-dd*4.6)*(.12+.75*smoothstep(.42,.66,ss.a*.5+sg.a*.5))*.42;
    // starlight lies on still water
    col+=vec3(.075,.105,.112)*(1.-uHum*.8)*(1.-uMoon)*(1.-uDawn)*uClear*(exp(-dd*4.)*(.45+1.0*ss.a)+.8*exp(-pow((p.x-uBandX-.2)/.30,2.))*smoothstep(.45,.75,sg.a*.5+ss.b*.5)*exp(-dd*2.));

    // the glaze a large body leaves above itself
    if(uSlick.y>.003){ vec2 sq=(w-vec2(uSlick.x*110./F,110.))/vec2(27.,36.); float r=length(sq)+.25*(lull-.5); float s=1.-smoothstep(.75,1.,r);
      col=mix(col,mix(uDeep,skyBase(p.x,.10),.46),s*uSlick.y*.7); col+=uAmb*.20*uSlick.y*smoothstep(.16,0.,abs(r-.98))*(.4+ss.a); }

    // the lamp going down the cable
    if(uLamp.y>.002){
      float D=uLamp.x, zc=${ENTRY_Z.toFixed(1)}; vec2 lq=(w+rs*(9.+16.*D)-vec2(uEntryX*zc/F,zc-2.-3.*D));
      float R=3.2+9.5*D; float d2=dot(lq*vec2(1.,.62),lq*vec2(1.,.62));
      float core=exp(-d2/(R*R*.30)), halo=exp(-sqrt(d2)/(R*1.45));
      vec3 lc=mix(vec3(1.,.78,.44),vec3(.50,.66,.48),smoothstep(0.,.75,D));
      float br=mix(1.,.38,pow(D,.7));
      col+=lc*(core*.70+halo*.55)*br*uLamp.y*(.74+.55*ss.a)*(1.-.4*uIce);
    }
    // the ship's lights stand in the water below her
    if(uShip.y>.002){
      float bz=SHIPZ; float m=F/bz; float under=dd-E*m;
      if(under>0.){
        vec2 wob=vec2((t2.r-.5)*.030+(t1.r-.5)*.018,0.)*(1.+dd*4.);
        float x=p.x-uShip.x+wob.x, wd=.0032+under*.030, fall=exp(-under*(9.-4.*uSwell))*(.35+.9*ss.a);
        float house=exp(-pow((x+50.*m)/(8.*m+wd),2.)), fore=exp(-pow((x-52.5*m)/wd,2.)), aft=exp(-pow((x+45.*m)/wd,2.)), gr=exp(-pow((x+42.*m)/wd,2.));
        col+=(LAMP*house*.36+vec3(1.,.95,.82)*(fore*.42+aft*.48)+vec3(.25,.75,.5)*gr*.16)*fall*uShip.y*(1.-uDawn*.8)*(1.-uSnow*.4);
        col*=1.-.34*uShip.y*exp(-under*60.)*smoothstep(66.*m,60.*m,abs(x));
      }
    }
    haze=1.-exp(-z*(uClear*.00016+uCloud*.0004+uSnow*.0046+uStorm*.0036+uFog*.015));
    vec3 hc=mix(skyBase(p.x,.0),lidC,.25*uCloud+.10*uStorm); hc=mix(hc,mix(uCD,uMid,.75),.42*gBig);
    hc=mix(hc,mix(uHor,uMid,.25),uSnow*.8+uFog);
    col=mix(col,hc,haze*.94);
    // the far line
    col=mix(col,uDeep*1.15,.42*exp(-dd*46.)*(uClear+uCloud*.8)*(1.-uDawn*.45)*(1.-gBig));
  }
  // spindrift, torn off the tops and carried to the right
  if(gBig>.2&&near<9.&&(zhit<0.||zhit>nearZ+12.)){
    float X=sp.x*nearZ/F, crest=smoothstep(.30,.68,nearH/max(A0*farUp(nearZ),.4));
    float t=texture2D(uNoise,vec2(X*.016-near*.030-uSeas*.10,near*.050+nearZ*.013)).g*.6+texture2D(uNoise,vec2(X*.050-near*.09-uSeas*.27,near*.12+nearZ*.02)).r*.4;
    spray=crest*exp(-max(near,0.)*.42)*smoothstep(.36,.66,t+.12*(sf.a-.45)+.22*exp(-max(near,0.)*1.4))*uStorm*gBig;
    col=mix(col,(uAmb*.85+uCL*.40+uKey*.2*uMoon),spray*.80*exp(-nearZ*.0022));
  }
  // in snow and fog the line between the two is lost
  float breath=texture2D(uNoise,vec2(p.x*.17-uSeas*.006,p.y*.42+.2)).r;
  float veil=(uSnow*(.50+.75*breath)+uFog*(.8+.5*breath))*exp(-abs(e-.01)*mix(11.,6.,uFog));
  col=mix(col,mix(uHor,uMid,.12)*(1.+(sk.b-.5)*.05),sat(veil));
  float solid=(1.-uFog*.90)*(1.-uSnow*.50)*(1.-uStorm*.30);

  // ---------------------------------------------------------------- a skerry, 230 m out
  { float Zr=mix(230.,ROCKZ,uOut), m=F/Zr, big=1.+uOut*.0; vec2 k=vec2(p.x-uSkerryX,p.y-(HZ-E*m))/m+((sk.rg-.5)*vec2(.8,.45)+(sf.rg-.5)*vec2(.4,.25))*mix(1.,.42,uOut);
    if(abs(k.x)<48.&&k.y<34.&&k.y>-3.-17.*uOut){
      float n=texture2D(uNoise,vec2(k.x*.013+.21,.63)).r;
      float jag=texture2D(uNoise,vec2(k.x*.031+.4,.18)).g, st1=k.x+(jag-.5)*9.;
      vec2 rq=vec2(k.x*.050+k.y*.022,k.y*.082)*mix(1.,1.55,uOut)+.1; float n2=texture2D(uNoise,rq).g, n3=texture2D(uNoise,rq+vec2(-.020,.022)).g;
      float top=(4.8*exp(-pow((st1+9.)/9.5,2.))+8.4*exp(-pow((st1-6.)/7.,2.))+3.0*exp(-pow((st1-21.)/5.,2.)))*(.68+.55*n)+(jag-.5)*2.6-.7;
      if(uOut>.5){ float x=k.x-1.; top=5.6*smoothstep(-15.5,-5.,x+(jag-.5)*7.)*smoothstep(25.,9.,x+(jag-.5)*8.)+2.2*exp(-pow((x-15.)/3.6,2.))*(.4+n)+1.5*exp(-pow((x+17.)/2.8,2.))+(jag-.5)*1.9*smoothstep(.0,5.,abs(x-2.))-.35; top=x>-4.&&x<9.?min(top,5.15+.25*(jag-.5)):top; }
      float aa=px*.8/m, wl=h*.10*(1.-gBig), in_=smoothstep(-aa,aa,top-k.y)*smoothstep(-.3,.3,k.y+mix(.4,.05,uOut)-wl-(jag-.5)*1.3*uOut);
      if(uOut>.5&&k.y<.6){ float dn=max(-k.y,0.), sh=smoothstep(-1.,2.5,top-dn*.75+(ss.a-.5)*4.)*exp(-dn*.17); col=mix(col,uDeep*.45+uAmb*.04,sh*(.55+.35*sg.a)); }
      float facet=sat(.42+(n2-n3)*3.4-(k.x-3.)*.012);
      if(uOut>.5){ vec2 r3=vec2(k.x*.19+k.y*.07,k.y*.23)+.3; float m1=texture2D(uNoise,r3).r, m2=texture2D(uNoise,r3+vec2(-.035,.040)).r; facet=sat(.30+(n2-n3)*2.2+(m1-m2)*2.0+smoothstep(2.4,.0,top-k.y)*.25-smoothstep(3.,-1.,k.y)*.12); }
      vec3 rk=mix(uDeep*.36,uAmb*.46+uKey*.12*max(uMoon,uDawn),facet*facet);
      float dh=top-k.y, lie=smoothstep(.9,.0,dh/2.6-n2*1.25+.22)*smoothstep(1.0,2.0,k.y)*smoothstep(.20,.62,facet+.25*max(uRime,uSnow));
      rk=mix(rk,uAmb*.86+uKey*(.30*uMoon+.3*uDawn)*sat(.7-k.x*.04),lie*mix(mix(.55,.18,uOut),.96,max(uRime,uSnow)));
      rk=mix(rk,uKey*.85,smoothstep(.55,.05,dh)*sat(.35-k.x*.045)*.6*max(uMoon*uClear,uDawn));
      rk=mix(rk,uDeep*.3,smoothstep(1.3,.2,k.y)*.7);
      if(uOut>.5) rk+=LAMP*uHum*(.22*exp(-length(k-vec2(-6.,6.2))*.30)+.15*exp(-length(k-vec2(4.5,6.))*.36))*(.35+facet);                                                       // wet to the tide mark
      float hz=1.-exp(-Zr*(uClear*.0003+uCloud*.0009+uSnow*.0042+uStorm*.0030+uFog*.015));
      vec3 hzC=mix(uHor,uMid,.25);
      col=mix(col,mix(rk,hzC,hz),in_); rock=in_*uOut;
      // the iron perch on top of it, which says rock and not whale
      vec2 pk=p-vec2(uSkerryX+7.*m,HZ-E*m); float pole=smoothstep(px*.9,0.,abs(pk.x)-.12*m)*step(5.*m,pk.y)*step(pk.y,14.5*m);
      float cage=smoothstep(px,0.,max(abs(pk.x)-.75*m,abs(pk.y-14.6*m)-.9*m));
      col=mix(col,mix(uDeep*.50,hzC,hz),max(pole*.9,cage)*(1.-uOut));
      float surf=smoothstep(.9,.0,abs(k.y+.15-(n2-.5)*(1.+5.*uStorm)))*smoothstep(26.,17.,abs(k.x-1.))*(.35+.65*uSwell)*(1.-.4*uOut)*step(-1.4,k.y);
      vec3 fc=uAmb*1.05+uKey*.22*uMoon;
      col=mix(col,fc,surf*.62*(1.-hz)*(1.-.6*uIce));
      // in a storm a sea lands on it now and again and goes straight up
      if(uStorm>.02){ float T=uSeas*.16+.32, a=fract(T), id=floor(T), hh=mix(30.,15.,uOut)*(1.-pow(1.-min(a*2.6,1.),2.))*(.6+.4*hash(vec2(id,3.))), cx=k.x+mix(4.,15.,uOut)-(k.y)*(.25+a*1.2);
        float t=texture2D(uNoise,vec2(cx*.018+id*.3,k.y*.020-a*.35)).g*.6+texture2D(uNoise,vec2(cx*.055,k.y*.05-a*.8)+id*.17).r*.4;
        float body=smoothstep(1.,.35,abs(cx)/(9.+k.y*.35+a*9.))*smoothstep(hh,hh*.25,k.y)*smoothstep(-2.,2.,k.y);
        col=mix(col,fc*1.02+uCL*.14,body*smoothstep(.30,.62,t+.38*body-.10)*(1.-a*a)*uStorm*.92*(1.-hz*.4)); }
    } }

  // ---------------------------------------------------------------- the freighter
  if(uShip.y>.002){
    float m=F/SHIPZ; vec2 k=vec2(p.x-uShip.x,p.y-(HZ-E*m)-uShip.w*m)/m;
    k=vec2(k.x-k.y*uShip.z,k.y+k.x*uShip.z)+(sk.rg-.5)*vec2(.6,.22);
    vec2 t=vec2((k.x+65.+3.)/136.,(k.y+6.)/32.);
    float dim=mix(1.,.42,uFog)*(1.-.35*uSnow)*(1.-.25*uStorm);
    if(t.x>0.&&t.x<1.&&t.y>0.&&t.y<1.){
      vec4 a=texture2D(uShipT,vec2(t.x,.5+t.y*.5)); vec3 em=texture2D(uShipT,vec2(t.x,t.y*.5)).rgb;
      vec3 al=a.rgb/max(a.a,.01);
      vec3 body=al*(uAmb*.50+uKey*(.18*uMoon*(uClear+.4*uCloud)+.45*uDawn));
      body+=al*LAMP*.40*exp(-pow((k.x+48.)/20.,2.))*exp(-max(k.y-6.,0.)*.09)*(1.-uDawn*.7);             // her own deck lights on her paint
      body=mix(body,uHor,.12+.62*(1.-solid)); 
      float keel=smoothstep(-.6,.5,k.y+(ss.a-.5)*1.3);
      col=mix(col,body,a.a*uShip.y*keel*mix(1.,.55,uFog));
      col=mix(col,em*1.05,sat(em.r*1.6)*uShip.y*keel*dim*(1.-uDawn*.65));
    }
    float on=uShip.y*dim*(1.-uDawn*.55), w0=px*px*1.6+3.2e-6;
    vec2 l1=(k-vec2(52.6,21.4))*m, l2=(k-vec2(-44.7,31.))*m, l3=(k-vec2(-41.5,22.6))*m, l4=(k-vec2(-48.,15.))*m;
    col+=vec3(1.,.96,.84)*(exp(-dot(l1,l1)/w0)+exp(-dot(l2,l2)/w0)+.095*exp(-length(l1)*85.)+.115*exp(-length(l2)*70.))*on;
    col+=vec3(.22,.78,.50)*(.85*exp(-dot(l3,l3)/w0)+.055*exp(-length(l3)*110.))*on;
    col+=LAMP*.19*exp(-length(l4*vec2(.8,1.2))*mix(22.,13.,uSnow+uFog))*on;
  }

  // ---------------------------------------------------------------- a small boat with one lamp, seventy metres off
  if(uBoat.y>.002){
    float m=F/uBoat.w, nigh=70./uBoat.w; vec2 k=vec2(p.x-uBoat.x,p.y-(HZ-E*m)-uBoat.z*.22*m)/m;
    if(uTow>.002){ // the rope, from the freighter's bow to the boat's stern, with its belly in the sea
      vec2 A=vec2(uShip.x+63.*F/SHIPZ,HZ-E*F/SHIPZ+(uShip.w+10.)*F/SHIPZ), B=vec2(uBoat.x-3.9*m,HZ-E*m+1.1*m); float u=(p.x-A.x)/(B.x-A.x);
      if(u>0.&&u<1.) col=mix(col,vec3(.05,.07,.075),smoothstep(px*1.3,px*.3,abs(p.y-mix(A.y,B.y,u)+u*(1.-u)*7.*F/SHIPZ))*.75*uTow);
    }
    k=vec2(k.x-k.y*uBoat.z*.05,k.y+k.x*uBoat.z*.05)+(sf.rg-.5)*vec2(.10,.06); float a=px*.9/m;
    float sheer=.95+.045*k.x+.020*k.x*k.x, bow=4.3+.55*k.y, stern=-3.9-.08*k.y;
    float hull=smoothstep(a,-a,k.y-sheer)*smoothstep(-.1,.12,k.y+(ss.a-.5)*.3)*smoothstep(a,-a,k.x-bow)*smoothstep(-a,a,k.x-stern)*step(k.y,2.2);
    float house=smoothstep(a,-a,abs(k.x+1.7)-.95+.06*k.y)*smoothstep(a,-a,k.y-2.75)*step(.6,k.y);
    float roof=smoothstep(a,-a,abs(k.x+1.62)-1.2)*smoothstep(a,-a,abs(k.y-2.80)-.09);
    float mast=smoothstep(a+.03,.03-a*.5,abs(k.x+.55))*step(.9,k.y)*step(k.y,4.3);
    float stay=smoothstep(a*1.2,0.,abs(k.y-mix(4.25,1.75,sat((k.x+.55)/5.))))*step(-.55,k.x)*step(k.x,4.5)*.55;
    float pane=smoothstep(a,-a,abs(abs(k.x+1.50)-.30)-.20)*smoothstep(a,-a,abs(k.y-2.15)-.22);
    vec3 lightOn=uAmb*.55+uKey*(.2*uMoon*(uClear+.4*uCloud)+.45*uDawn); float near2=exp(-length(k-vec2(-.55,4.2))*.42);
    vec3 hc=mix(vec3(.17,.26,.27),vec3(.62,.60,.52),smoothstep(.16,.08,abs(k.y-sheer+.14))); hc=mix(hc,vec3(.42,.20,.15),smoothstep(.30,.22,k.y));
    float plank=.86+.28*texture2D(uNoise,vec2(k.x*.05,k.y*.6)).g;
    col=mix(col,vec3(.03,.05,.055)+uDeep*.3,smoothstep(.0,-.25,k.y)*smoothstep(-1.6,-.1,k.y)*smoothstep(4.6,3.6,abs(k.x-.2)+(ss.a-.5)*1.6)*.55*uBoat.y); // what she shades
    col=mix(col,vec3(.52,.51,.45)*(lightOn+LAMP*.42*near2)*plank,max(house,mast)*uBoat.y);
    col=mix(col,vec3(.10,.13,.13)*(lightOn+LAMP*.5*near2),max(roof,stay)*uBoat.y);
    col=mix(col,LAMP*.62,pane*house*uBoat.y);
    col=mix(col,hc*(lightOn+LAMP*.42*near2)*plank,hull*uBoat.y);
    vec2 l=(k-vec2(-.55,4.38))*m; col+=vec3(1.,.93,.76)*(exp(-dot(l,l)/(px*px*2.6+5.e-6))+(.17*exp(-length(l)*34./sqrt(max(nigh,.2)))+.05*exp(-length(l)*9./max(nigh,.2)))*(nigh>.5?1.:1.6))*uBoat.y;
    float under=(HZ-E*m)-p.y; if(under>0.) col+=LAMP*.46*exp(-pow((p.x-uBoat.x+.55*m+(ss.r-.5)*.05*(1.+under*5.))/(.007+under*.06),2.))*exp(-under*7.)*(.2+1.1*ss.a)*uBoat.y;
  }

  // ---------------------------------------------------------------- her back
  float hide=0.;
  if(uBack>.002){
    float m=F/uBackZ; vec2 raw=vec2(p.x-uBackX,p.y-(HZ-E*m))/m, b=raw+(ss.rg-.5)*vec2(.16,.08)+(sg.rg-.5)*vec2(.10,.05);
    if(abs(b.x)<48.&&b.y<24.&&b.y>-17.){
      float x=b.x, sink=(1.-uBack)*11.5-uRoll.x-uRoll.y*x, prof=backLine(x), top=prof-sink, wl=(texture2D(uNoise,vec2(x*.035+uRip[1].x*2.,.4)).r-.5)*.8;
      float aa=px*.8/m, in_=smoothstep(-aa,aa,top-b.y)*smoothstep(-.10,.10,b.y-wl)*(1.-rock); hide=in_;
      float day=max(uMoon*(1.-uDawn)*(uClear+.5*uCloud+.25*uStorm+.15*uSnow),uDawn*(uClear+.5*uCloud+.4));
      float hzb=1.-exp(-uBackZ*(uSnow*.0052+uStorm*.0040+uFog*.015));
      float cl=texture2D(uNoise,vec2(x*.021+.3,uSeas*.007)).r;                                                 // where the water happens to be coming off her
      float falls=0.;
      if(in_>.001){
        // she is a barrel: v goes up her side, ang round it
        float v=sat((b.y+sink)/max(prof,.5)), ang=asin(v)+uRoll.z, slope=(backLine(x+.6)-backLine(x-.6))/1.2+uRoll.y;
        vec4 bs=texture2D(uStroke,vec2(x*.0125+.2,ang*.15+x*.0016)), bf=texture2D(uStroke,vec2(x*.031+.6,ang*.40+x*.004));   // strokes that go round her, not across the picture
        vec2 sq=vec2(x*.030,ang*.30+x*.004); float mot=texture2D(uNoise,sq).g, fineN=texture2D(uNoise,sq*4.3+.3).r;
        vec3 bn=normalize(vec3(-slope*(.25+.75*v),v,sqrt(max(0.,1.-v*v))));
        vec3 bw=normalize(bn+vec3((bf.a-.45)*.20,(bs.b-.5)*.16+(bf.b-.5)*.16,(fineN-.5)*.22));                  // the film of water on her is not smooth
        // skin: nearly black, old scars raked along it, a scatter of barnacles, a scrape of somebody's paint
        float s1=abs(ang*7.-3.0-.10*x+1.4*texture2D(uNoise,vec2(x*.02,.7)).r-1.), s2=abs(ang*7.-6.0+.13*x-1.2*texture2D(uNoise,vec2(x*.03,.2)).g);
        float scar=smoothstep(.12,.0,s1)*smoothstep(2.,5.,x)*smoothstep(17.,12.,x)+smoothstep(.10,.0,s2)*smoothstep(-13.,-10.,x)*smoothstep(1.,-3.,x)*.8;
        float cell=texture2D(uNoise,vec2(x*.115,ang*.9)+.21).a, crust=smoothstep(.52,.74,cell)*smoothstep(.58,.74,texture2D(uNoise,vec2(x*.022+.6,ang*.2+.1)).g+.10*(1.-v));
        vec3 bc=uDeep*(.24+.16*mot)+uAmb*(.030+.17*v*v*smoothstep(.05,.95,bs.b*.6+bf.a*.5))+uKey*.05*day*v*v*sat(.5-slope);
        bc+=(uAmb*.13+uKey*.05*day)*scar; bc=mix(bc,uAmb*.26+uKey*.06*day,crust*.5);
        // wet: the sky lies on her only where she turns away from you
        float fres=.015+.80*pow(sat(1.-bw.z),4.2); vec3 R=vec3(2.*bw.z*bw.x,2.*bw.z*bw.y,1.-2.*bw.z*bw.z);
        vec3 over=mix(skyBase(p.x+R.x*.5,clamp(R.y/max(.25,R.z)*.5,.02,.5)),mix(uCD,uCL,.45),.7*uCloud+.8*uStorm+.6*uSnow);
        bc=mix(bc,over,fres*(.70+.3*bf.a));
        // the light is behind her and to the left, so it runs along her edge and breaks on the shoulder that faces it
        vec2 lp=mix(uMoonP,vec2(uDawnX,HZ+.10),smoothstep(.2,.5,uDawn))-vec2(0.,HZ);
        vec3 Hh=normalize(vec3(lp.x-p.x*.35,lp.y,F*.10)); float sp=sat(dot(bw,Hh)), rim=top-b.y, li=sat(dot(normalize(vec2(-slope,1.)),vec2(-.66,.75))*1.15);
        float sheen=pow(sp,9.), glint=smoothstep(.42,.80,sheen*1.15+.46*(bf.a-.45)+.34*(bs.b-.5)+.26*(fineN-.5))*smoothstep(.40,.85,v)*smoothstep(.10,.45,sheen);
        bc+=uKey*mix(vec3(1.),vec3(.98,.80,.56),uDawn)*day*(glint*.50+sheen*.07+smoothstep(.10+.34*li*bf.a,.01,rim)*(.05+.85*li*li)*smoothstep(.15,.6,fineN+.5*li)+.10*exp(-max(rim,0.)*.9)*li*(.4+bf.a));
        // the warmth of one window on the side of her that faces it
        bc+=vec3(.90,.66,.42)*uHum*(1.-uDawn*.8)*bn.z*.030*exp(-pow((x-9.)/8.,2.))*(.4+1.1*bf.a);
        // water going back where it came from: threads that follow the round of her, in curtains where there is much of it
        float ru=x-bn.x*2.2*(1.-v), t0=texture2D(uNoise,vec2(ru*.085+.02*sin(ang*7.+x*.6),ang*.22+uSeas*.13)).g, t1=texture2D(uNoise,vec2(ru*.27,ang*.50+uSeas*.30)).r, t2b=texture2D(uNoise,vec2(ru*.75,ang*.9+uSeas*.55)).r;
        falls=smoothstep(.62,.80,t0*.34+t1*.38+t2b*.28+.40*(cl-.5)+.15*uBlow.z)*smoothstep(1.,.90,v)*smoothstep(.25,.60,texture2D(uNoise,vec2(ru*.16,ang*.55+uSeas*.45)).g+.35*(1.-v));
        bc=mix(bc,uAmb*.62+uKey*.42*day*(.35+.65*li)+.01,falls*(.05+.62*uBlow.z)*(.45+.55*(1.-v)));
        bc*=mix(.70,1.,smoothstep(.0,.30,v+.5*uBlow.z));
        bc*=1.+(ss.b-.5)*.10+(sg.b-.5)*.08;
        col=mix(col,mix(bc,mix(uHor,uMid,.25),hzb),in_);
      }
      // what she does to the water in front of her: her own dark lying on it
      float dn=max(-b.y,0.), mir=backLine(x+(ss.r-.5)*3.*(1.+dn*.12)+(sg.r-.5)*2.)-sink, sh=step(b.y,.4)*smoothstep(-.4,1.6,mir-dn*1.25)*exp(-dn*.080);
      col=mix(col,uDeep*.34+uAmb*.03,sh*(.70+.30*ss.a)*(1.-hzb)*(1.-rock));
      // and the white where she cuts it. Ground distances, so the lace lies flat
      { float d0=max(-raw.y,0.), zw=E*F/max(E*m+d0*m,.02), D=max(uBackZ-zw,0.); vec2 fw=vec2(raw.x*zw/uBackZ,zw);
        float n4=texture2D(uNoise,fw*vec2(.036,.050)+uSeas*vec2(.003,.006)).g, n6=texture2D(uNoise,fw*vec2(.13,.17)-uSeas*vec2(.004,.010)).r, n5=texture2D(uNoise,fw*vec2(.045,.060)+uSeas*vec2(-.003,.005)+(vec2(n4,n6)-.5)*.10).a;
        float edge=backLine(raw.x)-sink, at=smoothstep(-.6,.9,edge), go=sat(uChurn+.6*uBlow.z), nose=exp(-pow((raw.x+24.)/5.,2.));
        float ht=min(.10+.60*n4*n4*n6*2.+go*(.35+2.4*n6*n4+1.2*falls)+.6*nose*n6,.12+.50*max(edge,0.)), up=raw.y-wl;                          // thrown up against her
        float n7=texture2D(uNoise,vec2(raw.x*.42,raw.y*.30+uSeas*.05)).r, wall=smoothstep(ht,ht*.55,max(up,0.)+((n6-.5)*.5+(n7-.5)*.8)*(.12+.8*ht))*step(-.10,up)*mix(smoothstep(.34,.50,n4*.55+n6*.45),1.,go);
        float apW=(1.6+3.*n4+go*13.*(.4+n4)+3.*nose), apron=smoothstep(apW,0.,D)*step(up,.05);
        float lace=step(up,.05)*mix(smoothstep(.24,.03,n5)*smoothstep(.36,.60,n4*.6+n6*.4+.15*(sg.a-.45)),1.,smoothstep(.62,1.,apron+.45*(n6-.5)+.2*(n4-.5)))*smoothstep(.02,.35,apron+.25*(n6-.5));
        vec3 fc=uAmb*mix(.86,.62,uDawn)+uKey*.36*day+.02; fc*=.70+.46*n6+.18*(sg.a-.45);
        col=mix(col,fc,sat(max(wall*(.55+.7*n6),lace*.86))*at*smoothstep(.0,.10,uBack)*(1.-hzb)*(1.-rock)); }
      // rings going out from her
      float rg=length(vec2(x/31.,dn/8.6)); float ring=smoothstep(.55,.95,sin(rg*17.-uSeas*1.25+ss.r*1.4)*.5+.5)*smoothstep(1.0,1.15,rg)*smoothstep(2.0,1.2,rg)*step(b.y,-.6);
      col+=(uAmb*.10+uKey*.12*day)*ring*uBack*(.3+ss.a)*(1.-hzb)*(1.-rock);
    }
    // and she breathes: it goes up in a second and hangs about for ten
    if(uBlow.y>.004){
      float a=uBlow.x; vec2 c=raw-vec2(-17.4,3.9-(1.-uBack)*11.5+uRoll.x-17.*uRoll.y);
      float ht=12.5*(1.-exp(-a*13.))+3.*a, drift=a*7.+c.y*a*.55; c.x-=drift; float wd=.75+max(c.y,0.)*(.20+.13*a)+a*3.4;
      if(c.y>-1.&&c.y<ht+6.&&abs(c.x)<wd*3.4){
        float w0=texture2D(uNoise,c*vec2(.030,.026)+vec2(.1,-a*.22)).r; vec2 cw=c+(w0-.5)*vec2(3.2,2.4)*sat(c.y*.25);
        float f0=texture2D(uNoise,cw*vec2(.062,.050)-vec2(0.,a*.55)).g, f1=texture2D(uNoise,cw*vec2(.17,.13)-vec2(.2,a*1.1)).r, f=f0*.62+f1*.38;
        float side=abs(cw.x)/wd, hh=cw.y/ht, d=(1.-smoothstep(.10,1.25,side))*(1.-smoothstep(.45,1.15,hh))*smoothstep(-.4,.5,c.y)*(1.+.8*exp(-max(c.y,0.)*.5));
        float dens=smoothstep(.16,.60,d*(.40+1.2*f))*pow(1.-a,1.2)*uBlow.y;
        float lit=sat(.5+(f0-texture2D(uNoise,(cw+vec2(-1.1,.9))*vec2(.062,.050)-vec2(0.,a*.55)).g)*3.);         // the light comes through it from the far side
        vec3 bl=uAmb*(.62+.25*lit)+uKey*(.80*uMoon*(uClear+.5*uCloud)*(1.-uDawn)+.60*uDawn)*(.35+.65*lit)+LAMP*.04*uHum+.02;
        col=mix(col,max(bl,col*1.10+.025),dens*.88);                                                              // never darker than what is behind it: it is breath, not smoke
      } }
  }
  // where she was: a flat round place, with the last of the white going in towards the middle of it
  if(uWake.x>.003&&e<0.){ float off=(1.-rock)*(1.-hide);
    float zw=E*F/max(dd,.02); vec2 k=vec2((p.x-uBackX)*zw/F,zw-uBackZ)/vec2(25.,11.); float n4=texture2D(uNoise,k*vec2(.55,.30)+.3).g, n5=texture2D(uNoise,k*vec2(1.1,.55)+uSeas*.004+(n4-.5)*.1).a;
    float r=length(k)+.30*(n4-.5), R=1.12-.75*uWake.y, s=smoothstep(R,R-.22,r);
    float day=max(uMoon*(1.-uDawn)*(uClear+.5*uCloud),uDawn*(uClear+.5*uCloud+.3));
    col=mix(col,mix(uDeep*.8,skyBase(p.x,.12),.36+.12*ss.b),s*uWake.x*.92*off);
    float n6=texture2D(uNoise,k*vec2(2.3,.9)-uSeas*.003).r, patchy=smoothstep(.46,.66,n4*.55+n6*.45+.20*(sg.a-.45));
    float foam=(smoothstep(.20,.02,n5)*.8+.5*smoothstep(.55,.72,n6))*patchy*smoothstep(R+.35,R-.05,r)*smoothstep(.10,.75,r/max(R,.1)+.4*uWake.y);
    col=mix(col,uAmb*.80+uKey*.32*day,sat(foam*(.9+1.3*sg.a))*uWake.x*(1.-.4*uWake.y)*.90*off);
  }

  // ---------------------------------------------------------------- snow and sleet, the far half of it
  float fall=max(uSnow,uStorm*.75); float fa=0.,fn=0.,soft=0.;
  if(fall>.004){
    // it comes in curtains
    float cur=texture2D(uNoise,vec2(p.x*.22+uSnowT*.012*(1.+uStorm*4.),p.y*.15+p.x*.09+uSnowT*.016)).r;
    float far2=0.;
    for(int i=0;i<2;i++){                                                       // too far off to be flakes: a grain in the air
      float fi=float(i), sc=mix(150.,84.,fi); vec2 dir=normalize(mix(vec2(.26,-1.),vec2(1.,-.36),uStorm));
      vec2 a=vec2(dot(p,vec2(-dir.y,dir.x)),dot(p,dir)-uSnowT*(.030+.014*fi)*(1.+uStorm*6.))*sc*vec2(1.,mix(.9,.16,uStorm));
      vec2 id=floor(a), o=fract(a)-.5-(vec2(hash(id+5.),hash(id+9.))-.5)*.6; float hs=hash(id+fi*31.);
      if(hs<(.18+.45*cur)*fall) far2=max(far2,smoothstep(.30,.10,length(o))*(.35+.65*hash(id+2.)));
    }
    col=mix(col,uAmb*.74+uKey*.34+.04,far2*.46*(1.-uStorm*.5)*smoothstep(.05,.45,p.y));
    for(int i=0;i<6;i++){
      float fi=float(i), sc=i==5?5.2:mix(58.,15.,fi/4.);
      vec2 dir=normalize(mix(vec2(.30+.04*fi,-1.),vec2(1.,-.36),uStorm));
      vec2 pp=p+vec2(sin(p.y*5.+uSnowT*.7+fi*2.)*.018*uSnow,0.);
      vec2 a=vec2(dot(pp,vec2(-dir.y,dir.x)),dot(pp,dir)-uSnowT*(.050+.046*fi)*(1.+uStorm*5.));
      a*=sc*vec2(1.,mix(1.,.20,uStorm));
      vec2 id=floor(a), fr2=fract(a)-.5; float hs=hash(id+fi*17.3);
      if(hs<(i==5?.055:mix(.42,.17,fi/4.))*fall*(i<3?.45+1.1*cur:1.)){
        vec2 o=(vec2(hash(id+3.1+fi),hash(id+7.7+fi))-.5)*.62;
        vec2 dv=(fr2-o)/vec2(1.,mix(1.,.20,uStorm)); dv.y*=mix(1.,.22,uStorm);
        float R=(.06+.10*hash(id+11.)*hash(id+4.7))*mix(1.,.55,uStorm); if(i==5) R*=.62;
        float len=length(dv*vec2(1.,1.+.5*hs))*(.86+.28*sin(atan(dv.y,dv.x+1e-4)*2.+hs*40.)*hash(id+2.2)+.06);
        float v=smoothstep(R,R*(i==5?.0:.38),len)*mix(.42,.84,min(fi,4.)/4.)*mix(1.,.55,uStorm);
        if(i<3) fa=max(fa,v); else if(i<5) fn=max(fn,v); else soft=max(soft,v*.34);
      }
    }
    col=mix(col,uAmb*.80+uKey*.40+.06,fa*.88);
  }

  // ---------------------------------------------------------------- the cable, sheave to sea
  if(uOut<.5){ vec2 a=uHead, b=vec2(uEntryX,HZ-E*F/${ENTRY_Z.toFixed(1)}); float t=(p.x-a.x)/(b.x-a.x);
    if(t>=0.&&t<=1.){
      float s=uSag*(1.-.72*uTaut), tr=uTaut*.0011*sin(t*44.+uSnowT*31.)*sin(t*3.1416);
      // near the ship's side it falls faster than it runs: height goes with one over distance
      float zt=mix(${RAIL_Z.toFixed(1)},${ENTRY_Z.toFixed(1)},pow(t,1.9)), k=(1./zt-1./${ENTRY_Z.toFixed(1)})/(1./${RAIL_Z.toFixed(1)}-1./${ENTRY_Z.toFixed(1)});
      float y=mix(b.y,a.y,mix(1.-t,k,.42*(1.-.75*uTaut)))-s*4.*t*(1.-t)*.06+tr;
      float dyx=(a.y-b.y)/(a.x-b.x)*1.1, d=abs(p.y-y)/sqrt(1.+dyx*dyx);
      float wd=max(.0032*mix(1.,.34,t),px*.55), al=smoothstep(wd+px*.7,wd-px*.35,d)*mix(1.,.80,t)*(1.-hide*step(uBackZ,zt));
      vec3 cc=uAmb*.16+uDeep*.30; float up=smoothstep(-wd,wd,(p.y-y));
      cc=mix(cc,uAmb*.62+uKey*(.35*uMoon+.4*uDawn),up*.62); cc+=LAMP*.10*uHum*(1.-t);
      cc=mix(cc,uAmb*1.05+uKey*.2,uRime*up*.7);
      col=mix(col,cc,al);
    }
    vec2 k=(p-b)*vec2(1.,4.6); float r=length(k), rp=sin(r*230.-uSnowT*2.2)*.5+.5;                       // where it goes in
    col+=(uAmb*.22+uKey*.10*uMoon)*smoothstep(.045,.004,r)*rp*(1.-uIce*.7)*(1.-hide)*(1.-gBig);
    vec2 fl=(p-b-vec2(0.,.0022))/vec2(.0062,.0054); float fd=length(fl);                                 // a float the size of a bucket keeps the bight up
    vec3 fc2=mix(vec3(.50,.25,.18),vec3(.70,.68,.58),smoothstep(-.1,.1,fl.y))*(uAmb*.95+uKey*.8*max(uMoon,uDawn)*sat(.4-fl.x*.5+fl.y*.4));
    col=mix(col,fc2,smoothstep(1.12,.88,fd)*step(-.55,fl.y)*(1.-hide));
  }

  // ---------------------------------------------------------------- the station
  vec4 pg=texture2D(uPig,uv); vec4 st=texture2D(uSet,uv);
  vec3 keyL=uKey*(1.60*uMoon*(uClear+.42*uCloud+.12*uSnow+.25*uStorm+.1*uFog)*(1.-uDawn)+1.45*uDawn*(1.-.5*(uCloud+uSnow+uStorm+uFog)));
  keyL*=mix(vec3(1.),vec3(1.12,.93,.76),smoothstep(.1,.5,uDawn)*uClear);
  float spill=uHum*(1.-.55*uDawn)*(.55+.45*smoothstep(1.,.05,uv.y))*uGlass;
  float mastL=uLampOn*(1.-.6*uDawn)*exp(-length(p-uLampP)*mix(5.5,14.,uOut));                               // what the mast light does for the iron near it
  if(pg.a>.003){
    vec4 lt=texture2D(uLit,uv); vec3 al=pg.rgb/pg.a, L=lt.rgb/max(lt.a,.01);
    vec3 c=al*(uAmb*mix(.42,.74,max(uHum*.7,max(uMoon,uDawn)))*L.b*mix(.55,1.,L.b)+keyL*L.r+LAMP*.20*L.g*spill+vec3(1.,.86,.60)*mastL*(.10+.55*L.b)*.55);
    c=mix(c,uAmb*.95*L.b+keyL*L.r,uRime*.34*smoothstep(.45,.85,texture2D(uNoise,p*3.1).g+.25*L.r));       // hoar
    col=mix(col,c,pg.a);
  }
  if(st.a>.01){
    float s=st.r/st.a*step(.02,st.r), ic=st.g/st.a, need=1.-uRime;
    float sa=smoothstep(need-.08,need+.03,s)*st.a*step(.01,uRime);
    float up=smoothstep(.0,.5,s-need);
    vec3 sc=uAmb*mix(1.38,.98,up)+.05+keyL*mix(.62,.40,up)+LAMP*.17*spill+vec3(1.,.86,.60)*mastL*.35;
    col=mix(col,sc*(1.+(sk.b-.5)*.12),sa*step(ic,s));
    float in2=1.-smoothstep(.25,.95,uIce*.75+uRime*.35), ia=smoothstep(in2-.03,in2+.10,ic)*st.a*step(.01,uIce+uRime-.25);
    col=mix(col,uAmb*.95+keyL*.40+LAMP*.12*spill,ia*.62*step(s,ic));
  }
  // cups of the anemometer
  if(uOut<.5){ vec2 k=(p-uVane); if(abs(k.x)<.075&&abs(k.y)<.03){
      vec3 c=uAmb*.42+keyL*.22+LAMP*.10*spill+vec3(1.,.86,.60)*mastL*.10;
      for(int i=0;i<3;i++){ float an=uCups+float(i)*2.0944; vec2 o=vec2(cos(an)*.036,sin(an)*.0055);
        float arm=smoothstep(px,0.,abs(k.y-o.y*sat(k.x/o.x))-.0011)*step(0.,k.x*o.x)*step(abs(k.x),abs(o.x));
        vec2 cq=(k-o)/vec2(.0066+.0052*abs(sin(an)),.0100); float cup=smoothstep(1.15,.85,length(cq));
        col=mix(col,c,max(arm,cup)); col=mix(col,c*1.6+uAmb*.1,cup*smoothstep(.1,-.6,cq.x-cq.y*.6)*.6); }
  } }
  if(uOut>.5){                                                                                             // the windows, and what they do to the water
    float em=st.b/max(st.a,.01)*st.a; col=mix(col,vec3(1.,.80,.50)*(.94+.10*sf.b),em*uHum*(1.-.35*uDawn)); col=mix(col,uDeep*.8+uAmb*.10,em*(1.-uHum));
    float under=(HZ-E*F/ROCKZ)-p.y; if(under>-.004){ under=max(under,0.); float j=(ss.r-.5)*.050*(1.+under*6.)+(sg.r-.5)*.018, on=uHum*(1.-.75*uDawn)*(.12+1.25*smoothstep(.38,.62,ss.a*.55+sg.a*.45))*(1.-hide);
      col+=LAMP*on*(.50*exp(-pow((p.x-uWin.x+j)/(.012+under*.055),2.))*exp(-under*5.)+.30*exp(-pow((p.x-uWin.y+j)/(.010+under*.05),2.))*exp(-under*6.));
      col+=vec3(1.,.90,.68)*on*.55*exp(-pow((p.x-uLampP.x+j*.8)/(.006+under*.035),2.))*exp(-under*3.6); }
    for(int i=0;i<2;i++){ vec2 k=p-vec2(i==0?uWin.x:uWin.y,uWin.z); col+=LAMP*uHum*(1.-.7*uDawn)*(.075*exp(-length(k)*16.)+(.05+.10*(uSnow+uFog))*exp(-length(k)*6.)); }
  }
  // the mast light burns while the generator does
  { vec2 k=p-uLampP; float r=length(k), sz=mix(1.,.22,uOut), wet=uSnow+uFog+.7*uStorm;
    col+=vec3(1.,.90,.68)*uLampOn*(exp(-dot(k*vec2(1.,.8),k*vec2(1.,.8))/(6e-5*sz))*1.1+.13*exp(-r*30./sqrt(sz))+(.07+.15*wet)*exp(-r*8.)*(.75+.5*sf.a))*(1.-.6*uDawn);
    if(fall>.004) col+=vec3(1.,.88,.64)*max(fa,max(fn,soft))*.85*exp(-r*6.)*uLampOn; }
  if(fall>.004){ vec3 fc=uAmb*.86+uKey*.42+.07+LAMP*.14*spill; col=mix(col,fc,fn*.88); col=mix(col,fc*1.05,soft); }

  // ---------------------------------------------------------------- the pane: the desk behind us
  if(uHum*uGlass>.003){
    vec2 k=p-vec2(uAsp*.5-.27,.385);
    float glow=exp(-dot(k*vec2(.8,1.),k*vec2(.8,1.))*5.5), low=exp(-p.y*3.4);
    float halfw=mix(.115,.046,smoothstep(-.04,.052,k.y+.05)); vec2 sh=vec2(abs(k.x)-halfw,abs(k.y+.004)-.048);
    float shade=smoothstep(.007,-.004,max(sh.x,sh.y)), bulb=exp(-dot((k+vec2(0.,.058))*vec2(.75,2.6),(k+vec2(0.,.058))*vec2(.75,2.6))*170.);
    float gone=(1.-.72*uDawn)*uGlass;
    float arm=smoothstep(.004,.0,abs(k.x-.02-(k.y-.045)*.35))*step(.045,k.y)*smoothstep(.30,.05,k.y);
    float mouth=smoothstep(1.,.75,length((k+vec2(0.,.052))/vec2(.108,.0135)));
    col+=LAMP*uHum*gone*(.040*glow+.020*low+shade*(.125-.60*(k.y+.05))+.075*arm+.05*bulb+.095*mouth);
    col=mix(col,vec3(.21,.195,.165),.035*uHum*gone);
  }

  // ---------------------------------------------------------------- paper
  float tooth=texture2D(uNoise,gl_FragCoord.xy*uTooth).b-.5;
  col=max(col,0.);
  float lum=dot(col,vec3(.3,.55,.15));
  col=mix(vec3(lum),col,.94);
  col=mix(col,col*col*(3.-2.*min(col,1.)),.34)*mix(1.10,1.02,uDawn);                                        // a painter's blacks and a painter's lights
  col+=col*tooth*.085+tooth*.016;
  vec2 vg=(uv-.5)*vec2(1.,1.05); col*=1.-.24*pow(dot(vg,vg)*2.,1.6);
  col=col/(1.+max(vec3(0.),col-.74)*.55);
  gl_FragColor=vec4(col*uLid,1.);
}`.replace(/ROCKZ/g, ROCK_Z.toFixed(1)).replace(/SHIPZ/g, SHIP_Z.toFixed(1));

// ------------------------------------------------------------------ the scene's own clockwork
const DEFAULTS = { view: 'window', glass: 1, weather: 'clear', moon: 0.9, ice: 0, ship: null, boat: null, lampDepth: null, hum: 1, dawn: 0, swell: 0.2, surfaced: 0, aurora: 0, moonLow: 0 };
// seconds to do about two thirds of the way
const EASE = { weather: 3.2, moon: 3, ice: 4, hum: 0.22, humUp: 0.7, dawn: 6, swell: 4, surfaced: 3.4, aurora: 4, lamp: 1.6, lampOn: 0.7, shipSeen: 1.6, rime: 9 };
// wind waves: length in metres, heading, share of the height, speed factor
const SWELL = [[112, 1.22, 0.36], [67, 0.92, 0.27], [41, 1.80, 0.19], [25, 0.70, 0.11], [14, 1.5, 0.07]];

export function createScene(canvas, options = {}) {
  const mq = options.reducedMotion === undefined && typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const still = () => options.reducedMotion ?? !!(mq && mq.matches);
  const want = { ...DEFAULTS }, cur = { clear: 1, cloud: 0, snow: 0, storm: 0, fog: 0, moon: 0.9, ice: 0, hum: 1, dawn: 0, swell: 0.2, surfaced: 0, lamp: 0, lampOn: 0, shipX: 0, shipV: 0, shipSeen: 0, boatX: 0, boatSeen: 0, tow: 0, rime: 0, slick: 0, slickX: 0, wet: 0, glass: 1, phase: 0.9, low: 0, over: 1, aurora: 0, churn: 0, wake: 0, shut: 0, dive: 0 };
  const T = { sea: 0, snow: 0, cups: 0, tw: 0, c1: [0.13, 0.4], c2: [0.7, 0.2], breath: 1.6, rip: [[0, 0], [0, 0], [0, 0]], ph: SWELL.map((_, i) => i * 1.9), flick: 0 };
  const slick = { on: 0, x: 0 };
  let fresh = true, dirty = true, dead = false, lay = layoutFor(3.5), view_ = 'window', lid = 1, W = 0, H = 0, scale = 1, view = null, slow = 0, seen = 0, skip = 0, every = 1, since = -1.5, tries = 0, held = 0;

  function set(part, how = {}) {
    if (!part) return;
    const n = (v, d) => typeof v === 'number' && isFinite(v) ? clamp(v) : d;
    if (how.instant && 'weather' in part && 'moon' in part) want.aurora = want.moonLow = 0;   // another evening, unless it says otherwise
    if (WEATHERS.includes(part.weather)) want.weather = part.weather;
    for (const k of ['moon', 'ice', 'hum', 'dawn', 'swell', 'surfaced', 'glass', 'aurora', 'moonLow']) if (k in part) want[k] = n(part[k], want[k]);
    // a moon that loses most of her light while you watch has a cloud over her; she has not changed her shape
    if ('moon' in part && (fresh || how.instant || want.moon > cur.phase * 0.6 || cur.phase < 0.02) && want.moon > 0) cur.phase = want.moon;
    if ('lampDepth' in part) want.lampDepth = part.lampDepth == null ? null : n(part.lampDepth, 0);
    if ('ship' in part) want.boat = part.ship && part.ship.kind === 'boat' ? { x: n(part.ship.x, .4) } : part.ship && part.ship.tow ? { tow: true } : null;   // on a rope she goes where the ship goes, ahead of her
    if ('ship' in part) { const x = part.ship && part.ship.kind !== 'boat' && n(part.ship.x, null); if (x == null) want.ship = null; else { if (want.ship == null && cur.shipSeen < 0.05) { cur.shipX = x; cur.shipV = 0; } want.ship = { x }; } }
    if (part.view === 'window' || part.view === 'outside') want.view = part.view;
    if (fresh || how.instant) settle();
    dirty = true;
  }

  function settle() {
    if (view_ !== want.view) look();
    for (const w of WEATHERS) cur[w] = w === want.weather ? 1 : 0;
    for (const k of ['moon', 'ice', 'hum', 'dawn', 'swell', 'surfaced', 'aurora']) cur[k] = want[k];
    cur.low = want.moonLow; cur.over = 1; cur.churn = cur.wake = cur.shut = cur.dive = 0;
    if (want.lampDepth != null) cur.lamp = want.lampDepth; cur.lampOn = want.lampDepth == null ? 0 : 1;
    if (want.ship) cur.shipX = want.ship.x; cur.shipV = 0; cur.shipSeen = want.ship ? 1 : 0;
    if (want.boat) { cur.tow = want.boat.tow ? 1 : 0; if (!cur.tow) cur.boatX = want.boat.x; } cur.boatSeen = want.boat ? 1 : 0;
    cur.wet = 0.25 * want.surfaced; cur.glass = want.glass; T.breath = 0; cur.rime = rimeGoal(); cur.slick = slick.on; cur.slickX = slick.x; dirty = true;
  }
  function look() { view_ = want.view; W = 0; seen = -4; if (!dead) resize(); }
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
    if (view_ !== want.view) { moving = true; lid = Math.max(0, lid - dt / 0.45); if (lid === 0) look(); } else if (lid < 1) { moving = true; lid = Math.min(1, lid + dt / 0.7); }
    const go = (k, to, tau) => { const d = to - cur[k]; if (Math.abs(d) < 5e-4) { cur[k] = to; return; } cur[k] += d * (1 - Math.exp(-dt / tau)); moving = true; };
    for (const w of WEATHERS) go(w, w === want.weather ? 1 : 0, EASE.weather);
    const was = cur.surfaced; for (const k of ['moon', 'ice', 'dawn', 'swell', 'surfaced', 'aurora']) go(k, want[k], EASE[k]);
    if (Math.abs(want.moonLow - cur.low) > 0.004) { go('over', 0, 1.1); if (cur.over < 0.03) cur.low = want.moonLow; } else go('over', 1, 2.4);   // hours have gone by: a cloud passes, and she is lower
    { // how hard she is working the water, and what she leaves on it
      const v = (cur.surfaced - was) / Math.max(dt, 1e-3); cur.churn = Math.max(cur.churn * Math.exp(-dt / 2.2), Math.min(1, Math.abs(v) * 6));
      cur.dive = v < -0.002 ? 1 : v > 0.002 ? -1 : cur.dive;
      if (want.surfaced > 0.5) { cur.wake = Math.max(cur.wake, smooth(0.3, 0.9, cur.surfaced)); cur.shut = 0; } else if (cur.wake > 0) { moving = true; if (cur.surfaced < 0.3) { cur.shut = Math.min(1, cur.shut + dt / 16); cur.wake = 1 - smooth(0.45, 1, cur.shut); } } }
    go('glass', want.glass, 0.9);
    { const up = want.surfaced > cur.surfaced + 0.02; if (up && cur.surfaced < 0.05) T.breath = -2.6; cur.wet = Math.max(cur.wet * Math.exp(-dt / 5), up ? Math.min(1, (want.surfaced - cur.surfaced) * 1.6) * smooth(0, 0.15, cur.surfaced) : 0); if (cur.wet > 0.01 && !still()) moving = true; }
    go('hum', want.hum, want.hum < cur.hum ? EASE.hum : EASE.humUp);
    if (want.lampDepth != null) { if (cur.lampOn < 0.02) cur.lamp = Math.min(want.lampDepth, 0.02); go('lamp', want.lampDepth, EASE.lamp); }
    go('lampOn', want.lampDepth == null ? 0 : 1, EASE.lampOn);
    go('shipSeen', want.ship ? 1 : 0, EASE.shipSeen); go('rime', rimeGoal(), EASE.rime); go('slick', slick.on, 1.8); go('slickX', slick.x, 5);
    if (want.boat && cur.boatSeen < 0.02) { cur.tow = want.boat.tow ? 1 : 0; if (!cur.tow) cur.boatX = want.boat.x + 0.3; } // round the rock, and in
    go('boatSeen', want.boat ? 1 : 0, 1.3); if (want.boat && !want.boat.tow) go('boatX', want.boat.x, 4.5);
    if (want.ship) { // she has way on: no sudden starts, no sudden stops
      const w = 0.55, d = want.ship.x - cur.shipX;
      if (Math.abs(d) > 2e-4 || Math.abs(cur.shipV) > 1e-4) { const a = w * w * d - 2 * w * cur.shipV; cur.shipV += a * dt; cur.shipX += cur.shipV * dt; moving = true; }
    }
    return moving;
  }

  function tick(dt) {
    const wind = cur.clear * 0.3 + cur.cloud * 0.55 + cur.snow * 0.4 + cur.storm * 2.6 + cur.fog * 0.08, wrap = v => v - Math.floor(v);
    T.sea += dt; if (cur.surfaced > 0.3) T.breath += dt; if (T.breath > 21) T.breath = -1; T.snow += dt; T.tw = wrap(T.tw + dt * 0.02); T.cups = (T.cups - dt * (0.5 + wind * 4.6)) % TAU;
    T.c1[0] = wrap(T.c1[0] - dt * 0.0017 * wind); T.c1[1] = wrap(T.c1[1] + dt * 0.0006 * wind); T.c2[0] = wrap(T.c2[0] - dt * 0.0054 * wind); T.c2[1] = wrap(T.c2[1] + dt * 0.0013 * wind);
    const f = 0.55 + cur.swell * 0.7;
    T.rip[0][0] = wrap(T.rip[0][0] - dt * 0.035 * f); T.rip[0][1] = wrap(T.rip[0][1] + dt * 0.055 * f);
    T.rip[1][0] = wrap(T.rip[1][0] + dt * 0.016 * f); T.rip[1][1] = wrap(T.rip[1][1] + dt * 0.012 * f);
    T.rip[2][0] = wrap(T.rip[2][0] - dt * 0.0022 * f); T.rip[2][1] = wrap(T.rip[2][1] + dt * 0.0042 * f);
    SWELL.forEach(([L], i) => { T.ph[i] = (T.ph[i] + dt * Math.sqrt(9.81 * TAU / L) * 0.86) % TAU; });
    if (T.snow > 1000) T.snow -= 1000;
  }

  // up in the south, or late, going down, when she looks as large as she ever will
  const moonAt = () => [lay.moon[0], mix(lay.moon[1], HORIZON + 0.135, cur.low)];
  // everything a painter of either kind needs to know this instant
  function facts() {
    const amp = 0.16 + 5.2 * Math.pow(cur.swell, 1.8);
    const waves = SWELL.map(([L, th, share], i) => { const k = TAU / L; return [Math.cos(th) * k, Math.sin(th) * k, amp * share * 0.92, T.ph[i]]; });
    const span = lay.aspect / 2 + 0.16, roll = Math.sin(T.ph[1] * 1) * 0.05 * cur.swell * cur.swell, lift = Math.sin(T.ph[0]) * 2.2 * cur.swell * cur.swell;
    // the lamps sag before they go: the mast light follows the current with a small shiver while it is changing
    const shiver = Math.abs(cur.hum - want.hum) > 0.03 && !still() ? 0.75 + 0.25 * Math.sin(T.snow * 41) * Math.sin(T.snow * 17.3) : 1;
    // in a narrow window ship, rope and boat are moved over together, or the boat would be behind the mast or out of the picture
    const rope = 125 * FOCAL / SHIP_Z, over = cur.tow && lay.view !== 'outside' ? Math.max(0, rope + 0.04 - lay.mast) * (1 - smooth(0.5, 0.85, cur.shipX)) : 0;
    const shipAt = mix(-span, span, cur.shipX) - over, towed = shipAt + rope;
    return { pal: paletteFor({ ...cur }), waves, ship: [shipAt, cur.shipSeen, roll, lift], boat: [cur.tow ? towed : mix(-span, span, cur.boatX), cur.boatSeen, Math.sin(T.ph[1]) * .8 + Math.sin(T.ph[2] * 1.3) * .4, cur.tow ? TOW_Z : 70], hum: cur.hum * shiver };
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
        two('uRes', [canvas.width, canvas.height]); one('uAsp', lay.aspect); two('uMoonP', moonAt()); one('uDawnX', lay.dawn); one('uBackX', lay.back); one('uHillX', lay.hills); one('uBandX', lay.orion - 0.62); one('uSkerryX', lay.skerry); one('uEntryX', lay.entry);
        two('uHead', [lay.head, lay.headY]);
        const M = FOCAL / RAIL_Z, mastTop = HORIZON + (4.255 - EYE_DECK) * M; two('uLampP', [lay.mast, mastTop]); two('uVane', [lay.mast - 0.55 * M, HORIZON + (4.08 - EYE_DECK) * M]);
        for (const [n, k] of [['uClear', 'clear'], ['uCloud', 'cloud'], ['uSnow', 'snow'], ['uStorm', 'storm'], ['uFog', 'fog'], ['uIce', 'ice'], ['uRime', 'rime'], ['uDawn', 'dawn'], ['uSwell', 'swell'], ['uBack', 'surfaced']]) one(n, cur[k]);
        one('uHum', f.hum); one('uLampOn', f.hum); one('uSag', 1); one('uTaut', cur.storm); one('uMoon', cur.moon * cur.over); one('uPhase', cur.phase); one('uMoonR', mix(0.0315, 0.058, cur.low)); one('uAurora', cur.aurora * (1 - 0.7 * cur.dawn)); one('uAurT', T.sea);
        one('uBackZ', lay.backZ); one('uChurn', cur.churn); two('uWake', [cur.wake * (1 - 0.9 * smooth(0.2, 0.7, cur.surfaced)), cur.shut]);
        gl.uniform3f(U('uRoll'), 0.42 * Math.sin(T.sea * 0.62) + 0.2 * Math.sin(T.ph[1]) , 0.010 * Math.sin(T.sea * 0.47 + 1) + 0.15 * cur.dive * (1 - cur.surfaced), 0.10 * Math.sin(T.sea * 0.31)); one('uCups', T.cups); one('uSeas', T.sea); one('uSnowT', T.snow); one('uTw', T.tw);
        one('uTooth', (canvas.height > 700 ? 0.6 : 1) / 512);
        gl.uniform4f(U('uShip'), ...f.ship); gl.uniform4f(U('uBoat'), ...f.boat); one('uTow', cur.tow * Math.min(cur.boatSeen, cur.shipSeen)); two('uLamp', [cur.lamp, cur.lampOn]); two('uSlick', [cur.slickX, cur.slick]); one('uGlass', cur.glass); one('uOut', lay.view === 'outside' ? 1 : 0); one('uLid', smooth(0, 1, lid)); if (lay.win) gl.uniform3f(U('uWin'), ...lay.win); if (lay.view === 'outside') { one('uGlass', 0); two('uLampP', [lay.mast, lay.lampY]); } { const a = clamp(T.breath / 8); gl.uniform3f(U('uBlow'), a, T.breath > 0 && T.breath < 8 ? smooth(0, 0.3, T.breath) * cur.surfaced : 0, cur.wet); }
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
        const open = cur.clear + 0.5 * cur.cloud + 0.2 * cur.storm, [mx, my] = [X(moonAt()[0]), Y(moonAt()[1])], moonR = mix(0.0315, 0.058, cur.low) * h;
        glow(mx, my, h * 0.6, key, 0.5 * cur.moon * open * (1 - cur.dawn)); if (cur.dawn > 0.02) glow(X(lay.dawn), hz, h * 1.1, [1, 0.83, 0.6], 0.5 * cur.dawn * cur.clear);
        if (cur.moon > 0.02) { g.globalAlpha = cur.moon * (cur.clear + 0.25 * cur.cloud) * (1 - 0.6 * cur.dawn); g.fillStyle = '#f4eedb'; g.beginPath(); g.arc(mx, my, moonR, 0, TAU); g.fill(); }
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
        if (lay.view === 'outside') { const m = FOCAL / ROCK_Z * h, sx = X(lay.at), sy = Y(HORIZON - EYE * FOCAL / ROCK_Z); g.globalAlpha = 1; g.fillStyle = css(mix3(mix3(deep, [0, 0, 0], 0.55), amb, 0.05)); g.beginPath(); g.moveTo(sx - 14 * m, sy + 0.2 * m); for (const [a, b] of [[-9, 1.2], [-6, 3.6], [-4, 4.9], [6, 5], [9, 4.6], [13, 6.4], [17, 6.8], [22, 3.4], [27, 0.6], [30, -0.2]]) g.lineTo(sx + a * m, sy - b * m); g.fill(); }
        else { const m = FOCAL / 230 * h, sx = X(lay.skerry), sy = Y(HORIZON - EYE * FOCAL / 230); g.globalAlpha = clamp(1 - 0.6 * cur.snow - 0.8 * cur.fog); g.fillStyle = css(mix3(deep, amb, 0.12)); g.beginPath(); g.moveTo(sx - 27 * m, sy); for (const [a, b] of [[-19, 2.2], [-12, 3], [-7, 5], [-2, 5.4], [1, 8.6], [5, 9.4], [9, 7], [13, 3.4], [19, 2.4], [26, 0]]) g.lineTo(sx + a * m, sy - b * m); g.fill(); g.fillRect(sx + 6 * m, sy - 15 * m, Math.max(1, 0.3 * m), 9 * m); g.fillRect(sx + 5.2 * m, sy - 16 * m, 1.9 * m, 2 * m); }
        if (cur.surfaced > 0.01) { const m = FOCAL / lay.backZ * h, by = Y(HORIZON - EYE * FOCAL / lay.backZ); g.save(); g.beginPath(); g.rect(0, 0, w, by); g.clip(); g.globalAlpha = 1; g.translate(X(lay.back), by + (1 - cur.surfaced) * 11 * m); g.fillStyle = css(mix3(deep, [0, 0, 0], 0.4)); g.strokeStyle = css(mix3(amb, key, 0.7)); g.lineWidth = Math.max(1, 0.005 * h); g.beginPath(); g.moveTo(-26 * m, 0); g.bezierCurveTo(-22 * m, -5.4 * m, -17 * m, -4.2 * m, -13 * m, -5.4 * m); g.bezierCurveTo(-4 * m, -11 * m, 11 * m, -9 * m, 25 * m, 0); g.fill(); g.stroke(); g.restore(); }
        if (cur.boatSeen > 0.01) {
          const z = f.boat[3], m = FOCAL / z * h, bx = X(f.boat[0]), by = Y(HORIZON - EYE * FOCAL / z); g.save(); g.globalAlpha = cur.boatSeen; g.fillStyle = '#5c615a'; g.fillRect(bx - 2.65 * m, by - 2.8 * m, 1.9 * m, 2.2 * m); g.fillRect(bx - .6 * m, by - 4.3 * m, Math.max(1, .08 * m), 3.6 * m);
          g.fillStyle = '#26383a'; g.beginPath(); g.moveTo(bx - 3.9 * m, by); g.lineTo(bx - 4 * m, by - 1.1 * m); g.lineTo(bx, by - .95 * m); g.lineTo(bx + 4.9 * m, by - 1.6 * m); g.lineTo(bx + 4.2 * m, by); g.fill(); g.restore(); glow(bx - .55 * m, by - 4.4 * m, (cur.tow ? .018 : .03) * h, [1, .93, .76], .9 * cur.boatSeen);
        }
        if (cur.shipSeen > 0.01) {
          const m = FOCAL / SHIP_Z * h, sw = 136 * m, shh = 32 * m, sx = X(f.ship[0]) - 68 * m, sy = Y(HORIZON - EYE * FOCAL / SHIP_Z) - 26 * m; g.save(); g.beginPath(); g.rect(0, 0, w, sy + 26 * m); g.clip();
          g.globalAlpha = cur.shipSeen; g.drawImage(ship, 0, 0, 1088, 256, sx, sy, sw, shh); g.globalCompositeOperation = 'screen'; g.globalAlpha = cur.shipSeen * 0.8; g.drawImage(ship, 0, 256, 1088, 256, sx, sy, sw, shh); g.restore();
          glow(sx + 120.6 * m, sy + 4.6 * m, 0.022 * h, [1, 0.96, 0.85], 0.9 * cur.shipSeen); glow(sx + 23.3 * m, sy - 5 * m, 0.022 * h, [1, 0.96, 0.85], 0.9 * cur.shipSeen);
        }
        if (cur.lampOn > 0.01) { g.save(); g.translate(X(lay.entry), Y(HORIZON - EYE * FOCAL / ENTRY_Z)); g.scale(1, 0.24); glow(0, 0, h * (0.16 + 0.3 * cur.lamp), mix3([1, 0.8, 0.5], [0.42, 0.7, 0.55], cur.lamp), cur.lampOn * mix(0.95, 0.35, cur.lamp)); g.restore(); }
        if (cur.snow + cur.fog + cur.storm > 0.01) { g.globalAlpha = clamp(0.75 * cur.snow + 0.9 * cur.fog + 0.3 * cur.storm); g.fillStyle = grad(hz - 0.3 * h, hz + 0.35 * h, [[0, css(hor, 0)], [0.46, css(hor)], [1, css(hor, 0)]]); g.fillRect(0, hz - 0.3 * h, w, 0.65 * h); }
        if (lay.view !== 'outside') { g.globalAlpha = 0.9; g.strokeStyle = css(mix3(deep, amb, 0.45)); g.lineWidth = Math.max(1, 0.0045 * h); g.beginPath(); g.moveTo(X(lay.head), Y(lay.headY)); g.quadraticCurveTo(X(mix(lay.head, lay.entry, 0.5)), Y(0.39), X(lay.entry), Y(HORIZON - EYE * FOCAL / ENTRY_Z)); g.stroke(); }
        // the station: pigment times light, remade only when the light has changed
        const k = [key, amb, [f.hum, cur.dawn, cur.moon]].flat().map(v => Math.round(v * 40)).join();
        if (!tint || k !== lastKey) {
          lastKey = k; tint = makeCanvas(w, h); const t = tint.getContext('2d'); t.drawImage(st.lit, 0, 0); const im = t.getImageData(0, 0, w, h), pg = st.pig.getContext('2d').getImageData(0, 0, w, h).data, ks = 1.3 * Math.max(cur.moon * open, cur.dawn), hs = 0.3 * f.hum, warm = [1, 0.74, 0.42];
          for (let i = 0; i < pg.length; i += 4) if (pg[i + 3]) { const a = im.data[i] / 255, b = im.data[i + 1] / 255, c = im.data[i + 2] / 255; for (let j = 0; j < 3; j++) im.data[i + j] = pg[i + j] * (amb[j] * 0.6 * c + key[j] * a * ks + warm[j] * b * hs); im.data[i + 3] = pg[i + 3]; }
          if (lay.view === 'outside') { const sd = st.set.getContext('2d').getImageData(0, 0, w, h).data, on = f.hum; for (let i = 0; i < sd.length; i += 4) if (sd[i + 2] > 60) { const e = sd[i + 2] / 255; im.data[i] = mix(30, 250, on) * e; im.data[i + 1] = mix(40, 205, on) * e; im.data[i + 2] = mix(48, 130, on) * e; im.data[i + 3] = 255; } }
          t.putImageData(im, 0, 0);
        }
        g.globalAlpha = 1; g.drawImage(tint, 0, 0);
        for (const [q, v] of [[0.03, 0.9], [0.13, 0.22]]) glow(X(lay.mast), Y(lay.lampY ?? HORIZON + (4.255 - EYE_DECK) * FOCAL / RAIL_Z), q * h * (lay.lampY ? 0.4 : 1), [1, 0.9, 0.68], v * f.hum);
        const fall = Math.max(cur.snow, cur.storm * 0.7); if (fall > 0.01) { g.strokeStyle = g.fillStyle = css(mix3(amb, key, 0.6)); for (let i = 0; i < 420; i++) { const [a, b, c, d] = r0[i + 400], z = 0.3 + c, x = ((a + T.snow * 0.02 * z * (1 + 14 * cur.storm)) % 1) * w, y = ((b + T.snow * 0.09 * z * (1 + cur.storm * 2)) % 1) * h, q = 0.0042 * h * z; g.globalAlpha = fall * (0.3 + 0.5 * d); g.beginPath(); g.ellipse(x, y, q * (1 + 5 * cur.storm), q * (1 - 0.6 * cur.storm), 0.35, 0, TAU); g.fill(); } }
        g.globalAlpha = 1 - smooth(0, 1, lid); if (g.globalAlpha > 0.005) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); }
        if (f.hum * cur.glass > 0.01 && lay.view !== 'outside') glow(w - 0.3 * h, 0.72 * h, 0.6 * h, [1, 0.74, 0.42], 0.09 * f.hum * (1 - 0.7 * cur.dawn));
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
    let d = Math.min((typeof devicePixelRatio === 'number' && devicePixelRatio) || 1, 2); d = Math.min(d, Math.sqrt((view && view.flat ? 0.6e6 : 2.1e6) / (cw * ch)));
    const w = Math.max(2, Math.round(cw * d)), h = Math.max(2, Math.round(ch * d));
    if (w !== W || h !== H) { W = w; H = h; lay = layoutFor(w / h, view_); if (view) view.paint(W, H); }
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
