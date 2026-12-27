// A look that runs over the house, in numbers (ui/spread.js draws it): { x, y } where it set out, at when (ms), ms how long it takes, begin
// and end how far from there its front is then and at last (px).

const [X1, Y1, X2, Y2] = [0.3, 0.1, 0.4, 1];
const STEPS = 22;

const curve = (a, b, s) => ((1 - 3 * b + 3 * a) * s + 3 * b - 6 * a) * s * s + 3 * a * s;
/** How much of its way it has come after t (0–1) of its time. */
export function along(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 24; i++) {
    const s = (lo + hi) / 2;
    if (curve(X1, X2, s) < t) lo = s;
    else hi = s;
  }
  return curve(Y1, Y2, (lo + hi) / 2);
}

/** How far from where it set out its front is. */
export const frontAt = (w, now) => w.begin + (w.end - w.begin) * along((now - w.at) / w.ms);

/** How long after it set out (ms) its front is `far` px away. */
export function reachedAt(w, far) {
  if (far <= w.begin) return 0;
  if (far >= w.end) return w.ms;
  let [lo, hi] = [0, w.ms];
  for (let i = 0; i < 14; i++) {
    const t = (lo + hi) / 2;
    if (frontAt(w, w.at + t) < far) lo = t;
    else hi = t;
  }
  return (lo + hi) / 2;
}

/**
 * Its way in steps { size: of its whole, offset: when, 0–1 }, each larger than the last by as much: between two of them it may go
 * evenly, and what lies in it and is scaled back by as much still stays where it is.
 */
export function stepsOf(w) {
  return Array.from({ length: STEPS + 1 }, (_, k) => {
    const far = w.begin * (w.end / w.begin) ** (k / STEPS);
    return { size: far / w.end, offset: k === 0 ? 0 : k === STEPS ? 1 : reachedAt(w, far) / w.ms };
  });
}

/** Where and when a later one first touches the front of one that is still under way: { x, y, at }, or null. */
export function whereMet(first, later) {
  const d = Math.hypot(later.x - first.x, later.y - first.y);
  const [ux, uy] = d > 1 ? [(later.x - first.x) / d, (later.y - first.y) / d] : [0, -1];
  const inside = d < frontAt(first, later.at);
  for (let now = later.at; now <= Math.min(first.at + first.ms, later.at + later.ms); now += 8) {
    const far = frontAt(first, now);
    const own = frontAt(later, now);
    if (inside ? own + d >= far : own + far >= d) return { x: first.x + ux * far, y: first.y + uy * far, at: now };
  }
  return null;
}
