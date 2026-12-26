// One day's sheet: a drawn layer under a transparent input box.
//
// The drawn layer always shows the merged, latest text, with colours and
// carets. The input box takes the keyboard exactly as the browser delivers it
// (한글 composition, selection handles, paste). The box may lag behind while a
// syllable is being composed, so every character it shows is tracked by id.

import { chime, buzz } from "./chime.js";
import { h, icon, nextFrame } from "./dom.js";
import { MOTTO } from "./motto.js";
import { currentTheme, reducedMotion } from "./theme.js";
import { ROOT } from "../core/crdt.js";
import { diffText, spliceOps, mixToOps, lockedEdit } from "../core/edit.js";
import { memberColor, personColor, INK, splitWords, paintFor, paintCss, mixChoice } from "../core/paint.js";
import { dayKey, dayLabel } from "../core/time.js";
import { getSettings } from "../identity.js";

const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 24;
// Holding a sparkling word this long brings out the photo or the recording hidden in it (the owner, 28
// November: 2 s, then "1초", then "0.6초나 그렇게"; the touch is ours from its start, so the phone's own
// half-second long press never comes between).
const REVEAL_MS = 600;
const HOLD_SLOP_PX = 10;
// Letters erased one after another (none typed between, no longer pause than this) are one erasing:
// a photo that goes with the last of them brings back the ones of it erased in it (onAttGone).
const ERASE_RUN_MS = 3000;

/** The nearest box around el that scrolls up and down (or the page). */
function scrollerOf(el) {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === "auto" || oy === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement;
}

export class SheetEditor {
  /**
   * page: a paper of a note instead of a day's sheet (ui/paper-book.js): { label, hint } - no date on it, its words in plain
   * ink. onWritten(editor): after my own writing is on the page.
   */
  constructor({ app, session, day, isToday, zone, record, onCaret, tell, onReveal = () => {}, onSelect = () => {}, onDay = null, onAttGone = () => {}, page = null, onWritten = () => {} }) {
    this.page = page;
    this.onWritten = onWritten;
    this.onReveal = onReveal;
    this.onAttGone = onAttGone;
    this.erasing = null; // { ids: Set, at }: the letters erased in a row just now
    this.onDay = onDay;
    this.onSelect = onSelect;
    this.app = app;
    this.session = session;
    this.day = day;
    this.doc = "s:" + day;
    this.sheet = session.sheet(day);
    this.zone = zone;
    this.record = record;
    this.onCaret = onCaret;
    this.tell = tell;
    this.snap = { text: "", ids: [] };
    this.composing = false;
    this.lines = [];
    this.lineKeys = [];
    this.lineEls = [];
    this.authorCounts = new Map();
    this.caretEls = new Map();
    this.unshaped = [];
    this.lastTap = null;

    this.draw = h("div", { class: "draw", "aria-hidden": "true" });
    this.carets = h("div", { class: "carets", "aria-hidden": "true" });
    this.input = h("textarea", {
      class: "typing", id: "sheet-" + day, spellcheck: false, autocomplete: "off", autocapitalize: "off",
      "aria-label": page ? page.label : dayLabel(day) + "에 쓴 글", placeholder: page ? page.hint || "" : isToday ? MOTTO : "",
    });
    this.input.setAttribute("autocorrect", "off");
    this.layers = h("div", { class: "layers" }, this.draw, this.carets, this.input);
    this.paper = h("div", { class: "paper" }, this.layers);
    // The day's name; pressed, the day's own things (이 날 잠그기). A locked day shows its lock there.
    this.dayLock = h("span", { class: "day-lock", hidden: true });
    this.dayHead = page ? null : h("h2", { class: "day" + (onDay ? " pressable" : ""), role: onDay ? "button" : null, tabindex: onDay ? "0" : null,
      onclick: (e) => { if (onDay) { e.stopPropagation(); onDay(this, this.dayHead); } } },
      h("span", { class: "day-name", text: dayLabel(day) }), this.dayLock);
    this.el = h("section", { class: "sheet" + (isToday ? " today" : ""), data: { day } },
      this.dayHead,
      this.paper);

    const ta = this.input;
    ta.addEventListener("compositionstart", () => { this.composing = true; });
    ta.addEventListener("compositionend", () => {
      this.composing = false;
      queueMicrotask(() => { this.onInput(false); this.syncInput(); this.onWritten(this); });
    });
    ta.addEventListener("input", (event) => this.onInput(event.isComposing || this.composing));
    for (const type of ["keyup", "focus", "blur", "select"]) ta.addEventListener(type, () => this.caretMoved());
    // Written words carry no time labels: chosen (a long press or a double tap, as the phone does),
    // who wrote them and when is the first line of the row under them (text-room.js). A touch on
    // locked words says who locked them.
    //
    // A sparkling word, held 0.6 second, brings out its photo or its recording (the owner, 28 November:
    // "1초간 누르고 있으면… 여러 개랑 겹쳐서 안 나온다는 거였어"). A finger on it is ours from the start:
    // otherwise the phone's own long press (half a second) chose the word, put its copy menu there and
    // took the finger, and the hold never came to its end. So on it a tap puts the caret where it
    // touched, a double tap chooses the word, and a drag moves the page, all done here.
    ta.addEventListener("touchstart", (event) => {
      const t = event.touches.length === 1 ? event.touches[0] : null;
      if (t && this.sparkleAt(t.clientX, t.clientY)) event.preventDefault();
    }, { passive: false });
    let hold = null;
    const letGo = () => {
      clearTimeout(hold?.timer);
      hold?.glow?.classList.remove("charging");
      hold = null;
    };
    ta.addEventListener("pointerdown", (event) => {
      letGo();
      const { clientX: x, clientY: y } = event;
      this.downAt = { t: performance.now(), x, y };
      const glow = this.sparkleAt(x, y);
      if (glow) {
        glow.classList.add("charging");
        hold = { id: event.pointerId, x, y, last: y, glow, ours: event.pointerType !== "mouse", moved: false, shown: false, timer: setTimeout(() => {
          const att = this.sheet.attachments().find((a) => a.id === glow.dataset.att);
          glow.classList.remove("charging");
          if (hold) hold.shown = true;
          // With it, the first of its kind in these words: who hid it (one who changed it since is att's).
          if (att) this.onReveal(att, glow.getBoundingClientRect(), this.sheet.atts.get(glow.dataset.first) || att);
        }, REVEAL_MS) };
      }
      this.tellLock(x, y);
    });
    ta.addEventListener("pointermove", (event) => {
      if (!hold || event.pointerId !== hold.id) return;
      if (!hold.moved && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > HOLD_SLOP_PX) {
        clearTimeout(hold.timer);
        hold.glow.classList.remove("charging");
        hold.moved = true;
      }
      // The page moves with the finger (the phone does not, as the touch is ours).
      if (hold.moved && hold.ours) {
        scrollerOf(ta)?.scrollBy(0, hold.last - event.clientY);
        hold.last = event.clientY;
      }
    });
    ta.addEventListener("pointerup", (event) => {
      if (!hold || event.pointerId !== hold.id) return;
      const { ours, moved, shown, x, y } = hold;
      letGo();
      // A tap on a sparkling word: the caret goes where it touched (a second tap chooses the word: onTap).
      if (ours && !moved && !shown) this.caretAt(x, y);
    });
    ta.addEventListener("pointercancel", letGo);
    ta.addEventListener("pointerup", (event) => { this.onTap(event); this.caretMoved(); });
    this.onSelection = () => { if (document.activeElement === ta) this.caretMoved(); };
    document.addEventListener("selectionchange", this.onSelection);
  }

  destroy() {
    this.caretFrame?.();
    document.removeEventListener("selectionchange", this.onSelection);
    this.el.remove();
  }

  setReadOnly(readOnly) {
    this.input.readOnly = readOnly;
  }

  // ---- typing ----------------------------------------------------------------

  onInput(composing) {
    const next = this.input.value;
    if (next === this.snap.text) return;
    const { index, del, ins } = diffText(this.snap.text, next, this.input.selectionEnd);
    // 잠금: locked words stay as they are; the box goes back to the sheet.
    if (lockedEdit(this.sheet, this.snap.ids, index, del)) {
      const caret = Math.min(index, this.snap.text.length);
      this.input.value = this.snap.text;
      this.input.setSelectionRange(caret, caret);
      this.tell(this.sheet.dayLock() ? "잠긴 날이라 쓸 수 없어요" : "잠긴 글이라 고칠 수 없어요");
      return;
    }
    const now = Date.now();
    // What is hidden in the words now: a photo or recording that goes with the last of its letters is told.
    const there = del > 0 ? this.sheet.attachments().filter((a) => this.sheet.spanOf(a)) : [];
    const { ops, atoms, ids } = spliceOps(this.sheet, this.session.clock, { by: this.session.memberId, now }, this.snap.ids, index, del, ins, composing);
    this.snap = { text: next, ids };
    if (!ops.length) return;
    this.session.commit(this.doc, ops);
    this.record(atoms.map((atom) => ({ ...atom, doc: this.doc })), true);
    this.noteErased(atoms, ins, now);
    const gone = there.filter((a) => !this.sheet.spanOf(a));
    if (gone.length) this.onAttGone(gone, this.erasing.ids);
    this.onWritten(this);
  }

  /** Keeps the letters erased in a row (a new letter typed, or a pause, starts again). */
  noteErased(atoms, ins, now) {
    if (ins || !this.erasing || now - this.erasing.at > ERASE_RUN_MS) this.erasing = { ids: new Set(), at: now };
    for (const atom of atoms) if (atom.k === "del") for (const id of atom.ids) this.erasing.ids.add(id);
    this.erasing.at = now;
  }

  /** Brings the input box up to date with the sheet, unless a syllable is mid-composition. */
  syncInput() {
    if (this.composing) return;
    const text = this.sheet.text();
    const ids = this.sheet.ids();
    const ta = this.input;
    if (text === this.snap.text && ids.length === this.snap.ids.length && ids.every((id, i) => id === this.snap.ids[i])) return;
    const focused = document.activeElement === ta;
    const start = focused ? this.mapIndex(ta.selectionStart) : 0;
    const end = focused ? this.mapIndex(ta.selectionEnd) : 0;
    if (ta.value !== text) ta.value = text;
    this.snap = { text, ids: ids.slice() };
    if (focused) ta.setSelectionRange(start, end);
  }

  /** Where a position in the input box sits in the sheet's current text. */
  mapIndex(i) {
    return i <= 0 ? 0 : this.sheet.indexAfter(this.snap.ids[i - 1] ?? ROOT);
  }

  // ---- colour mixing ----------------------------------------------------------

  canMix() {
    const settings = getSettings(this.app.store);
    return settings.colors && settings.mixing && !this.input.readOnly && String(this.session.room.meta("kind") || "").startsWith("daily");
  }

  /**
   * A double tap chooses the word under it, as phones do, with colours on or off (the owner, 28
   * November: "색깔 없이랑 색깔 있이랑… 두 번 누르면 누구는 선택이 되고 안 되고"). Where the phone chose
   * it already nothing more is done; where it did not (a sparkling word, a phone that only moves the
   * caret), the word is chosen here. 섞기 is in the row under chosen words (mixChosen).
   */
  onTap(event) {
    const now = performance.now();
    // Only a tap counts: a press held (a long press chose a word, or a hold on a sparkle) or a drag is none.
    const down = this.downAt;
    if (!down || now - down.t > DOUBLE_TAP_MS || Math.hypot(event.clientX - down.x, event.clientY - down.y) > DOUBLE_TAP_PX) {
      this.lastTap = null;
      return;
    }
    const last = this.lastTap;
    this.lastTap = { t: now, x: event.clientX, y: event.clientY };
    if (!last || now - last.t > DOUBLE_TAP_MS || Math.hypot(event.clientX - last.x, event.clientY - last.y) > DOUBLE_TAP_PX) return;
    this.lastTap = null;
    const word = this.wordAt(event.clientX, event.clientY);
    if (!word) return;
    const ta = this.input;
    // Only while the caret still stands in that word (a tap elsewhere, or leaving the sheet, since
    // then is the person's newer wish).
    const choose = () => {
      if (!ta.isConnected || document.activeElement !== ta || ta.selectionStart !== ta.selectionEnd) return;
      if (ta.selectionStart < word.start || ta.selectionStart > word.end) return;
      ta.setSelectionRange(word.start, word.end);
      this.caretMoved();
    };
    requestAnimationFrame(choose);
    setTimeout(choose, 140);
  }

  /** The written word under a point of the screen as { start, end, anchor } in the text, or null. */
  wordAt(x, y) {
    const span = document.elementsFromPoint(x, y).find((el) => el.classList?.contains("w") && this.draw.contains(el));
    if (!span) return null;
    const word = splitWords(this.sheet.chars()).find((w) => w.anchor === span.dataset.anchor);
    return word ? { start: word.start, end: word.end, anchor: word.anchor, span } : null;
  }

  /** The place in the text nearest to a point of the screen (under the last line: its end). */
  indexAt(x, y) {
    let best = null;
    let foot = -Infinity;
    for (const span of this.draw.querySelectorAll(".w")) {
      for (const r of span.getClientRects()) {
        foot = Math.max(foot, r.bottom);
        const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
        const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
        const d = dy * 1000 + dx;
        if (!best || d < best.d) best = { d, span, x: Math.min(Math.max(x, r.left + 0.5), r.right - 0.5), y: (r.top + r.bottom) / 2 };
      }
    }
    if (!best || y > foot + 6) return this.input.value.length;
    const word = splitWords(this.sheet.chars()).find((w) => w.anchor === best.span.dataset.anchor);
    return word ? this.letterAt({ start: word.start, end: word.end, span: best.span }, best.x, best.y) : this.input.value.length;
  }

  /** The caret where the screen was touched, within the written word there (letter by letter). */
  caretAt(x, y) {
    const word = this.wordAt(x, y);
    if (!word) return;
    const at = this.letterAt(word, x, y);
    const ta = this.input;
    if (document.activeElement !== ta) ta.focus({ preventScroll: true });
    ta.setSelectionRange(at, at);
    this.caretMoved();
  }

  /** Between which letters of a written word a point of the screen lies. */
  letterAt(word, x, y) {
    const range = document.createRange();
    const walk = document.createTreeWalker(word.span, NodeFilter.SHOW_TEXT);
    let i = word.start;
    let best = { d: Infinity, at: word.start };
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      for (let o = 0; o < node.length; o++, i++) {
        range.setStart(node, o);
        range.setEnd(node, o + 1);
        const r = range.getBoundingClientRect();
        if (y < r.top - 2 || y > r.bottom + 2) continue;
        const dl = Math.abs(x - r.left);
        const dr = Math.abs(x - r.right);
        if (dl < best.d) best = { d: dl, at: i };
        if (dr < best.d) best = { d: dr, at: i + 1 };
      }
    }
    return Math.min(Math.max(best.at, word.start), word.end);
  }

  /** "가람 님이 11월 28일 오후 3:12에 썼어요" for the letters from ch to to (when the first of them was written). */
  wroteOf(ch, to) {
    const pos = this.sheet.view().before;
    const a = pos.get(ch);
    const b = pos.get(to);
    if (a === undefined || b === undefined) return "";
    const letters = this.sheet.chars().slice(Math.min(a, b), Math.max(a, b) + 1).filter((c) => !/\s/.test(c.v));
    const first = letters.reduce((p, c) => (!p || c.at < p.at ? c : p), null);
    if (!first) return "";
    const names = [...new Set(letters.map((c) => this.session.room.member(c.by)?.name || "누군가"))];
    const zone = this.zone();
    const date = dayLabel(dayKey(first.at, zone)).split(" ").slice(0, 2).join(" ");
    const time = new Intl.DateTimeFormat("ko-KR", { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(first.at);
    return `${names.join("·")} 님이 ${date} ${time}에 썼어요`;
  }

  /** The written words that share letters with ch..to (their first letters), in order. */
  wordsIn(ch, to) {
    const pos = this.sheet.view().before;
    const a = Math.min(pos.get(ch) ?? 0, pos.get(to) ?? 0);
    const b = Math.max(pos.get(ch) ?? 0, pos.get(to) ?? 0);
    const words = splitWords(this.sheet.chars());
    const ks = [];
    words.forEach((w, k) => { if (w.start <= b && w.end > a) ks.push(k); });
    return { words, ks };
  }

  /** What 섞기 would do to the chosen words now: { next, shows } (core/paint.js mixChoice), or null. */
  mixFor(ch, to) {
    if (!this.canMix()) return null;
    const { words, ks } = this.wordsIn(ch, to);
    if (!ks.length) return null;
    const theme = currentTheme();
    const colourOf = (by) => { const m = this.session.room.member(by); return m ? personColor(m, theme) : INK[theme]; };
    const level = this.sheet.mixLevel(words[ks[0]].anchor);
    const choice = mixChoice(words, ks[0], level, colourOf);
    // Several words: it shows when any of them would.
    if (!choice.shows) choice.shows = ks.slice(1).some((k) => mixChoice(words, k, this.sheet.mixLevel(words[k].anchor), colourOf).shows);
    return choice;
  }

  /**
   * 섞기 on the chosen words: each goes where the first goes next (the neighbours' colours seep in,
   * then one mixed colour, then their own again), with 띠리링, a little buzz and a swirl.
   */
  mixChosen(ch, to) {
    const choice = this.mixFor(ch, to);
    if (!choice) return false;
    const { words, ks } = this.wordsIn(ch, to);
    const anchors = ks.map((k) => words[k].anchor);
    const { ops, atoms } = mixToOps(this.sheet, this.session.clock, anchors, choice.next);
    if (!ops.length) return false;
    this.session.commit(this.doc, ops);
    this.record(atoms.map((atom) => ({ ...atom, doc: this.doc })), false);
    // 띠리링, a little buzz, and the colours swirl once in the words (the owner's "색이 섞이는 띠리링").
    chime(this.app);
    buzz(this.app, 10);
    requestAnimationFrame(() => {
      for (const anchor of anchors) {
        const el = this.draw.querySelector(`.w[data-anchor="${CSS.escape(anchor)}"]`);
        if (!el) continue;
        el.classList.add("swirl");
        setTimeout(() => el.classList.remove("swirl"), 750);
      }
    });
    return true;
  }

  // ---- drawing ----------------------------------------------------------------

  render() {
    const settings = getSettings(this.app.store);
    const theme = currentTheme();
    const room = this.session.room;
    const chars = this.sheet.chars();
    const texts = this.sheet.text().split("\n");
    const words = splitWords(chars);
    const options = {
      color: (by) => { const m = room.member(by); return m ? personColor(m, theme) : INK[theme]; },
      colors: settings.colors && !this.page, mixing: settings.mixing, ink: INK[theme], theme,
    };

    const lines = [];
    const counts = new Map();
    let start = 0;
    let w = 0;
    for (let li = 0; li < texts.length; li++) {
      const text = texts[li];
      const mine = [];
      while (w < words.length && words[w].line === li) mine.push(words[w++]);
      const paints = mine.map((word, k) => paintFor(word, mine[k - 1] || null, mine[k + 1] || null, { ...options, level: this.sheet.mixLevel(word.anchor) }));
      const key = text + "\u0001" + mine.map((word, k) => (word.start - start) + ":" + word.anchor + ":" + JSON.stringify(paints[k])).join("|");
      let el = this.lineKeys[li] === key ? this.lineEls[li] : null;
      if (!el) el = this.buildLine(text, start, mine, paints);
      for (const word of mine) counts.set(word.anchor, word.authors.length);
      let at = null;
      for (let i = start; i < start + text.length; i++) if (at === null || chars[i].at < at) at = chars[i].at;
      lines.push({ start, len: text.length, el, key, at });
      start += text.length + 1;
    }
    this.authorCounts = counts;
    this.lines = lines;
    this.lineKeys = lines.map((l) => l.key);
    this.lineEls = lines.map((l) => l.el);
    // Touch only the lines that changed; re-inserting a long unchanged line makes the browser lay it out again.
    const kids = this.draw.children;
    for (let i = 0; i < lines.length; i++) {
      if (kids[i] !== lines[i].el) this.draw.insertBefore(lines[i].el, kids[i] || null);
    }
    while (kids.length > lines.length) kids[kids.length - 1].remove();
    this.shapeWheels();

    this.markRanges();
    this.drawCarets();
  }

  /** A wheel is fitted to its word's shape, which is only known once the word is on the page. */
  shapeWheels() {
    for (const span of this.unshaped) {
      const box = span.getClientRects()[0];
      if (box && box.height > 0) span.style.backgroundImage = paintCss(span.paint, box.width / box.height).background;
    }
    this.unshaped = [];
  }

  buildLine(text, lineStart, words, paints) {
    const el = h("div", { class: "ln" });
    const segs = [];
    let at = 0;
    const plain = (upTo) => {
      if (upTo <= at) return;
      const node = document.createTextNode(text.slice(at, upTo));
      el.append(node);
      segs.push({ node, start: at, len: upTo - at });
      at = upTo;
    };
    words.forEach((word, k) => {
      const from = word.start - lineStart;
      const to = word.end - lineStart;
      plain(from);
      const paint = paints[k];
      const span = h("span", { class: "w", data: { paint: paint.k, level: String(this.sheet.mixLevel(word.anchor)), anchor: word.anchor } });
      const css = paintCss(paint);
      if (css.color) span.style.color = css.color;
      if (css.background) {
        span.classList.add("grad");
        span.style.backgroundImage = css.background;
        if (paint.k === "wheel" || paint.base?.k === "wheel") {
          span.paint = paint;
          this.unshaped.push(span);
        }
      }
      const before = this.authorCounts.get(word.anchor);
      if (paint.k === "wheel" && before !== undefined && before < 3 && !reducedMotion()) span.classList.add("spin");
      const node = document.createTextNode(text.slice(from, to));
      span.append(node);
      el.append(span);
      segs.push({ node, start: from, len: to - from });
      at = to;
    });
    plain(text.length);
    if (!text.length) el.append(h("span", { class: "z", text: "​" }));
    el.segs = segs;
    return el;
  }

  /** A touch on locked words says who locked them (once per lock until another is touched). */
  tellLock(x, y) {
    const span = document.elementsFromPoint(x, y).find((el) => el.classList?.contains("locked") && this.draw.contains(el));
    if (!span || this.toldLock === span.dataset.lock) return;
    this.toldLock = span.dataset.lock;
    const lock = this.sheet.locks().find((l) => l.id === span.dataset.lock);
    if (lock) this.tell(`${this.session.room.member(lock.by)?.name || "누군가"} 님이 잠근 글이에요`);
  }

  // ---- carets -----------------------------------------------------------------

  caretMoved() {
    const ta = this.input;
    const focused = document.activeElement === ta;
    this.onCaret(this, focused ? (ta.selectionStart > 0 ? this.snap.ids[ta.selectionStart - 1] ?? ROOT : ROOT) : null);
    // Carets are placed once a frame: a handle dragged through the words moves the selection many
    // times between two frames, and each placing measures the page.
    if (!this.caretFrame) this.caretFrame = nextFrame(() => { this.caretFrame = null; this.drawCarets(); });
    if (focused) this.onSelect(this);
  }

  /** The chosen words as { ch, to } (first and last letter ids), or null when nothing is chosen. */
  selectionRange() {
    const ta = this.input;
    const a = Math.min(ta.selectionStart, ta.selectionEnd);
    const b = Math.max(ta.selectionStart, ta.selectionEnd);
    if (a === b) return null;
    const ch = this.snap.ids[a];
    const to = this.snap.ids[b - 1];
    return ch && to ? { ch, to } : null;
  }

  /**
   * The word at the caret (or just before it) as { ch, to }; `at` past the end gives the
   * last word. Null on a sheet with no words.
   */
  wordAround(at = this.input.selectionStart) {
    const text = this.snap.text;
    let end = Math.min(Math.max(0, at), text.length);
    if (end < text.length && /\S/.test(text[end])) while (end < text.length && /\S/.test(text[end])) end++;
    else while (end > 0 && /\s/.test(text[end - 1])) end--;
    let start = end;
    while (start > 0 && /\S/.test(text[start - 1])) start--;
    if (start === end) return null;
    const ch = this.snap.ids[start];
    const to = this.snap.ids[end - 1];
    return ch && to ? { ch, to } : null;
  }

  /** The sparkling word under a point, if any. */
  sparkleAt(x, y) {
    return document.elementsFromPoint(x, y).find((el) => el.classList?.contains("sparkle") && this.draw.contains(el)) || null;
  }

  /**
   * What lies on the words: a hidden photo or recording makes them sparkle, a 표시 colours
   * them like a highlighter, a 잠금 greys them and puts a small lock after the last one.
   * Only classes and data change (and absolutely placed marks), so the drawn words keep
   * exactly the input box's layout.
   */
  /** The day's lock in its heading: who locked the whole day (or nothing). */
  drawDayLock() {
    if (this.page) return;
    const lock = this.sheet.dayLock();
    this.el.classList.toggle("day-locked", !!lock);
    this.dayLock.hidden = !lock;
    if (!lock) return;
    const name = this.session.room.member(lock.by)?.name || "누군가";
    const key = lock.id + ":" + name;
    if (this.dayLock.dataset.key === key) return;
    this.dayLock.dataset.key = key;
    this.dayLock.replaceChildren(icon("lock"), h("span", { text: `${name} 님이 잠근 날` }));
  }

  markRanges() {
    this.drawDayLock();
    for (const el of this.draw.querySelectorAll(".w.sparkle, .w.hl, .w.locked")) {
      el.classList.remove("sparkle", "sound", "changed", "hl", "locked", "lock-end");
      for (const k of ["att", "atts", "first", "hl", "lock"]) delete el.dataset[k];
      el.style.removeProperty("--spark");
      el.style.removeProperty("--spark-in");
    }
    const atts = this.sheet.attachments();
    const marks = this.sheet.marks();
    const locks = this.sheet.locks();
    if (!atts.length && !marks.length && !locks.length) return;
    const words = splitWords(this.sheet.chars());
    const span = (w) => this.draw.querySelector(`.w[data-anchor="${w.anchor}"]`);
    // A range lies on its letters left (Sheet.spanOf): its end letter deleted, it stays on the rest.
    const covered = (r) => {
      const s = this.sheet.spanOf(r);
      if (!s) return [];
      return words.filter((w) => w.end > s[0] && w.start <= s[1]).map(span).filter(Boolean);
    };
    for (const m of marks) for (const el of covered(m)) { el.classList.add("hl"); el.dataset.hl = m.c; }
    for (const l of locks) {
      const els = covered(l);
      for (const el of els) { el.classList.add("locked"); el.dataset.lock = l.id; }
      els[els.length - 1]?.classList.add("lock-end");
    }
    // A photo glows, a recording makes a wave under the words, in the colour of who hid it; one changed
    // since (another hidden in the same words) has the colour of who changed it inside (the owner, 3
    // December: "그 사람 색으로… 다른 사람이 건드리면 그 안에가 색깔이 바뀌어지고"). The newest comes out.
    const theme = currentTheme();
    const colourOf = (by) => { const m = this.session.room.member(by); return m ? personColor(m, theme) : INK[theme]; };
    const on = new Map(); // element → what is hidden in it, oldest first
    for (const a of atts) for (const el of covered(a)) (on.get(el) || on.set(el, []).get(el)).push(a);
    for (const [el, list] of on) {
      const shown = list[list.length - 1];
      const first = list.find((a) => a.kind === shown.kind);
      el.classList.add("sparkle");
      el.classList.toggle("sound", shown.kind === "sound");
      el.classList.toggle("changed", shown.by !== first.by);
      el.dataset.att = shown.id;
      el.dataset.first = first.id;
      el.dataset.atts = list.map((a) => a.id).join(" ");
      el.style.setProperty("--spark", colourOf(first.by));
      el.style.setProperty("--spark-in", colourOf(shown.by));
    }
  }

  /** Pixel position of the caret at `index`, relative to the layers box. */
  caretRect(index) {
    const lines = this.lines;
    if (!lines.length) return null;
    let li = lines.length - 1;
    while (li > 0 && lines[li].start > index) li--;
    const line = lines[li];
    const offset = Math.min(Math.max(index - line.start, 0), line.len);
    const base = this.layers.getBoundingClientRect();
    // On-screen distances, back in the page's own units when the page is zoomed.
    const z = this.layers.offsetWidth ? base.width / this.layers.offsetWidth : 1;
    if (!line.len) {
      const r = line.el.getBoundingClientRect();
      return { x: (r.left - base.left) / z, y: (r.top - base.top) / z, h: r.height / z };
    }
    const atEnd = offset >= line.len;
    const target = atEnd ? line.len - 1 : offset;
    const seg = line.el.segs.find((s) => target >= s.start && target < s.start + s.len);
    if (!seg) return null;
    const range = document.createRange();
    range.setStart(seg.node, target - seg.start);
    range.setEnd(seg.node, target - seg.start + 1);
    const rects = range.getClientRects();
    const r = rects[atEnd ? rects.length - 1 : 0] || range.getBoundingClientRect();
    return { x: ((atEnd ? r.right : r.left) - base.left) / z, y: (r.top - base.top) / z, h: r.height / z };
  }

  /** Where my caret is on the screen (client px: top, bottom), or null while I am not writing here. */
  caretOnScreen() {
    const ta = this.input;
    if (document.activeElement !== ta) return null;
    const rect = this.caretRect(this.mapIndex(ta.selectionEnd));
    if (!rect) return null;
    const base = this.layers.getBoundingClientRect();
    const z = this.layers.offsetWidth ? base.width / this.layers.offsetWidth : 1;
    return { top: base.top + rect.y * z, bottom: base.top + (rect.y + rect.h) * z };
  }

  drawCarets() {
    const theme = currentTheme();
    const ta = this.input;
    const wanted = new Map();
    if (document.activeElement === ta && ta.selectionStart === ta.selectionEnd && !ta.readOnly) {
      wanted.set("mine", { index: this.mapIndex(ta.selectionStart), color: "", mine: true });
    }
    for (const peer of this.session.peers) {
      const s = peer.state;
      if (peer.isMe || !s || s.d !== this.day || typeof s.i !== "string") continue;
      const member = this.session.room.member(s.m);
      if (!member) continue;
      wanted.set(peer.key, { index: this.sheet.indexAfter(s.i), color: personColor(member, theme), name: member.name });
    }
    for (const [key, el] of this.caretEls) {
      if (wanted.has(key)) continue;
      el.remove();
      this.caretEls.delete(key);
    }
    for (const [key, caret] of wanted) {
      const rect = this.caretRect(caret.index);
      if (!rect) continue;
      let el = this.caretEls.get(key);
      if (!el) {
        el = h("span", { class: "caret " + (caret.mine ? "mine" : "remote") }, !caret.mine && h("span", { class: "caret-name" }));
        this.caretEls.set(key, el);
        this.carets.append(el);
      }
      if (!caret.mine) {
        el.style.background = caret.color;
        el.firstChild.textContent = caret.name;
        if (el.dataset.index !== String(caret.index)) {
          el.classList.remove("moved");
          void el.offsetWidth;
          el.classList.add("moved");
        }
      }
      el.dataset.index = String(caret.index);
      el.style.left = rect.x + "px";
      el.style.top = rect.y + "px";
      el.style.height = rect.h + "px";
    }
  }
}
