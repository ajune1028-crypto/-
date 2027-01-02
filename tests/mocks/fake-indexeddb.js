// As much of a browser's IndexedDB as sync/device-db.js and what keeps things in it ask of it. Each request is answered a moment later, in the order asked.
const copy = (v) => structuredClone(v);
export class FakeRange { constructor(lo, hi) { Object.assign(this, { lo, hi }); } holds(k) { return k >= this.lo && k <= this.hi; } static bound(lo, hi) { return new FakeRange(lo, hi); } }

/** Returns { indexedDB, IDBKeyRange, dbs (name → store → Map), full: writes are refused }. */
export function fakeIndexedDb() {
  const dbs = new Map();
  const fake = { dbs, full: false, opened: 0 };
  fake.IDBKeyRange = FakeRange;
  fake.indexedDB = { open(name) {
    fake.opened++;
    const fresh = !dbs.has(name);
    if (fresh) dbs.set(name, new Map());
    const stores = dbs.get(name);
    const db = {
      createObjectStore: (s) => stores.set(s, new Map()),
      transaction(names) {
        const tx = { error: null };
        const todo = [];
        const ask = (answer) => { const req = {}; todo.push(() => { req.result = answer(); req.onsuccess?.({}); }); return req; };
        const step = () => {
          const next = todo.shift();
          if (next) { next(); return void setTimeout(step, 0); }
          if (tx.writes && fake.full) { tx.error = { name: "QuotaExceededError" }; return void tx.onerror?.({}); }
          tx.oncomplete?.({});
        };
        setTimeout(step, 0);
        tx.objectStore = (s) => {
          if (![names].flat().includes(s)) throw new Error("no such store in this transaction: " + s);
          const held = stores.get(s);
          const keys = (range) => [...held.keys()].filter((k) => !range || range.holds(k)).sort();
          return {
            get: (k) => ask(() => copy(held.get(k))),
            count: (k) => ask(() => (held.has(k) ? 1 : 0)),
            getAll: (range) => ask(() => keys(range).map((k) => copy(held.get(k)))),
            getAllKeys: (range) => ask(() => keys(range)),
            put: (v, k) => { tx.writes = true; const made = copy(v); return ask(() => void (fake.full || held.set(k, made))); },
            delete: (k) => { tx.writes = true; return ask(() => { for (const key of k instanceof FakeRange ? keys(k) : [k]) held.delete(key); }); },
          };
        };
        return tx;
      },
    };
    const req = { result: db };
    setTimeout(() => { if (fresh) req.onupgradeneeded?.(); req.onsuccess?.(); }, 0);
    return req;
  } };
  return fake;
}
