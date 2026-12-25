// Entering a room for the first time on this device: as a new person, or as
// someone already in the room, proven with their personal code.

import { h, iconButton, mount, inputRow, segmented, formBox } from "./dom.js";
import { currentTheme, colorInRoom, myOwnColor } from "./theme.js";
import { getSettings } from "../identity.js";
import { mainProfile, saveProfile } from "../profiles.js";
import { comingAs } from "./profile-picker.js";
import { alikeColors, personColor } from "../core/paint.js";
import { faceOf } from "./face.js";
import { Attempts, newMemberId, makeVerifier, checkVerifier, validPin, joinOps, inviteDoneOps } from "../core/room.js";

/** invite: the code of the 초대장 the address was made out with, or null. */
export function showJoin(app, session, onDone, invite = null) {
  // My own colour; where somebody here has it, another one drawn at random (core/paint.js beginColor), drawn again only when
  // somebody who has that one comes in meanwhile.
  let color = null;
  const myColor = () => {
    if (!color || session.room.members().some((m) => alikeColors(m, color))) color = colorInRoom(getSettings(app.store), session.room, as?.profile().color);
    return color;
  };
  let as = null; // which of my profiles I come in as
  const root = app.root;
  const attempts = new Attempts();
  const last = app.store.get("last", {}) || {};
  // Asked in by name: who did, and my name is there already (the one I go by on this device first).
  const asked = () => session.room.invites().find((i) => i.code === invite && !i.came) || null;
  const typed = { name: mainProfile(app.store).name || last.name || asked()?.name || "", pin: last.pin || "", backPin: "" };
  let mode = "new";
  let chosen = null;
  const error = h("p", { class: "error", id: "form-error", role: "alert" });
  const body = h("div");

  const dot = (c) => h("span", { class: "dot", style: { background: personColor(c, currentTheme()) } });
  /** What my words will look like here, and why when that is not my own colour. */
  const colorLine = () => {
    const mine = myColor();
    const own = myOwnColor(getSettings(app.store), as?.profile().color);
    const who = own && !mine.own ? session.room.members().find((m) => alikeColors(m, own)) : null;
    return h("p", { class: "preview", id: "join-color" }, dot(mine),
      who ? `${who.name} 님이 내 색을 쓰고 있어서, 이 방에서는 이 색으로 써져요. 들어온 뒤에 바꿀 수 있어요.` : "내 글은 이 색으로 써져요. 들어온 뒤에 바꿀 수 있어요.");
  };

  function newForm() {
    const name = inputRow("join-name", "별명", { maxLength: 20, value: typed.name, oninput: () => { typed.name = name.input.value; } });
    const pin = inputRow("join-pin", "개인 식별 코드 (숫자 5자리, 안 정해도 돼요)", { maxLength: 5, inputMode: "numeric", value: typed.pin, oninput: () => { typed.pin = pin.input.value; } });
    // Another of my profiles brings its name and its colour.
    as = comingAs({ app, name: name.input, onPick: () => { typed.name = name.input.value; color = null; line.replaceWith((line = colorLine())); } });
    let line = colorLine();
    return formBox(enterNew, as.el, name.row,
      line,
      pin.row,
      h("p", { class: "help", text: "코드가 있으면 다른 기기에서도 같은 사람, 같은 색으로 들어올 수 있어요." }),
      error, h("button", { class: "btn", id: "enter", type: "button", text: "들어가기", onclick: enterNew }));
  }

  function backForm() {
    const people = session.room.members().filter((m) => m.pin);
    if (!people.length) return h("p", { class: "help", id: "no-codes", text: "이 방에는 개인 식별 코드를 정한 사람이 아직 없어요." });
    const pin = inputRow("back-pin", "개인 식별 코드", { maxLength: 5, inputMode: "numeric", value: typed.backPin, oninput: () => { typed.backPin = pin.input.value; } });
    const list = h("div", {}, people.map((m) =>
      h("button", { class: "who", type: "button", data: { id: m.id }, "aria-pressed": String(m.id === chosen), onclick: () => { chosen = m.id; for (const b of list.children) b.setAttribute("aria-pressed", String(b.dataset.id === chosen)); pin.input.focus(); } },
        faceOf(m), h("span", { class: "who-name", text: m.name }))));
    return formBox(enterBack, h("div", { class: "row" }, h("span", { class: "label", text: "내 이름을 골라 주세요" }), list), pin.row, error,
      h("button", { class: "btn", id: "enter", type: "button", text: "들어가기", onclick: enterBack }));
  }

  function drawBody() {
    error.textContent = "";
    mount(body, mode === "new" ? newForm() : backForm());
  }

  async function enterNew() {
    const name = typed.name.trim();
    const pin = typed.pin.trim();
    if (!name) return void (error.textContent = "별명을 적어 주세요.");
    if (pin && !validPin(pin)) return void (error.textContent = "개인 식별 코드는 숫자 5자리예요.");
    const memberId = newMemberId();
    const verifier = pin ? await makeVerifier(pin) : null;
    const taken = asked();
    session.commit("room", joinOps(session.clock, session.room, { memberId, name, pin: verifier, now: Date.now(), color: myColor(),
      more: { ...as.fields(name), via: taken?.by ? "by:" + taken.by : app.cameBy === "code" ? "code" : "link" } }));
    app.cameBy = null;
    if (taken) session.commit("room", inviteDoneOps(session.clock, session.room, taken.code, memberId));
    app.store.set("last", { name, pin });
    onDone(memberId);
  }

  async function enterBack() {
    const wait = (ms) => `5번 틀렸어요. ${Math.ceil(ms / 1000)}초 뒤에 다시 해 주세요.`;
    const locked = attempts.lockedMs(Date.now());
    if (locked) return void (error.textContent = wait(locked));
    const member = chosen && session.room.member(chosen);
    if (!member) return void (error.textContent = "내 이름을 골라 주세요.");
    const pin = typed.backPin.trim();
    if (await checkVerifier(pin, member.pin)) {
      attempts.ok();
      app.store.set("last", { name: member.name, pin });
      // (A device that has no name of mine yet takes the one I have here.)
      const mine = mainProfile(app.store);
      if (!mine.name) saveProfile(app.store, mine.id, { name: member.name, face: member.face });
      return onDone(member.id);
    }
    attempts.fail(Date.now());
    const now = attempts.lockedMs(Date.now());
    error.textContent = now ? wait(now) : "코드가 맞지 않아요.";
  }

  const leadWords = () => {
    const by = asked() && session.room.member(asked().by);
    return by ? [faceOf(by), h("span", { text: `${by.name} 님이 불렀어요` })] : ["이 기기로는 처음 들어오는 방이에요."];
  };
  const title = h("h1", { text: session.room.meta("name") || "방" });
  mount(root, h("div", { class: "join field daily" },
    h("div", { class: "bar" }, iconButton("back", "back", "홈으로", () => app.go(""))),
    title,
    h("p", { class: "lead", id: "join-lead" }, ...leadWords()),
    segmented([["new", "처음 왔어요", "join-new"], ["back", "원래 있던 사람이에요", "join-back"]], mode, (value) => { mode = value; drawBody(); }),
    body));
  drawBody();

  // People may still be arriving from the store; keep the list of names fresh.
  return session.on("change", ({ doc }) => {
    if (doc !== "room") return;
    title.textContent = session.room.meta("name") || "방";
    if (mode === "back" && !chosen) drawBody();
  });
}
