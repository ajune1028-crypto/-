import test from "node:test";
import assert from "node:assert/strict";
import { timeStretch, Stretcher } from "../src/audio/stretch.js";
import { trackPitch, ANALYSIS_RATE } from "../src/audio/pitch.js";
import { analyzeSamples } from "../src/audio/analyze.js";
import { resample } from "../src/audio/dsp.js";
import { sing, sine } from "./fixtures/voice.js";

const rms = (x, a = 0.2, b = 0.8) => {
  let s = 0;
  const i0 = Math.floor(x.length * a);
  const i1 = Math.floor(x.length * b);
  for (let i = i0; i < i1; i++) s += x[i] * x[i];
  return Math.sqrt(s / (i1 - i0));
};
const medianHz = (x) => {
  const hz = trackPitch(x).filter((f) => f.hz > 0).map((f) => f.hz).sort((a, b) => a - b);
  return hz[hz.length >> 1];
};

const medianHzAt = (x, rate) => medianHz(resample(x, rate, ANALYSIS_RATE));

for (const speed of [0.5, 1.5, 2, 3]) {
  test(`at ${speed}× a recording lasts 1/${speed} as long and keeps its pitch`, () => {
    const { samples } = sine(220, 2, { rate: ANALYSIS_RATE, lead: 0 });
    const out = timeStretch(samples, ANALYSIS_RATE, speed);
    assert.ok(Math.abs(out.length - samples.length / speed) <= 2, `length ${out.length}`);
    const hz = medianHz(out);
    assert.ok(Math.abs(hz - 220) / 220 < 0.01, `pitch ${hz}`);
    assert.ok(Math.abs(rms(out) - rms(samples)) / rms(samples) < 0.15, "loudness kept");
  });
}

test("1× gives the recording back unchanged", () => {
  const x = Float32Array.from({ length: 500 }, (_, i) => Math.sin(i / 3));
  assert.deepEqual(Array.from(timeStretch(x, 16000, 1)), Array.from(x));
});

test("a sung melody at 2× keeps its notes, twice as fast", async () => {
  const sig = sing([60, 64, 67, 72].map((midi) => ({ midi, dur: 0.5 })), { rate: ANALYSIS_RATE });
  const fast = timeStretch(sig.samples, ANALYSIS_RATE, 2);
  const { notes } = await analyzeSamples(fast, ANALYSIS_RATE);
  assert.deepEqual(notes.map((n) => n.p), [60, 64, 67, 72]);
  notes.forEach((n, i) => assert.ok(Math.abs(n.t - sig.truth[i].t / 2) < 0.03, `note ${i} at ${n.t.toFixed(3)}`));
});

// ▶ on a 40-second memo at 1.5× took four seconds on a phone, every time, because all of it was made before
// its first moment was heard (measured 24 December). It is read as it is heard instead.
for (const [rate, speed] of [[48000, 1.5], [24000, 0.5], [16000, 3]]) {
  test(`read in pieces of any size, a recording at ${speed}× (${rate} Hz) is the same as made at once`, () => {
    const sig = sing([60, 64, 67].map((midi) => ({ midi, dur: 0.5 })), { rate });
    const whole = timeStretch(sig.samples, rate, speed);
    const reader = new Stretcher(sig.samples, rate, speed);
    const out = new Float32Array(whole.length);
    let at = 0;
    for (const n of [1, 700, 3, 9999, 20000, 480]) {
      const part = reader.read(Math.min(n, out.length - at));
      out.set(part, at);
      at += part.length;
    }
    out.set(reader.read(out.length - at), at);
    let most = 0;
    for (let i = 0; i < out.length; i++) most = Math.max(most, Math.abs(out[i] - whole[i]));
    assert.ok(most < 1e-6, "apart by " + most);
  });
}

test("a part of a recording is read from its own place, with nothing before it made", () => {
  const rate = 24000;
  const sig = sing([60, 64, 67, 72].map((midi) => ({ midi, dur: 0.5 })), { rate });
  const from = Math.round(1.1 * rate); // inside the third note
  const part = new Stretcher(sig.samples, rate, 2, { from }).read(Math.round(0.2 * rate));
  assert.ok(Math.abs(medianHzAt(part, rate) - 392) / 392 < 0.02, "the third note's pitch: " + medianHzAt(part, rate));
  // Past the end of the recording: silence, however much is asked for.
  const end = new Stretcher(sig.samples, rate, 2, { from: sig.samples.length - 100 });
  const tail = end.read(rate);
  assert.equal(tail.length, rate);
  assert.ok(tail.subarray(2000).every((v) => v === 0));
});

test("making it is quick enough to do as it plays: a second of a 48 kHz recording well under a phone's frame", () => {
  const rate = 48000;
  const sig = sing([60, 64, 67, 72].map((midi) => ({ midi, dur: 1 })), { rate });
  const times = [];
  for (let i = 0; i < 7; i++) {
    const reader = new Stretcher(sig.samples, rate, 1.5);
    const t = performance.now();
    reader.read(rate);
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  // Before: about 40 ms here (an owner's phone is 4 to 6 times slower).
  assert.ok(times[3] < 15, "a second took " + times[3].toFixed(1) + " ms");
});
