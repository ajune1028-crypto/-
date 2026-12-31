import test from "node:test";
import assert from "node:assert/strict";
import { compare } from "../tools/same-diff.mjs";

const thing = (k, up, box, more = {}) => ({ k, up, text: "", box, look: { color: "black", opacity: "1" }, ...more });
const screen = () => [thing("#app", -1, [0, 0, 400, 800]), thing("#bar", 0, [0, 0, 400, 50]), thing("#bar>button", 1, [10, 10, 30, 30], { text: "저장" })];

test("the same screen twice tells nothing, nor does a pixel's rounding", () => {
  assert.deepEqual(compare(screen(), screen()), []);
  const now = screen();
  now[2].box = [11, 10, 30, 30];
  assert.deepEqual(compare(screen(), now), []);
});

test("what went is told once, not each thing inside it; what came too", () => {
  assert.deepEqual(compare(screen(), screen().slice(0, 1)), ["없어짐 #bar"]);
  assert.deepEqual(compare(screen().slice(0, 1), screen()), ["새로 생김 #bar"]);
});

test("a thing that only went along is not told; one that moved in it is", () => {
  const now = screen();
  now[1].box = [0, 20, 400, 50];
  now[2].box = [10, 30, 30, 30];
  assert.deepEqual(compare(screen(), now), ["자리 0,0 → 0,20 | #bar"]);
  now[2].box = [60, 30, 30, 30];
  assert.equal(compare(screen(), now).length, 2);
});

test("words, colours and looks: told where they begin", () => {
  const now = screen();
  for (const t of now.slice(1)) t.look = { ...t.look, color: "red" };
  now[2].text = "보내기";
  assert.deepEqual(compare(screen(), now), ["글자색 black → red | #bar", '글이 바뀜 #bar>button: "저장" → "보내기"']);
});
