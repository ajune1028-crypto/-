import test from "node:test";
import assert from "node:assert/strict";
import { dayKey, dayLabel, dayWords, hourLabel, sayDay, sayMoment, sayWhen, stampWords } from "../src/core/time.js";

const at = (iso) => Date.parse(iso);

test("dayKey respects the room time zone", () => {
  assert.equal(dayKey(at("2026-11-10T15:30:00Z"), "Asia/Seoul"), "2026-11-11");
  assert.equal(dayKey(at("2026-11-10T15:30:00Z"), "UTC"), "2026-11-10");
  assert.equal(dayKey(at("2026-11-10T14:59:59Z"), "Asia/Seoul"), "2026-11-10");
});

test("an unknown time zone falls back to UTC instead of throwing", () => {
  assert.equal(dayKey(at("2026-11-10T15:30:00Z"), "Nowhere/Land"), "2026-11-10");
});

test("a day's name: its date and weekday in one letter, with its year from the third day before today on", () => {
  assert.equal(dayLabel("2026-12-26", "2026-12-26"), "12월 26일 토");
  assert.equal(dayLabel("2026-12-24", "2026-12-26"), "12월 24일 목");
  assert.equal(dayLabel("2026-12-23", "2026-12-26"), "2026년 12월 23일 수");
  assert.equal(dayLabel("2026-01-04", "2026-12-26"), "2026년 1월 4일 일");
  assert.equal(dayLabel("2026-11-10"), "2026년 11월 10일 화");
  // (Over the end of a month and of a year.)
  assert.equal(dayLabel("2026-12-31", "2027-01-02"), "12월 31일 목");
  assert.equal(dayLabel("2026-12-30", "2027-01-02"), "2026년 12월 30일 수");
});

test("hourLabel uses 오전 and 오후 with a 12-hour number", () => {
  assert.equal(hourLabel(at("2026-11-10T06:00:00Z"), "Asia/Seoul"), "오후 3시");
  assert.equal(hourLabel(at("2026-11-10T15:10:00Z"), "Asia/Seoul"), "오전 12시");
  assert.equal(hourLabel(at("2026-11-10T03:00:00Z"), "Asia/Seoul"), "오후 12시");
  assert.equal(hourLabel(at("2026-11-10T00:59:00Z"), "Asia/Seoul"), "오전 9시");
});


// The owner, 26 December: "3일전거부터는 몇년 몇월 몇일 몇요일 같은 거를 쓰라고… 거기서도 오후 낮과 그런 거 쓰지말고", "수요일에서 요일을 빼".
test("when something was, one rule for the whole house: 오늘·어제·그제 with the time of that day; from the third day on its whole date, and no time of day", () => {
  const now = new Date(2026, 11, 25, 18, 0).getTime(); // Friday, 25 December
  const at = (...a) => new Date(...a).getTime();
  assert.deepEqual(dayWords(at(2026, 11, 25, 7, 16), now), { day: "오늘", tail: "아침", fresh: true });
  assert.deepEqual(dayWords(at(2026, 11, 25, 12, 5), now), { day: "오늘", tail: "낮", fresh: true });
  assert.deepEqual(dayWords(now - 20000, now), { day: "방금", tail: "", fresh: true });
  assert.deepEqual(dayWords(at(2026, 11, 24, 21, 40), now), { day: "어제", tail: "밤", fresh: false });
  assert.deepEqual(dayWords(at(2026, 11, 24, 18, 5), now), { day: "어제", tail: "저녁", fresh: false });
  assert.deepEqual(dayWords(at(2026, 11, 25, 0, 30), now), { day: "오늘", tail: "새벽", fresh: true });
  assert.deepEqual(dayWords(at(2026, 11, 23, 9, 0), now), { day: "그제", tail: "아침", fresh: false });
  assert.deepEqual(dayWords(at(2026, 11, 22, 9, 0), now), { year: "2026년", day: "12월 22일", tail: "화", fresh: false });
  assert.deepEqual(dayWords(at(2026, 11, 3, 23, 0), now), { year: "2026년", day: "12월 3일", tail: "목", fresh: false });
  assert.deepEqual(dayWords(at(2025, 2, 1, 9, 0), now), { year: "2025년", day: "3월 1일", tail: "토", fresh: false });
  assert.equal(dayWords(0, now), null);
  assert.equal(dayWords(undefined, now), null);
  // In one line, where it is only words.
  assert.equal(sayWhen(at(2026, 11, 24, 18, 5), now), "어제 저녁");
  assert.equal(sayWhen(at(2026, 11, 22, 9, 0), now), "2026년 12월 22일 화");
  assert.equal(sayWhen(now, now), "방금");
  assert.equal(sayWhen(0, now), "");
  // A day by its key, which has no time of day at all.
  assert.equal(sayDay("2026-12-25", now), "오늘");
  assert.equal(sayDay("2026-12-23", now), "그제");
  assert.equal(sayDay("2026-12-22", now), "2026년 12월 22일 화");
  // Whatever the day and the hour: from the third day on no word for a time of day, nor '요일'.
  for (let h = 72; h < 24 * 800; h += 7) {
    const said = sayWhen(now - h * 3600000 - 18 * 3600000, now);
    assert.match(said, /^\d{4}년 \d{1,2}월 \d{1,2}일 [일월화수목금토]$/, said);
  }
});

test("a moment, where its minute counts: 오전 and 오후 only for the days one says by name", () => {
  const now = Date.parse("2026-12-25T09:00:00Z"); // 18:00 in Seoul
  assert.equal(sayMoment(Date.parse("2026-12-25T06:12:00Z"), "Asia/Seoul", now), "오늘 오후 3:12");
  assert.equal(sayMoment(Date.parse("2026-12-23T15:05:00Z"), "Asia/Seoul", now), "어제 오전 12:05");
  assert.equal(sayMoment(Date.parse("2026-12-22T15:05:00Z"), "Asia/Seoul", now), "그제 오전 12:05");
  assert.equal(sayMoment(Date.parse("2026-11-28T06:12:00Z"), "Asia/Seoul", now), "2026년 11월 28일 토 15:12");
});

test("a stamp in the guest book: its day and its time; an old one its whole date", () => {
  const now = new Date(2026, 11, 25, 22, 0).getTime();
  const at = (...d) => stampWords(new Date(...d).getTime(), now);
  assert.deepEqual(at(2026, 11, 25, 7, 5), { day: "오늘", time: "오전 7:05" });
  assert.deepEqual(at(2026, 11, 24, 14, 39), { day: "어제", time: "오후 2:39" });
  assert.deepEqual(at(2026, 11, 23, 0, 9), { day: "그제", time: "오전 12:09" });
  assert.deepEqual(at(2026, 11, 12, 14, 9), { year: "2026년", day: "12월 12일", tail: "토", time: "14:09" });
  assert.deepEqual(at(2025, 2, 1, 12, 0), { year: "2025년", day: "3월 1일", tail: "토", time: "12:00" });
});
