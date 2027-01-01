import test from "node:test";
import assert from "node:assert/strict";
import { Clock } from "../src/core/crdt.js";
import {
  SongDoc, sourceOp, addClipOps, setClipOps, removeClipOps, splitClipOps, invertSongOps, MAX_ROWS,
} from "../src/core/song.js";
import { rng, pick, shuffle, permutations } from "./helpers.js";

const NOTES = [{ t: 0.1, d: 0.4, p: 60, v: 0.8 }, { t: 0.5, d: 0.5, p: 64, v: 0.6 }, { t: 1.2, d: 0.3, p: 67, v: 0.9 }];

function setup(replica = "a") {
  const song = new SongDoc();
  const clock = new Clock(replica);
  const commit = (ops) => { for (const op of ops) song.apply(op); return ops; };
  const src = sourceOp(clock, song, { duration: 1.6, notes: NOTES, peaks: "AAEC", by: "m1", at: 5 });
  commit([src]);
  return { song, clock, commit, src: src.id };
}

const visible = (song) => song.layout().map(({ id, src, lane, start, offset, length, muted }) => ({ id, src, lane, start, offset, length, muted }));

test("a sound keeps its notes in whole milliseconds", () => {
  const { song, src } = setup();
  const s = song.source(src);
  assert.equal(s.dur, 1600);
  assert.deepEqual(s.notes.map((n) => [n.t, n.d, n.p]), [[100, 400, 60], [500, 500, 64], [1200, 300, 67]]);
  assert.equal(s.notes[0].v, 0.8);
});

test("a clip plays a part of a sound at a place on the timeline", () => {
  const { song, clock, commit, src } = setup();
  const { id } = addClipOps(clock, song, { src, row: 0, start: 2000, offset: 0, length: 1600, by: "m1", at: 6 });
  assert.equal(song.layout().length, 0);
  commit(addClipOps(clock, song, { src, row: 0, start: 2000, length: 1600, by: "m1", at: 6 }).ops);
  const [clip] = song.layout();
  assert.equal(clip.start, 2000);
  assert.equal(clip.lane, 0);
  assert.equal(clip.muted, false);
  assert.equal(song.end(), 3600);
  assert.ok(id);
});

test("a clip that arrives before its sound waits for it", () => {
  const song = new SongDoc();
  const clock = new Clock("a");
  const src = sourceOp(clock, song, { duration: 1, notes: [], peaks: "", by: "m1", at: 1 });
  const { ops } = addClipOps(clock, song, { src: src.id, row: 0, start: 0, length: 1000, by: "m1", at: 1 });
  const mute = { t: "cset", id: clock.next(), c: ops[0].id, f: { muted: true } };
  assert.equal(song.apply(mute), "pending");
  assert.equal(song.apply(ops[0]), "pending");
  assert.equal(song.layout().length, 0);
  assert.equal(song.apply(src), "applied");
  assert.equal(song.layout().length, 1);
  assert.equal(song.layout()[0].muted, true);
  assert.equal(song.pendingCount, 0);
});

test("clip fields: the change with the larger id wins, in any order", () => {
  const { song, clock, commit, src } = setup();
  const [add] = commit(addClipOps(clock, song, { src, row: 0, start: 0, length: 1000, by: "m1", at: 1 }).ops);
  const moves = [
    { t: "cset", id: "50@b", c: add.id, f: { start: 500 } },
    { t: "cset", id: "51@a", c: add.id, f: { start: 900, row: 2 } },
    { t: "cset", id: "50@c", c: add.id, f: { row: 1 } },
  ];
  for (const order of permutations(moves)) {
    const s = new SongDoc();
    s.apply(song.source(src) && { t: "src", id: src, dur: 1600, notes: [], peaks: "", by: "m1", at: 1 });
    s.apply(add);
    for (const op of order) s.apply(op);
    const c = s.clip(add.id);
    assert.equal(c.start, 900);
    assert.equal(c.row, 2);
  }
});

test("removing and bringing back: the larger counter wins, odd hides", () => {
  const { song, clock, commit, src } = setup();
  const [add] = commit(addClipOps(clock, song, { src, row: 0, start: 0, length: 1000, by: "m1", at: 1 }).ops);
  commit(removeClipOps(clock, song, add.id).ops);
  assert.equal(song.layout().length, 0);
  song.apply({ t: "crm", id: "90@b", c: add.id, n: 2 });
  assert.equal(song.layout().length, 1);
  song.apply({ t: "crm", id: "91@c", c: add.id, n: 1 });
  assert.equal(song.layout().length, 1);
});

test("splitting cuts a clip in two at the playhead; together they cover the same sound", () => {
  const { song, clock, commit, src } = setup();
  const [add] = commit(addClipOps(clock, song, { src, row: 1, start: 1000, offset: 0, length: 1600, by: "m1", at: 1 }).ops);
  const split = splitClipOps(clock, song, add.id, 1500, "m1", 9);
  commit(split.ops);
  const [front, back] = song.layout();
  assert.deepEqual([front.start, front.offset, front.length], [1000, 0, 500]);
  assert.deepEqual([back.start, back.offset, back.length, back.lane, back.src], [1500, 500, 1100, 1, src]);
  assert.equal(splitClipOps(clock, song, add.id, 900, "m1"), null, "outside the clip");
  assert.equal(splitClipOps(clock, song, add.id, 1520, "m1"), null, "too near the end");
});

test("a muted clip's copy after a split stays muted", () => {
  const { song, clock, commit, src } = setup();
  const [add] = commit(addClipOps(clock, song, { src, row: 0, start: 0, length: 1600, by: "m1", at: 1 }).ops);
  commit(setClipOps(clock, song, add.id, { muted: true }).ops);
  commit(splitClipOps(clock, song, add.id, 800, "m1").ops);
  assert.deepEqual(song.layout().map((c) => c.muted), [true, true]);
});

test("piano notes come from clips that are not muted, cut at the clip's edges", () => {
  const { song, clock, commit, src } = setup();
  // Plays the sound from 0.3 s for 1 s, starting at 2 s on the timeline.
  const [a] = commit(addClipOps(clock, song, { src, row: 0, start: 2000, offset: 300, length: 1000, by: "m1", at: 1 }).ops);
  const events = song.noteEvents(0, 10000);
  // 도 (0.1–0.5) is cut to 0.3–0.5; 미 (0.5–1.0) whole; 솔 (1.2–1.5) cut at 1.3.
  assert.deepEqual(events.map((e) => [e.at, e.d, e.p]), [[2000, 200, 60], [2200, 500, 64], [2900, 100, 67]]);
  commit(setClipOps(clock, song, a.id, { muted: true }).ops);
  assert.equal(song.noteEvents(0, 10000).length, 0);
});

test("starting in the middle of a note plays the rest of it only when asked", () => {
  const { song, clock, commit, src } = setup();
  commit(addClipOps(clock, song, { src, row: 0, start: 0, length: 1600, by: "m1", at: 1 }).ops);
  assert.deepEqual(song.noteEvents(700, 2000).map((e) => e.p), [67]);
  const ongoing = song.noteEvents(700, 2000, { ongoing: true });
  assert.deepEqual(ongoing.map((e) => [e.at, e.d, e.p]), [[700, 300, 64], [1200, 300, 67]]);
});

test("recorded sound plays as stretches of each clip's own part", () => {
  const { song, clock, commit, src } = setup();
  commit(addClipOps(clock, song, { src, row: 0, start: 1000, offset: 200, length: 800, by: "m1", at: 1 }).ops);
  assert.deepEqual(song.audioSegments(0, 5000).map((s) => [s.at, s.offset, s.d]), [[1000, 200, 800]]);
  assert.deepEqual(song.audioSegments(1300, 5000, { ongoing: true }).map((s) => [s.at, s.offset, s.d]), [[1300, 500, 500]]);
});

test("two clips placed on the same spot at once: the larger id goes one row down", () => {
  const { song, src } = setup();
  const base = { t: "clip", src, row: 0, start: 0, offset: 0, length: 1000, by: "m1", at: 1 };
  const a = { ...base, id: "20@a" };
  const b = { ...base, id: "20@b", start: 500 };
  for (const order of permutations([a, b])) {
    const s = new SongDoc();
    s.apply({ t: "src", id: src, dur: 1600, notes: [], peaks: "", by: "m1", at: 1 });
    for (const op of order) s.apply(op);
    assert.deepEqual(s.layout().map((c) => [c.id, c.lane]), [["20@a", 0], ["20@b", 1]]);
  }
});

test("a new clip goes to the nearest free row at or below the one asked for", () => {
  const { song, clock, commit, src } = setup();
  commit(addClipOps(clock, song, { src, row: 0, start: 0, length: 1000, by: "m1", at: 1 }).ops);
  commit(addClipOps(clock, song, { src, row: 1, start: 500, length: 1000, by: "m1", at: 1 }).ops);
  assert.equal(song.freeRow(400, 300, 0), 2);
  assert.equal(song.freeRow(200, 300, 0), 1, "ending where the next clip starts is not overlapping");
  assert.equal(song.freeRow(1200, 300, 0), 0);
  assert.equal(song.freeRow(1200, 300, 1), 2);
  assert.equal(song.rowCount(), 3, "used rows and one empty row below");
  const moving = song.layout()[0].id;
  assert.equal(song.freeRow(200, 300, 0, moving), 0, "the clip being moved is not in its own way");
});

test("when every row is taken at that time there is no room", () => {
  const { song, clock, commit, src } = setup();
  for (let r = 0; r < MAX_ROWS; r++) commit(addClipOps(clock, song, { src, row: r, start: 0, length: 1000, by: "m1", at: 1 }).ops);
  assert.equal(song.freeRow(100, 100, 0), null);
  assert.equal(song.freeRow(1000, 100, 0), 0);
});

test("ops that make no sense are set aside, not applied", () => {
  const song = new SongDoc();
  const bad = [
    { t: "src", id: "1@a", dur: -5, notes: [], peaks: "", by: "m", at: 1 },
    { t: "src", id: "2@a", dur: 100, notes: [[0, 10, 200, 50]], peaks: "", by: "m", at: 1 },
    { t: "clip", id: "3@a", src: "1@a", row: 0, start: -1, offset: 0, length: 10, by: "m", at: 1 },
    { t: "cset", id: "4@a", c: "3@a", f: { start: "soon" } },
    { t: "cset", id: "5@a", c: "3@a", f: { colour: 3 } },
    { t: "crm", id: "6@a", c: "3@a", n: 0 },
    { t: "wobble", id: "7@a" },
    null,
  ];
  for (const op of bad) assert.equal(song.apply(op), "unknown");
  assert.equal(song.unknown.length, bad.length);
});

test("a friend's recording cut by me stays the friend's, both halves", () => {
  const { song, clock, commit, src } = setup();
  const add = addClipOps(clock, song, { src, row: 0, start: 0, length: 1600, by: "friend", at: 1 });
  commit(add.ops);
  const made = splitClipOps(clock, song, add.id, 800, "me");
  commit(made.ops);
  assert.deepEqual([song.clip(add.id).by, song.clip(made.id).by], ["friend", "friend"]);
});

test("undo and redo of add, move, split and delete", () => {
  const { song, clock, commit, src } = setup();
  const add = addClipOps(clock, song, { src, row: 0, start: 0, length: 1600, by: "m1", at: 1 });
  commit(add.ops);
  const move = setClipOps(clock, song, add.id, { start: 3000, row: 2 });
  commit(move.ops);
  const split = splitClipOps(clock, song, add.id, 3500, "m1");
  commit(split.ops);
  const del = removeClipOps(clock, song, split.id);
  commit(del.ops);
  const shape = () => song.layout().map((c) => [c.start, c.length, c.row]);
  assert.deepEqual(shape(), [[3000, 500, 2]]);
  commit(invertSongOps(song, clock, del.atoms, "undo"));
  assert.deepEqual(shape(), [[3000, 500, 2], [3500, 1100, 2]]);
  commit(invertSongOps(song, clock, split.atoms, "undo"));
  assert.deepEqual(shape(), [[3000, 1600, 2]]);
  commit(invertSongOps(song, clock, move.atoms, "undo"));
  assert.deepEqual(shape(), [[0, 1600, 0]]);
  commit(invertSongOps(song, clock, move.atoms, "redo"));
  assert.deepEqual(shape(), [[3000, 1600, 2]]);
  commit(invertSongOps(song, clock, add.atoms, "undo"));
  assert.deepEqual(shape(), []);
});

test("three devices editing at random end with the same song, whatever the delivery order", () => {
  for (let seed = 1; seed <= 60; seed++) {
    const r = rng(seed);
    const devices = ["a", "b", "c"].map((replica) => ({ song: new SongDoc(), clock: new Clock(replica), log: [] }));
    const all = [];
    const share = (ops) => { all.push(...ops); };
    // Everyone starts from one shared sound.
    const first = devices[0];
    const src = sourceOp(first.clock, first.song, { duration: 3, notes: NOTES, peaks: "", by: "m1", at: 1 });
    share([src]);
    for (const d of devices) d.song.apply(src);
    for (let step = 0; step < 40; step++) {
      const d = pick(r, devices);
      // Each device sees a random part of what others did so far.
      for (const op of shuffle(r, all).slice(0, Math.floor(r() * all.length))) { d.clock.see(op.id); d.song.apply(op); }
      const clips = d.song.layout();
      const kind = r();
      let made = null;
      if (kind < 0.3 || !clips.length) made = addClipOps(d.clock, d.song, { src: src.id, row: Math.floor(r() * 4), start: Math.floor(r() * 5000), offset: 0, length: 300 + Math.floor(r() * 2000), by: "m1", at: 1 });
      else {
        const c = pick(r, clips);
        if (kind < 0.5) made = setClipOps(d.clock, d.song, c.id, { start: Math.floor(r() * 5000), row: Math.floor(r() * 4) });
        else if (kind < 0.65) made = splitClipOps(d.clock, d.song, c.id, c.start + Math.floor(r() * c.length), "m1");
        else if (kind < 0.75) made = setClipOps(d.clock, d.song, c.id, { muted: r() < 0.5 });
        else if (kind < 0.9) made = removeClipOps(d.clock, d.song, c.id);
        else {
          const gone = [...d.song.clipsById.keys()].map((id) => d.song.clip(id)).filter((x) => x.removed);
          if (gone.length) made = { ops: invertSongOps(d.song, d.clock, [{ k: "del", clip: pick(r, gone).id }], "undo") };
        }
      }
      if (!made) continue;
      for (const op of made.ops) d.song.apply(op);
      share(made.ops);
    }
    // Finally everyone gets everything, in their own order, some twice.
    const results = devices.map((d) => {
      for (const op of shuffle(r, [...all, ...all.slice(0, 10)])) d.song.apply(op);
      return JSON.stringify(visible(d.song));
    });
    assert.equal(results[1], results[0], "seed " + seed);
    assert.equal(results[2], results[0], "seed " + seed);
    for (const d of devices) assert.equal(d.song.pendingCount, 0);
  }
});

test("박자: the song's tempo and meter, set and undone; the latest wins in any order; nonsense is set aside", async () => {
  const { SongDoc, tempoOps, invertSongOps } = await import("../src/core/song.js");
  const { Clock } = await import("../src/core/crdt.js");
  const song = new SongDoc();
  const clock = new Clock("a");
  const run = (made) => { for (const op of made.ops) song.apply(op); return made; };
  assert.equal(song.tempo(), null);
  const set = run(tempoOps(clock, song, { bpm: 96, beats: 3, unit: 4 }, "m1"));
  assert.deepEqual(song.tempo(), { bpm: 96, beats: 3, unit: 4 });
  const again = run(tempoOps(clock, song, { bpm: 120, beats: 6, unit: 8 }, "m1"));
  for (const op of invertSongOps(song, clock, again.atoms, "undo")) song.apply(op);
  assert.deepEqual(song.tempo(), { bpm: 96, beats: 3, unit: 4 });
  for (const op of invertSongOps(song, clock, set.atoms, "undo")) song.apply(op);
  assert.equal(song.tempo(), null, "undo all the way: no tempo");
  const other = new SongDoc();
  const ops = [...set.ops, ...again.ops].reverse();
  for (const op of ops) other.apply(op);
  assert.deepEqual(other.tempo(), { bpm: 120, beats: 6, unit: 8 }, "arriving out of order, the later still wins");
  assert.equal(song.apply({ t: "tempo", id: clock.next(), bpm: 999, beats: 4, unit: 4, by: "m1" }), "unknown");
});

test("a clip may take a colour of its own (a people colour, 0-7); null is the recorder's again; undo puts back what it was", () => {
  const { song, clock, commit, src } = setup();
  const made = addClipOps(clock, song, { src, row: 0, start: 0, length: 1600, by: "m1", at: 1 });
  commit(made.ops);
  const id = song.layout()[0].id;
  assert.equal(song.clip(id).tint ?? null, null, "no colour of its own at first");
  const set = setClipOps(clock, song, id, { tint: 3 });
  commit(set.ops);
  assert.equal(song.clip(id).tint, 3);
  commit(invertSongOps(song, clock, set.atoms, "undo"));
  assert.equal(song.clip(id).tint, null, "undo: the recorder's colour again (null, not a missing value)");
  commit(setClipOps(clock, song, id, { tint: null }).ops);
  assert.equal(song.clip(id).tint, null);
  for (const bad of [8, -1, 1.5, "red"]) {
    const before = song.clip(id).tint;
    song.apply({ t: "cset", id: clock.next(), c: id, f: { tint: bad } });
    assert.equal(song.clip(id).tint, before, "refused: " + bad);
  }
});

test("each clip may have its own speed: at 2× it is half as long on the timeline, its notes come twice as fast, its sound is read twice as fast; split keeps the speed and cuts in the right place", async () => {
  const { CLIP_SPEEDS, clipSpan } = await import("../src/core/song.js");
  assert.deepEqual(CLIP_SPEEDS, [1, 1.5, 2, 3, 0.5]);
  const { song, clock, commit, src } = setup();
  commit(addClipOps(clock, song, { src, row: 0, start: 1000, length: 1600, by: "m1", at: 1 }).ops);
  const id = song.layout()[0].id;
  commit(setClipOps(clock, song, id, { speed: 2 }).ops);
  const clip = song.layout()[0];
  assert.equal(clip.speed, 2);
  assert.equal(clipSpan(clip), 800, "half as long");
  assert.equal(song.end(), 1800);
  const notes = song.noteEvents(0, 10000);
  assert.deepEqual(notes.map((n) => [n.at, n.d]), NOTES.map((n) => [1000 + Math.round(n.t * 1000) / 2, Math.round(n.d * 1000) / 2]), "notes twice as fast");
  const [seg] = song.audioSegments(1200, 10000, { ongoing: true });
  assert.deepEqual([seg.at, seg.d, seg.offset, seg.speed], [1200, 600, 400, 2], "200 ms of song time in is 400 ms of sound in");
  // A clip after it on the same row fits where the faster clip now ends.
  assert.equal(song.freeRow(1800, 500, 0), 0);
  // Split at 1400 (400 ms of song time in = 800 ms of sound): both halves keep 2×.
  const cut = splitClipOps(clock, song, id, 1400, "m1");
  commit(cut.ops);
  const [front, back] = song.layout();
  assert.deepEqual([front.length, front.speed, back.start, back.offset, back.length, back.speed], [800, 2, 1400, 800, 800, 2]);
  for (const bad of [0, 4, 1.2, "2"]) {
    song.apply({ t: "cset", id: clock.next(), c: front.id, f: { speed: bad } });
    assert.equal(song.clip(front.id).speed, 2, "refused: " + bad);
  }
});

test("the nearest gap on a row where a clip of some length fits: against its neighbour, never over it", async () => {
  const { SongDoc, sourceOp, addClipOps } = await import("../src/core/song.js");
  const { Clock } = await import("../src/core/crdt.js");
  const song = new SongDoc();
  const clock = new Clock("a");
  const src = sourceOp(clock, song, { duration: 10, notes: [], peaks: "", by: "m", at: 1 });
  song.apply(src);
  const add = (start, length, row = 0) => { const made = addClipOps(clock, song, { src: src.id, row, start, length, by: "m", at: 1 }); made.ops.forEach((op) => song.apply(op)); return made.id; };
  add(1000, 2000); // 1-3 s
  add(5000, 1000); // 5-6 s
  assert.equal(song.nearestGap(3500, 1000, 0, null, 3000), 3500, "free where it is");
  assert.equal(song.nearestGap(2500, 1000, 0, null, 3000), 3000, "slides right, against the end of the first");
  assert.equal(song.nearestGap(800, 1000, 0, null, 3000), 0, "slides left, ending where the first starts");
  assert.equal(song.nearestGap(4500, 1500, 0, null, 3000), 3500, "between the two, against the start of the second (the nearer side)");
  assert.equal(song.nearestGap(4600, 2500, 0, null, 400), null, "nothing near enough: null");
  assert.equal(song.nearestGap(1500, 1000, 1, null, 3000), 1500, "another row is free");
  const moving = add(8000, 1000);
  assert.equal(song.nearestGap(8200, 1000, 0, moving, 3000), 8200, "the moving clip itself is not in the way");
});

// ---- 화음: notes of the harmony (the owner: "화음으로 쌓는 구조고 화음을 버릴 수도 있고 변경 가능하며") ----

test("a sound keeps which of its notes are harmony; a clip can leave them out and take them back", async () => {
  const { packNote, unpackNote, noteInSeconds } = await import("../src/core/song.js");
  const song = new SongDoc();
  const clock = new Clock("a");
  const commit = (ops) => { for (const op of ops) song.apply(op); };
  const notes = [{ t: 0, d: 1, p: 67, v: 0.8 }, { t: 0, d: 1, p: 60, v: 0.5, h: true }, { t: 1, d: 0.5, p: 69, v: 0.8 }];
  const src = sourceOp(clock, song, { duration: 2, notes, peaks: "", by: "m1", at: 1 });
  assert.deepEqual(src.notes, [[0, 1000, 67, 80], [0, 1000, 60, 50, 1], [1000, 500, 69, 80]], "a fifth 1 marks harmony");
  commit([src]);
  assert.deepEqual(song.notesOf(src.id).map((n) => [n.p, !!n.h]), [[60, true], [67, false], [69, false]]);
  assert.equal(song.hasHarmony(src.id), true);
  const clip = addClipOps(clock, song, { src: src.id, row: 0, start: 0, length: 2000, by: "m1", at: 2 });
  commit(clip.ops);
  assert.deepEqual(song.noteEvents(0, 2000).map((e) => e.p).sort(), [60, 67, 69], "harmony sounds with the tune");
  const off = setClipOps(clock, song, clip.id, { chords: false });
  commit(off.ops);
  assert.deepEqual(song.noteEvents(0, 2000).map((e) => e.p).sort(), [67, 69], "left out: only the tune");
  assert.equal(song.layout()[0].chords, false);
  commit(invertSongOps(song, clock, off.atoms, "undo"));
  assert.deepEqual(song.noteEvents(0, 2000).map((e) => e.p).sort(), [60, 67, 69], "undo brings the harmony back");
  // A harmony note can be made part of the tune (and back) like any other change to a note.
  const { noteSetOps } = await import("../src/core/song.js");
  commit(noteSetOps(clock, song, src.id, "1", { h: false }).ops);
  assert.equal(song.hasHarmony(src.id), false);
  // Packing and unpacking keep the mark.
  assert.deepEqual(packNote({ t: 0.5, d: 0.25, p: 60, v: 0.5, h: true }), [500, 250, 60, 50, 1]);
  assert.deepEqual(unpackNote([500, 250, 60, 50, 1]), { t: 0.5, d: 0.25, p: 60, v: 0.5, h: true });
  assert.deepEqual(unpackNote([500, 250, 60, 50]), { t: 0.5, d: 0.25, p: 60, v: 0.5 });
  assert.deepEqual(noteInSeconds({ t: 500, d: 250, p: 60, v: 0.5, h: true, key: "0" }), { t: 0.5, d: 0.25, p: 60, v: 0.5, h: true });
});

test("a note marked with anything but 1 is not taken; older four-number notes still are", () => {
  const song = new SongDoc();
  const ok = { t: "src", id: "1@a", dur: 1000, notes: [[0, 500, 60, 80], [0, 500, 64, 80, 1]], peaks: "", by: "m1", at: 1 };
  assert.equal(song.apply(ok), "applied");
  const bad = { t: "src", id: "2@a", dur: 1000, notes: [[0, 500, 60, 80, 2]], peaks: "", by: "m1", at: 1 };
  assert.notEqual(song.apply(bad), "applied");
});

test("a take plays what was sung (부른 그대로) and keeps the keys meant beside it; 음 다듬기 moves to them and back, for everyone, one undo step", async () => {
  // The owner's own take (21 November): sung plainly, 81 of 83 notes are the voice's own; the keys
  // meant in the take's key, 51. So what was sung plays, and the keys meant are a tool (음 다듬기).
  const { SongDoc, sourceOp, tonalOps, invertSongOps, noteInSeconds } = await import("../src/core/song.js");
  const { Clock } = await import("../src/core/crdt.js");
  const song = new SongDoc();
  const clock = new Clock("a");
  const notes = [
    { t: 0, d: 0.3, p: 57, v: 0.8 },
    { t: 0.4, d: 0.3, p: 60, v: 0.8, s: 59 },
    { t: 0.8, d: 0.3, p: 62, v: 0.8, s: 61 },
    { t: 1.2, d: 0.3, p: 64, v: 0.8 },
  ];
  const src = sourceOp(clock, song, { duration: 1.6, notes, peaks: "", by: "m1", at: 1, scale: { tonic: 9, minor: true } });
  assert.deepEqual(src.sung, [[1, 59], [2, 61]], "only the notes that differ");
  assert.deepEqual(src.scale, [9, 1]);
  song.apply(src);
  assert.deepEqual(song.notesOf(src.id).map((n) => n.p), [57, 59, 61, 64], "what was sung plays first");
  assert.deepEqual(song.notesOf(src.id).map((n) => n.meant ?? null), [null, 60, 62, null]);
  assert.deepEqual(song.scaleOf(src.id), { tonic: 9, minor: true });
  assert.equal(song.tonalState(src.id), "sung");
  const tidy = tonalOps(clock, song, src.id, true);
  song.applyAll(tidy.ops);
  assert.deepEqual(song.notesOf(src.id).map((n) => n.p), [57, 60, 62, 64], "음 다듬기: the keys meant");
  assert.equal(song.tonalState(src.id), "tonal");
  // A note edited by hand is left as it is by the switch.
  song.applyAll([{ t: "nfix", id: clock.next(), src: src.id, n: "2", f: { p: 65 } }]);
  song.applyAll(tonalOps(clock, song, src.id, false).ops);
  assert.deepEqual(song.notesOf(src.id).map((n) => n.p), [57, 59, 65, 64], "back to what was sung, the hand edit kept");
  // Undo of 음 다듬기, on a fresh copy: one step back to what was sung.
  const other = new SongDoc();
  other.apply(src);
  other.applyAll(tidy.ops);
  other.applyAll(invertSongOps(other, clock, tidy.atoms, "undo"));
  assert.deepEqual(other.notesOf(src.id).map((n) => n.p), [57, 59, 61, 64]);
  // A copy (the clipboard) plays what was sung too and keeps the keys meant for 음 다듬기; a tidied copy stays tidied.
  const copy = other.notesOf(src.id).map(noteInSeconds);
  assert.deepEqual(copy.map((n) => [n.p, n.s ?? null]), [[57, null], [60, 59], [62, 61], [64, null]]);
  const third = new SongDoc();
  third.apply(src);
  third.applyAll(tonalOps(clock, third, src.id, true).ops);
  assert.deepEqual(third.notesOf(src.id).map(noteInSeconds).map((n) => [n.p, n.s ?? null]), [[57, null], [60, null], [62, null], [64, null]], "a tidied copy plays tidied");
  // Nonsense in the new fields sets the op aside; an old take without them is as before.
  const bad = new SongDoc();
  assert.equal(bad.apply({ ...src, id: "77@z", sung: [[9, 59]] }), "unknown", "an index past the notes");
  const old = new SongDoc();
  const plain = { ...src };
  delete plain.sung;
  delete plain.scale;
  old.apply(plain);
  assert.equal(old.tonalState(src.id), null);
  assert.equal(old.scaleOf(src.id), null);
});

test("a cut that falls inside a note just beside its edge goes onto the edge (no sliver in either half); a cut in a rest stays", async () => {
  const { SongDoc, sourceOp, addClipOps, splitClipOps } = await import("../src/core/song.js");
  const { Clock } = await import("../src/core/crdt.js");
  const song = new SongDoc();
  const clock = new Clock("a");
  const src = sourceOp(clock, song, { duration: 2, notes: [{ t: 0.1, d: 0.45, p: 60, v: 0.8 }, { t: 0.55, d: 0.45, p: 62, v: 0.8 }, { t: 1.2, d: 0.5, p: 64, v: 0.8 }], peaks: "", by: "m1", at: 1 });
  song.apply(src);
  const clip = addClipOps(clock, song, { src: src.id, row: 0, start: 0, length: 2000, by: "m1", at: 1 });
  song.applyAll(clip.ops);
  const near = splitClipOps(clock, song, clip.id, 530, "m1");
  song.applyAll(near.ops);
  assert.equal(song.clip(clip.id).length, 550, "24 ms before the next note: cut where it starts");
  const rest = splitClipOps(clock, song, near.id, 1100, "m1");
  song.applyAll(rest.ops);
  assert.equal(song.clip(rest.id).offset, 1100, "in the rest between notes: cut where asked");
});
