// The papers of a note as they lie on the screen (core/pages.js says what a paper is): one under another, each at the same
// width everywhere and only shown larger or smaller. A full one gives what does not fit to the next, which comes by itself
// (the owner, 10 December: "종이에 일정 텍스트를 넣으면 채워지면 새로운 거 뜨고"); two quick flicks downwards put a new one
// after the one I was on, and I am back where I was before the first ("아래로 두 번 빠르게 연속 스크롤하면… 한 번
// 스크롤하기 전 자리로 다시 돌아오고 아래에 종이가 생기고").
//
// text-room.js writes, draws and hides things on them as on a day's sheet; this only says which sheets there are and how
// they stand.

import { ROOT } from "../core/crdt.js";
import { moveTextOps } from "../core/edit.js";
import { keyBetween, pagesOf, pageOps, pageFact, paperOf, measures, FIRST_PAGE, MARGIN } from "../core/pages.js";
import { nextFrame } from "./dom.js";

// Two flicks are one wish when the second begins this soon after the first, and each is this quick and this long.
const FLICKS_MS = 620;
const FLICK_SPEED = 0.55; // px a ms
const FLICK_PX = 45;

export function paperBook({ session }) {
  let host = null; // text-room.js: { editors, list, body, draw(), record(atoms), say(text) }
  const facts = () => [...session.room.facts].map(([k, op]) => [k, op.v]);
  const keys = () => pagesOf(facts(), session.days().filter((k) => !session.isLoaded("s:" + k) || hasSomething(k)));
  /** Whether there is anything on a paper (a paper emptied and taken away stays away). */
  function hasSomething(key) {
    return session.sheet(key).chars().length > 0 || (session.isLoaded("k:" + key) && session.doc("k:" + key).strokes().length > 0);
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

  // ---- two quick flicks downwards ----

  function watchFlicks(body) {
    let from = null; // { y, t, top }: where the finger and the page were as it came down
    let last = null; // { t, top }: the flick just made, and where the page was before it
    const down = (e) => {
      from = e.touches.length === 1 ? { y: e.touches[0].clientY, t: performance.now(), top: body.scrollTop } : null;
    };
    const up = (e) => {
      const f = from;
      from = null;
      if (!f || e.touches.length) return;
      const now = performance.now();
      const way = f.y - e.changedTouches[0].clientY;
      const quick = way > FLICK_PX && way / (now - f.t) > FLICK_SPEED;
      if (!quick) return void (last = null);
      if (!last || f.t - last.t > FLICKS_MS) return void (last = { t: now, top: f.top });
      const top = last.top;
      last = null;
      flick(body, top);
    };
    const drop = () => { from = null; };
    body.addEventListener("touchstart", down, { passive: true });
    body.addEventListener("touchend", up, { passive: true });
    body.addEventListener("touchcancel", drop, { passive: true });
    return () => {
      body.removeEventListener("touchstart", down);
      body.removeEventListener("touchend", up);
      body.removeEventListener("touchcancel", drop);
    };
  }
  function flick(body, top) {
    // The page goes on sliding by itself after a flick; held still for a moment it stops there.
    body.style.overflowY = "hidden";
    body.scrollTop = top;
    const key = add(pageAt(body));
    host.draw();
    nextFrame(() => {
      body.style.overflowY = "";
      body.scrollTop = top;
      const el = host.editors.get(key)?.el;
      el?.classList.add("arrived");
      setTimeout(() => el?.classList.remove("arrived"), 1100);
    });
    host.say("새 종이를 놓았어요");
  }

  /** The paper one is looking at: the one with the caret, else the one under the middle of the screen. */
  function pageAt(body) {
    for (const [key, e] of host?.editors || []) if (document.activeElement === e.input) return key;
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
    keys, paper, size, dress, fit, add, remove, settle, watchFlicks, pageAt, hasSomething,
    first: () => keys()[0] || FIRST_PAGE,
    setPaper: (v) => session.commit("room", [{ t: "meta", id: session.clock.next(), k: "paper", v: { ...paper(), ...v } }]),
  };
}
