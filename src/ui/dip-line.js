// Home's line, drawn. At rest it lies flat, and where the halves meet a small white tip of the paper that waits behind it peeps out
// under it, edged in my colour, a little of which goes along the line to either side (the owner, 26 December: "거의 삼각형만 있다는 생각으로",
// "가로줄이 있는데… 삼각형 안에가 흰색인 느낌으로", "안에 있다는 그런 게 있고"). Under a finger the line gives there as a cord does and the tip goes
// along ("내가 막 어떻게 이렇게 터치하느냐에 따라서"): 설정 is drawn down out of it. The same line is at the foot of every window that comes down
// there, all of it in my colour (ui/sky.js). Its tip points down; only while a hand pushes the line up it turns over and points up
// ("위로 가는거는 그사람이 위로 보냈을때밖에 안그러게").

import { dipPath, cordStep } from "./string-line.js";

const NS = "http://www.w3.org/2000/svg";
const HALF = 44; // px it dips to either side of a finger
const WIDE = 33; // px my colour goes to either side of its tip
const TIP = [8.6, 7.4]; // px: half as wide, and as far out
const TALL = 40; // px drawn over and under it
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let ids = 0;

/**
 * hair: it is the thin line under the names too, only about its tip in my colour. plain: a line without a tip. Returns { el, size(w,
 * rest: where its tip is at rest), at(x), hold(x, s, give), free(), pluck(px), x() }.
 */
export function dipLine({ hair = false, plain = false } = {}) {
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
  const tip = plain ? null : add("path", { class: "dip-in" });
  // (Its two halves, so that my colour runs along them from where it is taken hold of.)
  const lines = hair ? [add("path", { class: "hair-line" }), add("path", { class: "hair-line" })] : [add("path", run), add("path", run)];
  // (While its tip is away with a window, home's line is whole there: css shows this then.)
  const whole = hair ? add("path", { class: "hair-line hair-whole" }) : null;
  let mine = null;
  let fade = null;
  if (hair) {
    const id = "dip-" + (ids += 1);
    fade = add("linearGradient", { id, gradientUnits: "userSpaceOnUse", y1: "0", y2: "0" }, add("defs", {}));
    for (const [at, a] of [[0, 0], [0.26, 1], [0.74, 1], [1, 0]]) add("stop", { offset: at, "stop-opacity": a, class: "hair-stop" }, fade);
    mine = [0, 1].map(() => add("path", { class: "hair-mine", stroke: `url(#${id})` }));
  }
  const mark = plain ? null : add("path", { class: "dip-sign" });
  let w = 0;
  let rest = 0;
  const c = { x: 0, s: 0, d: 0, t: 1, vx: 0, vs: 0, vd: 0, vt: 0 };
  const goal = { x: 0, s: 0, d: 0, t: 1, held: false };
  let raf = 0;
  let last = 0;
  const draw = () => {
    if (!w) return;
    const s = Math.max(-TALL + 2, Math.min(TALL - 24, c.s));
    // (Its halves begin at the corners of the tip and go on into its sides: no line runs across under it. The owner, 27 December:
    // "저게 선이 있으면 안 돼. 저기에서는".)
    const d = dipPath(w, { x: c.x, deep: Math.max(0, c.d), half: HALF, s, gap: mark ? TIP[0] : 0 });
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
      const to = out * Math.max(-1.12, Math.min(1.12, c.t));
      const p = (dx, y) => `${(c.x + dx).toFixed(2)} ${y.toFixed(2)}`;
      const sides = `M${p(-half, d.low(c.x - half))}L${p(-1.5, d.y + to * 0.84)}Q${p(0, d.y + to * 1.06)} ${p(1.5, d.y + to * 0.84)}L${p(half, d.low(c.x + half))}`;
      mark.setAttribute("d", sides);
      tip.setAttribute("d", sides + "Z");
      whole?.setAttribute("d", `M${p(-half, d.low(c.x - half))}L${p(half, d.low(c.x + half))}`);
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
      Object.assign(c, { x: goal.x, s: goal.held ? goal.s : 0, d: goal.d, t: goal.t, vx: 0, vs: 0, vd: 0, vt: 0 });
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
    /** Its tip comes out of another's, that stood at x: from there it goes to its own place. */
    from(x) {
      c.x = x;
      c.vx = 0;
      draw();
      go();
    },
    /** And back to x, where that one takes over again. */
    back(x) {
      Object.assign(goal, { x, s: 0, d: 0, t: 1, held: true });
      go();
    },
    /** Which way its tip points while nobody holds it: 1 down, -1 up. */
    point(way) {
      if (goal.held || goal.t === way) return;
      goal.t = way;
      go();
    },
    /** A finger has it at x, `s` px off its rest, and it gives `give` px round there; way: 1 down, -1 it is being pushed up. */
    hold(x, s = 0, give = 7, way = 1) {
      Object.assign(goal, { x: within(x), s, d: give, t: way, held: true });
      go();
    },
    /** Let go. (up: it goes up and away: its tip stays as it is.) */
    free(up = false) {
      if (!goal.held) return;
      Object.assign(goal, { x: within(rest), s: 0, d: 0, t: up ? -1 : 1, held: false });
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

const BEND = 14; // px, at most
/**
 * How far the line is bent under a finger (down +, up -) once that has gone `by` px on: at first with it, then the paper comes after. Where
 * the finger turns back, what hangs is taken up before anything else: a line that is pushed up never hangs down (the owner, 27 December:
 * "이렇게 위로 가고 있는데도 이렇게 꼬다리가", "처음에 내리다가 위로 올라가면 저렇게 돼").
 */
export function bendOf(was, by) {
  const taken = was * by < 0 ? Math.sign(by) * Math.min(Math.abs(was), Math.abs(by)) : 0;
  const full = Math.sign(by) * BEND;
  return by === taken ? was + taken : full + (was + taken - full) * Math.exp(-Math.abs(by - taken) / 55);
}
