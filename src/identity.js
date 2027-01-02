// What this device remembers: which rooms it has entered and as whom, the last
// name and personal code typed, and display settings. Works from memory when
// the browser refuses storage.

import { validPreview, knowsLengths } from "./core/preview.js";
import { validFacts } from "./core/room-facts.js";
import { validLast } from "./core/room-last.js";
import { newMyCode, normalizeCode, validCode, formatCode } from "./core/me.js";

export const DEFAULT_SETTINGS = {
  theme: "system", colors: true, mixing: true,
  // Your own accent colour (null: the app's blue) and the size of written text.
  accent: null, textScale: 1,
  // Song room: what to hear and see, the piano's tone, a faint waveform behind the notes, and the overdub delay fix in ms.
  // The piano is off unless asked for (the owner, 12 December: "걍 피아노 없애자"): recordings are heard and
  // seen as themselves; with it on, songMode chooses 원본 · 피아노 · 둘 다 as before.
  piano: false, songMode: "piano", pianoTone: "bright", showWave: true, syncMs: 0, songSpeed: 1,
  // 박자: clicks while playing and recording, snapping to the grid, and the grid's note value (8 = eighths).
  metronome: false, snap: true, grid: 8,
  // Drawing: the brush, and whether the eraser rubs out an area or whole strokes.
  inkBrush: "pen", inkKeep: true, inkEraser: "area",
  // 채우기 and 컬러드롭: how alike a colour must be to be filled (0..255 a channel; 채우는 정도, held and slid).
  fillTol: 48,
  // 레퍼런스 (private notes) everywhere; off hides every way to it.
  reference: true,
  // What goes into my 구글 드라이브 (ui/drive-things.js): "sounds", "notes", "r:<room id>"; nothing until chosen.
  driveOf: [],
};

export function openStore(storage, prefix = "") {
  const memory = new Map();
  let backing = storage;
  let available = true;
  try {
    if (!backing) backing = globalThis.localStorage;
    backing.setItem(prefix + "probe", "1");
    backing.removeItem(prefix + "probe");
  } catch {
    available = false;
  }
  const copy = (value) => (value === undefined ? value : JSON.parse(JSON.stringify(value)));
  // Keys whose last write did not fit on the device (its space full): read from here until one does.
  // Only they are; everything else is still read from the device (one full write used to make every
  // later read say "nothing set": my colour, my theme, my rooms).
  const stuck = new Set();
  return {
    get available() {
      return available;
    },
    get(key, fallback) {
      if (available && !stuck.has(key)) {
        try {
          const raw = backing.getItem(prefix + key);
          return raw === null ? copy(fallback) : JSON.parse(raw);
        } catch {
          return copy(fallback);
        }
      }
      return memory.has(key) ? copy(memory.get(key)) : copy(fallback);
    },
    set(key, value) {
      memory.set(key, copy(value));
      if (!available) return;
      try {
        backing.setItem(prefix + key, JSON.stringify(value));
        stuck.delete(key);
      } catch {
        stuck.add(key);
      }
    },
    /** A write that may not fit (home's pictures): false when there was no room, and the store goes on. */
    trySet(key, value) {
      if (!available) {
        memory.set(key, copy(value));
        return true;
      }
      try {
        backing.setItem(prefix + key, JSON.stringify(value));
        memory.set(key, copy(value));
        stuck.delete(key);
        return true;
      } catch {
        return false;
      }
    },
    remove(key) {
      memory.delete(key);
      stuck.delete(key);
      if (!available) return;
      try {
        backing.removeItem(prefix + key);
      } catch {
        /* nothing to take away */
      }
    },
  };
}

export function getSettings(store) {
  return { ...DEFAULT_SETTINGS, ...store.get("settings", {}) };
}

/** What a song is heard and seen as: the recording itself unless the piano is on (then 원본 · 피아노 · 둘 다). */
export function songModeOf(s) {
  return s.piano ? s.songMode || "piano" : "original";
}

export function setSetting(store, key, value) {
  store.set("settings", { ...getSettings(store), [key]: value });
}

/**
 * Adds the room to this device's list, or updates it in place.
 * `local` marks a room that lives on this device only; once set it stays.
 */
/**
 * Puts a room on this device's list. `people` are the colours of who is in it (home shows
 * them: the door says who is behind it); told without them, the entry keeps the ones it had.
 */
export function rememberRoom(store, { id, kind, name, memberId, local, people, who, last, made, worked, facts, did, preview, key }, now = Date.now()) {
  const rooms = store.get("rooms", []);
  const entry = { id, kind, name, memberId, at: now };
  const i = rooms.findIndex((r) => r.id === id);
  // A room with a password: the key this device made from it (core/lock.js), kept for good.
  const kept = key ?? (i >= 0 ? rooms[i].key : undefined);
  if (typeof kept === "string" && kept) entry.key = kept;
  if (local || (i >= 0 && rooms[i].local)) entry.local = true;
  const known = Array.isArray(people) ? people : i >= 0 ? rooms[i].people : null;
  if (known?.length) entry.people = known.slice(0, 6);
  // Who is in it with me, by name (ui/room-window.js roomFaces), when it was made, and what it holds in numbers
  // (core/room-facts.js): told when one is in the room, else what was known stays.
  const had = i >= 0 ? rooms[i] : {};
  const friends = Array.isArray(who) ? who : had.who;
  if (Array.isArray(friends)) entry.who = friends.slice(0, 12);
  // Which friend made something in it last, and what (null: I did).
  const by = last !== undefined ? last : had.last;
  if (by && typeof by.n === "string") entry.last = by;
  if (Number.isFinite(made ?? had.made)) entry.made = made ?? had.made;
  // When something was last made in it (core/room.js lastWork): the day its card says, not the day I looked in.
  if (Number.isFinite(worked ?? had.worked)) entry.worked = worked ?? had.worked;
  const holds = validFacts(facts ?? had.facts);
  if (holds) entry.facts = holds;
  // The last thing done in it, in its own words, and whose (core/room-last.js).
  const done = validLast(did ?? had.did);
  if (done) entry.did = done;
  // What a later version of the app keeps of it (sync/me-place.js) is not this one's to drop.
  if (had.more) entry.more = had.more;
  // What home shows of it (core/preview.js): given when the room is left; otherwise the last one stays.
  const seen = preview !== undefined ? preview : i >= 0 ? rooms[i].preview : null;
  if (validPreview(seen)) entry.preview = seen;
  if (i >= 0) rooms[i] = entry;
  else rooms.push(entry);
  store.set("rooms", rooms);
}

// Which rooms this device has read as they were when they were last opened anywhere (ui/room-reader.js).
const READ = "roomsRead";
export function readUpTo(store, id) {
  const room = roomEntry(store, id);
  if (room) store.set(READ, { ...readRooms(store), [id]: room.at || 0 });
}
function readRooms(store) {
  const known = store.get(READ, null);
  if (known && typeof known === "object") return known;
  // (Before this was written down: a room whose words or page are here was read here.)
  const words = store.get("roomWords", {}) || {};
  return Object.fromEntries(store.get("rooms", []).filter((r) => r && (words[r.id] || r.preview)).map((r) => [r.id, r.at || 0]));
}
/**
 * My rooms that were opened on another device since this one read them, or never read here: the last opened first. (So is one whose small picture was kept before its recordings'
 * lengths were: it cannot say them - the owner, 2 January, of a small room's recording: "저런 길이에서도 약간 초는 나오게".)
 */
export function unreadRooms(store) {
  const known = readRooms(store);
  return store.get("rooms", []).filter((r) => r && typeof r.id === "string" && !r.local && (!(known[r.id] >= (r.at || 0)) || !knowsLengths(r.preview))).sort((a, b) => (b.at || 0) - (a.at || 0));
}

export function roomEntry(store, id) {
  return store.get("rooms", []).find((r) => r.id === id) || null;
}

/** Off my list (the room itself stays). What is given back puts it there again as it was (`bringBackRoom`). */
export function forgetRoom(store, id) {
  const rooms = store.get("rooms", []);
  const index = rooms.findIndex((r) => r.id === id);
  const looks = store.get("homeLooks", null);
  const out = { index, room: rooms[index] || null, look: looks?.[id], pic: store.get("pv:" + id, null), door: store.get("door:" + id, null) };
  store.remove?.("pv:" + id);
  store.remove?.("door:" + id);
  if (looks && looks[id]) {
    const { [id]: gone, ...rest } = looks;
    store.set("homeLooks", rest);
  }
  store.set("rooms", rooms.filter((r) => r.id !== id));
  return out.room ? out : null;
}

export function bringBackRoom(store, out) {
  if (!out?.room) return;
  const { id } = out.room;
  const rooms = store.get("rooms", []).filter((r) => r.id !== id);
  rooms.splice(out.index, 0, out.room);
  store.set("rooms", rooms);
  if (out.look) store.set("homeLooks", { ...(store.get("homeLooks", null) || {}), [id]: out.look });
  // Its picture can be made again: left out when there is no room for it.
  for (const [key, value] of [["pv:" + id, out.pic], ["door:" + id, out.door]]) if (value) store.trySet?.(key, value);
}

// 나의 고유 코드 (core/me.js): made the first time it is asked for, kept on this device. `shown` is
// whether it has been handed over (the sheet on the first open); `was` keeps the codes it had before.

export function myCodeOf(store) {
  let me = store.get("me", null);
  if (!me || typeof me.code !== "string" || !validCode(me.code)) {
    me = { code: newMyCode(), at: Date.now(), shown: false };
    store.set("me", me);
  }
  return me;
}

export function markMyCodeShown(store) {
  const me = myCodeOf(store);
  if (!me.shown) store.set("me", { ...me, shown: true });
}

/** Another device's code becomes this device's; what this device keeps goes along into that universe. */
export function adoptMyCode(store, code) {
  const me = myCodeOf(store);
  const norm = normalizeCode(code);
  if (!validCode(norm) || normalizeCode(me.code) === norm) return false;
  store.set("me", { code: formatCode(norm), at: Date.now(), shown: true, was: [...(me.was || []), me.code].slice(-3) });
  // A new universe: this device meets it as for the first time.
  store.set("meLedger", null);
  store.set("mePushed", null); // (an earlier version kept what it had written here)
  return true;
}
