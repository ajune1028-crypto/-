// A note on its way somewhere: into another note (its papers go after what that one has), or into a room, as that room takes
// it (the owner, 10 December: "내가 만든 노트를 내 방에 넣기도 가능하고 아주 자연스럽게"; 14 November: "일상·창작이 따로 놀지 않게").
// Words keep what is hidden in them: photos, recordings, highlighting.

import { openRoom } from "../sync/open-room.js";
import { filmOf } from "../core/film.js";
import { openNote } from "../sync/open-note.js";
import { paperBook } from "./paper-book.js";
import { liftText, placeTextOps } from "../core/edit.js";
import { ROOT } from "../core/crdt.js";
import { dayKey } from "../core/time.js";
import { addItemOps, setItemOps } from "../core/board.js";
import { shownOf, photoRise } from "../core/hold.js";
import { copyInkOps, landStrokesOps, BOARD_INK_UNIT } from "../core/ink.js";
import { copyPicOps } from "../core/paper-pics.js";
import { drawn } from "./room-things.js";
import { roomEntry } from "../identity.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function sent(session) {
  for (let i = 0; i < 100 && session.pending; i++) await sleep(60);
}

/** My rooms a note can go into: the ones words go into. */
export function noteRooms(app) {
  return app.store.get("rooms", []).filter((r) => ["daily-text", "creative-board"].includes(r.kind)).sort((a, b) => b.at - a.at);
}

/** Every paper of the open note, read whole. */
async function papersOf({ session, book }) {
  const out = [];
  for (const key of book.keys()) {
    const sheet = await session.load("s:" + key);
    const ink = await session.load("k:" + key);
    if (sheet.chars().length || ink.strokes().length || ink.pics().length) out.push({ sheet, ink });
  }
  return { papers: out, files: await session.channel.load("files") };
}

/**
 * Puts a note into another note or a room. Resolves with the paper it went to; for a room { at, left }: where it lies, and
 * what stayed behind in the note as that room has no place for it ("그림", "녹음"), so that it can be said.
 */
export async function putNoteInto(app, from, { note = null, room = null }) {
  const { papers, files } = await papersOf(from);
  if (!papers.length) return null;
  if (note) {
    const { session: to } = await openNote(app, note);
    try {
      const book = paperBook({ session: to });
      let first = null;
      for (const p of papers) {
        const key = book.add();
        first ||= key;
        const text = placeTextOps(to.sheet(key), to.clock, liftText(p.sheet, p.sheet.ids()), { after: ROOT, by: note.me });
        to.commit("s:" + key, text.ops);
        const ink = copyInkOps(to.clock, to.doc("k:" + key), p.ink.strokes(), note.me);
        to.commit("k:" + key, ink.ops);
        const was = p.sheet.ids();
        to.commit("k:" + key, copyPicOps(to.clock, to.doc("k:" + key), p.ink.pics(), note.me, new Map(was.map((id, i) => [id, text.ids[i]]))).ops);
      }
      if (files.length) to.commit("files", files);
      await sent(to);
      return first;
    } finally {
      to.close();
    }
  }
  const to = await openRoom(app, room.id);
  try {
    const me = roomEntry(app.store, room.id)?.memberId;
    const left = [];
    if (room.kind === "creative-board") {
      await to.load("k:board");
      const board = await to.load("board");
      const right = board.items().reduce((x, i) => Math.max(x, i.x + 260), 40);
      let y = 60;
      for (const p of papers) {
        const words = p.sheet.text().trim();
        if (words) {
          to.commit("board", addItemOps(to.clock, board, { kind: "note", x: right, y, data: { text: words.slice(0, 4000) }, by: me }).ops);
          y += 60 + words.split("\n").length * 30;
        }
        for (const a of p.sheet.attachments().filter((x) => x.kind === "photo" && p.sheet.spanOf(x))) {
          to.commit("board", addItemOps(to.clock, board, { kind: "photo", x: right, y, data: { src: a.data, w: a.w, h: a.h, ...filmOf(a) }, by: me }).ops);
          y += 220;
        }
        for (const a of p.ink.pics()) {
          const wide = 240;
          const made = addItemOps(to.clock, board, { kind: "photo", x: right, y, data: { src: a.src, w: a.w, h: a.h, ...filmOf(a), ...(a.file ? { file: a.file } : {}) }, by: me });
          to.commit("board", made.ops);
          if (Object.keys(shownOf(a)).length) to.commit("board", setItemOps(to.clock, board, made.id, shownOf(a)).ops);
          y += Math.round(wide * photoRise(a, a.cut)) + 30;
        }
        if (p.sheet.attachments().some((a) => a.kind === "sound" && p.sheet.spanOf(a))) left.push("녹음");
        // What is drawn on the paper lies under its words.
        const strokes = drawn(p.ink, 320)?.strokes;
        if (strokes) {
          const down = (at) => strokes.flatMap((s) => s.pts.filter((_, i) => i % 3 === at));
          const [w, tall] = [0, 1].map((at) => down(at).reduce((m, v) => Math.max(m, v), 0));
          to.commit("k:board", landStrokesOps(to.clock, to.doc("k:board"), strokes, BOARD_INK_UNIT, (right + w / 2) * BOARD_INK_UNIT, (y + tall / 2) * BOARD_INK_UNIT, me).ops);
          y += tall + 40;
        }
      }
      await sent(to);
      return { at: "board", left: [...new Set(left)] };
    }
    const day = dayKey(Date.now(), to.room.meta("tz") || undefined);
    const sheet = await to.loadSheet(day);
    const ink = await to.load("k:" + day);
    for (const p of papers) {
      if (!p.sheet.chars().length && !p.ink.pics().length) continue;
      if (sheet.text() && !sheet.text().endsWith("\n")) {
        const id = to.clock.next();
        to.commit("s:" + day, [{ t: "ins", id, after: sheet.ids().at(-1) || ROOT, v: "\n", by: me, at: Date.now() }]);
      }
      const first = sheet.ids().at(-1) || null;
      const made = placeTextOps(sheet, to.clock, liftText(p.sheet, p.sheet.ids()), { after: sheet.ids().at(-1) || ROOT, by: me });
      to.commit("s:" + day, made.ops);
      const was = p.sheet.ids();
      to.commit("k:" + day, copyPicOps(to.clock, ink, p.ink.pics(), me, new Map([...was.map((id, i) => [id, made.ids[i]]), [null, first]])).ops);
    }
    if (files.length) to.commit("files", files);
    await sent(to);
    if (papers.some((p) => p.ink.strokes().length)) left.push("그림");
    return { at: papers.some((p) => p.sheet.chars().length || p.ink.pics().length) ? day : null, left };
  } finally {
    to.close();
  }
}
