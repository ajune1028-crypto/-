// 문패: the top of every room, one piece of glass with who and where on it (the plan of 24 December, 10절). The owner, 25
// December, with a photo of a song room's top: "여기 문제가 개많아… 우선 제목… 그리고 저기 작은 모드들이 정말 눈에 안 뜨기ㅗ 제목 아래에
// 있는 거 그거도 제목과 같이 잘 보편화 개편화해 주고"; before that "게임·방 제목이 굳이 필요? 나가기만, 잠시 안 보이게" (28 November) and
// "지금 같이 꾸미고 있는 사람이 누군지 위에 뜨게, 완전 간단하고 잘" (10 December).
//
// First line: the way out, the room's name in full (never cut: a long one takes two lines, smaller), who is here with me,
// 비서, the room's settings. Asking a friend in and playing with one are both about people, so both are behind the faces.
// Second line: each kind of room puts its own there (room-top): where in it one is, and its small tools by name.
// What is as it should be is not said: only a lost connection is, under the name.
// Drawn up it folds away (the way out and the faces stay, small), drawn down or pressed it comes back; never by itself.

import { h, icon, iconButton, mount, swallowPress } from "./dom.js";
import { currentTheme } from "./theme.js";
import { personColor } from "../core/paint.js";
import { dayWords } from "../core/time.js";
import { buzz } from "./chime.js";

const FACES = 3;
/** A person as home shows them too: the first letter of their name on their colour. */
export function faceOf(member, cls = "") {
  const el = h("span", { class: "dot face" + (cls ? " " + cls : ""), title: member.name, text: [...(member.name || "").trim()][0] || "" });
  el.style.setProperty("--c", personColor(member, currentTheme()));
  return el;
}

/** One of the small tools in the nameplate's second line: its sign and its name on a quiet pill. */
export function plateChip(id, sign, name, label, onclick) {
  return h("button", { class: "plate-chip", id, type: "button", "aria-label": label, onclick }, sign && icon(sign), name && h("span", { class: "plate-chip-name", text: name }));
}

/**
 * calls: { home, reference (null while 비서 is off), invite, settings }; games: ui/game.js's, or null.
 * Returns { el, top, drawTitle(), drawPeople(), drawStatus(), fold(on), close() }.
 */
export function roomPlate({ app, session, memberId, calls, games = null }) {
  const title = h("h1", { id: "room-title" });
  const status = h("span", { class: "plate-off", id: "status", role: "status" });
  const people = h("button", { class: "plate-people", id: "people", type: "button", onclick: () => pressPeople() });
  const bar = h("div", { class: "bar" },
    iconButton("back", "back", "홈으로", calls.home),
    h("div", { class: "plate-name" }, title, status),
    people,
    calls.reference && iconButton("room-reference", "book", "비서 (나만 보기)", calls.reference),
    iconButton("room-settings", "more", "방 설정", calls.settings));
  const top = h("div", { class: "room-top", id: "room-top" });
  // What brings it back once it is folded: a short line at the very top, wide enough for a finger.
  const handle = h("button", { class: "plate-handle", id: "plate-handle", type: "button", "aria-label": "방 이름 다시 보기", onclick: () => fold(false) });
  const el = h("header", { class: "plate", id: "room-plate" }, bar, top, handle);
  let pop = null;

  // ---- the name ----
  const fit = () => {
    if (!title.isConnected) return;
    // One line; else two, smaller; else two, smaller still; else three.
    for (const size of ["1", "2", "3", "4"]) {
      title.dataset.size = size;
      if (size === "1" ? title.scrollWidth <= title.clientWidth + 1 : title.scrollHeight <= title.clientHeight + 1) return;
    }
  };
  const drawTitle = () => {
    title.textContent = session.room.meta("name") || "방";
    fit();
  };
  const watch = new ResizeObserver(fit);
  watch.observe(bar);

  // ---- who is here ----
  const here = () => [...new Set(session.peers.map((p) => p.state?.m))].filter((id) => typeof id === "string" && id !== memberId).map((id) => session.room.member(id)).filter(Boolean);
  const others = () => session.room.members().filter((m) => m.id !== memberId);
  function drawPeople() {
    const now = here();
    const faces = now.slice(0, FACES).map((m) => faceOf(m));
    mount(people, ...faces, now.length > FACES && h("span", { class: "plate-more", text: "+" + (now.length - FACES) }), h("span", { class: "plate-plus" }, icon(now.length ? "plus" : "invite")));
    people.classList.toggle("alone", !now.length);
    people.setAttribute("aria-label", now.length ? `지금 같이 있어요: ${now.map((m) => m.name).join(", ")}` : "친구 부르기");
    const me = session.room.member(memberId);
    if (me) el.style.setProperty("--me", personColor(me, currentTheme()));
    if (pop) fillPop();
    fit();
  }
  /** Nobody else has ever been in it: straight to asking someone in. Else a small window of who is here. */
  function pressPeople() {
    if (pop) return void closePop();
    if (!others().length) return void calls.invite();
    pop = h("div", { class: "plate-pop", id: "people-pop", role: "dialog", "aria-label": "지금 여기" });
    fillPop();
    document.body.append(pop);
    // Under the plate's right end, growing out of the faces.
    const r = people.getBoundingClientRect();
    const edge = innerWidth - el.getBoundingClientRect().right;
    pop.style.top = r.bottom + 10 + "px";
    pop.style.right = Math.max(8, edge) + "px";
    pop.style.transformOrigin = `${(r.left + r.width / 2 - pop.offsetLeft).toFixed(0)}px 0`;
    people.setAttribute("aria-expanded", "true");
    setTimeout(() => pop && window.addEventListener("pointerdown", away, true), 0);
  }
  const away = (e) => {
    if (!pop || pop.contains(e.target) || people.contains(e.target)) return;
    closePop();
    swallowPress(e);
  };
  function closePop() {
    window.removeEventListener("pointerdown", away, true);
    people.removeAttribute("aria-expanded");
    pop?.remove();
    pop = null;
  }
  function fillPop() {
    const now = new Set(here().map((m) => m.id));
    const came = new Map(session.room.history().visitors.map((v) => [v.m, v.recent[0] ?? v.first]));
    const row = (m, said, on) => h("li", { class: "plate-person" + (on ? " here" : ""), data: { member: m.id } }, faceOf(m), h("b", { text: m.name }), h("span", { text: said }));
    const when = (m) => {
      const w = dayWords(came.get(m.id) || m.joinedAt);
      return w ? [w.day, w.tail].filter(Boolean).join(" ") + "에 왔어요" : "";
    };
    const list = others().sort((a, b) => now.has(b.id) - now.has(a.id));
    const mine = session.room.member(memberId);
    mount(pop,
      h("p", { class: "plate-pop-title", text: now.size ? "지금 여기" : "지금은 혼자 있어요" }),
      h("ul", { class: "plate-list" }, mine && row(mine, "나", true), ...list.map((m) => row(m, now.has(m.id) ? "같이 있어요" : when(m), now.has(m.id)))),
      h("div", { class: "plate-acts" },
        h("button", { class: "btn quiet small", id: "invite", type: "button", onclick: () => { closePop(); calls.invite(); } }, icon("invite"), "친구 부르기"),
        // (Asked of a friend who is here, so it is offered then.)
        games?.button && h("button", { class: "btn quiet small", id: "room-game", type: "button", onclick: () => { closePop(); games.open(people); } }, icon("game"), "같이 놀기")));
  }

  // ---- a lost connection, said under the name ----
  function drawStatus() {
    status.dataset.status = session.status;
    status.textContent = session.status === "online" ? "" : "연결이 끊겼어요";
    fit();
  }

  // ---- folded away for a while ----
  function fold(on) {
    const room = el.closest(".room");
    if (!room || room.classList.contains("plate-folded") === on) return;
    room.classList.toggle("plate-folded", on);
    closePop();
    buzz(app, 8);
    fit();
  }
  let drag = null; // a finger that began on the first line
  bar.addEventListener("pointerdown", (e) => {
    if (drag || (e.pointerType === "mouse" && e.button !== 0)) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, up: false };
  });
  const move = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.y;
    if (Math.abs(e.clientX - drag.x) > 18 && Math.abs(dy) < 14) return void (drag = null);
    const folded = el.closest(".room")?.classList.contains("plate-folded");
    // It goes a little with the finger, so the way it will go is felt before it goes.
    if (!folded && dy < 0) el.style.setProperty("--pull", Math.max(-26, dy * 0.6).toFixed(1) + "px");
    drag.up = folded ? dy > 22 : dy < -26;
  };
  const lift = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { up } = drag;
    drag = null;
    el.style.removeProperty("--pull");
    if (!up || e.type === "pointercancel") return;
    swallowPress(e); // the button it began on is not pressed by it
    fold(!el.closest(".room")?.classList.contains("plate-folded"));
  };
  window.addEventListener("pointermove", move, true);
  for (const k of ["pointerup", "pointercancel"]) window.addEventListener(k, lift, true);

  return {
    el, top, drawTitle, drawPeople, drawStatus, fold,
    close() {
      closePop();
      watch.disconnect();
      window.removeEventListener("pointermove", move, true);
      for (const k of ["pointerup", "pointercancel"]) window.removeEventListener(k, lift, true);
    },
  };
}
