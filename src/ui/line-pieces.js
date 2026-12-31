// The room's own line under the title, of any room, as pieces of glass: each of its tools is taken off by itself, or the whole line
// by its tab, stands where it is put, and goes back (ui/glass-pieces.js). The owner, 26 December, of the 그림 방's line after the
// whiteboard's could be taken off: "맨위에 기능뭐시기 있는데. 그니까 제목한 아래에. 근데 이거는 또 안 붙어 있다… 그 방마다 좀 다른
// 것 같아. 너무 비효율적이야". One hand for every room; where things are is kept per kind of room, on this device.

import { h } from "./dom.js";
import { GlassPieces, fillStack, glassTab, readLayout } from "./glass-pieces.js";
import { railBand } from "./ink-pieces.js";
import { wholeLayout, LINE_SET } from "../core/pieces.js";

/**
 * kind: the kind of room; room(): its element; top: the line's glass (ui/room-plate.js); cls: the class of the row; things: its
 * tools, each with an id. Returns { stand(), close() }.
 */
export function linePieces({ store, kind, room, top, cls, things }) {
  const key = "linePieces:" + kind;
  const row = h("div", { class: "plate-line " + cls });
  const home = h("div", { class: "piece-home", data: { home: "plate", turn: "270" } });
  top.append(home);
  const place = () => pieces.place({ line: { el: row, each: things } });
  const pieces = new GlassPieces({
    set: LINE_SET,
    homes: [{
      el: home, glass: top, side: "bottom",
      build: (stack, parts, hidden) => {
        const shown = fillStack(home, stack, parts, hidden);
        if (!home.querySelector(":scope > .ink-tab")) home.append(glassTab());
        home.classList.toggle("empty", !shown);
      },
    }],
    read: () => readLayout(store, key, LINE_SET) || wholeLayout(null, LINE_SET),
    write: (layout) => store.set(key, layout || { stacks: [] }),
    redraw: () => place(),
    host: room,
    makeGlass: () => h("div", { class: "board-glass pieced floating", role: "toolbar", "aria-label": "이 방의 도구" }),
    band: () => railBand(room()),
    clear: () => [...(room()?.querySelectorAll(":scope > .ink-tools.rail:not(.floating)") || [])].filter((el) => el.getClientRects().length).map((el) => el.getBoundingClientRect()),
    stands: true,
    holds: true,
    barTop: () => Math.round((top.parentElement || top).getBoundingClientRect().bottom) + 10,
    carrying: (on) => room()?.classList.toggle("piece-carried", on),
    placed: () => top.classList.toggle("vacant", home.classList.contains("empty")),
  });
  const watch = new ResizeObserver(() => pieces.stand());
  return {
    /** Once the room is on the page. */
    start() {
      place();
      const el = room();
      if (el) watch.observe(el);
      if (top.parentElement) watch.observe(top.parentElement);
    },
    close() {
      watch.disconnect();
      pieces.release();
    },
  };
}
