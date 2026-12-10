// The owner's every-word table: each message they sent, one row each, with the
// state it is in now (⬜ not done, 🐞 bug left, 🟠 part, 🟡 built but not seen on
// screen, ✅ a scenario runs it). The table stays out of git because the
// repository is public (docs/superpowers/source/ is ignored), so it lives only
// in the container that made it.
//
//   node tools/rows.mjs --hook       short reminder (the hook in .claude/settings.json)
//   node tools/rows.mjs --open       every row that is not done, bugs first
//   node tools/rows.mjs 잇기 원본     rows that hold any of the words (groups first)
//   node tools/rows.mjs --open 잇기   the same, only the ones not done
import { readFileSync } from "node:fs";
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
    rows.push({
      id: cells[0],
      section,
      date: cell("날짜") ?? "",
      text: plain(cell("하신 말") ?? cells[1]),
      status: stateOf(cell("상태") ?? ""),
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

function lastRead(rows) {
  let best = null;
  let n = -1;
  for (const r of rows) {
    const m = /^M(\d+)/.exec(r.id);
    if (m && +m[1] >= n) { n = +m[1]; best = r.id; }
  }
  return best;
}

export function reminder(rows, path = TABLE, total = null) {
  if (!rows) {
    return [
      `[하신 말 표] 이 컨테이너에 없어요: ${path} (공개 저장소라 올리지 않는 파일).`,
      "원문은 세션 기록에서 다시 꺼낸다(CLAUDE.md '실행하기 전에' 2). 그 전에는 owner-requests·rulings·본질 문서에서 전에 한 말을 찾는다.",
    ].join("\n");
  }
  const c = counts(rows);
  const tally = MARKS.map((m) => `${NAMES[m]} ${c[m]}`).join(" · ");
  const read = lastRead(rows);
  return [
    `[하신 말 표] ${path}: 주인의 원문을 한 줄씩, 지금 상태와 함께.`,
    `${tally}${read ? ` · 읽은 데까지 ${read}${total ? ` / M${total}` : ""}` : ""}`,
    "무엇이든 손대기 전에 `node tools/rows.mjs <낱말>`로 그 부분의 줄을 먼저 보고, 끝나면 그 줄의 상태를 고친다. 안 한 것 전부: `node tools/rows.mjs --open`",
  ].join("\n");
}

const lineOf = (r) => {
  const tag = r.section.split(/[.\s]/)[0];
  return `[${tag}] ${r.id} ${r.status ?? "-"} ${r.date ? `${r.date} ` : ""}${r.text}${r.note ? ` — ${r.note}` : ""}`;
};

function main(argv) {
  let text = null;
  try { text = readFileSync(fileURLToPath(new URL(`../${TABLE}`, import.meta.url)), "utf8"); } catch { text = null; }
  const rows = text ? parseRows(text) : null;
  const words = argv.filter((a) => !a.startsWith("--"));
  if (argv.includes("--hook") || argv.length === 0) {
    console.log(reminder(rows, TABLE, text && /메시지 (\d+)개/.exec(text)?.[1]));
    return;
  }
  if (!rows) { console.log(reminder(null)); return; }
  let list = words.length ? pick(rows, words) : rows;
  if (argv.includes("--open")) list = OPEN.flatMap((m) => list.filter((r) => r.status === m));
  for (const r of list) console.log(lineOf(r));
  console.log(`(${list.length}줄)`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
