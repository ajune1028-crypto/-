// The line between 일상 and 창작 is the house's pillar: a finger on one side moves that side's rooms, and one on the pillar moves the whole house, both sides together, as far as
// it goes (the owner, 2 January: "가운데에서… 내리면은 다 같이 한꺼번에 내려지는 그런 거, 그 내린 정도에 따라서. 원래는 하나하나씩만 내려갔는데"). Let go in flight, both run on
// together and come to rest. Held still it goes sideways as before (home.js splitHandle); a room whose edge lies under the finger is pressed and held as ever.

import { VelocityTracker } from "../core/fling.js";

const SLOP = 6; // px a finger goes up or down before it is that
const SLOWS = 460; // ms in which what runs on loses most (1 - 1/e) of its speed
const FASTEST = 7; // px/ms
const SLOWEST = 0.025;
const LINGER = 650; // ms its look stays after it stands still

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Each of these ({ at, most }) `d` further, none past its end. Returns whether any of them went. */
export function goTogether(places, d) {
  let went = false;
  for (const p of places) {
    const to = clamp(p.at + d, 0, p.most);
    if (to !== p.at) went = true;
    p.at = to;
  }
  return went;
}

/** How far down the house that is, 0 to 1 (by the longer side). */
export function shareOf(places) {
  const long = places.reduce((a, p) => (p.most > a.most ? p : a), { at: 0, most: 0 });
  return long.most ? long.at / long.most : 0;
}

/** What goes `v` px/ms by itself, `dt` ms later: how far it came, how fast it is then. */
export function runOn(v, dt) {
  const left = Math.exp(-dt / SLOWS);
  return { d: v * SLOWS * (1 - left), v: v * left };
}

/**
 * Lets the pillar of `root` be drawn. lists(): the two sides' lists now; stands(): where the pillar is on the screen ({ x, top, bottom, reach }), or null while it is not to be taken;
 * mine(e): whether what was pressed leaves it to the pillar; show(far, on): how far down the house one is, while it goes and a moment after.
 * Returns { going(), off() }.
 */
export function pillar(root, { lists, stands, mine = () => true, show = () => {} }) {
  let g = null; // the finger: { id, x, y, on, track }
  let run = 0; // what runs on by itself: its frame
  let places = [];
  let fade = 0;
  let spent = false; // the press that ends it opens nothing

  const take = () => {
    places = lists().map((el) => ({ el, at: el.scrollTop, most: Math.max(0, el.scrollHeight - el.clientHeight) }));
  };
  const go = (d) => {
    const went = goTogether(places, d);
    if (went) for (const p of places) if (Math.abs(p.el.scrollTop - p.at) > 0.2) p.el.scrollTop = p.at;
    return went;
  };
  const look = (on) => {
    clearTimeout(fade);
    if (!places.some((p) => p.most)) return;
    show(shareOf(places), true);
    if (!on) fade = setTimeout(() => show(shareOf(places), false), LINGER);
  };
  const stop = () => {
    if (!run) return false;
    cancelAnimationFrame(run);
    run = 0;
    look(false);
    return true;
  };
  /** On by itself: thrown (v), or a wheel's turn still to be gone (rest). */
  let rest = 0;
  const runs = (v) => {
    cancelAnimationFrame(run);
    let was = performance.now();
    const step = (now) => {
      const dt = Math.min(50, Math.max(1, now - was));
      was = now;
      let d;
      if (v) ({ d, v } = runOn(v, dt));
      else {
        d = rest * (1 - Math.exp(-dt / 55));
        rest -= d;
      }
      const went = go(d);
      if (!went || (v ? Math.abs(v) < SLOWEST : Math.abs(rest) < 0.5)) {
        run = rest = 0;
        return void look(false);
      }
      look(true);
      run = requestAnimationFrame(step);
    };
    run = requestAnimationFrame(step);
  };
  const within = (x, y) => {
    const p = stands();
    return !!p && Math.abs(x - p.x) <= p.reach && y >= p.top && y <= p.bottom;
  };
  /** Up or down far enough, and more so than sideways. */
  const drawn = (x, y) => Math.abs(y - g.y) >= SLOP && Math.abs(y - g.y) > 1.2 * Math.abs(x - g.x);

  const down = (e) => {
    // (A finger put down while it runs on stops it, and opens nothing: as any list on a phone.)
    spent = stop() && e.pointerType !== "mouse";
    if (g || (e.pointerType === "mouse" && e.button !== 0) || !within(e.clientX, e.clientY) || !mine(e)) return;
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, track: new VelocityTracker() };
    g.track.add(e.timeStamp, e.clientX, e.clientY);
  };
  const begin = () => {
    g.on = true;
    spent = true;
    take();
    // A list still running on from its own throw stands still first.
    for (const p of places) {
      p.el.style.overflowY = "hidden";
      void p.el.scrollTop;
      p.el.style.overflowY = "";
    }
  };
  const move = (e) => {
    if (!g || e.pointerId !== g.id) return;
    g.track.add(e.timeStamp, e.clientX, e.clientY);
    if (!g.on) {
      if (!stands()) return void (g = null);
      if (!drawn(e.clientX, e.clientY)) {
        if (Math.abs(e.clientX - g.x) > 12) g = null; // sideways: not this
        return;
      }
      begin();
      g.at = g.y + Math.sign(e.clientY - g.y) * SLOP; // (it does not jump by what it took to tell)
    }
    go(g.at - e.clientY);
    g.at = e.clientY;
    look(true);
  };
  const up = (e) => {
    if (!g || e.pointerId !== g.id) return;
    const was = g;
    g = null;
    if (!was.on) return;
    const v = e.type === "pointerup" ? clamp(-was.track.velocity(e.timeStamp).vy, -FASTEST, FASTEST) : 0;
    if (Math.abs(v) > 0.1) runs(v);
    else look(false);
  };
  // The phone itself scrolls nothing under this finger. (Asked with every move: it may say so only before it has begun.)
  const still = (e) => {
    const t = g && e.touches.length === 1 && e.touches[0];
    if (t && e.cancelable && (g.on || drawn(t.clientX, t.clientY))) e.preventDefault();
  };
  const click = (e) => {
    if (!spent) return;
    spent = false;
    if (!e.detail) return; // (a key's press is its own)
    e.stopPropagation();
    e.preventDefault();
  };
  const wheel = (e) => {
    if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !within(e.clientX, e.clientY) || !mine(e)) return;
    e.preventDefault();
    if (!run) take();
    rest += e.deltaY * (e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? innerHeight * 0.9 : 1);
    if (!run) runs(0);
  };
  const on = [["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointercancel", up], ["touchmove", still], ["click", click], ["wheel", wheel]];
  for (const [type, fn] of on) root.addEventListener(type, fn, { capture: true, passive: false });
  return {
    going: () => !!g?.on,
    off() {
      g = null;
      stop();
      clearTimeout(fade);
      for (const [type, fn] of on) root.removeEventListener(type, fn, { capture: true });
    },
  };
}
