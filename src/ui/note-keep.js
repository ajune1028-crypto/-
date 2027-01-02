// A note kept while it is written: on 비서's list from its first letter on, and as it is now. The note's own screen
// (ui/note-room.js) and its small window (ui/note-float.js) keep it the same way.

import { noteEntry, keepNote } from "../notes.js";
import { noteFacts } from "./note-facts.js";
import { keepRoomWords } from "../houses.js";

/**
 * entry: the note; draft: whether it is a new one that is on no list yet. screen(): its papers' screen.
 * changed(): after each thing I made. Returns { wrote(), tell(), said(), kept(), isNew(), end() }.
 */
export function noteKeeper(app, { entry, draft, session, transport, book, screen, changed = () => {} }) {
  const id = entry.id;
  let kept = !draft || !!noteEntry(app.store, id);
  let isNew = false; // first kept on this visit
  let telling = null;
  let over = false;
  const facts = () => noteFacts(session, book, (key) => screen()?.editors.get(key)?.pics, () => { if (!over && kept) said(); });
  function said() {
    clearTimeout(telling);
    telling = null;
    // (One that was put into another or thrown away meanwhile does not come back by its screen being closed.)
    if (!kept || !noteEntry(app.store, id)) return;
    entry = keepNote(app.store, entry, { ...facts(), at: entry.at });
    // (A long one is found by all its words, not only by those the list shows.)
    const all = book.keys().filter((k) => session.isLoaded("s:" + k)).map((k) => session.sheet(k).text()).join("\n");
    if (all.length > 200) keepRoomWords(app.store, id, all);
    app.events.emit("notes");
  }
  function tell() {
    if (!kept) return;
    clearTimeout(telling);
    telling = setTimeout(said, 500);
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
    changed();
  }
  return {
    wrote, tell, said, kept: () => kept, isNew: () => isNew,
    end() {
      said();
      over = true;
    },
  };
}
