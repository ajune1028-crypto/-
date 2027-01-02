// A drawing layer over any surface: a canvas that shows an InkDoc's strokes
// and, while a tool is on, turns the finger or pen into strokes.
//
// Off, it lets every touch through to what is underneath (the text).
// Brushes (the shapes they paint come from core/brush.js, the same on every screen): 펜 (swells
// and thins with the pen's pressure, or a finger's speed), 만년필 (a slanted nib: wide across it,
// a hairline along it), 붓펜 (pointed ends, very soft), 연필 (grain), 마커 (even and bold),
// 에어브러시 (soft mist), 형광펜 (wide and see-through). Two erasers: 부분 지우개 rubs out only
// where it passes (it is a stroke of its own that clears what lies under it), 획 지우개 removes
// whole strokes. 모양 잡기: a line held still a moment becomes the shape it was meant to be.
// 채우기 fills the region a tap lands in; 문지르기 pulls the paint along under the finger.
// Used by the text room, the whiteboard, 그림 방 and 애니메이션 방.

import { giveOver, giveDrop, giveOff } from "./give.js";
import { h, icon, iconButton, closeOnOutside, mount, flashHint } from "./dom.js";
import { getSettings, setSetting } from "../identity.js";
import { placePieces, railParts, railBand, RAIL_TOP, RAIL_FOOT } from "./ink-pieces.js";
import { pulled, clickTurn } from "../core/hold.js";
import { INK_COLORS, thinPoints, withStops, brushOf, widthOf, opacityOf, WIDTH_PX, SIZE_MIN, SIZE_MAX, GROWN_MAX, pullStrokesOps, pulledPoints, nearestWidth, strokesWithinLoop, copyStrokesOps, recolorStrokesOps, eraseOps, enclosedSpots, carryStrokes, landStrokesOps, BOARD_INK_UNIT, strokeBox, boxesMeet, boxWithin, boxAround } from "../core/ink.js";
import { smudgeMask, smudgeDabs, premultiply, unpremultiply } from "../core/smudge.js";
import { notePen, penRecently } from "./fingers.js";
import { closeLoop, insideLoop as loopHas } from "../core/board.js";
import { cardStamp, cardState, QUAD } from "./ink-gpu.js";
import { brushLook, tipOf, withTip, TIP_ANGLES, strokePoints, outline, dabs, settledMarks, hasPressure, wobble, quickShape, adjustShape, LazyBrush, sketchLines, crayonMarks, chalkAlpha, chalkTurn, fingerFeel, fingerStep } from "../core/brush.js";
import { sizeFrame, twoNow } from "./size-frame.js";
import { LIGHT_MS } from "./live-ink.js";
import { cutPieces, oneMaking, pieceSeen, piecesIn, seenBefore, takenIn } from "../core/tiles.js";
import { fillMask, maskRings, simplifyRing, ringsToPoints, pointsToRings } from "../core/fill.js";
import { currentTheme } from "./theme.js";
import { INK, PAPER, contrast } from "../core/paint.js";
import { openColorWheel, closeColorWheel } from "./color-wheel.js";

const COLORS = {
  red: "#e5484d", orange: "#f2802a", yellow: "#e8b422", green: "#2f9e5b", blue: "#2f7bf0", indigo: "#4b4fd8", violet: "#9a4fd8",
};
/** The brushes in the tools, in this order. */
export const BRUSH_NAMES = [["pen", "펜"], ["fountain", "만년필"], ["brushpen", "붓펜"], ["pencil", "연필"], ["sketch", "스케치"], ["crayon", "크레용"], ["marker", "마커"], ["airbrush", "에어브러시"], ["highlighter", "형광펜"], ["fill", "채우기"], ["smudge", "문지르기"]];
/** 손떨림 보정's string, in screen pixels, for 끔 · 약 · 중 · 강. */
const STEADY_PX = [0, 6, 14, 26];
export const STEADY_NAMES = ["끔", "약", "중", "강"];
/** How long a line is held still before it becomes a shape. */
const SHAPE_HOLD_MS = 600;
/** 채우는 정도: how long a fill is held still before its amount shows, and how much a pixel slid changes it. */
const FILL_HOLD_MS = 450;
const TOL_PER_PX = 0.85; // 255 × 1% / 3 px
/** How alike a colour must be (0..255 a channel) to be filled: kept on this device (drawInkTools reads it). */
let fillTol = 48;
let keepTol = null;
const clampTol = (v) => Math.max(0, Math.min(255, Math.round(Number(v)))) || 0;
function setFillTol(v) {
  fillTol = clampTol(v);
  keepTol?.(fillTol);
}

export function inkColor(c, fixed = false) {
  if (c === "black") return fixed ? INK.light : INK[currentTheme()];
  return COLORS[c] || c;
}

/**
 * 그림 방 and 애니메이션 방 draw on a paper of their own colour, not the app's: their black is always
 * the same black (the owner, 21 November: "밝기 모드를 다르게 해도 펜의 색깔 안 바뀌게"). A stroke drawn
 * there keeps that very colour, so it stays so wherever it is taken.
 */
export function fixedInk(c) {
  return c === "black" ? INK.light : c;
}

const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

// 브러쉬 고리: one ring for the whole page (one pointer hovers at a time), kept by the layer under it.
let ringEl = null;
let ringOwner = null;
function ringNode() {
  ringEl ||= h("div", { class: "ink-ring", "aria-hidden": "true", hidden: true });
  if (!ringEl.isConnected) document.body.append(ringEl);
  return ringEl;
}

/** The colour of a canvas at a point of the screen as "#rrggbb", or null where it is see-through. */
export function pixelAt(canvas, x, y) {
  const r = canvas.getBoundingClientRect();
  if (!r.width || !r.height || x < r.left || y < r.top || x >= r.right || y >= r.bottom) return null;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  const px = Math.floor(((x - r.left) / r.width) * canvas.width);
  const py = Math.floor(((y - r.top) / r.height) * canvas.height);
  const [red, green, blue, alpha] = g.getImageData(px, py, 1, 1).data;
  if (alpha < 40) return null;
  // What shows is the colour over the paper: half see-through ink reads lighter, as it looks.
  const k = alpha / 255;
  const paper = currentTheme() === "dark" ? [24, 26, 30] : [255, 253, 248];
  const mixed = [red, green, blue].map((v, i) => Math.round(v * k + paper[i] * (1 - k)));
  return "#" + mixed.map((v) => v.toString(16).padStart(2, "0")).join("");
}

// A colored pencil's grain: the color in specks of uneven strength, tiled.
const grains = new Map();
function grainFor(g, color) {
  if (grains.has(color)) return g.createPattern(grains.get(color), "repeat");
  const tile = document.createElement("canvas");
  tile.width = tile.height = 48;
  const t = tile.getContext("2d");
  if (!t) return color;
  const img = t.createImageData(48, 48);
  t.fillStyle = color;
  t.fillRect(0, 0, 1, 1);
  const [r, gg, b] = t.getImageData(0, 0, 1, 1).data;
  let seed = 9;
  for (let i = 0; i < img.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    img.data[i] = r;
    img.data[i + 1] = gg;
    img.data[i + 2] = b;
    img.data[i + 3] = 90 + ((seed >>> 24) % 166);
  }
  t.putImageData(img, 0, 0);
  grains.set(color, tile);
  return g.createPattern(tile, "repeat");
}

// 연필's tip: Klecks' chalk in the colour (core/brush.js chalkAlpha), made once per colour.
const tips = new Map();
let chalkMask = null;
function chalkFor(color) {
  if (tips.has(color)) return tips.get(color);
  const w = 128;
  const tip = document.createElement("canvas");
  tip.width = tip.height = w;
  const t = tip.getContext("2d");
  if (t) {
    if (!chalkMask) {
      chalkMask = document.createElement("canvas");
      chalkMask.width = chalkMask.height = w;
      const m = chalkMask.getContext("2d");
      const img = m.createImageData(w, w);
      const alpha = chalkAlpha(w);
      for (let i = 0; i < alpha.length; i++) img.data[i * 4 + 3] = alpha[i];
      m.putImageData(img, 0, 0);
    }
    t.fillStyle = color;
    t.fillRect(0, 0, w, w);
    t.globalCompositeOperation = "destination-in";
    t.drawImage(chalkMask, 0, 0);
  }
  tips.set(color, tip);
  return tip;
}

// An airbrush's mist: one soft round of the colour, drawn many times along the line.
const mists = new Map();
function mistFor(color) {
  if (mists.has(color)) return mists.get(color);
  const tile = document.createElement("canvas");
  tile.width = tile.height = 64;
  const t = tile.getContext("2d");
  if (t) {
    const grad = t.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, color);
    grad.addColorStop(0.35, color);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    t.globalAlpha = 1;
    t.fillStyle = grad;
    t.fillRect(0, 0, 64, 64);
    // The middle softer than solid: the colour fades out from a gentle core.
    t.globalCompositeOperation = "destination-in";
    const fade = t.createRadialGradient(32, 32, 0, 32, 32, 32);
    fade.addColorStop(0, "rgba(0,0,0,0.85)");
    fade.addColorStop(0.5, "rgba(0,0,0,0.45)");
    fade.addColorStop(1, "rgba(0,0,0,0)");
    t.fillStyle = fade;
    t.fillRect(0, 0, 64, 64);
  }
  mists.set(color, tile);
  return tile;
}

/** The outline as a smooth filled shape (curves through the middles of its edges). */
function fillOutline(g, poly) {
  const n = poly.length / 2;
  if (n < 3) return;
  g.beginPath();
  g.moveTo((poly[0] + poly[2]) / 2, (poly[1] + poly[3]) / 2);
  for (let i = 1; i <= n; i++) {
    const x = poly[(i % n) * 2];
    const y = poly[(i % n) * 2 + 1];
    const nx = poly[((i + 1) % n) * 2];
    const ny = poly[((i + 1) % n) * 2 + 1];
    g.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
  }
  g.closePath();
  g.fill();
}

/**
 * Paints one stroke: points [x, y, p, …] in stroke units on a context already set to them.
 * shaped: a shape made straight (followed exactly, no pressure).
 */
/** px: the line's width in px at 1 rem = 16 px (a stroke's widthOf). */
/** alpha: the stroke's own 불투명 (0.05 to 1), on top of what the brush itself lays down. */
/** inside: 알파 잠금 - only over what is already drawn there (source-atop). */
/**
 * Layers of lines (bottom first: { strokes, visible, opacity, mode, clip }) painted onto g the way
 * 그림 방 shows them: each layer on its own (알파 잠금's lines inside what is there), a 클리핑 layer only
 * where the layer under it has ink, then its 불투명 and 섞기. `at`: from page units to g's pixels
 * [a, b, c, d, e, f]; `colour`: how a stroke's colour is shown (fixed in 그림·애니메이션 방).
 */
export function paintLayers(g, layers, w, hgt, at, colour = fixedInk) {
  let below = null;
  for (const layer of layers) {
    const one = document.createElement("canvas");
    one.width = w;
    one.height = hgt;
    const lg = one.getContext("2d");
    if (!lg) continue;
    lg.setTransform(...at);
    for (const s of layer.strokes || []) paintStroke(lg, s.pts, colour(s.c), widthOf(s), brushOf(s), !!s.q, opacityOf(s), !!s.a);
    const base = below;
    below = layer.clip ? below : { canvas: one, visible: layer.visible !== false };
    if (layer.clip && base) {
      if (!base.visible) continue;
      lg.setTransform(1, 0, 0, 1, 0, 0);
      lg.globalCompositeOperation = "destination-in";
      lg.drawImage(base.canvas, 0, 0);
    }
    if (layer.visible === false) continue;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = layer.opacity ?? 1;
    g.globalCompositeOperation = layer.mode || "source-over";
    g.drawImage(one, 0, 0);
    g.restore();
  }
}

/** After the last move of a board's view, its lines are drawn again sharp this long after. */
const VIEW_REST_MS = 140;
// After the pen was on or over the glass, a touch this soon is the hand resting, not a finger drawing.
const PALM_MS = 1200;
/** How long one frame may spend drawing a board's lines again (ms): the rest is the screen's and the hand's. With nothing under way, longer. */
const SLICE_MS = 7;
const CALM_SLICE_MS = 12;
/** So long after the last move of the board or the pen nothing is under way (ms); and after so long the pieces round the screen are made ahead. */
const CALM_MS = 260;
const AHEAD_MS = 700;
/** The most pieces of a board's drawing kept (1 MB each at 512 dots), and the most dots made as one for a 문지르기's sake. */
const PIECES_MOST = 56;
const ONE_MOST = 6e6;
/** Marks of one line painted before looking at the clock again, and dabs of 문지르기. */
const MARKS_AT_ONCE = 160;
const SMUDGES_AT_ONCE = 24;
const SMUDGE_DOTS = 80000;
/** A board's picture is made in pieces this many dots wide and high at most (Making). */
const pieceSide = () => Math.round(256 * Math.max(1, Math.min(2, window.devicePixelRatio || 1)));
/** The most kept worked out of a board's lines, in bytes (about 100 for a mark, 8 for an outline's number, 4 for one of 스케치's faint strokes'). */
const WORKED_MOST = 32e6;
/** The most pixels in a board's small picture of all its lines (what fills in beyond the screen's picture). */
const UNDER_PIXELS = 2.5e6;
/** Its longest side in pixels (some phones draw no bigger canvas). */
const UNDER_SIDE = 4096;
/** Past this share of the picture, lines that went or came are drawn again whole (in pieces), not in place. */
const PATCH_SHARE = 0.35;
/** Lines being drawn whose settled marks are held as a picture at once (mine and friends' at the same time). */
const MAX_HELD = 4;

/** Where a stroke can leave paint, worked out once for each stroke (a stroke never changes). */
const strokeBoxes = new WeakMap();
function boxOf(stroke) {
  let box = strokeBoxes.get(stroke);
  if (!box) strokeBoxes.set(stroke, (box = strokeBox(stroke)));
  return box;
}

/** What a transform from stroke units shows of a w × h canvas, in stroke units. */
function unitsShown(t, w, hgt) {
  const inv = t.inverse();
  let box = null;
  for (const [x, y] of [[0, 0], [w, 0], [0, hgt], [w, hgt]]) {
    const p = inv.transformPoint({ x, y });
    box = boxAround(box, [p.x, p.y, p.x, p.y]);
  }
  return box;
}

/** Whether a picture's lines (ids, oldest first) still begin the lines there are now. */
function stillBegins(strokes, ids) {
  if (strokes.length < ids.length) return false;
  for (let i = 0; i < ids.length; i++) if (strokes[i].id !== ids[i]) return false;
  return true;
}

/** Two views of a board at one zoom, and the way from one view to another (pushed along: in whole dots, so the picture stays as sharp as it was). */
const sameZoom = (a, b) => a.a === b.a && a.d === b.d;
function moveFrom(from, to) {
  return sameZoom(from, to) ? new DOMMatrix([1, 0, 0, 1, Math.round(to.e - from.e), Math.round(to.f - from.f)]) : to.multiply(from.inverse());
}

/**
 * What came and went since a picture had the lines `ids`: { boxes: [[where it lies (null: not known any more), the line that came], …],
 * onTop: whether they all came on top of those }.
 */
function changesOf(ids, strokes, ink) {
  const had = new Set(ids);
  const has = new Set(strokes.map((s) => s.id));
  const boxes = strokes.filter((s) => !had.has(s.id)).map((s) => [boxOf(s), s]);
  for (const id of ids) {
    if (has.has(id)) continue;
    const gone = ink.get(id);
    boxes.push([gone ? boxOf(gone) : null, null]);
  }
  return { boxes, onTop: stillBegins(strokes, ids) };
}

/** Where a dab brush's marks go along its points, and the seed its marks' unevenness comes from. */
/**
 * A line's size stops (its points' zs: [point, size × 10, …]; core/ink.js withStops) as strokePoints
 * takes them: shares of the size it began with (px), and the way each eases over, in stroke units (a
 * little more than the wider of the two sizes: a dragged slider tapers the line, never steps it).
 */
function sizeStops(pts, px, size) {
  const zs = pts?.zs;
  if (!zs?.length || !(px > 0)) return null;
  const stops = [];
  let most = 1;
  for (let i = 0; i + 1 < zs.length; i += 2) {
    const k = zs[i + 1] / 10 / px;
    stops.push([zs[i], k]);
    most = Math.max(most, k);
  }
  return { stops, ramp: size * most * 1.6 };
}

function markPlan(look, points, size, real, pts) {
  const marks = dabs(points, { step: size * look.spacing });
  const seed = (pts[0] * 31 + pts[1]) | 0;
  return { marks, seed, shown: look.crayon ? crayonMarks(marks, { size, seed, pressure: real }) : marks };
}

/**
 * A dab brush's line worked out once (every mark where it goes and how strong), to be painted whole or
 * a part at a time: a line being drawn paints its settled marks once and only the rest each frame.
 */
export function dabPlan(pts, color, px, brush, alpha = 1) {
  const base = brushLook(brush);
  const look = alpha < 1 ? { ...base, alpha: base.alpha * alpha } : base;
  const size = (px || 4) * (100 / 16) * look.scale;
  const real = hasPressure(pts);
  const points = strokePoints(pts, { streamline: look.streamline, ...sizeStops(pts, px || 4, size) });
  return { look, size, ink: inkColor(color), real, ...markPlan(look, points, size, real, pts) };
}

/**
 * Where marks from..to of a tip brush's plan lie in device pixels under `base` (g's transform): QUAD
 * numbers each - the middle, the tip picture's two axes (it is spread over the square -1..1), how
 * strong - the same for the 2D canvas and the graphics card.
 */
function markQuads(plan, from, to, base) {
  const { look, size, real, shown } = plan;
  const out = new Float64Array((to - from) * QUAD);
  for (let i = from, o = 0; i < to; i++, o += QUAD) {
    const m = shown[i];
    let cos = 1;
    let sin = 0;
    let rx;
    let ry;
    let k;
    if (look.chalk) {
      // 연필: Klecks' chalk tip, each turned by where it lies (so the grain never repeats), harder
      // pressure a bigger and stronger mark.
      const p = real ? m.p : 0.62;
      rx = ry = (size / 2) * (m.k ?? 1) * (0.5 + 0.5 * p);
      const turn = chalkTurn(m.x, m.y);
      cos = Math.cos(turn);
      sin = Math.sin(turn);
      k = look.alpha * (0.25 + 0.5 * p);
    } else if (look.crayon) {
      // 크레용: Easy-Brush's uneven marks pressed flat along the way the line goes, each the chalk
      // tip (the paper's tooth shows through the wax).
      cos = Math.cos(m.angle);
      sin = Math.sin(m.angle);
      rx = m.rx;
      ry = m.ry;
      k = look.alpha * m.alpha;
    } else {
      // 에어브러시: one soft round of mist.
      const p = real ? m.p : 0.6;
      rx = ry = (size / 2) * (m.k ?? 1) * (0.75 + 0.35 * p);
      k = look.alpha * (0.45 + 0.55 * p);
    }
    out[o] = base.a * m.x + base.c * m.y + base.e;
    out[o + 1] = base.b * m.x + base.d * m.y + base.f;
    out[o + 2] = (base.a * cos + base.c * sin) * rx;
    out[o + 3] = (base.b * cos + base.d * sin) * rx;
    out[o + 4] = (-base.a * sin + base.c * cos) * ry;
    out[o + 5] = (-base.b * sin + base.d * cos) * ry;
    out[o + 6] = k;
  }
  return out;
}

/** Fewer marks than this are quicker stamped here than sent to the graphics card and back. */
const CARD_MARKS = 32;

/** Marks from..to of a dab brush's plan, stamped in order on g (in its transform and compositing). */
export function paintDabs(g, plan, from = 0, to = plan.shown.length) {
  const { look, size, ink, real, seed, shown } = plan;
  if (to <= from) return;
  if (look.chalk || look.crayon || look.soft) {
    const tip = look.soft ? mistFor(ink) : chalkFor(ink);
    const base = g.getTransform();
    const quads = markQuads(plan, from, to, base);
    const n = to - from;
    // Many at once go to the graphics card in one draw (ui/ink-gpu.js); where it cannot, here.
    if (n >= CARD_MARKS && cardStamp(g, tip, quads, n)) return;
    for (let o = 0; o < n * QUAD; o += QUAD) {
      g.setTransform(quads[o + 2], quads[o + 3], quads[o + 4], quads[o + 5], quads[o], quads[o + 1]);
      g.globalAlpha = quads[o + 6];
      g.drawImage(tip, -1, -1, 2, 2);
    }
    g.setTransform(base);
    return;
  }
  g.fillStyle = look.grain ? grainFor(g, ink) : ink;
  for (let i = from; i < to; i++) {
    const m = shown[i];
    const p = real ? m.p : 0.62;
    const r = (size / 2) * (m.k ?? 1) * (0.55 + 0.45 * p);
    g.globalAlpha = look.alpha * (0.3 + 0.5 * p);
    g.beginPath();
    g.arc(m.x + wobble(m.i, seed) * r * 0.18, m.y + wobble(m.i + 7919, seed) * r * 0.18, r, 0, Math.PI * 2);
    g.fill();
  }
}

/** The runs [from, to) of a plan's marks that can reach a box (stroke units), in their order. */
function runsWithin(plan, box) {
  const { shown, size } = plan;
  const runs = [];
  let from = -1;
  for (let i = 0; i <= shown.length; i++) {
    const m = shown[i];
    const reach = m ? Math.max(size * Math.max(1, m.k ?? 1), m.rx || 0, m.ry || 0) * 1.2 : 0;
    const near = !!m && m.x + reach > box[0] && m.x - reach < box[2] && m.y + reach > box[1] && m.y - reach < box[3];
    if (near && from < 0) from = i;
    else if (!near && from >= 0) {
      runs.push([from, i]);
      from = -1;
    }
  }
  return runs;
}

/** 문지르기 as it is laid: its points, size and strength. */
function smudgeOf(pts, px, alpha = 1) {
  const base = brushLook("smudge");
  const look = alpha < 1 ? { ...base, alpha: base.alpha * alpha } : base;
  const size = (px || 4) * (100 / 16) * look.scale;
  return { look, size, real: hasPressure(pts), points: strokePoints(pts, { streamline: look.streamline, exact: false, ...sizeStops(pts, px || 4, size) }) };
}

/**
 * A line worked out once, whatever the zoom: its marks ({ plan }) or its outline ({ poly }; 스케치's with the faint strokes round it, `seg`). Null
 * for a brush made another way (채우기, 문지르기). In stroke units, in the colours of the theme it was worked out in.
 */
function workOut(pts, color, px, brush, shaped, alpha) {
  const base = brushLook(brush);
  if (base.kind === "smudge" || base.kind === "fill") return null;
  const look = alpha < 1 ? { ...base, alpha: base.alpha * alpha } : base;
  const size = (px || 4) * (100 / 16) * look.scale;
  const ink = brush === "erase" ? "#000" : inkColor(color);
  const real = hasPressure(pts);
  const points = strokePoints(pts, { streamline: shaped ? 0 : look.streamline, exact: shaped, ...(shaped ? null : sizeStops(pts, px || 4, size)) });
  if (look.kind === "dabs") return { plan: { look, size, ink, real, ...markPlan(look, points, size, real, pts) } };
  // 스케치: the line itself, fine and pencil-dark, then faint strokes joining its near points.
  // (Those fine at any size: a big brush's web of 10 px strokes was a smear that took seconds to draw.)
  if (look.kind === "sketch") {
    return {
      poly: outline(points, { size: size * 0.55, thinning: real ? 0.5 : 0, taperStart: 0, taperEnd: size * 1.5 }), alpha: look.alpha, ink,
      seg: new Float32Array(sketchLines(points, { reach: size * 9, seed: (pts[0] * 31 + pts[1]) | 0, inner: size * 0.55 })), faint: 0.22 * alpha, wide: Math.min(Math.max(size * 0.25, 2), 24),
    };
  }
  const thinning = shaped ? 0 : real ? look.thinning : look.fingerThinning || 0;
  const poly = outline(points, {
    size,
    thinning,
    simulate: !real && !shaped && !!look.fingerThinning,
    taperStart: shaped ? 0 : (look.taperStart || 0) * size,
    taperEnd: shaped ? 0 : (look.taperEnd || 0) * size,
    nib: !!look.nib,
    nibAt: look.nibAt ?? 45,
    flat: !!look.flat,
  });
  return { poly, alpha: look.alpha, ink };
}

/**
 * part: only what a piece of a picture needs ({ box, worked }: the piece in stroke units, and the lines already
 * worked out, by their points).
 */
export function paintStroke(g, pts, color, px, brush, shaped = false, alpha = 1, inside = false, part = null) {
  if (!pts || pts.length < 3) return;
  const line = part?.worked.get(pts) || workOut(pts, color, px, brush, shaped, alpha);
  g.save();
  g.globalCompositeOperation = brush === "erase" ? "destination-out" : inside ? "source-atop" : "source-over";
  if (line) {
    if (line.plan && part) for (const [a, b] of runsWithin(line.plan, part.box)) paintDabs(g, line.plan, a, b);
    else if (line.plan) paintDabs(g, line.plan);
    else {
      g.globalAlpha = line.alpha;
      g.fillStyle = line.ink;
      fillOutline(g, line.poly);
      if (line.seg?.length) strokeWeb(g, line, part?.box);
    }
    g.restore();
    return;
  }
  const base = brushLook(brush);
  const look = alpha < 1 ? { ...base, alpha: base.alpha * alpha } : base;
  const size = (px || 4) * (100 / 16) * look.scale;
  const ink = inkColor(color);
  const real = hasPressure(pts);
  // A shape made exact keeps its corners; a fill is its region's rings. Where its size was changed
  // while it was drawn, the width eases there (sizeStops).
  const exact = shaped || look.kind === "fill";
  const points = strokePoints(pts, { streamline: shaped ? 0 : look.streamline, exact, ...(exact ? null : sizeStops(pts, px || 4, size)) });
  if (look.kind === "smudge") {
    smudgeAlong(g, points, size, look, real);
    g.restore();
    return;
  }
  if (look.kind === "fill") {
    // 채우기: the region's rings, filled even-odd (its holes stay open).
    g.globalAlpha = look.alpha;
    g.fillStyle = ink;
    g.beginPath();
    for (const ring of pointsToRings(pts)) {
      ring.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
    }
    g.fill("evenodd");
    g.restore();
    return;
  }
  g.restore();
}

/** 스케치's faint strokes, as one (where they cross they are no darker); box: only those that can reach it. */
function strokeWeb(g, { seg, faint, wide, ink }, box = null) {
  g.globalAlpha = faint;
  g.strokeStyle = ink;
  g.lineWidth = wide;
  g.lineCap = "round";
  g.beginPath();
  const [x0, y0, x1, y1] = box ? [box[0] - wide, box[1] - wide, box[2] + wide, box[3] + wide] : [-Infinity, -Infinity, Infinity, Infinity];
  for (let i = 0; i < seg.length; i += 4) {
    const [a, b, c, d] = [seg[i], seg[i + 1], seg[i + 2], seg[i + 3]];
    if ((a < x0 && c < x0) || (a > x1 && c > x1) || (b < y0 && d < y0) || (b > y1 && d > y1)) continue;
    g.moveTo(a, b);
    g.lineTo(c, d);
  }
  g.stroke();
}

/**
 * How a grainy brush's line looks from farther off, measured: the flat band with the same spread and as much ink is so wide
 * (of its size) and so dense, [with no pressure at all, and with all of it]; finger: with none told. An outline brush is as wide as it
 * is pressed, and as dense as its own alpha.
 */
const FROM_AFAR = {
  pencil: { wide: [0.36, 0.79], dense: [0.24, 0.81], finger: [0.62, 0.62] },
  airbrush: { wide: [0.4, 0.61], dense: [0.1, 0.33], finger: [0.52, 0.24] },
  crayon: { wide: [0.38, 0.56], dense: [0.15, 0.6], finger: [0.56, 0.6] },
  sketch: { wide: [0.29, 0.82], dense: [0.87, 0.87], finger: [0.55, 0.87] },
};
/** Points of a pressed line that go at one width. */
const PLAIN_RUN = 10;

/**
 * A kept line drawn plainly: a stroke of its colour, as wide and as dense as its brush's marks look from farther off. A few thousand
 * points take a phone a frame or two; the brushes' own marks for a full board take it seconds, and until they were there
 * nothing was shown at all.
 */
function paintPlain(g, s, color) {
  const brush = brushOf(s);
  const look = brushLook(brush);
  const pts = s.pts;
  if (look.kind === "smudge" || !pts || pts.length < 3) return; // (문지르기 only pulls about what is there)
  if (look.kind === "fill") return paintStroke(g, pts, color, widthOf(s), brush, !!s.q, opacityOf(s), !!s.a);
  const last = pts.length / 3 - 1;
  const real = hasPressure(pts);
  const afar = FROM_AFAR[tipOf(brush).base];
  const thinning = s.q || !real ? 0 : look.thinning || 0;
  const wideAt = (p) => (afar ? (real ? afar.wide[0] + (afar.wide[1] - afar.wide[0]) * p : afar.finger[0]) : 1 - 2 * thinning * (0.5 - p));
  let mean = 0;
  if (afar && real) for (let i = 0; i <= last; i++) mean += pts[i * 3 + 2] / 100 / (last + 1);
  const size = widthOf(s) * (100 / 16) * look.scale;
  const alpha = (afar ? (real ? afar.dense[0] + (afar.dense[1] - afar.dense[0]) * mean : afar.finger[1]) : look.alpha) * opacityOf(s);
  g.save();
  g.globalCompositeOperation = brush === "erase" ? "destination-out" : s.a ? "source-atop" : "source-over";
  g.globalAlpha = alpha;
  g.strokeStyle = brush === "erase" ? "#000" : inkColor(color);
  g.lineCap = look.flat ? "butt" : "round";
  g.lineJoin = "round";
  // (Runs of a see-through line laid over each other would show where they meet: it goes at one width.)
  const run = alpha < 1 && !pts.zs ? last + 1 : PLAIN_RUN;
  for (let from = 0, stop = 0, grown = 1; from === 0 || from < last; ) {
    while (pts.zs && stop < pts.zs.length && pts.zs[stop] <= from) { grown = pts.zs[stop + 1] / 10 / widthOf(s); stop += 2; }
    const to = Math.min(last, from + run, pts.zs && stop < pts.zs.length ? Math.max(from + 1, pts.zs[stop]) : last);
    let pressed = 0;
    for (let i = from; i <= to; i++) pressed += pts[i * 3 + 2];
    g.lineWidth = Math.max(1, size * grown * wideAt(pressed / (to - from + 1) / 100));
    g.beginPath();
    g.moveTo(pts[from * 3], pts[from * 3 + 1]);
    for (let i = from + 1; i <= to; i++) g.lineTo(pts[i * 3], pts[i * 3 + 1]);
    if (to === from) g.lineTo(pts[from * 3] + 0.1, pts[from * 3 + 1]);
    g.stroke();
    if (to === last) break;
    from = to;
  }
  g.restore();
}

/**
 * A board's lines being painted a piece at a time: each piece whole on a small canvas of its own, then given away (`lay`), so no frame ever has more
 * than a piece or two to paint. (A browser keeps what is drawn on a canvas unpainted until the canvas is wanted: line by line, a few in each
 * frame, all the lines of a full board were still painted in the one frame that showed them, and the page stood still a quarter of a
 * second after every move.) t: from stroke units to dots; next(): the piece to make now, [x, y, width, height] in those dots, or null; lay(canvas,
 * box): it is made (null: no line comes near it). Lines that came on top of a piece while it was being made are in `later` [line, …].
 */
/** Has a canvas paint what it was given, now. */
const settleSpot = { g: null };
function settleCanvas(c) {
  settleSpot.g ||= Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  settleSpot.g?.drawImage(c, 0, 0, 1, 1, 0, 0, 1, 1);
  settleSpot.g?.getImageData(0, 0, 1, 1);
}

class Making {
  constructor({ doc, t, next, lay, paint, work, worked, more = {} }) {
    Object.assign(this, { doc, t, next, lay, paint, work, worked }, more);
    this.strokes = doc.strokes().slice();
    this.ids = this.strokes.map((s) => s.id);
    this.version = doc.version;
    this.doing = null; // what is being made now, [x, y, width, height]
    this.later = [];
  }

  /**
   * On for so many ms. True when there is nothing more to make. It stops within a piece and within a line as well: one long
   * line of thousands of marks, or a piece with 문지르기 on it, painted at one go held a phone for half a second to three seconds after a quick
   * zoom (the owner, 26 December: "좀 멀리 있다가 갑자기 훅 확대를 한다던가 갑자기 옆으로 훅 간다던가 그러면 렉 걸리거든").
   */
  step(budget) {
    this.run ||= this.steps();
    const end = performance.now() + budget;
    for (let made = 0; ; ) {
      const { done, value } = this.run.next();
      if (done) return true;
      // (On one large canvas what is painted waits until it is read: painted now, so the clock tells the truth.)
      if (this.large && budget !== Infinity && performance.now() > (this.settled || 0) + 4) {
        settleCanvas(this.large);
        this.settled = performance.now();
      }
      if (budget !== Infinity && ((value === "piece" && ++made >= 2) || performance.now() > end)) return false;
    }
  }

  *steps() {
    while ((this.doing = this.next())) {
      this.later = [];
      yield* this.piece(this.doing);
      this.doing = null;
      yield "piece";
    }
  }

  *piece([x, y, w, h]) {
    const t = new DOMMatrix([this.t.a, this.t.b, this.t.c, this.t.d, this.t.e - x, this.t.f - y]);
    const box = unitsShown(t, w, h);
    const near = this.strokes.filter((s) => boxesMeet(boxOf(s), box));
    // (Its lines that are not worked out yet come first, a few a frame: once for a line, whatever the zoom.)
    for (const s of near) {
      if (this.worked.has(s.pts)) continue;
      this.work(s);
      yield "line";
    }
    const c = near.length || this.later.length ? document.createElement("canvas") : null;
    if (c) {
      c.width = w;
      c.height = h;
      this.large = w * h > 4e5 ? c : null;
      const g = c.getContext("2d");
      g.setTransform(t);
      const part = { box, worked: this.worked };
      for (const s of near) {
        yield* this.line(g, s, part);
        yield "line";
      }
      for (const s of this.later) this.paint(g, s, part);
      g.setTransform(1, 0, 0, 1, 0, 0);
    }
    this.large = null;
    this.lay(c, [x, y, w, h]);
  }

  /** One line onto g; one with very many marks a run of them at a time. */
  *line(g, s, part) {
    const brush = brushOf(s);
    const plan = this.worked.get(s.pts)?.plan;
    const inside = brush === "erase" ? "destination-out" : s.a ? "source-atop" : "source-over";
    if (plan && plan.shown.length > MARKS_AT_ONCE) {
      for (const [from, to] of runsWithin(plan, part.box)) {
        for (let a = from; a < to; a += MARKS_AT_ONCE) {
          g.save();
          g.globalCompositeOperation = inside;
          paintDabs(g, plan, a, Math.min(to, a + MARKS_AT_ONCE));
          g.restore();
          yield "marks";
        }
      }
      return;
    }
    if (brush === "smudge") {
      const { points, size, look, real } = smudgeOf(s.pts, widthOf(s), opacityOf(s));
      // (The larger it stands here, the fewer dabs before the clock is looked at again.)
      const wide = size * Math.hypot(this.t.a, this.t.b);
      const most = Math.max(1, Math.min(SMUDGES_AT_ONCE, Math.floor(SMUDGE_DOTS / (wide * wide))));
      for (let from = 1; ; ) {
        g.save();
        g.globalCompositeOperation = inside;
        const next = smudgeAlong(g, points, size, look, real, from, from + most);
        g.restore();
        if (next < from + most) return;
        from = next;
        yield "marks";
      }
    }
    this.paint(g, s, part);
  }
}

// The glass that floats over a drawing in every room: bars, tools, the frames' strip.
// 애니메이션 방's foot is one glass (#anim-dock) holding the frames and their buttons: it is the glass
// that opens, not the clear strip and bar inside it.
const XRAY_PARTS = ".plate-title, .room-top, .toolbar:not(.anim-dock > *), .board-glass, .ink-tools, .anim-dock, .anim-strip:not(.anim-dock > *)";
const XRAY_NEAR = 40; // px: how near the pen comes before the glass opens around it
const XRAY_WIDE = 96; // px: how far round the pen the lines of the colour being painted open the glass
const XRAY_REACH = 208; // px: how far round the pen lines are looked at for a shape they close
const XRAY_CELL = 8; // px: one spot
const XRAY_LINE = 0.5; // how much a line near the pen shows through
const XRAY_INSIDE = 0.55; // how much the inside shows through right by its line (the glass stays half: "편한 정도")
const XRAY_BAND = 5; // spots inward from the line until the inside shows nothing (the middle keeps the glass)
const XRAY_FINE = 4; // looks per spot side, each the average of the 2 × 2 px it stands for
const XRAY_ALPHA = 20; // how much of a look must be ink (of 255) for it to count: a thin line averaged in still does
const XRAY_LOOK = 50; // ms between two looks at what lies round the pen (the pen's own window follows every move)
const XRAY_PAINT = 50; // ms between two paintings of what shows through while it comes and goes
const XRAY_IN = 180; // ms for a spot to come in all the way
const XRAY_OUT = 200; // ms for it to go again (the owner, 3 December: "비침이 자꾸 남고")

/** A glass's see-through mask taken off. */
function unmapGlass(el) {
  el.classList.remove("xray-map");
  el.style.removeProperty("--xr-map");
  el.style.removeProperty("--xr-size");
  el.style.removeProperty("--xr-pos");
}

let rgbProbe = null;
/** A colour as the page draws it, [r, g, b]. */
function rgbOf(css) {
  rgbProbe ||= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  rgbProbe.clearRect(0, 0, 1, 1);
  rgbProbe.fillStyle = css;
  rgbProbe.fillRect(0, 0, 1, 1);
  const d = rgbProbe.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2]];
}

export class InkLayer {
  /**
   * host     the element to draw over (gets position: relative)
   * ink      () => InkDoc
   * onStroke ({ pts, color, width, brush }) when a stroke is finished
   * onErase  (strokeId) when the stroke eraser touches a stroke
   */
  /** blocked(): true while two fingers zoom, so no new line starts then. */
  /**
   * room(): px of extra drawing room wanted below the paper's content (while the pen is on).
   * Drawings may go past the paper's sides (to the screen's edges) and below it: the paper
   * grows to hold them.
   */
  /**
   * view: a board's own frame instead of the host's (the whiteboard pans and zooms under a
   * screen-sized canvas): point(clientX, clientY) → [x, y] in stroke units, matrix() → the
   * canvas transform [a, b, c, d, e, f] from stroke units to CSS pixels of the host.
   */
  /** shapes(): whether a line held still becomes a shape (모양 잡기); onShape() when one does. */
  /**
   * grow: false keeps the host's size (a page of fixed size, as in 그림 방); maxPixels caps the
   * canvas (many layers zoomed in must not take all the memory).
   */
  /**
   * share: what friends draw and point at on this document, and where mine goes (ui/live-ink.js,
   * LiveInk.on); steady(): 손떨림 보정, 0 (끔) to 3 (강). onStroke returns the stroke op's id.
   */
  /**
   * onPick(color): the colour two fingers held still picked here (스포이트, watched by the room with
   * watchPick); pick(clientX, clientY) reads that colour ("#rrggbb" or null for bare paper), by
   * default from this layer's own picture.
   */
  /**
   * onLasso(info | null): what the 올가미 holds now ({ ids, loop, rect } in screen terms, or { moving }),
   * or nothing; onLassoMove(ids, dx, dy) → the moved strokes' new ids (the room keeps the move).
   */
  constructor({ host, ink, onStroke, onErase, blocked = () => false, room = () => 0, view = null, shapes = () => true, onShape = () => {}, grow = true, maxPixels = Infinity, share = null, steady = () => 0, onPick = null, pick = null, onLasso = null, onLassoMove = null, fixedInk = false, inside = () => false, clipTo = () => null, afterRender = null }) {
    this.fixedInk = fixedInk; // 그림 방, 애니메이션 방: black stays black in 어둡게
    this.restMs = VIEW_REST_MS;
    // 그림 방's layers: 알파 잠금 (new strokes only over what the layer has), 클리핑 (shown only where
    // the canvas clipTo() gives has ink), and a word after each drawing (a clipping layer above redraws).
    this.inside = inside;
    this.clipTo = clipTo;
    this.afterRender = afterRender;
    this.host = host;
    this.onLasso = onLasso;
    this.onLassoMove = onLassoMove;
    this.selection = null; // the 올가미's: { ids: Set, loop: [x, y, …] } in stroke units
    this.onPick = onPick;
    this.pickAt = pick;
    this.share = share;
    this.steady = steady;
    this.light = null; // my pointer's light (가리키기)
    this.shapes = shapes;
    this.onShape = onShape;
    this.growing = grow;
    this.maxPixels = maxPixels;
    this.view = view;
    this.blocked = blocked;
    this.room = room;
    this.ink = ink;
    this.onStroke = onStroke;
    this.onErase = onErase;
    this.tool = null; // null, "pen", "eraser" (부분) or "eraser-stroke" (획)
    this.color = "black";
    this.width = 2;
    this.size = null;
    this.brush = "pen";
    this.opacity = 1; // 불투명, Procreate's second slider
    this.live = null;
    this.canvas = h("canvas", { class: "ink", "aria-hidden": "true" });
    host.append(this.canvas);
    // (Its layer from the canvas, not enumerable: what a scenario reads of a line being drawn.)
    Object.defineProperty(this.canvas, "inkLayer", { value: this });
    // A board's canvas slides with the board while that moves (slide), so the pen is felt by a clear sheet that
    // always covers the whole board; a page's canvas feels it itself.
    this.pad = view ? h("div", { class: "ink-pad", "aria-hidden": "true" }) : this.canvas;
    if (view) host.append(this.pad);
    this.face = null; // a board's: what is on the canvas now ({ t, key, kept, turn, only, sharp })
    this.slid = false;
    // Lines being drawn (mine, and friends' as they come): the marks that can no longer change are
    // painted once onto a picture held for each line (paintGrowing); how much a frame painted.
    this.helds = new Map();
    this.paints = 0;
    this.liveWork = { marks: 0, painted: 0 };
    this.friendWork = { marks: 0, painted: 0 };
    // True paints a line being drawn whole every frame, as before 11 December (to compare against).
    this.paintsWhole = false;
    // The graphics card's stamping (ui/ink-gpu.js), shared by every layer: what a scenario switches.
    this.card = cardState;
    this.resize = new ResizeObserver(() => this.render());
    this.resize.observe(host);
    this.wire();
    share?.attach(this);
  }

  /** Drawing units in one screen pixel here (zoom included). */
  unitsPerPx() {
    if (this.view) {
      const m = this.view.matrix();
      return m[3] ? 1 / Math.abs(m[3]) : 1;
    }
    const r = this.live?.frame?.r || this.host.getBoundingClientRect();
    const w = this.live?.frame?.w ?? this.host.offsetWidth;
    const zoom = w ? r.width / w : 1;
    return 100 / (remPx() * zoom);
  }

  setTool(tool) {
    if (tool !== "lasso" && this.selection) this.clearSelection();
    this.tool = tool;
    this.canvas.classList.toggle("on", !!tool);
    if (this.pad !== this.canvas) {
      this.pad.classList.toggle("on", !!tool);
      this.pad.dataset.tool = tool || "";
    }
    this.host.classList.toggle("inking", !!tool);
    this.canvas.dataset.tool = tool || "";
    this.canvas.style.visibility = tool || !this.wiped ? "" : "hidden"; // (hidden, it would not feel the pen)
    this.ringAgain();
  }

  // ---- 브러쉬 고리 (ArtCraft's paint surface cursor; Photoshop's and Krita's brush outline) ----------

  /** What the ring shows for the tool now: its look and how wide it is in stroke units, or null. */
  ringLook() {
    if (this.tool === "eraser-stroke") return { kind: "erase", units: 80 }; // strokeAt's reach, both ways
    if (this.tool === "eraser") return { kind: "erase", units: this.pxOf(this.styleNow()) * (100 / 16) * brushLook("erase").scale };
    // 채우기 fills where it is let go; 올가미 and 가리키기 draw nothing of a width.
    if (this.tool !== "pen" || this.brush === "fill") return null;
    const units = this.pxOf(this.styleNow()) * (100 / 16) * brushLook(this.brush).scale;
    if (this.brush === "smudge") return { kind: "smudge", units };
    return { kind: "brush", units, color: inkColor(this.color, this.fixedInk) };
  }

  /**
   * A mouse, or a pen held above the paper (not yet touching), shows the brush as a ring round the
   * point: the very width it draws at this zoom, in its colour; the eraser pale with a dark edge. A
   * finger has no hover, and a pen touching shows the line itself; a mouse keeps it while drawing
   * (it is its pointer: the arrow gives way to it).
   */
  ringAt(e) {
    const hover = e.pointerType === "mouse" || (e.pointerType === "pen" && !e.buttons);
    const look = hover && !this.gone ? this.ringLook() : null;
    if (!look) return void this.ringOff();
    const d = Math.max(5, look.units / (this.unitsPerPx() || 1));
    const el = ringNode();
    ringOwner = this;
    this.ringPlace = { clientX: e.clientX, clientY: e.clientY, pointerType: e.pointerType, buttons: e.buttons };
    el.dataset.kind = look.kind;
    if (look.color) el.style.setProperty("--ring", look.color);
    else el.style.removeProperty("--ring");
    el.style.width = el.style.height = d.toFixed(1) + "px";
    el.style.transform = `translate(${(e.clientX - d / 2).toFixed(1)}px, ${(e.clientY - d / 2).toFixed(1)}px)`;
    el.hidden = false;
    this.pad.style.cursor = e.pointerType === "mouse" ? "none" : "";
  }

  /** The ring again where it was (the tool, size or zoom changed under a still pointer). */
  ringAgain() {
    if (this.ringPlace) this.ringAt(this.ringPlace);
  }

  ringOff() {
    this.ringPlace = null;
    this.pad.style.cursor = "";
    if (ringOwner !== this) return;
    ringOwner = null;
    if (ringEl) ringEl.hidden = true;
  }

  /** size: a width of my own in px (그림 방's slider), null for the width's; opacity: 0.05 to 1. */
  setStyle({ color, width, brush, size, opacity }) {
    if (color) this.color = color;
    if (width) this.width = width;
    if (brush) this.brush = brush;
    if (size !== undefined) this.size = size;
    if (opacity !== undefined) this.opacity = Math.max(0.05, Math.min(1, Number(opacity) || 1));
    if (this.live?.style) this.splitLive();
    this.ringAgain();
  }

  /** The pen's look now: what a line begun now keeps as its own while it is drawn. */
  styleNow() {
    return { color: this.color, width: this.width, size: this.size, opacity: this.opacity };
  }

  /** A look's width in px. */
  pxOf(style) {
    return style.size || WIDTH_PX[style.width] || 4;
  }

  /**
   * The pen's size, colour or 불투명 changed while a line is being drawn (the other hand on the size
   * bar; the owner, 27 November: "브러쉬 긋고 있는 것도 실시간으로 그 부분에서 올리거나 크기를 낮춘 대로"):
   * what was drawn stays as it was, kept as one stroke in its own look, and the line goes on from the
   * very same point in the new look. Friends see the same.
   */
  splitLive() {
    const live = this.live;
    if (!live?.style || !live.pts || live.brush === "smudge" || live.shape || live.shapeNow) return;
    const was = live.style;
    const now = this.styleNow();
    if (now.color === was.color && now.size === was.size && now.width === was.width && now.opacity === was.opacity) return;
    // Only its size: the same line goes on, and where it is now it eases to the new size (the owner,
    // 12 December: "브러쉬를 줄이면 크기가 엄청 끊기게 돼… 이유를 좀 찾아봐". Each change was a new stroke
    // from here: a round end, a start of its own, and a dragged slider made one every few px).
    if (now.color === was.color && now.opacity === was.opacity) {
      const z = Math.round(this.pxOf(now) * 10);
      const at = live.pts.length / 3 - 1;
      const zs = live.pts.zs ? live.pts.zs.slice() : [];
      const before = zs.length ? zs[zs.length - 1] : Math.round(this.pxOf(was) * 10);
      if (at >= 1 && z !== before) {
        if (zs.length && zs[zs.length - 2] === at) zs[zs.length - 1] = z;
        else zs.push(at, z);
        withStops(live.pts, zs);
      } else if (at < 1) live.style = { ...was, size: now.size, width: now.width };
      return void this.renderSoon();
    }
    if (live.brush === "erase") return;
    // A part shorter than a few px just takes the new look (no stroke of a dot).
    const unit = this.unitsPerPx() || 1;
    let length = 0;
    for (let i = 3; i < live.pts.length; i += 3) length += Math.hypot(live.pts[i] - live.pts[i - 3], live.pts[i + 1] - live.pts[i - 2]) / unit;
    if (length >= 10) {
      clearTimeout(live.timer);
      // The parts of one line are one step back (cont: the room keeps them as one undo).
      live.split ||= "line" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const opId = this.onStroke({ pts: withStops(live.pts.slice(), live.pts.zs), color: was.color, width: was.width, size: was.size || undefined, brush: live.brush, opacity: was.opacity < 1 ? was.opacity : undefined, inside: !!this.inside(), cont: live.split });
      this.share?.end("ink", typeof opId === "string" ? opId : null);
      live.pts = live.pts.slice(-3);
      live.style = now;
      if (this.share) {
        this.share.begin("ink", { c: now.color, w: now.width, b: live.brush, ...(now.size ? { z: Math.round(now.size * 10) } : {}), ...(now.opacity < 1 ? { o: Math.round(now.opacity * 100) } : {}) });
        this.share.grow("ink", live.pts);
      }
    } else live.style = now;
    this.renderSoon();
  }

  // ---- 올가미 on drawings ------------------------------------------------------------------

  /** A point in stroke units on the screen. */
  toClient(x, y) {
    const r = this.host.getBoundingClientRect();
    if (this.view) {
      const [a, b, c, d, e, f] = this.view.matrix();
      return [r.left + a * x + c * y + e, r.top + b * x + d * y + f];
    }
    const zoom = this.host.offsetWidth ? r.width / this.host.offsetWidth : 1;
    const rem = remPx() * zoom;
    return [r.left + (x / 100) * rem, r.top + (y / 100) * rem];
  }

  /** What the 올가미 holds, with where it lies on the screen. */
  selectionInfo() {
    const sel = this.selection;
    if (!sel) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < sel.loop.length; i += 2) {
      const [x, y] = this.toClient(sel.loop[i], sel.loop[i + 1]);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return { ids: sel.ids, loop: sel.loop, rect: { left: x0, top: y0, right: x1, bottom: y1 } };
  }

  /** The box round the lines it holds, on the screen: { x, y, w, h }, and in stroke units (`units`). */
  selectionBox() {
    const sel = this.selection;
    if (!sel) return null;
    const ink = this.ink();
    let box = null;
    for (const id of sel.ids) {
      const s = ink.get(id);
      if (s) box = boxAround(box, boxOf(s));
    }
    if (!box) return null;
    const [x0, y0] = this.toClient(box[0], box[1]);
    const [x1, y1] = this.toClient(box[2], box[3]);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, units: box };
  }

  /** Holds these strokes (after a change made new ones of them), keeping the loop. */
  setSelection(ids, loop = this.selection?.loop) {
    this.selection = ids.length && loop ? { ids: new Set(ids), loop } : null;
    this.onLasso?.(this.selectionInfo());
    this.render();
  }

  clearSelection() {
    if (!this.selection) return;
    this.selection = null;
    this.onLasso?.(null);
    this.render();
  }

  /** The loop being drawn or held: dashed in my accent, a faint fill when closed. */
  paintLoop(g, loop, closed) {
    if (!loop || loop.length < 4) return;
    const unit = this.unitsPerPx();
    const shift = closed && this.shift ? this.shift : { dx: 0, dy: 0 };
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#2f7bf0";
    g.save();
    g.beginPath();
    for (let i = 0; i < loop.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, ...pulled(loop[i], loop[i + 1], shift));
    if (closed) {
      g.closePath();
      g.globalAlpha = 0.07;
      g.fillStyle = accent;
      g.fill();
    }
    g.globalAlpha = 0.95;
    g.strokeStyle = accent;
    g.lineWidth = 1.8 * unit;
    g.setLineDash([7 * unit, 5 * unit]);
    g.stroke();
    g.restore();
  }

  /** The pen's width in px now. */
  px() {
    return this.size || WIDTH_PX[this.width] || 4;
  }

  /** Points in hundredths of a rem from the host's top left. */
  point(e) {
    // While a line is drawn the page does not move under it: its place is read once.
    const frame = this.live?.frame || { r: this.host.getBoundingClientRect(), w: this.host.offsetWidth };
    if (this.live && !this.live.frame) this.live.frame = frame;
    const r = frame.r;
    // The page may be zoomed (text room pinch): on-screen size over laid-out size is the zoom.
    const zoom = frame.w ? r.width / frame.w : 1;
    const rem = remPx() * zoom;
    const pressure = e.pointerType === "pen" || (e.pressure > 0 && e.pressure !== 0.5) ? e.pressure : 0.5;
    if (this.view) {
      const [x, y] = this.view.point(e.clientX, e.clientY);
      return [Math.round(x), Math.round(y), Math.round(pressure * 100)];
    }
    return [Math.round(((e.clientX - r.left) / rem) * 100), Math.round(((e.clientY - r.top) / rem) * 100), Math.round(pressure * 100)];
  }

  /**
   * Two fingers began a zoom: a line a finger was drawing is dropped. A stylus's
   * line goes on (the second touch is a resting palm).
   */
  cancelTouch() {
    if (!this.live || this.live.kind === "pen") return;
    // The glass the finger opened closes with its line (its lift is no longer the line's: the owner, 3
    // December, "비침이 자꾸 남고": the bars stayed see-through until the next line).
    this.xrayEnd();
    clearTimeout(this.live.timer);
    this.live.hold?.end(false);
    if (this.live.pts && this.live.brush !== "erase") this.share?.end("ink", null);
    if (this.live.light && this.light) {
      this.light.ended = performance.now();
      this.share?.end("laser");
    }
    this.live = null;
    this.render();
  }

  wire() {
    const c = this.pad;
    // A line belongs to the finger (or pen) that began it. Another touch while it is
    // being drawn, such as a resting palm or a second finger, is left out of it.
    // 브러쉬 고리: over the paper a mouse or a hovering pen shows the brush; off it, nothing.
    c.addEventListener("pointerleave", () => this.ringOff());
    // A wheel zooms the page under a still mouse: the ring takes the new size.
    c.addEventListener("wheel", () => requestAnimationFrame(() => requestAnimationFrame(() => this.ringAgain())), { passive: true });
    // Apple Pencil: iPadOS may take a stylus touch for its own (handwriting into text, the magnifier, a
    // text selection) and cut the line short; on a drawing layer the pen's touches are the layer's.
    const stylus = (e) => {
      if (this.tool && e.cancelable && [...(e.changedTouches || [])].some((t) => t.touchType === "stylus")) e.preventDefault();
    };
    c.addEventListener("touchstart", stylus, { passive: false });
    c.addEventListener("touchmove", stylus, { passive: false });
    c.addEventListener("pointerdown", (e) => {
      if (twoNow()) return; // (two fingers on what the loop holds: ui/size-frame.js)
      this.ringAt(e);
      if (e.pointerType === "pen") {
        this.penAt = performance.now();
        if (this.tool && !this.blocked()) notePen(true);
        // A line a finger began just before is a palm come down ahead of the pen: it goes, the pen draws.
        if (this.live && this.live.kind === "touch") this.cancelTouch();
        // A pen line whose lift never came (the pen left the glass unseen) is ended where it was: it never
        // keeps the next one from beginning.
        else if (this.live && this.live.pointer !== e.pointerId) end({ type: "pointerup", pointerType: "pen", pointerId: this.live.pointer });
      } else if (e.pointerType === "touch" && this.tool && performance.now() - (this.penAt || -Infinity) < PALM_MS) {
        // A touch right after the pen is the hand resting: it draws nothing and presses nothing under it.
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      // Fingers zooming stop a finger's line; never the pen's (a resting hand is no zoom).
      if (!this.tool || this.live || (e.pointerType !== "pen" && this.blocked())) return;
      e.preventDefault();
      c.setPointerCapture?.(e.pointerId);
      this.xrayStart(e.clientX, e.clientY);
      if (this.tool === "lasso") {
        // 올가미: inside what it holds, the finger takes it anywhere; elsewhere a new loop is drawn.
        const [x, y] = this.point(e);
        const sel = this.selection;
        if (sel && loopHas(sel.loop, x, y)) {
          this.live = { pointer: e.pointerId, kind: e.pointerType, moving: true, x0: x, y0: y };
          this.shift = { dx: 0, dy: 0, ids: sel.ids };
          this.onLasso?.({ moving: true });
        } else {
          if (sel) this.clearSelection();
          this.live = { pointer: e.pointerId, kind: e.pointerType, loop: [x, y] };
        }
        return void this.renderSoon();
      }
      if (this.tool === "eraser-stroke") {
        this.live = { pointer: e.pointerId, kind: e.pointerType, erase: new Set() };
        this.eraseAt(e);
      } else if (this.tool === "laser") {
        // 가리키기: a light that follows the finger on every screen and fades; nothing is kept.
        const [x, y] = this.point(e);
        this.live = { pointer: e.pointerId, kind: e.pointerType, light: true };
        this.light = { pts: [x, y, 0], times: [performance.now()], ended: 0 };
        this.share?.begin("laser", {});
        this.share?.grow("laser", this.light.pts);
        this.renderSoon();
      } else if (this.tool === "pen" && this.brush === "fill") {
        // 채우기: a tap fills where it is let go; held still, 채우는 정도 first (slide right for more,
        // left for less), as the colour dropped from the bar does.
        const live = (this.live = { pointer: e.pointerId, kind: e.pointerType, fill: [e.clientX, e.clientY], hold: null });
        live.timer = setTimeout(() => {
          if (this.live === live && !live.moved) live.hold = holdFill(this, live.fill[0], live.fill[1]);
        }, FILL_HOLD_MS);
      } else {
        const first = this.point(e);
        const brush = this.tool === "eraser" ? "erase" : this.brush;
        // 문지르기 smudges the picture itself: a board's is made for the screen as it is now, first.
        if (brush === "smudge" && this.view) this.settleNow();
        // A finger presses as a pen would: from the hand's speed, kept in the line (a pen gives its own).
        const feel = e.pointerType === "touch" && brush !== "erase" ? fingerFeel(e.clientX, e.clientY, e.timeStamp) : null;
        if (feel) first[2] = Math.round(feel.p * 100);
        const level = Math.max(0, Math.min(3, this.steady() | 0));
        const string = STEADY_PX[level] * this.unitsPerPx();
        this.live = { pointer: e.pointerId, kind: e.pointerType, pts: first, brush, feel, lazy: string > 0 ? new LazyBrush(string, first[0], first[1]) : null, hand: first.slice(0, 2), rope: level >= 2, down: [e.clientX, e.clientY], style: this.styleNow() };
        // Friends see the line from its first point (the eraser's rubbing shows when it is done).
        if (this.share && brush !== "erase") {
          const st = this.live.style;
          this.share.begin("ink", { c: st.color, w: st.width, b: brush, ...(st.size ? { z: Math.round(st.size * 10) } : {}), ...(st.opacity < 1 ? { o: Math.round(st.opacity * 100) } : {}) });
          this.share.grow("ink", this.live.pts);
        }
        this.render();
      }
    });
    c.addEventListener("pointermove", (e) => {
      if (e.pointerType === "pen") {
        this.penAt = performance.now();
        if (this.live?.pointer === e.pointerId) notePen(true);
      }
      if (e.pointerType !== "touch") this.ringAt(e);
      if (!this.live || e.pointerId !== this.live.pointer) return;
      this.xrayAt(e.clientX, e.clientY);
      if (this.live.erase) return void this.eraseAt(e);
      const live = this.live;
      if (live.fill) {
        if (live.hold) live.hold.move(e.clientX);
        else if (Math.hypot(e.clientX - live.fill[0], e.clientY - live.fill[1]) > 10) live.moved = true;
        return;
      }
      if (live.moving) {
        const [x, y] = this.point(e);
        this.shift = { dx: x - live.x0, dy: y - live.y0, ids: this.selection.ids };
        if (this.onGive) giveOver(e.clientX, e.clientY, { el: c, mark: "pen", name: "그림" });
        return void this.renderSoon();
      }
      if (live.loop) {
        for (const ev of e.getCoalescedEvents?.() || [e]) {
          const [x, y] = this.point(ev);
          const n = live.loop.length;
          if (Math.hypot(x - live.loop[n - 2], y - live.loop[n - 1]) >= 6) live.loop.push(x, y);
        }
        return void this.renderSoon();
      }
      if (live.shape) {
        // Still held after it became a shape: a line's end follows, any other shape grows or shrinks.
        const [x, y] = this.point(e);
        live.shapeNow = adjustShape(live.shape, live.shapeFrom, [x, y]);
        return void this.renderSoon();
      }
      if (live.light) {
        const now = performance.now();
        for (const ev of e.getCoalescedEvents?.() || [e]) {
          const [x, y] = this.point(ev);
          this.light.pts.push(x, y, 0);
          this.light.times.push(now);
        }
        this.share?.grow("laser", this.light.pts);
        return void this.renderSoon();
      }
      // Every point the pen passed (not only one per frame), drawn at the next frame: the line
      // keeps up with the pen however fast it goes.
      for (const ev of e.getCoalescedEvents?.() || [e]) this.take(live, this.felt(live, ev));
      this.holdForShape(e);
      if (this.share && live.brush !== "erase") this.share.grow("ink", live.pts);
      this.renderSoon();
    });
    const end = (e) => {
      if (e.pointerType === "pen") {
        this.penAt = performance.now();
        notePen(false);
      }
      if (!this.live || e.pointerId !== this.live.pointer) return;
      this.xrayEnd();
      const live = this.live;
      if (live.fill) {
        this.live = null;
        clearTimeout(live.timer);
        if (live.hold) live.hold.end(e.type === "pointerup");
        else if (e.type === "pointerup") this.fillAt({ clientX: live.fill[0], clientY: live.fill[1] });
        return;
      }
      if (live.moving) {
        this.live = null;
        const { dx, dy } = this.shift || { dx: 0, dy: 0 };
        this.shift = null;
        const sel = this.selection;
        // Let go on 비서's icon: it gets a copy, and what was held is back where it was.
        const given = e.type === "pointerup" && sel ? giveDrop(document.getElementById("app") || document.body, () => this.onGive([...sel.ids])) : giveOff();
        if (sel && !given && e.type === "pointerup" && Math.hypot(dx, dy) >= 2) {
          const moved = this.onLassoMove?.([...sel.ids], Math.round(dx), Math.round(dy));
          sel.loop = sel.loop.map((v, i) => Math.round(v + (i % 2 ? dy : dx)));
          if (moved?.length) sel.ids = new Set(moved);
        }
        this.onLasso?.(this.selectionInfo());
        return void this.render();
      }
      if (live.loop) {
        this.live = null;
        if (live.loop.length >= 6) {
          const loop = closeLoop(live.loop).map(Math.round);
          const ids = strokesWithinLoop(this.ink().strokes().filter((s) => s.b !== "erase"), loop);
          this.selection = ids.length ? { ids: new Set(ids), loop } : null;
        }
        this.onLasso?.(this.selectionInfo());
        return void this.render();
      }
      if (live.light) {
        this.live = null;
        if (this.light) this.light.ended = performance.now();
        this.share?.end("laser");
        return void this.renderSoon();
      }
      if (e.type === "pointerup" && !live.erase && !live.shape) for (const ev of e.getCoalescedEvents?.() || []) this.take(live, this.felt(live, ev));
      // With 손떨림 보정 the brush trails the hand on its string: as the pen lifts, the line goes the
      // rest of the way to where it was lifted (Krita's stabiliser "finishes the line" so too).
      if (live.lazy && live.pts && !live.shape && e.type === "pointerup") {
        const [hx, hy] = live.hand;
        const n = live.pts.length;
        if (Math.hypot(hx - live.pts[n - 3], hy - live.pts[n - 2]) >= 1) live.pts.push(Math.round(hx), Math.round(hy), live.pts[n - 1]);
      }
      this.live = null;
      clearTimeout(live?.timer);
      const shape = live?.shapeNow || live?.shape;
      let opId = null;
      // An eraser's stroke has no colour of its own; it keeps a neutral one. A line keeps the look it
      // was drawn in (the part after a change mid-line has the new one).
      const st = live?.style || this.styleNow();
      const size = st.size || undefined;
      const opacity = st.opacity < 1 ? st.opacity : undefined;
      const inside = live?.brush !== "erase" && !!this.inside();
      const cont = live?.split || null;
      if (shape) opId = this.onStroke({ pts: shape.pts, color: st.color, width: st.width, size, brush: live.brush, shape: true, opacity, inside, cont });
      else if (live?.pts && live.pts.length >= 3) opId = this.onStroke({ pts: live.pts, color: live.brush === "erase" ? "black" : st.color, width: st.width, size, brush: live.brush, opacity, inside, cont });
      if (live?.pts && live.brush !== "erase") this.share?.end("ink", typeof opId === "string" ? opId : null);
      this.render();
    };
    c.addEventListener("pointerup", end);
    c.addEventListener("pointercancel", end);
    // Losing hold of the pointer without a lift also ends the line, so it never waits forever.
    c.addEventListener("lostpointercapture", end);
  }

  /** The colour drawn at a point of the screen ("#rrggbb"), or null where nothing is drawn. */
  readColor(x, y) {
    if (this.pickAt) return this.pickAt(x, y);
    return pixelAt(this.canvas, x, y);
  }

  /** A point from the hand: with 손떨림 보정 the brush follows on its string, and only its moves count. */
  /**
   * 채우기 at a tap: the region joined to it on this layer's own picture (what is drawn here, not the
   * layers above or below), grown a little under the soft edges of its lines, kept as a shape (its
   * edge and its holes) in my colour. Too thin a sliver to see is not kept.
   */
  fillAt(e, tolerance = fillTol) {
    const region = this.fillRegion(e.clientX, e.clientY, tolerance);
    this.endFillPreview();
    if (!region) return;
    const { mask, c, sx, kept } = region;
    let eps = 0.75 * sx;
    let rings = maskRings(mask, c.width, c.height).map((r) => simplifyRing(r, eps));
    // A stroke holds at most 3000 points: a very ragged region is simplified more.
    while (rings.reduce((n, r) => n + r.length, 0) > 2900 && eps < 40) {
      eps *= 1.6;
      rings = rings.map((r) => simplifyRing(r, eps));
    }
    const inv = kept.t.inverse();
    const pts = ringsToPoints(rings.filter((r) => r.length >= 3), ([x, y]) => { const p = inv.transformPoint({ x, y }); return [p.x, p.y]; });
    if (pts.length < 9) return;
    this.onStroke({ pts, color: this.color, width: this.width, brush: "fill", shape: true, opacity: this.opacity < 1 ? this.opacity : undefined, inside: !!this.inside() });
    this.render();
  }

  /**
   * The region a fill at a point of the screen takes with this tolerance: { mask, c (the picture's
   * canvas), sx, kept }, or null. The picture is read once while a fill is held in one place.
   */
  fillRegion(x, y, tolerance) {
    // The picture of the screen as it is now (a board's may still be being made, or moved).
    this.settleNow();
    const kept = this.kept;
    if (!kept?.canvas || !kept.t) return null;
    const c = kept.canvas;
    let src = this.fillSrc;
    if (!src || src.kept !== kept || src.w !== c.width || src.h !== c.height) {
      const box = this.canvas.getBoundingClientRect();
      if (!box.width || !box.height) return null;
      const g = c.getContext("2d", { willReadFrequently: true });
      src = this.fillSrc = { kept, w: c.width, h: c.height, box, sx: c.width / box.width, sy: c.height / box.height, data: g.getImageData(0, 0, c.width, c.height).data };
    }
    const mask = fillMask(src.data, c.width, c.height, (x - src.box.left) * src.sx, (y - src.box.top) * src.sy, { tolerance: clampTol(tolerance), grow: Math.max(1, Math.round(src.sx)) });
    return { mask, c, sx: src.sx, kept };
  }

  /**
   * 채우는 정도: what a fill at this point would take, shown on this layer in the colour (over this
   * layer, under the layers above it: as it will look). Returns how many pixels it takes.
   */
  fillPreview(x, y, tolerance) {
    const region = this.fillRegion(x, y, tolerance);
    if (!region) return 0;
    const { mask, c } = region;
    let o = this.fillShow;
    if (!o) {
      o = this.fillShow = h("canvas", { class: "fill-preview", "aria-hidden": "true" });
      this.canvas.after(o);
    }
    Object.assign(o.style, { left: this.canvas.offsetLeft + "px", top: this.canvas.offsetTop + "px", width: this.canvas.offsetWidth + "px", height: this.canvas.offsetHeight + "px" });
    if (o.width !== c.width || o.height !== c.height) {
      o.width = c.width;
      o.height = c.height;
      this.fillImg = null;
    }
    const g = o.getContext("2d");
    if (!g) return 0;
    const img = this.fillImg || (this.fillImg = g.createImageData(c.width, c.height));
    const [r, gr, b] = rgbOfCss(inkColor(this.color, this.fixedInk));
    const a = Math.round(235 * this.opacity);
    const d = img.data;
    let n = 0;
    for (let i = 0, p = 0; i < mask.length; i++, p += 4) {
      if (mask[i]) {
        d[p] = r;
        d[p + 1] = gr;
        d[p + 2] = b;
        d[p + 3] = a;
        n++;
      } else d[p + 3] = 0;
    }
    g.putImageData(img, 0, 0);
    o.dataset.filled = String(n);
    return n;
  }

  endFillPreview() {
    this.fillShow?.remove();
    this.fillShow = null;
    this.fillImg = null;
    this.fillSrc = null;
  }

  /** The point of an event, a finger's pressure read from its speed. */
  felt(live, ev) {
    const p = this.point(ev);
    if (live.feel) p[2] = Math.round(fingerStep(live.feel, ev.clientX, ev.clientY, ev.timeStamp) * 100);
    return p;
  }

  take(live, p) {
    if (!live.lazy) return void live.pts.push(...p);
    live.hand = [p[0], p[1]];
    if (live.lazy.update(p[0], p[1])) live.pts.push(Math.round(live.lazy.x), Math.round(live.lazy.y), p[2]);
  }

  /**
   * 모양 잡기: each time the hand moves on, the clock starts again; held still that long, the line
   * becomes the shape it was meant to be (when it clearly is one). Not for the erasers.
   */
  holdForShape(e) {
    const live = this.live;
    if (!live || live.brush === "erase" || !this.shapes()) return;
    if (live.still && Math.hypot(e.clientX - live.still[0], e.clientY - live.still[1]) <= 6) return;
    live.still = [e.clientX, e.clientY];
    clearTimeout(live.timer);
    live.timer = setTimeout(() => this.snap(live), SHAPE_HOLD_MS);
  }

  snap(live) {
    if (this.live !== live || live.shape || !live.pts) return;
    const shape = quickShape(thinPoints(live.pts));
    if (!shape) return;
    live.shape = shape;
    live.shapeNow = shape;
    live.shapeFrom = live.pts.slice(-3, -1);
    this.onShape();
    this.renderSoon();
  }

  eraseAt(e) {
    const [x, y] = this.point(e);
    const id = this.ink().strokeAt(x, y, 40);
    if (id && !this.live.erase.has(id)) {
      this.live.erase.add(id);
      this.onErase(id);
    }
  }

  render() {
    const c = this.canvas;
    if (!this.view && this.growing) this.grow();
    const host = this.host.getBoundingClientRect();
    // (A board's canvas covers the board; it may stand slid just now.)
    const rect = this.view ? host : c.getBoundingClientRect();
    let ratio = window.devicePixelRatio || 1;
    // Never more than maxPixels: a little soft when zoomed far in, but every layer fits in memory.
    const pixels = rect.width * rect.height * ratio * ratio;
    if (pixels > this.maxPixels) ratio *= Math.sqrt(this.maxPixels / pixels);
    const w = Math.max(1, Math.round(rect.width * ratio));
    const hgt = Math.max(1, Math.round(rect.height * ratio));
    if (c.width !== w || c.height !== hgt) {
      c.width = w;
      c.height = hgt;
      this.face = null;
    }
    const g = c.getContext("2d");
    if (!g) return;
    // Nothing drawn, nothing being drawn: an empty canvas is left as it is, and out of the picture unless the pen
    // is on. (Wiped again at every step of a push or a pinch, a screenful of nothing was handed over each time:
    // most of what a board of recordings without one line of drawing spent on being made wide.)
    const bare = this.bare();
    c.style.visibility = bare && !this.tool ? "hidden" : "";
    if (bare && this.wiped && this.wiped.w === w && this.wiped.h === hgt) {
      if (this.kept) this.kept = null;
      return;
    }
    this.wiped = bare ? { w, h: hgt } : null;
    if (bare) {
      this.kept = this.face = null;
      this.dropMap();
      this.slide(null);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, w, hgt);
      this.afterRender?.();
      return;
    }
    // Drawn at the zoomed size (sharp), in the page's own units, from the paper's corner
    // (the canvas reaches past the paper's sides).
    let t;
    if (this.view) {
      const [a, b, cc, d, e, f] = this.view.matrix();
      // (In whole dots: then what is there is right wherever the board is pushed to, and only what comes into sight is made. On a phone with
      // 2.8 dots to a px a push never came out whole, and every line on the screen was drawn again after each.)
      t = new DOMMatrix([a * ratio, b * ratio, cc * ratio, d * ratio, Math.round(e * ratio), Math.round(f * ratio)]);
    } else {
      const zoom = this.host.offsetWidth ? host.width / this.host.offsetWidth : 1;
      const scale = (remPx() / 100) * ratio * zoom;
      t = new DOMMatrix([scale, 0, 0, scale, (host.left - rect.left) * ratio, (host.top - rect.top) * ratio]);
    }
    // What is already drawn is kept as a picture and drawn again only when it changes (or the view
    // moves); while a line is being drawn only that line is painted over it each frame.
    const shift = this.shift;
    const ink = this.ink();
    const scene = [w, hgt, shift ? [shift.dx, shift.dy, shift.k || 1, shift.r || 0, shift.ax || 0, shift.ay || 0, shift.ids.size].join() : "", currentTheme()].join("|");
    const key = [scene, t.a, t.b, t.c, t.d, t.e, t.f].join("|");
    const live = this.live;
    // 문지르기 being drawn is the picture itself, smudged further as the finger goes on.
    const wet = live?.pts && live.brush === "smudge" && !live.shapeNow;
    const st = live?.style || this.styleNow();
    // A board (its own view, panned and zoomed under the screen) makes its picture in pieces, never all
    // at once; a page as it always did. here: the picture stands where the lines are now.
    const board = this.view && !shift;
    const here = board ? this.boardPicture(t, key, scene, ink, w, hgt) : this.view ? this.carriedPicture(t, scene, ink, shift, w, hgt) : this.pagePicture(t, key, scene, ink, shift, w, hgt);
    if (board) {
      // While only the board moves, not one dot is painted: the canvas slides with it as it is, and past its
      // edges the small picture of the whole board shows. (A screenful wiped and painted over at every step was
      // what a phone could not keep up with: the owner, 12 December, "화면이 너무 느리게 가고 끊기면서 가고… 이거
      // 버그야 심각해"; 24 December, "넓게 할 때 렉이 엄청 걸려".)
      const only = !live && !this.selection && !this.light && !this.share?.lines()?.length && !this.share?.lights()?.length;
      const face = this.face;
      const sharp = here && !!this.kept.sharp;
      if (sharp && only) this.dressSoon();
      if (only && face?.only && face.scene === scene && face.kept === this.kept && face.turn === (this.kept?.turn || 0)) {
        // (The pieces that came meanwhile were laid on the canvas as on the picture: layPiece.)
        if (here && face.key === key) return face.sharp = sharp, this.slide(null);
        if (!here) return void this.slide(t, face, ratio);
      }
      this.face = { t, key, scene, kept: this.kept, turn: this.kept?.turn || 0, only, sharp };
    } else this.face = null;
    this.slide(null);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, hgt);
    g.setTransform(t);
    if (board && !here) this.paintMoved(g, t, ink);
    if (here) {
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(wet ? wetPicture(live, this.kept, st.color, this.pxOf(st), st.opacity) : this.kept.canvas, 0, 0);
      g.restore();
    }
    // The line being drawn as it will be kept (the same points), or the shape it became.
    const locked = !!this.inside();
    this.paints++;
    if (live?.shapeNow) this.paint(g, live.shapeNow.pts, st.color, this.pxOf(st), live.brush, true, st.opacity, locked);
    else if (live?.pts && !wet) this.liveWork = this.paintGrowing(g, "me", live, thinPoints(live.pts), st.color, this.pxOf(st), live.brush, st.opacity, locked);
    // 손떨림 보정 (중·강): the string from the hand to the brush, so the lag reads as a pull.
    if (live?.lazy && live.rope && !live.shape) this.paintRope(g, live);
    // 올가미: the loop being drawn, or the one that holds strokes (moving with them).
    if (live?.loop) this.paintLoop(g, live.loop, false);
    else if (this.selection) this.paintLoop(g, this.selection.loop, true);
    // Friends' lines as they draw them, in their brushes; their pen with their colour and name.
    const tips = [];
    for (const line of this.share?.lines() || []) {
      this.friendWork = this.paintGrowing(g, line.key ? "f:" + line.key : null, line.key, line.pts, line.c, widthOf(line), line.b, opacityOf(line), false);
      if (line.live) tips.push(line);
    }
    // A line no longer painted (kept, put away, a friend's whose stroke came) lets its picture go.
    for (const [slot, held] of this.helds) if (held.paint !== this.paints) this.dropHeld(slot);
    // Pointer lights: friends' and mine; while one still glows, the next frame comes.
    const now = performance.now();
    let glowing = false;
    for (const light of this.share?.lights() || []) glowing = this.paintLight(g, light, now) || glowing;
    if (this.light) {
      const mine = this.share?.mine?.() || { color: inkColor("blue") };
      if (this.paintLight(g, { ...this.light, color: mine.color }, now)) glowing = true;
      else if (this.light.ended) this.light = null;
    }
    if (tips.length) this.paintTips(g, tips);
    // 클리핑: only where the layer below has ink (its canvas is the same size, laid over the same page).
    const base = this.clipTo();
    if (base && base.width === c.width && base.height === c.height) {
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = "destination-in";
      g.drawImage(base, 0, 0);
      g.restore();
    }
    if (glowing) this.renderSoon();
    this.afterRender?.();
  }

  /** Whether there is nothing at all to show here: no line kept, being drawn or coming from a friend, no light, no 올가미. */
  bare() {
    return !this.live && !this.selection && !this.light && !this.shift && !this.ink().strokes().length
      && !(this.share?.lines()?.length) && !(this.share?.lights()?.length);
  }

  /** A page's picture, made at once when it changes (only a line added on top is painted on). True. */
  pagePicture(t, key, scene, ink, shift, w, hgt) {
    const kept = this.kept;
    const version = ink.version;
    if (kept && kept.key === key && kept.doc === ink && kept.version === version) return true;
    const strokes = ink.strokes();
    const last = strokes[strokes.length - 1];
    // One line added on top of what the picture already holds (the line just drawn, or a friend's
    // newest): only that line is painted onto it. Redrawing every line each time a line ended held
    // up the next line's start on a full board (the owner: "한 선 한 선 그릴 때마다 끊겨").
    if (kept && kept.key === key && kept.doc === ink && !shift && last && strokes.length === kept.count + 1 && (kept.count === 0 || strokes[strokes.length - 2]?.id === kept.lastId)) {
      const pg = kept.canvas.getContext("2d");
      pg.setTransform(t);
      this.paintOne(pg, last);
      Object.assign(kept, { version, count: strokes.length, lastId: last.id, ids: null });
      return true;
    }
    const pic = kept?.canvas || document.createElement("canvas");
    pic.width = w;
    pic.height = hgt;
    const pg = pic.getContext("2d");
    pg.setTransform(t);
    for (const s of strokes) {
      const held = !!shift && shift.ids.has(s.id);
      const k = (held && shift.k) || 1;
      const pts = !held ? s.pts : withStops(pulledPoints(s.pts, shift), s.zs?.map((v, i) => (i % 2 ? v * k : v)));
      this.paint(pg, pts, s.c, widthOf(s) * k, brushOf(s), !!s.q, opacityOf(s), !!s.a);
    }
    this.kept = { key, scene, version, canvas: pic, doc: ink, t, count: strokes.length, lastId: last?.id ?? null, ids: null };
    return true;
  }

  paintOne(g, s, part = null) {
    this.paint(g, s.pts, s.c, widthOf(s), brushOf(s), !!s.q, opacityOf(s), !!s.a, part);
  }

  /** A line put on a picture there is: as its brush leaves it, or plain on a plain one (lines beyond its edges left out). */
  lineOn(pic, g, s, plain = pic.plain) {
    if (!plain) return this.paintOne(g, s);
    pic.shows ||= unitsShown(pic.t, pic.canvas.width, pic.canvas.height);
    if (boxesMeet(boxOf(s), pic.shows)) paintPlain(g, s, this.fixedInk ? fixedInk(s.c) : s.c);
  }

  /** An empty picture to draw plain lines on (bringUp fills it): what is shown until the brushes' own marks are made. */
  plainPicture(what, w, hgt) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = hgt;
    return { ...what, canvas, ids: [], version: -1, plain: true };
  }

  /**
   * A board's picture of the screen, kept as a map is: in pieces fixed to the board (core/tiles.js). Once the view rests, what there was stands where
   * its lines are now and every piece that is there already is laid on it; the others are made one after another, the middle ones first, and each is seen
   * as soon as it is made. Pushed along, no piece is lost. (It used to be one picture of the whole screen, shown only when all of it was
   * finished and thrown away by the next touch: the owner, 2 January, "화질이 개똥같았다가, 내가 건드리니까 화질이 좀 돌아왔지", "로딩 개느리고요".)
   * While the board moves, the picture there was is shown moved with it, and beyond its edges the small picture of the whole
   * board, so the lines past the screen come in whole ("옆으로 가려고 하니까. 그 그렸던 브러쉬그거 짤리고"). Lines added, undone or erased go
   * onto the pictures there are, in place. What is drawn is never missing meanwhile: with no picture yet
   * (just come in, another theme) its lines are there at once, plain. True when the picture stands where the board is (`kept.sharp`: every piece in sight made).
   */
  boardPicture(t, key, scene, ink, w, hgt) {
    const strokes = ink.strokes();
    const theme = currentTheme();
    if (this.kept?.doc !== ink || this.kept.theme !== theme) this.kept = this.plainPicture({ key, scene, doc: ink, theme, t, laid: new Set(), sharp: false }, w, hgt);
    let more = this.bringUp(this.kept, ink, strokes, this.urgent ? Infinity : SLICE_MS) === "more";
    this.allFirst(ink, strokes, t);
    const now = performance.now();
    const view = [t.a, t.b, t.c, t.d, t.e, t.f].join("|");
    if (this.lastView !== undefined && this.lastView !== view) this.movedAt = now;
    this.lastView = view;
    this.stands = this.kept.key === key && this.kept.scene === scene;
    if (!this.stands) {
      // (Pushed along, next to nothing is to be made: it stands again sooner than after a zoom.)
      const wait = (this.movedAt || 0) + (sameZoom(this.kept.t, t) ? this.restMs / 2 : this.restMs) - now;
      if (wait > 0 && !this.urgent) {
        if (more) this.workSoon();
        clearTimeout(this.restTimer);
        this.restTimer = setTimeout(() => {
          this.restTimer = null;
          this.render();
        }, wait + 2);
        return false;
      }
      this.standHere(t, key, scene, ink, strokes, w, hgt);
      more = this.kept.version !== ink.version;
      this.stands = true;
    }
    clearTimeout(this.restTimer);
    this.restTimer = null;
    // (Its plain lines first: laid over a finished piece afterwards they would be there twice.)
    if (more) return this.workSoon(), true;
    const map = this.mapFor(ink, strokes, t);
    this.kept.sharp = this.layDown(map);
    if (!this.kept.sharp) {
      this.job ||= this.making({ doc: ink, t: map.t, next: () => this.nextPiece(), lay: (c, box) => this.pieceMade(map, c, box) });
      if (!this.runJob(this.urgent ? Infinity : SLICE_MS)) this.workSoon();
    }
    if (this.kept.sharp) {
      this.underSoon(ink, strokes, t);
      this.workSoon();
    }
    return true;
  }

  /** The screen's picture stands where the board is now: what there was, moved there. What was sharp and pushed along in whole dots still is. */
  standHere(t, key, scene, ink, strokes, w, hgt) {
    const was = this.kept;
    const pushed = !!was.laid && sameZoom(was.t, t) && was.scene === scene;
    if (pushed && was.version === ink.version) this.cutOut(was, this.mapFor(ink, strokes, t));
    const canvas = this.spare && this.spare !== was.canvas ? this.spare : document.createElement("canvas");
    canvas.width = w;
    canvas.height = hgt;
    this.paintMoved(canvas.getContext("2d"), t, ink);
    const side = pieceSide();
    const laid = new Set(pushed ? [...was.laid].filter((id) => seenBefore(id.split(",").map(Number), [was.t.e, was.t.f], [t.e, t.f], w, hgt, side)) : []);
    this.spare = was.canvas;
    // (Still being filled with its plain lines, it goes on being filled.)
    const filling = was.ids && was.version !== ink.version;
    this.kept = { key, scene, theme: was.theme, doc: ink, t, canvas, laid, sharp: false, plain: was.plain, ids: filling ? was.ids : strokes.map((s) => s.id), version: filling ? was.version : ink.version, turn: 0 };
    this.fillSrc = null;
  }

  /** The pieces of the board's drawing there are for this zoom, those that lines came onto or went from since let go. */
  mapFor(ink, strokes, t) {
    const theme = currentTheme();
    const side = pieceSide();
    let map = this.map;
    if (!map || map.doc !== ink || map.theme !== theme || map.side !== side || !sameZoom(map.t, t)) {
      this.dropMap();
      map = this.map = { doc: ink, theme, side, t: new DOMMatrix([t.a, 0, 0, t.d, 0, 0]), pieces: new Map(), ids: null, version: -1, rubs: [] };
    }
    if (map.version === ink.version) return map;
    const inDots = ([x0, y0, x1, y1]) => [x0 * t.a, y0 * t.d, x1 * t.a, y1 * t.d];
    const rubs = strokes.filter((s) => brushOf(s) === "smudge").map((s) => inDots(boxOf(s)));
    if (map.ids) {
      const { boxes, onTop } = changesOf(map.ids, strokes, ink);
      const job = this.job;
      let spoilt = false;
      for (const [box, line] of boxes) {
        // A line laid on top changes what is under it and no more; anything else all that a 문지르기 there carries on.
        const plainly = onTop && brushOf(line) !== "smudge";
        const at = box ? (plainly ? inDots(box) : takenIn(inDots(box), [...map.rubs, ...rubs])) : [-Infinity, -Infinity, Infinity, Infinity];
        for (const [id, { i, j }] of map.pieces) if (i * side < at[2] && (i + 1) * side > at[0] && j * side < at[3] && (j + 1) * side > at[1]) this.letPiece(map, id);
        const doing = job?.doing;
        if (!doing || doing[0] >= at[2] || doing[0] + doing[2] <= at[0] || doing[1] >= at[3] || doing[1] + doing[3] <= at[1]) continue;
        if (plainly) job.later.push(line);
        else spoilt = true;
      }
      if (spoilt) this.job = null;
      else if (job) Object.assign(job, { strokes: strokes.slice(), ids: strokes.map((s) => s.id), version: ink.version });
      this.ahead = null;
    }
    Object.assign(map, { ids: strokes.map((s) => s.id), version: ink.version, rubs });
    return map;
  }

  letPiece(map, id) {
    const c = map.pieces.get(id)?.canvas;
    if (c) c.width = c.height = 0; // (its memory back at once: a phone holds only so many canvases)
    map.pieces.delete(id);
  }

  dropMap() {
    this.job = this.ahead = null;
    if (this.map) for (const id of [...this.map.pieces.keys()]) this.letPiece(this.map, id);
    this.map = null;
  }

  /** The pieces in sight where the picture stands, the middle ones first (`ring`: and so many all round). */
  inSight(ring = 0) {
    const { t, canvas } = this.kept;
    return piecesIn(t.e, t.f, canvas.width, canvas.height, this.map.side, ring);
  }
  seen(piece) {
    const { t, canvas } = this.kept;
    return pieceSeen(piece, t.e, t.f, canvas.width, canvas.height, this.map.side);
  }

  /** Every piece there is that the picture has not yet is laid on it. True when none in sight is wanting. */
  layDown(map) {
    let all = true;
    for (const p of this.inSight()) {
      const id = String(p);
      if (this.kept.laid.has(id)) continue;
      const piece = map.pieces.get(id);
      if (piece) this.layPiece(piece);
      else all = false;
    }
    return all;
  }

  /** A piece in its place on the screen's picture, and on the screen when that shows the picture as it is. */
  layPiece(piece) {
    const kept = this.kept;
    const at = this.seen([piece.i, piece.j]);
    if (!at || !kept.laid) return;
    const side = this.map.side;
    const put = (g) => {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(...at);
      if (piece.canvas) g.drawImage(piece.canvas, piece.i * side + kept.t.e, piece.j * side + kept.t.f);
    };
    put(kept.canvas.getContext("2d"));
    kept.laid.add(`${piece.i},${piece.j}`);
    kept.plain = false;
    const face = this.face;
    if (face?.only && face.kept === kept && face.key === kept.key && face.turn === (kept.turn || 0) && !this.slid) put(this.canvas.getContext("2d"));
    else this.renderSoon();
  }

  /** What to make next: the piece in sight nearest the middle that is wanting. Those with a 문지르기 on them, made several as one, when all others are seen. */
  nextPiece() {
    const { side, rubs } = this.map;
    const wanting = this.inSight().filter((q) => !this.kept.laid.has(String(q)));
    const p = wanting.find(([i, j]) => !rubs.some(([x0, y0, x1, y1]) => i * side < x1 && (i + 1) * side > x0 && j * side < y1 && (j + 1) * side > y0)) || wanting[0];
    return p ? this.boxFor(p) : null;
  }
  boxFor(p) {
    const { side, rubs } = this.map;
    let [i0, j0, i1, j1] = oneMaking(p, rubs, side);
    if ((i1 - i0) * (j1 - j0) * side * side > ONE_MOST) {
      // Too large to be made whole (looked at from very near): as much of it as is in sight.
      const near = [...this.inSight(), p];
      const [is, js] = [near.map((q) => q[0]), near.map((q) => q[1])];
      [i0, j0, i1, j1] = [Math.max(i0, Math.min(...is)), Math.max(j0, Math.min(...js)), Math.min(i1, Math.max(...is) + 1), Math.min(j1, Math.max(...js) + 1)];
    }
    return [i0 * side, j0 * side, (i1 - i0) * side, (j1 - j0) * side];
  }

  /** A piece is made, or several as one: kept, and laid where it is seen. */
  pieceMade(map, c, [x, y, w, h]) {
    const { side } = map;
    const one = w === side && h === side;
    for (let j = y / side; j < (y + h) / side; j++) {
      for (let i = x / side; i < (x + w) / side; i++) {
        let canvas = c;
        if (c && !one) {
          canvas = Object.assign(document.createElement("canvas"), { width: side, height: side });
          canvas.getContext("2d").drawImage(c, x - i * side, y - j * side);
        }
        this.letPiece(map, `${i},${j}`);
        const piece = { i, j, canvas };
        map.pieces.set(`${i},${j}`, piece);
        this.piecesMade = (this.piecesMade || 0) + 1;
        this.layPiece(piece);
      }
    }
    if (c && !one) c.width = c.height = 0;
    this.trim(map);
  }

  /** Only so many are kept: the ones farthest from what is looked at go. */
  trim(map) {
    const held = [...map.pieces].filter(([, piece]) => piece.canvas);
    if (held.length <= PIECES_MOST) return;
    const { t, canvas } = this.kept;
    const far = ([, { i, j }]) => Math.hypot((i + 0.5) * map.side + t.e - canvas.width / 2, (j + 0.5) * map.side + t.f - canvas.height / 2);
    held.sort((a, b) => far(b) - far(a));
    for (const [id] of held.slice(0, held.length - PIECES_MOST)) this.letPiece(map, id);
  }

  /** Before the picture moves on: what is sharp on it and seen whole, and was let go since (a line was drawn there), is a piece again. */
  cutOut(pic, map) {
    const { side } = map;
    for (const id of pic.laid) {
      if (map.pieces.has(id)) continue;
      const [i, j] = id.split(",").map(Number);
      const at = pieceSeen([i, j], pic.t.e, pic.t.f, pic.canvas.width, pic.canvas.height, side);
      if (!at || at[2] !== side || at[3] !== side) continue;
      const canvas = Object.assign(document.createElement("canvas"), { width: side, height: side });
      canvas.getContext("2d").drawImage(pic.canvas, -at[0], -at[1]);
      map.pieces.set(id, { i, j, canvas });
    }
  }

  /** What lies in this box (stroke units) of the screen's picture is to be made again, with what a 문지르기 there carries on. */
  roughen(pic, box, rubs) {
    const side = pieceSide();
    const [x0, y0, x1, y1] = box ? takenIn(box, rubs) : [-Infinity, -Infinity, Infinity, Infinity];
    const { a, d } = pic.t;
    for (const id of [...pic.laid]) {
      const [i, j] = id.split(",").map(Number);
      if (i * side < x1 * a && (i + 1) * side > x0 * a && j * side < y1 * d && (j + 1) * side > y0 * d) pic.laid.delete(id);
    }
    pic.sharp = false;
  }

  /**
   * The canvas as it is, moved to where its lines are now (the board at t, in dots; `face`: what is on it), and
   * the small picture of the whole board where it does not reach. Null: back in its place, over the whole board.
   */
  slide(t, face = null, ratio = 1) {
    const c = this.canvas;
    if (!t) {
      if (!this.slid) return;
      this.slid = false;
      c.style.transform = "";
      if (this.underShow) this.underShow.style.visibility = "hidden";
      return;
    }
    this.slid = true;
    const m = t.multiply(face.t.inverse());
    c.style.transform = `matrix(${m.a}, ${m.b}, ${m.c}, ${m.d}, ${m.e / ratio}, ${m.f / ratio})`;
    const show = this.dress(face);
    if (!show) {
      if (this.underShow) this.underShow.style.visibility = "hidden";
      return;
    }
    const under = this.under;
    const v = t.multiply(under.t.inverse());
    show.style.transform = `matrix(${v.a / ratio}, ${v.b / ratio}, ${v.c / ratio}, ${v.d / ratio}, ${v.e / ratio}, ${v.f / ratio})`;
    show.style.visibility = "";
  }

  /**
   * The small picture of the whole board made ready to slide with the canvas: without the part the canvas itself
   * covers (a see-through marker laid twice would be darker there). Its canvas, or null when there is none.
   */
  dress(face) {
    const c = this.canvas;
    const under = face.kept && this.under?.doc === face.kept.doc ? this.under : null;
    if (!under) return null;
    let show = this.underShow;
    if (!show) {
      show = this.underShow = h("canvas", { class: "ink-under", "aria-hidden": "true" });
      show.style.visibility = "hidden";
      c.before(show);
    }
    const stamp = `${face.key}|${under.version}|${under.ids.length}`;
    if (show.stamp === stamp && show.of === under) return show;
    show.stamp = stamp;
    show.of = under;
    show.width = under.canvas.width;
    show.height = under.canvas.height;
    show.style.width = show.width + "px";
    show.style.height = show.height + "px";
    const g = show.getContext("2d");
    g.drawImage(under.canvas, 0, 0);
    const u = under.t.multiply(face.t.inverse());
    const a = u.transformPoint({ x: 0, y: 0 });
    const b = u.transformPoint({ x: c.width, y: c.height });
    const x = Math.ceil(a.x);
    const y = Math.ceil(a.y);
    if (b.x > x && b.y > y) g.clearRect(x, y, Math.floor(b.x) - x, Math.floor(b.y) - y);
    return show;
  }

  /** Done ahead, once everything rests, so the first step of the next push has nothing to do. */
  dressSoon() {
    clearTimeout(this.dressTimer);
    this.dressTimer = setTimeout(() => {
      if (!this.gone && this.face?.sharp && this.face.only && !this.job && !this.underJob && !this.slid) this.dress(this.face);
    }, 60);
  }

  /**
   * While the 올가미's lines are carried by a finger: the picture without them (once), and a picture of just them
   * laid over it where the finger has them. (Every line of the board used to be painted again at each step.)
   */
  carriedPicture(t, scene, ink, shift, w, hgt) {
    const at = [w, hgt, currentTheme(), t.a, t.b, t.c, t.d, t.e, t.f, ink.version].join("|");
    let carry = this.carry;
    if (!carry || carry.ids !== shift.ids || carry.at !== at || carry.doc !== ink) {
      if (this.kept?.laid && this.kept.doc === ink && this.kept.version === ink.version && sameZoom(this.kept.t, t) && this.kept.theme === currentTheme()) this.cutOut(this.kept, this.mapFor(ink, ink.strokes(), t));
      this.stands = false;
      const paper = () => { const c = document.createElement("canvas"); c.width = w; c.height = hgt; const g = c.getContext("2d"); return [c, g]; };
      const strokes = ink.strokes();
      const [rest, rg] = paper();
      const [load, lg] = paper();
      const kept = this.kept;
      const near = unitsShown(t, w, hgt);
      let box = null;
      lg.setTransform(t);
      for (const s of strokes) {
        if (!shift.ids.has(s.id)) continue;
        box = boxAround(box, boxOf(s));
        this.paintOne(lg, s);
      }
      if (kept?.doc === ink && !kept.stale && kept.ids && kept.version === ink.version && kept.t && [t.a, t.b, t.c, t.d, t.e, t.f].join() === [kept.t.a, kept.t.b, kept.t.c, kept.t.d, kept.t.e, kept.t.f].join() && kept.canvas.width === w && kept.canvas.height === hgt && box) {
        // From the picture there is: only where they lay is painted again, without them.
        const a = t.transformPoint({ x: box[0], y: box[1] });
        const b = t.transformPoint({ x: box[2], y: box[3] });
        const x0 = Math.floor(a.x) - 2;
        const y0 = Math.floor(a.y) - 2;
        const x1 = Math.ceil(b.x) + 2;
        const y1 = Math.ceil(b.y) + 2;
        rg.drawImage(kept.canvas, 0, 0);
        rg.beginPath();
        rg.rect(x0, y0, x1 - x0, y1 - y0);
        rg.clip();
        rg.clearRect(x0, y0, x1 - x0, y1 - y0);
        rg.setTransform(t);
        for (const s of strokes) if (!shift.ids.has(s.id) && boxesMeet(boxOf(s), box)) this.paintOne(rg, s);
      } else {
        rg.setTransform(t);
        for (const s of strokes) if (!shift.ids.has(s.id) && boxesMeet(boxOf(s), near)) this.paintOne(rg, s);
      }
      carry = this.carry = { ids: shift.ids, at, doc: ink, rest, load, shown: paper()[0] };
    }
    const g = carry.shown.getContext("2d");
    g.clearRect(0, 0, w, hgt);
    g.drawImage(carry.rest, 0, 0);
    // Made larger or turned in hand (core/hold.js): the picture of it, pulled the same way; put down it is drawn sharp again.
    const ax = (shift.ax || 0) * t.a + t.e;
    const ay = (shift.ay || 0) * t.d + t.f;
    g.save();
    g.translate(ax + (shift.dx || 0) * t.a, ay + (shift.dy || 0) * t.d);
    if (shift.r) g.rotate((shift.r * Math.PI) / 180);
    g.scale(shift.k || 1, shift.k || 1);
    g.drawImage(carry.load, -ax, -ay);
    g.restore();
    // It is the picture until the screen's is made again with the lines where they were put down.
    this.kept = { key: "carried", scene, version: ink.version, canvas: carry.shown, doc: ink, theme: currentTheme(), t, ids: null, stale: true, turn: 0 };
    return true;
  }

  /**
   * Brings a picture (of any view) up to the lines there are: lines added on top are painted on (as many as
   * the time allows: "more" when some are left); where lines went or came between others (an undo, an
   * erase, a friend's), only that part is cleared and painted again. "stale" when it is to be made again: that part was
   * large and its lines went on plain for now, or (`off`) it could not be brought up at all, a line having come beyond
   * what the picture holds (`within`) or a 문지르기 standing in the way; lines new on top still go onto it
   * then (a line just drawn never blinks out). "done" when it is as the lines are.
   */
  bringUp(pic, ink, strokes, budget, within = null) {
    if (pic.version === ink.version) return pic.stale ? "stale" : "done";
    if (!pic.ids) return "stale";
    pic.turn = (pic.turn || 0) + 1; // it is about to change: what shows it is painted again
    const g = pic.canvas.getContext("2d");
    if (!pic.off && stillBegins(strokes, pic.ids)) {
      if (within) for (let i = pic.ids.length; i < strokes.length; i++) if (!boxWithin(boxOf(strokes[i]), within)) pic.off = true;
      if (!pic.off) {
        const end = performance.now() + budget;
        g.save();
        g.setTransform(pic.t);
        while (pic.ids.length < strokes.length) {
          const s = strokes[pic.ids.length];
          pic.ids.push(s.id);
          this.lineOn(pic, g, s);
          // (문지르기 over a picture not all made yet took from what was still coarse.)
          if (pic.laid && !pic.sharp && brushOf(s) === "smudge") this.roughen(pic, boxOf(s), strokes.filter((o) => brushOf(o) === "smudge").map(boxOf));
          if (performance.now() > end) break;
        }
        g.restore();
        if (pic.ids.length < strokes.length) return "more";
        pic.version = ink.version;
        return pic.stale ? "stale" : "done";
      }
    }
    const patched = !pic.off && this.patch(pic, ink, strokes, within);
    if (patched === "plain" && pic.laid) this.roughen(pic, pic.patched, []);
    else if (patched === "plain" && !pic.plain) pic.stale = true;
    if (patched) {
      pic.ids = strokes.map((s) => s.id);
      pic.version = ink.version;
      return pic.stale ? "stale" : "done";
    }
    // The screen's picture: the pieces where that was, with what is carried on from there, are made again.
    if (pic.laid) {
      const rubs = strokes.filter((s) => brushOf(s) === "smudge").map(boxOf);
      for (const [box] of changesOf(pic.ids, strokes, ink).boxes) this.roughen(pic, box, rubs);
    } else pic.stale = pic.off = true;
    const had = new Set(pic.ids);
    let k = strokes.length;
    while (k > 0 && !had.has(strokes[k - 1].id)) k--;
    if (k < strokes.length) {
      g.save();
      g.setTransform(pic.t);
      for (let i = k; i < strokes.length; i++) {
        this.lineOn(pic, g, strokes[i]);
        pic.ids.push(strokes[i].id);
      }
      g.restore();
    }
    pic.version = ink.version;
    if (!pic.laid) return "stale";
    pic.ids = strokes.map((s) => s.id);
    return "done";
  }

  /**
   * Where lines went or came between the others (an undo, an erase, a friend's), the box round them is
   * cleared and the lines that reach it painted again, in order: "fine", or "plain" when that part is too big a
   * share of the picture to be made finely at once (a great many lines erased used to stay in sight, and were carried along
   * as the board moved, until the whole picture was made again). Null when a line came beyond `within`, or a 문지르기 is
   * among them (it takes from what was painted before it, and drawn again in a part it would take from more).
   */
  patch(pic, ink, strokes, within) {
    const had = new Set(pic.ids);
    const has = new Set();
    let box = null;
    for (const s of strokes) {
      has.add(s.id);
      if (had.has(s.id)) continue;
      if (within && !boxWithin(boxOf(s), within)) return null;
      box = boxAround(box, boxOf(s));
    }
    for (const id of pic.ids) {
      if (has.has(id)) continue;
      const gone = ink.get(id);
      if (!gone) return null;
      box = boxAround(box, boxOf(gone));
    }
    if (!box) return "fine";
    pic.patched = box;
    // That box in the picture's pixels (a little more for the soft edges).
    const a = pic.t.transformPoint({ x: box[0], y: box[1] });
    const b = pic.t.transformPoint({ x: box[2], y: box[3] });
    const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x)) - 2);
    const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y)) - 2);
    const x1 = Math.min(pic.canvas.width, Math.ceil(Math.max(a.x, b.x)) + 2);
    const y1 = Math.min(pic.canvas.height, Math.ceil(Math.max(a.y, b.y)) + 2);
    if (x1 <= x0 || y1 <= y0) return "fine";
    const near = strokes.filter((s) => boxesMeet(boxOf(s), box));
    if (near.some((s) => brushOf(s) === "smudge")) return null;
    const plain = pic.plain || (x1 - x0) * (y1 - y0) > PATCH_SHARE * pic.canvas.width * pic.canvas.height;
    const g = pic.canvas.getContext("2d");
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.beginPath();
    g.rect(x0, y0, x1 - x0, y1 - y0);
    g.clip();
    g.clearRect(x0, y0, x1 - x0, y1 - y0);
    g.setTransform(pic.t);
    for (const s of near) this.lineOn(pic, g, s, plain);
    g.restore();
    return plain ? "plain" : "fine";
  }

  /** A picture to be made of these lines, with the lines worked out so far (kept from one picture to the next). */
  making(what) {
    const theme = currentTheme();
    if (this.worked?.theme !== theme || this.worked.doc !== what.doc) this.worked = { theme, doc: what.doc, lines: new Map(), size: 0 };
    const kept = this.worked;
    // Lines that are gone let what was worked out of them go, now and then.
    if (kept.lines.size > 1.5 * what.doc.strokes().length + 50) {
      const now = new Set(what.doc.strokes().map((s) => s.pts));
      for (const [pts, line] of kept.lines) if (!now.has(pts)) { kept.lines.delete(pts); kept.size -= line.size; }
    }
    return new Making({
      ...what,
      worked: kept.lines,
      paint: (g, s, part) => this.paintOne(g, s, part),
      work: (s) => {
        // (A very full board keeps only so much of it: the rest is worked out again each time.)
        if (kept.size > WORKED_MOST) return;
        const line = workOut(s.pts, this.fixedInk ? fixedInk(s.c) : s.c, widthOf(s), brushOf(s), !!s.q, opacityOf(s));
        if (!line) return;
        line.size = line.plan ? line.plan.shown.length * 100 : line.poly.length * 8 + (line.seg?.length || 0) * 4;
        kept.size += line.size;
        kept.lines.set(s.pts, line);
      },
    });
  }

  /** The pieces in sight, on by one or so. True when all of them are made and laid. */
  runJob(budget) {
    if (!this.job.step(budget)) return false;
    this.job = null;
    this.kept.sharp = true;
    this.fillSrc = null;
    return true;
  }

  /** How long a frame may go on making: longer when nothing is under way. */
  slice() {
    return this.live || performance.now() - (this.movedAt || 0) < CALM_MS ? SLICE_MS : CALM_SLICE_MS;
  }

  /**
   * The small picture of every line on the board: there before anything else, and never of lines that are no more. Plain lines
   * when there is none yet, or when too much changed for the one there is (a great many erased, one drawn beyond it);
   * the brushes' own once the screen's picture is made (underSoon). It used to be made last of all and only at rest, and
   * whoever made the board wide before that saw the cards on an empty board (the owner, 1 January: "막 축소해서 보면..
   * 로딩이 안되어있는게 너무 많아").
   */
  allFirst(ink, strokes, t) {
    if (!strokes.length) {
      this.under = null;
      this.underJob = null;
      return;
    }
    const theme = currentTheme();
    const budget = this.urgent ? Infinity : SLICE_MS;
    const under = this.under?.doc === ink && this.under.theme === theme ? this.under : null;
    let state = under && this.bringUp(under, ink, strokes, budget, under.box);
    if (!under || under.off) {
      const { box, scale, most, w, h: hgt, t: at } = this.underPlace(strokes, t);
      this.under = this.plainPicture({ doc: ink, theme, box, scale, most, t: at }, w, hgt);
      state = this.bringUp(this.under, ink, strokes, budget);
    }
    if (state === "more") this.workSoon();
  }

  /** The small picture in the brushes' own marks (in pieces, after the screen's), and finer when the board is looked at much closer than it was made for. */
  underSoon(ink, strokes, t) {
    const under = this.under;
    if (!under) return;
    const looking = Math.max(Math.abs(t.a), Math.abs(t.d));
    if (!under.plain && !under.stale && !(looking > under.scale * 3 && under.scale < under.most * 0.7)) return;
    const theme = currentTheme();
    if (this.underJob && this.underJob.doc === ink && this.underJob.theme === theme) return this.workSoon();
    const { box, scale, most, w, h: hgt, t: at } = this.underPlace(strokes, t);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = hgt;
    // (문지르기 carries colour along from wherever its line began: with one, the small picture is made in one piece.)
    const pieces = strokes.some((s) => brushOf(s) === "smudge") ? [[0, 0, w, hgt]] : cutPieces([[0, 0, w, hgt]], pieceSide(), [w / 2, hgt / 2]);
    const lay = (c, [x, y]) => {
      if (!c) return;
      canvas.getContext("2d").drawImage(c, x, y);
      c.width = c.height = 0;
    };
    this.underJob = this.making({ doc: ink, t: at, next: () => pieces.shift() || null, lay, more: { theme, box, scale, most, canvas } });
    this.workSoon();
  }

  /** Where the small picture stands and how fine it is: { box (stroke units), scale, most, w, h, t }. */
  underPlace(strokes, t) {
    // All the lines, and room around them for more to come.
    let box = null;
    for (const s of strokes) box = boxAround(box, boxOf(s));
    const padX = (box[2] - box[0]) * 0.25 + 2000;
    const padY = (box[3] - box[1]) * 0.25 + 2000;
    box = [box[0] - padX, box[1] - padY, box[2] + padX, box[3] + padY];
    const bw = box[2] - box[0];
    const bh = box[3] - box[1];
    const most = Math.min(Math.sqrt(UNDER_PIXELS / (bw * bh)), UNDER_SIDE / bw, UNDER_SIDE / bh);
    const scale = Math.min(most, Math.max(Math.abs(t.a), Math.abs(t.d)) || most);
    return { box, scale, most, w: Math.max(1, Math.ceil(bw * scale)), h: Math.max(1, Math.ceil(bh * scale)), t: new DOMMatrix([scale, 0, 0, scale, -box[0] * scale, -box[1] * scale]) };
  }

  /** A piece more of the small picture being made; when all are in, it is the one shown. */
  runUnder(budget) {
    const job = this.underJob;
    if (!job.step(budget)) return false;
    this.under = { doc: job.doc, theme: job.theme, box: job.box, scale: job.scale, most: job.most, canvas: job.canvas, t: job.t, ids: job.ids, version: job.version };
    this.underJob = null;
    return true;
  }

  /** The next piece of what is being made, in the next frame. Nothing is made while the board moves. */
  workSoon() {
    if (this.working) return;
    this.working = requestAnimationFrame(() => {
      this.working = 0;
      if (this.gone) return;
      const ink = this.ink();
      if (this.kept?.doc === ink && this.kept.ids && this.kept.version !== ink.version) return void this.render();
      // (What shows all there is goes before what shows it finer.)
      if (this.under?.doc === ink && this.under.version !== ink.version) return void this.render();
      if (!this.stands) return;
      if (this.job) {
        if (this.job.doc !== ink) this.job = null;
        else if (this.runJob(this.slice())) return void this.render();
        else return this.workSoon();
      }
      if (this.underJob) {
        if (this.underJob.doc !== ink) this.underJob = null;
        else if (!this.runUnder(this.slice())) return this.workSoon();
        else this.dressSoon();
      }
      this.goAhead(ink);
    });
  }

  /** With nothing else to do, the pieces just past the screen's edges: pushed along, they are there already. */
  goAhead(ink) {
    const map = this.map;
    if (!map || map.version !== ink.version || !this.kept?.sharp || this.live || this.share?.lines()?.length) return void (this.ahead = null);
    const next = () => {
      if (this.map !== map || [...map.pieces.values()].filter((p) => p.canvas).length >= PIECES_MOST) return null;
      const p = this.inSight(1).find((q) => !map.pieces.has(String(q)) && !(this.kept.laid.has(String(q)) && this.seen(q)?.slice(2).every((v) => v === map.side)));
      return p ? this.boxFor(p) : null;
    };
    if (!this.ahead) {
      if (!next()) return;
      const wait = (this.movedAt || 0) + AHEAD_MS - performance.now();
      if (wait > 0) {
        this.aheadTimer ||= setTimeout(() => {
          this.aheadTimer = 0;
          this.workSoon();
        }, wait + 2);
        return;
      }
      this.ahead = this.making({ doc: ink, t: map.t, next, lay: (c, box) => this.pieceMade(map, c, box) });
    }
    if (this.ahead.step(SLICE_MS)) this.ahead = null;
    else this.workSoon();
  }

  /**
   * While the screen's picture is not made yet: the picture there was, moved to where its lines are now,
   * and the small picture of the whole board where that does not reach.
   */
  paintMoved(g, t, ink) {
    const kept = this.kept?.doc === ink ? this.kept : null;
    const under = this.under?.doc === ink ? this.under : null;
    g.save();
    if (under) {
      g.save();
      if (kept) {
        const m = moveFrom(kept.t, t);
        const cw = kept.canvas.width;
        const ch = kept.canvas.height;
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.beginPath();
        g.rect(0, 0, g.canvas.width, g.canvas.height);
        [[0, 0], [cw, 0], [cw, ch], [0, ch]].forEach(([x, y], i) => {
          const p = m.transformPoint({ x, y });
          if (i) g.lineTo(p.x, p.y);
          else g.moveTo(p.x, p.y);
        });
        g.closePath();
        g.clip("evenodd");
      }
      g.setTransform(t.multiply(under.t.inverse()));
      g.drawImage(under.canvas, 0, 0);
      g.restore();
    }
    if (kept) {
      g.setTransform(moveFrom(kept.t, t));
      g.drawImage(kept.canvas, 0, 0);
    }
    g.restore();
  }

  /** Whether nothing is being made or about to be (the screen shows the lines as they are, sharp). */
  resting() {
    return !this.job && !this.underJob && !this.ahead && !this.aheadTimer && !this.restTimer && !this.slid && (!this.view || !this.kept || !!this.kept.sharp) && !this.under?.plain && !this.under?.stale;
  }

  /** The picture of the screen as it is now, made at once (a fill reads it; 문지르기 smudges it). */
  settleNow() {
    if (!this.view) {
      if (!this.kept) this.render();
      return;
    }
    this.urgent = true;
    try {
      this.render();
    } finally {
      this.urgent = false;
    }
  }

  paintRope(g, live) {
    const unit = this.unitsPerPx();
    g.save();
    g.globalAlpha = 0.45;
    g.strokeStyle = inkColor(this.color);
    g.lineWidth = 1.2 * unit;
    g.setLineDash([3 * unit, 3 * unit]);
    g.beginPath();
    g.moveTo(live.lazy.x, live.lazy.y);
    g.lineTo(live.hand[0], live.hand[1]);
    g.stroke();
    g.setLineDash([]);
    g.globalAlpha = 0.3;
    g.beginPath();
    g.arc(live.hand[0], live.hand[1], live.lazy.radius, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }

  /** A pointer's light: a neon trail in the person's colour, each part fading as it ages. */
  paintLight(g, { pts, times, color }, now) {
    const n = Math.floor(pts.length / 3);
    if (!n) return false;
    const unit = this.unitsPerPx();
    const ratio = window.devicePixelRatio || 1;
    let alive = false;
    g.save();
    g.lineCap = "round";
    g.lineJoin = "round";
    // The trail goes in short runs, each one path (no bright dots where pieces would overlap),
    // fading with the age of its newest point.
    let first = 0;
    while (first < n && now - (times[first] || 0) > LIGHT_MS) first++;
    const RUN = 6;
    for (const pass of [0, 1]) {
      g.shadowColor = color;
      g.shadowBlur = pass ? 0 : 14 * ratio;
      g.strokeStyle = pass ? "rgba(255,255,255,0.92)" : color;
      for (let i = first; i < n; i += RUN) {
        const last = Math.min(n, i + RUN) - 1;
        const k = 1 - Math.min(1, (now - (times[last] || 0)) / LIGHT_MS);
        if (k <= 0) continue;
        alive = true;
        g.globalAlpha = pass ? k * k * 0.85 : k * k;
        g.lineWidth = (pass ? 1.6 : 5.5) * unit * (0.45 + 0.55 * k);
        g.beginPath();
        const from = Math.max(0, i - 1);
        g.moveTo(pts[from * 3], pts[from * 3 + 1]);
        for (let j = from + 1; j <= last; j++) g.lineTo(pts[j * 3], pts[j * 3 + 1]);
        if (last === from) g.lineTo(pts[from * 3] + 0.01, pts[from * 3 + 1]);
        g.stroke();
      }
    }
    g.restore();
    return alive;
  }

  /** Where each friend's pen is: a dot in their colour, their name beside it (kept screen-sized). */
  paintTips(g, tips) {
    const ratio = window.devicePixelRatio || 1;
    const t = g.getTransform();
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.font = `700 ${Math.round(11 * ratio)}px system-ui, sans-serif`;
    g.textBaseline = "middle";
    for (const tip of tips) {
      const n = tip.pts.length;
      const at = t.transformPoint(new DOMPoint(tip.pts[n - 3], tip.pts[n - 2]));
      g.globalAlpha = 1;
      g.fillStyle = tip.color;
      g.strokeStyle = "rgba(255,255,255,0.95)";
      g.lineWidth = 2 * ratio;
      g.beginPath();
      g.arc(at.x, at.y, 4.5 * ratio, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      if (!tip.name) continue;
      const w = g.measureText(tip.name).width + 12 * ratio;
      const hgt = 18 * ratio;
      const x = at.x + 9 * ratio;
      const y = at.y - hgt - 4 * ratio;
      g.fillStyle = tip.color;
      g.globalAlpha = 0.92;
      g.beginPath();
      g.roundRect?.(x, y, w, hgt, hgt / 2);
      g.fill();
      g.globalAlpha = 1;
      g.fillStyle = "#fff";
      g.fillText(tip.name, x + 6 * ratio, y + hgt / 2);
    }
    g.restore();
  }

  /**
   * 엑스레이 (the owner, 22 November: "흐려지는 거는 하지 마… 그 선이 UI 때문에 가려졌으면 그 선 근처
   * UI들을 조금 지워 줘… 게임에서 캐릭터가 나무에 가려지면 조금씩 보이는 것처럼"): nothing steps back
   * while a line is drawn (making every bar fade at each pen-down stuttered the line's start); only the
   * floating glass the pen comes near opens a soft round window around the pen, and closes behind it.
   * Where the glass stands is read once as the pen goes down.
   *
   * Wider (the owner, 26 and 27 November: "주변에 같은 색이 있다면 일정 부분이 거기도 약간 투명하게… 색이
   * 같거나 비슷한 게 테두리 쳐져 있다면 그 안에까지… 안까지 꽉 채워서 UI 안 보이게는 하지 말고 편한 정도…
   * 테두리의 선부터 중간 부분까지 그라데이션으로… 가운데가 좀 비어 있어야… 지금 칠하고 있는 것이 기준"): the
   * colour being painted now is the measure. Its lines round the pen show through the glass over them a
   * little; where its lines close round something (drawn now or before, or the two joined), the inside
   * shows through most by the line and less inward, nothing in the middle of a wide shape. Each spot
   * comes in and goes out on its own, softly (as the owner liked it).
   */
  xrayStart(x, y) {
    const room = this.host.closest(".room");
    const parts = room ? [...room.querySelectorAll(XRAY_PARTS)] : [];
    // What still shows from the line before (a quick next line) goes out from where it is, not at once.
    const before = new Map((this.xr || []).map((p) => [p.el, p]));
    // The glass itself, not a box that only holds glass (one window, never two over each other).
    this.xr = parts.filter((el) => !parts.some((o) => o !== el && el.contains(o)))
      .map((el) => ({ el, r: el.getBoundingClientRect(), on: false, mapped: !!before.get(el)?.mapped })).filter((p) => p.r.width > 0 && p.r.height > 0);
    for (const [el, p] of before) {
      if (p.mapped && !this.xr.some((q) => q.el === el)) unmapGlass(el);
    }
    this.xrAt = null;
    // The pen's own window always; the wider see-through only with a brush (not the erasers, 채우기 or the 올가미).
    this.xrWide = this.tool === "pen" && this.brush !== "fill";
    this.xrLookAt = 0;
    this.xrUp = false;
    this.xrSpots ||= new Map();
    for (const spot of this.xrSpots.values()) spot.to = 0;
    this.xrayAt(x, y);
  }

  xrayAt(x, y) {
    if (!this.xr?.length) return;
    if (this.xrAt && Math.abs(this.xrAt[0] - x) + Math.abs(this.xrAt[1] - y) < 2) return;
    this.xrAt = [x, y];
    for (const p of this.xr) {
      const r = p.r;
      const near = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)) < XRAY_NEAR;
      if (near) {
        p.el.style.setProperty("--xr-x", Math.round(x - r.left) + "px");
        p.el.style.setProperty("--xr-y", Math.round(y - r.top) + "px");
      }
      if (near !== p.on) {
        p.on = near;
        p.el.classList.toggle("xray", near);
      }
    }
    if (!this.xrWide || this.live?.moving) return;
    // Only with a bar within reach of the pen is there anything to show through: elsewhere no look is
    // made, for a look reads the picture back from the graphics chip, and on a tablet each one held the
    // line being drawn (the owner, 11 December: "애플 펜슬로… 자꾸 끊겨").
    if (!this.xr.some(({ r }) => x > r.left - XRAY_REACH && x < r.right + XRAY_REACH && y > r.top - XRAY_REACH && y < r.bottom + XRAY_REACH)) {
      clearTimeout(this.xrLookTimer);
      let showing = false;
      for (const spot of this.xrSpots?.values() || []) if (spot.to) { spot.to = 0; showing = true; }
      if (showing) this.xrayRun();
      return;
    }
    // A look many times a second, and one more just after the pen stops (a line closed and held still).
    // A screen where a look takes long looks less often, so the line being drawn never waits for it.
    clearTimeout(this.xrLookTimer);
    const wait = Math.max(XRAY_LOOK, (this.xrCost || 0) * 8) - (performance.now() - this.xrLookAt);
    if (wait <= 0) this.xrayLook(x, y);
    else this.xrLookTimer = setTimeout(() => this.xr && !this.xrUp && this.xrayLook(x, y), wait);
  }

  /** What lies round the pen now, as how much each spot shows through (xrayCells); the spots go there softly. */
  xrayLook(x, y) {
    const t0 = (this.xrLookAt = performance.now());
    const cells = this.xrayCells(x, y);
    const took = performance.now() - t0;
    this.xrCost = this.xrCost ? this.xrCost * 0.7 + took * 0.3 : took;
    for (const [key, cell] of cells) {
      const was = this.xrSpots.get(key);
      if (was) was.to = cell.to;
      else this.xrSpots.set(key, { ...cell, k: 0 });
    }
    for (const [key, spot] of this.xrSpots) if (!cells.has(key)) spot.to = 0;
    this.xrayRun();
  }

  /** Brings what shows through in and out, painting it a few times a second until it settles. */
  xrayRun() {
    if (this.xrFrame) return;
    let last = performance.now();
    let painted = 0;
    const step = (now) => {
      this.xrFrame = 0;
      if (!this.xr) return;
      const dt = Math.min(64, now - last);
      last = now;
      let moving = false;
      for (const [key, spot] of this.xrSpots) {
        const to = this.xrUp ? 0 : spot.to;
        if (spot.k !== to) {
          spot.k = to > spot.k ? Math.min(to, spot.k + dt / XRAY_IN) : Math.max(to, spot.k - dt / XRAY_OUT);
          moving = true;
        }
        if (spot.k <= 0 && to <= 0) this.xrSpots.delete(key);
      }
      if (!moving || now - painted >= XRAY_PAINT) {
        painted = now;
        this.xrayPaint();
      }
      if (moving) this.xrFrame = requestAnimationFrame(step);
      else if (this.xrUp) this.xrayClear();
    };
    this.xrFrame = requestAnimationFrame(step);
  }

  /**
   * Each glass with something under it gets a mask of its own: one pixel a spot, laid over it and
   * smoothed by the browser (so the edges are soft), see-through as much as its spot shows through.
   */
  xrayPaint() {
    const cell = XRAY_CELL;
    for (const p of this.xr || []) {
      const r = p.r;
      const c0 = Math.floor(r.left / cell);
      const r0 = Math.floor(r.top / cell);
      const cols = Math.ceil(r.right / cell) - c0;
      const rows = Math.ceil(r.bottom / cell) - r0;
      let any = false;
      const alpha = new Uint8ClampedArray(cols * rows * 4);
      for (let i = 3; i < alpha.length; i += 4) alpha[i] = 255;
      for (const spot of this.xrSpots.values()) {
        if (spot.k <= 0.01) continue;
        const ci = spot.i - c0;
        const cj = spot.j - r0;
        if (ci < 0 || cj < 0 || ci >= cols || cj >= rows) continue;
        alpha[(cj * cols + ci) * 4 + 3] = Math.round(255 * (1 - spot.k));
        any = true;
      }
      if (!any) {
        p.next = null;
        if (p.mapped) { p.mapped = false; unmapGlass(p.el); }
        continue;
      }
      const cv = (this.xrCanvas ||= document.createElement("canvas"));
      cv.width = cols;
      cv.height = rows;
      cv.getContext("2d").putImageData(new ImageData(alpha, cols, rows), 0, 0);
      // The new mask is read first and only then put on; the one before stays till then (the owner, 28
      // November: "깜빡임": a mask picture not yet read counts as see-through, so the whole glass went for a
      // moment each time it changed).
      const url = cv.toDataURL();
      const size = `${cols * cell}px ${rows * cell}px`;
      const pos = `${c0 * cell - r.left}px ${r0 * cell - r.top}px`;
      const el = p.el;
      p.next = url;
      const img = new Image();
      img.src = url;
      img.decode().catch(() => {}).then(() => {
        if (p.next !== url || !this.xr?.includes(p)) return;
        el.style.setProperty("--xr-map", `url(${url})`);
        el.style.setProperty("--xr-size", size);
        el.style.setProperty("--xr-pos", pos);
        if (!p.mapped) { p.mapped = true; el.classList.add("xray-map"); }
      });
    }
  }

  /**
   * How much each spot round the pen shows through (spots of XRAY_CELL px on a grid fixed to the
   * screen, so a spot keeps its name from one look to the next). The colour being painted now is the
   * measure: a spot holding it (or one a little different: "비슷한 류의 아주 조금 차이 나는 거") is a line.
   * Lines near the pen show through by half. Lines that close round something (a gap of a spot or so
   * still closes) show their inside: most at the line itself, less inward, none past XRAY_BAND spots
   * (the middle of a wide shape keeps the glass). The line round an inside that shows is that inside's
   * brightest edge, near the pen or not (the owner, 3 December: "뒤에 거를 비춰 주는 게 아니라 오히려 안
   * 비춰 주고 옆에 거를 비추어 준다": the inside by a line far from the pen showed, the line itself stayed
   * under the glass). Map key → { i, j, to }.
   */
  xrayCells(x, y) {
    const cells = new Map();
    const c = this.canvas;
    const rect = c.getBoundingClientRect();
    if (!rect.width || !rect.height || !c.width) return cells;
    const cell = XRAY_CELL;
    const fine = XRAY_FINE;
    const half = Math.ceil(XRAY_REACH / cell);
    const i0 = Math.floor(x / cell) - half;
    const j0 = Math.floor(y / cell) - half;
    const n = 2 * half + 1;
    const N = n * fine;
    let data;
    try {
      data = this.xrayProbe(c, rect, i0 * cell, j0 * cell, n * cell, N);
    } catch {
      return cells;
    }
    // The colour being painted now is the measure (the owner, 27 November: "지금 칠하고 있는 것이 기준").
    const css = inkColor(this.live?.style?.color ?? this.color, this.fixedInk);
    const want = (this.xrRgb ||= {})[css] ||= rgbOf(css);
    const line = new Uint8Array(n * n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        let hit = false;
        for (let v = 0; v < fine && !hit; v++) {
          for (let u = 0; u < fine && !hit; u++) {
            const at = ((j * fine + v) * N + i * fine + u) * 4;
            hit = data[at + 3] >= XRAY_ALPHA && Math.hypot(data[at] - want[0], data[at + 1] - want[1], data[at + 2] - want[2]) <= 72;
          }
        }
        line[j * n + i] = hit ? 1 : 0;
      }
    }
    const { inside, depth, edge } = enclosedSpots(line, n);
    const near = XRAY_WIDE / cell;
    const px = x / cell - i0 - 0.5;
    const py = y / cell - j0 - 0.5;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        let to = 0;
        if (inside[k]) to = XRAY_INSIDE * Math.max(0, 1 - (depth[k] - 1) / XRAY_BAND);
        else if (edge[k]) to = XRAY_INSIDE;
        if (line[k] && Math.hypot(i - px, j - py) <= near) to = Math.max(to, XRAY_LINE);
        if (to > 0.01) cells.set(i0 + i + "," + (j0 + j), { i: i0 + i, j: j0 + j, to });
      }
    }
    return cells;
  }

  /**
   * The window round the pen (left, top, span: CSS px of the screen) as N × N pixels, each the average of
   * what it stands for: halved and halved again on the way down, never more than two to one, so no pixel
   * is skipped and a thin line or a grainy brush still tints its probe pixels (the owner, 3 December,
   * "이상하게 끊겨": one pixel looked at in 36 on a phone's screen missed a third of a line and more of a
   * thin one). RGBA data.
   */
  xrayProbe(c, rect, left, top, span, N) {
    let src = c;
    let x0 = (left - rect.left) * (c.width / rect.width);
    let y0 = (top - rect.top) * (c.height / rect.height);
    let w = span * (c.width / rect.width);
    let hgt = span * (c.height / rect.height);
    const steps = (this.xrSteps ||= []);
    for (let k = 0; w > 2 * N || hgt > 2 * N; k++) {
      const W = Math.ceil(w / 2);
      const H = Math.ceil(hgt / 2);
      const cv = (steps[k] ||= document.createElement("canvas"));
      if (cv.width !== W || cv.height !== H) {
        cv.width = W;
        cv.height = H;
      }
      const g = cv.getContext("2d");
      g.clearRect(0, 0, W, H);
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = "low";
      g.drawImage(src, x0, y0, w, hgt, 0, 0, W, H);
      src = cv;
      x0 = 0;
      y0 = 0;
      w = W;
      hgt = H;
    }
    const probe = (this.xrProbe ||= document.createElement("canvas"));
    if (probe.width !== N || probe.height !== N) {
      probe.width = N;
      probe.height = N;
    }
    const g = probe.getContext("2d", { willReadFrequently: true });
    g.clearRect(0, 0, N, N);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "low";
    g.drawImage(src, x0, y0, w, hgt, 0, 0, N, N);
    return g.getImageData(0, 0, N, N).data;
  }

  /** Pen up: the pen's own window closes at once (as before); what showed through goes out gently. */
  xrayEnd() {
    clearTimeout(this.xrLookTimer);
    if (!this.xr) return;
    for (const p of this.xr) if (p.on) { p.on = false; p.el.classList.remove("xray"); }
    this.xrUp = true;
    if (this.xrSpots?.size) this.xrayRun();
    else this.xrayClear();
  }

  xrayClear() {
    clearTimeout(this.xrLookTimer);
    cancelAnimationFrame(this.xrFrame || 0);
    this.xrFrame = 0;
    for (const p of this.xr || []) {
      if (p.on) p.el.classList.remove("xray");
      if (p.mapped) unmapGlass(p.el);
    }
    this.xr = null;
    this.xrSpots = null;
  }

  /** One drawing per frame however many points came. */
  renderSoon() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  }

  /** The paper is at least as tall as its lowest drawing, and, while drawing, has room below. */
  grow() {
    let lowest = 0;
    for (const s of this.ink().strokes()) for (let i = 1; i < s.pts.length; i += 3) if (s.pts[i] > lowest) lowest = s.pts[i];
    if (this.live?.pts) for (let i = 1; i < this.live.pts.length; i += 3) if (this.live.pts[i] > lowest) lowest = this.live.pts[i];
    const rem = remPx();
    const want = Math.max(lowest > 0 ? (lowest / 100 + 1.5) * rem : 0, this.tool ? this.room() : 0);
    const next = want > 0 ? Math.ceil(want) + "px" : "";
    if (this.host.style.minHeight !== next) this.host.style.minHeight = next;
  }

  /**
   * A line being drawn (mine, or a friend's as it comes), as it will be kept. A dab brush (연필,
   * 크레용, 에어브러시) stamps hundreds of marks on a long line and was painted whole every frame,
   * slower the longer it got (the owner, 11 December: "브러쉬나 여러 가지를 먼저"); its settled marks
   * never change (settledMarks), so they are stamped once onto a picture held for that line (`slot`,
   * while its `owner` stays the same) and only the last few each frame. Stamping onto that picture and
   * laying it on is the same as stamping on the page: both source-over and source-atop (알파 잠금)
   * give the same however the marks are grouped. What the frame did: { marks, painted }.
   */
  paintGrowing(g, slot, owner, pts, color, px, brush, opacity, locked) {
    const room = this.helds.has(slot) || this.helds.size < MAX_HELD;
    if (!slot || !room || this.paintsWhole || brushLook(brush).kind !== "dabs" || brush === "erase") {
      this.paint(g, pts, color, px, brush, false, opacity, locked);
      return { marks: 0, painted: 0 };
    }
    const plan = dabPlan(pts, this.fixedInk ? fixedInk(color) : color, px, brush, opacity);
    let settled = settledMarks(plan.marks, pts.length / 3);
    // A crayon mark turns to the next one: it settles once the next has.
    if (plan.look.crayon) settled = Math.max(0, settled - 1);
    const t = g.getTransform();
    // (Pressure read or not changes every mark: a line whose pen began to press starts again.)
    const key = [g.canvas.width, g.canvas.height, t.a, t.b, t.c, t.d, t.e, t.f, plan.ink, px, brush, opacity, plan.real].join("|");
    let held = this.helds.get(slot);
    if (!held || held.owner !== owner || held.key !== key || held.done > settled) {
      const canvas = held?.canvas || document.createElement("canvas");
      // (Setting the size clears it, even the same size.)
      canvas.width = g.canvas.width;
      canvas.height = g.canvas.height;
      held = { owner, key, canvas, done: 0, paint: 0 };
      this.helds.set(slot, held);
    }
    held.paint = this.paints;
    let painted = 0;
    if (settled > held.done) {
      const hg = held.canvas.getContext("2d");
      if (hg) {
        hg.save();
        hg.setTransform(t);
        paintDabs(hg, plan, held.done, settled);
        hg.restore();
      }
      painted += settled - held.done;
      held.done = settled;
    }
    g.save();
    g.globalCompositeOperation = locked ? "source-atop" : "source-over";
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(held.canvas, 0, 0);
    g.setTransform(t);
    paintDabs(g, plan, held.done, plan.shown.length);
    g.restore();
    painted += plan.shown.length - held.done;
    return { marks: plan.shown.length, painted };
  }

  /** A held line's picture let go (every one, without a slot). */
  dropHeld(slot) {
    for (const [s, held] of this.helds) {
      if (slot !== undefined && s !== slot) continue;
      held.canvas.width = held.canvas.height = 0;
      this.helds.delete(s);
    }
  }

  paint(g, pts, color, px, brush, shaped = false, alpha = 1, inside = false, part = null) {
    paintStroke(g, pts, this.fixedInk ? fixedInk(color) : color, px, brush, shaped, alpha, inside, part);
  }

  destroy() {
    // What the 올가미 held lets go (its small menu goes with the room).
    if (this.selection) {
      this.selection = null;
      this.onLasso?.(null);
    }
    this.gone = true;
    this.ringOff();
    this.dropHeld();
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.working);
    clearTimeout(this.restTimer);
    clearTimeout(this.dressTimer);
    clearTimeout(this.aheadTimer);
    this.dropMap();
    this.underJob = null;
    this.resize.disconnect();
    this.share?.detach(this);
    this.canvas.remove();
    this.pad.remove();
    this.underShow?.remove();
  }
}

// 문지르기: at each step along the line the soft round patch just behind is lifted and laid down where
// the finger is now, part of the way (Krita's smearing smudge; libmypaint's smudge for the idea).
// The patch is blended in, see-through included, so colour is pulled into empty paper and empty
// paper thins the colour it is pulled over, as a finger in wet paint. It reads the picture as it
// stands under the line (only that layer), so the same strokes in the same order smudge the same on
// every screen.
// from/upto: the dabs to lay (a line still being drawn lays only its new ones each frame); it
// returns where it stopped.
// The most pixels one read of the picture holds: a run of dabs whose patches and places lie within it is
// blended as numbers at once (core/smudge.js), and the region written back once. Reading the picture
// after every dab, as the canvas way did, made a phone's tiled graphics chip finish the whole picture
// each time: seconds a line, and a whiteboard holding a few smudges never got its pictures made.
const SMUDGE_REGION = 700 * 700;
let smudgeHold = null;
let smudgeNums = new Float32Array(0);
const smudgeMasks = new Map();
function smudgeAlong(g, points, size, look, real, from = 1, upto = Infinity) {
  if (points.length < 2 || !g.canvas) return from;
  const t = g.getTransform();
  const scale = Math.hypot(t.a, t.b) || 1;
  const r = Math.max(2, Math.round((size / 2) * scale));
  const d = r * 2;
  const marks = dabs(points, { step: size * look.spacing });
  const end = Math.min(upto, marks.length);
  from = Math.max(1, from);
  if (end <= from) return from;
  let mask = smudgeMasks.get(r);
  if (!mask) {
    if (smudgeMasks.size > 8) smudgeMasks.clear();
    smudgeMasks.set(r, (mask = smudgeMask(r)));
  }
  smudgeHold ||= document.createElement("canvas");
  // Read often: held in plain memory, so reading it back costs nothing.
  const hg = smudgeHold.getContext("2d", { willReadFrequently: true });
  if (!hg) return from;
  const px = (m) => [Math.round(t.a * m.x + t.c * m.y + t.e - r), Math.round(t.b * m.x + t.d * m.y + t.f - r)];
  const W = g.canvas.width;
  const H = g.canvas.height;
  let [fx, fy] = px(marks[from - 1]);
  let i = from;
  while (i < end) {
    // A run of dabs: the patch under where the finger was and where it is now, all in one region.
    let x0 = fx, y0 = fy, x1 = fx + d, y1 = fy + d;
    const spots = [];
    while (i < end) {
      const [tx, ty] = px(marks[i]);
      const nx0 = Math.min(x0, tx), ny0 = Math.min(y0, ty), nx1 = Math.max(x1, tx + d), ny1 = Math.max(y1, ty + d);
      if (spots.length && (nx1 - nx0) * (ny1 - ny0) > SMUDGE_REGION) break;
      x0 = nx0; y0 = ny0; x1 = nx1; y1 = ny1;
      // Harder pressed, more of it.
      spots.push(fx, fy, tx, ty, look.alpha * (real ? 0.45 + 0.55 * marks[i].p : 0.85));
      fx = tx;
      fy = ty;
      i++;
    }
    // Only what is on the canvas is read and written (beyond it is empty paper: a dab wholly off it
    // changes nothing, as a board zoomed far in shows a little of a big smudge).
    const rx0 = Math.max(0, x0), ry0 = Math.max(0, y0);
    const rw = Math.min(W, x1) - rx0, rh = Math.min(H, y1) - ry0;
    if (rw <= 0 || rh <= 0) continue;
    if (smudgeHold.width < rw || smudgeHold.height < rh) {
      smudgeHold.width = Math.max(smudgeHold.width, rw);
      smudgeHold.height = Math.max(smudgeHold.height, rh);
    }
    hg.clearRect(0, 0, rw, rh);
    hg.drawImage(g.canvas, rx0, ry0, rw, rh, 0, 0, rw, rh);
    const img = hg.getImageData(0, 0, rw, rh);
    if (smudgeNums.length < rw * rh * 4) smudgeNums = new Float32Array(rw * rh * 4);
    const nums = smudgeNums.subarray(0, rw * rh * 4);
    premultiply(img.data, nums);
    for (let k = 0; k < spots.length; k += 5) {
      spots[k] -= rx0;
      spots[k + 1] -= ry0;
      spots[k + 2] -= rx0;
      spots[k + 3] -= ry0;
    }
    smudgeDabs(nums, rw, rh, mask, d, spots);
    unpremultiply(nums, img.data);
    hg.putImageData(img, 0, 0);
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
    g.clearRect(rx0, ry0, rw, rh);
    g.drawImage(smudgeHold, 0, 0, rw, rh, rx0, ry0, rw, rh);
    g.restore();
  }
  return end;
}

/** 문지르기 while it is being drawn: the picture smudged so far, kept, smudged further each frame. */
function wetPicture(live, kept, color, px, alpha = 1) {
  // The picture changes without its key when a line is painted onto it (a friend's): its version tells.
  const key = kept.key + "|" + kept.version;
  if (!live.wet || live.wet.key !== key) {
    const c = live.wet?.canvas || document.createElement("canvas");
    c.width = kept.canvas.width;
    c.height = kept.canvas.height;
    const wg = c.getContext("2d");
    wg.drawImage(kept.canvas, 0, 0);
    live.wet = { key, canvas: c, done: 1 };
  }
  const pts = thinPoints(live.pts);
  if (pts.length < 6) return live.wet.canvas;
  const base = brushLook("smudge");
  const look = alpha < 1 ? { ...base, alpha: base.alpha * alpha } : base;
  const size = (px || 4) * (100 / 16) * look.scale;
  const points = strokePoints(pts, { streamline: look.streamline });
  // Only up to the line's last settled point: its very end still moves as the hand goes on.
  const settled = points.length > 2 ? Math.floor(points[points.length - 2].run / Math.max(1, size * look.spacing)) + 1 : 1;
  const wg = live.wet.canvas.getContext("2d");
  wg.setTransform(kept.t);
  live.wet.done = smudgeAlong(wg, points, size, look, hasPressure(pts), live.wet.done, settled);
  return live.wet.canvas;
}

/** A small line drawn with the brush, as it will look (pressure rising and falling, as a hand does). */
function brushPreview(brush, color, width, w = 34, ht = 16) {
  const canvas = h("canvas", { class: "ink-preview", "aria-hidden": "true" });
  const draw = () => {
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(ht * ratio);
    const g = canvas.getContext("2d");
    if (!g) return;
    // Stroke units: 100 to a rem (16 px), so 1 unit = 0.16 px.
    const k = 0.16 * ratio * Math.min(w / 34, ht / 16);
    // The broad ones a little smaller, so their whole line is in the sample.
    const broad = brush.startsWith("highlighter") || brush === "smudge" ? 0.72 : 1;
    g.setTransform(k * broad, 0, 0, k * broad, (w * ratio * (1 - broad)) / 2, (ht * ratio * (1 - broad)) / 2);
    // A wider sample is a longer line of the same brush, not a stretched one.
    const far = w / 34 / Math.min(w / 34, ht / 16);
    const pts = [];
    if (brush === "smudge") {
      // 문지르기 shows itself pulling three bars of the colour along to the right.
      for (const x of [40, 78, 116]) paintStroke(g, [x, 10, 60, x, 50, 60, x, 90, 60], color, WIDTH_PX[2], "marker");
      for (let i = 0; i <= 12; i++) pts.push(Math.round((24 + i * 13) * far), 50, 70);
    } else if (brush === "fill") {
      // 채우기 shows a filled drop (a bucket's paint) rather than a line.
      for (let i = 0; i < 28; i++) {
        const t = (i / 28) * Math.PI * 2;
        pts.push(Math.round(106 * far + Math.cos(t) * 62 * far), Math.round(50 + Math.sin(t) * (34 + 5 * Math.sin(t * 3 + 1))), i ? 0 : 100);
      }
    } else if (brush === "sketch") {
      // 스케치 shows itself when rubbed back and forth (its web of faint strokes appears).
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        pts.push(Math.round((30 + t * 150) * far + Math.sin(i * 1.7) * 14), Math.round(50 + (i % 2 ? -26 : 26) * (0.6 + 0.4 * Math.sin(t * Math.PI))), 50);
      }
    } else {
      const n = 24;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        pts.push(Math.round((24 + t * 164) * far), Math.round(50 + Math.sin(t * Math.PI * 2) * 22), Math.round(25 + 70 * Math.sin(t * Math.PI)));
      }
    }
    paintStroke(g, pts, color, WIDTH_PX[Math.min(width, 2)] || 4, brush);
  };
  // Its size is fixed, so it is painted at once (a frame may never come to a screen in the back).
  draw();
  return canvas;
}

/**
 * The drawing tools, the same in every room that draws, laid out as ArtCraft's paint page lays its
 * side toolbar (MIT/Apache; read for the layout) and as Procreate and ibisPaint keep the size on a
 * side bar: a slim glass rail at the left edge — the brush (a little line of itself in the colour),
 * the eraser, 가리키기, the colour, and the size (a bar, fine at the bottom, bold at the top, with
 * three quick sizes). A tap on the brush, the colour or the eraser (when it is on) opens a small window
 * beside the rail: every brush with 모양 잡기 and 보정; the eight colours, 색 원판 and the last colours;
 * 부분 or 획. Choosing in it closes it, so the next touch draws. In a card (the games) the same tools
 * lie in one row. pen: { tool, brush, color, width, size }; setTool(tool) applies a change;
 * units(): stroke units in a screen pixel now (the size dot shows the brush as big as it will draw).
 */
/** restyle(): the pen's look goes to the drawing layers at once, while the size bar is still held. */
export function drawInkTools(panel, { pen, setTool, store, layout = "rail", units = null, lasso = false, fixedInk: fixed = false, restyle = null, pieces = null, drop = null }) {
  // In 그림 방 and 애니메이션 방 black is shown as the black it draws (it never turns with 어둡게).
  const shown = (c) => inkColor(c, fixed);
  // 채우는 정도, the same in every room's 채우기 and 컬러드롭: as this device last set it.
  fillTol = clampTol(getSettings(store).fillTol ?? 48);
  keepTol = (v) => setSetting(store, "fillTol", v);
  const drawn = (c) => (fixed ? fixedInk(c) : c);
  // A sample is there to be seen: a colour that would sink into the glass (그림 방's black on 어둡게) shows in the app's own ink.
  const sampled = (c) => {
    const css = shown(c);
    return /^#[0-9a-f]{6}$/i.test(css) && contrast(css, PAPER[currentTheme()]) < 1.6 ? INK[currentTheme()] : drawn(c);
  };
  panel.hidden = !pen.tool;
  for (const el of railParts(panel)) el.hidden = !pen.tool;
  if (pen.tool !== "pen") closeColorWheel();
  if (!pen.tool) return void closeInkPop();
  notePenColor(store, pen.color);
  keepPen(store, pen);
  // A button of this rail wherever its piece is (the rail may be in pieces: ui/ink-pieces.js).
  const inRail = (sel) => railParts(panel).map((el) => el.querySelector(sel)).find(Boolean) || null;
  const rail = layout === "rail";
  panel.classList.toggle("rail", rail);
  panel.classList.toggle("row", !rail);
  const erasing = pen.tool === "eraser" || pen.tool === "eraser-stroke";
  const pointing = pen.tool === "laser";
  const eraserKind = () => (getSettings(store).inkEraser === "stroke" ? "eraser-stroke" : "eraser");
  const choose = (patch) => { Object.assign(pen, patch); setTool("pen"); };
  const pickBrush = (b) => { setSetting(store, "inkBrush", b); choose({ brush: tipped(store, b) }); };
  const own = typeof pen.color === "string" && pen.color.startsWith("#");
  const brushName = BRUSH_NAMES.find(([b]) => b === tipOf(pen.brush).base)?.[1] || "펜";
  const brushNow = h("button", { class: "ink-tool ink-brush-now", id: "ink-brush-now", type: "button", "aria-label": `붓: ${brushName} (눌러서 붓 고르기, 꾹 누르면 바로 전 붓)`,
    "aria-pressed": String(pen.tool === "pen"), "aria-expanded": String(inkPop?.kind === "brush"),
    onclick: () => (pen.tool !== "pen" ? setTool("pen") : togglePop("brush", brushNow)) },
    brushPreview(pen.brush, sampled(pen.color), pen.width), h("span", { class: "ink-tool-name", text: brushName }));
  // Held, the brush used before (the owner, 12 December: "꾹 누르면 전에쓰던 브러쉬로 바꿀 수 있개"), as the colour's.
  wireColorButton(brushNow, {
    colourOf: () => shown(pen.color),
    swap: () => {
      const before = getSettings(store).inkBrushPrev;
      if (!before || before === tipOf(pen.brush).base) return void flashHint("붓을 한 번 바꾸면, 꾹 = 바로 전 붓");
      pickBrush(before);
      flashHint(`바로 전 붓 · ${BRUSH_NAMES.find(([b]) => b === before)?.[1] || "펜"}`);
    },
  });
  const eraserButton = iconButton("eraser", "eraser", "지우개 (다시 누르면 부분·획)", () => (erasing ? togglePop("erase", eraserButton) : setTool(eraserKind())));
  eraserButton.setAttribute("aria-pressed", String(erasing));
  const laserButton = iconButton("ink-laser", "laser", "가리키기 (친구 화면에 빛으로, 남지 않아요)", () => setTool(pointing ? "pen" : "laser"));
  laserButton.setAttribute("aria-pressed", String(pointing));
  // 올가미 (the text room, 그림 방): drawn round lines, it holds them to take anywhere, recolour, copy or rub out.
  const lassoButton = !lasso ? null : iconButton("ink-lasso", "lasso", "올가미 (그림을 둘러 골라 아무 데나 옮기기·색·복제·지우기)", () => setTool(pen.tool === "lasso" ? "pen" : "lasso"));
  lassoButton?.setAttribute("aria-pressed", String(pen.tool === "lasso"));
  const colorNow = h("button", { class: "ink-tool ink-color-now" + (own ? " own" : ""), id: "ink-color-now", type: "button",
    "aria-label": "색 고르기 (지금 " + pen.color + ") · 꾹 누르면 바로 전 색" + (drop ? " · 종이로 끌어 놓으면 채우기" : ""),
    "aria-expanded": String(inkPop?.kind === "color"), style: { "--c": shown(pen.color) }, onclick: () => togglePop("color", colorNow) }, h("span", { class: "ink-dot" }));
  // The colour button as Procreate's: held, 바로 전 색 (and held again, back: the owner, 28 November: "색깔
  // 꾹 누르면 저번에 한 색깔이 뜨게… 와따가따를 빠르고 좋게"); dragged onto the drawing, 컬러드롭 fills where
  // it is let go (the owner, 27 November: "체우기는 색을 꾹 눌러서 어디다가 가져다 두면").
  wireColorButton(colorNow, {
    colourOf: () => shown(pen.color),
    drop,
    swap: () => {
      const before = getSettings(store).inkPrev;
      if (!before || before === pen.color) return void flashHint("색을 한 번 바꾸면, 꾹 = 바로 전 색");
      choose({ color: before });
      inRail("#ink-color-now")?.classList.add("swapped");
      flashHint("바로 전 색 · 다시 꾹 누르면 돌아가요");
    },
  });
  // 빠른 굵기: three sizes at a tap; held, a button takes the size the brush has now (the owner, 27
  // November: "브러쉬 크기 바꾸는 버튼 3개 나열되어있는거 꾹누르면 그거 설치하기도").
  const quick = quickSizes(store);
  const pxNow = pen.size || WIDTH_PX[pen.width] || 4;
  const widths = h("div", { class: "ink-widths", role: "group", "aria-label": "빠른 굵기 (꾹 누르면 지금 굵기를 넣어요)" },
    ...[3, 2, 1].map((w, i) => {
      const px = quick[i] || WIDTH_PX[w];
      const on = quick[i] ? pen.size === px || (!pen.size && WIDTH_PX[pen.width] === px) : !pen.size && pen.width === w;
      const dot = quick[i] ? dotRem(px) : 0.2 + w * 0.18;
      const b = h("button", { class: "ink-width", type: "button", data: { width: String(w), px: String(px) }, "aria-label": `굵기 ${px}px (꾹 누르면 지금 굵기를 넣어요)`, "aria-pressed": String(on) },
        h("span", { style: { width: dot + "rem", height: dot + "rem" } }));
      holdToSet(b, () => {
        setQuickSize(store, i, pxNow);
        flashHint(`이 굵기를 넣었어요 · ${pxNow}px`);
        setTool(pen.tool);
      });
      b.addEventListener("click", () => {
        if (b.dataset.held) return void delete b.dataset.held;
        if (quick[i]) {
          pen.size = px;
          pen.width = nearestWidth(px);
        } else {
          pen.width = w;
          pen.size = null;
        }
        setTool(pen.tool);
      });
      return b;
    }));
  const size = rail && !pointing ? sizeBar() : null;
  if (rail && pieces) {
    // 그림 방, 애니메이션 방: the rail in pieces, where this kind of room keeps them.
    placePieces(panel, { tools: [brushNow, eraserButton, lassoButton, laserButton].filter(Boolean), color: [colorNow], size: size ? [size] : [], widths: pointing ? [] : [widths] },
      { store, kind: pieces, hidden: new Set(pointing ? ["size", "widths"] : []), redraw: () => setTool(pen.tool) });
  } else {
    const parts = [brushNow, eraserButton, lassoButton, laserButton, h("span", { class: "ink-sep", "aria-hidden": "true" }), colorNow].filter(Boolean);
    if (size) parts.push(h("span", { class: "ink-sep", "aria-hidden": "true" }), size, widths);
    else if (!pointing) parts.push(widths);
    panel.replaceChildren(...parts);
  }

  /** The size bar: 0.5 to 40 px on a doubling scale; while a finger is on it a dot shows the brush. */
  function sizeBar() {
    const px = () => pen.size || WIDTH_PX[pen.width] || 4;
    const t = (v) => Math.log(v / SIZE_MIN) / Math.log(SIZE_MAX / SIZE_MIN);
    const from = (k) => Math.round(SIZE_MIN * (SIZE_MAX / SIZE_MIN) ** Math.max(0, Math.min(1, k)) * 10) / 10;
    // The brush's dot beside the bar while a finger is on it, on the screen itself: inside the rail's
    // glass it was cut off where it stood out of it (so it never showed).
    const peek = h("span", { class: "size-peek floating", id: "size-peek", "aria-hidden": "true" });
    const bar = h("div", { class: "size-rail", id: "size-rail", role: "slider", tabindex: "0", "aria-label": "붓 크기", "aria-orientation": "vertical",
      "aria-valuemin": String(SIZE_MIN), "aria-valuemax": String(SIZE_MAX) }, h("span", { class: "size-track" }), h("span", { class: "size-thumb" }));
    const placePeek = () => {
      if (!peek.isConnected) return;
      const r = bar.getBoundingClientRect();
      const d = parseFloat(peek.style.width) || 4;
      const pad = 11;
      const k = t(px());
      const turn = Number(bar.closest("[data-turn]")?.dataset.turn) || 0;
      let x;
      let y;
      if (turn === 90 || turn === 270) {
        x = turn === 90 ? r.left + pad + k * (r.width - 2 * pad) : r.right - pad - k * (r.width - 2 * pad);
        y = r.top - 14 - d / 2;
        if (y - d / 2 < 4) y = r.bottom + 14 + d / 2;
      } else {
        y = turn === 180 ? r.top + pad + k * (r.height - 2 * pad) : r.bottom - pad - k * (r.height - 2 * pad);
        x = r.right + 14 + d / 2;
        if (x + d / 2 > innerWidth - 4) x = r.left - 14 - d / 2;
      }
      peek.style.left = x + "px";
      peek.style.top = y + "px";
    };
    const paint = () => {
      const v = px();
      bar.style.setProperty("--t", t(v).toFixed(4));
      bar.setAttribute("aria-valuenow", String(v));
      bar.setAttribute("aria-valuetext", v + "px");
      const look = brushLook(erasing ? "erase" : pen.brush);
      const d = Math.max(2, Math.min(220, (v * (100 / 16) * (look.scale || 1)) / (units?.() || 100 / 16)));
      peek.style.width = peek.style.height = d.toFixed(1) + "px";
      peek.style.background = erasing ? "transparent" : shown(pen.color);
      peek.classList.toggle("erase", erasing);
      placePeek();
    };
    // The size goes to the layers while the bar is still held (a line being drawn takes it from here on).
    const set = (v) => {
      if (pen.size === v) return;
      pen.size = v;
      paint();
      restyle?.();
    };
    let drag = null;
    // Along the bar as its piece is turned: upright, the big end at the top; a quarter turned, at the right.
    const at = (e) => {
      const r = bar.getBoundingClientRect();
      const pad = 9;
      const turn = Number(bar.closest("[data-turn]")?.dataset.turn) || 0;
      const across = (e.clientX - r.left - pad) / Math.max(1, r.width - pad * 2);
      const down = (e.clientY - r.top - pad) / Math.max(1, r.height - pad * 2);
      set(from(turn === 90 ? across : turn === 270 ? 1 - across : turn === 180 ? down : 1 - down));
    };
    bar.addEventListener("pointerdown", (e) => {
      if (drag || (e.pointerType === "mouse" && e.button !== 0)) return;
      e.preventDefault();
      drag = { id: e.pointerId };
      bar.setPointerCapture?.(e.pointerId);
      bar.classList.add("sizing");
      document.body.append(peek);
      at(e);
      placePeek();
    });
    bar.addEventListener("pointermove", (e) => { if (drag && e.pointerId === drag.id) at(e); });
    const done = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      bar.classList.remove("sizing");
      peek.remove();
      setTool(pen.tool); // the layers take the size; the quick sizes let go of their choice
    };
    bar.addEventListener("pointerup", done);
    bar.addEventListener("pointercancel", done);
    bar.addEventListener("keydown", (e) => {
      const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      set(from(t(px()) + step / 24));
      setTool(pen.tool);
    });
    paint();
    return bar;
  }

  /** A small window beside the rail (above the row): the brushes, the colours or the eraser's way. */
  function togglePop(kind, anchor) {
    if (inkPop?.kind === kind) return void closeInkPop();
    closeInkPop();
    closeColorWheel();
    const el = h("div", { class: "ink-pop", id: "ink-pop", role: "dialog", data: { kind }, "aria-label": { brush: "붓", color: "색", erase: "지우개" }[kind] });
    document.body.append(el);
    const stop = closeOnOutside((t) => el.contains(t), () => closeInkPop(), el);
    const pop = { kind, el, anchor, panel, close: () => { stop(); el.remove(); }, fill: () => fillPop(pop) };
    inkPop = pop;
    pop.fill();
    place(pop);
    for (const part of railParts(panel)) for (const b of part.querySelectorAll("[aria-expanded]")) b.setAttribute("aria-expanded", String(b === anchor));
  }

  /**
   * 촉 각도 of a flat-tipped brush: a small dial with the tip in it, turned with a finger (it settles on every
   * 15° it comes near), and what it draws beside it. 마커 and 형광펜 are round until it is turned; '처음대로'.
   */
  function tipRow(pop, base) {
    const now = () => tipOf(pen.brush).angle ?? TIP_ANGLES[base];
    const tip = h("span", { class: "tip-line", "aria-hidden": "true" });
    const dial = h("div", { class: "tip-dial", id: "tip-dial", role: "slider", tabindex: "0", "aria-label": "촉 각도", "aria-valuemin": "0", "aria-valuemax": "179" }, tip);
    const num = h("b", { class: "tip-num" });
    const sample = h("span", { class: "tip-sample", "aria-hidden": "true" });
    const back = h("button", { class: "ink-chip chip", id: "tip-back", type: "button", text: "처음대로", onclick: () => { set(null); done(); } });
    const paint = () => {
      const a = now();
      dial.classList.toggle("round", a === null);
      dial.style.setProperty("--tip", `${-(a ?? 0)}deg`);
      dial.setAttribute("aria-valuenow", String(a ?? 0));
      dial.setAttribute("aria-valuetext", a === null ? "둥근 촉" : a + "도");
      num.textContent = a === null ? "둥글게" : a + "°";
      back.hidden = a === TIP_ANGLES[base];
      sample.replaceChildren(brushPreview(pen.brush, sampled(pen.color), pen.width, 64, 24));
    };
    const set = (a) => {
      setTip(store, base, a);
      pen.brush = tipped(store, base);
      restyle?.();
      paint();
    };
    const done = () => { setTool("pen"); };
    let held = null;
    const turn = (e) => {
      const r = dial.getBoundingClientRect();
      const x = e.clientX - (r.left + r.width / 2);
      const y = r.top + r.height / 2 - e.clientY;
      if (Math.hypot(x, y) < 5) return;
      const deg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 180;
      const near = Math.round(deg / 15) * 15;
      set(Math.round(Math.abs(deg - near) <= 4 ? near : deg) % 180);
    };
    dial.addEventListener("pointerdown", (e) => {
      if (held !== null) return;
      e.preventDefault();
      held = e.pointerId;
      dial.setPointerCapture?.(held);
      turn(e);
    });
    dial.addEventListener("pointermove", (e) => { if (e.pointerId === held) turn(e); });
    for (const end of ["pointerup", "pointercancel"]) dial.addEventListener(end, (e) => {
      if (e.pointerId !== held) return;
      held = null;
      done();
    });
    dial.addEventListener("keydown", (e) => {
      const step = { ArrowUp: 15, ArrowRight: 15, ArrowDown: -15, ArrowLeft: -15 }[e.key];
      if (!step) return;
      e.preventDefault();
      set(((now() ?? 0) + step + 180) % 180);
      done();
    });
    paint();
    return h("div", { class: "tip-row" }, dial, h("span", { class: "tip-words" }, h("span", { text: "촉 각도" }), num), sample, back);
  }

  function fillPop(pop) {
    const { el, kind } = pop;
    if (kind === "brush") {
      const shapes = getSettings(store).inkShapes !== false;
      // 손떨림 보정 is off at first: it pulls a quick small letter round (6 px off at '약'); who wants it turns it on.
      const steady = Math.max(0, Math.min(3, getSettings(store).inkSteady ?? 0));
      const keep = getSettings(store).inkKeep !== false;
      const base = tipOf(pen.brush).base;
      const chip = (id, on, name, title, act) => h("button", { class: "ink-chip chip", id, type: "button", "aria-pressed": String(on), title, onclick: () => { act(); pop.fill(); } }, name);
      mount(el,
        h("div", { class: "ink-brushes", role: "group", "aria-label": "붓" },
          ...BRUSH_NAMES.map(([b, name]) => h("button", { class: "ink-brush", type: "button", data: { brush: b }, "aria-pressed": String(pen.tool === "pen" && base === b), "aria-label": name,
            onclick: () => { closeInkPop(); pickBrush(b); } },
            brushPreview(tipped(store, b), sampled(pen.color), pen.width, 64, 24), h("span", { class: "ink-brush-name", text: name })))),
        base in TIP_ANGLES ? tipRow(pop, base) : null,
        h("div", { class: "ink-pop-row" },
          chip("ink-shapes", shapes, "모양 잡기", "그리고 잠깐 멈추면 반듯한 선·동그라미·네모로", () => setSetting(store, "inkShapes", !shapes)),
          h("button", { class: "ink-steady ink-chip chip", id: "ink-steady", type: "button", "aria-pressed": String(steady > 0), "aria-label": "손떨림 보정: " + STEADY_NAMES[steady], title: "손떨림 보정: 손이 떨려도 선이 매끈하게 (누를 때마다 약·중·강·끔)",
            onclick: () => { setSetting(store, "inkSteady", (steady + 1) % 4); pop.fill(); } }, "보정 " + STEADY_NAMES[steady]),
          chip("ink-keep", keep, "쓰던 붓 기억", "다른 방에 가도 쓰던 붓과 굵기 그대로", () => {
            setSetting(store, "inkKeep", !keep);
            if (!keep) keepPen(store, pen);
            flashHint(keep ? "방마다 펜으로 시작해요" : "다른 방에 가도 이 붓과 굵기 그대로예요");
          })));
    } else if (kind === "color") {
      const recent = (getSettings(store).inkRecent || []).slice(0, 8);
      mount(el,
        h("div", { class: "ink-colors", role: "group", "aria-label": "색" },
          ...INK_COLORS.map((c) => h("button", { class: "ink-color", type: "button", data: { ink: c }, "aria-label": c, "aria-pressed": String(!erasing && pen.color === c),
            style: { background: shown(c) }, onclick: () => { closeInkPop(); choose({ color: c }); } })),
          inkWell()),
        recent.length ? h("div", { class: "ink-colors recent", role: "group", "aria-label": "최근 색" },
          ...recent.map((c) => h("button", { class: "ink-color", type: "button", data: { recent: c }, "aria-label": "최근 색 " + c, "aria-pressed": String(pen.color === c),
            style: { background: c }, onclick: () => { closeInkPop(); choose({ color: c }); } }))) : null);
    } else {
      el.replaceChildren(h("div", { class: "seg ink-erase", role: "group", "aria-label": "지우개 방식" },
        ...[["eraser", "부분"], ["eraser-stroke", "획"]].map(([way, name]) => h("button", { type: "button", data: { erase: way }, "aria-pressed": String(pen.tool === way), text: name,
          onclick: () => { setSetting(store, "inkEraser", way === "eraser-stroke" ? "stroke" : "area"); closeInkPop(); setTool(way); } }))));
    }
  }

  // 색 원판: any colour (the wheel and the last eight); a colour of my own, or one picked from the
  // drawing (스포이트), fills it while it is the pen's.
  function inkWell() {
    const well = h("button", { class: "ink-color more" + (own ? " has" : ""), id: "ink-more", type: "button", "aria-label": own ? "고른 색 " + pen.color + " · 색 원판" : "색 더 고르기 (색 원판)",
      "aria-pressed": String(own && !erasing), style: { "--well": shown(pen.color) },
      onclick: () => {
        const anchor = colorNow.isConnected ? colorNow : inRail("#ink-color-now") || well;
        closeInkPop();
        openColorWheel({
          anchor,
          color: own ? pen.color : shown(pen.color),
          recent: getSettings(store).inkRecent || [],
          // While the finger moves only the pen and the colour dot change; the lift chooses it.
          onPick: (hex, done) => {
            if (done) return void choose({ color: hex });
            pen.color = hex;
            inRail("#ink-color-now")?.style.setProperty("--c", hex);
          },
          onRecent: (list) => setSetting(store, "inkRecent", list),
          alive: () => panel.isConnected && !panel.hidden && pen.tool === "pen",
        });
      } });
    return well;
  }

  // Beside the rail (or the piece it is in) at its button's height, on whichever side has room; above
  // or below a piece lying on its side; above the row in a card. Always inside the screen.
  function place(pop) {
    const a = pop.anchor.getBoundingClientRect();
    const stack = pop.anchor.closest(".ink-tools") || panel;
    const box = stack.getBoundingClientRect();
    const w = pop.el.offsetWidth;
    const ht = pop.el.offsetHeight;
    const turn = Number(stack.dataset.turn) || 0;
    if (rail && (turn === 0 || turn === 180)) {
      const right = box.right + 8;
      const left = box.left - 8 - w;
      const fitsRight = right + w <= innerWidth - 8;
      if (fitsRight || left >= 8) {
        pop.el.style.left = (fitsRight ? right : left) + "px";
        // Under the room's own bars where there is room for it (it lay over the title and 레이어).
        const bars = Math.max(0, ...[...document.querySelectorAll(".room .room-top, .room-top > .bar, .room > .bar")].map((b) => b.getBoundingClientRect().bottom));
        const least = bars + 8 + ht <= innerHeight - 8 ? bars + 8 : 8;
        pop.el.style.top = Math.max(least, Math.min(innerHeight - ht - 8, a.top + a.height / 2 - ht / 2)) + "px";
        return;
      }
      // No room on either side (a piece put in the middle of a phone): above it or below it, never over
      // it (over it, the window covered the very button that opens and closes it).
    }
    pop.el.style.left = Math.max(8, Math.min(innerWidth - w - 8, a.left + a.width / 2 - w / 2)) + "px";
    const above = box.top - ht - 8;
    pop.el.style.top = (above >= 8 || !rail ? Math.max(8, above) : Math.min(innerHeight - ht - 8, box.bottom + 8)) + "px";
  }

  // An open window keeps up with the tools (the brush in the new colour, what is chosen).
  if (inkPop && inkPop.panel === panel) {
    const anchor = inRail(inkPop.kind === "brush" ? "#ink-brush-now" : inkPop.kind === "color" ? "#ink-color-now" : "#eraser");
    if (!anchor || (inkPop.kind === "erase" && !erasing)) closeInkPop();
    else {
      inkPop.anchor = anchor;
      anchor.setAttribute("aria-expanded", "true");
      inkPop.fill();
    }
  }
}

/**
 * The 올가미's few actions beside what it holds (the text room, 그림 방; the whiteboard's 올가미 for the
 * idea, kept to what drawings on a page want): 색, 복제 (beside it, held), 복사 (into 비서's 바구니, to
 * put into another room: carry(strokes)), 지우기, and ✕ to let go. What it holds is moved by drawing it
 * anywhere. commit(made) keeps a change ({ ops, atoms }, one undo).
 */
let lassoMenuNow = null;
export function lassoActions({ ink, doc, clock, by, commit, carry = null }) {
  let colours = false;
  if (carry) ink.onGive = (ids) => carry(carryStrokes(doc(), ids, ink.unitsPerPx()));
  // Its corners make what it holds larger or smaller (ui/size-frame.js), as on the whiteboard. It stands where the lines
  // are on the screen, and follows them when the page scrolls or is zoomed.
  const sizer = sizeFrame({
    id: "ink-size",
    calm: () => { ink.cancelTouch(); ink.shift = null; },
    begin() {
      const box = ink.selectionBox();
      const sel = ink.selection;
      if (!box) return null;
      const lines = [...sel.ids].map((id) => doc().get(id)).filter(Boolean);
      const mid = [(box.units[0] + box.units[2]) / 2, (box.units[1] + box.units[3]) / 2];
      const unit = (box.units[2] - box.units[0]) / box.w; // its units in one px of the screen
      const least = Math.min(1, 12 / Math.max(box.w, box.h));
      const most = Math.max(1, Math.min(40, ...lines.map((s) => GROWN_MAX / widthOf(s))));
      let to = null;
      const pull = (next) => {
        to = next;
        ink.shift = { dx: 0, dy: 0, ids: sel.ids, ...to };
        lassoMenuNow?.el.classList.add("moving");
        const k = to.k ?? 1;
        const [mx, my] = pulled(...mid, to);
        const [cx, cy] = [box.x + box.w / 2 + (mx - mid[0]) / unit, box.y + box.h / 2 + (my - mid[1]) / unit];
        sizer.stand({ x: cx - (box.w * k) / 2, y: cy - (box.h * k) / 2, w: box.w * k, h: box.h * k }, { turn: to.r || 0, turns: !to.two, room: openRoom() });
        ink.renderSoon();
      };
      return {
        least, most,
        scale(k, right, low) { pull({ k, ax: box.units[right ? 2 : 0], ay: box.units[low ? 3 : 1] }); },
        turn(deg) {
          const r = clickTurn(deg);
          pull({ k: 1, r, ax: mid[0], ay: mid[1] });
          return r;
        },
        pinch({ k, r, from, to: on }) {
          const at = ([clientX, clientY]) => ink.point({ clientX, clientY, pointerType: "mouse", pressure: 0 });
          const [a, b] = [at(from), at(on)];
          pull({ k: Math.max(least, Math.min(most, k)), r: clickTurn(r, 6), ax: a[0], ay: a[1], dx: b[0] - a[0], dy: b[1] - a[1], two: true });
        },
        drop() {
          ink.shift = null;
          if (!to || ((to.k ?? 1) === 1 && !to.r && !to.dx && !to.dy)) return void show(ink.selectionInfo());
          const order = doc().strokes().map((s) => s.id).filter((id) => sel.ids.has(id));
          const made = pullStrokesOps(clock, doc(), order, to, by);
          commit(made);
          const loop = sel.loop.slice();
          for (let i = 0; i < loop.length; i += 2) [loop[i], loop[i + 1]] = pulled(loop[i], loop[i + 1], to).map(Math.round);
          ink.setSelection(made.ids, loop);
        },
        cancel() {
          ink.shift = null;
          ink.render();
          show(ink.selectionInfo());
        },
      };
    },
  });
  const openRoom = () => ({ left: 0, top: 0, right: innerWidth, bottom: innerHeight - 70 });
  sizer.el.classList.add("over-page");
  let following = 0;
  function follow() {
    following = 0;
    if (lassoMenuNow?.ink !== ink || !ink.host.isConnected) return void sizer.el.remove();
    // (An undo took what it held: nothing is held.)
    if (ink.selection && ![...ink.selection.ids].some((id) => doc().get(id)?.rm % 2 === 0)) return void ink.clearSelection();
    if (!sizer.pulling && !ink.shift) sizer.stand(ink.live?.moving || !ink.selection ? null : ink.selectionBox(), { turns: true, room: openRoom() });
    following = requestAnimationFrame(follow);
  }
  const hide = () => {
    sizer.el.remove();
    if (lassoMenuNow?.ink === ink) {
      lassoMenuNow.el.remove();
      lassoMenuNow = null;
    }
    colours = false;
  };
  function show(info) {
    if (!info) return hide();
    if (info.moving) return void (lassoMenuNow?.ink === ink && lassoMenuNow.el.classList.add("moving"));
    const ids = [...info.ids];
    const keep = (made, select) => {
      if (!made.ops.length) return;
      commit(made);
      const fresh = made.ops.filter((o) => o.t === "stroke").map((o) => o.id);
      if (select && fresh.length) {
        // A copy is held where it lies (beside the first), ready to be taken where it should go.
        const shiftBy = made.copied ? (v, i) => v + 300 : (v) => v;
        ink.setSelection(fresh, info.loop.map(shiftBy));
      } else ink.clearSelection();
    };
    const chip = (id, text, fn) => h("button", { class: "chip", id, type: "button", text, onclick: fn });
    const removeAll = () => {
      const all = ids.map((id) => eraseOps(clock, doc(), id));
      keep({ ops: all.flatMap((m) => m.ops), atoms: all.flatMap((m) => m.atoms) }, false);
    };
    const el = h("div", { class: "ink-lasso-menu", id: "ink-lasso-menu", role: "toolbar", "aria-label": "올가미로 고른 그림" },
      colours
        ? INK_COLORS.map((c) => h("button", { class: "ink-color", type: "button", data: { lassoInk: c }, "aria-label": c, style: { background: inkColor(c) },
            onclick: () => { colours = false; keep(recolorStrokesOps(clock, doc(), ids, c, by), true); } }))
        : [h("span", { class: "ink-lasso-count", text: `그림 ${ids.length}` }),
          chip("ink-lasso-color", "색", () => { colours = true; show(ink.selectionInfo()); }),
          chip("ink-lasso-copy", "복제", () => keep({ ...copyStrokesOps(clock, doc(), ids, 300, 300, by), copied: true }, true)),
          carry && chip("ink-lasso-carry", "복사", () => carry(carryStrokes(doc(), ids, ink.unitsPerPx()))),
          carry && chip("ink-lasso-cut", "잘라내기", () => { carry(carryStrokes(doc(), ids, ink.unitsPerPx())); removeAll(); }),
          chip("ink-lasso-delete", "지우기", () => removeAll()),
          h("button", { class: "icon-btn", id: "ink-lasso-off", type: "button", "aria-label": "올가미 풀기", onclick: () => ink.clearSelection() }, icon("close"))]);
    lassoMenuNow?.el.remove();
    lassoMenuNow = { ink, el };
    document.body.append(sizer.el, el);
    if (!following) follow();
    const r = info.rect;
    const w = el.offsetWidth;
    const ht = el.offsetHeight;
    el.style.left = Math.max(8, Math.min(innerWidth - w - 8, (r.left + r.right) / 2 - w / 2)) + "px";
    el.style.top = (r.top - ht - 10 >= 8 ? r.top - ht - 10 : Math.min(innerHeight - ht - 8, r.bottom + 64)) + "px"; // (under the bead that turns it)
  }
  return { show, hide };
}

/** A whiteboard's drawings (in its units, from a copied group's corner) as strokes to carry: screen px at its own size. */
export function boardStrokesCarried(strokes) {
  return (strokes || []).map((s) => ({ ...s, pts: s.pts.map((v, i) => (i % 3 === 2 ? v : Math.round((v / BOARD_INK_UNIT) * 10) / 10)) }));
}

/**
 * 비서's 바구니 → this drawing (the day's plan 6.8): carried strokes put down in the middle of what shows
 * of it, at the size they were seen at, and held by the 올가미 so the finger takes them where they
 * should go (one undo). The room turns its 올가미 on first. Returns whether anything landed.
 */
export function landInk({ ink, doc, clock, by, commit }, carried, at = null) {
  if (!carried?.length) return false;
  const r = ink.host.getBoundingClientRect();
  const left = Math.max(r.left, 0);
  const right = Math.min(r.right, innerWidth);
  const top = Math.max(r.top, 0);
  const bottom = Math.min(r.bottom, innerHeight);
  const mx = at ? at.x : right > left ? (left + right) / 2 : r.left + r.width / 2;
  const my = at ? at.y : bottom > top ? (top + bottom) / 2 : r.top + r.height / 2;
  const [cx, cy] = ink.point({ clientX: mx, clientY: my, pointerType: "mouse", pressure: 0 });
  const unit = ink.unitsPerPx();
  const made = landStrokesOps(clock, doc(), carried, unit, cx, cy, by, ink.fixedInk ? fixedInk : (c) => c);
  if (!made.ops.length) return false;
  commit(made);
  const fresh = made.ops.filter((o) => o.t === "stroke");
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const op of fresh) {
    for (let i = 0; i < op.pts.length; i += 3) {
      x0 = Math.min(x0, op.pts[i]); x1 = Math.max(x1, op.pts[i]);
      y0 = Math.min(y0, op.pts[i + 1]); y1 = Math.max(y1, op.pts[i + 1]);
    }
  }
  const pad = 12 * unit;
  ink.setSelection(fresh.map((o) => o.id), [x0 - pad, y0 - pad, x1 + pad, y0 - pad, x1 + pad, y1 + pad, x0 - pad, y1 + pad]);
  return true;
}

/** The one small tools window open now (brushes, colours or the eraser's way). */
// 빠른 굵기 put in by hand (held): [px for the first button, the second, the third], 0 = its own width.
const QUICK = "inkQuick";
function quickSizes(store) {
  const v = store.get(QUICK, null);
  return Array.isArray(v) ? [0, 1, 2].map((i) => (Number.isFinite(v[i]) && v[i] >= SIZE_MIN && v[i] <= SIZE_MAX ? v[i] : 0)) : [0, 0, 0];
}
function setQuickSize(store, i, px) {
  const v = quickSizes(store);
  v[i] = Math.round(px * 10) / 10;
  store.set(QUICK, v);
}
// A size as the dot that shows it on its button (a doubling scale, within the button).
const dotRem = (px) => Math.max(0.24, Math.min(1.1, 0.22 + 0.17 * Math.log2(Math.max(1, px))));

/** Held a moment, a button does `act` instead of its tap (its click that follows is let go). */
function holdToSet(button, act, ms = 450) {
  let timer = 0;
  let at = null;
  button.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    at = [e.clientX, e.clientY];
    clearTimeout(timer);
    timer = setTimeout(() => {
      button.dataset.held = "1";
      try { navigator.vibrate?.(10); } catch { /* not every device buzzes */ }
      act();
    }, ms);
  });
  button.addEventListener("pointermove", (e) => { if (at && Math.hypot(e.clientX - at[0], e.clientY - at[1]) > 10) clearTimeout(timer); });
  for (const end of ["pointerup", "pointercancel", "pointerleave"]) button.addEventListener(end, () => clearTimeout(timer));
  button.addEventListener("contextmenu", (e) => e.preventDefault());
}

/** A colour as [r, g, b] (a "#rrggbb", or anything a canvas understands). */
function rgbOfCss(css) {
  let hex = /^#[0-9a-f]{6}$/i.test(css) ? css : null;
  if (!hex) {
    const g = document.createElement("canvas").getContext("2d");
    if (g) {
      g.fillStyle = "#000000";
      g.fillStyle = css;
      hex = g.fillStyle;
    }
  }
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || "");
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [0, 0, 0];
}

/** The bar at the top while a fill is held: 채우는 정도 and how much, in my colour. */
function showFillAmount(tol) {
  let bar = document.getElementById("fill-amount");
  if (!bar) {
    bar = h("div", { class: "fill-amount", id: "fill-amount", role: "status" },
      h("span", { class: "fill-amount-name", text: "채우는 정도" }),
      h("span", { class: "fill-amount-track", "aria-hidden": "true" }, h("span", { class: "fill-amount-level" })),
      h("b", { class: "fill-amount-num" }));
    document.body.append(bar);
  }
  const pct = Math.round((tol / 255) * 100);
  bar.style.setProperty("--k", String(tol / 255));
  bar.dataset.amount = String(pct);
  bar.querySelector(".fill-amount-num").textContent = pct + "%";
}

/**
 * 채우는 정도 (Procreate's ColorDrop Threshold): a fill held where it lands. What it would take shows
 * on the layer in the colour and a bar at the top says how much; the finger slid right takes in more
 * alike colours, left fewer; let go, it is filled there, and the amount is kept for the next fill.
 */
function holdFill(layer, x, y) {
  const from = fillTol;
  let tol = from;
  let frame = 0;
  const show = () => {
    frame = 0;
    showFillAmount(tol);
    layer.fillPreview(x, y, tol);
  };
  show();
  try { navigator.vibrate?.(8); } catch { /* not every device buzzes */ }
  return {
    at: [x, y],
    move(cx) {
      const next = clampTol(from + (cx - x) * TOL_PER_PX);
      if (next === tol) return;
      tol = next;
      if (!frame) frame = requestAnimationFrame(show);
    },
    /** keep: fill (the finger let go); else only put it away. True when it filled. */
    end(keep) {
      cancelAnimationFrame(frame);
      document.getElementById("fill-amount")?.remove();
      if (!keep) {
        layer.endFillPreview();
        return false;
      }
      setFillTol(tol);
      layer.fillAt({ clientX: x, clientY: y }, tol);
      return true;
    },
  };
}

// 바로 전 색: the pen's colour as this device last saw it, and the one before (any room's; so it is the
// colour last drawn with anywhere). Every change of colour comes back through drawInkTools.
function notePenColor(store, c) {
  if (!c) return;
  const s = getSettings(store);
  if (s.inkLast === c) return;
  store.set("settings", { ...s, inkPrev: s.inkLast || null, inkLast: c });
}

// 촉 각도 as this device keeps it: { brush: degrees }.
function tipped(store, brush) {
  return withTip(brush, getSettings(store).inkTips?.[brush]);
}
function setTip(store, brush, angle) {
  const tips = { ...getSettings(store).inkTips };
  if (angle === null) delete tips[brush];
  else tips[brush] = angle;
  setSetting(store, "inkTips", tips);
}

/**
 * The pen a room begins with: the brush, its tip and its size as used last, wherever that was (the owner, 12
 * December: "브러쉬 내가 쓰던거 기억해서 다른것 가도 그브러쉬로 하기 기능… 설정"); with '쓰던 붓 기억' off, a plain pen.
 */
export function penFrom(store, tool) {
  const s = getSettings(store);
  const pen = { tool, brush: "pen", color: "black", width: 2 };
  if (s.inkKeep === false) return pen;
  const last = s.inkPen || {};
  if (BRUSH_NAMES.some(([b]) => b === s.inkBrush)) pen.brush = tipped(store, s.inkBrush);
  if ([1, 2, 3].includes(last.width)) pen.width = last.width;
  if (last.size >= SIZE_MIN && last.size <= SIZE_MAX) pen.size = last.size;
  return pen;
}
/** The pen as it is now, kept for the next room; and the brush before it, for a hold on the brush button. */
function keepPen(store, pen) {
  const s = getSettings(store);
  const base = tipOf(pen.brush).base;
  const now = { width: pen.width, size: pen.size || null };
  const was = s.inkPen || {};
  const same = was.width === now.width && (was.size || null) === now.size;
  if (same && s.inkBrushLast === base) return;
  store.set("settings", { ...s, inkPen: now, ...(s.inkBrushLast === base ? {} : { inkBrushPrev: s.inkBrushLast || null, inkBrushLast: base }) });
}

const PREV_HOLD_MS = 450;
const DRAG_PX = 10;
// A hold's lift is no tap: the swap makes the rail again, so the click that ends the hold may come to
// the new colour button (where the finger is), which would open the colours. Until a moment after
// that lift, no colour button takes a click.
let quietColourTap = 0;

/**
 * The colour button's own touches, as Procreate's colour button. Held still a moment: swap() (바로 전
 * 색); the tap that ends it opens nothing. Dragged out (no waiting first), 컬러드롭: a drop of the colour
 * follows the finger, its tip where it will land; let go, it fills there (drop(x, y) gives the layer
 * under it, or null) and a ring spreads; held still on the drawing first, 채우는 정도 (holdFill). A short
 * tap is still the colour window; let go off the drawing, nothing happens. Without drop (a room that
 * does not fill), a drag is nothing.
 */
function wireColorButton(btn, { colourOf, drop = null, swap = null }) {
  let g = null;
  btn.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const id = e.pointerId;
    g = { id, x0: e.clientX, y0: e.clientY, bead: null };
    g.timer = setTimeout(() => {
      if (!g || g.id !== id || g.bead) return;
      g = null;
      btn.dataset.held = "1";
      quietColourTap = Infinity;
      const lifted = () => {
        quietColourTap = performance.now() + 450;
        removeEventListener("pointerup", lifted, true);
        removeEventListener("pointercancel", lifted, true);
      };
      addEventListener("pointerup", lifted, true);
      addEventListener("pointercancel", lifted, true);
      try { navigator.vibrate?.(10); } catch { /* not every device buzzes */ }
      swap?.();
    }, PREV_HOLD_MS);
  });
  btn.addEventListener("pointermove", (e) => {
    if (!g || e.pointerId !== g.id) return;
    if (!g.bead) {
      if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) <= DRAG_PX) return;
      clearTimeout(g.timer);
      if (!drop) return void (g = null);
      g.colour = colourOf();
      g.bead = h("div", { class: "color-drop", id: "color-drop", "aria-hidden": "true", style: { "--c": g.colour, left: e.clientX + "px", top: e.clientY + "px" } });
      document.body.append(g.bead);
      btn.dataset.held = "1";
      try { btn.setPointerCapture(g.id); } catch { /* fine */ }
      try { navigator.vibrate?.(10); } catch { /* not every device buzzes */ }
    }
    if (g.hold) return void g.hold.move(e.clientX);
    g.bead.style.left = e.clientX + "px";
    g.bead.style.top = e.clientY + "px";
    // Held still on the drawing: 채우는 정도 there.
    if (g.still && Math.hypot(e.clientX - g.still[0], e.clientY - g.still[1]) <= 6) return;
    const at = (g.still = [e.clientX, e.clientY]);
    const mine = g;
    clearTimeout(g.stillTimer);
    g.stillTimer = setTimeout(() => {
      if (g !== mine || g.hold || g.still !== at) return;
      const layer = drop(at[0], at[1]);
      if (!layer) return;
      g.bead.classList.add("landed");
      g.hold = holdFill(layer, at[0], at[1]);
    }, FILL_HOLD_MS);
  });
  const end = (e, landed) => {
    if (!g || e.pointerId !== g.id) return;
    clearTimeout(g.timer);
    clearTimeout(g.stillTimer);
    const { bead, colour, hold } = g;
    g = null;
    if (!bead) return;
    bead.remove();
    let at = [e.clientX, e.clientY];
    if (hold) {
      if (!hold.end(landed)) return;
      at = hold.at;
    } else {
      const layer = landed ? drop(e.clientX, e.clientY) : null;
      if (!layer) return;
      layer.fillAt({ clientX: e.clientX, clientY: e.clientY });
    }
    const ring = h("div", { class: "color-drop-ring", "aria-hidden": "true", style: { "--c": colour, left: at[0] + "px", top: at[1] + "px" } });
    document.body.append(ring);
    setTimeout(() => ring.remove(), 600);
  };
  btn.addEventListener("pointerup", (e) => end(e, true));
  btn.addEventListener("pointercancel", (e) => end(e, false));
  // The tap that ends a drop does not open the colour window.
  btn.addEventListener("click", (e) => {
    if (!btn.dataset.held && performance.now() >= quietColourTap) return;
    delete btn.dataset.held;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  btn.addEventListener("contextmenu", (e) => e.preventDefault());
}

// The rail keeps between the room's top bar and what lies along its foot (the 애니메이션 방's frames and
// buttons, a toolbar), centred in that band, never over them (the owner, 27 November: "애니메이션 방 ui
// 겹친다": on a phone the rail stood in the middle of the whole screen and its foot lay over the
// frames' ‹, so a tap meant for ‹ pressed the rail). The band is measured, as bars differ by room.
const RAIL_GAP = 8;

/** Keeps a room's rail in the band between its bars; returns what stops it. */
export function keepRailBetween(panel) {
  const room = panel.parentElement;
  if (!room) return () => {};
  panel.classList.add("between");
  let frame = 0;
  const measure = () => {
    frame = 0;
    if (!panel.isConnected) return;
    const { top, foot } = railBand(room);
    const band = Math.max(80, foot - top - RAIL_GAP * 2);
    panel.style.setProperty("--rail-max", band + "px");
    // A short screen: the size bar gives way first, so every tool is in view without scrolling.
    const bar = panel.querySelector(".size-rail");
    const stack = panel.querySelector(":scope > .ink-stack") || panel;
    panel.style.removeProperty("--size-h");
    if (bar) {
      const over = stack.scrollHeight - stack.clientHeight;
      if (over > 0) panel.style.setProperty("--size-h", Math.max(56, bar.offsetHeight - over - 2) + "px");
    }
    const tall = Math.min(band, panel.offsetHeight);
    panel.style.setProperty("--rail-y", Math.round(top + RAIL_GAP + (band - tall) / 2) + "px");
  };
  const soon = () => { if (!frame) frame = requestAnimationFrame(measure); };
  const watch = new ResizeObserver(soon);
  watch.observe(panel);
  for (const el of room.children) if (el.matches?.(RAIL_TOP + ", " + RAIL_FOOT)) watch.observe(el);
  addEventListener("resize", soon);
  measure();
  return () => {
    cancelAnimationFrame(frame);
    watch.disconnect();
    removeEventListener("resize", soon);
    panel.classList.remove("between");
  };
}

let inkPop = null;
let picking = false;
/** Whether two fingers are picking a colour now (the zooms that two fingers make hold still meanwhile). */
export const pickingNow = () => picking;

/**
 * 스포이트 (the owner, 27 November: "손가락 대고 가만히 두면 스포이드가 되는데 두 손가락으로 꾹 누르기
 * 하자"): two fingers that land together on el and stay still a moment pick the colour between them.
 * A loupe above that point shows it (the upper half what is picked, the lower the colour now); the
 * fingers moved together, it reads as they go, and the page neither zooms nor moves; one finger
 * lifted, the colour is the brush's (the layer's onPick). A third finger stops it, taking nothing.
 * Fingers that moved first (a zoom) and then rest, or came down one after the other (a line and then a
 * finger), are no pick, nor are they while a pen is on the glass (a resting palm).
 * layerAt(x, y) gives the InkLayer drawing at that point of the screen, or null where nothing would
 * be drawn now (a room with its pen off). Returns stop().
 */
export function watchPick(el, layerAt, { hold = 450, slop = 10, together = 300 } = {}) {
  const fingers = new Map(); // touch pointerId → { from: [x, y], at: [x, y] }
  const pens = new Set();
  let first = 0;
  let timer = 0;
  let pick = null; // { layer, loupe, picked }
  const quiet = () => { clearTimeout(timer); timer = 0; };
  const middle = () => {
    const [a, b] = [...fingers.values()].map((f) => f.at);
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  };
  const begin = () => {
    timer = 0;
    if (fingers.size !== 2 || pens.size || !el.isConnected) return;
    const [x, y] = middle();
    const layer = layerAt(x, y);
    if (!layer?.tool || !layer.onPick) return;
    // A line the first finger began is put away first (the second finger already stopped it), so
    // its dot is not what is picked.
    layer.cancelTouch?.();
    const loupe = h("div", { class: "loupe", "aria-hidden": "true" });
    loupe.style.setProperty("--cur", inkColor(layer.color, layer.fixedInk));
    document.body.append(loupe);
    pick = { layer, loupe, picked: null };
    picking = true;
    follow();
  };
  const follow = () => {
    const [x, y] = middle();
    const color = pick.layer.readColor(x, y);
    pick.picked = color;
    pick.loupe.style.setProperty("--pick", color || "transparent");
    pick.loupe.classList.toggle("bare", !color);
    // Above the fingers, so they do not hide it; below them near the top of the screen.
    pick.loupe.style.left = x + "px";
    pick.loupe.style.top = (y > 110 ? y - 78 : y + 78) + "px";
  };
  const finish = (take) => {
    if (!pick) return;
    const { layer, loupe, picked } = pick;
    pick = null;
    picking = false;
    loupe.remove();
    if (take && picked) layer.onPick(picked);
  };
  const press = (e) => {
    if (e.pointerType === "pen") {
      // The pen comes: what the fingers held was a hand resting, never a pick.
      pens.add(e.pointerId);
      quiet();
      finish(false);
      fingers.clear();
      return;
    }
    if (e.pointerType !== "touch") return;
    if (!fingers.size) first = e.timeStamp;
    fingers.set(e.pointerId, { from: [e.clientX, e.clientY], at: [e.clientX, e.clientY] });
    quiet();
    if (fingers.size > 2) return void finish(false);
    // Two fingers just after the pen was on the glass are the hand that holds it, resting: no pick.
    if (fingers.size === 2 && !pick && !pens.size && !penRecently() && e.timeStamp - first <= together) {
      for (const f of fingers.values()) f.from = f.at.slice();
      timer = setTimeout(begin, hold);
    }
  };
  const move = (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    f.at = [e.clientX, e.clientY];
    if (pick) return void follow();
    if (timer && Math.hypot(f.at[0] - f.from[0], f.at[1] - f.from[1]) > slop) quiet();
  };
  const lift = (e) => {
    pens.delete(e.pointerId);
    if (!fingers.has(e.pointerId)) return;
    fingers.delete(e.pointerId);
    quiet();
    finish(e.type === "pointerup");
  };
  el.addEventListener("pointerdown", press, true);
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", lift, true);
  window.addEventListener("pointercancel", lift, true);
  return function stop() {
    quiet();
    finish(false);
    el.removeEventListener("pointerdown", press, true);
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", lift, true);
    window.removeEventListener("pointercancel", lift, true);
  };
}

export function closeInkPop() {
  const pop = inkPop;
  inkPop = null;
  pop?.close();
  for (const b of pop?.panel?.querySelectorAll("[aria-expanded]") || []) b.setAttribute("aria-expanded", "false");
}
