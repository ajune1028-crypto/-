import test from "node:test";
import assert from "node:assert/strict";
import { Clock } from "../src/core/crdt.js";
import { FileDoc, fileOps } from "../src/core/files.js";
import { encodeWav, decodeWav } from "../src/audio/wav.js";
import { encodeAdpcm } from "../src/audio/adpcm.js";
import { toBase64 } from "../src/core/b64.js";
import { Originals } from "../src/ui/originals.js";
import { holdSound } from "../src/ui/share-take.js";
import { FakeAudioContext } from "./mocks/audio-context.js";

const tone = (seconds, rate = 24000) => Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 220 * i) / rate));
const later = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const wavOf = (seconds) => ({ type: "audio/wav", data: encodeWav(tone(seconds), 24000).buffer });

/** A device's store: what it keeps, and how often it was asked and read. */
function storeOf(kept = {}, { silent = false } = {}) {
  const w = { asked: [], read: [], kept };
  w.has = async (key) => { w.asked.push(key); await later(1); return key in w.kept; };
  // `openMs`: how long whoever asks will wait for a store that may never answer.
  w.get = async (key, openMs = 2500) => { w.read.push(key); await later(silent ? openMs : 1); return silent ? null : w.kept[key] || null; };
  return w;
}
const roomWith = (sounds) => {
  const files = new FileDoc();
  const clock = new Clock("r" + Math.random().toString(36).slice(2, 6));
  for (const [name, seconds] of Object.entries(sounds)) files.applyAll(fileOps(clock, { type: "audio/adpcm", data: toBase64(encodeAdpcm(tone(seconds, 16000), 16000)), by: "m2", name }).ops);
  return files;
};
function originalsOf({ blobs = storeOf(), files = new FileDoc(), mine = null, session = null } = {}) {
  const changed = [];
  const app = { blobs, transport: {}, ...(mine ? { mySounds: { has: (k) => k in mine, sound: async (k) => mine[k] || null } } : {}) };
  const o = new Originals({ app, session, files: () => files, context: async () => new FakeAudioContext(), changed: (key) => changed.push(key) });
  return { o, app, blobs, files, changed };
}

test("whether this device keeps a recording is asked once and never by reading the file", async () => {
  const { o, blobs, changed } = originalsOf({ blobs: storeOf({ a: wavOf(1) }) });
  assert.equal(o.here("a"), false, "not known yet");
  o.here("a");
  o.here("b");
  await later(10);
  assert.equal(o.here("a"), true);
  assert.equal(o.here("b"), false);
  assert.equal(o.here(null), false);
  assert.deepEqual(blobs.asked, ["a", "b"]);
  assert.deepEqual(blobs.read, [], "no file was read");
  assert.deepEqual(changed.sort(), ["a", "b"], "the screen is told once the store has answered");
});

test("never called missing before this device's store has answered and the room's files are open", async () => {
  const files = new FileDoc();
  let open = null;
  const o = new Originals({ app: { blobs: storeOf({ a: wavOf(1) }) }, files: () => open, context: async () => new FakeAudioContext() });
  assert.deepEqual([o.missing("a"), o.missing("b")], [false, false], "the room's files are not open yet");
  await later(10);
  assert.equal(o.missing("b"), false, "still not open");
  open = files;
  assert.deepEqual([o.missing("a"), o.missing("b")], [false, true]);
  assert.equal(o.missing("c"), false, "not asked of the store yet");
  await later(10);
  assert.equal(o.missing("c"), true);
  assert.equal(o.missing(null), true, "a card from before recordings had a key of their own");
});

test("a recording can be heard from this device, the room once all of it is there, my place, or this page's hand; from nowhere else", async () => {
  const files = roomWith({ room: 0.5 });
  const half = fileOps(new Clock("h"), { type: "audio/adpcm", data: "A".repeat(90000), by: "m2", name: "half" }).ops;
  files.apply(half[0]);
  const { o } = originalsOf({ blobs: storeOf({ dev: wavOf(0.5) }), files, mine: { place: { samples: tone(0.5), rate: 24000 } } });
  o.here("dev");
  await later(10);
  assert.equal(o.kept("dev"), true);
  assert.equal(o.kept("room"), true);
  assert.equal(o.kept("half"), false, "part of it is not enough");
  assert.equal(o.kept("place"), true);
  assert.equal(o.kept("lost"), false);
  holdSound("orig-hand", { samples: tone(0.2), rate: 24000 });
  assert.equal(o.kept("orig-hand"), true);
  o.put("made", { length: 5 });
  assert.equal(o.kept("made"), true, "made here a moment ago");
});

test("read as a buffer to play, once, whichever place it is in", async () => {
  const files = roomWith({ room: 0.5 });
  const { o, blobs } = originalsOf({ blobs: storeOf({ dev: wavOf(1) }), files, mine: { place: { samples: tone(0.25, 16000), rate: 16000 } } });
  const [dev, room, place, lost] = await Promise.all(["dev", "room", "place", "lost"].map((k) => o.load(k)));
  assert.equal(dev.sampleRate, 24000);
  assert.ok(Math.abs(dev.duration - 1) < 0.01);
  assert.ok(Math.abs(room.duration - 0.5) < 0.01);
  assert.ok(Math.abs(place.duration - 0.25) < 0.01);
  assert.equal(lost, null);
  assert.equal(o.ask("dev"), dev, "in hand");
  assert.equal(blobs.read.filter((k) => k === "dev").length, 1);
});

test("one that is nowhere is heard as soon as the room has all of it", async () => {
  const files = new FileDoc();
  const { o } = originalsOf({ files });
  assert.equal(await o.load("late"), null);
  assert.equal(o.ask("late"), null);
  assert.equal(o.state("late"), "none");
  const ops = fileOps(new Clock("s"), { type: "audio/adpcm", data: toBase64(encodeAdpcm(tone(6, 16000), 16000)), by: "m2", name: "late" }).ops;
  files.apply(ops[0]);
  assert.equal(o.state("late"), "none", "half of it changes nothing");
  files.applyAll(ops.slice(1));
  o.ask("late");
  while (o.shelf.busy) await later(2);
  assert.ok(Math.abs(o.ask("late").duration - 6) < 0.01);
});

// The Claude app's page never answers the store: whoever pressed ▶ first waited two and a half seconds for
// it although the room had the whole recording (the owner, 12 December: a two-second lag).
test("a store that never answers does not keep a recording waiting that the room already has", async () => {
  const files = roomWith({ room: 0.5 });
  const { o } = originalsOf({ blobs: storeOf({}, { silent: true }), files });
  const t0 = performance.now();
  assert.ok(await o.load("room"));
  assert.ok(performance.now() - t0 < 900, "took " + Math.round(performance.now() - t0) + " ms");
});

test("what this device or my place has and the room lacks goes to the room, once; a room that has it is left alone", async () => {
  const files = roomWith({ there: 0.2 });
  const session = { clock: new Clock("me"), memberId: "m1", docs: {}, transport: {}, partPauseMs: 0, load: async () => files, commit: (doc, ops) => files.applyAll(ops) };
  const { o, blobs } = originalsOf({ blobs: storeOf({ dev: wavOf(0.5), there: wavOf(0.2) }), files, session, mine: { place: { samples: tone(0.25, 16000), rate: 16000 } } });
  const { shareDone } = await import("../src/ui/share-take.js");
  const all = ["dev", "there", "place", "lost", null];
  o.share(all);
  await later(20); // the device's store has answered: what it keeps goes by itself
  o.share(all);
  await shareDone(session);
  assert.equal(files.namedProgress("dev"), 1);
  assert.equal(files.namedProgress("place"), 1);
  assert.equal(files.namedProgress("lost"), 0);
  assert.equal(files.names.get("there").length, 1, "not sent again");
  assert.ok(!blobs.read.includes("there"), "what the room already has was not read for it");
});

test("a sixteen-bit WAV is read the same whether or not its samples lie on an even byte", () => {
  const x = tone(0.05);
  const bytes = encodeWav(x, 24000);
  const odd = new Uint8Array(bytes.length + 1);
  odd.set(bytes, 1);
  const a = decodeWav(bytes).channels[0];
  const b = decodeWav(odd.subarray(1)).channels[0];
  assert.equal(a.length, x.length);
  assert.deepEqual(a, b);
  assert.ok(Math.abs(a[100] - x[100]) < 1e-3);
});

test("what is brought from another room of mine brings its original with it; what no room of mine has is said to be lost", async (t) => {
  const { LocalTransport, memoryStorage } = await import("../src/sync/local.js");
  const { openStore } = await import("../src/identity.js");
  const { RoomSession } = await import("../src/sync/session.js");
  const { shareDone } = await import("../src/ui/share-take.js");
  const transport = new LocalTransport({ ns: "bring", storage: memoryStorage() });
  const store = openStore(memoryStorage());
  t.after(() => transport.close?.());
  const app = { store, transport, transportFor: async () => transport, blobs: storeOf({}) };
  const room = async (id, kind) => {
    await transport.createRoom({ id, kind, name: id });
    const s = new RoomSession({ transport, roomId: id, store, retry: [5, 5, 5] });
    s.partPauseMs = 0;
    assert.equal(await s.open(), "ok");
    return s;
  };
  const from = await room("songroomaaaa", "creative-song");
  from.commit("files", fileOps(from.clock, { type: "audio/adpcm", data: toBase64(encodeAdpcm(tone(1, 16000), 16000)), by: "m1", name: "tune" }).ops);
  while (from.pending) await later(2);
  store.set("rooms", [{ id: "songroomaaaa", kind: "creative-song", name: "노래", at: 5 }, { id: "boardroombbb", kind: "creative-board", name: "보드", at: 9 }]);
  const here = await room("boardroombbb", "creative-board");
  const files = await here.load("files");
  const changed = [];
  const o = new Originals({ app, session: here, files: () => files, context: async () => new FakeAudioContext(), changed: (key) => changed.push(key) });
  t.after(() => { o.close(); from.close(); here.close(); });
  assert.deepEqual(await o.bring("songroomaaaa", ["tune", "tune", null]), ["tune"]);
  assert.ok(Math.abs((await o.load("tune")).duration - 1) < 0.01, "heard here at once");
  await shareDone(here);
  assert.equal(files.namedProgress("tune"), 1, "and everyone here has it");
  assert.deepEqual(await o.bring("songroomaaaa", ["tune"]), [], "it is here already");
  // Put here some other way: looked for in my rooms by itself; one that is nowhere is said to be.
  const again = await room("boardroomccc", "creative-board");
  const filesToo = await again.load("files");
  const p = new Originals({ app, session: again, files: () => filesToo, context: async () => new FakeAudioContext() });
  t.after(() => { p.close(); again.close(); });
  await p.find(["tune", "nowhere-at-all"]);
  assert.equal(p.kept("tune"), true);
  assert.deepEqual([p.lost.has("tune"), p.lost.has("nowhere-at-all")], [false, true]);
});

// The owner, 2 January: "재생 눌러도 안돼고… 되다가 안 돼", "아까 전까지만 해도 재생 버튼 눌러도 재생이 안 됐는데 갑자기 또 된 거고", "이미 있던방에 막 안돼고". A room's cards
// stand there before its files are open; a ▶ pressed in between was told at once that there is no recording.
test("asked for before the room's files are open, a recording is waited for, and is in hand once they are", async () => {
  const files = roomWith({ a: 1 });
  let open = null;
  const o = new Originals({ app: { blobs: storeOf() }, files: () => open, context: async () => new FakeAudioContext() });
  setTimeout(() => { open = files; }, 150);
  const began = Date.now();
  assert.deepEqual(await o.soon(["a"], 3000), [], "none is missing");
  assert.ok(Date.now() - began >= 140 && Date.now() - began < 1500);
  assert.ok(o.ask("a"), "and it can be played");
  assert.deepEqual(await o.soon(["b"], 3000), ["b"], "with the files open, what is not among them is known to be nowhere at once");
  o.close();
});

test("the files of a room that do not open hold nobody for longer than whoever asks will wait", async () => {
  const o = new Originals({ app: { blobs: storeOf() }, files: () => null, context: async () => new FakeAudioContext() });
  const began = Date.now();
  assert.deepEqual(await o.soon(["a"], 200), ["a"]);
  assert.ok(Date.now() - began < 400);
  assert.equal(o.missing("a"), false, "and it is not called missing");
  o.close();
});
