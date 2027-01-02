// Anything 비서 keeps, as a piece of paper cut to what is on it (the owner, 26 December: "텍스트나 글씨나 그림이나 녹음 직사각형이나 모든
// 크기에 맞게… A4 그대로 넣는 게 아니라 내가 한 거에 조금보다 더 크게 잘라 줘서… 가로 넓이는 똑같이"): all of one width, each only as
// long as what it holds and a little more. A note is its paper and can be read; a recording is the rectangle it is in the rooms;
// a drawing is cut out round its lines; a photo has the rim of a print; cards and clips lie as they lie in their room.
//
// Said on it, and nothing else: whose it is when it is not mine (their face), the house it lives in, and a tab that says PC
// on what came from one ("꼬다리").

import { h, icon } from "./dom.js";
import { faceOf } from "./face.js";
import { houseShape } from "./house.js";
import { soundTitle } from "./names.js";
import { lengthText } from "../core/voice-shape.js";
import { voiceView } from "./voice-view.js";
import { roomWindow, fitPages } from "./room-window.js";
import { cutInk, pictureOf, doorOf } from "./preview-pic.js";
import { myOwnColor, currentTheme } from "./theme.js";
import { textPreview, waveDigits, boardPreview } from "../core/preview.js";
import { BoardDoc, addItemOps, setItemOps, keptFields } from "../core/board.js";
import { photoRise, partIn } from "../core/hold.js";
import { Clock } from "../core/crdt.js";
import { lookOf } from "../core/home-look.js";
import { memberColor, personColor } from "../core/paint.js";
import { sayWhen } from "../core/time.js";
import { fromBase64 } from "../audio/peaks.js";
import { getSettings, roomEntry } from "../identity.js";
import { mainProfile } from "../profiles.js";
import { housesOf } from "../houses.js";

const BARS = 40;
/** How a piece lies: a paper never quite straight, the same way every time. */
const LEANS = [-0.9, 0.7, -0.4, 1, 0.3, -0.7];
const leanOf = (id) => LEANS[[...String(id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % LEANS.length];

/** My own colour as it is written on the page's colours. */
function myTone(app) {
  const c = myOwnColor(getSettings(app.store), mainProfile(app.store)?.color);
  return c?.hex || c?.color || 0;
}
const toneColor = (tone) => (typeof tone === "string" ? personColor({ hex: tone }, currentTheme()) : memberColor(tone, currentTheme()));

/** The lines of a note after the one that names it. */
export function under(n) {
  const words = String(n.words || "").trim();
  if (n.named) return words;
  const cut = words.indexOf("\n");
  return cut < 0 ? "" : words.slice(cut + 1).trim();
}

/** Recordings as they lie one after another. clips: [{ peaks, offset, length, start, row, tint }] */
function songOf(clips, mine) {
  const end = Math.max(1, ...clips.map((c) => c.start + c.length));
  const at = (ms) => Math.round((ms / end) * 1000);
  return {
    t: "song", notes: [],
    clips: clips.map((c) => [at(c.start), Math.max(1, Math.min(1000 - at(c.start), at(c.length))), c.row || 0]),
    waves: clips.map((c) => [c.tint ?? mine, waveDigits(fromBase64(c.peaks || ""), c.offset || 0, (c.offset || 0) + c.length, Math.max(3, Math.round((BARS * c.length) / end))), 0, c.length / (c.speed || 1) / 1000]),
  };
}
/** Cards taken from a whiteboard, as they lie to each other. */
function boardOf(items, mine) {
  const board = new BoardDoc();
  const clock = new Clock("pv");
  for (const it of items.slice(0, 32)) {
    const made = addItemOps(clock, board, { kind: it.kind, x: Math.round(it.dx || 0), y: Math.round(it.dy || 0), data: it.data, by: "me" });
    for (const op of made.ops) board.apply(op);
    // As large as they were, turned and cut as they were.
    const keep = keptFields(it.kind, it, it.data);
    if (Object.keys(keep).length) for (const op of setItemOps(clock, board, made.id, keep).ops) board.apply(op);
  }
  return boardPreview(board, null, { toneOf: () => mine });
}

const photoEl = (src, wide = 4, high = 3, cut = null) => {
  const shape = Math.max(0.72, Math.min(1.8, 1 / photoRise({ w: wide || 4, h: high || 3 }, cut)));
  const el = h("span", { class: "pc-photo", style: { aspectRatio: String(shape), backgroundImage: `url("${src}")` } });
  if (!cut) return el;
  // Only the part that is seen of it.
  const { size, at } = partIn(wide || 4, high || 3, cut, shape);
  const all = (v) => v.map((n) => (n * 100).toFixed(2) + "%").join(" ");
  return Object.assign(el.style, { backgroundSize: all(size), backgroundPosition: all(at) }), el;
};
/** A film shows its first picture, and that it is one: ▶ and how long. */
const seenEl = (p) => { const el = photoEl(p.src, p.w, p.h, p.cut); if (p.video) el.append(h("span", { class: "pc-film" }, icon("play"), lengthText(p.dur || 0))); return el; };
const inkEl = (pic) => pic && h("img", { class: "pc-ink", src: pic.img, width: pic.w, height: pic.h, alt: "", draggable: "false" });

/** A recording's rectangle: its shape, its name, how long it is. */
function recording(app, { name, peaks, offset = 0, ms, tone }) {
  return h("span", { class: "pc-rec", style: { "--c": toneColor(tone ?? myTone(app)) } },
    h("span", { class: "pc-play", "aria-hidden": "true" }, icon("play")),
    voiceView(fromBase64(peaks || ""), offset, offset + ms, { cls: "pc-wave" }),
    h("b", { text: soundTitle(name).title }), h("em", { text: lengthText(ms) }));
}

/** What stands on it: { cls, body, paper: whether it is a paper }. */
function bodyOf(app, t) {
  if (t.kind === "note") {
    const n = t.note;
    const rest = under(n);
    return { cls: "pc-paper pc-note" + ((n.pages || 1) > 1 ? " pc-more" : ""), paper: true, body: [
      h("b", { class: "pc-name", text: n.title || "이름 없음" }), rest && h("span", { class: "pc-words", text: rest }), n.photo && photoEl(n.photo.img, n.photo.w, n.photo.h), inkEl(n.pic)] };
  }
  const item = t.item;
  if (t.kind === "sound") return { cls: "pc-sound", body: [recording(app, { name: t.sound.name, peaks: t.sound.peaks, offset: t.sound.offset || 0, ms: t.sound.dur * 1000, tone: t.sound.tone })] };
  if (t.kind === "words") return { cls: "pc-paper", paper: true, body: [h("span", { class: "pc-words", text: String(item.text || "").trim() })] };
  if (t.kind === "photo") return { cls: "pc-print", paper: true, body: [seenEl(item)] };
  if (t.kind === "ink") return { cls: "pc-cut", body: [inkEl(cutInk(item.strokes, { rim: true }))] };
  if (t.kind === "clips") {
    const list = item.kind === "song-clip" ? [{ ...item, dx: 0, dy: 0 }] : item.clips || [];
    if (list.length === 1) return { cls: "pc-sound", body: [recording(app, { name: list[0].source?.name, peaks: list[0].source?.peaks, offset: list[0].offset || 0, ms: list[0].length, tone: list[0].tint })] };
    const low = Math.min(...list.map((c) => c.dy || 0));
    return { cls: "pc-paper", paper: true, body: windowOf({ kind: "creative-song", preview: songOf(list.slice(0, 32).map((c) => ({ peaks: c.source?.peaks, offset: c.offset, length: c.length, start: c.dx || 0, row: (c.dy || 0) - low, tint: c.tint })), myTone(app)) }) };
  }
  if (t.kind === "cards") {
    const one = (item.items || []).length === 1 && !item.strokes?.length ? item.items[0] : null;
    if (one?.kind === "photo") return { cls: "pc-print", paper: true, body: [seenEl({ ...one.data, cut: one.cut })] };
    if (one?.kind === "note") return { cls: "pc-paper", paper: true, body: [h("span", { class: "pc-words", text: one.data.text || "" })] };
    if (one?.kind === "song") return { cls: "pc-sound", body: [recording(app, { name: one.data.name, peaks: one.data.peaks, offset: one.data.offset || 0, ms: (one.data.dur || 0) * 1000 || one.data.length || 0, tone: one.tint })] };
    if (!item.items?.length) return { cls: "pc-cut", body: [inkEl(cutInk(item.strokes, { rim: true }))] };
    return { cls: "pc-paper", paper: true, body: windowOf({ kind: "creative-board", preview: boardOf(item.items, myTone(app)) }) };
  }
  if (t.kind === "frames") return { cls: "pc-cut", body: [inkEl(cutInk(item.frames.find((f) => f.length) || [], { rim: true }))] };
  if (t.kind === "room") {
    const room = t.room || roomEntry(app.store, item.room) || { kind: item.roomKind };
    return { cls: "pc-paper pc-room", paper: true, body: [h("b", { class: "pc-name", text: t.name || room.name || "" }), ...windowOf(room, { pic: pictureOf(app.store, room.id), door: doorOf(app.store, room.id)?.img || null })] };
  }
  return { cls: "pc-paper", paper: true, body: [h("span", { class: "pc-words", text: t.name || "" })] };
}
function windowOf(room, { pic = null, door = null } = {}) {
  return [h("span", { class: "pc-window" }, roomWindow(room, { pic, door, look: lookOf(null) }))];
}

/** Where it came from, on a tab: { icon, word } or null. */
export function originOf(t) {
  const f = t.file || t.note?.file || t.sound?.file || t.item?.file2;
  if (!f) return null;
  return f.via === "pc" ? { icon: "monitor", word: "PC", file: f } : { icon: "file", word: "파일", file: f };
}

/**
 * The piece of `t` (src/things.js). onclick: what a press on it does; put: what its ＋ (into the room I am in) does, or null;
 * by: { name, color, photo } when it is somebody else's.
 */
export function scrap(app, t, { onclick = null, put = null, by = null, plain = false } = {}) {
  const look = bodyOf(app, t);
  // A coloured note is one written straight from home that is in no house yet, and its tab says so (the owner, 26 December:
  // "그거 색깔 다르게 하는 기준이 뭐고 그런 걸 1도 모르겠거든").
  const loose = t.kind === "note" && t.tone !== null && t.tone !== undefined;
  const from = plain ? null : originOf(t) || (loose ? { icon: "pen", word: "정리 전", why: "홈에서 바로 쓰고 아직 집에 안 넣은 노트예요" } : null);
  const house = plain ? null : housesOf(app.store, t.id)[0];
  const said = t.kind === "sound" ? soundTitle(t.name).title : t.name;
  return h("div", { class: "scrap " + look.cls + (t.tone === null || t.tone === undefined ? "" : " pc-tone") + (from ? " pc-tabbed" : ""), data: { thing: t.id, kind: t.kind, tone: t.tone ?? null }, style: { "--lean": (look.cls === "pc-sound" ? 0 : leanOf(t.id)) + "deg" } },
    from && h("span", { class: "pc-tab", title: from.why || [from.file.name, from.file.at && sayWhen(from.file.at)].filter(Boolean).join(" · ") }, icon(from.icon), from.word),
    h("button", { class: "pc-face", type: "button", "aria-label": said || "이름 없음", onclick }, look.body),
    by && h("span", { class: "pc-by" }, faceOf(by)),
    house && h("span", { class: "pc-house", title: house.name }, houseShape(house)),
    put && h("button", { class: "pc-put", type: "button", "aria-label": "여기에 놓기", onclick: put }, icon("plus")));
}

const GAP = 0.72; // rem
/**
 * Lays the pieces of each box (.bricks) in columns of one width, every next one where there is most room, so what is newest
 * stays at the top. All are measured first and placed after.
 */
export function layScraps(boxes, { least = 5.9 } = {}) {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const seen = boxes.filter((b) => b.isConnected && b.clientWidth);
  if (!seen.length) return;
  const all = seen.map((box) => {
    const n = Math.max(2, Math.floor((box.clientWidth / rem + GAP) / (least + GAP)));
    return { box, n, w: (box.clientWidth - GAP * rem * (n - 1)) / n };
  });
  for (const { box, w } of all) box.style.setProperty("--pw", w + "px");
  fitPages(seen.flatMap((b) => [...b.querySelectorAll(".pc-window")]));
  const sizes = all.map(({ box }) => [...box.children].map((el) => el.offsetHeight));
  all.forEach(({ box, n, w }, b) => {
    const cols = new Array(n).fill(0);
    [...box.children].forEach((el, i) => {
      let c = 0;
      for (let k = 1; k < n; k++) if (cols[k] < cols[c] - 1) c = k;
      el.style.left = c * (w + GAP * rem) + "px";
      el.style.top = cols[c] + "px";
      cols[c] += sizes[b][i] + GAP * rem * 1.25;
    });
    box.style.height = Math.max(0, ...cols) + "px";
  });
}
