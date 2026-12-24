// Another room of mine, opened quietly beside the one on the screen: to look into it, take something out of
// it or put something in. Whoever opens one closes it.

import { RoomSession } from "./session.js";

export async function openRoom(app, id) {
  const session = new RoomSession({ transport: await app.transportFor(id), roomId: id, store: app.store });
  if ((await session.open()) !== "ok") {
    session.close();
    throw new Error("the room did not open");
  }
  return session;
}
