// What home shows of a room at a glance (the UI review's 홈 미리보기, which the owner chose): the window in its door.
// What is seen through it is the room's own face, not a drawing about it (the owner, 25 December: "방에 뭐가 있는지"): the
// words written last in their writers' colours, the voices as their waves in their singers', the board's cards as what
// they are. It is worked out when one leaves the room and kept with the room on this device; a few hundred bytes.

import { fromBase64 } from "./b64.js";
import { photoRise, boxTurned } from "./hold.js";
import { asTheyLie } from "./board.js";
import { emWidth } from "./page-fit.js";
import { clipSpan, PEAK_MS } from "./song.js";
import { songWidth } from "./board.js";
import { widthOf, brushOf } from "./ink.js";
import { cmpId } from "./crdt.js";

const MAX_LINE = 60;
const SHOWN_MS = 24000; // a long song shows how it begins
const MAX_NOTES = 48;
const MAX_CLIPS = 24;
const MAX_CARDS = 24;
const MAX_BARS = 44;
const MAP_W = 100;
const MAP_H = 60;
const MAP_SCALE = 0.26; // one card is never drawn bigger than this share of its board size

/** At most this much of what was written, in as many whole lines. */
const MAX_WORDS = 160;
const MAX_WORD_LINES = 6;

/**
 * What was written last, on the latest sheet that has words. `texts`: the sheets, oldest first, each as its text or as
 * its characters ({ v, by }). Given whose colour is whose (`toneOf`: member → an index into the people's colours, or
 * "#rrggbb"), also the last lines as they stand there, in stretches of one writer's: [words, tone].
 */
export function textPreview(texts, { toneOf = null } = {}) {
  for (let i = texts.length - 1; i >= 0; i--) {
    const chars = typeof texts[i] === "string" || !texts[i] ? [...String(texts[i] || "")].map((v) => ({ v })) : texts[i];
    const lines = [[]];
    for (const c of chars) (c.v === "\n" ? lines.push([]) : lines.at(-1).push(c));
    const written = lines.map(trimmed).filter((l) => l.length);
    if (!written.length) continue;
    const line = written.at(-1).map((c) => c.v).join("");
    const out = { t: "text", line: line.length > MAX_LINE ? line.slice(0, MAX_LINE - 1) + "…" : line };
    if (!toneOf) return out;
    // Whole lines from the end back, while they fit; a long one alone, from its beginning.
    let from = written.length - 1;
    let long = written[from].length;
    while (from > 0 && written.length - from < MAX_WORD_LINES && long + 1 + written[from - 1].length <= MAX_WORDS) long += 1 + written[--from].length;
    out.runs = [];
    for (const c of written.slice(from).flatMap((l, k) => (k ? [{ v: "\n", by: l[0].by, nl: true }, ...l] : l)).slice(0, MAX_WORDS)) {
      const last = out.runs.at(-1);
      // (A new line goes with whoever wrote before it.)
      const tone = c.nl ? last[1] : toneOf(c.by);
      if (last && last[1] === tone) last[0] += c.v;
      else out.runs.push([c.v, tone]);
    }
    return out;
  }
  return null;
}

function trimmed(line) {
  let a = 0;
  let b = line.length;
  while (a < b && !line[a].v.trim()) a++;
  while (b > a && !line[b - 1].v.trim()) b--;
  return line.slice(a, b);
}

/**
 * A stretch of a recording's shape as `n` digits, 0 (still) to 9 (the loudest): what a card on home draws its wave from.
 * bytes: the loudness kept with the sound (√level × 255, one for every 40 ms).
 */
export function waveDigits(bytes, fromMs, toMs, n) {
  const a = fromMs / PEAK_MS;
  const step = Math.max(0, (Math.min(bytes.length, toMs / PEAK_MS) - a) / n);
  let out = "";
  for (let i = 0; i < n; i++) {
    let top = 0;
    const first = Math.floor(a + i * step + 1e-6);
    for (let k = first; k < Math.max(first + 1, a + (i + 1) * step - 1e-6); k++) top = Math.max(top, bytes[k] || 0);
    out += Math.round((top / 255) * 9);
  }
  return out;
}

/**
 * The song's notes as bars, [x, width, y]: x and width in thousandths of the part shown (the
 * first 24 seconds at most), y from 0 (the highest note) to 100 (the lowest). Muted clips sound
 * no notes. `clips` gives every clip as [x, width, row], for a song with few or no notes; with `toneOf`, `waves` says of
 * each what it looks like in the room: [tone (its own colour, else its singer's), its wave, 1 when it is muted, its seconds].
 */
export function songPreview(song, { toneOf = null } = {}) {
  const end = song.end();
  if (!end) return null;
  const shown = Math.min(end, SHOWN_MS);
  const at = (ms) => Math.max(0, Math.min(1000, Math.round((ms / shown) * 1000)));
  const span = (x, ms) => Math.max(1, Math.min(1000 - x, Math.round((ms / shown) * 1000)));
  const events = song.noteEvents(0, shown).slice(0, MAX_NOTES);
  let lo = Infinity;
  let hi = -Infinity;
  for (const e of events) { lo = Math.min(lo, e.p); hi = Math.max(hi, e.p); }
  const notes = events.map((e) => {
    const x = at(e.at);
    return [x, span(x, e.d), hi === lo ? 50 : Math.round(((hi - e.p) / (hi - lo)) * 100)];
  });
  const clips = song.layout().filter((c) => c.start < shown).slice(0, MAX_CLIPS).map((c) => {
    const x = at(c.start);
    return [x, span(x, clipSpan(c)), c.lane];
  });
  if (!toneOf) return { t: "song", notes, clips };
  const waves = song.layout().filter((c) => c.start < shown).slice(0, MAX_CLIPS).map((c, i) => {
    const src = song.source(c.src);
    const heard = Math.min(c.length, (shown - c.start) * (c.speed || 1)); // what of it lies within the part shown
    return [c.tint ?? toneOf(src?.by || c.by), waveDigits(fromBase64(src?.peaks || ""), c.offset, c.offset + heard, barsOf(clips[i][1], 1000)), c.muted ? 1 : 0, tenths(heard / (c.speed || 1))];
  });
  return { t: "song", notes, clips, waves };
}

/** Whether what is kept of a room knows how long each of its recordings is (what was kept before 1 January does not). */
export const knowsLengths = (p) => (p?.t === "song" ? !(p.waves || []).some((w) => w && w[3] === undefined) : p?.t === "board" ? !(p.cards || []).some((c, i) => c[4] === "s" && p.looks?.[i] && p.looks[i][3] === undefined) : true);

/** How long it sounds, in seconds (its glass is marked off by them). */
const tenths = (ms) => Math.round(ms / 100) / 10;
/** How many bars a wave gets on so much of a card's width. */
const barsOf = (w, whole) => Math.max(3, Math.min(MAX_BARS, Math.round((w / whole) * MAX_BARS)));

/** About how big a card stands on the board (the screen knows exactly; this is for a tiny map). */
function cardSize(item) {
  const d = item.data || {};
  if (item.kind === "song") return [item.w || songWidth(d.dur || 1000), 64];
  if (item.kind === "photo") {
    const w = item.w || 200;
    return [w, Math.round(w * photoRise({ w: d.w || 4, h: d.h || 3 }, item.cut))];
  }
  const text = String(item.text ?? d.text ?? "");
  const lines = Math.min(6, Math.max(1, text.split("\n").length));
  const px = WORDS_PX[item.size] || WORDS_PX[2];
  return [item.w || Math.min(320, Math.max(40, Math.round(Math.max(...text.split("\n").map(emWidth)) * px))), Math.round(px * 1.45 * lines)];
}
/** Words on the board by their size (작게 · 보통 · 크게), in px as ui/theme.css has them. */
const WORDS_PX = { 1: 13, 2: 16, 3: 22 };

/**
 * The board's cards as a small map, [x, y, width, height, kind (s song, n words, p photo), degrees it is turned if it is], within
 * 100 × 60. `ink`: the box what is drawn on the board takes, in board px ([x0, y0, x1, y1]); the map
 * takes it in, and `map` ([x0, y0, scale, ox, oy]) says where it lies, for home to paint the drawing
 * under the cards (the owner, 27 November: what was drawn on a board never showed on home). With `toneOf`, `looks` says
 * of each card what it is: a recording [tone, its wave], words [tone, the first of them, their size, how large on the map], a photo 0 (its
 * small picture is kept beside: ui/preview-pic.js). `last`: where something was last done (lastDone), kept as `at` on the map: a
 * small page looks there.
 */
export function boardPreview(board, ink = null, { toneOf = null, last = null } = {}) {
  const items = asTheyLie(board.items().slice(0, MAX_CARDS));
  if (!items.length && !ink) return null;
  const boxes = items.map((it) => {
    const [w, h] = cardSize(it);
    return { x: it.x || 0, y: it.y || 0, w, h, k: it.kind === "song" ? "s" : it.kind === "photo" ? "p" : "n", turn: it.kind === "song" ? 0 : Math.round((it.turn || 0) / 10) };
  });
  const lies = boxes.map((b) => { const [x, y, x1, y1] = boxTurned([b.x, b.y, b.x + b.w, b.y + b.h], b.turn); return { x, y, w: x1 - x, h: y1 - y }; });
  const all = ink ? [...lies, { x: ink[0], y: ink[1], w: ink[2] - ink[0], h: ink[3] - ink[1] }] : lies;
  const x0 = Math.min(...all.map((b) => b.x));
  const y0 = Math.min(...all.map((b) => b.y));
  const x1 = Math.max(...all.map((b) => b.x + b.w));
  const y1 = Math.max(...all.map((b) => b.y + b.h));
  const scale = Math.min(MAP_W / Math.max(1, x1 - x0), MAP_H / Math.max(1, y1 - y0), MAP_SCALE);
  // What is smaller than the map sits in its middle.
  const ox = Math.max(0, (MAP_W - (x1 - x0) * scale) / 2);
  const oy = Math.max(0, (MAP_H - (y1 - y0) * scale) / 2);
  const cards = boxes.map((b) => {
    const w = Math.max(2, Math.min(MAP_W, Math.round(b.w * scale)));
    const h = Math.max(2, Math.min(MAP_H, Math.round(b.h * scale)));
    return [Math.min(MAP_W - w, Math.round(ox + (b.x - x0) * scale)), Math.min(MAP_H - h, Math.round(oy + (b.y - y0) * scale)), w, h, b.k, ...(b.turn ? [b.turn] : [])];
  });
  const out = { t: "board", cards };
  if (last) out.at = [round1(Math.max(0, Math.min(MAP_W, ox + (last[0] - x0) * scale))), round1(Math.max(0, Math.min(MAP_H, oy + (last[1] - y0) * scale)))];
  if (ink) out.map = [x0, y0, scale, ox, oy].map((v) => Math.round(v * 1e4) / 1e4);
  if (toneOf) {
    out.looks = items.map((it, i) => {
      const d = it.data || {};
      const tone = it.tint ?? toneOf(it.by);
      if (it.kind === "song") return [tone, waveDigits(fromBase64(d.peaks || ""), d.offset || 0, (d.offset || 0) + (d.dur || 0), barsOf(cards[i][2], MAP_W)), 0, tenths((d.dur || 0) / (it.speed || 1))];
      if (it.kind === "photo") return 0;
      // (Last: how large they stand on the map.)
      return [tone, String(it.text ?? d.text ?? "").trim().split("\n").slice(0, 4).map((l) => l.slice(0, 24)).join("\n"), it.size || 2, Math.round((WORDS_PX[it.size] || WORDS_PX[2]) * scale * 10) / 10];
    });
  }
  return out;
}

const SITTING_MS = 10 * 60 * 1000; // made within this of the newest: one sitting
const TOGETHER_PX = 420; // …and within this of it: one thing being done
/**
 * Where something was last done on a board, [x, y] in board px: the middle of the newest thing on it and of what was made
 * with it, in one sitting and close by. strokes: what is drawn on it, `unit` of their units to a px. Null: nothing on it.
 */
export function lastDone(items, strokes = [], unit = 1) {
  const made = items.map((it) => {
    const [w, h] = cardSize(it);
    return { id: it.id, at: it.at || 0, box: [it.x || 0, it.y || 0, (it.x || 0) + w, (it.y || 0) + h] };
  });
  for (const s of strokes) {
    if (s.b === "erase" || !(s.pts?.length >= 3)) continue;
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < s.pts.length; i += 3) {
      const x = s.pts[i] / unit, y = s.pts[i + 1] / unit;
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
    }
    made.push({ id: s.id, at: s.at || 0, box });
  }
  if (!made.length) return null;
  const mid = ([a, b, c, d]) => [(a + c) / 2, (b + d) / 2];
  const newest = made.reduce((a, b) => (cmpId(b.id, a.id) > 0 ? b : a));
  const [cx, cy] = mid(newest.box);
  const box = [...newest.box];
  for (const m of made) {
    const [x, y] = mid(m.box);
    if (Math.abs(newest.at - m.at) > SITTING_MS || Math.hypot(x - cx, y - cy) > TOGETHER_PX) continue;
    box[0] = Math.min(box[0], m.box[0]); box[1] = Math.min(box[1], m.box[1]);
    box[2] = Math.max(box[2], m.box[2]); box[3] = Math.max(box[3], m.box[3]);
  }
  return mid(box);
}

/** How finely what is drawn on a board is counted for nearBoard: columns and rows over its 100 × 60 map. */
export const NEAR_GRID = [50, 30];
const NEAR_SIDES = [22, 27, 33, 40, 49, 62];
const NEAR_EDGE = 0.06; // of the square: the ground left round what is seen
const FARTHER = 1.5; // a board with more on it is seen from this much farther than its best square
const FAR_SIDES = [44, 52]; // …from this far, or farther while more is seen for it (never the whole of a wide board)
const FAR_FEW = 64; // …but a board with hardly anything on it but drawing, from here
const FAR_MOST = 78;
const PHOTO_REACH = 0.22; // of the square: a photo this close outside it is taken in too

/** A card as it is seen from near ([x, y, side] of the map): { i, x, y, w, h, worth }, or null when it is not worth its place there. */
function cardNear([x, y, box, h, k], i, [nx, ny, side], look = null) {
  // (Words are as wide as they are, not as their card.)
  const w = k === "n" && look?.[3] > 0 ? Math.min(box, Math.max(...String(look[1]).split("\n").map(emWidth)) * look[3]) : box;
  const m = side * NEAR_EDGE * 0.6;
  const right = nx + side;
  const low = ny + side;
  if (k === "p") {
    const seen = Math.max(0, Math.min(x + w, right) - Math.max(x, nx)) * Math.max(0, Math.min(y + h, low) - Math.max(y, ny));
    return seen > 0 ? { i, x, y, w, h, worth: seen * (seen >= w * h * 0.98 ? 1 : 0.4) } : null;
  }
  if (y < ny + m || y + h > low - m) return null;
  if (k === "s") {
    // A recording longer than the square is drawn shorter, so it is seen to be one: both its ends are there.
    const most = side * (1 - 2 * NEAR_EDGE);
    if (w > most) {
      if (Math.min(x + w, right) - Math.max(x, nx) < most * 0.8) return null;
      return { i, x: nx + (side - most) / 2, y, w: most, h, worth: most * h * 1.2 };
    }
    return x >= nx + m && x + w <= right - m ? { i, x, y, w, h, worth: w * h * 1.2 } : null;
  }
  // Words are read from where they begin; long ones run off the page.
  if (x < nx + m || x > right - side * 0.3) return null;
  return { i, x, y, w, h, worth: Math.min(w, right - x) * h * 1.1 };
}

/** The cards seen in that square of the map, in their order: { i (which card), x, y, w, h }. */
export const nearCards = (p, near) => p.cards.map((c, i) => cardNear(c, i, near, p.looks?.[i])).filter(Boolean);

/**
 * Where a small page looks at a board, [x, y, side] of its map. On a page as small as an icon the whole board is only
 * specks (the owner, 25 December: "작은 거로 했을 때 화이트보드는 어떻게 나오는지 한번 봐줄래?"), so it is seen from near: the square
 * with the most to see for its size, and from a little farther where there is more round it (`fartherOut`). ink: how much is
 * drawn in each field of NEAR_GRID over the map (0…1), row by row.
 */
export function nearBoard(p, ink = null) {
  const [cols, rows] = NEAR_GRID;
  const step = MAP_W / cols;
  // Sums of the ink from the corner, so any square's is four look-ups.
  const sum = ink ? new Float64Array((cols + 1) * (rows + 1)) : null;
  if (sum) for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) sum[(r + 1) * (cols + 1) + c + 1] = (ink[r * cols + c] || 0) + sum[r * (cols + 1) + c + 1] + sum[(r + 1) * (cols + 1) + c] - sum[r * (cols + 1) + c];
  const drawn = (x, y, side) => {
    if (!sum) return 0;
    const at = (v, most) => Math.max(0, Math.min(most, Math.round(v / step)));
    const [c0, c1, r0, r1] = [at(x, cols), at(x + side, cols), at(y, rows), at(y + side, rows)];
    return (sum[r1 * (cols + 1) + c1] - sum[r0 * (cols + 1) + c1] - sum[r1 * (cols + 1) + c0] + sum[r0 * (cols + 1) + c0]) * step * step * 0.9;
  };
  const cards = p.cards || [];
  let best = [19, -1, 62];
  let most = 0;
  for (const side of NEAR_SIDES) {
    const edge = side * NEAR_EDGE;
    for (let y = -edge; y <= Math.max(-edge, MAP_H + edge - side) + 0.01; y += step) {
      for (let x = -edge; x <= MAP_W + edge - side + 0.01; x += step) {
        const at = [x, y, side];
        let worth = drawn(x, y, side);
        for (let i = 0; i < cards.length; i++) worth += cardNear(cards[i], i, at, p.looks?.[i])?.worth || 0;
        // Much of it, and large: a square twice as wide must hold two and a half times as much.
        const score = worth / side ** 1.3;
        if (score > most * 1.001) [most, best] = [score, at];
      }
    }
  }
  if (!most) return best;
  return fartherOut(p, inMiddle(p, best, drawn), drawn).map(round1);
}

/**
 * The look a little farther out (the owner, the same day, not knowing which board it was: "내가 하던 거를 중심으로 쪼끔 더 멀리…
 * 근처에 사진이 있다? 그러면 사진 있는 쪽까지 같이 더 크게 해 가지고"): round what was last done there (p.at; else round the best square),
 * as far out as there is more to see for it, and any photo close by with all of it.
 */
function fartherOut(p, near, drawn) {
  const photos = (p.cards || []).filter((c) => c[4] === "p");
  const known = Array.isArray(p.at) && p.at.length === 2 && p.at.every(Number.isFinite);
  const at = known ? p.at : [near[0] + near[2] / 2, near[1] + near[2] / 2];
  const more = (a, b) => nearCards(p, a).length > nearCards(p, b).length || drawn(...a) > drawn(...b) * 1.1 + 1;
  /** A square of (at least) this side with the middle of what was being done on it, and the photos close by whole, the nearest first. */
  const square = (least) => {
    let side = least;
    const heart = side * 0.2;
    let must = [at[0] - heart, at[1] - heart, at[0] + heart, at[1] + heart];
    const apart = ([x, y, w, h]) => Math.hypot(Math.max(x - at[0] - side / 2, at[0] - side / 2 - x - w, 0), Math.max(y - at[1] - side / 2, at[1] - side / 2 - y - h, 0));
    for (const [gap, [x, y, w, h]] of photos.map((c) => [apart(c), c]).sort((a, b) => a[0] - b[0])) {
      if (gap > least * PHOTO_REACH) break;
      const all = [Math.min(must[0], x), Math.min(must[1], y), Math.max(must[2], x + w), Math.max(must[3], y + h)];
      const long = Math.max(all[2] - all[0], all[3] - all[1]) * (1 + 2 * NEAR_EDGE);
      if (long > FAR_MOST) continue;
      must = all;
      side = Math.max(side, long);
    }
    // As near to the middle of it as it can stand with all of that on it, and with no more bare ground than need be.
    const spot = (i, most) => {
      const edge = side * NEAR_EDGE * 0.7; // (a little more than cardNear asks of what stands at the edge)
      const [lo, hi] = [must[i + 2] + edge - side, must[i] - edge];
      const held = side >= most + 2 * edge ? (most - side) / 2 : Math.max(-edge, Math.min(most + edge - side, at[i] - side / 2));
      return lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, held));
    };
    return [spot(0, MAP_W), spot(1, MAP_H), side];
  };
  const nothing = [0, 0, 0];
  let seen = near;
  if (known) {
    const here = square(NEAR_SIDES[1]);
    if (more(here, nothing)) seen = here;
  }
  for (const side of (p.cards || []).length > 2 ? FAR_SIDES : [...FAR_SIDES, FAR_FEW]) {
    const far = square(Math.max(side, near[2] * (known ? 0 : FARTHER)));
    if (far[2] <= FAR_MOST && far[2] > seen[2] && more(far, seen)) seen = far;
  }
  return seen;
}

/** The same square moved so that what is seen in it stands in its middle (words by their beginning, long as they are). */
function inMiddle(p, near, drawn) {
  const [x, y, side] = near;
  const seen = nearCards(p, near).filter((c) => c.worth > 0 && !(p.cards[c.i][4] === "p" && c.worth < c.w * c.h * 0.9));
  if (!seen.length || drawn(x, y, side) > 0) return near;
  const lo = [Math.min(...seen.map((c) => c.x)), Math.min(...seen.map((c) => c.y))];
  const hi = [Math.min(x + side, Math.max(...seen.map((c) => c.x + c.w))), Math.max(...seen.map((c) => c.y + c.h))];
  // (Never past where the first of them begins: words that run off the page keep their first letter on it.)
  const from = (i) => Math.min((lo[i] + hi[i] - side) / 2, lo[i] - side * NEAR_EDGE);
  return [from(0), from(1), side];
}

const MAX_LINES = 40;
const MAX_POINTS = 15;
const DRAW_SCALE = 0.2; // a small doodle is drawn larger, never more than this
const round1 = (v) => Math.round(v * 10) / 10;

/**
 * A drawing (그림 방's layers, or 애니메이션 방's first page over its background) as a few of its
 * lines within 100 × 60, as the board's map: `layers` from the bottom up, each { strokes, visible }.
 * Each line is [colour, width, filled (1) or not (0), x, y, x, y, …]. Rubbing out is left out; with
 * many lines, the newest. The colour is kept as it was drawn (home reads it as the room does).
 */
export function drawPreview(layers) {
  const lines = [];
  for (const layer of layers || []) {
    if (!layer || layer.visible === false) continue;
    for (const s of layer.strokes || []) {
      if (!s || s.b === "erase" || !Array.isArray(s.pts) || s.pts.length < 3 || typeof s.c !== "string") continue;
      lines.push(s);
    }
  }
  if (!lines.length) return null;
  const kept = lines.slice(-MAX_LINES);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const s of kept) {
    for (let i = 0; i + 1 < s.pts.length; i += 3) {
      x0 = Math.min(x0, s.pts[i]);
      x1 = Math.max(x1, s.pts[i]);
      y0 = Math.min(y0, s.pts[i + 1]);
      y1 = Math.max(y1, s.pts[i + 1]);
    }
  }
  const scale = Math.min(MAP_W / Math.max(1, x1 - x0), MAP_H / Math.max(1, y1 - y0), DRAW_SCALE);
  const ox = (MAP_W - (x1 - x0) * scale) / 2;
  const oy = (MAP_H - (y1 - y0) * scale) / 2;
  const at = (x, y) => [round1(Math.max(0, Math.min(MAP_W, ox + (x - x0) * scale))), round1(Math.max(0, Math.min(MAP_H, oy + (y - y0) * scale)))];
  return {
    t: "draw",
    lines: kept.map((s) => {
      const n = Math.floor(s.pts.length / 3);
      const step = Math.max(1, Math.ceil((n - 1) / (MAX_POINTS - 1)));
      const thick = s.z ? s.z / 10 : [4, 8, 16][s.w] ?? 8;
      const out = [s.c.slice(0, 24), round1(Math.max(0.5, Math.min(4, thick * scale))), s.s === "fill" ? 1 : 0];
      for (let i = 0; i < n - 1; i += step) out.push(...at(s.pts[i * 3], s.pts[i * 3 + 1]));
      out.push(...at(s.pts[(n - 1) * 3], s.pts[(n - 1) * 3 + 1]));
      return out;
    }),
  };
}

/**
 * Where drawn lines are, in their own units, widths included: [x0, y0, x1, y1], or null. `lists`:
 * the strokes of each part shown (a layer, a frame, the background). Rubbing out is no place.
 */
export function inkBox(lists) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const strokes of lists || []) {
    for (const s of strokes || []) {
      if (!s || !Array.isArray(s.pts) || s.pts.length < 3 || brushOf(s) === "erase") continue;
      const r = widthOf(s) * (100 / 16) * 0.6;
      for (let i = 0; i + 1 < s.pts.length; i += 3) {
        x0 = Math.min(x0, s.pts[i] - r);
        x1 = Math.max(x1, s.pts[i] + r);
        y0 = Math.min(y0, s.pts[i + 1] - r);
        y1 = Math.max(y1, s.pts[i + 1] + r);
      }
    }
  }
  return x0 <= x1 ? [x0, y0, x1, y1] : null;
}

/**
 * How a box sits in the 100 × 60 map: in its middle with a little room round it (a line at the very
 * edge looked cut off), a small one drawn larger (never above maxScale per unit).
 */
export function boxMap(box, maxScale = DRAW_SCALE, pad = 4) {
  if (!box) return null;
  const [x0, y0, x1, y1] = box;
  const scale = Math.min((MAP_W - 2 * pad) / Math.max(1, x1 - x0), (MAP_H - 2 * pad) / Math.max(1, y1 - y0), maxScale);
  return { x0, y0, scale, ox: (MAP_W - (x1 - x0) * scale) / 2, oy: (MAP_H - (y1 - y0) * scale) / 2 };
}

/**
 * A flipbook on home plays (the owner, 27 November: drawing on any page changed nothing there): the
 * frames it shows, at most `max`, spread evenly from the first to the last, and how long one pass
 * takes at its speed (its holds counted), between 0.4 and 6 seconds. drawn(id): whether anything is drawn on a frame;
 * empty ones before the first drawn and after the last are left out.
 */
export function filmPlan(frames, fps, max = 12, drawn = null) {
  if (drawn && frames?.length) {
    // (The page just added at the end, still empty, would make the film blink.)
    const on = frames.map((f) => !!drawn(f.id));
    frames = frames.slice(on.indexOf(true) < 0 ? frames.length : on.indexOf(true), on.lastIndexOf(true) + 1);
  }
  if (!frames?.length) return null;
  const n = Math.min(max, frames.length);
  const ids = Array.from({ length: n }, (_, i) => frames[Math.round((i * (frames.length - 1)) / Math.max(1, n - 1))].id);
  const ticks = frames.reduce((t, f) => t + (f.hold || 1), 0);
  return { ids, ms: Math.round(Math.max(400, Math.min(6000, (ticks / Math.max(1, fps)) * 1000))) };
}

/** A colour in a preview: an index into the people's colours, or one of a person's own. */
const isTone = (c) => (Number.isInteger(c) && c >= 0 && c < 64) || (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c));
const isWave = (w) => typeof w === "string" && /^[0-9]{1,64}$/.test(w);

const nums = (a, n) => Array.isArray(a) && a.length === n && a.every((v) => Number.isFinite(v));

/** True for a preview home may draw (what is kept on the device is read back with care). */
export function validPreview(p) {
  if (!p || typeof p !== "object") return false;
  if (p.t === "text") {
    return typeof p.line === "string" && p.line.length <= 80 &&
      (p.runs === undefined || (Array.isArray(p.runs) && p.runs.length <= MAX_WORDS && p.runs.every((r) => Array.isArray(r) && typeof r[0] === "string" && r[0].length <= MAX_WORDS * 4 && isTone(r[1]))));
  }
  if (p.t === "song") {
    return Array.isArray(p.notes) && p.notes.length <= 64 && p.notes.every((n) => nums(n, 3)) &&
      (p.clips === undefined || (Array.isArray(p.clips) && p.clips.length <= 32 && p.clips.every((c) => nums(c, 3)))) &&
      (p.waves === undefined || (Array.isArray(p.waves) && p.waves.length === p.clips?.length && p.waves.every((w) => Array.isArray(w) && isTone(w[0]) && isWave(w[1]))));
  }
  if (p.t === "draw") {
    return Array.isArray(p.lines) && p.lines.length <= 48 && p.lines.every((l) => Array.isArray(l) && l.length >= 5 && l.length <= 3 + 2 * 16 &&
      typeof l[0] === "string" && l[0].length <= 24 && l.slice(1).every((v) => Number.isFinite(v)));
  }
  if (p.t === "board") {
    return Array.isArray(p.cards) && p.cards.length <= 32 && (p.map === undefined || nums(p.map, 5)) &&
      p.cards.every((c) => Array.isArray(c) && (c.length === 5 || (c.length === 6 && Number.isInteger(c[5]) && Math.abs(c[5]) <= 180)) && nums(c.slice(0, 4), 4) && ["s", "n", "p"].includes(c[4])) &&
      (p.at === undefined || nums(p.at, 2)) &&
      (p.looks === undefined || (Array.isArray(p.looks) && p.looks.length === p.cards.length && p.looks.every((l, i) => (p.cards[i][4] === "p" ? l === 0
        : Array.isArray(l) && isTone(l[0]) && (p.cards[i][4] === "s" ? isWave(l[1]) : typeof l[1] === "string" && l[1].length <= 120)))));
  }
  return false;
}
