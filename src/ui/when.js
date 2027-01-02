// When something was, drawn (core/time.js says it): the day large, small before it its year, small behind it the time of that
// day or its weekday. On a card the day is the very middle of the line, its year in tiny figures at the line's left end and the
// weekday at its right (the owner, 26 December: "진짜 줄처럼 거기에 아주 자그맣게 2026… 년은 빼고… 가운데에는 12월 16일", .ends in
// ui/room-window.js fitPages); where that is too narrow the two ends and their line stand over the day (class two).

import { h } from "./dom.js";

export const whenParts = (w) => [w.year && h("i", { class: "yr", "aria-label": w.year }, w.year.replace("년", ""), h("s", { class: "yr-word", text: "년" }), " "), h("b", { text: w.day }), w.tail && h("i", { text: " " + w.tail })];
