// The look of the house changed: it spreads from where it was pressed (the owner, 26 December: "색글라스 느낌으로 그게 적용되었다는 그런 삐링
// 뾰로롱… 모래 느낌으로 그 스프레드 그런 느낌으로다가 가고 뿅"; and of grains drawn over the screen: "단순히 저딴 텍스쳐로 표현되면 안 되는 것").
// Nothing is laid over the house: the house itself turns, grain by grain, from the old look to the new, the grains running outward,
// and just behind them the light that comes through the new glass passes over it once.
// Why it moves: one sees what has changed (all of the glass) and what changed it (the piece pressed).

import { h } from "./dom.js";

const MS = 640;
const WHOLE = 0.46; // of the disc's half: this far in it has no gaps

let disc = null;
/** A disc of sand: whole in the middle, thinning out in grains toward a rim that is no perfect circle. */
function sandDisc() {
  if (disc) return disc;
  const n = 480;
  const canvas = h("canvas", { width: n, height: n });
  const c = canvas.getContext("2d");
  const img = c.createImageData(n, n);
  const [p, q, r] = [1, 2, 3].map(() => Math.random() * 6.28);
  for (let y = 0, i = 3; y < n; y++) {
    for (let x = 0; x < n; x++, i += 4) {
      const dx = (x + 0.5) / n * 2 - 1;
      const dy = (y + 0.5) / n * 2 - 1;
      const a = Math.atan2(dy, dx);
      const far = Math.hypot(dx, dy) * (1.06 + 0.045 * Math.sin(3 * a + p) + 0.03 * Math.sin(7 * a + q) + 0.02 * Math.sin(12 * a + r));
      const want = far <= WHOLE ? 1 : far >= 1 ? 0 : (1 - (far - WHOLE) / (1 - WHOLE)) ** 1.8;
      img.data[i] = want === 1 || Math.random() < want ? 255 : 0;
    }
  }
  c.putImageData(img, 0, 0);
  disc = `url("${canvas.toDataURL("image/png")}")`;
  return disc;
}
/** Made before it is wanted, when there is nothing else to do. */
export const readySand = () => (window.requestIdleCallback || ((f) => setTimeout(f, 300)))(() => sandDisc());

let going = null;

/**
 * While it runs the browser gives every press to the page as a whole. A finger that comes meanwhile is not lost: what is under it is
 * shown at once as it is now, and gets the press.
 */
function heedFingers(run) {
  let at = null;
  const down = (e) => {
    if (e.target !== document.documentElement) return;
    at = { x: e.clientX, y: e.clientY };
    run.skipTransition();
  };
  const click = (e) => {
    if (!at || e.target !== document.documentElement || Math.hypot(e.clientX - at.x, e.clientY - at.y) > 10) return;
    const { x, y } = at;
    at = null;
    e.stopPropagation();
    document.elementFromPoint(x, y)?.closest("button, a, label, input, [role=button]")?.click();
  };
  addEventListener("pointerdown", down, true);
  addEventListener("click", click, true);
  // (The click of a press that ended it comes a little later.)
  return () => setTimeout(() => { removeEventListener("pointerdown", down, true); removeEventListener("click", click, true); }, 500);
}

/** apply(): makes the change. el: what was pressed. light: the colour of the light that passes (css). */
export function spreadFrom(el, apply, light) {
  going?.skipTransition();
  going = null;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden || !document.startViewTransition) return void apply();
  const b = el.getBoundingClientRect();
  const x = b.left + b.width / 2;
  const y = b.top + b.height / 2;
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const root = document.documentElement;
  root.style.setProperty("--sand-disc", sandDisc());
  const wave = h("div", { class: "light-run", "aria-hidden": "true", style: { "--light": light } });
  const run = document.startViewTransition(() => {
    apply();
    document.body.append(wave);
  });
  going = run;
  const heeded = heedFingers(run);
  run.ready.then(() => {
    const begin = b.width * 1.2;
    const end = (far * 2 * 1.12) / WHOLE;
    const at = (size) => ({ maskSize: `${size}px ${size}px`, maskPosition: `${x - size / 2}px ${y - size / 2}px`, webkitMaskSize: `${size}px ${size}px`, webkitMaskPosition: `${x - size / 2}px ${y - size / 2}px` });
    const how = { duration: MS, easing: "cubic-bezier(0.3, 0.1, 0.4, 1)", fill: "both" };
    root.animate([at(begin), at(end)], { ...how, pseudoElement: "::view-transition-new(root)" });
    // (The light keeps just inside the grains.)
    wave.animate([{ "--spread": begin * 0.4 + "px", "--from-x": x + "px", "--from-y": y + "px", opacity: 1 }, { opacity: 1, offset: 0.6 }, { "--spread": end * 0.36 + "px", "--from-x": x + "px", "--from-y": y + "px", opacity: 0 }], how);
  }).catch(() => { /* another was chosen before it began */ });
  run.finished.finally(() => {
    heeded();
    wave.remove();
    if (going !== run) return;
    going = null;
    root.style.removeProperty("--sand-disc");
  });
}
