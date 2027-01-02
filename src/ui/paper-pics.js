// Photos lying on a paper of a note or a day of a writing room (the owner, 26 December: "사진은 그냥 거기 사진을 올리는 느낌으로 하는
// 거야. 그리고 사진 크기도 막 그런 거 잘 해주고", "텍스트 방에도 똑같이 적용"). Seen as it is, under the words' own layer; a press takes
// hold of it (the frame of ui/size-frame.js makes it larger and turns it, a drag moves it), a press elsewhere lets go. The words make way: what would lie on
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
import { buzz } from "./chime.js";
import { sendFilm, filmUrl, filmDoing, onFilms } from "./films.js";
import { sizeFrame } from "./size-frame.js";
import { spun, pulled, clickTurn, boxTurned, photoRise, cutPulled, cutMoved, isWhole, shownOf, WHOLE } from "../core/hold.js";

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
    this.cutting = false; // whether what is seen of it is being chosen
    this.frame = sizeFrame({ id: "pic-size", begin: () => this.take(), straight: () => this.upright(), tapped: (x, y) => this.tapFilm(this.held, x, y), per: () => this.zoom(), two: () => !this.cutting, calm: () => { if (this.drag?.by) { giveOff(); this.drag = null; this.render(); } } });
    this.tools = h("div", { class: "pic-tools", hidden: true });
    this.over.append(this.frame.el, this.tools);
    this.away = (e) => { if (this.held && ![this.els.get(this.held)?.grip, this.frame.el, this.tools].some((el) => el?.contains(e.target))) this.hold(null); };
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
    return { x: Math.max(0, Math.min(wide - w, pic.x * u)), y: Math.max(0, this.base(pic.ch) + pic.y * u), w, h: w * photoRise(pic, pic.cut), turn: (pic.turn || 0) / 10, cut: pic.cut || null };
  }
  /** What it takes of the paper, turned as it is. */
  taken(r) {
    if (!r.turn) return r;
    const [x, y, x1, y1] = boxTurned([r.x, r.y, r.x + r.w, r.y + r.h], r.turn);
    return { ...r, x, y: Math.max(0, y), w: x1 - x, h: y1 - Math.max(0, y) };
  }

  /** Where it lies on the paper itself, in rem from its corner: [x, y, width, turned by] (a small picture of the paper shows it there). */
  onPaper(pic) {
    if (!this.under.isConnected) return null;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const { layers } = this.editor;
    const r = this.rect(pic);
    return [layers.offsetLeft + r.x, layers.offsetTop + r.y, r.w].map((v) => Math.round((v / rem) * 100) / 100).concat(r.turn);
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
      if (this.held === id) this.hold(null);
    }
    let foot = 0;
    for (const pic of pics) {
      let el = this.els.get(pic.id);
      if (!el) {
        const img = h("img", { alt: "", draggable: "false" });
        el = { img, box: pic.video ? null : h("span", { class: "paper-pic" }, img), grip: this.grip(pic.id, pic.video), view: null };
        if (pic.video) this.film(el, pic);
        this.els.set(pic.id, el);
        this.under.append(el.box);
        this.frame.el.before(el.grip);
      }
      const src = this.picture(pic);
      if (el.img.getAttribute("src") !== src) el.img.src = src;
      if (this.drag?.id === pic.id) continue; // (it is under my finger)
      const r = this.rect(pic);
      this.stand(el, r);
      const t = this.taken(r);
      foot = Math.max(foot, t.y + t.h);
    }
    // The paper is at least as long as what lies on it.
    this.editor.draw.style.minHeight = foot && this.room() === null ? foot + this.lineHigh() * 0.5 + "px" : "";
  }
  /** A film on the paper: it is seen under the words as a photo is, and its ▶ and its line lie with what is pressed. */
  film(el, pic) {
    el.view = filmView({
      picture: el.img, over: el.grip, seconds: (pic.dur || 0) / 1000,
      find: () => filmUrl(this.app, this.session, pic.video), felt: () => buzz(this.app),
      say: (words) => toast(this.app.root, words, 3400),
    });
    el.view.key = pic.video;
    el.view.play.addEventListener("click", (e) => { e.stopPropagation(); el.view.press(); });
    el.view.doing(filmDoing(this.app, pic.video));
    el.box = el.view.el;
    el.box.classList.add("paper-pic");
    sendFilm(this.app, this.session, pic.video);
  }
  stand({ box, grip }, r, how = {}) {
    for (const el of [box, grip]) Object.assign(el.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px", rotate: r.turn ? r.turn + "deg" : "" });
    // Only a part of it is seen: the picture lies in its box as large as it is.
    const c = isWhole(r.cut) ? null : r.cut;
    box.classList.toggle("cut", !!c);
    for (const [k, v] of [["--cl", c && -c[0] / (c[2] - c[0])], ["--ct", c && -c[1] / (c[3] - c[1])], ["--cw", c && 1000 / (c[2] - c[0])], ["--ch", c && 1000 / (c[3] - c[1])]]) c ? box.style.setProperty(k, v * 100 + "%") : box.style.removeProperty(k);
    if (grip.dataset.id !== this.held) return;
    this.frame.stand(r, { turn: r.turn, turns: !how.two, part: this.cutting, round: 8 });
    // Its tools stay on the paper, under it and the bead that turns it.
    const t = this.taken(r);
    const half = (this.tools.offsetWidth || 190) / 2;
    const wide = this.editor.layers.offsetWidth;
    Object.assign(this.tools.style, { left: Math.max(half, Math.min(wide - half, r.x + r.w / 2)) + "px", top: t.y + t.h + (this.cutting ? 14 : 62) + "px" });
    if (this.ghost) {
      const at = this.whole(r);
      Object.assign(this.ghost.style, { left: at.x + "px", top: at.y + "px", width: at.w + "px", height: at.h + "px", rotate: r.turn ? r.turn + "deg" : "" });
    }
  }
  /** Where all of a photo would lie, the part that is seen staying where it is. */
  whole(r) {
    const c = r.cut || WHOLE;
    const w = (r.w * 1000) / (c[2] - c[0]);
    const tall = (r.h * 1000) / (c[3] - c[1]);
    const off = spun(((1000 - c[0] - c[2]) * w) / 2000, ((1000 - c[1] - c[3]) * tall) / 2000, r.turn);
    return { ...r, x: r.x + r.w / 2 + off[0] - w / 2, y: r.y + r.h / 2 + off[1] - tall / 2, w, h: tall, cut: null };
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
    const others = this.ink().pics().filter((p) => p.id !== but).map((p) => this.taken(this.rect(p)));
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
    const t = this.taken(r);
    const above = this.lines().filter((l) => l.words && l.y + l.h <= t.y + l.h * 0.5).at(-1);
    const ch = above ? this.editor.sheet.ids()[above.start + above.len - 1] || null : null;
    return { x: r.x / u, y: (r.y - this.base(ch)) / u, s: r.w / u, ch, turn: (r.turn || 0) * 10, cut: isWhole(r.cut) ? null : r.cut };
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
    for (const p of this.ink().pics().map((x) => this.taken(this.rect(x))).sort((a, b) => a.y - b.y)) if (p.y < y + 8 && p.y + p.h > y) y = p.y + p.h + GAP * u;
    // (As it was seen where it comes from: the part of it, and leaning as it did.)
    const seen = shownOf(photo);
    const rise = photoRise({ w, h: tall }, seen.cut);
    let width = Math.min(wide * FIRST, Math.max(w, wide * 0.4));
    if (most !== null && width * rise > most - y) {
      width = (most - y) / rise;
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
    const r = { x: (wide - width) / 2, y, w: width, h: width * rise, turn: (seen.turn || 0) / 10, cut: seen.cut || null };
    const made = picOps(this.session.clock, this.ink(), { src: photo.preview?.data || photo.src, w, h: tall, ...filmOf(photo), ...seen, ...(file ? { file } : {}), x: r.x / u, y: (y - this.base(ch)) / u, s: width / u, ch, by: this.session.memberId });
    const atoms = [...this.draws(made), ...this.makeRoom(this.taken(r))];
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
      const upright = this.rect(pic);
      const r = this.taken(upright);
      const on = this.lines().filter((l) => l.words && l.y + l.h * 0.5 > r.y && l.y + l.h * 0.5 < r.y + Math.min(r.h, this.lineHigh() * 1.6)).at(-1);
      if (!on || this.drag) continue;
      const ch = this.editor.sheet.ids()[on.start + on.len - 1];
      const y = on.y + on.h + GAP * this.unit();
      const atoms = this.draws(movePicOps(this.session.clock, this.ink(), pic.id, { ch, y: (y + upright.y - r.y - this.base(ch)) / this.unit() }));
      this.record([...atoms, ...this.makeRoom({ ...r, y })], true);
    }
    this.render();
  }

  // ---- in hand ----

  hold(id) {
    if (this.held === id) return;
    this.endCut();
    this.els.get(this.held)?.grip.classList.remove("held");
    this.held = this.readOnly() ? null : id;
    const el = this.els.get(this.held);
    this.tools.hidden = !el;
    if (!el) return void this.frame.stand(null);
    el.grip.classList.add("held");
    this.drawTools();
    this.stand(el, this.rect(this.ink().pic(id)));
    this.frame.play();
    document.activeElement?.closest?.(".sheet") && document.activeElement.blur();
  }
  /** What can be done with the one in hand. */
  drawTools() {
    const pic = this.ink().pic(this.held);
    if (!pic) return;
    const button = (name, label, sign, run) => h("button", { class: "pic-tool", type: "button", data: { pic: name }, onclick: (e) => { e.stopPropagation(); run(); } }, icon(sign), h("span", { text: label }));
    const { view } = this.els.get(pic.id);
    this.tools.classList.toggle("many", !this.cutting);
    this.tools.replaceChildren(...(this.cutting ? [
      button("whole", "전부 보이게", "full", () => { const was = this.rect(this.ink().pic(pic.id)); if (!isWhole(was.cut)) this.put(pic.id, was, this.kept(this.whole(was))); }),
      button("cut-done", "다 됐어요", "check", () => this.endCut()),
    ] : [
      view && this.wide && button("wide", "크게", "full", () => { const at = view.at; view.rest(); this.wide(this.ink().pic(pic.id), at); }),
      button("crop", "자르기", "crop", () => this.startCut()),
      this.copy && button("copy", "복사", "copy", () => this.copy(this.ink().pic(pic.id))),
      this.copy && button("cut", "잘라내기", "cut", () => { this.copy(this.ink().pic(pic.id)); this.drop(pic.id); toast(this.app.root, "잘라냈어요 · 비서에게도 있어요", 2800); }),
      button("drop", "지우기", "trash", () => this.drop(pic.id)),
    ]).filter(Boolean));
  }

  // 자르기, as on the whiteboard (board-room.js): all of it shows faintly, its sides are drawn in and out, and nothing is thrown away.
  startCut() {
    const el = this.els.get(this.held);
    if (!el) return;
    el.view?.rest();
    this.cutting = true;
    this.ghost = h("img", { class: "pic-ghost", src: el.img.src, alt: "", draggable: "false" });
    this.under.prepend(this.ghost);
    el.grip.classList.add("cutting");
    this.drawTools();
    this.stand(el, this.rect(this.ink().pic(this.held)));
    this.frame.play();
  }
  endCut() {
    if (!this.cutting) return;
    this.cutting = false;
    this.ghost?.remove();
    this.ghost = null;
    const el = this.els.get(this.held);
    el?.grip.classList.remove("cutting");
    if (!el) return;
    this.drawTools();
    this.stand(el, this.rect(this.ink().pic(this.held)));
  }

  /** On the paper and within what is left of it, its shape as it is. */
  kept(r) {
    const wide = this.editor.layers.offsetWidth;
    const most = this.room() ?? Infinity;
    const k = Math.min(1, wide / r.w, most / r.h);
    const [w, tall] = [r.w * k, r.h * k];
    const mid = [r.x + r.w / 2, r.y + r.h / 2];
    return { ...r, x: Math.max(0, Math.min(wide - w, mid[0] - w / 2)), y: Math.max(0, Math.min(most - tall, mid[1] - tall / 2)), w, h: tall };
  }
  /** The one in hand under a pull of its frame (ui/size-frame.js). */
  take() {
    const id = this.held;
    const pic = id && this.ink().pic(id);
    const el = this.els.get(id);
    if (!pic || !el || this.readOnly() || this.drag) return null;
    const was = this.rect(pic);
    const mid = [was.x + was.w / 2, was.y + was.h / 2];
    const wide = this.editor.layers.offsetWidth;
    const most = this.room() ?? Infinity;
    const drag = (this.drag = { id, was, now: was, moved: false });
    el.grip.classList.add("going");
    const go = (now, how) => { drag.now = now; drag.moved = true; this.stand(el, now, how); };
    const end = (keep) => {
      if (this.drag === drag) this.drag = null;
      el.grip.classList.remove("going");
      if (keep && drag.moved) this.put(id, was, drag.now);
      else this.render();
    };
    const least = (PIC_MIN * this.unit()) / was.w;
    const grown = (w, m, turn) => { const tall = (w * was.h) / was.w; return { ...was, x: m[0] - w / 2, y: m[1] - tall / 2, w, h: tall, turn }; };
    return {
      least, most: Math.max(1, 20000 / (was.w / this.unit())),
      scale: (k, right, low) => {
        const [sx, sy] = [right ? 1 : -1, low ? 1 : -1]; // (the corner that stays)
        // No farther than the paper goes, while it lies upright.
        if (!was.turn) k = Math.min(k, (right ? was.x + was.w : wide - was.x) / was.w, (low ? was.y + was.h : most - was.y) / was.h);
        else k = Math.min(k, wide / was.w, most / was.h);
        k = Math.max(least, k);
        const fix = spun((sx * was.w) / 2, (sy * was.h) / 2, was.turn);
        const to = spun((-sx * was.w * k) / 2, (-sy * was.h * k) / 2, was.turn);
        go(grown(was.w * k, [mid[0] + fix[0] + to[0], mid[1] + fix[1] + to[1]], was.turn));
      },
      turn: (deg) => { const turn = clickTurn(was.turn + deg); go({ ...was, turn }); return turn; },
      pinch: ({ k, r, from, to }) => {
        const o = this.editor.layers.getBoundingClientRect();
        const z = this.zoom();
        const [a, b] = [from, to].map(([x, y]) => [(x - o.left) / z, (y - o.top) / z]);
        k = Math.max(least, Math.min(k, wide / was.w));
        go(this.kept(grown(was.w * k, pulled(...mid, { k, r, ax: a[0], ay: a[1], dx: b[0] - a[0], dy: b[1] - a[1] }), clickTurn(was.turn + r, 6))), { two: true });
      },
      ...(this.cutting ? { cut: (x, y, dx, dy) => go(this.partOf(was, cutPulled(was.cut, x, y, dx / this.whole(was).w, dy / this.whole(was).h))) } : {}),
      drop: () => end(true),
      cancel: () => end(false),
    };
  }
  /** Another part of it seen: the picture stays where it lies. */
  partOf(was, cut) {
    const all = this.whole(was);
    const c = [cut[0], cut[1], cut[2], cut[3]];
    const w = ((c[2] - c[0]) * all.w) / 1000;
    const tall = ((c[3] - c[1]) * all.h) / 1000;
    const off = spun(((c[0] + c[2] - 1000) * all.w) / 2000, ((c[1] + c[3] - 1000) * all.h) / 2000, was.turn);
    return { ...was, x: all.x + all.w / 2 + off[0] - w / 2, y: all.y + all.h / 2 + off[1] - tall / 2, w, h: tall, cut: c };
  }
  /** The bead was tapped twice. */
  upright() {
    const pic = this.ink().pic(this.held);
    if (!pic?.turn) return;
    const was = this.rect(pic);
    this.put(pic.id, was, { ...was, turn: 0 });
  }
  /** A tap on a film that runs, or at its ▶, is the film's: it does not take it in hand. */
  tapFilm(id, x, y) {
    if (!this.els.get(id)?.view?.tapped(x, y)) return false;
    this.tapped = null;
    return true;
  }
  grip(id, video = null) {
    const el = h("div", { class: "pic-grip", role: "button", tabindex: "0", "aria-label": video ? "영상" : "사진", data: { id, twice: "" } });
    // (Two taps: 자르기, as on the whiteboard. The first takes it in hand.)
    el.addEventListener("click", (e) => {
      if (this.held === id || this.tapFilm(id, e.clientX, e.clientY)) return;
      this.hold(id);
      this.tapped = { id, t: e.timeStamp, x: e.clientX, y: e.clientY };
    });
    el.addEventListener("pointerdown", (e) => {
      if (this.held !== id || this.drag || e.button > 0 || e.target.closest(".film-foot .rec-play, .film-line")) return;
      e.preventDefault();
      e.stopPropagation();
      el.setPointerCapture?.(e.pointerId);
      const was = this.rect(this.ink().pic(id));
      this.drag = { id, by: e.pointerId, x: e.clientX, y: e.clientY, was, now: was, moved: false };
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
      // (In 자르기 the picture goes under its window.)
      if (this.cutting) {
        const all = this.whole(d.was);
        const [a, b] = spun(dx, dy, -d.was.turn);
        d.now = { ...d.was, cut: cutMoved(d.was.cut, -a / all.w, -b / all.h) };
      } else {
        d.now = { ...d.was, x: Math.max(0, Math.min(wide - d.was.w, d.was.x + dx)), y: Math.max(0, Math.min((most ?? Infinity) - d.was.h, d.was.y + dy)) };
        giveOver(e.clientX, e.clientY, { el, mark: "photo", name: "사진", src: this.ink().pic(id)?.src });
      }
      this.stand(this.els.get(id), d.now);
    });
    const up = (e) => {
      const d = this.drag;
      if (!d || d.id !== id || !d.by || e.pointerId !== d.by) return;
      this.drag = null;
      el.classList.remove("going");
      if (e.type !== "pointerup") giveOff();
      else if (giveDrop(this.app.root, () => this.copy(this.ink().pic(id)))) return void this.render();
      if (d.moved && e.type === "pointerup") return this.put(id, d.was, d.now);
      if (e.type === "pointerup" && !this.cutting && this.tapFilm(id, e.clientX, e.clientY)) return void this.render();
      const was = this.tapped;
      const again = e.type === "pointerup" && was?.id === id && e.timeStamp - was.t < 400 && Math.hypot(e.clientX - was.x, e.clientY - was.y) < 40;
      this.tapped = again || e.type !== "pointerup" ? null : { id, t: e.timeStamp, x: e.clientX, y: e.clientY };
      if (again && !this.readOnly()) return this.cutting ? this.endCut() : this.startCut();
      this.render();
    };
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    // (A second finger is for looking closer: what one finger began goes back.)
    el.addEventListener("touchstart", (e) => { if (e.touches.length > 1 && this.drag?.by) { giveOff(); this.drag = null; el.classList.remove("going"); this.render(); } }, { passive: true });
    return el;
  }
  /** Let go at a place: the lines it lay on close, the words there make way, and it is kept. */
  put(id, was, now) {
    // The words over it stay over it, unless it was carried past them: made larger or turned it goes down a little, so its
    // corners keep clear of them, rather than sending them under it.
    const [before, after] = [this.taken(was), this.taken(now)];
    const over = this.lines().filter((l) => l.words && l.y + l.h * 0.5 <= before.y).at(-1);
    const foot = over ? over.y + over.h : 0;
    if (after.y < foot && after.y + after.h / 2 > foot) now = { ...now, y: now.y + foot - after.y };
    const { atoms, closed } = this.closeRoom(before, id);
    // (Turned, it goes by what it takes of the paper: under the words as a whole, its corners with it.)
    const t = this.taken(now);
    const to = this.underWords({ ...t, y: Math.max(0, t.y - closed(t.y)) });
    const r = { ...now, y: now.y + to.y - t.y };
    const kept = this.draws(movePicOps(this.session.clock, this.ink(), id, this.placeOf(r)));
    this.record([...atoms, ...kept, ...this.makeRoom(this.taken(r))], false);
    this.render();
  }
  drop(id) {
    const pic = this.ink().pic(id);
    if (!pic) return;
    const { atoms } = this.closeRoom(this.taken(this.rect(pic)), id);
    this.record([...atoms, ...this.draws(dropPicOps(this.session.clock, this.ink(), id))], false);
    this.hold(null);
    this.render();
  }
}
