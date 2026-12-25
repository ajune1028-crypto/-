// A room's own edge on home, drawn as one line of my colour, and the places it is drawn from as fuller parts of that very
// line (the owner, 25 December, of a thick corner that stood off the thin line: "크기 바꾸는 거 맞추는 거는 지금 저거 안 맞아…
// 뭔가 많이 안 맞아"): both are the same path, so at any size and any roundness one lies on the other. A fuller part melts
// back into the line at both its ends, as in the picture the owner ringed in red ("내가 이런 식으로 해 달라고 했다"); cut off
// blunt it looked like a piece laid on top. It is drawn inside the room's own cell, so it goes wherever the room goes.

const NS = "http://www.w3.org/2000/svg";
const ARM = 19; // px a corner's fuller part runs on along each side
let made = 0;

/**
 * The line round a box with round corners, clockwise from the start of its top side: { d, length, at }: `at` says how
 * far along it the middle of each side and corner lies ("t", "tr", "r", "br", "b", "bl", "l", "tl"), `bend` how long
 * a corner is.
 */
export function edgeLine({ x, y, w, h, r }) {
  const c = Math.max(0, Math.min(r, w / 2, h / 2));
  const across = w - 2 * c;
  const down = h - 2 * c;
  const bend = (Math.PI * c) / 2;
  const n = (v) => +v.toFixed(3);
  const arc = (dx, dy) => `a ${n(c)} ${n(c)} 0 0 1 ${n(dx)} ${n(dy)}`;
  return {
    d: `M ${n(x + c)} ${n(y)} h ${n(across)} ${arc(c, c)} v ${n(down)} ${arc(-c, c)} h ${n(-across)} ${arc(-c, -c)} v ${n(-down)} ${arc(c, -c)} z`,
    length: 2 * (across + down) + 4 * bend,
    bend,
    at: {
      t: across / 2,
      tr: across + bend / 2,
      r: across + bend + down / 2,
      br: across + bend * 1.5 + down,
      b: across * 1.5 + bend * 2 + down,
      bl: across * 2 + bend * 2.5 + down,
      l: across * 2 + bend * 3 + down * 1.5,
      tl: across * 2 + bend * 3.5 + down * 2,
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

/** The dashes that show `long` of a line of `length` round the place `middle`, and nothing else of it. */
export function partOf(length, middle, long) {
  const l = Math.min(long, length);
  return { dash: `${l.toFixed(2)} ${(length - l + 0.01).toFixed(2)}`, offset: (-(middle - l / 2)).toFixed(2) };
}

/** The edge of one room: { el, set({ x, y, w, h, r }, parts), leave() }: `parts` are the sides and corners drawn full. */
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
  return {
    el,
    set(box, show = []) {
      // The middle of the line lies on the middle of the room's own fine border.
      const on = { x: box.x + 0.75, y: box.y + 0.75, w: Math.max(1, box.w - 1.5), h: Math.max(1, box.h - 1.5), r: box.r - 0.75, round: box.round };
      const e = edgeLine(on);
      line.setAttribute("d", e.d);
      for (const [pull, p] of parts) {
        if (show.includes(pull)) continue;
        p.el.remove();
        parts.delete(pull);
      }
      for (const pull of show) {
        let p = parts.get(pull);
        if (!p) {
          const id = "edge-fade-" + ++made;
          const fade = make("radialGradient", { id, gradientUnits: "userSpaceOnUse" }, make("stop", { offset: 0.55 }), make("stop", { offset: 0.8, "stop-opacity": 0.62 }), make("stop", { offset: 1, "stop-opacity": 0 }));
          const path = make("path", { class: "edge-part", "data-at": pull, stroke: `url(#${id})` });
          parts.set(pull, (p = { el: make("g", {}, fade, path), path, fade }));
          el.append(p.el);
        }
        const f = fuller(on, pull);
        const { dash, offset } = partOf(e.length, e.at[pull], f.long);
        for (const [k, v] of [["cx", f.x], ["cy", f.y], ["r", f.reach]]) p.fade.setAttribute(k, v.toFixed(2));
        p.path.setAttribute("d", e.d);
        p.path.setAttribute("stroke-dasharray", dash);
        p.path.setAttribute("stroke-dashoffset", offset);
      }
    },
    /** It sinks back into the room and is gone. */
    leave() {
      if (!el.isConnected) return;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches || !el.animate) return void el.remove();
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: "ease-in", fill: "forwards" }).finished.then(() => el.remove(), () => el.remove());
    },
  };
}
