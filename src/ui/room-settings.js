// 방 설정: what belongs to this room, all of it named on the first page. The owner, 25 December: "제목에 나오는 거는 현재 누가 하고 있나
// 보는 거라서 제목 그 칸에는 지금 있는 사람을 표시해 주고, 전체 누가 이 방에 왔었고 누가 초대가 되어 있나는 방 설정에 들어가서 할 수 있게끔"; on 5
// December: "맨 위에 있는 설정과, 방 안에 있는 설정은 방 설정이니 그렇게 나눠 만들어 줘".
//
// A room is a house: who is in it now, whom one has asked in (초대장) and who has been (방명록) stand together under 사람. Then me as I
// am here, the room itself, what only this kind of room has; what is the app's in every room (화면) is one step in, and says so.

import { h, icon, inputRow, mount, openSheet, toast } from "./dom.js";
import { settingsPages } from "./settings-pages.js";
import { colorChoice } from "./my-color.js";
import { faceOf } from "./face.js";
import { driveRow } from "./drive-run.js";
import { storyView } from "./room-story.js";
import { newProfile, profileEditor, profileRow } from "./profile-picker.js";
import { profileOf } from "../profiles.js";
import { josa, particle } from "../core/josa.js";
import { watchPickers } from "./picker-watch.js";
import { shrinkPhoto, typeOfData } from "./photo.js";
import { myOwnColor } from "./theme.js";
import { getSettings, forgetRoom, roomEntry } from "../identity.js";
import { alikeColors, beginColor } from "../core/paint.js";
import { fileOps } from "../core/files.js";
import { hostOps, inviteOps, inviteDoneOps, makeVerifier, memberOps, validPin } from "../core/room.js";
import { sayWhen } from "../core/time.js";

/** 배경: grainy gradients a room can take (or a photo of its own). */
export const BACKGROUNDS = [[1, "노을"], [2, "바다"], [3, "숲"], [4, "라벤더"], [5, "밤하늘"], [6, "복숭아"]];
const BG_PHOTO_CHARS = 600000; // about 450 kB of JPEG, in 15 parts

/**
 * session(), screen() (the room's own screen: settings(close), settingsName, settingsHint); here(): who is in it now, me too:
 * [{ member, doing }]; copy(text, said, hint, button); isLocal(); display(): the app's own look; diag(): how it is connected;
 * wearProfile(): my profile's changes brought into this room. Returns { open(page), invite(), people() (who is here has changed), close() }.
 */
export function roomSettings({ app, roomId, session, screen, here, copy, isLocal, display, diag, wearProfile }) {
  const { root } = app;
  const offs = [];
  const mine = () => session().me;
  const others = () => session().room.members().filter((m) => m.id !== mine()?.id);
  let redrawPeople = null; // while 사람 is in sight

  // ---- 친구 부르기 ----
  function inviteView(close, { done = true } = {}) {
    if (isLocal()) {
      return h("div", { class: "form" },
        h("p", { class: "help", id: "invite-local", text: "이 방은 이 기기에만 있어서 링크로 초대할 수 없어요." }),
        done && h("button", { class: "btn quiet", id: "invite-done", type: "button", text: "닫기", onclick: close }));
    }
    // Made out to a friend by name, the address is their 초대장: it stands under 사람 until they come, and greets them by it.
    const to = h("input", { class: "input", id: "invite-name", type: "text", maxLength: 20, autocomplete: "off", placeholder: "안 적어도 돼요", oninput: () => { box.textContent = link(false); } });
    const made = new Map(session().room.invites().filter((i) => !i.came).map((i) => [i.name, i.code]));
    const link = (write) => {
      const name = to.value.trim();
      if (name && write && !made.has(name)) {
        const { code, ops } = inviteOps(session().clock, { name, by: mine().id, now: Date.now() });
        session().commit("room", ops);
        made.set(name, code);
        redrawPeople?.();
      }
      return app.linkFor(roomId, name ? made.get(name) || null : null);
    };
    const box = h("p", { class: "link-box", id: "invite-link", text: app.linkFor(roomId) });
    const title = () => session().room.meta("name") || "방";
    const give = () => { const url = link(true); box.textContent = url; return url; };
    // The system share sheet exists on phones outside the trial page, which refuses it.
    const canSend = !app.shareBase() && typeof navigator.share === "function";
    const send = () => { const url = give(); return Promise.resolve().then(() => navigator.share({ title: title(), text: `내 작은 우주에 초대할게요: ${title()}`, url }))
      .catch((err) => { if (err?.name !== "AbortError") copy(url, "링크를 복사했어요", "링크를 길게 눌러 복사해 주세요"); }); };
    return h("div", { class: "form" },
      h("p", { class: "help", text: "이 링크를 받은 사람은 바로 이 방으로 들어와요." }),
      h("div", { class: "row" }, h("label", { for: "invite-name", text: "누구를 부르나요?" }), to),
      box,
      h("div", { class: "btn-row" },
        canSend && h("button", { class: "btn", id: "send-link", type: "button", text: "보내기", onclick: send }),
        h("button", { class: canSend ? "btn quiet" : "btn", id: "copy-link", type: "button", text: "링크 복사",
          onclick: (e) => copy(give(), "링크를 복사했어요", "링크를 길게 눌러 복사해 주세요", e.currentTarget) })),
      h("div", { class: "row" }, h("span", { class: "label", text: "링크 대신 홈의 '코드로 들어가기'에 넣는 방 코드" }),
        h("div", { class: "with-btn", style: { alignItems: "center" } },
          h("span", { class: "code", id: "invite-code", style: { flex: "1" }, text: roomId }),
          h("button", { class: "btn small quiet", id: "copy-invite-code", type: "button", text: "코드 복사",
            onclick: (e) => copy(roomId, "코드를 복사했어요", "코드를 길게 눌러 복사해 주세요", e.currentTarget) }))),
      roomEntry(app.store, roomId)?.key && h("p", { class: "help", id: "invite-password", text: "비밀번호가 있는 방이에요. 친구에게 주소와 함께 비밀번호도 알려 주세요." }),
      app.shareBase() && h("p", { class: "help", id: "invite-note", text: "시험판이라 Claude에서 이 페이지를 공유받은 사람만 들어올 수 있어요." }),
      done && h("button", { class: "btn quiet", id: "invite-done", type: "button", text: "닫기", onclick: close }));
  }
  /** Only that, from the title's empty seat. */
  const invite = () => openSheet(root, "친구 부르기", (panel, close) => { panel.append(inviteView(close)); });

  // ---- 사람 ----
  const person = (m, said, cls = "") => h("li", { class: "room-person" + (cls ? " " + cls : ""), data: { member: m.id } }, faceOf(m, "", { host: m.id === session().room.host() }),
    h("span", { class: "person-name" }, h("b", { text: m.name }), m.id === mine()?.id && h("i", { text: "나" }), m.id === session().room.host() && h("i", { class: "is-host", text: "방장" })), h("span", { class: "person-said", text: said }));
  function peopleView(toInvite) {
    const now = h("ul", { class: "room-persons", id: "people-now" });
    const asked = h("div", { class: "section", id: "people-asked" });
    const host = h("div", { class: "section host", id: "people-host" });
    // 방장: who it is, what only they do, and (theirs alone) handing it on, asked about first.
    let giving = null; // null, "who", or the member it would go to
    const paintHost = () => {
      const { room } = session();
      const id = room.host();
      const ours = id === mine()?.id;
      const others = room.others(mine()?.id);
      if (!ours || (giving && giving !== "who" && !room.member(giving.id))) giving = null;
      const step = (to) => { giving = to; paintHost(); };
      mount(host, h("p", { class: "section-title", text: "방장" }),
        h("p", { class: "help", text: `${ours ? "내가" : josa(room.member(id)?.name || "방을 만든 사람", "이", "가")} 방장이에요. 방장은 방 이름을 바꾸고, 다른 사람이 잠근 것도 풀 수 있어요.` }),
        ours && others.length > 0 && !giving && h("button", { class: "btn quiet", id: "host-give", type: "button", text: "방장 넘기기", onclick: () => step("who") }),
        giving === "who" && [h("p", { class: "help", text: "누구에게 넘길까요?" }),
          h("div", { class: "host-who" }, others.map((m) => h("button", { class: "chip", type: "button", data: { give: m.id }, onclick: () => step(m) }, faceOf(m), h("span", { text: m.name })))),
          h("button", { class: "btn quiet", id: "host-cancel", type: "button", text: "그만두기", onclick: () => step(null) })],
        giving && giving !== "who" && [h("p", { class: "help", id: "host-ask", text: `${giving.name} 님에게 방장을 넘길까요? 넘기면 내가 다시 가져올 수 없어요.` }),
          h("div", { class: "host-sure" }, h("button", { class: "btn quiet", id: "host-no", type: "button", text: "아니요", onclick: () => step(null) }),
            h("button", { class: "btn", id: "host-yes", type: "button", text: "네, 넘기기", onclick: () => {
              const to = giving;
              giving = null;
              session().commit("room", hostOps(session().clock, session().room, mine().id, to.id));
              paint();
              toast(root, `이제 ${josa(to.name, "이", "가")} 방장이에요`, 2600);
            } }))]);
    };
    const story = h("div", {});
    const paint = () => {
      const { room } = session();
      paintHost();
      mount(now, here().map(({ member, doing }) => person(member, member.id === mine()?.id ? "" : doing || "같이 있어요")));
      const waiting = room.invites().filter((i) => !i.came);
      mount(asked, waiting.length > 0 && [h("p", { class: "section-title", text: "부른 친구" }),
        h("ul", { class: "room-persons" }, waiting.map((i) => h("li", { class: "room-person asked", data: { invite: i.code } },
          h("span", { class: "face awaited", "aria-hidden": "true" }, h("b", { text: [...i.name][0] })),
          h("span", { class: "person-name" }, h("b", { text: i.name }), h("small", { text: `${sayWhen(i.at)}에 불렀어요` })),
          h("button", { class: "chip", type: "button", text: "링크 복사", "aria-label": `${i.name}에게 보낼 링크 복사`, onclick: (e) => copy(app.linkFor(roomId, i.code), "링크를 복사했어요", "링크를 길게 눌러 복사해 주세요", e.currentTarget) }),
          h("button", { class: "chip", type: "button", text: "거두기", "aria-label": `${i.name} 초대 거두기`, onclick: () => { session().commit("room", inviteDoneOps(session().clock, room, i.code, null)); paint(); } }))))]);
    };
    paint();
    redrawPeople = paint;
    const { room } = session();
    const { guests } = storyView({ ...room.history(), visits: room.visits(), people: new Map(room.members().map((m) => [m.id, m])) }, { me: mine()?.id });
    if (guests) story.append(guests);
    return [
      h("div", { class: "section people-first" }, h("p", { class: "section-title", text: "지금 여기" }), now,
        h("button", { class: "btn", id: "people-invite", type: "button", onclick: toInvite }, icon("invite"), "친구 부르기")),
      host, asked, story];
  }

  // ---- 방: its name and its background ----
  function backgroundSection() {
    const now = session().room.meta("bg") || null;
    const setBg = (v) => {
      session().commit("room", [{ t: "meta", id: session().clock.next(), k: "bg", v }]);
      for (const b of choices.children) {
        const on = b.id === "bg-none" ? !v : b.id === "bg-photo" ? !!v?.f : v?.p === Number(b.dataset.bg);
        b.setAttribute("aria-pressed", String(on));
      }
    };
    const input = h("input", { type: "file", accept: "image/*", id: "bg-file", class: "vh", tabindex: "-1" });
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      input.value = "";
      if (!file || !session()) return;
      toast(root, "배경을 넣는 중이에요…");
      const photo = await shrinkPhoto(file, BG_PHOTO_CHARS, [1600, 1280, 1024, 800]).catch(() => null);
      if (!photo) return void toast(root, "이 사진은 읽을 수 없어요", 3200);
      // Its own kind (a see-through picture stays see-through behind the room).
      const made = fileOps(session().clock, { type: typeOfData(photo.data) || "image/jpeg", data: photo.data.slice(photo.data.indexOf(",") + 1), by: session().memberId });
      session().commit("files", made.ops);
      setBg({ f: made.id });
      toast(root, "배경을 바꿨어요");
    });
    offs.push(watchPickers([input], () => toast(root, "사진 고르는 창이 열리지 않았어요. Claude 앱이라면 크롬에서 같은 방을 열어 주세요.", 4200)));
    const choices = h("div", { class: "bg-choices", id: "bg-choices" },
      h("button", { class: "bg-choice none", type: "button", id: "bg-none", "aria-pressed": String(!now), text: "없음", onclick: () => setBg(null) }),
      ...BACKGROUNDS.map(([n, name]) => h("button", { class: "bg-choice", type: "button", id: "bg-" + n, data: { bg: String(n) }, "aria-label": name, title: name, "aria-pressed": String(now?.p === n), onclick: () => setBg({ p: n }) })),
      h("label", { class: "bg-choice photo", id: "bg-photo", for: "bg-file", role: "button", "aria-pressed": String(!!now?.f) }, icon("photo"), "내 사진"));
    return h("div", { class: "section" }, h("p", { class: "section-title", text: "배경" }), input, choices,
      h("p", { class: "help", text: "방 전체에 보여요. 방에 있는 누구나 바꿀 수 있어요." }));
  }

  // ---- 나: which of my profiles I wear here, and what is only this room's ----
  function meView(onChange, toProfile) {
    const me = mine();
    const set = (fields) => { session().commit("room", memberOps(session().clock, me.id, fields)); onChange(); };
    const worn = () => profileOf(app.store, mine().prof);
    const own = () => myOwnColor(getSettings(app.store), worn()?.color ?? null);
    /** This one from now on, in this room: its photo, its name and its colour (another where somebody here has that). */
    const wear = (id) => {
      const p = profileOf(app.store, id);
      if (!p) return;
      const { color, hex, own: kept } = beginColor(myOwnColor(getSettings(app.store), p.color), others());
      set({ prof: p.id, alias: false, face: p.face, color, hex, own: kept, ...(p.name ? { name: p.name } : {}) });
      draw();
      if (p.name) toast(root, `이 방에서는 '${p.name}'${particle(p.name, "으로", "로")} 보여요`, 1900);
    };
    const row = profileRow({ store: app.store, chosen: () => mine().prof, onPick: wear, look: (p) => (p.id === mine().prof ? mine() : null),
      onAdd: () => { const made = newProfile(app); if (made) { wear(made.id); toProfile(); } } });
    const myName = inputRow("set-name", "내 별명", { maxLength: 20, value: me.name,
      onchange: () => { const v = myName.input.value.trim(); if (v && v !== mine().name) { set({ name: v, alias: v !== worn()?.name }); said(); } } });
    const nameBack = h("button", { class: "chip", id: "name-own-back", type: "button", text: "원래 이름으로", onclick: () => { set({ name: worn().name, alias: false }); draw(); } });
    const colorBack = h("button", { class: "chip", id: "color-own-back", type: "button", text: "원래 색으로", onclick: () => { const c = own(); set({ color: c.color, hex: c.hex, own: true }); draw(); } });
    const choice = colorChoice({ app, now: mine, people: others(), onPick: (c, done) => { if (done) { set({ ...c, own: false }); row.redraw(); said(); } } });
    const note = h("span", {});
    const said = () => {
      const c = own();
      const taken = c && others().find((m) => alikeColors(m, c));
      nameBack.hidden = !worn()?.name || worn().name === mine().name;
      colorBack.hidden = !c || !!taken || alikeColors(mine(), c);
      note.textContent = taken ? `내 색은 ${taken.name} 님이 먼저 쓰고 있어요. 여기서는 이 색이에요.` : "여기서 바꾼 색은 이 방에서만이에요. 프로필의 색은 그대로예요.";
    };
    const draw = () => { row.redraw(); myName.input.value = mine().name; choice.redraw(); said(); };
    said();
    const pin = h("input", { class: "input", id: "set-pin", type: "text", inputMode: "numeric", maxLength: 5, autocomplete: "off", placeholder: me.pin ? "새 코드" : "숫자 5자리" });
    const pinError = h("p", { class: "error", id: "pin-error", role: "alert" });
    const savePin = async () => {
      const code = pin.value.trim();
      if (!validPin(code)) return void (pinError.textContent = "개인 식별 코드는 숫자 5자리예요.");
      pinError.textContent = "";
      set({ pin: await makeVerifier(code) });
      app.store.set("last", { name: mine().name, pin: code });
      pin.value = "";
      toast(root, "개인 식별 코드를 저장했어요");
    };
    const view = [
      h("div", { class: "me-worn" }, row.el, h("button", { class: "chip", id: "profile-edit", type: "button", onclick: toProfile }, icon("pen"), "이 프로필 고치기")),
      h("div", { class: "form" },
        h("p", { class: "section-title", text: "이 방에서만" }), myName.row, nameBack,
        h("div", { class: "row" }, h("span", { class: "label", text: "내 색" }), choice.el, h("p", { class: "help color-note" }, note, colorBack)),
        h("div", { class: "row" }, h("label", { for: "set-pin", text: me.pin ? "개인 식별 코드 바꾸기" : "개인 식별 코드 정하기" }),
          h("div", { class: "with-btn" }, pin, h("button", { class: "btn small", id: "save-pin", type: "button", text: "저장", onclick: savePin })),
          pinError,
          h("p", { class: "help", text: "다른 기기에서 내 이름을 고르고 이 코드를 넣으면 같은 사람으로 들어와요." })))];
    return { view, draw, worn };
  }

  /** at: the page it opens on (people, me, room, kind, look, link), else the first. */
  function open(at = null) {
    if (!mine()) return;
    openSheet(root, "방 설정", (panel, close) => {
      const { room } = session();
      const { main, go, page, link } = settingsPages(panel, "방 설정", { inHead: true });
      const isOwner = room.host() === mine().id;
      const roomName = inputRow("set-room", "방 이름", { maxLength: 30, value: room.meta("name") || "", disabled: !isOwner,
        onchange: () => { const v = roomName.input.value.trim(); if (v) { session().commit("room", [{ t: "meta", id: session().clock.next(), k: "name", v }]); paintFirst(); } } });
      const own = screen().settings?.(close);
      const firsts = h("div", { class: "settings-links room-first" });
      const editing = page("profile", "프로필 고치기");
      editing.dataset.from = "me";
      const meIn = meView(() => paintFirst(), () => {
        const p = meIn.worn();
        if (!p) return;
        // Changed for every room that wears it; this one at once.
        const editor = profileEditor({ app, id: p.id, onChange: () => { wearProfile(); meIn.draw(); paintFirst(); } });
        mountAfterTitle(editing, [h("p", { class: "help", text: "이 프로필을 쓰는 모든 방에서 바뀌어요." }), editor.el]);
        go("profile");
        if (!p.name) editor.name.focus();
      });
      const code = h("div", { class: "form" },
        h("p", { class: "help", text: "다른 기기의 홈에서 '코드로 들어가기'에 이 코드를 넣어요." }),
        h("div", { class: "with-btn", style: { alignItems: "center" } },
          h("span", { class: "code", id: "room-code", style: { flex: "1" }, text: roomId }),
          h("button", { class: "btn small quiet", id: "copy-code", type: "button", text: "코드 복사",
            onclick: () => copy(roomId, "코드를 복사했어요", "코드를 길게 눌러 복사해 주세요") })));
      function paintFirst() {
        const all = room.members().length;
        const now = here().length;
        const bg = room.meta("bg");
        mount(firsts,
          link("people", `사람 ${all}명`, now > 1 ? `지금 ${now}명이 같이 있어요 · 방명록 · 초대` : "다녀간 사람 · 부른 친구 · 초대", { id: "set-people" },
            [mine(), ...room.others(mine().id)].slice(0, 3).map((m) => faceOf(m))),
          link("me", mine().name, "프로필 바꾸기 · 이 방에서만 이름과 색 · 식별 코드", { id: "my-face" }, faceOf(mine(), "", { letters: 2 })),
          link("room", room.meta("name") || "방", isOwner ? "방 이름 · 배경" : "배경", { id: "set-look" }, h("span", { class: "sign-bg", data: bg?.p ? { bg: String(bg.p) } : {} }, icon(bg ? "photo" : "house"))),
          own && link("kind", screen().settingsName || "이 방만의 설정", screen().settingsHint || "", { id: "set-kind" }, icon(screen().settingsIcon || "sliders")),
          link("look", "화면", "밝기 · 글라스 색 · 글자 크기 (모든 방에)", { id: "set-screen" }, icon("sun")),
          link("link", "방 코드 · 연결", "다른 기기에서 열 때, 문제가 있을 때", { id: "set-link" }, icon("link")));
      }
      paintFirst();
      const people = page("people", "사람");
      const asking = page("invite", "친구 부르기");
      asking.dataset.from = "people";
      const toInvite = () => { mountAfterTitle(asking, inviteView(close, { done: false })); go("invite"); };
      mountAfterTitle(people, peopleView(toInvite));
      main.append(...[firsts, driveRow(app, roomId),
        h("div", { class: "section" },
          h("button", { class: "btn quiet", id: "leave", type: "button", text: "방 나가기", onclick: () => { close(); forgetRoom(app.store, roomId); app.keptRooms?.drop(roomId); app.go(""); } }),
          h("p", { class: "help", style: { marginTop: "0.5rem" }, text: "내 목록에서만 빠져요. 방과 글은 그대로 남아요." }))].filter(Boolean));
      const pages = [main, people, asking, page("me", "이 방의 나", ...meIn.view), editing, page("room", isOwner ? "방 이름 · 배경" : "배경", h("div", { class: "form" }, roomName.row, !isOwner && h("p", { class: "help", id: "name-host", text: "방 이름은 방장만 바꿀 수 있어요." })), backgroundSection()),
        own && page("kind", screen().settingsName || "이 방만의 설정", own),
        page("look", "화면", h("p", { class: "help", text: "이 방만이 아니라 앱 전체에 바뀌어요." }), display()),
        page("link", "방 코드 · 연결", code, h("div", { class: "section" }, h("p", { class: "section-title", text: "연결 진단" }), diag()))].filter(Boolean);
      panel.append(...pages);
      if (at) go(at);
      const watch = new MutationObserver(() => { if (!panel.isConnected) { redrawPeople = null; watch.disconnect(); } });
      watch.observe(root, { childList: true });
    });
  }
  const mountAfterTitle = (el, kids) => {
    const title = el.querySelector(".settings-page-title");
    while (title.nextSibling) title.nextSibling.remove();
    title.after(...[kids].flat().filter(Boolean));
  };

  return { open, invite, people: () => redrawPeople?.(), close() { redrawPeople = null; for (const off of offs) off(); } };
}
