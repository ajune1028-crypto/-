// The look of the house changed: it spreads from where it was pressed (the owner, 26 December: "색글라스 느낌으로 그게 적용되었다는 그런 삐링
// 뾰로롱… 모래 느낌으로 그 스프레드 그런 느낌으로다가 가고 뿅"; and of grains drawn over the screen: "단순히 저딴 텍스쳐로 표현되면 안 되는 것").
// Why it moves: one sees what has changed (all of the glass) and what changed it (the piece pressed).
//
// Nothing is laid over the house and no picture is taken of it. Each thing on it goes on wearing the old look until the new one's front is
// there, and then puts on the new one, once. What lies under them all, the light of the halves and a window's paper, is there twice for that
// moment, as it was and, in a round that grows, as it is, thinning out softly into what was; and sand of my colour rides on its front
// (ui/sand.js). All that is large only grows, which a
// phone's graphics chip does by itself; nothing is painted anew on the way. (27 December, the owner's phone: first the browser's own picture of
// the page was not drawn there, black; then, with moving masks, a whole window's paper was not: "잠깐 그 방들이나 그런 것들이 찌직거리는",
// "애니메이션도 안부드럽고". So: no mask, no picture, nothing that has to be ready in time.)

import { h } from "./dom.js";
import { stepsOf, whereMet, reachedAt } from "./wave.js";
import { sandOf, readySand, wayOf } from "./sand.js";

const MS = 640;
const TURNS = 4; // in so many goes the things turn (each has the whole page looked at again)
const RIM = 0.9; // of the edge's half: there the round ends
const root = document.documentElement;

/** A colour as the page works it out: [red, green, blue]. (Read from the style, not from a picture: that would have to come back from the graphics chip.) */
function rgbOf(probe, colour) {
  probe.style.color = colour;
  const said = getComputedStyle(probe).color;
  const n = (said.match(/-?[\d.]+(?:e-?\d+)?/g) || [0, 0, 0]).map(Number);
  return (said.startsWith("color(") ? n.slice(0, 3).map((v) => v * 255) : n.slice(0, 3)).map((v) => Math.round(Math.min(255, Math.max(0, v))));
}
/** What is new thins out into what was: laid round the round. Smooth all through, so it may be made as large as one likes. */
function edgeOf([red, green, blue]) {
  const n = 256;
  const el = h("canvas", { width: n, height: n });
  const c = el.getContext("2d");
  // (Its own red, green and blue all through: a colour that thins out into "transparent" goes grey on the way.)
  const thin = (a) => `rgba(${red}, ${green}, ${blue}, ${a.toFixed(3)})`;
  const g = c.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  for (const [at, a] of [[0, 0], [RIM - 0.04, 0], [RIM - 0.008, 1]]) g.addColorStop(at, thin(a));
  for (let i = 0; i <= 8; i++) g.addColorStop(RIM + ((1 - RIM) * i) / 8, thin((1 - i / 8) ** 2 * (1 + i / 4)));
  c.fillStyle = g;
  c.fillRect(0, 0, n, n);
  return el;
}
/** The light that goes with it over all: hardly there within, clear at the front. */
function lightOf(hex) {
  const n = 384;
  const el = h("canvas", { class: "light-run", width: n, height: n, "aria-hidden": "true" });
  const c = el.getContext("2d");
  const g = c.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  for (const [at, colour] of [[0, hex + "00"], [0.5, hex + "00"], [0.82, hex + "1e"], [0.93, "#ffffff40"], [1, "#ffffff00"]]) g.addColorStop(at, colour);
  c.fillStyle = g;
  c.fillRect(0, 0, n, n);
  return el;
}

/** The names of all that a look is made of: what the page's own rules, and theme.js, say of it as a whole. */
let names = null;
function lookNames() {
  if (names) return names;
  const found = new Set([...root.style].filter((n) => n.startsWith("--")));
  const read = (rules) => {
    for (const r of rules) {
      if (r.selectorText?.includes(":root") && /:root[^\s,]*(,|$)/.test(r.selectorText)) for (const n of r.style) if (n.startsWith("--")) found.add(n);
      if (!r.selectorText && r.cssRules) read(r.cssRules);
    }
  };
  for (const sheet of document.styleSheets) {
    try { read(sheet.cssRules); } catch { /* not ours to read */ }
  }
  for (const n of ["--k", "--text-scale"]) found.delete(n);
  names = [...found];
  return names;
}
/** A colour is about to spread: its sand is made now, before anything moves. */
export const readyFor = (light) => { if (!matchMedia("(prefers-reduced-motion: reduce)").matches) sandOf(light, isDark()); };
const isDark = () => getComputedStyle(root).colorScheme.includes("dark") || root.dataset.theme === "dark";
/** Made before it is wanted, when there is nothing else to do. */
export const readySpread = () => (window.requestIdleCallback || ((f) => setTimeout(f, 300)))(() => { lookNames(); readySand(); });

let held = null; // the page's rules for what still wears an old look
let nth = 0;
/** What wears the look of now goes on wearing it: { name (a class), wear(what of it is no variable), drop() }. */
function holdLook() {
  if (!held?.isConnected) document.head.append((held = h("style", {})));
  const name = "was-" + (nth = (nth + 1) % 60);
  const now = getComputedStyle(root);
  const all = lookNames().map((n) => [n, now.getPropertyValue(n)]).filter(([, v]) => v);
  // (Whatever has a rule of its own for one of these keeps to that; of two old looks the older is worn.)
  held.sheet.insertRule(`:where(.${name}) { ${all.map(([n, v]) => n + ":" + v).join(";")} }`, 0);
  const rule = held.sheet.cssRules[0];
  const mine = [rule];
  return {
    name,
    ink: (colour) => rule.style.setProperty("color", colour),
    /** A movement that goes with it, by a css rule. */
    move(css) {
      held.sheet.insertRule(css, held.sheet.cssRules.length);
      mine.push(held.sheet.cssRules[held.sheet.cssRules.length - 1]);
    },
    drop() {
      for (const r of mine) {
        const at = [...(held?.sheet?.cssRules || [])].indexOf(r);
        if (at >= 0) held.sheet.deleteRule(at);
      }
    },
  };
}

/** The things on the screen, large ones and what is in them each for itself: [el, how far it is from there]. */
function things(x, y, lying) {
  const grounds = new Set(lying.map((g) => g.into));
  const found = [];
  const [W, H] = [innerWidth, innerHeight];
  const walk = (of) => {
    for (const el of of.children) {
      if (el.matches(".ground-turn, .light-run, .light-hit, script, style")) continue;
      const r = el.getBoundingClientRect();
      const bare = r.width < 1 || r.height < 1;
      if (!bare && (r.bottom < 0 || r.right < 0 || r.top > H || r.left > W)) continue;
      const size = bare ? Infinity : r.width * r.height;
      if (size < W * H * 0.45 && !grounds.has(el)) {
        // (To its near side and a little into it: something wide does not wait for its middle.)
        const near = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
        const middle = Math.hypot((r.left + r.right) / 2 - x, (r.top + r.bottom) / 2 - y);
        found.push([el, near + Math.min(middle - near, 46)]);
      }
      if (size > 2600 && !el.ownerSVGElement && el.localName !== "svg") walk(el);
    }
  };
  walk(document.body);
  return found;
}

/**
 * What lies under it all, every paper large enough to be seen turning: each { into, box(): where, read(): how it is painted now, edge(that): the one
 * colour nearest to it, line(): of a window, how far down it is }. In a room too (the owner, 1 and 2 January, of choosing a colour there: "홈화면처럼 색깔이
 * 안바뀌는 문제가 있어", "똑같은걸 가져다가"): the room's 설정 lies on a sheet, which was none of these, so its paper was changed at once and only a ring went over.
 */
function grounds() {
  const found = [];
  const app = document.getElementById("app");
  for (const f of document.querySelectorAll(".field")) {
    found.push({ into: f, kind: "", read: () => {
      const cs = getComputedStyle(f, "::before");
      return { backgroundColor: getComputedStyle(app).backgroundColor, image: cs.backgroundImage, opacity: cs.opacity };
    }, edge: (is) => `color-mix(in srgb, ${getComputedStyle(f).getPropertyValue("--sky").trim() || is.backgroundColor} 34%, ${is.backgroundColor})` });
  }
  for (const s of document.querySelectorAll(".sky")) {
    const [back, paper] = [s.querySelector(".sky-back"), s.querySelector(".sky-paper")];
    // (Its paper begins softly, behind a mask: nothing that moves is put in there. It is painted the same before it.)
    if (paper) found.push({ into: s, kind: " of-sky", after: back, read: () => ({ turn: getComputedStyle(paper).backgroundColor }), edge: (is) => is.turn, line: () => s.querySelector(".sky-move").getBoundingClientRect().bottom });
  }
  for (const p of document.querySelectorAll(".scrim:not(.sky-sheet, .closing) > .panel")) {
    const [own, dark] = [getComputedStyle(p), getComputedStyle(p.parentElement)];
    found.push({ into: p, kind: " of-sheet", read: () => ({ image: own.backgroundImage, color: own.backgroundColor, under: [getComputedStyle(app).backgroundColor, dark.backgroundColor] }),
      edge: (is) => { const all = is.image.match(/(?:rgba?|color|oklch|oklab)\([^()]*\)/g) || [is.color]; return `color-mix(in srgb, ${all[0]}, ${all.at(-1)})`; },
      box: () => { const r = p.getBoundingClientRect(); return new DOMRect(r.left + p.clientLeft, r.top + p.clientTop, p.clientWidth, p.clientHeight); },
      line: () => p.getBoundingClientRect().bottom });
  }
  return found;
}
/**
 * One of them painted, as it was or (`now`) as it is. What one sees a little through has, as it is now, all that is under it there as well: else what was
 * shone through the new one for as long as it turned. (A window begins softly at its head: there the new one alone is there, the old one goes as the
 * front passes, `.turn-head`. Before, light became dark with a pale strip across the top: the owner, 1 January, "저기 위에… 나오는 형상이 있거든".)
 */
function painted(cls, { turn, image, opacity, under, color, ...style }, now) {
  if (turn) return h("i", { class: cls, style: { "--turn": turn } }, h("i", { class: "turn-head" }), h("i", { class: "turn-rest" }));
  return h("i", { class: cls, style }, now && under?.map((c) => h("i", { style: { backgroundColor: c } })), image || color ? h("i", { style: { backgroundImage: image, backgroundColor: color || "", opacity: opacity ?? "" } }) : null);
}
const HEAD = 1.1; // rem: as .sky-row begins (theme.css)

/** Two of them run into each other there: light goes out from it, of both. */
function meet({ x, y }, one, other) {
  const el = h("div", { class: "light-hit", "aria-hidden": "true", style: { left: x + "px", top: y + "px", "--light": one, "--light-2": other } });
  document.body.append(el);
  el.animate([{ transform: "scale(0.12)", opacity: 0 }, { transform: "scale(0.4)", opacity: 1, offset: 0.25 }, { transform: "scale(1)", opacity: 0 }], { duration: 460, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)", fill: "both" }).finished
    .then(() => el.remove(), () => el.remove());
}

// Those that are going, the oldest first. One chosen while another is still spreading sets out from its own place, faster: what the first has
// turned and what it has not reached yet it eats alike, and where it comes up with the first one's front the two run into each other (the
// owner, 26 December: "파란색이 그쪽부터 다시 먹고… 부딪히고 막 잠식당하고").
let going = [];

/** apply(): makes the change. el: what was pressed. light: the colour of the light that passes (#rrggbb). */
export function spreadFrom(el, apply, light) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden || !el.animate) return void apply();
  const b = el.getBoundingClientRect();
  const x = b.left + b.width / 2;
  const y = b.top + b.height / 2;
  // As it is now: all of this is read before anything is changed.
  const lying = grounds();
  const were = going.length ? [] : lying.map((g) => g.read());
  const boxes = lying.map((g) => g.box?.() || g.into.getBoundingClientRect());
  const head = Math.round(HEAD * (parseFloat(getComputedStyle(root).fontSize) || 16));
  const on = things(x, y, lying);
  const theme = root.dataset.theme;
  const ink = getComputedStyle(document.body).color;
  const before = going.at(-1);
  const at = performance.now();
  const ms = before ? Math.max(300, (before.at + before.ms - at) * 0.85) : MS;
  const w = { x, y, at, ms, begin: Math.max(8, b.width * 0.6), end: Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) * 1.06 + 24, colour: light, turns: [], timers: [] };
  const steps = stepsOf(w);
  const look = holdLook();
  // (Every rule goes in before the look changes: the page is worked out anew once, not twice.)
  const ride = "ride-" + look.name;
  look.move(wayOf(ride, steps.map((s) => ({ far: s.size * w.end, offset: s.offset }))));
  // (Each turns at once: no colour of its own fades over besides, at every moment anew.)
  for (const [t] of on) t.classList.add(look.name, "turns");
  apply();
  if (root.dataset.theme !== theme) look.ink(ink);
  const are = lying.map((g) => g.read());
  const probe = h("i", { hidden: true });
  document.body.append(probe);
  const edges = lying.map((g, i) => rgbOf(probe, g.edge(are[i])));
  probe.remove();

  const grow = (n, whole = 1) => n.animate(steps.map((s) => ({ transform: `scale(${(s.size * whole).toFixed(5)})`, offset: s.offset })), { duration: ms, fill: "both" });
  const dark = isDark();
  const sand = sandOf(light, dark);
  lying.forEach((g, i) => {
    const r = boxes[i];
    const [px, py] = [x - r.left, y - r.top];
    let turn = g.into.querySelector(":scope > .ground-turn:not(.gone)");
    if (!turn) {
      turn = h("div", { class: "ground-turn" + g.kind, "aria-hidden": "true", style: { "--head": head + "px" } }, were[i] && painted("was", were[i]));
      // (A sheet may be scrolled: the turn lies where its paper is seen.)
      if (g.box) Object.assign(turn.style, { top: g.into.scrollTop + "px", height: r.height + "px" });
      if (g.after) g.after.after(turn);
      else g.into.prepend(turn);
      // (Its own paper is not painted meanwhile: it is there already, as it was and as it is.)
      g.into.classList.add("turning");
    }
    // What is at its head already goes as the front passes there, from its nearest place to its farthest.
    if (g.after) {
      const near = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.top - head));
      const far = Math.max(...[r.left, r.right].flatMap((a) => [r.top, r.top + head].map((b) => Math.hypot(a - x, b - y))));
      const [from, to] = [near, far].map((d) => Math.min(1, reachedAt(w, d) / ms));
      for (const old of turn.querySelectorAll(".turn-head")) old.animate([{ opacity: 1 }, { opacity: 1, offset: from }, { opacity: 0, offset: to }, { opacity: 0 }], { duration: ms, fill: "both" });
    }
    const out = { left: px - w.end + "px", top: py - w.end + "px", width: 2 * w.end + "px", height: 2 * w.end + "px" };
    const inner = painted("is", are[i], true);
    Object.assign(inner.style, { left: w.end - px + "px", top: w.end - py + "px", width: r.width + "px", height: r.height + "px", transformOrigin: `${px}px ${py}px` });
    const round = h("i", { class: "round", style: out }, inner);
    const ring = edgeOf(edges[i]);
    Object.assign(ring.style, out);
    // (Where a window lies over it nothing of it is seen: no sand is sent there.)
    const seen = { left: Math.max(0, r.left), top: Math.max(0, r.top), right: Math.min(innerWidth, r.right), bottom: Math.min(innerHeight, r.bottom) };
    const lids = g.kind ? [] : boxes.filter((b, n) => lying[n].kind && b.left <= seen.left + 1 && b.right >= seen.right - 1).map((b) => ({ top: b.top, bottom: lying[boxes.indexOf(b)].line() }));
    let open = [seen];
    for (const lid of lids) open = open.flatMap((o) => [{ ...o, bottom: Math.min(o.bottom, lid.top) }, { ...o, top: Math.max(o.top, lid.bottom) }]);
    open = open.filter((o) => o.bottom - o.top > 2 && o.right - o.left > 2).map((o) => ({ left: o.left - r.left, right: o.right - r.left, top: o.top - r.top, bottom: o.bottom - r.top }));
    const over = h("i", { class: "sands" }, sand({ x: px, y: py, open, ride, ms, many: g.kind ? 15 : 24 }));
    // (The ring is as thick as the paper: at a window's soft head it would be a strip of its own.)
    const rest = g.after ? h("i", { class: "turn-below" }, ring) : ring;
    if (g.after) ring.style.top = parseFloat(out.top) - head + "px";
    turn.append(round, rest, over);
    grow(round);
    grow(ring, 1 / RIM);
    inner.animate(steps.map((s) => ({ transform: `scale(${(1 / s.size).toFixed(5)})`, offset: s.offset })), { duration: ms, fill: "both" });
    w.turns.push({ turn, into: g.into, soft: !!g.box, layers: [round, rest, over] });
  });
  // The things turn as it comes to them.
  const bands = new Map();
  const reach = Math.max(1, ...on.map(([, far]) => reachedAt(w, far)));
  for (const [t, far] of on) {
    const when = Math.round(((Math.floor(Math.min(0.999, reachedAt(w, far) / reach) * TURNS) + 0.5) / TURNS) * reach);
    if (!bands.has(when)) bands.set(when, []);
    bands.get(when).push(t);
  }
  const older = () => going.slice(0, going.indexOf(w) + 1).map((o) => o.look.name);
  const worn = (list) => { const off = older(); for (const t of list) t.classList.remove(...off); };
  w.look = look;
  w.done = () => { worn(on.map(([t]) => t)); look.drop(); };
  // (The light keeps with its edge, over all.)
  w.light = lightOf(light);
  Object.assign(w.light.style, { left: x - w.end + "px", top: y - w.end + "px", width: 2 * w.end + "px", height: 2 * w.end + "px" });
  document.body.append(w.light);
  const run = grow(w.light, 1.06);
  w.light.animate([{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], { duration: ms, fill: "both" });
  going.push(w);
  // (The front sets out with its first picture, which may take the graphics chip a moment: all the rest is counted from there.)
  run.ready.then(() => {
    if (!going.includes(w)) return;
    w.at = performance.now() - Math.max(0, (document.timeline.currentTime ?? 0) - (run.startTime ?? 0));
    const after = (when, f) => w.timers.push(setTimeout(f, Math.max(0, w.at + when - performance.now())));
    for (const [when, list] of bands) after(when, () => worn(list));
    const met = before && going.includes(before) && whereMet(before, w);
    if (met) after(met.at - w.at, () => { if (going.includes(before)) meet(met, before.colour, light); });
  }, () => {});
  const end = () => {
    if (!going.includes(w)) return;
    // It has eaten all that came before it; and if no other has set out since, all of it is as it is now.
    for (const o of going.slice(0, going.indexOf(w) + 1)) {
      o.timers.forEach(clearTimeout);
      o.done();
      o.light.remove();
      for (const { layers, soft } of o.turns) if (o !== w || (going.at(-1) === w && !soft)) for (const l of layers) l.remove();
    }
    if (going.at(-1) === w) {
      for (const { turn, into, soft } of w.turns) {
        into.classList.remove("turning");
        // (What is really under a sheet is not quite what was painted for it: the one gives way to the other.)
        turn.classList.add("gone");
        if (soft) turn.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "both" }).finished.then(() => turn.remove(), () => turn.remove());
        else turn.remove();
      }
      for (const t of document.querySelectorAll(".turns")) t.classList.remove("turns");
    }
    else for (const { layers } of w.turns) for (const l of layers.slice(1)) l.remove();
    const rest = going.slice(going.indexOf(w) + 1);
    going = rest;
  };
  run.finished.then(end, end);
}
