// The marble a held room is on its way to a house (ui/carry.js): it follows as a drop would, and rests when the finger does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { springStep, drawnOut } from "../src/ui/carry.js";

test("drawn after the finger it is there within a third of a second, past it by a hair at most, and then it is still", () => {
  let [x, v] = [0, 0];
  let most = 0;
  for (let t = 0; t < 0.34; t += 0.004) {
    [x, v] = springStep(x, v, 100, 0.004);
    most = Math.max(most, x);
  }
  assert.ok(Math.abs(x - 100) < 1, "there: " + x);
  assert.ok(most < 104, "hardly past it: " + most);
  for (let i = 0; i < 400; i++) [x, v] = springStep(x, v, 100, 0.004);
  assert.ok(Math.abs(x - 100) < 1e-3 && Math.abs(v) < 1e-2, "still");
});

test("moved it is drawn out the way it goes, a tenth at most; slow or still it is round", () => {
  assert.deepEqual(drawnOut(0, 0), { angle: 0, along: 1, across: 1 });
  assert.equal(drawnOut(60, 60).along, 1, "a slow hand leaves it round");
  const fast = drawnOut(0, 5000);
  assert.ok(Math.abs(fast.angle - Math.PI / 2) < 1e-9 && Math.abs(fast.along - 1.1) < 1e-9 && fast.across < 1, JSON.stringify(fast));
});
