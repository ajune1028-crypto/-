import test from "node:test";
import assert from "node:assert/strict";
import { goTogether, shareOf, runOn } from "../src/ui/pillar.js";

// The line between 일상 and 창작 drawn up or down takes both sides along (the owner, 2 January: "다 같이 한꺼번에 내려지는 그런 거, 그 내린 정도에 따라서").
test("both sides go as far as the finger, each to its own end; on the way back both come at once", () => {
  const two = [{ at: 0, most: 200 }, { at: 30, most: 1000 }];
  assert.equal(goTogether(two, 120), true);
  assert.deepEqual(two.map((p) => p.at), [120, 150], "as far as the finger went, both");
  goTogether(two, 400);
  assert.deepEqual(two.map((p) => p.at), [200, 550], "the shorter stands at its end, the other goes on");
  goTogether(two, -100);
  assert.deepEqual(two.map((p) => p.at), [100, 450], "back: both at once");
  goTogether(two, -5000);
  assert.deepEqual(two.map((p) => p.at), [0, 0], "drawn all the way down the whole house is at its top");
  assert.equal(goTogether(two, -10), false, "nothing further up");
  assert.equal(goTogether([{ at: 0, most: 0 }, { at: 0, most: 0 }], 50), false, "nothing to go");
});

test("how far down the house one is: by the longer side", () => {
  assert.equal(shareOf([{ at: 200, most: 200 }, { at: 250, most: 1000 }]), 0.25);
  assert.equal(shareOf([{ at: 0, most: 0 }, { at: 0, most: 0 }]), 0);
  assert.equal(shareOf([{ at: 200, most: 200 }, { at: 1000, most: 1000 }]), 1);
});

test("let go in flight it runs on, slower and slower, as far in many small steps as in one", () => {
  const whole = runOn(2, 100000);
  let [v, far] = [2, 0];
  for (let t = 0; t < 6000; t += 16) {
    const s = runOn(v, 16);
    assert.ok(s.d >= 0 && s.v < v);
    far += s.d;
    v = s.v;
  }
  assert.ok(Math.abs(far - whole.d) < 1 && whole.d > 600 && whole.d < 1200, `${far} ${whole.d}`);
  assert.ok(runOn(-2, 16).d < 0, "either way");
});
