import { test } from "node:test";
import assert from "node:assert/strict";
import { along, frontAt, reachedAt, stepsOf, whereMet } from "../src/ui/wave.js";

test("a colour that runs over the house: it sets out small and ends past the farthest corner", () => {
  assert.equal(along(0), 0);
  assert.equal(along(1), 1);
  for (let t = 0.05; t < 1; t += 0.05) assert.ok(along(t) > along(t - 0.05), "always onward");
  const w = { x: 100, y: 200, at: 1000, ms: 640, begin: 30, end: 2000 };
  assert.equal(frontAt(w, 900), 30);
  assert.equal(frontAt(w, 5000), 2000);
  for (const far of [40, 200, 500]) assert.ok(Math.abs(frontAt(w, w.at + reachedAt(w, far)) - far) < 3, "it knows when it is " + far + " px away");
  assert.equal(reachedAt(w, 99999), w.ms, "nothing is left out");
});

test("another colour let go inside the first one's comes up with its front from behind; one from outside meets it on the way", () => {
  const first = { x: 100, y: 200, at: 0, ms: 640, begin: 30, end: 3000 };
  const inside = whereMet(first, { x: 140, y: 200, at: 180, ms: 380, begin: 30, end: 3000 });
  assert.ok(inside && inside.at > 200 && inside.at < 560, "while both are under way: " + JSON.stringify(inside));
  assert.ok(inside.x > 140 && Math.abs(inside.y - 200) < 1, "on the side it set out to");
  assert.ok(Math.abs(Math.hypot(inside.x - 100, inside.y - 200) - frontAt(first, inside.at)) < 1, "at the first one's front");
  const outside = whereMet(first, { x: 900, y: 200, at: 120, ms: 520, begin: 30, end: 3000 });
  assert.ok(outside && outside.x > 100 && outside.x < 900, "between them: " + JSON.stringify(outside));
  assert.equal(whereMet(first, { x: 140, y: 200, at: 800, ms: 380, begin: 30, end: 3000 }), null, "the first is over by then");
});

test("its way in steps: what is made larger with it and scaled back by as much stays where it is, between two steps as well", () => {
  const steps = stepsOf({ x: 0, y: 0, at: 0, ms: 640, begin: 16, end: 820 });
  assert.equal(steps[0].offset, 0);
  assert.equal(steps.at(-1).offset, 1);
  assert.ok(Math.abs(steps.at(-1).size - 1) < 1e-9);
  for (let k = 1; k < steps.length; k++) {
    const [a, b] = [steps[k - 1], steps[k]];
    assert.ok(b.offset >= a.offset && b.size > a.size, "onward");
    for (const p of [0.25, 0.5, 0.75]) {
      const off = (a.size + (b.size - a.size) * p) * (1 / a.size + (1 / b.size - 1 / a.size) * p) - 1;
      assert.ok(Math.abs(off) < 0.012, "it stays put (" + off.toFixed(4) + ")");
    }
  }
});
