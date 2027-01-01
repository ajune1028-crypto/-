// What was put in stays put in (the owner, 26 December: "사람들이 자기 녹음 그게 막 사라지면 어떡하지 이런 느낌을 받을 수 있다").
// A song put into a room and the app closed a moment later used to wait there, three quarters sent, until that very
// room was opened again on that very phone. Now whatever has not gone yet (a recording, words, a drawing) goes on as
// soon as the app is open anywhere: every room that has something waiting here is opened quietly behind the screen,
// one after another, given what it lacks, and closed. When the network was away it is looked at again when it is back.

import { openRoom } from "../sync/open-room.js";
import { shareTake, shareDone, stillToSend } from "./share-take.js";
import { sendFilm } from "./films.js";

const AGAIN_MS = [15000, 60000, 180000]; // tried again later, less and less often, while something is left
const ONE_ROOM_MS = 5 * 60 * 1000; // no room is waited for longer than this at a time
const rest = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Waits for it, but no longer than `ms`. */
function atMost(promise, ms) {
  let timer = null;
  return Promise.race([promise, new Promise((resolve) => { timer = setTimeout(resolve, ms); })]).finally(() => clearTimeout(timer));
}

/** The rooms that have something waiting on this device. */
function roomsWaiting(app) {
  const ids = new Set(stillToSend(app).map((w) => w.room));
  for (const room of app.store.get("rooms", [])) if (room?.id && app.store.get("outbox:" + room.id, []).length) ids.add(room.id);
  return [...ids];
}

/** Sends all that waits, once through. Resolves with true when nothing is left. */
export async function finishSending(app) {
  await app.ready;
  if (app.limited) return true;
  for (const id of roomsWaiting(app)) {
    // The room on the screen sends its own things; only the files noted for it are asked of it.
    const shown = app.session?.roomId === id && !app.session.closed ? app.session : null;
    let session = shown;
    try {
      session ||= await openRoom(app, id);
      for (const w of stillToSend(app)) if (w.room === id) (w.film ? sendFilm : shareTake)(app, session, w.key);
      const end = Date.now() + ONE_ROOM_MS;
      await atMost(shareDone(session), ONE_ROOM_MS);
      while (!shown && session.pending && session.status !== "offline" && Date.now() < end) await rest(60);
    } catch (err) {
      console.warn(err); // out of reach now: it is still here, and is tried again
    } finally {
      if (!shown) session?.close();
    }
  }
  return !roomsWaiting(app).some((id) => app.session?.roomId !== id);
}

/** Keeps at it while the app is open: at the start, when the network comes back, when the app is looked at again. */
export function keepSending(app) {
  let busy = false;
  let timer = null;
  let turn = 0;
  const go = async () => {
    if (busy) return;
    busy = true;
    clearTimeout(timer);
    let all = false;
    try {
      all = await finishSending(app);
    } catch (err) {
      console.warn(err);
    }
    busy = false;
    if (!all) timer = setTimeout(go, AGAIN_MS[Math.min(turn++, AGAIN_MS.length - 1)]);
    else turn = 0;
  };
  addEventListener("online", go);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") go(); });
  go();
  return go;
}
