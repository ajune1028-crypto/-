import test from "node:test";
import assert from "node:assert/strict";
import { PIECES, defaultLayout, wholeLayout, putPiece, putStack, turnStack, sendHome, clearSpot, BOARD_SET, INK_SET, turnThere, fromOldBars } from "../src/core/pieces.js";

// The owner (27 November): "그 바… 기능마다 있는거 따로 분리할 수 있게… 끝부분에꺼가 좀 튀어나오는데 그거 꾹
// 누르면… 각자거를 빼서 어디다가 눌 수도 있고. 다시 조립할 수도… 분리된거는 아래에 조그마낫게 뭐가 튀어나오고…
// 90도마다… 가까이 두면 겹칠 수도".

const everyPieceOnce = (layout) => {
  const all = layout.stacks.flatMap((s) => s.pieces);
  assert.deepEqual([...all].sort(), [...PIECES].sort(), "every piece once: " + JSON.stringify(layout));
};

test("at first the rail is one stack at the left with every piece: 도구, 색, 크기, 빠른 굵기", () => {
  const l = defaultLayout();
  assert.equal(l.stacks.length, 1);
  assert.equal(l.stacks[0].dock, true);
  assert.deepEqual(l.stacks[0].pieces, ["tools", "color", "size", "widths"]);
});

test("a kept layout is made whole: each piece once, the dock first, floats inside the screen and turned by quarters", () => {
  assert.deepEqual(wholeLayout(null), defaultLayout());
  assert.deepEqual(wholeLayout({ stacks: "x" }), defaultLayout());
  const l = wholeLayout({ stacks: [
    { pieces: ["color", "color", "zzz"], dock: false, x: 2, y: -1, turn: 45 },
    { pieces: ["tools"], dock: true },
    { pieces: [], dock: false, x: 0.5, y: 0.5 },
  ] });
  everyPieceOnce(l);
  assert.equal(l.stacks[0].dock, true, "the dock comes first");
  assert.deepEqual(l.stacks[0].pieces.slice(0, 1), ["tools"]);
  const float = l.stacks.find((s) => !s.dock);
  assert.deepEqual(float.pieces, ["color"]);
  assert.equal(float.x, 1);
  assert.equal(float.y, 0);
  assert.equal(float.turn, 0, "only quarter turns");
  assert.equal(l.stacks.filter((s) => !s.dock).length, 1, "an empty float is gone");
  // What was missing goes back into the dock.
  assert.ok(l.stacks[0].pieces.includes("size") && l.stacks[0].pieces.includes("widths"));
});

test("a piece pulled out stands on its own where it was let go; brought near a stack's end it joins it there", () => {
  let l = defaultLayout();
  l = putPiece(l, "color", { x: 0.8, y: 0.2 });
  everyPieceOnce(l);
  assert.deepEqual(l.stacks[0].pieces, ["tools", "size", "widths"]);
  assert.deepEqual(l.stacks[1], { pieces: ["color"], dock: false, x: 0.8, y: 0.2, turn: 0 });
  // 빠른 굵기 put onto the colour's stack, after it; 크기 before it.
  l = putPiece(l, "widths", { stack: 1, end: "end" });
  l = putPiece(l, "size", { stack: 1, end: "start" });
  everyPieceOnce(l);
  assert.deepEqual(l.stacks[1].pieces, ["size", "color", "widths"]);
  assert.deepEqual(l.stacks[0].pieces, ["tools"]);
  // The last piece of a float taken back to the dock: the float goes.
  l = putPiece(l, "color", { x: 0.1, y: 0.9 });
  const lone = l.stacks.findIndex((s) => !s.dock && s.pieces.length === 1 && s.pieces[0] === "color");
  l = putPiece(l, "color", { stack: 0, end: "end" });
  everyPieceOnce(l);
  assert.ok(lone > 0 && !l.stacks.some((s) => !s.dock && s.pieces.includes("color")));
  assert.deepEqual(l.stacks[0].pieces, ["tools", "color"]);
});

test("a whole stack moves, joins another, or leaves the dock; a float turns a quarter at a time, the dock stays upright", () => {
  let l = putPiece(defaultLayout(), "color", { x: 0.7, y: 0.3 });
  l = putPiece(l, "widths", { x: 0.7, y: 0.7 });
  const widthsAt = l.stacks.findIndex((s) => s.pieces[0] === "widths");
  l = putStack(l, widthsAt, { x: 0.4, y: 0.6 });
  assert.equal(l.stacks.find((s) => s.pieces[0] === "widths").x, 0.4);
  // The widths' stack brought to the colour's start: one stack.
  const colourAt = l.stacks.findIndex((s) => s.pieces.includes("color"));
  l = putStack(l, l.stacks.findIndex((s) => s.pieces[0] === "widths"), { stack: colourAt, end: "start" });
  everyPieceOnce(l);
  assert.deepEqual(l.stacks.find((s) => s.pieces.includes("color")).pieces, ["widths", "color"]);
  // Turning.
  const f = l.stacks.findIndex((s) => !s.dock);
  for (const want of [90, 180, 270, 0]) {
    l = turnStack(l, f);
    assert.equal(l.stacks[f].turn, want);
  }
  assert.equal(turnStack(l, 0).stacks[0].turn, 0, "the dock does not turn");
  // The dock moved out: its pieces float there, the dock stays (empty) for pieces to come back to.
  l = putStack(l, 0, { x: 0.3, y: 0.3 });
  everyPieceOnce(l);
  assert.equal(l.stacks[0].dock, true);
  assert.deepEqual(l.stacks[0].pieces, []);
  assert.ok(l.stacks.some((s) => !s.dock && s.x === 0.3 && s.pieces.includes("tools")));
});

test("clearSpot: a float wanted over a room's own tools stands at the nearest spot beside them, inside the screen", () => {
  const bounds = { left: 8, top: 120, right: 382, bottom: 760 };
  const tools = [{ left: 331, top: 130, right: 374, bottom: 172 }, { left: 331, top: 178, right: 374, bottom: 220 }, { left: 331, top: 226, right: 374, bottom: 268 }];
  const size = { w: 36, h: 175 };
  // Nothing in the way: where it was wanted.
  assert.deepEqual(clearSpot({ x: 150, y: 300 }, size, tools, bounds), { x: 150, y: 300 });
  // Over the tools: moved off them, to the nearer side (left of them, as the right is the screen's edge).
  const at = clearSpot({ x: 340, y: 150 }, size, tools, bounds);
  const covers = (p) => tools.some((k) => p.x < k.right && p.x + size.w > k.left && p.y < k.bottom && p.y + size.h > k.top);
  assert.ok(!covers(at), "covers no tool: " + JSON.stringify(at));
  assert.ok(at.x >= bounds.left && at.x + size.w <= bounds.right && at.y >= bounds.top && at.y + size.h <= bounds.bottom, "inside the screen");
  assert.ok(Math.hypot(at.x - 340, at.y - 150) < 60, "near where it was wanted: " + JSON.stringify(at));
  // Wanted past the screen's edge: kept inside first.
  const edge = clearSpot({ x: 500, y: 600 }, size, [], bounds);
  assert.deepEqual(edge, { x: bounds.right - size.w, y: bounds.bottom - size.h });
  // No free spot at all: where it was wanted (inside the screen).
  const full = [{ left: 0, top: 0, right: 400, bottom: 800 }];
  assert.deepEqual(clearSpot({ x: 100, y: 200 }, size, full, bounds), { x: 100, y: 200 });
});

// ---- the whiteboard's own pieces: 모드 and 작은 도구 (the owner, 25 December, with a red ring round the modes at the side:
// "우리가 브러쉬나 막 그런 거에 끝쪽에 뭐 나와있고… 누르면 뭐 변형할 수 있고 넣고 막 그런 거와 같이 만들어줘") ----

const board = (layout) => layout.stacks.map((s) => (s.home || "float") + ":" + s.pieces.join("+")).join(" | ");

test("the whiteboard's pieces have two homes: 모드 in the nameplate, 작은 도구 in the bar at the foot", () => {
  const l = wholeLayout(null, BOARD_SET);
  assert.equal(board(l), "plate:modes | hand:tools");
  // Whatever was kept wrongly, each piece is somewhere once; what is missing goes to its own home.
  assert.equal(board(wholeLayout({ stacks: [{ home: "hand", pieces: ["zzz"] }, { pieces: ["modes", "modes"], x: 9, y: 0.3, turn: 100 }] }, BOARD_SET)), "plate: | hand:tools | float:modes");
  // (The brush rail's own layouts stay as they are.)
  assert.deepEqual(wholeLayout(null), defaultLayout());
});

test("taken off, put together, put back: 모드 stands at the side, 작은 도구 joins it as one glass, and either goes home", () => {
  let l = wholeLayout(null, BOARD_SET);
  l = putPiece(l, "modes", { x: 1, y: 0.2, turn: 0 });
  assert.equal(board(l), "plate: | hand:tools | float:modes");
  assert.deepEqual([l.stacks[2].x, l.stacks[2].y, l.stacks[2].turn], [1, 0.2, 0]);
  l = putPiece(l, "tools", { stack: 2, end: "end" });
  assert.equal(board(l), "plate: | hand: | float:modes+tools");
  // The one glass taken to the foot: both lie there, the modes as its upper line.
  const foot = putStack(l, 2, { stack: 1, end: "start" });
  assert.equal(board(foot), "plate: | hand:modes+tools");
  // Or only the tools go home again.
  assert.equal(board(putPiece(l, "tools", { stack: 1, end: "end" })), "plate: | hand:tools | float:modes");
  // A home taken by its own tab leaves as a float, lying down.
  const off = putStack(wholeLayout(null, BOARD_SET), 0, { x: 0.3, y: 0.5, turn: 270 });
  assert.equal(board(off), "plate: | hand:tools | float:modes");
  assert.equal(off.stacks[2].turn, 270);
  // A float turns by quarters; a home does not.
  assert.equal(turnStack(off, 2).stacks[2].turn, 0);
  assert.equal(turnStack(off, 1).stacks[1].turn, 0);
  // Kept and read again, it is the same.
  assert.equal(board(wholeLayout(JSON.parse(JSON.stringify(off)), BOARD_SET)), board(off));
});

test("a glass stands up at the sides of the screen and lies down in its middle, top and foot", () => {
  assert.equal(turnThere(30, 400, 384, 735), 0);
  assert.equal(turnThere(360, 300, 384, 735), 0);
  assert.equal(turnThere(192, 300, 384, 735), 270);
  assert.equal(turnThere(192, 700, 384, 735), 270);
  // It changes its mind only well past the line, so it does not flutter there: what it is now counts.
  assert.equal(turnThere(96, 400, 384, 735, 0), 0);
  assert.equal(turnThere(96, 400, 384, 735, 270), 270);
});

test("where someone had put the bars before, the pieces stand", () => {
  assert.equal(fromOldBars({}), null, "never moved: nothing to bring over");
  const at = (old) => board(wholeLayout(fromOldBars(old), BOARD_SET));
  assert.equal(at({ boardRailAt: "bottom" }), "plate:modes | hand:tools");
  assert.equal(at({ boardModesAt: "bottom" }), "plate: | hand:modes+tools");
  const left = wholeLayout(fromOldBars({ boardModesAt: "left", boardModesAlong: 0.7, boardRailAt: "right" }), BOARD_SET);
  assert.equal(board(left), "plate: | hand: | float:modes | float:tools");
  const [modes, tools] = left.stacks.slice(2);
  assert.deepEqual([modes.x, modes.turn, tools.x, tools.turn], [0, 0, 1, 0]);
  assert.ok(modes.y > 0.4 && modes.y < 0.8, "about where it was along its edge: " + modes.y);
});

// The owner (31 December, of the whiteboard's 순서 · 늘이기 · 줄이기 · 빠르기 on one glass): "하나하나 못하는 문제가 있고… 뭘 어디에
// 넣는거지? 어떻게 빼고". The small tools are one piece made of single things, and each may stand by itself.
test("a small tool taken out by itself: the others stay where they are, and it stands where it was put", () => {
  let l = wholeLayout(null, BOARD_SET);
  l = putPiece(l, "tools:stretch-in", { x: 0, y: 0.4, turn: 0 });
  assert.equal(board(l), "plate:modes | hand:tools | float:tools:stretch-in", "only that one left the bar at the foot");
  // Kept and read again, it is the same; a single is there once only, whatever was kept.
  assert.equal(board(wholeLayout(JSON.parse(JSON.stringify(l)), BOARD_SET)), board(l));
  assert.equal(board(wholeLayout({ stacks: [{ pieces: ["tools:a", "tools:a"], x: 0, y: 0 }, { pieces: ["tools:a", "zzz:a", "tools:"], x: 1, y: 0 }] }, BOARD_SET)), "plate:modes | hand:tools | float:tools:a");
  // A second one brought to it: one glass of two, in the order they were put.
  l = putPiece(l, "tools:board-speed", { stack: 2, end: "start" });
  assert.equal(board(l), "plate:modes | hand:tools | float:tools:board-speed+tools:stretch-in");
  // The whole of the others taken to the right side goes without them.
  const right = putStack(l, 1, { x: 1, y: 0.3, turn: 0 });
  assert.equal(board(right), "plate:modes | hand: | float:tools:board-speed+tools:stretch-in | float:tools");
  // (The brush rail knows no singles: nothing of the kind is read into it.)
  assert.deepEqual(wholeLayout({ stacks: [{ dock: true, pieces: PIECES }, { pieces: ["tools:pen"], x: 0, y: 0 }] }, INK_SET), defaultLayout());
});

test("a small tool put back among the others has its own place there again: it is no longer named by itself", () => {
  let l = putPiece(wholeLayout(null, BOARD_SET), "tools:stretch-in", { x: 0, y: 0.4 });
  assert.equal(board(putPiece(l, "tools:stretch-in", { stack: 1, end: "end" })), "plate:modes | hand:tools");
  // The same when a glass of singles is let go over them, or the others come to it.
  l = putPiece(l, "tools:board-speed", { stack: 2, end: "end" });
  assert.equal(board(putStack(l, 2, { stack: 1, end: "end" })), "plate:modes | hand:tools");
  assert.equal(board(putStack(l, 1, { stack: 2, end: "start" })), "plate:modes | hand: | float:tools");
  // The others stand at the right; one let go over the bar at the foot stays at the foot, by itself.
  const right = putStack(putPiece(wholeLayout(null, BOARD_SET), "tools:stretch-in", { x: 0, y: 0.4 }), 1, { x: 1, y: 0.3 });
  assert.equal(board(putPiece(right, "tools:stretch-in", { stack: 1, end: "end" })), "plate:modes | hand:tools:stretch-in | float:tools");
});

test("제자리로: a glass by itself goes back in one go - a single among its fellows wherever they stand, the others to their homes, in their usual order", () => {
  let l = putPiece(wholeLayout(null, BOARD_SET), "tools:stretch-in", { x: 0, y: 0.4 });
  assert.equal(board(sendHome(l, 2, BOARD_SET)), "plate:modes | hand:tools");
  // The others stand at the right: it goes to them there.
  l = putStack(l, 1, { x: 1, y: 0.3 });
  const alone = l.stacks.findIndex((s) => s.pieces.includes("tools:stretch-in"));
  assert.equal(board(sendHome(l, alone, BOARD_SET)), "plate:modes | hand: | float:tools");
  // The whole of them, and the modes with them: each to its own.
  l = putPiece(l, "modes", { stack: l.stacks.findIndex((s) => s.pieces.includes("tools")), end: "end" });
  assert.equal(board(sendHome(l, l.stacks.findIndex((s) => s.pieces.includes("tools")), BOARD_SET)), "plate:modes | hand:tools | float:tools:stretch-in");
  // The brush rail's pieces take their usual places among those that are there; a home itself goes nowhere.
  const rail = putPiece(defaultLayout(), "color", { x: 0.7, y: 0.4 });
  assert.deepEqual(sendHome(rail, 1), defaultLayout());
  assert.deepEqual(sendHome(rail, 0), rail);
});

// The owner (1 January, a photo of the colour held between the tools and the size, the mark lit only at the rail's foot): "안에 넣고 싶은데
// 잘 안되고… 중간에 넣으려니까 무슨 끝에 아니면 안되는 문제가 있고".
test("a piece goes in between two others: before the one it is put in front of; a whole glass the same; what is hidden now does not matter", () => {
  let l = putPiece(defaultLayout(), "widths", { stack: 0, before: "color" });
  everyPieceOnce(l);
  assert.deepEqual(l.stacks[0].pieces, ["tools", "widths", "color", "size"]);
  l = putPiece(l, "tools", { stack: 0, before: "size" });
  assert.deepEqual(l.stacks[0].pieces, ["widths", "color", "tools", "size"], "within its own glass too");
  // Put before itself, or before one that is not there: it stays, or goes to the end.
  assert.deepEqual(putPiece(l, "tools", { stack: 0, before: "tools" }).stacks[0].pieces, ["widths", "color", "tools", "size"]);
  l = putPiece(l, "size", { x: 0.8, y: 0.4 });
  assert.deepEqual(putPiece(l, "color", { stack: 1, before: "tools" }).stacks[1].pieces, ["size", "color"]);
  // Before null: at the end.
  assert.deepEqual(putPiece(l, "color", { stack: 1, before: null }).stacks[1].pieces, ["size", "color"]);
  // A whole glass of two, put in between: both, in their order.
  l = putPiece(l, "color", { stack: 1, before: null });
  l = putStack(l, 1, { stack: 0, before: "tools" });
  everyPieceOnce(l);
  assert.deepEqual(l.stacks.map((s) => s.pieces), [["widths", "size", "color", "tools"]]);
});
