// The small houses beside a room's name: every house the room is in, in the order it was put into them (core/house-row.js
// says where each stands). In a row while there is room, on a line under the name when there is room there, and when
// there is none, sharing: two come together and - pop - are one house of two colours, the first put on the left; with
// room again they spring apart (the owner, 25 December: "공간 없다? 그러면 이제 애니메이션 되면서 그 뿅, 퍽, 퐁, 픽직 하면서 반반").
//
// Every house keeps its own element all the while: sharing a place, each shows only its own part of the same shape, so
// the parts always make one whole house, and what a finger does to the room's size is seen on them at once.

import { h } from "./dom.js";
import { houseShape } from "./house.js";
import { seatHouses, shares } from "../core/house-row.js";
import { buzz, pop } from "./chime.js";

/** Small houses for `list` (houses in the order the room was put into them); null for a room in none. */
export function roomHouses(list) {
  if (!list.length) return null;
  const names = list.map((x) => `'${x.name}'`).join(", ");
  return h("span", { class: "room-houses", role: "img", "aria-label": `${names}에 있어요`, title: names },
    list.map((house) => h("span", { class: "room-house", data: { house: house.id } }, houseShape(house))));
}

/** How small they may get before they share a place (of their own size). */
const SMALLEST = 0.76;
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const px = (cs, k) => parseFloat(cs[k]) || 0;

let ruler = null;
/** How wide a name is on one line, whatever it is cut or wrapped to now. */
function nameWidth(el, cs) {
  ruler ||= document.createElement("canvas").getContext("2d");
  ruler.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const text = el.textContent;
  return ruler.measureText(text).width + [...text].length * px(cs, "letterSpacing");
}

/** How much height a card on a board can give to lines under the name (its look keeps a little of itself). */
function spareHeight(cell, row, title, name, cs, rem) {
  const rs = getComputedStyle(row);
  const meta = row.querySelector(".room-meta");
  const metaH = meta && getComputedStyle(meta).display !== "none" ? meta.offsetHeight + px(rs, "rowGap") : 0;
  const line = px(cs, "lineHeight") || px(cs, "fontSize") * 1.3;
  const lines = Math.max(1, Math.round(name.offsetHeight / line));
  return cell.clientHeight - px(rs, "paddingTop") - px(rs, "paddingBottom") - lines * line - metaH - px(rs, "rowGap") - 2.3 * rem;
}

/**
 * Stands a room's small houses where there is room for them now. live: its size is being changed under a finger (or
 * the line between the halves is), so what comes together or apart is seen, felt and heard doing it.
 */
export function seatRoomHouses(cell, { app = null, live = false } = {}) {
  const box = cell.querySelector(".room-houses");
  const title = box?.closest(".room-title");
  if (!title || !cell.isConnected) return;
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const row = cell.querySelector(".room-row");
  const name = title.querySelector(".room-name");
  const look = cell.dataset.look || "free";
  const chips = [...box.children].filter((c) => !c.hidden);
  const n = chips.length;
  let size = 1.18 * rem;
  let gap = 0.2 * rem;
  let plan;
  let shoulder = false;
  if (look === "icon") {
    // On the smallest room there is one place, however many they are: the middle of its page, or its mark's shoulder. Never
    // larger than anywhere else (the owner, 25 December: "집 크기를 키우면 안 되고 그냥 일관성 있게").
    plan = { under: false, cols: 1, sizes: [n], scale: 1 };
  } else {
    const ts = getComputedStyle(title);
    const ns = getComputedStyle(name);
    const width = title.clientWidth - px(ts, "paddingLeft") - px(ts, "paddingRight");
    const beside = look === "tall" ? 0 : width - nameWidth(name, ns) - px(ts, "columnGap");
    const rows = look === "free" ? 2 : look === "line" ? 0
      : Math.floor((spareHeight(cell, row, title, name, ns, rem) + 0.15 * rem) / (size + gap));
    // (Under the name a line has all of the card's width, the star's side too: the star stands beside the name.)
    const whole = width + (look === "tall" || look === "line" ? 0 : px(ts, "paddingRight"));
    // A low card has no line under the name: rather than the name broken in two for a house, it stands on the shoulder of
    // the small page, as on a marble's.
    shoulder = look === "line" && beside < SMALLEST * size;
    plan = shoulder ? { under: false, cols: 1, sizes: [n], scale: 1 }
      : seatHouses({ n, size, gap, beside, width: whole, rows: look === "tall" ? Math.max(1, rows) : rows, smallest: SMALLEST, before: box.plan });
    size *= plan.scale;
    gap *= plan.scale;
  }
  const key = [look === "icon", look === "tall", shoulder, plan.under, plan.cols, plan.sizes.join("."), size.toFixed(1)].join();
  if (box.dataset.key === key) return;
  const from = live && box.plan && !still() ? chips.map((c) => ({ x: c.offsetLeft + box.offsetLeft, y: c.offsetTop + box.offsetTop, size: c.offsetWidth, part: c.part0, many: c.many })) : null;
  box.dataset.key = key;
  box.plan = plan;
  title.dataset.seat = shoulder ? "shoulder" : plan.under || look === "tall" ? "under" : "beside";
  const step = size + gap;
  const lines = Math.ceil(plan.sizes.length / plan.cols);
  Object.assign(box.style, { width: plan.cols * step - gap + "px", height: lines * step - gap + "px" });
  box.style.setProperty("--hs", size + "px");
  let i = 0;
  const last = plan.sizes.length % plan.cols;
  plan.sizes.forEach((many, place) => {
    const line = Math.floor(place / plan.cols);
    // (Under a name in the middle, a last line that is not full stands in the middle too.)
    const inset = look === "tall" && last && line === lines - 1 ? ((plan.cols - last) * step) / 2 : 0;
    const at = { left: (place % plan.cols) * step + inset + "px", top: line * step + "px" };
    for (const part of shares(many)) {
      const chip = chips[i++];
      Object.assign(chip.style, at, { clipPath: cut(part, many) });
      chip.classList.toggle("shared", many > 1);
      chip.part0 = part;
      chip.many = many;
      chip.place = place;
    }
  });
  if (from) spring(app, box, chips, from, step);
}

/**
 * A house the room was just put into comes up beside its name: the others stand as they did, it pops up next to the last
 * of them, and where there is no room for one more they come together at once.
 */
export function welcomeHouse(cell, id, app) {
  const box = cell.querySelector(".room-houses");
  const chip = box?.querySelector(`[data-house="${CSS.escape(id)}"]`);
  if (!chip || still()) return;
  // (On 목록 they stand in the line's own place for them, and none ever shares.)
  const alone = box.children.length === 1 || !box.closest(".room-title");
  if (!alone) {
    chip.hidden = true;
    delete box.dataset.key;
    box.plan = null;
    seatRoomHouses(cell);
    chip.hidden = false;
    // (It comes from one place past the last.)
    const last = [...box.children].filter((c) => c !== chip).at(-1);
    Object.assign(chip.style, { left: last.offsetLeft + last.offsetWidth * 1.17 + "px", top: last.offsetTop + "px" });
    chip.part0 = [0, 1, 0, 1];
    chip.many = 1;
    seatRoomHouses(cell, { app, live: true });
    if (chip.many > 1) return;
  }
  chip.animate([{ scale: 0 }, { scale: "1.3 0.88", offset: 0.45 }, { scale: "0.92 1.1", offset: 0.7 }, { scale: "1 1" }], { duration: 420, easing: "ease-out", fill: "backwards" });
  pop(app, { up: true });
}

// Where the picture's house begins and ends (ui/house.js, in hundredths of it): its walls across, and from the top of its
// roof to its foot, with the middle where the light on it ends.
const WALLS = [16, 84];
const HEIGHT = [8, 57, 91];
/** Only its own part of the house is seen; a hair's breadth is left between two colours, so alike ones still read as two. */
function cut([left, right, top, foot], many) {
  // (Room all round for the light it throws under it.)
  if (many < 2) return "inset(-100% -100% -100% -100%)";
  const seam = 0.8;
  const x = (v) => WALLS[0] + (WALLS[1] - WALLS[0]) * v;
  const y = (v) => (v <= 0.5 ? HEIGHT[0] + (HEIGHT[1] - HEIGHT[0]) * v * 2 : HEIGHT[1] + (HEIGHT[2] - HEIGHT[1]) * (v - 0.5) * 2);
  const at = (edge, v) => (edge ? "-100%" : (v + seam).toFixed(2) + "%");
  return `inset(${at(top <= 0, y(top))} ${at(right >= 1, 100 - x(right))} ${at(foot >= 1, 100 - y(foot))} ${at(left <= 0, x(left))})`;
}

const CONTACT = 130; // ms: two run into each other
/** From where they stood to where they stand: those that share now run together and pop; those that part spring out. */
function spring(app, box, chips, from, step) {
  let met = 0;
  let parted = 0;
  const popped = new Set();
  chips.forEach((chip, i) => {
    const was = from[i];
    const grown = was.size / chip.offsetWidth;
    // (From the middle it grows about, .room-house's transform-origin.)
    const dx = was.x - (chip.offsetLeft + box.offsetLeft) + (was.size - chip.offsetWidth) * 0.5;
    const dy = was.y - (chip.offsetTop + box.offsetTop) + (was.size - chip.offsetWidth) * 0.62;
    const old = cut(was.part, was.many);
    const now = chip.style.clipPath;
    const meets = chip.many > was.many;
    const parts = chip.many < was.many;
    if (dx || dy || old !== now) {
      chip.animate([{ translate: `${dx}px ${dy}px`, clipPath: old }, { translate: "0 0", clipPath: now }],
        meets ? { duration: CONTACT, easing: "cubic-bezier(0.5, 0, 0.9, 0.7)" } : { duration: 340, easing: "cubic-bezier(0.2, 1.5, 0.4, 1)" });
    }
    if (meets) {
      // Run into each other: squashed against one another, then up in a pop, then home.
      chip.animate([{ scale: "1 1" }, { scale: "0.74 1.18", offset: 0.16 }, { scale: "1.36 0.86", offset: 0.42 }, { scale: "0.93 1.12", offset: 0.68 }, { scale: "1 1" }],
        { duration: 420, delay: CONTACT - 20, easing: "ease-out" });
      if (!popped.has(chip.place)) {
        popped.add(chip.place);
        met++;
        sparks(box, chip, chips.filter((c) => c.place === chip.place), step);
      }
    } else if (Math.abs(grown - 1) > 0.01 && !parts) {
      chip.animate([{ scale: grown }, { scale: 1 }], { duration: 260, easing: "cubic-bezier(0.2, 1.3, 0.4, 1)" });
    } else if (parts) {
      chip.animate([{ scale: "0.7 1.16" }, { scale: "1.16 0.92", offset: 0.5 }, { scale: "1 1" }], { duration: 340, easing: "ease-out" });
      parted++;
    }
  });
  if (!app || !(met || parted)) return;
  setTimeout(() => {
    buzz(app, met ? 9 : 5);
    pop(app, { up: met > 0 });
  }, met ? CONTACT - 10 : 0);
}

/** A few grains of both colours thrown off where they meet. */
function sparks(box, at, those, step) {
  const colours = those.map((c) => getComputedStyle(c.querySelector(".house-shape")).getPropertyValue("--house"));
  const x = at.offsetLeft + at.offsetWidth / 2;
  const y = at.offsetTop + at.offsetHeight / 2;
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + (i - 3) * 0.62;
    const far = step * (0.72 + 0.2 * (i % 2));
    const grain = h("i", { class: "house-spark", "aria-hidden": "true", style: { left: x + "px", top: y + "px", background: colours[i % colours.length] } });
    box.after(grain); // (not among the houses: those are counted)
    Object.assign(grain.style, { left: x + box.offsetLeft + "px", top: y + box.offsetTop + "px" });
    const go = grain.animate([{ translate: "-50% -50%", scale: 0.4, opacity: 0 }, { translate: `calc(-50% + ${Math.cos(a) * far * 0.8}px) calc(-50% + ${Math.sin(a) * far * 0.8}px)`, scale: 1, opacity: 1, offset: 0.45 }, { translate: `calc(-50% + ${Math.cos(a) * far}px) calc(-50% + ${Math.sin(a) * far + 3}px)`, scale: 0.2, opacity: 0 }],
      { duration: 430, delay: CONTACT + 20, easing: "cubic-bezier(0.1, 0.8, 0.4, 1)", fill: "both" });
    go.finished.then(() => grain.remove(), () => grain.remove());
  }
}
