// What is in hand: made larger, turned, brought into line, cut (src/core/hold.js).
import test from "node:test";
import assert from "node:assert/strict";
import { spun, pulled, clickTurn, evenTurn, boxTurned, lineUp, photoRise, cutPulled, cutMoved, cutOk, isWhole } from "../src/core/hold.js";

const near = (a, b, by = 1e-6) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= by, `${a} is not ${b}`));

test("a pull grows and turns about a point, and takes what two fingers hold along with them", () => {
  near(spun(1, 0, 90), [0, 1]);
  near(pulled(30, 10, { k: 2, ax: 10, ay: 10 }), [50, 10]);
  near(pulled(10, 10, { k: 3, r: 77, ax: 10, ay: 10 }), [10, 10]);
  near(pulled(20, 10, { r: 90, ax: 10, ay: 10 }), [10, 20]);
  near(pulled(20, 10, { k: 2, r: 90, ax: 10, ay: 10, dx: 5, dy: -5 }), [15, 25]);
});

test("a turn comes to a straight one when it is near it, and is free everywhere else", () => {
  for (const [from, to] of [[2, 0], [-3.9, 0], [5, 5], [43, 45], [91, 90], [88, 90], [178, 180], [-178, 180], [200, -160], [30, 30]]) assert.equal(clickTurn(from), to, from + " → " + clickTurn(from));
  assert.equal(evenTurn(370), 10);
  assert.equal(evenTurn(-190), 170);
});

test("the box a turned box takes", () => {
  near(boxTurned([0, 0, 100, 40], 90), [30, -30, 70, 70], 1e-6);
  near(boxTurned([0, 0, 100, 40], 180), [0, 0, 100, 40], 1e-6);
  const b = boxTurned([0, 0, 100, 100], 45);
  near([b[2] - b[0]], [141.42], 0.01);
});

test("into line: sides and middles meet sides and middles, only when nearly there, each way by itself", () => {
  const other = [100, 100, 200, 160];
  const got = lineUp([103, 300, 180, 340], [other], 4);
  assert.deepEqual([got.dx, got.dy], [-3, 0]);
  assert.deepEqual(got.v, [100, 100, 340]);
  assert.equal(got.h, null);
  // Its middle with the other's middle: the line runs from the one to the other, over neither.
  const mid = lineUp([129, 300, 169, 340], [other], 4);
  assert.equal(mid.dx, 1);
  assert.deepEqual(mid.v, [150, 160, 300]);
  // Past it, nothing holds it.
  assert.deepEqual(lineUp([105, 300, 183, 340], [other], 4), { dx: 0, dy: 0, v: null, h: null });
  // Pulled by its right side only that side comes into line.
  assert.equal(lineUp([101, 300, 198, 340], [other], 4, { xs: [2], ys: [] }).dx, 2);
  const both = lineUp([201, 161, 260, 200], [other], 4);
  assert.deepEqual([both.dx, both.dy], [-1, -1]);
});

test("a part of a photo: its shape, its sides pulled in and out again, moved over the picture, never past it", () => {
  assert.equal(photoRise({ w: 400, h: 200 }), 0.5);
  assert.equal(photoRise({ w: 400, h: 200 }, [0, 0, 500, 1000]), 1);
  let cut = cutPulled(null, 1, 0, -0.25, 0);
  assert.deepEqual(cut, [0, 0, 750, 1000]);
  cut = cutPulled(cut, -1, 1, 0.1, -0.5);
  assert.deepEqual(cut, [100, 0, 750, 500]);
  assert.deepEqual(cutPulled(cut, 1, 0, 9, 0), [100, 0, 1000, 500], "no further than the picture goes");
  assert.deepEqual(cutPulled(cut, -1, 0, 9, 0), [700, 0, 750, 500], "never to nothing");
  assert.deepEqual(cutMoved(cut, 0.5, 0.1), [350, 100, 1000, 600]);
  assert.ok(cutOk(null) && cutOk(cut) && !cutOk([0, 0, 20, 1000]) && !cutOk([0, 0, 1200, 1000]) && !cutOk("x"));
  assert.ok(isWhole(null) && isWhole([0, 0, 1000, 1000]) && !isWhole(cut));
});

test("a card on the board is turned, cut and brought over or under; taken back in one step; a copy keeps its turn and its part", async () => {
  const { BoardDoc, addItemOps, setItemOps, stackOps, invertBoardOps, keptFields, photoTall, cardMiddle } = await import("../src/core/board.js");
  const { Clock } = await import("../src/core/crdt.js");
  const board = new BoardDoc();
  const clock = new Clock("m1");
  const put = (made) => { for (const op of made.ops) assert.equal(board.apply(op), "applied"); return made; };
  const src = "data:image/png;base64,AAAA";
  const a = put(addItemOps(clock, board, { kind: "photo", x: 0, y: 0, data: { src, w: 400, h: 200 }, by: "m1" })).id;
  const b = put(addItemOps(clock, board, { kind: "photo", x: 50, y: 0, data: { src, w: 400, h: 200 }, by: "m1" })).id;
  const set = put(setItemOps(clock, board, a, { turn: 155, cut: [0, 0, 500, 1000] }));
  assert.equal(board.item(a).turn, 155);
  assert.equal(photoTall(board.item(a)), 200, "half as wide a part stands twice as high for its width");
  const { turn, cut } = keptFields("photo", board.item(a), board.item(a).data);
  assert.deepEqual({ turn, cut }, { turn: 155, cut: [0, 0, 500, 1000] });
  put({ ops: invertBoardOps(board, clock, set.atoms, "undo") });
  assert.equal(board.item(a).turn || 0, 0);
  assert.equal(photoTall(board.item(a)), 100);
  assert.deepEqual(cardMiddle(board.item(a)), [100, 55]);
  // The first lies under the second until it is brought over it.
  const order = () => board.items().slice().sort((x, y) => (x.z || 0) - (y.z || 0)).map((i) => i.id);
  assert.deepEqual(order(), [a, b]);
  const up = put(stackOps(clock, board, [a], 1));
  assert.deepEqual(order(), [b, a]);
  put({ ops: invertBoardOps(board, clock, up.atoms, "undo") });
  assert.deepEqual(order(), [a, b]);
  put(stackOps(clock, board, [b], -1));
  assert.deepEqual(order(), [b, a]);
  // Something put down after one was brought to the front lies over that too.
  put(stackOps(clock, board, [a], 1));
  const c = put(addItemOps(clock, board, { kind: "photo", x: 10, y: 0, data: { src, w: 400, h: 200 }, by: "m1" })).id;
  assert.equal(order().at(-1), c);
  // Nothing foreign gets in.
  assert.notEqual(board.apply({ t: "iset", id: clock.next(), i: a, f: { turn: 9999 } }), "applied");
  assert.notEqual(board.apply({ t: "iset", id: clock.next(), i: a, f: { cut: [900, 0, 100, 1000] } }), "applied");
});

test("drawn lines are turned about the middle of what is held", async () => {
  const { InkDoc, strokeOps, pullStrokesOps, invertInkOps } = await import("../src/core/ink.js");
  const { Clock } = await import("../src/core/crdt.js");
  const ink = new InkDoc();
  const clock = new Clock("m1");
  const put = (made) => { for (const op of made.ops) ink.apply(op); return made; };
  const id = put(strokeOps(clock, ink, { color: "black", width: 2, size: 4, pts: [0, 0, 50, 1000, 0, 50], by: "m1" })).ops[0].id;
  const made = put(pullStrokesOps(clock, ink, [id], { k: 2, r: 90, ax: 500, ay: 0 }, "m1"));
  const s = ink.get(made.ids[0]);
  assert.deepEqual([s.pts[0], s.pts[1], s.pts[3], s.pts[4]], [500, -1000, 500, 1000]);
  put({ ops: invertInkOps(ink, clock, made.atoms, "undo") });
  assert.equal(ink.strokes().length, 1);
  assert.equal(ink.strokes()[0].id, id);
});

test("a photo on a paper is turned and cut in any order its ops come; an older app's move leaves both as they are", async () => {
  const { InkDoc, invertInkOps } = await import("../src/core/ink.js");
  const { picOps, movePicOps } = await import("../src/core/paper-pics.js");
  const { Clock } = await import("../src/core/crdt.js");
  const ink = new InkDoc();
  const clock = new Clock("m1");
  const ops = [];
  const put = (made) => { for (const op of made.ops) { assert.equal(ink.apply(op), "applied"); ops.push(op); } return made; };
  const id = put(picOps(clock, ink, { src: "data:image/png;base64,AAAA", w: 400, h: 200, x: 10, y: 20, s: 500, by: "m1" })).id;
  assert.ok(!("turn" in ops[0]) && !("cut" in ops[0]), "a plain photo is written as ever");
  put(movePicOps(clock, ink, id, { turn: 155, cut: [0, 0, 500, 1000] }));
  const move = put(movePicOps(clock, ink, id, { x: 90 }));
  const old = { t: "pset", id: clock.next(), p: id, x: 30, y: 40, s: 600, ch: null };
  put({ ops: [old] });
  const seen = (d) => { const p = d.pic(id); return [p.x, p.y, p.s, p.turn, p.cut]; };
  assert.deepEqual(seen(ink), [30, 40, 600, 155, [0, 0, 500, 1000]]);
  for (const order of [[3, 2, 1, 0], [0, 3, 1, 2], [1, 0, 3, 2]]) {
    const other = new InkDoc();
    for (const i of order) other.apply(ops[i]);
    assert.deepEqual(seen(other), seen(ink));
  }
  put({ ops: invertInkOps(ink, clock, move.atoms, "undo") });
  assert.equal(ink.pic(id).x, 10);
  assert.notEqual(ink.apply({ ...old, id: clock.next(), turn: 99999 }), "applied");
});

test("a photo's part as a page's background: it fills the box, its middle in the middle where the box is of another shape", async () => {
  const { partIn } = await import("../src/core/hold.js");
  // The right half of a 400 × 200 picture in a square: all of the part, nothing else.
  assert.deepEqual(partIn(400, 200, [500, 0, 1000, 1000], 1), { size: [2, 1], at: [1, 0] });
  // The whole of it in a square: as `cover` does it.
  assert.deepEqual(partIn(400, 200, null, 1), { size: [2, 1], at: [0.5, 0] });
  // A wide part in a square keeps its middle.
  const got = partIn(400, 200, [200, 250, 800, 750], 1);
  assert.ok(Math.abs(got.size[1] - 2) < 1e-9 && Math.abs(got.size[0] - 4) < 1e-9 && Math.abs(got.at[0] - 0.5) < 1e-9 && Math.abs(got.at[1] - 0.5) < 1e-9, JSON.stringify(got));
});
