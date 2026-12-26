// The whole vocabulary. A word is a pitch contour: [time 0..1, pitch -1..1].
// THE rule of the language: negate the pitch and you have the opposite word.
// Only the twelve roots are written down here; their opposites are computed.
// `null` between points is a gap (the voice stops). `trill` wobbles the line.
const R = (id, opp, gloss, oppGloss, pts, extra = {}) => ({ id, opp, gloss, oppGloss, pts, dur: 0.9, ...extra });

export const ROOTS = [
  R('ME',    'YOU',      'I, me',              'you',                   [[0,-.8],[.5,.9],[1,-.8]], { curve: true }),
  R('COME',  'GO',       'come, arrive',       'go, leave',             [[0,-.9],[1,.9]]),
  R('ABOVE', 'BELOW',    'above, up',          'below, down',           [[0,-.7],[.48,-.7],[.52,.7],[1,.7]]),
  R('LIGHT', 'DARK',     'light',              'dark',                  [[0,.7],[.68,.7],[1,-.85]]),
  R('BIG',   'SMALL',    'big',                'small',                 [[0,-.8],[.25,.8],[.5,-.1],[.75,.8],[1,-.8]], { curve: true }),
  R('WARM',  'COLD',     'warm, safe, good',   'cold, afraid, bad',     [[0,0],[.25,.9],[.75,-.9],[1,0]], { curve: true }),
  R('SOUND', 'SILENT',   'sound, sing, live',  'silent, dead',          [[0,-.6],[1,.6]], { trill: { rate: 9, depth: .3 }, dur: 1.2 }),
  R('KIN',   'STRANGER', 'kin, one of mine',   'stranger, not of mine', [[0,-.6],[.6,-.6],[.8,.9],[1,-.6]]),
  // HOLD is KIN sung backwards. Nobody in the game ever points this out.
  R('HOLD',  'LETGO',    'hold, keep, carry',  'let go, release',       [[0,-.6],[.2,.9],[.4,-.6],[1,-.6]]),
  R('FOOD',  'HUNGER',   'food, eat, full',    'hunger, empty',         [[0,-.8],[.33,.8],[.66,-.8],[1,.8]]),
  R('HARD',  'SOFT',     'hard, metal, stone', 'soft, flesh, water',    [[0,-.6],[.22,-.6],null,[.38,-.6],[.6,-.6],null,[.76,.7],[1,.7]]),
  R('YES',   'NO',       'yes, so',            'no, not so',            [[0,0],[.55,0],[1,.95]], { dur: .55 }),
];

const negate = pts => pts.map(p => p && [p[0], p[1] === 0 ? 0 : -p[1]]);
export const WORDS = {};
for (const r of ROOTS) {
  const base = { dur: r.dur, curve: !!r.curve, trill: r.trill || null };
  WORDS[r.id]  = { ...base, id: r.id,  gloss: r.gloss,    pts: r.pts,         mirror: r.opp, root: r.id, flipped: false };
  WORDS[r.opp] = { ...base, id: r.opp, gloss: r.oppGloss, pts: negate(r.pts), mirror: r.id,  root: r.id, flipped: true,
    trill: r.trill ? { ...r.trill, depth: -r.trill.depth } : null };
}
// The breath: a held, toneless line. It ends an unfinished sentence, which is a question.
export const BREATH = { id: '~', dur: 1.4, curve: false, trill: null, breath: true, pts: [[0,0],[1,0]] };

export const mirror = id => WORDS[id].mirror;

// Registers place a whole sentence in time.
export const REGISTERS = { low: { tense: 'before', hz: 82 }, mid: { tense: 'now', hz: 185 }, high: { tense: 'not yet', hz: 415 } };
export const SPAN_SEMITONES = 7; // pitch -1..1 maps to -7..+7 semitones around the register's hz

// Pitch at time t, or null in a gap. The recorder, the synth and the text harness all use this one function,
// so what is seen is exactly what is heard.
export function pitchAt(word, t) {
  const p = word.pts;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i], b = p[i + 1];
    if (!a || !b || t < a[0] || t > b[0]) continue;
    const u = b[0] === a[0] ? 1 : (t - a[0]) / (b[0] - a[0]);
    const k = word.curve ? (1 - Math.cos(Math.PI * u)) / 2 : u;
    const v = a[1] + (b[1] - a[1]) * k;
    return word.trill ? v + word.trill.depth * Math.sin(2 * Math.PI * word.trill.rate * t) : v;
  }
  return null;
}
