// The notes of recordings, looked for after they went into their room, one after another, where the piano is on.
//
// A recording goes in at once and is kept at once (audio/analyze.js soundShape); finding its notes takes a phone
// longer than the take itself, and nobody waits for that. What was put in while the piano was off gets its notes
// when it is turned on. Rooms with sounds share this: the song room, the whiteboard, the animation room's row.

import { analyzeSamples } from "../audio/analyze.js";

export class NoteFinder {
  /**
   * todo() → [{ id, key }]: what has no notes yet (id: the sound or the card; key: its recording), the one wanted
   *          first at the front; empty where nobody hears the piano
   * sound(key) → a promise of { samples, rate }, or of null when it is not here (yet)
   * sign(key) → changes when it is worth asking for one again that was not here
   * found(id, { notes, scale }) keeps them, for everyone
   * changed() → what `state` says has changed
   */
  constructor({ todo, sound, found, sign = () => "", changed = () => {}, analyze = analyzeSamples }) {
    Object.assign(this, { todo, sound, found, sign, changed, analyze });
    this.now = null; // { key, p }: the one being read, and how far (0..1)
    this.read = new Map(); // key → its notes, read once however many parts of it stand in the room
    this.none = new Set(); // read, and no notes in it
    this.away = new Map(); // key → sign then: its recording was not here
    this.done = new Set(); // ids that have been given theirs
    this.running = null;
    this.closed = false;
  }

  /** How it stands with a recording's notes: a share (0..1) while they are looked for, "none" when there are none, else null. */
  state(key) {
    if (this.now?.key === key) return this.now.p;
    return this.none.has(key) ? "none" : null;
  }

  /** Something may have come (safe to call at every drawing): what is still to be read is read, one at a time. */
  look() {
    if (!this.running && !this.closed && this.next()) this.running = this.run().finally(() => { this.running = null; });
    return this.running || Promise.resolve();
  }

  next(list = this.todo()) {
    return list.find(({ id, key }) => key && !this.done.has(id) && !this.none.has(key) && this.away.get(key) !== this.sign(key)) || null;
  }

  async run() {
    for (let one = this.next(); one && !this.closed; one = this.next()) await this.give(one.key);
  }

  /** One recording's notes, read now, given to everything here that is a part of it. */
  async give(key, list = this.todo) {
    const sign = this.sign(key);
    const result = await this.notesOf(key);
    if (this.closed) return;
    if (!result) return void this.away.set(key, sign);
    if (!result.notes.length) this.none.add(key);
    else for (const one of list()) {
      if (one.key !== key || this.done.has(one.id)) continue;
      this.done.add(one.id);
      this.found(one.id, result);
    }
    this.changed();
  }

  /** A recording's notes ({ notes, scale }), or null when it is not here. */
  async notesOf(key) {
    const had = this.read.get(key);
    if (had) return had;
    this.now = { key, p: 0 };
    this.changed();
    try {
      const sound = await this.sound(key);
      if (!sound || this.closed) return null;
      const got = await this.analyze(sound.samples, sound.rate, { onProgress: (p) => {
        const said = Math.round((this.now?.p || 0) * 100);
        if (this.now) this.now.p = p;
        if (Math.round(p * 100) !== said) this.changed();
      } });
      const result = { notes: got.notes, scale: got.scale || null };
      this.read.set(key, result);
      return result;
    } catch (err) {
      console.warn(err);
      return null;
    } finally {
      this.now = null;
    }
  }

  /** These recordings' notes found now, piano or not (박자's '노래에서 찾기' listens for the beat in them). */
  async need(list) {
    await this.running;
    for (const { key } of list) if (key && !this.closed && !this.none.has(key)) await this.give(key, () => list);
  }

  close() {
    this.closed = true;
  }
}

/** The words for it inside a recording's rectangle. */
export function findingWords(state) {
  if (typeof state === "number") return `음을 찾는 중 ${Math.round(state * 100)}%`;
  return state === "none" ? "음을 찾지 못했어요" : "";
}
