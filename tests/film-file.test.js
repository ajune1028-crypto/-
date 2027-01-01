// A video file read and put together again (src/video/film-file.js).
import test from "node:test";
import assert from "node:assert/strict";
import { readFilm, writeFilm, filmPlan, MOST_SECONDS } from "../src/video/film-file.js";
import { bytes, box } from "../src/audio/mp4.js";

const AVCC = Uint8Array.from([1, 0x64, 0, 0x1f, 0xff, 0xe1, 0, 4, 0x67, 0x64, 0, 0x1f, 1, 0, 2, 0x68, 0xee]);
const TURNED = bytes([0, 4], [0x10000, 4], [0, 4], [0xffff0000, 4], [0, 4], [0, 4], [720 * 0x10000, 4], [0, 4], [0x40000000, 4]);
const soundEntry = box("mp4a", new Uint8Array(6), bytes([1, 2]), new Uint8Array(8), bytes([2, 2], [16, 2], [0, 2], [0, 2], [48000 * 0x10000, 4]), box("esds", new Uint8Array(30)));
const data = (n, seed) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + seed * 31) & 255);
const joined = (parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const reader = (file) => async (at, n) => file.slice(at, at + n);
const near = (a, b, by = 0.0005) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

function film({ order = (i) => i, count = 90, audio = true, start = 0.02, matrix = undefined } = {}) {
  const frames = Array.from({ length: count }, (_, i) => ({ data: data(200 + (i % 9) * 40, i), at: order(i) / 30, span: 1 / 30, key: i % 30 === 0 }));
  const sound = Array.from({ length: Math.round((count / 30) * 46.875) }, (_, i) => ({ data: data(90 + (i % 5), 500 + i), span: 1024 }));
  const parts = writeFilm({ video: { w: 1280, h: 720, setup: AVCC, matrix, frames }, audio: audio ? { entry: soundEntry, scale: 48000, start, frames: sound } : null });
  return { file: joined(parts), frames, sound };
}

test("a film put together is read again as it was: pictures, their times and which stand alone, the sound beside them", async () => {
  const { file, frames, sound } = film({ matrix: TURNED });
  const got = await readFilm(reader(file), file.length);
  assert.ok(got, "it is read");
  near(got.seconds, 3, 0.05);
  const { video, audio } = got;
  assert.equal(video.codec, "avc1.64001f");
  assert.deepEqual([video.w, video.h, video.pts.length], [1280, 720, 90]);
  assert.deepEqual([...video.setup], [...AVCC]);
  assert.deepEqual([...video.matrix], [...TURNED], "a phone held upright: how it is turned goes along");
  for (const i of [0, 1, 30, 31, 89]) {
    assert.deepEqual([...file.slice(video.at[i], video.at[i] + video.size[i])], [...frames[i].data], "picture " + i);
    near(video.pts[i] - video.start, i / 30);
    assert.equal(!!video.key[i], i % 30 === 0);
  }
  assert.equal(audio.type, "mp4a");
  assert.deepEqual([...audio.entry], [...soundEntry]);
  near(audio.start, 0.02);
  assert.equal(audio.pts.length, sound.length);
  for (const i of [0, 7, sound.length - 1]) assert.deepEqual([...file.slice(audio.at[i], audio.at[i] + audio.size[i])], [...sound[i].data]);
  // It begins to play before all of it has come: what says where everything lies stands first.
  assert.equal(String.fromCharCode(...file.slice(4, 8)), "ftyp");
  const second = new DataView(file.buffer).getUint32(0);
  assert.equal(String.fromCharCode(...file.slice(second + 4, second + 8)), "moov");
});

test("pictures that come in another order than they are shown in keep their moments", async () => {
  // 0 3 1 2 6 4 5 …: what an encoder that looks ahead sends.
  const order = (i) => (i === 0 ? 0 : i % 3 === 1 ? i + 2 : i - 1);
  const { file } = film({ order, count: 31, audio: false });
  const got = await readFilm(reader(file), file.length);
  for (let i = 0; i < 31; i++) near(got.video.pts[i] - got.video.start, order(i) / 30);
  assert.equal(got.audio, null);
});

test("a film without sound, or one whose sound begins later", async () => {
  const late = film({ start: -0.25 });
  near((await readFilm(reader(late.file), late.file.length)).audio.start, -0.25, 0.001);
  const none = film({ audio: false });
  assert.equal((await readFilm(reader(none.file), none.file.length)).audio, null);
});

test("what is no film, or is cut short, is not one", async () => {
  const junk = data(4000, 3);
  assert.equal(await readFilm(reader(junk), junk.length), null);
  const { file } = film();
  const cut = file.slice(0, file.length - 3000);
  assert.equal(await readFilm(reader(cut), cut.length), null);
});

test("how large it is made: as large as fits, upright or lying, never larger than it was", () => {
  const short = filmPlan({ w: 1920, h: 1080, seconds: 12, most: 20e6, sound: 2e5 });
  assert.deepEqual([short.w, short.h], [1280, 720]);
  assert.ok(short.bits <= 3.7e6 && (short.bits * 12) / 8 < 20e6);
  const up = filmPlan({ w: 1080, h: 1920, seconds: 12, most: 20e6 });
  assert.deepEqual([up.w, up.h], [720, 1280]);
  const small = filmPlan({ w: 640, h: 480, seconds: 20, most: 20e6 });
  assert.deepEqual([small.w, small.h], [640, 480]);
  for (const seconds of [30, 60, 90, 150, 240, MOST_SECONDS]) {
    const p = filmPlan({ w: 1920, h: 1080, seconds, most: 20e6, sound: (seconds * 128000) / 8 });
    assert.ok(p, seconds + " seconds fit");
    assert.ok((p.bits * seconds) / 8 + (seconds * 128000) / 8 <= 20e6 * 0.92, seconds + " seconds lie within it");
    assert.equal(p.w % 16 + p.h % 16, 0);
  }
  assert.ok(filmPlan({ w: 1920, h: 1080, seconds: MOST_SECONDS, most: 20e6, sound: 4.8e6 }).w >= 480);
  assert.equal(filmPlan({ w: 1920, h: 1080, seconds: 4000, most: 20e6 }), null);
});
