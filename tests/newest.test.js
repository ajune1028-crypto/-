// The app kept open on the phone turns into the newest by itself (src/core/newest.js).
import test from "node:test";
import assert from "node:assert/strict";
import { newest } from "../src/core/newest.js";

const made = (over = {}) => {
  const seen = { asked: 0, turned: 0 };
  const kept = new Map();
  const it = newest({
    built: "aaa", ask: async () => (seen.asked++, "bbb"), quiet: () => true, turn: () => seen.turned++,
    kept: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }, ...over,
  });
  return { seen, it, kept };
};

test("looked at again and a newer one is there: it turns into that one, once", async () => {
  const { seen, it } = made();
  await it.look();
  assert.equal(seen.turned, 1);
  await it.look();
  assert.equal(seen.turned, 1, "should the newer one not come after all, it is not tried over and over");
});

test("the same one there, or no answer, or an odd one: nothing happens", async () => {
  for (const ask of [async () => "aaa", async () => { throw new Error("offline"); }, async () => "<!doctype html>"]) {
    const { seen, it } = made({ ask });
    await it.look();
    assert.equal(seen.turned, 0);
  }
});

test("in the middle of something it waits, and turns when that is over, without asking again", async () => {
  let busy = true;
  const { seen, it } = made({ quiet: () => !busy });
  await it.look();
  assert.equal(seen.turned, 0);
  busy = false;
  await it.look();
  assert.deepEqual(seen, { asked: 1, turned: 1 });
});

test("a page that does not know which one it is never asks", async () => {
  const { seen, it } = made({ built: "" });
  await it.look();
  assert.equal(seen.asked, 0);
});
