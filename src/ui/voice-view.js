// A recording's voice as it lies in its rectangle in a room: sand in glass, marked off in seconds (voice-sand.js says how it looks). One element for the
// song room, the board, 노래 잇기, 비서 and every list, however long the recording is and however large the board stands:
//
//   - it is laid for the dots of the screen it is on, in pieces, and only those that are seen (an hour of song is a hundred thousand px wide); each is an
//     image, so that it is part of the picture it lies on and nothing that is moved by itself (picture.js);
//   - it is never missing: the same dunes stand there at once, plain, and the sand comes over them a few ms at a time; made wider or narrower it is
//     drawn out as it is, and laid anew once the fingers rest (the owner, 1 January: "막 축소해서 보면.. 로딩이 안되어있는게 너무 많아보야서");
//   - as it plays (`heard`), only the desert behind it wakes (voice-desert.js); as it is being sung it grows at its end (`grow`).

import { h } from "./dom.js";
import { currentTheme, onThemeChange } from "./theme.js";
import { duneOf, secondsOn, dotsOn, reachOf, PER_SECOND } from "../core/voice-shape.js";
import { duneDots, putUnder, markDots, drawPlain, standing, bedFor, hexOf, grainColour, isSmall, FLAT } from "./voice-sand.js";
import { Desert } from "./voice-desert.js";
import { pictureOf, canvasOf } from "./picture.js";

const PIECE = 192; // px of the screen a piece is wide
const MANY = 240; // pieces at the most; a longer one has wider ones
const REST_MS = 140;
const SLICE = 7; // ms of one frame
const BUDGET = 7e6; // dots laid, all together, before those out of sight are let go
const PLAIN = 1024; // dots across of what stands there at first
const ROUND = 40; // px beyond the screen the desert is drawn as well
const COARSE = 1 / 2; // dots of the dune behind to one of the voice's own (it is further off)

const here = new Set(); // every voice on a page
const due = []; // pieces to lay, in their order
let frame = 0;
let laidDots = 0;
const laid = new Set(); // pieces that hold sand, the oldest first

function work() {
  frame = 0;
  const end = performance.now() + SLICE;
  while (due.length) {
    const piece = due.shift();
    if (piece.seen && !piece.pic && piece.box.voice.el.isConnected && !piece.box.gone) piece.box.voice.lay(piece);
    else piece.asked = false;
    if (performance.now() > end) break;
  }
  if (due.length) frame = requestAnimationFrame(work);
  else if (laidDots > BUDGET) for (const p of laid) { if (laidDots <= BUDGET) break; if (!p.seen || !p.box.voice.el.isConnected) p.box.voice.drop(p); }
}
const ask = (piece) => {
  if (piece.asked || piece.pic) return;
  piece.asked = true;
  due.push(piece);
  frame ||= requestAnimationFrame(work);
};

const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver((list) => fitAll(list.map((e) => e.target.voice)));
// (Beyond the edge a little is laid as well, so that it is there when it comes in.)
const sight = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((list) => {
  const boxes = new Set();
  for (const { target, isIntersecting } of list) {
    const piece = target.piece;
    piece.seen = isIntersecting;
    boxes.add(piece.box);
    if (isIntersecting) ask(piece);
  }
  for (const box of boxes) { box.looked = true; box.voice.settle(box); }
}, { rootMargin: "200px 320px", scrollMargin: "0px 320px" });

/** All read first and written after: a board of them is measured once. */
function fitAll(voices, now = false) {
  const all = voices.filter((v) => v?.el.isConnected).map((v) => [v, v.measure()]);
  for (const [v, size] of all) if (size) v.fit(size, now);
}
/** What lies in `root` has come to stand larger or smaller without its own size changing (a board's zoom): laid for that. */
export function voicesRescaled(root) {
  for (const v of here) if (!v.el.isConnected) here.delete(v);
  fitAll([...here].filter((v) => root.contains(v.el)), true);
}
if (typeof document !== "undefined") onThemeChange(() => fitAll([...here], true));

let sheet = null; // a canvas that is used again and again and never shown

class Voice {
  constructor(el, { bytes, from, to, speed, told }) {
    Object.assign(this, { el, bytes, from, to, speed, told, box: null, next: null, stood: "", rest: 0, p: 0, play: "", desert: null, seen: null, tick: 0 });
    this.inside = el.firstChild;
    this.seed = bytes.length * 7919 + (bytes[bytes.length >> 1] || 0) * 31 + (bytes[bytes.length >> 2] || 0);
  }

  /** px of sand there are everywhere (its seconds are seen on it, where it wears them). */
  bed(box) {
    return this.told ? 0 : bedFor(box.high);
  }

  /** How it stands on the screen now; null where it is not seen at all. */
  measure() {
    const { el } = this;
    const [w, tall] = [el.offsetWidth, el.offsetHeight];
    if (!w || !tall) return null;
    const k = el.getBoundingClientRect().width / w || 1;
    return { w, tall, k, hex: hexOf(getComputedStyle(el).color), dark: currentTheme() === "dark" };
  }

  fit(size, now = false) {
    const { w, tall, k, hex, dark } = size;
    const high = tall * k;
    // (Very large, its grains may be a little coarser than the screen's dots: nobody can tell, and there are four times fewer.)
    const fine = Math.max(1, Math.min(high > 110 ? 2 : 3, window.devicePixelRatio || 1));
    const cols = Math.max(1, Math.round(w * k * fine));
    const key = [cols, Math.round(high * fine), hex, dark ? 1 : 0, this.bytes.length, this.from, this.to].join(" ");
    clearTimeout(this.rest);
    if ((this.next || this.box)?.key === key) return;
    const geo = { key, cols, fine, high, hex, dark, k, wall: 2 * k, px: w * k };
    if (!this.box) return this.begin(geo);
    if (now) this.begin(geo);
    else this.rest = setTimeout(() => { const s = this.el.isConnected && this.measure(); if (s) this.fit(s, true); }, REST_MS);
  }

  /** What stands there until the sand is laid: the same dunes without their grains. Each piece shows its own part of this one picture. */
  stand(geo) {
    const of = geo.hex + geo.dark;
    if (this.stood === of) return;
    this.stood = of;
    const W = Math.max(1, Math.min(PLAIN, Math.round(geo.px)));
    const tall = Math.max(2, Math.min(40, geo.high));
    const at = { h: tall, fine: tall / geo.high };
    sheet ||= document.createElement("canvas");
    drawPlain(sheet, { near: duneOf(this.bytes, this.from, this.to, W, at), far: duneOf(this.bytes, this.from, this.to, W, { ...at, far: true }), h: tall, bed: this.bed(geo) * (tall / geo.high), hex: geo.hex, dark: geo.dark });
    this.inside.style.setProperty("--plain", `url("${sheet.toDataURL()}")`);
  }

  begin(geo) {
    this.next?.end();
    const el = h("span", { class: "voice-lay" });
    const wide = Math.round(PIECE * geo.fine * 2 ** Math.max(0, Math.ceil(Math.log2(geo.px / PIECE / MANY))));
    const n = Math.ceil(geo.cols / wide);
    const box = { ...geo, voice: this, el, n, wide, looked: false, gone: false, pieces: [], end: () => { box.gone = true; for (const p of box.pieces) { sight?.unobserve(p.el); this.drop(p); } el.remove(); } };
    for (let i = 0; i < n; i++) {
      const [a, z] = [i * wide, Math.min(geo.cols, (i + 1) * wide)];
      const spot = h("i", { style: { left: (a / geo.cols) * 100 + "%", width: ((z - a) / geo.cols) * 100 + "%", backgroundSize: (geo.cols / (z - a)) * 100 + "% 100%", backgroundPosition: (n > 1 ? (a / (geo.cols - (z - a))) * 100 : 0) + "% 0" } });
      const piece = { box, i, a, z, el: spot, pic: null, near: null, back: null, seen: !sight, asked: false };
      spot.piece = piece;
      box.pieces.push(piece);
      el.append(spot);
    }
    this.next = box;
    // (The first of all stands plain at once; another only takes the place of the one that stands there when its sand is laid.)
    if (!this.box) { this.stand(geo); el.classList.add("on"); }
    this.inside.append(el);
    for (const p of box.pieces) sight ? sight.observe(p.el) : ask(p);
  }

  /** One of its two dunes over the columns of a piece, dot by dot. */
  dune(piece, far) {
    const { box, a, z } = piece;
    const k = far ? COARSE : 1;
    const whole = Math.max(1, Math.round(box.cols * k));
    const from = Math.round(a * k);
    const to = Math.max(from + 1, Math.round(z * k));
    const at = { h: box.high, fine: box.fine * k, a: from };
    return { from, ...duneDots(duneOf(this.bytes, this.from, this.to, whole, { ...at, z: to, far }), { ...at, whole, behind: far, bed: this.bed(box), hex: box.hex, dark: box.dark, seed: this.seed }) };
  }

  /** A piece as it lies: the dune behind, the voice's own before it, and its seconds, as one image. */
  async lay(piece) {
    const { box } = piece;
    const near = this.dune(piece, false);
    putUnder(near, this.dune(piece, true));
    this.mark(piece, near);
    const pic = await pictureOf(near.dots, near.W, near.H);
    piece.asked = false;
    if (box.gone || piece.pic) return;
    piece.pic = pic;
    piece.dots = near.dots.length;
    pic.className = "voice-pic";
    if (piece.near) pic.style.visibility = "hidden";
    piece.el.insertBefore(pic, piece.el.firstChild);
    piece.el.classList.add("laid");
    laid.add(piece);
    laidDots += piece.dots;
    this.settle(box);
  }

  mark(piece, dune) {
    if (this.told) return;
    const { box } = piece;
    const sec = (this.to - this.from) / this.speed / 1000;
    box.seconds ||= secondsOn(sec, box.px, isSmall(box.high));
    box.dots ||= isSmall(box.high) ? [] : dotsOn(sec, box.px);
    markDots(dune, { seconds: box.seconds, dots: box.dots, x: (t) => (t / sec) * box.cols - piece.a, h: box.high, fine: box.fine, wall: box.wall, hex: box.hex, dark: box.dark });
  }

  /** The new sand takes the place of the old once all of it that is seen is laid. */
  settle(box) {
    if (box.gone || box !== this.next || !box.looked || !box.pieces.every((p) => !p.seen || p.pic)) return;
    const old = this.box;
    this.box = box;
    this.next = null;
    this.stand(box);
    box.el.classList.add("on");
    if (this.p) this.heard(this.p);
    old?.end();
  }

  drop(piece) {
    this.close(piece);
    if (!piece.pic) return;
    laidDots -= piece.dots;
    piece.pic.remove();
    piece.pic = null;
    piece.el.classList.remove("laid");
    laid.delete(piece);
  }

  // ---- Heard ---------------------------------------------------------------------------------------------------------------------

  /** Heard as far as there (0..1; 0: it does not play): the desert behind wakes where one is. Nothing else of it changes. */
  heard(p) {
    const now = Math.max(0, Math.min(1, p || 0));
    if (now === this.p && !now) return;
    if (!this.p) this.play = getComputedStyle(this.el).getPropertyValue("--play").trim();
    this.p = now;
    if (now) this.part();
    this.stir();
  }

  /** As it plays, each piece one sees is taken apart into what was sung and the desert behind it, the one where the line is first. */
  part() {
    const { box } = this;
    if (!box) return;
    const at = Math.floor((this.p * box.cols) / box.wide);
    const end = performance.now() + SLICE;
    const closed = box.pieces.filter((p) => p.seen && p.pic && !p.near).sort((a, b) => Math.abs(a.i - at) - Math.abs(b.i - at));
    for (const piece of closed) {
      const near = this.dune(piece, false);
      this.mark(piece, near);
      piece.near = canvasOf(near.dots, near.W, near.H);
      const back = this.dune(piece, true);
      // How high what was sung stands at each of its columns.
      const fine = box.fine * COARSE;
      const own = duneOf(this.bytes, this.from, this.to, this.cols(box), { h: box.high, fine, a: back.from, z: back.from + back.W });
      const [low, rise] = standing(box.high, this.bed(box), back.H);
      const floor = back.H - low;
      piece.back = { ...back, own: own.map((v) => floor + rise * v) };
      piece.pic.style.visibility = "hidden";
      piece.el.append(piece.near);
      if (performance.now() > end) break;
    }
  }
  /** Columns of the dune behind, all along. */
  cols(box) {
    return Math.max(1, Math.round(box.cols * COARSE));
  }
  close(piece) {
    piece.near?.remove();
    piece.near = piece.back = null;
    if (piece.pic) piece.pic.style.visibility = "";
  }

  /** The desert behind, as it is now; once nothing plays and it has lain down, the whole lies as it did before. */
  stir() {
    const { box } = this;
    const parts = box?.pieces.filter((p) => p.back).map((p) => p.back) || [];
    if (!parts.length) return;
    this.desert ||= new Desert(this.inside);
    const fine = box.fine * COARSE;
    const cols = this.cols(box);
    // (Where it is on the screen is asked now and then, not at every frame: a little more than one sees is drawn.)
    if (!this.seen || this.seen.box !== box || --this.seen.for < 0) this.seen = { box, for: 6, left: this.el.getBoundingClientRect().left };
    const { left } = this.seen;
    const [from, to] = [Math.max(0, Math.floor((-left - ROUND) * fine)), Math.min(cols, Math.ceil((innerWidth - left + ROUND) * fine))];
    if (this.p) this.line = this.p * cols;
    const moves = !still() && box.high >= 12;
    // (Its own colour, packed: with a little of that of what sounds.)
    const own = rgbOf(box.hex);
    const share = box.dark ? 0.5 : 0.22;
    const deep = rgbOf(this.play || box.hex).map((v, i) => v * share + own[i] * (1 - share));
    const on = to - from > 1 && this.desert.draw({ parts, cols, fine, from, to, line: this.line, pace: ((box.px * 1000) / (this.to - this.from)) * this.speed, plays: moves && this.p > 0, deep, close: box.dark ? 0.6 : 0.56 });
    if (this.p) return;
    cancelAnimationFrame(this.tick);
    if (on) { this.tick = requestAnimationFrame(() => { if (!this.p) this.stir(); }); return; }
    this.desert.end();
    this.desert = null;
    for (const p of box.pieces) if (p.near) this.close(p);
  }
}
const rgbOf = (colour) => { const hex = colour.startsWith("#") ? colour : hexOf(colour); return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0); };
const quiet = typeof matchMedia === "undefined" ? null : matchMedia("(prefers-reduced-motion: reduce)");
const still = () => !!quiet?.matches;

/**
 * The voice of a recording from fromMs to toMs across its box: bytes, its peaks. speed: how fast it plays (its seconds are those one hears). told: a
 * ruler over it tells the seconds already, so its glass does not. had: the one that stood there, which stays when it is of the same sound (made again,
 * its sand would have to be laid again).
 */
export function voiceView(bytes, fromMs, toMs, { cls = "", speed = 1, told = false, had = null } = {}) {
  const was = had?.voice;
  const classes = "rec-wave rec-track voice" + (cls ? " " + cls : "");
  if (was && was.bytes === bytes && was.from === fromMs && was.to === toMs && was.speed === speed) {
    had.className = classes;
    return had;
  }
  const el = h("span", { class: classes, "aria-hidden": "true" }, h("span", { class: "voice-in" }));
  el.voice = new Voice(el, { bytes, from: fromMs, to: toMs, speed, told });
  el.heard = (p) => el.voice.heard(p);
  if (here.size > 300) for (const v of here) if (!v.el.isConnected) here.delete(v);
  here.add(el.voice);
  sizes?.observe(el);
  return el;
}

/** What fills the glass while it is being sung, at the least (√loudness × 255). */
const SUNG = 120;
/**
 * The voice of a take being sung (the owner, 1 January: "번외로 녹음이 되고 있을때도"): the same sand in the same glass, falling in at its end as in an
 * hourglass and staying where it fell. `grow(peaks, pps)`: its peaks so far, pps px to a second.
 */
export function voiceGrowing(cls = "") {
  const inside = h("span", { class: "voice-in" });
  const el = h("span", { class: "rec-wave voice" + (cls ? " " + cls : ""), "aria-hidden": "true" }, inside);
  const air = h("canvas", { class: "voice-air" }); // where it falls
  // Its stretches, SHEET px wide each: { el, top: what filled the glass when it was laid }. The last is a canvas the sand falls into; one that is
  // full is an image, as anywhere else.
  const sheets = [];
  const SHEET = 256;
  let [done, top, pace, size] = [0, 0, 0, null];
  const falling = [];
  let tick = 0;
  let level = 0;
  let ground = 0.9; // where it lands, of the height

  el.grow = (peaks, pps) => {
    const tall = el.offsetHeight;
    if (!peaks.length || !tall) return;
    const fine = Math.min(3, window.devicePixelRatio || 1);
    const look = { hex: hexOf(getComputedStyle(el).color), dark: currentTheme() === "dark" };
    const wide = SHEET * fine;
    if (pace !== pps || size?.tall !== tall || size.hex !== look.hex || size.dark !== look.dark) {
      for (const s of sheets.splice(0)) s?.el.remove();
      done = 0;
      pace = pps;
    }
    size = { tall, ...look };
    const n = peaks.length;
    const loud = Math.max(SUNG, (peaks[n - 1] + (peaks[n - 2] ?? 0) + (peaks[n - 3] ?? 0)) / 3);
    const sec = n / PER_SECOND;
    const cols = Math.max(1, Math.round(sec * pps * fine));
    // (Louder than anything so far: all of it lies lower from here on. What one sees of it at once, the rest a little at every turn.)
    if (loud > top) { top = loud * (done ? 1.08 : 1); done = Math.max(0, Math.floor((done - reachOf(tall, fine)) / wide) * wide); }
    const lay = (a, z) => {
      const at = { h: tall, fine, top };
      const [fa, fz] = [Math.floor(a * COARSE), Math.max(1, Math.round(z * COARSE))];
      const sand = { h: tall, whole: 1e9, ...look };
      const near = duneDots(duneOf(peaks, 0, sec * 1000, cols, { ...at, a, z }), { ...sand, a, fine });
      putUnder(near, duneDots(duneOf(peaks, 0, sec * 1000, Math.max(1, Math.round(cols * COARSE)), { ...at, fine: fine * COARSE, a: fa, z: Math.max(fa + 1, fz), far: true }), { ...sand, a: fa, fine: fine * COARSE, behind: true }));
      return near;
    };
    const put = (i, one) => {
      one.style.left = i * SHEET + "px";
      one.style.width = SHEET + "px";
      const had = sheets[i]?.el;
      if (had) had.replaceWith(one);
      else inside.insertBefore(one, air.parentNode === inside ? air : null);
      return one;
    };
    // Its end, as far back as what is sung now changes it.
    const first = Math.max(0, done - reachOf(tall, fine));
    const a = first - (first % 2);
    const part = lay(a, cols);
    for (let i = Math.floor(a / wide); i * wide < cols; i++) {
      let s = sheets[i];
      if (s?.el.localName !== "canvas") s = sheets[i] = { el: put(i, h("canvas", { width: wide, height: part.H })), top: 0 };
      s.top = top;
      s.el.getContext("2d", FLAT).putImageData(new ImageData(new Uint8ClampedArray(part.dots.buffer), part.W, part.H), a - i * wide, 0);
    }
    // Those that are full, or were laid when nothing had been as loud yet: one at a turn, the latest first.
    const full = Math.floor((cols - reachOf(tall, fine)) / wide) - 1;
    for (let i = Math.min(full, sheets.length - 1); i >= 0; i--) {
      const s = sheets[i];
      if (s.going || (s.top === top && s.el.localName !== "canvas")) continue;
      const one = lay(i * wide, (i + 1) * wide);
      const of = (s.going = top);
      pictureOf(one.dots, one.W, one.H).then((pic) => { s.going = 0; if (sheets[i] !== s || !s.el.isConnected) return; pic.className = "voice-pic"; s.el = put(i, pic); s.top = of; });
      break;
    }
    done = cols;
    level = peaks[n - 1] / top;
    ground = 1 - duneOf(peaks, 0, sec * 1000, cols, { h: tall, fine, a: cols - 1, z: cols, top })[0] * 0.8;
    air.style.left = cols / fine - AIR + "px";
    if (!still() && !tick) { inside.append(air); tick = requestAnimationFrame(fall); }
  };

  const AIR = 26; // px at its end where it falls
  let was = 0;
  function fall(t) {
    tick = 0;
    if (!el.isConnected || !size) return;
    const fine = Math.min(3, window.devicePixelRatio || 1);
    const [W, H] = [Math.round(AIR * fine), Math.round(size.tall * fine)];
    if (air.width !== W || air.height !== H) { air.width = W; air.height = H; }
    const pen = air.getContext("2d", FLAT);
    pen.clearRect(0, 0, W, H);
    const dt = Math.min(50, t - (was || t)) / 1000;
    was = t;
    // As much as is sung, and a grain now and then while it rests: time goes on.
    if (falling.length < 60) for (let i = Math.random() < level * 1.6 + 0.06 ? 1 + Math.round(level * 3) : 0; i > 0; i--) falling.push({ x: AIR - 2 - Math.random() * Math.random() * 9, y: -Math.random() * 6, v: 40 + Math.random() * 60, r: 0.5 + Math.random() * 0.45 });
    pen.fillStyle = grainColour(size.hex, size.dark);
    for (let i = falling.length - 1; i >= 0; i--) {
      const g = falling[i];
      g.v += 520 * dt;
      g.y += g.v * dt;
      g.x -= pace * dt;
      if (g.y > size.tall * ground || g.x < 0) { falling.splice(i, 1); continue; }
      pen.globalAlpha = 0.9 * Math.min(1, g.x / 6);
      pen.beginPath();
      pen.arc(g.x * fine, g.y * fine, g.r * fine, 0, 7);
      pen.fill();
    }
    tick = requestAnimationFrame(fall);
  }
  return el;
}
