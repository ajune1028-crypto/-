// What the look of the app is chosen with, wherever it is chosen (설정 on home, ui/home-settings.js; a room's own,
// ui/room-shell.js): my glass colour and how strongly it is laid on.

import { h, icon, segmented } from "./dom.js";
import { getSettings, setSetting } from "../identity.js";
import { applyTheme, applyAccent, applyTextScale, applyTintAmount, tintAmount, TEXT_SIZES } from "./theme.js";
import { ACCENTS } from "../core/accents.js";
import { spreadFrom, readySpread, readyFor } from "./spread.js";
import { buzz, chime, ready } from "./chime.js";
import { openColorWheel } from "./color-wheel.js";

/** Returns change(key, value): kept, and seen at once everywhere. */
export const lookChanger = (app) => (key, value) => {
  setSetting(app.store, key, value);
  if (key === "theme") applyTheme(value);
  if (key === "accent") applyAccent(value);
  if (key === "textScale") applyTextScale(value);
  if (key === "tintAmount") applyTintAmount(value);
  app.events.emit("settings");
};

const ownHex = (key) => ACCENTS.find(([k]) => k === key)?.[2];
/** The light that comes through a glass colour. */
const lightOf = (hex) => (/^#[0-9a-f]{6}$/i.test(hex || "") ? hex : hex === "clear" ? "#dfe5ef" : ownHex("blue"));
/** Light or dark, or as the device has it: it spreads too, in my colour's light. */
export function wearTheme(app, change, el, value) {
  setSetting(app.store, "theme", value);
  spreadFrom(el, () => change("theme", value), lightOf(getSettings(app.store).accent));
}

/**
 * What holds the colour I wear: glass, that colour come into it (the owner, 26 December: "동그라미는 그대로고… 그거를 감싸고 있는 거를
 * 만들라는 소리였어", "단순히 감싼 유리가 아닌 거 알고 있지?"). Another colour pressed, it lets its colour go and gathers, bare glass, and runs
 * there as a drop does, the dots it passes hopping; there it opens, and the colour comes out of its dot and soaks into it to the rim: the
 * bare glass is coloured glass again. (What runs over goes on into all the glass of the house: ui/spread.js.)
 * go(run) → resolves as it opens.
 */
const RUN_MS = 520;
function holder(row) {
  const bare = h("b");
  const sand = h("i");
  const el = h("span", { class: "worn", "aria-hidden": "true" }, bare, sand);
  row.prepend(el);
  let was = null;
  const fill = (hex) => sand.style.setProperty("--c", hex === "clear" ? "#b4bdcc" : hex);
  let later = 0;
  return (run = true) => {
    const on = row.querySelector('.swatch[aria-pressed="true"]');
    el.hidden = !on?.offsetWidth;
    if (el.hidden) return Promise.resolve();
    const dots = [...row.querySelectorAll(".swatch")];
    dots.forEach((d) => d.style.setProperty("--aside", String(Math.sign(dots.indexOf(d) - dots.indexOf(on)))));
    // (Where they are to a fraction of a pixel: round the dot the glass is as wide on every side.)
    const box = row.getBoundingClientRect();
    const mid = (d) => { const r = d.getBoundingClientRect(); return { x: ((r.left + r.width / 2 - box.left) * row.offsetWidth) / box.width, y: ((r.top + r.height / 2 - box.top) * row.offsetHeight) / box.height }; };
    const now = mid(on);
    // As large as their places leave them, whatever the size of the letters: the glass never touches the colour beside it.
    const slot = on.offsetWidth;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const dot = Math.min(1.25 * rem, slot * 0.8);
    row.style.setProperty("--dot", dot + "px");
    el.style.width = el.style.height = Math.min(1.94 * rem, slot * 1.24) + "px";
    const from = was;
    was = now;
    el.style.left = now.x + "px";
    el.style.top = now.y + "px";
    clearTimeout(later);
    for (const n of [el, bare, sand]) for (const a of n.getAnimations()) a.cancel();
    if (!run || !from || (from.x === now.x && from.y === now.y) || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      fill(on.dataset.accent);
      return Promise.resolve();
    }
    const dx = from.x - now.x;
    const dy = from.y - now.y;
    const far = Math.min(1, Math.abs(dx) / 160);
    const at = (k, sx, sy) => `translate(${dx * k}px, ${dy * k}px) scale(${sx}, ${sy})`;
    el.animate([
      { transform: at(1, 1, 1) },
      { transform: at(0.98, 0.68, 0.72), offset: 0.2, easing: "cubic-bezier(0.5, 0, 0.35, 1)" },
      { transform: at(0.5, 0.95 + 0.6 * far, 0.56), offset: 0.42, easing: "cubic-bezier(0.3, 0.6, 0.4, 1)" },
      { transform: at(0, 0.82, 0.8), offset: 0.6, easing: "cubic-bezier(0.2, 0.8, 0.3, 1)" },
      { transform: at(0, 1.18, 1.18), offset: 0.78 },
      { transform: "none" },
    ], { duration: RUN_MS });
    // Bare on its way; the bare glass is gone where it has taken a colour.
    bare.animate([{ opacity: 0 }, { opacity: 1, offset: 0.18 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: RUN_MS });
    sand.animate([
      { transform: "scale(1)", opacity: 1 },
      { transform: "scale(0.5)", opacity: 0, offset: 0.16 },
      { transform: "scale(0.5)", opacity: 0, offset: 0.6, easing: "cubic-bezier(0.16, 0.9, 0.3, 1)" },
      { transform: "scale(1)", opacity: 1 },
    ], { duration: RUN_MS });
    later = setTimeout(() => fill(on.dataset.accent), RUN_MS * 0.3);
    for (const d of dots) {
      const { x } = mid(d);
      const k = (from.x - x) / (from.x - now.x);
      if (k > 0.04 && k < 0.96) d.animate([{ transform: "none" }, { transform: "translateY(-0.28rem)" }, { transform: "none" }], { duration: 240, delay: RUN_MS * (0.16 + 0.4 * k), easing: "cubic-bezier(0.3, 0, 0.4, 1)" });
    }
    return new Promise((done) => setTimeout(done, RUN_MS * 0.62));
  };
}

/**
 * My glass colour: plain round dots of it, a last one for any colour at all, and round the one I wear its glass. Pressed, the glass runs
 * there; as it opens the colour spreads from it over the whole house (ui/spread.js). A finger that runs along them tries them on.
 */
export function colourSwatches(app, change) {
  const current = getSettings(app.store).accent || ownHex("blue");
  const accents = h("div", { class: "swatches", id: "accents", role: "group", "aria-label": "글라스 색" });
  const paint = (hex) => { for (const b of accents.querySelectorAll("[data-accent]")) b.setAttribute("aria-pressed", String(b.dataset.accent === hex)); };
  const wear = (key, hex) => { last = null; paint(hex); wrap(); change("accent", key === "blue" ? null : hex); };
  let last = null;
  const lay = (b, key, hex) => {
    if (b.getAttribute("aria-pressed") === "true") return;
    ready(app);
    readyFor(lightOf(hex));
    paint(hex);
    const value = key === "blue" ? null : hex;
    setSetting(app.store, "accent", value); // (kept at once, whatever becomes of the movement)
    const mine = (last = {});
    wrap().then(() => {
      if (last !== mine) return; // another was pressed before it was there
      chime(app, { soft: true });
      spreadFrom(b, () => change("accent", value), lightOf(hex));
    });
  };
  for (const [key, name, hex] of ACCENTS) {
    const own = key === "clear" ? null : hex;
    const b = h("button", { class: "swatch" + (own ? "" : " clear"), type: "button", data: { accent: hex, key }, "aria-label": name, title: name,
      style: own ? { background: hex, "--c": hex } : {}, onclick: () => lay(b, key, hex) });
    accents.append(b);
  }
  // Any colour at all, from the same wheel as my own colour's (the owner, 27 December: "프로필색은 이렇게 되는데. 색유리색도 이렇게 만들어줘 지금서로
  // 달라서"). A finger on it colours the dot and its glass; lifted, the colour spreads from where it was. In the dot's middle: the one I chose by
  // hand.
  const byHand = !ACCENTS.some(([, , hex]) => hex === current);
  const own = h("button", { class: "swatch own", id: "accent-own", type: "button", data: { accent: byHand ? current : "" }, "aria-label": "직접 고르기", title: "직접 고르기", style: byHand ? { "--well": current } : {},
    onclick: () => openColorWheel({
      anchor: own, color: own.dataset.accent || getSettings(app.store).accent || ownHex("blue"), recent: getSettings(app.store).inkRecent || [],
      onRecent: (list) => setSetting(app.store, "inkRecent", list),
      alive: () => own.isConnected && own.getClientRects().length > 0,
      onPick: (hex, done, from) => {
        last = null;
        const there = own.getAttribute("aria-pressed") === "true";
        own.dataset.accent = hex;
        own.style.setProperty("--well", hex);
        paint(hex);
        if (there) accents.querySelector(".worn > i")?.style.setProperty("--c", hex);
        else wrap();
        if (!done) return;
        setSetting(app.store, "accent", hex);
        chime(app, { soft: true });
        spreadFrom(from, () => change("accent", hex), hex);
      },
    }) });
  accents.append(own);
  paint(current);
  const wrap = holder(accents);
  if (typeof ResizeObserver === "function") new ResizeObserver(() => wrap(false)).observe(accents);
  slideAlong(accents, wear);
  readySpread();
  return accents;
}

/** A finger that runs along the row wears each colour it comes to (wear(key, hex)), once a frame at most. */
function slideAlong(row, wear) {
  const dots = [...row.querySelectorAll("button[data-key]")];
  let run = null;
  let waiting = 0;
  const spread = (x) => {
    for (const el of row.querySelectorAll(".swatch")) {
      const r = el.offsetLeft + el.offsetWidth / 2 - row.offsetLeft;
      el.style.setProperty("--near", x === null ? "0" : Math.max(0, 1 - Math.abs(r - x) / 52).toFixed(3));
    }
  };
  row.addEventListener("pointerdown", (e) => { if (e.button <= 0 && e.isPrimary) run = { id: e.pointerId, x: e.clientX, on: false, at: null }; });
  row.addEventListener("pointermove", (e) => {
    if (!run || e.pointerId !== run.id) return;
    if (!run.on) {
      if (Math.abs(e.clientX - run.x) < 6) return;
      run.on = true;
      row.classList.add("sliding");
      try { row.setPointerCapture(e.pointerId); } catch { /* it is up already */ }
    }
    const box = row.getBoundingClientRect();
    const x = e.clientX - box.left;
    spread(x);
    const mid = (b) => b.offsetLeft + b.offsetWidth / 2 - row.offsetLeft;
    const at = dots.reduce((best, b) => (Math.abs(mid(b) - x) < Math.abs(mid(best) - x) ? b : best), dots[0]);
    if (at === run.at) return;
    run.at = at;
    cancelAnimationFrame(waiting);
    waiting = requestAnimationFrame(() => { wear(at.dataset.key, at.dataset.accent); try { navigator.vibrate?.(4); } catch { /* not every device buzzes */ } });
  });
  const end = (e) => {
    if (!run || e.pointerId !== run.id) return;
    run = null;
    row.classList.remove("sliding");
    spread(null);
  };
  for (const type of ["pointerup", "pointercancel"]) row.addEventListener(type, end);
}

/** How strongly it is laid on, from none to as it was made (100%); the arrow puts it back. name, over: its name and what is chosen above it (the colours). */
export function tintRow(app, change, { name = "", back = "원래대로", over = null } = {}) {
  const amount = Math.round(tintAmount(getSettings(app.store).tintAmount) * 100);
  const text = h("span", { class: "tint-amount-text", id: "tint-amount-text", text: amount + "%" });
  const undo = h("button", { class: back ? "chip" : "icon-btn tint-back", id: "tint-amount-back", type: "button", "aria-label": "원래대로", hidden: amount === 100,
    onclick: () => { slider.value = "100"; show(100); change("tintAmount", 1); } }, back || icon("undo"));
  const show = (v) => { text.textContent = v + "%"; undo.hidden = v === 100; slider.style.setProperty("--v", v + "%"); };
  const slider = h("input", { class: "tint-amount", id: "tint-amount", type: "range", min: "0", max: "100", step: "5", value: String(amount), "aria-label": "글라스 색 세기",
    oninput: () => { const v = Number(slider.value); show(v); change("tintAmount", v / 100); } });
  show(amount);
  if (over) return [h("div", { class: "set-line" }, h("span", { class: "set-name", text: name }), undo, text), over, slider];
  return h("div", { class: "tint-amount-row" }, slider, text, undo);
}

/** The same as a control where a drop runs from one to the next (ui/dom.js), its words with a mark of their own. */
export function marked(seg, draw) {
  for (const b of seg.querySelectorAll("button")) {
    const name = b.textContent;
    b.setAttribute("aria-label", name);
    b.replaceChildren(...draw(b.dataset.value, name));
  }
  return seg;
}
export const tile = (cls, name, ...inside) => h("div", { class: "set-tile " + cls }, name && h("span", { class: "set-name", text: name }), ...inside.flat());

/** Something that is on or off: its sign in my colour while it is on. */
function lamp(id, mark, name, on, onChange) {
  const input = h("input", { id, type: "checkbox", checked: on, "aria-label": name });
  const el = h("label", { class: "set-lamp" + (on ? " lit" : ""), for: id }, input, h("span", { class: "lamp-mark" }, icon(mark)), h("span", { class: "lamp-name", text: name }));
  input.addEventListener("change", () => {
    el.classList.toggle("lit", input.checked);
    onChange(input.checked);
  });
  return el;
}

/**
 * How the whole app looks and feels: { colour, letters, light, lamps }, each a tile where it is seen as it is now and changed where it is seen. One and the
 * same on home and in every room (the owner, 2 January, of a room's 화면: "이걸 홈화면 설정에도 똑같이 그걸 해달라니까? 똑같은걸 가져다가"): a room had
 * a list of its own, in words with switches. redraw(): what stands behind them, as it looks now.
 */
export function lookTiles(app, change, { redraw = () => {} } = {}) {
  const settings = getSettings(app.store);
  // My colour, which the whole house wears: a finger along the row tries them on.
  const colour = tile("w4 set-colour", null, tintRow(app, change, { name: "글라스 색", back: "", over: colourSwatches(app, change) }));

  const letters = tile("w2 set-letters", "글자",
    marked(segmented(TEXT_SIZES.map(([v, name]) => [String(v), name, "text-" + String(v).replace(".", "-")]), String(settings.textScale || 1), (v) => change("textScale", Number(v)), "textSize"),
      (v) => [h("span", { class: "seg-name", style: { fontSize: (0.72 + (Number(v) - 0.9) * 1.4).toFixed(2) + "rem" }, text: "가" })]));
  const light = tile("w2 set-light", "밝기",
    marked(segmented([["light", "밝게"], ["dark", "어둡게"], ["system", "기기 따라"]], settings.theme, (v) => wearTheme(app, change, light.querySelector(`[data-value="${v}"]`), v), "themeChoice"),
      (v) => [h("span", { class: "seg-name" }, icon(v === "light" ? "sun" : v === "dark" ? "moon" : "halfSun"))]));

  // What is awake.
  const lamps = tile("w4 set-lamps", null,
    lamp("set-sounds", "sound", "효과음", settings.soundEffects !== false, (on) => { change("soundEffects", on); if (on) chime(app); }),
    lamp("set-haptics", "shake", "진동", settings.haptics !== false, (on) => { change("haptics", on); if (on) buzz(app, 30); }),
    lamp("set-reference", "book", "비서", settings.reference !== false, (on) => { change("reference", on); redraw(); }),
    lamp("games-on", "game", "미니게임", settings.games !== false, (on) => change("games", on)));
  return { colour, letters, light, lamps };
}
