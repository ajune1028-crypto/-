// What 나의 고유 코드 carries to my other devices (sync/me-place.js): rooms, houses, stars and the
// settings that are mine wherever I am - also where the line between 일상 and 창작 stands (a share
// of the width, the same on a phone and a tablet), and how the rooms stand on the board and are dressed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { thingsOf, putOn, knows, startMyPlace, boardSpots } from "../src/sync/me-place.js";
import { itemsNow, ledgerOf, mergeBundles, viewOf, newMyCode } from "../src/core/me.js";
import { openStore, rememberRoom, readUpTo, unreadRooms } from "../src/identity.js";
import { housesOf, updateHouse, putInHouse, takeOutOfHouse } from "../src/houses.js";
import { memoryStorage, LocalTransport } from "../src/sync/local.js";

test("the line between the halves goes with my code", () => {
  const here = openStore(memoryStorage());
  here.set("settings", { homeSplit: 0.58, roomView: "board" });
  const things = thingsOf(here);
  assert.equal(things.get("set:homeSplit"), 0.58);
  assert.equal(things.get("set:roomView"), "board");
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

// The owner, 1 January: "방대하면 없어지거나..막..그런가능성과 진짜 잘 되었고 적용이 되었는지도". The whole list of what is mine used to go to
// my place as one sealed piece at every change; past the store's limit of one document it was refused, for good, and
// whatever came after was on this device only.
const LIMIT = 256 * 1024;
/** A store that refuses an op longer than it takes, as the real one does, and counts what was written. */
function narrow(storage, ns) {
  const transport = new LocalTransport({ ns, storage });
  const wrote = { chars: 0, refused: 0 };
  const open = transport.openRoom.bind(transport);
  transport.openRoom = async (id) => {
    const channel = await open(id);
    if (!channel) return channel;
    const append = channel.append.bind(channel);
    channel.append = async (doc, ops) => {
      const size = JSON.stringify(ops).length;
      if (ops.some((op) => JSON.stringify(op).length > LIMIT - 2000)) { wrote.refused++; throw new Error("too large"); }
      wrote.chars += size;
      return append(doc, ops);
    };
    return channel;
  };
  return { transport, wrote };
}
const silent = { emit() {} };
async function until(fn) { for (let i = 0; i < 2000 && !fn(); i++) await new Promise((r) => setTimeout(r, 5)); assert.ok(fn(), "in time"); }

test("a very large home is all in my place, and a new device gets every bit of it", async () => {
  const storage = memoryStorage();
  const here = openStore(memoryStorage());
  const big = {
    rooms: Array.from({ length: 1500 }, (_, i) => ({ id: "room" + i + "abcdefgh", kind: "daily-text", name: "우리 방 " + i, memberId: "m" + i, at: i + 1 })),
    notes: Array.from({ length: 800 }, (_, i) => ({ id: "note" + i, key: "k".repeat(32), title: "적은 것 " + i, at: i + 1 })),
    profiles: Array.from({ length: 12 }, (_, i) => ({ id: "p" + i, name: "나" + i, face: "data:image/jpeg;base64," + "A".repeat(15000), at: i + 1 })),
  };
  for (const [k, v] of Object.entries(big)) here.set(k, v);
  const one = narrow(storage, "big-home");
  const mine = startMyPlace({ store: here, ready: Promise.resolve(one.transport), events: silent, pollMs: 1e6 });
  try {
    await until(() => mine.status().kind === "ok" || one.wrote.refused);
    assert.equal(one.wrote.refused, 0, "nothing was refused");
    const first = one.wrote.chars;
    // One more room: only that is written, not the whole home again.
    here.set("rooms", [...here.get("rooms", []), { id: "theNewest", kind: "creative-song", name: "새 노래", memberId: "m", at: 9999 }]);
    await mine.syncNow();
    assert.ok(one.wrote.chars - first < 4000, "wrote " + (one.wrote.chars - first));
    // And when nothing changed, nothing is written.
    const still = one.wrote.chars;
    await mine.syncNow();
    assert.equal(one.wrote.chars, still);
  } finally { mine.stop(); one.transport.close(); }

  const there = openStore(memoryStorage());
  there.set("me", here.get("me", null));
  const two = narrow(storage, "big-home");
  const other = startMyPlace({ store: there, ready: Promise.resolve(two.transport), events: silent, pollMs: 1e6 });
  try {
    await until(() => other.status().kind === "ok");
    const sorted = (s) => JSON.stringify([...thingsOf(s)].filter(([k]) => !k.startsWith("set:")).sort(([a], [b]) => (a < b ? -1 : 1)));
    assert.equal(there.get("rooms", []).length, 1501);
    assert.ok(sorted(there) === sorted(here), "the same home, thing for thing");
  } finally { other.stop(); two.transport.close(); }
});

test("a place written by an earlier version of the app (one piece per device) is read as before", async () => {
  const { sealFor, placeOf } = await import("../src/core/me.js");
  const { myCodeOf } = await import("../src/identity.js");
  const storage = memoryStorage();
  const store = openStore(memoryStorage());
  const code = myCodeOf(store).code;
  const transport = new LocalTransport({ ns: "old-place", storage });
  const place = await placeOf(code);
  await transport.createRoom({ id: place, kind: "me", name: "" });
  const channel = await transport.openRoom(place);
  const piece = (at, name) => sealFor(code, { items: [{ key: "room:r1", at, v: { kind: "daily-text", name, memberId: "m1", at } }] });
  await channel.append("bundles", [{ t: "b", dev: "dOld", at: 1, sealed: await piece(1, "일기") }, { t: "b", dev: "dOld", at: 2, sealed: await piece(2, "새 일기") }]);
  channel.close();
  const mine = startMyPlace({ store, ready: Promise.resolve(transport), events: silent, pollMs: 1e6 });
  try {
    await until(() => mine.status().kind === "ok");
    assert.deepEqual(store.get("rooms", []).map((r) => r.name), ["새 일기"]);
  } finally { mine.stop(); transport.close(); }
});

// The owner, 2 January: "그 코드로 들어갔더니 방의 배열과 크기와 막 어떻게 꾸몄는지 그런 거는 1도 안 같이 갔어. 그리고 아직 안 본 방이라고 뜨네".
const DRESS = { homeBoard: { r1: [0, 0, 2, 2, 1], r2: [0, 2, 1, 1] }, homeLooks: { r1: { s: "heart", w: "door" } }, "door:r1": { img: "data:image/jpeg;base64,AAAA", from: null } };
function newScreen(code, kind = "s") {
  const store = openStore(memoryStorage());
  store.set("me", { code, at: 1, shown: true });
  store.set("screenKind", kind);
  return store;
}
function homeOf(code, put = {}) {
  const store = newScreen(code);
  for (const id of ["r1", "r2"]) rememberRoom(store, { id, kind: "daily-text", name: id, memberId: "m1" }, 5);
  for (const [k, v] of Object.entries(put)) store.set(k, v);
  return store;
}
async function meet(t, server, store) {
  const transport = new LocalTransport({ ns: server.ns ||= "dress" + Math.random(), storage: server });
  const me = startMyPlace({ store, ready: Promise.resolve(transport), events: null, pollMs: 1e6 });
  t.after(() => { me.stop(); transport.close?.(); });
  for (let i = 0; i < 400 && me.status().kind !== "ok"; i++) await new Promise((r) => setTimeout(r, 5));
  assert.equal(me.status().kind, "ok");
  await me.syncNow();
  return me;
}
const dressOf = (s) => ({ homeBoard: s.get("homeBoard", {}), homeLooks: s.get("homeLooks", {}), "door:r1": s.get("door:r1", null) });

test("where my rooms stand, how large, and how I dressed them come along with my code", async (t) => {
  const code = newMyCode();
  const server = memoryStorage();
  const a = homeOf(code, DRESS);
  const one = await meet(t, server, a);
  const b = newScreen(code);
  const two = await meet(t, server, b);
  assert.deepEqual(dressOf(b), DRESS);
  // Changed on one, changed on the other; taken down on one, down on the other.
  b.set("homeBoard", { r1: [0, 0, 2, 2, 1], r2: [1, 3, 1, 2] });
  b.set("homeLooks", {});
  b.remove("door:r1");
  await two.syncNow();
  await one.syncNow();
  assert.deepEqual(dressOf(a), { homeBoard: { r1: [0, 0, 2, 2, 1], r2: [1, 3, 1, 2] }, homeLooks: {}, "door:r1": null });
});

test("two devices that kept their own until now: the one where more was arranged stays, whichever is opened first", async (t) => {
  const plain = { homeBoard: { r1: [0, 0, 3, 2], r2: [0, 2, 3, 2] } };
  for (const first of [0, 1]) {
    const code = newMyCode();
    const server = memoryStorage();
    const stores = [homeOf(code, DRESS), homeOf(code, plain)];
    // (Both had met before: each has its ledger.)
    for (const s of stores) s.set("meLedger", {});
    const order = first ? [stores[1], stores[0]] : stores;
    const running = [await meet(t, server, order[0]), await meet(t, server, order[1])];
    await running[0].syncNow();
    for (const s of stores) assert.deepEqual(dressOf(s), DRESS, "opened first: " + first);
  }
});

test("a phone's board and a tablet's are each their own; one with none yet begins from the other's", async (t) => {
  const code = newMyCode();
  const server = memoryStorage();
  const phone = homeOf(code, { homeBoard: DRESS.homeBoard });
  const one = await meet(t, server, phone);
  const pad = newScreen(code, "l");
  const two = await meet(t, server, pad);
  assert.deepEqual(boardSpots(pad), DRESS.homeBoard);
  const wide = { r1: [5, 0, 3, 2], r2: [0, 0, 3, 2] };
  pad.set("homeBoard", wide);
  await two.syncNow();
  await one.syncNow();
  assert.deepEqual(boardSpots(phone), DRESS.homeBoard, "the phone's is as it was");
  const newPad = newScreen(code, "l");
  await meet(t, server, newPad);
  assert.deepEqual(boardSpots(newPad), wide);
});

test("a photo that finds no room on a full device is not taken off my other devices", async (t) => {
  const code = newMyCode();
  const server = memoryStorage();
  const a = homeOf(code, DRESS);
  const one = await meet(t, server, a);
  const b = newScreen(code);
  b.trySet = () => false;
  const two = await meet(t, server, b);
  assert.equal(b.get("door:r1", null), null);
  await two.syncNow();
  await one.syncNow();
  assert.deepEqual(a.get("door:r1", null), DRESS["door:r1"]);
});

test("a room opened on another device since is to be read here; one left here is not", () => {
  const s = openStore(memoryStorage());
  rememberRoom(s, { id: "seen", kind: "daily-text", name: "a", memberId: "m" }, 5);
  s.set("roomWords", { seen: { text: "a", at: 5 } });
  rememberRoom(s, { id: "never", kind: "daily-text", name: "b", memberId: "m" }, 6);
  rememberRoom(s, { id: "here", kind: "daily-text", name: "c", memberId: "m", local: true }, 7);
  assert.deepEqual(unreadRooms(s).map((r) => r.id), ["never"]);
  readUpTo(s, "never");
  assert.deepEqual(unreadRooms(s), []);
  rememberRoom(s, { id: "seen", kind: "daily-text", name: "a", memberId: "m" }, 9);
  assert.deepEqual(unreadRooms(s).map((r) => r.id), ["seen"]);
});
