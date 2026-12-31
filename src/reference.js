// 레퍼런스: notes only this person sees. They live on this device and are
// never sent to a room. From any room they can be copied or put into it.
// A first piece of the reference feature (roadmap 5): private rooms,
// recordings and syncing across one's own devices come later.

const KEY = "reference";
const MAX = 300;

export function refNotes(store) {
  return store.get(KEY, []);
}

export function addRefNote(store, text, now = Date.now()) {
  const note = { id: "n" + now.toString(36) + Math.random().toString(36).slice(2, 6), text: String(text).slice(0, 4000), at: now };
  store.set(KEY, [note, ...refNotes(store)].slice(0, MAX));
  return note;
}

export function removeRefNote(store, id) {
  store.set(KEY, refNotes(store).filter((n) => n.id !== id));
}

// Recordings in 레퍼런스: the sound itself stays in this device's file store
// (sync/blobs.js); here only what describes it: name, length, the notes found
// (seconds) and the waveform summary, so it can become a clip or a card.
const SOUNDS = "reference-sounds";
const MAX_SOUNDS = 100;

export function refSounds(store) {
  return store.get(SOUNDS, []);
}

export function addRefSound(store, { name, dur, notes, peaks, blob, offset = 0, from = null, scale = null, example = false }, now = Date.now()) {
  // The same recording again (kept when it was made, then put in from a room): one line, at the top.
  // (A part of a recording, cut somewhere, is a sound of its own.)
  const had = blob ? refSounds(store).find((s) => s.blob === blob && (s.offset || 0) === offset && (!offset || Math.abs(s.dur - dur) < 0.005)) : null;
  if (had) {
    store.set(SOUNDS, [had, ...refSounds(store).filter((s) => s.id !== had.id)]);
    return had;
  }
  const sound = { id: "s" + now.toString(36) + Math.random().toString(36).slice(2, 6), name: name ? String(name).slice(0, 60) : "녹음", dur, notes, peaks: peaks || "", blob, at: now };
  if (offset > 0) sound.offset = Math.round(offset);
  if (scale && Number.isInteger(scale.tonic)) sound.scale = { tonic: scale.tonic, minor: !!scale.minor };
  // The app's own 예시 녹음: made again on each device, never sent to my place.
  if (example) sound.example = true;
  // Made in a room (every take is kept here too): which one.
  if (from && typeof from.room === "string") sound.from = { room: from.room.slice(0, 40), name: String(from.name || "").slice(0, 30), kind: String(from.kind || "").slice(0, 30) };
  store.set(SOUNDS, [sound, ...refSounds(store)].slice(0, MAX_SOUNDS));
  return sound;
}

/** It was put into a room as well: which (the last one first), so 비서 can say where it lies. room: { id, name, kind }. */
export function soundWentTo(store, id, room) {
  const all = refSounds(store);
  const sound = all.find((s) => s.id === id);
  if (!sound || !room?.id || sound.from?.room === room.id) return;
  const to = [{ room: room.id, name: String(room.name || "").slice(0, 30), kind: room.kind || "" }, ...(sound.to || []).filter((t) => t.room !== room.id)].slice(0, 6);
  store.set(SOUNDS, all.map((s) => (s === sound ? { ...s, to } : s)));
}

export function removeRefSound(store, id) {
  store.set(SOUNDS, refSounds(store).filter((s) => s.id !== id));
}

// Thrown out (the owner, 26 December: "자기 녹음이 막 사라지면 어떡하지 이런 느낌"): kept aside for thirty days, its sound
// untouched, so it can be taken out again.
const THROWN = "reference-sounds-thrown";
const THROWN_DAYS = 30;
const MAX_THROWN = 40;

/** What was thrown out and can still come back, newest first. */
export function thrownSounds(store, now = Date.now()) {
  const here = new Set(refSounds(store).map((s) => s.id));
  return (store.get(THROWN, []) || []).filter((s) => s && !here.has(s.id) && now - s.thrown < THROWN_DAYS * 86400000);
}

export function throwRefSound(store, id, now = Date.now()) {
  const sound = refSounds(store).find((s) => s.id === id);
  if (!sound) return null;
  store.set(THROWN, [{ ...sound, thrown: now }, ...thrownSounds(store, now)].slice(0, MAX_THROWN));
  removeRefSound(store, id);
  return sound;
}

/** Back in the list, where it was by its time. The recording, or null when it is no longer there. */
export function bringBackSound(store, id) {
  const all = store.get(THROWN, []) || [];
  const found = all.find((s) => s && s.id === id);
  if (!found) return null;
  const { thrown, ...sound } = found;
  store.set(THROWN, all.filter((s) => s !== found));
  const now = refSounds(store).filter((s) => s.id !== id);
  const at = now.findIndex((s) => (s.at || 0) < (sound.at || 0));
  now.splice(at < 0 ? now.length : at, 0, sound);
  store.set(SOUNDS, now);
  return sound;
}

// 노트 (검토 9절, the day's plan 6): one sheet instead of the message-like memos, written straight on.
// A line that begins with □ is a to-do, ☑ one done. Kept on this device like the rest of 비서.
const NOTE = "reference-note";
const NOTE_MOVED = "reference-note-moved";
const NOTE_MAX = 20000;
const TODO = "□ ";
const DONE = "☑ ";

export function refNote(store) {
  const text = store.get(NOTE, "");
  return typeof text === "string" ? text : "";
}

export function setRefNote(store, text) {
  store.set(NOTE, String(text ?? "").slice(0, NOTE_MAX));
}

/** Words put into the note from elsewhere (a room's line): a line of their own at its end. */
export function addToNote(store, text) {
  const now = refNote(store);
  const add = String(text ?? "").trim();
  if (!add) return;
  setRefNote(store, now ? now.replace(/\n*$/, "") + "\n" + add : add);
}

/** Once: the old memos become the note's first lines, oldest first (the memos themselves stay). */
export function noteFromMemos(store) {
  if (store.get(NOTE_MOVED, false)) return;
  const memos = refNotes(store).slice().reverse().map((n) => n.text).filter((t) => t && t.trim());
  if (memos.length) {
    const now = refNote(store);
    setRefNote(store, [memos.join("\n"), now].filter(Boolean).join("\n"));
  }
  store.set(NOTE_MOVED, true);
}

function lineAround(text, at) {
  const start = at > 0 ? text.lastIndexOf("\n", at - 1) + 1 : 0;
  const nl = text.indexOf("\n", start);
  return { start, end: nl < 0 ? text.length : nl };
}

/** □ 할 일: the caret's line becomes a to-do, or (a to-do or a done one) a plain line again. */
export function toggleTodo(text, caret) {
  const { start } = lineAround(text, caret);
  const head = text.slice(start, start + 2);
  if (head === TODO || head === DONE) return { text: text.slice(0, start) + text.slice(start + 2), caret: Math.max(start, caret - 2) };
  return { text: text.slice(0, start) + TODO + text.slice(start), caret: caret + 2 };
}

/** A tap on a line's □ ticks it (☑), on ☑ unticks it; anywhere else it is only a tap (null). */
export function flipTodoAt(text, at) {
  const { start } = lineAround(text, at);
  if (at - start > 1) return null;
  const mark = text[start];
  if (text[start + 1] !== " " || (mark !== "□" && mark !== "☑")) return null;
  return text.slice(0, start) + (mark === "□" ? "☑" : "□") + text.slice(start + 1);
}

/** The words of the caret's line without its to-do mark (what 여기에 놓기 puts down). */
export function lineAt(text, at) {
  const { start, end } = lineAround(text, at);
  return text.slice(start, end).replace(/^[□☑] /, "").trim();
}
