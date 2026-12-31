// 저장, as 비서's own window does it (the owner, 26 December, of the paper one had to draw to its place: "저장 이거 너무 불편해…
// 어디다 끌어당겨서 거기다 넣는 건데… 뭐 하라는 건지도 모르겠고… 다른 거 선택도 안 되고", "그냥 비서칸에서 약간 되는 그런 거고…
// 새 노트는 비서한테 그거 가는 건데"; 10 December: "집이 맨 위에 최대 2줄… 아래에는 노트들", "노트에 넣으면 새로운 종이가 아래에
// 생기고", "위에는 집만 볼 것인지 전체 그리고 방 볼 것인지", "비서가 말하는 것처럼").
//
// It is in 비서 already. A press only chooses: as many houses as I like, or under another note's papers, or a room; the one
// button says what will happen, and then the paper goes there ("애니메이션 잘 만들었는데"). One 되돌리기 takes it back.

import { h, icon, mount, openSheet, segmented, toast } from "./dom.js";
import { houseShape, housePlan } from "./house.js";
import { secretarySays } from "./secretary-face.js";
import { miniPaper, noteTile } from "./mini-paper.js";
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
  openSheet(app.root, "어디에 넣을까요?", (sheet, close) => {
    const panel = sheet.closest(".panel") || sheet;
    panel.classList.add("putaway");
    const tones = new Map(quickNotes(app.store, (id) => housesOf(app.store, id).length > 0).map((n, i) => [n.id, i]));
    const tone = (n) => tones.get(n.id) ?? null;
    const view = h("div", { class: "pa-view" });
    let which = "all";
    let busy = false;
    // What is chosen: the houses it will be in, and where its papers go: null (a note of its own), { note } or { room }.
    const was = new Set(housesOf(app.store, note.id).map((x) => x.id));
    let inHouses = new Set(was);
    let place = null;
    const go = h("button", { class: "btn", type: "button", id: "putaway-go", onclick: () => put() });

    const added = () => houses(app.store).filter((x) => inHouses.has(x.id) && !was.has(x.id));
    const left = () => houses(app.store).filter((x) => !inHouses.has(x.id) && was.has(x.id));
    /** What the button will do, in words. */
    function says() {
      if (place?.note) return `'${place.note.title || "이름 없음"}' 뒤에 붙이기`;
      if (place?.room) return `'${place.room.name}' 방에 놓기`;
      const [more, less] = [added(), left()];
      if (more.length) return more.length > 1 ? `집 ${more.length}곳에 넣기` : `'${more[0].name}' 집에 넣기`;
      if (less.length) return less.length > 1 ? `집 ${less.length}곳에서 빼기` : `'${less[0].name}' 집에서 빼기`;
      return "비서에 두기";
    }
    const tick = () => h("span", { class: "pa-tick", "aria-hidden": "true" }, icon("check"));
    /** Shows what is chosen on what stands there (nothing is made again: a press moves nothing on the screen). */
    function mark() {
      for (const el of view.querySelectorAll("[data-house]")) {
        const on = inHouses.has(el.dataset.house) && !place?.note;
        el.classList.toggle("on", on);
        el.setAttribute("aria-pressed", String(on));
      }
      for (const el of view.querySelectorAll("[data-place]")) {
        const on = el.dataset.place === (place?.note?.id || place?.room?.id || "");
        el.classList.toggle("on", on);
        el.setAttribute("aria-checked", String(on));
      }
      go.textContent = says();
    }
    const choose = (to) => {
      place = to;
      if (to?.note) inHouses = new Set(was); // (none is shown chosen then, so none comes back chosen)
      buzz(app, 5);
      mark();
    };
    /** One of the places its papers can go, one at a time. */
    const asPlace = (el, id, to) => {
      el.dataset.place = id;
      el.setAttribute("role", "radio");
      el.append(tick());
      // (Pressed again it lets go: back to a note of its own.)
      el.addEventListener("click", () => choose(id && (place?.note?.id || place?.room?.id) === id ? null : to));
      return el;
    };

    function draw() {
      const rows = [];
      if (which !== "rooms") {
        const mine = houses(app.store);
        rows.push(h("div", { class: "pa-houses" + (mine.length > 7 ? " two" : ""), id: "putaway-houses" },
          mine.map((x) => {
            const el = houseTile(x, { onclick: () => {
              if (place?.note) place = null; // (put under another note it has no house of its own)
              else if (inHouses.has(x.id)) return void (inHouses.delete(x.id), buzz(app, 5), mark());
              inHouses.add(x.id);
              buzz(app, 5);
              mark();
            } });
            el.append(tick());
            return el;
          }),
          h("button", { class: "house-tile house-new", type: "button", id: "putaway-new-house", "aria-label": "집 짓기", onclick: () => newHouse() }, housePlan(), h("span", { class: "house-name", text: "집 짓기" }))));
      }
      if (which === "all") {
        const own = asPlace(noteTile(note, { tone: tone(note) }), "", null);
        own.id = "putaway-own";
        own.querySelector("em")?.replaceWith(h("em", { text: "지금 쓴 노트" }));
        rows.push(h("div", { class: "pa-notes", id: "putaway-notes", role: "radiogroup", "aria-label": "노트" }, own,
          notes(app.store).filter((n) => n.id !== note.id).slice(0, 40).map((n) => asPlace(noteTile(n, { tone: tone(n) }), n.id, { note: n }))));
      }
      if (which === "rooms") {
        const rooms = noteRooms(app);
        rows.push(rooms.length ? h("div", { class: "pa-rooms", id: "putaway-rooms", role: "radiogroup", "aria-label": "방" }, rooms.map((r) => asPlace(h("button", { class: "pa-room", type: "button", data: { room: r.id } },
          h("span", { class: "pa-sign" }, icon(kindInfo(r.kind)?.icon || "lines")), h("b", { text: r.name })), r.id, { room: r })))
          : h("p", { class: "help", text: "노트를 놓을 수 있는 글 방이나 화이트보드가 아직 없어요." }));
      }
      mount(view, rows);
      mark();
    }
    const chips = segmented(VIEWS.map(([k, name]) => [k, name, "putaway-" + k]), which, (v) => { which = v; draw(); }, "putawayView");
    chips.classList.add("pa-chips");
    sheet.append(h("div", { class: "pa-top" }, secretarySays("어디에 넣을까요?")), chips, view, h("div", { class: "pa-foot" }, go));
    draw();
    // The paper on the screen becomes the small one, so it is seen which it is.
    const small = view.querySelector("#putaway-own .mini");
    if (from?.isConnected && !reducedMotion() && small?.animate) {
      const [a, b] = [from.getBoundingClientRect(), small.getBoundingClientRect()];
      if (a.width && b.width) small.animate([{ transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top - b.top}px) scale(${a.width / b.width})`, transformOrigin: "50% 0" }, { transform: "none", transformOrigin: "50% 0" }], { duration: 480, easing: EASE });
    }

    const changed = () => { app.events.emit("notes"); done(); };
    const middle = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; };
    /** The paper goes from where it lies to a place of the screen: { x, y (its middle), scale, fade }. */
    async function fly({ x, y, scale, fade = 1 }) {
      const paper = miniPaper(note, { tone: tone(note) });
      if (reducedMotion() || !paper.animate) return;
      const at = middle(view.querySelector("#putaway-own .mini") || go);
      paper.classList.add("pa-flying");
      panel.append(paper);
      const r = middle(paper);
      const pose = (px, py, s) => `translate(${px - r.x}px, ${py - r.y}px) scale(${s})`;
      const to = pose(x, y, scale);
      await paper.animate([{ transform: pose(at.x, at.y, 1), opacity: 1 }, { transform: to, opacity: 1, offset: 0.82 }, { transform: to, opacity: fade }], { duration: 420, easing: EASE, fill: "forwards" }).finished.catch(() => {});
      paper.remove();
    }

    async function put() {
      if (busy) return;
      busy = true;
      go.disabled = true;
      try {
        if (place?.note) await intoNote(place.note);
        else {
          if (place?.room && !(await intoRoom(place.room))) return;
          await intoHouses(!place);
        }
      } finally {
        busy = false;
        go.disabled = false;
      }
    }

    /** Into the houses chosen, through their doors, and out of those let go. tell: this is all there was to do. */
    async function intoHouses(tell) {
      const [more, less] = [added(), left()];
      const first = more[0] && view.querySelector(`[data-house="${more[0].id}"]`);
      if (first) {
        first.scrollIntoView({ block: "nearest", inline: "nearest" });
        first.classList.add("taking");
        const m = middle(first.querySelector(".house-shape"));
        const stop = smoke(first.querySelector(".house-shape"));
        await fly({ x: m.x, y: m.y + m.h * 0.2, scale: 0.12, fade: 0 });
        await wait(reducedMotion() ? 0 : 380);
        stop();
      }
      for (const x of more) putInHouse(app.store, note.id, x.id);
      for (const x of less) takeOutOfHouse(app.store, note.id, x.id);
      if (more.length || less.length) changed();
      close();
      if (!tell) return;
      if (!more.length && !less.length) return void toast(app.root, "비서에 있어요", 2200);
      const names = (list) => list.map((x) => `'${x.name}'`).join(" · ");
      toast(app.root, more.length ? `${names(more)} 집에 넣었어요` : `${names(less)} 집에서 뺐어요`, 3600, { label: "되돌리기", run: () => {
        for (const x of more) takeOutOfHouse(app.store, note.id, x.id);
        for (const x of less) putInHouse(app.store, note.id, x.id);
        changed();
      } });
    }

    /** Under another note's papers, as its next ones; that note opens there. */
    async function intoNote(n) {
      const el = view.querySelector(`[data-place="${n.id}"]`);
      const m = el && middle(el.querySelector(".mini"));
      try {
        el?.classList.add("taking");
        if (m) await fly({ x: m.x, y: m.y + 10, scale: 1 });
        const at = await putNoteInto(app, { note, session, book }, { note: n });
        close();
        const gone = dropNote(app.store, note.id);
        app.events.emit("notes");
        app.noteSee = at;
        app.go("n-" + n.id);
        toast(app.root, `'${n.title || "노트"}'에 새 종이로 넣었어요`, 5000, { label: "되돌리기", run: () => { keepNote(app.store, gone); app.events.emit("notes"); app.go("n-" + gone.id); } });
      } catch (err) {
        console.warn(err);
        el?.classList.remove("taking");
        toast(app.root, "넣지 못했어요. 다시 해 주세요", 3000);
      }
    }

    /** Into a room (the note stays mine). Resolves with whether it went. */
    async function intoRoom(r) {
      const el = view.querySelector(`[data-place="${r.id}"]`);
      try {
        const m = el && middle(el);
        if (m) await fly({ x: m.x, y: m.y, scale: 0.2, fade: 0 });
        const at = await putNoteInto(app, { note, session, book }, { room: r });
        if (!at?.at) return void toast(app.root, at ? "그림은 화이트보드에 놓을 수 있어요" : "아직 적은 것이 없어요", 3000);
        const words = `'${r.name}' 방에 놓았어요${at.left.length ? `. ${at.left.join(" · ")}은 노트에 있어요` : ""}`;
        close();
        toast(app.root, words, 5000, { label: "가 보기", run: () => app.go("r-" + r.id) });
        return true;
      } catch (err) {
        console.warn(err);
        toast(app.root, "놓지 못했어요. 그 방을 한 번 열었다가 다시 해 주세요", 3600);
        return false;
      }
    }

    function newHouse() {
      if (view.querySelector("#putaway-house-name")) return;
      const n = houses(app.store).length;
      const name = h("input", { class: "input", id: "putaway-house-name", maxLength: 30, placeholder: "집 이름", "aria-label": "새 집 이름" });
      const build = () => {
        const made = addHouse(app.store, { name: name.value, color: HOUSE_COLORS[n % HOUSE_COLORS.length][0], icon: HOUSE_ICONS[n % HOUSE_ICONS.length] });
        app.events.emit("houses");
        if (place?.note) place = null;
        inHouses.add(made.id);
        draw();
      };
      const form = h("div", { class: "pa-newhouse" }, name, h("button", { class: "btn small", type: "button", id: "putaway-house-go", text: "짓기", onclick: build }));
      name.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) build(); });
      view.prepend(form);
      name.focus();
    }
  });
}
