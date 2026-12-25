// A picture made piece by piece: which pieces, and which of them are new when it has only been pushed along.
// Boxes are [x, y, width, height] in whole dots of the picture.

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

/**
 * A w × h picture pushed by (dx, dy) whole dots: the strips it does not cover any more (none when it did not move,
 * all of it when it moved right out).
 */
export function freshStrips(w, h, dx, dy) {
  if (Math.abs(dx) >= w || Math.abs(dy) >= h) return [[0, 0, w, h]];
  const out = [];
  if (dy > 0) out.push([0, 0, w, dy]);
  if (dy < 0) out.push([0, h + dy, w, -dy]);
  const top = Math.max(0, dy);
  const rest = h - Math.abs(dy);
  if (dx > 0) out.push([0, top, dx, rest]);
  if (dx < 0) out.push([w + dx, top, -dx, rest]);
  return out;
}
