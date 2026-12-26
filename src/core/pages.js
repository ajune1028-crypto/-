// The papers of a note (the owner, 10 December: "삼성 노트처럼 A4 용지 같은 데 적는 것처럼… 무슨 용지 크기로 할지, 텍스트
// 크기", "종이가 차면 새로운 거 뜨고"). Each paper is a sheet of its own ("s:<key>", its drawing "k:<key>"), and the keys
// themselves say the order: a paper put between two others gets a key between theirs, on any device, with nothing to count.
//
// A paper is laid out at one width on every device and only shown larger or smaller, so a line ends where it ended and a
// full paper is full everywhere (and later on paper and in a file as well).

const DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";
const FIRST = "i";
const KEY = /^[0-9a-z]{1,60}$/;

export const isPageKey = (key) => typeof key === "string" && KEY.test(key) && !key.endsWith("0");

/** A key that comes after `a` and before `b` (no `b`: after everything). */
export function keyBetween(a = "", b = null) {
  if (!a && !b) return FIRST;
  let out = "";
  let top = b;
  for (let i = 0; ; i++) {
    const lo = i < a.length ? DIGITS.indexOf(a[i]) : 0;
    const hi = top !== null && i < top.length ? DIGITS.indexOf(top[i]) : DIGITS.length;
    // After the last one: the next digit, which leaves room for many more; between two: the middle.
    if (top === null && b === null && a && i >= a.length - 1 && lo + 1 < DIGITS.length) return out + DIGITS[lo + 1];
    if (hi - lo > 1) return out + DIGITS[lo + ((hi - lo) >> 1)];
    out += DIGITS[lo];
    if (hi > lo) top = null;
  }
}

/** The paper's width in rem, and how high each kind is beside it (null: it goes on downwards without an end). */
export const PAPER_W = 22;
export const PAPER_KINDS = {
  a4: { name: "A4", high: 297 / 210 },
  note: { name: "수첩", high: 176 / 125 * 0.86 },
  square: { name: "네모", high: 1 },
  long: { name: "아래로 길게", high: null },
};
/** The letters' size on it (rem). */
export const LETTERS = { s: { name: "작게", rem: 0.74 }, m: { name: "보통", rem: 0.88 }, l: { name: "크게", rem: 1.06 }, xl: { name: "더 크게", rem: 1.32 } };
export const RULES = { plain: "무지", lines: "줄", grid: "모눈", dots: "점" };
/** Room left free round the words (rem): above, beside, below. */
export const MARGIN = { top: 1.7, side: 1.45, foot: 1.5 };
/** Lines of writing, in letters' sizes. */
export const LINE = 1.75;

/** How a note's papers are: what its `paper` fact says, with what is missing or unknown as usual. */
export function paperOf(v) {
  const p = v && typeof v === "object" ? v : {};
  return { kind: PAPER_KINDS[p.kind] ? p.kind : "a4", letters: LETTERS[p.letters] ? p.letters : "m", rule: RULES[p.rule] ? p.rule : "plain" };
}

/** A paper's measures in rem: { w, h (null: no end), line, room (what the words may take, from the top margin down) }. A
 *  paper holds whole lines only, so its last line never stands half below its edge. */
export function measures(paper) {
  const { kind, letters } = paperOf(paper);
  const high = PAPER_KINDS[kind].high;
  const size = LETTERS[letters].rem;
  const line = size * LINE;
  if (high === null) return { w: PAPER_W, h: null, size, line, lines: Infinity, room: Infinity };
  const h = PAPER_W * high;
  const lines = Math.max(1, Math.floor((h - MARGIN.top - MARGIN.foot) / line + 1e-6));
  return { w: PAPER_W, h, size, line, lines, room: lines * line };
}

const FACT = "pg:";
/** The fact a paper is known by even while it is empty: `pg:<key>` = { run } (run: its first words go on from the paper before). */
export const pageFact = (key) => FACT + key;

/**
 * A note's papers in order: those put down (`pg:` facts), and any with something on it that has no fact (yet). `facts`:
 * [key, value] of the room's facts; `written`: the keys of the sheets that hold something. Never none: a note has a paper.
 */
export function pagesOf(facts, written = []) {
  const on = new Set();
  const off = new Set();
  for (const [k, v] of facts) {
    if (typeof k !== "string" || !k.startsWith(FACT)) continue;
    const key = k.slice(FACT.length);
    if (isPageKey(key)) (v ? on : off).add(key);
  }
  for (const key of written) if (isPageKey(key) && !off.has(key)) on.add(key);
  return on.size ? [...on].sort() : [FIRST];
}

export const FIRST_PAGE = FIRST;

/** The ops that put a paper down (or say how it goes on), or take one away (v null). */
export function pageOps(clock, key, v = {}) {
  return [{ t: "meta", id: clock.next(), k: pageFact(key), v }];
}

/** The first line of a note that says anything: what it is called until it is given a name. */
export function firstWords(texts, max = 40) {
  for (const text of texts) {
    for (const line of String(text || "").split("\n")) {
      const said = line.replace(/^\s*[□☑]\s*/, "").replace(/\s+/g, " ").trim();
      if (said) return [...said].slice(0, max).join("");
    }
  }
  return "";
}
