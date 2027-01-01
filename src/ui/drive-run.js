// 드라이브에도 저장, while the app is open (sync/drive.js does the carrying, drive-things.js says what). A little after one is in and
// every few minutes then, when something is new; never in the way of anything. In 설정 → 내 것 it says where it stands, and
// "저장됐어요" only for what was asked for again and found.

import { h, icon, toast, toggle } from "./dom.js";
import { driveThings, chosen, choose, choices } from "./drive-things.js";
import { driveMark, insideApp } from "./google-marks.js";

const FIRST_MS = 15000;
const EVERY_MS = 5 * 60 * 1000;

export function startDrive(app, isIn) {
  const { drive } = app;
  let was = ""; // what there was the last time all of it went
  const signs = (things) => JSON.stringify(things.map((t) => [t.key, t.at]));
  drive.run = (force = false) => {
    drive.busy ||= (async () => {
      if (!drive.on || !app.account.who || app.limited) return;
      const things = driveThings(app);
      if (!things.length) return void (drive.state = { kind: "idle" });
      if (!force && ["saved", "part"].includes(drive.state.kind) && signs(things) === was) return;
      try {
        if (!(await drive.ready())) return void (drive.state = { kind: "press" });
        drive.state = { kind: "going", done: 0, all: things.length };
        const { missing } = await drive.save(things, (done, all) => { drive.state = { kind: "going", done, all }; });
        drive.state = missing.length ? { kind: "part", missing } : { kind: "saved" };
        was = signs(things);
      } catch (err) {
        console.warn(err);
        drive.state = { kind: { again: "press", full: "full", off: "shut" }[err.code] || "out" };
      }
    })().finally(() => { drive.busy = null; });
    return drive.busy;
  };
  // Chosen otherwise: soon, once one has done choosing; what is under way is let finish first.
  let soon = 0;
  drive.soon = () => {
    clearTimeout(soon);
    if (!drive.busy) drive.state = { kind: "idle" };
    soon = setTimeout(async () => { await drive.busy; drive.run(); }, 1200);
  };
  const go = () => { if (!document.hidden) drive.run(); };
  isIn.then(() => app.ready).then(() => {
    // Back in the room it was turned on from: a word there, and home has nothing left to tell.
    if (/^drive/.test(app.arrival?.kind || "") && location.hash.length > 1) {
      toast(app.root, app.driveNow ? "이제 이 방을 구글 드라이브에도 저장해요" : "드라이브에 저장하는 것을 켜지 않았어요", 4000);
      app.arrival = null;
    }
    // Just said yes to: at once. Else when the app has settled.
    setTimeout(go, app.driveNow ? 0 : FIRST_MS);
    setInterval(go, EVERY_MS);
  });
}

const ago = (at) => { const m = Math.floor((Date.now() - at) / 60000); return m < 1 ? "방금" : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`; };

/** Off to Google's page to allow it. */
function leaveFor(app) {
  if (insideApp()) return void toast(app.root, "여기서는 구글이 막혀 있어요 · 오른쪽 위 메뉴에서 '다른 브라우저로 열기'를 눌러 주세요", 6000);
  location.assign(app.drive.leave());
}

/** In a room's own settings (the owner, 2 January: "원하는 방마다"): this room too, yes or no; null where there is no Drive for it. */
export function driveRow(app, roomId) {
  const key = "r:" + roomId;
  if (!app.drive || !app.account?.who || !choices(app).some((c) => c.key === key)) return null;
  const { drive } = app;
  return h("div", { class: "section" },
    toggle("room-drive", "구글 드라이브에도 저장", drive.on && chosen(app.store).has(key), (on) => {
      choose(app.store, [key], on);
      if (on && !drive.on) return void leaveFor(app);
      drive.soon();
      toast(app.root, on ? "이 방을 드라이브에도 저장해요" : "이제 이 방은 드라이브에 저장하지 않아요. 들어간 파일은 그대로 있어요", 3500);
    }),
    h("p", { class: "help", text: "드라이브의 '작은 우주' 폴더 안에 이 방 이름의 폴더가 생겨요. 글, 사진, 녹음, 그림이 파일로 들어가요." }));
}

/** Its part of 내 것: { el, paint() → how it stands }. */
export function driveBlock(app) {
  const { drive } = app;
  const el = h("div", { class: "acc-drive" });
  let said = "";
  const now = h("div", { class: "acc-drive-now", role: "status" });
  const foot = h("p", { class: "acc-small" }, h("button", { id: "drive-stop", type: "button", text: "드라이브에 그만 저장하기", onclick: () => { drive.stop(); toast(app.root, "드라이브에 그만 저장해요. 이미 들어간 파일은 그대로 있어요", 4000); } }));
  // What goes in: closed it says how many, open every room there is to touch.
  let open = null; // null: open of itself while nothing is chosen
  const count = h("b", {});
  const fold = h("button", { class: "drive-fold", id: "drive-fold", type: "button", "aria-controls": "drive-choices", onclick: () => { open = list.hidden; pickPaint(); } }, h("span", { text: "넣을 방 고르기" }), count, icon("back"));
  const list = h("div", { class: "drive-choices", id: "drive-choices" });
  const pick = h("div", { class: "drive-pick" }, fold, list);
  const pickPaint = () => {
    const on = chosen(app.store);
    const all = choices(app);
    const n = all.filter((c) => on.has(c.key)).length;
    open ??= !n;
    count.textContent = n ? `${n}개` : "";
    fold.setAttribute("aria-expanded", String(open));
    list.hidden = !open;
    const set = (keys, yes) => { choose(app.store, keys, yes); drive.soon(); paint(); };
    const had = new Map([...list.querySelectorAll("[data-pick]")].map((el) => [el.dataset.pick, el]));
    if (had.size !== all.length || !all.every((c) => had.has(c.key))) {
      list.replaceChildren(...all.map((c) => h("button", { class: "chip", type: "button", data: { pick: c.key }, onclick: (e) => set([c.key], e.currentTarget.getAttribute("aria-pressed") !== "true") }, icon("check"), h("span", { text: c.name }))),
        h("button", { class: "drive-all", id: "drive-all", type: "button", onclick: () => set(choices(app).map((c) => c.key), choices(app).some((c) => !chosen(app.store).has(c.key))) }),
        ...((app.store.get("rooms", []) || []).some((r) => r.key) ? [h("p", { text: "비밀번호가 있는 방은 여기 없어요. 드라이브에 넣으면 비밀번호 없이 열려서요." })] : []));
    }
    for (const el of list.querySelectorAll("[data-pick]")) el.setAttribute("aria-pressed", String(on.has(el.dataset.pick)));
    list.querySelector("#drive-all").textContent = n === all.length ? "모두 빼기" : "모두 고르기";
    return n;
  };
  const paint = () => {
    const s = drive.state;
    const { savedAt, folder } = drive.kept;
    const on = drive.on;
    pick.hidden = foot.hidden = !on;
    if (!on) open = null;
    const kind = !on ? "off" : !pickPaint() ? "pick" : s.kind === "idle" ? (drive.fresh ? "going" : "press") : s.kind;
    const last = savedAt ? `${ago(savedAt)}에 저장했어요` : "아직 저장한 적이 없어요";
    const words = {
      off: ["구글 드라이브에도 저장", "고른 방만 내 드라이브의 '작은 우주' 폴더에 파일로도 들어가요. 드라이브의 다른 파일은 볼 수 없어요"],
      pick: ["드라이브에 넣을 방을 골라 주세요", "방마다 그 이름의 폴더가 생기고, 글·사진·녹음·그림이 파일로 들어가요"],
      press: ["드라이브에 새로 저장하기", `${last} · 누르면 구글에 잠깐 다녀와서 저장돼요`],
      going: ["드라이브에 저장하고 있어요", s.all ? `${s.all}개 가운데 ${s.done}개 했어요 · 그냥 쓰셔도 돼요` : "그냥 쓰셔도 돼요"],
      saved: ["드라이브에 저장됐어요", `드라이브에서 다시 찾아봤어요 · ${savedAt ? ago(savedAt) : "방금"}`],
      part: ["드라이브에 덜 들어갔어요", `아직: ${(s.missing || []).slice(0, 3).join(", ")}${s.missing?.length > 3 ? ` 외 ${s.missing.length - 3}개` : ""}`],
      full: ["드라이브가 꽉 찼어요", "드라이브를 비우면 이어서 저장돼요. 구글 계정에는 그대로 저장돼요"],
      shut: ["드라이브를 아직 쓸 수 없어요", "앱 주인이 구글에서 드라이브를 켜야 해요"],
      out: ["드라이브에 닿지 않아요", `${last} · 인터넷이 이어지면 다시 해요`],
    }[kind];
    const all = JSON.stringify([kind, words, folder]);
    if (all === said) return kind;
    said = all;
    const press = kind === "off" || kind === "press" ? h("button", { class: "chip", id: "drive-go", type: "button", text: kind === "off" ? "켜기" : "저장", onclick: () => leaveFor(app) })
      : kind === "saved" && folder ? h("a", { class: "chip", id: "drive-folder", href: "https://drive.google.com/drive/folders/" + folder, target: "_blank", rel: "noopener", text: "폴더 열기" })
        : ["part", "full", "out"].includes(kind) ? h("button", { class: "chip", id: "drive-again", type: "button", text: "다시", onclick: () => drive.run(true) }) : null;
    now.replaceChildren(driveMark(), h("b", { text: words[0] }), h("p", { text: words[1] }), ...(press ? [press] : []));
    return kind;
  };
  el.append(now, pick, foot);
  return { el, paint };
}
