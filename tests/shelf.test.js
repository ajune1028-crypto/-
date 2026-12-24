import test from "node:test";
import assert from "node:assert/strict";
import { SoundShelf } from "../src/audio/shelf.js";

/** A sound of so many samples; what each key reads as is given, and every read is counted. */
const sound = (length) => ({ length });
function shelfOf(have, options = {}) {
  const w = { reads: [], open: 0, most: 0, changed: [], signs: {}, now: 0, hold: null };
  const shelf = new SoundShelf({
    read: async (key) => {
      w.reads.push(key);
      w.open++;
      w.most = Math.max(w.most, w.open);
      if (w.hold) await w.hold;
      await new Promise((r) => setTimeout(r, 1));
      w.open--;
      if (have[key] === "broken") throw new Error("broken");
      return have[key] || null;
    },
    sign: (key) => w.signs[key] || "",
    changed: (key) => w.changed.push(key),
    now: () => w.now,
    rest: 0,
    ...options,
  });
  return { shelf, w };
}
const settled = async (shelf) => { while (shelf.busy) await new Promise((r) => setTimeout(r, 1)); };

test("a sound is read once, however many ask for it at the same time, and is in hand from then on", async () => {
  const { shelf, w } = shelfOf({ a: sound(10) });
  assert.equal(shelf.get("a"), null, "looking never waits");
  assert.equal(shelf.state("a"), "");
  const both = Promise.all([shelf.load("a"), shelf.load("a")]);
  assert.equal(shelf.state("a"), "reading");
  const [one, two] = await both;
  assert.equal(one, two);
  assert.equal(shelf.get("a"), one);
  assert.equal(shelf.state("a"), "here");
  assert.deepEqual(w.reads, ["a"]);
  assert.deepEqual(w.changed, ["a"], "whoever shows it is told once");
});

test("asked for while it plays, a sound begins to be read by itself, and one that is nowhere is not read over and over", async () => {
  const have = {};
  const { shelf, w } = shelfOf(have);
  assert.equal(shelf.ask("lost"), null);
  await settled(shelf);
  for (let i = 0; i < 50; i++) assert.equal(shelf.ask("lost"), null);
  assert.deepEqual(w.reads, ["lost"], "fifty looks, one read");
  assert.equal(shelf.state("lost"), "none");
  // More of it has come to the room since: worth another look at once.
  have.lost = sound(5);
  w.signs.lost = "whole";
  assert.equal(shelf.ask("lost"), null);
  await settled(shelf);
  assert.equal(shelf.ask("lost"), have.lost);
});

test("one that was nowhere is looked for again after a while even when nothing says it came", async () => {
  const have = {};
  const { shelf, w } = shelfOf(have, { again: 4000 });
  await shelf.load("a");
  assert.equal(shelf.nowhere("a"), true);
  have.a = sound(3);
  w.now = 3900;
  assert.equal(shelf.ask("a"), null);
  await settled(shelf);
  assert.deepEqual(w.reads, ["a"], "not yet");
  w.now = 4100;
  shelf.ask("a");
  await settled(shelf);
  assert.equal(shelf.get("a"), have.a);
});

test("a read that breaks is the same as finding nothing: nobody waits on it for ever", async () => {
  const { shelf } = shelfOf({ a: "broken" });
  assert.equal(await shelf.load("a"), null);
  assert.equal(shelf.state("a"), "none");
});

test("what may be played soon is read ahead one after another, never all at once", async () => {
  const { shelf, w } = shelfOf({ a: sound(1), b: sound(1), c: sound(1), d: sound(1) });
  shelf.ahead(["a", "b", "c", "a", null, "d"]);
  await settled(shelf);
  assert.deepEqual(w.reads, ["a", "b", "c", "d"], "in the order given, each once");
  assert.equal(w.most, 1, "one at a time");
});

test("asking for one that is not in hand does not wait for those being read ahead", async () => {
  let go;
  const { shelf, w } = shelfOf({ a: sound(1), b: sound(1), c: sound(1) });
  w.hold = new Promise((r) => { go = r; });
  shelf.ahead(["a", "b"]);
  await new Promise((r) => setTimeout(r, 1));
  const c = shelf.load("c");
  await Promise.resolve();
  assert.deepEqual(w.reads, ["a", "c"]);
  go();
  w.hold = null;
  assert.ok(await c);
});

test("only so much sound is held: what was used longest ago goes first, never what is coming up", async () => {
  const have = {};
  for (const k of "abcdefgh") have[k] = sound(100);
  const { shelf, w } = shelfOf(have, { most: 300 });
  shelf.ahead([..."abcdefgh"]);
  await settled(shelf);
  assert.ok(shelf.held <= 400, "reading ahead stops when enough is held: " + shelf.held);
  assert.ok(w.reads.length < 8, "the far end is left for later: " + w.reads);
  // The song goes on: what has gone by makes room for what comes.
  shelf.ahead([..."efgh"]);
  await settled(shelf);
  for (const k of "efg") assert.ok(shelf.get(k), k + " is in hand");
  assert.equal(shelf.get("a"), null, "the first is let go");
  assert.ok(shelf.held <= 400, String(shelf.held));
  // One asked for by itself is always read, whatever is held.
  assert.ok(await shelf.load("a"));
});

test("a sound just made here is put on the shelf, and put again it counts once", () => {
  const { shelf, w } = shelfOf({});
  const s = sound(50);
  shelf.put("a", s);
  shelf.put("a", s);
  assert.equal(shelf.get("a"), s);
  assert.equal(shelf.held, 50);
  assert.deepEqual(w.reads, []);
});

test("soon: waits until they are here, but not for one known to be nowhere, and never longer than said", async () => {
  let go;
  const { shelf, w } = shelfOf({ a: sound(1), slow: sound(1) });
  await shelf.load("lost");
  w.reads.length = 0;
  assert.deepEqual(await shelf.soon(["a", "lost", "a"], 1000), ["lost"], "what is not here is told");
  assert.deepEqual(w.reads, ["a"], "the lost one was not looked for again");
  w.hold = new Promise((r) => { go = r; });
  const t0 = performance.now();
  assert.deepEqual(await shelf.soon(["slow"], 30), ["slow"]);
  assert.ok(performance.now() - t0 < 300);
  go();
  w.hold = null;
  assert.ok(await shelf.load("slow"), "it goes on being read");
});

test("closed (the room is left): nothing more is read and nothing is told", async () => {
  const { shelf, w } = shelfOf({ a: sound(1), b: sound(1) });
  shelf.ahead(["a", "b"]);
  shelf.close();
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(w.reads.length <= 1, String(w.reads));
  assert.deepEqual(w.changed, []);
  assert.equal(shelf.get("a"), null);
});
