// A person's face: the photo they chose, cut out in a circle, or their name in the middle; round it, their colour (the
// owner, 10 and 25 December: "이미지가 동그라미로 잘려서 인스타 프로필처럼… 뒤에 원형으로 둘러싸게 자기 색깔", "자기가 원하는 사진… 아님 자기
// 이름 같은 게 가운데 가고 테두리로 그 사람 색깔"). Only sums and rules here (tests/face.test.js); ui/face.js draws it,
// ui/face-editor.js cuts it.

/** A face's picture is a square this large (its corners are never seen): sharp at the size it is edited in. */
export const FACE_SIDE = 160;
/** And at most this long, as text in a room. */
export const MAX_FACE = 16000;
const PICTURE = /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/;
/** A picture as a room keeps it, or null: none. */
export const validFace = (v) => v === null || (typeof v === "string" && v.length <= MAX_FACE && PICTURE.test(v));

const letters = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter("ko", { granularity: "grapheme" }) : null;
// Letters nobody sees (the blank a Korean keyboard can type, joiners…): a name of only these is no name to read.
const UNSEEN = /[\s\u115f\u1160\u200b-\u200f\u2060\u3164\ufeff\uffa0]/g;
/** A name as it is said among others. */
export const saidName = (name) => (String(name || "").replace(UNSEEN, "") ? String(name).trim() : "이름 없음");
/** What of a name stands in the middle of a face: at most so many letters, of its first word. */
export function lettersOf(name, most = 1) {
  if (!String(name || "").replace(UNSEEN, "")) return name ? "·" : "";
  const word = String(name || "").trim().split(/\s+/)[0];
  return (letters ? [...letters.segment(word)].map((s) => s.segment) : [...word]).slice(0, most).join("");
}

const MOST = 6;
/** Where the circle is on a photo w × h: { x, y } its middle in the photo's px, k how much the photo is enlarged (at 1 the
 *  circle is as wide as the photo's shorter side). Kept wholly on the photo. */
export function clampCut({ w, h }, { x, y, k }) {
  const zoom = Math.max(1, Math.min(MOST, k || 1));
  const half = Math.min(w, h) / zoom / 2;
  return { x: Math.max(half, Math.min(w - half, x)), y: Math.max(half, Math.min(h - half, y)), k: zoom };
}
/** How a photo just chosen lies: its middle; a portrait's a little higher, where a face is. */
export const cutStart = ({ w, h }) => clampCut({ w, h }, { x: w / 2, y: h > w ? h * 0.42 : h / 2, k: 1 });
/** The square of the photo that is cut out: { x, y, side }. */
export function cutRect({ w, h }, cut) {
  const c = clampCut({ w, h }, cut);
  const side = Math.min(w, h) / c.k;
  return { x: c.x - side / 2, y: c.y - side / 2, side };
}

/** A short name for a picture, the same for the same picture: home keeps each once, however many rooms its person is in. */
export function faceKey(img) {
  let a = 0x811c9dc5;
  let b = 0x1b873593;
  for (let i = 0; i < img.length; i++) {
    const c = img.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
    b = ((b << 13) | (b >>> 19)) >>> 0;
  }
  return a.toString(36).padStart(7, "0") + b.toString(36);
}
