import { test } from "node:test";
import assert from "node:assert/strict";
import { edgeSpeed, EDGE, restWatch } from "../src/core/edge-scroll.js";

const span = { top: 200, bottom: 700 };
const opts = { band: 72, max: 900 };

test("a finger away from both ends moves nothing", () => {
  assert.equal(edgeSpeed(450, span, opts), 0);
  assert.equal(edgeSpeed(200 + 73, span, opts), 0);
  assert.equal(edgeSpeed(700 - 73, span, opts), 0);
});

test("near the bottom the list goes down, faster the nearer the end (the square of how far in)", () => {
  const a = edgeSpeed(700 - 60, span, opts);
  const b = edgeSpeed(700 - 30, span, opts);
  const c = edgeSpeed(700 - 2, span, opts);
  assert.ok(a > 0 && b > a && c > b, JSON.stringify({ a, b, c }));
  // Halfway into the band is a quarter of the fastest.
  assert.ok(Math.abs(edgeSpeed(700 - 36, span, opts) - 900 * 0.25) < 1);
});

test("near the top it goes up the same way", () => {
  assert.ok(edgeSpeed(200 + 30, span, opts) < 0);
  assert.equal(edgeSpeed(200 + 30, span, opts), -edgeSpeed(700 - 30, span, opts));
});

test("past an end (over the planet, over the bottom buttons) it goes at its fastest", () => {
  assert.equal(edgeSpeed(760, span, opts), 900);
  assert.equal(edgeSpeed(120, span, opts), -900);
});

test("a short list never has a band larger than a fifth of what is seen of it", () => {
  const short = { top: 300, bottom: 450 };
  assert.equal(edgeSpeed(375, short, opts), 0);
  assert.ok(edgeSpeed(445, short, opts) > 0);
  assert.equal(edgeSpeed(450 - 31, short, opts), 0);
});

test("slowly at first: a finger just come into the band moves the list a little, then more", () => {
  const full = edgeSpeed(700 - 2, span, opts);
  const at0 = edgeSpeed(700 - 2, span, { ...opts, since: 0 });
  const mid = edgeSpeed(700 - 2, span, { ...opts, since: EDGE.easeMs / 2 });
  const late = edgeSpeed(700 - 2, span, { ...opts, since: EDGE.easeMs * 2 });
  assert.ok(at0 > 0 && at0 < mid && mid < late, JSON.stringify({ at0, mid, late }));
  assert.equal(late, full);
});

test("a finger is at rest only after it has kept still a moment; one on its way never is, however slow", () => {
  const w = restWatch();
  let t = 0;
  for (let y = 0; y < 300; y += 2) w.at(0, y, (t += 16)); // 125 px a second, the whole way
  assert.equal(w.still(t), false);
  const end = t;
  assert.equal(w.still(end + 100), false, "not yet");
  assert.equal(w.still(end + 180), true, "a moment later it is");
  w.at(1, 300, end + 200);
  assert.equal(w.still(end + 200), true, "a tremble is no move");
  w.at(1, 330, end + 216);
  assert.equal(w.still(end + 216), false, "on its way again");
});
