import test from "node:test";
import assert from "node:assert/strict";
import { dayKey, dayLabel, hourLabel, stampWords } from "../src/core/time.js";

const at = (iso) => Date.parse(iso);

test("dayKey respects the room time zone", () => {
  assert.equal(dayKey(at("2026-11-10T15:30:00Z"), "Asia/Seoul"), "2026-11-11");
  assert.equal(dayKey(at("2026-11-10T15:30:00Z"), "UTC"), "2026-11-10");
  assert.equal(dayKey(at("2026-11-10T14:59:59Z"), "Asia/Seoul"), "2026-11-10");
});

test("an unknown time zone falls back to UTC instead of throwing", () => {
  assert.equal(dayKey(at("2026-11-10T15:30:00Z"), "Nowhere/Land"), "2026-11-10");
});

test("dayLabel reads as month, day and weekday", () => {
  assert.equal(dayLabel("2026-11-10"), "11월 10일 화요일");
  assert.equal(dayLabel("2026-01-04"), "1월 4일 일요일");
});

test("hourLabel uses 오전 and 오후 with a 12-hour number", () => {
  assert.equal(hourLabel(at("2026-11-10T06:00:00Z"), "Asia/Seoul"), "오후 3시");
  assert.equal(hourLabel(at("2026-11-10T15:10:00Z"), "Asia/Seoul"), "오전 12시");
  assert.equal(hourLabel(at("2026-11-10T03:00:00Z"), "Asia/Seoul"), "오후 12시");
  assert.equal(hourLabel(at("2026-11-10T00:59:00Z"), "Asia/Seoul"), "오전 9시");
});


test("a card says the day first: today, yesterday, then the date with its weekday, then its year", async () => {
  const { dayWords } = await import("../src/core/time.js");
  const now = new Date(2026, 11, 25, 18, 0).getTime(); // Friday, 25 December
  const at = (...a) => new Date(...a).getTime();
  assert.deepEqual(dayWords(at(2026, 11, 25, 7, 16), now), { day: "오늘", tail: "아침", clock: "7:16", fresh: true });
  assert.deepEqual(dayWords(at(2026, 11, 25, 12, 5), now), { day: "오늘", tail: "낮", clock: "12:05", fresh: true });
  assert.deepEqual(dayWords(now - 20000, now), { day: "방금", tail: "", clock: "", fresh: true });
  assert.deepEqual(dayWords(at(2026, 11, 24, 21, 40), now), { day: "어젯밤", tail: "", clock: "9:40", fresh: false });
  assert.deepEqual(dayWords(at(2026, 11, 24, 18, 5), now), { day: "어제", tail: "저녁", clock: "6:05", fresh: false });
  assert.deepEqual(dayWords(at(2026, 11, 25, 0, 30), now), { day: "오늘", tail: "새벽", clock: "12:30", fresh: true });
  assert.deepEqual(dayWords(at(2026, 11, 23, 9, 0), now), { day: "12월 23일", short: "12. 23.", tail: "수", clock: "", fresh: false });
  assert.deepEqual(dayWords(at(2025, 2, 1, 9, 0), now), { day: "2025. 3. 1.", short: "25. 3. 1.", tail: "토", clock: "", fresh: false });
  assert.equal(dayWords(0, now), null);
  assert.equal(dayWords(undefined, now), null);
});

test("a stamp in the guest book says its day and its time as short as can be", () => {
  const now = new Date(2026, 11, 25, 22, 0).getTime();
  const at = (...d) => stampWords(new Date(...d).getTime(), now);
  assert.deepEqual(at(2026, 11, 25, 7, 5), { day: "오늘", time: "오전 7:05" });
  assert.deepEqual(at(2026, 11, 24, 14, 39), { day: "어제", time: "오후 2:39" });
  assert.deepEqual(at(2026, 11, 12, 0, 9), { day: "12.12", time: "오전 12:09" });
  assert.deepEqual(at(2025, 2, 1, 12, 0), { day: "25.3.1", time: "오후 12:00" });
});
