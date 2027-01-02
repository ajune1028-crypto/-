// The houses a held room can go into, as a small planet rising from the bottom of the screen with my
// houses built on it (the owner, 21 November: "그 원형은 행성이야… 거기에 집이 지어진 거야", "한 세계가
// 나오듯 그 선들이 나오면서 원형이 나오는데… 큰 원의 3분의 1", "1번 집이 먼저 가운데… 오른쪽으로",
// "플러스 버튼은 1번 방 옆에", "행성을 스크롤하면 그 원이 돌아가면서", "넣어짐 당하는 그 집이… 좀 커짐",
// "힐링받게 간결하면서도 디테일에서 좋은 느낌"). Its rings draw themselves out from the top to both
// sides, then the houses grow up out of the ground from the middle out. Drawn onto a house the room
// goes in (held near either end, the planet turns to bring more houses); let go without moving, it
// stays for a tap on a house, and a finger sliding along it turns it (outside, it closes). While the
// room is still held, another finger slides it round (the owner, 27 November: "그 행성 그 원 나올 때 내
// 손가락으로도 스크롤 할 수 있게"; as a phone's home screen turns its pages under an icon one finger
// holds). A house grows a little as the room comes near and takes it from close by, not only right
// over it ("조금만 근처에 다가가도 크기가 키워져서… 포함 범위가 너무 작기도 하고").
// It is drawn in lines ("한 세계가 나오듯 그 선들이 나오면서 원형이 나오는데… 촤라라락 펼쳐지듯이"; 25 December, when a filled
// hill stood here: "막 행성 그거는 선이라고 우리의 브랜딩과"): a small universe in fine lines of my colour. Line under line
// goes down into it from the rim, and from under every house a line runs in toward its middle; coming up they
// spread from the top to both sides like a fan, and the houses grow up on them. They turn with the planet, so its
// turning is seen. No words stand on it but the houses' names ("집 가까이 놓으면 들어가요 그거 없애줘, 텍스트 뭐라고 한 거
// 없애주고"): which house takes the room is seen on the house. The sky over it is quiet, so nothing of the rooms behind
// shows between the houses. The houses are the very ones of 햇살's window (ui/house.js), + the same dashed plot.
// Where things stand is ui/house-arc-geometry.js.

import { swing, springTo, SETTLE } from "./string-line.js";
import { h, icon, swallowPress } from "./dom.js";
import { houseShape, housePlan } from "./house.js";
import { planet, slotAngle, snapTurn, spotAt, seen, shownAt } from "./house-arc-geometry.js";

const NS = "http://www.w3.org/2000/svg";

// Only one planet is ever out: a new one puts away the one before (the owner, 8 December, two photos:
// a planet stayed for good over home and then over a room, "행성이 지속돼… 방 들어가도 안 사라지고").
let current = null;
/** Puts away whatever planet is out (home is left; a held room went back). */
export function closeHouseArc() {
  current?.release();
}

/** The planet kept out for a house to be built on, or null. */
export const keptHouseArc = () => (current?.kept() ? current : null);

const PACE = 1.5; // how slowly it comes
const STANDS = 560; // ms until its houses stand

/**
 * houses: [{ id, name, color, icon }], holds: the ids of those the held room is in already. Returns { el, choose(onPick), follow(x, y),
 * pick(x, y), among(x, y), eaves(x), onSpin, close() }: choose() keeps it open for a tap (onPick(id), id "new" for
 * +); follow() is the held room's finger (near an end, the planet turns; onSpin() then runs so the house under it is
 * read again); pick() is the house that takes the room there (null for none); among() says whether a finger is where
 * the houses stand, eaves() how far down the screen is clear of them; wait(on): the room is out of the hand (true) or
 * in it again; close() draws its lines in again. from: where on the screen's width the finger is: the line is pulled there.
 */
export function openHouseArc({ houses, holds = new Set(), from = null, after = 0 }) {
  current?.release();
  const w = innerWidth;
  const hgt = innerHeight;
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const houseW = 2.7 * rem;
  // (A few houses stand further apart, so their names have room; from five on they move together, to show seven.)
  const g = planet(w, hgt, houses.length, { house: houseW, gap: (houses.length < 5 ? 1.15 : 0.7) * rem, low: 2.6 * rem });
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let turn = g.start;
  let taker = null; // the house the held room would go into now
  const el = (name, attrs) => {
    const node = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  };
  const svg = el("svg", { class: "arc-world", viewBox: `0 0 ${w} ${hgt}`, "aria-hidden": "true" });
  const arcAt = (rad) => {
    // A line round the planet at this radius, from the top to where it leaves the screen, one half to each side.
    const a = Math.acos(Math.max(-1, Math.min(1, (g.cy - hgt - 4) / rad)));
    return [1, -1].map((side) => `M ${g.cx} ${g.cy - rad} A ${rad} ${rad} 0 0 ${side > 0 ? 1 : 0} ${g.cx + side * rad * Math.sin(a)} ${g.cy - rad * Math.cos(a)}`);
  };
  // Line under line: the rim, then, under the band the names stand in, on down into it, wider apart and fainter.
  const NAMES = 2.3 * rem;
  const rings = [];
  for (let i = 0, depth = 0; depth < g.cap - 3; i++, depth = NAMES + (i - 1) * (1.18 + 0.16 * (i - 1)) * rem) {
    for (const d of arcAt(g.r - depth)) {
      const path = el("path", { class: "arc-ring" + (i === 0 ? " rim" : ""), d, pathLength: "1", style: `--o:${i === 0 ? 1 : Math.max(0.05, 0.44 * 0.8 ** (i - 1)).toFixed(3)}` });
      svg.append(path);
      rings.push({ path, i });
    }
  }
  // From under every house, and only there, a line runs on into the planet, fading as it goes: the house stands on it, its
  // name on it (the owner, 25 December: "세로선은 우리 집이 있으면 그 위치에만 있게 해줘").
  const fade = "arc-fade";
  const grad = el("radialGradient", { id: fade, gradientUnits: "userSpaceOnUse", cx: g.cx, cy: g.cy, r: g.r });
  for (const [at, o] of [[Math.max(0, 1 - (0.9 * g.cap) / g.r), 0], [1 - NAMES / g.r, 0.5], [1, 0.5]]) grad.append(el("stop", { offset: at.toFixed(4), "stop-color": "var(--clear)", "stop-opacity": o }));
  svg.append(grad);
  const ribs = houses.map((house, k) => {
    const rib = el("path", { class: "arc-rib", d: `M ${g.cx} ${g.cy - g.r} V ${g.cy - g.r + 0.94 * g.cap}`, stroke: `url(#${fade})` });
    svg.append(rib);
    return { rib, slot: k + 1 };
  });
  // The ground itself, and the sky over it: what lies behind goes quiet there.
  const sky = h("div", { class: "arc-sky", "aria-hidden": "true", style: { height: g.cap + 6 * rem + "px", "--cap": g.cap + "px" } });
  const glass = h("div", { class: "arc-glass", "aria-hidden": "true", style: { left: g.cx - g.r + "px", top: g.cy - g.r + "px", width: 2 * g.r + "px", height: 2 * g.r + "px" } });
  const box = h("div", { class: "house-arc", id: "house-dock", role: "group", "aria-label": "넣을 집" }, sky, glass, svg);
  box.style.setProperty("--hw", 2.7 * rem + "px");
  box.style.setProperty("--s", String(g.scale));
  box.style.setProperty("--step", (g.step * g.r).toFixed(1) + "px");
  // Slot 0 is +, right beside house 1; slot k is house k.
  const slots = [null, ...houses].map((house, slot) => {
    const has = !!house && holds.has(house.id);
    const tile = h("button", { class: "dock-house" + (house ? "" : " dock-new") + (has ? " has" : ""), type: "button", data: { house: house ? house.id : "new" },
      "aria-label": !house ? "새 집을 지어 넣기" : has ? `'${house.name}'에서 빼기` : `'${house.name}'에 넣기` },
    h("span", { class: "dock-body" }, house ? houseShape(house) : housePlan(), has && h("span", { class: "house-count dock-in", "aria-hidden": "true" }, icon("check"), icon("minus"))),
    h("span", { class: "dock-name", text: house ? house.name : "새 집" }));
    box.append(tile);
    return { tile, slot };
  });
  const more = slots.length > seen(g);
  // It comes a beat after the room is in the hand, and takes its time (the owner, 26 December: "행성이 생기는 게 조금 느려야…
  // 꾹 누르고 바로 행성이 생겨"): until then there is none of it, and no house takes a room before it stands.
  let begun = false;
  let stands = false;
  let later = 0;
  // The rim is a string (ui/string-line.js): as the planet comes its middle is pushed up and swings to rest, and what stands
  // on it goes with it. It comes a touch toward the finger, and leaning that way, no more: begun right under the finger, it
  // looked like something running from one side to the other (the owner, 26 December: "가운데부터인데… 그 방향 쪽으로 아주 약간만
  // 조금 틀어져서 그쪽부터 나오는… 행성이 뭔가 좀 나오는 이런 가능성").
  const toward = Math.max(-1, Math.min(1, ((from ?? g.cx) - g.cx) / (w / 2)));
  const pulledAt = Math.asin((0.14 * toward * (w / 2)) / g.r);
  let bump = 0;
  let low = 0; // px it still lies under its place,
  let lean = 0; // and how far round it still leans, rad
  const lift = (a) => (bump ? bump * Math.exp(-(((a - pulledAt) / 0.32) ** 2)) : 0);
  /** Every house where the turn puts it, standing up from the ground; past the visible rim it fades. */
  function place() {
    for (const { tile, slot } of slots) {
      const a = slotAngle(g, slot, turn) + lean;
      const p = spotAt(g, a);
      const fade = shownAt(g, a);
      const up = lift(a);
      // It stands square on the line, its foot on it; its name upright right under it.
      tile.style.transform = `translate(${(p.x + up * Math.sin(a)).toFixed(2)}px, ${(p.y - up * Math.cos(a) + low).toFixed(2)}px) rotate(${a.toFixed(4)}rad)`;
      tile.style.opacity = fade.toFixed(3);
      tile.style.setProperty("--a", a.toFixed(4) + "rad");
      tile.classList.toggle("far", fade < 0.5);
    }
    for (const { rib, slot } of ribs) {
      const a = slotAngle(g, slot, turn) + lean;
      rib.setAttribute("transform", `rotate(${((a * 180) / Math.PI).toFixed(3)} ${g.cx} ${g.cy})`);
      rib.style.opacity = shownAt(g, a).toFixed(3); // (with its house, and without it no line)
    }
  }
  place();
  document.body.append(box);

  /**
   * It comes up out of the ground as a world does (the owner, 26 December: "애초에 선인데", "한 세계가 나오듯 그 선들이 나오면서
   * 원형이 나오는데… 촤라라락 펼쳐지듯이"; "그 선 약간 튕기고… 행성도 그런 것처럼"): its middle swells first and its rim, a string,
   * runs out from there to both sides while all of it rises into its place; the lines under it follow one after another, and
   * where the light passes a house stands up, its own line running down under it. All of it within a second.
   */
  function enter() {
    const edge = Math.acos(Math.max(-1, Math.min(1, (g.cy - hgt - 4) / g.r)));
    const at = (a) => { const r = g.r + lift(a); return `${(g.cx + r * Math.sin(a)).toFixed(2)} ${(g.cy - r * Math.cos(a)).toFixed(2)}`; };
    const run = (a, z) => { const n = Math.max(2, Math.ceil(Math.abs(z - a) / 0.05)); return Array.from({ length: n + 1 }, (_, i) => at(a + ((z - a) * i) / n)).join(" L "); };
    const rim = rings.filter((r) => r.i === 0).map((r) => r.path);
    const rest = rim.map((p) => p.getAttribute("d"));
    // The ground under the string while it swings (the disc itself lies still, unseen until then).
    const ground = el("path", { class: "arc-ground" });
    svg.prepend(ground);
    glass.style.opacity = "0";
    sky.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 * PACE, easing: "ease-out" });
    ground.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 170 * PACE, easing: "ease-out" });
    const OUT = "cubic-bezier(0.22, 0.8, 0.24, 1)";
    for (const { path, i } of rings) path.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: (i ? 330 : 280) * PACE, delay: (i ? 40 + 42 * i : 0) * PACE, easing: OUT, fill: "backwards" });
    // When the light of the rim is at an angle: by then what stands there comes.
    const passes = (a) => PACE * 30 + PACE * 250 * Math.min(1, Math.abs(a - pulledAt) / (edge + Math.abs(pulledAt))) ** 0.85;
    const length = 0.94 * g.cap;
    const strings = ribs.map(({ rib, slot }) => ({ rib, at: passes(slotAngle(g, slot, turn)) + 70 * PACE }));
    for (const { rib, at: t } of strings) rib.animate([{ strokeDasharray: `0 ${length}` }, { strokeDasharray: `${length} 0` }], { duration: 340 * PACE, delay: t, easing: OUT, fill: "backwards" });
    for (const { tile, slot } of slots) {
      const delay = passes(slotAngle(g, slot, turn));
      tile.querySelector(".dock-body").animate([{ transform: "scaleY(0.04)", opacity: 0 }, { transform: "scaleY(1.15)", opacity: 1, offset: 0.52 }, { transform: "scaleY(0.95)", offset: 0.78 }, { transform: "none" }], { duration: 330 * PACE, delay, easing: "ease-out", fill: "backwards" });
      tile.querySelector(".dock-name").animate([{ opacity: 0, transform: "translateY(-5px)" }, { opacity: 1, transform: "none" }], { duration: 200 * PACE, delay: delay + 110 * PACE, fill: "backwards" });
    }
    const born = performance.now();
    setTimeout(() => { stands = true; api.onSpin?.(); }, STANDS); // (a room already there is read again)
    const PULL = 0.07 * g.r;
    const RISE = 1.6 * rem; // px it comes up
    const LEAN = 0.052 * toward; // rad it leans at first
    const top = g.cy - g.r;
    (function swinging(now) {
      if (closed) return;
      const t = (now - born) / 1000 / PACE;
      const over = t >= SETTLE + 0.45;
      bump = over ? 0 : swing(t, PULL);
      low = over ? 0 : RISE * (1 - springTo(1.15 * t));
      lean = over ? 0 : LEAN * (1 - springTo(0.85 * t));
      svg.style.transform = over ? "" : `translateY(${low.toFixed(2)}px)`;
      rim.forEach((p, k) => p.setAttribute("d", bump ? "M " + run(pulledAt, k ? -edge : edge) : t < SETTLE ? "M " + run(pulledAt, k ? -edge : edge) : rest[k]));
      ground.setAttribute("d", `M ${run(-edge, edge)} V ${hgt + 40} H ${g.cx - g.r * Math.sin(edge)} Z`);
      for (const { rib, at: from } of strings) {
        const b = over ? 0 : swing(t - from / 1000 / PACE, 3.2);
        rib.setAttribute("d", b ? `M ${g.cx} ${top} Q ${(g.cx + 2 * b).toFixed(2)} ${(top + length * 0.42).toFixed(2)} ${g.cx} ${(top + length).toFixed(2)}` : `M ${g.cx} ${top} V ${(top + length).toFixed(2)}`);
      }
      place();
      if (!over) return void requestAnimationFrame(swinging);
      glass.style.opacity = "";
      ground.remove();
    })(born);
  }

  // ---- turning ------------------------------------------------------------------------------------
  // It turns on and on (ui/house-arc-geometry.js: once round, the houses come back up on the other side).
  // Thrown, it coasts and slows; then a spring brings it to rest with a house in the middle (the wheel
  // pickers' way). A finger put on it while it turns stops it there.
  let spin = 0;
  let aim = turn;
  let speed = 0; // rad/s
  let coasting = false;
  let holdAt = null; // the held room's finger, when it is near an end
  // onClose: told once when it goes, however it goes (a house picked, a press elsewhere, put away).
  const api = { el: box, choose, follow, pick, among, eaves, close, begin, stands: () => stands, zone, wait, doors, call, keep, plot, release, kept: () => kept, onSpin: null, onClose: null };
  current = api;
  function frame(now, last) {
    const dt = Math.min(0.033, (now - last) / 1000);
    if (holdAt) {
      // Near an end, the planet turns toward it, quicker the nearer the finger is, until + or the last
      // house stands in the middle (the bare ground past them has nowhere to put the room).
      const t = front(turn);
      const room = holdAt.push > 0 ? g.max - t : g.min - t;
      const by = holdAt.push * 1.4 * dt;
      turn += holdAt.push > 0 ? Math.max(0, Math.min(by, room)) : Math.min(0, Math.max(by, room));
      aim = snapTurn(g, turn);
      speed = 0;
    } else if (coasting) {
      // Let go moving: it carries on the way the finger threw it and slows down, as a globe would.
      turn += speed * dt;
      speed *= Math.exp(-dt / 0.28);
      if (Math.abs(speed) < 1.2) {
        coasting = false;
        aim = snapTurn(g, turn + speed * 0.12);
      }
    } else {
      // A spring brings it to rest with a house in the middle (the wheel pickers' way).
      speed += (-240 * (turn - aim) - 26 * speed) * dt;
      turn += speed * dt;
      if (Math.abs(turn - aim) < 1e-4 && Math.abs(speed) < 1e-3) {
        turn = aim;
        speed = 0;
      }
    }
    place();
    api.onSpin?.();
    spin = (holdAt || coasting || turn !== aim) && !closed ? requestAnimationFrame((t) => frame(t, now)) : 0;
  }
  function run() {
    if (!spin && !closed) spin = requestAnimationFrame((t) => frame(t, t - 16));
  }
  function settle(to) {
    if (coasting) return;
    aim = snapTurn(g, to);
    if (reduced) {
      turn = aim;
      place();
      return;
    }
    run();
  }
  /** Thrown (rad/s): it coasts on and settles on the nearest house; at once with 동작 줄이기. */
  function coast(v) {
    // However hard it is thrown, it goes round about once at most: it is for finding a house.
    v = Math.max(-8, Math.min(8, v));
    if (reduced || Math.abs(v) < 1.2) {
      coasting = false;
      speed = reduced ? 0 : v;
      return void settle(turn + v * 0.12);
    }
    speed = v;
    coasting = true;
    run();
  }
  /** Stopped where it is (a finger put on it while it turns, as on a globe). */
  function stop() {
    const was = !!spin && (coasting || Math.abs(speed) > 0.05);
    cancelAnimationFrame(spin);
    spin = 0;
    coasting = false;
    speed = 0;
    aim = turn;
    return was;
  }
  /**
   * The turn as seen from the front of the planet: within one turn round, between + in the middle (g.min)
   * and the last house in the middle (g.max), or on the bare ground past either (half of it each side).
   */
  const back = g.period - (g.max - g.min);
  const front = (at) => {
    const lo = g.min - back / 2;
    return lo + ((((at - lo) % g.period) + g.period) % g.period);
  };
  /**
   * The held room's finger: near either end of the planet, it turns (only while there is more to see).
   * Another finger turning it leads: the held one only reads which house is near.
   */
  function follow(x, y) {
    // (Taken straight down toward where it will be, it comes at once.)
    if (y > hgt - g.cap - 5 * rem) begin();
    if (closed || drag || !begun) return;
    const band = y > hgt - g.cap - 3 * rem;
    const half = g.r * Math.sin(g.reach);
    const out = (x - g.cx) / Math.max(1, half);
    const push = band && Math.abs(out) > 0.62 ? Math.sign(out) * Math.min(1, (Math.abs(out) - 0.62) / 0.3) : 0;
    const can = push > 0 ? front(turn) < g.max - 1e-6 : push < 0 ? front(turn) > g.min + 1e-6 : false;
    holdAt = can && more ? { push } : null;
    if (holdAt && !reduced) run();
    if (!holdAt) settle(turn);
  }

  let stopOutside = null;
  let closed = false;
  /** Up it comes (once). */
  function begin() {
    if (begun || closed) return;
    begun = true;
    clearTimeout(later);
    box.classList.remove("waiting");
    if (reduced || !box.animate) stands = true;
    else enter();
  }
  /** Whether a house can be pressed now: they sway then, no two together. */
  function wait(on) {
    for (const { tile, slot } of slots) tile.style.setProperty("--beat", (0.8 + 0.05 * ((slot * 3) % 5)).toFixed(2) + "s");
    box.classList.toggle("choosing", !!on);
  }
  /** Those that can be seen, + too, from the left: [{ el, x, y }], where the tip of each roof is. */
  function doors() {
    return slots.map(({ tile, slot }) => {
      const a = slotAngle(g, slot, turn);
      const p = spotAt(g, a);
      const high = houseW * g.scale * 0.98;
      return { el: tile, x: p.x + Math.sin(a) * high, y: p.y - Math.cos(a) * high, seen: shownAt(g, a) > 0.6 };
    }).filter((d) => d.seen).sort((a, b) => a.x - b.x);
  }
  /** One of them says 여기: its roof opens a moment and it hops. */
  function call(tile) {
    if (closed || reduced || !tile.isConnected) return;
    tile.classList.add("open");
    setTimeout(() => tile.classList.remove("open"), 260);
    tile.querySelector(".dock-body").animate([{ transform: "none" }, { transform: "scale(1.09, 0.86)", offset: 0.2 }, { transform: "translateY(-5px) scale(0.95, 1.07)", offset: 0.48 }, { transform: "scale(1.05, 0.95)", offset: 0.74 }, { transform: "none" }], { duration: 500, easing: "ease-out" });
  }
  /**
   * It stays whoever lets it go, until release(): a house is being built on it (ui/new-house.js). Nothing on it is pressed
   * then, and its + comes to the middle.
   */
  let kept = false;
  function keep() {
    kept = true;
    begin();
    stopOutside?.();
    stopOutside = null;
    api.onClose = null;
    holdAt = null;
    wait(false);
    unpick();
    box.classList.add("building");
    stop();
    settle(turn + slotAngle(g, 0, turn));
    return api;
  }
  function release() {
    kept = false;
    close();
  }
  /** The plot of + is this house from now on ({ name, color, icon }), as it is being chosen. Returns its tile. */
  function plot(house) {
    const { tile } = slots[0];
    const was = tile.querySelector(".house-shape");
    was.replaceWith(houseShape(house));
    tile.querySelector(".dock-name").textContent = house.name.trim() || "새 집";
    if (was.classList.contains("house-plan") && !reduced) tile.querySelector(".house-shape").animate([{ transform: "scaleY(0.1)", transformOrigin: "50% 100%" }, { transform: "scaleY(1.14)", transformOrigin: "50% 100%", offset: 0.55 }, { transform: "none", transformOrigin: "50% 100%" }], { duration: 360, easing: "ease-out" });
    return tile;
  }
  function close() {
    if (closed || kept) return;
    closed = true;
    if (current === api) current = null;
    cancelAnimationFrame(spin);
    clearTimeout(later);
    stopOutside?.();
    if (!begun) {
      api.onClose?.();
      return void box.remove();
    }
    // Going, it takes no more presses (they reach what is under it).
    box.classList.add("leaving");
    api.onClose?.();
    if (reduced || !box.animate) return void box.remove();
    // The way it came, quicker: the houses sit down into the ground and the lines run in again.
    glass.style.opacity = "";
    const go = { duration: 170, easing: "ease-in", fill: "forwards" };
    for (const { path } of rings) path.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: 1 }], go);
    for (const { rib } of ribs) rib.animate([{ opacity: rib.style.opacity || 1 }, { opacity: 0 }], { ...go, duration: 110 });
    for (const { tile } of slots) {
      tile.querySelector(".dock-body").animate([{ transform: "none", opacity: 1 }, { transform: "scaleY(0.05)", opacity: 0 }], { ...go, duration: 140 });
      tile.querySelector(".dock-name").animate([{ opacity: 1 }, { opacity: 0 }], { ...go, duration: 90 });
    }
    glass.animate([{ opacity: 1 }, { opacity: 0 }], go);
    svg.querySelector(".arc-ground")?.animate([{ opacity: 1 }, { opacity: 0 }], go);
    sky.animate([{ opacity: 1 }, { opacity: 0 }], { ...go, duration: 190 }).finished.then(() => box.remove(), () => box.remove());
  }
  /**
   * The house (or +) the held room is brought to at (x, y): the nearest one seen, within about a house
   * and a third of the middle of it (at least 48 px), takes it. Only when the room is already near (less
   * than twice that), the nearest grows a touch on the way, so where it will go is seen before it is let
   * go; further off nothing swells (the owner, 27 November: "너무 안 가까이 갔는데 집이 막 엄청 커지거나
   * 그러지 말고"). The one that has it keeps it while the finger trembles: it lets go a little further out
   * than it took, and gives way to another only once that one is clearly nearer.
   */
  function pick(x, y) {
    if (closed || !stands) return null;
    if (!near(x, y)) {
      unpick();
      return null;
    }
    const size = houseW * g.scale;
    const take = Math.max(48, size * 1.3);
    let best = null;
    let far = Infinity;
    let had = Infinity;
    for (const { tile, slot } of slots) {
      if (tile.classList.contains("far")) continue;
      const a = slotAngle(g, slot, turn);
      const p = spotAt(g, a);
      // The middle of the house standing up out of the ground there.
      const d = Math.hypot(x - (p.x + Math.sin(a) * size * 0.5), y - (p.y - Math.cos(a) * size * 0.5));
      if (tile === taker) had = d;
      if (d < far) {
        far = d;
        best = tile;
      }
    }
    if (had <= take * 1.2 && had <= far + 10) best = taker;
    else taker = far <= take ? best : null;
    for (const { tile } of slots) {
      if (tile !== best) tile.style.removeProperty("--near");
    }
    if (best) best.style.setProperty("--near", taker ? "1" : Math.max(0, Math.min(1, 2 - far / take)).toFixed(3));
    return taker;
  }
  /** How far down the screen is clear above the houses at `x` (their roofs there; the screen's bottom beside the planet). */
  function eaves(x) {
    if (!begun) return hgt;
    const dx = x - g.cx;
    const r = g.r + houseW * g.scale * 1.3;
    return Math.abs(dx) < r ? Math.min(hgt, g.cy - Math.sqrt(r * r - dx * dx)) : hgt;
  }
  /** Whether a finger at (x, y) is on the planet or where its houses stand. */
  function among(x, y) {
    return !closed && begun && Math.hypot(x - g.cx, y - g.cy) <= g.r + houseW * g.scale * 1.3;
  }
  /** Whether (x, y) is where its houses stand, or will when it has come. */
  function zone(x, y) {
    return Math.hypot(x - g.cx, y - g.cy) <= g.r + houseW * g.scale * 2.6;
  }
  /** Whether (x, y) is near enough for a house to begin to answer. */
  function near(x, y) {
    return !closed && Math.hypot(x - g.cx, y - g.cy) <= g.r + houseW * g.scale * 3.6;
  }
  /** The room let go or taken away: the houses stand at their own size again. */
  function unpick() {
    taker = null;
    for (const { tile } of slots) tile.style.removeProperty("--near");
  }
  api.unpick = unpick;

  // A finger sliding along the planet turns it, the ground under it going with the finger, on and on:
  // after the room is let go, or another finger while it is still held (that finger leads). Let go
  // moving, it coasts on and settles on the nearest house. Put on it while it turns, it stops there.
  let drag = null;
  {
    const down = (e) => {
      if (closed || drag || (e.pointerType === "mouse" && e.button !== 0)) return;
      // A new press: whatever click comes from it is its own (the mark below is for the click a slide
      // or a catch may still send, never for the next tap).
      for (const { tile } of slots) delete tile.dataset.slid;
      const caught = stop();
      if (caught) place();
      drag = { id: e.pointerId, x0: e.clientX, turn0: turn, moved: false, caught, t: [[e.timeStamp, e.clientX]] };
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* fine */ }
    };
    const move = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x0;
      if (!drag.moved && Math.abs(dx) < 7) return;
      if (!drag.moved) {
        drag.moved = true;
        holdAt = null;
      }
      turn = drag.turn0 - dx / g.r;
      aim = turn;
      cancelAnimationFrame(spin);
      spin = 0;
      place();
      api.onSpin?.();
      drag.t.push([e.timeStamp, e.clientX]);
      if (drag.t.length > 8) drag.t.shift();
    };
    const up = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag;
      drag = null;
      // A slide or a catch is no pick: the click it may still send (a mouse does) is let by.
      const tile = (d.moved || d.caught) && e.target.closest?.(".dock-house");
      if (tile) tile.dataset.slid = "1";
      if (!d.moved) {
        if (d.caught) settle(turn);
        return;
      }
      // Let go moving (in its last tenth of a second), it carries on that way; let go still, it settles.
      const last = d.t[d.t.length - 1];
      let v = 0;
      if (e.timeStamp - last[0] < 80) {
        const first = d.t.find(([t]) => last[0] - t < 120) || d.t[0];
        v = last[0] > first[0] ? (last[1] - first[1]) / (last[0] - first[0]) : 0; // px per ms
      }
      coast((-v * 1000) / g.r);
    };
    for (const part of [glass, ...slots.map((t) => t.tile)]) {
      part.addEventListener("pointerdown", down);
      part.addEventListener("pointermove", move);
      part.addEventListener("pointerup", up);
      part.addEventListener("pointercancel", up);
    }
  }

  /**
   * Stays for a tap: a house or + picks it, a slide along it turns it, anywhere else closes it. A press
   * that pass(e) takes on (a room on home) closes it and goes on as that room's own press, so the room
   * held again raises the planet again (the owner, 3 December: "떼고 다시 누르거나… 같은 거 누르거나…
   * 그다음으로부터는 안 되네": a sheet over the whole screen ate that press, and the next). Anything else
   * is only for putting it away (it reaches nothing underneath).
   *
   * Any press does, whichever finger it is (the owner, 8 December: "아무것도 안 눌러도 또한 눌러도 행성이
   * 지속돼… 방에는 들어가나": a press counted as a second finger was let by, so a phone still counting a
   * finger it had taken never put the planet away, while its taps still opened rooms). Only a finger
   * turning it keeps it. A touch that comes without its pointer press, and a click with no press at all
   * (a key, a screen reader), do the same. `mine(e)`: presses on what is out with it (the picked room, its bar) are
   * not elsewhere; the planet stays and they answer.
   */
  function choose(onPick, { pass = null, mine = null, bring = null } = {}) {
    if (closed) return;
    begin();
    wait(true);
    unpick();
    let pressed = false;
    const away = (e) => closed || drag || box.contains(e.target) || !!mine?.(e);
    const outside = (e) => {
      pressed = true;
      if (away(e)) return;
      if (pass?.(e)) return void close();
      swallowPress(e);
      close();
    };
    const touched = (e) => {
      pressed = true;
      if (away(e)) return;
      if (pass?.(e)) return void close();
      if (e.cancelable) e.preventDefault();
      close();
    };
    const clicked = (e) => {
      if (closed || box.contains(e.target) || mine?.(e)) return;
      // The click of the press that let the room go (a mouse sends one) is not a new press.
      if (!pressed && e.detail > 0) return;
      if (pass?.(e)) return void close();
      e.stopImmediatePropagation();
      e.preventDefault();
      close();
    };
    const on = [["pointerdown", outside], ["touchstart", touched], ["click", clicked]];
    for (const [type, fn] of on) window.addEventListener(type, fn, { capture: true, passive: false });
    stopOutside = () => {
      for (const [type, fn] of on) window.removeEventListener(type, fn, true);
    };
    for (const { tile } of slots) {
      tile.addEventListener("click", (e) => {
        // The finger that held the room is lifted where a house has come up under it: the click a browser makes of that is
        // no press of the house (the owner, 26 December: "잘못 거기 행성에다가 뭐 잘못 넣을 수도 있고").
        if (!pressed && e.detail > 0) return;
        // A slide (or a catch) that began on a house is not a pick; a tap after it is.
        if (tile.dataset.slid) return void delete tile.dataset.slid;
        if (tile.classList.contains("far")) return;
        const id = tile.dataset.house;
        if (closed || box.classList.contains("taking")) return;
        // The room goes to it first, and is seen to go in; the planet stays for that.
        if (id === "new") {
          // A house is built for it here: the planet stays, whoever had it out is done with it.
          const over = api.onClose;
          keep();
          over?.();
          return void onPick(id);
        }
        const way = bring?.(tile, id);
        if (!way) {
          close();
          return void onPick(id);
        }
        box.classList.add("taking");
        way.then(() => { onPick(id); close(); });
      });
    }
  }
  if (after && !reduced) {
    box.classList.add("waiting");
    later = setTimeout(begin, after);
  } else begin();
  return api;
}
