// 내 프로필 on the screen (src/profiles.js): a row of my faces with their names, an empty seat at its end for another; and what one of
// them is - photo, name, colour - to change. The same row on home (설정 → 내 프로필), in a room (이 방의 나: the one pressed is how I
// look there) and at a room's door. As KakaoTalk's 멀티프로필 and Netflix's faces are chosen: from a line of faces, the last place adds.

import { h, icon, inputRow, mount, toast } from "./dom.js";
import { faceOf } from "./face.js";
import { faceEditor } from "./face-editor.js";
import { colorChoice } from "./my-color.js";
import { myOwnColor } from "./theme.js";
import { photosToWear } from "../faces.js";
import { pictureOf } from "./preview-pic.js";
import { getSettings } from "../identity.js";
import { profiles, profileOf, mainProfile, setMainProfile, saveProfile, addProfile, removeProfile } from "../profiles.js";

/** A profile as a person: { name, face, color, hex }. */
export const asPerson = (store, p) => ({ name: p.name || "나", face: p.face, ...(myOwnColor(getSettings(store), p.color) || { color: 0, hex: null }) });

/**
 * The row: chosen() is the id of the one marked (or null); onPick(id); onAdd() for the seat at the end (none: no seat).
 * look(p): how a face is shown when not as the profile has it (the one worn in a room may have another colour there).
 */
export function profileRow({ store, chosen, onPick, onAdd = null, look = null }) {
  const el = h("div", { class: "profiles", id: "profiles", role: "group", "aria-label": "내 프로필" });
  const redraw = () => {
    const now = chosen();
    const kept = new Map([...el.children].map((b) => [b.dataset.profile, b]));
    mount(el, profiles(store).map((p) => {
      // (The same button from draw to draw: a finger may be on it.)
      const b = kept.get(p.id) || h("button", { class: "profile", type: "button", data: { profile: p.id }, onclick: () => onPick(p.id) });
      mount(b, faceOf(look?.(p) || asPerson(store, p), "", { letters: 2 }), h("span", { text: p.name || "이름 없음" }));
      b.setAttribute("aria-pressed", String(p.id === now));
      return b;
    }), onAdd && h("button", { class: "profile free", type: "button", id: "profile-add", onclick: onAdd }, h("span", { class: "profile-seat" }, icon("plus")), h("span", { text: "새 프로필" })));
  };
  redraw();
  return { el, redraw, show: () => el.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "center" }) };
}

/** Another profile, right after the others: named by whoever makes it. */
export function newProfile(app) {
  const made = addProfile(app.store, { name: "" });
  if (!made) toast(app.root, "프로필은 60개까지예요");
  return made;
}

/** One profile to change (its face stands in the row above): its photo or name, its name, its colour. onChange(): something of it changed. */
export function profileEditor({ app, id, onChange }) {
  const { store } = app;
  const now = () => profileOf(store, id);
  const keep = (fields) => { saveProfile(store, id, fields); onChange(); };
  const face = faceEditor({ bare: true, me: () => asPerson(store, now()), worn: now().face, photos: photosToWear(store, pictureOf), say: (words) => toast(app.root, words, 3600),
    onWear: (img) => {
      keep({ face: img });
      toast(app.root, img ? "이 사진이 이 프로필의 얼굴이에요" : "이름이 이 프로필의 얼굴이에요", 1800);
    } });
  const name = inputRow("profile-name", "이름", { maxLength: 20, value: now().name, placeholder: "친구에게 보일 이름",
    onchange: () => { const v = name.input.value.trim(); if (v && v !== now().name) { keep({ name: v }); face.redraw(); } } });
  const colors = colorChoice({ app, now: () => asPerson(store, now()), onPick: (c, done) => { if (done) { keep({ color: c.hex || c.color }); face.redraw(); back.hidden = false; } } });
  const back = h("button", { class: "chip", id: "color-own-back", type: "button", text: "글라스 색 따라가기", hidden: now().color === null,
    onclick: () => { keep({ color: null }); back.hidden = true; colors.redraw(); face.redraw(); } });
  const el = h("div", { class: "profile-editor", data: { profile: id } }, face.el,
    h("div", { class: "form" }, name.row,
      h("div", { class: "row" }, h("span", { class: "label", text: "색" }), colors.el,
        h("p", { class: "help color-note" }, h("span", { text: "글과 녹음이 이 색이에요. 먼저 온 사람과 겹치면 그 방에서만 다른 색으로 시작해요." }), back))));
  return { el, name: name.input, redraw: () => { face.redraw(); colors.redraw(); } };
}

/** 설정 → 내 프로필: the row, and the one chosen in it to change right under it. onChange(): home's own face may have changed. */
export function profilesPage({ app, onChange }) {
  const { store } = app;
  let id = mainProfile(store).id;
  const body = h("div", {});
  const row = profileRow({ store, chosen: () => id, onPick: (next) => { if (next !== id) { id = next; draw(); } },
    onAdd: () => {
      const made = newProfile(app);
      if (!made) return;
      id = made.id;
      draw();
      row.show();
      body.querySelector("#profile-name")?.focus();
    } });
  function draw() {
    row.redraw();
    onChange();
    const editor = profileEditor({ app, id, onChange: () => { row.redraw(); onChange(); foot(); } });
    const under = h("div", { class: "profile-foot" });
    const foot = () => {
      const first = mainProfile(store).id === id;
      const many = profiles(store).length > 1;
      mount(under,
        many && h("button", { class: "chip", type: "button", id: "profile-first", "aria-pressed": String(first), onclick: () => { setMainProfile(store, id); foot(); onChange(); } }, first ? "새 방에 들어갈 때 쓰는 프로필" : "새 방에 들어갈 때 이걸로"),
        many && h("button", { class: "chip", type: "button", id: "profile-remove", onclick: (e) => {
          // Pressed twice: a photo and a name are gone with it.
          const b = e.currentTarget;
          if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "한 번 더 누르면 지워요"; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = "지우기"; } }, 3200); return; }
          if (removeProfile(store, id)) { id = mainProfile(store).id; draw(); toast(app.root, "지웠어요. 쓰던 방에서는 그 모습 그대로예요", 2600); }
        }, text: "지우기" }));
    };
    foot();
    mount(body, editor.el, under);
  }
  draw();
  return h("div", { class: "profiles-page" }, row.el, body);
}

/**
 * Who I come into a room as, for a form with a field for my name (a room made, a door): the row of my faces when I have
 * several; the name goes with the one chosen unless another was typed. Returns { el (or null), profile(), fields(typed) }.
 */
export function comingAs({ app, name, onPick = () => {} }) {
  const { store } = app;
  let id = mainProfile(store).id;
  const profile = () => profileOf(store, id) || mainProfile(store);
  const row = profiles(store).length > 1 ? profileRow({ store, chosen: () => id, onPick: (next) => {
    const was = profile().name;
    id = next;
    row.redraw();
    if (!name.value.trim() || name.value.trim() === was) name.value = profile().name;
    onPick();
  } }) : null;
  return {
    el: row && h("div", { class: "row" }, h("span", { class: "label", text: "어떤 모습으로 들어갈까요?" }), row.el),
    profile,
    /** What I bring with me under the name typed: which profile it is, its photo, whether the name is this room's only. */
    fields(typed) {
      const p = profile();
      // (The first name I ever give is my profile's.)
      if (!p.name) saveProfile(store, p.id, { name: typed });
      return { prof: p.id, alias: !!p.name && p.name !== typed, ...(p.face ? { face: p.face } : {}) };
    },
  };
}
