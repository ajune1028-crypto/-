// What 비서 opens on: everything that is mine, by itself in order (the owner, 26 December: "비서는 그방들을 저렇게 내가 준
// 이미지로 정렬하는 그런 느낌", "비서칸으로 들어가면 노트 그거를 잘 볼 수 있고", "비서 버튼을 눌렀는데… 옛날 거랑 똑같아").
// On top my houses in one line (a press shows only what is in it); under them 오늘 · 어제 · 그제 · the date, and under each what I
// wrote, sang, took along and the rooms worked in that day, as pieces of one width (ui/scrap.js), the newest first.

import { h, icon, mount } from "./dom.js";
import { scrap, layScraps } from "./scrap.js";
import { houseShape } from "./house.js";
import { roomFaces } from "./room-window.js";
import { things } from "../things.js";
import { houses } from "../houses.js";
import { facesOf } from "../faces.js";
import { dayKey, sayDay } from "../core/time.js";

/** How many pieces stand there at first, and come with each 더 보기. */
const AT_ONCE = 40;

/**
 * { el, draw(), stop() }. here: the room it is opened in (or null). calls: newNote(), open(thing), put(thing) → what a
 * piece's ＋ does in this room, or null; playing() → the id of the recording being heard.
 */
export function secretaryHouse(app, { here = null, calls }) {
  let house = null; // only what is in this one
  let most = AT_ONCE;
  const top = h("div", { class: "sh-houses", id: "ref-houses" });
  const days = h("div", { class: "sh-days", id: "ref-papers" });
  const el = h("div", { class: "sec-house" }, top, days);
  const lay = () => layScraps([...days.querySelectorAll(".bricks")], { least: 7.2 });

  function all() {
    const rooms = app.store.get("rooms", []).filter((r) => r.id !== here)
      .map((r) => ({ id: r.id, kind: "room", name: r.name || "", at: r.worked || r.at || 0, room: r, item: { room: r.id } }));
    return [...things(app.store).filter((t) => t.id !== here), ...rooms].sort((a, b) => b.at - a.at);
  }
  function piece(t) {
    const made = scrap(app, t, { onclick: () => calls.open(t), put: calls.put?.(t) || null });
    // Who is in a room with me, as on its card at home.
    if (t.kind === "room") made.querySelector(".pc-face").append(roomFaces(t.room, facesOf(app.store)) || "");
    return made;
  }
  function draw() {
    const list = all();
    const mine = houses(app.store);
    if (house && !mine.some((x) => x.id === house)) house = null;
    top.hidden = !mine.length;
    mount(top, mine.map((x) => h("button", { class: "house-tile" + (x.id === house ? " on" : ""), type: "button", data: { house: x.id }, "aria-pressed": String(x.id === house), "aria-label": `집 ${x.name}`, onclick: () => { house = house === x.id ? null : x.id; most = AT_ONCE; draw(); } },
      houseShape(x), h("span", { class: "house-name", text: x.name }))));
    const inIt = house && new Set(mine.find((x) => x.id === house).rooms || []);
    const seen = inIt ? list.filter((t) => inIt.has(t.id)) : list;
    const rows = [];
    for (const t of seen.slice(0, most)) {
      const key = t.at ? dayKey(t.at) : "";
      if (rows.at(-1)?.key !== key) rows.push({ key, at: t.at, items: [] });
      rows.at(-1).items.push(t);
    }
    mount(days,
      h("button", { class: "sh-new", type: "button", id: "ref-new-note", onclick: () => calls.newNote() }, icon("plus"), "새 노트"),
      rows.map((r) => h("section", { class: "sh-day" }, h("h3", { class: "ref-day", text: r.key ? sayDay(r.key) : "전에" }), h("div", { class: "bricks" }, r.items.map(piece)))),
      !seen.length && h("p", { class: "help", id: "ref-papers-empty", text: house ? "이 집에는 아직 아무것도 없어요." : "쓰고, 부르고, 담은 것이 날마다 여기 모여요." }),
      seen.length > most && h("button", { class: "chip sh-more", type: "button", id: "ref-more", text: "더 보기", onclick: () => { most += AT_ONCE; draw(); } }));
    light();
    lay();
  }
  /** The recording being heard glows, its ▶ a ■. */
  function light() {
    const id = calls.playing?.();
    for (const s of days.querySelectorAll('.scrap[data-kind="sound"]')) {
      const on = s.dataset.thing === id;
      if (s.classList.toggle("on", on) !== (s.dataset.lit === "1")) {
        s.dataset.lit = on ? "1" : "";
        s.querySelector(".pc-play")?.replaceChildren(icon(on ? "stop" : "play"));
      }
    }
  }
  let wide = 0;
  const watch = new ResizeObserver(() => {
    if (days.clientWidth && days.clientWidth !== wide) { wide = days.clientWidth; lay(); }
  });
  watch.observe(days);
  return { el, draw, light, stop: () => watch.disconnect() };
}
