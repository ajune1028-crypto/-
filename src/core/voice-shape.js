// A voice's shape as its rectangle shows it: how loud it is at each place along it. (What a recording is, first of all, is that voice: where
// it is sung and where it rests, where it swells; whoever cuts one or lays another beside it aims by that.)

/** Peaks a second in a recording's summary (audio/peaks.js). */
const PER_SECOND = 25;

/** Smoothed over about `r` px to either side: three running means, which together are as round as a bell. */
function smooth(v, r) {
  const k = Math.max(1, Math.round(r));
  const n = v.length;
  let from = v;
  for (let pass = 0; pass < 3; pass++) {
    const to = new Float32Array(n);
    let sum = 0;
    for (let i = -k; i <= k; i++) sum += from[Math.max(0, Math.min(n - 1, i))];
    for (let x = 0; x < n; x++) {
      to[x] = sum / (2 * k + 1);
      sum += from[Math.min(n - 1, x + k + 1)] - from[Math.max(0, x - k)];
    }
    from = to;
  }
  return from;
}

/**
 * How high a voice lies at each of `w` px (0..1). bytes: its peaks (0..255 each); fromMs..toMs: the part shown; round: px it is smoothed over;
 * least: the loudness that fills it at the least (so a murmur is not drawn as a shout, and is seen all the same).
 */
export function voiceHeights(bytes, fromMs, toMs, w, { round = 2, least = 90 } = {}) {
  const wide = Math.max(1, Math.ceil(w));
  const out = new Float32Array(wide);
  const per = 1000 / PER_SECOND;
  const span = (toMs - fromMs) / per;
  if (!bytes.length || !(span > 0)) return out;
  const at = (i) => bytes[Math.max(0, Math.min(bytes.length - 1, i))] || 0;
  const step = span / w;
  for (let x = 0; x < wide; x++) {
    const u = fromMs / per + (x + 0.5) * step - 0.5;
    if (step <= 1) {
      const i = Math.floor(u);
      out[x] = at(i) + (at(i + 1) - at(i)) * (u - i);
      continue;
    }
    // Many in one px: the loudest of them counts most, as one hears it.
    let most = 0;
    let sum = 0;
    let n = 0;
    for (let i = Math.round(u - step / 2); i <= Math.round(u + step / 2); i++) { const v = at(i); most = Math.max(most, v); sum += v; n++; }
    out[x] = most * 0.6 + (sum / n) * 0.4;
  }
  const soft = smooth(out, round);
  let top = least;
  for (const v of soft) top = Math.max(top, v);
  for (let x = 0; x < wide; x++) soft[x] = Math.max(0, Math.min(1, soft[x] / top)) ** 0.85;
  return soft;
}
