// 내 색 고르기, the same beside my face on home and in a room's settings: the people's eight and any other from the 색 원판. A colour
// that somebody in the room has carries their face, so nobody takes it by mistake (the owner, 25 December: "미리 와 있던 사람이 자기
// 색이랑 겹치면"). Only its lightness is set on each paper, so my words read there (core/paint.js personColor).

import { h } from "./dom.js";
import { currentTheme } from "./theme.js";
import { getSettings, setSetting } from "../identity.js";
import { memberColor, personColor, alikeColors, nearestPeopleColor, PALETTE } from "../core/paint.js";
import { openColorWheel, closeColorWheel } from "./color-wheel.js";
import { faceOf } from "./face.js";

/** now(): { color, hex }; people: who else is there; onPick({ color, hex }, done). Returns { el, redraw }. */
export function colorChoice({ app, now, people = [], onPick }) {
  const el = h("div", { class: "swatches", id: "my-colors", role: "group", "aria-label": "내 색" });
  const whose = (c) => people.find((p) => alikeColors(p, c)) || null;
  const swatch = (key, c, label, onclick) => {
    const who = whose(c);
    return h("button", { class: "swatch" + (key === "own" ? " own" : ""), type: "button", data: { color: key }, "aria-label": label + (who ? `, ${who.name} 님이 쓰는 색` : ""), title: who ? `${who.name} 님이 쓰는 색` : label,
      style: { [key === "own" ? "--well" : "background"]: personColor(c, currentTheme()) }, onclick }, who && faceOf(who));
  };
  function redraw() {
    const mine = now();
    const own = { color: mine.color, hex: mine.hex || null };
    el.replaceChildren(
      ...PALETTE.map((_, i) => swatch(String(i), { color: i, hex: null }, "색 " + (i + 1), () => { closeColorWheel(); onPick({ color: i, hex: null }, true); redraw(); })),
      swatch("own", own, "다른 색 직접 고르기", (e) => openWheel(e.currentTarget)));
    for (const b of el.children) b.setAttribute("aria-pressed", String(mine.hex ? b.dataset.color === "own" : b.dataset.color === String(mine.color)));
  }
  function openWheel(anchor) {
    const mine = now();
    openColorWheel({
      anchor, color: mine.hex || memberColor(mine.color, "light"), recent: getSettings(app.store).inkRecent || [],
      onRecent: (list) => setSetting(app.store, "inkRecent", list),
      onPick: (hex, done) => {
        const c = { color: nearestPeopleColor(hex) ?? mine.color, hex: hex.toLowerCase() };
        // (While a finger moves on the wheel the button it belongs to stays.)
        onPick(c, done);
        anchor.style.setProperty("--well", personColor(c, currentTheme()));
        for (const b of el.children) b.setAttribute("aria-pressed", String(b === anchor));
        if (done && !anchor.isConnected) redraw();
      },
      alive: () => el.isConnected && el.getClientRects().length > 0,
    });
  }
  redraw();
  return { el, redraw };
}
