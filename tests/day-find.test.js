import test from "node:test";
import assert from "node:assert/strict";
import { datesNamed, findDays, shiftDay, weekdayOf, monthGrid } from "../src/core/day-find.js";

// 2026-12-05 is a Saturday.
const TODAY = "2026-12-05";
const sorted = (list) => [...list].sort();

test("shiftDay and weekdayOf count on the calendar, across months and years", () => {
  assert.equal(shiftDay("2026-12-05", -1), "2026-12-04");
  assert.equal(shiftDay("2026-12-01", -1), "2026-11-30");
  assert.equal(shiftDay("2026-01-01", -1), "2025-12-31");
  assert.equal(shiftDay("2024-02-28", 1), "2024-02-29");
  assert.equal(weekdayOf("2026-12-05"), 6);
  assert.equal(weekdayOf("2026-12-07"), 1);
});

test("오늘, 어제, 그제 and N일 전 name one day before today", () => {
  assert.deepEqual(datesNamed("오늘", TODAY).days, ["2026-12-05"]);
  assert.deepEqual(datesNamed("어제", TODAY).days, ["2026-12-04"]);
  assert.deepEqual(datesNamed("그제", TODAY).days, ["2026-12-03"]);
  assert.deepEqual(datesNamed("그저께", TODAY).days, ["2026-12-03"]);
  assert.deepEqual(datesNamed("3일 전", TODAY).days, ["2026-12-02"]);
  assert.deepEqual(datesNamed("10일전", TODAY).days, ["2026-11-25"]);
});

test("a month and a day in the ways people type them", () => {
  for (const q of ["12월 4일", "12월4일", "12/4", "12.4", "12-4", "12월 4", "2026-12-04", "2026.12.4", "2026년 12월 4일"]) {
    const named = datesNamed(q, TODAY);
    assert.ok(named, q);
    assert.ok(named.test("2026-12-04"), q);
    assert.ok(!named.test("2026-12-14"), q);
    assert.equal(named.rest, "", q);
  }
  // Without a year, any year's 12월 4일; with one, only that year's.
  assert.ok(datesNamed("12월 4일", TODAY).test("2025-12-04"));
  assert.ok(!datesNamed("2026-12-04", TODAY).test("2025-12-04"));
});

test("a day of the month alone, a month alone, a weekday", () => {
  const four = datesNamed("4일", TODAY);
  assert.ok(four.test("2026-12-04") && four.test("2026-11-04") && !four.test("2026-11-14"));
  const bare = datesNamed("4", TODAY);
  assert.ok(bare.test("2026-10-04"));
  const nov = datesNamed("11월", TODAY);
  assert.ok(nov.test("2026-11-01") && nov.test("2026-11-30") && !nov.test("2026-12-01"));
  const mon = datesNamed("월요일", TODAY);
  assert.ok(mon.test("2026-11-30") && !mon.test("2026-12-01"));
  // 지난주 is Monday to Sunday before this week; 이번 주 from Monday to today.
  const last = datesNamed("지난주", TODAY);
  assert.ok(last.test("2026-11-23") && last.test("2026-11-29") && !last.test("2026-11-30") && !last.test("2026-11-22"));
  const now = datesNamed("이번 주", TODAY);
  assert.ok(now.test("2026-11-30") && now.test("2026-12-05") && !now.test("2026-11-29"));
});

test("words that name no date are left to look for in the writing", () => {
  assert.equal(datesNamed("바다", TODAY), null);
  assert.equal(datesNamed("", TODAY), null);
  // A date with words after it: both count.
  const both = datesNamed("12월 4일 영화", TODAY);
  assert.ok(both.test("2026-12-04"));
  assert.equal(both.rest, "영화");
  // 32일 and 13월 are not dates.
  assert.equal(datesNamed("32일", TODAY), null);
  assert.equal(datesNamed("13/4", TODAY), null);
});

const days = [
  { day: "2026-11-04", text: "비가 와서 집에 있었다" },
  { day: "2026-11-28", text: "바다에 갔다. 파도가 컸다" },
  { day: "2026-12-03", text: "수요일엔 비가 왔다. 우산을 같이 썼다." },
  { day: "2026-12-04", text: "어제는 영화를 봤다.\n그래도 재밌었다." },
  { day: "2026-12-05", text: "바다에 갔어 노을이 예뻤어" },
];

test("findDays: dates first, newest first, each with its first line", () => {
  const found = findDays("4일", days, TODAY);
  assert.deepEqual(found.map((f) => f.day), ["2026-12-04", "2026-11-04"]);
  assert.equal(found[0].how, "date");
  assert.equal(found[0].line, "어제는 영화를 봤다.");
});

test("findDays: words are found in the writing (초성 too), newest first, with the words around them", () => {
  const found = findDays("바다", days, TODAY);
  assert.deepEqual(found.map((f) => f.day), ["2026-12-05", "2026-11-28"]);
  assert.equal(found[0].how, "text");
  assert.equal(found[0].hit.match, "바다");
  assert.equal(typeof found[0].at, "number");
  assert.deepEqual(findDays("ㅇㅎ", days, TODAY).map((f) => f.day), ["2026-12-04"]);
});

test("findDays: a date with words finds the words on that date only", () => {
  assert.deepEqual(findDays("12월 비", days, TODAY).map((f) => f.day), ["2026-12-03"]);
});

test("findDays: a date with no writing says which written days are nearest", () => {
  const found = findDays("12월 1일", days, TODAY);
  assert.deepEqual(found.map((f) => [f.day, f.how]), [["2026-12-03", "near"], ["2026-11-28", "near"]]);
  assert.equal(found[0].asked, "2026-12-01");
});

test("findDays: nothing typed lists every written day, newest first", () => {
  assert.deepEqual(findDays("", days, TODAY).map((f) => f.day), sorted(days.map((d) => d.day)).reverse());
});

test("monthGrid: weeks from Sunday, blanks before the first and after the last day", () => {
  const grid = monthGrid(2026, 12);
  assert.equal(grid.length % 7, 0);
  // 2026-12-01 is a Tuesday: two blanks first.
  assert.deepEqual(grid.slice(0, 3), [null, null, "2026-12-01"]);
  assert.ok(grid.includes("2026-12-31"));
  assert.equal(grid.filter(Boolean).length, 31);
  assert.equal(monthGrid(2026, 2).filter(Boolean).length, 28);
});
