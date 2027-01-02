// A voice kept in glass as sand: what lies in a recording's rectangle on a room's card. The owner, 1 January: "디자인을 진짜 생모래 갖고… 약간
// 그라데이션인데 모래 같은… 우리의 본질과 브랜딩과 철학과 예쁘고 보기 좋게"; the first thing they ever asked of the look was a grainy gradient. So the
// gradient itself is made of grains: packed and deep at the foot of the glass, fewer and lighter the higher they lie, until single ones are
// left and then clear glass. It lies high where the voice is loud and thin where nobody sings, with a paler dune behind it, as one sees far
// off; its colour turns a little along its length. What keeps it clean ("너무 지저분… 색유리에 모래 같은 느낌으로 조금만"): the grains are round, as
// fine as the screen shows them, of a few clear shades of the singer's own colour, and never mud: yellow deepens to gold, not to olive.

import { hexToOklch, oklchToHex, markTone } from "../core/paint.js";
import { duneOf, fromDigits, markText, secondsOn, dotsOn, numberAt, lengthFits, lengthText } from "../core/voice-shape.js";
import { currentTheme, onThemeChange } from "./theme.js";

/**
 * How every canvas of sand is made: kept in plain memory, so that it is painted into the picture its page is (a board is one picture the graphics card
 * moves by itself, ui/plane.js); otherwise each would be a picture of its own, and a board of recordings, moved, sixty of them at once.
 */
export const FLAT = { willReadFrequently: true };
const TILE = 128; // px of the tile of grains, both ways (a power of two)
const STEPS = 48; // from the crest down to the foot
const PACKS = STEPS * 0.5;
const SIDES = 24; // from its beginning to its end
const LOW = 0.95; // of the glass's height: where the thinnest sand lies
const TOP = 0.86; // how far up from there the loudest goes
/**
 * How it lies on each paper, as the owner mixed it out of four ways (1 January: "H느낌인데. 틀은 그건데 나머지 영문자들의 장점들을 뽑고… 밝은
 * 거에서는 그 주위에 까슬까슬한 느낌도 아주 약간 살려주고… 어두운 거에서는 F의 장점… 포슬포슬한 그런 느낌도 약간… 어둠 모드에서는 난 e가 좀 더 나아. 근데 장점
 * 서로 섞고"). grain: px across (of the page's) · soft: from 0, packed up to its crest, to 1, coming apart toward it · dust: px above the crest
 * where single grains still are, loose: how many of them · rough: coarser grains about the crest, which one could feel · far: the dune
 * behind, how much of it is colour and how much grains.
 */
const LOOKS = {
  light: { grain: 0.62, soft: 0.76, dust: 4.8, loose: 0.34, rough: 0.2, far: [0.5, 0.5], lit: 34 },
  dark: { grain: 0.62, soft: 0.86, dust: 5, loose: 0.3, rough: 0.14, far: [0.5, 0.62], lit: 30 },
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
/**
 * Round grains of that many dots, close together. For each dot of the tile, packed: from what share of sand on its grain is there (8 bits), how light that
 * is (4: the lightest glint), how much of the dot it covers (3).
 */
function grainsOf(wanted) {
  // (A few sizes, a tenth apart, do for all.)
  const size = Math.max(1, 1.1 ** Math.round(Math.log(wanted) / Math.log(1.1)));
  const had = tiles.get(size);
  if (had) return had;
  const made = new Uint16Array(TILE * TILE).fill(255);
  const body = new Float32Array(TILE * TILE);
  const dice = seeded(7);
  const n = Math.round(TILE / (size * 0.86));
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const cx = ((i + 0.5 + (dice() - 0.5) * 0.9) * TILE) / n;
      const cy = ((j + 0.5 + (dice() - 0.5) * 0.9) * TILE) / n;
      const r = (size / 2) * (0.78 + dice() * 0.5);
      const t = Math.min(254, Math.floor(dice() * 255));
      const l = dice();
      const light = l > 0.988 ? 15 : Math.floor(l * 15);
      for (let y = Math.floor(cy - r - 0.5); y <= cy + r + 0.5; y++) {
        for (let x = Math.floor(cx - r - 0.5); x <= cx + r + 0.5; x++) {
          const u = x + 0.5 - cx;
          const v = y + 0.5 - cy;
          const c = Math.min(1, r + 0.5 - Math.sqrt(u * u + v * v));
          const p = (y & (TILE - 1)) * TILE + (x & (TILE - 1));
          // (Where two lie on one dot it is of the one that covers more of it.)
          if (c <= 0 || c <= body[p]) continue;
          body[p] = c;
          made[p] = t | (light << 8) | (Math.min(7, Math.floor(c * 8)) << 12);
        }
      }
    }
  }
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
/** One grain of it by itself, as it falls. */
export function grainColour(hex, dark) {
  const { h, gold, full } = paintOf(hex, dark);
  return oklchToHex(dark ? 0.84 : gold ? 0.78 : 0.72, full * (gold ? 0.9 : 0.8), h);
}
/** The colours of that sand from its crest to its foot, at its beginning and at its end: [[r, g, b] nine times] twice. far: of the dune behind. */
function coloursOf(hex, dark, far = false) {
  const { l, h, grey, gold, full } = paintOf(hex, dark);
  // (All others turn a little to either side along their length.)
  const ends = gold ? [-3, 2] : h >= 125 && h < 200 ? [-8, 16] : [-10, 14];
  const [crest, foot] = dark ? [0.84, gold ? 0.66 : 0.57] : [0.885, gold ? 0.785 : grey ? Math.min(0.68, l + 0.1) : 0.685];
  const shift = far ? (dark ? -0.12 : 0.045) : 0;
  return ends.map((turn) => Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    return rgbOf(oklchToHex(crest + (foot - crest) * t + shift, full * (gold ? 0.74 + 0.3 * t : 0.56 + 0.46 * t), (gold ? amber(h, t) : h) + turn));
  }));
}

const airs = new Map();
/**
 * The same colours for what the sand lies in, [r, g, b] at its beginning and at its end: air, the clear colour its glass and the light in it take; foot, the
 * deepest of the sand; name, for its label: the very colour that person chose, clear. (Mixed of the singer's own colour, which is made to be read as words, glass and air were grey beside the sand: the owner, 1
 * January: "이런 칙칙한 색깔은 좀 이상해보여서".)
 */
export function airOf(hex, dark) {
  const key = hex + (dark ? 1 : 0);
  if (!airs.has(key)) {
    const [A, B] = coloursOf(hex, dark);
    const { h, gold, full } = paintOf(hex, dark);
    airs.set(key, { air: [A[dark ? 7 : 6], B[dark ? 7 : 6]], foot: [A[8], B[8]], name: oklchToHex(dark ? 0.68 : gold ? 0.83 : 0.72, gold ? full * 0.86 : hexToOklch(hex).c, h) });
  }
  return airs.get(key);
}

const tints = new Map();
/** A singer's colours as sand, packed: by how far along it is, how deep it lies, and how light the grain is. */
function coloursAt(hex, dark, behind) {
  const key = hex + (dark ? 1 : 0) + (behind ? 1 : 0);
  const had = tints.get(key);
  if (had) return had;
  const [A, B] = coloursOf(hex, dark, behind);
  const { lit } = LOOKS[dark ? "dark" : "light"];
  const made = new Uint32Array(SIDES * (STEPS + 1) * 16);
  for (let k = 0; k <= STEPS; k++) {
    // (Worked out at a few depths, and even between them.)
    const u = (k / STEPS) * (A.length - 1);
    const i = Math.min(A.length - 2, Math.floor(u));
    const at = (C, c) => C[i][c] + (C[i + 1][c] - C[i][c]) * (u - i);
    const from = [0, 1, 2].map((c) => at(A, c));
    const turn = [0, 1, 2].map((c) => at(B, c) - from[c]);
    for (let s = 0; s < SIDES; s++) {
      const [r, g, b] = from.map((v, c) => v + (turn[c] * (s + 0.5)) / SIDES);
      for (let l = 0; l < 16; l++) {
        const more = l === 15 ? 46 + lit / 2 : (l / 14 - 0.5) * lit;
        made[(s * (STEPS + 1) + k) * 16 + l] = (clamp8(b + more) << 16) | (clamp8(g + more) << 8) | clamp8(r + more);
      }
    }
  }
  if (tints.size > 40) tints.delete(tints.keys().next().value);
  tints.set(key, made);
  return made;
}
const looks = new Map();
const clamp8 = (v) => Math.max(0, Math.min(255, Math.round(v)));
/** All of a dune's sand that is the same at every column, looked up dot by dot: its colours from crest to foot, how much of it there is at each depth. */
function bedOf(hex, dark, h, fine, behind) {
  const key = [hex, dark ? 1 : 0, Math.round(h * 2), fine.toFixed(2), behind ? 1 : 0].join(" ");
  const had = looks.get(key);
  if (had) return had;
  const look = LOOKS[dark ? "dark" : "light"];
  // (Low glass holds too little of it to be grains: there it is mostly the colour itself. Tall glass is the same picture, larger.)
  const coarse = Math.max(0.45, Math.min(1, (h - 5) / 15));
  const large = larger(h);
  const soft = look.soft * coarse;
  const dust = look.dust * fine * large;
  const size = look.grain * fine * (0.9 + 0.1 * large);
  const grain = (behind ? look.far[1] : 1) * (0.5 + 0.38 * coarse);
  const colour = coloursAt(hex, dark, behind);
  const base = Float32Array.from({ length: STEPS + 1 }, (_, i) => ((1 - soft) * 0.46 * (1 - i / STEPS) + 0.08 * soft + 0.62 * smooth(i / STEPS)) * (behind ? look.far[0] : 1));
  const share = Float32Array.from({ length: STEPS + 1 }, (_, i) => 1 - soft * 0.68 * (1 - smooth((i / STEPS) * 1.1)));
  const covers = Array.from({ length: 8 }, (_, c) => ((c + 0.5) / 8) * grain);
  const made = {
    colour, base, share, grain,
    bare: Uint8Array.from(base, (v) => clamp8(v * 255)),
    with: Uint8Array.from({ length: (STEPS + 1) * 8 }, (_, i) => { const b = base[i >> 3]; return clamp8((b + covers[i & 7] * (1 - b)) * 255); }),
    alone: Uint8Array.from(covers, (v) => clamp8(v * 255)),
    part: Uint8Array.from(share, (v) => clamp8(v * 255)),
    dust: Uint8Array.from({ length: Math.ceil(dust) + 1 }, (_, i) => clamp8(look.loose * Math.max(0, 1 - i / dust) ** 2 * 255)),
    rim: 2.6 * fine * large, rough: behind ? 0 : look.rough * coarse * 255,
    tile: grainsOf(size),
    big: grainsOf(Math.max(1.3, size * 1.55)),
  };
  if (looks.size > 60) looks.delete(looks.keys().next().value);
  looks.set(key, made);
  return made;
}

/**
 * One dune of sand, dot by dot: a stretch of a whole that is `whole` columns long, from its column `a` on. high: how high it stands at each column of the
 * stretch (0..1); packed: how closely its sand lies there (0..1); behind: it is the paler one at the back. h: how tall the glass is on the page (px); bed: px of sand there are everywhere (what its
 * marks are seen on); fine: dots to a px of the page; hex: whose colour. { dots, W, H, tops: the row its surface is in, at each column }
 */
export function duneDots(high, { packed = null, behind = false, a = 0, whole = high.length, h, bed = 0, roof = 0, hex, dark = false, fine = 2, seed = 7 }, into = null) {
  const W = Math.max(1, high.length);
  const H = Math.max(1, Math.round(h * fine));
  const px = into || new Uint32Array(W * H);
  const { colour, bare, with: full, alone, part, dust, rim, rough, tile, big } = bedOf(hex, dark, h, fine, behind);
  const reach = dust.length;
  const [low, rise] = standing(h, bed, H, roof);
  const tops = new Float32Array(W); // where its surface is
  const deeps = new Float32Array(W); // steps of its colours to a dot
  const sides = new Int32Array(W); // where its colours begin, by how far along it is
  const packs = new Int32Array(W); // steps closer together it lies: the higher it is heaped up
  const ways = new Int32Array(W); // where each column begins on the tile of grains
  const ox = (seed >>> (behind ? 7 : 3)) & 255;
  const oy = (seed >>> (behind ? 2 : 11)) & 255;
  const MASK = TILE * TILE - 1;
  const loose = 4 * fine;
  let first = H;
  for (let x = 0; x < W; x++) {
    const s = low - rise * high[x];
    tops[x] = s;
    deeps[x] = STEPS / Math.max(5 * fine, H - s);
    packs[x] = packed ? PACKS * packed[x] : 0;
    sides[x] = Math.min(SIDES - 1, Math.floor(((a + x) / whole) * SIDES)) * (STEPS + 1);
    // (Every next tile along it begins elsewhere, so nothing is seen to come again.)
    const at = a + x + ox;
    ways[x] = ((oy + 47 * (at >> 7)) & (TILE - 1)) * TILE + (at & (TILE - 1));
    if (s < first) first = s;
  }
  for (let y = Math.max(0, Math.floor(first - reach)); y < H; y++) {
    const row = y * TILE;
    const line = y * W;
    for (let x = 0; x < W; x++) {
      const over = tops[x] - y;
      if (over >= reach) continue;
      const g = tile[(ways[x] + row) & MASK];
      if (over > 0) {
        if ((g & 255) < dust[over | 0]) px[line + x] = colour[sides[x] * 16 + ((g >> 8) & 15)] | (alone[(g >> 12) & 7] << 24);
        continue;
      }
      let k = (-over * deeps[x]) | 0;
      if (k > STEPS) k = STEPS;
      // (A little under its crest already: that is as loose as ever.)
      let d = k + Math.min(packs[x], (-over * packs[x]) / loose) | 0;
      if (d > STEPS) d = STEPS;
      if (!dark) k = Math.max(k, d);
      px[line + x] = (g & 255) < part[d] ? colour[(sides[x] + k) * 16 + ((g >> 8) & 15)] | (full[d * 8 + ((g >> 12) & 7)] << 24) : colour[(sides[x] + k) * 16 + 7] | (bare[d] << 24);
    }
  }
  // Coarser ones about the crest, a little over it and a little into it.
  if (rough) {
    for (let x = 0; x < W; x++) {
      const s = tops[x];
      for (let y = Math.max(0, Math.ceil(s - rim)); y < Math.min(H, s + 2 * rim); y++) {
        const g = big[(ways[x] + y * TILE) & MASK];
        const over = s - y;
        if ((g & 255) >= rough * (1 - Math.abs(over + rim / 2) / (rim * 1.5))) continue;
        const k = over > 0 ? 0 : Math.min(STEPS, (-over * deeps[x]) | 0);
        px[y * W + x] = colour[(sides[x] + k) * 16 + ((g >> 8) & 15)] | ((over > 0 ? alone[(g >> 12) & 7] : full[k * 8 + ((g >> 12) & 7)]) << 24);
      }
    }
  }
  return { dots: px, W, H, tops };
}
/** What `s` is, lying over `d` (two dots, packed). */
function over(s, d) {
  const as = s >>> 24;
  if (as === 255 || !(d >>> 24)) return s;
  if (!as) return d;
  const left = ((d >>> 24) * (255 - as)) / 255;
  const all = as + left;
  const r = ((s & 255) * as + (d & 255) * left) / all;
  const g = (((s >> 8) & 255) * as + ((d >> 8) & 255) * left) / all;
  const b = (((s >> 16) & 255) * as + ((d >> 16) & 255) * left) / all;
  return ((all << 24) | (b << 16) | (g << 8) | r) >>> 0;
}
/** The dune behind, laid half as fine, put under the one before it (into the latter's dots). */
export function putUnder(near, far) {
  const { dots, W, H } = near;
  for (let y = 0; y < H; y++) {
    const row = Math.min(far.H - 1, y >> 1) * far.W;
    for (let x = 0, i = y * W; x < W; x++, i++) {
      const f = far.dots[row + Math.min(far.W - 1, x >> 1)];
      if (f >>> 24) dots[i] = over(dots[i], f);
    }
  }
}
/** The same laid in a canvas. */
export function layDune(canvas, high, at) {
  canvas.width = Math.max(1, high.length);
  canvas.height = Math.max(1, Math.round(at.h * (at.fine || 2)));
  const pen = canvas.getContext("2d", FLAT);
  const pic = pen.createImageData(canvas.width, canvas.height);
  duneDots(high, at, new Uint32Array(pic.data.buffer));
  pen.putImageData(pic, 0, 0);
  return canvas;
}

/** Both dunes in one canvas (a small glass): the paler one, and the voice's own before it. round: the radius of its corners (px) where nothing else cuts them. */
export function drawSand(canvas, { near, far, round = 0, ...at }) {
  layDune(canvas, far, { ...at, behind: true });
  const pen = canvas.getContext("2d", FLAT);
  pen.drawImage(layDune(document.createElement("canvas"), near, at), 0, 0);
  if (round) {
    pen.globalCompositeOperation = "destination-in";
    pen.beginPath();
    pen.roundRect(0, 0, canvas.width, canvas.height, round * (at.fine || 2));
    pen.fill();
    pen.globalCompositeOperation = "source-over";
  }
  return canvas;
}

/** Where the thinnest sand of a canvas H dots high lies, and how far up from there the loudest goes (dots). Over that are `roof` px of air at the least. */
export function standing(h, bed, H, roof = 0) {
  const low = Math.min(H * LOW, H - (bed * H) / h);
  return [low, Math.max(0, low - Math.max(H * (LOW - TOP), (roof * H) / h))];
}

/** The same dunes without their grains, at once: what stands there until the sand is laid. */
export function drawPlain(canvas, { near, far, h, bed = 0, roof = 0, hex, dark = false, fine = 1 }) {
  const W = (canvas.width = Math.max(1, near.length));
  const H = (canvas.height = Math.max(1, Math.round(h * fine)));
  const pen = canvas.getContext("2d", FLAT);
  const [low, rise] = standing(h, bed, H, roof);
  for (const [behind, high] of [[true, far], [false, near]]) {
    const { colour, base, share, grain } = bedOf(hex, dark, h, fine, behind);
    const fill = pen.createLinearGradient(0, low - rise * 0.8, 0, H);
    for (let i = 0; i <= 8; i++) {
      const k = Math.round((i / 8) * STEPS);
      const c = colour[((SIDES >> 1) * (STEPS + 1) + k) * 16 + 7];
      fill.addColorStop(i / 8, `rgb(${c & 255} ${(c >> 8) & 255} ${(c >> 16) & 255} / ${(base[k] + share[k] * grain * 0.8 * (1 - base[k])).toFixed(3)})`);
    }
    pen.fillStyle = fill;
    pen.beginPath();
    pen.moveTo(0, H);
    for (let x = 0; x < W; x++) pen.lineTo(x + 0.5, low - rise * high[x]);
    pen.lineTo(W, low - rise * high[W - 1]);
    pen.lineTo(W, H);
    pen.fill();
  }
  return canvas;
}

/** How tall its sand must stand (px of the screen) for the glass to wear the numbers of its seconds, and the dots between them (the owner: "특정 작아지면. 이제.. 초만"). */
const NUMBERED = 17;
const DOTTED = 30;
export const isSmall = (h) => h < DOTTED;
/** How large the numbers on its floor are (px of the screen). */
export const floorFont = (h) => (h < DOTTED ? 6.9 : 8.5 * larger(h));
/**
 * px of sand there are where nothing is heard: a dusting on the floor. (There was a bed of it as high as its marks, for those to be seen on; but sand is
 * loudness, from the floor up: the owner, 1 January: "설마 마침표 있고 그런곳은 크기를 나타내는거 아니야??")
 */
export const FLOOR = 1.5;
/** Tall glass is the same picture, a little larger. */
const larger = (h) => Math.max(1, Math.min(1.7, h / 44));

/**
 * The seconds on the glass (the owner, 1 January: "진짜 안에 유리병에 담긴… 그 눈금 같은 하얀… 진짜 그런 시계 등등"): little white dots along its floor, and
 * where a second is, its number, as on a clock ("저거 큰 약간의 선을 걍.. 숫자로 대체할게"; before, a line stood there and its number beside it). In a small
 * glass its numbers only ("특정 작아지면. 이제.. 초만"). hang: where the glass bears a label they hang from its lower edge, a little way down over the sand
 * (2 January: "위에서 그 영역을 침범해보라는거", "여기서 조금만 더 나오고"; lines that grew with it were "너무 길어져"); their numbers stand over that edge where there is room
 * (drawNumbers), and under each of those is a tick, the longest of them: in `dots` it is [where, 2]. seconds, dots: core/voice-shape.js secondsOn, dotsOn; end:
 * { said, at }: in a glass too small for them, how long it is, by itself at its right end; x(at): where a second is, in dots of the canvas; mid(at): where the
 * middle of its number is (numberAt); h: how tall its sand stands on the screen (px); fine: dots to one of those px; wall: how thick the glass is there. How far a number reaches
 * to either side of its second.
 */
export function drawMarks(pen, { seconds, dots = [], end: last = null, x, mid: middle = x, H, h, fine: dpx, wall = 2, hang = false, hex, dark, say = markText }) {
  if (h < NUMBERED) return 0;
  const { h: hue, grey, gold, full } = paintOf(hex, dark);
  const small = h < DOTTED;
  const foot = H - (wall + 0.6) * dpx;
  const fine = dpx * larger(h);
  const end = pen.canvas.width;
  pen.save();
  pen.textBaseline = "alphabetic";
  pen.textAlign = "center";
  pen.font = `800 ${((small ? 6.9 : 8.5) * fine).toFixed(1)}px Pretendard, system-ui, sans-serif`;
  const shown = seconds.map((s) => ({ mid: middle(s), said: say(s) })).filter(({ mid }) => mid > -40 * fine && mid < end + 40 * fine);
  for (const one of shown) one.half = pen.measureText(one.said).width / 2;
  if (last) {
    const half = pen.measureText(last.said).width / 2;
    shown.push({ mid: last.at - half, said: last.said, half });
  }
  // After dark they are white, with a breath of the sand's own deep colour about them; by day of that deep colour, with a breath of light (white ones were
  // hardly to be seen on a floor as pale as the glass).
  const at = gold ? amber(hue, dark ? 1.2 : 1.6) : hue;
  const ink = (a) => dark ? `rgb(255 255 255 / ${a})` : oklchToHex(0.43, full * (grey ? 1 : 0.95), at) + Math.round(a * 255).toString(16).padStart(2, "0");
  pen.shadowColor = dark ? oklchToHex(0.3, full * (grey ? 1 : 0.8), at) + "99" : "rgb(255 255 255 / 0.75)";
  pen.shadowBlur = (dark ? 1.6 : 1.2) * fine;
  for (const [s, half] of dots) {
    const mid = x(s);
    // (None where a number stands.)
    if (mid < -4 * fine || mid > end + 4 * fine || shown.some((w) => Math.abs(mid - w.mid) < w.half + 2 * fine)) continue;
    const tall = (half === 2 ? 4.8 : half ? 3.4 : 2.3) * fine;
    pen.fillStyle = ink(half === 2 ? 0.95 : half ? 0.86 : 0.7);
    pen.beginPath();
    pen.roundRect(mid - 0.5 * fine, hang ? 0 : foot - tall, fine, tall, hang ? [0, 0, fine / 2, fine / 2] : fine / 2);
    pen.fill();
  }
  pen.fillStyle = ink(small ? 0.92 : 0.98);
  // (Hung, a number's top is as near the edge as on the floor its foot is.)
  for (const { mid, said } of shown) pen.fillText(said, mid, hang ? (small ? 6.2 : 7.6) * fine : foot - 0.3 * fine);
  pen.restore();
  return Math.max(0, ...shown.map((w) => w.half));
}

/**
 * How far in from its end (px) something `up` px over the floor of a glass whose lower corners are `round` px round can stand.
 */
export const cornerRoom = (round, up = 2) => (round > up ? round - Math.sqrt(round * round - (round - up) ** 2) : 0);

// ---- On the label ---------------------------------------------------------------------------------------------------------------
// The numbers stand on the lower edge of the label, over the sand, and the ticks hang from that edge into it (the owner, 1 January: "그 숫자랑 막 표시하는 거 위로
// 한번 올려볼래", "이렇게 여기다가 하는걸로"; 2 January: "숫자는 위로 나오게").
/**
 * How large (px of the screen) those numbers are, on a label with `strip` px free at its foot, over sand `h` px tall. 0: there is no room for them over the
 * edge, and they go down among the ticks ("멀리서 봤을때 최적화느낌으로 막 숫자가 잠시 아래 가고 … 그건 좋은데").
 */
export function overFont(h, strip) {
  const font = Math.min(8 * Math.max(1, Math.min(1.6, h / 47)), (strip - 2.4) / 0.74);
  return font > 6.8 ? font : 0;
}
/** px from the edge up to the top of a number of that size. */
export const overTop = (font) => 1.6 + 0.74 * font;
/** A stretch of them, W dots wide; its lower side is the edge. null: none is there. seconds, mid, fine, hex, dark: as drawMarks has them. */
export function drawNumbers(W, { seconds, mid: middle, fine, strip, font, hex, dark }) {
  const wide = 5 * font * fine;
  const near = seconds.map((s) => [middle(s), markText(s)]).filter(([mid]) => mid > -wide && mid < W + wide);
  if (!near.length) return null;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = Math.max(1, Math.round(strip * fine));
  const pen = canvas.getContext("2d", FLAT);
  const foot = canvas.height - 1.6 * fine;
  pen.font = `800 ${(font * fine).toFixed(1)}px Pretendard, system-ui, sans-serif`;
  pen.fillStyle = dark ? "rgb(255 255 255 / 0.95)" : `color-mix(in srgb, ${hex} 95%, transparent)`;
  pen.textAlign = "center";
  for (const [mid, said] of near) pen.fillText(said, mid, foot);
  return { dots: new Uint32Array(pen.getImageData(0, 0, W, canvas.height).data.buffer), W, H: canvas.height };
}

const stamps = new Map();
/** One mark by itself as dots, drawn once for each look: the number `said`, or (said "") a dot, tall or not. */
function stampOf(said, half, { H, h, fine, wall, hang, hex, dark }) {
  const key = [said, +half, hang ? 1 : 0, H, Math.round(h * 2), fine, wall.toFixed(1), hex, dark ? 1 : 0].join(" ");
  const had = stamps.get(key);
  if (had) return had;
  const canvas = document.createElement("canvas");
  canvas.width = 2 * Math.ceil((6 + said.length * 3.5) * fine * larger(h));
  canvas.height = H;
  const pen = canvas.getContext("2d", FLAT);
  const mid = canvas.width / 2;
  const reach = drawMarks(pen, { seconds: said ? [0] : [], dots: said ? [] : [[0, half]], x: () => mid, H, h, fine, wall, hang, hex, dark, say: () => said });
  const rows = Math.min(H, Math.ceil(16 * fine * larger(h)));
  const top = hang ? 0 : H - rows;
  const made = { W: canvas.width, H: rows, top, mid, reach, dots: new Uint32Array(pen.getImageData(0, top, canvas.width, rows).data.buffer) };
  if (stamps.size > 400) stamps.clear();
  stamps.set(key, made);
  return made;
}
/** The seconds on the glass (drawMarks says which), put into the dots of a stretch of its sand. */
export function markDots({ dots, W, H }, { seconds, dots: between = [], x, mid: middle = x, ...look }) {
  if (look.h < NUMBERED) return;
  const at = { H, ...look };
  const put = (s, mid) => {
    const left = Math.round(mid) - s.mid;
    for (let y = 0; y < s.H; y++) {
      for (let u = Math.max(0, -left), e = Math.min(s.W, W - left), i = y * s.W + u, d = (y + s.top) * W + left + u; u < e; u++, i++, d++) if (s.dots[i] >>> 24) dots[d] = over(s.dots[i], dots[d]);
    }
  };
  const far = 60 * look.fine;
  const shown = seconds.map((s) => [middle(s), markText(s)]).filter(([mid]) => mid > -far && mid < W + far).map(([mid, said]) => [mid, stampOf(said, false, at)]);
  const wide = 2 * look.fine * larger(look.h);
  for (const [s, half] of between) {
    const mid = x(s);
    if (mid < -far / 6 || mid > W + far / 6 || shown.some(([m, w]) => Math.abs(mid - m) < w.reach + wide)) continue;
    put(stampOf("", half, at), mid);
  }
  for (const [mid, s] of shown) put(s, mid);
}

// ---- In a page -----------------------------------------------------------------------------------------------------------------
// The sand lays itself: whatever gives its glass a size, or another, it is laid for that (the owner, 1 January, of cards that were right only
// once home was drawn anew: "번질적인 코드부터 잘 고치며"). What was laid once is kept, for home is drawn again at every change; the rest is laid
// a few at a time, so that nothing waits for it.

/** A small ▶, its corners round. */
export const GO = "M2.9 1.9 8 5 2.9 8.1Z";
/** The ▶ of a glass `w` by `h` px: how large, and how far from its left end; size 0: no room for it. */
export function goIn(w, h) {
  // (Less than half of it, however short it is: the owner, 1 January, "이렇게 작은거에서는 세모가 안뜨는 버그".)
  const size = Math.min(13, h * 0.58, w * 0.4);
  return size >= 5 ? { size, at: Math.min(7, h * 0.26, w * 0.12) } : { size: 0, at: 0 };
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
/** A small glass: the voice begins where its ▶ ends (there is only the floor under that one), so all of it is there, from its first moment to its last. */
function sandOf({ digits, sec, w, h, lead, ...job }) {
  const bytes = fromDigits(digits);
  const [W, skip] = [Math.max(1, Math.round(w * job.fine)), Math.round(lead * job.fine)];
  const long = digits.length * 40;
  const dune = (far) => {
    const v = duneOf(bytes, 0, long, W - skip, { h, fine: job.fine, far });
    if (!skip) return v;
    const all = new Float32Array(W);
    all.set(v.subarray(0, W - skip), skip);
    // (It rises out of the floor behind the ▶, as sand does, not out of a wall.)
    const slope = Math.max(2, Math.round(skip * 0.45));
    for (let x = 0; x < skip; x++) all[x] = (v[0] || 0) * smooth((x - skip + slope) / slope) + (far ? 0.03 : 0);
    return all;
  };
  let seed = 7;
  for (const c of digits) seed = (seed * 31 + c.charCodeAt(0)) | 0;
  return { ...job, h, seed, bed: FLOOR, near: dune(false), far: dune(true) };
}
function picture(key, job) {
  let c = kept.get(key);
  if (c) kept.delete(key);
  else {
    c = drawSand(document.createElement("canvas"), sandOf(job));
    const { sec, w, h, lead, fine, hex, dark } = job;
    const [skip, small, font, edge] = [Math.round(lead * fine), isSmall(h), floorFont(h), 3];
    // (So small that no tick has room: no numbers that belong to none, only how long it is, to the tenth.)
    const end = small && lengthFits(sec, w - lead, font, edge) ? { said: lengthText(sec * 1000), at: c.width - edge * fine } : null;
    if (sec) drawMarks(c.getContext("2d", FLAT), { seconds: small ? [] : secondsOn(sec, w - lead, font, edge), dots: small ? [] : dotsOn(sec, w - lead, font, edge), end, x: (at) => skip + (at / sec) * (c.width - skip), mid: (at) => skip + numberAt(at, sec, w - lead, font, edge) * fine, H: c.height, h, fine, wall: 1.25, hex, dark });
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
    el.getContext("2d", FLAT).drawImage(c, 0, 0);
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
  const job = { digits: el.dataset.wave, sec: Number(el.dataset.sec) || 0, w, h, lead, round, hex, dark, fine };
  const key = [job.digits, job.sec, hex, dark ? 1 : 0, fine, Math.round(w * 2), Math.round(h * 2), Math.round(lead), Math.round(round * 4)].join(" ");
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

/** The voice in a small glass of its own, and the ▶ it comes out of. digits: how loud it is along its length; sec: how long it sounds. */
export function voiceIn(digits, sec = 0) {
  const sand = Object.assign(document.createElement("canvas"), { className: "pv-sand" });
  sand.dataset.wave = digits;
  sand.dataset.sec = String(sec || 0);
  sand.setAttribute("aria-hidden", "true");
  const box = document.createElement("span");
  box.innerHTML = `<svg class="pv-go" viewBox="0 0 10 10" aria-hidden="true"><path d="${GO}"/></svg>`;
  return [watchSand(sand), box.firstChild];
}
