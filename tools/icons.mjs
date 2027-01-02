// The app's home-screen icon, drawn here as a PNG without any tools (for the manifest the share
// sheet needs: src/sw.js, src/ui/share-in.js). A glass of the deep graphite the app wears in 어둡게,
// with the home's two halves meeting in it: 일상's warm orange and 창작's soft lilac (theme.css
// --daily-b, --creative-b), and a small house on them (집과 방 = 주소). Full bleed, so it is also a
// maskable icon: what matters sits inside the middle 80% circle.

import { deflateSync } from "node:zlib";
import { ACCENTS, iconFile } from "../src/core/accents.js";

function crc32(buf) {
  let crc = 0xffffffff;
  for (const byte of buf) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const DAILY = hex("#ffb27d");
const CREATIVE = hex("#b9c6ff");
const GRAPHITE = hex("#16161b");
const LIFT = hex("#2a2a33");
// 밝게 (the owner, 2 January: "밝은 모드로 했을때 저게 하얀색이 되게끔도"): all that is black in 어둡게 is white there, so the two
// lights are as deep as white stands out on.
const LOOKS = {
  dark: { top: LIFT, low: GRAPHITE, house: GRAPHITE, on: 0.9, daily: DAILY, creative: CREATIVE, ground: "#16161b" },
  light: { top: hex("#ffffff"), low: hex("#eef0f7"), house: hex("#ffffff"), on: 1, daily: hex("#ff9a57"), creative: hex("#7f95f5"), ground: "#f7f8fc" },
};

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const over = (dst, src, alpha) => mix(dst, src, Math.max(0, Math.min(1, alpha)));

// The house is the app's own (ui/house.js, the same numbers on its 100 × 100), as a silhouette: the owner, 2 January,
// "우리집모양인데 실루엣으로만 한 그거로 바꾸어줄래". All in one piece: a line of light under the roof and an open door
// were tried and were not ours ("우리집은 저런거 없다고").
const HOUSE = { x: 50, y: 51.5, k: 0.0054 }; // the middle of it, and how large one of its units is on the icon
const ROOF = [[12.5, 45.5], [46, 17.36], [48, 15.9], [50, 15.44], [52, 15.9], [54, 17.36], [87.5, 45.5]];
const ROOF_R = 5.6;
const toLine = (x, y, [ax, ay], [bx, by]) => {
  const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
  return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
};
/** Inside a box with round corners: [left, top, right, bottom], rt and rb the corners above and below. */
const inBox = (x, y, [l, t, r, b], rt, rb) => {
  if (x < l || x > r || y < t || y > b) return false;
  const q = y < (t + b) / 2 ? rt : rb;
  const dx = Math.max(l + q - x, x - r + q, 0);
  const dy = Math.max(t + q - y, y - b + q, 0);
  return Math.hypot(dx, dy) <= q;
};
const roofFrom = (x, y) => { let d = Infinity; for (let i = 1; i < ROOF.length; i++) d = Math.min(d, toLine(x, y, ROOF[i - 1], ROOF[i])); return d; };
/** Whether (x, y) in 0..1 lies on it: roof, chimney and walls in one piece, nothing cut out. */
function inHouse(px, py) {
  const x = HOUSE.x + (px - 0.5) / HOUSE.k;
  const y = HOUSE.y + (py - 0.5) / HOUSE.k;
  if (x < 0 || x > 100 || y < 0 || y > 100) return false;
  const under = y > 15.44 + Math.abs(x - 50) * 0.84;
  return roofFrom(x, y) <= ROOF_R || inBox(x, y, [66, 14.5, 78.5, 40], 3.6, 0) || (under && inBox(x, y, [17, 10, 83, 91], 0, 11));
}

// 창문: the light on the upper half of its walls (ui/house.js .house-shine), the one thing on the icon in my glass colour.
const WINDOW_TOP = (x) => { const d = Math.abs(x - 50); return d < 3.2 ? 25.55 + 1.54 * (d / 3.2) ** 2 : 27.09 + (d - 3.2) * 0.8366; };
function inWindow(px, py) {
  const x = HOUSE.x + (px - 0.5) / HOUSE.k;
  const y = HOUSE.y + (py - 0.5) / HOUSE.k;
  if (x < 23 || x > 77 || roofFrom(x, y) <= ROOF_R || y < WINDOW_TOP(x)) return false;
  // (Its lower edge is the curve from (77, 57) by (50, 48) to (23, 59).)
  const t = (77 - x) / 54;
  return y <= (1 - t) ** 2 * 57 + 2 * t * (1 - t) * 48 + t * t * 59;
}
const WHITE = [255, 255, 255];
const windowColour = (key, light) => (light ? (key === "clear" ? hex("#dfe4f0") : hex(ACCENTS.find(([k]) => k === key)[2])) : key === "clear" ? hex("#eef1f8") : key === "graphite" ? hex("#a3a8b4") : mix(hex(ACCENTS.find(([k]) => k === key)[2]), WHITE, 0.24));

/** One pixel's colour, from a few samples inside it (smooth edges). */
function shade(px, py, size, look) {
  const n = 4;
  let lit = 0; // how much of it is window
  let acc = [0, 0, 0];
  for (let sy = 0; sy < n; sy++) {
    for (let sx = 0; sx < n; sx++) {
      const x = (px + (sx + 0.5) / n) / size;
      const y = (py + (sy + 0.5) / n) / size;
      // The glass: graphite, lit a little from above.
      let c = mix(look.top, look.low, Math.min(1, y * 1.25));
      // The two halves meeting in a round light (orange from the lower right, lilac from the upper left).
      const d = Math.hypot(x - 0.5, y - 0.5);
      if (d < 0.36) {
        const t = Math.max(0, Math.min(1, (x + (1 - y)) / 2 - 0.25) / 0.5);
        const glow = mix(look.creative, look.daily, t);
        const edge = Math.max(0, Math.min(1, (0.36 - d) / 0.012));
        c = over(c, glow, edge * (0.92 - 0.25 * Math.max(0, d - 0.22) / 0.14));
      }
      // The house on it, in the graphite (a door into the light).
      if (inHouse(x, y)) c = over(c, look.house, look.on);
      if (inWindow(x, y)) { lit++; continue; }
      acc = [acc[0] + c[0], acc[1] + c[1], acc[2] + c[2]];
    }
  }
  return [...acc.map((v) => v / (n * n)), lit / (n * n)];
}

const drawn = new Map(); // size and look → every pixel without its window's colour: [r, g, b, how much is window]
/** The icon as PNG bytes, size × size, its window in the glass colour of that name. */
export function appIcon(size, key = "blue", light = false) {
  const which = size + (light ? "l" : "d");
  if (!drawn.has(which)) drawn.set(which, Array.from({ length: size * size }, (_, i) => shade(i % size, Math.floor(i / size), size, LOOKS[light ? "light" : "dark"])));
  const all = drawn.get(which);
  const glass = windowColour(key, light);
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, lit] = all[y * size + x];
      raw.set([r + glass[0] * lit, g + glass[1] * lit, b + glass[2] * lit].map(Math.round), y * (size * 3 + 1) + 1 + x * 3);
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

/** The manifest: the app's name and icon on the home screen, and its place in the share sheet for sounds. */
export function manifest(key = "blue", light = false) {
  const { ground } = LOOKS[light ? "light" : "dark"];
  return {
    name: "hamkke · 작은 우주를 기록해 보자",
    short_name: "hamkke",
    description: "친구와 링크로 같이 쓰는 방. 작은 우주를 기록해 보자.",
    lang: "ko",
    start_url: "./",
    scope: "./",
    display: "standalone",
    background_color: ground,
    theme_color: ground,
    icons: [
      { src: iconFile(key, 192, light), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: iconFile(key, 512, light), sizes: "512x512", type: "image/png", purpose: "any" },
      { src: iconFile(key, 512, light), sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    share_target: {
      action: "./share",
      method: "POST",
      enctype: "multipart/form-data",
      params: { files: [{ name: "sound", accept: ["audio/*", ".m4a", ".mp3", ".wav", ".aac", ".ogg", ".opus", ".amr", ".3gp", ".webm", ".flac"] }] },
    },
  };
}
