// Start-up: choose how ops travel, then show home or a room.

import { openStore, getSettings, roomEntry, adoptMyCode, markMyCodeShown } from "./identity.js";
import { Emitter } from "./sync/transport.js";
import { LocalTransport } from "./sync/local.js";
import { ClaudeTransport } from "./sync/claude.js";
import { FirebaseTransport, serverFrom } from "./sync/firebase.js";
import { applyTheme, applyAccent, applyTextScale, applyTintAmount, fitScale, guardZoom } from "./ui/theme.js";
import { showHome } from "./ui/home.js";
import { showRoom } from "./ui/room-shell.js";
import { showNote } from "./ui/note-room.js";
import { readRoomRoute, roomLink } from "./core/room.js";
import { BlobStore } from "./sync/blobs.js";
import { KeptRooms } from "./sync/kept-rooms.js";
import { startMyPlace } from "./sync/me-place.js";
import { placeOf, normalizeCode } from "./core/me.js";
import { showGate } from "./ui/gate.js";
import { thisDevice } from "./ui/my-account.js";
import { knowMe, homeUsed } from "./sync/know-me.js";
import { GoogleAccount, googleFrom, arriving, backTo, spaceNow, leaveSpace, goToSpace } from "./sync/google.js";
import { settleArrival } from "./sync/arrival.js";
import { nearUnsent } from "./sync/near.js";
import { openNote } from "./sync/open-note.js";
import { noteEntry } from "./notes.js";
import { Drive, driveAnswer, quietFrame } from "./sync/drive.js";
import { startDrive } from "./ui/drive-run.js";
import { startMySounds } from "./ui/my-sounds.js";
import { sealedTransport } from "./sync/sealed.js";
import { keyFromText } from "./core/lock.js";
import { offerShareIn, takeShared } from "./ui/share-in.js";
import { keepNewest } from "./ui/newest.js";
import { openReference } from "./ui/reference.js";
import { toast, flashHint, leaveNotices } from "./ui/dom.js";
import { watchKeyboard } from "./ui/keyboard.js";
import { keepLiveTakes } from "./audio/recorder.js";
import { liveTakes } from "./audio/live-take.js";
import { saveUnfinished } from "./ui/save-live.js";
import { takeWhere } from "./ui/keep-take.js";
import { keepSending } from "./ui/finish-sending.js";

export const APP_VERSION = "0.1.0";

function refusingStorage() {
  const refuse = () => {
    throw new Error("storage refused");
  };
  return { getItem: refuse, setItem: refuse, removeItem: refuse };
}

/** Inside the trial page the runtime may appear a moment after the script starts. */
async function findRuntime() {
  const framed = window.parent !== window;
  for (let i = 0; i < (framed ? 30 : 1); i++) {
    if (window.claude && typeof window.claude.use === "function") return window.claude;
    if (framed) await new Promise((r) => setTimeout(r, 50));
  }
  return null;
}

/**
 * The room server this build names (a meta tag that tools/bundle.mjs --server= writes).
 * Tests name a server on this machine with ?server=; no link can name any other.
 */
function roomServer(params, testing) {
  const asked = params.get("server");
  if (asked) return /^http:\/\/(127\.0\.0\.1|localhost):/.test(asked) ? serverFrom(asked) : null;
  if (testing) return null;
  return serverFrom(document.querySelector('meta[name="hamkke-server"]')?.content || "");
}

/** Where one signs in with a 구글 계정, named the same way (--google=, ?google= for a stand-in on this machine). */
function accountServer(params, testing) {
  const asked = params.get("google");
  if (asked) return /^http:\/\/(127\.0\.0\.1|localhost):/.test(asked) ? googleFrom(asked) : null;
  return testing ? null : googleFrom(document.querySelector('meta[name="hamkke-google"]')?.content || "");
}

async function chooseTransport(app, patience, testing, params) {
  const runtime = await findRuntime();
  // The page's own way of giving a file to keep (ui/save-file.js); null where it has none.
  app.downloads = Promise.resolve(runtime ? runtime.use("downloads") : null).catch(() => null);
  app.trace(`page ${window.parent !== window ? "framed" : "top"}, runtime ${runtime ? "found" : "absent"}`);
  if (!runtime) {
    // The public address: rooms on the server, joined by link from any browser.
    const server = roomServer(params, testing);
    if (server) {
      app.trace("server " + server.replace(/^https?:\/\//, ""));
      return { transport: new FirebaseTransport(server, { callTimeoutMs: patience, account: app.account, log: app.trace }), limited: false };
    }
    // With no server named, rooms live on this device only, and the screens say so.
    // Test devices (?dev=…) share one browser, so for them the local rooms are shared.
    return { transport: app.local(), limited: !testing };
  }
  const transport = await ClaudeTransport.connect(runtime, { callTimeoutMs: patience, kept: app.keptRooms, log: app.trace });
  return transport ? { transport, limited: false } : { transport: app.local(), limited: true };
}

export function boot(root) {
  if (quietFrame()) return;
  // Coming back from Google's own page: the address is put back as it was before anything reads it.
  let came = arriving();
  if (came) history.replaceState(null, "", came.back || backTo(location));
  const driveCame = came?.drive !== undefined ? came : null;
  if (driveCame) came = null;
  const params = new URLSearchParams(location.search);
  const dev = params.get("dev");
  const ns = params.get("ns") || "main";
  // How long one call to the shared store may take before the app stops waiting. Tests shorten it.
  const patience = Number(params.get("patience")) || 8000;
  const started = Date.now();
  const trace = [];
  let route = location.hash.replace(/^#/, "");
  let localTransport = null;
  // `dev` and `ns` exist for tests: one browser can play several devices, each run in its own space.
  // (One browser, two accounts: each has its own space here, sync/google.js.)
  const base = dev && dev !== "broken" ? `dev-${dev}:${ns}:` : "hamkke:";
  let here = base;
  try {
    here = spaceNow(localStorage, base);
  } catch {
    // no storage
  }
  const store = openStore(dev === "broken" ? refusingStorage() : undefined, here);
  const app = {
    version: APP_VERSION, root, store, events: new Emitter(),
    // Recordings kept on this device. Test devices get their own.
    // ?blobs=none plays a view whose device store never answers (the Claude app's page), for the scenarios.
    blobs: new BlobStore(dev ? `hamkke-files-${dev}-${ns}` : "hamkke-files", { off: params.get("blobs") === "none" }),
    // What this device knows of its rooms: they open with it at once (sync/kept-rooms.js).
    keptRooms: new KeptRooms(dev ? `hamkke-rooms-${dev}-${ns}` : "hamkke-rooms", { off: params.get("blobs") === "none" }),
    base, account: null, arrival: null, // the linked 구글 계정 (sync/google.js), and what came of linking it just now (sync/arrival.js)
    transport: null, limited: false, connecting: true, session: null, handoff: null, fresh: null, booted: false,
    // 나의 고유 코드 is handed over on the first open; test devices (?dev) skip it unless ?welcome=1.
    welcome: !dev || params.get("welcome") === "1",
    // 몸짓's one line the first time in each kind of place (ui/gestures.js); test devices only with ?hints=1.
    hints: !dev || params.get("hints") === "1",
    /** The published page's own address, when the build names one (the trial page). */
    shareBase: () => document.querySelector('meta[name="share-base"]')?.content || null,
    /** A room's address (invite: made out to a friend, core/room.js inviteOps). */
    linkFor: (roomId, invite = null) => roomLink(app.shareBase() || location.href, roomId, invite),
    /** Shows a screen. The address follows where the page is allowed to change it; the screen never waits for it. */
    go(hash) {
      route = hash;
      try {
        if (location.hash.replace(/^#/, "") !== hash) location.hash = hash;
      } catch {
        // Some frames keep the address out of reach.
      }
      render();
    },
    /** A short record of how this view connected, for the diagnostics sheet. */
    trace(text) {
      trace.push(((Date.now() - started) / 1000).toFixed(1) + "s " + text);
      if (trace.length > 16) trace.shift();
    },
    traceText: () => trace.join("\n"),
    /** Rooms kept on this device only: used when no shared store answers. */
    local: () => (localTransport ||= new LocalTransport({ ns })),
    transportFor: async (roomId) => {
      const shared = await app.ready;
      const entry = roomEntry(store, roomId);
      const base = entry?.local ? app.local() : shared;
      // A room with a password opens through its sealed channel, with the key this device keeps.
      if (entry?.key) {
        try {
          return sealedTransport(base, roomId, await keyFromText(entry.key));
        } catch (err) {
          console.warn(err);
        }
      }
      return base;
    },
  };
  window.__app = app;
  // At an address with accounts one comes in by 구글 계정 (ui/gate.js): known before anything is drawn.
  const google = roomServer(params, !!dev) && accountServer(params, !!dev);
  if (google) app.account = new GoogleAccount(google, store);
  if (google) app.drive = new Drive(google, store);
  if (driveCame && app.account?.who) app.arrival = { kind: app.drive.take(driveAnswer(driveCame.drive), driveCame.nonce) ? "drive" : "drive-no" };
  app.driveNow = app.arrival?.kind === "drive";
  /** In my home: signed in, or come in with its code alone (then what I change there is held, core/held.js). */
  app.byCode = () => !!app.account && !app.account.who && !!store.get("byCode", null);
  app.inside = () => !app.account || !!app.account.who || app.byCode();
  /** Out of it again. What is in my home stays in the account; this device shows the way in. */
  app.logOut = () => {
    if (app.byCode()) leaveSpace(localStorage, base);
    else {
      app.account.leave();
      app.drive.set({ token: null, till: 0 });
    }
    history.replaceState(null, "", backTo(location) + location.search);
    location.reload();
  };
  /** With 나의 고유 코드 and no account: a space of its own here, so nothing of it stays among another's. → what went wrong, or null. */
  app.enterByCode = async (code) => {
    try {
      const place = await placeOf(code);
      const there = await (await app.ready).openRoom(place);
      if (!there) return "이 코드의 집을 찾을 수 없어요. 코드를 다시 봐 주세요.";
      there.close();
      const space = openStore(localStorage, goToSpace(localStorage, "code-" + place, base));
      if (!space.get("byCode", null)) adoptMyCode(space, normalizeCode(code));
      markMyCodeShown(space);
      space.set("byCode", true);
      location.reload();
      return null;
    } catch (err) {
      console.warn(err);
      return "인터넷이 이어지지 않았어요. 다시 해 주세요.";
    }
  };
  /** Into a friend's room by its code, without an account. → what went wrong, or null. */
  app.enterRoomByCode = async (id) => {
    try {
      const there = await (await app.ready).openRoom(id);
      if (!there) return "이 코드의 방을 찾을 수 없어요. 코드를 다시 봐 주세요.";
      there.close();
      app.cameBy = "code";
      route = "r-" + id;
      location.hash = route;
      asGuest(id);
      return null;
    } catch (err) {
      console.warn(err);
      return "인터넷이 이어지지 않았어요. 다시 해 주세요.";
    }
  };
  /** The rooms a friend's link brought me to without an account; none where a home was (it is logged out of). */
  app.guestRooms = () => (store.get("meKnown", null) ? [] : (store.get("rooms", []) || []).filter((r) => r?.id && !r.local));
  /** Into one friend's room without an account. */
  const asGuest = (roomId) => {
    if (!store.get("meKnown", null)) {
      store.set("guestRoom", roomId);
      return void render();
    }
    // (Somebody's home is kept here, logged out of: a guest is not them.)
    openStore(localStorage, goToSpace(localStorage, "guest", base)).set("guestRoom", roomId);
    location.reload();
  };
  app.comingIn = !!came?.token;
  fitScale();
  // The phone's keyboard over the page: a writing room fits what is still seen (ui/keyboard.js).
  app.keyboard = watchKeyboard((kb) => app.events.emit("keyboard", kb));
  // Zoomed by the browser in a room anyway: say how back, where the finger is (the top may be off the screen).
  guardZoom({
    onZoomed: (at) => {
      if (!document.documentElement.classList.contains("in-room")) return;
      const vv = window.visualViewport;
      const near = at || (vv && vv.scale > 1 ? { x: vv.offsetLeft + vv.width / 2, y: vv.offsetTop + vv.height * 0.35 } : null);
      flashHint("화면이 커졌어요 · 두 손가락으로 오므리면 돌아와요", { at: near, long: true });
    },
  });
  applyTheme(getSettings(store).theme);
  applyAccent(getSettings(store).accent);
  applyTintAmount(getSettings(store).tintAmount);
  applyTextScale(getSettings(store).textScale);
  app.ready = chooseTransport(app, patience, !!dev, params).then(({ transport, limited }) => {
    app.transport = transport;
    app.limited = limited;
    app.connecting = false;
    return transport;
  });

  // 나의 고유 코드's place: my rooms, houses, stars and settings from every device with the code.
  // First whose screen this is: the person signed in gets their own home back on a new one (sync/know-me.js).
  app.known = app.ready.then(async (transport) => {
    if (app.limited) return "nobody";
    // (justLinked: the same page a moment ago, now in this account's own space, or one that could not be asked then.)
    const justLinked = store.get("justLinked", null);
    if (justLinked) store.set("justLinked", null);
    if (app.account && (came || justLinked) && !(await settleArrival(app, came, { base, here }))) return "nobody";
    return knowMe({ store, transport });
  }).catch(() => "unreachable");
  // My place is opened once I am in: somebody at the door has none.
  const isIn = new Promise((ok) => { app.letIn = ok; });
  if (app.inside()) app.letIn();
  app.known.finally(() => {
    app.comingIn = false;
    if (app.inside()) app.letIn();
    if (document.getElementById("gate")) render();
  });
  // (Two homes here at once are asked about at home, before the rest is known.)
  app.events.on("arrival", () => { if (document.getElementById("gate") && app.inside()) { app.comingIn = false; render(); } });
  app.known.then(function told(how) {
    app.trace("me " + how);
    if (app.arrival?.kind === "linked") {
      app.arrival = { kind: how };
      app.events.emit("arrival");
    } else if (how === "found" || how === "joined") {
      const off = app.events.on("me-status", (state) => {
        if (state.kind !== "ok") return;
        off();
        toast(app.root, how === "found" ? "다시 오셨네요. 내 집을 그대로 불러왔어요" : "이 기기의 방과 집을 내 집 하나로 모았어요. 고유 코드는 설정 맨 위에 있어요", 5000);
      });
    }
    // Out of reach just now: asked again a little later, and my place opened anew if my home is found then.
    if (how === "unreachable" && !app.askedAgain) {
      app.askedAgain = true;
      setTimeout(() => knowMe({ store, transport: app.transport }).then((later) => {
        told(later);
        if (later === "found" || later === "joined") app.me.restart();
      }), 20000);
    }
    // The browser is asked not to clear what is kept here when it runs short of room (or, in Safari, after a week away).
    if (homeUsed(store)) navigator.storage?.persist?.().then((yes) => app.trace("kept " + yes), () => {});
  });
  // (Whose board of rooms this is: a phone's or a larger screen's, however it is held: sync/me-place.js.)
  store.set("screenKind", Math.min(screen.width, screen.height) >= 600 ? "l" : "s");
  app.me = startMyPlace({ store, ready: Promise.all([app.known, isIn]).then(() => app.ready), events: app.events, isLimited: () => app.limited,
    held: app.byCode, from: thisDevice().name.slice(2), owner: () => app.account?.who || null });
  // Every take I keep goes to my place too, so it plays again anywhere I have my code (ui/my-sounds.js).
  app.mySounds = startMySounds({ app, me: app.me });
  if (app.drive) startDrive(app, isIn);
  // A take that cannot outlast this page (no device store, no place): said once, while it can still be saved.
  app.events.on("fleeting", () => toast(app.root, "이 화면은 녹음을 오래 남기지 못해요 · 비서 녹음의 '폰에 저장'으로 남겨 두세요", 6000));
  app.events.on("me-changed", ({ settings }) => {
    if (!settings?.length) return;
    const now = getSettings(store);
    if (settings.includes("theme")) applyTheme(now.theme);
    if (settings.includes("accent")) applyAccent(now.accent);
    if (settings.includes("tintAmount")) applyTintAmount(now.tintAmount);
    if (settings.includes("textScale")) applyTextScale(now.textScale);
  });

  // A take is written down as it is sung; one the app was closed on is put into 비서's 녹음 at the next start.
  keepLiveTakes((rate) => liveTakes(app).begin(rate, app.session ? takeWhere(app, app.session.roomId) : null));
  saveUnfinished(app);

  // What was put into a room and had not all gone when the app was closed goes on, wherever the app opens (ui/finish-sending.js).
  app.ready.then(() => { app.sendOn = keepSending(app); }).catch((err) => console.warn(err));

  // A note written where its place could not be reached goes there now (sync/near.js).
  app.ready.then(async () => {
    for (const id of nearUnsent(store).slice(0, 12)) {
      const note = noteEntry(store, id);
      if (!note || app.session?.roomId === id) continue;
      const { session } = await openNote(app, note);
      setTimeout(() => session.close(), 9000);
    }
  }).catch((err) => console.warn(err));

  let leave = null;
  let shown = null; // where one is: the gate, home, a room or a note
  function render() {
    const to = readRoomRoute(route);
    const note = /^n-([a-z0-9]{12})$/.exec(route);
    const outside = !app.inside() && !(to && (store.get("guestRoom", null) === to.room || app.guestRooms().some((r) => r.id === to.room)));
    const place = outside ? "gate" : note ? route : to ? "room " + to.room : "home";
    // (The last stroke before leaving a room goes now, not when the app is next looked at.)
    if (leave) setTimeout(() => app.sendOn?.(), 600);
    leave?.();
    // (The same place made anew - its address was tidied - keeps what was just said in it.)
    if (leave && place !== shown) leaveNotices(app.root);
    shown = place;
    if (outside) {
      return void (leave = showGate(app, { room: to?.room || null, onGuest: () => asGuest(to.room) }));
    }
    if (note) return void (leave = showNote(app, note[1]));
    leave = to ? showRoom(app, to.room, to.invite) : showHome(app);
  }
  window.addEventListener("hashchange", () => {
    const now = location.hash.replace(/^#/, "");
    if (now === route) return;
    route = now;
    render();
  });
  window.addEventListener("pagehide", () => leave?.());
  // Safari can still begin a text selection on a long press (a room held to go into a house turned
  // blue): anything but a field to write in, or the link and code meant to be copied, takes none.
  document.addEventListener("selectstart", (e) => {
    const el = e.target?.nodeType === 1 ? e.target : e.target?.parentElement;
    if (el?.closest?.("input, textarea, [contenteditable='true'], .link-box, .code, .my-code:not(.masked)")) return;
    e.preventDefault();
  });
  render();
  app.booted = true;
  // On a public address: the home screen and the share sheet. A sound sent from the phone's recorder
  // app ('공유' → this app) comes into 비서's 녹음, over whatever is open.
  offerShareIn();
  keepNewest(app, () => shown === "home");
  takeShared().then((files) => {
    if (files.length) openReference(app, { tab: "sounds", incoming: files });
  });
}

boot(document.getElementById("app"));
