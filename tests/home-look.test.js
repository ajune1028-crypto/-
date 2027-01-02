import test from "node:test";
import assert from "node:assert/strict";
import { beadOf, validLook, lookOf, cutFrom, cutPath, pieceSize, overallOf, SHAPE_PATHS, SHAPE_ROOM, SHAPES, PAGE_W, PAGE_H } from "../src/core/home-look.js";

const loop = (cx, cy, rx, ry, n = 60) => Array.from({ length: n }, (_, i) => [cx + rx * Math.cos((i / n) * 2 * Math.PI), cy + ry * Math.sin((i / n) * 2 * Math.PI)]);

test("only what is right in a look is kept", () => {
  assert.equal(validLook(null), null);
  assert.equal(validLook({ s: "page" }), null);
  assert.equal(validLook({ s: "skull", b: 300 }), null);
  assert.deepEqual(validLook({ s: "heart", b: 40.4, k: 80, x: 1 }), { s: "heart", b: 40, k: 80 });
  assert.equal(validLook({ s: "cut" }), null, "a cut without its line is no cut");
  assert.equal(validLook({ s: "cut", cut: [1, 2, 3, NaN, 5, 6, 7, 8] }), null);
  assert.deepEqual(validLook({ off: true }), { off: true });
});

test("a room's own look goes before 미리보기 for all", () => {
  assert.equal(overallOf(undefined), "mid");
  assert.equal(overallOf(true), "mid");
  assert.equal(overallOf(false), "none");
  assert.deepEqual(lookOf(null, undefined), { w: "page", s: "page", b: 100, k: 100, f: false, cut: null, off: false });
  assert.equal(lookOf({ s: "heart", f: true }, undefined).f, true, "가득: the shape fills its card");
  assert.deepEqual(validLook({ s: "heart", f: "yes" }), { s: "heart" });
  assert.equal(lookOf(null, "none").off, true);
  assert.equal(lookOf({ s: "heart" }, "none").off, true, "끄기 is off for the rooms I dressed too");
  assert.equal(lookOf({ s: "heart", off: false }, "none").off, false, "one dressed while it is off is seen all the same");
  assert.equal(lookOf({ w: "door" }, undefined).w, "door");
  assert.deepEqual(validLook({ w: "window", off: false }), { off: false });
  assert.equal(lookOf({ off: true, s: "heart" }, "lots").off, true);
  assert.equal(lookOf({ b: 0 }, "lots").b, 0);
  // As it comes there is no mark over a page (its house has the place); with 조금 it is most of what is seen.
  assert.ok(lookOf(null, "some").b < 50 && lookOf(null, "mid").b === 100 && lookOf(null, "lots").b === 100 && lookOf(null, "some").k < lookOf(null, "mid").k && lookOf(null, "mid").k < lookOf(null, "lots").k);
});

test("cut out in a shape, the smallest room has no mark until I bring it back, and then it is out of its way", () => {
  assert.equal(beadOf(lookOf({ s: "heart" }, undefined)).size, 0);
  const bead = beadOf(lookOf({ s: "heart", b: 68 }, undefined));
  assert.ok(bead.x > 0.15 && bead.y > 0.15 && bead.size < 0.36, "small, at its lower right: " + JSON.stringify(bead));
  assert.equal(lookOf({ s: "heart", b: 20 }, undefined).b, 20);
  assert.ok(lookOf({ s: "heart" }, "some").b === lookOf({ s: "heart" }, undefined).b);
});

test("what stands in a shape stands inside it", () => {
  // The path walked in small steps (M L H V Q C and the circle's A), and a point tested against it.
  const outline = (d) => {
    const out = [];
    let at = [0, 0];
    for (const [, c, rest] of d.matchAll(/([MLQCAZ])([^MLQCAZ]*)/g)) {
      const n = (rest.match(/-?[\d.]+/g) || []).map(Number);
      const step = (f) => { for (let i = 1; i <= 24; i++) out.push(f(i / 24)); };
      if (c === "M") out.push((at = [n[0], n[1]]));
      if (c === "L") for (let i = 0; i < n.length; i += 2) out.push((at = [n[i], n[i + 1]]));
      if (c === "Q") { const a = at; step((t) => [0, 1].map((k) => (1 - t) ** 2 * a[k] + 2 * t * (1 - t) * n[k] + t * t * n[2 + k])); at = [n[2], n[3]]; }
      if (c === "C") for (let i = 0; i < n.length; i += 6) { const a = at; const q = n.slice(i, i + 6); step((t) => [0, 1].map((k) => (1 - t) ** 3 * a[k] + 3 * t * (1 - t) ** 2 * q[k] + 3 * t * t * (1 - t) * q[2 + k] + t ** 3 * q[4 + k])); at = [q[4], q[5]]; }
      if (c === "A") { const a = at; const mid = [(a[0] + n[5]) / 2, (a[1] + n[6]) / 2]; const from = Math.atan2(a[1] - mid[1], a[0] - mid[0]); step((t) => [mid[0] + n[0] * Math.cos(from + t * Math.PI), mid[1] + n[1] * Math.sin(from + t * Math.PI)]); at = [n[5], n[6]]; }
    }
    return out;
  };
  const within = ([x, y], ring) => ring.reduce((odd, [ax, ay], i) => { const [bx, by] = ring[(i + 1) % ring.length]; return (ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !odd : odd; }, false);
  for (const s of SHAPES.filter((k) => SHAPE_PATHS[k])) {
    const ring = outline(SHAPE_PATHS[s]);
    const [x, y, w, h] = SHAPE_ROOM[s];
    assert.ok(w * h > 1500, s + " has room worth the name");
    for (const p of [[x, y], [x + w, y], [x, y + h], [x + w, y + h], [x + w / 2, y], [x + w / 2, y + h]]) assert.ok(within(p, ring), `${s}: ${p} lies outside it`);
  }
});

test("the smallest room's mark: all of it, smaller in the middle, to the corner as more is shown, gone at the end", () => {
  const page = (b) => beadOf(lookOf({ b }, undefined));
  assert.deepEqual(page(0), { size: 1, x: 0, y: 0 });
  assert.deepEqual(page(42), { size: 0.58, x: 0, y: 0 }, "a round mark in the middle of its page");
  const far = page(68);
  assert.ok(far.x + far.size / 2 > 0.5 && far.x + far.size / 2 < 0.6 && far.x === far.y, "over the page's corner, not away from it: " + JSON.stringify(far));
  for (const s of ["page", "circle", "heart", "star", "cloud"]) {
    let last = beadOf(lookOf({ s, b: 0 }, undefined));
    for (let b = 1; b <= 100; b++) {
      const now = beadOf(lookOf({ s, b }, undefined));
      assert.ok(now.size < last.size && now.x >= last.x - 0.001 && Math.hypot(now.x - last.x, now.y - last.y) < 0.08, `${s}: no jump at ${b}`);
      last = now;
    }
  }
});

test("on a piece I cut myself the mark sits on its lower right edge, whatever its shape", () => {
  const wide = cutFrom(loop(160, 60, 120, 40));
  const { x, y } = beadOf(lookOf({ s: "cut", cut: wide }, undefined));
  assert.ok(x > 0.22 && x < 0.45 && y > 0.05 && y < 0.2, "a wide, low piece: " + JSON.stringify({ x, y }));
});

test("what a finger drew round is kept small and still goes round it", () => {
  const cut = cutFrom(loop(160, 120, 80, 60));
  assert.ok(cut.length >= 24 && cut.length <= 320);
  assert.ok(validLook({ s: "cut", cut }));
  const p = cutPath(cut);
  assert.ok(Math.abs(p.x - 80) < 2 && Math.abs(p.y - 60) < 2 && Math.abs(p.w - 160) < 3 && Math.abs(p.h - 120) < 3, JSON.stringify(p));
  assert.match(p.d, /^M[\d.]+ [\d.]+C.*Z$/);
  assert.equal(cutFrom([[10, 10], [12, 11], [11, 12], [10, 10]]), null, "a touch is no loop");
  assert.equal(cutFrom([]), null);
  // Past the page's edge it ends at the edge.
  const over = cutPath(cutFrom(loop(10, 10, 60, 60)));
  assert.ok(over.x >= 0 && over.y >= 0 && over.x + over.w <= PAGE_W && over.y + over.h <= PAGE_H);
});

test("a piece fills its place as far as it is asked to and keeps its shape", () => {
  assert.deepEqual(pieceSize(100, 100, 160, 90), { width: 90, height: 90 });
  assert.deepEqual(pieceSize(200, 100, 100, 100, 50), { width: 50, height: 25 });
});

test("every shape is a closed path within its square", () => {
  for (const s of SHAPES.filter((x) => x !== "page" && x !== "cut")) {
    assert.match(SHAPE_PATHS[s], /^M.*Z$/, s);
    const nums = SHAPE_PATHS[s].match(/-?\d+(\.\d+)?/g).map(Number);
    assert.ok(nums.every((v) => v >= 0 && v <= 105), s + " " + nums.filter((v) => v < 0 || v > 105));
  }
});

// The owner, 26 December: "올가미는 옛날에 이 방에 해 놓은 게 있으면 그거로 저장되어서 하트로 바꾸고 돌아와도 되게끔 해 줘".
test("what I drew round by hand is kept beside whatever it is cut in since", () => {
  const loop = [100, 100, 300, 90, 420, 300, 250, 520, 80, 330];
  const heart = [200, 200, 400, 190, 520, 400, 350, 620, 180, 430];
  const now = validLook({ s: "cut", cut: heart, l: loop, t: "heart", at: [40.4, 10, 210] });
  assert.deepEqual(now, { s: "cut", cut: heart, l: loop, t: "heart", at: [40, 10, 210] });
  assert.deepEqual(validLook({ s: "page", l: loop }), { l: loop }, "the plain page again: still kept");
  assert.equal(validLook({ l: [1, 2, 3] }), null, "no loop, nothing");
  assert.equal(validLook({ s: "heart", t: "triangle", at: [1, 2, 3] }).t, undefined);
});
