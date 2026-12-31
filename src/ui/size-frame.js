// 크기 틀: what is chosen, with a round dot at each corner to pull it larger or smaller. The owner, 25 December: "모든 그 크기나
// 그런거나 올가미로 등등 뭐든 크기나 캔바처럼… 크기 그런거 조정 가능이고"; 12 December: "크기조절을, 이미지 터치로도 되고, 여러 개도
// 다른것도 눌러서 되게". One frame for a photo, words, a drawing and what a 올가미 holds; its dots are those of a photo on a note
// (paper-pics.js). The corner across from the finger stays where it is.

import { h } from "./dom.js";

const LEAST = 46;
const CORNERS = { nw: [0, 0], ne: [1, 0], sw: [0, 1], se: [1, 1] };

/**
 * begin(): called as a pull starts; returns what is held:
 *   { least, most: how small and large it may go (times), scale(k, ax, ay), side(w): shown while the finger goes
 *     (ax, ay: 0 or 1, the corner that stays), drop(), cancel() }.
 * Returns { el, stand(box | null, { corners, side, wavy }), pulling }: box { x, y, w, h } on the layer it lies on, in pixels there.
 */
export function sizeFrame({ id = "size-frame", begin }) {
  const corner = (at) => h("span", { class: "pic-corner " + at, role: "slider", tabindex: "-1", "aria-label": "크기 (끌어서)", data: { at } });
  const side = h("span", { class: "size-side", role: "slider", tabindex: "-1", "aria-label": "너비 (끌어서)", data: { at: "e" } });
  const el = h("div", { class: "size-frame held", id, hidden: true }, Object.keys(CORNERS).map(corner), side);
  let box = null;
  let pull = null;

  el.addEventListener("pointerdown", (e) => {
    const at = e.target.closest?.("[data-at]")?.dataset.at;
    if (!at || pull || !box || (e.pointerType === "touch" && !e.isPrimary)) return;
    e.preventDefault();
    e.stopPropagation();
    const held = begin();
    if (!held) return;
    const from = { ...box };
    const c = CORNERS[at];
    const mine = (pull = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, held });
    e.target.setPointerCapture?.(e.pointerId);
    el.classList.add("pulling");
    const move = (ev) => {
      if (ev.pointerId !== mine.id || pull !== mine) return;
      const dx = ev.clientX - mine.x;
      const dy = ev.clientY - mine.y;
      if (!mine.moved && Math.hypot(dx, dy) < 3) return;
      mine.moved = true;
      if (!c) return void held.side(Math.max(1, from.w + dx));
      // How far along the frame's own diagonal the corner has gone: it follows a finger that goes askew.
      const wide = c[0] ? from.w : -from.w;
      const tall = c[1] ? from.h : -from.h;
      const k = 1 + (dx * wide + dy * tall) / (wide * wide + tall * tall || 1);
      held.scale(Math.max(held.least, Math.min(held.most, k)), 1 - c[0], 1 - c[1]);
    };
    const end = (ev) => {
      if (ev && ev.pointerId !== mine.id) return;
      stop();
      if (ev?.type === "pointerup" && mine.moved) held.drop();
      else held.cancel();
    };
    const stop = () => {
      for (const [t, fn] of [["pointermove", move], ["pointerup", end], ["pointercancel", end]]) el.removeEventListener(t, fn);
      el.classList.remove("pulling");
      if (pull === mine) pull = null;
    };
    mine.stop = () => { stop(); held.cancel(); };
    for (const [t, fn] of [["pointermove", move], ["pointerup", end], ["pointercancel", end]]) el.addEventListener(t, fn);
  });

  return {
    el,
    get pulling() { return !!pull; },
    /** A second finger, or the thing gone: as it was. */
    letGo() { pull?.stop(); },
    stand(to, { corners = true, side: wide = false } = {}) {
      box = to;
      el.hidden = !to;
      if (!to) return;
      // Something small stands inside the frame with room round it, so each dot has its own place for a finger.
      const w = Math.max(LEAST, to.w);
      const tall = Math.max(LEAST, to.h);
      el.style.transform = `translate(${to.x - (w - to.w) / 2}px, ${to.y - (tall - to.h) / 2}px)`;
      el.style.width = w + "px";
      el.style.height = tall + "px";
      el.classList.toggle("low", tall < 90);
      el.classList.toggle("no-corners", !corners);
      side.hidden = !wide;
    },
  };
}
