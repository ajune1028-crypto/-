// 구글 계정 (10 December: "지웠다가 깔았을 때 그 계정으로 다시 로그인하면 그 기록이 남게"; 1 January: "진짜로 그 구글계정에 저장이되고 나가서도
// 떡같고 그런지도 정확하게 봐야하고. 진짜.. 방대하면 없어지거나").
import { test } from "node:test";
import assert from "node:assert/strict";
import { startFakeFirebase } from "./mocks/fake-firebase.mjs";
import { startFakeGoogle } from "./mocks/fake-google.mjs";
import { FirebaseTransport } from "../src/sync/firebase.js";
import { GoogleAccount, googleFrom, leaveFor, arriving, spaceFor, spaceNow, backTo } from "../src/sync/google.js";
import { memoryStorage } from "../src/sync/local.js";
import { openStore, myCodeOf, rememberRoom } from "../src/identity.js";
import { knowMe } from "../src/sync/know-me.js";

async function world(t) {
  const [server, google] = await Promise.all([startFakeFirebase(), startFakeGoogle()]);
  const open = [];
  t.after(async () => { for (const tr of open) tr.close(); await Promise.all([server.close(), google.close()]); });
  const config = googleFrom(google.url);
  return { server, google, config, screen() {
    const storage = memoryStorage();
    const store = openStore(storage, "hamkke:");
    const account = new GoogleAccount(config, store);
    const transport = new FirebaseTransport(server.url, { callTimeoutMs: 1500, account });
    open.push(transport);
    const signIn = async () => {
      const loc = { origin: "https://app.example", pathname: "/-/", href: "https://app.example/-/?x=1#r-abc" };
      const to = await leaveFor(config, { storage, loc });
      const back = new URL((await fetch(to, { redirect: "manual" })).headers.get("location"));
      assert.equal(back.origin + back.pathname, "https://app.example/-/");
      const came = arriving({ storage, hash: back.hash });
      return came.error ? came : { ...came, who: await account.enter(came) };
    };
    return { storage, store, account, transport, signIn, know: () => knowMe({ store, transport }) };
  } };
}

test("only who it is is asked of Google: no name, no address, no picture", async (t) => {
  const w = await world(t);
  const a = w.screen();
  const came = await a.signIn();
  assert.equal(came.who, "gPerson1");
  assert.equal(came.back, "https://app.example/-/?x=1#r-abc");
  assert.equal(w.google.asked[0].scope, "openid");
  assert.deepEqual(Object.keys(a.store.get("account")).sort(), ["id", "refresh", "till", "who"]);
});

test("the app deleted and put in again: the same account finds the same home", async (t) => {
  const w = await world(t);
  const phone = w.screen();
  rememberRoom(phone.store, { id: "abcdefghijk2", kind: "daily-text", name: "일기", memberId: "m" }, 5);
  assert.equal(await phone.know(), "nobody", "without an account everything goes on as it was");
  await phone.signIn();
  assert.equal(await phone.know(), "same");
  const again = w.screen();
  await again.signIn();
  assert.equal(await again.know(), "found");
  assert.equal(myCodeOf(again.store).code, myCodeOf(phone.store).code);
});

test("a home begun empty and lived in since is a home: another device with things of its own never takes its place", async (t) => {
  const { startMyPlace } = await import("../src/sync/me-place.js");
  const w = await world(t);
  const phone = w.screen();
  await phone.signIn();
  assert.equal(await phone.know(), "same"); // (nothing in it yet)
  const code = myCodeOf(phone.store).code;
  const mine = startMyPlace({ store: phone.store, ready: Promise.resolve(phone.transport), events: { emit() {} }, pollMs: 1e6 });
  t.after(() => mine.stop());
  rememberRoom(phone.store, { id: "abcdefghijk2", kind: "daily-text", name: "일기", memberId: "m" }, 5);
  while (mine.status().kind !== "ok") await new Promise((r) => setTimeout(r, 10));
  await mine.syncNow();
  const pc = w.screen();
  rememberRoom(pc.store, { id: "abcdefghijk3", kind: "daily-text", name: "다른 방", memberId: "m" }, 5);
  await pc.signIn();
  assert.equal(await pc.know(), "joined");
  assert.equal(myCodeOf(pc.store).code, code);
});

test("nobody else reads or writes an account's place, and nothing is done with a token this page did not ask for", async (t) => {
  const w = await world(t);
  const a = w.screen();
  await a.signIn();
  rememberRoom(a.store, { id: "abcdefghijk2", kind: "daily-text", name: "일기", memberId: "m" }, 5);
  await a.know();
  w.google.setPerson("gPerson2");
  const b = w.screen();
  await b.signIn();
  await assert.rejects(b.transport.myKey("gPerson1").read());
  await assert.rejects(b.transport.call("GET", "users/gPerson1/home"));
  const token = await b.account.token();
  await assert.rejects(b.transport.call("PUT", "users/gPerson1/home", { code: "x", used: true, at: 1 }, "auth=" + token));
  assert.equal(await b.know(), "same");
  assert.notEqual(myCodeOf(a.store).code, myCodeOf(b.store).code);
  assert.deepEqual(arriving({ storage: memoryStorage(), hash: "#state=zz&id_token=a.b.c" }), { back: null, error: "stale" });
  assert.equal(arriving({ storage: memoryStorage(), hash: "#r-abcdefghijk2" }), null);
});

test("saying no to Google, and a sign-in that is no longer good, leave everything as it is", async (t) => {
  const w = await world(t);
  const a = w.screen();
  w.google.setPerson(null);
  assert.equal((await a.signIn()).error, "access_denied");
  assert.equal(a.account.who, null);
  w.google.setPerson("gPerson1");
  w.google.shortLived(1000);
  await a.signIn();
  assert.match(await a.account.token(), /^id\.gPerson1/, "renewed by itself");
  w.google.setDown(true);
  assert.equal(await a.know(), "unreachable");
  assert.equal(a.account.lost, false, "out of reach is not lost");
  w.google.setDown(false);
  w.google.closeAccount("gPerson1");
  assert.equal(await a.know(), "unreachable");
  assert.equal(a.account.lost, true);
});

test("two people on one browser: each keeps a home of their own", () => {
  const s = memoryStorage();
  s.setItem("hamkke:meKnown", JSON.stringify({ who: "A", code: "x" }));
  assert.equal(spaceFor(s, "A"), "hamkke:");
  assert.equal(spaceFor(s, "B"), "hamkke:@B:");
  s.setItem("hamkke:@B:meKnown", JSON.stringify({ who: "B", code: "y" }));
  assert.equal(spaceNow(s), "hamkke:@B:");
  assert.equal(spaceFor(s, "B"), "hamkke:@B:");
  assert.equal(spaceFor(s, "C"), "hamkke:@C:");
  assert.equal(spaceFor(s, "A"), "hamkke:");
  assert.equal(spaceNow(s), "hamkke:");
  const other = memoryStorage();
  assert.equal(spaceFor(other, "B"), "hamkke:", "nobody's yet");
  assert.equal(spaceFor(other, "B", { apart: true }), "hamkke:@B:");
  other.setItem("hamkke:@B:meKnown", JSON.stringify({ who: "B", code: "y" }));
  assert.equal(spaceFor(other, "C"), "hamkke:", "what nobody has yet is still there for the one whose it is");
  assert.equal(spaceFor(other, "B"), "hamkke:@B:");
});

test("the build's two values, and nothing else, name Google", () => {
  assert.ok(googleFrom("AIzaSyA-1234567890abcdefghijklmnopqrstu 123-abc.apps.googleusercontent.com"));
  for (const bad of ["", "x", "http://evil.example:80", "AIza 1.apps.googleusercontent.com.evil"]) assert.equal(googleFrom(bad), null);
  assert.equal(backTo({ origin: "https://a.b", pathname: "/-/index.html" }), "https://a.b/-/");
});

test("a recording's file goes beside the rooms, whole, past a cut line, and is the same on another screen", async (t) => {
  const w = await world(t);
  const a = w.screen().transport, b = w.screen().transport;
  const data = "Ab+/".repeat(200000);
  const gone = a.files.put("me-abc.de~1", { type: "sealed", data });
  w.server.setDown(true);
  setTimeout(() => w.server.setDown(false), 300);
  await gone;
  assert.deepEqual(await b.files.get("me-abc.de~1"), { type: "sealed", data });
  assert.equal(await b.files.get("not-there"), null);
  await a.createRoom({ id: "abcdefghijk2", kind: "x", name: "" });
  assert.equal(JSON.stringify(await b.call("GET", "rooms/abcdefghijk2")).includes("Ab+/"), false);
  await assert.rejects(b.call("PUT", "files/me-abc%2Ede~1/parts/p0", "other"), "a whole file is never written over");
});

test("saved is said only when it is all truly there: a very large home read back, and each thing that is missing named", async (t) => {
  const { startMyPlace } = await import("../src/sync/me-place.js");
  const { reallyThere } = await import("../src/sync/really-there.js");
  const { roadOp } = await import("../src/core/my-sounds.js");
  const { placeOf } = await import("../src/core/me.js");
  const w = await world(t);
  const a = w.screen();
  const ids = Array.from({ length: 600 }, (_, i) => "r" + String(i).padStart(11, "a").replace(/[0189]/g, (c) => "ghij"["0189".indexOf(c)]));
  a.store.set("rooms", ids.map((id, i) => ({ id, kind: "daily-text", name: "우리 방 " + i, memberId: "m" + i, at: i + 1 })));
  a.store.set("profiles", Array.from({ length: 10 }, (_, i) => ({ id: "p" + i, name: "나" + i, face: "data:image/jpeg;base64," + "A".repeat(15000), at: 1 })));
  await a.signIn();
  assert.equal(await a.know(), "same");
  const mine = startMyPlace({ store: a.store, ready: Promise.resolve(a.transport), events: { emit() {} }, pollMs: 1e6 });
  t.after(() => mine.stop());
  for (let i = 0; i < 1000 && mine.status().kind !== "ok"; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(mine.status().kind, "ok");
  const look = (sounds = []) => reallyThere({ store: a.store, transport: a.transport, sounds });
  // The rooms are known in my place, but not one of them was made on the server yet.
  let got = await look();
  assert.equal(got.ok, false);
  assert.equal(got.missing.rooms.length, 600);
  assert.equal(got.missing.things.length, 0);
  for (let i = 0; i < ids.length; i += 50) await Promise.all(ids.slice(i, i + 50).map((id) => a.transport.createRoom({ id, kind: "daily-text", name: "" })));
  got = await look();
  assert.deepEqual(got, { ok: true, missing: { account: false, rooms: [], things: [], sounds: [] } });
  // A recording whose last piece never came, though its name is told.
  const sounds = [{ key: "take1", name: "흥얼거린 것" }];
  await mine.channel().append("sounds", [roadOp("take1", "")]);
  assert.deepEqual((await look(sounds)).missing.sounds, ["흥얼거린 것"]);
  await a.transport.files.put("take1", { type: "audio/adpcm", data: "QUJD".repeat(100000) });
  assert.equal((await look(sounds)).ok, true);
  // Something made here and not sent; something written in a room and still waiting.
  a.store.set("homeStars", [ids[3]]);
  assert.deepEqual((await look(sounds)).missing.things, ["star:" + ids[3]]);
  await mine.syncNow();
  a.store.set("outbox:" + ids[5], [["s:2027-01-01", [{}]]]);
  assert.deepEqual((await look(sounds)).missing.rooms, ["우리 방 5"]);
  a.store.set("outbox:" + ids[5], []);
  assert.equal((await look(sounds)).ok, true);
  w.server.setDown(true);
  await assert.rejects(look(sounds), "out of reach is not called saved");
});
