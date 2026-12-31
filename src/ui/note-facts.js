// What 비서's list says of a note: its first words, how many papers, the picture of what is on them.

import { firstPaper } from "./mini-paper.js";
import { firstWords } from "../core/pages.js";
import { cutInk } from "./preview-pic.js";
import { thumbOf } from "./photo.js";

// Small pictures of the photos on papers, for the list: each made once.
const thumbs = new Map(); // photo id → its small picture, or null while it is made
/** The first photo lying on a note's first papers, small, or undefined when there is none. made(): called once it is ready. */
function firstPhoto(session, book, pics, made) {
  for (const key of book.keys().slice(0, 6)) {
    const pic = session.isLoaded("k:" + key) && session.doc("k:" + key).pics()[0];
    if (!pic) continue;
    const small = thumbs.get(pic.id);
    if (small) {
      const at = key === book.keys()[0] ? pics?.(key)?.onPaper(pic) : null;
      return { img: small, w: pic.w, h: pic.h, ...(at ? { at } : {}) };
    }
    if (!thumbs.has(pic.id)) {
      thumbs.set(pic.id, null);
      thumbOf(pic.src, 120).then((img) => { if (img) thumbs.set(pic.id, img), made?.(); });
    }
    return undefined;
  }
  return null;
}

/** What the list says of a note: its first words, how many papers. */
export function noteFacts(session, book, pics = null, made = null) {
  const texts = book.keys().filter((k) => session.isLoaded("s:" + k)).map((k) => session.sheet(k).text());
  const name = String(session.room.meta("name") || "").trim();
  const first = book.keys()[0];
  const strokes = first && session.isLoaded("k:" + first) ? session.doc("k:" + first).strokes() : [];
  const photo = firstPhoto(session, book, pics, made);
  return { ...(photo === undefined ? {} : { photo }), title: name || firstWords(texts) || (photo !== null ? "사진" : ""), named: !!name, words: texts.join("\n").replace(/\n{2,}/g, "\n").trim().slice(0, 240), pages: book.keys().length, pic: cutInk(strokes), ...firstPaper(book.paper(), texts[0], strokes) };
}
