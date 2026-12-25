// Day sheets and time stamps, always in the room's time zone.

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const formats = new Map();

function format(tz) {
  if (!formats.has(tz)) {
    const options = { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" };
    let f;
    try {
      f = new Intl.DateTimeFormat("en-US", { ...options, timeZone: tz });
    } catch {
      f = new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" });
    }
    formats.set(tz, f);
  }
  return formats.get(tz);
}

function parts(ms, tz) {
  const out = {};
  for (const { type, value } of format(tz).formatToParts(ms)) out[type] = value;
  return { year: out.year, month: out.month, day: out.day, hour: Number(out.hour) % 24 };
}

/** "YYYY-MM-DD" of the moment in the given time zone. */
export function dayKey(ms, tz) {
  const p = parts(ms, tz);
  return `${p.year}-${p.month}-${p.day}`;
}

export function monthDay(key) {
  const [, m, d] = key.split("-").map(Number);
  return `${m}월 ${d}일`;
}

/** "11월 10일 화요일" */
export function dayLabel(key) {
  const [y, m, d] = key.split("-").map(Number);
  return `${monthDay(key)} ${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}요일`;
}

/** "오후 3시" */
export function hourLabel(ms, tz) {
  const { hour } = parts(ms, tz);
  return `${hour < 12 ? "오전" : "오후"} ${hour % 12 === 0 ? 12 : hour % 12}시`;
}

/**
 * A coming in, as short as a stamp in a guest book: { day: "오늘" · "어제" · "12.12" · "25.3.1", time: "오전 7:05" }, in this
 * device's own time.
 */
export function stampWords(ms, now = Date.now()) {
  const d = new Date(ms);
  const n = new Date(now);
  const days = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  const date = `${d.getFullYear() === n.getFullYear() ? "" : String(d.getFullYear()).slice(2) + "."}${d.getMonth() + 1}.${d.getDate()}`;
  return { day: days === 0 ? "오늘" : days === 1 ? "어제" : date,
    time: `${d.getHours() < 12 ? "오전" : "오후"} ${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}` };
}

/** The part of the day, as one says it. */
const partOfDay = (hour) => (hour < 5 ? "새벽" : hour < 11 ? "아침" : hour < 17 ? "낮" : hour < 21 ? "저녁" : "밤");

/**
 * When, as a room's card says it (the owner, 25 December: "누가 들어왔는지보단 날짜가 더욱 더욱 중요"): the day first, in the
 * words one keeps a diary in, then what tells it closer, then the clock (for a card with room for it). { day: "오늘",
 * tail: "아침", clock: "7:16", fresh } · "어제" "저녁" · "어젯밤" · "12월 23일" "수" · "2025. 3. 1." "토"; fresh: it is from
 * today; short: a date in figures, where even it has no room. In this device's own time. Null when there is no time to tell.
 */
export function dayWords(ms, now = Date.now()) {
  if (!Number.isFinite(ms) || !ms) return null;
  if (Math.abs(now - ms) < 60000) return { day: "방금", tail: "", clock: "", fresh: true };
  const d = new Date(ms);
  const n = new Date(now);
  const days = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  const part = partOfDay(d.getHours());
  const clock = `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}`;
  if (days === 0) return { day: "오늘", tail: part, clock, fresh: true };
  if (days === 1) return part === "밤" ? { day: "어젯밤", tail: "", clock, fresh: false } : { day: "어제", tail: part, clock, fresh: false };
  const short = `${d.getMonth() + 1}. ${d.getDate()}.`;
  const same = d.getFullYear() === n.getFullYear();
  return { day: same ? `${d.getMonth() + 1}월 ${d.getDate()}일` : `${d.getFullYear()}. ${short}`, short: same ? short : `${String(d.getFullYear()).slice(2)}. ${short}`, tail: WEEKDAYS[d.getDay()], clock: "", fresh: false };
}
