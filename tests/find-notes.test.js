import test from "node:test";
import assert from "node:assert/strict";
import { NoteFinder, findingWords } from "../src/ui/find-notes.js";

const notes = [{ t: 0, d: 0.5, p: 60, v: 1 }];
function finder({ list, here = {}, results = {}, ...more }) {
  const log = [];
  const f = new NoteFinder({
    todo: () => list, sound: async (key) => (log.push("sound " + key), here[key] ? { samples: new Float32Array(4), rate: 1 } : null),
    analyze: async (samples, rate, { onProgress }) => { onProgress(0.5); const r = results[log.at(-1).slice(6)] || { notes }; log.push("read"); return r; },
    found: (id, r) => { log.push("found " + id + " " + r.notes.length); const i = list.findIndex((x) => x.id === id); if (i >= 0) list.splice(i, 1); }, ...more,
  });
  return { f, log };
}

test("one after another, the one at the front first, and a recording standing twice is read once", async () => {
  const list = [{ id: "s2", key: "b" }, { id: "s1", key: "a" }, { id: "s3", key: "b" }];
  const { f, log } = finder({ list, here: { a: 1, b: 1 } });
  await f.look();
  assert.deepEqual(log, ["sound b", "read", "found s2 1", "found s3 1", "sound a", "read", "found s1 1"]);
});

test("one that is not here is left until something new is known of it", async () => {
  const list = [{ id: "s1", key: "a" }];
  const here = {};
  let sign = "no";
  const { f, log } = finder({ list, here, sign: () => sign });
  await f.look();
  await f.look();
  assert.deepEqual(log, ["sound a"], "asked for once");
  here.a = 1;
  sign = "in the room";
  await f.look();
  assert.deepEqual(log.slice(1), ["sound a", "read", "found s1 1"]);
});

test("a recording without notes says so and is not read again; the words say how far it is", async () => {
  const list = [{ id: "s1", key: "a" }];
  const said = [];
  let f;
  ({ f } = finder({ list, here: { a: 1 }, results: { a: { notes: [] } }, changed: () => said.push(findingWords(f.state("a"))) }));
  await f.look();
  await f.look();
  assert.deepEqual(said, ["음을 찾는 중 0%", "음을 찾는 중 50%", "음을 찾지 못했어요"]);
  assert.equal(f.state("b"), null);
  assert.equal(findingWords(null), "");
});

test("what was given its notes is not read again even when its part of them is empty (no endless round)", async () => {
  const list = [{ id: "c1", key: "a" }];
  let gave = 0;
  const { f, log } = finder({ list, here: { a: 1 }, found: () => { gave++; } });
  await f.look();
  await f.look();
  assert.equal(gave, 1);
  assert.equal(log.filter((x) => x === "read").length, 1);
});

test("asked for by name (박자), they are found whatever the piano's setting", async () => {
  const got = [];
  const f = new NoteFinder({ todo: () => [], sound: async () => ({ samples: new Float32Array(1), rate: 1 }), analyze: async () => ({ notes }), found: (id) => got.push(id) });
  await f.need([{ id: "s1", key: "a" }, { id: "s2", key: "b" }]);
  assert.deepEqual(got, ["s1", "s2"]);
});
