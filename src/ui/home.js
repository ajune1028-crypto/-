// Home: two halves side by side. 일상 on the left, 창작 on the right.

import { startNote } from "../notes.js";
import { callLines, callOrder } from "./string-line.js";
import { h, icon, iconButton, mount, mountKeeping, inputRow, openSheet, formBox, toast, toggle, placeToasts } from "./dom.js";
import { openHouseArc, closeHouseArc, keptHouseArc } from "./house-arc.js";
import { openNewHouse } from "./new-house.js";
import { duplicateRoom, putIntoBoard, putRoomIntoSong, roomHistory, hiddenPhoto } from "./room-actions.js";
import { diagnostics } from "./room-shell.js";
import { homeSettings } from "./home-settings.js";
import { myThingsPage } from "./my-things.js";
import { settingsPages } from "./settings-pages.js";
import { profilesPage, asPerson, comingAs, broughtBy } from "./profile-picker.js";
import { mainProfile, profiles } from "../profiles.js";
import { rememberRoom, forgetRoom, bringBackRoom } from "../identity.js";
import { boardLayout, boardRows, moveSpot, resizeSpot, pullEdges, pullIcon, pinchSpot, inLine, fitSpot, sizeChoices, paintOrder, overlaps, tileLook, keptSpots } from "../core/home-board.js";
import { edgeSpeed, restWatch } from "../core/edge-scroll.js";
import { RoomSession } from "../sync/session.js";
import { newRoomId, newMemberId, makeVerifier, validPin, createRoomOps, readRoomRoute } from "../core/room.js";
import { SIDES, kindsOf, sideOf, kindInfo } from "./kinds.js";
import { openReference } from "./reference.js";
import { myCode, myCodeSection, openMyCodeIntro } from "./my-code.js";
import { openArrival, openWaiting } from "./my-account.js";
import { knowMe } from "../sync/know-me.js";
import { gesturesPage, hintOnce } from "./gestures.js";
import { pictureOf, doorOf, hangDoor, findNear } from "./preview-pic.js";
import { burst } from "./motion.js";
import { glide, boxesOf } from "./glide.js";
import { createEdge, outlinePoints, shapeAt } from "./tile-edge.js";
import { formOf, morphRoom } from "./room-morph.js";
import { carryMarble } from "./carry.js";
import { pillarOf, openSkySheet, skySay, endSaying, holdLine } from "./sky.js";
import { dipLine } from "./dip-line.js";
import { pillar } from "./pillar.js";
import { openRoomKnob, openAllPill, linesTo, openRoomBar, openTopBar } from "./room-bar.js";
import { roomKeyFrom, keyText, validRoomPassword } from "../core/lock.js";
import { sealedTransport } from "../sync/sealed.js";
import { getSettings, setSetting } from "../identity.js";
import { starred, toggleStar, houses, addHouse, putInHouse, housesOf, putAt, takeOutOfHouse, roomPhotos } from "../houses.js";
import { openHomePanel, lastPanelEdge, rememberPanelEdge } from "./home-panel.js";
import { houseShape, housePlan, houseColor } from "./house.js";
import { roomHouses, seatRoomHouses, welcomeHouse } from "./room-houses.js";
import { roomWindow, roomPage, roomLine, roomFaces, roomFoot, fitPages, isFitted } from "./room-window.js";
import { facesOf } from "../faces.js";
import { faceOf } from "./face.js";
import { storyView } from "./room-story.js";
import { cutter } from "./look-cutter.js";
import { dressRows } from "./room-dress.js";
import { shrinkPhoto, pictureTo, DOOR_SIDE } from "./photo.js";
import { dayWords, sayWhen } from "../core/time.js";
import { boardSpots } from "../sync/me-place.js";
import { readRooms } from "./room-reader.js";
import { LIST_BY, listGroups, rowWhen } from "../core/home-list.js";
import { lookOf, overallOf, validLook } from "../core/home-look.js";

// Whether 찾기와 집 opens at its edge or as a window of its own (its top-right button chooses).
const PANEL_MODE = "homePanelMode";
import { glowEdge, aimMarker } from "./edge-glow.js";
import { VelocityTracker, throwOf, throwMeant, throwReach } from "../core/fling.js";
import { buzz, chime, pop, ready } from "./chime.js";
import { segmented } from "./dom.js";
import { memberColor } from "../core/paint.js";
import { currentTheme, myOwnColor, onThemeChange } from "./theme.js";

const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/** The day a room says of itself, and by which rooms stand in order: when something was last made in it, not when I looked in. */
const workedAt = (room) => room.worked || room.at || 0;

// Where each half's list stands. Home is drawn again after every change, and left and come back to: its lists were
// made anew at their top each time (the owner, 5 and 12 December: "홈 화면에서 뭐 어디로 옮기거나 뭐 하고서 화면 맨 위로
// 올라가는 거 없애라").
const listAt = { daily: 0, creative: 0 };

export function showHome(app) {
  // Whatever the room left behind had open (its settings, when one goes back by the phone's own button) does not come along: home keeps
  // only windows of its own while it draws itself again.
  for (const left of app.root.querySelectorAll(":scope > .scrim")) left.remove();
  const root = app.root;
  let alive = true;
  let others = [];
  let slow = false;
  let closeSheet = null;
  // The room held right now, if any (one at a time: another finger meanwhile scrolls the list or turns
  // the planet), and the room picked (held and let go: its bar is out, pickRoom). Home is not drawn
  // again under either: drawn again, the held room's row was a new one, and the planet it had raised
  // stayed for good (the owner, 8 December: "아무것도 안 눌러도 또한 눌러도 행성이 지속돼"). What came
  // meanwhile (a change from another device) is drawn once they are done.
  let holding = null;
  let picked = null;
  // The room just let go and when: the tap a lift ends in is not a press that opens it, even when home
  // was drawn anew under the finger meanwhile (a room from another device, taken in as it was held).
  let lastLift = null;
  let drawLater = false;
  // The small words under 일상 and 창작 are for one who is new here: the third time one comes in they are gone, and the
  // row is free for what comes up there (ui/sky.js; the owner, 25 December: "2번 들어오고서는 사라지게"). 일상 and 창작
  // themselves always stay: the home in two halves is who we are.
  if (!app.cameIn) {
    app.cameIn = (Number(app.store.get("homeCame", 0)) || 0) + 1;
    app.store.set("homeCame", app.cameIn);
  }
  const isNew = app.cameIn <= 2;
  // Where the last press was: what comes into the place at the top is pulled down from there.
  let pressedAt = null;
  const notePress = (e) => { pressedAt = e.clientX; };
  root.addEventListener("pointerdown", notePress, { capture: true, passive: true });
  // A notice is said by the half one was pressing in.
  const pressedSide = () => (pressedAt != null && pressedAt > (root.querySelector(".half.creative")?.getBoundingClientRect().left ?? Infinity) ? "creative" : "daily");
  const overTop = () => {
    const r = document.getElementById("reference")?.getBoundingClientRect();
    return !!r && r.top < 140 && r.left < innerWidth / 2;
  };
  // (While 비서 lies over the top, its words would run through 비서's own name: then they stand at the bottom.)
  placeToasts((to, el, ms, about) => to === root && alive && !overTop() && skySay(root, el, ms, about?.side || pressedSide()));
  /** Said by the half the room is in, wherever the finger was last (the owner, 27 December: "오른쪽거를 창작방을 넣었는데. 완쪽에 나타나는건 좀.."). */
  const sayOf = (room, text, ms = 2600, action = null, sign = null) => toast(root, text, ms, action, { side: sideOf(room.kind), sign });
  /** …of a room and a house: the house itself stands there, its name is what is read, and what became of the room after it. */
  const sayHouse = (room, house, after, ms = 2600, action = null) => sayOf(room, [h("b", { text: house.name }), h("span", { class: "said-more", text: after })], ms, action, h("span", { class: "said-house" }, houseShape(house)));
  const drawWaiting = () => {
    if (!drawLater || holding || picked) return;
    queueMicrotask(() => { if (drawLater && !holding && !picked) draw(); });
  };
  // Fingers (or a mouse's button) down on home: what comes from elsewhere meanwhile (another device, the list of rooms)
  // waits until they are up. Drawn at once, the room one had just pressed was another one by the time the hold came: no
  // planet, and a tap that opened nothing.
  const hands = new Set();
  const handDown = (e) => { hands.add(e.pointerId); };
  const handUp = (e) => {
    // (After the tap it ends in, which still belongs to what was pressed.)
    if (hands.delete(e.pointerId) && !hands.size && drawLater) setTimeout(() => { if (!hands.size) drawWaiting(); }, 80);
  };
  root.addEventListener("pointerdown", handDown, { capture: true, passive: true });
  for (const k of ["pointerup", "pointercancel"]) window.addEventListener(k, handUp, true);
  const drawNews = () => {
    if (hands.size) drawLater = true;
    else draw();
  };
  // The line between the halves drawn up or down takes the whole house along, both sides at once (ui/pillar.js).
  const both = pillar(root, {
    lists: () => [...root.querySelectorAll(".half-scroll")],
    stands: () => {
      const line = document.getElementById("home-split");
      if (!line?.isConnected || holding || picked || root.querySelector(".home-wrap.splitting")) return null;
      const r = line.getBoundingClientRect();
      const foot = root.querySelector(".home-foot")?.getBoundingClientRect();
      return { x: r.left + r.width / 2, top: r.top, bottom: foot?.height ? Math.min(r.bottom, foot.top) : r.bottom, reach: 1.5 * remPx() };
    },
    mine: (e) => !!e.target.closest?.(".home-split, .half-view"),
    show: (far, on) => {
      const line = document.getElementById("home-split");
      if (!line) return;
      const foot = root.querySelector(".home-foot")?.getBoundingClientRect();
      if (on && !line.classList.contains("drawn")) line.style.setProperty("--end", ((foot?.height ? foot.top : innerHeight) - line.getBoundingClientRect().top).toFixed(1) + "px");
      line.style.setProperty("--far", far.toFixed(4));
      line.classList.toggle("drawn", on);
    },
  });

  // A room's row says what kind of room it is, so a whiteboard is told from a song room at a glance.
  // A long press (or a right click) brings the room's actions: 복제, 링크 복사, 화이트보드에 넣기, 목록에서 빼기.
  /** 방 보기: cards (the room's look large, as many side by side as fit) or rows. */
  // Doors with their windows unless asked otherwise; 목록 is for whoever wants the facts packed (ui/room-window.js roomLine).
  const listView = () => getSettings(app.store).roomView === "list";
  /** 방 보기 '보드': each half a board of cells where the rooms stand where I put them (core/home-board.js). */
  const boardView = () => getSettings(app.store).roomView === "board";
  // A board's cells, in rem: how wide at least, how tall a row, and between two of them (the style takes the last two
  // from here too: --row, --gap).
  const BOARD_CELL = 3.6;
  const BOARD_ROW = 4.6;
  const BOARD_GAP = 0.5;
  const SNAP = 6; // px: this near being in line with a neighbour, a room comes into line
  const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  /** How many cells across a half's board, from the width the half has now (the line between may be moved). */
  function boardCols(side) {
    const scroll = root.querySelector(`.half.${side} .half-scroll`);
    const share = Number.isFinite(getSettings(app.store).homeSplit) ? getSettings(app.store).homeSplit : 0.5;
    const width = scroll?.clientWidth ? scroll.clientWidth - 1.5 * remPx() : (root.clientWidth || innerWidth) * (side === "daily" ? share : 1 - share) - 1.5 * remPx();
    const gap = BOARD_GAP * remPx();
    return Math.max(2, Math.min(10, Math.floor((width + gap) / (BOARD_CELL * remPx() + gap))));
  }
  const savedSpots = () => boardSpots(app.store);
  function keepSpots(layout) {
    const was = savedSpots();
    const now = { ...was, ...keptSpots(layout) };
    app.store.set("homeBoard", now);
    if (JSON.stringify(was) !== JSON.stringify(now)) picked?.laid(was);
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
  /** A half's board as it stands on screen: its box, the gap, and from one column and one row to the next. */
  function boardMetrics(board) {
    const r = board.el.getBoundingClientRect();
    const gap = BOARD_GAP * remPx();
    return { r, gap, across: (r.width + gap) / board.cols, down: (BOARD_ROW + BOARD_GAP) * remPx() };
  }
  /** The same while (x, y) is over a half's board (a little past its sides, and well under its last room), else null. */
  function boardUnder(board, x, y) {
    const m = boardMetrics(board);
    const { r } = m;
    const by = 1.4 * remPx();
    return x < r.left - by || x > r.right + by || y < r.top - by || y > r.bottom + 4 * remPx() ? null : m;
  }
  /**
   * The rooms of a half's board where `layout` has them, kept, each gliding there from where it stood; none is made
   * anew, so a finger or a bar on one keeps it. `placed` runs when they stand there, before they glide.
   */
  function settleBoard(board, layout, { placed = null, ms } = {}) {
    const was = boardBoxes();
    // A room whose size gives it another form grows into that, the others glide.
    const forms = [...board.el.querySelectorAll(":scope > .room-cell")].filter((c) => layout.get(c.dataset.room) && tileLook(layout.get(c.dataset.room)) !== c.dataset.look).map((c) => [c, formOf(c)]);
    layBoard(board, layout);
    placed?.();
    for (const [c, form] of forms) {
      was.delete(c.dataset.room);
      morphRoom(c, form, { onStep: () => placed?.() });
    }
    glideBoard(was, ms);
  }
  /** Its rooms put where `layout` says, and kept there. */
  function layBoard(board, layout) {
    const layers = paintOrder(layout);
    const all = [...layout];
    for (const cell of board.el.querySelectorAll(":scope > .room-cell")) {
      const id = cell.dataset.room;
      const s = layout.get(id);
      if (s) placeCell(cell, s, { layer: layers.get(id), piled: all.some(([k, o]) => k !== id && overlaps(s, o)) });
    }
    board.el.style.setProperty("--rows", String(boardRows(layout)));
    board.layout = layout;
    keepSpots(layout);
  }
  /** Fine lines where a room on the board has come into line with others (core/home-board.js inLine); none: gone. */
  function showLines(board, lines, m) {
    const had = [...board.el.querySelectorAll(":scope > .board-line")];
    lines.forEach((l, i) => {
      const el = had[i] || board.el.appendChild(h("div", { class: "board-line", "aria-hidden": "true" }));
      const [along, over] = l.axis === "x" ? [m.across, m.down] : [m.down, m.across];
      const at = l.at * along - (l.end ? m.gap : 0) - 0.5;
      const from = l.from * over;
      const long = (l.to - l.from) * over - m.gap;
      el.dataset.axis = l.axis;
      Object.assign(el.style, l.axis === "x" ? { left: at + "px", top: from + "px", width: "", height: long + "px" } : { left: from + "px", top: at + "px", width: long + "px", height: "" });
    });
    had.slice(lines.length).forEach((el) => el.remove());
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

  const pictureFor = (room) => (["creative-draw", "creative-anim", "creative-board"].includes(room.kind) ? pictureOf(app.store, room.id) : null);
  /** The room's page as its card shows it, dressed as I like it (core/home-look.js). */
  const pageOf = (room) => {
    const s = getSettings(app.store);
    return roomWindow(room, { pic: pictureFor(room), door: doorOf(app.store, room.id)?.img || null, piano: !!s.piano, when: dayWords(workedAt(room)),
      look: lookOf(app.store.get("homeLooks", {})?.[room.id], s.homePreview) });
  };
  /** A room shows itself another way from now on: kept, and seen at once where it stands (nothing else is drawn again). */
  function setLook(id, change) {
    const all = { ...(app.store.get("homeLooks", {}) || {}) };
    const next = validLook({ ...(all[id] || {}), ...change });
    if (next) all[id] = next;
    else delete all[id];
    app.store.set("homeLooks", all);
    showPage(id);
  }
  function showPage(id) {
    const thumb = root.querySelector(`.room-cell[data-room="${CSS.escape(id)}"] .room-thumb`);
    const room = allRooms().find((r) => r.id === id);
    if (!thumb || !room) return;
    const cell = thumb.closest(".room-cell");
    thumb.replaceWith(pageOf(room));
    fitPages([cell]);
    seatRoomHouses(cell, { app });
  }
  /** Boards whose picture was kept before small pages looked at them from near: where to look is found once, one at a time. */
  async function seeNear() {
    for (const room of allRooms().filter((r) => r.kind === "creative-board" && r.preview?.map)) {
      if (!root.isConnected) return;
      if (await findNear(app.store, room.id, room.preview)) showPage(room.id);
    }
  }
  /** The photos a room has on this device, small, to hang one on its door: a board's, or those hidden in its words. */
  function photosIn(room) {
    if (room.kind === "creative-board") return (pictureOf(app.store, room.id)?.photos || []).map((url, i) => ({ id: "b" + i, url })).filter((p) => p.url);
    if ((room.kind || "daily-text") !== "daily-text") return [];
    return roomPhotos(app.store).filter((p) => p.room === room.id && p.thumb).slice(0, 12).map((p) => ({ id: p.id, url: p.thumb, day: p.day }));
  }

  /**
   * 방 꾸미기 for a room (ui/room-dress.js): the same rows from the bar over it and from 방 정보. `after` runs at every
   * change, `cut` when it is to be cut by hand (the 올가미). Returns { el, show(), stop() }.
   */
  function dressOf(room, { after = () => {}, cut }) {
    const holds = !!roomPage(room, { pic: pictureFor(room), piano: !!getSettings(app.store).piano });
    const photos = photosIn(room);
    const look = () => lookOf(app.store.get("homeLooks", {})?.[room.id], getSettings(app.store).homePreview);
    // Dressed while 미리보기 is off for all, this room is seen all the same.
    const seen = () => (overallOf(getSettings(app.store).homePreview) === "none" ? false : undefined);
    // One slider, whatever the room's size: the mark of the smallest steps back, the page of a card grows.
    const small = () => root.querySelector(`.room-cell[data-room="${CSS.escape(room.id)}"]`)?.dataset.look === "icon";
    const show = () => {
      const now = look();
      const door = doorOf(app.store, room.id);
      const what = now.off ? "mark" : now.w === "door" && door ? "door" : holds ? "page" : "mark";
      rows.show({ what, shape: now.s, much: what === "mark" ? 0 : small() ? now.b : Math.max(0, Math.min(100, (now.k - 30) / 0.7)), page: holds, door: door?.img || null, photos, hung: door?.from || null, full: now.f });
    };
    const set = (change) => {
      setLook(room.id, change);
      show();
      after();
      buzz(app, 6);
    };
    const hang = (img, from) => {
      if (!hangDoor(app.store, room.id, { img, from })) return void toast(root, "이 기기에 자리가 없어서 걸지 못했어요", 3200);
      set({ w: "door", off: seen() });
    };
    const rows = dressRows({
      mark: kindInfo(room.kind)?.icon || "lines",
      onWhat: (w) => {
        if (w === "mark") return void set({ off: true });
        if (w === "page") return void set({ w: undefined, off: seen() });
        if (w === "door") return void set({ w: "door", off: seen() });
        hang(w.url, w.id);
        // (Of a photo hidden in words this device keeps only a small picture: the photo itself comes from its room.)
        if (w.day) hiddenPhoto(app, room, w).then((data) => data && pictureTo(data, DOOR_SIDE)).then((img) => {
          if (img && doorOf(app.store, room.id)?.from === w.id && look().w === "door") hang(img, w.id);
        }).catch((err) => console.warn(err));
      },
      onShape: (s) => {
        if (s === "cut") return void cut();
        set({ s, off: seen() });
      },
      onMuch: (v) => {
        setLook(room.id, { off: v < 3 ? true : seen(), b: v, k: 30 + 0.7 * v });
        after();
      },
      onMuchDone: () => show(),
      onFull: (on) => set({ f: on || undefined, ...(on ? { k: 100 } : {}), off: seen() }),
      onFile: async (file) => {
        const photo = await shrinkPhoto(file, 90000, [DOOR_SIDE, 400, 320, 240]).catch(() => null);
        if (!photo) return void toast(root, "이 사진은 읽을 수 없어요", 3200);
        hang(photo.data, null);
      },
      onSilent: () => toast(root, "사진 고르는 창이 열리지 않았어요. Claude 앱이라면 크롬에서 열어 주세요", 4200),
    });
    show();
    return { el: rows.el, show, stop: rows.stop };
  }

  function roomRow(room, when, mine = false, spot = null) {
    const side = sideOf(room.kind);
    const packed = !spot && listView();
    const inside = mine ? housesOf(app.store, room.id) : [];
    const isStarred = mine && starred(app.store).has(room.id);
    let held = false;
    let timer = null;
    let start = null;
    const row = h("button", { class: "room-row" + (packed ? " line" : "") + (isStarred ? " starred" : ""), type: "button", data: { id: room.id, roomKind: room.kind || "daily-text" }, onclick: (e) => {
      // A tap that put the planet away (a room pressed while it waited) only does that; nor does the tap
      // a lift ends in.
      if (held || Date.now() - Number(row.dataset.quiet || 0) < 700 || (lastLift?.id === room.id && Date.now() - lastLift.at < 600)) {
        held = false;
        e.preventDefault();
        return;
      }
      app.go("r-" + room.id);
    } },
      packed ? roomLine(room, { when, short: rowWhen(workedAt(room), listBy(side).by), inside: listBy(side).by === "house" && mine ? [] : inside, starred: isStarred && listBy(side).by === "house" }) : [
        // The name at the very top (the owner: "방이름은 맨위에"); under it the room's page: its day and what it holds; on the
        // last line where it belongs at the left, whoever is in it at the right (ui/room-window.js, ui/room-houses.js).
        h("span", { class: "room-title" }, h("span", { class: "room-name" }, room.name)),
        pageOf(room), roomFoot(roomHouses(inside), roomFaces(room, facesOf(app.store)))]);
    // 별표 (the owner: "별표 표시한 방은 맨 위에"): starred rooms lead their half.
    const star = h("button", { class: "room-star", type: "button", data: { star: room.id }, "aria-pressed": String(isStarred), "aria-label": isStarred ? "별표 빼기" : "별표 (맨 위에 두기)",
      onclick: (e) => {
        e.stopPropagation();
        own(room);
        const on = toggleStar(app.store, room.id);
        buzz(app);
        draw();
        if (on) burst(root.querySelector(`.room-star[data-star="${room.id}"]`));
        sayOf(room, on ? "별표: 맨 위에 둘게요" : "별표를 뺐어요", 1600);
      } }, icon("star"));
    // Held, the room lifts and the houses come up as a small world from below (ui/house-arc.js); drawn onto a house it
    // goes in, drawn elsewhere on a board it stands there, let go where it was a small bar rises over it with what can
    // be done (pickRoom). Its details are two fingers' tap (or 마우스 왼쪽·오른쪽 together, or the right button): roomMenu.
    let lift = null;
    // A room from another device aims at its half's board too (it is put there, as one of mine).
    const aimsBoard = () => !!spot || (!mine && boardView());
    const hold = () => {
      // (While every room is sized, a room held does nothing more: its edge is what is drawn.)
      if (fingers.size > 1 || holding || both.going() || !row.isConnected || (picked?.every() && !picked.takes(cell))) return;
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
      // Picked already, it is taken as it stands: with the planet that waits, or none (이동, 크기: no planet).
      const here = picked?.takes(cell) ? picked : null;
      if (!here) picked?.done();
      const floats = !!(panelCtl?.isOpen() && panelCtl.floating);
      lift = { x: start.x, y: start.y, moved: false, over: null, ghost: null, here, dock: here ? here.lend(cell) : floats ? null : houseArc(room, start.x) };
      if (lift.dock) lift.dock.onSpin = () => { if (lift?.moved && lift.at) overAt(...lift.at); };
      lift.clear = !lift.dock?.zone(start.x, start.y);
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
      if (lift?.board) showLines(lift.board, []);
      cell.classList.remove("going");
      const dock = lift?.dock;
      lift = null;
      if (holding?.row === row) holding = null;
      if (dock && !keep) dock.close();
      drawWaiting();
    };
    /** Taken from the hand (the phone took the finger, home was left): back where it was, the planet gone. */
    const putBack = () => {
      if (!lift) return;
      const { board, went, here } = lift;
      endLift();
      if (went) settleBoard(board, board.layout);
      here?.done();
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
    const dragTo = (x, y) => {
      lift.now = [x, y];
      if (!lift.moved && Math.hypot(x - lift.x, y - lift.y) < 8) return;
      carryAt(x, y);
    };
    /** The room off its place under the finger at (x, y), and what it would go into there. */
    const carryAt = (x, y) => {
      if (!lift.moved) {
        lift.moved = true;
        // On its board the room itself goes with the finger (boardAim). Off it, over the planet and in the other views,
        // it is carried as a small glass marble (its kind's mark) with its name under it, a light passing over it now
        // and then; where it came from it stays, faint, till it is let go (the owner, 5 December: "그 옮길 때 더 좋은 ui
        // 디자인으로").
        lift.ghost = carryMarble(kindInfo(room.kind)?.icon || "lines", room.name);
        row.classList.add("carried");
      }
      lift.ghost.to(x, y);
      lift.at = [x, y];
      overAt(x, y);
      if (aimsBoard()) {
        boardAim(x, y);
        // Held at the end of the list (just above the planet, which covers the bottom), the list goes on under it,
        // so a room can be put far below (the owner, 5 December: "방을 꾹 눌러서 아래로… 그 아래다가 놓을 수 있게끔").
        lift.run ||= (() => {
          const list = row.closest(".half-scroll");
          const foot = root.querySelector(".home-foot");
          return list && runList(list, { rests: true,
            spanOf: () => {
              // (Among the houses it is for them: the list stands still.)
              if (!lift?.at || lift.over || lift.dock?.among(...lift.at)) return null;
              const r = list.getBoundingClientRect();
              const [px] = lift.at;
              if (px < r.left || px > r.right) return null;
              return { top: r.top, bottom: Math.min(r.bottom, lift.dock ? lift.dock.eaves(px) : root.classList.contains("home-arranging") ? innerHeight - 8 : foot?.getBoundingClientRect().top || r.bottom) };
            },
            moved: () => { if (lift?.at) { overAt(...lift.at); boardAim(...lift.at); } },
          });
        })();
        lift.run?.to(y, x);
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
      // A house of the planet close by, else 햇살's window (when it is out) under or beside the finger. A room low on the
      // screen has the planet rise right under its finger: no house takes it till the finger has once been clear of where
      // they stand, or has gone some way since they do (nudged there, it went into a house by itself; the owner, 26
      // December: "잘못 거기 행성에다가 뭐 잘못 넣을 수도 있고").
      const house = lift.dock?.pick(x, y) || null;
      if (!lift.clear && lift.dock) {
        if (!lift.dock.zone(x, y)) lift.clear = true;
        else if (lift.dock.stands()) {
          lift.from ||= [x, y];
          lift.clear = Math.hypot(x - lift.from[0], y - lift.from[1]) > 2.2 * remPx();
        }
      }
      if (house && !lift.clear) lift.dock.unpick();
      // (With 햇살 out at the bottom the planet stands over it: a house of its window right under the finger is the one meant.)
      const tile = panelHouseAt(x, y);
      const right = tile && inBox(tile, x, y) && !(house && inBox(house.querySelector(".dock-body"), x, y));
      if (right && house) lift.dock.unpick();
      const target = right ? tile : (lift.clear && house) || tile;
      if (target !== lift.over) {
        lift.over?.classList.remove("over");
        target?.classList.add("over");
        if (target) buzz(app, 6);
        lift.over = target;
        lift.ghost?.small(!!target);
      }
    };
    /**
     * On a board, where the room would stand if let go here: the room itself is there, as big as it is, exactly as far
     * as the finger has taken it, coming into line with its neighbours when it nearly is (the owner, 25 December:
     * "자율성이나 그런 거를 높여줘… 딱 지금은 맞춰져 있는 느낌인데"). Among the planet's houses it is for them instead. (A room
     * that is not on the board yet, from another device, shows there as a soft mark of its size.)
     */
    const boardAim = (x, y) => {
      const board = (lift.board ||= boardOfHalf(side, spot ? null : room.id));
      const me = board?.layout.get(room.id);
      const m = me && !lift.over && !lift.dock?.among(x, y) ? boardUnder(board, x, y) : null;
      if (!m) {
        lift.spotMark?.remove();
        lift.spotMark = null;
        lift.boardTo = null;
        if (board) showLines(board, []);
        if (lift.went) {
          lift.went = false;
          cell.classList.remove("going");
          placeCell(cell, me);
        }
        row.classList.add("carried");
        lift.ghost.show(true);
        return;
      }
      if (!lift.grab) {
        // Where in it the finger has it. (Not yet on the board: by the middle of its first cell.)
        lift.grab = spot ? { x: start.x - lift.grabAt.left, y: start.y - lift.grabAt.top } : { x: (m.across - m.gap) / 2, y: (m.down - m.gap) / 2 };
        lift.others = [...board.layout].filter(([id]) => id !== room.id).map(([, s]) => s);
        // No further down than a few rows under the last room (its list grows with it as it is carried on).
        lift.end = 3 + Math.max(0, ...lift.others.map((s) => s.y + s.h));
      }
      const between = (v, most) => Math.max(0, Math.min(most, v));
      const at = { ...me, x: between((x - lift.grab.x - m.r.left) / m.across, board.cols - me.w), y: between((y - lift.grab.y - m.r.top) / m.down, lift.end) };
      const to = inLine(at, lift.others, board.cols, { x: SNAP / m.across, y: SNAP / m.down });
      const was = lift.boardTo;
      lift.boardTo = to;
      if (to.lines.length > (was?.lines.length || 0)) buzz(app, 4);
      showLines(board, to.lines, m);
      board.el.style.setProperty("--rows", String(Math.max(boardRows(board.layout, to), Number(board.el.style.getPropertyValue("--rows")) || 0)));
      if (spot) {
        lift.went = true;
        placeCell(cell, { ...me, x: to.x, y: to.y });
        cell.classList.add("going");
        row.classList.remove("carried");
        lift.ghost.show(false);
        return;
      }
      lift.spotMark ||= board.el.appendChild(h("div", { class: "board-spot", "aria-hidden": "true", data: { look: tileLook(me) } }));
      for (const k of ["x", "y", "w", "h"]) lift.spotMark.style.setProperty("--" + k, String(k === "x" || k === "y" ? to[k] : me[k]));
    };
    /**
     * Let go where it was held (or the phone took the finger away): it is picked - a bar over it says what can be done,
     * and the planet stays for a tap on a house (or + for a new one).
     */
    const wait = () => {
      const { dock, here } = lift;
      endLift({ keep: true });
      if (here) return void here.back();
      if (drawLater) draw();
      pickRoom(room.id, dock);
    };
    /**
     * Let go after it was carried. In a house it is in the house; anywhere else what can be done comes out just as when it
     * is let go where it was, at the place it stands now: however little it was moved, the flow is not cut (the owner, 26
     * December: "조금이라도 약간 들었다가 옆으로 갔다가 놓으면은 뭔가 좀 끊기고").
     */
    const drop = () => {
      const { over: target, moved, boardTo: to, board, dock, here, went } = lift;
      if (!moved) return void wait();
      // (On the planet's + the planet stays: the house is built there.)
      if (target?.classList.contains("dock-new")) dock?.keep();
      const carried = lift.ghost?.shown() ? lift.ghost.box() : null;
      if (target) {
        // In through the house's door.
        lift.ghost.into((target.querySelector(".house-shape") || target).getBoundingClientRect());
        lift.ghost = null;
        endLift({ keep: !!here });
        here?.done();
        return void putRoom(room, target.dataset.house || target.dataset.dropHouse || (target.id === "house-new" ? "new" : null), { onPlanet: target.classList.contains("dock-house") });
      }
      const goOn = () => {
        if (here) here.back(true);
        else pickRoom(room.id, dock);
      };
      if (to && board && went) {
        // Let go on the board: it stands there (on others too, the last put on top); whatever it would hide glides aside.
        endLift({ keep: true });
        buzz(app, 8);
        settleBoard(board, moveSpot(board.layout, room.id, to.x, to.y, board.cols));
        return void goOn();
      }
      if (to && board) {
        endLift({ keep: true });
        const was = boardBoxes();
        if (carried) was.set(room.id, carried);
        keepSpots(moveSpot(board.layout, room.id, to.x, to.y, board.cols));
        buzz(app, 8);
        draw();
        glideBoard(was);
        return void goOn();
      }
      // Nowhere to go: the marble goes back into its room.
      if (carried) {
        lift.ghost.into((cell.querySelector(".room-thumb") || row).getBoundingClientRect());
        lift.ghost = null;
      }
      endLift({ keep: true });
      goOn();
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
      if (e.button === 0) timer = setTimeout(hold, picked?.every() && picked.takes(cell) ? 120 : 500);
    });
    row.addEventListener("pointermove", (e) => {
      const at = fingers.get(e.pointerId);
      if (at && two?.at && Math.hypot(e.clientX - at[0], e.clientY - at[1]) > 16) two.spoiled = true;
      if (lift) return void dragTo(e.clientX, e.clientY);
      const far = start && e.pointerId === start.id ? Math.hypot(e.clientX - start.x, e.clientY - start.y) : 0;
      // Picked (its bar is out), it goes with the finger at once: no second hold.
      // (While all are moved, a finger that slides at once along the list scrolls it: it takes a room when it rests on
      // it a moment, or goes sideways.)
      if (far > 5 && picked?.takes(cell) && (e.pointerType === "mouse" ? e.buttons & 1 : !picked.every())) {
        hold();
        return void (lift && dragTo(e.clientX, e.clientY));
      }
      if (far > 10) clearTimeout(timer);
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
    row.addEventListener("touchmove", (e) => {
      const t = e.touches[0];
      if (!lift && start && t && picked?.every() && picked.takes(cell) && Math.abs(t.clientX - start.x) > 6 && Math.abs(t.clientX - start.x) > 1.4 * Math.abs(t.clientY - start.y)) hold();
      if (lift || fingers.size > 1) e.preventDefault();
    }, { passive: false });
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
    const cell = h("div", { class: "room-cell", data: { room: room.id } }, row, !packed && star);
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
    for (const k of ["x", "y", "w", "h"]) {
      cell.dataset[k] = String(spot[k]);
      cell.style.setProperty("--" + k, String(spot[k]));
    }
    if (layer != null) cell.style.zIndex = String(layer);
    if (piled != null) cell.classList.toggle("piled", piled);
    if (cell.dataset.look !== look) {
      cell.classList.remove("tile-icon", "tile-tall", "tile-line", "tile-card");
      cell.classList.add("tile-" + look);
      cell.dataset.look = look;
    }
    // Its houses take the room it has now, or come together where there is none (only once it stands on home).
    fitPages([cell]);
    seatRoomHouses(cell, { app, live: true });
  }
  /**
   * Whoever changes a room's size - a finger, the line between the halves, a turned screen, larger letters - what is on it is
   * fitted to the size it has: the size itself says so. (Fitted only where some code remembered to, a low card's day stayed as long
   * as it had been and lay over its picture; the owner, 1 January: "마지막 거는 곂치는문제 발생하고… 번질적인 코드부터".)
   */
  const sizes = typeof ResizeObserver === "function" ? new ResizeObserver((list) => {
    const cells = list.map((x) => x.target).filter((c) => c.isConnected && !isFitted(c));
    if (!cells.length) return;
    fitPages(cells);
    for (const c of cells) seatRoomHouses(c, { app });
  }) : null;
  /** Every room's small houses where there is room for them now (home was drawn, or its halves changed width). */
  const seatHousesOfAll = (live = false) => {
    fitPages(root.querySelectorAll(".half .room-cell"));
    for (const box of root.querySelectorAll(".room-foot > .room-houses")) seatRoomHouses(box.closest(".room-cell"), { app, live });
  };

  /**
   * A room's own edge, drawn in my colour, and on a board what takes the finger round it (wider than the line, unseen: a
   * little past the room's shape all round, cut in three each way; its middle is the room's own). Any side or corner is
   * drawn exactly as far as the finger goes and the sides across stay (core/home-board.js); drawn to the end of the
   * list it takes the list along. asks: { parts() → the places drawn full, whole() → whether the fine line shows too,
   * wide() → whether the places reach well into the room, every() → whether all rooms have theirs out, begin() before
   * one is drawn, end(sized) after }. Returns { trace(), size(spot), now(), busy(), rest(on), pinch(scale),
   * stop(), remove() }.
   */
  const PULLS = ["tl", "t", "tr", "l", "r", "bl", "b", "br"];
  /** A room's shape as it is laid out now (its size as set, whatever it glides or shrinks by meanwhile), within its cell. */
  const boxOf = (cell) => {
    const px = (el, k) => parseFloat(getComputedStyle(el)[k]) || 0;
    const row = cell.querySelector(".room-row");
    const m = cell.morph?.box;
    if (m) return { x: m.l, y: m.t, w: m.w, h: m.h, r: Math.min(px(row, "borderTopLeftRadius") || 17, m.w / 3, m.h / 3), round: false, rem: remPx() };
    const icon = cell.dataset.look === "icon";
    const round = icon && cell.querySelector(".room-thumb").classList.contains("no-preview"); // a marble; else a small page
    const w = px(cell, "width");
    const box = { x: 0, y: 0, w, h: px(cell, "height"), r: px(row, "borderTopLeftRadius"), round, rem: remPx() };
    if (icon) {
      const d = px(cell.querySelector(".room-thumb"), "width");
      Object.assign(box, { x: (w - d) / 2, y: px(row, "paddingTop"), w: d, h: d, r: round ? d / 2 : d * 0.27 });
      // Cut out in a shape, that shape is the room: its own outline is what the line runs along.
      const piece = cell.querySelector(".room-thumb .piece");
      const cut = piece?.querySelector(".piece-rim path")?.getAttribute("d");
      if (cut) {
        // (In the middle of its square, by its own size: read from where it stands it would sway with the room.)
        const [pw, ph] = [parseFloat(piece.style.width) || d, parseFloat(piece.style.height) || d];
        const on = { x: box.x + (d - pw) / 2, y: box.y + (d - ph) / 2, w: pw, h: ph };
        box.shape = outlinePoints(cut, piece.dataset.box.split(" ").map(Number), on);
      }
    }
    return box;
  };
  /**
   * The string of the round button over a room cut in a shape is tied to its outline at x, y (px on the screen); where a house stands in
   * the way (deep in a notch) it is tied to its roof, or its foot from below: no line goes over a house.
   */
  function clearOfHouse(cell, x, y, under) {
    // (As they stand over the line: the room under them may still be settling down from the hand.)
    for (const one of (cell.querySelector(":scope > .houses-over .room-houses") || cell).querySelectorAll(".room-house:not([hidden])")) {
      const r = one.getBoundingClientRect();
      const u = ((x - r.left) / (r.width || 1)) * 100;
      if (u < 8 || u > 92) continue;
      const roof = r.top + (r.height * (15 + 0.85 * Math.abs(u - 50))) / 100;
      const foot = r.top + r.height * 0.93;
      if (under ? y < foot : y > roof) return under ? foot : roof;
    }
    return y;
  }
  function frameOf(cell, asks) {
    const id = cell.dataset.room;
    const row = cell.querySelector(".room-row");
    const side = cell.closest(".half").dataset.side;
    const scroller = cell.closest(".half-scroll");
    const onBoard = !!cell.closest(".home-board");
    const fresh = () => (board = onBoard ? boardOfHalf(side) : null);
    let board = null;
    fresh();
    let drag = null; // a side or corner being drawn
    let from = null; // two fingers on it: its spot when they came
    let pinched = null;
    const now = () => board.layout.get(id);
    const edge = createEdge();
    const grips = h("div", { class: "tile-grips" }, PULLS.map((pull) => h("span", { class: "tile-grip", role: "separator", data: { pull }, "aria-label": "크기 바꾸기 (끌어서)" })));
    // On the smallest its houses lie where the line goes (on the mark's shoulder, in the notch of a shape cut by hand). They say where
    // the room is, so they stand on the line and are never wrapped by it (the owner, 28 December: "여기에 선이감쌀때. 집이 가려짐 집까지
    // 감싸지말고. 집은 그 특별대우로 그 선위에 가게끔하고").
    const over = h("span", { class: "houses-over", "aria-hidden": "true" });
    const liftHouses = () => {
      const own = cell.dataset.look === "icon" ? row.querySelector(".room-houses") : null;
      const key = own ? own.dataset.key + "|" + [...own.children].map((c) => c.dataset.house + (c.hidden ? "-" : "")).join() : "";
      if (key === over.dataset.key) return;
      over.dataset.key = key;
      over.replaceChildren(...(own ? [own.cloneNode(true)] : []));
      cell.classList.toggle("house-over", !!own);
    };
    cell.append(edge.el, over, ...(onBoard ? [grips] : []));
    /** Its edge on the room as it is laid out now; `box`: read already (boxOf). */
    const trace = (box = boxOf(cell)) => {
      const { rem } = box;
      liftHouses();
      // The room it is about has its line in full; every other one that can be drawn too has only a quiet mark at the
      // corner it is drawn by, so that one room is seen to be chosen and not all.
      const parts = drag ? [drag.pull] : asks.parts();
      edge.el.classList.toggle("other", !asks.whole() && !drag);
      edge.el.classList.toggle("bare", !asks.whole() && !parts.length);
      edge.set(box, parts);
      // (While sizes are what is changed they reach well in; else only along the edge, so the room itself is what a finger
      // on it takes hold of. With every room's out at once, none reaches into its neighbour.)
      const out = (asks.every() ? 0.25 : 0.8) * rem;
      const third = (v) => (asks.wide() ? Math.min(2.9 * rem, Math.max(1.7 * rem, (v + 2 * out) / 3)) : out + Math.min(1.1 * rem, 0.14 * v)) + "px";
      Object.assign(grips.style, { left: box.x - out + "px", top: box.y - out + "px", width: box.w + 2 * out + "px", height: box.h + 2 * out + "px" });
      grips.style.setProperty("--a", third(box.w));
      grips.style.setProperty("--b", third(box.h));
    };
    /** Its new spot, kept: whatever it would hide glides aside. */
    const size = (to, ms) => {
      buzz(app, 8);
      fresh();
      settleBoard(board, resizeSpot(board.layout, id, to, board.cols), { placed: trace, ms });
    };
    /** While it is drawn: there at once, nothing kept yet. */
    const show = (to, m) => {
      const was = tileLook({ ...now(), ...to }) !== cell.dataset.look && formOf(cell);
      placeCell(cell, { ...now(), ...to });
      if (was) {
        // Another form of the room: it grows into it, or back, nothing of it swapped (ui/room-morph.js).
        morphRoom(cell, was, { onStep: () => trace() });
        buzz(app, 5);
      }
      board.el.style.setProperty("--rows", String(Math.max(boardRows(board.layout, to), Number(board.el.style.getPropertyValue("--rows")) || 0)));
      showLines(board, to.lines || [], m);
      trace();
    };
    /** The drawn side or corner at the finger (x, y), the list's own way under it since then counted in. */
    const pullTo = (x, y) => {
      drag.at = [x, y];
      const m = boardMetrics(board);
      const dx = x - drag.x;
      const dy = y - drag.y + (scroller?.scrollTop || 0) - drag.top;
      if (!drag.moved && Math.hypot(dx, dy) < 3) return;
      drag.moved = true;
      const { edges, was } = drag;
      let to;
      if (tileLook(was) === "icon") {
        // A marble: as far as its edge is drawn out, all round (by a corner, the arc there stays under the finger).
        const sx = edges.l ? -dx : edges.r ? dx : 0;
        const sy = edges.t ? -dy : edges.b ? dy : 0;
        const out = (edges.l || edges.r) && (edges.t || edges.b) ? (sx + sy) * 0.586 : sx + sy;
        to = pullIcon(was, edges, { x: out / m.across, y: out / m.down }, board.cols);
      } else to = pullEdges(was, edges, dx / m.across, dy / m.down, board.cols);
      if (tileLook(to) !== "icon") to = inLine(to, drag.others, board.cols, { x: SNAP / m.across, y: SNAP / m.down }, edges);
      if ((to.lines?.length || 0) > (drag.to.lines?.length || 0)) buzz(app, 4);
      drag.to = to;
      show(to, m);
    };
    const run = !onBoard || !scroller ? null : runList(scroller, {
      spanOf: () => {
        if (!drag?.moved || !(drag.edges.t || drag.edges.b)) return null;
        const r = scroller.getBoundingClientRect();
        const c = cell.getBoundingClientRect();
        const bottom = Math.min(r.bottom, root.classList.contains("home-arranging") ? innerHeight - 8 : root.querySelector(".home-foot")?.getBoundingClientRect().top || r.bottom);
        // Only as far as the room's other side stays in view.
        if (drag.at[1] > (r.top + bottom) / 2 ? c.top <= r.top + 8 : c.bottom >= bottom - 8) return null;
        return { top: r.top, bottom };
      },
      moved: () => { if (drag) pullTo(...drag.at); },
    });
    grips.addEventListener("pointerdown", (e) => {
      const grip = e.target.closest?.(".tile-grip");
      if (!grip || drag || from || (e.pointerType === "mouse" && e.button !== 0)) return;
      e.stopPropagation();
      e.preventDefault();
      try { grip.setPointerCapture(e.pointerId); } catch { /* fine */ }
      const pull = grip.dataset.pull;
      fresh();
      drag = { id: e.pointerId, pull, x: e.clientX, y: e.clientY, at: [e.clientX, e.clientY], top: scroller?.scrollTop || 0, was: { ...now() }, to: { ...now() }, moved: false,
        others: [...board.layout].filter(([k]) => k !== id).map(([, s]) => s),
        edges: { l: pull.includes("l"), r: pull.includes("r"), t: pull.includes("t"), b: pull.includes("b") } };
      asks.begin();
      trace();
    });
    grips.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      pullTo(e.clientX, e.clientY);
      run?.to(e.clientY);
    });
    const letGo = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { to, moved } = drag;
      stop();
      if (moved) size(to);
      else trace();
      asks.end(moved);
    };
    grips.addEventListener("pointerup", letGo);
    grips.addEventListener("pointercancel", letGo);
    /** Whatever is being drawn is let be (nothing kept). */
    function stop() {
      drag = null;
      run?.stop();
      if (board) showLines(board, []);
    }
    return {
      cell, trace, size, now, play: edge.play, box: () => boxOf(cell),
      busy: () => !!drag || !!from,
      /** In a hand itself: only its line stays, nothing takes a finger round it. */
      rest(on) {
        grips.hidden = !!on;
        edge.el.classList.toggle("resting", !!on);
        if (!on) {
          fresh();
          trace();
        }
      },
      /** Two fingers on it: `scale` against when they came (null: they have come; "end": they have gone, what they drew is kept). */
      pinch(scale) {
        if (scale === null) {
          stop();
          fresh();
          placeCell(cell, now());
          from = { ...now() };
          pinched = null;
        } else if (scale === "end") {
          from = null;
          if (pinched) size(pinched);
        } else {
          pinched = pinchSpot(from, scale, board.cols);
          show(pinched, boardMetrics(board));
        }
      },
      remove() {
        const mid = drag?.moved || (from && pinched);
        stop();
        from = null;
        if (mid) settleBoard(board, board.layout);
        grips.remove();
        edge.leave();
        // (Once the line has gone, they are the room's own again.)
        setTimeout(() => {
          over.remove();
          if (!cell.querySelector(":scope > .houses-over")) cell.classList.remove("house-over");
        }, 190);
      },
    };
  }

  /** A room's page, large, to be cut as I like it (ui/look-cutter.js); what is cut is on the board at once. */
  function openCutter(room, { lasso = true } = {}) {
    const own = app.store.get("homeLooks", {})?.[room.id] || {};
    const page = roomPage(room, { pic: pictureFor(room), door: own.w === "door" ? doorOf(app.store, room.id)?.img : null, piano: !!getSettings(app.store).piano });
    if (!page) return;
    const seen = overallOf(getSettings(app.store).homePreview) === "none" ? false : undefined;
    closeSheet?.();
    closeWindows("sheet");
    closeSheet = openSheet(root, "모양", (panel) => {
      panel.closest(".panel").classList.add("plain");
      const board = cutter({ page, look: own, onLook: (change) => setLook(room.id, { ...change, off: seen }), onTouch: (made) => { if (made) buzz(app, 8); } });
      panel.append(board);
      // (Asked for by its lasso: what was drawn round here before is back at once.)
      if (lasso) board.take("cut");
    });
  }

  /**
   * A room held and let go where it was is picked, and what can be done comes out as choices, each hanging where it belongs
   * (ui/room-bar.js; the owner, 26 December: "거기서 손을 떼면 그 집들이 약간 일렁이고… 어떤 한 개의 버튼이 그 방 위에 동그랗게… 맨 위에
   * 가로선, 거기에 작고 작은 타원형", "선택지를 주는 느낌, 여기 가면 이것도 가능"). One line does it: it runs round the room, the handle
   * its size is drawn by growing out of it at the corner, leaps up into the round button, and the line at the top gives the
   * tiny oval, while the houses hop up and sway (`dock`, the planet that rose when it was held).
   *   the room itself   drawn, it is carried again: to a house, or anywhere on the board
   *   its handle        its size, right away (the planet goes then)
   *   a house           a tap puts it in
   *   the round button  the planet goes and this room's own window unfolds: 이동, 크기, 꾸미기, 더보기 - for this room alone
   *   the oval          the planet goes and the plate unfolds at the very top: 이동, 크기 for every room of both boards,
   *                     whichever is touched, with one step back, off (all as it was) and done
   * In the other views a room has no place or size of its own: 별표 and 더보기, and no oval. A tap on bare ground (or, with
   * one room picked, on any room) only puts all of it away. Sets `picked`.
   */
  function pickRoom(id, dock = null) {
    picked?.done();
    ready(app);
    const cellOf = (k) => root.querySelector(`.room-cell[data-room="${CSS.escape(k)}"]`);
    const cell = cellOf(id);
    const room = allRooms().find((r) => r.id === id);
    if (!cell || !room) return void dock?.close();
    const onBoard = !!cell.closest(".home-board");
    const lists = [...root.querySelectorAll(".half-scroll")];
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let mode = null; // "move", "size" or "dress" of this room; "move" or "size" of every room
    let all = false; // every room is arranged (from the oval at the top), or only this one (from its own button)
    let here = id; // the room it is about now (while all are arranged: the one touched last)
    let gone = false;
    let pressed = false; // a press since it was picked (the click of the letting go is none)
    let spent = false; // the press now down has done its work (a pull, two fingers): its click is none
    let knob = null; // the round button over it,
    let pill = null; // the oval on the top line,
    let bar = null; // the window the first opens
    let top = null; // and the plate the second does
    let paths = null; // the lines from it to the houses, about to go,
    let lines = null; // and on their way
    let before = null; // the board as it was when all began to be arranged,
    const steps = []; // and before each step since
    const undone = []; // and what was taken back, to go forth again (the owner, 27 December: "뒤로 간 거를 또 앞으로 가게 하는 그런 버튼도")
    const frames = new Map(); // room id → its frame: the picked room's, or every room's while they are sized
    const cols = (k) => Number(cellOf(k)?.closest(".home-board")?.dataset.cols) || 3;
    const choices = (k) => sizeChoices(cols(k));

    // The corner a room is sized by, as it is seen: the lower right one, or where the planet or the screen's foot hides that,
    // the upper right (the owner, 26 December: "행성이 가려져서… 만약에 안 보이면은 오른쪽에 위에다가 그거 해줘").
    const corners = new Map();
    const readCorner = (c) => {
      const r = c.getBoundingClientRect();
      const list = c.closest(".half-scroll")?.getBoundingClientRect();
      const floor = Math.min(list?.bottom ?? innerHeight, innerHeight - 6, dock ? dock.eaves(r.right - 12) : innerHeight);
      const at = r.bottom > floor - 4 && r.top > (list?.top ?? 0) - 6 && r.top < floor - 24 ? "tr" : "br";
      const was = corners.get(c.dataset.room);
      corners.set(c.dataset.room, at);
      return was !== undefined && was !== at;
    };
    const frameFor = (k, c) => {
      const f = frameOf(c, {
        parts: () => (!onBoard || mode === "move" ? [] : [corners.get(k) || "br"]),
        whole: () => k === here,
        wide: () => mode === "size",
        every: () => all,
        begin: () => {
          letPlanetGo();
          about(k);
          look();
        },
        end: () => {
          spent = true;
          look();
        },
      });
      frames.set(k, f);
      return f;
    };
    /** From now on it is about this room (touched last, of all). While rooms are moved only that one has its edge. */
    function about(k) {
      if (here === k) return;
      const was = here;
      here = k;
      if (mode === "move") {
        frames.get(was)?.remove();
        frames.delete(was);
        const c = cellOf(k);
        if (c && !frames.has(k)) frameFor(k, c);
      }
      frames.get(was)?.trace();
      frames.get(k)?.trace();
      frames.get(k)?.play();
    }
    const shape = (to) => {
      const c = choices(here).find((x) => x.id === to);
      const f = frames.get(here);
      if (!f || !c) return;
      f.size(fitSpot(f.now(), c.w, c.h, cols(here)));
      look();
    };

    // ---- 방 꾸미기 (not in 목록, which shows no pages) ----
    // (Its pages are made when it is asked for: made at every letting go, they were most of what made it stutter.)
    let dressed = null;
    const dress = () => (dressed ||= dressOf(room, {
      // (Another shape: the line runs round it once, so it is seen what changed.)
      after: () => { const f = frames.get(id); f?.trace(); f?.play(); look(); },
      cut: () => { done(); openCutter(room); },
    }));
    const box = boxOf(cell);
    /** The room as it is seen: the smallest is its page or its marble, the rest of its cell is only its name's. */
    const seenAs = (c) => ((c.dataset.look === "icon" && c.querySelector(".room-thumb")) || c).getBoundingClientRect();

    // ---- from the round button: this room's own window ----
    function openOwn() {
      if (gone || bar) return;
      const from = knob?.box();
      const isStarred = starred(app.store).has(id);
      letPlanetGo();
      pill?.close();
      pill = null;
      bar = openRoomBar({
        name: room.name,
        when: sayWhen(workedAt(room)),
        said: !onBoard,
        pages: { dress: () => dress().el },
        shapes: onBoard ? choices(id) : null,
        onShape: shape,
        items: [
          ...(onBoard ? [
            { id: "move", name: "이동", icon: "move", mode: true, onPick: () => choose("move") },
            { id: "size", name: "크기", icon: "resize", mode: true, onPick: () => choose("size") },
          ] : [
            { id: "star", name: isStarred ? "별표 빼기" : "별표", icon: "star", onPick: () => {
              const on = toggleStar(app.store, id);
              done();
              draw();
              sayOf(room, on ? "별표: 맨 위에 둘게요" : "별표를 뺐어요", 1600);
            } },
          ]),
          ...(cell.querySelector(".room-thumb") ? [{ id: "dress", name: "꾸미기", icon: "dress", mode: true, onPick: () => choose("dress") }] : []),
          { id: "more", name: "더보기", icon: "more", onPick: () => { done(); roomMenu(room); } },
        ],
      });
      look();
      bar.unfold(from);
      knob?.close(true);
      knob = null;
      callLines(bar.el.querySelectorAll(".room-bar-item"), { from: from && { x: from.left + from.width / 2, y: from.top }, wait: calm ? 0 : 170, step: 52, pull: 4 });
      buzz(app, 6);
    }
    /** What this room's window is on: 이동 (it sways: a finger takes it at once), 크기 or 꾸미기; chosen again, none. */
    function choose(m) {
      mode = mode === m ? null : m;
      cell.dataset.mode = mode || "";
      bar.choose(mode);
      const f = frames.get(id);
      f?.trace();
      if (mode === "size") f?.play();
      if (mode === "dress") dress().show();
      look();
      buzz(app, 6);
    }

    // ---- from the oval: every room ----
    function openAll() {
      root.classList.remove("home-answer");
      if (gone || all) return;
      const from = pill?.box();
      all = true;
      before = { ...savedSpots() };
      letPlanetGo();
      knob?.close();
      knob = null;
      root.classList.add("home-topbar", "home-arranging");
      cell.classList.remove("picked");
      delete cell.dataset.mode;
      top = openTopBar(root, { shapes: choices(here), onShape: shape, onMode: arrange, onUndo: () => stepTo(steps, undone), onRedo: () => stepTo(undone, steps), onOff: off, onDone: () => done(), from });
      pill?.close(true);
      pill = null;
      arrange("move");
      callLines(top.el.querySelectorAll(".top-bar-way, .top-bar-end:enabled"), { from: from && { x: from.left + from.width / 2, y: from.top }, wait: calm ? 0 : 260, step: 52, pull: 4 });
    }
    /** What is done with every room from now on: 이동 or 크기, any of them, the one touched last having its line in full. */
    function arrange(m) {
      if (mode === m) return;
      mode = m;
      // The frames there should be: every room's to size them; only the one it is about to move them. All that is read is
      // read before anything is changed, so the whole costs one layout.
      const want = mode === "size" ? [...root.querySelectorAll(".home-board > .room-cell")] : [cellOf(here) || cell];
      const boxes = new Map(want.map((c) => [c, boxOf(c)]));
      const at = new Map(want.map((c) => [c, c.getBoundingClientRect()]));
      const seen = (c) => at.get(c).bottom > 0 && at.get(c).top < innerHeight;
      const later = want.filter((c) => !frames.has(c.dataset.room) && !seen(c));
      if (mode === "size") want.forEach(readCorner);
      root.classList.toggle("home-all-move", mode === "move");
      root.classList.toggle("home-all-size", mode === "size");
      for (const [k, f] of [...frames]) {
        if (want.includes(f.cell)) continue;
        frames.delete(k);
        f.remove();
      }
      const draw = (c) => (frames.get(c.dataset.room) || frameFor(c.dataset.room, c)).trace(boxes.get(c));
      const near = want.filter((c) => !later.includes(c));
      near.forEach(draw);
      // (Those out of sight a few at a time.)
      const rest = () => {
        if (gone || mode !== "size" || !later.length) return;
        for (const c of later.splice(0, 4)) if (c.isConnected) draw(c);
        requestAnimationFrame(rest);
      };
      if (later.length) requestAnimationFrame(rest);
      top.choose(mode);
      // Every room can be drawn larger or smaller now: the line goes round one after another, its handle growing out of it.
      const mid = at.get(cellOf(here)) || { left: innerWidth / 2, top: 0, width: 0, height: 0 };
      if (mode === "size") callOrder(near.map((c) => { const r = at.get(c); return { x: r.left, y: r.top, w: r.width, h: r.height }; }), { x: mid.left + mid.width / 2, y: mid.top + mid.height / 2 }).forEach((n, k) => frames.get(near[n].dataset.room)?.play({ wait: k * 46 }));
      look();
      buzz(app, 6);
    }
    /** The board laid as it was at `spots`: every room glides back there. */
    let laying = false;
    function layAgain(spots) {
      const was = boardBoxes();
      app.store.set("homeBoard", { ...spots });
      laying = true;
      for (const half of ["daily", "creative"]) {
        const b = boardOfHalf(half);
        if (b) layBoard(b, b.layout);
      }
      laying = false;
      glideBoard(was);
      for (const f of frames.values()) f.rest(false);
      buzz(app, 6);
    }
    /** One step back, or forth again: what is left behind goes onto the other pile. */
    function stepTo(from, onto) {
      if (!from.length) return;
      onto.push({ ...savedSpots() });
      layAgain(from.pop());
      top?.steps(steps.length, undone.length);
      look();
    }
    /** ✕: as if nothing had been moved. */
    function off() {
      if (steps.length || undone.length) layAgain(before);
      done();
    }

    /** All of it as things stand now: over the room, clear of the planet's houses; gone while the room is in a hand or out of its list's sight. */
    function look() {
      if (gone) return;
      const f = frames.get(here);
      if (onBoard && mode !== "move") for (const [k, x] of frames) if (readCorner(x.cell) && !x.busy()) frames.get(k).trace();
      if (onBoard && f && mode === "size") {
        const s = f.now();
        (top || bar)?.shape(choices(here).find((c) => Math.abs(c.w - s.w) < 0.06 && Math.abs(c.h - s.h) < 0.06)?.id || null);
      }
      if (all) return;
      const c = seenAs(cell);
      const list = cell.closest(".half-scroll")?.getBoundingClientRect();
      const hidden = !!holding || !!f?.busy() || (!!list && (c.bottom < list.top + 6 || c.top > list.bottom - 6));
      const mid = c.left + c.width / 2;
      const roofs = (reach) => (dock ? Math.min(dock.eaves(mid - reach), dock.eaves(mid), dock.eaves(mid + reach)) : innerHeight - 8);
      knob?.away(hidden);
      const lies = cell.getBoundingClientRect();
      const { shape } = f?.box() || {};
      knob?.place(c, { floor: roofs(24), tie: shape && ((x, under) => { const y = shapeAt(shape, x - lies.left, under); return y === null ? null : clearOfHouse(cell, x, y + lies.top, under); }) });
      if (!bar) return;
      bar.away(hidden);
      // (Never over the names, which stay where they are whatever comes out - the owner, 25 December: "일상창작을 언제 없애라고했어", and 1
      // January, of this very window, which had reached up over them while they stepped aside: where there is no room for it under them,
      // over the room, it is under the room.)
      bar.place(c, { floor: roofs(90), ceiling: list ? list.top : 0 });
    }
    /**
     * What hangs from the room goes with it while it still glides to its place (let go, or put on another room, which it must
     * not hide): read once on the way, 설정 stayed hanging over the room it had passed (the owner, 26 December: "거기로 붙는다").
     */
    let going = 0;
    function goAlong() {
      cancelAnimationFrame(going);
      let was = "";
      let still = 0;
      const step = () => {
        if (gone) return;
        const r = cell.getBoundingClientRect();
        const now = `${r.left} ${r.top} ${r.width} ${r.height}`;
        if (now !== was) look();
        still = now === was ? still + 1 : 0;
        was = now;
        if (still < 12) going = requestAnimationFrame(step);
      };
      step();
    }
    /**
     * The planet does not come up over the room it came for: a room low on its list is lifted, its list with it, until all of it
     * - its name too, which a small one has under it - stands clear of the roofs (the owner, 26 December: "방 이름이 묻히는
     * 문제… 잘못 고쳤다가는 막 집이 좀 같이 겹쳐 가지고"). Its button keeps its room above it. Done with, the list is let down again.
     */
    let lifted = null; // { list, was, to }
    function glideList(list, to, ms, then = () => {}) {
      const from = list.scrollTop;
      if (calm || Math.abs(to - from) < 1) {
        list.scrollTop = to;
        return void then();
      }
      const born = performance.now();
      const step = (t) => {
        if (!list.isConnected) return void then();
        const k = Math.min(1, (t - born) / ms);
        list.scrollTop = from + (to - from) * (1 - (1 - k) ** 3);
        if (k < 1) requestAnimationFrame(step);
        else then();
      };
      requestAnimationFrame(step);
    }
    function standClear() {
      const list = cell.closest(".half-scroll");
      if (!dock || !list || lifted) return;
      // (Where it will stand: it may still be gliding there.)
      const [top, left] = [cell.offsetParent.getBoundingClientRect().top + cell.offsetTop, cell.getBoundingClientRect().left];
      const roofs = Math.min(...[0, 0.25, 0.5, 0.75, 1].map((f) => dock.eaves(left + cell.offsetWidth * f)));
      const by = Math.min(top + cell.offsetHeight + 7 - roofs, top - list.getBoundingClientRect().top - 66);
      if (by < 2) return;
      const was = list.scrollTop;
      const short = was + by - (list.scrollHeight - list.clientHeight);
      if (short > 0) list.style.paddingBottom = parseFloat(getComputedStyle(list).paddingBottom) + short + 1 + "px";
      lifted = { list, was, to: was + by };
      glideList(list, lifted.to, 380);
    }
    /** Down again, unless it was scrolled by hand meanwhile. then: when it is. */
    function letDown(then) {
      if (!lifted?.list.isConnected) return void then();
      const { list, was, to } = lifted;
      const mine = Math.abs(list.scrollTop - to) < 3;
      glideList(list, mine ? was : list.scrollTop, 260, () => {
        if (mine) list.style.paddingBottom = "";
        then();
      });
    }
    /** The lowest point of the room as it is seen, under its middle. */
    function footOf(c) {
      const { shape } = frames.get(id)?.box() || {};
      const lies = cell.getBoundingClientRect();
      const y = shape && shapeAt(shape, c.left + c.width / 2 - lies.left, true);
      return y === null || y === undefined ? c.bottom : y + lies.top;
    }
    /** Every room of both boards sways once, from the top down: what 편집 is about. */
    function answer() {
      if (gone || calm) return;
      for (const c of root.querySelectorAll(".home-board > .room-cell")) c.style.setProperty("--n", String(Math.round(c.offsetTop * 0.25)));
      root.classList.add("home-answer");
      setTimeout(() => root.classList.remove("home-answer"), 1100);
    }
    function letPlanetGo() {
      clearTimeout(paths);
      lines?.stop();
      const d = dock;
      dock = null;
      if (!d) return;
      d.onClose = null;
      d.close();
    }

    // ---- two fingers, and presses elsewhere ----
    const touches = new Map();
    let pinch = null;
    const apart = () => {
      const [a, b] = [...touches.values()];
      return Math.max(24, Math.hypot(a[0] - b[0], a[1] - b[1]));
    };
    // (The plate at the top is no card: its empty part is the ground like any other.)
    const inBars = (e) => [knob, pill, bar].some((x) => x?.el.contains(e.target)) || (!!top?.el.contains(e.target) && e.target !== top.el);
    const down = (e) => {
      pressed = true;
      if (e.isPrimary) spent = false;
      if (e.pointerType !== "touch" || inBars(e)) return;
      if (e.isPrimary) touches.clear();
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (mode !== "size" || holding || touches.size !== 2) return;
      // The second finger: from here the two draw the room it is about (what the first had begun is taken back).
      frames.get(here)?.pinch(null);
      pinch = { far: apart(), began: false };
      e.stopPropagation();
      e.preventDefault();
    };
    const move = (e) => {
      if (!touches.has(e.pointerId)) return;
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (!pinch) return;
      e.stopPropagation();
      const far = apart();
      if (!pinch.began && Math.abs(far - pinch.far) < 6) return;
      if (!pinch.began) {
        pinch.began = true;
        look();
      }
      frames.get(here)?.pinch(far / pinch.far);
    };
    const up = (e) => {
      touches.delete(e.pointerId);
      if (!pinch) return;
      e.stopPropagation();
      if (touches.size > 1) return;
      pinch = null;
      spent = true;
      frames.get(here)?.pinch("end");
      look();
    };
    // Under two fingers the page neither scrolls nor zooms.
    const still = (e) => { if ((pinch || frames.get(here)?.busy()) && e.cancelable) e.preventDefault(); };
    // A tap on a room (while rooms are arranged: it is about that one now) or on bare ground never opens anything; on anything else it goes on as well.
    const click = (e) => {
      // (The planet's own presses are the planet's; the click a letting go still sends is no new press.)
      if (gone || inBars(e) || dock?.el.contains(e.target)) return;
      if (!pressed && e.detail > 0) return;
      const end = spent;
      const other = e.target.closest?.(".room-cell");
      if (end || e.target.closest?.(".half-scroll, .half-head")) {
        e.stopImmediatePropagation();
        e.preventDefault();
      }
      if (end) return;
      if (all && other) {
        about(other.dataset.room);
        look();
        return;
      }
      done();
    };
    const key = (e) => { if (e.key === "Escape") done(); };
    const on = [["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointercancel", up], ["touchmove", still], ["click", click], ["keydown", key], ["resize", () => done()]];
    for (const [type, fn] of on) window.addEventListener(type, fn, { capture: true, passive: false });
    for (const list of lists) list.addEventListener("scroll", look, { passive: true });

    function done() {
      if (gone) return;
      gone = true;
      if (picked === me) picked = null;
      for (const [type, fn] of on) window.removeEventListener(type, fn, true);
      for (const list of lists) list.removeEventListener("scroll", look);
      for (const f of frames.values()) f.remove();
      dressed?.stop();
      cell.classList.remove("picked");
      delete cell.dataset.mode;
      root.classList.remove("home-picked", "home-answer", "home-arranging", "home-all-move", "home-all-size", "home-topbar");
      for (const x of [knob, pill, bar, top]) x?.close();
      letPlanetGo();
      letDown(drawWaiting);
    }
    const me = {
      done,
      /** Whether this room goes with a finger at once: the picked one, or any while rooms are moved. */
      takes: (c) => (all ? mode === "move" && !!c.closest(".home-board") : c === cell),
      /** Every room is being arranged: a room held does nothing else. */
      every: () => all,
      /** The board was laid another way (`was`: as it had been): a step that can be taken back. */
      laid(was) {
        if (!all || laying || gone) return;
        steps.push(was);
        undone.length = 0;
        top?.steps(steps.length);
      },
      /** This one goes into a hand: all of it steps aside, and the planet that waits (if any) goes along to take it. */
      lend(c) {
        pressed = false;
        about(c.dataset.room);
        clearTimeout(paths);
        lines?.stop();
        for (const x of [knob, bar, top]) x?.away(true);
        frames.get(here)?.rest(true);
        dock?.wait(false);
        return dock;
      },
      /** Out of the hand again (`moved`: put elsewhere on the board): what can be done is there again, where it stands now. */
      back(moved = false) {
        if (gone) return;
        top?.away(false);
        dock?.wait(true);
        if (moved) frames.get(here)?.play();
        frames.get(here)?.rest(false);
        look();
        goAlong();
      },
    };
    picked = me;
    cell.classList.add("picked");
    cell.dataset.mode = "";
    root.classList.add("home-picked");
    if (onBoard) readCorner(cell);
    const frame = frameFor(id, cell);
    frame.trace(box);
    if (dock) {
      const waiting = dock;
      dock.onClose = () => {
        if (dock !== waiting) return;
        dock = null;
        done();
      };
      dock.choose((to) => putRoom(room, to, { onPlanet: true }), {
        bring: (tile, to) => flyIn(room, cell, tile, to),
        // The room itself, its edge and what hangs from it are not elsewhere: they answer while the planet waits.
        mine: (e) => inBars(e) || cell.contains(e.target),
        // Another room pressed meanwhile closes it and goes on as that room's press (held: the planet for it).
        pass: (e) => {
          const other = e.target.closest?.(".room-row");
          if (!other) return false;
          other.dataset.quiet = String(Date.now());
          return true;
        },
      });
    }
    // Each says what it is about (the owner, 26 December: "나 지금 뭔지 모르겠어. 이제 세 개가 나왔는데"). The line runs round the
    // room from its foot, meets at its top and leaps up into the button: this room. From its foot it goes on to every house,
    // which opens its roof for it: where this room can go. Then the line at the top gives, and every room answers: all.
    const round = frame.play({ pull: 7 }) || 0;
    knob = openRoomKnob({ name: room.name, onPick: openOwn, wait: round - 40 });
    if (dock) {
      const up = calm || dock.stands() ? 0 : 520; // (let go early, the planet is only now coming)
      paths = setTimeout(() => {
        if (gone || !dock) return;
        const c = seenAs(cell);
        paths = null;
        lines = linesTo({ x: c.left + c.width / 2, y: clearOfHouse(cell, c.left + c.width / 2, footOf(c), true) }, dock.doors(), { arrived: (tile) => dock?.call(tile) });
      }, Math.max(round * 0.6, up));
    }
    // (편집 is out at once - the owner, 26 December: "꾹 눌렀을 때 편집 빠르게 나오게 해 주고 애니메이션 그대로".)
    if (onBoard) pill = openAllPill(root, { onPick: openAll, wait: 40, onOut: answer });
    standClear();
    look();
    goAlong();
  }

  /** The nearest thing from el up that scrolls up and down (a half's rooms, 햇살's list…), or null. */
  function scrollerOf(el) {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const oy = getComputedStyle(n).overflowY;
      if ((oy === "auto" || oy === "scroll") && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return null;
  }

  const inBox = (el, x, y) => {
    const r = el.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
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
  function houseArc(room, from = null) {
    return openHouseArc({ from, after: 320, houses: houses(app.store), holds: new Set(housesOf(app.store, room.id).map((x) => x.id)) });
  }
  /**
   * A house pressed on the planet: the room goes to it as a small marble, over in an arc, and in under its roof, which
   * opens for it (or, taken out of one it is in, comes back out to its place). Returns when it is there; nothing with 동작
   * 줄이기 or for +.
   */
  function flyIn(room, cell, tile, to) {
    const house = houses(app.store).find((x) => x.id === to);
    if (!house || matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
    const middle = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    const [a, b] = [middle((cell.dataset.look === "icon" && cell.querySelector(".room-thumb")) || cell), middle(tile.querySelector(".house-shape"))];
    const out = (house.rooms || []).includes(room.id);
    const [from, end] = out ? [b, a] : [a, b];
    const ball = h("span", { class: "ghost-icon flying", "aria-hidden": "true" }, icon(kindInfo(room.kind)?.icon || "lines"));
    document.body.append(ball);
    tile.classList.add("open");
    buzz(app, 6);
    ready(app);
    // Thrown up a little and then down into it: the higher, the further it goes.
    const up = Math.min(from[1], end[1]) - 26 - 0.12 * Math.hypot(end[0] - from[0], end[1] - from[1]);
    const at = (t) => {
      const u = 1 - t;
      const c = [(from[0] + end[0]) / 2, 2 * up - (from[1] + end[1]) / 2];
      return [u * u * from[0] + 2 * u * t * c[0] + t * t * end[0], u * u * from[1] + 2 * u * t * c[1] + t * t * end[1]];
    };
    const size = (t) => (out ? 0.3 + 0.7 * Math.min(1, t * 2.4) : t < 0.2 ? 0.5 + 2.5 * t : t > 0.72 ? 1 - 2.4 * (t - 0.72) : 1);
    const steps = Array.from({ length: 19 }, (_, i) => { const t = i / 18; const [x, y] = at(t); return { transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${size(t).toFixed(3)})`, opacity: t > 0.9 && !out ? 1 - (t - 0.9) * 8 : 1 }; });
    return ball.animate(steps, { duration: 430, easing: "cubic-bezier(0.45, 0.1, 0.6, 0.95)", fill: "both" }).finished.catch(() => {}).then(() => {
      ball.remove();
      tile.classList.remove("open");
      // The roof comes down on it and the house gives.
      tile.querySelector(".dock-body").animate([{ transform: "none" }, { transform: "scale(1.1, 0.88)", offset: 0.3 }, { transform: "scale(0.96, 1.05)", offset: 0.65 }, { transform: "none" }], { duration: 260, easing: "ease-out" });
      return new Promise((done) => setTimeout(done, 190));
    });
  }
  /**
   * A room put into the house `to` too ("new": one is built for it first). onPlanet: it was the planet that took it, where
   * the houses it is in say so (✓, and − under the room): let go on one of those, it comes out again.
   */
  function putRoom(room, to, { onPlanet = false } = {}) {
    if (!to) return;
    if (to === "new") {
      // (From a house of 햇살's own window it is built in that window.)
      if (!onPlanet && panelCtl?.isOpen()) return void panelCtl.show({ name: "build", room: room.id });
      return void buildHouse(room);
    }
    const house = houses(app.store).find((x) => x.id === to);
    if (!house) return;
    const again = () => {
      draw();
      panelCtl?.isOpen() && panelCtl.refresh();
    };
    if ((house.rooms || []).includes(room.id)) {
      if (!onPlanet) return void sayHouse(room, house, "에 이미 있어요");
      return void takeOut(room, house, again);
    }
    putInHouse(app.store, room.id, to);
    buzz(app, 14);
    again();
    // It shines in my colour for a second where it now stands, so it is seen to have gone in, and the house comes up
    // beside its name (together with the ones there, where there is no room for it).
    shine(room.id, "put-glow", 1000);
    const cell = root.querySelector(`.room-cell[data-room="${CSS.escape(room.id)}"]`);
    if (cell) welcomeHouse(cell, to, app);
    sayHouse(room, house, "에 넣었어요", 4000, { label: "되돌리기", run: () => { takeOutOfHouse(app.store, room.id, to); again(); } });
  }
  /** A house is built for the room on the planet itself (the one kept out for it, or one that comes now), and the room goes in. */
  function buildHouse(room) {
    const planet = keptHouseArc() || houseArc(room).keep();
    openNewHouse(app, { planet, room: { name: room.name, icon: kindInfo(room.kind)?.icon || "lines" }, onBuild: (draft, tile) => {
      const made = addHouse(app.store, draft);
      const cell = root.querySelector(`.room-cell[data-room="${CSS.escape(room.id)}"]`);
      const way = cell && flyIn(room, cell, tile, made.id);
      const done = () => {
        planet.release();
        if (alive) putRoom(room, made.id);
      };
      if (way) way.then(done);
      else done();
    } });
  }
  /** A room taken out of one house, with a way back (to its place among them). */
  function takeOut(room, house, after) {
    const when = putAt(house, room.id);
    takeOutOfHouse(app.store, room.id, house.id);
    buzz(app, 8);
    pop(app, { up: false });
    after();
    sayHouse(room, house, "에서 뺐어요", 4000, { label: "되돌리기", run: () => { putInHouse(app.store, room.id, house.id, when || 1); after(); } });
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
  /**
   * The line under 일상 and 창작 holds 설정 (the owner, 26 December: "그 가로선 창작 일상 거기에 있는 그거를 내리면은 설정이 나오게끔 하자…
   * 그래서 그 설정 아이콘이 빠지는 거지"): taken anywhere along it and drawn down, 설정 comes out under the finger; its small
   * handle in the middle, the very one the open window has, opens it by a press too.
   */
  let cord = null; // home's line as it is drawn now
  /** `el` takes hold of the line: drawn down from there, 설정 comes. answers: the line gives as soon as it is touched. Returns whether the last press was a pull. */
  const takesLine = (el, answers = true) => holdLine(el, () => {
    // (It goes on from where the line is by now.)
    pressedAt = root.getBoundingClientRect().left + cord.x();
    openSettings({ drawn: true });
    return closeSheet?.line;
  }, { down: true, feel: {
    press: (x) => answers && cord.hold(x - root.getBoundingClientRect().left, 0, 4),
    slide: (x, dy) => cord.hold(x - root.getBoundingClientRect().left, Math.max(0, dy), 4),
    free: () => cord.free(),
  } });
  /** The same by a touch: 설정 comes, its tip from where the finger was. */
  function opensLine(el) {
    const wasPull = takesLine(el);
    el.addEventListener("click", (e) => {
      if (wasPull()) return;
      if (e.clientX) pressedAt = root.getBoundingClientRect().left + cord.x();
      openSettings();
    });
    return el;
  }
  /**
   * The free strip over the line, from under the names and the round buttons on, is the line's too (the owner, 27 December: "한이쯤 부터
   * 터치하거나 누르면 저거 켜지게해줘. 약간 사용성이 떨어져서"). It lies in each half's head, under what else stands there: a list's head, a
   * notice's 되돌리기 and a window that is out keep their own presses.
   */
  const lineStrip = () => opensLine(h("span", { class: "line-strip", "aria-hidden": "true" }));
  /** The line under the names: it dips in the middle, and 설정 is drawn down out of it wherever it is taken hold of (ui/dip-line.js). */
  function settingsLine() {
    cord = dipLine({ hair: true });
    const knob = h("button", { class: "home-line-knob", id: "home-settings", type: "button", "aria-label": "설정 (아래로 내리기)" });
    const line = opensLine(h("div", { class: "home-line" }, cord.el, knob));
    new ResizeObserver(() => cord.size(line.clientWidth, pillarOf(root))).observe(line);
    // (The thin line between the halves is seen a pixel further along in the dark: its tip goes with it.)
    const watched = onThemeChange(() => (line.isConnected ? cord.size(line.clientWidth, pillarOf(root)) : watched()));
    onSplit = () => cord.size(line.clientWidth, pillarOf(root));
    // To one who is new here it shows once that it gives.
    if (isNew && !app.lineShown) {
      app.lineShown = true;
      setTimeout(() => cord.pluck(9), 1300);
    }
    return line;
  }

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

  /**
   * 방 정보, from two fingers' tap or 더보기 (the owner, 8 December: "거기서 별표 체크, 거기서 방의 것도 미리 보기… UI를 간편하고
   * 좋게… AI 티 안 나게 잘, 버튼 잘해라"): the room itself first - its page, larger than on its card; pressed, one goes in -
   * then what can be done with it in one row of small glass buttons, the houses it is in, its story, and at the very end
   * taking it off the list.
   */
  function roomMenu(room) {
    // My rooms here and the ones made on my other devices (listed on home too).
    const remembered = app.store.get("rooms", []);
    const mine = [...remembered, ...others.filter((o) => !remembered.some((r) => r.id === o.id))].filter((r) => r.id !== room.id);
    const boards = mine.filter((r) => r.kind === "creative-board");
    const songRooms = room.kind === "creative-board" || room.kind === "creative-song" ? mine.filter((r) => r.kind === "creative-song") : [];
    sheet(room.name, (panel, close) => {
      panel.classList.add("room-info");
      // What it is and what happened in it above, what I can do with it in one bar at the foot that never scrolls away (the
      // owner, 25 December: "정보랑 하는 거를 보여주는 거를 딱 잘 전달할 수 있고 좋게"): as the nameplate and the hand in a room.
      const enter = () => { close(); app.go("r-" + room.id); };

      // ---- its name, the houses it is in, its star ----
      const at = h("span", { class: "info-in", "aria-hidden": "true" });
      const star = h("button", { class: "info-star", type: "button", id: "room-star", onclick: () => {
        own(room);
        toggleStar(app.store, room.id);
        buzz(app, 6);
        paintHead();
        draw();
      } }, icon("star"));
      const paintHead = () => {
        const on = starred(app.store).has(room.id);
        star.setAttribute("aria-pressed", String(on));
        star.setAttribute("aria-label", on ? "별표 빼기" : "별표 (맨 위에 두기)");
        at.replaceChildren(...housesOf(app.store, room.id).map((x) => houseShape(x)));
      };
      // (Beside the name where there is room, else under it, as on its card.)
      const name = h("div", { class: "info-name" });
      const title = panel.querySelector(".sheet-head h2");
      title.before(name, star);
      name.append(title, at);
      paintHead();

      // ---- the room as its card shows it, only larger, and dressed as it is (what I hide of it is hidden here too) ----
      const page = h("button", { class: "info-page", type: "button", id: "room-open", "aria-label": `'${room.name}' 들어가기`, onclick: enter });
      const paintPage = () => {
        page.replaceChildren(
          roomWindow(room, { pic: pictureFor(room), door: doorOf(app.store, room.id)?.img || null, piano: !!getSettings(app.store).piano, when: dayWords(workedAt(room)), look: lookOf(app.store.get("homeLooks", {})?.[room.id], "mid") }));
        fitPages([page]);
      };
      const begun = h("div", { class: "info-begun" });
      const story = h("div", { class: "room-history", id: "room-history" }, h("p", { class: "help", text: "방명록을 펴는 중…" }));
      panel.append(
        begun,
        room.local && h("p", { class: "info-note", id: "room-local", text: "이 방은 이 기기에서만 열려요. 친구는 링크로 들어올 수 없어요." }) || "",
        page,
        story,
        h("button", { class: "info-forget", type: "button", id: "room-forget", text: "목록에서 빼기", onclick: () => { const out = forgetRoom(app.store, room.id); app.keptRooms?.drop(room.id); close(); draw(); sayOf(room, "목록에서 뺐어요. 방은 그대로 있어요", 4000, out && { label: "되돌리기", run: () => { bringBackRoom(app.store, out); draw(); } }); } }));
      paintPage();
      // Its story: when it was made, who has been in, what was made together (ui/room-story.js).
      roomHistory(app, room).then((hist) => {
        const told = storyView(hist, { me: room.memberId });
        begun.replaceChildren(...[told.begun].filter(Boolean));
        story.replaceChildren(...[told.guests, told.days].filter(Boolean));
      }, (err) => { console.warn(err); story.replaceChildren(h("p", { class: "help", text: "방명록을 펴지 못했어요" })); });

      // ---- what can be done, in the hand; what one of them asks comes up right over it ----
      const asks = h("div", { class: "info-asks form", id: "room-asks" });
      const acts = h("div", { class: "info-acts" });
      const busy = (text) => { open = null; asks.replaceChildren(h("p", { class: "help", id: "room-action-busy", text })); };
      const act = (id, name, ic, run, on = null) => h("button", { class: "info-act", type: "button", id, ...(on === null ? {} : { "aria-expanded": String(on) }), onclick: run }, icon(ic), h("span", { class: "info-act-name", text: name }));
      let open = null; // which of them asks now
      let dress = null;
      const show = (what, make) => {
        dress?.stop();
        dress = null;
        open = open === what ? null : what;
        asks.replaceChildren(...(open ? [make()].flat().filter(Boolean) : []));
        paintActs();
      };
      const paintActs = () => acts.replaceChildren(...[
        act("room-dress", "꾸미기", "dress", () => show("dress", () => {
          // (What it changes is the page: it is brought into sight.)
          panel.scrollTo({ top: 0, behavior: "smooth" });
          dress = dressOf(room, { after: paintPage, cut: () => { close(); openCutter(room); } });
          return dress.el;
        }), open === "dress"),
        act("room-house", "집", "house", () => show("house", () => housesRow()), open === "house"),
        // (A room only this device can open has no link to give.)
        !room.local && act("room-copy-link", "링크", "join", () => {
          const link = app.linkFor(room.id);
          Promise.resolve().then(() => navigator.clipboard.writeText(link)).then(() => sayOf(room, "링크를 복사했어요"), () => sayOf(room, link, 8000));
          close();
        }),
        // 보내기: what this room holds, to where it can go (the owner: "홈화면에서 꾹 누르면 보내기… 뭘 보내고").
        ["daily-text", "creative-song", "creative-board"].includes(room.kind || "daily-text") && act("room-send", "보내기", "send", () => show("send", () => whereRow()), open === "send"),
        act("room-duplicate", "복제", "copy", async () => {
          busy("복제하는 중…");
          try {
            await duplicateRoom(app, room);
            close();
            sayOf(room, "복제했어요");
            draw();
          } catch (err) {
            console.warn(err);
            close();
            sayOf(room, "복제하지 못했어요", 3200);
          }
        }),
      ].filter(Boolean));
      // Where this room's things can go: a whiteboard takes words and songs as cards; a song room takes
      // a song room's clips or a whiteboard's songs in their order. Each says what will go.
      const whereRow = () => {
        const what = room.kind === "creative-board" ? "노래 카드를 순서대로" : room.kind === "creative-song" ? "클립 전부를" : "글을";
        const go = (label, dest, put) => h("button", { class: "btn quiet", type: "button", data: { sendTo: dest.id }, text: `${label}: ${dest.name}`, onclick: async () => {
          busy("보내는 중…");
          try {
            const n = await put(dest);
            close();
            sayOf(room, n ? `'${dest.name}'에 ${n}개를 보냈어요` : "보낼 것이 아직 없어요", 3200);
          } catch (err) {
            console.warn(err);
            close();
            sayOf(room, "보내지 못했어요. 두 방을 한 번씩 열었다가 다시 해 주세요.", 3600);
          }
        } });
        return [
          h("p", { class: "help", id: "send-what", text: `이 방의 ${what} 어디로 보낼까요?` }),
          ...songRooms.map((d) => go("노래 방", d, (dest) => putRoomIntoSong(app, room, dest))),
          ...boards.map((d) => go("화이트보드", d, (dest) => putIntoBoard(app, room, dest))),
          !songRooms.length && !boards.length && h("p", { class: "help", text: "보낼 수 있는 방이 아직 없어요. 창작 +에서 만들 수 있어요." }),
        ];
      };
      // Its houses: every one of mine, those it is in marked ✓; pressed, it goes in or comes out, there and then.
      const housesRow = () => {
        const row = h("div", { class: "menu-houses", id: "room-houses", role: "group", "aria-label": "이 방이 있는 집" });
        const paint = () => {
          const inside = new Set(housesOf(app.store, room.id).map((x) => x.id));
          row.replaceChildren(...houses(app.store).map((x) => h("button", { class: "menu-house" + (inside.has(x.id) ? " on" : ""), type: "button", data: { intoHouse: x.id }, "aria-pressed": String(inside.has(x.id)), "aria-label": inside.has(x.id) ? `'${x.name}'에서 빼기` : `'${x.name}'에 넣기`,
            onclick: () => {
              const goesIn = !inside.has(x.id);
              own(room);
              if (goesIn) putInHouse(app.store, room.id, x.id);
              else takeOutOfHouse(app.store, room.id, x.id);
              buzz(app, goesIn ? 12 : 8);
              paint();
              paintHead();
              draw();
              panelCtl?.isOpen() && panelCtl.refresh();
              const cell = goesIn && root.querySelector(`.room-cell[data-room="${CSS.escape(room.id)}"]`);
              if (cell) welcomeHouse(cell, x.id, app);
            } },
            h("span", { class: "menu-house-shape" }, houseShape(x), inside.has(x.id) && h("span", { class: "house-count dock-in", "aria-hidden": "true" }, icon("check"))),
            h("span", { class: "menu-house-name", text: x.name }))),
          h("button", { class: "menu-house", type: "button", id: "room-new-house", "aria-label": "새 집을 지어 넣기", onclick: () => { own(room); close(); buildHouse(room); } },
            h("span", { class: "menu-house-shape" }, housePlan()), h("span", { class: "menu-house-name", text: "새 집" })));
        };
        paint();
        return row;
      };
      paintActs();
      panel.append(h("div", { class: "info-hand", id: "room-actions" }, asks,
        h("div", { class: "info-bar" }, acts, h("button", { class: "info-enter", type: "button", id: "room-enter", onclick: enter }, "들어가기"))));
    }, { side: true });
  }

  function half(side, title, note, emptyText) {
    const stars = starred(app.store);
    // Rooms in a house stay here too, the house beside their name (the owner, 21 November: "집에 넣어
    // 놓은 방은… 그냥 똑같이 있는데 이름 옆에다가 자그만하게 그 집의 아이콘").
    const all = app.store.get("rooms", []).filter((r) => sideOf(r.kind) === side);
    const mine = all.slice().sort((a, b) => Number(stars.has(b.id)) - Number(stars.has(a.id)) || workedAt(b) - workedAt(a));
    const known = new Set(app.store.get("rooms", []).map((r) => r.id));
    const elsewhere = others.filter((r) => sideOf(r.kind) === side && !known.has(r.id));
    // Its title stays where it is; only the rooms scroll, under a fine line, fading out before they
    // reach it (the owner, 21 November: "제목과 중요한 거 있는 부분에는 영향을 안 끼치게… 제목 근처에 갈수록
    // 그라데이션으로 안 보이게… 가로선이 있게끔").
    return h("section", { class: "half field " + side, data: { side } },
      h("div", { class: "half-head" }, lineStrip(),
        h("h1", { class: "half-title", text: title }),
        listView() && all.length > 1 ? listHead(side) : h("p", { class: "half-note", text: note })),
      h("div", { class: "half-view" }, h("div", { class: "half-scroll" },
        mine.length
          ? boardView() ? boardFor(side, mine)
            : listView() ? listFor(side, mine)
              : h("div", { class: "rooms cards" }, mine.map((r) => roomRow(r, sayWhen(workedAt(r)), true)))
          : h("p", { class: "empty", text: emptyText }),
        elsewhere.length > 0 && [
          h("p", { class: "group-label", text: "다른 기기에서 만든 방" }),
          h("div", { class: "rooms" + (listView() ? " list" : " cards"), id: side === "daily" ? "others" : "others-creative" }, elsewhere.map((r) => roomRow(r, sayWhen(workedAt(r))))),
        ])),
      h("button", { class: "add", id: "add-" + side, type: "button", "aria-label": title + " 방 만들기", onclick: () => chooseKind(side) }, icon("plus")));
  }

  /** How this half's list is laid out: by day, name or house, and which way round. Each half has its own. */
  function listBy(side) {
    const v = getSettings(app.store).homeListBy?.[side];
    const by = LIST_BY[v?.by] && (v.by !== "house" || houses(app.store).length) ? v.by : "day";
    return { by, back: !!v?.back && by === v.by };
  }
  /**
   * The list's head, as a computer's has: 날짜 · 이름 · 집 under the half's name, where its small words are in the other
   * views. Pressed the rooms lie by that; pressed again the other way round. 집 is there once I have one.
   */
  function listHead(side) {
    const now = listBy(side);
    const head = h("div", { class: "list-by", role: "group", "aria-label": "보는 순서" }, ["day", "name", ...(houses(app.store).length ? ["house"] : [])].map((by) =>
      h("button", { class: "list-by-one", type: "button", data: { by }, "aria-pressed": String(now.by === by), "aria-label": LIST_BY[by] + " 순" + (now.by === by ? (now.back ? ", 거꾸로" : "") : ""), onclick: () => {
        const before = listBoxes();
        const kept = getSettings(app.store).homeListBy;
        setSetting(app.store, "homeListBy", { ...(kept && typeof kept === "object" ? kept : {}), [side]: { by, back: now.by === by && !now.back } });
        buzz(app, 6);
        draw();
        glideList(before);
      } }, LIST_BY[by], h("span", { class: "list-way" + (now.back ? " back" : ""), "aria-hidden": "true" }, icon("down")))));
    // (It stands in the line's strip: pulled down from here too, it is the line's.)
    takesLine(head, false);
    return head;
  }
  /**
   * 목록: a half's rooms as a computer lists its files (core/home-list.js), under lines that say the day as a room's page
   * does, or in my houses, which are its folders: a house pressed shuts or opens there, and its rooms hang from it on a line.
   */
  function listFor(side, rooms) {
    const { by, back } = listBy(side);
    const stars = starred(app.store);
    const mine = houses(app.store);
    const kept = getSettings(app.store).homeListShut;
    const shut = new Set(Array.isArray(kept) ? kept : []);
    const groups = listGroups(rooms.map((r) => ({ id: r.id, name: r.name, at: workedAt(r), star: stars.has(r.id), room: r })), { by, back, houses: mine });
    return h("div", { class: "rooms list", data: { by } }, groups.map((g) => {
      const closed = !!g.house && shut.has(g.house.id);
      return h("section", { class: "list-group" + (closed ? " shut" : ""), data: { group: g.key }, "aria-label": g.label || null, style: g.house ? { "--c": houseColor(g.house.color) } : {} },
        g.house ? h("button", { class: "list-house", type: "button", data: { fold: g.house.id }, "aria-expanded": String(!closed), onclick: () => {
          const before = listBoxes();
          const next = new Set(shut);
          next[closed ? "delete" : "add"](g.house.id);
          setSetting(app.store, "homeListShut", mine.map((x) => x.id).filter((id) => next.has(id)));
          buzz(app, 6);
          draw();
          glideList(before);
        } }, houseShape(g.house), h("span", { class: "list-house-name", text: g.label }), h("span", { class: "list-fold", "aria-hidden": "true" }, icon("down")))
          : (g.label || g !== groups[0]) && h("div", { class: "list-day" + (g.key === "0" ? " fresh" : "") }, g.star ? h("b", { role: "img", "aria-label": g.label }, icon("star")) : h("b", { text: g.label })),
        !closed && h("div", { class: "list-rows" }, g.rows.map((r) => roomRow(r.room, sayWhen(r.at), true))));
    }));
  }
  /** Where the list's rows and heads are on the screen now, and, laid out anew, glide from there. */
  const listParts = () => [...root.querySelectorAll(".rooms.list :is(.room-cell, .list-house, .list-day)")].map((el) => [(el.closest(".half")?.dataset.side || "") + (el.dataset.room || el.dataset.fold || el.textContent) + (el.dataset.room ? el.closest(".list-group")?.dataset.group.replace(/^[^h].*/, "") || "" : ""), el]);
  const listBoxes = () => new Map(listParts().map(([k, el]) => [k, el.getBoundingClientRect()]));
  function glideList(before) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const [k, el] of listParts()) {
      const was = before.get(k);
      const now = el.getBoundingClientRect();
      if (was && Math.abs(was.top - now.top) > 1) el.animate([{ translate: `0 ${(was.top - now.top).toFixed(1)}px` }, { translate: "0 0" }], { duration: 300, easing: "cubic-bezier(0.25, 0.9, 0.35, 1)" });
      else if (!was) el.animate([{ opacity: 0, translate: "0 -6px" }, { opacity: 1, translate: "0 0" }], { duration: 240, easing: "ease-out" });
    }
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
    return h("div", { class: "home-board", data: { side, cols: String(cols) }, style: { "--cols": String(cols), "--row": BOARD_ROW + "rem", "--gap": BOARD_GAP + "rem", "--rows": String(boardRows(layout)) } },
      rooms.map((r) => {
        const s = layout.get(r.id);
        return roomRow(r, sayWhen(workedAt(r)), true, { ...s, layer: layers.get(r.id), piled: piled(r.id, s) });
      }));
  }

  function draw() {
    if (!alive) return;
    if (holding || picked) return void (drawLater = true);
    drawLater = false;
    const serverKind = app.transport?.info().kind;
    const notice = app.limited
      ? (!app.store.available ? "다른 기기와 연결되지 않아요. 이 화면을 닫으면 여기서 만든 방은 사라져요"
        : serverKind === "firebase" ? "서버에 연결하지 못해서 방을 이 기기에만 만들었어요. 인터넷을 확인해 주세요"
        : "아직 서버가 없어서 방은 이 기기에만 있어요")
      : app.store.available ? null : "이 기기에는 방 목록이 저장되지 않아요";
    // A window that is out (설정 while 방 보기 changes, 햇살, 비서 being written in) stays where it is while home draws itself again behind
    // it: never lifted off, so it keeps its scroll and does not slide in again.
    const out = [...(panelCtl?.isOpen() ? panelCtl.nodes : []), ...root.querySelectorAll(":scope > .scrim:not(.closing), :scope > .float")];
    // The notice takes its own row above the halves, so it never lies over a button.
    mountKeeping(root, out,
      notice && h("div", { class: "notice", id: "notice", role: "status", text: notice }),
      h("div", { class: "home-wrap" + (isNew ? "" : " no-notes") },
        h("div", { class: "home", id: "home", style: splitStyle(getSettings(app.store).homeSplit) },
          half("daily", SIDES.daily.title, SIDES.daily.note, "아직 방이 없어요. 아래 +로 오늘을 같이 적을 방을 만들어 보세요."),
          half("creative", SIDES.creative.title, SIDES.creative.note, "아직 방이 없어요. 아래 +로 같이 부르고 놓을 방을 만들어 보세요.")),
        splitHandle(),
        settingsLine(),
        // 햇살 in the top right corner and 비서 beside it (the owner, 26 December: "비서를 햇살창 옆으로 두게 하자"). 설정 has no
        // button: it is in the line under the names.
        h("div", { class: "home-top" },
          // 햇살: 방 찾기와 집 (its bar's own button turns it into a window of its own and back).
          kebab(),
          getSettings(app.store).reference && iconButton("home-reference", "book", "비서 (나만 보기)", () => openRef())),
        h("div", { class: "home-foot" },
          slow && h("span", { class: "hint", id: "connecting", text: "아직 연결 중" }),
          // 녹음 and, under it, 노트 right from home: both are kept in 비서, to put into a room when wanted.
          h("div", { class: "home-quick" }, h("button", { class: "pill rec-pill", id: "home-record", type: "button", "aria-label": "녹음 (모아 두고 방으로 보내기)", onclick: () => openRef({ tab: "sounds" }) },
            icon("record")),
            h("button", { class: "pill note-pill", id: "home-note", type: "button", "aria-label": "노트 바로 쓰기 (비서에 모여요)", onclick: () => startNote(app, { quick: true }) }, icon("pen"), "노트")))));
    // (Before the lists are put back to where they were: a line of houses under a name makes its room taller.)
    seatHousesOfAll();
    sizes?.disconnect();
    for (const c of root.querySelectorAll(".half .room-cell")) sizes?.observe(c);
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
   * lies another place by then). rests: only under a finger that has come to rest there (one on its way through, however
   * slowly, does not move it: the owner, 2 January, "조금만 하면은 바로 아래로 조금 내려가가지고… 한 0.15초 정도 잠깐 이렇게 텀이
   * 있게 하자"). Returns { to(y, x), stop() }.
   */
  function runList(list, { spanOf, moved, rests = false }) {
    const rest = rests ? restWatch() : null;
    let y = null;
    let since = 0;
    let last = 0;
    let owed = 0;
    let raf = 0;
    const step = (now) => {
      raf = 0;
      const span = y == null ? null : spanOf();
      // (A finger only passing through the end does not move it: it runs once the finger has been there a moment.)
      const wait = rests ? 0 : 140;
      const held = since ? now - since - wait : -wait;
      if (rest && span && edgeSpeed(y, span) && !rest.still(now)) {
        since = last = owed = 0;
        raf = requestAnimationFrame(step);
        return;
      }
      const v = span ? edgeSpeed(y, span, { since: Math.max(0, held) }) : 0;
      if (!v) {
        since = last = owed = 0;
        return;
      }
      since ||= now;
      if (held < 0) {
        raf = requestAnimationFrame(step);
        return;
      }
      owed += (v * (last ? Math.min(50, now - last) : 16)) / 1000;
      last = now;
      const px = Math.trunc(owed);
      owed -= px;
      const was = list.scrollTop;
      if (px) list.scrollTop += px;
      if (list.scrollTop !== was) moved();
      raf = requestAnimationFrame(step);
    };
    return {
      to(at, x = 0) {
        y = at;
        rest?.at(x, at, performance.now());
        raf ||= requestAnimationFrame(step);
      },
      stop() {
        y = null;
        cancelAnimationFrame(raf);
        raf = 0;
      },
    };
  }

  /** How wide 일상 is against 창작 (a share of the width, 0.5 = halves). What is about both hangs on the line between them (--pillar). */
  let onSplit = () => {}; // the line under the names dips where the halves meet
  function splitStyle(share) {
    const a = Number.isFinite(share) ? Math.min(0.75, Math.max(0.25, share)) : 0.5;
    root.style.setProperty("--pillar", (a * 100).toFixed(2) + "%");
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
    const grip = h("div", { class: "home-split", id: "home-split", role: "separator", "aria-orientation": "vertical", "aria-label": "일상·창작 사이 (쓸면 둘이 같이, 꾹 누르면 너비)" },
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
      const watch = new ResizeObserver(() => {
        if (!grip.isConnected) return void watch.disconnect();
        fitTitle();
        seatHousesOfAll();
      });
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
        if (hold !== h0 || both.going()) return;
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
      onSplit();
      place(share);
      knobAt(e.clientY);
      fitTitle();
      seatHousesOfAll(true);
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
    // At the top (ui/sky.js), from where it was called, in one half when it is about that half alone, in the names' own
    // place when it has small words of its own (note); a room's details are the drawer at the side.
    closeSheet = opts?.side ? openSheet(root, title, build, opts) : openSkySheet(root, title, build, { from: pressedAt, side: opts?.half || null, note: opts?.note, drawn: opts?.drawn });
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
    sheet("새 방", (panel, close) => {
      panel.append(h("div", { class: "kinds" }, kindsOf(side).map((k) =>
        h("button", { class: "kind", type: "button", data: { kind: k.kind }, disabled: !k.mount, onclick: () => { close(); roomForm(k); } },
          h("span", { class: "kind-icon" }, icon(k.icon)),
          h("span", { class: "kind-name" }, k.name, h("span", { class: "kind-note", text: k.note })),
          !k.mount && h("span", { class: "soon", text: "준비 중" })))));
      // One of these: the line that comes down goes round each as it passes it (ui/sky.js), as with 설정's.
      return { wake: [...panel.querySelectorAll(".kind:enabled .kind-icon")] };
    }, { half: side, note: madeIn(side) });
  }
  const madeIn = (side) => (side === "daily" ? "일상" : "창작") + "에 만들어요";

  function roomForm({ kind, name: kindName, side }) {
    sheet("새 " + kindName + " 방", (panel, close) => {
      const last = app.store.get("last", {});
      const room = inputRow("room-name", "방 이름", { maxLength: 30, placeholder: "예: 우리 둘" });
      const as = comingAs({ app, inputId: "my-name", words: "이 방의 나", given: last.name || "" });
      const pin = inputRow("my-pin", "개인 식별 코드 (숫자 5자리, 안 정해도 돼요)", { maxLength: 5, inputMode: "numeric", value: last.pin || "" });
      // 방 비밀번호 (the owner, 21 November: "들어갈 때 비밀번호도 정할 수 있게"): a real lock (core/lock.js).
      const password = inputRow("room-password", "방 비밀번호 (안 정해도 돼요)", { type: "password", maxLength: 64, autocomplete: "new-password", placeholder: "4자 이상" });
      const error = h("p", { class: "error", id: "form-error", role: "alert" });
      const status = h("p", { class: "help", id: "form-status", role: "status" });
      const button = h("button", { class: "btn", id: "create-room", type: "button", text: "방 만들기", onclick: submit });
      panel.append(formBox(submit, room.row, as.el, pin.row,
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
        const code = pin.input.value.trim();
        if (!roomName) return void (error.textContent = "방 이름을 적어 주세요.");
        if (!as.now().name) return void (error.textContent = "내 별명을 적어 주세요.");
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
          const me = as.take();
          session.commit("room", createRoomOps(session.clock, {
            kind, name: roomName, tz: localZone(), now: Date.now(), memberId, memberName: me.name,
            pin: code ? await makeVerifier(code) : null, color: { ...(myOwnColor(getSettings(app.store), me.color) || { color: 0 }), own: true }, more: broughtBy(me),
          }));
          rememberRoom(app.store, { id, kind, name: roomName, memberId, local, made: Date.now(), ...(keyKept ? { key: keyKept } : {}) });
          app.store.set("last", { name: me.name, pin: code });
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
    }, { note: madeIn(side) });
  }

  /** 코드로 들어가기, a page of 설정 (the owner, 10 and 25 December: "코드로 들어가기를 설정 같은 그곳에 넣어 주고"). */
  /** Into a friend's room by its code, or by a whole link pasted in: what went wrong, or null. */
  async function enterByCode(text) {
    const pasted = readRoomRoute(/#(r-[a-z2-7-]+)/i.exec(text)?.[1]?.toLowerCase());
    const id = pasted?.room || text.toLowerCase().replace(/[^a-z2-7]/g, "");
    let found = false;
    try {
      const channel = id.length === 12 ? await (await app.ready).openRoom(id) : null;
      found = !!channel;
      channel?.close();
    } catch (err) {
      console.warn(err);
      app.trace("code lookup failed: " + (err?.code || err?.message || err));
    }
    if (!found) return "그 코드의 방을 찾을 수 없어요.";
    closeSheet?.();
    // (Its guest book says how one came in.)
    app.cameBy = pasted ? "link" : "code";
    app.go("r-" + id);
    return null;
  }

  function openSettings({ drawn = false } = {}) {
    sheet("설정", (panel) => homeSettings(app, panel, {
        redraw: draw,
        codeSection: myCodeSection(app, root, (title, build) => sheet(title, build), { onChange: codeChanged }),
        enter: enterByCode,
        pages: { face: (onChange) => profilesPage({ app, onChange }), gestures: gesturesPage, mine: () => myThingsPage(app) },
      }), { drawn });
  }

  draw();
  seeNear().catch((err) => console.warn(err));
  // Another device's code typed in: this device meets that universe; whatever it brings, home shows.
  async function codeChanged() {
    // (The account holds the new code from now on, not from the next time the app opens.)
    if (app.account?.who) await knowMe({ store: app.store, transport: app.transport });
    app.me?.restart();
    draw();
  }
  // Back from Google: what came of it is told where it can be seen (ui/my-account.js).
  const arrived = () => { if (alive && app.arrival && app.arrival.kind !== "linked") openArrival(app, (title, build) => sheet(title, build), { page: () => myThingsPage(app), onChange: draw }); };
  const offArrival = app.events.on("arrival", arrived);
  arrived();
  // What somebody changed in my home with my code alone: asked as soon as nothing else is out (core/held.js).
  const askWaiting = () => {
    if (!alive || !app.me?.waiting().length || app.askedOf === app.me.waiting().at(-1).id) return;
    if (document.querySelector(".scrim:not(.closing)") || document.getElementById("reference") || panelCtl?.isOpen()) return;
    openWaiting(app, (title, build) => sheet(title, build), { onChange: draw });
  };
  const offWaiting = app.events.on("me-waiting", () => setTimeout(askWaiting, 300));
  const offAsk = app.events.on("me-ask", () => openWaiting(app, (title, build) => sheet(title, build), { onChange: draw }));
  setTimeout(askWaiting, 900);
  // A room I opened on another device is read quietly here too, so it shows what is in it, and is found by its words.
  const reader = readRooms(app, { onRoom: (id) => { if (alive) showPage(id); }, onDone: () => { if (alive && !root.querySelector(".scrim:not(.closing)")) drawNews(); } });
  const offMe = app.events.on("me-changed", () => {
    reader.look();
    if (alive && !root.querySelector(".scrim:not(.closing)")) drawNews();
  });
  // 몸짓 on home, once there are rooms to hold and throw (never over a sheet).
  const homeHint = setTimeout(() => {
    if (alive && app.store.get("rooms", []).length && !document.querySelector(".scrim:not(.closing)")) hintOnce(app, "home");
  }, 2200);
  // The first time the app opens, 나의 고유 코드 is handed over once the home has come up (the owner,
  // 21 November: "처음 이 앱을 들어왔을 때 생기는… 코드"). Tests open with ?dev and skip it. Not over a
  // window that is out (비서 holding a sound just shared from the recorder app, 햇살's window): it would
  // close it, one window at a time; it waits for the next time home comes up clear.
  const welcome = app.welcome && !myCode(app.store).shown && setTimeout(async () => {
    // Someone the page knows may have a home already: no new code is handed over before that is told (sync/know-me.js).
    await app.known;
    if (myCode(app.store).shown || app.arrival) return;
    if (!alive || document.querySelector(".scrim:not(.closing)") || document.getElementById("reference") || panelCtl?.isOpen()) return;
    openMyCodeIntro(app, root, (title, build) => sheet(title, build), { onChange: codeChanged });
  }, 450);
  const slowTimer = setTimeout(() => {
    if (!app.connecting) return;
    slow = true;
    drawNews();
  }, 1500);
  app.ready
    .then((transport) => transport.listRooms().then(
      (list) => {
        // 나의 고유 코드's place is not a room to show.
        others = list.filter((r) => r.kind !== "me" && r.kind !== "note");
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
      if (!closeSheet || !root.querySelector(".scrim:not(.closing)")) drawNews();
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
    // room goes back, a planet waiting for a house sinks away, a picked room's bar goes.
    holding?.cancel();
    picked?.done();
    closeHouseArc();
    document.querySelectorAll(".room-ghost, .room-bar").forEach((n) => n.remove());
    clearTimeout(slowTimer);
    clearTimeout(welcome);
    clearTimeout(homeHint);
    offMe();
    reader.stop();
    both.off();
    offArrival();
    offWaiting();
    offAsk();
    closeSheet?.();
    // (And nothing stays in its place at the top.)
    placeToasts(null);
    endSaying(root);
    root.removeEventListener("pointerdown", notePress, { capture: true });
    root.removeEventListener("pointerdown", handDown, { capture: true });
    for (const k of ["pointerup", "pointercancel"]) window.removeEventListener(k, handUp, true);
    root.querySelectorAll(".sky").forEach((n) => n.remove());
    root.style.removeProperty("--pillar");
    root.classList.remove("sky-open", "sky-saying");
    delete root.dataset.skySide;
    delete root.dataset.skyOver;
    delete root.dataset.saying;
    watchWindows.disconnect();
    root.classList.remove("home-window", "home-sun-out");
  };
}
