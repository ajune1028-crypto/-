import test from "node:test";
import assert from "node:assert/strict";
import { saidPeople, nameSize, pictureSpot, emWidth, waveBars } from "../src/core/page-fit.js";

test("whoever is in a room is written on its card: faces, then names where they have room, then how many more", () => {
  // On a phone's card (8.7 rem of it) two names are said and the others counted; a narrow door has their faces only, and so
  // has a low card's leaf.
  assert.deepEqual(saidPeople(1, 8.7), { faces: 1, named: 1, more: 0 });
  assert.deepEqual(saidPeople(2, 8.7), { faces: 2, named: 2, more: 0 });
  assert.deepEqual(saidPeople(5, 8.7), { faces: 3, named: 2, more: 3 });
  assert.deepEqual(saidPeople(5, 20), { faces: 3, named: 4, more: 1 });
  assert.deepEqual(saidPeople(4, 4.6, false), { faces: 3, named: 0, more: 1 });
  assert.deepEqual(saidPeople(4, 3.6, false), { faces: 2, named: 0, more: 2 });
  assert.deepEqual(saidPeople(3, 3.9), { faces: 3, named: 0, more: 0 });
  assert.deepEqual(saidPeople(5, 3.9), { faces: 3, named: 0, more: 2 });
  assert.deepEqual(saidPeople(0, 9), { faces: 0, named: 0, more: 0 });
  // Wider, never fewer of them; nobody is lost.
  for (const names of [true, false]) for (let n = 1; n < 9; n++) for (let w = 2, had = 0; w < 24; w += 0.25) {
    const { faces, named, more } = saidPeople(n, w, names);
    assert.ok(faces + named >= had && (named || faces) + more === n, JSON.stringify([names, n, w, faces, named, more]));
    had = faces + named;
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

test("a name on a low card: as large as fits on one line, then two lines, never smaller than can be read at a glance", () => {
  assert.deepEqual(nameSize(1, 4), { size: 1.04, lines: 1 });
  assert.deepEqual(nameSize(4, 4), { size: 1, lines: 1 });
  assert.deepEqual(nameSize(9.6, 4), { size: 0.82, lines: 2 });
  for (let em = 0.5; em < 14; em += 0.25) for (let room = 2; room < 12; room += 0.5) {
    const { size, lines } = nameSize(em, room);
    assert.ok(size >= 0.78 && size <= 1.04 && (lines === 2 || em * size <= room + 1e-9), JSON.stringify([em, room, size, lines]));
  }
});
