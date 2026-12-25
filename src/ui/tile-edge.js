// A room's own edge on home, drawn as one line of my colour, and the places it is drawn from as fuller parts of that very
// line (the owner, 25 December, of a thick corner that stood off the thin line: "크기 바꾸는 거 맞추는 거는 지금 저거 안 맞아…
// 뭔가 많이 안 맞아"): both are the same path, so at any size and any roundness one lies on the other. It is drawn inside
// the room's own cell, so it goes wherever the room goes.

const NS = "http://www.w3.org/2000/svg";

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

/** The dashes that show `long` of a line of `length` round the place `middle`, and nothing else of it. */
export function partOf(length, middle, long) {
  const l = Math.min(long, length);
  return { dash: `${l.toFixed(2)} ${(length - l + 0.01).toFixed(2)}`, offset: (-(middle - l / 2)).toFixed(2) };
}

/** The edge of one room: { el, set({ x, y, w, h, r }, parts), leave() }: `parts` are the sides and corners drawn full. */
export function createEdge() {
  const el = document.createElementNS(NS, "svg");
  el.setAttribute("class", "tile-edge");
  el.setAttribute("aria-hidden", "true");
  const path = (name) => {
    const p = document.createElementNS(NS, "path");
    p.setAttribute("class", name);
    el.append(p);
    return p;
  };
  const line = path("edge-line");
  const parts = new Map();
  return {
    el,
    set(box, show = []) {
      // The middle of the line lies on the middle of the room's own fine border.
      const e = edgeLine({ x: box.x + 0.75, y: box.y + 0.75, w: Math.max(1, box.w - 1.5), h: Math.max(1, box.h - 1.5), r: box.r - 0.75 });
      line.setAttribute("d", e.d);
      for (const [pull, p] of parts) {
        if (show.includes(pull)) continue;
        p.remove();
        parts.delete(pull);
      }
      for (const pull of show) {
        let p = parts.get(pull);
        if (!p) {
          parts.set(pull, (p = path("edge-part")));
          p.setAttribute("data-at", pull);
        }
        const corner = pull.length === 2;
        const { dash, offset } = partOf(e.length, e.at[pull], corner ? e.bend * (box.round ? 0.8 : 1.3) : Math.min(0.42 * (pull === "t" || pull === "b" ? box.w : box.h), 60));
        p.setAttribute("d", e.d);
        p.setAttribute("stroke-dasharray", dash);
        p.setAttribute("stroke-dashoffset", offset);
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
