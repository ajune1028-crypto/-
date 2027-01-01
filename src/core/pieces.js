// 그리기 막대 조각 (the owner, 27 November): "그 바… 기능마다 있는거 따로 분리할 수 있게… 끝부분에꺼가 좀
// 튀어나오는데 그거 꾹 누르면… 각자거를 빼서 어디다가 눌 수도 있고 다시 조립할 수도… 분리된거는 아래에
// 조그마낫게 뭐가 튀어나오고… 90도마다… 가까이 두면 겹칠 수도". The drawing rail's parts (도구 · 색 · 크기 ·
// 빠른 굵기) are pieces in stacks: the first stack is the dock (the rail in its band at the left, upright;
// it may be left empty for pieces to come back to), the others float where they were put, each turned
// 0, 90, 180 or 270° clockwise. Like Clip Studio's palettes: pulled off, put anywhere, joined by
// bringing them near. Pure: the screen keeps it per kind of room on this device.

export const PIECES = ["tools", "color", "size", "widths"];
export const TURNS = [0, 90, 180, 270];

/**
 * A set of pieces: which they are, and the homes they may lie in (a home is there even when empty, and never turns).
 * The brush rail's one home is its dock at the left. The whiteboard's pieces are 모드 and 작은 도구 (the owner, 25
 * December: "우리가 브러쉬나 막 그런 거에 끝쪽에 뭐 나와있고… 누르면 뭐 변형할 수 있고 넣고… 같이 만들어줘"), and each has a home:
 * the nameplate's second line, and the bar at the foot.
 */
export const INK_SET = { pieces: PIECES, homes: ["dock"], homeOf: () => "dock" };
export const BOARD_SET = { pieces: ["modes", "tools"], homes: ["plate", "hand"], homeOf: (piece) => (piece === "modes" || piece.startsWith("modes:") ? "plate" : "hand"), bunches: ["tools", "modes"] };

/** The line under a room's title (그림 방, 애니메이션 방, 노래 방): each of its tools by itself, or all of them. */
export const LINE_SET = { pieces: ["line"], homes: ["plate"], homeOf: () => "plate", bunches: ["line"] };

/**
 * A bunch: a piece made of single things, each of which may stand by itself (the owner, 31 December, of the whiteboard's small
 * tools on one glass: "하나하나 못하는 문제가 있고"). In a layout such a one is "tools:<its name>", and "tools" is all the others,
 * wherever they are. Put back among them it gives its name up: it has its own place there.
 */
export const oneOf = (bunch, name) => bunch + ":" + name;
/** The bunch a single belongs to ("" for a whole piece). */
export const bunchOf = (piece) => (piece.indexOf(":") > 0 ? piece.slice(0, piece.indexOf(":")) : "");
const known = (set, p) => typeof p === "string" && (set.pieces.includes(p) || ((set.bunches || []).includes(bunchOf(p)) && p.length > bunchOf(p).length + 1));
const settle = (pieces) => pieces.filter((p) => !bunchOf(p) || !pieces.includes(bunchOf(p)));

const clamp01 = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.5);

export function defaultLayout() {
  return { stacks: [{ pieces: [...PIECES], dock: true, x: 0, y: 0.5, turn: 0 }] };
}

const homeStack = (name, pieces) => (name === "dock" ? { pieces, dock: true, x: 0, y: 0.5, turn: 0 } : { pieces, dock: false, home: name, x: 0, y: 0, turn: 0 });
const isHome = (s) => s.dock === true || !!s.home;
const liesIn = (s, name) => (name === "dock" ? s.dock === true : s.home === name);
const floatOf = (pieces, x, y, turn = 0) => ({ pieces, dock: false, x: clamp01(x), y: clamp01(y), turn: TURNS.includes(turn) ? turn : 0 });

/**
 * A kept layout made whole: each known piece exactly once (what was missing goes back to its home),
 * the homes first, floats inside the screen (0..1 of it) turned by quarters, no empty float.
 */
export function wholeLayout(raw, set = INK_SET) {
  const list = Array.isArray(raw?.stacks) ? raw.stacks.filter((s) => s && typeof s === "object" && Array.isArray(s.pieces)) : [];
  const seen = new Set();
  const take = (pieces) => pieces.filter((p) => known(set, p) && !seen.has(p) && seen.add(p));
  const kept = set.homes.map((name) => list.find((s) => liesIn(s, name)));
  const homes = set.homes.map((name, i) => homeStack(name, kept[i] ? take(kept[i].pieces) : []));
  const floats = [];
  for (const s of list) {
    if (kept.includes(s)) continue;
    const pieces = take(s.pieces);
    if (pieces.length) floats.push(floatOf(pieces, s.x, s.y, s.turn));
  }
  for (const p of set.pieces) if (!seen.has(p)) homes[set.homes.indexOf(set.homeOf(p))].pieces.push(p);
  return tidy({ stacks: [...homes, ...floats] });
}

const copy = (layout) => ({ stacks: layout.stacks.map((s) => ({ ...s, pieces: [...s.pieces] })) });

// After a change: a single among its own bunch is one of it again, and no float is left empty (a home stays, even empty).
const tidy = (layout) => ({ stacks: layout.stacks.map((s) => ({ ...s, pieces: settle(s.pieces) })).filter((s) => isHome(s) || s.pieces.length) });

/** Pieces into a stack: in front of the piece `to.before` (null, or one that is not there: at the end), or at the end `to.end`. */
function joinIn(stack, pieces, to) {
  const at = "before" in to ? stack.pieces.indexOf(to.before) : to.end === "start" ? 0 : -1;
  stack.pieces.splice(at < 0 ? stack.pieces.length : at, 0, ...pieces);
}

/**
 * A piece taken out of its stack and put down: `to` { x, y, turn } stands it on its own there (upright unless turned), or
 * { stack, before } puts it into that stack (by its index in `layout`) in front of that piece (null: last), or
 * { stack, end: "start" | "end" } at that end of it.
 */
export function putPiece(layout, piece, to) {
  if (to?.before === piece) return layout;
  const l = copy(layout);
  const target = Number.isInteger(to?.stack) ? l.stacks[to.stack] : null;
  for (const s of l.stacks) s.pieces = s.pieces.filter((p) => p !== piece);
  if (target) joinIn(target, [piece], to);
  else l.stacks.push(floatOf([piece], to?.x, to?.y, to?.turn));
  return tidy(l);
}

/**
 * A whole stack moved: `to` { x, y, turn } puts it there (a home's pieces leave it as one float, the home
 * stays empty), or { stack, before } or { stack, end } puts all its pieces into another stack, as putPiece does.
 */
export function putStack(layout, i, to) {
  const l = copy(layout);
  const from = l.stacks[i];
  if (!from) return layout;
  const target = Number.isInteger(to?.stack) && to.stack !== i ? l.stacks[to.stack] : null;
  if (target) {
    const moving = from.pieces;
    from.pieces = [];
    joinIn(target, moving, to);
  } else if (isHome(from)) {
    if (from.pieces.length) l.stacks.push(floatOf(from.pieces, to?.x, to?.y, to?.turn));
    from.pieces = [];
  } else {
    from.x = clamp01(to?.x);
    from.y = clamp01(to?.y);
    if (TURNS.includes(to?.turn)) from.turn = to.turn;
  }
  return tidy(l);
}

/**
 * A glass standing by itself put back in one go: a single among its fellows, wherever they are, every other piece to its
 * home, at its usual place among those that are there.
 */
export function sendHome(layout, i, set = INK_SET) {
  const l = copy(layout);
  const from = l.stacks[i];
  if (!from || isHome(from)) return layout;
  const going = from.pieces;
  from.pieces = [];
  const rank = (p) => set.pieces.indexOf(p);
  for (const p of going) {
    if (bunchOf(p)) continue;
    const home = l.stacks[set.homes.indexOf(set.homeOf(p))].pieces;
    const next = home.findIndex((q) => rank(q) > rank(p));
    home.splice(next < 0 ? home.length : next, 0, p);
  }
  return tidy(l);
}

/** A floating stack turned a quarter clockwise (a home never turns). */
export function turnStack(layout, i) {
  const l = copy(layout);
  const s = l.stacks[i];
  if (s && !isHome(s)) s.turn = (s.turn + 90) % 360;
  return l;
}

/**
 * How a glass carried by a finger stands where its middle is (cx, cy on a screen w × h): upright at the sides, lying
 * down elsewhere, as one would lay it there. now: how it stands already - it turns only well past the line.
 */
export function turnThere(cx, cy, w, h, now = null) {
  const line = Math.min(110, w * 0.26);
  const from = Math.min(cx, w - cx);
  const slack = 16;
  if (now === 0) return from < line + slack ? 0 : 270;
  if (now !== null) return from < line - slack ? 0 : 270;
  return from < line ? 0 : 270;
}

/**
 * The whiteboard's bars as they were put before they were pieces (a side and how far along it): the same places, as a
 * layout; null when neither had been moved. old: { boardModesAt, boardModesAlong, boardRailAt, boardRailAlong }.
 */
export function fromOldBars(old) {
  const sides = ["top", "bottom", "left", "right"];
  const modes = sides.includes(old?.boardModesAt) ? old.boardModesAt : null;
  const tools = sides.includes(old?.boardRailAt) ? old.boardRailAt : null;
  if (!modes && !tools) return null;
  const homes = [{ home: "plate", pieces: [] }, { home: "hand", pieces: [] }];
  const floats = [];
  const put = (piece, at, along, usual) => {
    if (at === "bottom") return void homes[1].pieces.push(piece);
    if (piece === "modes" && (!at || at === "top")) return void homes[0].pieces.push(piece);
    if (!at) return void homes[1].pieces.push(piece);
    const far = Number.isFinite(along) ? clamp01(along) : usual;
    // (Along its edge was the middle of the bar; a float is kept by its corner: a little before it.)
    if (at === "top") floats.push(floatOf([piece], far - 0.3, 0.12, 270));
    else floats.push(floatOf([piece], at === "left" ? 0 : 1, 0.1 + far * 0.62, 0));
  };
  put("modes", modes, old.boardModesAlong, 0.05);
  put("tools", tools, old.boardRailAlong, 0.05);
  return { stacks: [...homes, ...floats] };
}

/**
 * Where a floating stack of `size` ({ w, h }) stands on the screen: at `want` (its top-left, in
 * pixels) kept inside `bounds`, unless that covers one of `keep` (the room's own tools, as rects
 * { left, top, right, bottom }); then at the nearest spot beside them that covers none: moved off a
 * tool to its left, right, top or bottom, and from there off the next (the owner, 4 December: the
 * pieces "세부 기능들이랑 겹치거나… 불편한게 있었어"). No such spot inside `bounds`: where it was wanted.
 */
export function clearSpot(want, size, keep, bounds, gap = 6) {
  const clamp = (p) => ({
    x: Math.max(bounds.left, Math.min(bounds.right - size.w, p.x)),
    y: Math.max(bounds.top, Math.min(bounds.bottom - size.h, p.y)),
  });
  const inside = (p) => p.x >= bounds.left - 0.5 && p.y >= bounds.top - 0.5 && p.x + size.w <= bounds.right + 0.5 && p.y + size.h <= bounds.bottom + 0.5;
  const hits = (p) => keep.filter((k) => p.x < k.right + gap && p.x + size.w > k.left - gap && p.y < k.bottom + gap && p.y + size.h > k.top - gap);
  const start = clamp(want);
  if (!hits(start).length) return start;
  let best = null;
  let frontier = [start];
  const seen = new Set();
  for (let depth = 0; depth < 4 && frontier.length; depth++) {
    const next = [];
    for (const p of frontier) {
      for (const k of hits(p)) {
        for (const c of [{ x: k.left - gap - size.w, y: p.y }, { x: k.right + gap, y: p.y }, { x: p.x, y: k.top - gap - size.h }, { x: p.x, y: k.bottom + gap }]) {
          const key = Math.round(c.x) + "," + Math.round(c.y);
          if (seen.has(key) || !inside(c)) continue;
          seen.add(key);
          const d = Math.hypot(c.x - start.x, c.y - start.y);
          if (!hits(c).length) {
            if (!best || d < best.d) best = { x: c.x, y: c.y, d };
          } else if (!best || d < best.d) next.push(c);
        }
      }
    }
    frontier = next.slice(0, 48);
  }
  return best ? { x: Math.round(best.x), y: Math.round(best.y) } : start;
}
