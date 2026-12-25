// The line at the top of home (ui/sky.js): it gives once like a string where it was pulled, and hangs still again.
import { test } from "node:test";
import assert from "node:assert/strict";
import { swing, stringPath } from "../src/ui/sky.js";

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
