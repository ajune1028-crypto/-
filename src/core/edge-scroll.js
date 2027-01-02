// A list that runs on while something is carried to its end (the owner, 5 December: "방을 꾹 눌러서 아래로
// 방을 하면 좀 많아 그 아래다가 놓을 수 있게끔"; and #221, the list going down with a finger at its edge).
// A finger in the band at either end of what is seen of the list moves it that way: nothing at the band's
// inner side, faster the nearer the end (the square of how far in), the fastest past the end. Just come
// into the band, it starts slowly (a finger passing by never throws the list). After react-beautiful-dnd's
// auto-scroller (Apache-2.0) and SortableJS's autoScroll (MIT), written anew.

export const EDGE = {
  /** How long the start is eased, in ms, after the finger came into a band. */
  easeMs: 320,
  /** The least share of the speed at the very start (so a finger held there is seen to work at once). */
  floor: 0.08,
  /** A band is never more than this share of what is seen of the list. */
  share: 0.2,
};

/**
 * How fast the list should run, in px a second, for a finger at `y` against the span of it that is seen
 * ({ top, bottom }, in the same px): above 0 down, below 0 up, 0 still. `band` (px) is how far from an
 * end the finger starts it, `max` the fastest; `since` (ms) how long the finger has been in a band, when
 * the start is to be eased.
 */
export function edgeSpeed(y, { top, bottom }, { band = 72, max = 900, since = Infinity } = {}) {
  const reach = Math.min(band, Math.max(0, (bottom - top) * EDGE.share));
  if (!(reach > 0)) return 0;
  let push = 0;
  if (y > bottom - reach) push = Math.min(1, (y - (bottom - reach)) / reach);
  else if (y < top + reach) push = -Math.min(1, (top + reach - y) / reach);
  if (!push) return 0;
  const ease = since >= EDGE.easeMs ? 1 : EDGE.floor + (1 - EDGE.floor) * (Math.max(0, since) / EDGE.easeMs) ** 2;
  return Math.sign(push) * max * push * push * ease;
}

/** How long a finger must have been at rest before the list goes under it, and how far it may tremble meanwhile. */
export const REST = { ms: 150, px: 5 };

/**
 * Whether a finger has come to rest: at(x, y, now) each time it is told, still(now) whether it has kept within a few px for
 * that long. Moving on it is at rest no more.
 */
export function restWatch({ ms, px } = REST) {
  let was = []; // [x, y, time] over the last while, the newest last
  return {
    at(x, y, now) {
      was.push([x, y, now]);
      // (Kept: what is in the last `ms`, and the one before it, where the finger was when they began.)
      while (was.length > 2 && now - was[1][2] >= ms) was.shift();
    },
    still(now) {
      if (!was.length || now - was[0][2] < ms) return false;
      while (was.length > 1 && now - was[1][2] >= ms) was.shift();
      const [x, y] = was[was.length - 1];
      return was.every(([a, b]) => Math.hypot(a - x, b - y) <= px);
    },
  };
}
