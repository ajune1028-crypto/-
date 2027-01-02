// Things that change place glide there instead of coming up somewhere else at once (the owner, 5
// December: "흐름이 더 자연스럽고 좋게"). A screen is often drawn again after a change (home's board when a
// room is put down, sized or pushed aside): measure where each thing stood before, draw, then play the
// step back from its new place to the old one out to nothing (FLIP). With 동작 줄이기 it simply stands
// there.

/**
 * The step from `now` back to `was` (both screen boxes): { dx, dy, sx, sy } to start from, or null when
 * nothing moved (or either box cannot be measured).
 */
export function flipOf(was, now) {
  if (!was || !now || !(now.width > 0) || !(now.height > 0) || !(was.width > 0) || !(was.height > 0)) return null;
  const dx = was.left - now.left;
  const dy = was.top - now.top;
  const sx = was.width / now.width;
  const sy = was.height / now.height;
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.005 && Math.abs(sy - 1) < 0.005) return null;
  return { dx, dy, sx, sy };
}

const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A settling spring's curve (a touch past, then home). */
export const GLIDE_EASE = "cubic-bezier(0.22, 1.08, 0.36, 1)";

/** `el` glides from the box `was` (where it stood before the screen was drawn again) to where it is now; move: it only moves, whatever its size was. */
export function glide(el, was, { ms = 340, move = false } = {}) {
  if (!el?.animate || still()) return null;
  const step = flipOf(was, el.getBoundingClientRect());
  if (!step) return null;
  if (move) step.sx = step.sy = 1;
  return el.animate([
    { transformOrigin: "0 0", transform: `translate(${step.dx}px, ${step.dy}px) scale(${step.sx}, ${step.sy})` },
    { transformOrigin: "0 0", transform: "none" },
  ], { duration: ms, easing: GLIDE_EASE });
}

/** Where each of `els` stands now, by `keyOf(el)`, to glide from after the next drawing. */
export function boxesOf(els, keyOf) {
  const boxes = new Map();
  for (const el of els) {
    const key = keyOf(el);
    if (key == null) continue;
    const r = el.getBoundingClientRect();
    boxes.set(key, { left: r.left, top: r.top, width: r.width, height: r.height });
  }
  return boxes;
}
