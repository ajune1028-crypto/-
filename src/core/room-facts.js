// What a room holds, in numbers: what home's 목록 says of it instead of showing it (the owner, 25 December: "목록은 그냥
// 이미지 없이 정보를 주는 형식으로… 효율적인 거를 쓰고 싶은 사람에게 딱이지. 완전 빽빽하고 잘. 정보 전달"). Counted when one
// leaves the room, from what is loaded there, and kept with the room on this device.

/** Pure numbers only: { key: whole number }. */
const FIELDS = ["days", "chars", "photos", "sounds", "songs", "ms", "notes", "strokes", "layers", "frames", "fps"];

const visible = (n) => Number.isInteger(n) && n > 0;

/** Kept facts read back with care: known names, whole numbers, or null. */
export function validFacts(f) {
  if (!f || typeof f !== "object") return null;
  const out = {};
  for (const k of FIELDS) if (Number.isInteger(f[k]) && f[k] >= 0 && f[k] < 1e9) out[k] = f[k];
  return Object.keys(out).length ? out : null;
}

/** A writing room: `sheets` are its days, each { text, photos, sounds }. */
export function writingFacts(sheets) {
  const out = { days: 0, chars: 0, photos: 0, sounds: 0 };
  for (const s of sheets) {
    const chars = [...String(s.text || "").replace(/\s/g, "")].length;
    if (chars) out.days++;
    out.chars += chars;
    out.photos += s.photos || 0;
    out.sounds += s.sounds || 0;
  }
  return out;
}

export const songFacts = (song) => ({ songs: song.layout().length, ms: Math.round(song.end()) });

export function boardFacts(board, strokes = 0) {
  const of = (kind) => board.items().filter((i) => i.kind === kind).length;
  return { songs: of("song"), notes: of("note"), photos: of("photo"), strokes };
}

export const drawFacts = (layers, strokes) => ({ layers, strokes });
export const animFacts = (frames, fps) => ({ frames, fps });

const clock = (ms) => {
  const s = Math.max(1, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const many = (n) => n.toLocaleString("en-US");

/** The facts said in as few words as they need, the most telling first; an empty room says so. */
export function factsText(kind, facts) {
  const f = validFacts(facts);
  if (!f) return [];
  const out = [];
  if (kind === "creative-song") {
    if (visible(f.songs)) out.push(`녹음 ${f.songs}`, clock(f.ms));
  } else if (kind === "creative-draw") {
    if (visible(f.strokes)) out.push(`선 ${many(f.strokes)}`, `레이어 ${f.layers}`);
  } else if (kind === "creative-anim") {
    if (visible(f.frames)) out.push(`${f.frames}장`, `1초에 ${f.fps}장`);
  } else if (kind === "creative-board") {
    if (visible(f.songs)) out.push(`녹음 ${f.songs}`);
    if (visible(f.photos)) out.push(`사진 ${f.photos}`);
    if (visible(f.notes)) out.push(`글 ${f.notes}`);
    if (visible(f.strokes)) out.push(`그림 ${many(f.strokes)}`);
  } else {
    if (visible(f.chars)) out.push(`${many(f.chars)}자`);
    if (visible(f.days) && f.days > 1) out.push(`${f.days}일`);
    if (visible(f.photos)) out.push(`사진 ${f.photos}`);
    if (visible(f.sounds)) out.push(`녹음 ${f.sounds}`);
  }
  return out.length ? out : ["비어 있음"];
}
