// Rooms I know from another of my devices, read quietly while home is up (the owner, 2 January: "그리고 아직 안 본 방이라고 뜨네. 약간 그
// 기록까지 다 같이 가야 될 것 같아"): my home told which rooms are mine, and until each was opened here this device knew nothing
// of what is in it - no page on its door, no words for 찾기, no photos, nobody's face. The rooms themselves have all of it, so
// it is taken from there, one room after another, the last opened first; nobody in them sees me come, and nothing is written.

import { openRoom } from "../sync/open-room.js";
import { roomEntry, unreadRooms } from "../identity.js";
import { roomKeeper } from "./room-keep.js";
import { readWhole } from "./made-keep.js";

const BEGIN_MS = 1200; // home comes up first
const REST_MS = 150; // between two rooms

/** Reads one room as if it had been left just now. */
async function readRoom(app, id) {
  const session = await openRoom(app, id, { quiet: true });
  try {
    const entry = roomEntry(app.store, id);
    if (!entry) return;
    session.setMe(entry.memberId);
    await readWhole(session, session.room.meta("kind") || entry.kind || "daily-text");
    if (session.lastError) throw session.lastError;
    // A board's photos, to be drawn small.
    const pictures = new Map();
    if (session.room.meta("kind") === "creative-board") {
      await Promise.all(session.doc("board").items().filter((i) => i.kind === "photo").slice(0, 32).map(async (i) => {
        const img = new Image();
        img.src = i.data?.src || "";
        await img.decode().then(() => pictures.set(i.id, img), () => {});
      }));
    }
    // (Its time stays: I was not in it.)
    const now = roomEntry(app.store, id);
    if (now) roomKeeper(app, session, { roomId: id, memberId: now.memberId, cardPicture: (i) => pictures.get(i.id) || null }).keep(now.at || 0);
  } finally {
    session.close();
  }
}

/** While home is up. onRoom(id) when one has been read, onDone() after the last. Returns { look() (again, soon), stop() }. */
export function readRooms(app, { onRoom, onDone }) {
  let on = true;
  let timer = null;
  let busy = false;
  const failed = new Set(); // not asked for again until home comes up anew
  async function go() {
    if (busy) return;
    busy = true;
    let n = 0;
    try {
      await app.ready;
      for (;;) {
        // (None while it is out of sight or offline, and none where a place cannot be reached.)
        if (!on || document.visibilityState === "hidden" || navigator.onLine === false || app.limited) break;
        const next = unreadRooms(app.store).find((r) => !failed.has(r.id));
        if (!next) break;
        try {
          await readRoom(app, next.id);
          n++;
          if (on) onRoom(next.id);
        } catch (err) {
          console.warn(err);
        }
        if (unreadRooms(app.store).some((r) => r.id === next.id)) failed.add(next.id);
        await new Promise((r) => setTimeout(r, REST_MS));
      }
    } catch (err) {
      console.warn(err);
    } finally {
      busy = false;
      if (n && on) onDone();
    }
  }
  const look = (ms = BEGIN_MS) => {
    clearTimeout(timer);
    timer = setTimeout(go, ms);
  };
  const seen = () => { if (document.visibilityState === "visible") look(); };
  document.addEventListener("visibilitychange", seen);
  look();
  return {
    look,
    stop() {
      on = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", seen);
    },
  };
}
