// What a house is given when it is built or changed: its name, its colour, its icon. One form wherever that is done (햇살's
// window; the card over the planet, ui/new-house.js), small enough to be seen whole: the house itself, its name and the
// button in one row on top, so nothing has to be scrolled to (the owner, 2 January, of the old one, a tall page whose
// button lay under the screen's foot: "지금 너무 그 아래로 가 있어").

import { h, icon } from "./dom.js";
import { HOUSE_COLORS, HOUSE_ICONS } from "../houses.js";
import { houseShape } from "./house.js";

/** draft: { name, color, icon }, changed in place. say: the button's word. onChange(): after each change; onSave(): the button, or 확인 on the keys. */
export function houseForm({ draft, say, onChange = () => {}, onSave }) {
  const preview = h("span", { class: "build-preview" });
  const paint = () => {
    preview.replaceChildren(houseShape(draft));
    onChange();
  };
  const name = h("input", { class: "input", id: "house-name", maxlength: 30, autocomplete: "off", enterkeyhint: "done", placeholder: "집 이름", "aria-label": "집 이름", value: draft.name, oninput: () => { draft.name = name.value; onChange(); } });
  name.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); onSave(); } });
  const choose = (box, key, value) => (e) => {
    draft[key] = value;
    for (const b of box().children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
    paint();
  };
  const colors = h("div", { class: "house-colors", id: "house-colors", role: "group", "aria-label": "집 색" },
    HOUSE_COLORS.map(([k, c, label]) => h("button", { class: "house-color", type: "button", data: { color: k }, "aria-label": label, "aria-pressed": String(draft.color === k), style: { "--c": c }, onclick: choose(() => colors, "color", k) })));
  const icons = h("div", { class: "house-icons", id: "house-icons", role: "group", "aria-label": "집 아이콘" },
    HOUSE_ICONS.map((k) => h("button", { class: "house-icon-pick", type: "button", data: { icon: k }, "aria-pressed": String(draft.icon === k), "aria-label": k, onclick: choose(() => icons, "icon", k) }, icon(k))));
  paint();
  return h("div", { class: "build" },
    h("div", { class: "build-first" }, preview, name, h("button", { class: "btn", id: "house-save", type: "button", text: say, onclick: onSave })),
    colors, icons);
}
