import test from "node:test";
import assert from "node:assert/strict";
import { Clock, Sheet } from "../src/core/crdt.js";
import { spliceOps } from "../src/core/edit.js";
import { KeptRooms } from "../src/sync/kept-rooms.js";
import { ClaudeTransport } from "../src/sync/claude.js";
import { sealedTransport } from "../src/sync/sealed.js";
import { roomKeyFrom } from "../src/core/lock.js";
import { RoomSession } from "../src/sync/session.js";
import { openStore } from "../src/identity.js";
import { memoryStorage } from "../src/sync/local.js";
import { makeRuntime } from "./mocks/claude-runtime.js";
import { fakeIndexedDb } from "./mocks/fake-indexeddb.js";
import { until, sleep } from "./helpers.js";

const ROOM = "roomroomroom";
const DOC = "s:2027-01-02";
const opts = { coalesceMs: 5, firstSnapshotMs: 300 };
const typed = (text, replica = "aaaaaa") => spliceOps(new Sheet(), new Clock(replica), { by: "m1", now: 1 }, [], 0, 0, text, false).ops;

/** One device: its own database. */
function device(t) {
  const fake = fakeIndexedDb();
  const saved = [globalThis.indexedDB, globalThis.IDBKeyRange];
  Object.assign(globalThis, { indexedDB: fake.indexedDB, IDBKeyRange: fake.IDBKeyRange });
  t.after(() => { [globalThis.indexedDB, globalThis.IDBKeyRange] = saved; });
  return { fake, kept: new KeptRooms("kept") };
}
const ids = (ops) => ops.map((op) => op.v).join("");

test("a room's pieces are kept whole, grow, and go; the rooms I was in longest ago make place", async (t) => {
  const { fake } = device(t);
  const kept = new KeptRooms("k", { rooms: 2 });
  assert.equal(await kept.read("aaaa"), null);
  await kept.write("aaaa", [["x", { d: "room", ops: [1] }], ["y", { d: "files", ops: [1, 2] }]], 10);
  await kept.write("aaaa", [["y", { d: "files", ops: [1, 2, 3] }]], 20);
  assert.deepEqual(await kept.read("aaaa"), [["x", { d: "room", ops: [1] }], ["y", { d: "files", ops: [1, 2, 3] }]]);
  await kept.write("bbbb", [["x", { d: "room", ops: [5] }]], 30);
  assert.equal((await kept.read("bbbb")).length, 1, "another's are its own");
  await kept.write("cccc", [["x", { d: "room", ops: [5] }]], 40);
  assert.equal(await kept.read("aaaa"), null, "two rooms at the most");
  assert.ok((await kept.read("bbbb")) && (await kept.read("cccc")));
  await kept.drop("cccc");
  assert.equal(await kept.read("cccc"), null);
  assert.deepEqual([...fake.dbs.get("k").get("pieces").keys()], ["bbbb/x"]);
  // A device that is full keeps nothing more, and nothing breaks.
  fake.full = true;
  assert.equal(await kept.write("dddd", [["x", { d: "room", ops: [5] }]], 50), false);
  assert.equal(await kept.read("dddd"), null);
});

test("a room this device was in opens with what it has of it, before anything has come from there; what is new there is added as it comes", async (t) => {
  const { kept } = device(t);
  const rt = makeRuntime();
  const mine = await ClaudeTransport.connect(rt.view(), { ...opts, kept });
  const friend = await ClaudeTransport.connect(rt.view(), opts);
  await mine.createRoom({ id: ROOM, kind: "daily-text", name: "방" });
  const first = await mine.openRoom(ROOM);
  await first.append("room", typed("방"));
  await first.append(DOC, typed("가나"));
  await sleep(30);
  first.close();
  await until(async () => (await kept.read(ROOM))?.length === 2);
  // A friend writes on while I am away; and the way there is slow.
  const other = await friend.openRoom(ROOM);
  t.after(() => other.close());
  await other.append(DOC, typed("다", "bbbbbb"));
  rt.snapshotDelayMs = 120;
  const began = Date.now();
  const again = await mine.openRoom(ROOM);
  t.after(() => again.close());
  const got = [];
  let whole = 0;
  again.subscribe((doc, ops) => got.push(...ops.map((op) => doc + op.v)));
  again.onWhole(() => whole++);
  assert.equal(ids(await again.load(DOC)), "가나", "what was here");
  assert.ok(Date.now() - began < 100, "at once: " + (Date.now() - began));
  assert.equal(again.whole, false);
  await until(() => whole === 1);
  assert.deepEqual(got, [DOC + "다"], "only what is new is told of");
  assert.equal(again.whole, true);
  assert.equal(ids(await again.load(DOC)).length, 3);
  // And what came is kept in its turn.
  again.close();
  await until(async () => (await kept.read(ROOM))?.length === 3);
});

test("a room opened with what was kept says it is not connected when nothing comes from there, writes on, and is whole once it does", async (t) => {
  const { kept } = device(t);
  const rt = makeRuntime();
  const here = openStore(memoryStorage());
  const mine = await ClaudeTransport.connect(rt.view(), { ...opts, kept });
  await mine.createRoom({ id: ROOM, kind: "daily-text", name: "방" });
  const one = new RoomSession({ transport: mine, roomId: ROOM, store: here });
  await one.open();
  one.commit(DOC, typed("가"));
  await until(() => one.pending === 0);
  await sleep(30);
  one.close();
  await until(async () => (await kept.read(ROOM))?.length === 1);
  rt.hangReads = true;
  rt.snapshotDelayMs = 600;
  const two = new RoomSession({ transport: mine, roomId: ROOM, store: here });
  t.after(() => two.close());
  assert.equal(await two.open(), "ok");
  assert.deepEqual(two.days(), [DOC.slice(2)], "its days are there");
  assert.equal((await two.loadSheet(DOC.slice(2))).text(), "가");
  assert.equal(two.whole, false);
  let whole = 0;
  two.on("whole", () => whole++);
  await until(() => two.status === "offline", 500);
  two.commit(DOC, typed("나", "cccccc"));
  await until(() => whole === 1 && two.whole, 1500);
  await until(() => two.status === "online");
  assert.equal(two.sheet(DOC.slice(2)).text().length, 2);
});

test("nothing kept and no such room: it does not open; a locked room is kept sealed and opens with its key", async (t) => {
  const { kept, fake } = device(t);
  const rt = makeRuntime();
  const mine = await ClaudeTransport.connect(rt.view(), { ...opts, kept });
  assert.equal(await mine.openRoom("nosuchroomxx"), null);
  assert.equal(mine.channels.size, 0, "and nothing of it stays open");
  await mine.createRoom({ id: ROOM, kind: "daily-text", name: "방" });
  const key = await roomKeyFrom("비밀번호", ROOM);
  const locked = sealedTransport(mine, ROOM, key);
  const one = await locked.openRoom(ROOM);
  await one.append(DOC, typed("비밀"));
  await sleep(30);
  one.close();
  await until(async () => (await kept.read(ROOM))?.length === 1);
  const lies = JSON.stringify([...fake.dbs.get("kept").get("pieces").values()]);
  assert.ok(!lies.includes("비") && lies.includes('"s"'), "as it lies there");
  const friend = sealedTransport(await ClaudeTransport.connect(rt.view(), opts), ROOM, key);
  const other = await friend.openRoom(ROOM);
  t.after(() => other.close());
  await other.append(DOC, typed("!", "bbbbbb"));
  rt.snapshotDelayMs = 60;
  const two = await locked.openRoom(ROOM);
  t.after(() => two.close());
  assert.equal(ids(await two.load(DOC)), "비밀");
  assert.equal(two.whole, false);
  const told = [];
  two.subscribe((doc, ops) => told.push(ids(ops)));
  two.onWhole(() => told.push("whole"));
  await until(() => told.includes("whole"));
  assert.deepEqual(told, ["!", "whole"], "what is new, opened, and only then that it is all");
});

test("only looked into (quiet), a room is read as it is there, never as it was here", async (t) => {
  const { kept } = device(t);
  const rt = makeRuntime();
  const mine = await ClaudeTransport.connect(rt.view(), { ...opts, kept });
  await mine.createRoom({ id: ROOM, kind: "daily-text", name: "방" });
  const one = await mine.openRoom(ROOM);
  await one.append(DOC, typed("가"));
  await sleep(20);
  one.close();
  await until(async () => !!(await kept.read(ROOM)));
  const friend = await (await ClaudeTransport.connect(rt.view(), opts)).openRoom(ROOM);
  t.after(() => friend.close());
  await friend.append(DOC, typed("나", "bbbbbb"));
  const look = await mine.openRoom(ROOM, { quiet: true });
  t.after(() => look.close());
  assert.equal(ids(await look.load(DOC)).length, 2);
});
