// Photos: the small picture that travels inside one op (a text room's hidden photo, a whiteboard
// card's preview, a room's background) and, for a whiteboard card, the full picture that goes to the
// room's files. A picture with see-through parts stays see-through all the way (the owner, 5 December:
// "뒤에가 투명색이면 그대로 그 투명색"): WebP or PNG, never JPEG, which paints the clear parts black.

import { MAX_ATT_CHARS } from "../core/crdt.js";

/** The longest side of a full picture in the room's files. */
export const FULL_SIDE = 2048;
/** The most a full picture may weigh, in base64 letters (about 1.8 MB): a bigger one is drawn smaller. */
export const FULL_CHARS = 2400000;
const SMALL_SIDES = [720, 560, 440, 340, 260];

/** Runs `use(img)` on the picture in a file (or at a data url), the file's link let go afterwards; null when it cannot be read. */
async function withImage(file, use) {
  const url = typeof file === "string" ? file : URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    return await use(img);
  } catch {
    return null;
  } finally {
    if (url !== file) URL.revokeObjectURL(url);
  }
}

/** The picture drawn with its longest side at most `side` px (never larger than it is), smoothly. */
function drawn(img, side) {
  const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * k));
  const h = Math.max(1, Math.round(img.naturalHeight * k));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  // A big step down drawn plainly shimmers and loses detail: the browser's best smoothing.
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.drawImage(img, 0, 0, w, h);
  return { canvas, w, h };
}

/**
 * Whether a picture has see-through parts. Looked at on a small copy (quick); a clear edge or a few
 * clear pixels still show there as less than solid.
 */
function seeThrough(img, type) {
  if (type === "image/jpeg") return false;
  const { canvas, w, h } = drawn(img, 256);
  try {
    const px = canvas.getContext("2d").getImageData(0, 0, w, h).data;
    for (let i = 3; i < px.length; i += 4) if (px[i] < 250) return true;
  } catch {
    return type === "image/png" || type === "image/webp" || type === "image/gif";
  }
  return false;
}

/** The small picture: the longest sides first, then smaller, until it fits; { data, w, h, alpha } or null. */
function smallOf(img, maxChars, sides, alpha) {
  let webp = true; // a browser that cannot write WebP gives PNG for it: then PNG straight away
  for (const side of sides) {
    const { canvas, w, h } = drawn(img, side);
    const tries = alpha ? [["image/webp", 0.86], ["image/webp", 0.7], ["image/png"]] : [["image/jpeg", 0.72], ["image/jpeg", 0.6], ["image/jpeg", 0.48]];
    for (const [type, q] of tries) {
      if (type === "image/webp" && !webp) continue;
      const data = canvas.toDataURL(type, q);
      if (type === "image/webp" && !data.startsWith("data:image/webp")) webp = false;
      if (data.length <= maxChars && /^data:image\/(jpeg|png|webp);base64,/.test(data)) return { data, w, h, alpha };
    }
  }
  return null;
}

/**
 * A photo made small enough to travel inside one op: { data: "data:image/…;base64,…", w, h, alpha },
 * at most `maxChars` long, or null when it cannot be read. See-through pictures stay see-through.
 */
export async function shrinkPhoto(file, maxChars = MAX_ATT_CHARS, sides = SMALL_SIDES) {
  return withImage(file, (img) => smallOf(img, maxChars, sides, seeThrough(img, file.type)));
}

/** A photo to be cut (ui/face-editor.js), on a canvas at most `side` px long, whatever it came as: a file, or a picture's data url. Null when it cannot be read. */
export const photoCanvas = (source, side = 1280) => withImage(source, (img) => drawn(img, side).canvas);

const blobOf = (canvas, type, q) => new Promise((resolve) => canvas.toBlob(resolve, type, q));

/**
 * A photo put on a whiteboard: { full, preview, alpha }. `full` is the picture for the room's files
 * ({ bytes, type, w, h }: its longest side at most 2048 px; PNG when it has see-through parts, else
 * JPEG 0.92; drawn smaller when it would not fit), null if even the smallest would not. `preview` is the
 * small picture for the card (at most `previewChars`). The picture is drawn once more on the way, so
 * what the camera hid in the file (where it was taken) does not go with it. Null when it cannot be read.
 */
export async function photoFile(file, { previewChars, fullChars = FULL_CHARS } = {}) {
  return withImage(file, async (img) => {
    const alpha = seeThrough(img, file.type);
    const preview = smallOf(img, previewChars, SMALL_SIDES, alpha);
    if (!preview) return null;
    let full = null;
    for (const side of [FULL_SIDE, 1600, 1280, 1024, 800]) {
      const { canvas, w, h } = drawn(img, side);
      for (const [type, q] of alpha ? [["image/png"]] : [["image/jpeg", 0.92], ["image/jpeg", 0.85]]) {
        const blob = await blobOf(canvas, type, q);
        if (blob && blob.size > 0 && Math.ceil(blob.size / 3) * 4 <= fullChars) {
          full = { bytes: new Uint8Array(await blob.arrayBuffer()), type: blob.type || type, w, h };
          break;
        }
      }
      if (full) break;
    }
    return { full, preview, alpha };
  });
}

/**
 * The photo out of focus, for behind a see-through board: drawn very small and up again in steps, so it is soft
 * once and for all and nothing has to blur it while the board moves. A small picture file, or null.
 */
export function softPhoto(file) {
  return withImage(file, async (img) => {
    let from = drawn(img, 40).canvas;
    for (const side of [120, 480]) {
      const k = side / Math.max(from.width, from.height);
      const to = document.createElement("canvas");
      to.width = Math.max(1, Math.round(from.width * k));
      to.height = Math.max(1, Math.round(from.height * k));
      const g = to.getContext("2d");
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = "high";
      g.drawImage(from, 0, 0, to.width, to.height);
      from = to;
    }
    return new Promise((done) => from.toBlob(done, "image/webp", 0.8));
  });
}

/**
 * A small picture of a photo hidden in words (data: URL), for 햇살's 사진: its long side `side` px; a
 * see-through one stays see-through. Null when it cannot be read.
 */
export async function thumbOf(data, side = 160) {
  try {
    const img = new Image();
    img.src = data;
    await img.decode();
    const { canvas } = drawn(img, side);
    const clear = /^data:image\/(png|webp)/.test(data);
    let small = canvas.toDataURL(clear ? "image/webp" : "image/jpeg", clear ? 0.8 : 0.78);
    if (clear && !small.startsWith("data:image/webp")) small = canvas.toDataURL("image/png");
    return small.length < data.length ? small : data;
  } catch {
    return null;
  }
}

/** A picture (a data: URL) no larger than `side` px, for a room's door on home; null when it cannot be read. */
export const DOOR_SIDE = 520;
export const pictureTo = (data, side) => thumbOf(data, side);

/** The type a picture's data: URL is in ("image/png"…), or null. */
export function typeOfData(data) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,/.exec(String(data || ""));
  return m ? m[1] : null;
}
