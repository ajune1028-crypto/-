// A room's own story, in its window on home (ui/home.js roomMenu): who has been in, and what was made together. The owner,
// 25 December, about the table it was before: "한 명당 3번 그거 하라고 했는데 방문기록, 그거를 전체보기 버튼을 아래에다 둬서", "지금 보는 거
// 너무 지저분해서. 더 좋은 게 없을까 진짜 본질과 철학과 브랜딩과 등등 다 해서".
//
// A room is a house, and whoever has been in a house leaves something in its guest book: each coming in is a small stamp in
// that person's colour, its day and its time. One line a person: their face and name, when they first came, and their last
// three stamps, the latest always at the right end and the strongest - so the right column alone says who comes these days.
// Under it, what was made, day by day: the day once, and beside it each one's face with what they did. Nothing is said twice.

import { h } from "./dom.js";
import { josa } from "../core/josa.js";
import { stampWords, monthDay } from "../core/time.js";
import { faceOf } from "./face.js";

/** What was made, in words: 녹음 2개, 그림 14획. */
const WORK_WORDS = { 녹음: (n) => `녹음 ${n}개`, 그림: (n) => `그림 ${n}획`, 카드: (n) => `카드 ${n}장`, 게임: (n) => `게임 ${n}판`, 글: () => "글", 노래: () => "노래 다듬기", 보드: () => "보드 정리", 애니: () => "애니메이션" };

const LATEST = 3; // stamps on a person's line
const DAYS = 3; // days made together, before 전체 보기
const PAGE = 40; // days of the whole guest book at a time

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** Its day over its time. words: for whoever does not see it. */
function stamp({ day, time }, words, cls = "") {
  return h("span", { class: "stamp" + (cls ? " " + cls : "") + (day.length > 6 ? " long" : ""), role: "img", "aria-label": words, title: words }, h("b", { text: day }), h("small", { text: time }));
}
const wordsOf = (at, now) => { const w = stampWords(at, now); return `${w.day} ${w.time}`; };

/**
 * A part of the story: its name and what is in it. With all() there is more behind it: few() is shown first, all of it
 * once 전체 보기 at its foot is pressed, and back again there or beside its name (a long list's foot is far).
 */
function part(id, name, few, all = null) {
  const body = h("div", { class: "story-body" });
  let open = false;
  const turn = () => {
    open = !open;
    draw();
    if (!open) section.scrollIntoView({ block: "nearest" });
  };
  const more = all && h("button", { class: "story-all", type: "button", id: id + "-all", onclick: turn });
  const fold = all && h("button", { class: "story-fold", type: "button", id: id + "-fold", text: "접기", onclick: turn });
  const draw = () => {
    body.replaceChildren(open ? all() : few());
    if (!all) return;
    more.textContent = open ? "접기" : "전체 보기";
    more.setAttribute("aria-expanded", String(open));
    fold.hidden = !open;
  };
  const section = h("section", { class: "story", id }, h("div", { class: "story-top" }, h("h3", { class: "story-head", text: name }), fold), body, more);
  draw();
  return section;
}

/**
 * hist: ui/room-actions.js roomHistory; me: who I am in it. Returns its parts, each an element or null:
 * { begun (when it was made and last changed, one line), guests (방명록), days (같이 만든 날) }.
 */
export function storyView(hist, { me = null, now = Date.now() } = {}) {
  const who = (id) => hist.people.get(id) || null;
  const nameOf = (id) => who(id)?.name || "누군가";
  const colour = (el, id) => { const c = faceOf(who(id)).style.getPropertyValue("--c"); if (c) el.style.setProperty("--c", c); return el; };
  const dayOf = (at) => { const d = new Date(at); return `${d.getFullYear() === new Date(now).getFullYear() ? "" : d.getFullYear() + "년 "}${d.getMonth() + 1}월 ${d.getDate()}일`; };
  const firstOf = (at) => { const d = new Date(at); return d.getFullYear() === new Date(now).getFullYear() ? `${d.getMonth() + 1}월 ${d.getDate()}일` : stampWords(at, now).day; };
  const fact = (at, id, verb) => h("span", { class: "story-fact" }, h("span", { text: dayOf(at) }), id && faceOf(who(id)), h("span", { text: verb }));

  const begun = hist.createdAt || hist.lastAt ? h("p", { class: "story-begun", id: "story-begun", "aria-label": [
    hist.createdAt && `${wordsOf(hist.createdAt, now)}에 ${josa(nameOf(hist.createdBy), "이", "가")} 지었어요`,
    hist.lastAt && `${wordsOf(hist.lastAt, now)}에 ${josa(nameOf(hist.lastBy), "이", "가")} 고쳤어요`].filter(Boolean).join(", ") },
  hist.createdAt && fact(hist.createdAt, hist.createdBy, "지음"), hist.lastAt && fact(hist.lastAt, hist.lastBy, "고침")) : null;

  // ---- 방명록 ----
  /** How one came in the first time: "지은 사람", "나래 님 초대로", "링크로", "코드로"; "" when it was not noted. */
  const howOf = (m) => {
    if (m === hist.createdBy) return "지은 사람";
    const via = who(m)?.via;
    if (via?.startsWith("by:")) return who(via.slice(3)) ? `${nameOf(via.slice(3))} 님 초대로` : "초대로";
    return via === "code" ? "코드로" : via === "link" ? "링크로" : "";
  };
  const byPerson = new Map();
  for (const v of hist.visits) (byPerson.get(v.m) || byPerson.set(v.m, []).get(v.m)).push(v.at);
  const guest = ([m, times]) => h("li", { class: "guest", data: { member: m } },
    faceOf(who(m)),
    h("span", { class: "guest-who" }, h("span", { class: "guest-name" }, h("b", { text: nameOf(m) }), m === me && h("i", { text: "나" })),
      h("span", { class: "guest-first" }, h("span", { text: `처음 ${firstOf(times.at(-1))}` }), howOf(m) && h("span", { class: "guest-how", text: howOf(m) }))),
    colour(h("span", { class: "stamps" }, times.slice(0, LATEST).reverse().map((at, i, all) => stamp(stampWords(at, now), wordsOf(at, now), i === all.length - 1 ? "last" : ""))), m));
  const people = () => h("ul", { class: "guests", id: "hist-people" }, [...byPerson.entries()].map(guest));
  /** Every coming in, day by day: who, when, and at their first how. */
  const everyDay = () => {
    const firsts = new Map([...byPerson.entries()].map(([m, times]) => [m, times.at(-1)]));
    const days = new Map();
    for (const v of hist.visits) {
      const d = new Date(v.at);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      if (!days.has(key)) days.set(key, { at: v.at, by: new Map() });
      const { by } = days.get(key);
      (by.get(v.m) || by.set(v.m, []).get(v.m)).unshift(v.at);
    }
    const all = [...days.values()].map(({ at, by }) => h("li", { class: "story-day" }, dayStamp(new Date(at)),
      h("span", { class: "story-did" }, [...by.entries()].map(([m, times]) => h("span", { class: "story-one came" }, faceOf(who(m)), h("b", { text: nameOf(m) }),
        h("span", { class: "came-at", text: times.map((t) => stampWords(t, now).time).join(" · ") }),
        times.includes(firsts.get(m)) && h("span", { class: "came-first", text: ["처음", howOf(m)].filter(Boolean).join(" · ") }))))));
    return inPages(h("ul", { class: "story-days", id: "guest-days" }), all);
  };
  const dayStamp = (d) => {
    const w = stampWords(d.getTime(), now);
    return stamp({ day: w.day, time: WEEKDAYS[d.getDay()] + "요일" }, `${monthDay(`${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`)} ${WEEKDAYS[d.getDay()]}요일`, "plain");
  };
  const more = hist.visits.length > [...byPerson.values()].reduce((n, t) => n + Math.min(LATEST, t.length), 0);
  const guests = byPerson.size ? part("guest-book", "방명록", people, more ? everyDay : null) : null;

  // ---- 같이 만든 날 ----
  const made = ({ day, work }) => {
    const [y, mo, d] = day.split("-").map(Number);
    const by = new Map();
    for (const w of work) (by.get(w.m) || by.set(w.m, []).get(w.m)).push(WORK_WORDS[w.k] ? WORK_WORDS[w.k](w.n) : w.k);
    return h("li", { class: "story-day", data: { day } }, dayStamp(new Date(y, mo - 1, d, 12)),
      h("span", { class: "story-did" }, [...by.entries()].map(([m, words]) => h("span", { class: "story-one" }, faceOf(who(m)), h("span", { text: words.join(" · ") })))));
  };
  const madeDays = (list) => inPages(h("ul", { class: "story-days", id: "hist-days" }), list.map(made));
  const days = hist.days.length ? part("made-days", "같이 만든 날", () => madeDays(hist.days.slice(0, DAYS)), hist.days.length > DAYS ? () => madeDays(hist.days) : null) : null;
  return { begun, guests, days };
}

/** A long list a part at a time: the rest comes as its end is scrolled to. */
function inPages(list, items) {
  list.append(...items.slice(0, PAGE));
  if (items.length <= PAGE) return list;
  let at = PAGE;
  const end = h("li", { class: "story-more", "aria-hidden": "true" });
  list.append(end);
  const watch = new IntersectionObserver((seen) => {
    if (!list.isConnected) return void watch.disconnect();
    if (!seen.some((e) => e.isIntersecting)) return;
    end.before(...items.slice(at, at + PAGE));
    at += PAGE;
    if (at >= items.length) { watch.disconnect(); end.remove(); }
  }, { rootMargin: "400px" });
  watch.observe(end);
  return list;
}
