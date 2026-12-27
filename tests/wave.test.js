import { test } from "node:test";
import assert from "node:assert/strict";
import { along, frontAt, reachedAt, whereMet, WHOLE } from "../src/ui/wave.js";

test("a colour that runs over the house: it sets out small and ends past the farthest corner", () => {
  assert.equal(along(0), 0);
  assert.equal(along(1), 1);
  for (let t = 0.05; t < 1; t += 0.05) assert.ok(along(t) > along(t - 0.05), "always onward");
  const w = { x: 100, y: 200, at: 1000, ms: 640, begin: 30, end: 2000 };
  assert.ok(frontAt(w, 900) < 20 && frontAt(w, 5000) > 1000 * WHOLE);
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
