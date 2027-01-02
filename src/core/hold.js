// What is in hand is made larger or smaller, turned and brought into line: the sums of it, the same for a card on a board, a
// photo on a paper and drawn lines (the owner, 25 December: "브러쉬로 그린거등등. 모든 그 크기나… 캔바처럼 뭔든").
//
// A pull is { k, r, ax, ay, dx, dy }: grown k times and turned r degrees about (ax, ay), then moved by (dx, dy).

const rad = (deg) => (deg * Math.PI) / 180;

/** (x, y) turned by `deg` about the origin (clockwise on a screen). */
export function spun(x, y, deg) {
  if (!deg) return [x, y];
  const c = Math.cos(rad(deg));
  const s = Math.sin(rad(deg));
  return [x * c - y * s, x * s + y * c];
}

/** Where a pull takes a point. */
export function pulled(x, y, { k = 1, r = 0, ax = 0, ay = 0, dx = 0, dy = 0 }) {
  const [a, b] = spun((x - ax) * k, (y - ay) * k, r);
  return [ax + a + dx, ay + b + dy];
}

/** An angle between -180 and 180. */
export const evenTurn = (deg) => ((((deg + 180) % 360) + 360) % 360) - 180;

/** A turn as it stays: near an upright, a lying or a slanting one it comes to just that. */
export function clickTurn(deg, near = 4) {
  const straight = Math.round(deg / 45) * 45;
  const at = evenTurn(Math.abs(deg - straight) <= near ? straight : deg);
  return at === -180 ? 180 : at;
}

/** The box a turned box takes: [x0, y0, x1, y1] of one turned about its own middle. */
export function boxTurned([x0, y0, x1, y1], deg) {
  if (!deg) return [x0, y0, x1, y1];
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  const c = Math.abs(Math.cos(rad(deg)));
  const s = Math.abs(Math.sin(rad(deg)));
  const w = ((x1 - x0) * c + (y1 - y0) * s) / 2;
  const h = ((x1 - x0) * s + (y1 - y0) * c) / 2;
  return [mx - w, my - h, mx + w, my + h];
}

const sides = (a, b) => [a, (a + b) / 2, b];

/**
 * How little a box has to go to be in line with one of the others, along each way: { dx, dy, v, h }. v: the upright line
 * they then share, [x, from, to]; h: the level one, [y, from, to]; null where nothing is within `near`. A box's sides and
 * its middle may meet another's sides or middle. xs, ys: which of its own may (0 first side, 1 middle, 2 last side).
 * The line runs along sides that are in line; where a middle is, only from the one thing to the other, never over them.
 */
export function lineUp(box, others, near, { xs = [0, 1, 2], ys = [0, 1, 2] } = {}) {
  const one = (mine, which, i) => {
    let best = null;
    for (const o of others) {
      const theirs = sides(o[i], o[i + 2]);
      for (const a of which) for (const b of theirs) {
        const by = b - mine[a];
        // (Of two as near, the line of a side before that of a middle.)
        if (Math.abs(by) <= near && (!best || Math.abs(by) < Math.abs(best.by) - 0.01)) best = { by, at: b };
      }
    }
    return best;
  };
  const x = one(sides(box[0], box[2]), xs, 0);
  const y = one(sides(box[1], box[3]), ys, 1);
  const dx = x?.by || 0;
  const dy = y?.by || 0;
  const now = [box[0] + dx, box[1] + dy, box[2] + dx, box[3] + dy];
  const along = (at, i) => {
    const on = others.filter((o) => sides(o[i], o[i + 2]).some((v) => Math.abs(v - at) < 0.5));
    const j = 1 - i;
    const from = Math.min(now[j], ...on.map((o) => o[j]));
    const to = Math.max(now[j + 2], ...on.map((o) => o[j + 2]));
    const side = (b) => Math.abs(b[i] - at) < 0.5 || Math.abs(b[i + 2] - at) < 0.5;
    if (side(now) && on.some(side)) return [at, from, to];
    // From it to the nearest of them, when they lie apart.
    const gaps = on.map((o) => (o[j] >= now[j + 2] ? [now[j + 2], o[j]] : o[j + 2] <= now[j] ? [o[j + 2], now[j]] : null)).filter(Boolean).sort((a, b) => a[1] - a[0] - (b[1] - b[0]));
    return gaps.length ? [at, ...gaps[0]] : [at, from, to];
  };
  return { dx, dy, v: x ? along(x.at, 0) : null, h: y ? along(y.at, 1) : null };
}

// ---- a photo of which only a part is seen ----------------------------------------------------------------

/** The part of a picture that is seen, in thousandths: [left, top, right, bottom]. */
export const WHOLE = [0, 0, 1000, 1000];
const LEAST_PART = 50;

export const cutOk = (v) => v === null || (Array.isArray(v) && v.length === 4 && v.every((n) => Number.isInteger(n) && n >= 0 && n <= 1000) &&
  v[2] - v[0] >= LEAST_PART && v[3] - v[1] >= LEAST_PART);

/** How high a photo stands for its width 1, what is cut away not counted. */
export function photoRise({ w, h }, cut = null) {
  const [l, t, r, b] = cut || WHOLE;
  return ((b - t) * (h || 1)) / ((r - l) * (w || 1));
}

/**
 * The part after its side or corner was pulled. x, y: which sides (-1 the left or upper, 1 the right or lower, 0 neither);
 * dx, dy: how far, in parts of the whole picture (1 = all its width). Never past the picture, never next to nothing.
 */
export function cutPulled(cut, x, y, dx, dy) {
  const now = [...(cut || WHOLE)];
  const held = (v, lo, hi) => Math.round(Math.max(lo, Math.min(hi, v)));
  if (x < 0) now[0] = held(now[0] + dx * 1000, 0, now[2] - LEAST_PART);
  if (x > 0) now[2] = held(now[2] + dx * 1000, now[0] + LEAST_PART, 1000);
  if (y < 0) now[1] = held(now[1] + dy * 1000, 0, now[3] - LEAST_PART);
  if (y > 0) now[3] = held(now[3] + dy * 1000, now[1] + LEAST_PART, 1000);
  return now;
}

/** The same window moved over the picture. */
export function cutMoved(cut, dx, dy) {
  const [l, t, r, b] = cut || WHOLE;
  const x = Math.round(Math.max(-l, Math.min(1000 - r, dx * 1000)));
  const y = Math.round(Math.max(-t, Math.min(1000 - b, dy * 1000)));
  return [l + x, t + y, r + x, b + y];
}

/**
 * How a picture w × h lies in a box of the shape `shape` (its width over its height) so that the part seen of it fills the box:
 * { size: [x, y], at: [x, y] }, both as a page's background takes them (in parts of the box, 1 = all of it).
 */
export function partIn(w, h, cut, shape) {
  const [l, t, r, b] = cut || WHOLE;
  const part = ((r - l) * w) / ((b - t) * h);
  // (Filled one way, its middle the other.)
  const W = shape >= part ? 1000 / (r - l) : ((1000 / (b - t)) * w) / h / shape;
  const H = shape >= part ? ((1000 / (r - l)) * h * shape) / w : 1000 / (b - t);
  const at = (from, to, of) => (of > 1.0001 ? Math.max(0, Math.min(1, (((from + to) / 2000) * of - 0.5) / (of - 1))) : 0);
  return { size: [W, H], at: [at(l, r, W), at(t, b, H)] };
}

export const isWhole = (cut) => !cut || cut.every((v, i) => v === WHOLE[i]);

export const turnOk = (v) => Number.isInteger(v) && v >= -1800 && v <= 1800;
/** How a photo is seen, to go with it wherever it is carried: { turn } (tenths of a degree) and { cut }, only what is not plain. */
export const shownOf = (o) => ({ ...(o?.turn && turnOk(o.turn) ? { turn: o.turn } : {}), ...(o?.cut && cutOk(o.cut) && !isWhole(o.cut) ? { cut: o.cut } : {}) });
