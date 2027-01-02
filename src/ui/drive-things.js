// What goes into my Drive (sync/drive.js): what I chose, a folder for each room under its name, in files one can open
// without this app and any AI can read (the owner, 2 January: "원하는 방마다… 다른에이아이가 보고 막 그럴 수 있으니까"): words as
// text, photos as photos, recordings as sound, drawings as pictures.

import { takeBytes, isExample } from "./my-sounds.js";
import { takeFile } from "./share-take.js";
import { paintLayers, fixedInk } from "./ink.js";
import { refSounds } from "../reference.js";
import { getSettings, setSetting } from "../identity.js";
import { openRoom } from "../sync/open-room.js";
import { openNote } from "../sync/open-note.js";
import { decodeAdpcm } from "../audio/adpcm.js";
import { encodeWav } from "../audio/wav.js";
import { fromBase64 } from "../core/b64.js";
import { inkDocOf, PAPERS, PAGE_W, PAGE_H } from "../core/draw.js";
import { frameDocOf } from "../core/anim.js";
import { inkBox } from "../core/preview.js";

const EXT = { "audio/wav": "wav", "audio/x-wav": "wav", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/m4a": "m4a", "audio/mpeg": "mp3", "audio/webm": "webm", "audio/ogg": "ogg", "audio/aac": "aac", "image/png": "png", "image/webp": "webp", "image/jpeg": "jpg", "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" };
const ext = (type, other) => EXT[String(type || "").split(";")[0].trim()] || other;
/** A name a file may have anywhere. */
export const fileName = (s, other) => String(s || "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || other;
const dated = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const isDay = (day) => /^\d{4}-/.test(day);

// ---- what was chosen -------------------------------------------------------------------------------

export const chosen = (store) => new Set(getSettings(store).driveOf || []);
export function choose(store, keys, on) {
  const now = chosen(store);
  for (const k of keys) now[on ? "add" : "delete"](k);
  setSetting(store, "driveOf", [...now]);
}
/** All there is to choose from: [{ key, name }]. A room with a password is not among them: in Drive it would lie open. */
export function choices(app) {
  return [{ key: "sounds", name: "내 녹음" }, { key: "notes", name: "내 노트" },
    ...(app.store.get("rooms", []) || []).filter((r) => r?.id && !r.local && !r.key).map((r) => ({ key: "r:" + r.id, name: r.name || "이름 없는 방", kind: r.kind }))];
}

// ---- a room as files -------------------------------------------------------------------------------

function dataOf(url) {
  const m = /^data:([^;,]+);base64,(.*)$/.exec(url || "");
  return m && { type: m[1], data: Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0)) };
}

/** What is drawn, as a PNG: layers on a page of w × high strokes' units from (x, y), `px` wide. */
async function picture(layers, { x = 0, y = 0, w, high, px, paper = "#fffdf8" }) {
  const c = document.createElement("canvas");
  c.width = px;
  c.height = Math.max(1, Math.round((px * high) / w));
  const g = c.getContext("2d");
  if (!g) return null;
  if (paper) {
    g.fillStyle = paper;
    g.fillRect(0, 0, c.width, c.height);
  }
  const k = px / w;
  paintLayers(g, layers, c.width, c.height, [k, 0, 0, k, -x * k, -y * k], fixedInk);
  const blob = await new Promise((ok) => c.toBlob(ok, "image/png"));
  return blob && { type: "image/png", data: await blob.arrayBuffer() };
}
const paperOf = (key) => (PAPERS.find(([k]) => k === key) || PAPERS[0])[1];
/** Strokes on no page of a size (a day's sheet, a board): cut out round them. */
async function cutOut(strokes) {
  const box = inkBox([strokes]);
  if (!Number.isFinite(box?.[0])) return null;
  const edge = 60;
  const [w, high] = [box[2] - box[0] + 2 * edge, box[3] - box[1] + 2 * edge];
  const px = Math.round(Math.min(2400, Math.max(600, w * 0.3), (2400 * w) / high));
  return picture([{ strokes }], { x: box[0] - edge, y: box[1] - edge, w, high, px });
}

/** A recording lying in a room: this device's own, else the room's. */
async function recording(app, files, key) {
  const mine = await takeBytes(app, key);
  if (mine) return mine;
  const got = await takeFile(app, files, key);
  if (!got) return null;
  if (got.type !== "audio/adpcm") return { type: got.type, data: got.bytes };
  return asWav(got.bytes);
}
const asWav = (small) => { const { samples, rate } = decodeAdpcm(small); return { type: "audio/wav", data: encodeWav(samples, rate) }; };

/** Everything in one open room or note. What cannot be had now stands among them without its bytes, to be told. */
async function filesOf(app, session, id, kind, title) {
  await session.refreshDocs();
  const out = [];
  const used = new Set();
  const put = (key, name, got) => {
    if (!got) return;
    // (Two alike in one folder: the second is told apart.)
    let called = name;
    for (let n = 2; used.has(called); n++) called = name.replace(/(\.\w+)$/, ` ${n}$1`);
    used.add(called);
    out.push({ key: `${id}:${key}`.slice(0, 110), name: called, type: got.type, data: got.data });
  };
  const words = [];
  const lacking = (what) => out.push({ name: `${title}의 ${what}`, data: null });

  /** A photo as large as the room has it, and the film it is the first picture of. */
  const photo = async (id, on, { src, file, video }) => {
    const files = await session.load("files");
    const whole = file ? await takeFile(app, files, file) : null;
    const p = whole ? { type: whole.type, data: whole.bytes } : dataOf(src);
    if (!video) return p && put("p" + id, `${on}사진.${ext(p.type, "jpg")}`, p);
    const film = await takeFile(app, files, video);
    if (film) put("v" + id, `${on}영상.${ext(film.type, "mp4")}`, { type: film.type, data: film.bytes });
    else lacking("영상");
  };

  for (const day of session.days()) {
    const sheet = await session.load("s:" + day);
    const text = sheet.text().trim();
    if (text) words.push((isDay(day) ? day + "\n" : "") + text);
    const on = isDay(day) ? day + " " : "";
    for (const a of sheet.attachments()) {
      if (a.kind === "photo") await photo(a.id, on, { src: a.data, video: a.video });
      if (a.kind !== "sound") continue;
      const got = (await session.load("files")).file(a.file);
      if (!got) lacking("글 속 녹음");
      else put("a" + a.id, `${on}글 속 녹음.wav`, asWav(fromBase64(got.data)));
    }
    const paper = await session.load("k:" + day);
    for (const p of paper.pics()) await photo(p.id, on, p);
    if (paper.strokes().length) put("k" + day, `${on}그림.png`, await cutOut(paper.strokes()));
  }
  if (kind === "creative-draw") {
    const doc = await session.load("draw");
    const layers = [];
    for (const l of doc.layers()) layers.push({ ...l, strokes: (await session.load(inkDocOf(l.id))).strokes() });
    if (layers.some((l) => l.strokes.length)) put("draw", "그림.png", await picture(layers, { w: PAGE_W, high: PAGE_H, px: 1080, paper: paperOf(doc.paper()) }));
  }
  if (kind === "creative-anim") {
    const doc = await session.load("anim");
    const under = { strokes: (await session.load(frameDocOf("bg"))).strokes() };
    for (const [i, f] of doc.frames().entries()) {
      const strokes = (await session.load(frameDocOf(f.id))).strokes();
      if (strokes.length || under.strokes.length) put("f" + f.id, `장 ${String(i + 1).padStart(2, "0")}.png`, await picture([under, { strokes }], { w: PAGE_W, high: PAGE_H, px: 720, paper: paperOf(doc.settings().paper) }));
    }
  }
  const sounds = [];
  if (kind === "creative-board") {
    for (const item of (await session.load("board")).items()) {
      if (item.kind === "note" && item.text?.trim()) words.push(item.text.trim());
      if (item.kind === "song" && item.data.blob) sounds.push({ blob: item.data.blob, name: item.data.name });
      if (item.kind !== "photo") continue;
      await photo(item.id, "", item.data);
    }
    const ink = (await session.load("k:board")).strokes();
    if (ink.length) put("kboard", "그림.png", await cutOut(ink));
  }
  if (kind === "creative-song" || kind === "creative-anim") {
    const song = await session.load("song");
    const src = new Set(song.clips().map((c) => c.src));
    for (const s of [...src].map((x) => song.source(x)).filter((x) => x?.blob)) sounds.push({ blob: s.blob, name: s.name });
  }
  for (const s of sounds.filter((x, i) => sounds.findIndex((y) => y.blob === x.blob) === i)) {
    const got = await recording(app, await session.load("files"), s.blob);
    if (!got) lacking(`녹음 '${s.name || "이름 없음"}'`);
    else put("s" + s.blob, `${fileName(s.name, "녹음")}.${ext(got.type, "wav")}`, got);
  }
  // (Written here and not gone yet: what the room has is not all of it.)
  if ((app.store.get("outbox:" + id, []) || []).length) lacking("방금 쓴 것");
  if (words.length) out.unshift({ key: id + ":words", name: "글.txt", type: "text/plain", data: words.join("\n\n") + "\n" });
  return out;
}

/** All I chose, as sync/drive.js save() takes it. */
export function driveThings(app) {
  const on = chosen(app.store);
  const things = [];
  const hour = Math.floor(Date.now() / 3600000); // (a friend writes in it too, while I am elsewhere)
  if (on.has("sounds")) {
    const folder = { key: "sounds", name: "내 녹음" };
    const mine = refSounds(app.store).filter((x) => x.blob && !isExample(x));
    // (Parts of one recording are one sound.)
    for (const s of mine.filter((x, i) => mine.findIndex((y) => y.blob === x.blob) === i)) {
      things.push({ key: "sound:" + s.blob, at: s.name || "", name: s.name || "녹음", folder, files: async () => {
        const got = await takeBytes(app, s.blob);
        return got && [{ key: "sound:" + s.blob, name: `${fileName(s.name, "녹음")} ${s.at ? dated(s.at) : ""}`.trim() + "." + ext(got.type, "wav"), type: got.type || "audio/wav", data: got.data }];
      } });
    }
  }
  for (const r of (app.store.get("rooms", []) || []).filter((x) => x?.id && !x.local && !x.key && on.has("r:" + x.id))) {
    things.push({ key: "room:" + r.id, at: [r.at, r.worked || 0, r.name, hour].join("|"), name: r.name || "방", folder: { key: r.id, name: fileName(r.name, "방") }, files: async () => {
      const session = await openRoom(app, r.id);
      try {
        return await filesOf(app, session, r.id, r.kind, r.name || "방");
      } finally {
        session.close();
      }
    } });
  }
  if (on.has("notes")) {
    for (const n of (app.store.get("notes", []) || []).filter((x) => x?.id)) {
      const name = `${fileName(n.name || n.title, "노트")} ${dated(n.made || n.at)}`;
      things.push({ key: "note:" + n.id, at: [n.at, name].join("|"), name: n.title || "노트", folder: { key: "notes", name: "내 노트" }, files: async () => {
        const { session } = await openNote(app, n);
        try {
          // (They lie side by side in one folder, so each carries the note's name.)
          return (await filesOf(app, session, n.id, "note", name)).map((f) => ({ ...f, name: f.name === "글.txt" ? name + ".txt" : `${name} ${f.name}` }));
        } finally {
          session.close();
        }
      } });
    }
  }
  return things;
}
