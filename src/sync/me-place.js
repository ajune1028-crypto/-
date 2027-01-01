// 나의 고유 코드's place: where my rooms, houses, stars and settings meet from every device that has
// the code (the owner, 21 November: "이걸 안다면 당신의 모든 것들을 어디에서나"). The place is a room
// whose id is a hash of the code (placeOf), and all it holds is sealed pieces
// (sealFor), so only the code finds it or reads it. Each device writes its registers (core/me.js);
// opening the place puts the newest of everything on this device.
//
// Where nothing is shared (the public address before its server), there is no place: everything stays
// on this device and 설정 says so.

import { placeOf, sealFor, openFor, mergeBundles, itemsNow, ledgerOf, viewOf, inOrder } from "../core/me.js";
import { myCodeOf } from "../identity.js";

const DOC = "bundles";
// What was changed is written, not all of it again, in pieces the store takes (256 KiB a document there, sealed and as
// text a third longer): each piece stands by itself, so one that did not arrive leaves the others whole.
const PIECE_CHARS = 90000;
/** Registers in groups no longer than a piece (one longer than that goes alone). */
export function piecesOf(items, most = PIECE_CHARS) {
  const out = [];
  let size = 0;
  for (const it of items) {
    const cost = JSON.stringify(it).length;
    // (한글 is three bytes a letter once sealed.)
    const bytes = new TextEncoder().encode(JSON.stringify(it)).length;
    if (!out.length || size + Math.max(cost, bytes) > most) { out.push([]); size = 0; }
    out[out.length - 1].push(it);
    size += Math.max(cost, bytes);
  }
  return out;
}
/** Settings that are mine wherever I am. Where a bar or panel stands, and a device's own delay fix, stay on the device. */
export const SHARED_SETTINGS = ["theme", "accent", "textScale", "tintAmount", "colors", "mixing", "piano", "songMode", "pianoTone", "showWave", "songSpeed",
  "metronome", "snap", "grid", "countIn", "inkBrush", "inkKeep", "inkEraser", "inkSteady", "inkShapes", "reference", "panelCycle", "games", "recentSearchMax",
  "soundEffects", "haptics", "lineColors", "animOnion", "boardText", "roomView", "homePreview", "homeListBy", "homeListShut", "songTiles", "homeSplit", "face", "profile", "whoWrote"];

/** Whether this version has a use for a thing kept under my code; what it does not know it leaves as it is. */
export const knows = (key) => /^(room|house|prof|star|note):/.test(key) || (key.startsWith("set:") && SHARED_SETTINGS.includes(key.slice(4)));
const ROOM_FIELDS = ["id", "kind", "name", "memberId", "at", "key"];
/** What a later version of the app keeps of a room beside these, or null. */
function moreOf(v) {
  const rest = Object.entries(v).filter(([k]) => !ROOM_FIELDS.includes(k));
  return rest.length ? Object.fromEntries(rest) : null;
}

function deviceOf(store) {
  let id = store.get("meDevice", null);
  if (typeof id !== "string" || !id) {
    id = "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    store.set("meDevice", id);
  }
  return id;
}

/** This device's things as register values ("이 기기만" rooms stay here: no other device could open them). */
export function thingsOf(store) {
  const things = new Map();
  for (const r of store.get("rooms", [])) {
    if (r && typeof r.id === "string" && !r.local) things.set("room:" + r.id, { kind: r.kind || null, name: r.name || "", memberId: r.memberId || null, at: r.at || 0, ...(r.key ? { key: r.key } : {}), ...(r.more || {}) });
  }
  for (const h of store.get("houses", [])) {
    if (!h || typeof h.id !== "string") continue;
    // The whole house as it is, whatever a later version of the app put into it.
    const { id, put, ...all } = h;
    things.set("house:" + id, { ...all, rooms: Array.isArray(h.rooms) ? h.rooms.slice() : [], at: h.at || 0, ...(put && Object.keys(put).length ? { put: { ...put } } : {}) });
  }
  // 내 프로필 (src/profiles.js), each a thing of its own: they are many, and a photo is long.
  for (const p of store.get("profiles", []) || []) if (p && typeof p.id === "string") things.set("prof:" + p.id, { ...p, id: undefined });
  // 내 노트 (src/notes.js): which there are and the key each is opened with; its papers come from its own place.
  for (const n of store.get("notes", []) || []) if (n && typeof n.id === "string") things.set("note:" + n.id, { ...n, id: undefined, ink: undefined, page: undefined });
  for (const id of store.get("homeStars", [])) if (typeof id === "string") things.set("star:" + id, true);
  const raw = store.get("settings", {}) || {};
  for (const k of SHARED_SETTINGS) if (raw[k] !== undefined) things.set("set:" + k, raw[k]);
  return things;
}

/**
 * The universe put on this device. What only this device knows of a room (its preview, its people,
 * the rooms kept only here) stays. With `keep`, rooms, houses and stars this device has and the
 * universe does not are kept too (the first meeting). Returns the names of the settings that changed.
 */
export function putOn(store, view, { keep = false } = {}) {
  const had = store.get("rooms", []);
  const byId = new Map(had.map((r) => [r.id, r]));
  const there = new Set(view.rooms.map((r) => r.id));
  const rooms = [];
  for (const r of had) {
    const v = there.has(r.id) ? view.rooms.find((x) => x.id === r.id) : null;
    if (v) rooms.push({ ...r, kind: v.kind ?? r.kind, name: v.name ?? r.name, memberId: v.memberId ?? r.memberId, at: Math.max(r.at || 0, v.at || 0), ...(v.key || r.key ? { key: v.key || r.key } : {}), ...(moreOf(v) ? { more: moreOf(v) } : {}) });
    else if (r.local || keep) rooms.push(r);
  }
  for (const v of view.rooms) if (!byId.has(v.id)) rooms.push({ id: v.id, kind: v.kind, name: v.name, memberId: v.memberId, at: v.at || Date.now(), ...(v.key ? { key: v.key } : {}), ...(moreOf(v) ? { more: moreOf(v) } : {}) });
  store.set("rooms", rooms);

  const houses = new Map((keep ? store.get("houses", []) : []).map((h) => [h.id, h]));
  for (const v of view.houses) houses.set(v.id, { ...v, rooms: v.rooms || [], at: v.at || 0 });
  store.set("houses", [...houses.values()]);

  const profs = new Map((keep ? store.get("profiles", []) || [] : []).map((p) => [p.id, p]));
  for (const v of view.profiles || []) profs.set(v.id, { ...v });
  if (profs.size || (store.get("profiles", []) || []).length) store.set("profiles", [...profs.values()]);

  const mine = new Map((store.get("notes", []) || []).map((n) => [n.id, n]));
  const noted = new Map(keep ? mine : []);
  // (What its paper looks like stays from here while nothing newer was written on it.)
  for (const v of view.notes || []) { const w = mine.get(v.id); noted.set(v.id, w && w.at >= (v.at || 0) ? { ...v, ...w } : { ...v }); }
  if (noted.size || mine.size) store.set("notes", [...noted.values()]);

  const stars = new Set([...(keep ? store.get("homeStars", []) : []), ...view.stars]);
  store.set("homeStars", [...stars]);

  const raw = { ...(store.get("settings", {}) || {}) };
  const changed = [];
  for (const [k, v] of Object.entries(view.settings)) {
    if (!SHARED_SETTINGS.includes(k) || JSON.stringify(raw[k]) === JSON.stringify(v)) continue;
    raw[k] = v;
    changed.push(k);
  }
  if (changed.length) store.set("settings", raw);
  return changed;
}

/**
 * Keeps this device and the code's place together while the app runs. `events` hears "me-changed"
 * ({ settings }) whenever the universe changed something here. Returns { status(), restart(), stop() }.
 */
export function startMyPlace({ store, ready, events, isLimited = () => false, pollMs = 2500 }) {
  let run = 0;
  let state = { kind: "starting", at: 0 };
  let channel = null;
  let unsubscribe = null;
  let poll = null;
  let soon = null;
  let busy = null;
  let lastThings = "";
  const opened = new Map(); // a piece as it lies there → what it holds: opened once

  const say = (kind) => {
    state = { kind, at: Date.now() };
    events?.emit("me-status", state);
  };

  async function begin() {
    const mine = ++run;
    stopChannel();
    const transport = await ready;
    if (mine !== run) return;
    if (!transport || isLimited()) return say("device");
    const code = myCodeOf(store).code;
    const place = await placeOf(code);
    try {
      channel = await transport.openRoom(place);
      if (!channel) {
        await transport.createRoom({ id: place, kind: "me", name: "" });
        channel = await transport.openRoom(place);
      }
    } catch (err) {
      console.warn(err);
      return say("error");
    }
    if (mine !== run || !channel) return say(channel ? "starting" : "error");
    unsubscribe = channel.subscribe((docId, ops) => {
      if (docId === DOC) later(150);
      // What else my place keeps (my takes, ui/my-sounds.js) hears its own ops.
      else events?.emit("me-ops", { doc: docId, ops });
    });
    poll = setInterval(() => {
      const now = JSON.stringify([...thingsOf(store)]);
      if (now !== lastThings) later(600);
    }, pollMs);
    await sync(code);
  }

  function later(ms) {
    clearTimeout(soon);
    soon = setTimeout(() => sync(myCodeOf(store).code), ms);
  }

  async function sync(code) {
    if (!channel) return;
    if (busy) return busy.then(() => later(50));
    const mine = run;
    busy = (async () => {
      say("syncing");
      const ops = (await channel.load(DOC)).filter((op) => op && typeof op.dev === "string" && typeof op.sealed === "string");
      // "b": all a device had, as earlier versions wrote it at every change (its newest counts). "c": what changed.
      const newest = new Map();
      const pieces = [];
      for (const op of ops) {
        if (op.t === "c") pieces.push(op);
        if (op.t !== "b") continue;
        const was = newest.get(op.dev);
        if (!was || op.at > was.at || (op.at === was.at && op.sealed > was.sealed)) newest.set(op.dev, op);
      }
      const me = deviceOf(store);
      const open = async (op) => {
        if (!opened.has(op.sealed)) opened.set(op.sealed, await openFor(code, op.sealed));
        return opened.get(op.sealed);
      };
      const lying = await Promise.all([...newest.values(), ...pieces].map(async (op) => ({ dev: op.dev, bundle: await open(op) })));
      const theirs = lying.filter((x) => x.dev !== me && x.bundle).map((x) => x.bundle);
      if (mine !== run) return;
      let ledger = store.get("meLedger", null);
      const changed = new Set();
      // (Whether anything came of it: a house written back with its fields in another order is the same house. Said to be
      // new, home drew itself again a second after I had put a room into a house, under the finger already on the next.)
      const seen = () => inOrder([...thingsOf(store)]);
      const before = seen();
      if (!ledger) {
        // The first meeting with this universe: what it already holds wins over what this device has
        // (a new device's plain settings must not undo the ones chosen elsewhere); what only this
        // device has joins it.
        const there = mergeBundles(theirs);
        for (const k of putOn(store, viewOf(there.items), { keep: true })) changed.add(k);
        ledger = ledgerOf(there.items);
      }
      const now = itemsNow(thingsOf(store), ledger, Date.now(), knows);
      const all = mergeBundles([...theirs, { items: now.items }]);
      for (const k of putOn(store, viewOf(all.items))) changed.add(k);
      const settled = itemsNow(thingsOf(store), ledgerOf(all.items), Date.now(), knows);
      store.set("meLedger", settled.ledger);
      lastThings = JSON.stringify([...thingsOf(store)]);
      // What lies there already, mine too, is not written again.
      const lies = new Map(mergeBundles(lying.map((x) => x.bundle).filter(Boolean)).items.map((it) => [it.key, inOrder(it)]));
      const fresh = settled.items.filter((it) => lies.get(it.key) !== inOrder(it));
      const at = Date.now();
      for (const items of piecesOf(fresh)) {
        const sealed = await sealFor(code, { items });
        await channel.append(DOC, [{ t: "c", dev: me, at, sealed }]);
        opened.set(sealed, { items });
      }
      if (store.get("mePushed", null) !== null) store.set("mePushed", null); // (an earlier version's second copy of it all)
      say("ok");
      if (changed.size || seen() !== before) events?.emit("me-changed", { settings: [...changed] });
    })().catch((err) => {
      console.warn(err);
      say("error");
      if (mine === run) later(8000);
    }).finally(() => {
      busy = null;
    });
    return busy;
  }

  function stopChannel() {
    clearInterval(poll);
    clearTimeout(soon);
    unsubscribe?.();
    unsubscribe = null;
    try {
      channel?.close();
    } catch {
      // already closed
    }
    channel = null;
  }

  begin();
  return {
    status: () => state,
    /** My place's channel while it is open (null before, and where there is no place). */
    channel: () => channel,
    restart: () => begin(),
    syncNow: () => sync(myCodeOf(store).code),
    stop: () => {
      run++;
      stopChannel();
    },
  };
}
