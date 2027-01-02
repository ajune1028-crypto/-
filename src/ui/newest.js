// The app on the phone's home screen stays open for days: what is put up meanwhile never reached it, only a page opened
// anew had it (the owner, 2 January: "아직 업데이트 안 됐어… 다른 것도 다 업데이트가 안 된 거야?"). So each time it is looked at
// again it asks which one is up now (built.txt, written beside the page by tools/bundle.mjs), and turns into that one
// while home is up and nothing is going on. In a room or an open window it waits until home is there again.

import { newest } from "../core/newest.js";
import { canShareIn } from "./share-in.js";

/** On the public address only. atHome() whether home is what is shown. */
export function keepNewest(app, atHome) {
  const built = document.querySelector('meta[name="hamkke-built"]')?.content || "";
  if (!built || !canShareIn()) return;
  const busy = () => !!document.querySelector(".scrim, #reference, #home-panel") || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || "");
  const it = newest({
    built,
    ask: async () => { const r = await fetch("built.txt", { cache: "no-store" }); return r.ok ? r.text() : ""; },
    quiet: () => atHome() && !app.session && !busy() && document.visibilityState === "visible",
    turn: () => location.reload(),
    kept: sessionStorage,
  });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void it.look(); });
  // (Back at home from a room, once what was left there has had a moment to go.)
  window.addEventListener("hashchange", () => setTimeout(() => { if (atHome()) void it.look(); }, 2500));
}
