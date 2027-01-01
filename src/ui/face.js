// A person, the same everywhere (home's cards, the guest book, a room's nameplate, who is here, settings): in the middle
// the photo they chose or their name, round it their colour (core/face.js).

import { h } from "./dom.js";
import { currentTheme } from "./theme.js";
import { personColor } from "../core/paint.js";
import { crownOf } from "./crown.js";
import { lettersOf, saidName, validFace } from "../core/face.js";

/**
 * member: { name, color, hex, face (their photo or null) }, or null (someone the room no longer knows by name). letters: how many of their name's
 * stand in the middle where there is no photo; its size is the place's (--face). host: the room's 방장, who wears a crown.
 */
export function faceOf(member, cls = "", { letters = 1, host = false } = {}) {
  const name = member ? saidName(member.name) : "누군가";
  const photo = member?.face && validFace(member.face) ? member.face : null;
  const said = member ? lettersOf(member.name, letters) : "";
  const el = h("span", { class: "face" + (cls ? " " + cls : "") + (photo ? " photo" : "") + (host ? " host" : ""), role: "img", "aria-label": host ? name + ", 방장" : name, title: name },
    photo ? h("i", { style: { backgroundImage: `url("${photo}")` } }) : h("b", { class: [...said].length > 1 ? "two" : "", text: said }), host && crownOf());
  if (member) el.style.setProperty("--c", personColor(member, currentTheme()));
  return el;
}
