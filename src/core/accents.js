// The glass colours one may choose by name (ui/look-parts.js), and which of them the icon on the home screen wears: the
// owner, 2 January: "내가 설정한 유리색에따라서 저기 창문 느낌의 그것만 아이콘 달라지게". The icons are drawn when the app is
// built (tools/icons.mjs), one for each name here; a colour of one's own wears the nearest.

/**
 * [key, Korean name, colour]: 빨주노초파남보, 갈색, 핑크, 흑백. 파랑 is the app's own.
 * The chosen one tints the glass, the buttons and the sky under both halves.
 */
export const ACCENTS = [
  ["red", "빨강", "#d93a3a"],
  ["orange", "주황", "#e0701f"],
  ["yellow", "노랑", "#d4a514"],
  ["green", "초록", "#2e9a4f"],
  ["blue", "파랑", "#2466dc"],
  ["indigo", "남색", "#3346b8"],
  ["violet", "보라", "#7a4ad8"],
  ["brown", "갈색", "#8a5a36"],
  ["pink", "핑크", "#e05298"],
  ["graphite", "흑백", "#3a3d46"],
  // Clear glass (the owner: "투명 색깔도"): no colour of its own, the room shows through; its
  // buttons take the black-and-white accent.
  ["clear", "투명", "clear"],
];

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** The name of the icon for a glass colour: null (none chosen) is the app's own blue. */
export function iconKey(accent) {
  if (accent === "clear") return "clear";
  if (!/^#[0-9a-f]{6}$/i.test(accent || "")) return "blue";
  const c = rgb(accent);
  // (Weighted as the eye has it, by how red the two are.)
  const far = ([, , hex]) => { const o = rgb(hex); const r = (c[0] + o[0]) / 2; return (2 + r / 256) * (c[0] - o[0]) ** 2 + 4 * (c[1] - o[1]) ** 2 + (2 + (255 - r) / 256) * (c[2] - o[2]) ** 2; };
  return ACCENTS.filter(([key]) => key !== "clear").reduce((a, b) => (far(b) < far(a) ? b : a))[0];
}

/** The file that says which icon it is, for 어둡게 or 밝게; the blue one in 어둡게 has the name there has always been. */
const named = (key, light) => (key === "blue" ? "" : "-" + key) + (light ? "-light" : "");
export const manifestFile = (key, light = false) => `manifest${named(key, light)}.webmanifest`;
export const iconFile = (key, size, light = false) => `icon${named(key, light)}-${size}.png`;
