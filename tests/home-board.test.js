// 홈 '보드' 보기 (the owner, 27 November: "방을 내가 원하는 그거로 해 놓고 내가 원하는 위치에 넣을 수 있게… 크기를
// 많이 줄이면 제목은 아래에 나오고 아이콘"): each room's spot on a half's board, in cells.
import { test } from "node:test";
import assert from "node:assert/strict";
import { boardLayout, moveSpot, sizeSpot, overlaps, covers, tileLook } from "../src/core/home-board.js";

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
  // A big one laid on a small one's spot covers it wholly: the big one goes aside.
  const big = boardLayout(["s", "g"], { s: [0, 0, 1, 1], g: [0, 3, 2, 2] }, 3);
  const over = moveSpot(big, "g", 0, 0, 3);
  assert.ok(!(over.get("g").x === 0 && over.get("g").y === 0), "not on the small one");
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

test("resized, a room keeps its corner and pushes what it now covers down; never wider than the board", () => {
  const layout = boardLayout(["a", "b"], { a: [0, 0, 1, 1], b: [1, 0, 2, 2] }, 3);
  const grown = sizeSpot(layout, "a", 2, 2, 3);
  assert.deepEqual(spots(grown).a, [0, 0, 2, 2]);
  assert.ok(!overlaps(grown.get("a"), grown.get("b")));
  assert.deepEqual(spots(sizeSpot(layout, "b", 9, 9, 3)).b, [1, 0, 2, 4], "at most the columns left and four rows");
  assert.deepEqual(spots(sizeSpot(layout, "b", 0, 0, 3)).b, [1, 0, 1, 1], "at least one cell");
});

test("its look comes from its size: one column an icon with its name below, one row a line, else a card", () => {
  assert.equal(tileLook({ w: 1, h: 1 }), "icon");
  assert.equal(tileLook({ w: 1, h: 3 }), "icon");
  assert.equal(tileLook({ w: 3, h: 1 }), "line");
  assert.equal(tileLook({ w: 2, h: 2 }), "card");
});
