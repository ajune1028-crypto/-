// Whether this page is the one that is up now, and when to turn into the newer one (used by ui/newest.js).

const TRIED = "hamkke-turned";

/** ask() → which one is up; quiet() whether nothing is going on; turn() opens the page anew; kept a page's own storage. */
export function newest({ built, ask, quiet, turn, kept }) {
  let waiting = null; // a newer one is up, and its moment has not come
  return {
    async look() {
      if (!built) return;
      try {
        if (!waiting) {
          const up = String(await ask()).trim();
          if (!/^[a-z0-9]{3,40}$/.test(up) || up === built || kept.getItem(TRIED) === up) return;
          waiting = up;
        }
        if (!quiet()) return;
        kept.setItem(TRIED, waiting);
        waiting = null;
        turn();
      } catch {
        // Offline, or no storage: the next time it is opened.
      }
    },
  };
}
