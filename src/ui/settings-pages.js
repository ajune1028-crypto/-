// Settings in pages, on home (ui/home.js) and in a room (ui/room-settings.js): the first page names everything there is and what
// is in it, all in sight at once; each opens one step in, sliding from the side, '‹' leads back (the owner, 21 November:
// "설정을 더 간편하고 좋게"; iOS 설정, the Stack Panel the owner sent).

import { h, icon } from "./dom.js";

/**
 * panel: the sheet's; title: what the first page is called; inHead: the way back stands beside the name at the sheet's top (a
 * room's sheet), else at the head of each page. Returns { main, go(id), page(id, name, ...children), link(...) }.
 */
export function settingsPages(panel, title, { inHead = false } = {}) {
  const pages = new Map();
  const main = h("div", { class: "settings-page", data: { settingsPage: "main" } });
  pages.set("main", main);
  let at = "main";
  const go = (id) => {
    const back = id === "main" || pages.get(at)?.dataset.from === id;
    at = id;
    for (const [key, el] of pages) el.hidden = key !== id;
    const now = pages.get(id);
    now.classList.remove("in", "out");
    void now.offsetWidth;
    now.classList.add(back ? "out" : "in");
    panel.scrollTop = 0;
    // (In the row under the names stands where one is.)
    const head = panel.closest(".panel")?.querySelector(".sheet-head");
    const name = head?.querySelector("h2");
    if (name) name.textContent = now.querySelector(".settings-page-title")?.textContent || title;
    if (!inHead || !head) return;
    head.querySelector(".settings-way")?.remove();
    if (id !== "main") head.prepend(h("button", { class: "icon-btn settings-way", type: "button", "aria-label": "뒤로", data: { settingsBack: "" }, onclick: () => go(now.dataset.from || "main") }, icon("back")));
  };
  /** A page one step in; from: the page it is opened from, when that is not the first. */
  const page = (id, name, ...children) => {
    const el = h("div", { class: "settings-page sub", data: { settingsPage: id }, hidden: true },
      !inHead && h("button", { class: "settings-back", type: "button", data: { settingsBack: "" }, onclick: () => go(el.dataset.from || "main") }, icon("back"), h("span", { text: title })),
      h("p", { class: "settings-page-title", hidden: inHead, text: name }),
      ...children);
    pages.set(id, el);
    return el;
  };
  /** The way to a page: its name, what is in it, and (sign) something that shows it. */
  const link = (id, label, hint, attrs = {}, sign = null) => h("button", { class: "settings-link" + (sign ? " signed" : ""), type: "button", ...attrs, data: { settingsPart: id }, onclick: () => go(id) },
    sign && h("span", { class: "settings-sign" }, sign),
    h("span", { class: "settings-link-text" }, h("span", { class: "settings-link-label", text: label }), hint && h("span", { class: "settings-link-hint", text: hint })),
    h("span", { class: "settings-link-go", "aria-hidden": "true", text: "›" }));
  return { main, go, page, link };
}
