// A video file (.mp4, .mov) read and written: where its pictures and its sound lie in it, and a smaller film put together
// of new pictures and the same sound. Pure work on bytes; the browser's part (drawing the pictures smaller) is lighten.js.
//
// The file is read a piece at a time (`read(at, length)`), since a phone's video of a minute is a hundred megabytes.
// The boxes are those of ISO 14496-12; how the written ones are laid out was read in mp4-muxer (MIT, THIRD_PARTY.md).

import { box, bytes, boxes, child, MATRIX } from "../audio/mp4.js";

const u32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const u64 = (b, i) => u32(b, i) * 2 ** 32 + u32(b, i + 4);
const i32 = (b, i) => u32(b, i) | 0;
const u16 = (b, i) => (b[i] << 8) | b[i + 1];
const name = (b, i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
const ascii = (s) => new TextEncoder().encode(s);

const MOST_MOOV = 40e6;
/** What holds a video codec's setup, by the kind of its pictures. */
const SETUP = { avc1: "avcC", avc3: "avcC", hvc1: "hvcC", hev1: "hvcC", av01: "av1C", vp09: "vpcC" };

/**
 * The tracks of a film: { seconds, video, audio } or null when it is none (or is written in a way not read here).
 * A track: { type, codec, setup, entry, scale, w, h, matrix, start, at, size, pts, span, key }, its samples in the order
 * they are decoded (at, size: where in the file; pts, span: seconds; start: seconds cut off its beginning by the file itself).
 */
export async function readFilm(read, length) {
  const top = await topBoxes(read, length);
  const found = top.find((x) => x.type === "moov");
  if (!found || found.end - found.start > MOST_MOOV) return null;
  const b = await read(found.start, found.end - found.start);
  const moov = boxes(b)[0];
  if (!moov || moov.type !== "moov") return null;
  const mvhd = child(b, moov, "mvhd");
  const clock = mvhd ? u32(b, mvhd.head + (b[mvhd.head] === 1 ? 20 : 12)) : 1000;
  let video = null;
  let audio = null;
  for (const trak of boxes(b, moov.head, moov.end).filter((x) => x.type === "trak")) {
    const track = trackOf(b, trak, clock || 1000, length);
    if (!track) continue;
    if (track.kind === "vide" && !video) video = track;
    else if (track.kind === "soun" && (!audio || (audio.type !== "mp4a" && track.type === "mp4a"))) audio = track;
  }
  if (!video) return null;
  const seconds = Math.max(...[video, audio].filter(Boolean).map((t) => t.seconds - t.start));
  return { seconds, video, audio };
}

async function topBoxes(read, length) {
  const out = [];
  for (let at = 0; at + 8 <= length && out.length < 4000;) {
    const h = await read(at, Math.min(16, length - at));
    let size = u32(h, 0);
    if (size === 1 && h.length >= 16) size = u64(h, 8);
    else if (size === 0) size = length - at;
    if (size < 8) break;
    out.push({ type: name(h, 4), start: at, end: Math.min(length, at + size) });
    at += size;
  }
  return out;
}

function trackOf(b, trak, clock, length) {
  const mdia = child(b, trak, "mdia");
  const hdlr = mdia && child(b, mdia, "hdlr");
  const mdhd = mdia && child(b, mdia, "mdhd");
  const minf = mdia && child(b, mdia, "minf");
  const stbl = minf && child(b, minf, "stbl");
  const stsd = stbl && child(b, stbl, "stsd");
  const entry = stsd && boxes(b, stsd.head + 8, stsd.end)[0];
  if (!hdlr || !mdhd || !entry) return null;
  const kind = name(b, hdlr.head + 8);
  if (kind !== "vide" && kind !== "soun") return null;
  const scale = u32(b, mdhd.head + (b[mdhd.head] === 1 ? 20 : 12)) || 1;
  const table = samplesOf(b, stbl, scale, length);
  if (!table) return null;
  const tkhd = child(b, trak, "tkhd");
  const track = { kind, type: entry.type, scale, ...table, start: startOf(b, trak, scale, clock), entry: b.slice(entry.start, entry.end) };
  track.seconds = table.pts.length ? table.pts.reduce((m, t, i) => Math.max(m, t + table.span[i]), 0) : 0;
  if (kind === "soun") return track;
  track.w = u16(b, entry.head + 24);
  track.h = u16(b, entry.head + 26);
  const wide = tkhd && b[tkhd.head] === 1;
  track.matrix = tkhd ? b.slice(tkhd.head + (wide ? 52 : 40), tkhd.head + (wide ? 88 : 76)) : MATRIX;
  const setup = SETUP[entry.type] && boxes(b, entry.head + 78, entry.end).find((x) => x.type === SETUP[entry.type]);
  track.setup = setup ? b.slice(setup.head, setup.end) : null;
  track.codec = track.setup ? codecOf(entry.type, track.setup) : null;
  return track;
}

/** Seconds the file says to leave out at the beginning of a track (an edit list); less than none: it begins later. */
function startOf(b, trak, scale, clock) {
  const edts = child(b, trak, "edts");
  const elst = edts && child(b, edts, "elst");
  if (!elst) return 0;
  const wide = b[elst.head] === 1;
  const each = wide ? 20 : 12;
  let late = 0;
  for (let k = 0, n = Math.min(8, u32(b, elst.head + 4)); k < n; k++) {
    const at = elst.head + 8 + k * each;
    if (at + each > elst.end) break;
    const len = wide ? u64(b, at) : u32(b, at);
    const from = wide ? i32(b, at + 8) * 2 ** 32 + u32(b, at + 12) : i32(b, at + 4);
    if (from < 0) late += len / clock;
    else return from / scale - late;
  }
  return -late;
}

/** Where each sample lies and when it is seen or heard; null when the file's tables do not fit together. */
function samplesOf(b, stbl, scale, length) {
  const stts = child(b, stbl, "stts");
  const stsc = child(b, stbl, "stsc");
  const stsz = child(b, stbl, "stsz");
  const stco = child(b, stbl, "stco") || child(b, stbl, "co64");
  if (!stts || !stsc || !stsz || !stco) return null;
  const n = u32(b, stsz.head + 8);
  const fixed = u32(b, stsz.head + 4);
  if (!n || n > 2e6 || (!fixed && stsz.head + 12 + 4 * n > stsz.end)) return null;
  const at = new Float64Array(n);
  const size = new Uint32Array(n);
  const pts = new Float64Array(n);
  const span = new Float64Array(n);
  const key = new Uint8Array(n);
  for (let k = 0; k < n; k++) size[k] = fixed || u32(b, stsz.head + 12 + 4 * k);
  const wide = stco.type === "co64";
  const chunks = u32(b, stco.head + 4);
  const runs = u32(b, stsc.head + 4);
  let s = 0;
  for (let c = 0, run = 0; c < chunks && s < n; c++) {
    while (run + 1 < runs && u32(b, stsc.head + 8 + 12 * (run + 1)) <= c + 1) run++;
    let here = wide ? u64(b, stco.head + 8 + 8 * c) : u32(b, stco.head + 8 + 4 * c);
    for (let k = u32(b, stsc.head + 12 + 12 * run); k > 0 && s < n; k--, s++) {
      if (here + size[s] > length) return null;
      at[s] = here;
      here += size[s];
    }
  }
  if (s !== n) return null;
  let t = 0;
  s = 0;
  for (let k = 0, m = u32(b, stts.head + 4); k < m; k++) {
    const d = u32(b, stts.head + 12 + 8 * k);
    for (let c = u32(b, stts.head + 8 + 8 * k); c > 0 && s < n; c--, s++) {
      pts[s] = t / scale;
      span[s] = d / scale;
      t += d;
    }
  }
  const ctts = child(b, stbl, "ctts");
  if (ctts) {
    s = 0;
    for (let k = 0, m = u32(b, ctts.head + 4); k < m; k++) {
      const d = i32(b, ctts.head + 12 + 8 * k);
      for (let c = u32(b, ctts.head + 8 + 8 * k); c > 0 && s < n; c--, s++) pts[s] += d / scale;
    }
  }
  const stss = child(b, stbl, "stss");
  if (!stss) key.fill(1);
  else for (let k = 0, m = u32(b, stss.head + 4); k < m; k++) key[u32(b, stss.head + 8 + 4 * k) - 1] = 1;
  return { at, size, pts, span, key };
}

const hex = (v) => v.toString(16).padStart(2, "0");

/** The codec's name as a browser wants it, out of its own setup. */
function codecOf(type, c) {
  if (type === "avc1" || type === "avc3") return type + "." + hex(c[1]) + hex(c[2]) + hex(c[3]);
  if (type === "hvc1" || type === "hev1") {
    const space = ["", "A", "B", "C"][c[1] >> 6];
    let flags = u32(c, 2);
    let back = 0;
    for (let k = 0; k < 32; k++, flags >>>= 1) back = (back << 1) | (flags & 1);
    const more = [...c.subarray(6, 12)];
    while (more.length && !more[more.length - 1]) more.pop();
    return [type, space + (c[1] & 31), (back >>> 0).toString(16), (c[1] & 32 ? "H" : "L") + c[12], ...more.map((v) => v.toString(16))].join(".");
  }
  if (type === "av01") {
    const depth = c[2] & 0x40 ? (c[2] & 0x20 ? 12 : 10) : 8;
    return `av01.${c[1] >> 5}.${String(c[1] & 31).padStart(2, "0")}${c[2] & 0x80 ? "H" : "M"}.${String(depth).padStart(2, "0")}`;
  }
  // vpcC stands behind four bytes of its own version.
  return `vp09.${String(c[4]).padStart(2, "0")}.${String(c[5]).padStart(2, "0")}.${String(c[6] >> 4).padStart(2, "0")}`;
}

// ---- how large it may be ------------------------------------------------------------------------------

/** The longest film put into a room, in seconds. */
export const MOST_SECONDS = 300;
// The long side, and the bits a second that look good at it (16:9, thirty pictures a second).
const RUNGS = [[1280, 3_600_000], [960, 2_000_000], [848, 1_400_000], [640, 800_000], [480, 420_000], [320, 200_000]];
const even = (v) => Math.max(16, Math.round(v / 16) * 16); // (a phone's own encoder takes sixteens)

/**
 * The size and the bits a second for a film of w × h that is to lie within `most` bytes with its sound in it, or null when
 * it is too long for that.
 */
export function filmPlan({ w, h, seconds, most, sound = 0 }) {
  const long = Math.max(w, h);
  const room = ((most * 0.9 - sound) * 8) / Math.max(1, seconds);
  for (const [side, good] of RUNGS) {
    const k = Math.min(1, side / long);
    const size = { w: even(w * k), h: even(h * k) };
    const bits = Math.round(good * Math.min(1.6, (size.w * size.h) / (side * side * 0.5625)));
    // A little less than what looks best is still better than a smaller picture.
    if (room >= bits * 0.75) return { ...size, bits: Math.round(Math.min(bits, room)) };
  }
  return null;
}

// ---- written --------------------------------------------------------------------------------------------

const CLOCK = 1000;
const TICKS = 90000; // of the pictures

/**
 * A film as the pieces of a file, to be put one behind the other (ftyp, moov, mdat): it begins to play before all of it has come.
 * video: { w, h, setup (avcC), matrix, frames: [{ data, at, span (seconds), key }] in the order they were made };
 * audio: { entry, scale, start, frames: [{ data, span (in its own ticks) }] } or null.
 */
export function writeFilm({ video, audio = null }) {
  const pictures = pictureTrack(video);
  const sounds = audio && audio.frames.length ? soundTrackOut(audio) : null;
  const tracks = [pictures, sounds].filter(Boolean);
  const ftyp = box("ftyp", ascii("isom"), bytes([0x200, 4]), ascii("isomiso2avc1mp41"));
  const seconds = Math.max(...tracks.map((t) => t.seconds));
  const mvhd = box("mvhd", bytes([0, 4], [0, 4], [0, 4], [CLOCK, 4], [Math.round(seconds * CLOCK), 4], [0x10000, 4], [0x100, 2], [0, 10]), MATRIX, new Uint8Array(24), bytes([tracks.length + 1, 4]));
  const build = (offsets) => box("moov", mvhd, ...tracks.map((t, i) => t.trak(i + 1, offsets[i])));
  // Half a second of pictures, half a second of sound, and so on: what is seen and heard together lies together.
  const order = interleaved(tracks);
  const head = ftyp.length + build(tracks.map((t) => t.chunks.map(() => 0))).length + 8;
  const offsets = tracks.map(() => []);
  let at = head;
  for (const [t, c] of order) {
    offsets[t][c] = at;
    at += tracks[t].chunks[c].size;
  }
  const mdat = new Uint8Array(8);
  new DataView(mdat.buffer).setUint32(0, at - head + 8);
  mdat.set(ascii("mdat"), 4);
  return [ftyp, build(offsets), mdat, ...order.flatMap(([t, c]) => tracks[t].chunks[c].parts)];
}

function interleaved(tracks) {
  const order = tracks.flatMap((t, i) => t.chunks.map((c, k) => [i, k, c.at]));
  return order.sort((a, b) => a[2] - b[2] || a[0] - b[0]).map(([t, c]) => [t, c]);
}

const u32s = (list) => {
  const out = new Uint8Array(list.length * 4);
  const v = new DataView(out.buffer);
  list.forEach((n, i) => v.setUint32(i * 4, n >>> 0));
  return out;
};
const table = (type, rows, each) => box(type, u32s([0, rows.length / each]), u32s(rows));

/** Runs of the same number: [count, value, count, value…]. */
function runsOf(list) {
  const out = [];
  for (const v of list) {
    if (out.length && out[out.length - 1] === v) out[out.length - 2]++;
    else out.push(1, v);
  }
  return out;
}

/** Samples gathered into chunks of half a second. */
function chunked(frames, spanOf) {
  const chunks = [];
  let t = 0;
  for (const f of frames) {
    let c = chunks[chunks.length - 1];
    if (!c || t - c.at >= 0.5) chunks.push((c = { at: t, parts: [], size: 0 }));
    c.parts.push(f.data);
    c.size += f.data.length;
    t += spanOf(f);
  }
  return chunks;
}

const chunkTables = (chunks, offsets) => {
  const per = [];
  chunks.forEach((c, i) => { if (!i || c.parts.length !== chunks[i - 1].parts.length) per.push(i + 1, c.parts.length, 1); });
  return [table("stsc", per, 3), table("stco", offsets, 1)];
};
const sizesOf = (frames) => box("stsz", u32s([0, 0, frames.length]), u32s(frames.map((f) => f.data.length)));
const dinf = () => box("dinf", box("dref", bytes([0, 4], [1, 4]), box("url ", bytes([1, 4]))));
const handler = (kind, words) => box("hdlr", bytes([0, 4], [0, 4]), ascii(kind), new Uint8Array(12), ascii(words + "\0"));
const mediaHead = (scale, ticks) => box("mdhd", bytes([0, 4], [0, 4], [0, 4], [scale, 4], [Math.round(ticks), 4], [0x55c4, 2], [0, 2]));
const trackHead = (id, seconds, sound, matrix, w, h) => box("tkhd", bytes([7, 4], [0, 4], [0, 4], [id, 4], [0, 4], [Math.round(seconds * CLOCK), 4], [0, 8], [0, 2], [sound ? 1 : 0, 2], [sound ? 0x100 : 0, 2], [0, 2]), matrix, bytes([w * 0x10000, 4], [h * 0x10000, 4]));
/** What the beginning of a track leaves out (from > 0, in its own ticks), or how long it waits (wait, in seconds). */
function editList(seconds, from, wait = 0) {
  if (!from && !wait) return [];
  const rows = [];
  if (wait) rows.push(Math.round(wait * CLOCK), 0xffffffff, 0x10000);
  rows.push(Math.round(seconds * CLOCK), from, 0x10000);
  return [box("edts", table("elst", rows, 3))];
}

function pictureTrack({ w, h, setup, matrix, frames }) {
  const first = Math.min(...frames.map((f) => f.at));
  const shown = frames.map((f) => Math.round((f.at - first) * TICKS));
  // Pictures come in the order they are decoded; when each is decoded is its place in the order of showing, moved back as
  // far as any of them needs (encoders that look ahead send some pictures before the ones shown earlier).
  const sorted = [...shown].sort((a, b) => a - b);
  const back = Math.max(0, ...sorted.map((t, i) => t - shown[i]));
  const end = Math.max(...frames.map((f, i) => shown[i] + Math.round(f.span * TICKS)));
  const spans = sorted.map((t, i) => Math.max(1, (i + 1 < sorted.length ? sorted[i + 1] : Math.max(end, t + 1)) - t));
  const seconds = end / TICKS;
  const entry = box("avc1", new Uint8Array(6), bytes([1, 2], [0, 2], [0, 2], [0, 12], [w, 2], [h, 2], [0x480000, 4], [0x480000, 4], [0, 4], [1, 2]), new Uint8Array(32), bytes([0x18, 2], [0xffff, 2]), box("avcC", setup));
  const turned = frames.map((f, i) => ({ ...f, span: spans[i] / TICKS }));
  const chunks = chunked(turned, (f) => f.span);
  const keys = frames.flatMap((f, i) => (f.key ? [i + 1] : []));
  const late = back ? [table("ctts", runsOf(shown.map((t, i) => t - sorted[i] + back)), 2)] : [];
  return {
    seconds,
    chunks,
    trak: (id, offsets) => box("trak", trackHead(id, seconds, false, matrix || MATRIX, w, h), ...editList(seconds, back),
      box("mdia", mediaHead(TICKS, end), handler("vide", "VideoHandler"),
        box("minf", box("vmhd", bytes([1, 4], [0, 8])), dinf(),
          box("stbl", box("stsd", bytes([0, 4], [1, 4]), entry), table("stts", runsOf(spans), 2), ...(keys.length === frames.length ? [] : [table("stss", keys, 1)]), ...late,
            ...[chunkTables(chunks, offsets)].flatMap(([stsc, stco]) => [stsc, sizesOf(frames), stco]))))),
  };
}

function soundTrackOut({ entry, scale, start = 0, frames }) {
  const ticks = frames.reduce((n, f) => n + f.span, 0);
  const from = Math.max(0, Math.round(start * scale));
  const wait = Math.max(0, -start);
  const seconds = (ticks - from) / scale;
  const chunks = chunked(frames, (f) => f.span / scale);
  return {
    seconds: seconds + wait,
    chunks,
    trak: (id, offsets) => box("trak", trackHead(id, seconds + wait, true, MATRIX, 0, 0), ...editList(seconds, from, wait),
      box("mdia", mediaHead(scale, ticks), handler("soun", "SoundHandler"),
        box("minf", box("smhd", bytes([0, 4], [0, 2], [0, 2])), dinf(),
          box("stbl", box("stsd", bytes([0, 4], [1, 4]), entry), table("stts", runsOf(frames.map((f) => f.span)), 2),
            ...[chunkTables(chunks, offsets)].flatMap(([stsc, stco]) => [stsc, sizesOf(frames), stco]))))),
  };
}
