// A film in its place, in a card of the whiteboard or on a paper: its first picture with ▶ and its length at its foot, in the glass
// a recording has them in. It plays where it lies, and nothing stands over the middle of it: while it runs its foot clears,
// and a fine line along its foot says how far it is (drawn along with a finger, it goes there). 크게: over the whole screen.
// A tap is the film's before it is the room's (the owner, 2 January: "재생 눌렀는데 자꾸 막 텍스트로 간다던가 막 크기 조절로 간다던가"):
// whoever has the finger on it asks `tapped` first.
// Held while it runs it is locked ("꾹 누르면은 잠금 표시로 바뀌어져 가지고 재생 계속 되는 걸로"): a lock in place of its ▶, and it goes on, from
// its end to its beginning, whatever is touched, until its lock is tapped or it is held again.

import { h, icon } from "./dom.js";
import { playButton, lengthLabel } from "./playing.js";
import { lengthText } from "../core/voice-shape.js";

const CLEAR_MS = 1600;
const HOLD_MS = 380; // (as a card of the whiteboard is lifted)
const SLOP = 8;
const FINGER = 46; // px: what a finger needs to find ▶, however small it is drawn
let playing = null; // one thing sounds at a time

/** Whatever film plays is held (something else is about to sound). */
export const quietFilms = (but = null) => { if (playing && playing !== but && !playing.locked) playing.pause(); };

/**
 * picture: the <img> of its first picture; seconds; find(): where it plays from (a promise of an address, or null);
 * say(words): tells why it does not play; began(): it is about to sound; felt(): a finger held has done something; on: where ▶ and the line go, when not over the picture itself.
 * Returns { el, foot, line, down(event) (a finger comes down on it: for who takes it in place of it), toggle(), press(), tapped(x, y), locked, pause(), rest(), doing(state), playing, at }.
 */
export function filmView({ picture, seconds, find, say = () => {}, began = () => {}, felt = () => {}, at = 0, over = null }) {
  const play = playButton("card-play");
  play.setAttribute("aria-label", "영상 보기");
  const len = lengthLabel(seconds * 1000);
  const gone = h("i");
  const line = h("span", { class: "film-line", role: "slider", "aria-label": "어디쯤 (끌어서)", tabindex: "-1" }, gone);
  const foot = h("span", { class: "film-foot" }, play, len);
  const el = h("span", { class: "film-box" }, picture);
  (over || el).append(foot, line);
  const parts = [el, foot, line];
  let video = null;
  let clear = 0;
  let frame = 0;
  let asked = 0;
  let locked = false;
  let held = false; // the finger that is on it has just locked or opened it: its lifting is no tap

  const wear = (name, on) => { for (const p of parts) p.classList.toggle(name, on); };
  const sign = (name) => {
    if (play.dataset.icon === name) return;
    play.dataset.icon = name;
    play.setAttribute("aria-label", name === "pause" ? "잠깐 멈춤" : name === "lock" ? "잠금 풀기" : "영상 보기");
    play.replaceChildren(name === "wait" ? h("span", { class: "rec-wait" }) : icon(name));
  };
  const long = () => (video && Number.isFinite(video.duration) && video.duration) || seconds || 1;
  const show = () => {
    const t = video ? video.currentTime : at;
    gone.style.transform = `scaleX(${Math.min(1, t / long())})`;
    const words = lengthText((video ? t : seconds) * 1000);
    if (len.textContent !== words) len.textContent = words;
  };
  const run = () => {
    cancelAnimationFrame(frame);
    if (!video || video.paused) return;
    show();
    frame = requestAnimationFrame(run);
  };
  /** Its corner is seen, and clears after a moment while it runs. */
  const wake = () => {
    clearTimeout(clear);
    wear("clear", false);
    if (api.playing) clear = setTimeout(() => wear("clear", api.playing), CLEAR_MS);
  };

  const atFoot = (x, y) => {
    const f = foot.getBoundingClientRect();
    const all = el.getBoundingClientRect();
    const tall = Math.max(f.height, Math.min(FINGER, all.height * 0.6));
    const wide = Math.max(f.width, Math.min(f.width + 24, all.width * 0.8));
    return Math.abs(x - f.left - f.width / 2) <= wide / 2 && Math.abs(y - f.top - f.height / 2) <= tall / 2;
  };

  const api = {
    el, foot, line, play,
    get playing() { return !!video && !video.paused; },
    get locked() { return locked; },
    get at() { return video ? video.currentTime : 0; },
    get open() { return !!video; },
    wake,
    /** A finger tapped the screen there, on the film: running it stops, wherever it was touched; at its foot it plays. Whether that was what the tap was for. */
    tapped(x, y) {
      if (held) return true;
      if (!api.playing && !atFoot(x, y)) return false;
      if (locked && !atFoot(x, y)) api.wake();
      else api.press();
      return true;
    },
    /** Its ▶, ❚❚ or lock was pressed. */
    press() {
      if (held) return;
      if (locked) lock(false);
      else api.toggle();
    },
    async toggle() {
      if (api.playing) return api.pause();
      quietFilms(api);
      began();
      const mine = ++asked;
      if (!video) {
        sign("wait");
        const url = await Promise.resolve(find()).catch(() => null);
        if (mine !== asked) return;
        if (!url) {
          sign("play");
          return void say("영상이 아직 방에 다 올라오지 않았어요");
        }
        video = h("video", { class: "film-seen", playsinline: "", preload: "auto", src: url });
        video.playsInline = true;
        if (at) video.currentTime = at;
        video.addEventListener("play", () => { playing = api; sign(locked ? "lock" : "pause"); wear("on", true); wake(); run(); });
        video.addEventListener("pause", () => { if (playing === api) playing = null; if (video && !video.ended) { sign("play"); wake(); show(); } });
        video.addEventListener("seeked", show);
        video.addEventListener("ended", () => api.rest());
        video.addEventListener("error", () => { if (video) { api.rest(); say("이 기기에서는 볼 수 없는 영상이에요"); } });
        picture.after(video);
      }
      try {
        await video.play();
      } catch (err) {
        // (Some browsers want the press itself: it is here now, and the next press plays it.)
        if (video) sign("play");
        if (err?.name === "NotSupportedError") say("이 기기에서는 볼 수 없는 영상이에요");
      }
    },
    pause() { asked++; video?.pause(); if (!video) sign("play"); },
    /** As it lay there before it was played. */
    rest() {
      asked++;
      if (locked) lock(false);
      const was = video;
      video = null;
      at = 0;
      if (playing === api) playing = null;
      if (was) { was.pause(); was.removeAttribute("src"); was.load(); was.remove(); }
      cancelAnimationFrame(frame);
      clearTimeout(clear);
      wear("on", false);
      wear("clear", false);
      sign("play");
      show();
    },
    /** What is done with it meanwhile: its line fills while it is made light, and breathes while it goes up. */
    doing(state) {
      wear("light", state?.what === "light");
      wear("up", state?.what === "up");
      if (!video) gone.style.transform = `scaleX(${state?.what === "light" ? state.share : state?.what === "up" ? 1 : 0})`;
    },
  };

  function lock(on) {
    locked = on;
    if (video) video.loop = on;
    wear("locked", on);
    if (api.playing) sign(on ? "lock" : "pause");
    wake();
  }
  // Held: a finger that stays where it is while the film runs.
  let last = null;
  api.down = (e) => {
    if (e === last) return;
    last = e;
    held = false;
    if (!api.playing || e.button > 0) return;
    const timer = setTimeout(() => {
      stop();
      if (!api.playing) return;
      held = true;
      lock(!locked);
      felt();
    }, HOLD_MS);
    const stop = () => {
      clearTimeout(timer);
      for (const [t, fn] of off) window.removeEventListener(t, fn, true);
    };
    const moved = (ev) => { if (ev.pointerId === e.pointerId && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > SLOP) stop(); };
    const another = (ev) => { if (ev.pointerId !== e.pointerId) stop(); };
    const off = [["pointermove", moved], ["pointerdown", another], ["pointerup", stop], ["pointercancel", stop]];
    for (const [t, fn] of off) window.addEventListener(t, fn, true);
  };
  (over || el).addEventListener("pointerdown", api.down, true);
  (over || el).addEventListener("contextmenu", (e) => { if (api.playing) e.preventDefault(); });

  // Along the line: to where the finger is. (Its own: the card does not move with it.)
  line.addEventListener("pointerdown", (e) => {
    if (!video || locked || (e.pointerType === "touch" && !e.isPrimary)) return;
    e.preventDefault();
    e.stopPropagation();
    line.setPointerCapture?.(e.pointerId);
    const ran = api.playing;
    const hid = foot.classList.contains("clear");
    let drawn = false;
    const to = (ev) => {
      const r = line.getBoundingClientRect();
      if (video && r.width) video.currentTime = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * (long() - 0.05);
      show();
    };
    const done = (ev) => {
      for (const t of ["pointermove", "pointerup", "pointercancel"]) line.removeEventListener(t, t === "pointermove" ? pull : done);
      // (A tap where nothing was to be seen is one on the film that runs; one just under ▶ means ▶.)
      if (held) return;
      if (!drawn && ((hid && ran) || atFoot(ev.clientX, ev.clientY))) return void (ev.type === "pointerup" && api.press());
      if (ev.type === "pointerup") to(ev);
      if (ran) video?.play().catch(() => {});
      wake();
    };
    const pull = (ev) => {
      if (!drawn && Math.abs(ev.clientX - e.clientX) < 5) return;
      if (!drawn) { drawn = true; video?.pause(); }
      to(ev);
    };
    line.addEventListener("pointermove", pull);
    line.addEventListener("pointerup", done);
    line.addEventListener("pointercancel", done);
  });
  show();
  return api;
}

/** A film over the whole screen, from where it was: closed by ✕, by pressing beside it or drawing it down. Returns how to close it. */
export function filmWide({ root, src, w, h: tall, seconds, find, at = 0, save = null, felt, closed = () => {} }) {
  const view = filmView({ picture: h("img", { src, alt: "영상", draggable: "false" }), seconds, find, at, felt, say: (words) => { said.textContent = words; said.hidden = false; } });
  const said = h("p", { class: "film-said", role: "status", hidden: true });
  const shut = h("button", { type: "button", class: "icon-btn", id: "film-close", "aria-label": "닫기" }, icon("close"));
  const keep = save && h("button", { type: "button", class: "icon-btn", id: "film-save", "aria-label": "폰에 저장", title: "폰에 저장" }, icon("save"));
  view.el.style.setProperty("--ratio", String(w / tall));
  const layer = h("div", { class: "film-wide", id: "film-wide", role: "dialog", "aria-label": "영상 크게 보기" }, view.el, said, h("div", { class: "film-tools" }, keep, shut));
  const close = () => {
    if (!layer.isConnected) return;
    const time = view.at;
    view.rest();
    document.removeEventListener("keydown", key, true);
    layer.remove();
    closed(time);
  };
  const key = (e) => {
    if (e.key === "Escape") { e.stopPropagation(); close(); }
    else if (e.key === " ") { e.preventDefault(); e.stopPropagation(); view.toggle(); }
  };
  document.addEventListener("keydown", key, true);
  shut.addEventListener("click", close);
  keep?.addEventListener("click", () => save());
  view.play.addEventListener("click", () => view.press());
  let from = null;
  layer.addEventListener("pointerdown", (e) => { if (!e.target.closest("button, .film-line")) from = { id: e.pointerId, x: e.clientX, y: e.clientY, on: !!e.target.closest(".film-box") }; });
  layer.addEventListener("pointermove", (e) => { if (from?.id === e.pointerId && !view.locked) view.el.style.translate = `0 ${Math.max(0, e.clientY - from.y)}px`; });
  for (const t of ["pointerup", "pointercancel"]) layer.addEventListener(t, (e) => {
    if (from?.id !== e.pointerId) return;
    const down = e.clientY - from.y;
    const still = Math.hypot(e.clientX - from.x, down) < 8;
    const { on } = from;
    from = null;
    view.el.style.translate = "";
    if (t === "pointercancel") return;
    if (view.locked) return void (still && on && view.tapped(e.clientX, e.clientY));
    if (down > 90 || (still && !on)) close();
    else if (still && !view.tapped(e.clientX, e.clientY)) view.toggle();
  });
  root.append(layer);
  view.toggle();
  return close;
}
