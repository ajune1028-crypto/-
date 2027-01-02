import test from "node:test";
import assert from "node:assert/strict";
import { Clock } from "../src/core/crdt.js";
import { InkDoc, strokeOps, scaleStrokesOps, drawingAt, invertInkOps, widthOf } from "../src/core/ink.js";

const setup = () => {
  const ink = new InkDoc();
  const clock = new Clock("a");
  const put = (made) => { for (const op of made.ops) assert.equal(ink.apply(op), "applied"); return made; };
  const line = (pts, more = {}) => put(strokeOps(clock, ink, { pts, color: "black", width: 2, size: 4, by: "m1", ...more })).ops[0].id;
  return { ink, clock, put, line };
};

test("a drawing made larger: its points spread from the held corner, its lines as much thicker, one undo back", () => {
  const { ink, clock, put, line } = setup();
  const a = line([100, 100, 50, 300, 100, 50, 300, 300, 50]);
  const thick = line([100, 300, 50, 300, 400, 50], { size: 30 });
  const made = put(scaleStrokesOps(clock, ink, [a, thick], 100, 100, 3, "m2"));
  const [x, y] = made.ids.map((id) => ink.get(id));
  assert.deepEqual(x.pts, [100, 100, 50, 700, 100, 50, 700, 700, 50]);
  assert.deepEqual([widthOf(x), widthOf(y)], [12, 90], "past what a brush goes to");
  assert.deepEqual(ink.strokes().map((s) => s.id), made.ids);
  for (const op of invertInkOps(ink, clock, made.atoms, "undo")) ink.apply(op);
  assert.deepEqual(ink.strokes().map((s) => s.id), [a, thick]);
});

test("the drawing under a finger: its line and all it goes on to, not the one beside it; what was rubbed out comes along", () => {
  const { ink, line } = setup();
  const face = line([0, 0, 50, 400, 0, 50, 400, 400, 50, 0, 400, 50, 0, 0, 50]);
  const nose = line([200, 60, 50, 200, 330, 50]);
  const rub = line([380, 200, 50, 900, 200, 50], { brush: "erase" });
  const other = line([900, 0, 50, 900, 400, 50]);
  assert.deepEqual(drawingAt(ink.strokes(), 210, 200, 40), [face, nose, rub]);
  assert.deepEqual(drawingAt(ink.strokes(), 905, 100, 40), [rub, other]);
  assert.deepEqual(drawingAt(ink.strokes(), 650, 100, 40), []);
});
