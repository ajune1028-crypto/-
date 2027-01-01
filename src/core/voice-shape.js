// A voice's shape, as its rectangle shows it wherever the recording lies: in a song room, on a board, in 비서, on home, however large (the owner, 1
// January: "이거 직사각형이랑 큰 직사각형이랑 이거랑 뭐 이렇게 좀 작은 거랑 이거랑 다르다고"). It comes from the recording's time alone, never from the size of its
// rectangle: a small one is the same seen from further off. What one looks for in it is where it is sung and where it rests (to find a place,
// to cut, to lay a friend's voice to it), so in a rest it lies down to the floor.

/** Peaks a second in a recording's summary (audio/peaks.js); each is √loudness × 255. */
export const PER_SECOND = 25;
const MS = 1000 / PER_SECOND;
/** The loudness that fills its glass at the least: a murmur is not drawn as a shout, and is seen all the same. */
const LEAST = 90;
/** How tall a rectangle's sand is (px) where the smoothing below is as written; it grows and shrinks with it, so the picture stays the same one. */
const TALL = 44;
/** px it is smoothed over, before and behind. */
const NEAR = 2.2;
const FAR = 11;
/** The paler dune behind stands this many px further along, and never lower than this. */
const BESIDE = 6;
const BEHIND = 0.1;

/** What home keeps of a recording (core/preview.js waveDigits), as peaks again: one for every 40 ms. */
export const fromDigits = (digits) => Uint8Array.from(String(digits), (c) => Math.round((Number(c) / 9) * 255));

/** Three running means over `r` to either side, which together are as round as a bell; the ends of `v` are given up (3r at each side). */
function soften(v, r) {
  let from = v;
  for (let pass = 0; pass < 3; pass++) {
    const to = new Float32Array(from.length - 2 * r);
    let sum = 0;
    for (let i = 0; i < 2 * r; i++) sum += from[i];
    for (let x = 0; x < to.length; x++) {
      sum += from[x + 2 * r];
      to[x] = sum / (2 * r + 1);
      sum -= from[x];
    }
    from = to;
  }
  return from;
}

/** How loud it is at columns a..z, each `step` peaks wide, the first of all at peak `first`; `r` columns smoothed over. (Beyond its ends it goes on as it ends.) */
function loudAt(bytes, first, step, a, z, r) {
  const k = Math.round(r);
  const raw = new Float32Array(z - a + 6 * k);
  const at = (i) => bytes[Math.max(0, Math.min(bytes.length - 1, i))];
  for (let j = 0; j < raw.length; j++) {
    const u = first + (a - 3 * k + j + 0.5) * step - 0.5;
    if (step <= 1) {
      const i = Math.floor(u);
      raw[j] = at(i) + (at(i + 1) - at(i)) * (u - i);
      continue;
    }
    // Many in one: the loudest of them counts most, as one hears it.
    let most = 0;
    let sum = 0;
    let n = 0;
    for (let i = Math.round(u - step / 2); i <= Math.round(u + step / 2); i++) { const v = at(i); most = Math.max(most, v); sum += v; n++; }
    raw[j] = most * 0.6 + (sum / n) * 0.4;
  }
  return k ? soften(raw, k) : raw;
}

const tops = new WeakMap();
/**
 * How loud the loudest of a whole recording is, drawn `step` peaks to a px and smoothed over `round` px: what fills its glass. (Of the whole of it:
 * so a part cut out of it stands as high as it did.)
 */
export function voiceTop(bytes, step, round = NEAR) {
  if (!bytes.length) return LEAST;
  const key = Math.round(Math.log2(step) * 8) * 1000 + Math.round(round * 20);
  const had = tops.get(bytes);
  if (had?.has(key)) return had.get(key);
  // (Finer than its peaks there is nothing more to see: there they are its columns.)
  const wide = Math.max(1, step);
  let top = LEAST;
  for (const v of loudAt(bytes, 0, wide, 0, Math.ceil(bytes.length / wide), (round * step) / wide)) top = Math.max(top, v);
  (had || tops.set(bytes, new Map()).get(bytes)).set(key, top);
  return top;
}

/**
 * How high a voice stands (0..1) at columns a..z of the `w` its part fromMs..toMs is drawn across. fine: columns to a px of the page; round: px it is
 * smoothed over; top: what fills its glass, where that is known otherwise (a take still being sung).
 */
export function voiceHeights(bytes, fromMs, toMs, w, { fine = 1, round = NEAR, a = 0, z = Math.ceil(w), top = 0 } = {}) {
  const long = (toMs - fromMs) / MS;
  if (!bytes.length || !(long > 0) || !(z > a)) return new Float32Array(Math.max(0, z - a));
  const step = long / w;
  const out = loudAt(bytes, fromMs / MS, step, a, z, round * fine);
  const full = top || voiceTop(bytes, step * fine, round);
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(1, out[i] / full)) ** 0.85;
  return out;
}

/** Columns a dune is made of beyond its own (its smoothing): as far back a voice still growing changes what stands there. */
export const reachOf = (h, fine) => { const k = Math.max(0.5, Math.min(4, h / TALL)); return 3 * Math.round(FAR * k * fine) + Math.round(BESIDE * k * fine) + 2; };
const ease = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };

/** The dune of a voice, h px tall: the one before, or (far) the paler one behind it. The rest as in voiceHeights. */
export function duneOf(bytes, fromMs, toMs, w, { h = TALL, fine = 1, far = false, a = 0, z = Math.ceil(w), top = 0 } = {}) {
  const k = Math.max(0.5, Math.min(4, h / TALL));
  if (!far) return voiceHeights(bytes, fromMs, toMs, w, { fine, round: NEAR * k, a, z, top });
  const aside = Math.round(BESIDE * k * fine);
  const out = voiceHeights(bytes, fromMs, toMs, w, { fine, round: FAR * k, a: a - aside, z: z - aside, top });
  // (It would fill every shorter rest: where the voice rests it lies down too.)
  const own = voiceHeights(bytes, fromMs, toMs, w, { fine, round: NEAR * 1.6 * k, a, z, top });
  for (let i = 0; i < out.length; i++) out[i] = Math.min(1, BEHIND + 0.95 * out[i]) * (0.3 + 0.7 * ease(own[i] / 0.45));
  return out;
}

/** What its glass may be marked off by (seconds), and by what the dots between may go. */
const STEPS = [[0.5, [0.1]], [1, [0.1, 0.2, 0.5]], [2, [0.2, 0.5, 1]], [5, [0.5, 1]], [10, [1, 2, 5]], [15, [1, 5]], [30, [5, 10]], [60, [5, 10, 30]], [120, [30, 60]], [300, [60]], [600, [60, 120, 300]], [1800, [300, 600]], [3600, [600, 1800]]];
/** px of the screen from one to the next at the least (in a small glass, where there are their numbers only): as few as tell it. */
const BETWEEN = 38;
const SMALL = 17;
const DOTS = 5;
const roomFor = (s, small) => (small ? SMALL : BETWEEN) * (s < 1 ? 2 : small && s >= 60 ? 1.5 : 1);
const stepsOf = (per, small) => STEPS.find(([s]) => s * per >= roomFor(s, small)) || STEPS[STEPS.length - 1];

/** "4", from a minute on "1:05". */
export const markText = (sec) => (sec < 60 ? String(Math.round(sec * 10) / 10) : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`);

/**
 * The seconds marked on a glass (small: a low one) that holds `sec` of them (as it sounds) in `px` of the screen. Nothing is said of its beginning and
 * its end: those are its walls.
 */
export function secondsOn(sec, px, small = false) {
  const per = px / sec;
  if (!(sec > 0) || !(per > 0)) return [];
  const [step] = stepsOf(per, small);
  const out = [];
  // (At its very end there is no room for what it says.)
  for (let k = 1; (sec - k * step) * per >= 9; k++) out.push(k * step);
  return out;
}

/** The dots between those seconds: [[where (s), whether it is half way]…]. */
export function dotsOn(sec, px) {
  const per = px / sec;
  if (!(sec > 0) || !(per > 0)) return [];
  const [step, ways] = stepsOf(per, false);
  const small = ways.find((s) => s * per >= DOTS);
  if (!small) return [];
  const n = Math.round(step / small);
  const out = [];
  for (let k = 1; (sec - k * small) * per >= 4; k++) if (k % n && k * small * per >= 4) out.push([k * small, n % 2 === 0 && k % (n / 2) === 0]);
  return out;
}
