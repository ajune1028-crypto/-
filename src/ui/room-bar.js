// The two bars that come out on home when a room is held and let go (the owner, 25 December: "꾹 누르고서 바로 놓으면 위에
// 바 같은 게 올라오고, 거기에 이동 아니면 크기 바꾸기 그런 거 넣자", "이동 누르면 이동에 최적화된 거, 크기 누르면 크기에 최적화된
// 거", "맨 위에, 정말 맨 위에… 그 방만 움직이고 그런 게 아니라 그냥 그런 모드를 할 수 있게끔", "둘 다 가능하게"):
// one over the room, about that room only - its first line says which it is (its whole name, when it last changed, who
// is in it); one at the very top of the screen, about every room. While sizes are changed each has the five shapes to
// choose at a tap. The one over the room also has 꾸미기 (ui/room-dress.js). The chosen way is in my colour. What each does
// is home's (ui/home.js pickRoom).

import { h, icon } from "./dom.js";
import { bloomLabel } from "./motion.js";
import { skyPlace } from "./sky.js";

const SHAPE = {
  icon: ["sizeIcon", "구슬"],
  line: ["sizeLine", "한 줄"],
  tall: ["sizeTall", "세로"],
  card: ["sizeCard", "카드"],
  big: ["sizeBig", "크게"],
};
const GAP = 9; // px between the room and the bar
const SIDE = 8; // px kept clear at the screen's sides

/** The five shapes as buttons, and which of them is it now. */
function shapeRow(shapes, onShape) {
  const el = h("div", { class: "room-bar-shapes", role: "group", "aria-label": "크기 고르기", hidden: true },
    shapes.map((s) => h("button", { type: "button", data: { shape: s.id }, "aria-label": SHAPE[s.id][1], title: SHAPE[s.id][1], "aria-pressed": "false", onclick: () => onShape(s.id) }, icon(SHAPE[s.id][0]))));
  return { el, mark(id) { for (const b of el.children) b.setAttribute("aria-pressed", String(b.dataset.shape === id)); } };
}
/** One of `box`'s ways ([data-mode]) is chosen, or none (null). */
function light(box, mode) {
  for (const b of box.querySelectorAll("[data-mode]")) {
    const on = b.dataset.mode === mode;
    if (on && b.getAttribute("aria-pressed") !== "true") bloomLabel(b.querySelector("span"));
    b.setAttribute("aria-pressed", String(on));
  }
}
function leave(el, ms) {
  if (el.classList.contains("leaving")) return;
  el.classList.add("leaving");
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return void el.remove();
  setTimeout(() => el.remove(), ms);
}

/**
 * The bar over one room. name, when, dots (the people's colours) for its first line; items: [{ id, name, icon, onPick,
 * mode }] (`mode`: it stays chosen); shapes: [{ id }] and onShape(id) for the sizes. Returns { el, choose(mode),
 * shape(id), place(room, { floor, ceiling }), away(on), close() }.
 */
export function openRoomBar({ name, when = "", dots = [], items, shapes = [], onShape = () => {}, dress = null }) {
  const facts = h("div", { class: "room-bar-facts" },
    h("b", { text: name }),
    when && h("span", { class: "room-bar-when", text: when }),
    dots.length > 1 && h("span", { class: "room-people", role: "img", "aria-label": `${dots.length}명이 있는 방` }, dots.slice(0, 5).map((c) => h("span", { class: "dot", style: { background: c } }))));
  const sizes = shapeRow(shapes, onShape);
  if (dress) dress.hidden = true;
  const buttons = h("div", { class: "room-bar-items" },
    items.map((it) => h("button", { type: "button", id: "room-bar-" + it.id, class: "room-bar-item", ...(it.mode ? { "aria-pressed": "false", data: { mode: it.id } } : {}), onclick: it.onPick }, icon(it.icon), h("span", { text: it.name }))));
  const el = h("div", { class: "room-bar", id: "room-bar", role: "toolbar", "aria-label": `'${name}'` }, facts, sizes.el, dress, buttons);
  document.body.append(el);
  return {
    el,
    /** The chosen way of handling it: "move", "size", "dress" or null (none: only what the room is). */
    choose(mode) {
      light(buttons, mode);
      sizes.el.hidden = mode !== "size";
      if (dress) dress.hidden = mode !== "dress";
      facts.hidden = mode === "size" || mode === "dress";
    },
    /** Which of the shapes it is now (none when it is a size of its own). */
    shape: sizes.mark,
    /**
     * Over the room (its box on the screen), in its middle; under it when there is no room above. Never below `floor`
     * (where the planet's houses begin), over `ceiling` (the bar at the top) nor past the screen's sides.
     */
    place(room, { floor = innerHeight, ceiling = 0 } = {}) {
      const w = el.offsetWidth;
      const tall = el.offsetHeight;
      const x = Math.max(SIDE, Math.min(innerWidth - SIDE - w, room.left + room.width / 2 - w / 2));
      const over = Math.min(room.top - GAP - tall, floor - SIDE - tall);
      const under = room.bottom + GAP;
      const least = ceiling + SIDE;
      const y = over >= least ? over : under + tall <= floor - SIDE ? under : Math.max(least, Math.min(over, floor - SIDE - tall));
      el.dataset.side = over >= least ? "over" : "under";
      el.style.left = x.toFixed(1) + "px";
      el.style.top = y.toFixed(1) + "px";
      el.style.setProperty("--from", (room.left + room.width / 2 - x).toFixed(1) + "px");
    },
    /** Out of the way while the room is under a finger. */
    away(on) {
      el.classList.toggle("away", !!on);
    },
    close: () => leave(el, 170),
  };
}

/**
 * The bar at the very top, about every room: 이동, 크기, 완료. It stands in the place of 일상 and 창작 (ui/sky.js) until it is
 * done, no taller than they are, so no room moves for it; called from the x of the room held. shapes, onShape(id): the five sizes for the room touched last (named beside them).
 * Returns { el, choose(mode), shape(id, name), bottom(), away(on), close() }.
 */
export function openTopBar(root, { from = null, shapes = [], onShape = () => {}, onMode, onDone }) {
  const way = (id, name, ic) => h("button", { type: "button", id: "top-bar-" + id, class: "top-bar-way", "aria-pressed": "false", data: { mode: id }, onclick: () => onMode(id) }, icon(ic), h("span", { text: name }));
  const ways = h("div", { class: "top-bar-ways" }, way("move", "이동", "move"), way("size", "크기", "resize"));
  const sizes = shapeRow(shapes, onShape);
  const who = h("b", { class: "top-bar-who" });
  const second = h("div", { class: "top-bar-second", hidden: true }, who, sizes.el);
  const el = h("div", { class: "top-bar", id: "top-bar", role: "toolbar", "aria-label": "모든 방" },
    h("div", { class: "top-bar-first" }, h("b", { class: "top-bar-name", text: "모든 방" }), ways, h("button", { type: "button", class: "top-bar-done", id: "top-bar-done", text: "완료", onclick: onDone })),
    second);
  const place = skyPlace(root, el, { from, kind: "sky-bar", over: true });
  root.append(place.el);
  place.enter();
  return {
    el,
    choose(mode) {
      light(ways, mode);
      second.hidden = mode !== "size";
      sizes.el.hidden = mode !== "size";
    },
    shape(id, name = "") {
      sizes.mark(id);
      who.textContent = name;
    },
    /** How far down the screen it needs (as it stands, not as it comes down): its row of buttons, or its line with the shapes under them. */
    bottom: () => root.getBoundingClientRect().top + (second.hidden ? place.row().from : place.line()),
    away(on) {
      el.classList.toggle("away", !!on);
    },
    close: () => place.leave(),
  };
}
