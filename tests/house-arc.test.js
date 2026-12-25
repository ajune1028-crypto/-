import test from "node:test";
import assert from "node:assert/strict";
import { planet, slotAngle, snapTurn, spotAt, seen, shownAt } from "../src/ui/house-arc-geometry.js";

// The owner (21 November, again): the houses stand on a small planet rising from the bottom of the
// screen, a third of a big circle; house 1 in the middle first, the next ones to its right, + right
// beside house 1; the planet turns left and right; from five houses on they are a little smaller so
// more are seen, and a little smaller again as they grow; on a big screen still a third of a circle,
// not stretched to the screen's sides.

const REM = 16;
const opts = { house: 2.7 * REM, gap: 0.7 * REM, low: 2.6 * REM };

// (25 December, a photo of the third house lying on its side: "이것도 매우 이상한 거 알지? 디자인이 설계가".)
test("planet: a third of a circle wider than the screen, a gentle hill: the ground under no house seen slopes more than 32 degrees", () => {
  const g = planet(390, 844, 4, opts);
  assert.ok(g.cap / (2 * g.r) > 0.27 && g.cap / (2 * g.r) < 0.34, "about a third shows: " + g.cap / (2 * g.r));
  assert.ok(g.r > 195 && g.cy - Math.sqrt(g.r ** 2 - 195 ** 2) < 844 - 40, "it comes in from the sides, above the bottom corners");
  for (const n of [1, 4, 9, 30]) {
    const p = planet(390, 844, n, opts);
    for (let k = 0; k <= n; k++) {
      const a = slotAngle(p, k, p.start);
      if (shownAt(p, a) > 0) assert.ok((Math.abs(a) * 180) / Math.PI <= 32, `${n}: slot ${k} leans ${((a * 180) / Math.PI).toFixed(0)} degrees`);
    }
  }
  assert.equal(g.cx, 195);
  assert.ok(Math.abs(g.cy - (844 + g.r - g.cap)) < 1e-6);
});

test("planet: house 1 in the middle first, the next ones to its right, + right beside house 1 on its left", () => {
  const g = planet(390, 844, 4, opts);
  assert.equal(slotAngle(g, 1, g.start), 0, "house 1 at the top");
  assert.ok(Math.abs(slotAngle(g, 0, g.start) + g.step) < 1e-9, "+ one step to the left of house 1");
  for (let k = 2; k <= 4; k++) assert.ok(Math.abs(slotAngle(g, k, g.start) - (k - 1) * g.step) < 1e-9, "house " + k + " to the right");
  const top = spotAt(g, 0);
  assert.ok(Math.abs(top.x - 195) < 1e-6 && Math.abs(top.y - (844 - g.cap)) < 1e-6, "the top of the planet");
  // On a phone +, house 1 and the two after it are seen at the start; the rest come as it turns.
  for (let k = 0; k <= 3; k++) assert.ok(Math.abs(slotAngle(g, k, g.start)) <= g.reach + 1e-9, "slot " + k + " is seen");
  // No house yet: + in the middle.
  const none = planet(390, 844, 0, opts);
  assert.equal(slotAngle(none, 0, none.start), 0);
});

test("planet: it turns from + in the middle to the last house in the middle, and settles on a house", () => {
  const g = planet(390, 844, 9, opts);
  assert.equal(slotAngle(g, 0, g.min), 0, "+ in the middle");
  assert.ok(Math.abs(slotAngle(g, 9, g.max)) < 1e-9, "the last house in the middle");
  const near = snapTurn(g, 2.4 * g.step);
  assert.ok(Math.abs(near - 2 * g.step) < 1e-9, "settles where a house is in the middle: " + near);
});

// The owner (21 and 27 November, 28 November: "행성 스크롤도 내가 할 수 없어요"): a finger turns the planet.
// With few houses it hardly turned (its turn was held between + and the last house, past them a rubber
// band), so it turns on and on now, as a globe or a clock's wheel: the houses go round behind it and come
// back up on the other side.
test("planet: turns without end; a house that goes off one side comes back up on the other, never seen jumping", () => {
  for (const n of [0, 1, 2, 3, 9, 40]) {
    const g = planet(390, 844, n, opts);
    assert.ok(g.period >= (n + 1) * g.step - 1e-9, `${n}: every house has its own place round it`);
    // Turned once round, everything stands where it stood.
    for (let s = 0; s <= n; s++) {
      assert.ok(Math.abs(slotAngle(g, s, g.start + g.period) - slotAngle(g, s, g.start)) < 1e-9, `${n}: slot ${s} after a whole turn`);
      assert.ok(Math.abs(slotAngle(g, s, g.start - 3 * g.period) - slotAngle(g, s, g.start)) < 1e-9, `${n}: slot ${s} after turns back`);
    }
    // A finger carries the planet to the right a little at a time: the last house leaves on the right
    // and comes back in on the left; where it jumps round, it is out of sight (faded past the rim).
    const fade = g.reach + g.step * 0.45;
    let was = slotAngle(g, n, g.start);
    let cameBack = false;
    for (let i = 1; i <= 400; i++) {
      const a = slotAngle(g, n, g.start - (g.period * i) / 400);
      if (a < was - g.step) {
        cameBack = true;
        assert.ok(Math.abs(was) > fade && Math.abs(a) > fade, `${n}: it went round out of sight (${was} → ${a})`);
      }
      assert.ok(a >= -g.period / 2 - 1e-9 && a < g.period / 2 + 1e-9, `${n}: the angle stays within a turn`);
      was = a;
    }
    assert.ok(cameBack, `${n}: the last house came back round`);
  }
});

// Round the back of the planet lies bare ground as wide as half of what is seen: + still stands at the very
// side of house 1 when the planet comes up (the owner, 21 November: "플러스 버튼은 맨 옆에 1번 방 옆에"), the last
// houses never show up on its other side, and with the last house in the middle nothing stands right of it.
test("planet: its back is bare ground: at the start nothing is seen left of +, with the last house in the middle nothing right of it", () => {
  for (const n of [1, 3, 5, 9, 40]) {
    for (const [w, hgt] of [[390, 844], [360, 640], [1180, 820]]) {
      const g = planet(w, hgt, n, opts);
      const seenAt = (turn) => Array.from({ length: n + 1 }, (_, s) => [s, slotAngle(g, s, turn)]).filter(([, a]) => Math.abs(a) <= g.reach + 0.45 * g.step);
      for (const [s, a] of seenAt(g.start)) assert.ok(s === 0 ? Math.abs(a + g.step) < 1e-9 : a >= -1e-9, `${w}×${hgt}, ${n}: at the start slot ${s} stands at ${a}`);
      for (const [s, a] of seenAt(g.max)) assert.ok(a <= 1e-9, `${w}×${hgt}, ${n}: with the last house in the middle slot ${s} stands at ${a}`);
    }
  }
});

test("planet: at rest a house shows whole or not at all (no ghost of one at the side), and it goes out of sight before it goes round", () => {
  for (const n of [1, 2, 5, 9, 24]) {
    for (const [w, hgt] of [[390, 844], [360, 640], [1180, 820]]) {
      const g = planet(w, hgt, n, opts);
      for (let mid = 0; mid <= n; mid++) {
        const turn = (mid - 1) * g.step;
        for (let k = 0; k <= n; k++) assert.ok([0, 1].includes(shownAt(g, slotAngle(g, k, turn))), `${w}×${hgt}, ${n}: slot ${k} with ${mid} in the middle`);
      }
      assert.ok(g.edge + 0.18 * g.step < g.period / 2, "gone before the back");
    }
  }
});

test("planet: never two houses on one spot, whatever the turn", () => {
  for (const n of [1, 2, 5, 12, 40]) {
    const g = planet(390, 844, n, opts);
    for (let i = 0; i < 120; i++) {
      const turn = g.start + (i / 120) * 2.5 * g.period - 0.7 * g.period;
      const angles = Array.from({ length: n + 1 }, (_, s) => slotAngle(g, s, turn)).sort((a, b) => a - b);
      for (let k = 1; k < angles.length; k++) assert.ok(angles[k] - angles[k - 1] >= g.step - 1e-9, `${n} at ${turn}: two slots too close`);
    }
  }
});

test("planet: let go anywhere, it settles with a house or + in the middle, the nearest either way, across the back too", () => {
  for (const n of [0, 1, 2, 3, 9, 30]) {
    const g = planet(390, 844, n, opts);
    // The widest stretch between two neighbours (the back of the planet when there are few houses).
    const widest = Math.max(g.step, g.period - n * g.step);
    for (let i = 0; i <= 200; i++) {
      const turn = g.start - 2 * g.period + (i / 200) * 4 * g.period;
      const rest = snapTurn(g, turn);
      const middle = Array.from({ length: n + 1 }, (_, s) => Math.abs(slotAngle(g, s, rest)));
      assert.ok(Math.min(...middle) < 1e-9, `${n}: a house or + in the middle at ${rest}`);
      assert.ok(Math.abs(rest - turn) <= widest / 2 + 1e-9, `${n}: the nearest one, not one further on (${turn} → ${rest})`);
    }
    // Past the last house comes + again.
    if (n) {
      const next = g.max + (g.period - n * g.step);
      assert.ok(Math.abs(slotAngle(g, 0, next)) < 1e-9, `${n}: + comes after the last house`);
      assert.ok(Math.abs(snapTurn(g, next + 0.2 * g.step) - next) < 1e-9);
    }
  }
});

test("planet: from five houses a little smaller so more are seen, smaller again as they grow, never tiny", () => {
  const four = planet(390, 844, 4, opts);
  const five = planet(390, 844, 5, opts);
  const many = planet(390, 844, 24, opts);
  assert.equal(four.scale, 1);
  assert.ok(five.scale < 1 && five.scale >= 0.8, "smaller at five: " + five.scale);
  assert.ok(many.scale < five.scale && many.scale >= 0.62, "smaller again with many: " + many.scale);
  assert.ok(seen(five) > seen(four), "more houses are seen: " + [seen(four), seen(five)]);
});

test("planet: a house seen stands whole on the screen, leaning out with the ground, its foot above the bottom", () => {
  for (const [w, h] of [[390, 844], [360, 640], [844, 390], [1180, 820], [820, 1180]]) {
    for (const n of [3, 6, 14]) {
      const g = planet(w, h, n, opts);
      const size = opts.house * g.scale;
      for (const a of [-g.reach, 0, g.reach]) {
        const p = spotAt(g, a);
        // The house's far top corner, leaning out at angle a.
        const far = p.x + Math.sign(a || 1) * (size * Math.sin(Math.abs(a)) + (size / 2) * Math.cos(a));
        assert.ok(far >= 0 && far <= w, `${w}×${h}, ${n}: whole on the screen at ${a}: ${far}`);
        assert.ok(p.y <= h - opts.low + 1e-6, `${w}×${h}: its foot above the bottom at ${a}: ${p.y}`);
      }
    }
  }
});

test("planet: on a big screen still a third of a circle, not stretched to the sides, and more houses are seen", () => {
  const pad = planet(1180, 820, 6, opts);
  const phone = planet(390, 844, 6, opts);
  assert.ok(pad.cap / (2 * pad.r) > 0.27 && pad.cap / (2 * pad.r) < 0.34, "about a third: " + pad.cap / (2 * pad.r));
  assert.ok(2 * Math.sqrt(pad.r ** 2 - (pad.r - pad.cap) ** 2) < 1180 - 100, "not edge to edge");
  assert.ok(pad.cap <= 0.36 * 820 + 1e-6, "low enough to leave the rooms in view: " + pad.cap);
  assert.ok(seen(pad) > seen(phone), "a wider planet shows more houses: " + [seen(phone), seen(pad)]);
});

// The owner (25 December): "그 행성에 집 배치랑 이름이 이상하게 안 맞는": the lines of the ground, one a step apart, drifted off
// the houses the further round they went.
test("planet: once round is a whole number of steps, so a line at every step stands under every house's middle at any turn", () => {
  for (const [w, hgt] of [[360, 640], [384, 735], [820, 1180], [1180, 820]]) {
    for (const n of [0, 1, 3, 4, 5, 9, 14, 25]) {
      const g = planet(w, hgt, n, opts);
      const steps = g.period / g.step;
      assert.ok(Math.abs(steps - Math.round(steps)) < 1e-6, `${w}x${hgt}, ${n}: ${steps} steps round`);
      assert.ok(steps >= n + 1, "a place of its own for every house and +");
    }
  }
});
