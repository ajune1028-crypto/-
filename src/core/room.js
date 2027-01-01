// A room's shared facts: its name and kind, and the people in it; and its 역사 (the owner: "처음 시작한
// 날짜, 그리고 현재 지금 수정한 날짜 가장 최근에, 그리고 방에 누가 언제 들어갔는지"):
//   seen { m, at }        someone came in (noted at most once in half an hour)
//   did  { m, at, k, n }  what someone made: k a kind of work (녹음, 그림, 글…), n how many, gathered
//                         over ten minutes
//
// There is no login. A person is a name and a colour inside one room, and may
// set a five-digit personal code so another device can become the same person.

import { validFace } from "./face.js";
import { cmpId, validId } from "./crdt.js";
import { PALETTE } from "./paint.js";
import { dayKey } from "./time.js";

export const WORK_KINDS = ["녹음", "노래", "글", "그림", "카드", "보드", "애니", "게임"];
const SEEN_EVERY_MS = 30 * 60 * 1000;
const MAX_LOG = 4000;
// Each person's comings in that are kept: the first and the latest three (the owner, 11/28: "이용자마다
// 최근 3개만 남겨두고 … 언제 최초로 들어왔고").
const RECENT_VISITS = 3;
const oldestFirst = (a, b) => a.at - b.at || cmpId(a.id, b.id);

const ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";
const MEMBER_ID = /^[a-z0-9]{1,24}$/;
const MAX_FAILS = 5;
const LOCK_MS = 30000;
const MAX_UNKNOWN = 200;

function randomString(length) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b & 31]).join("");
}

export function newRoomId() {
  return randomString(12);
}

export function newMemberId() {
  return randomString(8);
}

export function newReplicaId() {
  return randomString(6);
}

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/**
 * SHA-256 in plain JavaScript. The browser's own digest only exists on secure
 * pages, and a code set on one device must check the same way on every other.
 */
export function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor((bytes.length * 8) / 2 ** 32));
  view.setUint32(padded.length - 4, (bytes.length * 8) >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rot = (x, n) => (x >>> n) | (x << (32 - n));
  for (let block = 0; block < padded.length; block += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(block + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  return Array.from(h, (x) => x.toString(16).padStart(8, "0")).join("");
}

async function digest(text) {
  return sha256Hex(text);
}

/** What is stored instead of a password or personal code. */
export async function makeVerifier(secret) {
  const salt = randomString(8);
  return { salt, hash: await digest(salt + ":" + secret) };
}

export async function checkVerifier(secret, verifier) {
  if (!validVerifier(verifier) || typeof secret !== "string") return false;
  return (await digest(verifier.salt + ":" + secret)) === verifier.hash;
}

function validVerifier(v) {
  return !!v && typeof v === "object" && typeof v.salt === "string" && typeof v.hash === "string" && v.salt.length <= 32 && v.hash.length === 64;
}

export function validPin(s) {
  return typeof s === "string" && /^\d{5}$/.test(s);
}

/** Five wrong tries, then a 30-second wait. */
export class Attempts {
  constructor() {
    this.fails = 0;
    this.until = 0;
  }

  fail(now) {
    this.fails++;
    if (this.fails >= MAX_FAILS) {
      this.fails = 0;
      this.until = now + LOCK_MS;
    }
  }

  ok() {
    this.fails = 0;
    this.until = 0;
  }

  lockedMs(now) {
    return Math.max(0, this.until - now);
  }
}

const FIELD_OK = {
  name: (v) => typeof v === "string" && v.trim().length > 0 && v.length <= 20,
  color: (v) => Number.isInteger(v) && v >= 0 && v < PALETTE.length,
  // A colour of one's own beside the palette's (roadmap 7); null goes back to the palette colour.
  hex: (v) => v === null || (typeof v === "string" && /^#[0-9a-f]{6}$/.test(v)),
  // Whether the colour they have here is their own one (it goes along when they change that); false: this room's only.
  own: (v) => typeof v === "boolean",
  // Which of their profiles they wear here (src/profiles.js; only its id, for their own devices), and whether the name they
  // have here is this room's only.
  prof: (v) => typeof v === "string" && /^[a-z0-9]{1,12}$/.test(v),
  alias: (v) => typeof v === "boolean",
  // How they came in the first time: by the address, by the room's code typed in, or asked in by somebody (their member id).
  via: (v) => v === "link" || v === "code" || (typeof v === "string" && /^by:[a-z0-9]{1,24}$/.test(v)),
  // The photo in the middle of their face (core/face.js); null: their name.
  face: validFace,
  pin: (v) => v === null || validVerifier(v),
  joinedAt: (v) => Number.isFinite(v),
};

function plain(v, depth = 0) {
  if (v === null || ["string", "number", "boolean"].includes(typeof v)) return typeof v !== "string" || v.length <= 2000;
  if (typeof v !== "object" || depth > 3) return false;
  return Object.values(v).every((x) => plain(x, depth + 1));
}

/** Last-writer-wins registers: one per room fact, one per field of each person. */
export class RoomState {
  constructor() {
    this.version = 0;
    this.facts = new Map();
    this.people = new Map();
    this.unknown = [];
    this.log = []; // seen and did, as they came
    this.comings = new Map(); // every coming in: its op's id → { m, at } (visits())
    this.logIds = new Set();
  }

  apply(op) {
    if (!op || typeof op !== "object" || !validId(op.id)) return this.setAside(op);
    if (op.t === "meta") {
      if (typeof op.k !== "string" || !op.k || op.k.length > 32 || !plain(op.v)) return this.setAside(op);
      return this.put(this.facts, op.k, op);
    }
    if (op.t === "mem") {
      if (typeof op.m !== "string" || !MEMBER_ID.test(op.m) || !FIELD_OK[op.k] || !FIELD_OK[op.k](op.v)) return this.setAside(op);
      if (!this.people.has(op.m)) this.people.set(op.m, new Map());
      return this.put(this.people.get(op.m), op.k, op);
    }
    if (op.t === "seen" || op.t === "did") {
      const ok = typeof op.m === "string" && MEMBER_ID.test(op.m) && Number.isFinite(op.at) && op.at > 0 &&
        (op.t === "seen" || (WORK_KINDS.includes(op.k) && Number.isInteger(op.n) && op.n >= 1 && op.n <= 100000));
      if (!ok) return this.setAside(op);
      if (this.logIds.has(op.id)) return "dup";
      this.logIds.add(op.id);
      this.log.push(op.t === "seen" ? { t: "seen", id: op.id, m: op.m, at: op.at } : { t: "did", id: op.id, m: op.m, at: op.at, k: op.k, n: op.n });
      if (op.t === "seen") {
        this.comings.set(op.id, { m: op.m, at: op.at });
        this.keepVisits(op.m);
      }
      if (this.log.length > MAX_LOG) this.trimLog();
      this.version++;
      return "applied";
    }
    return this.setAside(op);
  }

  applyAll(ops) {
    const before = this.version;
    for (const op of ops) this.apply(op);
    return this.version !== before;
  }

  /**
   * A person's comings in: only the first and the latest three stay. Whatever order the visits come
   * in, the same ones stay: one left out is later than the first and earlier than the latest three,
   * and a visit that comes after can only push it further out, never back in.
   */
  keepVisits(m) {
    const mine = this.log.filter((e) => e.t === "seen" && e.m === m);
    if (mine.length <= 1 + RECENT_VISITS) return;
    mine.sort(oldestFirst);
    const keep = new Set([mine[0], ...mine.slice(-RECENT_VISITS)]);
    this.log = this.log.filter((e) => e.t !== "seen" || e.m !== m || keep.has(e));
  }

  /**
   * Every coming in there was, newest first: [{ m, at }] (the story keeps three of each person's; this is all of it, for
   * the guest book opened whole). A joining from before comings in were noted is one too.
   */
  visits() {
    const all = [...this.comings.values()];
    for (const p of this.members()) {
      const first = Math.min(...all.filter((v) => v.m === p.id).map((v) => v.at));
      if (p.joinedAt && !(p.joinedAt >= first - SEEN_EVERY_MS)) all.push({ m: p.id, at: p.joinedAt });
    }
    return all.sort((a, b) => b.at - a.at || (a.m < b.m ? -1 : 1));
  }

  /** The newest making here (written, sung, drawn…; coming in is not one): { at, m }, or null while nothing was made. */
  lastWork() {
    let last = null;
    for (const e of this.log) if (e.t === "did" && Number.isFinite(e.at) && (!last || e.at > last.at)) last = e;
    return last && { at: last.at, m: last.m, k: last.k };
  }

  /** Everyone in it but `me`, the one who was here last first (their last coming in, or making). */
  others(me) {
    const at = new Map();
    for (const e of this.log) if (Number.isFinite(e.at)) at.set(e.m, Math.max(at.get(e.m) || 0, e.at));
    const last = (p) => Math.max(at.get(p.id) || 0, p.joinedAt || 0);
    return this.members().filter((p) => p.id !== me).sort((a, b) => last(b) - last(a) || (a.id < b.id ? -1 : 1));
  }

  /** Over the bound, the oldest makings go first; everyone's comings in (four each at most) stay. */
  trimLog() {
    const over = () => this.log.length - MAX_LOG;
    let work = this.log.filter((e) => e.t === "did");
    if (over() === 1 && work.length) work = [work.reduce((a, b) => (oldestFirst(a, b) <= 0 ? a : b))];
    else work = work.sort(oldestFirst).slice(0, over());
    if (work.length) {
      const drop = new Set(work);
      this.log = this.log.filter((e) => !drop.has(e));
    }
    if (over() > 0) {
      this.log.sort(oldestFirst);
      this.log.splice(0, over());
    }
  }

  put(map, key, op) {
    const cur = map.get(key);
    if (cur && cmpId(op.id, cur.at) <= 0) return "dup";
    map.set(key, { v: op.v, at: op.id });
    this.version++;
    return "applied";
  }

  setAside(op) {
    if (this.unknown.length < MAX_UNKNOWN) this.unknown.push(op);
    return "unknown";
  }

  meta(key) {
    return this.facts.get(key)?.v;
  }

  /** 방장 (the owner, 2 January: "방장 그런 것도 만들고"): who made the room, until they hand it on to somebody of it. */
  host() {
    const to = this.meta("host");
    return typeof to === "string" && this.people.has(to) ? to : this.meta("createdBy") ?? null;
  }

  member(id) {
    const fields = this.people.get(id);
    const name = fields?.get("name")?.v;
    if (!name) return null;
    return {
      id,
      name,
      color: fields.get("color")?.v ?? 0,
      hex: fields.get("hex")?.v ?? null,
      own: fields.get("own")?.v ?? null,
      prof: fields.get("prof")?.v ?? null,
      alias: fields.get("alias")?.v ?? null,
      via: fields.get("via")?.v ?? null,
      face: fields.get("face")?.v ?? null,
      pin: fields.get("pin")?.v ?? null,
      joinedAt: fields.get("joinedAt")?.v ?? 0,
    };
  }

  /** Everyone who has a name, in the order they joined. */
  members() {
    return [...this.people.keys()]
      .map((id) => this.member(id))
      .filter(Boolean)
      .sort((a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1));
  }

  /** Whether this person's coming in was noted within the last half hour. */
  seenRecently(memberId, now) {
    return this.log.some((e) => e.t === "seen" && e.m === memberId && now - e.at >= 0 && now - e.at < SEEN_EVERY_MS);
  }

  /**
   * The room's story: { createdAt, createdBy, lastAt, lastBy (the latest change), visitors: [{ m,
   * first, recent }] (each person's first coming in and up to three later ones, newest first; the
   * latest comer first), days: [{ day ("YYYY-MM-DD" in the room's time zone), work: [{ m, k, n }] }]
   * newest first }. In rooms from before comings in were noted, joining is the first.
   */
  history() {
    const tz = this.meta("tz") || "UTC";
    const byTime = (a, b) => b.at - a.at || cmpId(b.id, a.id);
    const log = this.log.slice().sort(byTime);
    const seen = new Map(); // person → their kept comings in, newest first
    for (const e of log) if (e.t === "seen") (seen.get(e.m) || seen.set(e.m, []).get(e.m)).push(e.at);
    for (const p of this.members()) if (p.joinedAt && !seen.has(p.id)) seen.set(p.id, []);
    const visitors = [...seen.entries()].map(([m, times]) => {
      const joined = this.member(m)?.joinedAt || 0;
      // Joining and the coming in noted with it (within the half hour) are one coming in.
      if (joined && (!times.length || joined < times[times.length - 1] - SEEN_EVERY_MS)) return { m, first: joined, recent: times.slice(0, RECENT_VISITS) };
      return { m, first: times[times.length - 1], recent: times.slice(0, -1).slice(0, RECENT_VISITS) };
    });
    const latest = (v) => v.recent[0] ?? v.first;
    visitors.sort((a, b) => latest(b) - latest(a) || (a.m < b.m ? -1 : 1));
    const work = log.filter((e) => e.t === "did");
    const last = work[0];
    const days = new Map();
    for (const e of work.slice().reverse()) {
      const day = dayKey(e.at, tz);
      if (!days.has(day)) days.set(day, new Map());
      const key = e.m + "|" + e.k;
      const all = days.get(day);
      all.set(key, { m: e.m, k: e.k, n: (all.get(key)?.n || 0) + e.n });
    }
    return {
      createdAt: this.meta("createdAt") ?? null,
      createdBy: this.meta("createdBy") ?? null,
      host: this.host(),
      lastAt: last ? last.at : null,
      lastBy: last ? last.m : null,
      visitors,
      days: [...days.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([day, all]) => ({ day, work: [...all.values()] })),
    };
  }

  /** The invitations made out to somebody by name, the latest first: [{ code, name, by, at, came (their member id, or null) }]. */
  invites() {
    const list = [];
    for (const [k, { v }] of this.facts) {
      const code = k.startsWith("inv:") ? k.slice(4) : "";
      if (!INVITE.test(code) || !v || typeof v.n !== "string" || !v.n.trim()) continue;
      list.push({ code, name: v.n.slice(0, 20), by: typeof v.by === "string" ? v.by : null, at: Number.isFinite(v.at) ? v.at : 0, came: typeof v.m === "string" && this.member(v.m) ? v.m : null });
    }
    return list.sort((a, b) => b.at - a.at || (a.code < b.code ? -1 : 1));
  }

  /** The lowest palette index nobody uses; once all are taken, the least used. */
  freeColor() {
    const used = new Array(PALETTE.length).fill(0);
    for (const m of this.members()) used[m.color]++;
    return used.indexOf(Math.min(...used));
  }
}

/** Noting that someone came in. */
export function seenOps(clock, memberId, now = Date.now()) {
  return [{ t: "seen", id: clock.next(), m: memberId, at: now }];
}

/** Noting what someone made: counts by kind of work ({ 녹음: 2, 그림: 14 }). */
export function didOps(clock, memberId, counts, now = Date.now()) {
  return Object.entries(counts).filter(([k, n]) => WORK_KINDS.includes(k) && n > 0).map(([k, n]) => ({ t: "did", id: clock.next(), m: memberId, at: now, k, n: Math.min(100000, Math.round(n)) }));
}

/** Ops that set fields of one person. */
export function memberOps(clock, memberId, fields) {
  return Object.entries(fields).map(([k, v]) => ({ t: "mem", id: clock.next(), m: memberId, k, v: k === "hex" && typeof v === "string" ? v.toLowerCase() : v }));
}

/** A colour as a person's fields: the palette's (a number), or { color, hex, own } (core/paint.js beginColor). */
const colorFields = (c) => (typeof c === "object" && c ? { color: c.color, ...(c.hex ? { hex: c.hex } : {}), ...(typeof c.own === "boolean" ? { own: c.own } : {}) } : { color: c });

/** more: further fields of whoever makes it or comes in ({ face, prof, alias }). */
export function createRoomOps(clock, { kind, name, tz, now, memberId, memberName, pin, color = 0, more = {} }) {
  const facts = { kind, name, tz, createdAt: now, createdBy: memberId };
  return [
    ...Object.entries(facts).map(([k, v]) => ({ t: "meta", id: clock.next(), k, v })),
    ...memberOps(clock, memberId, { name: memberName, ...colorFields(color), ...more, pin: pin ?? null, joinedAt: now }),
  ];
}

/** The 방장 hands the room on to another of its people; nothing when `by` is not the 방장 or `to` is not there. */
export function hostOps(clock, room, by, to) {
  return room.host() === by && to !== by && room.member(to) ? [{ t: "meta", id: clock.next(), k: "host", v: to }] : [];
}

/** A newcomer's ops; `color` is the colour they begin with, else the first free one. */
export function joinOps(clock, room, { memberId, name, pin, now, color = null, more = {} }) {
  return memberOps(clock, memberId, { name, ...colorFields(color ?? room.freeColor()), ...more, pin: pin ?? null, joinedAt: now });
}

// 초대장 (the owner, 25 December: "누가 초대가 되어 있나"): anyone with the room's address comes in; an address made out to a friend
// by name is remembered until they are here. One fact of the room each, inv:<code>: { n (their name), by, at }, and once they
// came { …, m (who they are here) }; null: taken back.
const INVITE = /^[a-z2-7]{6}$/;

/** An invitation made out to a friend: { code, ops }. */
export function inviteOps(clock, { name, by, now }) {
  const code = randomString(6);
  return { code, ops: [{ t: "meta", id: clock.next(), k: "inv:" + code, v: { n: String(name).trim().slice(0, 20), by, at: now } }] };
}

/** The one it was made out to came in (memberId), or it is taken back (null). */
export function inviteDoneOps(clock, room, code, memberId) {
  const was = room.meta("inv:" + code);
  if (!INVITE.test(code) || !was) return [];
  return [{ t: "meta", id: clock.next(), k: "inv:" + code, v: memberId ? { ...was, m: memberId } : null }];
}

/** The address that opens a room: the page's own address with the room after the # (and whose invitation it is). */
export function roomLink(base, roomId, invite = null) {
  return String(base).split("#")[0] + "#r-" + roomId + (invite ? "-" + invite : "");
}

/** What such an address says: { room, invite (or null) }; null when it is no room's. */
export function readRoomRoute(route) {
  const m = /^r-([a-z2-7]{12})(?:-([a-z2-7]{6}))?$/.exec(route || "");
  return m && { room: m[1], invite: m[2] || null };
}
