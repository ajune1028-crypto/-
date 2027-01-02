// 구글 드라이브에도 (sync/drive.js): leave asked for, files brought in once, changed when they change, and said to be there only when found.
import test from "node:test";
import assert from "node:assert/strict";
import { startFakeGoogle } from "./mocks/fake-google.mjs";
import { googleFrom, arriving } from "../src/sync/google.js";
import { Drive, driveAnswer, ROOT } from "../src/sync/drive.js";
import { openStore } from "../src/identity.js";

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k) }; };
const loc = { origin: "http://127.0.0.1:1", pathname: "/", href: "http://127.0.0.1:1/#here" };
globalThis.location ||= loc;

async function world(t) {
  const google = await startFakeGoogle();
  t.after(() => google.close());
  const storage = memory();
  const store = openStore(storage, "x:");
  const follow = async (address) => new URL((await fetch(address, { redirect: "manual" })).headers.get("location")).hash;
  const clock = { add: 0 };
  const drive = new Drive(googleFrom(google.url), store, { frame: follow, now: () => Date.now() + clock.add });
  const allow = async () => {
    const hash = await follow(drive.leave({ storage, loc }));
    const came = arriving({ storage, hash });
    assert.equal(came.back, loc.href);
    return drive.take(driveAnswer(came.drive), came.nonce);
  };
  return { google, drive, allow, clock, store };
}
const thing = (key, data, at = 1) => ({ key, at, name: key, folder: { key: "room", name: "우리 방" }, opened: 0, async files() { this.opened++; return data === null ? null : [{ key, name: key + ".txt", type: "text/plain", data }]; } });
const inDrive = (google) => [...google.drive.values()].filter((f) => f.bytes).map((f) => [f.name, f.bytes.toString("utf8")]);

test("leave is asked for the app's own files only; saying no to the folder turns nothing on", async (t) => {
  const { google, drive, allow } = await world(t);
  google.noDrive(true);
  assert.equal(await allow(), false);
  assert.equal(drive.on, false);
  google.noDrive(false);
  assert.equal(await allow(), true);
  assert.equal(google.asked.at(-1).scope, "openid https://www.googleapis.com/auth/drive.file");
  assert.ok(drive.on && drive.fresh);
});

test("what is mine goes in once, in folders, whole whatever its letters or size; a change goes over the same file", async (t) => {
  const { google, drive, allow } = await world(t);
  await allow();
  const big = "가나다".repeat(600000); // over one request's 5 MB
  const things = [thing("a", "안녕\r\n--오늘"), thing("b", big)];
  assert.deepEqual(await drive.save(things), { sent: 2, missing: [] });
  assert.deepEqual(inDrive(google), [["a.txt", "안녕\r\n--오늘"], ["b.txt", big]]);
  const names = [...google.drive].filter(([, f]) => !f.bytes).map(([, f]) => f.name);
  assert.deepEqual(names, [ROOT, "우리 방"]);
  const byName = (n) => [...google.drive].find(([, f]) => f.name === n);
  assert.deepEqual(byName("우리 방")[1].parents, [byName(ROOT)[0]], "our folder first, the room's in it");
  assert.deepEqual(byName("a.txt")[1].parents, [byName("우리 방")[0]]);
  assert.deepEqual(await drive.save(things), { sent: 0, missing: [] });
  assert.deepEqual(things.map((x) => x.opened), [1, 1], "what has not changed is not opened again");
  assert.deepEqual(await drive.save([thing("a", "고침", 2), things[1]]), { sent: 1, missing: [] });
  assert.deepEqual(inDrive(google), [["a.txt", "고침"], ["b.txt", big]]);
});

test("a room called something else: its folder is too, and no second one is made", async (t) => {
  const { google, drive, allow } = await world(t);
  await allow();
  await drive.save([thing("a", "하나")]);
  const now = { ...thing("a", "하나", 2), folder: { key: "room", name: "새 이름" } };
  assert.deepEqual(await drive.save([now]), { sent: 0, missing: [] });
  assert.deepEqual([...google.drive.values()].filter((f) => !f.bytes).map((f) => f.name), [ROOT, "새 이름"]);
});

test("one sound that is nowhere to be had: the rest of the room goes, and that one is named", async (t) => {
  const { google, drive, allow } = await world(t);
  await allow();
  const room = { ...thing("a", "하나"), files: async () => [{ key: "a", name: "글.txt", type: "text/plain", data: "하나" }, { name: "우리 방의 녹음 '흥얼'", data: null }] };
  assert.deepEqual(await drive.save([room]), { sent: 1, missing: ["우리 방의 녹음 '흥얼'"] });
  assert.deepEqual(inDrive(google), [["글.txt", "하나"]]);
  assert.equal(drive.kept.savedAt, undefined);
});

test("another device of mine puts nothing in twice; what I deleted here stays there; what was thrown away there comes back", async (t) => {
  const { google, drive, allow } = await world(t);
  await allow();
  await drive.save([thing("a", "하나"), thing("b", "둘")]);
  const other = new Drive(drive.google, openStore(memory(), "y:"));
  other.set({ ...drive.kept, seen: {} });
  assert.deepEqual(await other.save([thing("a", "하나")]), { sent: 0, missing: [] });
  assert.equal(inDrive(google).length, 2);
  for (const [id, f] of google.drive) if (f.name === "a.txt") google.drive.delete(id);
  assert.deepEqual(await drive.save([thing("a", "하나")]), { sent: 1, missing: [] });
});

test("what could not be opened, or is not there when looked for, is never said to be saved, and is tried again", async (t) => {
  const { google, drive, allow } = await world(t);
  await allow();
  assert.deepEqual(await drive.save([thing("a", "하나"), thing("b", null)]), { sent: 1, missing: ["b"] });
  assert.equal(drive.kept.savedAt, undefined);
  const put = drive.put.bind(drive);
  drive.put = async (f) => { await put(f); if (f.key === "c") google.drive.forEach((x) => { if (x.name === "c.txt") x.bytes = Buffer.from("잘"); }); };
  assert.deepEqual((await drive.save([thing("c", "잘리면 안 돼")])).missing, ["c"]);
  drive.put = put;
  google.drive.forEach((x, id) => { if (x.name === "c.txt") google.drive.delete(id); });
  assert.deepEqual((await drive.save([thing("c", "잘리면 안 돼")])).missing, []);
});

test("the leave ran out: renewed without a word where the browser allows it, else pressed for; a full Drive is said", async (t) => {
  const { google, drive, allow, clock } = await world(t);
  await allow();
  clock.add = 2 * 3600 * 1000;
  assert.equal(drive.fresh, false);
  assert.equal(await drive.ready(), true);
  assert.equal(google.asked.at(-1).prompt, "none");
  assert.equal(google.asked.at(-1).login_hint, "gPerson1");
  google.noQuiet(true);
  clock.add = 9 * 3600 * 1000;
  assert.equal(await drive.ready(), false);
  assert.ok(drive.on, "still on: one press away");
  clock.add = 0;
  await allow();
  google.full(true);
  await assert.rejects(drive.save([thing("z", "꽉")]), { code: "full" });
});
