// One database of this device's browser (IndexedDB), which holds megabytes where localStorage holds little. What keeps things in it: recordings and photos
// (blobs.js), the rooms' records (kept-rooms.js). It may be refused (some sandboxed frames, private windows), never answer at all (some app views say neither
// yes nor no), or be let go of while the page is away (an iPad): whoever asks here gets an answer in every case.

/** The promise's answer, or `fallback` once `ms` have passed without one. */
export function within(promise, ms, fallback) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      () => { clearTimeout(timer); resolve(fallback); },
    );
  });
}

const LOST = Symbol("lost");

export class DeviceDb {
  /**
   * stores: the names of what is in it. waitMs: how long to wait for the browser's database before going on without it (whatever waited on one that never
   * answers stopped with it: the whiteboard's ▶ never played).
   */
  constructor(name, stores, { waitMs = 2500, off = false } = {}) {
    Object.assign(this, { name, stores, waitMs, off, opening: null });
  }

  db() {
    if (this.off) return Promise.resolve(null);
    if (!this.opening) {
      const open = new Promise((resolve) => {
        try {
          const req = indexedDB.open(this.name, 1);
          req.onupgradeneeded = () => { for (const s of this.stores) req.result.createObjectStore(s); };
          req.onsuccess = () => {
            const db = req.result;
            // (Shut from outside: opened again by whoever asks next.)
            db.onclose = () => { this.opening = null; };
            resolve(db);
          };
          req.onerror = () => resolve(null);
          req.onblocked = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
      // Not answered in time: this page goes on without it from now on.
      this.opening = within(open, this.waitMs, null);
    }
    return this.opening;
  }

  /**
   * One call to it: run(store(name), done, lost, tx) inside a transaction over all its stores. An iPad lets go of a page's database while the app is away, and
   * every call after that fails for good ("Connection to Indexed Database server lost"): it is opened once more, and asked again.
   */
  async ask(mode, run, fallback, db = null) {
    for (let again = false; ; again = true) {
      const open = (!again && db) || (await this.db());
      if (!open) return fallback;
      const at = this.opening;
      const answer = await within(new Promise((resolve) => {
        const lost = () => resolve(LOST);
        try {
          const tx = open.transaction(this.stores.length > 1 ? this.stores : this.stores[0], mode);
          tx.onabort = lost;
          run((name = this.stores[0]) => tx.objectStore(name), resolve, lost, tx);
        } catch {
          lost();
        }
      }), this.waitMs, fallback);
      if (answer !== LOST) return answer;
      if (again) return fallback;
      if (this.opening === at) this.opening = null;
    }
  }

  /** A change: answers true once the device has taken it, false when it is full. */
  change(run, fallback = false) {
    return this.ask("readwrite", (store, done, lost, tx) => {
      run(store);
      tx.oncomplete = () => done(true);
      tx.onerror = () => (tx.error?.name === "QuotaExceededError" ? done(false) : lost());
      tx.onabort = tx.onerror;
    }, fallback);
  }
}
