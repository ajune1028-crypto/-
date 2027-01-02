// The frame every room shares: top bar, who is here, settings, and the way in.

import { softPhoto } from "./photo.js";
import { fromBase64 } from "../core/b64.js";
import { h, iconButton, mount, segmented, toggle, toast, formBox } from "./dom.js";
import { myOwnColor, TEXT_SIZES } from "./theme.js";
import { lookChanger, colourSwatches, tintRow } from "./look-parts.js";
import { showJoin } from "./join.js";
import { drawCheck } from "./motion.js";
import { shareDone } from "./share-take.js";
import { roomKeyFrom, keyText, validRoomPassword } from "../core/lock.js";
import { sealedTransport, isLockedRoom, keyOpens } from "../sync/sealed.js";
import { kindInfo, sideOf } from "./kinds.js";
import { openReference } from "./reference.js";
import { watchContrast } from "./contrast.js";
import { RoomSession } from "../sync/session.js";
import { getSettings, roomEntry } from "../identity.js";
import { profileOf } from "../profiles.js";
import { mountGames } from "./game.js";
import { roomKeeper } from "./room-keep.js";
import { roomPlate } from "./room-plate.js";
import { roomSettings } from "./room-settings.js";
import { hintOnce } from "./gestures.js";
import { alikeColors, beginColor } from "../core/paint.js";
import { memberOps } from "../core/room.js";

/**
 * The look and feel rows. `aboveSize` is a row of the caller's own put right above 글자 크기 (home's 방 보기,
 * the owner, 10 December: "방 보기모드그거 바꾸는거를 글자크기 위에다가").
 */
export function displaySettings(app, { part = "all", aboveSize = null } = {}) {
  const settings = getSettings(app.store);
  const change = lookChanger(app);
  // In parts (home: the look first, the rest one step in, the owner: "설정을 더 간편하고 좋게"); a room shows it all.
  const look = part === "all" || part === "look";
  const feel = part === "all" || part === "feel";
  return h("div", { class: "form" },
    look && h("div", { class: "row" }, h("span", { class: "label", text: "화면 밝기" }),
      segmented([["system", "기기 설정"], ["light", "밝게"], ["dark", "어둡게"]], settings.theme, (v) => change("theme", v), "themeChoice")),
    look && h("div", { class: "row" }, h("span", { class: "label" }, "글라스 색", h("span", { class: "label-note", text: " (밝게·어둡게 모두 같은 색)" })), colourSwatches(app, change)),
    feel && h("div", { class: "row" }, h("span", { class: "label", text: "색 세기 (줄이면 밝게는 흰색, 어둡게는 검정이 늘어요)" }),
      tintRow(app, change)),
    look && aboveSize,
    look && h("div", { class: "row" }, h("span", { class: "label", text: "글자 크기" }),
      segmented(TEXT_SIZES.map(([v, name]) => [String(v), name, "text-" + String(v).replace(".", "-")]), String(settings.textScale || 1), (v) => change("textScale", Number(v)), "textSize")),
    part === "all" && toggle("set-reference", "비서 (나만 보는 메모·녹음, 내 방들 잇기)", settings.reference, (on) => change("reference", on)),
    feel && toggle("set-sounds", "효과음 (색이 섞일 때 띠리링)", settings.soundEffects !== false, (on) => change("soundEffects", on)),
    feel && toggle("set-haptics", "진동 (들 때·놓을 때 짧게)", settings.haptics !== false, (on) => change("haptics", on)));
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

/** invite: the code of an 초대장 the address was made out with (core/room.js), or null. */
export function showRoom(app, roomId, invite = null) {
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
    else offs.push(showJoin(app, session, (id) => enter(id, Date.now()), invite));
  })().catch((err) => {
    console.warn(err);
    app.trace("room did not open: " + (err?.code || err?.message || err));
    if (alive) mount(root, centered("failed", "방을 열지 못했어요", "연결을 확인하고 다시 해 주세요.",
      h("button", { class: "btn small", type: "button", text: "다시 열기", onclick: () => app.go("r-" + roomId) })));
  });

  /** joined: when I came in for the first time, just now. */
  function enter(memberId, joined = 0) {
    if (!alive) return;
    session.setMe(memberId);
    // The room's 역사: who came in when.
    session.noteVisit();
    const { remember, keep: keepPreview } = roomKeeper(app, session, { roomId, memberId, key: newKey,
      cardPicture: (i) => root.querySelector(`.card[data-id="${CSS.escape(i.id)}"] img.card-photo`) });
    remember();
    const hidden = () => { if (document.visibilityState === "hidden") keepPreview(); };
    document.addEventListener("visibilitychange", hidden);
    offs.push(() => {
      document.removeEventListener("visibilitychange", hidden);
      keepPreview();
    });
    session.setPresence({ m: memberId });
    // The profile I wear here (src/profiles.js) goes with me: what I changed of it since comes along - its photo, its name unless
    // this room has another for me, its colour unless one was chosen here, or given because somebody here has mine.
    const wearProfile = () => {
      const me = session.room.member(memberId);
      if (!me || session.transport.readOnly) return;
      const p = profileOf(app.store, me.prof ?? "me");
      if (!p) return;
      const now = {};
      if (me.prof == null) Object.assign(now, { prof: p.id, alias: !!p.name && p.name !== me.name });
      else if (me.alias === false && p.name && p.name !== me.name) now.name = p.name;
      if (p.face !== me.face && (p.face || me.prof != null || getSettings(app.store).face !== undefined)) now.face = p.face;
      const own = myOwnColor(getSettings(app.store), p.color);
      const there = session.room.members().filter((m) => m.id !== memberId);
      // (From before that was noted: what the app itself had given - my glass colour's, or the very first one while I am alone.)
      const mine = me.own ?? (!me.hex && (me.color === myOwnColor(getSettings(app.store))?.color || (me.color === 0 && !there.length)));
      if (mine && own && (me.color !== own.color || me.hex !== own.hex) && !there.some((m) => alikeColors(m, own))) Object.assign(now, { color: own.color, hex: own.hex, own: true });
      if (Object.keys(now).length) session.commit("room", memberOps(session.clock, memberId, now));
    };
    wearProfile();
    // Two who came in at the same moment with the same colour: the one who was here first keeps it, the other takes another.
    const partColors = () => {
      const me = session.room.member(memberId);
      if (!joined || Date.now() - joined > 60000 || !me || session.transport.readOnly) return;
      const there = session.room.members().filter((m) => m.id !== memberId);
      if (!there.some((p) => alikeColors(p, me) && (p.joinedAt < me.joinedAt || (p.joinedAt === me.joinedAt && p.id < memberId)))) return;
      const { color, hex, own } = beginColor(me, there);
      session.commit("room", memberOps(session.clock, memberId, { color, hex, own }));
    };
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
    const settings = roomSettings({
      app, roomId, copy, isLocal, session: () => session, screen: () => screen, here: () => plate.here(),
      display: () => displaySettings(app), diag: () => diagnostics(app, session), wearProfile,
    });
    offs.push(() => settings.close());
    const plate = roomPlate({
      app, session, memberId, games, kind,
      calls: {
        rename: (name) => session.commit("room", [{ t: "meta", id: session.clock.next(), k: "name", v: name }]),
        home: () => app.go(""), invite: settings.invite, people: () => settings.open("people"), me: () => settings.open("me"), settings: () => settings.open(),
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
        settings.people();
        partColors();
        remember();
      }),
      session.on("peers", () => { drawPeople(); settings.people(); }),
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
    // What this room takes, for a note floating beside it (ui/note-float.js).
    const here = app.here = { roomId, takes: screen.takes || null, put: screen.put || null };
    offs.push(() => { if (app.here === here) app.here = null; });
    drawBanner();
    const fresh = app.fresh === roomId;
    if (fresh) settings.invite();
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
