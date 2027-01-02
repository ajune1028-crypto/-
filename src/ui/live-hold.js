// What a friend has in hand on the same board, as they draw it larger, turn it, cut it or carry it: it moves on my screen too, in a
// fine frame of their colour with their name. The app's first word is 같이 ("방 안의 모든 것을 실시간으로 같이"); a thing that jumps to a
// new place only when a hand lets go was moved by nobody one can see (2 January: "우리의 본질 철학… 잊지말고 해라").
//
// It goes by presence, as lines being drawn do (live-ink.js), and nothing of it is kept:
//   hold { i: its id, c: { card: [x, y, w, turn, letters, cut] }, b: [x, y, w, h], t: turn, s: [lines], p: [k, r, ax, ay, dx, dy], done }
// `done`: the hand let go. What it did is on its way; the card stays where it was seen last until that is here, so nothing jumps back.

import { h } from "./dom.js";
import { currentTheme } from "./theme.js";
import { personColor } from "../core/paint.js";

const SEND_MS = 66;
const DONE_MS = 2500;
const MANY = 20; // cards or lines told one by one; of more, only the frame is seen going
const near = (a, b, by = 1.01) => Math.abs(a - b) <= by;
const whole = (v, least = -1e6, most = 1e6) => (Number.isFinite(v) ? Math.max(least, Math.min(most, v)) : 0);
let count = 0;

/**
 * lay(ids): these cards are to be laid again (`seen(item)` says where); stood(holds): the frames to show,
 * [{ key, color, name, box: [x, y, w, h], turn, strokes, pull, done }]. item(id): a card as it is kept; line(id): whether a line is there.
 */
export function liveHolds(session, { item, line, lay, stood }) {
  const held = new Map(); // peer key → { i, cards: Map, box, turn, strokes, pull, color, name, done, until }
  const mine = { i: 0, timer: 0, next: null, sent: false };
  let clock = 0;

  const send = (state) => session.setPresencePart("hold", state);

  /** Whether a card as it is kept lies where the hand put it. */
  const there = (id, c) => {
    const k = item(id);
    return !k || (near(k.x, c[0]) && near(k.y, c[1]) && near(k.w, c[2], 1.6) && near(k.turn || 0, c[3], 6));
  };

  function read(peers) {
    const now = performance.now();
    const touched = new Set();
    const seen = new Set();
    for (const p of peers || []) {
      const s = p.isMe ? null : p.state?.hold;
      const had = held.get(p.key);
      if (!s || !s.i || !Array.isArray(s.b)) continue;
      seen.add(p.key);
      const member = p.state.m ? session.room.member(p.state.m) : null;
      const cards = new Map();
      for (const [id, v] of Object.entries(s.c && typeof s.c === "object" ? s.c : {}).slice(0, MANY)) {
        if (!Array.isArray(v)) continue;
        cards.set(id, [whole(v[0]), whole(v[1]), whole(v[2], 1, 40000), whole(v[3], -1800, 1800), v[4] == null ? null : whole(v[4], 40, 8000), Array.isArray(v[5]) && v[5].length === 4 ? v[5].map((n) => whole(n, 0, 1000)) : v[5] === 0 ? null : undefined]);
      }
      for (const id of had?.cards.keys() || []) if (!cards.has(id)) touched.add(id);
      for (const id of cards.keys()) touched.add(id);
      held.set(p.key, {
        i: s.i, cards, box: s.b.slice(0, 4).map((v) => whole(v)), turn: whole(s.t, -1800, 1800) / 10,
        strokes: Array.isArray(s.s) ? new Set(s.s.slice(0, MANY).map(String)) : null,
        pull: Array.isArray(s.p) ? { k: whole(s.p[0], 0.001, 1000) || 1, r: whole(s.p[1]), ax: whole(s.p[2]), ay: whole(s.p[3]), dx: whole(s.p[4]), dy: whole(s.p[5]) } : null,
        color: member ? personColor(member, currentTheme()) : "#8c919c", name: member?.name || "", done: !!s.done, until: s.done ? had?.until || now + DONE_MS : 0,
      });
    }
    for (const [key, one] of held) if (!seen.has(key)) { for (const id of one.cards.keys()) touched.add(id); held.delete(key); }
    settle(touched);
  }

  /** What was let go and has come: its card is as it is kept again. */
  function settle(touched = new Set()) {
    const now = performance.now();
    for (const [key, one] of held) {
      if (!one.done || (now < one.until && (![...one.cards].every(([id, c]) => there(id, c)) || [...(one.strokes || [])].some(line)))) continue;
      for (const id of one.cards.keys()) touched.add(id);
      // (Its frame goes at once; were it left till its word is taken back, it would hang there after the hand.)
      one.over = true;
    }
    if (touched.size) lay(touched);
    stood([...held].filter(([, one]) => !one.over).map(([key, one]) => ({ key, ...one })));
    clearTimeout(clock);
    if ([...held.values()].some((one) => one.done && !one.over)) clock = setTimeout(() => settle(), 300);
  }

  const offs = [session.on("peers", read)];
  read(session.peers);

  return {
    get any() { return held.size > 0; },
    settle: () => { if (held.size) settle(); },
    /** A card as a friend's hand shows it now, or as it is kept. */
    seen(one) {
      for (const hold of held.values()) {
        const c = !hold.over && hold.cards.get(one.id);
        if (c) return { ...one, x: c[0], y: c[1], w: c[2], turn: c[3], ...(c[4] === null ? {} : { fs: c[4] }), ...(c[5] === undefined ? {} : { cut: c[5] }), live: true };
      }
      return one;
    },
    /** What I hold, as it is now: { cards: [[id, { x, y, w, turn, fs, cut }]], box: [x, y, w, h], turn, strokes, pull }. */
    mine({ cards, box, turn = 0, strokes = null, pull = null }) {
      const n = (v) => Math.round(v * 10) / 10;
      const few = cards.length <= MANY;
      mine.i ||= `${Date.now().toString(36)}${count++}`;
      mine.next = {
        i: mine.i, c: few ? Object.fromEntries(cards.map(([id, v]) => [id, [n(v.x), n(v.y), n(v.w), Math.round((v.turn || 0) * 10), v.fs ? Math.round(v.fs * 10) : null, ...(v.cut === undefined ? [] : [v.cut || 0])]])) : {},
        b: box.map(n), t: Math.round(turn * 10),
        ...(strokes?.size && strokes.size <= MANY && pull ? { s: [...strokes], p: [Math.round((pull.k ?? 1) * 1e4) / 1e4, n(pull.r || 0), n(pull.ax || 0), n(pull.ay || 0), n(pull.dx || 0), n(pull.dy || 0)] } : {}),
      };
      if (mine.timer) return;
      const go = () => {
        mine.timer = 0;
        if (!mine.next) return;
        mine.sent = true;
        send(mine.next);
        mine.next = null;
        mine.timer = setTimeout(go, SEND_MS);
      };
      // (Nobody else here: nothing to tell.)
      if ((session.peers || []).some((p) => !p.isMe)) go();
      else mine.next = null;
    },
    /** My hand let go (last: where it all was put), or took it back (null). */
    letGo(last = null) {
      clearTimeout(mine.timer);
      mine.timer = 0;
      const { i, sent } = mine;
      mine.i = 0;
      mine.sent = false;
      if (!sent) return void (mine.next = null);
      const state = last && mine.next;
      mine.next = null;
      if (!last) return void send(null);
      send({ ...(state || {}), i, b: state?.b || [0, 0, 0, 0], c: state?.c || {}, done: 1 });
      setTimeout(() => { if (!mine.i) send(null); }, 1500);
    },
    close() { for (const off of offs) off(); clearTimeout(clock); clearTimeout(mine.timer); if (mine.sent) send(null); },
  };
}

/** The frame round what a friend holds. */
export const friendFrame = () => h("div", { class: "friend-hold", "aria-hidden": "true" }, h("b"));
