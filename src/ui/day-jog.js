// The text room's date button (the owner, 5 December night: "그 한 버튼을 스와이프하면… 날짜마다 가는 거로…
// 조금만 스와이프하면 조금씩… 텍스트 적다가 좀 아래나 위로 가는 용도… 꾹 누르면 무슨 날짜로 갈지 뜨고… 텍스트로
// 내가 설정하는 거… 검색… 맨 왼쪽에는 달력이 있어서… 미리 볼 수 있고… 거기로 가는 버튼").
//
// One button in the bottom bar, a small calendar page with the day in view. Swiped, the page goes the
// way the finger goes, as when the page itself is pushed: a little (within FINE_PX) moves it GAIN times
// as far, a few lines, and let go it slides on a little; further, it goes a day at a time (every STEP_PX
// more), gliding to each day's top while a bubble over the button says which day and how it begins.
// However it was swiped, a finger kept there takes the page slowly on that way until it lets go (11 December:
// "그걸 유지하면.. 그게 좀 천천히 그리고 정확히 뭘 잘할 수 있는 속도로. 내려가게끔해주고").
// Back within the little, the days are let go of: the page returns to where it was. A hold opens the calendar
// at the day in view with what was written that day under it (5 December: "최근 말들 나오게 하지말고… 그날짜의
// 칸이 먼저나오고 그아래에.. 그날짜때 적은거"). A tap opens the chooser: a line to type a date or words in (4일, 어제, 12/4, 월요일, 바다…: core/day-find.js),
// the written days under it, found as it is typed; at its left a calendar whose days show their first
// lines, with 이 날로 가기.

import { h, icon, closeOnOutside, nextFrame } from "./dom.js";
import { rollTo } from "./motion.js";
import { reducedMotion } from "./theme.js";
import { findDays, firstLine, monthGrid, shiftDay } from "../core/day-find.js";
import { dayLabel, dayNamed } from "../core/time.js";

const FINE_PX = 34; // finger travel that only nudges the page
const STEP_PX = 40; // each further stretch: one more day
const GAIN = 3; // the page moves this many times the finger while nudging
const HOLD_MS = 450;
const SLOP_PX = 6;
const STILL_MS = 320; // kept still this long, the page goes on by itself
const STILL_PX = 4; // (a finger is never quite still)
const CREEP_LINES = [1.2, 3.2]; // lines a second: kept near where it began, kept far
const FINE_RATE = 0.42; // how much of the way the page goes each frame: following the finger
const DAY_RATE = 0.17; // gliding to a day (an ease that slows into place)

const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const chevron = (d) => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 10 7");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  return svg;
};

/**
 * kit: { app, body (the scrolling room body), list (.sheets), session, today(), textOf(day), reveal(day) →
 * Promise (the day's sheet is on the page, its writing read), editorOf(day), colorOf(memberId), hasOlder(),
 * showOlder() (the days before the first shown come onto the page), buzz() }.
 * Returns { button, close(), sync() }.
 */
export function dayJog(kit) {
  const { body, list, session } = kit;
  const num = h("b", { class: "jog-num", id: "jog-num" });
  const button = h("button", { class: "icon-btn day-jog", id: "day-jog", type: "button", data: { cap: "날짜" } },
    h("span", { class: "jog-face" },
      h("span", { class: "jog-page", "aria-hidden": "true" }, num),
      h("span", { class: "jog-arrows", "aria-hidden": "true" }, chevron("M1.5 5.2L5 1.8l3.5 3.4"), chevron("M1.5 1.8L5 5.2l3.5-3.4"))));

  // ---- where the page is: the days on it and the day in view -------------------------------------

  const sheets = () => [...list.querySelectorAll(":scope > .sheet")];
  const maxTop = () => Math.max(0, body.scrollHeight - body.clientHeight);
  /** The page's stops: each day's top (its date whole, a little air over it), then the end of the writing. */
  function stops() {
    const b = body.getBoundingClientRect();
    const pad = remPx() * 0.95;
    const max = maxTop();
    const out = [];
    for (const el of sheets()) {
      const top = clamp(body.scrollTop + el.getBoundingClientRect().top - b.top - pad, 0, max);
      const last = out[out.length - 1];
      if (last && Math.abs(top - last.top) < 4) {
        // Days that cannot come up to the top share the end of the page, which stands for the latest of them
        // (as the button's face does there).
        if (top >= max - 4) last.day = el.dataset.day;
        continue;
      }
      out.push({ day: el.dataset.day, top });
    }
    const last = out[out.length - 1];
    if (last && max - last.top > 4) out.push({ day: last.day, top: max, end: true });
    return out;
  }
  /**
   * The day one is at: at the end of the writing the last day (the one being written); else the day whose
   * sheet is at the top of what is seen (a little below the top, past the air over a date brought up).
   */
  function dayInView() {
    const all = sheets();
    if (!all.length) return kit.today();
    if (maxTop() - body.scrollTop < 4) return all[all.length - 1].dataset.day;
    const y = body.getBoundingClientRect().top + remPx() * 3;
    for (const el of all) if (el.getBoundingClientRect().bottom > y) return el.dataset.day;
    return all[all.length - 1].dataset.day;
  }
  const faceOf = (day) => String(Number(day.slice(8, 10)));
  let faceDay = null;
  /** The page shows `day`: its number rolls in, from below for a later day, from above for an earlier one. */
  function showFace(day) {
    if (day === faceDay) return;
    const back = faceDay !== null && day < faceDay;
    const first = faceDay === null;
    faceDay = day;
    num.dataset.dir = back ? "back" : "on";
    if (first) num.textContent = faceOf(day);
    else rollTo(num, faceOf(day));
    button.setAttribute("aria-label", `날짜, ${dayLabel(day, kit.today())}. 위아래로 밀면 옮겨 가고, 누르면 날짜를 찾아요`);
  }
  function sync() {
    // While days go by, or the page glides to one, the button shows that day (not each one passed).
    if ((drag?.mode === "day" && !drag.creep) || follow?.hold) return;
    showFace(dayInView());
  }
  let syncFrame = null;
  const onScroll = () => { syncFrame ||= nextFrame(() => { syncFrame = null; sync(); }); };
  body.addEventListener("scroll", onScroll, { passive: true });

  // ---- the page follows: one loop that eases the page toward where it should be -----------------

  let follow = null; // { target, rate, done, hold: the day the button shows meanwhile }
  let followStop = null;
  function followTo(target, rate, done = null, hold = null) {
    follow = { target: clamp(target, 0, maxTop()), rate, done, hold };
    if (reducedMotion()) return void settle();
    followStop ||= nextFrame(step);
  }
  function step() {
    followStop = null;
    if (!follow) return;
    const now = body.scrollTop;
    const gap = follow.target - now;
    if (Math.abs(gap) < 0.6) return void settle();
    body.scrollTop = now + gap * follow.rate;
    // A page that cannot go further (its end) has arrived.
    if (Math.abs(body.scrollTop - now) < 0.05) return void settle();
    followStop = nextFrame(step);
  }
  function settle() {
    if (!follow) return;
    const { target, done } = follow;
    follow = null;
    followStop?.();
    followStop = null;
    body.scrollTop = target;
    done?.();
    sync();
  }
  function stopFollowing() {
    if (!follow) return;
    follow = null;
    followStop?.();
    followStop = null;
    sync();
  }
  // A finger or a wheel on the page takes it back at once.
  const onPageTouch = (e) => { if (!button.contains(e.target) && !drag) stopFollowing(); };
  body.addEventListener("pointerdown", onPageTouch, { passive: true });
  body.addEventListener("wheel", onPageTouch, { passive: true });

  // ---- the bubble over the button while days go by -----------------------------------------------

  let bubble = null;
  let bubbleTimer = null;
  function showBubble(stop, dir) {
    clearTimeout(bubbleTimer);
    if (!bubble) {
      bubble = h("div", { class: "jog-bubble", id: "jog-bubble", role: "status", "aria-live": "polite" });
      document.body.append(bubble);
    }
    const today = kit.today();
    const named = stop.end ? "" : dayNamed(stop.day, today);
    const text = kit.textOf?.(stop.day) || "";
    const inner = h("div", { class: "jog-b-inner" + (dir > 0 ? " from-below" : dir < 0 ? " from-above" : "") },
      h("p", { class: "jog-b-date" }, h("span", { text: stop.end ? "지금 쓰는 곳" : dayLabel(stop.day, today) }), named && h("span", { class: "jog-b-ago", text: named })),
      h("p", { class: "jog-b-line", text: stop.end ? `${dayLabel(stop.day, today)} 맨 끝` : firstLine(text, 40) || (kit.drawn?.(stop.day) ? "(그림만 있는 날)" : "(아직 안 쓴 날)") }));
    bubble.replaceChildren(inner);
    bubble.classList.remove("going");
    const r = button.getBoundingClientRect();
    const w = bubble.offsetWidth;
    bubble.style.left = clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8) + "px";
    bubble.style.bottom = innerHeight - r.top + 10 + "px";
    bubble.style.setProperty("--tail", r.left + r.width / 2 - parseFloat(bubble.style.left) + "px");
  }
  function hideBubble(later = 0) {
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => {
      if (!bubble) return;
      const el = bubble;
      bubble = null;
      el.classList.add("going");
      setTimeout(() => el.remove(), 200);
    }, later);
  }

  // ---- the swipe ----------------------------------------------------------------------------------

  let drag = null;
  function baseAt(top) {
    const s = stops();
    let i = 0;
    for (let k = 0; k < s.length; k++) if (s[k].top <= top + 4) i = k;
    const line = remPx() * 1.75;
    return { s, i, inside: s.length > 0 && top > s[i].top + line * 1.5 };
  }
  function dayStep(n, dir) {
    let base = drag.base;
    let target = dir > 0 ? base.i + n : (base.inside ? base.i : base.i - 1) - (n - 1);
    // Past the first day shown: the days before it come onto the page first.
    if (target < 0 && kit.hasOlder?.()) {
      const before = body.scrollHeight;
      kit.showOlder();
      body.scrollTop += body.scrollHeight - before;
      drag.st0 += body.scrollHeight - before;
      drag.base = base = baseAt(drag.st0);
      target = (base.inside ? base.i : base.i - 1) - (n - 1);
    }
    target = clamp(target, 0, base.s.length - 1);
    const stop = base.s[target];
    if (!stop) return;
    const moved = drag.at !== target;
    drag.at = target;
    showBubble(stop, moved ? dir : 0);
    showFace(stop.day);
    if (moved) kit.buzz?.();
    followTo(stop.top, DAY_RATE, null, stop.day);
  }
  // ---- kept there: the page goes slowly on --------------------------------------------------------

  /** Waits for the finger to rest; then the page goes on, line by line, the way it was swiped. */
  function restSoon(y) {
    clearTimeout(drag.rest);
    drag.stillY = y;
    drag.rest = setTimeout(startCreep, STILL_MS);
  }
  function startCreep() {
    if (!drag) return;
    // A day still on its way comes first.
    if (follow && Math.abs(follow.target - body.scrollTop) > 2) return void (drag.rest = setTimeout(startCreep, 120));
    const dy = drag.stillY - drag.y0;
    if (Math.abs(dy) < SLOP_PX) return;
    stopFollowing();
    const far = clamp((Math.abs(dy) - SLOP_PX) / (FINE_PX * 2), 0, 1);
    const line = remPx() * 1.75;
    const creep = { dir: dy < 0 ? 1 : -1, v: (CREEP_LINES[0] + (CREEP_LINES[1] - CREEP_LINES[0]) * far) * line, top: body.scrollTop, at: performance.now(), stop: null };
    drag.creep = creep;
    hideBubble(260);
    button.classList.add("creeping");
    const go = () => {
      if (drag?.creep !== creep) return;
      const now = performance.now();
      creep.top += creep.dir * creep.v * Math.min(60, now - creep.at) / 1000;
      creep.at = now;
      if (creep.top < 0 && kit.hasOlder?.()) {
        const before = body.scrollHeight;
        kit.showOlder();
        creep.top += body.scrollHeight - before;
      }
      creep.top = clamp(creep.top, 0, maxTop());
      body.scrollTop = creep.top;
      creep.stop = nextFrame(go);
    };
    creep.stop = nextFrame(go);
  }
  /** The finger moves again: it goes on from where the page is now. */
  function endCreep(y) {
    const { creep } = drag;
    if (!creep) return;
    creep.stop?.();
    drag.creep = null;
    button.classList.remove("creeping");
    drag.st0 = body.scrollTop;
    if (drag.mode === "day") {
      // As at the first day's mark, so the next stretch is the next day from here.
      drag.y0 = y + creep.dir * (FINE_PX + 1);
      drag.base = baseAt(drag.st0);
      drag.n = 1;
      drag.n0 = 1;
      drag.at = -1;
    } else {
      drag.y0 = y + creep.dir * SLOP_PX;
      drag.st0 -= creep.dir * SLOP_PX * GAIN;
    }
  }

  button.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // The caret and the keyboard stay where they are: the page moves under them.
    e.preventDefault();
    if (drag) return;
    stopFollowing();
    try { button.setPointerCapture(e.pointerId); } catch { /* fine */ }
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: e.timeStamp, st0: body.scrollTop, moved: false, mode: null, n: 0, dir: 0, at: -1, base: null, track: [[e.timeStamp, e.clientY]] };
    drag.hold = setTimeout(() => {
      if (!drag || drag.moved) return;
      drag = null;
      kit.buzz?.();
      openChooser("month");
    }, HOLD_MS);
  });
  button.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.moved && Math.abs(e.clientY - drag.stillY) < STILL_PX) return;
    endCreep(e.clientY);
    const dy = e.clientY - drag.y0;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, dy) < SLOP_PX) return;
    if (!drag.moved) {
      drag.moved = true;
      clearTimeout(drag.hold);
      closeChooser();
      button.classList.add("rolling-page");
    }
    restSoon(e.clientY);
    drag.track.push([e.timeStamp, e.clientY]);
    if (drag.track.length > 6) drag.track.shift();
    if (Math.abs(dy) <= FINE_PX) {
      if (drag.mode === "day") {
        // Back within the little: the days are let go of.
        drag.mode = "fine";
        drag.at = -1;
        hideBubble();
        showFace(dayInView());
      }
      drag.mode = "fine";
      followTo(drag.st0 - dy * GAIN, FINE_RATE);
      return;
    }
    const dir = dy < 0 ? 1 : -1;
    const n = 1 + Math.floor((Math.abs(dy) - FINE_PX) / STEP_PX);
    if (drag.mode !== "day" || dir !== drag.dir) {
      drag.mode = "day";
      drag.dir = dir;
      drag.n = 0;
      drag.n0 = 0;
      drag.at = -1;
      drag.base = baseAt(drag.st0);
    }
    if (n !== drag.n) {
      drag.n = n;
      if (n > drag.n0) dayStep(n - drag.n0, dir);
    }
  });
  const letGo = (e, cancelled) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    clearTimeout(d.hold);
    clearTimeout(d.rest);
    d.creep?.stop?.();
    button.classList.remove("rolling-page", "creeping");
    if (!d.moved) {
      if (!cancelled && e.timeStamp - d.t0 < HOLD_MS) toggleChooser();
      return;
    }
    if (d.creep) return void sync(); // it stays where it has come to
    if (d.mode === "fine") {
      // It slides on a little, as a page let go does.
      const [t0, y0] = d.track[0];
      const v = (e.clientY - y0) / Math.max(1, e.timeStamp - t0); // px per ms, down is plus
      const on = clamp(-v * GAIN * 140, -remPx() * 12, remPx() * 12);
      if (!cancelled && Math.abs(v) > 0.2 && follow) follow.target = clamp(follow.target + on, 0, maxTop());
      sync();
      return;
    }
    if (d.mode === "day") {
      const stop = d.base?.s[d.at];
      hideBubble(520);
      if (!stop) return;
      const arrive = () => lightDay(stop.day, stop.end);
      if (follow) follow.done = arrive;
      else arrive();
    }
  };
  button.addEventListener("pointerup", (e) => letGo(e, false));
  button.addEventListener("pointercancel", (e) => letGo(e, true));
  // A click from the keyboard (Enter, Space) opens the chooser; a finger's is handled above.
  button.addEventListener("click", (e) => { if (e.detail === 0) toggleChooser(); });
  // A wheel over it nudges; the arrow keys nudge, PageUp and PageDown go a day.
  button.addEventListener("wheel", (e) => {
    e.preventDefault();
    followTo((follow?.target ?? body.scrollTop) + e.deltaY, FINE_RATE);
  }, { passive: false });
  button.addEventListener("keydown", (e) => {
    const line = remPx() * 1.75;
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      followTo((follow?.target ?? body.scrollTop) + (e.key === "ArrowUp" ? -3 : 3) * line, FINE_RATE);
    } else if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      const base = baseAt(body.scrollTop);
      const target = e.key === "PageDown" ? base.i + 1 : base.inside ? base.i : base.i - 1;
      const stop = base.s[clamp(target, 0, base.s.length - 1)];
      if (stop) followTo(stop.top, DAY_RATE, () => lightDay(stop.day, stop.end), stop.day);
    }
  });

  /** Arrived at a day: its date lights once in my colour. */
  function lightDay(day, end = false) {
    sync();
    if (end) return;
    const pill = list.querySelector(`.sheet[data-day="${day}"] > .day`);
    if (!pill) return;
    pill.classList.remove("arrived");
    void pill.offsetWidth;
    pill.classList.add("arrived");
    setTimeout(() => pill.classList.remove("arrived"), 950);
  }

  // ---- going to a day (from the chooser) -----------------------------------------------------------

  /** To a day's top, or to words in it (at: where they begin in the day's writing, len: how long). */
  async function goTo(day, at = null, len = 0) {
    await kit.reveal(day);
    await new Promise((r) => nextFrame(r));
    const el = list.querySelector(`.sheet[data-day="${day}"]`);
    if (!el) return;
    const b = body.getBoundingClientRect();
    let top = body.scrollTop + el.getBoundingClientRect().top - b.top - remPx() * 0.95;
    let flash = null;
    const editor = kit.editorOf(day);
    if (at !== null && editor) {
      const from = editor.caretRect(at);
      const to = editor.caretRect(at + Math.max(1, len));
      if (from) {
        const base = editor.layers.getBoundingClientRect();
        const z = editor.layers.offsetWidth ? base.width / editor.layers.offsetWidth : 1;
        const y = base.top + from.y * z;
        // The words a third of the way down what is seen (the day's date stays in sight when it can).
        top = Math.min(top + b.height * 0.5, body.scrollTop + y - b.top - b.height * 0.3);
        top = Math.max(top, body.scrollTop + el.getBoundingClientRect().top - b.top - remPx() * 0.95);
        const sameLine = to && Math.abs(to.y - from.y) < 2;
        flash = { x: from.x, y: from.y, w: sameLine ? Math.max(8, to.x - from.x) : null, h: from.h };
      }
    }
    showFace(day);
    followTo(top, DAY_RATE, () => {
      lightDay(day);
      if (flash && editor) flashWords(editor, flash);
    }, day);
  }
  /** Found words glow for a moment where they are on the page. */
  function flashWords(editor, f) {
    const mark = h("span", { class: "find-flash", "aria-hidden": "true" });
    mark.style.left = f.x - 2 + "px";
    mark.style.top = f.y + "px";
    mark.style.height = f.h + "px";
    mark.style.width = f.w === null ? `calc(100% - ${f.x - 2}px)` : f.w + 4 + "px";
    editor.layers.append(mark);
    setTimeout(() => mark.remove(), 1900);
  }

  // ---- the chooser -----------------------------------------------------------------------------------

  let chooser = null; // { el, close }
  const toggleChooser = () => (chooser ? closeChooser() : openChooser());
  function closeChooser() {
    chooser?.close();
  }
  const written = () => {
    const days = new Set(session.days());
    days.add(kit.today());
    return [...days].sort();
  };
  const entries = () => written().map((day) => ({ day, text: kit.textOf?.(day) || "" }));
  const writersOf = (day) => {
    const seen = new Map();
    for (const c of session.sheet(day)?.chars?.() || []) if (c.by && c.v.trim()) seen.set(c.by, (seen.get(c.by) || 0) + 1);
    return [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([by]) => by);
  };
  const dots = (day, max = 3) => h("span", { class: "df-dots" },
    writersOf(day).slice(0, max).map((by) => h("i", { style: { background: kit.colorOf(by) } })));

  function openChooser(first = "list") {
    if (chooser) return;
    const today = kit.today();
    const input = h("input", { class: "input df-q", id: "day-find-q", type: "search", enterkeyhint: "search", autocomplete: "off", spellcheck: false, placeholder: "날짜나 낱말로 찾기", "aria-label": "날짜나 글로 찾기" });
    const calButton = h("button", { class: "df-cal", id: "day-find-cal", type: "button", "aria-label": "달력", "aria-pressed": "false" }, icon("calendar"));
    const goButton = h("button", { class: "df-go", id: "day-find-go", type: "button", "aria-label": "찾기" }, icon("search"));
    const pane = h("div", { class: "df-pane", id: "day-find-body" });
    const el = h("div", { class: "day-find", id: "day-find", role: "dialog", "aria-label": "날짜로 가기" },
      h("div", { class: "df-head" }, calButton, h("label", { class: "df-field" }, input), goButton), pane);
    document.body.append(el);
    let view = "list";
    let month = null; // { y, m }
    let picked = null;

    function place() {
      const bar = button.closest(".toolbar") || button;
      const r = bar.getBoundingClientRect();
      const vv = window.visualViewport;
      const topSeen = vv ? vv.offsetTop : 0;
      el.style.bottom = innerHeight - r.top + 8 + "px";
      el.style.setProperty("--df-room", Math.max(180, r.top - topSeen - 16) + "px");
    }

    function drawList() {
      const found = findDays(input.value, entries(), today);
      const rows = [];
      const near = found.find((f) => f.how === "near");
      if (near) rows.push(h("p", { class: "df-note", text: `${dayLabel(near.asked, today)}에는 쓴 글이 없어요. 가까운 날이에요` }));
      for (const f of found) {
        // 오늘, 어제 and 그제 by their names over their date; from the third day on the whole date, its year over it.
        const named = dayNamed(f.day, today);
        const date = dayLabel(f.day, today);
        const line = f.hit
          ? h("span", { class: "df-line" }, f.hit.before, h("mark", { text: f.hit.match }), f.hit.after)
          : h("span", { class: "df-line", text: f.line || "(그림만 있는 날)" });
        rows.push(h("button", { class: "df-row" + (f.day === today ? " is-today" : ""), type: "button", data: { day: f.day }, onclick: () => choose(f.day, f.hit ? f.at : null, f.hit ? f.hit.match.length : 0) },
          h("span", { class: "df-when" }, h(named ? "b" : "span", { text: named || date.slice(0, 5) }), h(named ? "span" : "b", { text: named ? date : date.slice(6) })),
          line,
          dots(f.day)));
      }
      if (!found.length) rows.push(h("p", { class: "df-empty", text: input.value.trim() ? "찾는 날이 없어요" : "아직 쓴 날이 없어요" }));
      pane.replaceChildren(h("div", { class: "df-list", id: "day-find-list" }, rows));
    }

    function drawMonth() {
      const days = written();
      const has = new Set(days.filter((d) => (kit.textOf?.(d) || "").trim()));
      const drew = new Set(days.filter((d) => !has.has(d) && kit.drawn?.(d)));
      const first = days[0] || today;
      const [fy, fm] = first.split("-").map(Number);
      const [ty, tm] = today.split("-").map(Number);
      const { y, m } = month;
      const canBack = y * 12 + m > fy * 12 + fm;
      const canOn = y * 12 + m < ty * 12 + tm;
      const turn = (k) => {
        const n = y * 12 + (m - 1) + k;
        month = { y: Math.floor(n / 12), m: (n % 12) + 1 };
        drawMonth();
      };
      const cells = monthGrid(y, m).map((day) => {
        if (!day) return h("span", { class: "dfc blank" });
        const label = String(Number(day.slice(8)));
        if (day > today) return h("span", { class: "dfc later", text: label });
        const cls = "dfc" + (has.has(day) ? " written" : "") + (day === today ? " today" : "") + (day === picked ? " picked" : "");
        return h("button", { class: cls, type: "button", data: { day }, "aria-label": dayLabel(day, today), onclick: () => {
          if (picked === day && (has.has(day) || drew.has(day))) return void choose(day);
          picked = day;
          drawMonth();
        } }, h("span", { class: "dfc-n", text: label }), has.has(day) ? dots(day, 3) : drew.has(day) ? smallMark("dfc-ink", "0 0 16 10", "M1.5 7C4 2 6 2 7.5 5s4 3 7-2") : day > first && !days.includes(day) ? smallMark("dfc-none", "0 0 10 10", "M2.4 2.6Q5 4.6 7.6 7.4M7.5 2.5Q5.2 5.2 2.5 7.5") : null);
      });
      const grid = h("div", { class: "dfc-grid", id: "day-find-month" }, ["일", "월", "화", "수", "목", "금", "토"].map((w) => h("span", { class: "dfc-w", text: w })), cells);
      // Swiped sideways, the month turns.
      let sx = null;
      grid.addEventListener("pointerdown", (e) => { sx = [e.clientX, e.clientY]; });
      grid.addEventListener("pointerup", (e) => {
        if (!sx) return;
        const dx = e.clientX - sx[0];
        const dy = e.clientY - sx[1];
        sx = null;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          if (dx < 0 && canOn) turn(1);
          if (dx > 0 && canBack) turn(-1);
        }
      });
      const preview = picked ? previewOf(picked, has.has(picked), drew.has(picked)) : h("p", { class: "df-note", text: "날을 누르면 그날 글을 미리 볼 수 있어요" });
      pane.replaceChildren(
        h("div", { class: "dfc-head" },
          canBack ? h("button", { class: "dfc-turn", id: "day-find-prev", type: "button", "aria-label": "지난달", onclick: () => turn(-1) }, chevronSide(-1)) : h("span", { class: "dfc-turn" }),
          h("b", { class: "dfc-title", id: "day-find-title", text: `${y}년 ${m}월` }),
          canOn ? h("button", { class: "dfc-turn", id: "day-find-next", type: "button", "aria-label": "다음 달", onclick: () => turn(1) }, chevronSide(1)) : h("span", { class: "dfc-turn" })),
        grid,
        preview);
    }

    function previewOf(day, has, drew) {
      if (!has && drew) return h("div", { class: "df-preview", id: "day-find-preview" }, h("p", { class: "df-p-title", text: dayLabel(day, today) }), h("p", { class: "df-note", text: "그림을 그린 날이에요" }),
        h("button", { class: "btn small df-p-go", id: "day-find-goto", type: "button", onclick: () => choose(day) }, "이 날로 가기", icon("hideRight")));
      if (!has) return h("div", { class: "df-preview", id: "day-find-preview" }, h("p", { class: "df-p-title", text: dayLabel(day, today) }), h("p", { class: "df-note", text: "이 날은 쓴 글이 없어요" }));
      const names = writersOf(day).map((by) => session.room.member(by)?.name).filter(Boolean);
      const text = (kit.textOf?.(day) || "").split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 4).join("\n");
      return h("div", { class: "df-preview", id: "day-find-preview" },
        h("p", { class: "df-p-title" }, h("b", { text: dayLabel(day, today) }), names.length ? h("span", { text: " · " + names.join(", ") }) : null),
        h("p", { class: "df-p-text", text }),
        h("button", { class: "btn small df-p-go", id: "day-find-goto", type: "button", onclick: () => choose(day) }, "이 날로 가기", icon("hideRight")));
    }

    function show(next) {
      view = next;
      el.dataset.view = view;
      calButton.setAttribute("aria-pressed", String(view === "month"));
      if (view === "month") {
        const at = picked || dayInView();
        month ||= { y: Number(at.slice(0, 4)), m: Number(at.slice(5, 7)) };
        picked ||= at;
        drawMonth();
      } else drawList();
    }

    function choose(day, at = null, len = 0) {
      close();
      input.blur();
      goTo(day, at, len);
    }

    calButton.addEventListener("click", () => show(view === "month" ? "list" : "month"));
    goButton.addEventListener("click", () => {
      // 찾기: the found days stay; the keyboard steps back so they can be seen.
      input.blur();
      show("list");
    });
    input.addEventListener("input", () => { if (view !== "list") show("list"); else drawList(); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
        show("list");
      }
    });
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    const stopOutside = closeOnOutside((t) => el.contains(t) || button.contains(t), () => close(), el);
    const onResize = () => place();
    window.visualViewport?.addEventListener("resize", onResize);
    window.addEventListener("resize", onResize);
    function close() {
      if (chooser?.el !== el) return;
      chooser = null;
      stopOutside();
      document.removeEventListener("keydown", onKey);
      window.visualViewport?.removeEventListener("resize", onResize);
      window.removeEventListener("resize", onResize);
      button.setAttribute("aria-expanded", "false");
      el.classList.add("going");
      setTimeout(() => el.remove(), 180);
    }
    chooser = { el, close };
    button.setAttribute("aria-expanded", "true");
    place();
    show(first);
    // The days' writing is read as it comes (an old day may not be loaded yet), then listed again.
    Promise.all(written().flatMap((d) => [session.loadSheet(d).catch(() => null), session.load("k:" + d).catch(() => null)])).then(() => {
      if (chooser?.el === el) show(view);
    });
    // With a mouse (a computer) the line is ready for typing; on a phone the keyboard waits for a tap.
    if (matchMedia("(pointer: fine)").matches) input.focus({ preventScroll: true });
  }
  function smallMark(cls, box, d) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", box);
    svg.setAttribute("class", cls);
    svg.setAttribute("aria-hidden", "true");
    svg.innerHTML = `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>`;
    return svg;
  }
  const chevronSide = (dir) => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.innerHTML = `<path d="${dir < 0 ? "M14.5 6l-6 6 6 6" : "M9.5 6l6 6-6 6"}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
    return svg;
  };

  sync();
  return {
    button,
    sync,
    goTo,
    close() {
      closeChooser();
      stopFollowing();
      hideBubble();
      syncFrame?.();
      body.removeEventListener("scroll", onScroll);
      body.removeEventListener("pointerdown", onPageTouch);
      body.removeEventListener("wheel", onPageTouch);
      bubble?.remove();
    },
  };
}
