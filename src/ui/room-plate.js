// 문패: the top of every room, one piece of glass with who and where on it (the plan of 24 December, 10절). The owner, 25
// December, with a photo of a song room's top: "여기 문제가 개많아… 우선 제목… 그리고 저기 작은 모드들이 정말 눈에 안 뜨기ㅗ 제목 아래에
// 있는 거 그거도 제목과 같이 잘 보편화 개편화해 주고"; before that "게임·방 제목이 굳이 필요? 나가기만, 잠시 안 보이게" (28 November) and
// "지금 같이 꾸미고 있는 사람이 누군지 위에 뜨게, 완전 간단하고 잘" (10 December).
//
// Two things, clearly two (the owner, 25 December, choosing this shape: "맨 위에 제목칸을 우리는 구별할 거고… 아래에 그 모드… 두 개 구별 잘 해라"):
//
// The title (plate-title): the same in every room - the way out, the room's name in full (never cut: a long one takes two
// lines, smaller), who is here with me, a game with them, 비서, the room's settings. What is as it should be is not said:
// only a lost connection is, under the name.
// Held where no button is, it buzzes and quivers ("찌직"); pushed up then, it slides out of the way with a "뿅" until about a third
// of it is left at the top edge, small, for more room; held again and drawn down it is back. Never by itself.
//
// The room's own line (room-top): a lighter strip of glass under it, only what that kind of room has (a song's time, beat
// and zoom; a whiteboard's modes; an animation's frames). Where a kind has nothing of its own there is none.

import { h, icon, iconButton, mount, swallowPress, toast } from "./dom.js";
import { currentTheme } from "./theme.js";
import { personColor } from "../core/paint.js";
import { dayWords } from "../core/time.js";
import { buzz, pop as popSound } from "./chime.js";
import { glide } from "./glide.js";
import { faceOf } from "./face.js";

const FACES = 3;
const HOLD_MS = 420;
const SLIP = 10; // px a finger may stray before a hold is no hold
const ENOUGH = 18; // px it is pushed (or drawn) to stay there

/** One of the small tools in the nameplate's second line: its sign and its name on a quiet pill. */
export function plateChip(id, sign, name, label, onclick) {
  return h("button", { class: "plate-chip", id, type: "button", "aria-label": label, onclick }, sign && icon(sign), name && h("span", { class: "plate-chip-name", text: name }));
}

/**
 * calls: { home, reference (null while 비서 is off), invite, settings }; games: ui/game.js's, or null.
 * kind: the kind of room (a kind whose title was pushed up opens so the next time).
 * Returns { el, top, drawTitle(), drawPeople(), drawStatus(), fold(on), close() }.
 */
export function roomPlate({ app, session, memberId, calls, games = null, kind = "" }) {
  const title = h("h1", { id: "room-title" });
  const status = h("span", { class: "plate-off", id: "status", role: "status" });
  const people = h("button", { class: "plate-people", id: "people", type: "button", onclick: () => pressPeople() });
  const bar = h("div", { class: "bar" },
    iconButton("back", "back", "홈으로", calls.home),
    h("div", { class: "plate-name" }, title, status),
    people,
    // (On the title, always in sight: "게임은 어디 갔어?".)
    games?.button,
    calls.reference && iconButton("room-reference", "book", "비서 (나만 보기)", calls.reference),
    iconButton("room-settings", "more", "방 설정", calls.settings));
  // What is left in sight of the title once it is pushed up: its name and who is here, small.
  const band = h("button", { class: "plate-band", id: "plate-band", type: "button", tabindex: "-1", "aria-label": "방 제목 다시 보기 (꾹 눌러 아래로)" });
  const piece = h("div", { class: "plate-title", id: "plate-title" }, bar, band);
  const top = h("div", { class: "room-top", id: "room-top" });
  const el = h("header", { class: "plate", id: "room-plate" }, h("div", { class: "plate-slot" }, piece), top);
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
    drawBand();
  };
  function drawBand() {
    const now = here().slice(0, FACES);
    mount(band, h("span", { class: "band-name", text: title.textContent }), now.length > 0 && h("span", { class: "band-faces" }, now.map((m) => faceOf(m))));
  }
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
    drawBand();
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
        h("button", { class: "btn quiet small", id: "invite", type: "button", onclick: () => { closePop(); calls.invite(); } }, icon("invite"), "친구 부르기")));
  }

  // ---- a lost connection, said under the name ----
  function drawStatus() {
    status.dataset.status = session.status;
    status.textContent = session.status === "online" ? "" : "연결이 끊겼어요";
    fit();
  }

  // ---- pushed up for a while, and back ----
  let folded = false;
  /** quiet: how it is as the room opens (nothing moves, nothing sounds). */
  function fold(on, { quiet = false } = {}) {
    const room = el.closest(".room");
    if (!room || folded === on) return;
    closePop();
    // The room has its new height at once; what stands under the title only slides there, so nothing is laid out frame by frame.
    const under = quiet ? [] : [top, ...room.children].filter((n) => n !== el && n.id !== "room-bg" && n.offsetHeight).map((n) => [n, n.getBoundingClientRect()]);
    folded = on;
    room.classList.toggle("plate-folded", on);
    for (const n of bar.querySelectorAll("button")) n.tabIndex = on ? -1 : 0;
    band.tabIndex = on ? 0 : -1;
    app.store.set("plateUp", { ...(app.store.get("plateUp", {}) || {}), [kind]: on });
    for (const [n, was] of under) glide(n, was, { ms: 320, move: true });
    if (quiet) return;
    popSound(app, { up: on });
    buzz(app, 10);
    if (!on) fit();
  }
  const open = () => { if (app.store.get("plateUp", {})?.[kind] === true) fold(true, { quiet: true }); };

  // Held (not on a button), it answers; only then does it go with the finger.
  let hold = null; // { id, x, y, timer, on }
  const pull = (px) => el.style.setProperty("--pull", px.toFixed(1) + "px");
  /** How far it goes with the finger: all the way where it can go, less and less past that. */
  const along = (dy) => {
    const way = piece.offsetHeight - 10;
    const [least, most] = folded ? [0, way] : [-way, 0];
    const past = dy < least ? dy - least : dy > most ? dy - most : 0;
    return Math.max(least, Math.min(most, dy)) + past * 0.22;
  };
  piece.addEventListener("pointerdown", (e) => {
    if (hold || (e.pointerType === "mouse" && e.button !== 0) || (!folded && e.target.closest("button"))) return;
    const at = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, far: false };
    at.timer = setTimeout(() => {
      at.on = true;
      closePop();
      buzz(app, [8, 26, 8]);
      piece.classList.add("held");
    }, HOLD_MS);
    hold = at;
  });
  const move = (e) => {
    if (!hold || e.pointerId !== hold.id) return;
    const dy = e.clientY - hold.y;
    if (!hold.on) {
      if (Math.hypot(e.clientX - hold.x, dy) > SLIP) letGo();
      return;
    }
    e.preventDefault();
    pull(along(dy));
    // Far enough to stay there: a tick says so.
    const far = folded ? dy > ENOUGH : dy < -ENOUGH;
    if (far !== hold.far) {
      hold.far = far;
      if (far) buzz(app, 6);
    }
  };
  const letGo = () => {
    clearTimeout(hold?.timer);
    hold = null;
    piece.classList.remove("held");
    el.style.removeProperty("--pull");
  };
  const lift = (e) => {
    if (!hold || e.pointerId !== hold.id) return;
    const { on, far } = hold;
    const stays = on && far && e.type === "pointerup";
    letGo();
    if (on) swallowPress(e);
    if (stays) fold(!folded);
  };
  window.addEventListener("pointermove", move, { capture: true, passive: false });
  for (const k of ["pointerup", "pointercancel"]) window.addEventListener(k, lift, true);
  piece.addEventListener("contextmenu", (e) => { if (!e.target.closest("button") || folded) e.preventDefault(); });
  // A plain tap on what is left of it only says how; a keyboard's Enter has no finger to hold it with.
  band.addEventListener("click", (e) => {
    if (e.detail === 0) return void fold(false);
    band.animate?.([{ translate: "0 0" }, { translate: "0 5px" }, { translate: "0 0" }], { duration: 260, easing: "ease-out" });
    toast(app.root, "꾹 눌러 아래로 내리면 제목이 나와요", 1900);
  });

  return {
    el, top, drawTitle, drawPeople, drawStatus, fold, open,
    close() {
      closePop();
      letGo();
      watch.disconnect();
      window.removeEventListener("pointermove", move, true);
      for (const k of ["pointerup", "pointercancel"]) window.removeEventListener(k, lift, true);
    },
  };
}
