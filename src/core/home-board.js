// 홈 '보드' 보기 (the owner, 27 November: "방을 내가 원하는 그거로 해 놓고 내가 원하는 위치에 넣을 수 있게… 크기를
// 많이 줄이면 제목은 아래에 나오고 아이콘"): where each room stands on a half's board and how big it is, in
// cells of a grid `cols` wide. A room stays where it was put, gaps and all (no pulling everything up as
// a phone's home screen does), on others too (3 December). The smaller lies in front, even laid wholly on
// a big one ("작은 게 우선시해서 앞으로 보이게끔… 완전 다 가릴 때는"), so both show; only two of about one size
// laid almost wholly on one another would hide one, and then one goes a cell aside. Of two alike the last
// put lies in front. Eight handles (four sides, four corners) and pushing a hidden one down come from
// react-grid-layout (MIT), written anew for this app.

/** A card's size when a room has no spot yet. */
export const CARD = { w: 3, h: 2 };
/** The tallest a room may be, in rows. */
export const MAX_ROWS = 4;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Whether two spots share a cell. */
export function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** A spot brought inside a board `cols` wide (at least one cell, at most the columns and MAX_ROWS); its place in the pile kept. */
function inside({ x, y, w, h, z }, cols) {
  const ww = clamp(Math.round(w) || 1, 1, cols);
  const hh = clamp(Math.round(h) || 1, 1, MAX_ROWS);
  const spot = { x: clamp(Math.round(x) || 0, 0, cols - ww), y: Math.max(0, Math.round(y) || 0), w: ww, h: hh };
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
 * The room `id` moved to (x, y): it stands there, on others too, and they stay (the owner, 3 December:
 * "내가 원하는 곳, 즉 겹치게도"), a big one over a small one as well (the small one shows in front). Laid
 * so one would hide the other (clashes), it goes a cell aside, to whichever side is free first, so both
 * still show ("완벽히 겹치면 안 되니까 그건 알아서 조금 빠져서"). Of those alike, it lies in front.
 */
export function moveSpot(layout, id, x, y, cols) {
  const s = layout.get(id);
  if (!s) return layout;
  const others = [...layout].filter(([k]) => k !== id).map(([, v]) => v);
  const z = topOf(layout) + 1;
  let me = { ...inside({ ...s, x, y, z: undefined }, cols), z };
  if (others.some((o) => clashes(me, o))) {
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [2, 0], [0, 2]]) {
      const c = { ...inside({ ...me, x: me.x + dx, y: me.y + dy }, cols), z };
      if ((c.x !== me.x || c.y !== me.y) && !others.some((o) => clashes(c, o))) {
        me = c;
        break;
      }
    }
  }
  const next = new Map(layout);
  next.set(id, me);
  return next;
}

/**
 * A room's spot with some of its sides drawn (the owner, 3 December: "그 모든 방향에서 꾹 누르면 우선 그 크기
 * 바꿀 수 있게"): `edges` { l, r, t, b } are the sides that follow, by dx columns and dy rows; the sides
 * across stay. Never past the board's sides or top, never less than one cell, never taller than MAX_ROWS.
 */
export function pullEdges(s, { l = false, r = false, t = false, b = false } = {}, dx = 0, dy = 0, cols = Infinity) {
  const right = s.x + s.w;
  const bottom = s.y + s.h;
  let x0 = s.x;
  let x1 = right;
  let y0 = s.y;
  let y1 = bottom;
  if (l) x0 = clamp(s.x + Math.round(dx), 0, right - 1);
  if (r) x1 = clamp(right + Math.round(dx), x0 + 1, cols);
  if (t) y0 = clamp(s.y + Math.round(dy), Math.max(0, bottom - MAX_ROWS), bottom - 1);
  if (b) y1 = clamp(bottom + Math.round(dy), y0 + 1, y0 + MAX_ROWS);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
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

/** The room `id` made w × h from its top left corner (one cell to the columns left, four rows at most). */
export function sizeSpot(layout, id, w, h, cols) {
  const s = layout.get(id);
  if (!s) return layout;
  return resizeSpot(layout, id, { x: s.x, y: s.y, w: clamp(Math.round(w) || 1, 1, cols - s.x), h: clamp(Math.round(h) || 1, 1, MAX_ROWS) }, cols);
}

/**
 * What a room of this size looks like: "icon" (one cell: its logo, the name below), "tall" (one column,
 * taller: its preview, the name below), "line" (one row), else "card".
 */
export function tileLook({ w, h }) {
  if (w <= 1) return h <= 1 ? "icon" : "tall";
  if (h <= 1) return "line";
  return "card";
}

/** The spots as they are kept: id → [x, y, w, h] (and its place in the pile, z, once it has one). */
export function keptSpots(layout) {
  return Object.fromEntries([...layout].map(([id, s]) => [id, s.z ? [s.x, s.y, s.w, s.h, s.z] : [s.x, s.y, s.w, s.h]]));
}
