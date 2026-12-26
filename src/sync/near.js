// A room of mine that opens at once and outlasts a bad line (my notes: "노트 → 바로"). Its log is kept on this device, and
// in the shared place as soon as that answers, sealed with a key only my devices have. Both hold the same ops, and a
// room's ops may come in any order and any number of times, so bringing the two together is giving each what it has not:
// nothing is ever chosen between them and nothing is lost, whichever was written in while the other could not be reached.
//
// Until the first thing is written nothing is kept anywhere (hold): an empty note leaves no trace.

import { Emitter } from "./transport.js";
import { inOrder } from "../core/me.js";

const LOG = "near:";
const UNSENT = "nearUnsent";
/** An op larger than this (a photo in it) is not kept on the device when the shared place has it: its storage is small. */
const HEAVY = 60_000;
const WAIT = [800, 2500, 6000, 15000, 30000];

/** One room's log on this device: { doc: [ops] }, in memory from its first use and written a moment after a change. */
class NearLog {
  constructor(store, id) {
    this.store = store;
    this.key = LOG + id;
    this.docs = new Map();
    const kept = store.get(this.key, null);
    if (kept && typeof kept === "object") for (const [doc, ops] of Object.entries(kept)) if (Array.isArray(ops)) this.docs.set(doc, ops);
    this.seen = new Map([...this.docs].map(([doc, ops]) => [doc, new Set(ops.map(inOrder))]));
    this.timer = null;
    this.save = this.save.bind(this);
    globalThis.addEventListener?.("pagehide", this.save);
    this.hidden = () => { if (globalThis.document?.visibilityState === "hidden") this.save(); };
    globalThis.document?.addEventListener?.("visibilitychange", this.hidden);
  }

  read(doc) {
    return this.docs.get(doc) || [];
  }

  /** Adds what is not there yet; returns it. */
  add(doc, ops) {
    if (!this.docs.has(doc)) {
      this.docs.set(doc, []);
      this.seen.set(doc, new Set());
    }
    const seen = this.seen.get(doc);
    const fresh = [];
    for (const op of ops) {
      const said = inOrder(op);
      if (seen.has(said)) continue;
      seen.add(said);
      fresh.push(op);
    }
    if (fresh.length) {
      this.docs.get(doc).push(...fresh);
      this.changed = true;
      if (!this.timer) this.timer = setTimeout(this.save, 250);
    }
    return fresh;
  }

  missingFrom(doc, theirs) {
    const there = new Set(theirs.map(inOrder));
    return this.read(doc).filter((op) => !there.has(inOrder(op)));
  }

  /** safe: the shared place has the heavy ones. */
  save() {
    clearTimeout(this.timer);
    this.timer = null;
    if (!this.changed) return;
    this.changed = false;
    const light = (ops) => (this.safe ? ops.filter((op) => JSON.stringify(op).length < HEAVY) : ops);
    const all = Object.fromEntries([...this.docs].map(([doc, ops]) => [doc, light(ops)]));
    this.full = this.store.trySet ? !this.store.trySet(this.key, all) : (this.store.set(this.key, all), false);
  }

  close() {
    this.save();
    globalThis.removeEventListener?.("pagehide", this.save);
    globalThis.document?.removeEventListener?.("visibilitychange", this.hidden);
  }
}

class NearChannel {
  constructor(room) {
    this.room = room;
    this.log = new NearLog(room.store, room.id);
    this.events = new Emitter();
    this.far = null;
    this.held = room.hold ? [] : null;
    this.state = {};
    this.queue = [];
    this.tries = 0;
    this.closed = false;
    if (!this.held) this.reach();
  }

  // ---- what a session asks of a channel (sync/transport.js) ----

  async docs() {
    return [...this.log.docs.keys()];
  }

  async load(doc) {
    return this.log.read(doc).slice();
  }

  async append(doc, ops) {
    if (this.held) return void this.held.push([doc, ops.slice()]);
    this.log.add(doc, ops);
    this.unsent(true);
    this.queue.push([doc, ops.slice()]);
    this.send();
  }

  subscribe(fn) {
    return this.events.on("ops", ({ doc, ops }) => fn(doc, ops));
  }

  setPresence(state) {
    this.state = state;
    this.far?.setPresence(state);
  }

  onPresence(fn) {
    fn([{ key: "me", isMe: true, state: this.state }]);
    return this.events.on("peers", fn);
  }

  onStatus(fn) {
    fn("online");
    return () => {};
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.log.close();
    // What is on its way still goes; the line closes after it (a minute at most).
    const done = () => {
      for (const off of this.offs || []) off();
      this.far?.close();
    };
    if (!this.far || !this.busy) return void done();
    Promise.race([this.busy, new Promise((r) => setTimeout(r, 60000))]).finally(done);
  }

  // ---- the shared place ----

  /** The first thing is written: from now on everything is kept. */
  release() {
    if (!this.held) return;
    const held = this.held;
    this.held = null;
    for (const [doc, ops] of held) this.log.add(doc, ops);
    this.unsent(true);
    this.log.save();
    this.reach();
  }

  unsent(on) {
    const list = this.room.store.get(UNSENT, []);
    if (list.includes(this.room.id) === on) return;
    this.room.store.set(UNSENT, on ? [...list, this.room.id] : list.filter((id) => id !== this.room.id));
  }

  where(place) {
    if (this.place === place) return;
    this.place = place;
    this.events.emit("where", place);
  }

  /** Finds the room in the shared place (makes it there if it is new) and brings the two logs together. */
  async reach() {
    if (this.closed || this.reaching) return;
    this.reaching = true;
    try {
      const transport = await this.room.far();
      if (!transport) return void this.where("device");
      let far = await transport.openRoom(this.room.id);
      if (!far) {
        await transport.createRoom({ id: this.room.id, kind: this.room.kind, name: "" });
        far = await transport.openRoom(this.room.id);
      }
      if (!far) throw new Error("the shared place did not open the room");
      if (this.closed) return void far.close();
      this.far = far;
      this.offs = [
        far.subscribe((doc, ops) => this.take(doc, ops)),
        far.onPresence((peers) => this.events.emit("peers", peers)),
      ];
      far.setPresence(this.state);
      this.queue = [];
      for (const doc of new Set(["room", ...await this.docs(), ...await far.docs()])) {
        const theirs = await far.load(doc);
        this.take(doc, theirs);
        const mine = this.log.missingFrom(doc, theirs);
        if (mine.length) await far.append(doc, mine);
      }
      this.tries = 0;
      this.log.safe = true;
      this.where("everywhere");
      if (this.queue.length) this.send();
      else this.unsent(false);
    } catch (err) {
      this.room.trace?.("a note stays on this device for now: " + (err?.message || err));
      this.lost();
    } finally {
      this.reaching = false;
    }
  }

  /** The line is gone: it is tried again, later each time. */
  lost() {
    for (const off of this.offs || []) off();
    this.offs = [];
    this.far?.close();
    this.far = null;
    this.where("device");
    if (this.closed) return;
    clearTimeout(this.again);
    this.again = setTimeout(() => this.reach(), WAIT[Math.min(this.tries++, WAIT.length - 1)]);
  }

  take(doc, ops) {
    const fresh = this.log.add(doc, ops);
    if (fresh.length) this.events.emit("ops", { doc, ops: fresh });
  }

  send() {
    if (!this.far || this.busy || this.reaching) return;
    this.busy = (async () => {
      while (this.queue.length) {
        const [doc, ops] = this.queue[0];
        await this.far.append(doc, ops);
        this.queue.shift();
      }
      this.unsent(false);
    })().catch(() => this.lost()).finally(() => { this.busy = null; });
  }
}

/**
 * The transport of one room kept here first. store: this device's; far(): resolves with the shared (sealed) transport, or
 * null where there is none; hold: keep nothing until release().
 */
export function nearRoom({ store, id, kind, far, hold = false, trace = null }) {
  const room = { store, id, kind, far, hold, trace };
  let channel = null;
  return {
    readOnly: false, full: false,
    openRoom: async () => (channel = new NearChannel(room)),
    createRoom: async () => {},
    listRooms: async () => [],
    info: () => ({ kind: "near", db: channel?.place || "device", live: channel?.far ? "connected" : "-", peers: 1, lastError: null }),
    release: () => channel?.release(),
    /** Where it is kept: "device" or "everywhere" (all my devices), and when that changes. */
    where: () => channel?.place || "device",
    onWhere: (fn) => channel?.events.on("where", fn) || (() => {}),
  };
}

/** Whether this device holds a room's log. */
export const hasNear = (store, id) => store.get(LOG + id, null) !== null;
export const forgetNear = (store, id) => store.remove?.(LOG + id);
/** The rooms with something the shared place has not got yet. */
export const nearUnsent = (store) => store.get(UNSENT, []);
