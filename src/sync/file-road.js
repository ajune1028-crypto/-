// The files' own road (the owner, 26 December: "올리는 중 13%는 뭔… 자꾸 눈속임 할래? … 코드를 본질적인 것부터 짜야지").
// A song used to go to the room as letters do: cut into a hundred-odd small ops, one after another, resting between
// them, inside the room's own record. It took a minute, stopped when the room was left, and everyone who opened the
// room had to be handed every song before they saw anything. Now a file goes by itself: a few big pieces side by
// side, its head last, so a file that is there is whole; the room's record only holds its name (core/files.js `fput`).
//
//   files/<name>            { n, type, size, at }   the head, written last
//   files/<name>/parts/<i>  { i, data }             piece i of n, base64
//
// One file is kept once, whatever rooms it stands in: put into another room, only its name goes there.
// A transport that has a road says so with `files`; the app asks for no more than put, get, has and head.

export const ROAD_PART_CHARS = 240000; // the trial's store takes documents of 256 KiB
const NAME = /^[A-Za-z0-9_.~:@+-]{2,150}$/;
const HOPELESS = new Set(["invalid_argument", "quota_exceeded", "revoked", "not_granted", "capability_disabled", "capability_removed", "transform_error"]);

const rest = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class FileRoad {
  /** driver: write(name, i, body) and read(name, i) → body or null; i is null for the head. pieces(name) → how many lie there, where it can be asked. */
  constructor(driver, { atOnce = 4, tries = 6, waitMs = 500 } = {}) {
    this.driver = driver;
    this.atOnce = atOnce;
    this.tries = tries;
    this.waitMs = waitMs;
    this.heads = new Map(); // name → head of one known to be there
    this.going = new Map(); // name → Promise
  }

  /** One call, tried again while the store is only busy or out of reach; what can never work is told at once. */
  async again(fn) {
    for (let n = 0; ; n++) {
      try {
        return await fn();
      } catch (err) {
        if (HOPELESS.has(err?.code) || n + 1 >= this.tries) throw err;
        await rest(this.waitMs * 2 ** n * (0.7 + Math.random() * 0.6));
      }
    }
  }

  /** { n, type, size } of a file that is there (all of it), or null. */
  async head(name) {
    if (!NAME.test(name)) return null;
    const known = this.heads.get(name);
    if (known) return known;
    const head = await this.again(() => this.driver.read(name, null));
    if (!head || !Number.isInteger(head.n) || head.n < 1 || typeof head.type !== "string") return null;
    this.heads.set(name, head);
    return head;
  }

  /** Asked anew, not remembered: its head is there, and every piece of it. */
  async whole(name) {
    if (!NAME.test(name)) return false;
    const head = await this.again(() => this.driver.read(name, null));
    if (!Number.isInteger(head?.n) || head.n < 1) return false;
    if (!this.driver.pieces) return true;
    return (await this.again(() => this.driver.pieces(name))) >= head.n;
  }

  async has(name) {
    return !!(await this.head(name));
  }

  /**
   * Puts a file there; resolves once all of it is. `done`: pieces that went before it was cut short; onPart(i) as
   * each goes, so whoever sends it can remember.
   */
  put(name, { type, data }, { done = null, onPart = () => {} } = {}) {
    if (!NAME.test(name) || typeof data !== "string" || !data) return Promise.reject(new Error("no file"));
    if (!this.going.has(name)) {
      this.going.set(name, this.send(name, type, data, done, onPart).finally(() => this.going.delete(name)));
    }
    return this.going.get(name);
  }

  async send(name, type, data, done, onPart) {
    if (await this.head(name)) return;
    const n = Math.ceil(data.length / ROAD_PART_CHARS);
    const left = [];
    for (let i = 0; i < n; i++) if (!done?.has(i)) left.push(i);
    const one = async () => {
      while (left.length) {
        const i = left.shift();
        await this.again(() => this.driver.write(name, i, { i, data: data.slice(i * ROAD_PART_CHARS, (i + 1) * ROAD_PART_CHARS) }));
        onPart(i);
      }
    };
    await Promise.all(Array.from({ length: Math.min(this.atOnce, left.length) }, one));
    const head = { n, type, size: data.length, at: Date.now() };
    await this.again(() => this.driver.write(name, null, head));
    this.heads.set(name, head);
  }

  /** { type, data } or null when it is not there. */
  async get(name) {
    const head = await this.head(name);
    if (!head) return null;
    const parts = new Array(head.n);
    let next = 0;
    const one = async () => {
      while (next < head.n) {
        const i = next++;
        parts[i] = (await this.again(() => this.driver.read(name, i)))?.data;
      }
    };
    await Promise.all(Array.from({ length: Math.min(this.atOnce, head.n) }, one));
    return parts.every((p) => typeof p === "string") ? { type: head.type, data: parts.join("") } : null;
  }
}
