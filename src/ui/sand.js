// 색모래: sand of my colour that rides on the front of a look as it spreads (ui/spread.js). The owner, 27 December, of the first one, which was a
// picture of sand made larger and larger: "연출은 좋은데 너무 더러워. 너무 입체가 커져 갈수록"; and of a clean edge without any: "색모래 느낌 너무
// 좋은데… 더러운것만 해결해주면 됐어". What makes sand clean: every grain stays as fine as it is however far it has come, is round, and has one of a
// few clear shades of my colour (brown is gold sand), never the muddy colour itself.

import { hexToOklch, oklchToHex } from "../core/paint.js";

const WIDE = 120; // px of the front that one patch of sand lies along
const DEEP = 96; // px it lies across it
const FRONT = 24; // px from its inner side to the front
const PATCHES = 3;
const PLACES = 64; // round the whole front
const FINE = 2; // the picture's own px in one of the screen's
const SHARE = [0.52, 0.76, 0.91, 1]; // of all grains, up to which each shade has them

const canvas = (w, hgt) => Object.assign(document.createElement("canvas"), { width: w, height: hgt });
let shapes = null;
/** The patches without their colour: for each, one picture of the grains of every shade. Made once, when there is nothing else to do. */
export function readySand() {
  if (shapes) return shapes;
  shapes = Array.from({ length: PATCHES }, () => {
    const layers = SHARE.map(() => canvas(WIDE * FINE, DEEP * FINE));
    const pens = layers.map((l) => l.getContext("2d"));
    for (const p of pens) p.scale(FINE, FINE);
    for (let i = 0; i < 2600; i++) {
      // Thickest at the front, thinning out behind it within a little, before it farther and farther; its sides run into the next patch's.
      const off = Math.random() < 0.3 ? -(FRONT - 2) * (1 - Math.sqrt(Math.random())) : -Math.log(1 - Math.random() * 0.96) * 17;
      const v = FRONT + off;
      const u = WIDE * (0.5 + (Math.random() + Math.random() - 1) * 0.5);
      if (v > DEEP - 2) continue;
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

/** Sand of that colour: draw(pen, { x, y, far, width, height, k }) puts it round a front `far` px from x, y (k: the picture's px in one). */
export function sandOf(hex, dark) {
  const shades = shadesOf(hex, dark);
  const spare = canvas(WIDE * FINE, DEEP * FINE);
  const tint = spare.getContext("2d");
  const patches = readySand().map((layers) => {
    const el = canvas(WIDE * FINE, DEEP * FINE);
    const pen = el.getContext("2d");
    layers.forEach((l, i) => {
      tint.globalCompositeOperation = "copy";
      tint.drawImage(l, 0, 0);
      tint.globalCompositeOperation = "source-in";
      tint.fillStyle = shades[i];
      tint.fillRect(0, 0, spare.width, spare.height);
      pen.drawImage(spare, 0, 0);
    });
    return el;
  });
  const [p, q] = [Math.random() * 6.28, Math.random() * 6.28];
  // The places round it are taken in such an order that those taken are always spread evenly.
  const places = Array.from({ length: PLACES }, (_, i) => {
    let turn = 0;
    for (let b = 1, j = i; b < PLACES; b *= 2, j >>= 1) turn = turn * 2 + (j & 1);
    const a = ((turn + 0.5) / PLACES) * 2 * Math.PI;
    return { a, wave: 7 * Math.sin(3 * a + p) + 4 * Math.sin(8 * a + q), of: i % PATCHES };
  });
  return {
    draw(pen, { x, y, far, width, height, k }) {
      const size = Math.min(1, 0.42 + far / 240);
      const taken = Math.min(PLACES, Math.max(6, (2 * Math.PI * far) / (WIDE * 0.5 * size)));
      const reach = WIDE * size;
      for (let i = 0; i < taken; i++) {
        const { a, wave, of } = places[i];
        const r = far + wave * Math.min(1, far / 220);
        const [cx, cy] = [x + Math.cos(a) * r, y + Math.sin(a) * r];
        if (cx < -reach || cy < -reach || cx > width + reach || cy > height + reach) continue;
        const [cos, sin] = [Math.sin(a), -Math.cos(a)]; // (its outer side away from the middle)
        pen.setTransform(k * cos, k * sin, -k * sin, k * cos, k * cx, k * cy);
        pen.globalAlpha = Math.min(1, taken - i);
        pen.drawImage(patches[of], (-WIDE / 2) * size, -FRONT * size, WIDE * size, DEEP * size);
      }
      pen.globalAlpha = 1;
    },
  };
}
