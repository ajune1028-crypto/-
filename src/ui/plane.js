// What lies on a board, held as one picture that the graphics card moves by itself.
//
// Cards used to be painted again at every step of a pinch (each step is another size): on a phone a board of
// recordings stopped again and again as it was made wide (the owner, 24 December: "화이트보드 화면을 넓게 할 때
// 렉이 엄청 걸려. 갑자기 끊겨 계속", "애초에 녹음 넣은 것도 화이트보드에서 축소하면 렉 개걸림"). Three boxes, one in another:
//
//   shell   where the board is: pan and zoom, as ever (everything that measures the board reads this one)
//   sheet   the one picture, kept on the graphics card
//   things  what is painted on it, at the zoom the board last rested at
//
// While fingers push or pinch only the shell changes and nothing is painted; when they rest, the things are
// painted once more at the zoom they are at now, sharp. In the middle of a long pinch that happens each time the
// picture has become twice as large or half as small, so it is never coarse and never far bigger than the screen.
//
// It is said to be moving (will-change: transform) only while its zoom changes. A browser keeps a picture that is said so at
// the largest size it ever had ("Don't update will-change: transform layers if the raster contents scale is bigger than the
// minimum scale", Chromium's picture_layer_impl.cc). Said for good, a board that had once been made five times as large was
// held that large ever after: made small again, all of it was to be held at once, a phone had no memory for that, and cards
// were missing in squares (the owner, 1 January: "크기를 올렸는데 뭐 재생등등 하고 뭐 끝나고등등 하는데 버그 발생").

import { h } from "./dom.js";

const REST_MS = 160;
const FAR = 2;

export class Plane {
  constructor(shell, things, { rested = null, moved = null } = {}) {
    this.rested = rested; // the board stands still at another zoom than before
    this.moved = moved; // it is being moved
    this.shell = shell;
    this.things = things;
    this.sheet = h("div", { class: "plane-sheet" }, things);
    shell.append(this.sheet);
    this.x = 0; // where the board stands, on whole dots of the screen (its drawings go by the same)
    this.y = 0;
    this.zoom = 1;
    this.painted = 1; // the zoom the things are painted at
    this.stood = 1; // the zoom it last stood still at
    this.timer = 0;
    this.restMs = REST_MS;
    shell.plane = this; // (as a drawing's canvas holds its inkLayer: the checks look at it)
  }

  /** The board at (x, y), this large. */
  place(x, y, zoom) {
    const dots = window.devicePixelRatio || 1;
    this.x = Math.round(x * dots) / dots; // on whole dots of the screen its words stay crisp
    this.y = Math.round(y * dots) / dots;
    this.shell.style.transform = `translate(${this.x}px, ${this.y}px) scale(${zoom})`;
    this.zoom = zoom;
    this.moved?.();
    clearTimeout(this.timer);
    const by = zoom / this.painted;
    if (Math.abs(by - 1) < 1e-4 && Math.abs(zoom / this.stood - 1) < 1e-4) return this.moving(false);
    this.moving(true);
    if (by >= FAR || by <= 1 / FAR) { this.paint(); this.timer = setTimeout(() => this.rest(), this.restMs); }
    else this.timer = setTimeout(() => this.rest(), this.restMs);
  }

  /** Its zoom changes, or no more: while it does it is not painted again at every step. */
  moving(on) {
    this.sheet.classList.toggle("moving", on);
  }

  /** Painted again at the zoom it is at now. */
  paint() {
    clearTimeout(this.timer);
    this.painted = this.zoom;
    this.things.style.transform = `scale(${this.zoom})`;
    this.sheet.style.transform = `scale(${1 / this.zoom}) translateZ(0)`; // (still a picture of its own on the graphics card)
    this.moving(false);
  }

  rest() {
    this.paint();
    this.stood = this.zoom;
    this.rested?.();
  }

  destroy() {
    clearTimeout(this.timer);
  }
}
