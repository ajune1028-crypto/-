import test from "node:test";
import assert from "node:assert/strict";
import { cutPieces, freshStrips } from "../src/core/tiles.js";

/** How many times each dot of a w × h picture is covered by the boxes. */
function cover(w, h, boxes) {
  const n = new Uint8Array(w * h);
  for (const [x, y, bw, bh] of boxes) for (let j = y; j < y + bh; j++) for (let i = x; i < x + bw; i++) {
    assert.ok(i >= 0 && j >= 0 && i < w && j < h, "inside the picture");
    n[j * w + i]++;
  }
  return n;
}

test("cutPieces covers an area once, in pieces no larger than asked, the middle ones first", () => {
  const pieces = cutPieces([[0, 0, 230, 420]], 100, [115, 210]);
  assert.equal(pieces.length, 15);
  assert.ok(pieces.every(([, , w, h]) => w <= 100 && h <= 100));
  assert.ok(cover(230, 420, pieces).every((n) => n === 1));
  const far = ([x, y, w, h]) => Math.hypot(x + w / 2 - 115, y + h / 2 - 210);
  for (let i = 1; i < pieces.length; i++) assert.ok(far(pieces[i]) >= far(pieces[i - 1]));
  assert.deepEqual(cutPieces([[5, 5, 0, 40], [5, 5, 40, 0]], 100), []);
});

test("freshStrips is exactly what a pushed picture leaves bare", () => {
  const [w, h] = [40, 60];
  for (const [dx, dy] of [[0, 0], [7, 0], [-7, 0], [0, 9], [0, -9], [7, 9], [-7, 9], [7, -9], [-7, -9], [39, 59]]) {
    const old = [Math.max(0, dx), Math.max(0, dy), w - Math.abs(dx), h - Math.abs(dy)];
    assert.ok(cover(w, h, [old, ...freshStrips(w, h, dx, dy)]).every((n) => n === 1), [dx, dy].join());
  }
  assert.deepEqual(freshStrips(w, h, 0, 0), []);
  assert.deepEqual(freshStrips(w, h, 40, 0), [[0, 0, 40, 60]]);
  assert.deepEqual(freshStrips(w, h, 3, -80), [[0, 0, 40, 60]]);
});
