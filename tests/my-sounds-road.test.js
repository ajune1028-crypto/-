// 비서's recordings go by the files' own road (the owner, 31 December: "진짜 본질적인 해결책 찾기. 내가 원하는거는.딱딱 되는거야"):
// a few big sealed pieces side by side instead of hundreds of small ones one after another, and nothing at all
// for a take that already stands on the road because it was put into a room.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeRuntime } from "./mocks/claude-runtime.js";
import { ClaudeTransport } from "../src/sync/claude.js";
import { Emitter } from "../src/sync/transport.js";
import { memoryStorage } from "../src/sync/local.js";
import { openStore, adoptMyCode, myCodeOf } from "../src/identity.js";
import { startMyPlace } from "../src/sync/me-place.js";
import { startMySounds } from "../src/ui/my-sounds.js";
import { addRefSound, refSounds } from "../src/reference.js";
import { RoomSession } from "../src/sync/session.js";
import { holdSound, shareTake, shareDone } from "../src/ui/share-take.js";
import { MySounds, roadOp, partOps } from "../src/core/my-sounds.js";
import { encodeWav } from "../src/audio/wav.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 4000) {
  const end = Date.now() + ms;
  while (!(await fn())) {
    if (Date.now() > end) throw new Error("not in time: " + fn);
    await wait(10);
  }
}
const open = [];
test.after(() => { for (const x of open) x.stop?.() ?? x.close?.(); });

async function phone(rt, code = null) {
  const store = openStore(memoryStorage());
  if (code) adoptMyCode(store, code);
  const transport = await ClaudeTransport.connect(rt.view(), { coalesceMs: 0, retryMs: 1, callTimeoutMs: 2000 });
  const files = new Map();
  const app = {
    store, events: new Emitter(), transport, limited: false, ready: Promise.resolve(transport), transportFor: async () => transport,
    blobs: { lasting: async () => true, has: async (k) => files.has(k), get: async (k) => files.get(k) || null, delete: async (k) => files.delete(k),
      put: async (k, b, type) => { files.set(k, { type, data: b.buffer ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b }); return true; } },
  };
  app.me = startMyPlace({ store, ready: app.ready, events: app.events });
  open.push(app.me);
  app.mySounds = startMySounds({ app, me: app.me });
  await until(() => app.me.status().kind === "ok");
  return app;
}
const tone = Float32Array.from({ length: 24000 * 3 }, (_, i) => 0.3 * Math.sin(i / 17));
async function sing(app, key, from = null) {
  await app.blobs.put(key, encodeWav(tone, 24000), "audio/wav");
  addRefSound(app.store, { name: "흥얼", dur: 3, notes: [], peaks: "", blob: key, from });
  app.mySounds.keep(key);
}
const under = (rt, start) => [...rt.store.keys()].filter((p) => p.startsWith(start));

test("a take in 비서 goes to my place in one go, sealed, and is heard on my other device", async () => {
  const rt = makeRuntime();
  const a = await phone(rt);
  await sing(a, "btake0001");
  await a.mySounds.settled();
  assert.equal(a.mySounds.has("btake0001"), true);
  const heads = under(rt, "files/").filter((p) => p.split("/").length === 2);
  assert.equal(heads.length, 1);
  assert.ok(!heads[0].endsWith("/btake0001"), "not under the name a room would find it by");
  assert.equal(rt.store.get(heads[0]).type, "sealed", "nobody without my code can read it");
  assert.ok(!JSON.stringify([...rt.store.entries()]).includes('"t":"sp"'), "nothing goes in small parts any more");
  const b = await phone(rt, myCodeOf(a.store).code);
  await until(() => refSounds(b.store).length === 1);
  const heard = await b.mySounds.sound("btake0001");
  assert.ok(heard && Math.abs(heard.samples.length / heard.rate - 3) < 0.05);
});

test("a take put into an open room is kept once: my place only notes that it is there", async () => {
  const rt = makeRuntime();
  const a = await phone(rt);
  const roomId = "roomaaaaaaaa";
  await a.transport.createRoom({ id: roomId, kind: "creative-song", name: "노래" });
  const s = new RoomSession({ transport: a.transport, store: a.store, roomId });
  open.push(s);
  s.setMe("m1");
  await s.open();
  holdSound("btake0002", { samples: tone, rate: 24000 });
  shareTake(a, s, "btake0002");
  await sing(a, "btake0002", { room: roomId, name: "노래", kind: "creative-song" });
  await shareDone(s);
  await a.mySounds.settled();
  assert.equal(a.mySounds.has("btake0002"), true);
  assert.deepEqual(under(rt, "files/").filter((p) => p.split("/").length === 2), ["files/btake0002"], "one copy, the room's");
  const b = await phone(rt, myCodeOf(a.store).code);
  await until(() => refSounds(b.store).length === 1);
  assert.ok(await b.mySounds.sound("btake0002"));
});

test("a take begun in small parts by an earlier version is finished by the road", () => {
  const doc = new MySounds();
  doc.applyAll(partOps("b9", ["v1.AAAA", "v1.BBBB"]).slice(0, 1));
  assert.equal(doc.progress("b9"), 0.5);
  doc.applyAll([roadOp("b9", "me-x-b9-d2"), roadOp("b9", "me-x-b9-d1"), roadOp("b9", "me-x-b9-d2")]);
  assert.equal(doc.progress("b9"), 1);
  assert.equal(doc.road.get("b9"), "me-x-b9-d1", "the same one whichever came first");
  doc.apply(roadOp("b9", ""));
  assert.equal(doc.road.get("b9"), "", "a room's own copy before mine");
  for (const bad of [{ t: "sr", k: "B!", name: "" }, { t: "sr", k: "b1", name: 3 }, { t: "sr", k: "b1", name: "../x" }]) assert.equal(doc.apply(bad), "unknown");
});
