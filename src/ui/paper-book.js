// The papers of a note as they lie on the screen (core/pages.js says what a paper is): one under another, each at the same
// width everywhere and only shown larger or smaller. A full one gives what does not fit to the next, which comes by itself
// (the owner, 10 December: "종이에 일정 텍스트를 넣으면 채워지면 새로운 거 뜨고"). A new one is drawn out from under the
// last by the finger, one at a time, and no blank ones pile up ("아래로 두 번 빠르게 연속 스크롤하면… 한 번 스크롤하기
// 전 자리로 다시 돌아오고 아래에 종이가 생기고", "진짜 삼성 노트 앱처럼"; 26 December, when any two quick flicks anywhere
// put one: "몇몇 번 하다 보면 2개가 추가되고… 내가 이딴 식으로 해 달라고는 안 했는데").
//
// text-room.js writes, draws and hides things on them as on a day's sheet; this only says which sheets there are and how
// they stand.

import { ROOT } from "../core/crdt.js";
import { moveTextOps } from "../core/edit.js";
import { keyBetween, pagesOf, pageOps, pageFact, paperOf, measures, FIRST_PAGE, MARGIN } from "../core/pages.js";
import { h, nextFrame } from "./dom.js";

const PULL_PX = 118; // the finger's way that draws the next paper all the way out
const READY = 0.6; // drawn out this far it stays when it is let go
const reduced = () => !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch { /* not every device buzzes */ } };

// Two flicks are one wish when the second begins this soon after the first, and each is this quick and this long.
const FLICKS_MS = 620;
const FLICK_SPEED = 0.55; // px a ms
const FLICK_PX = 45;

export function paperBook({ session }) {
  let host = null; // text-room.js: { editors, list, body, draw(), record(atoms), turned(atom), drawing() }
  const facts = () => [...session.room.facts].map(([k, op]) => [k, op.v]);
  const keys = () => pagesOf(facts(), session.days().filter((k) => !session.isLoaded("s:" + k) || hasSomething(k)));
  /** Whether there is anything on a paper (a paper emptied and taken away stays away). */
  function hasSomething(key) {
    return session.sheet(key).chars().length > 0 || (session.isLoaded("k:" + key) && (session.doc("k:" + key).strokes().length > 0 || session.doc("k:" + key).pics().length > 0));
  }
  const paper = () => paperOf(session.room.meta("paper"));
  const size = () => measures(paper());

  /** The papers' measures as the styles want them, on the column that holds them. */
  function dress(list) {
    const m = size();
    const { rule, kind } = paper();
    list.classList.add("book");
    list.dataset.rule = rule;
    list.dataset.kind = kind;
    for (const [k, v] of Object.entries({ w: m.w, h: m.h ?? 0, letters: m.size, line: m.line, top: MARGIN.top, side: MARGIN.side, foot: MARGIN.foot })) list.style.setProperty(`--pp-${k}`, v + (v ? "rem" : ""));
    list.classList.toggle("endless", m.h === null);
  }

  /** How much larger than laid out a paper is shown so it fills the width there is (never past a comfortable size). */
  function fit(body) {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    return Math.min(1.5, Math.max(0.6, body.clientWidth / ((size().w + 1.1) * rem)));
  }

  /** A new paper after `key` (the last one unless said). Returns its key. */
  function add(after = keys().at(-1), v = {}) {
    const all = keys();
    const i = all.indexOf(after);
    const key = keyBetween(after, all[i + 1] || null);
    // (The first paper is there without being said; once there are two, both are.)
    const ops = session.room.meta(pageFact(after)) ? [] : pageOps(session.clock, after);
    session.commit("room", [...ops, ...pageOps(session.clock, key, v)]);
    return key;
  }
  /** Takes a paper away with what is on it (never the only one). Returns { key, was } to put it back, or null. */
  function remove(key) {
    const all = keys();
    if (all.length < 2) return null;
    const was = session.room.meta(pageFact(key)) || {};
    session.commit("room", pageOps(session.clock, key, null));
    return { key, was, back: () => session.commit("room", pageOps(session.clock, key, was)) };
  }

  // ---- a full paper ----

  /** The first letter that stands below the paper's last line, or -1; the text's length: only an empty line does. */
  function firstOver(editor, m, rem) {
    const n = editor.sheet.chars().length;
    const under = (i) => { const r = editor.caretRect(i); return !!r && r.y + r.h > m.room * rem + 1.5; };
    if (!under(n)) return -1;
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (under(mid)) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }

  /**
   * After my own writing on it: what no longer fits goes to the top of the next paper, with the caret when it stood there.
   * Not while a syllable is being put together (the keyboard would lose it): it waits for its end.
   */
  function settle(editor, again = 0) {
    const m = size();
    if (m.h === null || !host || editor.composing || again > 40) return;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const cut = firstOver(editor, m, rem);
    if (cut < 0) return;
    const chars = editor.sheet.chars();
    const ta = editor.input;
    const mine = document.activeElement === ta;
    const caret = mine ? editor.mapIndex(ta.selectionEnd) : -1;
    const all = keys();
    const next = all[all.indexOf(editor.day) + 1];
    // Inside a paragraph what goes over goes on with it; at its beginning it is a paragraph of its own.
    const inside = cut > 0 && chars[cut - 1]?.v !== "\n";
    const runsOn = next && session.room.meta(pageFact(next))?.run === true;
    const key = next && (runsOn || !session.sheet(next).chars().length) ? next : add(editor.day, inside ? { run: true } : {});
    const ids = chars.slice(cut).map((c) => c.id);
    const from = editor.sheet;
    const to = session.sheet(key);
    const atoms = [];
    if (ids.length) {
      const made = moveTextOps(from, to, session.clock, { ids, after: ROOT });
      session.commit("s:" + key, made.to.ops);
      session.commit(editor.doc, made.from.ops);
      atoms.push(...made.from.atoms.map((a) => ({ ...a, doc: editor.doc })), ...made.to.atoms.map((a) => ({ ...a, doc: "s:" + key })));
    } else if (chars.at(-1)?.v === "\n") {
      // Only the new, empty line stood below: it is the next paper's first.
      const last = chars.at(-1);
      session.commit(editor.doc, [{ t: "vis", id: session.clock.next(), ch: last.id, n: from.get(last.id).rm + 1 }]);
      atoms.push({ k: "del", ids: [last.id], doc: editor.doc });
    }
    if (atoms.length) host.record(atoms);
    host.draw();
    const other = host.editors.get(key);
    editor.render();
    editor.syncInput();
    if (!other) return;
    other.render();
    other.syncInput();
    if (mine && caret >= cut) {
      const at = Math.max(0, caret - cut);
      other.input.focus({ preventScroll: true });
      other.input.setSelectionRange(at, at);
      other.caretMoved();
      nextFrame(() => host.see(other));
    }
    settle(other, again + 1);
  }

  /** The same as a step ↶ takes back. */
  function put(after, v) {
    const key = add(after, v);
    host?.turned({ k: "page", doc: "room", key });
    return key;
  }
  /** ↶ and ↷ over a paper put down. */
  function turn(atoms, dir) {
    for (const { key } of atoms) session.commit("room", pageOps(session.clock, key, dir === "undo" ? null : {}));
    host?.draw();
  }
  /** Left with more than one blank paper at its end, a note keeps one (never the only paper). */
  function tidy() {
    const all = keys();
    for (let i = all.length - 1; i > 0 && !hasSomething(all[i]) && !hasSomething(all[i - 1]); i--) session.commit("room", pageOps(session.clock, all[i], null));
  }

  // ---- the next paper, drawn out from under the last ----

  /** No more blank ones than one after a paper: a blank last paper is the new paper already. */
  const roomForOne = () => { const all = keys(); return all.length < 2 || hasSomething(all.at(-1)); };

  /**
   * At the end of the last paper a pull further draws the next one out from below, as far as the finger goes: seen
   * before it is there, and let go early it slides back. Two quick flicks on the last paper do the same, and I am back
   * where I was before the first. One wish, one paper. (While drawing it takes two fingers, as scrolling does.)
   */
  function watchFlicks(body) {
    let on = null; // the touch: { y, t, top, last (the last paper is the one in view), end (it began at the very end) }
    let before = null; // the quick flick just made on the last paper: { t, top }
    let sheet = null; // the paper coming: { el, far, at (0…1), ready }

    const middle = (touches) => [...touches].reduce((n, f) => n + f.clientY, 0) / touches.length;
    const down = (e) => {
      const need = host?.drawing?.() ? 2 : 1;
      if (e.touches.length !== need) return void (on = null, back());
      on = { y: middle(e.touches), need, t: performance.now(), top: body.scrollTop, last: pageAt(body, true) === keys().at(-1), end: body.scrollTop >= body.scrollHeight - body.clientHeight - 3 };
    };
    const move = (e) => {
      if (!on || e.touches.length !== on.need) return;
      const way = on.y - middle(e.touches);
      on.way = way;
      if (!on.end || size().h === null || (!sheet && (way < 6 || !roomForOne()))) return;
      sheet ||= comes(body);
      const at = Math.max(0, Math.min(1, way / PULL_PX));
      sheet.at = 1 - (1 - at) ** 1.6;
      sheet.el.style.translate = `0 ${(1 - sheet.at) * sheet.far}px`;
      const ready = at >= READY;
      if (ready !== sheet.ready) {
        sheet.ready = ready;
        sheet.el.classList.toggle("ready", ready);
        if (ready) buzz(8);
      }
    };
    const up = (e) => {
      const f = on;
      if (!f || e.touches.length >= f.need) return;
      on = null;
      const now = performance.now();
      const way = f.way ?? 0;
      const quick = way > FLICK_PX && way / (now - f.t) > FLICK_SPEED;
      const twice = quick && f.last && before && f.t - before.t < FLICKS_MS ? before : null;
      before = quick && f.last ? { t: now, top: twice ? twice.top : f.top } : null;
      if (size().h !== null && roomForOne() && (sheet ? sheet.ready || quick : twice)) {
        before = null;
        return void stays(body, twice ? twice.top : null);
      }
      back();
    };
    const drop = () => { on = null; back(); };

    /** The next paper, still under the edge of the screen. */
    function comes(body) {
      // (Laid over the empty end of the page, cut off at its edge: the page itself gets no longer and does not move.)
      const el = h("div", { class: "sheet coming", "aria-hidden": "true" }, h("div", { class: "paper" }));
      const last = host.editors.get(keys().at(-1)).el;
      el.style.top = last.offsetTop + last.offsetHeight + (parseFloat(getComputedStyle(host.list).rowGap) || 0) + "px";
      host.list.append(el);
      host.list.classList.add("pulling");
      const far = Math.max(60, body.getBoundingClientRect().bottom - el.getBoundingClientRect().top);
      el.style.translate = `0 ${far}px`;
      return { el, far, at: 0, ready: false };
    }
    function back() {
      const s = sheet;
      sheet = null;
      if (!s) return;
      const gone = () => { s.el.remove(); if (!sheet) host.list.classList.remove("pulling"); };
      if (reduced() || !s.el.animate) return void gone();
      const going = s.el.animate([{ translate: s.el.style.translate }, { translate: `0 ${s.far}px` }], { duration: 190, easing: "cubic-bezier(0.4, 0, 0.7, 0.4)", fill: "forwards" });
      going.onfinish = going.oncancel = gone;
    }
    /** It is there: the real one takes the place of the one that was coming, from where it had got to. */
    function stays(body, top) {
      const s = sheet || comes(body);
      sheet = null;
      const from = (1 - s.at) * s.far;
      const stood = body.scrollTop;
      const key = put(keys().at(-1));
      s.el.remove();
      host.list.classList.remove("pulling");
      host.draw();
      body.scrollTop = stood;
      if (!s.ready) buzz(8);
      const el = host.editors.get(key)?.el;
      if (el?.animate && !reduced()) el.animate([{ translate: `0 ${from}px` }, { translate: "0 -5px", offset: 0.68 }, { translate: "0 0" }], { duration: 300, easing: "cubic-bezier(0.22, 0.8, 0.3, 1)" });
      el?.classList.add("lit");
      setTimeout(() => el?.classList.remove("lit"), 1100);
      if (top === null) return;
      // Back where I was before the first flick. (The page still slides by itself after it; held for a moment it stops.)
      body.style.overflowY = "hidden";
      nextFrame(() => {
        body.style.overflowY = "";
        body.scrollTo({ top, behavior: reduced() ? "auto" : "smooth" });
      });
    }

    body.addEventListener("touchstart", down, { passive: true });
    body.addEventListener("touchmove", move, { passive: true });
    body.addEventListener("touchend", up, { passive: true });
    body.addEventListener("touchcancel", drop, { passive: true });
    return () => {
      back();
      body.removeEventListener("touchstart", down);
      body.removeEventListener("touchmove", move);
      body.removeEventListener("touchend", up);
      body.removeEventListener("touchcancel", drop);
    };
  }

  /** The paper one is looking at: the one with the caret (unless only what is seen counts), else the one under the middle of the screen. */
  function pageAt(body, seen = false) {
    if (!seen) for (const [key, e] of host?.editors || []) if (document.activeElement === e.input) return key;
    const r = body.getBoundingClientRect();
    const mid = r.top + r.height * 0.45;
    const all = keys();
    let best = all[0];
    for (const key of all) {
      const box = host?.editors.get(key)?.el.getBoundingClientRect();
      if (box && box.top <= mid) best = key;
    }
    return best;
  }

  return {
    attach: (h) => { host = h; },
    keys, paper, size, dress, fit, add, put, turn, tidy, remove, settle, watchFlicks, pageAt, hasSomething,
    first: () => keys()[0] || FIRST_PAGE,
    setPaper: (v) => session.commit("room", [{ t: "meta", id: session.clock.next(), k: "paper", v: { ...paper(), ...v } }]),
  };
}
