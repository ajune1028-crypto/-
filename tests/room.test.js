import test from "node:test";
import assert from "node:assert/strict";
import { Clock } from "../src/core/crdt.js";
import {
  newRoomId, newMemberId, newReplicaId, makeVerifier, checkVerifier, validPin, Attempts,
  RoomState, createRoomOps, joinOps, memberOps,
} from "../src/core/room.js";
import { rng, shuffle } from "./helpers.js";

test("ids use the lowercase base32 alphabet, have fixed lengths and do not repeat", () => {
  const seen = new Set();
  for (let i = 0; i < 10000; i++) seen.add(newRoomId());
  assert.equal(seen.size, 10000);
  assert.match(newRoomId(), /^[a-z2-7]{12}$/);
  assert.match(newMemberId(), /^[a-z2-7]{8}$/);
  assert.match(newReplicaId(), /^[a-z2-7]{6}$/);
});

test("a verifier accepts the right secret and rejects a wrong one", async () => {
  const v = await makeVerifier("12345");
  assert.equal(await checkVerifier("12345", v), true);
  assert.equal(await checkVerifier("12346", v), false);
  assert.equal(await checkVerifier("12345", null), false);
  assert.notEqual((await makeVerifier("12345")).hash, v.hash, "salted");
  assert.ok(!JSON.stringify(v).includes("12345"));
});

test("validPin accepts exactly five digits", () => {
  assert.equal(validPin("12345"), true);
  for (const bad of ["1234", "123456", "12a45", " 12345", "", null, 12345]) assert.equal(validPin(bad), false, String(bad));
});

test("five failures lock for 30 seconds and success resets", () => {
  const a = new Attempts();
  for (let i = 0; i < 4; i++) a.fail(1000);
  assert.equal(a.lockedMs(1000), 0);
  a.fail(1000);
  assert.equal(a.lockedMs(1000), 30000);
  assert.equal(a.lockedMs(21000), 10000);
  assert.equal(a.lockedMs(31000), 0);
  for (let i = 0; i < 4; i++) a.fail(40000);
  a.ok();
  a.fail(40000);
  assert.equal(a.lockedMs(40000), 0);
});

test("creating a room sets its info and its first person", () => {
  const c = new Clock("aaaaaa");
  const room = new RoomState();
  room.applyAll(createRoomOps(c, { kind: "daily-text", name: "우리 방", tz: "Asia/Seoul", now: 5, memberId: "m1", memberName: "나", pin: null }));
  assert.equal(room.meta("kind"), "daily-text");
  assert.equal(room.meta("name"), "우리 방");
  assert.equal(room.meta("tz"), "Asia/Seoul");
  assert.equal(room.meta("createdBy"), "m1");
  assert.deepEqual(room.members(), [{ id: "m1", name: "나", color: 0, hex: null, own: null, prof: null, alias: null, via: null, face: null, pin: null, joinedAt: 5 }]);
});

test("joining takes the lowest unused colour, then the least used", () => {
  const c = new Clock("aaaaaa");
  const room = new RoomState();
  room.applyAll(createRoomOps(c, { kind: "daily-text", name: "r", tz: "UTC", now: 0, memberId: "m0", memberName: "a", pin: null }));
  for (let i = 1; i < 8; i++) {
    assert.equal(room.freeColor(), i);
    room.applyAll(joinOps(c, room, { memberId: "m" + i, name: "p" + i, pin: null, now: i }));
  }
  assert.equal(room.freeColor(), 0);
  room.applyAll(joinOps(c, room, { memberId: "m8", name: "p8", pin: null, now: 8 }));
  assert.equal(room.freeColor(), 1);
  assert.equal(room.member("m8").color, 0);
});

test("room info and each person's fields are last-writer-wins in any order", () => {
  const c = new Clock("aaaaaa");
  const d = new Clock("bbbbbb");
  const ops = [
    ...createRoomOps(c, { kind: "daily-text", name: "첫 이름", tz: "UTC", now: 0, memberId: "m1", memberName: "가", pin: null }),
    { t: "meta", id: d.next(), k: "name", v: "먼저 바꿈" },
  ];
  d.atLeast(c.n);
  ops.push({ t: "meta", id: d.next(), k: "name", v: "나중에 바꿈" }, ...memberOps(d, "m1", { name: "나", color: 3 }));
  for (let seed = 1; seed <= 50; seed++) {
    const room = new RoomState();
    room.applyAll(shuffle(rng(seed), [...ops, ...ops.slice(0, 3)]));
    assert.equal(room.meta("name"), "나중에 바꿈");
    assert.deepEqual(room.member("m1"), { id: "m1", name: "나", color: 3, hex: null, own: null, prof: null, alias: null, via: null, face: null, pin: null, joinedAt: 0 });
  }
});

test("malformed room ops are set aside and change nothing", () => {
  const room = new RoomState();
  const bad = [null, { t: "mem", id: "1@a", m: "m1", k: "color", v: 99 }, { t: "mem", id: "2@a", m: "m1", k: "name", v: "" },
    { t: "mem", id: "3@a", m: "m1", k: "name", v: "x".repeat(21) }, { t: "mem", id: "4@a", m: "m1", k: "pin", v: "12345" },
    { t: "meta", id: "5@a", k: "", v: 1 }, { t: "what", id: "6@a" }, { t: "mem", id: "7@a", m: "M 1", k: "name", v: "a" }];
  for (const op of bad) assert.equal(room.apply(op), "unknown");
  assert.deepEqual(room.members(), []);
  assert.equal(room.unknown.length, bad.length);
});

test("a person without a name yet is not listed", () => {
  const room = new RoomState();
  room.apply({ t: "mem", id: "1@a", m: "m1", k: "color", v: 2 });
  assert.deepEqual(room.members(), []);
  room.apply({ t: "mem", id: "2@a", m: "m1", k: "name", v: "가" });
  assert.equal(room.members().length, 1);
});

test("sha256Hex matches known vectors and the platform's own digest", async () => {
  const { sha256Hex } = await import("../src/core/room.js");
  assert.equal(sha256Hex(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  assert.equal(sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  for (const text of ["가나다라마바사 12345", "x".repeat(200), "salt1234:24680", "😀"]) {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    assert.equal(sha256Hex(text), Buffer.from(bytes).toString("hex"), text.slice(0, 12));
  }
});

test("verifiers work where the browser offers no crypto.subtle", async () => {
  const subtle = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(crypto), "subtle") || Object.getOwnPropertyDescriptor(crypto, "subtle");
  Object.defineProperty(crypto, "subtle", { value: undefined, configurable: true });
  try {
    const v = await makeVerifier("24680");
    assert.equal(await checkVerifier("24680", v), true);
    assert.equal(await checkVerifier("24681", v), false);
  } finally {
    delete crypto.subtle;
    if (subtle && !("subtle" in crypto)) Object.defineProperty(crypto, "subtle", subtle);
  }
});

test("roomLink appends the room to the page address and drops any old hash", async () => {
  const { roomLink } = await import("../src/core/room.js");
  assert.equal(roomLink("https://claude.ai/artifact/AbC123", "abcdefgh2345"), "https://claude.ai/artifact/AbC123#r-abcdefgh2345");
  assert.equal(roomLink("https://example.com/app/?x=1#r-oldoldoldold", "abcdefgh2345"), "https://example.com/app/?x=1#r-abcdefgh2345");
});

test("the maker and a newcomer may bring the colour they prefer; without one the first free colour is theirs", () => {
  const clock = new Clock("a");
  const room = new RoomState();
  for (const op of createRoomOps(clock, { kind: "daily-text", name: "방", tz: "Asia/Seoul", now: 1, memberId: "m1", memberName: "가", color: 1 })) room.apply(op);
  assert.equal(room.member("m1").color, 1, "the maker's colour");
  for (const op of joinOps(clock, room, { memberId: "m2", name: "나", now: 2, color: 6 })) room.apply(op);
  assert.equal(room.member("m2").color, 6, "the newcomer's colour");
  for (const op of joinOps(clock, room, { memberId: "m3", name: "다", now: 3 })) room.apply(op);
  assert.equal(room.member("m3").color, 0, "no preference: the first free");
});

test("방의 역사: when it began and by whom, the latest change and by whom, who came in when (one visit per half hour), and what each made by day - the same in any order", async () => {
  const { RoomState, createRoomOps, joinOps, seenOps, didOps } = await import("../src/core/room.js");
  const day = (d, h, m = 0) => Date.UTC(2026, 10, d, h, m);
  const c = new Clock("a");
  const ops = [
    ...createRoomOps(c, { kind: "creative-song", name: "방", tz: "Asia/Seoul", now: day(14, 3), memberId: "m1", memberName: "나래", color: 2 }),
    ...seenOps(c, "m1", day(14, 3)),
  ];
  const room = new RoomState();
  room.applyAll(ops);
  ops.push(...joinOps(c, room, { memberId: "m2", name: "민수", now: day(15, 9) }));
  ops.push(...seenOps(c, "m2", day(15, 9)), ...didOps(c, "m2", { 녹음: 2, 그림: 14 }, day(15, 9, 20)));
  ops.push(...seenOps(c, "m1", day(20, 12)), ...didOps(c, "m1", { 글: 30 }, day(20, 12, 5)));
  const a = new RoomState();
  a.applyAll(ops);
  const hist = a.history();
  assert.equal(hist.createdAt, day(14, 3));
  assert.equal(hist.createdBy, "m1");
  assert.equal(hist.lastAt, day(20, 12, 5), "the latest change");
  assert.equal(hist.lastBy, "m1");
  assert.deepEqual(hist.visitors, [{ m: "m1", first: day(14, 3), recent: [day(20, 12)] }, { m: "m2", first: day(15, 9), recent: [] }],
    "each person once (latest comer first): their first coming in and the later ones");
  assert.deepEqual(hist.days.map((d) => [d.day, d.work.map((w) => [w.m, w.k, w.n])]), [
    ["2026-11-20", [["m1", "글", 30]]],
    ["2026-11-15", [["m2", "녹음", 2], ["m2", "그림", 14]]],
  ]);
  // Shuffled and repeated: the same story.
  const b = new RoomState();
  b.applyAll(shuffle(rng(3), [...ops, ...ops.slice(0, 6)]));
  assert.deepEqual(b.history(), hist);
  // A visit is noted at most once in half an hour.
  assert.equal(a.seenRecently("m1", day(20, 12, 20)), true);
  assert.equal(a.seenRecently("m1", day(20, 12, 40)), false);
  // Nonsense is set aside.
  assert.equal(new RoomState().apply({ t: "did", id: "1@x", m: "m1", at: 1, k: "해킹", n: 1 }), "unknown");
  assert.equal(new RoomState().apply({ t: "seen", id: "2@x", m: "M!", at: 1 }), "unknown");
});

// The owner (11/28): "누가 언제 들어왔다는거는 이용자마다. 최근 3개만 남겨두고 … 언제 최초로 들어왔고".
test("방의 역사 keeps each person's first coming in and their latest three, whatever order the visits come in, and old rooms start at joining", async () => {
  const { RoomState, createRoomOps, joinOps, seenOps, didOps } = await import("../src/core/room.js");
  const day = (d, h = 9) => Date.UTC(2026, 10, d, h);
  const c = new Clock("a");
  const ops = createRoomOps(c, { kind: "daily-text", name: "방", tz: "Asia/Seoul", now: day(1), memberId: "m1", memberName: "나래", color: 2 });
  const room = new RoomState();
  room.applyAll(ops);
  // m1 came in eight times, m2 twice, m3 joined before visits were noted (an old room) and never since.
  const later = joinOps(c, room, { memberId: "m2", name: "민수", now: day(3) });
  ops.push(...later);
  room.applyAll(later);
  const old = joinOps(c, room, { memberId: "m3", name: "가람", now: day(2) });
  ops.push(...old);
  for (const d of [1, 4, 6, 9, 12, 15, 18, 21]) ops.push(...seenOps(c, "m1", day(d)));
  for (const d of [3, 20]) ops.push(...seenOps(c, "m2", day(d)));
  ops.push(...didOps(c, "m1", { 글: 3 }, day(21, 10)));
  const want = [
    { m: "m1", first: day(1), recent: [day(21), day(18), day(15)] },
    { m: "m2", first: day(3), recent: [day(20)] },
    { m: "m3", first: day(2), recent: [] },
  ];
  const a = new RoomState();
  a.applyAll(ops);
  assert.deepEqual(a.history().visitors, want);
  assert.equal(a.log.filter((e) => e.t === "seen" && e.m === "m1").length, 4, "only the first and the latest three are kept");
  for (let seed = 1; seed <= 6; seed++) {
    const b = new RoomState();
    b.applyAll(shuffle(rng(seed), [...ops, ...ops.slice(4, 12)]));
    assert.deepEqual(b.history().visitors, want, "the same in any order, seed " + seed);
    assert.equal(b.seenRecently("m1", day(21) + 60_000), true, "the latest coming in still counts for the half hour");
  }
});

test("방의 역사: when the log is full, the oldest makings go first and each person's first coming in stays", async () => {
  const { RoomState, createRoomOps, seenOps, didOps } = await import("../src/core/room.js");
  const c = new Clock("a");
  const room = new RoomState();
  room.applyAll(createRoomOps(c, { kind: "daily-text", name: "방", tz: "UTC", now: 1000, memberId: "m1", memberName: "나래" }));
  room.applyAll(seenOps(c, "m1", 1000));
  for (let i = 0; i < 4100; i++) room.apply(didOps(c, "m1", { 글: 1 }, 2000 + i * 1000)[0]);
  const hist = room.history();
  assert.equal(hist.visitors[0].first, 1000, "the first coming in stays");
  assert.ok(room.log.length <= 4000, "bounded: " + room.log.length);
  assert.equal(hist.lastAt, 2000 + 4099 * 1000, "the latest making stays");
});

test("a member's own colour (hex) is kept beside the palette colour, put back to the palette with null, and nonsense is set aside", async () => {
  const { RoomState, memberOps } = await import("../src/core/room.js");
  const { Clock } = await import("../src/core/crdt.js");
  const room = new RoomState();
  const clock = new Clock("a");
  for (const op of memberOps(clock, "m1", { name: "가람", color: 2, joinedAt: 1 })) room.apply(op);
  assert.equal(room.member("m1").hex, null);
  for (const op of memberOps(clock, "m1", { hex: "#FF7A00" })) room.apply(op);
  assert.equal(room.member("m1").hex, "#ff7a00", "kept, lower case");
  assert.equal(room.member("m1").color, 2, "the palette colour stays for older screens");
  for (const op of memberOps(clock, "m1", { hex: null })) room.apply(op);
  assert.equal(room.member("m1").hex, null);
  const bad = memberOps(clock, "m1", { hex: "red" });
  for (const op of bad) assert.equal(room.apply(op), "unknown");
});

test("a room knows when something was last made in it, and by whom: coming in is not making", async () => {
  const { RoomState, createRoomOps, joinOps, seenOps, didOps } = await import("../src/core/room.js");
  const { Clock } = await import("../src/core/crdt.js");
  const c = new Clock("a");
  const room = new RoomState();
  for (const op of createRoomOps(c, { kind: "daily-text", name: "일기", tz: "UTC", now: 1000, memberId: "m1", memberName: "가", pin: null })) room.apply(op);
  assert.equal(room.lastWork(), null);
  const later = [...didOps(c, "m2", { 글: 4 }, 9000), ...didOps(c, "m1", { 사진: 1 }, 5000), ...seenOps(c, "m1", 20000)];
  for (const op of later) room.apply(op);
  assert.deepEqual(room.lastWork(), { at: 9000, m: "m2", k: "글" });
});

// The owner, 25 December: "한 명당 3번 그거 하라고 했는데 방문기록, 근데 그거를 전체보기 버튼을 아래에다 둬서 전체 보기를 할 수 있게".
test("every coming in is there to be seen: visits() tells them all, newest first, whatever order they came in", () => {
  const min = 60000;
  const at = [1, 60, 200, 900, 5000, 9000].map((m) => m * min);
  const ops = [
    { t: "mem", id: "1@a", m: "m1", k: "name", v: "가람" }, { t: "mem", id: "2@a", m: "m1", k: "joinedAt", v: at[0] },
    { t: "mem", id: "3@a", m: "m2", k: "name", v: "나래" }, { t: "mem", id: "4@a", m: "m2", k: "joinedAt", v: 300 * min },
    ...at.map((v, i) => ({ t: "seen", id: `${10 + i}@a`, m: "m1", at: v })),
  ];
  const a = new RoomState();
  a.applyAll(ops);
  const want = [...at.slice().reverse().map((v) => ({ m: "m1", at: v }))];
  want.splice(3, 0, { m: "m2", at: 300 * min }); // (a joining nobody noted a coming in for is one)
  assert.deepEqual(a.visits(), want);
  const b = new RoomState();
  b.applyAll([...ops].reverse());
  b.applyAll(ops);
  assert.deepEqual(b.visits(), want, "the same in any order, however often");
  assert.equal(a.history().visitors.find((v) => v.m === "m1").recent.length, 3, "the story still says the latest three");
});

test("who is in a room with me: the one who was here last first, whether they came in or made something", () => {
  const room = new RoomState();
  const mem = (id, m, name, joinedAt) => [{ t: "mem", id: id + "1@x", m, k: "name", v: name }, { t: "mem", id: id + "2@x", m, k: "joinedAt", v: joinedAt }];
  room.applyAll([...mem("1", "m1", "가람", 100), ...mem("2", "m2", "나래", 200), ...mem("3", "m3", "다온", 300), ...mem("4", "m4", "라온", 400),
    { t: "seen", id: "5@x", m: "m2", at: 9000 }, { t: "did", id: "6@x", m: "m3", at: 12000, k: "글", n: 1 }, { t: "seen", id: "7@x", m: "m1", at: 99000 }]);
  assert.deepEqual(room.others("m1").map((p) => p.name), ["다온", "나래", "라온"]);
  assert.deepEqual(room.others("nobody").map((p) => p.name), ["가람", "다온", "나래", "라온"]);
});

test("a friend asked in by name is remembered until they come; the address says which invitation it is", async () => {
  const { RoomState, createRoomOps, joinOps, inviteOps, inviteDoneOps, roomLink, readRoomRoute } = await import("../src/core/room.js");
  const c = new Clock("a");
  const room = new RoomState();
  room.applyAll(createRoomOps(c, { kind: "daily-text", name: "방", tz: "UTC", now: 1, memberId: "me", memberName: "나래" }));
  assert.deepEqual(room.invites(), []);
  const first = inviteOps(c, { name: " 가람 ", by: "me", now: 10 });
  room.applyAll(first.ops);
  const second = inviteOps(c, { name: "마루", by: "me", now: 20 });
  room.applyAll(second.ops);
  assert.deepEqual(room.invites().map(({ name, at, came }) => [name, at, came]), [["마루", 20, null], ["가람", 10, null]]);
  // The address carries it; a plain one opens the same room for anyone.
  const id = "abcdefghijkl";
  assert.equal(roomLink("https://x.y/z#old", id, first.code), "https://x.y/z#r-" + id + "-" + first.code);
  assert.deepEqual(readRoomRoute("r-" + id + "-" + first.code), { room: id, invite: first.code });
  assert.deepEqual(readRoomRoute("r-" + id), { room: id, invite: null });
  assert.equal(readRoomRoute("r-" + id + "-toolongcode"), null);
  assert.equal(readRoomRoute(""), null);
  // They come in; the other one is taken back. A code nobody made does nothing.
  room.applyAll(joinOps(c, room, { memberId: "m2", name: "가람", now: 30, color: { color: 5, hex: null, own: false } }));
  room.applyAll(inviteDoneOps(c, room, first.code, "m2"));
  room.applyAll(inviteDoneOps(c, room, second.code, null));
  assert.deepEqual(inviteDoneOps(c, room, "zzzzzz", "m2"), []);
  assert.deepEqual(room.invites().map(({ name, came }) => [name, came]), [["가람", "m2"]]);
  assert.deepEqual([room.member("m2").color, room.member("m2").own], [5, false]);
  assert.equal(room.unknown.length, 0);
});
