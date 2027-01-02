import test from "node:test";
import assert from "node:assert/strict";
import { wayBetween, wayAt, wayPath, wayUntil, measured, standOn, partedAt } from "../src/core/way.js";

const near = (a, b, by = 0.06) => a.every((v, i) => Math.abs(v - b[i]) <= by);
/** The strokes of a path as lists of four points. */
const strokes = (d) => d.split("M").filter(Boolean).map((s) => s.replace("C", " ").trim().split(/\s+/).map(Number)).map((n) => [[n[0], n[1]], [n[2], n[3]], [n[4], n[5]], [n[6], n[7]]]);

test("a way goes from the side that faces the other card: side by side from right to left, one under the other from bottom to top", () => {
  const side = wayBetween([0, 0, 200, 100], [500, 40, 700, 140]);
  assert.deepEqual([side[0], side[3]], [[200, 50], [500, 90]]);
  const under = wayBetween([0, 0, 200, 100], [60, 400, 260, 500]);
  assert.deepEqual([under[0], under[3]], [[100, 100], [160, 400]]);
  assert.ok(near(wayAt(side, 0.5), [350, 70]) && near(wayAt(under, 0.5), [130, 250]), "its middle is halfway between its ends");
  const back = wayBetween([500, 0, 700, 100], [0, 0, 200, 100]);
  assert.deepEqual([back[0], back[3]], [[500, 50], [200, 50]], "to the left as well");
});

test("its bead stands at its middle, or as near to that as no card covers; where cards cover all of it, nowhere", () => {
  const way = wayBetween([0, 0, 100, 100], [500, 0, 600, 100]);
  assert.equal(standOn(way, 9, [[0, 0, 100, 100], [500, 0, 600, 100]]), 0.5);
  const t = standOn(way, 9, [[0, 0, 100, 100], [280, 0, 330, 100], [500, 0, 600, 100]]);
  const [x] = wayAt(way, t);
  assert.ok(x + 9 <= 280 && x > 245, "beside the card that lies on the middle: " + x);
  assert.equal(standOn(way, 9, [[0, 0, 100, 100], [280, 0, 330, 100], [500, 0, 600, 100]], 0.04), null, "not so far from it");
  assert.equal(standOn(way, 9, [[0, 0, 600, 100]]), null);
  // Two cards 12 px apart have room for one 12 px wide, and for no wider.
  const close = [[0, 0, 100, 100], [112, 0, 212, 100]];
  assert.deepEqual([6, 6.5].map((r) => standOn(wayBetween(...close), r, close)), [0.5, null]);
});

test("the way parts for it: both strokes go from its rim out to the ends, along the same curve", () => {
  const way = wayBetween([0, 0, 100, 100], [400, 300, 500, 400]);
  const parts = strokes(partedAt(way, 0.5, 18));
  assert.equal(parts.length, 2);
  const mid = wayAt(way, 0.5);
  assert.ok(near(parts[0][3], way[0]) && near(parts[1][3], way[3]), "out to both ends");
  for (const p of parts) {
    const away = Math.hypot(p[0][0] - mid[0], p[0][1] - mid[1]);
    assert.ok(away >= 17.9 && away < 20.5, "from its rim: " + away);
  }
  assert.ok(Math.abs(parts[0][0][0] + parts[1][0][0] - 2 * mid[0]) < 0.3, "as far on both sides");
  // On the curve it was: a point of a part is a point of the whole.
  const on = wayAt(parts[1], 0.5);
  let off = Infinity;
  for (let t = 0; t <= 1; t += 0.001) off = Math.min(off, Math.hypot(wayAt(way, t)[0] - on[0], wayAt(way, t)[1] - on[1]));
  assert.ok(off < 0.3, "off by " + off);
  // With no room left at a side there is no stroke there.
  assert.equal(strokes(partedAt(wayBetween([0, 0, 100, 100], [124, 0, 224, 100]), 0.5, 14)).length, 0);
  assert.match(wayPath(way), /^M100 50 C/);
});

test("the sand goes along it evenly: after half its length one is halfway, and its first part ends just there", () => {
  const way = wayBetween([0, 0, 100, 100], [700, 300, 800, 400]);
  const along = measured(way);
  assert.ok(along.long > Math.hypot(600, 300) && along.long < 900, "as long as it is: " + along.long);
  assert.deepEqual([along.at(0), along.at(along.long), along.at(-5), along.at(1e6)], [0, 1, 0, 1]);
  assert.ok(Math.abs(along.at(along.long / 2) - 0.5) < 0.01 && Math.abs(along.to(0.5) - along.long / 2) < 1);
  for (const s of [40, 200, 433, 600]) assert.ok(Math.abs(along.to(along.at(s)) - s) < 0.01, "there and back: " + s);
  const [[a, , , d]] = strokes(wayPath(wayUntil(way, along.at(200))));
  assert.ok(near(a, way[0]) && near(d, wayAt(way, along.at(200)), 0.1));
});
