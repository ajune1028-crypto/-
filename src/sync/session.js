// One open room on this screen.
//
// Changes are applied here first, so the screen never waits for the network,
// then handed to the transport. What could not be sent stays in an outbox that
// is saved on the device and sent when the connection returns.
//
// A room holds several documents, each a list of ops: "room" (name, people),
// and whatever its kind needs: "s:<day>" sheets for text, "song" for songs.
// DOC_TYPES says which object holds which document. A new room kind adds a
// line there; nothing else in the session changes.

import { Emitter } from "./transport.js";
import { Clock, Sheet } from "../core/crdt.js";
import { RoomState, newReplicaId, seenOps, didOps } from "../core/room.js";
import { SongDoc } from "../core/song.js";
import { InkDoc } from "../core/ink.js";
import { BoardDoc } from "../core/board.js";
import { FileDoc } from "../core/files.js";
import { DrawDoc } from "../core/draw.js";
import { AnimDoc } from "../core/anim.js";
import { GameDoc } from "../core/game.js";

const SHEET = "s:";
const ROOM = "room";

/**
 * Which object holds a document, by its id. Every holder takes ops with
 * applyAll(ops) → changed?, and keeps ops it cannot read in `unknown`.
 */
export const DOC_TYPES = [
  { test: (doc) => doc === ROOM, make: () => new RoomState() },
  { test: (doc) => doc.startsWith(SHEET) && doc.length > SHEET.length, make: () => new Sheet() },
  { test: (doc) => doc === "song", make: () => new SongDoc() },
  // Drawings on a day's sheet.
  { test: (doc) => doc.startsWith("k:") && doc.length > 2, make: () => new InkDoc() },
  // The whiteboard's cards and lines.
  { test: (doc) => doc === "board", make: () => new BoardDoc() },
  // Files of the room in parts: a background photo, recordings hidden in words.
  { test: (doc) => doc === "files", make: () => new FileDoc() },
  // 그림 방's layers (each layer's strokes are a "k:L<id>" drawing).
  { test: (doc) => doc === "draw", make: () => new DrawDoc() },
  { test: (doc) => doc === "anim", make: () => new AnimDoc() },
  { test: (doc) => doc === "game", make: () => new GameDoc() },
];

// The room's 역사: what I make here, by kind of work, written into the room (core/room.js `did`):
// two seconds after the first change (so "최근 수정" is right on every device soon), then at most
// every ten minutes, and on leaving.
const WORK_FIRST_MS = 2000;
const WORK_EVERY_MS = 10 * 60 * 1000;
function workOf(doc, ops) {
  const out = {};
  const add = (k, n) => { if (n > 0) out[k] = (out[k] || 0) + n; };
  if (doc === "song") {
    const takes = ops.filter((o) => o.t === "src").length;
    add("녹음", takes);
    add("노래", ops.length - takes);
  } else if (doc.startsWith(SHEET)) add("글", ops.length);
  else if (doc.startsWith("k:")) add(doc.startsWith("k:F") ? "애니" : "그림", ops.filter((o) => o.t === "stroke").length);
  else if (doc === "board") {
    const cards = ops.filter((o) => o.t === "item").length;
    add("카드", cards);
    add("보드", ops.length - cards);
  } else if (doc === "anim") add("애니", ops.length);
  else if (doc === "draw") add("그림", ops.length);
  else if (doc === "game") add("게임", ops.filter((o) => o.t === "ask").length);
  return out;
}

// Which sessions of this page are open. A room may have two at once (on the screen, and one that sends something
// behind it); each keeps its own unsent ops in the room's outbox on the device, under its own tag, and takes over
// only what a session no longer open left there. So neither ever wipes what the other has not sent yet.
const open = new Set();
let tags = 0;

export class RoomSession extends Emitter {
  constructor({ transport, roomId, store, clock = new Clock(newReplicaId()), retry = [1000, 2000, 5000, 10000], types = DOC_TYPES, workTimes = [WORK_FIRST_MS, WORK_EVERY_MS], quiet = false }) {
    super();
    this.transport = transport;
    this.workTimes = workTimes;
    this.roomId = roomId;
    this.quiet = quiet; // only looked into: nobody there sees me come
    this.store = store;
    this.clock = clock;
    this.retry = retry;
    this.types = types;
    this.docs = new Map();
    this.room = this.doc(ROOM);
    this.known = new Set();
    this.loading = new Map();
    this.outbox = [];
    this.tag = Date.now().toString(36) + "." + ++tags + Math.random().toString(36).slice(2, 6);
    this.status = "online";
    this.peers = [];
    this.memberId = null;
    this.lastError = null;
    this.channel = null;
    this.offs = [];
    this.flushing = false;
    this.fails = 0;
    this.timer = null;
    this.warned = false;
    this.closed = false;
  }

  get outboxKey() {
    return "outbox:" + this.roomId;
  }

  /** Ops written here that the transport has not accepted yet. */
  get pending() {
    return this.outbox.reduce((n, entry) => n + entry.ops.length, 0);
  }

  get me() {
    return this.memberId ? this.room.member(this.memberId) : null;
  }

  setMe(memberId) {
    this.memberId = memberId;
  }

  /** I came into the room (the room screen, not a look from home): noted once in half an hour. */
  noteVisit(now = Date.now()) {
    if (!this.memberId || this.closed || this.room.seenRecently(this.memberId, now)) return;
    this.commit(ROOM, seenOps(this.clock, this.memberId, now));
  }

  /** What I made since it was last written down goes into the room's 역사. */
  writeWork() {
    clearTimeout(this.workTimer);
    this.workTimer = null;
    const counts = this.work;
    this.work = {};
    if (!this.memberId || !counts || !Object.keys(counts).length) return;
    this.workWritten = Date.now();
    this.commit(ROOM, didOps(this.clock, this.memberId, counts));
  }

  async open() {
    this.channel = await this.transport.openRoom(this.roomId, { quiet: this.quiet });
    if (!this.channel) return "missing";
    this.offs = [
      this.channel.subscribe((doc, ops) => this.receive(doc, ops)),
      this.channel.onStatus((status) => this.setStatus(status)),
      this.channel.onWhole?.(() => this.refreshDocs().then(() => { if (!this.closed) this.emit("whole"); })) || (() => {}),
      this.channel.onPresence((peers) => {
        this.peers = peers;
        this.emit("peers", peers);
      }),
    ];
    open.add(this.tag);
    const others = [];
    for (const entry of this.store.get(this.outboxKey, [])) {
      this.absorb(entry.doc, entry.ops);
      if (entry.s && open.has(entry.s) && entry.s !== this.tag) others.push(entry);
      else this.outbox.push({ doc: entry.doc, ops: entry.ops });
    }
    if (this.outbox.length) this.keep(others);
    await this.loadDoc(ROOM);
    await this.refreshDocs();
    this.flush();
    return "ok";
  }

  /**
   * All there is of the room has come. Until then ("whole" tells of it) what this device kept of it is shown (sync/kept-rooms.js): all of that is so, but
   * that something is not there can only be said afterwards.
   */
  get whole() {
    return this.channel ? this.channel.whole !== false : true;
  }

  /** Learns which documents the room has, so day sheets can be listed before they are read. */
  async refreshDocs() {
    try {
      for (const doc of await this.channel.docs()) if (doc.startsWith(SHEET)) this.known.add(doc.slice(SHEET.length));
    } catch (err) {
      this.failed(err);
    }
  }

  /** The object holding a document, made on first use; null for an id no type claims. */
  doc(id) {
    let held = this.docs.get(id);
    if (!held) {
      const type = typeof id === "string" ? this.types.find((t) => t.test(id)) : null;
      if (!type) return null;
      held = type.make();
      // A file whose name is here and whose bytes are on the road (file-road.js) is fetched when it is wanted.
      if (id === "files") held.reach = (name) => this.transport.files?.get(name) ?? null;
      this.docs.set(id, held);
    }
    return held;
  }

  /** Whether a document's stored ops have been asked for (it is read, or being read). */
  isLoaded(id) {
    return this.loading.has(id);
  }

  /** Reads a document's stored ops (once) and resolves with its holder. */
  async load(id) {
    await this.loadDoc(id);
    return this.doc(id);
  }

  // ---- day sheets of the text room ------------------------------------------------

  /** Days that have a sheet, oldest first. */
  days() {
    return [...this.known].sort();
  }

  sheet(day) {
    return this.doc(SHEET + day);
  }

  async loadSheet(day) {
    return this.load(SHEET + day);
  }

  // ---- receiving --------------------------------------------------------------------

  loadDoc(doc) {
    if (!this.loading.has(doc)) {
      const job = this.channel.load(doc).then(
        (ops) => this.absorb(doc, ops),
        (err) => {
          this.loading.delete(doc);
          this.failed(err);
        },
      );
      this.loading.set(doc, job);
    }
    return this.loading.get(doc);
  }

  target(doc) {
    const held = this.doc(doc);
    if (held && doc.startsWith(SHEET)) this.known.add(doc.slice(SHEET.length));
    return held;
  }

  /** Applies ops to the right doc and tells listeners what changed. */
  absorb(doc, ops) {
    const target = this.target(doc);
    if (!target || !Array.isArray(ops) || !ops.length) return;
    for (const op of ops) this.clock.see(op?.id);
    const strangers = target.unknown.length;
    const changed = target.applyAll(ops);
    if (target.unknown.length > strangers && !this.warned) {
      this.warned = true;
      this.emit("unknown");
    }
    if (changed) this.emit("change", { doc });
  }

  /** Ops from another screen. A document nobody read yet is read in full first. */
  receive(doc, ops) {
    if (typeof doc === "string" && doc !== ROOM && this.doc(doc) && !this.loading.has(doc)) this.loadDoc(doc);
    this.absorb(doc, ops);
  }

  // ---- sending ----------------------------------------------------------------------

  /** My own change: shown at once, then sent. */
  commit(doc, ops) {
    if (!ops.length || this.closed) return;
    if (doc !== ROOM && this.memberId) {
      const made = workOf(doc, ops);
      if (Object.keys(made).length) {
        this.work ||= {};
        for (const [k, n] of Object.entries(made)) this.work[k] = (this.work[k] || 0) + n;
        if (!this.workTimer) {
          const [first, every] = this.workTimes;
          const wait = this.workWritten ? Math.max(first, every - (Date.now() - this.workWritten)) : first;
          this.workTimer = setTimeout(() => this.writeWork(), wait);
        }
      }
    }
    this.absorb(doc, ops);
    const last = this.outbox[this.outbox.length - 1];
    if (last && last.doc === doc) last.ops.push(...ops);
    else this.outbox.push({ doc, ops: ops.slice() });
    this.persist();
    this.flush();
  }

  persist() {
    this.keep(this.store.get(this.outboxKey, []).filter((entry) => entry.s !== this.tag));
  }

  /** The room's outbox on the device: what the others have there, and mine. */
  keep(others) {
    this.store.set(this.outboxKey, [...others, ...this.outbox.map(({ doc, ops }) => ({ doc, ops, s: this.tag }))]);
  }

  async flush() {
    if (this.flushing || this.closed || !this.channel) return;
    this.flushing = true;
    try {
      while (this.outbox.length && !this.closed) {
        const entry = this.outbox[0];
        const count = entry.ops.length;
        try {
          await this.channel.append(entry.doc, entry.ops.slice(0, count));
        } catch (err) {
          this.failed(err);
          this.retryLater();
          return;
        }
        entry.ops.splice(0, count);
        if (!entry.ops.length) this.outbox.shift();
        this.fails = 0;
        this.persist();
        this.setStatus("online");
        this.emit("sent");
      }
    } finally {
      this.flushing = false;
    }
  }

  retryLater() {
    if (this.closed) return;
    clearTimeout(this.timer);
    const delay = this.retry[Math.min(this.fails, this.retry.length - 1)];
    this.fails++;
    this.timer = setTimeout(() => this.flush(), delay);
  }

  failed(err) {
    this.lastError = String(err?.message || err);
    this.setStatus("offline");
  }

  setStatus(status) {
    if (status === this.status) return;
    this.status = status;
    this.emit("status", status);
    if (status === "online") {
      this.flush();
      this.catchUp();
    }
  }

  /** After a gap, read everything again; ops already applied are ignored. */
  catchUp() {
    const docs = new Set([ROOM, ...this.loading.keys(), ...this.docs.keys()]);
    for (const doc of docs) {
      this.channel.load(doc).then((ops) => this.absorb(doc, ops), (err) => this.failed(err));
    }
    this.refreshDocs().then(() => this.emit("change", { doc: ROOM }));
  }

  /** What this screen tells the others about itself (who, where its caret is…), from the room. */
  setPresence(state) {
    this.presenceBase = state || {};
    this.sendPresence();
  }

  /**
   * One more part of it, kept beside what the room said: a line being drawn, a pointer's light
   * (ui/live-ink.js). null takes the part away.
   */
  setPresencePart(key, value) {
    this.presenceParts ||= {};
    if (value == null) delete this.presenceParts[key];
    else this.presenceParts[key] = value;
    this.sendPresence();
  }

  sendPresence() {
    this.channel?.setPresence({ ...(this.presenceBase || {}), ...(this.presenceParts || {}) });
  }

  close() {
    if (this.closed) return;
    // What was made goes into the room's 역사 first (kept in the outbox if it cannot be sent now).
    try { this.writeWork(); } catch (err) { console.warn(err); }
    this.closed = true;
    open.delete(this.tag);
    clearTimeout(this.timer);
    for (const off of this.offs) off();
    this.channel?.close();
  }
}
