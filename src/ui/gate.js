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
      h("p", { class: "gate-line" }, room ? "구글 계정으로 들어오면 이 방도, 내 집도 그 계정에 저장돼요" : "구글 계정으로 들어오면 내 집이 그 계정에 저장돼요. 새 폰에서도 그대로 나와요"),
      googleButton(app, "구글 계정으로 들어가기"),
      h("p", { class: "gate-small", text: "이름도 이메일도 가져오지 않아요" }),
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
    const input = h("input", { class: "input my-code-input", id: "gate-code", type: "text", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", placeholder: "XXXX-XXXX-XXXX-XXXX", "aria-label": "나의 고유 코드" });
    const plain = "그 집에 들어가요. 바꾼 것은 집 주인이 구글 계정으로 들어왔을 때 물어보고 저장돼요.";
    const note = h("p", { class: "gate-small", id: "gate-code-note", role: "status", text: plain });
    const say = (text, warn = false) => { note.textContent = text; note.classList.toggle("warn", warn); };
    const go = h("button", { class: "btn", id: "gate-code-go", type: "button", text: "들어가기", disabled: true, onclick: () => use() });
    input.addEventListener("input", () => {
      const norm = normalizeCode(input.value).slice(0, CODE_LENGTH);
      if (input.value !== formatCode(norm)) input.value = formatCode(norm);
      const full = norm.length === CODE_LENGTH;
      go.disabled = !(full && validCode(norm));
      say(full && go.disabled ? "이런 코드는 없어요. 한 글자씩 다시 봐 주세요." : plain, full && go.disabled);
    });
    async function use() {
      if (go.disabled) return;
      go.disabled = true;
      say("찾는 중이에요");
      const wrong = await app.enterByCode(input.value);
      if (!wrong) return;
      go.disabled = false;
      say(wrong, true);
    }
    const form = formBox(use, input, go, note);
    form.hidden = true;
    form.classList.add("gate-code");
    const open = h("button", { class: "link-btn", id: "gate-by-code", type: "button", "aria-expanded": "false", text: "구글 없이 나의 고유 코드로 들어가기", onclick: () => {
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
