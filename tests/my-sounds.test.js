import { test } from "node:test";
import assert from "node:assert/strict";
import { MySounds, cardOp, partOps, goneOp, cutParts, SOUND_PART_CHARS, MAX_SOUND_PARTS } from "../src/core/my-sounds.js";

const sealed = (s) => "v1." + Buffer.from(s).toString("base64");

test("a take's card and its parts come together in any order, any number of times", () => {
  const ops = [
    cardOp("b1", sealed("card one"), { at: 10, dev: "d1" }),
    ...partOps("b1", [sealed("p0"), sealed("p1"), sealed("p2")]),
  ];
  const orders = [ops, [...ops].reverse(), [ops[2], ops[0], ops[3], ops[1], ops[2], ops[0]]];
  const seen = orders.map((list) => {
    const doc = new MySounds();
    doc.applyAll(list);
    return JSON.stringify({ list: doc.list(), whole: doc.whole("b1"), progress: doc.progress("b1") });
  });
  assert.equal(new Set(seen).size, 1, seen.join("\n"));
  const doc = new MySounds();
  doc.applyAll(ops);
  assert.deepEqual(doc.list().map((c) => c.k), ["b1"]);
  assert.deepEqual(doc.whole("b1"), [sealed("p0"), sealed("p1"), sealed("p2")]);
  assert.equal(doc.progress("b1"), 1);
});

test("a take's sound is whole only when every part is there; progress counts the parts", () => {
  const parts = partOps("b2", [sealed("a"), sealed("b"), sealed("c"), sealed("d")]);
  const doc = new MySounds();
  assert.equal(doc.progress("b2"), null);
  doc.applyAll([parts[0], parts[3]]);
  assert.equal(doc.whole("b2"), null);
  assert.equal(doc.progress("b2"), 0.5);
  doc.applyAll([parts[1], parts[2]]);
  assert.equal(doc.whole("b2").length, 4);
});

test("the newest card wins (a new name), and taking a take out of 비서 hides it everywhere until a newer card", () => {
  const doc = new MySounds();
  doc.applyAll([cardOp("b3", sealed("old"), { at: 5, dev: "d1" }), cardOp("b3", sealed("new"), { at: 9, dev: "d2" })]);
  assert.equal(doc.list()[0].sealed, sealed("new"));
  doc.apply(goneOp("b3", 12));
  assert.deepEqual(doc.list(), []);
  assert.equal(doc.isGone("b3"), true);
  // A card from before (a slow device) does not bring it back; one made later does.
  doc.apply(cardOp("b3", sealed("slow"), { at: 11, dev: "d3" }));
  assert.deepEqual(doc.list(), []);
  doc.apply(cardOp("b3", sealed("again"), { at: 20, dev: "d1" }));
  assert.equal(doc.list()[0].sealed, sealed("again"));
});

test("the list is newest first", () => {
  const doc = new MySounds();
  doc.applyAll([cardOp("ba", sealed("a"), { at: 1, dev: "d" }), cardOp("bc", sealed("c"), { at: 3, dev: "d" }), cardOp("bb", sealed("b"), { at: 2, dev: "d" })]);
  assert.deepEqual(doc.list().map((c) => c.k), ["bc", "bb", "ba"]);
});

test("ops that are not whole or not ours are set aside, never thrown on", () => {
  const doc = new MySounds();
  for (const bad of [null, 3, {}, { t: "sc", k: "B!", at: 1, dev: "d", sealed: sealed("x") }, { t: "sc", k: "b1", at: "1", dev: "d", sealed: sealed("x") },
    { t: "sc", k: "b1", at: 1, dev: "d", sealed: "plain" }, { t: "sp", k: "b1", i: 3, n: 3, sealed: sealed("x") }, { t: "sp", k: "b1", i: 0, n: MAX_SOUND_PARTS + 1, sealed: sealed("x") },
    { t: "sp", k: "b1", i: 0, n: 1, sealed: "v1." + "A".repeat(SOUND_PART_CHARS * 2) }, { t: "sx", k: "b1" }]) {
    assert.doesNotThrow(() => doc.apply(bad));
  }
  assert.deepEqual(doc.list(), []);
  assert.equal(doc.progress("b1"), null);
});

test("two devices that send the same take keep one sound: parts of another count are set aside", () => {
  const doc = new MySounds();
  doc.applyAll(partOps("b4", [sealed("1"), sealed("2")]));
  doc.applyAll(partOps("b4", [sealed("x"), sealed("y"), sealed("z")]));
  assert.equal(doc.whole("b4").length, 2);
});

test("cutParts cuts base64 text into parts no longer than the part size", () => {
  const text = "A".repeat(SOUND_PART_CHARS * 2 + 17);
  const parts = cutParts(text);
  assert.equal(parts.length, 3);
  assert.ok(parts.every((p) => p.length <= SOUND_PART_CHARS));
  assert.equal(parts.join(""), text);
  assert.deepEqual(cutParts(""), [""]);
});
