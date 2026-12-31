// 내 노트: my own papers (the owner, 10 and 26 December: "비서는 우리가 메인이 2인이서 하는 건데 개인 노트를 만들고… 거기서 또
// 작업하고 이어지는 느낌", "빠른 노트… 저장을 안 누르고 나가 버려도 자동으로 저장", "비서를 무슨 개인 노트식으로").
//
// A note is a room only I have (ui/note-room.js): everything a writing room can do a note can, a note goes into a room and
// a room's things into a note as from room to room, and it opens on any of my devices. Here is the list of them: what each
// is called, its first words, when it was last written in, and the key only my devices have (sync/near.js seals it).

import { newRoomId, newMemberId } from "./core/room.js";

const NOTES = "notes";
/** How many written straight from home stand out in 비서 ("홈 화면에서 쓴 거 3개"). */
export const QUICK_MOST = 3;

const text = (v, max) => String(v ?? "").slice(0, max);

/** My notes, the last written in first. */
export function notes(store) {
  const list = store.get(NOTES, []);
  return (Array.isArray(list) ? list : []).filter((n) => n && typeof n.id === "string").sort((a, b) => b.at - a.at);
}

export const noteEntry = (store, id) => notes(store).find((n) => n.id === id) || null;

/** A new note (I am the same person in all of mine), not on the list yet: it goes there with its first letter (keepNote), so an empty one leaves nothing behind. */
export function draftNote(store, { quick = false } = {}, now = Date.now()) {
  const raw = globalThis.crypto.getRandomValues(new Uint8Array(32));
  let key = "";
  for (const b of raw) key += String.fromCharCode(b);
  return { id: newRoomId(), me: notes(store)[0]?.me || newMemberId(), made: now, at: now, quick, key: btoa(key) };
}

/** A note on the list as it is now. `fields`: title, words, pages, ink, name, at… */
export function keepNote(store, entry, fields = {}) {
  const list = notes(store);
  const was = list.find((n) => n.id === entry.id) || entry;
  const next = { ...was, ...fields };
  if (fields.title !== undefined) next.title = text(fields.title, 60);
  if (fields.words !== undefined) next.words = text(fields.words, 240);
  // (The picture of what is drawn on its first paper is small; one that is not is left out rather than fill the device.)
  if (typeof next.ink === "string" && next.ink.length > 40000) next.ink = null;
  if (next.pic?.img?.length > 40000) next.pic = null;
  store.set(NOTES, [next, ...list.filter((n) => n.id !== entry.id)]);
  return next;
}

/** Off the list; what was there comes back (for 되돌리기). Its papers stay where they are kept. */
export function dropNote(store, id) {
  const was = noteEntry(store, id);
  store.set(NOTES, notes(store).filter((n) => n.id !== id));
  return was;
}

/** The last ones written straight from home that were not put away yet: found at a glance by their colour. */
export function quickNotes(store, housed = () => false) {
  return notes(store).filter((n) => n.quick && !housed(n.id)).slice(0, QUICK_MOST);
}

/** A new note, open to be written in at once. quick: from home's 노트. from: where leaving it goes. */
export function startNote(app, { quick = false, from = "" } = {}) {
  app.draft = draftNote(app.store, { quick });
  app.noteFrom = from;
  app.go("n-" + app.draft.id);
}
