// 홈 '보드' 보기 (the owner, 27 November: "방을 내가 원하는 그거로 해 놓고 내가 원하는 위치에 넣을 수 있게… 크기를
// 많이 줄이면 제목은 아래에 나오고 아이콘"): each room's spot on a half's board, in cells.
import { test } from "node:test";
import assert from "node:assert/strict";
import { boardLayout, moveSpot, sizeSpot, resizeSpot, pullEdges, paintOrder, clashes, overlaps, covers, tileLook } from "../src/core/home-board.js";

const spots = (layout) => Object.fromEntries([...layout].map(([id, s]) => [id, [s.x, s.y, s.w, s.h]]));

test("rooms without a spot go into the first free places in turn, a card's size each", () => {
  const layout = boardLayout(["a", "b", "c"], {}, 3);
  assert.deepEqual(spots(layout), { a: [0, 0, 3, 2], b: [0, 2, 3, 2], c: [0, 4, 3, 2] });
  const wide = boardLayout(["a", "b", "c"], {}, 6);
  assert.deepEqual(spots(wide), { a: [0, 0, 3, 2], b: [3, 0, 3, 2], c: [0, 2, 3, 2] });
});

test("kept spots stay where they were put, gaps and all; new ones fill free places around them", () => {
  const layout = boardLayout(["a", "b", "c"], { a: [1, 3, 1, 1], b: [0, 0, 2, 2] }, 3);
  assert.deepEqual(spots(layout).a, [1, 3, 1, 1]);
  assert.deepEqual(spots(layout).b, [0, 0, 2, 2]);
  const c = spots(layout).c;
  for (const other of ["a", "b"]) assert.ok(!overlaps({ x: c[0], y: c[1], w: c[2], h: c[3] }, layout.get(other)), "no overlap with " + other);
});

test("on a narrower board a spot is brought inside it, and whatever it then lies almost wholly on moves down", () => {
  const layout = boardLayout(["a", "b"], { a: [4, 0, 2, 2], b: [0, 0, 3, 2] }, 3);
  const a = layout.get("a");
  const b = layout.get("b");
  assert.ok(a.x + a.w <= 3 && b.x + b.w <= 3, "inside three columns");
  assert.ok(!covers(a, b), "and not hiding each other");
});

// The owner (3 December): "보드에서 꾹 눌러서 변경하는 거… 내가 원하는 곳, 즉 겹치게도 해 줄 수 있게… 완벽히
// 겹치면 안 되니까 그건 알아서 조금 빠져서": a room stands where it is put, on others too; only laid almost
// wholly on one (three quarters of the smaller and more) it goes a cell aside so both show; the last put lies on top.
test("moved onto others, a room stands there over them (they stay); almost wholly on one it goes a cell aside; the last moved lies on top", () => {
  const three = boardLayout(["a", "b", "c"], { a: [0, 0, 2, 2], b: [2, 0, 1, 1], c: [0, 3, 1, 1] }, 3);
  // Half over a: it stays where it was put, and a stays too.
  const half = moveSpot(three, "c", 1, 1, 3);
  assert.deepEqual(spots(half).c, [1, 1, 1, 1]);
  assert.deepEqual(spots(half).a, [0, 0, 2, 2], "a is not pushed away");
  assert.ok(half.get("c").z > (half.get("a").z || 0), "the last moved lies on top");
  // Right on b (the same cell): a cell aside, so both show.
  const onB = moveSpot(three, "c", 2, 0, 3);
  assert.notDeepEqual(spots(onB).c.slice(0, 2), [2, 0], "not wholly on b");
  assert.ok(Math.abs(spots(onB).c[0] - 2) + Math.abs(spots(onB).c[1]) === 1, "one cell aside: " + spots(onB).c);
  assert.deepEqual(spots(onB).b, [2, 0, 1, 1], "b stays");
  // A big one laid on a small one's spot (the owner, 3 December: "작은 게 이미 있는 곳에는 큰 게 안 들어가고…
  // 작은 게 우선시해서 앞으로 보이게끔 해 줘, 완전 다 가릴 때는"): it stands there, and the small one, in front, still shows.
  const big = boardLayout(["s", "g"], { s: [0, 0, 1, 1], g: [0, 3, 2, 2] }, 3);
  const over = moveSpot(big, "g", 0, 0, 3);
  assert.deepEqual(spots(over).g, [0, 0, 2, 2], "the big one where it was put");
  assert.deepEqual(spots(over).s, [0, 0, 1, 1], "the small one stays");
  assert.deepEqual([...paintOrder(over).keys()], ["g", "s"], "the small one in front, though the big one came last");
  // Kept with its place in the pile.
  const kept = boardLayout(["a", "c"], { a: [0, 0, 2, 2, 1], c: [1, 1, 1, 1, 2] }, 3);
  assert.deepEqual(spots(kept).c, [1, 1, 1, 1], "overlapping spots are kept as they were put");
  assert.equal(kept.get("c").z, 2);
});

test("a move is kept inside the board", () => {
  const layout = boardLayout(["a"], {}, 3);
  assert.deepEqual(spots(moveSpot(layout, "a", 5, -2, 3)).a, [0, 0, 3, 2]);
  const small = boardLayout(["a"], { a: [0, 0, 1, 1] }, 3);
  assert.deepEqual(spots(moveSpot(small, "a", 9, 4, 3)).a, [2, 4, 1, 1]);
});

test("resized over others, a room leaves them where they are (the smaller in front); only one it would hide goes down a little; never wider than the board", () => {
  const layout = boardLayout(["a", "b"], { a: [0, 0, 1, 1], b: [1, 0, 2, 2] }, 3);
  // a grown half over b: both stay, both show.
  const grown = sizeSpot(layout, "a", 2, 2, 3);
  assert.deepEqual(spots(grown).a, [0, 0, 2, 2]);
  assert.deepEqual(spots(grown).b, [1, 0, 2, 2], "b stays where it was");
  // b grown wholly over a small one: a stays, and in front.
  const small = boardLayout(["s", "b"], { s: [1, 1, 1, 1], b: [0, 0, 1, 1] }, 3);
  const wide = sizeSpot(small, "b", 3, 3, 3);
  assert.deepEqual(spots(wide).s, [1, 1, 1, 1], "the small one is not pushed away");
  assert.equal([...paintOrder(wide).keys()].at(-1), "s", "and it lies in front");
  // Grown bigger over a smaller one: that one stays, in front.
  const two = boardLayout(["a", "b"], { a: [0, 0, 2, 2], b: [0, 2, 2, 2] }, 3);
  const taller = sizeSpot(two, "a", 2, 4, 3);
  assert.deepEqual(spots(taller).b, [0, 2, 2, 2], "b stays");
  assert.equal([...paintOrder(taller).keys()].at(-1), "b", "in front of the bigger a");
  // Grown to lie right on one as big as itself (it would hide it, being put last): that one goes down, a
  // little ("알아서 조금 빠져서"), until it shows.
  const alike = boardLayout(["a", "b"], { a: [0, 0, 1, 2, 1], b: [0, 0, 2, 2] }, 3);
  assert.deepEqual(spots(alike).a, [0, 0, 1, 2], "a narrow one on it is kept as it was put");
  const onto = sizeSpot(alike, "a", 2, 2, 3);
  assert.deepEqual(spots(onto).a, [0, 0, 2, 2]);
  assert.ok(!clashes(onto.get("a"), onto.get("b")), "b not hidden: " + JSON.stringify(spots(onto)));
  assert.equal(onto.get("b").y, 1, "b a row down");
  assert.deepEqual(spots(sizeSpot(layout, "b", 9, 9, 3)).b, [1, 0, 2, 4], "at most the columns left and four rows");
  assert.deepEqual(spots(sizeSpot(layout, "b", 0, 0, 3)).b, [1, 0, 1, 1], "at least one cell");
});

// The owner (3 December): "그 모든 방향에서 꾹 누르면 우선 그 크기 바꿀 수 있게 해 줘": any side or corner is drawn,
// the side across stays (react-grid-layout's eight handles, n s e w and the corners).
test("drawn by any side or corner, a room grows or shrinks that way and its other sides stay; inside the board, one cell at least, four rows at most", () => {
  const s = { x: 2, y: 2, w: 2, h: 2 };
  assert.deepEqual(pullEdges(s, { l: true }, -2, 0, 6), { x: 0, y: 2, w: 4, h: 2 }, "left, outwards");
  assert.deepEqual(pullEdges(s, { l: true }, 5, 0, 6), { x: 3, y: 2, w: 1, h: 2 }, "left, past the right side: one cell");
  assert.deepEqual(pullEdges(s, { t: true }, 0, -1, 6), { x: 2, y: 1, w: 2, h: 3 }, "top, up");
  assert.deepEqual(pullEdges(s, { t: true }, 0, -9, 6), { x: 2, y: 0, w: 2, h: 4 }, "top: the board's top, four rows at most");
  assert.deepEqual(pullEdges(s, { r: true }, 9, 0, 6), { x: 2, y: 2, w: 4, h: 2 }, "right: the board's side");
  assert.deepEqual(pullEdges(s, { b: true }, 0, 1, 6), { x: 2, y: 2, w: 2, h: 3 }, "bottom, down");
  assert.deepEqual(pullEdges(s, { b: true, l: true }, -1, 1, 6), { x: 1, y: 2, w: 3, h: 3 }, "a corner: both its sides");
  assert.deepEqual(pullEdges(s, { t: true, r: true }, -1, 1, 6), { x: 2, y: 3, w: 1, h: 1 }, "a corner, inwards");
  // Kept where it now stands, with every side, and on top of those alike.
  const layout = boardLayout(["a"], { a: [2, 2, 2, 2] }, 6);
  const moved = resizeSpot(layout, "a", pullEdges(layout.get("a"), { t: true, l: true }, -1, -1, 6), 6);
  assert.deepEqual(spots(moved).a, [1, 1, 3, 3]);
});

test("drawn from back to front: the bigger behind, the smaller in front; of two alike, the one put last in front", () => {
  const layout = boardLayout(["big", "small", "mid", "mid2"], { big: [0, 0, 3, 3, 5], small: [0, 0, 1, 1, 1], mid: [1, 1, 2, 2, 2], mid2: [0, 3, 2, 2, 4] }, 3);
  assert.deepEqual([...paintOrder(layout).keys()], ["big", "mid", "mid2", "small"]);
  assert.ok(!clashes(layout.get("big"), layout.get("small")), "a small one wholly on a big one hides nothing");
  assert.ok(clashes({ x: 0, y: 0, w: 2, h: 2 }, { x: 0, y: 0, w: 2, h: 2, z: 1 }), "two alike in one place: one would hide the other");
  // Kept as they were put, though the big one lies over the small one and was put last.
  const kept = boardLayout(["s", "g"], { s: [0, 0, 1, 1, 1], g: [0, 0, 2, 2, 2] }, 3);
  assert.deepEqual(spots(kept), { s: [0, 0, 1, 1], g: [0, 0, 2, 2] });
});

// The owner (3 December): "작은 거를 아래로 크게 하였을 때… 그렇게 인식만 되고 그런 모양으로 안 바뀜": one column
// grown down is a tall card (its preview, the name below), not an icon in an empty frame.
test("its look comes from its size: one cell an icon with its name below, one column taller a tall card, one row a line, else a card", () => {
  assert.equal(tileLook({ w: 1, h: 1 }), "icon");
  assert.equal(tileLook({ w: 1, h: 2 }), "tall");
  assert.equal(tileLook({ w: 1, h: 4 }), "tall");
  assert.equal(tileLook({ w: 3, h: 1 }), "line");
  assert.equal(tileLook({ w: 2, h: 2 }), "card");
});
