import test from "node:test";
import assert from "node:assert/strict";
import { voiceTop, voiceHeights, duneOf, fromDigits, secondsOn, dotsOn, markText, numberAt, lengthFits, saysLength, goIn } from "../src/core/voice-shape.js";

/** A take: sung for so long, still for so long, … (ms), 25 peaks a second. */
const take = (...parts) => Uint8Array.from(parts.flatMap(([ms, v]) => Array.from({ length: Math.round(ms / 40) }, (_, i) => Math.max(0, v - (i % 3) * 6))));
const song = take([800, 180], [600, 6], [1200, 210], [400, 8], [500, 120], [900, 4], [1600, 190]);
const ms = song.length * 40;
const at = (h, k) => h[Math.min(h.length - 1, Math.floor(k * h.length))];

test("one recording has one shape, however large its rectangle is", () => {
  const sung = [0.4, 2, 5.2].map((s) => (s * 1000) / ms);
  const still = [1.1, 3.95].map((s) => (s * 1000) / ms);
  for (const w of [60, 120, 300, 1200]) {
    const h = voiceHeights(song, 0, ms, w, { round: 2 });
    for (const k of sung) assert.ok(at(h, k) > 0.6, `sung at ${k} in ${w}px: ${at(h, k)}`);
    for (const k of still) assert.ok(at(h, k) < 0.35, `still at ${k} in ${w}px: ${at(h, k)}`);
  }
});

test("a part cut out of a recording stands as high as it did in it", () => {
  const whole = voiceHeights(song, 0, ms, 600, { round: 2 });
  const px = 600 / ms;
  const part = voiceHeights(song, 3200, 3700, Math.round(500 * px), { round: 2 }); // (its quieter phrase)
  const was = whole.slice(Math.round(3200 * px), Math.round(3700 * px));
  const mid = Math.floor(part.length / 2);
  assert.ok(Math.abs(part[mid] - was[mid]) < 0.06, `${part[mid]} beside ${was[mid]}`);
  assert.ok(part[mid] < 0.8, "a quiet part does not fill its glass");
});

test("drawn piece by piece it is the same as at once", () => {
  for (const far of [false, true]) {
    const all = duneOf(song, 0, ms, 900, { fine: 3, far });
    const made = [...duneOf(song, 0, ms, 900, { fine: 3, far, a: 0, z: 256 }), ...duneOf(song, 0, ms, 900, { fine: 3, far, a: 256, z: 512 }), ...duneOf(song, 0, ms, 900, { fine: 3, far, a: 512, z: 900 })];
    assert.equal(made.length, all.length);
    for (let i = 0; i < all.length; i++) assert.ok(Math.abs(all[i] - made[i]) < 1e-4, `${far ? "far" : "near"} ${i}: ${all[i]} ${made[i]}`);
  }
});

test("in a rest the sand lies low, before it and behind", () => {
  const near = duneOf(song, 0, ms, 300, {});
  const far = duneOf(song, 0, ms, 300, { far: true });
  for (const s of [1.1, 3.95]) for (const h of [near, far]) assert.ok(at(h, (s * 1000) / ms) < 0.3, `${s}s: ${at(h, (s * 1000) / ms)}`);
});

test("a murmur is not drawn as a shout, and silence not at all", () => {
  const soft = take([2000, 30]);
  assert.ok(Math.max(...voiceHeights(soft, 0, 2000, 200)) < 0.5);
  assert.ok(voiceTop(new Uint8Array(0), 0.1) > 0);
  assert.deepEqual([...voiceHeights(new Uint8Array(0), 0, 1000, 4)], [0, 0, 0, 0]);
});

test("the few digits home keeps are the same shape again", () => {
  const digits = "0099900550999";
  const h = voiceHeights(fromDigits(digits), 0, digits.length * 40, 130);
  assert.ok(at(h, 3.5 / 13) > 0.8 && at(h, 6 / 13) < 0.4 && at(h, 11.5 / 13) > 0.8);
});

test("the glass is marked off in seconds: every one where its number has room, else every fifth, never one on another, however long it is or far off; the last whole second is always one of them", () => {
  for (const sec of [0.7, 3.2, 4.6, 29.6, 75, 200, 1800]) {
    for (const px of [44, 90, 328, 1200, 11520]) {
      for (const font of [6.9, 9.6, 12.8]) {
        for (const edge of [0, 3, 14]) {
          const all = secondsOn(sec, px, font, edge);
          const at = all.map((s) => numberAt(s, sec, px, font, edge));
          const said = `${sec}s in ${px}px, ${edge} given up`;
          for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= (markText(all[i]).length + markText(all[i - 1]).length) * 0.32 * font + 4.99, `${said}: ${at[i] - at[i - 1]}px apart`);
          // Clear of what its walls take; each over its own second, but the last one where the wall is nearer than it is wide.
          at.forEach((x, k) => {
            const half = markText(all[k]).length * 0.32 * font;
            assert.ok(x - half >= edge - 0.01 && x + half <= px - edge + 0.01, `${said}: ${all[k]} at ${x}`);
            assert.ok(Math.abs(x - (all[k] * px) / sec) < 0.01 || (k === all.length - 1 && Math.abs(x + half - (px - edge)) < 0.01), `${said}: ${all[k]} stands over its second`);
          });
          const last = Math.floor(sec);
          if (last && px - 2 * edge >= markText(last).length * 0.64 * font) assert.ok(all.includes(last) && all.at(-1) < last + 1, `${said}: the last whole second`);
          // (The last one is no step of the rest: a small tick that would stand in its way is left out where they are drawn.)
          const every = [...dotsOn(sec, px, font, edge).map(([s]) => s), ...all.filter((s) => s !== last)].map((s) => (s * px) / sec).sort((a, b) => a - b);
          for (let i = 1; i < every.length; i++) assert.ok(every[i] - every[i - 1] >= 5 - 0.01, `${said}: dots ${every[i] - every[i - 1]}px apart`);
          assert.ok(every.every((x) => x >= edge - 0.01 && x <= px - edge + 0.01), said);
        }
      }
    }
  }
  assert.deepEqual(secondsOn(4.6, 328).map(markText), ["1", "2", "3", "4"]);
  assert.deepEqual(secondsOn(14.5, 220).map(markText).at(-1), "14");
  assert.deepEqual(secondsOn(200, 328).map(markText), ["30", "1:00", "1:30", "2:00", "2:30", "3:20"], "3:00 gives way to 3:20 at the end");
  assert.deepEqual(dotsOn(2.2, 220).filter(([, half]) => half).map(([s]) => Math.round(s * 10) / 10), [0.5, 1.5], "a little taller half way");
  assert.deepEqual([secondsOn(0, 300), dotsOn(0, 300)], [[], []]);
  // The owner, 1 January, of a small one that said 2 · 4 · 6: "저거 큰거에는 1이 안뜨는 버그".
  assert.deepEqual(secondsOn(7.6, 118, 6.9).map(markText), ["1", "2", "3", "4", "5", "6", "7"]);
  for (const sec of [3, 7.6, 13.8, 40]) for (const px of [60, 90, 130, 220, 400]) for (const font of [6.9, 9.6]) assert.ok([undefined, 0.5, 1, 5, 10, 15, 30].includes(secondsOn(sec, px, font)[0]), `${sec}s in ${px}px begins with ${secondsOn(sec, px, font)[0]}`);
  assert.deepEqual(secondsOn(15.6, 84, 6.9), [5, 10, 15]);
  assert.deepEqual(secondsOn(4.6, 30, 6.9), [4], "where there is room for one it is the last");
  assert.deepEqual([secondsOn(0.7, 300), secondsOn(4.6, 3, 6.9)], [[0.5], []]);
});

// The owner, 2 January, of a card of 2.4 s that said "2초" at its right wall: "내가 무슨 아래에 무슨 초까지 나타내니. 그리고 2초는 딱 2초가 아니고… 2가 어디에 2가 붙은 건지도 1도 모르겠고".
test("2 stands where the second second is, as 1 does; and in a glass too small for that how long it is has room by itself, or nothing is said", () => {
  assert.deepEqual(secondsOn(2.4, 138, 8, 3.5), [1, 2]);
  assert.ok(Math.abs(numberAt(2, 2.4, 138, 8, 3.5) - 115) < 0.01 && Math.abs(numberAt(1, 2.4, 138, 8, 3.5) - 57.5) < 0.01);
  // (14.02 s: its last second is at the wall itself, and its number as near to that as it can stand.)
  assert.ok(Math.abs(numberAt(14, 14.02, 300, 8, 3) - (297 - 0.64 * 8)) < 0.01);
  assert.equal(lengthFits(2.4, 44, 6.9, 3), true);
  assert.equal(lengthFits(14.5, 20, 9.6), false);
});

// The owner, 1 January: "뭐가 제일 높은건지 모르겠어서". Smoothed alone, the second loudest of a song (83 % of the loudest) stood at 92 % of it.
test("the loudest moment stands highest, and what is less loud lower by as much, as round as the hills are", () => {
  const bytes = new Uint8Array(200).fill(30);
  for (const [at, loud] of [[30, 200], [70, 166], [71, 160], [110, 120], [150, 166]]) for (let d = -1; d <= 1; d++) bytes[at + d] = Math.max(bytes[at + d], loud - Math.abs(d) * 20);
  const H = duneOf(bytes, 0, 8000, 1200, { h: 62, fine: 3 });
  const top = (peak) => Math.max(...H.slice((peak - 4) * 6, (peak + 5) * 6));
  assert.ok(top(30) > 0.98, "the loudest fills its glass: " + top(30));
  for (const [peak, loud] of [[70, 166], [110, 120], [150, 166]]) assert.ok(Math.abs(top(peak) - (loud / 200) ** 1.25) < 0.05, `${loud} of 200 stands at ${top(peak)}`);
  // Where several peaks are one column (far off) nothing is moved aside.
  const far = duneOf(bytes, 0, 8000, 100, { h: 22, fine: 1 });
  assert.equal(far.length, 100);
  assert.ok(Math.abs(far.indexOf(Math.max(...far)) - 15) <= 1);
});

// The owner (2 January, of home's small rooms): "저런 길이에서도 약간 초는 나오게 하고 저거 엄청 짧은 길이에선 초 안 나오는 게 하는 선택은 좋았는데… 1.3배 정도 커지면 같이 초도 나오게끔".
test("how long it is stands on a small recording too; on a very short one not, until it is about 1.3 times as long", () => {
  const on = (w, h, sec) => saysLength(w, h, sec, goIn(w, h), 6.9);
  assert.equal(on(146, 19.5, 7.3), true);
  assert.equal(on(48, 16.5, 14.5), true, "one that fills a one-square room");
  assert.equal(on(47.5, 18, 14.5), true);
  assert.equal(on(26, 19.5, 1.9), false, "the very short one");
  assert.equal(on(26 * 1.15, 19.5, 1.9), false);
  assert.equal(on(28.7, 26, 1.9), false, "…nor because its lane is a high one");
  assert.equal(on(26 * 1.3, 19.5, 1.9), true, "1.3 times as long");
  assert.equal(on(26 * 1.3, 19.5 * 1.3, 1.9), true, "1.3 times as large");
  assert.equal(on(48, 16.5, 0), false, "its length is not known");
  // Whatever said it before still does.
  for (let w = 20; w < 200; w += 3) for (const h of [16.5, 19.5, 25]) for (const sec of [0.6, 7.3, 14.5, 75]) {
    const go = goIn(w, h);
    if (lengthFits(sec, w - (go.size && go.at + go.size), 6.9, 3)) assert.ok(saysLength(w, h, sec, go, 6.9), [w, h, sec].join());
  }
});
