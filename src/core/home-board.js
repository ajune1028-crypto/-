// 홈 '보드' 보기 (the owner, 27 November: "방을 내가 원하는 그거로 해 놓고 내가 원하는 위치에 넣을 수 있게… 크기를
// 많이 줄이면 제목은 아래에 나오고 아이콘"): where each room stands on a half's board and how big it is, in
// cells of a grid `cols` wide. A room stays where it was put, gaps and all (no pulling everything up as
// a phone's home screen does), on others too (3 December): only one laid almost wholly on another goes a
// cell aside, and the last put lies on top. Pushing what a grown room covers down comes from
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

/**
 * The spots in reading order, each going down only while it and one placed before it hide one another
 * (the one higher in the pile hides most of the lower): rooms may overlap, never hide one another.
 */
function settle(list) {
  const order = list.slice().sort((a, b) => a.y - b.y || a.x - b.x);
  const placed = [];
  // Two put by hand (in a pile): only hiding counts. Two never put (a narrower screen pushed them
  // together): not almost wholly on one another either.
  const clash = (a, b) => (!a.z && !b.z ? covers(a, b) : (a.z || 0) >= (b.z || 0) ? hides(a, b) : hides(b, a));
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
 * "내가 원하는 곳, 즉 겹치게도"). Laid so it hides most of one (hides), it goes a cell aside, to whichever side
 * is free first, so both still show ("완벽히 겹치면 안 되니까 그건 알아서 조금 빠져서"). It lies on top of the pile.
 */
export function moveSpot(layout, id, x, y, cols) {
  const s = layout.get(id);
  if (!s) return layout;
  const others = [...layout].filter(([k]) => k !== id).map(([, v]) => v);
  let me = inside({ ...s, x, y, z: undefined }, cols);
  if (others.some((o) => hides(me, o))) {
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [2, 0], [0, 2]]) {
      const c = inside({ ...me, x: me.x + dx, y: me.y + dy }, cols);
      if ((c.x !== me.x || c.y !== me.y) && !others.some((o) => hides(c, o))) {
        me = c;
        break;
      }
    }
  }
  const next = new Map(layout);
  next.set(id, { ...me, z: topOf(layout) + 1 });
  return next;
}

/**
 * The room `id` made w × h from its top left corner (one cell to the columns left, four rows at most). What
 * it now lies on goes down below it; the others stay as they were put (overlapping each other or not).
 */
export function sizeSpot(layout, id, w, h, cols) {
  const s = layout.get(id);
  if (!s) return layout;
  const me = { ...s, w: clamp(Math.round(w) || 1, 1, cols - s.x), h: clamp(Math.round(h) || 1, 1, MAX_ROWS) };
  const next = new Map(layout);
  next.set(id, me);
  for (const [k, v] of layout) {
    if (k === id || !overlaps(me, v)) continue;
    const down = { ...v };
    while (overlaps(me, down)) down.y++;
    next.set(k, down);
  }
  return next;
}

/** What a room of this size looks like: "icon" (one column: its logo, the name below), "line" (one row), else "card". */
export function tileLook({ w, h }) {
  if (w <= 1) return "icon";
  if (h <= 1) return "line";
  return "card";
}

/** The spots as they are kept: id → [x, y, w, h] (and its place in the pile, z, once it has one). */
export function keptSpots(layout) {
  return Object.fromEntries([...layout].map(([id, s]) => [id, s.z ? [s.x, s.y, s.w, s.h, s.z] : [s.x, s.y, s.w, s.h]]));
}
