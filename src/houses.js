// What this device keeps to find rooms again: 별표 (starred rooms stay at the top), 집 (houses
// that hold rooms, like folders), and the last few searches. Only on this device, like the
// room list itself: it is how I keep my rooms, not something shared in them.
//
// The owner (17 November): "별표 표시한 방은 맨 위에", "폴더 … 굿노트 파일 말고 집으로: 집 색깔
// 결정, 하나의 색깔로 된 집 … 거기다가 아이콘 … 아래에다가 그 이름", "검색했던 거 미리 볼 수도 있게,
// 5개까지만, 더 늘릴 수 있는 설정도".

/** A house's colours: [key, colour, name]. Deep, clear colours (a house is rich glass). */
export const HOUSE_COLORS = [
  ["pink", "#e0559a", "분홍"],
  ["red", "#e5484d", "빨강"],
  ["orange", "#f2802a", "주황"],
  ["yellow", "#e1a91a", "노랑"],
  ["green", "#2f9e5b", "초록"],
  ["sky", "#22a7c4", "하늘"],
  ["blue", "#2f7bf0", "파랑"],
  ["indigo", "#4b4fd8", "남색"],
  ["violet", "#9a4fd8", "보라"],
  ["brown", "#a06b45", "갈색"],
  ["black", "#2b2b30", "검정"],
];
/** The white icon on a house (icon names in ui/dom.js). */
export const HOUSE_ICONS = ["home", "heart", "star", "note", "book", "photo", "board", "lines", "sun", "moon", "leaf", "people"];

const STARS = "homeStars";
const HOUSES = "houses";
const SEARCHES = "recentSearches";
const MAX_KEPT_SEARCHES = 50;

export function starred(store) {
  return new Set(store.get(STARS, []));
}

/** Stars or unstars a room; true when it is starred now. */
export function toggleStar(store, roomId) {
  const set = starred(store);
  const on = !set.has(roomId);
  if (on) set.add(roomId);
  else set.delete(roomId);
  store.set(STARS, [...set]);
  return on;
}

export function houses(store) {
  const list = store.get(HOUSES, []);
  return Array.isArray(list) ? list : [];
}

const colorOk = (c) => HOUSE_COLORS.some(([k]) => k === c) || /^#[0-9a-f]{6}$/i.test(c || "");
const iconOk = (i) => HOUSE_ICONS.includes(i);
const cleanName = (name) => String(name || "").trim().slice(0, 30);

export function addHouse(store, { name, color, icon }, now = Date.now()) {
  const house = {
    id: "h" + now.toString(36) + Math.random().toString(36).slice(2, 6),
    name: cleanName(name) || "집",
    color: colorOk(color) ? color : HOUSE_COLORS[0][0],
    icon: iconOk(icon) ? icon : HOUSE_ICONS[0],
    rooms: [],
    at: now,
  };
  store.set(HOUSES, [...houses(store), house]);
  return house;
}

export function updateHouse(store, id, { name, color, icon }) {
  store.set(HOUSES, houses(store).map((h) => (h.id !== id ? h : {
    ...h,
    name: name === undefined ? h.name : cleanName(name) || h.name,
    color: colorOk(color) ? color : h.color,
    icon: iconOk(icon) ? icon : h.icon,
  })));
}

/** Takes a house down; its rooms are on their own again (nothing is deleted). */
export function removeHouse(store, id) {
  store.set(HOUSES, houses(store).filter((h) => h.id !== id));
}

/**
 * Puts a room into a house too: a room can be in several (the owner, 5 and 25 December: "여러 개의 집에 넣을 수도 있게",
 * "집 중복으로 넣을 수 있게"). It is one room, with a door in each of them. `now`: when it was put, kept with the house
 * (`put`), since a room shows its houses in the order it was put into them ("처음에 넣은 게 1번").
 */
export function putInHouse(store, roomId, houseId, now = Date.now()) {
  store.set(HOUSES, houses(store).map((h) => (h.id !== houseId || (h.rooms || []).includes(roomId) ? h
    : { ...h, rooms: [...(h.rooms || []), roomId], put: { ...h.put, [roomId]: now } })));
}

/** Takes a room out of one house (it stays in its others), or with no house named, out of all of them. */
export function takeOutOfHouse(store, roomId, houseId = null) {
  store.set(HOUSES, houses(store).map((h) => {
    if ((houseId && h.id !== houseId) || !(h.rooms || []).includes(roomId)) return h;
    const put = { ...h.put };
    delete put[roomId];
    return { ...h, rooms: h.rooms.filter((r) => r !== roomId), put };
  }));
}

/** When a room was put into a house (0 for one put in before that was kept). */
export const putAt = (house, roomId) => Number(house?.put?.[roomId]) || 0;

/** The houses a room is in, in the order it was put into them. */
export function housesOf(store, roomId) {
  return houses(store).map((h, i) => ({ h, i })).filter(({ h }) => (h.rooms || []).includes(roomId))
    .sort((a, b) => putAt(a.h, roomId) - putAt(b.h, roomId) || a.i - b.i).map(({ h }) => h);
}

/** The last searches, newest first, as many as `max`. */
export function recentSearches(store, max = 5) {
  const list = store.get(SEARCHES, []);
  return (Array.isArray(list) ? list : []).slice(0, Math.max(0, max));
}

export function rememberSearch(store, query, max = 5) {
  const q = String(query || "").trim().slice(0, 60);
  if (!q) return;
  const list = [q, ...store.get(SEARCHES, []).filter((x) => x !== q)];
  // Kept to the setting's size (a smaller setting forgets the rest).
  store.set(SEARCHES, list.slice(0, Math.min(MAX_KEPT_SEARCHES, Math.max(1, max))));
}

export function forgetSearches(store) {
  store.set(SEARCHES, []);
}

// ---- 찾기 (내용): what a room holds, in words, kept when one leaves it ---------------------------

const WORDS = "roomWords";
const MAX_WORDS = 8000;
const MAX_ROOMS_WITH_WORDS = 80;

/** { roomId: { text, at } } */
export function roomWords(store) {
  const map = store.get(WORDS, {});
  return map && typeof map === "object" ? map : {};
}

/** Keeps a room's words (the last part of a long one) for searching from home. */
export function keepRoomWords(store, roomId, text, now = Date.now()) {
  if (typeof text !== "string") return;
  const map = roomWords(store);
  map[roomId] = { text: text.length > MAX_WORDS ? text.slice(-MAX_WORDS) : text, at: now };
  const ids = Object.keys(map).sort((a, b) => map[b].at - map[a].at);
  for (const id of ids.slice(MAX_ROOMS_WITH_WORDS)) delete map[id];
  store.set(WORDS, map);
}

// ---- 사진: the photos hidden in a room's words, kept small when one leaves it ----------------------

const PHOTOS = "roomPhotos";
/** How many characters the small pictures may take together; past it the older ones keep only their words. */
export const PHOTO_BUDGET = 360000;
const MAX_PHOTOS = 400;
const MAX_THUMB = 60000;
const cut = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
const smallPicture = (v) => (typeof v === "string" && v.length <= MAX_THUMB && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : null);

/** Every kept photo, newest first: [{ room, id, day, word, before, after, by, who, color, hex, at, thumb }]. */
export function roomPhotos(store) {
  const map = store.get(PHOTOS, {});
  if (!map || typeof map !== "object") return [];
  const all = [];
  for (const [room, list] of Object.entries(map)) {
    if (!Array.isArray(list)) continue;
    for (const p of list) if (p && typeof p.id === "string") all.push({ ...p, room });
  }
  return all.sort((a, b) => (b.at || 0) - (a.at || 0));
}

/**
 * Keeps a room's photos as they are now (one taken out since is gone from here too), for 햇살's 사진 and
 * 찾기 (the owner, 3 December: "사진도 모아 보는, 그리고 어디 텍스트에 있었는지"): its word, a few letters on
 * each side, who hid it, when, and a small picture. The pictures share PHOTO_BUDGET, newest first: once
 * one does not fit, the older ones keep their words and room but no picture (tapped, the room shows it).
 */
export function keepRoomPhotos(store, roomId, list) {
  if (!Array.isArray(list)) return;
  const kept = store.get(PHOTOS, {});
  const map = kept && typeof kept === "object" ? kept : {};
  const clean = list.filter((p) => p && typeof p.id === "string").map((p) => ({
    id: cut(p.id, 60), day: cut(p.day, 10), word: cut(p.word, 40), before: cut(p.before, 24), after: cut(p.after, 24),
    by: cut(p.by, 60), who: cut(p.who, 40), color: Number.isInteger(p.color) ? p.color : 0,
    hex: typeof p.hex === "string" && /^#[0-9a-f]{6}$/i.test(p.hex) ? p.hex : null,
    at: Number.isFinite(p.at) ? p.at : 0, thumb: smallPicture(p.thumb),
  }));
  if (clean.length) map[roomId] = clean;
  else delete map[roomId];
  const all = Object.values(map).flat().sort((a, b) => b.at - a.at);
  const drop = new Set(all.slice(MAX_PHOTOS));
  let total = 0;
  let full = false;
  for (const p of all) {
    if (drop.has(p) || !p.thumb) continue;
    if (!full && total + p.thumb.length <= PHOTO_BUDGET) total += p.thumb.length;
    else {
      full = true;
      p.thumb = null;
    }
  }
  for (const [room, l] of Object.entries(map)) {
    const left = l.filter((p) => !drop.has(p));
    if (left.length) map[room] = left;
    else delete map[room];
  }
  store.set(PHOTOS, map);
}

/** A room's photo gets its small picture (made after the room was left: ui/photo.js thumbOf). */
export function setPhotoThumb(store, roomId, id, thumb) {
  const kept = store.get(PHOTOS, {});
  const list = kept && typeof kept === "object" && Array.isArray(kept[roomId]) ? kept[roomId] : null;
  const p = list?.find((x) => x && x.id === id);
  if (!p || !smallPicture(thumb)) return false;
  p.thumb = thumb;
  keepRoomPhotos(store, roomId, list);
  return true;
}
