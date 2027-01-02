// A new house is built where it will stand (the owner, 2 January, three photos: a room put on 새 집 sent the planet away and a
// tall page of 햇살 came up from the screen's foot instead, "지금 너무 그 아래로 가 있어… 이어지는 거라든지 뭐 문제가 엄청 많아").
// The planet stays and turns its + to the middle; the + is the house now, wearing each colour, icon and name as it is chosen.
// The card with those choices stands right over it, its tail at the house; with the keys up it goes to the top of what is
// still seen. 짓기: the room goes in under the new roof like into any other.

import { h, icon, swallowPress } from "./dom.js";
import { HOUSE_COLORS, HOUSE_ICONS } from "../houses.js";
import { houseForm } from "./house-form.js";

/**
 * planet: the one that is out, kept (ui/house-arc.js keep()); room: { name, icon }; onBuild(draft, tile): 짓기, once.
 * Returns { close() }. It goes with its planet, by its ✕, by a press anywhere else and by Escape; then nothing is built.
 */
export function openNewHouse(app, { planet, room, onBuild }) {
  const draft = { name: "", color: HOUSE_COLORS[0][0], icon: HOUSE_ICONS[0] };
  let gone = false;
  const form = houseForm({ draft, say: "짓기", onChange: () => planet.plot(draft), onSave: () => {
    if (gone) return;
    leave();
    onBuild(draft, planet.plot(draft));
  } });
  const card = h("div", { class: "new-house", id: "new-house", role: "dialog", "aria-label": "집 짓기" },
    h("div", { class: "new-house-head" },
      h("h2", { text: "집 짓기" }),
      h("span", { class: "new-house-room" }, icon(room.icon), h("span", { text: room.name })),
      h("button", { class: "icon-btn", id: "new-house-close", type: "button", "aria-label": "짓지 않고 닫기", onclick: () => close() }, icon("close"))),
    form,
    h("span", { class: "new-house-tail", "aria-hidden": "true" }));
  document.body.append(card);

  /** Right over the house; with the keys up, at the top of what is still seen. */
  function place() {
    const kb = app.keyboard?.now;
    const up = !!kb?.up;
    const top = up ? kb.top + 8 : 8;
    const foot = up ? kb.top + kb.height - 8 : planet.eaves(innerWidth / 2) - 8;
    card.style.maxHeight = Math.max(160, (up ? foot : innerHeight - 8) - top) + "px";
    card.style.top = Math.max(top, foot - card.offsetHeight) + "px";
    // (Where it cannot stand clear of the house, a phone on its side, the house is shown in it instead.)
    card.classList.toggle("off", up || top + card.offsetHeight > foot + 4);
  }
  place();
  const unwatch = app.events.on("keyboard", place);

  const outside = (e) => {
    if (gone || card.contains(e.target)) return;
    // (A press on the planet is on the house being built: nothing.)
    swallowPress(e);
    if (!planet.el.contains(e.target) && !planet.among(e.clientX, e.clientY)) close();
  };
  const key = (e) => { if (e.key === "Escape") close(); };
  window.addEventListener("pointerdown", outside, true);
  window.addEventListener("keydown", key, true);
  window.addEventListener("resize", place);
  planet.onClose = () => leave();

  function leave() {
    if (gone) return;
    gone = true;
    planet.onClose = null;
    unwatch?.();
    window.removeEventListener("pointerdown", outside, true);
    window.removeEventListener("keydown", key, true);
    window.removeEventListener("resize", place);
    if (card.contains(document.activeElement)) document.activeElement.blur();
    card.classList.add("leaving");
    setTimeout(() => card.remove(), 170);
  }
  function close() {
    leave();
    planet.release();
  }
  return { close };
}
