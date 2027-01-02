// How a written word (어절) is coloured.
//
// One writer: their colour. Two writers: top and bottom. Three or more: a
// pinwheel. A double tap lets the neighbours' colours seep in, then mixes
// everything into one colour like paint.

import { cmpId } from "./crdt.js";

/** Eight member colours as hue and chroma; lightness comes from the theme. */
export const PALETTE = [
  // Ordered so that the first people to join get colours far apart.
  { key: "coral", h: 25, c: 0.17 },
  { key: "blue", h: 255, c: 0.16 },
  { key: "green", h: 150, c: 0.14 },
  { key: "violet", h: 300, c: 0.17 },
  { key: "orange", h: 55, c: 0.15 },
  { key: "teal", h: 200, c: 0.12 },
  { key: "pink", h: 345, c: 0.17 },
  { key: "olive", h: 100, c: 0.13 },
];

// Must equal --ink and --paper in the stylesheet; a browser scenario checks that they agree.
export const INK = { light: "#1b2030", dark: "#f4f4f7" };
export const PAPER = { light: "#f8fafd", dark: "#0b0b0e" };

// Text lightness per theme, and the range a mixed colour may land in.
const TONE = { light: { l: 0.5, min: 0.4, max: 0.52 }, dark: { l: 0.8, min: 0.76, max: 0.88 } };
// Measured on plain paper. The writing sheet is frosted and lets a little of the
// colour field behind it through, so 4.5:1 on the sheet needs this margin here.
const MIN_CONTRAST = 4.75;

const cache = new Map();

/**
 * The people colour (an index into PALETTE) nearest in hue to a glass colour, among those not
 * taken (else the nearest of all): so my words and recordings come in "my colour". A grey
 * glass, or none, has no preference (null).
 */
export function nearestPeopleColor(hex, taken = new Set()) {
  if (typeof hex !== "string" || !/^#[0-9a-f]{6}$/i.test(hex)) return null;
  const { c, h } = hexToOklch(hex.toLowerCase());
  if (c < 0.05) return null;
  const apart = (a) => { const d = Math.abs(a - h) % 360; return Math.min(d, 360 - d); };
  const order = PALETTE.map((p, i) => [i, apart(p.h)]).sort((p, q) => p[1] - q[1]).map(([i]) => i);
  return order.find((i) => !taken.has(i)) ?? order[0];
}

// Two people's colours this near each other (OKLab, on either paper) could be taken for one another; the palette's eight are all further apart.
const SAME = { light: 0.07, dark: 0.052 };
const labOf = (hex) => {
  const { l, c, h } = hexToOklch(hex);
  return [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
};
/** How far apart two people's colours are as they are seen: below 1 they are as good as the same. */
function gapOf(a, b) {
  return Math.min(...Object.keys(SAME).map((theme) => {
    const [p, q] = [labOf(personColor(a, theme)), labOf(personColor(b, theme))];
    return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / SAME[theme];
  }));
}
export const alikeColors = (a, b) => gapOf(a, b) < 1;

/**
 * The colour one begins with in a room (the owner, 25 December: "우선 자기 색으로… 미리 와 있던 사람이 자기 색이랑 겹치면 자기는 그 방에서 다른
 * 색깔로 처음에는 생성돼… 색은 랜덤이야"). own: my colour ({ color, hex }), or null for none in particular; there: the people already in it.
 * Mine, unless somebody's there is as good as the same; then any of the palette's that is nobody's, those well apart from everybody's
 * first; with all of them somebody's, one made between them. Returns { color, hex, own (whether it is my own) }.
 */
export function beginColor(own, there, random = Math.random) {
  const near = (c) => Math.min(9, ...there.map((p) => gapOf(p, c)));
  if (own && near(own) >= 1) return { color: own.color ?? 0, hex: own.hex ?? null, own: true };
  const any = (list) => list[Math.min(list.length - 1, Math.floor(random() * list.length))];
  const free = PALETTE.map((_, i) => ({ color: i, hex: null })).filter((c) => near(c) >= 1);
  const clear = free.filter((c) => near(c) >= 1.45);
  if (free.length) return { ...any(clear.length ? clear : free), own: false };
  let best = null;
  for (let i = 0; i < 40 && !(best?.far >= 1); i++) {
    const hex = oklchToHex(0.48 + random() * 0.24, 0.07 + random() * 0.12, random() * 360);
    const far = near({ hex });
    if (!best || far > best.far) best = { far, hex };
  }
  return { color: nearestPeopleColor(best.hex) ?? 0, hex: best.hex, own: false };
}

export function memberColor(index, theme) {
  const i = ((index % PALETTE.length) + PALETTE.length) % PALETTE.length;
  const key = theme + i;
  if (!cache.has(key)) cache.set(key, legible(TONE[theme].l, PALETTE[i].c, PALETTE[i].h, theme));
  return cache.get(key);
}

/**
 * A person's colour on a paper: their own colour (hex, roadmap 7) with its hue and strength kept and
 * only its lightness moved as far as the words need to read (4.5:1), else their palette colour. (One as pale as
 * the paper is first the same paint laid on thicker, markTone: only darkened it was mud.)
 */
export function personColor(member, theme) {
  const hex = member?.hex;
  if (typeof hex === "string" && /^#[0-9a-f]{6}$/i.test(hex)) {
    const key = theme + hex.toLowerCase();
    if (!cache.has(key)) {
      const { l, c, h } = hexToOklch(markTone(hex.toLowerCase(), theme));
      cache.set(key, legible(l, c, h, theme));
    }
    return cache.get(key);
  }
  return memberColor(member?.color ?? 0, theme);
}

// ---- colour space ----------------------------------------------------------

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

function hexToRgb(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}

function rgbToHex(rgb) {
  return "#" + rgb.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("");
}

export function hexToOklch(hex) {
  const [r, g, b] = hexToRgb(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const h = (Math.atan2(B, A) * 180) / Math.PI;
  return { l: L, c: Math.hypot(A, B), h: h < 0 ? h + 360 : h };
}

function oklchToRgb(L, c, h) {
  const A = c * Math.cos((h * Math.PI) / 180);
  const B = c * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (rgb) => rgb.every((v) => v >= -0.0005 && v <= 1.0005);

/** Hex for an OKLCH colour; chroma is reduced until it fits sRGB so the hue holds. */
export function oklchToHex(l, c, h) {
  let rgb = oklchToRgb(l, c, h);
  if (!inGamut(rgb)) {
    let lo = 0;
    let hi = c;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklchToRgb(l, mid, h))) lo = mid;
      else hi = mid;
    }
    rgb = oklchToRgb(l, lo, h);
  }
  return rgbToHex(rgb.map(toGamma));
}

function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}


/** 색 원판: hue (degrees), saturation and brightness (0..1) as #rrggbb. */
export function hsvToHex(h, s, v) {
  h = ((h % 360) + 360) % 360;
  const f = (n) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return "#" + [f(5), f(3), f(1)].map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("");
}

/** #rrggbb as { h, s, v } (a grey's hue is 0). */
export function hexToHsv(hex) {
  const n = parseInt(hex.slice(1, 7), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const v = Math.max(r, g, b);
  const d = v - Math.min(r, g, b);
  const s = v ? d / v : 0;
  let h = 0;
  if (d) {
    if (v === r) h = ((g - b) / d) % 6;
    else if (v === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return { h, s, v };
}

/** The last colours chosen (newest first, at most eight, each once); only #rrggbb is kept. */
export function rememberColor(list, color) {
  if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) return list.slice(0, 8);
  const c = color.toLowerCase();
  return [c, ...list.filter((x) => x !== c)].slice(0, 8);
}
/** WCAG contrast ratio between two colours. */
export function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** The colour at this hue and chroma, nudged in lightness until it reads on the theme's paper. */
function legible(l, c, h, theme) {
  const step = theme === "light" ? -0.01 : 0.01;
  let hex = oklchToHex(l, c, h);
  for (let i = 0; i < 100 && contrast(hex, PAPER[theme]) < MIN_CONTRAST; i++) {
    l += step;
    hex = oklchToHex(l, c, h);
  }
  return hex;
}

/**
 * Mixes colours the way paint does: the hue travels the shorter way round the
 * wheel (red + blue → purple, blue + yellow → green) and loses some strength
 * when the colours were far apart.
 */
export function mixColors(hexes, theme) {
  const tone = TONE[theme];
  let acc = hexToOklch(hexes[0]);
  for (let i = 1; i < hexes.length; i++) {
    const next = hexToOklch(hexes[i]);
    const w = 1 / (i + 1);
    const grey = (x) => x.c < 0.02;
    let h;
    let arc = 0;
    if (grey(acc)) h = next.h;
    else if (grey(next)) h = acc.h;
    else {
      let d = next.h - acc.h;
      if (d > 180) d -= 360;
      if (d <= -180) d += 360;
      arc = Math.abs(d);
      h = (acc.h + d * w + 360) % 360;
    }
    const fade = 1 - 0.35 * (arc / 180) ** 2 * 4 * w * (1 - w);
    acc = { l: acc.l + (next.l - acc.l) * w, c: (acc.c + (next.c - acc.c) * w) * fade, h };
  }
  return legible(Math.min(tone.max, Math.max(tone.min, acc.l)), acc.c, acc.h, theme);
}

// ---- words -----------------------------------------------------------------

/**
 * Splits visible chars into words. A word knows who wrote it: `authors` in the
 * order they first wrote (by char id), `top` the one who wrote the most.
 */
export function splitWords(chars) {
  const words = [];
  let line = 0;
  let start = -1;
  const close = (end) => {
    if (start < 0) return;
    const first = new Map();
    const count = new Map();
    for (let i = start; i < end; i++) {
      const { by, id } = chars[i];
      if (!first.has(by) || cmpId(id, first.get(by)) < 0) first.set(by, id);
      count.set(by, (count.get(by) || 0) + 1);
    }
    const authors = [...first.keys()].sort((a, b) => cmpId(first.get(a), first.get(b)));
    let top = authors[0];
    for (const by of authors) if (count.get(by) > count.get(top)) top = by;
    words.push({ start, end, line, anchor: chars[start].id, authors, top });
    start = -1;
  };
  for (let i = 0; i < chars.length; i++) {
    const v = chars[i].v;
    if (/\s/.test(v)) {
      close(i);
      if (v === "\n") line++;
    } else if (start < 0) start = i;
  }
  close(chars.length);
  return words;
}

/**
 * The paint for one word. `left` and `right` are its neighbours on the same
 * line (or null). `o.level` is the word's mix level.
 */
export function paintFor(word, left, right, o) {
  if (!o.colors) return { k: "ink" };
  if (!o.mixing) return { k: "solid", c: o.color(word.top) };
  const cs = word.authors.map(o.color);
  let base;
  if (cs.length === 1) base = { k: "solid", c: cs[0] };
  else if (cs.length === 2) base = { k: "split", top: cs[0], bottom: cs[1] };
  else base = { k: "wheel", cs };
  if (!o.level) return base;

  const l = left ? o.color(left.authors[0]) : null;
  const r = right ? o.color(right.authors[0]) : null;
  if (o.level === 1) return l || r ? { k: "seep", base, l, r } : base;
  const all = [...new Set([...cs, l, r].filter(Boolean))];
  return { k: "solid", c: all.length > 1 ? mixColors(all, o.theme) : all[0] };
}

/**
 * What 섞기 does next to the k-th of `words` (splitWords) at mix `level`: the level it goes to (1 seep,
 * 2 one colour, 0 back to its own) and whether that shows at all. It shows when another person's colour
 * stands next to it on its line (or in it), or when there is a mix to come back from. colourOf(by).
 */
export function mixChoice(words, k, level, colourOf) {
  const next = (level + 1) % 3;
  const w = words[k];
  if (!w) return { next, shows: false };
  if (level) return { next, shows: true };
  const side = [words[k - 1], words[k + 1]].filter((x) => x && x.line === w.line).map((x) => colourOf(x.authors[0]));
  const all = new Set([...w.authors.map(colourOf), ...side]);
  return { next, shows: side.length > 0 && all.size > 1 };
}

const SPLIT_SOFT = 8; // percent of the height over which top blends into bottom
const SEEP_REACH = 46; // percent of the width a neighbour's colour reaches

function background(paint, aspect) {
  if (paint.k === "solid") return `linear-gradient(${paint.c}, ${paint.c})`;
  if (paint.k === "split") {
    const a = 50 - SPLIT_SOFT;
    const b = 50 + SPLIT_SOFT;
    return `linear-gradient(to bottom, ${paint.top} 0%, ${paint.top} ${a}%, ${paint.bottom} ${b}%, ${paint.bottom} 100%)`;
  }
  // Wheel: equal sectors, the first writer centred at 12 o'clock, clockwise.
  // Each colour holds for half its sector and blends into the next.
  // A word is wider than it is tall, and equal angles would leave the top and
  // bottom colours a sliver. The angles are stretched by the word's shape, so
  // that the areas stay as fair as they are on a square.
  const sector = 360 / paint.cs.length;
  const hold = sector / 4;
  const at = (angle) => round(stretch(angle, aspect));
  const stops = [`${paint.cs[0]} 0deg`, `${paint.cs[0]} ${at(hold)}deg`];
  for (let i = 1; i < paint.cs.length; i++) stops.push(`${paint.cs[i]} ${at(i * sector - hold)}deg`, `${paint.cs[i]} ${at(i * sector + hold)}deg`);
  stops.push(`${paint.cs[0]} ${at(360 - hold)}deg`, `${paint.cs[0]} 360deg`);
  return `conic-gradient(from var(--spin, 0deg) at 50% 50%, ${stops.join(", ")})`;
}

/** The angle (clockwise from 12 o'clock) that a square's angle becomes on a box `aspect` times as wide as tall. */
function stretch(angle, aspect) {
  if (aspect === 1 || angle % 90 === 0) return angle;
  const rad = (angle * Math.PI) / 180;
  const out = (Math.atan2(aspect * Math.sin(rad), Math.cos(rad)) * 180) / Math.PI;
  return out < 0 ? out + 360 : out;
}

const round = (n) => Math.round(n * 100) / 100;

/**
 * CSS for a paint: `color` for flat colours, `background` (clipped to the text)
 * for the rest. `aspect` is the word's width divided by its height.
 */
export function paintCss(paint, aspect = 1) {
  if (paint.k === "ink") return {};
  if (paint.k === "solid") return { color: paint.c };
  if (paint.k !== "seep") return { background: background(paint, aspect) };
  const layers = [];
  if (paint.l) layers.push(`linear-gradient(to right, ${paint.l} 0%, ${paint.l}00 ${SEEP_REACH}%)`);
  if (paint.r) layers.push(`linear-gradient(to left, ${paint.r} 0%, ${paint.r}00 ${SEEP_REACH}%)`);
  layers.push(background(paint.base, aspect));
  return { background: layers.join(", ") };
}

/** How far a mark must stand out from its paper to be seen at a glance: as far as the faintest of the app's own colours does (노랑 in 밝게; 남색 in 어둡게, of the greys 흑백). */
const SHOWS = { light: 2.15, dark: 2.5, darkGrey: 1.8 };
const THICKEST = 8;

/**
 * My colour where it has to be seen for itself: a star, a line, a slider, a recording's rectangle (the owner, 31 December, of a very pale blue in
 * 밝게: "옅은색을 하면 이렇게. 별도 그렇고. 막 녹음 직사각형 그리고 등등 다 문제가 생겨"). One that shows on that paper is itself, to the letter. One too
 * pale for white is the same paint laid on thicker: farther from white the way it goes already, so sky blue stays sky blue and no grey; one too
 * dark for black is the same with more light on it. What is glass keeps the colour as it was chosen.
 */
export function markTone(hex, theme) {
  const paper = PAPER[theme];
  const need = theme === "dark" && hexToOklch(hex).c < 0.025 ? SHOWS.darkGrey : SHOWS[theme];
  const enough = (c) => contrast(c, paper) >= need;
  if (enough(hex)) return hex;
  const rgb = hexToRgb(hex);
  const at = (k) => rgb.map((v) => (theme === "light" ? 1 - (1 - v) * k : v * k));
  let tone = hex;
  for (let k = 1.05; k <= THICKEST; k += 0.05) {
    const next = at(k);
    if (next.some((v) => v < 0 || v > 1)) break;
    tone = rgbToHex(next);
    if (enough(tone)) return tone;
  }
  // As thick (as lit) as it goes and still not seen (a yellow, white itself): then deeper (lighter) in its own hue.
  const { l, c, h } = hexToOklch(tone);
  for (let L = l; L >= 0 && L <= 1 && !enough(tone);) tone = oklchToHex((L += theme === "light" ? -0.01 : 0.01), c, h);
  return tone;
}

/**
 * The colours one chosen accent brings: lighter and darker ends for gradients,
 * a second hue to blend into, a version for icons and small text on each
 * paper - in 밝게 nudged only when it would not show, in 어둡게 as light as is read
 * at a glance on black, its hue kept - and the text colour that reads on the
 * accent itself.
 */
export function accentColors(hex) {
  const { l, c, h } = hexToOklch(hex);
  const top = oklchToHex(Math.min(0.92, l + 0.05), c, h);
  const bottom = oklchToHex(Math.max(0.2, l - 0.04), c, h);
  const second = oklchToHex(Math.min(0.9, l + 0.1), c * 0.92, h);
  const mark = { light: markTone(hex, "light"), dark: markTone(hex, "dark") };
  let ink = mark.light;
  const seen = mark.light === hex ? { l, c, h } : hexToOklch(ink);
  for (let i = 0, L = seen.l; i < 40 && (contrast(ink, PAPER.light) < 3 || contrast(ink, PAPER.dark) < 3); i++) {
    L += L > 0.6 ? -0.015 : 0.015;
    ink = oklchToHex(L, seen.c, seen.h);
  }
  let lit = hex;
  for (let i = 0, L = Math.max(l, 0.72), C = c < 0.025 ? c : Math.max(c, 0.1); i < 24 && (i === 0 || contrast(lit, PAPER.dark) < 6); i++, L += 0.015) lit = oklchToHex(Math.min(0.95, L), C, h);
  const white = contrast("#ffffff", hex);
  const onAccent = white >= 4.5 || white >= contrast("#111216", hex) ? "#ffffff" : "#111216";
  return { "--accent": hex, "--glass-tint": hex, "--accent-light": mark.light, "--accent-dark": mark.dark, "--accent-top": top, "--accent-bottom": bottom, "--accent-2": second, "--accent-ink-light": ink, "--accent-ink-dark": lit, "--on-accent": onAccent };
}

/**
 * My colour where it is light (a glow, a drawn line, a bloom through a word), not a surface: the same hue, clear
 * and bright. A dark colour glowing on white is no light but mud (the owner, 24 December, on brown in 밝게:
 * "똥같다고"); brown glows coppery gold, navy a clear blue. Black, white and greys stay what they are.
 */
export function clearTone(hex, theme) {
  const lit = (from) => {
    const { l, c, h } = hexToOklch(from);
    if (c < 0.025) return from;
    const light = theme === "dark" ? Math.min(0.9, Math.max(l, 0.78)) : Math.min(0.78, Math.max(l, 0.7));
    return oklchToHex(light, Math.max(c, 0.135), h);
  };
  const line = lit(hex);
  if (contrast(line, PAPER[theme]) >= 1.8) return line;
  // Too near the paper to be seen at all (a colour that is nearly white, or nearly black).
  const mark = markTone(hex, theme);
  return theme === "light" ? lit(mark) : mark;
}

/**
 * What sounds glows in this: the recording's own colour, lit up. The sample first chosen ("B색이거") was blue,
 * and what made it right was not its hue turned 28 degrees but the same blue at its most vivid; that turn made
 * red a tomato orange and green a glaring cyan (25 December: "빨강은… 너무 오줌똥 토마토 색깔느낌", "초록색 들을때
 * 너무 쨍하고", "파랑색깔과 비슷하게. 잘!! 통일성있게"). So every colour stays itself: the most vivid the screen gives
 * within 9 degrees of it, between lightness .45 and .68 (어둡게 .66 and .84), a little deeper rather than brighter.
 * The owner saw three such ranges side by side and chose this one ("밝기 45~68이 나은것 같다"). It is the sample's
 * own rule, number for number: they notice when the app differs from what they were shown ("원본이랑 다른데").
 */
export function playTone(hex, theme) {
  const key = hex + theme;
  if (playTones.has(key)) return playTones.get(key);
  const { l, c, h } = hexToOklch(hex);
  let tone;
  // Black, white and grey have no hue to light up.
  if (c < 0.025) tone = oklchToHex(theme === "dark" ? Math.max(l, 0.8) : Math.min(l, 0.45), c, h);
  else {
    const [lo, hi] = theme === "dark" ? [0.66, 0.84] : [0.45, 0.68];
    let best = null;
    for (let L = lo; L <= hi + 1e-9; L += 0.01) {
      for (let turn = -9; turn <= 9; turn++) {
        const lit = oklchToHex(L, 0.4, h + turn);
        const score = hexToOklch(lit).c - 0.12 * Math.max(0, L - 0.55) - 0.0008 * Math.abs(turn);
        if (!best || score > best.score) best = { score, lit };
      }
    }
    tone = best.lit;
  }
  playTones.set(key, tone);
  return tone;
}
const playTones = new Map();

/** How light the corners' glass colour is at least in 밝게 (OKLCH lightness). */
export const SKY_LIGHT = 0.9;

/**
 * The glass colour at the corners of the colour fields in 밝게 (theme.css --sky; the owner, 6 December, on
 * 흑백: "왼쪽 위… 글자인 것까지 합쳐지니까 더 지저분해 보임", "다 해결할 수 있는 클래식 버전으로"): my colour
 * mixed into white as before (38% of it, less with 색 세기), but a light, never a cloud — a dark or grey
 * colour made a grey cloud behind the titles. Its lightness is raised toward SKY_LIGHT as far as its hue
 * and colourfulness still fit (a grey reaches it; a vivid red stays a little deeper, still itself).
 * Anything but a #rrggbb colour is the app's own blue.
 */
export function fieldSky(tint, amount = 1) {
  const hex = /^#[0-9a-f]{6}$/i.test(tint || "") ? tint.toLowerCase() : "#2466dc";
  const t = 0.38 * Math.max(0, Math.min(1, Number(amount) || 0));
  const mixed = rgbToHex(hexToRgb(hex).map((v) => v * t + (1 - t)));
  const { l, c, h } = hexToOklch(mixed);
  if (l >= SKY_LIGHT) return mixed;
  if (inGamut(oklchToRgb(SKY_LIGHT, c, h))) return oklchToHex(SKY_LIGHT, c, h);
  let lo = l, hi = SKY_LIGHT;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklchToRgb(mid, c, h))) lo = mid;
    else hi = mid;
  }
  return oklchToHex(lo, c, h);
}

/**
 * 모래 (the owner, 17 November: "색 모래 노이즈 필름", then: "너무 지저분하다… 색유리에 색깔을 모래 같은
 * 느낌으로 조금만", "색 그라데이션 된 부분의 유리 버튼에 색 부분에"): a little sand of my colour for the
 * coloured part of a glass button — fine grains of my colour, fewer of its neighbour, a few bright ones,
 * fading out toward the top (a button's colour sits low in its glass). Drawn to be stretched to a
 * button's height (80 px wide, repeated sideways).
 */
export function filmImage(tint, second, dark = false, strength = 1) {
  const ok = (hex) => /^#[0-9a-f]{6}$/i.test(hex || "");
  const rgb = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3));
  const [r1, g1, b1] = rgb(ok(tint) ? tint : "#8c919c");
  const [r2, g2, b2] = rgb(ok(second) ? second : ok(tint) ? tint : "#8c919c");
  const layer = (seed, freq, [r, g, b], cut, opacity) =>
    `<filter id='f${seed}' x='0' y='0' width='100%' height='100%' color-interpolation-filters='sRGB'>` +
    `<feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='2' seed='${seed}' stitchTiles='stitch'/>` +
    `<feColorMatrix values='0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 4 0 0 0 ${(-4 * cut).toFixed(2)}'/></filter>` +
    `<rect width='160' height='120' filter='url(%23f${seed})' opacity='${(opacity * strength).toFixed(3)}'/>`;
  const svg = "<svg xmlns='http://www.w3.org/2000/svg' width='80' height='60' viewBox='0 0 160 120' preserveAspectRatio='none'>" +
    "<linearGradient id='v' x1='0' y1='0' x2='0' y2='1'><stop offset='0.3' stop-color='white' stop-opacity='0'/><stop offset='1' stop-color='white' stop-opacity='1'/></linearGradient>" +
    "<mask id='m'><rect width='160' height='120' fill='url(%23v)'/></mask><g mask='url(%23m)'>" +
    layer(3, 0.85, [r1, g1, b1], 0.55, dark ? 0.32 : 0.24) +
    layer(11, 0.95, [r2, g2, b2], 0.6, dark ? 0.18 : 0.12) +
    layer(7, 0.9, ["1", "1", "1"], 0.66, dark ? 0.16 : 0.2) +
    "</g></svg>";
  return `url("data:image/svg+xml;utf8,${svg}")`;
}
