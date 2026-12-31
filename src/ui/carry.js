// The small marble a held room is while it is taken to a house (the owner, 5 December: "그 옮길 때 더 좋은 ui 디자인으로";
// 25 December, of one that swelled and shrank by the clock with a gleam running over it: "막 둥둥 거리고, 커졌다 작아졌다
// 그건 좋은데 너무 미감 없이 그러고. 막 광나고 그런 거 없애주고"). What it does now it does for a reason, as a drop of water
// in the hand would: it comes up out of the room, goes after the finger a touch behind it, draws out a little the way
// it is moved and rounds again when it rests, shrinks as a house is about to take it, and goes in through its door.
// Nothing moves while the finger is still. With 동작 줄이기 it is simply there.

import { h, icon } from "./dom.js";

const STIFF = 520; // how hard it is drawn to the finger, and how soon it comes to rest (a touch past, then there)
const DAMP = 38;

/** One step of a spring from (x, v) toward `to`: [x, v]. */
export function springStep(x, v, to, dt, stiff = STIFF, damp = DAMP) {
  const v1 = v + (-stiff * (x - to) - damp * v) * dt;
  return [x + v1 * dt, v1];
}

/** How a drop moved at (vx, vy) px/s is drawn out: { angle, along, across } (nothing under a slow pace, a tenth at most). */
export function drawnOut(vx, vy) {
  const speed = Math.hypot(vx, vy);
  const by = Math.min(0.1, Math.max(0, speed - 120) / 9000);
  return { angle: speed > 1 ? Math.atan2(vy, vx) : 0, along: 1 + by, across: 1 - by * 0.8 };
}

/**
 * mark: its icon's name; name: the room's; src: a picture to show instead of the icon. Returns { el, to(x, y), small(on), show(on), shown(), box(), into(rect),
 * remove() }: to() where the finger is; small() while a house is about to take it; show(false) while the room itself is
 * in the hand; into() it goes into the house at `rect` and is gone.
 */
export function carryMarble(mark, name, src = null) {
  const ball = h("span", { class: "ghost-icon" + (src ? " pic" : ""), style: src ? { backgroundImage: `url("${src}")` } : {} }, !src && icon(mark));
  const el = h("div", { class: "room-ghost", "aria-hidden": "true" }, ball, h("span", { class: "ghost-name", text: name }));
  document.body.append(el);
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let at = null; // where it is, and the finger
  let goal = null;
  let v = [0, 0];
  let size = [still ? 1 : 0.4, 0];
  let want = 1;
  let shown = true;
  let raf = 0;
  let last = 0;
  const paint = () => {
    el.style.translate = `${at[0].toFixed(1)}px ${at[1].toFixed(1)}px`;
    const { angle, along, across } = drawnOut(v[0], v[1]);
    // (Drawn out along its way: turned to it, stretched, turned back, so its mark stays upright.)
    ball.style.transform = still ? "" : `scale(${size[0].toFixed(4)}) rotate(${angle.toFixed(3)}rad) scale(${along.toFixed(4)}, ${across.toFixed(4)}) rotate(${(-angle).toFixed(3)}rad)`;
  };
  const step = (now) => {
    raf = 0;
    if (!el.isConnected) return;
    // Small steps of time, so a slow frame never throws it about.
    let left = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    while (left > 1e-4) {
      const dt = Math.min(0.008, left);
      left -= dt;
      for (const i of [0, 1]) [at[i], v[i]] = springStep(at[i], v[i], goal[i], dt);
      size = springStep(size[0], size[1], want, dt, 340, 26);
    }
    const calm = Math.hypot(goal[0] - at[0], goal[1] - at[1]) < 0.3 && Math.hypot(v[0], v[1]) < 6 && Math.abs(size[0] - want) < 0.003 && Math.abs(size[1]) < 0.03;
    if (calm) {
      at = [...goal];
      v = [0, 0];
      size = [want, 0];
      last = 0;
    } else raf = requestAnimationFrame(step);
    paint();
  };
  const run = () => {
    if (still) {
      at = [...goal];
      paint();
    } else raf ||= requestAnimationFrame(step);
  };
  return {
    el,
    to(x, y) {
      goal = [x, y];
      if (!at) {
        at = [x, y];
        paint();
      }
      // While the room itself is in the hand it waits right at the finger, to come up there.
      if (!shown) {
        at = [x, y];
        v = [0, 0];
        paint();
        return;
      }
      run();
    },
    small(on) {
      want = on ? 0.8 : 1;
      if (goal) run();
    },
    show(on) {
      if (shown === on) return;
      shown = on;
      el.classList.toggle("off", !on);
      if (on && !still) {
        size = [0.5, 0];
        run();
      }
    },
    shown: () => shown,
    box: () => ball.getBoundingClientRect(),
    /** In through the house's door, and gone. */
    into(rect) {
      cancelAnimationFrame(raf);
      if (still || !el.animate || !at) return void el.remove();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height * 0.7 - 0.25 * (ball.offsetTop + ball.offsetHeight / 2); // (the ball rides above the finger)
      el.classList.add("going-in");
      el.animate([{ translate: `${at[0]}px ${at[1]}px`, opacity: 1 }, { opacity: 1, offset: 0.6 }, { translate: `${x}px ${y}px`, scale: "0.25", opacity: 0 }], { duration: 230, easing: "cubic-bezier(0.5, 0, 0.75, 0.4)", fill: "forwards" })
        .finished.then(() => el.remove(), () => el.remove());
    },
    remove() {
      cancelAnimationFrame(raf);
      el.remove();
    },
  };
}
