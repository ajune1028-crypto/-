// 노래 잇기: another window over the whiteboard that shows only its songs, for a while (the first description: "다른 창으로
// 넘어와서 지금 있는 노래만 잠시 보여주고… 줄이 생기는데 왼쪽부터 녹음했던 음들이 한 줄에… 순서를 내 마음대로… 레이어로 음을 쌓을 수
// 있게… 곡선 말고 직선, 조금 더 굵고, 색상 변경"). The first row is the order, each as long as it sounds; what is let go below
// it sounds together with the one above it. The order slots drop down from the head: one stands in a slot, and what is
// changed here is kept there at once ("1번에 저장하면 이미 1번 그 순서에 있는 거야… 왔다 갔다 하면서 들어볼 수 있고").
//
// It draws from the board document and hands its changes over (`act`), so the board, its lines and 되돌리기 are the same thing.

import { h, icon } from "./dom.js";
import { layCards, cardLength, arrangeOps, saveSlotOps, orderSlotOps, useSlotOps, nameSlotOps, emptySlotOps, lineColorOps, slotOrder, slotWiths, slotStands } from "../core/board.js";
import { fromBase64 } from "../core/b64.js";
import { memberColor, PALETTE } from "../core/paint.js";
import { wearColor } from "./playing.js";
import { lengthText } from "../core/voice-shape.js";
import { voiceView } from "./voice-view.js";
import { bead, wearBead, fillBead } from "./bead.js";

const HOLD_MS = 260;
const SNAP_PX = 14;
const [PX_MIN, PX_MAX] = [0.004, 0.4]; // px per ms
const SLOTS = 5;

/**
 * Opens it over `root`. `ctx`: { board, clock, me, can, theme(), colorOf(card), nameOf(card), numberColor(n), act(made),
 * keep(ops), step(dir), canStep() → [undo, redo], play(cards, withs, from), playOne(id), stop(), sound() → null or
 * { id, at, reading }, send(cards, withs), say(text), buzz(), closed() }. Returns { close, paint, tick }.
 */
export function openJoinWindow(root, ctx) {
  const { board } = ctx;
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const ROW0 = 3.5 * rem;
  let CARD = 4 * rem; // as tall as the window lets three rows be
  const topOf = (row) => (row === 0 ? ROW0 : ROW0 + CARD + 1.75 * rem + (row - 1) * (CARD + 0.9 * rem));

  let px = 0; // px per ms (0: not yet fitted)
  let line = 0; // where ▶ begins, ms
  let lift = null; // the card in hand
  let menuFor = null;
  let trusted = slotStands(board, board.nowSlot()) ? board.nowSlot() : null;
  let pinch = null;
  let shown = []; // what is laid out now: [{ card, row, from, to }]

  // ---- its parts ----
  const undoB = h("button", { type: "button", class: "icon-btn", id: "join-undo", "aria-label": "되돌리기", onclick: () => { ctx.step("undo"); follow(); } }, icon("undo"));
  const redoB = h("button", { type: "button", class: "icon-btn", id: "join-redo", "aria-label": "다시하기", onclick: () => { ctx.step("redo"); follow(); } }, icon("redo"));
  const pill = h("button", { type: "button", class: "join-pill", id: "join-slot", "aria-haspopup": "true", onclick: () => (slots.hidden ? openSlots() : shutSlots()) });
  const slots = h("div", { class: "join-slots", id: "join-slots", role: "dialog", "aria-label": "순서 칸", hidden: true });
  const ruler = h("div", { class: "join-ruler", "aria-hidden": "true" });
  const lines = h("div", { class: "join-lines", "aria-hidden": "true" });
  const cards = h("div", { class: "join-cards" });
  const spot = h("div", { class: "join-spot", hidden: true, "aria-hidden": "true" });
  const below = h("p", { class: "join-below", text: "여기로 내리면 같이 소리 나요" });
  const playline = h("div", { class: "join-playline", "aria-hidden": "true" });
  const field = h("div", { class: "join-field", id: "join-field" }, ruler, lines, spot, cards, below, playline);
  const scroll = h("div", { class: "join-scroll", id: "join-scroll" }, field);
  const menu = h("div", { class: "join-menu", id: "join-menu", role: "dialog", "aria-label": "이 노래", hidden: true });
  const time = h("span", { class: "join-time" });
  const playB = h("button", { type: "button", class: "join-play", id: "join-play", "aria-label": "이 순서로 듣기", onclick: () => togglePlay() }, icon("play"));
  const sendB = ctx.can && h("button", { type: "button", class: "btn small quiet", id: "join-send", text: "노래 방으로 보내기", onclick: () => ctx.send(board.view().order.filter((i) => i.kind === "song"), board.withs()) });
  const panel = h("aside", { class: "join-window", id: "join-window", role: "dialog", "aria-label": "노래 잇기" },
    h("div", { class: "join-head" },
      h("button", { type: "button", class: "icon-btn", id: "join-close", "aria-label": "닫기", onclick: () => close() }, icon("back")),
      h("h2", { class: "join-title", text: "노래 잇기" }),
      ctx.can && h("span", { class: "join-steps" }, undoB, redoB), pill),
    scroll, slots, menu,
    h("div", { class: "join-foot" }, playB, time, sendB));
  root.append(panel);

  const onKey = (e) => {
    if (e.key !== "Escape" || document.querySelector(".scrim")) return;
    if (lift?.on) letGo(false);
    else if (!slots.hidden) shutSlots();
    else if (menuFor) shutMenu();
    else close();
  };
  document.addEventListener("keydown", onKey);
  const sized = new ResizeObserver(() => paint());
  sized.observe(scroll);

  let open = true;
  function close() {
    if (!open) return;
    open = false;
    document.removeEventListener("keydown", onKey);
    sized.disconnect();
    cancelAnimationFrame(edge);
    panel.classList.add("closing");
    panel.inert = true;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => panel.remove(), still ? 0 : 240);
    ctx.closed();
  }

  // ---- the slot one stands in ----
  const slotNow = () => { const n = board.nowSlot(); return n && (trusted === n || slotStands(board, n)) ? n : null; };
  const slotName = (n) => board.slots().find((s) => s.n === n)?.name || `순서 ${n}`;
  /** What was changed here is kept in the slot one stands in. */
  function follow(n = slotNow()) {
    if (n && !slotStands(board, n)) ctx.keep(saveSlotOps(ctx.clock, board, n, ctx.me).ops);
    paint();
  }
  function act(made) {
    const n = slotNow();
    trusted = n;
    if (ctx.act(made)) follow(n);
    else paint();
  }

  // ---- drawing ----
  const songs = () => board.view().order.filter((i) => i.kind === "song");
  const total = () => shown.reduce((n, p) => Math.max(n, p.to), 0);

  /** The arrangement as it stands: the row, and what lies under it. */
  function standing() {
    const withs = board.withs();
    const laid = new Set(withs.map((w) => w.b));
    return { row: songs().filter((c) => !laid.has(c.id)).map((c) => c.id), withs: withs.map(({ a, b, at, color }) => ({ a, b, at, color })) };
  }
  function layOf({ row, withs }) {
    const byId = new Map(songs().map((c) => [c.id, c]));
    return layCards(row.flatMap((id) => [id, ...withs.filter((w) => w.a === id).map((w) => w.b)]).map((id) => byId.get(id)).filter(Boolean), withs);
  }

  function paint() {
    if (!open) return;
    const now = lift?.on ? lift.want : standing();
    shown = layOf(now);
    const wide = scroll.clientWidth;
    const all = total();
    CARD = Math.round(Math.max(4 * rem, Math.min(6.4 * rem, scroll.clientHeight * 0.155)));
    panel.style.setProperty("--join-card", CARD + "px");
    // First seen: all of it fits, though a short one is not blown up and a long one can still be read.
    if (!px && all && wide) px = Math.max(0.02, Math.min(0.11, (wide - 2 * rem) / all));
    const rows = shown.reduce((n, p) => Math.max(n, p.row), 0);
    const X = (ms) => ms * px + 0.75 * rem;
    field.style.width = Math.max(wide, X(all) + wide * 0.35) + "px";
    field.style.height = Math.max(scroll.clientHeight, topOf(rows + 1) + CARD + rem) + "px";
    paintRuler(X, Math.max(all, (wide - 0.75 * rem) / (px || 1)));

    const seen = new Set();
    for (const p of shown) {
      seen.add(p.card.id);
      let el = cards.querySelector(`[data-id="${p.card.id}"]`);
      if (!el) cards.append(el = makeCard(p.card.id));
      dress(el, p);
      if (lift?.on && lift.id === p.card.id) continue; // it is with the finger
      el.style.translate = `${X(p.from)}px ${topOf(p.row)}px`;
    }
    for (const el of [...cards.children]) if (!seen.has(el.dataset.id)) el.remove();
    const held = lift?.on && shown.find((p) => p.card.id === lift.id);
    spot.hidden = !held;
    if (held) Object.assign(spot.style, { translate: `${X(held.from)}px ${topOf(held.row)}px`, width: Math.max(6, (held.to - held.from) * px - 3) + "px" });
    paintLines(now, X);
    // The row that is always free: what it is for, until something lies under.
    below.hidden = !ctx.can || !shown.length;
    below.style.translate = `0 ${topOf(rows + 1)}px`;
    below.classList.toggle("near", !!lift?.on);
    field.classList.toggle("empty", !shown.length);

    const [u, r] = ctx.canStep();
    undoB.disabled = !u;
    redoB.disabled = !r;
    const n = slotNow();
    pill.replaceChildren(h("span", { text: n ? slotName(n) : "순서 칸" }), icon("down"));
    pill.classList.toggle("on", !!n);
    playB.disabled = !shown.length;
    if (sendB) sendB.disabled = !shown.length;
    if (!slots.hidden) paintSlots();
    if (menuFor && !shown.some((p) => p.card.id === menuFor)) shutMenu();
    tick();
  }

  function paintRuler(X, to) {
    const step = [1, 2, 5, 10, 15, 30, 60, 120, 300].find((s) => s * 1000 * px >= 2.6 * rem) || 600;
    const key = [step, px, Math.ceil(to / 1000 / step)].join("|");
    if (ruler.dataset.key === key) return;
    ruler.dataset.key = key;
    ruler.replaceChildren(...Array.from({ length: Math.ceil(to / 1000 / step) + 1 }, (_, i) => h("span", { style: { left: X(i * step * 1000) + "px" }, text: `${Math.floor((i * step) / 60)}:${String((i * step) % 60).padStart(2, "0")}` })));
  }

  /** The order as one straight thick line with its numbers; and a straight one down to each that sounds together. */
  function paintLines({ withs }, X) {
    const row = shown.filter((p) => p.row === 0);
    const at = new Map(shown.map((p) => [p.card.id, p]));
    const bits = [];
    row.forEach((p, i) => {
      const c = ctx.numberColor(i + 1);
      bits.push(h("i", { class: "join-run", style: { left: X(p.from) + "px", width: (p.to - p.from) * px + "px", background: c } }));
      // (The same bead as on its card and on the way that goes on from it; its sand rises as the recording is heard.)
      const n = bead(i + 1, { cls: "join-n", data: { id: p.card.id }, style: { left: X(p.from) + "px" } });
      wearBead(n, { hex: c, dark: ctx.theme() === "dark" });
      bits.push(n);
    });
    for (const w of withs) {
      const [a, b] = [at.get(w.a), at.get(w.b)];
      if (!a || !b || b.row === 0) continue;
      const x = X(b.from) + Math.min(0.9 * rem, ((b.to - b.from) * px) / 2);
      bits.push(h("i", { class: "join-down", data: { b: w.b }, style: { left: x + "px", top: topOf(0) + CARD - 2 + "px", height: topOf(b.row) - topOf(0) - CARD + 6 + "px", background: w.color || ctx.numberColor(row.indexOf(a) + 1) } })); // (the turn both have)
    }
    lines.replaceChildren(...bits);
  }

  function makeCard(id) {
    const el = h("div", { class: "join-card", role: "button", tabindex: "0", data: { id } });
    el.addEventListener("pointerdown", (e) => press(e, el, id));
    el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openMenu(id); } });
    return el;
  }

  const bytes = new WeakMap();
  function dress(el, { card, from, to }) {
    const w = Math.max(6, (to - from) * px - 3);
    el.style.width = w + "px";
    wearColor(el, ctx.colorOf(card), ctx.theme());
    el.classList.toggle("muted", !!card.muted);
    el.classList.toggle("slim", w < 4.2 * rem);
    el.classList.toggle("chosen", menuFor === card.id);
    const key = [ctx.nameOf(card), card.speed || 1].join("|");
    if (el.dataset.key === key && el.data === card.data) return;
    el.dataset.key = key;
    el.data = card.data;
    if (!bytes.has(card.data)) bytes.set(card.data, fromBase64(card.data.peaks || ""));
    el.setAttribute("aria-label", `${ctx.nameOf(card)}, ${lengthText(to - from)}`);
    el.replaceChildren(
      h("span", { class: "join-card-head" }, h("span", { class: "join-name", text: ctx.nameOf(card) }), (card.speed || 1) !== 1 && h("b", { class: "speed-badge", text: card.speed + "×" }), h("span", { class: "join-len", text: lengthText(to - from) })),
      voiceView(bytes.get(card.data), 0, card.data.dur, { cls: "join-wave", speed: card.speed || 1, had: el.querySelector(".rec-wave"), timeline: true }));
  }

  // ---- a card in hand ----
  const edges = () => scroll.getBoundingClientRect();
  function press(e, el, id) {
    if (e.button > 0 || lift || pinch) return;
    const r = el.getBoundingClientRect();
    lift = { id, el, pointer: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, on: false, mouse: e.pointerType === "mouse", timer: 0 };
    if (ctx.can && !lift.mouse) lift.timer = setTimeout(() => raise(), HOLD_MS);
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", cancel);
  }
  function raise() {
    if (!lift || lift.on || !shown.some((p) => p.card.id === lift.id)) return;
    shutMenu();
    shutSlots();
    lift.on = true;
    lift.want = lift.was = standing();
    lift.el.classList.add("lifted");
    panel.classList.add("lifting");
    ctx.buzz();
    aim();
    edgeRun();
  }
  function move(e) {
    if (!lift || e.pointerId !== lift.pointer) return;
    lift.x = e.clientX;
    lift.y = e.clientY;
    if (!lift.on) {
      if (Math.hypot(lift.x - lift.startX, lift.y - lift.startY) < 8) return;
      if (lift.mouse && ctx.can) raise();
      else return drop(); // it is a scroll
    }
    aim();
  }
  /** Where the card in hand would go if let go now; the others make room. */
  function aim() {
    const box = field.getBoundingClientRect();
    const left = lift.x - lift.dx - box.left;
    const top = lift.y - lift.dy - box.top;
    lift.el.style.translate = `${left}px ${top}px`;
    const id = lift.id;
    const mine = lift.was.withs.filter((w) => w.a === id);
    const others = lift.want.row.filter((x) => x !== id);
    const withs = lift.was.withs.filter((w) => w.a !== id && w.b !== id);
    let want;
    if (lift.y - box.top < topOf(1) - 0.5 * rem || !others.length) {
      // Past the middle of another, as they stand now, it goes to its other side.
      const at = new Map(shown.map((p) => [p.card.id, p]));
      const X = (ms) => ms * px + 0.75 * rem;
      const finger = lift.x - box.left;
      const k = others.filter((x) => at.has(x) && X((at.get(x).from + at.get(x).to) / 2) < finger).length;
      want = { row: [...others.slice(0, k), id, ...others.slice(k)], withs: [...withs, ...mine] };
    } else {
      const base = layOf({ row: others, withs }).filter((p) => p.row === 0);
      let from = Math.max(0, (left - 0.75 * rem) / px);
      // Near where another starts, it starts just then.
      const starts = [...base.map((p) => p.from), base.at(-1).to];
      const near = starts.reduce((a, b) => (Math.abs(b - from) < Math.abs(a - from) ? b : a));
      if (Math.abs(near - from) * px <= SNAP_PX) from = near;
      const host = base.filter((p) => p.from <= from + 0.5).at(-1);
      const at = Math.round(Math.min(from - host.from, host.to - host.from));
      const old = lift.was.withs.find((w) => w.b === id);
      // What lay under it goes along, under the same one.
      want = { row: others, withs: [...withs, { a: host.card.id, b: id, at, color: old?.color ?? null }, ...mine.map((w) => ({ ...w, a: host.card.id, at: at + w.at }))] };
    }
    const said = JSON.stringify(want);
    if (said !== lift.said) {
      if (lift.said && (want.row.length !== lift.want.row.length || want.row.indexOf(id) !== lift.want.row.indexOf(id))) ctx.buzz();
      lift.said = said;
      lift.want = want;
      paint();
    }
  }
  /** At a side of the window the row goes on under the finger. */
  let edge = 0;
  function edgeRun() {
    cancelAnimationFrame(edge);
    const go = () => {
      if (!lift?.on) return;
      const r = edges();
      const by = lift.x < r.left + 36 ? -7 : lift.x > r.right - 36 ? 7 : 0;
      if (by) {
        const was = scroll.scrollLeft;
        scroll.scrollLeft += by;
        if (scroll.scrollLeft !== was) aim();
      }
      edge = requestAnimationFrame(go);
    };
    edge = requestAnimationFrame(go);
  }
  function drop() {
    clearTimeout(lift?.timer);
    cancelAnimationFrame(edge);
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", up);
    removeEventListener("pointercancel", cancel);
    const was = lift;
    lift = null;
    return was;
  }
  function letGo(keep) {
    const was = drop();
    was.el.classList.remove("lifted");
    panel.classList.remove("lifting");
    if (keep && was.said !== JSON.stringify(was.was)) act(arrangeOps(ctx.clock, board, { order: was.want.row, withs: was.want.withs }, ctx.me));
    else paint();
  }
  function up(e) {
    if (!lift || e.pointerId !== lift.pointer) return;
    if (lift.on) return void letGo(true);
    const { id } = drop();
    if (menuFor === id) shutMenu();
    else openMenu(id);
  }
  function cancel(e) {
    if (!lift || e.pointerId !== lift.pointer) return;
    if (lift.on) letGo(false);
    else drop();
  }
  // A card in hand holds the window still; two fingers bring it nearer or farther, about where they are.
  const spread = (t) => Math.abs(t[0].clientX - t[1].clientX) + Math.abs(t[0].clientY - t[1].clientY) || 1;
  scroll.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 2) return;
    if (lift?.on) letGo(false);
    else if (lift) drop();
    const mid = (e.touches[0].clientX + e.touches[1].clientX) / 2;
    pinch = { from: spread(e.touches), px, ms: (mid - field.getBoundingClientRect().left - 0.75 * rem) / px };
    panel.classList.add("zooming");
  }, { passive: true });
  scroll.addEventListener("touchmove", (e) => {
    if (lift?.on || pinch) e.preventDefault();
    if (!pinch || e.touches.length !== 2) return;
    zoomTo(pinch.px * (spread(e.touches) / pinch.from), (e.touches[0].clientX + e.touches[1].clientX) / 2, pinch.ms);
  }, { passive: false });
  for (const kind of ["touchend", "touchcancel"]) scroll.addEventListener(kind, (e) => {
    if (!pinch || e.touches.length > 0) return;
    pinch = null;
    panel.classList.remove("zooming");
  });
  scroll.addEventListener("wheel", (e) => {
    if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    panel.classList.add("zooming");
    zoomTo(px * Math.exp(-e.deltaY * 0.0016), e.clientX, (e.clientX - field.getBoundingClientRect().left - 0.75 * rem) / px);
    clearTimeout(wheelEnd);
    wheelEnd = setTimeout(() => panel.classList.remove("zooming"), 120);
  }, { passive: false });
  let wheelEnd = 0;
  function zoomTo(next, x, ms) {
    px = Math.max(PX_MIN, Math.min(PX_MAX, next));
    paint();
    scroll.scrollLeft = ms * px + 0.75 * rem - (x - edges().left);
    if (menuFor) placeMenu();
  }
  // A tap on the window itself: what is open closes, else the line comes there and ▶ goes on from it.
  field.addEventListener("click", (e) => {
    if (e.target.closest(".join-card")) return;
    if (menuFor || !slots.hidden) { shutMenu(); return void shutSlots(); }
    if (!shown.length) return;
    line = Math.max(0, Math.min(total(), (e.clientX - field.getBoundingClientRect().left - 0.75 * rem) / px));
    if (line * px < SNAP_PX) line = 0;
    const was = ctx.sound();
    if (was) { ctx.stop(); ctx.play(songs(), board.withs(), line); }
    tick();
  });

  // ---- one card's menu ----
  function openMenu(id) {
    shutSlots();
    menuFor = id;
    const w = board.withs().find((x) => x.b === id);
    const act1 = (label, name, fn, idOf) => h("button", { type: "button", class: "join-act", id: idOf, onclick: fn }, icon(name), h("span", { text: label }));
    const swatches = h("div", { class: "join-colors", hidden: true }, [null, ...PALETTE.map((_, i) => memberColor(i, "light"))].map((c) => h("button", { type: "button", class: "join-color" + ((w?.color ?? null) === c ? " on" : ""), "aria-label": c ? "줄 색" : "원래 색", style: { "--c": c || ctx.colorOf(board.item(id)) }, text: c ? "" : "원래", onclick: () => { shutMenu(); act(lineColorOps(ctx.clock, board, w.id, c)); } })));
    menu.replaceChildren(
      h("div", { class: "join-acts" },
        act1("이것만", "play", () => { shutMenu(); ctx.playOne(id); }, "join-one"),
        ctx.can && w && act1("같이 풀기", "ordered", () => { shutMenu(); apart(id); }, "join-apart"),
        ctx.can && w && act1("줄 색", "palette", () => { swatches.hidden = !swatches.hidden; placeMenu(); }, "join-color")),
      swatches);
    menu.hidden = false;
    paint();
    placeMenu();
  }
  function placeMenu() {
    const el = cards.querySelector(`[data-id="${menuFor}"]`);
    if (!el || menu.hidden) return;
    const [r, p, s] = [el.getBoundingClientRect(), panel.getBoundingClientRect(), edges()];
    const mid = (Math.max(r.left, s.left) + Math.min(r.right, s.right)) / 2;
    menu.style.left = Math.max(8, Math.min(p.width - menu.offsetWidth - 8, mid - p.left - menu.offsetWidth / 2)) + "px";
    menu.style.top = Math.min(r.bottom + 6, s.bottom - menu.offsetHeight - 4) - p.top + "px";
  }
  function shutMenu() {
    if (!menuFor) return;
    menuFor = null;
    menu.hidden = true;
    for (const el of cards.children) el.classList.remove("chosen");
  }
  scroll.addEventListener("scroll", () => placeMenu(), { passive: true });
  /** 같이 풀기: it comes into the row, right after the one it sounded with. */
  function apart(id) {
    const { row, withs } = standing();
    const w = withs.find((x) => x.b === id);
    const k = row.indexOf(w.a) + 1;
    act(arrangeOps(ctx.clock, board, { order: [...row.slice(0, k), id, ...row.slice(k)], withs: withs.filter((x) => x !== w) }, ctx.me));
  }

  // ---- the slots, dropping down from the head ----
  let count = SLOTS;
  let opened = null; // the slot whose tools are out
  let naming = null;
  function openSlots() {
    shutMenu();
    count = Math.max(SLOTS, ...board.slots().map((s) => s.n));
    opened = naming = null;
    slots.hidden = false;
    pill.classList.add("open");
    paintSlots();
  }
  function shutSlots() {
    if (slots.hidden) return;
    slots.hidden = true;
    pill.classList.remove("open");
  }
  function paintSlots() {
    if (naming && document.activeElement?.id === "join-name-input") return;
    const saved = new Map(board.slots().map((s) => [s.n, s]));
    const here = slotNow();
    slots.replaceChildren(...Array.from({ length: count }, (_, i) => i + 1).map((n) => {
      const s = saved.get(n);
      const list = s ? slotOrder(board, n) : [];
      const withs = s ? slotWiths(board, n) : [];
      const long = layCards(list, withs).reduce((m, p) => Math.max(m, p.to), 0);
      const goTo = () => {
        if (s) {
          trusted = n;
          if (here !== n || !slotStands(board, n)) ctx.act(useSlotOps(ctx.clock, board, n, ctx.me));
        } else {
          // (Joined on the board as it is kept: the lines go by 되돌리기, the slot stays.)
          ctx.act(orderSlotOps(ctx.clock, board, n, ctx.me));
          trusted = n;
          ctx.say(`지금 순서를 ${n}번에 담았어요. 이제 여기서 바꾸면 ${n}번에 담겨요`);
        }
        line = 0;
        shutSlots();
        paint();
      };
      return h("div", { class: "join-slot" + (here === n ? " on" : "") + (s ? "" : " bare"), data: { n: String(n) } },
        h("div", { class: "join-slot-line" },
          h("button", { type: "button", class: "join-slot-go", id: "join-go-" + n, disabled: !s && !ctx.can, onclick: goTo },
            h("b", { class: "join-slot-n", text: String(n) }),
            h("span", { class: "join-slot-name", text: s ? slotName(n) : "비어 있어요" }),
            h("span", { class: "join-slot-what", text: s ? `${list.length}곡 · ${lengthText(long)}` : ctx.can ? "지금 순서 담기" : "" })),
          s && list.length > 0 && h("button", { type: "button", class: "icon-btn", id: "join-hear-" + n, "aria-label": `${slotName(n)} 듣기`, onclick: () => ctx.play(list, withs, 0, true) }, icon(ctx.sound() ? "pause" : "play")),
          s && ctx.can && h("button", { type: "button", class: "icon-btn", id: "join-more-" + n, "aria-label": `${slotName(n)} 더 보기`, "aria-expanded": String(opened === n), onclick: () => { opened = opened === n ? null : n; naming = null; paintSlots(); } }, icon("more"))),
        opened === n && s && (naming === n ? nameField(n, s) : h("div", { class: "join-slot-acts" },
          h("button", { type: "button", class: "chip", id: "join-name-" + n, text: "이름", onclick: () => { naming = n; paintSlots(); slots.querySelector("input")?.focus(); } }),
          h("button", { type: "button", class: "chip", id: "join-copy-" + n, text: "복제", onclick: () => copySlot(s) }),
          list.length > 0 && h("button", { type: "button", class: "chip", id: "join-send-" + n, text: "노래 방으로", onclick: () => ctx.send(list, withs) }),
          h("button", { type: "button", class: "chip", id: "join-empty-" + n, text: "비우기", onclick: () => { opened = null; ctx.act(emptySlotOps(ctx.clock, board, n, ctx.me)); paint(); } }))));
    }), ...(count < 9 ? [h("button", { type: "button", class: "join-slot-more", id: "join-slot-more", onclick: () => { count++; paintSlots(); } }, icon("plus"), h("span", { text: "칸 더" }))] : []));
  }
  function nameField(n, s) {
    const input = h("input", { class: "input", id: "join-name-input", value: s.name || "", maxlength: "30", placeholder: `순서 ${n}`, "aria-label": "순서 이름" });
    let over = false;
    const done = () => {
      if (over) return;
      over = true;
      naming = opened = null;
      const name = input.value.trim();
      if (name !== (s.name || "")) ctx.keep(nameSlotOps(ctx.clock, board, n, name, ctx.me).ops);
      input.blur();
      paint();
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) done(); });
    input.addEventListener("blur", done);
    return h("div", { class: "join-slot-acts" }, input);
  }
  function copySlot(s) {
    const used = new Set(board.slots().map((x) => x.n));
    const n = Array.from({ length: 9 }, (_, i) => i + 1).find((k) => !used.has(k));
    if (!n) return void ctx.say("순서는 9개까지 담아요");
    ctx.clock.atLeast(board.maxN);
    ctx.keep([{ t: "slot", id: ctx.clock.next(), n, pairs: s.pairs, withs: s.withs, by: ctx.me, name: ((s.name || `순서 ${s.n}`) + " 복사").slice(0, 30) }]);
    count = Math.max(count, n);
    opened = null;
    paint();
  }

  // ---- sound ----
  function togglePlay() {
    if (ctx.sound()) return void ctx.stop();
    if (line >= total() - 50) line = 0;
    ctx.play(songs(), board.withs(), line);
  }
  /** Where it sounds now: the line in the window, each card lit while it does. */
  function tick() {
    if (!open) return;
    const now = ctx.sound();
    const lit = new Map();
    let at = null;
    for (const s of now?.cards || []) {
      const p = shown.find((x) => x.card.id === s.id);
      if (!p) continue;
      lit.set(s.id, s.at);
      if (at === null || p.row === 0) at = p.from + s.at;
    }
    for (const el of cards.children) {
      const on = lit.has(el.dataset.id);
      el.classList.toggle("playing", on);
      const p = on && shown.find((x) => x.card.id === el.dataset.id);
      if (on || el.heardOn) el.querySelector(".rec-wave")?.heard?.(p ? lit.get(el.dataset.id) / Math.max(1, cardLength(p.card)) : 0);
      el.heardOn = on;
    }
    for (const n of lines.querySelectorAll(".join-n")) {
      const p = at === null ? null : shown.find((x) => x.card.id === n.dataset.id);
      fillBead(n, p ? (at - p.from) / Math.max(1, p.to - p.from) : 0);
    }
    const x = (at ?? line) * px + 0.75 * rem;
    playline.hidden = !shown.length;
    playline.style.translate = `${x}px 0`;
    playline.classList.toggle("on", at !== null);
    time.textContent = shown.length ? `${lengthText(at ?? line)} / ${lengthText(total())}` : "";
    const name = now ? "pause" : "play";
    if (playB.dataset.icon !== name) {
      playB.dataset.icon = name;
      playB.replaceChildren(icon(name));
      playB.setAttribute("aria-label", now ? "멈춤" : "이 순서로 듣기");
      if (!slots.hidden) paintSlots();
    }
    // It goes along with the sound, unless a hand is on it.
    if (at !== null && !lift && !pinch) {
      const w = scroll.clientWidth;
      if (x < scroll.scrollLeft || x > scroll.scrollLeft + w * 0.92) scroll.scrollLeft = x - w * 0.2;
    }
  }

  paint();
  return { close, paint, tick, el: panel };
}
