// Home's pictures of what is drawn in a room (the owner, 27 November: "미리보기 홈화면 ui에서 선이 이상하게
// 끈겨보인다던가, 어디는 약간 업데이트가 안돼었다던가, 직관적이게"). The line drawing kept with the room
// (core/preview.js, a few points a line) looked broken and kept what was rubbed out; these are painted
// with the room's own brushes (rubbing out, 불투명, 채우기, the layers as they show, the paper), so home
// shows what the room shows, and a flipbook's frames play in turn. They stay on this device only (not
// in the room list, not on my other devices), each small, the newest rooms' kept within a budget so the
// store never fills up for them.

import { paintLayers, fixedInk } from "./ink.js";
import { inkBox, boxMap, filmPlan, nearBoard, NEAR_GRID } from "../core/preview.js";
import { BOARD_INK_UNIT } from "../core/ink.js";
import { WHOLE } from "../core/hold.js";
import { PAPERS, inkDocOf } from "../core/draw.js";
import { frameDocOf } from "../core/anim.js";

const W = 480; // one picture, 5 : 3 like home's 100 × 60 map (sharp on a page as wide as a phone's half)
const H = 288;
const FILM_W = 240; // one frame of a flipbook's
const FILM_H = 144;
// A board's photo, its longer side in px: sharp on a card where there are a few, smaller where there are many.
const photoSide = (many) => (many <= 2 ? 360 : many <= 5 ? 220 : 130);
const MAX_PHOTOS = 12;
const MAX_CHARS = 90000; // one picture, at most (a smaller film is made when it is larger)
const BUDGET = 900000; // all of them together
const MAX_KEPT = 30;
const INDEX = "pv-index";
const NEAR_RULE = 2; // how core/preview.js nearBoard chooses (a new rule looks at the kept pictures again)
const keyOf = (roomId) => "pv:" + roomId;

function canvasOf(w, hgt) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = hgt;
  return c;
}

// WebP where the browser writes it (a fraction of a PNG), else PNG.
function encode(canvas) {
  let url = "";
  try {
    url = canvas.toDataURL("image/webp", 0.86);
  } catch {
    url = "";
  }
  return url.startsWith("data:image/webp") ? url : canvas.toDataURL("image/png");
}

/** From page units to a picture w px wide, as boxMap placed the drawing in the 100 × 60 map. */
const placing = (m, w, unit = 1) => {
  const k = w / 100;
  const s = (m.scale * k) / unit;
  return [s, 0, 0, s, (m.ox - m.x0 * m.scale) * k, (m.oy - m.y0 * m.scale) * k];
};

/** Where in its picture (100 × 60) what is drawn lies, for a page of any shape to be filled with it (core/page-fit.js). */
const inkIn = (box, m) => [m.ox, m.oy, m.ox + (box[2] - box[0]) * m.scale, m.oy + (box[3] - box[1]) * m.scale].map((v) => Math.round(v * 10) / 10);

/**
 * One drawing (its layers, bottom first: { strokes, visible, opacity, mode, clip }) as home's picture,
 * on its paper (null: see-through). Null when nothing is drawn.
 */
export function drawingPicture(layers, paper) {
  const box = inkBox(layers.filter((l) => l.visible !== false).map((l) => l.strokes));
  const m = boxMap(box);
  if (!m) return null;
  const c = canvasOf(W, H);
  const g = c.getContext("2d");
  if (!g) return null;
  if (paper) {
    g.fillStyle = paper;
    g.fillRect(0, 0, W, H);
  }
  paintLayers(g, layers, W, H, placing(m, W), fixedInk);
  return { img: encode(c), n: 1, box: inkIn(box, m), ...(paper ? { paper } : {}) };
}

/** What is drawn on a paper (wide × high rem), where it is drawn: the paper seen small. */
export function pagePicture(strokes, wide, high, px = 176) {
  const c = canvasOf(px, Math.round((px * high) / wide));
  const g = c.getContext("2d");
  if (!g) return null;
  const k = px / (wide * 100); // (a stroke's units: 100 to a rem)
  paintLayers(g, [{ strokes }], c.width, c.height, [k, 0, 0, k, 0, 0], fixedInk);
  return encode(c);
}

const cuts = new Map(); // what was cut out lately
/**
 * A drawing cut out round its lines, a little larger than it is: { img, w, h } (px as shown `wide` px wide; never higher than
 * it is wide by half). rim: with the white edge scissors leave.
 */
export function cutInk(strokes, { wide = 208, rim = false } = {}) {
  const box = strokes?.length ? inkBox([strokes]) : null;
  if (!box) return null;
  const last = strokes[strokes.length - 1];
  const key = [strokes.length, wide, rim, last.pts.length, ...last.pts.slice(-3), ...strokes[0].pts.slice(0, 3), ...box].join();
  const had = cuts.get(key);
  if (had) return had;
  const edge = rim ? 9 : 5;
  const k = Math.min((wide - 2 * edge) / Math.max(1, box[2] - box[0]), (wide * 1.5 - 2 * edge) / Math.max(1, box[3] - box[1]), 1);
  const w = wide;
  const high = Math.round((box[3] - box[1]) * k + 2 * edge);
  const c = canvasOf(w, high);
  const g = c.getContext("2d");
  if (!g) return null;
  const left = (w - (box[2] - box[0]) * k) / 2;
  paintLayers(g, [{ strokes }], w, high, [k, 0, 0, k, left - box[0] * k, edge - box[1] * k], fixedInk);
  let out = c;
  if (rim) {
    // Its own shape in white, moved round it, and it on top.
    const white = canvasOf(w, high);
    const e = white.getContext("2d");
    e.drawImage(c, 0, 0);
    e.globalCompositeOperation = "source-in";
    e.fillStyle = "#fff";
    e.fillRect(0, 0, w, high);
    out = canvasOf(w, high);
    const o = out.getContext("2d");
    for (let i = 0; i < 16; i++) o.drawImage(white, Math.cos((i * Math.PI) / 8) * 6, Math.sin((i * Math.PI) / 8) * 6);
    o.drawImage(c, 0, 0);
  }
  const made = { img: encode(out), w, h: high };
  cuts.set(key, made);
  if (cuts.size > 80) cuts.delete(cuts.keys().next().value);
  return made;
}

/** A few strokes on their own (a drawing taken along), as large as they fit a card's page. */
export function cutPicture(strokes) {
  return strokes?.length ? drawingPicture([{ strokes }], null) : null;
}

/**
 * A flipbook as home's moving picture: its frames (as many as fit, spread from the first to the last)
 * side by side, which home shows one after another. layersOf(id): a frame's layers (the background
 * under it). Null when nothing is drawn.
 */
export function filmPicture(frames, fps, layersOf, paper) {
  const own = (id) => (layersOf(id).at(-1)?.strokes.length || 0) > 0;
  const drawn = frames.some((f) => own(f.id)) ? own : null; // (else what lies under them all, if anything)
  for (const most of [12, 6, 3, 1]) {
    const plan = filmPlan(frames, fps, most, drawn);
    if (!plan) return null;
    const each = plan.ids.map((id) => layersOf(id));
    const box = inkBox(each.flatMap((layers) => layers.filter((l) => l.visible !== false).map((l) => l.strokes)));
    const m = boxMap(box);
    if (!m) return null;
    const n = each.length;
    const c = canvasOf(FILM_W * n, FILM_H);
    const g = c.getContext("2d");
    if (!g) return null;
    each.forEach((layers, i) => {
      const one = canvasOf(FILM_W, FILM_H);
      const og = one.getContext("2d");
      if (!og) return;
      if (paper) {
        og.fillStyle = paper;
        og.fillRect(0, 0, FILM_W, FILM_H);
      }
      paintLayers(og, layers, FILM_W, FILM_H, placing(m, FILM_W), fixedInk);
      g.drawImage(one, i * FILM_W, 0);
    });
    const img = encode(c);
    if (img.length <= MAX_CHARS || most === 1) return { img, n, ms: plan.ms, box: inkIn(box, m), ...(paper ? { paper } : {}) };
  }
  return null;
}

/**
 * 그림 방 and 애니메이션 방 as home's picture, out of an open room: its layers on its paper; its frames over the background, to play in turn.
 * undefined: not read yet; null: nothing drawn.
 */
export function roomPicture(session, kind) {
  const paperOf = (key) => (PAPERS.find(([k]) => k === key) || PAPERS[0])[1] || null;
  const lines = (doc) => session.doc(doc).strokes();
  if (kind === "creative-draw") {
    if (!session.isLoaded("draw")) return undefined;
    const doc = session.doc("draw");
    const layers = doc.layers();
    if (layers.some((l) => !session.isLoaded(inkDocOf(l.id)))) return undefined;
    return drawingPicture(layers.map((l) => ({ ...l, strokes: lines(inkDocOf(l.id)) })), paperOf(doc.paper()));
  }
  if (!session.isLoaded("anim")) return undefined;
  const anim = session.doc("anim");
  const frames = anim.frames();
  if ([frameDocOf("bg"), ...frames.map((f) => frameDocOf(f.id))].some((d) => !session.isLoaded(d))) return undefined;
  const bg = lines(frameDocOf("bg"));
  const { fps, paper } = anim.settings();
  return filmPicture(frames, fps, (id) => [{ strokes: bg }, { strokes: lines(frameDocOf(id)) }], paperOf(paper));
}

/**
 * What is drawn on a whiteboard, as the picture under home's map of its cards (`map` from
 * boardPreview: [x0, y0, scale, ox, oy], board px into the map). Painted as drawn, black as black;
 * home turns it for 어둡게 as the board turns its ink. `near`: where a small page looks at it.
 */
export function boardInkPicture(strokes, map, preview) {
  if (!strokes?.length || !map) return null;
  const [x0, y0, scale, ox, oy] = map;
  const c = canvasOf(W, H);
  const g = c.getContext("2d");
  if (!g) return null;
  paintLayers(g, [{ strokes }], W, H, placing({ x0: x0 * BOARD_INK_UNIT, y0: y0 * BOARD_INK_UNIT, scale: scale / BOARD_INK_UNIT, ox, oy }, W), fixedInk);
  return { img: encode(c), n: 1, ink: true, near: nearBoard(preview, inkFields(c)), nv: NEAR_RULE };
}

/** How much is drawn in each field of NEAR_GRID over a board's picture (0…1), row by row; null where it cannot be read. */
function inkFields(picture) {
  const [cols, rows] = NEAR_GRID;
  const g = canvasOf(cols, rows).getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  g.imageSmoothingQuality = "high";
  g.drawImage(picture, 0, 0, cols, rows);
  const px = g.getImageData(0, 0, cols, rows).data;
  // (A thin line covers little of its field; what counts is that something is drawn there.)
  return Array.from({ length: cols * rows }, (_, i) => Math.min(1, (px[i * 4 + 3] / 255) * 2.5));
}

/** Where a small page looks at this board: kept with its picture. Pictures kept before that was known, or by an older rule, are looked at once. */
export async function findNear(store, roomId, preview) {
  const pic = pictureOf(store, roomId);
  if (!pic?.ink || !pic.img || (pic.near && pic.nv === NEAR_RULE) || preview?.t !== "board" || !preview.map) return false;
  const im = new Image();
  im.src = pic.img;
  try {
    await im.decode();
  } catch {
    return false;
  }
  const near = nearBoard(preview, inkFields(im));
  const now = store.get(keyOf(roomId), null);
  if (now?.img !== pic.img) return false;
  const next = { ...now, near, nv: NEAR_RULE };
  return store.trySet ? store.trySet(keyOf(roomId), next) : (store.set(keyOf(roomId), next), true);
}

/** A board's photos small, from the pictures standing on it, [picture, the part of it that is seen (core/hold.js)] (null where one has not come yet: home draws a plain card). */
export function smallPhotos(imgs) {
  return imgs.slice(0, MAX_PHOTOS).map(([img, cut]) => smallPart(img, cut, photoSide(imgs.length))?.img || null);
}
/** The part of a picture that is seen, at most `side` px long: { img, w, h }, or null. */
export function smallPart(img, cut, side) {
  if (!img?.complete || !img.naturalWidth) return null;
  const [l, t, r, b] = (cut || WHOLE).map((v, i) => (v / 1000) * (i % 2 ? img.naturalHeight : img.naturalWidth));
  const k = Math.min(1, side / Math.max(r - l, b - t));
  const c = canvasOf(Math.max(1, Math.round((r - l) * k)), Math.max(1, Math.round((b - t) * k)));
  const g = c.getContext("2d");
  if (!g) return null;
  g.imageSmoothingQuality = "high";
  g.drawImage(img, l, t, r - l, b - t, 0, 0, c.width, c.height);
  return { img: encode(c), w: c.width, h: c.height };
}

/** Where the board's drawing lies, in board px ([x0, y0, x1, y1]), or null. */
export function boardInkBox(strokes) {
  const box = inkBox([strokes]);
  return box ? box.map((v) => v / BOARD_INK_UNIT) : null;
}

/** Keeps a room's picture (null takes it away), within the budget: the oldest rooms' go first. */
export function keepPicture(store, roomId, pic) {
  const index = (store.get(INDEX, []) || []).filter((e) => e && e.id !== roomId);
  const size = (pic?.img?.length || 0) + (pic?.photos || []).reduce((n, p) => n + (p?.length || 0), 0);
  if (!pic || typeof pic.img !== "string" || !size || size > MAX_CHARS * 1.5) {
    store.remove?.(keyOf(roomId));
    store.set(INDEX, index);
    return false;
  }
  const entry = { id: roomId, size, at: Date.now() };
  index.push(entry);
  index.sort((a, b) => b.at - a.at);
  let total = 0;
  const kept = [];
  for (const e of index) {
    if (kept.length < MAX_KEPT && total + e.size <= BUDGET) {
      kept.push(e);
      total += e.size;
    } else store.remove?.(keyOf(e.id));
  }
  const fits = kept.includes(entry) && (store.trySet ? store.trySet(keyOf(roomId), { ...pic, at: entry.at }) : (store.set(keyOf(roomId), { ...pic, at: entry.at }), true));
  store.set(INDEX, fits ? kept : kept.filter((e) => e !== entry));
  return fits;
}

/** The photo hung on a room's door on home (ui/room-dress.js), on this device: { img, from: the room's photo it is, or null }; null takes it away. */
export function hangDoor(store, roomId, door) {
  const key = "door:" + roomId;
  if (!door) {
    store.remove?.(key);
    return true;
  }
  return store.trySet ? store.trySet(key, door) : (store.set(key, door), true);
}
export function doorOf(store, roomId) {
  const d = store.get("door:" + roomId, null);
  return d && typeof d.img === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(d.img) ? d : null;
}

/** A room's kept picture, or null. */
export function pictureOf(store, roomId) {
  const p = store.get(keyOf(roomId), null);
  const isPicture = (v) => typeof v === "string" && v.startsWith("data:image/");
  if (!p || !Number.isInteger(p.n) || p.n < 1 || p.n > 12) return null;
  const photos = Array.isArray(p.photos) ? p.photos.map((v) => (isPicture(v) ? v : null)) : null;
  // (A board may keep its photos alone, with nothing drawn on it.)
  const box = Array.isArray(p.box) && p.box.length === 4 && p.box.every(Number.isFinite) ? p.box : null;
  const paper = typeof p.paper === "string" && /^#[0-9a-f]{3,8}$/i.test(p.paper) ? p.paper : null;
  const near = Array.isArray(p.near) && p.near.length === 3 && p.near.every(Number.isFinite) && p.near[2] > 0 ? p.near : null;
  return isPicture(p.img) || (p.ink && photos?.some(Boolean)) ? { ...p, photos, box, paper, near } : null;
}
