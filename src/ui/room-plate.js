// 문패: the top of every room, one piece of glass with who and where on it (the plan of 24 December, 10절). The owner, 25
// December, with a photo of a song room's top: "여기 문제가 개많아… 우선 제목… 그리고 저기 작은 모드들이 정말 눈에 안 뜨기ㅗ 제목 아래에
// 있는 거 그거도 제목과 같이 잘 보편화 개편화해 주고"; before that "게임·방 제목이 굳이 필요? 나가기만, 잠시 안 보이게" (28 November) and
// "지금 같이 꾸미고 있는 사람이 누군지 위에 뜨게, 완전 간단하고 잘" (10 December).
//
// Two things, clearly two (the owner, 25 December, choosing this shape: "맨 위에 제목칸을 우리는 구별할 거고… 아래에 그 모드… 두 개 구별 잘 해라"):
//
// The title (plate-title): the same in every room - the way out, the room's name in full (never cut: a long one takes two
// lines, smaller), who is in it at this moment, a game with them, 비서, the room's settings. What is as it should be is not
// said: only a lost connection is, under the name.
// It is the lit window of a house: only who is in now ("제목에 나오는 거는 현재 누가 하고 있나 보는 거라서 제목 그 칸에는 지금 있는 사람을", 25
// December); who has been and who was asked in is inside, in the room's settings (ui/room-settings.js). In a room nobody else
// has ever been in, an empty seat stands beside me: pressed, it asks a friend in.
// Held where no button is, it buzzes and quivers ("찌직"); pushed up then, it slides out of the way with a "뿅" until about a third
// of it is left at the top edge, small, for more room; held again and drawn down it is back. Never by itself.
//
// The room's own line (room-top): a lighter strip of glass under it, only what that kind of room has (a song's time, beat
// and zoom; a whiteboard's modes; an animation's frames). Where a kind has nothing of its own there is none.

import { h, icon, iconButton, mount, swallowPress, toast } from "./dom.js";
import { currentTheme } from "./theme.js";
import { personColor } from "../core/paint.js";
import { doingOf } from "../core/live.js";
import { buzz, pop as popSound } from "./chime.js";
import { glide } from "./glide.js";
import { faceOf } from "./face.js";
import { bloomLabel } from "./motion.js";
import { gamesOn } from "./game.js";
import { getSettings } from "../identity.js";

const FACES = 3;
const HOLD_MS = 420;
const SLIP = 10; // px a finger may stray before a hold is no hold
const ENOUGH = 18; // px it is pushed (or drawn) to stay there

const plates = new WeakMap(); // a plate's element → what others may ask of it
/** The plate of the room `room` (an element), or null: { arranging(calls) }. */
export const plateIn = (room) => plates.get(room?.querySelector(":scope > .plate")) || null;

/** One of the small tools in the nameplate's second line: its sign and its name on a quiet pill. */
export function plateChip(id, sign, name, label, onclick) {
  return h("button", { class: "plate-chip", id, type: "button", "aria-label": label, onclick }, sign && icon(sign), name && h("span", { class: "plate-chip-name", text: name }));
}

/**
 * calls: { rename(name) (null where the name is not mine to give), home, reference (null while 비서 is off), invite, people (the room's settings at 사람), me (at 이 방의 나), settings }; games: ui/game.js's, or null.
 * kind: the kind of room (a kind whose title was pushed up opens so the next time).
 * Returns { el, top, here(), drawTitle(), drawPeople(), drawStatus(), fold(on), close() }.
 */
export function roomPlate({ app, session, memberId, calls, games = null, kind = "", nameOf = null }) {
  const title = h("h1", { id: "room-title" });
  const status = h("span", { class: "plate-off", id: "status", role: "status" });
  const people = h("button", { class: "plate-people", id: "people", type: "button", onclick: () => pressPeople() });
  // (A note is mine alone: nobody to show; what stands there is where it is put away.)
  const save = calls.save && h("button", { class: "plate-save", id: "note-save", type: "button", onclick: calls.save }, icon("folder"), h("span", { text: "저장" }));
  const bar = h("div", { class: "bar" },
    // (While the tools are being moved it leaves only that.)
    iconButton("back", "back", "홈으로", () => (edit ? edit.done() : calls.home())),
    h("div", { class: "plate-name" }, title, status),
    calls.people && people,
    save,
    // (On the title, always in sight: "게임은 어디 갔어?".)
    games?.button,
    calls.float && iconButton("note-small", "float", "작은 창으로", calls.float),
    calls.reference && iconButton("room-reference", "book", "비서 (나만 보기)", calls.reference),
    iconButton("room-settings", "more", calls.people ? "방 설정" : "종이", calls.settings));
  // What is left in sight of the title once it is pushed up: its name and who is here, small.
  // At its ends the title's own buttons, small (26 December, of what was left: "원래 있던 아이콘들 저기 작게 잘 아주 예쁘게 이렇게 넣어줘").
  const band = h("div", { class: "plate-band", id: "plate-band", role: "button", tabindex: "-1", "aria-label": "방 제목 다시 보기" });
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
  /** 비서 and 미니게임 stand on the title for as long as they are on (설정): turned off or on, they go and come at once. */
  const drawTools = () => {
    const on = getSettings(app.store);
    const tools = [[games?.button, gamesOn(app.store)], [bar.querySelector("#room-reference"), !!on.reference]];
    if (!tools.some(([b, is]) => b && b.hidden === is)) return;
    for (const [b, is] of tools) if (b) b.hidden = !is;
    fit();
    drawBand();
  };
  const drawTitle = () => {
    title.textContent = nameOf ? nameOf() : session.room.meta("name") || "방";
    fit();
    drawBand();
  };
  function drawBand() {
    const small = (b) => h("button", { class: "band-btn", type: "button", tabindex: "-1", "aria-label": b.getAttribute("aria-label") || b.title, data: { for: b.id }, onclick: (e) => { e.stopPropagation(); b.click(); } }, b.querySelector("svg")?.cloneNode(true));
    const [out, ...rest] = [...bar.querySelectorAll(":scope > button")].filter((b) => b !== people && !b.hidden && b.querySelector("svg"));
    mount(band, h("span", { class: "band-end" }, out && small(out)), h("span", { class: "band-mid" }, h("span", { class: "band-name", text: title.textContent }), h("button", { class: "band-faces", type: "button", tabindex: "-1", "aria-label": people.getAttribute("aria-label"), data: { for: "people" }, onclick: (e) => { e.stopPropagation(); pressPeople(); } }, here().slice(0, FACES).map((p) => faceOf(p.member)), !!calls.people && alone() && h("span", { class: "plate-seat" }, icon("plus")))), h("span", { class: "band-end" }, rest.map(small)));
  }
  // Pressed twice, the name is written where it stands ("제목 칸을 2번 뚝뚝 누르면은 제목을 바꿀 수 있는 거가 나오고").
  let writing = null;
  function write() {
    if (writing || folded) return;
    if (session.room.host() !== memberId) return void toast(app.root, "방 이름은 방장만 바꿀 수 있어요", 2200);
    const was = title.textContent;
    const field = h("input", { class: "plate-write", id: "room-title-write", type: "text", maxLength: 30, value: was, enterkeyhint: "done", autocomplete: "off", spellcheck: "false", "aria-label": "방 이름" });
    const end = (keep) => {
      if (writing !== field) return;
      writing = null;
      const name = field.value.trim();
      field.remove();
      title.hidden = false;
      if (keep && name && name !== was) calls.rename(name);
      drawTitle();
    };
    writing = field;
    title.hidden = true;
    title.before(field);
    field.addEventListener("keydown", (e) => { if (e.isComposing) return; if (e.key === "Enter") end(true); else if (e.key === "Escape") { e.stopPropagation(); end(false); } });
    field.addEventListener("blur", () => end(true));
    field.focus();
    field.select();
  }
  let tapped = null;
  title.parentElement.addEventListener("click", (e) => {
    if (writing) return;
    if (tapped && e.timeStamp - tapped.t < 420 && Math.hypot(e.clientX - tapped.x, e.clientY - tapped.y) < 26) {
      tapped = null;
      return void write();
    }
    tapped = { t: e.timeStamp, x: e.clientX, y: e.clientY };
  });
  const watch = new ResizeObserver(fit);
  watch.observe(bar);

  // ---- who is in it at this moment ----
  /** Everyone in the room now, my friends first and me last: [{ member, doing (in words, or "") }]. */
  const here = () => {
    const seen = new Map();
    for (const p of session.peers) {
      const id = p.state?.m;
      if (typeof id !== "string" || id === memberId) continue;
      // (One person may be here on two screens.)
      seen.set(id, seen.get(id) || doingOf(p.state));
    }
    const list = [...seen].map(([id, doing]) => ({ member: session.room.member(id), doing })).filter((p) => p.member);
    const me = session.room.member(memberId);
    return me ? [...list, { member: me, doing: "" }] : list;
  };
  const alone = () => session.room.members().every((m) => m.id === memberId);
  // A face stays the same element from draw to draw, so only a friend coming in moves.
  const seats = new Map(); // member id → { el, key }
  let drawn = false;
  function drawPeople() {
    const all = here();
    const shown = all.length > FACES + 1 ? [...all.slice(0, FACES - 1), all.at(-1)] : all;
    const kids = shown.map(({ member: m, doing }) => {
      const host = m.id === session.room.host();
      const key = [m.name, m.color, m.hex, m.face, currentTheme(), host].join("|");
      let seat = seats.get(m.id);
      if (seat?.key !== key) {
        const el = faceOf(m, "", { host });
        el.dataset.member = m.id;
        if (drawn && !seat) el.classList.add("arrive");
        seat = { el, key };
        seats.set(m.id, seat);
      }
      seat.el.classList.toggle("busy", !!doing);
      return seat.el;
    });
    for (const id of [...seats.keys()]) if (!all.some((p) => p.member.id === id)) seats.delete(id);
    const more = all.length - shown.length;
    const seatFree = alone() && h("span", { class: "plate-seat" }, icon("plus"));
    mount(people, ...kids, more > 0 && h("span", { class: "plate-more", text: "+" + more }), seatFree);
    drawn = true;
    people.setAttribute("aria-label", seatFree ? "친구 부르기" : `지금 여기: ${all.map((p) => (p.member.id === memberId ? "나" : p.member.name + (p.doing ? " " + p.doing : ""))).join(", ")}`);
    const me = session.room.member(memberId);
    if (me) el.style.setProperty("--me", personColor(me, currentTheme()));
    if (pop) fillPop();
    fit();
    drawBand();
  }
  /** Nobody else has ever been in it: straight to asking someone in. Else a small window of who is here and what they do. */
  function pressPeople() {
    if (pop) return void closePop();
    if (alone()) return void calls.invite();
    pop = h("div", { class: "plate-pop", id: "people-pop", role: "dialog", "aria-label": "지금 여기" });
    fillPop();
    document.body.append(pop);
    // Under the plate's right end, growing out of the faces.
    const r = ((folded && band.querySelector(".band-faces")) || people).getBoundingClientRect();
    const edge = innerWidth - el.getBoundingClientRect().right;
    pop.style.top = Math.max(r.bottom, piece.getBoundingClientRect().bottom) + 10 + "px";
    pop.style.right = Math.max(8, edge) + "px";
    pop.style.transformOrigin = `${(r.left + r.width / 2 - pop.offsetLeft).toFixed(0)}px 0`;
    people.setAttribute("aria-expanded", "true");
    setTimeout(() => pop && window.addEventListener("pointerdown", away, true), 0);
  }
  const away = (e) => {
    if (!pop || pop.contains(e.target) || e.target.closest?.("#people, .band-faces")) return;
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
    const all = here();
    const friends = all.length - 1;
    mount(pop,
      h("p", { class: "plate-pop-title", text: friends > 0 ? "지금 여기" : "지금은 혼자 있어요" }),
      h("ul", { class: "plate-list" }, all.map(({ member: m, doing }) => h("li", { class: "plate-person", data: { member: m.id } }, faceOf(m, "", { host: m.id === session.room.host() }), h("b", { text: m.name }),
        // (Mine leads to my profiles: which one I wear here.)
        m.id === memberId ? h("button", { class: "chip", id: "people-me", type: "button", text: "프로필", onclick: () => { closePop(); calls.me(); } }) : h("span", { text: doing || "같이 있어요" })))),
      h("button", { class: "plate-all", id: "people-all", type: "button", onclick: () => { closePop(); calls.people(); } }, h("span", { text: "이 방 사람 모두 · 초대" }), h("i", { "aria-hidden": "true", text: "›" })));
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

  // ---- 편집: the tools of this room are being moved ----
  let edit = null;
  /**
   * The title while they are (ui/glass-pieces.js): the same glass in the same place, only what is on it changes, and it says
   * so: 편집, as on home. ‹ stays where it is and leaves this, not the room. calls: { reset, done }. What was done is kept as it is
   * done. Returns { el, changed(on): something is not where it usually is, close() }.
   */
  function arranging(calls) {
    edit?.close();
    closePop();
    const back = bar.querySelector("#back");
    const say = h("b", { class: "plate-edit-name", id: "plate-edit-name", text: "편집" });
    const reset = h("button", { class: "plate-edit-reset", type: "button", id: "ink-arrange-reset", hidden: true, onclick: calls.reset }, icon("undo"), h("span", { text: "처음대로" }));
    const row = h("div", { class: "plate-edit", id: "ink-arrange", role: "toolbar", "aria-label": "도구 편집" }, say, reset,
      h("button", { class: "plate-edit-done", type: "button", id: "ink-arrange-done", "aria-label": "다 됐어요", title: "다 됐어요", onclick: calls.done }, icon("check")));
    const was = back.getAttribute("aria-label");
    back.setAttribute("aria-label", "편집 끝내기");
    piece.append(row);
    el.classList.add("editing");
    const room = el.closest(".room");
    room?.classList.add("room-editing");
    edit = {
      el: piece,
      done: calls.done,
      changed(on) { reset.hidden = !on; },
      close() {
        if (edit?.el !== piece || !row.isConnected) return;
        edit = null;
        row.remove();
        back.setAttribute("aria-label", was);
        el.classList.remove("editing");
        room?.classList.remove("room-editing");
        fit();
      },
    };
    requestAnimationFrame(() => bloomLabel(say));
    return edit;
  }
  plates.set(el, { arranging });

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
    if (hold || edit || (e.pointerType === "mouse" && e.button !== 0) || (!folded && e.target.closest("button, input"))) return;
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
    // (What is left of it, held, comes out whether it is drawn down or only let go: there is nothing else one could want of it.)
    const stays = on && (far || folded) && e.type === "pointerup";
    letGo();
    if (on) swallowPress(e);
    if (stays) fold(!folded);
  };
  window.addEventListener("pointermove", move, { capture: true, passive: false });
  for (const k of ["pointerup", "pointercancel"]) window.addEventListener(k, lift, true);
  piece.addEventListener("contextmenu", (e) => { if (!e.target.closest("button") || folded) e.preventDefault(); });
  // Pressed, however, it comes out. (It used to hop and say below how it is done: the owner, 1 January, "한번 아래로 튕 튕긴 다음에 다시 오는데 그게 조금 많이
  // 이상하거든… 나오는 메시지까지". What has to be explained was the wrong thing to do.)
  band.addEventListener("keydown", (e) => { if (e.target === band && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); fold(false); } });
  band.addEventListener("click", () => fold(false));

  return {
    save, el, top, here, drawTitle, drawTools, drawPeople, drawStatus, fold, open,
    close() {
      closePop();
      letGo();
      watch.disconnect();
      window.removeEventListener("pointermove", move, true);
      for (const k of ["pointerup", "pointercancel"]) window.removeEventListener(k, lift, true);
    },
  };
}
