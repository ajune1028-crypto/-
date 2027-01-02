import test from "node:test";
import assert from "node:assert/strict";
import { Sheet, Clock } from "../src/core/crdt.js";
import { spliceOps, attachOps, detachOps, invertOps } from "../src/core/edit.js";
import { rng, shuffle } from "./helpers.js";

const PHOTO = "data:image/jpeg;base64," + "A".repeat(200);

function typed(text) {
  const sheet = new Sheet();
  const clock = new Clock("a");
  const ops = spliceOps(sheet, clock, { by: "m1", now: 1 }, [], 0, 0, text, false).ops;
  for (const op of ops) sheet.apply(op);
  return { sheet, clock, ops };
}

test("a photo hidden in words: kept on the words it was put on, removable, the same in any order", () => {
  const { sheet, clock, ops } = typed("바다 갔던 날");
  const ids = sheet.ids();
  const att = attachOps(sheet, clock, { ch: ids[0], to: ids[1], data: PHOTO, w: 320, h: 240, by: "m1", at: 5 });
  for (const op of att.ops) sheet.apply(op);
  assert.deepEqual(sheet.attachments().map((a) => [a.ch, a.to, a.w, a.h, a.data.length]), [[ids[0], ids[1], 320, 240, PHOTO.length]]);
  const gone = detachOps(sheet, clock, att.ops[0].id);
  for (const op of gone.ops) sheet.apply(op);
  assert.equal(sheet.attachments().length, 0);
  // Another device gets everything shuffled: the photo waits for its letters, the removal for the photo.
  for (const seed of [1, 2, 3]) {
    const other = new Sheet();
    for (const op of shuffle(rng(seed), [...ops, ...att.ops])) other.apply(op);
    assert.equal(other.attachments().length, 1, "seed " + seed);
    const late = new Sheet();
    for (const op of shuffle(rng(seed), [...ops, ...att.ops, ...gone.ops])) late.apply(op);
    assert.equal(late.attachments().length, 0, "removed, seed " + seed);
  }
});

test("only small image data is taken", () => {
  const { sheet, clock } = typed("가나");
  const ids = sheet.ids();
  const bad = [
    { data: "javascript:alert(1)", w: 10, h: 10 },
    { data: "data:image/jpeg;base64," + "A".repeat(50000), w: 10, h: 10 },
    { data: PHOTO, w: 0, h: 10 },
  ];
  for (const b of bad) {
    const op = attachOps(sheet, clock, { ch: ids[0], to: ids[1], by: "m1", ...b }).ops[0];
    assert.equal(sheet.apply(op), "unknown");
  }
  assert.equal(sheet.attachments().length, 0);
});

// The owner (3 December): "사진 있던 텍스트를… 지우면 안 지워지는데 사진이… 만약 그거를 지운다면을 생각해 봐": a photo
// lives in its words. Some of them deleted, it stays on what is left; it goes only with the last of
// them, and comes back with them.
test("a photo stays on what is left of its words; it goes only with its last letter, and comes back with it", () => {
  const { sheet, clock } = typed("우리 바다 갔던 날");
  const ids = sheet.ids();
  const meta = { by: "m1", now: 2 };
  const apply = (ops) => { for (const op of ops) sheet.apply(op); };
  apply(attachOps(sheet, clock, { ch: ids[3], to: ids[4], data: PHOTO, w: 3, h: 2, by: "m1" }).ops);
  const photo = () => sheet.attachments()[0];
  assert.deepEqual(sheet.spanOf(photo()), [3, 4], "바다");
  // 다 deleted: 바 keeps it.
  const lastGone = spliceOps(sheet, clock, meta, sheet.ids(), 4, 1, "", false);
  apply(lastGone.ops);
  assert.deepEqual(sheet.spanOf(photo()), [3, 3], "on 바");
  // 바 deleted too: nothing is left of it.
  const firstGone = spliceOps(sheet, clock, meta, sheet.ids(), 3, 1, "", false);
  apply(firstGone.ops);
  assert.equal(sheet.spanOf(photo()), null, "gone with its last letter");
  assert.deepEqual(sheet.lettersIn(photo()), [ids[3], ids[4]], "its letters, hidden ones too");
  // Its letters back: it is there again.
  apply(invertOps(sheet, clock, firstGone.atoms, "undo"));
  assert.deepEqual(sheet.spanOf(photo()), [3, 3]);
  apply(invertOps(sheet, clock, lastGone.atoms, "undo"));
  assert.deepEqual(sheet.spanOf(photo()), [3, 4]);
  // Only its first letter deleted: the rest keep it.
  const headGone = spliceOps(sheet, clock, meta, sheet.ids(), 3, 1, "", false);
  apply(headGone.ops);
  assert.deepEqual(sheet.spanOf(photo()), [3, 3], "on 다");
  apply(invertOps(sheet, clock, headGone.atoms, "undo"));
  // A letter typed between its letters is in it.
  apply(spliceOps(sheet, clock, meta, sheet.ids(), 4, 0, "닷", false).ops);
  assert.equal(sheet.text(), "우리 바닷다 갔던 날");
  assert.deepEqual(sheet.spanOf(photo()), [3, 5]);
  // Any range (표시, 잠금) reads the same way; one never put down has no span.
  assert.equal(sheet.spanOf({ ch: "9.zz", to: ids[4] }), null);
});
