import test from "node:test";
import assert from "node:assert/strict";
import { Clock } from "../src/core/crdt.js";
import { InkDoc, strokeOps, eraseOps, invertInkOps, thinPoints, moveStrokesOps, recolorStrokesOps, widthOf, nearestWidth, strokesWithinLoop, strokeBox, boxesMeet, boxWithin, boxAround } from "../src/core/ink.js";
import { rng, shuffle } from "./helpers.js";

const line = (x0, y0, x1, y1, n = 10) => Array.from({ length: n + 1 }, (_, i) => [Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), 50]).flat();

test("a stroke is kept as drawn and painted in id order", () => {
  const ink = new InkDoc();
  const clock = new Clock("a");
  const a = strokeOps(clock, ink, { pts: line(0, 0, 1000, 0), color: "red", width: 2, by: "m1" });
  const b = strokeOps(clock, ink, { pts: line(0, 100, 1000, 100), color: "black", width: 1, by: "m1" });
  ink.applyAll([...b.ops, ...a.ops]);
  assert.deepEqual(ink.strokes().map((s) => s.c), ["red", "black"]);
});

test("the eraser hides the topmost stroke under it; undo brings it back", () => {
  const ink = new InkDoc();
  const clock = new Clock("a");
  const a = strokeOps(clock, ink, { pts: line(0, 0, 1000, 0), color: "red", width: 2, by: "m1" });
  ink.applyAll(a.ops);
  const b = strokeOps(clock, ink, { pts: line(500, -200, 500, 200), color: "blue", width: 2, by: "m1" });
  ink.applyAll(b.ops);
  assert.equal(ink.strokeAt(500, 0, 20), b.ops[0].id, "where they cross, the later one is on top");
  assert.equal(ink.strokeAt(100, 5, 20), a.ops[0].id);
  assert.equal(ink.strokeAt(100, 900, 20), null);
  const erase = eraseOps(clock, ink, b.ops[0].id);
  ink.applyAll(erase.ops);
  assert.equal(ink.strokes().length, 1);
  ink.applyAll(invertInkOps(ink, clock, erase.atoms, "undo"));
  assert.equal(ink.strokes().length, 2);
  ink.applyAll(invertInkOps(ink, clock, b.atoms, "undo"));
  assert.deepEqual(ink.strokes().map((s) => s.c), ["red"]);
});

test("erasing that arrives before its stroke waits for it", () => {
  const ink = new InkDoc();
  assert.equal(ink.apply({ t: "srm", id: "5@b", s: "1@a", n: 1 }), "pending");
  assert.equal(ink.apply({ t: "stroke", id: "1@a", pts: [0, 0, 50, 10, 10, 50], c: "green", w: 1, by: "m", at: 1 }), "applied");
  assert.equal(ink.strokes().length, 0);
});

test("devices that get the same ops in any order see the same drawing", () => {
  const r = rng(9);
  const ops = [];
  const clocks = ["a", "b", "c"].map((x) => new Clock(x));
  const ink = new InkDoc();
  for (let i = 0; i < 40; i++) {
    const clock = clocks[i % 3];
    const strokes = ink.strokes();
    const made = r() < 0.7 || !strokes.length
      ? strokeOps(clock, ink, { pts: line(r() * 1000 | 0, r() * 1000 | 0, r() * 1000 | 0, r() * 1000 | 0), color: "blue", width: 2, by: "m" })
      : eraseOps(clock, ink, strokes[Math.floor(r() * strokes.length)].id);
    ink.applyAll(made.ops);
    ops.push(...made.ops);
  }
  const want = JSON.stringify(ink.strokes().map((s) => s.id));
  for (let k = 0; k < 20; k++) {
    const other = new InkDoc();
    other.applyAll(shuffle(r, [...ops, ...ops.slice(0, 5)]));
    assert.equal(JSON.stringify(other.strokes().map((s) => s.id)), want);
  }
});

test("strokes that make no sense are set aside", () => {
  const ink = new InkDoc();
  for (const bad of [
    { t: "stroke", id: "1@a", pts: [0, 0], c: "red", w: 1, by: "m", at: 1 },
    { t: "stroke", id: "2@a", pts: [0, 0, 500], c: "red", w: 1, by: "m", at: 1 },
    { t: "stroke", id: "3@a", pts: [0, 0, 50], c: "rainbow", w: 1, by: "m", at: 1 },
    { t: "stroke", id: "4@a", pts: [0, 0, 50], c: "red", w: 9, by: "m", at: 1 },
    { t: "srm", id: "5@a", s: "x", n: 1 },
  ]) assert.equal(ink.apply(bad), "unknown");
});

test("thinning keeps the ends and drops points that crowd together", () => {
  const pts = line(0, 0, 100, 0, 50);
  const thin = thinPoints(pts, 25);
  assert.ok(thin.length < pts.length);
  assert.deepEqual(thin.slice(0, 3), pts.slice(0, 3));
  assert.deepEqual(thin.slice(-3), pts.slice(-3));
});

test("brushes are kept per stroke; a stroke without one is a pen", async () => {
  const { BRUSHES } = await import("../src/core/ink.js");
  assert.deepEqual(BRUSHES, ["pen", "pencil", "marker", "highlighter", "erase"]);
  const ink = new InkDoc();
  const clock = new Clock("a");
  ink.applyAll(strokeOps(clock, ink, { pts: line(0, 0, 500, 0), color: "green", width: 2, by: "m1", brush: "pencil" }).ops);
  ink.apply({ t: "stroke", id: "50@old", pts: [0, 0, 50, 10, 10, 50], c: "red", w: 1, by: "m", at: 1 });
  assert.deepEqual(ink.strokes().map((s) => s.b), ["pencil", "pen"]);
  assert.equal(ink.apply({ t: "stroke", id: "60@a", pts: [0, 0, 50], c: "red", w: 1, b: "crayon", by: "m", at: 1 }), "unknown");
});

test("the area eraser is a stroke of its own: it rubs out what lies under it, and the stroke eraser passes over it", () => {
  const ink = new InkDoc();
  const clock = new Clock("a");
  const drawn = strokeOps(clock, ink, { pts: line(0, 0, 1000, 0), color: "blue", width: 2, by: "m1" });
  ink.applyAll(drawn.ops);
  const rub = strokeOps(clock, ink, { pts: line(400, -100, 400, 100), color: "black", width: 3, by: "m1", brush: "erase" });
  ink.applyAll(rub.ops);
  assert.deepEqual(ink.strokes().map((s) => s.b), ["pen", "erase"]);
  assert.equal(ink.strokeAt(400, 0, 20), drawn.ops[0].id, "the stroke eraser does not pick the rubbing");
  ink.applyAll(invertInkOps(ink, clock, rub.atoms, "undo"));
  assert.deepEqual(ink.strokes().map((s) => s.b), ["pen"]);
});

test("올가미 moves drawings: a stroke moved is the same stroke further along (one undo step puts it back)", async () => {
  const { InkDoc, strokeOps, moveStrokesOps, invertInkOps } = await import("../src/core/ink.js");
  const { Clock } = await import("../src/core/crdt.js");
  const ink = new InkDoc();
  const clock = new Clock("a");
  const commit = (made) => { for (const op of made.ops) ink.apply(op); return made; };
  commit(strokeOps(clock, ink, { pts: [0, 0, 50, 100, 0, 50, 200, 0, 50], color: "blue", width: 2, by: "m1", brush: "marker" }));
  const [s] = ink.strokes();
  const moved = commit(moveStrokesOps(clock, ink, [s.id], 30, -20, "m1"));
  assert.equal(ink.strokes().length, 1);
  const now = ink.strokes()[0];
  assert.deepEqual([now.pts.slice(0, 2), now.c, now.w, now.b], [[30, -20], "blue", 2, "marker"], "moved, the same colour, width and brush");
  for (const op of invertInkOps(ink, clock, moved.atoms, "undo")) ink.apply(op);
  assert.deepEqual(ink.strokes().map((x) => x.id), [s.id], "undo: the stroke where it was");
});

test("strokes take another colour (the 올가미's 색 on 그림): each goes and comes back in that colour, one undo puts them back", async () => {
  const { recolorStrokesOps } = await import("../src/core/ink.js");
  const ink = new InkDoc();
  const clock = new Clock("a");
  const a = strokeOps(clock, ink, { pts: [0, 0, 50, 100, 100, 50], color: "black", width: 2, by: "m" });
  a.ops.forEach((op) => ink.apply(op));
  const made = recolorStrokesOps(clock, ink, [a.ops[0].id], "#e5484d", "m");
  made.ops.forEach((op) => ink.apply(op));
  const now = ink.strokes();
  assert.equal(now.length, 1);
  assert.equal(now[0].c, "#e5484d");
  assert.deepEqual(now[0].pts, a.ops[0].pts, "where it was");
  invertInkOps(ink, clock, made.atoms, "undo").forEach((op) => ink.apply(op));
  assert.deepEqual(ink.strokes().map((s) => s.c), ["black"]);
});

test("new brushes travel as a style beside a brush every device knows; a shape keeps its exact points; moving and recolouring keep both", async () => {
  const { moveStrokesOps, recolorStrokesOps, STYLES } = await import("../src/core/ink.js");
  assert.deepEqual(Object.keys(STYLES), ["fountain", "brushpen", "airbrush", "sketch", "crayon", "fill", "smudge"]);
  // 스케치 and 크레용 (ported from Klecks and Easy-Brush) fall back to a pencil on older devices.
  assert.deepEqual([STYLES.sketch, STYLES.crayon], ["pencil", "pencil"]);
  const ink = new InkDoc();
  const clock = new Clock("a");
  const fountain = strokeOps(clock, ink, { pts: line(0, 0, 500, 0), color: "blue", width: 2, by: "m1", brush: "fountain" }).ops[0];
  assert.equal(fountain.b, undefined, "a device from before draws it as a pen");
  assert.equal(fountain.s, "fountain");
  const air = strokeOps(clock, ink, { pts: line(0, 100, 500, 100), color: "red", width: 3, by: "m1", brush: "airbrush" }).ops[0];
  assert.deepEqual([air.b, air.s], ["highlighter", "airbrush"]);
  ink.applyAll([fountain, air]);
  assert.deepEqual(ink.strokes().map((s) => [s.b, s.s]), [["pen", "fountain"], ["highlighter", "airbrush"]]);
  // A style this version does not know yet is still drawn, as its brush.
  assert.equal(ink.apply({ t: "stroke", id: "70@z", pts: [0, 0, 50, 10, 10, 50], c: "red", w: 1, s: "glitter", by: "m", at: 1 }), "applied");
  assert.equal(ink.apply({ t: "stroke", id: "71@z", pts: [0, 0, 50], c: "red", w: 1, s: 42, by: "m", at: 1 }), "unknown");
  assert.equal(ink.apply({ t: "stroke", id: "72@z", pts: [0, 0, 50], c: "red", w: 1, q: 7, by: "m", at: 1 }), "unknown");
  // A shape made straight: its points exactly (thinning would drop these, 10 apart).
  const pts = [0, 0, 50, 10, 0, 50, 20, 0, 50, 30, 0, 50, 40, 0, 50];
  const shape = strokeOps(clock, ink, { pts, color: "black", width: 2, by: "m1", brush: "marker", shape: true }).ops[0];
  assert.equal(shape.q, 1);
  assert.deepEqual(shape.pts, pts);
  ink.apply(shape);
  for (const op of moveStrokesOps(clock, ink, [fountain.id, shape.id], 5, 5, "m1").ops) ink.apply(op);
  for (const op of recolorStrokesOps(clock, ink, ink.strokes().filter((s) => s.s === "fountain").map((s) => s.id), "#2f9e5b", "m1").ops) ink.apply(op);
  const now = ink.strokes();
  const f = now.find((s) => s.s === "fountain");
  assert.deepEqual([f.pts.slice(0, 2), f.c], [[5, 5], "#2f9e5b"], "moved and recoloured, still a fountain pen");
  const q = now.find((s) => s.q === 1);
  assert.deepEqual(q.pts.slice(0, 6), [5, 5, 50, 15, 5, 50], "moved, still exact");
  // A style from a newer version stays itself when this version moves it.
  for (const op of moveStrokesOps(clock, ink, ["70@z"], 1, 1, "m1").ops) ink.apply(op);
  assert.deepEqual(ink.strokes().filter((s) => s.s === "glitter").map((s) => [s.b, s.pts[0]]), [["pen", 1]]);
});

// 붓 크기 막대 (그림 방): any size from 0.5 px to 40 px, kept as `z` (tenths of a px) beside the
// nearest of the three widths, which is what a device from before draws.
test("a stroke of any size keeps it, with the nearest width for older devices", () => {
  const ink = new InkDoc();
  const clock = new Clock("me");
  const pts = [0, 0, 50, 100, 0, 50, 200, 0, 50];
  const fine = strokeOps(clock, ink, { pts, color: "red", width: 2, size: 0.5, by: "me" }).ops[0];
  const bold = strokeOps(clock, ink, { pts, color: "red", width: 2, size: 24, by: "me" }).ops[0];
  const plain = strokeOps(clock, ink, { pts, color: "red", width: 3, by: "me" }).ops[0];
  assert.deepEqual([fine.z, fine.w], [5, 1]);
  assert.deepEqual([bold.z, bold.w], [240, 3]);
  assert.equal(plain.z, undefined, "a plain width needs no size");
  for (const op of [fine, bold, plain]) assert.equal(ink.apply(op), "applied");
  assert.deepEqual(ink.strokes().map(widthOf), [0.5, 24, 8]);
  // Out of range is clamped when made, refused when received.
  assert.equal(strokeOps(clock, ink, { pts, color: "red", width: 2, size: 500, by: "me" }).ops[0].z, 400);
  assert.equal(ink.apply({ ...plain, id: clock.next(), z: 4001 }), "unknown", "a drawing made larger goes to 400 px, no further");
  assert.equal(ink.apply({ ...plain, id: clock.next(), z: 2.5 }), "unknown");
  // Moved or recoloured, it keeps its size.
  const moved = moveStrokesOps(clock, ink, [bold.id], 10, 0, "me").ops.find((o) => o.t === "stroke");
  assert.equal(moved.z, 240);
  const recoloured = recolorStrokesOps(clock, ink, [fine.id], "blue", "me").ops.find((o) => o.t === "stroke");
  assert.equal(recoloured.z, 5);
  // The nearest width, by how it looks (2, 4, 8 px).
  assert.deepEqual([1, 2.8, 2.9, 5.6, 5.7, 30].map(nearestWidth), [1, 1, 2, 2, 3, 3]);
});

// 올가미 on drawings (the text room, 그림 방): what a loop holds — a stroke more than half inside it
// (as GoodNotes' lasso takes handwriting), or whose middle is inside.
test("a lasso holds the strokes mostly inside it", () => {
  const loop = [0, 0, 1000, 0, 1000, 1000, 0, 1000];
  const s = (id, pts) => ({ id, pts });
  const inside = s("1@a", [100, 100, 50, 900, 900, 50]);
  const half = s("2@a", [500, 500, 50, 800, 500, 50, 1500, 500, 50, 1900, 500, 50]); // two of four inside: its middle is outside
  const most = s("3@a", [100, 100, 50, 200, 200, 50, 300, 300, 50, 1300, 300, 50]);
  const out = s("4@a", [1500, 1500, 50, 1800, 1800, 50]);
  assert.deepEqual(strokesWithinLoop([inside, half, most, out], loop), ["1@a", "3@a"]);
  assert.deepEqual(strokesWithinLoop([inside], [0, 0, 10, 0]), [], "no loop, nothing");
});

// The owner (21 November): "브러쉬가 너무 안 매끄러워". A line kept only a point every 4 px (25 units), so a
// small letter's curve was cut into a few straight pieces. Now it keeps the hand's fine detail; a very
// long line is thinned more (never cut short) to stay within a stroke's points.
test("a stroke keeps the hand's detail to 0.6 px, and a very long one is kept whole", async () => {
  const { strokeOps, InkDoc, thinPoints } = await import("../src/core/ink.js");
  const { Clock } = await import("../src/core/crdt.js");
  const pts = [];
  for (let i = 0; i <= 40; i++) pts.push(i * 6, Math.round(Math.sin(i / 3) * 40), 50); // a point a little under 1 px apart
  assert.equal(thinPoints(pts).length, pts.length, "every point a finger gives on a small curve stays");
  const long = [];
  for (let i = 0; i < 9000; i++) long.push(i * 5, Math.round(Math.sin(i / 50) * 400), 50);
  const ink = new InkDoc();
  const made = strokeOps(new Clock("a"), ink, { pts: long, color: "black", width: 2, by: "m1" });
  const kept = made.ops[0].pts;
  assert.ok(kept.length / 3 <= 3000, "within a stroke's points: " + kept.length / 3);
  assert.deepEqual(kept.slice(-3), long.slice(-3), "its end is where the hand lifted");
});

// Procreate's second slider (the owner, 21 November: "프로크리에이트의 그림 그리는 UI"): a stroke's own
// 불투명, kept as a whole percent; full strength is left out (old devices draw it as before).
test("a stroke keeps its 불투명; moving, copying and recolouring keep it too", async () => {
  const { copyStrokesOps, opacityOf } = await import("../src/core/ink.js");
  const clock = new Clock("a");
  const ink = new InkDoc();
  const pts = [0, 0, 50, 100, 0, 50, 200, 0, 50];
  const faint = strokeOps(clock, ink, { pts, color: "black", width: 2, by: "a", opacity: 0.4 });
  assert.equal(faint.ops[0].o, 40);
  assert.equal(strokeOps(clock, ink, { pts, color: "black", width: 2, by: "a", opacity: 1 }).ops[0].o, undefined, "full strength is not written");
  assert.equal(strokeOps(clock, ink, { pts, color: "black", width: 2, by: "a" }).ops[0].o, undefined);
  assert.equal(strokeOps(clock, ink, { pts, color: "black", width: 2, by: "a", opacity: 0.01 }).ops[0].o, 5, "never quite gone");
  ink.apply(faint.ops[0]);
  const id = faint.ops[0].id;
  assert.equal(opacityOf(ink.get(id)), 0.4);
  assert.equal(opacityOf({ pts }), 1, "a stroke without it is full strength");
  const moved = moveStrokesOps(clock, ink, [id], 10, 10, "a");
  assert.equal(moved.ops.find((op) => op.t === "stroke").o, 40);
  assert.equal(copyStrokesOps(clock, ink, [id], 10, 10, "a").ops[0].o, 40);
  assert.equal(recolorStrokesOps(clock, ink, [id], "red", "a").ops.find((op) => op.t === "stroke").o, 40);
});

import { enclosedSpots } from "../src/core/ink.js";
// 엑스레이 (the owner, 27 November: "색 같거나 비슷한 게 테두리 쳐져 있다면 그 안에까지… 테두리의 선부터
// 중간 부분까지 그라데이션으로… 가운데가 좀 비어 있어야"): what a drawing's lines close round, and how far in.
test("lines that close round something have an inside (a small gap still closes), deeper toward the middle; an open line has none", () => {
  const n = 24;
  const grid = () => new Uint8Array(n * n);
  const ring = (gap = 0) => {
    const g = grid();
    for (let t = 4; t <= 19; t++) {
      g[4 * n + t] = 1;
      g[19 * n + t] = 1;
      g[t * n + 4] = 1;
      if (t < 10 || t >= 10 + gap) g[t * n + 19] = 1;
    }
    return g;
  };
  const closed = enclosedSpots(ring(), n);
  assert.equal(closed.inside[12 * n + 12], 1, "the middle is inside");
  assert.equal(closed.inside[2 * n + 2], 0, "the corner outside is not");
  assert.equal(closed.depth[6 * n + 12], 1, "right by the line: depth 1");
  assert.ok(closed.depth[12 * n + 12] > closed.depth[7 * n + 12], "deeper toward the middle");
  assert.equal(enclosedSpots(ring(1), n).inside[12 * n + 12], 1, "a gap of a spot still closes");
  assert.equal(enclosedSpots(ring(4), n).inside[12 * n + 12], 0, "a wide gap leaves it open");
  const open = grid();
  for (let t = 4; t <= 19; t++) open[10 * n + t] = 1;
  assert.ok(!enclosedSpots(open, n).inside.some(Boolean), "a plain line closes nothing");
});

// The owner (3 December): "뒤에 거를 비춰 주는 게 아니라 오히려 안 비춰 주고 옆에 거를 비추어 준다". The inside of
// a closed line showed through while the line itself stayed under the glass. The line round an inside,
// and the spot between them, are that inside's edge; the outside past the line is not.
test("the edge of an inside is the line round it and the spot between, never the outside past the line; an open line has none", () => {
  const n = 24;
  const g = new Uint8Array(n * n);
  for (let t = 4; t <= 19; t++) {
    g[4 * n + t] = 1;
    g[19 * n + t] = 1;
    g[t * n + 4] = 1;
    g[t * n + 19] = 1;
  }
  const { edge } = enclosedSpots(g, n);
  assert.ok(edge, "an edge is given");
  for (let t = 6; t <= 17; t++) {
    assert.equal(edge[4 * n + t], 1, "the top line at " + t);
    assert.equal(edge[t * n + 19], 1, "the right line at " + t);
    assert.equal(edge[5 * n + t], 1, "the spot between the top line and the inside at " + t);
  }
  assert.equal(edge[3 * n + 12], 0, "the spot just outside the top line");
  assert.equal(edge[2 * n + 12], 0, "further out");
  assert.equal(edge[12 * n + 12], 0, "the middle is inside, not edge");
  const open = new Uint8Array(n * n);
  for (let t = 4; t <= 19; t++) open[10 * n + t] = 1;
  assert.ok(!enclosedSpots(open, n).edge.some(Boolean), "a plain line has no inside and no edge");
  // A diagonal ring: its outer side stays out too.
  const d = new Uint8Array(n * n);
  const put = (i, j) => { d[j * n + i] = 1; };
  for (let t = 0; t <= 8; t++) {
    put(12 + t, 3 + t);
    put(20 - t, 11 + t);
    put(12 - t, 19 - t);
    put(4 + t, 11 - t);
  }
  const dd = enclosedSpots(d, n);
  assert.equal(dd.inside[11 * n + 12], 1, "the diamond has an inside");
  assert.equal(dd.edge[3 * n + 12], 1, "its top corner is edge");
  assert.equal(dd.edge[2 * n + 12], 0, "above the top corner is not");
  assert.equal(dd.edge[7 * n + 17], 0, "outside the upper right side is not");
});

import { carryStrokes, landStrokesOps } from "../src/core/ink.js";
// 비서's 바구니 for drawings (the day's plan 6.8): strokes carried to another room keep the size they
// were seen at - points as screen px from their own corner - and land in the middle of where they go.
test("strokes carried to another room keep the size they were seen at and land with their middle where asked", () => {
  const clock = new Clock("a");
  const ink = new InkDoc();
  const one = strokeOps(clock, ink, { pts: [100, 200, 50, 300, 200, 50], color: "blue", width: 2, by: "a", shape: true });
  for (const op of one.ops) ink.apply(op);
  const two = strokeOps(clock, ink, { pts: [100, 400, 50, 140, 420, 50], color: "#ff0000", width: 3, size: 12, by: "a", shape: true, opacity: 0.5 });
  for (const op of two.ops) ink.apply(op);
  // Seen at 2 units a px (a sheet at some zoom): 200 units across = 100 px.
  const carried = carryStrokes(ink, [one.ops[0].id, two.ops[0].id], 2);
  assert.deepEqual(carried[0].pts, [0, 0, 50, 100, 0, 50]);
  assert.deepEqual(carried[1].pts.slice(0, 2), [0, 100]);
  assert.equal(carried[0].c, "blue");
  assert.equal(carried[1].z, 120, "its own size goes along");
  assert.equal(carried[1].o, 50, "and its 불투명");
  // Landed where 5 units are a px, its middle at (1000, 1000): 100 px × 110 px → 500 × 550 units.
  const other = new InkDoc();
  const made = landStrokesOps(new Clock("b"), other, carried, 5, 1000, 1000, "b");
  for (const op of made.ops) other.apply(op);
  const pts = other.strokes().flatMap((s) => s.pts.filter((_, i) => i % 3 !== 2));
  const xs = pts.filter((_, i) => i % 2 === 0);
  const ys = pts.filter((_, i) => i % 2 === 1);
  assert.deepEqual([Math.min(...xs), Math.max(...xs)], [750, 1250]);
  assert.deepEqual([Math.min(...ys), Math.max(...ys)], [725, 1275]);
  assert.equal(other.strokes().length, 2);
  assert.ok(made.atoms.length >= 2, "one undo takes them away");
});

test("a stroke's box holds its points and as far as its brush reaches; a wider brush reaches further", () => {
  const pen = { pts: [100, 200, 50, 400, 260, 50, 300, 900, 50], w: 2 };
  const [x0, y0, x1, y1] = strokeBox(pen);
  assert.ok(x0 < 100 && y0 < 200 && x1 > 400 && y1 > 900, "the points are inside");
  // A 4 px pen reaches its width (25 units) and a little more beside the line, not a screen away.
  assert.ok(100 - x0 >= 25 && 100 - x0 < 60, "a pen reaches about its width: " + (100 - x0));
  const air = { ...pen, s: "airbrush", b: "highlighter" };
  assert.ok(strokeBox(air)[0] < x0 - 40, "airbrush mist reaches further than a pen");
  const big = { ...pen, z: 400 };
  assert.ok(strokeBox(big)[0] <= 100 - 250, "a 40 px line reaches 40 px (250 units) at least");
  // A single dot still has a box round it.
  const dot = strokeBox({ pts: [10, 10, 50], w: 1 });
  assert.ok(dot[0] < 10 && dot[2] > 10 && dot[1] < 10 && dot[3] > 10);
});

test("boxes: meeting, lying inside, the box around both", () => {
  assert.ok(boxesMeet([0, 0, 10, 10], [10, 10, 20, 20]), "touching corners meet");
  assert.ok(!boxesMeet([0, 0, 10, 10], [11, 0, 20, 10]), "apart");
  assert.ok(!boxesMeet([0, 0, 10, 10], [0, 11, 10, 20]), "apart below");
  assert.ok(boxWithin([2, 2, 8, 8], [0, 0, 10, 10]));
  assert.ok(!boxWithin([2, 2, 12, 8], [0, 0, 10, 10]));
  assert.deepEqual(boxAround([0, 5, 10, 10], [-3, 7, 4, 20]), [-3, 5, 10, 20]);
  assert.deepEqual(boxAround(null, [1, 2, 3, 4]), [1, 2, 3, 4]);
  assert.equal(boxAround(null, null), null);
});

// A line smoothed as it was drawn (core/stroke-model.js) says so: m: 1. Every screen then draws it
// without smoothing it again, and it keeps saying so wherever it is moved, copied or carried.
test("a line smoothed as it was drawn is kept as such (m: 1) and stays so moved, copied, recoloured, carried, landed and merged down; anything else in m is set aside", async () => {
  const { copyStrokesOps, carryStrokes, landStrokesOps, mergeStrokesOps, drawnAs } = await import("../src/core/ink.js");
  const clock = new Clock("a");
  const ink = new InkDoc();
  const made = strokeOps(clock, ink, { pts: [0, 0, 50, 40, 10, 60, 90, 30, 70], color: "red", width: 2, by: "a", modelled: true });
  assert.equal(made.ops[0].m, 1);
  for (const op of made.ops) ink.apply(op);
  const id = made.ops[0].id;
  assert.equal(ink.get(id).m, 1);
  assert.equal(drawnAs(ink.get(id)).modelled, true);
  // A stroke from before has none.
  const old = strokeOps(clock, ink, { pts: [0, 0, 50, 40, 10, 60], color: "red", width: 2, by: "a" });
  assert.equal(old.ops[0].m, undefined);
  const moved = moveStrokesOps(clock, ink, [id], 10, 10, "a");
  assert.equal(moved.ops.find((o) => o.t === "stroke").m, 1, "moved");
  assert.equal(copyStrokesOps(clock, ink, [id], 5, 5, "a").ops[0].m, 1, "copied");
  assert.equal(recolorStrokesOps(clock, ink, [id], "blue", "a").ops.find((o) => o.t === "stroke").m, 1, "recoloured");
  const carried = carryStrokes(ink, [id], 2);
  assert.equal(carried[0].m, 1, "carried in the 바구니");
  const other = new InkDoc();
  assert.equal(landStrokesOps(new Clock("b"), other, carried, 3, 500, 500, "b").ops[0].m, 1, "landed in another room");
  const below = new InkDoc();
  const merged = mergeStrokesOps(clock, ink, below, "a");
  const down = merged.into.ops.find((o) => o.pts.length === 9);
  assert.equal(down.m, 1, "merged down");
  assert.equal(down.q, undefined, "and a hand's line merged down is still a hand's line, not a shape made exact");
  // A device that knows m reads only 1.
  const bad = { ...made.ops[0], id: "99@z", m: 2 };
  const doc = new InkDoc();
  doc.apply(bad);
  assert.ok(!doc.get("99@z"), "m other than 1 is set aside");
});

test("a line whose size changed keeps where it did (zs) through thinning, and its box reaches its widest part", () => {
  const clock = new Clock("a");
  const ink = new InkDoc();
  const pts = [];
  for (let i = 0; i <= 50; i++) pts.push(i * 4, 0, 50);
  // A size changed at point 25 (to 12 px) and again at 40 (to 3 px); the line began at 4 px.
  const { ops } = strokeOps(clock, ink, { pts, color: "black", width: 2, size: 4, zs: [25, 120, 40, 30], by: "a" });
  const op = ops[0];
  assert.deepEqual(op.zs.filter((_, i) => i % 2), [120, 30], "the sizes it changed to");
  const at = (n) => op.pts.findIndex((v, i) => i % 3 === 0 && v === n * 4) / 3;
  assert.deepEqual(op.zs.filter((_, i) => i % 2 === 0), [at(25), at(40)], "at the very points, after thinning");
  ink.apply(op);
  const s = ink.strokes()[0];
  assert.deepEqual(s.pts.zs, op.zs, "the drawing reads the stops from the points it paints");
  const box = strokeBox(s);
  const plain = strokeBox({ ...s, zs: undefined });
  assert.ok(box[3] - box[1] > plain[3] - plain[1], "the box reaches the 12 px part: " + JSON.stringify([box, plain]));
  // Thinning more (a very long line) still keeps them, in order.
  const thin = thinPoints(Object.defineProperty(pts.slice(), "zs", { value: [25, 120, 40, 30] }), 30);
  assert.equal(thin.zs.length, 4);
  assert.ok(thin.zs[0] < thin.zs[2] && thin.zs[2] < thin.length / 3, JSON.stringify(thin.zs));
});

test("moving, recolouring, carrying and landing a line keep where its size changed", () => {
  const clock = new Clock("a");
  const ink = new InkDoc();
  const pts = [];
  for (let i = 0; i <= 20; i++) pts.push(i * 6, 0, 50);
  const { ops } = strokeOps(clock, ink, { pts, color: "black", width: 2, size: 4, zs: [10, 120], by: "a" });
  ink.apply(ops[0]);
  const id = ops[0].id;
  for (const op of moveStrokesOps(clock, ink, [id], 10, 10, "a").ops) ink.apply(op);
  let s = ink.strokes().find((x) => x.pts[0] === 10);
  assert.deepEqual(s?.zs, ops[0].zs, "moved: " + JSON.stringify(s));
  for (const op of recolorStrokesOps(clock, ink, [s.id], "red", "a").ops) ink.apply(op);
  s = ink.strokes().find((x) => x.c === "red");
  assert.deepEqual(s?.zs, ops[0].zs, "recoloured");
  const carried = carryStrokes(ink, [s.id], 1);
  assert.deepEqual(carried[0].zs, ops[0].zs, "carried");
  const there = new InkDoc();
  for (const op of landStrokesOps(clock, there, carried, 1, 60, 60, "b").ops) there.apply(op);
  assert.deepEqual(there.strokes()[0]?.zs, ops[0].zs, "carried to another room");
});
