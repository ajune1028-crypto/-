// 방장 (the owner, 2 January: "그리고 방장 그런 것도 만들고. 너가 잘 나눠 진짜 잘 해야 된다"): who made the room, until they hand it on.
import test from "node:test";
import assert from "node:assert/strict";
import { RoomState, createRoomOps, joinOps, hostOps } from "../src/core/room.js";
import { Clock } from "../src/core/crdt.js";

const made = () => {
  const clock = new Clock("aaaaaa");
  const room = new RoomState();
  const ops = createRoomOps(clock, { kind: "daily-text", name: "방", tz: "UTC", now: 1, memberId: "garam", memberName: "가람", pin: null });
  ops.push(...joinOps(clock, room, { memberId: "narae", name: "나래", pin: null, now: 2, color: 1 }));
  for (const op of ops) room.apply(op);
  return { clock, room };
};

test("whoever made the room is its 방장", () => {
  const { room } = made();
  assert.equal(room.host(), "garam");
});

test("handed on, the other is 방장, in every order the changes come; who made it stays who made it", () => {
  const { room, clock } = made();
  const first = hostOps(clock, room, "garam", "narae");
  for (const op of first) room.apply(op);
  assert.equal(room.host(), "narae");
  assert.equal(room.meta("createdBy"), "garam");
  const back = hostOps(clock, room, "narae", "garam");
  const other = made().room;
  for (const op of [...back, ...first]) other.apply(op);
  assert.equal(other.host(), "garam");
});

test("only the 방장 hands it on, and only to somebody of the room", () => {
  const { room, clock } = made();
  assert.deepEqual(hostOps(clock, room, "narae", "narae"), []);
  assert.deepEqual(hostOps(clock, room, "garam", "nobody"), []);
  assert.deepEqual(hostOps(clock, room, "garam", "garam"), []);
  room.apply({ t: "meta", id: clock.next(), k: "host", v: "nobody" });
  assert.equal(room.host(), "garam", "a name the room does not know changes nothing");
});
