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

/** Where on it something of half sizes [w, h] stands clear of every one of `boxes`: the t nearest its middle; null: nowhere, or only farther from the middle than `off`. */
export function standOn(way, [w, h], boxes, off = 0.44) {
  for (let i = 0; i <= off * 100; i++) {
    const t = 0.5 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.02;
    const [x, y] = wayAt(way, t);
    if (!boxes.some((b) => x + w > b[0] && x - w < b[2] && y + h > b[1] && y - h < b[3])) return t;
  }
  return null;
}

/**
 * The same way with room at t for something of half sizes [w, h]: two strokes, each from there out to its end, so that dots begin evenly at both sides of it.
 * The first of them is `step` px from its middle at the least (then it has taken the place of one dot).
 */
export function partedAt(way, t, [w, h], step = 0) {
  const mid = wayAt(way, t);
  const out = [];
  for (const to of [0, 1]) {
    let at = t;
    let from = mid;
    let gone = 0;
    while (at !== to) {
      at = to ? Math.min(1, at + 0.004) : Math.max(0, at - 0.004);
      const p = wayAt(way, at);
      gone += Math.hypot(p[0] - from[0], p[1] - from[1]);
      from = p;
      if (gone >= step && (Math.abs(p[0] - mid[0]) > w || Math.abs(p[1] - mid[1]) > h)) break;
    }
    if (at !== to) out.push(wayPath([polar(way, at, at, at), polar(way, at, at, to), polar(way, at, to, to), polar(way, to, to, to)]));
  }
  return out.join(" ");
}
