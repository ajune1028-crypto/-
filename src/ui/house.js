// A house, drawn one way wherever it stands: in 햇살's window, on the planet that rises under a held room, small beside a
// room's name (the owner, 25 December, a photo of the window's: "원래는 이런 디자인인데, 행성에는 디자인이 다르게 들어가 있어서
// 얘기를 한 거잖아"). One deep colour of glass with the light on its upper half, a ㅅ roof, a small chimney, a white icon
// (17 November). Nothing that shows a house changes how it is drawn; at most what it casts under it.
// Its details are the owner's choice among five, 25 December: "B로 해주고 b디자인", "둥근 것도 약간 추가해줘 꼭대기가" - a
// thicker roof with shorter eaves and a softly rounded top, rounder corners below.

import { h, icon } from "./dom.js";
import { HOUSE_COLORS } from "../houses.js";

export function houseColor(key) {
  if (/^#[0-9a-f]{6}$/i.test(key || "")) return key;
  return (HOUSE_COLORS.find(([k]) => k === key) || HOUSE_COLORS[0])[1];
}

/** house: { color, icon }. */
export function houseShape(house) {
  const wrap = h("span", { class: "house-shape", "aria-hidden": "true" });
  wrap.style.setProperty("--house", houseColor(house.color));
  wrap.innerHTML = '<svg viewBox="0 0 100 100"><rect class="house-chimney" x="66" y="14.5" width="12.5" height="24" rx="3.6"/>' +
    '<path class="house-body" d="M44 20.5 Q50 14.9 56 20.5 L83 43 V80 Q83 91 72 91 H28 Q17 91 17 80 V43 Z"/>' +
    '<path class="house-shine" d="M45.2 28.4 Q50 24 54.8 28.4 L77 47 V57 Q50 48 23 59 V47 Z"/>' +
    '<path class="house-roof" d="M12.5 45.5 L44 19 Q50 13.3 56 19 L87.5 45.5"/></svg>';
  const mark = icon(house.icon || "home");
  mark.classList.add("house-mark");
  wrap.append(mark);
  return wrap;
}

/** The place for a new house: a dashed plot with a +. */
export const housePlan = () => h("span", { class: "house-shape house-plan", "aria-hidden": "true" }, icon("plus"));
