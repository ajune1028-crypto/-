// A film put into a room (the owner, 1 January: "동영상도 넣을 수 있게 해줘. 아니 뭐 사진밖에 못 넣으니까 좀 그래"): its file. It is kept on
// this device the moment it is picked, so whoever put it in sees it at once; made light where it is too heavy to travel
// (video/lighten.js); sent to the room, going on the next time where the app was closed halfway; and found again by its
// key on every device. What one sees of it is ui/film.js.

import { newBlobId } from "../sync/blobs.js";
import { putOp } from "../core/files.js";
import { toBase64 } from "../core/b64.js";
import { lightFilm } from "../video/lighten.js";
import { MOST_SECONDS } from "../video/film-file.js";
import { shrinkPhoto } from "./photo.js";
import { holdFile, holdOpen, shareTake, takeFile, noteFilm, noteDone } from "./share-take.js";

const RAW = "raw:"; // on this device, before its key: the file as it was picked, until a light one is made of it
const STANDS = "films"; // on this device: key → [its id on the shelf, type, size], so another room needs no second sending
const NOT = "filmsNot"; // on this device: key → [how light it had to be, why it could not go]: it is not worked at again
const ROAD_MOST = 7_000_000; // where there is no shelf it goes as a song does
const TOO_BIG = "영상이 너무 커서 방에는 못 올라갔어요. 짧게 잘라 넣으면 돼요.";
const REFUSED = new Set(["not_granted", "capability_disabled", "capability_removed", "unsupported_type"]); // the shelf is not for whoever is here

const kept = new WeakMap();
/** What this page knows of its films: urls (key → { url, file? }), doing (key → { what, share }), and who wants to be told. */
function of(app) {
  if (!kept.has(app)) kept.set(app, { urls: new Map(), asked: new Map(), doing: new Map(), jobs: new Map(), sure: new Set(), on: new Set() });
  return kept.get(app);
}
const asFile = (got) => got?.data && new Blob([got.data], { type: got.type });

/** Tells `fn(key)` whenever something changes about a film (it is made light, it goes up, it is there). Returns how to stop. */
export function onFilms(app, fn) {
  of(app).on.add(fn);
  return () => of(app).on.delete(fn);
}
/** What is being done with a film here: { what: "light" | "up" | "stuck", share (0…1), why } or null. */
export const filmDoing = (app, key) => of(app).doing.get(key) || null;
function tell(app, key, doing) {
  const s = of(app);
  if (doing) s.doing.set(key, doing);
  else s.doing.delete(key);
  for (const fn of s.on) fn(key);
}

/** What is said of it, or "". */
export function filmWords(app, key) {
  const d = filmDoing(app, key);
  if (!d) return "";
  if (d.what === "light") return `영상을 가볍게 만드는 중 ${Math.round(d.share * 100)}%`;
  return d.what === "up" ? "영상을 방에 올리는 중" : d.why;
}

// ---- picked ---------------------------------------------------------------------------------------------

const until = (el, event, ms) => new Promise((resolve) => {
  const timer = setTimeout(() => resolve(false), ms);
  el.addEventListener(event, () => { clearTimeout(timer); resolve(true); }, { once: true });
  el.addEventListener("error", () => { clearTimeout(timer); resolve(false); }, { once: true });
});

/**
 * A film as it is seen before it plays: { w, h, seconds, preview: { data, w, h } }; null when this browser cannot show it.
 * The first picture, or a later one where a film begins in the dark.
 */
export async function filmFace(file, { previewChars }) {
  const url = URL.createObjectURL(file);
  const v = document.createElement("video");
  try {
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = url;
    if (!(await until(v, "loadeddata", 9000)) && !v.videoWidth) return null;
    if (!v.videoWidth) return null;
    // (A film a browser wrote itself may not say how long it is until its end was looked for.)
    if (!Number.isFinite(v.duration)) {
      v.currentTime = 1e7;
      await until(v, "seeked", 5000);
    }
    const seconds = Number.isFinite(v.duration) ? v.duration : 0;
    const k = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
    const sheet = document.createElement("canvas");
    sheet.width = Math.max(1, Math.round(v.videoWidth * k));
    sheet.height = Math.max(1, Math.round(v.videoHeight * k));
    const g = sheet.getContext("2d", { willReadFrequently: true });
    for (const at of [0.05, Math.min(1, seconds * 0.15), seconds * 0.35]) {
      v.currentTime = Math.min(at, Math.max(0, seconds - 0.05));
      await until(v, "seeked", 5000);
      g.drawImage(v, 0, 0, sheet.width, sheet.height);
      if (!dark(g, sheet)) break;
    }
    const still = await new Promise((ok) => sheet.toBlob(ok, "image/jpeg", 0.92));
    const preview = still && (await shrinkPhoto(still, previewChars));
    return preview ? { w: v.videoWidth, h: v.videoHeight, seconds, preview } : null;
  } catch {
    return null;
  } finally {
    v.removeAttribute("src");
    v.load();
    URL.revokeObjectURL(url);
  }
}
function dark(g, { width, height }) {
  const px = g.getImageData(0, 0, width, height).data;
  let sum = 0;
  let n = 0;
  for (let i = 0; i < px.length; i += 4 * 97) { sum += px[i] + px[i + 1] + px[i + 2]; n++; }
  return sum / n < 36;
}

export const isFilm = (file) => /^video\//.test(file?.type || "") || /\.(mp4|mov|m4v|webm|3gp)$/i.test(file?.name || "");

/**
 * A picked film: { video (its key), dur (ms), w, h, preview } for the card or the paper it goes on, or { wrong: words to say }.
 * It is on this device from here on; `sendFilm` brings it to the room.
 */
export async function takeFilm(app, file, { previewChars }) {
  const face = await filmFace(file, { previewChars });
  if (!face) return { wrong: "이 영상은 이 기기에서 열 수 없어요" };
  if (face.seconds > MOST_SECONDS + 1) return { wrong: `${Math.round(face.seconds / 60)}분짜리 영상이에요. ${MOST_SECONDS / 60}분까지 넣을 수 있어요.` };
  const key = newBlobId();
  of(app).urls.set(key, { url: URL.createObjectURL(file), file });
  app.blobs.put(RAW + key, file, file.type || "video/mp4");
  const k = Math.min(1, 2048 / Math.max(face.w, face.h));
  return { video: key, dur: Math.max(1, Math.round(face.seconds * 1000)), w: Math.max(1, Math.round(face.w * k)), h: Math.max(1, Math.round(face.h * k)), preview: face.preview };
}

// ---- sent -----------------------------------------------------------------------------------------------

/** Makes sure the room has this film, in the background; what is not done when the app closes goes on the next time. Safe to call often. */
export function sendFilm(app, session, key) {
  if (!key || !session || session.closed || session.transport?.readOnly || app.transport?.readOnly) return;
  const s = of(app);
  const id = session.roomId + " " + key;
  if (s.jobs.has(id) || s.sure.has(id)) return;
  const job = send(app, session, key).then((words) => tell(app, key, words ? { what: "stuck", share: 0, why: words } : null), (err) => {
    console.warn(err);
    tell(app, key, { what: "stuck", share: 0, why: session.transport?.full ? "저장 공간이 꽉 차서 영상이 방에 못 올라갔어요" : "영상이 아직 방에 못 올라갔어요. 다시 해 볼게요." });
  }).finally(() => s.jobs.delete(id));
  s.jobs.set(id, job);
  holdOpen(session, job);
}

async function send(app, session, key) {
  const files = await session.load("files");
  if (!files) return null;
  const sure = () => { of(app).sure.add(session.roomId + " " + key); noteDone(app, session.roomId, key); return null; };
  if (files.namedProgress(key) >= 1) {
    learn(app, files, key);
    return sure();
  }
  const local = app.local?.();
  // A room on this device only: nobody to send it to.
  const alone = !!local && session.transport === local && (app.limited || app.transport !== local);
  const shelf = alone ? null : await session.transport.shelfAnswer;
  const stands = shelf && app.store.get(STANDS, {})[key];
  if (stands) return void name(app, session, key, stands);
  const most = shelf ? shelf.most : ROAD_MOST;
  const [asked, why] = app.store.get(NOT, {})[key] || [];
  if (why && most <= asked) return why;
  const not = (words, at = most) => {
    noteDone(app, session.roomId, key);
    app.store.set(NOT, { ...app.store.get(NOT, {}), [key]: [at, words] });
    return words;
  };
  if (!alone) noteFilm(app, session.roomId, key);
  const got = await light(app, key, most);
  if (!got) return sure(); // not on this device: another one has it
  if (got.wrong) return not(got.wrong === "too long" ? TOO_BIG : "이 기기에서는 이 영상을 줄일 수 없어서 방에는 못 올라갔어요");
  if (alone) return null;
  tell(app, key, { what: "up", share: 0 });
  const id = shelf && (await shelf.put(got).catch((err) => { if (REFUSED.has(err?.code)) return null; throw err; }));
  if (!id) {
    const small = got.size <= ROAD_MOST ? got : await light(app, key, ROAD_MOST);
    if (!small || small.wrong) return not(TOO_BIG, ROAD_MOST);
    holdFile(key, { data: toBase64(new Uint8Array(await small.arrayBuffer())), type: small.type });
    noteDone(app, session.roomId, key);
    return void shareTake(app, session, key); // (it keeps its own notes)
  }
  const place = [id, got.type, got.size];
  app.store.set(STANDS, { ...app.store.get(STANDS, {}), [key]: place });
  name(app, session, key, place);
}

/** Films of one room put into another too (its cards sent there): by where they stand, else from this device. */
export async function carryFilms(app, from, to, keys) {
  const files = await from.load("files").catch(() => null);
  for (const key of keys.filter(Boolean)) {
    learn(app, files, key);
    sendFilm(app, to, key);
  }
}

/** Its name goes into the room, with where it stands. */
function name(app, session, key, [shelf, type, size]) {
  if (session.closed) return; // (the note stays: the next time)
  session.commit("files", [putOp(session.clock, { name: key, type, size, by: session.memberId || "", shelf })]);
  noteDone(app, session.roomId, key);
}

/** The film as it travels: the light one made of it, kept here in place of the one picked. { wrong } or null when it is not here. */
async function light(app, key, most) {
  const s = of(app);
  const made = asFile(await app.blobs.get(key).catch(() => null));
  if (made && made.size <= most) return made;
  const raw = s.urls.get(key)?.file || asFile(await app.blobs.get(RAW + key).catch(() => null)) || made;
  if (!raw) return null;
  tell(app, key, { what: "light", share: 0 });
  const got = await lightFilm(raw, { most, onProgress: (share) => tell(app, key, { what: "light", share }) });
  // Where this browser cannot write it again, it goes as it is when it is light enough.
  const blob = got.blob || (got.wrong === "not read" && raw.size <= most && /^video\/(mp4|webm)$/.test(raw.type) ? raw : null);
  if (!blob) return got;
  await app.blobs.put(key, blob, blob.type);
  if (await app.blobs.lasting?.()) app.blobs.delete(RAW + key);
  return blob;
}

// ---- seen -----------------------------------------------------------------------------------------------

/** Where a film plays from: what this page or this device has, the room's shelf, else all of it brought here. Null: not in the room yet. */
export function filmUrl(app, session, key) {
  const s = of(app);
  const have = s.urls.get(key);
  if (have) return Promise.resolve(have.url);
  if (!s.asked.has(key)) s.asked.set(key, find(app, session, key).finally(() => s.asked.delete(key)));
  return s.asked.get(key);
}

async function find(app, session, key) {
  const keep = (file) => {
    const url = URL.createObjectURL(file);
    of(app).urls.set(key, { url, file });
    return url;
  };
  for (const id of [key, RAW + key]) {
    const here = asFile(await app.blobs.get(id).catch(() => null));
    if (here) return keep(here);
  }
  const files = await session.load("files");
  const shelf = files?.puts.get(key)?.shelf;
  if (shelf) return (session.transport.shelfUrl ? session.transport : app.transport)?.shelfUrl?.(shelf) ?? null;
  const got = await takeFile(app, files, key);
  return got && /^video\//.test(got.type) ? keep(new Blob([got.bytes], { type: got.type })) : null;
}

/** The film as a file, to be kept on the phone. Null when it is not here yet. */
export async function filmBlob(app, session, key) {
  const url = await filmUrl(app, session, key);
  return url ? of(app).urls.get(key)?.file || (await (await fetch(url)).blob()) : null;
}

/** Where a film of this room stands on the shelf is known to this device from now on: put into another room it needs no sending. */
function learn(app, files, key) {
  const put = files?.puts.get(key);
  if (put?.shelf && !app.store.get(STANDS, {})[key]) app.store.set(STANDS, { ...app.store.get(STANDS, {}), [key]: [put.shelf, put.type, put.size] });
}
