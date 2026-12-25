// A recording's rectangle, the same in the song room and on the whiteboard: its waveform as round bars,
// its ▶, its name and its length; and while it plays, inside it: ■, the time gone by, the part already
// heard filled in and a line where it is now (the owner, 12 December: "직사각형에서 재생하면 그 직사각형이
// 재생되는 그 유아이 떠야하는데 따로 안에 떠야한다고").
//
// A room marks the parts of its rectangle: `.rec-play` (the ▶), `.rec-len` (its length), `.rec-wave` (made by
// waveView) and `.rec-track` (where its time runs from one end to the other: the wave, or the notes).

import { h, icon } from "./dom.js";
import { PEAKS_PER_SECOND } from "../audio/peaks.js";
import { playTone } from "../core/paint.js";

/** A bar every this many px. */
export const BAR_PX = 4.5;
/** Bars drawn together: as a recording plays only the piece being heard is painted again (a long take is ten thousand px wide). */
export const WAVE_PIECE = 48;

// ▶: a recording heard within the first moment is waited for (so its beginning is not lost), but never long:
// one that comes later is heard from its place on. One rectangle by itself has nothing to go on with meanwhile.
export const FIRST_MS = 300;
export const START_WAIT_MS = 1500;
export const ALONE_WAIT_MS = 8000;

const SVG = "http://www.w3.org/2000/svg";

/** "3.4초"; from a minute on "1:05". */
export function lengthText(ms) {
  const t = Math.max(0, ms);
  if (t < 60000) return (Math.floor(t / 100 + 0.001) / 10).toFixed(1) + "초";
  return `${Math.floor(t / 60000)}:${String(Math.floor((t % 60000) / 1000)).padStart(2, "0")}`;
}

/**
 * The waveform as round bars, as a voice memo shows it: `count` bars across fromMs..toMs, each as tall
 * as the loudest moment of its part (a quiet one is a dot). Drawn with a stroke that keeps its width
 * (vector-effect), so the bars stay round however the box is stretched. { list: [path], n } or null.
 */
export function waveBars(bytes, fromMs, toMs, count) {
  const per = 1000 / PEAKS_PER_SECOND;
  const i0 = Math.max(0, Math.floor(fromMs / per));
  const i1 = Math.min(bytes.length, Math.ceil(toMs / per));
  if (i1 <= i0 || !(count >= 1)) return null;
  const n = Math.max(1, Math.min(Math.floor(count), i1 - i0));
  const list = [];
  for (let b = 0; b < n; b++) {
    const a = i0 + Math.floor((b * (i1 - i0)) / n);
    const z = Math.max(a + 1, i0 + Math.floor(((b + 1) * (i1 - i0)) / n));
    let v = 0;
    for (let i = a; i < z; i++) v = Math.max(v, bytes[i]);
    const y = Math.max(0.06, (v / 255) * 0.9).toFixed(3);
    list.push(`M${b + 0.5} -${y}V${y}`);
  }
  return { list, n };
}

/** From `was` bars heard to the part `p` (0..1) of `n`: [piece, bars of it now heard] for the pieces that change. */
export function heardBars(n, was, p) {
  const now = Math.max(0, Math.min(n, Math.ceil(n * Math.max(0, p) - 1e-9)));
  if (now === was) return [];
  const out = [];
  const lo = Math.floor(Math.min(was, now) / WAVE_PIECE);
  const hi = Math.floor((Math.max(was, now) - 1) / WAVE_PIECE);
  for (let i = lo; i <= hi; i++) out.push([i, Math.max(0, Math.min(WAVE_PIECE, n - i * WAVE_PIECE, now - i * WAVE_PIECE))]);
  return out;
}

const path = (d) => {
  const el = document.createElementNS(SVG, "path");
  el.setAttribute("vector-effect", "non-scaling-stroke");
  el.setAttribute("d", d);
  return el;
};

/** A recording's colour on its rectangle (--c). */
export function wearColor(el, hex, theme) {
  if (el.worn?.hex === hex && el.worn.theme === theme) return;
  el.worn = { hex, theme };
  el.style.setProperty("--c", hex);
  if (el.lit) lightUp(el);
}

/** The same colour lit up (--play), worked out when it first sounds. */
export function lightUp(el) {
  if (!el.worn || el.lit === el.worn) return;
  el.lit = el.worn;
  el.style.setProperty("--play", playTone(el.worn.hex, el.worn.theme));
}

/** A recording's waveform across its box. `heard(p)` on it fills in what has been heard so far (0..1). */
export function waveView(bars, cls = "") {
  const el = h("span", { class: "rec-wave rec-track" + (cls ? " " + cls : ""), "aria-hidden": "true" });
  const pieces = [];
  for (let a = 0; bars && a < bars.n; a += WAVE_PIECE) {
    const z = Math.min(bars.n, a + WAVE_PIECE);
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("viewBox", `${a} -1 ${z - a} 2`);
    svg.setAttribute("preserveAspectRatio", "none");
    svg.style.left = (a / bars.n) * 100 + "%";
    svg.style.width = ((z - a) / bars.n) * 100 + "%";
    const heard = document.createElementNS(SVG, "g");
    heard.setAttribute("class", "wave-heard");
    svg.append(path(bars.list.slice(a, z).join("")), heard);
    el.append(svg);
    pieces.push({ heard, bars: bars.list.slice(a, z) });
  }
  let was = 0;
  el.heard = (p) => {
    if (!bars) return;
    for (const [i, n] of heardBars(bars.n, was, p)) pieces[i].heard.replaceChildren(...(n ? [path(pieces[i].bars.slice(0, n).join(""))] : []));
    was = Math.max(0, Math.min(bars.n, Math.ceil(bars.n * Math.max(0, p) - 1e-9)));
  };
  return el;
}

/** ▶ or ■ in a rectangle's own button; "wait" while its recording is being read. */
function setButton(el, name) {
  const b = el.querySelector(".rec-play");
  if (!b || b.dataset.icon === name) return;
  b.dataset.icon = name;
  b.setAttribute("aria-label", name === "play" ? "이 녹음만 듣기" : "멈춤");
  b.replaceChildren(name === "wait" ? h("span", { class: "rec-wait" }) : icon(name));
}

/**
 * A rectangle's own ▶. The room's own gestures press it (a finger that begins on it may still drag the rectangle).
 * `had`: the rectangle it is made again in, whose button goes on being the same one (a finger may be on it).
 */
export function playButton(cls = "", had = null) {
  return had?.querySelector(".rec-play") || h("button", { type: "button", class: "rec-play" + (cls ? " " + cls : ""), "aria-label": "이 녹음만 듣기", data: { icon: "play" } }, icon("play"));
}

/** Its length, as it sounds (at its own speed). While it plays the time gone by stands here. */
export function lengthLabel(ms, cls = "") {
  return h("span", { class: "rec-len" + (cls ? " " + cls : ""), data: { len: lengthText(ms) }, text: lengthText(ms) });
}

/**
 * How far its original has gone up to the room ("올리는 중 40%", then "저장됨" for a moment; null: it is not
 * going), beside its length in `head`. Told in place: the rest of the rectangle is never made again for it, so
 * a finger resting there keeps its touch (a touch stays with the element it began on). `instead`: what stands
 * there when nothing goes up (its notes being looked for).
 */
export function showSending(head, up, instead = "") {
  let el = head?.querySelector(".rec-sending");
  const said = up === "saved" ? "저장됨" : typeof up === "number" ? `올리는 중 ${Math.round(up * 100)}%` : instead;
  if (!head || !said) return void el?.remove();
  if (!el) head.insertBefore(el = h("span", { class: "rec-sending" }), head.querySelector(".rec-len"));
  if (el.textContent === said) return;
  el.textContent = said;
  el.classList.toggle("saved", up === "saved");
}

/**
 * A rectangle that sounds, told inside it: `at` of its `of` ms; `line`: a line where it is now (left out
 * where the room's own line runs through it); `stop`: its button stops it (it plays by itself).
 */
export function showPlaying(el, { at, of, line = true, stop = true }) {
  const p = Math.max(0, Math.min(1, of > 0 ? at / of : 0));
  lightUp(el);
  el.classList.add("playing");
  el.classList.remove("reading");
  setButton(el, stop ? "stop" : "play");
  const len = el.querySelector(".rec-len");
  const said = lengthText(Math.min(at, of));
  if (len && len.textContent !== said) len.textContent = said;
  el.querySelector(".rec-wave")?.heard?.(p);
  const track = line ? el.querySelector(".rec-track") : null;
  let mark = el.querySelector(".card-line");
  if (!track) return void mark?.remove();
  if (!mark) track.append(mark = h("span", { class: "card-line", "aria-hidden": "true" }));
  mark.style.left = p * 100 + "%";
}

/** Its recording is being read, a moment before it sounds. */
export function showReading(el) {
  lightUp(el);
  el.classList.add("reading");
  setButton(el, "wait");
  const len = el.querySelector(".rec-len");
  if (len) len.textContent = "읽는 중…";
}

/**
 * Why a recording does not sound, said inside its own rectangle for a moment: nothing floats over the tools, and
 * there is nothing to press (the owner, 25 December, of a notice with a button by it: "걍 없애"). Where the
 * rectangle says it already, that line nods. False when it is too small on the screen to be read.
 */
export function sayInside(el, text, ms = 3400) {
  const wide = el.getBoundingClientRect().width;
  if (wide < 110 || wide / (el.offsetWidth || 1) < 0.7) return false;
  let line = el.querySelector(".clip-note");
  if (line?.textContent !== text) {
    el.querySelector(".rec-why")?.remove();
    line = h("span", { class: "rec-why", role: "status", text });
    (el.querySelector(".rec-track") || el).append(line);
    setTimeout(() => line.remove(), ms);
  }
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    line.animate([{ translate: "0" }, { translate: "-5px" }, { translate: "4px" }, { translate: "-2px" }, { translate: "0" }], { duration: 340, easing: "ease-out" });
  }
  return true;
}

/** It has stopped: as it was. */
export function endPlaying(el) {
  el.classList.remove("playing", "reading");
  setButton(el, "play");
  const len = el.querySelector(".rec-len");
  if (len) len.textContent = len.dataset.len;
  el.querySelector(".rec-wave")?.heard?.(0);
  el.querySelector(".card-line")?.remove();
}
