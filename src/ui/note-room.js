// A note of mine, open: paper, and nothing between me and it (the owner, 26 December: "내가 무슨 개인 노트를 열었더니 비서가
// 열리더라고… 그렇게 해달라고 내가 얘기한 건 아니거든"; 10 December: "빠른 노트… 저장을 안 누르고 나가 버려도 자동으로
// 저장", "진짜 삼성 노트 앱처럼"). It is a room only I have (src/notes.js), so the pen, photos and recordings hidden in words,
// highlighting, moving and undoing are the writing room's own (ui/text-room.js on a book of papers, ui/paper-book.js).
//
// A new one is on no list until something is on it. One is gone on with from 비서's house, where it hangs.

import { h, icon, mount, openSheet, segmented, toast } from "./dom.js";
import { mountTextRoom } from "./text-room.js";
import { paperBook } from "./paper-book.js";
import { roomPlate } from "./room-plate.js";
import { openReference } from "./reference.js";
import { openPutAway } from "./put-away.js";
import { colorInRoom } from "./theme.js";
import { openNote } from "../sync/open-note.js";
import { firstPaper } from "./mini-paper.js";
import { createRoomOps } from "../core/room.js";
import { PAPER_KINDS, LETTERS, firstWords, paperOf } from "../core/pages.js";
import { noteEntry, draftNote, keepNote, dropNote } from "../notes.js";
import { housesOf } from "../houses.js";
import { cutInk } from "./preview-pic.js";
import { thumbOf } from "./photo.js";
import { getSettings, setSetting } from "../identity.js";
import { mainProfile } from "../profiles.js";

// Small pictures of the photos on papers, for the list: each made once.
const thumbs = new Map(); // photo id → its small picture, or null while it is made
/** The first photo lying on a note's first papers, small, or undefined when there is none. made(): called once it is ready. */
function firstPhoto(session, book, pics, made) {
  for (const key of book.keys().slice(0, 6)) {
    const pic = session.isLoaded("k:" + key) && session.doc("k:" + key).pics()[0];
    if (!pic) continue;
    const small = thumbs.get(pic.id);
    if (small) {
      const at = key === book.keys()[0] ? pics?.(key)?.onPaper(pic) : null;
      return { img: small, w: pic.w, h: pic.h, ...(at ? { at } : {}) };
    }
    if (!thumbs.has(pic.id)) {
      thumbs.set(pic.id, null);
      thumbOf(pic.src, 120).then((img) => { if (img) thumbs.set(pic.id, img), made?.(); });
    }
    return undefined;
  }
  return null;
}

/** What the list says of a note: its first words, how many papers. */
export function noteFacts(session, book, pics = null, made = null) {
  const texts = book.keys().filter((k) => session.isLoaded("s:" + k)).map((k) => session.sheet(k).text());
  const name = String(session.room.meta("name") || "").trim();
  const first = book.keys()[0];
  const strokes = first && session.isLoaded("k:" + first) ? session.doc("k:" + first).strokes() : [];
  const photo = firstPhoto(session, book, pics, made);
  return { ...(photo === undefined ? {} : { photo }), title: name || firstWords(texts) || (photo !== null ? "사진" : ""), named: !!name, words: texts.join("\n").replace(/\n{2,}/g, "\n").trim().slice(0, 240), pages: book.keys().length, pic: cutInk(strokes), ...firstPaper(book.paper(), texts[0], strokes) };
}

/**
 * Shows a note. id: one of mine, or app.draft's (a new one). Leaving goes back to where it was opened from (app.noteFrom: a
 * room's address, or home). Returns what puts the screen away.
 */
export function showNote(app, id) {
  const root = app.root;
  const draft = app.draft?.id === id ? app.draft : null;
  let entry = noteEntry(app.store, id) || draft;
  const from = app.noteFrom || "";
  app.noteFrom = null;
  root.querySelector(".toast.to-secretary")?.remove();
  const offs = [];
  let alive = true;
  if (!entry) {
    mount(root, h("div", { class: "center field mynote", id: "note-missing" },
      h("h1", { text: "이 노트를 찾을 수 없어요" }), h("p", { text: "내 고유 코드가 있는 기기에서 열려요." }),
      h("button", { class: "btn small", type: "button", text: "홈으로", onclick: () => app.go("") })));
    return () => {};
  }
  let kept = !draft || !!noteEntry(app.store, id);
  let isNew = false; // first kept on this visit: leaving it says where it went
  let session = null;
  let transport = null;
  let screen = null;

  (async () => {
    ({ session, transport } = await openNote(app, entry, { hold: !kept }));
    if (!alive) return void session.close();
    show();
  })().catch((err) => {
    console.warn(err);
    toast(root, "노트를 열지 못했어요", 3000);
    app.go("");
  });

  function show() {
    const book = paperBook({ session });
    app.session = session;
    if (!session.room.meta("kind") && draft) {
      const p = mainProfile(app.store);
      session.commit("room", createRoomOps(session.clock, { kind: "note", name: "", tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", now: Date.now(), memberId: entry.me,
        memberName: p?.name || "나", pin: null, color: colorInRoom(getSettings(app.store), session.room, p?.color) }));
      // As I had the last one: its kind of paper, its letters.
      const usual = getSettings(app.store).notePaper;
      if (usual) book.setPaper(usual);
    }
    const body = h("div", { class: "room-body", id: "room-body" });
    const plate = roomPlate({
      app, session, memberId: entry.me, kind: "note", nameOf: () => session.room.meta("name") || noteFacts(session, book).title || "새 노트",
      calls: {
        home: () => app.go(from), save: () => putAway(), settings: () => paperSheet(),
        reference: getSettings(app.store).reference ? () => openReference(app, { insert: screen?.insertText, takes: screen?.takes, put: screen?.put, roomId: id }) : null,
      },
    });
    offs.push(() => plate.close());
    const saved = () => { plate.save?.classList.toggle("away", housesOf(app.store, id).length > 0); };

    // ---- on the list from its first letter on, and as it is now ----
    let telling = null;
    const facts = () => noteFacts(session, book, (key) => screen?.editors.get(key)?.pics, () => { if (alive && kept) said(); });
    const tell = () => {
      clearTimeout(telling);
      telling = setTimeout(said, 500);
    };
    function said() {
      clearTimeout(telling);
      telling = null;
      // (One that was put into another or thrown away meanwhile does not come back by its screen being closed.)
      if (!kept || !noteEntry(app.store, id)) return;
      entry = keepNote(app.store, entry, { ...facts(), at: entry.at });
      app.events.emit("notes");
    }
    function wrote() {
      entry = { ...entry, at: Date.now() };
      if (!kept) {
        kept = true;
        isNew = true;
        app.draft = null;
        transport.release();
        entry = keepNote(app.store, entry, facts());
      }
      tell();
      plate.drawTitle();
    }

    // ---- a new paper ----
    const stay = (e) => e.preventDefault(); // the caret and the keyboard stay where they are
    const adds = (tool) => {
      const paper = tool("note-page", "page", "새 종이", () => {
        const key = book.put(book.pageAt(body));
        screen.editors.get(key)?.el.scrollIntoView({ block: "center", behavior: "smooth" });
        if (kept) wrote();
      }, { label: "이 종이 뒤에 새 종이" });
      paper.addEventListener("pointerdown", stay);
      return [paper];
    };
    const room = h("div", { class: "room field mynote", data: { kind: "note" } }, h("div", { class: "room-bg", id: "room-bg", "aria-hidden": "true" }), plate.el, body);
    document.documentElement.classList.add("in-room");
    offs.push(() => document.documentElement.classList.remove("in-room"));
    mount(root, room);
    plate.drawTitle();
    plate.drawStatus();
    plate.open();
    saved();
    screen = mountTextRoom(body, app, session, { top: plate.top, book, wrote, adds });
    offs.push(() => screen.close());
    offs.push(() => { if (kept) book.tidy(); }); // (blank papers left at the end: one is enough)
    offs.push(
      session.on("change", ({ doc }) => {
        if (doc === "room" || doc.startsWith("s:") || doc.startsWith("k:")) plate.drawTitle();
        if (kept) tell();
      }),
      app.events.on("me-changed", saved),
      app.events.on("notes", saved),
    );
    // Another note was just put into this one: its first new paper is what one sees.
    if (app.noteSee) {
      const at = app.noteSee;
      app.noteSee = null;
      setTimeout(() => { const el = screen?.editors.get(at)?.el; el?.scrollIntoView({ block: "center" }); el?.classList.add("arrived"); }, 260);
    }
    // Straight to writing: a new one at its first line, one gone on with at the end of what is there.
    if (draft || app.noteWrite) {
      app.noteWrite = false;
      const editor = screen.editorNow();
      editor?.input.focus({ preventScroll: true });
      const end = editor?.input.value.length || 0;
      editor?.input.setSelectionRange(end, end);
    }

    // ---- 저장: where it goes (ui/put-away.js) ----
    function putAway() {
      if (!kept) return void toast(root, "아직 적은 것이 없어요", 1800);
      said();
      openPutAway(app, { note: noteEntry(app.store, id), session, book, from: screen.editorNow()?.el.querySelector(".paper"), done: saved });
    }

    // ---- ⋯: the paper, the letters, its name ----
    function paperSheet() {
      openSheet(root, "종이", (sheet, close) => {
        const now = book.paper();
        const set = (v) => {
          book.setPaper(v);
          setSetting(app.store, "notePaper", { ...paperOf({ ...book.paper(), ...v }) });
          if (kept) wrote();
        };
        const name = h("input", { class: "input", id: "note-name", value: session.room.meta("name") || "", maxLength: 40, placeholder: noteFacts(session, book).title || "첫 줄이 이름이 돼요", "aria-label": "노트 이름",
          oninput: () => {
            session.commit("room", [{ t: "meta", id: session.clock.next(), k: "name", v: name.value.trim().slice(0, 40) }]);
            if (kept) wrote();
            plate.drawTitle();
          } });
        sheet.append(h("div", { class: "form note-form" },
          h("div", { class: "row" }, h("span", { class: "label", text: "이름" }), name),
          h("div", { class: "row" }, h("span", { class: "label", text: "용지" }), segmented(Object.entries(PAPER_KINDS).map(([k, v]) => [k, v.name]), now.kind, (v) => set({ kind: v }), "paperKind")),
          h("div", { class: "row" }, h("span", { class: "label", text: "글자 크기" }), segmented(Object.entries(LETTERS).map(([k, v]) => [k, v.name]), now.letters, (v) => set({ letters: v }), "paperLetters")),
          kept && h("button", { class: "btn danger small", id: "note-drop", type: "button", onclick: () => {
            close();
            const was = dropNote(app.store, id);
            app.events.emit("notes");
            app.go(from);
            toast(root, "노트를 지웠어요", 5000, { label: "되돌리기", run: () => { keepNote(app.store, was); app.events.emit("notes"); } });
          } }, icon("trash"), "이 노트 지우기")));
      });
    }

    offs.push(() => {
      if (telling || kept) said();
    });
  }

  return () => {
    alive = false;
    for (const off of offs.reverse()) off?.();
    if (app.draft?.id === id) app.draft = null;
    const leaving = session;
    if (leaving) {
      leaving.close();
      // An empty one leaves nothing behind.
      if (!kept) app.store.remove?.("outbox:" + id);
    }
    if (app.session === session) app.session = null;
    // Where it went, once ("어디로 갔는지"): it stands in 비서, or in the house it was put into.
    if (isNew && noteEntry(app.store, id) && !housesOf(app.store, id).length) {
      setTimeout(() => {
        // (It is being looked at already, or I am writing again.)
        if (document.getElementById("reference") || location.hash.startsWith("#n-")) return;
        const see = () => document.getElementById("reference") || openReference(app, { tab: "notes" });
        toast(root, "비서에 두었어요", 3200, from ? null : { label: "보기", run: see });
        root.querySelector(".toast")?.classList.add("to-secretary");
      }, 60);
    }
  };
}
