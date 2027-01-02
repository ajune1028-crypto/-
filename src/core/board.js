// The whiteboard: cards on a big surface, and 잇기 lines that say in which
// order the song cards play.
//
// Cards (items) are notes (text) or songs (a sound's notes and waveform,
// carried in the card, so a board plays on its own). Lines (links) join one
// card to the next; each card has at most one line out and one in, and lines
// never loop. Unjoined song cards play from the leftmost; a chain plays where
// its first card stands. Lines are numbered in playing order and coloured
// 빨주노초파남보검 in turn.
//
//   item  { id, kind, x, y, data, by, at }      note, song or photo; kept forever, hidden by irm
//   iset  { id, i, f: { x, y, w, text… } }      per field, larger id wins (a photo's frame and round too)
//   irm   { id, i, n }                          removes counter, odd = hidden
//   link  { id, a, b, by }                      a then b
//   lrm   { id, l, n }                          removes counter for a line
//   with  { id, a, b, at, by, c }               b sounds together with a, from `at` ms after a starts (removed by lrm too)
//   lcol  { id, l, c }                          the colour of a line, larger id wins
//   slot  { id, n, pairs, withs, by }           a saved order (잇기 순서 칸), latest wins
//   cur   { id, n }                             the slot the board stands in (null: none), larger id wins
//   lasso { id, pts: [x, y, x, y…], by }        올가미: a loop; only the cards inside play
//   lamv  { id, la, x, y }                      where a loop stands (an offset), larger id wins
//   larm  { id, la, n }                         removes counter for a loop

import { cmpId, validId, Clock } from "./crdt.js";
import { filmOk } from "./film.js";
import { boxTurned, cutOk, photoRise, shownOf } from "./hold.js";
import { SongDoc, MAX_ROWS, CLIP_SPEEDS, PEAK_MS, isNoteTuple, packNote, unpackNote, EDGE_SLIVER_MS } from "./song.js";
import { fromBase64, toBase64 } from "./b64.js";
import { INK_COLORS } from "./ink.js";

/** One round of turns: 빨 주 노 초 파 남 보, four that lie between those (분홍 연두 청록 하늘), and 검 for the twelfth. From the thirteenth on it begins again. */
export const ORDER_COLORS = ["#e5484d", "#f2802a", "#e8b422", "#2f9e5b", "#2f7bf0", "#3b45c4", "#9a4fd8", "#e867ab", "#8dbb2c", "#16a39c", "#3fb1ee", "#2b2b30"];
/** The same order in soft pastel. */
export const PASTEL_COLORS = ["#f4a3a6", "#f8c29a", "#f2d98a", "#9fd8b2", "#9cc4f7", "#a9b0ea", "#cfaaf0", "#f5b0d6", "#cbe08e", "#8fd5cf", "#a5dcf8", "#9a9aa3"];
/** How long after a card starts another may start with it (an hour). */
const MAX_AT = 3600000;
const isLineColor = (c) => c === null || (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c));
export const ITEM_KINDS = ["note", "song", "photo"];
/** A picture on the board is a small JPEG/PNG/WebP kept in the card (as a text room's hidden photo). */
export const MAX_PHOTO_CHARS = 60000;

/**
 * The colour of order line n (1, 2, 3…): 무지개 (default), 파스텔, one colour of the person's own, or
 * one colour chosen on the wheel ("own": `own`, a #rrggbb; 무지개 while there is none).
 */
export function orderColor(n, style = "rainbow", mine = ORDER_COLORS[4], own = null) {
  if (style === "mine") return mine;
  if (style === "own" && /^#[0-9a-f]{6}$/i.test(own || "")) return own.toLowerCase();
  const list = style === "pastel" ? PASTEL_COLORS : ORDER_COLORS;
  return list[(n - 1) % list.length];
}
const MAX_UNKNOWN = 300;
const MAX_ALSO = 400; // things a loop holds by a touch
const MAX_LOOP_POINTS = 300;
const MAX_MS = 600000;
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isText = (v, max) => typeof v === "string" && v.length <= max;

const FIELD_OK = {
  x: (v) => isInt(v, -1000000, 1000000),
  y: (v) => isInt(v, -1000000, 1000000),
  w: (v) => isInt(v, 60, 20000), // a song card may be stretched long in time (노래)
  text: (v) => isText(v, 4000),
  muted: (v) => typeof v === "boolean",
  // Plain text on the board: its colour (the ink colours) and size (1 small, 2, 3 large).
  color: (v) => INK_COLORS.includes(v),
  size: (v) => v === 1 || v === 2 || v === 3,
  // Words made larger or smaller by hand: their letters in tenths of a pixel; null: as `size` says.
  fs: (v) => v === null || isInt(v, 40, 8000),
  // Any card's colour of its own: a people colour (0-7); null: the colour of whoever placed it.
  tint: (v) => v === null || isInt(v, 0, 7),
  // A song card's own speed (as a clip's): it plays that many times as fast, pitch kept.
  speed: (v) => CLIP_SPEEDS.includes(v),
  // false: a song card's harmony notes (화음) are left out; the tune alone plays.
  chords: (v) => typeof v === "boolean",
  // A song card's notes after 음 편집 or the like; checked against the card's kind once it is known.
  data: (v) => !!v && typeof v === "object" && !Array.isArray(v),
  // A photo card's look: false takes away its frame (the colour round it and the paper behind it) or
  // its round corners (the owner: "색깔을 없애거나 둥글게를 없애거나").
  frame: (v) => typeof v === "boolean",
  round: (v) => typeof v === "boolean",
  // Turned by hand, in tenths of a degree, about its own middle (x, y, w stay those of it upright).
  turn: (v) => isInt(v, -1800, 1800),
  // The part of a photo that is seen, in thousandths: [left, top, right, bottom]; null: all of it. w is the part's width.
  cut: cutOk,
  // Over or under the others where they lie on one another: higher is nearer; the same: the later card.
  z: (v) => isInt(v, -1000000, 1000000),
};
/** What a card has of these when nothing was said. */
const PLAIN = { turn: 0, cut: null, z: 0 };

/** A song card is as wide as its song is long: 60 px a second, 120 to 960. */
export function songWidth(dur) {
  return Math.min(960, Math.max(120, Math.round((dur / 1000) * 60)));
}

function validPairs(pairs, count) {
  if (pairs === undefined) return true;
  if (!Array.isArray(pairs) || pairs.length > count) return false;
  return pairs.every((x) => Array.isArray(x) && x.length === 2 && isInt(x[0], 0, count - 1) && isInt(x[1], 0, 127));
}
const validScale = (sc) => sc === undefined || (Array.isArray(sc) && sc.length === 2 && isInt(sc[0], 0, 11) && (sc[1] === 0 || sc[1] === 1));

function validData(kind, d) {
  if (!d || typeof d !== "object" || Array.isArray(d)) return false;
  if (kind === "note") return isText(d.text, 4000);
  if (kind === "photo") {
    // src: the small picture in the card; file: the full picture's key in the room's files; alpha: it has see-through parts.
    // video, dur: the card holds a film, src its first picture: its key among the files, and how long it is (ms). A version
    // that knows no films shows the picture.
    return typeof d.src === "string" && d.src.length <= MAX_PHOTO_CHARS && /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(d.src) &&
      isInt(d.w, 1, 4096) && isInt(d.h, 1, 4096) && (d.file === undefined || isText(d.file, 80)) && (d.alpha === undefined || typeof d.alpha === "boolean") &&
      filmOk(d);
  }
  return isInt(d.dur, 1, MAX_MS) && typeof d.peaks === "string" && d.peaks.length <= 40000 &&
    Array.isArray(d.notes) && d.notes.length <= 3000 &&
    d.notes.every((n) => isNoteTuple(n, MAX_MS)) &&
    (d.name === undefined || isText(d.name, 60)) && (d.blob === undefined || isText(d.blob, 80)) &&
    // Where in the recording (`blob`) this sound begins, in ms: a part of a take is still that take.
    (d.offset === undefined || isInt(d.offset, 0, MAX_MS)) &&
    validPairs(d.sung, d.notes.length) && validPairs(d.meant, d.notes.length) && validScale(d.scale);
}

/**
 * A song card's data from a sound (notes in seconds, as the analysis and the clipboard keep them).
 * A note's `s` (what was sung plainly, where the key meant differs) is kept as `sung` pairs, and the
 * key as `scale`, so the card can switch between 조에 맞춰 and 부른 그대로. `offset` (ms): where in the
 * recording it begins, when it is a part of one.
 */
export function songCardData({ duration, notes, peaks, name, blob, scale, offset = 0 }) {
  const ms = (s) => Math.max(0, Math.round(s * 1000));
  const kept = notes.slice(0, 3000);
  const data = {
    dur: Math.max(1, ms(duration)), peaks: peaks || "",
    notes: kept.map(packNote),
  };
  const sung = [];
  kept.forEach((n, i) => { if (Number.isInteger(n.s) && n.s !== Math.round(n.p) && n.s >= 0 && n.s <= 127) sung.push([i, n.s]); });
  if (sung.length) data.sung = sung;
  if (scale && isInt(scale.tonic, 0, 11)) data.scale = [scale.tonic, scale.minor ? 1 : 0];
  if (name) data.name = String(name).slice(0, 60);
  if (blob) data.blob = blob;
  if (blob && offset > 0) data.offset = Math.round(offset);
  return data;
}

/**
 * A song card's notes in seconds as a song room keeps a take's: the keys meant, with what was sung
 * as `s` where it differs (so there, too, what was sung plays and 음 다듬기 can reach the keys meant).
 */
export function cardNotes(d) {
  const notes = d.notes.map(unpackNote);
  for (const [i, k] of d.sung || []) if (notes[i]) notes[i].s = k;
  for (const [i, k] of d.meant || []) if (notes[i] && notes[i].p !== k) { notes[i].s = notes[i].p; notes[i].p = k; }
  return notes;
}

/**
 * A song card's data as it plays: what was sung (the owner's own take: 81 of 83 notes are the voice's
 * own sung plainly, 51 in the take's key), the keys meant kept as `meant` pairs. Cards kept the other
 * way (the keys meant, what was sung as `sung`) are read so too.
 */
const sungData = new WeakMap();
export function playsSung(d) {
  if (!d || !Array.isArray(d.sung) || !d.sung.length) return d;
  let out = sungData.get(d);
  if (out) return out;
  const notes = d.notes.map((n) => n.slice());
  const meant = [];
  for (const [i, k] of d.sung) {
    if (!notes[i]) continue;
    meant.push([i, notes[i][2]]);
    notes[i][2] = k;
  }
  out = { ...d, notes, meant };
  delete out.sung;
  sungData.set(d, out);
  return out;
}

/** A song card's key ({ tonic, minor }) or null. */
export const cardScale = (d) => (Array.isArray(d.scale) ? { tonic: d.scale[0], minor: d.scale[1] === 1 } : null);


/**
 * A song card's data for the part of a sound a clip plays: the clipboard's
 * { source (notes in seconds), offset, length (ms) }. The recording comes with it, whole or not: a
 * part says where in the recording it begins (the owner, 12 December: "분할을 하면… 소리가 안 나와").
 */
export function cardFromClip({ source, offset, length }) {
  const lo = offset / 1000;
  const hi = (offset + length) / 1000;
  const notes = source.notes
    .map((n) => ({ ...n, sung: n.s, s: Math.max(n.t, lo), e: Math.min(n.t + n.d, hi) }))
    .filter((n) => n.e - n.s >= 0.02)
    .map((n) => ({ t: n.s - lo, d: n.e - n.s, p: n.p, v: n.v, ...(n.h ? { h: true } : {}), ...(n.sung !== undefined ? { s: n.sung } : {}) }));
  const bytes = fromBase64(source.peaks || "");
  const peaks = toBase64(bytes.subarray(Math.floor(offset / PEAK_MS), Math.ceil((offset + length) / PEAK_MS)));
  return songCardData({ duration: length / 1000, notes, peaks, name: source.name, blob: source.blob, scale: source.scale, offset });
}

/**
 * The way back: a song card's sound as a song room keeps one, { source, offset, length } (what
 * `cardFromClip` takes). A part of a recording becomes a sound as long as from the recording's start to
 * the part's end, with the clip on the part, so it is read from its own place there as here. What lies
 * before the part is not known: its waveform is still.
 */
export function clipFromCard(d) {
  const offset = d.offset || 0;
  let peaks = d.peaks || "";
  if (offset) {
    const bytes = fromBase64(peaks);
    const before = Math.floor(offset / PEAK_MS);
    const all = new Uint8Array(before + bytes.length);
    all.set(bytes, before);
    peaks = toBase64(all);
  }
  const source = {
    duration: (offset + d.dur) / 1000, peaks, name: d.name || undefined, blob: d.blob || undefined, scale: cardScale(d) || undefined,
    notes: cardNotes(d).map((n) => ({ ...n, t: (Math.round(n.t * 1000) + offset) / 1000 })),
  };
  return { source, offset, length: d.dur };
}

/**
 * The notes found (seconds, over the whole recording) in a song card that was put on without any: the ones of its
 * own part. { ops } (no undo step: nothing the hand did), empty when there is nothing to give.
 */
export function foundCardNotesOps(clock, board, id, { notes, scale }) {
  const item = board.item(id);
  if (!item || item.kind !== "song" || item.data.notes.length || !notes?.length) return { ops: [] };
  const d = item.data;
  const part = cardFromClip({ source: { notes, peaks: "", scale }, offset: d.offset || 0, length: d.dur });
  if (!part.notes.length) return { ops: [] };
  const data = { ...d, notes: part.notes };
  for (const k of ["sung", "scale"]) if (part[k]) data[k] = part[k];
  clock.atLeast(board.maxN);
  return { ops: [{ t: "iset", id: clock.next(), i: id, f: { data } }] };
}

/**
 * A sound as 비서 keeps one ({ name, dur and notes in seconds, peaks, blob, scale, and `offset` in ms when it
 * is a part of a recording }) as a song card's data, and as a song room takes one: { source, offset, length }.
 */
export function cardFromSound(sound) {
  return songCardData({ duration: sound.dur, notes: sound.notes || [], peaks: sound.peaks, name: sound.name || undefined, blob: sound.blob || undefined, scale: sound.scale || undefined, offset: sound.offset || 0 });
}
export const clipFromSound = (sound) => clipFromCard(cardFromSound(sound));

/** The way back: a song card's sound as 비서 keeps one. */
export function soundFromCard(d) {
  return { name: d.name || "녹음", dur: d.dur / 1000, notes: cardNotes(d), peaks: d.peaks || "", blob: d.blob || undefined, scale: cardScale(d) || undefined, ...(d.offset ? { offset: d.offset } : {}) };
}

/**
 * Where in a whole sound a part of it lies: ms from its start, or null when it is no part of it. Both are
 * { dur, peaks, notes: [[t, d, p], …] }. The waveform finds it (to 40 ms); the whole's own start or end,
 * or a note that is whole in both, says it to the ms. A sliver is looked for at the ends only: it could
 * be anywhere.
 */
export function placeIn(whole, part) {
  const hay = fromBase64(whole.peaks || "");
  const needle = fromBase64(part.peaks || "");
  const last = whole.dur - part.dur;
  if (last < 0 || !needle.length || needle.length > hay.length) return null;
  const fits = (i) => {
    for (let k = 0; k < needle.length; k++) if (hay[i + k] !== needle[k]) return false;
    return true;
  };
  if (fits(0)) return 0;
  if (fits(Math.floor(last / PEAK_MS))) return last;
  if (needle.length < 8) return null;
  for (let i = 1; i + needle.length <= hay.length; i++) {
    if (!fits(i)) continue;
    const near = i * PEAK_MS;
    for (const [t, , p] of part.notes || []) {
      if (!t) continue; // it may begin before the part does
      const same = (whole.notes || []).find((n) => n[2] === p && n[0] - t >= near && n[0] - t < near + PEAK_MS);
      if (same) return same[0] - t;
    }
    return near;
  }
  return null;
}

// Song data with its recording found again (one object for each, so a card is not drawn again for nothing).
const foundData = new WeakMap();
function withRecording(d, { blob, offset }) {
  let out = foundData.get(d);
  if (!out || out.blob !== blob || (out.offset || 0) !== offset) foundData.set(d, (out = { ...d, blob, ...(offset ? { offset } : {}) }));
  return out;
}

export class BoardDoc {
  constructor() {
    this.version = 0;
    this.byId = new Map();
    this.linksById = new Map();
    this.slotsByN = new Map(); // order slot number → { id, pairs }: the latest save wins
    this.standing = { n: null, id: null }; // the slot the board stands in
    this.lassosById = new Map(); // 올가미 loops
    this.waiting = new Map();
    this.seen = new Set();
    this.unknown = [];
    this.maxN = 0;
    this.cache = null;
    this.songs = 0; // song cards ever put here
    this.found = new Map(); // a card without its recording → { blob, offset } found again, or how many songs were looked through
  }

  apply(op) {
    const result = this.step(op);
    if (result === "applied") this.wake(op.id);
    return result;
  }

  applyAll(ops) {
    const before = this.version;
    for (const op of ops) this.apply(op);
    return this.version !== before;
  }

  step(op) {
    if (!op || typeof op !== "object" || !validId(op.id)) return this.setAside(op);
    if (this.seen.has(op.id)) return "dup";
    switch (op.t) {
      case "item": {
        if (!ITEM_KINDS.includes(op.kind) || !FIELD_OK.x(op.x) || !FIELD_OK.y(op.y) || !validData(op.kind, op.data) || !isText(op.by, 40) || !Number.isFinite(op.at)) return this.setAside(op);
        const fields = new Map([["x", { v: op.x, at: op.id }], ["y", { v: op.y, at: op.id }], ["w", { v: op.kind === "song" ? songWidth(op.data.dur) : 200, at: op.id }], ["muted", { v: false, at: op.id }]]);
        if (op.kind === "note") fields.set("text", { v: op.data.text, at: op.id });
        this.byId.set(op.id, { id: op.id, kind: op.kind, data: op.data, by: op.by, at: op.at, fields, rm: 0 });
        if (op.kind === "song") this.songs++;
        return this.done(op);
      }
      case "iset": {
        const f = op.f;
        const ok = validId(op.i) && f && typeof f === "object" && Object.keys(f).length > 0 && Object.entries(f).every(([k, v]) => FIELD_OK[k] && FIELD_OK[k](v));
        if (!ok) return this.setAside(op);
        const item = this.byId.get(op.i);
        if (!item) return this.wait(op.i, op);
        if ("data" in f && (item.kind !== "song" || !validData("song", f.data))) return this.setAside(op);
        for (const [k, v] of Object.entries(f)) {
          const cur = item.fields.get(k);
          if (!cur || cmpId(op.id, cur.at) > 0) item.fields.set(k, { v, at: op.id });
        }
        return this.done(op);
      }
      case "irm":
      case "lrm":
      case "larm": {
        const target = op.t === "irm" ? op.i : op.t === "lrm" ? op.l : op.la;
        if (!validId(target) || !isInt(op.n, 1, 1e9)) return this.setAside(op);
        const thing = (op.t === "irm" ? this.byId : op.t === "lrm" ? this.linksById : this.lassosById).get(target);
        if (!thing) return this.wait(target, op);
        if (op.n > thing.rm) thing.rm = op.n;
        return this.done(op);
      }
      case "slot": {
        const ok = isInt(op.n, 1, 9) && Array.isArray(op.pairs) && op.pairs.length <= 300 && isText(op.by, 40) &&
          op.pairs.every((pair) => Array.isArray(pair) && pair.length === 2 && validId(pair[0]) && validId(pair[1]));
        if (!ok) return this.setAside(op);
        const cur = this.slotsByN.get(op.n);
        const withs = op.withs ?? [];
        if (!Array.isArray(withs) || withs.length > 300 || !withs.every((w) => Array.isArray(w) && validId(w[0]) && validId(w[1]) && isInt(w[2], 0, MAX_AT) && isLineColor(w[3] ?? null))) return this.setAside(op);
        if (op.name !== undefined && !(typeof op.name === "string" && op.name.length <= 30)) return this.setAside(op);
        if (!cur || cmpId(op.id, cur.id) > 0) this.slotsByN.set(op.n, { id: op.id, pairs: op.pairs.map((pair) => [pair[0], pair[1]]), withs: withs.map((w) => [w[0], w[1], w[2], w[3] ?? null]), gone: op.gone === true, name: op.name || "" });
        return this.done(op);
      }
      case "lasso": {
        const ok = Array.isArray(op.pts) && op.pts.length >= 6 && op.pts.length <= MAX_LOOP_POINTS * 2 && op.pts.length % 2 === 0 &&
          op.pts.every((v) => isInt(v, -1000000, 1000000)) && isText(op.by, 40) &&
          (op.also === undefined || (Array.isArray(op.also) && op.also.length <= MAX_ALSO && op.also.every(validId)));
        if (!ok) return this.setAside(op);
        this.lassosById.set(op.id, { id: op.id, pts: op.pts.slice(), by: op.by, also: op.also?.slice() || [], x: 0, y: 0, at: op.id, rm: 0 });
        return this.done(op);
      }
      case "lacl": {
        if (!validId(op.la) || !FIELD_OK.tint(op.tint)) return this.setAside(op);
        const loop = this.lassosById.get(op.la);
        if (!loop) return this.wait(op.la, op);
        if (!loop.tat || cmpId(op.id, loop.tat) > 0) Object.assign(loop, { tint: op.tint, tat: op.id });
        return this.done(op);
      }
      case "lamv": {
        if (!validId(op.la) || !FIELD_OK.x(op.x) || !FIELD_OK.y(op.y)) return this.setAside(op);
        const loop = this.lassosById.get(op.la);
        if (!loop) return this.wait(op.la, op);
        if (cmpId(op.id, loop.at) > 0) Object.assign(loop, { x: op.x, y: op.y, at: op.id });
        return this.done(op);
      }
      case "link": {
        if (!validId(op.a) || !validId(op.b) || op.a === op.b || !isText(op.by, 40)) return this.setAside(op);
        if (!this.byId.has(op.a)) return this.wait(op.a, op);
        if (!this.byId.has(op.b)) return this.wait(op.b, op);
        this.linksById.set(op.id, { id: op.id, a: op.a, b: op.b, rm: 0 });
        return this.done(op);
      }
      case "with": {
        if (!validId(op.a) || !validId(op.b) || op.a === op.b || !isInt(op.at, 0, MAX_AT) || !isLineColor(op.c ?? null) || !isText(op.by, 40)) return this.setAside(op);
        if (!this.byId.has(op.a)) return this.wait(op.a, op);
        if (!this.byId.has(op.b)) return this.wait(op.b, op);
        this.linksById.set(op.id, { id: op.id, a: op.a, b: op.b, rm: 0, with: true, at: op.at, color: op.c ?? null, cat: op.id });
        return this.done(op);
      }
      case "lcol": {
        if (!validId(op.l) || !isLineColor(op.c)) return this.setAside(op);
        const line = this.linksById.get(op.l);
        if (!line) return this.wait(op.l, op);
        if (!line.cat || cmpId(op.id, line.cat) > 0) Object.assign(line, { color: op.c, cat: op.id });
        return this.done(op);
      }
      case "cur": {
        if (op.n !== null && !isInt(op.n, 1, 9)) return this.setAside(op);
        if (!this.standing.id || cmpId(op.id, this.standing.id) > 0) this.standing = { n: op.n, id: op.id };
        return this.done(op);
      }
      default:
        return this.setAside(op);
    }
  }

  done(op) {
    this.seen.add(op.id);
    this.version++;
    const n = Number(op.id.slice(0, op.id.indexOf("@")));
    if (n > this.maxN) this.maxN = n;
    return "applied";
  }

  wait(missing, op) {
    if (!this.waiting.has(missing)) this.waiting.set(missing, []);
    this.waiting.get(missing).push(op);
    return "pending";
  }

  wake(id) {
    const queue = [id];
    while (queue.length) {
      const key = queue.pop();
      const list = this.waiting.get(key);
      if (!list) continue;
      this.waiting.delete(key);
      for (const op of list) if (this.step(op) === "applied") queue.push(op.id);
    }
  }

  setAside(op) {
    if (this.unknown.length < MAX_UNKNOWN) this.unknown.push(op);
    return "unknown";
  }

  item(id) {
    const it = this.byId.get(id);
    if (!it) return null;
    const out = { id: it.id, kind: it.kind, data: it.kind === "song" ? playsSung(it.data) : it.data, by: it.by, at: it.at, rm: it.rm, removed: it.rm % 2 === 1 };
    for (const [k, { v }] of it.fields) out[k] = v;
    if (it.kind === "song" && !out.data.blob) {
      const rec = this.recordingOf(it);
      if (rec) out.data = withRecording(out.data, rec);
    }
    return out;
  }

  /**
   * The recording of a card cut before parts kept theirs (until 24 December 2026): the card it was cut
   * from is still in the document (taken off the board), so where its waveform lies in that card's says
   * which recording it is and from where ({ blob, offset }, or null). Only read, never written: every
   * device finds the same.
   */
  recordingOf(it) {
    if (it.data.blob) return { blob: it.data.blob, offset: it.data.offset || 0 };
    const known = this.found.get(it.id);
    if (typeof known === "object") return known;
    if (known === this.songs) return null; // looked for among all of these already
    const before = [...this.byId.values()].filter((p) => p.kind === "song" && p.data.dur > it.data.dur && (p.data.name || "") === (it.data.name || "") && cmpId(p.id, it.id) < 0)
      .sort((p, q) => cmpId(p.id, q.id));
    for (const p of before) {
      const at = placeIn(playsSung(p.data), it.data);
      const rec = at === null ? null : this.recordingOf(p);
      if (!rec) continue;
      const out = { blob: rec.blob, offset: rec.offset + at };
      this.found.set(it.id, out);
      return out;
    }
    this.found.set(it.id, this.songs);
    return null;
  }

  /** Saved orders, by slot number: [{ n, pairs: [[from, to], …], withs: [[a, b, at, colour], …], name }]. */
  slots() {
    return [...this.slotsByN.entries()].filter(([, s]) => !s.gone).sort((p, q) => p[0] - q[0])
      .map(([n, { pairs, withs, name }]) => ({ n, pairs: pairs.map((pair) => [...pair]), withs: withs.map((w) => [...w]), name: name || "" }));
  }

  /** The slot the board stands in (what is changed goes on being kept there), or null. */
  nowSlot() {
    const { n } = this.standing;
    return n !== null && this.slotsByN.has(n) && !this.slotsByN.get(n).gone ? n : null;
  }

  /** 올가미 loops as they stand now, oldest first: { id, pts: [x, y, x, y…], by, x, y }. */
  lassos() {
    return [...this.lassosById.values()].filter((l) => l.rm % 2 === 0).sort((p, q) => cmpId(p.id, q.id))
      .map((l) => ({ id: l.id, by: l.by, x: l.x, y: l.y, tint: l.tint ?? null, also: l.also, pts: l.pts.map((v, i) => v + (i % 2 ? l.y : l.x)) }));
  }

  /** Visible cards, oldest first (the order they are drawn in). */
  items() {
    return this.view().items;
  }

  /** Visible lines in playing order: { id, a, b, n (1, 2, 3…), color }. */
  links() {
    return this.view().links;
  }

  /** The way from each card to the next, in the order they play: { a, b, n (1, 2, 3…), id: the line that joins them, null while nobody joined them }. */
  ways() {
    return this.view().ways;
  }

  /** Cards that sound together: { id, a, b, at, color }: b from `at` ms after a starts. */
  withs() {
    return this.view().withs;
  }

  view() {
    if (this.cache && this.cache.version === this.version) return this.cache;
    const items = [...this.byId.keys()].map((id) => this.item(id)).filter((i) => !i.removed).sort((p, q) => cmpId(p.id, q.id));
    const lines = [...this.linksById.values()].filter((l) => l.rm % 2 === 0).sort((p, q) => cmpId(p.id, q.id));
    const { order, ways, links, withs } = orderOf(items, lines.filter((l) => !l.with), lines.filter((l) => l.with));
    this.cache = { version: this.version, items, links, ways, order, withs };
    return this.cache;
  }
}

/**
 * The play order that lines give (lines in the order they were drawn: [{ id, a, b }]). A card may
 * lead to several (branches) but follows one card only; a line that would give a card a second
 * card before it, or close a circle, is left out. So every card has one place in the order and
 * plays once there. From each first card (left to right), each line is followed to its end
 * before the next line out of the same card; lines are numbered as they will play.
 * `together` ([{ id, a, b, at }]): b sounds with a. Only song cards; a card in a line of its own, one that already sounds
 * with another, or one that others sound with stays in its own turn (no heaps on heaps). In the order it stands right
 * after the one it sounds with.
 */
function orderOf(items, lines, together = []) {
  const shown = new Set(items.map((i) => i.id));
  const next = new Map(); // card → its lines out, in the order they were drawn
  const prev = new Map(); // card → the line into it
  for (const l of lines) {
    if (!shown.has(l.a) || !shown.has(l.b) || l.a === l.b || prev.has(l.b)) continue;
    let walk = l.a;
    let circle = false;
    while (prev.has(walk)) {
      walk = prev.get(walk).a;
      if (walk === l.b) { circle = true; break; }
    }
    if (circle) continue;
    if (!next.has(l.a)) next.set(l.a, []);
    next.get(l.a).push(l);
    prev.set(l.b, l);
  }
  const byId = new Map(items.map((i) => [i.id, i]));
  const withs = [];
  const under = new Map(); // card → the ones that sound with it
  const laid = new Set();
  for (const w of together) {
    if (byId.get(w.a)?.kind !== "song" || byId.get(w.b)?.kind !== "song" || prev.has(w.b) || next.has(w.b) || laid.has(w.b) || laid.has(w.a) || under.has(w.b)) continue;
    laid.add(w.b);
    if (!under.has(w.a)) under.set(w.a, []);
    under.get(w.a).push(w.b);
    withs.push({ id: w.id, a: w.a, b: w.b, at: w.at, color: w.color ?? null });
  }
  const heads = items.filter((i) => !prev.has(i.id) && !laid.has(i.id)).sort((p, q) => p.x - q.x || cmpId(p.id, q.id));
  const order = [];
  const visit = (card) => {
    order.push(card);
    for (const id of under.get(card.id) || []) order.push(byId.get(id));
    for (const l of next.get(card.id) || []) visit(byId.get(l.b));
  };
  for (const head of heads) visit(head);
  const ways = waysOf(order, prev, laid);
  const links = ways.filter((w) => w.id).map((w) => ({ id: w.id, a: w.a, b: w.b, n: w.n, color: ORDER_COLORS[(w.n - 1) % ORDER_COLORS.length] }));
  return { order, ways, links, withs };
}

/**
 * The ways between cards in `order`, in one count: the way out of the card that wears 2 is way 2, whether somebody joined it or the songs just play from the
 * left (the lines had a count of their own, so a board half joined had two ways called 1). into: card → the line into it; laid: cards that sound with another
 * and have no turn of their own. What is joined with no song in it (notes) counts for itself.
 */
function waysOf(order, into, laid) {
  const head = new Map();
  for (const c of order) head.set(c.id, into.has(c.id) ? head.get(into.get(c.id).a) : c.id);
  const sung = new Set(order.filter((c) => c.kind === "song").map((c) => head.get(c.id)));
  const ways = [];
  const count = { songs: 0, rest: 0 };
  let last = null;
  for (const c of order) {
    if (laid.has(c.id)) continue;
    const l = into.get(c.id);
    if (l) ways.push({ a: l.a, b: c.id, n: ++count[sung.has(head.get(c.id)) ? "songs" : "rest"], id: l.id });
    else if (c.kind === "song" && last) ways.push({ a: last, b: c.id, n: ++count.songs, id: null });
    if (c.kind === "song") last = c.id;
  }
  return ways;
}

/** The song cards in the order a saved slot gives, without bringing it back. */
export function slotOrder(board, n) {
  const saved = board.slots().find((s) => s.n === n);
  if (!saved) return [];
  const items = board.view().items;
  return slotView(items, saved).order.filter((i) => i.kind === "song");
}

const slotView = (items, saved) => orderOf(items, saved.pairs.map(([a, b], k) => ({ id: "s" + k, a, b })), saved.withs.map(([a, b, at, color], k) => ({ id: "w" + k, a, b, at, color })));

/** What sounds together in a saved slot (as board.withs(), of the cards still here). */
export function slotWiths(board, n) {
  const saved = board.slots().find((s) => s.n === n);
  return saved ? slotView(board.view().items, saved).withs : [];
}

/** Whether the board's lines are just what slot n keeps (of the cards still here); songs nobody joined: whether they play in the order it keeps. */
export function slotStands(board, n) {
  const saved = board.slots().find((s) => s.n === n);
  if (!saved) return false;
  const { items, links, withs } = board.view();
  const kept = slotView(items, saved);
  const songs = new Set(items.filter((i) => i.kind === "song").map((i) => i.id));
  const ofSongs = (l) => songs.has(l.a) && songs.has(l.b);
  const loose = !links.some(ofSongs);
  const said = (v) => JSON.stringify([v.links.filter((l) => !loose || !ofSongs(l)).map((l) => [l.a, l.b]), v.withs.map((w) => [w.a, w.b, w.at, w.color]).sort()]);
  const row = (order) => order.filter((i) => songs.has(i.id)).map((i) => i.id).join();
  return said(kept) === said({ links, withs }) && (!loose || row(kept.order) === row(board.view().order));
}

const takeAway = (clock, board, id) => ({ t: "lrm", id: clock.next(), l: id, n: board.linksById.get(id).rm + 1 });

/**
 * Lines changed in one go (one undo): `now` are those between cards as they stand while it goes on. Cards that sound together are one thing in the order:
 * their `heap` is the one they sound with.
 */
function relining(clock, board, by) {
  clock.atLeast(board.maxN);
  const view = board.view();
  const ops = [];
  const atoms = [];
  let now = view.links.map(({ id, a, b }) => ({ id, a, b }));
  let laid = view.withs.map((w) => ({ ...w }));
  const gone = (l) => {
    now = now.filter((x) => x.id !== l.id);
    laid = laid.filter((x) => x.id !== l.id);
    const k = ops.findIndex((op) => op.id === l.id);
    if (k >= 0) return void (ops.splice(k, 1), atoms.splice(k, 1)); // made in this very go
    ops.push(takeAway(clock, board, l.id));
    atoms.push({ k: "ldel", link: l.id });
  };
  const add = (op) => (ops.push(op), atoms.push({ k: "ladd", link: op.id }), op.id);
  const it = {
    there: (...ids) => ids.every((id) => board.item(id) && !board.item(id).removed),
    gone,
    into: (id) => now.find((l) => l.b === id),
    join: (a, b) => void now.push({ id: add({ t: "link", id: clock.next(), a, b, by }), a, b }),
    joined: (a, b) => now.find((l) => l.a === a && l.b === b),
    lain: (id) => laid.find((w) => w.b === id),
    under: (id) => laid.filter((w) => w.a === id),
    lay: (a, b, at, color = null) => void laid.push({ id: add({ t: "with", id: clock.next(), a, b, at: Math.max(0, Math.min(MAX_AT, Math.round(at))), by, ...(color ? { c: color } : {}) }), a, b, at, color }),
    heap: (id) => it.lain(id)?.a ?? id,
    /** It comes out of its line by itself, and the way closes behind it. */
    lift: (id) => {
      const into = it.into(id);
      const out = now.filter((l) => l.a === id);
      const before = into?.a ?? out[0]?.b;
      for (const l of into ? [into, ...out] : out) gone(l);
      for (const l of out) if (l.b !== before) it.join(before, l.b);
    },
    made: () => ({ ops, atoms, id: ops.at(-1)?.id }),
  };
  return it;
}
const NOTHING = { ops: [], atoms: [] };

/** b sounds together with a, from `at` ms after a starts. It leaves the place it had in the order; what sounded with it comes along. */
export function withOps(clock, board, a, b, at, by) {
  if (a === b || ![a, b].every((id) => board.item(id)?.kind === "song" && !board.item(id).removed)) return NOTHING;
  const it = relining(clock, board, by);
  const host = it.heap(a);
  const from = (it.lain(a)?.at || 0) + at;
  const had = it.lain(b);
  if (host === b || (had?.a === host && had.at === from)) return NOTHING; // (they do already)
  const along = it.under(b);
  for (const w of had ? [had, ...along] : along) it.gone(w);
  it.lift(b);
  it.lay(host, b, from);
  for (const w of along) it.lay(host, w.b, from + w.at, w.color);
  return { ...it.made(), id: it.lain(b).id };
}

/**
 * A line drawn from a to b: b plays after a. What is drawn last holds (the owner, 2 January, where a card that followed another already was refused: "지금 사용성
 * 문제가 장난아니야.. 뭐 순서라든지"): the line there was into b goes; and where b itself led to a, b alone comes out of there and the way closes behind it. So the
 * path one draws over cards is the path it takes. A card may lead to several: the later line plays after the earlier one's whole line.
 */
export function joinOps(clock, board, a, b, by) {
  const it = relining(clock, board, by);
  if (a === b || !it.there(a, b)) return NOTHING;
  const [p, q] = [it.heap(a), it.heap(b)];
  const into = it.into(q);
  if (p === q) {
    // They sounded together: in turn from now on. The one that lay under comes out, after the other or before it.
    it.gone(it.lain(b) || it.lain(a));
    if (b === q && into) { it.gone(into); it.join(into.a, a); }
    it.join(b === q ? a : p, b);
    return it.made();
  }
  if (it.joined(p, q)) return NOTHING;
  let back = it.into(p); // (the lines from p back to where its own line begins)
  while (back && back.a !== q) back = it.into(back.a);
  if (into) it.gone(into);
  if (back) {
    it.gone(back);
    if (into) it.join(into.a, back.b);
  }
  it.join(p, q);
  return it.made();
}

/** Card x put down on the way from a to b: it comes between them, by itself; its old place closes. */
export function betweenOps(clock, board, x, a, b, by) {
  const it = relining(clock, board, by);
  if (x === a || x === b || !it.there(x, a, b)) return NOTHING;
  if (it.lain(x)) it.gone(it.lain(x));
  it.lift(x);
  const was = it.into(b);
  if (was) it.gone(was);
  it.join(a, x);
  it.join(x, b);
  return it.made();
}

/** The colour of a line (null: its own again). */
export function lineColorOps(clock, board, id, color) {
  const line = board.linksById.get(id);
  if (!line || line.rm % 2 === 1 || !isLineColor(color) || (line.color ?? null) === color) return { ops: [], atoms: [] };
  clock.atLeast(board.maxN);
  return { ops: [{ t: "lcol", id: clock.next(), l: id, c: color }], atoms: [{ k: "lcol", link: id, prev: line.color ?? null, next: color }] };
}

/**
 * 노래 잇기: the row (`order`, card ids) and what lies under it (`withs`, [{ a, b, at, color }]) as wanted. Only the lines
 * that must change do. What is laid is joined: every next one of the row by its line, seen on the board (the first description: "그 창에서
 * 순서를 마음대로 바꾸면 줄이 그 순서로"; where they stood in that order already they used to be left without, and the owner looked for
 * the lines: "잇기가 안보이는 버그도 있다"). One undo.
 */
export function arrangeOps(clock, board, { order, withs }, by) {
  clock.atLeast(board.maxN);
  const { items, links, withs: had } = board.view();
  const songs = new Set(items.filter((i) => i.kind === "song").map((i) => i.id));
  const under = withs.filter((w) => songs.has(w.a) && songs.has(w.b));
  const laid = new Set(under.map((w) => w.b));
  const row = order.filter((id) => songs.has(id) && !laid.has(id));
  const ops = [];
  const atoms = [];
  const gone = (id) => { ops.push(takeAway(clock, board, id)); atoms.push({ k: "ldel", link: id }); };
  const same = (p, q) => p.a === q.a && p.b === q.b && p.at === Math.round(q.at) && (q.color === undefined || p.color === (q.color ?? null));
  const pairs = new Set(row.slice(1).map((id, k) => row[k] + ">" + id));
  const stay = links.filter((l) => pairs.has(l.a + ">" + l.b));
  const touched = new Set([...row, ...laid]);
  for (const l of links) if (!stay.includes(l) && (touched.has(l.a) || touched.has(l.b))) gone(l.id);
  for (const w of had) if (!under.some((u) => same(w, u))) gone(w.id);
  const add = (op, color) => {
    ops.push(op);
    atoms.push({ k: "ladd", link: op.id });
    if (color) op.c = color;
  };
  for (let k = 1; k < row.length; k++) if (!stay.some((l) => l.a === row[k - 1] && l.b === row[k])) add({ t: "link", id: clock.next(), a: row[k - 1], b: row[k], by });
  for (const u of under) if (!had.some((w) => same(w, u))) add({ t: "with", id: clock.next(), a: u.a, b: u.b, at: Math.max(0, Math.min(MAX_AT, Math.round(u.at))), by }, u.color);
  return { ops, atoms };
}

/** A saved order's name (the same lines, saved again with it). */
export function nameSlotOps(clock, board, n, name, by) {
  const saved = board.slots().find((s) => s.n === n);
  if (!saved) return { ops: [], atoms: [] };
  clock.atLeast(board.maxN);
  return { ops: [{ t: "slot", id: clock.next(), n, pairs: saved.pairs, withs: saved.withs, by, name: String(name || "").trim().slice(0, 30) }], atoms: [] };
}

/** Song cards in the order they play. */
export function playOrder(board) {
  return board.view().order.filter((i) => i.kind === "song");
}

/** The song cards in order as one song, one after another, for the player. */
export function boardSong(board) {
  return cardsSong(playOrder(board), board.withs());
}

/** How long a card sounds, at its own speed. */
export const cardLength = (card) => Math.round(card.data.dur / (card.speed || 1));

/**
 * When and on which row each of these cards sounds: one after another on row 0, and a card that sounds with one before it
 * in the list on the first free row below. [{ card, row, from, to }] in ms, as the list goes.
 */
export function layCards(cards, withs = []) {
  const out = [];
  const placed = new Map();
  let at = 0;
  for (const card of cards) {
    const w = withs.find((x) => x.b === card.id && placed.has(x.a));
    const from = w ? placed.get(w.a).from + w.at : at;
    const to = from + cardLength(card);
    let row = 0;
    if (w) for (row = 1; row < MAX_ROWS - 1 && out.some((p) => p.row === row && p.from < to && from < p.to);) row++;
    else at = to;
    const one = { card, row, from, to };
    placed.set(card.id, one);
    out.push(one);
  }
  return out;
}

/** Any song cards (one alone, to hear just it) as one song, back to back, what sounds together on rows below. */
export function cardsSong(cards, withs = []) {
  const song = new SongDoc();
  const clock = new Clock("board");
  for (const { card, row, from } of layCards(cards, withs)) {
    const d = card.data;
    // A part of a recording is read from its own place in it (its notes moved there with it).
    const off = d.offset || 0;
    const notes = off ? d.notes.map(([t, ...rest]) => [t + off, ...rest]) : d.notes;
    const src = { t: "src", id: clock.next(), dur: off + d.dur, notes, peaks: d.peaks, by: card.by, at: 0 };
    if (d.blob) src.blob = d.blob;
    song.apply(src);
    const clip = { t: "clip", id: clock.next(), src: src.id, row, start: from, offset: off, length: d.dur, by: card.by, at: 0 };
    song.apply(clip);
    if (card.muted) song.apply({ t: "cset", id: clock.next(), c: clip.id, f: { muted: true } });
    const sp = card.speed || 1;
    if (sp !== 1) song.apply({ t: "cset", id: clock.next(), c: clip.id, f: { speed: sp } });
    if (card.chords === false) song.apply({ t: "cset", id: clock.next(), c: clip.id, f: { chords: false } });
  }
  return song;
}

// ---- ops -----------------------------------------------------------------------

export function addItemOps(clock, board, { kind, x, y, data, by, at = Date.now() }) {
  clock.atLeast(board.maxN);
  const op = { t: "item", id: clock.next(), kind, x: Math.round(x), y: Math.round(y), data, by, at };
  // What is put down now lies over all that is there, over what was brought to the front too.
  const over = board.items().reduce((top, i) => Math.max(top, i.z || 0), 0);
  return { ops: over > 0 ? [op, { t: "iset", id: clock.next(), i: op.id, f: { z: over } }] : [op], atoms: [{ k: "add", item: op.id }], id: op.id };
}

/** What a copy of a card keeps besides its data: its ink colour and size (words), own colour, speed and mute. */
export function keepOf(item) {
  const keep = {};
  if (!item) return keep;
  if (item.kind === "note") {
    if (item.color) keep.color = item.color;
    if (item.size) keep.size = item.size;
    if (item.fs) keep.fs = item.fs;
  }
  if (item.tint !== null && item.tint !== undefined) keep.tint = item.tint;
  if (item.kind === "photo") {
    if (typeof item.frame === "boolean") keep.frame = item.frame;
    if (item.round === false) keep.round = false;
  }
  if (item.kind !== "song") Object.assign(keep, shownOf(item.kind === "photo" ? item : { turn: item.turn }));
  if (item.kind !== "song" && Number.isInteger(item.w) && item.w !== 200) keep.w = item.w;
  if (item.kind === "song") {
    if ((item.speed || 1) !== 1) keep.speed = item.speed;
    if (item.muted) keep.muted = true;
    if (item.chords === false) keep.chords = false;
  }
  return keep;
}

/** The kept looks of a copy as fields to set again on the new card (wrong or unknown ones are left out). */
export function keptFields(kind, from, data) {
  const out = {};
  if (!from) return out;
  const allowed = kind === "note" ? ["color", "size", "tint", "fs", "w", "turn"] : kind === "song" ? ["tint", "speed", "muted", "chords"] : kind === "photo" ? ["tint", "frame", "round", "w", "turn", "cut"] : ["tint"];
  for (const k of allowed) {
    const v = from[k];
    if (v === undefined || v === null || !FIELD_OK[k](v)) continue;
    if ((k === "speed" && v === 1) || (k === "muted" && !v) || (k === "chords" && v) || (k === "round" && v) || (k === "turn" && !v)) continue;
    out[k] = v;
  }
  void data;
  return out;
}

/** How high a photo card's picture stands on the board, as much of it as is seen. */
export const photoTall = (item, w = item.w) => w * photoRise(item.data, item.cut);

/** Ops that bring a card over (1) or under (-1) every other it might lie on. Empty when it is there already. */
export function stackOps(clock, board, ids, way) {
  const mine = new Set(ids);
  const rest = board.items().filter((i) => !mine.has(i.id)).map((i) => i.z || 0);
  const held = board.items().filter((i) => mine.has(i.id)).sort((a, b) => (a.z || 0) - (b.z || 0));
  if (!held.length || !rest.length) return { ops: [], atoms: [] };
  // (Behind is below 0, where whatever was never said anything of lies: so one sees of a card that it was sent there on purpose, and a touch leaves it there.)
  const edge = way > 0 ? Math.max(...rest) : Math.min(0, ...rest);
  // (Over the topmost that came later than it, so one step more than it; several keep their order among themselves.)
  const made = held.map((item, i) => [item, way > 0 ? edge + 1 + i : edge - held.length + i]).filter(([item, z]) => (item.z || 0) !== z);
  const out = { ops: [], atoms: [] };
  for (const [item, z] of made) {
    const one = setItemOps(clock, board, item.id, { z });
    out.ops.push(...one.ops);
    out.atoms.push(...one.atoms);
  }
  return out;
}

/** The cards as they lie on one another: what was brought over the others last. */
export const asTheyLie = (items) => (items.some((i) => i.z) ? items.slice().sort((a, b) => (a.z || 0) - (b.z || 0)) : items);

/** Whether a photo card stands in its frame: as set, else a see-through picture stands bare and any other framed. */
export function photoFramed(item) {
  return typeof item?.frame === "boolean" ? item.frame : !item?.data?.alpha;
}

export function setItemOps(clock, board, itemId, fields) {
  const item = board.item(itemId);
  if (!item) return { ops: [], atoms: [] };
  clock.atLeast(board.maxN);
  const next = {};
  const prev = {};
  for (const [k, v] of Object.entries(fields)) {
    if (!FIELD_OK[k]) continue;
    next[k] = k === "text" ? String(v).slice(0, 4000) : k === "muted" || k === "chords" || k === "frame" || k === "round" ? !!v : k === "data" || k === "color" || k === "speed" || k === "cut" ? v : k === "tint" || k === "fs" ? (v === null ? null : Math.round(v)) : Math.round(v);
    prev[k] = k === "tint" || k === "fs" ? item[k] ?? null : k === "speed" ? item.speed ?? 1 : k === "chords" ? item.chords ?? true :
      k === "frame" ? item.frame ?? photoFramed(item) : k === "round" ? item.round ?? true : item[k] ?? PLAIN[k];
  }
  return { ops: [{ t: "iset", id: clock.next(), i: itemId, f: next }], atoms: [{ k: "set", item: itemId, prev, next }] };
}

export function removeItemOps(clock, board, itemId) {
  const item = board.item(itemId);
  if (!item || item.removed) return { ops: [], atoms: [] };
  clock.atLeast(board.maxN);
  return { ops: [{ t: "irm", id: clock.next(), i: itemId, n: item.rm + 1 }], atoms: [{ k: "del", item: itemId }] };
}

/** A line from card a to card b; nothing when a already leads somewhere, b is already led to, or it would loop. */
/**
 * A line from card a to card b: b plays after a. A card may lead to several (the later line plays
 * after the earlier one's whole line); nothing when b already follows a card, or it would close a circle.
 */
export function linkOps(clock, board, a, b, by) {
  const { links } = board.view();
  if (a === b || !board.item(a) || !board.item(b) || links.some((l) => l.b === b)) return { ops: [], atoms: [] };
  const before = new Map(links.map((l) => [l.b, l.a]));
  let walk = a;
  while (before.has(walk)) {
    walk = before.get(walk);
    if (walk === b) return { ops: [], atoms: [] };
  }
  clock.atLeast(board.maxN);
  // A card that sounded with another comes into the order by its line.
  const loose = board.withs().filter((w) => w.b === a || w.b === b);
  const op = { t: "link", id: clock.next(), a, b, by };
  return { ops: [...loose.map((w) => takeAway(clock, board, w.id)), op], atoms: [...loose.map((w) => ({ k: "ldel", link: w.id })), { k: "ladd", link: op.id }], id: op.id };
}

export function unlinkOps(clock, board, linkId) {
  const link = board.linksById.get(linkId);
  if (!link || link.rm % 2 === 1) return { ops: [], atoms: [] };
  clock.atLeast(board.maxN);
  return { ops: [{ t: "lrm", id: clock.next(), l: linkId, n: link.rm + 1 }], atoms: [{ k: "ldel", link: linkId }] };
}

export function invertBoardOps(board, clock, atoms, dir) {
  clock.atLeast(board.maxN);
  const undo = dir === "undo";
  const ops = [];
  const counters = new Map();
  const show = (map, t, key, id, shown) => {
    const thing = map.get(id);
    if (!thing) return;
    const rm = counters.has(id) ? counters.get(id) : thing.rm;
    if ((rm % 2 === 0) === shown) return;
    counters.set(id, rm + 1);
    ops.push({ t, id: clock.next(), [key]: id, n: rm + 1 });
  };
  for (const atom of undo ? atoms.slice().reverse() : atoms) {
    if (atom.k === "add") show(board.byId, "irm", "i", atom.item, !undo);
    else if (atom.k === "del") show(board.byId, "irm", "i", atom.item, undo);
    else if (atom.k === "ladd") show(board.linksById, "lrm", "l", atom.link, !undo);
    else if (atom.k === "ldel") show(board.linksById, "lrm", "l", atom.link, undo);
    else if (atom.k === "set") ops.push({ t: "iset", id: clock.next(), i: atom.item, f: { ...(undo ? atom.prev : atom.next) } });
    else if (atom.k === "lasso-add") show(board.lassosById, "larm", "la", atom.lasso, !undo);
    else if (atom.k === "lasso-del") show(board.lassosById, "larm", "la", atom.lasso, undo);
    else if (atom.k === "lcol") ops.push({ t: "lcol", id: clock.next(), l: atom.link, c: undo ? atom.prev : atom.next });
    else if (atom.k === "slot") ops.push({ t: "slot", id: clock.next(), by: atom.by, ...(undo ? atom.prev : atom.next) });
    else if (atom.k === "cur") ops.push({ t: "cur", id: clock.next(), n: undo ? atom.prev : atom.next });
    else if (atom.k === "lasso-tint") ops.push({ t: "lacl", id: clock.next(), la: atom.lasso, tint: undo ? atom.prev : atom.next });
    else if (atom.k === "lasso-move") {
      const [x, y] = undo ? atom.prev : atom.next;
      ops.push({ t: "lamv", id: clock.next(), la: atom.lasso, x, y });
    }
  }
  return ops;
}

// ---- 노래 모드: cutting cards, saved orders -------------------------------------------

const MIN_PART_MS = 100;

/** The part of a song card's data between from and to (ms), notes measured from `from`: still the same recording, from there on. */
function partOf(d, from, to) {
  const notes = d.notes
    .map(([t, len, p, v, h]) => [Math.max(t, from), Math.min(t + len, to), p, v, h, t, t + len])
    .filter(([s, e, , , , t0, t1]) => e - s >= 20 && !((s > t0 || e < t1) && e - s < EDGE_SLIVER_MS))
    .map(([s, e, p, v, h]) => (h ? [s - from, e - s, p, v, 1] : [s - from, e - s, p, v]));
  const bytes = fromBase64(d.peaks || "");
  const out = { dur: to - from, peaks: toBase64(bytes.subarray(Math.floor(from / PEAK_MS), Math.ceil(to / PEAK_MS))), notes };
  if (d.name) out.name = d.name;
  if (d.blob) out.blob = d.blob;
  if (d.blob && (d.offset || 0) + from > 0) out.offset = (d.offset || 0) + from;
  return out;
}

/**
 * Cuts a song card at `at` ms into two cards side by side. Lines into and out of
 * it move to the halves, and the halves are joined, so the order plays on as
 * before. Both halves are still the recording, each from its own place in it.
 */
export function splitCardOps(clock, board, itemId, at, by) {
  const item = board.item(itemId);
  if (!item || item.removed || item.kind !== "song") return { ops: [], atoms: [] };
  let cut = Math.round(at);
  // As a song clip's cut: onto a note's start or end when one is that near, so no half keeps a sliver.
  let best = null;
  for (const [t, len] of item.data.notes) {
    if (!(t < cut && cut < t + len)) continue;
    for (const edge of [t, t + len]) {
      const dist = Math.abs(edge - cut);
      if (dist <= 60 && edge >= MIN_PART_MS && edge <= item.data.dur - MIN_PART_MS && (!best || dist < best.dist)) best = { edge, dist };
    }
  }
  if (best) cut = best.edge;
  if (cut < MIN_PART_MS || cut > item.data.dur - MIN_PART_MS) return { ops: [], atoms: [] };
  clock.atLeast(board.maxN);
  const gone = { t: "irm", id: clock.next(), i: itemId, n: item.rm + 1 };
  const leftData = partOf(item.data, 0, cut);
  const rightData = partOf(item.data, cut, item.data.dur);
  // Both halves keep the card's own speed, colour and mute. A card is as wide as its recording is
  // long, at any speed (the owner: "빠르기를 설정하는데… 왜 크기까지 바뀌는지").
  const sp = item.speed || 1;
  const wide = (d) => songWidth(d.dur);
  const left = { t: "item", id: clock.next(), kind: "song", x: item.x, y: item.y, data: leftData, by: item.by ?? by, at: Date.now() };
  const right = { t: "item", id: clock.next(), kind: "song", x: item.x + wide(leftData) + 24, y: item.y, data: rightData, by: item.by ?? by, at: Date.now() };
  const ops = [gone, left, right];
  const keep = {};
  if (sp !== 1) keep.speed = sp;
  if (item.tint !== null && item.tint !== undefined) keep.tint = item.tint;
  if (item.muted) keep.muted = true;
  if (item.chords === false) keep.chords = false;
  if (Object.keys(keep).length) {
    for (const half of [left, right]) ops.push({ t: "iset", id: clock.next(), i: half.id, f: { ...keep } });
  }
  const atoms = [{ k: "del", item: itemId }, { k: "add", item: left.id }, { k: "add", item: right.id }];
  const lines = board.links();
  const into = lines.find((l) => l.b === itemId);
  const out = lines.find((l) => l.a === itemId);
  for (const l of [into, out]) {
    if (!l) continue;
    ops.push({ t: "lrm", id: clock.next(), l: l.id, n: board.linksById.get(l.id).rm + 1 });
    atoms.push({ k: "ldel", link: l.id });
  }
  const join = (a, b) => {
    const op = { t: "link", id: clock.next(), a, b, by };
    ops.push(op);
    atoms.push({ k: "ladd", link: op.id });
  };
  if (into) join(into.a, left.id);
  if (into || out) join(left.id, right.id);
  if (out) join(right.id, out.b);
  // What sounded together still does, each half from when it sounded.
  const lay = (a, b, at, color) => {
    const op = { t: "with", id: clock.next(), a, b, at: Math.min(MAX_AT, at), by, ...(color ? { c: color } : {}) };
    ops.push(op);
    atoms.push({ k: "ladd", link: op.id });
  };
  for (const w of board.withs()) {
    if (w.a !== itemId && w.b !== itemId) continue;
    ops.push(takeAway(clock, board, w.id));
    atoms.push({ k: "ldel", link: w.id });
    if (w.a === itemId) lay(left.id, w.b, w.at, w.color);
    else {
      lay(w.a, left.id, w.at, w.color);
      lay(w.a, right.id, w.at + Math.round(cut / sp), w.color);
    }
  }
  return { ops, atoms, ids: [left.id, right.id] };
}

const stand = (clock, board, n) => (board.standing.n === n ? { ops: [], atoms: [] } : { ops: [{ t: "cur", id: clock.next(), n }], atoms: [{ k: "cur", prev: board.standing.n, next: n }] });

/** 비우기: slot n is empty again (older apps see it as an order without lines). */
export function emptySlotOps(clock, board, n, by) {
  const saved = board.slots().find((s) => s.n === n);
  if (!saved) return { ops: [], atoms: [] };
  clock.atLeast(board.maxN);
  return { ops: [{ t: "slot", id: clock.next(), n, pairs: [], by, gone: true }], atoms: [{ k: "slot", by, prev: saved, next: { n, pairs: [], gone: true } }] };
}

/**
 * Keeps the lines as they are now in order slot n (1 to 9); the board stands in it from then on. Songs without any line between them have an
 * order too, the one they play in, and that is what is kept then: never an empty slot said to hold "지금 순서".
 */
export function saveSlotOps(clock, board, n, by, name = null) {
  if (!isInt(n, 1, 9)) return { ops: [], atoms: [] };
  clock.atLeast(board.maxN);
  // Saved again without a name, it keeps the one it had.
  const keep = name ?? board.slots().find((s) => s.n === n)?.name ?? "";
  const songs = playOrder(board).map((i) => i.id);
  const under = new Set(board.withs().map((w) => w.b));
  const row = songs.filter((id) => !under.has(id));
  const pairs = board.links().map((l) => [l.a, l.b]);
  if (!pairs.some(([a, b]) => songs.includes(a) && songs.includes(b))) for (let k = 1; k < row.length; k++) pairs.push([row[k - 1], row[k]]);
  const op = { t: "slot", id: clock.next(), n, pairs, withs: board.withs().map((w) => [w.a, w.b, w.at, w.color]), by };
  if (keep) op.name = String(keep).trim().slice(0, 30);
  return { ops: [op, ...stand(clock, board, n).ops], atoms: [] };
}

/**
 * Keeps the order the songs stand in now in slot n: what has no line yet is joined first, so what is kept is an order and no empty slot (the
 * owner's own board, 1 January: five songs in a row, kept in 1, and nothing was in it). Its lines on the board are undone in one go; the slot stays.
 */
export function orderSlotOps(clock, board, n, by, name = null) {
  if (!isInt(n, 1, 9)) return { ops: [], atoms: [] };
  const withs = board.withs();
  const under = new Set(withs.map((w) => w.b));
  const row = playOrder(board).map((i) => i.id).filter((id) => !under.has(id));
  const joined = arrangeOps(clock, board, { order: row, withs }, by);
  const pairs = [...board.links().map((l) => [l.a, l.b]), ...joined.ops.filter((o) => o.t === "link").map((o) => [o.a, o.b])];
  const gone = new Set(joined.ops.filter((o) => o.t === "lrm").map((o) => o.l));
  const left = new Set(board.links().filter((l) => gone.has(l.id)).map((l) => l.a + ">" + l.b));
  const kept = saveSlotOps(clock, board, n, by, name);
  const slot = kept.ops.find((o) => o.t === "slot");
  slot.pairs = pairs.filter(([a, b]) => !left.has(a + ">" + b));
  return { ops: [...joined.ops, ...kept.ops], atoms: joined.atoms };
}

/** Brings slot n back: today's lines go, the saved ones (between cards still here) come. Undoable. */
export function useSlotOps(clock, board, n, by) {
  const saved = board.slots().find((s) => s.n === n);
  if (!saved) return { ops: [], atoms: [] };
  clock.atLeast(board.maxN);
  const ops = [];
  const atoms = [];
  for (const l of [...board.links(), ...board.withs()]) {
    ops.push({ t: "lrm", id: clock.next(), l: l.id, n: board.linksById.get(l.id).rm + 1 });
    atoms.push({ k: "ldel", link: l.id });
  }
  const here = (id) => board.item(id) && !board.item(id).removed;
  for (const [a, b] of saved.pairs) {
    if (!here(a) || !here(b)) continue;
    const op = { t: "link", id: clock.next(), a, b, by };
    ops.push(op);
    atoms.push({ k: "ladd", link: op.id });
  }
  for (const [a, b, at, c] of saved.withs) {
    if (!here(a) || !here(b)) continue;
    const op = { t: "with", id: clock.next(), a, b, at, by, ...(c ? { c } : {}) };
    ops.push(op);
    atoms.push({ k: "ladd", link: op.id });
  }
  const now = stand(clock, board, n);
  ops.push(...now.ops);
  atoms.push(...now.atoms);
  return { ops, atoms };
}

// ---- 올가미: a loop drawn round cards; only what is inside plays ------------------------

/** How high a song card stands on the board, for what is inside a loop (its middle counts). */
export const SONG_CARD_H = 100;

const area2 = (pts) => {
  let a = 0;
  for (let i = 0, n = pts.length / 2; i < n; i++) {
    const j = (i + 1) % n;
    a += pts[2 * i] * pts[2 * j + 1] - pts[2 * j] * pts[2 * i + 1];
  }
  return a / 2;
};

/** Whether (x, y) is inside the loop: any winding counts, so a loop drawn twice round still holds. */
export function insideLoop(pts, x, y) {
  let wn = 0;
  for (let i = 0, n = pts.length / 2; i < n; i++) {
    const j = (i + 1) % n;
    const [x1, y1, x2, y2] = [pts[2 * i], pts[2 * i + 1], pts[2 * j], pts[2 * j + 1]];
    const side = (x2 - x1) * (y - y1) - (x - x1) * (y2 - y1);
    if (y1 <= y) { if (y2 > y && side > 0) wn++; }
    else if (y2 <= y && side < 0) wn--;
  }
  return wn !== 0;
}

/**
 * Whether a finger's loop takes a box [x0, y0, x1, y1]: its middle is inside, or a third of it. The box is the part that is in
 * view: a song of three minutes has its middle far off the screen, where no loop can go (the owner, 27 December).
 */
export function loopTakes(pts, [x0, y0, x1, y1]) {
  if (x1 - x0 < 1 || y1 - y0 < 1) return false;
  if (insideLoop(pts, (x0 + x1) / 2, (y0 + y1) / 2)) return true;
  const [across, down] = [12, 3];
  let held = 0;
  for (let i = 0; i < across; i++) for (let j = 0; j < down; j++) if (insideLoop(pts, x0 + ((i + 0.5) / across) * (x1 - x0), y0 + ((j + 0.5) / down) * (y1 - y0))) held++;
  return held * 3 >= across * down;
}

/** The corners [x, y, x, y…] of a box turned by `deg` about its middle. */
export function cornersOf([x0, y0, x1, y1], deg = 0) {
  const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].flatMap(([x, y]) => [mx + (x - mx) * c - (y - my) * s, my + (x - mx) * s + (y - my) * c]);
}

/**
 * Whether a loop so much as touches what has these corners: its line goes over the edge, or round a corner of it, or lies on it (the owner, 2 January: "직사각형 녹음
 * 된 거라든지 사진 이라던지 뭐 여러 가지 것들과 그냥 조금만 다도 그게 인식"). `on`: what is said of one that lies on it altogether.
 */
export function loopMeets(pts, corners, { on = true } = {}) {
  for (let i = 0; i < corners.length; i += 2) if (insideLoop(pts, corners[i], corners[i + 1])) return true;
  if (pathCrosses(pts, corners, true)) return true;
  return on && insideLoop(corners, pts[0], pts[1]);
}

/** Whether a loop's line (closed) and a path of [x, y…] cross anywhere; `closed`: that path comes back to its beginning. */
function pathCrosses(loop, path, closed = false) {
  const [n, m] = [loop.length / 2, path.length / 2];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    for (let k = 0; k < (closed ? m : m - 1); k++) {
      const q = (k + 1) % m;
      if (crossing(loop[2 * i], loop[2 * i + 1], loop[2 * j], loop[2 * j + 1], path[2 * k], path[2 * k + 1], path[2 * q], path[2 * q + 1])) return true;
    }
  }
  return false;
}

/** Where segment p1-p2 crosses p3-p4 (strictly inside both), or null. */
function crossing(x1, y1, x2, y2, x3, y3, x4, y4) {
  const d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
  if (d === 0) return null;
  const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / d;
  const u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / d;
  return t > 0 && t < 1 && u > 0 && u < 1 ? [x1 + t * (x2 - x1), y1 + t * (y2 - y1)] : null;
}

/**
 * A stroke made into a loop the shortest way. The end need not reach the start:
 * where the stroke crosses itself, the biggest loop it makes is kept and the
 * tails go; where the end comes back close to an earlier part of the stroke, the
 * loop closes there and the lead-in goes; otherwise the end joins the start.
 * pts: [x, y, x, y…]; returns the same.
 */
export function closeLoop(pts) {
  const n = pts.length / 2;
  const P = (i) => [pts[2 * i], pts[2 * i + 1]];
  let best = null;
  for (let j = 2; j < n - 1; j++) {
    for (let i = 0; i < j - 1; i++) {
      const x = crossing(...P(i), ...P(i + 1), ...P(j), ...P(j + 1));
      if (!x) continue;
      const loop = [...x, ...pts.slice(2 * (i + 1), 2 * (j + 1))];
      const a = Math.abs(area2(loop));
      if (!best || a > best.a) best = { a, loop };
    }
  }
  if (best) return best.loop;
  // No crossing: does the end come back near an earlier part (a "6"), nearer than to the start?
  const along = [0];
  for (let i = 1; i < n; i++) along.push(along[i - 1] + Math.hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1]));
  const total = along[n - 1];
  const xs = pts.filter((_, i) => i % 2 === 0);
  const ys = pts.filter((_, i) => i % 2 === 1);
  const near = Math.max(24, 0.12 * Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)));
  const [ex, ey] = P(n - 1);
  const toStart = Math.hypot(ex - pts[0], ey - pts[1]);
  let at = 0;
  let closest = toStart;
  for (let i = 1; i < n - 1; i++) {
    if (total - along[i] < 0.3 * total) break;
    const d = Math.hypot(ex - pts[2 * i], ey - pts[2 * i + 1]);
    if (d < closest) { closest = d; at = i; }
  }
  return at > 0 && closest <= near ? pts.slice(2 * at) : pts.slice();
}

/** At most MAX_LOOP_POINTS points, the start and the end kept. */
function thinLoop(pts) {
  const n = pts.length / 2;
  if (n <= MAX_LOOP_POINTS) return pts;
  const out = [];
  for (let k = 0; k < MAX_LOOP_POINTS; k++) {
    const i = Math.round((k * (n - 1)) / (MAX_LOOP_POINTS - 1));
    out.push(pts[2 * i], pts[2 * i + 1]);
  }
  return out;
}

/** A loop from a stroke (board coordinates), closed the shortest way; nothing when it is too small. */
export function lassoOps(clock, board, stroke, by, touched = null) {
  if (!Array.isArray(stroke) || stroke.length < 6 || stroke.length % 2 || !stroke.every(Number.isFinite)) return { ops: [], atoms: [] };
  const pts = closeLoop(thinLoop(stroke.map((v) => Math.round(v)))).map((v) => Math.round(v));
  if (pts.length < 6 || Math.abs(area2(pts)) < 600) return { ops: [], atoms: [] };
  clock.atLeast(board.maxN);
  // (touched(pts) → the ids of what its line only touches: they are the loop's as well, for as long as they lie at it.)
  const also = touched?.(pts)?.slice(0, MAX_ALSO) || [];
  const op = { t: "lasso", id: clock.next(), pts, by, ...(also.length ? { also } : {}) };
  return { ops: [op], atoms: [{ k: "lasso-add", lasso: op.id }], id: op.id };
}

/** A loop with other points (what it holds was made larger): the old one goes, the new one keeps its colour. */
export function redrawLassoOps(clock, board, lassoId, pts, by) {
  const loop = board.lassosById.get(lassoId);
  if (!loop || loop.rm % 2 === 1) return { ops: [], atoms: [] };
  const gone = removeLassoOps(clock, board, lassoId);
  const op = { t: "lasso", id: clock.next(), pts: pts.map((v) => Math.round(v)), by, ...(loop.also?.length ? { also: loop.also } : {}) };
  const ops = [...gone.ops, op];
  const atoms = [...gone.atoms, { k: "lasso-add", lasso: op.id }];
  if (loop.tint != null) {
    ops.push({ t: "lacl", id: clock.next(), la: op.id, tint: loop.tint });
    atoms.push({ k: "lasso-tint", lasso: op.id, prev: null, next: loop.tint });
  }
  return { ops, atoms, id: op.id };
}

export function moveLassoOps(clock, board, lassoId, dx, dy) {
  const loop = board.lassosById.get(lassoId);
  if (!loop || loop.rm % 2 === 1) return { ops: [], atoms: [] };
  const next = [loop.x + Math.round(dx), loop.y + Math.round(dy)];
  if (next[0] === loop.x && next[1] === loop.y) return { ops: [], atoms: [] };
  clock.atLeast(board.maxN);
  return { ops: [{ t: "lamv", id: clock.next(), la: lassoId, x: next[0], y: next[1] }], atoms: [{ k: "lasso-move", lasso: lassoId, prev: [loop.x, loop.y], next }] };
}

/** A loop's colour (a people colour 0-7, or null for the plain one). */
export function tintLassoOps(clock, board, lassoId, tint) {
  const loop = board.lassosById.get(lassoId);
  if (!loop || loop.rm % 2 === 1 || !FIELD_OK.tint(tint)) return { ops: [], atoms: [] };
  clock.atLeast(board.maxN);
  return { ops: [{ t: "lacl", id: clock.next(), la: lassoId, tint }], atoms: [{ k: "lasso-tint", lasso: lassoId, prev: loop.tint ?? null, next: tint }] };
}

/**
 * 정리: boxes { id, x, y, w, h } laid in one row from the left (by where they stood), every top
 * at the highest one's, an even gap between. Returns where each goes: [{ id, x, y }].
 */
export function rowLayout(boxes, gap = 24) {
  const sorted = boxes.slice().sort((p, q) => p.x - q.x || p.y - q.y);
  if (!sorted.length) return [];
  const top = Math.min(...sorted.map((b) => b.y));
  let x = sorted[0].x;
  return sorted.map((b) => {
    const at = { id: b.id, x: Math.round(x), y: Math.round(top) };
    x += b.w + gap;
    return at;
  });
}

/** A loop's points round a box, its corners rounded by r (whole numbers, as a drawn loop's). */
export function boxLoop(x0, y0, x1, y1, r = 24) {
  const pts = [];
  const corner = (cx, cy, from) => {
    for (let i = 0; i <= 3; i++) {
      const a = ((from + i * 30) * Math.PI) / 180;
      pts.push(Math.round(cx + r * Math.cos(a)), Math.round(cy + r * Math.sin(a)));
    }
  };
  corner(x1 - r, y0 + r, 270); // top right
  corner(x1 - r, y1 - r, 0); // bottom right
  corner(x0 + r, y1 - r, 90); // bottom left
  corner(x0 + r, y0 + r, 180); // top left
  return pts;
}

export function removeLassoOps(clock, board, lassoId) {
  const loop = board.lassosById.get(lassoId);
  if (!loop || loop.rm % 2 === 1) return { ops: [], atoms: [] };
  clock.atLeast(board.maxN);
  return { ops: [{ t: "larm", id: clock.next(), la: lassoId, n: loop.rm + 1 }], atoms: [{ k: "lasso-del", lasso: lassoId }] };
}

/**
 * The middle of what one sees of a card, for what is inside a loop: songs by SONG_CARD_H, photos by their
 * shape, words by the words themselves (their card is 200 wide however short they are: a loop drawn round
 * a short word used to miss it).
 */
export function cardMiddle(item) {
  if (item.kind === "song") return [item.x + item.w / 2, item.y + SONG_CARD_H / 2];
  if (item.kind === "photo") return [item.x + item.w / 2, item.y + (Math.round(photoTall(item)) + 10) / 2];
  const [x0, y0, x1, y1] = cardBox(item);
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}

/** What one sees of a card, before it is turned: [x0, y0, x1, y1]. (Of words, the words themselves; `tall`: how tall a song's card stands, where that is known.) */
export function cardBox(item, tall = SONG_CARD_H) {
  if (item.kind === "song") return [item.x, item.y, item.x + item.w, item.y + tall];
  if (item.kind === "photo") return [item.x, item.y, item.x + item.w, item.y + photoTall(item)];
  const em = item.fs ? item.fs / 10 : [13, 16, 22.4][(item.size || 2) - 1] || 16;
  const room = item.w - 10;
  let wide = 0;
  let rows = 0;
  for (const line of String(item.text || "빈 메모").split("\n")) {
    // 한글 and other full letters are an em wide, the rest about half of one.
    let w = 0;
    for (const ch of line) w += (ch.codePointAt(0) > 0x2e7f ? 0.95 : 0.55) * em;
    wide = Math.max(wide, Math.min(room, w));
    rows += Math.max(1, Math.ceil(w / room));
  }
  return [item.x + 5, item.y + 2.5, item.x + 5 + wide, item.y + 2.5 + rows * em * 1.42];
}

/**
 * Whether a loop has a card: its middle is inside; a photo also when a third of it is (the owner: "올가미가 사진에도 닿게해주고"); and one its line only touched when
 * it was drawn (loop.also), as long as that one still lies at it. (What comes to lie at a loop later, by being moved about, is not taken by that alone.)
 */
const loopHasCard = (loop, item) => insideLoop(loop.pts, ...cardMiddle(item)) ||
  (item.kind === "photo" && loopTakes(loop.pts, boxTurned(cardBox(item), (item.turn || 0) / 10))) ||
  (loop.also.includes(item.id) && loopMeets(loop.pts, cornersOf(cardBox(item, SONG_CARD_H * 1.5), (item.turn || 0) / 10)));

/** Every card inside a loop, of any kind, oldest first. */
export function itemsInLoop(board, lassoId) {
  const loop = board.lassos().find((l) => l.id === lassoId);
  if (!loop) return [];
  return board.items().filter((item) => loopHasCard(loop, item));
}

/**
 * The drawings inside a loop (by the middle of each stroke), and of those in `also` every one that its line touches; strokes count in `unit`s per board
 * pixel. (Where something was rubbed out goes only with what it lies in the midst of: taken by its edge alone it would bare what stays behind.)
 */
export function strokesInLoop(strokes, loopPts, unit = 100 / 16, also = null) {
  const out = [];
  const xs = loopPts.filter((_, i) => i % 2 === 0), ys = loopPts.filter((_, i) => i % 2);
  const [l, t, r, b] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  for (const s of strokes) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < s.pts.length; i += 3) {
      x0 = Math.min(x0, s.pts[i]); x1 = Math.max(x1, s.pts[i]);
      y0 = Math.min(y0, s.pts[i + 1]); y1 = Math.max(y1, s.pts[i + 1]);
    }
    if (insideLoop(loopPts, (x0 + x1) / 2 / unit, (y0 + y1) / 2 / unit)) { out.push(s.id); continue; }
    if (s.b === "erase" || !(also === true || also?.includes(s.id)) || x1 / unit < l || x0 / unit > r || y1 / unit < t || y0 / unit > b) continue;
    const path = [];
    for (let i = 0; i < s.pts.length; i += 3) path.push(s.pts[i] / unit, s.pts[i + 1] / unit);
    let met = false;
    for (let i = 0; i < path.length && !met; i += 2) met = insideLoop(loopPts, path[i], path[i + 1]);
    if (met || pathCrosses(loopPts, path)) out.push(s.id);
  }
  return out;
}

/** The song cards inside a loop (their middles), in the order they play: lines first, then from the left. */
export function lassoOrder(board, lassoId) {
  const loop = board.lassos().find((l) => l.id === lassoId);
  if (!loop) return [];
  return playOrder(board).filter((card) => loopHasCard(loop, card));
}
