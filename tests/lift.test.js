import test from "node:test";
import assert from "node:assert/strict";
import { Clock, Sheet, ROOT } from "../src/core/crdt.js";
import { liftText, placeTextOps, attachOps, rangeOps, invertOps } from "../src/core/edit.js";
import { UndoStack } from "../src/core/undo.js";

const PIC = "data:image/jpeg;base64,/9j/AAAA";
const write = (sheet, clock, text, by) => {
  const made = placeTextOps(sheet, clock, { text }, { after: sheet.ids().at(-1) || ROOT, by, at: 1000 });
  for (const op of made.ops) sheet.apply(op);
  return made.ids;
};

test("words taken along keep their highlighting and what is hidden in them, and are mine where I put them", () => {
  const a = new Sheet("a"), ca = new Clock("aa");
  const ids = write(a, ca, "바다 보러 가자", "m1");
  for (const op of attachOps(a, ca, { ch: ids[0], to: ids[1], data: PIC, w: 4, h: 3, by: "m1" }).ops) a.apply(op);
  for (const op of rangeOps(a, ca, "mark", { ch: ids[3], to: ids[4], c: "yellow", by: "m1" }).ops) a.apply(op);
  const item = liftText(a, ids);
  assert.equal(item.text, "바다 보러 가자");
  assert.deepEqual(item.marks, [[3, 4, "yellow"]]);
  assert.equal(item.atts.length, 1);
  assert.deepEqual(item.atts[0].slice(0, 2), [0, 1]);
  // Only a part: what does not lie wholly on it stays behind.
  assert.equal(liftText(a, ids.slice(1)).atts, undefined);

  const b = new Sheet("b"), cb = new Clock("bb");
  const there = write(b, cb, "내일", "m2");
  const put = placeTextOps(b, cb, JSON.parse(JSON.stringify(item)), { after: there[1], by: "m9" });
  for (const op of put.ops) b.apply(op);
  assert.equal(b.text(), "내일바다 보러 가자");
  assert.equal(b.attachments().length, 1);
  assert.equal(b.attachments()[0].data, PIC);
  assert.equal(b.marks().length, 1);
  assert.ok(put.ids.every((id) => b.get(id).by === "m9"));
  // One step back takes all of it away again; what was there stays.
  for (const op of invertOps(b, cb, put.atoms, "undo")) b.apply(op);
  assert.equal(b.text(), "내일");
  assert.equal(b.attachments().filter((x) => b.spanOf(x)).length, 0);
  assert.equal(a.text(), "바다 보러 가자");
});

test("an emoji goes along whole", () => {
  const a = new Sheet("a"), ca = new Clock("aa");
  const ids = write(a, ca, "좋아 🌊!", "m1");
  assert.equal(a.text(), "좋아 🌊!");
  assert.equal(liftText(a, ids).text, "좋아 🌊!");
});

test("many things put in at once are one step back", () => {
  const u = new UndoStack(100, 0);
  u.record([1], { now: 0 });
  const done = u.together();
  u.record([2], { now: 1 });
  u.record([3], { now: 2 });
  done();
  u.record([4], { now: 3 });
  assert.deepEqual(u.undo(), [4]);
  assert.deepEqual(u.undo(), [2, 3]);
  assert.deepEqual(u.undo(), [1]);
});
