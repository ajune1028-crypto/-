import test from "node:test";
import assert from "node:assert/strict";
import { cutPieces, oneMaking, pieceSeen, piecesIn, seenBefore, takenIn } from "../src/core/tiles.js";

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

test("piecesIn: the pieces fixed to the board that a picture shows, each dot of it in one, the middle ones first", () => {
  for (const [e, f] of [[0, 0], [37, -210], [-512, 512], [-1300, -77], [9000, -8000]]) {
    const [w, h, side] = [390, 244, 100];
    const pieces = piecesIn(e, f, w, h, side);
    assert.ok(cover(w, h, pieces.map((p) => pieceSeen(p, e, f, w, h, side))).every((n) => n === 1), [e, f].join());
    const far = ([i, j]) => Math.hypot((i + 0.5) * side + e - w / 2, (j + 0.5) * side + f - h / 2);
    for (let k = 1; k < pieces.length; k++) assert.ok(far(pieces[k]) >= far(pieces[k - 1]) - 1e-9);
    // One more all round: the ones in sight among them, every other of them out of sight.
    const wide = piecesIn(e, f, w, h, side, 1);
    const seen = new Set(pieces.map(String));
    assert.equal(wide.filter((p) => seen.has(String(p))).length, pieces.length);
    assert.ok(wide.filter((p) => !seen.has(String(p))).every((p) => pieceSeen(p, e, f, w, h, side) === null));
  }
});

test("pushed along, the same pieces are in sight again: only what comes in is new", () => {
  const [w, h, side] = [1000, 700, 256];
  const a = new Set(piecesIn(-300, -40, w, h, side).map(String));
  const b = piecesIn(-300 - 120, -40, w, h, side).map(String);
  assert.ok(b.filter((p) => !a.has(p)).length <= 4, "one column at most");
  // What was seen of a piece at a picture's edge is not all of it once it is pushed in.
  assert.equal(seenBefore([1, 1], [-300, -40], [-420, -40], w, h, side), true);
  const edge = piecesIn(-300, -40, w, h, side).find(([i]) => (i + 1) * side - 300 > w);
  assert.equal(seenBefore(edge, [-300, -40], [-420, -40], w, h, side), false);
  assert.equal(seenBefore(edge, [-300, -40], [-290, -40], w, h, side), true);
  assert.equal(seenBefore([40, 40], [-300, -40], [-420, -40], w, h, side), false);
});

test("takenIn: a box grows by whatever carries colour into it, and by what carries into that", () => {
  const rubs = [[100, 0, 200, 20], [190, 10, 300, 30], [500, 500, 600, 600]];
  assert.deepEqual(takenIn([0, 0, 50, 50], rubs), [0, 0, 50, 50]);
  assert.deepEqual(takenIn([90, 5, 110, 8], rubs), [90, 0, 300, 30]);
});

test("oneMaking: a piece alone, unless a 문지르기 runs through it: then the pieces that one touches, whole", () => {
  assert.deepEqual(oneMaking([3, 4], [], 100), [3, 4, 4, 5]);
  assert.deepEqual(oneMaking([3, 4], [[0, 0, 250, 90]], 100), [3, 4, 4, 5]);
  assert.deepEqual(oneMaking([1, 0], [[40, 10, 250, 90]], 100), [0, 0, 3, 1]);
  // (The pieces it touches are touched by another: that one's too.)
  assert.deepEqual(oneMaking([1, 0], [[40, 10, 250, 90], [290, 50, 310, 150]], 100), [0, 0, 4, 2]);
  assert.deepEqual(oneMaking([-2, -1], [[-150, -90, -20, -10]], 100), [-2, -1, 0, 0]);
});
