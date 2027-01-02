import test from "node:test";
import assert from "node:assert/strict";
import { makeRuntime } from "./mocks/claude-runtime.js";
import { ClaudeTransport } from "../src/sync/claude.js";
import { FileRoad, ROAD_PART_CHARS } from "../src/sync/file-road.js";
import { FileDoc, fileOps, putOp } from "../src/core/files.js";
import { sealedTransport } from "../src/sync/sealed.js";
import { roomKeyFrom } from "../src/core/lock.js";

const song = (chars) => "QUJD".repeat(Math.ceil(chars / 4)).slice(0, chars);
const trial = async (rt, more = {}) => ClaudeTransport.connect(rt.view(), { coalesceMs: 0, retryMs: 1, ...more });

test("a whole song goes in a few big pieces side by side, not a hundred small ones after each other", async () => {
  const rt = makeRuntime();
  const t = await trial(rt);
  rt.writeDelayMs = 60;
  const data = song(3_360_000); // an mp3 of 2.5 MB, the owner's own of 25 December: 112 pieces before
  const from = Date.now();
  await t.files.put("take-1", { type: "audio/mpeg", data });
  const took = Date.now() - from;
  const docs = [...rt.store.keys()].filter((p) => p.startsWith("files/"));
  assert.ok(docs.length <= 15 + 1, docs.length + " documents");
  assert.ok(took < 60 * 7, `side by side: ${took} ms for ${docs.length} writes of 60 ms`);
  assert.deepEqual(await t.files.get("take-1"), { type: "audio/mpeg", data });
  assert.equal(await t.files.has("take-1"), true);
});

test("a file is there only once all of it is: its head goes last, and one cut short is simply sent again", async () => {
  const rt = makeRuntime();
  const t = await trial(rt);
  const data = song(ROAD_PART_CHARS * 3);
  let let2 = 2;
  const road = new FileRoad({
    write: async (key, i, body) => { if (i !== null && let2-- <= 0) throw { code: "invalid_argument" }; return t.files.driver.write(key, i, body); },
    read: (key, i) => t.files.driver.read(key, i),
  }, { waitMs: 1 });
  const done = new Set();
  await assert.rejects(road.put("cut", { type: "audio/mpeg", data }, { done, onPart: (i) => done.add(i) }));
  assert.equal(await t.files.has("cut"), false, "nobody is told of half a file");
  assert.equal(await t.files.get("cut"), null);
  assert.equal(done.size, 2);
  const before = rt.writes;
  await t.files.put("cut", { type: "audio/mpeg", data }, { done });
  assert.equal(rt.writes - before, 1 + 1, "only the piece that was missing, and the head");
  assert.equal((await t.files.get("cut")).data, data);
});

test("the same file for another room is there already: nothing goes twice", async () => {
  const rt = makeRuntime();
  const a = await trial(rt);
  await a.files.put("take-2", { type: "audio/mp4", data: song(500_000) });
  const before = rt.writes;
  const b = await trial(rt);
  await b.files.put("take-2", { type: "audio/mp4", data: song(500_000) });
  assert.equal(rt.writes, before);
  assert.deepEqual(await b.files.head("take-2").then((h) => [h.type, h.size]), ["audio/mp4", 500_000]);
});

test("a store that is busy for a moment is waited for; one that is full is told", async () => {
  const rt = makeRuntime();
  const t = await trial(rt);
  t.files.waitMs = 1;
  rt.failWrites = 3;
  await t.files.put("busy", { type: "audio/mpeg", data: song(600_000) });
  assert.equal(await t.files.has("busy"), true);
  rt.full = true;
  await assert.rejects(t.files.put("late", { type: "audio/mpeg", data: song(10) }), (e) => e.code === "quota_exceeded");
  assert.equal(t.full, true, "the app can say so");
});

test("a room's record holds only the file's name: a friend's screen has the room at once and fetches the sound when it is wanted", async () => {
  const rt = makeRuntime();
  const t = await trial(rt);
  await t.createRoom({ id: "r1", kind: "creative-song", name: "노래" });
  await t.files.put("take-3", { type: "audio/mpeg", data: song(900_000) });
  const doc = new FileDoc();
  let n = 0;
  const op = putOp({ next: () => ++n + "@a" }, { name: "take-3", type: "audio/mpeg", size: 900_000, by: "m1" });
  assert.ok(JSON.stringify(op).length < 300);
  assert.equal(doc.apply(op), "applied");
  assert.equal(doc.apply(op), "dup");
  assert.equal(doc.namedProgress("take-3"), 1, "whole");
  assert.equal(doc.named("take-3"), null, "not in hand");
  assert.equal(await doc.bring("take-3"), null, "no road to it here");
  doc.reach = (name) => t.files.get(name);
  const [one, two] = await Promise.all([doc.bring("take-3"), doc.bring("take-3")]);
  assert.equal(one.data.length, 900_000);
  assert.equal(one, two, "asked for once");
  assert.equal(await doc.bring("nothing"), null);
});

test("a file that came in pieces before is still read, and what is no file is set aside", async () => {
  const doc = new FileDoc();
  let n = 0;
  const clock = { next: () => ++n + "@a" };
  doc.applyAll(fileOps(clock, { type: "audio/adpcm", data: song(90_000), by: "m1", name: "old" }).ops);
  assert.equal((await doc.bring("old")).data.length, 90_000);
  assert.equal(doc.apply({ t: "fput", id: "9@a", name: "", type: "audio/mpeg", size: 5, by: "m1" }), "unknown");
  assert.equal(doc.apply({ t: "fput", id: "10@a", name: "x", type: "text/html", size: 5, by: "m1" }), "unknown");
  assert.equal(doc.apply({ t: "fput", id: "11@a", name: "x", type: "audio/mpeg", size: 0, by: "m1" }), "unknown");
});

test("a room with a password keeps its files sealed, under its own name", async () => {
  const rt = makeRuntime();
  const t = await trial(rt);
  const key = await roomKeyFrom("비밀번호1", "r2");
  const locked = sealedTransport(t, "r2", key);
  const data = song(300_000);
  await locked.files.put("take-4", { type: "audio/mpeg", data });
  assert.equal(await t.files.has("take-4"), false, "not in the open");
  const all = [...rt.store].filter(([p]) => p.startsWith("files/")).map(([, v]) => JSON.stringify(v)).join("");
  assert.ok(!all.includes("QUJDQUJDQUJD"), "nothing of it can be read");
  assert.deepEqual(await locked.files.get("take-4"), { type: "audio/mpeg", data });
  assert.equal(await locked.files.has("take-4"), true);
});
