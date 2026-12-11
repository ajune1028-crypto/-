import test from "node:test";
import assert from "node:assert/strict";
import { StrokeModel, WINDOW_MS } from "../src/core/stroke-model.js";
import { strokePoints, brushLook } from "../src/core/brush.js";
import { thinPoints } from "../src/core/ink.js";

// Stroke units per css px (a page's unit is a hundredth of a rem of 16 px).
const U = 100 / 16;

let seed = 3;
const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32 - 0.5;

/** A gentle S over one second, in px. */
const path = (f) => [100 + 300 * f, 300 + 60 * Math.sin(f * Math.PI * 2)];

/** The S as a hand gives it: `hz` samples a second, each with digitizer shake of ±noise/2 px. */
function sampled(hz, noise) {
  const out = [];
  for (let i = 0; i <= hz; i++) {
    const [x, y] = path(i / hz);
    out.push({ x: (x + rnd() * noise) * U, y: (y + rnd() * noise) * U, p: 50, t: (i * 1000) / hz });
  }
  return out;
}

/** All inputs into a model one at a time; the finished line's flat points. */
function modelled(inputs, opts) {
  const m = new StrokeModel(opts);
  for (const input of inputs) m.add(input);
  m.finish();
  return m.points;
}

const asPoints = (flat) => {
  const out = [];
  for (let i = 0; i < flat.length; i += 3) out.push({ x: flat[i], y: flat[i + 1] });
  return out;
};

/** How much a line turns from one step to the next on average (radians), over steps of 0.5 px or more. */
function wobble(pts) {
  let sum = 0;
  let n = 0;
  let prev = null;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x;
    const dy = pts[i].y - pts[i - 1].y;
    if (Math.hypot(dx, dy) < 0.5 * U) continue;
    const a = Math.atan2(dy, dx);
    if (prev !== null) {
      let d = Math.abs(a - prev);
      if (d > Math.PI) d = 2 * Math.PI - d;
      sum += d;
      n++;
    }
    prev = a;
  }
  return sum / Math.max(1, n);
}

/** Mean and largest distance (px) from the true S. */
function deviation(pts) {
  const truth = [];
  for (let i = 0; i <= 3000; i++) truth.push(path(i / 3000));
  let sum = 0;
  let most = 0;
  for (const q of pts) {
    let best = Infinity;
    for (const [x, y] of truth) best = Math.min(best, Math.hypot(q.x / U - x, q.y / U - y));
    sum += best;
    most = Math.max(most, best);
  }
  return { mean: sum / pts.length, most };
}

test("stroke model: a shaking hand draws a calm line, the same at 120 and 240 points a second; today's smoothing let a faster pen shake more", () => {
  const before = (hz) => wobble(strokePoints(thinPoints(sampled(hz, 0.8).flatMap((q) => [Math.round(q.x), Math.round(q.y), q.p])), { streamline: brushLook("pen").streamline }));
  // As each is drawn: a line marked m: 1 is the smoothest within its whole units, on a curve through them.
  const after = (hz) => wobble(strokePoints(modelled(sampled(hz, 0.8)), { modelled: true }));
  const was240 = before(240);
  const now120 = after(120);
  const now240 = after(240);
  assert.ok(now240 <= was240 / 3, `a 240 Hz pen shakes a third or less of before: ${now240.toFixed(3)} vs ${was240.toFixed(3)}`);
  assert.ok(now240 <= now120 * 2 && now120 <= now240 * 2, `the same calm at either rate: 120 Hz ${now120.toFixed(3)}, 240 Hz ${now240.toFixed(3)}`);
  assert.ok(after(60) <= before(60), `a finger's line as calm as before at least: ${after(60).toFixed(3)} vs ${before(60).toFixed(3)}`);
  // And it stays on the hand's path.
  const d = deviation(asPoints(modelled(sampled(240, 0.8))));
  assert.ok(d.mean < 0.25 && d.most < 0.8, "on the path: " + JSON.stringify(d));
});

test("stroke model: a clean line stays where it was drawn, starts where the pen went down and ends exactly where it lifted", () => {
  const inputs = sampled(60, 0);
  const pts = modelled(inputs);
  const d = deviation(asPoints(pts));
  assert.ok(d.mean < 0.15 && d.most < 0.5, "on the path: " + JSON.stringify(d));
  assert.deepEqual(pts.slice(0, 2), [inputs[0].x, inputs[0].y].map(Math.round));
  const last = inputs[inputs.length - 1];
  assert.deepEqual(pts.slice(-3, -1), [last.x, last.y].map(Math.round));
  // Whole stroke units, as the drawing document keeps them: what is drawn is what is kept.
  assert.ok(pts.every(Number.isInteger), "whole units");
});

test("stroke model: the points that are settled never change however the line goes on (so they are painted once); the rest are worked out again", () => {
  const inputs = sampled(120, 0.8);
  const m = new StrokeModel();
  const seen = [];
  for (const input of inputs) {
    m.add(input);
    seen.push({ pts: m.points.slice(), stable: m.stable });
  }
  m.finish();
  const final = m.points;
  let settled = 0;
  for (const [k, { pts, stable }] of seen.entries()) {
    assert.ok(stable * 3 <= pts.length);
    for (const later of [seen[k + 1], seen[k + 7], { pts: final }]) {
      if (!later) continue;
      assert.deepEqual(later.pts.slice(0, stable * 3), pts.slice(0, stable * 3), `point settled at input ${k} changed`);
    }
    settled = Math.max(settled, stable);
  }
  assert.ok(settled > final.length / 3 - 6, "almost the whole line settles while it is drawn: " + settled);
  // The settled points trail the pen by half the window of time (10 ms: one or two points at 120 Hz).
  for (const { pts, stable } of seen.slice(10)) assert.ok(pts.length / 3 - stable <= 4, "only the last few points still move: " + (pts.length / 3 - stable));
});

test("stroke model: a point that came late is filled in (at least 60 a second), points closer than the step are not kept, the time can stand still", () => {
  // A finger at 30 Hz across 300 px: the gaps get points between them.
  const slow = [];
  for (let i = 0; i <= 30; i++) slow.push({ x: (100 + 10 * i) * U, y: 200 * U, p: 50, t: (i * 1000) / 30 });
  const pts = asPoints(modelled(slow));
  assert.ok(pts.length >= 60, "filled in: " + pts.length);
  // Held still: one point, not hundreds.
  const still = [];
  for (let i = 0; i <= 200; i++) still.push({ x: 100 * U + rnd() * 0.2, y: 100 * U + rnd() * 0.2, p: 50, t: i * 4 });
  assert.ok(modelled(still).length / 3 <= 3, "held still: " + modelled(still).length / 3);
  // Two inputs at the same moment (a coalesced pair) make no NaN.
  const twin = [{ x: 0, y: 0, p: 50, t: 0 }, { x: 10, y: 0, p: 50, t: 8 }, { x: 20, y: 0, p: 50, t: 8 }, { x: 30, y: 0, p: 50, t: 16 }];
  assert.ok(modelled(twin).every(Number.isFinite));
  // A single point stays a point (a dot).
  assert.deepEqual(modelled([{ x: 5, y: 6, p: 70, t: 0 }]), [5, 6, 70]);
});

test("stroke model: a quick V keeps its point (the window is short), and the pen's pressure is smoothed with the place", () => {
  // Down and up again in 300 ms, 60 Hz like a finger.
  const v = [];
  for (let i = 0; i <= 18; i++) {
    const f = i / 18;
    v.push({ x: (100 + 120 * f) * U, y: (100 + 100 * (1 - Math.abs(2 * f - 1))) * U, p: Math.round(40 + 40 * f), t: (i * 1000) / 60 });
  }
  const pts = asPoints(modelled(v));
  const lowest = Math.max(...pts.map((q) => q.y)) / U;
  assert.ok(lowest > 200 - 6, "the V's point is within 6 px of where it was drawn: " + lowest.toFixed(1));
  const flat = modelled(v);
  for (let i = 2; i < flat.length; i += 3) assert.ok(flat[i] >= 40 && flat[i] <= 80);
});

test("stroke model: points the browser predicts lengthen the line ahead of the pen until the next real one, are never settled, and are gone when the line ends", () => {
  const m = new StrokeModel();
  for (let i = 0; i <= 20; i++) m.add({ x: i * 40, y: 0, p: 50, t: i * 8 });
  const real = m.points.slice();
  const end = real[real.length - 3];
  m.predict([{ x: 21 * 40, y: 0, p: 50, t: 21 * 8 }, { x: 22 * 40, y: 0, p: 50, t: 22 * 8 }]);
  const ahead = m.points;
  assert.ok(ahead[ahead.length - 3] > end + 40, "the predicted points reach on: " + ahead[ahead.length - 3]);
  assert.ok(m.stable * 3 <= real.length, "a predicted point is never settled");
  m.add({ x: 21 * 40, y: 5, p: 50, t: 21 * 8 });
  assert.equal(m.points[m.points.length - 2], 5, "the next real input replaces the prediction");
  m.predict([{ x: 23 * 40, y: 0, p: 50, t: 23 * 8 }]);
  m.finish();
  assert.equal(m.points[m.points.length - 3], 21 * 40, "a finished line ends at the last real input");
});

test("stroke model: the window is 20 ms, as Google's Ink models a stroke", () => {
  assert.equal(WINDOW_MS, 20);
});

test("stroke model: points that came together with one time (as some browsers give a frame's points) are spread over the time since the last, by how far the pen went", () => {
  // A quick small loop at 240 a second, handed over four points to a frame, all four at the frame's time.
  const loop = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    loop.push({ x: Math.round((200 + 30 * Math.cos(a)) * U), y: Math.round((200 + 30 * Math.sin(a)) * U), p: 50, t: (i * 1000) / 240 });
  }
  const own = new StrokeModel();
  for (const q of loop) own.add(q);
  own.finish();
  const together = new StrokeModel();
  together.add(loop[0]);
  for (let i = 1; i < loop.length; i += 4) {
    const frame = loop.slice(i, i + 4);
    const t = frame[frame.length - 1].t;
    together.addAll(frame.map((q) => ({ ...q, t })));
  }
  together.finish();
  // Every point of the one lies within a px of the other line.
  const a = asPoints(own.points);
  const b = asPoints(together.points);
  let most = 0;
  for (const q of b) most = Math.max(most, Math.min(...a.map((r) => Math.hypot(q.x - r.x, q.y - r.y))));
  assert.ok(most / U < 1, "the same loop: " + (most / U).toFixed(2) + " px apart");
  // A frame whose time did not move on at all is still drawn, in order.
  const still = new StrokeModel();
  still.addAll([{ x: 0, y: 0, p: 50, t: 5 }]);
  still.addAll([{ x: 40, y: 0, p: 50, t: 5 }, { x: 80, y: 0, p: 50, t: 5 }]);
  still.finish();
  assert.deepEqual(still.points.filter((_, i) => i % 3 === 0), [0, 40, 80]);
});

test("stroke model: the settled points are one list that only grows (what a friend is sent), the start of the points; the last input begins the next part of a line", () => {
  const m = new StrokeModel();
  const list = m.settled;
  const inputs = sampled(120, 0.8);
  for (const q of inputs) {
    m.add(q);
    assert.equal(m.settled, list, "the same list");
    assert.deepEqual(list, m.points.slice(0, m.stable * 3));
  }
  const before = list.length;
  m.finish();
  assert.ok(list.length > before && list.length === m.points.length, "finished, all of it is settled");
  assert.deepEqual(m.lastInput, { x: inputs.at(-1).x, y: inputs.at(-1).y, p: 50, t: inputs.at(-1).t });
});
