// Files kept on this device: recordings (and later photos). Stored in the
// browser's IndexedDB, which holds megabytes where localStorage holds little.
// Where IndexedDB is refused (some sandboxed frames, private windows), files
// live in memory until the page closes.
//
// A recording's own sound reaches friends through the room (ui/share-take.js);
// this store is only what this device keeps.

const STORE = "files";
// What the device keeps too is held in the page's memory only this far (32 MB): a page that held every
// recording it ever read grew until the phone stood still.
const MOST_BYTES = 32e6;

export function newBlobId() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return "b" + Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 20);
}

const weighs = ({ data }) => data.byteLength ?? data.size ?? 0;

/** The promise's answer, or `fallback` once `ms` have passed without one. */
function within(promise, ms, fallback) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      () => { clearTimeout(timer); resolve(fallback); },
    );
  });
}

const LOST = Symbol("lost");

export class BlobStore {
  /**
   * waitMs: how long to wait for the browser's database before going on without it. Some app
   * views (sandboxed frames) never answer at all, neither yes nor no, and whatever waited on them
   * stopped with them (the whiteboard's ▶ never played).
   */
  constructor(name = "hamkke-files", { waitMs = 2500, off = false, most = MOST_BYTES } = {}) {
    this.name = name;
    this.waitMs = waitMs;
    this.off = off;
    this.most = most;
    this.memory = new Map(); // id → record; the one used longest ago first
    this.saved = new Set(); // of those, the ones the device has taken as well: they may leave the memory
    this.opening = null;
  }

  db() {
    if (this.off) return Promise.resolve(null);
    if (!this.opening) {
      const open = new Promise((resolve) => {
        try {
          const req = indexedDB.open(this.name, 1);
          req.onupgradeneeded = () => req.result.createObjectStore(STORE);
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
      // Not answered in time: this page keeps its files in memory from now on.
      this.opening = within(open, this.waitMs, null);
    }
    return this.opening;
  }

  /**
   * One call to the device's store: run(files, done, lost) inside a transaction. An iPad lets go of a page's database while the app is away, and every call
   * after that fails for good ("Connection to Indexed Database server lost"): it is opened once more, and asked again.
   */
  async ask(mode, run, fallback, db = null) {
    for (let again = false; ; again = true) {
      const open = (!again && db) || (await this.db());
      if (!open) return fallback;
      const at = this.opening;
      const answer = await within(new Promise((resolve) => {
        const lost = () => resolve(LOST);
        try {
          const tx = open.transaction(STORE, mode);
          tx.onabort = lost;
          run(tx.objectStore(STORE), resolve, lost, tx);
        } catch {
          lost();
        }
      }), this.waitMs, fallback);
      if (answer !== LOST) return answer;
      if (again) return fallback;
      if (this.opening === at) this.opening = null;
    }
  }

  /** True when what is kept here outlasts this page (the device's database answers). */
  async lasting() {
    return !!(await this.db());
  }

  /** Keeps bytes under an id. Never throws and never waits long: memory always works. */
  async put(id, bytes, type = "application/octet-stream") {
    // (A film stays a file: a hundred megabytes of it are never read into the memory to be kept.)
    const whole = bytes instanceof ArrayBuffer || (globalThis.Blob && bytes instanceof Blob);
    const record = { type, data: whole ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
    this.remember(id, record, false);
    return this.ask("readwrite", (files, done, lost, tx) => {
      files.put(record, id);
      tx.oncomplete = () => {
        if (this.memory.get(id) === record) this.saved.add(id);
        this.letGo();
        done(true);
      };
      tx.onerror = () => (tx.error?.name === "QuotaExceededError" ? done(false) : lost());
      tx.onabort = tx.onerror;
    }, false);
  }

  /** Lets a file go, from the memory and from the device. */
  async delete(id) {
    this.memory.delete(id);
    this.saved.delete(id);
    await this.ask("readwrite", (files, done, lost, tx) => {
      files.delete(id);
      tx.oncomplete = () => done();
      tx.onerror = tx.onabort = lost;
    }, null);
  }

  /** Whether a file is kept here, told without reading it (a long take is tens of megabytes). */
  async has(id) {
    if (this.memory.has(id)) return true;
    return this.ask("readonly", (files, done, lost) => {
      const req = files.count(id);
      req.onsuccess = () => done(req.result > 0);
      req.onerror = lost;
    }, false);
  }

  /**
   * { type, data: ArrayBuffer } or null (also when the database does not answer in time). `openMs`: how
   * long to wait for the database to open, for whoever has another place to take the file from.
   */
  async get(id, openMs = this.waitMs) {
    const known = this.memory.get(id);
    if (known) return this.remember(id, known, this.saved.has(id));
    const db = openMs < this.waitMs ? await within(this.db(), openMs, null) : await this.db();
    if (!db) return null;
    return this.ask("readonly", (files, done, lost) => {
      const req = files.get(id);
      req.onsuccess = () => {
        if (req.result) this.remember(id, req.result, true);
        done(req.result || null);
      };
      req.onerror = lost;
    }, null, db);
  }

  /** Held in memory as the one used last; `saved` when the device has it too. */
  remember(id, record, saved) {
    this.memory.delete(id);
    this.memory.set(id, record);
    if (saved) this.saved.add(id);
    else this.saved.delete(id);
    this.letGo();
    return record;
  }

  /** What the device keeps leaves the memory again, the one used longest ago first, down to a little of it. */
  letGo() {
    const kept = [...this.memory].filter(([id]) => this.saved.has(id));
    let bytes = kept.reduce((n, [, record]) => n + weighs(record), 0);
    for (const [id, record] of kept) {
      if (bytes <= this.most) return;
      this.memory.delete(id);
      this.saved.delete(id);
      bytes -= weighs(record);
    }
  }
}
