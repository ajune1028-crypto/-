// 비서's face (a notebook with two eyes) and what it says ("비서가 말하는 것처럼").

import { h } from "./dom.js";

export function secretaryFace(cls = "") {
  const box = document.createElement("span");
  box.className = "sec-face" + (cls ? " " + cls : "");
  box.setAttribute("aria-hidden", "true");
  box.innerHTML = `<svg viewBox="0 0 48 48" fill="none"><rect class="sf-page" x="8" y="6" width="33" height="36" rx="10"/><path class="sf-spine" d="M8 16a10 10 0 0 1 8-9.800v35.600a10 10 0 0 1-8-9.800z"/><g class="sf-eyes"><rect x="21.600" y="19" width="3.500" height="6.400" rx="1.750"/><rect x="32" y="19" width="3.500" height="6.400" rx="1.750"/></g><path class="sf-mouth" d="M25.600 29.800c1.600 1.700 4.400 1.700 6 0"/></svg>`;
  return box;
}

export function secretarySays(text) {
  return h("div", { class: "sec-says" }, secretaryFace(), h("p", { class: "sec-bubble", text }));
}
