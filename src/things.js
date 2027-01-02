// Everything 비서 keeps, as one list: my notes, my recordings, and what I gave it out of the rooms (src/notes.js,
// src/reference.js, src/clipboard.js), the newest first. Each says the four things worth knowing (the owner, 26 December:
// "최소한 단위로 최대를 만드는 느낌으로"): its name, what is in it, when, and which house it is in - by its id, as a room's.
//
//   { id, kind, name, at, from, note | sound | item }
//   kind: "note", "sound", "photo", "ink", "words", "cards", "clips", "room"

import { notes, quickNotes } from "./notes.js";
import { refSounds } from "./reference.js";
import { basketItems } from "./clipboard.js";
import { housesOf } from "./houses.js";
import { findMatch } from "./core/search.js";
import { firstWords } from "./core/pages.js";

const KINDS = { text: "words", ink: "ink", photo: "photo", "board-items": "cards", "song-clip": "clips", "song-clips": "clips", room: "room" };

/** What a copied thing is called: its own first words or name, else where it came from. */
function nameOfItem(item, from) {
  const said = item.kind === "text" ? firstWords([item.text]) : item.kind === "song-clip" ? item.source?.name
    : item.kind === "board-items" ? firstWords((item.items || []).filter((i) => i.kind === "note").map((i) => i.data?.text || "")) : item.name;
  return String(said || from?.name || "").slice(0, 60);
}

/** Everything, the newest first. */
export function things(store) {
  const quick = new Map(quickNotes(store, (id) => housesOf(store, id).length > 0).map((n, i) => [n.id, i]));
  const out = [
    ...notes(store).map((n) => ({ id: n.id, kind: "note", name: n.title || "", at: n.at, from: null, note: n, tone: quick.has(n.id) ? quick.get(n.id) : null })),
    ...refSounds(store).map((s) => ({ id: s.id, kind: "sound", name: s.name, at: s.at || 0, from: s.from || null, sound: s })),
    // (A sound copied out of a room is a recording too; the same one is not shown twice.)
    ...basketItems(store).filter((e) => KINDS[e.item.kind]).map((e) => ({ id: e.id, kind: KINDS[e.item.kind], name: nameOfItem(e.item, e.from), at: e.at, from: e.from, item: e.item })),
  ];
  return out.sort((a, b) => b.at - a.at);
}

export const thingOf = (store, id) => things(store).find((t) => t.id === id) || null;

/** What is in a house besides its rooms, as it stands in the house. */
export function thingsIn(store, house) {
  const mine = new Set(house.rooms || []);
  return things(store).filter((t) => mine.has(t.id));
}

/** How many of the ids a house holds are there (a thing thrown away leaves its place empty). */
export function holdsOf(store, house) {
  const known = new Set([...store.get("rooms", []).map((r) => r.id), ...things(store).map((t) => t.id)]);
  return (house.rooms || []).filter((id) => known.has(id)).length;
}

/** All the words a thing can be found by. */
const wordsOf = (t, store) => [t.name, t.note?.words, t.item?.text, (t.item?.items || []).map((i) => i.data?.text || "").join(" "), t.from?.name, housesOf(store, t.id).map((h) => h.name).join(" ")].filter(Boolean).join(" ");
const SAID = { note: "노트", sound: "녹음 노래", photo: "사진", ink: "그림", words: "글", cards: "화이트보드 카드", clips: "녹음 노래", room: "방" };

/** The things a query finds: by their words, by what they are ("녹음", "사진"), by their house or the room they came from. */
export function findThings(store, query) {
  const q = String(query || "").trim();
  if (!q) return things(store);
  return things(store).filter((t) => findMatch(wordsOf(t, store), q) || findMatch(SAID[t.kind], q));
}
