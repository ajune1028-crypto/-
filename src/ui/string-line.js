// The line this app draws where something can be chosen (the owner, 26 December: "뭘 선택해야 될 때마다, 선택지가 나올 때마다 그 줄 선
// 같은 게 나오는 거야. 약간 튕기고… 원래는 까만색인데 선택지가 있는 것마다 그 선 그렇게 뾰로롱"). It is the string home's top hangs on
// (ui/sky.js): my colour runs from where the press was to its ends, it gives like a plucked string, and comes to rest.
//
// callLines() sends one to each thing that can be chosen now, the nearest to the press first, so the eye is led there and no
// words are needed. Each lies on the thing's own edge and sinks back into it. With 동작 줄이기 the edges light up and fade.

const NS = "http://www.w3.org/2000/svg";
export const SETTLE = 0.85; // s, by when a string hangs still again
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const n = (v) => String(Math.round(v * 100) / 100);

/** How far from its rest a line pulled `pull` px stands `t` seconds after it was let go: a swing and a half. */
export function swing(t, pull) {
  return t <= 0 || t >= SETTLE ? 0 : 1.9 * pull * Math.exp(-5.2 * t) * Math.sin(11.5 * t);
}

/** From 0 (at t = 0 s) to 1, a little past it and back: how a thing on the end of such a line springs out to its place. */
export function springTo(t) {
  return t <= 0 ? 0 : t >= 1.1 ? 1 : 1 - Math.exp(-7.5 * t) * Math.cos(12.5 * t);
}

/**
 * The line from (0, 0) to (w, 0) held `b` px off its rest at x, as path data: its two halves, each from x to its end
 * (so a colour can run along them from there), and what lies between it and its rest.
 */
export function stringPath(w, x, b) {
  const left = `C ${n(x * 0.55)} ${n(b)} ${n(x * 0.45)} 0 0 0`;
  const right = `C ${n(x + (w - x) * 0.45)} ${n(b)} ${n(x + (w - x) * 0.55)} 0 ${n(w)} 0`;
  const back = `C ${n(x * 0.45)} 0 ${n(x * 0.55)} ${n(b)} ${n(x)} ${n(b)}`;
  return { left: `M ${n(x)} ${n(b)} ${left}`, right: `M ${n(x)} ${n(b)} ${right}`, under: `M 0 0 ${back} ${right} Z` };
}

const soft = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** A soft curve through these points. */
const through = (pts) => pts.reduce((d, [x, y], i) => {
  if (!i) return `M ${n(x)} ${n(y)}`;
  const next = pts[i + 1];
  return d + (next ? ` Q ${n(x)} ${n(y)} ${n((x + next[0]) / 2)} ${n((y + next[1]) / 2)}` : ` L ${n(x)} ${n(y)}`);
}, "");

/**
 * Home's line from (0, 0) to (w, 0) as path data: one line that dips at x, `deep` px and `half` px to either side, and is held there
 * `s` px further by a finger: drawn down (s > 0) it is lowest at the finger; pushed up (s < 0) highest there, its ends staying behind.
 * left, right: from x to its ends, so a colour can run along them from there; under: what lies between it and the flat edge over it
 * (y 0); y: how low it is at x, low(u): and anywhere else.
 */
export function dipPath(w, { x, deep, half = 44, s = 0, gap = 0 }) {
  const low = (u) => (s < 0 ? -s : 0) + s * soft(u <= x ? u / Math.max(1, x) : (w - u) / Math.max(1, w - x)) + deep * soft(1 - Math.abs(u - x) / half);
  const way = (end) => {
    const to = end > x ? 1 : -1;
    const far = Math.abs(end - x);
    const pts = [];
    if (gap && far <= gap) return pts;
    for (let k = gap; k < far; k += k < half ? 2.75 : 13) pts.push([x + to * k, low(x + to * k)]);
    pts.push([end, low(end)]);
    return pts;
  };
  const [left, right] = [way(0), way(w)];
  return { left: through(left), right: through(right), under: `M 0 0 L ${[...left.slice().reverse(), ...(gap ? [[x, low(x)], ...right] : right.slice(1))].map(([u, v]) => n(u) + " " + n(v)).join(" L ")} L ${n(w)} 0 Z`, y: Number(n(low(x))), low };
}

/**
 * Which way a hand goes along: 1 down, -1 up. It has turned once it has come a few px back from the farthest it was. was: what this
 * gave for the last place of it, or null (it begins as going down).
 */
export function handWay(was, y, turn = 6) {
  if (!was) return { way: 1, y };
  const on = (y - was.y) * was.way;
  if (on >= 0) return { way: was.way, y };
  return -on > turn ? { way: -was.way, y } : was;
}

/**
 * One moment (dt, in s) of that line. c: { x, s, d, t } as it is, with their speeds vx, vs, vd, vt; goal: { x, s, d, t, held }; t is
 * the way its tip points (1 down, -1 up). Held it goes after the finger; let go it springs back to its place and swings out. Returns
 * whether it is still.
 */
export function cordStep(c, goal, dt) {
  const [kx, bx, ks, bs] = goal.held ? [760, 50, 900, 54] : [230, 20, 430, 13];
  let left = Math.min(dt, 0.06);
  while (left > 0) {
    const h = Math.min(0.006, left);
    left -= h;
    c.vx += ((goal.x - c.x) * kx - c.vx * bx) * h;
    c.vs += ((goal.s - c.s) * ks - c.vs * bs) * h;
    c.vd += ((goal.d - c.d) * 420 - c.vd * 24) * h;
    if (goal.t !== undefined) {
      c.vt += ((goal.t - c.t) * 620 - c.vt * 38) * h;
      c.t += c.vt * h;
    }
    c.x += c.vx * h;
    c.s += c.vs * h;
    c.d += c.vd * h;
  }
  const still = Math.abs(goal.x - c.x) < 0.25 && Math.abs(goal.s - c.s) < 0.12 && Math.abs(goal.d - c.d) < 0.12 && Math.abs(c.vx) < 4 && Math.abs(c.vs) < 3 && Math.abs(c.vd) < 3 && (goal.t === undefined || (Math.abs(goal.t - c.t) < 0.02 && Math.abs(c.vt) < 0.3));
  if (still) Object.assign(c, { x: goal.x, s: goal.s, d: goal.d, vx: 0, vs: 0, vd: 0, ...(goal.t === undefined ? {} : { t: goal.t, vt: 0 }) });
  return still;
}

/**
 * A thing's edge as two halves, from the middle of its top (or of its foot) round to the middle of the other side, its long
 * sides `b` px out: { left, right }. box: { x, y, w, h, r }.
 */
export function edgeHalves({ x, y, w, h, r }, { b = 0, top = true } = {}) {
  const k = Math.min(r, w / 2, h / 2);
  const mid = x + w / 2;
  const out = Math.min(1, Math.max(0, (w - 2 * k) / 60)) * b; // (a round thing has no side to pull)
  const grow = (b - out) * 0.45;
  const [X, Y, W, H, R] = [x - grow, y - grow, w + 2 * grow, h + 2 * grow, k + grow];
  const from = top ? Y - out : Y + H + out;
  const to = top ? Y + H + out : Y - out;
  const near = top ? Y : Y + H;
  const far = top ? Y + H : Y;
  const dir = top ? 1 : -1;
  const half = (s) => {
    const side = s > 0 ? X + W : X;
    const sweep = s * dir > 0 ? 1 : 0;
    return `M ${n(mid)} ${n(from)} Q ${n((mid + side - s * R) / 2)} ${n(from)} ${n(side - s * R)} ${n(near)} A ${n(R)} ${n(R)} 0 0 ${sweep} ${n(side)} ${n(near + dir * R)} V ${n(far - dir * R)} A ${n(R)} ${n(R)} 0 0 ${sweep} ${n(side - s * R)} ${n(far)} Q ${n((mid + side - s * R) / 2)} ${n(to)} ${n(mid)} ${n(to)}`;
  };
  return { left: half(-1), right: half(1) };
}

/** Out from the press, the nearest first: the order in which things are called. boxes: [{ x, y, w, h }]. */
export function callOrder(boxes, from) {
  const far = (b) => (from ? Math.hypot(b.x + b.w / 2 - from.x, b.y + b.h / 2 - from.y) : 0);
  return boxes.map((b, i) => [far(b), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, i]) => i);
}

const svgEl = (name, cls) => {
  const el = document.createElementNS(NS, name);
  if (cls) el.setAttribute("class", cls);
  return el;
};

/**
 * Lines run out to each of `els`, one after another. from: { x, y } where the press was; step: ms from one to the next;
 * wait: ms before the first; pull: how far they give, px; in order: as given rather than the nearest first; on(el, i): told as
 * each one's line sets out. gate(box): a line sets out only once this is true for its thing, `step` after the one before at the
 * earliest (they are called as something comes to them: 설정's tiles as its line passes); kick(moved) looks again. foot(): nothing
 * of them is drawn below this y on the screen. stand: they stand still, so where they are is asked again only when kick says they
 * have moved. Returns { stop(), kick(moved) }.
 */
export function callLines(els, { from = null, step = 62, wait = 0, pull = 5, ordered = false, on = null, gate = null, foot = null, stand = false } = {}) {
  const list = [...els].filter((el) => el?.isConnected);
  const corner = new Map(list.map((el) => [el, parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0]));
  const boxOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: corner.get(el) }; };
  const boxes = list.map(boxOf);
  const order = (ordered ? list.map((_, i) => i) : callOrder(boxes, from)).filter((i) => boxes[i].w > 4 && (gate || (boxes[i].y < innerHeight && boxes[i].y + boxes[i].h > 0)));
  if (!order.length) return { stop() {}, kick() {} };
  const layer = svgEl("svg", "call-lines");
  layer.setAttribute("aria-hidden", "true");
  const quiet = still();
  const lines = order.map((i, k) => {
    const g = svgEl("g", "call-line");
    const halves = [svgEl("path"), svgEl("path")];
    for (const p of halves) p.setAttribute("pathLength", "1");
    g.append(...halves);
    layer.append(g);
    return { el: list[i], i, box: boxes[i], g, halves, at: wait + k * step, begun: false, top: !from || from.y < boxes[i].y + boxes[i].h / 2 };
  });
  document.body.append(layer);
  const born = performance.now();
  let raf = 0;
  let last = wait - step; // when the latest was let out
  let moved = false;
  const draw = (l, b) => {
    const d = edgeHalves(l.box, { b, top: l.top });
    l.halves[0].setAttribute("d", d.left);
    l.halves[1].setAttribute("d", d.right);
  };
  const frame = (now) => {
    raf = 0;
    let going = false;
    // The window they were called in goes: they go with it, nothing of them is left standing (the owner, 27 December: "잔모양이 남는다").
    if (list[0].closest(".closing, .leaving") || !list.some((el) => el.isConnected)) return layer.remove();
    // (Everything is asked of the page before anything is drawn: between two drawings each question made it measure itself anew.)
    // (What a line lies on may still be coming to its place: the line goes with it.)
    if (!stand || moved) for (const l of lines) if (!l.over && l.el.isConnected) l.box = boxOf(l.el);
    moved = false;
    if (foot) layer.style.clipPath = `inset(0 0 ${Math.max(0, innerHeight - foot()).toFixed(1)}px 0)`;
    for (const l of lines) {
      if (gate && !l.open) {
        if (now - born < last + step || !l.el.isConnected || !gate(l.box)) continue;
        l.open = true;
        l.at = last = now - born;
      }
      if (l.over) continue;
      const t = (now - born - l.at) / 1000;
      if (t < 0) { going = true; continue; }
      if (!l.begun) {
        l.begun = true;
        on?.(l.el, l.i);
        draw(l, 0);
        if (quiet) l.g.animate([{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], { duration: 900, fill: "both" });
        else {
          for (const p of l.halves) p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 300, easing: "cubic-bezier(0.25, 0.75, 0.25, 1)", fill: "backwards" });
          l.g.animate([{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { duration: 1150, easing: "ease-in-out", fill: "both" });
        }
      }
      if (t < 1.2) going = true;
      else if (gate) l.over = true;
      if (!quiet) draw(l, swing(t, pull));
    }
    if (going && layer.isConnected) raf = requestAnimationFrame(frame);
    else if (!gate || lines.every((l) => l.open)) layer.remove();
  };
  raf = requestAnimationFrame(frame);
  return {
    stop() { cancelAnimationFrame(raf); layer.remove(); },
    kick(again = false) {
      moved ||= again;
      if (layer.isConnected) raf ||= requestAnimationFrame(frame);
    },
  };
}
