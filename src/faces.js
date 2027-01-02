// The faces home shows (core/face.js): a person's photo is kept once on this device, however many rooms they are in.

import { faceKey, validFace } from "./core/face.js";
import { roomPhotos } from "./houses.js";

const KEY = "faces";

/** { short name: picture }, as ui/face.js wants them for home's rooms. */
export function facesOf(store) {
  const all = store.get(KEY, {});
  return all && typeof all === "object" && !Array.isArray(all) ? all : {};
}

/**
 * who: [{ n: name, c: colour, h: own colour, img: photo or null }], as a room's entry on this device keeps it: the photo by
 * its short name (f), the photo itself put away once. Photos no room shows any more go; where there is no space left
 * they are left out, and names stand in their place.
 */
export function withFaces(store, who) {
  const all = facesOf(store);
  let fresh = false;
  const out = who.map(({ img, ...p }) => {
    if (!img || !validFace(img)) return p;
    const f = faceKey(img);
    if (!all[f]) {
      all[f] = img;
      fresh = true;
    }
    return { ...p, f };
  });
  if (fresh) {
    const used = new Set([...store.get("rooms", []).flatMap((r) => (Array.isArray(r?.who) ? r.who : []).map((p) => p?.f)), ...out.map((p) => p.f)]);
    for (const f of Object.keys(all)) if (!used.has(f)) delete all[f];
    store.trySet(KEY, all);
  }
  return out;
}

/** Pictures from my rooms to choose my face from: those hidden in words, and those on whiteboards (`picture(room)`: a room's kept picture, ui/preview-pic.js). Newest first, each once. */
export function photosToWear(store, picture) {
  const boards = store.get("rooms", []).filter((r) => r?.kind === "creative-board").sort((a, b) => (b.at || 0) - (a.at || 0));
  return [...new Set([...roomPhotos(store).map((p) => p.thumb), ...boards.flatMap((r) => picture(store, r.id)?.photos || [])].filter(Boolean))];
}
