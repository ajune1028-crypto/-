// The frame every room shares: top bar, who is here, settings, and the way in.

import { shrinkPhoto, softPhoto, thumbOf, typeOfData } from "./photo.js";
import { watchPickers } from "./picker-watch.js";
import { fileOps } from "../core/files.js";
import { fromBase64 } from "../core/b64.js";
import { h, icon, iconButton, mount, inputRow, segmented, toggle, openSheet, toast, formBox } from "./dom.js";
import { applyTheme, applyAccent, applyTextScale, applyTintAmount, tintAmount, currentTheme, myPeopleColor, ACCENTS, TEXT_SIZES } from "./theme.js";
import { showJoin } from "./join.js";
import { drawCheck } from "./motion.js";
import { shareDone } from "./share-take.js";
import { roomKeyFrom, keyText, validRoomPassword } from "../core/lock.js";
import { sealedTransport, isLockedRoom, keyOpens } from "../sync/sealed.js";
import { kindInfo, sideOf } from "./kinds.js";
import { openReference } from "./reference.js";
import { watchContrast } from "./contrast.js";
import { textPreview, songPreview, boardPreview, drawPreview } from "../core/preview.js";
import { writingFacts, songFacts, boardFacts, drawFacts, animFacts } from "../core/room-facts.js";
import { inkDocOf, PAPERS } from "../core/draw.js";
import { drawingPicture, filmPicture, boardInkPicture, boardInkBox, smallPhotos, keepPicture, pictureOf } from "./preview-pic.js";
import { faceOf } from "./face.js";
import { faceEditor } from "./face-editor.js";
import { validFace } from "../core/face.js";
import { frameDocOf } from "../core/anim.js";
import { RoomSession } from "../sync/session.js";
import { getSettings, setSetting, rememberRoom, roomEntry, forgetRoom } from "../identity.js";
import { keepRoomWords, keepRoomPhotos, roomPhotos, setPhotoThumb } from "../houses.js";
import { withFaces, photosToWear } from "../faces.js";
import { mountGames } from "./game.js";
import { roomPlate } from "./room-plate.js";
import { hintOnce } from "./gestures.js";
import { memberColor, personColor, PALETTE } from "../core/paint.js";
import { memberOps, makeVerifier, validPin } from "../core/room.js";

/** Theme, and optionally the two colour switches. Shared by home and room settings. */
/**
 * The look and feel rows. `aboveSize` is a row of the caller's own put right above 글자 크기 (home's 방 보기,
 * the owner, 10 December: "방 보기모드그거 바꾸는거를 글자크기 위에다가").
 */
export function displaySettings(app, { withColors, part = "all", aboveSize = null }) {
  const settings = getSettings(app.store);
  const change = (key, value) => {
    setSetting(app.store, key, value);
    if (key === "theme") applyTheme(value);
    if (key === "accent") applyAccent(value);
    if (key === "textScale") applyTextScale(value);
    if (key === "tintAmount") applyTintAmount(value);
    app.events.emit("settings");
  };
  // Your own colour: the presets, and a colour well for any colour at all.
  const current = settings.accent || ACCENTS.find(([key]) => key === "blue")[2];
  const accents = h("div", { class: "swatches", id: "accents", role: "group", "aria-label": "포인트 색" });
  const paintAccents = (hex) => { for (const b of accents.querySelectorAll("[data-accent]")) b.setAttribute("aria-pressed", String(b.dataset.accent === hex)); };
  for (const [key, name, hex] of ACCENTS) {
    accents.append(h("button", { class: "swatch" + (key === "clear" ? " clear" : ""), type: "button", data: { accent: hex, key }, "aria-label": name, title: name, style: key === "clear" ? {} : { background: hex },
      onclick: () => { change("accent", key === "blue" ? null : hex); paintAccents(hex); } }));
  }
  const well = h("input", { type: "color", id: "accent-own", value: current === "clear" ? "#3a3d46" : current, "aria-label": "직접 고르기",
    oninput: () => { change("accent", well.value); paintAccents(well.value); } });
  accents.append(h("span", { class: "swatch own", data: { accent: ACCENTS.some(([, , hex]) => hex === current) ? "" : current }, title: "직접 고르기" }, well));
  paintAccents(current);
  // 색 세기: the glass colour's amount, from as it was made (100%) down to none; 원래대로 puts it back.
  const amount = Math.round(tintAmount(settings.tintAmount) * 100);
  const amountText = h("span", { class: "tint-amount-text", id: "tint-amount-text", text: amount + "%" });
  const back = h("button", { class: "chip", id: "tint-amount-back", type: "button", text: "원래대로", hidden: amount === 100,
    onclick: () => { slider.value = "100"; show(100); change("tintAmount", 1); } });
  const show = (v) => { amountText.textContent = v + "%"; back.hidden = v === 100; };
  const slider = h("input", { class: "tint-amount", id: "tint-amount", type: "range", min: "0", max: "100", step: "5", value: String(amount), "aria-label": "글라스 색 세기",
    oninput: () => { const v = Number(slider.value); show(v); change("tintAmount", v / 100); } });
  // In parts (home: the look first, the rest one step in, the owner: "설정을 더 간편하고 좋게"); a room shows it all.
  const look = part === "all" || part === "look";
  const feel = part === "all" || part === "feel";
  return h("div", { class: "form" },
    look && h("div", { class: "row" }, h("span", { class: "label", text: "화면 밝기" }),
      segmented([["system", "기기 설정"], ["light", "밝게"], ["dark", "어둡게"]], settings.theme, (v) => change("theme", v), "themeChoice")),
    look && h("div", { class: "row" }, h("span", { class: "label" }, "글라스 색", h("span", { class: "label-note", text: " (밝게·어둡게 모두 같은 색)" })), accents),
    feel && h("div", { class: "row" }, h("span", { class: "label", text: "색 세기 (줄이면 밝게는 흰색, 어둡게는 검정이 늘어요)" }),
      h("div", { class: "tint-amount-row" }, slider, amountText, back)),
    look && aboveSize,
    look && h("div", { class: "row" }, h("span", { class: "label", text: "글자 크기" }),
      segmented(TEXT_SIZES.map(([v, name]) => [String(v), name, "text-" + String(v).replace(".", "-")]), String(settings.textScale || 1), (v) => change("textScale", Number(v)), "textSize")),
    part === "all" && toggle("set-reference", "비서 (나만 보는 메모·녹음, 내 방들 잇기)", settings.reference, (on) => change("reference", on)),
    feel && toggle("set-sounds", "효과음 (색이 섞일 때 띠리링)", settings.soundEffects !== false, (on) => change("soundEffects", on)),
    feel && toggle("set-haptics", "진동 (들 때·놓을 때 짧게)", settings.haptics !== false, (on) => change("haptics", on)),
    withColors && toggle("set-colors", "사람마다 다른 색으로 보기", settings.colors, (on) => change("colors", on)),
    withColors && toggle("set-mixing", "색 섞기", settings.mixing, (on) => change("mixing", on)));
}

/** How this view is connected, and what happened on the way. Shown on home and in a room. */
export function diagnostics(app, session) {
  const transport = session?.transport || app.transport;
  const info = transport ? transport.info() : null;
  const facts = [
    ["전송 방식", info ? info.kind : "연결 중"],
    ["저장소", info ? info.db : "-"],
    ["실시간 채널", info ? info.live : "-"],
    session && ["접속 중인 화면", String(session.peers.length)],
    session && ["아직 못 보낸 기록", String(session.pending)],
    ["마지막 오류", session?.lastError || info?.lastError || "없음"],
    ["버전", app.version],
    ["기록", app.traceText() || "없음"],
  ].filter(Boolean);
  return h("dl", { class: "diag", id: "diag" }, facts.flatMap(([k, v]) => [h("dt", { text: k }), h("dd", { text: v })]));
}

/** 배경: grainy gradients a room can take (or a photo of its own). */
export const BACKGROUNDS = [[1, "노을"], [2, "바다"], [3, "숲"], [4, "라벤더"], [5, "밤하늘"], [6, "복숭아"]];
const BG_PHOTO_CHARS = 600000; // about 450 kB of JPEG, in 15 parts

export function showRoom(app, roomId) {
  const root = app.root;
  let alive = true;
  let session = null;
  let screen = {};
  const offs = [];

  const centered = (id, title, text, action) => h("div", { class: "center field daily", id },
    h("div", { class: "bar", style: { padding: "0", marginLeft: "-0.6rem" } }, iconButton("back", "back", "홈으로", () => app.go(""))),
    h("h1", { text: title }), text && h("p", { text }), action);

  mount(root, centered("opening", "방을 여는 중이에요", null));
  const slowTimer = setTimeout(() => {
    if (alive && !app.session) mount(root, centered("opening", "방을 여는 중이에요", "아직 연결 중"));
  }, 2000);

  // A room with a password (core/lock.js) asks for it once on this device; the key it makes is kept.
  let newKey = null;
  function askPassword(base) {
    clearTimeout(slowTimer);
    return new Promise((resolve) => {
      const input = h("input", { class: "input", id: "room-password-in", type: "password", maxLength: 64, autocomplete: "current-password", "aria-label": "방 비밀번호" });
      const error = h("p", { class: "error", id: "room-password-error", role: "alert" });
      const button = h("button", { class: "btn", id: "room-password-go", type: "button", text: "들어가기", onclick: () => submit() });
      mount(root, centered("locked", "비밀번호가 있는 방이에요", "이 방을 만든 사람에게 비밀번호를 물어보세요.", formBox(() => submit(), input, error, button)));
      setTimeout(() => input.focus(), 60);
      async function submit() {
        if (button.disabled) return;
        if (!validRoomPassword(input.value)) return void (error.textContent = "비밀번호는 4자 이상이에요.");
        button.disabled = true;
        error.textContent = "";
        button.textContent = "확인하는 중…";
        try {
          const key = await roomKeyFrom(input.value, roomId);
          if (await keyOpens(base, roomId, key)) return resolve(key);
          error.textContent = "비밀번호가 달라요. 다시 확인해 주세요.";
        } catch (err) {
          console.warn(err);
          error.textContent = "확인하지 못했어요. 다시 해 주세요.";
        }
        if (!alive) return resolve(null);
        button.disabled = false;
        button.textContent = "들어가기";
      }
    });
  }

  (async () => {
    const transport = await app.transportFor(roomId);
    if (!alive) return;
    if (app.handoff && app.handoff.roomId === roomId) session = app.handoff;
    else {
      let opened = new RoomSession({ transport, roomId, store: app.store });
      let result = await opened.open();
      if (!alive) return void opened.close();
      if (result === "missing") return void mount(root, centered("missing", "방을 찾을 수 없어요", "코드나 링크를 다시 확인해 주세요."));
      // Nothing readable in it and no key here: a room with a password.
      if (!opened.room.meta("kind") && !roomEntry(app.store, roomId)?.key && await isLockedRoom(transport, roomId).catch(() => false)) {
        opened.close();
        const key = await askPassword(transport);
        if (!alive || !key) return;
        newKey = await keyText(key);
        mount(root, centered("opening", "방을 여는 중이에요", null));
        opened = new RoomSession({ transport: sealedTransport(transport, roomId, key), roomId, store: app.store });
        result = await opened.open();
        if (!alive) return void opened.close();
      }
      session = opened;
    }
    app.handoff = null;
    app.session = session;
    const entry = roomEntry(app.store, roomId);
    const known = entry?.memberId && (session.room.member(entry.memberId) || !session.room.members().length);
    if (known) enter(entry.memberId);
    else offs.push(showJoin(app, session, enter));
  })().catch((err) => {
    console.warn(err);
    app.trace("room did not open: " + (err?.code || err?.message || err));
    if (alive) mount(root, centered("failed", "방을 열지 못했어요", "연결을 확인하고 다시 해 주세요.",
      h("button", { class: "btn small", type: "button", text: "다시 열기", onclick: () => app.go("r-" + roomId) })));
  });

  function enter(memberId) {
    if (!alive) return;
    session.setMe(memberId);
    // The room's 역사: who came in when.
    session.noteVisit();
    /** A friend who made something here last, and what; null: it was me (or nobody yet). */
    const madeLast = () => {
      const work = Object.keys(session.work || {}).length ? null : session.room.lastWork();
      const by = work && work.m !== memberId ? session.room.member(work.m) : null;
      return by ? { n: by.name.slice(0, 12), c: by.color, ...(by.hex ? { h: by.hex } : {}), k: work.k } : null;
    };
    // preview: also what home shows of the room (its last line, its notes, its cards), worked out
    // when the room is left or the app goes to the background (undefined keeps the one it had).
    const remember = (preview = undefined, facts = undefined) => rememberRoom(app.store, {
      id: roomId, kind: session.room.meta("kind") || "daily-text", name: session.room.meta("name") || "방", memberId,
      people: session.room.members().map((m) => m.color), ...(newKey ? { key: newKey } : {}),
      // Who is in it with me, the one who was here last first, what a friend made last, and since when it is there.
      who: withFaces(app.store, session.room.others(memberId).map((m) => ({ n: m.name.slice(0, 12), c: m.color, ...(m.hex ? { h: m.hex } : {}), img: m.face }))),
      last: madeLast(),
      made: session.room.meta("createdAt") ?? undefined, facts,
      // The day something was last made here (what I just made is not in the room's 역사 yet).
      worked: Object.keys(session.work || {}).length ? Date.now() : session.room.lastWork()?.at,
      ...(preview !== undefined ? { preview } : {}),
    });
    remember();
    // Only while the room is still in my list ('방 나가기' takes it out, and leaving must not bring it back).
    const keepPreview = () => {
      if (!roomEntry(app.store, roomId)) return;
      const preview = previewNow();
      remember(preview, factsNow());
      // What is drawn here, painted as the room paints it, for home (ui/preview-pic.js).
      try {
        const pic = pictureNow(preview);
        if (pic !== undefined) keepPicture(app.store, roomId, pic);
      } catch (err) {
        console.warn(err);
      }
      // Its words too, for 찾기 (내용) on home.
      const words = wordsNow();
      if (words !== undefined) keepRoomWords(app.store, roomId, words);
      // And the photos hidden in its words, for 햇살's 사진.
      try {
        const photos = photosNow();
        if (photos) keepPhotos(photos);
      } catch (err) {
        console.warn(err);
      }
    };
    const hidden = () => { if (document.visibilityState === "hidden") keepPreview(); };
    document.addEventListener("visibilitychange", hidden);
    offs.push(() => {
      document.removeEventListener("visibilitychange", hidden);
      keepPreview();
    });
    session.setPresence({ m: memberId });
    // Rooms made before 15 November gave their maker the first colour (coral, a red). A room I am
    // still alone in takes my colour once (the one nearest my glass colour), so what I write and
    // record there comes in it; after that "내 색" in the room's settings is mine to choose.
    const fixed = app.store.get("colourFixed", {});
    if (!fixed[roomId]) {
      const me = session.room.member(memberId);
      const want = myPeopleColor(getSettings(app.store));
      if (me && me.color === 0 && session.room.members().length === 1 && want != null && want !== 0 && !session.transport.readOnly) {
        session.commit("room", memberOps(session.clock, memberId, { color: want }));
      }
      app.store.set("colourFixed", { ...fixed, [roomId]: true });
    }
    // 내 얼굴 goes with me into every room (chosen in home's settings or in any room's: core/face.js).
    const wearFace = () => {
      const { face } = getSettings(app.store);
      const me = session.room.member(memberId);
      if (face !== undefined && validFace(face) && me && me.face !== face && !session.transport.readOnly) session.commit("room", memberOps(session.clock, memberId, { face }));
    };
    wearFace();

    const banner = h("div", { class: "banner", id: "banner", role: "status", hidden: true });
    const body = h("div", { class: "room-body", id: "room-body" });

    const notices = { readOnly: false, unknown: session.room.unknown.length > 0 };
    const drawBanner = () => {
      notices.readOnly = !!session.transport.readOnly;
      const text = isLocal() ? "이 기기에만 있는 방이에요. 다른 기기와는 연결되지 않아요."
        : notices.readOnly ? "보기만 할 수 있어요"
        : session.transport.full ? "저장 공간이 가득 찼어요"
        : notices.unknown ? "새 버전이 있어요. 새로고침해 주세요" : "";
      banner.textContent = text;
      banner.hidden = !text;
    };

    const kind = session.room.meta("kind") || "daily-text";
    // The room's background lies behind everything (over the colour field, under its grain).
    const backdrop = h("div", { class: "room-bg", id: "room-bg", "aria-hidden": "true" });
    let bgUrl = null;
    let bgShown = null;
    const drawBackground = async () => {
      const bg = session.room.meta("bg") || null;
      const key = JSON.stringify(bg);
      const roomEl = backdrop.parentElement;
      if (!roomEl || key === bgShown) return;
      const show = (preset, url) => {
        if (bgUrl && bgUrl !== url) URL.revokeObjectURL(bgUrl);
        bgUrl = url;
        if (preset) backdrop.dataset.bg = String(preset);
        else delete backdrop.dataset.bg;
        backdrop.style.backgroundImage = url ? `url("${url}")` : "";
        roomEl.classList.toggle("has-bg", !!(preset || url));
        bgShown = key;
      };
      if (!bg) return void show(null, null);
      if (bg.p) return void show(bg.p, null);
      if (!bg.f) return;
      // A photo: once all its parts have come (each change of the files calls this again).
      const files = await session.load("files");
      const file = files.file(bg.f);
      if (!file || !alive || JSON.stringify(session.room.meta("bg") || null) !== key) return;
      const blob = new Blob([fromBase64(file.data)], { type: file.type });
      // A whiteboard lies over all of it, see-through: the photo itself is made soft once, instead of being
      // blurred again behind the board at every step it moves.
      const soft = kind === "creative-board" ? await softPhoto(blob) : null;
      if (!alive || JSON.stringify(session.room.meta("bg") || null) !== key) return;
      show(null, URL.createObjectURL(soft || blob));
    };
    offs.push(() => { if (bgUrl) URL.revokeObjectURL(bgUrl); });
    // 미니게임: an invitation from the top bar, a 3·2·1 together, a short game (ui/game.js).
    const games = mountGames(app, session);
    offs.push(() => games.close());
    // The whole page keeps from the browser's zoom while a room is open (theme.css html.in-room).
    document.documentElement.classList.add("in-room");
    offs.push(() => document.documentElement.classList.remove("in-room"));
    // 비서, with what this room can take from it; a room's ＋ 넣기 opens it too, on the tab it asks for.
    const reference = getSettings(app.store).reference ? (tab = null) => openReference(app, { insert: screen.insertText || null, insertSound: screen.insertSound || null, takes: screen.takes || null, put: screen.put || null, roomId, tab: typeof tab === "string" ? tab : null }) : null;
    // 문패: who and where, and the room's own small tools under it (ui/room-plate.js).
    const plate = roomPlate({
      app, session, memberId, games, kind,
      calls: {
        home: () => app.go(""), invite: openInvite, settings: openSettings,
        reference,
      },
    });
    const { top, drawTitle, drawPeople, drawStatus } = plate;
    offs.push(() => plate.close());
    mount(root, h("div", { class: "room field " + sideOf(kind), data: { kind } }, backdrop, plate.el, banner, body));
    drawTitle();
    drawPeople();
    drawStatus();
    plate.open();
    // Words and icons straight on the background read it and take white or black (contrast.js).
    {
      const seen = watchContrast(backdrop.parentElement, backdrop);
      offs.push(() => seen.stop());
    }
    drawBackground();

    offs.push(
      session.on("change", ({ doc }) => {
        if (doc === "files") return void drawBackground();
        if (doc !== "room") return;
        drawBackground();
        drawTitle();
        drawPeople();
        remember();
      }),
      session.on("peers", drawPeople),
      session.on("status", () => { drawStatus(); drawBanner(); }),
      session.on("sent", drawBanner),
      session.on("unknown", () => { notices.unknown = true; drawBanner(); }),
      app.events.on("settings", drawPeople),
    );
    // The kind's own screen goes into the body. A kind this version does not know says so.
    const info = kindInfo(kind);
    const made = info?.mount ? info.mount(body, app, session, { top, reference }) : unsupported(body);
    screen = typeof made === "function" ? { close: made } : made || {};
    offs.push(() => screen.close?.());
    drawBanner();
    const fresh = app.fresh === roomId;
    if (fresh) openInvite();
    app.fresh = null;
    // The first time in each kind of place: one short line about its gestures (설정 → 몸짓 has them all).
    // It waits for the invitation sheet (a new room) or any other sheet to go first.
    const hintKind = kind === "creative-song" ? "song" : kind === "daily-text" ? "text" : ["creative-draw", "creative-anim", "creative-board"].includes(kind) ? "draw" : null;
    if (hintKind) {
      let ticks = 0;
      const timer = setInterval(() => {
        ticks++;
        if (ticks > 60) return void clearInterval(timer);
        if (ticks < 2 || document.querySelector(".scrim:not(.closing)")) return;
        clearInterval(timer);
        hintOnce(app, hintKind);
      }, 600);
      offs.push(() => clearInterval(timer));
    }
  }

  const isLocal = () => !!roomEntry(app.store, roomId)?.local;

  /**
   * The room's words for 찾기 on home: what is written (the sheets read so far), the recordings'
   * names, the board's words and cards. undefined: nothing read yet (the kept words stay).
   */
  function wordsNow() {
    try {
      const kind = session.room.meta("kind") || "daily-text";
      const name = session.room.meta("name") || "";
      if (kind === "daily-text") {
        const read = session.days().filter((day) => session.isLoaded("s:" + day));
        return read.length ? [name, ...read.map((day) => session.sheet(day).text())].join("\n") : undefined;
      }
      if (kind === "creative-song") {
        if (!session.isLoaded("song")) return undefined;
        return [name, ...[...session.doc("song").sources.values()].map((src) => src.name).filter(Boolean)].join("\n");
      }
      if (kind === "creative-board") {
        if (!session.isLoaded("board")) return undefined;
        return [name, ...session.doc("board").items().map((it) => (it.kind === "note" ? it.data?.text : it.data?.name)).filter(Boolean)].join("\n");
      }
    } catch (err) {
      console.warn(err);
    }
    return undefined;
  }

  /**
   * The photos hidden in the words of the days read so far (a 일상 글 room), for 햇살's 사진 (the owner, 3
   * December: "사진도 모아 보는, 그리고 어디 텍스트에 있었는지"): each with its words, a few letters on each
   * side, who hid it and when. Only the one that comes out of its words (the newest there) is kept.
   * undefined: nothing read yet. { days, list }.
   */
  function photosNow() {
    if ((session.room.meta("kind") || "daily-text") !== "daily-text") return undefined;
    const days = session.days().filter((day) => session.isLoaded("s:" + day));
    if (!days.length) return undefined;
    const list = [];
    const flat = (t) => t.replace(/\s+/g, " ");
    for (const day of days) {
      const sheet = session.sheet(day);
      const photos = sheet.attachments().filter((a) => a.kind === "photo").map((a) => ({ a, at: sheet.spanOf(a) })).filter((x) => x.at);
      if (!photos.length) continue;
      const text = [...sheet.text()];
      photos.forEach(({ a, at }, i) => {
        if (photos.slice(i + 1).some((y) => y.at[0] <= at[1] && y.at[1] >= at[0])) return;
        const member = session.room.member(a.by);
        list.push({
          id: a.id, day, data: a.data,
          word: flat(text.slice(at[0], at[1] + 1).join("")).trim(),
          before: flat(text.slice(Math.max(0, at[0] - 12), at[0]).join("")).trimStart(),
          after: flat(text.slice(at[1] + 1, at[1] + 13).join("")).trimEnd(),
          by: a.by, who: member?.name || "", color: member?.color ?? 0, hex: member?.hex || null, at: a.at,
        });
      });
    }
    return { days, list };
  }

  /** Kept on this device: the days read now as they are, the others as kept before; small pictures made once. */
  function keepPhotos({ days, list }) {
    const before = roomPhotos(app.store).filter((p) => p.room === roomId);
    const old = new Map(before.map((p) => [p.id, p]));
    keepRoomPhotos(app.store, roomId, [...before.filter((p) => !days.includes(p.day)), ...list.map((p) => ({ ...p, thumb: old.get(p.id)?.thumb || null }))]);
    for (const p of list) {
      if (old.get(p.id)?.thumb) continue;
      thumbOf(p.data).then((thumb) => { if (thumb) setPhotoThumb(app.store, roomId, p.id, thumb); });
    }
  }

  /** Whose colour is whose in what home keeps: an index into the people's colours, or one of their own (core/preview.js). */
  const toneOf = (by) => { const m = session.room.member(by); return m?.hex || m?.color || 0; };

  /** What this room holds in numbers (core/room-facts.js), for home's 목록; undefined while it is not all read. */
  function factsNow() {
    try {
      const kind = session.room.meta("kind") || "daily-text";
      const read = (...docs) => docs.every((d) => session.isLoaded(d));
      if (kind === "daily-text") {
        const days = session.days();
        if (!read(...days.map((d) => "s:" + d))) return undefined;
        return writingFacts(days.map((day) => {
          const sheet = session.sheet(day);
          const hidden = sheet.attachments().filter((a) => sheet.spanOf(a));
          return { text: sheet.text(), photos: hidden.filter((a) => a.kind === "photo").length, sounds: hidden.filter((a) => a.kind !== "photo").length };
        }));
      }
      if (kind === "creative-song") return read("song") ? songFacts(session.doc("song")) : undefined;
      if (kind === "creative-board") return read("board", "k:board") ? boardFacts(session.doc("board"), session.doc("k:board").strokes().length) : undefined;
      if (kind === "creative-draw") {
        if (!read("draw")) return undefined;
        const layers = session.doc("draw").layers();
        return read(...layers.map((l) => inkDocOf(l.id))) ? drawFacts(layers.length, layers.reduce((n, l) => n + session.doc(inkDocOf(l.id)).strokes().length, 0)) : undefined;
      }
      if (kind === "creative-anim") return read("anim") ? animFacts(session.doc("anim").frames().length, session.doc("anim").settings().fps) : undefined;
    } catch (err) {
      console.warn(err);
    }
    return undefined;
  }

  /** What home shows of this room now; undefined keeps the one kept before (e.g. nothing read yet). */
  function previewNow() {
    try {
      const kind = session.room.meta("kind") || "daily-text";
      if (kind === "daily-text") {
        const days = session.days();
        const read = days.filter((day) => session.isLoaded("s:" + day));
        const seen = textPreview(read.map((day) => session.sheet(day).chars()), { toneOf });
        return seen || (read.length < days.length ? undefined : null);
      }
      if (kind === "creative-song") return session.isLoaded("song") ? songPreview(session.doc("song"), { toneOf }) : undefined;
      // A board's map takes in what is drawn on it too (its picture lies under the cards on home).
      if (kind === "creative-board") return session.isLoaded("board") ? boardPreview(session.doc("board"), session.isLoaded("k:board") ? boardInkBox(session.doc("k:board").strokes()) : null, { toneOf }) : undefined;
      // 그림 방: its layers as they show; 애니메이션 방: its first page over its background (the owner,
      // 21 November: "그림 모드나 애니 모드도 미리보기도 나오게").
      if (kind === "creative-draw") {
        if (!session.isLoaded("draw")) return undefined;
        const layers = session.doc("draw").layers();
        if (layers.some((l) => !session.isLoaded(inkDocOf(l.id)))) return undefined;
        return drawPreview(layers.map((l) => ({ visible: l.visible !== false, strokes: session.doc(inkDocOf(l.id)).strokes() })));
      }
      if (kind === "creative-anim") {
        if (!session.isLoaded("anim")) return undefined;
        const first = session.doc("anim").frames()[0];
        const docs = [frameDocOf("bg"), first && frameDocOf(first.id)].filter(Boolean);
        if (docs.some((d) => !session.isLoaded(d))) return undefined;
        return drawPreview(docs.map((d) => ({ visible: true, strokes: session.doc(d).strokes() })));
      }
    } catch (err) {
      console.warn(err);
    }
    return undefined;
  }

  /**
   * What is drawn here as home's picture (ui/preview-pic.js): 그림 방 its layers on its paper; 애니메이션
   * 방 its frames over the background, to play in turn; a whiteboard its drawing, placed as `preview`'s
   * map. undefined: not read yet (the picture kept before stays); null: nothing drawn.
   */
  function pictureNow(preview) {
    const kind = session.room.meta("kind") || "daily-text";
    const paperOf = (key) => (PAPERS.find(([k]) => k === key) || PAPERS[0])[1] || null;
    if (kind === "creative-draw") {
      if (!session.isLoaded("draw")) return undefined;
      const doc = session.doc("draw");
      const layers = doc.layers();
      if (layers.some((l) => !session.isLoaded(inkDocOf(l.id)))) return undefined;
      return drawingPicture(layers.map((l) => ({ ...l, strokes: session.doc(inkDocOf(l.id)).strokes() })), paperOf(doc.paper()));
    }
    if (kind === "creative-anim") {
      if (!session.isLoaded("anim")) return undefined;
      const anim = session.doc("anim");
      const frames = anim.frames();
      if ([frameDocOf("bg"), ...frames.map((f) => frameDocOf(f.id))].some((d) => !session.isLoaded(d))) return undefined;
      const bg = session.doc(frameDocOf("bg")).strokes();
      const { fps, paper } = anim.settings();
      return filmPicture(frames, fps, (id) => [{ strokes: bg }, { strokes: session.doc(frameDocOf(id)).strokes() }], paperOf(paper));
    }
    if (kind === "creative-board") {
      if (preview === undefined || !session.isLoaded("k:board")) return undefined;
      // Its photos small, as they stand on the board now (in the order home's map has them).
      const photos = (preview?.cards || []).some((c) => c[4] === "p")
        ? smallPhotos(session.doc("board").items().filter((i) => i.kind === "photo").map((i) => root.querySelector(`.card[data-id="${CSS.escape(i.id)}"] img.card-photo`))) : null;
      const ink = preview?.map ? boardInkPicture(session.doc("k:board").strokes(), preview.map, preview) : null;
      return ink || photos ? { ...(ink || { img: "", n: 1, ink: true }), ...(photos ? { photos } : {}) } : null;
    }
    return undefined;
  }

  function unsupported(body) {
    body.append(h("div", { class: "center", id: "unsupported" },
      h("h1", { text: "이 방은 새 버전에서 열려요" }),
      h("p", { text: "새로고침하면 열 수 있을 거예요." })));
    return () => {};
  }

  function copy(text, done, failed, button = null) {
    // The clipboard may refuse (it does in some frames); the text stays on screen to long-press.
    Promise.resolve().then(() => navigator.clipboard.writeText(text)).then(() => { drawCheck(button); toast(root, done); }, () => toast(root, failed));
  }

  function openInvite() {
    openSheet(root, "친구 초대", (panel, close) => {
      if (isLocal()) {
        return void panel.append(h("div", { class: "form" },
          h("p", { class: "help", id: "invite-local", text: "이 방은 이 기기에만 있어서 링크로 초대할 수 없어요." }),
          h("button", { class: "btn quiet", id: "invite-done", type: "button", text: "닫기", onclick: close })));
      }
      const link = app.linkFor(roomId);
      const name = session.room.meta("name") || "방";
      // The system share sheet exists on phones outside the trial page, which refuses it.
      const canSend = !app.shareBase() && typeof navigator.share === "function";
      const send = () => Promise.resolve().then(() => navigator.share({ title: name, text: `내 작은 우주에 초대할게요: ${name}`, url: link }))
        .catch((err) => { if (err?.name !== "AbortError") copy(link, "링크를 복사했어요", "링크를 길게 눌러 복사해 주세요"); });
      panel.append(h("div", { class: "form" },
        h("p", { class: "help", text: "이 링크를 받은 사람은 바로 이 방으로 들어와요." }),
        h("p", { class: "link-box", id: "invite-link", text: link }),
        h("div", { class: "btn-row" },
          canSend && h("button", { class: "btn", id: "send-link", type: "button", text: "보내기", onclick: send }),
          h("button", { class: canSend ? "btn quiet" : "btn", id: "copy-link", type: "button", text: "링크 복사",
            onclick: (e) => copy(link, "링크를 복사했어요", "링크를 길게 눌러 복사해 주세요", e.currentTarget) })),
        h("div", { class: "row" }, h("span", { class: "label", text: "링크 대신 홈의 '코드로 들어가기'에 넣는 방 코드" }),
          h("div", { class: "with-btn", style: { alignItems: "center" } },
            h("span", { class: "code", id: "invite-code", style: { flex: "1" }, text: roomId }),
            h("button", { class: "btn small quiet", id: "copy-invite-code", type: "button", text: "코드 복사",
              onclick: (e) => copy(roomId, "코드를 복사했어요", "코드를 길게 눌러 복사해 주세요", e.currentTarget) }))),
        roomEntry(app.store, roomId)?.key && h("p", { class: "help", id: "invite-password", text: "비밀번호가 있는 방이에요. 친구에게 주소와 함께 비밀번호도 알려 주세요." }),
        app.shareBase() && h("p", { class: "help", id: "invite-note", text: "시험판이라 Claude에서 이 페이지를 공유받은 사람만 들어올 수 있어요." }),
        h("button", { class: "btn quiet", id: "invite-done", type: "button", text: "닫기", onclick: close })));
    });
  }

  /** 배경: none, a grainy gradient, or a photo; for the whole room, and anyone may change it. */
  function backgroundSection() {
    const now = session.room.meta("bg") || null;
    const setBg = (v) => {
      session.commit("room", [{ t: "meta", id: session.clock.next(), k: "bg", v }]);
      for (const b of choices.children) {
        const on = b.id === "bg-none" ? !v : b.id === "bg-photo" ? !!v?.f : v?.p === Number(b.dataset.bg);
        b.setAttribute("aria-pressed", String(on));
      }
    };
    const input = h("input", { type: "file", accept: "image/*", id: "bg-file", class: "vh", tabindex: "-1" });
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      input.value = "";
      if (!file || !session) return;
      toast(root, "배경을 넣는 중이에요…");
      const photo = await shrinkPhoto(file, BG_PHOTO_CHARS, [1600, 1280, 1024, 800]).catch(() => null);
      if (!photo) return void toast(root, "이 사진은 읽을 수 없어요", 3200);
      // Its own kind (a see-through picture stays see-through behind the room).
      const made = fileOps(session.clock, { type: typeOfData(photo.data) || "image/jpeg", data: photo.data.slice(photo.data.indexOf(",") + 1), by: session.memberId });
      session.commit("files", made.ops);
      setBg({ f: made.id });
      toast(root, "배경을 바꿨어요");
    });
    const stopWatch = watchPickers([input], () => toast(root, "사진 고르는 창이 열리지 않았어요. Claude 앱이라면 크롬에서 같은 방을 열어 주세요.", 4200));
    offs.push(stopWatch);
    const choices = h("div", { class: "bg-choices", id: "bg-choices" },
      h("button", { class: "bg-choice none", type: "button", id: "bg-none", "aria-pressed": String(!now), text: "없음", onclick: () => setBg(null) }),
      ...BACKGROUNDS.map(([n, name]) => h("button", { class: "bg-choice", type: "button", id: "bg-" + n, data: { bg: String(n) }, "aria-label": name, title: name, "aria-pressed": String(now?.p === n), onclick: () => setBg({ p: n }) })),
      h("label", { class: "bg-choice photo", id: "bg-photo", for: "bg-file", role: "button", "aria-pressed": String(!!now?.f) }, icon("photo"), "내 사진"));
    return h("div", { class: "section" }, h("p", { class: "section-title", text: "배경" }), input, choices,
      h("p", { class: "help", text: "방 전체에 보여요. 방에 있는 누구나 바꿀 수 있어요." }));
  }

  function openSettings() {
    const me = session.me;
    if (!me) return;
    openSheet(root, "방 설정", (panel, close) => {
      const set = (fields) => session.commit("room", memberOps(session.clock, me.id, fields));
      const isOwner = session.room.meta("createdBy") === me.id;

      const roomName = inputRow("set-room", "방 이름", { maxLength: 30, value: session.room.meta("name") || "", disabled: !isOwner,
        onchange: () => { const v = roomName.input.value.trim(); if (v) session.commit("room", [{ t: "meta", id: session.clock.next(), k: "name", v }]); } });
      const myName = inputRow("set-name", "내 별명", { maxLength: 20, value: me.name,
        onchange: () => { const v = myName.input.value.trim(); if (v && v !== session.me.name) set({ name: v }); } });
      // 내 색: the palette's eight, or one of my own (roadmap 7: "직접 고르기"). My own keeps its hue; only
      // its lightness is set on each paper so my words read (personColor). Older screens show my palette colour.
      const pressSwatch = (key) => { for (const b of swatches.children) b.setAttribute("aria-pressed", String(b.dataset.color === key)); };
      const ownWell = h("input", { type: "color", id: "my-own-color", value: me.hex || memberColor(me.color, "light"), "aria-label": "내 색 직접 고르기",
        oninput: () => { set({ hex: ownWell.value.toLowerCase() }); ownSwatch.style.background = personColor({ hex: ownWell.value }, currentTheme()); pressSwatch("own"); } });
      const ownSwatch = h("label", { class: "swatch own", data: { color: "own" }, title: "직접 고르기", "aria-pressed": String(!!me.hex), style: me.hex ? { background: personColor(me, currentTheme()) } : {} }, ownWell);
      const swatches = h("div", { class: "swatches", id: "my-colors" }, ...PALETTE.map((_, i) =>
        h("button", { class: "swatch", type: "button", data: { color: String(i) }, "aria-label": "색 " + (i + 1), "aria-pressed": String(!me.hex && i === me.color),
          style: { background: memberColor(i, currentTheme()) },
          onclick: () => { set({ color: i, hex: null }); pressSwatch(String(i)); } })), ownSwatch);
      const pin = h("input", { class: "input", id: "set-pin", type: "text", inputMode: "numeric", maxLength: 5, autocomplete: "off", placeholder: me.pin ? "새 코드" : "숫자 5자리" });
      const pinError = h("p", { class: "error", id: "pin-error", role: "alert" });
      const savePin = async () => {
        const code = pin.value.trim();
        if (!validPin(code)) return void (pinError.textContent = "개인 식별 코드는 숫자 5자리예요.");
        pinError.textContent = "";
        set({ pin: await makeVerifier(code) });
        app.store.set("last", { name: session.me.name, pin: code });
        pin.value = "";
        toast(root, "개인 식별 코드를 저장했어요");
      };

      // My face: a photo or my name, with my colour round it; it opens where it is, over my name and colour.
      const editor = faceEditor({ me: () => session.me, worn: me.face, photos: photosToWear(app.store, pictureOf), say: (words) => toast(root, words, 3600),
        onWear: (img) => {
          setSetting(app.store, "face", img);
          set({ face: img });
          faceRow.querySelector(".face").replaceWith(faceOf({ ...session.me, face: img }, "", { letters: 2 }));
          toast(root, img ? "이 사진이 내 얼굴이에요" : "내 이름이 내 얼굴이에요", 1800);
        } });
      const faceBox = h("div", { class: "face-fold", hidden: true }, editor.el);
      const faceRow = h("button", { class: "settings-link settings-me", id: "my-face", type: "button", "aria-expanded": "false",
        onclick: () => { faceBox.hidden = !faceBox.hidden; faceRow.setAttribute("aria-expanded", String(!faceBox.hidden)); if (!faceBox.hidden) editor.redraw(); } },
        faceOf(me, "", { letters: 2 }), h("span", { class: "settings-link-text" }, h("span", { class: "settings-link-label", text: "내 얼굴" }), h("span", { class: "settings-link-hint", text: "사진이나 이름, 테두리는 내 색" })),
        h("span", { class: "settings-link-go", "aria-hidden": "true", text: "›" }));
      panel.append(
        faceRow, faceBox,
        h("div", { class: "form" }, isOwner && roomName.row, myName.row,
          h("div", { class: "row" }, h("span", { class: "label", text: "내 색" }), swatches),
          h("div", { class: "row" }, h("label", { for: "set-pin", text: me.pin ? "개인 식별 코드 바꾸기" : "개인 식별 코드 정하기" }),
            h("div", { class: "with-btn" }, pin, h("button", { class: "btn small", id: "save-pin", type: "button", text: "저장", onclick: savePin })),
            pinError,
            h("p", { class: "help", text: "다른 기기에서 내 이름을 고르고 이 코드를 넣으면 같은 사람으로 들어와요." }))),
        backgroundSection(close),
        h("div", { class: "section" }, h("p", { class: "section-title", text: "화면" }), displaySettings(app, { withColors: true })),
        screen.settings?.(close),
        h("div", { class: "section" }, h("p", { class: "section-title", text: "초대" }),
          h("div", { class: "form" },
            h("p", { class: "help", text: "다른 기기의 홈에서 '코드로 들어가기'에 이 코드를 넣어요." }),
            h("div", { class: "with-btn", style: { alignItems: "center" } },
              h("span", { class: "code", id: "room-code", style: { flex: "1" }, text: roomId }),
              h("button", { class: "btn small quiet", id: "copy-code", type: "button", text: "코드 복사",
                onclick: () => copy(roomId, "코드를 복사했어요", "코드를 길게 눌러 복사해 주세요") })))),
        h("div", { class: "section" }, h("p", { class: "section-title", text: "연결 진단" }), diagnostics(app, session)),
        h("div", { class: "section" },
          h("button", { class: "btn quiet", id: "leave", type: "button", text: "방 나가기", onclick: () => { close(); forgetRoom(app.store, roomId); app.go(""); } }),
          h("p", { class: "help", style: { marginTop: "0.5rem" }, text: "내 목록에서만 빠져요. 방과 글은 그대로 남아요." })));
    });
  }

  return () => {
    alive = false;
    clearTimeout(slowTimer);
    for (const off of offs) off?.();
    // A take still on its way to the room goes on to the end even when the room is left (the owner,
    // 26 November: "원본이 아직 오지 않았어요… 같이 하는 게 제일 중요한 건데"): the room's connection stays
    // until it has gone (ten minutes at most), then closes.
    const leaving = session;
    if (leaving) Promise.race([shareDone(leaving), new Promise((r) => setTimeout(r, 10 * 60 * 1000))]).finally(() => leaving.close());
    if (app.session === session) app.session = null;
  };
}
