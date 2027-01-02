// Another room of mine, opened quietly beside the one on the screen: to look into it, take something out of
// it or put something in. Whoever opens one closes it.

import { RoomSession } from "./session.js";

/** quiet: only to look into it (sync/claude.js openRoom). */
export async function openRoom(app, id, { quiet = false } = {}) {
  const session = new RoomSession({ transport: await app.transportFor(id), roomId: id, store: app.store, quiet });
  if ((await session.open()) !== "ok") {
    session.close();
    throw new Error("the room did not open");
  }
  return session;
}
