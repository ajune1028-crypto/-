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
import { memberColor, personColor, markTone } from "../core/paint.js";
import { inkColor } from "./ink.js";
import { validPreview, nearBoard, nearCards } from "../core/preview.js";
import { saidName } from "../core/face.js";
import { validLast } from "../core/room-last.js";
import { saidPeople, saidWide, daySize, dayMiddle, nameSize, pictureSpot, emWidth } from "../core/page-fit.js";
import { voiceIn, watchSand, GO } from "./voice-sand.js";
import { goIn } from "../core/voice-shape.js";
import { lookOf, beadOf, cutPath, pieceSize, seatShape, lineIn, placeUnder, SHAPE_PATHS, SHAPE_ROOM, PAGE_W, PAGE_H } from "../core/home-look.js";
import { houseShape } from "./house.js";
import { nameWidth, textWidth, HOUSE } from "./room-houses.js";
import { faceOf } from "./face.js";
import { whenParts } from "./when.js";
import { outlinePoints } from "./tile-edge.js";

const NS = "http://www.w3.org/2000/svg";
const svg = (name, attrs = {}, ...kids) => {
  const el = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  el.append(...kids);
  return el;
};
/** A colour kept in a preview (core/preview.js), on this paper. */
const toneColor = (tone) => (typeof tone === "string" ? personColor({ hex: tone }, currentTheme()) : memberColor(tone, currentTheme()));
/** How a recording's rectangle is painted in whoever's colour it is: one as pale as the paper keeps that as its glass, with its edge, sand and ▶ a shade deeper (theme.css .pv-clip). */
const clipLook = (tone) => {
  const mark = typeof tone === "string" ? markTone(tone.toLowerCase(), currentTheme()) : null;
  return mark && mark !== tone.toLowerCase() ? { "--c": mark, "--glass": `color-mix(in oklab, ${tone} 62%, var(--page))` } : { "--c": toneColor(tone), "--glass": "initial" };
};

const PAPERS = { "daily-text": "words", "creative-song": "song", "creative-draw": "draw", "creative-anim": "film", "creative-board": "board" };

/** How large what stands beside a day is written (its year, its weekday or the time of that day), and the gap between them. */
const TAIL = 0.76;
const BESIDE = 0.29;
/** …and at the two ends of the day's own line, where they are as small as can still be read. */
const END = 0.58;

/** How high it stands, in rem: its one line, or with its year over it. */
const daysHigh = (size, two) => size * (two ? 1.2 + TAIL * 1.12 : 1.25);

/** How wide a day's line is, in ems of the day itself: { day (with what is behind it), year (what its year adds before it) }. */
function whenEms(el) {
  const b = el.querySelector("b");
  const its = b.offsetWidth ? (b.offsetWidth + 0.5) / parseFloat(getComputedStyle(b).fontSize) : emWidth(b.textContent) * 1.02;
  const small = (i) => (i ? emWidth(i.textContent.trim()) * TAIL * 1.02 + BESIDE : 0);
  const [yr, tail] = [el.querySelector(".yr"), el.querySelector("i:not(.yr)")];
  const ends = [yr?.firstChild, tail].map((x) => (x ? emWidth(x.textContent.trim()) * END * 1.04 : 0));
  return { b, day: its + small(tail), year: small(yr), core: its, end: Math.max(...ends) };
}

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
        when && h("span", { class: "room-when" + (when.fresh ? " fresh" : "") }, whenParts(when)))),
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
  const made = h("span", { class: "piece", data: { shape: look.s, box: view, k: String(look.k), full: look.f ? "1" : "" }, style: room ? { "--rx": room[0] + "%", "--ry": room[1] + "%", "--rw": room[2] + "%", "--rh": room[3] + "%" } : {} },
    // (On a card only the first of these is drawn, the lip of light under it; standing alone, one cell large, all four are its
    // own edge of glass, from outside in.)
    svg("svg", { class: "piece-rim", viewBox: view, preserveAspectRatio: "none", "aria-hidden": "true" }, ...[0, 1, 2, 3].map(() => svg("path", { d, "vector-effect": "non-scaling-stroke" }))),
    h("span", { class: "piece-in", style: { maskImage: mask, webkitMaskImage: mask } }, h("span", { class: "piece-page" }, el),
      svg("svg", { class: "piece-dip", viewBox: view, preserveAspectRatio: "none", "aria-hidden": "true" }, ...[0, 1, 2, 3].map(() => svg("path", { d, "vector-effect": "non-scaling-stroke" })))));
  made.cut = { d, view: [x, y, w, high] };
  return made;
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

/**
 * The recordings on their rows as they lie in the room. Each (the owner, 1 January, of four ways laid side by side on home: "이거 2번에다가 4번에
 * 추가하는거 그것도 추가하는식으로 가자… 잘 계산해서"; of the bars and dots that were there: "너무 더러워", "그 원래거가 더 좋아서… 원래 거에다가 그냥 뭔가 좀 더
 * 추가되고 색만 약간씩") is its clean piece of glass, the voice lying in it as sand (ui/voice-sand.js), and a small ▶ the sound comes out of,
 * where there is room for one.
 */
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
      const [tone, digits, muted, sec] = p.waves?.[i] || [];
      const row = used.indexOf(lane);
      return row >= 0 && h("span", { class: "pv-clip" + (muted ? " muted" : ""), style: { left: pct(x - from), width: pct(w), "--row": String(row), ...(tone != null ? clipLook(tone) : {}) } },
        digits && !(piano && p.notes.length) && voiceIn(digits, sec));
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
  const board = el;
  shown.forEach(({ i, x, y, w, h: hgt }) => {
    const k = p.cards[i][4];
    const turned = p.cards[i][5];
    const el = turned ? board.appendChild(svg("g", { transform: `rotate(${turned} ${x + w / 2} ${y + hgt / 2})` })) : board;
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
    if (k === "s") {
      // (px: about how large one of its units is seen.)
      const px = near ? small / near[2] : 1.8;
      const go = goIn(w * px, hgt * px);
      const r = Math.min(2.2, hgt / 2.6);
      const lead = go.size && (go.at + go.size) / px;
      const style = Object.entries(clipLook(look[0])).map(([n, v]) => n + ":" + v).join(";");
      const rect = (cls, more = {}) => svg("rect", { x, y, width: w, height: hgt, rx: r, class: cls, ...more });
      return void el.append(svg("g", { class: "pv-rec", style }, rect("pv-glass"), svg("image", { class: "pv-sand", x, y, width: w, height: hgt, preserveAspectRatio: "none", "data-wave": look[1], "data-sec": look[3] || 0, "data-lead": lead.toFixed(2), "data-round": r.toFixed(2) }),
        rect("pv-shine", { x: x + 0.3, y: y + 0.3, width: Math.max(0.4, w - 0.6), height: hgt * 0.42, rx: r * 0.8 }), rect("pv-edge"),
        ...(go.size ? [svg("path", { class: "pv-go", d: GO, transform: `translate(${(x + go.at / px).toFixed(2)} ${(y + hgt / 2 - go.size / px / 2).toFixed(2)}) scale(${(go.size / px / 10).toFixed(3)})` })] : [])));
    }
    const lines = look[1].split("\n");
    // As large as they stand there; words kept before that was known, as the card's box lets them.
    const size = Number.isFinite(look[3]) ? Math.max(2.2, look[3]) : Math.min(6, (hgt / Math.max(1, lines.length)) * 0.6, w / Math.max(1, ...lines.map(emWidth)));
    el.append(svg("text", { class: "pv-words", x, y, "font-size": size.toFixed(2), fill: toneColor(look[0]) }, ...lines.map((t, n) => {
      const line = svg("tspan", { x, dy: (n ? size * 1.24 : size * 0.96).toFixed(2) });
      line.textContent = t;
      return line;
    })));
  });
  return el.querySelector("image.pv-sand") ? watchSand(el) : el;
}

/** A shape on a one-square room stands a little over its square, so each looks as large as the squares beside it. */
const ON_ICON = { circle: 1.06, heart: 1.1, star: 1.2, cloud: 1.2 };

/**
 * The rooms cut in a shape that are larger than one cell: the shape is as large as the room lets it be, and the room's name,
 * its houses and its people stand where it leaves them place, as they stand in every card (core/home-look.js seatShape; the
 * owner, 26 December: "더 키우니까 하트가 작아지면서… 통일성이"). Its day lies on it, being the page's, and what it holds under that.
 */
function seatShapes(cells, rem) { // (its size is a share of the place there is, kept as the room is drawn larger or smaller)
  const shaped = cells.filter((c) => c.classList.contains("shaped") && !["icon", "line"].includes(c.dataset.look) && c.querySelector(".piece")?.cut);
  if (!shaped.length) return;
  // Whoever is in it: in its corner, never past the middle.
  const wide = shaped.map((c) => c.clientWidth);
  shaped.forEach((c, i) => { const people = c.querySelector(".room-people"); if (people) seat(people, (wide[i] * 0.4) / rem, []); });
  const jobs = shaped.map((cell) => {
    const row = cell.querySelector(".room-row");
    const on = row.getBoundingClientRect();
    if (!on.width) return null;
    const k = on.width / row.offsetWidth; // (it may be drawn a little larger just now: in the hand)
    const [left, top] = [on.left + row.clientLeft * k, on.top + row.clientTop * k];
    const box = (q) => { const el = cell.querySelector(q); const r = el?.getClientRects().length && el.getBoundingClientRect(); return r && r.width > 0 ? { x: (r.left - left) / k, y: (r.top - top) / k, w: r.width / k, h: r.height / k } : null; };
    const piece = cell.querySelector(".piece");
    const word = cell.querySelector(".room-when");
    const name = box(".room-name");
    return { cell, piece, name, w: row.clientWidth, h: row.clientHeight, clear: [name, box(".room-star"), box(".room-foot > .room-houses"), box(".room-foot > .room-people")].filter(Boolean),
      when: word && whenEms(word), most: word ? parseFloat(getComputedStyle(word).getPropertyValue("--day-most")) || 0.82 : 0 };
  }).filter(Boolean);
  for (const { cell, piece, name, w, h: high, clear, when, most } of jobs) {
    const { d, view } = piece.cut;
    const points = outlinePoints(d, view, { x: 0, y: 0, w: view[2], h: view[3] });
    // (To the very sides of a narrow card, so that it is never smaller than it was as a room of one cell.)
    const [side, edge] = [(cell.dataset.look === "tall" ? 0.1 : 0.3) * rem, 0.3 * rem];
    const head = cell.querySelector(".page-head");
    // It hangs in the card under its day, as large as that leaves it. Asked to fill the card (가득) it takes the day on itself,
    // where that has a place for it; what I drew round by hand is just what I wanted to see, no day lies on that.
    const own = piece.dataset.shape === "cut" || !piece.dataset.full;
    head?.classList.toggle("over", own);
    if (own && when) {
      const { size, two, lines } = dayMiddle(when.core, when.end, (w - 0.8 * rem) / rem, { most });
      head.classList.add("ends");
      const y = name ? name.y + name.h : 0.3 * rem;
      const tall = daysHigh(size, two) * rem;
      head.style.setProperty("--day", size.toFixed(3) + "rem");
      Object.assign(head.style, { left: 0.4 * rem + "px", top: y + "px", width: w - 0.8 * rem + "px", height: tall + "px" });
      head.classList.toggle("ruled", lines);
      head.classList.toggle("two", two);
      clear.push({ x: 0, y, w, h: tall });
    }
    const at = seatShape(points, { x: side, y: edge, w: w - 2 * side, h: high - 2 * edge }, clear, { gap: 0.2 * rem, k: Number(piece.dataset.k) });
    Object.assign(piece.style, { left: at.x + "px", top: at.y + "px", width: view[2] * at.s + "px", height: view[3] * at.s + "px" });
    piece.seated = at;
    if (own) { piece.room = null; (SHAPE_ROOM[piece.dataset.shape] || []).forEach((v, i) => piece.style.setProperty(["--rx", "--ry", "--rw", "--rh"][i], v + "%")); continue; }
    // Its day on it: as large as it lies on any page, its year over it where the shape is narrow; nowhere for it: none.
    let line = null;
    let size = 0;
    let two = false;
    for (const over of when ? [false, ...(when.end ? [true] : [])] : []) {
      const ems = when.core + (over ? 0 : 2 * (when.end + 0.3));
      for (size = most; size >= 0.6 && !line; size -= 0.04) line = lineIn(points, ((ems * size + 0.24) * rem) / at.s, (daysHigh(size, over) * rem) / at.s, { down: 0.48, side: (0.16 * rem) / at.s });
      if (line) { size += 0.04; two = over; break; }
    }
    head?.classList.toggle("nowhere", !line);
    head?.classList.toggle("on-photo", !!piece.querySelector(".room-preview-photo"));
    if (line) {
      const spare = line.w * at.s - (when.core + 2 * (when.end + 0.3)) * size * rem;
      head.classList.add("ends");
      head.style.setProperty("--day", size.toFixed(3) + "rem");
      Object.assign(head.style, { left: at.x + line.x * at.s + "px", top: at.y + line.y * at.s + "px", width: line.w * at.s + "px", height: daysHigh(size, two) * rem + "px" });
      head.classList.toggle("ruled", two || spare > 1 * rem);
      head.classList.toggle("two", two);
    }
    const usual = SHAPE_ROOM[piece.dataset.shape];
    const place = line ? placeUnder(points, line.y + ((daysHigh(size, two) + 0.12) * rem) / at.s) : { x: usual[0], y: usual[1], w: usual[2], h: usual[3] };
    piece.room = [place.x, place.y, place.w, place.h];
    ["--rx", "--ry", "--rw", "--rh"].forEach((name, i) => piece.style.setProperty(name, piece.room[i].toFixed(2) + "%"));
  }
}

/**
 * A room that looks another way than when it was last fitted - another size's look, another page, cut in a shape or no longer -
 * starts as it was made: nothing of the fit before stays on it. (The owner, 1 January: a room drawn down to one cell kept the day
 * of its card across it, "나갔다들어오거나 방들어갔다 나오면 정상이 되긴한데"; the square chosen after a circle left an empty card. Both were
 * something of before left on it. Whether it is cut in a shape is read from what it holds, never kept beside it.)
 */
function afresh(cell) {
  const thumb = cell.querySelector(".room-thumb");
  // (A card is laid out round its shape; the page alone, in 방 정보, holds the shape as it holds a picture.)
  const shaped = cell.matches(".room-cell") && !!thumb?.querySelector(".piece");
  const look = (cell.dataset.look || "") + (shaped ? " shaped" : "");
  if (cell.fitted?.look === look && cell.fitted.thumb === thumb) return;
  cell.fitted = { look, thumb };
  cell.classList.toggle("shaped", shaped);
  cell.classList.remove("two");
  cell.querySelector(".room-title > .room-name")?.style.removeProperty("--name");
  const head = thumb?.querySelector(".page-head");
  if (head) {
    head.classList.remove("ends", "ruled", "two", "less", "nowhere", "over", "on-photo");
    head.removeAttribute("style");
  }
}

/** What is on a room is fitted to the size it has now (else something changed its size, and fitPages is due). */
export const isFitted = (cell) => !!cell.fitted?.size && Math.abs(cell.fitted.size[0] - cell.clientWidth) < 1 && Math.abs(cell.fitted.size[1] - cell.clientHeight) < 1;

/**
 * Fits what is on these rooms' pages to the pages as they stand now: words that run past the foot melt there (those that
 * fit stand whole), a drawing fills its page whatever the page's shape, and under it stand as many of its people as the
 * line has room for. All is read first and written after, so many rooms cost one layout.
 */
export function fitPages(cells) {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  for (const cell of cells) afresh(cell);
  for (const cell of cells) cell.fitted.size = [cell.clientWidth, cell.clientHeight];
  seatShapes([...cells], rem);
  // Pieces first: what lies on them is fitted to the size they get.
  const cuts = [];
  for (const cell of cells) {
    const piece = cell.querySelector(".piece");
    const on = piece?.parentElement;
    if (!on?.clientWidth) continue;
    const [x, y, w, high] = piece.dataset.box.split(" ").map(Number);
    if (cell.classList.contains("shaped") && piece.seated && !["icon", "line"].includes(cell.dataset.look)) {
      cuts.push([piece, x, y, w, { width: w * piece.seated.s, height: high * piece.seated.s }]);
      continue;
    }
    if (piece.seated) {
      // (Small again: the shape and what it holds as they are there.)
      piece.seated = piece.room = null;
      Object.assign(piece.style, { left: "", top: "" });
      (SHAPE_ROOM[piece.dataset.shape] || []).forEach((v, i) => piece.style.setProperty(["--rx", "--ry", "--rw", "--rh"][i], v + "%"));
    }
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
      const its = shaped.closest(".piece");
      const [, top, , high] = (its.room || SHAPE_ROOM[its.dataset.shape]).map((v) => (v / 100) * on.clientHeight);
      const lines = Math.max(1, Math.min(Math.floor(high / lh + 0.36), Math.round(shaped.scrollHeight / lh)));
      todo.push(() => {
        shaped.style.height = lines * lh + "px";
        on.style.setProperty("--line-y", (((top + high / 2 - (lines * lh) / 2) % lh) + 1).toFixed(1) + "px");
      });
    }
    const pic = cell.querySelector(".pv-pic[data-box]");
    const on = pic?.parentElement;
    if (on?.clientWidth) {
      const room = on.closest(".piece")?.room || SHAPE_ROOM[on.closest(".piece")?.dataset.shape];
      const w = on.clientWidth;
      const hgt = on.clientHeight;
      const s = room ? pictureSpot(pic.dataset.box.split(" ").map(Number), (w * room[2]) / 100, (hgt * room[3]) / 100, { pad: 0 })
        : pictureSpot(pic.dataset.box.split(" ").map(Number), w, hgt, { pad: 0.24 * rem });
      const [dx, dy] = room ? [(w * room[0]) / 100, (hgt * room[1]) / 100] : [0, 0];
      todo.push(() => Object.assign(pic.style, { left: s.left + dx + "px", top: s.top + dy + "px", width: s.width + "px", height: s.height + "px" }));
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
      // (A little to spare: letters are a hair wider at one size than at another, and a name just fitting broke in two.)
      const { size, lines } = nameSize(ems(name) * 1.012 + 0.03, line);
      todo.push(() => { name.style.setProperty("--name", size.toFixed(3) + "rem"); cell.classList.toggle("two", lines > 1); });
    }
    // Whoever is in it, at the right end of its last line: as many faces and names as fit beside its houses, which keep a
    // place of their own at the left.
    const people = cell.querySelector(".room-people");
    const foot = people?.closest(".room-foot");
    const seated = !!cell.querySelector(".piece")?.seated;
    if (foot && look !== "icon" && !seated) {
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
    if (!day || look === "icon" || seated || (!low && !day.offsetParent)) continue;
    const { b: word, day: wide, year, core, end } = whenEms(day);
    const most = parseFloat(getComputedStyle(word).getPropertyValue("--day-most")) || 0.82;
    if (!low) head.classList.add("ends");
    const hs = getComputedStyle(head);
    const mark = head.querySelector(".room-logo");
    const beside = mark?.offsetParent && getComputedStyle(mark).position !== "absolute" ? 2 * (mark.offsetWidth / rem + 0.34) : 0;
    const room = low ? line : (head.clientWidth - parseFloat(hs.paddingLeft) - parseFloat(hs.paddingRight)) / rem - beside;
    // (A low card that is narrow: the year stands over the day where it is high enough for that, else it is left out. All on one line it
    // had been too small to read.)
    const high = low && cell.clientHeight / rem > 6.4;
    const less = low && !high && room / (wide + year) < 0.62;
    const { size, two, lines } = low ? daySize(wide, less ? 0 : year, room, { most, sides: 1, line: 1.5, least: 0.62, two: high }) : dayMiddle(core, end, room, { most });
    todo.push(() => {
      head.classList.toggle("ends", !low);
      head.classList.toggle("less", less);
      head.style.setProperty("--day", size.toFixed(3) + "rem");
      head.classList.toggle("ruled", lines);
      head.classList.toggle("two", two);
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
  // (How wide it will be: its faces come and go by moving, so for a moment it stands wider or narrower than that.)
  el.wide = saidWide({ faces, named, more }, said);
  [...el.querySelectorAll(".face")].forEach((f, i) => f.classList.toggle("away", i >= faces));
  const put = (q, text) => { const t = el.querySelector(q); if (t.textContent !== text) t.textContent = text; };
  // (Rooms from before names were kept have only colours: the count says the rest.)
  const known = el.names.slice(0, named);
  put(".room-names", known.join(" · "));
  put(".room-more", more > 0 && (known.length || !named) ? (faces ? "+" : "") + more : "");
  el.querySelector(".room-more").classList.toggle("alone", !faces);
}

/** What was done last in a room, for its line of the list: { who, c, text }; what it holds where nothing was kept of that yet. */
function doneLast(room) {
  const did = validLast(room.did);
  const said = { words: did?.t, sound: did?.t ? `녹음 '${did.t}'` : "녹음", photo: "사진", ink: "그림" };
  if (did && said[did.k]) return { ...(did.n ? { who: did.n, c: { color: did.c, hex: did.h } } : {}), text: said[did.k] };
  const p = room.preview;
  const last = p?.t === "text" && validPreview(p) ? (p.runs ? p.runs.map((r) => r[0]).join("") : p.line).trim().split("\n").at(-1).trim() : "";
  if (last) return { text: last };
  return { people: (Array.isArray(room.who) ? room.who : []).filter((x) => typeof x?.n === "string" && x.n) };
}

/**
 * A room in 목록, as a computer's file list says a file: its kind's mark, its name and when, as far apart as a contents page
 * has them; under the name who did what last, in their own words and colour. No counts of letters or lines, no pictures (the
 * owner, 25 and 26 December: "이미지 없이 정보를 주는 형식… 빽빽하고", "12자 모시기가 있는 거는 진짜 뭔 쓸데없는 건지").
 */
export function roomLine(room, { when = "", short = "", inside = [], starred = false } = {}) {
  const kind = kindInfo(room.kind);
  const name = kind?.name || "새 버전의 방";
  const ink = (c) => ({ "--c": personColor(c, currentTheme()) });
  const done = doneLast(room);
  return [
    h("span", { class: "room-logo", role: "img", "aria-label": name, title: name }, icon(kind?.icon || "lines")),
    h("span", { class: "line-top" },
      h("span", { class: "room-name", text: room.name }),
      starred && h("span", { class: "line-star", role: "img", "aria-label": "별표" }, icon("star")),
      h("span", { class: "line-lead", "aria-hidden": "true" }),
      h("span", { class: "line-when", "aria-label": when, text: short || when })),
    h("span", { class: "line-did" },
      h("span", { class: "line-text" }, done.people
        ? done.people.map((p, i) => [i > 0 && ", ", h("b", { style: ink({ color: p.c, hex: p.h }), text: saidName(p.n) })])
        : [done.who && h("b", { style: ink(done.c), text: saidName(done.who) }), done.text]),
      inside.length > 0 && h("span", { class: "room-houses", role: "img", "aria-label": inside.map((x) => x.name).join(", ") }, inside.map((x) => h("span", { class: "room-house", data: { house: x.id } }, houseShape(x))))),
  ];
}
