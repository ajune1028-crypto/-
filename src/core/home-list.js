// Home's 목록 in order: as a computer lists files - by day, by name or by folder, pressed again the other way round - with our
// houses for folders (the owner, 26 December: "PC 것과 가장 유사하고… 찾아봐서 한번 적용시켜보고, 우리의 것과 잘 녹여주고"; 25
// December: "집 하나가 내 파일철").

import { dayKey, dayLabel, daysBefore, sayWhen, sayDay } from "./time.js";

export const LIST_BY = { name: "이름", day: "날짜", house: "집" };

/** The line a day stands under: { key, label }: 오늘, 어제, 그제, and what is older under its month (the day itself is said on its row). */
export function daysLine(at, now = Date.now(), tz) {
  const key = dayKey(Math.min(at, now), tz);
  const ago = daysBefore(key, dayKey(now, tz));
  if (ago < 3) return { key: String(ago), label: sayDay(key, now, tz) };
  const [y, m] = key.split("-");
  return { key: `3${y}${m}`, label: `${y}년 ${Number(m)}월` };
}

const byName = (a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ko", { numeric: true });

/**
 * The rows in groups: [{ key, label, house?, rows }]. rows: [{ id, name, at, star? }]; by: "day" | "name" | "house"; back: the
 * other way round; houses: mine, in their order (each { id, name, rooms }). A room in two houses is in both; what is in none
 * comes last, under a line that says nothing. Starred rooms lead ("별표 표시한 방은 맨 위에"), but in a house they stay in it, first.
 */
export function listGroups(rows, { by = "day", back = false, houses = [], now = Date.now(), tz } = {}) {
  const turn = back ? -1 : 1;
  const order = by === "name" ? (a, b) => byName(a, b) * turn : (a, b) => (b.at - a.at) * (by === "house" ? 1 : turn);
  const starsFirst = (a, b) => Number(!!b.star) - Number(!!a.star) || order(a, b);
  if (by === "house") {
    const in_ = new Set();
    const out = (back ? houses.slice().reverse() : houses).map((h) => {
      const mine = rows.filter((r) => h.rooms.includes(r.id)).sort(starsFirst);
      for (const r of mine) in_.add(r.id);
      return { key: "h:" + h.id, label: h.name, house: h, rows: mine };
    }).filter((g) => g.rows.length);
    const rest = rows.filter((r) => !in_.has(r.id)).sort(starsFirst);
    if (rest.length) out.push({ key: "none", label: "", rows: rest });
    return out;
  }
  const starred = rows.filter((r) => r.star).sort(order);
  const rest = rows.filter((r) => !r.star).sort(order);
  const out = starred.length ? [{ key: "star", label: "별표", star: true, rows: starred }] : [];
  if (by === "name") return rest.length ? [...out, { key: "all", label: "", rows: rest }] : out;
  for (const r of rest) {
    const { key, label } = daysLine(r.at, now, tz);
    if (out.at(-1)?.key === key) out.at(-1).rows.push(r);
    else out.push({ key, label, rows: [r] });
  }
  return out;
}

/**
 * When, on a room's row: under its day only the time, under its month the day ("23일 수"); in a list by name or by house, where
 * nothing above it says the day, all of it, as everywhere (core/time.js).
 */
export function rowWhen(at, by, now = Date.now(), tz) {
  if (by !== "day") return sayWhen(at, now, tz);
  if (daysLine(at, now, tz).key.length === 1) return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(at);
  return dayLabel(dayKey(at, tz)).split(" ").slice(2).join(" ");
}
