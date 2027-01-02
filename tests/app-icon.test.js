// The icon on the home screen in my glass colour (core/accents.js, tools/icons.mjs).
import test from "node:test";
import assert from "node:assert/strict";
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
  for (const light of [false, true]) for (const [key] of ACCENTS) {
    const m = manifest(key, light);
    assert.deepEqual(m.icons.map((i) => i.src), [iconFile(key, 192, light), iconFile(key, 512, light), iconFile(key, 512, light)]);
    assert.equal(m.start_url, "./", "the same app, whatever its colour");
    seen.add(appIcon(48, key, light).toString("base64"));
  }
  assert.equal(seen.size, ACCENTS.length * 2);
});
