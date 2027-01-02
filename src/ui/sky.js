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
//  - and what came is there as the line passes it, on paper that is solid from the first moment to the last.
//
// One thing after another, each begun softly as the one before it comes to rest, so that there is always one thing to look at (the owner,
// 31 December: "먼저 글자가 바뀌고 창작에서 막 새방… 그리고서 화살표… 오른쪽 그거 눌렀으면 오른쪽으로 가고. 그리고서 펼쳐지는거지…
// 그 다시 들어갈때도 마찬가지로", and before it "끊기고", "닫을때 무슨 애니메이션이 뜨고 막 그러는", "너무 빨라"):
//  1. the name changes, the new one in my colour;
//  2. the tip of home's own line goes along it to where this will open: to the half whose + was pressed;
//  3. there it unfolds. And back: it folds up into home's line, the tip goes home along it, the name is the old one again.
// With 동작 줄이기 it is simply there, its line in my colour.
//
// The line is its handle. 설정 is drawn out of the line at rest by a finger (there is no button for it), and an open window
// is drawn as far as one likes, to the foot of the screen ("더 맨 아래까지 내릴 수 있게"): let go slowly it stays there,
// thrown it goes on to its next place (gone · as tall as it opened · the foot).

import { h, icon, swallowPress } from "./dom.js";
import { bloomLabel } from "./motion.js";
import { callLines, handWay } from "./string-line.js";
import { FOOT, letGoAt } from "./sky-stops.js";
import { dipLine, bendOf, lineIn, TIP } from "./dip-line.js";
import { currentTheme } from "./theme.js";

const NS = "http://www.w3.org/2000/svg";
const REACH = 26; // px kept above and below the line for its swing
// How it unfolds, and how it folds up again (theme.css has the same two for the line's colour: --sky-in, --sky-out).
const IN = { duration: 600, easing: "cubic-bezier(0.32, 0.05, 0.14, 1)" };
const OUT = { duration: 560, easing: "cubic-bezier(0.36, 0.05, 0.18, 1)" };
const WORD = 110; // ms for a name to go; the other one comes after that
const TURN = 290; // ms for the tip to go along home's line
// A step of what is there already: it grew a little, or a finger let go of its line.
const STEP = { duration: 340, easing: "cubic-bezier(0.2, 0.86, 0.24, 1)" };
const HALVES = ["daily", "creative"];
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const open = new WeakMap(); // the home's root → the place as it stands open now
const places = new WeakMap(); // a place's element → the place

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
  // (Where the line is drawn, to the part of a pixel: a window's line that began beside it was seen to step, the owner's photo of 31
  // December: its arrow and a stump of it hung over home's line.)
  const own = root.querySelector(":scope > .home-wrap .home-line .sky-line")?.getBoundingClientRect();
  return { middle: title ? (title.top + title.bottom) / 2 - top : 0, left, from, line: own?.height ? own.top + own.height / 2 - top : head ? head.bottom - top : from };
}

/**
 * Something comes into the row under the names: `inside`, an element as tall as it needs. side: "daily" or "creative" when
 * it is about that half only (the other half stays as it is), else it is across both. over: the names step aside and it
 * begins in their place (its first row is --sky-first tall, its middle --sky-lead lower: on the names' own line). from: the
 * x (px on the screen) it was called from. It lies over the rooms; they do not move. Returns { el, settle() (its place is measured:
 * called before el is put on the page), mover (what goes down with the line), enter(), leave(done), take(), to(h), go(h), first(), most(),
 * rest(), row(), height(), line(), nudge(), side }: h is how far down the line stands, in px from where the place begins.
 */
export function skyPlace(root, inside, { side = null, from = null, kind = "", over = false } = {}) {
  const line = dipLine();
  const clip = h("div", { class: "sky-clip" }, inside);
  const mover = h("div", { class: "sky-move" }, h("span", { class: "sky-light", "aria-hidden": "true" }), clip, line.el);
  // Its paper comes out of home's line and goes down with it, solid; over the line, in the row under the names, there is only its soft
  // beginning, that stands still.
  const paper = h("span", { class: "sky-paper" });
  const el = h("div", { class: "sky " + kind + (over ? " sky-over" : ""), data: side ? { side } : {} }, h("span", { class: "sky-row", "aria-hidden": "true" }), h("div", { class: "sky-back", "aria-hidden": "true" }, paper), mover);
  let row = null; // the head as it stood before (rowOf)
  let begins = 0; // px from the root's top to where the place begins
  let rest = 0; // how tall the row is with nothing in it
  let tall = 0; // and with this in it
  // (Asked of the page once, then known: to ask it again while anything moves makes it measure all of home anew.)
  let ground = { left: 0, top: 0, width: 0, height: 0 }; // the root, on the screen
  let off = 0; // px from the root's left to where the place begins
  let across = 0; // how wide it is
  let way = null; // where it is on its way: { y (px off its place at the start), z (at the end), go: Animation, all }
  let waits = null; // another came down over it: it is gone once this is settled
  let lands = () => {}; // tells that it has come all the way down (or will not)
  let there = false; // it has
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
  const homeTip = () => pillarOf(root) - off;
  const halt = () => { for (const a of way?.all || []) a.cancel(); way = null; };
  /** How far it is on its way, 0 to 1. */
  const far = () => (way ? way.go.effect.getComputedTiming().progress ?? (way.go.playState === "finished" ? 1 : 0) : 1);
  /** How far down its line stands at this moment. */
  const now = () => (way ? tall + way.y + (way.z - way.y) * far() : tall);
  /**
   * The line goes from `y` px off its place to `z` px off, what is inside standing still on the screen meanwhile: the paper is drawn over
   * it, or away. keep: it stays where it has come to.
   */
  const glide = (y, z, how, keep = false) => {
    halt();
    if (still() || !mover.animate) return null;
    const go = (n, s) => {
      const anim = n.animate([{ transform: `translateY(${s * y}px)` }, { transform: `translateY(${s * z}px)` }], { duration: how.duration, easing: how.easing, fill: keep ? "both" : "none" });
      anim.id = "sky";
      return anim;
    };
    const all = [go(inside, -1), go(paper, 1), go(mover, 1)];
    const mine = (way = { y, z, all, go: all[2] });
    all[2].finished.then(() => { if (way === mine && !keep) way = null; }, () => {});
    return all[2];
  };
  /** Its place across. All is asked of home first, and only then said. */
  const fit = () => {
    const r = side && halfOf(root, side)?.getBoundingClientRect();
    const pillar = side ? 0 : pillarOf(root);
    ground = root.getBoundingClientRect();
    off = r ? r.left - ground.left : 0;
    across = r ? r.width - (side === "daily" ? 2 : 0) : ground.width;
    if (r) Object.assign(el.style, { left: off + "px", width: across + "px", right: "auto" });
    // (It dips where the halves meet, as home's own does; that of one half in its middle.)
    line.size(across, side ? across / 2 : pillar - off);
  };
  /** The head of home and its place there. */
  const settle = () => {
    row = rowOf(root);
    begins = row.from;
    rest = row.line - begins;
    fit();
    el.style.top = begins + "px";
    const vars = { "--sky-from": begins + "px", "--sky-rest": rest + "px", "--sky-first": row.from + "px", "--sky-lead": Math.max(0, 2 * row.middle - row.from) + "px", "--sky-left": row.left + "px" };
    for (const [name, value] of Object.entries(vars)) el.style.setProperty(name, value);
  };
  const me = {
    el,
    mover,
    side,
    settle,
    row: () => row,
    height: () => tall,
    line: () => begins + tall,
    rest: () => rest,
    /** Where on the screen the line is now, on its way or at rest. */
    lineNow: () => ground.top + begins + now(),
    /** The lowest it goes: the foot of the screen. */
    most: () => Math.max(rest, ground.height - begins - FOOT),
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
      if (!row) settle();
      const others = [...document.querySelectorAll(".sky")].filter((n) => n !== el);
      // (Opened again while it is still going: it comes back from where it is.)
      const again = others.map((n) => places.get(n)).find((it) => it?.side === side && it.side && it.unfolded());
      const begin = again ? again.lineNow() - ground.top - begins : rest;
      open.get(root)?.drop();
      places.set(el, me);
      open.set(root, me);
      root.classList.add("sky-open");
      delete root.dataset.skyGoing;
      if (side) root.dataset.skySide = side;
      else delete root.dataset.skySide;
      if (over) root.dataset.skyOver = side || "both";
      else delete root.dataset.skyOver;
      const x = from === null ? across / 2 : from - ground.left - off;
      el.style.setProperty("--x", ((100 * x) / Math.max(1, across)).toFixed(1) + "%");
      put(shut ? rest : null);
      // One tip, that of home's own line: it goes along it to where this opens, comes down with it, and goes back the same way (the
      // owner, 27 December: "하나에서 잘 나오는 그런 느낌이여야… 저 화살표가 여기에도 나오는").
      const own = lineIn(root.querySelector(":scope > .home-wrap .home-line"));
      const mid = side ? across / 2 : homeTip();
      const landed = new Promise((done) => (lands = done));
      landed.then(() => (there = true));
      const unfold = () => {
        if (gone || !el.classList.contains("folded")) return;
        el.classList.remove("folded");
        root.classList.add("sky-tip");
        const go = glide(begin - tall, 0, IN);
        line.ride(again ? again.tipAt() - off : own ? own.x() - off : homeTip(), mid, go, 7);
        own?.slide(off + mid, 0); // (under it, where it is wanted again when this goes)
        if (go) go.finished.then(lands, lands);
        else lands();
      };
      // What was there stays as it stands, and this one's paper comes down over it. (The other half's own folds up by itself, and so does
      // what is wider than this one: only its words and its arrow are taken at once.)
      for (const n of others) {
        const it = places.get(n);
        if (!it || shut || (side && it.side === side)) n.remove();
        else if (side) it.hush();
        else it.under(landed, begins + tall);
      }
      el.classList.add("folded");
      if (shut) {
        el.classList.remove("folded");
        root.classList.add("sky-tip");
        line.at(x);
        own?.slide(homeTip() + off, 0);
        lands();
      } else if (again || still() || !over) {
        if (again) el.classList.add("again");
        unfold();
      } else {
        root.classList.remove("sky-tip"); // (home's line has the arrow)
        glide(begin - tall, begin - tall, { duration: TURN, easing: "linear" }, true);
        if (side && own) own.slide(off + mid, TURN, unfold);
        // (Whatever becomes of that line, this opens.)
        setTimeout(unfold, side && own ? TURN + 400 : WORD);
      }
      sizes = new ResizeObserver(() => {
        if (gone) return;
        const high = ground.height;
        fit();
        if (byHand) {
          // The screen turned, or a keyboard came: at its foot it stays at its foot.
          const most = me.most();
          if (tall > most || (high !== ground.height && Math.abs(tall - (most + high - ground.height)) < 2)) put(most);
          return;
        }
        const own = measure();
        if (Math.abs(own - tall) < 1) return;
        const at = now();
        const grows = own > tall;
        tall = own;
        say();
        glide(at - own, 0, STEP);
        line.pluck(grows ? 6 : -5);
      });
      sizes.observe(inside);
      sizes.observe(root);
    },
    /** A finger takes hold of the line, wherever it is on its way. Returns how far down it is. */
    take() {
      if (gone) return tall;
      const at = now();
      halt();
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
        glide(from - tall, 0, STEP);
      } else {
        const anim = glide(0, h - from, { ...STEP, duration: 300 }, true);
        if (anim) anim.finished.then(() => { if (!gone && tall === from) { land(); halt(); } }, () => {});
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
      line.hold(x - ground.left - off, s * free, s < 0 || way < 0 ? 0 : 7 * free, atFoot() ? -1 : tall <= rest + 1 ? 1 : way);
    },
    letGo: (up) => line.free(up),
    /** Another comes in its stead: this one is no longer what is open. */
    drop() {
      gone = true;
      sizes?.disconnect();
      halt();
    },
    /** Whether (x, y) on the screen is where it will be, while it is still on its way there. */
    coming: (x, y) => !there && !gone && x >= ground.left + off && x <= ground.left + off + across && y > ground.top + begins && y < ground.top + begins + tall,
    /** Whether its paper is out at all (it is not yet, or no longer, home's line alone). */
    unfolded: () => !el.classList.contains("folded"),
    /** Where its tip is, from the root's left. */
    tipAt: () => off + line.x(),
    /** Another comes over it: it stands still until that one has `landed`, its foot no lower than that one's (px from the root's top). */
    under(landed, foot) {
      if (waits) return;
      const at = now();
      waits = landed;
      el.classList.add("under");
      glide(at - tall, Math.min(at, foot - begins) - tall, IN, true);
      landed.then(gone ? () => {} : () => el.remove());
    },
    /** Its words and its arrow make room at once (another has them now), while it folds up. */
    hush: () => el.classList.add("hushed"),
    /**
     * Back the way it came: it folds up into home's line, solid to the last (the owner, 27 December: "아직 안 사라진 거는 좀 불투명하게
     * 하면 안 될 것 같아"), that line has its tip again and takes it home, and the old name is there. `done` once it is gone.
     */
    leave(done = () => {}) {
      if (gone) return;
      const at = now();
      const out = me.unfolded();
      gone = true;
      lands();
      sizes?.disconnect();
      // (From only a little way down it is soon back.)
      const ms = Math.round(OUT.duration * Math.max(0.5, Math.min(1, Math.sqrt(Math.max(0, at - rest) / Math.max(1, tall - rest)))));
      el.style.setProperty("--sky-out", ms + "ms");
      el.classList.add("leaving");
      const mine = open.get(root) === me;
      if (mine) {
        open.delete(root);
        root.dataset.skyGoing = side || "both";
      }
      const end = () => {
        el.remove();
        if (mine && !open.get(root)) delete root.dataset.skyGoing;
        done();
      };
      const home = () => {
        if (!open.get(root)) {
          root.classList.remove("sky-open", "sky-tip");
          delete root.dataset.skySide;
          delete root.dataset.skyOver;
          const own = lineIn(root.querySelector(":scope > .home-wrap .home-line"));
          if (out) own?.slide(off + line.x(), 0);
          own?.slide(pillarOf(root), TURN);
        }
        el.classList.add("folded");
        if (still() || el.classList.contains("hushed")) end();
        else setTimeout(end, 300);
      };
      const go = out ? glide(at - tall, rest - tall, { ...OUT, duration: ms }, true) : null;
      if (go) go.finished.then(home, () => (waits ? waits.then(end, end) : end()));
      else home();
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
    // (They stand still while the paper is drawn over them: where they are is asked once, and again only when they are scrolled.)
    const run = callLines(things, { ordered: true, step: 34, wait: 40, pull: 3, on: wake, stand: true, foot: () => place.lineNow(), gate: (b) => b.h > 4 && b.y + 20 < place.lineNow() - 6 });
    const look = (e) => run.kick(e?.type === "scroll");
    const soon = Array.from({ length: 16 }, (_, i) => setTimeout(look, 90 + 80 * i));
    // (Whatever happens, nothing stays unseen.)
    soon.push(setTimeout(() => { if (taken <= place.rest() + 1) things.forEach(wake); }, 1700));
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
    // (Still unfolding: a quick hand presses what will be there, and has it.)
    if (place.coming(e.clientX, e.clientY)) {
      const at = [...panel.querySelectorAll("button:enabled")].find((b) => { const r = b.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; });
      return void at?.click();
    }
    close();
  };
  window.addEventListener("pointerdown", elsewhere, true);
  closers.push(() => window.removeEventListener("pointerdown", elsewhere, true));
  document.addEventListener("keydown", onKey);
  // (Measured before anything is put on the page: after that every question makes the page lay all of home out again, and that was
  // the hitch when the + was pressed. The owner, 31 December: "끊기고".)
  place.settle();
  // It stands on the screen before it is filled: what fits itself to its place there (a room's page) can measure it.
  root.append(scrim);
  const made = build(body, close, (fn) => closers.push(fn));
  place.enter({ shut: drawn });
  if (made?.wake) wakeAsPassed(made.wake);
  // (Its name takes my colour once it is there to be read.)
  if (note) {
    const told = setTimeout(() => bloomLabel(name), still() ? 0 : WORD + 20);
    closers.push(() => clearTimeout(told));
  }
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
/** Home is left while a notice stands at its top: the row it took is given back. */
export function endSaying(root) {
  clearTimeout(saying);
  root.classList.remove("sky-saying");
  for (const n of document.querySelectorAll(".sky.sky-said")) n.remove();
}

/**
 * A notice on home is said by the half it is about, in the row under its name: the name lights up once in my colour, the
 * line under it takes it for as long, from the arrow on, and nothing is covered. side: that half. It keeps to its own half, clear of the
 * line between the two and the arrow there (the owner, 1 January, of its button lying on both: "저거 화살표랑 곂치는 문제… 매우 이상해"): in one
 * line; else, of a room and a house, with the house and its name alone (.brief: that it went in is seen); else in two lines; and only
 * what cannot be said in those goes on into the other half, from its own end: 창작's from the right ("오른쪽거를 창작방을 넣었는데. 완쪽에 나타나는건
 * 좀.."). With a window across both there it takes that row for as long (its name or its small words); with the bar about every room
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
  const clear = TIP[0] + 5; // from the line between the halves: its arrow is as wide as that
  if (over) put(box.left + inset, least(box.right));
  else {
    const daily = side !== "creative";
    const from = half.left + (daily ? inset : Math.max(inset, clear));
    const to = daily ? half.right - clear : half.right - 8;
    Object.assign(el.style, { left: "0", right: "auto", width: "max-content" });
    const wide = () => Math.ceil(el.getBoundingClientRect().width) + 1;
    if (wide() > to - from && el.querySelector(".said-more")) el.classList.add("brief");
    const w = wide();
    if (w <= to - from) put(from, from + w);
    else {
      put(from, to);
      const said = el.querySelector(".said");
      if (!el.classList.contains("brief") && (said.scrollWidth > said.clientWidth + 1 || said.offsetHeight > row.line - row.from)) {
        both = true;
        const all = Math.min(w, box.width - inset - 8);
        if (daily) put(from, from + all);
        else put(to - all, to);
      }
    }
  }
  root.dataset.saying = both ? "both" : side;
  const house = el.querySelector(".said-house");
  if (over || now?.side === side) now.nudge();
  else {
    // The half's own line, from the arrow on, where it is at rest: only the colour runs, and a little light. A house comes to stand on it.
    const line = dipLine({ plain: true });
    const from = side === "creative" ? TIP[0] : 0;
    const wide = half.width - TIP[0];
    Object.assign(line.el.style, { left: from + "px", right: "auto", width: wide + "px" });
    const place = h("div", { class: "sky sky-said", style: { left: half.left - box.left + "px", width: half.width + "px", right: "auto", top: row.from + "px", "--sky-rest": row.line - row.from + "px" } }, h("div", { class: "sky-move" }, h("span", { class: "sky-light", "aria-hidden": "true" }), line.el));
    root.append(place);
    line.size(wide);
    const on = house?.getBoundingClientRect();
    line.at(on ? on.left + on.width / 2 - half.left - from : wide * 0.32);
    if (on) setTimeout(() => line.pluck(6), 190);
    else line.pluck(5);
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
