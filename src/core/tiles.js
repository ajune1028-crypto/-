// A picture made piece by piece. Boxes are [x, y, width, height] in whole dots of the picture.
//
// A board's drawing is kept as a map is (ui/ink.js): pieces of one size, fixed to the board itself and not to the screen. The board's own corner
// lies at (e, f) in the picture, in whole dots; piece [i, j] is the one from (i × side, j × side) of the board. Pushed along, every piece there is
// goes on being right, and only those that come into sight are to be made.

/** The areas cut into pieces no larger than `side` × `side`, those nearest the picture's middle first. */
export function cutPieces(areas, side, middle = null) {
  const out = [];
  for (const [x, y, w, h] of areas) {
    if (!(w > 0 && h > 0)) continue;
    const nx = Math.ceil(w / side);
    const ny = Math.ceil(h / side);
    for (let j = 0; j < ny; j++) {
      const y0 = Math.round((h * j) / ny);
      const y1 = Math.round((h * (j + 1)) / ny);
      for (let i = 0; i < nx; i++) {
        const x0 = Math.round((w * i) / nx);
        const x1 = Math.round((w * (i + 1)) / nx);
        out.push([x + x0, y + y0, x1 - x0, y1 - y0]);
      }
    }
  }
  if (!middle) return out;
  const far = ([x, y, w, h]) => Math.hypot(x + w / 2 - middle[0], y + h / 2 - middle[1]);
  return out.sort((a, b) => far(a) - far(b));
}

/** The pieces a w × h picture shows, [i, j] each, nearest its middle first; `ring`: and so many more all round it. */
export function piecesIn(e, f, w, h, side, ring = 0) {
  const out = [];
  for (let j = Math.floor(-f / side) - ring; j < Math.ceil((h - f) / side) + ring; j++) {
    for (let i = Math.floor(-e / side) - ring; i < Math.ceil((w - e) / side) + ring; i++) out.push([i, j]);
  }
  const far = ([i, j]) => Math.hypot((i + 0.5) * side + e - w / 2, (j + 0.5) * side + f - h / 2);
  return out.sort((a, b) => far(a) - far(b));
}

/** What is seen of a piece, in the picture; null when nothing is. */
export function pieceSeen([i, j], e, f, w, h, side) {
  const x = Math.max(0, i * side + e);
  const y = Math.max(0, j * side + f);
  const r = Math.min(w, (i + 1) * side + e);
  const b = Math.min(h, (j + 1) * side + f);
  return r > x && b > y ? [x, y, r - x, b - y] : null;
}

/** Whether all that is seen of a piece with the board's corner at `to` [e, f] was seen with it at `from`. */
export function seenBefore(piece, from, to, w, h, side) {
  const now = pieceSeen(piece, ...to, w, h, side);
  const then = pieceSeen(piece, ...from, w, h, side);
  if (!now || !then) return false;
  const [x, y] = [now[0] - to[0], now[1] - to[1]];
  const [u, v] = [then[0] - from[0], then[1] - from[1]];
  return x >= u && y >= v && x + now[2] <= u + then[2] && y + now[3] <= v + then[3];
}

/**
 * A box [x0, y0, x1, y1] with all that carries colour into it or out of it (문지르기: where each of them reaches), and into that again: what is painted
 * again together when something in it changes.
 */
export function takenIn(box, carriers) {
  let [x0, y0, x1, y1] = box;
  for (let grew = true; grew; ) {
    grew = false;
    for (const [a, b, c, d] of carriers) {
      if (a >= x1 || c <= x0 || b >= y1 || d <= y0 || (a >= x0 && b >= y0 && c <= x1 && d <= y1)) continue;
      x0 = Math.min(x0, a);
      y0 = Math.min(y0, b);
      x1 = Math.max(x1, c);
      y1 = Math.max(y1, d);
      grew = true;
    }
  }
  return [x0, y0, x1, y1];
}

/** The pieces to be made as one for the sake of [i, j]: [i0, j0, i1, j1] (the last not among them). carriers: as for takenIn, in dots of the board. */
export function oneMaking([i, j], carriers, side) {
  let at = [i, j, i + 1, j + 1];
  for (;;) {
    const [x0, y0, x1, y1] = takenIn(at.map((v) => v * side), carriers);
    const to = [Math.floor(x0 / side), Math.floor(y0 / side), Math.ceil(x1 / side), Math.ceil(y1 / side)].map((v) => v + 0); // (never -0)
    if (to.join() === at.join()) return at;
    at = to;
  }
}
