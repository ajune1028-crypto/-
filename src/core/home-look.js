// How a room shows what it holds on my home, as I like it (the owner, 25 December: "사람에 따라서 쪼끔만 넣고 싶고 그런
// 정도가 다르니까 미리보기 크기도 설정", "내가 잘라서 하트 모양으로 보이고 싶게", "내가 올가미를 친 만큼"): how much of it, and
// in what shape it is cut out. Kept for each room on this device only, beside where it stands on the board.
//   { w, s: "page" | "circle" | "heart" | "star" | "cloud" | "cut", b, k, cut, off }
//   w: "door": the photo hung on it (kept beside, ui/preview-pic.js) instead of the room as it is now;
//   b: on the smallest room, how far its mark steps back from its page (0: the mark covers it, 100: no mark);
//   k: on a card, how large its page or piece is (30…100; up to 130 for all cards at once);
//   cut: what I drew round with a finger, x, y, x, y… in thousandths of the page PAGE_W × PAGE_H;
//   f: true, the shape fills its card and the day lies on it (가득); else it hangs in the card under its day;
//   off: true, its page is not shown at all; false, it is, even while 미리보기 is off for all.
// Only sums and paths, no screen (tests/home-look.test.js); ui/room-window.js draws with them.

export const SHAPES = ["page", "circle", "heart", "star", "cloud", "cut"];
/** The page a piece is cut from, in px: its words and pictures lie on it as on a card this large. */
export const PAGE_W = 320;
export const PAGE_H = 240;
const MAX_POINTS = 160; // of what was drawn round

/**
 * 미리보기 for every room at once, by its words (끄기 · 조금 · 보통 · 많이); a room's own numbers go before these. As it
 * comes, the smallest room is its page with no mark on it: what is on the page says what room it is, and the middle is its
 * house's (the owner, 25 December: "작은 거로 됐을 때는 가운데 저 표시 말고 그냥 집 표시를… 왜냐면 미리 보기로 나오니까… 동그라미 빼고
 * 그 자리에 집을"). With 미리보기 off, or nothing in it yet, the mark is all of it ("미리보기 없애면 그 아이콘이 나오고").
 */
export const OVERALL = { none: { off: true, b: 0, k: 0 }, some: { b: 26, k: 55 }, mid: { b: 100, k: 100 }, lots: { b: 100, k: 130 } };
export const overallOf = (setting) => (setting === false || setting === "none" ? "none" : setting === "some" || setting === "lots" ? setting : "mid");

const inside = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;

/** A look as it is kept, with only what is right in it; null when nothing of it is. */
export function validLook(v) {
  if (!v || typeof v !== "object") return null;
  const out = {};
  if (SHAPES.includes(v.s) && v.s !== "page") out.s = v.s;
  const loop = (c) => (Array.isArray(c) && c.length >= 8 && c.length <= MAX_POINTS * 2 && c.length % 2 === 0 && c.every((n) => inside(n, -50, 1050)) ? c.map(Math.round) : null);
  if (loop(v.cut)) out.cut = loop(v.cut);
  // What I drew round by hand stays, whatever it is cut in since (the owner, 26 December: "올가미는 옛날에 이 방에 해 놓은 게
  // 있으면 그거로 저장되어서 하트로 바꾸고 돌아와도 되게끔"); and which shape was laid where.
  if (loop(v.l)) out.l = loop(v.l);
  if (SHAPE_PATHS[v.t] && Array.isArray(v.at) && v.at.length === 3 && v.at.every((n) => inside(n, -400, 700))) Object.assign(out, { t: v.t, at: v.at.map((n) => Math.round(n)) });
  if (out.s === "cut" && !out.cut) delete out.s;
  if (inside(v.b, 0, 100)) out.b = Math.round(v.b);
  if (inside(v.k, 0, 100)) out.k = Math.round(v.k);
  if (v.w === "door") out.w = "door";
  if (v.f === true) out.f = true;
  if (typeof v.off === "boolean") out.off = v.off;
  return Object.keys(out).length ? out : null;
}

/** What to draw: the room's own look over 미리보기 for all. { w, s, b, k, cut, off }. */
export function lookOf(own, setting) {
  const all = OVERALL[overallOf(setting)];
  const mine = validLook(own) || {};
  // 끄기 is off for the rooms I dressed too; one dressed while it is off is seen all the same.
  const off = mine.off ?? !!all.off;
  const usual = all.off ? OVERALL.mid : all;
  // Cut out in a shape, what is in it is what is to be seen: no mark until I bring it back.
  const back = mine.s ? 100 : usual.b;
  return { w: mine.w || "page", s: mine.s || "page", b: mine.b ?? back, k: Math.max(30, mine.k ?? usual.k), f: !!mine.f, cut: mine.cut || null, off };
}

const n1 = (v) => String(Math.round(v * 10) / 10);

/** A closed path through points with its corners rounded off by r. */
function rounded(points, r) {
  const n = points.length;
  let d = "";
  for (let i = 0; i < n; i++) {
    const [x, y] = points[i];
    const toward = ([a, b]) => {
      const len = Math.hypot(a - x, b - y) || 1;
      const t = Math.min(r, len * 0.45) / len;
      return [x + (a - x) * t, y + (b - y) * t];
    };
    const from = toward(points[(i + n - 1) % n]);
    const to = toward(points[(i + 1) % n]);
    d += `${i ? "L" : "M"}${n1(from[0])} ${n1(from[1])}Q${n1(x)} ${n1(y)} ${n1(to[0])} ${n1(to[1])}`;
  }
  return d + "Z";
}

const STAR = Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5;
  const r = i % 2 ? 27 : 50;
  return [50 + r * Math.cos(a), 53 + r * Math.sin(a)];
});

/** The shapes to cut with, each in a square of 100. */
export const SHAPE_PATHS = {
  circle: "M50 2A48 48 0 1 1 50 98A48 48 0 1 1 50 2Z",
  heart: "M50 94C46.6 94 43.6 92.2 40.8 89.8C23.8 75.2 4 59.4 4 36.2C4 20.4 16 8 31 8C38.9 8 45.7 11.6 50 17.8C54.3 11.6 61.1 8 69 8C84 8 96 20.4 96 36.2C96 59.4 76.2 75.2 59.2 89.8C56.4 92.2 53.4 94 50 94Z",
  star: rounded(STAR, 9),
  cloud: "M26 84C12.5 84 3 74.6 3 62.6C3 52 10.6 43.4 21 41.6C22.6 27 34.6 16 49 16C60.4 16 70 22.6 74.6 32.6C87.4 33.2 97 43.8 97 57.4C97 72.2 86.4 84 72.6 84Z",
};

/** Where in each shape there is room for what it holds, in hundredths of its square: [x, y, wide, high]. */
export const SHAPE_ROOM = {
  circle: [16, 20, 68, 60],
  heart: [17, 22, 66, 42],
  star: [27, 38, 46, 40],
  cloud: [17, 43, 66, 36],
};

/** Where the mark rests on each shape, in hundredths of its square: on its edge, at the lower right. */
export const MARK_AT = { circle: [83, 83], heart: [77, 74], star: [74, 79], cloud: [87, 76] };
const PIECE = 0.9; // of the smallest room's square, the rest is the piece's rim
const r3 = (v) => Math.round(v * 1000) / 1000;

/**
 * The smallest room's mark: { size, x, y }, its size and how far its middle stands from its page's, in shares of the
 * page's width. Stepping back (b) it first only grows smaller in the middle, as the owner drew it; then, so that what is
 * behind it can be seen, it goes to the page's lower right corner, or to that side of the shape the page is cut in.
 */
export function beadOf({ s, b, cut }) {
  const size = Math.max(0, 100 - b) / 100;
  const t = Math.max(0, Math.min(1, (b - 48) / 16));
  const gone = t * t * (3 - 2 * t);
  let x = (1 - size) / 2 + 0.08;
  let y = x;
  if (s === "cut" && cut) {
    const box = boxOf(cut, PAGE_W, PAGE_H);
    const k = PIECE / Math.max(box.w, box.h);
    let far = -Infinity;
    for (let i = 0; i + 1 < cut.length; i += 2) {
      const px = (cut[i] * PAGE_W - box.x) / box.w - 0.5;
      const py = (cut[i + 1] * PAGE_H - box.y) / box.h - 0.5;
      if (px + py <= far) continue;
      far = px + py;
      x = px * box.w * k;
      y = py * box.h * k;
    }
  } else if (MARK_AT[s]) [x, y] = MARK_AT[s].map((v) => (v / 100 - 0.5) * PIECE);
  return { size: r3(size), x: r3(gone * x), y: r3(gone * y) };
}

/** What was drawn round with a finger (px on the page), made few enough and round enough to keep: thousandths. */
export function cutFrom(points) {
  const pts = points.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (pts.length < 4) return null;
  // Even steps along the line, so its curve does not swing where the finger slowed.
  const lens = [0];
  const ring = [...pts, pts[0]];
  for (let i = 1; i < ring.length; i++) lens.push(lens[i - 1] + Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]));
  const total = lens.at(-1);
  const box = boxOf(pts.flat());
  if (total < 60 || box.w < 16 || box.h < 16) return null; // a touch, not a loop
  const n = Math.max(12, Math.min(90, Math.round(total / 9)));
  const out = [];
  let i = 1;
  for (let k = 0; k < n; k++) {
    const at = (k * total) / n;
    while (i < lens.length - 1 && lens[i] < at) i++;
    const t = (at - lens[i - 1]) / Math.max(1e-6, lens[i] - lens[i - 1]);
    const x = ring[i - 1][0] + (ring[i][0] - ring[i - 1][0]) * t;
    const y = ring[i - 1][1] + (ring[i][1] - ring[i - 1][1]) * t;
    out.push(Math.round((x / PAGE_W) * 1000), Math.round((y / PAGE_H) * 1000));
  }
  return out.map((v) => Math.max(0, Math.min(1000, v)));
}

function boxOf(flat, sx = 1, sy = 1) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i + 1 < flat.length; i += 2) {
    x0 = Math.min(x0, flat[i] * sx);
    x1 = Math.max(x1, flat[i] * sx);
    y0 = Math.min(y0, flat[i + 1] * sy);
    y1 = Math.max(y1, flat[i + 1] * sy);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** A cut in px of the page: { d: its outline (a smooth closed path), x, y, w, h: the box round it }. */
export function cutPath(cut) {
  const pts = [];
  for (let i = 0; i + 1 < cut.length; i += 2) pts.push([(cut[i] * PAGE_W) / 1000, (cut[i + 1] * PAGE_H) / 1000]);
  const n = pts.length;
  let d = `M${n1(pts[0][0])} ${n1(pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i + n - 1) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    d += `C${n1(p1[0] + (p2[0] - p0[0]) / 6)} ${n1(p1[1] + (p2[1] - p0[1]) / 6)} ${n1(p2[0] - (p3[0] - p1[0]) / 6)} ${n1(p2[1] - (p3[1] - p1[1]) / 6)} ${n1(p2[0])} ${n1(p2[1])}`;
  }
  return { d: d + "Z", ...boxOf(cut, PAGE_W / 1000, PAGE_H / 1000) };
}

/** How large a piece `w` × `h` (only its shape counts) stands on a place wide × high, `k` of a hundred: { width, height }. */
export function pieceSize(w, h, wide, high, k = 100) {
  const s = Math.max(0, Math.min(wide / w, high / h) * (k / 100));
  return { width: w * s, height: h * s };
}

/* A room cut in a shape, larger than one cell. Its shape is the room's face (the owner, 26 December: "하트가 원래 이 크기였는데 더
   키우니까 하트가 작아지면서… 통일성이 안 돼"): so the shape takes its place first, as large as the room lets it be, and what is said
   of the room stands where the shape leaves it free - a heart its two lower corners, a circle all four. The day is the
   page's, so it stands on the shape, where that is wide enough for it; what it holds under that. All of it from the outline
   alone, so what I drew round by hand is no different. points: a closed outline, [[x, y]…]. */

const bounds = (points) => {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
};

/** How far the outline goes to both sides of x = mid at the height y: [left, right], or null where mid is outside it. */
export function chordAt(points, y, mid) {
  const xs = [];
  points.forEach(([x1, y1], i) => {
    const [x2, y2] = points[(i + 1) % points.length];
    if ((y1 <= y) !== (y2 <= y)) xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
  });
  xs.sort((a, b) => a - b);
  for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i] <= mid && xs[i + 1] >= mid) return [xs[i], xs[i + 1]];
  return null;
}

/**
 * The largest the shape can be in the room, and where: box { x, y, w, h } the inside of it, clear: what may not be covered
 * [{ x, y, w, h }], gap: how far it keeps from them, k: how much of that I want of it (30…100). A point p of the outline then
 * lies at { x + p.x * s, y + p.y * s }. It stands in the middle, or as near to it as what is said of the room lets it; and as the
 * room is drawn larger or smaller it changes with it without a jump.
 */
export function seatShape(points, box, clear = [], { gap = 3, k = 100 } = {}) {
  const b = bounds(points);
  const most = Math.min(box.w / b.w, box.h / b.h);
  const free = (s, dx, dy) => !clear.some((r) => {
    const [l, t, rr, bb] = [(r.x - gap - dx) / s, (r.y - gap - dy) / s, (r.x + r.w + gap - dx) / s, (r.y + r.h + gap - dy) / s];
    return points.some(([x, y]) => x > l && x < rr && y > t && y < bb) || !!chordAt(points, (t + bb) / 2, (l + rr) / 2);
  });
  /** Where it can stand at this size: the free place nearest to the middle, or null. */
  const place = (s) => {
    const dx = box.x + (box.w - b.w * s) / 2 - b.x * s;
    const over = box.h - b.h * s;
    const at = (share) => box.y + over * share - b.y * s;
    if (free(s, dx, at(0.5))) return { s, x: dx, y: at(0.5) };
    for (let off = 0.05; off <= 0.501; off += 0.05) {
      for (const way of [-1, 1]) {
        if (!free(s, dx, at(0.5 + way * off))) continue;
        let [no, yes] = [off - 0.05, off];
        for (let i = 0; i < 5; i++) { const m = (no + yes) / 2; if (free(s, dx, at(0.5 + way * m))) yes = m; else no = m; }
        return { s, x: dx, y: at(0.5 + way * yes) };
      }
    }
    return null;
  };
  let best = place(most);
  let [no, yes] = [1, 0.25];
  if (!best) {
    best = place(most * yes) || { s: most * yes, x: box.x + (box.w - b.w * most * yes) / 2 - b.x * most * yes, y: box.y + (box.h - b.h * most * yes) / 2 - b.y * most * yes };
    for (let i = 0; i < 9; i++) {
      const m = (no + yes) / 2;
      const here = place(most * m);
      if (here) { best = here; yes = m; } else no = m;
    }
  }
  return k < 100 ? shrunk(points, best, k / 100) : best;
}
/** The same place, that much smaller, about its own middle. */
function shrunk(points, at, k) {
  const b = bounds(points);
  const [cx, cy] = [b.x + b.w / 2, b.y + b.h / 2];
  return { s: at.s * k, x: at.x + cx * at.s * (1 - k), y: at.y + cy * at.s * (1 - k) };
}

/**
 * Where a line of words `wide` and `high` stands in the outline: as high in it as it is wide enough, in its upper `down` part.
 * { y (its top), x, w (how far the outline lets it go) }, or null when it is nowhere wide enough.
 */
export function lineIn(points, wide, high, { down = 0.5, side = 3 } = {}) {
  const b = bounds(points);
  const mid = b.x + b.w / 2;
  for (let y = b.y + high * 0.2; y + high <= b.y + b.h * down + high / 2; y += Math.max(0.5, b.h / 60)) {
    const at = [y, y + high / 2, y + high].map((v) => chordAt(points, v, mid));
    if (at.some((c) => !c)) continue;
    const half = Math.min(...at.map(([l, r]) => Math.min(mid - l, r - mid))) - side;
    if (half * 2 >= wide) return { y, x: mid - half, w: half * 2 };
  }
  return null;
}

/** The largest upright place in the outline under `top`, in the middle: { x, y, w, h }. */
export function placeUnder(points, top) {
  const b = bounds(points);
  const mid = b.x + b.w / 2;
  let best = { x: mid, y: top, w: 0, h: 0 };
  let half = Infinity;
  const step = b.h / 50;
  for (let y = top; y < b.y + b.h; y += step) {
    const c = chordAt(points, y, mid);
    if (!c) break;
    half = Math.min(half, mid - c[0], c[1] - mid);
    const [w, h] = [2 * half * 0.92, y - top];
    // (Neither a slip nor a strip: what is held is seen best in a place about as high as wide.)
    if (Math.min(w, h * 1.5) * Math.min(h, w) > Math.min(best.w, best.h * 1.5) * Math.min(best.h, best.w)) best = { x: mid - w / 2, y: top, w, h };
  }
  return best;
}
