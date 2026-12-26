// When something was, drawn (core/time.js says it): the day large, small before it its year, small behind it the time of that
// day or its weekday. Where the line is narrow the year stands over the rest (ui/room-window.js fitPages, class two).

import { h } from "./dom.js";

export const whenParts = (w) => [w.year && h("i", { class: "yr", text: w.year + " " }), h("b", { text: w.day }), w.tail && h("i", { text: " " + w.tail })];
