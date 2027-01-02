// A room of the board taking another form as it is drawn larger or smaller: a small thing alone, a card, a low line. Nothing
// of it is swapped for something else: what it shows stays under the eye and grows to its place on the card, the card's glass
// opens out from behind it, its name and its houses slide to where they stand there, and its day and its people, which the
// small one has no room for, come last. Drawn small again, the same the other way round (the owner, 26 December: "그 독단적
// 그거에서 나올 때 애니메이션을 더 좋게… 이렇게 변형되는 거를").

import { h } from "./dom.js";
import { springTo } from "./string-line.js";

const LONG = 0.6; // seconds, until all of it is still
const quiet = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const PARTS = [["name", ".room-name"], ["houses", ".room-houses"], ["day", ".room-when b"], ["people", ".room-people"], ["star", ".room-star"]];

const boxOf = (el) => {
  const r = el?.getClientRects().length ? el.getBoundingClientRect() : null;
  return r && r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
};
/** What it shows: its shape, or its page. */
const artOf = (cell) => cell.querySelector(".piece") || cell.querySelector(cell.dataset.look === "line" ? ".page-in" : ".room-thumb");

/** Where all of it stands now, and what its glass is; measured before it takes another form. */
export function formOf(cell) {
  const row = cell.querySelector(".room-row");
  const parts = new Map();
  for (const [name, q] of PARTS) parts.set(name, boxOf(cell.querySelector(q)));
  const s = cell.dataset.look === "icon" ? null : getComputedStyle(row);
  return { look: cell.dataset.look, cell: boxOf(cell), art: boxOf(artOf(cell)), parts,
    glass: s && { background: s.background, border: s.border, borderRadius: s.borderRadius, boxShadow: s.boxShadow } };
}

/** It takes the form it has now, from the one it `was` (formOf). onStep(): told at every step, for the line round it. */
export function morphRoom(cell, was, { onStep = () => {} } = {}) {
  cell.morph?.stop();
  const now = formOf(cell);
  if (quiet() || !was?.cell || !now.cell || was.look === now.look) return;
  const row = cell.querySelector(".room-row");
  const middle = (b) => [b.left + b.width / 2, b.top + b.height / 2];
  const moves = [];
  const go = (el, frames, opts) => { if (el?.animate) moves.push(el.animate(frames, { fill: "backwards", ...opts })); };
  /** From where it stood, as large as it was, to where it stands. */
  const from = (el, a, b, { even = false, delay = 0, ms = 460 } = {}) => {
    const [ax, ay] = middle(a);
    const [bx, by] = middle(b);
    const k = even ? [a.width / b.width, a.height / b.height] : Array(2).fill(Math.min(3, Math.max(0.3, a.height / b.height)));
    go(el, [{ transform: `translate(${ax - bx}px, ${ay - by}px) scale(${k[0]}, ${k[1]})` }, { transform: "none" }], { duration: ms, delay, easing: "cubic-bezier(0.3, 1.32, 0.42, 1)" });
  };
  if (was.art && now.art) from(artOf(cell), was.art, now.art, { even: true });
  let late = 120;
  for (const [name, q] of PARTS) {
    const el = cell.querySelector(q);
    const [a, b] = [was.parts.get(name), now.parts.get(name)];
    if (!b) continue;
    if (a) from(el, a, b, { delay: name === "name" ? 20 : 50 });
    else {
      go(el, [{ opacity: 0, transform: "translateY(6px) scale(0.92)" }, { opacity: 1, transform: "none" }], { duration: 260, delay: late, easing: "cubic-bezier(0.3, 1.4, 0.5, 1)" });
      late += 60;
    }
  }
  // The glass: out from behind what stood alone, or back in behind it.
  const grows = was.look === "icon";
  const shrinks = now.look === "icon";
  const glass = (grows || shrinks) && h("span", { class: "morph-glass", "aria-hidden": "true" });
  if (glass) {
    Object.assign(glass.style, grows ? now.glass : was.glass);
    row.classList.add("morphing");
    row.prepend(glass);
  }
  const small = grows ? was.art : now.art;
  const begun = performance.now();
  let raf = 0;
  const step = (t) => {
    const s = (t - begun) / 1000;
    if (s >= LONG || !cell.isConnected) return stop();
    if (glass && small) {
      const k = grows ? springTo(s) : 1 - Math.min(1, springTo(s));
      const on = { width: cell.offsetWidth, height: cell.offsetHeight };
      // (Where the small thing was, in the cell as it is now: the cell itself goes on being drawn.)
      const o = shrinks ? boxOf(cell) : null;
      const a = grows ? { l: small.left - was.cell.left, t: small.top - was.cell.top, w: small.width, h: small.height } : { l: small.left - now.cell.left, t: small.top - now.cell.top, w: small.width, h: small.height };
      const big = grows || !o ? { l: 0, t: 0, w: on.width, h: on.height } : { l: was.cell.left - o.left, t: was.cell.top - o.top, w: was.cell.width, h: was.cell.height };
      const at = (key) => a[key] + (big[key] - a[key]) * k;
      const box = { l: at("l"), t: at("t"), w: at("w"), h: at("h") };
      Object.assign(glass.style, { left: box.l + "px", top: box.t + "px", width: box.w + "px", height: box.h + "px", opacity: String(Math.min(1, Math.max(0, grows ? k * 2.2 : k * 1.6))) });
      cell.morph.box = box;
    }
    onStep();
    raf = requestAnimationFrame(step);
  };
  function stop() {
    cancelAnimationFrame(raf);
    for (const m of moves) m.cancel();
    glass && glass.remove();
    row.classList.remove("morphing");
    cell.morph = null;
    onStep();
  }
  cell.morph = { box: null, stop };
  step(performance.now());
}
