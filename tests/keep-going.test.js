// What is put in stays put in (the owner, 26 December: "자기 녹음 그게 막 사라지면 어떡하지 이런 느낌"): a take whose
// sending was cut by the app being closed goes on at the next start from wherever the app opens; two screens on one
// room never lose each other's unsent things; what another room has already needs no sending at all.
import test from "node:test";
import assert from "node:assert/strict";
import { makeRuntime } from "./mocks/claude-runtime.js";
import { fakeStorage } from "./helpers.js";
import { ClaudeTransport } from "../src/sync/claude.js";
import { RoomSession } from "../src/sync/session.js";
import { openStore } from "../src/identity.js";
import { Emitter } from "../src/sync/transport.js";
import { sealedTransport } from "../src/sync/sealed.js";
import { roomKeyFrom, keyText } from "../src/core/lock.js";
import { shareTake, shareDone, holdSound, holdFrom } from "../src/ui/share-take.js";
import { finishSending } from "../src/ui/finish-sending.js";
import { fromBase64 } from "../src/core/b64.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 4000) => { const end = Date.now() + ms; while (!(await fn())) { if (Date.now() > end) throw new Error("never: " + fn); await wait(5); } };

/** A phone: what its browser keeps (store, blobs) outlives the app's page. `open()` is the app starting. */
function phone(rt, { keepsFiles = true } = {}) {
  const storage = fakeStorage();
  const files = new Map();
  return {
    storage, files,
    async open() {
      const transport = await ClaudeTransport.connect(rt.view(), { coalesceMs: 0, retryMs: 1, callTimeoutMs: 400 });
      transport.files.waitMs = 1;
      const memory = new Map();
      const app = {
        store: openStore(storage), events: new Emitter(), transport, limited: false, ready: Promise.resolve(transport),
        blobs: {
          lasting: async () => keepsFiles,
          get: async (id) => (keepsFiles ? files : memory).get(id) || null,
          has: async (id) => (keepsFiles ? files : memory).has(id),
          put: async (id, bytes, type) => { (keepsFiles ? files : memory).set(id, { data: bytes.buffer ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : bytes, type }); return keepsFiles; },
          delete: async (id) => { (keepsFiles ? files : memory).delete(id); },
        },
        transportFor: async () => transport,
      };
      return app;
    },
  };
}
const left = []; // the sessions of pages that are "gone": closed at the very end, so the run can end
test.after(() => { for (const s of left) s.close(); });
const song = (bytes) => new File([Uint8Array.from({ length: bytes }, (_, i) => (i * 31 + (i >> 8)) & 255)], "destiny.mp3", { type: "audio/mpeg" });
const tone = Float32Array.from({ length: 24000 }, (_, i) => 0.3 * Math.sin(i / 17));
async function inRoom(app, roomId, Session = RoomSession) {
  const session = new Session({ transport: app.transport, roomId, store: app.store, workTimes: [1e9, 1e9] });
  session.setMe("m1");
  await session.open();
  left.push(session);
  return session;
}
const same = async (got, file) => assert.deepEqual(Buffer.from(fromBase64(got.data)), Buffer.from(await file.arrayBuffer()));

test("a song put in and the app closed a moment later: the next start sends the rest from home, the very same file", async () => {
  const rt = makeRuntime();
  const mine = phone(rt);
  const app = await mine.open();
  await app.transport.createRoom({ id: "room00000001", kind: "creative-song", name: "노래" });
  app.store.set("rooms", [{ id: "room00000001", kind: "creative-song", name: "노래" }]);
  const session = await inRoom(app, "room00000001");
  const file = song(1_500_000);
  // The page that dies halfway is an app of its own (its memory goes with it).
  const dying = await import("../src/ui/share-take.js?dying");
  let n = 0;
  const write = app.transport.files.driver.write;
  app.transport.files.driver.write = (...args) => (++n > 3 ? new Promise(() => {}) : write(...args));
  dying.holdSound("take00000001", { samples: tone, rate: 24000, file });
  dying.shareTake(app, session, "take00000001");
  await until(() => n > 3);
  await wait(20);
  assert.equal(await (await mine.open()).transport.files.has("take00000001"), false, "cut short");

  const again = await mine.open();
  await finishSending(again);
  const road = again.transport.files;
  assert.equal((await road.head("take00000001"))?.type, "audio/mpeg", "the file itself, not a smaller copy");
  await same(await road.get("take00000001"), file);
  const friend = await phone(rt).open();
  const there = await inRoom(friend, "room00000001");
  const files = await there.load("files");
  assert.equal(files.namedProgress("take00000001"), 1, "the friend's room has it");
  await same(await files.bring("take00000001"), file);
  assert.deepEqual(again.store.get("sending", []), [], "nothing is left waiting");
  assert.equal([...mine.files.keys()].some((k) => k.startsWith("up:")), false, "and the phone keeps no copy for the way");
});

test("the same where the phone keeps no files at all (the Claude app's page)", async () => {
  const rt = makeRuntime();
  const mine = phone(rt, { keepsFiles: false });
  const app = await mine.open();
  await app.transport.createRoom({ id: "room00000002", kind: "creative-song", name: "노래" });
  const session = await inRoom(app, "room00000002");
  const file = song(900_000);
  const dying = await import("../src/ui/share-take.js?dying2");
  app.transport.files.driver.write = () => new Promise(() => {});
  dying.holdSound("take00000002", { samples: tone, rate: 24000, file });
  dying.shareTake(app, session, "take00000002");
  await until(() => app.store.get("sending", []).length === 1);
  await wait(20);
  const again = await mine.open();
  await finishSending(again);
  await same(await again.transport.files.get("take00000002"), file);
});

test("words written and drawings not sent when the app closed go too, whatever room they are in", async () => {
  const rt = makeRuntime();
  const mine = phone(rt);
  const app = await mine.open();
  for (const id of ["room00000003", "room00000004"]) await app.transport.createRoom({ id, kind: "daily-text", name: id });
  app.store.set("rooms", [{ id: "room00000003" }, { id: "room00000004" }]);
  rt.hangWrites = true;
  // (A page that is gone takes its sessions with it: this one has its own.)
  const dead = await import("../src/sync/session.js?dead");
  for (const id of ["room00000003", "room00000004"]) {
    const s = await inRoom(app, id, dead.RoomSession);
    s.commit("k:2026-12-26", [{ t: "stroke", id: s.clock.next(), c: 0, w: 2, p: "0,0 1,1", by: "m1" }]);
  }
  await wait(20);
  rt.hangWrites = false;
  const again = await mine.open();
  assert.ok(again.store.get("outbox:room00000003", []).length, "kept on the phone");
  await finishSending(again);
  for (const id of ["room00000003", "room00000004"]) {
    const ops = [...rt.store].filter(([p]) => p.startsWith(`rooms/${id}/logs/`)).flatMap(([, d]) => (d.d.startsWith("k:") ? d.ops : []));
    assert.equal(ops.length, 1, id);
    assert.deepEqual(again.store.get("outbox:" + id, []), []);
  }
});

test("two screens on one room (the room open, and one sending behind it) never lose each other's unsent things", async () => {
  const rt = makeRuntime();
  const mine = phone(rt);
  const app = await mine.open();
  await app.transport.createRoom({ id: "room00000005", kind: "daily-text", name: "글" });
  rt.hangWrites = true;
  const dead = await import("../src/sync/session.js?dead2");
  const one = await inRoom(app, "room00000005", dead.RoomSession);
  const two = await inRoom(app, "room00000005", dead.RoomSession);
  const put = (s, x) => s.commit("k:2026-12-26", [{ t: "stroke", id: s.clock.next(), c: 0, w: 2, p: `0,0 ${x},1`, by: "m1" }]);
  put(one, 1); put(two, 2); put(one, 3); put(two, 4);
  const kept = () => app.store.get("outbox:room00000005", []).flatMap((e) => e.ops.map((o) => o.p)).filter(Boolean).sort();
  assert.deepEqual(kept(), ["0,0 1,1", "0,0 2,1", "0,0 3,1", "0,0 4,1"]);
  two.close();
  put(one, 5);
  assert.equal(kept().length, 5, "what the closed one could not send is still kept");
  rt.hangWrites = false;
  const again = await mine.open();
  await finishSending(Object.assign(again, { store: (again.store.set("rooms", [{ id: "room00000005" }]), again.store) }));
  const sent = [...rt.store].filter(([p]) => p.startsWith("rooms/room00000005/logs/")).flatMap(([, d]) => (d.d.startsWith("k:") ? d.ops.map((o) => o.p) : []));
  assert.deepEqual([...new Set(sent)].sort(), ["0,0 1,1", "0,0 2,1", "0,0 3,1", "0,0 4,1", "0,0 5,1"]);
});

test("a recording another room has is in this one at once: only its name goes", async () => {
  const rt = makeRuntime();
  const app = await phone(rt).open();
  for (const id of ["room00000006", "room00000007"]) await app.transport.createRoom({ id, kind: "creative-song", name: id });
  const a = await inRoom(app, "room00000006");
  holdSound("take00000003", { samples: tone, rate: 24000, file: song(700_000) });
  shareTake(app, a, "take00000003");
  await shareDone(a);
  const files = () => [...rt.store.keys()].filter((p) => p.startsWith("files/")).length;
  const before = files();
  // Another phone of mine, which never had it, takes it along to another room.
  const other = await phone(rt).open();
  const b = await inRoom(other, "room00000007");
  const from = await (await inRoom(other, "room00000006")).load("files");
  assert.equal(holdFrom(from, "take00000003"), true);
  shareTake(other, b, "take00000003");
  await shareDone(b);
  assert.equal((await b.load("files")).namedProgress("take00000003"), 1);
  assert.equal(files(), before, "nothing of it went again");
});

test("into a room with a password it goes sealed, from a room that has it", async () => {
  const rt = makeRuntime();
  const app = await phone(rt).open();
  await app.transport.createRoom({ id: "room00000008", kind: "creative-song", name: "열린 방" });
  await app.transport.createRoom({ id: "room00000009", kind: "creative-song", name: "잠긴 방" });
  const a = await inRoom(app, "room00000008");
  const file = song(400_000);
  holdSound("take00000004", { samples: tone, rate: 24000, file });
  shareTake(app, a, "take00000004");
  await shareDone(a);
  const other = await phone(rt).open();
  const key = await roomKeyFrom("비밀번호1", "room00000009");
  const locked = new RoomSession({ transport: sealedTransport(other.transport, "room00000009", key), roomId: "room00000009", store: other.store });
  locked.setMe("m1");
  await locked.open();
  const from = await (await inRoom(other, "room00000008")).load("files");
  const { carryFile } = await import("../src/ui/share-take.js");
  assert.equal(await carryFile(from, "take00000004"), true);
  shareTake(other, locked, "take00000004");
  await shareDone(locked);
  await same(await (await locked.load("files")).bring("take00000004"), file);
  assert.ok(await keyText(key));
});
