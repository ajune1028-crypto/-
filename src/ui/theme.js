// Light and dark, and the scale that keeps the layout at a 360-wide column.

import { accentColors, beginColor, clearTone, nearestPeopleColor, filmImage, fieldSky, PALETTE } from "../core/paint.js";
import { zoomReader } from "./zoom-reader.js";

const root = document.documentElement;
const hostTheme = root.dataset.theme || null;

/** "light" or "dark" overrides; "system" follows the host page or the device. */
export function applyTheme(choice) {
  if (choice === "light" || choice === "dark") root.dataset.theme = choice;
  else if (hostTheme) root.dataset.theme = hostTheme;
  else delete root.dataset.theme;
  repaintFloating();
}

/**
 * Glass that floats over the page (레퍼런스, sheets, 찾기와 집) is drawn on a layer of its own; some
 * phones keep that layer's old colours after 밝게/어둡게 changes (the owner: "레퍼런스는 안 바뀌거든").
 * Taking its frosting off for one frame makes them draw it again.
 */
function repaintFloating() {
  if (typeof document === "undefined") return;
  const layers = document.querySelectorAll(".float, .panel, .home-panel, .house-dock, .toolbar, .plate-title, .room-top, .board-glass, .ink-tools");
  for (const el of layers) el.classList.add("repaint");
  requestAnimationFrame(() => requestAnimationFrame(() => { for (const el of layers) el.classList.remove("repaint"); }));
}

export function currentTheme() {
  const set = root.dataset.theme;
  if (set === "light" || set === "dark") return set;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function onThemeChange(fn) {
  const media = matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", fn);
  const observer = new MutationObserver(fn);
  observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  return () => {
    media.removeEventListener("change", fn);
    observer.disconnect();
  };
}

/**
 * Everything is sized in rem, so one number scales the whole layout. Upright
 * (세로), the app is a 360-wide column scaled to the screen: 0.8 to 1.4.
 * Lying down (가로) or on a computer, it takes the width (up to 75 rem) and is
 * scaled by the height instead, so a phone on its side keeps room for the
 * timeline. Writing sheets keep their 360 column either way.
 */
export function fitScale() {
  let lastW = 0;
  let tallest = 0;
  const typing = () => {
    const a = document.activeElement;
    return !!a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
  };
  const set = () => {
    const w = window.innerWidth;
    let hgt = window.innerHeight;
    // The same width and less height while typing: the keyboard, not a new screen (the owner, 21
    // November: "키보드가 아래에서 나오거나… 렉이 걸린다던가… 정상화가 진짜 이상하고").
    if (w !== lastW) {
      lastW = w;
      tallest = hgt;
    } else if (hgt < tallest && typing()) hgt = tallest;
    else tallest = Math.max(tallest, hgt);
    const landscape = w > hgt * 1.05;
    const orient = landscape ? "landscape" : "portrait";
    if (root.dataset.orient !== orient) root.dataset.orient = orient;
    // A phone grows with its width; a tablet or a computer is the phone made bigger (the owner, 21
    // November: "폰에서 화면만 키운 느낌으로"): the same screens, their type and buttons larger.
    const k = landscape ? Math.min(1.35, Math.max(0.85, hgt / 560)) : w <= 520 ? Math.min(1.2, Math.max(0.8, w / 360)) : Math.min(1.4, Math.max(1.05, w / 600));
    if (root.style.getPropertyValue("--k") !== String(k)) root.style.setProperty("--k", String(k));
  };
  set();
  window.addEventListener("resize", set);
  window.addEventListener("orientationchange", set);
}

/**
 * In a room the browser does not zoom the page (theme.css: html.in-room and .room touch-action). If it is
 * zoomed anyway (zoomed on home, then a room opened), the page says so on <html> (browser-zoomed): in a
 * room two fingers are then the browser's, to zoom it back out, while one finger stays the room's (it
 * draws and presses as ever). A zoomed whiteboard hid its bars and kept every touch (the owner, 3
 * December: "그 방은 망했어… 걍 이미지 확대축소같이"; 5 December: "또이럼").
 *
 * In a frame (the trial lives in one inside the Claude app) visualViewport.scale is always 1 (Chromium's
 * DOMVisualViewport::scale: only the outermost main frame has one), so there a finger tells instead: on
 * the screen (screenX, in screen points) it moves `scale` times as far as in the page (clientX). The
 * smallest steady measure is the page's own (an app may show its frame a little scaled).
 * onZoomed(at): called once each time the page turns zoomed, with where the finger was (in the page).
 */
export function guardZoom({ onZoomed = null } = {}) {
  const vv = window.visualViewport;
  let byScale = false;
  let byFinger = false;
  let zoomed = false;
  let at = null;
  const set = () => {
    const now = byScale || byFinger;
    if (now === zoomed) return;
    zoomed = now;
    root.classList.toggle("browser-zoomed", zoomed);
    if (zoomed) onZoomed?.(at);
  };
  if (vv) {
    const check = () => {
      byScale = vv.scale > 1.02;
      set();
    };
    vv.addEventListener("resize", check);
    check();
  }
  let framed = false;
  try {
    framed = window.top !== window;
  } catch {
    framed = true;
  }
  if (framed) {
    const reading = zoomReader((now, point) => {
      at = point;
      byFinger = now;
      set();
    });
    const opt = { capture: true, passive: true };
    document.addEventListener("pointerdown", (e) => reading.down(e), opt);
    document.addEventListener("pointermove", (e) => reading.move(e), opt);
    document.addEventListener("pointerup", (e) => reading.up(e), opt);
    document.addEventListener("pointercancel", (e) => reading.up(e), opt);
  }
  // Two quick taps are the app's (on a photo 자르기). An iPad makes the page larger by them whatever the page says of touch (WebKit 273511 and what came of
  // it): its second finger's lift is not the browser's. Where a tap is a button's or the words', it stays theirs. (The owner, 2 January: "두번 누르면 이딴기능
  // 나오는것 같은대".)
  const TWICE_MS = 420;
  const mine = (at) => !!at.closest("[data-twice]") || !at.closest("button, a, input, textarea, select, label, summary, [role=button], [role=slider], [contenteditable]") && getComputedStyle(at).cursor !== "pointer";
  let last = null;
  document.addEventListener("touchend", (e) => {
    const t = e.changedTouches[0];
    const now = { t: e.timeStamp, x: t.clientX, y: t.clientY };
    const again = last && !e.touches.length && now.t - last.t < TWICE_MS && Math.hypot(now.x - last.x, now.y - last.y) < 44;
    last = e.touches.length ? null : now;
    if (again && !zoomed && e.cancelable && e.target?.closest && mine(e.target)) e.preventDefault();
  }, { capture: true, passive: false });
  // While zoomed, two fingers are the browser's (to zoom back out): the room's own pinches (board,
  // timeline, writing) do not take them, so nothing stops the browser.
  const yield2 = (e) => {
    if (zoomed && [...e.touches].filter((t) => t.touchType !== "stylus").length >= 2) e.stopImmediatePropagation();
  };
  document.addEventListener("touchstart", yield2, { capture: true, passive: true });
  document.addEventListener("touchmove", yield2, { capture: true, passive: true });
}

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---- your own colour and text size ---------------------------------------------------
// The accent colour is chosen per device and stays the same in light and dark:
// it is written on the page itself, over both themes' defaults.


/**
 * [key, Korean name, colour]: 빨주노초파남보, 갈색, 핑크, 흑백. 파랑 is the app's own.
 * The chosen one tints the glass, the buttons and the sky under both halves.
 */
export const ACCENTS = [
  ["red", "빨강", "#d93a3a"],
  ["orange", "주황", "#e0701f"],
  ["yellow", "노랑", "#d4a514"],
  ["green", "초록", "#2e9a4f"],
  ["blue", "파랑", "#2466dc"],
  ["indigo", "남색", "#3346b8"],
  ["violet", "보라", "#7a4ad8"],
  ["brown", "갈색", "#8a5a36"],
  ["pink", "핑크", "#e05298"],
  ["graphite", "흑백", "#3a3d46"],
  // Clear glass (the owner: "투명 색깔도"): no colour of its own, the room shows through; its
  // buttons take the black-and-white accent.
  ["clear", "투명", "clear"],
];
const CLEAR_ACCENT = "#3a3d46";

export const TEXT_SIZES = [[0.9, "작게"], [1, "보통"], [1.15, "크게"], [1.3, "아주 크게"]];

// (--ground-…, --edge-…: only where the chosen colour is as good as the paper itself, see theme.css --ground.)
const FAINT_VARS = ["--ground-light", "--edge-light", "--ground-dark", "--edge-dark"];
const ACCENT_VARS = ["--glass-tint", "--accent-light", "--accent-dark", "--accent-top", "--accent-bottom", "--accent-2", "--accent-ink-light", "--accent-ink-dark", "--on-accent"]; // (theme.css: --accent-ink and --ring take the one for the theme)

/** The app's own colour, when none is chosen (theme.css --accent). */
const APP_ACCENT = "#2466dc";

/** The clear glass's own --tint (theme.css :root[data-glass="clear"]). */
const CLEAR_TINT = "#8c919c";

// The corners' light in 밝게 follows my glass colour and how much of it I keep (색 세기).
let skyTint = APP_ACCENT;
let skyAmount = 1;
function paintSky() {
  root.style.setProperty("--sky-light", fieldSky(skyTint, skyAmount));
}

/** null puts the app's own colours back. */
export function applyAccent(hex) {
  for (const name of [...ACCENT_VARS, ...FAINT_VARS]) root.style.removeProperty(name);
  if (hex === "clear") root.dataset.glass = "clear";
  else delete root.dataset.glass;
  skyTint = hex === "clear" ? CLEAR_TINT : (!!hex && /^#[0-9a-f]{6}$/i.test(hex) ? hex : APP_ACCENT);
  paintSky();
  if (hex === "clear") hex = CLEAR_ACCENT;
  const own = !!hex && /^#[0-9a-f]{6}$/i.test(hex);
  const colors = accentColors((own ? hex : APP_ACCENT).toLowerCase());
  // 모래: a little sand of my colour in the coloured glass buttons (theme.css says which).
  root.style.setProperty("--sand-light", filmImage(colors["--accent"], colors["--accent-2"], false));
  root.style.setProperty("--sand-dark", filmImage(colors["--accent"], colors["--accent-2"], true));
  // My colour as light: glows, the 올가미's line (theme.css --clear takes the one for the theme).
  root.style.setProperty("--clear-light", clearTone(colors["--accent"], "light"));
  root.style.setProperty("--clear-dark", clearTone(colors["--accent"], "dark"));
  if (!own) return;
  // (Glass keeps the colour as chosen; what is drawn with it, a star or a line, shows on the paper of its theme: markTone.)
  for (const name of ACCENT_VARS) root.style.setProperty(name, colors[name]);
  if (root.dataset.glass === "clear") return void root.style.removeProperty("--glass-tint"); // (clear glass has none: theme.css)
  for (const theme of ["light", "dark"]) {
    if (colors["--accent-" + theme] === hex.toLowerCase()) continue;
    root.style.setProperty("--ground-" + theme, hex);
    root.style.setProperty("--edge-" + theme, "72%");
  }
}

/**
 * 색 세기 (the owner: "자기의 ui색유리의 색… 가라데이션 되어있는부분의 끝부분부터 색깔을 줄이면서. 원본
 * 버전이있고… 눈안아프게끔. 검정 부분을 더 늘리고싶다거나… 다시 늘릴 수 있고"): how much of my glass
 * colour the glass, the sky at the corners and the shadows carry, 0..1 (1 = as it was made). Less
 * colour leaves more white in 밝게 and more black in 어둡게; the buttons keep their colour.
 */
export function tintAmount(value) {
  const v = Number(value);
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
}

export function applyTintAmount(value) {
  skyAmount = tintAmount(value);
  root.style.setProperty("--tint-amount", String(skyAmount));
  paintSky();
}

export function applyTextScale(scale) {
  const ok = TEXT_SIZES.some(([v]) => v === scale);
  root.style.setProperty("--text-scale", String(ok ? scale : 1));
}

/** My glass colour as a hex: the one I chose, else the blue one. */
export function glassHex(settings) {
  if (settings?.accent === "clear") return CLEAR_ACCENT;
  return settings?.accent || ACCENTS.find(([key]) => key === "blue")[2];
}

/**
 * 내 색, a profile's own one ({ color, hex }): the one chosen for it (src/profiles.js; mine: its color), else the people colour
 * nearest my glass colour, so my words and recordings come in "my colour"; null for a grey glass (none in particular).
 */
export function myOwnColor(settings, mine = null) {
  if (typeof mine === "string" && /^#[0-9a-f]{6}$/.test(mine)) return { color: nearestPeopleColor(mine) ?? 0, hex: mine };
  const color = Number.isInteger(mine) && mine >= 0 && mine < PALETTE.length ? mine : nearestPeopleColor(glassHex(settings));
  return color == null ? null : { color, hex: null };
}

/** The colour I begin with in a room (core/paint.js beginColor): my profile's, or another one where somebody there has it. */
export function colorInRoom(settings, room = null, mine = null) {
  return beginColor(myOwnColor(settings, mine), room ? room.members() : []);
}
