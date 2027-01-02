import test from "node:test";
import assert from "node:assert/strict";
import { strokePoints, outline, dabs, quickShape, adjustShape, hasPressure, brushLook } from "../src/core/brush.js";

const flat = (list) => list.flatMap(([x, y, p = 50]) => [Math.round(x), Math.round(y), p]);
const line = (from, to, n, p = () => 50) => Array.from({ length: n }, (_, i) => [from[0] + ((to[0] - from[0]) * i) / (n - 1), from[1] + ((to[1] - from[1]) * i) / (n - 1), p(i / (n - 1))]);
const ys = (poly) => poly.filter((_, i) => i % 2 === 1);
const xs = (poly) => poly.filter((_, i) => i % 2 === 0);
/** The outline's height across the line at x (for a line along x). */
function widthAt(poly, x) {
  const near = [];
  for (let i = 0; i < poly.length; i += 2) if (Math.abs(poly[i] - x) < 12) near.push(poly[i + 1]);
  return near.length ? Math.max(...near) - Math.min(...near) : 0;
}

test("strokePoints: streamline 0 follows the hand exactly (through every point it gave, on a curve between them); the last point is always where the hand is", () => {
  const pts = flat([[0, 0], [30, 10], [60, 0], [90, 15]]);
  const exact = strokePoints(pts, { streamline: 0 });
  const at = [[0, 0], [30, 10], [60, 0], [90, 15]].map(([x, y]) => exact.findIndex((p) => Math.abs(p.x - x) < 1e-9 && Math.abs(p.y - y) < 1e-9));
  assert.ok(at.every((i, k) => i >= 0 && (k === 0 || i > at[k - 1])), "every point of the hand, in order: " + at);
  assert.deepEqual(strokePoints(pts, { streamline: 0, exact: true }).map((p) => [p.x, p.y]), [[0, 0], [30, 10], [60, 0], [90, 15]], "exact: only them");
  const smooth = strokePoints(pts, { streamline: 0.8 });
  assert.deepEqual([smooth.at(-1).x, smooth.at(-1).y], [90, 15]);
  assert.ok(Math.abs(smooth[1].y) < 10, "a middle point is eased toward the line");
});

test("outline: a straight line at middle pressure is as wide as its size; a dot is round", () => {
  const poly = outline(strokePoints(flat(line([0, 100], [600, 100], 25)), { streamline: 0 }), { size: 40, thinning: 0.5 });
  const h = widthAt(poly, 300);
  assert.ok(Math.abs(h - 40) < 3, "width " + h);
  assert.ok(Math.min(...xs(poly)) < 0 && Math.max(...xs(poly)) > 600, "round ends past the ends");
  const dot = outline(strokePoints(flat([[50, 50]])), { size: 20, thinning: 0 });
  assert.ok(Math.abs(Math.max(...ys(dot)) - Math.min(...ys(dot)) - 20) < 1);
});

test("outline: harder pressure, a wider line; thinning 0 ignores pressure", () => {
  const press = (p) => outline(strokePoints(flat(line([0, 0], [600, 0], 25, () => p)), { streamline: 0 }), { size: 40, thinning: 0.6 });
  assert.ok(widthAt(press(95), 300) > widthAt(press(20), 300) * 1.8);
  const even = (p) => outline(strokePoints(flat(line([0, 0], [600, 0], 25, () => p)), { streamline: 0 }), { size: 40, thinning: 0 });
  assert.ok(Math.abs(widthAt(even(95), 300) - widthAt(even(20), 300)) < 1);
});

test("outline: a tapered line comes to a point at both ends", () => {
  const poly = outline(strokePoints(flat(line([0, 0], [800, 0], 33)), { streamline: 0 }), { size: 40, thinning: 0.5, taperStart: 120, taperEnd: 160 });
  assert.ok(widthAt(poly, 400) > 30);
  assert.ok(widthAt(poly, 30) < widthAt(poly, 400) * 0.6, "thin at the start");
  assert.ok(widthAt(poly, 780) < widthAt(poly, 400) * 0.5, "thin at the end");
});

test("outline: a fountain nib is wide across it and thin along it", () => {
  const across = outline(strokePoints(flat(line([0, 0], [500, 500], 30)), { streamline: 0 }), { size: 40, thinning: 0, nib: true });
  const alongNib = outline(strokePoints(flat(line([0, 500], [500, 0], 30)), { streamline: 0 }), { size: 40, thinning: 0, nib: true });
  const span = (poly) => {
    // Distance of the outline from the line's middle, sideways.
    let worst = 0;
    for (let i = 0; i < poly.length; i += 2) {
      const [x, y] = [poly[i], poly[i + 1]];
      if (Math.abs(x - 250) > 60) continue;
      worst = Math.max(worst, Math.abs(x - y) / Math.SQRT2, Math.abs(x + y - 500) / Math.SQRT2);
    }
    return worst;
  };
  // across: line y = x (down-right); sideways is |x - y|. along: y = 500 - x; sideways |x + y - 500|.
  const wide = (() => { let w = 0; for (let i = 0; i < across.length; i += 2) if (Math.abs(across[i] - 250) < 60) w = Math.max(w, Math.abs(across[i] - across[i + 1]) / Math.SQRT2); return w; })();
  const thin = (() => { let w = 0; for (let i = 0; i < alongNib.length; i += 2) if (Math.abs(alongNib[i] - 250) < 60) w = Math.max(w, Math.abs(alongNib[i] + alongNib[i + 1] - 500) / Math.SQRT2); return w; })();
  assert.ok(span(across) > 0 && wide > thin * 2.5, `across ${wide}, along ${thin}`);
});

test("outline: without pressure, a quick hand draws thinner than a slow one", () => {
  // The same long line: a slow hand leaves points close together, a quick one far apart.
  const slow = outline(strokePoints(flat(line([0, 0], [1800, 0], 61)), { streamline: 0 }), { size: 40, thinning: 0.7, simulate: true });
  const quick = outline(strokePoints(flat(line([0, 0], [1800, 0], 13)), { streamline: 0 }), { size: 40, thinning: 0.7, simulate: true });
  assert.ok(widthAt(slow, 900) > widthAt(quick, 900) * 1.4, `slow ${widthAt(slow, 900)}, quick ${widthAt(quick, 900)}`);
});

test("the same points draw the same shape every time (a friend sees exactly the same line)", () => {
  const pts = flat(line([0, 0], [700, 230], 40, (t) => 30 + 60 * Math.sin(t * 3)));
  const a = outline(strokePoints(pts, { streamline: 0.5 }), { size: 33, thinning: 0.7, taperEnd: 90 });
  const b = outline(strokePoints(pts.slice(), { streamline: 0.5 }), { size: 33, thinning: 0.7, taperEnd: 90 });
  assert.deepEqual(a, b);
});

test("dabs: one mark every step along the line", () => {
  const marks = dabs(strokePoints(flat(line([0, 0], [1000, 0], 11)), { streamline: 0 }), { step: 10 });
  assert.equal(marks.length, 101);
  assert.ok(marks.every((m, i) => Math.abs(m.x - i * 10) < 1e-6));
});

test("hasPressure: a pen's varying pressure, not a finger's steady 50", () => {
  assert.equal(hasPressure(flat(line([0, 0], [100, 0], 5))), false);
  assert.equal(hasPressure(flat(line([0, 0], [100, 0], 5, (t) => 30 + t * 40))), true);
  assert.equal(brushLook("nonsense"), brushLook("pen"));
});

// Hand-drawn shapes: a little shake on every point.
const shake = (list, amount = 6) => list.map(([x, y], i) => [x + Math.sin(i * 1.7) * amount, y + Math.cos(i * 2.3) * amount]);
const circle = (cx, cy, r, n = 40, from = 0, to = Math.PI * 2) => Array.from({ length: n }, (_, i) => [cx + Math.cos(from + ((to - from) * i) / (n - 1)) * r, cy + Math.sin(from + ((to - from) * i) / (n - 1)) * r]);
const poly = (corners, per = 10) => {
  const out = [];
  for (let i = 0; i < corners.length; i++) out.push(...line(corners[i], corners[(i + 1) % corners.length], per).slice(0, -1).map(([x, y]) => [x, y]));
  out.push(corners[0]);
  return out;
};

test("quickShape: a shaky straight line becomes a straight line from its start to its end", () => {
  const s = quickShape(flat(shake(line([100, 100], [700, 300], 30).map(([x, y]) => [x, y]), 5)));
  assert.equal(s?.kind, "line");
  assert.ok(Math.abs(s.pts[0] - 100) < 8 && Math.abs(s.pts.at(-3) - 700) < 8);
  // Every point lies on the straight line.
  for (let i = 0; i < s.pts.length; i += 3) assert.ok(Math.abs((s.pts[i + 1] - 100) - (s.pts[i] - 100) / 3) < 3);
});

test("quickShape: a shaky circle becomes a circle; a wide one an ellipse", () => {
  const c = quickShape(flat(shake(circle(400, 400, 200, 48), 7)));
  assert.equal(c?.kind, "circle");
  for (let i = 0; i < c.pts.length; i += 3) assert.ok(Math.abs(Math.hypot(c.pts[i] - 400, c.pts[i + 1] - 400) - 200) < 14);
  const e = quickShape(flat(shake(circle(400, 400, 1, 48).map(([x, y]) => [400 + (x - 400) * 300, 400 + (y - 400) * 140]), 5)));
  assert.equal(e?.kind, "ellipse");
});

test("quickShape: a shaky rectangle becomes an upright rectangle; three corners a triangle", () => {
  const r = quickShape(flat(shake(poly([[100, 100], [600, 100], [600, 400], [100, 400]], 12), 6)));
  assert.equal(r?.kind, "rect");
  const xsOf = new Set();
  for (let i = 0; i < r.pts.length; i += 3) xsOf.add(Math.round(r.pts[i] / 20));
  assert.ok(r.pts.every((v, i) => i % 3 !== 0 || Math.abs(v - 100) < 12 || Math.abs(v - 600) < 12 || (v > 100 && v < 600)));
  const t = quickShape(flat(shake(poly([[300, 100], [600, 500], [100, 500]], 14), 5)));
  assert.equal(t?.kind, "triangle");
});

test("quickShape: a wave, a scribble, an open curve and a tiny line stay as drawn", () => {
  const wave = Array.from({ length: 40 }, (_, i) => [i * 20, 300 + Math.sin(i / 3) * 80]);
  assert.equal(quickShape(flat(wave)), null);
  const scribble = Array.from({ length: 50 }, (_, i) => [300 + Math.sin(i * 1.3) * 150, 300 + Math.cos(i * 0.7) * 150 + i * 3]);
  assert.equal(quickShape(flat(scribble)), null);
  assert.equal(quickShape(flat(circle(400, 400, 200, 30, 0, Math.PI))), null, "half a circle is open");
  assert.equal(quickShape(flat(circle(400, 400, 200, 40, 0, Math.PI * 1.55))), null, "a C is open too");
  assert.equal(quickShape(flat(line([0, 0], [80, 10], 6))), null, "too short to mean a shape");
});

test("adjustShape: a line's end follows the hand; a circle grows as the hand moves out", () => {
  const l = quickShape(flat(line([100, 100], [500, 100], 20)));
  const moved = adjustShape(l, [500, 100], [500, 400]);
  assert.deepEqual(moved.pts.slice(-3, -1), [500, 400]);
  assert.deepEqual(moved.pts.slice(0, 2), [100, 100]);
  const c = quickShape(flat(shake(circle(400, 400, 200, 48), 4)));
  const big = adjustShape(c, [600, 400], [800, 400]);
  assert.ok(Math.abs(Math.hypot(big.pts[0] - 400, big.pts[1] - 400) - 400) < 30);
});

// ---- ported from open code: lazy-brush (MIT), Klecks' sketchy brush (MIT), Easy-Brush dynamics (MIT)

test("손떨림 보정 (lazy-brush): the brush waits while the hand moves within the string, then is pulled along it", async () => {
  const { LazyBrush } = await import("../src/core/brush.js");
  const lazy = new LazyBrush(30, 100, 100);
  assert.equal(lazy.update(120, 100), false, "within the string: it stays");
  assert.deepEqual([lazy.x, lazy.y], [100, 100]);
  assert.equal(lazy.update(150, 100), true, "past it: pulled");
  assert.deepEqual([lazy.x, lazy.y], [120, 100], "to the string's length behind the hand");
  lazy.update(150, 160);
  assert.ok(Math.abs(Math.hypot(150 - lazy.x, 160 - lazy.y) - 30) < 1e-9, "always the string's length behind once pulled");
  const off = new LazyBrush(0, 0, 0);
  off.update(7, 9);
  assert.deepEqual([off.x, off.y], [7, 9], "no string: it follows the hand exactly");
  const sticky = new LazyBrush(10, 0, 0);
  sticky.update(50, 0, 0.5);
  assert.ok(sticky.x > 0 && sticky.x < 40, "friction pulls it less than the whole way: " + sticky.x);
});

test("스케치 (Klecks' sketchy brush): near points of the line are joined by faint strokes, the same on every device, growing as the line grows", async () => {
  const { strokePoints, sketchLines } = await import("../src/core/brush.js");
  const pts = [];
  for (let i = 0; i < 80; i++) pts.push(Math.round(i * 12), Math.round(Math.sin(i / 6) * 90), 50);
  const points = strokePoints(pts, { streamline: 0 });
  const a = sketchLines(points, { reach: 280, seed: 4242 });
  const b = sketchLines(points, { reach: 280, seed: 4242 });
  assert.deepEqual(a, b, "the same line draws the same strokes");
  assert.ok(a.length > 40, "there are strokes: " + a.length / 4);
  for (let i = 0; i < a.length; i += 4) assert.ok(Math.hypot(a[i + 2] - a[i], a[i + 3] - a[i + 1]) <= 0.4 * 280 * Math.SQRT2 + 1e-6, "each stroke is short");
  // While drawing, what is drawn stays as the line grows (all but the newest stretch, whose curve
  // waits for the next point of the hand).
  const part = strokePoints(pts.slice(0, 120), { streamline: 0 });
  const settled = part.slice(0, part.findIndex((p) => Math.abs(p.x - pts[114]) < 1e-9 && Math.abs(p.y - pts[115]) < 1e-9) + 1);
  const fewer = sketchLines(settled, { reach: 280, seed: 4242 });
  assert.ok(fewer.length > 0);
  assert.deepEqual(a.slice(0, fewer.length), fewer, "while drawing, what is drawn stays as the line grows");
  assert.notDeepEqual(sketchLines(points, { reach: 280, seed: 7 }), a, "another line, other strokes");
  assert.deepEqual(sketchLines(points.slice(0, 1), { reach: 280, seed: 1 }), [], "one point: nothing to join");
});

// The owner (3 December): "무슨 브러쉬로 크기 줄였다가 키웠다가 하더니만 그 방은 망했어… 안 움직이고". 스케치 at the
// biggest size joined every point of a line to every other (its reach grew with the size): 86,000 thick
// strokes for one line, 45 seconds to draw it and seconds for each zoom of the board after.
test("스케치 at any size joins a bounded number of near points: at most a few for each point of the line, none hidden inside the line itself, within a reach that stops growing", async () => {
  const { strokePoints, sketchLines, SKETCH_REACH_MAX, SKETCH_PER_POINT } = await import("../src/core/brush.js");
  const pts = [];
  for (let i = 0; i <= 200; i++) pts.push(Math.round(500 + i * 37), Math.round(1250 + Math.sin(i / 3) * 190), 50);
  const points = strokePoints(pts, { streamline: 0.35 });
  for (const px of [4, 12, 40]) {
    const size = px * 6.25;
    const seg = sketchLines(points, { reach: size * 9, seed: 7, inner: size * 0.55 });
    assert.ok(seg.length / 4 <= points.length * SKETCH_PER_POINT, `px ${px}: ${seg.length / 4} strokes for ${points.length} points`);
    for (let i = 0; i < seg.length; i += 4) {
      const d = Math.hypot(seg[i + 2] - seg[i], seg[i + 3] - seg[i + 1]) / 0.4;
      assert.ok(d <= SKETCH_REACH_MAX + 1e-6, "joins only points within the reach: " + d);
      assert.ok(d >= size * 0.55 - 1e-6, "none inside the line itself: " + d);
    }
    assert.ok(seg.length > 0, "the web is there at px " + px);
  }
  // It takes little time, even for the biggest.
  const t0 = performance.now();
  sketchLines(points, { reach: 40 * 6.25 * 9, seed: 7, inner: 40 * 6.25 * 0.55 });
  assert.ok(performance.now() - t0 < 60, "quick: " + (performance.now() - t0));
});

test("크레용 (Easy-Brush's dynamics): each mark's size, slant, roundness, place and strength vary within bounds, the same every time", async () => {
  const { strokePoints, dabs, crayonMarks } = await import("../src/core/brush.js");
  const pts = [];
  for (let i = 0; i < 40; i++) pts.push(i * 30, 200, 50);
  const marks = dabs(strokePoints(pts, { streamline: 0 }), { step: 20 });
  const one = crayonMarks(marks, { size: 60, seed: 11, pressure: false });
  assert.deepEqual(one, crayonMarks(marks, { size: 60, seed: 11, pressure: false }), "the same marks every time");
  const sizes = one.map((m) => m.rx);
  assert.ok(Math.min(...sizes) >= 30 * 0.6 - 1e-9 && Math.max(...sizes) <= 30 + 1e-9, "sizes between 60% and full: " + [Math.min(...sizes), Math.max(...sizes)]);
  assert.ok(new Set(sizes.map((s) => Math.round(s))).size > 4, "and they vary");
  for (const m of one) {
    assert.ok(m.ry <= m.rx && m.ry >= m.rx * 0.45, "flattened, not too thin");
    assert.ok(Math.abs(m.y - 200) <= 30 * 0.6 + 1e-9, "scattered a little around the line: " + m.y);
    assert.ok(m.alpha > 0 && m.alpha <= 1);
  }
  const angles = one.map((m) => m.angle);
  assert.ok(Math.max(...angles) - Math.min(...angles) > 0.2, "slants vary");
});

test("연필's tip (Klecks' chalk): ragged, darker in the middle, clear at the corners, the same every time", async () => {
  const { chalkAlpha, chalkTurn } = await import("../src/core/brush.js");
  const { simplex2 } = await import("../src/core/noise.js");
  const w = 64;
  const a = chalkAlpha(w);
  assert.deepEqual(a, chalkAlpha(w), "the same tip every time");
  assert.equal(a[0] + a[w - 1] + a[(w - 1) * w] + a[w * w - 1], 0, "clear at the corners");
  let middle = 0;
  let edge = 0;
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot(x - w / 2, y - w / 2);
    if (d < w / 6) middle += a[y * w + x] / 1;
    else if (d > w / 2.6 && d < w / 2.2) edge += a[y * w + x] / 1;
  }
  assert.ok(middle / (Math.PI * (w / 6) ** 2) > edge / (Math.PI * ((w / 2.2) ** 2 - (w / 2.6) ** 2)), "darker in the middle than at the edge");
  // Darker in the very middle than in a ring well inside the edge (a factor of the distance).
  let c = 0, cn = 0, r = 0, rn = 0, diff = 0, dn = 0;
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot(x - w / 2, y - w / 2);
    if (d < w / 8) { c += a[y * w + x]; cn++; }
    if (d > w / 4 && d < w / 3) { r += a[y * w + x]; rn++; }
    if (d < w / 4 && x + 1 < w) { diff += Math.abs(a[y * w + x] - a[y * w + x + 1]); dn++; }
  }
  assert.ok(c / cn / (r / rn) > 1.15, "the middle is darker than the ring: " + c / cn / (r / rn));
  assert.ok(diff / dn > 45, "grainy from pixel to pixel (the fine noise): " + diff / dn);
  assert.ok(Math.abs(simplex2(0.5, 0.25)) <= 1 && simplex2(1, 2) === simplex2(1, 2));
  assert.notEqual(chalkTurn(10, 20), chalkTurn(11, 20));
  assert.ok(chalkTurn(1234, 567) >= 0 && chalkTurn(1234, 567) < Math.PI * 2);
});

// A finger has no pressure; it is read from the hand's real speed on the glass (CSS px per ms), so a
// line feels the same on a 60 Hz phone and a 240 Hz iPad, and is kept in the stroke (a friend's
// screen and every brush draw it alike).
test("fingerFeel: a slow finger presses, a quick one skims; it touches down light; the same at any event rate", async () => {
  const { fingerFeel, fingerStep, FINGER_START } = await import("../src/core/brush.js");
  /** A finger moving at `speed` px/ms for `ms`, sampled every `every` ms: the pressures it gives. */
  const run = (speed, ms, every) => {
    const s = fingerFeel(0, 0, 0);
    const out = [];
    for (let t = every; t <= ms; t += every) out.push(fingerStep(s, speed * t, 0, t));
    return out;
  };
  assert.ok(FINGER_START < 0.5, "it starts light, as a pen touching down");
  const slow = run(0.08, 400, 8);
  const quick = run(2.5, 400, 8);
  assert.ok(slow[0] < 0.55, "light at first: " + slow[0]);
  assert.ok(slow.at(-1) > 0.78, "a slow hand presses: " + slow.at(-1));
  assert.ok(quick.at(-1) < 0.42, "a quick hand skims: " + quick.at(-1));
  for (const speed of [0.1, 0.6, 1.5]) {
    const at60 = run(speed, 300, 16).at(-1);
    const at240 = run(speed, 300, 4).at(-1);
    assert.ok(Math.abs(at60 - at240) < 0.03, `speed ${speed}: 60 Hz ${at60.toFixed(3)} vs 240 Hz ${at240.toFixed(3)}`);
  }
  // Events at the same moment (a busy page) do not read as a leap.
  const s = fingerFeel(0, 0, 0);
  fingerStep(s, 2, 0, 16);
  const before = s.p;
  assert.equal(fingerStep(s, 40, 0, 16), before, "no time passed: no new speed");
  assert.ok(Math.abs(fingerStep(s, 42, 0, 48) - before) < 0.2, "measured from the last point that had time between");
});

// The owner (21 November): "브러쉬가 너무 안 매끄러워 손이나 펜으로". A finger at 60-120 Hz gives a point every
// few pixels; a small fast letter came out a polygon (each corner up to 76°) and up to 6 px off the hand.
test("a fast small curve drawn from few points comes out round: the line follows a curve through the hand's points, not straight lines between them", () => {
  const U = 100 / 16;
  const R = 12; // a 24 px circle, drawn at 1.2 px per ms by a finger at 120 Hz: a point every 10 px
  const pts = [];
  for (let s = 0; s <= 2 * Math.PI * R * 1.05; s += 10) pts.push(Math.round(R * Math.cos(s / R) * U), Math.round(R * Math.sin(s / R) * U), 50);
  const line = strokePoints(pts, { streamline: 0.45 });
  let worst = 0;
  let turn = 0;
  for (let i = 0; i < line.length; i++) {
    worst = Math.max(worst, Math.abs(Math.hypot(line[i].x, line[i].y) / U - R));
    if (i >= 2) {
      const a = Math.atan2(line[i - 1].y - line[i - 2].y, line[i - 1].x - line[i - 2].x);
      const b = Math.atan2(line[i].y - line[i - 1].y, line[i].x - line[i - 1].x);
      let d = (Math.abs(b - a) * 180) / Math.PI;
      if (d > 180) d = 360 - d;
      turn = Math.max(turn, d);
    }
  }
  assert.ok(worst < 1.2, "stays near the hand's circle: " + worst.toFixed(2) + " px");
  assert.ok(turn < 20, "no corners: " + turn.toFixed(0) + "°");
  // A shape made exact (a triangle) keeps its corners.
  const tri = strokePoints([0, 0, 50, 600, 0, 50, 300, 500, 50, 0, 0, 50], { streamline: 0, exact: true });
  assert.equal(tri.length, 4);
});

test("dabs: the marks of a line being drawn that are settled stay exactly as they are however the line goes on (so only what is new is painted each frame); a crayon's one fewer, each mark turning to the next", async () => {
  const { settledMarks, crayonMarks } = await import("../src/core/brush.js");
  const { thinPoints } = await import("../src/core/ink.js");
  // A hand's wandering path with pressure (the same every run).
  let seed = 7;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const raw = [];
  let x = 100, y = 300, a = 0;
  for (let i = 0; i < 240; i++) {
    a += (rnd() - 0.5) * 0.6;
    const go = 1 + rnd() * 10;
    x += Math.cos(a) * go * 6;
    y += Math.sin(a) * go * 6;
    raw.push(Math.round(x), Math.round(y), Math.round(25 + rnd() * 70));
  }
  for (const brush of ["pencil", "airbrush", "crayon"]) {
    const look = brushLook(brush);
    const size = 4 * (100 / 16) * look.scale;
    const marksOf = (k) => {
      const t = thinPoints(raw.slice(0, k * 3));
      const marks = dabs(strokePoints(t, { streamline: look.streamline }), { step: size * look.spacing });
      return { marks, n: t.length / 3 };
    };
    let settledSeen = 0;
    for (let k = 2; k <= 240; k++) {
      const now = marksOf(k);
      let settled = settledMarks(now.marks, now.n);
      const shown = brush === "crayon" ? crayonMarks(now.marks, { size, seed: 3, pressure: true }) : now.marks;
      if (brush === "crayon") settled = Math.max(0, settled - 1);
      assert.ok(settled <= now.marks.length);
      for (const later of [k + 1, k + 2, k + 9, 240]) {
        if (later > 240 || later <= k) continue;
        const next = marksOf(later).marks;
        const nextShown = brush === "crayon" ? crayonMarks(next, { size, seed: 3, pressure: true }) : next;
        for (let i = 0; i < settled; i++) {
          assert.deepEqual(nextShown[i], shown[i], `${brush}: mark ${i} of the ${settled} settled at ${k} points changed at ${later}`);
        }
      }
      settledSeen += settled;
    }
    assert.ok(settledSeen > 2000, brush + ": most of the line settles as it goes on: " + settledSeen);
  }
});

// A line smoothed as it was drawn (core/stroke-model.js, a stroke marked m: 1) is kept in whole units.
// A whole unit stands for anywhere within half a unit of it, so the line is drawn as the smoothest that
// stays within those: the rounding's roughness goes, and no point moves further than it was rounded.
test("a smoothed line (m: 1) is drawn the smoothest within its points' rounding: no point moves more than half a unit, the ends stay, the rounding's roughness goes", async () => {
  const { withinRounding } = await import("../src/core/brush.js");
  // A gentle arc, rounded to whole units, points about a px apart (a pen at 240 a second).
  const exact = [];
  for (let i = 0; i <= 120; i++) {
    const a = (i / 120) * Math.PI * 0.8;
    exact.push(600 + 500 * Math.cos(a), 600 - 500 * Math.sin(a));
  }
  const pts = [];
  for (let i = 0; i < exact.length; i += 2) pts.push(Math.round(exact[i]), Math.round(exact[i + 1]), 50);
  const smooth = withinRounding(pts);
  assert.equal(smooth.length, pts.length);
  for (let i = 0; i < pts.length; i += 3) {
    assert.ok(Math.abs(smooth[i] - pts[i]) <= 0.5 + 1e-9 && Math.abs(smooth[i + 1] - pts[i + 1]) <= 0.5 + 1e-9, "within its rounding at " + i / 3);
    assert.equal(smooth[i + 2], pts[i + 2], "the pressure as it was");
  }
  assert.deepEqual(smooth.slice(0, 3), pts.slice(0, 3));
  assert.deepEqual(smooth.slice(-3), pts.slice(-3));
  // Closer to the true arc than the rounded points were.
  const off = (list) => {
    let sum = 0;
    for (let i = 0; i < list.length; i += 3) sum += Math.abs(Math.hypot(list[i] - 600, list[i + 1] - 600) - 500);
    return sum / (list.length / 3);
  };
  assert.ok(off(smooth) < off(pts) * 0.8, `nearer the arc: ${off(smooth).toFixed(3)} vs ${off(pts).toFixed(3)}`);
  // Drawn so (strokePoints with modelled), nothing eases behind the hand: the curve goes through
  // every point's rounding, the last at the pen.
  const drawn = strokePoints(pts, { modelled: true, streamline: 0.9 });
  const last = drawn[drawn.length - 1];
  assert.deepEqual([last.x, last.y], pts.slice(-3, -1));
  for (let i = 3; i < pts.length - 3; i += 3) {
    const near = Math.min(...drawn.map((q) => Math.hypot(q.x - pts[i], q.y - pts[i + 1])));
    assert.ok(near <= 0.75, "the line passes by point " + i / 3 + ": " + near.toFixed(2));
  }
});

test("a smoothed line being drawn: the marks settled from its settled points stay exactly as they are while its moving end is worked out again and again", async () => {
  const { settledModelMarks, crayonMarks } = await import("../src/core/brush.js");
  const { StrokeModel } = await import("../src/core/stroke-model.js");
  let seed = 11;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  // A wandering hand at 240 a second with a little shake and changing pressure.
  const inputs = [];
  let x = 600, y = 1800, a = 0;
  for (let i = 0; i < 400; i++) {
    a += (rnd() - 0.5) * 0.5;
    const go = 2 + rnd() * 14;
    x += Math.cos(a) * go + (rnd() - 0.5) * 3;
    y += Math.sin(a) * go + (rnd() - 0.5) * 3;
    inputs.push({ x: Math.round(x), y: Math.round(y), p: Math.round(30 + 60 * rnd()), t: i * (1000 / 240) });
  }
  for (const brush of ["pencil", "airbrush", "crayon"]) {
    const look = brushLook(brush);
    const size = 4 * (100 / 16) * look.scale;
    const m = new StrokeModel();
    const frames = [];
    for (const q of inputs) {
      m.add(q);
      const pts = m.points.slice();
      const marks = dabs(strokePoints(pts, { modelled: true }), { step: size * look.spacing });
      const shown = brush === "crayon" ? crayonMarks(marks, { size, seed: 3, pressure: true }) : marks;
      let settled = settledModelMarks(marks, m.stable);
      if (brush === "crayon") settled = Math.max(0, settled - 1);
      frames.push({ shown, settled });
    }
    m.finish();
    const finalMarks = dabs(strokePoints(m.points, { modelled: true }), { step: size * look.spacing });
    const finalShown = brush === "crayon" ? crayonMarks(finalMarks, { size, seed: 3, pressure: true }) : finalMarks;
    let seen = 0;
    for (const [k, { shown, settled }] of frames.entries()) {
      for (const later of [frames[k + 1]?.shown, frames[k + 5]?.shown, finalShown]) {
        if (!later) continue;
        for (let i = 0; i < settled; i++) assert.deepEqual(later[i], shown[i], `${brush}: mark ${i} of ${settled} settled at input ${k} changed`);
      }
      seen += settled;
    }
    assert.ok(seen > frames.length * frames.at(-1).shown.length * 0.3, brush + ": most of the line settles as it goes on: " + seen);
  }
});

// The owner, 12 December: "브러쉬를 줄이면 크기가 엄청 끊기게 돼, 부드럽지가 않아… 이유를 좀 찾아봐".
// A size changed while a line is drawn was a new stroke from that point (round end, a start of its
// own): steps and bulges. Now one line holds where its size changed, and its width eases there.
test("a size changed along a line eases the width from the old to the new over a short way", () => {
  const pts = [];
  for (let i = 0; i <= 40; i++) pts.push(i * 10, 0, 50);
  const plain = strokePoints(pts, { streamline: 0 });
  assert.ok(plain.every((p) => (p.k ?? 1) === 1), "no stops: every point keeps the line's size");
  const eased = strokePoints(pts, { streamline: 0, stops: [[20, 2]], ramp: 60 });
  const ks = eased.map((p) => p.k ?? 1);
  const before = eased.filter((p) => p.run < 185).map((p) => p.k ?? 1);
  const after = eased.filter((p) => p.run > 270).map((p) => p.k ?? 1);
  assert.ok(before.every((k) => k === 1), "before the change: the size it began with " + JSON.stringify(before));
  assert.ok(after.every((k) => Math.abs(k - 2) < 1e-9), "after the way: the new size " + JSON.stringify(after));
  for (let i = 1; i < ks.length; i++) assert.ok(ks[i] >= ks[i - 1] - 1e-9 && ks[i] - ks[i - 1] <= 0.4, "it grows step by step, never jumps: " + JSON.stringify(ks));
});

test("the outline of a line made smaller along the way narrows smoothly: no bulge where it changed", () => {
  const pts = [];
  for (let i = 0; i <= 60; i++) pts.push(i * 8, 0, 50);
  const points = strokePoints(pts, { streamline: 0, stops: [[30, 0.4]], ramp: 80 });
  const ring = outline(points, { size: 40, thinning: 0 });
  // Half the width at each x along the top edge of the ring.
  const half = new Map();
  for (let i = 0; i < ring.length; i += 2) {
    const x = Math.round(ring[i] / 8) * 8;
    if (x <= 8 || x >= 472) continue;
    half.set(x, Math.max(half.get(x) || 0, Math.abs(ring[i + 1])));
  }
  const xs = [...half.keys()].sort((a, b) => a - b);
  const w = xs.map((x) => half.get(x));
  assert.ok(Math.abs(w[0] - 20) < 1.5, "it begins at its size: " + w[0]);
  assert.ok(Math.abs(w.at(-1) - 8) < 1.5, "it ends at the smaller size: " + w.at(-1));
  for (let i = 1; i < w.length; i++) assert.ok(w[i] <= w[i - 1] + 0.5, "never wider again on the way down (no bulge): " + JSON.stringify(xs.map((x, j) => [x, +w[j].toFixed(1)])));
});

test("marks along a line whose size changed take that size, and their spacing with it", () => {
  const pts = [];
  for (let i = 0; i <= 60; i++) pts.push(i * 10, 0, 50);
  const points = strokePoints(pts, { streamline: 0, stops: [[30, 2]], ramp: 40 });
  const marks = dabs(points, { step: 10 });
  const early = marks.filter((m) => m.x < 280);
  const late = marks.filter((m) => m.x > 360);
  assert.ok(early.every((m) => (m.k ?? 1) === 1) && late.every((m) => Math.abs(m.k - 2) < 1e-9), "each mark knows its size");
  const gap = (list) => (list.at(-1).x - list[0].x) / (list.length - 1);
  assert.ok(Math.abs(gap(early) - 10) < 0.5 && Math.abs(gap(late) - 20) < 1, "twice the size, twice the spacing: " + [gap(early), gap(late)]);
});

test("촉 각도: a flat tip is wide across its angle and thin along it, and the stroke keeps its angle", async () => {
  const { brushLook, outline, strokePoints, withTip, tipOf } = await import("../src/core/brush.js");
  const { InkDoc, strokeOps, brushOf, drawnAs } = await import("../src/core/ink.js");
  const { Clock } = await import("../src/core/crdt.js");
  const tall = (brush) => {
    const look = brushLook(brush);
    const pts = []; for (let i = 0; i <= 20; i++) pts.push(i * 50, 0, 50);
    const o = outline(strokePoints(pts, {}), { size: 100, thinning: 0, nib: !!look.nib, nibAt: look.nibAt ?? 45 });
    const ys = o.filter((_, i) => i % 2 === 1);
    return Math.max(...ys) - Math.min(...ys);
  };
  assert.ok(tall(withTip("marker", 90)) > 3 * tall(withTip("marker", 0)));
  assert.equal(withTip("fountain", 45), "fountain");
  assert.equal(withTip("pencil", 30), "pencil");
  assert.deepEqual(tipOf("fountain@30"), { base: "fountain", angle: 30 });
  const ink = new InkDoc(); const clock = new Clock("a");
  const { ops } = strokeOps(clock, ink, { pts: [0, 0, 50, 100, 0, 50], color: "black", width: 2, by: "a", brush: "fountain@30" });
  assert.equal(ops[0].s, "fountain"); assert.equal(ops[0].n, 30);
  assert.equal(ink.apply(ops[0]), "applied");
  assert.equal(brushOf(ink.strokes()[0]), "fountain@30");
  const again = strokeOps(clock, ink, { pts: [0, 0, 50, 100, 0, 50], by: "a", ...drawnAs(ink.strokes()[0]) });
  assert.equal(again.ops[0].n, 30);
});
