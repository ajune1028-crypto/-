// Pieces of glass one arranges by hand: the brush rail's parts (ui/ink-pieces.js) and the whiteboard's 모드 and 작은 도구
// (ui/board-pieces.js), one way for all of them. The owner (27 November, of the brush rail): "겹쳤을때는 끝부분에꺼가 좀
// 튀어나오는데 그거 꾹 누르면 뭐가 뜨고 거기서 각자거를 빼고… 어디다가 눌 수도 있고 다시 조립할 수도… 90도마다… 가까이 두면
// 마찬가지로 곂칠수도"; 25 December, of the modes: "우리가 브러쉬나 막 그런 거에 끝쪽에 뭐 나와있고… 누르면 뭐 변형할 수 있고 넣고
// 막 그런 거와 같이 만들어줘". A room is one's own house, and this is hanging a thing on another wall.
//
// Each stack of pieces is one glass with a small tab sticking out of its end. The tab taken and moved, its glass goes with
// the finger. The tab held, every piece comes loose (they part a little and sway, as icons do when a phone's home screen
// is being arranged) and a line says what can be done: a piece dragged out stands where it is let go; brought onto or near
// another glass it joins it at the nearer end (that end lights up first); a tab tapped turns its glass a quarter clockwise
// (the icons stay upright). 다 됐어요, or a tap anywhere else, and they are tools again. Out of arranging only the tab
// listens (and, where a set says so, a piece held), so drawing never moves a piece.

import { h, closeOnOutside, flashHint } from "./dom.js";
import { wholeLayout, putPiece, putStack, turnStack, clearSpot, turnThere } from "../core/pieces.js";

const HOLD_MS = 450;
const MOVE_PX = 8;
const SNAP_PX = 30;
/** How far from the screen's edge a glass keeps. */
export const EDGE = 8;
/** Let go this near the side of the screen, a glass that stands up goes right to it. */
const MAGNET_PX = 34;

const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch { /* not every device buzzes */ } };
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The pieces of one stack into its glass, a separator between those shown. */
export function fillStack(el, stack, parts, hidden) {
  const shown = stack.pieces.filter((p) => !hidden.has(p) && parts[p]?.length);
  const kids = [];
  for (const p of stack.pieces) {
    const on = shown.includes(p);
    if (on && shown.indexOf(p) > 0) kids.push(h("span", { class: "ink-sep", "aria-hidden": "true" }));
    kids.push(h("div", { class: "ink-piece", data: { piece: p }, hidden: !on }, ...(on ? parts[p] : [])));
  }
  let body = el.querySelector(":scope > .ink-stack");
  if (!body) {
    body = h("div", { class: "ink-stack" });
    el.prepend(body);
  }
  body.replaceChildren(...kids);
  return shown.length;
}

/** The small tab a glass is taken by. */
export function glassTab() {
  return h("button", { class: "ink-tab", type: "button", "aria-label": "조각 손잡이: 끌면 옮기고, 꾹 누르면 떼고 붙이고 돌려요" }, h("span", { class: "ink-tab-grip", "aria-hidden": "true" }));
}

/**
 * set: what the pieces are (core/pieces.js INK_SET, BOARD_SET).
 * homes: one for each of the set's: { el (where its pieces lie), glass (what lights up as a piece comes near; el), side
 *   (the edge of it that lights: "top"/"bottom"; none: the nearer end), build(stack, parts, hidden) }.
 * read(), write(layout): where the arrangement is kept; read gives a whole layout, write(null) forgets it.
 * makeGlass(): the element of a glass standing by itself. host(): what it stands in. after: the element it comes after.
 * band(): { top, foot } it keeps between. clear(): rects it keeps off.
 * stands: true when a glass stands up at the sides and lies down elsewhere by itself.
 * holds: true when a piece held is taken too, not only its tab. carrying(on): something is in the hand, or no longer.
 * redraw(): builds the tools again. words, buttons: the line while arranging, and the caller's own buttons in it;
 * barTop(height): where that line stands (px from the top).
 */
export class GlassPieces {
  constructor(kit) {
    this.kit = kit;
    this.floats = [];
    this.arranging = false;
    this.bar = null;
    this.stopOutside = null;
    this.layout = null;
    this.parts = {};
    this.hidden = new Set();
    this.swallow = false;
    this.landing = null; // where a glass was let go: it runs from there to where it stands
    this.wired = [];
    for (const home of kit.homes) this.wire(home.el);
    this.onResize = () => this.stand();
    addEventListener("resize", this.onResize);
  }

  /** Every glass: the homes, then the ones standing by themselves (a stack's index in the layout). */
  glasses() {
    return [...this.kit.homes.map((x) => x.el), ...this.floats];
  }

  isHome(i) {
    return i < this.kit.homes.length;
  }

  /** Puts the pieces where they are kept. parts: each piece's buttons; hidden: pieces not shown now. */
  place(parts, hidden = new Set()) {
    const { kit } = this;
    this.parts = parts;
    this.hidden = hidden;
    this.layout = kit.read();
    const n = kit.homes.length;
    kit.homes.forEach((home, i) => {
      home.el.dataset.stack = String(i);
      home.build(this.layout.stacks[i], parts, hidden);
    });
    const floats = this.layout.stacks.slice(n);
    while (this.floats.length > floats.length) this.floats.pop().remove();
    const host = kit.host();
    floats.forEach((stack, k) => {
      let el = this.floats[k];
      // Kept from before, not made again (a finger may be on it).
      if (!el) {
        el = kit.makeGlass();
        this.floats[k] = el;
        this.wire(el);
      }
      if (host && el.parentElement !== host) kit.after ? kit.after.after(el) : host.append(el);
      el.hidden = !!kit.away?.();
      el.dataset.stack = String(n + k);
      el.dataset.turn = String(stack.turn || 0);
      const shown = fillStack(el, stack, parts, hidden);
      if (!el.querySelector(":scope > .ink-tab")) el.append(glassTab());
      el.classList.toggle("empty", !shown);
    });
    this.mark();
    this.stand();
    this.land();
    kit.placed?.(this.layout);
  }

  mark() {
    for (const el of this.glasses()) el.classList.toggle("arranging", this.arranging);
  }

  /** The glasses where they were put (as shares of the screen), kept whole between the bars and off `clear`. */
  stand() {
    const { kit, layout } = this;
    if (!layout || !this.floats.length) return;
    const keep = this.floats.some((el) => !el.hidden) ? kit.clear() : [];
    const { top, foot } = kit.band();
    this.floats.forEach((el, k) => {
      const s = layout.stacks[kit.homes.length + k];
      if (!s || !el.isConnected) return;
      // One standing up is never taller than the band (its tools scroll within it instead).
      el.style.setProperty("--float-max", Math.max(80, Math.round(foot - top - EDGE * 2 - 18)) + "px");
      const w = el.offsetWidth;
      const hgt = el.offsetHeight;
      const low = top + EDGE;
      const at = clearSpot({ x: s.x * innerWidth, y: s.y * innerHeight }, { w, h: hgt }, keep,
        { left: EDGE, top: low, right: innerWidth - EDGE, bottom: Math.max(low + hgt, foot - EDGE) });
      el.style.left = Math.round(at.x) + "px";
      el.style.top = Math.round(at.y) + "px";
      el.dataset.at = at.x <= EDGE + 1 ? "left" : at.x + w >= innerWidth - EDGE - 1 ? "right" : "";
    });
  }

  /** A glass just let go runs the last bit to where it stands (or home), instead of jumping there. */
  land() {
    const from = this.landing;
    this.landing = null;
    if (!from || calm()) return;
    const el = this.glasses().find((g) => g.querySelector(`.ink-piece[data-piece="${from.piece}"]:not([hidden])`));
    const thing = !el ? null : this.floats.includes(el) ? el : el.querySelector(`.ink-piece[data-piece="${from.piece}"]`);
    if (!thing?.animate) return;
    const r = thing.getBoundingClientRect();
    const dx = from.x - (r.left + r.right) / 2;
    const dy = from.y - (r.top + r.bottom) / 2;
    if (Math.hypot(dx, dy) < 3) return;
    thing.animate([{ translate: `${dx}px ${dy}px`, scale: 1.04 }, { translate: "0 0", scale: 1 }], { duration: 320, easing: "cubic-bezier(0.22, 1.2, 0.36, 1)" });
  }

  // ---- the pieces come loose ----

  arrange(on) {
    if (this.arranging === on) return;
    this.arranging = on;
    this.mark();
    this.stopOutside?.();
    this.stopOutside = null;
    if (on) {
      this.bar = h("div", { class: "ink-arrange", id: "ink-arrange", role: "toolbar", "aria-label": "조각 옮기기" },
        h("span", { class: "ink-arrange-text", text: this.kit.words || "조각을 끌어 어디든 · 가까이 두면 붙어요 · 손잡이를 톡 = 90° 돌리기" }),
        h("span", { class: "ink-arrange-buttons" },
          ...(this.kit.buttons?.(() => this.arrange(false)) || []),
          h("button", { class: "chip", type: "button", id: "ink-arrange-reset", text: "처음대로", onclick: () => {
            this.kit.write(null);
            this.kit.redraw();
          } }),
          h("button", { class: "chip primary", type: "button", id: "ink-arrange-done", text: "다 됐어요", onclick: () => this.arrange(false) })));
      document.body.append(this.bar);
      const under = this.kit.barTop?.(this.bar.offsetHeight);
      if (under) this.bar.style.top = under + "px";
      const inside = (t) => !!t?.closest?.(".ink-arrange, .ink-ghost") || this.glasses().some((g) => g.contains(t));
      setTimeout(() => { if (this.arranging) this.stopOutside = closeOnOutside(inside, () => this.arrange(false), this.bar); }, 0);
    } else {
      this.bar?.remove();
      this.bar = null;
    }
    this.kit.arranged?.(on);
  }

  save(layout) {
    this.layout = layout;
    this.kit.write(layout);
    this.kit.redraw();
  }

  // ---- fingers ----

  wire(el) {
    // While arranging, every press on a glass is the arranging's (a tool does nothing then).
    const down = (e) => this.onDown(el, e);
    const click = (e) => {
      if (!this.arranging && !this.swallow) return;
      this.swallow = false;
      e.preventDefault();
      e.stopPropagation();
    };
    const menu = (e) => { if (this.arranging || e.target.closest?.(".ink-tab")) e.preventDefault(); };
    el.addEventListener("pointerdown", down, true);
    el.addEventListener("click", click, true);
    el.addEventListener("contextmenu", menu);
    this.wired.push(() => {
      el.removeEventListener("pointerdown", down, true);
      el.removeEventListener("click", click, true);
      el.removeEventListener("contextmenu", menu);
    });
  }

  onDown(el, e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // (A glass drawn about ends in no click: what was to be swallowed is over with the next press.)
    this.swallow = false;
    const tab = e.target.closest?.(".ink-tab");
    const piece = tab ? null : e.target.closest?.(".ink-piece")?.dataset.piece || null;
    if (!this.arranging && !tab && !(this.kit.holds && piece)) return;
    if (this.arranging || tab) e.preventDefault();
    if (this.arranging) e.stopPropagation();
    const g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, el, tab: !!tab, piece, was: this.arranging, held: this.arranging, drag: null, timer: 0 };
    if (!g.held) {
      // Held, the pieces come loose (and the press is not a tap on anything).
      g.timer = setTimeout(() => {
        g.held = true;
        this.swallow = true;
        buzz(10);
        this.arrange(true);
      }, HOLD_MS);
    }
    const end = () => {
      clearTimeout(g.timer);
      removeEventListener("pointermove", move, true);
      removeEventListener("pointerup", up, true);
      removeEventListener("pointercancel", cancel, true);
    };
    const move = (ev) => {
      if (ev.pointerId !== g.id) return;
      const d = Math.hypot(ev.clientX - g.x0, ev.clientY - g.y0);
      if (!g.held) {
        if (d <= MOVE_PX) return;
        // A piece moved before it was held is not ours; the tab is a handle: taken and moved, its glass comes along.
        if (!g.tab) return void end();
        clearTimeout(g.timer);
        g.held = true;
        this.swallow = true;
        buzz(8);
      }
      ev.preventDefault();
      if (!g.drag && d > MOVE_PX) {
        g.drag = this.lift(g, ev);
        if (g.drag) this.kit.carrying?.(true);
      }
      if (g.drag) this.carry(g.drag, ev);
    };
    const up = (ev) => {
      if (ev.pointerId !== g.id) return;
      end();
      if (g.drag) {
        this.drop(g.drag);
        return void this.kit.carrying?.(false);
      }
      if (!g.tab) return;
      // A tap on a tab: while arranging its glass turns a quarter; else it says what the tab is for.
      if (g.was) this.turn(el);
      else if (!g.held) this.tell(tab);
    };
    const cancel = (ev) => {
      if (ev.pointerId !== g.id) return;
      end();
      if (!g.drag) return;
      if (g.drag.own) g.drag.ghost.remove();
      this.kit.carrying?.(false);
      this.unlight();
      this.kit.redraw();
    };
    addEventListener("pointermove", move, true);
    addEventListener("pointerup", up, true);
    addEventListener("pointercancel", cancel, true);
  }

  tell(tab) {
    this.swallow = false;
    const r = tab.getBoundingClientRect();
    flashHint("끌면 옮겨지고, 꾹 누르면 떼고 붙이고 돌려요", { at: { x: r.left + r.width / 2, y: r.top }, long: true });
  }

  /** A piece (or a whole glass, by its tab) lifted to follow the finger. */
  lift(g, ev) {
    const index = Number(g.el.dataset.stack) || 0;
    const kind = g.tab ? "stack" : "piece";
    if (kind === "stack" && !this.isHome(index)) {
      // One standing by itself moves itself.
      const r = g.el.getBoundingClientRect();
      g.el.classList.add("lifted");
      return this.held({ kind, index, piece: null, ghost: g.el, own: false, target: null }, r, ev);
    }
    // One piece, or a home's whole: lifted into a glass of its own that follows the finger.
    const from = g.el.querySelectorAll(".ink-piece:not([hidden])");
    const moving = kind === "piece" ? [...from].filter((p) => p.dataset.piece === g.piece) : [...from];
    if (!moving.length) return null;
    const box = moving.map((p) => p.getBoundingClientRect());
    const r = { left: Math.min(...box.map((b) => b.left)), top: Math.min(...box.map((b) => b.top)), right: Math.max(...box.map((b) => b.right)), bottom: Math.max(...box.map((b) => b.bottom)) };
    const ghost = this.kit.makeGlass();
    ghost.classList.add("ink-ghost", "lifted");
    ghost.setAttribute("aria-hidden", "true");
    ghost.dataset.turn = this.isHome(index) && this.kit.stands ? "270" : g.el.dataset.turn || "0";
    const body = h("div", { class: "ink-stack" });
    moving.forEach((p, i) => { if (i) body.append(h("span", { class: "ink-sep", "aria-hidden": "true" })); body.append(p); });
    ghost.append(body);
    document.body.append(ghost);
    ghost.style.left = r.left + "px";
    ghost.style.top = r.top + "px";
    this.kit.lifted?.(index, kind === "piece" ? [g.piece] : moving.map((p) => p.dataset.piece));
    return this.held({ kind, index, piece: g.piece, ghost, own: true, target: null }, r, ev);
  }

  /** Where in it the finger holds a lifted glass: kept as it turns, so it never slips out from under the finger. */
  held(drag, r, ev) {
    const w = drag.ghost.offsetWidth;
    const hgt = drag.ghost.offsetHeight;
    drag.fx = Math.max(0.06, Math.min(0.94, (ev.clientX - r.left) / Math.max(1, r.right - r.left)));
    drag.fy = Math.max(0.06, Math.min(0.94, (ev.clientY - r.top) / Math.max(1, r.bottom - r.top)));
    drag.w = w;
    drag.h = hgt;
    return drag;
  }

  carry(drag, ev) {
    if (this.kit.stands) {
      const now = Number(drag.ghost.dataset.turn) || 0;
      const lying = now === 90 || now === 270;
      const want = turnThere(ev.clientX, ev.clientY, innerWidth, innerHeight, lying ? 270 : 0);
      if ((want === 270) !== lying) {
        // It stands up at the side and lies down in the middle; the finger keeps the same tool under it.
        const along = lying ? drag.fx : drag.fy;
        drag.ghost.dataset.turn = String(want);
        drag.w = drag.ghost.offsetWidth;
        drag.h = drag.ghost.offsetHeight;
        drag.fx = want === 270 ? along : 0.5;
        drag.fy = want === 270 ? 0.5 : along;
        if (!calm()) drag.ghost.animate?.([{ opacity: 0.55, scale: 0.86 }, { opacity: 1, scale: 1.05 }], { duration: 220, easing: "cubic-bezier(0.22, 1.2, 0.36, 1)" });
        this.kit.turned?.(drag.ghost);
        buzz(5);
      }
    }
    const left = ev.clientX - drag.fx * drag.w;
    const top = ev.clientY - drag.fy * drag.h;
    drag.ghost.style.left = left + "px";
    drag.ghost.style.top = top + "px";
    drag.at = { left, top };
    const cx = left + drag.w / 2;
    const cy = top + drag.h / 2;
    drag.target = this.near(drag, cx, cy, ev);
    this.unlight();
    const t = drag.target;
    if (t) {
      t.glass.classList.add("snap");
      t.glass.dataset.snap = t.side;
    }
  }

  /** The glass a carried one would join there, and at which end: { i, end, glass, side }. */
  near(drag, cx, cy, ev) {
    const { kit } = this;
    const all = this.glasses();
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      if (el === drag.ghost || (drag.kind === "stack" && i === drag.index)) continue;
      const home = kit.homes[i];
      const glass = home?.glass || el;
      const b = glass.getBoundingClientRect();
      if (!b.width) continue;
      // (A home is joined by the finger itself coming onto it: its glass is wide, and the way past it is not into it.)
      const [px, py] = home?.side ? [ev.clientX, ev.clientY] : [cx, cy];
      const reach = home?.side ? 10 : SNAP_PX;
      if (px < b.left - reach || px > b.right + reach || py < b.top - reach || py > b.bottom + reach) continue;
      if (home?.side) return { i, end: home.end?.(drag) || "end", glass, side: home.side };
      const turn = Number(el.dataset.turn) || 0;
      const across = turn === 90 || turn === 270;
      const nearFirst = across ? cx < (b.left + b.right) / 2 : cy < (b.top + b.bottom) / 2;
      const side = across ? (nearFirst ? "left" : "right") : nearFirst ? "top" : "bottom";
      const end = { 0: { top: "start", bottom: "end" }, 180: { top: "end", bottom: "start" }, 90: { right: "start", left: "end" }, 270: { left: "start", right: "end" } }[turn][side];
      return { i, end, glass, side };
    }
    return null;
  }

  unlight() {
    for (const el of [...this.floats, ...this.kit.homes.map((x) => x.glass || x.el)]) {
      el.classList.remove("snap");
      delete el.dataset.snap;
    }
  }

  drop(drag) {
    const at = drag.at || { left: 0, top: 0 };
    let to;
    if (drag.target) to = { stack: drag.target.i, end: drag.target.end };
    else {
      let x = at.left / innerWidth;
      const turn = Number(drag.ghost.dataset.turn) || 0;
      if (this.kit.stands && turn % 180 === 0) {
        if (at.left < MAGNET_PX) x = 0;
        else if (at.left + drag.w > innerWidth - MAGNET_PX) x = 1;
      }
      to = { x, y: at.top / innerHeight, ...(this.kit.stands ? { turn } : {}) };
    }
    this.unlight();
    const piece = drag.piece || drag.ghost.querySelector(".ink-piece:not([hidden])")?.dataset.piece;
    this.landing = { piece, x: at.left + drag.w / 2, y: at.top + drag.h / 2 };
    if (drag.own) drag.ghost.remove();
    else drag.ghost.classList.remove("lifted");
    const layout = drag.kind === "piece" ? putPiece(this.layout, drag.piece, to) : putStack(this.layout, drag.index, to);
    buzz(6);
    this.save(layout);
  }

  turn(el) {
    const i = Number(el.dataset.stack) || 0;
    if (this.isHome(i)) {
      // A home keeps its place; a piece taken off it turns.
      el.animate?.([{ translate: "0 0" }, { translate: "0 -4px" }, { translate: "0 0" }], { duration: 220 });
      return;
    }
    this.save(turnStack(this.layout, i));
    if (!calm()) el.animate?.([{ rotate: "-90deg" }, { rotate: "0deg" }], { duration: 280, easing: "cubic-bezier(0.34, 1.4, 0.64, 1)" });
  }

  /** The room is going: the glasses by themselves and the arranging line go too. */
  release() {
    this.stopOutside?.();
    this.bar?.remove();
    for (const el of this.floats) el.remove();
    this.floats = [];
    for (const off of this.wired) off();
    removeEventListener("resize", this.onResize);
  }
}

/** A layout read from the store, whole for its set. */
export const readLayout = (store, key, set) => {
  const kept = store.get(key, null);
  return kept ? wholeLayout(kept, set) : null;
};
