// A room's own edge on home, drawn as one line of my colour, and the places it is drawn from as fuller parts of that very
// line (the owner, 25 December, of a thick corner that stood off the thin line: "크기 바꾸는 거 맞추는 거는 지금 저거 안 맞아…
// 뭔가 많이 안 맞아"): both are the same path, so at any size and any roundness one lies on the other. A fuller part melts
// back into the line at both its ends, as in the picture the owner ringed in red ("내가 이런 식으로 해 달라고 했다"); cut off
// blunt it looked like a piece laid on top. It is drawn inside the room's own cell, so it goes wherever the room goes.

import { swing, springTo, SETTLE } from "./string-line.js";

const NS = "http://www.w3.org/2000/svg";
const RUN = 0.32; // s the light takes round a room
const ARM = 17; // px a corner's fuller part runs on along each side
let made = 0;

/**
 * The line round a box with round corners, clockwise from the start of its top side: { d, length, at }: `at` says how
 * far along it the middle of each side and corner lies ("t", "tr", "r", "br", "b", "bl", "l", "tl"), `bend` how long
 * a corner is. `b`: its sides pulled that far out, px, as a string is (a short side less, a round thing not at all).
 */
export function edgeLine({ x, y, w, h, r }, b = 0) {
  const c = Math.max(0, Math.min(r, w / 2, h / 2));
  const across = w - 2 * c;
  const down = h - 2 * c;
  const bend = (Math.PI * c) / 2;
  const n = (v) => +v.toFixed(3);
  const arc = (dx, dy) => `a ${n(c)} ${n(c)} 0 0 1 ${n(dx)} ${n(dy)}`;
  const out = (side) => Math.min(1, side / 60) * b;
  const long = (side) => (b && side > 1 ? side + (8 * out(side) ** 2) / (3 * side) : side);
  const [A, D] = [long(across), long(down)];
  const side = (way, v) => {
    const o = 2 * out(Math.abs(v));
    if (!b) return `${way} ${n(v)}`;
    const [mx, my, ex, ey] = way === "h" ? [v / 2, v > 0 ? -o : o, v, 0] : [v > 0 ? o : -o, v / 2, 0, v];
    return `q ${n(mx)} ${n(my)} ${n(ex)} ${n(ey)}`;
  };
  return {
    d: `M ${n(x + c)} ${n(y)} ${side("h", across)} ${arc(c, c)} ${side("v", down)} ${arc(-c, c)} ${side("h", -across)} ${arc(-c, -c)} ${side("v", -down)} ${arc(c, -c)} z`,
    length: 2 * (A + D) + 4 * bend,
    bend,
    at: {
      t: A / 2,
      tr: A + bend / 2,
      r: A + bend + D / 2,
      br: A + bend * 1.5 + D,
      b: A * 1.5 + bend * 2 + D,
      bl: A * 2 + bend * 2.5 + D,
      l: A * 2 + bend * 3 + D * 1.5,
      tl: A * 2 + bend * 3.5 + D * 2,
    },
  };
}

/** Where the place `s` px along the line round a box lies: [x, y]. */
export function pointOn({ x, y, w, h, r }, s) {
  const c = Math.max(0, Math.min(r, w / 2, h / 2));
  const across = w - 2 * c;
  const down = h - 2 * c;
  const bend = (Math.PI * c) / 2;
  const length = 2 * (across + down) + 4 * bend;
  let t = ((s % length) + length) % length;
  // Side, corner, side, corner…: each side from where it starts, each corner round its own middle.
  const ways = [
    [across, x + c, y, 1, 0], [bend, x + w - c, y + c, -Math.PI / 2],
    [down, x + w, y + c, 0, 1], [bend, x + w - c, y + h - c, 0],
    [across, x + w - c, y + h, -1, 0], [bend, x + c, y + h - c, Math.PI / 2],
    [down, x, y + h - c, 0, -1], [bend, x + c, y + c, Math.PI],
  ];
  for (const [long, px, py, dx, dy] of ways) {
    if (t > long) {
      t -= long;
      continue;
    }
    if (dy !== undefined) return [px + dx * t, py + dy * t];
    const a = dx + (c ? t / c : 0);
    return [px + c * Math.cos(a), py + c * Math.sin(a)];
  }
  return [x + c, y];
}

/**
 * The fuller part of the line at `pull` (a corner or a side): how long it is, its middle, and how far from there it has
 * melted away (which is where it ends): { long, x, y, reach }. box.round: a marble's ring.
 */
export function fuller(box, pull) {
  const e = edgeLine(box);
  const c = Math.max(0, Math.min(box.r, box.w / 2, box.h / 2));
  const across = pull === "t" || pull === "b" ? box.w : box.h;
  const long = pull.length === 1 ? Math.min(0.42 * across, 60) : box.round ? 0.3 * e.length : e.bend + 2 * Math.min(ARM, 0.46 * (Math.min(box.w, box.h) - 2 * c));
  const [x, y] = pointOn(box, e.at[pull]);
  const [ex, ey] = pointOn(box, e.at[pull] + long / 2);
  return { long, x, y, reach: Math.hypot(ex - x, ey - y) };
}

const WAYS = { t: [0, -1], tr: [1, -1], r: [1, 0], br: [1, 1], b: [0, 1], bl: [-1, 1], l: [-1, 0], tl: [-1, -1] };

/**
 * The same for a room cut out in a shape (a heart, a star, what I drew round): the line is the shape's own outline, never a
 * frame round it (the owner, 26 December, of a heart with a square running round it: "이거 하트인데 이렇게 네모처럼 되는
 * 애니메이션 개구림"). points: its outline in px, closed; g: grown that much about its middle, as a heart beats. Returns
 * { d, length, at, spot(s), bend }.
 */
export function shapeLine(points, g = 0) {
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
  const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const [cx, cy, hw, hh] = [(l + r) / 2, (t + b) / 2, Math.max(1, (r - l) / 2), Math.max(1, (b - t) / 2)];
  const k = 1 + g / Math.max(hw, hh);
  const pts = points.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]);
  const run = [0];
  for (let i = 1; i <= pts.length; i++) {
    const [p, q] = [pts[i - 1], pts[i % pts.length]];
    run.push(run[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1]));
  }
  const length = run.at(-1);
  const at = {};
  for (const [way, [dx, dy]] of Object.entries(WAYS)) {
    let best = 0;
    let far = -Infinity;
    pts.forEach(([x, y], i) => {
      const v = (dx * (x - cx)) / hw + (dy * (y - cy)) / hh;
      if (v > far + 1e-9) [far, best] = [v, i];
    });
    at[way] = run[best];
  }
  const spot = (s) => {
    const u = ((s % length) + length) % length;
    let i = 1;
    while (i < run.length - 1 && run[i] < u) i++;
    const f = (u - run[i - 1]) / Math.max(1e-6, run[i] - run[i - 1]);
    const [p, q] = [pts[i - 1], pts[i % pts.length]];
    return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
  };
  return { d: "M" + pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L") + "Z", length, at, spot };
}
/** How high its outline stands right over or under x: the first of it met from above, or (`under`) from below. */
export function shapeAt(points, x, under = false) {
  let best = null;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    if ((p[0] - x) * (q[0] - x) > 0 || p[0] === q[0]) return;
    const y = p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0]);
    if (best === null || (under ? y > best : y < best)) best = y;
  });
  return best;
}
const sampled = new Map(); // path data → points along it
/** The outline `d` (path data drawn in `view` [x, y, w, h]) as points in px, laid on { x, y, w, h }. */
export function outlinePoints(d, view, on) {
  let pts = sampled.get(d);
  if (!pts) {
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", d);
    const long = path.getTotalLength();
    pts = Array.from({ length: 200 }, (_, i) => { const p = path.getPointAtLength((i / 200) * long); return [p.x, p.y]; });
    if (sampled.size > 60) sampled.clear();
    sampled.set(d, pts);
  }
  return pts.map(([x, y]) => [on.x + ((x - view[0]) * on.w) / view[2], on.y + ((y - view[1]) * on.h) / view[3]]);
}

/** The dashes that show `long` of a line of `length` round the place `middle`, and nothing else of it. */
export function partOf(length, middle, long) {
  const l = Math.min(long, length);
  return { dash: `${l.toFixed(2)} ${(length - l + 0.01).toFixed(2)}`, offset: (-(middle - l / 2)).toFixed(2) };
}

/** How far round the line (0 to 1) its light has come `t` s after it set out: quick at first. */
const ran = (t) => 1 - (1 - Math.max(0, Math.min(1, t / RUN))) ** 2;
/** When it comes to a place `share` of the way round. */
export const comesBy = (share) => RUN * (1 - Math.sqrt(1 - Math.max(0, Math.min(1, share))));

/**
 * The edge of one room: { el, set({ x, y, w, h, r }, parts), play({ from, wait }), leave() }: `parts` are the sides and
 * corners drawn full.
 *
 * play(): it comes as this app's line comes (ui/string-line.js): its light runs from the middle of the side `from` ("b",
 * "t"…) round both ways to the side across, the whole of it swinging like a string, and wherever it can be drawn from, the
 * fuller part grows out of it as the light goes by, swells and settles (the owner, 26 December: "크기 같은 거 변경할 수 있게 하는
 * 그런 바… 그것까지도 애니메이션 적용 같이 해서"). Returns how long until the light is all the way round, ms.
 */
export function createEdge() {
  const make = (name, attrs = {}, ...kids) => {
    const n = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    n.append(...kids);
    return n;
  };
  const el = make("svg", { class: "tile-edge", "aria-hidden": "true" });
  const line = make("path", { class: "edge-line" });
  el.append(line);
  const parts = new Map(); // the side or corner → { el, path, fade }
  let on = null; // the box its line lies on now
  let life = null; // while it comes: { born, from, pull, run, raf }
  const shapePart = (e, pull) => {
    const long = 0.24 * e.length;
    const [x, y] = e.spot(e.at[pull]);
    const [ex, ey] = e.spot(e.at[pull] + long / 2);
    const [fx, fy] = e.spot(e.at[pull] - long / 2);
    return { long, x, y, reach: Math.max(Math.hypot(ex - x, ey - y), Math.hypot(fx - x, fy - y)) };
  };
  function draw(now = 0) {
    if (!on) return;
    const t = life ? (now - life.born) / 1000 : Infinity;
    const b = life ? swing(t, life.pull) : 0;
    // (A round thing has no side to pull: it swells a little instead.)
    const g = b * 0.4 * (1 - Math.min(1, Math.max(0, (on.w - 2 * on.r) / 60)));
    const box = g ? { x: on.x - g, y: on.y - g, w: on.w + 2 * g, h: on.h + 2 * g, r: on.r + g, round: on.round } : on;
    const e = on.shape ? shapeLine(on.shape, 0.55 * b) : edgeLine(box, b);
    line.setAttribute("d", e.d);
    if (life) {
      const lit = Math.max(0.01, ran(t) * e.length);
      const { dash, offset } = partOf(e.length, e.at[life.from], lit);
      for (const p of [line, life.run]) {
        p.setAttribute("stroke-dasharray", t < RUN ? dash : "none");
        p.setAttribute("stroke-dashoffset", t < RUN ? offset : "0");
      }
      life.run.setAttribute("d", e.d);
      life.run.style.opacity = t < 0 ? "0" : String(Math.max(0, Math.min(1, 1 - (t - 0.42) / 0.62)).toFixed(3));
      line.style.visibility = t < 0 ? "hidden" : "";
    }
    for (const [pull, p] of parts) {
      let k = 1;
      if (life) {
        const way = Math.abs(e.at[pull] - e.at[life.from]) / (e.length / 2);
        k = springTo(t - comesBy(way > 1 ? 2 - way : way));
      }
      const f = on.shape ? shapePart(e, pull) : fuller(box, pull);
      const long = f.long * Math.min(1.12, k);
      const { dash, offset } = partOf(e.length, e.at[pull], Math.max(0.01, long));
      for (const [name, v] of [["cx", f.x], ["cy", f.y], ["r", Math.max(0.1, f.reach * Math.min(1.12, k))]]) p.fade.setAttribute(name, v.toFixed(2));
      p.path.setAttribute("d", e.d);
      p.path.setAttribute("stroke-dasharray", dash);
      p.path.setAttribute("stroke-dashoffset", offset);
      p.path.style.setProperty("--swell", k.toFixed(3));
      p.el.style.visibility = k <= 0 ? "hidden" : "";
    }
  }
  function rest() {
    if (!life) return;
    cancelAnimationFrame(life.raf);
    life.run.remove();
    life = null;
    for (const k of ["stroke-dasharray", "stroke-dashoffset"]) line.removeAttribute(k);
    line.style.visibility = "";
    draw();
  }
  return {
    el,
    set(box, show = []) {
      // The middle of the line lies on the middle of the room's own fine border.
      on = { x: box.x + 0.75, y: box.y + 0.75, w: Math.max(1, box.w - 1.5), h: Math.max(1, box.h - 1.5), r: box.r - 0.75, round: box.round, shape: box.shape || null };
      for (const [pull, p] of parts) {
        if (show.includes(pull)) continue;
        p.el.remove();
        parts.delete(pull);
      }
      for (const pull of show) {
        if (parts.has(pull)) continue;
        const id = "edge-fade-" + ++made;
        const fade = make("radialGradient", { id, gradientUnits: "userSpaceOnUse" }, make("stop", { offset: 0.74 }), make("stop", { offset: 1, "stop-opacity": 0 }));
        const path = make("path", { class: "edge-part", "data-at": pull, stroke: `url(#${id})` });
        const g = make("g", {}, fade, path);
        parts.set(pull, { el: g, path, fade });
        el.append(g);
      }
      draw(performance.now());
    },
    play({ from = "b", wait = 0, pull = 6 } = {}) {
      rest();
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return 0;
      life = { born: performance.now() + wait, from, pull, run: make("path", { class: "edge-run" }), raf: 0 };
      line.after(life.run);
      const step = (now) => {
        if (!life) return;
        if (!el.isConnected || now - life.born > 1000 * Math.max(SETTLE, 1.05)) return void rest();
        draw(now);
        life.raf = requestAnimationFrame(step);
      };
      draw(performance.now());
      life.raf = requestAnimationFrame(step);
      return wait + 1000 * RUN;
    },
    /** It sinks back into the room and is gone. */
    leave() {
      if (!el.isConnected) return;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches || !el.animate) return void el.remove();
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: "ease-in", fill: "forwards" }).finished.then(() => el.remove(), () => el.remove());
    },
  };
}
