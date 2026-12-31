// Handing something to 비서 (the owner, 25 December: "그거를 비서에게 주는거라던지 그거를 스크롤 해서 비서 아이콘에 가져다 놓으면"):
// whatever is held in a room is taken onto the 비서 icon at the top and let go. 비서 opens its eyes as it comes near, and
// takes a copy into its 바구니; the thing itself goes back to where it was. One finger at a time, so there is one of these.

import { toast } from "./dom.js";
import { secretaryFace } from "./secretary-face.js";
import { carryMarble } from "./carry.js";

const NEAR = 130; // px from the icon at which 비서 looks up
const ROUND = 12; // px around the icon that still count as on it

let door = null; // the icon something is near now
let note = null; // the note floating beside the room (ui/note-float.js), while the finger is over it
let on = false;
let out = null; // held in the floating note and taken out of it, over the room: { x, y, marble }

const shut = () => {
  door?.classList.remove("looks", "takes");
  door?.querySelector(":scope > .sec-face")?.remove();
  door = null;
  on = false;
  note?.classList.remove("takes");
  note = null;
};
const back = () => {
  out?.marble.remove();
  out = null;
};

/**
 * Something held is at (x, y) on the screen: whether letting go there gives it to 비서. of: { el: where it is held, mark, name,
 * src: its picture }: what is held in the floating note itself goes out of it into the room.
 */
export function giveOver(x, y, of = null) {
  const float = document.getElementById("note-float");
  const f = float?.take && float.getBoundingClientRect();
  const mine = !!f && float.contains(of?.el);
  const within = f && x > f.left && x < f.right && y > f.top && y < f.bottom;
  if (mine && within) return shut(), back(), false;
  if (mine) {
    out ||= { marble: carryMarble(of.mark || "photo", of.name || "", of.src) };
    Object.assign(out, { x, y });
    out.marble.to(x, y);
  }
  if (within) {
    if (note !== float) shut();
    note = float;
    note.classList.add("takes");
    return on = true;
  }
  if (note) shut();
  const b = document.getElementById("room-reference");
  const r = b?.getBoundingClientRect();
  if (!r?.width) return shut(), false;
  const dx = Math.max(r.left - x, 0, x - r.right);
  const dy = Math.max(r.top - y, 0, y - r.bottom);
  if (Math.hypot(dx, dy) > NEAR) return shut(), false;
  if (door !== b) {
    shut();
    door = b;
    b.append(secretaryFace());
    b.classList.add("looks");
  }
  on = dx <= ROUND && dy <= ROUND;
  b.classList.toggle("takes", on);
  return on;
}

/** The finger went up: whether it was on 비서, who then takes it (take() puts a copy into the 바구니; false: there was nothing). */
export function giveDrop(root, take) {
  const b = door;
  const given = on;
  const into = note;
  const room = out;
  shut();
  back();
  if (!given && room) {
    const float = document.getElementById("note-float");
    if (take({ quiet: true }) !== false) toast(root, float?.give?.({ x: room.x, y: room.y }) ? "방에 놓았어요" : "이 방에는 놓을 수 없어요", 2400);
    return true;
  }
  if (!given) return false;
  // Over my note: into it, from the copy just made.
  if (into) {
    if (take() !== false) toast(root, into.take() ? "노트에 넣었어요" : "이것은 노트에 넣을 수 없어요", 2400);
    return true;
  }
  if (take() !== false) {
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) b.animate?.([{ scale: 1.3 }, { scale: 0.9, offset: 0.5 }, { scale: 1 }], { duration: 320, easing: "ease-out" });
    toast(root, "비서에게 줬어요", 3200, { label: "보기", run: () => b.isConnected && b.click() });
  }
  return true;
}

/** Let go of without being put down (a second finger, a call coming in). */
export const giveOff = () => { shut(); back(); };
