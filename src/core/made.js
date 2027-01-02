// What was made in a room, piece by piece: each thing itself, with its day and whose it is. It is what 비서 lays under each day
// (the owner, 26 December: "비서는 그 방들을 저렇게 내가 준 이미지로 정렬하는 그런 느낌인거지": 오늘 · 어제 · 12월 23일, and under each what
// was written, sung, drawn and put there, as it is).
//
//   { id, day, at, by, k, … }   the newest first. id, and for what is made of several things z (its last) and doc (where it is), find it
//                               again in its room (ui/room-things.js).
//   k "words" { text, doc }     what one person wrote in a row on one day's sheet, or words on a board
//   k "photo" { src, w, h, video, dur, turn, cut }
//   k "sound" { name, peaks, offset, ms, blob, tint }
//   k "ink"   { strokes, doc }  lines drawn on one day near one another (their ids)
//   k "film"  { n }             an animation of n frames
//
// Only documents that have been read are looked at: read(name) gives one, or null.

import { dayKey } from "./time.js";
import { filmOf } from "./film.js";
import { shownOf } from "./hold.js";
import { inkBox } from "./preview.js";
import { inkDocOf } from "./draw.js";
import { frameDocOf } from "./anim.js";

const WORDS = 260; // letters kept of one person's words in a row

/** Lines that lie near one another: lists of them, the longest first. near: how near, in their own units. */
export function drawnTogether(strokes, near) {
  let groups = [];
  for (const s of strokes) {
    if (s.b === "erase" || !s.pts?.length) continue;
    const b = inkBox([[s]]);
    if (!b) continue;
    const mine = { list: [s], box: b };
    const rest = [];
    for (const g of groups) {
      const apart = g.box[0] - near > mine.box[2] || g.box[2] + near < mine.box[0] || g.box[1] - near > mine.box[3] || g.box[3] + near < mine.box[1];
      if (apart) { rest.push(g); continue; }
      mine.list = g.list.concat(mine.list);
      mine.box = [Math.min(g.box[0], mine.box[0]), Math.min(g.box[1], mine.box[1]), Math.max(g.box[2], mine.box[2]), Math.max(g.box[3], mine.box[3])];
    }
    rest.push(mine);
    groups = rest;
  }
  return groups.map((g) => g.list).sort((a, b) => b.length - a.length);
}

const newest = (list) => list.reduce((t, x) => Math.max(t, x.at || 0), 0);
/** Whose it is, when it is one person's. */
const oneBy = (list) => (list.length && list.every((s) => s.by === list[0].by) ? list[0].by : null);

/** What was drawn on one document, by day: pieces of k "ink". near: see drawnTogether (null: all of a day is one). day: of a sheet, its own. */
function inkPieces(ink, doc, { near = null, day = null, most = 3 } = {}) {
  const days = new Map();
  for (const s of ink?.strokes() || []) {
    if (s.b === "erase") continue;
    const key = day || dayKey(s.at || 0);
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(s);
  }
  return [...days].flatMap(([key, list]) => (near === null ? [list] : drawnTogether(list, near)).slice(0, most)
    .map((g) => ({ k: "ink", id: g[0].id, doc, day: key, at: newest(g), by: oneBy(g), strokes: g.map((s) => s.id) })));
}

/** What one person wrote in a row on a sheet, line after line: [{ id, z, text, by, at }]. */
export function writtenBy(chars) {
  const lines = [[]];
  for (const c of chars) (c.v === "\n" ? lines.push([]) : lines.at(-1).push(c));
  const out = [];
  for (const line of lines) {
    const seen = line.filter((c) => c.v.trim());
    if (!seen.length) continue;
    // (A word put in by another does not make the line theirs.)
    const count = new Map();
    for (const c of seen) count.set(c.by, (count.get(c.by) || 0) + 1);
    const by = [...count].sort((a, b) => b[1] - a[1])[0][0];
    const text = line.map((c) => c.v).join("").trimEnd();
    const last = out.at(-1);
    if (last && last.by === by) Object.assign(last, { z: line.at(-1).id, text: last.text + "\n" + text, at: Math.max(last.at, newest(line)) });
    else out.push({ id: line[0].id, z: line.at(-1).id, text, by, at: newest(line) });
  }
  return out;
}

/** kind: the room's; days: the days of a writing room. */
export function madeIn(kind, read, { days = [], unit = 6.25 } = {}) {
  const out = [];
  const photo = (o, more) => ({ k: "photo", src: o.src, w: o.w, h: o.h, ...filmOf(o), ...shownOf(o), ...more });
  const sounds = (song) => {
    // One recording is one thing, in however many parts it lies now.
    const by = new Map();
    for (const c of song?.layout() || []) {
      const src = song.source(c.src);
      if (!src) continue;
      const day = dayKey(c.at || 0);
      const had = by.get(c.src + day);
      if (had) Object.assign(had, { at: Math.max(had.at, c.at || 0), ...(c.length > had.ms ? { id: c.id, offset: c.offset, ms: c.length, tint: c.tint ?? null } : {}) });
      else by.set(c.src + day, { k: "sound", id: c.id, day, at: c.at || 0, by: c.by, name: src.name || "", peaks: src.peaks || "", blob: src.blob || null, offset: c.offset, ms: c.length, tint: c.tint ?? null });
    }
    out.push(...by.values());
  };
  if (kind === "creative-song") sounds(read("song"));
  else if (kind === "creative-board") {
    for (const i of read("board")?.items() || []) {
      const more = { id: i.id, day: dayKey(i.at || 0), at: i.at || 0, by: i.by };
      if (i.kind === "note") { if ((i.text || "").trim()) out.push({ k: "words", text: i.text.trim().slice(0, WORDS), ...more }); }
      else if (i.kind === "photo") out.push({ ...photo({ ...i.data, turn: i.turn, cut: i.cut }, more) });
      else if (i.kind === "song") out.push({ k: "sound", name: i.data.name || "", peaks: i.data.peaks || "", blob: i.data.blob || null, offset: i.data.offset || 0, ms: i.data.dur || 0, tint: i.tint ?? null, ...more });
    }
    out.push(...inkPieces(read("k:board"), "k:board", { near: 46 * unit }));
  } else if (kind === "creative-draw") {
    // One picture, however many layers it has.
    const all = (read("draw")?.layers() || []).filter((l) => l.visible !== false).flatMap((l) => read(inkDocOf(l.id))?.strokes() || []).filter((s) => s.b !== "erase");
    if (all.length) out.push({ k: "ink", whole: 1, id: all[0].id, day: dayKey(newest(all)), at: newest(all), by: oneBy(all), strokes: [] });
  } else if (kind === "creative-anim") {
    const frames = read("anim")?.frames() || [];
    const all = frames.flatMap((f) => read(frameDocOf(f.id))?.strokes() || []);
    if (all.length) out.push({ k: "film", id: frames[0].id, n: frames.length, day: dayKey(newest(all)), at: newest(all), by: oneBy(all) });
    sounds(read("song"));
  } else {
    for (const day of days) {
      const sheet = read("s:" + day);
      if (sheet) {
        const noon = Date.parse(day + "T12:00:00") || 0;
        for (const w of writtenBy(sheet.chars())) out.push({ k: "words", ...w, text: w.text.slice(0, WORDS), day, at: w.at || noon, doc: "s:" + day });
        for (const a of sheet.attachments()) if (a.kind === "photo" && sheet.spanOf(a)) out.push(photo({ ...a, src: a.data }, { id: a.id, day, at: a.at || noon, by: a.by }));
      }
      const ink = read("k:" + day);
      for (const p of ink?.pics?.() || []) out.push(photo(p, { id: p.id, day, at: p.at || 0, by: p.by }));
      out.push(...inkPieces(ink, "k:" + day, { day, near: 300 }));
    }
  }
  return out.sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1));
}
