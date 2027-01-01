// Whether all of mine is safe, said truly (the owner, 26 December: "사람들이 자기 녹음 그게 막 사라지면 어떡하지 이런 느낌을 받을 수
// 있다"): what is still on its way from this device, what is kept only here, how much there is of it all.

import { h } from "./dom.js";
import { diagnostics } from "./room-shell.js";
import { stillToSend } from "./share-take.js";
import { nearUnsent } from "../sync/near.js";
import { refSounds } from "../reference.js";
import { isExample } from "./my-sounds.js";
import { accountBlock, accountKind } from "./my-account.js";

/** { kind: "all" | "going" | "device" | "looking", rooms, sounds, notes, waiting, here: [names of rooms only on this device] } */
export function mySafety(app) {
  const rooms = (app.store.get("rooms", []) || []).filter(Boolean);
  const sounds = refSounds(app.store).filter((s) => !isExample(s));
  const notes = (app.store.get("notes", []) || []).filter(Boolean);
  const unsent = rooms.filter((r) => !r.local && (app.store.get("outbox:" + r.id, []) || []).length).length;
  const behind = sounds.filter((s) => s.blob && app.mySounds?.ready?.() && !app.mySounds.has(s.blob)).length;
  const waiting = stillToSend(app).length + unsent + nearUnsent(app.store).length + behind;
  const me = app.me?.status().kind;
  const kind = app.limited ? "device" : app.connecting || me === "starting" ? "looking" : waiting || me === "syncing" && !app.wasSafe ? "going" : me === "error" ? "looking" : "all";
  if (kind === "all") app.wasSafe = true;
  // With a 구글 계정: saved is said only once it has been read back from there and was the same (sync/really-there.js).
  const linked = !!app.account?.who;
  const said = linked ? accountKind(app, kind) : kind;
  return { kind: said, linked, unlinked: !!app.account && !linked, own: kind, rooms: rooms.length, sounds: sounds.length, notes: notes.length, waiting, here: rooms.filter((r) => r.local).map((r) => r.name || "이름 없는 방") };
}

/** The same in words: { state, count }. */
export function safetyWords(s) {
  return {
    state: s.linked && s.kind === "all" ? "구글 계정에 저장됨" : s.unlinked && s.kind === "all" ? "구글 계정 연결하기" : { all: "모두 저장됨", going: "저장하는 중", device: "이 기기에만 있어요", looking: "확인하는 중" }[s.kind],
    count: [s.rooms && `방 ${s.rooms}`, s.sounds && `녹음 ${s.sounds}`, s.notes && `노트 ${s.notes}`].filter(Boolean).join(" · "),
  };
}

/** The page behind it: where each thing is, in plain words, and the connection's own facts below for when something is wrong. */
export function myThingsPage(app) {
  if (app.account) return accountBlock(app, { safety: () => mySafety(app), more: () => h("details", { class: "my-things-more" }, h("summary", { text: "연결 자세히" }), diagnostics(app, null)) });
  const el = h("div", { class: "my-things" });
  const line = (what, n, where) => n > 0 && h("div", { class: "my-things-row" }, h("b", { text: what }), h("span", { class: "my-things-n", text: String(n) }), h("em", { text: where }));
  const paint = () => {
    const s = mySafety(app);
    const place = app.limited ? "이 기기에만" : "서버에도 · 코드만 있으면 어디서든";
    el.replaceChildren(...[
      line("방", s.rooms - s.here.length, place),
      line("이 기기에만 있는 방", s.here.length, s.here.slice(0, 3).join(", ")),
      line("녹음", s.sounds, app.mySounds?.ready?.() ? "이 기기와 내 자리에" : "이 기기에"),
      line("노트", s.notes, app.limited ? "이 기기에만" : "이 기기와 내 자리에"),
      s.waiting > 0 && !app.limited && line("올라가는 중", s.waiting, "앱을 닫아도, 다시 켜면 이어서 가요"),
      h("details", { class: "my-things-more" }, h("summary", { text: "연결 자세히" }), diagnostics(app, null)),
    ].filter(Boolean));
  };
  paint();
  return el;
}
