// What 나의 고유 코드 carries to my other devices (sync/me-place.js): rooms, houses, stars and the
// settings that are mine wherever I am - now also where the line between 일상 and 창작 stands (a share
// of the width, the same on a phone and a tablet). A board's arrangement stays on its device: its
// cells are counted from that screen's width.
import { test } from "node:test";
import assert from "node:assert/strict";
import { thingsOf, putOn, knows, startMyPlace } from "../src/sync/me-place.js";
import { itemsNow, ledgerOf, mergeBundles, viewOf } from "../src/core/me.js";
import { openStore, rememberRoom } from "../src/identity.js";
import { housesOf, updateHouse, putInHouse, takeOutOfHouse } from "../src/houses.js";
import { memoryStorage, LocalTransport } from "../src/sync/local.js";

test("the line between the halves goes with my code; a board's cells stay on the device", () => {
  const here = openStore(memoryStorage());
  here.set("settings", { homeSplit: 0.58, roomView: "board" });
  here.set("homeBoard", { r1: [0, 0, 1, 1] });
  const things = thingsOf(here);
  assert.equal(things.get("set:homeSplit"), 0.58);
  assert.equal(things.get("set:roomView"), "board");
  assert.ok(![...things.keys()].some((k) => k.includes("homeBoard")), "the board's cells are this device's");
  const there = openStore(memoryStorage());
  const changed = putOn(there, { rooms: [], houses: [], stars: [], settings: { homeSplit: 0.58 } });
  assert.deepEqual(changed, ["homeSplit"]);
  assert.equal(there.get("settings", {}).homeSplit, 0.58);
});

// A room can be in several houses (25 December); which one it went into first is what puts its colour on the left.
test("which house a room went into first goes with my code too", () => {
  const here = openStore(memoryStorage());
  here.set("houses", [{ id: "h1", name: "가족", color: "yellow", icon: "home", rooms: ["r1"], put: { r1: 200 }, at: 1 }, { id: "h2", name: "여행", color: "blue", icon: "leaf", rooms: ["r1", "r2"], put: { r1: 100 }, at: 2 }]);
  const view = { rooms: [], stars: [], settings: {}, houses: [...thingsOf(here)].filter(([k]) => k.startsWith("house:")).map(([k, v]) => ({ id: k.slice(6), ...v })) };
  const there = openStore(memoryStorage());
  putOn(there, view);
  assert.deepEqual(housesOf(there, "r1").map((x) => x.name), ["여행", "가족"], "in the order they were put, not built");
  assert.deepEqual(housesOf(there, "r2").map((x) => x.name), ["여행"], "one put in before times were kept is there all the same");
});

// The owner's purpose (25 December): a house will hold more than rooms, unused rooms will be kept apart, files will lie
// beside rooms. A device still on this version must not wipe out what a later one has added: it does not know it, so it
// leaves it as it is.
test("what a later version of the app added goes through this one untouched", () => {
  const later = [
    { key: "house:h1", at: 5, v: { name: "가족", files: ["f1"], color: "yellow", icon: "heart", rooms: ["r1"], at: 1, inside: "h9" } },
    { key: "room:r1", at: 5, v: { kind: "daily-text", away: 2026, name: "일기", memberId: "m1", at: 3 } },
    { key: "file:f1", at: 5, v: { name: "계획.pdf" } },
    { key: "set:notYetKnown", at: 5, v: "x" },
    { key: "set:theme", at: 5, v: "dark" },
  ];
  const store = openStore(memoryStorage());
  putOn(store, viewOf(later));
  // Nothing done here: nothing is written anew.
  const quiet = itemsNow(thingsOf(store), ledgerOf(later), 100, knows);
  assert.ok(quiet.items.every((it) => it.at === 5 && !it.gone), JSON.stringify(quiet.items.filter((it) => it.at !== 5 || it.gone)));
  // The house renamed and a room put into it here, and the room visited: their other things are still there.
  updateHouse(store, "h1", { name: "우리 집" });
  putInHouse(store, "r2", "h1", 1);
  rememberRoom(store, { id: "r1", kind: "daily-text", name: "일기", memberId: "m1" }, 4);
  const mine = itemsNow(thingsOf(store), quiet.ledger, 200, knows);
  const all = Object.fromEntries(mergeBundles([{ items: later }, mine]).items.map((it) => [it.key, it]));
  assert.deepEqual(all["house:h1"].v, { name: "우리 집", files: ["f1"], color: "yellow", icon: "heart", rooms: ["r1", "r2"], at: 1, inside: "h9", put: { r2: 1 } });
  assert.deepEqual([all["room:r1"].v.away, all["file:f1"].v.name, all["set:notYetKnown"].v], [2026, "계획.pdf", "x"]);
  // What this version does know and took away is gone, as ever.
  store.set("houses", []);
  const less = itemsNow(thingsOf(store), mine.ledger, 300, knows);
  assert.equal(less.items.find((it) => it.key === "house:h1").gone, true);
});

// Home draws itself again when it hears "me-changed", so it is said only when something is different: a room put into a
// house here came back from my own place a second later as a change, and the room held just then was lost to the hand.
test("what this device did itself is no news to it; what another did is", async () => {
  const store = openStore(memoryStorage());
  store.set("rooms", [{ id: "r1", kind: "daily-text", name: "일기", memberId: "m1", at: 1 }]);
  store.set("houses", [{ id: "h1", name: "가족", color: "yellow", icon: "home", rooms: [], at: 1 }, { name: "여행", id: "h2", color: "blue", rooms: [], icon: "leaf" }]);
  const told = [];
  const events = { emit: (name, detail) => name === "me-changed" && told.push(detail) };
  const transport = new LocalTransport({ ns: "my-own-hand", storage: memoryStorage() });
  const mine = startMyPlace({ store, ready: Promise.resolve(transport), events, pollMs: 1e6 });
  const settled = async () => { for (let i = 0; i < 200 && mine.status().kind !== "ok"; i++) await new Promise((r) => setTimeout(r, 5)); await mine.syncNow(); };
  try {
    await settled();
    told.length = 0;
    putInHouse(store, "r1", "h1", 5);
    await mine.syncNow();
    takeOutOfHouse(store, "r1", "h1");
    await mine.syncNow();
    putInHouse(store, "r1", "h2", 6);
    updateHouse(store, "h1", { color: "pink" });
    await mine.syncNow();
    assert.deepEqual(told, [], "nothing changed here but by my own hand");
  } finally {
    mine.stop();
    transport.close();
  }
});

test("how much of a room shows on home is mine wherever I am", () => {
  const here = openStore(memoryStorage());
  here.set("settings", { homePreview: "some" });
  assert.equal(thingsOf(here).get("set:homePreview"), "some");
});
