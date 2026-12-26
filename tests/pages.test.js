import { test } from "node:test";
import assert from "node:assert/strict";
import { keyBetween, isPageKey, pagesOf, measures, paperOf, firstWords, FIRST_PAGE, MARGIN, pageOps } from "../src/core/pages.js";
import { Clock } from "../src/core/crdt.js";
import { RoomState } from "../src/core/room.js";

test("a paper's key: after the last, before the first, and between any two, however often", () => {
  assert.equal(keyBetween(), FIRST_PAGE);
  let last = FIRST_PAGE;
  for (let i = 0; i < 400; i++) {
    const next = keyBetween(last);
    assert.ok(next > last && isPageKey(next), `${last} → ${next}`);
    last = next;
  }
  assert.ok(last.length < 30, "after four hundred papers a key is still short: " + last);
  let a = "i";
  let b = "j";
  for (let i = 0; i < 120; i++) {
    const m = keyBetween(a, b);
    assert.ok(a < m && m < b && isPageKey(m), `${a} < ${m} < ${b}`);
    if (i % 2) a = m;
    else b = m;
  }
  assert.ok(keyBetween("", "i") < "i");
});

test("a note's papers: those put down and those written on, in order, without those taken away; never none", () => {
  const room = new RoomState();
  const clock = new Clock("a");
  assert.deepEqual(pagesOf([]), [FIRST_PAGE]);
  room.applyAll([...pageOps(clock, "i"), ...pageOps(clock, "k", { run: true }), ...pageOps(clock, "j")]);
  const facts = () => ["i", "j", "k"].map((k) => ["pg:" + k, room.meta("pg:" + k)]);
  assert.deepEqual(pagesOf(facts()), ["i", "j", "k"]);
  assert.deepEqual(room.meta("pg:k"), { run: true });
  room.applyAll(pageOps(clock, "j", null));
  assert.deepEqual(pagesOf(facts(), ["j", "r"]), ["i", "k", "r"], "one taken away stays away though its sheet is still kept");
});

test("a paper holds whole lines only, fewer of them the larger the letters; a long one has no end", () => {
  const small = measures({ kind: "a4", letters: "s" });
  const large = measures({ kind: "a4", letters: "xl" });
  assert.ok(small.lines > large.lines);
  for (const m of [small, large, measures({ kind: "note" }), measures({ kind: "square", letters: "l" })]) {
    assert.ok(MARGIN.top + m.room + MARGIN.foot <= m.h + 1e-6);
    assert.ok(m.h - MARGIN.top - m.room - MARGIN.foot < m.line, "no whole line is left out");
  }
  assert.ok(Math.abs(measures({ kind: "a4" }).h / measures({ kind: "a4" }).w - Math.SQRT2) < 0.001);
  assert.equal(measures({ kind: "long" }).h, null);
  assert.deepEqual(paperOf({ kind: "b9", letters: 3 }), { kind: "a4", letters: "m", rule: "plain" });
});

test("a note is called by its first words, whatever stands before them", () => {
  assert.equal(firstWords(["\n\n  □ 우유  사기\n빵"]), "우유 사기");
  assert.equal(firstWords(["", "둘째 장의 첫 줄"]), "둘째 장의 첫 줄");
  assert.equal(firstWords(["  \n"]), "");
});
