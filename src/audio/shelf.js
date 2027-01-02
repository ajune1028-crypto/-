// Recordings read once and kept in hand while they may be played.
//
// Reading one costs: megabytes off the device's store, decoding, a buffer as long as the take. So each is
// read once, those that may be played soon are read ahead one after another (never a whole room at a time),
// and only so much sound is held: what was used longest ago is let go first. Looking for one that is in
// hand never waits, so a player may ask at every tick.

// About ten minutes at 48 kHz (120 MB): a phone's page keeps running well under it.
const MOST_SAMPLES = 30e6;
// One that was nowhere is looked for again after this, even when nothing says it has come.
const AGAIN_MS = 4000;
// Between two sounds read ahead: the screen's turn.
const REST_MS = 40;

export class SoundShelf {
  /**
   * read(key) → a promise of the sound (anything with a `length` in samples), or null when it is nowhere yet
   * sign(key) → changes when it is worth looking again for one that was nowhere
   * changed(key) → one has come into hand, or was looked for in vain
   */
  constructor({ read, sign = () => "", changed = () => {}, now = () => Date.now(), most = MOST_SAMPLES, again = AGAIN_MS, rest = REST_MS }) {
    Object.assign(this, { read, sign, changed, now, most, again, rest });
    this.sounds = new Map(); // key → sound; the one used longest ago first
    this.reading = new Map(); // key → promise of it
    this.none = new Map(); // key → { at, sign }: looked for and found nowhere then
    this.wanted = new Set(); // what may be played soon: not let go
    this.queue = []; // of those, what is still to be read, in order
    this.held = 0; // samples in hand
    this.running = false;
    this.closed = false;
  }

  /** Something is being read (or waits its turn). */
  get busy() {
    return this.running || this.reading.size > 0;
  }

  /** The sound in hand, or null. Never waits. */
  get(key) {
    const sound = this.sounds.get(key);
    if (!sound) return null;
    this.sounds.delete(key);
    this.sounds.set(key, sound);
    return sound;
  }

  /** The sound in hand; when it is not, null now, and it begins to be read. */
  ask(key) {
    const sound = this.get(key);
    if (!sound && key && !this.closed && !this.reading.has(key) && !this.nowhere(key)) this.load(key);
    return sound;
  }

  /** Looked for a moment ago and found nowhere, with nothing new of it since. */
  nowhere(key) {
    const was = this.none.get(key);
    return !!was && was.sign === this.sign(key) && this.now() - was.at < this.again;
  }

  /** "here", "reading", "none" (nowhere yet) or "" (not looked for). */
  state(key) {
    return this.sounds.has(key) ? "here" : this.reading.has(key) ? "reading" : this.nowhere(key) ? "none" : "";
  }

  /** A promise of the sound, or of null when it is nowhere. Read once, however many ask. */
  load(key) {
    const sound = this.get(key);
    if (sound || !key || this.closed) return Promise.resolve(sound || null);
    const under = this.reading.get(key);
    if (under) return under;
    const sign = this.sign(key);
    let reading;
    try {
      reading = Promise.resolve(this.read(key));
    } catch (err) {
      reading = Promise.reject(err);
    }
    const p = reading.then((s) => s || null, () => null).then((s) => {
      this.reading.delete(key);
      if (this.closed) return null;
      if (s) this.put(key, s);
      else this.none.set(key, { at: this.now(), sign });
      this.changed(key);
      return s;
    });
    this.reading.set(key, p);
    return p;
  }

  /**
   * Waits until these are in hand, `ms` at the most; one known to be nowhere is not waited for. Resolves to
   * the ones that are not here.
   */
  async soon(keys, ms) {
    const all = [...new Set(keys)].filter((key) => key && !this.get(key));
    const coming = all.filter((key) => !this.nowhere(key)).map((key) => this.load(key));
    if (coming.length) {
      let timer = 0;
      await Promise.race([Promise.all(coming), new Promise((resolve) => { timer = setTimeout(resolve, ms); })]);
      clearTimeout(timer);
    }
    return all.filter((key) => !this.sounds.has(key));
  }

  /** What may be played soon, soonest first: read one after another, and not let go while it is wanted. */
  ahead(keys) {
    this.wanted = new Set(keys.filter(Boolean));
    this.queue = [...this.wanted].filter((key) => !this.sounds.has(key));
    if (!this.running) this.readOn();
  }

  async readOn() {
    this.running = true;
    while (this.queue.length && !this.closed) {
      this.letGo(this.most - 1);
      if (this.held >= this.most) break; // enough in hand: the rest when what is coming up has moved on
      const key = this.queue.shift();
      if (this.sounds.has(key) || this.nowhere(key)) continue;
      await this.load(key);
      await new Promise((resolve) => setTimeout(resolve, this.rest));
    }
    this.running = false;
  }

  /** One just made or found by another way. */
  put(key, sound) {
    if (!key || !sound || this.closed) return;
    this.held += sound.length - (this.sounds.get(key)?.length || 0);
    this.sounds.delete(key);
    this.sounds.set(key, sound);
    this.none.delete(key);
    this.letGo(this.most, key);
  }

  /** Down to `most` samples: what was used longest ago goes first, never what may be played soon. */
  letGo(most, keep = null) {
    for (const [key, sound] of this.sounds) {
      if (this.held <= most) return;
      if (key === keep || this.wanted.has(key)) continue;
      this.sounds.delete(key);
      this.held -= sound.length;
    }
  }

  close() {
    this.closed = true;
    this.queue = [];
    this.sounds.clear();
    this.held = 0;
  }
}
