import test from "node:test";
import assert from "node:assert/strict";
import { voiceTop, voiceHeights, duneOf, fromDigits, secondsOn, dotsOn, markText, endText, endFits } from "../src/core/voice-shape.js";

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

test("the glass is marked off in seconds: every one where its number has room, else every fifth, never one on another, however long it is or far off; at its end how long it is, always", () => {
  for (const sec of [0.7, 3.2, 4.6, 29.6, 75, 200, 1800]) {
    for (const px of [44, 90, 328, 1200, 11520]) {
      for (const font of [6.9, 9.6, 12.8]) {
        for (const edge of [0, 3, 14]) {
          const all = secondsOn(sec, px, font, edge);
          const at = all.map((s) => (s * px) / sec);
          const said = `${sec}s in ${px}px, ${edge} given up`;
          for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= markText(all[i]).length * 0.64 * font + 4.99, `${said}: ${at[i] - at[i - 1]}px apart`);
          // Clear of what its walls take, and of how long it is, at its end.
          const end = endFits(sec, px, font, edge) ? endText(sec).length * 0.64 * font + 5 : 0;
          at.forEach((x, k) => { const half = markText(all[k]).length * 0.32 * font; assert.ok(x - half >= edge - 0.01 && x + half <= px - edge - end + 0.01, `${said}: ${all[k]} at ${x}`); });
          assert.ok(!all.some((s) => s >= 1 && markText(s) === endText(sec).replace("초", "")), `${said}: its length is said once`);
          const every = [...dotsOn(sec, px, font, edge).map(([s]) => (s * px) / sec), ...at].sort((a, b) => a - b);
          for (let i = 1; i < every.length; i++) assert.ok(every[i] - every[i - 1] >= 5 - 0.01, `${said}: dots ${every[i] - every[i - 1]}px apart`);
          assert.ok(every.every((x) => x >= edge - 0.01 && x <= px - edge + 0.01), said);
        }
      }
      if (px >= 90) assert.ok(endFits(sec, px), `${sec}s in ${px}px does not say how long it is`);
    }
  }
  assert.deepEqual(secondsOn(4.6, 328).map(markText), ["1", "2", "3"]);
  assert.deepEqual(secondsOn(200, 328).map(markText), ["30", "1:00", "1:30", "2:00", "2:30"], "3:00 gives way to 3:20 at the end");
  assert.deepEqual(dotsOn(2.2, 220).filter(([, half]) => half).map(([s]) => Math.round(s * 10) / 10), [0.5, 1.5], "a little taller half way");
  assert.deepEqual([secondsOn(0, 300), dotsOn(0, 300)], [[], []]);
  // The owner, 1 January, of a small one that said 2 · 4 · 6: "저거 큰거에는 1이 안뜨는 버그".
  assert.deepEqual(secondsOn(7.6, 118, 6.9).map(markText), ["1", "2", "3", "4", "5", "6"]);
  for (const sec of [3, 7.6, 13.8, 40]) for (const px of [60, 90, 130, 220, 400]) for (const font of [6.9, 9.6]) assert.ok([undefined, 0.5, 1, 5, 10, 15, 30].includes(secondsOn(sec, px, font)[0]), `${sec}s in ${px}px begins with ${secondsOn(sec, px, font)[0]}`);
  assert.deepEqual(secondsOn(15.6, 84, 6.9), [5, 10]);
  assert.deepEqual(secondsOn(4.6, 30, 6.9), [], "where a number has no room there is none");
});

// The owner, 2 January: "14.5 초면은 14 초로 맨 마지막 거기… 맨 뒤에 그거 있고".
test("how long a recording is, as its glass says it at its end: the whole seconds that have gone by", () => {
  assert.deepEqual([14.5, 14.96, 13.98, 7.3, 1, 0.42, 59.9, 60, 178, 65.2, 3725].map(endText), ["14초", "15초", "14초", "7초", "1초", "0.4초", "59초", "1:00", "2:58", "1:05", "62:05"]);
  assert.equal(endFits(14.5, 20, 9.6), false, "no room, nothing said");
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
