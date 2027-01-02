// 크기 틀: what is in hand, with a round dot at each corner to pull it larger or smaller and one under it to turn it. The owner,
// 25 December: "모든 그 크기나 그런거나 올가미로 등등 뭐든 크기나 캔바처럼… 크기 그런거 조정 가능이고"; 12 December: "크기조절을,
// 이미지 터치로도 되고, 여러 개도 다른것도 눌러서 되게"; 1 January: "우리 지금 무슨 크기를 쪼끔만 이렇게 약간 줄이고 약간 키우고 막
// 그런 느낌밖에 안 돼서". One frame for a photo, words, a drawing and what a 올가미 holds; its dots are those of a photo on a
// note (paper-pics.js). The corner across from the finger stays where it is; the frame turns with what it holds.
//
// It is this app's own line (2 January: "디자인 즉 설계에서 우리의 본질 철학 고유성디자인등등 잊지말고 해라"): the one a room on home
// is made larger by (tile-edge.js), which comes as our line comes and is fuller where it can be drawn from. Under it hangs a
// bead of glass with sand of my colour in it. Turned, the sand lies level as sand does, so how far a thing leans is seen in it.

import { h } from "./dom.js";
import { createEdge } from "./tile-edge.js";
import { shadesOf } from "./sand.js";
import { spun, evenTurn } from "../core/hold.js";
import { currentTheme } from "./theme.js";
import { notePull, penDrawing } from "./fingers.js";

const LEAST = 46;
const CORNERS = { nw: [0, 0], ne: [1, 0], sw: [0, 1], se: [1, 1] };
const BARS = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
const TURN_ROOM = 58; // px under the frame for the bead that turns it
const TAPS_MS = 380;
const ROUND = 7; // px: the line's own corners
const OFF = 4.6; // px: how far off the thing it goes round
const standing = new Set(); // the frames two fingers may take
const SAND = 76; // px: the glass the sand is made for; what holds it shows a part of it

/** Sand of my colour lying level in the lower part of its glass, its grains those of a 색모래 (sand.js). */
function levelSand() {
  const fine = 3;
  const el = Object.assign(document.createElement("canvas"), { className: "level-sand", width: SAND * fine, height: SAND * fine });
  let made = "";
  return {
    el,
    wear() {
      const hex = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
      const dark = currentTheme() === "dark";
      if (!/^#[0-9a-f]{6}$/i.test(hex) || made === hex + dark) return;
      made = hex + dark;
      const shades = shadesOf(hex, dark);
      const g = el.getContext("2d");
      g.setTransform(fine, 0, 0, fine, 0, 0);
      g.clearRect(0, 0, SAND, SAND);
      // (The same grains each time: a bead that looks another way after each look would seem to do something.)
      let seed = 41;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const top = SAND / 2 + 0.6;
      g.fillStyle = shades[2];
      g.fillRect(0, top + 1.1, SAND, SAND);
      for (let i = 0; i < 4200; i++) {
        const y = top + (SAND - top) * rnd() ** 1.25;
        const which = rnd();
        g.fillStyle = shades[which < 0.5 ? 0 : which < 0.74 ? 1 : which < 0.94 ? 2 : 3];
        g.beginPath();
        g.arc(rnd() * SAND, y + 0.5, 0.45 + rnd() * 0.4, 0, 7);
        g.fill();
      }
    },
  };
}

/**
 * begin(at): called as a pull starts (at: "nw"…, "e", "turn", "bar-n"…); returns what is held:
 *   { least, most: how small and large it may go (times), scale(k, ax, ay), side(w), turn(degrees) → the angle it then has,
 *     pinch({ k, r, from, to }): by two fingers, so much larger and turned, from, to: the middle between them on the screen,
 *     cut(x, y, dx, dy): a side or corner (-1, 0, 1 each way) of a photo's part pulled by pixels of its own upright,
 *     along(clientX, clientY, again) → [x, y]: the layer went along under a finger at its edge (again(): it went on), drop(), cancel() }
 *     (ax, ay: 0 or 1, the corner that stays).
 * straight(): the bead that turns it was tapped twice. tapped(x, y): a corner or side was only tapped (what lies under it may want that). per(): how many px of the screen one of its layer's is. two(): whether two
 * fingers may take it now (else they are the room's: it zooms); calm(): they are about to, so what one finger had begun goes back.
 * Returns { el, stand(box | null, { corners, side, turn, turns, part, room, round }), pulling, around(x, y) }: box { x, y, w, h } upright,
 * on the layer it lies on, in pixels there; turn: degrees about its middle; turns: it may be turned; part: it is a photo whose seen
 * part is being chosen; room: { left, top, right, bottom } of that layer that nothing covers; round: how round the thing's own corners are, px, and rim: how wide a line of its own goes round it. The
 * line goes round it a little way off, at the same roundness, so the thing's own rim is seen whole (laid right on a photo's round
 * rim it covered its sides and left a gap at each corner: the owner, 2 January, "테두리봤지? 개엉망이야,, 원래대로 해라", "테두리가 짤렸잖아").
 */
export function sizeFrame({ id = "size-frame", begin, straight = () => {}, tapped: onTap = () => {}, per = () => 1, two = () => true, calm = () => {} }) {
  watchTwo();
  const corner = (at) => h("span", { class: "pic-corner " + at, role: "slider", tabindex: "-1", "aria-label": "크기 (끌어서)", data: { at } });
  const side = h("span", { class: "size-side", role: "slider", tabindex: "-1", "aria-label": "너비 (끌어서)", data: { at: "e" } });
  const bars = Object.keys(BARS).map((at) => h("span", { class: "size-bar " + at, role: "slider", tabindex: "-1", "aria-label": "보이는 만큼 (끌어서)", data: { at: "bar-" + at } }));
  const bead = levelSand();
  const turner = h("span", { class: "size-turn", role: "slider", tabindex: "-1", "aria-label": "돌리기 (끌어서, 두 번 톡 하면 반듯하게)", data: { at: "turn" } }, h("span", { class: "size-bead" }, bead.el));
  const edge = createEdge();
  const el = h("div", { class: "size-frame", id, hidden: true }, edge.el, Object.keys(CORNERS).map(corner), side, bars, turner);
  // While it is turned: the same sand in a longer glass, across from the finger, with the angle on it.
  const level = levelSand();
  const angleSays = h("b");
  const says = h("div", { class: "size-says", hidden: true, "aria-hidden": "true" }, h("span", { class: "size-bead" }, level.el), angleSays);
  let asked = {}; // what it was last asked to show
  let box = null;
  let angle = 0;
  let pull = null;
  let tapped = 0;

  el.addEventListener("pointerdown", (e) => {
    const at = e.target.closest?.("[data-at]")?.dataset.at;
    if (!at || pull || !box || (e.pointerType === "touch" && !e.isPrimary)) return; // (one whose finger has gone is over by now: `press`)
    e.preventDefault();
    e.stopPropagation();
    const held = begin(at);
    if (!held) return;
    const from = { ...box };
    const was = angle;
    const c = CORNERS[at];
    const bar = BARS[at.slice(4)];
    const r = el.getBoundingClientRect();
    const mid = [r.left + r.width / 2, r.top + r.height / 2];
    const way = (x, y) => (Math.atan2(y - mid[1], x - mid[0]) * 180) / Math.PI;
    const mine = (pull = { id: e.pointerId, x: e.clientX, y: e.clientY, nowX: e.clientX, nowY: e.clientY, gone: [0, 0], moved: false, held });
    e.target.setPointerCapture?.(e.pointerId);
    el.classList.add("pulling");
    const go = () => {
      if (at === "turn") {
        angleSays.textContent = Math.round(held.turn(evenTurn(way(mine.nowX, mine.nowY) - way(mine.x, mine.y)))) + "°";
        says.hidden = false;
        return void sayAngle();
      }
      // Along the frame's own upright, however it is turned; what the board went along under the finger counts too.
      const [dx, dy] = spun((mine.nowX - mine.x - mine.gone[0]) / per(), (mine.nowY - mine.y - mine.gone[1]) / per(), -was);
      if (held.cut && (bar || c)) return void held.cut(bar ? bar[0] : c[0] ? 1 : -1, bar ? bar[1] : c[1] ? 1 : -1, dx, dy);
      if (!c) return void held.side(Math.max(1, from.w + dx));
      // How far along the frame's own diagonal the corner has gone: it follows a finger that goes askew.
      const wide = c[0] ? from.w : -from.w;
      const tall = c[1] ? from.h : -from.h;
      const k = 1 + (dx * wide + dy * tall) / (wide * wide + tall * tall || 1);
      held.scale(Math.max(held.least, Math.min(held.most, k)), 1 - c[0], 1 - c[1]);
    };
    const move = (ev) => {
      if (ev.pointerId !== mine.id || pull !== mine) return;
      if (!mine.moved && Math.hypot(ev.clientX - mine.x, ev.clientY - mine.y) < 3) return;
      mine.moved = true;
      mine.nowX = ev.clientX;
      mine.nowY = ev.clientY;
      if (at !== "turn" && held.along) mine.gone = held.along(ev.clientX, ev.clientY, (gone) => { if (pull === mine) { mine.gone = gone; go(); } });
      go();
    };
    const end = (ev) => {
      if (ev && ev.pointerId !== mine.id) return;
      stop();
      if (ev?.type === "pointerup" && mine.moved) return void held.drop();
      held.cancel();
      if (ev?.type === "pointerup" && at !== "turn") return void onTap(ev.clientX, ev.clientY);
      if (ev?.type !== "pointerup") return;
      if (ev.timeStamp - tapped < TAPS_MS) straight();
      tapped = ev.timeStamp;
    };
    const stop = () => {
      for (const [t, fn] of [["pointermove", move], ["pointerup", end], ["pointercancel", end]]) el.removeEventListener(t, fn);
      el.classList.remove("pulling");
      says.hidden = true;
      if (pull === mine) pull = null;
    };
    mine.stop = (keep) => { stop(); if (keep && mine.moved) held.drop(); else held.cancel(); };
    for (const [t, fn] of [["pointermove", move], ["pointerup", end], ["pointercancel", end]]) el.addEventListener(t, fn);
  });

  /** The glass that says the angle stands across from the bead, never under the bars. */
  function sayAngle() {
    if (!box || says.hidden) return;
    if (says.parentNode !== el.parentNode) el.after(says);
    level.wear();
    const up = el.classList.contains("turn-up") ? 1 : -1;
    const at = spun(0, up * (Math.max(LEAST, box.h) / 2 + 26), angle);
    const { left = -Infinity, top = -Infinity, right = Infinity, bottom = Infinity } = asked.room || {};
    const x = Math.max(left + 52, Math.min(right - 52, box.x + box.w / 2 + at[0]));
    const y = Math.max(top + 24, Math.min(bottom - 24, box.y + box.h / 2 + at[1]));
    says.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    says.style.setProperty("--lean", angle + "deg");
    says.classList.toggle("straight", Math.round(angle * 10) % 450 === 0);
  }

  const api = {
    el,
    get pulling() { return !!pull; },
    /** The finger that pulls it, or null. */
    get finger() { return pull?.id ?? null; },
    /** It is let go of from without: a second finger comes down elsewhere (it stays as far as it has come), or the thing is gone. */
    letGo(keep = false) { pull?.stop(keep); },
    /** Whether a point of the screen lies in the frame (or within `near` px of it), turned as it is. */
    around(x, y, near = 10) {
      if (!box || el.hidden) return false;
      const r = el.getBoundingClientRect();
      const [dx, dy] = spun(x - r.left - r.width / 2, y - r.top - r.height / 2, -angle);
      return Math.abs(dx) <= (Math.max(LEAST, box.w) * per()) / 2 + near && Math.abs(dy) <= (Math.max(LEAST, box.h) * per()) / 2 + near;
    },
    /** Whether two fingers here on the screen take it. */
    takes: (a, b) => two() && api.around(...a) && api.around(...b),
    calm() { pull?.stop(); calm(); },
    begin: () => begin("two"),
    /** The line comes round it, as when a room on home is taken hold of. */
    play() { if (!el.hidden) edge.play({ from: "b", pull: 3.5 }); },
    stand(to, opts = {}) {
      const { corners = true, side: wide = false, turn = 0, turns = false, part = false, room = null, round = null, rim = 0 } = opts;
      box = to;
      asked = opts;
      angle = turn;
      el.hidden = !to;
      if (!to) return void standing.delete(api);
      standing.add(api);
      // Something small stands inside the frame with room round it, so each dot has its own place for a finger.
      const w = Math.max(LEAST, to.w);
      const tall = Math.max(LEAST, to.h);
      el.style.transform = `translate(${to.x - (w - to.w) / 2}px, ${to.y - (tall - to.h) / 2}px)` + (turn ? ` rotate(${turn}deg)` : "");
      el.style.width = w + "px";
      el.style.height = tall + "px";
      el.style.setProperty("--lean", turn + "deg");
      el.classList.toggle("low", tall < 90);
      el.classList.toggle("narrow", w < 90);
      el.classList.toggle("no-corners", !corners);
      el.classList.toggle("part", part);
      side.hidden = !wide;
      turner.hidden = !turns || part;
      if (!turner.hidden) bead.wear();
      const four = ["tl", "tr", "br", "bl"];
      // (In 자르기 the line is the edge of what is seen itself.)
      const off = part || round === null ? 0 : OFF + rim;
      el.style.setProperty("--off", off + "px");
      edge.set({ x: -off, y: -off, w: w + 2 * off, h: tall + 2 * off, r: part ? 2 : round === null ? ROUND : Math.max(ROUND, round + OFF) }, part ? [...four, "t", "r", "b", "l"] : [...(corners ? four : []), ...(wide ? ["r"] : [])]);
      // The bead hangs under it, or stands over it where the tools are in the way.
      const mid = to.y + to.h / 2;
      const reach = (Math.abs(Math.cos((turn * Math.PI) / 180)) * tall + Math.abs(Math.sin((turn * Math.PI) / 180)) * w) / 2;
      const upside = Math.abs(evenTurn(turn)) > 90;
      if (!pull) el.classList.toggle("turn-up", (mid + reach + TURN_ROOM > (room?.bottom ?? Infinity)) !== upside);
      sayAngle();
    },
  };
  return api;
}

// ---- two fingers on what is in hand ("크기조절을, 이미지 터치로도 되고") ----
// Wherever on it they land, its dots too, and in whatever room: it grows and turns with them. The rooms ask twoNow() and leave
// their own zoom be meanwhile.
const touches = new Map(); // a finger on the glass → where
let pair = null; // { frame, ids, from, held, moved }
let watching = false;
/** Whether two fingers are on what is in hand now. */
export const twoNow = () => !!pair;

const between = ([ax, ay], [bx, by]) => ({ d: Math.hypot(bx - ax, by - ay) || 1, a: (Math.atan2(by - ay, bx - ax) * 180) / Math.PI, m: [(ax + bx) / 2, (ay + by) / 2] });
function watchTwo() {
  if (watching) return;
  watching = true;
  const end = (keep) => {
    const { held, moved } = pair;
    pair = null;
    if (held) (keep && moved ? held.drop : held.cancel).call(held);
  };
  const press = (e) => {
    // (The pen always draws: fingers down beside it are a hand at rest.)
    if (e.pointerType === "pen" || (e.pointerType === "touch" && (e.isPrimary || penDrawing()))) touches.clear();
    if (e.pointerType === "pen" && pair) end(false);
    // A phone may take a finger away without a word (the app put away in the middle of a turn): a fresh touch tells that it has gone. What it
    // had done stays. (It held on for good: the frame stood where it was with its angle on it while the board went from under it.)
    if (e.pointerType !== "touch" || e.isPrimary) for (const f of standing) if (f.finger !== null && f.finger !== e.pointerId) f.letGo(true);
    if (e.pointerType !== "touch" || penDrawing()) return;
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (pair) return void end(false); // (a third finger: as it was)
    if (touches.size !== 2) return;
    const [a, b] = [...touches.values()];
    for (const frame of standing) {
      if (!frame.el.isConnected) { standing.delete(frame); continue; }
      if (!frame.takes(a, b)) continue;
      pair = { frame, ids: [...touches.keys()], from: between(a, b), held: null, moved: false };
      frame.calm();
      return;
    }
  };
  const move = (e) => {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (!pair) return;
    const now = between(...pair.ids.map((i) => touches.get(i)));
    const { from } = pair;
    if (!pair.moved && Math.abs(now.d - from.d) < 4 && Math.hypot(now.m[0] - from.m[0], now.m[1] - from.m[1]) < 4 && Math.abs(evenTurn(now.a - from.a)) < 4) return;
    // (Taken only now: what one finger had begun has gone back meanwhile.)
    pair.held ||= pair.frame.begin();
    if (!pair.held) return;
    pair.moved = true;
    notePull();
    pair.held.pinch({ k: now.d / from.d, r: evenTurn(now.a - from.a), from: from.m, to: now.m });
  };
  const lift = (e) => {
    if (!touches.delete(e.pointerId)) return;
    if (pair?.ids.includes(e.pointerId)) end(e.type === "pointerup");
  };
  window.addEventListener("pointerdown", press, true);
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", lift, true);
  window.addEventListener("pointercancel", lift, true);
  document.addEventListener("visibilitychange", () => { if (document.hidden) { if (pair) end(true); touches.clear(); for (const f of standing) f.letGo(true); } });
}
