import test from "node:test";
import assert from "node:assert/strict";
import { Clock } from "../src/core/crdt.js";
import { InkDoc, invertInkOps } from "../src/core/ink.js";
import { picOps, movePicOps, dropPicOps } from "../src/core/paper-pics.js";

const DATA = "data:image/jpeg;base64,AAAA";
const make = () => {
  const ink = new InkDoc();
  const clock = new Clock("aaaaaa");
  const made = picOps(clock, ink, { src: DATA, file: "b72572o5e6x2l1h5e3y6i", w: 400, h: 300, x: 0, y: 30, s: 1200, ch: "1@bbbbbb", by: "m1" });
  ink.applyAll(made.ops);
  return { ink, clock, made };
};

test("a photo on a paper: put down, moved and made larger, taken off; each step undone and done again", () => {
  const { ink, clock, made } = make();
  assert.equal(ink.pics().length, 1);
  assert.deepEqual([ink.pics()[0].x, ink.pics()[0].s, ink.pics()[0].ch], [0, 1200, "1@bbbbbb"]);
  assert.equal(ink.strokes().length, 0, "it is no stroke");
  const moved = movePicOps(clock, ink, made.id, { x: 200, y: 500, s: 900, ch: null });
  ink.applyAll(moved.ops);
  const at = () => { const p = ink.pics()[0]; return p && [p.x, p.y, p.s, p.ch]; };
  assert.deepEqual(at(), [200, 500, 900, null]);
  ink.applyAll(invertInkOps(ink, clock, moved.atoms, "undo"));
  assert.deepEqual(at(), [0, 30, 1200, "1@bbbbbb"]);
  ink.applyAll(invertInkOps(ink, clock, moved.atoms, "redo"));
  assert.deepEqual(at(), [200, 500, 900, null]);
  const gone = dropPicOps(clock, ink, made.id);
  ink.applyAll(gone.ops);
  assert.equal(at(), undefined);
  ink.applyAll(invertInkOps(ink, clock, gone.atoms, "undo"));
  assert.deepEqual(at(), [200, 500, 900, null]);
  ink.applyAll(invertInkOps(ink, clock, made.atoms, "undo"));
  assert.equal(at(), undefined);
});

test("a photo on a paper: the same whatever order its ops come in, twice too; nonsense is set aside", () => {
  const { ink, clock, made } = make();
  const a = movePicOps(clock, ink, made.id, { x: 100, y: 1, s: 800, ch: null });
  ink.applyAll(a.ops);
  const b = movePicOps(clock, ink, made.id, { x: 300, y: 2, s: 700, ch: null });
  ink.applyAll(b.ops);
  const other = new InkDoc();
  other.applyAll([...b.ops, ...a.ops, ...made.ops, ...b.ops]);
  assert.deepEqual(other.pics(), ink.pics());
  assert.equal(other.apply({ ...made.ops[0], id: "99@cccccc", src: "javascript:1" }), "unknown");
  assert.equal(other.apply({ ...made.ops[0], id: "98@cccccc", s: 0 }), "unknown");
});
