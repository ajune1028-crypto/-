import test from "node:test";
import assert from "node:assert/strict";
import { writingFacts, boardFacts, drawFacts, animFacts, factsText, validFacts } from "../src/core/room-facts.js";

test("a writing room in numbers: letters without the spaces, days that have words, what is hidden in them", () => {
  const f = writingFacts([{ text: "오늘 바다\n좋다", photos: 1, sounds: 0 }, { text: " \n", photos: 0, sounds: 0 }, { text: "또 가자!", photos: 1, sounds: 2 }]);
  assert.deepEqual(f, { days: 2, chars: 10, photos: 2, sounds: 2 });
  assert.deepEqual(factsText("daily-text", f), ["10자", "2일", "사진 2", "녹음 2"]);
  assert.deepEqual(factsText("daily-text", { days: 1, chars: 1240, photos: 0, sounds: 0 }), ["1,240자"], "one day is not worth saying");
});

test("each kind says what one would ask of it; nothing in it, it says so; nothing known, nothing said", () => {
  assert.deepEqual(factsText("creative-song", { songs: 2, ms: 84000 }), ["녹음 2", "1:24"]);
  const board = { items: () => [{ kind: "song" }, { kind: "photo" }, { kind: "photo" }, { kind: "note" }] };
  assert.deepEqual(factsText("creative-board", boardFacts(board, 31)), ["녹음 1", "사진 2", "글 1", "그림 31"]);
  assert.deepEqual(factsText("creative-draw", drawFacts(3, 218)), ["선 218", "레이어 3"]);
  assert.deepEqual(factsText("creative-anim", animFacts(12, 12)), ["12장", "1초에 12장"]);
  assert.deepEqual(factsText("creative-board", boardFacts({ items: () => [] })), ["비어 있음"]);
  assert.deepEqual(factsText("creative-song", null), []);
});

test("facts read back from the device are only known names and whole numbers", () => {
  assert.equal(validFacts("x"), null);
  assert.equal(validFacts({ songs: "2", other: 3 }), null);
  assert.deepEqual(validFacts({ songs: 2, ms: 1.5, other: 3 }), { songs: 2 });
});
