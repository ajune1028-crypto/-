// What the sand of a recording does while it is heard. The owner said what it is, 1 January, and so why it moves at all:
//
//   - the sand in front is what was sung, kept as it was. Nothing of it changes, not its colour either: it is what one is listening to, and has to be
//     seen ("원래대로 그건 있고 변하는거는 뒤에 그런것 들이라고");
//   - the paler dune behind is what time has scattered of it: a desert ("우리가 그렇게 저장했는데. 좀 뒤에 흩뿌려져서.. 사막같이 된거지");
//   - heard again, it comes out as it was: to where one is, the scattered sand comes together again, into the very shape that was recorded there; and as it
//     is together again that part is deeper ("그 부분만 좀 찐해지는거지.. 왜냐 다시 모였으니까 딱!! 그 재생되는 곳은 이제 그거인거지"). Then it is
//     scattered again and lies down as the desert it was ("그 녹음된 크기 그게 다시 되고 다시 흩뿌려지는"), slowly and not all at once, or it would be a
//     mess ("천천히 다시 돌아오고", "시간차가 좀 있고").
//
// So what is deep is what one hears now, and what is growing paler is what one has just heard. Every grain has its place in the desert and its place in what
// was sung, and goes from the one to the other and back; where it is follows from where the line is alone. So it holds its breath when that does, and lies
// down when nothing plays.

import { h } from "./dom.js";
import { FLAT } from "./voice-sand.js";

const COMES = 0.45; // s before the line is there, the sand begins to come together
const STAYS = 0.5; // s it is together at the least once the line has passed, and
const LATER = 1.7; // as much longer at the most: the crest goes first, and each grain in its own time
const FALLS = 1.3; // s it takes to lie down again, at the least, and
const SLOWER = 0.9; // as much longer at the most
const ASIDE = [2, 20]; // px further along than where it was sung a grain of the desert lies
const PALES = 2.8; // s that part takes to be as pale as it was
const SLOWEST = 46; // px a second: where the line goes more slowly all of this is slower, not narrower
const MASK = 4095;
/** What is by chance, the same for a grain as long as it is there. */
const chance = (() => {
  let s = 11;
  return Float32Array.from({ length: MASK + 1 }, () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return (s >>> 8) / 0x7fffff; });
})();
const smooth = (t) => t * t * (3 - 2 * t);

export class Desert {
  constructor(inside) {
    this.canvas = h("canvas", { class: "voice-desert" });
    this.film = h("canvas", { class: "voice-film" }); // how deep that part is, over the sand in front as well: every grain of it is seen through it
    inside.insertBefore(this.canvas, inside.firstChild);
    inside.append(this.film);
    this.on = 0; // how far it is awake
    this.at = 0;
  }

  end() {
    this.canvas.remove();
    this.film.remove();
  }

  /**
   * parts: the dune behind in pieces, from the left, { from: its first column, dots, W, H, tops: its surface's row at each column, own: how many rows high
   * what was sung stands there }; cols: columns of the whole; fine: columns to a px; from..to: those one sees; line: the column where one is; pace: px it
   * goes in a second; plays; deep: [r, g, b], the colour of sand packed
   * together; close: how close it lies then (0..1). Whether there is anything left to see of it once nothing plays.
   */
  draw({ parts, cols, fine, from, to, line, pace, plays, deep, close }) {
    const now = performance.now();
    const dt = Math.min(0.05, (now - (this.at || now)) / 1000);
    this.at = now;
    this.on += ((plays ? 1 : 0) - this.on) * (1 - Math.exp(-dt / (plays ? 0.14 : 0.3)));
    const on = this.on;
    const W = to - from;
    const H = parts[0].H;
    const { canvas } = this;
    if (canvas.width !== W || canvas.height !== H || !this.px) {
      canvas.width = W;
      canvas.height = H;
      this.pen = canvas.getContext("2d", FLAT);
      this.pic = this.pen.createImageData(W, H);
      this.px = new Uint32Array(this.pic.data.buffer);
    }
    const px = this.px;
    px.fill(0);
    canvas.style.left = (from / cols) * 100 + "%";
    canvas.style.width = (W / cols) * 100 + "%";
    const quick = Math.max(SLOWEST, pace) * fine; // columns a second
    const wakes = on > 0.02;
    const far = ASIDE[1] * fine;
    const first = wakes ? Math.floor(line - (STAYS + LATER + FALLS + SLOWER) * quick) : cols;
    const last = wakes ? Math.ceil(line + COMES * quick + far) : cols;
    const [DR, DG, DB] = deep;
    const packed = ((DB | 0) << 16) | ((DG | 0) << 8) | (DR | 0);
    const clock = now / 1000;
    // The piece a column is in.
    let of = parts[0];
    const at = (col) => {
      if (col < of.from || col >= of.from + of.W) of = parts.find((p) => col >= p.from && col < p.from + p.W) || of;
      return Math.max(0, Math.min(of.W - 1, col - of.from));
    };

    for (const part of parts) {
      const a = Math.max(from, part.from);
      const z = Math.min(to, part.from + part.W);
      // Before and behind it all lies as it lay.
      for (const [s, e] of [[a, Math.min(z, first)], [Math.max(a, last), z]]) {
        if (e <= s) continue;
        for (let y = 0, i = s - part.from, d = s - from; y < H; y++, i += part.W, d += W) px.set(part.dots.subarray(i, i + e - s), d);
      }
      // Packed together, it fills what was open between the grains in front.
      for (let col = Math.max(a, first); wakes && col < Math.min(z, last); col++) {
        const high = part.own[col - part.from];
        const strong = 255 * close * together((line - col) / quick) * on;
        if (strong < 2) continue;
        for (let up = Math.min(H - 1, Math.floor(high)); up >= 0; up--) px[(H - 1 - up) * W + col - from] = ((strong * Math.min(1, (high - up + 0.5) / (8 * fine))) << 24) | packed;
      }
      const stop = Math.min(part.W, last - part.from);
      for (let cx = Math.max(0, first - part.from); cx < stop; cx++) {
        const col = part.from + cx;
        const lies = Math.max(1, H - part.tops[cx]); // rows of desert here
        for (let y = Math.max(0, Math.floor(part.tops[cx] - 6 * fine)); y < H; y++) {
          const c = part.dots[y * part.W + cx];
          let solid = c >>> 24;
          if (!solid) continue;
          const n = (Math.imul(col, 73856093) ^ Math.imul(y, 19349663)) >>> 7;
          const r1 = chance[n & MASK];
          const r2 = chance[(n + 1031) & MASK];
          const up = H - y;
          const share = up / lies; // how far up the dune it lies
          const aside = (ASIDE[0] + (ASIDE[1] - ASIDE[0]) * r1 * r1) * fine;
          const since = (line - col + aside) / quick; // s since the line was where it was sung (before it: less than nothing)
          let w = 0; // from 0, in the desert, to 1, as it was sung
          if (since < 0) w = since <= -COMES ? 0 : smooth(1 + since / COMES);
          else {
            const back = (since - STAYS - LATER * (0.45 * r2 + 0.55 * Math.max(0, 1 - share))) / (FALLS + SLOWER * r1);
            w = back <= 0 ? 1 : back >= 1 ? 0 : 1 - smooth(back);
          }
          w *= on;
          // (Wholly together it is not one grain among others any more: it is what is packed there.)
          if (w > 0.985 && r1 < 0.97) continue;
          let X = col - from;
          let Y = y;
          let r = c & 255;
          let g = (c >> 8) & 255;
          let b = (c >> 16) & 255;
          if (w > 0) {
            X = Math.round(X - aside * w);
            // (Going back it swings a little, as what falls through air does.)
            const src = at(Math.round(col - aside));
            // (Its crest is as loose as the one in front.)
            const top = share > 0.9 ? 0.9 + r2 * 0.1 + Math.max(0, r1 - 0.8) * 0.3 : share;
            Y = Math.round(H - up - (top * of.own[src] - up) * w - fine * 1.6 * Math.sin(w * Math.PI) * Math.sin(clock * 1.7 + r2 * 6.3));
            if (X < 0 || X >= W || Y < 0 || Y >= H) continue;
            // Deeper the nearer it is to being together; and here and there one that glints.
            const lit = w * (r1 > 0.985 ? 0.2 : 0.8);
            r += (DR - r) * lit;
            g += (DG - g) * lit;
            b += (DB - b) * lit;
            solid += (225 - solid) * lit * 0.6;
          }
          const d = Y * W + X;
          const under = px[d] >>> 24;
          if (!under || solid > 200) { if (solid > under) px[d] = (solid << 24) | (b << 16) | (g << 8) | r; continue; }
          const all = solid + (under * (255 - solid)) / 255;
          const s = solid / all;
          const q = px[d];
          px[d] = ((all | 0) << 24) | (((q >> 16 & 255) * (1 - s) + b * s) << 16) | (((q >> 8 & 255) * (1 - s) + g * s) << 8) | ((q & 255) * (1 - s) + r * s);
        }
      }
    }
    this.pen.putImageData(this.pic, 0, 0);
    this.deepen({ parts, fine, from, to, line, quick, packed, close, H });
    return plays || on > 0.02;
  }

  /** The same part deeper over the sand in front: a breath of its own colour, a dot to a px, no higher than it was sung. */
  deepen({ parts, fine, from, to, line, quick, packed, close, H }) {
    const { film } = this;
    const W = Math.max(1, Math.round((to - from) / fine));
    const tall = Math.max(1, Math.round(H / fine));
    if (film.width !== W || film.height !== tall || !this.thin) {
      film.width = W;
      film.height = tall;
      this.brush = film.getContext("2d", FLAT);
      this.thin = this.brush.createImageData(W, tall);
    }
    const px = new Uint32Array(this.thin.data.buffer);
    px.fill(0);
    film.style.left = this.canvas.style.left;
    film.style.width = this.canvas.style.width;
    for (let x = 0; x < W; x++) {
      const col = from + (x + 0.5) * fine;
      const strong = 255 * close * 0.72 * together((line - col) / quick) * this.on;
      if (strong < 2) continue;
      const part = parts.find((p) => col >= p.from && col < p.from + p.W);
      if (!part) continue;
      const high = part.own[Math.min(part.W - 1, Math.floor(col - part.from))] / fine;
      for (let up = Math.min(tall - 1, Math.floor(high + 2)); up >= 0; up--) {
        // (Softly at its crest; at its foot it is deep already, and its seconds are to be read.)
        const a = strong * Math.min(1, (high + 2.5 - up) / 9) * (0.3 + 0.7 * Math.min(1, up / (tall * 0.34))) * (0.82 + 0.18 * chance[(Math.imul(Math.round(col), 29) + up * 61) & MASK]);
        px[(tall - 1 - up) * W + x] = (a << 24) | packed;
      }
    }
    this.brush.putImageData(this.thin, 0, 0);
  }
}
/** How far that part is together again, by the seconds since the line was there (before it: less than nothing). */
const together = (since) => (since < 0 ? smooth(Math.max(0, 1 + since / COMES)) : 1 - smooth(Math.max(0, Math.min(1, (since - 0.3) / PALES))));
