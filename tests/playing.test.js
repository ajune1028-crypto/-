import test from "node:test";
import assert from "node:assert/strict";
import { lengthText, waveBars, heardBars, WAVE_PIECE } from "../src/ui/playing.js";

test("a recording's length: seconds with one place while it is short, minutes and seconds from a minute on", () => {
  assert.equal(lengthText(3449), "3.4초");
  assert.equal(lengthText(0), "0.0초");
  assert.equal(lengthText(-5), "0.0초");
  assert.equal(lengthText(59940), "59.9초");
  assert.equal(lengthText(60000), "1:00");
  assert.equal(lengthText(185400), "3:05");
});

test("the waveform's bars: as many as fit, each as tall as the loudest moment of its part, a quiet one a dot", () => {
  const peaks = Uint8Array.from({ length: 100 }, (_, i) => (i === 42 ? 255 : 0));
  const bars = waveBars(peaks, 0, 4000, 10);
  assert.equal(bars.n, 10);
  assert.equal(bars.list.length, 10);
  assert.equal(bars.list[4], "M4.5 -0.900V0.900", "the loud moment is in the fifth");
  assert.equal(bars.list[0], "M0.5 -0.060V0.060");
  // A part of the recording: only its own moments (peaks are 25 a second).
  assert.equal(waveBars(peaks, 1600, 1800, 5).list[2], "M2.5 -0.900V0.900");
  assert.equal(waveBars(peaks, 0, 4000, 1000).n, 100, "never more bars than there are moments");
  assert.equal(waveBars(new Uint8Array(0), 0, 1000, 10), null);
});

test("what was heard is filled in bar by bar, and only the pieces it moved through are touched", () => {
  const n = WAVE_PIECE * 2 + 10;
  assert.deepEqual(heardBars(n, 0, 0.0001), [[0, 1]], "the first bar at once");
  const first = heardBars(n, 0, 10 / n);
  assert.deepEqual(first, [[0, 10]]);
  assert.deepEqual(heardBars(n, 10, (WAVE_PIECE + 5) / n), [[0, WAVE_PIECE], [1, 5]], "on into the next piece");
  assert.deepEqual(heardBars(n, WAVE_PIECE + 5, (WAVE_PIECE + 5) / n), [], "nothing new, nothing done");
  assert.deepEqual(heardBars(n, n, 0), [[0, 0], [1, 0], [2, 0]], "back at the start");
  assert.deepEqual(heardBars(n, 0, 2), [[0, WAVE_PIECE], [1, WAVE_PIECE], [2, 10]], "never past its end");
});
