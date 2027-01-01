// A voice kept in glass as sand: what lies in a recording's rectangle on a room's card. The owner, 1 January: "디자인을 진짜 생모래 갖고… 약간
// 그라데이션인데 모래 같은… 우리의 본질과 브랜딩과 철학과 예쁘고 보기 좋게"; the first thing they ever asked of the look was a grainy gradient. So the
// gradient itself is made of grains: packed and deep at the foot of the glass, fewer and lighter the higher they lie, until single ones are
// left and then clear glass. It lies high where the voice is loud and thin where nobody sings, with a paler dune behind it, as one sees far
// off; its colour turns a little along its length. What keeps it clean ("너무 지저분… 색유리에 모래 같은 느낌으로 조금만"): the grains are round, as
// fine as the screen shows them, of a few clear shades of the singer's own colour, and never mud: yellow deepens to gold, not to olive.

import { hexToOklch, oklchToHex, markTone } from "../core/paint.js";
import { duneHeights } from "../core/page-fit.js";
import { currentTheme, onThemeChange } from "./theme.js";

const TILE = 128; // px of the tile of grains, both ways (a power of two)
const STEPS = 48; // from the crest down to the foot
const LOW = 0.9; // of the glass's height: where the thinnest sand lies
const TOP = 0.72; // how far up from there the loudest goes
/**
 * How it lies on each paper, as the owner mixed it out of four ways (1 January: "H느낌인데. 틀은 그건데 나머지 영문자들의 장점들을 뽑고… 밝은
 * 거에서는 그 주위에 까슬까슬한 느낌도 아주 약간 살려주고… 어두운 거에서는 F의 장점… 포슬포슬한 그런 느낌도 약간… 어둠 모드에서는 난 e가 좀 더 나아. 근데 장점
 * 서로 섞고"). grain: px across (of the page's) · soft: from 0, packed up to its crest, to 1, coming apart toward it · dust: px above the crest
 * where single grains still are, loose: how many of them · rough: coarser grains about the crest, which one could feel · far: the dune
 * behind, how much of it is colour and how much grains.
 */
const LOOKS = {
  light: { grain: 0.55, soft: 0.66, dust: 4.4, loose: 0.3, rough: 0.16, far: [0.6, 0.4] },
  dark: { grain: 0.58, soft: 0.86, dust: 5, loose: 0.27, rough: 0.12, far: [0.55, 0.6] },
};

const seeded = (s) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const smooth = (t) => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};

const tiles = new Map();
/** Round grains of that many px, close together: for each px, from what share of sand on its grain is there, how light that is, and how much of the px it covers. */
function grainsOf(size) {
  const had = tiles.get(size);
  if (had) return had;
  const from = new Float32Array(TILE * TILE).fill(9);
  const light = new Float32Array(TILE * TILE);
  const body = new Float32Array(TILE * TILE);
  const dice = seeded(7);
  const n = Math.round(TILE / (size * 0.86));
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const cx = ((i + 0.5 + (dice() - 0.5) * 0.9) * TILE) / n;
      const cy = ((j + 0.5 + (dice() - 0.5) * 0.9) * TILE) / n;
      const r = (size / 2) * (0.78 + dice() * 0.5);
      const t = dice();
      const l = dice();
      for (let y = Math.floor(cy - r - 0.5); y <= cy + r + 0.5; y++) {
        for (let x = Math.floor(cx - r - 0.5); x <= cx + r + 0.5; x++) {
          const c = Math.min(1, r + 0.5 - Math.hypot(x + 0.5 - cx, y + 0.5 - cy));
          const p = (y & (TILE - 1)) * TILE + (x & (TILE - 1));
          // (Where two lie on one px it is of the one that covers more of it.)
          if (c <= 0 || c <= body[p]) continue;
          from[p] = t;
          light[p] = l;
          body[p] = c;
        }
      }
    }
  }
  const made = { from, light, body };
  tiles.set(size, made);
  return made;
}

const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** What a singer's colour is as sand: its hue, how strong it is, whether it is a grey, whether a yellow or a gold (those deepen toward amber; the other way they are mud). */
function paintOf(hex, dark) {
  const { l, c, h } = hexToOklch(markTone(hex, dark ? "dark" : "light"));
  const grey = c < 0.025;
  return { l, h, grey, gold: !grey && h > 62 && h < 125, full: grey ? c : Math.min(0.19, Math.max(c, 0.1)) };
}
const amber = (h, t) => Math.max(Math.min(h, 64), h - 9 * t);
/** The colour of its ▶: the same, as deep (after dark as light) as it must be to be seen at once. */
function signOf(hex, dark) {
  const { l, h, grey, gold, full } = paintOf(hex, dark);
  return oklchToHex(dark ? 0.84 : gold ? 0.66 : grey ? Math.min(0.56, l) : 0.57, full * (dark ? 0.72 : 1), gold ? amber(h, 1.3) : h);
}
/** The colours of that sand from its crest to its foot, at its beginning and at its end: [[r, g, b]…] twice. far: of the dune behind. */
function coloursOf(hex, dark, far = false) {
  const { l, h, grey, gold, full } = paintOf(hex, dark);
  // (All others turn a little to either side along their length.)
  const ends = gold ? [-3, 2] : h >= 125 && h < 200 ? [-8, 16] : [-10, 14];
  const [crest, foot] = dark ? [0.84, gold ? 0.66 : 0.57] : [0.885, gold ? 0.785 : grey ? Math.min(0.68, l + 0.1) : 0.685];
  const shift = far ? (dark ? -0.12 : 0.045) : 0;
  return ends.map((turn) => Array.from({ length: STEPS + 1 }, (_, i) => {
    const t = i / STEPS;
    return rgbOf(oklchToHex(crest + (foot - crest) * t + shift, full * (gold ? 0.74 + 0.3 * t : 0.56 + 0.46 * t), (gold ? amber(h, t) : h) + turn));
  }));
}

/**
 * Draws the sand of a voice into a canvas of w by h px (of the page's): digits, how loud it is along its length ("0473…"); lead, how far from
 * its left end its ▶ stands (it lies low there); hex, whose colour; round, the radius of its corners where nothing else cuts them.
 */
export function drawSand(canvas, digits, { w, h, lead = 0, hex, dark = false, fine = 2, round = 0, heights = null, top = TOP, low = LOW, look = LOOKS[dark ? "dark" : "light"] }) {
  const W = Math.max(1, Math.round(w * fine));
  const H = Math.max(1, Math.round(h * fine));
  canvas.width = W;
  canvas.height = H;
  const pen = canvas.getContext("2d");
  const pic = pen.createImageData(W, H);
  const px = pic.data;
  const tile = grainsOf(Math.round(Math.max(1, look.grain * fine) * 20) / 20);
  const big = grainsOf(Math.round(Math.max(1.3, look.grain * fine * 1.55) * 20) / 20);
  let seed = 0;
  for (const c of String(digits)) seed = (seed * 31 + c.charCodeAt(0)) | 0;
  const dust = look.dust * fine;
  // (Low glass holds too little of it to be grains: there it is mostly the colour itself.)
  const coarse = Math.max(0.45, Math.min(1, (h - 5) / 15));
  const soft = look.soft * coarse;
  const shareAt = Float32Array.from({ length: STEPS + 1 }, (_, i) => 1 - soft * 0.68 * (1 - smooth((i / STEPS) * 1.1)));
  const baseAt = Float32Array.from({ length: STEPS + 1 }, (_, i) => (1 - soft) * 0.46 * (1 - i / STEPS) + 0.08 * soft + 0.62 * smooth(i / STEPS));
  const dustAt = Float32Array.from({ length: Math.ceil(dust) + 2 }, (_, i) => look.loose * Math.max(0, 1 - i / dust) ** 2);
  // (The coarser ones lie about the crest, a little over it and a little into it.)
  const rim = 2.6 * fine;
  for (const far of [true, false]) {
    const high = heights ? heights(W, fine, far) : duneHeights(digits, W, { lead: lead * fine, px: fine, far });
    const [A, B] = coloursOf(hex, dark, far);
    const all = far ? look.far[0] : 1;
    const ox = (seed >>> (far ? 7 : 3)) & 255;
    const oy = (seed >>> (far ? 2 : 11)) & 255;
    const grain = (far ? look.far[1] : 1) * (0.5 + 0.38 * coarse);
    const rough = far ? 0 : look.rough * coarse;
    for (let x = 0; x < W; x++) {
      const s = H * (low - top * high[x]);
      const deep = Math.max(5 * fine, H - s);
      const side = x / W;
      // (Every next tile along it begins elsewhere, so nothing is seen to come again.)
      const along = (x + ox) & (TILE - 1);
      const down = oy + 47 * ((x + ox) >> 7);
      for (let y = Math.max(0, Math.floor(s - dust)); y < H; y++) {
        const over = s - y;
        const k = over > 0 ? 0 : Math.min(STEPS, Math.round((-over / deep) * STEPS));
        const share = over > 0 ? dustAt[over | 0] : shareAt[k];
        const q = ((y + down) & (TILE - 1)) * TILE + along;
        const about = rough && over > -2 * rim && over < rim ? rough * (1 - Math.abs(over + rim / 2) / (rim * 1.5)) : 0;
        const of = about && big.from[q] < about ? big : tile;
        const g = of === big || tile.from[q] < share ? of.body[q] * grain : 0;
        const base = over > 0 ? 0 : baseAt[k] * all;
        const a = base + g * (1 - base);
        if (a < 0.004) continue;
        const l = g ? (of.light[q] - 0.5) * 26 + (of.light[q] > 0.988 ? 42 : 0) : 0;
        const p = (y * W + x) * 4;
        const under = (px[p + 3] / 255) * (1 - a);
        const out = a + under;
        for (let i = 0; i < 3; i++) px[p + i] = ((A[k][i] + (B[k][i] - A[k][i]) * side + l) * a + px[p + i] * under) / out;
        px[p + 3] = out * 255;
      }
    }
  }
  pen.putImageData(pic, 0, 0);
  if (round) {
    pen.globalCompositeOperation = "destination-in";
    pen.beginPath();
    pen.roundRect(0, 0, W, H, round * fine);
    pen.fill();
  }
  return canvas;
}

// ---- In a page -----------------------------------------------------------------------------------------------------------------
// The sand lays itself: whatever gives its glass a size, or another, it is laid for that (the owner, 1 January, of cards that were right only
// once home was drawn anew: "번질적인 코드부터 잘 고치며"). What was laid once is kept, for home is drawn again at every change; the rest is laid
// a few at a time, so that nothing waits for it.

/** A small ▶, its corners round. */
export const GO = "M2.9 1.9 8 5 2.9 8.1Z";
/** The ▶ of a glass `w` by `h` px: how large, and how far from its left end; size 0: no room for it. */
export function goIn(w, h) {
  const size = Math.min(13, h * 0.58);
  return size >= 5.5 && w >= size * 3.2 ? { size, at: Math.min(7, h * 0.26) } : { size: 0, at: 0 };
}

const KEEP = 3e6; // px of laid sand kept, all together
const SLICE = 6; // ms of one frame it may take
const kept = new Map(); // what of → its canvas, the last used last
let keptPx = 0;
const laid = new WeakMap(); // an element → what is laid in it
const here = new Set(); // every glass on a page
const due = new Map(); // an element → what it is to get, in the order they were asked for
let frame = 0;

export const hexOf = (rgb) => "#" + (rgb.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map((v) => Math.round(Number(v) * (rgb.startsWith("color(") ? 255 : 1)).toString(16).padStart(2, "0")).join("");
function picture(key, job) {
  let c = kept.get(key);
  if (c) kept.delete(key);
  else {
    c = drawSand(document.createElement("canvas"), job.digits, job);
    keptPx += c.width * c.height;
    for (const [k, old] of kept) {
      if (keptPx <= KEEP) break;
      keptPx -= old.width * old.height;
      kept.delete(k);
    }
  }
  kept.set(key, c);
  return c;
}
function put(el, { key, job }) {
  const c = picture(key, job);
  if (el.localName === "image") el.setAttribute("href", (c.url ||= c.toDataURL()));
  else {
    el.width = c.width;
    el.height = c.height;
    el.getContext("2d").drawImage(c, 0, 0);
  }
  laid.set(el, { key, w: job.w, h: job.h, of: job.digits + job.hex });
  el.classList.add("laid");
}
function work() {
  frame = 0;
  const end = performance.now() + SLICE;
  for (const [el, what] of due) {
    due.delete(el);
    if (el.isConnected) put(el, what);
    if (performance.now() > end) break;
  }
  if (due.size) frame = requestAnimationFrame(work);
}
/** Lays the sand of `el` (a canvas, or an image of a drawing) for a glass of w by h px. */
function lay(el, w, h, { lead = 0, round = 0 } = {}) {
  if (!(w >= 2 && h >= 2)) return;
  const dark = currentTheme() === "dark";
  const hex = hexOf(getComputedStyle(el).color);
  const fine = Math.min(3, Math.max(1.5, window.devicePixelRatio || 1));
  const job = { digits: el.dataset.wave, w, h, lead, round, hex, dark, fine };
  const key = [job.digits, hex, dark ? 1 : 0, fine, Math.round(w * 2), Math.round(h * 2), Math.round(lead), Math.round(round * 4)].join(" ");
  const had = laid.get(el);
  if (had?.key === key) return void due.delete(el);
  el.closest(".pv-clip, .pv-rec")?.style.setProperty("--go", signOf(hex, dark));
  if (kept.has(key)) {
    due.delete(el);
    return put(el, { key, job });
  }
  // (Under a finger that makes its room larger it is drawn out with it, and laid anew once that rests.)
  clearTimeout(el.rest);
  const near = had && had.of === job.digits + hex && Math.abs(Math.log(w / had.w)) < 0.5 && Math.abs(Math.log(h / had.h)) < 0.5;
  const ask = () => {
    due.set(el, { key, job });
    frame ||= requestAnimationFrame(work);
  };
  if (near) el.rest = setTimeout(ask, 140);
  else ask();
}

const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver((list) => { for (const e of list) fit(e.target); });
function fit(el) {
  if (!el.isConnected) return;
  if (el.localName !== "svg") {
    const [w, h] = [el.offsetWidth, el.offsetHeight];
    const go = goIn(w, h);
    const sign = el.nextElementSibling;
    Object.assign(sign.style, { display: go.size ? "" : "none", width: go.size.toFixed(1) + "px", height: go.size.toFixed(1) + "px", left: go.at.toFixed(1) + "px" });
    return lay(el, w, h, { lead: go.size && go.at + go.size });
  }
  // A drawing seen whole in its box: how large one of its units is.
  const box = el.viewBox.baseVal;
  const px = Math.min(el.clientWidth / box.width, el.clientHeight / box.height);
  for (const one of el.querySelectorAll("image.pv-sand")) lay(one, one.width.baseVal.value * px, one.height.baseVal.value * px, { lead: Number(one.dataset.lead) * px, round: Number(one.dataset.round) * px });
}
/** From now on that glass (a canvas, or a whole drawing with images in it) has its sand whatever size it gets. */
export function watchSand(el) {
  if (here.size > 240) for (const old of here) if (!old.isConnected) { here.delete(old); sizes?.unobserve(old); }
  here.add(el);
  sizes?.observe(el);
  return el;
}
if (typeof document !== "undefined") onThemeChange(() => { for (const el of here) fit(el); });

/** All the glass in something copied has its sand as well (a canvas is copied empty). */
export function watchAll(el) {
  for (const c of el.querySelectorAll("canvas.pv-sand")) watchSand(c);
  for (const s of new Set([...el.querySelectorAll("image.pv-sand")].map((i) => i.closest("svg")))) watchSand(s);
  return el;
}

/** The voice in a glass of its own, and the ▶ it comes out of. digits: how loud it is along its length. */
export function voiceIn(digits) {
  const sand = Object.assign(document.createElement("canvas"), { className: "pv-sand" });
  sand.dataset.wave = digits;
  sand.setAttribute("aria-hidden", "true");
  const box = document.createElement("span");
  box.innerHTML = `<svg class="pv-go" viewBox="0 0 10 10" aria-hidden="true"><path d="${GO}"/></svg>`;
  return [watchSand(sand), box.firstChild];
}
