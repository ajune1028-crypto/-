// The text room's date button (ui/day-jog.js) asks: which written days does a typed line mean?
// "4일", "12월 4일", "12/4", "어제", "그제", "3일 전", "월요일", "지난주"… name dates; whatever else is
// typed is looked for in the writing (초성 and a syllable still being typed too, as 햇살's search does).
// Day keys are "YYYY-MM-DD" in the room's time zone; nothing here reads a clock.

import { findMatch, snippet } from "./search.js";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

const toUtc = (key) => {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const keyOf = (ms) => new Date(ms).toISOString().slice(0, 10);

/** The day `n` days after `key` (before, for a negative n). */
export function shiftDay(key, n) {
  return keyOf(toUtc(key) + n * 86400000);
}

/** 0 = 일요일 … 6 = 토요일. */
export function weekdayOf(key) {
  return new Date(toUtc(key)).getUTCDay();
}

const partsOf = (key) => key.split("-").map(Number);
const okMonth = (m) => m >= 1 && m <= 12;
const okDay = (d) => d >= 1 && d <= 31;

// Each rule finds date words in what is left of the line: [pattern, (match, today) => test | null].
// A test is (key) => boolean, or { test, day } when the words name one day. A null test means the
// words looked like a date but are not one (13월, 32일): they stay as words.
const RULES = [
  [/(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?/, (m) => {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (!okMonth(mo) || !okDay(d)) return null;
    const day = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    return { day, test: (key) => key === day };
  }],
  [/(\d{1,3})\s*일\s*전/, (m, today) => {
    const day = shiftDay(today, -Number(m[1]));
    return { day, test: (key) => key === day };
  }],
  [/(\d{1,2})\s*월\s*(\d{1,2})\s*일?/, (m) => {
    const [mo, d] = [Number(m[1]), Number(m[2])];
    if (!okMonth(mo) || !okDay(d)) return null;
    return (key) => { const [, km, kd] = partsOf(key); return km === mo && kd === d; };
  }],
  [/(?<![\d])(\d{1,2})\s*[./-]\s*(\d{1,2})(?![\d])/, (m) => {
    const [mo, d] = [Number(m[1]), Number(m[2])];
    if (!okMonth(mo) || !okDay(d)) return null;
    return (key) => { const [, km, kd] = partsOf(key); return km === mo && kd === d; };
  }],
  [/(\d{1,2})\s*월(?!요일)/, (m) => {
    const mo = Number(m[1]);
    if (!okMonth(mo)) return null;
    return (key) => partsOf(key)[1] === mo;
  }],
  [/(\d{1,2})\s*일(?!요일)/, (m) => {
    const d = Number(m[1]);
    if (!okDay(d)) return null;
    return (key) => partsOf(key)[2] === d;
  }],
  [/오늘/, (m, today) => ({ day: today, test: (key) => key === today })],
  [/어제/, (m, today) => { const day = shiftDay(today, -1); return { day, test: (key) => key === day }; }],
  [/그저께|엊그제|그제/, (m, today) => { const day = shiftDay(today, -2); return { day, test: (key) => key === day }; }],
  [/지난\s*주/, (m, today) => {
    // Weeks run Monday to Sunday.
    const monday = shiftDay(today, -((weekdayOf(today) + 6) % 7));
    const from = shiftDay(monday, -7);
    const to = shiftDay(monday, -1);
    return (key) => key >= from && key <= to;
  }],
  [/이번\s*주/, (m, today) => {
    const monday = shiftDay(today, -((weekdayOf(today) + 6) % 7));
    return (key) => key >= monday && key <= today;
  }],
  [/([일월화수목금토])\s*요일/, (m) => {
    const wd = WEEKDAYS.indexOf(m[1]);
    return (key) => weekdayOf(key) === wd;
  }],
];

/**
 * The dates a typed line names, or null when it names none:
 * { test(key), days: [key] when it names one day (else null), rest: the other words, asked: the latest
 * day up to today it names (a date asked for that may hold no writing) }.
 */
export function datesNamed(query, today) {
  let rest = String(query || "").trim();
  if (!rest) return null;
  const tests = [];
  let one = null;
  // A number alone is a day of the month ("4" → 4일).
  if (/^\d{1,2}$/.test(rest)) {
    const d = Number(rest);
    if (!okDay(d)) return null;
    tests.push((key) => partsOf(key)[2] === d);
    rest = "";
  }
  for (const [pattern, make] of RULES) {
    const m = rest.match(pattern);
    if (!m) continue;
    const made = make(m, today);
    if (!made) continue;
    if (typeof made === "function") tests.push(made);
    else {
      tests.push(made.test);
      one = one === null ? made.day : one === made.day ? one : false;
    }
    rest = (rest.slice(0, m.index) + " " + rest.slice(m.index + m[0].length)).replace(/\s+/g, " ").trim();
  }
  if (!tests.length) return null;
  const test = (key) => tests.every((t) => t(key));
  let asked = null;
  for (let i = 0, key = today; i < 800; i++, key = shiftDay(key, -1)) {
    if (test(key)) {
      asked = key;
      break;
    }
  }
  return { test, days: one ? [one] : null, rest, asked };
}

/** The first line of a day's writing that holds something, kept short. */
export function firstLine(text, max = 60) {
  const line = String(text || "").split("\n").map((l) => l.trim()).find(Boolean) || "";
  return line.length > max ? line.slice(0, max - 1) + "…" : line;
}

// A match's place in code points (findMatch counts them) as a place in the text's own units (a textarea's).
const unitsAt = (text, points) => [...String(text)].slice(0, points).join("").length;

/**
 * The written days a typed line finds, as the date button's chooser lists them:
 * [{ day, how: "day" | "date" | "text" | "near", line, hit?, at?, asked? }].
 * Nothing typed: every day, newest first. Date words: those days (with the other words in them, if
 * any). Only words: the days whose writing holds them, newest first, with the words around them and
 * where in the day they begin (`at`). A date with no writing: the written days nearest to it.
 */
export function findDays(query, entries, today) {
  const list = [...entries].filter((e) => e.text && e.text.trim()).sort((a, b) => (a.day < b.day ? 1 : -1));
  const q = String(query || "").trim();
  const textHit = (e, words) => {
    const m = findMatch(e.text, words);
    return m && { day: e.day, how: "text", line: firstLine(e.text), hit: snippet(e.text, words), at: unitsAt(e.text, m.at) };
  };
  if (!q) return list.map((e) => ({ day: e.day, how: "day", line: firstLine(e.text) }));
  const named = datesNamed(q, today);
  if (!named) return list.map((e) => textHit(e, q)).filter(Boolean);
  const inDate = list.filter((e) => named.test(e.day));
  if (named.rest) return inDate.map((e) => textHit(e, named.rest)).filter(Boolean);
  if (inDate.length) return inDate.map((e) => ({ day: e.day, how: "date", line: firstLine(e.text) }));
  if (!named.asked) return [];
  const after = [...list].reverse().find((e) => e.day > named.asked);
  const before = list.find((e) => e.day < named.asked);
  return [after, before].filter(Boolean).map((e) => ({ day: e.day, how: "near", line: firstLine(e.text), asked: named.asked }));
}

/** A month as calendar weeks from Sunday: day keys, with null before the first and after the last. */
export function monthGrid(year, month) {
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells = Array(weekdayOf(first)).fill(null);
  for (let d = 1; d <= days; d++) cells.push(`${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7) cells.push(null);
  return cells;
}
