import { test } from "node:test";
import assert from "node:assert/strict";
import { zoomReader } from "../src/ui/zoom-reader.js";

/** A finger that moves `steps` times by (dx, dy) page px while the outer page is zoomed `scale` times. */
function stroke(reader, { id = 1, scale = 1, x = 100, y = 200, dx = 6, dy = 2, steps = 20, frame = 1 } = {}) {
  const at = (i) => ({ pointerId: id, clientX: x + dx * i, clientY: y + dy * i, screenX: (x + dx * i) * scale * frame + 40, screenY: (y + dy * i) * scale * frame + 90 });
  reader.down(at(0));
  for (let i = 1; i <= steps; i++) reader.move(at(i));
  reader.up(at(steps));
}

test("a page at its own size is never taken for zoomed", () => {
  const told = [];
  const reader = zoomReader((z) => told.push(z));
  stroke(reader);
  stroke(reader, { dx: -3, dy: 9 });
  assert.deepEqual(told, []);
});

test("zoomed after a finger at its own size: told once, with where the finger was; whole again told once", () => {
  const told = [];
  const reader = zoomReader((z, at) => told.push([z, at]));
  stroke(reader);
  stroke(reader, { scale: 1.6 });
  assert.equal(told.length, 1);
  assert.equal(told[0][0], true);
  assert.ok(told[0][1].x > 100 && told[0][1].y > 200, "where the finger was");
  stroke(reader, { scale: 1.6, dx: -5 });
  assert.equal(told.length, 1, "still zoomed: nothing new");
  stroke(reader, { scale: 1 });
  assert.equal(told.length, 2);
  assert.equal(told[1][0], false);
});

test("a frame shown a little scaled by its app is the page's own measure, not a zoom", () => {
  const told = [];
  const reader = zoomReader((z) => told.push(z));
  stroke(reader, { frame: 0.9 });
  stroke(reader, { frame: 0.9, dy: -7 });
  assert.deepEqual(told, []);
  stroke(reader, { frame: 0.9, scale: 1.5 });
  assert.deepEqual(told, [true]);
});

test("small moves and one jumpy step are not readings", () => {
  const told = [];
  const reader = zoomReader((z) => told.push(z));
  stroke(reader);
  // A few px only: under one reading.
  stroke(reader, { scale: 2, dx: 1, dy: 0, steps: 10 });
  assert.deepEqual(told, []);
  // One step whose screen jumps (a dropped event), then steady at the page's own size.
  reader.down({ pointerId: 7, clientX: 0, clientY: 0, screenX: 0, screenY: 0 });
  reader.move({ pointerId: 7, clientX: 20, clientY: 0, screenX: 60, screenY: 0 });
  reader.move({ pointerId: 7, clientX: 40, clientY: 0, screenX: 80, screenY: 0 });
  reader.move({ pointerId: 7, clientX: 60, clientY: 0, screenX: 100, screenY: 0 });
  reader.up({ pointerId: 7 });
  assert.deepEqual(told, [], "a lone jump that the next step does not repeat changes nothing");
});

test("two fingers at once are read each on its own", () => {
  const told = [];
  const reader = zoomReader((z) => told.push(z));
  stroke(reader, { id: 1 });
  reader.down({ pointerId: 1, clientX: 0, clientY: 0, screenX: 0, screenY: 0 });
  reader.down({ pointerId: 2, clientX: 300, clientY: 0, screenX: 300 * 1.5, screenY: 0 });
  for (let i = 1; i <= 6; i++) {
    reader.move({ pointerId: 1, clientX: 20 * i, clientY: 0, screenX: 20 * i * 1.5, screenY: 0 });
    reader.move({ pointerId: 2, clientX: 300 - 20 * i, clientY: 0, screenX: (300 - 20 * i) * 1.5, screenY: 0 });
  }
  assert.deepEqual(told, [true]);
});
