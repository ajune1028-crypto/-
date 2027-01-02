// The shared sheets of a daily text room: one sheet per day, newest at the bottom.

import { h, icon, iconButton, setChildren, toast, toggle, openSheet, flashHint, nextFrame, closeOnOutside } from "./dom.js";
import { roomHand, toolsIn } from "./room-hand.js";
import { shrinkPhoto, photoFile } from "./photo.js";
import { isFilm, takeFilm, sendFilm, filmUrl, filmBlob } from "./films.js";
import { filmWide, filmView } from "./film.js";
import { keepFile } from "./save-file.js";
import { filmOf } from "../core/film.js";
import { watchPickers } from "./picker-watch.js";
import { twoNow } from "./size-frame.js";
import { shownOf } from "../core/hold.js";
import { watchFingers, watchFingerTaps, toggleBare, touchesOn } from "./fingers.js";
import { onThemeChange, reducedMotion, currentTheme } from "./theme.js";
import { SheetEditor } from "./editor.js";
import { UndoStack } from "../core/undo.js";
import { invertOps, spliceOps, attachOps, rangeOps, unrangeOps, attachSoundOps, dayLockOps, moveTextOps, placeTextOps, liftText, lockedEdit } from "../core/edit.js";
import { MARK_COLORS, MAX_SOUND_MS, MAX_ATT_CHARS, ROOT } from "../core/crdt.js";
import { cardFromClip, soundFromCard } from "../core/board.js";
import { fileOps } from "../core/files.js";
import { toBase64, fromBase64 } from "../core/b64.js";
import { encodeAdpcm, decodeAdpcm } from "../audio/adpcm.js";
import { audioContext } from "../audio/engine.js";
import { decodeAudioFile } from "../audio/decode.js";
import { resample, louder } from "../audio/dsp.js";
import { keepRawTake, takeWhere } from "./keep-take.js";
import { PaperPics } from "./paper-pics.js";
import { MAX_PIC_CHARS } from "../core/paper-pics.js";
import { samplesOf, sayMissing } from "./takes.js";
import { fileOpsFrom } from "./room-things.js";
import { soundTitle } from "./names.js";
import { MicRecorder, micSupport, micProblem } from "../audio/recorder.js";
import { soundPickers, waysIn, pickerHelp, micRefused } from "./sound-in.js";
import { dayKey } from "../core/time.js";
import { personColor, INK } from "../core/paint.js";
import { getSettings, setSetting, roomEntry } from "../identity.js";
import { copyItem } from "../clipboard.js";
import { buzz } from "./chime.js";
import { dayJog } from "./day-jog.js";
import { releasePieces } from "./ink-pieces.js";
import { InkLayer, inkColor, penFrom, drawInkTools as drawInkToolsInto, lassoActions, landInk, boardStrokesCarried, watchPick, pickingNow } from "./ink.js";
import { LiveInk } from "./live-ink.js";
import { INK_COLORS, strokeOps, eraseOps, invertInkOps, moveStrokesOps } from "../core/ink.js";

const FIRST_SHEETS = 7;
const PRESENCE_EVERY_MS = 80;
// A recording hidden in words is kept as ADPCM at this rate: a clear voice at 6 kB a second.
const SOUND_RATE = 12000;
const MARK_NAMES = { red: "빨강", orange: "주황", yellow: "노랑", green: "초록", blue: "파랑", navy: "남색", purple: "보라" };
const timeOf = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

/**
 * frame.book (ui/paper-book.js): the sheets are a note's papers instead of days. Everything one does on them is the same;
 * only which there are, how they stand and what a full one does is the book's. frame.wrote(): after each thing I made.
 */
export function mountTextRoom(body, app, session, frame = {}) {
  const book = frame?.book || null;
  const zone = () => session.room.meta("tz") || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const undo = new UndoStack();
  const editors = new Map();
  let today = book ? book.first() : dayKey(Date.now(), zone());
  /** The sheet one is at: today's, or the paper with the caret (else the one in view). */
  const here = () => (book ? book.pageAt(body) : today);
  let older = 0;
  let settled = false;

  const list = h("div", { class: "sheets", id: "sheets" });
  const undoButton = iconButton("undo", "undo", "되돌리기", () => step("undo"));
  const redoButton = iconButton("redo", "redo", "다시하기", () => step("redo"));
  const colorsButton = iconButton("toggle-colors", "palette", "사람마다 다른 색으로 보기", () => {
    setSetting(app.store, "colors", !getSettings(app.store).colors);
    app.events.emit("settings");
  }, "사람 색");
  // Drawing: the pen button turns every sheet into a drawing surface, with its own small tool row.
  // The brush and the kind of eraser are remembered on this device.
  const pen = penFrom(app.store, null);
  // Friends' lines while they draw them, and their pointer's light (같이: as it happens).
  const liveInk = new LiveInk(session);
  const penButton = iconButton("pen", "pen", "그리기", () => setTool(pen.tool ? null : "pen"), "그리기");
  const inkTools = h("div", { class: "ink-tools", id: "ink-tools", hidden: true, role: "toolbar", "aria-label": "그리기 도구" });
  // 사진: choose words, then a photo; it hides in them and they sparkle (2 s hold brings it out).
  const photoInput = h("input", { type: "file", accept: "image/*,video/*", id: "photo-file", class: "vh", tabindex: "-1" });
  // The words a photo or a recording goes into: the ones chosen, else the word at the caret, else today's last word.
  let chosen = null; // { editor, ch, to }
  /** Whether there are words for it to go into; if not, says so. */
  function wordsFor(what) {
    if (!readOnlyNow()) {
      if (!chosen) {
        const ed = editors.get(here());
        const word = ed?.wordAround(Infinity);
        if (word) chosen = { editor: ed, ...word };
      }
      if (chosen) return true;
    }
    toast(app.root, readOnlyNow() ? "이 방은 읽기만 할 수 있어요" : `먼저 글을 써 주세요. ${what} 글자 속에 숨어요`, 3200);
    return false;
  }
  photoInput.addEventListener("change", async () => {
    const file = photoInput.files?.[0];
    photoInput.value = "";
    if (!file) return;
    let film = null;
    if (isFilm(file)) {
      const slow = setTimeout(() => !session.closed && toast(app.root, "영상을 여는 중이에요", 9000), 700);
      film = await takeFilm(app, file, { previewChars: photoFor?.hide ? MAX_ATT_CHARS : MAX_PIC_CHARS });
      clearTimeout(slow);
      if (session.closed) return;
      if (film.wrong) return void toast(app.root, film.wrong, 4200);
      app.root.querySelector(".toast")?.remove();
      if (!photoFor?.hide) return void layPhoto(film);
    }
    // No words chosen: it lies on the paper as it is (the owner: "사진은 그냥 거기 사진을 올리는 느낌").
    if (!photoFor?.hide) return void layPhoto(await photoFile(file, { previewChars: MAX_PIC_CHARS }).catch(() => null));
    const target = photoFor.hide;
    const photo = film ? film.preview : await shrinkPhoto(file).catch(() => null);
    if (!photo) return void toast(app.root, "이 사진은 읽을 수 없어요", 3200);
    const changing = touching(target.editor.sheet.attachments(), target).some((a) => a.kind === "photo");
    const made = attachOps(target.editor.sheet, session.clock, { ch: target.ch, to: target.to, data: photo.data, w: photo.w, h: photo.h, film, by: session.memberId });
    session.commit(target.editor.doc, made.ops);
    record(made.atoms.map((atom) => ({ ...atom, doc: target.editor.doc })), false);
    if (film) sendFilm(app, session, film.video);
    const what = film ? "영상을" : "사진을";
    toast(app.root, changing ? what + " 바꿨어요. 앞의 것은 되돌리기로 돌아와요" : what + " 숨겼어요. 반짝이는 글자를 꾹 누르면 나와요", 3600);
  });
  let photoFor = null; // what the next photo is for: { hide } the words it hides in, or { day, ch }: where it lies
  function layPhoto(photo) {
    if (!photo) return void toast(app.root, "이 사진은 읽을 수 없어요", 3200);
    const on = editors.get(photoFor?.day) || editors.get(here());
    on?.pics?.lay(photo, photoFor?.ch);
    photoFor = null;
  }
  const stopPhotoWatch = watchPickers([photoInput], () => toast(app.root, "사진 고르는 창이 열리지 않았어요. Claude 앱이라면 크롬에서 같은 방을 열어 주세요.", 4200));
  const readOnlyNow = () => !!session.transport.readOnly;
  // While the keyboard is up (ui/keyboard.js), this row sits right on it, icons only, and 내리기 puts the
  // keyboard away (the owner, 5 December: "그 텍스트 그거 올려지면 그 UI만 따로 보이게 해줘"). Pressing
  // 되돌리기, 다시하기 or 사람 색 keeps the writing going (the keyboard stays); 그리기 and 사진 put it away.
  const kbDownButton = iconButton("kb-down", "kbdown", "키보드 내리기", () => document.activeElement?.blur?.(), "내리기");
  kbDownButton.classList.add("kb-only");
  for (const b of [undoButton, redoButton, colorsButton, kbDownButton]) b.addEventListener("pointerdown", (e) => e.preventDefault());
  // 날짜 (the owner, 5 December night): one button the page follows, a little or a day at a time, and that
  // finds a day by its date or its words, or on a calendar (ui/day-jog.js). It keeps the caret and the keyboard.
  const jog = !book && dayJog({
    app, body, list, session,
    today: () => today,
    textOf: (day) => session.sheet(day).text(),
    drawn: (day) => session.doc("k:" + day).strokes().length > 0,
    colorOf: (by) => { const m = session.room.member(by); const theme = currentTheme(); return m ? personColor(m, theme) : INK[theme]; },
    editorOf: (day) => editors.get(day),
    reveal: (day) => revealDay(day),
    hasOlder: () => session.days().filter((d) => d < today).length > FIRST_SHEETS + older,
    showOlder: () => { older += FIRST_SHEETS; drawList(); },
    buzz: () => buzz(app),
  });
  // 손 (ui/room-hand.js): back and forward, the day, whose colours, drawing, and ＋ 넣기: what hides in the words.
  const hand = roomHand({
    steps: [undoButton, redoButton], tools: book ? [...(frame.tools || []), penButton] : [jog.button, colorsButton, penButton], tail: [kbDownButton],
    add: {
      items: (tool) => {
        const items = [
          tool("photo", "photo", "사진·영상", (e) => {
            if (readOnlyNow()) return void (e.preventDefault(), toast(app.root, "이 방은 읽기만 할 수 있어요", 2400));
            // (Where the caret is now: the phone's own window for photos takes it away.)
            const ed = editors.get(here());
            photoFor = sel ? { hide: { editor: sel.editor, ch: sel.ch, to: sel.to } } : ed && { day: ed.day, ch: ed.pics?.spot() };
          }, { forFile: "photo-file", label: "종이에 사진이나 영상 올리기" }),
          tool("add-sound", "wave", "녹음", () => { if (wordsFor("녹음은")) openSoundSheet(chosen); }, { label: "글자에 녹음 숨기기" }),
          ...(frame.adds?.(tool) || []),
        ];
        // The caret and the keyboard stay while one chooses.
        for (const b of items) b.addEventListener("pointerdown", (e) => e.preventDefault());
        return items;
      },
    },
  });
  hand.plus.addEventListener("pointerdown", (e) => e.preventDefault());
  const toolbar = hand.el;
  // Chosen words take the bar (the first description's 선택 도구; the owner chose the bar that changes, 5 December, over a
  // second row of tools): 섞기, 형광펜, a photo or a recording hidden in them, 옮기기, 잠금.
  const selTools = h("div", { id: "sel-tools", role: "toolbar", "aria-label": "고른 글자" });
  let selView = "main"; // or "marks": 형광펜's colours in their place
  let sel = null; // { editor, ch, to } while words are chosen
  // 옮기기: while chosen words are lifted, what they are and where to put them down.
  let lifted = null; // { editor, ids }
  const moveChip = h("div", { class: "move-chip", id: "move-chip", role: "status", "aria-live": "polite" });
  const mic = micSupport();
  let closeSound = null;
  let soundTarget = null;
  const { inputs: soundInputs, stop: stopSoundPickers } = soundPickers("text", {
    onFile: (file) => { closeSound?.(); importSound(soundTarget, file); },
    onSilent: () => { closeSound?.(); pickerHelp({ app, roomId: session.roomId, root: app.root, mic }); },
  });
  body.append(photoInput, ...soundInputs);
  body.append(list);
  body.after(inkTools, toolbar);
  // A room one writes in: with the keyboard up it fits what is still seen (theme.css html.kb-up .writes).
  const roomEl = body.closest(".room");
  roomEl?.classList.add("writes");

  // Two fingers zoom the page, words and drawings together; Ctrl+wheel or a trackpad
  // pinch on a computer. The page keeps its width while zoomed, so nothing reflows and
  // drawings stay with their words; the spot between the fingers stays under them.
  const MIN_PAGE = 1; // never smaller than the screen: no blank space beside the page
  const MAX_PAGE = 3;
  let pageZoom = 1;
  body.classList.add("text-body");
  // (A note's papers are laid out at one width and shown as wide as there is room; the fingers' zoom is on top of that.)
  let fitted = 1;
  const showZoom = () => { const z = fitted * pageZoom; list.style.zoom = Math.abs(z - 1) < 0.001 ? "" : String(z); };
  function fitBook() {
    if (!book) return;
    book.dress(list);
    fitted = book.fit(body);
    showZoom();
  }
  function setPageZoom(z, cx, cy) {
    let next = Math.min(MAX_PAGE, Math.max(book ? 0.42 : MIN_PAGE, z));
    if (Math.abs(next - 1) < 0.03) next = 1;
    if (Math.abs(next - pageZoom) < 0.001) return;
    const r = body.getBoundingClientRect();
    const l = list.getBoundingClientRect();
    const ax = (cx ?? r.left + r.width / 2) - r.left;
    const ay = (cy ?? r.top + r.height / 2) - r.top;
    // Where the column starts in the scrolled content (its own zoom does not move it),
    // and the page point under the fingers in the column's own units.
    const ox = l.left - r.left + body.scrollLeft;
    const oy = l.top - r.top + body.scrollTop;
    const px = (body.scrollLeft + ax - ox) / pageZoom;
    const py = (body.scrollTop + ay - oy) / pageZoom;
    if (pageZoom === 1 && !book) {
      // Zoomed, the page keeps its width (no reflow) and is at least a screen tall, so it
      // can grow around the fingers even when little is written.
      list.style.width = list.offsetWidth + "px";
      list.style.minHeight = body.clientHeight + "px";
    }
    pageZoom = next;
    showZoom();
    if (pageZoom === 1 && !book) {
      list.style.width = "";
      list.style.minHeight = "";
    }
    body.scrollLeft = ox + px * pageZoom - ax;
    body.scrollTop = oy + py * pageZoom - ay;
    repaintSoon();
  }
  // While two fingers zoom, the drawings and carets are repainted once per frame, not per move.
  let repaintQueued = false;
  function repaintSoon() {
    if (repaintQueued) return;
    repaintQueued = true;
    requestAnimationFrame(() => {
      repaintQueued = false;
      for (const editor of editors.values()) {
        editor.ink?.render();
        editor.drawCarets?.();
      }
    });
  }
  // A second finger stops a line being drawn: two fingers mean zoom.
  const fingers = watchFingers(body, () => { for (const editor of editors.values()) editor.ink?.cancelTouch(); });
  // Procreate's taps: two fingers 되돌리기, three 다시하기.
  const stopTaps = watchFingerTaps(body, {
    two: () => { if (undo.canUndo) { step("undo"); flashHint("되돌리기"); } },
    three: () => { if (undo.canRedo) { step("redo"); flashHint("다시하기"); } },
    four: () => toggleBare(body.closest(".room"), flashHint),
  });
  // 스포이트 while the pen is on: two fingers held still pick the colour between them, on that day's page.
  const stopPick = watchPick(body, (x, y) => {
    for (const editor of editors.values()) {
      const r = editor.ink?.canvas?.getBoundingClientRect();
      if (r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return editor.ink;
    }
    return null;
  });
  // Two fingers also carry the page (the owner, 21 November: "그림 모드일 때 두 손으로 아래 넘기기도"):
  // moved together they scroll it, spread or pinched they zoom it, both at once as in Procreate.
  let pinch = null;
  const spread = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const middle = (t) => [(t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2];
  // Only the fingers that began on the page count (a finger held on the size bar is not one: touchesOn).
  const onTouchStart = (e) => {
    const t = touchesOn(body, e);
    if (t.length !== 2) return;
    // Both on what is in hand (a photo, drawn lines): that grows and turns with them (ui/size-frame.js).
    pinch = twoNow() ? { own: true } : { d: spread(t), z: pageZoom, m: middle(t) };
  };
  const onTouchMove = (e) => {
    const t = pinch ? touchesOn(body, e) : null;
    if (!pinch || t.length !== 2) return;
    e.preventDefault();
    if (pinch.own) return;
    const m = middle(t);
    // Two fingers held for 스포이트 read the colour as they go: the page stays (a zoom after starts here).
    if (pickingNow()) return void (pinch = { d: spread(t), z: pageZoom, m });
    setPageZoom(pinch.z * (spread(t) / pinch.d), m[0], m[1]);
    body.scrollLeft -= m[0] - pinch.m[0];
    body.scrollTop -= m[1] - pinch.m[1];
    pinch.m = m;
    repaintSoon();
  };
  const onTouchEnd = (e) => { if (touchesOn(body, e).length < 2) pinch = null; };
  const onWheel = (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    setPageZoom(pageZoom * Math.exp(-e.deltaY / 300), e.clientX, e.clientY);
  };
  /** Drawings copied with the 올가미 go into 비서's 바구니, to be put into another room. */
  function carryInk(strokes) {
    if (!strokes.length) return;
    copyItem(app.store, { kind: "ink", strokes }, { room: session.roomId, name: roomEntry(app.store, session.roomId)?.name || "", kind: "daily-text" });
    toast(app.root, `그림 ${strokes.length}획을 복사했어요. 다른 방에서 비서의 '여기에 놓기'로 꺼내요`, 3200);
  }

  // Words copied here (the phone's own 복사, or a keyboard's) also go into 비서's 바구니, to be put into
  // any room later.
  const onCopy = (e) => {
    const box = e.target;
    if (!(box instanceof HTMLTextAreaElement) || !box.classList.contains("typing")) return;
    const text = box.value.slice(box.selectionStart, box.selectionEnd);
    if (!text.trim()) return;
    copyItem(app.store, { kind: "text", text: text.slice(0, 4000) }, { room: session.roomId, name: roomEntry(app.store, session.roomId)?.name || "", kind: "daily-text" });
  };
  body.addEventListener("copy", onCopy);
  body.addEventListener("cut", onCopy);
  body.addEventListener("touchstart", onTouchStart, { passive: true });
  body.addEventListener("touchmove", onTouchMove, { passive: false });
  body.addEventListener("touchend", onTouchEnd);
  body.addEventListener("wheel", onWheel, { passive: false });

  function setTool(tool) {
    pen.tool = tool;
    if (tool) dropLifted();
    for (const editor of editors.values()) {
      editor.ink?.setTool(tool);
      editor.ink?.setStyle(pen);
    }
    drawInkTools();
    drawSel();
    buttons();
    for (const editor of editors.values()) editor.ink?.render();
  }

  function drawInkTools() {
    // The rail in pieces as in 그림 방 (held by its tab: pulled apart, put anywhere, turned), kept for this kind of room.
    drawInkToolsInto(inkTools, { pen, setTool, store: app.store, lasso: true, ...(frame.small ? { layout: "row" } : { pieces: "daily-text" }), restyle: () => { for (const editor of editors.values()) editor.ink?.setStyle(pen); }, units: () => editors.get(today)?.ink?.unitsPerPx() || [...editors.values()].find((e) => e.ink)?.ink.unitsPerPx() || 1 });
  }

  function buttons() {
    undoButton.disabled = !undo.canUndo;
    redoButton.disabled = !undo.canRedo;
    colorsButton.setAttribute("aria-pressed", String(getSettings(app.store).colors));
    penButton.setAttribute("aria-pressed", String(!!pen.tool));
  }

  const record = (atoms, typing, group = null) => {
    undo.record(atoms, { now: Date.now(), typing, group });
    buttons();
    frame.wrote?.();
  };

  function step(dir) {
    const atoms = dir === "undo" ? undo.undo() : undo.redo();
    if (!atoms) return;
    const byDoc = new Map();
    for (const atom of atoms) {
      if (!byDoc.has(atom.doc)) byDoc.set(atom.doc, []);
      byDoc.get(atom.doc).push(atom);
    }
    for (const [doc, group] of byDoc) {
      if (doc === "room") book?.turn(group, dir);
      else if (doc.startsWith("k:")) session.commit(doc, invertInkOps(session.doc(doc), session.clock, group, dir));
      else session.commit(doc, invertOps(session.sheet(doc.slice(2)), session.clock, group, dir));
    }
    buttons();
  }

  // Where my caret is, told to the others at most every 80 ms.
  let caret = null;
  let presenceTimer = null;
  const onCaret = (editor, charId) => {
    if (charId === null) {
      if (caret && caret.d !== editor.day) return;
      caret = null;
    } else caret = { d: editor.day, i: charId };
    if (presenceTimer) return;
    presenceTimer = setTimeout(() => {
      presenceTimer = null;
      session.setPresence({ m: session.memberId, d: caret ? caret.d : null, i: caret ? caret.i : null });
    }, PRESENCE_EVERY_MS);
  };

  // When this viewer may not write, the sheets become read-only and the tools go away.
  function applyAccess() {
    const readOnly = !!app.transport.readOnly;
    // One who may only look still goes from day to day and sees the colours; writing tools go.
    toolbar.classList.toggle("looking", readOnly);
    for (const editor of editors.values()) editor.setReadOnly(readOnly);
  }

  function editorFor(day) {
    let editor = editors.get(day);
    if (!editor) {
      editor = new SheetEditor({
        app, session, day, isToday: !book && day === today, zone, record, onCaret, tell: (text) => toast(app.root, text),
        onReveal: (att, from, first) => (att.kind === "sound" ? revealSound(day, att, from, first) : revealPhoto(day, att, from, first)),
        onAttGone: (gone, erased) => attGone(editor, gone, erased),
        onDay: (ed, head) => dayMenu(ed, head),
        ...(book ? { page: { label: "노트 종이", hint: day === book.first() ? "떠오른 것을 그냥 써요" : "" } } : {}),
        onWritten: (ed) => { ed.pics?.settle(); book?.settle(ed); },
        onSelect: (ed) => {
          const range = ed.selectionRange();
          const word = range || ed.wordAround();
          if (word) chosen = { editor: ed, ...word };
          const before = sel;
          sel = range ? { editor: ed, ...range } : null;
          if (before?.ch !== sel?.ch || before?.to !== sel?.to || before?.editor !== sel?.editor) drawSel();
        },
      });
      editor.setReadOnly(!!app.transport.readOnly);
      editors.set(day, editor);
      const inkDoc = "k:" + day;
      const keepInk = (made) => {
        session.commit(inkDoc, made.ops);
        record(made.atoms.map((atom) => ({ ...atom, doc: inkDoc })), false);
      };
      let lasso = null;
      editor.ink = new InkLayer({
        // 올가미 (the owner, 21 November: "아무 데나 이동 가능하게… 올가미도… 텍스트에서 좋을 것만"): lines
        // drawn round are held, taken anywhere on the page, recoloured, copied or rubbed out.
        onLasso: (info) => lasso?.show(info),
        onLassoMove: (ids, dx, dy) => {
          const made = moveStrokesOps(session.clock, session.doc(inkDoc), ids, dx, dy, session.memberId);
          keepInk(made);
          return made.ops.filter((o) => o.t === "stroke").map((o) => o.id);
        },
        host: editor.paper,
        share: liveInk.on(inkDoc),
        steady: () => getSettings(app.store).inkSteady ?? 0,
        onPick: (color) => { pen.color = color; setTool(pen.tool); },
        blocked: () => fingers.pinching,
        shapes: () => getSettings(app.store).inkShapes !== false,
        onShape: () => buzz(app),
        // While the pen is on, today's paper leaves room to draw below the words (a short page
        // already reaches the bottom of the screen; a long one grows past its last line).
        room: () => (!book && day === today ? editor.draw.offsetHeight + body.clientHeight * 0.6 : 0),
        ink: () => session.doc(inkDoc),
        onStroke: ({ pts, color, width, size, brush, shape, opacity, cont }) => {
          const made = strokeOps(session.clock, session.doc(inkDoc), { pts, color, width, size, brush, shape, opacity, by: session.memberId });
          session.commit(inkDoc, made.ops);
          record(made.atoms.map((atom) => ({ ...atom, doc: inkDoc })), false, cont || null);
          return made.ops[0]?.id;
        },
        onErase: (id) => {
          const made = eraseOps(session.clock, session.doc(inkDoc), id);
          session.commit(inkDoc, made.ops);
          record(made.atoms.map((atom) => ({ ...atom, doc: inkDoc })), false);
        },
      });
      editor.pics = new PaperPics({
        app, session, editor, record, inkDoc, ink: () => session.doc(inkDoc), readOnly: readOnlyNow,
        room: () => (book && book.size().h !== null ? book.size().room * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) : null),
        nextPaper: book ? () => { const key = book.put(day); drawBook(); return editors.get(key)?.pics; } : null,
        copy: (pic) => {
          copyItem(app.store, { kind: "photo", src: pic.src, w: pic.w, h: pic.h, ...filmOf(pic), ...shownOf(pic), ...(pic.file ? { file: pic.file, room: session.roomId } : {}) }, { room: session.roomId, name: session.room.meta("name") || "" });
          toast(app.root, "복사했어요. 비서의 바구니에 있어요", 2400);
        },
        wide: (pic, at) => seeFilm(pic.src, pic, at),
      });
      editor.inkKit = { ink: editor.ink, doc: () => session.doc(inkDoc), clock: session.clock, by: session.memberId, commit: keepInk };
      lasso = lassoActions({ ...editor.inkKit, carry: carryInk });
      editor.ink.setTool(pen.tool);
      editor.ink.setStyle(pen);
      session.load(inkDoc).then(() => { editor.ink?.render(); editor.pics?.render(); });
      session.loadSheet(day).then(() => {
        if (!editors.has(day)) return;
        editor.render();
        editor.syncInput();
        editor.pics?.render();
        if (!settled && !book && day === today) {
          settled = true;
          body.scrollTop = body.scrollHeight;
          // What has been written since this device was here last comes a moment later (session "whole"): the end is the end of that, unless I am reading on.
          if (!session.whole) {
            const at = body.scrollTop;
            const off = session.on("whole", () => nextFrame(() => { off(); if (Math.abs(body.scrollTop - at) < 2) body.scrollTop = body.scrollHeight; }));
            offs.push(off);
          }
        }
      });
    }
    return editor;
  }

  function drawList() {
    if (book) return void drawBook();
    const now = dayKey(Date.now(), zone());
    if (now !== today) {
      today = now;
      for (const editor of editors.values()) {
        editor.ink?.destroy();
        editor.destroy();
      }
      editors.clear();
    }
    const past = session.days().filter((day) => day < today);
    const shown = past.slice(-(FIRST_SHEETS + older));
    const days = [...shown, today];
    for (const [day, editor] of editors) {
      if (days.includes(day)) continue;
      editor.ink?.destroy();
      editor.pics?.close();
      editor.destroy();
      editors.delete(day);
    }
    const more = past.length > shown.length && h("button", { class: "pill", id: "older", type: "button", text: "이전 날짜 더 보기", onclick: () => {
      const before = body.scrollHeight;
      older += FIRST_SHEETS;
      drawList();
      body.scrollTop += body.scrollHeight - before;
    } });
    placeAll(list, [more, ...days.map((day) => editorFor(day).el)]);
    for (const editor of editors.values()) editor.render();
  }
  /** A note's papers in their order; those taken away go, the others stay as they stand. */
  function drawBook() {
    fitBook();
    const keys = book.keys();
    today = keys[0];
    for (const [key, editor] of editors) {
      if (keys.includes(key)) continue;
      editor.ink?.destroy();
      editor.pics?.close();
      editor.destroy();
      editors.delete(key);
    }
    placeAll(list, keys.map((key) => editorFor(key).el));
    keys.forEach((key, i) => { editors.get(key).el.dataset.n = keys.length > 1 ? `${i + 1}` : ""; });
    for (const editor of editors.values()) editor.render();
  }
  /**
   * The list's children made `nodes`, moving none that stays: days put on above or after the ones there
   * go in around them, so the sheet being written in is never taken out of the page (taken out, its
   * writing would lose the caret and the keyboard would go down).
   */
  function placeAll(root, nodes) {
    const want = nodes.filter(Boolean);
    const keep = new Set(want);
    for (const child of [...root.children]) if (!keep.has(child)) child.remove();
    let at = root.firstElementChild;
    for (const node of want) {
      if (node === at) at = at.nextElementSibling;
      else root.insertBefore(node, at);
    }
  }

  /** A day's sheet on the page (the days before it shown as far back as it), its writing read. */
  async function revealDay(day) {
    const past = session.days().filter((d) => d < today);
    const back = past.length - past.indexOf(day);
    if (past.includes(day) && back > FIRST_SHEETS + older) {
      const before = body.scrollHeight;
      older = back - FIRST_SHEETS;
      drawList();
      body.scrollTop += body.scrollHeight - before;
    }
    await session.loadSheet(day).catch(() => null);
    const editor = editors.get(day);
    if (editor) {
      editor.render();
      editor.ink?.render();
    }
  }

  const renderAll = () => {
    for (const editor of editors.values()) {
      editor.render();
      editor.ink?.render();
      editor.pics?.render();
    }
    buttons();
  };

  const offs = [
    session.on("change", ({ doc }) => {
      if (doc === "room") return void (book ? drawBook() : renderAll());
      if (doc.startsWith("k:")) {
        const on = editors.get(doc.slice(2));
        on?.ink?.render();
        return void on?.pics?.render();
      }
      if (doc === "files") return;
      const editor = editors.get(doc.slice(2));
      if (!editor) return void drawList();
      editor.render();
      editor.syncInput();
      editor.pics?.render();
      if (sel?.editor === editor) drawSel();
    }),
    session.on("peers", () => { for (const editor of editors.values()) editor.drawCarets(); }),
    session.on("status", applyAccess),
    session.on("sent", applyAccess),
    app.events.on("settings", renderAll),
    onThemeChange(renderAll),
  ];
  const midnight = !book && setInterval(() => { if (dayKey(Date.now(), zone()) !== today) drawList(); }, 30000);
  // Lines wrap by the width: only a new width lays them out again. Taller or shorter (a keyboard in an
  // app's frame) leaves them be; only a drawing page that reaches the bottom of the screen follows.
  let seenWidth = window.innerWidth;
  const onResize = () => {
    if (window.innerWidth !== seenWidth) {
      seenWidth = window.innerWidth;
      fitBook();
      return void renderAll();
    }
    if (pen.tool) for (const editor of editors.values()) editor.ink?.render();
  };
  window.addEventListener("resize", onResize);
  // The keyboard came (or went): the room got shorter under the line being written; it stays in view.
  offs.push(app.events.on("keyboard", (kb) => { if (kb.up) nextFrame(keepCaretSeen); }));
  if (book) {
    book.attach({
      editors, list, body, draw: drawBook,
      record: (atoms) => record(atoms, true),
      // (A blank paper put down is a step ↶ takes back, but no writing: a note with nothing on it is not kept for it.)
      turned: (atom) => { undo.record([atom], { now: Date.now(), typing: false }); buttons(); },
      drawing: () => !!pen.tool,
      see: () => keepCaretSeen(),
    });
    offs.push(book.watchFlicks(body));
  }
  function keepCaretSeen() {
    const editor = [...editors.values()].find((e) => e.input === document.activeElement);
    const caret = editor?.caretOnScreen();
    if (!caret) return;
    const box = body.getBoundingClientRect();
    const line = Math.max(16, caret.bottom - caret.top);
    if (caret.bottom > box.bottom - line * 0.6) body.scrollTop += caret.bottom - (box.bottom - line * 0.6);
    else if (caret.top < box.top + line * 0.4) body.scrollTop -= box.top + line * 0.4 - caret.top;
  }

  // Words stay chosen while the row is used; leaving the sheets for anything else puts it away.
  const onFocusOut = () => setTimeout(() => {
    const active = document.activeElement;
    if (sel && !list.contains(active) && !selTools.contains(active) && !document.querySelector(".scrim:not(.closing)")) {
      sel = null;
      drawSel();
    }
  }, 250);
  list.addEventListener("focusout", onFocusOut);

  drawList();
  buttons();
  jumpIn();

  /**
   * From 햇살's 사진 (or a photo found by 찾기): the room opens on that day, and the photo comes out of its
   * word as it does when the word is held (app.jump = { room, day, att }, taken once).
   */
  function jumpIn() {
    const jump = app.jump?.room === session.roomId ? app.jump : null;
    if (!jump) return;
    app.jump = null;
    const past = session.days().filter((d) => d < today);
    const back = past.length - past.indexOf(jump.day);
    if (past.includes(jump.day) && back > FIRST_SHEETS + older) {
      older = back - FIRST_SHEETS;
      drawList();
    }
    session.loadSheet(jump.day).then(() => nextFrame(() => {
      const editor = editors.get(jump.day);
      if (!editor || !document.body.contains(editor.el)) return;
      editor.render();
      const att = editor.sheet.atts.get(jump.att);
      const word = att && att.rm % 2 === 0 && editor.draw.querySelector(`.w[data-atts~="${CSS.escape(att.id)}"]`);
      if (!word) return void toast(app.root, "그 사진은 이제 글에 없어요", 3200);
      word.scrollIntoView({ block: "center", behavior: "instant" });
      settled = true;
      const first = editor.sheet.atts.get(word.dataset.first);
      nextFrame(() => revealPhoto(jump.day, att, word.getBoundingClientRect(), first?.kind === att.kind ? first : att));
    }));
  }

  // ---- chosen words: 표시, 사진, 녹음, 잠금 ------------------------------------------------

  const isOwner = () => session.room.host() === session.memberId;
  /** The ranges (marks, locks) that share letters with the chosen words. */
  function touching(list, target) {
    if (!list.length) return [];
    // Where each lies now, from the sheet's own table (kept until the sheet changes: a long day is
    // not counted through again each time the chosen words move); one whose letters are all gone
    // touches nothing (Sheet.spanOf).
    const sheet = target.editor.sheet;
    const mine = sheet.spanOf(target);
    if (!mine) return [];
    return list.filter((r) => {
      const s = sheet.spanOf(r);
      return s && s[0] <= mine[1] && s[1] >= mine[0];
    });
  }

  // The row for chosen words is made once and then only brought up to date: while a handle is
  // dragged the words change many times a second (the owner: "글자를 고르고… 툭툭 끊기지 않게"), so
  // nothing is made again, and an update waits for the next frame (one per frame at most).
  let selFrame = null;
  let selKey = null;
  const marksNow = () => (sel ? touching(sel.editor.sheet.marks(), sel) : []);
  const attsNow = () => (sel ? touching(sel.editor.sheet.attachments(), sel) : []);
  const freeableNow = () => (sel ? touching(sel.editor.sheet.locks(), sel).filter((l) => l.by === session.memberId || isOwner()) : []);
  const who = h("span", { id: "sel-who" });
  // The words stay chosen while something here is pressed.
  selTools.addEventListener("pointerdown", (e) => e.preventDefault());
  /**
   * What can be done with the chosen words, in the bar: 섞기 (the first description's 두 번 눌러 섞기, now that a double
   * tap chooses the word as phones do) where it would change something - 섞기, then 한 색으로, then 처음 색으로; 형광펜
   * with its colours behind it; a photo or a recording hidden in them; 옮기기; 잠금. Who wrote them and when stands over
   * the bar where one asked for it in the room's settings (the owner, 5 December: "언제 이 글을 썼는지는 설정에 들어가…").
   */
  function paintSel() {
    if (lifted) return void hand.hold(moveChip, () => hand.say(null));
    // Who and when, for everyone who chose words (one who may only look too); the rest for writers.
    const looking = readOnlyNow();
    if (!sel || pen.tool) {
      selView = "main";
      selKey = null;
      if (!hand.held()) return;
      hand.hold(null);
      hand.say(null);
      return;
    }
    const wrote = getSettings(app.store).whoWrote ? sel.editor.wroteOf(sel.ch, sel.to) : "";
    if (who.textContent !== wrote) who.textContent = wrote;
    const mix = looking ? null : sel.editor.mixFor(sel.ch, sel.to);
    const locks = looking ? [] : touching(sel.editor.sheet.locks(), sel);
    const freeable = locks.filter((l) => l.by === session.memberId || isOwner());
    const atts = looking ? [] : attsNow();
    const kinds = new Set(atts.map((a) => a.kind));
    const marks = looking ? [] : marksNow();
    const still = locks.length > 0 || !!sel.editor.sheet.dayLock();
    // Made again only when what it holds changes (a handle being dragged changes the words at every frame).
    const key = [looking, selView, mix?.shows, mix?.next, locks.length, freeable.length, still, [...kinds].join(), marks.map((m) => m.c).join(), !!wrote, currentTheme()].join("|");
    if (key === selKey && hand.held() === selTools) return;
    selKey = key;
    if (looking) {
      hand.hold(null);
      hand.say(wrote ? who : null);
      return;
    }
    const tool = toolsIn(selTools);
    const see = (view) => { selView = view; paintSel(); };
    const lit = marks.at(-1)?.c;
    const tools = selView === "marks" ? [
      tool("sel-back", "back", "뒤로", () => see("main"), { cls: "back" }),
      ...MARK_COLORS.map((c) => [...selTools.children].find((x) => x.dataset.hl === c) || h("button", { class: "sel-color menu-dot", type: "button", data: { hl: c }, "aria-label": "형광펜 " + MARK_NAMES[c], onclick: () => { selView = "main"; markSel(c); } })),
      marks.length > 0 && tool("sel-unmark", "eraser", "지우기", () => { selView = "main"; undoRanges("mark", marksNow()); }),
    ] : [
      mix?.shows && tool("sel-mix", "palette", mix.next === 2 ? "한 색" : mix.next === 1 ? "섞기" : "처음 색", () => mixSel(), { label: mix.next === 2 ? "한 색으로" : mix.next === 1 ? "섞기" : "처음 색으로" }),
      tool("sel-mark", "marker", "형광펜", () => see("marks"), { pressed: marks.length > 0 }),
      tool("sel-photo", "photo", kinds.has("photo") ? "바꾸기" : "사진", () => { if (sel) photoFor = { hide: { editor: sel.editor, ch: sel.ch, to: sel.to } }; }, { forFile: "photo-file", label: kinds.has("photo") ? "사진 바꾸기" : "사진" }),
      tool("sel-sound", "wave", "녹음", () => openSoundSheet(sel)),
      // A hidden photo or recording is taken out of the words here, never from its own view (the owner:
      // "사진 빼기는 말고 그냥 내가 내리면… 계속 보게").
      atts.length > 0 && !still && tool("sel-unattach", "takeOut", "빼기", () => unattachSel(), { label: kinds.size > 1 ? "사진·녹음 빼기" : kinds.has("sound") ? "녹음 빼기" : "사진 빼기" }),
      frame.toRoom && tool("sel-room", "send", "방에", () => { if (sel) frame.toRoom(wordsOf(sel)); }, { label: "고른 글을 방에 놓기" }),
      !still && tool("sel-move", "move", "옮기기", () => liftSel()),
      locks.length > 0 ? freeable.length > 0 && tool("sel-unlock", "lock", "풀기", () => undoRanges("lock", freeableNow()), { label: "잠금 풀기", pressed: true }) : tool("sel-lock", "lock", "잠금", () => lockSel()),
    ];
    selTools.querySelector("[data-hl][aria-pressed]")?.removeAttribute("aria-pressed");
    if (lit && selView === "marks") tools.find((b) => b?.dataset?.hl === lit)?.setAttribute("aria-pressed", "true");
    hand.hold(selTools, () => setChildren(selTools, tools.filter(Boolean)));
    hand.say(wrote ? who : null);
  }
  function drawSel() {
    // Shown or put away at once (a finger may go straight for a button); words moving within it, next frame.
    if (hand.held() !== selTools || !sel || lifted || pen.tool) {
      selFrame?.();
      selFrame = null;
      return paintSel();
    }
    if (selFrame) return;
    selFrame = nextFrame(() => { selFrame = null; paintSel(); });
  }

  function commitRange(target, made, done) {
    if (!made.ops.length) return;
    session.commit(target.editor.doc, made.ops);
    record(made.atoms.map((atom) => ({ ...atom, doc: target.editor.doc })), false);
    if (done) toast(app.root, done, 2600);
    drawSel();
  }

  function mixSel() {
    if (!sel || readOnlyNow()) return;
    if (sel.editor.mixChosen(sel.ch, sel.to)) drawSel();
  }

  function markSel(c) {
    if (!sel || readOnlyNow()) return;
    commitRange(sel, rangeOps(sel.editor.sheet, session.clock, "mark", { ch: sel.ch, to: sel.to, c, by: session.memberId }));
  }

  // ---- the day's own: 이 날 전체 잠그기 -------------------------------------------------------
  let closeDay = null;
  /**
   * The day's name pressed: a small menu under it. Unlocked: 이 날 잠그기 (nobody writes, changes or
   * removes anything that day). Locked: who locked it, and 잠금 풀기 for them and the room's maker.
   */
  function dayMenu(editor, head) {
    closeDay?.();
    if (readOnlyNow()) return;
    const lock = editor.sheet.dayLock();
    const mayFree = lock && (lock.by === session.memberId || isOwner());
    const commitDay = (made, said) => {
      if (!made.ops.length) return;
      session.commit(editor.doc, made.ops);
      record(made.atoms.map((atom) => ({ ...atom, doc: editor.doc })), false);
      editor.render();
      toast(app.root, said, 2600);
    };
    const menu = h("div", { class: "day-menu", id: "day-menu", role: "menu" },
      lock
        ? [h("p", { class: "day-menu-who", text: `${session.room.member(lock.by)?.name || "누군가"} 님이 잠근 날이에요` }),
          mayFree && h("button", { class: "chip", id: "day-unlock", type: "button", onclick: () => { close(); commitDay(unrangeOps(editor.sheet, session.clock, "lock", lock.id), "이 날의 잠금을 풀었어요"); } }, icon("lock"), "잠금 풀기")]
        : [h("button", { class: "chip", id: "day-lock", type: "button", onclick: () => { close(); commitDay(dayLockOps(editor.sheet, session.clock, { by: session.memberId }), "이 날을 잠갔어요. 잠근 사람과 방장만 풀 수 있어요"); } }, icon("lock"), "이 날 잠그기"),
          h("p", { class: "day-menu-help", text: "잠그면 아무도 이 날에 쓰거나 지울 수 없어요" })]);
    document.body.append(menu);
    const r = head.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, r.left)) + "px";
    menu.style.top = r.bottom + 6 + "px";
    const stop = closeOnOutside((t) => menu.contains(t) || head.contains(t), () => close(), menu);
    function close() {
      stop();
      menu.remove();
      if (closeDay === close) closeDay = null;
    }
    closeDay = close;
  }

  function lockSel() {
    if (!sel || readOnlyNow()) return;
    commitRange(sel, rangeOps(sel.editor.sheet, session.clock, "lock", { ch: sel.ch, to: sel.to, by: session.memberId }), "잠갔어요. 잠근 사람과 방장만 풀 수 있어요");
  }

  // ---- 옮기기: chosen words lifted and put down wherever the next tap lands -----------------
  // (the owner, 21 November: "그 글자나 그린 거를 이동할 수 있… 아무데나 이동 가능하게"). Written words
  // are one flow, so they go to any place in the writing (this day or another), not to a point on
  // the paper; drawings go anywhere with the 올가미. The words keep who wrote them (their colour) and
  // their 표시, photos and recordings; one undo puts them back.
  function liftSel() {
    if (!sel || readOnlyNow()) return;
    const ed = sel.editor;
    const ta = ed.input;
    const a = Math.min(ta.selectionStart, ta.selectionEnd);
    const b = Math.max(ta.selectionStart, ta.selectionEnd);
    if (a === b) return;
    if (lockedEdit(ed.sheet, ed.snap.ids, a, b - a)) return void toast(app.root, ed.sheet.dayLock() ? "잠긴 날이라 옮길 수 없어요" : "잠긴 글이라 옮길 수 없어요", 2600);
    const words = ed.snap.text.slice(a, b).replace(/\s+/g, " ").trim();
    lifted = { editor: ed, ids: ed.snap.ids.slice(a, b) };
    moveChip.replaceChildren(
      icon("move"),
      h("span", { class: "move-what", id: "move-what", text: "‘" + (words.length > 9 ? words.slice(0, 8) + "…" : words) + "’" }),
      h("span", { class: "move-say", text: "놓을 곳을 톡" }),
      h("button", { class: "hand-stop", id: "move-cancel", type: "button", text: "그만", onclick: () => dropLifted() }));
    // The words stay chosen while 그만 is pressed, as with the chosen words' own row.
    moveChip.querySelector("button").addEventListener("pointerdown", (e) => e.preventDefault());
    // They stay chosen (highlighted) where they are while lifted; the next tap in the writing puts
    // the caret where they go.
    drawSel();
  }
  function dropLifted() {
    if (!lifted) return;
    lifted = null;
    drawSel();
  }
  /** Puts the lifted words down at `index` of `ed`'s writing. */
  function putDown(ed, index) {
    const from = lifted.editor;
    if (readOnlyNow()) return void dropLifted();
    if (lockedEdit(ed.sheet, ed.snap.ids, index, 0)) return void toast(app.root, ed.sheet.dayLock() ? "잠긴 날에는 놓을 수 없어요" : "잠긴 글 사이에는 놓을 수 없어요", 2600);
    const made = moveTextOps(from.sheet, ed.sheet, session.clock, { ids: lifted.ids, after: index > 0 ? ed.snap.ids[index - 1] ?? ROOT : ROOT });
    dropLifted();
    if (!made.ids.length) return void toast(app.root, "그 자리 그대로예요", 1600);
    if (from === ed) session.commit(ed.doc, [...made.to.ops, ...made.from.ops]);
    else {
      session.commit(ed.doc, made.to.ops);
      session.commit(from.doc, made.from.ops);
    }
    record([...made.from.atoms.map((atom) => ({ ...atom, doc: from.doc })), ...made.to.atoms.map((atom) => ({ ...atom, doc: ed.doc }))], false);
    // Chosen again where they now are, so it shows where they went (and they can go on).
    const at = ed.sheet.ids().indexOf(made.ids[0]);
    if (at >= 0 && document.activeElement === ed.input) {
      ed.input.setSelectionRange(at, at + made.ids.length);
      ed.caretMoved();
    }
    buzz(app);
    toast(app.root, "옮겼어요", 1600);
  }
  // A tap that puts the caret in the writing while words are lifted (the caret is placed by then).
  const onPlace = (e) => {
    if (!lifted || !e.target.classList?.contains("typing")) return;
    const ed = [...editors.values()].find((x) => x.input === e.target);
    if (!ed || ed.input.selectionStart !== ed.input.selectionEnd) return;
    putDown(ed, ed.input.selectionStart);
  };
  list.addEventListener("click", onPlace);
  const onEscape = (e) => { if (e.key === "Escape" && lifted) dropLifted(); };
  document.addEventListener("keydown", onEscape);

  /** 사진 빼기 · 녹음 빼기: what is hidden in the chosen words comes out of them (once undone, back). */
  function unattachSel() {
    const atts = attsNow();
    if (!sel || readOnlyNow() || !atts.length) return;
    const target = sel;
    const ops = [];
    const atoms = [];
    for (const a of atts) {
      const made = unrangeOps(target.editor.sheet, session.clock, "att", a.id);
      ops.push(...made.ops);
      atoms.push(...made.atoms);
    }
    const kinds = new Set(atts.map((a) => a.kind));
    commitRange(target, { ops, atoms }, kinds.size > 1 ? "사진과 녹음을 뺐어요" : kinds.has("sound") ? "녹음을 뺐어요" : "사진을 뺐어요");
  }

  function undoRanges(t, list) {
    if (!sel || readOnlyNow()) return;
    const target = sel;
    const ops = [];
    const atoms = [];
    for (const r of list) {
      const made = unrangeOps(target.editor.sheet, session.clock, t, r.id);
      ops.push(...made.ops);
      atoms.push(...made.atoms);
    }
    commitRange(target, { ops, atoms }, t === "lock" ? "잠금을 풀었어요" : null);
  }

  // A recording hidden in words: in the app, from the phone's recorder app, or from a file.
  function openSoundSheet(target) {
    target = target || chosen;
    if (!target || readOnlyNow()) return void toast(app.root, "먼저 녹음을 숨길 글자를 고르세요", 2600);
    soundTarget = target;
    closeSound?.();
    closeSound = openSheet(app.root, "글자에 녹음 숨기기", (panel, close, onClose) => {
      const ways = h("div", { class: "form", id: "text-sound" },
        h("p", { class: "help", text: "녹음이 고른 글자 속에 숨어요. 반짝이는 글자를 꾹 누르면 들려요. 1분까지 돼요." }),
        ...waysIn({ app, roomId: session.roomId, root: app.root, name: "text", prefix: "text-", mic, canRecord: !readOnlyNow(), onRecord: () => recordInto(target, ways, close) }));
      panel.append(ways);
      onClose(() => {
        closeSound = null;
        stopRecording?.();
      });
    });
  }

  let stopRecording = null;
  async function recordInto(target, ways, close) {
    if (stopRecording) return;
    const ctx = await audioContext();
    if (!ctx) return;
    const recorder = new MicRecorder(ctx);
    try {
      await recorder.start();
    } catch (err) {
      return void micRefused({ app, root: app.root, err, retry: () => recordInto(target, ways, close) });
    }
    const time = h("span", { class: "ref-rec-time", id: "text-rec-time", text: "0:00" });
    const row = h("div", { class: "ref-recording" }, h("span", { class: "dot-rec" }), time,
      h("button", { class: "btn", id: "text-rec-stop", type: "button", text: "멈추고 숨기기", onclick: () => finish(true) }));
    ways.prepend(row);
    const timer = setInterval(() => {
      time.textContent = timeOf(recorder.seconds * 1000);
      if (recorder.seconds * 1000 >= MAX_SOUND_MS) finish(true);
    }, 200);
    let over = false;
    async function finish(keep) {
      if (over) return;
      over = true;
      stopRecording = null;
      clearInterval(timer);
      row.remove();
      const take = await recorder.stop();
      if (!keep) return;
      close();
      hideSound(target, take.samples, take.rate);
    }
    stopRecording = () => finish(false);
  }

  async function importSound(target, file) {
    if (!target || readOnlyNow()) return;
    try {
      const ctx = await audioContext({ wake: false });
      if (!ctx) throw new Error("no audio");
      const { samples, rate } = await decodeAudioFile(ctx, file);
      hideSound(target, samples, rate);
    } catch (err) {
      console.warn(err);
      toast(app.root, "이 파일은 읽을 수 없어요", 3600);
    }
  }

  /** The sound goes into the room as a file in parts; the words point at it and sparkle. */
  function hideSound(target, samples, rate, { keep = true, most = MAX_SOUND_MS } = {}) {
    const max = Math.round((rate * most) / 1000);
    if (samples.length > max) samples = samples.subarray(0, max);
    if (samples.length < rate * 0.3) return void toast(app.root, "녹음이 너무 짧아요");
    samples = louder(samples).samples;
    // Kept in 레퍼런스 녹음 too (in the background), like every take.
    if (keep) keepRawTake(app, samples, rate, { name: "숨긴 녹음", where: takeWhere(app, session.roomId) });
    const kept = rate === SOUND_RATE ? samples : resample(samples, rate, SOUND_RATE);
    const file = fileOps(session.clock, { type: "audio/adpcm", data: toBase64(encodeAdpcm(kept, SOUND_RATE)), by: session.memberId });
    session.commit("files", file.ops);
    const made = attachSoundOps(target.editor.sheet, session.clock, { ch: target.ch, to: target.to, file: file.id, dur: (kept.length / SOUND_RATE) * 1000, by: session.memberId });
    session.commit(target.editor.doc, made.ops);
    record(made.atoms.map((atom) => ({ ...atom, doc: target.editor.doc })), false);
    toast(app.root, "녹음을 숨겼어요. 반짝이는 글자를 꾹 누르면 들려요", 3600);
  }

  // ---- what comes in from elsewhere (비서, a note, another room) ----

  /** Where it goes: under a point of the screen, else where I am writing, else the end of the page in view. */
  function landing(at) {
    const all = [...editors.values()];
    const over = at && all.find((e) => { const r = e.el.getBoundingClientRect(); return at.y >= r.top && at.y <= r.bottom; });
    const writing = !at && all.find((e) => document.activeElement === e.input);
    const ed = over || writing || editors.get(here());
    if (!ed) return null;
    const end = ed.sheet.ids().length;
    return { ed, index: over ? ed.indexAt(at.x, at.y) : writing ? ed.input.selectionStart : end, end };
  }
  /** Words with what is hidden in them. On lines of their own when they are several lines, or go to the end. Returns { ed, ids }. */
  function putWords(item, at = null) {
    const where = readOnlyNow() || !item.text ? null : landing(at);
    if (!where) return null;
    const { ed, index, end } = where;
    const ids = ed.sheet.ids();
    if (lockedEdit(ed.sheet, ids, index, 0)) return void toast(app.root, ed.sheet.dayLock() ? "잠긴 날에는 놓을 수 없어요" : "잠긴 글 사이에는 놓을 수 없어요", 2600);
    const text = ed.sheet.text();
    const own = index >= end || item.text.includes("\n");
    const head = own && index > 0 && text[index - 1] !== "\n" ? "\n" : "";
    const foot = own && index < text.length && text[index] !== "\n" ? "\n" : "";
    const along = (spans) => (spans || []).map(([a, b, v]) => [a + head.length, b + head.length, v]);
    const made = placeTextOps(ed.sheet, session.clock, { text: head + item.text + foot, marks: along(item.marks), atts: along(item.atts) }, { after: index > 0 ? ids[index - 1] : ROOT, by: session.memberId });
    session.commit(ed.doc, made.ops);
    record(made.atoms.map((atom) => ({ ...atom, doc: ed.doc })), false);
    return { ed, ids: made.ids.slice(head.length, head.length + item.text.length) };
  }
  const insertText = (text) => void putWords({ text });

  /** The word under a point, as what a photo or a recording can be hidden in; else `name` is written there for it. */
  function placeFor(name, at) {
    for (const ed of at ? editors.values() : []) {
      const word = ed.wordAt(at.x, at.y);
      if (!word) continue;
      const ids = ed.sheet.ids();
      if (lockedEdit(ed.sheet, ids, word.start, word.end - word.start)) return null;
      return { editor: ed, ch: ids[word.start], to: ids[word.end - 1] };
    }
    const put = putWords({ text: name }, at);
    return put && { editor: put.ed, ch: put.ids[0], to: put.ids[put.ids.length - 1] };
  }
  /** A photo from elsewhere: let go on a word it hides in it, else it lies on the paper. */
  async function putPhoto(item, at) {
    const over = at && [...editors.values()].find((ed) => ed.wordAt(at.x, at.y));
    if (!over) {
      let small = { data: item.src, w: item.w, h: item.h };
      if (small.data.length > MAX_PIC_CHARS) small = await shrinkPhoto(await (await fetch(small.data)).blob());
      const on = landing(at)?.ed;
      if (item.file && item.room && item.room !== session.roomId) await app.blobs.get(item.file).catch(() => null);
      return void on?.pics?.lay({ src: small.data, w: item.w, h: item.h, file: item.file, ...filmOf(item), ...shownOf(item) });
    }
    let photo = { data: item.src, w: item.w, h: item.h };
    if (photo.data.length > MAX_ATT_CHARS) photo = await shrinkPhoto(await (await fetch(photo.data)).blob());
    const target = placeFor("사진", at);
    if (!target) return;
    const made = attachOps(target.editor.sheet, session.clock, { ch: target.ch, to: target.to, data: photo.data, w: photo.w, h: photo.h, film: filmOf(item), by: session.memberId });
    session.commit(target.editor.doc, made.ops);
    record(made.atoms.map((atom) => ({ ...atom, doc: target.editor.doc })), false);
    if (item.video) sendFilm(app, session, item.video);
  }
  /** A film over the whole screen, from a paper or out of the words it hides in. */
  function seeFilm(src, { video, dur, w, h: tall }, at = 0) {
    filmWide({
      root: app.root, src, w, h: tall, seconds: (dur || 0) / 1000, at, find: () => filmUrl(app, session, video), felt: () => buzz(app),
      save: async () => {
        const blob = await filmBlob(app, session, video).catch(() => null);
        if (!blob) return void toast(app.root, "영상이 아직 방에 다 올라오지 않았어요", 3400);
        keepFile(app, new File([blob], "영상." + (blob.type === "video/webm" ? "webm" : "mp4"), { type: blob.type }), "영상을");
      },
    });
  }
  /** A recording: hidden in the word it is let go on, else in its own name written here. */
  async function insertSound(memo, at = null) {
    const got = await samplesOf(app, memo);
    if (!got) return void sayMissing(app, memo);
    const target = placeFor(soundTitle(memo.name).title, at);
    if (target) hideSound(target, got.samples, got.rate, { keep: false, most: 10 * MAX_SOUND_MS });
  }

  /**
   * The window a hidden photo or recording comes out in (the owner, 28 November: "그 사진은 어떤 식으로
   * 나올지… 애니메이션에 대해서 설명한 게 있었을 텐데"; 3 December: no buttons and nothing dimmed or
   * blurred behind, "내리면 따라 내려서 없어지고… 계속 보게"; apple-design: what comes out of something goes
   * back into it, no bounce unless thrown, and a drag follows the finger the whole way). The photo (or the
   * round player) grows out of the sparkling word's own place and size over the page as it is; drawn
   * down it follows the finger, smaller as it goes, and let go far enough (or thrown down) it goes back
   * into the word, else back up. A tap beside it or Escape does the same. It stays in the words, to be
   * seen again. Returns shut().
   */
  function revealBox(id, label, from, children, onShut = () => {}, spark = null, onTap = () => {}) {
    for (const old of document.querySelectorAll(".reveal")) old.remove();
    const still = reducedMotion();
    let gone = false;
    let grab = null;
    const box = h("div", { class: "reveal", id, role: "dialog", "aria-label": label }, ...children);
    // Its light (the burst, the glow round the photo, the orb) in the colour of who hid it.
    if (spark) box.style.setProperty("--spark", spark);
    const hero = () => box.querySelector(".reveal-img, .sound-orb");
    // From the hero's place on the screen to the word's: [dx, dy, scale].
    const toWord = () => {
      const el = hero();
      if (!el || !from?.width) return null;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      const s = Math.max(0.06, Math.min(0.5, Math.max(from.width / r.width, from.height / r.height)));
      return [from.left + from.width / 2 - (r.left + r.width / 2), from.top + from.height / 2 - (r.top + r.height / 2), s];
    };
    const shut = () => {
      if (gone) return;
      gone = true;
      document.removeEventListener("keydown", onKey);
      onShut();
      const el = hero();
      const w = still ? null : toWord();
      if (!el || !w) {
        box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: "ease-out" }).finished.then(() => box.remove(), () => box.remove());
        return;
      }
      box.classList.add("closing");
      const now = getComputedStyle(el).transform;
      el.animate([{ transform: now === "none" ? "none" : now, opacity: 1, filter: "blur(0px)" },
        { transform: `translate(${w[0]}px, ${w[1]}px) scale(${w[2]})`, opacity: 0, filter: "blur(6px)" }],
      { duration: 320, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" })
        .finished.then(() => box.remove(), () => box.remove());
    };
    const onKey = (e) => { if (e.key === "Escape") shut(); };
    // A tap beside it closes it; a drag (from anywhere but a button) draws the photo down.
    box.addEventListener("pointerdown", (e) => {
      if (gone || grab || e.target.closest?.("button, a, label, input")) return;
      const el = hero();
      grab = { id: e.pointerId, x: e.clientX, y: e.clientY, onDark: e.target === box, on: e.target, moved: false, el, track: [[e.timeStamp, e.clientY]] };
      try { box.setPointerCapture(e.pointerId); } catch { /* fine */ }
    });
    box.addEventListener("pointermove", (e) => {
      if (!grab || e.pointerId !== grab.id) return;
      const dx = e.clientX - grab.x;
      const dy = e.clientY - grab.y;
      if (!grab.moved && Math.hypot(dx, dy) < 8) return;
      grab.moved = true;
      grab.track.push([e.timeStamp, e.clientY]);
      if (grab.track.length > 6) grab.track.shift();
      const down = Math.max(0, dy);
      const k = Math.min(1, down / 420);
      if (grab.el) grab.el.style.transform = `translate(${dx}px, ${dy}px) scale(${1 - 0.3 * k})`;
      box.style.setProperty("--pull", k.toFixed(3));
    });
    const letGo = (e) => {
      if (!grab || e.pointerId !== grab.id) return;
      const g = grab;
      grab = null;
      if (!g.moved) {
        if (g.onDark) shut();
        else if (e.type === "pointerup") onTap(g.on, e.clientX, e.clientY);
        return;
      }
      const [t0, y0] = g.track[0];
      const speed = (e.clientY - y0) / Math.max(1, e.timeStamp - t0); // px per ms, down is plus
      if (e.clientY - g.y > 140 || speed > 0.6) return void shut();
      // Back up where it was.
      const el = g.el;
      if (el) {
        const now = el.style.transform;
        el.style.transform = "";
        if (!still && now) el.animate([{ transform: now }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(0.2, 0.9, 0.25, 1)" });
      }
      box.style.removeProperty("--pull");
    };
    box.addEventListener("pointerup", letGo);
    box.addEventListener("pointercancel", letGo);
    app.root.append(box);
    document.addEventListener("keydown", onKey);
    // Out of the word: its place and size first, the light clearing as it grows (no bounce).
    const el = hero();
    if (el && !still) {
      el.style.opacity = "0";
      const grow = () => {
        if (gone) return;
        el.style.opacity = "";
        const w = toWord();
        el.animate(w
          ? [{ transform: `translate(${w[0]}px, ${w[1]}px) scale(${w[2]})`, opacity: 0.35, filter: "blur(8px) brightness(1.8)" }, { transform: "none", opacity: 1, filter: "blur(0px) brightness(1)" }]
          : [{ transform: "scale(0.94)", opacity: 0, filter: "blur(8px)" }, { transform: "none", opacity: 1, filter: "blur(0px)" }],
        { duration: 420, easing: "cubic-bezier(0.2, 0.9, 0.25, 1)" });
      };
      // A photo is laid out once it is decoded (its size comes from it); not more than a moment's wait.
      const img = el.tagName === "IMG" ? el : null;
      if (img && !img.complete) Promise.race([img.decode().catch(() => {}), new Promise((r) => setTimeout(r, 160))]).then(grow);
      else grow();
    }
    return shut;
  }

  /** A person's colour on this page (the light of what they hid). */
  const sparkOf = (by) => { const m = session.room.member(by); const theme = currentTheme(); return m ? personColor(m, theme) : INK[theme]; };
  /** Who hid it, and who changed it since (hid another in the same words): "가람 님이 숨기고 나래 님이 바꾼". */
  function hiddenBy(att, first, what) {
    const name = (by) => session.room.member(by)?.name || "누군가";
    return first && first.by !== att.by ? `${name(first.by)} 님이 숨기고 ${name(att.by)} 님이 바꾼 ${what}` : `${name(att.by)} 님이 숨겨 둔 ${what}`;
  }

  /** The recording hidden in sparkling words: a round player that plays at once; a tap pauses. */
  function revealSound(day, att, from, first = att) {
    const who = hiddenBy(att, first, "녹음");
    const ring = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    ring.setAttribute("viewBox", "0 0 100 100");
    ring.setAttribute("class", "orb-ring");
    ring.innerHTML = '<circle class="orb-track" cx="50" cy="50" r="46" /><circle class="orb-done" cx="50" cy="50" r="46" pathLength="100" stroke-dasharray="0 100" />';
    const face = h("span", { class: "orb-face" }, icon("pause"));
    const orb = h("button", { class: "sound-orb", id: "sound-orb", type: "button", "aria-label": "멈춤", onclick: () => toggle() }, ring, face);
    const line = h("p", { class: "reveal-who", id: "sound-who", text: `${who} · ${timeOf(att.dur)}` });
    let play = null; // { ctx, src, startedAt, offset }
    let buffer = null;
    let paused = false;
    let frame = 0;
    revealBox("sound-reveal", "숨겨 둔 녹음", from, [
      h("span", { class: "reveal-burst", "aria-hidden": "true" }), orb, line, downHint(),
    ], () => stop(), sparkOf(first.by));
    const done = ring.querySelector(".orb-done");
    const show = (f) => done.setAttribute("stroke-dasharray", `${Math.round(Math.min(1, f) * 1000) / 10} 100`);
    function stop() {
      cancelAnimationFrame(frame);
      try { play?.src.stop(); } catch { /* already over */ }
      play = null;
    }
    async function start(offset = 0) {
      const ctx = await audioContext();
      if (!ctx || !buffer) return;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      src.start(0, offset);
      play = { ctx, src, startedAt: ctx.currentTime - offset, offset };
      src.onended = () => {
        if (play?.src !== src) return;
        play = null;
        paused = false;
        orb.classList.remove("on");
        face.replaceChildren(icon("play"));
        orb.setAttribute("aria-label", "다시 듣기");
        show(1);
      };
      orb.classList.add("on");
      face.replaceChildren(icon("pause"));
      orb.setAttribute("aria-label", "멈춤");
      const tick = () => {
        if (!play) return;
        show((play.ctx.currentTime - play.startedAt) / buffer.duration);
        frame = requestAnimationFrame(tick);
      };
      tick();
    }
    function toggle() {
      if (!buffer) return;
      if (play) {
        const at = play.ctx.currentTime - play.startedAt;
        stop();
        paused = at;
        orb.classList.remove("on");
        face.replaceChildren(icon("play"));
        orb.setAttribute("aria-label", "이어 듣기");
        return;
      }
      start(typeof paused === "number" && paused < buffer.duration ? paused : 0);
      paused = false;
    }
    // The sound may still be arriving in parts; it plays as soon as it is whole.
    const tryLoad = async () => {
      const files = await session.load("files");
      const file = files.file(att.file);
      if (!file) {
        line.textContent = "곧 들려요";
        return false;
      }
      const pcm = decodeAdpcm(fromBase64(file.data));
      const ctx = await audioContext();
      if (!pcm || !ctx) {
        line.textContent = "이 녹음은 열 수 없어요";
        return true;
      }
      buffer = ctx.createBuffer(1, pcm.samples.length, pcm.rate);
      buffer.copyToChannel(pcm.samples, 0);
      line.textContent = `${who} · ${timeOf(att.dur)}`;
      start(0);
      return true;
    };
    tryLoad().then((ok) => {
      if (ok) return;
      const off = session.on("change", ({ doc }) => {
        if (doc !== "files" || !document.getElementById("sound-reveal")) return void (document.getElementById("sound-reveal") || off());
        tryLoad().then((now) => { if (now) off(); });
      });
    });
  }

  /** The photo hidden in sparkling words comes out of them, over the page as it is. */
  function revealPhoto(day, att, from, first = att) {
    // Only the photo (the owner, 3 December: "사진 빼기는 말고 그냥 내가 내리면 따라 내려서 없어지고… 계속 보게…
    // 뒤에가 흐려지는데 그거 없애면"): the page stays as it is behind it, no buttons; drawn down (or a tap
    // beside it) it goes back into its word, and it stays in the words to be seen again. 사진 빼기 is in the
    // row under the words when they are chosen.
    const what = att.video ? "영상" : "사진";
    const picture = h("img", { class: att.video ? "" : "reveal-img", src: att.data, alt: "숨겨 둔 " + what, width: att.w, height: att.h });
    // A film comes out playing, as a recording does.
    const film = att.video && filmView({ picture, seconds: (att.dur || 0) / 1000, find: () => filmUrl(app, session, att.video), felt: () => buzz(app), say: (words) => toast(app.root, words, 3400) });
    if (film) film.el.classList.add("reveal-img");
    revealBox("photo-reveal", "숨겨 둔 " + what, from, [
      h("span", { class: "reveal-burst", "aria-hidden": "true" }),
      film ? film.el : picture,
      h("p", { class: "reveal-who", text: hiddenBy(att, first, what) }),
      downHint(),
    ], () => film && film.rest(), sparkOf(first.by), (on, x, y) => film && film.el.contains(on) && !film.tapped(x, y) && film.toggle());
    if (!film) return;
    film.play.addEventListener("click", () => film.press());
    film.toggle();
  }

  /**
   * A photo or recording went with the last of its letters (the owner, 3 December: "텍스트에 사진 넣었는데 만약
   * 그거를 지운다면을 생각해 봐"): it says so, and 되돌리기 brings back the letters of it erased just now (the
   * erasing in a row: what was written since, and letters erased long before, stay as they are).
   */
  function attGone(editor, gone, erased) {
    const sheet = editor.sheet;
    const back = [];
    for (const a of gone) for (const id of sheet.lettersIn(a)) if (erased.has(id) && !sheet.isVisible(id) && !back.includes(id)) back.push(id);
    const kinds = new Set(gone.map((a) => a.kind));
    const what = kinds.size > 1 ? "사진·녹음도" : kinds.has("sound") ? "녹음도" : "사진도";
    toast(app.root, `${what} 함께 지웠어요`, 5200, back.length ? { label: "되돌리기", run: () => {
      if (readOnlyNow()) return;
      const ops = invertOps(sheet, session.clock, [{ k: "del", ids: back }], "undo");
      if (!ops.length) return;
      session.commit(editor.doc, ops);
      record([{ k: "ins", ids: back, doc: editor.doc }], false);
      // Writing on: the caret is back after them, where it was before they went.
      if (document.activeElement === editor.input) {
        const at = Math.max(...back.map((id) => sheet.indexAfter(id)));
        editor.input.setSelectionRange(at, at);
      }
    } } : null);
  }

  /** The first times a hidden photo or recording comes out: how it goes away (three times on this device). */
  function downHint() {
    const seen = Number(app.store.get("revealHint", 0)) || 0;
    if (seen >= 3) return null;
    app.store.set("revealHint", seen + 1);
    return h("p", { class: "reveal-hint", text: "아래로 내리거나 옆을 누르면 닫혀요" });
  }

  const close = () => {
    jog?.close?.();
    liveInk.close();
    for (const el of document.querySelectorAll(".reveal")) el.remove();
    closeSound?.();
    stopSoundPickers();
    for (const input of soundInputs) input.remove();
    selFrame?.();
    closeDay?.();
    hand.close();
    document.removeEventListener("keydown", onEscape);
    stopPhotoWatch();
    photoInput.remove();
    body.removeEventListener("touchstart", onTouchStart);
    body.removeEventListener("copy", onCopy);
    body.removeEventListener("cut", onCopy);
    body.removeEventListener("touchmove", onTouchMove);
    body.removeEventListener("touchend", onTouchEnd);
    body.removeEventListener("wheel", onWheel);
    body.classList.remove("text-body");
    fingers.stop();
    stopTaps();
    stopPick();
    for (const off of offs) off();
    clearInterval(midnight);
    clearTimeout(presenceTimer);
    window.removeEventListener("resize", onResize);
    for (const editor of editors.values()) {
      editor.ink?.destroy();
      editor.pics?.close();
      editor.destroy();
    }
    toolbar.remove();
    releasePieces(inkTools);
    inkTools.remove();
    list.remove();
    roomEl?.classList.remove("writes");
  };
  /** The words from letter `ch` to letter `to`. */
  function wordsOf({ editor, ch, to }) {
    const chars = editor.sheet.chars();
    const [a, b] = [ch, to].map((id) => chars.findIndex((c) => c.id === id)).sort((x, y) => x - y);
    return a < 0 ? "" : chars.slice(a, b + 1).map((c) => c.v).join("");
  }
  /** 방 설정 → 글: how the words are seen here (on this device; what is written stays as it is). */
  function settingsSection() {
    const s = getSettings(app.store);
    const change = (key, value) => {
      setSetting(app.store, key, value);
      app.events.emit("settings");
      selKey = null;
      paintSel();
    };
    return h("div", { class: "section" },
      h("div", { class: "form" },
        toggle("set-who", "글자를 고르면 누가 · 언제 썼는지 보기", !!s.whoWrote, (on) => change("whoWrote", on)),
        toggle("set-colors", "사람마다 다른 색으로 보기", s.colors, (on) => change("colors", on)),
        toggle("set-mixing", "색 섞기", s.mixing, (on) => change("mixing", on)),
        h("p", { class: "help", text: "내가 보는 것만 바뀌어요. 글은 그대로예요." })));
  }

  return {
    close,
    insertText, insertSound,
    /** For a note's own tools (ui/note-room.js): the sheet with the caret, else the one in view; the pen; the papers. */
    editorNow: () => editors.get(here()),
    editors, step,
    /** The window it is in was made larger or smaller. */
    refit: () => { fitBook(); repaintSoon(); },
    zoomTo: (z) => setPageZoom(z),
    settings: settingsSection,
    settingsName: "글",
    settingsHint: "누가 · 언제 썼는지 · 사람마다 다른 색 · 색 섞기",
    settingsIcon: "lines",
    /** 비서's 바구니: words, drawings, and a whiteboard's text cards (as lines) and drawings. */
    takes(item) {
      if (readOnlyNow()) return false;
      if (["text", "photo", "song-clip", "song-clips"].includes(item.kind)) return true;
      if (item.kind === "ink") return !!item.strokes?.length;
      if (item.kind === "frames") return item.frames.some((f) => f.length);
      return item.kind === "board-items" && (!!item.items?.length || !!item.strokes?.length);
    },
    async put(item, at = null) {
      if (item.kind === "photo") return putPhoto(item, at);
      if (item.kind === "text") {
        const put = putWords(item, at);
        // The recordings hidden in the words come after them, from the room they are kept in.
        const files = (item.atts || []).filter(([, , a]) => a.kind === "sound").map(([, , a]) => a.file);
        if (put && files.length && item.room && item.room !== session.roomId) session.commit("files", await fileOpsFrom(app, item.room, files));
        return;
      }
      const clips = item.kind === "song-clip" ? [item] : item.kind === "song-clips" ? item.clips.slice().sort((a, b) => a.dx - b.dx) : [];
      for (const c of clips) await insertSound({ ...soundFromCard(cardFromClip(c)), from: { room: item.room } }, at);
      const cards = item.kind === "board-items" ? (item.items || []).slice().sort((a, b) => a.dy - b.dy || a.dx - b.dx) : [];
      for (const c of cards) {
        if (c.kind === "note" && (c.data?.text || "").trim()) putWords({ text: c.data.text }, at);
        else if (c.kind === "photo") await putPhoto({ src: c.data.src, w: c.data.w, h: c.data.h, ...filmOf(c.data) }, at);
        else if (c.kind === "song") await insertSound({ ...soundFromCard({ ...c.data, name: c.data.name || "노래" }), from: { room: item.room } }, at);
      }
      // Drawings land on the page in view, held by the 올가미 to be taken where they should go.
      const strokes = item.kind === "ink" ? item.strokes : item.kind === "frames" ? item.frames.find((f) => f.length) : cards.length || item.strokes ? boardStrokesCarried(item.strokes) : [];
      const kit = (at && landing(at)?.ed.inkKit) || editors.get(here())?.inkKit;
      if (strokes?.length && kit) {
        setTool("lasso");
        landInk(kit, strokes, at);
      }
    },
    undo, stepBack: () => step("undo"),
  };
}

