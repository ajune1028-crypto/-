import test from "node:test";
import assert from "node:assert/strict";
import { Clock } from "../src/core/crdt.js";
import { SongDoc, sourceOp, addClipOps, setClipOps } from "../src/core/song.js";
import { SongPlayer } from "../src/audio/engine.js";
import { Stretcher } from "../src/audio/stretch.js";
import { FakeAudioContext } from "./mocks/audio-context.js";
import { sing } from "./fixtures/voice.js";

const NOTES = [{ t: 0, d: 0.4, p: 60, v: 0.8 }, { t: 0.5, d: 0.4, p: 64, v: 0.8 }, { t: 1, d: 0.5, p: 67, v: 0.8 }];

const players = [];
test.afterEach(() => { for (const p of players.splice(0)) p.stop(); });

function world({ audio = false } = {}) {
  const song = new SongDoc();
  const clock = new Clock("a");
  const commit = (ops) => ops.forEach((op) => song.apply(op));
  const src = sourceOp(clock, song, { duration: 1.5, notes: NOTES, peaks: "", by: "m", at: 1 });
  commit([src]);
  const ctx = new FakeAudioContext();
  const recording = ctx.createBuffer(1, 48000 * 2, 48000);
  let ended = 0;
  const player = new SongPlayer(ctx, { song: () => song, audioFor: () => (audio ? recording : null), onEnd: () => ended++ });
  players.push(player);
  /** Moves time on and lets the player book, without real timers. */
  const run = (seconds) => {
    clearInterval(player.timer);
    for (let t = 0; t < seconds; t += 0.04) {
      ctx.currentTime += 0.04;
      player.book(false);
      clearInterval(player.timer);
    }
  };
  return { song, clock, commit, src: src.id, ctx, player, recording, run, ended: () => ended };
}

const pianoKeys = (player, ctx) => ctx.started
  .filter((s) => s.buffer && s.buffer.length !== 96000)
  .map((s) => {
    const key = [...player.voice.buffers].find(([, b]) => b === s.buffer)?.[0];
    return [Math.round((s.started.when - player.startedAt) * 1000), Number(key.split(":")[1])];
  });

test("piano mode books every note at its time on the audio clock", () => {
  const w = world();
  w.commit(addClipOps(w.clock, w.song, { src: w.src, row: 0, start: 1000, length: 1500, by: "m", at: 1 }).ops);
  w.player.play(0);
  w.run(3);
  assert.deepEqual(pianoKeys(w.player, w.ctx), [[1000, 60], [1500, 64], [2000, 67]]);
});

test("clips on two rows sound together", () => {
  const w = world();
  w.commit(addClipOps(w.clock, w.song, { src: w.src, row: 0, start: 0, length: 1500, by: "m", at: 1 }).ops);
  w.commit(addClipOps(w.clock, w.song, { src: w.src, row: 1, start: 500, offset: 500, length: 1000, by: "m", at: 1 }).ops);
  w.player.play(0);
  w.run(2.5);
  assert.deepEqual(pianoKeys(w.player, w.ctx).sort((a, b) => a[0] - b[0] || a[1] - b[1]), [[0, 60], [500, 64], [500, 64], [1000, 67], [1000, 67]]);
});

test("a muted clip stays silent", () => {
  const w = world();
  const { ops, id } = addClipOps(w.clock, w.song, { src: w.src, row: 0, start: 0, length: 1500, by: "m", at: 1 });
  w.commit(ops);
  w.commit(setClipOps(w.clock, w.song, id, { muted: true }).ops);
  w.player.play(0);
  w.run(2);
  assert.equal(w.ctx.started.length, 0);
});

test("starting in the middle of a note sounds the rest of it", () => {
  const w = world();
  w.commit(addClipOps(w.clock, w.song, { src: w.src, row: 0, start: 0, length: 1500, by: "m", at: 1 }).ops);
  w.player.play(650);
  w.run(1.5);
  assert.deepEqual(pianoKeys(w.player, w.ctx).map(([, k]) => k), [64, 67]);
});

test("original mode plays the recording's own stretch of each clip", () => {
  const w = world({ audio: true });
  w.commit(addClipOps(w.clock, w.song, { src: w.src, row: 0, start: 2000, offset: 300, length: 800, by: "m", at: 1 }).ops);
  w.player.setMode("original");
  w.player.play(0);
  w.run(3.5);
  const rec = w.ctx.started.filter((s) => s.buffer === w.recording);
  assert.equal(rec.length, 1);
  assert.ok(Math.abs(rec[0].started.when - w.player.startedAt - 2) < 1e-9);
  assert.equal(rec[0].started.offset, 0.3);
  assert.ok(Math.abs(rec[0].started.duration - 0.81) < 1e-9);
  assert.equal(pianoKeys(w.player, w.ctx).length, 0);
});

test("in original mode a clip whose recording is not on this device plays as piano", () => {
  const w = world({ audio: false });
  w.commit(addClipOps(w.clock, w.song, { src: w.src, row: 0, start: 0, length: 1500, by: "m", at: 1 }).ops);
  w.player.setMode("original");
  w.player.play(0);
  w.run(2);
  assert.deepEqual(pianoKeys(w.player, w.ctx).map(([, k]) => k), [60, 64, 67]);
});

test("같이 plays the recording and its piano at once (to hear whether they agree)", () => {
  const w = world({ audio: true });
  w.commit(addClipOps(w.clock, w.song, { src: w.src, row: 0, start: 0, length: 1500, by: "m", at: 1 }).ops);
  w.player.setMode("both");
  w.player.play(0);
  w.run(2);
  assert.equal(w.ctx.started.filter((s) => s.buffer === w.recording).length, 1, "the recording");
  assert.deepEqual(pianoKeys(w.player, w.ctx).map(([, k]) => k), [60, 64, 67], "and every note as piano");
});

test("the player stops by itself after the last clip and says so", () => {
  const w = world();
  w.commit(addClipOps(w.clock, w.song, { src: w.src, row: 0, start: 0, length: 1500, by: "m", at: 1 }).ops);
  w.player.play(0);
  w.run(2.5);
  assert.equal(w.player.playing, false);
  assert.equal(w.ended(), 1);
  assert.ok(w.player.position >= 1500);
});

test("while recording the clock keeps running past the end", () => {
  const w = world();
  w.player.play(0, { keepGoing: true });
  w.run(3);
  assert.equal(w.player.playing, true);
  assert.ok(w.player.position > 2900);
  w.player.stop();
});

test("stop silences what was booked and keeps the playhead where it was", () => {
  const w = world();
  w.commit(addClipOps(w.clock, w.song, { src: w.src, row: 0, start: 0, length: 1500, by: "m", at: 1 }).ops);
  w.player.play(0);
  w.run(0.6);
  const booked = w.ctx.started.slice();
  w.player.stop();
  assert.ok(booked.length > 0 && booked.every((s) => s.stoppedAt !== null));
  const at = w.player.position;
  assert.ok(at > 500 && at < 800, "playhead " + at);
  w.player.seek(100);
  assert.equal(w.player.position, 100);
});

test("changing the tone while playing switches the piano sound from the playhead on", () => {
  const w = world();
  w.commit(addClipOps(w.clock, w.song, { src: w.src, row: 0, start: 0, length: 1500, by: "m", at: 1 }).ops);
  w.player.play(0);
  w.run(0.3);
  w.player.setTone("dark");
  w.run(2);
  const keys = w.ctx.started.map((s) => [...w.player.voice.buffers].find(([, b]) => b === s.buffer)?.[0]).filter(Boolean);
  assert.ok(keys.includes("bright:60"));
  assert.ok(keys.includes("dark:64") && keys.includes("dark:67"));
  assert.ok(!keys.includes("bright:67"));
});

test("at 2× the notes come twice as fast and the playhead runs twice as fast", () => {
  const w = world();
  w.commit(addClipOps(w.clock, w.song, { src: w.src, row: 0, start: 1000, length: 1500, by: "m", at: 1 }).ops);
  w.player.setSpeed(2);
  w.player.play(0);
  w.run(1.5);
  assert.deepEqual(pianoKeys(w.player, w.ctx), [[500, 60], [750, 64], [1000, 67]]);
  w.player.stop();
  assert.ok(w.player.position >= 2400, "1.5 s of listening covered 3 s of song: " + w.player.position);
});

/** What the booked sounds make together, sample by sample at 48 kHz from the start (gains left out). */
function heard(w, seconds) {
  const rate = 48000;
  const out = new Float32Array(Math.round(seconds * rate));
  for (const node of w.ctx.started) {
    const b = node.buffer;
    if (!b || b.sampleRate !== rate) continue;
    const x = b.getChannelData(0);
    const at = Math.round((node.started.when - w.player.startedAt) * rate);
    const from = Math.round(node.started.offset * rate);
    const n = Math.min(x.length - from, Math.round((node.started.duration ?? Infinity) * rate));
    for (let i = 0; i < n; i++) if (at + i >= 0 && at + i < out.length) out[at + i] += x[from + i];
  }
  return out;
}
/** A world whose recording is a sung melody (two seconds). */
function sungWorld() {
  const w = world({ audio: true });
  const { samples } = sing([60, 64, 67, 72].map((midi) => ({ midi, dur: 0.4 })), { rate: 48000 });
  w.recording.getChannelData(0).set(samples.subarray(0, 96000));
  w.player.setMode("original");
  return w;
}
const apart = (a, b, from, to) => {
  let most = 0;
  for (let i = from; i < to; i++) most = Math.max(most, Math.abs(a[i] - b[i]));
  return most;
};

test("at 3× a recording is stretched, not sped up like a chipmunk: its pieces join into exactly what the whole would be", () => {
  const w = sungWorld();
  w.commit(addClipOps(w.clock, w.song, { src: w.src, row: 0, start: 0, offset: 300, length: 1500, by: "m", at: 1 }).ops);
  w.player.setSpeed(3);
  w.player.play(0);
  w.run(1);
  const whole = new Stretcher(w.recording.getChannelData(0), 48000, 3, { from: 14400 }).read(24000);
  assert.ok(w.ctx.started.every((s) => s.buffer !== w.recording), "never the recording itself, read faster");
  assert.ok(apart(heard(w, 0.5), whole, 0, 23900) < 1e-3, "apart by " + apart(heard(w, 0.5), whole, 0, 23900));
});

test("▶ at another speed makes only the first moment before it sounds, and a little ahead from then on", () => {
  const w = sungWorld();
  // A long take: 40 seconds of it.
  const long = w.ctx.createBuffer(1, 48000 * 40, 48000);
  for (let i = 0; i < long.length; i++) long.getChannelData(0)[i] = w.recording.getChannelData(0)[i % 96000];
  w.player.audioFor = () => long;
  const src = sourceOp(w.clock, w.song, { duration: 40, notes: [], peaks: "", by: "m", at: 1 });
  w.commit([src]);
  const { ops, id } = addClipOps(w.clock, w.song, { src: src.id, row: 0, start: 0, length: 40000, by: "m", at: 1 });
  w.commit(ops);
  w.commit(setClipOps(w.clock, w.song, id, { speed: 1.5 }).ops);
  w.player.play(0);
  const made = () => w.ctx.started.reduce((n, s) => n + s.buffer.length, 0) / 48000;
  assert.ok(made() > 0.2 && made() < 0.6, "made before the first sound: " + made().toFixed(2) + " s");
  let most = 0;
  for (let i = 0; i < 120; i++) {
    const was = made();
    w.run(0.04);
    most = Math.max(most, made() - was);
    // Enough ahead that a page in the background (its timers run once a second) never runs dry.
    if (i > 10) assert.ok(made() - (w.ctx.currentTime - w.player.startedAt) > 1.2, "ahead");
    assert.ok(made() - (w.ctx.currentTime - w.player.startedAt) < 4, "no more than a little ahead");
  }
  assert.ok(most < 1.1, "never much at once: " + most.toFixed(2));
  assert.ok(heard(w, 4).some((v) => Math.abs(v) > 0.05));
  w.player.stop();
  assert.ok(w.ctx.started.every((s) => s.stoppedAt !== null), "■ silences what was made ahead too");
});

test("a recording that arrives while the song plays is heard from the place being played", () => {
  const w = sungWorld();
  w.commit(addClipOps(w.clock, w.song, { src: w.src, row: 0, start: 0, length: 1500, by: "m", at: 1 }).ops);
  let here = null;
  w.player.audioFor = () => here;
  w.player.pianoFallback = false;
  w.player.play(0);
  w.run(0.6);
  assert.equal(w.ctx.started.length, 0);
  assert.equal(w.player.waiting.size, 1, "it says which clip is waited for");
  here = w.recording;
  w.run(0.4);
  assert.equal(w.ctx.started.length, 1);
  assert.equal(w.player.waiting.size, 0);
  const { when, offset, duration } = w.ctx.started[0].started;
  const at = when - w.player.startedAt;
  assert.ok(at > 0.55 && at < 0.7, "from now on: " + at);
  assert.ok(Math.abs(offset - at) < 1e-6, "at the place being played: " + offset);
  assert.ok(Math.abs(at + duration - 1.51) < 0.01, "until the clip's end");
});

test("booked late (a busy screen, a page in the background), a recording still sounds in its place, not later", () => {
  const w = sungWorld();
  w.commit(addClipOps(w.clock, w.song, { src: w.src, row: 0, start: 1000, length: 1500, by: "m", at: 1 }).ops);
  w.player.play(0);
  w.run(0.4);
  clearInterval(w.player.timer);
  w.ctx.currentTime += 1; // nothing ran for a second
  w.player.book(false);
  const [{ started }] = w.ctx.started;
  const at = started.when - w.player.startedAt;
  assert.ok(at >= w.ctx.currentTime - w.player.startedAt, "not in the past");
  assert.ok(Math.abs(started.offset - (at - 1)) < 1e-6, `at ${at}: offset ${started.offset}`);
});

test("the two halves of a cut recording play on into each other: the cut is not heard", () => {
  const w = sungWorld();
  w.commit(addClipOps(w.clock, w.song, { src: w.src, row: 0, start: 0, offset: 0, length: 700, by: "m", at: 1 }).ops);
  w.commit(addClipOps(w.clock, w.song, { src: w.src, row: 0, start: 700, offset: 700, length: 800, by: "m", at: 1 }).ops);
  w.player.play(0);
  w.run(2);
  const [l, r] = w.ctx.started.filter((s) => s.buffer === w.recording);
  const level = (node, t) => {
    // The gain at a time, from the ramps booked for it.
    const ev = [...node.outputs][0].gain.events;
    let last = ev[0];
    for (const e of ev) {
      if (e[2] > t) return e[0] === "ramp" ? last[1] + ((e[1] - last[1]) * (t - last[2])) / (e[2] - last[2]) : last[1];
      last = e;
    }
    return last[1];
  };
  for (let ms = 690; ms <= 715; ms += 0.5) {
    const t = w.player.startedAt + ms / 1000;
    const sum = (t < l.started.when + l.started.duration ? level(l, t) : 0) + (t >= r.started.when ? level(r, t) : 0);
    assert.ok(Math.abs(sum - 1) < 0.02, `at ${ms} ms the two together are ${sum.toFixed(2)} of it`);
  }
});

test("in piano mode a recording with no notes found plays as it was recorded (it would be silent as piano)", () => {
  const w = world({ audio: true });
  const bare = sourceOp(w.clock, w.song, { duration: 1.5, notes: [], peaks: "", by: "m", at: 2 });
  w.commit([bare]);
  w.commit(addClipOps(w.clock, w.song, { src: bare.id, row: 0, start: 0, length: 1500, by: "m", at: 1 }).ops);
  w.commit(addClipOps(w.clock, w.song, { src: w.src, row: 1, start: 0, length: 1500, by: "m", at: 1 }).ops);
  w.player.play(0);
  w.run(2.5);
  assert.equal(w.ctx.started.filter((s) => s.buffer === w.recording).length, 1, "the bare one sounds as recorded");
  assert.deepEqual(pianoKeys(w.player, w.ctx).map(([, k]) => k), [60, 64, 67], "the one with notes stays piano");
});

test("iPhone and iPad: waking the sound says the page plays music, so the silent switch does not mute it; a recording asks for the mic's kind and gives it back", async () => {
  const { audioContext, useAudioContext, soundFor } = await import("../src/audio/engine.js");
  const session = { type: "auto" };
  Object.defineProperty(globalThis.navigator, "audioSession", { value: session, configurable: true });
  try {
    const ctx = new FakeAudioContext();
    ctx.state = "interrupted"; // iOS after a call or another app's sound
    let resumed = 0;
    ctx.resume = async () => { resumed++; ctx.state = "running"; };
    useAudioContext(ctx);
    await audioContext();
    assert.equal(session.type, "playback");
    assert.equal(resumed, 1, "an interrupted context is woken too");
    soundFor("recording");
    assert.equal(session.type, "play-and-record");
    soundFor("playing");
    assert.equal(session.type, "playback");
  } finally {
    delete globalThis.navigator.audioSession;
    useAudioContext(null);
  }
});

// The owner, 2 January, of the app opened from an iPad's home screen: "재생도 잘 안 되고… 나갔다 들어왔다던가 아니면 다른 화면을 넘겼다던가 그랬더니",
// "아까 전까지만 해도 재생 버튼 눌러도 재생이 안 됐는데 갑자기 또 된 거고". WebKit does not give such an app its sound back: resume() never
// answers (bug 291892), or the context says it runs and its clock stands still.
const phone = async (run) => {
  const made = [];
  class Ctx extends FakeAudioContext {
    constructor() { super(); this.going = true; this.closed = 0; made.push(this); }
    get currentTime() { return this.going === undefined ? 0 : this.going ? performance.now() / 1000 : this.stood ?? (this.stood = 1); }
    set currentTime(v) {}
    async close() { this.closed++; this.state = "closed"; }
  }
  const page = Object.assign(new EventTarget(), { hidden: false });
  const had = { AudioContext: globalThis.AudioContext, document: globalThis.document };
  globalThis.AudioContext = Ctx;
  globalThis.document = page;
  Object.defineProperty(globalThis.navigator, "userAgent", { value: "iPhone", configurable: true });
  Object.defineProperty(globalThis.navigator, "audioSession", { value: { type: "auto" }, configurable: true });
  try {
    const engine = await import("../src/audio/engine.js?phone=" + Math.random());
    const away = () => { page.hidden = true; page.dispatchEvent(new Event("visibilitychange")); page.hidden = false; page.dispatchEvent(new Event("visibilitychange")); };
    await run({ ...engine, made, away });
  } finally {
    Object.assign(globalThis, had);
    delete globalThis.navigator.userAgent;
    delete globalThis.navigator.audioSession;
  }
};

test("come back to on a phone, a press has a new clock at once, inside the press; the old one, which never answers, is let go", () => phone(async ({ audioContext, made, away }) => {
  const first = await audioContext();
  assert.equal(made.length, 1);
  assert.equal(await audioContext(), first, "nobody went away: the same one");
  away();
  first.state = "interrupted";
  first.going = false;
  first.resume = () => new Promise(() => {});
  const press = audioContext();
  assert.equal(made.length, 2, "made before anything is waited for: a phone gives sound only to what began in the press");
  const t = performance.now();
  const second = await press;
  assert.notEqual(second, first);
  assert.ok(performance.now() - t < 400, "nobody waits for the one that never answers");
  assert.equal(first.closed, 1, "only so many of them may be open");
  assert.equal(await audioContext(), second, "and that is the one from now on");
}));

test("a clock that stands still though its context says it runs is not played on: another is made", () => phone(async ({ audioContext, made }) => {
  const first = await audioContext();
  first.going = false;
  const second = await audioContext();
  assert.notEqual(second, first);
  assert.ok(second.currentTime < (await new Promise((r) => setTimeout(r, 30, second))).currentTime, "its clock goes");
  assert.equal(made.length, 2);
}));

test("the sound taken away while it plays (a call, another app): the player says so and stops, and never stands on ■ in silence", async () => {
  const w = world({ audio: true });
  w.commit(addClipOps(w.clock, w.song, { src: w.src, row: 0, start: 0, length: 1500, by: "m", at: 1 }).ops);
  let cut = 0;
  let ended = 0;
  w.player.onEnd = () => ended++;
  w.player.onCut = () => cut++;
  w.player.play(0);
  w.run(0.5);
  w.player.book(false);
  const was = w.player.position;
  const real = performance.now.bind(performance);
  try {
    performance.now = () => real() + 2500; // (its clock has not gone on since)
    w.player.book(false);
  } finally {
    performance.now = real;
  }
  assert.equal(w.player.playing, false);
  assert.equal(cut, 1);
  assert.equal(ended, 0, "it did not come to its end");
  assert.ok(Math.abs(w.player.position - was) < 1, "where it was is kept");
});

// The owner, 2 January: "재생이 안됌. 버그야". A speaker that only takes its time was thrown away for another one, which, opened after the press, never began.
function speakers(t, plans) {
  const made = [];
  class Ctx {
    constructor() { Object.assign(this, { plan: plans[made.length] || {}, state: "suspended", sampleRate: 48000, destination: {}, began: 0, woken: 0 }); made.push(this); }
    get currentTime() { if (this.state !== "running" || !this.began) return this.at || 0; const gone = performance.now() - this.began - (this.plan.after || 0); return this.plan.dead || gone < 0 ? this.at || 0 : gone / 1000 + 0.001; }
    addEventListener() {}
    createBufferSource() { return { connect() {}, start() {} }; }
    createBuffer() { return {}; }
    resume() { this.woken++; if (this.plan.never) return new Promise(() => {}); this.state = "running"; this.began ||= performance.now(); return Promise.resolve(); }
    close() { this.state = "closed"; return Promise.resolve(); }
  }
  const was = globalThis.AudioContext;
  globalThis.AudioContext = Ctx;
  t.after(() => { globalThis.AudioContext = was; });
  return made;
}

test("a speaker that is slow to begin is waited for, not thrown away for another", async (t) => {
  const { audioContext, useAudioContext } = await import("../src/audio/engine.js");
  const made = speakers(t, [{ after: 700 }, { dead: true }, { dead: true }]);
  useAudioContext(null);
  const ctx = await audioContext();
  assert.equal(made.indexOf(ctx), 0, "the one that was only slow");
  assert.ok(ctx.state === "running" && ctx.currentTime > 0);
  assert.ok(made.slice(1).every((c) => c.state === "closed"), "what was opened beside it is shut again");
  const began = performance.now();
  assert.equal(await audioContext(), ctx, "and it is the one from then on");
  assert.ok(performance.now() - began < 60, "at once");
  assert.equal(made.length, 2);
});

test("one whose clock stands still is left for another; pressed twice, both presses get the one that goes, and neither shuts it", async (t) => {
  const { audioContext, useAudioContext } = await import("../src/audio/engine.js");
  const made = speakers(t, [{ dead: true }, { after: 120 }]);
  useAudioContext(null);
  const first = audioContext();
  await new Promise((r) => setTimeout(r, 90));
  const again = audioContext();
  const [a, b] = await Promise.all([first, again]);
  assert.ok(a === b && a === made[1], "the same one");
  assert.ok(a.state === "running" && a.currentTime > 0);
  assert.equal(made[0].state, "closed");
});

test("none goes: the press is not held for ever, and the next one begins with another", async (t) => {
  const { audioContext, useAudioContext } = await import("../src/audio/engine.js");
  const made = speakers(t, [{ dead: true }, { dead: true }, {}]);
  useAudioContext(null);
  const began = performance.now();
  await audioContext();
  assert.ok(performance.now() - began < 3200);
  const ctx = await audioContext();
  assert.ok(ctx.currentTime > 0 && ctx === made.at(-1), "it goes");
  assert.ok(made.slice(0, -1).every((c) => c.state === "closed"));
});
