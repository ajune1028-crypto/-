// A room as home shows it (the owner, 25 December, about a card: "서로 뭐를 의미하고 뭐가 전달이 되어야 하고 이것의 본질은
// 뭐고"): its name on top, and under it one page of a picture diary - the day on its first line, what the room holds
// written, sung or drawn beneath. The day says the most ("누가 들어왔는지보단 날짜가 더욱 더욱 중요") and has its line for itself.
// Whoever is in it with me sits on the card's lower right corner, as on a window's sill, at every size that has a day
// ("방에 누가 있었는지… 방 아이콘에"; the plan of 25 December, 15절): what lies on the page is in their colours, and round each face is the same
// colour. What is seen is never a drawing about the room: words stand in their writers' colours on their
// lines, a recording is its own wave in its singer's, a board shows its photos, words and recordings where they lie, a
// drawing its paper, a flipbook its film. So the page itself says what kind of room it is, and the kind's round mark
// stands only where nothing is to be seen ("그럴 필요 없잖아", "미리보기 없애면 그 아이콘이 나오고"). The smaller the page, the nearer it
// looks: a board as small as an icon shows its part with the most to see, not all of it as specks (core/preview.js
// nearBoard). How much of the page shows and in what shape it is cut out is each one's own (core/home-look.js).

import { h, icon } from "./dom.js";
import { kindInfo } from "./kinds.js";
import { currentTheme } from "./theme.js";
import { memberColor, personColor } from "../core/paint.js";
import { inkColor } from "./ink.js";
import { validPreview, nearBoard, nearCards } from "../core/preview.js";
import { saidName } from "../core/face.js";
import { factsText } from "../core/room-facts.js";
import { saidPeople, daySize, nameSize, pictureSpot, waveBars, emWidth } from "../core/page-fit.js";
import { lookOf, beadOf, cutPath, pieceSize, SHAPE_PATHS, SHAPE_ROOM, PAGE_W, PAGE_H } from "../core/home-look.js";
import { houseShape } from "./house.js";
import { nameWidth, textWidth, HOUSE } from "./room-houses.js";
import { faceOf } from "./face.js";

const NS = "http://www.w3.org/2000/svg";
const svg = (name, attrs = {}, ...kids) => {
  const el = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  el.append(...kids);
  return el;
};
/** A colour kept in a preview (core/preview.js), on this paper. */
const toneColor = (tone) => (typeof tone === "string" ? personColor({ hex: tone }, currentTheme()) : memberColor(tone, currentTheme()));

const PAPERS = { "daily-text": "words", "creative-song": "song", "creative-draw": "draw", "creative-anim": "film", "creative-board": "board" };

/**
 * The page: `pic` is the room's kept picture (ui/preview-pic.js), `door` the photo I hung on it, `piano` whether notes are shown on this device, `when`
 * the day something was last made in it (core/time.js dayWords), `look` how much of what it holds shows, and cut out in
 * what shape (core/home-look.js lookOf).
 */
export function roomWindow(room, { pic = null, door = null, piano = false, when = null, look = lookOf(null) } = {}) {
  const kind = kindInfo(room.kind);
  const name = kind?.name || "새 버전의 방";
  const hung = look.w === "door" && door ? { kind: "photo", el: photoView(door) } : null;
  const face = look.off ? null : hung || pageFace(room, pic, piano);
  const cut = face && look.s !== "page";
  const bead = beadOf(look);
  return h("span", { class: "room-thumb" + (face ? "" : " no-preview") + (cut ? " pieced" : "") + (face && look.k !== 100 ? " sized" : "") + (face && look.b >= 97 ? " bare" : ""), style: { "--bead": String(bead.size), "--bx": String(bead.x), "--by": String(bead.y), "--k": String(look.k / 100) }, data: { paper: PAPERS[room.kind || "daily-text"] || "plain", face: face ? face.kind : "none" } },
    h("span", { class: "page-head" },
      h("span", { class: "page-day" },
        h("span", { class: "room-logo", role: "img", "aria-label": name, title: name }, icon(kind?.icon || "lines")),
        when && h("span", { class: "room-when" + (when.fresh ? " fresh" : "") }, h("b", { text: when.day, data: when.short ? { short: when.short, long: when.day } : {} })))),
    h("span", { class: "page-in" }, cut ? pieceView(look, (look.s !== "cut" && !hung && locketView(room.preview, pic)) || face.el) : face?.el));
}

/** A photo that fills its page or its shape. */
const photoView = (url) => h("i", { class: "room-preview room-preview-photo", style: { backgroundImage: `url("${url}")` } });

/** A board with photos, cut out in a shape: its largest photo fills the shape, as in a locket. */
function locketView(p, pic) {
  if (!pic?.photos?.length || p?.t !== "board" || !Array.isArray(p.cards)) return null;
  const sizes = p.cards.filter((c) => c[4] === "p").map((c) => c[2] * c[3]);
  const best = pic.photos.map((url, i) => [url, sizes[i] || 0]).filter(([url]) => url).sort((a, b) => b[1] - a[1])[0];
  return best ? photoView(best[0]) : null;
}

/** A room's page (or the photo hung on it) as it lies when it is cut (PAGE_W × PAGE_H), for the cutting board (ui/look-cutter.js); null: nothing on it. */
export function roomPage(room, { pic = null, door = null, piano = false } = {}) {
  const face = door ? { kind: "photo", el: photoView(door) } : pageFace(room, pic, piano);
  if (!face) return null;
  const el = h("div", { class: "room-thumb pieced cut-page", data: { paper: PAPERS[room.kind || "daily-text"] || "plain", face: face.kind } },
    h("span", { class: "piece", data: { shape: "cut" } }, h("span", { class: "piece-page" }, face.el)));
  const pv = el.querySelector(".pv-pic[data-box]");
  if (pv) {
    const film = pv.parentElement.classList.contains("film") ? 13 : 0;
    const s = pictureSpot(pv.dataset.box.split(" ").map(Number), PAGE_W - 2 * film, PAGE_H - (film ? 6 : 0), { pad: 4 });
    Object.assign(pv.style, { left: s.left + "px", top: s.top + "px", width: s.width + "px", height: s.height + "px" });
  }
  return el;
}

/**
 * What the room holds, cut out in the shape I chose for it (core/home-look.js) and stuck on the glass with the white rim
 * of a sticker. A shape is cut from a page laid out for it, in the room it has inside (SHAPE_ROOM); what I drew round is
 * cut from the page as it lies.
 */
function pieceView(look, el) {
  const cut = look.s === "cut" ? cutPath(look.cut) : null;
  const { d, x, y, w, h: high } = cut || { d: SHAPE_PATHS[look.s], x: 0, y: 0, w: 100, h: 100 };
  const view = [x, y, w, high].map((v) => Math.round(v * 10) / 10).join(" ");
  const mask = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='${view}' preserveAspectRatio='none'><path d='${d}'/></svg>")`;
  const room = SHAPE_ROOM[look.s];
  return h("span", { class: "piece", data: { shape: look.s, box: view, k: String(look.k) }, style: room ? { "--rx": room[0] + "%", "--ry": room[1] + "%", "--rw": room[2] + "%", "--rh": room[3] + "%" } : {} },
    // (On a card only the first of these is drawn, the lip of light under it; standing alone, one cell large, all four are its
    // own edge of glass, from outside in.)
    svg("svg", { class: "piece-rim", viewBox: view, preserveAspectRatio: "none", "aria-hidden": "true" }, ...[0, 1, 2, 3].map(() => svg("path", { d, "vector-effect": "non-scaling-stroke" }))),
    h("span", { class: "piece-in", style: { maskImage: mask, webkitMaskImage: mask } }, h("span", { class: "piece-page" }, el),
      svg("svg", { class: "piece-dip", viewBox: view, preserveAspectRatio: "none", "aria-hidden": "true" }, ...[0, 1, 2, 3].map(() => svg("path", { d, "vector-effect": "non-scaling-stroke" })))));
}

function pageFace(room, pic, piano) {
  const shown = pictureView(pic);
  if (shown) return { kind: "drawing", el: shown };
  const p = room.preview;
  if (!validPreview(p)) return null;
  if (p.t === "text") return { kind: "words", el: wordsView(p) };
  if (p.t === "song") {
    const el = songView(p, piano);
    return el && { kind: "song", el };
  }
  if (p.t === "draw") return { kind: "drawing", el: linesView(p) };
  return { kind: "board", el: boardView(p, pic) };
}

function wordsView(p) {
  if (!p.runs) return h("span", { class: "room-preview room-preview-text", text: p.line });
  return h("span", { class: "room-preview room-preview-text" }, p.runs.map(([text, tone]) => h("span", { style: { "--c": toneColor(tone) }, text })));
}

/**
 * What is drawn in a room as it was painted there (ui/preview-pic.js): a picture, or a flipbook's
 * frames one after another (still when motion is turned down). Null when none is kept.
 */
function pictureView(pic) {
  if (!pic || pic.ink) return null;
  return h("span", { class: "room-preview room-preview-pic" + (pic.n > 1 ? " film" : ""), "aria-hidden": "true", style: pic.paper ? { backgroundColor: pic.paper } : {} },
    h("i", { class: "pv-pic", data: pic.box ? { box: pic.box.join(" ") } : {}, style: { backgroundImage: `url("${pic.img}")`, "--n": String(pic.n), "--ms": (pic.ms || 1000) + "ms" } }));
}

/** A recording's wave: round-ended bars, drawn as many as there is room for once it stands on home (fitPages). */
function wave(digits, box = null) {
  const el = svg("svg", { class: "pv-wave", preserveAspectRatio: "none", "aria-hidden": "true", "data-wave": digits, ...(box || {}) }, svg("path"));
  setBars(el, digits.length);
  return el;
}
function setBars(el, n) {
  if (el.dataset.bars === String(n)) return;
  el.dataset.bars = String(n);
  el.setAttribute("viewBox", `0 0 ${n} 20`);
  el.firstChild.setAttribute("d", waveBars(el.dataset.wave, n).map((v, i) => `M${i + 0.5} ${(10 - Math.max(0.35, v * 9)).toFixed(2)}V${(10 + Math.max(0.35, v * 9)).toFixed(2)}`).join(""));
}
const BAR = 2.7; // px from one bar to the next

/** The recordings on their rows as they lie in the room, each a piece of coloured glass with its own wave. */
function songView(p, piano) {
  const clips = p.clips || [];
  if (!clips.length && !p.notes.length) return null;
  // What there is fills the page: the rows sung on, and the time from the first of them to the end of the last.
  const used = [...new Set(clips.map((c) => c[2]))].sort((a, b) => a - b).slice(0, 4);
  const rows = Math.max(1, used.length);
  const seen = [...clips, ...(piano ? p.notes : [])];
  const from = Math.min(...seen.map((c) => c[0]));
  const span = Math.max(1, Math.max(...seen.map((c) => c[0] + c[1])) - from);
  const pct = (v) => Math.round((v / span) * 1000) / 10 + "%";
  const el = h("span", { class: "room-preview room-preview-song", "aria-hidden": "true", style: { "--rows": String(rows) } },
    clips.map(([x, w, lane], i) => {
      const [tone, digits, muted] = p.waves?.[i] || [];
      const row = used.indexOf(lane);
      return row >= 0 && h("span", { class: "pv-clip" + (muted ? " muted" : ""), style: { left: pct(x - from), width: pct(w), "--row": String(row), ...(tone != null ? { "--c": toneColor(tone) } : {}) } },
        digits && !(piano && p.notes.length) && wave(digits));
    }),
    // The notes only where the piano is on: without it the room shows its takes, and so does this.
    (piano ? p.notes : []).map(([x, w, y]) => h("span", { class: "pv-note", style: { left: pct(x - from), width: pct(w), top: 8 + y * 0.62 + "%" } })));
  return el;
}

/** A drawing's own lines in their own colours (a black line kept as it was drawn): rooms whose picture is not kept. */
function linesView(p) {
  const el = svg("svg", { class: "room-preview room-preview-draw", viewBox: "0 0 100 60", "aria-hidden": "true" });
  for (const [c, w, filled, ...pts] of p.lines) {
    const colour = inkColor(c, true);
    el.append(filled ? svg("polygon", { points: pts.join(" "), fill: colour, stroke: "none" })
      : svg("polyline", { points: pts.join(" "), fill: "none", stroke: colour, "stroke-width": w, "stroke-linecap": "round", "stroke-linejoin": "round" }));
  }
  return el;
}

let clipIds = 0;
/**
 * The board from above: what is drawn on it, its photos, words and recordings where they lie. small: how wide (px) its page
 * is when it is as small as an icon's; it is seen from near then.
 */
function boardView(p, pic, small = 0) {
  const near = small ? pic?.near || nearBoard(p) : null;
  // The page is filled with what is on the board, whatever its shape (a few small things are not blown up without end).
  const x0 = p.map ? 0 : Math.min(...p.cards.map((c) => c[0]));
  const y0 = p.map ? 0 : Math.min(...p.cards.map((c) => c[1]));
  const wide = (p.map ? 100 : Math.max(...p.cards.map((c) => c[0] + c[2]))) - x0;
  const high = (p.map ? 60 : Math.max(...p.cards.map((c) => c[1] + c[3]))) - y0;
  const w0 = Math.max(wide, 44) + 7;
  const h0 = Math.max(high, 26) + 5;
  const el = svg("svg", { class: "room-preview room-preview-board", viewBox: (near ? [...near, near[2]] : [x0 + wide / 2 - w0 / 2, y0 + high / 2 - h0 / 2, w0, h0]).map((v) => Math.round(v * 10) / 10).join(" "), "aria-hidden": "true" });
  el.board = { p, pic, small };
  // What is drawn on the board, under its cards (painted as drawn; turned for 어둡게 as the board turns it).
  if (pic?.ink && pic.img && p.map) el.append(svg("image", { href: pic.img, x: 0, y: 0, width: 100, height: 60, preserveAspectRatio: "none", class: "pv-ink" + (currentTheme() === "dark" ? " dark" : "") }));
  const photoOf = new Map(p.cards.map((c, i) => [i, c[4]]).filter(([, k]) => k === "p").map(([i], n) => [i, n]));
  const shown = near ? nearCards(p, near) : p.cards.map(([x, y, w, hgt], i) => ({ i, x, y, w, h: hgt }));
  shown.forEach(({ i, x, y, w, h: hgt }) => {
    const k = p.cards[i][4];
    const look = p.looks?.[i];
    const card = (more = {}) => svg("rect", { x, y, width: w, height: hgt, rx: Math.min(1.6, hgt / 3), class: "pv-card pv-" + k, ...more });
    if (k === "p") {
      const thumb = pic?.photos?.[photoOf.get(i)];
      if (!thumb) return void el.append(card());
      const id = "pv-photo-" + ++clipIds;
      el.append(svg("clipPath", { id }, svg("rect", { x, y, width: w, height: hgt, rx: 1.4 })),
        svg("image", { href: thumb, x, y, width: w, height: hgt, preserveAspectRatio: "xMidYMid slice", "clip-path": `url(#${id})`, class: "pv-photo" }));
      return;
    }
    if (!look) return void el.append(card());
    const colour = toneColor(look[0]);
    if (k === "s") {
      const line = wave(look[1], { x: x + 1.2, y: y + hgt * 0.16, width: Math.max(1, w - 2.4), height: hgt * 0.68, style: `--c:${colour}` });
      if (near) setBars(line, Math.max(3, Math.min(look[1].length * 2, Math.round((((w - 2.4) / near[2]) * small) / BAR))));
      return void el.append(card({ style: `--c:${colour}` }), line);
    }
    const lines = look[1].split("\n");
    // As large as they stand there; words kept before that was known, as the card's box lets them.
    const size = Number.isFinite(look[3]) ? Math.max(2.2, look[3]) : Math.min(6, (hgt / Math.max(1, lines.length)) * 0.6, w / Math.max(1, ...lines.map(emWidth)));
    el.append(svg("text", { class: "pv-words", x, y, "font-size": size.toFixed(2), fill: colour }, ...lines.map((t, n) => {
      const line = svg("tspan", { x, dy: (n ? size * 1.24 : size * 0.96).toFixed(2) });
      line.textContent = t;
      return line;
    })));
  });
  return el;
}

/** A shape on a one-square room stands a little over its square, so each looks as large as the squares beside it. */
const ON_ICON = { circle: 1.06, heart: 1.1, star: 1.2, cloud: 1.2 };

/**
 * Fits what is on these rooms' pages to the pages as they stand now: words that run past the foot melt there (those that
 * fit stand whole), a drawing fills its page whatever the page's shape, and under it stand as many of its people as the
 * line has room for. All is read first and written after, so many rooms cost one layout.
 */
export function fitPages(cells) {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  // Pieces first: what lies on them is fitted to the size they get.
  const cuts = [];
  for (const cell of cells) {
    const piece = cell.querySelector(".piece");
    const on = piece?.parentElement;
    if (!on?.clientWidth) continue;
    const [x, y, w, high] = piece.dataset.box.split(" ").map(Number);
    const rim = 0.2 * rem;
    cuts.push([piece, x, y, w, pieceSize(w, high, on.clientWidth - 2 * rim, on.clientHeight - 2 * rim, cell.dataset.look === "icon" ? 100 * (ON_ICON[piece.dataset.shape] || 1) : cell.dataset.look === "line" ? 100 : Number(piece.dataset.k))]);
  }
  for (const [piece, x, y, w, size] of cuts) {
    Object.assign(piece.style, { width: size.width + "px", height: size.height + "px" });
    if (piece.dataset.shape === "cut") piece.querySelector(".piece-page").style.transform = `scale(${size.width / w}) translate(${-x}px, ${-y}px)`;
  }
  const todo = [];
  for (const cell of cells) {
    // The smaller the page, the nearer it looks at a board.
    const map = cell.querySelector(".room-preview-board");
    if (map?.board && !map.closest('.piece[data-shape="cut"]')) {
      const wide = map.parentElement.clientWidth;
      const small = wide < 7 * rem ? Math.round(wide) : 0;
      if (wide && !small !== !map.board.small) todo.push(() => map.replaceWith(boardView(map.board.p, map.board.pic, small)));
    }
    const words = cell.querySelector(".page-in > .room-preview-text");
    if (words) {
      const cut = words.scrollHeight > words.clientHeight + 1;
      todo.push(() => words.classList.toggle("cut", cut));
    }
    // In a shape only whole lines stand, in its middle.
    const shaped = cell.querySelector('.piece:not([data-shape="cut"]) .room-preview-text');
    if (shaped) {
      const lh = parseFloat(getComputedStyle(shaped).lineHeight);
      const on = shaped.parentElement;
      const [, top, , high] = SHAPE_ROOM[shaped.closest(".piece").dataset.shape].map((v) => (v / 100) * on.clientHeight);
      const lines = Math.max(1, Math.min(Math.floor(high / lh + 0.36), Math.round(shaped.scrollHeight / lh)));
      todo.push(() => {
        shaped.style.height = lines * lh + "px";
        on.style.setProperty("--line-y", (((top + high / 2 - (lines * lh) / 2) % lh) + 1).toFixed(1) + "px");
      });
    }
    const pic = cell.querySelector(".pv-pic[data-box]");
    const on = pic?.parentElement;
    if (on?.clientWidth) {
      const room = SHAPE_ROOM[on.closest(".piece")?.dataset.shape];
      const w = on.clientWidth;
      const hgt = on.clientHeight;
      const s = room ? pictureSpot(pic.dataset.box.split(" ").map(Number), (w * room[2]) / 100, (hgt * room[3]) / 100, { pad: 0 })
        : pictureSpot(pic.dataset.box.split(" ").map(Number), w, hgt, { pad: 0.24 * rem });
      const [dx, dy] = room ? [(w * room[0]) / 100, (hgt * room[1]) / 100] : [0, 0];
      todo.push(() => Object.assign(pic.style, { left: s.left + dx + "px", top: s.top + dy + "px", width: s.width + "px", height: s.height + "px" }));
    }
    for (const w of cell.querySelectorAll(".pv-wave")) {
      const wide = w.getBoundingClientRect().width;
      if (wide) todo.push(() => setBars(w, Math.max(3, Math.min(w.dataset.wave.length * 2, Math.round(wide / BAR)))));
    }
    // The name first of all: on a low card as large as there is room for on one line, else on two; on the others small
    // enough to be whole on its line (not cut short for want of a little).
    const name = cell.querySelector(".room-title > .room-name");
    const look = cell.dataset.look;
    const ems = (el) => nameWidth(el) / parseFloat(getComputedStyle(el).fontSize);
    if (name && (!look || look === "card")) {
      const ts = getComputedStyle(name.parentElement);
      const room = name.parentElement.clientWidth - parseFloat(ts.paddingLeft) - parseFloat(ts.paddingRight);
      const fit = Math.max(0.74, room / rem / ems(name) - 0.005);
      todo.push(() => name.style.setProperty("--fit", fit.toFixed(3) + "rem"));
    }
    const low = look === "line" && !!name;
    let line = 0; // on a low card: how long the lines beside its page are, in rem
    if (low) {
      const row = cell.querySelector(".room-row");
      const rs = getComputedStyle(row);
      line = (row.clientWidth - parseFloat(rs.paddingLeft) - parseFloat(rs.paddingRight) - parseFloat(rs.columnGap || 0) - cell.querySelector(".page-in").offsetWidth) / rem;
      const { size, lines } = nameSize(ems(name) + 0.03, line);
      todo.push(() => { name.style.setProperty("--name", size.toFixed(3) + "rem"); cell.classList.toggle("two", lines > 1); });
    }
    // Whoever is in it, at the right end of its last line: as many faces and names as fit beside its houses, which keep a
    // place of their own at the left.
    const people = cell.querySelector(".room-people");
    const foot = people?.closest(".room-foot");
    if (foot && look !== "icon") {
      const fs = getComputedStyle(foot);
      const all = low ? line : (foot.clientWidth - parseFloat(fs.paddingLeft) - parseFloat(fs.paddingRight)) / rem;
      const room = all - (foot.querySelector(".room-houses") ? HOUSE + parseFloat(fs.columnGap || 0) / rem : 0);
      const label = people.querySelector(".room-names");
      const cs = getComputedStyle(label);
      const said = look === "tall" ? [] : people.names.slice(0, 4).map((_, i, names) => (textWidth(names.slice(0, i + 1).join(" · "), cs) / rem) * 1.02);
      todo.push(() => seat(people, room, said));
    }
    // Its day: a line of the page, the same in every room - the day in the middle, as large as its line lets it be, and the
    // line running from it to both edges (on a low card, whose lines end at the right, to the left).
    const head = cell.querySelector(".page-head");
    const day = head?.querySelector(".room-when");
    if (!day || look === "icon" || (!low && !day.offsetParent)) continue;
    const word = day.querySelector("b");
    const ds = getComputedStyle(word);
    const px = parseFloat(ds.fontSize);
    // (As it stands: its figures are all of one width, which a measure of the letters alone does not know. In figures now, what
    // it was in full is remembered; as large as the place lets a day be: --day-most.)
    if (!word.dataset.long || word.textContent === word.dataset.long) word.dataset.ems = String(((word.offsetWidth + 0.5) / px).toFixed(3));
    const full = Number(word.dataset.ems) || emWidth(word.textContent);
    const most = parseFloat(ds.getPropertyValue("--day-most")) || 0.82;
    const hs = getComputedStyle(head);
    const mark = head.querySelector(".room-logo");
    const beside = mark?.offsetParent && getComputedStyle(mark).position !== "absolute" ? mark.offsetWidth / rem + 0.34 : 0;
    const room = low ? line : (head.clientWidth - parseFloat(hs.paddingLeft) - parseFloat(hs.paddingRight)) / rem - beside;
    const { size, brief, lines } = daySize(full, word.dataset.short ? emWidth(word.dataset.short) : 0, room - (low ? 0 : 0.5), low ? { most, sides: 1, line: 1.5 } : { most });
    todo.push(() => {
      head.style.setProperty("--day", size.toFixed(3) + "rem");
      head.classList.toggle("ruled", lines);
      const text = word.dataset.long && (brief ? word.dataset.short : word.dataset.long);
      if (text && word.textContent !== text) word.textContent = text;
    });
  }
  for (const go of todo) go();
}

/**
 * A card's last line: the houses the room is in at its left end, whoever is in it at its right (the owner, 26 December, of
 * one of four ways laid side by side: "이게 가장 좋은 것 같아"). Null for a room in no house with nobody else in it.
 */
export function roomFoot(houses, people) {
  return houses || people ? h("span", { class: "room-foot" }, houses, people) : null;
}

const SEATS = 3;
/**
 * Whoever is in the room with me, written on its card's last line (the owner, 25 December, of the discs on the page's
 * corner: "더 좋게 바꾸어 줘야 될 것 같아. 이것의 본질은 뭔지"): with whom, said once and quietly, and nothing of the picture covered for
 * it. Their faces, whoever was there last first, then their names (core/face.js; fitPages says how many have room). who: [{ n: name, c: colour, h: own colour, f: their photo's name in `photos` }]; a room
 * from before names were kept has only its people's colours. Nobody else in it: nothing.
 * place: how many rem it has until it is fitted.
 */
export function roomFaces(room, photos = {}, place = 4) {
  const who = Array.isArray(room.who) ? room.who.filter((p) => p && typeof p.n === "string") : (room.people || []).length > 1 ? room.people.map((c) => ({ c })) : [];
  if (!who.length) return null;
  const names = who.map((p) => p.n).filter(Boolean);
  const said = names.length ? names.join(", ") : who.length + "명";
  const el = h("span", { class: "room-people", role: "img", data: { n: String(who.length) }, "aria-label": `${said} 함께`, title: said },
    who.slice(0, SEATS).map((p) => faceOf({ name: p.n || "", color: p.c, hex: p.h, face: photos[p.f] })),
    h("span", { class: "room-names" }), h("span", { class: "room-more" }));
  el.names = names.map(saidName);
  for (const f of el.querySelectorAll(".face")) for (const a of ["role", "aria-label", "title"]) f.removeAttribute(a);
  seat(el, place);
  return el;
}
/** As many faces and names as `room` rem have place for, and how many more there are. said: how wide the first names are together. */
function seat(el, room, said = []) {
  const { faces, named, more } = saidPeople(Number(el.dataset.n), room, said);
  [...el.querySelectorAll(".face")].forEach((f, i) => f.classList.toggle("away", i >= faces));
  const put = (q, text) => { const t = el.querySelector(q); if (t.textContent !== text) t.textContent = text; };
  // (Rooms from before names were kept have only colours: the count says the rest.)
  const known = el.names.slice(0, named);
  put(".room-names", known.join(" · "));
  put(".room-more", more > 0 && (known.length || !named) ? (faces ? "+" : "") + more : "");
  el.querySelector(".room-more").classList.toggle("alone", !faces);
}

/**
 * A room on 목록: no picture, only what there is to know of it, packed, each thing always in its place (the owner, 25
 * December: "목록은 그냥 이미지 없이 정보를 주는 형식으로… 완전 빽빽하고 잘"). First what every room has - its kind and name,
 * what it holds, when it was made - and at the right what only some have: who is in it with me, my houses it is in; when
 * it was last touched stands at the end of its name. On a wide half all of it is one line of a table.
 * when, made: in words (whenShort, madeShort: in figures, for a narrow half, so that a name keeps its room: it comes first);
 * inside: my houses it is in; starred: whether it leads the list.
 */
export function roomLine(room, { when = "", whenShort = "", made = "", madeShort = "", inside = [], starred = false } = {}) {
  const kind = kindInfo(room.kind);
  const name = kind?.name || "새 버전의 방";
  const who = (Array.isArray(room.who) ? room.who : []).filter((p) => typeof p?.n === "string" && p.n);
  const person = (p) => h("span", { class: "line-person", style: { "--c": personColor({ color: p.c, hex: p.h }, currentTheme()) }, text: saidName(p.n) });
  return [
    h("span", { class: "line-name" },
      h("span", { class: "room-logo", role: "img", "aria-label": name, title: name }, icon(kind?.icon || "lines")),
      h("span", { class: "room-name", text: room.name }),
      starred && h("span", { class: "line-star", role: "img", "aria-label": "별표" }, icon("star"))),
    h("span", { class: "line-holds", text: factsText(room.kind, room.facts).join(" · ") || name }),
    h("span", { class: "room-when", "aria-label": when }, h("span", { class: "made-long", text: when }), h("span", { class: "made-short", "aria-hidden": "true", text: whenShort || when })),
    // Whoever was here last, whole; the others by name too where there is room, else only how many.
    h("span", { class: "line-foot" },
      h("span", { class: "line-made", "aria-label": made && made + " 만듦" }, made && [h("span", { class: "made-long", text: made }), h("span", { class: "made-short", "aria-hidden": "true", text: madeShort || made }), " 만듦"]),
      h("span", { class: "line-who" }, who.slice(0, 1).map(person), who.length > 1 && [
        h("span", { class: "line-rest" }, who.slice(1).map((p) => [", ", person(p)])), h("span", { class: "line-more", "aria-hidden": "true", text: "+" + (who.length - 1) })]),
      h("span", { class: "line-houses" }, inside.length > 0 && [
        h("span", { class: "room-houses", "aria-hidden": "true" }, inside.map((x) => h("span", { class: "room-house", data: { house: x.id } }, houseShape(x)))),
        h("span", { class: "line-in", text: inside.map((x) => x.name).join(", ") })])),
  ];
}
