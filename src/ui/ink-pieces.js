// The drawing rail in pieces, on the screen (core/pieces.js keeps where they are; ui/glass-pieces.js how a finger arranges
// them, the same for the whiteboard's modes and tools). The owner (27 November): "겹쳤을때는 끝부분에꺼가 좀 튀어나오는데 그거 꾹
// 누르면 뭐가 뜨고 거기서 각자거를 빼고 싶은거나 그런거를 빼서 어디다가 눌 수도 있고 다시 조립할 수도… 90도마다… 가까이 두면
// 마찬가지로 곂칠수도".

import { h } from "./dom.js";
import { GlassPieces, fillStack, glassTab, readLayout } from "./glass-pieces.js";
import { wholeLayout, defaultLayout, INK_SET } from "../core/pieces.js";

const keyOf = (kind) => "inkRail:" + kind;
const states = new WeakMap();

/**
 * This kind of room's arrangement on this device. Never arranged: one stack at the left; on a short,
 * wide screen (a phone on its side) the size half stands at the right, so neither has to scroll.
 */
export function railLayout(store, kind) {
  const kept = readLayout(store, keyOf(kind), INK_SET);
  if (kept) return kept;
  if (innerHeight < 520 && innerWidth > innerHeight) {
    return wholeLayout({ stacks: [{ pieces: ["tools", "color"], dock: true }, { pieces: ["size", "widths"], dock: false, x: 0.94, y: 0.15, turn: 0 }] });
  }
  return defaultLayout();
}

/** Every glass of this rail: the dock (the panel) and its floating stacks. */
export function railParts(panel) {
  const st = states.get(panel);
  return st ? [panel, ...st.pieces.floats] : [panel];
}

/**
 * Puts the rail's pieces where this kind of room keeps them: the dock's in `panel` (the rail in its
 * band), each floating stack in a glass of its own beside it in the room. parts: each piece's buttons
 * ({ tools, color, size, widths }); hidden: pieces not shown now (크기 and 빠른 굵기 while pointing);
 * redraw(): builds the tools again (after the arrangement changed).
 */
export function placePieces(panel, parts, { store, kind, hidden = new Set(), redraw }) {
  let st = states.get(panel);
  if (!st) {
    st = { ctx: null, watch: null, frame: 0, pieces: null };
    states.set(panel, st);
    st.pieces = new GlassPieces({
      set: INK_SET,
      homes: [{ el: panel, build(stack, p, hide) {
        panel.dataset.turn = "0";
        const shown = fillStack(panel, stack, p, hide);
        if (!panel.querySelector(":scope > .ink-tab")) panel.append(glassTab());
        panel.classList.toggle("empty", !shown);
      },
      // All of it elsewhere: its place is a line at the edge of the screen, where it lay.
      empty() {
        const { top, foot } = railBand(panel.parentElement);
        const tall = Math.min(150, (foot - top) * 0.4);
        return { x: 5, y: (top + foot - tall) / 2, w: 0, h: tall };
      } }],
      read: () => railLayout(st.ctx.store, st.ctx.kind),
      write: (layout) => st.ctx.store.set(keyOf(st.ctx.kind), layout),
      redraw: () => st.ctx.redraw(),
      host: () => panel.parentElement,
      after: panel,
      away: () => panel.hidden,
      band: () => railBand(panel.parentElement),
      clear: () => rectsOf(panel.parentElement, RAIL_CLEAR),
      makeGlass: () => h("div", { class: "ink-tools rail pieced floating", role: "toolbar", "aria-label": "그리기 도구 조각" }),
    });
  }
  st.ctx = { store, kind, redraw };
  panel.classList.add("pieced");
  st.pieces.place(parts, hidden);
  if (panel.parentElement && !st.watch) watchRoom(st, panel);
}

// A room's own tools that the floating pieces keep clear of (the owner, 4 December: the pieces
// "세부 기능들이랑 겹치거나… 불편한게 있었어"): the whiteboard's own glasses. (Not the 그림 방's layers: a window opened for a moment moves no tool, 26 December
// "원래는 저렇게 안 있던 것들이 저쪽으로 가는"; it opens beside them, draw-room.js standPanel.) Each piece stands at
// the spot nearest to where it was put that covers none of them (core/pieces.js clearSpot); the spot it was put
// at is kept, so it goes back there when they move away. (Menus need nothing: while the pen is on, the
// whiteboard's cards and the page's words take no touch, so no menu opens under a piece.)
export const RAIL_CLEAR = ".board-glass";

function rectsOf(room, sel) {
  const out = [];
  for (const el of room?.querySelectorAll(sel) || []) {
    if (el.closest(".ink-tools") || !el.getClientRects().length) continue;
    const r = el.getBoundingClientRect();
    if (r.width >= 2 && r.height >= 2) out.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
  }
  return out;
}

/** Places the pieces again when the room's tools change (the layers shown, the bars put elsewhere). */
function watchRoom(st, panel) {
  const room = panel.parentElement;
  const soon = () => {
    if (st.frame) return;
    st.frame = requestAnimationFrame(() => {
      st.frame = 0;
      if (panel.isConnected) st.pieces.stand();
    });
  };
  // Only what lies around the room's content: its bars and tools (cards, words and lines being drawn
  // change all the time and never move a piece).
  const around = (t) => t === room || t.parentElement === room || !!t.closest?.(".room > :is(.plate, .board-glass)") || t.matches?.(".room-body");
  st.watch = new MutationObserver((list) => {
    for (const m of list) if (m.target.nodeType === 1 && !m.target.classList.contains("ink-tools") && around(m.target)) return void soon();
  });
  st.watch.observe(room, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "data-at", "data-turn", "data-taken"] });
}

// The band the rail and its pieces keep to: below the room's top bar (and a banner, and what a room
// puts under it), above what lies along its foot (the 애니메이션 방's frames and buttons, a toolbar).
// Measured, as the bars differ by room and by screen.
export const RAIL_TOP = ".plate, .banner";
export const RAIL_FOOT = ".toolbar, .anim-dock, .anim-strip";

/** { top, foot } of the band in the room (screen pixels). */
export function railBand(room) {
  let top = 0;
  let foot = innerHeight;
  for (const el of room?.children || []) {
    if (el.hidden || el.matches(".ink-tools") || !el.getClientRects().length) continue;
    const r = el.getBoundingClientRect();
    if (el.matches(RAIL_TOP) && r.bottom < innerHeight / 2) top = Math.max(top, r.bottom);
    else if (el.matches(RAIL_FOOT) && r.top > innerHeight / 2) foot = Math.min(foot, r.top);
  }
  return { top, foot };
}

/** The room is going: its floating stacks and the arranging line go too. */
export function releasePieces(panel) {
  const st = states.get(panel);
  if (!st) return;
  st.pieces.release();
  st.watch?.disconnect();
  cancelAnimationFrame(st.frame);
  states.delete(panel);
}
