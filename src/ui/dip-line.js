// Home's line, drawn. At rest it lies flat, and where the halves meet a small white tip of the paper that waits behind it peeps out
// under it, edged in my colour, a little of which goes along the line to either side (the owner, 26 December: "거의 삼각형만 있다는 생각으로",
// "가로줄이 있는데… 삼각형 안에가 흰색인 느낌으로", "안에 있다는 그런 게 있고"). Under a finger the line gives there as a cord does and the tip goes
// along ("내가 막 어떻게 이렇게 터치하느냐에 따라서"): 설정 is drawn down out of it. The same line is at the foot of every window that comes down
// there, all of it in my colour, its tip up: it is pushed up again (ui/sky.js).

import { dipPath, cordStep } from "./string-line.js";

const NS = "http://www.w3.org/2000/svg";
const HALF = 44; // px it dips to either side of a finger
const WIDE = 33; // px my colour goes to either side of its tip
const TIP = [8.6, 7.4]; // px: half as wide, and as far out
const TALL = 40; // px drawn over and under it
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let ids = 0;

/**
 * hair: it is the thin line under the names too, only about its tip in my colour. sign: "down" (its tip under it), "up" (over it, in the
 * paper) or null (a plain line). Returns { el, size(w, rest: where its tip is at rest), at(x), hold(x, s, give), free(), pluck(px), x() }.
 */
export function dipLine({ hair = false, sign = null } = {}) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "sky-line" + (hair ? " hair" : ""));
  svg.setAttribute("aria-hidden", "true");
  const add = (name, attrs, to = svg) => {
    const el = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    to.append(el);
    return el;
  };
  const run = { class: "sky-run", pathLength: "1" };
  const under = hair ? null : add("path", { class: "sky-under" });
  const tip = sign && add("path", { class: "dip-in" });
  // (Its two halves, so that my colour runs along them from where it is taken hold of.)
  const lines = hair ? [add("path", { class: "hair-line" }), add("path", { class: "hair-line" })] : [add("path", run), add("path", run)];
  let mine = null;
  let fade = null;
  if (hair) {
    const id = "dip-" + (ids += 1);
    fade = add("linearGradient", { id, gradientUnits: "userSpaceOnUse", y1: "0", y2: "0" }, add("defs", {}));
    for (const [at, a] of [[0, 0], [0.26, 1], [0.74, 1], [1, 0]]) add("stop", { offset: at, "stop-opacity": a, class: "hair-stop" }, fade);
    mine = [0, 1].map(() => add("path", { class: "hair-mine", stroke: `url(#${id})` }));
  }
  const mark = sign && add("path", { class: "dip-sign" });
  let w = 0;
  let rest = 0;
  const c = { x: 0, s: 0, d: 0, vx: 0, vs: 0, vd: 0 };
  const goal = { x: 0, s: 0, d: 0, held: false };
  let raf = 0;
  let last = 0;
  const draw = () => {
    if (!w) return;
    const s = Math.max(-TALL + 2, Math.min(TALL - 24, c.s));
    const d = dipPath(w, { x: c.x, deep: Math.max(0, c.d), half: HALF, s });
    under?.setAttribute("d", d.under);
    [d.left, d.right].forEach((p, i) => {
      lines[i].setAttribute("d", p);
      mine?.[i].setAttribute("d", p);
    });
    if (fade) {
      // (Taken hold of, more of it wakes.)
      const wide = WIDE + Math.max(0, c.d) * 3;
      fade.setAttribute("x1", String(c.x - wide));
      fade.setAttribute("x2", String(c.x + wide));
    }
    if (mark) {
      const [half, out] = TIP;
      const to = sign === "down" ? out : -out;
      const p = (dx, y) => `${(c.x + dx).toFixed(2)} ${y.toFixed(2)}`;
      const sides = `M${p(-half, d.low(c.x - half))}L${p(-1.5, d.y + to * 0.84)}Q${p(0, d.y + to * 1.06)} ${p(1.5, d.y + to * 0.84)}L${p(half, d.low(c.x + half))}`;
      mark.setAttribute("d", sides);
      tip.setAttribute("d", sides + "Z");
    }
  };
  const step = (now) => {
    raf = 0;
    if (!svg.isConnected) return;
    const quiet = cordStep(c, goal, (now - last) / 1000 || 0.016);
    last = now;
    draw();
    if (!quiet) raf = requestAnimationFrame(step);
  };
  const go = () => {
    if (still()) {
      Object.assign(c, { x: goal.x, s: goal.held ? goal.s : 0, d: goal.d, vx: 0, vs: 0, vd: 0 });
      return draw();
    }
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(step);
  };
  // (Never at its very ends: there it is tied.)
  const within = (x) => Math.max(Math.min(HALF, w * 0.3), Math.min(w - Math.min(HALF, w * 0.3), x));
  return {
    el: svg,
    x: () => c.x,
    size(width, at = null) {
      if (!width || (width === w && at === null)) return;
      const was = w;
      w = width;
      rest = at ?? w / 2;
      svg.setAttribute("viewBox", `0 ${-TALL} ${w} ${2 * TALL}`);
      if (!goal.held) goal.x = within(rest);
      if (!was) c.x = goal.x;
      draw();
      if (was) go();
    },
    /** Where it is taken hold of now; from there it goes to its place. */
    at(x) {
      c.x = within(x);
      c.vx = 0;
      draw();
      go();
    },
    /** A finger has it at x, `s` px off its rest, and it gives `give` px round there. */
    hold(x, s = 0, give = 7) {
      Object.assign(goal, { x: within(x), s, d: give, held: true });
      go();
    },
    /** Let go. */
    free() {
      if (!goal.held) return;
      Object.assign(goal, { x: within(rest), s: 0, d: 0, held: false });
      go();
    },
    /** It gives once, about px far, and swings out. */
    pluck(px) {
      if (still()) return;
      c.vs += px * 27;
      go();
    },
  };
}

/** How far the line itself gives while a finger draws it dy px: at first with it, then the paper comes after. */
export const giveOf = (dy) => Math.sign(dy) * 14 * (1 - Math.exp(-Math.abs(dy) / 55));
