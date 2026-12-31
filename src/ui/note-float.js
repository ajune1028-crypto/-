// A note of mine in a small window beside what I do with friends (the owner, 26 December: "애초에 지금 엄청 전체 화면으로 되는데,
// 근데 그 약간 독단적 그걸로도 되게끔 해주고"; 14 November: "어떤 방에 들어가서 같이 적어도 레퍼런스를 보고 복붙할 수 있거나, 레퍼런스로
// 거기다 먼저 작성하고서 거기다가 하거나"). The very papers of the full screen (ui/note-room.js): pen, photos, recordings.
// It stays as I go from room to room. Words chosen in it go into the room with one press ('방에'); what is held in the
// room and let go over it goes into the note (ui/give.js).

import { h, icon, openFloat, toast } from "./dom.js";
import { mountTextRoom } from "./text-room.js";
import { paperBook } from "./paper-book.js";
import { noteFacts } from "./note-facts.js";
import { noteKeeper } from "./note-keep.js";
import { colorInRoom } from "./theme.js";
import { openNote } from "../sync/open-note.js";
import { createRoomOps } from "../core/room.js";
import { noteEntry, draftNote } from "../notes.js";
import { getSettings, setSetting } from "../identity.js";
import { mainProfile } from "../profiles.js";
import { basketItems } from "../clipboard.js";

const MIN = { w: 230, h: 210 };

/** Opens a note there (null: a new one), over whatever is on the screen; the one that was there is closed first. */
export function openNoteFloat(app, id = null, { write = !id } = {}) {
  const draft = id ? (app.draft?.id === id ? app.draft : null) : (app.draft = draftNote(app.store));
  const entry = noteEntry(app.store, id) || draft;
  if (!entry) return void toast(app.root, "이 노트를 찾을 수 없어요", 3000);
  id = entry.id;
  const pos = { get: () => getSettings(app.store).notePos || { x: Math.max(8, innerWidth - size().w - 8), y: Math.round(innerHeight * 0.42) }, set: (p) => setSetting(app.store, "notePos", p) };
  const size = () => {
    const s = getSettings(app.store).noteSize || {};
    return { w: Math.min(innerWidth - 8, Math.max(MIN.w, s.w || 340)), h: Math.min(innerHeight - 90, Math.max(MIN.h, s.h || Math.round(innerHeight * 0.44))) };
  };

  openFloat(document.body, { id: "note-float", title: "노트", pos, esc: false }, (host, close, onClose) => {
    let alive = true;
    let session = null;
    let screen = null;
    let keeper = null;
    let off = [];
    const papers = h("div", { class: "room-body note-papers" });
    const corner = h("span", { class: "note-corner", id: "note-corner", role: "separator", "aria-label": "크기 바꾸기" });
    host.append(papers);

    onClose(() => {
      alive = false;
      for (const fn of off.reverse()) fn();
      if (app.draft?.id === id) app.draft = null;
      session?.close();
      if (draft && !noteEntry(app.store, id)) app.store.remove?.("outbox:" + id);
    });

    queueMicrotask(() => {
      const panel = document.getElementById("note-float");
      if (!panel || !alive) return;
      panel.classList.add("note-float");
      panel.dataset.note = id;
      const dress = () => { const s = size(); panel.style.width = s.w + "px"; panel.style.height = s.h + "px"; };
      dress();
      const at = pos.get();
      panel.style.left = Math.max(4, Math.min(innerWidth - panel.offsetWidth - 4, at.x)) + "px";
      panel.style.top = Math.max(4, Math.min(innerHeight - panel.offsetHeight - 4, at.y)) + "px";
      const head = panel.querySelector(".float-head");
      head.querySelector(".float-close").replaceChildren(icon("close"));
      head.querySelector(".float-close").before(h("button", { class: "icon-btn", type: "button", id: "note-float-full", "aria-label": "크게 열기", title: "크게 열기", onclick: () => {
        const from = location.hash.slice(1);
        const going = !noteEntry(app.store, id) && draft;
        close();
        if (going) app.draft = going;
        app.noteFrom = from;
        app.go("n-" + id);
      } }, icon("full")));
      panel.append(corner);
      // Its corner makes it larger or smaller, kept for the next time.
      corner.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        corner.setPointerCapture?.(e.pointerId);
        const r = panel.getBoundingClientRect();
        const move = (ev) => {
          if (ev.pointerId !== e.pointerId) return;
          panel.style.width = Math.max(MIN.w, Math.min(innerWidth - r.left - 4, r.width + ev.clientX - e.clientX)) + "px";
          panel.style.height = Math.max(MIN.h, Math.min(innerHeight - r.top - 4, r.height + ev.clientY - e.clientY)) + "px";
          screen?.refit();
        };
        const up = (ev) => {
          if (ev.pointerId !== e.pointerId) return;
          corner.removeEventListener("pointermove", move);
          corner.removeEventListener("pointerup", up);
          corner.removeEventListener("pointercancel", up);
          setSetting(app.store, "noteSize", { w: panel.offsetWidth, h: panel.offsetHeight });
        };
        corner.addEventListener("pointermove", move);
        corner.addEventListener("pointerup", up);
        corner.addEventListener("pointercancel", up);
      });
      start(panel).catch((err) => {
        console.warn(err);
        toast(app.root, "노트를 열지 못했어요", 3000);
        close();
      });
    });

    const intoRoom = (item, at = null) => {
      const room = app.here;
      if (!room?.put || !room.takes?.(item)) return false;
      room.put(item, at);
      return true;
    };
    async function start(panel) {
      const opened = await openNote(app, entry, { hold: !!draft && !noteEntry(app.store, id) });
      if (!alive) return void opened.session.close();
      session = opened.session;
      const book = paperBook({ session });
      if (!session.room.meta("kind") && draft) {
        const p = mainProfile(app.store);
        session.commit("room", createRoomOps(session.clock, { kind: "note", name: "", tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", now: Date.now(), memberId: entry.me,
          memberName: p?.name || "나", pin: null, color: colorInRoom(getSettings(app.store), session.room, p?.color) }));
        const usual = getSettings(app.store).notePaper;
        if (usual) book.setPaper(usual);
      }
      const title = panel.querySelector(".float-title");
      const name = () => { title.textContent = session.room.meta("name") || noteFacts(session, book).title || "새 노트"; };
      name();
      keeper = noteKeeper(app, { entry, draft: !!draft, session, transport: opened.transport, book, screen: () => screen, changed: name });
      const adds = (tool) => [tool("note-page", "page", "새 종이", () => {
        const key = book.put(book.pageAt(papers));
        screen.editors.get(key)?.el.scrollIntoView({ block: "center", behavior: "smooth" });
        if (keeper.kept()) keeper.wrote();
      }, { label: "이 종이 뒤에 새 종이" })];
      screen = mountTextRoom(papers, app, session, {
        book, wrote: keeper.wrote, adds, small: true,
        // Words chosen here, into the room I am in.
        toRoom: (text) => {
          if (!intoRoom({ kind: "text", text })) return void toast(app.root, app.here ? "이 방에는 글을 놓을 수 없어요" : "방에 들어가면 그 방에 놓을 수 있어요", 2600);
          toast(app.root, "방에 놓았어요", 2000);
        },
      });
      off.push(() => { if (keeper.kept()) book.tidy(); }, () => screen.close(), session.on("change", () => { name(); keeper.tell(); }), () => keeper.end());
      // What is held in it and let go over the room lies there (at: the finger), from the copy just made; what is let go over the
      // window goes into the note (ui/give.js).
      panel.give = (at) => { const item = basketItems(app.store)[0]?.item; return !!item && intoRoom(item, at); };
      panel.take = () => { const item = basketItems(app.store)[0]?.item; return !!item && screen.takes(item) && (screen.put(item), true); };
      if (write) {
        const input = screen.editorNow()?.input;
        input?.focus({ preventScroll: true });
        input?.setSelectionRange(input.value.length, input.value.length);
      }
    }
  });
}
