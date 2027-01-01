import test from "node:test";
import assert from "node:assert/strict";
import { lengthText } from "../src/core/voice-shape.js";

test("a recording's length: seconds with one place while it is short, minutes and seconds from a minute on", () => {
  assert.equal(lengthText(3449), "3.4초");
  assert.equal(lengthText(0), "0.0초");
  assert.equal(lengthText(-5), "0.0초");
  assert.equal(lengthText(59940), "59.9초");
  assert.equal(lengthText(60000), "1:00");
  assert.equal(lengthText(185400), "3:05");
});
