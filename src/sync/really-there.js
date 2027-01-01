// Whether it is truly there (the owner, 1 January: "진짜로 그 구글계정에 저장이되고 나가서도 떡같고 그런지도 정확하게 봐야하고. 진짜..
// 방대하면 없어지거나… 진짜 잘 되었고 적용이 되었는지도"). What was sent is not taken for what was kept: everything is asked
// for again, as a new phone that signs in would ask, and compared with what is here. Only then is it said to be saved.

import { placeOf, openFor, mergeBundles, viewOf, inOrder } from "../core/me.js";
import { myCodeOf } from "../identity.js";
import { normalizeCode } from "../core/me.js";
import { thingsOf, putOn } from "./me-place.js";
import { MySounds } from "../core/my-sounds.js";
import { openStore } from "../identity.js";

const AT_ONCE = 8;

/** Runs `fn` over a list, a few at a time; the ones that came back false. */
async function without(list, fn) {
  const left = list.slice();
  const missing = [];
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, left.length) }, async () => {
    while (left.length) {
      const one = left.shift();
      if (!(await fn(one))) missing.push(one);
    }
  }));
  return missing;
}

function emptyStore() {
  const m = new Map();
  return openStore({ getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k) });
}

/**
 * Reads the whole home back from the account and holds it against this device. sounds: [{ key, name }] my recordings.
 * Resolves with { ok, missing: { account, rooms, things, sounds } } (names of what is not there yet); rejects when the
 * place could not be read at all (nothing is known then).
 */
export async function reallyThere({ store, transport, sounds = [] }) {
  const who = await transport.whoAmI();
  if (!who) throw new Error("no account");
  const code = myCodeOf(store).code;
  const missing = { account: false, rooms: [], things: [], sounds: [] };
  const home = await transport.myKey(who).read();
  missing.account = normalizeCode(home?.code || "") !== normalizeCode(code);

  // My place, opened as a new screen opens it: with nothing of this device's own in hand.
  const channel = await transport.openRoom(await placeOf(code));
  let ops = [];
  const told = new MySounds();
  if (channel) {
    try {
      ops = await channel.load("bundles");
      told.applyAll(await channel.load("sounds"));
    } finally {
      channel.close();
    }
  }
  const newest = new Map();
  const pieces = [];
  for (const op of ops) {
    if (op?.t === "c") pieces.push(op);
    else if (op?.t === "b" && !(newest.get(op.dev)?.at > op.at)) newest.set(op.dev, op);
  }
  const bundles = (await Promise.all([...newest.values(), ...pieces].map((op) => openFor(code, op.sealed)))).filter(Boolean);
  // Put on an empty device, it has to be the same home.
  const fresh = emptyStore();
  putOn(fresh, viewOf(mergeBundles(bundles).items), { keep: true });
  const there = thingsOf(fresh);
  const rooms = (store.get("rooms", []) || []).filter((r) => r?.id);
  const name = new Map(rooms.map((r) => ["room:" + r.id, r.name || "이름 없는 방"]));
  for (const [key, value] of thingsOf(store)) {
    if (there.has(key) && inOrder(there.get(key)) === inOrder(value)) continue;
    if (key.startsWith("room:")) missing.rooms.push(name.get(key) || "방");
    else missing.things.push(key);
  }

  // The rooms themselves, and that nothing written here is still waiting to go.
  const notes = (store.get("notes", []) || []).filter((n) => n?.id);
  const waiting = new Set(store.get("nearUnsent", []));
  const gone = await without([...rooms, ...notes], async (r) => {
    if (r.local || waiting.has(r.id) || (store.get("outbox:" + r.id, []) || []).length) return false;
    return transport.hasRoom ? transport.hasRoom(r.id) : true;
  });
  for (const r of gone) {
    const said = r.name || r.title || "이름 없는 것";
    if (!missing.rooms.includes(said)) missing.rooms.push(said);
  }

  // Every recording: its place told, and every piece of it lying there.
  const lost = await without(sounds.filter((s) => s.key), async (s) => {
    const at = told.road.get(s.key);
    if (at === undefined) return told.progress(s.key) === 1;
    return transport.files.whole(at || s.key);
  });
  missing.sounds = lost.map((s) => s.name || "녹음");
  return { ok: !missing.account && !missing.rooms.length && !missing.things.length && !missing.sounds.length, missing };
}
