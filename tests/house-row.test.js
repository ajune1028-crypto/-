import test from "node:test";
import assert from "node:assert/strict";
import { groupSizes, seatHouses, shares } from "../src/core/house-row.js";

// The owner, 25 December: "4개를 넣었다고 쳐봐… 2개밖에 놓을 자리가 없으면은 그게 1, 2번하고 섞이고 3, 4번 섞이고".
test("houses that do not fit share a place from the front: four in two are 1·2 and 3·4", () => {
  assert.deepEqual(groupSizes(4, 2), [2, 2]);
  assert.deepEqual(groupSizes(4, 4), [1, 1, 1, 1]);
  assert.deepEqual(groupSizes(4, 9), [1, 1, 1, 1], "never more places than houses");
});

test("one place short, only one pair shares; the rest stay whole", () => {
  assert.deepEqual(groupSizes(4, 3), [2, 1, 1]);
  assert.deepEqual(groupSizes(3, 2), [2, 1]);
  assert.deepEqual(groupSizes(5, 3), [2, 2, 1]);
});

test("with a single place every colour is in the one house; no house is ever left out", () => {
  assert.deepEqual(groupSizes(2, 1), [2]);
  assert.deepEqual(groupSizes(4, 1), [4]);
  assert.deepEqual(groupSizes(3, 0), [3], "there is always room for one");
  for (let n = 1; n < 12; n++) for (let k = 0; k < 12; k++) assert.equal(groupSizes(n, k).reduce((a, b) => a + b, 0), n);
});

test("sharing one house: two and three side by side, the first put on the left, all as wide as each other", () => {
  assert.deepEqual(shares(1), [[0, 1, 0, 1]]);
  assert.deepEqual(shares(2), [[0, 0.5, 0, 1], [0.5, 1, 0, 1]]);
  assert.equal(shares(3).length, 3);
  for (const [a, b, top, foot] of shares(3)) assert.ok(Math.abs(b - a - 1 / 3) < 1e-9 && top === 0 && foot === 1);
});

// The owner, 25 December: "4개가 한꺼번에 섞인 경우도 확인해줘": four thin stripes left the first and the last a thread.
test("four in one house are its four panes, 1 and 2 over 3 and 4 (as they stand when they are two houses again); more go on so", () => {
  assert.deepEqual(shares(4), [[0, 0.5, 0, 0.5], [0.5, 1, 0, 0.5], [0, 0.5, 0.5, 1], [0.5, 1, 0.5, 1]]);
  assert.deepEqual(shares(5).map((s) => s[2]), [0, 0, 0.5, 0.5, 0.5], "the wider lower half takes the odd one");
  for (let m = 1; m < 10; m++) {
    const all = shares(m);
    assert.equal(all.length, m, "every one has its part");
    const area = all.reduce((sum, [a, b, c, d]) => sum + (b - a) * (d - c), 0);
    assert.ok(Math.abs(area - 1) < 1e-9, "and together they are the whole house");
  }
});

const SIZE = { size: 18, gap: 4 };

test("where they stand: beside the name while they fit there", () => {
  assert.deepEqual(seatHouses({ n: 3, ...SIZE, beside: 62, width: 120, rows: 1 }), { under: false, cols: 3, sizes: [1, 1, 1], scale: 1 });
});

test("where they stand: in a line under the name when there is room there, each whole", () => {
  assert.deepEqual(seatHouses({ n: 4, ...SIZE, beside: 40, width: 120, rows: 1 }), { under: true, cols: 4, sizes: [1, 1, 1, 1], scale: 1 });
  assert.deepEqual(seatHouses({ n: 7, ...SIZE, beside: 40, width: 120, rows: 2 }), { under: true, cols: 5, sizes: [1, 1, 1, 1, 1, 1, 1], scale: 1 }, "and on a second line");
});

test("no room anywhere: they share places, wherever there are more of them", () => {
  assert.deepEqual(seatHouses({ n: 4, ...SIZE, beside: 40, width: 120, rows: 0 }), { under: false, cols: 2, sizes: [2, 2], scale: 1 });
  assert.deepEqual(seatHouses({ n: 4, ...SIZE, beside: 0, width: 120, rows: 0 }), { under: false, cols: 1, sizes: [4], scale: 1 }, "a long name still leaves one place");
  assert.deepEqual(seatHouses({ n: 4, ...SIZE, beside: 18, width: 62, rows: 1 }), { under: true, cols: 3, sizes: [2, 1, 1], scale: 1 });
});

test("at the very edge of fitting nothing flickers: what shares keeps sharing until there is a little to spare", () => {
  const at = (beside, before) => seatHouses({ n: 2, ...SIZE, beside, width: 120, rows: 0, before });
  assert.deepEqual(at(40).sizes, [1, 1]);
  assert.deepEqual(at(39).sizes, [2]);
  const one = { under: false, sizes: [2] };
  assert.deepEqual(at(41, one).sizes, [2], "only just enough: still one");
  assert.deepEqual(at(44, one).sizes, [1, 1], "a little to spare: two again");
  assert.deepEqual(at(40, { under: false, sizes: [1, 1] }).sizes, [1, 1]);
  const line = (beside, before) => seatHouses({ n: 2, ...SIZE, beside, width: 120, rows: 1, before }).under;
  assert.equal(line(41, { under: true, sizes: [1, 1] }), true, "nor do they hop up beside the name and down again");
  assert.equal(line(44, { under: true, sizes: [1, 1] }), false);
});

// 5 December: "많아지면 집 크기가 줄어들고 아래로 나열".
test("a little too many to stand there: they stand a little smaller first, and only then go under the name or share", () => {
  const at = (o) => seatHouses({ n: 3, ...SIZE, width: 200, rows: 1, smallest: 0.78, ...o });
  assert.equal(at({ beside: 62 }).scale, 1);
  const small = at({ beside: 56 });
  assert.ok(!small.under && small.scale < 1 && small.sizes.length === 3, "smaller, still beside the name: " + JSON.stringify(small));
  const under = at({ beside: 40 });
  assert.ok(under.under && under.scale === 1, "no room even so: under it at their own size");
  const share = at({ beside: 40, rows: 0 });
  assert.deepEqual([share.under, share.scale, share.sizes], [false, 1, [2, 1]], "nowhere to go: they share, at their own size");
});
