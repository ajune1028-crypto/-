// The top of home. 일상 and 창작 stand there, each over its own half, with the line between the halves and the three round
// buttons: that is this app's face (the owner, 25 December: "반으로 나뉜 게 우리 정체성이란 말이야", "일상 창작 그대로 있는데 뭐 누르면 이런
// 식으로 뜨게"). What a round button opens (설정) and a notice come into the row under the names, where the small words were.
// What one does with the rooms themselves (a new one, one to go into by a code, moving or sizing them all) stands in the
// names' own place and is said as they are, in big words with small ones under them, until it is done ("방 크기 전체 막 하는, 즉
// 아이콘 3개 아닌 것들은 일상 창작이 있을 필요가 없어"). What is about one half opens in that half alone. The buttons never move.
//
// It is felt to come, without a shadow or a dark over the rooms ("그림자 같은 거는 좀 없애 주고, 저기에 들어온 것같이", "거기 뭐가 생겼다를 느끼게"):
//  - the fine line under the titles comes down and the rooms go down with it, so nothing is covered (a colour chosen in
//    설정 is seen on them);
//  - the line gives once like a string, pulled first where the press was;
//  - my colour runs from there to both its ends and stays while something is there;
//  - a little light comes out under it;
//  - and what came sits down in it, the first thing first.
// It leaves the same way back. With 동작 줄이기 it is simply there, its line in my colour.

import { h, icon, swallowPress } from "./dom.js";
import { bloomLabel } from "./motion.js";

const NS = "http://www.w3.org/2000/svg";
const REACH = 26; // px kept above and below the line for its swing
const SETTLE = 0.85; // s, by when it hangs still again
const IN = { duration: 440, easing: "cubic-bezier(0.2, 0.86, 0.24, 1)" };
const OUT = { duration: 280, easing: "cubic-bezier(0.4, 0.1, 0.3, 1)" };
const HALVES = ["daily", "creative"];
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** How far from its rest a line pulled `pull` px stands `t` seconds after it was let go: a swing and a half. */
export function swing(t, pull) {
  return t <= 0 || t >= SETTLE ? 0 : 1.9 * pull * Math.exp(-5.2 * t) * Math.sin(11.5 * t);
}

/**
 * The line from (0, 0) to (w, 0) held `b` px off its rest at x, as path data: its two halves, each from x to its end
 * (so a colour can run along them from there), and what lies between it and its rest.
 */
export function stringPath(w, x, b) {
  const n = (v) => String(Math.round(v * 100) / 100);
  const left = `C ${n(x * 0.55)} ${n(b)} ${n(x * 0.45)} 0 0 0`;
  const right = `C ${n(x + (w - x) * 0.45)} ${n(b)} ${n(x + (w - x) * 0.55)} 0 ${n(w)} 0`;
  const back = `C ${n(x * 0.45)} 0 ${n(x * 0.55)} ${n(b)} ${n(x)} ${n(b)}`;
  return { left: `M ${n(x)} ${n(b)} ${left}`, right: `M ${n(x)} ${n(b)} ${right}`, under: `M 0 0 ${back} ${right} Z` };
}

/** The line itself: { el, size(w), at(x), pluck(px) }. */
function createLine() {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "sky-line");
  svg.setAttribute("aria-hidden", "true");
  const part = (cls) => {
    const p = document.createElementNS(NS, "path");
    p.setAttribute("class", cls);
    p.setAttribute("pathLength", "1");
    svg.append(p);
    return p;
  };
  const under = part("sky-under");
  const left = part("sky-run");
  const right = part("sky-run");
  let w = 0;
  let x = 0;
  let b = 0;
  let pull = 0;
  let since = 0;
  let raf = 0;
  const draw = () => {
    if (!w) return;
    const d = stringPath(w, x, b);
    under.setAttribute("d", d.under);
    left.setAttribute("d", d.left);
    right.setAttribute("d", d.right);
  };
  const step = (now) => {
    raf = 0;
    if (!svg.isConnected) return;
    const t = (now - since) / 1000;
    b = Math.max(-REACH, Math.min(REACH, swing(t, pull)));
    draw();
    if (t < SETTLE) raf = requestAnimationFrame(step);
  };
  return {
    el: svg,
    size(width) {
      if (!width || width === w) return;
      x = w ? (x / w) * width : x || width / 2;
      w = width;
      svg.setAttribute("viewBox", `0 ${-REACH} ${w} ${2 * REACH}`);
      draw();
    },
    /** Where it is pulled from (never at its very ends: there it is tied). */
    at(px) {
      x = Math.max(0.14 * w, Math.min(0.86 * w, px));
      draw();
    },
    pluck(px) {
      if (still()) return;
      pull = px;
      since = performance.now();
      raf ||= requestAnimationFrame(step);
    },
  };
}

const open = new WeakMap(); // the home's root → the place as it stands open now

const halfOf = (root, side) => root.querySelector(`:scope > .home-wrap .half.${side}`);
const listOf = (root, side) => root.querySelector(`:scope > .home-wrap .half.${side} .half-scroll`);
/**
 * The head of home at rest, in px from the top of the root: the names' middle and their left in their half, where the row
 * under them begins, and where the line under it is.
 */
function rowOf(root) {
  const top = root.getBoundingClientRect().top;
  const name = root.querySelector(".half.daily .half-title");
  const title = name?.getBoundingClientRect();
  const head = root.querySelector(".half-head")?.getBoundingClientRect();
  const from = title ? Math.round(title.bottom - top + 2) : 0;
  const left = title ? title.left - root.getBoundingClientRect().left + (parseFloat(getComputedStyle(name).paddingLeft) || 0) : 16;
  return { middle: title ? (title.top + title.bottom) / 2 - top : 0, left, from, line: head ? head.bottom - top : from };
}
const cancelGlides = (n) => { for (const a of n?.getAnimations?.() || []) if (a.id === "sky") a.cancel(); };
function slide(n, from, how) {
  if (!n?.animate || still() || Math.abs(from) < 1) return;
  const anim = n.animate([{ transform: `translateY(${from}px)` }, { transform: "none" }], how);
  anim.id = "sky";
}
/** What `change` does to where the rooms stand is seen as their going there. */
function rooms(root, how, change) {
  const lists = HALVES.map((s) => listOf(root, s)).filter(Boolean);
  const was = lists.map((n) => n.getBoundingClientRect().top);
  lists.forEach(cancelGlides);
  for (const n of lists) n.style.transform = "";
  change();
  lists.forEach((n, i) => slide(n, was[i] - n.getBoundingClientRect().top, how));
}

/**
 * Something comes into the row under the names: `inside`, an element as tall as it needs. side: "daily" or "creative" when
 * it is about that half only (the other half stays as it is), else it is across both. over: the names step aside and it
 * begins in their place (its first row is --sky-first tall, its middle --sky-lead lower: on the names' own line). from: the
 * x (px on the screen) it was called from. The rooms go down as far as the line does. Returns { el (put on the page by whoever calls, then
 * enter()), mover (what goes down with the line), enter(), leave(done), drag(dy), settle(), row(), height(), line(), nudge(), side }.
 */
export function skyPlace(root, inside, { side = null, from = null, kind = "", over = false } = {}) {
  const line = createLine();
  const clip = h("div", { class: "sky-clip" }, inside);
  const mover = h("div", { class: "sky-move" }, h("span", { class: "sky-light", "aria-hidden": "true" }), clip, line.el);
  // Its paper goes down with the line, but begins softly under the names, and that beginning stands still.
  const paper = h("span", { class: "sky-paper" });
  // (Nothing of it shows above where it begins, so what moves in it never comes over the names.)
  const el = h("div", { class: "sky " + kind + (over ? " sky-over" : ""), data: side ? { side } : {} }, h("div", { class: "sky-back", "aria-hidden": "true" }, paper), mover);
  const moving = [paper, mover, inside];
  const sides = side ? [side] : HALVES;
  let row = null; // the head as it stood before (rowOf)
  let begins = 0; // px from the root's top to where the place begins
  let rest = 0; // how tall the row is with nothing in it
  let tall = 0; // and with this in it
  let dragged = 0;
  let gone = false;
  let sizes = null;
  // How far down the line is from where it rests: so far down stand the rooms, as whole as they were (theme.css .half-scroll).
  const say = () => {
    for (const s of HALVES) {
      if (sides.includes(s) && tall > rest + 0.5) root.style.setProperty("--sky-" + s, tall - rest + "px");
      else root.style.removeProperty("--sky-" + s);
    }
    el.style.setProperty("--sky-tall", tall + "px");
  };
  const measure = () => Math.max(rest, inside.offsetHeight);
  /** The line goes from `a` px off its place to `z` px off; what is inside stands still meanwhile. */
  const glide = (a, z, how, keep = false) => {
    moving.forEach(cancelGlides);
    if (still() || !mover.animate) return null;
    const go = (n, p, q) => {
      const anim = n.animate([{ transform: `translateY(${p}px)` }, { transform: `translateY(${q}px)` }], { ...how, fill: keep ? "both" : "none" });
      anim.id = "sky";
      return anim;
    };
    go(inside, -a, -z);
    go(paper, a, z);
    return go(mover, a, z);
  };
  const fit = () => {
    const box = root.getBoundingClientRect();
    if (side) {
      const r = halfOf(root, side)?.getBoundingClientRect();
      if (r) Object.assign(el.style, { left: r.left - box.left + "px", width: r.width - (side === "daily" ? 2 : 0) + "px", right: "auto" });
    }
    line.size(el.clientWidth);
  };
  const me = {
    el,
    mover,
    side,
    row: () => row,
    height: () => tall,
    line: () => begins + tall,
    enter() {
      const box = root.getBoundingClientRect();
      // Whatever was there (or is just leaving) goes at once and this one starts from where its line is: the window
      // changes. (The other half's own goes back up by itself.)
      const others = [...document.querySelectorAll(".sky")].filter((n) => n !== el && !(side && n.dataset.side && n.dataset.side !== side));
      const lowest = Math.max(0, ...others.map((n) => (n.querySelector(".sky-move") || n).getBoundingClientRect().bottom - box.top));
      open.get(root)?.drop();
      others.forEach((n) => n.remove());
      rooms(root, IN, () => {
        for (const s of HALVES) root.style.removeProperty("--sky-" + s);
        row = rowOf(root);
        begins = over ? 0 : row.from;
        rest = row.line - begins;
        el.style.top = begins + "px";
        const beside = (sel) => {
          const r = side === "daily" ? null : root.querySelector(sel)?.getBoundingClientRect();
          return r?.width ? box.right - r.left + "px" : "0px";
        };
        const vars = { "--sky-from": begins + "px", "--sky-rest": rest + "px", "--sky-first": row.from + "px", "--sky-lead": Math.max(0, 2 * row.middle - row.from) + "px", "--sky-left": row.left + "px", "--beside": beside("#home-reference"), "--beside-names": beside("#home-settings") };
        for (const [name, value] of Object.entries(vars)) el.style.setProperty(name, value);
        fit();
        open.set(root, me);
        root.classList.add("sky-open");
        if (side) root.dataset.skySide = side;
        else delete root.dataset.skySide;
        if (over) root.dataset.skyOver = side || "both";
        else delete root.dataset.skyOver;
        tall = measure();
        say();
      });
      const r = el.getBoundingClientRect();
      const x = (from ?? r.left + r.width / 2) - r.left;
      line.at(x);
      el.style.setProperty("--x", ((100 * x) / Math.max(1, r.width)).toFixed(1) + "%");
      const was = (lowest || begins + rest) - begins;
      glide(was - tall, 0, IN);
      line.pluck(was < tall - 2 ? 13 : 7);
      sizes = new ResizeObserver(() => {
        if (gone) return;
        fit();
        const now = measure();
        if (Math.abs(now - tall) < 1) return;
        const before = tall;
        rooms(root, { ...IN, duration: 320 }, () => {
          tall = now;
          say();
        });
        glide(before - now, 0, { ...IN, duration: 320 });
        line.pluck(now > before ? 6 : -5);
      });
      sizes.observe(inside);
      sizes.observe(root);
    },
    /** Under a finger: dy px off its place (up: below 0). */
    drag(dy) {
      if (gone) return;
      moving.forEach(cancelGlides);
      dragged = Math.min(0, dy);
      const put = (n, v) => { if (n) n.style.transform = v ? `translateY(${v}px)` : ""; };
      put(mover, dragged);
      put(paper, dragged);
      put(inside, -dragged);
      for (const s of sides) {
        cancelGlides(listOf(root, s));
        put(listOf(root, s), Math.max(dragged, rest - tall));
      }
    },
    /** Let go before it was far enough: back to its place. */
    settle() {
      const at = dragged;
      rooms(root, { ...IN, duration: 300 }, () => me.drag(0));
      glide(at, 0, { ...IN, duration: 300 });
      line.pluck(5);
    },
    /** The line gives a little (a notice came while it is open). */
    nudge: () => line.pluck(6),
    /** Another comes in its stead: this one is no longer what is open. */
    drop() {
      gone = true;
      sizes?.disconnect();
      moving.forEach(cancelGlides);
    },
    /** Back up, the rooms with it; `done` once it is gone. */
    leave(done = () => {}) {
      if (gone) return;
      gone = true;
      sizes?.disconnect();
      const at = dragged;
      el.classList.add("leaving");
      rooms(root, OUT, () => {
        for (const n of moving) n.style.transform = "";
        if (open.get(root) !== me) return;
        open.delete(root);
        for (const s of HALVES) root.style.removeProperty("--sky-" + s);
        root.classList.remove("sky-open");
        delete root.dataset.skySide;
        delete root.dataset.skyOver;
      });
      const anim = glide(at, rest - tall, OUT, true);
      line.pluck(-6);
      const end = () => {
        el.remove();
        done();
      };
      if (anim) anim.finished.then(end, end);
      else end();
    },
  };
  return me;
}

/** Whether something is in the place at the top of home now. */
export const skyIsOpen = (root) => open.has(root);

/**
 * A window of home at its top (the others, ui/dom.js openSheet, come up from below, in the rooms). side: it opens in that
 * half alone. note: small words under its name; with them it stands in the names' own place, else in the row under them.
 * It is closed at 설정's spot, one of a half at that half's + (each becomes the ✕). A press on the rooms closes it too, and
 * so does its line pushed up. Home's other buttons stay and work as ever: what they open comes in this one's stead (the
 * owner, 25 December: "그 아래에 무슨 플러스라던지 그것까지 사라지는 문제 없애 주고", "플러스 누르면 창이 바뀌는 거로"). Returns a
 * function that closes it.
 */
export function openSkySheet(root, title, build, { from = null, side = null, note = "" } = {}) {
  const shut = h("button", { class: "icon-btn sheet-close", type: "button", "aria-label": "닫기", onclick: () => close() }, icon(side ? "plus" : "close"));
  const body = h("div", { class: "sky-body" });
  const name = h("h2", { text: title });
  const panel = h("section", { class: "panel", role: "dialog", "aria-modal": "true", "aria-label": title }, h("div", { class: "sheet-head" }, name, note && h("p", { class: "sheet-note", text: note })), body);
  const place = skyPlace(root, panel, { from, side, kind: "sky-window", over: !!note });
  const grip = h("span", { class: "sky-grip", "aria-hidden": "true" });
  place.mover.append(grip);
  const scrim = h("div", { class: "scrim sky-sheet" + (side ? " one-half" : "") }, place.el, shut);
  const spot = (side ? halfOf(root, side)?.querySelector(".add") : root.querySelector("#home-settings"))?.getBoundingClientRect();
  if (spot?.width) {
    const box = root.getBoundingClientRect();
    Object.assign(shut.style, { left: spot.left - box.left + "px", top: spot.top - box.top + "px", width: spot.width + "px", height: spot.height + "px" });
  }
  const closers = [];
  let closing = false;
  const onKey = (event) => { if (event.key === "Escape") close(); };
  function close() {
    if (!scrim.isConnected || closing) return;
    closing = true;
    for (const fn of closers) fn();
    document.removeEventListener("keydown", onKey);
    scrim.classList.add("closing");
    scrim.inert = true;
    place.leave(() => scrim.remove());
  }
  // Its line pushed up takes it away; from inside, only once what it holds has been scrolled to its end.
  let pull = null;
  const start = (whole) => (e) => {
    if (e.touches.length !== 1 || closing) return void (pull = null);
    const t = e.touches[0];
    const field = !!e.target.closest?.("input, textarea, select, [contenteditable='true']");
    const atEnd = body.scrollTop + body.clientHeight >= body.scrollHeight - 1;
    pull = whole || (atEnd && !field) ? { x: t.clientX, y: t.clientY, at: performance.now(), dy: 0, on: false } : null;
  };
  const move = (e) => {
    if (!pull || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - pull.y;
    const dx = Math.abs(e.touches[0].clientX - pull.x);
    if (!pull.on && dy > -6) {
      if (dy > 4 || dx > 10) pull = null; // the other way scrolls what it holds
      return;
    }
    pull.on = true;
    pull.dy = Math.min(0, dy);
    if (e.cancelable) e.preventDefault();
    place.drag(pull.dy);
  };
  const isFar = (dy, ms) => -dy > place.height() * 0.28 || (-dy > 8 && -dy / Math.max(1, ms) > 0.6);
  const letGo = () => {
    if (!pull?.on) return void (pull = null);
    const far = isFar(pull.dy, performance.now() - pull.at);
    pull = null;
    if (far) close();
    else place.settle();
  };
  for (const [node, whole] of [[panel, false], [grip, true]]) {
    node.addEventListener("touchstart", start(whole), { passive: true });
    node.addEventListener("touchmove", move, { passive: false });
    node.addEventListener("touchend", letGo);
    node.addEventListener("touchcancel", letGo);
  }
  // (With a mouse the same, by the line.)
  grip.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch" || closing) return;
    grip.setPointerCapture?.(e.pointerId);
    const [y, at] = [e.clientY, performance.now()];
    const go = (ev) => place.drag(ev.clientY - y);
    const end = (ev) => {
      for (const [type, fn] of ways) grip.removeEventListener(type, fn);
      if (isFar(Math.min(0, ev.clientY - y), performance.now() - at)) close();
      else place.settle();
    };
    const ways = [["pointermove", go], ["pointerup", end], ["pointercancel", end]];
    for (const [type, fn] of ways) grip.addEventListener(type, fn);
  });
  // A press anywhere else on home only closes it: nothing under the finger is pressed. On one of home's own buttons it is
  // that button's.
  const elsewhere = (e) => {
    if (closing || (e.pointerType === "touch" && !e.isPrimary)) return;
    const on = e.target.closest?.(".home-wrap");
    if (!on || !root.contains(on) || e.target.closest(".add, .home-foot button, .home-top button")) return;
    swallowPress(e);
    close();
  };
  window.addEventListener("pointerdown", elsewhere, true);
  closers.push(() => window.removeEventListener("pointerdown", elsewhere, true));
  document.addEventListener("keydown", onKey);
  // It stands on the screen before it is filled: what fits itself to its place there (a room's page) can measure it.
  root.append(scrim);
  build(body, close, (fn) => closers.push(fn));
  place.enter();
  if (note) bloomLabel(name);
  // Whatever lies over the screen and is not a window of home steps aside (햇살 out of an edge).
  document.dispatchEvent(new CustomEvent("sheet-open"));
  return close;
}

let saying = 0;

/**
 * A notice on home is said by the half it is about, in the row under its name: the name lights up once in my colour, the
 * line under it takes it for as long, and nothing is covered. side: that half. Too long for it, it goes across both. With
 * a window across both there it takes that row for as long (its name or its small words); with the bar about every room
 * there, it hangs from the line. `el`: the notice (ui/dom.js toast made it); returns whether it was put here.
 */
export function skySay(root, el, ms, side = "daily") {
  const wrap = root.querySelector(":scope > .home-wrap");
  // (Over a sheet that covers home the notice comes where it always does there.)
  if (!wrap || root.querySelector(":scope > .scrim:not(.sky-sheet, .closing)")) return false;
  clearTimeout(saying);
  document.querySelectorAll(".sky.sky-said").forEach((n) => n.remove());
  root.classList.remove("sky-saying");
  const box = root.getBoundingClientRect();
  const now = open.get(root);
  el.classList.add("at-top");
  el.style.bottom = "";
  if (now?.el.classList.contains("sky-bar")) {
    el.classList.add("hangs");
    el.style.top = now.line() + "px";
    now.nudge();
    return true;
  }
  const row = now?.row() || rowOf(root);
  const half = halfOf(root, side).getBoundingClientRect();
  const beside = root.querySelector("#home-reference")?.getBoundingClientRect();
  const least = (r) => (beside?.width && r > beside.left ? beside.left : r) - 8;
  const put = (left, right) => Object.assign(el.style, { top: row.from + "px", left: left - box.left + "px", width: right - left + "px", right: "auto" });
  const inset = row.left;
  el.style.setProperty("--row", row.line - row.from + "px");
  const over = !!now && !now.side;
  put(half.left + inset, least(half.right));
  if (over || el.scrollHeight > (row.line - row.from) * 1.02 || el.scrollWidth > el.clientWidth + 1) put(box.left + inset, least(box.right));
  root.classList.add("sky-saying");
  root.dataset.saying = side;
  if (over || now?.side === side) now.nudge();
  else {
    // The half's own line, where it is at rest: only the colour runs, and a little light.
    const line = createLine();
    const place = h("div", { class: "sky sky-said", style: { left: half.left - box.left + "px", width: half.width + "px", right: "auto", top: row.from + "px", "--sky-rest": row.line - row.from + "px" } }, h("div", { class: "sky-move" }, h("span", { class: "sky-light", "aria-hidden": "true" }), line.el));
    root.append(place);
    line.size(place.clientWidth);
    line.at(place.clientWidth * 0.32);
    line.pluck(5);
    bloomLabel(halfOf(root, side).querySelector(".half-title"));
  }
  saying = setTimeout(() => {
    root.classList.remove("sky-saying");
    for (const n of document.querySelectorAll(".sky.sky-said")) {
      n.classList.add("leaving");
      setTimeout(() => n.remove(), 300);
    }
  }, ms);
  return true;
}
