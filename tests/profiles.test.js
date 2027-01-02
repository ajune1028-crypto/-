import test from "node:test";
import assert from "node:assert/strict";
import { profiles, profileOf, mainProfile, setMainProfile, saveProfile, addProfile, removeProfile } from "../src/profiles.js";
import { thingsOf, putOn } from "../src/sync/me-place.js";
import { itemsNow, ledgerOf, mergeBundles, viewOf } from "../src/core/me.js";

const store = (first = {}) => {
  const m = new Map(Object.entries(first));
  return { get: (k, d) => (m.has(k) ? JSON.parse(m.get(k)) : d), set: (k, v) => m.set(k, JSON.stringify(v)), trySet(k, v) { m.set(k, JSON.stringify(v)); return true; } };
};
const PHOTO = "data:image/webp;base64,UklGRg==";

test("what I was before becomes the first profile; more can be made, changed, chosen for new rooms and taken away", () => {
  const s = store({ last: JSON.stringify({ name: "가람" }), settings: JSON.stringify({ face: PHOTO }) });
  assert.deepEqual(profiles(s).map(({ id, name, face, color }) => [id, name, face, color]), [["me", "가람", PHOTO, null]]);
  assert.equal(mainProfile(s).id, "me");
  const work = addProfile(s, { name: "작업실", color: 3 }, 1000);
  const quiet = addProfile(s, { name: "조용한 나", color: "#7a5cff" }, 2000);
  assert.deepEqual(profiles(s).map((p) => p.name), ["가람", "작업실", "조용한 나"]);
  assert.deepEqual([profileOf(s, work.id).color, profileOf(s, quiet.id).color], [3, "#7a5cff"]);
  saveProfile(s, "me", { name: "가람이", face: null });
  assert.deepEqual([profileOf(s, "me").name, profileOf(s, "me").face], ["가람이", null]);
  assert.equal(profileOf(s, work.id).name, "작업실", "the others stay");
  setMainProfile(s, work.id);
  assert.equal(mainProfile(s).name, "작업실");
  assert.ok(removeProfile(s, work.id));
  assert.equal(mainProfile(s).id, "me", "taken away, the first one stands in");
  assert.ok(removeProfile(s, "me"));
  assert.ok(!removeProfile(s, quiet.id), "the last one stays");
  assert.deepEqual(profiles(s).map((p) => p.name), ["조용한 나"]);
});

test("what is not a colour, a photo or a name is not kept", () => {
  const s = store();
  const p = addProfile(s, { name: "  아주아주아주아주아주아주아주아주긴이름입니다  ", face: "javascript:alert(1)", color: 99 });
  assert.equal(p.name.length, 20);
  assert.equal(p.face, null);
  assert.equal(p.color, null);
});

test("my profiles are the same on my other device, and one taken away there goes here", () => {
  const phone = store({ last: JSON.stringify({ name: "가람" }) });
  addProfile(phone, { name: "작업실", color: 2 }, 5);
  const pad = store();
  let mine = itemsNow(thingsOf(phone), {}, 10);
  putOn(pad, viewOf(mergeBundles([mine]).items), { keep: true });
  assert.deepEqual(profiles(pad).map((p) => [p.name, p.color]), [["가람", null], ["작업실", 2]]);
  // Taken away on the pad: the phone hears of it.
  const known = mergeBundles([mine]).items;
  removeProfile(pad, profiles(pad)[1].id);
  const theirs = itemsNow(thingsOf(pad), ledgerOf(known), 20);
  putOn(phone, viewOf(mergeBundles([mine, theirs]).items));
  assert.deepEqual(profiles(phone).map((p) => p.name), ["가람"]);
});
