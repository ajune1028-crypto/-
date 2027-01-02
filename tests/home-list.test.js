import { test } from "node:test";
import assert from "node:assert/strict";
import { listGroups, daysLine, rowWhen } from "../src/core/home-list.js";
import { lastThing, validLast } from "../src/core/room-last.js";

const now = Date.UTC(2026, 11, 26, 12, 0);
const D = 86400000;
const rows = [
  { id: "a", name: "일기", at: now - 3600000 }, { id: "b", name: "장보기", at: now - D }, { id: "c", name: "가사", at: now - 3 * D },
  { id: "d", name: "여행 10", at: now - 30 * D }, { id: "e", name: "여행 2", at: now - 400 * D, star: true },
];
const said = (g) => g.map((x) => [x.label, x.rows.map((r) => r.id).join("")]);

test("by day: starred first, then under the day each was worked on; the other way round turns the days", () => {
  assert.deepEqual(said(listGroups(rows, { now, tz: "UTC" })), [["별표", "e"], ["오늘", "a"], ["어제", "b"], ["2026년 12월", "c"], ["2026년 11월", "d"]]);
  assert.deepEqual(said(listGroups(rows, { back: true, now, tz: "UTC" })), [["별표", "e"], ["2026년 11월", "d"], ["2026년 12월", "c"], ["어제", "b"], ["오늘", "a"]]);
});

test("by name: 가나다, numbers as numbers", () => {
  const plain = rows.map((r) => ({ ...r, star: false }));
  assert.deepEqual(said(listGroups(plain, { by: "name", now })), [["", "cedab"]]);
  assert.deepEqual(said(listGroups(plain, { by: "name", back: true, now })), [["", "badec"]]);
});

test("by house: my houses are the folders, a room in two is in both, what is in none comes last; an empty house is not shown", () => {
  const houses = [{ id: "h1", name: "가족", rooms: ["b", "a"] }, { id: "h2", name: "우리", rooms: ["a", "e"] }, { id: "h3", name: "빈 집", rooms: [] }];
  assert.deepEqual(said(listGroups(rows, { by: "house", houses, now })), [["가족", "ab"], ["우리", "ea"], ["", "cd"]]);
  assert.deepEqual(said(listGroups(rows, { by: "house", houses: [], now })), [["", "eabcd"]]);
});

test("when is said once: the time under 오늘·어제·그제, the day under its month; all of it where no line says the day", () => {
  assert.equal(rowWhen(now - 3600000, "day", now, "UTC"), "11:00");
  assert.equal(rowWhen(now - D, "day", now, "UTC"), "12:00");
  assert.equal(rowWhen(now - 2 * D, "day", now, "UTC"), "12:00");
  assert.equal(daysLine(now - 2 * D, now, "UTC").label, "그제");
  assert.equal(rowWhen(now - D, "name", now, "UTC"), "어제 낮");
  assert.equal(rowWhen(now - 3 * D, "day", now, "UTC"), "23일 수");
  assert.equal(rowWhen(now - 3 * D, "name", now, "UTC"), "2026년 12월 23일 수");
  assert.equal(rowWhen(now - 30 * D, "day", now, "UTC"), "26일 목");
  assert.equal(rowWhen(now - 400 * D, "house", now, "UTC"), "2025년 11월 21일 금");
  assert.equal(daysLine(now + 5000, now, "UTC").label, "오늘");
});

test("what was done last, in its own words", () => {
  const ch = (text, by, at) => [...text].map((v, i) => ({ v, by, at: at + i }));
  const chars = [...ch("바다 보면서", "me", 100), { v: "\n", by: "me", at: 106 }, ...ch("모래 놀이 장난감", "ha", 500), { v: "\n", by: "ha", at: 600 }, ...ch("모자", "me", 200)];
  assert.deepEqual(lastThing({ sheets: [{ chars }] }), { k: "words", t: "모래 놀이 장난감", by: "ha", at: 508 });
  assert.equal(lastThing({ sheets: [{ chars, photos: [{ by: "me", at: 900 }] }] }).k, "photo");
  assert.deepEqual(lastThing({ clips: [{ name: "후렴", by: "da", at: 9 }, { name: "1절", by: "me", at: 3 }] }), { k: "sound", t: "후렴", by: "da", at: 9 });
  assert.deepEqual(lastThing({ cards: [{ kind: "note", text: " ", by: "me", at: 9 }, { kind: "song", name: "흥얼", by: "me", at: 3 }] }), { k: "sound", t: "흥얼", by: "me", at: 3 });
  assert.equal(lastThing({}), null);
  assert.deepEqual(validLast({ k: "words", t: "가", n: "하늘", c: 2, x: 1 }), { k: "words", t: "가", n: "하늘", c: 2 });
  assert.equal(validLast({ k: "?" }), null);
});
