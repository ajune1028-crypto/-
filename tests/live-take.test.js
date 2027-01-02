// Being sung when the app is closed, a call comes or the phone goes dark (the owner, 26 December: "버그로서 다 사라지고 막 그런
// 거 있는지"): what was sung so far is written down on this device as it goes, and is there the next time the app opens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { liveTakes, unfinishedTakes, dropTake } from "../src/audio/live-take.js";
import { openStore } from "../src/identity.js";
import { memoryStorage } from "../src/sync/local.js";
import { addRefSound } from "../src/reference.js";

function device() {
  const files = new Map();
  return { store: openStore(memoryStorage()), files, blobs: {
    put: async (k, b, type) => { files.set(k, { type, data: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }); return true; },
    get: async (k) => files.get(k) || null, delete: async (k) => { files.delete(k); } } };
}
const rate = 8000;
const tone = (n, from = 0) => Float32Array.from({ length: n }, (_, i) => 0.5 * Math.sin((from + i) / 11));
const sing = async (live, seconds) => { for (let at = 0; at < seconds * rate; at += 1000) live.push(tone(1000, at)); await live.written(); };

test("the app dies while a take is sung: all but the last moment is found again, in order", async () => {
  const d = device();
  const live = liveTakes(d, { clock: () => 1000 }).begin(rate, { room: "r1", name: "노래", kind: "creative-song" });
  await sing(live, 3.4);
  const [left] = await unfinishedTakes(d, 1000 + 60000);
  assert.ok(left.samples.length >= 3 * rate && left.samples.length <= 3.5 * rate, String(left.samples.length));
  assert.equal(left.rate, rate);
  assert.equal(left.where.room, "r1");
  const want = tone(left.samples.length);
  assert.ok(left.samples.every((v, i) => Math.abs(v - want[i]) < 0.001));
  await dropTake(d, left.id);
  assert.equal(d.files.size, 0);
  assert.deepEqual(await unfinishedTakes(d, 1e9), []);
});

test("one still being sung in another window is left alone", async () => {
  const d = device();
  let now = 5000;
  const live = liveTakes(d, { clock: () => now }).begin(rate, null);
  await sing(live, 2);
  assert.deepEqual(await unfinishedTakes(d, now + 3000), []);
  assert.equal((await unfinishedTakes(d, now + 20000)).length, 1);
});

test("a take stopped in the ordinary way leaves nothing behind; the count-in before it is not part of it", async () => {
  const d = device();
  const live = liveTakes(d, { keepMs: 0 }).begin(rate, null);
  await sing(live, 2);
  live.discard();
  await sing(live, 1);
  assert.ok((await unfinishedTakes(d, Date.now() + 60000))[0].samples.length <= rate);
  await live.end();
  assert.equal(d.files.size, 0);
  assert.deepEqual(d.store.get("liveTakes", []), []);
});

test("closed in the very moment after it was stopped: found again only when it was not kept", async () => {
  for (const kept of [false, true]) {
    const d = device();
    let now = 1000;
    const live = liveTakes(d, { keepMs: 1e6, clock: () => now }).begin(rate, null);
    await sing(live, 2);
    live.end();
    await live.written();
    if (kept) addRefSound(d.store, { name: null, dur: 2, notes: [], peaks: "", blob: "b1" }, now + 500);
    assert.equal((await unfinishedTakes(d, now + 60000)).length, kept ? 0 : 1);
  }
});
