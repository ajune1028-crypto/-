import { test } from "node:test";
import assert from "node:assert/strict";
import { smudgeMask, smudgeDabs, premultiply, unpremultiply } from "../src/core/smudge.js";

// A w × h premultiplied picture, every pixel [r, g, b, a] in 0..255 (colour already times alpha / 255).
function picture(w, h, paint) {
  const px = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set(paint(x, y), (y * w + x) * 4);
  return px;
}
const at = (px, w, x, y) => Array.from(px.subarray((y * w + x) * 4, (y * w + x) * 4 + 4));

test("the dab's mask is the canvas way's radial fade: whole in the middle, 0.85 half way out, none at the edge", () => {
  const r = 20;
  const m = smudgeMask(r);
  const d = r * 2;
  assert.equal(m.length, d * d);
  const near = (x, y) => m[y * d + x];
  assert.ok(near(r, r) > 0.97, "the middle takes nearly all: " + near(r, r));
  // Inside half the radius it falls from 1 to 0.85; past it, from 0.85 to nothing at the edge.
  const t5 = Math.hypot(5.5, 0.5) / r;
  assert.ok(Math.abs(near(r + 5, r) - (1 - 0.3 * t5)) < 1e-6);
  const t14 = Math.hypot(14.5, 0.5) / r;
  assert.ok(Math.abs(near(r + 14, r) - 0.85 * (2 - 2 * t14)) < 1e-6);
  // Past the radius nothing; a corner is far past it.
  assert.equal(near(0, 0), 0);
  assert.equal(near(r + 20 - 1, r) > 0, true, "the last pixel inside the circle still takes a little");
  // Round: the same at the same distance every way.
  assert.equal(near(r + 7, r), near(r - 8, r));
  assert.equal(near(r, r + 7), near(r + 7, r));
});

test("a dab pulls the colour where the hand was into where it is: here + share × mask × (there − here)", () => {
  const w = 40, h = 20;
  // Red on the left half, empty paper on the right.
  const px = picture(w, h, (x) => (x < 20 ? [255, 0, 0, 255] : [0, 0, 0, 0]));
  const r = 4, d = 8;
  const mask = smudgeMask(r);
  // From (10, 6) (inside the red) to (22, 6) (empty paper), half its share.
  smudgeDabs(px, w, h, mask, d, [10, 6, 22, 6, 0.5]);
  const mid = at(px, w, 22 + r, 6 + r);
  const k = 0.5 * mask[r * d + r];
  assert.ok(Math.abs(mid[0] - 255 * k) < 1e-3 && Math.abs(mid[3] - 255 * k) < 1e-3, "red came in, as much as the dab's share: " + mid);
  assert.deepEqual(at(px, w, 35, 6), [0, 0, 0, 0], "beyond the dab nothing changed");
  assert.deepEqual(at(px, w, 5, 6), [255, 0, 0, 255], "where the hand was is as it was");
});

test("each dab reads the picture as the dabs before it left it, even where it lays down over its own patch", () => {
  const w = 30, h = 12;
  const px = picture(w, h, (x) => (x < 6 ? [0, 0, 255, 255] : [0, 0, 0, 0]));
  const r = 3, d = 6;
  const mask = smudgeMask(r);
  // Three short steps to the right, each overlapping the last: the blue travels along.
  const spots = [0, 3, 2, 3, 1, 2, 3, 4, 3, 1, 4, 3, 6, 3, 1];
  const ref = Float32Array.from(px);
  smudgeDabs(px, w, h, mask, d, spots);
  // The same by hand: copy the patch first, then blend.
  for (let s = 0; s < spots.length; s += 5) {
    const [fx, fy, tx, ty, share] = spots.slice(s, s + 5);
    const patch = new Float32Array(d * d * 4);
    for (let v = 0; v < d; v++) for (let u = 0; u < d; u++) {
      const x = fx + u, y = fy + v;
      if (x >= 0 && y >= 0 && x < w && y < h) patch.set(ref.subarray((y * w + x) * 4, (y * w + x) * 4 + 4), (v * d + u) * 4);
    }
    for (let v = 0; v < d; v++) for (let u = 0; u < d; u++) {
      const x = tx + u, y = ty + v;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const k = share * mask[v * d + u];
      for (let c = 0; c < 4; c++) {
        const i = (y * w + x) * 4 + c;
        ref[i] += k * (patch[(v * d + u) * 4 + c] - ref[i]);
      }
    }
  }
  for (let i = 0; i < px.length; i++) assert.ok(Math.abs(px[i] - ref[i]) < 1e-3, "pixel value " + i + ": " + px[i] + " vs " + ref[i]);
  assert.ok(at(px, w, 9, 6)[2] > 40, "the blue was pulled three steps along: " + at(px, w, 9, 6));
});

test("beyond the picture is empty paper: a patch half off it brings see-through in, a dab wholly off it changes nothing", () => {
  const w = 20, h = 20;
  const px = picture(w, h, () => [0, 255, 0, 255]);
  const r = 3, d = 6;
  const mask = smudgeMask(r);
  smudgeDabs(px, w, h, mask, d, [-6, 7, 7, 7, 1]);
  const mid = at(px, w, 7 + r, 7 + r);
  assert.ok(mid[3] < 255 * 0.2, "the empty paper beyond the edge thinned the green: " + mid);
  const before = Float32Array.from(px);
  smudgeDabs(px, w, h, mask, d, [7, 7, 40, 40, 1]);
  assert.deepEqual(Array.from(px), Array.from(before), "a dab laid wholly off the picture changes nothing");
});

test("8-bit pixels go to premultiplied numbers and back as they were (to one step)", () => {
  const bytes = new Uint8ClampedArray([255, 0, 0, 255, 120, 200, 40, 128, 9, 9, 9, 3, 0, 0, 0, 0, 255, 255, 255, 1]);
  const px = new Float32Array(bytes.length);
  premultiply(bytes, px);
  assert.deepEqual(Array.from(px.subarray(0, 4)), [255, 0, 0, 255]);
  assert.ok(Math.abs(px[4] - (120 * 128) / 255) < 1e-3 && px[7] === 128);
  const back = new Uint8ClampedArray(bytes.length);
  unpremultiply(px, back);
  for (let i = 0; i < 16; i++) assert.ok(Math.abs(back[i] - bytes[i]) <= 1, i + ": " + back[i] + " vs " + bytes[i]);
  assert.equal(back[19], 1);
});
