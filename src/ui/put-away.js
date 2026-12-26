// 저장: where this goes (the owner, 10 December: "저장 눌렀을 때 네모가 뜨는데 우선 집이 맨 위에 최대 2줄, 처음엔 한 줄, 많아지면 두 줄,
// 옆으로 스크롤. 아래에는 노트들", "이 노트를 넣을까 아님 옆에 생성할까", "노트에 넣으면 새로운 종이가 아래에 생기고 거기에 넣어지게", "위에는
// 집만 볼 것인지 전체 그리고 방 볼 것인지", "비서가 말하는 것처럼"; 26 December: "이 글을 어디다가 놓을지 그 부분이 노트식으로 작은 종이, 즉
// A4 같은 거, 그거에 맞춘 그게 막 어디로 가고, 이걸 새로 만들고").
//
// The paper I was writing on becomes a small one in my hand. Drawn (or by a press on the place) it goes there: into a house,
// under another note's papers as its next one, or onto an empty place as a note of its own. It is kept already; this only says
// where it belongs, and one 되돌리기 takes it back.

import { h, icon, mount, openSheet, segmented, toast } from "./dom.js";
import { callLines } from "./string-line.js";
import { houseShape, housePlan } from "./house.js";
import { secretarySays } from "./secretary-face.js";
import { miniPaper, noteTile, blankTile } from "./mini-paper.js";
import { houses, addHouse, putInHouse, takeOutOfHouse, housesOf, HOUSE_COLORS, HOUSE_ICONS } from "../houses.js";
import { notes, quickNotes, keepNote, dropNote } from "../notes.js";
import { kindInfo } from "./kinds.js";
import { putNoteInto, noteRooms } from "./note-carry.js";
import { buzz } from "./chime.js";
import { reducedMotion } from "./theme.js";

const VIEWS = [["all", "전체"], ["houses", "집"], ["rooms", "방"]];
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** A house as 햇살's window shows it (ui/home-panel.js). on: the thing is in it. */
export function houseTile(house, { on = false, count = 0, onclick = null } = {}) {
  return h("button", { class: "house-tile" + (on ? " on" : ""), type: "button", data: { house: house.id }, "aria-pressed": String(on), "aria-label": `집 ${house.name}`, onclick },
    houseShape(house), h("span", { class: "house-name", text: house.name }), on ? h("span", { class: "house-count on", "aria-hidden": "true" }, icon("check")) : count > 0 && h("span", { class: "house-count", text: String(count) }));
}

/** Smoke from a house's chimney: something of it is being worked on (the owner, 26 December). Returns what stops it. */
export function smoke(shape) {
  const el = h("span", { class: "smoke", "aria-hidden": "true" }, h("i"), h("i"), h("i"));
  shape.append(el);
  return () => { el.classList.add("over"); setTimeout(() => el.remove(), 900); };
}

/** note: its entry; session, book: the open note; from: its paper on the screen; done(): after it was put somewhere. */
export function openPutAway(app, { note, session, book, from = null, done = () => {} }) {
  openSheet(app.root, "어디에 둘까요?", (sheet, close) => {
    const panel = sheet.closest(".panel") || sheet;
    panel.classList.add("putaway");
    const tones = new Map(quickNotes(app.store, (id) => housesOf(app.store, id).length > 0).map((n, i) => [n.id, i]));
    const tone = (n) => tones.get(n.id) ?? null;
    // The paper in my hand.
    const paper = h("div", { class: "pa-paper", id: "putaway-paper", role: "img", "aria-label": note.title || "이 노트" }, miniPaper(note, { wide: 6.6, tone: tone(note) }));
    const view = h("div", { class: "pa-view" });
    let which = "all";
    let busy = false;
    const ways = {}; // data-to → what happens there

    function draw() {
      for (const k of Object.keys(ways)) delete ways[k];
      const at = (key, el, go) => { el.dataset.to = key; ways[key] = go; el.addEventListener("click", () => send(key)); return el; };
      const mine = houses(app.store);
      const inThem = new Set(housesOf(app.store, note.id).map((x) => x.id));
      const others = notes(app.store).filter((n) => n.id !== note.id);
      const rows = [];
      if (which !== "rooms") rows.push(h("div", { class: "pa-houses" + (mine.length > 7 ? " two" : ""), id: "putaway-houses" },
        mine.map((x) => at("house:" + x.id, houseTile(x, { on: inThem.has(x.id) }), (el) => toHouse(x, el))),
        at("house-new", h("button", { class: "house-tile house-new", type: "button", id: "putaway-new-house", "aria-label": "집 짓기" }, housePlan(), h("span", { class: "house-name", text: "집 짓기" })), () => newHouse())));
      if (which === "all") rows.push(h("div", { class: "pa-notes", id: "putaway-notes" },
        at("new", blankTile("새 노트", { paper: note.paper, id: "putaway-own" }), (el) => alone(el)),
        others.slice(0, 40).map((n) => at("note:" + n.id, noteTile(n, { tone: tone(n) }), (el) => toNote(n, el)))));
      if (which === "rooms") rows.push(h("div", { class: "pa-rooms", id: "putaway-rooms" }, noteRooms(app).map((r) => at("room:" + r.id, h("button", { class: "pa-room", type: "button", data: { room: r.id } },
        h("span", { class: "pa-sign" }, icon(kindInfo(r.kind)?.icon || "lines")), h("b", { text: r.name })), (el) => toRoom(r, el)))));
      mount(view, rows);
    }
    const chips = segmented(VIEWS.map(([k, name]) => [k, name, "putaway-" + k]), which, (v) => { which = v; draw(); }, "putawayView");
    chips.classList.add("pa-chips");
    sheet.append(h("div", { class: "pa-top" }, secretarySays("어디에 둘까요?")), chips, view, h("div", { class: "pa-hand" }, paper));
    draw();
    // The paper on the screen becomes the small one.
    if (from?.isConnected && !reducedMotion() && paper.animate) {
      const a = from.getBoundingClientRect();
      const b = paper.getBoundingClientRect();
      if (a.width && b.width) paper.animate([{ transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top - b.top}px) scale(${a.width / b.width})`, transformOrigin: "50% 0" }, { transform: "none", transformOrigin: "50% 0" }], { duration: 460, easing: EASE });
    }

    // Where it can go: the line runs from the paper to each place in turn, the nearest first.
    requestAnimationFrame(() => {
      const p = paper.getBoundingClientRect();
      if (p.width) callLines([...view.querySelectorAll("[data-to]")].slice(0, 12), { from: { x: p.left + p.width / 2, y: p.top }, wait: 260, step: 45, pull: 4 });
    });

    // ---- drawn by a finger ----
    let grab = null;
    let over = null;
    const point = (el) => {
      if (over === el) return;
      over?.classList.remove("over");
      over = el;
      el?.classList.add("over");
      // (Over a house it draws itself in, so the house it goes into is seen.)
      paper.classList.toggle("small", !!el && !el.matches(".note-tile"));
      if (el) buzz(app, 5);
    };
    /** The place under the paper's middle, or the nearest one it all but touches. */
    function placeAt(x, y) {
      let best = null;
      for (const el of view.querySelectorAll("[data-to]")) {
        const r = el.getBoundingClientRect();
        const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
        if (d < 26 && (!best || d < best.d)) best = { d, el };
      }
      return best?.el || null;
    }
    paper.addEventListener("pointerdown", (e) => {
      if (busy || grab || e.button > 0) return;
      e.preventDefault();
      paper.setPointerCapture?.(e.pointerId);
      const r = paper.getBoundingClientRect();
      grab = { id: e.pointerId, x: e.clientX, y: e.clientY, mx: r.left + r.width / 2 - e.clientX, my: r.top + r.height * 0.3 - e.clientY, lean: 0, last: e.clientX };
      paper.classList.add("held");
    });
    paper.addEventListener("pointermove", (e) => {
      if (!grab || e.pointerId !== grab.id) return;
      grab.lean += (Math.max(-9, Math.min(9, (e.clientX - grab.last) * 1.6)) - grab.lean) * 0.25;
      grab.last = e.clientX;
      paper.style.transform = `translate(${e.clientX - grab.x}px, ${e.clientY - grab.y}px) rotate(${grab.lean.toFixed(2)}deg)`;
      point(placeAt(e.clientX + grab.mx, e.clientY + grab.my));
    });
    const up = (e) => {
      if (!grab || e.pointerId !== grab.id) return;
      grab = null;
      paper.classList.remove("held");
      const to = e.type === "pointerup" ? over : null;
      point(null);
      if (to) return void send(to.dataset.to);
      home();
    };
    paper.addEventListener("pointerup", up);
    paper.addEventListener("pointercancel", up);
    /** Back into my hand. */
    function home() {
      const was = paper.style.transform;
      paper.style.transform = "";
      if (was && !reducedMotion()) paper.animate?.([{ transform: was }, { transform: "none" }], { duration: 320, easing: EASE });
    }

    // ---- on its way ----
    async function send(key) {
      if (busy || !ways[key]) return;
      busy = true;
      try {
        await ways[key](view.querySelector(`[data-to="${key}"]`));
      } finally {
        busy = false;
      }
    }
    /** The paper goes to a place of the screen: { x, y (its middle), scale, fade, turn }. */
    async function go({ x, y, scale, fade = 1, turn = 0, ms = 420 }) {
      const was = paper.style.transform || "none";
      const r = paper.getBoundingClientRect();
      const now = new DOMMatrixReadOnly(getComputedStyle(paper).transform);
      const to = `translate(${now.e + x - r.left - r.width / 2}px, ${now.f + y - r.top - r.height / 2}px) scale(${scale}) rotate(${turn}deg)`;
      paper.style.transform = to;
      paper.style.opacity = String(fade);
      if (reducedMotion() || !paper.animate) return;
      await paper.animate([{ transform: was, opacity: 1 }, { transform: to, opacity: 1, offset: 0.82 }, { transform: to, opacity: fade }], { duration: ms, easing: EASE }).finished.catch(() => {});
    }
    const middle = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; };

    /** Into a house, through its door; what it was in already lets it go again. */
    async function toHouse(x, el) {
      const was = housesOf(app.store, note.id).some((y) => y.id === x.id);
      if (was) {
        takeOutOfHouse(app.store, note.id, x.id);
        changed();
        draw();
        return void toast(app.root, `'${x.name}'에서 뺐어요`, 3600, { label: "되돌리기", run: () => { putInHouse(app.store, note.id, x.id); changed(); } });
      }
      const shape = el.querySelector(".house-shape");
      const m = middle(shape);
      el.classList.add("taking");
      const stop = smoke(shape);
      await go({ x: m.x, y: m.y + m.h * 0.2, scale: 0.12, fade: 0 });
      putInHouse(app.store, note.id, x.id);
      changed();
      buzz(app, 8);
      el.classList.remove("taking");
      await wait(reducedMotion() ? 0 : 420);
      stop();
      close();
      toast(app.root, `'${x.name}' 집에 넣었어요`, 3600, { label: "되돌리기", run: () => { takeOutOfHouse(app.store, note.id, x.id); changed(); } });
    }
    const changed = () => { app.events.emit("notes"); done(); };

    /** Beside the others, a note of its own. */
    async function alone(el) {
      const sheetOf = el.querySelector(".mini");
      const m = middle(sheetOf);
      await go({ x: m.x, y: m.y, scale: m.w / paper.offsetWidth });
      el.classList.add("filled");
      buzz(app, 8);
      await wait(reducedMotion() ? 0 : 380);
      close();
      toast(app.root, "새 노트로 두었어요", 2200);
    }

    /** Under another note's papers, as its next one; that note opens there. */
    async function toNote(n, el) {
      const sheetOf = el.querySelector(".mini");
      const m = middle(sheetOf);
      paper.classList.add("under");
      el.classList.add("taking");
      await go({ x: m.x, y: m.y + 10, scale: m.w / paper.offsetWidth });
      buzz(app, 8);
      try {
        const at = await putNoteInto(app, { note, session, book }, { note: n });
        close();
        const was = dropNote(app.store, note.id);
        app.events.emit("notes");
        app.noteSee = at;
        app.go("n-" + n.id);
        toast(app.root, `'${n.title || "노트"}'에 새 종이로 넣었어요`, 5000, { label: "되돌리기", run: () => { keepNote(app.store, was); app.events.emit("notes"); app.go("n-" + was.id); } });
      } catch (err) {
        console.warn(err);
        paper.classList.remove("under");
        el.classList.remove("taking");
        home();
        toast(app.root, "넣지 못했어요. 다시 해 주세요", 3000);
      }
    }

    async function toRoom(r, el) {
      const m = middle(el);
      await go({ x: m.x, y: m.y, scale: 0.2, fade: 0 });
      try {
        await putNoteInto(app, { note, session, book }, { room: r });
        close();
        toast(app.root, `'${r.name}' 방에 놓았어요`, 5000, { label: "가 보기", run: () => app.go("r-" + r.id) });
      } catch (err) {
        console.warn(err);
        paper.style.opacity = "";
        home();
        toast(app.root, "놓지 못했어요. 그 방을 한 번 열었다가 다시 해 주세요", 3600);
      }
    }

    async function newHouse() {
      if (view.querySelector("#putaway-house-name")) return;
      const n = houses(app.store).length;
      const name = h("input", { class: "input", id: "putaway-house-name", maxLength: 30, placeholder: "집 이름", "aria-label": "새 집 이름" });
      const build = () => {
        const made = addHouse(app.store, { name: name.value, color: HOUSE_COLORS[n % HOUSE_COLORS.length][0], icon: HOUSE_ICONS[n % HOUSE_ICONS.length] });
        app.events.emit("houses");
        draw();
        send("house:" + made.id);
      };
      const form = h("div", { class: "pa-newhouse" }, name, h("button", { class: "btn small", type: "button", id: "putaway-house-go", text: "짓고 넣기", onclick: build }));
      name.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) build(); });
      home();
      view.prepend(form);
      name.focus();
    }
  });
}
