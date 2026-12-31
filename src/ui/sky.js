// The top of home. 일상 and 창작 stand there, each over its own half, with the line between the halves and the three round
// buttons: that is this app's face (the owner, 25 December: "반으로 나뉜 게 우리 정체성이란 말이야", "일상 창작 그대로 있는데 뭐 누르면 이런
// 식으로 뜨게"). What a round button opens (설정) and a notice come into the row under the names, where the small words were.
// What one does with the rooms themselves (a new one, one to go into by a code, moving or sizing them all) stands in the
// names' own place and is said as they are, in big words with small ones under them, until it is done ("방 크기 전체 막 하는, 즉
// 아이콘 3개 아닌 것들은 일상 창작이 있을 필요가 없어"). What is about one half opens in that half alone. The buttons never move.
//
// It is felt to come, without a shadow or a dark over the rooms ("그림자 같은 거는 좀 없애 주고, 저기에 들어온 것같이", "거기 뭐가 생겼다를 느끼게"):
//  - the fine line under the titles comes down over the rooms, and what it brings with it; the rooms stand still (26
//    December: "그냥 그대로 있는데… 그 설정만 아래로 내려가는 느낌을 줘야 돼");
//  - the line gives once like a string, pulled first where the press was;
//  - my colour runs from there to both its ends and stays while something is there;
//  - a little light comes out under it;
//  - and what came sits down in it, the first thing first.
// It leaves the same way back. With 동작 줄이기 it is simply there, its line in my colour.
//
// The line is its handle. 설정 is drawn out of the line at rest by a finger (there is no button for it), and an open window
// is drawn as far as one likes, to the foot of the screen ("더 맨 아래까지 내릴 수 있게"): let go slowly it stays there,
// thrown it goes on to its next place (gone · as tall as it opened · the foot).

import { h, icon, swallowPress } from "./dom.js";
import { bloomLabel } from "./motion.js";
import { callLines, handWay } from "./string-line.js";
import { FOOT, letGoAt } from "./sky-stops.js";
import { dipLine, bendOf } from "./dip-line.js";
import { currentTheme } from "./theme.js";

const NS = "http://www.w3.org/2000/svg";
const REACH = 26; // px kept above and below the line for its swing
const IN = { duration: 440, easing: "cubic-bezier(0.2, 0.86, 0.24, 1)" };
const UP = 330; // ms: all the way up and gone
const HALVES = ["daily", "creative"];
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const open = new WeakMap(); // the home's root → the place as it stands open now

/**
 * Where the halves meet, in px from home's left (home.js splitStyle): the middle of the thin line as it is seen there. theme.css draws it
 * just beside the edge (--split), its grey 1.5 px out in the light, its white half a px out in the dark (the owner, 27 December:
 * "세모가 오른쪽으로 기울었지않아?").
 */
export const pillarOf = (root) => (root.clientWidth * (parseFloat(root.style.getPropertyValue("--pillar")) || 50)) / 100 - (currentTheme() === "dark" ? 0.5 : 1.5);
const halfOf = (root, side) => root.querySelector(`:scope > .home-wrap .half.${side}`);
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

/**
 * Something comes into the row under the names: `inside`, an element as tall as it needs. side: "daily" or "creative" when
 * it is about that half only (the other half stays as it is), else it is across both. over: the names step aside and it
 * begins in their place (its first row is --sky-first tall, its middle --sky-lead lower: on the names' own line). from: the
 * x (px on the screen) it was called from. It lies over the rooms; they do not move. Returns { el (put on the page by whoever
 * calls, then enter()), mover (what goes down with the line), enter(), leave(done), take(), to(h), go(h), first(), most(),
 * rest(), row(), height(), line(), nudge(), side }: h is how far down the line stands, in px from where the place begins.
 */
export function skyPlace(root, inside, { side = null, from = null, kind = "", over = false } = {}) {
  const line = dipLine();
  const clip = h("div", { class: "sky-clip" }, inside);
  const mover = h("div", { class: "sky-move" }, h("span", { class: "sky-light", "aria-hidden": "true" }), clip, line.el);
  // Its paper goes down with the line, but begins softly under the names, and that beginning stands still.
  const paper = h("span", { class: "sky-paper" });
  // (Nothing of it shows above where it begins, so what moves in it never comes over the names.)
  const el = h("div", { class: "sky " + kind + (over ? " sky-over" : ""), data: side ? { side } : {} }, h("div", { class: "sky-back", "aria-hidden": "true" }, paper), mover);
  const moving = [paper, mover, inside];
  let row = null; // the head as it stood before (rowOf)
  let begins = 0; // px from the root's top to where the place begins
  let rest = 0; // how tall the row is with nothing in it
  let tall = 0; // and with this in it
  let byHand = false; // drawn to a height of its own; else it is as tall as what is in it
  let gone = false;
  let sizes = null;
  const say = () => el.style.setProperty("--sky-tall", tall + "px");
  const measure = () => Math.max(rest, inside.offsetHeight);
  /** So tall by hand; null: as tall as what is in it again. */
  const put = (h) => {
    byHand = h !== null;
    el.classList.toggle("by-hand", byHand);
    Object.assign(inside.style, byHand ? { height: h + "px", maxHeight: "none" } : { height: "", maxHeight: "" });
    tall = byHand ? h : measure();
    say();
    line.point(atFoot() ? -1 : 1);
  };
  /** At its lowest there is only up from there: its tip says so (the owner: "맨끝까지 내렸을때는. 이렇게 되는건 인정할게"). */
  const atFoot = () => tall >= me.most() - 2;
  /** Where home's own tip stands, from this one's left. */
  const homeTip = () => pillarOf(root) - (el.getBoundingClientRect().left - root.getBoundingClientRect().left);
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
  /**
   * All the way up and gone: the foot of the paper goes from `from` px down to where the place begins, solid to the last (what has not
   * gone yet is never seen through: the owner, 27 December), what is on it standing still as it is covered; its line goes with it as far
   * as home's own and stays there.
   */
  const rise = (from) => {
    [...moving, line.el].forEach(cancelGlides);
    if (still() || !mover.animate) return null;
    const at = Array.from({ length: 23 }, (_, i) => { const t = i / 22; return from * (1 - (0.4 * t * t * (3 - 2 * t) + 0.6 * (1 - (1 - t) * (1 - t)))); });
    const go = (n, f) => {
      const anim = n.animate(at.map((foot) => ({ transform: `translateY(${f(foot).toFixed(2)}px)` })), { duration: UP, easing: "linear", fill: "both" });
      anim.id = "sky";
      return anim;
    };
    go(inside, (foot) => tall - foot);
    go(paper, (foot) => foot - tall);
    go(line.el, (foot) => Math.max(0, rest - foot));
    return go(mover, (foot) => foot - tall);
  };
  const fit = () => {
    const box = root.getBoundingClientRect();
    if (side) {
      const r = halfOf(root, side)?.getBoundingClientRect();
      if (r) Object.assign(el.style, { left: r.left - box.left + "px", width: r.width - (side === "daily" ? 2 : 0) + "px", right: "auto" });
    }
    // (It dips where the halves meet, as home's own does; that of one half in its middle.)
    line.size(el.clientWidth, side ? el.clientWidth / 2 : pillarOf(root) - (el.getBoundingClientRect().left - box.left));
  };
  const me = {
    el,
    mover,
    side,
    row: () => row,
    height: () => tall,
    line: () => begins + tall,
    /** Where on the screen its tip is. */
    tip: () => el.getBoundingClientRect().left + line.x(),
    rest: () => rest,
    /** Where on the screen the line is now, on its way or at rest. */
    lineNow: () => mover.getBoundingClientRect().bottom,
    /** The lowest it goes: the foot of the screen. */
    most: () => Math.max(rest, root.clientHeight - begins - FOOT),
    /** As tall as it opens by itself. */
    first() {
      if (!byHand) return tall;
      const h = tall;
      put(null);
      const own = tall;
      put(h);
      return own;
    },
    /** shut: a finger draws it out: it begins as the line under the names. */
    enter({ shut = false } = {}) {
      const box = root.getBoundingClientRect();
      // Whatever was there (or is just leaving) goes at once and this one starts from where its line is: the window
      // changes. (The other half's own goes back up by itself.)
      const others = [...document.querySelectorAll(".sky")].filter((n) => n !== el && !(side && n.dataset.side && n.dataset.side !== side));
      const tip = open.get(root)?.tip();
      const lowest = Math.max(0, ...others.map((n) => (n.querySelector(".sky-move") || n).getBoundingClientRect().bottom - box.top));
      open.get(root)?.drop();
      others.forEach((n) => n.remove());
      {
        row = rowOf(root);
        begins = over ? 0 : row.from;
        rest = row.line - begins;
        el.style.top = begins + "px";
        const vars = { "--sky-from": begins + "px", "--sky-rest": rest + "px", "--sky-first": row.from + "px", "--sky-lead": Math.max(0, 2 * row.middle - row.from) + "px", "--sky-left": row.left + "px" };
        for (const [name, value] of Object.entries(vars)) el.style.setProperty(name, value);
        fit();
        open.set(root, me);
        root.classList.add("sky-open", "sky-tip");
        if (side) root.dataset.skySide = side;
        else delete root.dataset.skySide;
        if (over) root.dataset.skyOver = side || "both";
        else delete root.dataset.skyOver;
        put(shut ? rest : null);
      }
      const r = el.getBoundingClientRect();
      const x = (from ?? r.left + r.width / 2) - r.left;
      // One tip, that of home's own line (or of the window before): it comes down with this one and goes back up with it (the owner,
      // 27 December: "하나에서 잘 나오는 그런 느낌이여야… 저 화살표가 여기에도 나오는").
      if (shut) line.at(x);
      else line.from(tip === undefined ? homeTip() : tip - r.left);
      el.style.setProperty("--x", ((100 * x) / Math.max(1, r.width)).toFixed(1) + "%");
      if (!shut) {
        const was = (lowest || begins + rest) - begins;
        glide(was - tall, 0, IN);
        line.pluck(was < tall - 2 ? 13 : 7);
      }
      let high = root.clientHeight;
      sizes = new ResizeObserver(() => {
        if (gone) return;
        fit();
        if (byHand) {
          // The screen turned, or a keyboard came: at its foot it stays at its foot.
          const most = me.most();
          if (tall > most || (high !== root.clientHeight && Math.abs(tall - (most + high - root.clientHeight)) < 2)) put(most);
          high = root.clientHeight;
          return;
        }
        high = root.clientHeight;
        const now = measure();
        if (Math.abs(now - tall) < 1) return;
        const before = tall;
        tall = now;
        say();
        glide(before - now, 0, { ...IN, duration: 320 });
        line.pluck(now > before ? 6 : -5);
      });
      sizes.observe(inside);
      sizes.observe(root);
    },
    /** A finger takes hold of the line, wherever it is on its way. Returns how far down it is. */
    take() {
      if (gone) return tall;
      const at = mover.getBoundingClientRect().bottom - root.getBoundingClientRect().top - begins;
      moving.forEach(cancelGlides);
      put(Math.max(rest, at));
      return tall;
    },
    /** Under the finger, no lower than its lowest. */
    to(h) {
      if (gone) return;
      put(Math.min(me.most(), Math.max(rest, h)));
    },
    /** Let go: on to a height of its own, or (own) to as tall as what is in it. */
    go(h, { own = false } = {}) {
      if (gone) return;
      const from = tall;
      const land = () => put(own ? null : h);
      if (h >= from - 0.5) {
        land();
        glide(from - tall, 0, { ...IN, duration: 340 });
      } else {
        const anim = glide(0, h - from, { ...IN, duration: 300 }, true);
        if (anim) anim.finished.then(() => { if (!gone && tall === from) { land(); moving.forEach(cancelGlides); } }, () => {});
        else land();
      }
      line.pluck(h > from + 2 ? 8 : h < from - 2 ? -6 : 4);
    },
    /** The line gives a little (a notice came while it is open). */
    nudge: () => line.pluck(6),
    /** A finger has the line at x (on the screen), so far off its rest; letGo: no longer. */
    held(x, s, way) {
      // Where it can go no further it lies flat: it does not swell round the finger (the owner, 27 December: "튀어나온 거… 제한된다는 느낌").
      const free = Math.max(0, Math.min(1, (s < 0 ? tall - rest : me.most() - tall) / 40));
      line.hold(x - el.getBoundingClientRect().left, s * free, s < 0 || way < 0 ? 0 : 7 * free, atFoot() ? -1 : tall <= rest + 1 ? 1 : way);
    },
    letGo: (up) => line.free(up),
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
      const at = mover.getBoundingClientRect().bottom - root.getBoundingClientRect().top - begins - tall;
      el.classList.add("leaving");
      if (open.get(root) === me) {
        open.delete(root);
        root.classList.remove("sky-open");
        delete root.dataset.skySide;
        delete root.dataset.skyOver;
      }
      const anim = rise(tall + at);
      line.back(homeTip());
      const end = () => {
        el.remove();
        if (!open.get(root)) root.classList.remove("sky-tip");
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
 * It is closed by the ✕ in its own row, one of a half at that half's + (which becomes the ✕). A press on the rooms closes it
 * too, and so does its line pushed up. drawn: a finger is drawing it out of the line: it begins there, and what this returns
 * has .line to go on with (`holdLine`). Home's other buttons stay and work as ever: what they open comes in this one's stead (the
 * owner, 25 December: "그 아래에 무슨 플러스라던지 그것까지 사라지는 문제 없애 주고", "플러스 누르면 창이 바뀌는 거로"). Returns a
 * function that closes it.
 */
export function openSkySheet(root, title, build, { from = null, side = null, note = "", drawn = false } = {}) {
  const shut = h("button", { class: "icon-btn sheet-close", type: "button", "aria-label": "닫기", onclick: () => close() }, icon(side ? "plus" : "close"));
  const body = h("div", { class: "sky-body" });
  const name = h("h2", { text: title });
  const inRow = !side && !note;
  const panel = h("section", { class: "panel", role: "dialog", "aria-modal": "true", "aria-label": title }, h("div", { class: "sheet-head" }, name, note && h("p", { class: "sheet-note", text: note }), inRow && shut), body);
  const place = skyPlace(root, panel, { from, side, kind: "sky-window", over: !!note });
  const grip = h("span", { class: "sky-grip", "aria-hidden": "true" });
  place.mover.append(grip);
  const scrim = h("div", { class: "scrim sky-sheet" + (side ? " one-half" : "") }, place.el, !inRow && shut);
  // (One in the names' own place has its ✕ before the buttons there, never under one of them; one of a half where its + is.)
  const by = inRow ? null : (side ? halfOf(root, side)?.querySelector(".add") : root.querySelector(".home-kebab"))?.getBoundingClientRect();
  const first = side ? 0 : root.querySelector(".home-top")?.getBoundingClientRect().left;
  if (by?.width) {
    const box = root.getBoundingClientRect();
    Object.assign(shut.style, { left: (side ? by.left : first - by.width - 5) - box.left + "px", top: by.top - box.top + "px", width: by.width + "px", height: by.height + "px" });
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
  // Its line under a finger. What was let go lands: thrown down it goes on to the next place that way, thrown up it is
  // gone, let go slowly it stays where it is (ui/sky-stops.js).
  let taken = 0;
  let woken = null; // looks again at what the line has passed
  let hand = null; // which way the finger goes
  let went = 0; // how far it had gone, and how far the line was bent then
  let bend = 0;
  const line = {
    take(x) {
      taken = place.take();
      hand = handWay(null, 0);
      went = bend = 0;
      if (x !== undefined) place.held(x, 0);
      return !closing;
    },
    move(dy, x) {
      if (closing) return;
      // The cord gives first, where the finger is; the paper comes after it.
      bend = bendOf(bend, dy - went);
      went = dy;
      hand = handWay(hand, dy);
      place.to(taken + dy - Math.max(0, bend));
      place.held(x, bend, hand.way);
      woken?.();
    },
    letGo(v) {
      if (closing) return;
      const [h, first, most, shutAt] = [place.height(), place.first(), place.most(), place.rest()];
      const to = letGoAt({ h, v, first, most, shut: shutAt, drawing: taken <= shutAt + 1 });
      place.letGo(!!to.gone && hand?.way < 0);
      if (to.gone) return close();
      for (const ms of [30, 140, 260, 380]) setTimeout(() => woken?.(), ms);
      place.go(to.to, { own: !!to.own });
    },
  };
  holdLine(grip, () => (closing ? null : line));
  // From inside it, only upwards, and once what it holds has been scrolled to its end.
  let pull = null;
  panel.addEventListener("touchstart", (e) => {
    pull = null;
    if (e.touches.length !== 1 || closing || e.target.closest?.("input, textarea, select, [contenteditable='true']")) return;
    if (body.scrollTop + body.clientHeight < body.scrollHeight - 1) return;
    pull = { x: e.touches[0].clientX, y: e.touches[0].clientY, on: false, speed: speedOf() };
  }, { passive: true });
  panel.addEventListener("touchmove", (e) => {
    if (!pull || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - pull.y;
    if (!pull.on) {
      if (dy > 4 || Math.abs(e.touches[0].clientX - pull.x) > 10) return void (pull = null); // the other way scrolls what it holds
      if (dy > -6) return;
      pull.on = line.take(e.touches[0].clientX);
    }
    if (e.cancelable) e.preventDefault();
    pull.speed.at(e.touches[0].clientY);
    line.move(Math.min(0, dy), e.touches[0].clientX);
  }, { passive: false });
  const inside = () => {
    if (pull?.on) line.letGo(pull.speed.now());
    pull = null;
  };
  panel.addEventListener("touchend", inside);
  panel.addEventListener("touchcancel", inside);
  /**
   * The line that comes down wakes what it passes, one after another (the owner, 26 December: "뭘 눌러야 되는지, 뭐가 활성되어 있고…
   * 무슨 가능성과 자율성이 있는지 그 선 같은 거로 알려주잖아. 그렇듯이 설정도"): it runs round each thing that can be pressed once, and
   * what is on lights up. Drawn further, or scrolled up to it, the rest answer in their turn.
   */
  function wakeAsPassed(things) {
    if (still()) return;
    for (const el of things) el.classList.add("asleep");
    const wake = (el) => el.classList.remove("asleep");
    const run = callLines(things, { ordered: true, step: 34, wait: 40, pull: 3, on: wake, foot: () => place.lineNow(), gate: (el) => { const r = el.getBoundingClientRect(); return r.height > 4 && r.top + 20 < place.lineNow() - 6; } });
    const look = () => run.kick();
    const soon = [60, 160, 260, 360, 460, 700].map((ms) => setTimeout(look, ms));
    // (Whatever happens, nothing stays unseen.)
    soon.push(setTimeout(() => { if (taken <= place.rest() + 1) things.forEach(wake); }, 1300));
    body.addEventListener("scroll", look, { passive: true });
    woken = look;
    closers.push(() => { soon.forEach(clearTimeout); run.stop(); things.forEach(wake); });
  }
  // A press anywhere else on home only closes it: nothing under the finger is pressed. On one of home's own buttons it is
  // that button's.
  const elsewhere = (e) => {
    if (closing || (e.pointerType === "touch" && !e.isPrimary)) return;
    const on = e.target.closest?.(".home-wrap");
    if (!on || !root.contains(on) || e.target.closest(".add, .home-foot button, .home-top button, .home-line")) return;
    swallowPress(e);
    close();
  };
  window.addEventListener("pointerdown", elsewhere, true);
  closers.push(() => window.removeEventListener("pointerdown", elsewhere, true));
  document.addEventListener("keydown", onKey);
  // It stands on the screen before it is filled: what fits itself to its place there (a room's page) can measure it.
  root.append(scrim);
  const made = build(body, close, (fn) => closers.push(fn));
  place.enter({ shut: drawn });
  if (made?.wake) wakeAsPassed(made.wake);
  if (note) bloomLabel(name);
  // Whatever lies over the screen and is not a window of home steps aside (햇살 out of an edge).
  document.dispatchEvent(new CustomEvent("sheet-open"));
  close.line = line;
  return close;
}

/** How fast a finger goes: at(y) as it moves, now() in px/ms over the last moment. */
function speedOf() {
  const seen = [];
  return {
    at(y) {
      const t = performance.now();
      seen.push([t, y]);
      while (seen.length > 2 && t - seen[0][0] > 90) seen.shift();
    },
    now() {
      if (seen.length < 2) return 0;
      const [t0, y0] = seen[0];
      const [t1, y1] = seen.at(-1);
      // (Held still before it is let go, it was not thrown.)
      return performance.now() - t1 > 80 ? 0 : (y1 - y0) / Math.max(8, t1 - t0);
    },
  };
}

/**
 * A line held by `el`: who() gives what it moves ({ take(), move(dy), letGo(px/ms) }) once the finger has gone a few px its
 * way (null: nothing), so a window can be drawn out of it. down: only downwards. Returns whether a press on it was a pull
 * (its click is none then). feel: what the line itself does under a finger before that: { press(x), slide(x, dy), free() }.
 */
export function holdLine(el, who, { down = false, feel = null } = {}) {
  let hold = null;
  let pulled = false;
  el.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary || (e.pointerType === "mouse" && e.button)) return;
    pulled = false;
    hold = { id: e.pointerId, x: e.clientX, y: e.clientY, what: null, speed: speedOf() };
    hold.speed.at(e.clientY);
    feel?.press(e.clientX);
  });
  el.addEventListener("pointermove", (e) => {
    if (hold?.id !== e.pointerId) return;
    const dy = e.clientY - hold.y;
    if (!hold.what) {
      feel?.slide(e.clientX, dy);
      if (Math.abs(dy) < 5 || Math.abs(dy) < Math.abs(e.clientX - hold.x)) return;
      hold.what = !down || dy > 0 ? who(e) : null;
      if (!hold.what?.take(e.clientX)) return void ((hold = null), feel?.free());
      pulled = true;
      // (Only now: caught from the start, a plain press on what stands in the line would not be its own.)
      try { el.setPointerCapture?.(e.pointerId); } catch { /* it is up already */ }
    }
    hold.speed.at(e.clientY);
    hold.what.move(dy, e.clientX);
  });
  const up = (e) => {
    if (hold?.id !== e.pointerId) return;
    const h = hold;
    hold = null;
    feel?.free();
    h.what?.letGo(e.type === "pointerup" ? h.speed.now() : 0);
  };
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  return () => pulled;
}

let saying = 0;

/**
 * A notice on home is said by the half it is about, in the row under its name: the name lights up once in my colour, the
 * line under it takes it for as long, and nothing is covered. side: that half. Too long for it, it goes on into the other
 * from its own end: 창작's from the right (the owner, 27 December: "오른쪽거를 창작방을 넣었는데. 완쪽에 나타나는건 좀.."). With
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
  root.classList.add("sky-saying");
  let both = over;
  if (over) put(box.left + inset, least(box.right));
  else {
    // As wide as its words in one line, or as the screen.
    Object.assign(el.style, { left: "0", right: "auto", width: "max-content" });
    const wide = Math.min(Math.ceil(el.getBoundingClientRect().width) + 1, box.width - inset - 8);
    const from = side === "creative" && wide > half.width - inset - 8 ? half.right - 8 - wide : half.left + inset;
    both = from < half.left || from + wide > half.right;
    put(from, from + wide);
  }
  root.dataset.saying = both ? "both" : side;
  if (over || now?.side === side) now.nudge();
  else {
    // The half's own line, where it is at rest: only the colour runs, and a little light.
    const line = dipLine({ plain: true });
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
