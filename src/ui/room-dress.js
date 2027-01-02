// 방 꾸미기 (the owner, 25 December: "방 꾸미는 접근성도 키웠으면", "미리보기를 뭐로 할지, 어떻게 들어가서 할지도 잘 설계",
// "얼마만큼 보이고 어떻게 보이고 싶고… 잘라서 하트 모양으로"): a room on home is a door, and this hangs its sign. Three rows,
// read from the top: what is seen (the room as it is now, one of its photos, a photo of mine, or its round mark alone),
// cut in what shape, and how much of it. Whatever is pressed is seen at once; nothing to save. The same rows stand in the
// bar over a held room and in 방 정보 (ui/home.js dressOf), so there is one thing to learn, by whichever way one comes.

import { h, icon } from "./dom.js";
import { SHAPES } from "../core/home-look.js";
import { SHAPE_NAMES, shapeIcon } from "./look-cutter.js";
import { watchPickers } from "./picker-watch.js";

/**
 * mark: the kind's icon. onWhat("mark" | "page" | "door" | photo), onShape(id), onMuch(0…100) while the finger is on the
 * slider and onMuchDone() when it is let go, onFile(file) a photo of mine, onSilent() when the chooser never opens. Returns { el, show(now), stop() } with
 *   now: { what: "mark" | "page" | "door", shape, much, page: whether the room has anything of its own to show,
 *          door: the picture hung now or null, photos: [{ id, url }] of the room, hung: the id of the one that hangs }.
 */
export function dressRows({ mark, onWhat, onShape, onMuch, onMuchDone, onFull, onFile, onSilent }) {
  const file = h("input", { type: "file", accept: "image/*", id: "dress-file", class: "vh", tabindex: "-1" });
  file.addEventListener("change", () => {
    const f = file.files?.[0];
    file.value = "";
    if (f) onFile(f);
  });
  const stop = watchPickers([file], onSilent);
  const whats = h("div", { class: "dress-whats", role: "group", "aria-label": "무엇을 보일까요" });
  const shapes = h("div", { class: "room-bar-shapes dress-shapes", role: "group", "aria-label": "모양" },
    SHAPES.map((s) => h("button", { type: "button", data: { look: s }, "aria-label": SHAPE_NAMES[s], title: SHAPE_NAMES[s], "aria-pressed": "false", onclick: () => onShape(s) }, shapeIcon(s))));
  const range = h("input", { type: "range", class: "look-much", id: "look-much", min: "0", max: "100", step: "1", "aria-label": "얼마만큼 보일까요", oninput: () => { fill(); onMuch(Number(range.value)); }, onchange: () => onMuchDone() });
  const fill = () => range.style.setProperty("--v", range.value + "%");
  // Cut in a shape, it can also fill the whole of its card (the owner, 26 December: "그런 스타일로 되게끔 하는 것도 선택지에 넣자").
  const full = h("button", { type: "button", class: "look-full", id: "look-full", "aria-pressed": "false", text: "가득", onclick: () => onFull(full.getAttribute("aria-pressed") !== "true") });
  const much = h("div", { class: "look-line" }, h("i", { class: "look-end look-end-mark", "aria-hidden": "true" }, icon(mark)), range, h("i", { class: "look-end look-end-page", "aria-hidden": "true" }), full);
  const what = (id, name, on, inner, pick) => h("button", { type: "button", class: "dress-what", data: { what: id }, "aria-label": name, title: name, "aria-pressed": String(on), onclick: pick }, inner);
  const picture = (url) => h("i", { class: "dress-pic", style: { backgroundImage: `url("${url}")` } });
  return {
    el: h("div", { class: "room-dress" }, whats, shapes, much, file),
    show(now) {
      const other = now.door && !now.photos.some((p) => p.id === now.hung);
      const at = whats.scrollLeft;
      whats.replaceChildren(...[
        what("mark", "동그라미만", now.what === "mark", h("i", { class: "look-end look-end-mark" }, icon(mark)), () => onWhat("mark")),
        now.page && what("page", "지금 모습", now.what === "page", h("i", { class: "look-end look-end-page" }), () => onWhat("page")),
        other && what("door", "걸어 둔 사진", now.what === "door", picture(now.door), () => onWhat("door")),
        ...now.photos.map((p, i) => what("photo", `이 방의 사진 ${i + 1}`, now.what === "door" && p.id === now.hung, picture(p.url), () => onWhat(p))),
        h("label", { class: "dress-what dress-add", for: "dress-file", role: "button", "aria-label": "내 사진 걸기", title: "내 사진 걸기" }, icon("photo")),
      ].filter(Boolean));
      whats.scrollLeft = at;
      for (const b of shapes.children) b.setAttribute("aria-pressed", String(now.what !== "mark" && b.dataset.look === now.shape));
      full.hidden = now.what === "mark" || now.shape === "page" || now.shape === "cut";
      full.setAttribute("aria-pressed", String(!!now.full));
      range.value = String(now.much);
      fill();
      // Nothing to cut or size where there is nothing to be seen yet.
      shapes.hidden = much.hidden = !now.page && !now.door;
    },
    stop,
  };
}
