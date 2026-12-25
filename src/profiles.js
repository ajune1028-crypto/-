// 내 프로필: how friends see me - a photo or my name in the middle, that name, and my colour - as many as I like. The owner, 25
// December: "제2의 프로필이라고 해서 다른 프로필로 할 수도 있고, 프로필 여러 개 만들어서 거기마다 다르게 하고 바꾸고 막 많이 만들기도".
//
// A room wears one of them (the member's record there says which: core/room.js prof). Changed here, the rooms that wear it follow
// the next time they are opened (ui/room-shell.js); what was changed in one room only stays there. Kept on this device, and the same
// on all of mine (sync/me-place.js). The first is what I was before there could be several.

import { getSettings, setSetting } from "./identity.js";
import { validFace } from "./core/face.js";
import { PALETTE } from "./core/paint.js";

const KEY = "profiles";
export const MOST_PROFILES = 60;

const colorOf = (c) => (Number.isInteger(c) && c >= 0 && c < PALETTE.length ? c : typeof c === "string" && /^#[0-9a-f]{6}$/.test(c) ? c : null);
const cleaned = (p) => ({ ...p, name: String(p.name || "").trim().slice(0, 20), face: p.face && validFace(p.face) ? p.face : null, color: colorOf(p.color) });

/**
 * All of them in the order they were made, never none: [{ id, name ("" until I had one), face (a photo or null), color (one of the
 * people's eight, "#rrggbb", or null: my glass colour's), at }].
 */
export function profiles(store) {
  const kept = store.get(KEY, []);
  const list = (Array.isArray(kept) ? kept : []).filter((p) => p && typeof p.id === "string" && /^[a-z0-9]{1,12}$/.test(p.id)).map(cleaned);
  if (list.length) return list.sort((a, b) => (a.at || 0) - (b.at || 0) || (a.id < b.id ? -1 : 1));
  return [cleaned({ id: "me", name: store.get("last", {})?.name || "", face: getSettings(store).face ?? null, color: null, at: 0 })];
}
export const profileOf = (store, id) => profiles(store).find((p) => p.id === id) || null;

/** The one I come into a new room as. */
export function mainProfile(store) {
  const list = profiles(store);
  return list.find((p) => p.id === getSettings(store).profile) || list[0];
}
export const setMainProfile = (store, id) => setSetting(store, "profile", id);

/** Changes one of them ({ name, face, color }). */
export function saveProfile(store, id, fields) {
  store.set(KEY, profiles(store).map((p) => (p.id === id ? cleaned({ ...p, ...fields }) : p)));
}

/** Another one; returns it, or null when there are as many as can be. */
export function addProfile(store, fields = {}, now = Date.now()) {
  const list = profiles(store);
  if (list.length >= MOST_PROFILES) return null;
  const made = cleaned({ id: "p" + now.toString(36).slice(-7) + Math.random().toString(36).slice(2, 5), name: "", face: null, color: null, ...fields, at: now });
  store.set(KEY, [...list, made]);
  return made;
}

/** Takes one away; the last one stays. The rooms that wear it keep it as it was. */
export function removeProfile(store, id) {
  const list = profiles(store);
  if (list.length < 2 || !list.some((p) => p.id === id)) return false;
  store.set(KEY, list.filter((p) => p.id !== id));
  return true;
}
