// 드라이브에도 저장, while the app is open (sync/drive.js does the carrying, drive-things.js says what). A little after one is in and
// every few minutes then, when something is new; never in the way of anything. In 설정 → 내 것 it says where it stands, and
// "저장됐어요" only for what was asked for again and found.

import { h, toast } from "./dom.js";
import { driveThings } from "./drive-things.js";
import { driveMark, insideApp } from "./my-account.js";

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
      if (!force && drive.state.kind === "saved" && signs(things) === was) return;
      try {
        if (!(await drive.ready())) return void (drive.state = { kind: "press" });
        drive.state = { kind: "going", done: 0, all: things.length };
        const { missing } = await drive.save(things, (done, all) => { drive.state = { kind: "going", done, all }; });
        drive.state = missing.length ? { kind: "part", missing } : { kind: "saved" };
        if (!missing.length) was = signs(things);
      } catch (err) {
        console.warn(err);
        drive.state = { kind: { again: "press", full: "full", off: "shut" }[err.code] || "out" };
      }
    })().finally(() => { drive.busy = null; });
    return drive.busy;
  };
  const go = () => { if (!document.hidden) drive.run(); };
  isIn.then(() => app.ready).then(() => {
    // Just said yes to: at once. Else when the app has settled.
    setTimeout(go, app.driveNow ? 0 : FIRST_MS);
    setInterval(go, EVERY_MS);
  });
}

const ago = (at) => { const m = Math.floor((Date.now() - at) / 60000); return m < 1 ? "방금" : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`; };

/** Its part of 내 것: { el, paint() → how it stands }. */
export function driveBlock(app) {
  const { drive } = app;
  const el = h("div", { class: "acc-drive" });
  let said = "";
  const leave = () => {
    if (insideApp()) return void toast(app.root, "여기서는 구글이 막혀 있어요 · 오른쪽 위 메뉴에서 '다른 브라우저로 열기'를 눌러 주세요", 6000);
    location.assign(drive.leave());
  };
  const paint = () => {
    const s = drive.state;
    const { savedAt, folder } = drive.kept;
    const kind = !drive.on ? "off" : s.kind === "idle" ? (drive.fresh ? "going" : "press") : s.kind;
    const last = savedAt ? `${ago(savedAt)}에 저장했어요` : "아직 저장한 적이 없어요";
    const words = {
      off: ["구글 드라이브에도 저장", "녹음, 글, 사진이 내 드라이브의 '작은 우주' 폴더에 파일로도 들어가요. 드라이브의 다른 파일은 볼 수 없어요"],
      press: ["드라이브에 새로 저장하기", `${last} · 누르면 구글에 잠깐 다녀와서 저장돼요`],
      going: ["드라이브에 저장하고 있어요", s.all ? `${s.all}개 가운데 ${s.done}개 봤어요 · 그냥 쓰셔도 돼요` : "그냥 쓰셔도 돼요"],
      saved: ["드라이브에 저장됐어요", `드라이브에서 다시 찾아봤어요 · ${savedAt ? ago(savedAt) : "방금"}`],
      part: ["드라이브에 덜 들어갔어요", `아직: ${(s.missing || []).slice(0, 3).join(", ")}${s.missing?.length > 3 ? ` 외 ${s.missing.length - 3}개` : ""}`],
      full: ["드라이브가 꽉 찼어요", "드라이브를 비우면 이어서 저장돼요. 구글 계정에는 그대로 저장돼요"],
      shut: ["드라이브를 아직 쓸 수 없어요", "앱 주인이 구글에서 드라이브를 켜야 해요"],
      out: ["드라이브에 닿지 않아요", `${last} · 인터넷이 이어지면 다시 해요`],
    }[kind];
    const now = JSON.stringify([kind, words, folder]);
    if (now === said) return kind;
    said = now;
    const press = kind === "off" || kind === "press" ? h("button", { class: "chip", id: "drive-go", type: "button", text: kind === "off" ? "켜기" : "저장", onclick: leave })
      : kind === "saved" && folder ? h("a", { class: "chip", id: "drive-folder", href: "https://drive.google.com/drive/folders/" + folder, target: "_blank", rel: "noopener", text: "폴더 열기" })
        : ["part", "full", "out"].includes(kind) ? h("button", { class: "chip", id: "drive-again", type: "button", text: "다시", onclick: () => drive.run(true) }) : null;
    el.replaceChildren(h("div", { role: "status" }, driveMark(), h("b", { text: words[0] }), h("p", { text: words[1] }), press),
      ...(kind === "off" ? [] : [h("p", { class: "acc-small" }, h("button", { id: "drive-stop", type: "button", text: "드라이브에 그만 저장하기", onclick: () => { drive.stop(); toast(app.root, "드라이브에 그만 저장해요. 이미 들어간 파일은 그대로 있어요", 4000); } }))]));
    return kind;
  };
  return { el, paint };
}
