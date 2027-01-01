// 구글 계정 on screen (the owner, 1 January: "우선 로컬로 되다가… 그계정에 저장이되는식으로… 어디서든 그걸로 들어오고"; "진짜로 그
// 구글계정에 저장이되고 나가서도 떡같고"). In 설정 → 내 것: where my things are, drawn as the way they go (this phone → 구글 계정),
// what there is of them, and one button. It says "저장됐어요" only after all of it was read back from the account and was the
// same as here (sync/really-there.js). Plain words only: no 백업, no 동기화.

import { h, icon, toast } from "./dom.js";
import { houseShape } from "./house.js";
import { getSettings } from "../identity.js";
import { leaveFor } from "../sync/google.js";
import { reallyThere } from "../sync/really-there.js";
import { thingsOf } from "../sync/me-place.js";
import { refSounds } from "../reference.js";
import { isExample } from "./my-sounds.js";
import { driveBlock } from "./drive-run.js";
import { changesSaid } from "../core/held.js";

const LOOK_AGAIN_MS = 10 * 60 * 1000;
const TRY_AGAIN_MS = 6000;

const svg = (box, inner, cls) => {
  const el = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  el.setAttribute("viewBox", box);
  el.setAttribute("aria-hidden", "true");
  if (cls) el.setAttribute("class", cls);
  el.innerHTML = inner;
  return el;
};
// Google's own mark in its own colours, as its sign-in buttons are to carry it.
const googleMark = () => svg("0 0 48 48", `<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>`, "g-mark");
// (Google's sign for Drive in its colours.)
export const driveMark = () => svg("0 0 87.3 78", '<path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da"/><path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0-1.2 4.5h27.5z" fill="#00ac47"/><path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335"/><path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d"/><path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc"/><path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00"/>', "g-mark");
const deviceMark = (phone) => svg("0 0 24 24", phone ? '<rect x="7" y="3" width="10" height="18" rx="2.6"/><path d="M11 18h2"/>' : '<rect x="3.5" y="5" width="17" height="11" rx="2"/><path d="M2.5 19.5h19"/>', "line-mark");

/** What this is, as one calls it. */
export function thisDevice(nav = navigator) {
  if (/iPad/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1)) return { name: "이 아이패드", phone: true };
  return /Android|iPhone|Mobile/.test(nav.userAgent) || matchMedia("(pointer: coarse)").matches ? { name: "이 폰", phone: true } : { name: "이 컴퓨터", phone: false };
}

/** The browser inside another app (카카오톡, 인스타그램…): Google does not let one sign in there. */
export const insideApp = (ua = navigator.userAgent) => /KAKAOTALK|Instagram|FBAN|FBAV|Line\/|NAVER\(inapp|; wv\)/i.test(ua);

export function googleButton(app, text) {
  const button = h("button", { class: "google-go", id: "google-go", type: "button", onclick: async () => {
    if (insideApp()) return void toast(app.root, "여기서는 구글이 막혀 있어요 · 오른쪽 위 메뉴에서 '다른 브라우저로 열기'를 눌러 주세요", 6000);
    button.disabled = true;
    try {
      location.assign(await leaveFor(app.account.google));
    } catch (err) {
      console.warn(err);
      button.disabled = false;
      toast(app.root, "이 화면에서는 구글로 갈 수 없어요 · 크롬에서 열어 주세요", 5000);
    }
  } }, googleMark(), h("span", { text }));
  return button;
}

// ---- is it truly there ------------------------------------------------------------------------------

const mark = (app) => JSON.stringify([...thingsOf(app.store)].map(([k, v]) => [k, v?.at])) + refSounds(app.store).length;

/** Reads it all back, when it is time to: something changed since, or a while has gone by. */
function look(app) {
  const seen = (app.seenThere ||= { kind: "looking", at: 0, mark: "", missing: null });
  if (seen.busy || Date.now() < (seen.next || 0)) return seen;
  const now = mark(app);
  if (seen.kind === "ok" && seen.mark === now && Date.now() - seen.at < LOOK_AGAIN_MS) return seen;
  const sounds = refSounds(app.store).filter((s) => s.blob && !isExample(s)).map((s) => ({ key: s.blob, name: s.name }));
  seen.busy = reallyThere({ store: app.store, transport: app.transport, sounds }).then(async ({ ok, missing }) => {
    Object.assign(seen, { kind: ok ? "ok" : "missing", at: Date.now(), mark: now, missing, next: ok ? 0 : Date.now() + TRY_AGAIN_MS });
    // What was not there goes once more, by the ways it always goes.
    if (!ok) await Promise.all([app.me?.syncNow?.(), app.mySounds?.sweep?.()]);
  }, (err) => {
    console.warn(err);
    Object.assign(seen, { kind: app.account?.lost ? "lost" : "out", next: Date.now() + TRY_AGAIN_MS });
  }).finally(() => { seen.busy = null; });
  return seen;
}

/** For 설정: "all" only when it was read back whole. own: what this device itself knows (going, looking…). */
export function accountKind(app, own) {
  if (own !== "all") return own;
  const seen = look(app);
  return seen.kind === "ok" ? "all" : seen.kind === "missing" ? "going" : "looking";
}

const ago = (at) => { const m = Math.floor((Date.now() - at) / 60000); return m < 1 ? "방금" : `${m}분 전`; };

/** 로그아웃: at once when all of it is in the account; else what has not gone yet is said first. */
function leaving(app, safety, ask) {
  if (!app.account.who || safety.kind === "all") return void app.logOut();
  ask.replaceChildren(
    h("p", { text: "아직 구글 계정에 다 저장되지 않았어요. 지금 나가도 이 기기에는 남아 있고, 같은 계정으로 다시 들어오면 이어서 저장돼요." }),
    h("div", { class: "acc-two" },
      h("button", { class: "btn", id: "leave-wait", type: "button", text: "기다리기", onclick: () => { ask.hidden = true; } }),
      h("button", { class: "btn quiet", id: "leave-now", type: "button", text: "그래도 로그아웃", onclick: () => app.logOut() })));
  ask.hidden = false;
}

/** The page: safety() is what 설정 counts (ui/my-things.js), more() the connection's own facts. */
export function accountBlock(app, { safety, more }) {
  const el = h("div", { class: "my-account" });
  const device = thisDevice();
  const head = h("div", { class: "acc-head", role: "status" });
  const way = h("div", { class: "acc-way" });
  const counts = h("div", { class: "acc-counts" });
  const foot = h("div", { class: "acc-foot" });
  const leaveAsk = h("div", { class: "acc-ask", hidden: true });
  const drive = app.drive && app.account.who ? driveBlock(app) : null;
  el.append(...[head, way, counts, drive?.el, foot, more()].filter(Boolean));
  let said = "";
  const paint = () => {
    const s = safety();
    const linked = !!app.account.who;
    const seen = app.seenThere || {};
    const lost = linked && app.account.lost;
    const names = seen.kind === "missing" && s.own === "all" ? [...seen.missing.rooms, ...seen.missing.sounds] : [];
    const offline = linked && (seen.kind === "out" || navigator.onLine === false);
    const asked = linked && !lost && app.me?.waiting().length > 0;
    const state = lost ? "lost" : !linked ? "alone" : asked ? "asked" : s.kind === "all" ? "saved" : offline ? "out" : "going";
    const words = {
      alone: ["고유 코드로 들어와 있어요", "여기서 바꾼 것은 집 주인이 구글 계정으로 들어왔을 때 물어보고 저장돼요"],
      asked: ["저장할지 정해 주세요", "누가 나의 고유 코드로 들어와서 바꾼 것이 있어요"],
      saved: ["구글 계정에 저장됐어요", `계정에서 다시 꺼내 똑같은지 맞춰 봤어요 · ${ago(seen.at)}`],
      going: ["구글 계정에 저장하고 있어요", names.length ? `아직 가는 중: ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` 외 ${names.length - 3}개` : ""}` : s.waiting ? `${s.waiting}개 남았어요 · 그냥 쓰셔도 돼요` : "똑같이 들어갔는지 맞춰 보는 중이에요"],
      out: [`${device.name}에는 저장됐어요`, "인터넷이 이어지면 구글 계정에도 저절로 저장돼요"],
      lost: ["구글 계정에 다시 들어와 주세요", `그동안 쓴 것은 ${device.name}에 그대로 있어요`],
    }[state];
    const at = drive?.paint() || null;
    const now = JSON.stringify([state, words, s.rooms, s.sounds, s.notes, at]);
    if (now === said) return;
    said = now;
    el.dataset.state = state;
    el.dataset.drive = at || "";
    head.replaceChildren(h("h3", { text: words[0] }), h("p", { text: words[1] }));
    way.replaceChildren(
      h("div", { class: "acc-stop on" }, h("i", null, deviceMark(device.phone)), h("b", { text: device.name })),
      h("span", { class: "acc-road", "aria-hidden": "true" }),
      h("div", { class: "acc-stop" + (state === "saved" ? " on" : "") }, h("i", null, googleMark()), h("b", { text: "구글 계정" })),
      ...(at && at !== "off" ? [h("span", { class: "acc-road", "aria-hidden": "true" }), h("div", { class: "acc-stop" + (at === "saved" ? " on" : "") }, h("i", null, driveMark()), h("b", { text: "드라이브" }))] : []));
    counts.replaceChildren(...[["방", s.rooms], ["녹음", s.sounds], ["노트", s.notes]].map(([name, n]) => h("span", null, name, h("b", { text: String(n) }))));
    const out = h("button", { class: "btn quiet", id: "google-leave", type: "button", text: linked ? "로그아웃" : "나가기", onclick: () => leaving(app, s, leaveAsk) });
    foot.replaceChildren(...(linked && !lost
      ? [asked && h("button", { class: "btn", id: "google-asked", type: "button", text: "무엇을 바꿨는지 보기", onclick: () => app.events.emit("me-ask") }),
        h("div", { class: "acc-two" }, googleButton(app, "계정 바꾸기"), out), leaveAsk].filter(Boolean)
      : [googleButton(app, lost ? "구글 계정으로 다시 들어가기" : "구글 계정으로 들어가기"), out, leaveAsk]));
  };
  paint();
  const watch = setInterval(() => {
    if (el.isConnected) paint();
    else if (said) clearInterval(watch);
  }, 700);
  return el;
}

// ---- what somebody changed with my code alone ------------------------------------------------------

const when = (at) => { const d = new Date(at); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`; };

/** "변경사항을 찐저장할까요?" (the owner, 2 January). Shut without a word it is asked again the next time the app opens. */
export function openWaiting(app, sheet, { onChange = () => {} } = {}) {
  const waiting = app.me.waiting();
  const said = changesSaid(waiting, app.store);
  app.askedOf = waiting.at(-1)?.id;
  // (Nothing one would see is different: it is not worth a question.)
  if (!said.length) return void (waiting.length && app.me.judge(true).catch((err) => console.warn(err)));
  const last = waiting.reduce((a, b) => (b.at > a.at ? b : a));
  sheet("진짜 저장할까요?", (panel, close) => {
    const say = async (yes) => {
      for (const b of panel.querySelectorAll("button")) b.disabled = true;
      try {
        await app.me.judge(yes);
        close();
        onChange();
        toast(app.root, yes ? "저장했어요" : "원래대로 두었어요", 3500);
      } catch (err) {
        console.warn(err);
        for (const b of panel.querySelectorAll("button")) b.disabled = false;
        toast(app.root, "인터넷이 이어지지 않았어요. 다시 해 주세요", 4000);
      }
    };
    // What they changed is gone then: asked once more (the owner, 2 January: "원래대로 둔다고 하면 한번 더 물어라… 그게 사라지는거니까").
    const ask = h("div", { class: "acc-ask", id: "held-sure", hidden: true },
      h("p", { text: "이 사람이 바꾼 것이 사라져요. 다시 되돌릴 수 없어요. 정말 원래대로 둘까요?" }),
      h("div", { class: "acc-two" },
        h("button", { class: "btn quiet", id: "held-no", type: "button", text: "아니요", onclick: () => { ask.hidden = true; } }),
        h("button", { class: "btn", id: "held-yes", type: "button", text: "네, 원래대로", onclick: () => say(false) })));
    panel.append(h("div", { class: "my-account held" },
      h("p", { text: `누가 나의 고유 코드로 들어와서 바꿨어요 · ${when(last.at)}${last.from ? ", " + last.from + "에서" : ""}` }),
      h("ul", { class: "held-list" }, said.slice(0, 12).map((text) => h("li", { text })), said.length > 12 && h("li", { text: `외 ${said.length - 12}개` })),
      h("button", { class: "btn", id: "held-keep", type: "button", text: "저장하기", onclick: () => say(true) }),
      h("button", { class: "btn quiet", id: "held-back", type: "button", text: "원래대로 두기", onclick: () => { ask.hidden = !ask.hidden; } }), ask));
  });
}

// ---- back from Google ------------------------------------------------------------------------------

const house = (app) => {
  const c = getSettings(app.store).accent;
  return houseShape({ color: c && c !== "clear" ? c : c === "clear" ? "#3a3d46" : "#2466dc", icon: "home" });
};
const countsOf = (app) => [["방", (app.store.get("rooms", []) || []).length], ["녹음", refSounds(app.store).filter((s) => !isExample(s)).length], ["노트", (app.store.get("notes", []) || []).length]]
  .filter(([, n]) => n).map(([name, n]) => `${name} ${n}`).join(" · ");

/** What came of it, in a window of home. `sheet(title, build)` as home opens one. */
export function openArrival(app, sheet, { page, onChange = () => {} } = {}) {
  const arrival = app.arrival;
  app.arrival = null;
  if (!arrival) return;
  if (arrival.kind === "no") {
    const why = arrival.why === "access_denied" ? "구글로 들어가지 않았어요" : arrival.why === "network" ? "인터넷이 끊겨서 들어가지 못했어요" : "구글 계정으로 들어가지 못했어요. 다시 해 주세요";
    return void toast(app.root, why, 4500);
  }
  if (arrival.kind === "ask") {
    const device = thisDevice();
    return void sheet("구글 계정", (panel, close, onClose) => {
      let picked = null;
      onClose?.(() => arrival.answer(picked));
      const pick = (v) => { picked = v; close(); };
      panel.append(h("div", { class: "my-account arrival" },
        house(app),
        h("h3", { text: "내 집을 찾았어요" }),
        // (Without a home here before, what there is are the friends' rooms one came into: "내 방에도 하기".)
        h("p", { text: app.guestRooms().length ? `${device.name}에서 들어갔던 방이 있어요: ${app.guestRooms().slice(0, 3).map((r) => r.name || "이름 없는 방").join(", ")}${app.guestRooms().length > 3 ? ` 외 ${app.guestRooms().length - 3}개` : ""}` : `그런데 ${device.name}에도 만든 것이 있어요 (${countsOf(app)})` }),
        h("button", { class: "btn", id: "arrive-together", type: "button", text: app.guestRooms().length ? "내 집에도 넣기" : "내가 만든 거예요 · 내 집에 같이 넣기", onclick: () => pick("together") }),
        h("button", { class: "btn quiet", id: "arrive-apart", type: "button", text: app.guestRooms().length ? "넣지 않기" : "다른 사람 거예요 · 따로 두기", onclick: () => pick("apart") })));
    });
  }
  if (arrival.kind === "found" || arrival.kind === "joined") {
    return void sheet("구글 계정", (panel, close) => {
      const count = h("p", { id: "arrive-count", text: "내 집을 가져오고 있어요" });
      const go = h("button", { class: "btn", id: "arrive-go", type: "button", text: "내 집으로 들어가기", disabled: true, onclick: () => { close(); onChange(); } });
      const ready = (state) => {
        if (state?.kind !== "ok") return;
        off();
        // (비서's recordings are told a moment after the rooms.)
        const tell = () => { count.textContent = countsOf(app) || "아직 비어 있어요"; };
        tell();
        const more = setInterval(() => (count.isConnected ? tell() : clearInterval(more)), 300);
        go.disabled = false;
      };
      const off = app.events.on("me-status", ready);
      ready(app.me?.status());
      panel.append(h("div", { class: "my-account arrival" }, house(app), h("h3", { text: arrival.kind === "found" ? "내 집을 찾았어요" : "내 집 하나로 모았어요" }), count, go));
    });
  }
  // Linked for the first time, or the same as before: where it is kept, going there before one's eyes.
  if (arrival.kind === "drive-no") return void toast(app.root, "드라이브에 저장하는 것을 켜지 않았어요", 4000);
  if (arrival.kind === "same" || arrival.kind === "drive") return void sheet("내 것", (panel) => panel.append(page()));
  toast(app.root, "연결됐어요. 인터넷이 이어지면 구글 계정에도 저장돼요", 4500);
}
