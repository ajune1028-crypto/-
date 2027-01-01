// Pieces of glass one arranges by hand: the brush rail's parts (ui/ink-pieces.js) and the whiteboard's 모드 and 작은 도구
// (ui/board-pieces.js), one way for all of them. The owner (27 November, of the brush rail): "겹쳤을때는 끝부분에꺼가 좀
// 튀어나오는데 그거 꾹 누르면 뭐가 뜨고 거기서 각자거를 빼고… 어디다가 눌 수도 있고 다시 조립할 수도… 90도마다… 가까이 두면
// 마찬가지로 곂칠수도"; 25 December, of the modes: "우리가 브러쉬나 막 그런 거에 끝쪽에 뭐 나와있고… 누르면 뭐 변형할 수 있고 넣고
// 막 그런 거와 같이 만들어줘". A room is one's own house, and this is hanging a thing on another wall.
//
// Each stack of pieces is one glass with a small tab sticking out of its end. The tab taken and moved, its glass goes with
// the finger. A piece held is in the hand at once, that one alone (the owner, 31 December: "하나하나 못하는 문제가 있고"; where a
// set says so: a brush held means something else). While it is there its own place keeps it, faintly: that is where it belongs,
// and what belongs there (the same day, of an empty dashed box in the bar at the foot: "거기에 뭐 넣는것인지 뭐하는것인지"); the
// spot it will stand at shows under it. Let go, it is done.
// A line is a place (the owner, 1 January, of the thin lines between the brush rail's parts, which went as soon as they were
// loose: "원래 있는데 저거 없어지거든. 저거를 저기 사이에도 있게하고 즉 저기에도 넣을 수 있다로… 넣으려고 하면 저기에 또 빛나고"): while
// something is in the hand every place it could go into is a line, in front of each piece and after the last, and the one it
// would go into now is lit, longer than the glass is wide, so that neither the finger nor the piece hides it.
// The tab tapped or held: every piece comes loose (they sway, as icons do when a phone's home screen is being arranged), a
// finger simply draws one off, and a glass standing by itself has 돌리기 (a quarter clockwise, the icons stay upright) and
// 제자리로 (back in one press) at its end. The room's title says so meanwhile (ui/room-plate.js): ‹ there, or a tap anywhere
// else, and they are tools again; all is kept as it is put. Out of arranging only the tab listens (and a piece held), so
// drawing never moves a piece.

import { h, icon, setChildren, swallowPress } from "./dom.js";
import { plateIn } from "./room-plate.js";
import { wholeLayout, putPiece, putStack, turnStack, sendHome, clearSpot, turnThere, oneOf, bunchOf } from "../core/pieces.js";

const HOLD_MS = 450;
const MOVE_PX = 8;
/** What is in the hand goes into a glass this near its side, or its end. */
const SIDE_PX = 28;
const END_PX = 38;
/** The place it would go into now is left for another only when that one is this much nearer. */
const STICK_PX = 9;
/** The lit line reaches this far out of the glass on both sides; what stands beside it makes this much room. */
const REACH_PX = 15;
const PART_PX = 5;
/** How far from the screen's edge a glass keeps. */
export const EDGE = 8;
/** Let go this near the side of the screen, a glass that stands up goes right to it. */
const MAGNET_PX = 34;
/** Let go this near a home of its own (the bar at the foot, the line under the title), a piece goes into it. */
const HOME_PX = 30;
const FLOW = "cubic-bezier(0.32, 0.72, 0, 1)";

const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch { /* not every device buzzes */ } };
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const middle = (r) => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });
const around = (rects) => ({ left: Math.min(...rects.map((r) => r.left)), top: Math.min(...rects.map((r) => r.top)), right: Math.max(...rects.map((r) => r.right)), bottom: Math.max(...rects.map((r) => r.bottom)) });

/** A thing's place while it is away: itself, faint, and nothing to press. */
function faint(el) {
  const c = el.cloneNode(true);
  for (const x of [c, ...c.querySelectorAll("[id]")]) x.removeAttribute("id");
  c.removeAttribute("data-piece");
  c.hidden = false;
  c.inert = true;
  c.setAttribute("aria-hidden", "true");
  c.classList.add("hollow");
  return c;
}

/** A line across a glass, at { x, y, w, h } (one of the two is 0: how long it is, and how thick is the look's). */
function setLine(el, { x, y, w, h: tall }) {
  el.classList.toggle("up", !w);
  Object.assign(el.style, { translate: `${x.toFixed(1)}px ${y.toFixed(1)}px`, [w ? "width" : "height"]: (w || tall).toFixed(1) + "px", [w ? "height" : "width"]: "" });
}

/** A glass that has just grown or shrunk goes there as one drop, from its old size. */
function flow(el, was) {
  const now = [el.offsetWidth, el.offsetHeight];
  if (!was[0] || !now[0] || !el.animate || calm() || (Math.abs(was[0] - now[0]) < 3 && Math.abs(was[1] - now[1]) < 3)) return;
  el.animate([{ width: was[0] + "px", height: was[1] + "px" }, { width: now[0] + "px", height: now[1] + "px" }], { duration: 240, easing: FLOW });
}

/** The pieces of one stack into its glass, a separator between those shown. */
export function fillStack(el, stack, parts, hidden) {
  const shown = stack.pieces.filter((p) => !hidden.has(p) && parts[p]?.length);
  const kids = [];
  for (const p of stack.pieces) {
    const on = shown.includes(p);
    // (Single tools of one bunch stand together as they do among the others, with no line between them.)
    const before = shown[shown.indexOf(p) - 1];
    if (on && before && !(bunchOf(p) && bunchOf(p) === bunchOf(before))) kids.push(h("span", { class: "ink-sep", "aria-hidden": "true" }));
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
  return h("button", { class: "ink-tab", type: "button", "aria-label": "손잡이: 끌면 옮기고, 누르면 하나씩 떼어 놓아요" }, h("span", { class: "ink-tab-grip", "aria-hidden": "true" }));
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
 * redraw(): builds the tools again. acts(names, done): what else can be done with a glass that holds those pieces, as
 * { act, sign, text, run } (done() ends the arranging). arranged(on): the pieces are loose, or tools again. fit(): a place has
 * opened or closed in a home.
 */
export class GlassPieces {
  constructor(kit) {
    this.kit = kit;
    this.floats = [];
    this.arranging = false;
    this.sign = null; // the room's title, saying that the tools are being moved
    this.stopOutside = null;
    this.layout = null;
    this.bunches = {}; // pieces made of single things: { name: { el, each } }
    this.swallow = false;
    this.hand = null; // what a finger carries
    this.landing = null; // where things were let go: they run from there to where they stand
    this.about = null; // while loose, the pieces one is working on: what can be done stands at their glass only
    this.flowing = false; // the arrangement has just changed by hand: the homes run to their new width
    this.wired = [];
    // (No home with an edge of its own to light: the order in it is by hand, and what is taken from it leaves its place open.)
    this.byHand = !kit.homes.some((home) => home.side);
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

  /**
   * Puts the pieces where they are kept. given: each piece's buttons, or { el, each } of a bunch (el holds those of `each` that
   * do not stand by themselves); away: pieces not shown now.
   */
  place(given, away = new Set()) {
    const { kit } = this;
    // (Something is in the hand: what changed is drawn when it is let go.)
    if (this.hand) return;
    this.layout = kit.read();
    const { parts, hidden } = this.spread(given, away);
    const n = kit.homes.length;
    const were = kit.homes.map((home) => home.glass || home.el).map((el) => [el, [el.offsetWidth, el.offsetHeight]]);
    const stood = this.flowing ? this.where() : null;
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
    for (const b of Object.values(this.bunches)) b.el.closest(".ink-piece")?.classList.add("bunch");
    this.mark();
    this.stand();
    kit.placed?.(this.layout);
    if (stood) this.glide(stood);
    this.land();
    if (this.flowing) for (const [el, was] of were) flow(el, was);
    this.flowing = false;
  }

  /** Where the middle of each piece in a glass is now, by its name. */
  where() {
    const at = new Map();
    for (const el of this.glasses()) for (const p of el.querySelectorAll(".ink-piece[data-piece]:not([hidden])")) at.set(p.dataset.piece, middle(p.getBoundingClientRect()));
    return at;
  }

  /** The others make way: each glides from where it stood to where it stands (what was in the hand lands by itself). */
  glide(stood) {
    if (calm()) return;
    for (const [name, now] of this.where()) {
      const was = stood.get(name);
      if (!was || this.landing?.each.has(name)) continue;
      const [dx, dy] = [was.x - now.x, was.y - now.y];
      if (Math.hypot(dx, dy) < 2) continue;
      this.thing(name)?.animate?.([{ translate: `${dx}px ${dy}px` }, { translate: "0 0" }], { duration: 260, easing: FLOW });
    }
  }

  /** The bunches' things: those standing by themselves become pieces of their own, the rest stay in the bunch. */
  spread(given, away) {
    const named = new Set(this.layout.stacks.flatMap((s) => s.pieces));
    const parts = { ...given };
    const hidden = new Set(away);
    this.bunches = {};
    for (const [name, part] of Object.entries(given)) {
      if (!part?.each) continue;
      this.bunches[name] = part;
      const rest = part.each.filter((b) => !named.has(oneOf(name, b.id)));
      for (const b of part.each) if (!rest.includes(b)) parts[oneOf(name, b.id)] = [b];
      // (`fixed`: what the bunch has besides its things: the mark that runs to the chosen one.)
      setChildren(part.el, [...(part.fixed || []), ...rest]);
      part.el.hidden = !rest.length;
      parts[name] = [part.el];
      if (!rest.length) hidden.add(name);
    }
    return { parts, hidden };
  }

  /** While the pieces are loose, what can be done with a glass stands at its end: a glass by itself has 돌리기 and 제자리로 where its tab was. */
  mark() {
    for (const el of this.glasses()) {
      el.classList.toggle("arranging", this.arranging);
      el.querySelector(":scope > .piece-acts")?.remove();
      const names = this.arranging && !el.classList.contains("empty") ? this.shown(el) : [];
      const list = names.some((p) => this.about?.includes(p)) ? this.actsOf(el) : [];
      el.classList.toggle("acting", !!list.length);
      if (list.length) el.append(h("div", { class: "piece-acts", role: "group" }, ...list.map(({ act, sign, text }) =>
        h("button", { class: "piece-act", type: "button", data: { act } }, icon(sign), h("span", { text })))));
    }
    this.sign?.changed(this.changed());
    this.lean();
  }

  /** Something is not where it usually is: another glass, or another order. */
  changed() {
    const rank = (p) => this.kit.set.pieces.indexOf(p);
    return this.floats.length > 0 || this.layout.stacks.some((s) => s.pieces.some((p, i) => i > 0 && !bunchOf(p) && rank(p) < rank(s.pieces[i - 1])));
  }

  /** The pieces seen in a glass now. */
  shown(el) {
    return [...el.querySelectorAll(".ink-piece:not([hidden])")].map((p) => p.dataset.piece).filter(Boolean);
  }

  /** What can be done with a glass: { act, sign, text, run }. A set may have its own for a piece (모드 꾸미기). */
  actsOf(el) {
    const names = this.shown(el);
    const own = this.kit.acts?.(names, () => this.arrange(false)) || [];
    if (!this.floats.includes(el)) return own;
    // (One tool by itself looks the same whichever way it is turned.)
    const single = names.length === 1 && !!bunchOf(names[0]);
    return [...own, !single && { act: "turn", sign: "turn", text: "돌리기", run: () => this.turn(el) }, { act: "home", sign: "home", text: "제자리로", run: () => this.goHome(el) }].filter(Boolean);
  }

  /** They stand under their glass, or over it, or (it is as tall as there is room) at its foot beside it: never on the room's bars, nor past the sides. */
  lean() {
    if (!this.arranging) return;
    const { top, foot } = this.kit.band();
    for (const el of this.glasses()) {
      const acts = el.querySelector(":scope > .piece-acts");
      if (!acts) continue;
      const r = el.getBoundingClientRect();
      const [w, tall] = [acts.offsetWidth, acts.offsetHeight + 8];
      const at = r.bottom + tall <= foot ? "under" : r.top - tall >= top ? "over" : "beside";
      acts.dataset.at = at;
      const left = at !== "beside" ? Math.max(EDGE, Math.min(innerWidth - EDGE - w, (r.left + r.right - w) / 2)) : r.right + w + 8 + EDGE <= innerWidth ? r.right + 8 : r.left - w - 8;
      acts.style.left = Math.round(left - r.left) + "px";
    }
  }

  /** The element of a piece where it is now; for a single, itself (among the others, or the glass's own piece). */
  thing(name) {
    const bunch = this.bunches[bunchOf(name)];
    const one = bunch?.each.find((b) => oneOf(bunchOf(name), b.id) === name);
    if (one && one.parentElement === bunch.el) return one;
    for (const el of [...this.glasses(), this.hand?.ghost]) {
      const p = el?.querySelector(`.ink-piece[data-piece="${CSS.escape(name)}"]:not([hidden])`);
      if (p) return p;
    }
    return null;
  }

  /** The glasses where they were put (as shares of the screen), kept whole between the bars and off `clear`. */
  stand() {
    const { kit, layout } = this;
    if (!layout || !this.floats.length) return;
    const keep = this.floats.some((el) => !el.hidden) ? [...kit.clear()] : [];
    const { top, foot } = kit.band();
    this.floats.forEach((el, k) => {
      const s = layout.stacks[kit.homes.length + k];
      if (!s || !el.isConnected || el === this.hand?.ghost) return;
      // One standing up is never taller than the band (its tools scroll within it instead).
      el.style.setProperty("--float-max", Math.max(80, Math.round(foot - top - EDGE * 2 - 18)) + "px");
      const w = el.offsetWidth;
      const hgt = el.offsetHeight;
      const at = this.spot({ x: s.x * innerWidth, y: s.y * innerHeight }, w, hgt, keep, { top, foot });
      el.style.left = Math.round(at.x) + "px";
      el.style.top = Math.round(at.y) + "px";
      el.dataset.at = at.x <= EDGE + 1 ? "left" : at.x + w >= innerWidth - EDGE - 1 ? "right" : "";
      // (Tools of another mode may come to stand near these: the next keeps off this one.)
      if (w && !el.hidden) keep.push({ left: at.x, top: at.y, right: at.x + w, bottom: at.y + hgt });
    });
    this.lean();
  }

  /** Where a glass of that size stands when it is wanted at `want`: whole, between the bars, off `keep`. */
  spot(want, w, hgt, keep, { top, foot }) {
    const low = top + EDGE;
    return clearSpot(want, { w, h: hgt }, keep, { left: EDGE, top: low, right: innerWidth - EDGE, bottom: Math.max(low + hgt, foot - EDGE) });
  }

  /** Things just let go run the last bit to where they stand (or home), instead of jumping there. */
  land() {
    const from = this.landing;
    this.landing = null;
    if (!from || calm()) return;
    const done = new Set();
    for (const [name, at] of from.each) {
      const t = this.thing(name);
      const glass = t && this.floats.find((g) => g.contains(t));
      const whole = glass && [...glass.querySelectorAll(".ink-piece:not([hidden])")].every((p) => from.each.has(p.dataset.piece));
      const el = whole ? glass : t;
      if (!el?.animate || done.has(el)) continue;
      done.add(el);
      const to = middle(el.getBoundingClientRect());
      const [dx, dy] = [(whole ? from.x : at.x) - to.x, (whole ? from.y : at.y) - to.y];
      if (Math.hypot(dx, dy) < 3) continue;
      if (!whole && from.look) {
        // (A stack cuts off what is outside it: what was in the hand goes there over everything, and is it when it is in.)
        const look = from.look;
        from.look = null;
        document.body.append(look);
        const end = middle(look.getBoundingClientRect());
        look.animate([{ translate: "0 0", scale: 1.05, opacity: 1 }, { opacity: 1, offset: 0.7 }, { translate: `${to.x - end.x - (at.x - from.x)}px ${to.y - end.y - (at.y - from.y)}px`, scale: 0.94, opacity: 0 }], { duration: 230, easing: FLOW, fill: "forwards" }).finished.finally(() => look.remove());
        el.animate([{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1 }], { duration: 230 });
        continue;
      }
      el.animate([{ translate: `${dx}px ${dy}px`, scale: 1.04 }, { translate: "0 0", scale: 1 }], { duration: 320, easing: "cubic-bezier(0.22, 1.2, 0.36, 1)" });
    }
  }

  /** Where a carried glass and each thing in it are now, and what it looks like, for land(). */
  from(ghost) {
    const each = new Map();
    for (const p of ghost.querySelectorAll(".ink-piece:not([hidden])")) if (p.dataset.piece) each.set(p.dataset.piece, middle(p.getBoundingClientRect()));
    const r = ghost.getBoundingClientRect();
    const look = calm() ? null : faint(ghost);
    if (look) {
      look.className = ghost.className + " landing";
      Object.assign(look.style, { left: ghost.offsetLeft + "px", top: ghost.offsetTop + "px" });
      for (const x of look.querySelectorAll(":scope > :is(.ink-tab, .piece-acts)")) x.remove();
    }
    return { ...middle(r), each, look };
  }

  // ---- the pieces come loose ----

  /** on: every piece loose; el: the glass whose tab was pressed (what can be done with it stands at its end). */
  arrange(on, el = null) {
    this.about = on && el ? this.shown(el) : null;
    if (this.arranging === on) return void this.mark();
    this.arranging = on;
    this.stopOutside?.();
    this.stopOutside = null;
    if (on) {
      // The title of the room says so, in its own glass; ‹ there leaves the arranging and not the room (the owner, 1 January:
      // "제목 저거 칸에 딱 맞게 변경되게", "나가는 버튼 원래 있던거 그거 있게해주고… 누르면 방이나가지는게 아니라. 그 편집창이 나가지는거로").
      const plate = plateIn(this.kit.host());
      this.sign = plate?.arranging({ reset: () => this.reset(), done: () => this.arrange(false) }) || null;
      // A press anywhere else, the bar at the foot too (its tools have stepped back), only ends it.
      const down = (e) => {
        if ((e.pointerType === "touch" && !e.isPrimary) || e.target.closest?.(".ink-ghost") || this.sign?.el.contains(e.target) || this.glasses().some((g) => g.contains(e.target))) return;
        swallowPress(e);
        this.arrange(false);
      };
      addEventListener("pointerdown", down, true);
      this.stopOutside = () => removeEventListener("pointerdown", down, true);
    } else {
      this.sign?.close();
      this.sign = null;
    }
    this.mark();
    this.kit.arranged?.(on);
  }

  save(layout) {
    this.layout = layout;
    this.kit.write(layout);
    this.flowing = true;
    this.kit.redraw();
  }

  /** 처음대로: the glasses by themselves go back into their places, and nothing of the arrangement is kept. */
  reset() {
    this.fly(this.floats.filter((el) => !el.classList.contains("empty")), () => {
      this.kit.write(null);
      this.flowing = true;
      this.kit.redraw();
    });
  }

  /** 제자리로: one glass goes back into its own place. */
  goHome(el) {
    const i = Number(el.dataset.stack) || 0;
    this.fly([el], () => this.save(sendHome(this.layout, i, this.kit.set)));
  }

  /** Glasses run into the places their things belong to (which open for them); then: what is kept, when they are in. */
  fly(glasses, then) {
    if (this.hand) return;
    const trips = [];
    this.kit.carrying?.(true);
    const homes = this.kit.homes.map((x) => x.glass || x.el).map((el) => [el, [el.offsetWidth, el.offsetHeight]]);
    for (const ghost of glasses) {
      const drag = { ghost, names: [...ghost.querySelectorAll(".ink-piece:not([hidden])")].map((p) => p.dataset.piece), index: Number(ghost.dataset.stack) || 0, hollows: [] };
      this.hand = drag;
      this.open(drag, null);
      if (drag.hollows.length) trips.push([ghost, drag]);
    }
    this.kit.fit?.();
    const ends = trips.map(([, drag]) => around(drag.hollows.map((x) => x.getBoundingClientRect())));
    for (const [el, was] of homes) flow(el, was);
    const end = () => {
      if (!this.hand) return;
      this.hand = null;
      this.kit.carrying?.(false);
      then();
    };
    buzz(6);
    if (calm() || !trips.length) return void end();
    const runs = trips.map(([ghost], i) => {
      const to = ends[i];
      const a = ghost.getBoundingClientRect();
      const [p, q] = [middle(a), middle(to)];
      return ghost.animate([{ translate: "0 0", scale: 1, opacity: 1 }, { translate: `${q.x - p.x}px ${q.y - p.y}px`, scale: Math.max(0.4, Math.min(1, (to.bottom - to.top) / Math.max(1, a.bottom - a.top))), opacity: 0.4 }],
        { duration: 300, easing: FLOW, fill: "forwards" });
    });
    Promise.allSettled(runs.map((r) => r.finished)).then(() => { end(); for (const r of runs) r.cancel(); });
  }

  // ---- fingers ----

  wire(el) {
    // While arranging, every press on a glass is the arranging's (a tool does nothing then).
    const down = (e) => this.onDown(el, e);
    const click = (e) => {
      // (Pressed with a key: there was no finger to hear it from.)
      const key = e.detail === 0 && e.target.closest?.(".ink-tab, .piece-act");
      if (key) {
        if (key.dataset.act) this.act(el, key.dataset.act);
        else this.arrange(!this.arranging, el);
      } else if (!this.arranging && !this.swallow) return;
      this.swallow = false;
      e.preventDefault();
      e.stopPropagation();
    };
    const menu = (e) => { if (this.arranging || this.hand || e.target.closest?.(".ink-tab")) e.preventDefault(); };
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
    const tab = e.target.closest?.(".ink-tab, .piece-acts");
    const piece = tab ? null : this.pieceAt(e);
    if (this.hand || (!this.arranging && !tab && !(this.kit.holds && piece))) return;
    if (this.arranging || tab) e.preventDefault();
    if (this.arranging) e.stopPropagation();
    const g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, last: e, el, tab: !!tab, act: e.target.closest?.(".piece-act")?.dataset.act, piece, was: this.arranging, held: this.arranging, moved: false, drag: null, timer: 0 };
    if (!g.held) {
      // Held: by its tab, every piece comes loose; a piece itself is in the hand, that one alone. (And the press is not a tap on anything.)
      g.timer = setTimeout(() => {
        g.held = true;
        this.swallow = true;
        buzz(10);
        if (g.tab) this.arrange(true, el);
        else this.take(g);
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
      g.last = ev;
      const far = Math.hypot(ev.clientX - g.x0, ev.clientY - g.y0) > MOVE_PX;
      if (!g.held) {
        if (!far) return;
        // A piece moved before it was held is not ours; the tab is a handle: taken and moved, its glass comes along.
        if (!g.tab) return void end();
        clearTimeout(g.timer);
        g.held = true;
        this.swallow = true;
        buzz(8);
      }
      ev.preventDefault();
      g.moved ||= far;
      if (!g.drag && far) this.take(g);
      else if (g.drag) this.carry(g.drag, ev);
    };
    const up = (ev) => {
      if (ev.pointerId !== g.id) return;
      end();
      if (g.drag) {
        if (g.moved) return void this.drop(g.drag);
        // Held and let go where it was: it is back, and nothing opens (the owner, 26 December: "맨 끝에 있는 꼬다리… 를 꾹 누르는 게
        // 아니라 그냥 꾹 누르면은 바로 뭐 변경 가능하게 뭐가 나오는데… 버그인 것 같아"). Only the tab loosens them.
        return void this.back(g.drag);
      }
      // A tap on the tab: loose, or tools again. A tap on what stands in its place meanwhile.
      if (g.act) this.act(el, g.act);
      else if (tab?.matches(".ink-tab") && !g.moved && (g.was || !g.held)) {
        this.swallow = true;
        // (Loose already, another glass's tab: that one is worked on now.)
        const another = g.was && !this.shown(el).some((p) => this.about?.includes(p));
        this.arrange(!g.was || another, el);
      }
    };
    const cancel = (ev) => {
      if (ev.pointerId !== g.id) return;
      end();
      if (g.drag) this.back(g.drag);
    };
    addEventListener("pointermove", move, true);
    addEventListener("pointerup", up, true);
    addEventListener("pointercancel", cancel, true);
  }

  act(el, what) {
    this.actsOf(el).find((x) => x.act === what)?.run();
  }

  /** The piece under a press; in a bunch the single thing (for a press between two, the nearer). */
  pieceAt(e) {
    const p = e.target.closest?.(".ink-piece")?.dataset.piece || null;
    const bunch = p && this.bunches[p];
    if (!bunch) return p;
    let best = null;
    for (const b of bunch.each) {
      if (b.parentElement !== bunch.el) continue;
      const m = middle(b.getBoundingClientRect());
      const d = Math.hypot(m.x - e.clientX, m.y - e.clientY);
      if (!best || d < best.d) best = { b, d };
    }
    return best ? oneOf(p, best.b.id) : p;
  }

  /** Into the hand: the piece, or the whole glass. Its places open, and the room knows. */
  take(g) {
    const drag = this.lift(g, g.last);
    if (!drag) return;
    g.drag = drag;
    this.hand = drag;
    const { kit } = this;
    kit.carrying?.(true);
    const glasses = this.glasses().map((el, i) => kit.homes[i]?.glass || el);
    const were = glasses.map((el) => [el.offsetWidth, el.offsetHeight]);
    if (!this.byHand) this.open(drag, null);
    kit.fit?.();
    this.stand();
    // (Where each glass is and each place in it, asked once: nothing the finger aims at moves while it is in the hand.)
    drag.rects = glasses.map((el) => el.getBoundingClientRect());
    drag.slots = this.slots(drag);
    drag.light = h("i", { class: "piece-light" });
    drag.lines = h("div", { class: "piece-lines", "aria-hidden": "true" }, drag.slots.filter((s) => s.line).map((s) => {
      const line = h("i", { class: "piece-line" });
      setLine(line, s.line);
      return line;
    }), drag.light);
    document.body.append(drag.lines);
    drag.room = { keep: [...kit.clear(), ...this.floats.filter((el) => el !== drag.ghost && !el.hidden && !el.classList.contains("empty")).map((el) => el.getBoundingClientRect())], band: kit.band() };
    drag.spot = h("div", { class: "piece-spot", hidden: true, "aria-hidden": "true" });
    document.body.append(drag.spot);
    if (kit.stands) {
      // The two sides show themselves as a line each: good places to put it, wherever else it may go.
      const { top, foot } = drag.room.band;
      drag.sides = ["left", "right"].map((side) => h("div", { class: "piece-side", data: { side }, "aria-hidden": "true", style: { top: Math.round(top + 18) + "px", height: Math.round(Math.max(40, foot - top - 36)) + "px" } }));
      document.body.append(...drag.sides);
    }
    glasses.forEach((el, i) => { if (el !== drag.ghost) flow(el, were[i]); });
    this.carry(drag, g.last);
  }

  /** A piece (or a whole glass, by its tab) lifted to follow the finger. */
  lift(g, ev) {
    const index = Number(g.el.dataset.stack) || 0;
    const here = [...g.el.querySelectorAll(".ink-piece:not([hidden])")];
    // (One standing alone is its glass: held by itself or by its tab, that is what moves.)
    const alone = !this.isHome(index) && here.length === 1 && here[0].dataset.piece === g.piece;
    const kind = g.tab || alone ? "stack" : "piece";
    if (kind === "stack" && !this.isHome(index)) {
      // One standing by itself moves itself.
      const r = g.el.getBoundingClientRect();
      g.el.classList.add("lifted");
      return this.held({ kind, index, piece: null, names: here.map((p) => p.dataset.piece), ghost: g.el, own: false, target: null, hollows: [] }, r, ev);
    }
    // One piece, or a home's whole: lifted into a glass of its own that follows the finger.
    const things = kind === "piece" ? [this.thing(g.piece)].filter(Boolean) : here;
    if (!things.length) return null;
    const r = around(things.map((t) => t.getBoundingClientRect()));
    // (Its place among the others stays open, itself faint in it, so nothing beside it moves.)
    const left = this.byHand ? things.map((t) => { const f = faint(t); t.before(f); return f; }) : [];
    const ghost = this.kit.makeGlass();
    ghost.classList.add("ink-ghost", "lifted");
    ghost.setAttribute("aria-hidden", "true");
    ghost.dataset.turn = this.isHome(index) && this.kit.stands ? "270" : g.el.dataset.turn || "0";
    const body = h("div", { class: "ink-stack" });
    things.forEach((t, i) => {
      if (i) body.append(h("span", { class: "ink-sep", "aria-hidden": "true" }));
      body.append(t.classList.contains("ink-piece") ? t : h("div", { class: "ink-piece", data: { piece: g.piece } }, t));
    });
    ghost.append(body);
    document.body.append(ghost);
    const drag = this.held({ kind, index, piece: g.piece, names: kind === "piece" ? [g.piece] : here.map((p) => p.dataset.piece), ghost, own: true, target: null, hollows: left }, r, ev);
    if (!calm()) ghost.animate?.([{ scale: 0.94 }, { scale: 1.05 }], { duration: 200, easing: "cubic-bezier(0.22, 1.2, 0.36, 1)" });
    return drag;
  }

  /**
   * The places of what is in the hand: its own (among its fellows, or in its home at its usual place there), or in the glass it
   * would join now, at that end. Each keeps it, faint.
   */
  open(drag, target) {
    for (const x of drag.hollows) x.remove();
    drag.hollows = [];
    const { kit } = this;
    const { set } = kit;
    const glasses = this.glasses();
    const put = (thing, body, next, glass) => {
      const f = faint(thing);
      body.insertBefore(f, next || null);
      for (let x = body; x && x !== glass; x = x.parentElement) x.hidden = false;
      glass.classList.remove("empty");
      drag.hollows.push(f);
    };
    // In the usual order, so that two that belong side by side are kept side by side.
    const rank = (name) => (bunchOf(name) ? this.bunches[bunchOf(name)]?.each.findIndex((b) => oneOf(bunchOf(name), b.id) === name) ?? -1 : set.pieces.indexOf(name));
    const names = [...drag.names].sort((a, b) => rank(a) - rank(b));
    const joins = target && glasses[target.i];
    for (const name of names) {
      const bunch = this.bunches[bunchOf(name)];
      const thing = bunch ? bunch.each[rank(name)] : drag.ghost.querySelector(`.ink-piece[data-piece="${CSS.escape(name)}"]`);
      if (!thing) continue;
      if (bunch) {
        const wrap = glasses.map((g) => g !== drag.ghost && g.querySelector(`.ink-piece[data-piece="${bunchOf(name)}"]`)).find(Boolean);
        const glass = wrap && glasses.find((g) => g.contains(wrap));
        if (wrap && (!joins || joins === glass)) {
          if (bunch.el.parentElement !== wrap) wrap.replaceChildren(bunch.el);
          wrap.classList.add("bunch");
          put(thing, bunch.el, bunch.each.slice(rank(name) + 1).find((b) => b.parentElement === bunch.el), glass);
          continue;
        }
      } else if (!joins) {
        const home = kit.homes[set.homes.indexOf(set.homeOf(name))].el;
        const body = home.querySelector(":scope > .ink-stack");
        if (body) put(thing, body, [...body.children].find((x) => x.dataset.piece && set.pieces.indexOf(x.dataset.piece) > rank(name)), home);
        continue;
      }
      const body = joins?.querySelector(":scope > .ink-stack");
      if (body) put(thing, body, target.end === "start" ? body.firstChild : null, joins);
    }
  }

  /**
   * The places what is in the hand could go into: in each glass whose order is by hand, in front of each piece and after the last.
   * { i, before (the piece it would stand in front of, null: last), at (along the glass), line ({ x, y, w, h }: across it), sides (what
   * stands before and after it) }, or { i, own, from, to } the place it was taken from. A home left empty is one line where it lies.
   */
  slots(drag) {
    const out = [];
    this.glasses().forEach((el, i) => {
      if (el === drag.ghost || this.kit.homes[i]?.side) return;
      const g = el.getBoundingClientRect();
      if (!g.width) {
        const at = this.kit.homes[i]?.empty?.();
        if (at) out.push({ i, before: null, line: at, box: { left: at.x - 5, right: at.x + 5, top: at.y, bottom: at.y + at.h }, sides: [] });
        return;
      }
      const turn = Number(el.dataset.turn) || 0;
      const lying = turn === 90 || turn === 270;
      const [lo, hi] = lying ? ["left", "right"] : ["top", "bottom"];
      const stack = el.querySelector(":scope > .ink-stack").getBoundingClientRect();
      const things = [...el.querySelectorAll(":scope > .ink-stack > :is(.ink-piece:not([hidden]), .hollow)")]
        .map((x) => ({ x, name: x.dataset.piece || null, r: x.getBoundingClientRect() })).sort((a, b) => a.r[lo] - b.r[lo]);
      if (!things.length) return;
      // (Turned these ways the first of them stands last on the screen.)
      const back = turn === 90 || turn === 180;
      const line = (v) => (lying ? { x: v, y: g.top - REACH_PX, w: 0, h: g.height + REACH_PX * 2 } : { x: g.left - REACH_PX, y: v, w: g.width + REACH_PX * 2, h: 0 });
      const clip = (v) => Math.max(stack[lo], Math.min(stack[hi], v));
      for (let k = 0; k <= things.length; k++) {
        const [a, b] = [things[k - 1], things[k]];
        if (b && !b.name) out.push({ i, own: true, from: b.r[lo], to: b.r[hi], box: g, lying });
        // (Beside its own place is its own place.)
        if ((a && !a.name) || (b && !b.name)) continue;
        const v = !a ? g[lo] - 3 : !b ? g[hi] + 3 : clip((a.r[hi] + b.r[lo]) / 2);
        out.push({ i, before: (back ? a : b)?.name || null, at: v, line: line(v), box: g, lying, sides: a && b ? [things.slice(0, k).map((t) => t.x), things.slice(k).map((t) => t.x)] : [] });
      }
    });
    return out;
  }

  /** The light runs to the place it would go into now, and what stands on both sides of that makes a little room. */
  light(drag, slot) {
    for (const el of drag.parted || []) el.style.translate = "";
    drag.parted = [];
    for (const f of drag.hollows) f.classList.toggle("lit", !!slot?.own);
    const { light } = drag;
    const on = !!slot?.line;
    if (on) {
      // (Coming on it is there at once; lit already, it runs from the one to the other.)
      const was = light.classList.contains("on");
      if (!was) light.style.transition = "none";
      setLine(light, slot.line);
      if (!was) {
        void light.offsetWidth;
        light.style.transition = "";
      }
      slot.sides.forEach((els, k) => {
        const d = (k ? 1 : -1) * PART_PX;
        for (const el of els) {
          el.style.translate = slot.lying ? `${d}px 0` : `0 ${d}px`;
          drag.parted.push(el);
        }
      });
    }
    light.classList.toggle("on", on);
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
        // (One tool by itself looks the same either way: nothing to show.)
        if (!calm() && drag.ghost.querySelectorAll("button").length > 1) drag.ghost.animate?.([{ opacity: 0.55, scale: 0.86 }, { opacity: 1, scale: 1.05 }], { duration: 220, easing: "cubic-bezier(0.22, 1.2, 0.36, 1)" });
        buzz(5);
      }
    }
    const left = ev.clientX - drag.fx * drag.w;
    const top = ev.clientY - drag.fy * drag.h;
    drag.ghost.style.left = left + "px";
    drag.ghost.style.top = top + "px";
    drag.at = { left, top };
    const t = this.near(drag, left + drag.w / 2, top + drag.h / 2, ev);
    const was = drag.target;
    drag.target = t;
    if (t?.i !== was?.i || t?.end !== was?.end || t?.slot !== was?.slot) {
      // Another place, or none.
      if (!this.byHand && (t?.side || was?.side)) this.open(drag, t?.side ? t : null);
      this.unlight();
      if (t?.side) {
        t.glass.classList.add("snap");
        t.glass.dataset.snap = t.side;
      }
      this.light(drag, t?.slot);
      if (t) buzz(5);
    }
    // Let go here it stays under the finger; where it will stand is shown only if that is somewhere else (at the side it is
    // near, off a tool it lies on).
    const to = this.wanted(drag);
    const at = !t && this.spot({ x: to.x * innerWidth, y: to.y * innerHeight }, drag.w, drag.h, drag.room.keep, drag.room.band);
    drag.spot.hidden = !at || Math.hypot(at.x - left, at.y - top) < 10;
    if (at) Object.assign(drag.spot.style, { width: drag.w + "px", height: drag.h + "px", translate: `${Math.round(at.x)}px ${Math.round(at.y)}px` });
    drag.sides?.forEach((el, i) => el.classList.toggle("near", !t && this.kit.stands && to.x === i));
  }

  /** Where a carried glass asks to stand, let go now (shares of the screen); near a side, right at it. */
  wanted(drag) {
    const at = drag.at || { left: 0, top: 0 };
    let x = at.left / innerWidth;
    const turn = Number(drag.ghost.dataset.turn) || 0;
    if (this.kit.stands && turn % 180 === 0) {
      if (at.left < MAGNET_PX) x = 0;
      else if (at.left + drag.w > innerWidth - MAGNET_PX) x = 1;
    }
    return { x, y: at.top / innerHeight, ...(this.kit.stands ? { turn } : {}) };
  }

  /**
   * Where it would go, let go now: { i, side, end, glass } a home that lights as a whole, or { i, slot } a place in a glass. What is
   * aimed with is between the finger and the middle of what it carries (a long piece is held at one end of it).
   */
  near(drag, cx, cy, ev) {
    const { kit } = this;
    for (let i = 0; i < kit.homes.length; i++) {
      const home = kit.homes[i];
      const b = drag.rects[i];
      if (!home.side || !b.width || (drag.kind === "stack" && i === drag.index)) continue;
      // (Joined by the finger itself coming to it: its glass is wide, and the way past it is not into it. What belongs there need
      // only come near.)
      const own = drag.names.some((p) => kit.set.homeOf(bunchOf(p) || p) === kit.set.homes[i]);
      const reach = own ? HOME_PX : 10;
      const [x, y] = [ev.clientX, ev.clientY];
      if (x < b.left - reach || x > b.right + reach || y < b.top - reach || y > b.bottom + reach) continue;
      return { i, end: home.end?.(drag) || "end", glass: home.glass || home.el, side: home.side };
    }
    const [ax, ay] = [(ev.clientX + cx) / 2, (ev.clientY + cy) / 2];
    let best = null;
    for (const slot of drag.slots) {
      const { box, lying } = slot;
      const [along, across] = lying ? [ax, ay] : [ay, ax];
      const mid = lying ? (box.top + box.bottom) / 2 : (box.left + box.right) / 2;
      const half = (lying ? box.bottom - box.top : box.right - box.left) / 2;
      const [lo, hi] = lying ? [box.left, box.right] : [box.top, box.bottom];
      if (Math.abs(across - mid) > half + SIDE_PX || along < lo - END_PX || along > hi + END_PX) continue;
      const away = slot.own ? Math.max(0, slot.from - along, along - slot.to) : slot.at === undefined ? 0 : Math.abs(along - slot.at);
      // (Between two glasses side by side, the one it is over.)
      const d = away + Math.max(0, Math.abs(across - mid) - half) - (slot === drag.target?.slot ? STICK_PX : 0);
      if (!best || d < best.d) best = { d, slot };
    }
    return best ? { i: best.slot.i, slot: best.slot } : null;
  }

  unlight() {
    for (const el of [...this.floats, ...this.kit.homes.map((x) => x.glass || x.el)]) {
      el.classList.remove("snap");
      delete el.dataset.snap;
    }
  }

  drop(drag) {
    const { target } = drag;
    // (Where it was: all is as it was.)
    if (target?.slot?.own) return void this.back(drag);
    const to = target?.slot ? { stack: target.i, before: target.slot.before } : target ? { stack: target.i, end: target.end } : this.wanted(drag);
    const layout = drag.kind === "piece" ? putPiece(this.layout, drag.piece, to) : putStack(this.layout, drag.index, to);
    if (this.arranging) this.about = drag.names;
    buzz(6);
    this.letGo(drag);
    this.save(layout);
  }

  /** Let go without going anywhere: all is as it was. */
  back(drag) {
    this.letGo(drag);
    this.kit.redraw();
  }

  letGo(drag) {
    this.landing = this.from(drag.ghost);
    this.unlight();
    this.light(drag, null);
    for (const x of [...drag.hollows, drag.lines, drag.spot, ...(drag.sides || [])]) x?.remove();
    if (drag.own) drag.ghost.remove();
    else drag.ghost.classList.remove("lifted");
    this.hand = null;
    this.kit.carrying?.(false);
  }

  turn(el) {
    this.save(turnStack(this.layout, Number(el.dataset.stack) || 0));
    if (!calm()) el.animate?.([{ rotate: "-90deg" }, { rotate: "0deg" }], { duration: 280, easing: "cubic-bezier(0.34, 1.4, 0.64, 1)" });
  }

  /** The room is going: the glasses by themselves and the arranging line go too. */
  release() {
    this.stopOutside?.();
    this.sign?.close();
    if (this.hand) this.letGo(this.hand);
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
