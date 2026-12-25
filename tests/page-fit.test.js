import test from "node:test";
import assert from "node:assert/strict";
import { sitting, pictureSpot, emWidth, waveBars } from "../src/core/page-fit.js";

test("whoever is in a room sits on the corner of its page: as many as it has places for, the last place telling how many more", () => {
  // Two friends on a phone's card (its page about 9.4 rem wide): both; five: three of them and +2.
  assert.deepEqual(sitting(2, 9.4, 1.28), { shown: 2, more: 0 });
  assert.deepEqual(sitting(4, 9.4, 1.28), { shown: 4, more: 0 });
  assert.deepEqual(sitting(5, 9.4, 1.28), { shown: 3, more: 2 });
  assert.deepEqual(sitting(9, 20, 1.6, 6), { shown: 5, more: 4 });
  assert.deepEqual(sitting(6, 20, 1.6, 6), { shown: 6, more: 0 });
  // A narrow page: three places. One place: whoever was there last, and no number instead of a face.
  assert.deepEqual(sitting(7, 4.4, 1.18), { shown: 2, more: 5 });
  assert.deepEqual(sitting(3, 1.6, 1.18), { shown: 1, more: 0 });
  assert.deepEqual(sitting(0, 9), { shown: 0, more: 0 });
  // Wider, never fewer of them.
  for (let n = 1; n < 9; n++) for (let w = 2, had = 0; w < 24; w += 0.25) {
    const { shown, more } = sitting(n, w, 1.28, 6);
    assert.ok(shown >= had && shown + more <= n && (more === 0 || shown + more === n), JSON.stringify([n, w, shown, more]));
    had = shown;
  }
});

test("a drawing stands in the middle of its page and fills it, whatever the page's shape", () => {
  const inside = (box, w, h, pad) => {
    const s = pictureSpot(box, w, h, { pad });
    const k = s.width / 100;
    const at = [s.left + box[0] * k, s.top + box[1] * k, s.left + box[2] * k, s.top + box[3] * k];
    assert.ok(at[0] >= pad - 1e-6 && at[1] >= pad - 1e-6 && at[2] <= w - pad + 1e-6 && at[3] <= h - pad + 1e-6, JSON.stringify(at));
    assert.ok(Math.abs(at[0] + at[2] - w) < 1e-6 && Math.abs(at[1] + at[3] - h) < 1e-6, "in the middle");
    return { ...s, at };
  };
  const cat = [11, 4, 89, 56];
  const wide = inside(cat, 160, 90, 4);
  assert.ok(Math.abs(wide.at[3] - wide.at[1] - 82) < 1e-6, "from top to foot of a wide page");
  const tall = inside(cat, 62, 80, 3);
  assert.ok(Math.abs(tall.at[2] - tall.at[0] - 56) < 1e-6, "from side to side of a tall one");
  assert.ok(tall.width > 62, "larger than the whole picture shown there");
  // A small doodle is not blown up without end; nothing known of it: the whole picture.
  assert.equal(pictureSpot([48, 28, 52, 32], 100, 60).width, 200);
  assert.deepEqual(pictureSpot(null, 100, 90), { left: 0, top: 15, width: 100, height: 60 });
});

test("Korean words are taken as wide as they are", () => {
  assert.ok(emWidth("제주도") > 2.7 && emWidth("제주도") < 3);
  assert.ok(emWidth("abc") < emWidth("가나다"));
  assert.ok(emWidth("비행기 3일 오전 9시") < 9.2);
});

test("a wave is drawn with as many bars as it has room for, and a quiet one is seen as well as a loud one", () => {
  assert.deepEqual(waveBars("90", 4), [1, 1, 0, 0]);
  assert.equal(waveBars("0123456789", 5).length, 5);
  const few = waveBars("0090090900", 2);
  assert.ok(few.every((v) => v > 0.5), "a loud moment is not averaged away: " + few);
  assert.deepEqual(waveBars("1213", 4).map((v) => Math.round(v * 9)), waveBars("3639", 4).map((v) => Math.round(v * 9)));
  assert.deepEqual(waveBars("", 5), []);
  assert.ok(waveBars("000", 3).every((v) => v === 0));
});
