// A small invented world to look at (tools/look.mjs): people, rooms of every kind with something in each,
// houses, a home arranged. Made through the app's own documents, so each room really opens. Nobody's real
// words, names or rooms are in it.

import { createRoomOps, joinOps, newRoomId, newMemberId } from "../src/core/room.js";
import { RoomSession } from "../src/sync/session.js";
import { spliceOps, attachOps, rangeOps } from "../src/core/edit.js";
import { sourceOp, addClipOps } from "../src/core/song.js";
import { addItemOps, linkOps, songCardData } from "../src/core/board.js";
import { strokeOps } from "../src/core/ink.js";
import { addLayerOps, inkDocOf } from "../src/core/draw.js";
import { addFrameOps, frameDocOf } from "../src/core/anim.js";
import { exampleTake } from "../src/audio/example.js";
import { soundShape } from "../src/audio/analyze.js";
import { toBase64 } from "../src/audio/peaks.js";
import { encodeWav } from "../src/audio/wav.js";
import { dayKey } from "../src/core/time.js";
import { rememberRoom } from "../src/identity.js";
import { addHouse, putInHouse } from "../src/houses.js";

const PEOPLE = [["나래", 2], ["다온", 4], ["하늘", 5], ["별이", 6]];
const DAY = 86400000;

/** A soft picture to stand for a photo: sky, sun, sea. */
function picture(w = 360, h = 270) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#f7c59f");
  sky.addColorStop(0.55, "#efefd0");
  sky.addColorStop(0.56, "#4a7a96");
  sky.addColorStop(1, "#1d3f58");
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#ff8c5a";
  g.beginPath();
  g.arc(w * 0.62, h * 0.5, h * 0.12, 0, 7);
  g.fill();
  return { data: c.toDataURL("image/jpeg", 0.8), w, h };
}

/** A line through these spots (x, y pairs), as a pen leaves it. */
function line(spots, steps = 14) {
  const pts = [];
  for (let i = 0; i + 1 < spots.length; i++) {
    const [x0, y0] = spots[i];
    const [x1, y1] = spots[i + 1];
    for (let k = i ? 1 : 0; k <= steps; k++) pts.push(Math.round(x0 + ((x1 - x0) * k) / steps), Math.round(y0 + ((y1 - y0) * k) / steps), 40 + Math.round(20 * Math.sin((k / steps) * Math.PI)));
  }
  return pts;
}
const ring = (cx, cy, r, n = 26) => line(Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos((i / n) * 2 * Math.PI), cy + r * Math.sin((i / n) * 2 * Math.PI)]), 2);

export async function makeWorld(app) {
  await app.ready;
  const store = app.store;
  const now = Date.now();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const day = (back) => dayKey(now - back * DAY, tz);
  const rate = 24000;
  const samples = exampleTake(rate);
  const shape = soundShape(samples, rate);
  const peaks = toBase64(shape.peaks);
  const blob = "lookworldsound";
  await app.blobs.put(blob, encodeWav(samples, rate), "audio/wav").catch(() => {});
  const made = {};

  async function room(kind, name, friends, fill, ago = 0) {
    const id = newRoomId();
    const transport = await app.transportFor(id);
    await transport.createRoom({ id, kind, name });
    const session = new RoomSession({ transport, roomId: id, store });
    if ((await session.open()) !== "ok") throw new Error("the room did not open");
    const me = newMemberId();
    session.commit("room", createRoomOps(session.clock, { kind, name, tz, now: now - (6 + ago) * DAY, memberId: me, memberName: "가람", pin: null, color: 0 }));
    const ids = [me];
    for (const [n, c] of PEOPLE.slice(0, friends)) {
      const m = newMemberId();
      session.commit("room", joinOps(session.clock, session.room, { memberId: m, name: n, pin: null, now: now - (5 + ago) * DAY, color: c }));
      ids.push(m);
    }
    session.setMe(me);
    await fill(session, ids);
    for (let i = 0; i < 100 && session.pending; i++) await new Promise((r) => setTimeout(r, 30));
    session.close();
    rememberRoom(store, { id, kind, name, memberId: me }, now - ago * 3600000);
    made[name] = id;
    return id;
  }
  const write = (session, d, by, text) => {
    const sheet = session.sheet(d);
    const { ops } = spliceOps(sheet, session.clock, { by, now }, sheet.chars().map((c) => c.id), sheet.chars().length, 0, [...text], false);
    session.commit("s:" + d, ops);
  };
  const ink = (session, doc, by, pts, color, size = 3, brush = "pen") =>
    session.commit(doc, strokeOps(session.clock, session.doc(doc), { pts, color, width: 2, size, brush, by }).ops);

  await room("daily-text", "우리 가족 여행", 3, async (s, [me, a, b]) => {
    write(s, day(1), me, "토요일 아침 일찍 출발\n");
    write(s, day(1), a, "김밥은 내가 쌀게!\n");
    write(s, day(0), b, "바다 보면서 사진 많이 찍자\n");
    write(s, day(0), me, "모래 놀이 장난감도 챙기기");
    const sheet = s.sheet(day(0));
    const chars = sheet.chars();
    const at = chars.map((c) => c.v).join("").indexOf("바다");
    s.commit("s:" + day(0), attachOps(sheet, s.clock, { ch: chars[at].id, to: chars[at + 1].id, ...picture(), by: b }).ops);
    const to = chars.map((c) => c.v).join("").indexOf("사진");
    s.commit("s:" + day(0), rangeOps(sheet, s.clock, "mark", { ch: chars[to].id, to: chars[to + 1].id, c: "yellow", by: me }).ops);
  });
  await room("daily-text", "일기", 1, async (s, [me]) => write(s, day(0), me, "오늘은 오래 걸었다. 바람이 좋았고, 돌아오는 길에 빵을 샀다."), 2);
  await room("daily-text", "장보기", 0, async (s, [me]) => write(s, day(0), me, "우유\n달걀\n딸기 두 팩\n꽃 한 다발"), 4);
  await room("creative-song", "자장가", 2, async (s, [me, a]) => {
    const song = s.doc("song");
    const src = sourceOp(s.clock, song, { duration: shape.duration, notes: [], peaks, by: me, at: now, blob, name: "첫 소절" });
    s.commit("song", [src]);
    const again = sourceOp(s.clock, song, { duration: shape.duration, notes: [], peaks, by: a, at: now, blob, name: "나래 목소리" });
    s.commit("song", [again]);
    const len = Math.round(shape.duration * 1000);
    s.commit("song", addClipOps(s.clock, song, { src: src.id, row: 0, start: 0, length: len, by: me, at: now }).ops);
    s.commit("song", addClipOps(s.clock, song, { src: again.id, row: 1, start: 1200, length: len, by: a, at: now }).ops);
    s.commit("song", addClipOps(s.clock, song, { src: src.id, row: 0, start: len + 400, offset: 900, length: 1800, by: me, at: now }).ops);
  }, 1);
  await room("creative-board", "생각", 3, async (s, [me, a, b]) => {
    const board = s.doc("board");
    const put = (kind, x, y, data, by) => {
      const r = addItemOps(s.clock, board, { kind, x, y, data, by });
      s.commit("board", r.ops);
      return r.id;
    };
    const one = put("song", 40, 60, songCardData({ duration: shape.duration, notes: [], peaks, name: "첫 소절", blob }), me);
    const two = put("song", 330, 200, songCardData({ duration: shape.duration, notes: [], peaks, name: "나래 목소리", blob }), a);
    s.commit("board", linkOps(s.clock, board, one, two, me).ops);
    put("note", 40, 200, { text: "바다 소리 넣기" }, me);
    put("note", 70, 330, { text: "2절은 다 같이" }, b);
    const pic = picture();
    put("photo", 330, 330, { src: pic.data, w: pic.w, h: pic.h }, a);
    ink(s, "k:board", me, ring(700, 2050, 230), "orange", 6);
    ink(s, "k:board", b, line([[300, 2900], [900, 2700], [1500, 2950]]), "blue", 5);
  }, 3);
  await room("creative-draw", "초록 숲", 0, async (s, [me]) => {
    const doc = s.doc("draw");
    const r = addLayerOps(s.clock, doc, { name: "", by: me });
    s.commit("draw", r.ops);
    const d = inkDocOf(r.id);
    ink(s, d, me, ring(900, 900, 420), "green", 26, "marker");
    ink(s, d, me, ring(1300, 1000, 330), "yellow", 22, "marker");
    ink(s, d, me, line([[900, 1300], [905, 1900]]), "black", 20);
    ink(s, d, me, line([[1300, 1320], [1296, 1900]]), "black", 16);
  }, 5);
  await room("creative-anim", "비 오는 날", 1, async (s, [me]) => {
    const doc = s.doc("anim");
    for (let i = 0; i < 3; i++) {
      const r = addFrameOps(s.clock, doc, { by: me });
      s.commit("anim", r.ops);
      const d = frameDocOf(r.id);
      ink(s, d, me, ring(600, 420, 180), "blue", 12);
      for (let k = 0; k < 4; k++) ink(s, d, me, line([[380 + k * 150, 640 + ((i * 90 + k * 50) % 240)], [360 + k * 150, 730 + ((i * 90 + k * 50) % 240)]], 6), "indigo", 8);
    }
  }, 6);

  const family = addHouse(store, { name: "가족", color: "yellow", icon: "heart" });
  const ours = addHouse(store, { name: "우리", color: "blue", icon: "star" });
  putInHouse(store, made["우리 가족 여행"], family.id);
  putInHouse(store, made["자장가"], family.id);
  putInHouse(store, made["생각"], ours.id);
  store.set("homeBoard", {
    [made["우리 가족 여행"]]: [0, 0, 2, 2], [made["일기"]]: [0, 2, 2, 1], [made["장보기"]]: [0, 3, 1, 1],
    [made["생각"]]: [0, 0, 2, 2], [made["자장가"]]: [0, 2, 1, 2], [made["초록 숲"]]: [1, 2, 1, 1], [made["비 오는 날"]]: [1, 3, 1, 1],
  });
  return made;
}

/** After every room was opened once: when each was last worked in, as days that have passed (not all just now). */
export function settleWorld(app) {
  const ago = { "우리 가족 여행": 0, "일기": 1, "장보기": 3, "자장가": 0, "생각": 1, "초록 숲": 5, "비 오는 날": 9 };
  const now = Date.now();
  // (What each was left with, as if a friend had been there last.)
  const did = { "우리 가족 여행": { k: "words", t: "모래 놀이 장난감도 챙기기", n: "하늘", c: 5 }, "장보기": { k: "words", t: "딸기 두 팩", n: "나래", c: 3 }, "자장가": { k: "sound", t: "2절", n: "다온", c: 1 }, "생각": { k: "photo", t: "", n: "하늘", c: 5 }, "초록 숲": { k: "ink", t: "", n: "나래", c: 3 } };
  app.store.set("rooms", app.store.get("rooms", []).map((r) => (r.name in ago ? { ...r, ...(did[r.name] ? { did: did[r.name] } : {}), at: now - ago[r.name] * DAY - 60000, worked: now - ago[r.name] * DAY - 60000 } : r)));
}
