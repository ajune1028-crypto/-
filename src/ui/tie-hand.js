// 잇기 by hand: a line drawn from a card over others (the first description: "슬래시처럼 연속으로 그으면 지나간 차례로").
//
// Two kinds of line, two meanings (the first description: "곡선 말고 직선, 조금 더 굵고"; the owner, 2 January: "잇기에서 직선으로 잇기 막 그런 것도 있어야 될 것 같고"):
//   next  a curve: one after the other, in the order the finger passes them. Let go on a bead, the card goes between the two that bead stands between.
//   with  a straight, thick one: they sound together.
// What is being made is seen while it is made: the lines themselves, from card to card, and the last one with the finger.

import { wayBetween, wayPath, straightBetween } from "../core/way.js";

const SVG = "http://www.w3.org/2000/svg";
const HERE = [-1, -1, 1, 1];

/**
 * Begins one at card `id`. `ctx`: { svg (its lines lie there), boxOf(id) → [l, t, r, b], at(cx, cy) → [x, y] in the same measure, zoom(), beads() → [{ a, b, x, y, size, el }],
 * takes(id) → whether this kind of line can take that card, passed(ids) (the cards so far), touch() (it took something) }.
 * → { to(cx, cy), end() → { ids, between: the bead it was let go on, or null }, away() }.
 */
export function drawTie(id, kind, ctx) {
  const ids = [id];
  const line = document.createElementNS(SVG, "path");
  line.setAttribute("class", "drawing chain-line" + (kind === "with" ? " with" : ""));
  const tip = document.createElementNS(SVG, "circle");
  tip.setAttribute("class", "chain-tip");
  ctx.svg.append(line, tip);
  let between = null;
  const light = (bead) => {
    if (bead === between) return;
    between?.el.classList.remove("open");
    bead?.el.classList.add("open");
    between = bead;
    if (bead) ctx.touch();
  };
  const inside = ([l, t, r, b], [x, y]) => x > l && x < r && y > t && y < b;
  const straight = (a, b) => { const [[x1, y1], [x2, y2]] = straightBetween(a, b); return `M${x1} ${y1} L${x2} ${y2}`; };
  return {
    to(cx, cy) {
      const f = ctx.at(cx, cy);
      const on = document.elementFromPoint(cx, cy)?.closest?.(".card")?.dataset.id;
      const near = 24 / ctx.zoom();
      light(kind === "next" && ids.length === 1
        ? ctx.beads().filter((k) => k.a !== id && k.b !== id).map((k) => [Math.hypot(k.x - f[0], k.y - f[1]), k]).filter(([d, k]) => d < Math.max(near, k.size * 0.7)).sort((p, q) => p[0] - q[0])[0]?.[1] ?? null
        : null);
      if (on && !between && !ids.includes(on) && ctx.takes(on)) {
        ids.push(on);
        ctx.passed(ids);
        ctx.touch();
      }
      const boxes = ids.map(ctx.boxOf);
      const hand = HERE.map((v, i) => f[i % 2] + v);
      const d = [];
      if (between) d.push(wayPath(wayBetween(ctx.boxOf(between.a), boxes[0])), wayPath(wayBetween(boxes[0], ctx.boxOf(between.b))));
      else if (kind === "with") {
        for (const box of boxes.slice(1)) d.push(straight(boxes[0], box));
        if (!boxes.some((box) => inside(box, f))) d.push(straight(boxes[0], hand));
      } else {
        for (let i = 1; i < boxes.length; i++) d.push(wayPath(wayBetween(boxes[i - 1], boxes[i])));
        if (!inside(boxes.at(-1), f)) d.push(wayPath(wayBetween(boxes.at(-1), hand)));
      }
      line.setAttribute("d", d.join(""));
      for (const [k, v] of [["cx", f[0]], ["cy", f[1]], ["r", 7 / ctx.zoom()]]) tip.setAttribute(k, v);
    },
    end: () => ({ ids, between }),
    away() {
      light(null);
      line.remove();
      tip.remove();
    },
  };
}
