// The whiteboard room: a big surface for cards, and 잇기 lines that set the
// order song cards play in.
//
// Big modes sit on top: 전체 (everything), 이동 (only move), 잇기 (tap cards one
// after another to chain them 1, 2, 3…; tap a line's number to remove it), 노래
// (song cards: as long as their songs; two fingers sideways stretch them in time,
// up and down zoom). Each mode's own tools stand as small icons on the right:
// 내 노래 slides in from the right with the clips of my song rooms; 소리 넣기
// records or imports straight onto the board; a chosen song card can be cut
// where it is tapped, muted, note-edited and copied; 잇기 keeps orders in slots
// 1, 2, 3… to switch between. ▶ plays the song cards in order: chains where their
// first card stands, other cards from the leftmost. 올가미 (its own mode, next to 노래):
// a loop drawn round some cards stays on the board; its ▶ plays only the cards inside,
// a drag inside it moves it with its cards, its chip drags just the loop, ✕ takes it
// off, and it closes itself the shortest way when the end does not reach the start.

import { keepFile } from "./save-file.js";
import { h, icon, iconButton, setIcon, setChildren, segmented, runAcross, openSheet, toast, closeOnOutside, flashHint, mount } from "./dom.js";
import { roomHand, toolsIn } from "./room-hand.js";
import { boardPieces, slideModes } from "./board-pieces.js";
import { watchFingers, watchFingerTaps, toggleBare, touchesOn } from "./fingers.js";
import { currentTheme, onThemeChange } from "./theme.js";
import { Plane } from "./plane.js";
import { voiceView, voicesRescaled, voicesMoved } from "./voice-view.js";
import { openNoteEditor } from "./note-editor.js";
import { timeText, wavePath, arrivalLine, NO_ORIGINAL, PUT_AGAIN, SOON } from "./song-view.js";
import { sayInside, wearColor, playButton as cardPlay, lengthLabel, sayBeside, showPlaying, showReading, endPlaying, onItsTime, timeAt, placeIn, FIRST_MS, ALONE_WAIT_MS } from "./playing.js";
import { lengthText } from "../core/voice-shape.js";
import { Originals } from "./originals.js";
import { SPEEDS } from "./song-room.js";
import { KEEP_RATE, soundPickers, waysIn, pickerHelp, micRefused } from "./sound-in.js";
import { photoFile } from "./photo.js";
import { isFilm, takeFilm, sendFilm, filmUrl, filmBlob, filmDoing, filmWords, onFilms } from "./films.js";
import { filmView, filmWide, quietFilms } from "./film.js";
import { filmOf as filmFields } from "../core/film.js";
import { pulled, spun, evenTurn, clickTurn, boxTurned, lineUp, cutPulled, cutMoved, isWhole, shownOf, WHOLE } from "../core/hold.js";
import { watchPickers } from "./picker-watch.js";
import { memberColor, personColor, INK, contrast, PALETTE } from "../core/paint.js";
import { UndoStack } from "../core/undo.js";
import { josa, particle } from "../core/josa.js";
import { Clock } from "../core/crdt.js";
import { SongDoc, MAX_TAKE_MS, CLIP_SPEEDS, packMs, noteInSeconds, lostAmong } from "../core/song.js";
import {
  addItemOps, setItemOps, removeItemOps, linkOps, joinOps, betweenOps, unlinkOps, invertBoardOps, playOrder, cardsSong,
  cardFromClip, clipFromCard, cardFromSound, songCardData, splitCardOps, saveSlotOps, useSlotOps, songWidth, keepOf, keptFields, slotStands, layCards, withOps,
  lassoOps, moveLassoOps, removeLassoOps, lassoOrder, orderColor, MAX_PHOTO_CHARS, photoTall, stackOps, itemsInLoop, insideLoop,
  tintLassoOps, redrawLassoOps, rowLayout, boxLoop, strokesInLoop, loopTakes, loopMeets, cornersOf, cardBox, ORDER_COLORS, PASTEL_COLORS, photoFramed, foundCardNotesOps,
} from "../core/board.js";
import { wayBetween, wayAt, wayPath, wayUntil, measured, standOn, partedAt, straightBetween } from "../core/way.js";
import { drawTie } from "./tie-hand.js";
import { grainColour } from "./voice-sand.js";
import { bead, wearBead, fillBead } from "./bead.js";
import { INK_COLORS, strokeOps, eraseOps, invertInkOps, moveStrokesOps, recolorStrokesOps, pullStrokesOps, drawingAt, strokeBox, boxAround, widthOf as lineWidth, GROWN_MAX } from "../core/ink.js";
import { sizeFrame, twoNow } from "./size-frame.js";
import { InkLayer, inkColor, penFrom, drawInkTools, watchPick, pickingNow } from "./ink.js";
import { releasePieces } from "./ink-pieces.js";
import { LiveInk } from "./live-ink.js";
import { liveHolds, friendFrame } from "./live-hold.js";
import { giveOver, giveDrop, giveOff } from "./give.js";
import { openColorWheel } from "./color-wheel.js";
import { clipboardItem, copyItem, newestOf } from "../clipboard.js";
import { solfege } from "../audio/notes.js";
import { audioContext, SongPlayer } from "../audio/engine.js";
import { encodeWav } from "../audio/wav.js";
import { resample, louder } from "../audio/dsp.js";
import { keepTake, takeWhere } from "./keep-take.js";
import { soundTitle } from "./names.js";
import { buzz as buzzOnce } from "./chime.js";
import { shareTake, takeSound, holdSound, holdFile, takeFile, holdOpen } from "./share-take.js";
import { Stalls, STALL_MS, arrival } from "../core/files.js";
import { openJoinWindow } from "./join-window.js";
import { reachableRooms, putCardsIntoSong } from "./room-actions.js";
import { bufferFromSamples, decodeAudioFile } from "../audio/decode.js";
import { soundShape } from "../audio/analyze.js";
import { NoteFinder, findingWords } from "./find-notes.js";
import { MicRecorder, micSupport } from "../audio/recorder.js";
import { toBase64, fromBase64 } from "../audio/peaks.js";
import { newBlobId } from "../sync/blobs.js";
import { RoomSession } from "../sync/session.js";
import { getSettings, setSetting, roomEntry, songModeOf } from "../identity.js";

const SVG = "http://www.w3.org/2000/svg";
// Far out to see a big board whole, near in to draw small (the owner: "축소를 완전 많이").
const MIN_ZOOM = 0.04;
const MAX_ZOOM = 5;
const SLOTS_SHOWN = 5;
// As in the song room: holding a card this long lifts it (a quicker swipe moves the board).
const HOLD_MS = 380;
const SLOP_PX = 6;
const RIM = 1.5; // px: a photo's own line, round the picture (theme.css .card.photo)
const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
const LINE_STYLES = { rainbow: "무지개", pastel: "파스텔", mine: "내 색", own: "고른 색" };
const isHex = (c) => /^#[0-9a-f]{6}$/i.test(c || "");
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function mountBoardRoom(body, app, session, frame) {
  const board = session.doc("board");
  const root = app.root;
  const undo = new UndoStack(100, 0);
  const mic = micSupport();
  let zoom = 1;
  let panX = 24;
  let panY = 24;
  let sx = 1; // 노래: song cards (and where cards stand) stretched sideways in time; 1 in every other mode
  let cursor = null; // { id, ms }: where the chosen song card was tapped again (its position line)
  let mode = "all";
  let selected = null;
  const photoShown = new Map(); // a photo card's full picture: file key → { url, blob }, or "reading"
  let writer = null; // words being written in place: { id, ta, el, fresh, before, made, timer, stop }
  let boardInk = null; // 그리기: the drawings' layer (made once the board is in place)
  let inkQueued = false;
  let linkFrom = null;
  let tying = "next"; // 잇기's two lines: next (차례, a curve: one after the other) or with (같이, a straight thick one: both at once)
  let cutting = false; // 분할: the next tap on a song card cuts it there
  // 함께: more than one thing in hand, or a drawing by itself ({ cards, strokes: sets of ids, adding: a tap takes one more
  // in or lets it go }). While there is one, no card is `selected`.
  let picked = null;
  let lastSong = null; // 늘이기 and 줄이기 mean the song that was in hand last
  const lassoing = () => mode === "lasso"; // 올가미 (its own mode): one finger draws loops
  let soloLasso = null; // the loop whose cards are playing
  const repeating = new Set(); // loops whose ▶ goes round again (반복; this device)
  // What a loop's actions take (the owner: "곡, 텍스트, 그림, 전체"): "all", "song", "note" (글) or
  // "draw" (그림: drawings and photos); this device, 전체 at first.
  const loopKinds = new Map();
  let focusLoop = null; // the loop last used: in 노래 only its part is played and worked on
  let focusOff = false; // 노래's 올가미 부분만 turned off
  let loopDrag = null; // a loop in hand with what it holds: { id, dx, dy } on the board
  let drawingLoop = false; // a new one is being drawn
  let player = null;
  let playing = null; // the card sounding now
  let solo = null; // a card played alone (▶ 듣기)
  let starting = null; // pressed, and its first recording is being read: { id (the card), solo, loop }
  let readied = null; // the chosen card whose recording was asked for
  let menu = null; // the chosen card's tools, in the bar at the foot
  let frameReq = 0;
  let busy = null;
  let editor = null;
  let closeExtra = null; // this screen's open drawer, menu or sheet
  let alive = true;

  body.classList.add("board-body");
  const lines = document.createElementNS(SVG, "svg");
  lines.setAttribute("class", "board-lines");
  // Over them, in a small picture of its own (it is drawn again at every moment, and the rest of the board is not): the one the sand runs along.
  const flowing = h("canvas", { class: "board-flow", hidden: true, "aria-hidden": "true" });
  // What stands on them, over the cards: their beads.
  const beadsOver = h("div", { class: "board-beads", onpointerdown: (e) => {
    const line = mode === "link" && !readOnly() && e.target.closest(".badge")?.dataset.link;
    if (!line) return;
    e.stopPropagation();
    apply(unlinkOps(session.clock, board, line));
  } });
  // 올가미 loops lie under the cards (the cards inside stay tappable).
  const loops = document.createElementNS(SVG, "svg");
  loops.setAttribute("class", "board-loops");
  const loopGroup = document.createElementNS(SVG, "g");
  loops.append(loopGroup);
  // The cards, the lines and the loops are painted on one picture that moves as a whole (ui/plane.js).
  const things = h("div", { class: "board-things" }, loops, lines, flowing, beadsOver);
  const content = h("div", { class: "board-content", id: "board-content" });
  const plane = new Plane(content, things, { rested: () => voicesRescaled(things), moved: voicesMoved, laid: () => layOver() });
  const surface = h("div", { class: "board", id: "board" }, content);
  // A pen or a long press on the board never starts a text selection or the phone's menu
  // (they broke strokes on an iPad); the words being written keep theirs.
  const ownText = (t) => !!t?.closest?.("textarea, input, [contenteditable='true']");
  surface.addEventListener("selectstart", (e) => { if (!ownText(e.target)) e.preventDefault(); });
  surface.addEventListener("contextmenu", (e) => { if (!ownText(e.target)) e.preventDefault(); });
  const rail = h("div", { class: "board-rail", id: "board-rail" });
  const hint = h("p", { class: "board-hint", id: "board-hint" });
  const status = h("p", { class: "board-status", id: "board-status", role: "status", hidden: true });
  // 올가미: what it holds, in one line at the foot of the board (its tools stand with the mode's).
  const loopBar = h("div", { class: "loop-bar", id: "loop-bar", role: "group", "aria-label": "올가미에 담긴 것", hidden: true });
  body.append(surface, rail, status);

  const { inputs: pickers, stop: stopPickers } = soundPickers("board", {
    onFile: (file) => { closeExtra?.(); importFile(file); },
    onSilent: () => { if (alive) { closeExtra?.(); pickerHelp({ app, roomId: session.roomId, root, mic }); } },
  });
  body.append(...pickers);
  // 사진: a picture card, picked by a label as every picker is.
  const photoInput = h("input", { type: "file", accept: "image/*,video/*", id: "board-photo-file", class: "vh", tabindex: "-1" });
  body.append(photoInput);
  photoInput.addEventListener("change", async () => {
    const file = photoInput.files?.[0];
    photoInput.value = "";
    if (!file || readOnly()) return;
    if (isFilm(file)) return void placeFilm(file);
    // The full picture for the room's files and a small one for the card (see-through stays see-through).
    const photo = await photoFile(file, { previewChars: MAX_PHOTO_CHARS }).catch(() => null);
    if (!alive) return;
    if (!photo) return void toast(root, "이 사진은 읽을 수 없어요", 3200);
    placePhoto(photo);
  });
  const stopPhotoWatch = watchPickers([photoInput], () => { if (alive) toast(root, "사진 고르는 창이 열리지 않았어요. Claude 앱이라면 크롬에서 같은 방을 열어 주세요.", 4200); });

  // The big modes on top: the owner's 전체·이동·글쓰기·잇기·노래, and 올가미 beside 노래. Each mode's
  // small tools stand on the right. Zoom is two fingers or the wheel, and 이동's tools.
  // The modes and the small tools of each are two pieces of glass (ui/board-pieces.js): at home the modes are the room's own line
  // under the title and the tools the bar at the foot; drawn off by their tab they stand where one likes. Which modes show, in
  // what order, how large, words or signs: 모드 꾸미기. All of it per device.
  const MODE_LIST = [["all", "전체", "mode-all", "every"], ["move", "이동", "mode-move", "hand"], ["write", "글쓰기", "mode-write", "lines"], ["link", "잇기", "mode-link", "tie"], ["song", "노래", "mode-song", "note"], ["lasso", "올가미", "mode-lasso", "lasso"]];
  const barLook = () => {
    const s = settings();
    const order = Array.isArray(s.boardModesOrder) ? s.boardModesOrder.filter((k) => MODE_LIST.some(([m]) => m === k)) : [];
    for (const [m] of MODE_LIST) if (!order.includes(m)) order.push(m);
    const hidden = new Set((Array.isArray(s.boardModesHidden) ? s.boardModesHidden : []).filter((k) => k !== "all"));
    return { order, hidden, size: [1, 2, 3].includes(s.boardBarSize) ? s.boardBarSize : 2, icons: !!s.boardModesIcons };
  };
  let modes = null;
  let modeButtons = []; // each mode, wherever it stands (the owner, 26 December: "통으로밖에 못하고 지금 떼어 놓지를 못하고")
  let pieces = null;
  let railTools = []; // this mode's small tools, in their order (drawRail)
  const railButtons = new Map(); // each by its id, kept from draw to draw wherever it stands
  function buildModes() {
    const look = barLook();
    const list = look.order.filter((k) => !look.hidden.has(k)).map((k) => MODE_LIST.find(([m]) => m === k));
    modes = segmented(list.map(([m, name, id]) => [m, name, id]), mode, (m) => { sayMode(m); setMode(m); }, "boardMode");
    modes.classList.add("board-modes");
    // Each its sign and its name: which of them is seen is the piece's (lying down the name, standing up the sign over it).
    modeButtons = [...modes.querySelectorAll("button")];
    for (const b of modeButtons) {
      b.classList.add("mode-btn");
      const [, name, , sign] = MODE_LIST.find(([m]) => m === b.dataset.value);
      b.replaceChildren(h("span", { class: "seg-sign", "aria-hidden": "true" }, icon(sign)), h("span", { class: "seg-name", text: name }));
      b.setAttribute("aria-label", name);
      b.title = name;
    }
    slideModes(modes, { pick: (b) => b.click(), tick: () => buzz(5) });
    const room = body.closest(".room") || roomShell();
    if (room) {
      room.dataset.barSize = String(look.size);
      room.dataset.modesIcons = String(look.icons);
    }
    placePieces();
  }
  /** The modes and this mode's small tools where they are kept: `rail` holds the tools that do not stand by themselves. */
  function placePieces() {
    pieces?.place({ modes: { el: modes, each: modeButtons, fixed: [modes.querySelector(".seg-pill")] }, tools: { el: rail, each: railTools } });
  }
  const roomShell = () => frame.top.closest?.(".room");

  const playButton = iconButton("board-play", "play", "전체 재생 (왼쪽부터, 잇기 순서대로)", () => togglePlay(), "재생");
  const penButton = iconButton("board-pen", "pen", "그리기", () => setPen(pen.tool ? null : "pen"), "그리기");
  penButton.setAttribute("aria-pressed", "false"); // off reads as off, as in the text room
  const undoButton = iconButton("board-undo", "undo", "되돌리기", () => step("undo"));
  const redoButton = iconButton("board-redo", "redo", "다시하기", () => step("redo"));
  // 손 (ui/room-hand.js): back and forward, what the mode is for, and ＋ 넣기, the one way things come onto the board.
  const hand = roomHand({
    id: "board-tools", cls: "board-tools", steps: [undoButton, redoButton], tools: [playButton, penButton],
    add: {
      items: (tool) => [
        tool("add-note", "lines", "글", () => addNote()),
        tool("add-photo", "photo", "사진·영상", null, { forFile: "board-photo-file" }),
        tool("board-add-sound", "wave", "소리", () => openAddSound()),
        tool("my-songs", "library", "내 노래", () => openSongDrawer()),
        // (Only while something copied waits to be put down.)
        !!newestOf(app.store, ["board-items", "song-clip"]) && tool("add-song", "paste", "붙이기", () => addSong()),
      ],
    },
  });
  const toolbar = hand.el;
  body.after(toolbar);
  hand.over.prepend(loopBar, hint);
  pieces = boardPieces({
    store: app.store, room: () => body.closest(".room"), top: frame.top, hand,
    redraw: () => placePieces(), moved: () => measureInsets(), setUp: () => openBarSettings(),
  });

  // The board runs under the bars to every edge of the screen (the owner: "엄청 크게… 무한적으로");
  // the bars float over it. The room body stays the part in view: new cards, 모두 보기, menus,
  // loop chips and the tools keep to it. insets: how far the board reaches past it, up and down.
  const roomEl = body.closest(".room");
  let insets = { top: 0, bottom: 0 };
  function measureInsets() {
    if (!alive || !roomEl) return;
    const room = roomEl.getBoundingClientRect();
    const b = body.getBoundingClientRect();
    const next = { top: Math.max(0, Math.round(b.top - room.top)), bottom: Math.max(0, Math.round(room.bottom - b.bottom)) };
    if (next.top === insets.top && next.bottom === insets.bottom) return;
    // What was in view stays where it was on screen.
    panY += next.top - insets.top;
    insets = next;
    roomEl.style.setProperty("--top-inset", next.top + "px");
    roomEl.style.setProperty("--bottom-inset", next.bottom + "px");
    place();
  }
  /** The part of the board one sees between its bars and beside a piece standing at a side (on screen). */
  function inView() {
    const r = body.getBoundingClientRect();
    const side = pieces?.taken() || { left: 0, right: 0 };
    return { left: r.left + side.left, right: r.right - side.right, top: r.top, bottom: r.bottom, width: r.width - side.left - side.right, height: r.height };
  }
  const insetWatch = new ResizeObserver(() => { measureInsets(); pieces.stand(); });
  insetWatch.observe(body);
  if (roomEl) insetWatch.observe(roomEl);
  // Its tools change with the mode: a piece standing by itself keeps its place as it grows or shrinks.
  const railWatch = new ResizeObserver(() => pieces.stand());
  railWatch.observe(rail);

  // ---- 그리기 (the owner: "브러쉬도 있고 필기도 가능하고"; 전체 is "다 할 수 있는" mode) ------
  // The text room's brushes, drawn on the board itself in its own frame (they pan, zoom and
  // stretch with it) on a screen-sized canvas beneath the cards: drawings never cover what is
  // written or sung. While the pen is on, one finger draws and two fingers zoom.
  const INK_DOC = "k:board";
  const INK_UNIT = 100 / 16; // stroke units per board pixel (as on a sheet: hundredths of a 16 px rem)
  const pen = penFrom(app.store, null);
  const inkTools = h("div", { class: "ink-tools", id: "board-ink-tools", hidden: true, role: "toolbar", "aria-label": "그리기 도구" });
  toolbar.before(inkTools);
  const liveInk = new LiveInk(session);
  boardInk = new InkLayer({
    host: surface,
    ink: () => session.doc(INK_DOC),
    share: liveInk.on(INK_DOC),
    steady: () => getSettings(app.store).inkSteady ?? 0,
    onPick: (color) => { pen.color = color; setPen(pen.tool); },
    blocked: () => fingers.pinching,
    shapes: () => getSettings(app.store).inkShapes !== false,
    onShape: () => buzzOnce(app),
    view: {
      point: (cx, cy) => { const p = toBoard(cx, cy); return [p.x * INK_UNIT, p.y * INK_UNIT]; },
      matrix: () => [(zoom * sx) / INK_UNIT, 0, 0, zoom / INK_UNIT, plane.x, plane.y],
    },
    onStroke: ({ pts, color, width, size, brush, shape, opacity, cont }) => {
      const made = strokeOps(session.clock, session.doc(INK_DOC), { pts, color, width, size, brush, shape, opacity, by: session.memberId });
      session.commit(INK_DOC, made.ops);
      record(made.atoms.map((atom) => ({ ...atom, doc: INK_DOC })), cont);
      return made.ops[0]?.id;
    },
    onErase: (id) => {
      const made = eraseOps(session.clock, session.doc(INK_DOC), id);
      session.commit(INK_DOC, made.ops);
      record(made.atoms.map((atom) => ({ ...atom, doc: INK_DOC })));
    },
  });
  surface.prepend(boardInk.pad, boardInk.canvas);
  // Nothing steps back while the pen draws (the bars fading at each pen-down stuttered the line); the
  // glass the pen comes near opens around it instead (엑스레이, ui/ink.js).

  /** 그리기 on or off (null). The pen belongs to 전체: turning it on there from any mode. */
  function setPen(tool) {
    if (tool && mode !== "all") setMode("all");
    pen.tool = tool;
    boardInk.setTool(tool);
    boardInk.setStyle(pen);
    // The rail in pieces as in 그림 방 (held by its tab: pulled apart, put anywhere, turned), kept for this kind of room.
    drawInkTools(inkTools, { pen, setTool: setPen, store: app.store, pieces: "creative-board", units: () => boardInk.unitsPerPx(), restyle: () => boardInk.setStyle(pen) });
    penButton.setAttribute("aria-pressed", String(!!tool));
    if (tool) {
      finishWriting();
      closeExtra?.();
      if (selected) {
        selected = null;
        draw();
      }
    }
    inkSoon();
  }

  function inkSoon() {
    if (!boardInk || inkQueued) return;
    inkQueued = true;
    requestAnimationFrame(() => {
      inkQueued = false;
      if (alive) boardInk?.render();
    });
  }

  const readOnly = () => !!session.transport.readOnly;
  const colorOf = (by) => { const m = session.room.member(by); return m ? personColor(m, currentTheme()) : INK[currentTheme()]; };
  const settings = () => getSettings(app.store);
  // What a song is heard and seen as: the recording itself, unless the piano is on (settings).
  const songMode = () => songModeOf(settings());
  const writeStyle = () => ({ color: "black", size: 2, ...(settings().boardText || {}) });
  // 노래's stretch is one card's own (the owner: "이 녹음된 것만 늘리려고 했는데 다른 것까지 다
  // 늘려주면"): the card under the wheel or the fingers gets longer in time, nothing else moves.
  // While it is being stretched its width is shown here; it is kept (one undo step) when it rests.
  let stretching = null; // { id, w, timer }
  /** A card's width on the board (a card being stretched: as it is now). */
  const widthOf = (item) => (stretching?.id === item.id ? stretching.w : item.w);

  function setMode(m) {
    const was = mode;
    finishWriting();
    if (m !== "all" && pen.tool) setPen(null);
    // The sideways stretch is 노래's way of looking at songs in time; the other modes show the
    // cards where they really stand. The middle of the view stays where it is.
    const want = 1;
    if (want !== sx) {
      const v = body.getBoundingClientRect();
      const cx = v.left + v.width / 2;
      const cy = v.top + v.height / 2;
      const at = toBoard(cx, cy);
      sx = want;
      keepUnder(cx, cy, at);
    }
    if (cursor && m === "link") cursor = null;
    mode = m;
    linkFrom = null;
    tying = "next";
    cutting = false;
    // A new mode starts clean: no card chosen, no menu standing over the board.
    selected = null;
    picked = null;

    closeExtra?.();
    draw();
    // One of them may stand by itself: the light runs to it over the board, as along the line.
    const [from, to] = [was, m].map((k) => modeButtons.find((b) => b.dataset.value === k));
    const room = roomShell();
    if (room) runAcross(room, from, to);
  }

  // ---- drawing -------------------------------------------------------------------

  function place() {
    plane.place(panX, panY, zoom);
    // Too small to aim at, the order numbers take no taps (the board under them moves instead).
    content.classList.toggle("far", zoom < 0.5);
    things.classList.toggle("linking", mode === "link");
    if (menu) placeMenu(false);
    if (writer) placeWriter();
    inkSoon();
  }

  // Continuous gestures (a pinch, the wheel) ask for a draw once per frame at most.
  let drawQueued = false;
  function drawSoon() {
    if (drawQueued) return;
    drawQueued = true;
    requestAnimationFrame(() => {
      drawQueued = false;
      draw();
    });
  }

  function draw() {
    if (!alive) return;
    place();
    const items = board.items();
    // (Its place in the order is said on a card only when there is an order: a song by itself has none.)
    // One that sounds together with another has that one's place.
    const withOf = new Map(board.withs().map((w) => [w.b, w.a]));
    const inOrder = playOrder(board).map((i) => i.id).filter((id) => !withOf.has(id));
    const placeOf = (id) => (inOrder.length + withOf.size > 1 ? inOrder.indexOf(withOf.get(id) ?? id) : -1);
    const keep = new Set();
    for (const kept of items) {
      const item = holds?.seen(kept) ?? kept; // (in a friend's hand, as it is there now)
      keep.add(item.id);
      let el = content.querySelector(`.card[data-id="${item.id}"]`);
      if (!el) {
        // A memo is "memo" here: "note" is the small note bars' class, whose white words would ride along.
        el = h("div", { class: "card " + (item.kind === "note" ? "memo" : item.kind), data: { id: item.id } });
        wireCard(el, item.id);
        things.append(el);
      }
      layCard(el, item);
      wearColor(el, item.tint != null ? memberColor(item.tint, currentTheme()) : colorOf(item.by), currentTheme());
      el.classList.toggle("chosen", item.id === selected || !!picked?.cards.has(item.id));
      el.classList.toggle("link-from", item.id === linkFrom);
      el.classList.toggle("muted", !!item.muted);
      el.classList.toggle("cut-ready", cutting && item.kind === "song");
      if (item.kind === "photo") {
        // Its look (the owner: "색깔을 없애거나 둥글게를 없애거나"): no frame, square corners.
        el.classList.toggle("bare", !photoFramed(item));
        el.classList.toggle("square", item.round === false);
      }
      // The inside is built again only when what it shows changes; never for a stretch,
      // so a finger resting on a card keeps its touch through a pinch.
      if (item.kind === "note") {
        el.style.setProperty("--tc", item.tint != null ? memberColor(item.tint, currentTheme()) : inkColor(item.color || "black"));
        el.dataset.size = String(item.size || 2);
      }
      const key = item.kind + "|" + (item.text ?? "") + "|" + placeOf(item.id) + "|" + !!item.muted + "|" + (item.speed || 1) + "|" + (item.chords !== false) + "|" + (item.kind === "song" ? songMode() : "");
      if (el.dataset.key !== key || el.shownData !== item.data) {
        el.dataset.key = key;
        el.shownData = item.data;
        el.replaceChildren(...cardInside(item, placeOf(item.id), el));
        el.classList.toggle("unglazed", item.kind === "song" && !el.querySelector(".voice:not(.faint)"));
      }
      if (item.kind === "song") {
        nameNotes(el, item);
        // What changes while its recording goes up or comes is told in place, never by making the inside again.
        sayBeside(el.querySelector(".card-head"), settings().piano && !item.data.notes.length ? findingWords(finder.state(item.data.blob)) : "");
      }
    }
    for (const el of [...content.querySelectorAll(".card")]) if (!keep.has(el.dataset.id)) el.remove();
    wearTurns();
    stackCards(items);
    for (const [id, view] of films) if (!keep.has(id)) { view.rest(); films.delete(id); }
    drawLines();
    drawCursor();
    drawLoopMarks();
    drawLassos();
    surface.classList.toggle("lassoing", lassoing());
    drawRail();
    if (selected && board.item(selected)?.kind === "song") lastSong = selected;
    placeMenu(true);
    placeFrame();
    // A hint shows for a few seconds after it changes, then fades (it never stays over the board).
    const said = hintText(items);
    if (hint.textContent !== said) {
      hint.textContent = said;
      hint.style.animation = "none";
      void hint.offsetWidth;
      hint.style.animation = "";
    }
    hint.hidden = !said;
    joinWin?.paint();
    undoButton.disabled = !undo.canUndo;
    redoButton.disabled = !undo.canRedo;
    // What the mode is for: ▶ where the board is listened to, 그리기 in 전체; 올가미 has its own.
    playButton.hidden = mode === "write" || mode === "lasso";
    penButton.hidden = mode !== "all";
    hand.plus.hidden = readOnly() || (mode === "lasso" && !!theLoop());
    // (One card by itself has its own ■: 전체 재생 is not what plays then.)
    const all = (player?.playing && !solo) || (starting && !starting.solo) ? "pause" : "play";
    setIcon(playButton, all);
    tell();
    // The others see on the title that I am listening (nothing starts on their side: only my face says it).
    const listening = !!player?.playing;
    if (listening !== toldPlaying) {
      toldPlaying = listening;
      session.setPresencePart("play", listening ? 1 : null);
    }
    // The chosen card is the one likely to be heard next: its recording is read now.
    if (selected !== readied) {
      readied = selected;
      const it = !player?.playing && selected && board.item(selected);
      if (it?.kind === "song") originals.ask(recorded(it));
    }
    for (const b of modeButtons) if (b.getAttribute("aria-pressed") !== String(b.dataset.value === mode)) b.setAttribute("aria-pressed", String(b.dataset.value === mode));
    finder.look();
  }

  /** Where the mode's tools stand now, in words (they can be moved to the left). */

  // What a mode is for, in a line for a moment as it is pressed (the owner, 26 December: "잠깐 누르면은… 막간을 이용한 설명 같은 것도").
  const MODE_SAYS = {
    all: "전체 · 놓고, 고르고, 그려요. 꾹 누르면 옮겨져요",
    move: "이동 · 손을 대면 바로 옮겨져요",
    write: "글쓰기 · 누른 자리에 바로 써요",
    song: "노래 · 노래 카드를 두 손가락으로 벌리면 길어져요",
  };
  let modeSaid = null;
  function sayMode(m) {
    clearTimeout(modeSaid?.timer);
    modeSaid = MODE_SAYS[m] ? { mode: m, timer: setTimeout(() => { modeSaid = null; if (alive) draw(); }, 2600) } : null;
  }
  function hintText(items) {
    if (modeSaid?.mode === mode) return MODE_SAYS[mode];
    if (cutting) return "자를 곳을 노래 카드 위에서 누르세요";
    if (lassoing()) return theLoop() ? "" : "모을 것을 둘러 그려 보세요. 한 묶음이 돼요.";
    if (!items.length) return mode === "song" ? "＋ 넣기에서 소리나 내 노래를 놓아 보세요." : `노래 방의 '보내기'나 아래 ＋ 넣기로 글·노래·사진을 놓아 보세요.`;
    if (mode === "link") return tying === "with" ? (linkFrom ? "함께 소리 낼 카드를 누르세요." : "함께 소리 낼 카드끼리 그어 주세요.") : linkFrom ? "다음에 올 카드를 누르세요." : "차례대로 누르거나 그어 주세요.";
    return "";
  }

  /** A song card's name (the owner: "mp3 가지고 왔으면 그것의 이름과 어떤 mp3인지"): "노래 · mp3", or 녹음. */
  function cardTitle(d) {
    const t = soundTitle(d.name, "녹음");
    return t.kind && t.kind !== "녹음" ? `${t.title} · ${t.kind}` : t.title;
  }

  /** A card where it stands: its place, width and turn, how large its letters are, how much of a photo is seen. */
  function layCard(el, item) {
    el.style.left = item.x * sx + "px";
    el.style.top = item.y + "px";
    el.style.width = widthOf(item) + "px";
    el.style.rotate = item.turn ? item.turn / 10 + "deg" : "";
    if (item.kind === "note") wearSize(el, item.fs ? item.fs / 10 : null);
    if (item.kind === "photo" && cutter?.id !== item.id) wearCut(el, item);
    el.classList.toggle("friend-held", !!item.live);
  }
  /** What friends have in hand goes as their hands go. */
  function layHeld(ids) {
    const moving = {};
    for (const id of ids) {
      const item = board.item(id);
      const el = item && !item.removed && cardEl(id);
      if (!el || (selected === id && sizer.pulling)) continue;
      const now = holds?.seen(item) ?? item;
      layCard(el, now);
      moving[id] = { x: now.x, y: now.y };
    }
    if (board.links().length || board.withs().length) drawLines(moving);
    placeFrame();
  }
  const friendFrames = new Map(); // whose → the frame round what they hold
  let friendsHold = [];
  function standFriends(all = friendsHold) {
    friendsHold = all;
    for (const [key, el] of friendFrames) if (!all.some((o) => o.key === key && !o.done)) { el.remove(); friendFrames.delete(key); }
    for (const one of all) {
      if (one.done) continue;
      let el = friendFrames.get(one.key);
      if (!el) {
        friendFrames.set(one.key, (el = friendFrame()));
        plane.over.append(el);
      }
      const [x, y, w, tall] = one.box;
      const s = plane.onto([x * sx, y, (x + w) * sx, y + tall]);
      el.style.setProperty("--c", one.color);
      el.firstChild.textContent = one.name;
      Object.assign(el.style, { transform: `translate(${s.x}px, ${s.y}px)` + (one.turn ? ` rotate(${one.turn}deg)` : ""), width: s.w + "px", height: s.h + "px" });
      el.style.setProperty("--lean", (one.turn || 0) + "deg");
    }
    // Drawn lines a friend holds, unless I have lines in hand myself (one picture of carried lines at a time).
    const inked = all.find((o) => o.strokes && o.pull);
    if (loopDrag || sizer.pulling || (!inked && !friendInk)) return;
    boardInk.shift = inked ? { ...(friendInk && same(friendInk.ids, inked.strokes) ? { ids: friendInk.ids } : { ids: inked.strokes }), ...inked.pull } : null;
    friendInk = boardInk.shift;
    inkSoon();
  }
  let friendInk = null;
  const same = (a, b) => a.size === b.size && [...a].every((v) => b.has(v));

  /** Over and under (앞으로, 뒤로): only where someone said so; the rest lie as they came. */
  function stackCards(items) {
    const said = items.some((i) => i.z);
    const order = said ? items.slice().sort((a, b) => (a.z || 0) - (b.z || 0)) : items; // (the same z: as they came)
    const mid = order.findIndex((i) => (i.z || 0) >= 0);
    order.forEach((item, n) => {
      const at = said ? String(n - (mid < 0 ? order.length : mid) + (n >= mid && mid >= 0 ? 1 : 0)) : "";
      const el = cardEl(item.id);
      if (el && el.style.getPropertyValue("--z") !== at) at ? el.style.setProperty("--z", at) : el.style.removeProperty("--z");
    });
  }
  /** The part of a photo that is seen (자르기): the picture lies in its box as large as it is, and the box shows that much of it. */
  function wearCut(el, item, cut = item.cut) {
    const on = !isWhole(cut);
    el.classList.toggle("cut", on);
    for (const k of ["--cl", "--ct", "--cw", "--ch", "--ca"]) if (!on) el.style.removeProperty(k);
    if (!on) return;
    const [l, t, r, b] = cut;
    el.style.setProperty("--cl", (-l / (r - l)) * 100 + "%");
    el.style.setProperty("--ct", (-t / (b - t)) * 100 + "%");
    el.style.setProperty("--cw", (1000 / (r - l)) * 100 + "%");
    el.style.setProperty("--ch", (1000 / (b - t)) * 100 + "%");
    el.style.setProperty("--ca", String(((r - l) * item.data.w) / ((b - t) * item.data.h)));
  }

  /** What a card shows. `el` is the card it goes into (its ▶ stays the one it had: a finger may be on it). */
  function cardInside(item, place, el = null) {
    if (item.kind === "note") return [h("p", { class: "card-text", text: item.text || "빈 메모" })];
    // Once the picture is in, the card is taller: its menu and lines are placed again.
    if (item.kind === "photo") {
      wantPhoto(item.data.file);
      const full = item.data.file && photoShown.get(item.data.file)?.url;
      const picture = () => h("img", { class: "card-photo", src: full || item.data.src, alt: item.data.video ? "영상" : "사진", draggable: "false", data: { file: item.data.file || "" }, onload: () => drawSoon() });
      return [h("span", { class: "pic-box" }, item.data.video ? filmOf(item, picture).el : picture())];
    }
    const d = item.data;
    return [
      h("div", { class: "card-head" + ((item.speed || 1) !== 1 || item.muted ? " more" : "") },
        // One tap plays just this card (again stops it); the card's menu has the rest. (A finger presses it
        // through the card's own gestures; this is the keyboard's way.)
        el?.querySelector(".rec-play") || (() => { const b = cardPlay("card-play"); b.addEventListener("click", (e) => { if (e.detail === 0) playCard(item.id); }); return b; })(),
        place >= 0 && bead(place + 1, { cls: "card-order" }),
        item.muted && h("span", { class: "card-muted", "aria-label": "음소거" }, icon("muted")),
        h("span", { class: "card-name", text: cardTitle(d) }),
        // Its own speed beside its length (the length as it sounds at that speed).
        (item.speed || 1) !== 1 && h("b", { class: "speed-badge", text: item.speed + "×" }),
        lengthLabel(d.dur / (item.speed || 1), "card-len")),
      // 원본 shows the recording itself, 같이 the notes over it, 피아노 the notes (as in the song room;
      // the owner, 22 November: "화이트보드에서는 원본 음을 볼 수가 없어"). Without the piano (12 December)
      // it is always the recording: round bars, the part already heard filled in as it plays.
      ...(() => {
        const mode = songMode();
        // (A recording without notes sounds as recorded in 피아노 too: it is drawn so.)
        if (mode === "original" || !d.notes.length) return [waveBox(d, item.speed || 1, el)];
        return [mode === "both" && waveOf(d, true), noteBars(d, "card-notes", item.chords !== false)].filter(Boolean);
      })(),
    ];
  }

  /** The recording's voice across the card. Lighter when its original is nowhere (the menu says why). */
  function waveBox(d, speed, el) {
    if (!peakBytes.has(d)) peakBytes.set(d, fromBase64(d.peaks || ""));
    return voiceView(peakBytes.get(d), 0, d.dur, { cls: "card-wave-box", speed, had: el?.querySelector(".rec-wave") });
  }
  /** Where a song card's time runs: its waveform, or its notes. */
  const trackOf = (el) => el?.querySelector(".rec-track") || null;

  /** The recording's own shape (its peaks), drawn across the card. */
  const peakBytes = new WeakMap();
  function waveOf(d, under = false) {
    if (!peakBytes.has(d)) peakBytes.set(d, fromBase64(d.peaks || ""));
    const w = wavePath(peakBytes.get(d), 0, d.dur);
    if (!w) return null;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "card-wave" + (under ? " under" : ""));
    svg.setAttribute("viewBox", `0 -1 ${Math.max(1, w.n - 1)} 2`);
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", w.d);
    svg.append(path);
    return svg;
  }

  /** Note bars by pitch inside a box, as in the song room (also for 내 노래's previews). */
  function noteBars(d, cls, chords = true) {
    const ps = d.notes.map((n) => n[2]);
    const lo = ps.length ? Math.min(...ps) : 60;
    const hi = ps.length ? Math.max(...ps) : 60;
    const span = Math.max(10, hi - lo + 2);
    // The harmony (화음) is drawn lighter; a card that plays the tune alone does not show it.
    return h("div", { class: cls + " rec-track" }, d.notes.filter((n) => !(n[4] === 1 && chords === false)).map((n) => h("i", {
      class: n[4] === 1 ? "note harmony" : "note",
      data: { p: String(n[2]) },
      style: { left: (n[0] / d.dur) * 100 + "%", width: `max(3px, ${(n[1] / d.dur) * 100}%)`, top: `calc(${((hi + (span - (hi - lo)) / 2 - n[2]) / span) * 100}% - 0.4rem)`, height: "0.8rem" },
    })));
  }

  /** 도 레 미 on the bars wide enough for them (they change with a stretch; the bars stay). */
  function nameNotes(el, item) {
    const bars = el.querySelectorAll(".card-notes .note");
    const width = widthOf(item);
    item.data.notes.forEach((n, i) => {
      const text = (n[1] / item.data.dur) * width >= 16 ? solfege(n[2]) : "";
      if (bars[i] && bars[i].textContent !== text) bars[i].textContent = text;
    });
  }

  /** A line's colour as it can be seen on this board: the rainbow's black is white on a dark one. */
  const onBoard = (color) => (currentTheme() === "dark" && contrast(color, "#16161a") < 1.7 ? "#e8e8ee" : color);
  /** How large (px of the board) a bead is: as large on the screen as it takes to read its number, however far the board is; from so far that cards are specks smaller, then gone. */
  const beadSize = () => (zoom < 0.07 ? 0 : zoom < 0.35 ? (8 + ((zoom - 0.07) / 0.28) * 15) / zoom : Math.max(30, 23 / zoom));
  // While songs play one after another: { to: the next one, p: how far the sand has come on the way to it, went: the ones it has come to }.
  let flow = null;
  /** The colour of the n-th in the order, and of the way that goes on from it: a number has one colour wherever it stands. */
  const turnColor = (n) => onBoard(orderColor(n, settings().lineColors || "rainbow", colorOf(session.memberId), settings().lineColor));
  /**
   * A card's own turn is in a bead too, the same one as on the way that goes on from it (the owner, 2 January, of the black circle it was: "근데 저거 검정 원에
   * 숫자 있는건 뭘 의미하는거야????"): one thing that says which turn, in one look; and both fill as that recording is heard ("같이 비슷하게 그 모래도 차야될것 같아").
   */
  function wearTurns() {
    const dark = currentTheme() === "dark";
    for (const el of things.querySelectorAll(".card-order")) {
      wearBead(el, { hex: turnColor(Number(el.textContent)), dark });
      fillBead(el, heardOf(el.closest(".card").dataset.id));
    }
  }
  const heard = new Map(); // while it plays: card → how much of it has been heard (0..1)
  /** That of a card, or of the one it sounds with. */
  const heardOf = (id) => heard.get(id) ?? heard.get(board.withs().find((w) => w.b === id)?.a) ?? 0;
  /** As it plays, sand in the beads of what sounds: on the card, and on the way that goes on from it. */
  let sandy = [];
  function fillBeads() {
    const now = [...heard.keys()].flatMap((id) => [cardEl(id)?.querySelector(".card-order"), ...board.withs().filter((w) => w.a === id && !heard.has(w.b)).map((w) => cardEl(w.b)?.querySelector(".card-order"))]).filter(Boolean);
    for (const el of sandy) if (!now.includes(el)) fillBead(el, 0);
    for (const el of now) fillBead(el, heardOf(el.closest(".card").dataset.id));
    sandy = now;
    for (const k of beadSpots) fillBead(k.el, k.of ? heardOf(k.of) : 0);
  }
  let beadSpots = []; // the beads on the ways as drawn last: { a, b (between which two cards), x, y, size, of: the card whose sand runs through it, el }
  const boxFor = (i, el) => [i.x * sx, i.y, i.x * sx + widthOf(i), i.y + el.offsetHeight];
  const wayTo = new Map(); // the card it leads to → { way, along, mid: where its bead is (px along it), color, size }, as drawn last
  /** Order lines between cards; `moving` ({ id: { x, y } }) holds where cards being dragged stand now. */
  function drawLines(moving = null) {
    const items = new Map(board.items().map((i) => [i.id, moving?.[i.id] ? { ...i, ...moving[i.id] } : i]));
    const parts = [];
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
    // Where the cards wear numbers, the way from each to the next is seen with them: songs nobody joined play from the left, by a dotted line,
    // in the two modes that are about that (the owner, 1 January, of numbers 1 to 5 with nothing between: "잇기가 안보이는 버그도 있다").
    const ways = board.ways().filter((w) => w.id || mode === "link" || mode === "song");
    const cards = ways.length ? new Map([...things.querySelectorAll(".card[data-id]")].map((el) => [el.dataset.id, el])) : null;
    const boxOf = boxFor;
    const boxes = ways.length ? [...items.values()].filter((i) => cards.has(i.id)).map((i) => boxOf(i, cards.get(i.id))) : null;
    const whole = beadSize();
    const dark = currentTheme() === "dark";
    wayTo.clear();
    beadSpots = [];
    const was = new Map([...beadsOver.children].map((el) => [el.dataset.way, el]));
    /** One of them, on a line somebody drew (`id`: pressed in 잇기 it takes that line away) or on a dotted way; the same one goes on being it. */
    const put = ({ a, b, x, y, size, color, says, id, of }) => {
      const way = a + ">" + b;
      const el = was.get(way) || beadsOver.appendChild(bead("", { data: { way } }));
      was.delete(way);
      el.classList.toggle("badge", !!id);
      el.classList.toggle("way-bead", !id);
      el.classList.toggle("tiny", size * zoom < 13);
      if (el.dataset.link !== (id || "")) el.dataset.link = id || "";
      const at = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
      if (el.style.translate !== at) el.style.translate = at;
      const s = size.toFixed(1) + "px";
      if (el.style.getPropertyValue("--s") !== s) el.style.setProperty("--s", s);
      wearBead(el, { n: says, hex: color, dark });
      const spot = { a, b, x, y, size, of, el };
      fillBead(el, of ? heardOf(of) : 0);
      beadSpots.push(spot);
    };
    const turnOfCard = new Map([...things.querySelectorAll(".card-order")].map((el) => [el.closest(".card").dataset.id, Number(el.textContent)]));
    const wears = new Map([...turnOfCard].map(([id, n]) => [n, id]).reverse());
    for (const { a, b, n, id } of ways) {
      if (!items.has(a) || !items.has(b) || !cards.has(a) || !cards.has(b)) continue;
      const way = wayBetween(boxOf(items.get(a), cards.get(a)), boxOf(items.get(b), cards.get(b)));
      const [[x1, y1], , , [x2, y2]] = way;
      left = Math.min(left, x1, x2);
      right = Math.max(right, x1, x2);
      top = Math.min(top, y1, y2);
      bottom = Math.max(bottom, y1, y2);
      const color = turnColor(n);
      // Its number is in a bead at its middle, clear of the cards (the owner, 2 January: "난 점은 그대로고 거기다가 숫자같은거만 해달라고 했다", "원같은것 도 있어야할것 같아").
      // (Two cards close together may have it lie on their rims, and a little smaller; along the way only when they cover its middle whole.)
      let size = whole;
      let t = null;
      for (const off of whole ? [0.06, 0.44] : []) for (const less of [1, 0.8, 0.62]) {
        if (t != null) break;
        size = whole * less;
        t = standOn(way, size / 2 - Math.min(size * 0.34, 7 / Math.min(1, zoom)), boxes, off);
      }
      // (A line somebody drew has one always: pressed, it takes the line away.)
      if (id && whole) t ??= 0.5;
      const went = flow?.went.has(b);
      parts.push(`<path class="${went ? "went" : id ? "" : "next"}" d="${id || went || t == null ? wayPath(way) : partedAt(way, t, size / 2 + Math.max(5, 3.2 / zoom))}" stroke="${color}" />`);
      if (flow?.to === b) { const along = measured(way); wayTo.set(b, { way, along, mid: along.to(t ?? 0.5), color, size: size || 30 }); }
      if (t == null) continue;
      const [x, y] = wayAt(way, t);
      put({ a, b, x, y, size, color, says: n, id, of: flow ? wears.get(n) : null });
    }
    // What sounds together: a straight line, thicker, in its own colour ("곡선 말고 직선, 조금 더 굵고, 색상 변경").
    for (const w of board.withs()) {
      const [a, b] = [items.get(w.a), items.get(w.b)];
      const [ea, eb] = [w.a, w.b].map((id) => content.querySelector(`.card[data-id="${id}"]`));
      if (!a || !b || !ea || !eb) continue;
      const [[x1, y1], [x2, y2]] = straightBetween(boxFor(a, ea), boxFor(b, eb));
      left = Math.min(left, x1, x2);
      right = Math.max(right, x1, x2);
      top = Math.min(top, y1, y2);
      bottom = Math.max(bottom, y1, y2);
      // (In the colour of the turn both have, unless it was given one: no sign says it better than the line, and two cards that wear the same number.)
      const color = w.color || turnColor(turnOfCard.get(w.a) || 1);
      parts.push(`<path class="with" d="M${x1} ${y1} L${x2} ${y2}" stroke="${color}" />`);
      if (whole) put({ a: w.a, b: w.b, x: (x1 + x2) / 2, y: (y1 + y2) / 2, size: whole * 0.62, color, says: "", id: w.id, of: w.a });
    }
    for (const el of was.values()) el.remove();
    const html = parts.join("");
    if (lines.dataset.html === html) return;
    lines.dataset.html = html;
    // The picture's own box goes round its lines (they bend no further out than they are apart). As a box of one dot whose
    // lines all hung outside it, a phone could leave them unpainted until they were made again (the owner, 26 December:
    // "안 보였다가 내가 잇기 기능을 쓴 이후로 다시 보여").
    if (parts.length) {
      const room = 60 + Math.max(right - left, bottom - top) / 2;
      const box = [left - room, top - room, right - left + 2 * room, bottom - top + 2 * room].map(Math.round);
      lines.setAttribute("viewBox", box.join(" "));
      Object.assign(lines.style, { left: box[0] + "px", top: box[1] + "px", width: box[2] + "px", height: box[3] + "px" });
    }
    lines.innerHTML = html;
    lines.classList.toggle("flowing", !!flow);
  }

  // ---- 올가미 ------------------------------------------------------------------------
  //
  // A line drawn by hand round some things says "these, together" (the first description: hear only what is
  // inside it). On the board lies only that line. What it holds and what can be done with it stand with the
  // tools of its mode, at a finger's size however near or far the board is. (They used to hang on the line as
  // a little chip that shrank with the board; the owner, 24 December: "무슨 안보이고… 왜 생겼는지를 다시
  // 생각해보고", "올가미 모드 들어가면 아래에 버튼 나오는데.. 근데??")

  /** A soft line through points (board coordinates), closed or open, as the board shows them (stretched by sx). */
  function linePath(pts, closed = false, dx = 0, dy = 0) {
    const n = pts.length / 2;
    const at = (i) => [(pts[2 * (i % n)] + dx) * sx, pts[2 * (i % n) + 1] + dy];
    const r = (v) => Math.round(v * 10) / 10;
    const half = (i) => { const [a, b] = [at(i), at(i + 1)]; return `${r((a[0] + b[0]) / 2)} ${r((a[1] + b[1]) / 2)}`; };
    if (n < 3) return Array.from({ length: n }, (_, i) => (i ? "L" : "M") + at(i).map(r).join(" ")).join("");
    // Each point bends the line between the middles beside it: no corners, whatever the finger did.
    let d = closed ? "M" + half(n - 1) : "M" + at(0).map(r).join(" ");
    for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) d += `Q${at(i).map(r).join(" ")} ${half(i)}`;
    return closed ? d + "Z" : d + "L" + at(n - 1).map(r).join(" ");
  }

  /** The loop the tools work on: the one used last, else the newest. */
  const theLoop = () => {
    const all = board.lassos();
    return all.find((l) => l.id === focusLoop) || all[all.length - 1] || null;
  };

  function drawLassos() {
    const html = board.lassos().map((l) => {
      const [dx, dy] = loopDrag?.id === l.id ? [loopDrag.dx, loopDrag.dy] : [0, 0];
      const cls = loopDrag?.id === l.id ? ' class="held"' : "";
      const tint = l.tint != null ? ` style="--lc:${memberColor(l.tint, currentTheme())}"` : "";
      return `<path data-lasso="${l.id}"${cls}${tint} d="${linePath((loopDrag?.id === l.id && loopDrag.pts) || l.pts, true, dx, dy)}" />`;
    }).join("");
    if (loopGroup.dataset.html !== html) {
      loopGroup.dataset.html = html;
      loopGroup.innerHTML = html;
    }
    loops.classList.toggle("at-hand", lassoing());
    drawLoopBar();
  }

  /**
   * What the loop holds, in one line at the foot of the board: 전체 4 · 곡 2 · 글 1 · 그림 1 (a tap: the tools
   * take only those), and 풀기. Only kinds it holds are there; one kind alone leaves nothing to choose.
   */
  function drawLoopBar() {
    const loop = lassoing() && !drawingLoop ? theLoop() : null;
    loopBar.hidden = !loop;
    if (!loop) return;
    const many = Object.fromEntries(["song", "note", "draw"].map((k) => { const held = loopHolds(loop.id, k); return [k, held.cards.length + held.strokes.length]; }));
    const kinds = Object.keys(many).filter((k) => many[k]);
    const all = kinds.reduce((n, k) => n + many[k], 0);
    // A kind it no longer holds cannot stay chosen.
    if (kindOf(loop.id) !== "all" && !many[kindOf(loop.id)]) loopKinds.delete(loop.id);
    const now = kinds.length === 1 ? kinds[0] : kindOf(loop.id);
    const key = [loop.id, ...kinds.map((k) => k + many[k]), readOnly()].join("|");
    if (loopBar.dataset.key !== key) {
      // A loop just drawn: its line comes up once.
      loopBar.classList.toggle("fresh", !loopBar.dataset.key?.startsWith(loop.id));
      loopBar.dataset.key = key;
      const options = [...(kinds.length > 1 ? [["all", `${KIND_NAMES.all} ${all}`]] : []), ...kinds.map((k) => [k, `${KIND_NAMES[k]} ${many[k]}`])];
      const choice = segmented(options, now, (k) => { loopKinds.set(loop.id, k); draw(); }, "loopKind");
      choice.id = "loop-kinds";
      loopBar.replaceChildren(...[
        kinds.length ? choice : h("p", { class: "loop-empty", text: "비어 있어요 · 카드나 그림을 둘러 보세요" }),
        !readOnly() && h("button", { type: "button", class: "loop-free", id: "lasso-free", text: "풀기", onclick: () => removeAllLassos() }),
      ].filter(Boolean));
    }
    for (const b of loopBar.querySelectorAll("[data-loop-kind]")) if (b.getAttribute("aria-pressed") !== String(b.dataset.loopKind === now)) b.setAttribute("aria-pressed", String(b.dataset.loopKind === now));
  }

  /**
   * What can be done with what the loop holds, as its mode's tools (the owner: "올가미기능은 많은걸 할 수
   * 있게"). Each is one undo step; what cannot be done with these is not there. 지우기 is the one that always
   * stands at the foot of the board (removeSelected), and 복사 puts them into 비서's 바구니 as every copy does.
   */
  function loopTools() {
    const loop = theLoop();
    if (!loop) return [];
    const id = loop.id;
    const can = !readOnly();
    const held = loopHolds(id);
    const some = held.cards.length + held.strokes.length > 0;
    const songs = held.cards.filter((c) => c.kind === "song");
    const sounding = (soloLasso === id && !!player?.playing) || starting?.loop === id;
    const quiet = songs.length > 0 && songs.every((c) => c.muted);
    const copied = clipboardItem(app.store, "board-items") || clipboardItem(app.store, "song-clip");
    return [
      songs.length > 0 && railButton("lasso-play", sounding ? "stop" : "play", sounding ? "멈춤" : "듣기", () => playLasso(id), { main: true }),
      songs.length > 0 && railButton("lasso-repeat", "replay", "반복", () => toggleRepeat(id), { pressed: repeating.has(id) }),
      some && railButton("lasso-copy", "copy", "복사", () => copyLasso(loopHolds(id))),
      can && some && railButton("lasso-cut", "cut", "잘라내기", () => cutOut(() => copyLasso(loopHolds(id), { quiet: true }))),
      can && copied && railButton("lasso-paste", "paste", "붙이기", () => pasteIntoLoop(id)),
      can && some && railButton("lasso-tint", "palette", "색", () => openLoopColors(id)),
      can && held.cards.length > 1 && railButton("lasso-tidy", "row", "정리", () => tidyLasso(id)),
      can && songs.length > 1 && railButton("lasso-chain", "join", "잇기", () => chainLasso(id)),
      can && songs.length > 0 && railButton("lasso-mute", quiet ? "sound" : "muted", quiet ? "소리 켜기" : "음소거", () => muteLasso(id)),
      can && some && railButton("board-delete", "trash", "지우기", () => removeSelected()),
    ];
  }

  /** What the loop's tools look like now: built again only when this changes. */
  const loopLook = () => {
    const loop = lassoing() ? theLoop() : null;
    if (!loop) return "";
    const held = loopHolds(loop.id);
    const songs = held.cards.filter((c) => c.kind === "song");
    return [loop.id, held.cards.length, held.strokes.length, songs.length, songs.every((c) => c.muted), (soloLasso === loop.id && !!player?.playing) || starting?.loop === loop.id, repeating.has(loop.id),
      !!(clipboardItem(app.store, "board-items") || clipboardItem(app.store, "song-clip"))].join(",");
  };

  /** 색 for what the loop holds (the kind chosen in its line), and for its line. */
  function openLoopColors(id) {
    if (document.getElementById("lasso-colors")) return void closeExtra?.();
    closeExtra?.();
    const anchor = document.getElementById("lasso-tint");
    const now = board.lassos().find((l) => l.id === id)?.tint ?? null;
    const box = h("div", { class: "clip-menu card-menu lasso-menu", id: "lasso-colors", role: "toolbar", "aria-label": "올가미에 담긴 것의 색" },
      ...PALETTE.map((_, i) => h("button", { type: "button", class: "menu-dot", data: { tint: String(i) }, "aria-label": "색 " + (i + 1), "aria-pressed": String(now === i),
        style: { background: memberColor(i, currentTheme()) }, onclick: (e) => { e.stopPropagation(); close(); tintLasso(id, i); } })),
      h("button", { type: "button", id: "lasso-tint-none", text: "기본", onclick: (e) => { e.stopPropagation(); close(); tintLasso(id, null); } }));
    body.append(box);
    besideRail(box, anchor);
    let open = true;
    // Its line stays in reach while the colours are out: first what (곡·글·그림), then the colour.
    const stopGuard = closeOnOutside((t) => box.contains(t) || !!anchor?.contains(t) || loopBar.contains(t), () => close(), box);
    function close() {
      if (!open) return;
      open = false;
      stopGuard();
      box.remove();
      if (closeExtra === close) closeExtra = null;
    }
    closeExtra = close;
  }

  /** Puts a little window beside a tool, where the board is: beside a glass standing at a side, else over it (or under, where that is nearer). */
  function besideRail(box, anchor) {
    const area = body.getBoundingClientRect();
    const r = (anchor || rail).getBoundingClientRect();
    const all = ((anchor || rail).closest(".board-glass") || toolbar).getBoundingClientRect();
    // (What the 올가미 holds stands in a line over the bar at the foot: the window opens over that too.)
    const line = loopBar.hidden ? null : loopBar.getBoundingClientRect();
    const mid = r.left + r.width / 2 - box.offsetWidth / 2;
    const standing = all.height > all.width;
    const put = standing ? [all.left < innerWidth / 2 ? all.right + 8 : all.left - box.offsetWidth - 8, r.top]
      : all.top > innerHeight / 2 ? [mid, Math.min(all.top, line ? line.top : all.top) - box.offsetHeight - 8] : [mid, all.bottom + 8];
    box.style.left = Math.max(6, Math.min(area.width - box.offsetWidth - 6, put[0] - area.left)) + "px";
    box.style.top = Math.max(4, Math.min(area.height - box.offsetHeight - 4, put[1] - area.top)) + "px";
  }

  /** Many board changes as one undo step. */
  function applyAll(made) {
    const atoms = [];
    for (const m of made) {
      if (!m?.ops?.length) continue;
      session.commit("board", m.ops);
      atoms.push(...m.atoms);
    }
    record(atoms);
    draw();
  }

  // ---- 함께: things chosen one by one -------------------------------------------------
  const PICKED = "picked";
  /** What is in hand, those gone (an undo, a friend's 지우기) left out. */
  function pickedHolds() {
    const ink = session.doc(INK_DOC);
    return {
      cards: [...(picked?.cards || [])].map((id) => board.item(id)).filter((i) => i && !i.removed),
      strokes: ink.strokes().filter((s) => picked?.strokes.has(s.id)).map((s) => s.id),
    };
  }
  /** More of these: the card in hand, and from now a tap on another takes it in too. */
  function pickMore(cards = [], strokes = []) {
    picked = { cards: new Set(cards), strokes: new Set(strokes), adding: true };
    selected = null;
    cursor = null;
    draw();
  }
  /** One more in, or one that was in let go. */
  function toggleCard(id) {
    if (!picked.cards.delete(id)) picked.cards.add(id);
    draw();
  }
  function drawingUnder(cx, cy) {
    const p = toBoard(cx, cy);
    return drawingAt(session.doc(INK_DOC).strokes(), p.x * INK_UNIT, p.y * INK_UNIT, (12 / zoom) * INK_UNIT);
  }
  /** A tap on the board where no card is: the drawing there is taken in hand (전체 and 이동). True when there was one. */
  function pickDrawing(cx, cy) {
    if ((mode !== "all" && mode !== "move") || readOnly() || pen.tool) return false;
    const ids = drawingUnder(cx, cy);
    if (!ids.length) return false;
    if (picked?.adding) {
      const had = ids.some((i) => picked.strokes.has(i));
      for (const i of ids) had ? picked.strokes.delete(i) : picked.strokes.add(i);
    } else picked = { cards: new Set(), strokes: new Set(ids), adding: false };
    selected = null;
    draw();
    return true;
  }

  // ---- 크기 (ui/size-frame.js): the corners of what is in hand --------------------------
  const lettersOf = (el) => parseFloat(getComputedStyle(el.querySelector(".card-text") || el).fontSize) || 16;
  function wearSize(el, px) {
    el.classList.toggle("sized", !!px);
    if (px) el.style.setProperty("--fs", px + "px");
    else el.style.removeProperty("--fs");
  }
  /** What a pull on the frame would change: the chosen card, the things taken together, or what the 올가미 holds. */
  function inHand() {
    if (readOnly() || writer || cutting || pen.tool || mode === "link" || mode === "write") return null;
    if (picked) return { ...pickedHolds(), loop: null };
    if (selected) {
      const item = board.item(selected);
      return item && !item.removed ? { cards: [item], strokes: [], loop: null } : null;
    }
    const loop = lassoing() && !drawingLoop && !loopDrag?.moving ? theLoop() : null;
    return loop ? { ...loopHolds(loop.id), loop } : null;
  }
  const cardEl = (id) => content.querySelector(`.card[data-id="${id}"]`);
  /** The box round it all, in board pixels: [x0, y0, x1, y1]. */
  function boxOfHand(held, going = null) {
    let box = null;
    const alone = aloneIn(held);
    for (const c of held.cards) {
      const el = cardEl(c.id);
      if (!el) continue;
      // (Where it lies is what the board says, or `going` while it is pulled; only how high words and a recording come out is measured.)
      const { x, y, w } = going?.[c.id] || c;
      const [wide, tall] = c.kind === "photo" ? [w * sx, photoTall({ ...c, w })] : [el.offsetWidth, el.offsetHeight];
      // (One by itself is framed upright and the frame turned with it; among others it counts as it lies.)
      box = boxAround(box, boxTurned([x * sx, y, x * sx + wide, y + tall], alone ? 0 : turnOf(c)));
    }
    const ink = session.doc(INK_DOC);
    for (const id of held.strokes) {
      const s = ink.get(id);
      if (s && s.b !== "erase") box = boxAround(box, strokeBox(s).map((v) => v / INK_UNIT));
    }
    return box;
  }
  // (By two fingers: not where it covers most of what one sees, nor in a board stretched sideways, nor in 자르기. They zoom the board.)
  const sizer = sizeFrame({ begin: (at) => { plane.settle(); return cutter ? takeForCut() : takeForSize(at); }, straight: () => straighten(), tapped: (x, y) => tapFilm(selected, x, y), per: () => plane.per, two: () => !cutter && sx === 1 && !coversView() });
  plane.over.append(sizer.el);
  surface.append(plane.over);
  /** What is in hand as one thing that may stand turned: a card by itself (not a recording: its length across is its time). */
  const aloneIn = (held) => (held.cards.length === 1 && !held.strokes.length && !held.loop ? held.cards[0] : null);
  const turnOf = (c) => (c && c.kind !== "song" ? (c.turn || 0) / 10 : 0);
  const mayTurn = (held) => sx === 1 && (held.strokes.length > 0 || held.cards.some((c) => c.kind !== "song"));
  // What friends have in hand, as it goes, and what I have, to them.
  let holds = null;
  const openRoom = () => {
    const v = inView();
    const r = surface.getBoundingClientRect();
    const [x, y, k] = [r.left + plane.x, r.top + plane.y, plane.per];
    return { left: (v.left - x) / k, top: (v.top - y) / k, right: (v.right - x) / k, bottom: (v.bottom - y) / k };
  };
  /** What lies over the cards, laid for the zoom they are painted at now. */
  function layOver() {
    // (However far the board is, its lines are as wide on the screen as it takes to see them: theme.css.)
    const far = String(Math.round(1000 / zoom) / 1000);
    if (lines.style.getPropertyValue("--far") !== far) {
      lines.style.setProperty("--far", far);
      if (mode === "link" || mode === "song") drawLines();
    }
    placeFrame();
    if (friendFrames.size) standFriends();
  }
  /** How the frame goes round what is in hand: a song's length across is its time, so by itself it is pulled at its right end only. */
  const frameOf = (one) => ({
    corners: one?.kind !== "song", side: !!one && one.kind !== "photo", room: openRoom(),
    // (A recording's glass has the line on its own wall; anything else, or several, has it a little way off, outside a photo's own line.)
    round: one?.kind === "song" ? null : one?.kind === "photo" && one.round !== false ? (remPx() * 0.75 + RIM) * plane.painted : 0,
    rim: one && one.kind !== "photo" ? 0 : RIM * plane.painted,
  });
  function placeFrame() {
    if (sizer.pulling) return;
    const held = inHand();
    const box = held && boxOfHand(held);
    content.classList.toggle("framed", !!box);
    if (cutter && (!held || aloneIn(held)?.id !== cutter.id)) endCut();
    if (!box) {
      framed = "";
      return void sizer.stand(null);
    }
    const one = aloneIn(held);
    sizer.stand(plane.onto(box), { ...frameOf(one), turn: turnOf(one), turns: mayTurn(held), part: !!cutter });
    // Round something else than before, the line comes to it.
    const now = held.cards.map((c) => c.id).join() + "|" + held.strokes.length + "|" + !!cutter;
    if (now !== framed && one?.kind !== "song") sizer.play();
    framed = now;
  }
  let framed = "";

  /**
   * While a finger draws something at the edge of what one sees, the board comes along under it, so a thing grows or goes
   * beyond the screen in one pull. at(x, y, again) → how far it has gone ([x, y] px); again([x, y]) each time it goes on.
   */
  function edgeAlong() {
    const gone = [0, 0];
    const REACH = 30;
    let frame = 0;
    let last = 0;
    let to = null;
    const push = (v, lo, hi) => (v < lo || v > hi ? 0 : v < lo + REACH ? (lo + REACH - v) / REACH : v > hi - REACH ? (hi - REACH - v) / REACH : 0);
    const tick = (now) => {
      frame = 0;
      const r = inView();
      // (Over the tools and the bar it is being given away, not drawn along.)
      const inside = to && to.x >= r.left && to.x <= r.right && to.y >= r.top && to.y <= r.bottom;
      const vx = inside ? push(to.x, r.left, r.right) : 0;
      const vy = inside ? push(to.y, r.top, r.bottom) : 0;
      if (!vx && !vy) return void (last = 0);
      const ms = last ? Math.min(34, now - last) : 16;
      last = now;
      panX += vx * ms * 0.6;
      panY += vy * ms * 0.6;
      gone[0] += vx * ms * 0.6;
      gone[1] += vy * ms * 0.6;
      place();
      to.again([...gone]);
      frame = requestAnimationFrame(tick);
    };
    return {
      at(x, y, again) {
        to = { x, y, again };
        if (!frame) frame = requestAnimationFrame(tick);
        return [...gone];
      },
      stop() { to = null; cancelAnimationFrame(frame); frame = 0; },
    };
  }

  // In line with a neighbour (a side or a middle): a fine line says so, and it comes the last little way. Only when nearly
  // there, so nothing is ever held fast (the owner, 26 December, of a thing that locked as it was made larger: "자유도 있게").
  const NEAR = 4;
  const lineMarks = ["v", "h"].map((way) => h("i", { class: "line-up " + way, hidden: true, "aria-hidden": "true" }));
  plane.over.append(...lineMarks);
  let wasInLine = "";
  function neighbours(ids) {
    const v = inView();
    const a = toBoard(v.left, v.top);
    const b = toBoard(v.right, v.bottom);
    const out = [];
    for (const el of content.querySelectorAll(".card")) {
      const item = ids.has(el.dataset.id) ? null : board.item(el.dataset.id);
      if (!item) continue;
      const box = boxTurned([el.offsetLeft, el.offsetTop, el.offsetLeft + el.offsetWidth, el.offsetTop + el.offsetHeight], turnOf(item));
      if (box[2] > a.x && box[0] < b.x && box[3] > a.y && box[1] < b.y) out.push(box);
    }
    return out.slice(-80);
  }
  function showInLine(got) {
    const now = [got?.v?.[0], got?.h?.[0]].join();
    if (now !== wasInLine && now !== ",") buzz(5);
    wasInLine = now === "," ? "" : now;
    const [v, l] = lineMarks;
    v.hidden = !got?.v;
    l.hidden = !got?.h;
    if (got?.v) { const s = plane.onto([got.v[0], got.v[1], got.v[0], got.v[2]]); Object.assign(v.style, { transform: `translate(${s.x}px, ${s.y - 8}px)`, height: s.h + 16 + "px" }); }
    if (got?.h) { const s = plane.onto([got.h[1], got.h[0], got.h[2], got.h[0]]); Object.assign(l.style, { transform: `translate(${s.x - 8}px, ${s.y}px)`, width: s.w + 16 + "px" }); }
  }

  /**
   * The things in hand under a pull (core/hold.js): larger, smaller, turned, or taken by two fingers all at once; shown as
   * they go, put down as one undo step.
   */
  function takeForSize(by = "") {
    const held = inHand();
    const box = held && boxOfHand(held);
    if (!box) return null;
    const ink = session.doc(INK_DOC);
    const cards = held.cards.map((c) => {
      const el = cardEl(c.id);
      const css = getComputedStyle(el);
      return {
        id: c.id, kind: c.kind, x: c.x, y: c.y, w: c.w, h: c.kind === "photo" ? photoTall(c) : el.offsetHeight, turn: turnOf(c), el, fs: c.kind === "note" ? lettersOf(el) : 0,
        rim: c.kind === "note" && css.boxSizing === "border-box" ? ["paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth"].reduce((n, k) => n + (parseFloat(css[k]) || 0), 0) : 0,
      };
    });
    const strokeIds = new Set(held.strokes);
    const loop = held.loop;
    const one = aloneIn(held) && cards[0];
    const mid = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
    const others = neighbours(new Set(cards.map((c) => c.id)));
    const edge = edgeAlong();
    let now = null; // what to write when it is let go: a pull, or { side } (how wide)
    // How far it may go: letters 4 to 800 px, a photo from 60 px, a line no thicker than the document takes.
    let least = 0.05;
    let most = 40;
    for (const c of cards) {
      least = Math.max(least, (c.kind === "note" ? 4 / c.fs : 0), 60 / c.w);
      most = Math.min(most, 20000 / c.w, c.fs ? 800 / c.fs : 40);
    }
    for (const id of strokeIds) most = Math.min(most, GROWN_MAX / lineWidth(ink.get(id)));
    least = Math.min(1, least);
    most = Math.max(1, most);
    /** Lays a card where the pull takes it, and says where that is. */
    const lay = (c) => {
      const k = now?.k ?? 1;
      const to = { x: c.x, y: c.y, w: now?.side ?? c.w, fs: c.fs, turn: c.turn };
      if (now && !now.side) {
        to.w = c.kind === "note" ? (c.w - c.rim) * k + c.rim : c.w * k;
        to.fs = c.fs * k;
        if (c.kind !== "song") to.turn = one ? clickTurn(c.turn + (now.r || 0), now.near ?? 4) : evenTurn(c.turn + (now.r || 0));
      }
      c.el.style.width = to.w + "px";
      if (c.fs && now && !now.side) wearSize(c.el, to.fs);
      if (now && (now.r || c.turn)) {
        // Turned, it goes by its middle; the corner that stays does so however its words have fallen.
        const tall = c.kind === "photo" ? c.h * (to.w / c.w) : c.el.offsetHeight;
        let m = now.side ? [c.x + c.w / 2, c.y + c.h / 2] : pulled(c.x + c.w / 2, c.y + c.h / 2, now);
        const stays = now.side ? [1, 1] : one && now.stays;
        if (stays) {
          const f = now.side ? add([c.x + c.w / 2, c.y + c.h / 2], spun(-c.w / 2, -c.h / 2, c.turn)) : [now.ax, now.ay];
          m = add(f, spun((stays[0] * to.w) / 2, (stays[1] * tall) / 2, to.turn));
        }
        to.x = m[0] - to.w / 2;
        to.y = m[1] - tall / 2;
      } else if (now && !now.side) [to.x, to.y] = pulled(c.x, c.y, now);
      c.el.style.left = to.x + "px";
      c.el.style.top = to.y + "px";
      c.el.style.rotate = to.turn ? to.turn + "deg" : "";
      return to;
    };
    const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
    const pulledLoop = () => { const out = loop.pts.slice(); for (let i = 0; i < out.length; i += 2) [out[i], out[i + 1]] = pulled(out[i], out[i + 1], now); return out; };
    const inkPull = () => ({ k: now.k ?? 1, r: now.r || 0, ax: now.ax * INK_UNIT, ay: now.ay * INK_UNIT, dx: (now.dx || 0) * INK_UNIT, dy: (now.dy || 0) * INK_UNIT });
    const show = () => {
      const moving = {};
      for (const c of cards) moving[c.id] = lay(c);
      const pull = now && !now.side;
      if (loop && pull) loopDrag = { id: loop.id, dx: 0, dy: 0, pts: pulledLoop() };
      if (strokeIds.size && pull) boardInk.shift = { ids: strokeIds, ...inkPull() };
      drawLassos();
      drawLines(moving);
      inkSoon();
      // (Taken by two fingers: nothing to hold it by is in the way of them.)
      const opts = { ...frameOf(one && board.item(one.id)), turns: by !== "two" && mayTurn(held) };
      const grown = pull && (now.k ?? 1) !== 1;
      const tell = (b, turn) => holds?.mine({
        cards: cards.map((c) => [c.id, { ...moving[c.id], fs: grown ? moving[c.id].fs : 0 }]), box: [b[0], b[1], b[2] - b[0], b[3] - b[1]], turn, strokes: strokeIds, pull: strokeIds.size && pull ? inkPull() : null,
      });
      if (one || !pull) {
        const b = boxOfHand(held, moving);
        const turn = one ? moving[one.id].turn : 0;
        tell(b, turn);
        return void sizer.stand(plane.onto(b), { ...opts, turn });
      }
      // Several: the frame goes as they do.
      const m = pulled(...mid, now);
      const w = ((box[2] - box[0]) * (now.k ?? 1)) / 2;
      const tall = ((box[3] - box[1]) * (now.k ?? 1)) / 2;
      tell([m[0] - w, m[1] - tall, m[0] + w, m[1] + tall], now.r || 0);
      sizer.stand(plane.onto([m[0] - w, m[1] - tall, m[0] + w, m[1] + tall]), { ...opts, turn: now.r || 0 });
    };
    const rest = () => { edge.stop(); showInLine(null); loopDrag = null; boardInk.shift = null; };
    return {
      least, most,
      along: (x, y, again) => edge.at(x, y, again),
      scale(k, right, low) {
        const [sxn, syn] = [right ? 1 : -1, low ? 1 : -1];
        const turn = one?.turn || 0;
        // The corner that stays, where it is on the board.
        const fix = one ? add([one.x + one.w / 2, one.y + one.h / 2], spun((sxn * one.w) / 2, (syn * one.h) / 2, turn)) : [right ? box[2] : box[0], low ? box[3] : box[1]];
        let got = null;
        if (!turn) {
          // The corner under the finger comes into line with a neighbour when it nearly is.
          const at = (v) => [pulled(box[0], box[1], v), pulled(box[2], box[3], v)].flat();
          got = lineUp(at({ k, ax: fix[0], ay: fix[1] }), others, NEAR / zoom, { xs: [right ? 0 : 2], ys: [low ? 0 : 2] });
          const w = box[2] - box[0];
          const tall = box[3] - box[1];
          const byX = got.dx ? k + (right ? -got.dx : got.dx) / w : got.v ? k : null;
          const byY = got.dy ? k + (low ? -got.dy : got.dy) / tall : got.h ? k : null;
          const to = byX !== null && (byY === null || Math.abs(byX - k) <= Math.abs(byY - k)) ? "v" : byY !== null ? "h" : null;
          if (to) k = clamp(to === "v" ? byX : byY, least, most);
          got = to ? { [to]: got[to] } : null;
        }
        now = { k, ax: fix[0], ay: fix[1], stays: [-sxn, -syn] };
        show();
        showInLine(got);
      },
      side(px) {
        now = { side: Math.round(clamp(px / plane.painted, 60, 20000)) };
        show();
      },
      /** Turned by so many degrees; → the angle it has now (of several: how far they have turned). */
      turn(deg) {
        now = { k: 1, r: one ? deg : clickTurn(deg), ax: mid[0], ay: mid[1] };
        if (one) now.r = clickTurn(one.turn + deg) - one.turn;
        const at = one ? clickTurn(one.turn + deg) : now.r;
        if (at % 45 === 0 && straightAt !== at) buzz(6);
        straightAt = at % 45 === 0 ? at : null;
        show();
        return at;
      },
      /** Held by two fingers: grown, turned and taken along all at once. */
      pinch({ k, r, from: a, to: b }) {
        const [from, to] = [a, b].map((p) => { const at = toBoard(...p); return [at.x, at.y]; });
        const turn = one ? clickTurn(one.turn + r, 6) - one.turn : clickTurn(r, 6);
        now = { k: clamp(k, least, most), r: mayTurn(held) ? turn : 0, ax: from[0], ay: from[1], dx: to[0] - from[0], dy: to[1] - from[1] };
        show();
      },
      drop() {
        const last = now;
        const laid = last && cards.map((c) => [c, lay(c)]);
        rest();
        holds?.letGo(last);
        if (!last || (!last.side && (last.k ?? 1) === 1 && !last.r && !last.dx && !last.dy)) return void draw();
        now = last;
        const atoms = [];
        const put = (doc, made) => {
          if (!made.ops.length) return made;
          session.commit(doc, made.ops);
          atoms.push(...(doc === "board" ? made.atoms : made.atoms.map((a) => ({ ...a, doc }))));
          return made;
        };
        for (const [c, to] of laid) {
          const turn = Math.round(evenTurn(to.turn) * 10);
          put("board", setItemOps(session.clock, board, c.id, {
            ...(now.side && !c.turn ? {} : { x: to.x, y: to.y }), w: clamp(c.kind === "note" ? Math.ceil(to.w) : to.w, 60, 20000),
            ...(c.fs && !now.side ? { fs: clamp(to.fs * 10, 40, 8000) } : {}), ...(turn !== Math.round(c.turn * 10) ? { turn } : {}),
          }));
        }
        if (strokeIds.size && !now.side) {
          const made = put(INK_DOC, pullStrokesOps(session.clock, ink, held.strokes, inkPull(), session.memberId));
          if (picked) picked.strokes = new Set(made.ids);
        }
        if (loop && !now.side) loopRedrawn(loop.id, put("board", redrawLassoOps(session.clock, board, loop.id, pulledLoop(), session.memberId)).id);
        record(atoms);
        draw();
        inkSoon();
      },
      cancel() {
        now = null;
        rest();
        holds?.letGo();
        for (const c of cards) wearSize(c.el, board.item(c.id)?.fs ? board.item(c.id).fs / 10 : null);
        draw();
        inkSoon();
      },
    };
  }
  let straightAt = null;
  /** 두 번 톡: upright again. */
  function straighten() {
    const one = inHand() && aloneIn(inHand());
    if (!one?.turn) return;
    apply(setItemOps(session.clock, board, one.id, { turn: 0 }));
    buzz(6);
  }

  // ---- 자르기: how much of a photo is seen ----
  // The whole picture shows faintly behind the part that is kept; its sides and corners are drawn in or out, and the picture is
  // moved under them. Nothing is thrown away: it can be drawn out again at any time.
  let cutter = null; // { id, ghost }
  function startCut(id) {
    const item = board.item(id);
    if (!item || item.kind !== "photo") return;
    films.get(id)?.rest();
    cutter = { id, ghost: h("img", { class: "cut-ghost", src: photoShown.get(item.data.file)?.url || item.data.src, alt: "", draggable: "false" }) };
    cardEl(id)?.append(cutter.ghost);
    cardEl(id)?.classList.add("cutting");
    reveal(id);
    placeMenu(true);
    placeFrame();
  }
  function endCut() {
    if (!cutter) return;
    const el = cardEl(cutter.id);
    cutter.ghost.remove();
    el?.classList.remove("cutting");
    cutter = null;
    if (menu) menu.view = "main";
    placeMenu(true);
    placeFrame();
  }
  function takeForCut() {
    const item = board.item(cutter.id);
    const el = cardEl(cutter.id);
    if (!item || !el) return null;
    const from = item.cut || WHOLE;
    // The whole picture's size on the board, and the middle of the part.
    const W = (item.w * 1000) / (from[2] - from[0]);
    const H = (W * item.data.h) / item.data.w;
    const turn = turnOf(item);
    const mid = [item.x + item.w / 2, item.y + photoTall(item) / 2];
    let now = null;
    const lay = (still = false) => {
      const w = ((now[2] - now[0]) * W) / 1000;
      const tall = ((now[3] - now[1]) * H) / 1000;
      // The picture stays where it lies and its window changes; moved under it, the window stays.
      const off = still ? [0, 0] : spun(((now[0] + now[2] - from[0] - from[2]) * W) / 2000, ((now[1] + now[3] - from[1] - from[3]) * H) / 2000, turn);
      const to = { x: mid[0] + off[0] - w / 2, y: mid[1] + off[1] - tall / 2, w };
      Object.assign(el.style, { left: to.x + "px", top: to.y + "px", width: w + "px" });
      wearCut(el, item, now);
      sizer.stand(plane.onto([to.x, to.y, to.x + w, to.y + tall]), { turn, part: true });
      holds?.mine({ cards: [[item.id, { ...to, turn, cut: isWhole(now) ? null : now }]], box: [to.x, to.y, w, tall], turn });
      return to;
    };
    let moved = false;
    const on = (dx, dy) => [dx / zoom / W, dy / zoom / H];
    return {
      least: 0, most: 1,
      cut(x, y, dx, dy) { now = cutPulled(from, x, y, ...on(dx, dy)); moved = false; lay(); },
      /** The picture under its window (the card itself is drawn). */
      slide(dx, dy) { const [a, b] = on(...spun(dx, dy, -turn)); now = cutMoved(from, -a, -b); moved = true; lay(true); },
      drop() {
        if (!now || now.join() === from.join()) return void (holds?.letGo(), draw());
        const to = lay(moved);
        apply(setItemOps(session.clock, board, item.id, { x: to.x, y: to.y, w: clamp(to.w, 60, 20000), cut: isWhole(now) ? null : now }));
        holds?.letGo(now);
      },
      cancel() { now = null; holds?.letGo(); draw(); },
    };
  }
  /** The loop was made again (another id): what was chosen for it goes on. */
  function loopRedrawn(id, now) {
    if (!now) return;
    if (repeating.delete(id)) repeating.add(now);
    if (soloLasso === id) soloLasso = now;
    if (loopKinds.has(id)) loopKinds.set(now, loopKinds.get(id));
    if (focusLoop === id) focusLoop = now;
  }

  const KIND_NAMES = { all: "전체", song: "곡", note: "글", draw: "그림" };
  const kindOf = (id) => loopKinds.get(id) || "all";

  /** What a loop holds of a kind: { cards, strokes } (drawings count for 그림 and 전체). */
  function loopHolds(id, kind = kindOf(id)) {
    if (id === PICKED) return pickedHolds();
    const loop = board.lassos().find((l) => l.id === id);
    if (!loop) return { cards: [], strokes: [] };
    const cards = itemsInLoop(board, id).filter((c) => kind === "all" || (kind === "song" && c.kind === "song") || (kind === "note" && c.kind === "note") || (kind === "draw" && c.kind === "photo"));
    return { cards, strokes: kind === "all" || kind === "draw" ? linesIn(loop) : [] };
  }

  /** The drawn lines in a loop, looked for again only when the drawing or the loop changes (a full board has thousands of points). */
  function linesIn(loop) {
    const ink = session.doc(INK_DOC);
    const key = [loop.id, loop.pts[0], loop.pts[1], ink.version].join("|");
    if (linesHeld?.key !== key) linesHeld = { key, ids: strokesInLoop(ink.strokes(), loop.pts, INK_UNIT, loop.also) };
    return linesHeld.ids;
  }
  let linesHeld = null;

  /**
   * 색: what the loop works on (its 곡·글·그림·전체) takes the colour, and the loop's line with it
   * ("내 고유색을 바꾸는 게 아니라 그냥 거기 색깔을": a person's own colour never changes, only these
   * things'). 기본 gives each back its own (a recording its maker's colour); drawings keep theirs then.
   * One undo step.
   */
  function tintLasso(id, tint) {
    if (readOnly()) return;
    const held = loopHolds(id);
    const atoms = [];
    for (const made of [...held.cards.map((c) => setItemOps(session.clock, board, c.id, { tint })), tintLassoOps(session.clock, board, id, tint)]) {
      if (!made?.ops?.length) continue;
      session.commit("board", made.ops);
      atoms.push(...made.atoms);
    }
    if (tint !== null && held.strokes.length) {
      const made = recolorStrokesOps(session.clock, session.doc(INK_DOC), held.strokes, memberColor(tint, currentTheme()), session.memberId);
      if (made.ops.length) {
        session.commit(INK_DOC, made.ops);
        atoms.push(...made.atoms.map((a) => ({ ...a, doc: INK_DOC })));
      }
    }
    if (id === PICKED && picked) picked.strokes = new Set([...held.strokes, ...atoms.filter((a) => a.k === "ink+").map((a) => a.s)]);
    record(atoms);
    draw();
    inkSoon();
  }

  /** 정리: the cards inside in one row from the left, tops even, and the loop drawn again round them. */
  function tidyLasso(id) {
    const loop = board.lassos().find((l) => l.id === id);
    const cards = loopHolds(id).cards;
    if (!loop || !cards.length) return;
    // Measured as they stand on screen (song cards stretch with sx), then put back in board units.
    const boxes = cards.map((c) => {
      const el = content.querySelector(`.card[data-id="${c.id}"]`);
      return { id: c.id, x: c.x * sx, y: c.y, w: el ? el.offsetWidth : widthOf(c), h: el ? el.offsetHeight : 60 };
    });
    const placed = rowLayout(boxes, 24);
    const made = placed.map((p) => setItemOps(session.clock, board, p.id, { x: Math.round(p.x / sx), y: p.y }));
    const size = new Map(boxes.map((b) => [b.id, b]));
    const pad = 22;
    const x0 = placed[0].x - pad;
    const y0 = placed[0].y - pad;
    const x1 = Math.max(...placed.map((p) => p.x + size.get(p.id).w)) + pad;
    const y1 = Math.max(...placed.map((p) => p.y + size.get(p.id).h)) + pad;
    const atoms = [];
    for (const m of made) {
      if (!m.ops.length) continue;
      session.commit("board", m.ops);
      atoms.push(...m.atoms);
    }
    const gone = removeLassoOps(session.clock, board, id);
    session.commit("board", gone.ops);
    atoms.push(...gone.atoms);
    const again = lassoOps(session.clock, board, boxLoop(Math.round(x0 / sx), y0, Math.round(x1 / sx), y1, 22), session.memberId);
    if (again.ops.length) {
      session.commit("board", again.ops);
      atoms.push(...again.atoms);
      if (loop.tint != null) {
        const t = tintLassoOps(session.clock, board, again.id, loop.tint);
        session.commit("board", t.ops);
        atoms.push(...t.atoms);
      }
      if (repeating.delete(id)) repeating.add(again.id);
      if (soloLasso === id) soloLasso = again.id;
      if (loopKinds.has(id)) loopKinds.set(again.id, loopKinds.get(id));
      if (focusLoop === id) focusLoop = again.id;
    }
    record(atoms);
    draw();
  }

  /** 잇기: order lines between the song cards inside, from the left (one undo step). */
  function chainLasso(id) {
    const ids = itemsInLoop(board, id).filter((c) => c.kind === "song").sort((p, q) => p.x - q.x || p.y - q.y).map((c) => c.id);
    if (ids.length < 2) return;
    linkChain(ids);
    linkFrom = null;
    draw();
  }

  /** 음소거: every song inside goes quiet; when all are quiet, 소리 켜기 brings them back. */
  function muteLasso(id) {
    const songs = itemsInLoop(board, id).filter((c) => c.kind === "song");
    const mute = songs.some((c) => !c.muted);
    applyAll(songs.filter((c) => !!c.muted !== mute).map((c) => setItemOps(session.clock, board, c.id, { muted: mute })));
  }

  /** 반복: the loop's ▶ goes round and round until it is stopped (on this device). Turning it on plays it. */
  function toggleRepeat(id) {
    if (repeating.delete(id)) return void draw();
    repeating.add(id);
    draw();
    if (!(soloLasso === id && player?.playing) && starting?.loop !== id) playLasso(id);
  }

  /** The cards as they stand relative to each other, ready to be put down elsewhere. */
  /** Where a copy came from, for 비서's 바구니. */
  function fromHere() {
    return { room: session.roomId, name: roomEntry(app.store, session.roomId)?.name || "", kind: "creative-board" };
  }

  /** The cards (and drawings) as they stand to each other, ready to be put down elsewhere. */
  function copyLasso({ cards: items, strokes = [] }, { quiet = false } = {}) {
    const ink = session.doc(INK_DOC);
    const lines = strokes.map((sid) => ink.get(sid)).filter(Boolean);
    if (!items.length && !lines.length) {
      toast(root, "올가미 안에 고른 것이 없어요");
      return false;
    }
    // The group's corner, in board pixels (drawings count in INK_UNITs).
    const xs = [...items.map((i) => i.x), ...lines.flatMap((l) => l.pts.filter((_, k) => k % 3 === 0).map((v) => v / INK_UNIT))];
    const ys = [...items.map((i) => i.y), ...lines.flatMap((l) => l.pts.filter((_, k) => k % 3 === 1).map((v) => v / INK_UNIT))];
    const x0 = Math.min(...xs);
    const y0 = Math.min(...ys);
    for (const i of items) if (i.kind === "photo") keepPhoto(i.data?.file);
    copyItem(app.store, {
      kind: "board-items",
      items: items.map((i) => ({ kind: i.kind, dx: i.x - x0, dy: i.y - y0, data: i.kind === "note" ? { text: i.text || "" } : i.data, ...keepOf(i) })),
      strokes: lines.map((l) => ({ pts: l.pts.map((v, k) => (k % 3 === 0 ? Math.round(v - x0 * INK_UNIT) : k % 3 === 1 ? Math.round(v - y0 * INK_UNIT) : v)), c: l.c, w: l.w, ...(l.z ? { z: l.z } : {}), b: l.b || "pen", ...(l.s ? { s: l.s } : {}), ...(l.n !== undefined ? { n: l.n } : {}), ...(l.q ? { q: 1 } : {}) })),
    }, fromHere());
    if (!quiet) toast(root, `${items.length + lines.length}개를 복사했어요 · 비서 바구니에도 있어요`, 2800);
    draw(); // 붙이기 comes up beside it
    return true;
  }

  function deleteLasso({ cards: items, strokes = [] }) {
    if ((!items.length && !strokes.length) || readOnly()) return void toast(root, "올가미 안에 고른 것이 없어요");
    const atoms = [];
    for (const i of items) {
      const made = removeItemOps(session.clock, board, i.id);
      session.commit("board", made.ops);
      atoms.push(...made.atoms);
    }
    for (const sid of strokes) {
      const made = eraseOps(session.clock, session.doc(INK_DOC), sid);
      session.commit(INK_DOC, made.ops);
      atoms.push(...made.atoms.map((a) => ({ ...a, doc: INK_DOC })));
    }
    record(atoms);
    draw();
    inkSoon();
    toast(root, `${items.length + strokes.length}개를 지웠어요. 되돌리기로 살릴 수 있어요`, 3200);
  }

  /** 붙여넣기 into a loop: what was copied goes to the right of what the loop holds, and the loop goes round it all. */
  function pasteIntoLoop(id) {
    const loop = board.lassos().find((l) => l.id === id);
    if (!loop || readOnly()) return;
    const newest = newestOf(app.store, ["board-items", "song-clip"]);
    const group = newest?.kind === "board-items" ? newest : null;
    const clip = newest?.kind === "song-clip" ? newest : null;
    if (!group && !clip) return void toast(root, "복사한 것이 없어요");
    const list = group ? group.items : [{ kind: "song", dx: 0, dy: 0, data: cardFromClip(clip), speed: clip.speed, tint: clip.tint }];
    const inside = itemsInLoop(board, id);
    const boxes = inside.map((c) => {
      const el = content.querySelector(`.card[data-id="${c.id}"]`);
      return { x: c.x, y: c.y, w: (el ? el.offsetWidth : widthOf(c)) / sx, h: el ? el.offsetHeight : 60 };
    });
    let x0, y0, x1, y1;
    if (boxes.length) {
      x0 = Math.min(...boxes.map((b) => b.x)); y0 = Math.min(...boxes.map((b) => b.y));
      x1 = Math.max(...boxes.map((b) => b.x + b.w)); y1 = Math.max(...boxes.map((b) => b.y + b.h));
    } else {
      x0 = Math.min(...loop.pts.filter((_, k) => k % 2 === 0)) + 20; y0 = Math.min(...loop.pts.filter((_, k) => k % 2 === 1)) + 20;
      x1 = x0 - 24; y1 = y0;
    }
    const at = { x: x1 + 24, y: y0 };
    const made = pasteGroup(list, { strokes: group?.strokes || [], at, quiet: true });
    if (!made) return;
    // The loop goes round what it held and what came in.
    let mx1 = x1, my1 = y1;
    for (const it of made.items) {
      const el = content.querySelector(`.card[data-id="${it.id}"]`);
      mx1 = Math.max(mx1, it.x + (el ? el.offsetWidth / sx : 200));
      my1 = Math.max(my1, it.y + (el ? el.offsetHeight : 100));
    }
    const atoms = [...made.atoms];
    const gone = removeLassoOps(session.clock, board, id);
    session.commit("board", gone.ops);
    atoms.push(...gone.atoms);
    const again = lassoOps(session.clock, board, boxLoop(Math.round(Math.min(x0, at.x) - 22), Math.round(y0 - 22), Math.round(mx1 + 22), Math.round(my1 + 22), 22), session.memberId);
    if (again.ops.length) {
      session.commit("board", again.ops);
      atoms.push(...again.atoms);
      if (loop.tint != null) {
        const t = tintLassoOps(session.clock, board, again.id, loop.tint);
        session.commit("board", t.ops);
        atoms.push(...t.atoms);
      }
      if (loopKinds.has(id)) loopKinds.set(again.id, loopKinds.get(id));
      if (repeating.delete(id)) repeating.add(again.id);
      focusLoop = again.id;
    }
    record(atoms);
    draw();
    toast(root, `올가미에 ${made.items.length + made.strokes}개를 붙였어요`);
  }

  /** Takes every loop off (one undo step). */
  function removeAllLassos() {
    const ops = [];
    const atoms = [];
    for (const l of board.lassos()) {
      const made = removeLassoOps(session.clock, board, l.id);
      ops.push(...made.ops);
      atoms.push(...made.atoms);
    }
    if (!ops.length) return void toast(root, "풀 올가미가 없어요");
    stopPlaying();
    apply({ ops, atoms });
  }

  // ---- the tools on the right ------------------------------------------------------

  /** A tool. One already standing there stays the same button and changes in place: a finger on it keeps its press. */
  function railButton(id, iconName, label, onclick, { text, pressed, main = false } = {}) {
    let b = railButtons.get(id);
    if (!b) railButtons.set(id, b = h("button", { class: "rail-btn", id, type: "button" }, text ? h("span", { class: "rail-text" }) : icon(iconName), h("span", { class: "rail-cap" })));
    if (text) b.querySelector(".rail-text").textContent = text;
    else setIcon(b, iconName);
    b.querySelector(".rail-cap").textContent = label;
    b.setAttribute("aria-label", label);
    b.title = label;
    b.onclick = onclick;
    b.classList.toggle("main", main);
    if (pressed !== undefined) b.setAttribute("aria-pressed", String(pressed));
    return b;
  }

  function drawRail() {
    const s = settings();
    const can = !readOnly();
    // Built again only when what it shows changes, not on every draw.
    const key = [mode, tying, can, s.songSpeed || 1, songMode(), !!s.piano, s.lineColors || "rainbow", s.lineColor || "", JSON.stringify(writeStyle()), focusLoop, focusOff, board.lassos().length, loopLook()].join("|");
    if (rail.dataset.key === key) return;
    rail.dataset.key = key;
    const chosen = selected ? board.item(selected) : null;
    const song = chosen && !chosen.removed && chosen.kind === "song" ? chosen : null;
    const tools = {
      // (What 전체 puts on the board is behind ＋ 넣기.)
      all: [],
      move: [
        railButton("board-fit", "fit", "모두 보기", () => fitAll()),
        railButton("board-zoom-in", "zoomIn", "크게", () => zoomAt(1.25)),
        railButton("board-zoom-out", "zoomOut", "작게", () => zoomAt(1 / 1.25)),
      ],
      // 글쓰기: a tap writes there; the colour and size of the words (the ones being written too).
      write: [
        can && writeColorButton(),
        can && railButton("write-size", null, "글 크기", () => setWriteStyle({ size: (writeStyle().size % 3) + 1 }), { text: ["작게", "보통", "크게"][writeStyle().size - 1] }),
      ],
      link: [
        ...(can ? [["next", "tie", "차례"], ["with", "together", "같이"]] : []).map(([k, sign, name]) => railButton("tie-" + k, sign, name, () => { tying = k; linkFrom = null; draw(); }, { pressed: tying === k })),
        railButton("order-list", "ordered", "잇기 창", () => openJoin()),
        railButton("order-slots", "slots", "순서 칸", () => openSlots()),
        lineColorsButton(LINE_STYLES[s.lineColors] ? s.lineColors : "rainbow"),
        can && railButton("unlink-all", "eraser", "줄 지우기", () => unlinkAll()),
      ],
      song: [
        railButton("order-list", "ordered", "잇기 창", () => openJoin()),
        railButton("stretch-in", "stretch", "늘이기", () => stretchChosen(1.4)),
        railButton("stretch-out", "squeeze", "줄이기", () => stretchChosen(1 / 1.4)),
        railButton("board-speed", null, "빠르기", () => nextSpeed(), { text: (s.songSpeed || 1) + "×" }),
        !!s.piano && railButton("board-sound-mode", { original: "wave", both: "mixed" }[songMode()] || "note", { original: "원본", both: "둘 다" }[songMode()] || "피아노", () => toggleSoundMode()),
        // With a loop in hand: only its part (pressed), or the whole board.
        !!focusLoop && railButton("song-focus", "lasso", "올가미만", () => { focusOff = !focusOff; draw(); }, { pressed: !focusOff }),
      ],
      lasso: loopTools(),
    }[mode];
    railTools = tools.filter(Boolean);
    placePieces();
    // Choosing a colour or size keeps the words being written in focus (and the keyboard up).
    for (const id of ["write-color", "write-size"]) if (railButtons.has(id)) railButtons.get(id).onpointerdown = (e) => e.preventDefault();
  }

  // ---- a chosen card's tools: the bar at the foot holds them (ui/room-hand.js) -------------

  /**
   * What is chosen takes the bar: its tools, in one order for every kind of card (hear it, cut it, its look, copy, away),
   * only those that can be used now; a line over the bar says what needs saying (where its original stands, whose it is).
   * It never lies over a card (the owner, 12 December: "녹음이나 뭐시기를 터치하면 맨 왼쪽에 뜨니?"; 25 December, of a menu whose
   * 지우기 stood alone on a second line).
   */
  function placeMenu(build) {
    if (picked && !cutting && mode !== "link") return void placeTogether(build);
    const item = selected ? board.item(selected) : null;
    if (menu?.together) letMenu();
    if (!item || item.removed || cutting || mode === "link") {
      if (!menu) return;
      menu.stopGuard?.();
      menu = null;
      hand.hold(null);
      hand.say(null);
      return;
    }
    if (menu && !build) return;
    if (!menu) {
      menu = h("div", { id: "card-menu", role: "toolbar", "aria-label": "고른 카드" });
      // A tap on the empty board only lets the card go; one on another card chooses that card at
      // once (the card itself and the tool bars still work).
      menu.stopGuard = closeOnOutside(
        (t) => menu?.contains(t) || sizer.el.contains(t) || !!t.closest?.(".film-wide") || !!content.querySelector(`.card[data-id="${selected}"]`)?.contains(t),
        () => { selected = null; draw(); }, menu, (t) => !!t.closest?.(".card[data-id]"));
    }
    if (menu.forItem !== item.id) {
      menu.forItem = item.id;
      menu.view = "main";
    }
    const coming = item.kind === "song" ? originalLine(item) : item.data?.video ? filmWords(app, item.data.video) : "";
    const lies = item.kind === "song" ? {} : liesOn(item);
    const key = [item.id, item.kind, !!item.muted, playsAlone(item.id), readOnly(), item.color, item.size, item.tint, item.speed, item.chords !== false, mode === "song", menu.view, songMode(), !!settings().piano, item.data?.notes?.length || 0, item.frame, item.round, coming, currentTheme(), cutter?.id === item.id, !isWhole(item.cut), lies.over, lies.under].join("|");
    if (menu.dataset.key === key) return;
    menu.dataset.key = key;
    const can = !readOnly();
    const tool = toolsIn(menu);
    const set = (fields) => { menu.view = "main"; apply(setItemOps(session.clock, board, item.id, fields)); };
    const see = (view) => { menu.view = view; placeMenu(true); };
    const back = () => tool("card-back", "back", "뒤로", () => see("main"), { cls: "back" });
    const dot = (data, color, on, label, pick) => h("button", { type: "button", class: "menu-dot", data, "aria-label": label, title: label, "aria-pressed": String(on), style: { background: color }, onclick: (e) => { e.stopPropagation(); pick(); } });
    // Whose it is, so a colour that is a person's is not taken for theirs (the owner: "색깔 들어가면은 누구 건지도").
    const owner = session.room.member(item.by)?.name || "누군가";
    const whose = (i) => session.room.members().filter((m) => m.color === i).map((m) => m.name);
    const tint = () => can && tool("card-tint", { color: item.tint != null ? memberColor(item.tint, currentTheme()) : colorOf(item.by) }, "색", () => see("tints"));
    const copy = (fn) => tool("card-copy", "copy", "복사", fn);
    const cut = (fn) => can && tool("card-cutout", "cut", "잘라내기", () => cutOut(fn));
    // 함께: the next taps take more in, to move, size, colour or copy them as one.
    const more = () => can && tool("card-with", "gather", "함께", () => pickMore([item.id]), { label: "다른 것도 함께 고르기" });
    const away = () => can && tool("card-delete", "trash", "지우기", () => removeSelected());
    // Over and under, only where it lies on another and that would change something.
    const overUnder = () => [
      can && lies.over && tool("card-over", "toFront", "앞으로", () => apply(stackOps(session.clock, board, [item.id], 1)), { label: "겹친 것 앞으로" }),
      can && lies.under && tool("card-under", "toBack", "뒤로", () => apply(stackOps(session.clock, board, [item.id], -1)), { label: "겹친 것 뒤로" }),
    ];
    const views = {
      // 색 for a song or a photo card: the people colours, and 기본 (whoever placed it).
      tints: () => [
        back(),
        ...PALETTE.map((_, i) => dot({ tint: String(i) }, memberColor(i, currentTheme()), (item.tint ?? null) === i, whose(i).length ? whose(i).join(", ") + "의 색" : "색 " + (i + 1), () => set({ tint: i }))),
        item.tint != null && tool("card-tint-none", "undo", "기본", () => set({ tint: null })),
      ],
      // Plain text's colours.
      colors: () => [
        back(),
        ...INK_COLORS.map((c) => dot({ textColor: c }, inkColor(c), (item.color || "black") === c, "글자 색", () => set({ color: c, tint: null }))),
      ],
      song: () => [
        tool("card-play", playsAlone(item.id) ? "stop" : "play", playsAlone(item.id) ? "멈춤" : "듣기", () => playCard(item.id)),
        can && tool("card-cut", "scissors", "분할", () => { if (cursor?.id === item.id) cutAtMs(item.id, cursor.ms); else { cutting = true; draw(); } }),
        // Its own 빠르기: the card plays that much faster (pitch kept). Its size stays as it is
        // (the owner: "빠르기를 설정하는데… 왜 크기까지 녹음 직사각형이 바뀌는지"): its head says the speed and the new length.
        can && tool("card-speed", { text: (item.speed || 1) + "×" }, "빠르기", () => set({ speed: CLIP_SPEEDS[(CLIP_SPEEDS.indexOf(item.speed || 1) + 1) % CLIP_SPEEDS.length] })),
        tint(),
        can && tool("card-mute", item.muted ? "muted" : "sound", "음소거", () => set({ muted: !item.muted }), { pressed: !!item.muted }),
        copy(() => copyCard(item.id)),
        cut(() => copyCard(item.id)),
        // (노래's own two: they stood in the bar only while no song was chosen, so they could never be pressed for one.)
        can && mode === "song" && tool("card-longer", "stretch", "늘이기", () => stretchChosen(1.4)),
        can && mode === "song" && tool("card-shorter", "squeeze", "줄이기", () => stretchChosen(1 / 1.4)),
        mode !== "song" && more(),
        away(),
        settings().piano && tool("card-sound", { original: "wave", both: "mixed" }[songMode()] || "note", { original: "원본", both: "둘 다" }[songMode()] || "피아노", () => toggleSoundMode()),
        settings().piano && tool("card-notes", "roll", "음 편집", () => editCardNotes(item.id)),
        // 화음: the harmony found under the tune, left out or brought back (only when there is some).
        can && settings().piano && item.data.notes.some((n) => n[4] === 1) && tool("card-chords", "chords", "화음", () => set({ chords: item.chords === false }), { pressed: item.chords !== false }),
      ],
      note: () => [
        can && tool("card-edit", "pen", "고치기", () => write(item.id)),
        can && tool("card-size", "textSize", ["작게", "보통", "크게"][(item.size || 2) - 1], () => set({ size: ((item.size || 2) % 3) + 1, ...(item.fs ? { fs: null } : {}) }), { label: "글자 크기" }),
        can && tool("card-color", { color: inkColor(item.color || "black") }, "색", () => see("colors")),
        ...overUnder(),
        copy(() => copyLasso({ cards: [board.item(item.id)] })),
        cut(() => copyLasso({ cards: [board.item(item.id)] }, { quiet: true })),
        more(),
        away(),
      ],
      photo: () => [
        item.data.video && tool("card-wide", "full", "크게", () => wideFilm(item)),
        can && tool("card-crop", "crop", "자르기", () => startCut(item.id), { label: "보이는 만큼 자르기" }),
        can && tool("card-frame", "frame", "테두리", () => set({ frame: !photoFramed(item) }), { pressed: photoFramed(item) }),
        // A frame's colour is all 색 changes: without a frame there is nothing to colour.
        photoFramed(item) && tint(),
        can && tool("card-round", "corner", "둥글게", () => set({ round: item.round === false }), { label: "모서리 둥글게", pressed: item.round !== false }),
        ...overUnder(),
        copy(() => copyPhoto(item.id)),
        cut(() => copyPhoto(item.id)),
        more(),
        away(),
      ],
      cut: () => [
        !isWhole(item.cut) && tool("card-uncut", "full", "전부", () => { const { x, y, w } = wholeOf(item); apply(setItemOps(session.clock, board, item.id, { x, y, w, cut: null })); }, { label: "전부 보이게" }),
        tool("card-cut-done", "check", "다 됐어요", () => endCut()),
      ],
      other: () => [tint(), away()],
    };
    const view = cutter?.id === item.id ? "cut" : views[menu.view] && menu.view !== "cut" ? menu.view : views[item.kind] ? item.kind : "other";
    menu.dataset.view = view;
    hand.hold(menu, () => setChildren(menu, views[view]().filter(Boolean)));
    hand.say(view === "tints" ? h("span", { id: "card-owner" }, h("span", { class: "hand-swatch small", style: { background: colorOf(item.by) } }), `${josa(owner, "이", "가")} 넣었어요`)
      : coming ? h("span", { id: "card-arrival", text: coming === NO_ORIGINAL && can ? coming + PUT_AGAIN : coming }) : null);
  }

  /**
   * What is touched comes over what lies on it, as a paper on a table does, for everyone (the owner, 2 January: "먼저 터치한게 앞으로 가게끔하고"). It is no
   * step of 되돌리기: nobody thinks of it as something they did. What was sent behind (뒤로) stays there until it is brought 앞으로.
   */
  function comeForward(id) {
    const item = board.item(id);
    if (!item || item.removed || readOnly() || (item.z || 0) < 0 || !liesOn(item).over) return;
    session.commit("board", stackOps(session.clock, board, [id], 1).ops);
  }

  /** Whether something lies over this card (앞으로 would change it), or under it (뒤로 would). */
  function liesOn(item) {
    const el = cardEl(item.id);
    if (!el) return {};
    const boxOf = (e, i) => boxTurned([e.offsetLeft, e.offsetTop, e.offsetLeft + e.offsetWidth, e.offsetTop + e.offsetHeight], turnOf(i));
    const mine = boxOf(el, item);
    const all = board.items();
    const place = (i) => [i.z || 0, all.indexOf(i)];
    const [z, n] = place(all.find((i) => i.id === item.id));
    const out = {};
    for (const other of all) {
      const e = other.id !== item.id && cardEl(other.id);
      if (!e) continue;
      const b = boxOf(e, other);
      if (b[0] >= mine[2] - 2 || b[2] <= mine[0] + 2 || b[1] >= mine[3] - 2 || b[3] <= mine[1] + 2) continue;
      const [oz, on] = place(other);
      if (oz > z || (oz === z && on > n)) out.over = true;
      else out.under = true;
    }
    return out;
  }
  /** Where a photo lies with all of it seen again: the part that was seen stays where it is. */
  function wholeOf(item) {
    const c = item.cut || WHOLE;
    const w = (item.w * 1000) / (c[2] - c[0]);
    const tall = (w * item.data.h) / item.data.w;
    const mid = [item.x + item.w / 2, item.y + photoTall(item) / 2];
    const off = spun(((1000 - c[0] - c[2]) * w) / 2000, ((1000 - c[1] - c[3]) * tall) / 2000, turnOf(item));
    return { x: mid[0] + off[0] - w / 2, y: mid[1] + off[1] - tall / 2, w: clamp(w, 60, 20000) };
  }

  function letMenu() {
    if (!menu) return;
    menu.stopGuard?.();
    menu = null;
    hand.hold(null);
    hand.say(null);
  }

  /** The bar while several things, or a drawing, are in hand: what can be done with all of them. */
  function placeTogether(build) {
    const held = pickedHolds();
    const many = held.cards.length + (held.strokes.length ? 1 : 0);
    if (!many && !picked.adding) {
      picked = null;
      return void letMenu();
    }
    if (!build && menu?.together) return;
    if (!menu?.together) {
      letMenu();
      menu = h("div", { id: "card-menu", role: "toolbar", "aria-label": "함께 고른 것" });
      menu.together = true;
      menu.view = "main";
    }
    const key = [many, picked.adding, menu.view, currentTheme(), readOnly()].join("|");
    if (menu.dataset.key === key) return;
    menu.dataset.key = key;
    menu.dataset.view = "together";
    const tool = toolsIn(menu);
    const see = (view) => { menu.view = view; placeMenu(true); };
    const dot = (i) => h("button", { type: "button", class: "menu-dot", data: { tint: String(i) }, "aria-label": "색 " + (i + 1), style: { background: memberColor(i, currentTheme()) }, onclick: (e) => { e.stopPropagation(); menu.view = "main"; tintLasso(PICKED, i); } });
    const row = menu.view === "tints" ? [tool("card-back", "back", "뒤로", () => see("main"), { cls: "back" }), ...PALETTE.map((_, i) => dot(i))] : [
      tool("card-with", "gather", "함께", () => { picked.adding = !picked.adding; draw(); }, { label: "다른 것도 함께 고르기", pressed: picked.adding }),
      many > 0 && tool("card-tint", "palette", "색", () => see("tints")),
      many > 0 && tool("card-copy", "copy", "복사", () => copyLasso(pickedHolds())),
      many > 0 && tool("card-cutout", "cut", "잘라내기", () => cutOut(() => copyLasso(pickedHolds(), { quiet: true }))),
      many > 0 && tool("card-delete", "trash", "지우기", () => removeSelected()),
    ];
    hand.hold(menu, () => setChildren(menu, row.filter(Boolean)));
    hand.say(picked.adding ? h("span", { id: "card-with-say", text: many > 1 ? `${many}개를 함께 골랐어요` : "함께 고를 것을 누르세요" }) : null);
  }

  // ---- looking around ----------------------------------------------------------------

  /** Board coordinates (before sx) under a point on screen. */
  const toBoard = (cx, cy) => {
    const r = surface.getBoundingClientRect();
    return { x: (cx - r.left - panX) / zoom / sx, y: (cy - r.top - panY) / zoom };
  };

  /** Keeps the board point under (cx, cy) where it is while zoom and sx change. */
  function keepUnder(cx, cy, at) {
    const r = surface.getBoundingClientRect();
    panX = cx - r.left - at.x * sx * zoom;
    panY = cy - r.top - at.y * zoom;
  }

  function zoomAt(f, cx, cy) {
    const r = body.getBoundingClientRect();
    const ax = cx ?? r.left + r.width / 2;
    const ay = cy ?? r.top + r.height / 2;
    const at = toBoard(ax, ay);
    zoom = clamp(zoom * f, MIN_ZOOM, MAX_ZOOM);
    keepUnder(ax, ay, at);
    place();
  }

  /** 노래: one song card longer or shorter in time (its left edge stays); kept when it rests. */
  function stretchCard(id, f, from = null) {
    const item = board.item(id);
    if (!item || item.kind !== "song" || readOnly()) return;
    const was = stretching?.id === id ? stretching.w : from ?? item.w;
    const w = Math.round(clamp(was * f, 60, 20000));
    clearTimeout(stretching?.timer);
    if (stretching && stretching.id !== id) keepStretch();
    stretching = { id, w, timer: setTimeout(keepStretch, 450) };
    drawSoon();
  }

  /** The stretched width becomes the card's own (seen by everyone; one undo step). */
  function keepStretch() {
    const s = stretching;
    if (!s) return;
    clearTimeout(s.timer);
    stretching = null;
    const item = board.item(s.id);
    if (item && item.w !== s.w) apply(setItemOps(session.clock, board, s.id, { w: s.w }));
    else drawSoon();
  }

  /** 늘이기 / 줄이기 on the right: the chosen song card. */
  function stretchChosen(f) {
    const id = selected && board.item(selected)?.kind === "song" ? selected : lastSong;
    if (!id || board.item(id)?.kind !== "song" || board.item(id).removed) return void toast(root, "늘이거나 줄일 노래 카드를 먼저 눌러 고르세요", 2600);
    stretchCard(id, f);
  }

  /** The song card under a point, if any. */
  const songCardAt = (x, y) => document.elementFromPoint(x, y)?.closest?.(".card.song")?.dataset.id || null;

  /** 이동: every card in view. */
  function fitAll() {
    const els = [...content.querySelectorAll(".card")];
    if (!els.length) return;
    const r = surface.getBoundingClientRect();
    const v = inView();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const el of els) {
      const x = parseFloat(el.style.left), y = parseFloat(el.style.top);
      x0 = Math.min(x0, x); y0 = Math.min(y0, y);
      x1 = Math.max(x1, x + el.offsetWidth); y1 = Math.max(y1, y + el.offsetHeight);
    }
    zoom = clamp(Math.min((v.width - 48) / Math.max(1, x1 - x0), (v.height - 64) / Math.max(1, y1 - y0)), MIN_ZOOM, MAX_ZOOM);
    panX = v.left - r.left + (v.width - (x1 - x0) * zoom) / 2 - x0 * zoom;
    panY = v.top - r.top + 24 - y0 * zoom;
    place();
  }

  /** Moves the view just enough to show a card that stands outside it. */
  function reveal(id) {
    const el = content.querySelector(`.card[data-id="${id}"]`);
    if (!el) return;
    const r = inView();
    const c = el.getBoundingClientRect();
    const right = r.right - 24;
    if (c.right > right) panX -= Math.min(c.right - right, c.left - r.left - 16);
    else if (c.left < r.left + 16) panX += r.left + 16 - c.left;
    if (c.bottom > r.bottom - 48) panY -= Math.min(c.bottom - (r.bottom - 48), c.top - r.top - 16);
    else if (c.top < r.top + 16) panY += r.top + 16 - c.top;
    place();
  }

  // ---- touch --------------------------------------------------------------------------

  // A second finger means zoom: a card the first finger was dragging goes back,
  // nothing is saved, and the lifts that end the pinch are no taps.
  let gesture = null;
  let pan = null;
  const fingers = watchFingers(surface, () => {
    gesture?.();
    sizer.letGo(true);
    letPan();
    boardInk?.cancelTouch();
  });
  // Procreate's taps: two fingers 되돌리기, three 다시하기.
  const stopTaps = watchFingerTaps(surface, {
    two: () => { if (undo.canUndo) { step("undo"); flashHint("되돌리기"); } },
    three: () => { if (undo.canRedo) { step("redo"); flashHint("다시하기"); } },
    four: () => toggleBare(surface.closest(".room"), flashHint),
  });
  // 스포이트 while the pen is on: two fingers held still pick the colour drawn between them.
  const stopPick = watchPick(surface, () => boardInk);

  /** Whether this tap is the second of two on the same thing (a photo's: 자르기, as in every picture app). */
  let tap = null;
  const TWICE_MS = 400;
  function twice(id, ev) {
    const was = tap;
    const again = was?.id === id && ev.timeStamp - was.t < TWICE_MS && Math.hypot(ev.clientX - was.x, ev.clientY - was.y) < 40;
    tap = again ? null : { id, t: ev.timeStamp, x: ev.clientX, y: ev.clientY };
    return again;
  }

  function wireCard(el, id) {
    el.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      if (fingers.pinching) return;
      const item = board.item(id);
      if (!item) return;
      films.get(id)?.down(e);
      el.setPointerCapture?.(e.pointerId);
      const linking = mode === "link";
      const start = { x: e.clientX, y: e.clientY, ix: item.x, iy: item.y, moved: false, px: panX, py: panY, panning: false, lifted: false, timer: 0 };
      // 전체 and 노래, as in the song room: a quick swipe that starts on a card moves the board (the owner,
      // 12 December: "한 번의 스와이프로 이동되는 거 없애고. 왜냐면 화면 옮기는 데 불편하고"); held, a card
      // is lifted and moves; the chosen one follows at once. 이동 is for moving: there a card moves at once.
      const together = !!picked?.cards.has(id);
      const holdToMove = (mode === "all" || mode === "song") && selected !== id && !together;
      // In a loop, the card comes with what is gathered there (the chosen one still moves by itself).
      const bundle = together && !readOnly() ? { id: PICKED } : selected !== id ? bundleAt(e.clientX, e.clientY, id) : null;
      let taken = null;
      if (holdToMove && !readOnly()) {
        start.timer = setTimeout(() => {
          if (start.panning || gesture !== cancel || films.get(id)?.playing) return; // (a film that runs is locked by it: ui/film.js)
          start.lifted = true;
          if (bundle) taken = takeBundle(bundle);
          else el.classList.add("lifted");
          buzz();
        }, HOLD_MS);
      }
      const mine = (ev) => ev.pointerId === e.pointerId;
      let gone = [0, 0]; // (how far the board came along under the finger, at its edge)
      let edge = null;
      let others = null;
      let inLine = null;
      const at = (ev) => {
        const to = { x: start.ix + (ev.clientX - start.x - gone[0]) / (zoom * sx), y: start.iy + (ev.clientY - start.y - gone[1]) / zoom };
        if (sx !== 1 || !start.moved) return to;
        others ||= neighbours(new Set([id]));
        const box = boxTurned([to.x, to.y, to.x + el.offsetWidth, to.y + el.offsetHeight], turnOf(item));
        inLine = lineUp(box, others, NEAR / zoom);
        return { x: to.x + inLine.dx, y: to.y + inLine.dy };
      };
      const sliding = cutter?.id === id ? takeForCut() : null;
      // 잇기: a line drawn from this card over others (ui/tie-hand.js).
      let tie = null;
      const move = (ev) => {
        if (!mine(ev)) return;
        if (holdToMove && !start.lifted) {
          if (!start.panning && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > SLOP_PX) {
            start.panning = true;
            clearTimeout(start.timer);
          }
          if (start.panning) {
            panX = start.px + ev.clientX - start.x;
            panY = start.py + ev.clientY - start.y;
            place();
          }
          return;
        }
        if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 4 * zoom) start.moved = true;
        if (linking && start.moved && !readOnly()) {
          tie ||= takeTie(id);
          return void tie?.to(ev.clientX, ev.clientY);
        }
        if (linking || readOnly() || !start.moved) return;
        if (sliding) return void sliding.slide(ev.clientX - start.x, ev.clientY - start.y);
        edge ||= edgeAlong();
        const go = () => {
          if (bundle) {
            taken ||= takeBundle(bundle);
            return void taken.move(ev.clientX - start.x - gone[0], ev.clientY - start.y - gone[1]);
          }
          const p = at(ev);
          el.style.left = p.x * sx + "px";
          el.style.top = p.y + "px";
          showInLine(inLine);
          if (selected === id) placeFrameAt(p);
          holds?.mine({ cards: [[id, { ...p, w: item.w, turn: turnOf(item) }]], box: [p.x, p.y, el.offsetWidth / sx, el.offsetHeight], turn: turnOf(item) });
          drawLines({ [id]: p }); // the order lines follow the card while it moves
        };
        gone = edge.at(ev.clientX, ev.clientY, (far) => { if (gesture === cancel) { gone = far; go(); } });
        giveOver(ev.clientX, ev.clientY);
        go();
      };
      const stop = () => {
        edge?.stop();
        showInLine(null);
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointercancel", cancel);
        clearTimeout(start.timer);
        el.classList.remove("lifted");
        gesture = null;
        tie?.away();
        markChain([]);
      };
      const up = (ev) => {
        if (!mine(ev)) return;
        const tied = tie?.end();
        stop();
        // A swipe over the board is no tap; a card held and let go where it was is chosen.
        if (start.panning) return;
        if (!start.moved && !start.lifted && !linking && !sliding && !picked?.adding && tapFilm(id, ev.clientX, ev.clientY)) return;
        const again = !start.moved && twice(id, ev);
        if (sliding) return void (start.moved ? sliding.drop() : (sliding.cancel(), again && endCut()));
        // Let go on 비서's icon: it gets a copy, and what was held goes back where it was.
        if (start.moved && giveDrop(root, () => (taken ? copyLasso(loopHolds(bundle.id), { quiet: true }) : item.kind === "song" ? copyCard(id) : copyLasso({ cards: [board.item(id)] }, { quiet: true })))) return void cancel();
        if (taken && start.moved) return void taken.drop();
        taken?.cancel();
        if (picked?.adding && !start.moved) return void toggleCard(id);
        picked = null;
        if (!linking) comeForward(id);
        if (start.lifted && !start.moved) {
          selected = id;
          return void draw();
        }
        // Two taps on a photo: how much of it is seen (the owner, 2 January: "두번 연속 누르면 이미지 좀 자르는그런거로 바꾸고").
        if (again && item.kind === "photo" && !linking && !readOnly() && !e.target.closest?.("button, .card-play")) {
          selected = id;
          draw();
          return void startCut(id);
        }
        // The card's ▶: a tap plays just this card, in every mode.
        if (!start.moved && e.target.closest?.(".card-play")) return void playCard(id);
        // 잇기 counts a tap, not a touch, so a pinch that starts on a card joins nothing.
        if (linking) {
          if (!start.moved) return void tapToLink(id);
          if (tied?.between) {
            apply(betweenOps(session.clock, board, id, tied.between.a, tied.between.b, session.memberId));
            linkFrom = id;
            return void draw();
          }
          if (tied?.ids.length >= 2 && !readOnly()) (tying === "with" ? layChain : linkChain)(tied.ids);
          return;
        }
        if (start.moved && !readOnly()) {
          holds?.letGo(true);
          return void apply(setItemOps(session.clock, board, id, at(ev)));
        }
        if (cutting && item.kind === "song" && !readOnly()) return void cutAt(id, el, ev.clientX);
        // A song card tapped again: a line where it was tapped says "here" (▶ plays from it, 분할 cuts there). One that sounds goes on from
        // there at the first touch of its sand.
        if (item.kind === "song" && (selected === id || (heardNow(id) && onItsTime(el, ev.clientY)))) {
          selected = id;
          return void setCursor(id, el, ev.clientX);
        }
        if (item.kind === "note" && !readOnly() && (mode === "write" || (selected === id && mode === "all"))) return void write(id);
        if (cursor && cursor.id !== id) cursor = null;
        selected = id;
        draw();
      };
      const cancel = (ev) => {
        if (ev && !mine(ev)) return;
        stop();
        giveOff();
        if (sliding) return void sliding.cancel();
        if (taken) return void taken.cancel();
        if (start.moved) holds?.letGo();
        el.style.left = start.ix * sx + "px";
        el.style.top = start.iy + "px";
        drawLines();
      };
      gesture = cancel;
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", cancel);
    });
  }

  /** The frame goes with the card a finger takes. */
  function placeFrameAt(p) {
    const item = board.item(selected);
    if (!item || !inHand()) return;
    const box = boxOfHand({ cards: [item], strokes: [] }, { [item.id]: { ...p, w: item.w } });
    if (box) sizer.stand(plane.onto(box), { ...frameOf(item), turn: turnOf(item), turns: false });
  }

  /** Numbers the cards a 잇기 line has passed so far (an empty list clears them). */
  function markChain(ids) {
    for (const el of content.querySelectorAll(".card[data-chain]")) if (!ids.includes(el.dataset.id)) delete el.dataset.chain;
    ids.forEach((cid, i) => {
      const el = content.querySelector(`.card[data-id="${cid}"]`);
      if (el && ids.length > 1) el.dataset.chain = String(i + 1);
    });
  }

  /** A hand begins a line at card `id` (같이 is for songs). */
  const isSong = (id) => board.item(id)?.kind === "song";
  function takeTie(id) {
    if (tying === "with" && !isSong(id)) return null;
    return drawTie(id, tying, {
      svg: loops,
      boxOf: (cid) => { const i = board.item(cid); return boxFor(i, cardEl(cid)); },
      at: (cx, cy) => { const p = toBoard(cx, cy); return [p.x * sx, p.y]; },
      zoom: () => zoom,
      beads: () => beadSpots,
      takes: (cid) => tying !== "with" || isSong(cid),
      passed: markChain,
      touch: buzz,
    });
  }
  /** Lines between the cards in turn, one undo step. */
  const linkChain = (ids) => tieAll(ids.slice(1).map((id, i) => () => joinOps(session.clock, board, ids[i], id, session.memberId)), ids.at(-1));
  /** All of them sound with the first, one undo step. */
  const layChain = (ids) => tieAll(ids.slice(1).map((id) => () => withOps(session.clock, board, ids[0], id, 0, session.memberId)), ids[0]);
  function tieAll(makes, from) {
    const atoms = [];
    for (const make of makes) {
      const made = make();
      if (!made.ops.length) continue;
      session.commit("board", made.ops);
      atoms.push(...made.atoms);
    }
    record(atoms);
    linkFrom = from;
    draw();
  }

  function lineColorsButton(style) {
    const b = railButton("line-colors", "palette", LINE_STYLES[style], () => openLineColors(b));
    b.setAttribute("aria-haspopup", "menu");
    return b;
  }

  /**
   * 줄 색 (the first description: "줄 색을 설정에서 바꾸기, 파스텔, 직접 정하기"): 무지개, 파스텔, 내 색, or
   * any colour from the wheel (the 그림 방's, with the same last colours), beside the rail. My own
   * way of seeing the lines (this device); pressed again, it closes.
   */
  let lineWheel = null;
  function openLineColors(anchor) {
    if (document.getElementById("line-colors-menu")) return void closeExtra?.();
    // The rail lets presses through (it never closes what is open): its own button puts its wheel away.
    if (lineWheel?.box.isConnected) {
      lineWheel.close();
      lineWheel = null;
      return;
    }
    closeExtra?.();
    const s = settings();
    const now = LINE_STYLES[s.lineColors] ? s.lineColors : "rainbow";
    const own = isHex(s.lineColor) ? s.lineColor : null;
    const look = {
      rainbow: { background: `linear-gradient(90deg, ${ORDER_COLORS.slice(0, 7).join(", ")})` },
      pastel: { background: `linear-gradient(90deg, ${PASTEL_COLORS.slice(0, 7).join(", ")})` },
      mine: { background: colorOf(session.memberId) },
      own: { "--well": own || colorOf(session.memberId) },
    };
    const choose = (style) => {
      close();
      setSetting(app.store, "lineColors", style);
      draw();
    };
    const box = h("div", { class: "clip-menu card-menu line-colors", id: "line-colors-menu", role: "menu", "aria-label": "줄 색" },
      ...Object.keys(LINE_STYLES).map((k) => h("button", { type: "button", class: "line-style", role: "menuitemradio", data: { line: k }, "aria-checked": String(now === k),
        onclick: (e) => { e.stopPropagation(); k === "own" ? wheel() : choose(k); } },
        h("span", { class: "line-swatch" + (k === "own" ? " own" + (own ? " has" : "") : ""), "aria-hidden": "true", style: look[k] }),
        h("span", { text: LINE_STYLES[k] }))));
    body.append(box);
    besideRail(box, anchor);
    let open = true;
    const stopGuard = closeOnOutside((t) => box.contains(t) || anchor.contains(t), () => close(), box);
    function close() {
      if (!open) return;
      open = false;
      stopGuard();
      box.remove();
      if (closeExtra === close) closeExtra = null;
    }
    closeExtra = close;
    // 고른 색: the wheel; the lines take each colour as the finger turns it.
    function wheel() {
      close();
      lineWheel = openColorWheel({
        anchor,
        color: own || colorOf(session.memberId),
        recent: settings().inkRecent || [],
        onPick: (hex, done) => {
          setSetting(app.store, "lineColor", hex);
          setSetting(app.store, "lineColors", "own");
          if (done) draw();
          else drawLines();
        },
        onRecent: (list) => setSetting(app.store, "inkRecent", list),
        alive: () => alive && mode === "link",
      });
    }
  }

  /** One tapped after another (the first description: "하나씩 터치… 1, 다음 2, 껐다 켜기, 중간에 순서 바꾸기"). */
  function tapToLink(id) {
    if (readOnly()) return;
    if (tying === "with" && !isSong(id)) return void toast(root, "노래끼리만 함께 소리 나요");
    if (linkFrom !== tapped?.at) tapped = null; // (begun anew, or a line was drawn since)
    // The first one begins; tapped again it is let go.
    if (!linkFrom || linkFrom === id) {
      linkFrom = linkFrom === id ? null : id;
      tapped = linkFrom && { at: id, all: new Set([id]), joined: false };
      return void draw();
    }
    tapped ||= { all: new Set([linkFrom]), joined: false };
    // Back to one tapped before, once a line is made: the next line starts from there, a second one out of it (it plays after the first one's).
    const back = tying === "next" && tapped.joined && tapped.all.has(id);
    tapped = { at: id, all: tapped.all.add(id), joined: !back };
    if (tying === "with") tapped.at = linkFrom;
    if (!back) return void (tying === "with" ? layChain : linkChain)([linkFrom, id]);
    linkFrom = id;
    draw();
  }
  let tapped = null; // the cards tapped one after another so far: { at: the one the next goes on from, all, joined: whether the last tap made a line }

  // 올가미 mode: one finger (or the mouse, or a pen) draws a loop, over the cards and inside the loop
  // there is too (the owner, 24 December: "올가미 모드에서는 올가미 친거에서 뭘 스크롤 하면 이동되는기능은
  // 없애주고 이동 전체 그런거에서"). But in the square that stands round what the loop holds it takes that along at
  // once (2 January: "선택 거기 네모를 스크롤 같은걸 하면 바로 위치 바꿀 수 있게해주고"): the square is what is in
  // hand, the dashed line what was drawn. A tap still chooses a card; a second finger zooms and draws nothing.
  /** The loop in hand, when a finger comes down in the square round what it holds. */
  // (In the square round what it holds, or anywhere in the loop itself: a finger there began another, tiny one - the owner, 2 January: "올가미 문제는 또 왜 안고친거야?")
  const squareAt = (x, y) => {
    const loop = lassoing() && !readOnly() ? theLoop() : null;
    if (!loop) return null;
    const p = toBoard(x, y);
    const held = loopHolds(loop.id);
    return sizer.around(x, y, 0) || ((held.cards.length || held.strokes.length) && insideLoop(loop.pts, p.x, p.y)) ? loop : null;
  };
  surface.addEventListener("pointerdown", (e) => {
    if (sizer.el.contains(e.target)) return;
    if (!lassoing() || fingers.pinching || e.button > 0 || e.target.closest(".loop-bar")) return;
    e.stopPropagation();
    if (readOnly() && !e.target.closest(".rec-play")) return;
    const held = squareAt(e.clientX, e.clientY);
    if (held) return void takeSquare(e, held);
    const pid = e.pointerId;
    const onCard = e.target.closest(".card")?.dataset.id || null;
    const onPlay = !!e.target.closest(".rec-play");
    const p = toBoard(e.clientX, e.clientY);
    const loop = { pts: [p.x, p.y], last: [e.clientX, e.clientY], start: [e.clientX, e.clientY], length: 0, moved: false, second: null, done: false };
    const live = document.createElementNS(SVG, "path");
    live.setAttribute("class", "drawing");
    loops.append(live);
    surface.setPointerCapture?.(pid);
    const mine = (ev) => ev.pointerId === pid;
    // Closing (the owner: "처음 부분과 끝부분이 엄청 진짜 미세하게 가깝다거나", "다른 손가락으로 한 번
    // 터치할 시에", "왼쪽 딸깍을 누르고 있다가 오른쪽 딸깍"): the end brought right back to the start
    // (SNAP px) closes it at once; so do a quick tap of a second finger and a right click while the left
    // is held. Let go anywhere else and it still closes the shortest way. A closed loop shines like neon.
    const SNAP = 14;
    const NEAR = 44;
    const LONG = 160;
    const close = () => {
      if (loop.done) return;
      loop.done = true;
      finish();
      if (!loop.moved) return;
      const before = board.lassos().map((l) => l.id);
      const made = lassoOps(session.clock, board, loop.pts, session.memberId, (pts) => [...touchedBy(pts), ...linesTouched(pts)]);
      if (!made.ops.length) return void toast(root, "조금 더 크게 둘러 주세요");
      // One 올가미 at a time (the owner: "올가미 툴은 하나만"): the new one takes the old one's place.
      const gone = before.map((lid) => removeLassoOps(session.clock, board, lid));
      if (before.includes(soloLasso)) stopPlaying();
      apply({ ops: [...made.ops, ...gone.flatMap((g) => g.ops)], atoms: [...made.atoms, ...gone.flatMap((g) => g.atoms)] });
      shine(made.id);
    };
    const move = (ev) => {
      if (!mine(ev) || loop.done) return;
      if (ev.buttons & 2) return void close(); // a right click while the left is held
      if (loop.second) return; // a second finger is down: a tap closes, a pinch zooms
      if (Math.hypot(ev.clientX - loop.last[0], ev.clientY - loop.last[1]) < 5) return;
      if (!loop.moved) {
        // The one there steps back while the new one is drawn (it takes its place when closed).
        loop.moved = drawingLoop = true;
        loops.classList.add("drawing-new");
        drawLoopBar();
      }
      loop.length += Math.hypot(ev.clientX - loop.last[0], ev.clientY - loop.last[1]);
      loop.last = [ev.clientX, ev.clientY];
      const q = toBoard(ev.clientX, ev.clientY);
      loop.pts.push(q.x, q.y);
      live.setAttribute("d", linePath(loop.pts));
      const back = Math.hypot(ev.clientX - loop.start[0], ev.clientY - loop.start[1]);
      const near = loop.length > LONG && back < NEAR;
      live.classList.toggle("near", near);
      // Nearly closed: what it is about to hold lights up with the line ("그 애들을 포함하는 느낌").
      previewHold(near ? loop.pts : null);
      if (loop.length > LONG && back < SNAP) close();
    };
    // A second finger: lifted quickly where it came down, it closes the loop; moved, it is a pinch.
    const second = (ev) => {
      if (ev.pointerId === pid || ev.pointerType !== "touch" || loop.done) return;
      loop.second = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, t: performance.now() };
    };
    const secondMove = (ev) => {
      const s2 = loop.second;
      if (!s2 || ev.pointerId !== s2.id) return;
      if (Math.hypot(ev.clientX - s2.x, ev.clientY - s2.y) > 14) cancel(); // a pinch: no loop
    };
    const secondUp = (ev) => {
      const s2 = loop.second;
      if (!s2 || ev.pointerId !== s2.id) return;
      if (performance.now() - s2.t < 450 && Math.hypot(ev.clientX - s2.x, ev.clientY - s2.y) <= 14) close();
      else cancel();
    };
    const rightClick = (ev) => {
      ev.preventDefault();
      close();
    };
    const finish = () => {
      surface.removeEventListener("pointermove", move);
      surface.removeEventListener("pointerup", up);
      surface.removeEventListener("pointercancel", cancel);
      surface.removeEventListener("pointerdown", second, true);
      window.removeEventListener("pointermove", secondMove, true);
      window.removeEventListener("pointerup", secondUp, true);
      surface.removeEventListener("contextmenu", rightClick);
      live.remove();
      previewHold(null);
      gesture = null;
      drawingLoop = false;
      loops.classList.remove("drawing-new");
      drawLoopBar();
    };
    const up = (ev) => {
      if (!mine(ev) || loop.done) return;
      if (!loop.moved) {
        loop.done = true;
        finish();
        return void tapIn(onCard, onPlay, ev);
      }
      if (!readOnly()) close();
      else finish();
    };
    const cancel = (ev) => {
      if (ev && ev.pointerId !== undefined && !mine(ev) && ev.pointerId !== loop.second?.id) return;
      loop.done = true;
      finish();
    };
    // Two fingers usually mean a pinch: the loop waits to see whether the second one only taps.
    gesture = () => {};
    surface.addEventListener("pointermove", move);
    surface.addEventListener("pointerup", up);
    surface.addEventListener("pointercancel", cancel);
    surface.addEventListener("pointerdown", second, true);
    window.addEventListener("pointermove", secondMove, true);
    window.addEventListener("pointerup", secondUp, true);
    surface.addEventListener("contextmenu", rightClick);
  }, true);

  /** A tap in 올가미: on a ▶ it plays, as in every mode (it did nothing there: the owner, 2 January, "재생이 안됌"); on a card that card is chosen. */
  function tapIn(id, play, at) {
    if (id && tapFilm(id, at.clientX, at.clientY)) return;
    if (play && id) return void playCard(id);
    selected = id;
    draw();
  }

  /** What a loop holds goes with the finger in the square round it; a tap there is a tap, as anywhere. */
  function takeSquare(e, loop) {
    const onCard = e.target.closest(".card")?.dataset.id || null;
    const onPlay = !!e.target.closest(".rec-play");
    let taken = null;
    surface.setPointerCapture?.(e.pointerId);
    const mine = (ev) => ev.pointerId === e.pointerId;
    const move = (ev) => {
      if (!mine(ev)) return;
      const [dx, dy] = [ev.clientX - e.clientX, ev.clientY - e.clientY];
      if (!taken && Math.hypot(dx, dy) <= SLOP_PX) return;
      taken ||= takeBundle(loop);
      giveOver(ev.clientX, ev.clientY);
      taken.move(dx, dy);
    };
    const over = () => {
      for (const [t, fn] of [["pointermove", move], ["pointerup", up], ["pointercancel", cancel]]) surface.removeEventListener(t, fn);
      if (gesture === cancel) gesture = null;
    };
    const up = (ev) => {
      if (!mine(ev)) return;
      over();
      if (!taken) return void tapIn(onCard, onPlay, ev);
      if (giveDrop(root, () => copyLasso(loopHolds(loop.id), { quiet: true }))) return void taken.cancel();
      taken.drop();
    };
    const cancel = (ev) => {
      if (ev && !mine(ev)) return;
      over();
      giveOff();
      taken?.cancel();
    };
    gesture = cancel;
    for (const [t, fn] of [["pointermove", move], ["pointerup", up], ["pointercancel", cancel]]) surface.addEventListener(t, fn);
  }

  /** A loop just closed is the plain loop again ("원래 하던 대로"); it is the one 노래 works on now. */
  function shine(id) {
    if (!id) return;
    focusLoop = id;
    draw();
  }

  /**
   * The cards a loop drawn so takes: each one that its line goes round or only touches ("그냥 조금만 닿아도 그게 인식"). A photo it lies on altogether is the
   * ground of what is drawn there, and is taken only where the loop has a good part of it.
   */
  function touchedBy(pts) {
    const ids = [];
    for (const el of content.querySelectorAll(".card[data-id]")) {
      const item = board.item(el.dataset.id);
      if (!item || item.removed) continue;
      const box = item.kind === "song" || item.kind === "photo" ? [item.x, item.y, item.x + item.w, item.y + el.offsetHeight] : cardBox(item);
      if (loopMeets(pts, cornersOf(box, turnOf(item)), { on: item.kind !== "photo" || loopTakes(pts, box) })) ids.push(item.id);
    }
    return ids;
  }
  /** The drawn lines it touches and has not the middle of. */
  function linesTouched(pts) {
    const strokes = session.doc(INK_DOC).strokes();
    const had = new Set(strokesInLoop(strokes, pts, INK_UNIT));
    return strokesInLoop(strokes, pts, INK_UNIT, true).filter((id) => !had.has(id));
  }

  /** While a loop is nearly closed, the cards it is about to take light up with it (null: none). */
  function previewHold(pts) {
    const ids = new Set(pts ? touchedBy(pts) : []);
    for (const el of content.querySelectorAll(".card")) el.classList.toggle("lasso-glow", ids.has(el.dataset.id));
  }

  /**
   * The loop whose things a finger here takes along together, by the way the mode moves things: 이동 at once,
   * 전체 when held. In 올가미 a finger draws, in 노래, 잇기 and 글쓰기 it does what those are for: none.
   * On a card, the loop that holds that card (of the kind chosen in its line).
   */
  function bundleAt(x, y, card = null) {
    if ((mode !== "move" && mode !== "all") || readOnly() || cutting) return null;
    const p = toBoard(x, y);
    return board.lassos().reverse().find((l) => {
      const held = loopHolds(l.id);
      return card ? held.cards.some((c) => c.id === card) : held.cards.length + held.strokes.length > 0 && insideLoop(l.pts, p.x, p.y);
    }) || null;
  }

  /** What a loop holds, in hand: the cards, the drawings and the line move as one; let go, one undo step. */
  function takeBundle(loop) {
    if (loop.id !== PICKED) focusLoop = loop.id;
    const held = loopHolds(loop.id);
    const cards = held.cards.map((i) => ({ id: i.id, x: i.x, y: i.y, w: i.w, turn: turnOf(i), el: content.querySelector(`.card[data-id="${i.id}"]`) }));
    const strokeIds = new Set(held.strokes);
    const round = sx === 1 ? boxOfHand(held) : null;
    let dx = 0;
    let dy = 0;
    const show = () => {
      for (const c of cards) {
        if (!c.el) continue;
        c.el.style.left = (c.x + dx) * sx + "px";
        c.el.style.top = c.y + dy + "px";
      }
      loopDrag = { id: loop.id, dx, dy };
      drawLassos();
      if (round && !sizer.el.hidden) sizer.stand(plane.onto([round[0] + dx, round[1] + dy, round[2] + dx, round[3] + dy]), { ...frameOf(cards.length === 1 && !held.strokes.length && !held.loop ? board.item(cards[0].id) : null), turns: false });
      drawLines(Object.fromEntries(cards.map((c) => [c.id, { x: c.x + dx, y: c.y + dy }])));
      // The drawings it holds show where they are going.
      boardInk.shift = strokeIds.size ? { ids: strokeIds, dx: dx * INK_UNIT, dy: dy * INK_UNIT } : null;
      inkSoon();
      if (!round) return;
      holds?.mine({
        cards: cards.map((c) => [c.id, { x: c.x + dx, y: c.y + dy, w: c.w, turn: c.turn }]), box: [round[0] + dx, round[1] + dy, round[2] - round[0], round[3] - round[1]],
        strokes: strokeIds, pull: strokeIds.size ? { dx: dx * INK_UNIT, dy: dy * INK_UNIT } : null,
      });
    };
    const rest = () => {
      for (const c of cards) c.el?.classList.remove("lifted");
      loopDrag = null;
      boardInk.shift = null;
    };
    for (const c of cards) c.el?.classList.add("lifted");
    show();
    return {
      /** How far the finger has gone, on the screen. */
      move(x, y) {
        dx = x / (zoom * sx);
        dy = y / zoom;
        show();
      },
      drop() {
        rest();
        holds?.letGo(dx || dy);
        const atoms = [];
        for (const c of cards) {
          const made = setItemOps(session.clock, board, c.id, { x: c.x + dx, y: c.y + dy });
          session.commit("board", made.ops);
          atoms.push(...made.atoms);
        }
        const shifted = moveLassoOps(session.clock, board, loop.id, dx, dy);
        if (shifted.ops.length) session.commit("board", shifted.ops);
        atoms.push(...shifted.atoms);
        if (strokeIds.size) {
          const inked = moveStrokesOps(session.clock, session.doc(INK_DOC), [...strokeIds], dx * INK_UNIT, dy * INK_UNIT, session.memberId);
          session.commit(INK_DOC, inked.ops);
          atoms.push(...inked.atoms.map((a) => ({ ...a, doc: INK_DOC })));
          if (loop.id === PICKED && picked) picked.strokes = new Set(inked.atoms.filter((a) => a.k === "ink+").map((a) => a.s));
        }
        record(atoms);
        draw();
        inkSoon();
      },
      cancel() {
        dx = dy = 0;
        show();
        rest();
        holds?.letGo();
        draw();
        inkSoon();
      },
    };
  }

  surface.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".card") || e.target.closest(".badge") || fingers.pinching || lassoing() || pen.tool) return;
    letPan();
    const mine = pan = { id: e.pointerId, x: e.clientX, y: e.clientY, px: panX, py: panY, moved: false, bundle: pickedAt(e.clientX, e.clientY) || bundleAt(e.clientX, e.clientY), taken: null, timer: 0 };
    surface.setPointerCapture?.(e.pointerId);
    // Inside a loop in 전체: held, what it holds is taken in hand (a swipe moves the board, as over a card).
    if (mine.bundle && mine.bundle.id !== PICKED && mode === "all") mine.timer = setTimeout(() => {
      if (pan !== mine || mine.moved) return;
      mine.taken = takeBundle(mine.bundle);
      buzz();
    }, HOLD_MS);
  });
  surface.addEventListener("pointermove", (e) => {
    if (!pan || e.pointerId !== pan.id) return;
    if (!pan.moved) {
      if (Math.hypot(e.clientX - pan.x, e.clientY - pan.y) <= (pan.bundle ? SLOP_PX : 4)) return;
      pan.moved = true;
      clearTimeout(pan.timer);
      // 이동 is for moving: there what the loop holds comes along at once.
      if (pan.bundle && (mode === "move" || pan.bundle.id === PICKED)) pan.taken = takeBundle(pan.bundle);
    }
    if (pan.taken) giveOver(e.clientX, e.clientY);
    if (pan.taken) return void pan.taken.move(e.clientX - pan.x, e.clientY - pan.y);
    panX = pan.px + e.clientX - pan.x;
    panY = pan.py + e.clientY - pan.y;
    place();
  });
  surface.addEventListener("pointerup", (e) => {
    if (pan && e.pointerId !== pan.id) return;
    clearTimeout(pan?.timer);
    if (pan?.taken) {
      if (pan.moved && !giveDrop(root, () => copyLasso(loopHolds(pan.bundle.id), { quiet: true }))) pan.taken.drop();
      else pan.taken.cancel();
    } else if (pan && !pan.moved && !pickDrawing(e.clientX, e.clientY)) {
      selected = null;
      picked = null;
      linkFrom = null;
      cutting = false;
      draw();
      // 글쓰기: words start where the finger was.
      if (mode === "write" && !readOnly()) writeAt(e.clientX, e.clientY);
    }
    pan = null;
  });
  surface.addEventListener("pointercancel", (e) => { if (pan && e.pointerId === pan.id) letPan(); });

  /** On what is in hand (a drawing has no element of its own): it goes with the finger at once. */
  function pickedAt(x, y) {
    if (!picked || readOnly()) return null;
    const box = boxOfHand(pickedHolds());
    const p = toBoard(x, y);
    return box && p.x >= box[0] && p.x <= box[2] && p.y >= box[1] && p.y <= box[3] ? { id: PICKED } : null;
  }

  /** The one finger on the board stops here: nothing it had in hand is moved. */
  function letPan() {
    clearTimeout(pan?.timer);
    if (pan?.taken) giveOff();
    pan?.taken?.cancel();
    pan = null;
  }

  // Two fingers. In 노래, as in the song room: sideways stretches the songs in time,
  // up and down zooms. Elsewhere they zoom the board.
  let pinch = null;
  const spread = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const middle = (t) => [(t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2];
  function coversView() {
    const held = inHand();
    const box = held && boxOfHand(held);
    if (!box) return true;
    const v = inView();
    return (box[2] - box[0]) * zoom > v.width * 0.92 && (box[3] - box[1]) * zoom > (v.bottom - v.top) * 0.72;
  }
  // Only the fingers that began on the board count (a finger held on the size bar is not one: touchesOn).
  surface.addEventListener("touchstart", (e) => {
    const t = touchesOn(surface, e);
    if (t.length !== 2) return;
    const [mx, my] = middle(t);
    // Both fingers on the same song card in 노래: that card is stretched, not the board zoomed.
    const a = songCardAt(t[0].clientX, t[0].clientY);
    const card = mode === "song" && a && a === songCardAt(t[1].clientX, t[1].clientY) ? a : null;
    // Both on what is in hand: that grows and turns with them ("이미지 터치로도 되고"); else they make the board larger, as ever.
    if (!card && twoNow()) {
      letPan();
      return void (pinch = { own: true });
    }
    pinch = {
      d: spread(t), dx: Math.abs(t[0].clientX - t[1].clientX), dy: Math.abs(t[0].clientY - t[1].clientY),
      zoom, sx, at: toBoard(mx, my), card, w: card ? widthOf(board.item(card)) : 0,
    };
    letPan();
  }, { passive: true });
  surface.addEventListener("touchmove", (e) => {
    const t = pinch ? touchesOn(surface, e) : null;
    if (!pinch || t.length !== 2) return;
    e.preventDefault();
    const [mx, my] = middle(t);
    // Two fingers held for 스포이트 read the colour as they go: the board stays (a zoom after starts here).
    if (pinch.own) return;
    if (pickingNow()) return void (pinch = { ...pinch, d: spread(t), zoom, at: toBoard(mx, my) });
    if (mode === "song" && pinch.card) {
      // Two fingers on one song card in 노래: spreading them sideways makes that card longer in time.
      const dx = Math.abs(t[0].clientX - t[1].clientX);
      if (pinch.dx > 40) stretchCard(pinch.card, (dx / pinch.dx) * (pinch.w / (stretching?.id === pinch.card ? stretching.w : pinch.w)), pinch.w);
    } else {
      zoom = clamp(pinch.zoom * (spread(t) / pinch.d), MIN_ZOOM, MAX_ZOOM);
      keepUnder(mx, my, pinch.at);
      place();
    }
  }, { passive: false });
  surface.addEventListener("touchend", (e) => {
    if (touchesOn(surface, e).length < 2) {
      if (pinch?.card) keepStretch();
      pinch = null;
    }
  });
  // A computer's wheel: zoom (in 노래, stretch in time; Alt zooms there); Shift moves sideways.
  surface.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (e.shiftKey) { panX -= e.deltaY; place(); return; }
    const f = Math.exp(-e.deltaY / 400);
    // In 노래, the wheel on a song card makes just that card longer or shorter in time; elsewhere it zooms.
    const card = mode === "song" && !e.altKey ? songCardAt(e.clientX, e.clientY) : null;
    if (card) stretchCard(card, f);
    else zoomAt(f, e.clientX, e.clientY);
  }, { passive: false });

  // ---- editing --------------------------------------------------------------------

  /** One undo step; 되돌리기 and 다시하기 say at once whether they can (a stroke draws no cards). */
  /** cont: a part of one line drawn in pieces (its look changed mid-line): one step with the parts before it. */
  function record(atoms, cont = null) {
    if (atoms.length) undo.record(atoms, { now: Date.now(), typing: false, group: cont || null });
    undoButton.disabled = !undo.canUndo;
    redoButton.disabled = !undo.canRedo;
  }

  function apply(made) {
    if (!made?.ops?.length) return false;
    session.commit("board", made.ops);
    record(made.atoms);
    draw();
    return true;
  }

  function step(dir) {
    finishWriting();
    const atoms = dir === "undo" ? undo.undo() : undo.redo();
    if (!atoms) return;
    const inked = atoms.filter((a) => a.doc === INK_DOC);
    const rest = atoms.filter((a) => a.doc !== INK_DOC);
    if (inked.length) session.commit(INK_DOC, invertInkOps(session.doc(INK_DOC), session.clock, inked, dir));
    if (picked) {
      // A drawing in hand stays there: the lines that went are the ones that came, as they were.
      const [out, back] = dir === "undo" ? ["ink+", "ink-"] : ["ink-", "ink+"];
      if (inked.some((a) => a.k === out && picked.strokes.has(a.s))) for (const a of inked) if (a.k === back) picked.strokes.add(a.s);
    }
    if (rest.length) session.commit("board", invertBoardOps(board, session.clock, rest, dir));
    draw();
    inkSoon();
  }

  /**
   * Where a new card goes: the first free spot in view, row by row, clear of the
   * other cards and of the tools on the right; when the view is full, right of the
   * rightmost card.
   */
  function spotFor(kind, data) {
    const r = inView();
    const from = toBoard(r.left + 16, r.top + 16);
    const to = toBoard(r.right - 28, r.bottom - 56);
    const w = kind === "song" ? songWidth(data.dur) : 200 / sx;
    const tall = kind === "song" ? 100 : kind === "photo" ? Math.round((200 * data.h) / data.w) + 16 : 84;
    const boxes = [...content.querySelectorAll(".card")].map((el) => {
      const it = board.item(el.dataset.id);
      return it && { x: it.x, y: it.y, w: el.offsetWidth / sx, h: el.offsetHeight };
    }).filter(Boolean);
    const gapX = 20 / sx;
    const free = (x, y) => boxes.every((o) => x + w + gapX <= o.x || x >= o.x + o.w + gapX || y + tall + 16 <= o.y || y >= o.y + o.h + 16);
    for (let y = from.y; y === from.y || y + tall <= to.y; y += tall + 16) {
      for (let x = from.x; x === from.x || x + w <= to.x; x += w + gapX) if (free(x, y)) return { x, y, seen: true };
    }
    return { ...freeSpot(), seen: false };
  }

  /** Right of the rightmost card. */
  function freeSpot() {
    const items = board.items();
    if (!items.length) {
      const r = body.getBoundingClientRect();
      return toBoard(r.left + 30, r.top + 30);
    }
    const right = items.reduce((a, b) => (b.x * sx + widthOf(b) > a.x * sx + widthOf(a) ? b : a));
    return { x: (right.x * sx + widthOf(right) + 60) / sx, y: right.y };
  }

  function placeCard(data, keep = {}, where = null) {
    if (readOnly()) return null;
    const at = where ? { x: Math.round(where.x - Math.min(60, songWidth(data.dur) / 2)), y: Math.round(where.y - 32), seen: true } : spotFor("song", data);
    const made = addItemOps(session.clock, board, { kind: "song", x: at.x, y: at.y, data, by: session.memberId });
    apply(made);
    // A copied clip keeps its own speed and colour (one undo still takes the card away).
    if (Object.keys(keep).length) session.commit("board", setItemOps(session.clock, board, made.id, keep).ops);
    selected = made.id;
    draw();
    if (!at.seen) reveal(made.id);
    return made.id;
  }

  /**
   * A picture card in view, chosen, so its menu is at hand. Its full picture goes to the room's files
   * from what is in hand (as a recording does), and stays on this device too, so a copy of the card
   * can take it to another room; the card carries the small picture until it has come.
   */
  function placePhoto({ full, preview, alpha }) {
    if (readOnly()) return;
    const w = full?.w || preview.w;
    const tall = full?.h || preview.h;
    const file = full ? newBlobId() : null;
    if (file) {
      showPhoto(file, new Blob([full.bytes], { type: full.type }));
      app.blobs.put(file, full.bytes, full.type);
      holdFile(file, { data: toBase64(full.bytes), type: full.type });
    }
    const at = spotFor("photo", { w, h: tall });
    const data = { src: preview.data, w, h: tall, ...(file ? { file } : {}), ...(alpha ? { alpha: true } : {}) };
    const made = addItemOps(session.clock, board, { kind: "photo", x: at.x, y: at.y, data, by: session.memberId });
    apply(made);
    if (file) shareTake(app, session, file);
    selected = made.id;
    draw();
    if (!at.seen) reveal(made.id);
  }

  // ---- films: a photo card with a film in it (ui/film.js, ui/films.js) ----

  const films = new Map(); // card id → its view, the same one however often the card is made again
  function filmOf(item, picture) {
    const key = item.data.video;
    let view = films.get(item.id);
    if (view?.key === key) return view;
    view?.rest();
    view = filmView({
      picture: picture(), seconds: (item.data.dur || 0) / 1000,
      find: () => filmUrl(app, session, key),
      say: (words) => { const el = cardOf(item.id); if (!el || !sayInside(el, words)) toast(root, words, 3400); },
      began: () => { if (soundNow()) stopPlaying(); },
      felt: () => buzz(),
    });
    view.key = key;
    view.play.addEventListener("click", (e) => { if (e.detail === 0) view.press(); });
    view.doing(filmDoing(app, key));
    films.set(item.id, view);
    return view;
  }
  /** A tap on a film that runs, or at its ▶, is the film's: no card is taken in hand by it, and no 자르기 comes of two. */
  function tapFilm(id, x, y) {
    const r = films.get(id)?.el.getBoundingClientRect();
    if (!r || x < r.left || x > r.right || y < r.top || y > r.bottom || !films.get(id).tapped(x, y)) return false;
    tap = null;
    return true;
  }
  const cardOf = (id) => content.querySelector(`.card[data-id="${CSS.escape(id)}"]`);
  const stopFilms = onFilms(app, (key) => {
    for (const view of films.values()) if (view.key === key) view.doing(filmDoing(app, key));
    const held = selected && board.item(selected);
    const arrival = held?.data?.video === key && root.querySelector("#card-arrival");
    if (arrival && filmDoing(app, key)) arrival.textContent = filmWords(app, key);
    else if (held?.data?.video === key) draw();
  });
  /** Every film of this board is in the room's files: one put in here, or brought from another room, goes up. */
  function shareFilms() {
    for (const item of board.items()) if (item.kind === "photo" && item.data?.video) sendFilm(app, session, item.data.video);
  }
  async function placeFilm(file) {
    // (A large one takes its time to open: said only then.)
    const slow = setTimeout(() => alive && toast(root, "영상을 여는 중이에요", 9000), 700);
    const film = await takeFilm(app, file, { previewChars: MAX_PHOTO_CHARS });
    clearTimeout(slow);
    if (!alive) return;
    root.querySelector(".toast")?.remove();
    if (film.wrong) return void toast(root, film.wrong, 4200);
    const at = spotFor("photo", film);
    const made = addItemOps(session.clock, board, { kind: "photo", x: at.x, y: at.y, data: { src: film.preview.data, w: film.w, h: film.h, video: film.video, dur: film.dur }, by: session.memberId });
    apply(made);
    sendFilm(app, session, film.video);
    selected = made.id;
    draw();
    if (!at.seen) reveal(made.id);
  }
  function wideFilm(item) {
    const view = films.get(item.id);
    const at = view?.at || 0;
    view?.rest();
    filmWide({ root, src: item.data.src, w: item.data.w, h: item.data.h, seconds: (item.data.dur || 0) / 1000, at, find: () => filmUrl(app, session, item.data.video), save: () => saveFilm(item), felt: () => buzz() });
  }
  async function saveFilm(item) {
    const blob = await filmBlob(app, session, item.data.video).catch(() => null);
    if (!blob) return void toast(root, "영상이 아직 방에 다 올라오지 않았어요", 3400);
    keepFile(app, new File([blob], "영상." + (blob.type === "video/webm" ? "webm" : "mp4"), { type: blob.type }), "영상을");
  }

  // A photo card's full picture: this page's own (just put in), this device's, else the room's once
  // all of it has come; until then the card's small picture shows.
  function showPhoto(key, blob) {
    if (photoShown.get(key)?.url) return;
    const url = URL.createObjectURL(blob);
    photoShown.set(key, { url, blob });
    for (const img of content.querySelectorAll("img.card-photo")) if (img.dataset.file === key) img.src = url;
  }
  function wantPhoto(key) {
    if (!key || photoShown.has(key)) return;
    photoShown.set(key, "reading");
    takeFile(app, roomFiles, key).then((got) => {
      if (photoShown.get(key) !== "reading") return;
      photoShown.delete(key);
      if (got && alive && got.type.startsWith("image/")) showPhoto(key, new Blob([got.bytes], { type: got.type }));
    }, () => photoShown.delete(key));
  }
  /** Asks again for the full pictures not here yet (`whole`: only those the room now has all of). */
  function wantPhotos(whole = false) {
    for (const item of board.items()) {
      const key = item.kind === "photo" ? item.data?.file : null;
      if (key && !photoShown.has(key) && (!whole || roomFiles?.namedProgress(key) >= 1)) wantPhoto(key);
    }
  }
  /** A copied photo keeps its full picture on this device, so the room it is put into gets it too. */
  function keepPhoto(key) {
    const got = key && photoShown.get(key);
    if (got?.blob) got.blob.arrayBuffer().then((buf) => app.blobs.put(key, new Uint8Array(buf), got.blob.type)).catch(() => {});
  }
  function copyPhoto(id) {
    const item = board.item(id);
    if (!item) return;
    keepPhoto(item.data.file);
    copyItem(app.store, { kind: "board-items", items: [{ kind: "photo", dx: 0, dy: 0, data: item.data, ...keepOf(item) }], strokes: [] }, fromHere());
    toast(root, "복사했어요. 화이트보드의 '붙이기'로 넣을 수 있어요", 2600);
  }

  /** +글: words at a free spot in view, written in place. */
  function addNote() {
    if (readOnly()) return;
    const at = spotFor("note");
    newWords(at.x, at.y);
  }

  // ---- writing in place (글쓰기; the owner: "노트처럼 글 쓰는 것도 진짜 잘 되고") ----------
  // The words are written where they stand on the board, not in a sheet. A friend sees them
  // as they come. A tap outside (or Escape) ends the writing and does nothing else; words
  // left empty leave nothing behind. One undo step takes back what one writing did.

  /** 글쓰기: a tap on the empty board starts words there. */
  function writeAt(cx, cy) {
    const at = toBoard(cx, cy);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    newWords(at.x - 0.3 * rem / sx, at.y - 0.6 * rem);
  }

  function newWords(x, y) {
    const style = writeStyle();
    const made = addItemOps(session.clock, board, { kind: "note", x, y, data: { text: "" }, by: session.memberId });
    session.commit("board", made.ops);
    const look = setItemOps(session.clock, board, made.id, { color: style.color, size: style.size });
    session.commit("board", look.ops);
    draw();
    write(made.id, { fresh: true, made: [...made.atoms, ...look.atoms] });
  }

  function write(id, { fresh = false, made = [] } = {}) {
    finishWriting();
    const item = board.item(id);
    if (!item || item.removed || readOnly()) return;
    if (selected) {
      selected = null;
      draw();
    }
    const el = content.querySelector(`.card[data-id="${id}"]`);
    if (!el) return;
    const ta = h("textarea", { class: "board-typing", id: "board-typing", rows: 1, spellcheck: false, "aria-label": "보드에 쓰는 글" });
    ta.value = item.text || "";
    body.append(ta);
    el.classList.add("writing");
    const state = { id, ta, el, fresh, made, before: item.text || "", timer: 0, stop: null };
    writer = state;
    placeWriter();
    ta.addEventListener("input", () => {
      fitWriter();
      clearTimeout(state.timer);
      state.timer = setTimeout(() => sendWords(state), 250);
    });
    ta.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        finishWriting();
      }
    });
    state.stop = closeOnOutside((t) => ta.contains(t) || !!t.closest?.("#write-colors"), () => finishWriting(), ta);
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }

  /** The words so far, to everyone (not an undo step of their own). */
  function sendWords(state) {
    const item = board.item(state.id);
    if (!item || item.removed || (item.text || "") === state.ta.value) return;
    session.commit("board", setItemOps(session.clock, board, state.id, { text: state.ta.value }).ops);
  }

  function finishWriting() {
    const state = writer;
    if (!state) return;
    writer = null;
    clearTimeout(state.timer);
    state.stop?.();
    const text = state.ta.value;
    state.ta.remove();
    state.el.classList.remove("writing");
    const item = board.item(state.id);
    if (!item || item.removed) return void draw();
    if (!text.trim()) {
      // Nothing written: no empty words stay on the board.
      const gone = removeItemOps(session.clock, board, state.id);
      if (state.fresh) session.commit("board", gone.ops);
      else apply({ ops: [...setItemOps(session.clock, board, state.id, { text: "" }).ops, ...gone.ops], atoms: [{ k: "set", item: state.id, prev: { text: state.before }, next: { text: "" } }, ...gone.atoms] });
      return void draw();
    }
    if ((item.text || "") !== text) session.commit("board", setItemOps(session.clock, board, state.id, { text }).ops);
    if (state.fresh) record([...state.made, { k: "set", item: state.id, prev: { text: "" }, next: { text } }]);
    else if (text !== state.before) record([{ k: "set", item: state.id, prev: { text: state.before }, next: { text } }]);
    draw();
  }

  /** The writing lies over its words, in their size and colour, however the board is zoomed. */
  function placeWriter() {
    const state = writer;
    if (!state) return;
    const words = state.el.querySelector(".card-text") || state.el;
    const area = body.getBoundingClientRect();
    const r = words.getBoundingClientRect();
    const css = getComputedStyle(words);
    const ta = state.ta;
    ta.style.left = r.left - area.left + "px";
    ta.style.top = r.top - area.top + "px";
    // Its letters never under 16 px, or an iPhone or iPad zooms the whole page into it (the board zoomed
    // out): under that it keeps 16 px and is drawn smaller, so it looks as its words do.
    const size = parseFloat(css.fontSize) * zoom;
    const k = size < 16 ? size / 16 : 1;
    ta.style.transform = k < 1 ? `scale(${k})` : "";
    ta.style.width = (Math.max(r.width, 120 * zoom) + 4) / k + "px";
    ta.style.fontSize = size / k + "px";
    ta.style.fontWeight = css.fontWeight;
    ta.style.lineHeight = css.lineHeight === "normal" ? "1.45" : (parseFloat(css.lineHeight) * zoom) / k + "px";
    ta.style.color = css.color;
    fitWriter();
  }

  function fitWriter() {
    const ta = writer?.ta;
    if (!ta) return;
    ta.style.height = "0px";
    ta.style.height = ta.scrollHeight + "px";
  }

  function setWriteStyle(patch) {
    setSetting(app.store, "boardText", { ...writeStyle(), ...patch });
    if (writer) {
      apply(setItemOps(session.clock, board, writer.id, patch));
      placeWriter();
    }
    drawRail();
  }

  function writeColorButton() {
    const b = railButton("write-color", null, "글 색", () => openWriteColors(b), { text: "가" });
    b.querySelector(".rail-text").style.color = inkColor(writeStyle().color);
    return b;
  }

  /** 글 색: eight dots beside the rail (small, so they cover little). */
  function openWriteColors(anchor) {
    closeExtra?.();
    const now = writeStyle().color;
    const box = h("div", { class: "clip-menu card-menu write-colors", id: "write-colors", role: "toolbar", "aria-label": "글 색" },
      INK_COLORS.map((c) => h("button", { type: "button", class: "menu-dot", data: { writeColor: c }, "aria-label": "글 색", "aria-pressed": String(now === c), style: { background: inkColor(c) },
        onpointerdown: (e) => e.preventDefault(),
        onclick: (e) => { e.stopPropagation(); close(); setWriteStyle({ color: c }); } })));
    body.append(box);
    besideRail(box, anchor);
    let open = true;
    const stopGuard = closeOnOutside((t) => box.contains(t) || anchor.contains(t), () => close(), box);
    function close() {
      if (!open) return;
      open = false;
      stopGuard();
      box.remove();
      if (closeExtra === close) closeExtra = null;
    }
    closeExtra = close;
  }

  function addSong() {
    // The newer of a copied group and a copied clip.
    const newest = newestOf(app.store, ["board-items", "song-clip"]);
    if (newest?.kind === "board-items") return void pasteGroup(newest.items, { strokes: newest.strokes || [] });
    const item = newest?.kind === "song-clip" ? newest : null;
    if (!item) return void toast(root, "노래 방에서 클립을 '복사'하면 여기에 붙일 수 있어요. '내 노래'에서 골라도 돼요.", 4200);
    const data = cardFromClip(item);
    placeCard(data, keptFields("song", item, data));
  }

  /** 붙이기 of cards copied with a loop: they keep their places to each other, in view, as one undo step. */
  /** Copied cards (and drawings) put down together, as one undo step: in view, or at `at`. */
  function pasteGroup(list, { strokes = [], at = null, quiet = false } = {}) {
    if (readOnly() || !Array.isArray(list) || (!list.length && !strokes.length)) return null;
    if (!at) {
      const r = body.getBoundingClientRect();
      at = toBoard(r.left + 24, r.top + 24);
    }
    const atoms = [];
    const items = [];
    for (const it of list) {
      const made = addItemOps(session.clock, board, { kind: it.kind, x: Math.round(at.x + it.dx), y: Math.round(at.y + it.dy), data: it.data, by: session.memberId });
      if (!made.ops.length) continue;
      session.commit("board", made.ops);
      atoms.push(...made.atoms);
      items.push({ id: made.id, x: Math.round(at.x + it.dx), y: Math.round(at.y + it.dy) });
      // Its looks come along: ink colour and size, own colour, speed, mute.
      const keep = keptFields(it.kind, it, it.data);
      if (Object.keys(keep).length) session.commit("board", setItemOps(session.clock, board, made.id, keep).ops);
    }
    for (const l of strokes) {
      const pts = l.pts.map((v, k) => (k % 3 === 0 ? Math.round(v + at.x * INK_UNIT) : k % 3 === 1 ? Math.round(v + at.y * INK_UNIT) : v));
      const made = strokeOps(session.clock, session.doc(INK_DOC), { pts, color: l.c, width: l.w, size: l.z ? l.z / 10 : undefined, by: session.memberId, brush: l.b || "pen", style: l.s, nib: l.n, shape: !!l.q, grown: true });
      session.commit(INK_DOC, made.ops);
      atoms.push(...made.atoms.map((a) => ({ ...a, doc: INK_DOC })));
    }
    if (quiet) {
      draw();
      inkSoon();
      return { atoms, items, strokes: strokes.length };
    }
    record(atoms);
    draw();
    inkSoon();
    toast(root, `${items.length + strokes.length}개를 붙였어요`);
    return { atoms, items, strokes: strokes.length };
  }

  /** Lines between cards just put down, by their places in the group ([[0, 1], [1, 2]…]); one step with the group. */
  function joinInOrder(put, pairs, withs = []) {
    if (!put?.items.length || !(pairs?.length || withs?.length)) return;
    for (const [a, b] of pairs || []) {
      const [one, two] = [put.items[a], put.items[b]];
      const made = one && two && linkOps(session.clock, board, one.id, two.id, session.memberId);
      if (made?.ops?.length) { session.commit("board", made.ops); record(made.atoms); }
    }
    for (const [a, b, at] of withs || []) {
      const [one, two] = [put.items[a], put.items[b]];
      const made = one && two && withOps(session.clock, board, one.id, two.id, at, session.memberId);
      if (made?.ops?.length) { session.commit("board", made.ops); record(made.atoms); }
    }
    draw();
  }

  /** 지우기 at the foot of the board: the chosen card, or in 올가미 all that is gathered (of the kind chosen there). */
  /** 잘라내기: what is chosen (a card, or what the 올가미 holds) is copied and taken off, one undo step. */
  function cutOut(copied) {
    if (readOnly() || copied() === false) return;
    removeSelected();
    toast(root, "잘라냈어요 · 비서에게도 있어요", 2800);
  }

  function removeSelected() {
    if (readOnly()) return;
    if (picked) {
      const held = pickedHolds();
      picked = null;
      return void deleteLasso(held);
    }
    const loop = !selected && lassoing() ? theLoop() : null;
    if (loop) return void deleteLasso(loopHolds(loop.id));
    if (!selected) return;
    apply(removeItemOps(session.clock, board, selected));
    selected = null;
    draw();
  }

  function cutAt(id, el, clientX) {
    const item = board.item(id);
    const made = splitCardOps(session.clock, board, id, timeAt(el, clientX) * item.data.dur, session.memberId);
    cutting = false;
    if (!made.ops.length) {
      toast(root, "끝에 너무 가까워서 자를 수 없어요");
      return void draw();
    }
    apply(made);
    selected = made.ids[0];
    draw();
  }

  function copyCard(id) {
    const d = board.item(id)?.data;
    if (!d) return;
    copyItem(app.store, {
      kind: "song-clip", room: session.roomId, src: id, ...clipFromCard(d), speed: board.item(id).speed || 1, tint: board.item(id).tint ?? null,
    }, fromHere());
    toast(root, "복사했어요. 노래 방이나 다른 화이트보드에 붙일 수 있어요", 2600);
  }

  /** 음 편집 for a song card: the piano roll over a one-card song; each edit sets the card's notes. */
  function editCardNotes(id) {
    const item = board.item(id);
    if (!item || item.kind !== "song") return;
    const d = item.data;
    const temp = new SongDoc();
    const clock = new Clock("edit");
    const src = { t: "src", id: clock.next(), dur: d.dur, notes: d.notes, peaks: d.peaks || "", by: item.by, at: 0 };
    const clip = { t: "clip", id: clock.next(), src: src.id, row: 0, start: 0, offset: 0, length: d.dur, by: item.by, at: 0 };
    temp.apply(src);
    temp.apply(clip);
    editor?.close();
    editor = openNoteEditor(root, {
      song: temp, clipId: clip.id, clock,
      commit: (made) => {
        for (const op of made.ops) temp.apply(op);
        const notes = temp.notesOf(src.id).map(packMs);
        const now = board.item(id);
        // Edited by hand: the notes are now what the person chose; the 조/부른 그대로 choice goes.
        if (now) { const { sung, meant, ...rest } = now.data; apply(setItemOps(session.clock, board, id, { data: { ...rest, notes } })); }
      },
      preview: (p, seconds) => preview(p, seconds),
      canEdit: () => !readOnly(),
      color: colorOf(item.by),
    });
  }

  function nextSpeed() {
    const now = settings().songSpeed || 1;
    const speed = SPEEDS[(SPEEDS.indexOf(now) + 1) % SPEEDS.length];
    setSetting(app.store, "songSpeed", speed);
    player?.setSpeed(speed);
    draw();
  }

  function toggleSoundMode() {
    const next = { original: "piano", piano: "both", both: "original" }[settings().songMode] || "piano";
    setSetting(app.store, "songMode", next);
    player?.setMode(next);
    draw();
  }

  // ---- 잇기: order slots --------------------------------------------------------------

  function unlinkAll() {
    const made = { ops: [], atoms: [] };
    for (const l of [...board.links(), ...board.withs()]) {
      const one = unlinkOps(session.clock, board, l.id);
      made.ops.push(...one.ops);
      made.atoms.push(...one.atoms);
    }
    const n = made.ops.length;
    if (!apply(made) && !n) return void toast(root, "아직 이은 줄이 없어요", 1800);
    // (One press takes them all: it says so, and gives them back in one.)
    if (n) toast(root, `이은 줄 ${n}개를 지웠어요`, 5000, { label: "되돌리기", run: () => step("undo") });
  }

  /** Slots 1, 2, 3…: keep the lines as they are now, or bring a kept order back. */
  function openSlots() {
    closeExtra?.();
    const menu = h("div", { class: "slot-menu", id: "slot-menu", role: "dialog", "aria-label": "순서 칸" });
    const anchor = railButtons.get("order-slots");
    let count = Math.max(SLOTS_SHOWN, ...board.slots().map((s) => s.n));
    const paint = () => {
      const saved = new Map(board.slots().map((s) => [s.n, s]));
      mount(menu,
        h("p", { class: "slot-title", text: "순서 칸" }),
        ...Array.from({ length: count }, (_, i) => {
          const n = i + 1;
          const s = saved.get(n);
          return h("div", { class: "slot-row" + (s && slotStands(board, n) ? " current" : "") },
            h("span", { class: "slot-n", text: String(n) }),
            h("span", { class: "slot-what", text: s ? s.name || `줄 ${s.pairs.length}개` : "비어 있음" }),
            s && h("button", { type: "button", class: "chip", id: "slot-use-" + n, text: "불러오기", onclick: () => { apply(useSlotOps(session.clock, board, n, session.memberId)); close(); } }),
            !readOnly() && h("button", { type: "button", class: "chip", id: "slot-save-" + n, text: "저장", onclick: () => { apply(saveSlotOps(session.clock, board, n, session.memberId)); draw(); paint(); toast(root, n + "번 칸에 지금 순서를 담았어요"); } }));
        }),
        count < 9 && h("button", { type: "button", class: "chip slot-more", id: "slot-more", text: "+ 칸", onclick: () => { count++; paint(); } }));
    };
    paint();
    body.append(menu);
    besideRail(menu, anchor);
    let stopGuard = () => {};
    setTimeout(() => { if (open) stopGuard = closeOnOutside((t) => menu.contains(t) || t === anchor || !!anchor?.contains(t), () => close(), menu); }, 0);
    let open = true;
    function close() {
      if (!open) return;
      open = false;
      menu.remove();
      stopGuard();
      if (closeExtra === close) closeExtra = null;
    }
    closeExtra = close;
  }

  // ---- the modes, set up as one likes ------------------------------------------------------

  /** 모드 꾸미기: how large the modes are, words or signs, their order and which show (where they stand: by hand, ui/board-pieces.js). */
  function openBarSettings() {
    closeExtra?.();
    openSheet(root, "모드 꾸미기", (panel) => {
      const set = (key, value) => { setSetting(app.store, key, value); buildModes(); measureInsets(); paint(); draw(); };
      const list = h("div", { class: "bar-order", id: "bar-order" });
      const paint = () => {
        const look = barLook();
        list.replaceChildren(...look.order.map((k, i) => {
          const [, name] = MODE_LIST.find(([m]) => m === k);
          const move = (by) => {
            const order = look.order.slice();
            const j = i + by;
            if (j < 0 || j >= order.length) return;
            [order[i], order[j]] = [order[j], order[i]];
            set("boardModesOrder", order);
          };
          return h("div", { class: "bar-order-row", data: { mode: k } },
            h("span", { class: "bar-order-name", text: name }),
            h("button", { type: "button", class: "chip", id: "bar-up-" + k, text: "↑", "aria-label": name + " 앞으로", disabled: i === 0, onclick: () => move(-1) }),
            h("button", { type: "button", class: "chip", id: "bar-down-" + k, text: "↓", "aria-label": name + " 뒤로", disabled: i === look.order.length - 1, onclick: () => move(1) }),
            k !== "all" && h("button", { type: "button", class: "chip", id: "bar-show-" + k, "aria-pressed": String(!look.hidden.has(k)), text: look.hidden.has(k) ? "숨김" : "보임", onclick: () => {
              const hidden = new Set(look.hidden);
              if (hidden.has(k)) hidden.delete(k);
              else {
                hidden.add(k);
                if (mode === k) setMode("all");
              }
              set("boardModesHidden", [...hidden]);
            } }));
        }));
      };
      const look = barLook();
      panel.append(h("div", { class: "form", id: "bar-settings" },
        h("div", { class: "row" }, h("span", { class: "label", text: "크기" }),
          segmented([["1", "작게", "bar-size-1"], ["2", "보통", "bar-size-2"], ["3", "크게", "bar-size-3"]], String(look.size), (v) => set("boardBarSize", Number(v)), "barSize")),
        h("div", { class: "row" }, h("span", { class: "label", text: "보기" }),
          segmented([["words", "아이콘과 이름", "bar-words"], ["icons", "아이콘만", "bar-icons"]], look.icons ? "icons" : "words", (v) => set("boardModesIcons", v === "icons"), "barLook")),
        h("div", { class: "row" }, h("span", { class: "label", text: "순서와 보이기" }), list),
        h("button", { type: "button", class: "btn quiet", id: "bar-reset", text: "처음대로", onclick: () => {
          for (const key of ["boardBarSize", "boardModesIcons", "boardModesOrder", "boardModesHidden"]) setSetting(app.store, key, undefined);
          buildModes();
          measureInsets();
          paint();
        } })));
      paint();
    });
  }

  // ---- 노래 잇기: a window with only the songs, in their order (ui/join-window.js) ----------------

  let joinWin = null;
  function openJoin() {
    closeExtra?.();
    if (joinWin) return;
    selected = null;
    draw();
    joinWin = openJoinWindow(root, {
      board, clock: session.clock, me: session.memberId, can: !readOnly(), theme: currentTheme,
      colorOf: (card) => (card.tint != null ? memberColor(card.tint, currentTheme()) : colorOf(card.by)),
      nameOf: (card) => cardTitle(card.data),
      numberColor: turnColor,
      act: (made) => apply(made),
      keep: (ops) => { if (ops.length) session.commit("board", ops); draw(); },
      step: (dir) => step(dir),
      canStep: () => [undo.canUndo, undo.canRedo],
      play: (cards, withs, from = 0, toggle = false) => (toggle && soundNow() ? stopPlaying() : playThese(cards, { withs, from })),
      playOne: (id) => playCard(id),
      stop: () => stopPlaying(),
      sound: soundNow,
      send: (cards, withs) => sendToSongRoom(cards, withs),
      say: (text) => toast(root, text),
      buzz: () => buzz(),
      closed: () => { joinWin = null; },
    });
  }
  /** What sounds now, for the window: each card with how far into it (ms), or null. */
  function soundNow() {
    if (starting) return { cards: [] };
    if (!player?.playing) return null;
    const at = player.position;
    return { cards: spans.filter((x) => at >= x.from && at < x.to).map((x) => ({ id: x.id, at: at - x.from })) };
  }

  /** A short buzz where the phone can (a card lifted, a place taken), unless 진동 is off. */
  const buzz = (ms = 8) => buzzOnce(app, ms);

  /** 노래 방으로 보내기: these song cards, in this order, back to back on one row of a song room of mine. */
  function sendToSongRoom(cards, withs = []) {
    if (!cards.length) return void toast(root, "보낼 노래 카드가 없어요");
    openSheet(root, "어느 노래 방으로 보낼까요?", (panel, close) => {
      const wait = h("p", { class: "help", text: "노래 방을 찾는 중…" });
      panel.append(wait);
      reachableRooms(app, ["creative-song"]).then(({ mine, others }) => {
        wait.remove();
        if (!mine.length && !others.length) return void panel.append(h("p", { class: "help", id: "no-song-rooms", text: "노래 방이 아직 없어요. 홈의 창작 +에서 만들 수 있어요." }));
        const pick = (r) => h("button", { class: "kind", type: "button", data: { songRoom: r.id }, onclick: async () => {
          close();
          showStatus("보내는 중…");
          try {
            const n = await putCardsIntoSong(app, r, cards, session.me, roomFiles, withs);
            toast(root, `'${r.name || "노래 방"}'에 ${n}곡을 순서대로 보냈어요`);
          } catch (err) {
            console.warn(err);
            toast(root, "보내지 못했어요. 그 노래 방을 한 번 열었다가 다시 해 주세요.", 3600);
          } finally {
            showStatus(null);
          }
        } }, h("span", { class: "kind-name", text: r.name || "노래 방" }));
        panel.append(h("div", { class: "kinds", id: "send-song-rooms" }, mine.map(pick)));
        if (others.length) panel.append(h("p", { class: "group-label", text: "다른 기기에서 만든 방" }), h("div", { class: "kinds" }, others.map(pick)));
      });
    });
  }

  // ---- 내 노래: my song rooms' clips, from the right ----------------------------------

  async function songsOf(room) {
    const transport = await app.transportFor(room.id);
    const other = new RoomSession({ transport, roomId: room.id, store: app.store });
    try {
      if ((await other.open()) !== "ok") return null;
      const song = await other.load("song");
      return song.layout().map((clip, i) => {
        const src = song.source(clip.src);
        const source = { duration: src.dur / 1000, notes: song.notesOf(src.id).map(noteInSeconds), peaks: src.peaks, blob: src.blob, name: src.name, scale: song.scaleOf(src.id) };
        return { data: cardFromClip({ source, offset: clip.offset, length: clip.length }), label: src.name || "녹음 " + (i + 1), keep: { speed: clip.speed, tint: clip.tint } };
      });
    } finally {
      other.close();
    }
  }

  function openSongDrawer() {
    closeExtra?.();
    const list = h("div", { class: "drawer-list" });
    const panel = h("aside", { class: "drawer", id: "song-drawer", role: "dialog", "aria-label": "내 노래" },
      h("div", { class: "drawer-head" }, h("h2", { class: "drawer-title", text: "내 노래" }),
        h("button", { class: "icon-btn", id: "drawer-close", type: "button", "aria-label": "닫기", onclick: () => close() }, icon("back"))),
      h("p", { class: "help drawer-note", text: "누르면 화이트보드에 놓여요." }),
      list);
    const scrim = h("div", { class: "drawer-scrim", onclick: () => close() });
    root.append(scrim, panel);
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    let open = true;
    function close() {
      if (!open) return;
      open = false;
      scrim.remove();
      panel.remove();
      document.removeEventListener("keydown", onKey);
      if (closeExtra === close) closeExtra = null;
    }
    closeExtra = close;
    const pick = (data, label, keep = null, from = null) => h("button", { type: "button", class: "song-pick", onclick: () => { close(); placeCard(data, keptFields("song", keep, data)); originals.bring(from, [data.blob]); } },
      h("span", { class: "pick-head" }, h("span", { class: "pick-name", text: label }), h("span", { class: "pick-len", text: (data.dur / 1000).toFixed(1) + "초" })),
      settings().piano && data.notes.length ? noteBars(data, "pick-notes") : voiceView(fromBase64(data.peaks || ""), 0, data.dur, { cls: "pick-wave" }));
    const copied = clipboardItem(app.store, "song-clip");
    if (copied) list.append(h("div", { class: "drawer-section" }, h("p", { class: "drawer-group", text: "복사한 클립" }), pick(cardFromClip(copied), copied.source?.name || "복사한 클립", copied, copied.room || null)));
    // My song rooms here, then the ones made on my other devices (home lists those too).
    const remembered = app.store.get("rooms", []).filter((r) => r.kind === "creative-song").sort((a, b) => b.at - a.at);
    const rooms = remembered.slice();
    (async () => {
      for (const extra of (await reachableRooms(app, ["creative-song"])).others) rooms.push(extra);
      if (!open) return;
      if (!rooms.length && !copied) list.append(h("p", { class: "help", text: "아직 노래 방이 없어요. ＋ 넣기의 '소리'로 여기에 바로 넣어도 돼요." }));
      for (const room of rooms) {
        const wait = h("p", { class: "help", text: "불러오는 중…" });
        const box = h("div", { class: "drawer-section" }, h("p", { class: "drawer-room", text: room.name }), wait);
        list.append(box);
        const found = await songsOf(room).catch(() => null);
        if (!open) return;
        wait.replaceWith(found === null ? h("p", { class: "help", text: "이 방을 열지 못했어요" })
          : found.length ? h("div", { class: "drawer-picks" }, found.map(({ data, label, keep }) => pick(data, label, keep, room.id)))
            : h("p", { class: "help", text: "아직 소리가 없어요" }));
      }
    })();
  }

  // ---- 소리 넣기: record or import straight onto the board ---------------------------------

  function openAddSound() {
    if (readOnly() || busy) return;
    closeExtra?.();
    const close = openSheet(root, "소리 넣기", (panel, closeSheet, onClose) => {
      panel.append(h("div", { class: "form", id: "board-add" },
        ...waysIn({ app, roomId: session.roomId, root, name: "board", prefix: "board-add-", mic, canRecord: !readOnly(), onRecord: () => { closeSheet(); startRecording(); } })));
      onClose(() => { if (closeExtra === close) closeExtra = null; });
    });
    closeExtra = close;
  }

  function showStatus(text) {
    status.textContent = text || "";
    status.hidden = !text;
  }

  async function importFile(file) {
    if (busy || readOnly()) return;
    busy = "import";
    showStatus("소리를 읽는 중…");
    try {
      const ctx = await audioContext({ wake: false });
      if (!ctx) throw new Error("no audio");
      let { samples, rate } = await decodeAudioFile(ctx, file);
      // Up to the room as that same file, unless only its start is taken.
      let whole = file;
      if (samples.length > (rate * MAX_TAKE_MS) / 1000) {
        samples = samples.subarray(0, Math.round((rate * MAX_TAKE_MS) / 1000));
        whole = null;
      }
      // The same file as a song card whose original is nowhere (put in before originals went up with
      // the board): it becomes that card's original, for everyone, instead of a second card.
      const lost = await lostCardOf(file.name, (samples.length / rate) * 1000);
      if (lost) {
        await keepOriginal(lost.blob, louder(samples).samples, rate, ctx, whole);
        toast(root, "이 녹음의 원본이 들어왔어요 · 이제 모두 원본으로 들어요", 3600);
        return;
      }
      await placeSound(samples, rate, file.name, whole);
    } catch (err) {
      console.warn(err);
      toast(root, "이 파일은 읽을 수 없어요", 3600);
    } finally {
      busy = null;
      showStatus(null);
    }
  }

  /** The song card on this board a file of this name and length is the lost original of (lostAmong), or null. */
  async function lostCardOf(name, ms) {
    const songs = board.items().filter((it) => it.kind === "song" && it.data?.blob);
    // (Cut into parts, the recording is at least as long as where the furthest of them ends.)
    const reach = new Map();
    for (const { data: d } of songs) reach.set(d.blob, Math.max(reach.get(d.blob) || 0, (d.offset || 0) + d.dur));
    const cards = songs.map((it) => ({ id: it.id, blob: it.data.blob, name: it.data.name, dur: reach.get(it.data.blob) }));
    // This device's own copies are looked up first: a card whose original is here is not lost.
    const here = new Set();
    const same = cards.filter((c) => c.name && c.name === String(name || "").slice(0, 60));
    await Promise.all(same.map(async (c) => { if (await app.blobs.has(c.blob)) here.add(c.blob); }));
    return lostAmong(cards, { name, ms }, (key) => here.has(key) || originals.kept(key));
  }

  /**
   * A card's original from here on: kept on this device under the card's own key, heard at once, sent
   * to the room like any take (so friends hear the voice, not the piano) and kept in my place.
   */
  async function keepOriginal(key, samples, rate, ctx, file = null) {
    const kept = rate === KEEP_RATE ? samples : resample(samples, rate, KEEP_RATE);
    // Up to the room from what is in hand (not read back from this device's store, which may keep nothing).
    holdSound(key, { samples, rate, file });
    originals.put(key, bufferFromSamples(ctx, samples, rate));
    shareTake(app, session, key);
    draw();
    await app.blobs.put(key, encodeWav(kept, KEEP_RATE), "audio/wav");
    app.mySounds?.keep(key);
  }

  async function startRecording() {
    if (busy || readOnly() || !mic.ok) return;
    const ctx = await audioContext();
    if (!ctx) return;
    const recorder = new MicRecorder(ctx);
    try {
      await recorder.start();
    } catch (err) {
      return void micRefused({ app, root, err, retry: () => startRecording() });
    }
    busy = "record";
    let timer = 0;
    const close = openSheet(root, "녹음 중", (panel, closeSheet, onClose) => {
      const time = h("p", { class: "rec-time", id: "board-rec-time", text: "0:00.0" });
      panel.append(h("div", { class: "form" }, time,
        h("button", { class: "btn", id: "board-rec-stop", type: "button", text: "멈추고 화이트보드에 놓기", onclick: () => closeSheet() })));
      timer = setInterval(() => {
        time.textContent = timeText(recorder.seconds * 1000);
        if (recorder.seconds * 1000 >= MAX_TAKE_MS) closeSheet();
      }, 200);
      // (The board left in the middle of a take closes this sheet too: the take goes in all the same.)
      onClose(() => holdOpen(session, putTake()));
      const putTake = async () => {
        clearInterval(timer);
        if (closeExtra === close) closeExtra = null;
        const take = await recorder.stop();
        busy = null;
        if (take.samples.length < take.rate * 0.25) return void toast(root, "녹음이 너무 짧아요");
        await placeSound(take.samples, take.rate, null);
      };
    });
    closeExtra = close;
  }

  /**
   * A sound as a song card on the board, at once (its notes, where the piano is on, come after: find-notes.js);
   * the sound up to the room from what is in hand (`file`: the file it came from, sent as itself) and kept on
   * this device too. The card does not wait for this device's store (some views take seconds to answer, or
   * never do).
   */
  async function placeSound(samples, rate, name, file = null) {
    // A soft take (the phone far away) is made loud enough to hear.
    samples = louder(samples).samples;
    const result = soundShape(samples, rate);
    const blob = newBlobId();
    holdSound(blob, { samples, rate, file });
    app.blobs.put(blob, encodeWav(rate === KEEP_RATE ? samples : resample(samples, rate, KEEP_RATE), KEEP_RATE), "audio/wav");
    const ctx = await audioContext({ wake: false });
    if (ctx) originals.put(blob, bufferFromSamples(ctx, samples, rate));
    shareTake(app, session, blob);
    placeCard(songCardData({ duration: result.duration, notes: result.notes, peaks: toBase64(result.peaks), name: name || undefined, blob, scale: result.scale }));
    keepTake(app, { name, result, blob, where: takeWhere(app, session.roomId) });
  }

  // ---- playing ----------------------------------------------------------------------

  // The cards' recordings, each read once, what is about to be heard first (originals.js).
  let roomFiles = null;
  const originals = new Originals({ app, session, files: () => roomFiles, changed: () => drawSoon() });
  // Where the piano is on, the notes of the cards that have none yet, the chosen card's first (find-notes.js).
  const finder = new NoteFinder({
    todo: () => (settings().piano && !readOnly() ? unread() : []),
    sound: async (key) => takeSound(app, roomFiles, key, await audioContext({ wake: false })),
    sign: (key) => originals.whereabouts(key),
    found: (id, result) => { const made = foundCardNotesOps(session.clock, board, id, result); if (made.ops.length) session.commit("board", made.ops); },
    changed: () => drawSoon(),
  });
  const unread = () => board.items().filter((it) => it.kind === "song" && it.data.blob && !it.data.notes.length)
    .sort((a, b) => (b.id === selected) - (a.id === selected)).map((it) => ({ id: it.id, key: it.data.blob }));
  /** A card's recording is what is heard of it (with the piano on, only when no notes were found in it). */
  const recorded = (card) => (songMode() === "piano" && card.data.notes?.length ? null : card.data.blob || null);

  // `turn` changes whenever something is pressed: what was still being read for the press before never starts late.
  let turn = 0;
  let spans = []; // the cards being played: [{ id, from, to }] in ms, in order

  /** Song cards back to back, from `from` ms on. `solo`: one card by itself; `loop`: what a 올가미 holds. */
  async function playThese(cards, { from = 0, solo: one = null, loop = null, withs = board.withs() } = {}) {
    stopPlaying();
    quietFilms();
    const mine = ++turn;
    const list = layCards(cards, withs).map((p) => ({ id: p.card.id, ...p }));
    const rest = list.filter((x) => x.to > from && !x.card.muted);
    // The press is seen at once, however long the speaker and the recording take: nothing to be seen for a second or two was "재생이 안됌" to whoever pressed.
    const reading = () => { if (mine !== turn || !alive || starting) return; starting = { id: rest[0]?.id ?? list[0].id, solo: one, loop }; draw(); };
    const seen = setTimeout(reading, 80);
    const ctx = await audioContext();
    clearTimeout(seen);
    if (mine !== turn || !alive) return;
    if (!ctx) { stopPlaying(); return void toast(root, "이 브라우저는 소리를 낼 수 없어요"); }
    // Nothing of it can be heard here: it says why, and pretends to play nothing.
    const silent = (x) => !settings().piano && originals.missing(x.card.data.blob);
    if (rest.length && rest.every(silent)) { stopPlaying(); return void sayWhy(rest[0].card); }
    const keys = rest.map((x) => recorded(x.card));
    const first = rest.filter((x) => x.from < from + FIRST_MS).map((x) => recorded(x.card));
    originals.ahead(keys);
    // (All of them too begin with the first one's sound: they went on without it after a second and a half, and nothing was heard.)
    const wait = originals.soon(first, ALONE_WAIT_MS);
    const quick = await Promise.race([wait, new Promise((resolve) => setTimeout(resolve, 60, null))]);
    if (!quick) reading();
    const missing = quick || await wait;
    if (mine !== turn || !alive) return;
    starting = null;
    if (one && missing.length && !settings().piano) {
      draw();
      return void sayWhy(cards[0]);
    }
    const song = cardsSong(cards, withs);
    const s = settings();
    player?.close();
    player = new SongPlayer(ctx, { song: () => song, audioFor: (id) => originals.ask(song.source(id)?.blob), onEnd: () => {
      // 반복: a loop that should go round again starts over (only a play that reached its end comes here).
      const again = loop && repeating.has(loop) && board.lassos().some((l) => l.id === loop);
      stopPlaying();
      if (again && alive) playLasso(loop);
    }, onCut: () => stopPlaying() });
    player.setMode(songMode());
    // Without the piano a recording that is not here is not played as piano either (▶ says why).
    player.pianoFallback = !!s.piano;
    player.setTone(s.pianoTone);
    player.setSpeed(s.songSpeed || 1);
    solo = one;
    soloLasso = loop;
    spans = list;
    player.play(from);
    follow(player);
    draw();
  }

  /** What is likely to be pressed first is read before it is pressed: the first in playing order and those in sight, three of them, one after another. */
  function readInSight() {
    if (!alive || player?.playing || starting) return;
    const seen = [...content.querySelectorAll(".card.song[data-id]")].filter((el) => { const r = el.getBoundingClientRect(); return r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight; }).map((el) => board.item(el.dataset.id));
    const keys = [playOrder(board)[0], ...seen].map((card) => card && recorded(card)).filter(Boolean);
    originals.ahead([...new Set(keys)].slice(0, 3));
  }

  /** Said inside the card itself (or, too small to read, in a notice above the tools). */
  function sayWhy(card) {
    const el = content.querySelector(`.card[data-id="${card.id}"]`);
    const why = whyNot(card);
    if (!el || !sayInside(el, why)) toast(root, why, 3400);
  }

  /** Why a card is not heard: its recording is still on its way, or nowhere. */
  function whyNot(card) {
    if (card.data.blob && originals.kept(card.data.blob)) return "녹음을 읽지 못했어요. 잠시 뒤에 다시 눌러 주세요";
    const p = roomFiles?.namedProgress(card.data.blob) || 0;
    return !originals.open || (p > 0 && p < 1) ? SOON : NO_ORIGINAL;
  }

  /** It plays (or is about to play) by itself. */
  const playsAlone = (id) => (solo === id && !!player?.playing) || starting?.solo === id;

  /** One note to try, in 음 편집. */
  let trying = null;
  async function preview(p, seconds) {
    const ctx = await audioContext();
    if (!ctx) return;
    if (trying?.ctx !== ctx) trying = new SongPlayer(ctx, { song: () => new SongDoc(), audioFor: () => null });
    trying.setTone(settings().pianoTone);
    trying.preview(p, seconds);
  }

  /**
   * What a song card's menu says of its original in 원본 or 둘 다 when this device does not have it:
   * on its way, stopped, or never come (arrival, as in the song room). Nothing until this device has
   * looked for it here and in my place, and nothing once it is here or all of it is in the room.
   */
  const stalls = new Stalls();
  let wakeTimer = 0;
  function originalLine(item) {
    const blob = item.data?.blob;
    if (songMode() === "piano" || !originals.missing(blob)) return "";
    if (!blob) return arrivalLine({ p: 0, none: true }, !!settings().piano);
    stalls.ms = app.stallMs || STALL_MS;
    const now = Date.now();
    if (originals.lost.has(blob) && item.by === session.memberId && !(roomFiles?.namedProgress(blob) > 0)) return arrivalLine({ p: 0, none: true, mine: true }, !!settings().piano);
    return arrivalLine(arrival({ blob, by: item.by, at: item.at }, { progress: roomFiles?.namedProgress(blob) || 0, stalls, me: session.memberId, now,
      wake: (at) => {
        // What is shown may change by itself (a file stops coming): drawn again then, once.
        clearTimeout(wakeTimer);
        wakeTimer = setTimeout(() => { wakeTimer = 0; if (alive) draw(); }, Math.max(30, at - now + 30));
      } }), !!settings().piano);
  }

  /** Originals that are nowhere here are looked for in my other rooms, a little after the board is quiet. */
  let findTimer = 0;
  function findSoon(ms = 1500) {
    clearTimeout(findTimer);
    findTimer = setTimeout(() => originals.find(board.items().map((item) => (item.kind === "song" ? item.data?.blob : null))), ms);
  }

  // A card's own sound (and a photo's full picture) travels with the board (share-take.js): whichever
  // device has the original sends it once, so the others hear the voice itself.
  function shareMine() {
    originals.share(board.items().map((item) => (item.kind === "song" ? item.data?.blob : item.kind === "photo" ? item.data?.file : null)));
    shareFilms();
  }

  function stopPlaying() {
    turn++;
    starting = null;
    player?.stop();
    playing = null;
    solo = null;
    soloLasso = null;
    spans = [];
    cancelAnimationFrame(frameReq);
    draw();
  }

  /** What sounds, told inside its card (playing.js); a card about to sound says its recording is being read. */
  let told = new Set();
  let toldPlaying = false;
  function tell() {
    const el = (x) => content.querySelector(`.card[data-id="${x}"]`);
    const at = player?.position ?? 0;
    const now = starting ? [{ id: starting.id }] : player?.playing ? spans.filter((x) => at >= x.from && at < x.to) : [];
    const ids = new Set(now.map((x) => x.id));
    for (const id of told) if (!ids.has(id) && el(id)) endPlaying(el(id));
    told = ids;
    for (const span of now) {
      const card = el(span.id);
      if (!card) continue;
      if (starting) showReading(card);
      else showPlaying(card, { at: at - span.from, of: span.to - span.from, stop: solo === span.id });
    }
    joinWin?.tick();
    flowOn(now.find((x) => !x.row));
  }

  /**
   * As songs play one after another, the sand goes on along the way from the one that sounds to the next: as far as that one has been heard its dots have become
   * a line, and where the line meets the next card that one begins (the owner, 2 January: "모래가 등등 흘러가면서.. 점이 선으로 바뀌면서 그쪽으로 가는걸 포현한거"). The
   * ways behind stay lines, so one sees how far it has come; once it stops they are what they were.
   */
  function flowOn(here) {
    const row = !here || solo || starting ? [] : spans.filter((x) => !x.row);
    const k = row.findIndex((x) => x.id === here?.id);
    const was = flow;
    if (k < 0) flow = null;
    else {
      const first = Math.min(was?.first ?? k, k);
      const to = row[k + 1]?.id ?? null;
      const p = Math.min(1, Math.max(0, ((player?.position ?? 0) - here.from) / (here.to - here.from)));
      flow = { first, k, to, p, went: was?.k === k && was.first === first ? was.went : new Set(row.slice(first + 1, k + 1).map((x) => x.id)) };
    }
    if (!playing) heard.clear();
    else for (const x of spans) {
      const much = Math.min(1, Math.max(0, ((player?.position ?? 0) - x.from) / (x.to - x.from)));
      if (much || heard.has(x.id)) heard.set(x.id, much);
    }
    if (was?.k !== flow?.k || was?.to !== flow?.to) drawLines();
    fillBeads();
    runSand();
  }
  const GRAINS = 10;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  /** The line as far as the sand has come, and the grains that run along it to its front and a little over that. */
  function runSand() {
    const on = flow && wayTo.get(flow.to);
    if (!on) {
      if (!flowing.hidden) { flowing.hidden = true; flowing.width = 0; }
      return;
    }
    const { way, along, color, size } = on;
    const room = Math.max(24, size);
    const [l, t] = [0, 1].map((k) => Math.round(Math.min(...way.map((p) => p[k])) - room));
    const [w, tall] = [0, 1].map((k) => Math.round(Math.max(...way.map((p) => p[k])) + room - [l, t][k]));
    const fine = Math.min(3, zoom * (devicePixelRatio || 1), Math.sqrt(3e6 / (w * tall)));
    const box = [l, t, w, tall, fine.toFixed(2)].join();
    if (flowing.hidden || flowing.dataset.box !== box) {
      flowing.dataset.box = box;
      flowing.hidden = false;
      Object.assign(flowing, { width: Math.ceil(w * fine), height: Math.ceil(tall * fine) });
      Object.assign(flowing.style, { left: l + "px", top: t + "px", width: w + "px", height: tall + "px" });
    }
    const pen = flowing.getContext("2d");
    pen.setTransform(fine, 0, 0, fine, -l * fine, -t * fine);
    pen.clearRect(l, t, w, tall);
    const s = flow.p * along.long;
    const [a, b, c, d] = wayUntil(way, along.at(s));
    Object.assign(pen, { strokeStyle: color, lineWidth: Math.max(4.6, 2.6 / zoom), lineCap: "round" });
    pen.beginPath();
    pen.moveTo(...a);
    pen.bezierCurveTo(...b, ...c, ...d);
    pen.stroke();
    if (still.matches) return;
    const pale = grainColour(color, currentTheme() === "dark");
    const now = performance.now() / 1000;
    const [back, over] = [Math.min(s, size * 2.6), Math.min(along.long - s, size * 0.55)];
    for (let i = 0; i < GRAINS; i++) {
      const q = (now * 0.75 + i / GRAINS) % 1;
      const [x, y] = wayAt(way, along.at(s - back + q * (back + over)));
      pen.globalAlpha = Math.sin(Math.PI * q) ** 0.6;
      pen.fillStyle = i % 3 ? pale : color;
      pen.beginPath();
      pen.arc(x + Math.sin(i * 2.4) * size * 0.075, y + Math.cos(i * 1.7) * size * 0.075, size * (0.045 + 0.018 * ((i * 7) % 3)), 0, Math.PI * 2);
      pen.fill();
    }
    pen.globalAlpha = 1;
  }

  /** Goes along with what sounds, card after card. */
  function follow(p) {
    const tick = () => {
      if (!alive || player !== p || !p.playing) return;
      playing = spans.find((x) => p.position < x.to)?.id ?? null;
      tell();
      frameReq = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(frameReq);
    tick();
  }

  /** Pressed again while it is still being read: it goes on (calling it off left whoever pressed twice with nothing), and the phone has one more press to give its sound to. */
  const pressAgain = () => void audioContext();

  /** ▶ in the toolbar: every song card in order. */
  async function togglePlay() {
    if (starting && !starting.solo) return pressAgain();
    if (player?.playing && !solo) return stopPlaying();
    // In 노래 with a loop in hand, 전체 재생 is that part.
    // (One that holds no song is none for this: 재생 then only said so, and played nothing.)
    if (mode === "song" && focusLoop && !focusOff && lassoOrder(board, focusLoop).length) return void playLasso(focusLoop);
    const order = playOrder(board);
    if (!order.length) return void toast(root, "재생할 노래 카드가 없어요");
    await playThese(order);
  }

  /** ▶ of one card (on it, or in its menu): just that card. Again stops it. */
  async function playCard(id) {
    if (films.has(id)) return void films.get(id).toggle();
    if (starting?.solo === id) return pressAgain();
    if (playsAlone(id)) return void stopPlaying();
    const card = board.item(id);
    if (!card || card.kind !== "song") return;
    // From the position line when it stands on this card, else from the start (its own speed counted).
    await playThese([{ ...card, muted: false }], { solo: id, from: cursor?.id === id ? Math.min(cursor.ms, card.data.dur - 1) / (card.speed || 1) : 0 });
  }

  /**
   * 노래 works on the last-used loop's part only ("노래 모드에서 그 올가미 선택한 부분만"): the rest dims and
   * 전체 재생 plays that part; a loop just closed lights up what it holds.
   */
  function drawLoopMarks() {
    const all = board.lassos();
    if (focusLoop && !all.some((l) => l.id === focusLoop)) focusLoop = null;
    const focusing = mode === "song" && !!focusLoop && !focusOff && lassoOrder(board, focusLoop).length > 0;
    const inFocus = focusing ? new Set(itemsInLoop(board, focusLoop).map((c) => c.id)) : null;
    content.classList.toggle("focus", focusing);
    for (const el of content.querySelectorAll(".card")) el.classList.toggle("in-focus", !!inFocus?.has(el.dataset.id));
  }

  /** Shows the position line (and its time) on the chosen song card, and a light tick each second while chosen. */
  function drawCursor() {
    if (cursor && (cursor.id !== selected || !board.item(cursor.id) || board.item(cursor.id).removed)) cursor = null;
    for (const el of content.querySelectorAll(".card.song")) {
      const item = board.item(el.dataset.id);
      const notes = trackOf(el);
      if (!item || !notes) continue;
      const chosen = item.id === selected;
      // (Its voice has its seconds on its glass; its notes get a light tick for each, as it sounds.)
      const bare = notes.matches(".card-notes");
      notes.classList.toggle("ticks", chosen && bare);
      if (chosen && bare) notes.style.setProperty("--sec", (100000 * (item.speed || 1) / Math.max(1, item.data.dur)) + "%");
      let line = notes.querySelector(".card-cursor");
      if (cursor?.id !== item.id || heardNow(item.id)) { // (sounding, the line that runs is where it is)
        line?.remove();
        continue;
      }
      if (!line) notes.append(line = h("i", { class: "card-cursor", "aria-hidden": "true" }, h("b", { class: "card-cursor-time" })));
      line.style.left = placeIn(notes, cursor.ms / item.data.dur);
      line.firstChild.textContent = lengthText(cursor.ms / (item.speed || 1));
    }
  }

  /**
   * The position line on a chosen song card: where the finger came down, in the card's own time. A recording has one place where one is: while it
   * sounds it goes on from there, and there is no second line beside the one that runs (the owner, 2 January, of one at 6.5 and one at 140.3
   * seconds: "재생하고싶은곳에 눌러도 재생이 안돼고… 그러니까 따로따로야").
   */
  function setCursor(id, el, clientX) {
    const item = board.item(id);
    if (!item) return;
    cursor = { id, ms: Math.round(timeAt(el, clientX) * item.data.dur) };
    const span = heardNow(id);
    if (span) player.seek(span.from + Math.min(cursor.ms / (item.speed || 1), span.to - span.from - 1));
    draw();
  }
  /** Where a card stands in what is played, when it is the one that sounds now: { from, to }, or null. */
  function heardNow(id) {
    const at = player?.playing && !starting ? player.position : -1;
    return (at >= 0 && spans.find((x) => x.id === id && at >= x.from && at < x.to)) || null;
  }

  /** 분할 at the position line. */
  function cutAtMs(id, ms) {
    const made = splitCardOps(session.clock, board, id, ms, session.memberId);
    cursor = null;
    if (!made.ops.length) {
      toast(root, "끝에 너무 가까워서 자를 수 없어요");
      return void draw();
    }
    apply(made);
    selected = made.ids[0];
    draw();
  }

  /** A loop's ▶: only the song cards inside, in their order (lines first, then from the left). Again stops. */
  async function playLasso(id) {
    if (starting?.loop === id) return pressAgain();
    if (soloLasso === id && player?.playing) return void stopPlaying();
    const order = lassoOrder(board, id);
    if (!order.length) return void toast(root, "올가미 안에 노래 카드가 없어요");
    await playThese(order, { loop: id });
  }

  holds = liveHolds(session, { item: (id) => board.item(id), line: (id) => session.doc(INK_DOC).strokes().some((s) => s.id === id), lay: layHeld, stood: standFriends });
  const offs = [
    session.on("change", ({ doc }) => {
      if (doc === "board" || doc === "room") draw();
      if (doc === "board") {
        shareMine();
        findSoon();
      }
      if (doc === INK_DOC) inkSoon();
      if (doc === "board" || doc === INK_DOC) holds.settle();
      // A full picture all come: it takes the small one's place.
      if (doc === "files" && roomFiles) wantPhotos(true);
      // A chosen song card's menu says how far its original has come.
      if (doc === "files" && menu && board.item(selected)?.kind === "song") placeMenu(true);
    }),
    onThemeChange(draw),
    session.on("sent", () => { if (originals.going.size) drawSoon(); }),
    session.on("whole", () => { if (!roomFiles) return; shareMine(); findSoon(0); wantPhotos(); draw(); }),
  ];
  session.load("board").then(() => {
    draw();
    // Come from a song room's 보내기: on into 노래 잇기, once.
    if (alive && app.jump?.join && app.jump.room === session.roomId) {
      app.jump = null;
      openJoin();
    }
    return session.load("files");
  }).then((files) => {
    if (!alive) return;
    roomFiles = files;
    shareMine();
    findSoon(0);
    wantPhotos();
    draw();
    setTimeout(readInSight, 500);
  });
  session.load(INK_DOC).then(() => inkSoon());
  buildModes();
  measureInsets();
  draw();

  return {
    /** 비서's 바구니: a whiteboard takes everything there is (cards, clips as song cards, words as a text card, drawings). */
    takes(item) {
      return !readOnly() && ["board-items", "song-clip", "song-clips", "text", "ink", "photo", "frames"].includes(item.kind);
    },
    put(item, at = null) {
      const spot = at ? toBoard(at.x, at.y) : null;
      const from = spot && { x: spot.x - 40, y: spot.y - 24 };
      if (item.kind === "board-items") {
        const put = pasteGroup(item.items || [], { strokes: item.strokes || [], at: from });
        joinInOrder(put, item.links, item.withs);
        originals.bring(item.room, (item.items || []).filter((i) => i.kind === "song").map((i) => i.data?.blob));
      } else if (item.kind === "ink" || item.kind === "frames") {
        // At the size it was seen at: screen px into this board's units as it is zoomed now. (A flipbook's frames: side by side.)
        const unit = boardInk?.unitsPerPx() || INK_UNIT;
        const lists = item.kind === "ink" ? [item.strokes || []] : item.frames.filter((f) => f.length);
        let x = 0;
        const strokes = lists.flatMap((list) => {
          const left = x;
          const wide = Math.max(...list.map((s) => Math.max(...s.pts.filter((_, i) => i % 3 === 0))));
          x += wide + 48;
          return list.map((s) => ({ ...s, pts: s.pts.map((v, i) => (i % 3 === 2 ? v : Math.round((i % 3 === 0 ? v + left : v) * unit))) }));
        });
        pasteGroup([], { strokes, at: from });
      }
      else if (item.kind === "song-clip") {
        const data = cardFromClip(item);
        placeCard(data, keptFields("song", item, data), spot);
        originals.bring(item.room, [data.blob]);
      } else if (item.kind === "song-clips") {
        // In the order they sound, in rows; a whole song room comes with its order as lines (the owner, 14 November: "노래 방에서
        // 한 걸 화이트보드로 넘기면 재생 순서가 잇기로 표시").
        const clips = (item.clips || []).slice().sort((a, b) => a.dx - b.dx || a.dy - b.dy);
        let x = 0;
        let y = 0;
        const put = pasteGroup(clips.map((c) => {
          const data = cardFromClip(c);
          const wide = songWidth(data.dur);
          if (x && x + wide > 760) { x = 0; y += 118; }
          const it = { kind: "song", dx: x, dy: y, data, ...keptFields("song", c, data) };
          x += wide + 36;
          return it;
        }), { at: from });
        if (item.whole) joinInOrder(put, clips.slice(1).map((_, i) => [i, i + 1]));
        originals.bring(item.room, clips.map((c) => c.source?.blob));
      } else if (item.kind === "photo") {
        const wide = 200;
        const where = from || spotFor("photo", { w: item.w, h: item.h });
        pasteGroup([{ kind: "photo", dx: 0, dy: 0, w: wide, ...shownOf(item), data: { src: item.src, w: item.w, h: item.h, ...filmFields(item), ...(item.file ? { file: item.file } : {}), ...(item.alpha ? { alpha: true } : {}) } }], { at: where });
      } else if (item.kind === "text") {
        const where = spot ? { x: Math.round(spot.x - 20), y: Math.round(spot.y - 14) } : spotFor("note");
        apply(addItemOps(session.clock, board, { kind: "note", x: where.x, y: where.y, data: { text: item.text.slice(0, 4000) }, by: session.memberId }));
        // What was hidden in the words stands beside them.
        const photos = (item.atts || []).filter(([, , a]) => a.kind === "photo");
        photos.forEach(([, , a], i) => pasteGroup([{ kind: "photo", dx: 0, dy: 0, data: { src: a.data, w: a.w, h: a.h, ...filmFields(a) } }], { at: { x: where.x + i * 216, y: where.y + 24 + item.text.split("\n").length * 26 } }));
      }
    },
    undo, stepBack: () => step("undo"),
    /** 레퍼런스 → 이 방에 붙이기, a recording: a song card (its sound is already on this device). */
    insertSound(memo, at = null) {
      placeCard(cardFromSound(memo), {}, at ? toBoard(at.x, at.y) : null);
      shareTake(app, session, memo.blob);
      originals.bring(memo.from?.room, [memo.blob]);
    },
    /** 레퍼런스 → 이 방에 붙이기: a memo card. */
    insertText(text) {
      const at = spotFor("note");
      apply(addItemOps(session.clock, board, { kind: "note", x: at.x, y: at.y, data: { text }, by: session.memberId }));
    },
    close() {
      joinWin?.close();
      finishWriting();
      alive = false;
      clearTimeout(wakeTimer);
      clearTimeout(findTimer);
      for (const got of photoShown.values()) if (got?.url) URL.revokeObjectURL(got.url);
      stopFilms();
      for (const view of films.values()) view.rest();
      insetWatch.disconnect();
      railWatch.disconnect();
      plane.destroy();
      boardInk?.destroy();
      liveInk.close();
      holds.close();
      stopTaps();
      stopPick();
      releasePieces(inkTools);
      inkTools.remove();
      roomEl?.style.removeProperty("--top-inset");
      roomEl?.style.removeProperty("--bottom-inset");
      cancelAnimationFrame(frameReq);
      closeExtra?.();
      menu?.stopGuard?.();
      hand.close();
      pieces.close();
      editor?.close();
      stopPickers();
      stopPhotoWatch();
      fingers.stop();
      stopPlaying();
      player?.close();
      trying?.close();
      originals.close();
      finder.close();
      for (const off of offs) off();
      toolbar.remove();
      frame.top.replaceChildren();
      body.classList.remove("board-body");
    },
  };
}
