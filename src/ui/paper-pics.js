// Photos lying on a paper of a note or a day of a writing room (the owner, 26 December: "사진은 그냥 거기 사진을 올리는 느낌으로 하는
// 거야. 그리고 사진 크기도 막 그런 거 잘 해주고", "텍스트 방에도 똑같이 적용"). Seen as it is, under the words' own layer; a press takes
// hold of it (four corners for its size, a drag to move it), a press elsewhere lets go. The words make way: what would lie on
// it goes down by as many lines as it takes, and when it leaves the empty lines close again. One 되돌리기 takes a step back.

import { h, icon, toast } from "./dom.js";
import { giveOver, giveDrop, giveOff } from "./give.js";
import { ROOT } from "../core/crdt.js";
import { placeTextOps, lockedEdit } from "../core/edit.js";
import { picOps, movePicOps, dropPicOps, PIC_MIN } from "../core/paper-pics.js";
import { toBase64 } from "../core/b64.js";
import { newBlobId } from "../sync/blobs.js";
import { shareTake, holdFile, takeFile } from "./share-take.js";
import { filmOf } from "../core/film.js";
import { filmView } from "./film.js";
import { sendFilm, filmUrl, filmDoing, onFilms } from "./films.js";

const GAP = 45; // between the words and a photo, in hundredths of a letter's size
const FIRST = 0.7; // of the paper's width, as it is put down

/**
 * editor: the paper's (ui/editor.js); ink(), inkDoc: its drawing document; record(atoms, typing); room(): the px the writing has on
 * this paper, or null when it goes on for ever; nextPaper(): a new paper after this one → its PaperPics; copy(pic).
 */
export class PaperPics {
  constructor({ app, session, editor, ink, inkDoc, record, readOnly, room = () => null, nextPaper = null, copy = null, wide = null }) {
    Object.assign(this, { app, session, editor, ink, inkDoc, record, readOnly, room, nextPaper, copy, wide });
    this.stopFilms = onFilms(app, (key) => { for (const { view } of this.els.values()) if (view?.key === key) view.doing(filmDoing(app, key)); });
    this.under = h("div", { class: "paper-pics", "aria-hidden": "true" });
    this.over = h("div", { class: "pic-grips" });
    editor.layers.prepend(this.under);
    editor.layers.append(this.over);
    this.els = new Map(); // id → { img, grip }
    this.full = new Map(); // a full picture's name → its address here, or "reading"
    this.held = null; // the photo I have hold of
    this.away = (e) => { if (this.held && !this.els.get(this.held)?.grip.contains(e.target)) this.hold(null); };
    document.addEventListener("pointerdown", this.away, true);
  }

  close() {
    document.removeEventListener("pointerdown", this.away, true);
    this.stopFilms();
    for (const { view } of this.els.values()) view?.rest();
    for (const url of this.full.values()) if (url !== "reading") URL.revokeObjectURL(url);
    this.under.remove();
    this.over.remove();
  }

  // ---- measures: px of the writing's own box, unzoomed ----

  unit() { return parseFloat(getComputedStyle(this.editor.layers).fontSize) / 100; }
  zoom() { const el = this.editor.layers; return el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1; }
  /** The lines (paragraphs) as they stand: { y, h, start, len, words }. */
  lines() {
    const top = this.editor.layers.getBoundingClientRect().top;
    const z = this.zoom();
    const text = this.editor.sheet.text();
    return this.editor.lines.map((l) => {
      const r = l.el.getBoundingClientRect();
      return { y: (r.top - top) / z, h: r.height / z, start: l.start, len: l.len, words: !!text.slice(l.start, l.start + l.len).trim() };
    });
  }
  lineHigh() { return parseFloat(getComputedStyle(this.editor.layers).lineHeight) || 28; }
  /** Where y is counted from: under the line of its letter, or the top. */
  base(ch) {
    if (!ch || !this.editor.sheet.get(ch)) return 0;
    const r = this.editor.caretRect(this.editor.sheet.indexAfter(ch));
    return r ? r.y + r.h : 0;
  }
  rect(pic) {
    const u = this.unit();
    const wide = this.editor.layers.offsetWidth;
    const w = Math.min(pic.s * u, wide);
    return { x: Math.max(0, Math.min(wide - w, pic.x * u)), y: Math.max(0, this.base(pic.ch) + pic.y * u), w, h: (w * pic.h) / pic.w };
  }

  /** Where it lies on the paper itself, in rem from its corner: [x, y, width] (a small picture of the paper shows it there). */
  onPaper(pic) {
    if (!this.under.isConnected) return null;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const { layers } = this.editor;
    const r = this.rect(pic);
    return [layers.offsetLeft + r.x, layers.offsetTop + r.y, r.w].map((v) => Math.round((v / rem) * 100) / 100);
  }

  // ---- what is seen ----

  render() {
    const pics = this.ink().pics();
    const now = new Set(pics.map((p) => p.id));
    for (const [id, el] of this.els) {
      if (now.has(id)) continue;
      el.view?.rest();
      el.box.remove();
      el.grip.remove();
      this.els.delete(id);
      if (this.held === id) this.held = null;
    }
    let foot = 0;
    for (const pic of pics) {
      let el = this.els.get(pic.id);
      if (!el) {
        const img = h("img", { class: pic.video ? "" : "paper-pic", alt: "", draggable: "false" });
        el = { img, box: img, grip: this.grip(pic.id, pic.video), view: null };
        if (pic.video) this.film(el, pic);
        this.els.set(pic.id, el);
        this.under.append(el.box);
        this.over.append(el.grip);
      }
      const src = this.picture(pic);
      if (el.img.getAttribute("src") !== src) el.img.src = src;
      if (this.drag?.id === pic.id) continue; // (it is under my finger)
      const r = this.rect(pic);
      this.stand(el, r);
      foot = Math.max(foot, r.y + r.h);
    }
    // The paper is at least as long as what lies on it.
    this.editor.draw.style.minHeight = foot && this.room() === null ? foot + this.lineHigh() * 0.5 + "px" : "";
  }
  /** A film on the paper: it is seen under the words as a photo is, and its ▶ and its line lie with what is pressed. */
  film(el, pic) {
    el.view = filmView({
      picture: el.img, over: el.grip, seconds: (pic.dur || 0) / 1000,
      find: () => filmUrl(this.app, this.session, pic.video),
      say: (words) => toast(this.app.root, words, 3400),
    });
    el.view.key = pic.video;
    el.view.play.addEventListener("click", (e) => { e.stopPropagation(); el.view.toggle(); });
    el.view.doing(filmDoing(this.app, pic.video));
    el.box = el.view.el;
    el.box.classList.add("paper-pic");
    sendFilm(this.app, this.session, pic.video);
  }
  stand({ box, grip }, r) {
    for (const el of [box, grip]) Object.assign(el.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px" });
    // (Its tools stay on the paper beside a small photo at its edge.)
    const tools = grip.querySelector(".pic-tools");
    const half = (tools.offsetWidth || 190) / 2;
    const wide = this.editor.layers.offsetWidth;
    tools.style.left = Math.max(half, Math.min(wide - half, r.x + r.w / 2)) - r.x + "px";
  }
  /** Its full picture once it is here, until then the small one. */
  picture(pic) {
    const have = pic.file && this.full.get(pic.file);
    if (have && have !== "reading") return have;
    if (pic.file && !have) {
      this.full.set(pic.file, "reading");
      this.session.load("files").then((files) => takeFile(this.app, files, pic.file)).then((got) => {
        if (!got?.type?.startsWith("image/")) return void this.full.delete(pic.file);
        this.full.set(pic.file, URL.createObjectURL(new Blob([got.bytes], { type: got.type })));
        if (this.under.isConnected) this.render();
      }, () => this.full.delete(pic.file));
    }
    return pic.src;
  }

  // ---- the words make way ----

  write(made) {
    if (!made.ops.length) return [];
    this.session.commit(this.editor.doc, made.ops);
    this.editor.render();
    this.editor.syncInput();
    return made.atoms.map((a) => ({ ...a, doc: this.editor.doc }));
  }
  draws(made) {
    this.session.commit(this.inkDoc, made.ops);
    return made.atoms.map((a) => ({ ...a, doc: this.inkDoc }));
  }
  blank(n, index) {
    const ids = this.editor.sheet.ids();
    if (n < 1 || lockedEdit(this.editor.sheet, ids, index, 0)) return [];
    return this.write(placeTextOps(this.editor.sheet, this.session.clock, { text: "\n".repeat(Math.min(n, 200)) }, { after: index > 0 ? ids[index - 1] : ROOT, by: this.session.memberId }));
  }
  /** Words that would lie on it go under it, and there is a line to go on writing on below it. Returns the atoms. */
  makeRoom(r) {
    const high = this.lineHigh();
    const lines = this.lines();
    const on = lines.find((l) => l.words && l.y + l.h * 0.5 > r.y && l.y < r.y + r.h - 1);
    if (on) return this.blank(Math.ceil((r.y + r.h - on.y) / high - 0.05), on.start);
    if (lines.some((l) => l.words && l.y >= r.y + r.h - 1)) return [];
    const last = lines.at(-1);
    let n = Math.ceil((r.y + r.h - (last ? last.y : 0)) / high - 0.05);
    const most = this.room();
    if (most !== null) n = Math.min(n, Math.floor((most - (last ? last.y + last.h : high)) / high));
    return this.blank(n, this.editor.sheet.ids().length);
  }
  /** The empty lines it lay on close (not those under another photo). Returns { atoms, closed(y): how far what was at y came up }. */
  closeRoom(r, but) {
    const others = this.ink().pics().filter((p) => p.id !== but).map((p) => this.rect(p));
    const ids = this.editor.sheet.ids();
    const gone = [];
    for (const l of this.lines()) {
      const mid = l.y + l.h / 2;
      if (l.words || l.len || mid < r.y || mid > r.y + r.h + l.h * 0.5 || others.some((o) => mid > o.y && mid < o.y + o.h)) continue;
      const at = l.start < ids.length ? l.start : l.start - 1;
      if (at >= 0 && !gone.some((g) => g.at === at) && !lockedEdit(this.editor.sheet, ids, at, 1)) gone.push({ at, y: l.y, h: l.h });
    }
    if (!gone.length) return { atoms: [], closed: () => 0 };
    const taken = gone.map((g) => ids[g.at]);
    this.session.clock.atLeast(this.editor.sheet.maxN);
    const atoms = this.write({ ops: taken.map((ch) => ({ t: "vis", id: this.session.clock.next(), ch, n: this.editor.sheet.get(ch).rm + 1 })), atoms: [{ k: "del", ids: taken }] });
    return { atoms, closed: (y) => gone.reduce((sum, g) => sum + (g.y + g.h / 2 < y ? g.h : 0), 0) };
  }
  /** A place on the screen as it is kept: counted from the last words above it. */
  placeOf(r) {
    const u = this.unit();
    const above = this.lines().filter((l) => l.words && l.y + l.h <= r.y + l.h * 0.5).at(-1);
    const ch = above ? this.editor.sheet.ids()[above.start + above.len - 1] || null : null;
    return { x: r.x / u, y: (r.y - this.base(ch)) / u, s: r.w / u, ch };
  }
  /** Beginning in the middle of a paragraph, it lies under it instead. */
  underWords(r) {
    const cut = this.lines().find((l) => l.words && l.y < r.y - 1 && l.y + l.h * 0.5 <= r.y && l.y + l.h > r.y + 1) || this.lines().find((l) => l.words && l.y < r.y - 1 && l.h > this.lineHigh() * 1.5 && l.y + l.h > r.y + 1);
    return cut ? { ...r, y: cut.y + cut.h } : r;
  }

  // ---- put down ----

  /** The letter a photo would come after now: the end of the paragraph with the caret, else the end of all. */
  spot() {
    const { input, sheet } = this.editor;
    const text = sheet.text();
    if (document.activeElement !== input) return null;
    const at = this.editor.mapIndex(input.selectionEnd);
    const end = text.indexOf("\n", at);
    return sheet.ids()[(end < 0 ? text.length : end) - 1] || null;
  }
  /** photo: { full: { bytes, type, w, h } | null, preview: { data, w, h } } (ui/photo.js photoFile), or { src, w, h, file }. */
  lay(photo, after = undefined) {
    if (this.readOnly()) return void toast(this.app.root, "이 방은 읽기만 할 수 있어요", 2400);
    const { sheet } = this.editor;
    if (sheet.dayLock?.()) return void toast(this.app.root, "잠긴 날에는 놓을 수 없어요", 2400);
    if (photo.video) photo = { ...photo, full: null };
    const w = photo.full?.w || photo.w || photo.preview.w;
    const tall = photo.full?.h || photo.h || photo.preview.h;
    const u = this.unit();
    const wide = this.editor.layers.offsetWidth;
    const words = this.lines().filter((l) => l.words).at(-1);
    const ids = sheet.ids();
    const ch = after && sheet.isVisible(after) ? after : words ? ids[words.start + words.len - 1] : null;
    const most = this.room();
    const top = () => (ch ? this.base(ch) + GAP * u : 0);
    // (Under photos already lying right there, not on them.)
    let y = top();
    for (const p of this.ink().pics().map((x) => this.rect(x)).sort((a, b) => a.y - b.y)) if (p.y < y + 8 && p.y + p.h > y) y = p.y + p.h + GAP * u;
    let width = Math.min(wide * FIRST, Math.max(w, wide * 0.4));
    if (most !== null && (width * tall) / w > most - y) {
      width = ((most - y) * w) / tall;
      if (width < wide * 0.35 && (ch || this.ink().pics().length) && this.nextPaper) return this.nextPaper()?.lay(photo);
      width = Math.max(width, PIC_MIN * u);
    }
    let file = photo.file || null;
    if (photo.full) {
      file = newBlobId();
      this.full.set(file, URL.createObjectURL(new Blob([photo.full.bytes], { type: photo.full.type })));
      this.app.blobs.put(file, photo.full.bytes, photo.full.type);
      holdFile(file, { data: toBase64(photo.full.bytes), type: photo.full.type });
    }
    const r = { x: (wide - width) / 2, y, w: width, h: (width * tall) / w };
    const made = picOps(this.session.clock, this.ink(), { src: photo.preview?.data || photo.src, w, h: tall, ...filmOf(photo), ...(file ? { file } : {}), x: r.x / u, y: (y - this.base(ch)) / u, s: width / u, ch, by: this.session.memberId });
    const atoms = [...this.draws(made), ...this.makeRoom(r)];
    this.record(atoms, false);
    if (file) shareTake(this.app, this.session, file);
    this.render();
    this.hold(made.id);
    this.els.get(made.id)?.grip.scrollIntoView({ block: "nearest", behavior: "smooth" });
    return made.id;
  }

  /** After my own writing: words written where a photo lies take it down with them. */
  settle() {
    for (const pic of this.ink().pics()) {
      const r = this.rect(pic);
      const on = this.lines().filter((l) => l.words && l.y + l.h * 0.5 > r.y && l.y + l.h * 0.5 < r.y + Math.min(r.h, this.lineHigh() * 1.6)).at(-1);
      if (!on || this.drag) continue;
      const ch = this.editor.sheet.ids()[on.start + on.len - 1];
      const y = on.y + on.h + GAP * this.unit();
      const atoms = this.draws(movePicOps(this.session.clock, this.ink(), pic.id, { ch, y: (y - this.base(ch)) / this.unit() }));
      this.record([...atoms, ...this.makeRoom({ ...r, y })], true);
    }
    this.render();
  }

  // ---- in hand ----

  hold(id) {
    if (this.held === id) return;
    this.els.get(this.held)?.grip.classList.remove("held");
    this.held = this.readOnly() ? null : id;
    const grip = this.els.get(this.held)?.grip;
    grip?.classList.add("held");
    if (grip) this.stand(this.els.get(id), this.rect(this.ink().pic(id)));
    if (grip) document.activeElement?.closest?.(".sheet") && document.activeElement.blur();
  }
  grip(id, video = null) {
    const button = (name, label, sign, run) => h("button", { class: "pic-tool", type: "button", data: { pic: name }, onclick: (e) => { e.stopPropagation(); run(); } }, icon(sign), h("span", { text: label }));
    const el = h("div", { class: "pic-grip", role: "button", tabindex: "0", "aria-label": video ? "영상" : "사진", data: { id } },
      ["nw", "ne", "sw", "se"].map((c) => h("i", { class: "pic-corner " + c, data: { corner: c } })),
      h("div", { class: "pic-tools" + (video ? " many" : "") }, video && this.wide && button("wide", "크게", "full", () => { const { view } = this.els.get(id); const at = view.at; view.rest(); this.wide(this.ink().pic(id), at); }), this.copy && button("copy", "복사", "copy", () => this.copy(this.ink().pic(id))), this.copy && button("cut", "잘라내기", "cut", () => { this.copy(this.ink().pic(id)); this.drop(id); toast(this.app.root, "잘라냈어요 · 비서에게도 있어요", 2800); }), button("drop", "지우기", "trash", () => this.drop(id))));
    el.addEventListener("click", (e) => { if (!e.target.closest(".pic-tools")) this.hold(id); });
    el.addEventListener("pointerdown", (e) => {
      if (this.held !== id || this.drag || e.button > 0 || e.target.closest(".pic-tools, .film-foot .rec-play, .film-line")) return;
      e.preventDefault();
      e.stopPropagation();
      el.setPointerCapture?.(e.pointerId);
      const was = this.rect(this.ink().pic(id));
      this.drag = { id, by: e.pointerId, x: e.clientX, y: e.clientY, was, now: was, corner: e.target.dataset?.corner || null, moved: false };
    });
    el.addEventListener("pointermove", (e) => {
      const d = this.drag;
      if (!d || d.id !== id || e.pointerId !== d.by) return;
      const z = this.zoom();
      const dx = (e.clientX - d.x) / z;
      const dy = (e.clientY - d.y) / z;
      if (!d.moved && Math.hypot(dx, dy) < 3) return;
      d.moved = true;
      el.classList.add("going");
      const wide = this.editor.layers.offsetWidth;
      const most = this.room();
      if (d.corner) {
        // By a corner: the one across from it stays.
        const [left, up] = [d.corner.includes("w"), d.corner.includes("n")];
        const k = d.was.h / d.was.w;
        const pull = ((left ? -dx : dx) + (up ? -dy : dy) * k) / (1 + k * k);
        let w = Math.max(PIC_MIN * this.unit(), Math.min(left ? d.was.x + d.was.w : wide - d.was.x, d.was.w + pull));
        w = Math.min(w, (up ? d.was.y + d.was.h : (most ?? Infinity) - d.was.y) / k);
        d.now = { x: left ? d.was.x + d.was.w - w : d.was.x, y: up ? d.was.y + d.was.h - w * k : d.was.y, w, h: w * k };
      } else d.now = { ...d.was, x: Math.max(0, Math.min(wide - d.was.w, d.was.x + dx)), y: Math.max(0, Math.min((most ?? Infinity) - d.was.h, d.was.y + dy)) };
      if (!d.corner) giveOver(e.clientX, e.clientY, { el, mark: "photo", name: "사진", src: this.ink().pic(id)?.src });
      this.stand(this.els.get(id), d.now);
    });
    const up = (e) => {
      const d = this.drag;
      if (!d || d.id !== id || e.pointerId !== d.by) return;
      this.drag = null;
      el.classList.remove("going");
      if (e.type !== "pointerup") giveOff();
      else if (giveDrop(this.app.root, () => this.copy(this.ink().pic(id)))) return void this.render();
      if (d.moved && e.type === "pointerup") this.put(id, d.was, d.now);
      else this.render();
    };
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    // (A second finger is for looking closer: what one finger began goes back.)
    el.addEventListener("touchstart", (e) => { if (e.touches.length > 1 && this.drag) { giveOff(); this.drag = null; el.classList.remove("going"); this.render(); } }, { passive: true });
    return el;
  }
  /** Let go at a place: the lines it lay on close, the words there make way, and it is kept. */
  put(id, was, now) {
    const { atoms, closed } = this.closeRoom(was, id);
    const r = this.underWords({ ...now, y: Math.max(0, now.y - closed(now.y)) });
    const kept = this.draws(movePicOps(this.session.clock, this.ink(), id, this.placeOf(r)));
    this.record([...atoms, ...kept, ...this.makeRoom(r)], false);
    this.render();
  }
  drop(id) {
    const pic = this.ink().pic(id);
    if (!pic) return;
    const { atoms } = this.closeRoom(this.rect(pic), id);
    this.record([...atoms, ...this.draws(dropPicOps(this.session.clock, this.ink(), id))], false);
    this.hold(null);
    this.render();
  }
}
