// A thing 비서 keeps, as a card: the very card a room has on home, drawn by the same code (ui/room-window.js). The owner, 26
// December, of shapes made up for it: "원래 있던 방들의 그거를 왜 안 살리고서 디자인을… 살려 그 하던 거를", and "최소한 단위로 최대를".
// Its name at the top, what is in it on the page (words as words, a recording as its rectangle, a photo, a drawing), the
// day in the page's line, the house it is in at the foot. Nothing else is said, no kind is written.

import { h, icon } from "./dom.js";
import { roomWindow, roomFoot, roomFaces } from "./room-window.js";
import { roomHouses } from "./room-houses.js";
import { soundTitle } from "./names.js";
import { cutPicture, pictureOf, doorOf } from "./preview-pic.js";
import { myOwnColor } from "./theme.js";
import { textPreview, waveDigits, boardPreview } from "../core/preview.js";
import { BoardDoc, addItemOps } from "../core/board.js";
import { Clock } from "../core/crdt.js";
import { lookOf } from "../core/home-look.js";
import { dayWords } from "../core/time.js";
import { fromBase64 } from "../audio/peaks.js";
import { getSettings, roomEntry } from "../identity.js";
import { mainProfile } from "../profiles.js";
import { housesOf } from "../houses.js";
import { facesOf } from "../faces.js";

const BARS = 40;

/** Recordings as they lie one after another, in the colour of whoever made them. clips: [{ peaks, offset, length, start, row, tint }]. */
function songOf(clips, mine) {
  const end = Math.max(1, ...clips.map((c) => c.start + c.length));
  const at = (ms) => Math.round((ms / end) * 1000);
  return {
    t: "song", notes: [],
    clips: clips.map((c) => [at(c.start), Math.max(1, Math.min(1000 - at(c.start), at(c.length))), c.row || 0]),
    waves: clips.map((c) => [c.tint ?? mine, waveDigits(fromBase64(c.peaks || ""), c.offset || 0, (c.offset || 0) + c.length, Math.max(3, Math.round((BARS * c.length) / end))), 0, c.length / (c.speed || 1) / 1000]),
  };
}

/** Cards copied from a whiteboard, as they lie to each other. */
function boardOf(items, mine) {
  const board = new BoardDoc();
  const clock = new Clock("pv");
  for (const it of items.slice(0, 32)) for (const op of addItemOps(clock, board, { kind: it.kind, x: Math.round(it.dx || 0), y: Math.round(it.dy || 0), data: it.data, by: "me" }).ops) board.apply(op);
  return boardPreview(board, null, { toneOf: () => mine });
}

/** The words of a note after the line that names it. */
const under = (n) => {
  const words = String(n.words || "");
  const cut = n.named ? -1 : words.indexOf("\n");
  return n.named ? words : cut < 0 ? words : words.slice(cut + 1);
};

const wordsPage = (text) => {
  const p = textPreview([text]);
  return p && { ...p, runs: [[String(text).trim().slice(0, 160), 0]] };
};

/** What a thing's page shows: { kind (the room it looks like), preview, pic, door }. */
function pageOf(app, t) {
  const mine = myOwnColor(getSettings(app.store), mainProfile(app.store)?.color);
  const tone = typeof mine === "string" ? mine : 0;
  if (t.kind === "note") return { kind: "daily-text", preview: wordsPage(under(t.note)), pic: t.note.pic || null };
  if (t.kind === "words") return { kind: "daily-text", preview: wordsPage(t.item.text) };
  if (t.kind === "sound") return { kind: "creative-song", preview: songOf([{ peaks: t.sound.peaks, offset: t.sound.offset || 0, length: t.sound.dur * 1000, start: 0 }], tone) };
  if (t.kind === "clips") {
    const list = t.item.kind === "song-clip" ? [{ ...t.item, dx: 0, dy: 0 }] : t.item.clips || [];
    const low = Math.min(...list.map((c) => c.dy || 0));
    return { kind: "creative-song", preview: songOf(list.slice(0, 32).map((c) => ({ peaks: c.source?.peaks, offset: c.offset, length: c.length, start: c.dx || 0, row: (c.dy || 0) - low, tint: c.tint })), tone) };
  }
  if (t.kind === "photo") return { kind: "creative-board", door: t.item.src };
  if (t.kind === "ink") return { kind: "creative-draw", pic: cutPicture(t.item.strokes) };
  if (t.kind === "cards") {
    const alone = (t.item.items || []).length === 1 && !t.item.strokes?.length ? t.item.items[0] : null;
    if (alone?.kind === "photo") return { kind: "creative-board", door: alone.data.src };
    if (alone?.kind === "note") return { kind: "daily-text", preview: wordsPage(alone.data.text || "") };
    if (!t.item.items?.length) return { kind: "creative-draw", pic: cutPicture(t.item.strokes) };
    return { kind: "creative-board", preview: boardOf(t.item.items, tone) };
  }
  if (t.kind === "room") {
    const room = t.room || roomEntry(app.store, t.item.room) || { kind: t.item.roomKind };
    return { ...room, pic: pictureOf(app.store, room.id), door: doorOf(app.store, room.id)?.img || null };
  }
  return { kind: "daily-text" };
}

/** The card. Its cell carries data-thing; onclick: what a press does. */
export function thingCard(app, t, { onclick = null } = {}) {
  const page = pageOf(app, t);
  const name = t.kind === "sound" ? soundTitle(t.name).title : t.name || "이름 없음";
  return h("div", { class: "room-cell thing " + t.kind + (t.tone === null || t.tone === undefined ? "" : " tone"), data: { thing: t.id, tone: t.tone ?? null } },
    h("button", { class: "room-row", type: "button", "aria-label": name, onclick },
      h("span", { class: "room-title" }, h("span", { class: "room-name", text: name })),
      roomWindow(page, { pic: page.pic || null, door: page.door || null, when: dayWords(t.at), look: page.door && t.kind !== "room" ? lookOf({ w: "door" }) : lookOf(null) }),
      roomFoot(roomHouses(housesOf(app.store, t.id)), t.kind === "room" ? roomFaces(page, facesOf(app.store)) : null)));
}

/** The place for a new one. */
export function newThing(label, onclick, id = null) {
  return h("button", { class: "thing-new", type: "button", id, onclick }, icon("plus"), h("span", { text: label }));
}
