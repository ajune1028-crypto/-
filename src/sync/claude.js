// Transport for the trial page that runs inside Claude.
//
// The page offers a shared document store and a live channel. Ops are written
// to the store (the lasting record) and also sent over the live channel (fast,
// but unstored and allowed to drop). Whatever the live channel misses arrives
// through the store's snapshots.

import { Emitter } from "./transport.js";
import { FileRoad } from "./file-road.js";

const MAX_CHUNK_OPS = 200;
const MAX_CHUNK_CHARS = 48000;
const MAX_LIVE_BYTES = 3500;
const LIVE_ENVELOPE = 80;
const MAX_LIVE_BURST = 20;
const OFFLINE_AFTER_MS = 2500;
const JOIN_TIMEOUT_MS = 5000;
const PIECE_TIMEOUT_MS = 45000; // a file's piece is big and a phone's way up is narrow
const SHELF_TIMEOUT_MS = 6 * 60 * 1000; // twenty megabytes over a slow line

const encoder = new TextEncoder();
const byteLength = (text) => encoder.encode(text).length;
const randomKey = () => Math.random().toString(36).slice(2, 10).padEnd(8, "0");
const describe = (err) => String(err?.code || "") + (err?.message ? " " + err.message : "") || String(err);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs one store call with a time limit. The store may never answer in some
 * views; a call that waits forever would leave a button dead with no reason.
 * `fn` may also throw at once (the path builders do for a malformed path).
 */
function bounded(fn, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject({ code: "timeout", message: "no answer in " + ms + " ms" }), ms);
    Promise.resolve().then(fn).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/** Resolves with the value, or null when it rejects or takes too long. */
function settle(promise, ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value ?? null);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

/**
 * The page's own shelf for large files (`assets`: films; one may weigh 20 MiB). The store of the records holds a hundred
 * megabytes in all, words and recordings of every room with it: a few films would fill it. A film stands on the shelf
 * under an id and plays from its address as it comes.
 */
function shelfOf(assets) {
  return {
    most: 20_000_000,
    put: async (blob) => {
      for (let attempt = 0; ; attempt++) {
        try {
          return (await bounded(() => assets.upload(blob, { type: blob.type }), SHELF_TIMEOUT_MS)).id;
        } catch (err) {
          if (attempt > 0 || !["store_unavailable", "rate_limited"].includes(err?.code)) throw err;
          await new Promise((go) => setTimeout(go, 1500));
        }
      }
    },
  };
}

export class ClaudeTransport {
  /**
   * Null when this view has no store: the caller falls back to another transport.
   * Only the store is waited for. The live channel joins whenever it answers,
   * so a view where it never does is not held up.
   */
  static async connect(claude, { timeoutMs = 10000, coalesceMs = 250, firstSnapshotMs = 10000, callTimeoutMs = 8000, retryMs = 300, kept = null, log = () => {} } = {}) {
    const started = Date.now();
    const took = () => Date.now() - started + " ms";
    const use = (name) => {
      try {
        return settle(claude.use(name), timeoutMs);
      } catch {
        return Promise.resolve(null);
      }
    };
    const liveAnswer = use("room");
    const personAnswer = use("user");
    const shelfAnswer = use("assets");
    const db = await use("db");
    log((db ? "db ok " : "db none ") + took());
    if (!db) return null;
    const transport = new ClaudeTransport(db, null, { coalesceMs, firstSnapshotMs, callTimeoutMs, retryMs, kept, log });
    transport.person = personAnswer;
    transport.shelfAnswer = shelfAnswer.then((assets) => (assets ? shelfOf(assets) : null));
    liveAnswer.then((live) => {
      log((live ? "live ok " : "live none ") + took());
      transport.setLive(live);
    });
    return transport;
  }

  constructor(db, live, { coalesceMs, firstSnapshotMs, callTimeoutMs = 8000, retryMs = 300, kept = null, log = () => {} }) {
    this.db = db;
    this.live = live;
    this.person = null; // a promise of the page's `user` answer
    this.shelfAnswer = Promise.resolve(null); // a promise of the page's shelf for large files, where whoever is here may put some
    this.coalesceMs = coalesceMs;
    this.firstSnapshotMs = firstSnapshotMs;
    this.callTimeoutMs = callTimeoutMs;
    this.retryMs = retryMs;
    this.kept = kept; // what this device knows of its rooms (sync/kept-rooms.js), if it keeps any
    this.log = log;
    this.channels = new Set();
    this.lastError = null;
    this.readOnly = false;
    this.full = false;
    // The files' own road (sync/file-road.js), beside the rooms' records.
    const at = (name, i) => db.doc("files/" + name + (i === null ? "" : "/parts/" + i));
    this.files = new FileRoad({
      write: async (name, i, body) => {
        try {
          await bounded(() => at(name, i).set(body), PIECE_TIMEOUT_MS);
          this.full = false;
        } catch (err) {
          this.lastError = "file: " + describe(err);
          if (err?.code === "quota_exceeded") this.full = true;
          throw err;
        }
      },
      read: async (name, i) => {
        const snap = await bounded(() => at(name, i).get(), PIECE_TIMEOUT_MS);
        return snap.exists ? snap.data() : null;
      },
    });
  }

  /** Where a film on the shelf plays from, for everyone who may open the page. */
  shelfUrl(id) {
    return "/_blob/" + id;
  }

  setLive(live) {
    this.live = live;
    if (live) for (const channel of this.channels) channel.joinLive();
  }

  /** The opaque id of whoever is signed in here, or null (the page does not tell). */
  async whoAmI() {
    const user = await this.person;
    if (!user || typeof user.id !== "function") return null;
    const id = await bounded(() => user.id(), this.callTimeoutMs);
    return typeof id === "string" && id ? id : null;
  }

  /** The person's own private place (`data/users/<id>`: only they can read it), where the code of their home is kept. */
  myKey(id) {
    const doc = () => this.db.collection("data/users/" + id).doc("home");
    return {
      read: async () => {
        const snap = await this.call("my key", () => doc().get());
        // Not there as far as this device remembers is not the same as not there: nothing is written over on that.
        if (!snap.exists && snap.metadata?.fromCache) throw new Error("not known");
        return snap.exists ? snap.data() : null;
      },
      write: (body) => this.call("my key", () => doc().set(body)),
    };
  }

  /** One store call outside a room's log: time-limited, and tried once more on "unavailable". */
  async call(label, fn) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await bounded(fn, this.callTimeoutMs);
      } catch (err) {
        if (err?.code === "unavailable" && attempt === 0) {
          await sleep(this.retryMs * (1 + Math.random()));
          continue;
        }
        this.lastError = label + ": " + describe(err);
        this.log(this.lastError);
        throw err;
      }
    }
  }

  async createRoom({ id, kind, name }) {
    await this.call("create", () => this.db.doc("rooms/" + id).set({ id, kind, name, at: Date.now() }));
  }

  /** Best effort: takes back a room whose creation could not be finished. */
  async dropRoom(id) {
    try {
      await bounded(() => this.db.doc("rooms/" + id).delete(), this.callTimeoutMs);
    } catch {
      // Nothing to do: the room simply stays listed.
    }
  }

  async listRooms() {
    const snap = await this.call("list", () => this.db.collection("rooms").get());
    return snap.docs
      .map((doc) => doc.data())
      .filter((r) => r && typeof r.id === "string" && typeof r.name === "string" && typeof r.kind === "string");
  }

  /**
   * quiet: only to read what is there. Its live channel is not joined: nothing is waited for, and nobody there sees me come.
   * Whether there is such a room, its record and the live channel are asked for at the same time, and the last is not waited for: one after another they
   * took a room three ways there and back before anything of it was seen. Where this device knows the room, that alone opens it.
   */
  async openRoom(id, { quiet = false } = {}) {
    const channel = new ClaudeChannel(this, id, quiet);
    this.channels.add(channel);
    const there = this.call("open", () => this.db.doc("rooms/" + id).get()).then((snap) => snap.exists);
    there.catch(() => {});
    channel.start();
    try {
      const known = quiet || !this.kept ? null : this.kept.read(id).then((pieces) => channel.remember(pieces), () => false);
      if (await (known ? Promise.race([there, known.then((had) => had || there)]) : there)) return channel;
    } catch (err) {
      channel.close();
      throw err;
    }
    channel.close();
    return null;
  }

  info() {
    const channels = [...this.channels];
    const joined = channels.filter((c) => c.named);
    return {
      kind: "claude",
      db: this.readOnly ? "read-only" : this.full ? "full" : "ok",
      live: !this.live || !joined.length ? "none" : joined.every((c) => c.connected) ? "connected" : "reconnecting",
      peers: Math.max(0, ...channels.map((c) => c.peerList().length)),
      pending: channels.reduce((n, c) => n + c.queued(), 0),
      lastError: this.lastError,
    };
  }
}

class ClaudeChannel {
  constructor(transport, room, quiet = false) {
    this.transport = transport;
    this.room = room;
    this.quiet = quiet;
    this.replica = randomKey();
    this.events = new Emitter();
    this.logs = transport.db.collection("rooms/" + room + "/logs");
    this.chunks = new Map();
    this.delivered = new Map();
    this.writers = new Map();
    this.named = null;
    this.connected = true;
    this.peers = [];
    this.state = {};
    this.status = "online";
    this.offs = [];
    this.offlineTimer = null;
    this.closed = false;
    this.firstDone = false;
    this.first = new Promise((resolve) => {
      this.gotFirst = resolve;
    });
    this.whole = false; // all there is of the room has come, and not only what this device kept of it
    this.fresh = new Set(); // pieces this device has not kept yet as they are now
    this.keepTimer = null;
    this.lateTimer = null;
  }

  start() {
    this.offs.push(
      this.logs.onSnapshot(
        (snap) => this.onSnapshot(snap),
        (err) => {
          this.transport.lastError = describe(err);
          this.setStatus("offline");
        },
      ),
    );
    void this.joinLive();
  }

  /** What this device kept of the room, before anything has come from there: true when that opens it. */
  remember(pieces) {
    if (!pieces?.length || this.firstDone || this.closed) return false;
    for (const [id, data] of pieces) {
      if (!data || typeof data.d !== "string" || !Array.isArray(data.ops)) continue;
      this.chunks.set(id, data);
      this.delivered.set(id, data.ops.length);
    }
    this.firstDone = true;
    this.gotFirst(true);
    // (Nothing comes from there for a long time: the room stands here, and says that it is not connected.)
    this.lateTimer = setTimeout(() => {
      this.transport.lastError = "store did not answer";
      this.setStatus("offline");
    }, this.transport.firstSnapshotMs);
    return true;
  }

  /** It is kept here as it is now, a little after it has changed. */
  keepSoon(ms = 1500) {
    if (!this.transport.kept || !this.whole || !this.fresh.size || this.keepTimer) return;
    this.keepTimer = setTimeout(() => this.keep(), ms);
  }
  keep() {
    clearTimeout(this.keepTimer);
    this.keepTimer = null;
    if (!this.transport.kept || !this.whole || !this.fresh.size) return;
    const pieces = [...this.fresh].map((id) => [id, this.chunks.get(id)]).filter(([, data]) => data);
    this.fresh.clear();
    this.transport.kept.write(this.room, pieces).catch(() => {});
  }

  /** Joins this room's live channel once the view has one. Safe to call again. */
  async joinLive() {
    if (this.quiet || !this.transport.live || this.named || this.joining || this.closed) return;
    this.joining = true;
    let named = null;
    try {
      named = await settle(this.transport.live.join(this.room), JOIN_TIMEOUT_MS);
    } catch {
      named = null;
    }
    this.joining = false;
    if (!named) return;
    if (this.closed) return void Promise.resolve(named.leave()).catch(() => {});
    this.named = named;
    if (Object.keys(this.state).length) Promise.resolve(named.presence(this.state)).catch(() => {});
    const dead = (err) => {
      // This view cannot use the live channel; the store alone still works.
      this.transport.lastError = describe(err);
      this.named = null;
      clearTimeout(this.offlineTimer);
      this.events.emit("peers", this.peerList());
    };
    this.offs.push(
      named.on("ops", (msg) => this.onLive(msg), dead),
      named.onPeers((change) => this.onPeers(change?.peers), dead),
      named.onConnection((connected) => this.onConnection(connected), dead),
    );
  }

  // ---- reading ---------------------------------------------------------------

  onSnapshot(snap) {
    const first = !this.firstDone;
    // (The first that comes from there tells of everything, also where the room was opened with what was kept here.)
    const docs = this.whole && typeof snap.docChanges === "function"
      ? snap.docChanges().filter((change) => change.type !== "removed").map((change) => change.doc)
      : snap.docs;
    for (const doc of docs) {
      const data = doc.data();
      if (!data || typeof data.d !== "string" || !Array.isArray(data.ops)) continue;
      this.chunks.set(doc.id, data);
      const had = this.delivered.get(doc.id) || 0;
      if (data.ops.length <= had) continue;
      this.fresh.add(doc.id);
      this.delivered.set(doc.id, data.ops.length);
      // History is read with load(); my own chunks I already have.
      if (first || data.r === this.replica) continue;
      this.events.emit("ops", { doc: data.d, ops: data.ops.slice(had) });
    }
    if (first) {
      this.firstDone = true;
      this.gotFirst(true);
    }
    if (!this.whole) {
      this.whole = true;
      if (this.lateTimer) {
        clearTimeout(this.lateTimer);
        this.lateTimer = null;
        if (this.connected) this.setStatus("online");
      }
      this.events.emit("whole");
    }
    this.keepSoon();
  }

  /** Once all there is of the room has come, where it was opened with what this device had of it. */
  onWhole(fn) {
    return this.events.on("whole", fn);
  }

  async ready() {
    if (this.firstDone) return;
    if (!(await settle(this.first, this.transport.firstSnapshotMs))) throw new Error("store did not answer");
  }

  async docs() {
    await this.ready();
    return [...new Set([...this.chunks.values()].map((chunk) => chunk.d))];
  }

  async load(docId) {
    await this.ready();
    return [...this.chunks.values()].filter((chunk) => chunk.d === docId).flatMap((chunk) => chunk.ops);
  }

  subscribe(fn) {
    return this.events.on("ops", (msg) => fn(msg.doc, msg.ops));
  }

  onLive(msg) {
    if (!msg || msg.sameTab) return;
    const data = msg.data;
    if (data && typeof data.d === "string" && Array.isArray(data.o)) this.events.emit("ops", { doc: data.d, ops: data.o });
  }

  // ---- writing ---------------------------------------------------------------

  append(docId, ops) {
    if (this.closed) return Promise.reject(new Error("closed"));
    this.sendLive(docId, ops);
    let writer = this.writers.get(docId);
    if (!writer) {
      writer = { chunk: 0, written: [], size: 0, ids: new Set(), queue: [], timer: null, busy: false };
      this.writers.set(docId, writer);
    }
    return new Promise((resolve, reject) => {
      writer.queue.push({ ops, resolve, reject });
      this.schedule(docId, writer);
    });
  }

  /** Fast path: small groups over the live channel. Large bursts are left to the store. */
  sendLive(docId, ops) {
    if (!this.named) return;
    const groups = [];
    let group = [];
    let bytes = 0;
    for (const op of ops) {
      const size = byteLength(JSON.stringify(op)) + 1;
      if (size > MAX_LIVE_BYTES - LIVE_ENVELOPE) continue;
      if (bytes + size > MAX_LIVE_BYTES - LIVE_ENVELOPE) {
        groups.push(group);
        group = [];
        bytes = 0;
      }
      group.push(op);
      bytes += size;
    }
    if (group.length) groups.push(group);
    if (groups.length > MAX_LIVE_BURST) return;
    for (const o of groups) Promise.resolve(this.named.emit("ops", { d: docId, o })).catch(() => {});
  }

  schedule(docId, writer) {
    if (writer.busy || writer.timer) return;
    writer.timer = setTimeout(() => {
      writer.timer = null;
      this.drain(docId, writer);
    }, this.transport.coalesceMs);
  }

  async drain(docId, writer) {
    if (writer.busy) return;
    writer.busy = true;
    try {
      while (writer.queue.length && !this.closed) {
        const batch = writer.queue.splice(0);
        try {
          await this.write(docId, writer, batch.flatMap((entry) => entry.ops));
          for (const entry of batch) entry.resolve();
        } catch (err) {
          this.transport.lastError = describe(err);
          if (err?.code === "invalid_argument") this.transport.readOnly = true;
          if (err?.code === "quota_exceeded") this.transport.full = true;
          for (const entry of batch) entry.reject(err instanceof Error ? err : new Error(describe(err)));
        }
      }
    } finally {
      writer.busy = false;
    }
  }

  /** Appends to this screen's chunk documents, one write in flight at a time. */
  async write(docId, writer, ops) {
    // One already written (a batch cut short and handed in again) is not written twice. My place's ops carry
    // no id of their own: every one of them is new (they were once all taken for the first one, and lost).
    const fresh = ops.filter((op) => op.id === undefined || !writer.ids.has(op.id));
    let i = 0;
    while (i < fresh.length) {
      let take = 0;
      let size = writer.size;
      while (i + take < fresh.length && writer.written.length + take < MAX_CHUNK_OPS) {
        const cost = JSON.stringify(fresh[i + take]).length + 1;
        if (writer.written.length + take > 0 && size + cost > MAX_CHUNK_CHARS) break;
        size += cost;
        take++;
      }
      if (take === 0) {
        this.nextChunk(writer);
        continue;
      }
      const next = writer.written.concat(fresh.slice(i, i + take));
      const id = docId + "~" + this.replica + "~" + writer.chunk;
      await bounded(() => this.logs.doc(id).set({ d: docId, r: this.replica, c: writer.chunk, ops: next }), this.transport.callTimeoutMs);
      this.transport.readOnly = false;
      this.transport.full = false;
      for (let j = i; j < i + take; j++) if (fresh[j].id !== undefined) writer.ids.add(fresh[j].id);
      writer.written = next;
      writer.size = size;
      i += take;
      if (writer.written.length >= MAX_CHUNK_OPS || writer.size >= MAX_CHUNK_CHARS) this.nextChunk(writer);
    }
  }

  nextChunk(writer) {
    writer.chunk++;
    writer.written = [];
    writer.size = 0;
  }

  queued() {
    let n = 0;
    for (const writer of this.writers.values()) for (const entry of writer.queue) n += entry.ops.length;
    return n;
  }

  // ---- presence and status ---------------------------------------------------

  setPresence(state) {
    this.state = state;
    if (this.named) Promise.resolve(this.named.presence(state)).catch(() => {});
    else this.events.emit("peers", this.peerList());
  }

  onPeers(peers) {
    if (!Array.isArray(peers)) return;
    this.peers = peers.map((p) => ({
      key: String(p.peer),
      isMe: !!p.sameTab,
      state: p.presence && typeof p.presence === "object" ? p.presence : {},
    }));
    this.events.emit("peers", this.peerList());
  }

  peerList() {
    if (this.named && this.peers.length) return this.peers;
    return [{ key: "me", isMe: true, state: this.state }];
  }

  onPresence(fn) {
    fn(this.peerList());
    return this.events.on("peers", fn);
  }

  onConnection(connected) {
    this.connected = !!connected;
    clearTimeout(this.offlineTimer);
    if (connected) this.setStatus("online");
    else {
      // Short drops are normal; only a lasting one counts as offline.
      this.offlineTimer = setTimeout(() => this.setStatus("offline"), OFFLINE_AFTER_MS);
    }
  }

  setStatus(status) {
    if (status === this.status || this.closed) return;
    this.status = status;
    this.events.emit("status", status);
  }

  onStatus(fn) {
    fn(this.status);
    return this.events.on("status", fn);
  }

  close() {
    if (this.closed) return;
    if (!this.quiet) this.keep();
    this.closed = true;
    clearTimeout(this.offlineTimer);
    clearTimeout(this.lateTimer);
    for (const writer of this.writers.values()) clearTimeout(writer.timer);
    for (const off of this.offs) off?.();
    if (this.named) Promise.resolve(this.named.leave()).catch(() => {});
    this.transport.channels.delete(this);
  }
}
