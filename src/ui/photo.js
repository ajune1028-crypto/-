// Photos made small enough to travel inside one op: a text room's hidden photo, a whiteboard's
// photo card. The longest side steps down and the JPEG quality with it until it fits.

import { MAX_ATT_CHARS } from "../core/crdt.js";

/** { data: "data:image/jpeg;base64,…", w, h } at most maxChars long (trying the longest sides first), or null when it cannot be read. */
export async function shrinkPhoto(file, maxChars = MAX_ATT_CHARS, sides = [720, 560, 440, 340, 260]) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    for (const side of sides) {
      const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * k));
      const h = Math.max(1, Math.round(img.naturalHeight * k));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      canvas.getContext("2d").drawImage(img, 0, 0, w, h);
      for (const q of [0.72, 0.6, 0.48]) {
        const data = canvas.toDataURL("image/jpeg", q);
        if (data.length <= maxChars) return { data, w, h };
      }
    }
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * A small picture of a photo hidden in words (data: URL), for 햇살's 사진: its long side `side` px, as
 * JPEG; null when it cannot be read.
 */
export async function thumbOf(data, side = 160) {
  try {
    const img = new Image();
    img.src = data;
    await img.decode();
    const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k));
    const h = Math.max(1, Math.round(img.naturalHeight * k));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d").drawImage(img, 0, 0, w, h);
    const small = canvas.toDataURL("image/jpeg", 0.78);
    return small.length < data.length ? small : data;
  } catch {
    return null;
  }
}
