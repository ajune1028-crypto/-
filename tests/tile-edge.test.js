// A room's edge on home and the fuller parts of that same line (ui/tile-edge.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { comesBy, edgeLine, fuller, partOf, pointOn, shapeAt, shapeLine } from "../src/ui/tile-edge.js";

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.02, `${msg}: ${a} ≠ ${b}`);

test("the line goes once round the box; each side's and corner's middle lies where it should along it", () => {
  const e = edgeLine({ x: 0, y: 0, w: 100, h: 60, r: 10 });
  near(e.length, 2 * (80 + 40) + 2 * Math.PI * 10, "length");
  near(e.at.t, 40, "top");
  near(e.at.br - e.at.tr, 40 + e.bend, "a side and a corner between two corners");
  near(e.at.tl + e.bend / 2, e.length, "the last corner ends where the line began");
  assert.match(e.d, /^M 10 0 h 80 a 10 10 0 0 1 10 10 v 40 /);
});

test("as round as it can be, it is a circle (a marble's edge)", () => {
  const e = edgeLine({ x: 0, y: 0, w: 40, h: 40, r: 99 });
  near(e.length, Math.PI * 40, "length");
  near(e.at.br, e.length * 0.375, "its lower right, three eighths of the way from the top");
});

test("a part of it: as long as asked, round its place, the rest left out", () => {
  const p = partOf(100, 30, 20);
  assert.deepEqual(p, { dash: "20.00 80.01", offset: "-20.00" });
  assert.equal(partOf(10, 5, 50).dash, "10.00 0.01");
});

// The owner, 25 December, a ring drawn round the corner of a picture: one fine line that is fuller there, its ends melting back into it.
test("a corner's fuller part: as long on one side as on the other, and it melts away right at its two ends", () => {
  const box = { x: 0, y: 0, w: 166, h: 208, r: 18 };
  const e = edgeLine(box);
  const [mx, my] = pointOn(box, e.at.br);
  near(mx, 166 - 18 + 18 * Math.SQRT1_2, "the middle of the corner, across");
  near(my, 208 - 18 + 18 * Math.SQRT1_2, "and down");
  const p = fuller(box, "br");
  assert.ok(p.long > e.bend + 30 && p.long < e.bend + 44, "it runs on along both sides: " + p.long);
  const [ax, ay] = pointOn(box, e.at.br - p.long / 2);
  const [bx, by] = pointOn(box, e.at.br + p.long / 2);
  near(ax, 166, "it begins on the right side");
  near(by, 208, "and ends on the bottom one");
  near(208 - ay, 166 - bx, "as far from the corner on both");
  near(Math.hypot(ax - p.x, ay - p.y), p.reach, "gone exactly where it begins");
  near(Math.hypot(bx - p.x, by - p.y), p.reach, "and where it ends");
});

test("on a low room it is shorter, on a marble it is a part of the ring", () => {
  const low = { x: 0, y: 0, w: 166, h: 60, r: 18 };
  assert.ok(fuller(low, "br").long <= edgeLine(low).bend + 24, "never more than half of a short side");
  const ring = { x: 0, y: 0, w: 48, h: 48, r: 24, round: true };
  const p = fuller(ring, "br");
  near(p.long, Math.PI * 48 * 0.3, "three tenths of it");
  near(Math.hypot(p.x - 24, p.y - 24), 24, "its middle lies on the ring");
});

test("a place along the line, all the way round", () => {
  const box = { x: 10, y: 20, w: 100, h: 60, r: 10 };
  const e = edgeLine(box);
  const at = (name) => pointOn(box, e.at[name]).map((v) => Math.round(v * 100) / 100);
  assert.deepEqual([at("t"), at("r"), at("b"), at("l")], [[60, 20], [110, 50], [60, 80], [10, 50]]);
  assert.deepEqual(pointOn(box, e.length + e.at.t), pointOn(box, e.at.t), "round again it is the same place");
});

// The owner, 26 December: the handle a size is drawn by comes with the line, as one thing that swings.
test("pulled like a string its sides bow out by as much, and its places stay where they are along it", () => {
  const box = { x: 0, y: 0, w: 160, h: 100, r: 18 };
  const [flat, out] = [edgeLine(box), edgeLine(box, 6)];
  assert.match(out.d, /^M 18 0 q 62 -12 124 0 a 18 18 0 0 1 18 18 q 12 32 0 64 /, "the top bows up by 6 px, the side out by 6");
  assert.ok(out.length > flat.length && out.length < flat.length + 5, "hardly longer: " + (out.length - flat.length));
  assert.ok(out.at.br > flat.at.br && out.at.br - flat.at.br < 2.5, "the corner's place counts the bow before it");
  const ring = { x: 0, y: 0, w: 60, h: 60, r: 30 };
  near(edgeLine(ring, 6).length, edgeLine(ring).length, "a round thing has no side to pull");
});

test("its light runs quick at first; every place is passed in its turn, the far side last", () => {
  assert.equal(comesBy(0), 0);
  near(comesBy(1), 0.32, "all the way round");
  const turns = [0.1, 0.3, 0.5, 0.8, 1].map(comesBy);
  assert.ok(turns.every((t, i) => !i || t > turns[i - 1]) && turns[2] < 0.16, "half of it in less than half the time: " + turns);
});

// The owner, 26 December, of a heart with a square running round it: "이거 하트인데 이렇게 네모처럼 되는 애니메이션 개구림".
test("a room cut out in a shape: the line is that outline, its places on it, and it grows about its middle", () => {
  // An arrow head pointing down: wide at the top, with a notch, its tip at the foot.
  const points = [[0, 0], [30, 12], [60, 0], [60, 20], [30, 60], [0, 20]];
  const e = shapeLine(points);
  assert.match(e.d, /^M0\.00 0\.00L30\.00 12\.00L/);
  near(e.spot(e.at.b)[0], 30, "its foot is its tip");
  near(e.spot(e.at.br)[1], 60, "its lower right: the furthest that way");
  near(e.spot(e.at.tr)[0], 60, "its upper right");
  const beat = shapeLine(points, 6);
  near(beat.length / e.length, 1.2, "grown by 6 px of its 30");
  near(beat.spot(beat.at.b)[1], 66, "all round");
  assert.equal(shapeAt(points, 30), 12, "a string from above is tied in the notch");
  assert.equal(shapeAt(points, 30, true), 60, "one from below at the tip");
  assert.equal(shapeAt(points, 90), null);
});
