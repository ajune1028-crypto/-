// Plays a recording faster or slower without changing its pitch.
//
// WSOLA (waveform-similarity overlap-add): the recording is cut into short
// overlapping windows taken at the new pace; each window is nudged a few
// milliseconds to where it best continues the one before, so the voice's
// waves line up and no new pitch appears. Pure computation.
//
// It is read as it is heard (`Stretcher`), a moment at a time from any place: making a whole
// recording before its first moment sounded took seconds on a phone, at every ▶.

const windows = new Map();

function hann(n) {
  if (!windows.has(n)) {
    const w = new Float32Array(n);
    for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
    windows.set(n, w);
  }
  return windows.get(n);
}

/** A recording read at `speed` (2 = twice as fast) from the sample `from` on, same pitch, piece by piece. */
export class Stretcher {
  constructor(input, rate, speed, { from = 0, frameMs = 40, searchMs = 12 } = {}) {
    this.input = input;
    this.from = from;
    this.n = Math.max(64, Math.round((rate * frameMs) / 1000) & ~1);
    this.hop = this.n / 2;
    this.step = this.hop * speed;
    this.reach = Math.round((rate * searchMs) / 1000);
    // A voice's waves are looked for a twelfth of a millisecond at a time first, then to the sample
    // around the best: as good a match for a seventh of the work.
    this.coarse = Math.max(1, Math.round(rate / 12000));
    this.k = 0; // the window to lay next
    this.prev = 0; // where the last one was taken
    this.lay = new Float32Array(this.n); // what is laid so far from the k-th hop on
    this.sum = new Float32Array(this.n);
    this.ready = new Float32Array(this.hop); // a hop that is done, and how much of it was given out
    this.given = this.hop;
  }

  /** How alike the two half windows are, one beginning at `a`, the other at `b`; every `every`-th sample. */
  like(a, b, every) {
    const { input, hop } = this;
    const last = Math.min(hop, input.length - a, input.length - b);
    let c = 0;
    for (let j = 0; j < last; j += every) c += input[a + j] * input[b + j];
    return c;
  }

  /** Where the next window is taken: near its place at the pace, where it goes on from the last one best. */
  place() {
    const at = this.from + Math.round(this.k * this.step);
    if (this.k === 0) return at;
    const { reach, coarse, hop, input } = this;
    const follow = this.prev + hop; // where the last window would naturally have gone on
    if (follow >= input.length) return at;
    const fits = (pos) => pos >= 0 && pos + hop <= input.length;
    const find = (mid, span, step, every) => {
      let best = fits(mid) ? this.like(mid, follow, every) : -Infinity;
      let bestPos = mid;
      for (let d = -span; d <= span; d += step) {
        if (!d || !fits(mid + d)) continue;
        const c = this.like(mid + d, follow, every);
        if (c > best) {
          best = c;
          bestPos = mid + d;
        }
      }
      return bestPos;
    };
    const near = find(at, reach, coarse, 2 * Math.max(1, coarse >> 1));
    return coarse > 1 ? find(near, coarse - 1, 1, 2) : near;
  }

  /** Lays the next window; the hop it completes is ready. */
  next() {
    const { input, n, hop, lay, sum } = this;
    const win = hann(n);
    const pos = this.place();
    for (let j = 0; j < n; j++) {
      lay[j] += (pos + j >= 0 && pos + j < input.length ? input[pos + j] : 0) * win[j];
      sum[j] += win[j];
    }
    for (let j = 0; j < hop; j++) this.ready[j] = sum[j] > 1e-3 ? lay[j] / sum[j] : lay[j];
    lay.copyWithin(0, hop);
    lay.fill(0, hop);
    sum.copyWithin(0, hop);
    sum.fill(0, hop);
    this.prev = pos;
    this.k++;
    this.given = 0;
  }

  /** The next `count` samples; silence past the recording's end. */
  read(count) {
    const out = new Float32Array(count);
    let at = 0;
    while (at < count) {
      if (this.given === this.hop) this.next();
      const take = Math.min(count - at, this.hop - this.given);
      out.set(this.ready.subarray(this.given, this.given + take), at);
      this.given += take;
      at += take;
    }
    return out;
  }
}

/**
 * The samples played at `speed` (2 = twice as fast), same pitch. 1 returns a
 * copy. The result lasts length / speed.
 */
export function timeStretch(input, rate, speed, options) {
  if (speed === 1) return Float32Array.from(input);
  return new Stretcher(input, rate, speed, options).read(Math.max(1, Math.round(input.length / speed)));
}
