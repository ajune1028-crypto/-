// The way from one card to the next on a board: the curve between them, and the room on it for its number (the owner, 2 January, five rings on the dotted
// ways of their own board: "이런곳에 숫자같은거 넣자… 1, 2, 3, 4 막 그런 게 없으면 안 될 것 같아"; "난 점은 그대로고 거기다가 숫자같은거만 해달라고 했다").
// The dots are what they were: where the number stands they part, as they do for the numbers of a recording's seconds.

const mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
/** A curve's polar form: with r = s = t the point at t, and its part from u to v has the corners (u,u,u) (u,u,v) (u,v,v) (v,v,v). */
const polar = ([a, b, c, d], r, s, t) => {
  const [ab, bc, cd] = [mix(a, b, r), mix(b, c, r), mix(c, d, r)];
  return mix(mix(ab, bc, s), mix(bc, cd, s), t);
};
const say = (p) => `${+p[0].toFixed(1)} ${+p[1].toFixed(1)}`;

/**
 * From box a to box b ([x0, y0, x1, y1]), as the four points of a curve: from the side of the one that faces the other - right to left when they stand side
 * by side, bottom to top when one stands under the other.
 */
export function wayBetween(a, b) {
  const [aw, ah, bw, bh] = [a[2] - a[0], a[3] - a[1], b[2] - b[0], b[3] - b[1]];
  const [acx, acy, bcx, bcy] = [a[0] + aw / 2, a[1] + ah / 2, b[0] + bw / 2, b[1] + bh / 2];
  const across = Math.max(0, Math.abs(bcx - acx) - (aw + bw) / 2);
  const down = Math.max(0, Math.abs(bcy - acy) - (ah + bh) / 2);
  if (down > across) {
    const s = Math.sign(bcy - acy) || 1;
    const [y1, y2] = [acy + (s * ah) / 2, bcy - (s * bh) / 2];
    const bend = Math.max(30, Math.abs(y2 - y1) / 2) * s;
    return [[acx, y1], [acx, y1 + bend], [bcx, y2 - bend], [bcx, y2]];
  }
  const s = Math.sign(bcx - acx) || 1;
  const [x1, x2] = [acx + (s * aw) / 2, bcx - (s * bw) / 2];
  const bend = Math.max(40, Math.abs(x2 - x1) / 2) * s;
  return [[x1, acy], [x1 + bend, acy], [x2 - bend, bcy], [x2, bcy]];
}

/** The point at t (0 … 1) of it. */
export const wayAt = (way, t) => polar(way, t, t, t);
/** All of it, as a path's `d`. */
export const wayPath = ([a, b, c, d]) => `M${say(a)} C${say(b)} ${say(c)} ${say(d)}`;
/** Its part from the beginning as far as t (again the four points of a curve). */
export const wayUntil = (way, t) => [way[0], polar(way, 0, 0, t), polar(way, 0, t, t), polar(way, t, t, t)];
/** The straight line between two boxes ([left, top, right, bottom]): along the line between their middles, from the rim of the one to the rim of the other. */
export function straightBetween(a, b) {
  const [p, q] = [a, b].map(([l, t, r, e]) => [(l + r) / 2, (t + e) / 2, (r - l) / 2, (e - t) / 2]);
  const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
  const out = ([x, y, w, h], s) => { const k = Math.min(1, 1 / Math.max(Math.abs(dx) / w || 0, Math.abs(dy) / h || 0, 1e-6)); return [x + s * dx * k, y + s * dy * k]; };
  return [out(p, 1), out(q, -1)];
}
/** How long it is (px), where one is on it after `s` px, and how many px it is to t: { long, at(s) → t, to(t) → s }. */
export function measured(way, n = 80) {
  const marks = [0];
  let p = wayAt(way, 0);
  for (let i = 1; i <= n; i++) {
    const q = wayAt(way, i / n);
    marks.push(marks[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1]));
    p = q;
  }
  const long = marks[n];
  const to = (t) => { const i = Math.min(n - 1, Math.floor(t * n)); return marks[i] + (marks[i + 1] - marks[i]) * (t * n - i); };
  return { long, to, at: (s) => {
    if (s <= 0) return 0;
    if (s >= long) return 1;
    let i = 1;
    while (marks[i] < s) i++;
    return (i - 1 + (s - marks[i - 1]) / (marks[i] - marks[i - 1] || 1)) / n;
  } };
}

/**
 * Where on it something round, `r` px to its rim, stands clear of every one of `boxes`: the t nearest its middle; null: nowhere, or only farther from the
 * middle than `off`.
 */
export function standOn(way, r, boxes, off = 0.44) {
  for (let i = 0; i <= off * 100; i++) {
    const t = 0.5 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.02;
    const [x, y] = wayAt(way, t);
    if (!boxes.some((b) => Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3])) < r)) return t;
  }
  return null;
}

/** The same way with room about its point at t, `r` px all round: two strokes, each from there out to its end, so that the dots begin evenly at both sides of it. */
export function partedAt(way, t, r) {
  const mid = wayAt(way, t);
  const out = [];
  for (const to of [0, 1]) {
    let at = t;
    while (at !== to) {
      at = to ? Math.min(1, at + 0.004) : Math.max(0, at - 0.004);
      const p = wayAt(way, at);
      if (Math.hypot(p[0] - mid[0], p[1] - mid[1]) >= r) break;
    }
    if (at !== to) out.push(wayPath([polar(way, at, at, at), polar(way, at, at, to), polar(way, at, to, to), polar(way, to, to, to)]));
  }
  return out.join(" ");
}
