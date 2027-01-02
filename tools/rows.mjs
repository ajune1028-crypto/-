// The owner's every-word table: each message they sent, one row each, with the
// state it is in now (⬜ not done, 🐞 bug left, 🟠 part, 🟡 built but not seen on
// screen, ✅ a scenario runs it; "-" is no feature, "=" says the same as another
// row and is not counted twice). The table stays out of git because the
// repository is public (docs/superpowers/source/ is ignored), so it lives only
// in the container that made it.
//
//   node tools/rows.mjs --hook       short reminder (the hook in .claude/settings.json)
//   node tools/rows.mjs --open       every row that is not done, bugs first
//   node tools/rows.mjs 잇기 원본     rows that hold any of the words (groups first)
//   node tools/rows.mjs --open 잇기   the same, only the ones not done
//   node tools/rows.mjs --tidy       after changing states: rewrite the counts of the order at the
//                                    top, and name any open row that no group (or two groups) hold
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

export const TABLE = "docs/superpowers/source/2026-12-10-every-word-check.md";
const MARKS = ["⬜", "🐞", "🟠", "🟡", "✅"];
const NAMES = { "⬜": "안 함", "🐞": "버그", "🟠": "일부", "🟡": "확인 전", "✅": "됨" };
const OPEN = ["🐞", "⬜", "🟠"];

const plain = (s = "") => s.replace(/\*\*/g, "").replace(/`/g, "").trim();

// Split a table line on its pipes, keeping escaped ones (\|) inside a cell.
function cellsOf(line) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "")
    .split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
}

// "🐞→✅" is now ✅; "🟠 (S#229 ✅)" is 🟠; "-" is not a feature.
function stateOf(cell = "") {
  const tail = cell.split("→").pop();
  let best = null;
  let at = Infinity;
  for (const m of MARKS) {
    const i = tail.indexOf(m);
    if (i >= 0 && i < at) { best = m; at = i; }
  }
  return best;
}

export function parseRows(text) {
  const rows = [];
  let section = "";
  let head = null;
  for (const line of text.split("\n")) {
    if (line.startsWith("## ")) { section = line.slice(3).trim(); head = null; continue; }
    if (!line.startsWith("|")) continue;
    const cells = cellsOf(line);
    if (cells[0] === "#") { head = cells; continue; }
    if (!head || !/^[A-Z]{1,3}\d/.test(cells[0])) continue;
    const cell = (name) => {
      const i = head.findIndex((h) => h.startsWith(name));
      return i >= 0 ? cells[i] ?? "" : null;
    };
    const state = cell("상태") ?? "";
    rows.push({
      id: cells[0],
      section,
      date: cell("날짜") ?? "",
      text: plain(cell("하신 말") ?? cells[1]),
      status: stateOf(state),
      same: state.trim().startsWith("="),
      note: plain(cell("근거") ?? ""),
    });
  }
  return rows;
}

export function counts(rows) {
  const c = Object.fromEntries(MARKS.map((m) => [m, 0]));
  for (const r of rows) if (r.status) c[r.status]++;
  return c;
}

// Rows that hold any of the words; the group rows (G…) that tie dates together first.
export function pick(rows, words) {
  const ws = words.map((w) => w.toLowerCase()).filter(Boolean);
  const hit = rows.filter((r) => ws.some((w) => [r.id, r.date, r.text, r.note].join(" ").toLowerCase().includes(w)));
  return [...hit.filter((r) => r.id.startsWith("G")), ...hit.filter((r) => !r.id.startsWith("G"))];
}

// The row with the highest number among the ids that start with this letter.
function lastOf(rows, letter) {
  let best = null;
  let n = -1;
  const re = new RegExp(`^${letter}(\\d+)`);
  for (const r of rows) {
    const m = re.exec(r.id);
    if (m && +m[1] >= n) { n = +m[1]; best = r.id; }
  }
  return best;
}

// Where the old message list ends, as the table says it ("옛 목록 끝 M232").
export function endOf(text = "") {
  return /옛 목록 끝 (M\d+)/.exec(text)?.[1] ?? null;
}

/** What the app is for, in the owner's words as the table's top has them ("0. **우리의 목적: …**"), or null. */
export function purposeOf(text = "") {
  return /^0\. \*\*우리의 목적: ([^*]+)\*\*/m.exec(text)?.[1].trim() ?? null;
}

export function reminder(rows, path = TABLE, end = null, purpose = null) {
  if (!rows) {
    return [
      `[하신 말 표] 이 컨테이너에 없어요: ${path} (공개 저장소라 올리지 않는 파일).`,
      "원문은 세션 기록에서 다시 꺼낸다(CLAUDE.md '실행하기 전에' 2). 그 전에는 owner-requests·rulings·본질 문서에서 전에 한 말을 찾는다.",
    ].join("\n");
  }
  const c = counts(rows);
  const tally = MARKS.map((m) => `${NAMES[m]} ${c[m]}`).join(" · ");
  const same = rows.filter((r) => r.same).length;
  const read = lastOf(rows, "M");
  const work = lastOf(rows, "W");
  return [
    ...(purpose ? [`[우리의 목적] ${purpose}. 무엇을 만들든 여기에 먼저 잰다. 녹음으로 하신 말 전부: docs/superpowers/source/2026-12-25-recordings.md`] : []),
    `[하신 말 표] ${path}: 주인의 원문을 한 줄씩, 지금 상태와 함께.`,
    [
      tally,
      same ? `같은 말 ${same}` : "",
      read ? `읽은 데까지 ${read}${end ? ` / ${end}` : ""}` : "",
      work ? `작업 중 메시지 ${work}까지` : "",
    ].filter(Boolean).join(" · "),
    "무엇이든 손대기 전에 `node tools/rows.mjs <낱말>`로 그 부분의 줄을 먼저 보고, 끝나면 그 줄의 상태를 고친다. 안 한 것 전부: `node tools/rows.mjs --open`. 할 일 차례: 표 맨 위 0절(= `docs/superpowers/plans/2026-12-11-todo.md`), 그 차례대로 한다.",
  ].join("\n");
}

// The order at the top (section 0) is what gets worked through, so every row that is not done has to
// stand in it exactly once. Rewrites each group's count from the rows' states now.
export function tidyGroups(text) {
  const from = text.search(/^## 0\./m);
  if (from < 0) return { text, missing: [], twice: [], done: [] };
  const next = text.indexOf("\n## ", from + 1);
  const to = next < 0 ? text.length : next;
  const state = new Map(parseRows(text).map((r) => [r.id, r.status === "✅" ? null : r.status]));
  const seen = new Map();
  const lines = text.slice(from, to).split("\n");
  let title = -1;
  lines.forEach((line, i) => {
    if (/^\d+[a-z]?\. \*\*/.test(line)) title = i;
    if (!line.trim().startsWith("줄:") || title < 0) return;
    const ids = line.split("줄:")[1].split("·").map((x) => x.trim()).filter(Boolean);
    const open = ids.filter((id) => state.get(id));
    for (const id of ids) seen.set(id, (seen.get(id) ?? 0) + 1);
    const tally = MARKS.map((m) => [m, open.filter((id) => state.get(id) === m).length]).filter(([, n]) => n);
    const order = ["🐞", "⬜", "🟠", "🟡"];
    tally.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
    const count = ` · ${open.length}줄${tally.map(([m, n]) => ` ${m}${n}`).join("")}`;
    lines[title] = lines[title].replace(/ · \d+줄( [⬜🐞🟠🟡]\d+)*/u, "").replace(/\s*$/, "") + count + "  ";
    title = -1;
  });
  return {
    text: text.slice(0, from) + lines.join("\n") + text.slice(to),
    missing: [...state].filter(([id, st]) => st && !seen.has(id)).map(([id]) => id),
    twice: [...seen].filter(([, n]) => n > 1).map(([id]) => id),
    done: [...seen.keys()].filter((id) => !state.get(id)),
  };
}

export const lineOf = (r) => {
  const tag = r.section.split(/[.\s]/)[0];
  const state = r.same ? "=" : r.status ?? "-";
  return `[${tag}] ${r.id} ${state} ${r.date ? `${r.date} ` : ""}${r.text}${r.note ? ` — ${r.note}` : ""}`;
};

function main(argv) {
  let text = null;
  try { text = readFileSync(fileURLToPath(new URL(`../${TABLE}`, import.meta.url)), "utf8"); } catch { text = null; }
  const rows = text ? parseRows(text) : null;
  const words = argv.filter((a) => !a.startsWith("--"));
  if (argv.includes("--hook") || argv.length === 0) {
    console.log(reminder(rows, TABLE, text && endOf(text), text && purposeOf(text)));
    return;
  }
  if (!rows) { console.log(reminder(null)); return; }
  if (argv.includes("--tidy")) {
    const t = tidyGroups(text);
    if (t.text !== text) writeFileSync(fileURLToPath(new URL(`../${TABLE}`, import.meta.url)), t.text);
    console.log(`안 된 줄 ${OPEN.concat("🟡").reduce((n, m) => n + counts(rows)[m], 0)} · 묶음에 없음: ${t.missing.join(" ") || "-"} · 두 번: ${t.twice.join(" ") || "-"} · 됐는데 묶음에 남음: ${t.done.join(" ") || "-"}`);
    return;
  }
  let list = words.length ? pick(rows, words) : rows;
  if (argv.includes("--open")) list = OPEN.flatMap((m) => list.filter((r) => r.status === m));
  for (const r of list) console.log(lineOf(r));
  console.log(`(${list.length}줄)`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
