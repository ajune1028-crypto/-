// A bead: which turn a recording has, and how much of it has been heard (the owner, 2 January, with rings round the numbers on the dotted ways: "이런거에서 원같은것 도
// 있어야할것 같아 우리의 … 노래직사각형 느낌으로다가", "질감이나 텍스처나 막 그런 거 우리 왜 했는지 그런 것도").
//
// A recording is sand in a bottle, and the dots between two of them are grains on their way from the one to the next. Where the way has its number there is a
// small round glass, the narrow place of an hourglass; and the card the way begins at wears the same one: a number is one thing, in one colour, wherever it stands.
// Sand in it says that it is heard: it fills as its recording plays, and is full when that has been heard. At rest there is none, only its colour shining through the
// foot of the glass ("원래는 안에가 좀 비어있고 색깔 구별가능에 숫자 잘 보이고"; "아래에 모래가 있는게 아니라 색이 좀 비친 그런 느낌으로").
//
// Its sand is made once, for all of them ("이걸 계산하고 막 색만 바꾸고 뭐 글자 바꾸고… 렉안걸리게"): one picture of where sand lies, with its loose surface, and one of its
// lighter and darker grains. Each bead has its own colour and number, and its sand rises by the first picture being moved (theme.css, .bead). Nothing is drawn while it plays.

import { h } from "./dom.js";
import { drawSand } from "./voice-sand.js";
import { hexToOklch, personColor } from "../core/paint.js";

const FINE = 4; // dots to a px of a bead as it is mostly seen
const SIZE = 30 * FINE;
/** How far above the sand that lies close its loose grains go, of the bead's size; and how tall the picture is, that the sand covers the whole of it. (theme.css counts with both.) */
const LOOSE = 0.5;
const TALL = 1.6;

const url = (canvas) => `url(${canvas.toDataURL()})`;
let made = false;
/** The two pictures of its sand, for all beads there are and will be. */
function makeSand() {
  if (made) return;
  made = true;
  const canvas = (tall) => Object.assign(document.createElement("canvas"), { width: SIZE, height: Math.round(tall) });
  const sand = (near, far, tall = 1) => {
    const c = document.createElement("canvas");
    const row = (f) => Float32Array.from({ length: SIZE }, (_, x) => f(Math.cos(((x / (SIZE - 1)) * 2 - 1) * Math.PI * 0.5)));
    drawSand(c, { near: row(near), far: row(far), h: (SIZE / FINE) * tall, bed: 0, hex: "#5f86c4", dark: true, fine: FINE, seed: 11 });
    return c.getContext("2d").getImageData(0, 0, SIZE, c.height);
  };
  // Where sand lies: a heap with its loose grains over it, and from where no air is left between them all of it.
  const heap = sand((up) => 0.3 + 0.13 * up, (up) => 0.34 + 0.2 * up);
  const edge = canvas(SIZE * TALL);
  const pen = edge.getContext("2d");
  const out = pen.createImageData(SIZE, edge.height);
  const from = Math.round(heap.height * 0.42); // (its loose grains begin there, and all of it is close half a bead lower)
  for (let y = 0; y < edge.height; y++) for (let x = 0; x < SIZE; x++) {
    const a = y + from < heap.height ? heap.data[((y + from) * SIZE + x) * 4 + 3] : 255;
    out.data[(y * SIZE + x) * 4 + 3] = Math.min(255, a * 1.15 + Math.max(0, (y / SIZE - LOOSE * 0.6) * 900));
  }
  pen.putImageData(out, 0, 0);
  // Its grains: how much lighter or darker than the rest each one is, in white and black, to lie over any colour.
  const deep = sand(() => 1, () => 1, 1.6);
  const grains = canvas(SIZE);
  const dot = grains.getContext("2d");
  const lit = dot.createImageData(SIZE, SIZE);
  const light = (i) => 0.3 * deep.data[i] + 0.6 * deep.data[i + 1] + 0.1 * deep.data[i + 2];
  for (let y = 0; y < SIZE; y++) {
    const at = (deep.height - SIZE + y) * SIZE;
    let mean = 0;
    for (let x = 0; x < SIZE; x++) mean += light((at + x) * 4) / SIZE;
    for (let x = 0; x < SIZE; x++) {
      const more = light((at + x) * 4) - mean;
      const i = (y * SIZE + x) * 4;
      lit.data[i] = lit.data[i + 1] = lit.data[i + 2] = more > 0 ? 255 : 0;
      lit.data[i + 3] = Math.min(255, (more > 0 ? more / (255 - mean) : -more / mean) * 255 * 1.25);
    }
  }
  dot.putImageData(lit, 0, 0);
  document.head.append(h("style", { id: "bead-sand", text: `.bead.sandy > i { background-image: ${url(grains)}, var(--bead-sand); -webkit-mask-image: ${url(edge)}; mask-image: ${url(edge)}; }` }));
}

const inks = new Map();
/** What its number is written in: over the glass, over its sand (white; on pale sand dark), and what lies round it there. */
function inkOf(hex, dark) {
  const key = hex + dark;
  if (!inks.has(key)) {
    const deep = personColor({ hex }, "light");
    const { l, c } = hexToOklch(hex);
    const pale = l > 0.74 && c < 0.135;
    inks.set(key, [dark ? "#fff" : deep, pale ? `color-mix(in srgb, ${deep} 45%, #14161c)` : "#fff", pale ? "#ffffff" : deep]);
  }
  return inks.get(key);
}

/** One that says n (nothing: only its colour). It takes the place of `el`'s inside, or is made. */
export function bead(n, { cls = "", ...more } = {}) {
  return h("span", { class: ("bead " + cls).trim(), ...more }, h("i", { "aria-hidden": "true" }), h("b", { data: { n: String(n ?? "") }, text: String(n ?? "") }));
}
/** Its number and colour as they are now (nothing is touched that stays the same). */
export function wearBead(el, { n, hex, dark }) {
  const says = el.lastChild;
  if (n !== undefined && says.textContent !== String(n)) says.textContent = says.dataset.n = String(n);
  el.classList.toggle("two", says.textContent.length > 1);
  const key = hex + dark;
  if (el.dataset.of === key) return;
  el.dataset.of = key;
  const [ink, wet, round] = inkOf(hex, dark);
  for (const [k, v] of [["--bc", hex], ["--bi", ink], ["--bw", wet], ["--br", round]]) el.style.setProperty(k, v);
}
/** How much of its recording has been heard: 0 (no sand) to 1. */
export function fillBead(el, much) {
  const to = Math.round(Math.min(1, Math.max(0, much)) * 40) / 40;
  if ((el.fill || 0) === to) return;
  if (to) makeSand();
  el.fill = to;
  el.classList.toggle("sandy", to > 0);
  el.classList.toggle("filling", to > 0 && to < 1);
  el.style.setProperty("--fill", String(to));
}
