import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRows, counts, pick, reminder, endOf, purposeOf, lineOf, tidyGroups } from "../tools/rows.mjs";

const SAMPLE = `# 하신 말 전부
- 옛 목록(\`owner-all.txt\`, 231개, M001~M232, 옛 목록 끝 M232)
## 1. 첫 설명 (11월 10일)
| # | 하신 말 | 상태 | 근거 |
|---|---|---|---|
| FD54 | **노래 잇기 모드: 다른 창** | ⬜ | |
| FD58 | 순서 저장 | 🟠 | 보드에만 |
## 2. 11월 10일~14일
| # | 날짜 | 하신 말 | 상태 | 근거 |
|---|---|---|---|---|
| O15 | 11/14 | 다 들어 있니? | 🐞→✅ | 12/10에 꺼냄 |
| O01 | 11/10 | (플러그인) | - | 기능 아님 |
| M078 | 11/21 | 잇기 줄 색 | 🟡 | |
| M057 | 11/16 | 행성 버그 | 🐞 | |
## 4. 작업 중에 보내신 말
| # | 날짜 | 하신 말 | 상태 | 근거 |
|---|---|---|---|---|
| W001 | 11/14 | 파랗게 뜨는 것 없애기 | = | M003i |
| W002a | 11/14 | 사진으로 보여 준 것 | 🟡 | |
`;

test("rows keep their section, their id and the state they are in now", () => {
  const rows = parseRows(SAMPLE);
  assert.deepEqual(rows.map((r) => r.id), ["FD54", "FD58", "O15", "O01", "M078", "M057", "W001", "W002a"]);
  assert.equal(rows[0].section, "1. 첫 설명 (11월 10일)");
  assert.equal(rows[0].status, "⬜");
  assert.equal(rows[2].status, "✅", "after an arrow the last state counts");
  assert.equal(rows[3].status, null, "a row that is not a feature has no state");
  assert.equal(rows[6].status, null, "a row that says the same as another is not counted twice");
  assert.equal(rows[6].same, true);
  assert.equal(rows[3].same, false);
});

test("counts say how many rows are in each state", () => {
  const c = counts(parseRows(SAMPLE));
  assert.deepEqual(c, { "⬜": 1, "🐞": 1, "🟠": 1, "🟡": 2, "✅": 1 });
});

test("pick finds the rows that hold any of the words, without the bold marks", () => {
  const found = pick(parseRows(SAMPLE), ["잇기"]);
  assert.deepEqual(found.map((r) => r.id), ["FD54", "M078"]);
  assert.ok(!found[0].text.includes("**"));
});

test("the reminder names the table, the undone count and how far the reading has gone", () => {
  const text = reminder(parseRows(SAMPLE), "docs/x.md");
  assert.match(text, /docs\/x\.md/);
  assert.match(text, /안 함 1/);
  assert.match(text, /버그 1/);
  assert.match(text, /M078/, "the last message read so far");
  assert.match(text, /node tools\/rows\.mjs/);
});

test("the reminder says what all of it is for, as the table's top has it, so every message begins there", () => {
  const top = SAMPLE.replace("## 1. 첫", "## 0. 할 일 차례\n\n### 우리의 목적 (녹음 다섯)\n\n0. **우리의 목적: 같이 생각하고 같이 하는 앱** · 3줄 ⬜3  \n   줄: FD54\n\n## 1. 첫");
  assert.equal(purposeOf(top), "같이 생각하고 같이 하는 앱");
  assert.equal(purposeOf(SAMPLE), null);
  assert.match(reminder(parseRows(top), "docs/x.md", null, purposeOf(top)), /\[우리의 목적\] 같이 생각하고 같이 하는 앱/);
  assert.ok(!reminder(parseRows(SAMPLE), "docs/x.md").includes("우리의 목적"));
});

test("the reminder reads how far against the old list's end, and how far the messages sent during work go", () => {
  assert.equal(endOf(SAMPLE), "M232");
  assert.equal(endOf("no marker here"), null);
  const text = reminder(parseRows(SAMPLE), "docs/x.md", endOf(SAMPLE));
  assert.match(text, /읽은 데까지 M078 \/ M232/);
  assert.match(text, /작업 중 메시지 W002a까지/);
  assert.match(text, /같은 말 1/, "rows that repeat another are told apart, not hidden");
});

test("a listed row shows its state, '=' for one that repeats another and '-' for no feature", () => {
  const rows = parseRows(SAMPLE);
  assert.match(lineOf(rows[0]), /^\[1\] FD54 ⬜ /);
  assert.match(lineOf(rows[6]), /^\[4\] W001 = 11\/14 /);
  assert.match(lineOf(rows[3]), /^\[2\] O01 - 11\/10 /);
});

test("a missing table is said plainly, with how to bring it back", () => {
  const text = reminder(null, "docs/x.md");
  assert.match(text, /없/);
});

test("the order at the top holds every open row once, and its counts are written by the tool", () => {
  const table = [
    "## 0. 할 일 차례", "",
    "1. **홈 (#1)** · 9줄 🐞9  ", "   줄: M001 · M002", "   지금: 하는 중", "",
    "2. **소리 (#2)**  ", "   줄: M003 · M001", "",
    "3. **다 된 것 (#3)** · 1줄 ⬜1  ", "   줄: M004", "",
    "## 3. 11월 14일부터", "",
    "| # | 날짜 | 하신 말 | 상태 | 근거 |", "|---|---|---|---|---|",
    "| M001 | 1 | 가 | 🐞 | |", "| M002 | 1 | 나 | ⬜ | |", "| M003 | 1 | 다 | 🟡 | |",
    "| M004 | 1 | 라 | ✅ | |", "| M005 | 1 | 마 | 🟠 | |", "",
  ].join("\n");
  const { text, missing, twice, done } = tidyGroups(table);
  assert.deepEqual(missing, ["M005"], "an open row no group holds");
  assert.deepEqual(twice, ["M001"], "a row two groups hold");
  assert.deepEqual(done, ["M004"], "a done row still in a group");
  assert.match(text, /1\. \*\*홈 \(#1\)\*\* · 2줄 🐞1 ⬜1 {2}\n/);
  assert.match(text, /2\. \*\*소리 \(#2\)\*\* · 2줄 🐞1 🟡1 {2}\n/);
  assert.match(text, /3\. \*\*다 된 것 \(#3\)\*\* · 0줄 {2}\n/);
  assert.equal(tidyGroups(text).text, text, "a second run changes nothing");
});
