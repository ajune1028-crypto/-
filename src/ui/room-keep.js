// What home keeps of a room: who is in it, what it shows on its door, its words for 찾기 and the photos in them. Worked out of
// what is read of the room (`session`), when I leave it (ui/room-shell.js) - and, for a room I know from another of my
// devices, by reading it quietly here (ui/room-reader.js). Nothing of this goes to the room.

import { thumbOf } from "./photo.js";
import { textPreview, songPreview, boardPreview, drawPreview, lastDone } from "../core/preview.js";
import { BOARD_INK_UNIT } from "../core/ink.js";
import { asTheyLie } from "../core/board.js";
import { writingFacts, songFacts, boardFacts, drawFacts, animFacts } from "../core/room-facts.js";
import { lastThing } from "../core/room-last.js";
import { soundTitle } from "./names.js";
import { inkDocOf } from "../core/draw.js";
import { roomPicture, boardInkPicture, boardInkBox, smallPhotos, keepPicture } from "./preview-pic.js";
import { madeOf } from "./made-keep.js";
import { frameDocOf } from "../core/anim.js";
import { rememberRoom, roomEntry, readUpTo } from "../identity.js";
import { keepRoomWords, keepRoomPhotos, roomPhotos, setPhotoThumb } from "../houses.js";
import { withFaces } from "../faces.js";

/** key: a password's key this device made just now. cardPicture(item): a board's photo as an <img> that has come, or null. */
export function roomKeeper(app, session, { roomId, memberId, key = null, cardPicture = () => null }) {
  /** A friend who made something here last, and what; null: it was me (or nobody yet). */
  const madeLast = () => {
    const work = Object.keys(session.work || {}).length ? null : session.room.lastWork();
    const by = work && work.m !== memberId ? session.room.member(work.m) : null;
    return by ? { n: by.name.slice(0, 12), c: by.color, ...(by.hex ? { h: by.hex } : {}), k: work.k } : null;
  };
  // preview: also what home shows of the room (its last line, its notes, its cards), worked out
  // when the room is left or the app goes to the background (undefined keeps the one it had).
  const remember = (preview = undefined, facts = undefined, did = undefined, now = undefined) => rememberRoom(app.store, {
    id: roomId, kind: session.room.meta("kind") || "daily-text", name: session.room.meta("name") || "방", memberId,
    people: session.room.members().map((m) => m.color), ...(key ? { key } : {}),
    // Who is in it with me, the one who was here last first, what a friend made last, and since when it is there.
    who: withFaces(app.store, session.room.others(memberId).map((m) => ({ n: m.name.slice(0, 12), c: m.color, ...(m.hex ? { h: m.hex } : {}), img: m.face }))),
    last: madeLast(),
    made: session.room.meta("createdAt") ?? undefined, facts, did,
    // The day something was last made here (what I just made is not in the room's 역사 yet).
    worked: Object.keys(session.work || {}).length ? Date.now() : session.room.lastWork()?.at,
    ...(preview !== undefined ? { preview } : {}),
  }, now);
  // Only while the room is still in my list ('방 나가기' takes it out, and leaving must not bring it back).
  const keep = (now = undefined) => {
    if (!roomEntry(app.store, roomId)) return;
    const preview = previewNow();
    remember(preview, factsNow(), doneNow(), now);
    readUpTo(app.store, roomId);
    // What is drawn here, painted as the room paints it, for home (ui/preview-pic.js).
    try {
      const pic = pictureNow(preview);
      if (pic !== undefined) keepPicture(app.store, roomId, pic);
    } catch (err) {
      console.warn(err);
    }
    // Its words too, for 찾기 (내용) on home.
    const words = wordsNow();
    if (words !== undefined) keepRoomWords(app.store, roomId, words);
    // And the photos hidden in its words, for 햇살's 사진.
    try {
      const photos = photosNow();
      if (photos) keepPhotos(photos);
    } catch (err) {
      console.warn(err);
    }
    // And each thing made in it, for 비서's days.
    madeOf(app).keep(session).catch((err) => console.warn(err));
  };

  /**
   * The room's words for 찾기 on home: what is written (the sheets read so far), the recordings'
   * names, the board's words and cards. undefined: nothing read yet (the kept words stay).
   */
  function wordsNow() {
    try {
      const kind = session.room.meta("kind") || "daily-text";
      const name = session.room.meta("name") || "";
      if (kind === "daily-text") {
        const read = session.days().filter((day) => session.isLoaded("s:" + day));
        return read.length ? [name, ...read.map((day) => session.sheet(day).text())].join("\n") : undefined;
      }
      if (kind === "creative-song") {
        if (!session.isLoaded("song")) return undefined;
        return [name, ...[...session.doc("song").sources.values()].map((src) => src.name).filter(Boolean)].join("\n");
      }
      if (kind === "creative-board") {
        if (!session.isLoaded("board")) return undefined;
        return [name, ...session.doc("board").items().map((it) => (it.kind === "note" ? it.data?.text : it.data?.name)).filter(Boolean)].join("\n");
      }
    } catch (err) {
      console.warn(err);
    }
    return undefined;
  }

  /**
   * The photos hidden in the words of the days read so far (a 일상 글 room), for 햇살's 사진 (the owner, 3
   * December: "사진도 모아 보는, 그리고 어디 텍스트에 있었는지"): each with its words, a few letters on each
   * side, who hid it and when. Only the one that comes out of its words (the newest there) is kept.
   * undefined: nothing read yet. { days, list }.
   */
  function photosNow() {
    if ((session.room.meta("kind") || "daily-text") !== "daily-text") return undefined;
    const days = session.days().filter((day) => session.isLoaded("s:" + day));
    if (!days.length) return undefined;
    const list = [];
    const flat = (t) => t.replace(/\s+/g, " ");
    for (const day of days) {
      const sheet = session.sheet(day);
      const photos = sheet.attachments().filter((a) => a.kind === "photo").map((a) => ({ a, at: sheet.spanOf(a) })).filter((x) => x.at);
      if (!photos.length) continue;
      const text = [...sheet.text()];
      photos.forEach(({ a, at }, i) => {
        if (photos.slice(i + 1).some((y) => y.at[0] <= at[1] && y.at[1] >= at[0])) return;
        const member = session.room.member(a.by);
        list.push({
          id: a.id, day, data: a.data,
          word: flat(text.slice(at[0], at[1] + 1).join("")).trim(),
          before: flat(text.slice(Math.max(0, at[0] - 12), at[0]).join("")).trimStart(),
          after: flat(text.slice(at[1] + 1, at[1] + 13).join("")).trimEnd(),
          by: a.by, who: member?.name || "", color: member?.color ?? 0, hex: member?.hex || null, at: a.at,
        });
      });
    }
    return { days, list };
  }

  /** Kept on this device: the days read now as they are, the others as kept before; small pictures made once. */
  function keepPhotos({ days, list }) {
    const before = roomPhotos(app.store).filter((p) => p.room === roomId);
    const old = new Map(before.map((p) => [p.id, p]));
    keepRoomPhotos(app.store, roomId, [...before.filter((p) => !days.includes(p.day)), ...list.map((p) => ({ ...p, thumb: old.get(p.id)?.thumb || null }))]);
    for (const p of list) {
      if (old.get(p.id)?.thumb) continue;
      thumbOf(p.data).then((thumb) => { if (thumb) setPhotoThumb(app.store, roomId, p.id, thumb); });
    }
  }

  /** Whose colour is whose in what home keeps: an index into the people's colours, or one of their own (core/preview.js). */
  const toneOf = (by) => { const m = session.room.member(by); return m?.hex || m?.color || 0; };

  /** What this room holds in numbers (core/room-facts.js), for home's 목록; undefined while it is not all read. */
  function factsNow() {
    try {
      const kind = session.room.meta("kind") || "daily-text";
      const read = (...docs) => docs.every((d) => session.isLoaded(d));
      if (kind === "daily-text") {
        const days = session.days();
        if (!read(...days.map((d) => "s:" + d))) return undefined;
        return writingFacts(days.map((day) => {
          const sheet = session.sheet(day);
          const hidden = sheet.attachments().filter((a) => sheet.spanOf(a));
          return { text: sheet.text(), photos: hidden.filter((a) => a.kind === "photo").length, sounds: hidden.filter((a) => a.kind !== "photo").length };
        }));
      }
      if (kind === "creative-song") return read("song") ? songFacts(session.doc("song")) : undefined;
      if (kind === "creative-board") return read("board", "k:board") ? boardFacts(session.doc("board"), session.doc("k:board").strokes().length) : undefined;
      if (kind === "creative-draw") {
        if (!read("draw")) return undefined;
        const layers = session.doc("draw").layers();
        return read(...layers.map((l) => inkDocOf(l.id))) ? drawFacts(layers.length, layers.reduce((n, l) => n + session.doc(inkDocOf(l.id)).strokes().length, 0)) : undefined;
      }
      if (kind === "creative-anim") return read("anim") ? animFacts(session.doc("anim").frames().length, session.doc("anim").settings().fps) : undefined;
    } catch (err) {
      console.warn(err);
    }
    return undefined;
  }

  /** The last thing done here, in its own words (core/room-last.js), and whose: for home's 목록; undefined while nothing of it is read. */
  function doneNow() {
    try {
      const kind = session.room.meta("kind") || "daily-text";
      const read = (d) => session.isLoaded(d);
      const drawn = (docs) => docs.filter(read).flatMap((d) => session.doc(d).strokes());
      const titled = (name) => (name ? soundTitle(name).title : "");
      let parts = null;
      if (kind === "daily-text") {
        const days = session.days().filter((day) => read("s:" + day));
        if (days.length) parts = { sheets: days.map((day) => { const sheet = session.sheet(day); return { chars: sheet.chars(), photos: sheet.attachments().filter((a) => a.kind === "photo" && sheet.spanOf(a)) }; }), strokes: drawn(days.map((day) => "k:" + day)) };
      } else if (kind === "creative-song") {
        if (read("song")) parts = { clips: session.doc("song").clips().map((c) => ({ name: c.name || titled(c.source?.name), by: c.by, at: c.source?.at || c.at || 0 })) };
      } else if (kind === "creative-board") {
        if (read("board")) parts = { cards: session.doc("board").items().map((c) => ({ kind: c.kind, text: c.text, name: c.name || titled(c.clips?.[0]?.name), by: c.by, at: c.at || 0 })), strokes: drawn(["k:board"]) };
      } else if (kind === "creative-draw") {
        if (read("draw")) parts = { strokes: drawn(session.doc("draw").layers().map((l) => inkDocOf(l.id))) };
      } else if (kind === "creative-anim") {
        if (read("anim")) parts = { strokes: drawn(session.doc("anim").frames().map((f) => frameDocOf(f.id))) };
      }
      const last = parts && lastThing(parts);
      if (!last) return undefined;
      const by = last.by === session.memberId ? null : session.room.member(last.by);
      return { k: last.k, t: last.t, ...(by ? { n: by.name.slice(0, 12), c: by.color, ...(by.hex ? { h: by.hex } : {}) } : {}) };
    } catch (err) {
      console.warn(err);
      return undefined;
    }
  }

  /** What home shows of this room now; undefined keeps the one kept before (e.g. nothing read yet). */
  function previewNow() {
    try {
      const kind = session.room.meta("kind") || "daily-text";
      if (kind === "daily-text") {
        const days = session.days();
        const read = days.filter((day) => session.isLoaded("s:" + day));
        const seen = textPreview(read.map((day) => session.sheet(day).chars()), { toneOf });
        return seen || (read.length < days.length ? undefined : null);
      }
      if (kind === "creative-song") return session.isLoaded("song") ? songPreview(session.doc("song"), { toneOf }) : undefined;
      // A board's map takes in what is drawn on it too (its picture lies under the cards on home).
      if (kind === "creative-board") {
        if (!session.isLoaded("board")) return undefined;
        const strokes = session.isLoaded("k:board") ? session.doc("k:board").strokes() : [];
        return boardPreview(session.doc("board"), boardInkBox(strokes), { toneOf, last: lastDone(session.doc("board").items(), strokes, BOARD_INK_UNIT) });
      }
      // 그림 방: its layers as they show; 애니메이션 방: its first page over its background (the owner,
      // 21 November: "그림 모드나 애니 모드도 미리보기도 나오게").
      if (kind === "creative-draw") {
        if (!session.isLoaded("draw")) return undefined;
        const layers = session.doc("draw").layers();
        if (layers.some((l) => !session.isLoaded(inkDocOf(l.id)))) return undefined;
        return drawPreview(layers.map((l) => ({ visible: l.visible !== false, strokes: session.doc(inkDocOf(l.id)).strokes() })));
      }
      if (kind === "creative-anim") {
        if (!session.isLoaded("anim")) return undefined;
        const first = session.doc("anim").frames()[0];
        const docs = [frameDocOf("bg"), first && frameDocOf(first.id)].filter(Boolean);
        if (docs.some((d) => !session.isLoaded(d))) return undefined;
        return drawPreview(docs.map((d) => ({ visible: true, strokes: session.doc(d).strokes() })));
      }
    } catch (err) {
      console.warn(err);
    }
    return undefined;
  }

  /**
   * What is drawn here as home's picture (ui/preview-pic.js): 그림 방 its layers on its paper; 애니메이션
   * 방 its frames over the background, to play in turn; a whiteboard its drawing, placed as `preview`'s
   * map. undefined: not read yet (the picture kept before stays); null: nothing drawn.
   */
  function pictureNow(preview) {
    const kind = session.room.meta("kind") || "daily-text";
    if (kind === "creative-draw" || kind === "creative-anim") return roomPicture(session, kind);
    if (kind === "creative-board") {
      if (preview === undefined || !session.isLoaded("k:board")) return undefined;
      // Its photos small, as they stand on the board now (in the order home's map has them).
      const photos = (preview?.cards || []).some((c) => c[4] === "p")
        ? smallPhotos(asTheyLie(session.doc("board").items().slice(0, 32)).filter((i) => i.kind === "photo").map((i) => [cardPicture(i), i.cut])) : null;
      const ink = preview?.map ? boardInkPicture(session.doc("k:board").strokes(), preview.map, preview) : null;
      return ink || photos ? { ...(ink || { img: "", n: 1, ink: true }), ...(photos ? { photos } : {}) } : null;
    }
    return undefined;
  }

  return { remember, keep };
}
