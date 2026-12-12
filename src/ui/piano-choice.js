// The piano as one line in a room's settings (the owner, 12 December: "걍 피아노 없애자 너가 너무…
// 피아노 인식을 못해"): off, a recording is heard and seen as itself; on, the notes found in it can be
// heard as piano again (원본 · 피아노 · 둘 다), as before. Mine on all my devices (me-place.js).

import { h, toggle } from "./dom.js";
import { getSettings, setSetting } from "../identity.js";

/** The switch; `changed()` runs after it is turned, for the room to draw again. */
export function pianoChoice(app, changed = () => {}) {
  const on = !!getSettings(app.store).piano;
  return h("div", { class: "piano-choice" },
    toggle("set-piano", "피아노로도 듣기", on, (value) => {
      setSetting(app.store, "piano", value);
      app.events.emit("settings");
      changed(value);
    }),
    h("p", { class: "help", text: "켜면 부른 음을 찾아 피아노로도 들을 수 있어요 (원본 · 피아노 · 둘 다, 음 편집)." }));
}
