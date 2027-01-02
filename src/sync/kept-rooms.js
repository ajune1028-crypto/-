// What this device already knows of a room, so that a room once opened opens at once. A room's whole record used to be read from far away before anything of it
// was shown, every time one came in (the owner, 1 January: "방을 들어가는 데 있어서 자꾸 렉이 걸리거나 잘 안 들어가지거나 조금 시간이 많이 지체되거나… 진짜 본질적으로
// 코드 문제인지"). A record only ever grows, and applying a piece of it twice changes nothing (core/crdt.js): so what was here is shown first, and what is new
// there is added to it as it comes (sync/claude.js). Kept as it lies there, a locked room's sealed.

import { DeviceDb } from "./device-db.js";

const ROOMS = "rooms"; // room → { at, sizes: { piece: characters } }
const PIECES = "pieces"; // room/piece → the piece
const MOST_ROOMS = 40;
const MOST_CHARS = 120e6;

const all = (room) => IDBKeyRange.bound(room + "/", room + "/\uffff");
const weight = (about) => Object.values(about?.sizes || {}).reduce((n, v) => n + v, 0);

export class KeptRooms extends DeviceDb {
  constructor(name = "hamkke-rooms", { rooms = MOST_ROOMS, chars = MOST_CHARS, ...how } = {}) {
    super(name, [ROOMS, PIECES], how);
    this.most = { rooms, chars };
  }

  /** The pieces of a room's record as they were here last: [[id, data]…], or null when this device has none of it. */
  read(room) {
    return this.ask("readonly", (store, done, lost) => {
      const about = store(ROOMS).get(room);
      const keys = store(PIECES).getAllKeys(all(room));
      const pieces = store(PIECES).getAll(all(room));
      for (const req of [about, keys, pieces]) req.onerror = lost;
      // (Asked in this order, answered in this order.)
      pieces.onsuccess = () => done(about.result && keys.result.length ? keys.result.map((key, i) => [key.slice(room.length + 1), pieces.result[i]]) : null);
    }, null);
  }

  /** Pieces of it that are new, or have grown: [[id, data]…]. The first time it is all there is, in one go: half a room is never kept. */
  async write(room, pieces, now = Date.now()) {
    const sizes = Object.fromEntries(pieces.map(([id, data]) => [id, JSON.stringify(data).length]));
    const taken = await this.change((store) => {
      const about = store(ROOMS).get(room);
      about.onsuccess = () => store(ROOMS).put({ at: now, sizes: { ...(about.result?.sizes || {}), ...sizes } }, room);
      for (const [id, data] of pieces) store(PIECES).put(data, room + "/" + id);
    });
    await this.trim(taken ? 1 : 0.5);
    return taken;
  }

  drop(room) {
    return this.change((store) => {
      store(ROOMS).delete(room);
      store(PIECES).delete(all(room));
    });
  }

  /** The rooms I was in longest ago go, as soon as there are too many (or too much of them). part: of what there may be. */
  async trim(part = 1) {
    const rooms = await this.ask("readonly", (store, done, lost) => {
      const keys = store(ROOMS).getAllKeys();
      const abouts = store(ROOMS).getAll();
      keys.onerror = abouts.onerror = lost;
      abouts.onsuccess = () => done(keys.result.map((room, i) => ({ room, at: abouts.result[i].at, chars: weight(abouts.result[i]) })));
    }, []);
    let chars = 0;
    const last = rooms.sort((a, b) => b.at - a.at);
    for (const [i, { room, chars: n }] of last.entries()) {
      chars += n;
      if (i > 0 && (i >= this.most.rooms * part || chars > this.most.chars * part)) await this.drop(room);
    }
  }
}
