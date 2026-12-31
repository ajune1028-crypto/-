// 색모래: sand of my colour that rides on the front of a look as it spreads (ui/spread.js). The owner, 27 December, of the first one, which was a
// picture of sand made larger and larger: "연출은 좋은데 너무 더러워. 너무 입체가 커져 갈수록"; of a clean edge without any: "색모래 느낌 너무 좋은데…
// 더러운것만 해결해주면 됐어"; and of one that was drawn anew at every moment: "너무 끊긴다". What makes sand clean: no grain ever gets larger than it
// is made, each is round, and has one of a few clear shades of my colour (brown is gold sand), never the muddy colour itself. What makes it
// smooth: it is made in a few dozen small pieces beforehand, and each is only pushed outward, which a phone's graphics chip does by itself.

import { hexToOklch, oklchToHex } from "../core/paint.js";

const WIDE = 160; // px of the front that one piece lies along
const DEEP = 78; // px it lies across it
const FRONT = 20; // px from its inner side to the front
const BENT = 380; // px: the round they are cut for
const KINDS = 3;
const FINE = 2; // the picture's own px in one of the screen's
const SHARE = [0.52, 0.76, 0.91, 1]; // of all grains, up to which each shade has them

const canvas = (w, hgt) => Object.assign(document.createElement("canvas"), { width: w, height: hgt });
let shapes = null;
let last = null; // the sand made last, and of what
/** The pieces without their colour: for each kind, one picture of the grains of every shade. Made once, when there is nothing else to do. */
export function readySand() {
  if (shapes) return shapes;
  shapes = Array.from({ length: KINDS }, () => {
    const layers = SHARE.map(() => canvas(WIDE * FINE, DEEP * FINE));
    const pens = layers.map((l) => l.getContext("2d", { willReadFrequently: true }));
    for (const p of pens) p.scale(FINE, FINE);
    for (let i = 0; i < 2900; i++) {
      // Thickest at the front, thinning out behind it within a little, before it farther and farther; its sides run into the next piece's.
      const off = Math.random() < 0.3 ? -(FRONT - 2) * (1 - Math.sqrt(Math.random())) : -Math.log(1 - Math.random() * 0.96) * 15;
      const u = WIDE * (0.5 + (Math.random() + (Math.random() - 0.5) * 0.36 - 0.5) * 0.74);
      const v = FRONT + off - (u - WIDE / 2) ** 2 / (2 * BENT);
      if (v > DEEP - 1.5 || v < 1) continue;
      const which = Math.random();
      const pen = pens[SHARE.findIndex((s) => which <= s)];
      pen.beginPath();
      pen.arc(u, v, 0.5 + Math.random() * 0.45, 0, 7);
      pen.fill();
    }
    return layers;
  });
  return shapes;
}

/** The clear shades of a colour, the most common first. */
export function shadesOf(hex, dark) {
  const { c, h } = hexToOklch(hex);
  const full = c < 0.025 ? c : Math.max(c, 0.12);
  const at = (l, k) => oklchToHex(l, full * k, h);
  return dark ? [at(0.74, 0.9), at(0.85, 0.6), at(0.62, 1), "#ffffff"] : [at(0.85, 0.72), at(0.92, 0.42), at(0.77, 1), "#ffffff"];
}

/**
 * Sand of that colour: a function that gives the pieces, to be put on the page, of a front that sets out at x, y. open: the boxes ({ left, top,
 * right, bottom } from the same corner) where that ground is seen at all: only what comes through one of them is made. `ride` is the name of
 * the movement (wayOf) they go by, `ms` how long it takes; many: how many go round the whole front (enough for how far they are seen).
 */
export function sandOf(hex, dark) {
  if (last?.key === hex + dark) return last.sand;
  const shades = shadesOf(hex, dark);
  const spare = canvas(WIDE * FINE, DEEP * FINE);
  const tint = spare.getContext("2d", { willReadFrequently: true });
  const kinds = readySand().map((layers) => {
    const el = canvas(WIDE * FINE, DEEP * FINE);
    const pen = el.getContext("2d", { willReadFrequently: true });
    layers.forEach((l, i) => {
      tint.globalCompositeOperation = "copy";
      tint.drawImage(l, 0, 0);
      tint.globalCompositeOperation = "source-in";
      tint.fillStyle = shades[i];
      tint.fillRect(0, 0, spare.width, spare.height);
      pen.drawImage(spare, 0, 0);
    });
    // (One picture for all the pieces of a kind: they are many, and each a canvas of its own took longer to make than to go.)
    const one = Object.assign(new Image(WIDE, DEEP), { className: "sand", alt: "", decoding: "sync", src: el.toDataURL() });
    one.decode?.().catch(() => {});
    return one;
  });
  const turned = Math.random() * 6.28;
  const sand = ({ x, y, open, ride, ms, many }) => {
    const out = [];
    for (let i = 0; i < many; i++) {
      const a = turned + (i / many) * 2 * Math.PI;
      const [dx, dy] = [Math.cos(a), Math.sin(a)];
      if (!open.some((b) => comesThrough(x, y, dx, dy, b))) continue;
      const el = kinds[i % KINDS].cloneNode();
      Object.assign(el.style, { left: x - WIDE / 2 + "px", top: y - FRONT + "px", width: WIDE + "px", height: DEEP + "px", transformOrigin: `${WIDE / 2}px ${FRONT}px`, rotate: a - Math.PI / 2 + "rad", animation: `${ride} ${ms}ms linear both` });
      out.push(el);
    }
    return out;
  };
  last = { key: hex + dark, sand };
  return sand;
}
/** Whether what goes from x, y that way comes through the box (or near it). */
function comesThrough(x, y, dx, dy, box) {
  const near = WIDE * 0.4;
  const [a, b] = [span(x, dx, box.left - near, box.right + near), span(y, dy, box.top - 8, box.bottom + 8)];
  return Math.max(a[0], b[0], 0) <= Math.min(a[1], b[1]);
}
const span = (p, d, lo, hi) => (Math.abs(d) < 1e-6 ? (p >= lo && p <= hi ? [-Infinity, Infinity] : [1, 0]) : [(lo - p) / d, (hi - p) / d].sort((m, n) => m - n));

/** The movement of every piece, as a css rule: outward with the front (steps of { far, offset }), finer while the round is small. */
export const wayOf = (name, steps) => `@keyframes ${name} { ${steps.map((s) => `${(s.offset * 100).toFixed(2)}% { transform: translateY(${s.far.toFixed(1)}px) scale(${Math.min(1, 0.2 + s.far / 260).toFixed(3)}); }`).join(" ")} }`;
