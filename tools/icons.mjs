// The app's home-screen icon, drawn here as a PNG without any tools (for the manifest the share
// sheet needs: src/sw.js, src/ui/share-in.js). The round light the icon has had from the first ("지금의 딱 그런 건데 색감만
// 좀 바뀐 그런 걸로", the owner, 2 January 2027), now with home's halves in their places: 일상's orange on the left, 창작's
// blue on the right, smudged into each other and never a line. On it our house as a silhouette, its window in my glass
// colour. Full bleed, so it is also a maskable icon: what matters sits inside the middle 80% circle.

import { createHash } from "node:crypto";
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
const WHITE = [255, 255, 255];
// 밝게 (the owner, 2 January: "밝은 모드로 했을때 저게 하얀색이 되게끔도"): all that is black in 어둡게 is white there, so the two
// lights are as deep as white stands out on.
const LOOKS = {
  dark: { top: hex("#26262e"), low: hex("#131318"), daily: hex("#ffae76"), between: [248, 186, 205], creative: hex("#aebdff"), house: [hex("#2b2b34"), hex("#17171c")], rim: [10, 10, 16], dim: 0.15, shadow: [0, 0, 0], cast: 0.275, ground: "#16161b" },
  light: { top: hex("#ffffff"), low: hex("#f1f2fa"), daily: hex("#ff9a55"), between: [243, 150, 186], creative: hex("#8ea2ff"), house: [WHITE, hex("#f4f4fb")], rim: [90, 60, 120], dim: 0.06, shadow: hex("#3b3566"), cast: 0.187, ground: "#f7f8fc" },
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
const windowColour = (key, light) => (light ? (key === "clear" ? hex("#dfe4f0") : hex(ACCENTS.find(([k]) => k === key)[2])) : key === "clear" ? hex("#eef1f8") : key === "graphite" ? hex("#a3a8b4") : mix(hex(ACCENTS.find(([k]) => k === key)[2]), WHITE, 0.24));

const ease = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** An n × n map, softened r pixels around (a box each way, three times). */
function soften(map, n, r) {
  let m = map;
  for (let pass = 0; pass < 6; pass++) {
    const [step, line] = pass % 2 ? [n, 1] : [1, n];
    const out = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      let sum = 0;
      for (let i = -r; i < n; i++) {
        if (i + r < n) sum += m[j * line + (i + r) * step];
        if (i - r > 0) sum -= m[j * line + (i - r - 1) * step];
        if (i >= 0) out[j * line + i * step] = sum / (2 * r + 1);
      }
    }
    m = out;
  }
  return m;
}

const ROUND = 0.365;
/** Every pixel without its window's colour: [r, g, b, how much of that colour it takes], drawn at twice the size. */
function draw(size, look) {
  const n = size * 2;
  const house = new Float32Array(n * n);
  const pane = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) {
    for (const [a, b] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      const x = ((i % n) + a) / n;
      const y = (Math.floor(i / n) + b) / n;
      if (inHouse(x, y)) house[i] += 0.25;
      if (inWindow(x, y)) pane[i] += 0.25;
    }
  }
  const shade = soften(house, n, Math.max(1, Math.round(n * 0.018)));
  const fall = Math.round(n * 0.016); // the light is from above
  const out = new Float32Array(size * size * 4);
  let seed = 7;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const X = (x + 0.5) / n;
      const Y = (y + 0.5) / n;
      const d = Math.hypot(X - 0.5, Y - 0.5);
      // How far into the blue: from the left to the right, slanting and waving a little, as if drawn across by a finger.
      const t = ease(-0.3, 0.3, X - 0.5 + (Y - 0.5) * 0.4 + 0.035 * Math.sin(Y * 7.5 + 0.6) + 0.9 * d * d - 0.06); // (by way of a colour of dusk, so the middle is not grey)
      const half = mix(mix(look.daily, look.between, t), mix(look.between, look.creative, t), t);
      const glow = 1 - ease(0.1, 1, Math.hypot((X - 0.5) / 0.6, (Y - 0.55) / 0.72));
      const inside = Math.max(0, Math.min(1, ((ROUND - d) * n) / 2 + 0.5)); // in the round of light, lit from above its left
      let c = over(mix(look.top, look.low, Y), half, inside);
      c = over(c, WHITE, inside * 0.16 * (1 - ease(0.1, 0.62, Math.hypot(X - 0.42, Y - 0.3))));
      c = over(c, look.rim, inside * look.dim * ease(0.1, ROUND, d));
      c = over(c, look.shadow, shade[Math.max(0, y - fall) * n + x] * look.cast * (1 - house[i]));
      c = over(c, mix(...look.house, ease(0.28, 0.75, Y)), house[i]);
      const lift = 0.22 * (1 - ease(0.38, 0.56, Y)); // the window, lit from above too
      // (A breath of our sand, the same every time it is drawn.)
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const sand = (seed / 2 ** 32 - 0.5) * 8 * (0.35 + glow) * (1 - pane[i]);
      const to = ((y >> 1) * size + (x >> 1)) * 4;
      for (let q = 0; q < 3; q++) out[to + q] += (c[q] * (1 - pane[i]) + 255 * lift * pane[i] + sand) / 4;
      out[to + 3] += (pane[i] * (1 - lift)) / 4;
    }
  }
  return out;
}

const drawn = new Map(); // size and look → what draw() gave
/** The icon as PNG bytes, size × size, its window in the glass colour of that name. */
export function appIcon(size, key = "blue", light = false) {
  const which = size + (light ? "l" : "d");
  if (!drawn.has(which)) drawn.set(which, draw(size, LOOKS[light ? "light" : "dark"]));
  const all = drawn.get(which);
  const glass = windowColour(key, light);
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      for (let q = 0; q < 3; q++) raw[y * (size * 3 + 1) + 1 + x * 3 + q] = Math.max(0, Math.min(255, Math.round(all[i + q] + glass[q] * all[i + 3])));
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
  // The phone keeps the picture it was installed with and asks to change it only when its address is another
  // (developer.chrome.com/blog/improvements-to-web-app-updates), so the address says what is drawn.
  const at = (size) => iconFile(key, size, light) + "?" + createHash("sha256").update(appIcon(48, key, light)).digest("hex").slice(0, 8);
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
      { src: at(192), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: at(512), sizes: "512x512", type: "image/png", purpose: "any" },
      { src: at(512), sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    share_target: {
      action: "./share",
      method: "POST",
      enctype: "multipart/form-data",
      params: { files: [{ name: "sound", accept: ["audio/*", ".m4a", ".mp3", ".wav", ".aac", ".ogg", ".opus", ".amr", ".3gp", ".webm", ".flac"] }] },
    },
  };
}
