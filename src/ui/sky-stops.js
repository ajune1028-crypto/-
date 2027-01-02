// Where home's line comes to rest once it is let go, in px and the same on every screen, phone or pad (the owner, 27 December: "창이
// 얼마만큼 해야지 닫히고 얼마만큼 하면 고정되고… 거기서 더 아래로 내려갈 수는 없게", "일정한 거리를 유지하게 해야 돼").

export const FOOT = 30; // px left under it at its lowest: further down a phone's own gestures begin
const SHUT = 48; // let go this near its beginning it is shut
const NEAR = 26; // and this near the height it opens to, or its lowest, it goes there
export const THROWN = 0.3; // px/ms: let go faster than this it was thrown (put down where it is wanted, a finger hardly moves)

/**
 * h: how far down it is; v: how fast it went, px/ms, down is more; first: where it opens to by itself; most: its lowest; shut: its
 * beginning; drawing: it is being drawn out from there. Returns { gone: true } or { to, own? } (own: as tall as what is in it).
 */
export function letGoAt({ h, v, first, most, shut, drawing = false }) {
  if (v < -THROWN) return { gone: true };
  if (v > THROWN) return h < first - 10 || first > most - 20 ? { to: first, own: true } : { to: most };
  if (h < shut + (drawing ? 34 : SHUT)) return { gone: true };
  if (Math.abs(h - first) < NEAR || (drawing && h < first)) return { to: first, own: true };
  return { to: h > most - NEAR ? most : h };
}
