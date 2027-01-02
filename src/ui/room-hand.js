// 손: the one bar at the foot of every room (the plan of 24 December, 10.6). The owner, 25 December, of a room's small tools:
// "잘 보편화 개편화해 주고"; 5 December, of two rows of tools over each other: "지금 3번째 거 너무 더럽지 않니??", and chose the
// bar that changes.
//
// Left end: back and forward, always there, two arrows without words. Middle: what one does most in this room. Right end:
// ＋ 넣기, the one way things come in: a small fan of what this room takes. While something is chosen (a card, a clip, words)
// the same bar holds what can be done with it, and a line over it says what it is; let go, it is the room's own again.
// So nothing floats between the nameplate and this bar, and what is chosen is never covered by its own tools.

import { h, icon, setIcon, swallowPress } from "./dom.js";
import { callLines } from "./string-line.js";

/**
 * The tools of one row, each kept by its id from draw to draw (a press belongs to the element it began on).
 * tool(id, sign, name, onclick, { label, cls, pressed, forFile }): sign is an icon's name, { text } or { color }.
 * all: a class every one of them has (a row that stands somewhere else than in the bar).
 */
export function toolsIn(parent, all = "") {
  return (id, sign, name, onclick, { label = name, cls = "", pressed, forFile = null } = {}) => {
    let b = [...parent.children].find((x) => x.id === id);
    if (!b) {
      b = forFile ? h("label", { id, for: forFile }) : h("button", { id, type: "button" });
      b.className = ["hand-tool", all, cls].filter(Boolean).join(" ");
      b.append(sign.text !== undefined ? h("b", { class: "hand-text" }) : sign.color !== undefined ? h("span", { class: "hand-swatch" }) : icon(sign), h("span", { class: "hand-name" }));
    }
    if (sign.text !== undefined) b.querySelector(".hand-text").textContent = sign.text;
    else if (sign.color !== undefined) b.querySelector(".hand-swatch").style.background = sign.color;
    else setIcon(b, sign);
    b.querySelector(".hand-name").textContent = name;
    b.setAttribute("aria-label", label);
    if (pressed === undefined) b.removeAttribute("aria-pressed");
    else b.setAttribute("aria-pressed", String(!!pressed));
    if (!forFile) b.onclick = (e) => { e.stopPropagation(); onclick(e); };
    else if (onclick) b.onclick = onclick;
    return b;
  };
}

/**
 * steps: the back and forward buttons; tools: the room's own; tail: what stays at the very end (the keyboard's 내리기);
 * add: { id, items(tool) } makes ＋ 넣기, whose fan holds what items gives (tool as toolsIn's), or { id, onclick } for a
 * ＋ that opens the room's own window.
 * Returns { el, mid, over, hold(row, say), held(), say(text), closeFan(), close() }; what a room has to say over the bar goes into `over`.
 */
export function roomHand({ id = null, cls = "", steps = [], tools = [], tail = [], add = null }) {
  const mid = h("div", { class: "hand-mid" }, ...tools);
  const plus = add && h("button", { class: "hand-add", id: add.id || "hand-add", type: "button", "aria-label": "넣기", onclick: () => press() },
    icon("plus"), h("span", { class: "hand-add-name", text: "넣기" }));
  const line = h("p", { class: "hand-say", role: "status", hidden: true });
  // All that stands over the bar stands in one column, each over the other: nothing in it can lie on anything else, whatever comes or goes. (A notice
  // stands over all of it: ui/dom.js toast.)
  const over = h("div", { class: "hand-over" }, line);
  const el = h("div", { class: "toolbar hand" + (cls ? " " + cls : ""), id, data: { foot: "" } }, h("div", { class: "hand-steps" }, ...steps), h("span", { class: "hand-line", "aria-hidden": "true" }), mid, plus, ...tail, over);
  let fan = null;
  let row = null;

  // ---- more than fits ----
  // Tools that do not all fit slide under the finger. The end they go on past is faded and has an arrow, which brings them.
  const arrow = (cls, way, name) => h("button", { class: cls, type: "button", hidden: true, "aria-label": name,
    onclick: (e) => {
      e.stopPropagation();
      const r = row || mid;
      r.scrollBy({ left: way * r.clientWidth * 0.8, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    } }, icon("back"));
  const less = arrow("hand-less", -1, "앞의 도구");
  const more = arrow("hand-more", 1, "도구 더 보기");
  el.append(less, more);
  function ends() {
    const r = row || mid;
    const slides = !r.classList.contains("editing") && r.scrollWidth > r.clientWidth + 2;
    const before = slides && r.scrollLeft > 4;
    const after = slides && r.scrollLeft < r.scrollWidth - r.clientWidth - 4;
    for (const [b, on, side] of [[less, before, "left"], [more, after, "right"]]) {
      r.classList.toggle("goes-" + side, on);
      b.hidden = !on;
      if (on) b.style.left = (side === "left" ? r.offsetLeft : r.offsetLeft + r.offsetWidth - b.offsetWidth) + "px";
    }
  }
  // (The rows change their own buttons, and the bar's glass runs to its new width: whatever moves them, the ends are asked again.)
  const sized = new ResizeObserver(ends);
  const filled = new MutationObserver(ends);
  const follow = (r) => {
    r.addEventListener("scroll", ends, { passive: true });
    sized.observe(r);
    filled.observe(r, { childList: true, attributes: true, attributeFilter: ["class"] });
  };
  const followed = new WeakSet([mid]);
  follow(mid);

  // ---- ＋ 넣기 ----
  function press() {
    if (add.onclick) return void add.onclick();
    if (fan) return void closeFan();
    fan = h("div", { class: "hand-fan", id: "hand-fan", role: "menu", "aria-label": "넣을 것" });
    const items = add.items(toolsIn(fan)).filter(Boolean);
    items.forEach((it, i) => {
      it.style.setProperty("--i", items.length - 1 - i);
      it.setAttribute("role", "menuitem");
    });
    fan.append(...items);
    // What is chosen closes it (a file's own chooser opens from the label's click, which goes on first). Heard on the way down:
    // a tool keeps its click to itself (toolsIn), and a fan left open took the next press for its own.
    fan.addEventListener("click", (e) => { if (e.target.closest?.(".hand-tool")) setTimeout(closeFan, 0); }, true);
    over.append(fan);
    el.classList.add("fanned");
    // (What can be put in: the line goes to each, up from the button.)
    const b = plus.getBoundingClientRect();
    callLines(items, { from: { x: b.left + b.width / 2, y: b.top }, wait: 90, step: 45, pull: 4 });
    plus.setAttribute("aria-expanded", "true");
    plus.querySelector(".hand-add-name").textContent = "닫기";
    window.addEventListener("pointerdown", away, true);
  }
  const away = (e) => {
    if (!fan || fan.contains(e.target) || plus.contains(e.target)) return;
    closeFan();
    // The bars work at once; on the room itself that press only puts the fan away.
    if (!e.target.closest?.(".plate, .toolbar, .ink-tools, .float")) swallowPress(e);
  };
  function closeFan() {
    window.removeEventListener("pointerdown", away, true);
    if (!fan) return;
    plus.removeAttribute("aria-expanded");
    plus.querySelector(".hand-add-name").textContent = "넣기";
    fan.remove();
    el.classList.remove("fanned");
    fan = null;
  }

  // ---- what is chosen ----
  /** Puts `next` (a row of tools, filled by fill) in the place of the room's own, or gives them back (null). */
  function hold(next, fill = null) {
    if (row === next && !fill) return;
    const from = el.isConnected ? el.offsetWidth : 0;
    fill?.();
    if (row !== next) {
      closeFan();
      row?.remove();
      row = next;
      el.classList.toggle("holding", !!row);
      if (row) {
        row.classList.add("hand-held");
        over.before(row);
        if (!followed.has(row)) {
          followed.add(row);
          follow(row);
        }
        row.scrollLeft = 0;
      }
    }
    ends();
    slide(from);
  }
  /** ＋ gives its word up when the room's own tools need the space. (Asked after they change; and as the screen turns.) */
  function fit() {
    if (!plus || !el.isConnected) return;
    el.classList.remove("tight");
    if (mid.scrollWidth > mid.clientWidth + 1) el.classList.add("tight");
  }
  let wide = 0;
  const watch = new ResizeObserver(() => {
    if (innerWidth === wide) return;
    wide = innerWidth;
    fit();
  });
  watch.observe(el);
  /** The glass runs from its old width to the new one, as one drop. */
  function slide(from) {
    const to = el.offsetWidth;
    if (!from || Math.abs(from - to) < 3 || !el.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.animate([{ width: from + "px" }, { width: to + "px" }], { duration: 260, easing: "cubic-bezier(0.32, 0.72, 0, 1)" });
  }
  /** A line over the bar about what is chosen: words, or an element of the caller's own (null: none). */
  function say(words) {
    line.replaceChildren(...(words ? [words] : []));
    line.hidden = !words;
  }

  return {
    el, mid, plus, over, say, hold, fit, closeFan, held: () => row,
    close() {
      closeFan();
      watch.disconnect();
      sized.disconnect();
      filled.disconnect();
    },
  };
}
