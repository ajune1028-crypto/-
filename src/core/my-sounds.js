// 나의 자리의 녹음 (the owner, 3 December: "녹음되거나 어떤 거 들어보려고 할 때… 나오게끔… 녹음이 저장되는
// 방식… 원본이 없다고 뜬다고"). Every take I make or bring in keeps a sealed copy in my code's place
// (sync/me-place.js): some views keep nothing on the device (the Claude app's page never answers its
// device store, so a take lived in memory and was gone when the page opened again), and a take must
// play wherever I have the code ("이걸 알면 어디서든 당신의 모든 것").
//
//   sc { k, at, dev, sealed }   a take's card (name, length, notes, peaks…), sealed; the newest wins
//   sp { k, i, n, sealed }      part i of n of its sound (ADPCM at 16 kHz, base64), sealed
//   sr { k, name }              all of its sound stands on the files' own road (sync/file-road.js): sealed under
//                               `name`, or, with an empty name, as the file a room already has
//   sx { k, at }                taken out of 비서: hides the cards that are not newer than it
//
// Ops may come in any order and any number of times; what they say is the same.

export const SOUND_PART_CHARS = 30000; // sealed it is about 40,000: one chunk of the trial store (48,000)
export const MAX_SOUND_PARTS = 320; // 9.6 million characters: about fifteen minutes at 16 kHz
const SEALED_MAX = Math.ceil(SOUND_PART_CHARS * 1.4) + 200;
const KEY = /^[a-z0-9]{2,40}$/;
const SEALED = /^v1\.[A-Za-z0-9+/=]+$/;
const ROAD = /^(me-[A-Za-z0-9_-]{4,140})?$/;
const DEV = /^[A-Za-z0-9_-]{1,40}$/;

const sealedOk = (s, max) => typeof s === "string" && s.length <= max && SEALED.test(s);
const timeOk = (t) => Number.isSafeInteger(t) && t >= 0;

export class MySounds {
  constructor() {
    this.cards = new Map(); // k → { k, at, dev, sealed } (the newest)
    this.gone = new Map(); // k → at
    this.sounds = new Map(); // k → { n, parts: Map(i → sealed) }
    this.road = new Map(); // k → name of the whole file on the road ("": the one a room has)
    this.version = 0;
    this.unknown = 0;
  }

  apply(op) {
    if (!op || typeof op !== "object" || typeof op.k !== "string" || !KEY.test(op.k)) return this.setAside();
    if (op.t === "sc") {
      if (!timeOk(op.at) || typeof op.dev !== "string" || !DEV.test(op.dev) || !sealedOk(op.sealed, 200000)) return this.setAside();
      const was = this.cards.get(op.k);
      // The newest card; at the same moment the one whose device and seal sort first, the same everywhere.
      if (was && (was.at > op.at || (was.at === op.at && (was.dev + was.sealed) <= (op.dev + op.sealed)))) return "kept";
      this.cards.set(op.k, { k: op.k, at: op.at, dev: op.dev, sealed: op.sealed });
      this.version++;
      return "applied";
    }
    if (op.t === "sp") {
      const ok = Number.isInteger(op.n) && op.n >= 1 && op.n <= MAX_SOUND_PARTS && Number.isInteger(op.i) && op.i >= 0 && op.i < op.n && sealedOk(op.sealed, SEALED_MAX);
      if (!ok) return this.setAside();
      let sound = this.sounds.get(op.k);
      if (!sound) this.sounds.set(op.k, (sound = { n: op.n, parts: new Map() }));
      // Two devices sent the same take (cut the same way, so the same count): the first part of each place wins.
      if (sound.n !== op.n) return this.setAside();
      if (sound.parts.has(op.i)) return "dup";
      sound.parts.set(op.i, op.sealed);
      this.version++;
      return "applied";
    }
    if (op.t === "sr") {
      if (typeof op.name !== "string" || !ROAD.test(op.name)) return this.setAside();
      const was = this.road.get(op.k);
      if (was !== undefined && was <= op.name) return "kept"; // the same one everywhere: a room's own first
      this.road.set(op.k, op.name);
      this.version++;
      return "applied";
    }
    if (op.t === "sx") {
      if (!timeOk(op.at)) return this.setAside();
      if ((this.gone.get(op.k) ?? -1) >= op.at) return "kept";
      this.gone.set(op.k, op.at);
      this.version++;
      return "applied";
    }
    return this.setAside();
  }

  applyAll(ops) {
    const before = this.version;
    for (const op of ops || []) this.apply(op);
    return this.version !== before;
  }

  setAside() {
    this.unknown++;
    return "unknown";
  }

  /** Taken out of 비서 (and not made again since). */
  isGone(k) {
    const gone = this.gone.get(k);
    if (gone === undefined) return false;
    const card = this.cards.get(k);
    return !card || card.at <= gone;
  }

  /** The takes still in 비서, newest first: [{ k, at, dev, sealed }]. */
  list() {
    return [...this.cards.values()].filter((c) => !this.isGone(c.k)).sort((a, b) => b.at - a.at || (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
  }

  /** How much of a take's sound is here, 0 to 1; null when none of it is. */
  progress(k) {
    if (this.road.has(k)) return 1;
    const sound = this.sounds.get(k);
    return sound ? sound.parts.size / sound.n : null;
  }

  /** Every part of a take's sound in order (still sealed), or null while one is missing. */
  whole(k) {
    const sound = this.sounds.get(k);
    if (!sound || sound.parts.size < sound.n) return null;
    return Array.from({ length: sound.n }, (_, i) => sound.parts.get(i));
  }
}

/** A take's card. */
export function cardOp(k, sealed, { at, dev }) {
  return { t: "sc", k, at, dev, sealed };
}

/** Its sound, already cut and sealed part by part. */
export function partOps(k, sealedParts) {
  return sealedParts.map((sealed, i) => ({ t: "sp", k, i, n: sealedParts.length, sealed }));
}

/** All of its sound is on the road, under this name ("": as the file a room has). */
export function roadOp(k, name) {
  return { t: "sr", k, name };
}

/** Taken out of 비서. */
export function goneOp(k, at) {
  return { t: "sx", k, at };
}

/** Base64 text cut into parts of at most `size` characters (an empty text is one empty part). */
export function cutParts(text, size = SOUND_PART_CHARS) {
  if (!text) return [""];
  const parts = [];
  for (let i = 0; i < text.length; i += size) parts.push(text.slice(i, i + size));
  return parts;
}
