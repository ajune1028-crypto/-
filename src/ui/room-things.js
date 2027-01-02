// What is in a room, piece by piece and as one whole, in the one form everything travels in (src/clipboard.js's items): to be
// looked at in 비서 and put into the room I am in (the owner, 15 November: "나의 방들을 볼 수 있어서… 거기서 내 방에 옮기거나"; 28
// November: "애니메이션이라던지 모든 비서가 가져오고… 텍스트밖에 못 가져오면 말이 안 됨"; 26 December: "이 방을 여기다 옮겨주고").

import { openRoom } from "../sync/open-room.js";
import { filmOf } from "../core/film.js";
import { openNote } from "../sync/open-note.js";
import { paperBook } from "./paper-book.js";
import { noteEntry } from "../notes.js";
import { liftText } from "../core/edit.js";
import { carryStrokes, BOARD_INK_UNIT as INK_UNIT } from "../core/ink.js";
import { inkBox } from "../core/preview.js";
import { noteInSeconds, clipSpan } from "../core/song.js";
import { keepOf, playOrder } from "../core/board.js";
import { shownOf } from "../core/hold.js";
import { frameDocOf } from "../core/anim.js";
import { filmAsPhoto } from "./moving.js";

/** Opens a room, or a note, quietly. Whoever opens one closes it. */
export async function openPlace(app, id) {
  const note = noteEntry(app.store, id);
  return note ? (await openNote(app, note)).session : openRoom(app, id);
}

/** The recordings hidden in words, out of the room (or note) they are kept in: its files' ops as they are. */
export async function fileOpsFrom(app, id, names) {
  const session = await openPlace(app, id);
  try {
    const want = new Set(names);
    return (await session.channel.load("files")).filter((op) => want.has(op.f));
  } finally {
    session.close();
  }
}

/** A drawing as it would be seen about `side` px large. */
export function drawn(ink, side = 260, ids = null) {
  const list = (ids || ink.strokes().map((s) => s.id));
  const box = inkBox([ink.strokes().filter((s) => list.includes(s.id))]);
  if (!box) return null;
  const k = Math.max(INK_UNIT / 4, Math.max(box[2] - box[0], box[3] - box[1]) / side);
  const strokes = carryStrokes(ink, list, k);
  return strokes.length ? { kind: "ink", strokes } : null;
}

const clipOf = (song, clip) => {
  const src = song.source(clip.src);
  return src && {
    src: clip.src, offset: clip.offset, length: clip.length, speed: clip.speed || 1, tint: clip.tint, muted: clip.muted,
    source: { duration: src.dur / 1000, notes: song.notesOf(src.id).map(noteInSeconds), peaks: src.peaks, blob: src.blob, name: src.name, scale: song.scaleOf(src.id) },
  };
};

/**
 * { pieces, whole }: pieces [{ item, at, by, name }], the newest first; whole: the items that put the whole room somewhere,
 * in their order. The session must be open.
 */
export async function readRoom(session, kind, room, { papers = null } = {}) {
  const pieces = [];
  const whole = [];
  const add = (item, at, by, name = "") => item && pieces.push({ item, at, by, name });
  if (kind === "creative-song") {
    const song = await session.load("song");
    const clips = song.layout().map((c) => ({ c, item: clipOf(song, c) })).filter((x) => x.item);
    for (const { c, item } of clips) add({ kind: "song-clip", room, ...item }, c.at || 0, c.by, item.source.name);
    if (clips.length) {
      const first = Math.min(...clips.map(({ c }) => c.start));
      whole.push({ kind: "song-clips", room, whole: true, clips: clips.map(({ c, item }) => ({ ...item, dx: c.start - first, dy: c.row, span: clipSpan(c) })) });
    }
  } else if (kind === "creative-board") {
    const board = await session.load("board");
    const ink = await session.load("k:board");
    const items = board.items();
    for (const i of items) {
      const by = i.by;
      if (i.kind === "note" && (i.text || "").trim()) add({ kind: "text", text: i.text }, i.at || 0, by);
      else if (i.kind === "photo") add({ kind: "photo", src: i.data.src, w: i.data.w, h: i.data.h, ...filmOf(i.data), ...(i.data.file ? { file: i.data.file, room } : {}), ...(i.data.alpha ? { alpha: true } : {}), ...shownOf(i) }, i.at || 0, by);
      else if (i.kind === "song") add({ kind: "board-items", room, items: [{ kind: "song", dx: 0, dy: 0, data: i.data, ...keepOf(i) }], strokes: [] }, i.at || 0, by, i.data.name);
    }
    add(drawn(ink), Math.max(0, ...ink.strokes().map((s) => s.at || 0)));
    if (items.length || ink.strokes().length) {
      const x0 = Math.min(...items.map((i) => i.x), ...ink.strokes().map((s) => Math.min(...s.pts.filter((_, k) => k % 3 === 0)) / INK_UNIT));
      const y0 = Math.min(...items.map((i) => i.y), ...ink.strokes().map((s) => Math.min(...s.pts.filter((_, k) => k % 3 === 1)) / INK_UNIT));
      const place = new Map(items.map((i, n) => [i.id, n]));
      const order = playOrder(board).map((i) => place.get(i.id ?? i)).filter((n) => n !== undefined);
      whole.push({
        kind: "board-items", room, items: items.map((i) => ({ kind: i.kind, dx: i.x - x0, dy: i.y - y0, w: i.w, data: i.kind === "note" ? { text: i.text || "" } : i.data, ...keepOf(i) })),
        strokes: ink.strokes().map((s) => ({ pts: s.pts.map((v, k) => (k % 3 === 0 ? v - Math.round(x0 * INK_UNIT) : k % 3 === 1 ? v - Math.round(y0 * INK_UNIT) : v)), c: s.c, w: s.w, z: s.z, b: s.b, s: s.s, n: s.n, q: s.q, o: s.o })),
        links: board.links ? board.links().map((l) => [place.get(l.a), place.get(l.b)]).filter(([a, b]) => a !== undefined && b !== undefined) : [], withs: board.withs ? board.withs().map((w) => [place.get(w.a), place.get(w.b), w.at]).filter(([a, b]) => a !== undefined && b !== undefined) : [], order,
      });
    }
  } else if (kind === "creative-draw") {
    const draw = await session.load("draw");
    const all = [];
    for (const layer of draw.layers()) {
      const ink = await session.load("k:L" + layer.id);
      const item = drawn(ink);
      if (!item) continue;
      add(item, Math.max(0, ...ink.strokes().map((s) => s.at || 0)), layer.by, layer.name);
      if (layer.visible !== false) all.push(ink);
    }
    if (all.length) whole.push(drawn(joined(all), 300));
  } else if (kind === "creative-anim") {
    const anim = await session.load("anim");
    const inks = [];
    for (const f of anim.frames()) inks.push([f, await session.load(frameDocOf(f.id))]);
    const one = joined(inks.map(([, ink]) => ink));
    const box = inkBox([one.strokes()]);
    const k = box ? Math.max(box[2] - box[0], box[3] - box[1]) / 260 : 1;
    const frames = inks.map(([f, ink], n) => {
      const item = drawn(ink);
      add(item, Math.max(0, ...ink.strokes().map((s) => s.at || 0)), f.by, `${n + 1}장`);
      // (All frames from the same corner and at the same size, so they still move as they did.)
      return ink.strokes().map((s) => ({ pts: s.pts.map((v, i) => (i % 3 === 0 ? (v - box[0]) / k : i % 3 === 1 ? (v - box[1]) / k : v)), c: s.c, w: s.w, z: s.z, b: s.b, s: s.s, n: s.n, q: s.q, o: s.o }));
    });
    if (frames.some((f) => f.length)) whole.push({ kind: "frames", frames });
    const song = await session.load("song");
    for (const c of song.layout()) { const item = clipOf(song, c); add(item && { kind: "song-clip", room, ...item }, c.at || 0, c.by, item?.source.name); }
  } else {
    // Words: a writing room's days, a note's papers.
    const keys = papers || session.days();
    const texts = { kind: "text", text: "", marks: [], atts: [], room };
    for (const key of keys) {
      const sheet = await session.load("s:" + key);
      const ink = await session.load("k:" + key);
      const chars = sheet.chars();
      let line = [];
      const end = () => {
        const words = line.filter((c) => c.v !== "\n");
        if (words.some((c) => c.v.trim())) add({ ...liftText(sheet, words.map((c) => c.id)), room }, Math.max(...words.map((c) => c.at || 0)), words[0].by);
        line = [];
      };
      for (const c of chars) (c.v === "\n" ? end() : line.push(c));
      end();
      for (const a of sheet.attachments()) {
        if (!sheet.spanOf(a)) continue;
        if (a.kind === "photo") add({ kind: "photo", src: a.data, w: a.w, h: a.h, ...filmOf(a) }, a.at || 0, a.by);
      }
      const laid = ink.pics().map((p) => [{ kind: "photo", src: p.src, w: p.w, h: p.h, ...filmOf(p), ...shownOf(p), ...(p.file ? { file: p.file, room } : {}) }, p]);
      for (const [item, p] of laid) add(item, p.at || 0, p.by);
      const pic = drawn(ink);
      add(pic, Math.max(0, ...ink.strokes().map((s) => s.at || 0)) || Date.parse(key + "T12:00:00") || 0);
      if (chars.length) {
        const lifted = liftText(sheet, chars.map((c) => c.id));
        const from = texts.text ? texts.text.length + 1 : 0;
        texts.text += (texts.text ? "\n" : "") + lifted.text;
        for (const k of ["marks", "atts"]) texts[k].push(...(lifted[k] || []).map(([a, b, v]) => [a + from, b + from, v]));
      }
      whole.push(...laid.map(([item]) => item));
      if (pic) whole.push(pic);
    }
    if (texts.text.trim()) whole.unshift(texts);
  }
  pieces.sort((a, b) => b.at - a.at);
  return { pieces, whole };
}

/**
 * One thing of a room whole, as it travels (src/clipboard.js's items): p is a piece as core/made.js found it. The session must be open and
 * its documents read (ui/made-keep.js readWhole). as: what the room it goes into wants of an animation: its "frames", else a picture that moves.
 */
export async function takeOut(session, kind, room, p, { as = "photo" } = {}) {
  if (p.k === "film") {
    if (as === "photo") return filmAsPhoto(session);
    return (await readRoom(session, kind, room)).whole.find((i) => i.kind === "frames") || null;
  }
  if (p.whole) return (await readRoom(session, kind, room)).whole[0] || null;
  if (p.k === "ink") return drawn(session.doc(p.doc), 260, p.strokes);
  if (p.k === "words" && p.doc) {
    const sheet = session.doc(p.doc);
    const chars = sheet.chars();
    const from = chars.findIndex((c) => c.id === p.id);
    const to = chars.findIndex((c) => c.id === p.z);
    return from < 0 || to < from ? null : { ...liftText(sheet, chars.slice(from, to + 1).map((c) => c.id)), room };
  }
  if (kind === "creative-board") {
    const i = session.doc("board").item(p.id);
    if (!i) return null;
    if (i.kind === "note") return { kind: "text", text: i.text || "" };
    if (i.kind === "photo") return photoItem({ ...i.data, ...shownOf(i) }, room);
    return { kind: "board-items", room, items: [{ kind: "song", dx: 0, dy: 0, data: i.data, ...keepOf(i) }], strokes: [] };
  }
  if (p.k === "sound") {
    const song = session.doc("song");
    const c = song.layout().find((x) => x.id === p.id);
    const item = c && clipOf(song, c);
    return item ? { kind: "song-clip", room, ...item } : null;
  }
  for (const day of session.days()) {
    const a = session.doc("s:" + day).attachments().find((x) => x.id === p.id);
    if (a) return photoItem({ ...a, src: a.data }, room);
    const pic = session.doc("k:" + day).pics().find((x) => x.id === p.id);
    if (pic) return photoItem(pic, room);
  }
  return null;
}
const photoItem = (o, room) => ({ kind: "photo", src: o.src, w: o.w, h: o.h, ...filmOf(o), ...shownOf(o), ...(o.file ? { file: o.file, room } : {}), ...(o.alpha ? { alpha: true } : {}) });

/** Several drawings read as one. */
function joined(inks) {
  const all = new Map(inks.flatMap((ink) => ink.strokes()).map((s) => [s.id, s]));
  return { strokes: () => [...all.values()], get: (id) => all.get(id) };
}

/** A room of mine (or a note), read quietly. */
export async function roomThings(app, entry) {
  const session = await openPlace(app, entry.id);
  try {
    const note = noteEntry(app.store, entry.id);
    const papers = note ? paperBook({ session }).keys() : null;
    const people = new Map(session.room.members().map((m) => [m.id, m]));
    const got = await readRoom(session, entry.kind, entry.id, { papers });
    return { ...got, people };
  } finally {
    session.close();
  }
}
