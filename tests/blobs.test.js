import test from "node:test";
import assert from "node:assert/strict";
import { BlobStore } from "../src/sync/blobs.js";

// Some app views (sandboxed frames) never answer indexedDB.open: no success, no error. A file
// store that waits for it forever stops whatever waits on it (the whiteboard's ▶ did).
test("a file store whose database never opens answers from memory after a short wait", async () => {
  const saved = globalThis.indexedDB;
  globalThis.indexedDB = { open: () => ({}) }; // a request that never fires
  try {
    const store = new BlobStore("never", { waitMs: 50 });
    const t0 = Date.now();
    assert.equal(await store.get("nope"), null);
    assert.ok(Date.now() - t0 < 1000, "it does not wait for ever");
    assert.equal(await store.put("a", new Uint8Array([1, 2, 3])), false, "not saved on the device");
    const kept = await store.get("a");
    assert.deepEqual([...new Uint8Array(kept.data)], [1, 2, 3], "but kept in memory while the page is open");
  } finally {
    if (saved === undefined) delete globalThis.indexedDB;
    else globalThis.indexedDB = saved;
  }
});

test("a read that never finishes gives up too", async () => {
  const saved = globalThis.indexedDB;
  const db = { transaction: () => ({ objectStore: () => ({ get: () => ({}) }) }) };
  globalThis.indexedDB = { open: () => { const req = { result: db }; setTimeout(() => req.onsuccess?.(), 0); return req; } };
  try {
    const store = new BlobStore("stuck", { waitMs: 50 });
    const t0 = Date.now();
    assert.equal(await store.get("x"), null);
    assert.ok(Date.now() - t0 < 1000);
  } finally {
    if (saved === undefined) delete globalThis.indexedDB;
    else globalThis.indexedDB = saved;
  }
});

/** A database that answers as a browser's does (each request a moment later), counting what is read whole. */
function fakeDatabase({ failPut = false } = {}) {
  const rows = new Map();
  const w = { rows, reads: 0, counts: 0 };
  const answer = (req, value) => { setTimeout(() => { req.result = value; req.onsuccess?.(); }, 0); return req; };
  const db = { transaction: () => {
    const tx = {};
    tx.objectStore = () => ({
      get: (id) => { w.reads++; return answer({}, rows.get(id)); },
      count: (id) => { w.counts++; return answer({}, rows.has(id) ? 1 : 0); },
      put: (record, id) => { if (!failPut) rows.set(id, record); setTimeout(() => (failPut ? tx.onabort?.() : tx.oncomplete?.()), 0); return {}; },
    });
    return tx;
  } };
  w.open = () => { const req = { result: db }; setTimeout(() => req.onsuccess?.(), 0); return req; };
  return w;
}
async function withDatabase(w, fn) {
  const saved = globalThis.indexedDB;
  globalThis.indexedDB = { open: w.open };
  try {
    await fn();
  } finally {
    if (saved === undefined) delete globalThis.indexedDB;
    else globalThis.indexedDB = saved;
  }
}

// A room asked for every recording's whole file only to know whether this device has it: a room of long
// takes read hundreds of megabytes on the way in, and the phone stood still.
test("whether a file is kept here is told without reading it", () => withDatabase(fakeDatabase(), async () => {
  const w = fakeDatabase();
  globalThis.indexedDB.open = w.open;
  w.rows.set("a", { type: "audio/wav", data: new ArrayBuffer(8) });
  const store = new BlobStore("has", { waitMs: 200 });
  assert.equal(await store.has("a"), true);
  assert.equal(await store.has("b"), false);
  assert.equal(w.reads, 0, "nothing was read");
  await store.put("b", new Uint8Array(4));
  assert.equal(await store.has("b"), true);
}));

test("a file store that never answers says 'not here' after its short wait, and 'here' for what this page holds", async () => {
  await withDatabase({ open: () => ({}) }, async () => {
    const store = new BlobStore("never", { waitMs: 40 });
    assert.equal(await store.has("a"), false);
    await store.put("a", new Uint8Array(4));
    assert.equal(await store.has("a"), true);
  });
});

test("what the device keeps is not all held in the page's memory as well: only a little, and whatever has no other place", async () => {
  const w = fakeDatabase();
  await withDatabase(w, async () => {
    const store = new BlobStore("lean", { waitMs: 200, most: 100 });
    for (let i = 0; i < 10; i++) await store.put("f" + i, new Uint8Array(40));
    const bytes = [...store.memory.values()].reduce((n, r) => n + r.data.byteLength, 0);
    assert.ok(bytes <= 100, "held: " + bytes);
    assert.equal((await store.get("f0")).data.byteLength, 40, "still read from the device");
    assert.ok([...store.memory.values()].reduce((n, r) => n + r.data.byteLength, 0) <= 100);
  });
  // A device that would not take them: this page is the only place they are.
  await withDatabase(fakeDatabase({ failPut: true }), async () => {
    const store = new BlobStore("full", { waitMs: 200, most: 100 });
    for (let i = 0; i < 10; i++) assert.equal(await store.put("f" + i, new Uint8Array(40)), false);
    for (let i = 0; i < 10; i++) assert.equal((await store.get("f" + i))?.data.byteLength, 40, "f" + i);
  });
});

test("a store the browser let go of while the page was away is opened again, and what was asked is answered", async () => {
  const saved = globalThis.indexedDB;
  const kept = new Map([["x", { type: "audio/wav", data: new ArrayBuffer(4) }]]);
  let opened = 0;
  const open = () => {
    opened++;
    const db = { gone: false, transaction() {
      // (As WebKit says it: the connection stands there and every call on it fails.)
      if (this.gone === "throws") throw new DOMException("lost", "InvalidStateError");
      const answer = (result) => { const req = {}; setTimeout(() => (this.gone ? req.onerror?.({}) : ((req.result = result), req.onsuccess?.({}))), 0); return req; };
      const tx = { objectStore: () => ({ get: (id) => answer(kept.get(id)), count: (id) => answer(kept.has(id) ? 1 : 0), put: (v, id) => { if (!db.gone) kept.set(id, v); setTimeout(() => (db.gone ? tx.onerror?.() : tx.oncomplete?.()), 0); } }) };
      return tx;
    } };
    open.last = db;
    const req = { result: db };
    setTimeout(() => req.onsuccess?.(), 0);
    return req;
  };
  globalThis.indexedDB = { open };
  try {
    const store = new BlobStore("lost", { waitMs: 400 });
    assert.equal(await store.has("x"), true);
    open.last.gone = true;
    assert.ok(await store.get("x"), "read after all");
    assert.equal(opened, 2);
    store.memory.clear();
    open.last.gone = "throws";
    assert.equal(await store.has("x"), true);
    open.last.gone = true;
    assert.equal(await store.put("y", new ArrayBuffer(2)), true);
    assert.ok(kept.has("y"));
    assert.equal(opened, 4);
  } finally {
    if (saved === undefined) delete globalThis.indexedDB;
    else globalThis.indexedDB = saved;
  }
});
