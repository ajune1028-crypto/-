// The line at the top of home (ui/sky.js): it gives once like a string where it was pulled, and hangs still again.
import { test } from "node:test";
import assert from "node:assert/strict";
import { springTo, swing, stringPath, edgeHalves, callOrder } from "../src/ui/string-line.js";

test("a pulled line swings about as far as it was pulled, a little back, and is still within a second", () => {
  let most = 0;
  let least = 0;
  for (let t = 0; t <= 1.2; t += 0.004) {
    most = Math.max(most, swing(t, 12));
    least = Math.min(least, swing(t, 12));
  }
  assert.equal(swing(0, 12), 0, "it starts from where it hangs");
  assert.ok(most > 10 && most < 14, "about as far as pulled: " + most);
  assert.ok(least < -1.5 && least > -5, "a little back past it: " + least);
  assert.equal(swing(0.9, 12), 0, "then it is still");
});

test("the line runs from where it is pulled to both its ends, tied at them", () => {
  const { left, right, under } = stringPath(400, 100, 12);
  assert.match(left, /^M 100 12 .* 0 0$/);
  assert.match(right, /^M 100 12 .* 400 0$/);
  assert.match(under, /^M 0 0 .* Z$/);
  // Still, it is a straight line.
  assert.ok(!/[1-9]\d* [1-9]/.test(stringPath(400, 100, 0).right.replace(/C ([\d.]+) 0 ([\d.]+) 0 400 0/, "")), "flat at rest");
});

test("a thing's edge comes as two halves that meet across from where they began, whichever side that is", () => {
  const box = { x: 10, y: 20, w: 100, h: 40, r: 20 };
  const ends = (d) => [d.match(/^M ([-\d.]+) ([-\d.]+)/).slice(1).map(Number), d.trim().split(" ").slice(-2).map(Number)];
  for (const [top, from, to] of [[true, 20, 60], [false, 60, 20]]) {
    const { left, right } = edgeHalves(box, { top });
    assert.deepEqual(ends(left), [[60, from], [60, to]]);
    assert.deepEqual(ends(right), [[60, from], [60, to]]);
    assert.ok(left.includes("10 ") && right.includes("110 "), "one round each side");
  }
  // Pulled, its long sides stand out.
  assert.deepEqual(ends(edgeHalves(box, { b: 4 }).left)[0][1] < 20, true);
});

test("the nearest to the press is called first", () => {
  const boxes = [{ x: 0, y: 0, w: 10, h: 10 }, { x: 40, y: 0, w: 10, h: 10 }, { x: 20, y: 0, w: 10, h: 10 }];
  assert.deepEqual(callOrder(boxes, { x: 46, y: 5 }), [1, 2, 0]);
  assert.deepEqual(callOrder(boxes, null), [0, 1, 2]);
});

test("what springs out on the end of the line goes a little past its place once, and is there within a second", () => {
  assert.equal(springTo(0), 0);
  assert.equal(springTo(2), 1);
  const way = Array.from({ length: 110 }, (_, i) => springTo(i / 100));
  const most = Math.max(...way);
  assert.ok(most > 1.05 && most < 1.25, "past it by a tenth or two: " + most);
  assert.ok(way.slice(60).every((v) => Math.abs(v - 1) < 0.03), "still from six tenths of a second on");
});
