// A take being sung, written down on this device as it goes (the owner, 26 December: "버그로서 다 사라지고 막 그런 거 있는지").
// It used to be in the page's memory alone until it was stopped: a call, a dark screen or a closed app took all of it.
// Now every second of it goes to the device's own store; the next time the app opens, one that was never kept is
// put together again (ui/save-live.js). An ordinary stop clears it away a moment later, once it is kept as itself.
//
//   liveTakes (small store)  [{ id, rate, n, beat, ended, where }]   which there are, and when each last grew
//   live:<id>:<i> (blobs)    second i of it, 16-bit samples

const LIST = "liveTakes";
const ALIVE_MS = 10000; // one that grew within this is still being sung, perhaps in another window
const KEEP_MS = 15000; // after an ordinary stop, for the moment it takes to be kept as itself
const SHORT_S = 0.5;

const list = (store) => store.get(LIST, []) || [];
const pieceKey = (id, i) => `live:${id}:${i}`;

export async function dropTake({ store, blobs }, id) {
  const entry = list(store).find((e) => e.id === id);
  store.set(LIST, list(store).filter((e) => e.id !== id));
  for (let i = 0; entry && i < entry.n; i++) await Promise.resolve(blobs.delete?.(pieceKey(id, i))).catch(() => {});
}

/** begin(rate, where) → { push(samples), discard(), end(), written() }; nothing here ever throws into the singing. */
export function liveTakes(place, { clock = () => Date.now(), keepMs = KEEP_MS } = {}) {
  const { store, blobs } = place;
  return {
    begin(rate, where = null) {
      let id = null;
      let n = 0;
      let buffer = new Int16Array(rate);
      let filled = 0;
      let work = Promise.resolve();
      const open = () => {
        id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        n = 0;
        filled = 0;
      };
      const note = (more = {}) => {
        const others = list(store).filter((e) => e.id !== id);
        store.set(LIST, [...others, { id, rate, n, beat: clock(), ended: false, where, ...more }]);
      };
      const write = () => {
        if (!filled) return;
        const mine = id;
        const i = n++;
        const piece = buffer.slice(0, filled);
        filled = 0;
        work = work.then(async () => {
          await blobs.put(pieceKey(mine, i), new Uint8Array(piece.buffer), "audio/pcm");
          if (mine === id) note({ n: i + 1 });
        }).catch((err) => console.warn(err));
      };
      open();
      return {
        push(samples) {
          for (let k = 0; k < samples.length; k++) {
            buffer[filled++] = Math.max(-32768, Math.min(32767, Math.round(samples[k] * 32767)));
            if (filled === buffer.length) write();
          }
        },
        /** What came before does not belong to it (the count-in). */
        discard() {
          const old = id;
          work = work.then(() => dropTake(place, old));
          open();
        },
        /** Stopped as it should be: kept a moment more, then cleared away. */
        end() {
          const mine = id;
          write();
          work = work.then(() => {
            const had = list(store).find((e) => e.id === mine);
            if (had) store.set(LIST, list(store).map((e) => (e.id === mine ? { ...e, ended: true, beat: clock() } : e)));
          });
          if (keepMs > 0) {
            setTimeout(() => dropTake(place, mine), keepMs)?.unref?.();
            return work;
          }
          return (work = work.then(() => dropTake(place, mine)));
        },
        written: () => work,
      };
    },
  };
}

/** Takes that were never kept, put together again: [{ id, samples, rate, where, at }]. */
export async function unfinishedTakes(place, now = Date.now()) {
  const { store, blobs } = place;
  const out = [];
  for (const e of list(store)) {
    if (!e || typeof e.id !== "string" || now - e.beat < ALIVE_MS) continue;
    // Stopped in the ordinary way and kept as itself just after: nothing was lost.
    const kept = e.ended && (store.get("reference-sounds", []) || []).some((s) => s.at >= e.beat - 1000 && s.at < e.beat + KEEP_MS + ALIVE_MS);
    const pieces = [];
    for (let i = 0; !kept && i < e.n; i++) {
      const piece = await Promise.resolve(blobs.get(pieceKey(e.id, i))).catch(() => null);
      if (piece?.data) pieces.push(new Int16Array(piece.data));
    }
    const length = pieces.reduce((n, p) => n + p.length, 0);
    if (length < SHORT_S * e.rate) {
      await dropTake(place, e.id);
      continue;
    }
    const samples = new Float32Array(length);
    let at = 0;
    for (const p of pieces) for (let k = 0; k < p.length; k++) samples[at++] = p[k] / 32767;
    out.push({ id: e.id, samples, rate: e.rate, where: e.where || null, at: e.beat });
  }
  return out;
}
