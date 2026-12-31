// What 비서 opens on: everything that is mine, by itself in order (the owner, 26 December: "비서는 그방들을 저렇게 내가 준
// 이미지로 정렬하는 그런 느낌", "비서칸으로 들어가면 노트 그거를 잘 볼 수 있고", "비서 버튼을 눌렀는데… 옛날 거랑 똑같아").
// On top my houses in one line (a press shows only what is in it); under them 오늘 · 어제 · 그제 · the date, and under each what I
// wrote, sang, took along and the rooms worked in that day, as pieces of one width (ui/scrap.js), the newest first.
//
// A word finds what holds it, my rooms too, and what is found is gathered into one house (27 December: "어떤프로젝트로서 어떤 단어가 있는
// 그런곳과 찾아서 한곳으로 모은다던가"): all of it chosen, a press leaves one out. A thing has a door more, and is where it was.

import { h, icon, mount, toast } from "./dom.js";
import { scrap, layScraps } from "./scrap.js";
import { houseShape } from "./house.js";
import { roomFaces } from "./room-window.js";
import { things } from "../things.js";
import { houses, addHouse, putInHouse, takeOutOfHouse, removeHouse, roomWords, HOUSE_COLORS, HOUSE_ICONS } from "../houses.js";
import { findThings } from "../things.js";
import { findMatch, snippet } from "../core/search.js";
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
  let query = null; // what is looked for; null: nothing is
  let picked = null; // the ids to be gathered, while they are being chosen
  const field = h("input", { class: "input search-input", id: "ref-find-word", type: "search", enterkeyhint: "search", autocomplete: "off", spellcheck: "false", placeholder: "낱말로 찾기 (제주, 가사…)",
    oninput: () => { query = field.value; picked = null; most = AT_ONCE; draw(); },
    onkeydown: (e) => { if (e.key === "Enter" && !e.isComposing) field.blur(); } });
  const bar = h("div", { class: "sh-bar" });
  const go = h("button", { class: "btn sh-gather", type: "button", id: "ref-gather", hidden: true });
  const el = h("div", { class: "sec-house" }, top, bar, days, go);
  /** The row over the papers: a new note and the glass, or the field while something is looked for. */
  function find(on) {
    query = on ? "" : null;
    picked = null;
    field.value = "";
    most = AT_ONCE;
    mount(bar, on
      ? [h("span", { class: "sh-find-row" }, h("span", { class: "search-icon", "aria-hidden": "true" }, icon("search")), field), h("button", { class: "icon-btn", type: "button", id: "ref-find-close", "aria-label": "찾기 닫기", onclick: () => { find(false); draw(); } }, icon("close"))]
      : [h("button", { class: "sh-new", type: "button", id: "ref-new-note", onclick: () => calls.newNote() }, icon("plus"), "새 노트"),
        h("button", { class: "icon-btn", type: "button", id: "ref-find", "aria-label": "낱말로 찾기", title: "낱말로 찾기", onclick: () => { find(true); draw(); field.focus(); } }, icon("search"))]);
  }
  find(false);
  const lay = () => layScraps([...days.querySelectorAll(".bricks")], { least: 7.2 });

  function all() {
    const rooms = app.store.get("rooms", []).filter((r) => r.id !== here)
      .map((r) => ({ id: r.id, kind: "room", name: r.name || "", at: r.worked || r.at || 0, room: r, item: { room: r.id } }));
    return [...things(app.store).filter((t) => t.id !== here), ...rooms].sort((a, b) => b.at - a.at);
  }
  /** The words of a thing by which it was found, or null. */
  const wordsIn = (t) => [t.kind === "room" ? null : t.note?.page || t.note?.words || t.item?.text, roomWords(app.store)[t.id]?.text].filter(Boolean);
  function found(list) {
    const q = (query || "").trim();
    if (!q) return list;
    const by = new Set(findThings(app.store, q).map((t) => t.id));
    return list.filter((t) => by.has(t.id) || findMatch(t.name, q) || wordsIn(t).some((w) => findMatch(w, q)));
  }
  function piece(t) {
    const choose = () => {
      if (!picked.delete(t.id)) picked.add(t.id);
      made.classList.toggle("picked", picked.has(t.id));
      made.querySelector(".pc-face").setAttribute("aria-pressed", String(picked.has(t.id)));
      sayGather();
    };
    const made = scrap(app, t, { onclick: () => (picked ? choose() : calls.open(t)), put: (!picked && calls.put?.(t)) || null });
    if (picked) {
      made.classList.add("choosing");
      made.classList.toggle("picked", picked.has(t.id));
      made.querySelector(".pc-face").setAttribute("aria-pressed", String(picked.has(t.id)));
      made.append(h("span", { class: "pc-check", "aria-hidden": "true" }, icon("check")));
    }
    // Where the word is in it, when its name does not say it.
    const q = (query || "").trim();
    const s = q && !findMatch(t.name, q) && wordsIn(t).map((w) => snippet(w.replace(/\s+/g, " "), q, 8)).find((x) => x && (t.kind === "room" || x.at > 50)); // (one near the top is seen as it is)
    if (s) made.querySelector(".pc-face").append(h("span", { class: "pc-hit" }, s.before, h("mark", { text: s.match }), s.after));
    // Who is in a room with me, as on its card at home.
    if (t.kind === "room") made.querySelector(".pc-face").append(roomFaces(t.room, facesOf(app.store)) || "");
    return made;
  }
  let seenNow = [];
  const unread = () => { const known = roomWords(app.store); return app.store.get("rooms", []).filter((r) => r.id !== here && !known[r.id]).length; };
  /** What the button at the foot does, said on it. */
  function sayGather() {
    const q = (query || "").trim();
    go.hidden = !q || !seenNow.length;
    if (go.hidden) return;
    const there = houses(app.store).find((x) => x.name === q.slice(0, 30));
    const more = picked && [...picked].filter((id) => !there?.rooms?.includes(id)).length;
    go.disabled = !!picked && !more;
    go.textContent = !picked ? `한곳에 모으기 (${seenNow.length})` : !picked.size ? "모을 것을 골라요" : !more ? `모두 '${q}' 집에 있어요` : there ? `'${q}' 집에 ${more}개 더 모으기` : `'${q}' 집을 짓고 ${more}개 모으기`;
    go.onclick = () => {
      if (!picked) {
        picked = new Set(seenNow.map((t) => t.id));
        field.blur();
        draw();
        return;
      }
      const n = houses(app.store).length;
      const into = there || addHouse(app.store, { name: q, color: HOUSE_COLORS[n % HOUSE_COLORS.length][0], icon: HOUSE_ICONS[n % HOUSE_ICONS.length] });
      const put = [...picked].filter((id) => !into.rooms?.includes(id));
      const now = Date.now();
      put.forEach((id, i) => putInHouse(app.store, id, into.id, now + i));
      const told = () => { app.events.emit("houses"); app.events.emit("notes"); };
      find(false);
      house = into.id;
      told();
      el.closest(".float-body, .sheet")?.scrollTo?.({ top: 0 });
      toast(app.root, `'${into.name}' 집에 ${put.length}개를 모았어요`, 6000, { label: "되돌리기", run: () => {
        if (there) for (const id of put) takeOutOfHouse(app.store, id, into.id);
        else removeHouse(app.store, into.id);
        told();
      } });
    };
  }
  function draw() {
    const looking = query !== null;
    const list = looking ? found(all()) : all();
    seenNow = looking ? list : [];
    if (picked) for (const id of [...picked]) if (!list.some((t) => t.id === id)) picked.delete(id);
    const mine = houses(app.store);
    if (house && !mine.some((x) => x.id === house)) house = null;
    top.hidden = !mine.length || looking;
    mount(top, mine.map((x) => h("button", { class: "house-tile" + (x.id === house ? " on" : ""), type: "button", data: { house: x.id }, "aria-pressed": String(x.id === house), "aria-label": `집 ${x.name}`, onclick: () => { house = house === x.id ? null : x.id; most = AT_ONCE; draw(); } },
      houseShape(x), h("span", { class: "house-name", text: x.name }))));
    const inIt = house && !looking && new Set(mine.find((x) => x.id === house).rooms || []);
    const seen = inIt ? list.filter((t) => inIt.has(t.id)) : list;
    const rows = [];
    for (const t of seen.slice(0, most)) {
      const key = t.at ? dayKey(t.at) : "";
      if (rows.at(-1)?.key !== key) rows.push({ key, at: t.at, items: [] });
      rows.at(-1).items.push(t);
    }
    mount(days,
      rows.map((r) => h("section", { class: "sh-day" }, h("h3", { class: "ref-day", text: r.key ? sayDay(r.key) : "전에" }), h("div", { class: "bricks" }, r.items.map(piece)))),
      !seen.length && h("p", { class: "help", id: "ref-papers-empty", text: looking ? "그 낱말이 있는 것이 없어요." : house ? "이 집에는 아직 아무것도 없어요." : "쓰고, 부르고, 담은 것이 날마다 여기 모여요." }),
      seen.length > most && h("button", { class: "chip sh-more", type: "button", id: "ref-more", text: "더 보기", onclick: () => { most += AT_ONCE; draw(); } }),
      looking && unread() > 0 && h("p", { class: "help small", text: `이 기기에서 아직 열어 보지 않은 방 ${unread()}개는 내용을 몰라요` }));
    sayGather();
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
