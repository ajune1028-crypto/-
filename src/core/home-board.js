// 홈 '보드' 보기 (the owner, 27 November: "방을 내가 원하는 그거로 해 놓고 내가 원하는 위치에 넣을 수 있게… 크기를
// 많이 줄이면 제목은 아래에 나오고 아이콘"): where each room stands on a half's board and how big it is, in
// cells of a grid `cols` wide. A room stays where it was put, gaps and all (no pulling everything up as
// a phone's home screen does), on others too (3 December). The smaller lies in front, even laid wholly on
// a big one ("작은 게 우선시해서 앞으로 보이게끔… 완전 다 가릴 때는"), so both show; only two of about one size
// laid almost wholly on one another would hide one, and then one goes a little aside. Of two alike the last
// put lies in front. Eight handles (four sides, four corners) and pushing a hidden one down come from
// react-grid-layout (MIT), written anew for this app.
//
// Cells are only the measure, not a mould (the owner, 25 December: "자율성이나 그런 거를 높여줘… 딱 지금은 맞춰져 있는
// 느낌인데"): a room stands anywhere between them and is any size, to a hundredth of a cell. Side by side in cells (one
// ends where the other begins) they still have the board's gap between them on the screen. What stands almost in line
// with its neighbours comes into line (inLine), as in Keynote; new rooms take whole cells.

/** A card's size when a room has no spot yet. */
export const CARD = { w: 3, h: 2 };
/** The tallest a room may be, in rows. */
export const MAX_ROWS = 6;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** To a hundredth of a cell: free to the eye, short to keep. */
const fine = (v) => Math.round(v * 100) / 100;
// Two rooms side by side have the board's gap between them, about a tenth of a cell: less than this shared is not
// lying on one another.
const TOUCH = 0.07;

/** Whether two spots lie on one another (just meeting is not). */
export function overlaps(a, b) {
  return a.x < b.x + b.w - TOUCH && b.x < a.x + a.w - TOUCH && a.y < b.y + b.h - TOUCH && b.y < a.y + a.h - TOUCH;
}

/** A spot brought inside a board `cols` wide (at least one cell, at most the columns and MAX_ROWS); its place in the pile kept. */
function inside({ x, y, w, h, z }, cols) {
  const ww = clamp(fine(w) || 1, 1, cols);
  const hh = clamp(fine(h) || 1, 1, MAX_ROWS);
  const spot = { x: fine(clamp(fine(x) || 0, 0, cols - ww)), y: Math.max(0, fine(y) || 0), w: ww, h: hh };
  if (Number.isFinite(z) && z > 0) spot.z = z;
  return spot;
}

const area = (s) => s.w * s.h;
const shared = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
/**
 * Whether two spots lie almost wholly on one another (three quarters of the smaller and more): one would
 * hide the other. Less than that they may overlap (the owner, 3 December: "겹치게도… 완벽히 겹치면 안 되니까").
 */
export function covers(a, b) {
  return shared(a, b) >= 0.75 * Math.min(area(a), area(b));
}

/** Whether `top`, laid over `under`, hides three quarters of it or more (a small one on a big one does not). */
export function hides(top, under) {
  return shared(top, under) >= 0.75 * area(under);
}

/** Whether `a` lies in front of `b`: the smaller (in cells); of two alike, the one put last. */
function inFront(a, b) {
  return area(a) < area(b) || (area(a) === area(b) && (a.z || 0) > (b.z || 0));
}

/**
 * Whether two rooms, the smaller in front, would hide one: the one in front covers three quarters of the
 * one behind. Only two of about one size can; a small one on a big one, or a big one over a small one,
 * never (the small one shows in front of it).
 */
export function clashes(a, b) {
  if (!overlaps(a, b)) return false;
  return inFront(a, b) ? hides(a, b) : hides(b, a);
}

/**
 * The rooms from back to front, the order they are drawn in: the bigger behind, the smaller in front; of
 * two alike, the one put last in front (then reading order). Returns a Map id → layer, 1 at the back.
 */
export function paintOrder(layout) {
  const all = [...layout].sort(([, a], [, b]) => area(b) - area(a) || (a.z || 0) - (b.z || 0) || a.y - b.y || a.x - b.x);
  return new Map(all.map(([id], i) => [id, i + 1]));
}

/**
 * The spots in reading order, each going down only while it and one placed before it hide one another
 * (the one in front hides most of the one behind): rooms may overlap, never hide one another.
 */
function settle(list) {
  const order = list.slice().sort((a, b) => a.y - b.y || a.x - b.x);
  const placed = [];
  // One put by hand: only hiding counts. Two never put (a narrower screen pushed them together): not
  // almost wholly on one another either.
  const clash = (a, b) => (!a.z && !b.z ? covers(a, b) : clashes(a, b));
  for (const s of order) {
    const spot = { ...s };
    while (placed.some((p) => clash(spot, p))) spot.y++;
    placed.push(spot);
  }
  return new Map(placed.map(({ id, ...rest }) => [id, rest]));
}

/** The first free place for a spot of w × h, row by row, left to right. */
function freePlace(taken, w, h, cols) {
  for (let y = 0; ; y++) {
    for (let x = 0; x + w <= cols; x++) {
      const spot = { x, y, w, h };
      if (!taken.some((t) => overlaps(spot, t))) return spot;
    }
  }
}

/**
 * The board for these rooms (`ids` in the order they come on the half): kept spots (`saved`, id →
 * [x, y, w, h]) where they were put, brought inside the board and off one another; the others into
 * the first free places in turn, a card's size each. Returns a Map id → { x, y, w, h }.
 */
export function boardLayout(ids, saved, cols, card = CARD) {
  const keep = [];
  for (const id of ids) {
    const s = saved?.[id];
    if (Array.isArray(s) && (s.length === 4 || s.length === 5) && s.every(Number.isFinite)) keep.push({ id, ...inside({ x: s[0], y: s[1], w: s[2], h: s[3], z: s[4] }, cols) });
  }
  const layout = settle(keep);
  const taken = [...layout.values()];
  for (const id of ids) {
    if (layout.has(id)) continue;
    const spot = freePlace(taken, Math.min(card.w, cols), card.h, cols);
    layout.set(id, spot);
    taken.push(spot);
  }
  return layout;
}

const topOf = (layout) => Math.max(0, ...[...layout.values()].map((v) => v.z || 0));

/**
 * The room `id` moved to (x, y), anywhere between the cells: it stands there, on others too, and they stay (the
 * owner, 3 December: "내가 원하는 곳, 즉 겹치게도"), a big one over a small one as well (the small one shows in
 * front). Laid so one would hide the other (clashes), it goes a little aside, to whichever side is free first, so
 * both still show ("완벽히 겹치면 안 되니까 그건 알아서 조금 빠져서"); an icon goes a whole cell (half on another, the two
 * names ran together). Of those alike, it lies in front.
 */
export function moveSpot(layout, id, x, y, cols) {
  const s = layout.get(id);
  if (!s) return layout;
  const others = [...layout].filter(([k]) => k !== id).map(([, v]) => v);
  const z = topOf(layout) + 1;
  let me = { ...inside({ ...s, x, y, z: undefined }, cols), z };
  if (others.some((o) => clashes(me, o))) {
    const aside = (by) => {
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1]]) {
        const c = { ...inside({ ...me, x: me.x + dx * by, y: me.y + dy * by }, cols), z };
        if ((c.x !== me.x || c.y !== me.y) && !others.some((o) => clashes(c, o))) return c;
      }
      return null;
    };
    me = (tileLook(me) === "icon" ? null : aside(0.5)) || aside(1) || aside(1.5) || aside(2) || me;
  }
  const next = new Map(layout);
  next.set(id, me);
  return next;
}

/**
 * A room's spot with some of its sides drawn (the owner, 3 December: "그 모든 방향에서 꾹 누르면 우선 그 크기
 * 바꿀 수 있게"): `edges` { l, r, t, b } are the sides that follow, by dx columns and dy rows; the sides
 * across stay. Never past the board's sides or top, never less than one cell, never taller than MAX_ROWS. They go
 * exactly as far as they are drawn (no jump from cell to cell).
 */
export function pullEdges(s, { l = false, r = false, t = false, b = false } = {}, dx = 0, dy = 0, cols = Infinity) {
  const right = s.x + s.w;
  const bottom = s.y + s.h;
  let x0 = s.x;
  let x1 = right;
  let y0 = s.y;
  let y1 = bottom;
  if (l) x0 = clamp(s.x + dx, 0, right - 1);
  if (r) x1 = clamp(right + dx, x0 + 1, cols);
  if (t) y0 = clamp(s.y + dy, Math.max(0, bottom - MAX_ROWS), bottom - 1);
  if (b) y1 = clamp(bottom + dy, y0 + 1, y0 + MAX_ROWS);
  return { x: fine(x0), y: fine(y0), w: fine(x1 - x0), h: fine(y1 - y0) };
}

/**
 * An icon drawn by its edge grows as the round thing it is: the edge held follows the finger, its breadth and its
 * height together, the side across stays. `by` is how far the held edge is drawn out, in cells across and in rows
 * (the same length on the screen); drawn far enough it is a card, or by one side only a line or a tall card, whose
 * other measure is what it was.
 */
export function pullIcon(s, edges, by, cols = Infinity) {
  const all = { l: !!edges.l, r: !!edges.r, t: !!edges.t, b: !!edges.b };
  const across = all.l || all.r;
  const up = all.t || all.b;
  const grown = pullEdges(s, { l: all.l, r: all.r || (!all.l && up), t: all.t, b: all.b || (!all.t && across) }, all.l ? -by.x : by.x, all.t ? -by.y : by.y, cols);
  if (tileLook(grown) === "icon" || (across && up)) return grown;
  return across ? { ...grown, y: s.y, h: s.h } : { ...grown, x: s.x, w: s.w };
}

/**
 * Two fingers spread or closed on a room (`scale`): bigger or smaller about its middle, kept on the board.
 */
export function pinchSpot(s, scale, cols = Infinity) {
  const w = clamp(s.w * scale, 1, cols);
  const h = clamp(s.h * scale, 1, MAX_ROWS);
  return { x: fine(clamp(s.x + (s.w - w) / 2, 0, cols - w)), y: fine(Math.max(0, s.y + (s.h - h) / 2)), w: fine(w), h: fine(h) };
}

/**
 * What stands almost in line comes into line, and only then: a carried spot (`edges` null) or the drawn sides of one
 * (`edges` as for pullEdges) go the last little way (`tol`, { x, y } in cells) to the sides of the rooms near by, to
 * stand right beside them (the board's gap between), or to the board's own sides. Everywhere else it stands where the
 * finger has it. Returns { x, y, w, h, lines }: `lines` says which sides came into line with which, to be shown
 * ({ axis, at, end, from, to }: the side at `at`, `end` when it is a right or lower one, from … to along it).
 */
export function inLine(s, others, cols, tol, edges = null) {
  const near = (o) => o.x < s.x + s.w + 1.5 && s.x < o.x + o.w + 1.5 && o.y < s.y + s.h + 1.5 && s.y < o.y + o.h + 1.5;
  const close = others.filter(near);
  const out = { x: s.x, y: s.y, w: s.w, h: s.h };
  const lines = [];
  for (const [axis, p, size, low, high, cross, breadth, end] of [["x", "x", "w", "l", "r", "y", "h", cols], ["y", "y", "h", "t", "b", "x", "w", Infinity]]) {
    // Each side that may come into line, and where to: another's same side first (a line is shown), beside it, the board.
    const sides = [];
    if (!edges || edges[low]) sides.push([s[p], false]);
    if (!edges || edges[high]) sides.push([s[p] + s[size], true]);
    let best = null;
    const offer = (at, side, to, other) => {
      const off = Math.abs(to - at);
      if (off > tol[axis] || !Number.isFinite(to)) return;
      if (!best || off < best.off - 1e-6 || (off < best.off + 1e-6 && other && !best.other)) best = { off, by: to - at, side, to, other };
    };
    for (const [at, side] of sides) {
      for (const o of close) {
        offer(at, side, side ? o[p] + o[size] : o[p], o);
        offer(at, side, side ? o[p] : o[p] + o[size], null);
      }
      offer(at, side, side ? end : 0, null);
    }
    if (!best) continue;
    if (!edges) out[p] = Math.max(0, out[p] + best.by);
    else if (best.side) out[size] = out[size] + best.by;
    else {
      out[p] += best.by;
      out[size] -= best.by;
    }
    if (out[size] < 1) {
      out[p] = s[p];
      out[size] = s[size];
      continue;
    }
    // (With the board's own side there is nothing to show: it is there to be seen.)
    if (best.other && best.to > 0 && best.to < end) {
      const o = best.other;
      lines.push({ axis, at: best.to, end: best.side, from: fine(Math.min(o[cross], s[cross])), to: fine(Math.max(o[cross] + o[breadth], s[cross] + s[breadth])) });
    }
  }
  return { x: fine(out.x), y: fine(out.y), w: fine(out.w), h: fine(out.h), lines };
}

/**
 * The room `id` made the spot { x, y, w, h } (from any side, pullEdges), and in front of those alike. What
 * it now lies on stays where it was put, the smaller in front; only one it would hide (one of about its
 * size, almost wholly under it) goes down, row by row, until it shows.
 */
export function resizeSpot(layout, id, spot, cols) {
  const s = layout.get(id);
  if (!s) return layout;
  const me = { ...inside({ ...spot, z: undefined }, cols), z: topOf(layout) + 1 };
  const next = new Map(layout);
  next.set(id, me);
  for (const [k, v] of layout) {
    if (k === id || !clashes(me, v)) continue;
    const down = { ...v };
    while (clashes(me, down)) down.y++;
    next.set(k, down);
  }
  return next;
}

/** The room `id` made w × h from its top left corner (one cell to the columns left, MAX_ROWS at most). */
export function sizeSpot(layout, id, w, h, cols) {
  const s = layout.get(id);
  if (!s) return layout;
  return resizeSpot(layout, id, { x: s.x, y: s.y, w: clamp(w || 1, 1, cols - s.x), h: clamp(h || 1, 1, MAX_ROWS) }, cols);
}

/**
 * What a room of this size looks like: "icon" (about one cell: its logo as a marble, the name below), "tall"
 * (narrow, taller: its preview, the name above), "line" (about one row: an open diary, its page beside the words), else
 * "card". Between two sizes it is the smaller one's look till there is room for the next: a card with less than this for its
 * page showed only a strip of it.
 */
export function tileLook({ w, h }) {
  if (w < 1.55) return h < 1.55 ? "icon" : "tall";
  return h < 1.7 ? "line" : "card";
}

/** The sizes to choose at a tap on a board `cols` wide, from the smallest: each as wide as it goes there. */
export function sizeChoices(cols) {
  const wide = Math.min(CARD.w, cols);
  return [
    { id: "icon", w: 1, h: 1 },
    { id: "line", w: wide, h: 1 },
    { id: "tall", w: 1, h: 2 },
    { id: "card", w: wide, h: 2 },
    { id: "big", w: Math.min(CARD.w + 1, cols), h: 3 },
  ];
}

/** The spot made w × h where it stands, brought in from the board's right side when it no longer fits there. */
export function fitSpot(s, w, h, cols) {
  const { x, y, w: ww, h: hh } = inside({ x: Math.min(s.x, cols - Math.min(w, cols)), y: s.y, w, h }, cols);
  return { x, y, w: ww, h: hh };
}

/** How many rows a board needs for these rooms (`extra` spots too). */
export function boardRows(layout, ...extra) {
  return Math.max(1, ...[...layout.values(), ...extra].filter(Boolean).map((s) => s.y + s.h));
}

/** The spots as they are kept: id → [x, y, w, h] (and its place in the pile, z, once it has one). */
export function keptSpots(layout) {
  return Object.fromEntries([...layout].map(([id, s]) => [id, s.z ? [s.x, s.y, s.w, s.h, s.z] : [s.x, s.y, s.w, s.h]]));
}
