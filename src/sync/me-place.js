// 나의 고유 코드's place: where my rooms, houses, stars and settings meet from every device that has
// the code (the owner, 21 November: "이걸 안다면 당신의 모든 것들을 어디에서나"). The place is a room
// whose id is a hash of the code (placeOf), and all it holds is sealed pieces
// (sealFor), so only the code finds it or reads it. Each device writes its registers (core/me.js);
// opening the place puts the newest of everything on this device.
//
// Where nothing is shared (the public address before its server), there is no place: everything stays
// on this device and 설정 says so.

import { placeOf, sealFor, openFor, mergeBundles, itemsNow, ledgerOf, viewOf, inOrder } from "../core/me.js";
import { CARD } from "../core/home-board.js";
import { heldId, judged, onlyOpened } from "../core/held.js";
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
  "soundEffects", "haptics", "lineColors", "animOnion", "boardText", "roomView", "homePreview", "homeListBy", "homeListShut", "songTiles", "homeSplit", "face", "profile", "whoWrote", "driveOf"];

/** Whether this version has a use for a thing kept under my code; what it does not know it leaves as it is. */
export const knows = (key) => /^(room|house|prof|star|note|spot|look|door):/.test(key) || (key.startsWith("set:") && SHARED_SETTINGS.includes(key.slice(4)));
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

// How my rooms stand on my home and how I dressed them (the owner, 2 January: "그 코드로 들어갔더니 방의 배열과 크기와 막 어떻게 꾸몄는지
// 그런 거는 1도 안 같이 갔어"): each room's spot on the board, its look and the photo hung on it. A board's cells are counted
// from the screen's width, so a phone (s) and a tablet or computer (l) have each their own spots, and both go along: a phone
// finds the phone's again, and one with none of its own yet begins from the other's (boardSpots).
const DRESSED = /^(spot|look|door):/;
export const screenOf = (store) => (store.get("screenKind", "s") === "l" ? "l" : "s");
const OTHER = "homeBoardOther";
/** The board as it is to be laid: this kind of screen's own, or before it has any, the other kind's. */
export function boardSpots(store) {
  const own = store.get("homeBoard", {}) || {};
  return Object.keys(own).length ? own : store.get(OTHER, {}) || {};
}
const spotOk = (v) => Array.isArray(v) && v.length >= 4 && v.length <= 5 && v.every(Number.isFinite);
function dressedOf(store, mine) {
  const out = [];
  const [here, there] = screenOf(store) === "l" ? ["l", "s"] : ["s", "l"];
  for (const [kind, key] of [[here, "homeBoard"], [there, OTHER]]) {
    for (const [id, v] of Object.entries(store.get(key, {}) || {})) if (mine.has(id) && spotOk(v)) out.push([`spot:${kind}:${id}`, v]);
  }
  for (const [id, v] of Object.entries(store.get("homeLooks", {}) || {})) if (mine.has(id) && v) out.push(["look:" + id, v]);
  for (const id of mine) { const v = store.get("door:" + id, null); if (v && typeof v.img === "string") out.push(["door:" + id, v]); }
  return out;
}
/**
 * The first time a home's dress is told (apps before this kept it on the device alone): nobody knows when each was done. So
 * the device where the most was arranged and dressed goes before one where hardly anything was, whichever is opened first, and
 * both stand behind whatever is changed from now on.
 */
function firstTold(things) {
  const dressed = [...things].filter(([k]) => DRESSED.test(k));
  const at = 1 + dressed.reduce((n, [k, v]) => n + (k.startsWith("spot:") ? (v[2] === CARD.w && v[3] === CARD.h ? 1 : 3) : 3), 0);
  return Object.fromEntries(dressed.map(([k, v]) => [k, { at, h: JSON.stringify(v) }]));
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
  for (const [k, v] of dressedOf(store, new Set([...things.keys()].filter((k) => k.startsWith("room:")).map((k) => k.slice(5))))) things.set(k, v);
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

  // What is told of the rooms we share is as it is there; of a room only on this device it stays (and with `keep`, so does all).
  const shared = new Set(keep ? [] : [...had.filter((r) => !r.local).map((r) => r.id), ...there]);
  const laid = (key, now) => {
    if (!now) return;
    const was = store.get(key, {}) || {};
    const next = { ...Object.fromEntries(Object.entries(was).filter(([id]) => !shared.has(id))), ...now };
    if (inOrder(was) !== inOrder(next)) store.set(key, next);
  };
  const big = screenOf(store) === "l";
  laid("homeBoard", big ? view.spots?.l : view.spots?.s);
  laid(OTHER, big ? view.spots?.s : view.spots?.l);
  laid("homeLooks", view.looks);
  if (view.doors) {
    const away = [];
    for (const id of new Set([...shared, ...Object.keys(view.doors)])) {
      const was = store.get("door:" + id, null);
      const now = view.doors[id];
      if (!now) { if (was) store.remove("door:" + id); continue; }
      if (inOrder(was) !== inOrder(now) && !(store.trySet("door:" + id, now))) away.push("door:" + id);
    }
    // (No room for it on this device: it is not here, which is not to say that it was taken down.)
    if (away.length || (store.get("meAway", []) || []).length) store.set("meAway", away);
  }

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
 * What lies in a place: { lying: [{ dev, bundle, own }] what counts, waiting: [{ id, dev, at, items, drop, from }] held and not
 * judged yet, refused: [the same] }. `open(op)` opens one seal.
 */
export async function whatLies(ops, open) {
  // "b": all a device had, as earlier versions wrote it at every change (its newest counts). "c": what changed. "h": what was
  // changed with the code alone, and "j" what the one with the account said of it (core/held.js).
  const newest = new Map();
  const some = { c: [], h: [], j: [] };
  for (const op of ops) {
    if (!op || typeof op.dev !== "string" || typeof op.sealed !== "string") continue;
    if (Object.hasOwn(some, op.t)) some[op.t].push(op);
    if (op.t !== "b") continue;
    const was = newest.get(op.dev);
    if (!was || op.at > was.at || (op.at === was.at && op.sealed > was.sealed)) newest.set(op.dev, op);
  }
  const opened = (list) => Promise.all(list.map(async (op) => ({ op, dev: op.dev, at: op.at, bundle: await open(op) })));
  const lying = (await opened([...newest.values(), ...some.c])).filter((x) => x.bundle);
  const said = judged(await opened(some.j));
  const out = { lying, waiting: [], refused: [] };
  for (const x of await opened(some.h)) {
    if (!x.bundle) continue;
    const id = heldId(x.op);
    const one = { id, dev: x.dev, at: x.at, items: x.bundle.items || [], drop: x.bundle.drop || null, from: x.bundle.from || "" };
    if (said.get(id) === true) lying.push(x);
    else (said.has(id) ? out.refused : out.waiting).push(one);
  }
  return out;
}

/** The accounts this home is kept under ("o"), by what lies in its place. */
export async function ownersOf(ops, open) {
  const said = await Promise.all(ops.filter((op) => op?.t === "o" && typeof op.sealed === "string").map(open));
  return [...new Set(said.map((x) => x?.who).filter(Boolean))];
}
/** Something lies in the home behind a code, whatever was noted of it when it was begun. */
export async function livedIn(transport, code) {
  const channel = await transport.openRoom(await placeOf(code));
  if (!channel) return false;
  try {
    if ((await channel.load("sounds")).some((op) => op?.t === "sc")) return true;
    const { lying } = await whatLies(await channel.load(DOC), (op) => openFor(code, op.sealed));
    return mergeBundles(lying.map((x) => x.bundle)).items.some((it) => !it.gone && /^(room|house|prof|note|star):/.test(it.key));
  } finally {
    channel.close();
  }
}
/** True when the home behind a code is another account's than `who`. */
export async function anothers(transport, code, who) {
  const channel = await transport.openRoom(await placeOf(code));
  if (!channel) return false;
  try {
    const owners = await ownersOf(await channel.load(DOC), (op) => openFor(code, op.sealed));
    return owners.length > 0 && !owners.includes(who);
  } finally {
    channel.close();
  }
}

/**
 * Keeps this device and the code's place together while the app runs. `events` hears "me-changed"
 * ({ settings }) whenever the universe changed something here. `held()`: this screen came in with the code alone, and what
 * it changes waits for the one with the account (`from`: what it is, told along). `owner()`: the account it is signed in with; it is written down whose home this is. Returns { status(), restart(), stop() }.
 */
export function startMyPlace({ store, ready, events, isLimited = () => false, pollMs = 2500, held = () => false, from = "", owner = () => null }) {
  let run = 0;
  let state = { kind: "starting", at: 0 };
  let channel = null;
  let unsubscribe = null;
  let poll = null;
  let soon = null;
  let busy = null;
  let again = null;
  const saidHere = []; // what I said of held changes on this screen: it counts here before the server tells it back
  let lastThings = "";
  let waiting = []; // what was changed with the code alone, not judged yet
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
    // (Asked while one is under way: once more after it, and who asked hears when that is done.)
    if (busy) return (again ||= busy.then(() => { again = null; return sync(code); }));
    const mine = run;
    busy = (async () => {
      say("syncing");
      const ops = [...await channel.load(DOC), ...saidHere];
      const me = deviceOf(store);
      const open = async (op) => {
        if (!opened.has(op.sealed)) opened.set(op.sealed, await openFor(code, op.sealed));
        return opened.get(op.sealed);
      };
      const { lying, waiting: wait, refused } = await whatLies(ops, open);
      const theirs = lying.filter((x) => x.dev !== me).map((x) => x.bundle);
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
      // (A photo that found no room on this device is left as it lies there.)
      const known = (key) => knows(key) && !(store.get("meAway", []) || []).includes(key);
      const things = thingsOf(store);
      if (!store.get("meDressed", false)) ledger = { ...firstTold(things), ...ledger };
      const now = itemsNow(things, ledger, Date.now(), known);
      // What this screen had changed with the code alone, and was told no: it goes back to what lies there.
      const done = new Set(store.get("meRefused", []));
      const back = refused.filter((x) => x.dev === me && !done.has(x.id));
      const undone = new Map(back.flatMap((x) => x.items).map((it) => [it.key, it.at]));
      const stay = now.items.filter((it) => undone.get(it.key) !== it.at);
      const all = mergeBundles([...(back.length ? lying.map((x) => x.bundle) : theirs), { items: stay }]);
      if (back.length) {
        const there = new Set(all.items.map((it) => it.key));
        const raw = { ...(store.get("settings", {}) || {}) };
        for (const key of undone.keys()) if (key.startsWith("set:") && !there.has(key)) { delete raw[key.slice(4)]; changed.add(key.slice(4)); }
        store.set("settings", raw);
        store.set("meRefused", [...done, ...back.map((x) => x.id)].slice(-400));
        const drops = back.flatMap((x) => Object.keys(x.drop || {}));
        if (drops.length) events?.emit("me-undrop", drops);
      }
      for (const k of putOn(store, viewOf(all.items))) changed.add(k);
      const settled = itemsNow(thingsOf(store), ledgerOf(all.items), Date.now(), known);
      store.set("meLedger", settled.ledger);
      store.set("meDressed", true);
      lastThings = JSON.stringify([...thingsOf(store)]);
      // What lies there already, mine too, is not written again.
      const own = wait.filter((x) => x.dev === me).map((x) => ({ items: x.items }));
      const counts = new Map(mergeBundles(lying.map((x) => x.bundle)).items.map((it) => [it.key, it]));
      const lies = new Map(mergeBundles([{ items: [...counts.values()] }, ...own]).items.map((it) => [it.key, inOrder(it)]));
      const fresh = settled.items.filter((it) => lies.get(it.key) !== inOrder(it));
      const at = Date.now();
      const write = async (t, bundle) => {
        const sealed = await sealFor(code, bundle);
        await channel.append(DOC, [{ t, dev: me, at, sealed }]);
        opened.set(sealed, bundle);
      };
      const asks = held() ? fresh.filter((it) => !onlyOpened(it, counts.get(it.key))) : [];
      for (const items of piecesOf(fresh.filter((it) => !asks.includes(it)))) await write("c", { items });
      for (const items of piecesOf(asks)) await write("h", { items, from });
      const who = owner();
      if (who && !(await ownersOf(ops, open)).includes(who)) await write("o", { who });
      const was = waiting.length;
      waiting = held() ? [] : wait;
      if (waiting.length || was) events?.emit("me-waiting", waiting);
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
    /** What somebody changed with my code alone, not judged yet (core/held.js); always none on a screen that came in so. */
    waiting: () => waiting,
    /** Mine to say: all of it is kept, or none of it. */
    async judge(yes) {
      const ids = waiting.map((x) => x.id);
      const drops = new Map([...waiting].sort((a, b) => a.at - b.at).flatMap((x) => Object.entries(x.drop || {})));
      if (!ids.length || !channel) return;
      const code = myCodeOf(store).code;
      const op = { t: "j", dev: deviceOf(store), at: Date.now(), sealed: await sealFor(code, yes ? { ok: ids } : { no: ids }) };
      await channel.append(DOC, [op]);
      saidHere.push(op);
      const gone = [...drops].filter(([, v]) => v).map(([k]) => k);
      if (yes && gone.length) events?.emit("me-drop", gone);
      await sync(code);
    },
    /** True while what is changed here waits to be judged. */
    held,
    /** A take taken out of 비서 (or put back) here: held like the rest. */
    async hold(drop) {
      if (!channel) throw new Error("no place");
      await channel.append(DOC, [{ t: "h", dev: deviceOf(store), at: Date.now(), sealed: await sealFor(myCodeOf(store).code, { items: [], drop, from }) }]);
    },
    stop: () => {
      run++;
      stopChannel();
    },
  };
}
