// Who came in with 나의 고유 코드 and no 구글 계정 (the owner, 2 January: "개별코드도 있잖아. 그건,, 건드릴 수 있지,, 뭘 거기서 빼거나 그리고
// 다시 구글계정 들어와서 하면 누가 이 고유 코드로 들어왔는데. 변경사항을 찐저장할까요? 이렇게 뜨고"): what they change in my home waits
// until the one whose account it is says yes, and goes back as it was when the answer is no.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeRuntime } from "./mocks/claude-runtime.js";
import { ClaudeTransport } from "../src/sync/claude.js";
import { memoryStorage } from "../src/sync/local.js";
import { Emitter } from "../src/sync/transport.js";
import { openStore, adoptMyCode, myCodeOf, setSetting, getSettings } from "../src/identity.js";
import { startMyPlace } from "../src/sync/me-place.js";
import { startMySounds } from "../src/ui/my-sounds.js";
import { addRefSound, refSounds, throwRefSound } from "../src/reference.js";
import { changesSaid } from "../src/core/held.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 4000) {
  const end = Date.now() + ms;
  while (!(await fn())) {
    if (Date.now() > end) throw new Error("not in time: " + fn);
    await wait(10);
  }
}
const open = [];
test.after(() => { for (const x of open) x.stop(); });
async function screen(rt, { code = null, held = false } = {}) {
  const store = openStore(memoryStorage());
  if (code) adoptMyCode(store, code);
  const transport = await ClaudeTransport.connect(rt.view(), { coalesceMs: 0, retryMs: 1, callTimeoutMs: 2000 });
  const events = new Emitter();
  const app = { store, events, transport, limited: false, ready: Promise.resolve(transport), transportFor: async () => transport,
    blobs: { lasting: async () => true, has: async () => false, get: async () => null, delete: async () => {}, put: async () => true } };
  app.me = startMyPlace({ store, ready: app.ready, events, pollMs: 1e6, held: () => held, from: "폰" });
  app.mySounds = startMySounds({ app, me: app.me });
  open.push(app.me);
  await until(() => app.me.status().kind === "ok");
  return app;
}
/** Written on one screen, and here on the other. */
const reach = async (from, to, done) => { await from.me.syncNow(); await until(async () => { await to.me.syncNow(); return done(); }); };
const room = (id, name) => ({ id, kind: "daily-text", name, memberId: "m", at: 5 });
const names = (app) => app.store.get("rooms", []).map((r) => r.name).sort().join();

async function home(rt) {
  const mine = await screen(rt);
  mine.store.set("rooms", [room("aaaaaaaaaaaa", "일기"), room("bbbbbbbbbbbb", "노래")]);
  setSetting(mine.store, "accent", "blue");
  await mine.me.syncNow();
  return { mine, code: myCodeOf(mine.store).code };
}

test("opening my home with the code changes nothing and leaves nothing to ask", async () => {
  const rt = makeRuntime();
  const { mine, code } = await home(rt);
  const guest = await screen(rt, { code, held: true });
  assert.equal(names(guest), "노래,일기");
  // Going into a room there moves only when it was last opened.
  guest.store.set("rooms", guest.store.get("rooms").map((r) => ({ ...r, at: r.at + 1000 })));
  await reach(guest, mine, () => mine.store.get("rooms").every((r) => r.at > 1000));
  assert.deepEqual(mine.me.waiting(), []);
});

test("what is taken out or changed with the code waits; 저장 makes it so everywhere", async () => {
  const rt = makeRuntime();
  const { mine, code } = await home(rt);
  const guest = await screen(rt, { code, held: true });
  guest.store.set("rooms", [...guest.store.get("rooms").filter((r) => r.name !== "노래"), room("cccccccccccc", "새 방")]);
  setSetting(guest.store, "accent", "red");
  await reach(guest, mine, () => mine.me.waiting().length);
  assert.equal(names(mine), "노래,일기", "my home is as it was");
  assert.equal(getSettings(mine.store).accent, "blue");
  const asked = mine.me.waiting();
  assert.equal(asked[0].from, "폰");
  assert.deepEqual(changesSaid(asked, mine.store), ["'노래' 방을 뺐어요", "'새 방' 방을 넣었어요", "글라스 색을 바꿨어요"]);
  const other = await screen(rt, { code });
  assert.equal(names(other), "노래,일기", "another screen of mine does not have it either");
  await mine.me.judge(true);
  assert.deepEqual(mine.me.waiting(), []);
  assert.equal(names(mine), "새 방,일기");
  await reach(mine, other, () => names(other) !== "노래,일기");
  assert.equal(names(other), "새 방,일기");
  assert.equal(getSettings(other.store).accent, "red");
});

test("원래대로: nothing of it stays, and the screen that came with the code goes back too", async () => {
  const rt = makeRuntime();
  const { mine, code } = await home(rt);
  const guest = await screen(rt, { code, held: true });
  guest.store.set("rooms", [...guest.store.get("rooms").filter((r) => r.name !== "노래"), room("cccccccccccc", "새 방")]);
  setSetting(guest.store, "accent", "red");
  setSetting(guest.store, "theme", "dark");
  await reach(guest, mine, () => mine.me.waiting().length);
  await mine.me.judge(false);
  assert.deepEqual(mine.me.waiting(), []);
  await reach(mine, guest, () => names(guest) === "노래,일기");
  assert.equal(getSettings(guest.store).accent, "blue");
  await mine.me.syncNow();
  assert.equal(names(mine), "노래,일기");
  assert.deepEqual(mine.me.waiting(), [], "it does not ask again");
  // What they do after that is asked about anew.
  guest.store.set("rooms", guest.store.get("rooms").filter((r) => r.name !== "일기"));
  await reach(guest, mine, () => mine.me.waiting().length);
  assert.deepEqual(changesSaid(mine.me.waiting(), mine.store), ["'일기' 방을 뺐어요"]);
});

test("a recording thrown away with the code is still in mine until I say so", async () => {
  const rt = makeRuntime();
  const { mine, code } = await home(rt);
  addRefSound(mine.store, { name: "흥얼", dur: 3, notes: [], peaks: "", blob: "btake0001" });
  mine.mySounds.keep("btake0001");
  await mine.mySounds.settled();
  const drop = async (app) => {
    await until(() => refSounds(app.store).length === 1);
    throwRefSound(app.store, refSounds(app.store)[0].id);
    app.mySounds.forget("btake0001");
    await app.mySounds.settled();
  };
  const guest = await screen(rt, { code, held: true });
  await drop(guest);
  await reach(guest, mine, () => mine.me.waiting().length);
  assert.equal(refSounds(mine.store).length, 1);
  assert.deepEqual(changesSaid(mine.me.waiting(), mine.store), ["'흥얼' 녹음을 지웠어요"]);
  await mine.me.judge(false);
  await reach(mine, guest, () => refSounds(guest.store).length === 1);
  await until(() => refSounds(guest.store).length === 1);
  await drop(guest);
  await reach(guest, mine, () => mine.me.waiting().length);
  await mine.me.judge(true);
  await until(() => refSounds(mine.store).length === 0);
  const other = await screen(rt, { code });
  await wait(60);
  assert.equal(refSounds(other.store).length, 0);
});
