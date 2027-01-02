import test from "node:test";
import assert from "node:assert/strict";
import { Clock } from "../src/core/crdt.js";
import { SongDoc, sourceOp, missingOriginal, sameLength } from "../src/core/song.js";

// The owner, 4 December: "이거 그 올리면 누구나 볼 수 있게끔 해달라고 이 방에" - a recording put into a room
// whose original never reached it (the device that put it in kept nothing and never came back) gets
// its original from whoever still has the file: the same file put in again finds that sound.

function room() {
  const song = new SongDoc();
  const clock = new Clock("a");
  const add = (fields) => {
    const op = sourceOp(clock, song, { notes: [], peaks: "", by: "m1", at: 1, ...fields });
    song.apply(op);
    return op;
  };
  return { song, add };
}

test("sameLength: the same recording read again, not another one", () => {
  assert.equal(sameLength(9535, 9535), true);
  assert.equal(sameLength(9535, 9800), true, "a decoder's few hundred ms of padding");
  assert.equal(sameLength(9535, 10100), false);
  assert.equal(sameLength(180000, 184000), true, "3% of a long take");
  assert.equal(sameLength(180000, 190000), false);
  assert.equal(sameLength(0, 0), false, "nothing is no recording");
});

test("missingOriginal: the sound of that name and length whose original is nowhere", () => {
  const { song, add } = room();
  const lost = add({ duration: 9.535, blob: "b3o011m622738052f3m38", name: "음성 250501_091338.m4a" });
  const kept = add({ duration: 13.865, blob: "b4l5e5p685t1h713i6w56", name: "내가 만든 노노노라.m4a" });
  const has = (key) => key === kept.blob;
  assert.equal(missingOriginal(song, { name: "음성 250501_091338.m4a", ms: 9600 }, has)?.id, lost.id);
  // The original is there already: a new clip, as before.
  assert.equal(missingOriginal(song, { name: "내가 만든 노노노라.m4a", ms: 13865 }, has), null);
  // Another length or another name is another recording.
  assert.equal(missingOriginal(song, { name: "음성 250501_091338.m4a", ms: 20000 }, has), null);
  assert.equal(missingOriginal(song, { name: "음성 250502_101010.m4a", ms: 9535 }, has), null);
  // A sound with no key of its own (a joined one made where nothing was kept) cannot take one.
  add({ duration: 4, name: "이은 소리" });
  assert.equal(missingOriginal(song, { name: "이은 소리", ms: 4000 }, () => false), null);
});

test("missingOriginal: of two lost sounds of one file, the first put in", () => {
  const { song, add } = room();
  const first = add({ duration: 5, blob: "bfirst000000000000000", name: "a.m4a" });
  add({ duration: 5, blob: "bsecond00000000000000", name: "a.m4a" });
  assert.equal(missingOriginal(song, { name: "a.m4a", ms: 5000 }, () => false)?.id, first.id);
});

test("lostAmong: any list of sounds (a whiteboard's song cards) gives the lost one of that name and length, the first put in", async () => {
  const { lostAmong } = await import("../src/core/song.js");
  const cards = [
    { id: "3@a", blob: "bkept", name: "내가 만든 노래.m4a", dur: 8000 },
    { id: "5@a", blob: "blost2", name: "내가 만든 노래.m4a", dur: 8000 },
    { id: "4@a", blob: "blost1", name: "내가 만든 노래.m4a", dur: 8100 },
    { id: "6@a", name: "내가 만든 노래.m4a", dur: 8000 },
  ];
  const has = (key) => key === "bkept";
  assert.equal(lostAmong(cards, { name: "내가 만든 노래.m4a", ms: 8050 }, has)?.blob, "blost1");
  assert.equal(lostAmong(cards, { name: "다른 노래.m4a", ms: 8000 }, has), null);
  assert.equal(lostAmong(cards, { name: "내가 만든 노래.m4a", ms: 30000 }, has), null, "another length is another recording");
  assert.equal(lostAmong([], { name: "x", ms: 1 }, has), null);
});
