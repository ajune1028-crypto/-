// Known again on a new screen (the owner, 26 December: "이 앱 지우면 다 사라지거나, 버그로서 다 사라지고 막 그런 거"; 31 December:
// "막 저장안돼고"): the trial page knows the person signed in, so the code of my home is found by itself.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeRuntime } from "./mocks/claude-runtime.js";
import { ClaudeTransport } from "../src/sync/claude.js";
import { memoryStorage } from "../src/sync/local.js";
import { openStore, myCodeOf, rememberRoom } from "../src/identity.js";
import { knowMe, homeUsed } from "../src/sync/know-me.js";

async function screen(rt, who = "u1", store = openStore(memoryStorage())) {
  const transport = await ClaudeTransport.connect(rt.view({ who }), { coalesceMs: 0, retryMs: 1, callTimeoutMs: 300, timeoutMs: 300 });
  return { store, transport, know: () => knowMe({ store, transport }) };
}
const room = (store, id = "r1") => rememberRoom(store, { id, kind: "daily-text", name: "일기", memberId: "m1" }, 5);
const code = (s) => myCodeOf(s.store).code;

test("the app deleted and opened again: the same person gets the same home, and no new code is offered", async () => {
  const rt = makeRuntime();
  const before = await screen(rt);
  room(before.store);
  assert.equal(await before.know(), "same");
  const after = await screen(rt);
  assert.notEqual(code(after), code(before));
  assert.equal(await after.know(), "found");
  assert.equal(code(after), code(before));
  assert.equal(myCodeOf(after.store).shown, true);
  assert.equal(await after.know(), "same");
});

test("another person on the same page keeps their own home", async () => {
  const rt = makeRuntime();
  const a = await screen(rt, "u1");
  room(a.store);
  await a.know();
  const b = await screen(rt, "u2");
  assert.equal(await b.know(), "same");
  assert.notEqual(code(b), code(a));
  // …and one who signs in on this very device does not take over the home that is another's.
  const c = await screen(rt, "u3", a.store);
  assert.equal(await c.know(), "other");
  assert.ok(![...rt.store.keys()].some((k) => k.includes("/u3/")));
});

test("an empty new screen that came first gives way to the home that is lived in", async () => {
  const rt = makeRuntime();
  const empty = await screen(rt);
  await empty.know();
  const lived = await screen(rt);
  room(lived.store);
  const mine = code(lived);
  assert.equal(await lived.know(), "same");
  assert.equal(code(lived), mine, "the home stays");
  assert.equal(await empty.know(), "found");
  assert.equal(code(empty), mine);
});

test("two homes both lived in become one, and neither code is forgotten", async () => {
  const rt = makeRuntime();
  const a = await screen(rt);
  room(a.store, "r1");
  await a.know();
  const b = await screen(rt);
  room(b.store, "r2");
  const old = code(b);
  assert.equal(await b.know(), "joined");
  assert.equal(code(b), code(a));
  assert.ok(myCodeOf(b.store).was.includes(old));
  assert.deepEqual(b.store.get("rooms", []).map((r) => r.id), ["r2"], "its own rooms go along");
});

test("a code put in by hand here is the one that counts from then on", async () => {
  const rt = makeRuntime();
  const a = await screen(rt);
  room(a.store);
  await a.know();
  const { newMyCode } = await import("../src/core/me.js");
  const { adoptMyCode } = await import("../src/identity.js");
  const typed = newMyCode();
  adoptMyCode(a.store, typed);
  assert.equal(await a.know(), "same");
  assert.equal(code(a), typed);
  const c = await screen(rt);
  await c.know();
  assert.equal(code(c), typed);
});

test("nobody signed in, or the store silent: nothing changes, and nothing is written over", async () => {
  const none = await screen(makeRuntime(), null);
  const was = code(none);
  assert.equal(await none.know(), "nobody");
  assert.equal(code(none), was);
  const rt = makeRuntime();
  const a = await screen(rt);
  room(a.store);
  await a.know();
  const kept = JSON.stringify([...rt.store.entries()]);
  const b = await screen(rt);
  room(b.store);
  rt.hangReads = true;
  assert.equal(await b.know(), "unreachable");
  rt.hangReads = false;
  assert.equal(JSON.stringify([...rt.store.entries()]), kept);
  assert.equal(await knowMe({ store: b.store, transport: {} }), "nobody");
});

test("what makes a home lived in", () => {
  const store = openStore(memoryStorage());
  assert.equal(homeUsed(store), false);
  store.set("reference-sounds", [{ id: "s", blob: "b", example: true }]);
  assert.equal(homeUsed(store), false, "the app's own example");
  store.set("reference-note", "우유 사기");
  assert.equal(homeUsed(store), true);
});
