// Home: two halves side by side. 일상 on the left, 창작 on the right.

import { h, icon, iconButton, mountKeeping, inputRow, openSheet, formBox, toast, toggle } from "./dom.js";
import { openHouseArc, closeHouseArc } from "./house-arc.js";
import { duplicateRoom, putIntoBoard, putRoomIntoSong, roomHistory } from "./room-actions.js";
import { displaySettings, diagnostics } from "./room-shell.js";
import { rememberRoom, forgetRoom } from "../identity.js";
import { validPreview } from "../core/preview.js";
import { josa } from "../core/josa.js";
import { boardLayout, moveSpot, resizeSpot, pullEdges, paintOrder, overlaps, tileLook, keptSpots } from "../core/home-board.js";
import { edgeSpeed } from "../core/edge-scroll.js";
import { inkColor } from "./ink.js";
import { RoomSession } from "../sync/session.js";
import { newRoomId, newMemberId, makeVerifier, validPin, createRoomOps } from "../core/room.js";
import { SIDES, kindsOf, sideOf, kindInfo } from "./kinds.js";
import { openReference } from "./reference.js";
import { myCode, myCodeSection, openMyCodeIntro } from "./my-code.js";
import { gesturesPage, hintOnce } from "./gestures.js";
import { pictureOf } from "./preview-pic.js";
import { burst } from "./motion.js";
import { glide, boxesOf } from "./glide.js";
import { roomKeyFrom, keyText, validRoomPassword } from "../core/lock.js";
import { sealedTransport } from "../sync/sealed.js";
import { refSounds } from "../reference.js";
import { getSettings, setSetting } from "../identity.js";
import { starred, toggleStar, houses, putInHouse, houseOf, takeOutOfHouse } from "../houses.js";
import { openHomePanel, houseShape, lastPanelEdge, rememberPanelEdge } from "./home-panel.js";

// Whether 찾기와 집 opens at its edge or as a window of its own (its top-right button chooses).
const PANEL_MODE = "homePanelMode";
import { glowEdge, aimMarker } from "./edge-glow.js";
import { VelocityTracker, throwOf, throwMeant, throwReach } from "../core/fling.js";
import { buzz } from "./chime.js";
import { segmented } from "./dom.js";
import { memberColor, personColor } from "../core/paint.js";
import { currentTheme, myPeopleColor } from "./theme.js";

const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

// The day and the time, whatever the screen (the owner, 21 November: "화면 큰 거에서는 날짜가 안 나오기도"):
// "오늘 오전 10:02", "어제 …", "11월 20일 오후 3:02".
function whenLabel(ms) {
  return Number.isFinite(ms) ? whenText(ms) : "";
}

/**
 * What a room holds, at a glance (the owner chose 홈 미리보기): kept when the room was last left on
 * this device. Its last line; its notes as small bars along the song; its cards as a tiny map.
 */
/** "오늘 오후 3:02", "어제 오전 9:10", "11월 14일 오후 3:02", "2025년 3월 1일 …" (this device's time). */
export function whenText(ms, now = Date.now()) {
  const d = new Date(ms);
  const n = new Date(now);
  const hh = d.getHours();
  const time = `${hh < 12 ? "오전" : "오후"} ${hh % 12 === 0 ? 12 : hh % 12}:${String(d.getMinutes()).padStart(2, "0")}`;
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(d, n)) return "오늘 " + time;
  const y = new Date(n);
  y.setDate(n.getDate() - 1);
  if (sameDay(d, y)) return "어제 " + time;
  const date = `${d.getMonth() + 1}월 ${d.getDate()}일`;
  return (d.getFullYear() === n.getFullYear() ? date : `${d.getFullYear()}년 ${date}`) + " " + time;
}

const WORK_WORDS = { 녹음: (n) => `녹음 ${n}개`, 그림: (n) => `그림 ${n}획`, 카드: (n) => `카드 ${n}장`, 게임: (n) => `게임 ${n}판`, 글: () => "글", 노래: () => "노래 다듬기", 보드: () => "보드 정리", 애니: () => "애니메이션" };

/** The room's story, as the top of its long-press sheet. */
function historyView(hist) {
  const who = (id) => hist.people.get(id);
  const name = (id) => who(id)?.name || "누군가";
  const dot = (id) => h("span", { class: "dot", style: { background: personColor(who(id), currentTheme()) } });
  const line = (label, value) => h("p", { class: "hist-line" }, h("span", { class: "hist-label", text: label }), h("span", { class: "hist-value" }, ...[value].flat().filter(Boolean)));
  const parts = [];
  // When, then who in a quieter line under it (as each person's comings in below).
  const by = (id, verb) => id && h("span", { class: "hist-by" }, dot(id), `${josa(name(id), "이", "가")} ${verb}`);
  if (hist.createdAt) parts.push(line("시작", [h("span", { text: whenText(hist.createdAt) }), by(hist.createdBy, "만들었어요")]));
  parts.push(line("최근 수정", hist.lastAt ? [h("span", { text: whenText(hist.lastAt) }), by(hist.lastBy, "고쳤어요")] : "기록이 아직 없어요 (이제부터 남아요)"));
  // Who came in (the owner, 11/28: "이용자마다 최근 3개만 … 언제 최초로 들어왔고"): each person, the
  // latest comer first, with their last three comings in (newest first) and, under them, their first.
  if (hist.visitors.length) {
    parts.push(h("p", { class: "hist-head", text: "들어온 사람" }));
    parts.push(h("ul", { class: "hist-people", id: "hist-people" }, hist.visitors.map((v) =>
      h("li", { data: { member: v.m } },
        h("span", { class: "hist-who" }, dot(v.m), h("span", { class: "hist-name", text: name(v.m) })),
        h("span", { class: "hist-times" },
          ...v.recent.map((at) => h("span", { class: "hist-when", text: whenText(at) })),
          h("span", { class: "hist-when hist-first" }, h("span", { class: "hist-first-word", text: "처음" }), whenText(v.first)))))));
  }
  // What each made, by day (newest first; a week, then 더 보기).
  if (hist.days.length) {
    parts.push(h("p", { class: "hist-head", text: "날마다" }));
    const dayView = ({ day, work }) => {
      const [, m, d] = day.split("-").map(Number);
      const byPerson = new Map();
      for (const w of work) (byPerson.get(w.m) || byPerson.set(w.m, []).get(w.m)).push(WORK_WORDS[w.k] ? WORK_WORDS[w.k](w.n) : w.k);
      return h("li", { data: { day } }, h("span", { class: "hist-day", text: `${m}월 ${d}일` }),
        h("span", { class: "hist-work" }, [...byPerson.entries()].map(([id, words]) => h("span", { class: "hist-made" }, dot(id), `${name(id)} ${words.join(" · ")}`))));
    };
    const list = h("ul", { class: "hist-days", id: "hist-days" }, hist.days.slice(0, 7).map(dayView));
    parts.push(list);
    if (hist.days.length > 7) parts.push(h("button", { class: "btn quiet small", type: "button", id: "hist-more", text: "더 보기", onclick: (e) => { list.replaceChildren(...hist.days.map(dayView)); e.currentTarget.remove(); } }));
  }
  return parts;
}

/**
 * What is drawn in a room as it was painted there (ui/preview-pic.js): a picture, or a flipbook's
 * frames one after another (still when motion is turned down). Null when none is kept.
 */
function pictureView(pic) {
  if (!pic || pic.ink) return null;
  return h("span", { class: "room-preview room-preview-pic" + (pic.n > 1 ? " film" : ""), "aria-hidden": "true" },
    h("i", { class: "pv-pic", style: { backgroundImage: `url("${pic.img}")`, "--n": String(pic.n), "--ms": (pic.ms || 1000) + "ms" } }));
}

function previewOf(room, pic = null, piano = false) {
  const shown = pictureView(pic);
  if (shown) return shown;
  const p = room.preview;
  if (!validPreview(p)) return null;
  if (p.t === "text") return h("span", { class: "room-preview room-preview-text", text: p.line });
  if (p.t === "song") {
    if (!p.notes.length && !p.clips?.length) return null;
    const pct = (v) => v / 10 + "%";
    return h("span", { class: "room-preview room-preview-song", "aria-hidden": "true" },
      (p.clips || []).map(([x, w]) => h("span", { class: "pv-clip", style: { left: pct(x), width: pct(w) } })),
      // The notes only where the piano is on: without it the room shows its takes, and so does this.
      (piano ? p.notes : []).map(([x, w, y]) => h("span", { class: "pv-note", style: { left: pct(x), width: pct(w), top: 8 + y * 0.62 + "%" } })));
  }
  const NS = "http://www.w3.org/2000/svg";
  if (p.t === "draw") {
    // The drawing's own lines in their own colours (a black line kept as it was drawn).
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "room-preview room-preview-draw");
    svg.setAttribute("viewBox", "0 0 100 60");
    svg.setAttribute("aria-hidden", "true");
    for (const [c, w, filled, ...pts] of p.lines) {
      const line = document.createElementNS(NS, filled ? "polygon" : "polyline");
      line.setAttribute("points", pts.join(" "));
      const colour = inkColor(c, true);
      line.setAttribute(filled ? "fill" : "stroke", colour);
      if (filled) line.setAttribute("stroke", "none");
      else {
        line.setAttribute("fill", "none");
        line.setAttribute("stroke-width", String(w));
        line.setAttribute("stroke-linecap", "round");
        line.setAttribute("stroke-linejoin", "round");
      }
      svg.append(line);
    }
    return svg;
  }
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "room-preview room-preview-board");
  svg.setAttribute("viewBox", "0 0 100 60");
  svg.setAttribute("aria-hidden", "true");
  // What is drawn on the board, under its cards (painted as drawn; turned for 어둡게 as the board turns it).
  if (pic?.ink && p.map) {
    const ink = document.createElementNS(NS, "image");
    for (const [key, v] of Object.entries({ href: pic.img, x: 0, y: 0, width: 100, height: 60, preserveAspectRatio: "none", class: "pv-ink" + (currentTheme() === "dark" ? " dark" : "") })) ink.setAttribute(key, v);
    svg.append(ink);
  }
  for (const [x, y, w, hgt, k] of p.cards) {
    const r = document.createElementNS(NS, "rect");
    for (const [key, v] of Object.entries({ x, y, width: w, height: hgt, rx: 1.6, class: "pv-card pv-" + k })) r.setAttribute(key, v);
    svg.append(r);
  }
  return svg;
}

// Where each half's list stands. Home is drawn again after every change, and left and come back to: its lists were
// made anew at their top each time (the owner, 5 and 12 December: "홈 화면에서 뭐 어디로 옮기거나 뭐 하고서 화면 맨 위로
// 올라가는 거 없애라").
const listAt = { daily: 0, creative: 0 };

export function showHome(app) {
  const root = app.root;
  let alive = true;
  let others = [];
  let slow = false;
  let closeSheet = null;
  // The room held right now, if any (one at a time: another finger meanwhile scrolls the list or turns
  // the planet), and the put-away of a board room's size handles while they are out. Home is not drawn
  // again under either: drawn again, the held room's row was a new one, and the planet it had raised
  // stayed for good (the owner, 8 December: "아무것도 안 눌러도 또한 눌러도 행성이 지속돼"). What came
  // meanwhile (a change from another device) is drawn once they are done.
  let holding = null;
  let sizingDone = null;
  // The room just let go and when: the tap a lift ends in is not a press that opens it, even when home
  // was drawn anew under the finger meanwhile (a room from another device, taken in as it was held).
  let lastLift = null;
  let drawLater = false;
  const drawWaiting = () => {
    if (!drawLater || holding || sizingDone) return;
    queueMicrotask(() => { if (drawLater && !holding && !sizingDone) draw(); });
  };

  // A room's row says what kind of room it is, so a whiteboard is told from a song room at a glance.
  // A long press (or a right click) brings the room's actions: 복제, 링크 복사, 화이트보드에 넣기, 목록에서 빼기.
  /** 방 보기: cards (the room's look large, as many side by side as fit) or rows. */
  const cardView = () => getSettings(app.store).roomView === "cards";
  /** 방 보기 '보드': each half a board of cells where the rooms stand where I put them (core/home-board.js). */
  const boardView = () => getSettings(app.store).roomView === "board";
  const BOARD_CELL = 3.6; // rem: a cell's width at least; a row is a little taller than wide
  const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  /** How many cells across a half's board, from the width the half has now (the line between may be moved). */
  function boardCols(side) {
    const scroll = root.querySelector(`.half.${side} .half-scroll`);
    const share = Number.isFinite(getSettings(app.store).homeSplit) ? getSettings(app.store).homeSplit : 0.5;
    const width = scroll?.clientWidth ? scroll.clientWidth - 1.5 * remPx() : (root.clientWidth || innerWidth) * (side === "daily" ? share : 1 - share) - 1.5 * remPx();
    const gap = 0.5 * remPx();
    return Math.max(2, Math.min(10, Math.floor((width + gap) / (BOARD_CELL * remPx() + gap))));
  }
  const savedSpots = () => app.store.get("homeBoard", {}) || {};
  function keepSpots(layout) {
    app.store.set("homeBoard", { ...savedSpots(), ...keptSpots(layout) });
  }
  /** The board of a half as it stands: its rooms in their order, its columns, their spots. */
  function boardOfHalf(side, also = null) {
    const el = root.querySelector(`.half.${side} .home-board`);
    if (!el) return null;
    const ids = [...el.querySelectorAll(":scope > .room-cell")].map((c) => c.dataset.room);
    // A room carried in from under 다른 기기에서 만든 방 takes a place on the board too.
    if (also && !ids.includes(also)) ids.push(also);
    const cols = Number(el.dataset.cols) || 3;
    return { el, cols, layout: boardLayout(ids, savedSpots(), cols) };
  }
  /** A half's board's cells as they stand on screen: a column's width, a row's height and the gaps. */
  function boardMetrics(board) {
    const r = board.el.getBoundingClientRect();
    const style = getComputedStyle(board.el);
    const gap = parseFloat(style.columnGap) || 0;
    const colW = (r.width - gap * (board.cols - 1)) / board.cols;
    const rowH = parseFloat(style.gridAutoRows) || 4.4 * remPx();
    const rowGap = parseFloat(style.rowGap) || 0;
    return { r, colW, rowH, gap, rowGap };
  }
  /** The cell of a half's board under (x, y), or null off it. */
  function cellAt(board, x, y) {
    const m = boardMetrics(board);
    const { r } = m;
    if (x < r.left || x > r.right || y < r.top - 8 || y > r.bottom + 4 * remPx()) return null;
    return { x: Math.floor((x - r.left) / (m.colW + m.gap)), y: Math.floor((y - r.top) / (m.rowH + m.rowGap)), ...m };
  }

  /**
   * A room home shows that this device does not have yet (made on another device, under 다른 기기에서 만든
   * 방) becomes one of mine here once it is handled: held, starred or put into a house. Every room on home
   * answers the same presses (the owner, 11 December, on an iPad: a long press on such a room did nothing
   * at all, and read as the iPad going its own way). Returns whether it was taken in just now.
   */
  function own(room) {
    if (app.store.get("rooms", []).some((r) => r.id === room.id)) return false;
    rememberRoom(app.store, { id: room.id, kind: room.kind, name: room.name, memberId: null });
    return true;
  }

  function roomRow(room, when, mine = false, spot = null) {
    const kind = kindInfo(room.kind);
    const side = sideOf(room.kind);
    const house = mine ? houseOf(app.store, room.id) : null;
    const isStarred = mine && starred(app.store).has(room.id);
    let held = false;
    let timer = null;
    let start = null;
    const pic = ["creative-draw", "creative-anim", "creative-board"].includes(room.kind) ? pictureOf(app.store, room.id) : null;
    const row = h("button", { class: "room-row" + (isStarred ? " starred" : ""), type: "button", data: { id: room.id, roomKind: room.kind || "daily-text" }, onclick: (e) => {
      // A tap that put the planet away (a room pressed while it waited) only does that; nor does the tap
      // a lift ends in.
      if (held || Date.now() - Number(row.dataset.quiet || 0) < 700 || (lastLift?.id === room.id && Date.now() - lastLift.at < 600)) {
        held = false;
        e.preventDefault();
        return;
      }
      app.go("r-" + room.id);
    } },
      // The name at the very top (the owner: "방이름은 맨위에"); under it the box of what it holds, with
      // what kind of room it is as a round logo with only its icon inside the box at its top left
      // ("무슨 방인지 알려주는 그런 동그란 아이콘은 네모 안에 왼쪽 끝에 위에").
      h("span", { class: "room-name" }, room.name, house && h("span", { class: "room-house", role: "img", "aria-label": `${house.name}에 있어요`, title: house.name }, houseShape(house))),
      h("span", { class: "room-thumb" + (validPreview(room.preview) || pic ? "" : " no-preview") },
        h("span", { class: "room-logo", role: "img", "aria-label": kind?.name || "새 버전의 방", title: kind?.name || "새 버전의 방" }, icon(kind?.icon || "lines")),
        previewOf(room, pic, !!getSettings(app.store).piano)),
      h("span", { class: "room-meta" },
        when && h("span", { class: "room-when", text: when }),
        // Who is behind the door: the colours of the people in it, once it is more than me.
        room.people?.length > 1 && h("span", { class: "room-people", role: "img", "aria-label": `${room.people.length}명이 있는 방` },
          room.people.map((c) => h("span", { class: "dot", style: { background: memberColor(c, currentTheme()) } })))));
    // 별표 (the owner: "별표 표시한 방은 맨 위에"): starred rooms lead their half.
    const star = h("button", { class: "room-star", type: "button", data: { star: room.id }, "aria-pressed": String(isStarred), "aria-label": isStarred ? "별표 빼기" : "별표 (맨 위에 두기)",
      onclick: (e) => {
        e.stopPropagation();
        own(room);
        const on = toggleStar(app.store, room.id);
        buzz(app);
        draw();
        if (on) burst(root.querySelector(`.room-star[data-star="${room.id}"]`));
        toast(root, on ? "별표: 맨 위에 둘게요" : "별표를 뺐어요", 1600);
      } }, icon("star"));
    // Held, the room lifts and the houses come up as a small world from below (ui/house-arc.js);
    // drawn onto a house it goes in, let go where it was the world stays for a tap on a house (the
    // owner, 21 November: "꾹 누르면 어디 집에 넣을지"). Its details and actions are two fingers' tap
    // (or 마우스 왼쪽·오른쪽 together, or the right button): roomMenu.
    let lift = null;
    // A room from another device aims at its half's board too (it is put there, as one of mine).
    const aimsBoard = () => !!spot || (!mine && boardView());
    const hold = () => {
      if (fingers.size > 1 || holding || !row.isConnected) return;
      held = true;
      clearTimeout(timer);
      // Held, a room from another device is mine here from now on: once it is let go, home shows it
      // among mine (where it was put, or in the first free place).
      if (own(room)) drawLater = true;
      // The world of houses rises from below, always (the same on a phone and an iPad: the owner, 27
      // November, "아이패드에서 꾹 누르니까 행성이 안 나와" - with 햇살 left out, as a big screen keeps it,
      // it never came); 햇살's own houses take the room too while it is out.
      // With 햇살 out as its own window, its houses take the room and no planet rises (the owner, 3
      // December: "햇살을 창으로 변경했을 때에는 행성이 안 나와야 하는데").
      const floats = !!(panelCtl?.isOpen() && panelCtl.floating);
      lift = { x: start.x, y: start.y, moved: false, over: null, ghost: null, dock: floats ? null : houseArc() };
      if (lift.dock) lift.dock.onSpin = () => { if (lift?.moved && lift.at) overAt(...lift.at); };
      // Where it was taken hold of within its cell, read before anything scrolls.
      if (spot) lift.grabAt = cell.getBoundingClientRect();
      lift.unwatch = watchOthers();
      holding = { row, cancel: putBack };
      row.classList.add("lifted");
      try { row.setPointerCapture(start.id); } catch { /* the pointer may be gone already */ }
      buzz(app, 10);
    };
    const endLift = ({ keep = false } = {}) => {
      lastLift = { id: room.id, at: Date.now() };
      lift?.run?.stop();
      row.classList.remove("lifted", "carried");
      lift?.unwatch?.();
      lift?.ghost?.remove();
      lift?.spotMark?.remove();
      lift?.over?.classList.remove("over");
      lift?.dock?.unpick?.();
      const dock = lift?.dock;
      lift = null;
      if (holding?.row === row) holding = null;
      if (dock && !keep) dock.close();
      drawWaiting();
    };
    /** Taken from the hand (the phone took the finger, home was left): back where it was, the planet gone. */
    const putBack = () => {
      if (!lift) return;
      endLift();
      shine(room.id, "back-home", 650);
    };
    /**
     * While the room is held, another finger scrolls whatever it is on (a half's rooms, 햇살's list; the
     * held room's half when it is on nothing that scrolls), or turns the planet by the planet's own
     * handlers; it presses nothing, takes hold of no other room, and the browser neither scrolls nor
     * zooms meanwhile: either would take the holding finger away (the owner, 8 December: "그걸 들고 있는
     * 즉 터치 도중에 스크롤하려고 하면 그 방이 사라지고 행성은 멈추고 스크롤 안 되고"). So a phone's home
     * screen turns its pages under an icon one finger holds. Scrolled, the room comes up off its place
     * under the holding finger, and what is under it is read again. Returns what stops the watch.
     */
    const watchOthers = () => {
      const others = new Map();
      const mine = (e) => e.pointerId === start?.id;
      const down = (e) => {
        if (mine(e) || e.pointerType !== "touch" || e.target.closest?.("#house-dock")) return;
        e.stopPropagation();
        const t = e.target instanceof Element ? e.target : null;
        others.set(e.pointerId, { y: e.clientY, list: scrollerOf(t) || t?.closest(".half")?.querySelector(".half-scroll") || row.closest(".half-scroll") });
      };
      const move = (e) => {
        const o = others.get(e.pointerId);
        if (!o) return;
        e.stopPropagation();
        const dy = e.clientY - o.y;
        o.y = e.clientY;
        if (!dy || !o.list || !lift) return;
        if (!lift.moved) carryAt(...(lift.now || [lift.x, lift.y]));
        o.list.scrollTop -= dy;
      };
      const up = (e) => {
        if (others.delete(e.pointerId)) e.stopPropagation();
      };
      // The browser does nothing with any finger meanwhile (no scroll, no zoom, no click).
      const still = (e) => { if (e.cancelable) e.preventDefault(); };
      const eat = (e) => {
        e.stopImmediatePropagation();
        e.preventDefault();
      };
      const reread = () => {
        if (!lift?.moved || !lift.at) return;
        overAt(...lift.at);
        if (aimsBoard()) boardAim(...lift.at);
      };
      // Should the room miss its finger's lift (it never should), the window still ends the hold.
      const lost = (e) => {
        if (!mine(e) || !lift) return;
        if (e.type === "pointerup") drop();
        else putBack();
      };
      const on = [["pointerdown", down, true], ["pointermove", move, true], ["pointerup", up, true], ["pointercancel", up, true],
        ["touchmove", still, true], ["click", eat, true], ["scroll", reread, true], ["pointerup", lost, false], ["pointercancel", lost, false]];
      for (const [type, fn, capture] of on) window.addEventListener(type, fn, { capture, passive: false });
      return () => {
        for (const [type, fn, capture] of on) window.removeEventListener(type, fn, capture);
      };
    };
    const putRoom = (id) => {
      if (!id) return;
      if (id === "new") {
        if (panelCtl?.isOpen()) return void panelCtl.show({ name: "build", room: room.id });
        return void openPanel({ edge: "bottom", strength: 0.3, view: { name: "build", room: room.id } });
      }
      putInHouse(app.store, room.id, id);
      buzz(app, 14);
      draw();
      panelCtl?.isOpen() && panelCtl.refresh();
      // It shines in my colour for a second where it now stands, so it is seen to have gone in.
      shine(room.id, "put-glow", 1000);
      toast(root, `'${houses(app.store).find((x) => x.id === id)?.name || "집"}'에 넣었어요`);
    };
    const dragTo = (x, y) => {
      lift.now = [x, y];
      if (!lift.moved && Math.hypot(x - lift.x, y - lift.y) < 8) return;
      carryAt(x, y);
    };
    /** The room off its place under the finger at (x, y), and what it would go into there. */
    const carryAt = (x, y) => {
      if (!lift.moved) {
        lift.moved = true;
        // What is carried is the room as a small glass icon (its kind's logo) with its name under it, a
        // light passing over it now and then; where it came from it stays, faint, till it is let go (the
        // owner, 5 December: "그 옮길 때 더 좋은 ui 디자인으로").
        lift.ghost = h("div", { class: "room-ghost", "aria-hidden": "true" },
          h("span", { class: "ghost-icon" }, icon(kind?.icon || "lines")),
          h("span", { class: "ghost-name", text: room.name }));
        document.body.append(lift.ghost);
        row.classList.add("carried");
      }
      lift.ghost.style.translate = `${x}px ${y}px`;
      lift.at = [x, y];
      overAt(x, y);
      if (aimsBoard()) {
        boardAim(x, y);
        // Held at the end of the list (just above the planet, which covers the bottom), the list goes on under it,
        // so a room can be put far below (the owner, 5 December: "방을 꾹 눌러서 아래로… 그 아래다가 놓을 수 있게끔").
        lift.run ||= (() => {
          const list = row.closest(".half-scroll");
          const foot = root.querySelector(".home-foot");
          return list && runList(list, {
            spanOf: () => {
              if (!lift?.at || lift.over) return null;
              const r = list.getBoundingClientRect();
              const [px] = lift.at;
              if (px < r.left || px > r.right) return null;
              return { top: r.top, bottom: Math.min(r.bottom, lift.dock ? lift.dock.rim(px) : foot?.getBoundingClientRect().top || r.bottom) };
            },
            moved: () => { if (lift?.at) { overAt(...lift.at); boardAim(...lift.at); } },
          });
        })();
        lift.run?.to(y);
      }
      // Near either end of the planet, it turns to bring the houses further along.
      lift.dock?.follow(x, y);
    };
    /**
     * The house the room would go into lights up (read again as the planet turns under a still finger):
     * on the planet the nearest house within reach; in 햇살's window the house under the finger or
     * just beside it (a finger covers more than a point: the owner, 27 November, "포함 범위가 너무 작기도").
     */
    const overAt = (x, y) => {
      // A house of the planet close by, else 햇살's window (when it is out) under or beside the finger.
      const target = lift.dock?.pick(x, y) || panelHouseAt(x, y);
      if (target !== lift.over) {
        lift.over?.classList.remove("over");
        target?.classList.add("over");
        if (target) buzz(app, 6);
        lift.over = target;
      }
    };
    /**
     * On a board, where the room would stand if let go here: a soft mark of its size in the cells under
     * the finger (held where it was taken hold of). Over a house, the house takes it instead.
     */
    const boardAim = (x, y) => {
      const board = (lift.board ||= boardOfHalf(side, spot ? null : room.id));
      const me = board?.layout.get(room.id);
      const c = !lift.over && me ? cellAt(board, x, y) : null;
      if (!c) {
        lift.spotMark?.remove();
        lift.spotMark = null;
        lift.boardTo = null;
        return;
      }
      if (!lift.grab) {
        // Where in it the finger has it. (Taken from a list, not yet on the board, by the middle of its first cell.)
        const r = spot ? lift.grabAt || cell.getBoundingClientRect() : null;
        lift.grab = r ? { x: start.x - r.left, y: start.y - r.top } : { x: c.colW / 2, y: c.rowH / 2 };
      }
      // The cells nearest to where the carried room itself is (not to the finger: held by its lower edge, it went a row
      // too far).
      const cx = Math.round((x - lift.grab.x - c.r.left) / (c.colW + c.gap));
      const cy = Math.round((y - lift.grab.y - c.r.top) / (c.rowH + c.rowGap));
      // No further down than a few rows under the last room (its list grows with it as it is carried on).
      const end = 3 + Math.max(0, ...[...board.layout].filter(([id]) => id !== room.id).map(([, s]) => s.y + s.h));
      const to = { x: Math.max(0, Math.min(board.cols - me.w, cx)), y: Math.max(0, Math.min(end, cy)) };
      if (lift.boardTo && lift.boardTo.x === to.x && lift.boardTo.y === to.y) return;
      lift.boardTo = to;
      lift.spotMark ||= h("div", { class: "board-spot", "aria-hidden": "true", data: { look: tileLook(me) } });
      // From cell to cell it glides, as the room would.
      const was = lift.spotMark.isConnected ? lift.spotMark.getBoundingClientRect() : null;
      lift.spotGlide?.cancel();
      lift.spotMark.style.gridColumn = `${to.x + 1} / span ${me.w}`;
      lift.spotMark.style.gridRow = `${to.y + 1} / span ${me.h}`;
      if (!lift.spotMark.isConnected) board.el.append(lift.spotMark);
      else lift.spotGlide = glide(lift.spotMark, was, { ms: 180 });
    };
    /**
     * Let go where it was held (or the phone took the finger away): the world stays for a tap on a house
     * (or + for a new one); on a board, a grip at its corner sizes it. The room shines once and gives a
     * little shake.
     */
    const wait = () => {
      const dock = lift.dock;
      endLift({ keep: true });
      shine(room.id, "back-home", 650);
      // A room pressed meanwhile closes it and goes on as that room's press (held: a planet for it).
      // (A board's size grip goes on as itself too.)
      if (dock) dock.choose(putRoom, { pass: (e) => {
        // A handle taken: the planet goes, the handles stay for the pull.
        if (e.target.closest?.(".tile-grip")) {
          dock.onClose = null;
          return true;
        }
        const other = e.target.closest?.(".room-row");
        if (!other) return false;
        other.dataset.quiet = String(Date.now());
        return true;
      } });
      else toast(root, panelCtl?.isOpen() ? "햇살 창의 집 위로 끌어다 놓아요" : "집 위로 끌어다 놓아요 · 방의 자세한 것은 두 손가락으로 톡", 2600);
      // On a board, its handles come with the planet and go with it (a house picked, a press elsewhere).
      const putAway = spot && boardView() ? offerSize(cell, side, () => dock?.close()) : null;
      if (dock && putAway) dock.onClose = putAway;
    };
    const drop = () => {
      const target = lift.over;
      const moved = lift.moved;
      const to = lift.boardTo;
      const board = lift.board;
      if (!moved) return void wait();
      const carried = lift.ghost?.querySelector(".ghost-icon")?.getBoundingClientRect();
      endLift();
      if (!target) {
        // Let go on the board: it stands there (on others too, the last put on top). It unfolds from the
        // icon that was carried into its place, and whatever it pushed aside glides there (no jump).
        if (to && board) {
          const was = boardBoxes();
          if (carried) was.set(room.id, carried);
          keepSpots(moveSpot(board.layout, room.id, to.x, to.y, board.cols));
          buzz(app, 8);
          draw();
          glideBoard(was);
          shine(room.id, "put-glow", 1000);
          return;
        }
        // Back where it was: it shines once and gives a little shake.
        shine(room.id, "back-home", 650);
        return;
      }
      putRoom(target.dataset.house || target.dataset.dropHouse || (target.id === "house-new" ? "new" : null));
    };
    // Two fingers on the room at once, a quick tap: its details and what can be done with it (the
    // owner, 21 November: "두 손가락으로 동시에 그 방을 누르면 그 방의 세부 정보나 상호작용").
    const fingers = new Map();
    let two = null;
    let lastKind = "mouse";
    row.addEventListener("pointerdown", (e) => {
      if (holding && holding.row !== row) return;
      lastKind = e.pointerType || "mouse";
      if (e.pointerType === "touch") {
        fingers.set(e.pointerId, [e.clientX, e.clientY]);
        if (fingers.size === 2 && !lift) {
          clearTimeout(timer);
          held = true; // no tap-to-open from these fingers
          two = { at: e.timeStamp, spoiled: e.timeStamp - (two?.first ?? e.timeStamp) > 220 };
        } else if (fingers.size === 1) two = { first: e.timeStamp };
        else if (fingers.size > 2 && two) two.spoiled = true;
        if (fingers.size > 1) return;
      }
      held = false;
      start = { x: e.clientX, y: e.clientY, id: e.pointerId };
      clearTimeout(timer);
      if (e.button === 0) timer = setTimeout(hold, 500);
    });
    row.addEventListener("pointermove", (e) => {
      const at = fingers.get(e.pointerId);
      if (at && two?.at && Math.hypot(e.clientX - at[0], e.clientY - at[1]) > 16) two.spoiled = true;
      if (lift) return void dragTo(e.clientX, e.clientY);
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) clearTimeout(timer);
    });
    const lifted = (e) => {
      if (!fingers.delete(e.pointerId) || fingers.size) return false;
      const t = two;
      two = null;
      if (!t?.at || t.spoiled || e.type === "pointercancel" || e.timeStamp - t.at > 450) return t?.at != null;
      roomMenu(room);
      return true;
    };
    row.addEventListener("pointerup", (e) => { clearTimeout(timer); if (lifted(e)) return; if (lift) drop(); });
    row.addEventListener("pointercancel", (e) => {
      clearTimeout(timer);
      fingers.delete(e.pointerId);
      if (!fingers.size) two = null;
      // The phone took the finger holding the room (a notification pulled down, the screen turned…): the
      // room goes back where it was and the planet with it, as a phone's home screen puts back an icon
      // whose drag was cut short (the owner, 8 December: a planet left waiting after the room was taken
      // from the hand read as stuck, "그 방이 사라지고 행성은 멈추고… 행성이 지속돼"). Another finger no
      // longer takes it: it scrolls (watchOthers).
      if (lift && e.pointerId === start?.id) putBack();
    });
    row.addEventListener("pointerleave", () => { if (!lift) clearTimeout(timer); });
    // Lifted, the finger moves the room, not the list.
    row.addEventListener("touchmove", (e) => { if (lift || fingers.size > 1) e.preventDefault(); }, { passive: false });
    // The mouse's right button (alone, or with the left held) is two fingers' tap; a finger's long
    // press may also send this (an iPad does): it is the long press, already in hand, so nothing more.
    row.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      // Chrome says what sent it; Safari does not, so the last press's kind stands in.
      if ((e.pointerType || lastKind) !== "mouse") return;
      clearTimeout(timer);
      if (lift) endLift();
      held = true;
      roomMenu(room);
    });
    const cell = h("div", { class: "room-cell", data: { room: room.id } }, row, star);
    if (spot) placeCell(cell, spot, { layer: spot.layer, piled: spot.piled });
    return cell;
  }

  /**
   * A room's cell on a board: its spot and the look its size gives (one cell an icon, one column a tall
   * card, one row a line). Rooms may lie on one another (3 December): `layer` is its place from back to
   * front (the smaller in front, core/home-board.js paintOrder), and one lying on another is solid (glass
   * on glass, the words underneath showed through).
   */
  function placeCell(cell, spot, { layer = null, piled = null } = {}) {
    const look = tileLook(spot);
    Object.assign(cell.dataset, { x: String(spot.x), y: String(spot.y), w: String(spot.w), h: String(spot.h), look });
    cell.style.gridColumn = `${spot.x + 1} / span ${spot.w}`;
    cell.style.gridRow = `${spot.y + 1} / span ${spot.h}`;
    if (layer != null) cell.style.zIndex = String(layer);
    if (piled != null) cell.classList.toggle("piled", piled);
    cell.classList.remove("tile-icon", "tile-tall", "tile-line", "tile-card");
    cell.classList.add("tile-" + look);
  }

  /**
   * Held still on a board and let go (the planet waits for a house): handles round the room, one on each
   * side and corner (the owner, 3 December: "그 모든 방향에서 꾹 누르면 우선 그 크기 바꿀 수 있게"), drawn as 햇살's
   * window draws its own (5 December: "더 좋은 ui 디자인… 심플하면서도… 질감도"): at each corner a band
   * hugging the room's rounded corner a little outside it, fading along both sides; on each side a short
   * bar; quiet until one is held, which then turns my colour, and the room wears a thin ring of it.
   * Whichever is drawn, those sides follow the finger cell by cell and the sides across stay
   * (core/home-board.js pullEdges); the room glides from cell to cell. One cell is an icon, one column
   * taller a tall card. The frame reaches a little past the room and is cut in three each way, its eight
   * outer parts the handles, so even a one-cell room's are far enough apart for a finger; its middle is
   * the room's own (a tap opens it, a hold lifts it). A press anywhere but a handle puts it away (the
   * planet with it), and it sinks back into the room. Returns a function that puts it away (unless a
   * handle is being drawn), for the planet to call when it goes.
   */
  const PULLS = ["tl", "t", "tr", "l", "r", "bl", "b", "br"];
  function offerSize(cell, side, closePlanet = () => {}) {
    document.querySelectorAll(".tile-frame").forEach((g) => g.remove());
    document.querySelectorAll(".home-board .sizing-ready").forEach((c) => c.classList.remove("sizing-ready", "sizing"));
    const board = boardOfHalf(side);
    const spot = board?.layout.get(cell.dataset.room);
    if (!spot) return;
    // Above everything (the planet waiting for a house catches every other press), round the room.
    const frame = h("div", { class: "tile-frame", data: { room: cell.dataset.room } },
      PULLS.map((pull) => h("span", { class: "tile-grip", role: "separator", data: { pull }, "aria-label": "크기 바꾸기 (끌어서)" })));
    const scroller = cell.closest(".half-scroll");
    let listTop = 0; // where the list stood when the frame was last placed
    const at = () => {
      listTop = scroller?.scrollTop || 0;
      const r = cell.getBoundingClientRect();
      const margin = 0.8 * remPx();
      const w = r.width + 2 * margin;
      const hgt = r.height + 2 * margin;
      Object.assign(frame.style, { left: r.left - margin + "px", top: r.top - margin + "px", width: w + "px", height: hgt + "px" });
      // Each handle a third of the frame, but never less than a fingertip nor more than it needs.
      frame.style.setProperty("--a", Math.min(2.9 * remPx(), Math.max(1.7 * remPx(), w / 3)) + "px");
      frame.style.setProperty("--b", Math.min(2.9 * remPx(), Math.max(1.7 * remPx(), hgt / 3)) + "px");
      frame.dataset.look = cell.dataset.look;
    };
    at();
    document.body.append(frame);
    cell.classList.add("sizing-ready");
    let drag = null;
    let gone = false;
    // A handle drawn to the end of the list takes it along, as far as the room's other side stays in view.
    const run = scroller && runList(scroller, {
      spanOf: () => {
        if (!drag || !(drag.edges.t || drag.edges.b)) return null;
        const r = scroller.getBoundingClientRect();
        const c = cell.getBoundingClientRect();
        const bottom = Math.min(r.bottom, root.querySelector(".home-foot")?.getBoundingClientRect().top || r.bottom);
        if (drag.at[1] > (r.top + bottom) / 2 ? c.top <= r.top + 8 : c.bottom >= bottom - 8) return null;
        return { top: r.top, bottom };
      },
      moved: () => {
        if (!drag) return;
        goAlong();
        pullTo(...drag.at);
      },
    });
    /** The frame goes along with the list at once (from cell to cell it glides). */
    const goAlong = () => {
      const by = scroller.scrollTop - listTop;
      if (!by) return;
      listTop = scroller.scrollTop;
      frame.style.transition = "none";
      frame.style.top = parseFloat(frame.style.top) - by + "px";
      void frame.offsetWidth;
      frame.style.transition = "";
    };
    const slid = () => { if (drag) goAlong(); else done(); };
    const away = (e) => {
      if (drag || frame.contains(e.target)) return;
      done();
    };
    function done() {
      if (gone) return;
      gone = true;
      if (sizingDone === done) sizingDone = null;
      drawWaiting();
      document.removeEventListener("pointerdown", away, true);
      scroller?.removeEventListener("scroll", slid);
      run?.stop();
      cell.classList.remove("sizing-ready", "sizing");
      // It sinks back into the room (at once with 동작 줄이기).
      if (!frame.isConnected || matchMedia("(prefers-reduced-motion: reduce)").matches) return void frame.remove();
      frame.classList.add("leaving");
      setTimeout(() => frame.remove(), 190);
    }
    // One frame at a time; home is not drawn again under it (its room would be a new one).
    sizingDone?.();
    sizingDone = done;
    setTimeout(() => document.addEventListener("pointerdown", away, true), 0);
    scroller?.addEventListener("scroll", slid);
    frame.addEventListener("pointerdown", (e) => {
      const grip = e.target.closest?.(".tile-grip");
      if (!grip || drag) return;
      e.stopPropagation();
      e.preventDefault();
      try { grip.setPointerCapture(e.pointerId); } catch { /* fine */ }
      const pull = grip.dataset.pull;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, at: [e.clientX, e.clientY], top: scroller?.scrollTop || 0, edges: { l: pull.includes("l"), r: pull.includes("r"), t: pull.includes("t"), b: pull.includes("b") }, to: { x: spot.x, y: spot.y, w: spot.w, h: spot.h } };
      frame.dataset.pulling = pull;
      cell.classList.add("sizing");
      // Above the others while it is drawn, so its whole size shows.
      cell.style.zIndex = "999";
      closePlanet();
    });
    frame.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      pullTo(e.clientX, e.clientY);
      run?.to(e.clientY);
    });
    /** The drawn sides at the finger (x, y), the list's own way under it since then counted in. */
    function pullTo(x, y) {
      drag.at = [x, y];
      const m = boardMetrics(board);
      const down = y - drag.y + (scroller?.scrollTop || 0) - drag.top;
      const to = pullEdges(spot, drag.edges, (x - drag.x) / (m.colW + m.gap), down / (m.rowH + m.rowGap), board.cols);
      if (to.x === drag.to.x && to.y === drag.to.y && to.w === drag.to.w && to.h === drag.to.h) return;
      drag.to = to;
      // Cell by cell it grows or shrinks there smoothly, the handles going ahead with the finger.
      const was = cell.getBoundingClientRect();
      drag.glide?.cancel();
      placeCell(cell, { ...spot, ...to });
      at();
      drag.glide = glide(cell, was, { ms: 170 });
      buzz(app, 4);
    }
    const lift = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const to = drag.to;
      drag.glide?.finish();
      drag = null;
      run?.stop();
      // A handle let go without a pull is a tap, and the tap would land on the room under it once the
      // frame has gone (opening it): eaten.
      if (e.type === "pointerup") eatTap();
      done();
      // Whatever it pushed aside glides to where it now stands.
      const was = boardBoxes();
      keepSpots(resizeSpot(board.layout, cell.dataset.room, to, board.cols));
      draw();
      glideBoard(was);
    };
    frame.addEventListener("pointerup", lift);
    frame.addEventListener("pointercancel", lift);
    return () => { if (!drag) done(); };
  }

  /** The nearest thing from el up that scrolls up and down (a half's rooms, 햇살's list…), or null. */
  function scrollerOf(el) {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const oy = getComputedStyle(n).overflowY;
      if ((oy === "auto" || oy === "scroll") && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return null;
  }

  /** The click that the press just let go makes (if any) goes nowhere; a new press ends the watch. */
  function eatTap() {
    const eat = (ev) => {
      ev.stopImmediatePropagation();
      if (ev.cancelable) ev.preventDefault();
      stop();
    };
    const stop = () => {
      window.removeEventListener("click", eat, true);
      window.removeEventListener("pointerdown", stop, true);
      clearTimeout(timer);
    };
    window.addEventListener("click", eat, true);
    window.addEventListener("pointerdown", stop, true);
    const timer = setTimeout(stop, 450);
  }

  /** 햇살's house under (x, y), or the nearest one within 18 px of it; the window itself when it asks for a house. */
  function panelHouseAt(x, y) {
    const under = document.elementFromPoint(x, y)?.closest?.(".home-panel .house-tile, .home-panel[data-drop-house]");
    if (under) return under;
    let best = null;
    let far = 18;
    for (const tile of document.querySelectorAll(".home-panel .house-tile")) {
      const r = tile.getBoundingClientRect();
      if (!r.width) continue;
      const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
      if (d <= far) {
        far = d;
        best = tile;
      }
    }
    return best;
  }

  /** Where each room of the boards stands now, to glide from after home is drawn again. */
  const boardBoxes = () => boxesOf(root.querySelectorAll(".home-board > .room-cell"), (c) => c.dataset.room);
  /** Every room of the boards glides from where it stood (`was`) to where it is drawn now. */
  function glideBoard(was, ms) {
    for (const c of root.querySelectorAll(".home-board > .room-cell")) glide(c, was.get(c.dataset.room), { ms });
  }

  /** A room's row (as drawn now, after any redraw) shines in my colour: `kind` "put-glow" or "back-home". */
  function shine(id, kind, ms) {
    requestAnimationFrame(() => {
      const row = root.querySelector(`.room-row[data-id="${CSS.escape(id)}"]`);
      if (!row) return;
      row.classList.remove("put-glow", "back-home");
      void row.offsetWidth;
      row.classList.add(kind);
      setTimeout(() => row.classList.remove(kind), ms + 50);
    });
  }

  /** The world of houses that rises while a room is held (ui/house-arc.js). */
  function houseArc() {
    return openHouseArc({ houses: houses(app.store), shapeOf: houseShape });
  }

  // ---- ⋮: 찾기와 집 ---------------------------------------------------------------------------

  let panelCtl = null;
  const allRooms = () => {
    const remembered = app.store.get("rooms", []);
    return [...remembered, ...others.filter((o) => !remembered.some((r) => r.id === o.id))];
  };
  /**
   * Opens 찾기와 집: tapped, where it was last (at its edge, or floating if it was left floating);
   * thrown (`thrown`), out of the edge it was thrown to. Out already, a tap puts it away, and a throw
   * sends it to that edge (the owner, 21 November: "이미 거기 방향이면은 안 눌러주고 그걸 스와이프해서
   * 그쪽으로 보내야지만"); 설정's "다시 누르면 다른 쪽으로" brings back the tap that sends it round the
   * edges. Locked, it stays.
   */
  async function openPanel({ edge, at, strength = 0.3, delay = 0, view, thrown = false } = {}) {
    if (panelCtl?.isOpen() && !view) {
      if (panelCtl.locked()) return void panelCtl.nudge();
      if (!thrown) {
        if (!panelCtl.floating && getSettings(app.store).panelCycle) {
          const order = ["right", "bottom", "left", "top"];
          const to = order[(order.indexOf(panelCtl.edge()) + 1) % order.length];
          rememberPanelEdge(app.store, { edge: to, at: 0.5 });
          return void panelCtl.moveTo(to, 0.5, strength);
        }
        return void panelCtl.close();
      }
      if (!panelCtl.floating) {
        if (edge !== panelCtl.edge()) {
          rememberPanelEdge(app.store, { edge, at: at ?? 0.5 });
          panelCtl.moveTo(edge, at ?? 0.5, strength);
          return;
        }
        // Thrown at the edge it is already on: the ball hits it there, then the light comes as ever.
        const ctl = panelCtl;
        await ctl.squash({ at: at ?? 0.5, strength, delay });
        if (alive && ctl.isOpen()) glowEdge({ edge, at: at ?? 0.5, strength, delay: 0 });
        return;
      }
      // Floating and thrown: it comes down to that edge.
      app.store.set(PANEL_MODE, "dock");
    }
    if (panelCtl?.isOpen()) panelCtl.close({ now: true });
    closeWindows("panel");
    if (!thrown && !view && app.store.get(PANEL_MODE, "dock") === "float") {
      panelCtl = openHomePanel(app, { floating: true, rooms: allRooms, changed: () => draw(), swap });
      return;
    }
    if (!edge) ({ edge, at } = lastPanelEdge(app.store));
    await glowEdge({ edge, at: at ?? 0.5, strength, delay, onImpact: () => buzz(app, 8) });
    if (!alive) return;
    panelCtl = openHomePanel(app, { edge, at: at ?? 0.5, view, rooms: allRooms, changed: () => draw(), swap });
  }

  /** The panel's own top-right button: from its edge to a window of its own, and back (remembered). */
  function swap(toFloat) {
    app.store.set(PANEL_MODE, toFloat ? "float" : "dock");
    panelCtl?.close({ now: true });
    if (toFloat) panelCtl = openHomePanel(app, { floating: true, rooms: allRooms, changed: () => draw(), swap });
    else {
      const { edge, at } = lastPanelEdge(app.store);
      panelCtl = openHomePanel(app, { edge, at, rooms: allRooms, changed: () => draw(), swap });
    }
  }

  /**
   * The ⋮ at the top right: a tap brings 찾기와 집 out of the edge it was last thrown to; held and
   * thrown, it flies along the finger's path to the edge it really meets (a small light on that edge
   * shows where while aiming), lights it in my colour and the panel comes out there.
   */
  function kebab() {
    // Its look is the window's (the owner: "점3개 세로 아이콘 그걸 너가 새로 만든 그거 아이콘 디자인으로…
    // 기능은 점 3개 세로인 걸로").
    const btn = h("button", { class: "icon-btn home-kebab", id: "home-more", type: "button", "aria-label": "햇살: 방 찾기와 집 (누르면 지난번 그 자리에서, 끌어서 던지면 그쪽에서)",
      onclick: (e) => { if (e.detail === 0) openPanel(); } }, icon("sunshine"));
    let g = null;
    const aim = aimMarker();
    const reset = () => {
      aim.hide();
      btn.classList.remove("charging");
      const was = btn.style.translate;
      btn.style.translate = "";
      if (was && btn.animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) btn.animate([{ translate: was }, { translate: "0 0" }], { duration: 380, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" });
    };
    const throwNow = (x, y, v = { vx: 0, vy: 0 }) => throwOf({ x0: g.x0, y0: g.y0, x1: x, y1: y, vx: v.vx, vy: v.vy, w: innerWidth, h: innerHeight });
    btn.addEventListener("pointerdown", (e) => {
      g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, track: new VelocityTracker() };
      g.track.add(e.timeStamp, e.clientX, e.clientY);
      try { btn.setPointerCapture(e.pointerId); } catch { /* fine */ }
      btn.classList.add("charging");
    });
    btn.addEventListener("pointermove", (e) => {
      if (!g || e.pointerId !== g.id) return;
      for (const one of e.getCoalescedEvents?.() || [e]) g.track.add(one.timeStamp, one.clientX, one.clientY);
      // The dots lean after the finger, held back like a ball in a sling.
      const dx = e.clientX - g.x0;
      const dy = e.clientY - g.y0;
      const d = Math.hypot(dx, dy) || 1;
      const pull = Math.min(24, d * 0.3);
      btn.style.translate = `${(dx / d) * pull}px ${(dy / d) * pull}px`;
      // Where it would land, shown on the edge before letting go.
      const t = throwNow(e.clientX, e.clientY);
      aim.show(t && d >= throwReach(t) ? t : null);
    });
    btn.addEventListener("touchmove", (e) => { if (g) e.preventDefault(); }, { passive: false });
    btn.addEventListener("pointercancel", () => { g = null; reset(); });
    btn.addEventListener("pointerup", (e) => {
      if (!g || e.pointerId !== g.id) return;
      g.track.add(e.timeStamp, e.clientX, e.clientY);
      const v = g.track.velocity(e.timeStamp);
      const moved = Math.hypot(e.clientX - g.x0, e.clientY - g.y0);
      // Thrown as far as the room that way allows (a short swipe at the near right edge counts).
      const t = throwNow(e.clientX, e.clientY, v);
      const hit = throwMeant(t, moved) ? t : null;
      g = null;
      reset();
      if (!hit) return void openPanel();
      // The invisible ball takes a moment to fly from the finger to the edge: further and softer, longer.
      const flight = Math.hypot(hit.x - e.clientX, hit.y - e.clientY);
      const delay = Math.round(Math.max(40, Math.min(190, flight / Math.max(0.9, hit.speed * 1.3))));
      if (panelCtl?.isOpen() && panelCtl.locked()) return void panelCtl.nudge();
      rememberPanelEdge(app.store, hit);
      openPanel({ edge: hit.edge, at: hit.at, strength: hit.strength, delay, thrown: true });
    });
    return btn;
  }

  function roomMenu(room) {
    // My whiteboards here and the ones made on my other devices (listed on home too).
    const remembered = app.store.get("rooms", []);
    const boards = [...remembered, ...others.filter((o) => !remembered.some((r) => r.id === o.id))].filter((r) => r.kind === "creative-board" && r.id !== room.id);
    sheet(room.name, (panel, close) => {
      const busy = (text) => { panel.querySelector("#room-actions").replaceChildren(h("p", { class: "help", id: "room-action-busy", text })); };
      const pickBoard = () => {
        panel.querySelector("#room-actions").replaceChildren(
          h("p", { class: "help", text: "어느 화이트보드에 넣을까요?" }),
          ...(boards.length ? boards.map((b) => h("button", { class: "btn quiet", type: "button", data: { board: b.id }, text: b.name, onclick: async () => {
            busy("넣는 중…");
            try {
              const n = await putIntoBoard(app, room, b);
              close();
              toast(root, n ? `'${b.name}'에 ${n}개를 넣었어요` : "넣을 것이 아직 없어요", 3200);
            } catch (err) {
              console.warn(err);
              close();
              toast(root, "넣지 못했어요. 두 방을 한 번씩 열었다가 다시 해 주세요.", 3600);
            }
          } })) : [h("p", { class: "help", text: "화이트보드 방이 아직 없어요. 창작 +에서 만들 수 있어요." })]));
      };
      // Where this room's things can go: a whiteboard takes words and songs as cards; a song room takes
      // a song room's clips or a whiteboard's songs in their order. Each says what will go.
      const songRooms = [...remembered, ...others.filter((o) => !remembered.some((r) => r.id === o.id))].filter((r) => r.kind === "creative-song" && r.id !== room.id);
      const pickWhere = () => {
        const what = room.kind === "creative-board" ? "노래 카드를 순서대로" : room.kind === "creative-song" ? "클립 전부를" : "글을";
        const go = (label, dest, put) => h("button", { class: "btn quiet", type: "button", data: { sendTo: dest.id }, text: `${label}: ${dest.name}`, onclick: async () => {
          busy("보내는 중…");
          try {
            const n = await put(dest);
            close();
            toast(root, n ? `'${dest.name}'에 ${n}개를 보냈어요` : "보낼 것이 아직 없어요", 3200);
          } catch (err) {
            console.warn(err);
            close();
            toast(root, "보내지 못했어요. 두 방을 한 번씩 열었다가 다시 해 주세요.", 3600);
          }
        } });
        const toSong = room.kind === "creative-board" || room.kind === "creative-song" ? songRooms : [];
        panel.querySelector("#room-actions").replaceChildren(...[
          h("p", { class: "help", id: "send-what", text: `이 방의 ${what} 어디로 보낼까요?` }),
          ...toSong.map((d) => go("노래 방", d, (dest) => putRoomIntoSong(app, room, dest))),
          ...boards.map((d) => go("화이트보드", d, (dest) => putIntoBoard(app, room, dest))),
          !toSong.length && !boards.length && h("p", { class: "help", text: "보낼 수 있는 방이 아직 없어요. 창작 +에서 만들 수 있어요." }),
        ].filter(Boolean));
      };
      // 역사 first: when it began, its latest change, who came in when, what was made by day.
      const story = h("div", { class: "room-history", id: "room-history" }, h("p", { class: "help", text: "역사를 불러오는 중…" }));
      panel.append(story);
      roomHistory(app, room).then(
        (hist) => story.replaceChildren(...historyView(hist)),
        (err) => { console.warn(err); story.replaceChildren(h("p", { class: "help", text: "역사를 불러오지 못했어요" })); });
      panel.append(h("div", { class: "form", id: "room-actions" },
        h("button", { class: "btn", type: "button", id: "room-open", text: "열기", onclick: () => { close(); app.go("r-" + room.id); } }),
        h("button", { class: "btn quiet", type: "button", id: "room-duplicate", text: "복제", onclick: async () => {
          busy("복제하는 중…");
          try {
            await duplicateRoom(app, room);
            close();
            toast(root, "복제했어요");
            draw();
          } catch (err) {
            console.warn(err);
            close();
            toast(root, "복제하지 못했어요", 3200);
          }
        } }),
        h("button", { class: "btn quiet", type: "button", id: "room-copy-link", text: "링크 복사", onclick: () => {
          const link = app.linkFor(room.id);
          Promise.resolve().then(() => navigator.clipboard.writeText(link)).then(() => toast(root, "링크를 복사했어요"), () => toast(root, link, 8000));
          close();
        } }),
        // 보내기: what this room holds, to where it can go (the owner: "홈화면에서 꾹 누르면 보내기… 뭘 보내고").
        h("button", { class: "btn quiet", type: "button", id: "room-send", text: "보내기", onclick: () => pickWhere() }),
        h("button", { class: "btn quiet", type: "button", id: "room-to-board", text: "화이트보드에 넣기", onclick: () => pickBoard() }),
        // 별표 and 집 from the menu too (a mouse, or whoever does not drag).
        h("button", { class: "btn quiet", type: "button", id: "room-star", text: starred(app.store).has(room.id) ? "별표 빼기" : "별표 (맨 위에)", onclick: () => { own(room); const on = toggleStar(app.store, room.id); close(); draw(); toast(root, on ? "별표: 맨 위에 둘게요" : "별표를 뺐어요", 1600); } }),
        houseOf(app.store, room.id)
          ? h("button", { class: "btn quiet", type: "button", id: "room-out-of-house", text: `'${houseOf(app.store, room.id).name}'에서 꺼내기`, onclick: () => { takeOutOfHouse(app.store, room.id); close(); draw(); } })
          : h("button", { class: "btn quiet", type: "button", id: "room-into-house", text: "집에 넣기", onclick: () => {
            panel.querySelector("#room-actions").replaceChildren(
              h("p", { class: "help", text: "어느 집에 넣을까요?" }),
              ...houses(app.store).map((x) => h("button", { class: "btn quiet", type: "button", data: { intoHouse: x.id }, text: x.name, onclick: () => { own(room); putInHouse(app.store, room.id, x.id); close(); draw(); toast(root, `'${x.name}'에 넣었어요`); } })),
              h("button", { class: "btn", type: "button", id: "room-new-house", text: "새 집 짓기", onclick: () => { own(room); close(); openPanel({ edge: "bottom", strength: 0.3, view: { name: "build", room: room.id } }); } }));
          } }),
        h("button", { class: "btn quiet", type: "button", id: "room-forget", text: "목록에서 빼기", onclick: () => { forgetRoom(app.store, room.id); close(); draw(); toast(root, "목록에서 뺐어요. 방은 그대로 있어요"); } })));
    }, { side: true });
  }

  function half(side, title, note, emptyText) {
    const stars = starred(app.store);
    // Rooms in a house stay here too, the house beside their name (the owner, 21 November: "집에 넣어
    // 놓은 방은… 그냥 똑같이 있는데 이름 옆에다가 자그만하게 그 집의 아이콘").
    const all = app.store.get("rooms", []).filter((r) => sideOf(r.kind) === side);
    const mine = all.slice().sort((a, b) => Number(stars.has(b.id)) - Number(stars.has(a.id)) || b.at - a.at);
    const known = new Set(app.store.get("rooms", []).map((r) => r.id));
    const elsewhere = others.filter((r) => sideOf(r.kind) === side && !known.has(r.id));
    // Its title stays where it is; only the rooms scroll, under a fine line, fading out before they
    // reach it (the owner, 21 November: "제목과 중요한 거 있는 부분에는 영향을 안 끼치게… 제목 근처에 갈수록
    // 그라데이션으로 안 보이게… 가로선이 있게끔").
    return h("section", { class: "half field " + side, data: { side } },
      h("div", { class: "half-head" },
        h("h1", { class: "half-title", text: title }),
        h("p", { class: "half-note", text: note })),
      h("div", { class: "half-scroll" },
        mine.length
          ? boardView() ? boardFor(side, mine)
            : h("div", { class: "rooms" + (cardView() ? " cards" : "") }, mine.map((r) => roomRow(r, r.local ? "이 기기만" : whenLabel(r.at), true)))
          : h("p", { class: "empty", text: emptyText }),
        elsewhere.length > 0 && [
          h("p", { class: "group-label", text: "다른 기기에서 만든 방" }),
          h("div", { class: "rooms" + (cardView() ? " cards" : ""), id: side === "daily" ? "others" : "others-creative" }, elsewhere.map((r) => roomRow(r, whenLabel(r.at)))),
        ]),
      h("button", { class: "add", id: "add-" + side, type: "button", "aria-label": title + " 방 만들기", onclick: () => chooseKind(side) }, icon("plus")));
  }

  /**
   * A half's rooms as a board of cells, each where it was put (new ones in the first free places), drawn
   * from back to front: the smaller in front (the owner, 3 December: "작은 게 우선시해서 앞으로 보이게끔").
   */
  function boardFor(side, rooms) {
    const cols = boardCols(side);
    const layout = boardLayout(rooms.map((r) => r.id), savedSpots(), cols);
    const layers = paintOrder(layout);
    const all = [...layout];
    const piled = (id, s) => all.some(([k, o]) => k !== id && overlaps(s, o));
    return h("div", { class: "home-board", data: { side, cols: String(cols) }, style: { "--cols": String(cols) } },
      rooms.map((r) => {
        const s = layout.get(r.id);
        return roomRow(r, r.local ? "이 기기만" : whenLabel(r.at), true, { ...s, layer: layers.get(r.id), piled: piled(r.id, s) });
      }));
  }

  function draw() {
    if (!alive) return;
    if (holding || sizingDone) return void (drawLater = true);
    drawLater = false;
    const serverKind = app.transport?.info().kind;
    const notice = app.limited
      ? (!app.store.available ? "다른 기기와 연결되지 않아요. 이 화면을 닫으면 여기서 만든 방은 사라져요"
        : serverKind === "firebase" ? "서버에 연결하지 못해서 방을 이 기기에만 만들었어요. 인터넷을 확인해 주세요"
        : "아직 서버가 없어서 방은 이 기기에만 있어요")
      : app.store.available ? null : "이 기기에는 방 목록이 저장되지 않아요";
    // A window that is out (설정 while 방 보기 changes, 햇살) stays where it is while home draws itself again behind
    // it: never lifted off, so it keeps its scroll and does not slide in again.
    const out = [...(panelCtl?.isOpen() ? panelCtl.nodes : []), ...root.querySelectorAll(":scope > .scrim:not(.closing)")];
    // The notice takes its own row above the halves, so it never lies over a button.
    mountKeeping(root, out,
      notice && h("div", { class: "notice", id: "notice", role: "status", text: notice }),
      h("div", { class: "home-wrap" + (getSettings(app.store).reference ? "" : " one-row") },
        h("div", { class: "home", id: "home", style: splitStyle(getSettings(app.store).homeSplit) },
          half("daily", SIDES.daily.title, SIDES.daily.note, "아직 방이 없어요. 아래 +로 오늘을 같이 적을 방을 만들어 보세요."),
          half("creative", SIDES.creative.title, SIDES.creative.note, "아직 방이 없어요. 아래 +로 같이 부르고 놓을 방을 만들어 보세요.")),
        splitHandle(),
        // 설정 and 햇살 side by side at the top right, 비서 under 햇살 (the owner, 21 November: "찾기와 집
        // 그거 기능을 레퍼런스 아이콘 위로"), so nothing lies over 창작's title.
        h("div", { class: "home-top" },
          iconButton("home-settings", "more", "설정", openSettings),
          // 햇살: 방 찾기와 집 (its bar's own button turns it into a window of its own and back).
          kebab(),
          getSettings(app.store).reference && iconButton("home-reference", "book", "비서 (나만 보기)", () => openRef())),
        h("div", { class: "home-foot" },
          slow && h("span", { class: "hint", id: "connecting", text: "아직 연결 중" }),
          // 녹음 right from home: the takes are kept (모아 두기) in 레퍼런스's 녹음, to send to a room when wanted.
          h("button", { class: "pill rec-pill", id: "home-record", type: "button", "aria-label": "녹음 (모아 두고 방으로 보내기)", onclick: () => openRef({ tab: "sounds" }) },
            h("span", { class: "dot-rec", "aria-hidden": "true" }), "녹음", refSounds(app.store).length > 0 && h("span", { class: "rec-count", text: String(refSounds(app.store).length) })),
          h("button", { class: "pill", id: "by-code", type: "button", text: "코드로 들어가기", onclick: openCode }))));
    for (const list of root.querySelectorAll(".half-scroll")) {
      const side = list.closest(".half").dataset.side;
      list.scrollTop = listAt[side];
      // (As far as it goes now: rooms from other devices may still be coming. Only a finger's own scroll is kept.)
      let put = list.scrollTop;
      list.addEventListener("scroll", () => {
        if (list.scrollTop === put) return;
        put = -1;
        listAt[side] = list.scrollTop;
      }, { passive: true });
    }
  }

  /**
   * A list runs on while a finger is held at its end (core/edge-scroll.js). spanOf() is what is seen of it now,
   * { top, bottom }, or null when it should stand still; moved() is told after each step (under a still finger
   * lies another place by then). Returns { to(y), stop() }.
   */
  function runList(list, { spanOf, moved }) {
    let y = null;
    let since = 0;
    let last = 0;
    let rest = 0;
    let raf = 0;
    const step = (now) => {
      raf = 0;
      const span = y == null ? null : spanOf();
      const v = span ? edgeSpeed(y, span, { since: since ? now - since : 0 }) : 0;
      if (!v) {
        since = last = rest = 0;
        return;
      }
      since ||= now;
      rest += (v * (last ? Math.min(50, now - last) : 16)) / 1000;
      last = now;
      const px = Math.trunc(rest);
      rest -= px;
      const was = list.scrollTop;
      if (px) list.scrollTop += px;
      if (list.scrollTop !== was) moved();
      raf = requestAnimationFrame(step);
    };
    return {
      to(at) {
        y = at;
        raf ||= requestAnimationFrame(step);
      },
      stop() {
        y = null;
        cancelAnimationFrame(raf);
        raf = 0;
      },
    };
  }

  /** How wide 일상 is against 창작 (a share of the width, 0.5 = halves). */
  function splitStyle(share) {
    const a = Number.isFinite(share) ? Math.min(0.75, Math.max(0.25, share)) : 0.5;
    return { "--split-a": (a * 100).toFixed(2) + "fr", "--split-b": ((1 - a) * 100).toFixed(2) + "fr" };
  }

  /**
   * The line between 일상 and 창작 moves (the owner, 27 November: "세로선… 가운데보다 약간 위에 그 진짜 안 보이게
   * 그냥 내가 거기를 꾹 누르면 그 창작 부분을 조금 더 왼쪽으로 하거나 오른쪽으로"): an unseen spot on the line,
   * a little above the middle. Held still a moment it wakes (a short buzz, a thin mark of my colour on the
   * line), then the line follows the finger; near the middle it settles on halves. Each half keeps its
   * own colour, so the orange or the blue comes along with its half ("절대 색깔 바꾸지 마"). 창작 keeps room
   * for its title beside the round buttons at the top right; 일상 for its own. Kept on this device (and
   * with my code, wherever I am).
   * Awake, it shows as a split screen's handle does (the owner, 5 December: "그 옮길 때 더 좋은 ui 디자인으로…
   * 너무 이상해", a photo of the line as a bright bar through the buttons at the foot): a small glass knob
   * with ‹ › grows under the finger and follows it up and down, the line glows in my colour only near it
   * and fades away above and below (never over the buttons), and on halves the knob gives a little pop.
   */
  function splitHandle() {
    const knob = h("span", { class: "home-split-knob", "aria-hidden": "true" }, icon("sideways"));
    const grip = h("div", { class: "home-split", id: "home-split", role: "separator", "aria-orientation": "vertical", "aria-label": "일상·창작 너비 (꾹 눌러 옮기기)" },
      h("span", { class: "home-split-mark", "aria-hidden": "true" }), knob);
    // The knob's height on the line: the finger's, kept clear of the titles and of the buttons at the foot.
    const knobAt = (y) => {
      const r = grip.getBoundingClientRect();
      const foot = grip.closest(".home-wrap")?.querySelector(".home-foot")?.getBoundingClientRect();
      const half = 1.9 * remPx();
      const end = (foot?.height ? Math.min(r.bottom, foot.top) : r.bottom) - r.top;
      grip.style.setProperty("--y", Math.max(half, Math.min(end - half - 0.4 * remPx(), y - r.top)).toFixed(1) + "px");
      // The line's glow ends above the buttons at the foot.
      grip.style.setProperty("--end", end.toFixed(1) + "px");
    };
    let hold = null;
    const wrapOf = () => grip.closest(".home-wrap");
    const place = (share) => { grip.style.left = (share * 100).toFixed(2) + "%"; };
    // What a half needs at its top: its title's own words where they stand in it (the title is a block as
    // wide as its half), and for 창작 the round buttons over its right end beside them. 창작's title may
    // become a little smaller (down to SHRINK) so the line can go further its way on a phone.
    const SHRINK = 0.72;
    const words = (half) => {
      const title = half?.querySelector(".half-title");
      if (!title) return null;
      const range = document.createRange();
      range.selectNodeContents(title);
      const r = range.getBoundingClientRect();
      const k = Number(title.style.getPropertyValue("--title-k")) || 1;
      return { pad: r.left - half.getBoundingClientRect().left, w: r.width / k };
    };
    const buttonsSpan = (wrap) => {
      const top = wrap?.querySelector(".home-top")?.getBoundingClientRect();
      return top ? wrap.getBoundingClientRect().right - top.left : 0;
    };
    const limits = () => {
      const wrap = wrapOf();
      const w = wrap?.getBoundingClientRect().width || innerWidth;
      const d = words(wrap?.querySelector(".half.daily"));
      const c = words(wrap?.querySelector(".half.creative"));
      const lo = Math.max(0.25, d ? (d.pad + d.w + 12) / w : 0.25);
      const hi = Math.min(0.75, c ? 1 - (c.pad + c.w * SHRINK + 12 + buttonsSpan(wrap)) / w : 0.75);
      return [lo, Math.max(lo, hi)];
    };
    // 창작's title, smaller only as much as it must be to stay clear of the buttons.
    const fitTitle = () => {
      const wrap = wrapOf();
      const half = wrap?.querySelector(".half.creative");
      const title = half?.querySelector(".half-title");
      const c = words(half);
      if (!title || !c) return;
      const room = half.getBoundingClientRect().width - c.pad - 12 - buttonsSpan(wrap);
      const k = Math.max(SHRINK, Math.min(1, room / c.w));
      if (k >= 0.999) title.style.removeProperty("--title-k");
      else title.style.setProperty("--title-k", k.toFixed(3));
    };
    requestAnimationFrame(() => {
      fitTitle();
      // A turned or resized screen: fitted again (and let go with the home it belongs to).
      const wrap = wrapOf();
      if (!wrap || typeof ResizeObserver !== "function") return;
      const watch = new ResizeObserver(() => { if (!grip.isConnected) watch.disconnect(); else fitTitle(); });
      watch.observe(wrap);
    });
    place(Number.isFinite(getSettings(app.store).homeSplit) ? getSettings(app.store).homeSplit : 0.5);
    grip.addEventListener("pointerdown", (e) => {
      if (hold || (e.pointerType === "mouse" && e.button !== 0)) return;
      e.preventDefault();
      try { grip.setPointerCapture(e.pointerId); } catch { /* fine */ }
      hold = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, timer: 0 };
      const h0 = hold;
      hold.timer = setTimeout(() => {
        if (hold !== h0) return;
        h0.on = true;
        h0.limits = limits();
        knobAt(h0.y);
        wrapOf()?.classList.add("splitting");
        buzz(app, 10);
      }, 380);
    });
    grip.addEventListener("pointermove", (e) => {
      if (!hold || e.pointerId !== hold.id) return;
      if (!hold.on) {
        if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 8) {
          clearTimeout(hold.timer);
          hold.dead = true;
        }
        return;
      }
      const wrap = wrapOf();
      const r = wrap.getBoundingClientRect();
      const [lo, hi] = hold.limits;
      let share = (e.clientX - r.left) / r.width;
      if (Math.abs(share - 0.5) < 0.025 && lo <= 0.5 && hi >= 0.5) {
        if (hold.share !== 0.5) {
          buzz(app, 6);
          // Settled on halves: the knob pops once.
          if (!matchMedia("(prefers-reduced-motion: reduce)").matches) knob.animate([{ scale: 1 }, { scale: 1.18 }, { scale: 1 }], { duration: 280, easing: "cubic-bezier(0.3, 1.4, 0.5, 1)" });
        }
        share = 0.5;
      }
      share = Math.min(hi, Math.max(lo, share));
      hold.share = share;
      const style = splitStyle(share);
      const home = wrap.querySelector(".home");
      home.style.setProperty("--split-a", style["--split-a"]);
      home.style.setProperty("--split-b", style["--split-b"]);
      place(share);
      knobAt(e.clientY);
      fitTitle();
    });
    const done = (e) => {
      if (!hold || e.pointerId !== hold.id) return;
      clearTimeout(hold.timer);
      const was = hold;
      hold = null;
      wrapOf()?.classList.remove("splitting");
      if (was.on && Number.isFinite(was.share)) {
        setSetting(app.store, "homeSplit", Math.round(was.share * 1000) / 1000);
        // A board counts its cells from its half's width: laid out again for the new width.
        if (boardView()) draw();
      }
    };
    grip.addEventListener("pointerup", done);
    grip.addEventListener("pointercancel", done);
    grip.addEventListener("lostpointercapture", done);
    grip.addEventListener("contextmenu", (e) => e.preventDefault());
    return grip;
  }

  function sheet(title, build, opts) {
    closeSheet?.();
    closeWindows("sheet");
    closeSheet = openSheet(root, title, build, opts);
  }

  /**
   * One window at a time (the owner, 21 November: "찾기 그 기능 나오는 거랑 설정창이랑 안 겹치게 해줘. 누구 하나
   * 있으면 누구 하나 꺼 주고"): whatever is out besides `keep` goes before another comes.
   */
  function closeWindows(keep) {
    if (keep !== "panel" && panelCtl?.isOpen()) panelCtl.close({ now: true });
    if (keep !== "reference") document.getElementById("reference")?.close?.();
    if (keep !== "sheet") closeSheet?.();
  }
  function openRef(opts) {
    if (!document.getElementById("reference")) closeWindows("reference");
    openReference(app, opts);
  }

  function chooseKind(side) {
    sheet("어떤 방을 만들까요?", (panel, close) => {
      panel.append(h("div", { class: "kinds" }, kindsOf(side).map((k) =>
        h("button", { class: "kind", type: "button", data: { kind: k.kind }, disabled: !k.mount, onclick: () => { close(); roomForm(k); } },
          h("span", { class: "kind-icon" }, icon(k.icon)),
          h("span", { class: "kind-name" }, k.name, h("span", { class: "kind-note", text: k.note })),
          !k.mount && h("span", { class: "soon", text: "준비 중" })))));
    });
  }

  function roomForm({ kind, name: kindName }) {
    sheet("새 " + kindName + " 방", (panel, close) => {
      const last = app.store.get("last", {});
      const room = inputRow("room-name", "방 이름", { maxLength: 30, placeholder: "예: 우리 둘" });
      const me = inputRow("my-name", "내 별명", { maxLength: 20, value: last.name || "" });
      const pin = inputRow("my-pin", "개인 식별 코드 (숫자 5자리, 안 정해도 돼요)", { maxLength: 5, inputMode: "numeric", value: last.pin || "" });
      // 방 비밀번호 (the owner, 21 November: "들어갈 때 비밀번호도 정할 수 있게"): a real lock (core/lock.js).
      const password = inputRow("room-password", "방 비밀번호 (안 정해도 돼요)", { type: "password", maxLength: 64, autocomplete: "new-password", placeholder: "4자 이상" });
      const error = h("p", { class: "error", id: "form-error", role: "alert" });
      const status = h("p", { class: "help", id: "form-status", role: "status" });
      const button = h("button", { class: "btn", id: "create-room", type: "button", text: "방 만들기", onclick: submit });
      panel.append(formBox(submit, room.row, me.row, pin.row,
        h("p", { class: "help", text: "코드가 있으면 다른 기기에서도 같은 사람, 같은 색으로 들어올 수 있어요." }),
        password.row,
        h("p", { class: "help", text: "정하면 주소만으로는 들어올 수 없고, 들어올 때 이 비밀번호를 물어요. 방에 쓴 것은 비밀번호로 잠겨서 오가요." }),
        error, button, status));

      /** Makes the room on one transport and opens it (through its sealed channel when it has a key). */
      async function make(transport, id, roomName, key) {
        // A locked room's name stays inside it; what lists rooms sees only that it is locked.
        await transport.createRoom({ id, kind, name: key ? "비밀번호가 있는 방" : roomName });
        const session = new RoomSession({ transport: key ? sealedTransport(transport, id, key) : transport, roomId: id, store: app.store });
        try {
          if ((await session.open()) !== "ok") throw new Error("room did not open");
        } catch (err) {
          session.close();
          throw err;
        }
        return session;
      }

      async function submit() {
        if (button.disabled) return;
        const roomName = room.input.value.trim();
        const myName = me.input.value.trim();
        const code = pin.input.value.trim();
        if (!roomName) return void (error.textContent = "방 이름을 적어 주세요.");
        if (!myName) return void (error.textContent = "내 별명을 적어 주세요.");
        if (code && !validPin(code)) return void (error.textContent = "개인 식별 코드는 숫자 5자리예요.");
        const pw = password.input.value;
        if (pw.trim() && !validRoomPassword(pw)) return void (error.textContent = "방 비밀번호는 4자 이상이에요.");
        error.textContent = "";
        button.disabled = true;
        try {
          status.textContent = "연결하는 중…";
          const shared = await app.ready;
          const id = newRoomId();
          let key = null;
          let keyKept = null;
          if (pw.trim()) {
            status.textContent = "비밀번호로 잠그는 중…";
            key = await roomKeyFrom(pw, id);
            keyKept = await keyText(key);
          }
          const sharedKind = shared.info().kind;
          let session;
          // A room made while this view has no shared store lives on this device only.
          let local = sharedKind === "local" && app.limited;
          status.textContent = "방을 만드는 중…";
          try {
            session = await make(shared, id, roomName, key);
            if (sharedKind !== "local") app.limited = false;
          } catch (err) {
            if (sharedKind === "local") throw err;
            // The shared store did not take the room. Writing should still be possible, so the
            // room is made on this device, and the screens say that it is not shared.
            app.trace("create: no shared room (" + (err?.code || err?.message || err) + "), made on this device");
            shared.dropRoom?.(id);
            app.limited = true;
            local = true;
            session = await make(app.local(), id, roomName, key);
          }
          const memberId = newMemberId();
          session.commit("room", createRoomOps(session.clock, {
            kind, name: roomName, tz: localZone(), now: Date.now(), memberId, memberName: myName,
            pin: code ? await makeVerifier(code) : null, color: myPeopleColor(getSettings(app.store)) ?? 0,
          }));
          rememberRoom(app.store, { id, kind, name: roomName, memberId, local, ...(keyKept ? { key: keyKept } : {}) });
          app.store.set("last", { name: myName, pin: code });
          app.handoff = session;
          app.fresh = local ? null : id;
          close();
          app.go("r-" + id);
        } catch (err) {
          console.warn(err);
          app.trace("create failed: " + (err?.code || err?.message || err));
          button.disabled = false;
          status.textContent = "";
          error.textContent = "방을 만들지 못했어요. 잠시 뒤에 다시 해 주세요.";
        }
      }
    });
  }

  function openCode() {
    sheet("코드로 들어가기", (panel, close) => {
      const code = inputRow("code", "방 코드", { maxLength: 20, autocapitalize: "off", placeholder: "영문과 숫자 12자리" });
      const error = h("p", { class: "error", id: "form-error", role: "alert" });
      const button = h("button", { class: "btn", id: "open-code", type: "button", text: "들어가기", onclick: submit });
      panel.append(formBox(submit, code.row,
        h("p", { class: "help", text: "방 안의 설정에서 코드를 볼 수 있어요." }), error, button));

      async function submit() {
        if (button.disabled) return;
        const id = code.input.value.toLowerCase().replace(/[^a-z2-7]/g, "");
        button.disabled = true;
        let found = false;
        try {
          const channel = id.length === 12 ? await (await app.ready).openRoom(id) : null;
          found = !!channel;
          channel?.close();
        } catch (err) {
          console.warn(err);
          app.trace("code lookup failed: " + (err?.code || err?.message || err));
        }
        button.disabled = false;
        if (!found) return void (error.textContent = "그 코드의 방을 찾을 수 없어요.");
        close();
        app.go("r-" + id);
      }
    });
  }

  function openSettings() {
    const settings = getSettings(app.store);
    const recent = String(settings.recentSearchMax || 5);
    sheet("설정", (panel) => {
      // The first page holds what is changed often; the rest is one step in (the owner, 21 November:
      // "설정을 더 간편하고 좋게"), each page sliding in from the side and '‹ 설정' back (iOS 설정, the
      // Stack Panel the owner sent).
      const pages = new Map();
      const main = h("div", { class: "settings-page", data: { settingsPage: "main" } });
      const go = (id) => {
        for (const [key, el] of pages) el.hidden = key !== id;
        const now = pages.get(id);
        now.classList.remove("in", "out");
        void now.offsetWidth;
        now.classList.add(id === "main" ? "out" : "in");
        panel.scrollTop = 0;
      };
      const page = (id, title, ...children) => {
        const el = h("div", { class: "settings-page sub", data: { settingsPage: id }, hidden: true },
          h("button", { class: "settings-back", type: "button", data: { settingsBack: "" }, onclick: () => go("main") }, icon("back"), h("span", { text: "설정" })),
          h("p", { class: "settings-page-title", text: title }),
          ...children);
        pages.set(id, el);
        return el;
      };
      const link = (id, label, hint) => h("button", { class: "settings-link", type: "button", data: { settingsPart: id }, onclick: () => go(id) },
        h("span", { class: "settings-link-text" }, h("span", { class: "settings-link-label", text: label }), hint && h("span", { class: "settings-link-hint", text: hint })),
        h("span", { class: "settings-link-go", "aria-hidden": "true", text: "›" }));
      pages.set("main", main);
      // 방 보기 (the owner: "방 나열을 카드형으로 바꾸는 설정"): rows, or cards with the room's look large.
      const roomView = h("div", { class: "row" }, h("span", { class: "label", text: "방 보기" }),
        segmented([["list", "목록", "room-view-list"], ["cards", "카드", "room-view-cards"], ["board", "보드", "room-view-board"]],
          ["cards", "board"].includes(getSettings(app.store).roomView) ? getSettings(app.store).roomView : "list", (v) => {
            const was = getSettings(app.store).roomView;
            setSetting(app.store, "roomView", v);
            // Between 목록 and 카드 the rooms only change their look; 보드 lays them out anew.
            if (v === "board" || was === "board") draw();
            else for (const el of root.querySelectorAll(".rooms")) el.classList.toggle("cards", v === "cards");
          }, "roomView"));
      main.append(
        // 나의 고유 코드 first (the owner: "설정에서 잘 보이게").
        myCodeSection(app, root, (title, build) => sheet(title, build), { onChange: codeChanged }),
        displaySettings(app, { withColors: false, part: "look", aboveSize: roomView }),
        h("div", { class: "settings-links" },
          link("feel", "색 세기 · 효과음 · 진동"),
          link("find", "찾기 · 햇살 · 비서"),
          link("games", "미니게임"),
          link("gestures", "몸짓", "손가락으로 할 수 있는 것"),
          link("diag", "연결 진단", "문제가 있을 때")));
      panel.append(main,
        page("feel", "색 세기 · 효과음 · 진동", displaySettings(app, { withColors: false, part: "feel" })),
        page("find", "찾기 · 햇살 · 비서",
          h("div", { class: "section" }, h("p", { class: "section-title", text: "찾기" }),
            h("div", { class: "row" }, h("span", { class: "label", text: "최근 검색 보이기" }),
              segmented([["5", "5개", "recent-5"], ["10", "10개", "recent-10"], ["20", "20개", "recent-20"]], recent, (v) => setSetting(app.store, "recentSearchMax", Number(v)), "recentMax"))),
          // ⋮ pressed again with 찾기와 집 out (the owner, 21 November: "설정에서… 키냐 안 키냐… 처음에는 이게 안
          // 켜진 상태로"): off, it is put away; on, it goes round to the next edge.
          h("div", { class: "section" }, h("p", { class: "section-title", text: "햇살 (방 찾기와 집)" }),
            toggle("panel-cycle", "열린 채 햇살을 다시 누르면 다른 쪽으로", settings.panelCycle === true, (on) => setSetting(app.store, "panelCycle", on)),
            h("p", { class: "help small", text: "끄면 다시 눌렀을 때 닫혀요. 다른 쪽으로 옮기려면 햇살이나 창의 바를 그쪽으로 던져요." })),
          h("div", { class: "section" }, h("p", { class: "section-title", text: "비서" }),
            toggle("set-reference", "비서 (나만 보는 메모·녹음, 내 방들 잇기)", settings.reference, (on) => { setSetting(app.store, "reference", on); app.events.emit("settings"); }))),
        // 미니게임 (the owner: "그거 끄는, 없애는 기능도 홈 화면에서"): off, no game button in rooms and no invitations.
        page("games", "미니게임",
          toggle("games-on", "방에서 친구와 미니게임", settings.games !== false, (on) => setSetting(app.store, "games", on)),
          h("p", { class: "help small", text: "끄면 방 위의 게임 버튼이 사라지고 친구의 신청도 오지 않아요." })),
        page("gestures", "몸짓", gesturesPage()),
        page("diag", "연결 진단", diagnostics(app, null)));
    });
  }

  draw();
  // Another device's code typed in: this device meets that universe; whatever it brings, home shows.
  function codeChanged() {
    app.me?.restart();
    draw();
  }
  const offMe = app.events.on("me-changed", () => {
    if (alive && !root.querySelector(".scrim:not(.closing)")) draw();
  });
  // 몸짓 on home, once there are rooms to hold and throw (never over a sheet).
  const homeHint = setTimeout(() => {
    if (alive && app.store.get("rooms", []).length && !document.querySelector(".scrim:not(.closing)")) hintOnce(app, "home");
  }, 2200);
  // The first time the app opens, 나의 고유 코드 is handed over once the home has come up (the owner,
  // 21 November: "처음 이 앱을 들어왔을 때 생기는… 코드"). Tests open with ?dev and skip it. Not over a
  // window that is out (비서 holding a sound just shared from the recorder app, 햇살's window): it would
  // close it, one window at a time; it waits for the next time home comes up clear.
  const welcome = app.welcome && !myCode(app.store).shown && setTimeout(() => {
    if (!alive || document.querySelector(".scrim:not(.closing)") || document.getElementById("reference") || panelCtl?.isOpen()) return;
    openMyCodeIntro(app, root, (title, build) => sheet(title, build), { onChange: codeChanged });
  }, 450);
  const slowTimer = setTimeout(() => {
    if (!app.connecting) return;
    slow = true;
    draw();
  }, 1500);
  app.ready
    .then((transport) => transport.listRooms().then(
      (list) => {
        // 나의 고유 코드's place is not a room to show.
        others = list.filter((r) => r.kind !== "me");
        app.trace("rooms: " + others.length);
      },
      (err) => {
        console.warn(err);
        app.trace("rooms: not readable (" + (err?.code || err?.message || err) + ")");
        // Without the list the shared store is out of reach for now; say so.
        if (transport.info().kind !== "local") app.limited = true;
      }))
    .finally(() => {
      slow = false;
      if (!closeSheet || !root.querySelector(".scrim:not(.closing)")) draw();
    });

  // A window out (a sheet, 비서) only covers what it lies over: home's three round buttons stay where
  // they are (the owner, 26 November: "비서와 설정 누를 때 아이콘 3개 사라지는 거 없애 주고"; before,
  // 21 November, they stepped away). A sheet closes by its own button or a press outside it, and
  // 설정's spot pressed again is outside it. While 햇살's own window is out, only 햇살 stays above it
  // and still answers (the owner: "그 햇살창만 안 가려지게"), whatever 설정 says: that setting is only
  // what its tap does.
  const sheetOut = () => !!(document.querySelector(".scrim:not(.closing)") || document.getElementById("reference"));
  const sunOut = () => !!document.getElementById("home-panel");
  const watchWindows = new MutationObserver(() => {
    const sheet = alive && sheetOut();
    root.classList.toggle("home-window", sheet);
    root.classList.toggle("home-sun-out", alive && !sheet && sunOut());
  });
  watchWindows.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });

  return () => {
    alive = false;
    // Nothing of home stays over what comes next (the owner, 8 December: "방 들어가도 안 사라지고"): a held
    // room goes back, a planet waiting for a house sinks away, a board room's size handles go.
    holding?.cancel();
    closeHouseArc();
    sizingDone?.();
    document.querySelectorAll(".room-ghost, .tile-frame").forEach((n) => n.remove());
    clearTimeout(slowTimer);
    clearTimeout(welcome);
    clearTimeout(homeHint);
    offMe();
    closeSheet?.();
    watchWindows.disconnect();
    root.classList.remove("home-window", "home-sun-out");
  };
}
