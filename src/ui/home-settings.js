// 설정 on home (the owner, 26 December: "설정 맨 아래에 이렇게 나열식으로 있는 거 너무 비효율적이거든… 하나하나 그 정보의 본질,
// 그리고 그거를 어떻게 표현할 건지"). It is where my house is made to fit me, not a list to read: each thing is seen as it is now,
// and changed where it is seen. Only what is there to be read (몸짓), chosen among many (프로필) or looked after (내 것) is a step
// further in. Then, of the first pictures: "너무 꾸꾸꾸꾸 느낌이라서 느좋으로 바꿔줘", "내 프로필이랑 저기 색깔이랑… 개별화도 안 되고": nothing here is dressed
// up. A tile is a flat piece of paper with one thing on it and that thing's name; signs are drawn with one line; my colour is only on
// what is chosen or on. And of the old one: "한번에 뭐 별로 안 내려도 글라스색 바꾸고… 재미있는 점": who I am, my colour, how home looks, the
// letters and the light are all there at the height it opens to.
// (The plan, 12-24-check-and-plan.md 18.18.)

import { h, icon, segmented, formBox } from "./dom.js";
import { settingsPages } from "./settings-pages.js";
import { getSettings, setSetting } from "../identity.js";
import { TEXT_SIZES } from "./theme.js";
import { lookChanger, colourSwatches, tintRow, wearTheme } from "./look-parts.js";
import { houseShape } from "./house.js";
import { smoke } from "./put-away.js";
import { faceOf } from "./face.js";
import { profiles, mainProfile } from "../profiles.js";
import { asPerson } from "./profile-picker.js";
import { mySafety, safetyWords } from "./my-things.js";
import { overallOf } from "../core/home-look.js";
import { buzz } from "./chime.js";

/** What the rooms lie as, one line each: rows, cards, a board of pieces. */
const VIEW_SIGNS = { list: "asList", cards: "asCards", board: "asBoard" };
const LOOKS = [["none", "끄기"], ["some", "조금"], ["mid", "보통"], ["lots", "많이"]];

/** The same as a control where a drop runs from one to the next (ui/dom.js), its words with a mark of their own. */
function marked(seg, draw) {
  for (const b of seg.querySelectorAll("button")) {
    const name = b.textContent;
    b.setAttribute("aria-label", name);
    b.replaceChildren(...draw(b.dataset.value, name));
  }
  return seg;
}
const tile = (cls, name, ...inside) => h("div", { class: "set-tile " + cls }, name && h("span", { class: "set-name", text: name }), ...inside.flat());

/** Something that is on or off: its sign in my colour while it is on. */
function lamp(id, mark, name, on, onChange) {
  const input = h("input", { id, type: "checkbox", checked: on, "aria-label": name });
  const el = h("label", { class: "set-lamp" + (on ? " lit" : ""), for: id }, input, h("span", { class: "lamp-mark" }, icon(mark)), h("span", { class: "lamp-name", text: name }));
  input.addEventListener("change", () => {
    el.classList.toggle("lit", input.checked);
    onChange(input.checked);
  });
  return el;
}

/**
 * Fills `panel` (the open window's). redraw(): home behind it, as it looks now; codeSection: 나의 고유 코드 opened up; enter(text):
 * into a room by its code or link → what went wrong, or null; pages: the ones a step in ({ face, gestures, mine } each an element
 * or (go) => element); chimeOn(): the sound it makes. Returns { wake: the things there are, in their order }.
 */
export function homeSettings(app, panel, { redraw, codeSection, enter, pages, chimeOn = () => {} }) {
  const now = () => getSettings(app.store);
  const change = lookChanger(app);
  const { main, go, page } = settingsPages(panel, "설정");
  const settings = now();

  // Who I am: my face as friends see it; and the key to all of mine.
  const me = h("button", { class: "set-tile w2 set-me", id: "my-face", type: "button", data: { settingsPart: "face" }, onclick: () => go("face") });
  const paintMe = () => {
    const all = profiles(app.store);
    const first = mainProfile(app.store);
    // (My other faces behind it, when there are several.)
    me.replaceChildren(h("span", { class: "set-faces" }, [first, ...all.filter((p) => p.id !== first?.id).slice(0, 2)].map((p) => faceOf(asPerson(app.store, p), "", { letters: 2 }))), h("b", { text: first?.name || "내 프로필" }));
  };
  paintMe();
  const opened = h("div", { class: "set-open", hidden: true }, codeSection);
  const key = h("button", { class: "set-tile w2 set-key", id: "my-code-open", type: "button", "aria-expanded": "false", onclick: () => {
    opened.hidden = !opened.hidden;
    key.setAttribute("aria-expanded", String(!opened.hidden));
  } }, icon("key"), h("b", { text: "나의 고유 코드" }));

  // Whether all of mine is safe.
  const mine = h("button", { class: "set-tile w2 set-mine", id: "my-things", type: "button", data: { settingsPart: "diag" }, onclick: () => go("diag") });
  let stopSmoke = null;
  let saidBefore = "";
  const paintMine = () => {
    const s = mySafety(app);
    const words = safetyWords(s);
    const said = JSON.stringify([s.kind, words]);
    if (said === saidBefore) return;
    saidBefore = said;
    const house = houseShape({ color: now().accent && now().accent !== "clear" ? now().accent : now().accent === "clear" ? "#3a3d46" : "#2466dc", icon: s.kind === "all" ? "check" : s.kind === "going" ? "upload" : "home" });
    stopSmoke = null;
    if (s.kind === "going") stopSmoke = smoke(house);
    mine.dataset.state = s.kind;
    mine.replaceChildren(house, h("b", { text: words.state }), h("em", { text: words.count }));
  };
  paintMine();
  const watch = setInterval(() => (mine.isConnected ? paintMine() : clearInterval(watch)), 900);

  // My colour, which the whole house wears: a finger along the row tries them on.
  const colour = tile("w4 set-colour", null, tintRow(app, change, { name: "글라스 색", back: "", over: colourSwatches(app, change) }));

  // How my home looks. 방 보기 comes above 글자 크기 (the owner, 10 December), and what goes with it is under it.
  const looks = h("div", { class: "set-line" }, h("span", { class: "set-name", text: "미리보기" }),
    segmented(LOOKS.map(([v, name]) => [v, name, "room-look-" + v]), overallOf(settings.homePreview), (v) => { setSetting(app.store, "homePreview", v); redraw(); }, "homePreview"));
  looks.hidden = settings.roomView === "list";
  const view = tile("w4 set-view", null, h("div", { class: "set-line" }, h("span", { class: "set-name", text: "방 보기" }),
    marked(segmented([["list", "목록"], ["cards", "카드"], ["board", "보드"]].map(([v, name]) => [v, name, "room-view-" + v]), ["list", "board"].includes(settings.roomView) ? settings.roomView : "cards", (v) => {
      setSetting(app.store, "roomView", v);
      redraw();
      looks.hidden = v === "list";
    }, "roomView"), (v, name) => [icon(VIEW_SIGNS[v]), h("span", { class: "seg-name", text: name })])), looks);
  const letters = tile("w2 set-letters", "글자",
    marked(segmented(TEXT_SIZES.map(([v, name]) => [String(v), name, "text-" + String(v).replace(".", "-")]), String(settings.textScale || 1), (v) => change("textScale", Number(v)), "textSize"),
      (v) => [h("span", { class: "seg-name", style: { fontSize: (0.72 + (Number(v) - 0.9) * 1.4).toFixed(2) + "rem" }, text: "가" })]));
  const light = tile("w2 set-light", "밝기",
    marked(segmented([["light", "밝게"], ["dark", "어둡게"], ["system", "기기 따라"]], settings.theme, (v) => wearTheme(app, change, light.querySelector(`[data-value="${v}"]`), v), "themeChoice"),
      (v) => [h("span", { class: "seg-name" }, icon(v === "light" ? "sun" : v === "dark" ? "moon" : "halfSun"))]));

  // What is awake.
  const lamps = tile("w4 set-lamps", null,
    lamp("set-sounds", "sound", "효과음", settings.soundEffects !== false, (on) => { change("soundEffects", on); if (on) chimeOn(); }),
    lamp("set-haptics", "shake", "진동", settings.haptics !== false, (on) => { change("haptics", on); if (on) buzz(app, 30); }),
    lamp("set-reference", "book", "비서", settings.reference !== false, (on) => { setSetting(app.store, "reference", on); app.events.emit("settings"); redraw(); }),
    lamp("games-on", "game", "미니게임", settings.games !== false, (on) => setSetting(app.store, "games", on)));

  // The way to a friend's room.
  const field = h("input", { class: "set-field", id: "code", type: "text", maxLength: 200, autocapitalize: "off", autocomplete: "off", spellcheck: "false", placeholder: "친구에게 받은 코드나 링크", "aria-label": "방 코드" });
  const error = h("p", { class: "error", id: "form-error", role: "alert" });
  const enterNow = async () => {
    if (button.disabled) return;
    button.disabled = true;
    error.textContent = "";
    const wrong = await enter(field.value);
    button.disabled = false;
    if (wrong) error.textContent = wrong;
  };
  const button = h("button", { class: "set-enter", id: "open-code", type: "button", "aria-label": "들어가기", onclick: enterNow }, icon("back"));
  field.addEventListener("input", () => door.classList.toggle("ready", !!field.value.trim()));
  const door = tile("w4 set-door", null, h("label", { class: "set-sign", id: "by-code", for: "code", "aria-label": "코드로 들어가기" }, icon("door")), formBox(enterNow, field, button), error);

  // 햇살's own ways, and what one can do with the fingers.
  const sun = tile("w2 set-sun", "햇살을 다시 누르면", segmented([["shut", "닫혀요"], ["round", "옆으로"]], settings.panelCycle === true ? "round" : "shut", (v) => setSetting(app.store, "panelCycle", v === "round"), "panelCycle"));
  const recent = tile("w2 set-recent", "최근 검색", segmented([["5", "5", "recent-5"], ["10", "10", "recent-10"], ["20", "20", "recent-20"]], String(settings.recentSearchMax || 5), (v) => setSetting(app.store, "recentSearchMax", Number(v)), "recentMax"));
  const hands = h("button", { class: "set-tile w2 set-hands", id: "my-gestures", type: "button", data: { settingsPart: "gestures" }, onclick: () => go("gestures") },
    icon("hand"), h("b", { text: "몸짓" }));

  main.classList.add("set-grid");
  main.append(me, key, opened, colour, view, letters, light, lamps, door, mine, hands, sun, recent);
  panel.append(main, page("face", "내 프로필", pages.face(paintMe)), page("gestures", "몸짓", pages.gestures()), page("diag", "내 것", pages.mine()));
  return { wake: [me, key, colour, view, letters, light, lamps, door, mine, hands, sun, recent] };
}
