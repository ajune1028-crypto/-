// A note of mine, opened: from this device at once, and from its place in the shared store after it (sync/near.js), sealed
// with the key only my devices have. Whoever opens one closes it.

import { RoomSession } from "./session.js";
import { nearRoom } from "./near.js";
import { sealedTransport } from "./sealed.js";
import { keyFromText } from "../core/lock.js";

/** The shared place a note goes to; null where there is none (it stays on this device). */
export async function noteFar(app, entry) {
  const shared = await app.ready;
  if (app.limited || !shared || shared.readOnly || !entry.key || !globalThis.crypto?.subtle) return null;
  return sealedTransport(shared, entry.id, await keyFromText(entry.key));
}

/** A session on a note of mine. hold: a new one, kept only from its first letter on. */
export async function openNote(app, entry, { hold = false } = {}) {
  const transport = nearRoom({ store: app.store, id: entry.id, kind: "note", far: () => noteFar(app, entry), hold, trace: app.trace });
  const session = new RoomSession({ transport, roomId: entry.id, store: app.store });
  await session.open();
  session.setMe(entry.me);
  return { session, transport };
}
