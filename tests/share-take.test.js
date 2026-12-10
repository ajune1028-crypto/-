import test from "node:test";
import assert from "node:assert/strict";
import { Clock } from "../src/core/crdt.js";
import { FileDoc, fileOps, missingParts, partOps } from "../src/core/files.js";
import { shareTake, shareDone } from "../src/ui/share-take.js";
import { encodeWav } from "../src/audio/wav.js";

/** A device: its own blob store, and a session on a room whose files doc is shared by reference. */
function device(files, blobs = new Map()) {
  const clock = new Clock("d" + Math.random().toString(36).slice(2, 6));
  const sent = [];
  const session = {
    clock, memberId: "m1", docs: {}, transport: {}, partPauseMs: 0,
    load: async (doc) => (doc === "files" ? files : null),
    commit: (doc, ops) => { if (doc === "files") { for (const op of ops) files.apply(op); sent.push(...ops); } },
  };
  const app = { transport: {}, blobs: { get: async (key) => blobs.get(key) || null } };
  return { app, session, sent, blobs };
}
const tone = (seconds, rate = 24000) => Float32Array.from({ length: seconds * rate }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 220 * i) / rate));

test("files: the parts a file still lacks, and ops that send just those under the same file", () => {
  const doc = new FileDoc();
  const clock = new Clock("a");
  const data = "A".repeat(100000);
  const made = fileOps(clock, { type: "audio/adpcm", data, by: "m1", name: "take-1" });
  doc.apply(made.ops[0]);
  doc.apply(made.ops[2]);
  const m = missingParts(doc, "take-1");
  assert.deepEqual(m.missing, [1]);
  assert.equal(m.n, 3);
  const more = partOps(clock, { f: m.f, n: m.n, type: "audio/adpcm", data, by: "m1", only: m.missing });
  assert.equal(more.length, 1);
  for (const op of more) doc.apply(op);
  assert.equal(doc.named("take-1").data, data, "whole again");
  assert.equal(missingParts(doc, "nothing"), null);
});

test("a take whose sending was cut short is finished by the device with the original when it opens the room again", async () => {
  const files = new FileDoc();
  const blobs = new Map([["take-1", { data: encodeWav(tone(12), 24000) }]]);
  // First visit: only the first part made it before the room was left.
  const first = device(files, blobs);
  first.session.commit = (doc, ops) => { if (doc === "files" && !first.cut) { files.apply(ops[0]); first.cut = true; } };
  shareTake(first.app, first.session, "take-1");
  await shareDone(first.session);
  assert.ok(files.namedProgress("take-1") > 0 && files.namedProgress("take-1") < 1, "half sent");
  // Later, a new visit on the same device: the rest goes, and only the rest.
  const again = device(files, blobs);
  shareTake(again.app, again.session, "take-1");
  await shareDone(again.session);
  assert.equal(files.namedProgress("take-1"), 1, "whole");
  assert.ok(again.sent.every((op) => op.i > 0), "the part already there was not sent again");
});

test("a take not found on this device yet is tried again later, not given up for good", async () => {
  const files = new FileDoc();
  const blobs = new Map();
  const d = device(files, blobs);
  shareTake(d.app, d.session, "take-2");
  await shareDone(d.session);
  assert.equal(files.namedProgress("take-2"), 0);
  blobs.set("take-2", { data: encodeWav(tone(2), 24000) });
  shareTake(d.app, d.session, "take-2");
  await shareDone(d.session);
  assert.equal(files.namedProgress("take-2"), 1);
});

// A room kept on this device only (no server named: the public address before Firebase) has nobody
// to send the sound to, and the take is already here: a copy in the room's files would only fill the
// device's small store (localStorage, about 5 MB) until nothing more could be kept.
test("a room on this device only sends no copy of the take", async () => {
  const files = new FileDoc();
  const blobs = new Map([["take-3", { data: encodeWav(tone(3), 24000) }]]);
  const d = device(files, blobs);
  const here = { local: true };
  Object.assign(d.app, { limited: true, transport: here, local: () => here });
  d.session.transport = here;
  shareTake(d.app, d.session, "take-3");
  await shareDone(d.session);
  assert.equal(d.sent.length, 0);
  assert.equal(files.namedProgress("take-3"), 0);
  // The same device with a shared room (test devices share theirs, a server, the trial page) sends it.
  const shared = device(files, blobs);
  Object.assign(shared.app, { limited: false, transport: here, local: () => here });
  shared.session.transport = here;
  shareTake(shared.app, shared.session, "take-3");
  await shareDone(shared.session);
  assert.equal(files.namedProgress("take-3"), 1);
});

// The owner (26 November): "원본이 아직 오지 않았어요… 다른 사람이 올린 것도 못 봐". A whole song put in (five
// minutes) was never sent at all: the room's files took about four minutes at most and the rest was
// skipped without a word. Now long takes go too (fifteen minutes at 16 kHz, then 8 kHz up to thirty).
test("a five-minute take goes to the room too (it used to be skipped without a word); a twenty-minute one goes at a lower rate", async () => {
  const files = new FileDoc();
  const blobs = new Map([["long-take", { data: encodeWav(tone(300, 16000), 16000) }], ["very-long", { data: encodeWav(tone(1200, 8000), 8000) }]]);
  const d = device(files, blobs);
  shareTake(d.app, d.session, "long-take");
  shareTake(d.app, d.session, "very-long");
  await shareDone(d.session);
  assert.equal(files.namedProgress("long-take"), 1, "five minutes: whole in the room");
  assert.equal(files.namedProgress("very-long"), 1, "twenty minutes: whole in the room");
  const { decodeAdpcm } = await import("../src/audio/adpcm.js");
  const { fromBase64 } = await import("../src/core/b64.js");
  const five = decodeAdpcm(fromBase64(files.named("long-take").data));
  assert.equal(five.rate, 16000);
  assert.ok(Math.abs(five.samples.length / five.rate - 300) < 1, "all five minutes: " + five.samples.length / five.rate);
  const twenty = decodeAdpcm(fromBase64(files.named("very-long").data));
  assert.equal(twenty.rate, 8000, "a very long one at 8 kHz");
  assert.ok(Math.abs(twenty.samples.length / twenty.rate - 1200) < 1);
});

// The owner (5 December): "그냥 그 방에 이게 파일이 올라가고 이건 방에 저장되고… 결국에 같은 파일을 공유하는
// 거잖아". The sound goes up from what is in hand when it is put in, not from the device's store read
// back later (a view whose store keeps nothing lost it before it was all sent); a file put in goes up
// as that same file, so everyone reads the same bytes.
test("a sound put in goes to the room from what is in hand, even when the device's store has nothing", async () => {
  const { holdSound } = await import("../src/ui/share-take.js");
  const files = new FileDoc();
  const d = device(files, new Map()); // a store that keeps nothing
  holdSound("held-1", { samples: tone(2, 16000), rate: 16000 });
  shareTake(d.app, d.session, "held-1");
  await shareDone(d.session);
  assert.equal(files.namedProgress("held-1"), 1, "whole in the room");
  assert.equal(files.named("held-1").type, "audio/adpcm");
});

test("a recording file put in goes to the room as the same file (its own bytes and type), and is read back from them", async () => {
  const { holdSound, takeSound } = await import("../src/ui/share-take.js");
  const files = new FileDoc();
  const d = device(files, new Map());
  const wav = encodeWav(tone(1, 22050), 22050);
  const file = new Blob([wav], { type: "audio/wav" });
  holdSound("file-1", { samples: tone(1, 22050), rate: 22050, file });
  shareTake(d.app, d.session, "file-1");
  await shareDone(d.session);
  const shared = files.named("file-1");
  assert.equal(shared.type, "audio/wav");
  const { fromBase64 } = await import("../src/core/b64.js");
  assert.deepEqual(new Uint8Array(fromBase64(shared.data)), new Uint8Array(wav), "the very bytes of the file");
  // Another device (nothing of its own) hears it from the room.
  const other = { blobs: { get: async () => null } };
  const sound = await takeSound(other, files, "file-1");
  assert.equal(sound.rate, 22050);
  assert.ok(Math.abs(sound.samples.length - 22050) < 2);
});

test("a file of a kind the room does not carry, or too big, goes up as the smaller copy instead", async () => {
  const { holdSound } = await import("../src/ui/share-take.js");
  const files = new FileDoc();
  const d = device(files, new Map());
  holdSound("odd-1", { samples: tone(1, 16000), rate: 16000, file: new Blob([new Uint8Array(1000)], { type: "audio/x-unknown" }) });
  shareTake(d.app, d.session, "odd-1");
  await shareDone(d.session);
  assert.equal(files.named("odd-1").type, "audio/adpcm");
});

test("files: of two files under one name, the whole one is it (a sending cut short and sent again whole), in any order", () => {
  const clock = new Clock("a");
  const half = fileOps(clock, { type: "audio/mp4", data: "A".repeat(90000), by: "m1", name: "k" }).ops; // 3 parts
  const whole = fileOps(clock, { type: "audio/adpcm", data: "B".repeat(50000), by: "m1", name: "k" }).ops; // 2 parts
  const ops = [half[0], ...whole];
  for (const order of [ops, [...ops].reverse()]) {
    const doc = new FileDoc();
    for (const op of order) doc.apply(op);
    assert.equal(doc.namedProgress("k"), 1);
    assert.equal(doc.named("k").data, "B".repeat(50000));
    assert.equal(missingParts(doc, "k"), null, "nothing left to finish once one is whole");
  }
  // Neither whole yet: the first begun is the one to finish, and progress is the furthest along.
  const doc = new FileDoc();
  doc.apply(half[0]);
  doc.apply(whole[0]);
  assert.equal(missingParts(doc, "k").f, half[0].id);
  assert.equal(doc.namedProgress("k"), 0.5);
});

test("a sending of the file itself cut short, when only the smaller copy is left here, is sent again whole as that copy", async () => {
  const files = new FileDoc();
  const clock = new Clock("x");
  const begun = fileOps(clock, { type: "audio/wav", data: "C".repeat(90000), by: "m1", name: "take-9" }).ops;
  files.apply(begun[0]);
  const blobs = new Map([["take-9", { data: encodeWav(tone(2), 24000) }]]);
  const d = device(files, blobs);
  shareTake(d.app, d.session, "take-9");
  await shareDone(d.session);
  assert.equal(files.namedProgress("take-9"), 1);
  assert.equal(files.named("take-9").type, "audio/adpcm");
});

// Pictures go the same way as sounds: what is in hand goes up as it is; a device that kept the
// picture (it put it in, or copied it) sends it to another room; anyone reads it back whole.
test("a picture put in goes to the room as its own bytes and type; a picture kept on the device goes too; it is read back whole", async () => {
  const { holdFile, takeFile } = await import("../src/ui/share-take.js");
  const { toBase64 } = await import("../src/core/b64.js");
  const files = new FileDoc();
  const d = device(files, new Map());
  const png = Uint8Array.from({ length: 50000 }, (_, i) => (i * 7) % 251);
  holdFile("pic-1", { data: toBase64(png), type: "image/png" });
  shareTake(d.app, d.session, "pic-1");
  await shareDone(d.session);
  assert.equal(files.named("pic-1").type, "image/png");
  const read = await takeFile({ blobs: { get: async () => null } }, files, "pic-1");
  assert.equal(read.type, "image/png");
  assert.deepEqual(new Uint8Array(read.bytes), png, "the very bytes");
  // Kept on a device (copied from another room): it goes from the store.
  const jpeg = Uint8Array.from({ length: 30000 }, (_, i) => (i * 13) % 241);
  const other = device(files, new Map([["pic-2", { type: "image/jpeg", data: jpeg.buffer }]]));
  shareTake(other.app, other.session, "pic-2");
  await shareDone(other.session);
  assert.equal(files.named("pic-2").type, "image/jpeg");
  assert.deepEqual(new Uint8Array((await takeFile({ blobs: { get: async () => null } }, files, "pic-2")).bytes), jpeg);
  // This device's own copy is read first; nothing anywhere is null.
  assert.deepEqual(new Uint8Array((await takeFile(other.app, new FileDoc(), "pic-2")).bytes), jpeg);
  assert.equal(await takeFile({ blobs: { get: async () => null } }, new FileDoc(), "nothing"), null);
});

test("a file on its way that stops coming is told apart from one still coming: unchanged for the window = stalled; a new part = coming again; whole or not begun = nothing", async () => {
  const { Stalls } = await import("../src/core/files.js");
  const stalls = new Stalls(1000);
  assert.equal(stalls.look("k", 0, 0), null, "not begun");
  assert.equal(stalls.look("k", 0.4, 0), "coming", "first seen");
  assert.equal(stalls.look("k", 0.4, 999), "coming", "still within the window");
  assert.equal(stalls.nextAt(999), 1000, "when it may turn");
  assert.equal(stalls.look("k", 0.4, 1000), "stalled", "nothing new for the window");
  assert.equal(stalls.nextAt(1000), null, "a stalled one is not looked at again and again (no busy timer)");
  assert.equal(stalls.look("k", 0.6, 1500), "coming", "a part came");
  assert.equal(stalls.look("k", 0.6, 2400), "coming");
  assert.equal(stalls.look("k", 0.6, 2500), "stalled");
  assert.equal(stalls.look("k", 1, 2600), null, "whole");
  assert.equal(stalls.nextAt(2600), null, "nothing left to watch");
  // Several at once, each on its own.
  stalls.look("a", 0.2, 0);
  stalls.look("b", 0.5, 300);
  assert.equal(stalls.nextAt(10), 1000);
  assert.equal(stalls.nextAt(1000), 1300, "only times still to come");
  assert.equal(stalls.look("a", 0.2, 1100), "stalled");
  assert.equal(stalls.look("b", 0.5, 1100), "coming");
});

test("arrival: how a sound's original stands for a screen without it, the same in the song room and on the whiteboard: just put in = 받는 중 0%, on its way, stopped, never come; whole = nothing; told when to look again", async () => {
  const { Stalls, arrival } = await import("../src/core/files.js");
  const stalls = new Stalls(1000);
  const wakes = [];
  const ask = (sound, progress, now, me = "m1") => arrival(sound, { progress, stalls, me, now, wake: (at) => wakes.push(at) });
  const fresh = { blob: "k1", by: "m1", at: 5000 };
  assert.deepEqual(ask(fresh, 0, 5200), { p: 0, stalled: false, mine: true }, "just put in, nothing yet: on its way, not 'never'");
  assert.deepEqual(wakes, [6000], "looked at again when it would turn into 'never come'");
  assert.deepEqual(ask(fresh, 0, 6000, "m2"), { p: 0, none: true, mine: false }, "nothing for the window: never come, and not mine");
  assert.deepEqual(ask({ blob: "k2", by: "m1", at: 0 }, 0.5, 7000), { p: 0.5, stalled: false, mine: true }, "half of it here");
  assert.equal(wakes.at(-1), 8000, "looked at again when it may stall");
  assert.deepEqual(ask({ blob: "k2", by: "m1", at: 0 }, 0.5, 8000), { p: 0.5, stalled: true, mine: true }, "nothing new for the window: stopped");
  assert.equal(ask({ blob: "k2", by: "m1", at: 0 }, 1, 8100), null, "whole: nothing to say");
  assert.equal(ask({ blob: null, by: "m1", at: 0 }, 0, 8100), null, "a sound with no file of its own");
  assert.deepEqual(ask({ blob: "k3", by: "m1" }, 0, 9000), { p: 0, none: true, mine: true }, "no time known: old");
});
