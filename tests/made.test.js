// What was made in a room, piece by piece (src/core/made.js).
import test from "node:test";
import assert from "node:assert/strict";
import { madeIn, writtenBy, drawnTogether } from "../src/core/made.js";
import { Sheet, Clock } from "../src/core/crdt.js";
import { BoardDoc, addItemOps, setItemOps } from "../src/core/board.js";
import { InkDoc, strokeOps } from "../src/core/ink.js";

const at = (day, h = 12) => Date.parse(`${day}T${String(h).padStart(2, "0")}:00:00`);

test("what one person wrote in a row is one piece; another's line between is theirs; a word put in by another is not", () => {
  const chars = [];
  const put = (by, text) => { for (const v of text) chars.push({ id: chars.length + 1 + "@" + by, v, by, at: 1000 + chars.length }); };
  put("m1", "숙소 먼저\n표는 다음 주\n"); put("m2", "나는 기차\n"); put("m1", "좋아 "); put("m2", "!"); put("m1", "그럼 내가 살게");
  assert.deepEqual(writtenBy(chars).map((w) => [w.by, w.text]), [["m1", "숙소 먼저\n표는 다음 주"], ["m2", "나는 기차"], ["m1", "좋아 !그럼 내가 살게"]]);
});

test("a board: words, photos and recordings by the day they were put there; lines drawn near one another in a day are one drawing", () => {
  const board = new BoardDoc();
  const ink = new InkDoc();
  const clock = new Clock("m1");
  const put = (doc, made) => { for (const op of made.ops) assert.equal(doc.apply(op), "applied"); return made.id; };
  const src = "data:image/png;base64,AAAA";
  put(board, addItemOps(clock, board, { kind: "note", x: 0, y: 0, data: { text: "바다 보러 갈까?" }, by: "m1", at: at("2027-01-01") }));
  const p = put(board, addItemOps(clock, board, { kind: "photo", x: 0, y: 0, data: { src, w: 400, h: 200 }, by: "m2", at: at("2027-01-02") }));
  put(board, setItemOps(clock, board, p, { turn: 150, cut: [0, 0, 500, 1000] }));
  const line = (x, y, day) => put(ink, strokeOps(clock, ink, { color: "black", width: 2, pts: [x, y, 50, x + 200, y + 100, 50], by: "m1", at: at(day) }));
  line(0, 0, "2027-01-02"); line(300, 50, "2027-01-02"); line(9000, 9000, "2027-01-02"); line(0, 0, "2026-12-30");
  const got = madeIn("creative-board", (n) => ({ board, "k:board": ink })[n] || null);
  assert.deepEqual(got.map((g) => [g.day, g.k, g.by]), [
    ["2027-01-02", "ink", "m1"], ["2027-01-02", "ink", "m1"], ["2027-01-02", "photo", "m2"], ["2027-01-01", "words", "m1"], ["2026-12-30", "ink", "m1"],
  ]);
  assert.deepEqual(got.filter((g) => g.k === "ink").map((g) => g.strokes.length).sort(), [1, 1, 2]);
  const photo = got.find((g) => g.k === "photo");
  assert.deepEqual([photo.turn, photo.cut], [150, [0, 0, 500, 1000]], "as it is seen there");
});

test("what has not been read is left out, and an empty room has nothing", () => {
  for (const kind of ["daily-text", "creative-board", "creative-song", "creative-draw", "creative-anim"]) assert.deepEqual(madeIn(kind, () => null, { days: ["2027-01-01"] }), []);
  assert.deepEqual(drawnTogether([], 10), []);
});
