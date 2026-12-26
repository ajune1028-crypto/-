// A note as a small sheet of paper (the owner, 26 December: "노트식으로 작은 종이, 즉 A4 같은 거, 그냥 종이 같은 거, 그거에 맞춘 그게
// 막 어디로 가고"): its first paper itself, only smaller - the same measures, so every line ends where it ends on the real one -
// with what is drawn on it, and the edges of the others behind it. Under it its name and its day.

import { h, icon } from "./dom.js";
import { paperOf, measures, MARGIN } from "../core/pages.js";
import { dayWords } from "../core/time.js";
import { pagePicture } from "./preview-pic.js";

/** How high a paper without an end is shown beside its width. */
const ENDLESS = 1.4142;

/** The sheet. wide: its width in rem; tone: 0, 1, 2 (the pastel of a note written straight from home), or null. */
export function miniPaper(note, { wide = 5.4, tone = null } = {}) {
  const paper = paperOf(note.paper);
  const m = measures(paper);
  const high = m.h || m.w * ENDLESS;
  const k = wide / m.w;
  const pages = Math.min(3, note.pages || 1);
  return h("span", { class: "mini" + (tone === null ? "" : " tone"), data: { pages: String(pages), tone: tone === null ? null : String(tone % 3) }, style: { width: wide + "rem", height: high * k + "rem" } },
    h("span", { class: "mini-page", data: { rule: paper.rule }, style: { width: m.w + "rem", height: high + "rem", transform: `scale(${k})`, padding: `${MARGIN.top}rem ${MARGIN.side}rem 0`, fontSize: m.size + "rem", lineHeight: m.line + "rem", "--pp-line": m.line + "rem", "--pp-top": MARGIN.top + "rem" } },
      h("span", { class: "mini-words", text: note.page ?? note.words ?? "" }),
      note.ink && h("i", { class: "mini-ink", style: { backgroundImage: `url("${note.ink}")` } })));
}

/** A note with its name and day under it. */
export function noteTile(note, { tone = null, wide = 5.4, onclick = null } = {}) {
  const when = dayWords(note.at);
  return h("button", { class: "note-tile", type: "button", data: { note: note.id }, "aria-label": `노트 ${note.title || "이름 없음"}`, onclick },
    miniPaper(note, { wide, tone }), h("b", { text: note.title || "이름 없음" }), when && h("em", { text: when.day }));
}

/** An empty sheet: the place for a new one. */
export function blankTile(label, { wide = 5.4, paper = null, onclick = null, id = null } = {}) {
  const m = measures(paperOf(paper));
  return h("button", { class: "note-tile blank", type: "button", id, "aria-label": label, onclick },
    h("span", { class: "mini blank", style: { width: wide + "rem", height: (wide / m.w) * (m.h || m.w * ENDLESS) + "rem" } }, icon("plus")), h("b", { text: label }));
}

/** What the list keeps of a note's first paper for this: { paper, page, ink }. strokes: what is drawn on it. */
export function firstPaper(paper, text, strokes) {
  const m = measures(paperOf(paper));
  return { paper: { ...paperOf(paper) }, page: String(text || "").slice(0, 1400), ink: strokes?.length ? pagePicture(strokes, m.w, m.h || m.w * ENDLESS) : null };
}
