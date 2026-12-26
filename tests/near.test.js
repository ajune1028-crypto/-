import { test } from "node:test";
import assert from "node:assert/strict";
import { nearRoom, nearUnsent, hasNear } from "../src/sync/near.js";
import { LocalTransport, memoryStorage } from "../src/sync/local.js";
import { RoomSession } from "../src/sync/session.js";
import { openStore } from "../src/identity.js";
import { spliceOps } from "../src/core/edit.js";

const soon = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const device = () => openStore(memoryStorage(), "t:");
async function until(what, ms = 2000) {
  const t0 = Date.now();
  while (!what()) {
    if (Date.now() - t0 > ms) throw new Error("it never came: " + what);
    await soon(5);
  }
}
async function open(store, far, options = {}) {
  const transport = nearRoom({ store, id: "note11111111", kind: "note", far: async () => far, ...options });
  const session = new RoomSession({ transport, roomId: "note11111111", store });
  assert.equal(await session.open(), "ok");
  await session.loadSheet("i");
  return { session, transport };
}
const write = (session, text) => {
  const sheet = session.sheet("i");
  session.commit("s:i", spliceOps(sheet, session.clock, { by: "m1", now: 1 }, sheet.ids(), sheet.ids().length, 0, [...text], false).ops);
};

test("a note is kept on the device at once, reaches the shared place, and opens on another device", async () => {
  const shared = new LocalTransport({ ns: "near1", storage: memoryStorage() });
  const one = device();
  const a = await open(one, shared);
  write(a.session, "바다");
  await until(() => a.transport.where() === "everywhere" && !nearUnsent(one).length);
  const b = await open(device(), shared);
  await until(() => b.session.sheet("i").text() === "바다");
  write(b.session, " 보러");
  await until(() => a.session.sheet("i").text() === "바다 보러");
  a.session.close();
  b.session.close();
  await soon();
  shared.close();
});

test("an empty note leaves nothing behind, on the device or anywhere", async () => {
  const shared = new LocalTransport({ ns: "near2", storage: memoryStorage() });
  const store = device();
  const { session, transport } = await open(store, shared, { hold: true });
  session.commit("room", [{ t: "meta", id: session.clock.next(), k: "kind", v: "note" }]);
  await soon(30);
  session.close();
  await soon(30);
  assert.equal(hasNear(store, "note11111111"), false);
  assert.equal((await shared.listRooms()).length, 0);
  // With its first letter everything said before is kept too.
  const again = await open(store, shared, { hold: true });
  again.session.commit("room", [{ t: "meta", id: again.session.clock.next(), k: "kind", v: "note" }]);
  write(again.session, "가");
  again.transport.release();
  await until(() => again.transport.where() === "everywhere" && !nearUnsent(store).length);
  assert.equal((await shared.listRooms()).length, 1);
  again.session.close();
  const other = await open(device(), shared);
  await until(() => other.session.sheet("i").text() === "가");
  assert.equal(other.session.room.meta("kind"), "note");
  other.session.close();
  await soon();
  shared.close();
  assert.ok(transport);
});

test("written on two devices while they were apart, both writings are there when they meet", async () => {
  const shared = new LocalTransport({ ns: "near3", storage: memoryStorage() });
  const [one, two] = [device(), device()];
  const first = await open(one, shared);
  write(first.session, "처음 ");
  await until(() => !nearUnsent(one).length && first.transport.where() === "everywhere");
  first.session.close();
  const seen = await open(two, shared);
  await until(() => seen.session.sheet("i").text() === "처음 ");
  seen.session.close();
  await soon();
  // Apart: no shared place answers either of them.
  const a = await open(one, null);
  const b = await open(two, null);
  assert.equal(a.session.sheet("i").text(), "처음 ", "it opens from the device alone");
  write(a.session, "폰");
  write(b.session, "집");
  a.session.close();
  b.session.close();
  await soon();
  assert.deepEqual([nearUnsent(one), nearUnsent(two)], [["note11111111"], ["note11111111"]]);
  // Together again.
  const c = await open(one, shared);
  const d = await open(two, shared);
  await until(() => c.session.sheet("i").text().length === 5 && c.session.sheet("i").text() === d.session.sheet("i").text());
  assert.match(c.session.sheet("i").text(), /폰/);
  assert.match(c.session.sheet("i").text(), /집/);
  await until(() => !nearUnsent(one).length && !nearUnsent(two).length);
  c.session.close();
  d.session.close();
  await soon();
  shared.close();
});
