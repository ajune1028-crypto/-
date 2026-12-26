// A note on its way somewhere: into another note (its papers go after what that one has), or into a room, as that room takes
// it (the owner, 10 December: "내가 만든 노트를 내 방에 넣기도 가능하고 아주 자연스럽게"; 14 November: "일상·창작이 따로 놀지 않게").
// Words keep what is hidden in them: photos, recordings, highlighting.

import { openRoom } from "../sync/open-room.js";
import { openNote } from "../sync/open-note.js";
import { paperBook } from "./paper-book.js";
import { liftText, placeTextOps } from "../core/edit.js";
import { ROOT } from "../core/crdt.js";
import { dayKey } from "../core/time.js";
import { addItemOps } from "../core/board.js";
import { copyInkOps } from "../core/ink.js";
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
    if (sheet.chars().length || ink.strokes().length) out.push({ sheet, ink });
  }
  return { papers: out, files: await session.channel.load("files") };
}

/** Puts a note into another note or a room. Resolves with the paper (or the day) it went to. */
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
    if (room.kind === "creative-board") {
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
          to.commit("board", addItemOps(to.clock, board, { kind: "photo", x: right, y, data: { src: a.data, w: a.w, h: a.h }, by: me }).ops);
          y += 220;
        }
      }
      await sent(to);
      return "board";
    }
    const day = dayKey(Date.now(), to.room.meta("tz") || undefined);
    const sheet = await to.loadSheet(day);
    for (const p of papers) {
      if (!p.sheet.chars().length) continue;
      if (sheet.text() && !sheet.text().endsWith("\n")) {
        const id = to.clock.next();
        to.commit("s:" + day, [{ t: "ins", id, after: sheet.ids().at(-1) || ROOT, v: "\n", by: me, at: Date.now() }]);
      }
      const made = placeTextOps(sheet, to.clock, liftText(p.sheet, p.sheet.ids()), { after: sheet.ids().at(-1) || ROOT, by: me });
      to.commit("s:" + day, made.ops);
    }
    if (files.length) to.commit("files", files);
    await sent(to);
    return day;
  } finally {
    to.close();
  }
}
