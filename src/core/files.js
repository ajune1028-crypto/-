// Files that travel with a room: a room's background photo, a recording hidden
// in words. A file is base64 text cut into parts, one op each, so every part
// fits the smallest store a room may use; a file is whole once all its parts
// are there, whatever order they came in.
//
//   fpart { id, f, i, n, type, data, by }   part i of n of file f (f = part 0's id)
//
// A file's first part may carry a `name`: a recording's own key, under which every device that
// has the song can find its sound (ui/share-take.js). Of two files with one name (two devices
// sent the same recording at once, or a sending cut short and sent again whole) the first whole
// one (by id) is it, everywhere; before any is whole, the first begun is the one to finish.

import { validId, cmpId } from "./crdt.js";

export const FILE_PART_CHARS = 40000;
// 9.6 million characters, about 7.2 MB: a take of fifteen minutes at 16 kHz, thirty at 8 kHz (a whole song
// put into a song room used to be over the old 64 parts, about four minutes, and never reached anyone).
export const MAX_FILE_PARTS = 240;
// A recording put in as a file travels as that same file (its own bytes: every device reads the
// same sound); a take made in the app, or a file too big or of another kind, as audio/adpcm.
export const FILE_TYPES = ["image/jpeg", "image/png", "image/webp", "audio/adpcm", "audio/mp4", "audio/mpeg", "audio/aac", "audio/wav"];
const MAX_UNKNOWN = 100;
const BASE64 = /^[A-Za-z0-9+/=]*$/;

export class FileDoc {
  constructor() {
    this.version = 0;
    this.files = new Map(); // f → { type, n, by, parts: Map(i → data) }
    this.names = new Map(); // name → [f…] every file sent under it, by id
    this.seen = new Set();
    this.unknown = [];
    this.maxN = 0;
  }

  apply(op) {
    if (!op || typeof op !== "object" || op.t !== "fpart" || !validId(op.id) || !validId(op.f)) return this.setAside(op);
    if (this.seen.has(op.id)) return "dup";
    const ok = Number.isInteger(op.n) && op.n >= 1 && op.n <= MAX_FILE_PARTS && Number.isInteger(op.i) && op.i >= 0 && op.i < op.n &&
      FILE_TYPES.includes(op.type) && typeof op.data === "string" && op.data.length <= FILE_PART_CHARS && BASE64.test(op.data) &&
      typeof op.by === "string" && op.by.length <= 40 &&
      (op.name === undefined || (op.i === 0 && typeof op.name === "string" && op.name.length > 0 && op.name.length <= 80));
    if (!ok) return this.setAside(op);
    let file = this.files.get(op.f);
    if (!file) this.files.set(op.f, (file = { type: op.type, n: op.n, by: op.by, parts: new Map() }));
    if (file.type !== op.type || file.n !== op.n) return this.setAside(op);
    if (!file.parts.has(op.i)) file.parts.set(op.i, op.data);
    if (op.name !== undefined) {
      const list = this.names.get(op.name) || [];
      if (!list.includes(op.f)) {
        list.push(op.f);
        list.sort(cmpId);
        this.names.set(op.name, list);
      }
    }
    this.seen.add(op.id);
    this.version++;
    const n = Number(op.id.slice(0, op.id.indexOf("@")));
    if (n > this.maxN) this.maxN = n;
    return "applied";
  }

  applyAll(ops) {
    const before = this.version;
    for (const op of ops) this.apply(op);
    return this.version !== before;
  }

  setAside(op) {
    if (this.unknown.length < MAX_UNKNOWN) this.unknown.push(op);
    return "unknown";
  }

  /** { type, data, by } once every part has come; null before. */
  file(f) {
    const file = this.files.get(f);
    if (!file || file.parts.size < file.n) return null;
    let data = "";
    for (let i = 0; i < file.n; i++) data += file.parts.get(i);
    return { type: file.type, data, by: file.by };
  }

  /** How much of a file has come, 0 to 1 (0 for one never heard of). */
  progress(f) {
    const file = this.files.get(f);
    return file ? file.parts.size / file.n : 0;
  }

  /**
   * The file a name stands for (its id): the first whole one sent under it, else the first begun
   * (the one still coming); null when nothing was sent under it.
   */
  nameOf(name) {
    const list = this.names.get(name);
    if (!list) return null;
    return list.find((f) => this.progress(f) >= 1) || list[0];
  }

  /** The file sent under a name, once whole; null before (or when there is none). */
  named(name) {
    const f = this.nameOf(name);
    return f ? this.file(f) : null;
  }

  /** How much of the file sent under a name has come, 0 to 1 (the one furthest along). */
  namedProgress(name) {
    const list = this.names.get(name);
    return list ? Math.max(...list.map((f) => this.progress(f))) : 0;
  }
}

/**
 * The file sent under a name that is not whole yet: { f, n, type, missing: [part indexes] }; null when
 * there is none or it is whole. (A sending cut short is finished with `partOps` by the device that has it.)
 */
export function missingParts(doc, name) {
  const f = doc.nameOf(name);
  const file = f && doc.files.get(f);
  if (!file || file.parts.size >= file.n) return null;
  const missing = [];
  for (let i = 0; i < file.n; i++) if (!file.parts.has(i)) missing.push(i);
  return { f, n: file.n, type: file.type, missing };
}

/** Ops for some parts of a file already begun (`f`, its `n` parts of `data`): the ones in `only`. */
export function partOps(clock, { f, n, type, data, by, only }) {
  if (Math.max(1, Math.ceil(data.length / FILE_PART_CHARS)) !== n) return [];
  return only.map((i) => ({ t: "fpart", id: clock.next(), f, i, n, type, data: data.slice(i * FILE_PART_CHARS, (i + 1) * FILE_PART_CHARS), by }));
}

/** The ops that carry a file; its id is the first part's id. */
export function fileOps(clock, { type, data, by, name }) {
  const n = Math.max(1, Math.ceil(data.length / FILE_PART_CHARS));
  if (n > MAX_FILE_PARTS) throw new Error("file too big");
  const ops = [];
  for (let i = 0; i < n; i++) {
    const id = clock.next();
    ops.push({ t: "fpart", id, f: i === 0 ? id : ops[0].id, i, n, type, data: data.slice(i * FILE_PART_CHARS, (i + 1) * FILE_PART_CHARS), by });
  }
  if (name) ops[0].name = String(name).slice(0, 80);
  return { ops, id: ops[0].id };
}
