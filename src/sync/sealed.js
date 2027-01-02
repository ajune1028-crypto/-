// A locked room's channel (core/lock.js): ops and presence go out sealed with the room's key and come
// in opened. What this key cannot open (written before the room was locked, another room's, a forged
// op) is left out, so nothing unsealed ever mixes into a locked room. Everything else about the
// transport stays as it is: the app talks to the same promise (transport.js).

import { sealValue, openValue, isSealed } from "../core/lock.js";

export function sealedChannel(channel, key) {
  const open = async (ops) => (await Promise.all((ops || []).map((op) => (isSealed(op) ? openValue(key, op.s) : null)))).filter((op) => op && typeof op === "object");
  let presenceOut = 0;
  let presenceIn = 0;
  let opening = Promise.resolve(); // what has come and is not opened yet
  return {
    get whole() { return channel.whole; },
    // (What came before it is handed on first.)
    onWhole: (fn) => channel.onWhole?.(() => opening.then(fn)),
    docs: () => channel.docs(),
    load: async (docId) => open(await channel.load(docId)),
    append: async (docId, ops) => channel.append(docId, await Promise.all(ops.map(async (op) => ({ s: await sealValue(key, op) })))),
    subscribe: (fn) => channel.subscribe((docId, ops) => {
      opening = Promise.all([opening, open(ops).then((plain) => {
        if (plain.length) fn(docId, plain);
      })]);
    }),
    setPresence: (state) => {
      const n = ++presenceOut;
      sealValue(key, state).then((s) => {
        if (n === presenceOut) channel.setPresence({ s });
      });
    },
    onPresence: (fn) => channel.onPresence((peers) => {
      const n = ++presenceIn;
      Promise.all(peers.map(async (p) => ({ ...p, state: (p.state && typeof p.state.s === "string" ? await openValue(key, p.state.s) : null) || {} })))
        .then((opened) => {
          if (n === presenceIn) fn(opened);
        });
    }),
    onStatus: (fn) => channel.onStatus(fn),
    close: () => channel.close(),
  };
}

/** A locked room's files on the road (file-road.js): sealed with its key, under a name of the room's own. */
function sealedRoad(road, roomId, key) {
  const own = (name) => "s-" + roomId + "-" + name;
  return {
    has: (name) => road.has(own(name)),
    head: (name) => road.head(own(name)),
    put: async (name, file, how) => road.put(own(name), { type: "sealed", data: await sealValue(key, file) }, how),
    get: async (name) => {
      const got = await road.get(own(name));
      const file = got && (await openValue(key, got.data));
      return file && typeof file.data === "string" ? file : null;
    },
  };
}

/** The same transport, but the locked room opens through its sealed channel. */
export function sealedTransport(transport, roomId, key) {
  const wrapped = Object.create(transport);
  if (transport.files) wrapped.files = sealedRoad(transport.files, roomId, key);
  wrapped.shelfAnswer = Promise.resolve(null); // (what stands on the shelf is not sealed: a film goes by the road here)
  wrapped.openRoom = async (id, opts) => {
    const channel = await transport.openRoom(id, opts);
    return channel && id === roomId ? sealedChannel(channel, key) : channel;
  };
  return wrapped;
}

/** Whether a room is locked, from its first ops as stored (a locked room's ops are all sealed). */
export async function isLockedRoom(transport, roomId) {
  const channel = await transport.openRoom(roomId);
  if (!channel) return null;
  try {
    const ops = await channel.load("room");
    return ops.length > 0 && ops.every(isSealed);
  } finally {
    channel.close();
  }
}

/** Whether a key opens a locked room (its first sealed op opens with it). */
export async function keyOpens(transport, roomId, key) {
  const channel = await transport.openRoom(roomId);
  if (!channel) return false;
  try {
    const first = (await channel.load("room")).find(isSealed);
    return !!first && (await openValue(key, first.s)) !== null;
  } finally {
    channel.close();
  }
}
