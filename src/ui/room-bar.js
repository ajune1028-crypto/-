// What comes out on home when a room is held and let go: choices, each where it belongs, and nothing said in words (the
// owner, 26 December: "어떤 한 개의 버튼이 그 방 위에 동그랗게… 거기서 또 선이 나오고, 그거 누르면 행성은 사라지고 그 방 설정", "맨 위에
// 가로선, 거기에… 작고 작은 타원형… 누르면 전체 방 같은 것들을 할 수 있는 모드… 끄는 거랑 확인이랑 그 전", "선택지를 주는 느낌, 여기 가면
// 이것도 가능"). Where a thing hangs is what it is about:
//   on the room, by a string     one round button → this room's own window: 이동, 크기, 꾸미기, 더보기
//   on the line at home's top    a tiny oval → the plate at the very top: 이동 and 크기 for every room; back, off, done
//   on the ground                the planet's houses (ui/house-arc.js): the house it goes into
// One of them pressed, the others go, and it unfolds from where it hung. What each does is home's (ui/home.js pickRoom).

import { h, icon } from "./dom.js";
import { bloomLabel } from "./motion.js";
import { swing, springTo, stringPath } from "./string-line.js";

const NS = "http://www.w3.org/2000/svg";
const quiet = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const svgOf = (cls, ...paths) => {
  const el = document.createElementNS(NS, "svg");
  el.setAttribute("class", cls);
  el.setAttribute("aria-hidden", "true");
  const made = paths.map((c) => {
    const p = document.createElementNS(NS, "path");
    p.setAttribute("class", c);
    el.append(p);
    return p;
  });
  return [el, ...made];
};

const SHAPE = {
  icon: ["sizeIcon", "구슬"],
  line: ["sizeLine", "한 줄"],
  tall: ["sizeTall", "세로"],
  card: ["sizeCard", "카드"],
  big: ["sizeBig", "크게"],
};
const GAP = 9; // px between the room and its window
const STRING = 13; // px of string between the room and its button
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

/** What comes out on a string moves for this long, s. */
const LIVELY = 1.15;

/**
 * The one round button, 설정, over a room that was held and let go, on a string from its edge: the line that has run round the
 * room leaps up into it. name: the room's; wait: ms until then. Returns { el, place(room, { floor, ceiling }), away(on),
 * box(), close(opened) } - opened: what it opens unfolds in its place, so it is simply gone.
 */
export function openRoomKnob({ name, onPick, wait = 0 }) {
  const [svg, string] = svgOf("knob-string", "knob-line");
  const button = h("button", { type: "button", class: "room-knob", id: "room-knob", "aria-label": `'${name}' 방 설정`, text: "설정", onclick: onPick });
  const el = h("div", { class: "knob-box" }, svg, button);
  document.body.append(el);
  const born = performance.now() + wait;
  let at = null; // { x, y } its middle, { ax, ay } where its string is tied, dir: 1 when it hangs over the room
  let raf = 0;
  const draw = (now) => {
    if (!at) return;
    const t = quiet() ? LIVELY : (now - born) / 1000;
    const k = springTo(t);
    // Out, it floats on its string as a balloon does, as long as it waits (what can be pressed here is alive, as the houses
    // are; the owner, 26 December: "가능성을 열어주는 것 같지 않아? 더 해줘").
    const calm = quiet() ? 0 : Math.min(1, Math.max(0, (t - 0.7) / 0.6));
    const sway = (t > 0 ? 6 * Math.exp(-3.6 * t) * Math.sin(9.5 * t) : 0) + calm * 2.1 * Math.sin(1.9 * t);
    const x = at.ax + (at.x - at.ax) * k + sway;
    const y = at.ay + (at.y - at.ay) * k + calm * 1.4 * Math.sin(2.6 * t + 1);
    const size = Math.max(0.001, 0.25 + 0.75 * Math.min(1.1, k));
    button.style.transform = `translate(${(x - at.r).toFixed(2)}px, ${(y - at.r).toFixed(2)}px) scale(${size.toFixed(3)})`;
    button.style.opacity = t <= 0 ? "0" : String(Math.min(1, t / 0.07));
    // (Until it is out it takes no press: it comes up through the room's own edge, which can be drawn right away.)
    button.style.pointerEvents = k > 0.85 ? "" : "none";
    const end = y + at.dir * at.r * size;
    string.setAttribute("d", t <= 0 || (at.ay - end) * at.dir < 1 ? "" : `M ${at.ax.toFixed(2)} ${at.ay.toFixed(2)} Q ${(at.ax - 1.7 * sway).toFixed(2)} ${((at.ay + end) / 2).toFixed(2)} ${x.toFixed(2)} ${end.toFixed(2)}`);
  };
  const step = (now) => {
    raf = 0;
    draw(now);
    if (!quiet() && el.isConnected && !el.classList.contains("away")) raf = requestAnimationFrame(step);
  };
  return {
    el,
    /**
     * Over the room (its box on the screen), in its middle; under it when there is no room above. tie(x, under) → where a
     * room cut out in a shape has its outline there (its string is tied to that, not to a frame round it).
     */
    place(room, { floor = innerHeight, ceiling = 0, tie = null } = {}) {
      const r = button.offsetWidth / 2;
      const x = Math.max(SIDE + r, Math.min(innerWidth - SIDE - r, room.left + room.width / 2));
      const over = Math.min(room.top - STRING - r, floor - SIDE - r);
      const under = room.bottom + STRING + r;
      const dir = over - r >= ceiling + 4 || under + r > floor - SIDE ? 1 : -1;
      const y = dir > 0 ? Math.max(ceiling + 4 + r, over) : under;
      const ax = Math.max(room.left + 14, Math.min(room.right - 14, x));
      at = { x, y, r, dir, ax, ay: tie?.(ax, dir < 0) ?? (dir > 0 ? room.top + 0.75 : room.bottom - 0.75) };
      draw(performance.now());
      raf ||= requestAnimationFrame(step);
    },
    away(on) {
      el.classList.toggle("away", !!on);
      if (!on) raf ||= requestAnimationFrame(step);
    },
    box: () => button.getBoundingClientRect(),
    close(opened = false) {
      cancelAnimationFrame(raf);
      if (opened || quiet() || !at) return void el.remove();
      // Back into the room by its string.
      button.style.pointerEvents = "none";
      string.setAttribute("d", "");
      button.animate([{}, { transform: `translate(${at.ax - at.r}px, ${at.ay - at.r}px) scale(0.2)`, opacity: 0 }], { duration: 150, easing: "ease-in", fill: "forwards" }).finished.then(() => el.remove(), () => el.remove());
    },
  };
}

/**
 * This room can go to each of these (the planet's houses): a line runs from the room's edge to each in turn and fades, and
 * where it arrives it says so. from: { x, y } on the room's edge; tos: [{ el, x, y }] where on the screen; wait: ms before
 * the first; arrived(el): when its light is there. (The owner, 26 December, of the three things that came out: "나 지금 뭔지
 * 모르겠어" - so each shows what it is about: the button hangs from the room, the line goes from the room to the houses, and
 * with 편집 every room answers.)
 */
export function linesTo(from, tos, { wait = 0, step = 90, arrived = () => {} } = {}) {
  if (quiet() || !tos.length) return { stop() {} };
  const [svg, ...paths] = svgOf("go-lines", ...tos.map(() => "go-line"));
  document.body.append(svg);
  const timers = [];
  tos.forEach((to, i) => {
    // Down out of the room, and into the house from above.
    const deep = Math.max(24, 0.5 * (to.y - from.y));
    paths[i].setAttribute("d", `M ${from.x.toFixed(1)} ${from.y.toFixed(1)} C ${from.x.toFixed(1)} ${(from.y + deep).toFixed(1)} ${to.x.toFixed(1)} ${(to.y - deep).toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`);
    paths[i].setAttribute("pathLength", "1");
    const at = wait + i * step;
    // (Its light runs to the house, and the line is drawn in after it from the room.)
    // (No end of it shows before it sets out or after it is in.)
    paths[i].animate([{ strokeDasharray: "0 2", strokeDashoffset: 0, opacity: 0 }, { opacity: 0.9, offset: 0.03 }, { strokeDasharray: "1 2", strokeDashoffset: 0, offset: 0.4 }, { strokeDasharray: "1 2", strokeDashoffset: 0, offset: 0.58 }, { opacity: 0.9, offset: 0.97 }, { strokeDasharray: "0 2", strokeDashoffset: -1, opacity: 0 }], { duration: 900, delay: at, easing: "ease-in-out", fill: "both" });
    timers.push(setTimeout(() => arrived(to.el, i), at + 330));
  });
  const all = setTimeout(() => svg.remove(), wait + tos.length * step + 950);
  return { stop() { timers.forEach(clearTimeout); clearTimeout(all); svg.remove(); } };
}

/**
 * The tiny oval on the line at home's top, 편집 (the line itself is plucked as it comes): from here every room is arranged.
 * wait: ms until then; onOut: told as it comes. Returns { el, away(on), box(), close(opened) }.
 */
export function openAllPill(root, { onPick, wait = 0, onOut = () => {} }) {
  const REACH = 26; // px kept above and below the line for its swing
  const wrap = root.getBoundingClientRect();
  const line = root.querySelector(".half-head").getBoundingClientRect().bottom - wrap.top - 0.5;
  const w = wrap.width;
  const [svg, left, right] = svgOf("pill-string", "pill-run", "pill-run");
  svg.setAttribute("viewBox", `0 ${-REACH} ${w} ${2 * REACH}`);
  for (const p of [left, right]) p.setAttribute("pathLength", "1");
  const button = h("button", { type: "button", class: "all-pill", id: "home-pill", text: "편집", title: "모든 방 옮기기와 크기", onclick: onPick });
  const el = h("div", { class: "pill-box", style: { top: line + "px" } }, svg, button);
  root.append(el);
  const born = performance.now() + wait;
  let raf = 0;
  let run = false;
  const strung = (on) => root.classList.toggle("home-plucked", on);
  const step = (now) => {
    raf = 0;
    if (!el.isConnected) return;
    const t = (now - born) / 1000;
    if (t >= 0 && !run) {
      run = true;
      onOut();
      strung(true);
      for (const p of [left, right]) p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 420, easing: "cubic-bezier(0.25, 0.75, 0.25, 1)", fill: "both" });
      svg.animate([{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { duration: 1000 * LIVELY, easing: "ease-in-out", fill: "both" });
    }
    const b = swing(t, -7);
    const d = stringPath(w, w / 2, b);
    left.setAttribute("d", d.left);
    right.setAttribute("d", d.right);
    const k = springTo(t);
    button.style.transform = `translateY(${b.toFixed(2)}px) scale(${(0.3 + 0.7 * k).toFixed(3)}, ${Math.max(0, k).toFixed(3)})`;
    button.style.opacity = t <= 0 ? "0" : String(Math.min(1, t / 0.09));
    if (t < LIVELY) raf = requestAnimationFrame(step);
    else {
      strung(false);
      button.classList.add("waiting");
    }
  };
  if (!quiet()) {
    button.style.opacity = "0";
    raf = requestAnimationFrame(step);
  }
  return {
    el,
    away: (on) => el.classList.toggle("away", !!on),
    box: () => button.getBoundingClientRect(),
    close(opened = false) {
      cancelAnimationFrame(raf);
      strung(false);
      if (opened || quiet()) return void el.remove();
      button.style.pointerEvents = "none";
      svg.remove();
      button.animate([{}, { transform: "scale(0.3, 0)", opacity: 0 }], { duration: 140, easing: "ease-in", fill: "forwards" }).finished.then(() => el.remove(), () => el.remove());
    },
  };
}

/**
 * This room's own window, with a tail that points at it: what can be done with it, near the finger that held it.
 * name, when: its first line, only where the room itself does not say them large (목록); items: [{ id, name, icon,
 * onPick, mode }] (`mode`: it stays chosen); pages: { mode: () => element } what comes out over the items while it is
 * chosen; shapes, onShape(id): the five sizes, 크기's page. Returns { el, choose(mode), shape(id), place(room, { floor,
 * ceiling }) → its box, unfold(box), away(on), close() }.
 */
export function openRoomBar({ name, when = "", said = true, items, pages = {}, shapes = null, onShape = null }) {
  const facts = said && h("div", { class: "room-bar-facts" },
    h("b", { text: name }),
    when && h("span", { class: "room-bar-when", text: when }));
  const buttons = h("div", { class: "room-bar-items" },
    items.map((it) => h("button", { type: "button", id: "room-bar-" + it.id, class: "room-bar-item", ...(it.mode ? { "aria-pressed": "false", data: { mode: it.id } } : {}), onclick: it.onPick }, icon(it.icon), h("span", { text: it.name }))));
  const el = h("div", { class: "room-bar", id: "room-bar", role: "toolbar", "aria-label": `'${name}'` }, facts, buttons, h("i", { class: "room-bar-tail", "aria-hidden": "true" }));
  const out = {}; // the pages, made when first asked for
  const sizes = shapes && shapeRow(shapes, onShape);
  document.body.append(el);
  return {
    el,
    /** What of it is chosen (its page comes out over the buttons), or null. */
    choose(mode) {
      light(buttons, mode);
      const make = mode === "size" ? sizes && (() => sizes.el) : pages[mode];
      if (make && !out[mode]) buttons.before((out[mode] = make()));
      for (const [m, page] of Object.entries(out)) page.hidden = m !== mode;
      if (facts) facts.hidden = !!out[mode];
    },
    shape: (id) => sizes?.mark(id),
    /** It opens out of `box` (the round button it was). */
    unfold(box) {
      if (!box || quiet() || !el.animate) return;
      const r = el.getBoundingClientRect();
      const from = [box.top - r.top, r.right - box.right, r.bottom - box.bottom, box.left - r.left].map((v) => v.toFixed(1) + "px").join(" ");
      el.style.animation = "none";
      el.animate([{ clipPath: `inset(${from} round ${(box.height / 2).toFixed(1)}px)` }, { clipPath: "inset(-14px -4px -14px -4px round 20px)" }], { duration: 300, easing: "cubic-bezier(0.2, 0.9, 0.25, 1)" });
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
      return { top: y, bottom: y + tall };
    },
    /** Out of the way while the room is under a finger. */
    away(on) {
      el.classList.toggle("away", !!on);
    },
    close: () => leave(el, 170),
  };
}

/**
 * The plate at the very top while every room is arranged, grown out of the tiny oval: 이동 and 크기 (with it the five shapes,
 * for the room touched last), at its ends ✕ (off: all as it was), ↶ and ↷ (one step back, and forth again; there once there is one) and ✓ (done).
 * It lies where 일상 and 창작 stand, so no room moves for it. from: the oval's box. Returns { el, choose(mode), shape(id),
 * steps(n, undone), away(on), close(kept) }.
 */
export function openTopBar(root, { shapes = [], onShape = () => {}, onMode, onUndo, onRedo, onOff, onDone, from = null }) {
  const way = (id, name, ic) => h("button", { type: "button", id: "top-bar-" + id, class: "top-bar-way", "aria-pressed": "false", data: { mode: id }, onclick: () => onMode(id) }, icon(ic), h("span", { text: name }));
  const end = (id, name, ic, press) => h("button", { type: "button", id: "top-bar-" + id, class: "top-bar-end", "aria-label": name, title: name, onclick: press }, icon(ic));
  const ways = h("div", { class: "top-bar-ways" }, way("move", "이동", "move"), way("size", "크기", "resize"));
  const undo = end("undo", "그 전으로", "undo", onUndo);
  const redo = end("redo", "앞으로", "redo", onRedo);
  const sizes = shapeRow(shapes, onShape);
  const el = h("div", { class: "top-bar", id: "top-bar", role: "toolbar", "aria-label": "모든 방 옮기기와 크기" },
    end("off", "끄기 (그대로 두기)", "close", onOff), ways, h("span", { class: "top-bar-ends" }, undo, redo, end("done", "확인", "check", onDone)), sizes.el);
  undo.disabled = redo.disabled = true;
  root.append(el);
  // To and from where the oval lies on the line.
  const oval = (r) => ({ transform: `translate(${(from.left - r.left).toFixed(1)}px, ${(from.top - r.top).toFixed(1)}px) scale(${(from.width / r.width).toFixed(4)}, ${(from.height / r.height).toFixed(4)})`, transformOrigin: "0 0", borderRadius: "999px" });
  if (from?.width && !quiet() && el.animate) {
    el.style.animation = "none";
    el.animate([{ ...oval(el.getBoundingClientRect()), opacity: 0.6 }, { transform: "none", transformOrigin: "0 0", opacity: 1 }], { duration: 360, easing: "cubic-bezier(0.2, 1.12, 0.3, 1)" });
    for (const part of el.children) part.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 170, delay: 150, fill: "backwards" });
  }
  return {
    el,
    choose(mode) {
      light(ways, mode);
      el.classList.toggle("sized", mode === "size");
    },
    shape: sizes.mark,
    steps(n, undone = 0) { undo.disabled = !n; redo.disabled = !undone; },
    away(on) {
      el.classList.toggle("away", !!on);
    },
    close() {
      if (!from?.width || quiet() || !el.animate) return leave(el, 170);
      el.classList.add("leaving");
      el.style.animation = "none";
      const r = el.getBoundingClientRect();
      for (const part of el.children) part.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 90, fill: "forwards" });
      el.animate([{ transform: "none", transformOrigin: "0 0", opacity: 1 }, { ...oval(r), opacity: 0.5 }], { duration: 230, easing: "cubic-bezier(0.5, 0, 0.3, 1)", fill: "forwards" }).finished.then(() => el.remove(), () => el.remove());
    },
  };
}
