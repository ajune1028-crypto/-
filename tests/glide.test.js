import test from "node:test";
import assert from "node:assert/strict";
import { flipOf } from "../src/ui/glide.js";

// The owner (5 December): "흐름이 더 자연스럽고 좋게". A room put down on home's board, sized, or pushed
// aside by another came up in its new place at once (home is drawn again). It glides there now from where
// it was: the step back from the new place to the old one, played out to nothing.

const box = (left, top, width, height) => ({ left, top, width, height });

test("glide: from where it was to where it is now, moved and resized", () => {
  const step = flipOf(box(10, 300, 120, 80), box(140, 120, 240, 80));
  assert.deepEqual(step, { dx: -130, dy: 180, sx: 0.5, sy: 1 });
});

test("glide: nothing to do where nothing changed (or where it cannot be measured)", () => {
  assert.equal(flipOf(box(10, 20, 100, 50), box(10.2, 19.8, 100.3, 50)), null, "less than half a pixel");
  assert.equal(flipOf(null, box(0, 0, 10, 10)), null, "it was not there before");
  assert.equal(flipOf(box(0, 0, 10, 10), box(0, 0, 0, 0)), null, "not on the screen now");
});
