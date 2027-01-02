// The song room: sing or hum, and it becomes piano notes with the timing you
// sang. Takes become clips on rows; rows play together; clips can be copied,
// pasted, muted, split, joined, locked, moved and deleted, their notes edited,
// and every step undone.
//
// Sound comes in three ways, all on screen from the start: recording in the
// app (where the page may use the microphone), recording with the phone's
// own recorder app (Samsung 녹음 and the like, through the file picker's
// capture), and picking a file. Top right, 원본 | 피아노 decides what is heard
// and seen; the speed button plays 0.5x to 3x; the tone button switches the
// piano between 밝게 and 어둡게. Those three are this device's own choice.

import { linePieces } from "./line-pieces.js";
import { h, icon, iconButton, setIcon, setChildren, segmented, toggle, openSheet, toast, closeOnOutside, mount } from "./dom.js";
import { pianoChoice } from "./piano-choice.js";
import { currentTheme, onThemeChange } from "./theme.js";
import { Timeline, timeText, arrivalLine, NO_ORIGINAL, SOON, PUT_AGAIN } from "./song-view.js";
import { openNoteEditor } from "./note-editor.js";
import { UndoStack } from "../core/undo.js";
import { josa } from "../core/josa.js";
import { memberColor, personColor, INK, PALETTE } from "../core/paint.js";
import {
  MAX_ROWS, foundNotesOp, MAX_TAKE_MS, SongDoc, sourceOp, addClipOps, setClipOps, removeClipOps, splitClipOps, invertSongOps, tempoOps, CLIP_SPEEDS, clipSpan,
  joinClipOps, joinWithSourceOps, combinedSource,
  packMs, noteInSeconds, missingOriginal,
} from "../core/song.js";
import { getSettings, setSetting, roomEntry, songModeOf } from "../identity.js";
import { stepMs, beatMs, barMs, barBeat, snapMs, estimateTempo, tapTempo, countIn, METERS, GRIDS, MIN_BPM, MAX_BPM } from "../core/beat.js";
import { copyItem, clipboardItem, newestOf } from "../clipboard.js";
import { audioContext, SongPlayer } from "../audio/engine.js";
import { Analyzer, ShapeFollower, soundShape } from "../audio/analyze.js";
import { NoteFinder, findingWords } from "./find-notes.js";
import { MicRecorder, micSupport, micProblem } from "../audio/recorder.js";
import { decodeAudioFile, bufferFromSamples } from "../audio/decode.js";
import { encodeWav } from "../audio/wav.js";
import { resample, louder } from "../audio/dsp.js";
import { toBase64 } from "../audio/peaks.js";
import { newBlobId } from "../sync/blobs.js";
import { keepTake, takeWhere } from "./keep-take.js";
import { soundTitle } from "./names.js";
import { buzz } from "./chime.js";
import { holdOpen, shareTake, takeSound, holdSound } from "./share-take.js";
import { plateChip } from "./room-plate.js";
import { roomHand, toolsIn } from "./room-hand.js";
import { Originals } from "./originals.js";
import { sayInside, FIRST_MS, ALONE_WAIT_MS } from "./playing.js";
import { reachableRooms, meIn, sendOriginals } from "./room-actions.js";
import { KEEP_RATE, RECORDING_TYPES, soundPickers, waysIn as soundWays, pickerHelp as noChooserHelp, micRefused, micReason, importLabel, importHelp, isApple } from "./sound-in.js";
import { shareInHint } from "./share-in.js";
import { RoomSession } from "../sync/session.js";
import { addItemOps, cardFromClip, clipFromCard, clipFromSound, keptFields, setItemOps } from "../core/board.js";
import { Stalls, STALL_MS, arrival } from "../core/files.js";

const MIN_TAKE_MS = 250;
const PRESENCE_EVERY_MS = 120;
const LIVE_EVERY_MS = 150;
const AHEAD_MS = 20000; // what is heard in the next twenty seconds is read ahead
export const SPEEDS = [1, 1.5, 2, 3, 0.5];

export function mountSongRoom(body, app, session, frame) {
  const song = session.doc("song");
  const root = app.root;
  const undo = new UndoStack(100, 0);
  const settings = () => getSettings(app.store);
  // What the song is heard and seen as: the recording itself, unless the piano is on (settings).
  const songMode = () => songModeOf(settings());
  let loaded = false;
  let selected = null;
  let selectedRow = 0;
  let playhead = 0;
  let player = null;
  let rec = null;
  let busy = null;
  let frameReq = 0;
  let alive = true;
  let menu = null;
  let menuView = "main"; // the clip menu's words, or "tints" (색)
  let editor = null;
  const peerRecs = new Map(); // peer key → { row, at, since, name, color }
  // 올가미 in the song room (the owner: "노래 만들기에서도 올가미 기능도 있어야… 센스 있게"): the
  // clips a drawn loop went round, worked on together until let go.
  let group = new Set();
  let groupMenu = null;
  let groupView = "main";
  let groupRepeat = false;

  body.classList.add("song-body");
  const timeline = new Timeline({
    seek: (ms) => seek(ms),
    tapEmpty: (ms, row) => {
      // Gathered clips are let go by an empty place, as a chosen one is: that touch does only that.
      if (letGroupGo()) return void draw();
      selectedRow = Math.min(row, Math.max(0, song.rowCount() - 1));
      select(null);
      seek(ms);
    },
    // A tap is a place too (the owner: "15초에 거기 가가지고 그 한번 터치해서… 분할 누르면 거기 딱"):
    // stopped, the playhead comes to where the clip was touched, unless it already stood
    // inside that clip (put there on the time bar first). A tap on the chosen clip aims again.
    // The one that sounds goes on from where its sand is touched, as a card on the whiteboard does.
    select: (id, ms, onSand) => {
      letGroupGo();
      if (onSand && !rec && goOnFrom(id, ms)) return void select(id);
      if (ms != null && !rec && !player?.playing && (selected === id || !insideClip(id))) seek(ms);
      select(id);
    },
    play: (id) => playClip(id),
    // Let go on 비서's icon at the top: a copy goes to it.
    root, give: (id) => (group.has(id) && group.size > 1 ? copyGroup() : copyClip(id)),
    move: (id, start, row) => (group.has(id) && group.size > 1 ? moveGroup(id, start, row) : moveClip(id, start, row)),
    lasso: (ids) => {
      setLasso(false);
      group = new Set(ids.filter((id) => song.clip(id) && !song.clip(id).removed));
      if (!group.size) toast(root, "둘러싼 클립이 없어요. 클립들을 크게 둘러 주세요", 2400);
      select(null);
      draw();
    },
    // Touched instead: that clip is gathered, touched again let go, and the 올가미 stays for the next one. An empty place puts it off.
    lassoTap: (id) => {
      if (!id) return void setLasso(false);
      if (!group.delete(id)) group.add(id);
      select(null);
    },
    canMove: (id) => !readOnly() && !song.clip(id)?.locked,
    zoomed: () => {},
    rowMute: (row) => muteRow(row),
    rowSolo: (row) => soloRowToggle(row),
    buzz: (ms) => buzz(app, ms),
  });
  body.append(timeline.el);

  // ---- controls ------------------------------------------------------------------

  // The nameplate's second line: where in the song one is, then its small tools by name (박자 says its own once it is set).
  const clockTime = h("span", { class: "plate-where", id: "song-clock", text: "0:00.0" });
  const clock = plateChip("beat", "metronome", "박자", "박자 (빠르기, 박자표, 메트로놈)", () => openBeatSheet());
  const beatLabel = clock.querySelector(".plate-chip-name");
  beatLabel.id = "beat-label";
  const zoomOut = plateChip("zoom-out", "minus", null, "좁게 보기", () => timeline.setZoom(timeline.pps / 1.4, playhead));
  const zoomIn = plateChip("zoom-in", "plus", null, "넓게 보기", () => timeline.setZoom(timeline.pps * 1.4, playhead));
  const lassoButton = plateChip("song-lasso", "lasso", "올가미", "올가미 (두르거나 눌러서 여러 클립 고르기)", () => setLasso(!timeline.lassoOn));
  function setLasso(on) {
    timeline.setLasso(on);
    lassoButton.setAttribute("aria-pressed", String(!!on));
    if (on) toast(root, "둘러 그리거나 눌러서 고르세요", 1800);
  }
  const modeSwitch = segmented([["original", "원본", "mode-original"], ["piano", "피아노", "mode-piano"], ["both", "둘 다", "mode-both"]], settings().songMode, (mode) => setMode(mode), "mode");
  modeSwitch.classList.add("mode-switch");
  modeSwitch.setAttribute("aria-label", "듣는 방식");
  // What each one is, held or pointed at (the owner, 26 November: "같이는 또 뭐야"): '둘 다' is the
  // recording and the piano over it at once.
  for (const [id, words] of [["mode-original", "원본: 내 녹음 그대로"], ["mode-piano", "피아노: 찾은 음을 피아노로"], ["mode-both", "둘 다: 원본과 피아노를 겹쳐서"]]) {
    const b = modeSwitch.querySelector("#" + id);
    if (b) b.title = words;
  }
  modeSwitch.id = "song-hear";
  const line = linePieces({ store: app.store, kind: "creative-song", room: () => body.closest(".room"), top: frame.top, cls: "song-top",
    things: [clockTime, clock, h("span", { class: "plate-pair", id: "song-zoom" }, zoomOut, h("span", { class: "plate-pair-name", "aria-hidden": "true", text: "확대" }), zoomIn), lassoButton, modeSwitch] });
  line.start();

  const startButton = iconButton("to-start", "start", "처음으로", () => seek(0), "처음");
  const playButton = iconButton("play", "play", "재생", () => togglePlay(), "재생");
  const recordButton = iconButton("record", "record", "녹음", () => toggleRecord(), "녹음");
  recordButton.classList.add("rec-btn");
  const undoButton = iconButton("undo", "undo", "되돌리기", () => step("undo"));
  const redoButton = iconButton("redo", "redo", "다시하기", () => step("redo"));
  const speedButton = h("button", { class: "icon-btn speed-btn", id: "speed", type: "button", "aria-label": "재생 빠르기", data: { cap: "빠르기" }, onclick: () => nextSpeed() });
  const toneButton = iconButton("tone", "sun", "피아노 음색", () => setTone(settings().pianoTone === "dark" ? "bright" : "dark"), "음색");
  // ● with what the phone's recorder app keeps (the owner, 26 November: "다른 진짜 녹음 어플로 들어가서 녹음,
  // 거기도 저장되고 여기로 또 옮겨지고"; 3 December: "폰 녹음 앱으로 녹음하기 누르면 파일 앱이 뜬다"). No page can
  // open the recorder and get the take back (sound-in.js), so ● chosen this way says what it does: it opens
  // the file chooser at once (a <label>: a picker opened from script is refused on some phones), and the
  // take made in the recorder app (or 음성 메모) comes in as a clip where the playhead is.
  const recordImport = h("label", { class: "icon-btn rec-btn", id: "record-import", for: "song-rec-file", "aria-label": "녹음 (" + importLabel() + ")", data: { cap: "녹음" } }, icon("record"));
  // "app" or "import"; ways kept from before (the recorder app, a voice memo) are "import" now.
  const recordWay = () => { const way = getSettings(app.store).recordWith; return way === "app" ? "app" : way ? "import" : null; };
  const onPhone = () => matchMedia("(pointer: coarse)").matches && (isApple() || /Android/i.test(navigator.userAgent || ""));
  // 손 (ui/room-hand.js): back and forward, what one does with a song, and ＋ 넣기, the one way sounds come in.
  const hand = roomHand({
    id: "song-tools", cls: "song-tools", steps: [undoButton, redoButton], tools: [startButton, playButton, recordButton, speedButton, toneButton],
    add: {
      id: "import",
      items: (tool) => [
        tool("add-file", "upload", "파일", null, { forFile: "song-file", label: importLabel() }),
        frame.reference && tool("add-takes", "wave", "내 녹음", () => frame.reference("sounds")),
        copiedClips() && tool("add-paste", "paste", "붙이기", () => pasteCopied()),
      ],
    },
  });
  const addButton = hand.plus;
  const toolbar = hand.el;
  body.after(toolbar);

  // The pickers (opened by <label>s; a tap that opens nothing gets a way out, see sound-in.js).
  const { inputs: pickers, stop: stopPickerWatch } = soundPickers("song", {
    onFile: (file) => { closeWays?.(); importFile(file); },
    onSilent: () => { if (alive) { closeWays?.(); noChooserHelp({ app, roomId: session.roomId, root, mic }); } },
  });
  body.append(...pickers);
  // ●'s own door: the same, sounds only (sound-in.js RECORDING_TYPES).
  const { inputs: recPickers, stop: stopRecWatch } = soundPickers("song-rec", {
    accept: RECORDING_TYPES,
    onFile: (file) => importFile(file),
    onSilent: () => { if (alive) noChooserHelp({ app, roomId: session.roomId, root, mic }); },
  });
  body.append(...recPickers);
  const status = h("div", { class: "song-status", id: "song-status", role: "status", hidden: true });
  const start = h("div", { class: "song-start", id: "song-start", hidden: true });
  body.append(status, start);
  // 옆 패널 (the owner chose it for an iPad lying down): on a wide screen the chosen clip's words
  // and actions stand at the side instead of floating over the rows; with nothing chosen, what the
  // song is. The timeline keeps the rest of the width, so nothing is covered.
  const side = h("aside", { class: "song-side", id: "song-side", "aria-label": "고른 클립" });
  body.append(side);
  const wideSide = matchMedia("(min-width: 1000px) and (min-height: 600px) and (orientation: landscape)");
  // Its own controls (the owner: "폴드폰처럼 크기를 줄였다", "손을 기대고 하는데… 잠금… 아이콘 검정으로
  // 조그마낳게… 아무것도 안눌리게", "잠시 옆에 숨기기로", "패널을 안보고 또 보고"): its width by its inner
  // edge, a small lock (a resting hand presses nothing), hide to a tab at the screen's edge and back.
  // Kept on this device.
  const SIDE_MIN = 11;
  const SIDE_MAX = 26;
  const sideLook = () => ({ w: 15, locked: false, hidden: false, ...(getSettings(app.store).songSide || {}) });
  // 벤토 (the owner, 21 November: "벤토 그리드… 기능 숨기기·다시 넣기, 꾹 누르면 편집, 크기"): one list of a
  // clip's tiles - their order, the ones put away, the wide ones - for both the side panel's grid and
  // the phone's floating menu (the same tiles at every size; the grid packs with no holes, as
  // gridstack's compact does, by the grid's own dense flow).
  const tileLook = () => {
    const t = getSettings(app.store).songTiles || {};
    const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
    return { order: list(t.order), hidden: list(t.hidden), wide: list(t.wide) };
  };
  const saveTiles = (patch) => setSetting(app.store, "songTiles", { ...tileLook(), ...patch });
  let tileEdit = false;
  const saveSide = (patch) => setSetting(app.store, "songSide", { ...sideLook(), ...patch });
  const sideLock = h("button", { class: "side-lock", id: "side-lock", type: "button", onclick: (e) => { e.stopPropagation(); saveSide({ locked: !sideLook().locked }); paintSide(); buzz(app, 8); } }, icon("lock"));
  const sideHide = h("button", { class: "side-hide", id: "side-hide", type: "button", "aria-label": "옆 패널 숨기기", title: "옆 패널 숨기기", onclick: (e) => { e.stopPropagation(); saveSide({ hidden: true }); paintSide(); } }, icon("hideRight"));
  const sideHead = h("div", { class: "side-head" }, sideLock, sideHide);
  const sideEdge = h("div", { class: "side-edge", id: "side-edge", role: "separator", "aria-orientation": "vertical", "aria-label": "옆 패널 크기 (끌어서)" }, h("span", { class: "grip-bar" }));
  const sideTab = h("button", { class: "side-tab", id: "side-tab", type: "button", "aria-label": "옆 패널 보이기", title: "옆 패널 보이기", onclick: () => { saveSide({ hidden: false }); paintSide(); } }, icon("showLeft"));
  side.append(sideHead);
  body.append(sideEdge, sideTab);
  function paintSide() {
    const look = sideLook();
    body.style.setProperty("--side-w", Math.max(SIDE_MIN, Math.min(SIDE_MAX, look.w)) + "rem");
    body.classList.toggle("side-hidden", !!look.hidden);
    side.classList.toggle("locked", !!look.locked);
    sideLock.setAttribute("aria-pressed", String(!!look.locked));
    sideLock.setAttribute("aria-label", look.locked ? "잠금 풀기 (옆 패널이 다시 눌려요)" : "옆 패널 잠금 (손이 닿아도 안 눌려요)");
    sideLock.title = sideLock.getAttribute("aria-label");
  }
  paintSide();
  // Dragged by its inner edge: wider or narrower, as a split screen is.
  let edgeDrag = null;
  sideEdge.addEventListener("pointerdown", (e) => {
    if (sideLook().locked || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    edgeDrag = { id: e.pointerId };
    try { sideEdge.setPointerCapture(e.pointerId); } catch { /* fine */ }
    side.classList.add("resizing");
  });
  sideEdge.addEventListener("pointermove", (e) => {
    if (!edgeDrag || e.pointerId !== edgeDrag.id) return;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const right = body.getBoundingClientRect().right - 0.6 * rem;
    const w = Math.max(SIDE_MIN, Math.min(SIDE_MAX, (right - e.clientX) / rem));
    body.style.setProperty("--side-w", w.toFixed(2) + "rem");
    edgeDrag.w = w;
  });
  const edgeUp = (e) => {
    if (!edgeDrag || e.pointerId !== edgeDrag.id) return;
    if (edgeDrag.w) saveSide({ w: Math.round(edgeDrag.w * 4) / 4 });
    edgeDrag = null;
    side.classList.remove("resizing");
    timeline.render(model());
  };
  sideEdge.addEventListener("pointerup", edgeUp);
  sideEdge.addEventListener("pointercancel", edgeUp);
  const onWide = () => { if (alive) { menu?.stopGuard?.(); menu?.remove(); menu = null; draw(); } };
  wideSide.addEventListener?.("change", onWide);

  const readOnly = () => !!app.transport?.readOnly || !!session.transport.readOnly;
  const mic = micSupport();

  /** The three ways in, as buttons. Used by the start card and the 소리 넣기 sheet. */
  function waysIn(prefix, after = () => {}) {
    return soundWays({ app, roomId: session.roomId, root, name: "song", prefix, mic, canRecord: !readOnly(), onRecord: () => { after(); toggleRecord(); } });
  }

  /** The ways a sound comes in, told in full: for whoever pressed ● where there is no microphone. */
  let closeWays = null;
  function openWaysSheet() {
    if (readOnly() || rec) return;
    closeWays?.();
    closeWays = openSheet(root, "소리 넣기", (panel, close, onClose) => {
      panel.append(h("div", { class: "form", id: "add-sound" }, ...waysIn("way-", close)));
      onClose(() => { closeWays = null; });
    });
  }

  /** What was copied in a song room (one clip, or some gathered by the lasso), waiting to be put down. */
  const copiedClips = () => !!(clipboardItem(app.store, "song-clip") || clipboardItem(app.store, "song-clips")) && !readOnly();
  const pasteCopied = () => (newestOf(app.store, ["song-clip", "song-clips"])?.kind === "song-clips" ? pasteGroup() : pasteClip());

  // ---- drawing ------------------------------------------------------------------

  /** A clip's colour: its own (색), else the colour of whoever recorded it. */
  function clipColor(clip) {
    return clip.tint != null ? memberColor(clip.tint, currentTheme()) : colorOf(clip.by);
  }
  /**
   * What a clip is (the owner: "녹음 직사각형 이름이 안 나와", "mp3 가지고 왔으면 그것의 이름과
   * 어떤 mp3인지"): its file's name and kind, or 녹음 N for a take made here, and who put it in.
   */
/** A colour dot's words: whose colour it is in this room, if anyone's. */
  function dotLabel(i) {
    const who = session.room.members().filter((m) => m.color === i).map((m) => m.name);
    return who.length ? `${who.join(", ")}의 색` : "색 " + (i + 1);
  }

    function clipName(clip) {
    const src = song.source(clip.src);
    if (!src) return { title: "", kind: null, long: null, who: "" };
    let fallback = "녹음";
    if (!src.name) {
      const takes = [...new Set(song.layout().map((c) => c.src))].map((id) => song.source(id)).filter((s) => s && !s.name).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
      fallback = "녹음 " + (takes.findIndex((s) => s.id === src.id) + 1);
    }
    return { ...soundTitle(src.name, fallback), who: session.room.member(src.by)?.name || "" };
  }


  function colorOf(by) {
    const m = session.room.member(by);
    return m ? personColor(m, currentTheme()) : INK[currentTheme()];
  }

  function peerSelections() {
    const map = new Map();
    for (const p of session.peers) {
      if (p.isMe || !p.state || typeof p.state.sel !== "string") continue;
      const m = session.room.member(p.state.m);
      if (m) map.set(p.state.sel, personColor(m, currentTheme()));
    }
    return map;
  }

  /** Friends recording right now: where they started, growing from when this screen heard of it. */
  function trackPeerRecordings() {
    const live = new Set();
    for (const p of session.peers) {
      const r = p.state?.rec;
      if (p.isMe || !r || typeof r !== "object" || !Number.isFinite(r.row) || !Number.isFinite(r.at)) continue;
      live.add(p.key);
      const m = session.room.member(p.state.m);
      if (!peerRecs.has(p.key)) peerRecs.set(p.key, { row: r.row, at: r.at, since: performance.now() });
      Object.assign(peerRecs.get(p.key), { name: m?.name || "친구", color: m ? personColor(m, currentTheme()) : "#e5484d" });
    }
    for (const key of [...peerRecs.keys()]) if (!live.has(key)) peerRecs.delete(key);
  }

  function model() {
    const clips = song.layout();
    let empty = null;
    if (!loaded) empty = "노래를 불러오는 중…";
    return {
      clips, source: (id) => song.source(id), notesOf: (id) => song.notesOf(id), color: clipColor, name: clipName, group, mode: songMode(), piano: !!settings().piano, showWave: settings().showWave,
      selected, selectedRow, peers: peerSelections(), rows: Math.max(song.rowCount(), rec ? rec.row + 1 : 1, ...[...peerRecs.values()].map((r) => r.row + 1)),
      end: Math.max(song.end(), rec ? rec.start + rec.ms : 0), hasAudio: (id) => !originals.missing(keyOf(id)),
      arrival: (id) => arrivalOf(id),
      finding: (id) => findingWords(finder.state(keyOf(id))),
      sending: (id) => originals.sending(keyOf(id)),
      recording: rec && { row: rec.row, start: rec.start, ms: rec.ms, notes: rec.notes, color: colorOf(session.memberId), peaks: songMode() === "original" ? rec.analyzer.peaks?.values : null },
      others: [...peerRecs.values()].map((r) => ({ row: r.row, start: r.at, ms: performance.now() - r.since, name: r.name, color: r.color })),
      playhead, empty, tempo: song.tempo(), heads: rowHeads(),
    };
  }

  // ---- 줄 머리: who is on each row, 음소거 for the row, 혼자 듣기 --------------------------
  let soloRow = null; // the row heard alone on this device (null: all of them)
  let soloView = null;

  function rowHeads() {
    const rows = new Map();
    for (const c of song.layout()) {
      let r = rows.get(c.lane);
      if (!r) rows.set(c.lane, (r = { row: c.lane, by: [], muted: true }));
      if (!c.muted) r.muted = false;
      if (!r.by.includes(c.by)) r.by.push(c.by);
    }
    return [...rows.values()].map((r) => ({
      row: r.row, muted: r.muted, solo: soloRow === r.row, readOnly: readOnly(),
      colors: r.by.slice(0, 3).map(colorOf),
      names: r.by.map((by) => session.room.member(by)?.name || "누군가").join(", "),
    }));
  }

  /** 음소거 for the whole row, for everyone (as a clip's 음소거 is); one undo step. */
  function muteRow(row) {
    if (readOnly()) return;
    const clips = song.layout().filter((c) => c.lane === row);
    if (!clips.length) return;
    const mute = clips.some((c) => !c.muted);
    const atoms = [];
    for (const c of clips) {
      if (!!c.muted === mute) continue;
      const made = setClipOps(session.clock, song, c.id, { muted: mute });
      if (!made?.ops?.length) continue;
      session.commit("song", made.ops);
      atoms.push(...made.atoms);
    }
    record(atoms);
    toast(root, mute ? `${row + 1}번 줄을 음소거했어요` : `${row + 1}번 줄 소리를 켰어요`, 1600);
    draw();
  }

  /** 혼자 듣기: only this row plays (on this device); again, all of them. */
  function soloRowToggle(row) {
    soloRow = soloRow === row ? null : row;
    soloView = null;
    if (soloRow !== null) {
      const only = soloRow;
      // The song as it is, with only this row's clips: the player reads it as it reads the song.
      soloView = Object.create(song);
      soloView.layout = () => song.layout().filter((c) => c.lane === only);
      soloView.clips = () => soloView.layout();
    }
    toast(root, soloRow === null ? "모든 줄을 들어요" : `${soloRow + 1}번 줄만 들어요`, 1600);
    draw();
  }

  /** What ▶ plays: the song, or one row of it while that row is heard alone. */
  const heard = () => soloView || song;

  function draw() {
    if (!alive) return;
    trackPeerRecordings();
    wakeAt = null;
    timeline.render(model());
    lookAgainAt(wakeAt);
    placeGroupMenu();
    const showStart = loaded && !song.layout().length && !rec && !readOnly();
    if (showStart && !start.childNodes.length) start.append(h("p", { class: "start-title", text: "내 안의 소리를 꺼내 보자" }), h("p", { class: "help", text: settings().piano ? "흥얼거린 음과 길이 그대로 피아노 음이 돼요. 같이 부른 것도, 반주가 있는 것도." : "흥얼거려도 좋아요. 넣은 녹음은 이 방 친구도 바로 들어요." }), ...waysIn("start-"));
    start.hidden = !showStart;
    drawButtons();
    placeMenu();
    drawSide();
    editor?.refresh();
    finder.look();
  }

  /** The others see on the title that I am listening (nothing starts on their side: only my face says it). */
  let toldPlaying = false;
  function tellPlaying() {
    const now = !rec && !!(player?.playing || alone?.player.playing);
    if (now === toldPlaying) return;
    toldPlaying = now;
    session.setPresencePart("play", now ? 1 : null);
  }

  function drawButtons() {
    tellPlaying();
    const playing = !!player?.playing && !rec;
    setIcon(playButton, playing ? "pause" : "play");
    playButton.setAttribute("aria-label", playing ? "멈춤" : "재생");
    playButton.setAttribute("aria-pressed", String(playing));
    // While counting in, the same button calls the take off.
    const counting = busy === "count";
    setIcon(recordButton, rec || counting ? "stop" : "record");
    recordButton.setAttribute("aria-label", rec ? "녹음 끝내기" : counting ? "녹음 그만두기" : "녹음");
    recordButton.classList.toggle("on", !!rec || counting);
    // ● in my colour (the owner, 12 December: "녹음할때 색깔이 굳이 빨강이 되는거 촌스러우니까").
    toolbar.style.setProperty("--me", colorOf(session.memberId));
    recordButton.classList.toggle("no-mic", !mic.ok);
    recordButton.disabled = readOnly() || (!!busy && !rec && !counting);
    const way = recordWay();
    // Where this view has no microphone (inside Claude), ● is the door to the recordings at once: there is
    // nothing to ask, since '여기서 바로 녹음' cannot be (the owner, 4 December: "녹음 어플로 들어가는 것도").
    const showing = rec || counting || readOnly() || (mic.ok && (!way || way === "app")) ? recordButton : recordImport;
    for (const b of [recordButton, recordImport]) if (b !== showing && b.isConnected) b.replaceWith(showing);
    addButton.disabled = readOnly() || !!busy || !!rec;
    undoButton.disabled = !undo.canUndo || !!rec;
    redoButton.disabled = !undo.canRedo || !!rec;
    speedButton.textContent = speedLabel(settings().songSpeed || 1);
    speedButton.setAttribute("aria-label", "재생 빠르기 " + speedLabel(settings().songSpeed || 1));
    const dark = settings().pianoTone === "dark";
    setIcon(toneButton, dark ? "moon" : "sun");
    toneButton.setAttribute("aria-label", "피아노 음색: " + (dark ? "어둡게" : "밝게"));
    toneButton.dataset.tone = dark ? "dark" : "bright";
    for (const b of modeSwitch.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.value === songMode()));
    // Without the piano (the owner, 12 December: "걍 피아노 없애자") there is nothing to choose between.
    modeSwitch.hidden = !settings().piano;
    toneButton.hidden = !settings().piano;
    clockTime.textContent = timeText(playhead);
    const tempo = song.tempo();
    if (tempo) {
      const at = barBeat(playhead, tempo);
      beatLabel.textContent = `♩${tempo.bpm} · ${at.bar}.${at.beat}`;
    } else beatLabel.textContent = "박자";
    clock.classList.toggle("set", !!tempo);
  }

  const speedLabel = (s) => (s === 1 ? "1×" : String(s) + "×");

  function showStatus(text) {
    status.hidden = !text;
    status.textContent = text || "";
  }

  // ---- the recordings on this device --------------------------------------------------

  // A take's own sound is whole on the device that made it; a smaller copy travels in the room's
  // files (share-take.js), so my other devices and my friends hear the voice itself too. Each is read
  // once, what is about to be heard first (originals.js).
  let roomFiles = null;
  const originals = new Originals({ app, session, files: () => roomFiles, changed: () => drawSoon() });
  const keyOf = (srcId) => song.source(srcId)?.blob || null;
  // Where the piano is on, the notes of what has none yet: the chosen clip's recording first (find-notes.js).
  const finder = new NoteFinder({
    todo: () => (settings().piano && !readOnly() ? unread([selected && song.clip(selected)?.src, ...song.layout().map((c) => c.src)]) : []),
    sound: async (key) => takeSound(app, roomFiles, key, await audioContext({ wake: false })),
    sign: (key) => originals.whereabouts(key),
    found: (id, result) => {
      const op = foundNotesOp(session.clock, song, id, result);
      if (op) session.commit("song", [op]);
    },
    changed: () => drawSoon(),
  });
  /** Of these sounds, the ones that came without notes. */
  const unread = (ids) => [...new Set(ids)].filter((id) => id && song.source(id)?.blob && !song.source(id).notes.length).map((id) => ({ id, key: keyOf(id) }));
  /** What a player asks for a sound at every tick: its recording, or null now while it is read. */
  const audioFor = (srcId) => originals.ask(keyOf(srcId));

  let drawQueued = false;
  /** Several recordings found at once are one draw. */
  function drawSoon() {
    if (drawQueued) return;
    drawQueued = true;
    requestAnimationFrame(() => {
      drawQueued = false;
      if (alive) draw();
    });
  }

  /**
   * How a sound's original stands for a screen that does not have it (asked only then): on its way
   * (`p` of it in the room, 0 for one just put in whose first part has not come yet), stopped on its way
   * (`stalled`: nothing new for a while, so its sender's page was closed halfway), or never come (`none`:
   * put in long enough ago, nothing of it in the room). `mine` when I put it in (only I can finish it).
   * Null when all of it is in the room (it is being read). Never "받는 중" for ever, never "없어요" for
   * one still coming (the owner, 10 December: "음이 이방에서 올린사람만 볼 수 있는 그문제").
   */
  const stalls = new Stalls();
  let wakeAt = null; // when what is shown may change by itself (asked while drawing)
  let wakeTimer = 0;
  function arrivalOf(id) {
    const src = song.source(id);
    if (!src?.blob) return null;
    stalls.ms = app.stallMs || STALL_MS;
    const now = Date.now();
    return arrival(src, { progress: roomFiles?.namedProgress(src.blob) || 0, stalls, me: session.memberId, now,
      wake: (at) => { if (at > now && (wakeAt === null || at < wakeAt)) wakeAt = at; } });
  }

  /** Draws again when what is shown may have changed by itself (a file stopped coming), once. */
  function lookAgainAt(at) {
    clearTimeout(wakeTimer);
    wakeTimer = 0;
    if (at !== null && alive) wakeTimer = setTimeout(() => { wakeTimer = 0; draw(); }, Math.max(30, at - Date.now() + 30));
  }

  /** What this device (or my place) has and the room lacks goes to it, each once. */
  function shareMine() {
    originals.share([...song.sources.values()].map((src) => src.blob));
  }

  /** Originals that are nowhere here are looked for in my other rooms, a little after the room is quiet. */
  let findTimer = 0;
  function findSoon() {
    clearTimeout(findTimer);
    findTimer = setTimeout(() => originals.find([...song.sources.values()].map((src) => src.blob)), 1500);
  }

  /** A sound's recording as samples at KEEP_RATE, from wherever it is kept; or null. */
  async function samplesOf(srcId) {
    const sound = await takeSound(app, roomFiles, keyOf(srcId), await audioContext({ wake: false }));
    return sound && (sound.rate === KEEP_RATE ? sound.samples : resample(sound.samples, sound.rate, KEEP_RATE));
  }

  /** The recordings heard in `span` ms of a song from `from` on, soonest first (none where only the piano is heard). */
  function keysFrom(doc, from, span) {
    if (!hearsOriginal()) return [];
    return doc.layout().filter((c) => !c.muted && c.start < from + span && c.start + clipSpan(c) > from)
      .sort((a, b) => a.start - b.start).map((c) => doc.source(c.src)?.blob).filter(Boolean);
  }

  /** Read ahead: the chosen clip's recording, then what is heard from the playhead on. */
  function readAhead() {
    if (!loaded || !hearsOriginal()) return;
    const mine = selected && keyOf(song.clip(selected)?.src);
    originals.ahead([mine, ...keysFrom(heard(), playhead, AHEAD_MS)]);
  }

  function makePlayer(ctx) {
    if (player?.ctx === ctx) return player;
    player?.close(); // (of a sound the phone has taken back: audio/engine.js)
    player = new SongPlayer(ctx, { song: () => heard(), audioFor, onEnd: () => { playhead = player.position; stopFrames(); draw(); } });
    player.setMode(songMode());
    player.pianoFallback = !!settings().piano;
    player.setTone(settings().pianoTone);
    player.setSpeed(settings().songSpeed || 1);
    app.player = player; // for the scenarios: is the metronome clicking?
    return player;
  }

  /** Wakes the sound (from a tap) and has the player ready. (It waits for no recording: ● and a tried note need none.) */
  async function ready() {
    const ctx = await audioContext();
    if (!ctx) {
      toast(root, "이 브라우저는 소리를 낼 수 없어요");
      return null;
    }
    makePlayer(ctx);
    return ctx;
  }

  // ---- playing ------------------------------------------------------------------

  // One thing sounds at a time: the song, or some clips by themselves (`alone`). `turn` changes whenever
  // something is pressed, so what was still being read for the press before never starts late.
  let turn = 0;
  let starting = null; // the clips being read for ▶ ({ ids, all }), told inside them
  let alone = null; // { ids, player, doc, from, group }: clips heard by themselves

  /** The press is seen at once, however long the speaker and the recording take ("읽는 중…" in its clips): call off with clearTimeout. */
  const seenSoon = (mine, ids, all) => setTimeout(() => {
    if (mine !== turn || !alive || starting) return;
    starting = { ids, all };
    showSounding();
  }, 80);
  /** Pressed again while it is still being read: it goes on, and the phone has one more press to give its sound to. */
  const pressAgain = () => void audioContext();

  /** Before anything sounds: the recordings of its first moment, read while the clips say so. What is not here then. */
  async function readFirst(doc, from, ids, all, ms) {
    const mine = turn;
    const keys = keysFrom(doc, from, FIRST_MS);
    originals.ahead([...keys, ...keysFrom(doc, from, AHEAD_MS)]);
    const wait = originals.soon(keys, ms);
    const quick = await Promise.race([wait, new Promise((resolve) => setTimeout(resolve, 60, null))]);
    if (quick || mine !== turn) return quick || [];
    starting = { ids, all };
    showSounding();
    const missing = await wait;
    if (mine === turn) starting = null;
    return missing;
  }

  /** Said inside the clip itself (or, too small to read, in a notice above the tools). */
  function sayWhy(clip) {
    const el = body.querySelector(`.clip[data-id="${clip.id}"]`);
    const why = whyNot(clip.src);
    if (!el || !sayInside(el, why)) toast(root, why, 3400);
  }

  /** Why a recording is not heard: still on its way, or nowhere. */
  function whyNot(srcId) {
    const src = song.source(srcId);
    if (src?.blob && !originals.open) return SOON;
    return src?.blob && originals.kept(src.blob) ? "녹음을 읽지 못했어요. 잠시 뒤에 다시 눌러 주세요" : arrivalLine(arrivalOf(srcId) || { p: 0, none: true }, false) || NO_ORIGINAL;
  }

  /** Whether anything of a song from `from` on can be heard here (piano, clicks, or a recording that is somewhere). */
  function audible(doc, from) {
    if (settings().piano || metronome()) return true;
    const rest = doc.layout().filter((c) => !c.muted && c.start + clipSpan(c) > from);
    return !rest.length || rest.some((c) => !originals.missing(doc.source(c.src)?.blob));
  }

  function stopSong() {
    turn++;
    starting = null;
    if (!player?.playing) return;
    player.stop();
    playhead = player.position;
    stopFrames();
  }

  async function togglePlay() {
    if (rec) return;
    if (starting?.all) return pressAgain();
    if (player?.playing) {
      stopSong();
      showSounding();
      return void draw();
    }
    stopAlone();
    const mine = ++turn;
    const all = heard();
    if (playhead >= all.end() && all.end() > 0) playhead = 0;
    const from = playhead;
    const ids = all.layout().filter((c) => c.start < from + FIRST_MS && c.start + clipSpan(c) > from).map((c) => c.id);
    const seen = seenSoon(mine, ids, true);
    const ctx = await ready();
    clearTimeout(seen);
    if (mine !== turn) return;
    if (!ctx || !audible(all, playhead)) {
      starting = null;
      showSounding();
      const first = ctx && all.layout().find((c) => !c.muted && c.start + clipSpan(c) > playhead);
      return void (first && sayWhy(first));
    }
    await readFirst(all, from, ids, true, ALONE_WAIT_MS);
    if (mine !== turn || !alive) return;
    starting = null;
    player.setMetronome(metronome());
    player.play(playhead);
    timeline.goAlong();
    runFrames();
    draw();
  }

  /** What sounds, told inside the clips: the song's (its own line runs through them), or the ones heard alone. */
  function showSounding() {
    const reading = starting ? starting.ids : [];
    const list = [];
    if (alone?.player.playing) {
      const pos = alone.player.position;
      for (const c of alone.doc.layout()) {
        const of = clipSpan(c);
        // (Also after its end or before its turn: the ones gathered with it stay lit, as one thing.)
        if (alone.group || (pos >= c.start && pos < c.start + of)) list.push({ id: c.id, at: Math.max(0, Math.min(of, pos - c.start)), of, stop: true, line: pos >= c.start && pos < c.start + of });
      }
    } else if (player?.playing && !rec) {
      const pos = player.position;
      for (const c of heard().layout()) if (!c.muted && c.start <= pos && pos < c.start + clipSpan(c)) list.push({ id: c.id, at: pos - c.start, of: clipSpan(c), stop: false, line: false });
    }
    timeline.showSounding(list, reading);
  }

  /** What sounds goes on from `ms` of the song, touched in this clip. False when it is not this clip that sounds now. */
  function goOnFrom(id, ms) {
    const [one, doc, from] = alone?.player.playing ? [alone.player, alone.doc, alone.from] : player?.playing ? [player, heard(), 0] : [];
    const at = one ? one.position : -1;
    const clip = one && doc.layout().find((c) => c.id === id && !c.muted && c.start <= at && at < c.start + clipSpan(c));
    if (!clip) return false;
    const to = Math.max(clip.start, Math.min(clip.start + clipSpan(clip) - 1, ms - from));
    if (one === player) seek(to);
    else one.seek(to);
    showSounding();
    return true;
  }

  function seek(ms) {
    playhead = Math.max(0, Math.round(ms));
    if (player?.playing && !rec) player.seek(playhead);
    timeline.setPlayhead(playhead);
    readAhead();
    drawButtons();
    placeMenu();
  }

  function runFrames() {
    cancelAnimationFrame(frameReq);
    let aheadAt = 0;
    const tick = () => {
      if (!alive) return;
      if (rec) {
        rec.ms = Math.max(rec.ms, rec.recorder.seconds * 1000);
        playhead = rec.start + rec.ms;
        if (rec.ms >= MAX_TAKE_MS) {
          toast(root, "한 번에 3분까지 녹음해요");
          toggleRecord();
        }
        // Finding notes in the whole take so far is the costly part: a few times a second is enough.
        const now = performance.now();
        if (now - rec.lastLook > LIVE_EVERY_MS) {
          rec.lastLook = now;
          rec.notes = rec.analyzer.notes();
          timeline.render(model());
        } else timeline.drawRecording(model().recording);
      } else if (player?.playing) {
        playhead = player.position;
        showSounding();
        if (performance.now() - aheadAt > 1000) {
          aheadAt = performance.now();
          readAhead();
        }
      } else {
        showSounding();
        return void draw();
      }
      timeline.setPlayhead(playhead);
      timeline.follow(playhead);
      clockTime.textContent = timeText(playhead);
      frameReq = requestAnimationFrame(tick);
    };
    frameReq = requestAnimationFrame(tick);
  }

  function stopFrames() {
    cancelAnimationFrame(frameReq);
    showSounding();
  }

  /** A song of just these clips as they stand to each other, the first of them at 0. */
  function songOf(clips) {
    const from = Math.min(...clips.map((c) => c.start));
    const part = new SongDoc();
    let n = 0;
    for (const c of clips) {
      const src = song.source(c.src);
      if (!src) continue;
      if (!part.source(src.id)) part.apply({ t: "src", id: src.id, dur: src.dur, notes: song.notesOf(src.id).map(packMs), peaks: src.peaks || "", by: src.by, at: 0, ...(src.blob ? { blob: src.blob } : {}) });
      part.apply({ t: "clip", id: c.id, src: src.id, row: c.lane ?? 0, start: c.start - from, offset: c.offset, length: c.length, by: c.by, at: 0 });
      const f = {};
      if ((c.speed || 1) !== 1) f.speed = c.speed;
      if (c.muted && clips.length > 1) f.muted = true;
      if (c.chords === false) f.chords = false;
      if (Object.keys(f).length) part.apply({ t: "cset", id: `${++n}@alone`, c: c.id, f });
    }
    return { part, from };
  }

  /**
   * ▶ of one clip, or of the gathered ones (`group`): heard by themselves on a player of their own, told
   * inside them. The song's own playhead stays where it is.
   */
  async function playAlone(clips, group = false) {
    stopSong();
    stopAlone();
    const mine = ++turn;
    if (!clips.length) return;
    const ids = clips.map((c) => c.id);
    const seen = seenSoon(mine, ids, false);
    const ctx = await ready();
    clearTimeout(seen);
    if (mine !== turn) return;
    if (!ctx) { starting = null; return void showSounding(); }
    const { part, from } = songOf(clips);
    starting = null;
    if (!audible(part, 0)) showSounding();
    if (!audible(part, 0)) return void sayWhy(clips.find((c) => clips.length === 1 || !c.muted) ?? clips[0]);
    const missing = await readFirst(part, 0, ids, false, ALONE_WAIT_MS);
    if (mine !== turn || !alive) return;
    if (clips.length === 1 && missing.length && !settings().piano) {
      showSounding();
      return void sayWhy(clips[0]);
    }
    const one = new SongPlayer(ctx, { song: () => part, audioFor: (id) => originals.ask(part.source(id)?.blob), onEnd: () => {
      if (group && groupRepeat && alive) return void one.play(0);
      stopAlone();
    }, onCut: () => stopAlone() });
    one.setMode(songMode());
    one.pianoFallback = !!settings().piano;
    one.setTone(settings().pianoTone);
    one.setSpeed(settings().songSpeed || 1);
    alone = { ids, player: one, doc: part, from, group };
    one.play(0);
    timeline.goAlong();
    const tick = () => {
      if (!alive || alone?.player !== one) return;
      showSounding();
      timeline.follow(from + one.position);
      requestAnimationFrame(tick);
    };
    tick();
    placeMenu();
    placeGroupMenu();
  }

  function stopAlone() {
    if (starting && !starting.all) {
      turn++;
      starting = null;
      showSounding();
    }
    if (!alone) return;
    turn++;
    alone.player.close();
    alone = null;
    showSounding();
    if (!alive) return;
    placeMenu();
    placeGroupMenu();
  }

  /** ▶ or ■ of one clip (inside it, or in its menu). */
  function playClip(id) {
    if (rec) return;
    if (starting?.ids.includes(id)) return pressAgain();
    if (playsAlone(id)) return void stopAlone();
    const clip = song.layout().find((c) => c.id === id);
    if (clip) playAlone([clip]);
  }
  const playsAlone = (id) => !!alone && !alone.group && alone.ids[0] === id;

  /** 원본 or 같이: the recordings are heard, so they are read ahead. */
  function hearsOriginal() { return songMode() === "original" || songMode() === "both"; }

  function setMode(mode) {
    setSetting(app.store, "songMode", mode);
    player?.setMode(mode);
    alone?.player.setMode(mode);
    readAhead();
    app.events.emit("settings");
    draw();
  }

  function setTone(tone) {
    setSetting(app.store, "pianoTone", tone);
    player?.setTone(tone);
    alone?.player.setTone(tone);
    toast(root, tone === "dark" ? "피아노: 어둡게" : "피아노: 밝게", 1400);
    app.events.emit("settings");
    drawButtons();
  }

  function nextSpeed() {
    const now = settings().songSpeed || 1;
    const speed = SPEEDS[(SPEEDS.indexOf(now) + 1) % SPEEDS.length];
    setSetting(app.store, "songSpeed", speed);
    player?.setSpeed(speed);
    alone?.player.setSpeed(speed);
    toast(root, "재생 빠르기 " + speedLabel(speed), 1400);
    drawButtons();
  }

  // ---- recording ----------------------------------------------------------------

  /** How to record: here at once, or what the phone's recorder app (or 음성 메모) keeps. Remembered. */
  function chooseRecordWay() {
    document.getElementById("record-way")?.remove();
    // One menu at a time: a chosen clip's menu goes first (else a tap on this one would only close that).
    if (selected) select(null);
    const anchor = toolbar.querySelector(".rec-btn");
    const r = anchor?.getBoundingClientRect();
    // The menu goes on the next turn: a <label> taken out of the page during its own tap would open nothing.
    const pick = (way) => { setSetting(app.store, "recordWith", way); drawButtons(); setTimeout(() => { menu.remove(); stopOutside?.(); }, 0); };
    const apple = isApple();
    const menu = h("div", { class: "record-way", id: "record-way", role: "menu", "aria-label": "녹음하는 방법" },
      h("p", { class: "record-way-title", text: "어떻게 녹음할까요?" }),
      h("button", { type: "button", class: "btn quiet", id: "record-way-app", text: "여기서 바로 녹음", onclick: () => { pick("app"); toggleRecord(); } }),
      !mic.ok && h("p", { class: "help small warn", id: "record-way-mic", text: micReason(mic.reason) }),
      h("label", { class: "btn quiet", id: "record-way-import", for: "song-rec-file", onclick: () => pick("import") }, importLabel()),
      h("p", { class: "help small", text: importHelp({ videos: false }) + " 고른 녹음은 지금 자리에 들어와요." }),
      ...(apple || !shareInHint() ? [] : [h("p", { class: "help small", id: "record-way-share", text: shareInHint() })]),
      h("p", { class: "help small", text: "고른 대로 기억해요. ● 를 꾹 누르면 다시 골라요." }));
    body.append(menu);
    if (r) {
      const area = body.getBoundingClientRect();
      menu.style.left = Math.max(8, Math.min(area.width - menu.offsetWidth - 8, r.left - area.left + r.width / 2 - menu.offsetWidth / 2)) + "px";
      menu.style.bottom = Math.max(8, area.bottom - r.top + 8) + "px";
    }
    const stopOutside = closeOnOutside((t) => menu.contains(t), () => { menu.remove(); stopOutside?.(); }, menu);
  }
  // 꾹 (half a second) on ●: choose again. The tap that follows is not a recording.
  let recHold = null;
  for (const b of [recordButton, recordImport]) {
    b.addEventListener("pointerdown", (e) => {
      if (rec || busy || readOnly()) return;
      clearTimeout(recHold?.timer);
      recHold = { id: e.pointerId, x: e.clientX, y: e.clientY, fired: false, timer: setTimeout(() => { recHold.fired = true; buzz(app, 10); chooseRecordWay(); }, 500) };
    });
    b.addEventListener("pointermove", (e) => {
      if (recHold && e.pointerId === recHold.id && Math.hypot(e.clientX - recHold.x, e.clientY - recHold.y) > 10) clearTimeout(recHold.timer);
    });
    b.addEventListener("pointerup", () => clearTimeout(recHold?.timer));
    b.addEventListener("pointercancel", () => clearTimeout(recHold?.timer));
    b.addEventListener("click", (e) => {
      if (!recHold?.fired) return;
      recHold = null;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
  }

  async function toggleRecord() {
    if (rec) return stopRecording();
    // On a phone, the first ● asks how (here, or the phone's recorder app); after that it goes straight.
    if (!recordWay() && onPhone() && !busy) return chooseRecordWay();
    // Pressed again while counting in: no take after all.
    if (busy === "count") return void cancelCount?.();
    if (readOnly() || busy) return;
    // Where the page may not use the microphone, say why and offer the phone's recorder.
    if (!mic.ok) return openWaysSheet();
    if (!song.canAddClip()) return void toast(root, "클립은 방 하나에 200개까지예요");
    stopAlone();
    const ctx = await ready();
    if (!ctx) return;
    const row = song.freeRow(playhead, 1, selectedRow);
    if (row === null) return void toast(root, "이 자리에는 줄이 더 없어요. 다른 시간에서 녹음해 주세요");
    const recorder = new MicRecorder(ctx);
    // The notes of a take being sung are followed (and shown as they come) only where the piano is on.
    const analyzer = settings().piano ? new Analyzer(ctx.sampleRate) : new ShapeFollower(ctx.sampleRate);
    let counting = false;
    busy = "mic";
    drawButtons();
    try {
      await recorder.start((chunk) => { if (!counting) analyzer.push(chunk); });
    } catch (err) {
      busy = null;
      console.warn(err);
      drawButtons();
      // Not allowed: one tap brings the browser's own question back; anything else, the other ways in.
      if (err?.name === "NotAllowedError" || err?.name === "SecurityError") return void micRefused({ app, root, err, retry: () => toggleRecord() });
      toast(root, micProblem(err) + " 녹음 앱·파일에서 가져올 수도 있어요.", 4200);
      return void openWaysSheet();
    }
    busy = null;
    if (!alive) return void recorder.stop();
    // 카운트인 (GarageBand's): with a tempo set, one bar of clicks and 1·2·3·4 on screen, then the take.
    if (song.tempo() && settings().countIn !== false) {
      counting = true;
      busy = "count";
      drawButtons();
      const went = await countDown(ctx);
      counting = false;
      busy = null;
      recorder.discard();
      if (!went || !alive) {
        await recorder.stop();
        return void drawButtons();
      }
    }
    const overdub = song.layout().some((c) => !c.muted && c.start + c.length > playhead);
    rec = { recorder, analyzer, row, start: playhead, ms: 0, overdub, notes: [], lastLook: 0 };
    select(null);
    if (!app.store.get("hint:earphones", false)) {
      app.store.set("hint:earphones", true);
      toast(root, "이어폰을 쓰면 다른 소리가 섞이지 않아요", 3600);
    }
    // The other clips play along while you sing (and the metronome, when it is on).
    player.setMetronome(metronome());
    player.play(playhead, { keepGoing: true });
    timeline.goAlong();
    session.setPresence(presence());
    runFrames();
    draw();
  }

  /** The count-in: its clicks on the sound clock, its numbers in the middle; false when called off. */
  let cancelCount = null;
  function countDown(ctx) {
    const { clicks, total } = countIn(song.tempo());
    const t0 = ctx.currentTime + 0.08;
    for (const c of clicks) countClick(ctx, t0 + c.at / 1000, c.accent);
    const num = h("span", { class: "count-in-num" });
    const el = h("div", { class: "count-in", id: "count-in", role: "status", "aria-live": "assertive" }, num, h("span", { class: "count-in-note", text: "녹음 준비" }));
    document.body.append(el);
    return new Promise((resolve) => {
      let raf = 0;
      let timer = 0;
      const finish = (ok) => {
        cancelAnimationFrame(raf);
        clearTimeout(timer);
        el.remove();
        cancelCount = null;
        resolve(ok);
      };
      cancelCount = () => finish(false);
      const show = () => {
        const ms = (ctx.currentTime - t0) * 1000;
        const now = clicks.filter((c) => c.at <= ms).at(-1) || clicks[0];
        if (el.dataset.label !== now.label) {
          el.dataset.label = now.label;
          num.textContent = now.label;
          num.classList.remove("pop");
          void num.offsetWidth;
          num.classList.add("pop");
          if (ms >= 0) buzz(app, now.accent ? 14 : 8);
        }
        raf = requestAnimationFrame(show);
      };
      show();
      timer = setTimeout(() => finish(true), total + 80);
    });
  }

  /** One count-in click on the sound clock: a short tick, higher on the bar's first beat. */
  function countClick(ctx, t, accent) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = accent ? 1760 : 1320;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(accent ? 0.5 : 0.32, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.07);
    osc.onended = () => gain.disconnect();
  }

  async function stopRecording() {
    const r = rec;
    if (!r) return;
    rec = null;
    player?.stop();
    stopFrames();
    const take = await r.recorder.stop();
    if (alive) session.setPresence(presence());
    await putTake(r, take);
  }

  /** A take just sung goes in where it was sung, at once (its notes, where the piano is on, come after: find-notes.js). */
  async function putTake(r, take) {
    if (take.samples.length < (take.rate * MIN_TAKE_MS) / 1000) {
      if (!alive) return;
      toast(root, "녹음이 너무 짧아요");
      return void draw();
    }
    // What you heard while singing reached you late, and your voice reached the
    // page late again: move the take back by that much.
    const shift = r.overdub ? r.recorder.latency() * 1000 + Number(settings().syncMs || 0) : 0;
    const begin = Math.max(0, Math.round(r.start - shift));
    // A take sung softly (the phone far away) is made loud enough to hear.
    const { samples } = louder(take.samples);
    const result = soundShape(samples, take.rate);
    await addTake({ samples, rate: take.rate, result, start: begin, row: r.row, name: null });
    if (!alive) return;
    playhead = begin + Math.round(result.duration * 1000);
    draw();
  }

  // ---- importing ----------------------------------------------------------------

  async function importFile(file) {
    if (busy) return;
    if (!song.canAddClip()) return void toast(root, "클립은 방 하나에 200개까지예요");
    // Reading a file needs no sound, so nothing here waits for the audio to wake.
    const ctx = await audioContext({ wake: false });
    if (!ctx) return void toast(root, "이 브라우저는 소리 파일을 읽을 수 없어요");
    makePlayer(ctx);
    busy = "import";
    drawButtons();
    showStatus("소리를 읽는 중…");
    try {
      const { samples, rate, cut } = await readSound(ctx, file);
      // Up to the room as that same file, unless only its start was taken.
      const whole = cut ? null : file;
      // The same file as a sound whose original is nowhere (put in on a view that kept nothing):
      // it becomes that sound's original, for everyone, instead of a second clip of it.
      const lost = await lostOriginalOf(file.name, (samples.length / rate) * 1000);
      if (lost) {
        await keepOriginal(lost, samples, rate, ctx, whole);
        const clip = song.layout().find((c) => c.src === lost.id);
        if (clip) {
          select(clip.id);
          timeline.revealClip(clip.id);
        }
        toast(root, "이 녹음의 원본이 들어왔어요 · 이제 모두 원본으로 들어요", 3600);
        return;
      }
      const result = soundShape(samples, rate);
      const row = song.freeRow(playhead, Math.max(1, Math.round(result.duration * 1000)), selectedRow);
      if (row === null) throw Object.assign(new Error("no room"), { reason: "rows" });
      await addTake({ samples, rate, result, start: playhead, row, name: file.name, file: whole });
    } catch (err) {
      console.warn(err);
      toast(root, err?.reason === "rows" ? "이 자리에는 줄이 더 없어요" : "이 파일은 읽을 수 없어요", 3600);
    } finally {
      busy = null;
      showStatus(null);
      draw();
    }
  }

  /** A file's sound as it is put in: its first three minutes (`cut` when there was more), made louder when it is quiet. */
  async function readSound(ctx, file) {
    let { samples, rate } = await decodeAudioFile(ctx, file);
    let cut = false;
    if (samples.length > (rate * MAX_TAKE_MS) / 1000) {
      samples = samples.subarray(0, Math.round((rate * MAX_TAKE_MS) / 1000));
      cut = true;
      toast(root, "앞의 3분만 가져왔어요", 3200);
    }
    return { samples: louder(samples).samples, rate, cut };
  }

  /** The sound in this room a file of this name and length is the lost original of (missingOriginal), or null. */
  async function lostOriginalOf(name, ms) {
    // This device's own copies are looked up first: a sound whose original is here is not lost.
    const same = [...song.sources.values()].filter((src) => src.blob && src.name && src.name === String(name || "").slice(0, 60));
    const here = new Set();
    await Promise.all(same.map(async (src) => { if (await app.blobs.has(src.blob)) here.add(src.blob); }));
    return missingOriginal(song, { name, ms }, (key) => here.has(key) || originals.kept(key));
  }

  /**
   * A sound's original from here on: kept on this device under the sound's own key, heard at once, sent
   * to the room like any take (so friends hear the voice, not the piano) and kept in my place.
   */
  async function keepOriginal(src, samples, rate, ctx, file = null) {
    const kept = rate === KEEP_RATE ? samples : resample(samples, rate, KEEP_RATE);
    // Up to the room from what is in hand (not read back from this device's store, which may keep nothing).
    holdSound(src.blob, { samples, rate, file });
    shareTake(app, session, src.blob);
    if (ctx) originals.put(src.blob, bufferFromSamples(ctx, samples, rate));
    await app.blobs.put(src.blob, encodeWav(kept, KEEP_RATE), "audio/wav");
    app.mySounds?.keep(src.blob);
  }

  /**
   * Adds the recording's sound and a clip to the song; its sound goes up to the room from what is in
   * hand (`file`: the file it came from, sent as itself), and is kept on this device too. The clip
   * does not wait for this device's store (some views take seconds to answer, or never do).
   */
  async function addTake({ samples, rate, result, start: at, row, name, file = null }) {
    const ctx = await audioContext({ wake: false });
    const kept = rate === KEEP_RATE ? samples : resample(samples, rate, KEEP_RATE);
    const blob = newBlobId();
    holdSound(blob, { samples, rate, file });
    app.blobs.put(blob, encodeWav(kept, KEEP_RATE), "audio/wav");
    if (ctx) originals.put(blob, bufferFromSamples(ctx, samples, rate));
    shareTake(app, session, blob);
    const by = session.memberId;
    const src = sourceOp(session.clock, song, { duration: result.duration, notes: result.notes, peaks: toBase64(result.peaks), by, at: Date.now(), blob, name, scale: result.scale });
    const length = Math.max(1, Math.round(result.duration * 1000));
    const place = song.freeRow(at, length, row) ?? row;
    const clip = addClipOps(session.clock, song, { src: src.id, row: place, start: at, length, by, at: Date.now() });
    session.commit("song", [src, ...clip.ops]);
    record(clip.atoms);
    if (alive) {
      selectedRow = place;
      // Not chosen by itself: the bar keeps ● and ▶, for the next take or to hear it. A take or a file lands
      // where it may be off the screen (a row below, later in time): shown.
      timeline.revealClip(clip.id);
    }
    keepTake(app, { name, result, blob, where: takeWhere(app, session.roomId) });
  }

  // ---- clips ----------------------------------------------------------------------

  function select(id) {
    if (id !== selected) menuView = "main";
    selected = id && song.clip(id) && !song.clip(id).removed ? id : null;
    if (selected) selectedRow = song.layout().find((c) => c.id === selected)?.lane ?? selectedRow;
    session.setPresence(presence());
    draw();
  }

  const presence = () => ({ m: session.memberId, sel: selected, rec: rec ? { row: rec.row, at: rec.start } : null });

  function record(atoms) {
    if (!atoms.length) return;
    undo.record(atoms, { now: Date.now(), typing: false });
    drawButtons();
  }

  function apply(made) {
    if (!made || !made.ops || !made.ops.length) return false;
    session.commit("song", made.ops);
    record(made.atoms);
    return true;
  }

  function step(dir) {
    const atoms = dir === "undo" ? undo.undo() : undo.redo();
    if (!atoms) return;
    session.commit("song", invertSongOps(song, session.clock, atoms, dir));
    if (selected && song.clip(selected)?.removed) selected = null;
    draw();
  }

  // ---- 올가미: the gathered clips ------------------------------------------------------

  /** What can be done with the gathered clips together, in the bar at the foot; the line over it says how many they are. */
  function placeGroupMenu() {
    for (const id of [...group]) if (!song.clip(id) || song.clip(id).removed) group.delete(id);
    if (!group.size || rec) {
      if (!groupMenu) return;
      groupMenu = null;
      groupView = "main";
      if (hand.held()?.id === "group-menu") {
        hand.hold(null);
        hand.say(null);
      }
      return;
    }
    if (!groupMenu) groupMenu = h("div", { id: "group-menu", role: "toolbar", "aria-label": "올가미로 고른 클립" });
    const clips = [...group].map((id) => song.clip(id));
    const can = !readOnly() && clips.every((c) => !c.locked);
    const tool = toolsIn(groupMenu);
    const see = (view) => { groupView = view; placeGroupMenu(); };
    const muted = clips.every((c) => c.muted);
    const speed = clips[0].speed || 1;
    const removeAll = () => {
      const atoms = [];
      for (const c of clips) {
        const made = removeClipOps(session.clock, song, c.id);
        if (!made?.ops?.length) continue;
        session.commit("song", made.ops);
        atoms.push(...made.atoms);
      }
      record(atoms);
      group = new Set();
      draw();
    };
    const tools = groupView === "tints" && can ? [
      tool("group-tint-back", "back", "뒤로", () => see("main"), { cls: "back" }),
      ...PALETTE.map((_, i) => h("button", { type: "button", class: "menu-dot", data: { tint: String(i) }, "aria-label": dotLabel(i),
        style: { background: memberColor(i, currentTheme()) }, onclick: (e) => { e.stopPropagation(); groupView = "main"; groupSet(() => ({ tint: i })); } })),
      tool("group-tint-none", "undo", "기본", () => { groupView = "main"; groupSet(() => ({ tint: null })); }),
    ] : [
      tool("group-play", alone?.group ? "stop" : "play", alone?.group ? "멈춤" : "듣기", () => playGroup()),
      tool("group-repeat", "replay", "반복", () => { groupRepeat = !groupRepeat; if (groupRepeat && !alone?.group) playGroup(); placeGroupMenu(); }, { pressed: groupRepeat }),
      can && tool("group-speed", { text: speed + "×" }, "빠르기", () => groupSet(() => ({ speed: CLIP_SPEEDS[(CLIP_SPEEDS.indexOf(speed) + 1) % CLIP_SPEEDS.length] }))),
      can && tool("group-tint", "palette", "색", () => see("tints")),
      can && tool("group-mute", muted ? "muted" : "sound", "음소거", () => groupSet(() => ({ muted: !muted })), { pressed: muted }),
      tool("group-copy", "copy", "복사", () => copyGroup()),
      can && tool("group-cut", "cut", "잘라내기", () => { copyGroup(); removeAll(); toast(root, "잘라냈어요 · 비서에게도 있어요", 2800); }),
      can && tool("group-delete", "trash", "지우기", removeAll),
    ];
    hand.hold(groupMenu, () => setChildren(groupMenu, tools.filter(Boolean)));
    hand.say(h("span", { class: "group-count", text: `클립 ${clips.length}개` }));
  }

  /** The gathered clips are let go (what they were playing alone stops). Says whether there were any. */
  function letGroupGo() {
    if (!group.size) return false;
    group = new Set();
    if (alone?.group) stopAlone();
    return true;
  }

  /** The same change to every gathered clip, as one undo step. */
  function groupSet(fields) {
    const atoms = [];
    for (const id of group) {
      const made = setClipOps(session.clock, song, id, fields(song.clip(id)));
      if (!made?.ops?.length) continue;
      session.commit("song", made.ops);
      atoms.push(...made.atoms);
    }
    record(atoms);
    draw();
  }

  /** Dragging one gathered clip takes them all by the same time and rows (if they all fit there). */
  function moveGroup(id, at, row) {
    const lead = song.layout().find((c) => c.id === id);
    if (!lead || readOnly()) return;
    const step = gridStep();
    if (step) at = Math.max(0, Math.round(snapMs(at, step)));
    const dt = at - lead.start;
    const dr = Math.min(row, MAX_ROWS - 1) - lead.lane;
    const moving = song.layout().filter((c) => group.has(c.id));
    if (moving.some((c) => c.locked)) return void toast(root, "잠긴 클립이 있어서 옮길 수 없어요");
    const place = moving.map((c) => ({ id: c.id, start: c.start + dt, row: c.lane + dr, span: clipSpan(c) }));
    if (place.some((p) => p.start < 0 || p.row < 0 || p.row >= MAX_ROWS)) return void toast(root, "그 자리에는 놓을 수 없어요");
    // Every one must lie clear of the clips that stay.
    const stay = song.layout().filter((c) => !group.has(c.id));
    const clash = place.some((p) => stay.some((c) => c.lane === p.row && p.start < c.start + clipSpan(c) && c.start < p.start + p.span));
    if (clash) return void toast(root, "그 자리에는 다른 클립이 있어요");
    const atoms = [];
    for (const p of place) {
      const made = setClipOps(session.clock, song, p.id, { start: p.start, row: p.row });
      if (!made?.ops?.length) continue;
      session.commit("song", made.ops);
      atoms.push(...made.atoms);
    }
    record(atoms);
    draw();
  }

  /** ▶ of the group: only the gathered clips, as they stand to each other; with 반복, again and again. */
  function playGroup() {
    if (starting && !starting.all) return pressAgain();
    if (alone?.group) return void stopAlone();
    playAlone(song.layout().filter((c) => group.has(c.id)), true);
  }

  /** 복사 of the group: put down again at the playhead (here or in another song room), as they stood. */
  function copyGroup() {
    const clips = song.layout().filter((c) => group.has(c.id));
    const from = Math.min(...clips.map((c) => c.start));
    const top = Math.min(...clips.map((c) => c.lane));
    copyItem(app.store, {
      kind: "song-clips", room: session.roomId,
      clips: clips.map((c) => {
        const src = song.source(c.src);
        return { dx: c.start - from, dy: c.lane - top, offset: c.offset, length: c.length, speed: c.speed || 1, tint: c.tint ?? null, muted: !!c.muted, src: c.src,
          source: { duration: src.dur / 1000, notes: song.notesOf(src.id).map(noteInSeconds), peaks: src.peaks, blob: src.blob, name: src.name, scale: song.scaleOf(src.id) } };
      }),
    }, fromHere());
    toast(root, `클립 ${clips.length}개를 복사했어요. 클립을 눌러 '붙여넣기'로 넣어요`, 2600);
  }

  function moveClip(id, at, row) {
    const clip = song.clip(id);
    if (!clip || clip.locked || readOnly()) return;
    const lane = Math.min(row, MAX_ROWS - 1);
    const step = gridStep();
    if (step) at = Math.max(0, Math.round(snapMs(at, step)));
    // On the row it was dropped on, it may not lie over another clip: it goes to the nearest
    // gap where it fits on that row (against its neighbour); when none is near, the row below.
    const span = clipSpan(clip);
    const asked = at;
    const near = song.nearestGap(at, span, lane, id, Math.max(2000, span));
    if (near !== null) at = near;
    const place = near !== null ? lane : song.freeRow(at, span, lane, id);
    if (place === null) return void toast(root, "그 자리에는 놓을 수 없어요");
    if (place === clip.row && at === clip.start) return;
    // Put against a neighbour (or a row down): a short buzz says it took its place.
    if (at !== asked || place !== lane) buzz(app, 10);
    apply(setClipOps(session.clock, song, id, { start: at, row: place }));
    selected = id;
    selectedRow = place;
    draw();
  }

  function copyClip(id) {
    const clip = song.clip(id);
    const src = clip && song.source(clip.src);
    if (!src) return;
    copyItem(app.store, {
      kind: "song-clip", room: session.roomId, src: src.id, offset: clip.offset, length: clip.length, speed: clip.speed || 1, tint: clip.tint ?? null,
      source: { duration: src.dur / 1000, notes: song.notesOf(src.id).map(noteInSeconds), peaks: src.peaks, blob: src.blob, name: src.name, scale: song.scaleOf(src.id) },
    }, fromHere());
    toast(root, "복사했어요. 다른 노래 방에도 붙여넣을 수 있어요", 2400);
    draw();
  }

  /** Where a copy came from, for 비서's 바구니. */
  function fromHere() {
    return { room: session.roomId, name: roomEntry(app.store, session.roomId)?.name || "", kind: "creative-song" };
  }

  /**
   * 여기에 놓기 of a whiteboard's song cards (비서's 바구니): clips one after another on one row from the
   * playhead, each with its own speed, colour and mute; one undo takes them all away.
   */
  function pasteCards(cards) {
    if (readOnly() || !cards.length) return;
    const total = cards.reduce((n, c) => n + Math.round(c.data.dur / (c.speed || 1)), 0);
    const row = song.freeRow(playhead, Math.max(1, total), selectedRow);
    if (row === null) return void toast(root, "이 자리에는 줄이 더 없어요");
    let at = playhead;
    const atoms = [];
    let last = null;
    for (const card of cards) {
      if (!song.canAddClip()) break;
      const d = card.data;
      const { source, offset, length } = clipFromCard(d);
      const src = sourceOp(session.clock, song, { ...source, by: session.memberId, at: Date.now() });
      const clip = addClipOps(session.clock, song, { src: src.id, row, start: at, offset, length, by: session.memberId, at: Date.now() });
      session.commit("song", [src, ...clip.ops]);
      atoms.push(...clip.atoms);
      const looks = { ...((card.speed || 1) !== 1 && CLIP_SPEEDS.includes(card.speed) ? { speed: card.speed } : {}), ...(Number.isInteger(card.tint) && card.tint >= 0 && card.tint <= 7 ? { tint: card.tint } : {}), ...(card.muted ? { muted: true } : {}) };
      if (Object.keys(looks).length) session.commit("song", setClipOps(session.clock, song, clip.id, looks).ops);
      at += Math.round(d.dur / (card.speed || 1));
      last = clip.id;
    }
    record(atoms);
    selectedRow = row;
    if (last) {
      select(last);
      timeline.revealClip(last);
    }
    shareMine();
    originals.find(cards.map((card) => card.data.blob));
  }

  /** What comes in next goes to the time and the row under a point of the screen. */
  function landAt({ x, y }) {
    playhead = Math.max(0, Math.round(timeline.msAt(x)));
    selectedRow = timeline.rowAt(y);
  }

  function pasteClip() {
    const item = clipboardItem(app.store, "song-clip");
    if (!item || readOnly()) return;
    if (!song.canAddClip()) return void toast(root, "클립은 방 하나에 200개까지예요");
    const speed = CLIP_SPEEDS.includes(item.speed) ? item.speed : 1;
    const row = song.freeRow(playhead, Math.round(item.length / speed), selectedRow);
    if (row === null) return void toast(root, "이 자리에는 줄이 더 없어요");
    const ops = [];
    let srcId = item.room === session.roomId && song.source(item.src) ? item.src : null;
    if (!srcId) {
      // From another room: the sound comes along, and its original after it (from that room's files when
      // this device never kept it).
      originals.bring(item.room, [item.source.blob]);
      const src = sourceOp(session.clock, song, { ...item.source, by: session.memberId, at: Date.now() });
      ops.push(src);
      srcId = src.id;
    }
    const clip = addClipOps(session.clock, song, { src: srcId, row, start: playhead, offset: item.offset, length: item.length, by: session.memberId, at: Date.now() });
    session.commit("song", [...ops, ...clip.ops]);
    // Its own speed and colour come along (one undo still takes the clip away).
    const looks = { ...(speed !== 1 ? { speed } : {}), ...(Number.isInteger(item.tint) && item.tint >= 0 && item.tint <= 7 ? { tint: item.tint } : {}) };
    if (Object.keys(looks).length) session.commit("song", setClipOps(session.clock, song, clip.id, looks).ops);
    record(clip.atoms);
    selectedRow = row;
    select(clip.id);
    timeline.revealClip(clip.id);
  }

  /** 붙여넣기 of copied clips (an 올가미's): at the playhead, as they stood to each other; one undo step. */
  function pasteGroup() {
    const item = clipboardItem(app.store, "song-clips");
    if (!item || readOnly()) return;
    const ops = [];
    const atoms = [];
    const made = new Map(); // a source from another room, once
    const placed = [];
    for (const c of item.clips) {
      if (!song.canAddClip()) break;
      let srcId = item.room === session.roomId && song.source(c.src) ? c.src : made.get(c.src);
      if (!srcId) {
        const src = sourceOp(session.clock, song, { ...c.source, by: session.memberId, at: Date.now() });
        ops.push(src);
        song.apply(src);
        srcId = src.id;
        made.set(c.src, srcId);
      }
      const span = Math.round(c.length / (CLIP_SPEEDS.includes(c.speed) ? c.speed : 1));
      const start = playhead + c.dx;
      const row = song.freeRow(start, span, selectedRow + c.dy) ?? null;
      if (row === null) continue;
      const clip = addClipOps(session.clock, song, { src: srcId, row, start, offset: c.offset, length: c.length, by: session.memberId, at: Date.now() });
      for (const op of clip.ops) song.apply(op);
      ops.push(...clip.ops);
      atoms.push(...clip.atoms);
      const looks = {};
      if ((c.speed || 1) !== 1 && CLIP_SPEEDS.includes(c.speed)) looks.speed = c.speed;
      if (Number.isInteger(c.tint)) looks.tint = c.tint;
      if (c.muted) looks.muted = true;
      if (Object.keys(looks).length) {
        const set = setClipOps(session.clock, song, clip.id, looks);
        for (const op of set.ops) song.apply(op);
        ops.push(...set.ops);
      }
      placed.push(clip.id);
    }
    if (!ops.length) return void toast(root, "이 자리에는 줄이 더 없어요");
    originals.bring(item.room, item.clips.map((c) => c.source?.blob));
    session.commit("song", ops);
    record(atoms);
    group = new Set(placed);
    select(null);
    if (placed.length) timeline.revealClip(placed[0]);
  }

  function toggleMute(id) {
    const clip = song.clip(id);
    if (clip) apply(setClipOps(session.clock, song, id, { muted: !clip.muted }));
    draw();
  }

  function splitClip(id) {
    const made = splitClipOps(session.clock, song, id, playhead, session.memberId);
    if (!made) return void toast(root, "재생 위치를 클립 안으로 옮긴 뒤에 나눠 주세요");
    apply(made);
    draw();
  }

  /** 잇기: this clip and the next one on its row become one. */
  async function joinClip(id) {
    const plan = joinClipOps(session.clock, song, id, session.memberId);
    if (!plan) {
      const c = song.clip(id);
      const next = song.nextOnRow(id);
      return void toast(root, next && (next.speed || 1) !== (c?.speed || 1) ? "빠르기가 다른 클립은 이을 수 없어요" : next && (c?.speed || 1) !== 1 ? "빠르기를 바꾼 클립은 같은 녹음끼리만 이을 수 있어요" : "이 줄에서 뒤에 이을 클립이 없어요");
    }
    if (plan.ops) {
      apply(plan);
      return void draw();
    }
    const { a, b } = plan.combine;
    if (a.locked || b.locked) return void toast(root, "잠긴 클립은 이을 수 없어요");
    // Joined without one of its originals it would be silent there for good: it says which, instead.
    const without = settings().piano ? null : [a, b].find((c) => originals.missing(keyOf(c.src)));
    if (without) return void sayWhy(without);
    busy = "join";
    showStatus("잇는 중…");
    try {
      const combined = combinedSource(song, a, b);
      // The joined recording too, when both can be read.
      let blob = null;
      let pcm = null;
      const [one, two] = await Promise.all([samplesOf(a.src), samplesOf(b.src)]);
      if (!(one && two) && !settings().piano) return void sayWhy(one ? b : a);
      if (one && two) {
        const at = (ms) => Math.round((ms / 1000) * KEEP_RATE);
        pcm = new Float32Array(at(b.start + b.length - a.start));
        pcm.set(one.subarray(at(a.offset), at(a.offset + a.length)), 0);
        pcm.set(two.subarray(at(b.offset), at(b.offset + b.length)).subarray(0, pcm.length - at(b.start - a.start)), at(b.start - a.start));
        blob = newBlobId();
        holdSound(blob, { samples: pcm, rate: KEEP_RATE });
        app.blobs.put(blob, encodeWav(pcm, KEEP_RATE), "audio/wav");
        shareTake(app, session, blob);
      }
      const src = sourceOp(session.clock, song, { ...combined, by: session.memberId, at: Date.now(), blob, name: "이은 소리" });
      const made = joinWithSourceOps(session.clock, song, a, b, src, session.memberId);
      const ctx = await audioContext({ wake: false });
      if (pcm && ctx) originals.put(blob, bufferFromSamples(ctx, pcm, KEEP_RATE));
      apply(made);
      selected = made.id;
    } finally {
      busy = null;
      showStatus(null);
      draw();
    }
  }

  /** 잠금: nobody moves, cuts or deletes it; whoever locked it and the room's owner can unlock. */
  function toggleLock(id) {
    const clip = song.clip(id);
    if (!clip) return;
    const me = session.memberId;
    if (clip.locked) {
      const owner = session.room.host() === me;
      if (clip.lockBy && clip.lockBy !== me && !owner) return void toast(root, "잠근 사람과 방장만 풀 수 있어요");
      apply(setClipOps(session.clock, song, id, { locked: false, lockBy: null }));
    } else apply(setClipOps(session.clock, song, id, { locked: true, lockBy: me }));
    draw();
  }

  function deleteClip(id) {
    if (song.clip(id)?.locked) return void toast(root, "잠긴 클립은 지울 수 없어요");
    if (apply(removeClipOps(session.clock, song, id))) selected = null;
    draw();
  }

  function insideClip(id) {
    const c = song.layout().find((x) => x.id === id);
    return !!c && playhead > c.start + 50 && playhead < c.start + clipSpan(c) - 50;
  }

  /**
   * What can be done with the chosen clip: at the side on a wide screen lying down (옆 패널), else in the bar at the foot,
   * in the place of the room's own tools (ui/room-hand.js). Only what can be done now is there (본질 5, "가리지 않는다"),
   * in the whiteboard's order: hear it, cut it, how it sounds and looks, copy, away; then the less usual.
   */
  function placeMenu() {
    const clip = selected && !rec ? song.clip(selected) : null;
    if (!clip || clip.removed) {
      tileEdit = false;
      if (!menu) return;
      menu.stopGuard?.();
      menu.remove();
      menu = null;
      if (hand.held()?.id === "clip-menu") hand.hold(null);
      hand.say(null);
      return;
    }
    const locked = clip.locked || readOnly();
    const next = song.nextOnRow(clip.id);
    const docked = wideSide.matches;
    if (!menu) {
      menu = h("div", { class: docked ? "clip-menu side" : null, id: "clip-menu", role: "toolbar", "aria-label": "고른 클립" });
      if (docked) side.append(menu);
      watchTiles(menu);
      // A tap on the empty rows only lets the clip go; one on another clip chooses it at once (as
      // at the side); the chosen clip, the time bar (to place the playhead for 분할) and the tool
      // bars still work.
      if (!docked) {
        menu.stopGuard = closeOnOutside(
          (t) => menu?.contains(t) || !!document.querySelector(`.clip[data-id="${selected}"]`)?.contains(t) || !!t.closest?.("#ruler"),
          () => select(null), menu, (t) => !!t.closest?.(".clip[data-id]"));
      }
    }
    // At the side they stand as a grid of buttons, the sign above and the word below, as in the bar.
    const make = toolsIn(menu, docked ? "side-btn" : "");
    const item = (can, ...what) => can && make(...what);
    const set = (fields) => { menuView = "main"; apply(setClipOps(session.clock, song, clip.id, fields)); draw(); };
    const see = (view) => { menuView = view; placeMenu(); };
    const tints = menuView === "tints" && !locked;
    menu.classList.toggle("tints", tints);
    let tools;
    let info;
    if (tints) {
      // 색: the people colours in place of the tools, and 기본 (the recorder's). Whose it is, so a colour that is a person's
      // is not taken for theirs (the owner: "색깔 들어가면은 누구 건지도 알 수 있게끔").
      const now = clip.tint ?? null;
      const maker = song.source(clip.src)?.by || clip.by;
      info = [h("p", { class: "menu-info", id: "clip-owner" }, h("span", { class: "hand-swatch small", style: { background: colorOf(maker) } }), `${session.room.member(maker)?.name || "누군가"}의 녹음`)];
      tools = [
        item(true, "clip-tint-back", "back", "뒤로", () => see("main"), { cls: "back" }),
        ...PALETTE.map((_, i) => h("button", { type: "button", class: "menu-dot", data: { tint: String(i) }, "aria-label": dotLabel(i), title: dotLabel(i), "aria-pressed": String(now === i),
          style: { background: memberColor(i, currentTheme()) }, onclick: (e) => { e.stopPropagation(); set({ tint: i }); } })),
        item(now !== null, "clip-tint-none", "undo", "기본", () => set({ tint: null })),
      ];
    } else {
      // What it is: its name, what it came from, who put it in; and that its original is nowhere yet.
      const named = clipName(clip);
      info = [
        h("p", { class: "menu-info", id: "clip-info", text: [named.title, named.long, named.who && josa(named.who, "이", "가") + " 넣었어요"].filter(Boolean).join(" · ") }),
        !settings().piano && !readOnly() && originals.missing(keyOf(clip.src)) && whyNot(clip.src) === NO_ORIGINAL && h("p", { class: "menu-info", id: "clip-arrival", text: NO_ORIGINAL + PUT_AGAIN }),
      ].filter(Boolean);
      const away = item(!locked, "clip-delete", "trash", "지우기", () => deleteClip(clip.id));
      const alone = playsAlone(clip.id);
      tools = [
        item(!rec, "clip-play", alone ? "stop" : "play", alone ? "멈춤" : "듣기", () => playClip(clip.id)),
        item(!locked && insideClip(clip.id), "clip-split", "scissors", "분할", () => splitClip(clip.id)),
        // Its own 빠르기 (1×, 1.5×, 2×, 3×, 0.5×), on top of the whole song's.
        item(!locked, "clip-speed", { text: (clip.speed || 1) + "×" }, "빠르기", () => set({ speed: CLIP_SPEEDS[(CLIP_SPEEDS.indexOf(clip.speed || 1) + 1) % CLIP_SPEEDS.length] })),
        item(!locked, "clip-tint", { color: clipColor(clip) }, "색", () => see("tints")),
        item(!readOnly(), "clip-mute", clip.muted ? "muted" : "sound", "음소거", () => toggleMute(clip.id), { pressed: !!clip.muted }),
        item(true, "clip-copy", "copy", "복사", () => copyClip(clip.id)),
        item(!locked, "clip-cut", "cut", "잘라내기", () => { copyClip(clip.id); deleteClip(clip.id); toast(root, "잘라냈어요 · 비서에게도 있어요", 2800); }),
        !docked && away,
        item(copiedClips(), "clip-paste", "paste", "붙이기", () => pasteCopied()),
        item(!locked && !!next && !next.locked && !busy, "clip-join", "join", "잇기", () => joinClip(clip.id)),
        item(!!settings().piano, "clip-notes", "roll", "음 편집", () => editNotes(clip.id)),
        // 화음: the harmony found under the tune, left out or brought back (only when there is some).
        item(!!settings().piano && !readOnly() && song.hasHarmony(clip.src), "clip-chords", "chords", "화음", () => set({ chords: clip.chords === false }), { pressed: clip.chords !== false }),
        item(true, "clip-send", "send", "보내기", () => sendClip(clip.id)),
        item(!readOnly(), "clip-lock", "lock", clip.locked ? "풀기" : "잠금", () => toggleLock(clip.id), { label: clip.locked ? "잠금 풀기" : "잠금", pressed: !!clip.locked }),
        docked && away,
      ];
    }
    if (docked) return void layTiles(true, tools.filter(Boolean), info);
    hand.hold(menu, () => layTiles(false, tools.filter(Boolean)));
    if (!tileEdit) hand.say(h("span", {}, ...info));
  }

  /**
   * The clip's tools in the order kept, without the ones put away; while editing, what can be changed. What stands there
   * already stays the same button (a press belongs to what it began on).
   */
  function layTiles(docked, tools, info = []) {
    const isTile = (el) => /^clip-/.test(el.id) && !/^clip-tint-/.test(el.id);
    const tiles = tools.filter(isTile);
    const editing = tileEdit && tiles.length > 0;
    menu.classList.toggle("editing", editing);
    if (!tiles.length) return void setChildren(menu, [...info, ...tools]);
    const look = tileLook();
    const rank = new Map(tiles.map((el, i) => [el.id, look.order.includes(el.id) ? look.order.indexOf(el.id) : 1000 + i]));
    tiles.sort((x, y) => rank.get(x.id) - rank.get(y.id));
    const shown = tiles.filter((el) => !look.hidden.includes(el.id));
    const off = tiles.filter((el) => look.hidden.includes(el.id));
    for (const el of shown) {
      el.classList.toggle("wide", docked && look.wide.includes(el.id));
      el.dataset.tile = el.id;
      const minus = el.querySelector(":scope > .tile-minus");
      if (editing && !minus) el.append(h("span", { class: "tile-minus", data: { tileOff: el.id }, "aria-label": "빼기", text: "−" }));
      else if (!editing) minus?.remove();
    }
    const word = (el) => el.getAttribute("aria-label") || el.textContent;
    const foot = editing && h("div", { class: "tile-edit-foot", id: "tile-edit-foot" },
      ...off.map((el) => h("button", { type: "button", class: "chip tile-back", data: { tileBack: el.id }, text: "+ " + word(el),
        onclick: (e) => { e.stopPropagation(); saveTiles({ hidden: tileLook().hidden.filter((id) => id !== el.id) }); placeMenu(); } })),
      h("p", { class: "help small tile-help", text: docked ? "끌어서 순서, 톡 누르면 크게·작게" : "끌어서 순서" }),
      h("button", { type: "button", class: "btn small", id: "tile-done", text: "완료", onclick: (e) => { e.stopPropagation(); tileEdit = false; placeMenu(); } }));
    setChildren(menu, [...info, ...shown, docked && foot].filter(Boolean));
    if (foot && !docked) hand.say(foot);
  }

  /**
   * 꾹 on a tile (half a second) is editing, as a phone's home screen: tiles shake; '−' puts one away;
   * dragged onto another it goes before it; tapped in the grid it turns wide or narrow. While editing
   * a tile's own action does not happen.
   */
  function watchTiles(el) {
    let hold = null;
    let drag = null;
    const tileAt = (x, y) => document.elementFromPoint(x, y)?.closest?.("#clip-menu [data-tile]") || null;
    el.addEventListener("click", (e) => {
      if (!tileEdit && !hold?.fired) return;
      if (e.target.closest?.("#tile-edit-foot")) return;
      e.stopPropagation();
      e.preventDefault();
      if (hold?.fired) hold = null;
    }, true);
    el.addEventListener("pointerdown", (e) => {
      const tile = e.target.closest?.("[data-tile]");
      if (!tile || (e.pointerType === "mouse" && e.button !== 0)) return;
      if (tileEdit) {
        // Whether it began on the tile's '−' (once the tile holds the pointer, every event is the tile's).
        drag = { id: e.pointerId, tile, x: e.clientX, y: e.clientY, moved: false, off: !!e.target.closest?.("[data-tile-off]") };
        try { tile.setPointerCapture(e.pointerId); } catch { /* fine */ }
        return;
      }
      clearTimeout(hold?.timer);
      hold = { id: e.pointerId, x: e.clientX, y: e.clientY, fired: false, timer: setTimeout(() => {
        if (!hold || readOnly()) return;
        hold.fired = true;
        tileEdit = true;
        buzz(app, 12);
        placeMenu();
      }, 500) };
    });
    el.addEventListener("pointermove", (e) => {
      if (hold && e.pointerId === hold.id && !hold.fired && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 8) {
        clearTimeout(hold.timer);
        hold = null;
      }
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 8) return;
      drag.moved = true;
      drag.tile.classList.add("dragging");
      drag.tile.style.translate = `${dx}px ${dy}px`;
    });
    const up = (e) => {
      if (hold && e.pointerId === hold.id && !hold.fired) {
        clearTimeout(hold.timer);
        hold = null;
      }
      if (!drag || e.pointerId !== drag.id) return;
      const { tile, moved, off } = drag;
      drag = null;
      tile.classList.remove("dragging");
      tile.style.translate = "";
      const ids = [...menu.querySelectorAll("[data-tile]")].map((t) => t.dataset.tile);
      if (moved) {
        tile.style.visibility = "hidden";
        const onto = tileAt(e.clientX, e.clientY);
        tile.style.visibility = "";
        if (onto && onto !== tile) {
          const rest = ids.filter((id) => id !== tile.dataset.tile);
          rest.splice(rest.indexOf(onto.dataset.tile), 0, tile.dataset.tile);
          saveTiles({ order: [...rest, ...tileLook().hidden.filter((id) => !rest.includes(id))] });
        }
      } else if (off) {
        saveTiles({ hidden: [...new Set([...tileLook().hidden, tile.dataset.tile])], order: [...ids, ...tileLook().hidden.filter((id) => !ids.includes(id))] });
      } else if (wideSide.matches) {
        const wide = tileLook().wide;
        saveTiles({ wide: wide.includes(tile.dataset.tile) ? wide.filter((id) => id !== tile.dataset.tile) : [...wide, tile.dataset.tile] });
      }
      placeMenu();
    };
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", (e) => {
      if (drag && e.pointerId === drag.id) {
        drag.tile.classList.remove("dragging");
        drag.tile.style.translate = "";
        drag = null;
      }
      if (hold && e.pointerId === hold.id) {
        clearTimeout(hold.timer);
        hold = null;
      }
    });
  }

  /** The side panel with nothing chosen: what the song is, and how to see a clip here. */
  function drawSide() {
    if (!wideSide.matches) return;
    let rest = side.querySelector("#side-summary");
    if (menu) return void rest?.remove();
    if (!rest) {
      rest = h("div", { class: "side-summary", id: "side-summary" });
      sideHead.after(rest);
    }
    const clips = song.layout();
    const people = [...new Set(clips.map((c) => c.by))].map((by) => session.room.member(by)?.name).filter(Boolean);
    const key = [clips.length, song.rowCount(), Math.round(song.end() / 100), people.join()].join("|");
    if (rest.dataset.key === key) return;
    rest.dataset.key = key;
    mount(rest,
      h("p", { class: "side-title", text: "이 노래" }),
      h("p", { class: "side-facts", text: clips.length ? `클립 ${clips.length}개 · 줄 ${Math.max(1, song.rowCount() - 1)}개 · ${timeText(song.end())}` : "아직 클립이 없어요" }),
      people.length > 0 && h("p", { class: "side-facts", text: josa(people.join(", "), "이", "가") + " 불렀어요" }),
      h("p", { class: "help", text: "클립을 누르면 그 클립의 이름과 할 일이 여기에 나와요." }));
  }

  /** 보내기: puts the clip on a whiteboard as a song card, straight into that room. */
  function sendClip(id) {
    const clip = song.clip(id);
    const src = clip && song.source(clip.src);
    if (!src) return;
    // My whiteboards: the ones this device remembers, and the ones made on my other devices
    // (home lists those too; they were missing here, so 보내기 said there were none).
    openSheet(root, "화이트보드로 보내기", (panel, close) => {
      const wait = h("p", { class: "help", id: "boards-wait", text: "화이트보드를 찾는 중…" });
      panel.append(wait);
      reachableRooms(app, ["creative-board"]).then(({ mine, others }) => {
        wait.remove();
        if (!mine.length && !others.length) return void panel.append(h("p", { class: "help", id: "no-boards", text: "화이트보드 방이 아직 없어요. 홈의 창작 +에서 만들 수 있어요." }));
        const pick = (r) => h("button", { class: "kind", type: "button", data: { room: r.id }, onclick: () => { close(); deliver(r, clip, src); } }, h("span", { class: "kind-name", text: r.name || "화이트보드" }));
        panel.append(h("div", { class: "kinds", id: "send-boards" }, mine.map(pick)));
        if (others.length) panel.append(h("p", { class: "group-label", text: "다른 기기에서 만든 방" }), h("div", { class: "kinds", id: "send-boards-others" }, others.map(pick)));
      });
    });
  }

  async function deliver(room, clip, src) {
    showStatus("보내는 중…");
    let other = null;
    try {
      const transport = await app.transportFor(room.id);
      other = new RoomSession({ transport, roomId: room.id, store: app.store });
      if ((await other.open()) !== "ok") throw new Error("room did not open");
      const target = await other.load("board");
      const items = target.items();
      const right = items.reduce((a, b) => (!a || b.x + b.w > a.x + a.w ? b : a), null);
      const source = { duration: src.dur / 1000, notes: song.notesOf(src.id).map(noteInSeconds), peaks: src.peaks, blob: src.blob, name: src.name, scale: song.scaleOf(src.id) };
      const data = cardFromClip({ source, offset: clip.offset, length: clip.length });
      // In a whiteboard this device has not opened yet, I come in as myself (my name, colour and code).
      const by = roomEntry(app.store, room.id)?.memberId || meIn(app, other, room, session.me);
      const made = addItemOps(other.clock, target, { kind: "song", x: right ? right.x + right.w + 60 : 40, y: right ? right.y : 40, data, by });
      other.commit("board", made.ops);
      const keep = keptFields("song", { speed: clip.speed, tint: clip.tint }, data);
      if (Object.keys(keep).length) other.commit("board", setItemOps(other.clock, target, made.id, keep).ops);
      // Its original goes along, so it sounds there for everyone.
      if (src.blob) await sendOriginals(app, other, [src.blob], roomFiles);
      for (let i = 0; i < 100 && other.pending; i++) await new Promise((r) => setTimeout(r, 100));
      // On into 노래 잇기, where it stands last in the row and its place is chosen (board-room.js takes app.jump).
      toast(root, `'${room.name}' 화이트보드로 보냈어요`, 6000, { label: "노래 잇기 열기", run: () => { app.jump = { room: room.id, join: true }; app.go("r-" + room.id); } });
    } catch (err) {
      console.warn(err);
      toast(root, "보내지 못했어요. 그 화이트보드를 한 번 열었다가 다시 해 주세요.", 3600);
    } finally {
      other?.close();
      showStatus(null);
    }
  }

  /** 음 편집: the clip's notes as a piano roll. Edits go through the undo stack like any other step. */
  function editNotes(id) {
    const clip = song.clip(id);
    if (!clip) return;
    editor = openNoteEditor(root, {
      song, clipId: id, clock: session.clock, color: clipColor(clip),
      commit: (made) => apply(made),
      preview: async (p, seconds) => { if (await ready()) player.preview(p, seconds); },
      canEdit: () => !readOnly() && !song.clip(id)?.locked,
      beat: () => beatGrid(),
    });
  }

  // ---- 박자: tempo, meter, metronome, the grid --------------------------------------------

  const metronome = () => (settings().metronome ? song.tempo() : null);

  /** The grid step to snap to (ms), or null when there is no tempo or snapping is off. */
  function gridStep() {
    const tempo = song.tempo();
    return tempo && settings().snap !== false ? stepMs(tempo, settings().grid || 8) : null;
  }

  /** What 음 편집 needs of the grid, or null without a tempo. */
  function beatGrid() {
    const tempo = song.tempo();
    if (!tempo) return null;
    return { step: stepMs(tempo, settings().grid || 8), beat: beatMs(tempo), bar: barMs(tempo), snap: settings().snap !== false };
  }

  /** Every note's start on the timeline (ms), for finding the tempo. */
  function noteStarts() {
    const out = [];
    for (const c of song.layout()) {
      if (c.muted) continue;
      for (const n of song.notesOf(c.src)) if (n.t >= c.offset && n.t < c.offset + c.length) out.push(c.start + n.t - c.offset);
    }
    return out.sort((a, b) => a - b);
  }

  /** The 박자 sheet. Changes are heard and seen at once; closing it keeps them as one undo step. */
  function openBeatSheet() {
    if (rec) return;
    closeWays?.();
    const before = song.tempo();
    let tempo = before || { bpm: 100, beats: 4, unit: 4 };
    const live = (next) => {
      tempo = next;
      session.commit("song", tempoOps(session.clock, song, tempo, session.memberId).ops);
      if (player) player.setMetronome(metronome());
      draw();
    };
    openSheet(root, "박자", (panel, close, onClose) => {
      const s = settings();
      const input = h("input", { class: "input bpm-input", id: "bpm-input", type: "number", inputMode: "numeric", min: String(MIN_BPM), max: String(MAX_BPM), value: String(tempo.bpm), "aria-label": "빠르기 (BPM)" });
      const setBpm = (bpm) => {
        const v = Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));
        input.value = String(v);
        live({ ...tempo, bpm: v });
      };
      input.addEventListener("change", () => setBpm(Number(input.value) || tempo.bpm));
      const taps = [];
      const tap = () => {
        const t = performance.now();
        if (taps.length && t - taps[taps.length - 1] > 2500) taps.length = 0;
        taps.push(t);
        const bpm = tapTempo(taps.slice(-8));
        if (bpm) setBpm(bpm);
      };
      const guess = async (e) => {
        const button = e.currentTarget;
        // Beats are heard in the notes: what came in without them is listened to now.
        const quiet = unread(song.layout().filter((c) => !c.muted).map((c) => c.src));
        if (quiet.length) {
          button.disabled = true;
          button.textContent = "노래를 듣는 중…";
          await finder.need(quiet);
          button.disabled = false;
          button.textContent = "노래에서 찾기";
          if (!alive || !button.isConnected) return;
        }
        const bpm = estimateTempo(noteStarts());
        if (bpm) setBpm(bpm);
        else toast(root, "음이 네 개는 있어야 빠르기를 찾을 수 있어요");
      };
      const meters = segmented(METERS.map(([b, u]) => [`${b}/${u}`, `${b}/${u}`, `meter-${b}-${u}`]), `${tempo.beats}/${tempo.unit}`, (v) => {
        const [beats, unit] = v.split("/").map(Number);
        live({ ...tempo, beats, unit });
      });
      const grids = segmented(GRIDS.map((g) => [String(g), "1/" + g, "grid-" + g]), String(s.grid || 8), (v) => { setSetting(app.store, "grid", Number(v)); draw(); });
      panel.append(h("div", { class: "form", id: "beat-sheet" },
        h("div", { class: "bpm-row" },
          h("span", { class: "bpm-mark", text: "♩ =" }),
          h("button", { type: "button", class: "chip", id: "bpm-down", text: "−", "aria-label": "느리게", onclick: () => setBpm(tempo.bpm - 1) }),
          input,
          h("button", { type: "button", class: "chip", id: "bpm-up", text: "+", "aria-label": "빠르게", onclick: () => setBpm(tempo.bpm + 1) })),
        h("div", { class: "elsewhere" },
          h("button", { type: "button", class: "btn quiet small", id: "tap-tempo", text: "탭으로 맞추기", onclick: tap }),
          h("button", { type: "button", class: "btn quiet small", id: "guess-tempo", text: "노래에서 찾기", onclick: guess })),
        h("p", { class: "label", text: "박자표" }), meters,
        h("p", { class: "label", text: "격자 (옮길 때 붙는 단위, 박자 맞추기)" }), grids,
        toggle("metronome", "메트로놈: 재생하고 녹음할 때 박마다 소리", !!s.metronome, (on) => { setSetting(app.store, "metronome", on); player?.setMetronome(metronome()); }),
        toggle("count-in", "카운트인: 녹음 전에 한 마디 세기 (1·2·3·4)", s.countIn !== false, (on) => setSetting(app.store, "countIn", on)),
        toggle("snap", "격자에 붙이기: 클립과 음을 옮길 때", s.snap !== false, (on) => setSetting(app.store, "snap", on)),
        h("button", { type: "button", class: "btn quiet small", id: "tempo-off", text: "박자 끄기", onclick: () => { live(null); close(); } })));
      onClose(() => {
        const after = song.tempo();
        if (JSON.stringify(after) === JSON.stringify(before)) return;
        const off = { bpm: 0, beats: 4, unit: 4 };
        record([{ k: "tempo", prev: before || off, next: after || off, by: session.memberId }]);
        draw();
      });
    });
  }

  // ---- settings sheet ----------------------------------------------------------------

  function settingsSection(close) {
    const box = h("div", { class: "section" });
    // Drawn again when the piano is turned on or off: its own lines come and go with it.
    const paint = () => {
      const s = settings();
      const sync = h("input", { type: "range", id: "set-sync", min: "-300", max: "300", step: "10", value: String(s.syncMs || 0), class: "range" });
      const syncText = h("span", { class: "help", id: "sync-text", text: syncLabel(s.syncMs || 0) });
      sync.addEventListener("input", () => {
        setSetting(app.store, "syncMs", Number(sync.value));
        syncText.textContent = syncLabel(Number(sync.value));
      });
      box.replaceChildren(
        h("div", { class: "form" },
          pianoChoice(app, () => { for (const p of [player, alone?.player]) if (p) { p.setMode(songMode()); p.pianoFallback = !!settings().piano; } readAhead(); paint(); draw(); }),
          s.piano && h("div", { class: "row" }, h("span", { class: "label", text: "피아노 음색" }),
            segmented([["bright", "밝게", "tone-bright"], ["dark", "어둡게", "tone-dark"]], s.pianoTone, (v) => setTone(v), "toneChoice")),
          s.piano && toggle("set-wave", "피아노로 볼 때 원본 파형도 흐리게 보기", s.showWave, (on) => { setSetting(app.store, "showWave", on); app.events.emit("settings"); draw(); }),
          h("div", { class: "row" }, h("label", { for: "set-sync", text: "싱크 보정: 겹쳐 녹음한 소리가 늦거나 이르게 놓일 때" }), sync, syncText),
          h("button", { class: "btn quiet", id: "settings-import", type: "button", text: "소리 넣기 (녹음·녹음 앱·파일)", onclick: () => { close(); openWaysSheet(); } })));
    };
    paint();
    return box;
  }

  const syncLabel = (v) => (v === 0 ? "자동" : v > 0 ? `${v}ms 앞으로 당겨요` : `${-v}ms 뒤로 밀어요`);

  // ---- keys ---------------------------------------------------------------------------

  function onKey(e) {
    if (e.target.closest?.("input, textarea, [contenteditable]") || root.querySelector(".scrim:not(.closing)")) return;
    const cmd = e.metaKey || e.ctrlKey;
    if (e.key === " ") { e.preventDefault(); togglePlay(); }
    else if ((e.key === "Backspace" || e.key === "Delete") && selected) { e.preventDefault(); deleteClip(selected); }
    else if (cmd && e.key.toLowerCase() === "z") { e.preventDefault(); step(e.shiftKey ? "redo" : "undo"); }
    else if (cmd && e.key.toLowerCase() === "c" && selected) copyClip(selected);
    else if (cmd && e.key.toLowerCase() === "v") pasteClip();
  }

  // ---- life ---------------------------------------------------------------------------

  let presenceTimer = null;
  // While a friend records, their growing placeholder needs a steady redraw.
  const friendTimer = setInterval(() => { if (peerRecs.size) draw(); }, 250);
  const offs = [
    session.on("change", ({ doc }) => {
      // A take's sound arriving from another device: the clip can play its original now.
      if (doc === "files") return void draw();
      if (doc !== "song" && doc !== "room") return;
      if (selected && (!song.clip(selected) || song.clip(selected).removed)) selected = null;
      if (doc === "song") {
        shareMine();
        findSoon();
      }
      draw();
    }),
    session.on("peers", () => {
      clearTimeout(presenceTimer);
      presenceTimer = setTimeout(draw, PRESENCE_EVERY_MS);
    }),
    session.on("status", drawButtons),
    session.on("whole", () => { if (!roomFiles) return; shareMine(); readAhead(); findSoon(); draw(); }),
    session.on("sent", () => { drawButtons(); if (originals.going.size) drawSoon(); }),
    app.events.on("settings", draw),
    onThemeChange(draw),
  ];
  const onVisibility = () => {
    if (document.visibilityState !== "hidden") return;
    if (rec) stopRecording();
    else if (player?.playing) togglePlay();
    stopAlone();
  };
  document.addEventListener("visibilitychange", onVisibility);
  document.addEventListener("keydown", onKey);
  const onResize = () => draw();
  window.addEventListener("resize", onResize);

  session.load("song").then(() => {
    loaded = true;
    draw();
    return session.load("files");
  }).then((files) => {
    if (!alive) return;
    roomFiles = files;
    shareMine();
    readAhead();
    findSoon();
    draw();
  });
  draw();

  return {
    undo, stepBack: () => step("undo"),
    /** 비서's 바구니: what this room takes (clips, and a whiteboard's song cards as clips). */
    takes(item) {
      if (readOnly()) return false;
      return item.kind === "song-clip" || item.kind === "song-clips" || (item.kind === "board-items" && (item.items || []).some((i) => i.kind === "song"));
    },
    /** …and puts down here (it is already the newest of its kind, so 붙여넣기 takes it). */
    put(item, at = null) {
      if (at) landAt(at);
      if (item.kind === "song-clip") pasteClip();
      else if (item.kind === "song-clips") pasteGroup();
      else if (item.kind === "board-items") pasteCards(item.items.filter((i) => i.kind === "song").sort((a, b) => a.dx - b.dx || a.dy - b.dy));
    },
    /** 레퍼런스 → 이 방에 붙이기: a recording becomes a clip at the playhead (its sound is already on this device). */
    insertSound(memo, at = null) {
      if (at) landAt(at);
      if (readOnly() || !song.canAddClip()) return void toast(root, "여기에는 붙일 수 없어요");
      const { source, offset, length } = clipFromSound(memo);
      const row = song.freeRow(playhead, length, selectedRow);
      if (row === null) return void toast(root, "이 자리에는 줄이 더 없어요");
      const by = session.memberId;
      const src = sourceOp(session.clock, song, { ...source, by, at: Date.now() });
      shareTake(app, session, memo.blob);
      originals.bring(memo.from?.room, [memo.blob]);
      const clip = addClipOps(session.clock, song, { src: src.id, row, start: playhead, offset, length, by, at: Date.now() });
      session.commit("song", [src, ...clip.ops]);
      record(clip.atoms);
      selectedRow = row;
      select(clip.id);
      timeline.revealClip(clip.id);
    },
    close() {
      alive = false;
      line.close();
      clearTimeout(wakeTimer);
      clearTimeout(findTimer);
      wideSide.removeEventListener?.("change", onWide);
      menu?.stopGuard?.();
      stopFrames();
      clearTimeout(presenceTimer);
      clearInterval(friendTimer);
      // Left in the middle of a take: what was sung so far goes in all the same (and into 비서), nothing is lost.
      if (rec) {
        const r = rec;
        holdOpen(session, r.recorder.stop().then((take) => putTake(r, take)));
        toast(app.root, "부르던 녹음을 방과 비서에 넣어 두었어요", 3600);
      }
      rec = null;
      finder.close();
      stopAlone();
      player?.close();
      originals.close();
      editor?.close();
      closeWays?.();
      stopPickerWatch();
      stopRecWatch();
      for (const off of offs) off();
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      toolbar.remove();
      frame.top.replaceChildren();
      body.classList.remove("song-body");
    },
    settings: settingsSection,
    settingsName: "노래",
    settingsHint: "피아노로도 듣기 · 싱크 보정 · 소리 넣기",
    settingsIcon: "note",
  };
}
