// The way in (the owner, 2 January: "구글그거 안하면 못하게 하장"; "링크로 온사람은… 구글있어야지 하게 하자,, 근데 없다고 하면…
// 구별코드로 그걸 하고 우리가 개별코드도 있잖아"). Three keys, each to as much as it is a key to:
//
//   구글 계정          a home of one's own: everything
//   나의 고유 코드      that home, without its account: what is changed there waits for the one who has it (core/held.js)
//   방의 개인 식별 코드  one friend's room, come to by its link, and nothing besides it
//
// Only where the app is at an address of its own with accounts (main.js app.account); the trial page has no such door.

import { h, icon, mount, formBox } from "./dom.js";
import { googleButton, openArrival } from "./my-account.js";
import { houseShape } from "./house.js";
import { kindInfo } from "./kinds.js";
import { normalizeCode, validCode, formatCode, CODE_LENGTH } from "../core/me.js";
import { readRoomRoute } from "../core/room.js";

/** What was typed: { kind: "room" | "home" | "wrong" | "", code }. */
export function codeOf(text) {
  const link = readRoomRoute(/#(r-[a-z2-7-]+)/i.exec(text)?.[1]?.toLowerCase());
  if (link) return { kind: "room", code: link.room, invite: link.invite };
  const mine = normalizeCode(text);
  if (mine.length === CODE_LENGTH) return validCode(mine) ? { kind: "home", code: formatCode(mine) } : { kind: "wrong", code: "" };
  const room = text.toLowerCase().replace(/[\s-]/g, "");
  return /^[a-z2-7]{12}$/.test(room) ? { kind: "room", code: room } : { kind: room.length > CODE_LENGTH ? "wrong" : "", code: "" };
}

/** `room`: the friend's room whose link this is, or null (my own door). Returns what to call when it goes. */
export function showGate(app, { room = null, onGuest }) {
  const root = app.root;
  const coming = app.comingIn;
  const body = h("div", { class: "gate-body" });
  const offArrival = app.events.on("arrival", told);

  function told() {
    if (app.arrival?.kind === "no") openArrival(app, null);
  }
  function draw() {
    if (app.comingIn) return void body.replaceChildren(h("h1", { text: "들어가고 있어요" }), h("p", { class: "gate-line", text: "내 집을 찾는 중이에요" }));
    body.replaceChildren(...[
      h("h1", {}, room ? "친구가 방에 초대했어요" : ["작은 우주를", h("br"), "기록해 보자"]),
      h("p", { class: "gate-line" }, room ? "구글 계정으로 들어오면 이 방도, 내가 만드는 것도 모두 그 계정에 저장돼요" : "여기서 만든 것은 모두 내 구글 계정에 저장돼요. 새 폰에서도 그대로 나와요",
        h("small", { text: "원하면 구글 드라이브에도 넣을 수 있어요" })),
      googleButton(app, "구글 계정으로 들어가기"),
      // The maker's own word, where one hesitates (the owner, 2 January: "정보는 절대 빼앗아 가지 않는다는… 만든이는 고1이다… 신뢰성을 주는 한방").
      // It is so: sync/google.js asks for `openid` alone.
      h("div", { class: "gate-word" }, h("b", { text: "내 정보, 절대 가져가지 않아요" }),
        h("p", { text: "구글에서는 '같은 사람이 맞다'는 확인만 받아요. 이름, 이메일, 비밀번호는 저한테 오지 않아요." }),
        h("span", { text: "이 앱을 만든 고1 드림" })),
      room
        ? h("div", { class: "gate-other" },
          h("button", { class: "btn quiet", id: "gate-guest", type: "button", text: "구글 없이 이 방만 들어가기", onclick: onGuest }),
          h("p", { class: "gate-small", text: "이 방 안에서만 쓸 수 있어요" }))
        : byCode(),
      !room && been(),
    ].filter(Boolean));
  }

  /** The rooms a friend's link brought me to here, before I have a home. */
  function been() {
    const rooms = app.guestRooms();
    return rooms.length > 0 && h("div", { class: "gate-rooms" }, h("span", { class: "section-title", text: "들어갔던 방" }),
      rooms.slice(0, 6).map((r) => h("button", { class: "gate-room", type: "button", data: { id: r.id }, onclick: () => app.go("r-" + r.id) }, icon(kindInfo(r.kind)?.icon || "door"), h("b", { text: r.name || "이름 없는 방" }))));
  }

  function byCode() {
    // One place for both codes: a room's (12 letters, or its whole link) opens that room, 나의 고유 코드 (16) that home.
    const input = h("input", { class: "input", id: "gate-code", type: "text", maxLength: 200, autocomplete: "off", autocapitalize: "off", spellcheck: "false", placeholder: "방 코드나 나의 고유 코드", "aria-label": "방 코드나 나의 고유 코드" });
    const plain = "친구에게 받은 방 코드면 그 방에, 나의 고유 코드면 내 집에 들어가요.";
    const note = h("p", { class: "gate-small", id: "gate-code-note", role: "status", text: plain });
    const say = (text, warn = false) => { note.textContent = text; note.classList.toggle("warn", warn); };
    const go = h("button", { class: "btn", id: "gate-code-go", type: "button", text: "들어가기", disabled: true, onclick: () => use() });
    input.addEventListener("input", () => {
      const which = codeOf(input.value);
      go.disabled = which.kind !== "home" && which.kind !== "room";
      say({ home: "내 집에 들어가요. 바꾼 것은 구글 계정으로 들어왔을 때 물어보고 저장돼요.", room: "이 방에 들어가요. 이 방 안에서만 쓸 수 있어요.", wrong: "이런 코드는 없어요. 한 글자씩 다시 봐 주세요." }[which.kind] || plain, which.kind === "wrong");
    });
    async function use() {
      if (go.disabled) return;
      go.disabled = true;
      say("찾는 중이에요");
      const which = codeOf(input.value);
      const wrong = which.kind === "home" ? await app.enterByCode(which.code) : await app.enterRoomByCode(which.code);
      if (!wrong) return;
      go.disabled = false;
      say(wrong, true);
    }
    const form = formBox(use, input, go, note);
    form.hidden = true;
    form.classList.add("gate-code");
    const open = h("button", { class: "link-btn", id: "gate-by-code", type: "button", "aria-expanded": "false", text: "구글 없이 코드로 들어가기", onclick: () => {
      form.hidden = !form.hidden;
      open.setAttribute("aria-expanded", String(!form.hidden));
      if (!form.hidden) input.focus();
    } });
    return h("div", { class: "gate-other" }, open, form);
  }

  mount(root, h("main", { class: "gate field daily", id: "gate" }, h("div", { class: "gate-house", "aria-hidden": "true" }, houseShape({ color: "#2466dc", icon: "door" })), body));
  draw();
  told();
  return () => offArrival();
}
