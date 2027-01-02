// What was made in my rooms, small, on this device (core/made.js), so 비서 can lay it under its days at once (the owner, 27 December: "비서가…
// 방을 잇고 해주는 거를 진짜 잘"). Kept as one leaves a room; a room not known yet, or worked in since, is read quietly while 비서 is open, one
// after another, the last one I was in first. Nobody in it sees me come. What is put somewhere is taken out of its room whole
// (ui/room-things.js takeOut); here are only its picture, its first words, its sand.
//
//   made.of(room) → { at, list } or null        each of the list: core/made.js's, with img, w, h (its picture) and who: { me, n, c, h }
//   app.events "made" (room)                    more of a room is known

import { madeIn } from "../core/made.js";
import { inkDocOf } from "../core/draw.js";
import { frameDocOf } from "../core/anim.js";
import { openRoom } from "../sync/open-room.js";
import { roomEntry } from "../identity.js";
import { cutInk, smallPart, roomPicture, pictureOf } from "./preview-pic.js";

const MOST = 60; // of one room, the newest
const SIDE = 280; // px, a picture's longer side
const LATER_MS = 90 * 1000; // what was worked in this much after it was read is read again
const REST_MS = 120; // between two rooms read
const keyOf = (room) => "made:" + room;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** The documents a room's things are in. */
export async function readWhole(session, kind) {
  if (kind === "creative-song") await session.load("song");
  else if (kind === "creative-board") await Promise.all([session.load("board"), session.load("k:board")]);
  else if (kind === "creative-draw") {
    const draw = await session.load("draw");
    await Promise.all(draw.layers().map((l) => session.load(inkDocOf(l.id))));
  } else if (kind === "creative-anim") {
    const anim = await session.load("anim");
    await Promise.all([session.load("song"), session.load(frameDocOf("bg")), ...anim.frames().map((f) => session.load(frameDocOf(f.id)))]);
  } else await Promise.all(session.days().flatMap((day) => [session.load("s:" + day), session.load("k:" + day)]));
}

async function decoded(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

export function madeKeep(app) {
  const known = new Map(); // room → { at, list }
  const asked = new Map(); // room → the promise of what the device has
  let reading = null;

  const tell = (room) => app.events.emit("made", room);

  /** What the device kept of a room, once. */
  function fromDevice(room) {
    if (!asked.has(room)) {
      asked.set(room, (async () => {
        const got = await app.blobs.get(keyOf(room)).catch(() => null);
        if (!got?.data || known.has(room)) return;
        try {
          const told = JSON.parse(new TextDecoder().decode(got.data));
          if (Array.isArray(told.list)) { known.set(room, told); tell(room); }
        } catch { /* (not ours: read again from the room) */ }
      })());
    }
    return asked.get(room);
  }

  /**
   * Keeps what is made in an open room. What of it has been read is taken now, its pictures are painted after (the room may be closed
   * by then). days: of a writing room, the ones read; what is known of the others stays.
   */
  async function keep(session, room = session.roomId) {
    const kind = session.room.meta("kind") || "daily-text";
    const read = (doc) => (session.isLoaded(doc) ? session.doc(doc) : null);
    const writing = kind === "daily-text";
    const days = writing ? session.days().filter((d) => session.isLoaded("s:" + d)) : [];
    if (writing ? !days.length : !read(kind === "creative-song" ? "song" : kind === "creative-board" ? "board" : kind === "creative-draw" ? "draw" : "anim")) return;
    const mine = session.memberId || roomEntry(app.store, room)?.memberId || null;
    const made = madeIn(kind, read, { days }).slice(0, MOST);
    const people = new Map(session.room.members().map((m) => [m.id, m]));
    const strokes = new Map(); // (their lines are held on to: the painting comes later)
    for (const p of made) if (p.k === "ink" && !p.whole) {
      const ink = read(p.doc);
      strokes.set(p.id, p.strokes.map((id) => ink.get(id)).filter(Boolean));
    }
    // (Left just now: home's own picture of it was painted a moment ago.)
    const fresh = pictureOf(app.store, room);
    const whole = made.some((p) => p.whole || p.k === "film") ? (fresh && Date.now() - (fresh.at || 0) < 4000 ? fresh : roomPicture(session, kind)) : null;
    await fromDevice(room);
    const before = known.get(room)?.list || [];
    const had = new Map(before.map((p) => [p.id + p.k, p]));
    const list = [];
    for (const p of made) {
      const m = people.get(p.by);
      const out = { ...p, who: { me: !!mine && p.by === mine, ...(m ? { n: m.name.slice(0, 12), c: m.color, ...(m.hex ? { h: m.hex } : {}) } : {}) } };
      delete out.by;
      const old = had.get(p.id + p.k);
      const shape = [p.at, p.strokes?.length, p.cut?.join(), p.src?.length].join("|");
      out.v = shape;
      try {
        if (p.k === "photo") {
          const pic = old?.v === shape && old.img ? { img: old.img, w: old.w, h: old.h } : smallPart(await decoded(p.src), p.cut, SIDE);
          if (!pic) continue;
          Object.assign(out, pic);
          for (const k of ["src", "cut", "turn"]) delete out[k];
        } else if (p.k === "film" || p.whole) {
          if (!whole) continue;
          Object.assign(out, { img: whole.img, n: whole.n, ms: whole.ms, box: whole.box, paper: whole.paper });
        } else if (p.k === "ink") {
          const pic = old?.v === shape && old.img ? { img: old.img, w: old.w, h: old.h } : cutInk(strokes.get(p.id), { rim: true });
          if (!pic) continue;
          Object.assign(out, { img: pic.img, w: pic.w, h: pic.h });
          await pause(0); // (a slow phone: never many at once)
        }
      } catch (err) {
        console.warn(err);
        continue;
      }
      list.push(out);
    }
    const rest = writing ? before.filter((p) => !days.includes(p.day)) : [];
    const told = { at: Date.now(), list: [...list, ...rest].sort((a, b) => b.at - a.at).slice(0, MOST) };
    known.set(room, told);
    tell(room);
    await app.blobs.put(keyOf(room), new TextEncoder().encode(JSON.stringify(told)), "application/json").catch(() => {});
  }

  /** Reads one of my rooms without standing in it. */
  async function look(entry) {
    const session = await openRoom(app, entry.id, { quiet: true });
    try {
      await readWhole(session, session.room.meta("kind") || entry.kind);
      await keep(session, entry.id);
    } finally {
      session.close();
    }
  }

  /**
   * 비서 is open: what the device has of these rooms (the newest first), and then the rooms themselves where that is missing or older than
   * what was done in them. Returns what stops it.
   */
  function follow(entries) {
    const me = (reading = { on: true });
    (async () => {
      for (let i = 0; i < entries.length; i += 6) await Promise.all(entries.slice(i, i + 6).map((e) => fromDevice(e.id)));
      for (const e of entries) {
        if (!me.on) return;
        const had = known.get(e.id);
        if (had && (e.worked || 0) < had.at + LATER_MS) continue;
        try {
          await look(e);
        } catch (err) {
          console.warn(err); // (a room that cannot be read now is shown by its name)
          known.set(e.id, had || { at: 0, list: [] });
          tell(e.id);
        }
        await pause(REST_MS);
      }
      if (me.on) app.events.emit("made", null);
    })();
    return () => { me.on = false; };
  }

  return { of: (room) => known.get(room) || null, keep, follow, fromDevice, busy: () => !!reading?.on };
}

/** The one of this app. */
export const madeOf = (app) => (app.made ||= madeKeep(app));
