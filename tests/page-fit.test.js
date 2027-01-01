import test from "node:test";
import assert from "node:assert/strict";
import { saidPeople, facesWide, daySize, nameSize, pictureSpot, emWidth, waveBars, duneHeights } from "../src/core/page-fit.js";

test("whoever is in a room is written on its card: faces, then names where they have room, then how many more", () => {
  const names = [1.3, 3.1, 4.9, 6.7]; // "가람", "가람 · 나래", …
  // On a phone's card (8.7 rem of it) two names are said and the others counted; a low card's last line has faces only.
  assert.deepEqual(saidPeople(1, 8.7, names), { faces: 1, named: 1, more: 0 });
  assert.deepEqual(saidPeople(2, 8.7, names), { faces: 2, named: 2, more: 0 });
  assert.deepEqual(saidPeople(5, 8.7, names), { faces: 3, named: 2, more: 3 });
  assert.deepEqual(saidPeople(5, 20, names), { faces: 3, named: 4, more: 1 });
  assert.deepEqual(saidPeople(3, 3.9, names), { faces: 3, named: 0, more: 0 });
  assert.deepEqual(saidPeople(5, 3.9, names), { faces: 3, named: 0, more: 2 });
  // With a house beside them: two faces and how many more, never a face under the house.
  assert.deepEqual(saidPeople(5, 3, names), { faces: 2, named: 0, more: 3 });
  assert.deepEqual(saidPeople(3, 2.7, names), { faces: 3, named: 0, more: 0 });
  // On the narrowest cards beside a house: no face with its count cut off, but how many there are in a face's place; or nothing.
  assert.deepEqual(saidPeople(4, 1.6), { faces: 0, named: 0, more: 4 });
  assert.deepEqual(saidPeople(1, 1.2), { faces: 1, named: 0, more: 0 });
  assert.deepEqual(saidPeople(2, 1.9), { faces: 2, named: 0, more: 0 });
  assert.deepEqual(saidPeople(2, 1.7), { faces: 0, named: 0, more: 2 });
  assert.deepEqual(saidPeople(4, 0.9), { faces: 0, named: 0, more: 0 });
  // Long names: as many as are whole.
  assert.deepEqual(saidPeople(2, 8.7, [4.2, 9.5]), { faces: 2, named: 0, more: 0 });
  assert.deepEqual(saidPeople(0, 9), { faces: 0, named: 0, more: 0 });
  // Wider, never fewer of them; nobody is lost; what is said fits.
  for (const said of [names, []]) for (let n = 1; n < 9; n++) for (let w = 1.1, had = 0; w < 24; w += 0.25) {
    const { faces, named, more } = saidPeople(n, w, said);
    assert.ok(faces + named >= had && (named || faces) + more === n, JSON.stringify([n, w, faces, named, more]));
    assert.ok((faces ? facesWide(faces) + (more ? 1 : 0) : facesWide(1)) + (named ? 0.36 + said[named - 1] : 0) <= w + 1e-9, JSON.stringify([n, w, faces, named, more]));
    had = faces + named;
  }
});

test("a day fits its card's width: as large as the line lets it be, in figures only where it would be too small, never cut", () => {
  const [day, year] = [5.6, 2.8]; // "12월 20일 일" and "2026년 " before it
  // A wide card: as large as days are, and the line has room to run at its sides.
  assert.deepEqual(daySize(day, year, 9.5), { size: 0.82, two: false, lines: true });
  // Narrower, all of it on its line, a little smaller; no stub of a line stands beside it.
  const narrow = daySize(day, year, 6.4);
  assert.ok(!narrow.two && !narrow.lines && narrow.size > 0.74 && narrow.size < 0.77, JSON.stringify(narrow));
  // Too narrow for that to be read: the year goes over it, and the day is as large as its line lets it be. Nothing is left out.
  const cell = daySize(day, year, 4.1);
  assert.ok(cell.two && !cell.lines && cell.size > 0.72 && cell.size < 0.74, JSON.stringify(cell));
  // (On a low card there is no second line for it: it only gets smaller.)
  assert.deepEqual(daySize(day, year, 5, { most: 0.78, two: false }), { size: 0.595, two: false, lines: false });
  // A low card's lines end at the right: one long line, or none.
  assert.equal(daySize(4.9, 0, 6, { most: 0.78, sides: 1, line: 1.5 }).lines, true);
  assert.equal(daySize(4.9, 0, 5, { most: 0.78, sides: 1, line: 1.5 }).lines, false);
  assert.deepEqual(daySize(1.9, 0, 1.2), { size: 0.631, two: false, lines: false });
  for (let d = 1; d < 8; d += 0.3) for (const y of [0, d * 0.5]) for (let room = 1; room < 14; room += 0.2) {
    const r = daySize(d, y, room);
    assert.ok((r.two ? d : d + y) * r.size <= room + 1e-9 && r.size <= 0.82 && !(r.two && !y), JSON.stringify([d, y, room, r]));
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
  assert.deepEqual(nameSize(9.6, 4), { size: 0.8, lines: 2 });
  for (let em = 0.5; em < 14; em += 0.25) for (let room = 2; room < 12; room += 0.5) {
    const { size, lines } = nameSize(em, room);
    assert.ok(size >= 0.74 && size <= 1.04 && (lines === 2 || em * size <= room + 1e-9), JSON.stringify([em, room, size, lines]));
  }
});

test("the day stands in the very middle: both its ends take as much; narrow, they stand over it", async () => {
  const { dayMiddle } = await import("../src/core/page-fit.js");
  assert.deepEqual(dayMiddle(4.4, 1.3, 9.5), { size: 0.82, two: false, lines: true });
  const cell = dayMiddle(4.4, 1.3, 4.6);
  assert.equal(cell.two, true);
  assert.equal(cell.size, 0.82);
  assert.equal(dayMiddle(1.9, 0, 6).two, false);
  for (const room of [2.4, 3, 4, 5, 6, 8, 12]) { const r = dayMiddle(4.4, 1.3, room); assert.ok(r.size * (r.two ? 4.4 : 4.4 + 3.2) <= room + 0.01); }
});

// The owner (1 January, of four ways laid side by side): "이거 2번에다가 4번에 추가하는거 그것도 추가하는식으로 가자… 잘 계산해서", and of the first hills:
// "진짜 생모래… 약간 그라데이션인데 모래 같은": how high a voice lies in its glass.
test("a voice as dunes of sand: high where it is loud, a thin layer where nobody sings, round everywhere, low about the ▶ it comes out of", () => {
  const w = 180;
  const high = duneHeights("0000999900001111", w);
  assert.equal(high.length, w);
  assert.ok([...high].every((v) => v >= 0 && v <= 1));
  const at = (x) => high[Math.round(x * (w - 1))];
  assert.ok(at(0.37) > 0.8 && at(0.05) < 0.1 && at(0.62) < 0.12, [at(0.05), at(0.37), at(0.62)].join());
  assert.ok(at(0.95) > 0 && at(0.95) < 0.3, "what is sung softly lies low");
  // No step anywhere: it is sand.
  for (let x = 1; x < w; x++) assert.ok(Math.abs(high[x] - high[x - 1]) < 0.09, "round at " + x);
  // Loud from its first moment on: still low about the ▶, and full soon after it.
  const led = duneHeights("9999999999999999", w, { lead: 20 });
  assert.ok(led[6] < 0.2 && led[40] > 0.9, [led[6], led[40]].join());
  // The dune behind: never nothing, longer and softer than the one before it.
  const far = duneHeights("0000999900001111", w, { far: true });
  const steepest = (v) => Math.max(...[...v].slice(1).map((y, i) => Math.abs(y - v[i])));
  assert.ok(Math.min(...far) >= 0.1 && steepest(far) < steepest(high) * 0.8, [Math.min(...far), steepest(far), steepest(high)].join());
  // The same voice drawn three times as sharp is the same dunes.
  const sharp = duneHeights("0000999900001111", w * 3, { px: 3 });
  for (let x = 0; x < w; x += 9) assert.ok(Math.abs(sharp[x * 3 + 1] - high[x]) < 0.03, "at " + x);
  assert.ok([...duneHeights("", w)].every((v) => v === 0));
});
