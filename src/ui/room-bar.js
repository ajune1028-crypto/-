// What comes out on home when a room is held and let go (the owner, 25 December: "꾹 누르고서 바로 놓으면 위에 바 같은 게
// 올라오고, 거기에 이동 아니면 크기 바꾸기 그런 거 넣자", "맨 위에, 정말 맨 위에… 그 방만 움직이고 그런 게 아니라 그냥 그런 모드를
// 할 수 있게끔", "둘 다 가능하게"; then, 26 December, "구별화": each of the three has its own work and its own shape).
//   the small window at the room, with a tail  what can be done with this room, near the finger
//   the plate at the very top                  which room it is, and arranging: 이동, 크기
//   the planet (ui/house-arc.js)               the house it goes into
// 이동 and 크기 begin at either, and are one and the same: from then on any room touched is moved or sized, and the plate
// says which. What each does is home's (ui/home.js pickRoom).

import { h, icon } from "./dom.js";
import { bloomLabel } from "./motion.js";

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
  const el = h("div", { class: "room-bar-shapes", role: "group", "aria-label": "크기 고르기" },
    shapes.map((s) => h("button", { type: "button", data: { shape: s.id }, "aria-label": SHAPE[s.id][1], title: SHAPE[s.id][1], "aria-pressed": "false", onclick: () => onShape(s.id) }, icon(SHAPE[s.id][0]))));
  return { el, mark(id) { for (const b of el.children) b.setAttribute("aria-pressed", String(b.dataset.shape === id)); } };
}
/** One of `box`'s ways ([data-mode]) is chosen, or none (null). */
function light(box, mode) {
  for (const b of box.querySelectorAll("[data-mode]")) {
    const on = b.dataset.mode === mode;
    // (In the next frame: it reads the letters, and here everything has just been changed.)
    if (on && b.getAttribute("aria-pressed") !== "true") requestAnimationFrame(() => bloomLabel(b.querySelector("span")));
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
 * The small window on one room, with a tail that points at it: what can be done with it, near the finger that held it.
 * name, when: its first line, only where no plate stands at the top to say them (목록, 카드); items: [{ id, name, icon,
 * onPick, mode }] (`mode`: it stays chosen); dress() → 꾸미기's pages. Returns { el, choose(mode), place(room, { floor, ceiling }), away(on), close() }.
 */
export function openRoomBar({ name, when = "", said = true, items, dress = null }) {
  const facts = said && h("div", { class: "room-bar-facts" },
    h("b", { text: name }),
    when && h("span", { class: "room-bar-when", text: when }));
  const buttons = h("div", { class: "room-bar-items" },
    items.map((it) => h("button", { type: "button", id: "room-bar-" + it.id, class: "room-bar-item", ...(it.mode ? { "aria-pressed": "false", data: { mode: it.id } } : {}), onclick: it.onPick }, icon(it.icon), h("span", { text: it.name }))));
  const el = h("div", { class: "room-bar", id: "room-bar", role: "toolbar", "aria-label": `'${name}'` }, facts, buttons, h("i", { class: "room-bar-tail", "aria-hidden": "true" }));
  let pages = null; // 꾸미기's, made when first asked for
  document.body.append(el);
  return {
    el,
    /** What of it stays open: "dress" (its pages), or null. */
    choose(mode) {
      light(buttons, mode);
      if (mode === "dress" && !pages) buttons.before((pages = dress()));
      if (pages) pages.hidden = mode !== "dress";
      if (facts) facts.hidden = mode === "dress";
    },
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
      el.style.setProperty("--from", Math.max(26, Math.min(w - 26, room.left + room.width / 2 - x)).toFixed(1) + "px");
      // (No tail where it lies over the room itself: there is nothing to point at then.)
      el.classList.toggle("on", y + tall > room.top + 1 && y < room.bottom - 1);
    },
    /** Out of the way while the room is under a finger. */
    away(on) {
      el.classList.toggle("away", !!on);
    },
    close: () => leave(el, 170),
  };
}

/**
 * The plate at the very top while a room is held or rooms are arranged. It says which room it is about as a room's own title
 * says it: its sign, its name large, and under it its day and whoever is in it (the owner, 25 December, of a bar
 * that said 모든 방 there and the room's name small beside the shapes: "지금 뭔 방 한 건지", "모든 방을 내가 선택하고 있는 건지 라는
 * 생각도 들고", "전체 방이라고 뜨는 것도 좀 그래"); then 이동 and 크기, for this room and any other touched after it, and 완료. With 크기
 * the five shapes stand under them. A card of glass, as in the picture they had pointed at, lying where 일상 and 창작 stand,
 * so no room moves for it; it only comes and goes (a line running over the whole top looked like the screen flashing:
 * "갑자기 띠리링 같이 약간 번쩍거린다든가"). room: { id, name, icon, when, people }; shapes, onShape(id): the five sizes.
 * Returns { el, choose(mode), about(room), shape(id), bottom(), away(on), close() }.
 */
export function openTopBar(root, { room, shapes = [], onShape = () => {}, onMode, onDone }) {
  const way = (id, name, ic) => h("button", { type: "button", id: "top-bar-" + id, class: "top-bar-way", "aria-pressed": "false", data: { mode: id }, onclick: () => onMode(id) }, icon(ic), h("span", { text: name }));
  const ways = h("div", { class: "top-bar-ways" }, way("move", "이동", "move"), way("size", "크기", "resize"));
  const sizes = shapeRow(shapes, onShape);
  const sign = h("span", { class: "top-bar-sign", "aria-hidden": "true" });
  const who = h("b", { class: "top-bar-who" });
  const line = h("span", { class: "top-bar-line" });
  let shown = null;
  const about = (r) => {
    if (shown === r.id) return;
    const another = !!shown;
    shown = r.id;
    who.textContent = r.name;
    who.classList.toggle("long", [...r.name].length > 6);
    line.replaceChildren(...[r.when && h("span", { text: r.when }), r.people].filter(Boolean));
    sign.replaceChildren(icon(r.icon));
    if (another) sign.parentElement.animate?.([{ opacity: 0.2 }, { opacity: 1 }], { duration: 160, easing: "ease-out" });
  };
  const el = h("div", { class: "top-bar", id: "top-bar", role: "toolbar", "aria-label": "방 옮기기와 크기" },
    h("div", { class: "top-bar-room" }, sign, h("span", { class: "top-bar-words" }, who, line)), ways,
    h("button", { type: "button", class: "top-bar-done", id: "top-bar-done", text: "완료", onclick: onDone }), sizes.el);
  about(room);
  root.append(el);
  return {
    el,
    about,
    choose(mode) {
      light(ways, mode);
      el.classList.toggle("sized", mode === "size");
    },
    shape: sizes.mark,
    /** How far down the screen it stands. */
    bottom: () => el.offsetTop + el.offsetHeight + root.getBoundingClientRect().top,
    away(on) {
      el.classList.toggle("away", !!on);
    },
    close: () => leave(el, 170),
  };
}
