// What was thrown out can be taken out again (the owner, 26 December: "자기 녹음이 막 사라지면 어떡하지 이런 느낌").
import { test } from "node:test";
import assert from "node:assert/strict";
import { addRefSound, refSounds, throwRefSound, thrownSounds, bringBackSound } from "../src/reference.js";
import { copyItem, basketItems, removeFromBasket, putBackInBasket } from "../src/clipboard.js";
import { openStore, rememberRoom, forgetRoom, bringBackRoom } from "../src/identity.js";
import { memoryStorage } from "../src/sync/local.js";

const DAY = 86400000;
test("a recording thrown out waits thirty days, and comes back to its own place in the list", () => {
  const store = openStore(memoryStorage());
  const [a, b, c] = ["b1", "b2", "b3"].map((blob, i) => addRefSound(store, { name: blob, dur: 1, notes: [], peaks: "", blob }, 1000 + i));
  throwRefSound(store, b.id, 5000);
  assert.deepEqual(refSounds(store).map((s) => s.blob), ["b3", "b1"]);
  assert.deepEqual(thrownSounds(store, 6000).map((s) => s.blob), ["b2"]);
  assert.equal(bringBackSound(store, b.id).blob, "b2");
  assert.deepEqual(refSounds(store).map((s) => s.blob), ["b3", "b2", "b1"]);
  assert.deepEqual(thrownSounds(store, 6000), []);
  throwRefSound(store, a.id, 5000);
  assert.equal(thrownSounds(store, 5000 + 29 * DAY).length, 1);
  assert.equal(thrownSounds(store, 5000 + 31 * DAY).length, 0);
  assert.equal(bringBackSound(store, "nothing"), null);
  assert.ok(c);
});

test("taken out of the basket, and back where it was", () => {
  const store = openStore(memoryStorage());
  for (const text of ["하나", "둘", "셋"]) copyItem(store, { kind: "text", text }, null, text.length);
  const was = basketItems(store).map((e) => e.item.text);
  const out = removeFromBasket(store, basketItems(store)[1].id);
  assert.equal(basketItems(store).length, 2);
  putBackInBasket(store, out);
  assert.deepEqual(basketItems(store).map((e) => e.item.text), was);
});

test("a room taken off the list comes back with who I am in it, its star and its key", () => {
  const store = openStore(memoryStorage());
  rememberRoom(store, { id: "r1", kind: "daily-text", name: "일기", memberId: "m1" }, 5);
  rememberRoom(store, { id: "r2", kind: "daily-text", name: "둘", memberId: "m2" }, 6);
  store.set("rooms", store.get("rooms", []).map((r) => (r.id === "r1" ? { ...r, key: "k" } : r)));
  store.set("homeStars", ["r1"]);
  const before = JSON.stringify([store.get("rooms", []), store.get("homeStars", [])]);
  const out = forgetRoom(store, "r1");
  assert.equal(store.get("rooms", []).length, 1);
  bringBackRoom(store, out);
  assert.equal(JSON.stringify([store.get("rooms", []), store.get("homeStars", [])]), before);
});
