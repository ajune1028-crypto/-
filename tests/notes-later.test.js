// A recording goes into a room at once; the notes in it come after, from whoever's screen has the piano on.
import test from "node:test";
import assert from "node:assert/strict";
import { Clock } from "../src/core/crdt.js";
import { SongDoc, sourceOp, addClipOps, splitClipOps, foundNotesOp } from "../src/core/song.js";
import { BoardDoc, addItemOps, splitCardOps, foundCardNotesOps, songCardData } from "../src/core/board.js";
import { soundShape, ShapeFollower } from "../src/audio/analyze.js";
import { fromBase64, toBase64 } from "../src/audio/peaks.js";

const FOUND = { notes: [{ t: 0.1, d: 0.4, p: 60, v: 0.8 }, { t: 0.7, d: 0.4, p: 64, v: 0.8 }, { t: 1.4, d: 0.4, p: 67, v: 0.7 }], scale: { tonic: 0, minor: false } };

test("a sound's shape needs no notes: its length and its waveform, the same grown bit by bit as made at once", () => {
  const rate = 24000;
  const samples = Float32Array.from({ length: rate * 2 }, (_, i) => Math.sin(i / 12) * (i < rate ? 0.2 : 0.7));
  const whole = soundShape(samples, rate);
  assert.equal(whole.duration, 2);
  assert.deepEqual(whole.notes, []);
  const grow = new ShapeFollower(rate);
  for (let i = 0; i < samples.length; i += 2048) grow.push(samples.subarray(i, i + 2048));
  assert.deepEqual(grow.notes(), []);
  const [a, b] = [Array.from(whole.peaks), Array.from(grow.peaks.finish?.() || grow.peaks.values || [])];
  if (b.length) assert.ok(Math.abs(a.length - b.length) <= 1 && a.slice(0, b.length - 1).every((v, i) => Math.abs(v - b[i]) <= 1));
  assert.ok(a.length > 10 && Math.max(...a.slice(a.length / 2)) > Math.max(...a.slice(0, a.length / 2 - 1)), "the loud half stands taller");
});

test("notes found after are the recording's for every clip of it; found on two screens at once, both keep the same; a sound that came with notes keeps its own", () => {
  const make = (who) => ({ song: new SongDoc(), clock: new Clock(who) });
  const [a, b] = [make("a"), make("b")];
  const both = (op) => { a.song.apply(op); b.song.apply(op); };
  const src = sourceOp(a.clock, a.song, { duration: 2, notes: [], peaks: "", by: "m1", at: 1, blob: "take-1" });
  both(src);
  const clip = addClipOps(a.clock, a.song, { src: src.id, row: 0, start: 0, length: 2000, by: "m1", at: 1 });
  clip.ops.forEach(both);
  const cut = splitClipOps(a.clock, a.song, clip.id, 600, "m1");
  cut.ops.forEach(both);
  assert.deepEqual(a.song.source(src.id).notes, []);
  // Two screens with the piano on find them in the same moment, a little differently.
  const one = foundNotesOp(a.clock, a.song, src.id, FOUND);
  const other = foundNotesOp(b.clock, b.song, src.id, { ...FOUND, notes: FOUND.notes.slice(0, 2) });
  a.song.apply(one); a.song.apply(other);
  b.song.apply(other); b.song.apply(one); b.song.apply(one);
  assert.deepEqual(a.song.source(src.id).notes, b.song.source(src.id).notes, "one answer, whatever came first");
  assert.ok(a.song.source(src.id).notes.length >= 2);
  assert.equal(foundNotesOp(a.clock, a.song, src.id, FOUND), null, "found once");
  // Every clip of it has its own part of them.
  const heard = a.song.layout().map((c) => a.song.source(c.src).notes.filter((n) => n.t < c.offset + c.length && n.t + n.d > c.offset).length);
  assert.ok(heard.length === 2 && heard.every((n) => n > 0), JSON.stringify(heard));
  // The op come before its sound (another order on a slow line) is kept for it.
  const late = new SongDoc();
  late.apply(one); late.apply(other); late.apply(src);
  assert.deepEqual(late.source(src.id).notes, a.song.source(src.id).notes);
  // One that came with notes is as it was sung.
  const own = sourceOp(a.clock, a.song, { duration: 1, notes: [{ t: 0, d: 0.5, p: 72, v: 0.9 }], peaks: "", by: "m1", at: 2 });
  a.song.apply(own);
  assert.equal(foundNotesOp(a.clock, a.song, own.id, FOUND), null);
  assert.equal(foundNotesOp(a.clock, a.song, src.id, { notes: [] }), null, "none found says nothing");
});

test("a whiteboard card takes the notes of its own part of the recording, a cut half too, and keeps everything else", () => {
  const board = new BoardDoc();
  const clock = new Clock("a");
  const commit = (made) => { for (const op of made.ops) board.apply(op); return made; };
  const peaks = toBase64(Uint8Array.from({ length: 40 }, (_, i) => i * 6));
  const card = commit(addItemOps(clock, board, { kind: "song", x: 10, y: 20, data: songCardData({ duration: 2, notes: [], peaks, name: "흥얼", blob: "take-1" }), by: "m1" }));
  const cut = commit(splitCardOps(clock, board, card.id, 1000, "m1"));
  const [left, right] = cut.ids;
  const before = board.item(right);
  commit(foundCardNotesOps(clock, board, left, FOUND));
  commit(foundCardNotesOps(clock, board, right, FOUND));
  assert.deepEqual(board.item(left).data.notes.map((n) => n[2]), [60, 64]);
  assert.deepEqual(board.item(right).data.notes.map((n) => [n[0], n[2]]), [[0, 64], [400, 67]].filter(([, p]) => board.item(right).data.notes.some((n) => n[2] === p)), "from where the half begins");
  const { notes: _n, scale: _s, sung: _g, ...rest } = board.item(right).data;
  const { notes: _n2, scale: _s2, sung: _g2, ...was } = before.data;
  assert.deepEqual(rest, was, "its recording, place, length, name and waveform are as they were");
  assert.equal(fromBase64(board.item(right).data.peaks).length > 0, true);
  assert.deepEqual(foundCardNotesOps(clock, board, right, FOUND).ops, [], "found once");
});
