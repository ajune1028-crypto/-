// 문지르기 as numbers: a run of dabs blended in one picture held as premultiplied RGBA floats.
//
// The canvas way laid each dab with four canvas calls, one of them copying the patch out of the very
// picture it was drawing on. A phone's graphics chip draws in tiles, and every such read after a write
// made it finish the whole picture first: seconds a line, and a whiteboard holding a few smudges stood
// still each time its picture was made again (the owner, 11 December: "끊기고… 아예 안 되잖아").
// Here the region is read once, every dab is blended as numbers, and the region is written back once.
//
// Each dab: where the hand is, the picture gives way by the dab's share times its mask, and the patch
// from where the hand was fills that share. In premultiplied colour that is a straight blend,
// out = here + k (there − here), which carries see-through as well as colour (a finger in wet paint
// pulls colour into empty paper, and empty paper thins the colour it is pulled over).

/**
 * The soft round dab of radius r as a d × d mask (d = 2r): how much each pixel takes, from its centre's
 * distance out — 1 in the middle, 0.85 half way, nothing at the edge (the canvas way's radial fade).
 */
export function smudgeMask(r) {
  const d = r * 2;
  const mask = new Float32Array(d * d);
  for (let v = 0; v < d; v++) {
    for (let u = 0; u < d; u++) {
      const t = Math.hypot(u + 0.5 - r, v + 0.5 - r) / r;
      mask[v * d + u] = t <= 0.5 ? 1 - 0.3 * t : t < 1 ? 0.85 * (2 - 2 * t) : 0;
    }
  }
  return mask;
}

let patch = new Float32Array(0);

/**
 * Lays dabs on px, a w × h premultiplied RGBA picture (0..255 a channel). spots holds five numbers a dab:
 * [fromX, fromY, toX, toY, share, …], the top left corners of where the hand was and where it is, in the
 * picture's pixels. Each dab reads the picture as the dabs before it left it; beyond the picture is
 * empty paper (read as see-through, never written).
 */
export function smudgeDabs(px, w, h, mask, d, spots) {
  const size = d * d * 4;
  if (patch.length < size) patch = new Float32Array(size);
  for (let s = 0; s + 4 < spots.length; s += 5) {
    const fx = spots[s], fy = spots[s + 1], tx = spots[s + 2], ty = spots[s + 3], share = spots[s + 4];
    if (tx >= w || ty >= h || tx + d <= 0 || ty + d <= 0 || !(share > 0)) continue;
    // The patch where the hand was, as it stands now (copied first: the dab may lie over it).
    patch.fill(0, 0, size);
    const u0 = Math.max(0, -fx), u1 = Math.min(d, w - fx);
    for (let v = Math.max(0, -fy), v1 = Math.min(d, h - fy); v < v1; v++) {
      if (u1 > u0) patch.set(px.subarray(((fy + v) * w + fx + u0) * 4, ((fy + v) * w + fx + u1) * 4), (v * d + u0) * 4);
    }
    const x0 = Math.max(0, -tx), x1 = Math.min(d, w - tx);
    for (let v = Math.max(0, -ty), v1 = Math.min(d, h - ty); v < v1; v++) {
      let i = ((ty + v) * w + tx + x0) * 4;
      let j = (v * d + x0) * 4;
      for (let u = x0; u < x1; u++, i += 4, j += 4) {
        const k = share * mask[v * d + u];
        if (k === 0) continue;
        px[i] += k * (patch[j] - px[i]);
        px[i + 1] += k * (patch[j + 1] - px[i + 1]);
        px[i + 2] += k * (patch[j + 2] - px[i + 2]);
        px[i + 3] += k * (patch[j + 3] - px[i + 3]);
      }
    }
  }
}

/** Canvas bytes (colour not times alpha) to premultiplied numbers. */
export function premultiply(bytes, px) {
  for (let i = 0; i < bytes.length; i += 4) {
    const a = bytes[i + 3];
    const f = a / 255;
    px[i] = bytes[i] * f;
    px[i + 1] = bytes[i + 1] * f;
    px[i + 2] = bytes[i + 2] * f;
    px[i + 3] = a;
  }
}

/** Premultiplied numbers back to canvas bytes. */
export function unpremultiply(px, bytes) {
  for (let i = 0; i < bytes.length; i += 4) {
    const a = px[i + 3];
    if (a <= 0.5) {
      bytes[i] = bytes[i + 1] = bytes[i + 2] = bytes[i + 3] = 0;
      continue;
    }
    // (The clamped bytes round to the nearest themselves.)
    const f = 255 / a;
    bytes[i] = px[i] * f;
    bytes[i + 1] = px[i + 1] * f;
    bytes[i + 2] = px[i + 2] * f;
    bytes[i + 3] = a;
  }
}
