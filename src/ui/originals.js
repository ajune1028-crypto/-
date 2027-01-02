// A room's recordings: where each can be heard from on this device, and those in hand to play now.
//
// The song room, the whiteboard and the animation room's sound row share this. A recording is found in
// this page's hand (just made, just put in), on this device, in the room's files once all of it has come,
// or in my place (see share-take.js); it is read once and kept in hand while it may be played (see
// audio/shelf.js). Asking where one is never reads the file itself: a room of long takes used to read
// every one of them on the way in, and the phone stood still.

import { SoundShelf } from "../audio/shelf.js";
import { audioContext } from "../audio/engine.js";
import { bufferFromSamples } from "../audio/decode.js";
import { takeSound, shareTake, sendingShare, holdFrom, inHand } from "./share-take.js";
import { openRoom } from "../sync/open-room.js";

// How many of my other rooms are looked through for originals that are nowhere here, the latest first.
const ROOMS_SEARCHED = 16;
const OPEN_WAIT_MS = 30000; // a room's files are not waited for longer than this

export class Originals {
  /**
   * files() → the room's files document, or null while it is still opening
   * changed(key) → one is found here, has come into hand, or was looked for in vain
   * session: what this device (or my place) has and the room lacks is sent to it
   */
  constructor({ app, session = null, files = null, changed = () => {}, context = () => audioContext({ wake: false }), ...shelf }) {
    Object.assign(this, { app, session, files: files || (() => null), changed, context });
    this.expects = !!files; // a room's files, which open a little after the room itself
    this.known = new Map(); // key → whether this device keeps it; null until its store has answered
    this.closed = false;
    this.going = new Set(); // on their way to the room from here
    this.searched = new Set(); // looked for in my other rooms already
    this.lost = new Set(); // …and found in none of them
    this.searching = null;
    this.shelf = new SoundShelf({ read: (key) => this.read(key), sign: (key) => this.whereabouts(key), changed, ...shelf });
  }

  /** This device keeps it. Asked of the store once, and never by reading the file; `changed` tells the answer. */
  here(key) {
    if (!key) return false;
    if (!this.known.has(key)) {
      this.known.set(key, null);
      Promise.resolve(this.app.blobs.has(key)).catch(() => false).then((yes) => {
        if (this.closed) return;
        this.known.set(key, !!yes);
        if (yes && this.session) shareTake(this.app, this.session, key);
        this.changed(key);
      });
    }
    return this.known.get(key) === true;
  }

  /** All of it is in the room. */
  inRoom(key) {
    return this.files()?.namedProgress(key) >= 1;
  }

  /** It can be heard from somewhere: in hand, here, in the room, or in my place. */
  kept(key) {
    return !!key && (this.shelf.state(key) === "here" || inHand(key) || this.here(key) || this.inRoom(key) || !!this.app.mySounds?.has(key));
  }

  /** All the room has of files is open here, and not only what this device kept of them (sync/kept-rooms.js): only then is one that is not there nowhere. */
  get open() { return !!this.files() && this.session?.whole !== false; }

  /**
   * It is nowhere it could be heard from. Not said before this device's store has answered and the room's
   * files are open: a recording that is here is never called missing for a moment on the way in.
   */
  missing(key) {
    if (!key) return true;
    if (this.kept(key) || !this.open) return false;
    return this.known.get(key) === false;
  }

  /** Changes when it is worth looking again for one that was nowhere. */
  whereabouts(key) {
    return `${inHand(key)}/${!!this.known.get(key)}/${this.inRoom(key)}/${!!this.app.mySounds?.has(key)}`;
  }

  /** What the room lacks of these goes to it from here or from my place (each once; safe to call often). */
  share(keys) {
    if (!this.session || !this.open) return;
    for (const key of keys) {
      if (!key || this.inRoom(key)) continue;
      if (this.here(key) || inHand(key) || this.app.mySounds?.has(key)) shareTake(this.app, this.session, key);
    }
  }

  /** How much of it the room's store has taken from here (0 to 1) while it goes up; null when nothing of it is on its way. */
  sending(key) {
    if (!key || !this.session || !(inHand(key) || this.here(key) || this.going.has(key))) return null;
    const share = sendingShare(this.session, this.files(), key);
    if (share === null) this.going.delete(key);
    else this.going.add(key);
    return share;
  }

  /**
   * What came here from another room of mine brings its original (the owner, 12 December: "원본이 안들리고
   * 피아노만 들리고. 다른 방으로 내노래 가져갔을때"): the bytes that room's files carry are held here and sent
   * into this room's, so it is heard at once here and by everyone, even when this device never kept it.
   * The keys found there.
   */
  async bring(roomId, keys) {
    keys = [...new Set(keys)].filter((key) => key && !this.inRoom(key));
    if (!keys.length || !roomId || !this.session || roomId === this.session.roomId || this.session.transport?.readOnly) return [];
    let other = null;
    try {
      other = await openRoom(this.app, roomId);
      const files = await other.load("files");
      const got = keys.filter((key) => holdFrom(files, key));
      if (this.closed) return [];
      for (const key of got) {
        shareTake(this.app, this.session, key);
        this.lost.delete(key);
        this.changed(key);
      }
      return got;
    } catch {
      return [];
    } finally {
      other?.close();
    }
  }

  /**
   * Those of these that are nowhere here (put into the room before originals came along, or by another way)
   * are looked for in my other song rooms and boards, each once a page. What none of them has is `lost`.
   */
  find(keys) {
    this.searching = (this.searching || Promise.resolve()).then(() => this.search(keys));
    return this.searching;
  }
  async search(keys) {
    if (this.closed || !this.session || !this.open || this.session.transport?.readOnly) return;
    let left = [];
    for (const key of new Set(keys)) {
      if (!key || this.searched.has(key) || this.inRoom(key)) continue;
      this.searched.add(key);
      if (!(await this.app.blobs.has(key)) && !inHand(key) && !this.app.mySounds?.has(key)) left.push(key);
    }
    const rooms = this.app.store.get("rooms", []).filter((r) => r.id !== this.session.roomId && (r.kind === "creative-song" || r.kind === "creative-board"))
      .sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, ROOMS_SEARCHED);
    for (const room of rooms) {
      if (!left.length || this.closed) return;
      const got = await this.bring(room.id, left);
      left = left.filter((key) => !got.includes(key));
    }
    for (const key of left) {
      this.lost.add(key);
      this.changed(key);
    }
  }

  async read(key) {
    const ctx = await this.context();
    let sound = ctx && (await takeSound(this.app, this.files(), key, ctx));
    // A room just come into shows its cards before its files are open. Pressed then, ▶ said there was no recording, and a moment later it played (the
    // owner, 2 January: "재생이 안 됐는데 갑자기 또 된 거고", "이미 있던방에 막 안돼고"): it is looked for again as soon as they are.
    if (ctx && !sound && this.expects && !this.open) {
      const until = Date.now() + OPEN_WAIT_MS;
      while (!this.open && !this.closed && Date.now() < until) await new Promise((resolve) => setTimeout(resolve, 50));
      sound = this.closed ? null : await takeSound(this.app, this.files(), key, ctx);
    }
    return sound ? bufferFromSamples(ctx, sound.samples, sound.rate) : null;
  }

  /** "here" (in hand), "reading", "none" (nowhere yet) or "" (not looked for). */
  state(key) { return this.shelf.state(key); }
  /** In hand, or null now while it begins to be read: what a player asks at every tick. */
  ask(key) { return this.shelf.ask(key); }
  /** A promise of it (or of null when it is nowhere). */
  load(key) { return this.shelf.load(key); }
  /** Waits for these, `ms` at the most; the ones not here then. */
  soon(keys, ms) { return this.shelf.soon(keys, ms); }
  /** What may be played soon, soonest first: read one after another. */
  ahead(keys) { this.shelf.ahead(keys); }
  /** One just made here. */
  put(key, buffer) { this.shelf.put(key, buffer); }

  close() {
    this.closed = true;
    this.shelf.close();
  }
}

/**
 * A recording's sound out of the room it was made in, for whoever has none of it otherwise (비서's list, on a
 * device that never kept it): { samples, rate }, or null.
 */
export async function soundFromRoom(app, roomId, key, ctx = null) {
  if (!roomId || !key) return null;
  let room = null;
  try {
    room = await openRoom(app, roomId);
    return await takeSound(app, await room.load("files"), key, ctx);
  } catch {
    return null;
  } finally {
    room?.close();
  }
}
