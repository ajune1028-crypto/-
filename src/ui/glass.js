// The glass a recording lies in.
//
// A sound is the trembling of the air, and a recording keeps the air of that moment: so it lies in a bottle (the owner, 1 January: "진짜 안에 유리병에
// 담긴…"). Two thin white lines along its top were no glass ("유리병이라고.. 이렇게만 한거 개킹받아"). What makes glass glass is that it has a wall: one sees
// more of its colour where one looks through more of it, its round edge gathers the light of the window about the corner it comes from, and what goes
// through lies as colour on the wall across and along the floor. That is worked out here dot by dot, for a wall of a given thickness in the singer's
// colour, and worn as the image of a border: its corners stay as they are and its sides are drawn out, however long the recording is.

const SHADE = 7; // px of the air inside that lie in the shade of the wall
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const smooth = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };

/** How thick its wall is (px), the same all round, in a rectangle that tall: a small one is the same seen from further off. */
export const wallOf = (tall) => 4.6 * Math.max(0.3, Math.min(1, tall / 84)) ** 0.85;

const kept = new Map();
/** That glass, of a colour [r, g, b] at its left and one at its right, for a rectangle of w by h px with corners of `round` px: the image of its border. */
function glassOf(tint, dark, w, h, round, fine) {
  const wide = w >= 142;
  const tall = Math.max(4, Math.min(30, Math.floor(h / 2) - 1));
  const [left, right] = wide ? [74, 64] : [1, 1].map(() => Math.max(4, Math.min(30, Math.floor(w / 2) - 1)));
  const t = wallOf(h);
  const r = Math.min(round, tall, left);
  const key = [tint.flat().map(Math.round).join("."), dark ? 1 : 0, left, right, tall, r.toFixed(1), t.toFixed(1), fine].join(" ");
  const had = kept.get(key);
  if (had) return had;
  const [W, H] = [Math.round((left + right + 2) * fine), Math.round((tall * 2 + 2) * fine)];
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [W, H];
  const pen = canvas.getContext("2d");
  const pic = pen.createImageData(W, H);
  const white = [255, 255, 255];
  const shade = [0, 0, 0];
  // (Its colour turns with that of the sand, from one side to the other.)
  const looks = Array.from({ length: W }, (_, x) => {
    const c = mix(tint[0], tint[1], x / Math.max(1, W - 1));
    return dark ? { body: c, caught: c, edgy: mix(c, white, 0.16), light: mix(white, c, 0.3) } : { body: c, caught: mix(c, white, 0.5), edgy: mix(c, [0, 0, 30], 0.06), light: white };
  });
  const reach = wide ? 46 : 20;
  const size = [W / fine, H / fine];
  let a = 0;
  let [R, G, B] = [0, 0, 0];
  const lay = (k, al) => {
    if (al < 0.004) return;
    const all = al + a * (1 - al);
    const s = al / all;
    R += (k[0] - R) * s;
    G += (k[1] - G) * s;
    B += (k[2] - B) * s;
    a = all;
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const px = (x + 0.5) / fine;
      const py = (y + 0.5) / fine;
      // How deep in from its outer edge, and which way is out.
      const sx = px < size[0] / 2 ? -1 : 1;
      const sy = py < size[1] / 2 ? -1 : 1;
      const qx = r - Math.min(px, size[0] - px);
      const qy = r - Math.min(py, size[1] - py);
      let [d, gx, gy] = [0, 0, 0];
      if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy) || 1e-6; d = r - l; gx = (sx * qx) / l; gy = (sy * qy) / l; }
      else if (qx > qy) { d = r - qx; gx = sx; } else { d = r - qy; gy = sy; }
      if (d < -0.5 / fine) continue;
      a = R = G = B = 0;
      if (d <= t) {
        const u = d / t;
        const s = 2 * u - 1; // from its outer edge (-1) to its inner one (1)
        const nz = Math.cos(s * 1.44);
        const n = -Math.sin(s * 1.44);
        const inner = s > 0 ? 0.45 : 1;
        // What one sees in it at that slope: along its own way out (ro), and toward one (rz).
        const ro = 2 * nz * n;
        const rz = 2 * nz * nz - 1;
        const seen = (o, z, k) => Math.max(0, ro * o + rz * z) ** k;
        const { body, caught, edgy } = looks[x];
        lay(body, (dark ? 0.1 : 0.13) + (dark ? 0.13 : 0.3) * Math.abs(s) ** 2.4 * inner);
        lay(edgy, (1 - nz) ** 2.6 * (s > 0 ? 0.3 : 1) * (dark ? 0.3 : 0.6));
        // What came through lies along the floor, softly.
        if (gy > 0) lay(caught, smooth(gy * 1.2) * Math.exp(-(((u - 0.56) / 0.36) ** 2)) * (dark ? 0.26 : 0.62));
        const sky = (gy < 0 ? 0.5 : 0.24) * seen(0.62, 0.78, 3) * (dark ? 0.13 : 0.5);
        lay(white, sky);
      } else if (d < t + SHADE) {
        const k = 1 - (d - t) / SHADE;
        lay(shade, (dark ? 0.2 : 0.03) * k * k * (gy < 0 ? 1 : gy > 0.5 ? 0.25 : 0.7));
      }
      // The window's light about the corner it comes from, and what of it reaches the one across. Light has no edge: it lies over the wall and a little
      // way into the air, and is gone before one sees where (a thin white line along the wall was no light: "하이라이트 너무 강하고.. 빛같이 안보여").
      const glow = Math.exp(-((px / (reach * 0.72)) ** 2) - (py / 17) ** 2);
      const back = Math.exp(-(((size[0] - px) / (reach * 0.6)) ** 2) - ((size[1] - py) / 15) ** 2);
      const on = d <= t ? 0.55 + 0.45 * Math.exp(-(((d / t - 0.42) / 0.34) ** 2)) : 0.55 * Math.exp(-(d - t) / 9);
      lay(looks[x].light, on * (glow * (dark ? 0.46 : 0.9) + back * (dark ? 0.24 : 0.55)));
      const i = (y * W + x) * 4;
      pic.data[i] = R;
      pic.data[i + 1] = G;
      pic.data[i + 2] = B;
      pic.data[i + 3] = a * Math.min(1, d * fine + 0.5) * 255;
    }
  }
  pen.putImageData(pic, 0, 0);
  const px = (v) => v + "px";
  const made = `url("${canvas.toDataURL()}") ${[tall, right, tall, left].map((v) => Math.round(v * fine)).join(" ")} / ${[tall, right, tall, left].map(px).join(" ")} stretch`;
  if (kept.size > 80) kept.delete(kept.keys().next().value);
  kept.set(key, made);
  return made;
}

/** Puts that glass on `el` (a .glass over a rectangle of w by h px), where it is not on it already. */
export function wearGlass(el, { tint, dark, w, h, round }) {
  const image = glassOf(tint, dark, w, h, round, Math.min(3, Math.max(2, Math.ceil(window.devicePixelRatio || 1))));
  if (el.wears === image) return;
  el.wears = image;
  el.style.borderImage = image;
}
