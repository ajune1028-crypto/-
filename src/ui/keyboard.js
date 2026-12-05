// The phone's keyboard while writing. The page keeps its size when the keyboard comes up (index.html:
// interactive-widget=resizes-visual, chosen 21 November so nothing flashes white and nothing reflows):
// the keyboard lies over the page, the bottom bar went under it, and the browser slid the page up to show
// the writing line, the top bar with it. The owner, 5 December: "텍스트 적으려고 하면 다른게 하나도
// 안보이거나", "그 텍스트 그거 올려지면 그 UI만 따로 보이게 해줘. 지금 너무 비효율적이야.. 화면 쓰는게".
// So the keyboard is measured and the room is told where the part of the screen still seen is: a writing
// room fits itself there, with its own tool row right on the keyboard (theme.css html.kb-up).
//
// Two ways a keyboard shows: the visible part of the page shrinks (a browser: visualViewport), or the
// whole window gets shorter (an app's frame or web view; what fitScale keeps --k through). An app that
// only slides its frame (iPad's Claude app) tells a page in the frame nothing: there nothing changes.

/** A keyboard is far taller than a browser's bar coming or going (about 56 px). */
const KEYBOARD_PX = 120;

const TEXT_INPUTS = new Set(["", "text", "search", "email", "url", "tel", "password", "number"]);

/** Is `el` a place one writes into (so a keyboard may be up for it)? */
export function editableNow(el) {
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (el.disabled || el.readOnly) return false;
  if (el.tagName === "TEXTAREA") return true;
  return el.tagName === "INPUT" && TEXT_INPUTS.has(String(el.type || "").toLowerCase());
}

/**
 * Where the screen is still seen while writing. In px of the page: `layoutH` the page's own height,
 * `vvTop`/`vvH` the part shown (visualViewport), `scale` its zoom, `tallest` the most the page has been
 * at this width, `typing` whether something one writes into has focus.
 * Returns { up, top, height, inset }: whether a keyboard is up, the part seen (top and height, in the
 * page) and how much of the page's bottom lies under the keyboard.
 */
export function keyboardFrom({ layoutH, vvTop = 0, vvH = layoutH, scale = 1, tallest = layoutH, typing = false }) {
  const whole = { up: false, top: 0, height: Math.round(layoutH), inset: 0 };
  // Two fingers zoomed the page: less of it is seen, but nothing lies over it.
  if (scale > 1.05) return whole;
  const top = Math.max(0, Math.round(vvTop));
  const height = Math.round(Math.min(vvH, layoutH - top));
  const inset = Math.max(0, Math.round(layoutH - top - height));
  const shrunk = Math.max(0, tallest - layoutH);
  if (!typing || (inset < KEYBOARD_PX && shrunk < KEYBOARD_PX)) return whole;
  return inset < KEYBOARD_PX ? { ...whole, up: true } : { up: true, top, height, inset };
}

/**
 * Watches the keyboard: <html> gets kb-up while one is up over something being written, and the part
 * still seen as --vv-top, --vv-h and --kb-inset (px). onChange(kb) when that changes. Measured once a
 * frame at most. Returns stop().
 */
export function watchKeyboard(onChange = () => {}) {
  const root = document.documentElement;
  let lastW = 0;
  let tallest = 0;
  let frame = 0;
  let now = { up: false, top: 0, height: 0, inset: 0 };
  const measure = () => {
    frame = 0;
    // Read when measured, not when started: a page may be given another (tests stand one in).
    const vv = window.visualViewport;
    const w = window.innerWidth;
    const layoutH = root.clientHeight || window.innerHeight;
    if (w !== lastW) {
      lastW = w;
      tallest = layoutH;
    } else tallest = Math.max(tallest, layoutH);
    const kb = keyboardFrom({
      layoutH,
      vvTop: vv ? vv.offsetTop : 0,
      vvH: vv ? vv.height : layoutH,
      scale: vv ? vv.scale : 1,
      tallest,
      typing: editableNow(document.activeElement),
    });
    if (kb.up === now.up && Math.abs(kb.top - now.top) < 1 && Math.abs(kb.height - now.height) < 1) return;
    now = kb;
    root.classList.toggle("kb-up", kb.up);
    if (kb.up) {
      root.style.setProperty("--vv-top", kb.top + "px");
      root.style.setProperty("--vv-h", kb.height + "px");
      root.style.setProperty("--kb-inset", kb.inset + "px");
    } else {
      for (const name of ["--vv-top", "--vv-h", "--kb-inset"]) root.style.removeProperty(name);
    }
    onChange(kb);
  };
  const soon = () => {
    if (!frame) frame = requestAnimationFrame(measure);
  };
  const vv = window.visualViewport;
  vv?.addEventListener("resize", soon);
  vv?.addEventListener("scroll", soon);
  window.addEventListener("resize", soon);
  // Focus moving is measured after it settles (between a field and the next, nothing is focused).
  document.addEventListener("focusin", soon);
  document.addEventListener("focusout", soon);
  measure();
  return {
    get now() {
      return now;
    },
    measure,
    stop() {
      cancelAnimationFrame(frame);
      vv?.removeEventListener("resize", soon);
      vv?.removeEventListener("scroll", soon);
      window.removeEventListener("resize", soon);
      document.removeEventListener("focusin", soon);
      document.removeEventListener("focusout", soon);
    },
  };
}
