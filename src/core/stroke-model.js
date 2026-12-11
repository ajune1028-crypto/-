// A line's points as the hand gives them, smoothed the way Google's Ink smooths them for Android's
// Jetpack Ink (github.com/google/ink, strokes/internal/stroke_input_modeler/
// sliding_window_input_modeler.cc, Apache-2.0; see THIRD_PARTY.md):
//   - each point is the average of where the pen went during a short window of time around it
//     (20 ms), so the digitizer's shake goes and the hand's shape stays, the same whether the
//     screen gives 60 or 240 points a second (distance-based smoothing let a faster pen shake more);
//   - where the input came slowly, points are filled in (at least 60 a second);
//   - points closer than a step to the last one are not kept;
//   - at the ends the window narrows to nothing, so the line starts and ends exactly at the pen;
//   - a point whose window has passed is settled ("stable" in Ink) and never changes again: it is
//     painted once; the rest, and the points the browser predicts ahead of the pen, are worked out
//     again with each input.
// Points are { x, y, p } in stroke units (p 0..100), with the time t in ms.

import { THIN_UNITS } from "./ink.js";

/** How long a window of time each point averages over. */
export const WINDOW_MS = 20;
/** Points are filled in where the input is further apart in time than this. */
export const FILL_MS = 1000 / 60;
/** At most this many points are filled into one gap (a stall of the clock must not make thousands). */
const MAX_FILL = 100;

const tenth = (v) => Math.round(v * 10) / 10;

export class StrokeModel {
  constructor({ window = WINDOW_MS, fill = FILL_MS, step = THIN_UNITS } = {}) {
    this.half = window / 2;
    this.fill = fill;
    this.step = step;
    this.raw = []; // the real inputs still needed (the oldest trimmed as points settle)
    this.ahead = []; // the inputs the browser predicts, replaced each time
    this.out = []; // modelled points: settled, then still moving, then predicted
    this.stable = 0;
    this.real = 0;
    this.done = false;
  }

  /** One real input { x, y, p, t } from the pen. */
  add(input) {
    if (this.done) return;
    const last = this.raw[this.raw.length - 1];
    // Time never stands still or goes back between inputs (a coalesced pair can share a moment).
    const t = last && !(input.t > last.t) ? last.t + 0.001 : input.t;
    this.raw.push({ x: input.x, y: input.y, p: input.p ?? 50, t });
    this.ahead = [];
    this.extend();
  }

  /** The points the browser predicts the pen will reach next ([] for none): drawn, never kept. */
  predict(inputs) {
    if (this.done || !this.raw.length) return;
    const last = this.raw[this.raw.length - 1];
    let t = last.t;
    this.ahead = [];
    for (const input of inputs || []) {
      t = input.t > t ? input.t : t + 0.001;
      this.ahead.push({ x: input.x, y: input.y, p: input.p ?? last.p, t });
    }
    this.extend();
  }

  /** The pen lifted: predictions go, and every point is final, the last one exactly at the pen. */
  finish() {
    if (this.done) return;
    this.ahead = [];
    this.extend();
    const end = this.raw[this.raw.length - 1];
    const tail = this.out[this.out.length - 1];
    if (end && tail && (tail.x !== tenth(end.x) || tail.y !== tenth(end.y))) this.out.push({ x: tenth(end.x), y: tenth(end.y), p: Math.round(end.p), t: end.t });
    this.stable = this.real = this.out.length;
    this.done = true;
  }

  /** Every point now as [x, y, p, ...]: the settled first (`stable` of them), the predicted last. */
  get points() {
    const flat = new Array(this.out.length * 3);
    for (let i = 0, o = 0; i < this.out.length; i++, o += 3) {
      const q = this.out[i];
      flat[o] = q.x;
      flat[o + 1] = q.y;
      flat[o + 2] = q.p;
    }
    return flat;
  }

  /** The settled points as [x, y, p, ...] (what a friend is sent: it only ever grows). */
  get settled() {
    return this.points.slice(0, this.stable * 3);
  }

  extend() {
    // What was still moving is worked out again from the inputs.
    this.out.length = this.stable;
    this.real = this.stable;
    const queue = this.ahead.length ? this.raw.concat(this.ahead) : this.raw;
    if (!queue.length) return;
    const cutoff = this.raw.length ? this.raw[this.raw.length - 1].t : -Infinity;
    this.modelFrom(queue, cutoff);
    // Settled: a point whose window lies wholly before the last real input.
    if (this.real) {
      const lastReal = this.out[this.real - 1].t;
      while (this.stable < this.real && this.out[this.stable].t + this.half < lastReal) this.stable++;
    }
    // The inputs no window will reach again go (one is kept before the cut, as an edge).
    if (this.stable) {
      const cut = this.out[this.stable - 1].t - this.half;
      let next = 1;
      while (next < this.raw.length && this.raw[next].t <= cut) next++;
      if (next > 1) this.raw.splice(0, next - 1);
    }
  }

  modelFrom(queue, cutoff) {
    const at = { start: 0, end: 0 };
    let prev = this.out.length ? this.out[this.out.length - 1].t : -Infinity;
    for (const input of queue) {
      if (input.t <= prev) continue;
      if (Number.isFinite(prev)) {
        const gap = input.t - prev;
        const parts = Math.min(Math.ceil(gap / this.fill), MAX_FILL);
        for (let k = 1; k < parts; k++) this.modelAt(queue, prev + (gap * k) / parts, at);
      }
      this.modelAt(queue, input.t, at);
      if (input.t <= cutoff) this.real = this.out.length;
      prev = input.t;
    }
  }

  /** The modelled point at time t: the average of the inputs' path over the window around t. */
  modelAt(queue, t, at) {
    const n = queue.length;
    const first = queue[0].t;
    const last = queue[n - 1].t;
    const h = Math.max(0, Math.min(this.half, t - first, last - t));
    const from = Math.max(t - h, first);
    const to = Math.min(t + h, last);
    while (at.start + 1 < n && queue[at.start + 1].t <= from) at.start++;
    while (at.end + 1 < n && queue[at.end].t <= to) at.end++;
    let x;
    let y;
    let p;
    const dt = to - from;
    if (!(dt > 0)) {
      const q = queue[at.start];
      x = q.x;
      y = q.y;
      p = q.p;
    } else {
      // The path between inputs is taken as straight, so the area under each piece is a trapezoid.
      let sx = 0;
      let sy = 0;
      let sp = 0;
      for (let i = at.start; i < at.end; i++) {
        let a = queue[i];
        let b = queue[i + 1];
        if (a.t < from) a = lerpInput(a, b, from);
        if (b.t > to) b = lerpInput(a, b, to);
        const half = (b.t - a.t) / 2;
        sx += half * (a.x + b.x);
        sy += half * (a.y + b.y);
        sp += half * (a.p + b.p);
      }
      x = sx / dt;
      y = sy / dt;
      p = sp / dt;
    }
    const point = { x: tenth(x), y: tenth(y), p: Math.round(p), t };
    const back = this.out[this.out.length - 1];
    if (back && Math.hypot(point.x - back.x, point.y - back.y) <= this.step) return;
    this.out.push(point);
  }
}

function lerpInput(a, b, t) {
  const f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, p: a.p + (b.p - a.p) * f, t };
}
