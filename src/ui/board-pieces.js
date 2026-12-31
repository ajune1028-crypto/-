// The whiteboard's 모드 and the small tools of each mode as two pieces of glass (ui/glass-pieces.js moves them, core/pieces.js
// BOARD_SET keeps where they are). The owner, 25 December, with my picture of the modes standing at the side of a dark board
// ringed in red: "이거 기깔나게 만들어줘라… 모드에 작은 모드를 너가 저기에 넣어놨잖아. 저거를 그 우리가 브러쉬나 막 그런 거에 끝쪽에 뭐
// 나와있고 뭐 그런 디자인인데 누르면 뭐 변형할 수 있고 넣고 막 그런 거와 같이 만들어줘"; before it "꾹 누르고서… 위 아래 오른쪽 왼쪽 어디든",
// "모드 안에 있는 작은 UI들도 자기 원하는 곳에", "최대한 좋은 디자인으로 뒤에 거도 잘 보이고".
//
// Each has a home: the modes the room's own line under the title, the tools the bar at the foot. A small tab sticks out of the end
// of each. Drawn off, or held and put down, a piece stands on its own: upright at the sides, each mode a sign over its small name,
// lying down elsewhere; brought near the other, or near a home, it joins it. The board is seen through it. Every small tool may be
// taken by itself too (the owner, 31 December: "하나하나 못하는 문제가 있고"), and stands where it was put in every mode that has it.

import { h } from "./dom.js";
import { getSettings } from "../identity.js";
import { GlassPieces, fillStack, glassTab, readLayout, EDGE } from "./glass-pieces.js";
import { railBand } from "./ink-pieces.js";
import { wholeLayout, fromOldBars, BOARD_SET } from "../core/pieces.js";

const KEY = "boardPieces";

/**
 * room(): the room's element; top: the room's own line (ui/room-plate.js); hand: its bar at the foot (ui/room-hand.js). redraw(): draws modes
 * and tools again and calls place; moved(): where they are has changed; setUp(): the modes' own settings (order, size).
 * Returns { place(parts, hidden), taken(), at(piece), close() }.
 */
export function boardPieces({ store, room, top, hand, redraw, moved, setUp }) {
  const homeIn = (name, parent) => {
    const el = h("div", { class: "piece-home", data: { home: name, turn: "270" } });
    parent.append(el);
    return el;
  };
  const inTop = homeIn("plate", top);
  const inHand = homeIn("hand", hand.mid);
  /** `on`: what the tab sticks out of (the bar at the foot itself: its middle scrolls, and would cut it off). */
  const build = (el, on = el) => (stack, parts, hidden) => {
    const shown = fillStack(el, stack, parts, hidden);
    if (!on.querySelector(":scope > .ink-tab")) on.append(glassTab());
    el.classList.toggle("empty", !shown);
    on.classList.toggle("tabbed", !!shown);
  };
  const pieces = new GlassPieces({
    set: BOARD_SET,
    homes: [
      { el: inTop, glass: top, side: "bottom", build: build(inTop) },
      { el: hand.el, glass: hand.el, side: "top", build: build(inHand, hand.el) },
    ],
    // (Bars put at an edge before they were pieces stand there still.)
    read: () => readLayout(store, KEY, BOARD_SET) || wholeLayout(fromOldBars(getSettings(store)), BOARD_SET),
    write: (layout) => store.set(KEY, layout || { stacks: [] }),
    redraw,
    host: room,
    makeGlass: () => h("div", { class: "board-glass pieced floating", role: "toolbar", "aria-label": "화이트보드 모드와 도구" }),
    band: () => railBand(room()),
    // (The brush rail stands at the left while one draws: a piece keeps off it, and the rail's own pieces keep off this.)
    clear: () => [...(room()?.querySelectorAll(":scope > .ink-tools.rail:not(.floating)") || [])].filter((el) => el.getClientRects().length).map((el) => el.getBoundingClientRect()),
    stands: true,
    holds: true,
    // The modes' order, size and look, where the modes are.
    acts: (names, done) => (names.includes("modes") ? [{ act: "setup", sign: "sliders", text: "모드 꾸미기", run: () => { done(); setUp(); } }] : []),
    // The line of words stands over the bar at the foot, or under the title where a piece stands down there.
    barTop: (h) => {
      const under = Math.round((top.parentElement || top).getBoundingClientRect().bottom) + 10;
      const over = Math.round(hand.el.getBoundingClientRect().top) - h - 18;
      const lies = (y) => pieces.floats.filter((g) => !g.classList.contains("empty")).reduce((n, g) => { const r = g.getBoundingClientRect(); return n + Math.max(0, Math.min(r.bottom, y + h) - Math.max(r.top, y)); }, 0);
      return lies(under) < lies(over) ? under : over;
    },
    // (The modes' line under the title, gone while they stand elsewhere, is there again while something is in the hand.)
    carrying: (on) => room()?.classList.toggle("piece-carried", on),
    // While they are loose, what cannot be taken steps back.
    arranged: (on) => room()?.classList.toggle("pieces-loose", on),
    fit: () => hand.fit(),
    placed: () => {
      top.classList.toggle("vacant", inTop.classList.contains("empty"));
      hand.fit();
      moved();
    },
  });
  /** Where a piece is: "home", or the side it stands at, or "" (lying somewhere on the board). */
  const at = (piece) => {
    const glass = pieces.floats.find((g) => g.querySelector(`.ink-piece[data-piece="${piece}"]`));
    return glass ? glass.dataset.at || "" : "home";
  };
  /** How much of the board's left and right edges pieces standing there take (px). */
  const taken = () => {
    const out = { left: 0, right: 0 };
    for (const g of pieces.floats) {
      if (g.hidden || g.classList.contains("empty") || !g.dataset.at || Number(g.dataset.turn) % 180 !== 0) continue;
      out[g.dataset.at] = Math.max(out[g.dataset.at], g.offsetWidth + EDGE);
    }
    return out;
  };
  return { place: (parts, hidden) => pieces.place(parts, hidden), stand: () => pieces.stand(), at, taken, close: () => pieces.release() };
}

/**
 * A finger that runs along the modes takes the chosen one with it and leaves it where it lets go (the owner, 25 December: "그 모드를 옆으로
 * 넘겼을 때"); a short quick push goes one on, that way. pick(button); tick(): as it passes each.
 */
export function slideModes(bar, { pick, tick }) {
  let run = null;
  const buttons = () => [...bar.querySelectorAll("button")];
  const upright = () => bar.offsetHeight > bar.offsetWidth;
  const aim = (b) => {
    if (run.aim === b) return;
    run.aim?.classList.remove("aim");
    b?.classList.add("aim");
    if (run.aim) tick();
    run.aim = b;
  };
  const over = (e) => {
    const v = upright() ? e.clientY : e.clientX;
    const mid = (b) => { const r = b.getBoundingClientRect(); return upright() ? (r.top + r.bottom) / 2 : (r.left + r.right) / 2; };
    return buttons().reduce((best, b) => (!best || Math.abs(mid(b) - v) < Math.abs(mid(best) - v) ? b : best), null);
  };
  bar.addEventListener("pointerdown", (e) => {
    if (e.button > 0 || run || !e.target.closest("button")) return;
    run = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), on: false, aim: null };
  });
  bar.addEventListener("pointermove", (e) => {
    if (!run || e.pointerId !== run.id) return;
    // (The whole line of modes is in the hand: it is being carried, not run along.)
    if (bar.closest(".lifted, .arranging")) {
      aim(null);
      run = null;
      return;
    }
    const along = upright() ? e.clientY - run.y : e.clientX - run.x;
    if (!run.on) {
      if (Math.abs(along) < 10) return;
      run.on = true;
      try { bar.setPointerCapture(e.pointerId); } catch { /* the finger is already up */ }
    }
    aim(over(e));
  });
  const end = (e) => {
    if (!run || e.pointerId !== run.id) return;
    const { on, t, x, y, aim: at } = run;
    aim(null);
    run = null;
    if (!on || e.type !== "pointerup") return;
    const along = upright() ? e.clientY - y : e.clientX - x;
    const all = buttons();
    const now = all.findIndex((b) => b.getAttribute("aria-pressed") === "true");
    const step = upright() ? all[0].offsetHeight : all[0].offsetWidth;
    const flick = performance.now() - t < 260 && Math.abs(along) < step * 0.95;
    const to = flick ? all[Math.max(0, Math.min(all.length - 1, now + Math.sign(along)))] : at;
    if (to) pick(to);
  };
  for (const type of ["pointerup", "pointercancel"]) bar.addEventListener(type, end);
}
