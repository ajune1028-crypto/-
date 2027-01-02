// 미리보기 자르기 (the owner, 25 December: "내가 잘라서 하트 모양으로 보이고 싶게 한다던가… 내가 올가미를 친 만큼 미리 보기를
// 보여주고 싶고"): a room's page, large, to be drawn round with a finger, or cut with a shape that is moved with one finger
// and made larger or smaller with two (or by its small handle). What is inside stays bright, and at once it is what home
// shows of the room; nothing to confirm. The cut itself is kept by core/home-look.js.

import { watchAll } from "./voice-sand.js";
import { h, icon } from "./dom.js";
import { callLines } from "./string-line.js";
import { SHAPE_PATHS, MARK_AT, PAGE_W, PAGE_H, cutFrom, cutPath } from "../core/home-look.js";

const NS = "http://www.w3.org/2000/svg";
const el = (name, attrs = {}) => {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};
export const SHAPE_NAMES = { page: "네모", circle: "동그라미", heart: "하트", star: "별", cloud: "구름", cut: "올가미" };

/** A shape's small picture (what is cut with it), in line. */
export function shapeIcon(id) {
  if (id === "cut") return icon("lasso");
  const e = el("svg", { viewBox: "-6 -6 112 112", class: "shape-icon", "aria-hidden": "true" });
  e.append(el("path", { d: id === "page" ? "M24 8H76Q92 8 92 24V76Q92 92 76 92H24Q8 92 8 76V24Q8 8 24 8Z" : SHAPE_PATHS[id] }));
  return e;
}

/** A shape laid on the page at x, y, w wide, as a cut. */
export function laidShape(id, x, y, w) {
  const path = el("path", { d: SHAPE_PATHS[id] });
  const n = path.getTotalLength();
  return cutFrom(Array.from({ length: 180 }, (_, i) => {
    const p = path.getPointAtLength((i / 180) * n);
    return [x + (p.x * w) / 100, y + (p.y * w) / 100];
  }));
}

/** A loop as a hand draws one: what the 올가미 looks like before anything is drawn round. */
const byHand = () => cutFrom(Array.from({ length: 120 }, (_, i) => {
  const a = (i / 120) * 2 * Math.PI - 2.2;
  const r = 1 + 0.07 * Math.sin(3 * a + 0.6) + 0.05 * Math.sin(5 * a) + 0.03 * Math.cos(2 * a);
  return [PAGE_W / 2 + 122 * r * Math.cos(a), PAGE_H / 2 + 94 * r * Math.sin(a)];
}));
const TOOLS = ["page", "cut", "circle", "heart", "star", "cloud"];

/**
 * The cutting board: the room's page, large, and under it that same page cut in each way there is, small, to choose from - no
 * words, nothing to confirm (the owner, 26 December, of its title, its line of help and its two buttons: "이거 너무 AI 디자인이고").
 * What a finger does here is shown by this app's own line, going round once by itself.
 *
 * page: the room's page (ui/room-window.js roomPage); look: how it is cut now ({ s, cut, l, t, at } of core/home-look.js);
 * onLook(change) at every change. Returns its element.
 */
export function cutter({ page, look = {}, onLook, onTouch = () => {} }) {
  let tool = look.s === "cut" ? (SHAPE_PATHS[look.t] ? look.t : "cut") : TOOLS.includes(look.s) ? look.s : "page";
  let lasso = look.l || (look.s === "cut" && !look.t ? look.cut : null); // what I drew round by hand, kept through every change
  let now = null; // what is cut out
  let laid = null; // a shape on the page: { x, y, w }
  const over = el("svg", { viewBox: `0 0 ${PAGE_W} ${PAGE_H}`, class: "cut-over", "aria-hidden": "true" });
  const dim = el("path", { class: "cut-dim", "fill-rule": "evenodd" });
  const rim = el("path", { class: "cut-rim" });
  const line = el("path", { class: "cut-line" });
  const way = el("path", { class: "cut-way", pathLength: "1" });
  const grip = el("circle", { class: "cut-grip", r: "8" });
  over.append(dim, rim, way, line, grip);
  const stage = h("div", { class: "cut-stage", id: "cut-stage", role: "img", "aria-label": "미리보기. 손가락으로 두르면 그만큼만 보여요" }, page, over);

  // ---- the same page, cut in each way ----
  const small = new Map();
  const chips = h("div", { class: "cut-tools", role: "group", "aria-label": "어떤 모양으로 보일까요" }, TOOLS.map((id) => {
    const copy = watchAll(page.cloneNode(true));
    const ring = el("svg", { class: "cut-ring", "aria-hidden": "true" });
    ring.append(el("path"));
    const b = h("button", { type: "button", class: "cut-tool", data: { tool: id }, "aria-label": SHAPE_NAMES[id], title: SHAPE_NAMES[id], "aria-pressed": "false", onclick: () => take(id, b) }, h("span", { class: "cut-small" }, copy, ring));
    small.set(id, { copy, ring });
    return b;
  }));
  const MINI = 46; // px
  /** One of them as it would look: `cut` of the page, or all of it. */
  function drawSmall(id, cut) {
    const { copy, ring } = small.get(id);
    const { d, x, y, w, h: high } = cut ? cutPath(cut) : { d: `M12 0H${PAGE_W - 12}Q${PAGE_W} 0 ${PAGE_W} 12V${PAGE_H - 12}Q${PAGE_W} ${PAGE_H} ${PAGE_W - 12} ${PAGE_H}H12Q0 ${PAGE_H} 0 ${PAGE_H - 12}V12Q0 0 12 0Z`, x: 0, y: 0, w: PAGE_W, h: PAGE_H };
    const k = MINI / Math.max(w, high);
    const move = `translate(${(MINI - w * k) / 2 - x * k}px, ${(MINI - high * k) / 2 - y * k}px) scale(${k})`;
    Object.assign(copy.style, { transform: move, clipPath: `path("${d}")` });
    ring.setAttribute("viewBox", `0 0 ${MINI} ${MINI}`);
    ring.firstChild.setAttribute("d", d);
    ring.firstChild.style.transform = move;
  }
  const usual = (id) => { const w = id === "cloud" || id === "heart" ? 224 : 210; return { x: (PAGE_W - w) / 2, y: (PAGE_H - w) / 2, w }; };
  for (const id of ["page", "circle", "heart", "star", "cloud"]) drawSmall(id, SHAPE_PATHS[id] ? laidShape(id, usual(id).x, usual(id).y, usual(id).w) : null);
  const drawLasso = () => drawSmall("cut", lasso || byHand());

  /** The handle to size a shape by: on its own edge, at the lower right. */
  const gripAt = () => MARK_AT[tool].map((v, i) => (i ? laid.y : laid.x) + (laid.w * v) / 100);
  function show(drawn = "") {
    const out = now && !drawn ? cutPath(now) : null;
    dim.setAttribute("d", out ? `M0 0H${PAGE_W}V${PAGE_H}H0Z${out.d}` : "");
    rim.setAttribute("d", out ? out.d : "");
    line.setAttribute("d", drawn);
    // Nothing drawn round yet: the line shows how, once and again, until a finger comes.
    const teach = tool === "cut" && !now && !drawn && !down.size;
    way.setAttribute("d", teach ? cutPath(byHand()).d : "");
    grip.style.display = laid && !drawn ? "" : "none";
    if (laid) {
      const [x, y] = gripAt();
      grip.setAttribute("cx", x);
      grip.setAttribute("cy", y);
    }
    for (const b of chips.children) b.setAttribute("aria-pressed", String(b.dataset.tool === tool));
  }
  function take(id, chip = null) {
    if (chip && id !== tool) callLines([chip], { pull: 4 });
    tool = id;
    laid = null;
    now = null;
    if (id === "page") onLook({ s: "page" });
    else if (id === "cut") {
      if (lasso) set(lasso);
      else onLook({ s: "page" });
    } else {
      laid = look.t === id && look.at ? { x: look.at[0], y: look.at[1], w: look.at[2] } : usual(id);
      set(laidShape(id, laid.x, laid.y, laid.w));
    }
    show();
  }
  function set(next) {
    if (!next) return false;
    now = next;
    if (tool === "cut") {
      lasso = next;
      drawLasso();
      onLook({ s: "cut", cut: next, l: next, t: undefined, at: undefined });
    } else {
      look = { ...look, t: tool, at: [laid.x, laid.y, laid.w] };
      onLook({ s: "cut", cut: next, t: tool, at: look.at });
    }
    return true;
  }
  const at = (e) => {
    const r = over.getBoundingClientRect();
    return [((e.clientX - r.left) * PAGE_W) / r.width, ((e.clientY - r.top) * PAGE_H) / r.height];
  };

  // ---- fingers ----
  const down = new Map();
  let act = null; // { points } drawing, { move } or { size } with a shape
  const two = () => {
    const [a, b] = [...down.values()];
    return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, d: Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])) };
  };
  const place = (x, y, w) => {
    const wide = Math.max(50, Math.min(PAGE_H * 1.25, w));
    // Its middle stays on the page.
    laid = { w: wide, x: Math.max(-wide / 2, Math.min(PAGE_W - wide / 2, x)), y: Math.max(-wide / 2, Math.min(PAGE_H - wide / 2, y)) };
    set(laidShape(tool, laid.x, laid.y, laid.w));
    show();
  };
  stage.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    e.preventDefault();
    try { stage.setPointerCapture(e.pointerId); } catch { /* gone already */ }
    const p = at(e);
    down.set(e.pointerId, p);
    onTouch();
    if (down.size === 2 && laid) act = { pinch: two(), from: { ...laid } };
    else if (down.size === 1 && laid) {
      const g = gripAt();
      const onGrip = Math.hypot(p[0] - g[0], p[1] - g[1]) < 24;
      act = { from: { ...laid }, start: p, size: onGrip };
    } else if (down.size === 1) {
      // (Drawn round with a finger, it is the 올가미, whatever was chosen before.)
      tool = "cut";
      act = { points: [p] };
    }
    else act = null;
  });
  stage.addEventListener("pointermove", (e) => {
    if (!down.has(e.pointerId) || !act) return;
    const p = at(e);
    down.set(e.pointerId, p);
    if (act.points) {
      const last = act.points.at(-1);
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 1.5) return;
      act.points.push(p);
      show("M" + act.points.map((q) => q.map((v) => v.toFixed(1)).join(" ")).join("L"));
    } else if (act.pinch) {
      if (down.size < 2) return;
      const t = two();
      const w = (act.from.w * t.d) / act.pinch.d;
      const cx = act.from.x + act.from.w / 2 + (t.x - act.pinch.x);
      const cy = act.from.y + act.from.w / 2 + (t.y - act.pinch.y);
      place(cx - w / 2, cy - w / 2, w);
    } else if (act.size) place(act.from.x, act.from.y, act.from.w + Math.max(p[0] - act.start[0], p[1] - act.start[1]));
    else place(act.from.x + p[0] - act.start[0], act.from.y + p[1] - act.start[1], act.from.w);
  });
  const up = (e) => {
    if (!down.delete(e.pointerId)) return;
    if (act?.points) {
      const ok = e.type === "pointerup" && set(cutFrom(act.points));
      show();
      if (ok) onTouch(true);
    }
    if (!down.size || !act?.pinch) act = null;
    else if (down.size === 1) act = { from: { ...laid }, start: [...down.values()][0], size: false };
  };
  stage.addEventListener("pointerup", up);
  stage.addEventListener("pointercancel", up);
  // (The sheet is pulled down by its own ground, never by a line drawn here.)
  stage.addEventListener("touchstart", (e) => e.stopPropagation(), { passive: true });

  const fit = () => {
    const k = stage.clientWidth / PAGE_W;
    if (k) page.style.setProperty("--fit", String(k));
  };
  if (typeof ResizeObserver === "function") new ResizeObserver(fit).observe(stage);
  drawLasso();
  // As it is cut now; come here for the 올가미, what I drew round before is back at once.
  if (tool === "page" || look.s !== "cut") {
    if (look.s === undefined || look.s === "page") show();
    else take(tool);
  } else {
    now = look.cut;
    if (SHAPE_PATHS[tool]) laid = look.at ? { x: look.at[0], y: look.at[1], w: look.at[2] } : usual(tool);
    show();
  }
  const board = h("div", { class: "cut-board" }, stage, chips);
  board.take = (id) => take(id);
  return board;
}
