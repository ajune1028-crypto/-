import test from "node:test";
import assert from "node:assert/strict";
import { starred, toggleStar, houses, addHouse, updateHouse, removeHouse, putInHouse, takeOutOfHouse, housesOf, recentSearches, rememberSearch, forgetSearches, HOUSE_COLORS, HOUSE_ICONS } from "../src/houses.js";

const memoryStore = () => {
  const data = new Map();
  return { get: (k, d) => (data.has(k) ? structuredClone(data.get(k)) : d), set: (k, v) => data.set(k, structuredClone(v)) };
};

test("별표: a room is starred and unstarred on this device", () => {
  const store = memoryStore();
  assert.equal(starred(store).size, 0);
  assert.equal(toggleStar(store, "r1"), true);
  toggleStar(store, "r2");
  assert.deepEqual([...starred(store)], ["r1", "r2"]);
  assert.equal(toggleStar(store, "r1"), false);
  assert.deepEqual([...starred(store)], ["r2"]);
});

test("집: made with a name, a colour and an icon, kept in the order they were made; changed; taken down", () => {
  const store = memoryStore();
  const a = addHouse(store, { name: "우리 가족", color: "pink", icon: "heart" }, 1000);
  const b = addHouse(store, { name: "", color: "nope", icon: "nope" }, 2000);
  assert.deepEqual(houses(store).map((x) => [x.name, x.color, x.icon]), [["우리 가족", "pink", "heart"], ["집", HOUSE_COLORS[0][0], HOUSE_ICONS[0]]], "a house needs a name, a colour and an icon it knows");
  updateHouse(store, b.id, { name: "노래들", color: "blue", icon: "note" });
  assert.deepEqual(houses(store)[1], { ...houses(store)[1], name: "노래들", color: "blue", icon: "note" });
  removeHouse(store, a.id);
  assert.deepEqual(houses(store).map((x) => x.id), [b.id]);
});

// The owner, 25 December: "집 중복으로 넣을 수 있게 만들어주고… 처음에 넣은 게 1번… 나중에 넣은 게 2번".
test("a room can be in several houses, kept in the order it was put into them; put in again it stays where it was", () => {
  const store = memoryStore();
  const a = addHouse(store, { name: "가", color: "green", icon: "home" });
  const b = addHouse(store, { name: "나", color: "blue", icon: "note" });
  const c = addHouse(store, { name: "다", color: "pink", icon: "note" });
  assert.deepEqual(housesOf(store, "r1"), []);
  putInHouse(store, "r1", c.id, 100);
  putInHouse(store, "r1", a.id, 200);
  putInHouse(store, "r2", a.id, 250);
  putInHouse(store, "r1", b.id, 300);
  assert.deepEqual(housesOf(store, "r1").map((x) => x.name), ["다", "가", "나"], "in the order it was put, not the order they were built");
  putInHouse(store, "r1", c.id, 400);
  assert.deepEqual(housesOf(store, "r1").map((x) => x.name), ["다", "가", "나"]);
  assert.deepEqual(houses(store).find((x) => x.id === a.id).rooms, ["r1", "r2"], "a house holds a room once");
});

test("taken out of one house a room stays in the others; taken out of all it is on its own; a house taken down lets its rooms go", () => {
  const store = memoryStore();
  const a = addHouse(store, { name: "가", color: "green", icon: "home" });
  const b = addHouse(store, { name: "나", color: "blue", icon: "note" });
  putInHouse(store, "r1", a.id, 100);
  putInHouse(store, "r1", b.id, 200);
  takeOutOfHouse(store, "r1", a.id);
  assert.deepEqual(housesOf(store, "r1").map((x) => x.name), ["나"]);
  putInHouse(store, "r1", a.id, 300);
  assert.deepEqual(housesOf(store, "r1").map((x) => x.name), ["나", "가"], "put back, it is the latest");
  // (되돌리기: put back where it was among them.)
  takeOutOfHouse(store, "r1", b.id);
  putInHouse(store, "r1", b.id, 200);
  assert.deepEqual(housesOf(store, "r1").map((x) => x.name), ["나", "가"]);
  takeOutOfHouse(store, "r1");
  assert.deepEqual(housesOf(store, "r1"), []);
  putInHouse(store, "r1", b.id, 500);
  removeHouse(store, b.id);
  assert.deepEqual(housesOf(store, "r1"), []);
});

test("houses kept before a room could be in several (no times): the order they were built", () => {
  const store = memoryStore();
  store.set("houses", [{ id: "h1", name: "가", color: "green", icon: "home", rooms: ["r1"], at: 1 }, { id: "h2", name: "나", color: "blue", icon: "home", rooms: [], at: 2 }]);
  putInHouse(store, "r1", "h2", 50);
  assert.deepEqual(housesOf(store, "r1").map((x) => x.id), ["h1", "h2"]);
});

test("a house's colour can be any colour, written as #rrggbb; anything else is not a colour", () => {
  const store = memoryStore();
  const a = addHouse(store, { name: "가", color: "#12ab9f", icon: "home" });
  assert.equal(houses(store)[0].color, "#12ab9f");
  updateHouse(store, a.id, { color: "url(x)" });
  assert.equal(houses(store)[0].color, "#12ab9f");
});

test("recent searches: newest first, no repeats, as many as the setting keeps; forgotten at once", () => {
  const store = memoryStore();
  for (const q of ["쇼", "노래", "쇼", "  ", "산책"]) rememberSearch(store, q, 5);
  assert.deepEqual(recentSearches(store, 5), ["산책", "쇼", "노래"]);
  for (let i = 0; i < 12; i++) rememberSearch(store, "q" + i, 5);
  assert.equal(recentSearches(store, 5).length, 5);
  assert.deepEqual(recentSearches(store, 5)[0], "q11");
  rememberSearch(store, "많이", 10);
  assert.equal(recentSearches(store, 10).length, 6, "a larger setting keeps more from now on");
  forgetSearches(store);
  assert.deepEqual(recentSearches(store, 5), []);
});

test("a room's words are kept for searching (the end of a long one); only so many rooms", async () => {
  const { keepRoomWords, roomWords } = await import("../src/houses.js");
  const store = memoryStore();
  keepRoomWords(store, "r1", "오늘은 쇼타로랑 산책", 1);
  keepRoomWords(store, "r2", "가".repeat(9000) + "끝", 2);
  assert.equal(roomWords(store).r1.text, "오늘은 쇼타로랑 산책");
  assert.ok(roomWords(store).r2.text.endsWith("끝") && roomWords(store).r2.text.length === 8000);
  for (let i = 0; i < 100; i++) keepRoomWords(store, "x" + i, "글", 10 + i);
  assert.equal(Object.keys(roomWords(store)).length, 80);
  assert.equal(roomWords(store).r1, undefined, "the oldest go first");
});

// The owner (3 December): "사진도 모아 보는, 그리고 어디 텍스트에 있었는지": the photos hidden in a room's words,
// kept (small) when one leaves it, for 햇살's 사진 and for 찾기 (내용).
test("a room's photos are kept with their words, newest first across rooms; small pictures within a budget, the oldest keep only their words", async () => {
  const { keepRoomPhotos, roomPhotos, PHOTO_BUDGET } = await import("../src/houses.js");
  const store = memoryStore();
  const photo = (id, at, size = 1000) => ({ id, day: "2026-12-03", word: "바다", before: "우리 ", after: " 갔던", by: "m1", who: "가람", color: 2, at, thumb: "data:image/jpeg;base64," + "A".repeat(size) });
  keepRoomPhotos(store, "r1", [photo("p1", 10), photo("p2", 30)]);
  keepRoomPhotos(store, "r2", [photo("p3", 20)]);
  assert.deepEqual(roomPhotos(store).map((p) => [p.room, p.id]), [["r1", "p2"], ["r2", "p3"], ["r1", "p1"]]);
  // Kept again when the room is left: deleted ones go.
  keepRoomPhotos(store, "r1", [photo("p2", 30)]);
  assert.deepEqual(roomPhotos(store).map((p) => p.id), ["p2", "p3"]);
  // Too many pictures: the newest keep theirs, the oldest only their words.
  const many = Array.from({ length: 12 }, (_, i) => photo("m" + i, 100 + i, Math.ceil(PHOTO_BUDGET / 8)));
  keepRoomPhotos(store, "r3", many);
  const kept = roomPhotos(store);
  const withPicture = kept.filter((p) => p.thumb);
  assert.ok(withPicture.length >= 6 && withPicture.length < kept.length, "some lose their picture: " + withPicture.length);
  assert.ok(withPicture.every((p) => p.at >= Math.min(...kept.filter((q) => !q.thumb).map((q) => q.at))), "the newest keep theirs");
  assert.ok(kept.every((p) => p.word === "바다" && p.room), "all keep their words and room");
  // Nothing but small pictures is taken.
  keepRoomPhotos(store, "r4", [{ ...photo("x", 5), thumb: "javascript:alert(1)" }]);
  assert.equal(roomPhotos(store).find((p) => p.id === "x").thumb, null);
});
