// The icon on the home screen in my glass colour (core/accents.js, tools/icons.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { ACCENTS, iconKey, manifestFile, iconFile } from "../src/core/accents.js";
import { appIcon, manifest } from "../tools/icons.mjs";

test("every glass colour wears the icon of its name; one of one's own the nearest; none chosen, the blue", () => {
  for (const [key, , hex] of ACCENTS) assert.equal(iconKey(hex), key);
  assert.equal(iconKey(null), "blue");
  assert.equal(iconKey("nonsense"), "blue");
  assert.equal(iconKey("#8f63e6"), "violet");
  assert.equal(iconKey("#ff7fbf"), "pink");
  assert.equal(iconKey("#111111"), "graphite");
});

test("each has a manifest naming its own pictures, and they differ; the blue one keeps the names there have always been", () => {
  assert.equal(manifestFile("blue"), "manifest.webmanifest");
  assert.equal(iconFile("blue", 512), "icon-512.png");
  assert.equal(manifestFile("pink", true), "manifest-pink-light.webmanifest");
  const seen = new Set();
  const drawn = new Set();
  for (const light of [false, true]) for (const [key] of ACCENTS) {
    const m = manifest(key, light);
    assert.deepEqual(m.icons.map((i) => i.src.split("?")[0]), [iconFile(key, 192, light), iconFile(key, 512, light), iconFile(key, 512, light)]);
    // (The phone only looks at a picture again when its address is another: it goes by what is drawn.)
    assert.match(m.icons[0].src, /\?[0-9a-f]{8}$/);
    drawn.add(m.icons[0].src.split("?")[1]);
    assert.equal(m.start_url, "./", "the same app, whatever its colour");
    seen.add(appIcon(48, key, light).toString("base64"));
  }
  assert.equal(seen.size, ACCENTS.length * 2);
  assert.equal(drawn.size, ACCENTS.length * 2);
});

/** The pixels of one of our own PNGs, as (x, y in 0..1) → [r, g, b]. */
function pixels(png, size) {
  const at = png.indexOf("IDAT");
  const raw = inflateSync(png.subarray(at + 4, at + 4 + png.readUInt32BE(at - 4)));
  return (x, y) => { const i = Math.floor(y * size) * (size * 3 + 1) + 1 + Math.floor(x * size) * 3; return [...raw.subarray(i, i + 3)]; };
}

test("our house in the round light of the first icon: 일상's orange on its left, 창작's blue on its right, smudged into each other; the house and the ground white in 밝게, graphite in 어둡게", () => {
  for (const light of [false, true]) {
    const at = pixels(appIcon(192, "violet", light), 192);
    const warm = ([r, , b]) => r - b;
    assert.ok(warm(at(0.18, 0.5)) > 50, "the light's left is orange");
    assert.ok(warm(at(0.83, 0.5)) < -30, "its right is blue");
    let last = warm(at(0.3, 0.2));
    for (let x = 0.32; x < 0.7; x += 0.02) { const now = warm(at(x, 0.2)); assert.ok(Math.abs(now - last) < 45, "no line between them: " + x.toFixed(2)); last = now; }
    const wall = at(0.5, 0.64);
    assert.ok(light ? Math.min(...wall) > 235 : Math.max(...wall) < 60, "the house is a silhouette on it");
    const corner = at(0.02, 0.02);
    assert.ok(light ? Math.min(...corner) > 235 : Math.max(...corner) < 60, "the ground is the look's own");
    const [r, g, b] = at(0.5, 0.45);
    assert.ok(b > r && r > g, "the window is my glass colour, whole over the line");
  }
});
