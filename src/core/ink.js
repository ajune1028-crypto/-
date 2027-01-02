// Drawings: pen strokes on a surface, shared like everything else.
//
// A stroke never changes once drawn; erasing hides it with the same removes
// counter as text (odd = hidden, larger counter wins), so undo and redo work
// and two devices always agree. Strokes are drawn in id order.
//
// Points are whole numbers in hundredths of a rem from the surface's top
// left, with pressure 0..100: the same place on every screen size, because
// the whole layout is measured in rem.
//
//   stroke  { id, pts: [x, y, p, x, y, p, …], c: colour, w: width, z?: size, b?: brush, s?: style, q?: 1, m?: 1, by, at }
//
// `w` is one of three widths (2, 4, 8 px at 1 rem = 16 px); `z` a size of its own in tenths of a px
// (그림 방's size slider, 0.5 to 40 px), with `w` its nearest width for a device from before.
// `b` is a brush every device knows; `s` names a newer brush (만년필, 붓펜, 에어브러시) that a
// device from before draws as its `b`. `q: 1` is a shape made straight (its points are exact). `m: 1`
// is a line smoothed as it was drawn (core/stroke-model.js): drawn as it is, not smoothed again (a
// device from before smooths it a little more, as it does every line).
//   srm     { id, s: stroke id, n: removes counter }
//
// Used by the text room's sheets ("k:<day>" documents) and meant for the
// photo room and the whiteboard as well.

import { picOk, picPlaceOk } from "./paper-pics.js";
import { filmOf } from "./film.js";
import { pulled } from "./hold.js";
import { cmpId, validId } from "./crdt.js";
import { brushLook, tipOf, withTip } from "./brush.js";

/** Pen colours: 빨주노초파남보 and 검정 (drawn white in the dark theme). */
export const INK_COLORS = ["red", "orange", "yellow", "green", "blue", "indigo", "violet", "black"];
export const INK_WIDTHS = [1, 2, 3];
/** Each width in px at 1 rem = 16 px. */
export const WIDTH_PX = { 1: 2, 2: 4, 3: 8 };
/** A size of one's own (그림 방): 0.5 to 40 px. */
export const SIZE_MIN = 0.5;
export const SIZE_MAX = 40;
/** How thick a line may be once a drawing has been made larger (the brushes themselves stop at SIZE_MAX). */
export const GROWN_MAX = 400;
/**
 * How a stroke is laid down. "erase" rubs out the strokes under it (an area
 * eraser); whole strokes are hidden with srm instead (the stroke eraser).
 * A stroke without `b` is a pen, as strokes were before brushes.
 */
export const BRUSHES = ["pen", "pencil", "marker", "highlighter", "erase"];
/** Newer brushes, each with the older brush a device from before draws it as. */
export const STYLES = { fountain: "pen", brushpen: "pen", airbrush: "highlighter", sketch: "pencil", crayon: "pencil", fill: "marker", smudge: "highlighter" };
const MAX_POINTS = 3000;
const MAX_STOPS = 400; // size changes one line keeps (a slider dragged while drawing makes many)

/** A line's size stops as they may come from anyone: [point, size × 10, …], points rising within the line. */
function stopsOk(zs, n) {
  if (!Array.isArray(zs) || !zs.length || zs.length % 2 || zs.length > MAX_STOPS * 2) return false;
  let last = 0;
  for (let i = 0; i < zs.length; i += 2) {
    if (!isInt(zs[i], 1, n - 1) || zs[i] <= last || !isInt(zs[i + 1], 1, GROWN_MAX * 10)) return false;
    last = zs[i];
  }
  return true;
}
const MAX_UNKNOWN = 300;
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const COLOR_OK = (c) => INK_COLORS.includes(c) || (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c));

export class InkDoc {
  constructor() {
    this.version = 0;
    this.byId = new Map();
    this.picMap = new Map(); // photos laid on the paper (core/paper-pics.js): id → { id, src, w, h, file, x, y, s, ch, by, at, rm, set }
    this.waiting = new Map();
    this.seen = new Set();
    this.unknown = [];
    this.maxN = 0;
    this.cache = null;
  }

  apply(op) {
    if (!op || typeof op !== "object" || !validId(op.id)) return this.setAside(op);
    if (this.seen.has(op.id)) return "dup";
    if (op.t === "stroke") {
      const ok = Array.isArray(op.pts) && op.pts.length >= 3 && op.pts.length % 3 === 0 && op.pts.length <= MAX_POINTS * 3 &&
        op.pts.every((v, i) => (i % 3 === 2 ? isInt(v, 0, 100) : isInt(v, -100000, 1000000))) &&
        COLOR_OK(op.c) && INK_WIDTHS.includes(op.w) && typeof op.by === "string" && op.by.length <= 40 && Number.isFinite(op.at) &&
        (op.b === undefined || BRUSHES.includes(op.b)) &&
        // A style is a name; one this version does not know is drawn as its brush.
        (op.s === undefined || (typeof op.s === "string" && /^[a-z]{1,20}$/.test(op.s))) &&
        // 촉 각도: a flat tip's angle (devices from before it draw the brush as it lies by itself).
        (op.n === undefined || isInt(op.n, 0, 179)) &&
        (op.q === undefined || op.q === 1) &&
        (op.m === undefined || op.m === 1) &&
        (op.z === undefined || isInt(op.z, 1, GROWN_MAX * 10)) &&
        (op.o === undefined || isInt(op.o, 5, 99)) &&
        // 알파 잠금: drawn inside what its layer already had (a 그림 방 layer's lock).
        (op.a === undefined || op.a === 1) &&
        (op.zs === undefined || stopsOk(op.zs, op.pts.length / 3));
      if (!ok) return this.setAside(op);
      const stroke = { id: op.id, pts: op.pts, c: op.c, w: op.w, b: op.b || "pen", by: op.by, at: op.at, rm: 0 };
      if (op.z) stroke.z = op.z;
      if (op.o) stroke.o = op.o;
      if (op.s) stroke.s = op.s;
      if (op.n !== undefined) stroke.n = op.n;
      if (op.q) stroke.q = 1;
      if (op.m) stroke.m = 1;
      if (op.a) stroke.a = 1;
      if (op.zs) withStops(op.pts, (stroke.zs = op.zs));
      this.byId.set(op.id, stroke);
      this.done(op);
      for (const waiting of this.waiting.get(op.id) || []) this.apply(waiting);
      this.waiting.delete(op.id);
      return "applied";
    }
    if (op.t === "pic") {
      if (!picOk(op)) return this.setAside(op);
      this.picMap.set(op.id, { id: op.id, src: op.src, w: op.w, h: op.h, ...(op.file ? { file: op.file } : {}), ...filmOf(op), x: op.x, y: op.y, s: op.s, ch: op.ch, turn: op.turn || 0, cut: op.cut || null, by: op.by, at: op.at, rm: 0, set: op.id, worn: op.id });
      this.done(op);
      for (const waiting of this.waiting.get(op.id) || []) this.apply(waiting);
      this.waiting.delete(op.id);
      return "applied";
    }
    if (op.t === "pset") {
      if (!picPlaceOk(op)) return this.setAside(op);
      const pic = this.picMap.get(op.p);
      if (!pic) return this.wait(op.p, op);
      // The latest place is where it lies; the latest that says how it is turned and cut (an older app's does not) is how it is seen.
      const next = { ...pic };
      if (cmpId(op.id, pic.set) > 0) Object.assign(next, { x: op.x, y: op.y, s: op.s, ch: op.ch, set: op.id });
      if (op.turn !== undefined && cmpId(op.id, pic.worn) > 0) Object.assign(next, { turn: op.turn, cut: op.cut || null, worn: op.id });
      this.picMap.set(op.p, next);
      return this.done(op);
    }
    if (op.t === "srm") {
      if (!validId(op.s) || !isInt(op.n, 1, 1e9)) return this.setAside(op);
      const stroke = this.byId.get(op.s) || this.picMap.get(op.s);
      if (!stroke) return this.wait(op.s, op);
      if (op.n > stroke.rm) stroke.rm = op.n;
      return this.done(op);
    }
    return this.setAside(op);
  }

  applyAll(ops) {
    const before = this.version;
    for (const op of ops) this.apply(op);
    return this.version !== before;
  }

  done(op) {
    this.seen.add(op.id);
    this.version++;
    const n = Number(op.id.slice(0, op.id.indexOf("@")));
    if (n > this.maxN) this.maxN = n;
    return "applied";
  }

  wait(id, op) {
    if (!this.waiting.has(id)) this.waiting.set(id, []);
    this.waiting.get(id).push(op);
    return "pending";
  }

  setAside(op) {
    if (this.unknown.length < MAX_UNKNOWN) this.unknown.push(op);
    return "unknown";
  }

  get(id) {
    return this.byId.get(id) || null;
  }

  pic(id) {
    return this.picMap.get(id) || null;
  }

  /** The photos lying on it, oldest first. */
  pics() {
    return [...this.picMap.values()].filter((p) => p.rm % 2 === 0).sort((a, b) => cmpId(a.id, b.id));
  }

  /** Visible strokes, oldest first (the order they are painted in). */
  strokes() {
    if (this.cache && this.cache.version === this.version) return this.cache.list;
    const list = [...this.byId.values()].filter((s) => s.rm % 2 === 0).sort((a, b) => cmpId(a.id, b.id));
    this.cache = { version: this.version, list };
    return list;
  }

  /** The topmost visible stroke passing within `radius` of (x, y), or null. */
  strokeAt(x, y, radius) {
    const list = this.strokes();
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].b === "erase") continue;
      const pts = list[i].pts;
      const reach = radius + (list[i].z ? (list[i].z / 10) * 6 : list[i].w * 12);
      for (let j = 0; j < pts.length; j += 3) {
        const x2 = pts[j + 3] ?? pts[j];
        const y2 = pts[j + 4] ?? pts[j + 1];
        if (distToSegment(x, y, pts[j], pts[j + 1], x2, y2) <= reach) return list[i].id;
      }
    }
    return null;
  }
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** Drops points closer than `min` to the last kept one; keeps the ends. */
// A point is kept when it is this far (stroke units, 0.6 px at 1 rem = 16 px) from the last one kept:
// the hand's fine detail stays (it was 25, 4 px, and small letters came out in straight pieces).
export const THIN_UNITS = 4;

export function thinPoints(pts, min = THIN_UNITS) {
  const zs = pts.zs;
  if (pts.length <= 6) return withStops(pts.slice(), zs);
  const out = pts.slice(0, 3);
  // Where each kept point was (only when the line has size stops to carry over).
  const kept = zs?.length ? [0] : null;
  for (let i = 3; i < pts.length - 3; i += 3) {
    const k = out.length - 3;
    if (Math.hypot(pts[i] - out[k], pts[i + 1] - out[k + 1]) >= min) {
      out.push(pts[i], pts[i + 1], pts[i + 2]);
      kept?.push(i / 3);
    }
  }
  out.push(...pts.slice(-3));
  kept?.push(pts.length / 3 - 1);
  return kept ? withStops(out, stopsOnKept(zs, kept)) : out;
}

/**
 * Where a line's size changed while it was drawn: `zs` = [point, size × 10, point, size × 10, …], the
 * points in order (the owner, 12 December: "브러쉬를 줄이면 크기가 엄청 끊기게 돼… 이유를 좀 찾아봐": a
 * size changed mid-line was a new stroke from that point, with a round end and a start of its own, so
 * the line stepped and bulged). The line stays one stroke; its width eases at each stop (core/brush.js).
 * Kept on the points array itself (not listed in it: JSON leaves it out) so every painter reads it.
 */
export function withStops(pts, zs) {
  if (zs?.length) Object.defineProperty(pts, "zs", { value: zs, configurable: true, writable: true, enumerable: false });
  return pts;
}

/** The stops moved to the points kept (kept[j] = where kept point j was): each to the first kept at or after it. */
function stopsOnKept(zs, kept) {
  const out = [];
  let k = 0;
  for (let s = 0; s + 1 < zs.length; s += 2) {
    while (k < kept.length - 1 && kept[k] < zs[s]) k++;
    // Two stops come to one point: the later size.
    if (out.length && out[out.length - 2] === k) out[out.length - 1] = zs[s + 1];
    else out.push(k, zs[s + 1]);
  }
  return out;
}

/** Size stops as a stroke keeps them: points within the line and rising, sizes within the slider's. */
function cleanStops(zs, n) {
  if (!Array.isArray(zs)) return null;
  const out = [];
  for (let i = 0; i + 1 < zs.length && out.length < MAX_STOPS * 2; i += 2) {
    const at = Math.round(zs[i]);
    const z = Math.round(Math.max(1, Math.min(GROWN_MAX * 10, zs[i + 1])));
    if (!Number.isFinite(at) || !Number.isFinite(z) || at < 1 || at >= n) continue;
    if (out.length && at <= out[out.length - 2]) continue;
    out.push(at, z);
  }
  return out.length ? out : null;
}

/** The points thinned as little as fits a stroke (MAX_POINTS): a very long line more, never cut short. */
function thinToFit(pts) {
  let min = THIN_UNITS;
  let kept = thinPoints(pts, min);
  while (kept.length > MAX_POINTS * 3) {
    min *= 1.5;
    kept = thinPoints(pts, min);
  }
  return kept;
}

/** The brush a stroke is drawn with: its style where it has one. */
export function brushOf(stroke) {
  const brush = stroke.s || stroke.b || "pen";
  return stroke.n === undefined ? brush : withTip(brush, stroke.n);
}

/** A stroke's width in px at 1 rem = 16 px: its own size, or its width's. */
export function widthOf(stroke) {
  return stroke.z ? stroke.z / 10 : WIDTH_PX[stroke.w] || 4;
}

/** Of the three widths, the one that looks nearest to `px` (halfway between them on a doubling scale). */
export function nearestWidth(px) {
  return px < 2 * Math.SQRT2 ? 1 : px < 4 * Math.SQRT2 ? 2 : 3;
}

/** How a stroke was drawn, as strokeOps takes it again: a move, a copy, a new colour keep all of it. */
export function drawnAs(s) {
  return { color: s.c, width: s.w, size: s.z ? s.z / 10 : undefined, brush: s.b || "pen", style: s.s, nib: s.n, shape: !!s.q, opacity: opacityOf(s), inside: !!s.a, modelled: !!s.m, zs: s.zs || null, grown: true };
}

export function strokeOps(clock, ink, { pts, color, width, size, by, at = Date.now(), brush = "pen", style, nib, shape = false, opacity, inside = false, modelled = false, zs = null, grown = false }) {
  clock.atLeast(ink.maxN);
  // A shape's points are already few and exact (thinning would cut its corners).
  const stops = shape ? null : cleanStops(zs ?? pts.zs, pts.length / 3);
  const kept = shape ? pts.slice(0, MAX_POINTS * 3) : thinToFit(withStops(pts.slice(), stops));
  const op = { t: "stroke", id: clock.next(), pts: kept, c: color, w: width, by, at };
  // Where its size changed while it was drawn (devices from before it draw the whole line at its first size).
  if (kept.zs?.length) op.zs = kept.zs.slice();
  if (Number.isFinite(size)) {
    op.z = Math.round(Math.max(grown ? 0.1 : SIZE_MIN, Math.min(grown ? GROWN_MAX : SIZE_MAX, size)) * 10);
    op.w = nearestWidth(op.z / 10);
  }
  const tip = tipOf(brush);
  if (tip.angle !== null) {
    nib = tip.angle;
    brush = tip.base;
  }
  // Pen strokes leave `b` out, so devices from before brushes draw them as they always did; a
  // newer brush goes as its style, with the older brush it falls back to.
  if (style === undefined && STYLES[brush]) {
    style = brush;
    brush = STYLES[brush];
  }
  if (brush !== "pen") op.b = brush;
  if (style) op.s = style;
  if (nib !== undefined) op.n = nib;
  if (shape) op.q = 1;
  // Smoothed as it was drawn: drawn as it is.
  else if (modelled) op.m = 1;
  // 불투명 (Procreate's second slider) as a whole percent, 5 to 99; full strength is left out so
  // devices from before it draw the stroke as they always did.
  if (Number.isFinite(opacity) && opacity < 0.995) op.o = Math.max(5, Math.min(99, Math.round(opacity * 100)));
  // 알파 잠금: only over what its layer already had (devices from before it draw it plainly).
  if (inside) op.a = 1;
  return { ops: [op], atoms: [{ k: "ink+", s: op.id }] };
}

/** A stroke's 불투명, 0.05 to 1 (1 when it has none of its own). */
export function opacityOf(stroke) {
  return stroke?.o ? Math.max(5, Math.min(100, stroke.o)) / 100 : 1;
}

/**
 * Where a stroke can leave paint: [x0, y0, x1, y1] in stroke units, its points widened by as far as its
 * brush reaches beside them (a board draws only the lines that reach the screen, and draws again only
 * the part of the picture a removed line covered).
 */
export function strokeBox(stroke) {
  const pts = stroke.pts || [];
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i + 1 < pts.length; i += 3) {
    const x = pts[i];
    const y = pts[i + 1];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x0 > x1) return [0, 0, 0, 0];
  // The brush's whole width (its marks reach half of it from the line; airbrush mist and crayon a little
  // more), and a little for the soft edge.
  let px = widthOf(stroke);
  for (let i = 1; i < (stroke.zs?.length || 0); i += 2) px = Math.max(px, stroke.zs[i] / 10);
  const reach = px * (100 / 16) * brushLook(brushOf(stroke)).scale * 1.2 + 16;
  return [x0 - reach, y0 - reach, x1 + reach, y1 + reach];
}

/** Whether two boxes [x0, y0, x1, y1] overlap (touching counts). */
export function boxesMeet(a, b) {
  return a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
}

/** Whether box a lies wholly inside box b. */
export function boxWithin(a, b) {
  return a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3];
}

/** The box around both (either may be null). */
export function boxAround(a, b) {
  if (!a) return b ? b.slice() : null;
  if (!b) return a.slice();
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
}

export function eraseOps(clock, ink, strokeId) {
  const stroke = ink.get(strokeId);
  if (!stroke || stroke.rm % 2 === 1) return { ops: [], atoms: [] };
  clock.atLeast(ink.maxN);
  return { ops: [{ t: "srm", id: clock.next(), s: strokeId, n: stroke.rm + 1 }], atoms: [{ k: "ink-", s: strokeId }] };
}

/**
 * Strokes moved by (dx, dy) stroke units, as the 올가미 moves what is inside it: each goes and comes
 * back further along (the same colour, width and brush). One undo step puts them back.
 */
export function moveStrokesOps(clock, ink, ids, dx, dy, by) {
  const ops = [];
  const atoms = [];
  for (const id of ids) {
    const s = ink.get(id);
    if (!s || s.rm % 2 === 1) continue;
    const gone = eraseOps(clock, ink, id);
    const pts = s.pts.map((v, i) => (i % 3 === 0 ? Math.round(v + dx) : i % 3 === 1 ? Math.round(v + dy) : v));
    const made = strokeOps(clock, ink, { ...drawnAs(s), pts, by });
    ops.push(...gone.ops, ...made.ops);
    atoms.push(...gone.atoms, ...made.atoms);
  }
  return { ops, atoms };
}

/**
 * Strokes made k times as large round (ax, ay), their lines as much thicker: drawn again from their points,
 * so they stay sharp at any size. One undo step puts them back. `ids` are the new lines'.
 */
export const scaleStrokesOps = (clock, ink, ids, ax, ay, k, by) => pullStrokesOps(clock, ink, ids, { k, ax, ay }, by);

/** Lines pulled (core/hold.js): grown, turned and moved at once, each made anew as it then lies. */
export function pullStrokesOps(clock, ink, ids, pull, by) {
  const k = pull.k ?? 1;
  const ops = [];
  const atoms = [];
  const now = [];
  for (const id of ids) {
    const s = ink.get(id);
    if (!s || s.rm % 2 === 1) continue;
    const gone = eraseOps(clock, ink, id);
    const made = strokeOps(clock, ink, { ...drawnAs(s), pts: pulledPoints(s.pts, pull), size: widthOf(s) * k, zs: s.zs ? s.zs.map((v, i) => (i % 2 ? v * k : v)) : null, by });
    ops.push(...gone.ops, ...made.ops);
    atoms.push(...gone.atoms, ...made.atoms);
    now.push(made.ops[0].id);
  }
  return { ops, atoms, ids: now };
}
/** A line's points (x, y, pressure, …) where a pull takes them. */
export function pulledPoints(pts, pull) {
  const out = pts.slice();
  for (let i = 0; i + 1 < pts.length; i += 3) {
    const [x, y] = pulled(pts[i], pts[i + 1], pull);
    out[i] = Math.round(x);
    out[i + 1] = Math.round(y);
  }
  return out;
}

/** How far (x, y) is from a line's middle, less half its width: 0 or under is on it (or inside what it fills). */
function farFrom(s, x, y) {
  const { pts } = s;
  const half = (widthOf(s) * 100) / 16 / 2;
  if (s.s === "fill") {
    const ring = [];
    for (let i = 0; i < pts.length; i += 3) ring.push(pts[i], pts[i + 1]);
    if (insidePolygon(ring, x, y)) return 0;
  }
  let best = Math.hypot(x - pts[0], y - pts[1]);
  for (let i = 3; i < pts.length; i += 3) {
    const dx = pts[i] - pts[i - 3];
    const dy = pts[i + 1] - pts[i - 2];
    const t = Math.max(0, Math.min(1, ((x - pts[i - 3]) * dx + (y - pts[i - 2]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - pts[i - 3] - t * dx, y - pts[i - 2] - t * dy));
  }
  return best - half;
}

/**
 * The drawing under a finger: the line within `reach` of (x, y) and every line it goes on to, each within
 * `gap` of the one before - so a face comes with its eyes, and the drawing beside it stays. Where the
 * 지우개 went over it comes too (it is part of how it looks) but leads no further. Ids in drawing order.
 */
export function drawingAt(strokes, x, y, reach, gap = 90) {
  const lines = strokes.filter((s) => s.b !== "erase");
  const near = (s) => { const b = strokeBox(s); return x >= b[0] - reach && x <= b[2] + reach && y >= b[1] - reach && y <= b[3] + reach; };
  const hit = lines.filter((s) => near(s) && farFrom(s, x, y) <= reach).pop();
  if (!hit) return [];
  // Each line leaves its number in the squares it passes; lines in the same or neighbouring squares touch.
  const cells = new Map();
  const squares = (s) => {
    const out = new Set();
    const { pts } = s;
    for (let i = 0; i < pts.length; i += 3) {
      const [x0, y0] = i ? [pts[i - 3], pts[i - 2]] : [pts[0], pts[1]];
      const n = Math.max(1, Math.ceil(Math.hypot(pts[i] - x0, pts[i + 1] - y0) / gap));
      for (let j = 1; j <= n; j++) out.add(Math.floor((x0 + ((pts[i] - x0) * j) / n) / gap) + "," + Math.floor((y0 + ((pts[i + 1] - y0) * j) / n) / gap));
    }
    return out;
  };
  const of = new Map(strokes.map((s) => [s, squares(s)]));
  for (const s of strokes) for (const c of of.get(s)) cells.has(c) ? cells.get(c).push(s) : cells.set(c, [s]);
  const held = new Set([hit]);
  const next = [hit];
  while (next.length) {
    const s = next.pop();
    if (s.b === "erase") continue;
    for (const c of of.get(s)) {
      const [i, j] = c.split(",").map(Number);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const t of cells.get(i + a + "," + (j + b)) || []) if (!held.has(t)) { held.add(t); next.push(t); }
    }
  }
  return strokes.filter((s) => held.has(s)).map((s) => s.id);
}

/** Inside a closed loop [x, y, x, y, …] (even-odd). */
function insidePolygon(loop, x, y) {
  let inside = false;
  for (let i = 0, j = loop.length - 2; i < loop.length; j = i, i += 2) {
    const xi = loop[i], yi = loop[i + 1], xj = loop[j], yj = loop[j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * The strokes a lasso holds (the text room's and 그림 방's 올가미; loop in stroke units): more than half
 * of a stroke's points inside the loop, or its middle — as GoodNotes' lasso takes handwriting, and
 * ArtCraft's moodboard lasso takes what it mostly surrounds.
 */
export function strokesWithinLoop(strokes, loop) {
  if (!loop || loop.length < 6) return [];
  const out = [];
  for (const s of strokes) {
    let n = 0, inside = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i + 1 < s.pts.length; i += 3) {
      const x = s.pts[i], y = s.pts[i + 1];
      n++;
      if (insidePolygon(loop, x, y)) inside++;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (n && (inside * 2 > n || insidePolygon(loop, (x0 + x1) / 2, (y0 + y1) / 2))) out.push(s.id);
  }
  return out;
}

/** Copies of strokes moved by (dx, dy) (the 올가미's 복제); the originals stay. */
export function copyStrokesOps(clock, ink, ids, dx, dy, by) {
  const ops = [];
  const atoms = [];
  for (const id of ids) {
    const s = ink.get(id);
    if (!s || s.rm % 2 === 1) continue;
    const pts = s.pts.map((v, i) => (i % 3 === 0 ? Math.round(v + dx) : i % 3 === 1 ? Math.round(v + dy) : v));
    const made = strokeOps(clock, ink, { ...drawnAs(s), pts, by });
    ops.push(...made.ops);
    atoms.push(...made.atoms);
  }
  return { ops, atoms };
}

/** Strokes of another drawing, drawn here just as they were there (a note's paper going into another note). */
export function copyInkOps(clock, ink, strokes, by) {
  const ops = [];
  const atoms = [];
  for (const s of strokes) {
    const made = strokeOps(clock, ink, { ...drawnAs(s), pts: s.pts.slice(), by });
    ops.push(...made.ops);
    atoms.push(...made.atoms);
  }
  return { ops, atoms };
}

/** Strokes in another colour (the 올가미's 색 on 그림): each goes and comes back the same but for its colour. */
export function recolorStrokesOps(clock, ink, ids, color, by) {
  const ops = [];
  const atoms = [];
  if (!COLOR_OK(color)) return { ops, atoms };
  for (const id of ids) {
    const s = ink.get(id);
    if (!s || s.rm % 2 === 1 || s.c === color || s.b === "erase") continue;
    const gone = eraseOps(clock, ink, id);
    const made = strokeOps(clock, ink, { ...drawnAs(s), pts: s.pts, color, by });
    ops.push(...gone.ops, ...made.ops);
    atoms.push(...gone.atoms, ...made.atoms);
  }
  return { ops, atoms };
}

/** Undo or redo of drawing and erasing, judged against the drawing as it is now. */
export function invertInkOps(ink, clock, atoms, dir) {
  clock.atLeast(ink.maxN);
  const undo = dir === "undo";
  const ops = [];
  const counters = new Map();
  for (const atom of undo ? atoms.slice().reverse() : atoms) {
    const stroke = ink.get(atom.s) || ink.pic?.(atom.s);
    if (!stroke) continue;
    if (atom.k === "pset") {
      ops.push({ t: "pset", id: clock.next(), p: atom.s, ...(undo ? atom.from : atom.to) });
      continue;
    }
    const rm = counters.has(atom.s) ? counters.get(atom.s) : stroke.rm;
    const shown = rm % 2 === 0;
    const want = atom.k === "ink+" ? !undo : undo;
    if (shown === want) continue;
    counters.set(atom.s, rm + 1);
    ops.push({ t: "srm", id: clock.next(), s: atom.s, n: rm + 1 });
  }
  return ops;
}

/**
 * The spots a drawing's lines close round, on an n × n grid of spots (line[k] = 1 where a line is):
 * lines are made a spot thicker first, so a gap of a spot or so still closes; whatever cannot be
 * reached from the grid's edge without crossing a line is inside. depth[k] is how many spots an inside
 * spot lies from the (thickened) line, 1 right by it. (엑스레이: the owner, 27 November.)
 * edge[k] = 1 on the line round an inside and the spots between them: the thickened line's spots nearer
 * the inside than the outside (a line's own spot also when it is as near, or one more: a sharp corner's
 * tip), so the outside past the line is never edge (the owner, 3 December: "옆에 거를 비추어 준다").
 */
export function enclosedSpots(line, n) {
  const size = n * n;
  const wall = new Uint8Array(size);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      if (!line[j * n + i]) continue;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const a = i + di;
          const b = j + dj;
          if (a >= 0 && b >= 0 && a < n && b < n) wall[b * n + a] = 1;
        }
      }
    }
  }
  // From the edge inward, over everything but the lines: that is outside.
  const outside = new Uint8Array(size);
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  const reach = (k) => {
    if (!wall[k] && !outside[k]) {
      outside[k] = 1;
      queue[tail++] = k;
    }
  };
  for (let t = 0; t < n; t++) {
    reach(t);
    reach((n - 1) * n + t);
    reach(t * n);
    reach(t * n + n - 1);
  }
  while (head < tail) {
    const k = queue[head++];
    const i = k % n;
    if (i > 0) reach(k - 1);
    if (i < n - 1) reach(k + 1);
    if (k >= n) reach(k - n);
    if (k < size - n) reach(k + n);
  }
  const inside = new Uint8Array(size);
  for (let k = 0; k < size; k++) inside[k] = !wall[k] && !outside[k] ? 1 : 0;
  // How far in: steps from the lines, through the inside.
  const depth = new Uint16Array(size);
  head = 0;
  tail = 0;
  for (let k = 0; k < size; k++) if (wall[k]) queue[tail++] = k;
  while (head < tail) {
    const k = queue[head++];
    const i = k % n;
    const d = depth[k] + 1;
    for (const m of [i > 0 ? k - 1 : -1, i < n - 1 ? k + 1 : -1, k >= n ? k - n : -1, k < size - n ? k + n : -1]) {
      if (m < 0 || !inside[m] || depth[m]) continue;
      depth[m] = d;
      queue[tail++] = m;
    }
  }
  // The edge: through the thickened line, steps from the inside and from the outside.
  const far = (from) => {
    const d = new Uint16Array(size).fill(65535);
    let h = 0;
    let t = 0;
    for (let k = 0; k < size; k++) if (from[k]) { d[k] = 0; queue[t++] = k; }
    while (h < t) {
      const k = queue[h++];
      const i = k % n;
      for (const m of [i > 0 ? k - 1 : -1, i < n - 1 ? k + 1 : -1, k >= n ? k - n : -1, k < size - n ? k + n : -1]) {
        if (m < 0 || !wall[m] || d[m] <= d[k] + 1) continue;
        d[m] = d[k] + 1;
        queue[t++] = m;
      }
    }
    return d;
  };
  const edge = new Uint8Array(size);
  if (inside.some(Boolean)) {
    const fromIn = far(inside);
    const fromOut = far(outside);
    for (let k = 0; k < size; k++) {
      if (!wall[k] || fromIn[k] === 65535) continue;
      if (fromIn[k] < fromOut[k] || (line[k] && fromIn[k] <= fromOut[k] + 1)) edge[k] = 1;
    }
  }
  return { inside, depth, edge };
}

/** Stroke units per whiteboard pixel (as on a sheet: hundredths of a 16 px rem). */
export const BOARD_INK_UNIT = 100 / 16;

/**
 * Strokes to carry to another room (비서's 바구니, the day's plan 6.8): their points as the screen px
 * they were seen at (units ÷ unitsPerPx), from their own top left; colour, width, brush, shape and
 * 불투명 as they were. Rubbed-out strokes and the eraser's own are left.
 */
export function carryStrokes(ink, ids, unitsPerPx) {
  const list = ids.map((id) => ink.get(id)).filter((s) => s && s.rm % 2 !== 1 && s.b !== "erase");
  if (!list.length) return [];
  let x0 = Infinity;
  let y0 = Infinity;
  for (const s of list) {
    for (let i = 0; i < s.pts.length; i += 3) {
      if (s.pts[i] < x0) x0 = s.pts[i];
      if (s.pts[i + 1] < y0) y0 = s.pts[i + 1];
    }
  }
  const k = unitsPerPx > 0 ? unitsPerPx : 1;
  const px = (v) => Math.round(v * 10) / 10;
  return list.map((s) => ({
    pts: s.pts.map((v, i) => (i % 3 === 0 ? px((v - x0) / k) : i % 3 === 1 ? px((v - y0) / k) : v)),
    c: s.c,
    w: s.w,
    ...(s.z ? { z: s.z } : {}),
    ...(s.zs ? { zs: s.zs.slice() } : {}),
    b: s.b || "pen",
    ...(s.s ? { s: s.s } : {}),
    ...(s.n !== undefined ? { n: s.n } : {}),
    ...(s.q ? { q: 1 } : {}),
    ...(s.m ? { m: 1 } : {}),
    ...(opacityOf(s) < 1 ? { o: Math.round(opacityOf(s) * 100) } : {}),
  }));
}

/**
 * Carried strokes put down in a layer whose units are px × unitsPerPx, their middle at (cx, cy):
 * new strokes of mine, one undo. `color` may change each stroke's colour on the way (a 그림 방's
 * black stays black).
 */
export function landStrokesOps(clock, ink, carried, unitsPerPx, cx, cy, by, color = (c) => c) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const s of carried) {
    for (let i = 0; i < (s.pts?.length || 0); i += 3) {
      x0 = Math.min(x0, s.pts[i]);
      x1 = Math.max(x1, s.pts[i]);
      y0 = Math.min(y0, s.pts[i + 1]);
      y1 = Math.max(y1, s.pts[i + 1]);
    }
  }
  if (!Number.isFinite(x0)) return { ops: [], atoms: [] };
  const k = unitsPerPx > 0 ? unitsPerPx : 1;
  const ox = cx - ((x0 + x1) / 2) * k;
  const oy = cy - ((y0 + y1) / 2) * k;
  const ops = [];
  const atoms = [];
  for (const s of carried) {
    if (!Array.isArray(s.pts) || s.pts.length < 3) continue;
    const pts = s.pts.map((v, i) => (i % 3 === 0 ? Math.round(ox + v * k) : i % 3 === 1 ? Math.round(oy + v * k) : v));
    const made = strokeOps(clock, ink, { pts, color: color(s.c), width: s.w, size: s.z ? s.z / 10 : undefined, by, brush: s.b || "pen", style: s.s, nib: s.n, shape: !!s.q, opacity: s.o ? s.o / 100 : undefined, modelled: s.m === 1, zs: s.zs || null, grown: true });
    ops.push(...made.ops);
    atoms.push(...made.atoms);
  }
  return { ops, atoms };
}

/**
 * 아래로 합치기 (그림 방): the strokes of a layer go into the layer below, in their order and on top of
 * what it had, each as it was; the layer above is left empty. Two docs change: { into, from }, each
 * { ops, atoms } for its own doc (one undo takes both back).
 */
export function mergeStrokesOps(clock, above, below, by) {
  const into = { ops: [], atoms: [] };
  const from = { ops: [], atoms: [] };
  clock.atLeast(Math.max(above.maxN, below.maxN));
  for (const s of above.strokes()) {
    // Each as it was (a hand's line stays one: its points were thinned once already and stay so).
    const made = strokeOps(clock, below, { ...drawnAs(s), pts: s.pts, by });
    into.ops.push(...made.ops);
    into.atoms.push(...made.atoms);
    const gone = eraseOps(clock, above, s.id);
    from.ops.push(...gone.ops);
    from.atoms.push(...gone.atoms);
  }
  return { into, from };
}
