import { bendOf } from "../src/ui/dip-line.js";
// The line at the top of home (ui/sky.js): it gives once like a string where it was pulled, and hangs still again.
import { test } from "node:test";
import assert from "node:assert/strict";
import { springTo, swing, stringPath, dipPath, cordStep, handWay, edgeHalves, callOrder } from "../src/ui/string-line.js";
import { FOOT, letGoAt } from "../src/ui/sky-stops.js";

test("a pulled line swings about as far as it was pulled, a little back, and is still within a second", () => {
  let most = 0;
  let least = 0;
  for (let t = 0; t <= 1.2; t += 0.004) {
    most = Math.max(most, swing(t, 12));
    least = Math.min(least, swing(t, 12));
  }
  assert.equal(swing(0, 12), 0, "it starts from where it hangs");
  assert.ok(most > 10 && most < 14, "about as far as pulled: " + most);
  assert.ok(least < -1.5 && least > -5, "a little back past it: " + least);
  assert.equal(swing(0.9, 12), 0, "then it is still");
});

test("the line runs from where it is pulled to both its ends, tied at them", () => {
  const { left, right, under } = stringPath(400, 100, 12);
  assert.match(left, /^M 100 12 .* 0 0$/);
  assert.match(right, /^M 100 12 .* 400 0$/);
  assert.match(under, /^M 0 0 .* Z$/);
  // Still, it is a straight line.
  assert.ok(!/[1-9]\d* [1-9]/.test(stringPath(400, 100, 0).right.replace(/C ([\d.]+) 0 ([\d.]+) 0 400 0/, "")), "flat at rest");
});

const points = (d) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)(?= [MQLZ]|$)/g)].map((m) => [Number(m[1]), Number(m[2])]);

test("home's line is one line that dips where it is taken hold of: flat elsewhere, smooth, running from the dip to both its ends", () => {
  const { left, right, under, y } = dipPath(360, { x: 180, deep: 15, half: 44, s: 0 });
  assert.equal(y, 15);
  assert.match(left, /^M 180 15 .* 0 0$/);
  assert.match(right, /^M 180 15 .* 360 0$/);
  assert.match(under, /^M 0 0 .* Z$/);
  const at = [...points(left).reverse(), ...points(right)];
  for (const [u, v] of at) assert.ok(Math.abs(u - 180) > 44 ? v === 0 : v >= 0 && v <= 15, `${u}: ${v}`);
  // No corner in it: from one point to the next it turns only a little.
  for (let i = 2; i < at.length; i++) {
    const a = Math.atan2(at[i - 1][1] - at[i - 2][1], at[i - 1][0] - at[i - 2][0]);
    const b = Math.atan2(at[i][1] - at[i - 1][1], at[i][0] - at[i - 1][0]);
    if (at[i - 1][0] !== at[i - 2][0] && at[i][0] !== at[i - 1][0]) assert.ok(Math.abs(a - b) < 0.16, `${at[i - 1]}: ${a} ${b}`);
  }
});

test("at rest it lies flat from end to end, whole in the middle too, and says how low it is anywhere", () => {
  const { left, right, y, low } = dipPath(360, { x: 180, deep: 0, half: 44, s: 0 });
  assert.equal(y, 0);
  assert.match(left, /^M 180 0 .* 0 0$/);
  assert.match(right, /^M 180 0 .* 360 0$/);
  assert.ok([...points(left), ...points(right)].every(([, v]) => v === 0));
  assert.equal(low(172), 0);
  const held = dipPath(360, { x: 180, deep: 7, half: 44, s: 10 });
  assert.equal(held.low(180), held.y);
  assert.ok(held.low(172) < held.y && held.low(172) > held.y - 1.2, "beside it a little higher");
});

test("under a finger the whole line gives: drawn down it is lowest at the finger, pushed up highest there; what is under it never opens a gap", () => {
  const low = dipPath(360, { x: 90, deep: 15, half: 44, s: 12 });
  assert.equal(low.y, 27);
  assert.ok(points(low.right).every(([, v]) => v >= 0 && v <= 27) && points(low.right).at(-1)[1] === 0);
  const up = dipPath(360, { x: 90, deep: 0, half: 44, s: -12 });
  assert.equal(up.y, 0);
  assert.ok(points(up.right).every(([, v]) => v >= 0 && v <= 12) && points(up.right).at(-1)[1] === 12, "its ends stay behind");
});

test("held, it goes after the finger; let go, it springs back to its place, swings out and is still within a second", () => {
  const c = { x: 180, vx: 0, s: 0, vs: 0, d: 15, vd: 0 };
  for (let t = 0; t < 0.16; t += 1 / 60) cordStep(c, { x: 60, s: 10, d: 18, held: true }, 1 / 60);
  assert.ok(Math.abs(c.x - 60) < 8 && Math.abs(c.s - 10) < 1.5, "at the finger in a sixth of a second: " + JSON.stringify(c));
  let least = 0;
  let still = false;
  let t = 0;
  for (; t < 1.4 && !still; t += 1 / 60) { still = cordStep(c, { x: 180, s: 0, d: 15, held: false }, 1 / 60); least = Math.min(least, c.s); }
  assert.ok(least < -1.5 && least > -6, "past its place once: " + least);
  assert.ok(still && t < 1.1 && Math.abs(c.x - 180) < 0.3 && Math.abs(c.s) < 0.2, "still: " + t);
  // However long a frame took, it never runs away.
  for (let i = 0; i < 20; i++) cordStep(c, { x: 20, s: 14, d: 18, held: true }, 0.4);
  assert.ok(Math.abs(c.x - 20) < 1 && Math.abs(c.s - 14) < 1);
});

test("the way a hand goes: down until it has gone a few px up, and up until it has gone a few px down again; a trembling hand turns nothing", () => {
  let was = null;
  const go = (...ys) => ys.map((y) => (was = handWay(was, y)).way);
  assert.deepEqual(go(0, 10, 60, 57, 61, 58), [1, 1, 1, 1, 1, 1], "drawn down, a little back is nothing");
  assert.deepEqual(go(50, 20, 24, 18), [-1, -1, -1, -1], "pushed up");
  assert.deepEqual(go(30, 80), [1, 1], "and down again");
  was = null;
  assert.deepEqual(go(0, -4, -9, -40), [1, 1, -1, -1], "pushed up from where it stood");
});

test("its tip turns over to the other side of the line only when it is told to, and comes back", () => {
  const c = { x: 180, vx: 0, s: 0, vs: 0, d: 0, vd: 0, t: 1, vt: 0 };
  for (let t = 0; t < 0.4; t += 1 / 60) cordStep(c, { x: 180, s: 8, d: 7, t: 1, held: true }, 1 / 60);
  assert.ok(c.t > 0.98, "drawn down it points down: " + c.t);
  for (let t = 0; t < 0.4; t += 1 / 60) cordStep(c, { x: 180, s: -8, d: 7, t: -1, held: true }, 1 / 60);
  assert.ok(c.t < -0.95, "pushed up it points up: " + c.t);
  let still = false;
  for (let t = 0; t < 1.4 && !still; t += 1 / 60) still = cordStep(c, { x: 180, s: 0, d: 0, t: 1, held: false }, 1 / 60);
  assert.ok(still && c.t === 1, "let go it points down again");
});

test("a thing's edge comes as two halves that meet across from where they began, whichever side that is", () => {
  const box = { x: 10, y: 20, w: 100, h: 40, r: 20 };
  const ends = (d) => [d.match(/^M ([-\d.]+) ([-\d.]+)/).slice(1).map(Number), d.trim().split(" ").slice(-2).map(Number)];
  for (const [top, from, to] of [[true, 20, 60], [false, 60, 20]]) {
    const { left, right } = edgeHalves(box, { top });
    assert.deepEqual(ends(left), [[60, from], [60, to]]);
    assert.deepEqual(ends(right), [[60, from], [60, to]]);
    assert.ok(left.includes("10 ") && right.includes("110 "), "one round each side");
  }
  // Pulled, its long sides stand out.
  assert.deepEqual(ends(edgeHalves(box, { b: 4 }).left)[0][1] < 20, true);
});

test("the nearest to the press is called first", () => {
  const boxes = [{ x: 0, y: 0, w: 10, h: 10 }, { x: 40, y: 0, w: 10, h: 10 }, { x: 20, y: 0, w: 10, h: 10 }];
  assert.deepEqual(callOrder(boxes, { x: 46, y: 5 }), [1, 2, 0]);
  assert.deepEqual(callOrder(boxes, null), [0, 1, 2]);
});

test("what springs out on the end of the line goes a little past its place once, and is there within a second", () => {
  assert.equal(springTo(0), 0);
  assert.equal(springTo(2), 1);
  const way = Array.from({ length: 110 }, (_, i) => springTo(i / 100));
  const most = Math.max(...way);
  assert.ok(most > 1.05 && most < 1.25, "past it by a tenth or two: " + most);
  assert.ok(way.slice(60).every((v) => Math.abs(v - 1) < 0.03), "still from six tenths of a second on");
});

test("a line with a tip: its halves begin at the tip's corners, none runs across under it; at the very end of the line one half is left", () => {
  const nums = (d) => (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  const flat = dipPath(360, { x: 180, deep: 0, half: 44, s: 0, gap: 8.6 });
  assert.deepEqual(nums(flat.left).slice(0, 2), [171.4, 0]);
  assert.deepEqual(nums(flat.right).slice(0, 2), [188.6, 0]);
  const dipped = dipPath(360, { x: 180, deep: 15, half: 44, s: 0, gap: 8.6 });
  assert.ok(Math.abs(nums(dipped.left)[1] - dipped.low(171.4)) < 0.02, "it begins on the line itself");
  assert.ok(nums(dipped.under).includes(180), "what is under it still goes down to the middle of the dip");
  const edge = dipPath(200, { x: 0, deep: 0, half: 44, s: 0, gap: 8.6 });
  assert.equal(edge.left, "");
  assert.deepEqual(nums(edge.right).slice(0, 2), [8.6, 0]);
});

test("home's line let go: thrown up it is shut from anywhere, let go slowly it stays, and its lowest is as far from the foot of every screen", () => {
  const phone = { shut: 100, first: 420, most: 700 - FOOT };
  const pad = { shut: 100, first: 420, most: 1180 - FOOT };
  for (const at of [phone, pad]) {
    const letGo = (h, v = 0, more = {}) => letGoAt({ h, v, ...at, ...more });
    for (const h of [at.most, 420, 200]) assert.deepEqual(letGo(h, -0.6), { gone: true }, "thrown up from " + h);
    assert.deepEqual(letGo(260), { to: 260 }, "slowly it stays there");
    assert.deepEqual(letGo(170), { to: 170 }, "however far up");
    assert.deepEqual(letGo(140), { gone: true }, "but close to its beginning it is shut");
    assert.deepEqual(letGo(430), { to: 420, own: true }, "near the height it opens to, there");
    assert.deepEqual(letGo(at.most - 10), { to: at.most }, "near its lowest, there");
    assert.deepEqual(letGo(300, 0.6), { to: 420, own: true });
    assert.deepEqual(letGo(430, 0.6), { to: at.most });
    assert.deepEqual(letGo(200, 0, { drawing: true }), { to: 420, own: true }, "drawn out for the first time it opens");
    assert.deepEqual(letGo(120, 0, { drawing: true }), { gone: true });
  }
  assert.ok(FOOT >= 26, "above where a phone's own gestures begin");
});

test("a line under a finger: drawn down it hangs, more and more slowly; turned back, what hangs is taken up first, and it never hangs on the way up", () => {
  assert.ok(Math.abs(bendOf(0, 55) - 14 * (1 - Math.exp(-1))) < 1e-9);
  assert.ok(Math.abs(bendOf(bendOf(0, 20), 35) - bendOf(0, 55)) < 1e-9, "in one go or in several");
  const down = bendOf(0, 400);
  assert.ok(down > 13.9 && down <= 14);
  assert.ok(Math.abs(bendOf(down, -5) - (down - 5)) < 1e-9, "as the finger goes, so it comes up");
  assert.ok(bendOf(down, -down - 20) < -3, "then it is bent upward");
  assert.ok(Math.abs(bendOf(bendOf(down, -9), -40) - bendOf(down, -49)) < 1e-9);
  assert.equal(bendOf(5, 0), 5);
});
