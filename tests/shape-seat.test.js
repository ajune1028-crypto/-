import { test } from "node:test";
import assert from "node:assert/strict";
import { chordAt, seatShape, lineIn, placeUnder } from "../src/core/home-look.js";

const round = Array.from({ length: 120 }, (_, i) => [50 + 50 * Math.cos((i / 120) * 2 * Math.PI), 50 + 50 * Math.sin((i / 120) * 2 * Math.PI)]);
// Something like a heart: broad above, a point below.
const heart = [[50, 14], [62, 4], [80, 0], [96, 10], [100, 30], [90, 50], [70, 76], [50, 100], [30, 76], [10, 50], [0, 30], [4, 10], [20, 0], [38, 4]];

test("the shape goes as far as the room, and shrinks only for what it would cover", () => {
  assert.deepEqual(seatShape(round, { x: 0, y: 0, w: 100, h: 100 }), { s: 1, x: 0, y: 0 });
  // Two small things in the lower corners: a circle and a heart leave those free, a square does not.
  const corners = [{ x: 0, y: 92, w: 10, h: 8 }, { x: 90, y: 92, w: 10, h: 8 }];
  assert.equal(seatShape(round, { x: 0, y: 0, w: 100, h: 100 }, corners).s, 1);
  assert.equal(seatShape(heart, { x: 0, y: 0, w: 100, h: 100 }, [{ x: 0, y: 84, w: 30, h: 16 }, { x: 70, y: 84, w: 30, h: 16 }]).s, 1);
  const square = [[0, 0], [100, 0], [100, 100], [0, 100]].flatMap((p, i, all) => Array.from({ length: 25 }, (_, n) => [p[0] + ((all[(i + 1) % 4][0] - p[0]) * n) / 25, p[1] + ((all[(i + 1) % 4][1] - p[1]) * n) / 25]));
  assert.ok(seatShape(square, { x: 0, y: 0, w: 100, h: 100 }, corners).s < 0.9);
});

test("a larger room never makes it smaller, whatever stands in its corners", () => {
  for (const shape of [round, heart]) {
    let was = 0;
    for (let n = 60; n <= 400; n += 7) {
      const box = { x: 4, y: 20, w: n - 8, h: n * 1.1 - 24 };
      const s = seatShape(shape, box, [{ x: 6, y: n * 1.1 - 20, w: 17, h: 16 }, { x: n - 40, y: n * 1.1 - 20, w: 34, h: 16 }]).s;
      assert.ok(s >= was - 0.012, `${n}: ${was} → ${s}`);
      was = s;
    }
  }
});

test("a day stands where the shape is wide enough for it, and what it holds under it, inside", () => {
  const line = lineIn(heart, 60, 12);
  assert.ok(line.y > 8 && line.y < 30, JSON.stringify(line));
  assert.ok(line.w >= 60);
  assert.equal(lineIn(heart, 120, 12), null);
  const place = placeUnder(heart, line.y + 14);
  for (const y of [place.y, place.y + place.h]) {
    const [l, r] = chordAt(heart, y, 50);
    assert.ok(place.x >= l && place.x + place.w <= r, JSON.stringify([place, l, r]));
  }
  assert.ok(place.w > 25 && place.h > 18, JSON.stringify(place));
});

test("how far it goes to both sides: the notch of a heart is outside it", () => {
  assert.equal(chordAt(heart, 6, 50), null);
  assert.deepEqual(chordAt(round, 50, 50).map(Math.round), [0, 100]);
});
