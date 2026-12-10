import { test } from "node:test";
import assert from "node:assert/strict";
import { edgeSpeed, EDGE } from "../src/core/edge-scroll.js";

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
