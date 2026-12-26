// Home's 목록 in order: as a computer lists files - by day, by name or by folder, pressed again the other way round - with our
// houses for folders (the owner, 26 December: "PC 것과 가장 유사하고… 찾아봐서 한번 적용시켜보고, 우리의 것과 잘 녹여주고"; 25
// December: "집 하나가 내 파일철").

import { dayKey } from "./time.js";

export const LIST_BY = { name: "이름", day: "날짜", house: "집" };
const DAY = 86_400_000;

/** The line a day stands under: { key, label }, the finer the nearer. */
export function daysLine(at, now = Date.now(), tz) {
  const key = dayKey(at, tz);
  if (key === dayKey(now, tz) || at > now) return { key: "0", label: "오늘" };
  if (key === dayKey(now - DAY, tz)) return { key: "1", label: "어제" };
  if (now - at < 7 * DAY) return { key: "2", label: "이번 주" };
  const [y, m] = key.split("-");
  return { key: `3${y}${m}`, label: y === dayKey(now, tz).slice(0, 4) ? `${Number(m)}월` : `${y}년 ${Number(m)}월` };
}

const byName = (a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ko", { numeric: true });

/**
 * The rows in groups: [{ key, label, house?, rows }]. rows: [{ id, name, at, star? }]; by: "day" | "name" | "house"; back: the
 * other way round; houses: mine, in their order (each { id, name, rooms }). A room in two houses is in both; what is in none
 * comes last. Starred rooms lead ("별표 표시한 방은 맨 위에"), but in a house they stay in it, first.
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
    if (rest.length) out.push({ key: "none", label: out.length ? "아직 집이 없어요" : "", rows: rest });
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

/** When, as short as its line leaves it: the time under 오늘 and 어제, the weekday in this week, else the day. */
export function rowWhen(at, by, now = Date.now(), tz) {
  const line = daysLine(at, now, tz).key;
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(at);
  const [y, m, d] = dayKey(at, tz).split("-").map(Number);
  const date = `${m}/${d}`;
  if (line === "0") return time;
  if (line === "1") return by === "day" ? time : "어제";
  if (line === "2") return "일월화수목금토"[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] + "요일";
  return y === Number(dayKey(now, tz).slice(0, 4)) ? date : `${String(y).slice(2)}/${date}`;
}
