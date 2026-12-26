// Day sheets and time stamps, always in the room's time zone.

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const formats = new Map();

function format(tz) {
  if (!formats.has(tz)) {
    const options = { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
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
  return { year: out.year, month: out.month, day: out.day, hour: Number(out.hour) % 24, minute: out.minute };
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

const DAY = 86_400_000;
const NAMED = ["오늘", "어제", "그제"];

/** How many days before `today` a day is (both "YYYY-MM-DD"). */
export const daysBefore = (key, today) => Math.round((Date.parse(today) - Date.parse(key)) / DAY);

/** "오늘", "어제", "그제"; "" for any other day. */
export const dayNamed = (key, today) => NAMED[daysBefore(key, today)] || "";

/** A day in full: { year: "2026년", day: "12월 23일", tail: "수" }. */
function dateWords(key) {
  const [y, m, d] = key.split("-").map(Number);
  return { year: `${y}년`, day: monthDay(key), tail: WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] };
}

const inLine = (w) => (w ? [w.year, w.day, w.tail].filter(Boolean).join(" ") : "");

/** A day's own name: "12월 25일 금", and from the third day before `today` on (or when that is not said) "2026년 12월 23일 수". */
export function dayLabel(key, today = null) {
  const w = dateWords(key);
  return inLine(today && Math.abs(daysBefore(key, today)) < NAMED.length ? { ...w, year: "" } : w);
}

/** "오후 3시" */
export function hourLabel(ms, tz) {
  const { hour } = parts(ms, tz);
  return `${hour < 12 ? "오전" : "오후"} ${hour % 12 === 0 ? 12 : hour % 12}시`;
}

/** The part of the day, as one says it. */
const partOfDay = (hour) => (hour < 5 ? "새벽" : hour < 11 ? "아침" : hour < 17 ? "낮" : hour < 21 ? "저녁" : "밤");

/**
 * When something was, one rule for the whole house (the owner, 26 December: "오늘 밤 어제 저녁 막 그런 거는 어디 갔니?", "3일전거부터는
 * 몇년 몇월 몇일 몇요일 같은 거를 쓰라고… 거기서도 오후 낮과 그런 거 쓰지말고", "수요일에서 요일을 빼"). 오늘, 어제 and 그제 are said as one says them,
 * with the time of that day behind them: { day: "오늘", tail: "아침", fresh }; from the third day on it is the whole date and no time
 * of day any more: { year: "2026년", day: "12월 23일", tail: "수" }. fresh: it is from today. In this device's own time unless a
 * zone is given. Null when there is no time to tell. (Drawn by ui/when.js.)
 */
export function dayWords(ms, now = Date.now(), tz = undefined) {
  if (!Number.isFinite(ms) || !ms) return null;
  if (Math.abs(now - ms) < 60000) return { day: "방금", tail: "", fresh: true };
  const key = dayKey(ms, tz);
  const named = dayNamed(key, dayKey(now, tz));
  return named ? { day: named, tail: partOfDay(parts(ms, tz).hour), fresh: named === NAMED[0] } : { ...dateWords(key), fresh: false };
}

/** The same in one line: "오늘 아침", "2026년 12월 23일 수". */
export const sayWhen = (ms, now, tz) => inLine(dayWords(ms, now, tz));

/** A day that has no time of its own: "오늘", "그제", "2026년 12월 23일 수". */
export const sayDay = (key, now = Date.now(), tz = undefined) => dayNamed(key, dayKey(now, tz)) || inLine(dateWords(key));

/** The minute of it: "오후 3:12"; from the third day on in figures alone, "15:12". */
function clockOf(ms, now, tz) {
  const { hour, minute } = parts(ms, tz);
  return dayNamed(dayKey(ms, tz), dayKey(now, tz)) ? `${hour < 12 ? "오전" : "오후"} ${hour % 12 || 12}:${minute}` : `${String(hour).padStart(2, "0")}:${minute}`;
}

/** Where its minute counts too: "오늘 오후 3:12", "2026년 11월 28일 토 15:12". */
export const sayMoment = (ms, tz = undefined, now = Date.now()) => `${sayDay(dayKey(ms, tz), now, tz)} ${clockOf(ms, now, tz)}`;

/** A coming in, for its stamp in the guest book: { day: "오늘", time: "오전 7:05" }, { year: "2026년", day: "12월 12일", tail: "토", time: "14:09" }. */
export function stampWords(ms, now = Date.now()) {
  const key = dayKey(ms);
  const named = dayNamed(key, dayKey(now));
  return { ...(named ? { day: named } : dateWords(key)), time: clockOf(ms, now) };
}
