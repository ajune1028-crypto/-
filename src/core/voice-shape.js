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
/** What is scattered lies lower than it was heaped up, and wider. */
const LOWER = 0.8;

/** Over 1: the loudest stands out from what is nearly as loud. */
const STEEP = 1.25;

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

/** Columns beyond its own a voice smoothed over `k` is made of; whole: with its hills as high as they are. */
const aboutOf = (k, whole) => (whole ? 3 * k + FADES * k + 2 * k + 2 : 3 * k);
/** How many times what it is smoothed over a hill reaches to either side. */
const FADES = 8;

/**
 * The same hills, as round, each as high as its loudest moment is and each dip as low as its quietest: between one and the next it is drawn out to those.
 * soft: what `raw` is smoothed over `k`, its first column 3k further along than that of raw.
 */
function drawnOut(raw, soft, k) {
  const n = soft.length;
  const ends = []; // where it turns: [column, by how much it is to be higher there]
  let way = 0;
  let flat = 0;
  for (let i = 1; i < n; i++) {
    const d = soft[i] - soft[i - 1];
    const now = d > 1e-3 ? 1 : d < -1e-3 ? -1 : 0;
    if (!now) continue;
    if (way && now !== way) ends.push([(flat + i - 1) >> 1, way]);
    way = now;
    flat = i;
  }
  for (const [e, end] of ends.entries()) {
    const [at, sign] = end;
    let most = soft[at];
    for (let i = Math.max(ends[e - 1]?.[0] ?? 0, at - 2 * k); i <= Math.min(ends[e + 1]?.[0] ?? n - 1, at + 2 * k); i++) if (sign * raw[i + 3 * k] > sign * most) most = raw[i + 3 * k];
    end[1] = most - soft[at];
  }
  const out = Float32Array.from(soft);
  const far = FADES * k;
  const near = (d) => { const t = Math.max(0, Math.min(1, (far - d) / (far * 0.4))); return t * t * (3 - 2 * t); };
  for (let i = 0, e = 0; i < n; i++) {
    while (e < ends.length && ends[e][0] <= i) e++;
    const [l, r] = [ends[e - 1], ends[e]];
    const [from, to] = [Math.max(l ? l[0] : 0, i - far), Math.min(r ? r[0] : n - 1, i + far)];
    const whole = soft[to] - soft[from];
    const s = Math.abs(whole) < 1e-3 ? 0.5 : Math.max(0, Math.min(1, (soft[i] - soft[from]) / whole));
    out[i] += (l ? l[1] * (1 - s) * near(i - l[0]) : 0) + (r ? r[1] * s * near(r[0] - i) : 0);
  }
  return out;
}

/**
 * How loud it is at columns a..z, each `step` peaks wide, the first of all at peak `first`; `r` columns smoothed over. (Beyond its ends it goes on as it
 * ends.) Smoothed alone, its loudest moments sink and its rests fill up, and one cannot see any more which is the highest (the owner, 1 January: "뭐가 제일
 * 높은건지 모르겠어서"; measured: the second loudest of a song, 83 % of the loudest, stood at 92 %). So (whole) its hills are
 * as round as that and yet as high as they were (drawnOut).
 */
function loudAt(bytes, first, step, a, z, r, whole = true) {
  const k = Math.round(r);
  const about = aboutOf(k, whole);
  const raw = new Float32Array(z - a + 2 * about);
  const at = (i) => bytes[Math.max(0, Math.min(bytes.length - 1, i))];
  for (let j = 0; j < raw.length; j++) {
    const u = first + (a - about + j + 0.5) * step - 0.5;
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
  if (!k) return raw.subarray(about, about + z - a);
  const soft = soften(raw, k);
  if (!whole) return soft;
  const more = about - 3 * k;
  return drawnOut(raw, soft, k).subarray(more, more + z - a);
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
export function voiceHeights(bytes, fromMs, toMs, w, { fine = 1, round = NEAR, a = 0, z = Math.ceil(w), top = 0, whole = true } = {}) {
  const long = (toMs - fromMs) / MS;
  if (!bytes.length || !(long > 0) || !(z > a)) return new Float32Array(Math.max(0, z - a));
  const step = long / w;
  const out = loudAt(bytes, fromMs / MS, step, a, z, round * fine, whole);
  const full = top || voiceTop(bytes, step * fine, whole ? round : NEAR);
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(1, out[i] / full)) ** STEEP;
  return out;
}

/** Columns a dune is made of beyond its own (its smoothing): as far back a voice still growing changes what stands there. */
export const reachOf = (h, fine) => { const k = Math.max(0.5, Math.min(4, h / TALL)); return Math.max(aboutOf(Math.round(FAR * k * fine)) + Math.round(BESIDE * k * fine), aboutOf(Math.round(NEAR * k * fine), true)) + 2; };
const ease = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };

/** The dune of a voice, h px tall: the one before, or (far) the paler one behind it. The rest as in voiceHeights. */
export function duneOf(bytes, fromMs, toMs, w, { h = TALL, fine = 1, far = false, a = 0, z = Math.ceil(w), top = 0 } = {}) {
  const k = Math.max(0.5, Math.min(4, h / TALL));
  if (!far) return voiceHeights(bytes, fromMs, toMs, w, { fine, round: NEAR * k, a, z, top });
  const aside = Math.round(BESIDE * k * fine);
  const out = voiceHeights(bytes, fromMs, toMs, w, { fine, round: FAR * k, a: a - aside, z: z - aside, top, whole: false });
  // (It would fill every shorter rest: where the voice rests it lies down too.)
  const own = voiceHeights(bytes, fromMs, toMs, w, { fine, round: NEAR * 1.6 * k, a, z, top });
  for (let i = 0; i < out.length; i++) out[i] = (BEHIND + LOWER * out[i]) * (0.3 + 0.7 * ease(own[i] / 0.3));
  return out;
}

/**
 * How closely its sand lies packed at each of those columns (0..1): where much of it is heaped up it lies closer, and so deeper in colour on paper and
 * brighter after dark. That is how one sees at a glance which heap is the highest (the owner, 1 January: "최소한으로 막 어디가 가장 높은건지"). Softer than
 * the heaps themselves: a depth of colour, no stripe.
 */
export function packedAt(bytes, fromMs, toMs, w, { h = TALL, fine = 1, a = 0, z = Math.ceil(w), top = 0 } = {}) {
  const k = Math.max(0.5, Math.min(4, h / TALL));
  const out = voiceHeights(bytes, fromMs, toMs, w, { fine, round: NEAR * 2 * k, a, z, top, whole: false });
  for (let i = 0; i < out.length; i++) out[i] = ease((out[i] - 0.36) / 0.5);
  return out;
}

/** What its glass may be marked off by (seconds), and by what the dots between may go. */
const STEPS = [[0.5, [0.1]], [1, [0.1, 0.2, 0.5]], [5, [0.5, 1]], [10, [1, 2, 5]], [15, [1, 5]], [30, [5, 10]], [60, [5, 10, 30]], [120, [30, 60]], [300, [60]], [600, [60, 120, 300]], [1800, [300, 600]], [3600, [600, 1800]]];
/**
 * px of the screen from one to the next at the least: as wide as what is said there, and a little air. Every second says its number where there is
 * room, else every fifth; never every second one (the owner, 1 January, of 2 · 4 · 6: "저거 큰거에는 1이 안뜨는 버그").
 */
const AIR = 5;
const DOTS = 5;
const roomFor = (s, sec, font) => (s < 1 ? 7.8 * font : wideOf(markText(Math.max(s, Math.floor(sec / s) * s)), font) + AIR);
/** px what is said takes, `font` px large. */
export const wideOf = (said, font) => [...said].reduce((w, c) => w + (c === "초" ? 0.98 : 0.64), 0) * font;
const stepsOf = (per, sec, font) => STEPS.find(([s]) => s * per >= roomFor(s, sec, font)) || STEPS[STEPS.length - 1];

/** "4", from a minute on "1:05". */
export const markText = (sec) => (sec < 60 ? String(Math.round(sec * 10) / 10) : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`);

/** "3.4초"; from a minute on "1:05". */
export function lengthText(ms) {
  const t = Math.max(0, ms);
  if (t < 60000) return (Math.floor(t / 100 + 0.001) / 10).toFixed(1) + "초";
  return `${Math.floor(t / 60000)}:${String(Math.floor((t % 60000) / 1000)).padStart(2, "0")}`;
}

/**
 * The seconds marked on a glass that holds `sec` of them (as it sounds) in `px` of the screen, their numbers `font` px large. edge: px at either end
 * where nothing can stand (its round corner, and where time runs on past it, its wall). Each is a number and nothing more, and stands at its own second
 * (the owner, 2 January, of a "2초" at the right wall of 2.4 s: "내가 무슨 아래에 무슨 초까지 나타내니", "애초에 2가 어디에 2가 붙은 건지도 1도 모르겠고"). The last whole second is
 * always among them ("14.5 초면은 14… 맨 뒤에 그거 있고", "분명 끝엔 마지막 시간 그것도 뜨게하는당 하라고 했잖아"): one that would come near it gives way.
 */
export function secondsOn(sec, px, font = 9.6, edge = 0) {
  const per = px / sec;
  if (!(sec > 0) || !(per > 0)) return [];
  const [step] = stepsOf(per, sec, font);
  const half = (s) => wideOf(markText(s), font) / 2;
  const out = [];
  for (let s = step; s <= sec && s * per + half(s) <= px - edge; s += step) if (s * per - half(s) >= edge) out.push(s);
  const last = Math.floor(sec + 1e-6);
  if (last < 1 || out.includes(last) || px - 2 * edge < 2 * half(last)) return out;
  const at = numberAt(last, sec, px, font, edge);
  while (out.length && at - half(last) - (out.at(-1) * per + half(out.at(-1))) < AIR) out.pop();
  return [...out, last];
}
/** Where the middle of that number is, px from the left: at its second, or as near to it as its walls let it. */
export function numberAt(s, sec, px, font = 9.6, edge = 0) {
  const half = wideOf(markText(s), font) / 2;
  return Math.max(edge + half, Math.min(px - edge - half, (s / sec) * px));
}
/** Whether how long it is, by itself and to the tenth, has room in `px` of the screen (a glass too small for numbers and their ticks). */
export const lengthFits = (sec, px, font = 9.6, edge = 0) => sec > 0 && px - 2 * edge >= wideOf(lengthText(sec * 1000), font) + 2;
/** The ▶ of a glass `w` by `h` px: how large, and how far from its left end; size 0: no room for it. */
export function goIn(w, h) {
  // (Less than half of it, however short it is: the owner, 1 January, "이렇게 작은거에서는 세모가 안뜨는 버그".)
  const size = Math.min(13, h * 0.58, w * 0.4);
  return size >= 5 ? { size, at: Math.min(7, h * 0.26, w * 0.12) } : { size: 0, at: 0 };
}
/**
 * Whether a glass `w` by `h` px, its ▶ `go` ({ size, at }) as ever, has room at its foot for how long it is: beside the ▶, and in under the slant of it. So a very short one does not say
 * it, and one about 1.3 times as long does (the owner, 2 January: "엄청 짧은 길이에선 초 안 나오는 게 하는 선택은 좋았는데… 1.3배 정도 커지면 같이 초도 나오게끔", "원래거에서 초만 넣어").
 */
export function saysLength(w, h, sec, go, font, edge = 3) {
  if (!(sec > 0)) return false;
  const said = lengthText(sec * 1000);
  const wide = wideOf(said, font) - (said.includes(".") ? 0.3 * font : 0);
  if (wide > 0.55 * w) return false; // (however high it is: it would be all words)
  // (The ▶ is a triangle, ui/voice-sand.js GO: this far under its middle, in tenths of it, are the tops of the words, and the further down the less of it there is.)
  const down = (h / 2 - 2.2 - 0.72 * font) / (go.size / 10);
  const from = !go.size || down > 3.8 ? edge : go.at + (go.size / 10) * Math.min(8.7, 9.5 - 1.65 * down) + 2;
  return w - edge - wide >= from;
}

/** The dots between those seconds: [[where (s), whether it is half way]…]. */
export function dotsOn(sec, px, font = 9.6, edge = 0) {
  const per = px / sec;
  if (!(sec > 0) || !(per > 0)) return [];
  const [step, ways] = stepsOf(per, sec, font);
  const small = ways.find((s) => s * per >= DOTS);
  if (!small) return [];
  const n = Math.round(step / small);
  const out = [];
  const clear = Math.max(4, edge);
  for (let k = 1; (sec - k * small) * per >= clear; k++) if (k % n && k * small * per >= clear) out.push([k * small, n % 2 === 0 && k % (n / 2) === 0]);
  return out;
}
