// A recording's rectangle, the same in the song room and on the whiteboard: its voice as sand in glass (voice-view.js),
// its ▶, its name and its length; and while it plays, inside it: ■, the time gone by, the part already
// heard lit and a line where it is now (the owner, 12 December: "직사각형에서 재생하면 그 직사각형이
// 재생되는 그 유아이 떠야하는데 따로 안에 떠야한다고").
//
// A room marks the parts of its rectangle: `.rec-play` (the ▶), `.rec-len` (its length), `.rec-wave` (made by
// voiceView) and `.rec-track` (where its time runs from one end to the other: the wave, or the notes).

import { h, icon } from "./dom.js";
import { playTone } from "../core/paint.js";
import { voicesColoured } from "./voice-view.js";

// ▶: a recording heard within the first moment is waited for (so its beginning is not lost), but never long:
// one that comes later is heard from its place on. One rectangle by itself has nothing to go on with meanwhile.
export const FIRST_MS = 300;
export const START_WAIT_MS = 1500;
export const ALONE_WAIT_MS = 8000;

/** "3.4초"; from a minute on "1:05". */
export function lengthText(ms) {
  const t = Math.max(0, ms);
  if (t < 60000) return (Math.floor(t / 100 + 0.001) / 10).toFixed(1) + "초";
  return `${Math.floor(t / 60000)}:${String(Math.floor((t % 60000) / 1000)).padStart(2, "0")}`;
}

/** A recording's colour on its rectangle (--c): the one place where it is given, so all of it is told here. */
export function wearColor(el, hex, theme) {
  if (el.worn?.hex === hex && el.worn.theme === theme) return;
  el.worn = { hex, theme };
  el.style.setProperty("--c", hex);
  voicesColoured(el);
  if (el.lit) lightUp(el);
}

/** The same colour lit up (--play), worked out when it first sounds. */
export function lightUp(el) {
  if (!el.worn || el.lit === el.worn) return;
  el.lit = el.worn;
  el.style.setProperty("--play", playTone(el.worn.hex, el.worn.theme));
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
 * Words beside its length in `head` (its notes being looked for), or none. Nothing is said of its original going to the room or being there: a sound
 * put in is simply there (the owner, 1 January, of a "저장됨" that stood here for a moment: "저거 저장됨은 또 뭐고"). Told in place: the rest of the
 * rectangle is never made again for it, so a finger resting there keeps its touch (a touch stays with the element it began on).
 */
export function sayBeside(head, said = "") {
  let el = head?.querySelector(".rec-sending");
  if (!head || !said) return void el?.remove();
  if (!el) head.insertBefore(el = h("span", { class: "rec-sending" }), head.querySelector(".rec-len"));
  if (el.textContent !== said) el.textContent = said;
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
  if (!mark) (track.lineIn || track).append(mark = h("span", { class: "card-line", "aria-hidden": "true" }));
  mark.style.left = p * 100 + "%";
}

/**
 * Where in its time (0 to 1) a place on the screen lies: between the walls of its glass, as its sand, its seconds and the line that runs (voice-view.js
 * betweenWalls). Whoever asks where a press was asks here, so that all of them mean the same place.
 */
export function timeAt(el, clientX) {
  const track = el.querySelector(".rec-track") || el;
  const r = (track.lineIn || track).getBoundingClientRect();
  return r.width ? Math.max(0, Math.min(1, (clientX - r.left) / r.width)) : 0;
}
/** …and where that is in its track, for what lies over it: a CSS length. */
export const placeIn = (track, p) => (track.hasAttribute("data-in") ? `calc(var(--wall) + ${p} * (100% - 2 * var(--wall)))` : p * 100 + "%");

/** Whether a touch came down where its time runs (its sand), not on its label. */
export function onItsTime(el, clientY) {
  const r = el.querySelector(".rec-track")?.getBoundingClientRect();
  return !!r && clientY >= r.top;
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
