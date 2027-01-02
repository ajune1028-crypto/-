// Photos laid on a paper (the owner, 26 December: "사진은 그냥 거기 사진을 올리는 느낌으로 하는 거야. 그리고 사진 크기도 막 그런 거 잘
// 해주고"): in the same document as what is drawn on it (core/ink.js), which keeps { pic } and says where each lies.
//
// x, y and s (its width) are in hundredths of the writing's size, so words and photos keep to one another at every letter
// size. y is counted from under the line of the letter `ch` (words written above take the photo down with them), or from the
// top of the writing where there is none. They are those of it upright: turn (tenths of a degree) is about its own middle, and cut
// (core/hold.js) is the part of it that is seen, which is s wide.

import { validId } from "./crdt.js";
import { filmOf, filmOk } from "./film.js";
import { cutOk, turnOk, shownOf } from "./hold.js";

export const MAX_PIC_CHARS = 45000;
export const PIC_MIN = 300;
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const placeOk = (op) => isInt(op.x, -100000, 100000) && isInt(op.y, -100000, 1000000) && isInt(op.s, 100, 20000) && (op.ch === null || validId(op.ch)) &&
  (op.turn === undefined || turnOk(op.turn)) && (op.cut === undefined || cutOk(op.cut));

/** A photo op as it may come from anyone. */
export function picOk(op) {
  return typeof op.src === "string" && op.src.length <= MAX_PIC_CHARS && /^data:image\/(jpeg|png|webp|gif);base64,/.test(op.src) && isInt(op.w, 1, 20000) && isInt(op.h, 1, 20000) &&
    (op.file === undefined || (typeof op.file === "string" && /^[\w@-]{1,64}$/.test(op.file))) && filmOk(op) && typeof op.by === "string" && op.by.length <= 40 && Number.isFinite(op.at) && placeOk(op);
}
export const picPlaceOk = (op) => validId(op.p) && placeOk(op);

const place = ({ x, y, s, ch, turn = 0, cut = null }) => ({ x: Math.round(x), y: Math.round(y), s: Math.round(s), ch: ch ?? null, turn: Math.round(turn), cut });

/** Lays a photo down. file: its full picture in the room's files; video, dur: it is a film, its first picture is seen. */
export function picOps(clock, ink, { src, w, h, file, video, dur, by, at = Date.now(), ...where }) {
  clock.atLeast(ink.maxN);
  const op = { t: "pic", id: clock.next(), src, w, h, ...(file ? { file } : {}), ...filmOf({ video, dur }), ...place(where), by, at };
  for (const k of ["turn", "cut"]) if (!shownOf(op)[k]) delete op[k];
  return { ops: [op], atoms: [{ k: "ink+", s: op.id }], id: op.id };
}

/** Moves it or makes it another size. */
export function movePicOps(clock, ink, id, to) {
  const pic = ink.pic(id);
  if (!pic) return { ops: [], atoms: [] };
  clock.atLeast(ink.maxN);
  const from = place(pic);
  const next = place({ ...from, ...to });
  return { ops: [{ t: "pset", id: clock.next(), p: id, ...next }], atoms: [{ k: "pset", s: id, from, to: next }] };
}

/** Takes it off. */
export function dropPicOps(clock, ink, id) {
  const pic = ink.pic(id);
  if (!pic || pic.rm % 2 === 1) return { ops: [], atoms: [] };
  clock.atLeast(ink.maxN);
  return { ops: [{ t: "srm", id: clock.next(), s: id, n: pic.rm + 1 }], atoms: [{ k: "ink-", s: id }] };
}

/** The photos of another paper, laid down here where they lay there. ids: what each letter there became here. */
export function copyPicOps(clock, ink, pics, by, ids = new Map()) {
  const ops = [];
  const atoms = [];
  for (const p of pics) {
    const made = picOps(clock, ink, { ...p, ch: ids.get(p.ch) || null, by, at: Date.now() });
    ops.push(...made.ops);
    atoms.push(...made.atoms);
  }
  return { ops, atoms };
}
