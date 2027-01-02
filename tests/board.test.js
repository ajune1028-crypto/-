import test from "node:test";
import assert from "node:assert/strict";
import { Clock } from "../src/core/crdt.js";
import { BoardDoc, addItemOps, setItemOps, removeItemOps, linkOps, unlinkOps, invertBoardOps, playOrder, ORDER_COLORS, songCardData, boardSong, splitCardOps, saveSlotOps, useSlotOps, cardsSong } from "../src/core/board.js";
import { rng, shuffle } from "./helpers.js";
import { toBase64 } from "../src/core/b64.js";

const NOTES = [{ t: 0, d: 0.4, p: 60, v: 0.8 }, { t: 0.5, d: 0.4, p: 64, v: 0.8 }];

function setup() {
  const board = new BoardDoc();
  const clock = new Clock("a");
  const commit = (made) => { for (const op of made.ops) board.apply(op); return made; };
  const song = (x, y = 0) => commit(addItemOps(clock, board, { kind: "song", x, y, data: songCardData({ duration: 1, notes: NOTES, peaks: "", name: "흥얼" }), by: "m1" }));
  const note = (x, y = 0, text = "메모") => commit(addItemOps(clock, board, { kind: "note", x, y, data: { text }, by: "m1" }));
  return { board, clock, commit, song, note };
}

test("cards are placed, moved and removed; the last move wins", () => {
  const { board, clock, commit, note } = setup();
  const a = note(100, 50);
  assert.deepEqual(board.items().map((i) => [i.kind, i.x, i.y, i.text]), [["note", 100, 50, "메모"]]);
  commit(setItemOps(clock, board, a.id, { x: 300, y: 80 }));
  commit(setItemOps(clock, board, a.id, { text: "가사 첫 줄" }));
  assert.deepEqual(board.items().map((i) => [i.x, i.y, i.text]), [[300, 80, "가사 첫 줄"]]);
  const gone = commit(removeItemOps(clock, board, a.id));
  assert.equal(board.items().length, 0);
  commit({ ops: invertBoardOps(board, clock, gone.atoms, "undo") });
  assert.equal(board.items().length, 1);
});

test("without lines, song cards play from the leftmost", () => {
  const { board, song } = setup();
  const right = song(500);
  const left = song(-200);
  const mid = song(100);
  assert.deepEqual(playOrder(board).map((s) => s.id), [left.id, mid.id, right.id]);
});

test("잇기 lines set the order; each line has its number and a rainbow colour in turn", () => {
  const { board, clock, commit, song } = setup();
  const a = song(500);
  const b = song(0);
  const c = song(250);
  const d = song(-300);
  commit(linkOps(clock, board, a.id, b.id, "m1"));
  commit(linkOps(clock, board, b.id, c.id, "m1"));
  // The chain a→b→c starts further right than d, so d plays first, then the chain.
  assert.deepEqual(playOrder(board).map((s) => s.id), [d.id, a.id, b.id, c.id]);
  const lines = board.links();
  // (Their numbers are the songs' own: d plays first, so the way from it to a is 1, though nobody joined them.)
  assert.deepEqual(lines.map((l) => [l.n, l.color]), [[2, ORDER_COLORS[1]], [3, ORDER_COLORS[2]]]);
  assert.deepEqual([ORDER_COLORS.length, ORDER_COLORS[7] === ORDER_COLORS[0]], [12, false], "빨주노초파남보, 그 사이의 색 넷, 검");
});

test("a line to a card already in a chain, or back to itself, is refused", () => {
  const { board, clock, commit, song } = setup();
  const a = song(0);
  const b = song(100);
  commit(linkOps(clock, board, a.id, b.id, "m1"));
  assert.equal(linkOps(clock, board, a.id, a.id, "m1").ops.length, 0);
  assert.equal(linkOps(clock, board, b.id, a.id, "m1").ops.length, 0, "no loops");
});

test("removing a line, or a card, breaks the chain there; undo brings it back", () => {
  const { board, clock, commit, song } = setup();
  const a = song(300);
  const b = song(0);
  const line = commit(linkOps(clock, board, a.id, b.id, "m1"));
  assert.deepEqual(playOrder(board).map((s) => s.id), [a.id, b.id]);
  const cut = commit(unlinkOps(clock, board, board.links()[0].id));
  assert.deepEqual(playOrder(board).map((s) => s.id), [b.id, a.id]);
  commit({ ops: invertBoardOps(board, clock, cut.atoms, "undo") });
  assert.deepEqual(playOrder(board).map((s) => s.id), [a.id, b.id]);
  commit({ ops: invertBoardOps(board, clock, line.atoms, "undo") });
  assert.equal(board.links().length, 0);
});

test("the cards in order become one song to play, one after another", () => {
  const { board, clock, commit, song } = setup();
  const a = song(300);
  const b = song(0);
  commit(linkOps(clock, board, a.id, b.id, "m1"));
  const s = boardSong(board);
  const clips = s.layout();
  assert.deepEqual(clips.map((c) => [c.start, c.length]), [[0, 1000], [1000, 1000]]);
  assert.deepEqual(s.noteEvents(0, 5000).map((e) => [e.at, e.p]), [[0, 60], [500, 64], [1000, 60], [1500, 64]]);
});

test("devices that get the same board ops in any order agree", () => {
  const { board, clock, commit, song, note } = setup();
  const all = [];
  const keep = (made) => { all.push(...made.ops); return made; };
  const a = keep(song(0));
  const b = keep(song(200));
  const c = keep(note(50, 300));
  keep(commit(setItemOps(clock, board, c.id, { x: 90 })));
  keep(commit(linkOps(clock, board, a.id, b.id, "m1")));
  keep(commit(setItemOps(clock, board, a.id, { y: 40 })));
  const want = JSON.stringify({ items: board.items(), links: board.links() });
  const r = rng(2);
  for (let k = 0; k < 15; k++) {
    const other = new BoardDoc();
    for (const op of shuffle(r, [...all, ...all.slice(0, 2)])) other.apply(op);
    assert.equal(JSON.stringify({ items: other.items(), links: other.links() }), want);
  }
});

test("ops that make no sense are set aside", () => {
  const board = new BoardDoc();
  for (const bad of [
    { t: "item", id: "1@a", kind: "rocket", x: 0, y: 0, data: {}, by: "m", at: 1 },
    { t: "item", id: "2@a", kind: "note", x: "far", y: 0, data: { text: "x" }, by: "m", at: 1 },
    { t: "iset", id: "3@a", i: "1@a", f: { colour: 1 } },
    { t: "link", id: "4@a", a: "x", b: "1@a", by: "m" },
  ]) assert.equal(board.apply(bad), "unknown");
});

// ---- 노래 모드 on the board (14 November, night) ----------------------------------

const card = (seconds, notes = NOTES) => songCardData({ duration: seconds, notes, peaks: "", name: "흥얼" });

test("a song card is as wide as its song is long: 60 px a second, from 120 to 960", () => {
  const { board, clock, commit } = setup();
  const widths = [1, 4, 30].map((s) => board.item(commit(addItemOps(clock, board, { kind: "song", x: 0, y: s * 100, data: card(s), by: "m1" })).id).w);
  assert.deepEqual(widths, [120, 240, 960]);
});

test("a song card's notes can be changed and the card muted; undo puts both back; bad notes are refused", () => {
  const { board, clock, commit, song } = setup();
  const a = song(0);
  const edited = { ...board.item(a.id).data, notes: [[0, 300, 62, 80], [500, 400, 64, 80]] };
  const set = commit(setItemOps(clock, board, a.id, { data: edited, muted: true }));
  assert.deepEqual(board.item(a.id).data.notes, [[0, 300, 62, 80], [500, 400, 64, 80]]);
  assert.equal(board.item(a.id).muted, true);
  commit({ ops: invertBoardOps(board, clock, set.atoms, "undo") });
  assert.deepEqual(board.item(a.id).data.notes, [[0, 400, 60, 80], [500, 400, 64, 80]]);
  assert.equal(board.item(a.id).muted, false);
  board.apply({ t: "iset", id: clock.next(), i: a.id, f: { data: { dur: 1000, peaks: "", notes: [[0, 0, 300, 80]] } } });
  assert.deepEqual(board.item(a.id).data.notes[0], [0, 400, 60, 80], "a note with no length and pitch 300 is refused");
});

test("splitting a song card makes two at the cut and keeps its place in the order; undo joins it again", () => {
  const { board, clock, commit, song } = setup();
  const first = song(0);
  const b = song(300);
  const c = song(600);
  commit(linkOps(clock, board, first.id, b.id, "m1"));
  commit(linkOps(clock, board, b.id, c.id, "m1"));
  const made = commit(splitCardOps(clock, board, b.id, 450, "m1"));
  const [left, right] = made.ids.map((id) => board.item(id));
  assert.deepEqual([left.data.dur, right.data.dur], [450, 550]);
  assert.deepEqual(left.data.notes, [[0, 400, 60, 80]], "notes before the cut");
  assert.deepEqual(right.data.notes, [[50, 400, 64, 80]], "notes after it, from the cut");
  assert.equal(left.x, 300);
  assert.ok(right.x > left.x + left.w, "the right part stands to the right");
  assert.deepEqual(playOrder(board).map((i) => i.id), [first.id, left.id, right.id, c.id], "the halves keep the place in the order");
  commit({ ops: invertBoardOps(board, clock, made.atoms, "undo") });
  assert.deepEqual(playOrder(board).map((i) => i.id), [first.id, b.id, c.id]);
  assert.deepEqual(splitCardOps(clock, board, b.id, 20, "m1").ops, [], "no cut right at the edge");
});

test("a muted card is silent when the board plays", () => {
  const { board, clock, commit, song } = setup();
  const a = song(0);
  song(300);
  commit(setItemOps(clock, board, a.id, { muted: true }));
  const s = boardSong(board);
  assert.deepEqual(s.layout().map((c) => c.muted), [true, false]);
});

test("order slots: save the lines, change them, bring a slot back, undo it; saves merge in any order", () => {
  const board = new BoardDoc();
  const clock = new Clock("a");
  const log = [];
  const commit = (made) => { for (const op of made.ops) { board.apply(op); log.push(op); } return made; };
  const song = (x) => commit(addItemOps(clock, board, { kind: "song", x, y: 0, data: card(1), by: "m1" }));
  const [a, b, c] = [song(0), song(300), song(600)];
  commit(linkOps(clock, board, a.id, b.id, "m1"));
  commit(linkOps(clock, board, b.id, c.id, "m1"));
  const one = commit(saveSlotOps(clock, board, 1, "m1"));
  for (const l of board.links()) commit(unlinkOps(clock, board, l.id));
  commit(linkOps(clock, board, c.id, a.id, "m1"));
  commit(saveSlotOps(clock, board, 2, "m1"));
  assert.deepEqual(board.slots().map((s) => [s.n, s.pairs.length]), [[1, 2], [2, 1]]);
  const back = commit(useSlotOps(clock, board, 1, "m1"));
  assert.deepEqual(board.links().map((l) => [l.a, l.b]), [[a.id, b.id], [b.id, c.id]]);
  commit({ ops: invertBoardOps(board, clock, back.atoms, "undo") });
  assert.deepEqual(board.links().map((l) => [l.a, l.b]), [[c.id, a.id]]);
  // Another device saves slot 1 later; whichever order the saves arrive in, the later one wins.
  const later = { t: "slot", id: clock.next(), n: 1, pairs: [[c.id, b.id]], by: "m2" };
  const other = new BoardDoc();
  for (const op of shuffle(rng(7), [...log, later])) other.apply(op);
  board.apply(later);
  assert.deepEqual(other.slots(), board.slots());
  assert.deepEqual(board.slots()[0].pairs, [[c.id, b.id]]);
  void one;
});

test("one card alone is a song of its own, for hearing just it", () => {
  const { board, song } = setup();
  song(0);
  const b = song(300);
  const alone = cardsSong([board.item(b.id)]);
  assert.deepEqual(alone.layout().map((c) => [c.start, c.length]), [[0, 1000]]);
  assert.equal(alone.end(), 1000);
});

test("올가미: a loop drawn round cards plays only those, in order; it closes itself, moves, comes off, all undoable, in any order", async () => {
  const { lassoOps, moveLassoOps, removeLassoOps, lassoOrder } = await import("../src/core/board.js");
  const board = new BoardDoc();
  const clock = new Clock("a");
  const log = [];
  const commit = (made) => { for (const op of made.ops) { board.apply(op); log.push(op); } return made; };
  const song = (x, y = 0) => commit(addItemOps(clock, board, { kind: "song", x, y, data: card(1), by: "m1" }));
  const [a, b, c] = [song(0), song(200), song(600)];
  // An open stroke round the first two (its end does not meet its start).
  const loop = commit(lassoOps(clock, board, [-20, -20, 380, -20, 380, 120, -20, 120, -20, 40], "m1"));
  assert.deepEqual(board.lassos().map((l) => l.id), [loop.id]);
  assert.deepEqual(lassoOrder(board, loop.id).map((i) => i.id), [a.id, b.id], "only what is inside, left first");
  commit(linkOps(clock, board, b.id, a.id, "m1"));
  assert.deepEqual(lassoOrder(board, loop.id).map((i) => i.id), [b.id, a.id], "the order lines count inside too");
  const moved = commit(moveLassoOps(clock, board, loop.id, 400, 0));
  assert.deepEqual(lassoOrder(board, loop.id).map((i) => i.id), [c.id], "moved over the third");
  commit({ ops: invertBoardOps(board, clock, moved.atoms, "undo") });
  assert.deepEqual(lassoOrder(board, loop.id).map((i) => i.id), [b.id, a.id]);
  const gone = commit(removeLassoOps(clock, board, loop.id));
  assert.equal(board.lassos().length, 0);
  commit({ ops: invertBoardOps(board, clock, gone.atoms, "undo") });
  assert.equal(board.lassos().length, 1);
  const other = new BoardDoc();
  for (const op of shuffle(rng(5), log)) other.apply(op);
  assert.deepEqual(other.lassos(), board.lassos());
  assert.deepEqual(lassoOps(clock, board, [0, 0, 10, 10], "m1").ops, [], "too small to be a loop");
});

test("올가미 closes the shortest way: a crossing keeps the loop, a near end trims the lead-in, an open end joins the start", async () => {
  const { lassoOps } = await import("../src/core/board.js");
  const board = new BoardDoc();
  const clock = new Clock("a");
  const loopOf = (stroke) => {
    const made = lassoOps(clock, board, stroke, "m1");
    for (const op of made.ops) board.apply(op);
    return board.lassos().find((l) => l.id === made.id).pts;
  };
  // The end runs across the beginning: the tails go.
  assert.deepEqual(loopOf([50, -30, 50, 200, 250, 200, 250, 0, -30, 0]), [50, 0, 50, 200, 250, 200, 250, 0]);
  // Never closed (a C): the end joins the start.
  assert.deepEqual(loopOf([0, 0, 300, 0, 300, 200, 0, 200, 0, 120]), [0, 0, 300, 0, 300, 200, 0, 200, 0, 120]);
  // A "6": the end comes back near the middle of the stroke, not the start.
  assert.deepEqual(loopOf([-200, 100, 0, 100, 0, 0, 200, 0, 200, 200, 10, 110]), [0, 100, 0, 0, 200, 0, 200, 200, 10, 110]);
});

test("photo cards: a small picture stands on the board, moves and goes like any card, and never plays; a bad picture is set aside", async () => {
  const { orderColor, PASTEL_COLORS } = await import("../src/core/board.js");
  const { board, clock, commit, song } = setup();
  const src = "data:image/jpeg;base64," + "A".repeat(400);
  const pic = commit(addItemOps(clock, board, { kind: "photo", x: 10, y: 20, data: { src, w: 640, h: 480 }, by: "m1" }));
  assert.deepEqual(board.items().map((i) => [i.kind, i.x, i.w, i.data.w]), [["photo", 10, 200, 640]]);
  const s = song(300);
  assert.deepEqual(playOrder(board).map((i) => i.id), [s.id], "photos do not play");
  commit(setItemOps(clock, board, pic.id, { x: 50 }));
  assert.equal(board.item(pic.id).x, 50);
  for (const data of [{ src: "javascript:alert(1)", w: 1, h: 1 }, { src: "data:image/svg+xml;base64,AAAA", w: 1, h: 1 }, { src, w: 0, h: 10 }, { src: "data:image/png;base64," + "A".repeat(70000), w: 10, h: 10 }]) {
    assert.equal(board.apply({ t: "item", id: clock.next(), kind: "photo", x: 0, y: 0, data, by: "m1", at: 1 }), "unknown", JSON.stringify(data).slice(0, 60));
  }
  // Order lines: 무지개 by default, 파스텔, or one colour of the person's own; then around again.
  assert.equal(orderColor(1, "rainbow"), ORDER_COLORS[0]);
  // Twelve go round once, the last of them black; from the thirteenth on it begins again ("13부터는 그냥 다시 숫자만 하고.. 색깔 다시 반복").
  for (const [style, list] of [["rainbow", ORDER_COLORS], ["pastel", PASTEL_COLORS]]) {
    assert.equal(new Set(Array.from({ length: 12 }, (_, i) => orderColor(i + 1, style))).size, 12, "no two alike in one round");
    for (let n = 13; n <= 30; n++) assert.equal(orderColor(n, style), list[(n - 1) % 12]);
    assert.equal(orderColor(13, style), orderColor(1, style));
  }
  assert.equal(orderColor(12, "rainbow"), "#2b2b30");
  assert.equal(orderColor(2, "pastel"), PASTEL_COLORS[1]);
  assert.equal(orderColor(5, "mine", "#123456"), "#123456");
  // Or any colour from the wheel, the same for every line; without one yet, 무지개.
  assert.equal(orderColor(3, "own", "#123456", "#AB12CD"), "#ab12cd");
  assert.equal(orderColor(3, "own", "#123456", null), ORDER_COLORS[2]);
  assert.equal(orderColor(3, "own", "#123456", "red; x"), ORDER_COLORS[2], "only a colour");
});

test("plain text on the board takes a colour and a size; a loop finds every card inside it, of any kind", async () => {
  const { itemsInLoop, lassoOps } = await import("../src/core/board.js");
  const { board, clock, commit, note, song } = setup();
  const t = note(0, 0, "가사");
  commit(setItemOps(clock, board, t.id, { color: "blue", size: 3 }));
  assert.deepEqual([board.item(t.id).color, board.item(t.id).size], ["blue", 3]);
  assert.equal(board.apply({ t: "iset", id: clock.next(), i: t.id, f: { color: "pink" } }), "unknown", "only the ink colours");
  assert.equal(board.apply({ t: "iset", id: clock.next(), i: t.id, f: { size: 9 } }), "unknown");
  const s1 = song(300);
  const far = note(2000, 0, "멀리");
  const loop = commit(lassoOps(clock, board, [-50, -50, 700, -50, 700, 200, -50, 200], "m1"));
  assert.deepEqual(itemsInLoop(board, loop.id).map((i) => i.id).sort(), [t.id, s1.id].sort());
  void far;
});

test("a card may take a people colour (tint 0-7, null = whoever placed it); a loop has a colour too; undo puts each back", async () => {
  const { board, clock, commit, song, note } = setup();
  const { tintLassoOps, lassoOps } = await import("../src/core/board.js");
  const a = song(0, 0);
  const t = commit(setItemOps(clock, board, a.id, { tint: 5 }));
  assert.equal(board.item(a.id).tint, 5);
  commit({ ops: invertBoardOps(board, clock, t.atoms, "undo") });
  assert.equal(board.item(a.id).tint, null, "undo: no colour of its own again");
  const n = note(400, 0);
  commit(setItemOps(clock, board, n.id, { tint: 2 }));
  assert.equal(board.item(n.id).tint, 2, "text takes a people colour too");
  board.apply({ t: "iset", id: clock.next(), i: n.id, f: { tint: 9 } });
  assert.equal(board.item(n.id).tint, 2, "an unknown colour is refused");
  const loop = commit(lassoOps(clock, board, [-50, -50, 300, -50, 300, 200, -50, 200], "m1"));
  assert.equal(board.lassos()[0].tint ?? null, null);
  const c = commit(tintLassoOps(clock, board, loop.id, 6));
  assert.equal(board.lassos()[0].tint, 6);
  commit(tintLassoOps(clock, board, loop.id, 1));
  assert.equal(board.lassos()[0].tint, 1, "the later colour wins");
  commit({ ops: invertBoardOps(board, clock, c.atoms, "undo") });
  assert.equal(board.lassos()[0].tint, null, "undoing the first colour puts back none");
});

test("정리: cards laid in one row from the left, tops at the highest, an even gap; a rounded loop goes round a box", async () => {
  const { rowLayout, boxLoop, insideLoop } = await import("../src/core/board.js");
  const placed = rowLayout([{ id: "b", x: 300, y: 90, w: 100, h: 50 }, { id: "a", x: 20, y: 140, w: 120, h: 80 }, { id: "c", x: 160, y: 10, w: 60, h: 40 }], 24);
  assert.deepEqual(placed, [{ id: "a", x: 20, y: 10 }, { id: "c", x: 164, y: 10 }, { id: "b", x: 248, y: 10 }]);
  const pts = boxLoop(0, 0, 400, 100, 20);
  assert.ok(pts.length >= 16 && pts.length % 2 === 0 && pts.every(Number.isInteger));
  assert.ok(insideLoop(pts, 200, 50) && insideLoop(pts, 5, 50) && !insideLoop(pts, 200, 140), "the box's inside is inside");
});

test("잇기 branches: one card may lead to several (the later line comes after, its number next); a card follows one card only; the order follows each line to its end before the next", () => {
  const { board, clock, commit, song } = setup();
  const a = song(0);
  const b = song(300);
  const c = song(600);
  const d = song(900);
  const e = song(1200);
  commit(linkOps(clock, board, a.id, b.id, "m1"));
  commit(linkOps(clock, board, b.id, d.id, "m1"));
  const branch = commit(linkOps(clock, board, a.id, c.id, "m1"));
  assert.equal(branch.ops.length, 1, "a second line out of a card is a branch");
  assert.deepEqual(playOrder(board).map((i) => i.id), [a.id, b.id, d.id, c.id, e.id], "a, then b's line to its end (d), then a's later line (c); the rest from the left");
  assert.deepEqual(board.links().map((l) => [l.a, l.b, l.n]), [[a.id, b.id, 1], [b.id, d.id, 2], [a.id, c.id, 3]], "numbers as they play");
  assert.equal(linkOps(clock, board, e.id, c.id, "m1").ops.length, 0, "c already follows a: one card before each");
  assert.equal(linkOps(clock, board, d.id, a.id, "m1").ops.length, 0, "no circles");
  // Two devices drawing lines into the same card at once: both keep the earlier line, the same order.
  const x = linkOps(clock, board, e.id, d.id, "m1").ops; // refused here (d follows b) ...
  assert.equal(x.length, 0);
  board.apply({ t: "link", id: clock.next(), a: e.id, b: d.id, by: "m2" }); // ... but if it comes from elsewhere it is left out
  assert.deepEqual(playOrder(board).map((i) => i.id), [a.id, b.id, d.id, c.id, e.id]);
});

test("올가미 holds drawings too: a stroke is inside when its middle is (strokes count in hundredths of a 16 px rem)", async () => {
  const { strokesInLoop } = await import("../src/core/board.js");
  const unit = 100 / 16;
  const loop = [0, 0, 400, 0, 400, 300, 0, 300];
  const inside = { id: "s1", pts: [100 * unit, 100 * unit, 50, 200 * unit, 120 * unit, 50] };
  const outside = { id: "s2", pts: [500 * unit, 100 * unit, 50, 600 * unit, 120 * unit, 50] };
  const across = { id: "s3", pts: [350 * unit, 50 * unit, 50, 480 * unit, 60 * unit, 50] }; // its middle (415) is outside
  assert.deepEqual(strokesInLoop([inside, outside, across], loop, unit), ["s1"]);
});

test("a song card may have its own speed: the board plays it that much faster (and the next card starts sooner)", () => {
  const { board, clock, commit, song } = setup();
  const a = song(0);
  const b = song(400);
  commit(setItemOps(clock, board, a.id, { speed: 2 }));
  assert.equal(board.item(a.id).speed, 2);
  const s = boardSong(board);
  const clips = s.layout();
  assert.deepEqual(clips.map((c) => [c.start, c.speed || 1]), [[0, 2], [500, 1]], "the 1 s card at 2× takes 0.5 s; the next starts there");
  assert.equal(s.end(), 1500);
  board.apply({ t: "iset", id: clock.next(), i: a.id, f: { speed: 4 } });
  assert.equal(board.item(a.id).speed, 2, "an unknown speed is refused");
});

test("cutting a card at its own speed: both halves keep the speed, colour and mute, and are as wide as they sound", () => {
  const { board, clock, commit, song } = setup();
  const a = song(0);
  commit(setItemOps(clock, board, a.id, { speed: 2, tint: 3, muted: true }));
  const made = splitCardOps(clock, board, a.id, 500, "m1");
  commit(made);
  const [l, r] = made.ids.map((id) => board.item(id));
  assert.deepEqual([l.speed, r.speed, l.tint, r.tint, l.muted, r.muted], [2, 2, 3, 3, true, true]);
  assert.equal(l.w, 120, "0.5 s of data at 2× sounds 0.25 s: the narrowest card");
  assert.equal(r.x, l.x + l.w + 24, "the right half stands just after the left as it is drawn");
  commit({ ops: invertBoardOps(board, clock, made.atoms, "undo") });
  assert.deepEqual(board.items().map((i) => [i.id, i.speed]), [[a.id, 2]], "one undo brings the whole card back");
});

test("a copy keeps a card's looks: colour, size, own colour, speed and mute (and nothing it should not)", async () => {
  const { keepOf, keptFields } = await import("../src/core/board.js");
  const { board, clock, commit, song, note } = setup();
  const s = song(0);
  commit(setItemOps(clock, board, s.id, { speed: 2, tint: 5, muted: true }));
  const n = note(0, 200, "가사");
  commit(setItemOps(clock, board, n.id, { color: "blue", size: 3 }));
  assert.deepEqual(keepOf(board.item(s.id)), { tint: 5, speed: 2, muted: true });
  assert.deepEqual(keepOf(board.item(n.id)), { color: "blue", size: 3 });
  const data = board.item(s.id).data;
  // (The owner: "빠르기를 설정하는데… 왜 크기까지 녹음 직사각형이 바뀌는지": a card's speed never sets its width.)
  assert.deepEqual(keptFields("song", { speed: 2, tint: 5, muted: true }, data), { tint: 5, speed: 2, muted: true });
  assert.deepEqual(keptFields("song", { speed: 7, tint: 12, color: "blue" }, data), {}, "a wrong speed or colour is left out; a song has no ink colour");
  assert.deepEqual(keptFields("note", { color: "blue", size: 3, speed: 2 }, { text: "가사" }), { color: "blue", size: 3 });
});

test("순서 목록: a saved order has a name (kept when saved again), can be renamed, and tells its order without being brought back", async () => {
  const { slotOrder, nameSlotOps } = await import("../src/core/board.js");
  const { board, clock, commit, song } = setup();
  const [a, b, c] = [song(0), song(300), song(600)];
  commit(linkOps(clock, board, c.id, a.id, "m1"));
  commit(linkOps(clock, board, a.id, b.id, "m1"));
  commit(saveSlotOps(clock, board, 1, "m1", "후렴 먼저"));
  assert.deepEqual(board.slots().map((s) => [s.n, s.name]), [[1, "후렴 먼저"]]);
  commit(saveSlotOps(clock, board, 1, "m1"));
  assert.equal(board.slots()[0].name, "후렴 먼저", "saved again without a name: the name stays");
  commit(nameSlotOps(clock, board, 1, "C-A-B", "m1"));
  assert.equal(board.slots()[0].name, "C-A-B");
  // Today's lines go another way; the slot still knows its own order.
  for (const l of board.links()) commit(unlinkOps(clock, board, l.id));
  assert.deepEqual(slotOrder(board, 1).map((i) => i.id), [c.id, a.id, b.id]);
  assert.deepEqual(playOrder(board).map((i) => i.id), [a.id, b.id, c.id], "nothing was brought back");
});

test("a song card keeps its harmony notes and can leave them out when played", async () => {
  const { cardFromClip } = await import("../src/core/board.js");
  const { board, clock, commit } = setup();
  const notes = [{ t: 0, d: 0.5, p: 67, v: 0.8 }, { t: 0, d: 0.5, p: 60, v: 0.5, h: true }, { t: 0.5, d: 0.5, p: 69, v: 0.8 }];
  const data = songCardData({ duration: 1, notes, peaks: "", name: "노래" });
  assert.deepEqual(data.notes, [[0, 500, 67, 80], [0, 500, 60, 50, 1], [500, 500, 69, 80]]);
  const card = commit(addItemOps(clock, board, { kind: "song", x: 0, y: 0, data, by: "m1" }));
  assert.equal(board.items().length, 1, "the card with a marked note is taken");
  const keys = () => cardsSong(board.items()).noteEvents(0, 5000).map((e) => e.p).sort();
  assert.deepEqual(keys(), [60, 67, 69]);
  commit(setItemOps(clock, board, card.id, { chords: false }));
  assert.deepEqual(keys(), [67, 69], "화음 끄기: only the tune plays");
  // A card made from part of a clip keeps the marks of the notes inside it.
  const part = cardFromClip({ source: { duration: 1, notes, peaks: "" }, offset: 0, length: 500 });
  assert.deepEqual(part.notes, [[0, 500, 67, 80], [0, 500, 60, 50, 1]]);
});

test("a card's speed never changes its size: the halves of a cut card are as wide as their length, whatever the speed", () => {
  const { board, clock, commit } = setup();
  const data = songCardData({ duration: 6, notes: NOTES, peaks: "" });
  const card = commit(addItemOps(clock, board, { kind: "song", x: 0, y: 0, data, by: "m1" }));
  assert.equal(board.item(card.id).w, 360);
  commit(setItemOps(clock, board, card.id, { speed: 2 }));
  assert.equal(board.item(card.id).w, 360, "faster, not smaller");
  const made = splitCardOps(clock, board, card.id, 3000, "m1");
  commit(made);
  const [l, r] = made.ids.map((id) => board.item(id));
  assert.deepEqual([l.w, r.w, l.speed, r.speed], [180, 180, 2, 2], "each half 3 s wide, both at 2×");
  assert.equal(r.x, l.x + 180 + 24);
});

test("a song card plays what was sung (its keys meant kept beside); a card made the old way plays what was sung too; into a song room it keeps both", async () => {
  const { songCardData, cardNotes, cardScale, cardFromClip } = await import("../src/core/board.js");
  const notes = [{ t: 0, d: 0.3, p: 57, v: 0.8 }, { t: 0.4, d: 0.3, p: 60, v: 0.8, s: 59 }, { t: 0.8, d: 0.3, p: 64, v: 0.8 }];
  const d = songCardData({ duration: 1.2, notes, peaks: "", scale: { tonic: 9, minor: true } });
  assert.deepEqual(cardScale(d), { tonic: 9, minor: true });
  // On the board: what was sung, with the key meant kept as `meant`.
  const board = new BoardDoc();
  const clock = new Clock("a");
  const made = addItemOps(clock, board, { kind: "song", x: 0, y: 0, data: d, by: "m1" });
  board.applyAll(made.ops);
  const card = board.item(made.id);
  assert.deepEqual(card.data.notes.map((n) => n[2]), [57, 59, 64], "what was sung plays");
  assert.deepEqual(card.data.meant, [[1, 60]]);
  assert.equal(card.data.sung, undefined);
  assert.deepEqual(board.items().find((i) => i.id === made.id).data.notes.map((n) => n[2]), [57, 59, 64], "the list of cards too");
  // Into a song room: the keys meant with what was sung beside them (so it plays what was sung there too).
  for (const data of [card.data, d]) assert.deepEqual(cardNotes(data).map((n) => [n.p, n.s ?? null]), [[57, null], [60, 59], [64, null]]);
  // A card's own song (the board's ▶) plays what was sung.
  const one = cardsSong([card]);
  const src = [...one.sources.keys()][0];
  assert.deepEqual(one.notesOf(src).map((n) => n.p), [57, 59, 64]);
  // From a song clip (the clipboard's source): the part's notes keep theirs.
  const part = cardFromClip({ source: { duration: 1.2, notes, peaks: "", scale: { tonic: 9, minor: true } }, offset: 300, length: 900 });
  assert.deepEqual(part.sung, [[0, 59]]);
  assert.deepEqual(part.scale, [9, 1]);
});

// The owner (5 December): "뒤에가 투명색이면 그대로 그 투명색… 이미지 손상이 있어… 색깔을 없애거나 둥글게를
// 없애거나". A photo card carries its small picture, the key of its full picture in the room's files
// and whether it has see-through parts; its frame and round corners can be turned off, for everyone,
// and a copy keeps them.
test("photo cards: the full picture's key and see-through mark ride on the card; frame and round corners turn off; a copy keeps them", async () => {
  const { keepOf, keptFields, photoFramed } = await import("../src/core/board.js");
  const { board, clock, commit } = setup();
  const src = "data:image/png;base64," + "A".repeat(400);
  const pic = commit(addItemOps(clock, board, { kind: "photo", x: 0, y: 0, data: { src, w: 2048, h: 1024, file: "bk3j2h1", alpha: true }, by: "m1" }));
  assert.equal(board.item(pic.id).data.file, "bk3j2h1");
  assert.equal(board.item(pic.id).data.alpha, true);
  for (const data of [{ src, w: 10, h: 10, file: 5 }, { src, w: 10, h: 10, file: "x".repeat(81) }, { src, w: 10, h: 10, alpha: "yes" }]) {
    assert.equal(board.apply({ t: "item", id: clock.next(), kind: "photo", x: 0, y: 0, data, by: "m1", at: 1 }), "unknown", JSON.stringify(data).slice(0, 80));
  }
  // A see-through picture stands bare; any other in its frame.
  assert.equal(photoFramed(board.item(pic.id)), false);
  assert.equal(photoFramed({ kind: "photo", data: { src, w: 1, h: 1 } }), true);
  // Framed, square corners: fields of the card, last one wins, undone in one step.
  const on = commit(setItemOps(clock, board, pic.id, { frame: true, round: false }));
  assert.equal(photoFramed(board.item(pic.id)), true);
  assert.equal(board.item(pic.id).round, false);
  assert.equal(board.apply({ t: "iset", id: clock.next(), i: pic.id, f: { frame: "no" } }), "unknown");
  commit({ ops: invertBoardOps(board, clock, on.atoms, "undo") });
  assert.equal(photoFramed(board.item(pic.id)), false, "undone: bare again");
  assert.equal(board.item(pic.id).round, true, "undone: round again");
  // A copy keeps the look.
  commit(setItemOps(clock, board, pic.id, { frame: false, round: false, tint: 3 }));
  const keep = keepOf(board.item(pic.id));
  assert.deepEqual(keep, { tint: 3, frame: false, round: false });
  assert.deepEqual(keptFields("photo", keep, board.item(pic.id).data), { tint: 3, frame: false, round: false });
  // A frame turned back on is kept too (a see-through picture is bare until then).
  commit(setItemOps(clock, board, pic.id, { frame: true }));
  assert.equal(keepOf(board.item(pic.id)).frame, true);
});

// The owner (12 December): "분할을 하면… 소리가 안 나와": a part of a recording is still that recording. Every
// part keeps the recording's key and how far into it it begins (`offset`), however it was cut or carried.
const { toBase64: b64, fromBase64: unb64 } = await import("../src/core/b64.js");
/** Peaks no two places of which look alike (25 a second). */
const shapeOf = (ms) => b64(Uint8Array.from({ length: Math.ceil(ms / 40) }, (_, i) => (i * 37 + (i * i) % 101) % 251));
const longTake = (extra = {}) => songCardData({
  duration: 8, peaks: shapeOf(8000), name: "노래 · m4a", blob: "take-1",
  notes: [{ t: 0, d: 1, p: 60, v: 0.8 }, { t: 2, d: 1, p: 62, v: 0.8 }, { t: 4.5, d: 1, p: 64, v: 0.8 }, { t: 6, d: 1.5, p: 65, v: 0.8 }], ...extra,
});

test("the halves of a cut card are still the recording, each from its own place in it; so are the halves of a half", () => {
  const { board, clock, commit } = setup();
  const whole = commit(addItemOps(clock, board, { kind: "song", x: 0, y: 0, data: longTake(), by: "m1" }));
  const made = commit(splitCardOps(clock, board, whole.id, 3300, "m1"));
  const [l, r] = made.ids.map((id) => board.item(id).data);
  assert.deepEqual([l.blob, l.offset || 0, l.dur], ["take-1", 0, 3300]);
  assert.deepEqual([r.blob, r.offset, r.dur], ["take-1", 3300, 4700]);
  const again = commit(splitCardOps(clock, board, made.ids[1], 2200, "m1"));
  const [rl, rr] = again.ids.map((id) => board.item(id).data);
  assert.deepEqual([rl.blob, rl.offset, rl.dur], ["take-1", 3300, 2200]);
  assert.deepEqual([rr.blob, rr.offset, rr.dur], ["take-1", 5500, 2500]);
  // Played, each part sounds from its own place in the recording, one after another as they stand.
  const s = cardsSong([l, rl, rr].map((data) => ({ data, by: "m1" })));
  assert.deepEqual(s.audioSegments(0, 8000).map((g) => [s.source(g.src).blob, g.at, g.offset, g.d]), [["take-1", 0, 0, 3300], ["take-1", 3300, 3300, 2200], ["take-1", 5500, 5500, 2500]]);
  // …and its notes (for the piano, where it is on) are where they were in the take.
  assert.deepEqual(s.noteEvents(0, 8000).map((n) => [Math.round(n.at), n.p]), [[0, 60], [2000, 62], [4500, 64], [6000, 65]]);
});

test("a cut clip taken to a whiteboard brings its recording, from its own place in it; back in a song room it is that part of the recording again", async () => {
  const { cardFromClip, clipFromCard } = await import("../src/core/board.js");
  const source = { duration: 8, notes: [{ t: 2, d: 1, p: 62, v: 0.8 }, { t: 6, d: 1.5, p: 65, v: 0.8, s: 64 }], peaks: shapeOf(8000), blob: "take-1", name: "노래 · m4a", scale: { tonic: 0, minor: false } };
  const whole = cardFromClip({ source, offset: 0, length: 8000 });
  assert.deepEqual([whole.blob, whole.offset], ["take-1", undefined], "a whole one is as it was");
  const part = cardFromClip({ source, offset: 1500, length: 5200 });
  assert.deepEqual([part.blob, part.offset, part.dur], ["take-1", 1500, 5200]);
  assert.deepEqual(part.notes.map((n) => [n[0], n[1], n[2]]), [[500, 1000, 62], [4500, 700, 65]]);
  const { board, clock } = setup();
  const back = addItemOps(clock, board, { kind: "song", x: 0, y: 0, data: part, by: "m1" });
  assert.equal(board.apply(back.ops[0]), "applied");
  // The way back into a song room: a sound as long as from its start to this part's end, the clip on that part.
  const clip = clipFromCard(board.item(back.id).data);
  assert.deepEqual([clip.offset, clip.length, clip.source.blob, clip.source.name, clip.source.duration], [1500, 5200, "take-1", "노래 · m4a", 6.7]);
  assert.deepEqual(clip.source.notes.map((n) => [n.t, n.d, n.p, n.s ?? null]), [[2, 1, 62, null], [6, 0.7, 65, 64]]);
  assert.deepEqual(clip.source.scale, { tonic: 0, minor: false });
  const [was, now] = [unb64(source.peaks), unb64(clip.source.peaks)];
  assert.deepEqual([...now.subarray(Math.floor(1500 / 40))], [...was.subarray(Math.floor(1500 / 40), Math.ceil(6700 / 40))], "its waveform stands where it stood");
  // And to a whiteboard again from there: the same card.
  assert.deepEqual(cardFromClip(clip), part);
});

test("a wrong place in the recording is refused; a card without one is as before", () => {
  const { board, clock } = setup();
  for (const offset of [-1, 1.5, "3", 600001]) {
    assert.equal(board.apply({ t: "item", id: clock.next(), kind: "song", x: 0, y: 0, data: { ...longTake(), offset }, by: "m1", at: 1 }), "unknown", String(offset));
  }
  assert.equal(board.items().length, 0);
});

test("cards cut before parts kept their recording find it again from the card they were cut from (also a half of a half, also after its notes were edited)", () => {
  // As the app cut a card until 24 December: neither half kept the recording.
  const oldCut = (clock, board, id, at) => {
    const item = board.item(id);
    const made = splitCardOps(clock, board, id, at, "m1");
    for (const op of made.ops) if (op.t === "item") { const { blob, offset, ...rest } = op.data; op.data = rest; }
    board.applyAll(made.ops);
    return made.ids;
  };
  const { board, clock, commit } = setup();
  // Another recording of the same name, cut too: no part goes to the wrong one.
  const other = commit(addItemOps(clock, board, { kind: "song", x: 0, y: 300, data: { ...longTake(), blob: "take-2", peaks: b64(Uint8Array.from({ length: 200 }, (_, i) => (i * 91 + 7) % 240)) }, by: "m1" }));
  const whole = commit(addItemOps(clock, board, { kind: "song", x: 0, y: 0, data: longTake(), by: "m1" }));
  const [l, r] = oldCut(clock, board, whole.id, 3300);
  const [rl, rr] = oldCut(clock, board, r, 2200);
  const [ol, or] = oldCut(clock, board, other.id, 5000);
  const heard = (id) => [board.item(id).data.blob, board.item(id).data.offset || 0];
  assert.deepEqual(heard(l), ["take-1", 0]);
  assert.deepEqual(heard(rl), ["take-1", 3300]);
  assert.deepEqual(heard(rr), ["take-1", 5500]);
  assert.deepEqual([heard(ol), heard(or)], [["take-2", 0], ["take-2", 5000]]);
  assert.deepEqual(board.items().find((i) => i.id === rr).data.blob, "take-1", "the list of cards says so too");
  // Its notes edited since the cut: still that part of that recording.
  const { blob, offset, ...bare } = board.item(rl).data;
  commit(setItemOps(clock, board, rl, { data: { ...bare, notes: [[0, 500, 71, 80]] } }));
  assert.deepEqual([...heard(rl), board.item(rl).data.notes], ["take-1", 3300, [[0, 500, 71, 80]]]);
  // A card that never had a recording, and was never cut from one, stays without.
  const bare2 = commit(addItemOps(clock, board, { kind: "song", x: 0, y: 600, data: songCardData({ duration: 2, notes: NOTES, peaks: shapeOf(2000), name: "딴 노래" }), by: "m1" }));
  assert.equal(board.item(bare2.id).data.blob, undefined);
  // The same ops in any order give the same answer on every device.
  const ops = [];
  for (const it of board.byId.values()) ops.push(it.id);
  assert.equal(ops.length, 9);
});

test("a sound kept in 비서 becomes a card, and a clip, and comes back the same; a part of a recording stays that part of it", async () => {
  const { cardFromSound, clipFromSound, soundFromCard } = await import("../src/core/board.js");
  const peaks = toBase64(Uint8Array.from({ length: 50 }, (_, i) => i * 5));
  const sound = { name: "흥얼.m4a", dur: 2, notes: [{ t: 0.5, d: 0.4, p: 60, v: 0.8 }], peaks, blob: "b1", scale: { tonic: 2, minor: true }, offset: 1200 };
  const card = cardFromSound(sound);
  assert.deepEqual([card.dur, card.offset, card.blob, card.name, card.scale], [2000, 1200, "b1", "흥얼.m4a", [2, 1]]);
  assert.deepEqual(soundFromCard(card), sound);
  const clip = clipFromSound(sound);
  assert.deepEqual([clip.offset, clip.length, clip.source.duration, clip.source.blob], [1200, 2000, 3.2, "b1"], "read from its own place in the recording");
  assert.deepEqual(clip.source.notes.map((n) => n.t), [1.7]);
  const whole = clipFromSound({ name: "", dur: 1, notes: [], peaks: "", blob: null });
  assert.deepEqual([whole.offset, whole.length, whole.source.blob, whole.source.name], [0, 1000, undefined, undefined]);
});

test("a short word drawn round is gathered (by its words, not by the wide card they stand on); a long one by its middle", async () => {
  const { itemsInLoop, lassoOps } = await import("../src/core/board.js");
  const { board, clock, commit, note } = setup();
  const word = note(220, 190, "후렴");
  const long = note(0, 400, "가사를 아주 길게 써 놓은 줄은 여러 줄이 된다 그래서 가운데가 아래로 간다");
  // Tight round the word: its card reaches far past the line, the word does not.
  const near = commit(lassoOps(clock, board, [212, 184, 270, 184, 270, 222, 212, 222], "m1"));
  assert.deepEqual(itemsInLoop(board, near.id).map((i) => i.id), [word.id]);
  const other = commit(lassoOps(clock, board, [-10, 390, 210, 390, 210, 500, -10, 500], "m1"));
  assert.deepEqual(itemsInLoop(board, other.id).map((i) => i.id), [long.id]);
});

// "이거 터치가 안돼" (the owner, 27 December): a three minute song, whose middle lies far off the screen, could never be gathered.
test("a finger's loop takes what it goes round of the part in view: by its middle, or by a third of it; a brush past is no taking", async () => {
  const { loopTakes } = await import("../src/core/board.js");
  const loop = [0, 0, 300, 0, 300, 100, 0, 100];
  assert.ok(loopTakes(loop, [40, 20, 280, 80]), "all of it");
  assert.ok(loopTakes(loop, [150, 20, 500, 80]), "its nearer part: the middle is out, but more than a third is in");
  assert.ok(!loopTakes(loop, [280, 20, 700, 80]), "just its beginning");
  assert.ok(!loopTakes(loop, [320, 20, 500, 80]), "beside it");
  assert.ok(!loopTakes(loop, [40, 20, 40, 80]), "nothing of it is in view");
});

test("a card made larger keeps its size through a copy and an undo; a loop takes a photo it holds a third of", async () => {
  const { itemsInLoop, lassoOps, redrawLassoOps, tintLassoOps, keepOf, keptFields } = await import("../src/core/board.js");
  const { board, clock, commit, note } = setup();
  const n = note(0, 0, "큰 글");
  const big = commit(setItemOps(clock, board, n.id, { fs: 483.4, w: 610 }));
  assert.deepEqual([board.item(n.id).fs, board.item(n.id).w], [483, 610]);
  const keep = keepOf(board.item(n.id));
  assert.deepEqual([keptFields("note", keep).fs, keptFields("note", keep).w], [483, 610]);
  commit({ ops: invertBoardOps(board, clock, big.atoms, "undo") });
  assert.deepEqual([board.item(n.id).fs, board.item(n.id).w], [null, 200]);
  assert.equal(board.apply({ t: "iset", id: clock.next(), i: n.id, f: { fs: 3 } }), "unknown", "never too small to see");
  const pic = commit(addItemOps(clock, board, { kind: "photo", x: 1000, y: 0, data: { src: "data:image/jpeg;base64,AAAA", w: 200, h: 200 }, by: "m1" }));
  const loop = commit(lassoOps(clock, board, [1110, -20, 1230, -20, 1230, 220, 1110, 220], "m1"));
  assert.deepEqual(itemsInLoop(board, loop.id).map((i) => i.id), [pic.id], "not its middle, but nearly half of it");
  commit(tintLassoOps(clock, board, loop.id, 4));
  const again = commit(redrawLassoOps(clock, board, loop.id, [0, 0, 500.4, 0, 500, 500], "m1"));
  assert.deepEqual(board.lassos().map((l) => [l.id, l.pts, l.tint]), [[again.id, [0, 0, 500, 0, 500, 500], 4]]);
  commit({ ops: invertBoardOps(board, clock, again.atoms, "undo") });
  assert.deepEqual(board.lassos().map((l) => [l.id, l.tint]), [[loop.id, 4]]);
});

// ---- 노래 잇기 창: together, slots stood in ----------------------------------------------------

const joins = () => import("../src/core/board.js");

test("together: a card laid under another plays with it, from where it was laid, on a row below", async () => {
  const { withOps, layCards } = await joins();
  const { board, clock, commit, song } = setup();
  const a = song(0), b = song(300), c = song(600);
  commit(linkOps(clock, board, a.id, b.id, "m1"));
  commit(linkOps(clock, board, b.id, c.id, "m1"));
  commit(withOps(clock, board, a.id, c.id, 250, "m1"));
  assert.deepEqual(board.withs().map((w) => [w.a, w.b, w.at]), [[a.id, c.id, 250]]);
  assert.deepEqual(playOrder(board).map((i) => i.id), [a.id, c.id, b.id], "beside the one it plays with");
  assert.deepEqual(layCards(playOrder(board), board.withs()).map((p) => [p.card.id, p.row, p.from, p.to]), [[a.id, 0, 0, 1000], [c.id, 1, 250, 1250], [b.id, 0, 1000, 2000]]);
  const clips = boardSong(board).layout().map((k) => [k.row, k.start]).sort((p, q) => p[1] - q[1]);
  assert.deepEqual(clips, [[0, 0], [1, 250], [0, 1000]]);
});

test("together: two under one take a row each; one alone in a list plays in its own turn", async () => {
  const { withOps, layCards } = await joins();
  const { board, clock, commit, song } = setup();
  const a = song(0), b = song(300), c = song(600);
  commit(withOps(clock, board, a.id, b.id, 0, "m1"));
  commit(withOps(clock, board, a.id, c.id, 0, "m1"));
  assert.deepEqual(layCards(playOrder(board), board.withs()).map((p) => p.row), [0, 1, 2]);
  assert.deepEqual(layCards([board.item(b.id)], board.withs()).map((p) => [p.row, p.from]), [[0, 0]]);
});

test("together: whatever order the ops arrive in, every device sees the same", async () => {
  const { withOps } = await joins();
  const { board, clock, commit, song } = setup();
  const all = [];
  const keep = (made) => { all.push(...made.ops); return made; };
  const [a, b, c] = [keep(song(0)), keep(song(300)), keep(song(600))];
  keep(commit(withOps(clock, board, a.id, b.id, 0, "m1")));
  // Two hands at once: b also under c, and c under b (a card laid under one that is itself laid under).
  const other = [{ t: "with", id: "90@z", a: c.id, b: b.id, at: 0, by: "m2" }, { t: "with", id: "91@z", a: b.id, b: c.id, at: 0, by: "m2" }, { t: "link", id: "92@z", a: c.id, b: a.id, by: "m2" }];
  for (const op of other) { board.apply(op); all.push(op); }
  const want = JSON.stringify([board.withs(), playOrder(board).map((i) => i.id)]);
  for (let seed = 1; seed < 20; seed++) {
    const again = new BoardDoc();
    again.applyAll(shuffle(rng(seed), all));
    assert.equal(JSON.stringify([again.withs(), playOrder(again).map((i) => i.id)]), want);
  }
  assert.equal(board.withs().length, 1);
});

test("arrange: the row and what lies under it in one go, one undo, no line drawn anew that already stands", async () => {
  const { arrangeOps } = await joins();
  const { board, clock, commit, song } = setup();
  const a = song(0), b = song(300), c = song(600), d = song(900);
  const seen = () => [playOrder(board).map((i) => i.id), board.withs().map((w) => [w.a, w.b, w.at])];
  const before = seen();
  // What is laid in the window is joined, whatever order it stood in: the lines are seen on the board (the owner, 1 January: "잇기가 안보이는 버그도
  // 있다"; they had been left out where the cards already stood in that order).
  const under = commit(arrangeOps(clock, board, { order: [a.id, b.id, c.id], withs: [{ a: a.id, b: d.id, at: 0 }] }, "m1"));
  assert.deepEqual(board.links().map((l) => [l.a, l.b]), [[a.id, b.id], [b.id, c.id]]);
  assert.deepEqual(seen(), [[a.id, d.id, b.id, c.id], [[a.id, d.id, 0]]]);
  const moved = commit(arrangeOps(clock, board, { order: [c.id, a.id, b.id], withs: [{ a: a.id, b: d.id, at: 0 }] }, "m1"));
  assert.deepEqual(seen(), [[c.id, a.id, d.id, b.id], [[a.id, d.id, 0]]]);
  const kept = board.links().find((l) => l.a === a.id && l.b === b.id).id;
  commit(arrangeOps(clock, board, { order: [a.id, b.id, c.id], withs: [{ a: a.id, b: d.id, at: 400 }] }, "m1"));
  assert.equal(board.links().find((l) => l.a === a.id).id, kept, "the line that stands stays");
  assert.deepEqual(board.withs().map((w) => w.at), [400]);
  commit(arrangeOps(clock, board, { order: [c.id, a.id, b.id], withs: [{ a: a.id, b: d.id, at: 0 }] }, "m1"));
  commit({ ops: invertBoardOps(board, clock, moved.atoms, "undo") });
  commit({ ops: invertBoardOps(board, clock, under.atoms, "undo") });
  assert.deepEqual(arrangeOps(clock, board, { order: [a.id, b.id, c.id, d.id], withs: [] }, "m1").ops.filter((o) => o.t === "with"), []);
  assert.equal(before[0].length, 4);
});

test("a slot keeps what plays together, and says which one the board stands in", async () => {
  const { withOps, arrangeOps, slotStands } = await joins();
  const { board, clock, commit, song } = setup();
  const a = song(0), b = song(300), c = song(600);
  commit(withOps(clock, board, a.id, c.id, 100, "m1"));
  assert.equal(board.nowSlot(), null);
  commit(saveSlotOps(clock, board, 1, "m1"));
  assert.equal(board.nowSlot(), 1, "saved there, one stands there");
  assert.equal(slotStands(board, 1), true);
  commit(arrangeOps(clock, board, { order: [b.id, a.id, c.id], withs: [] }, "m1"));
  assert.equal(slotStands(board, 1), false);
  commit(saveSlotOps(clock, board, 2, "m1"));
  const back = commit(useSlotOps(clock, board, 1, "m1"));
  assert.equal(board.nowSlot(), 1);
  assert.deepEqual(playOrder(board).map((i) => i.id), [a.id, c.id, b.id]);
  assert.deepEqual(board.withs().map((w) => w.at), [100]);
  commit({ ops: invertBoardOps(board, clock, back.atoms, "undo") });
  assert.equal(board.nowSlot(), 2);
  assert.deepEqual(playOrder(board).map((i) => i.id), [b.id, a.id, c.id]);
});

test("a slot emptied is empty again; the line of two that sound together takes a colour", async () => {
  const { withOps, emptySlotOps, lineColorOps } = await joins();
  const { board, clock, commit, song } = setup();
  const a = song(0), b = song(300);
  const w = commit(withOps(clock, board, a.id, b.id, 0, "m1"));
  const made = commit(lineColorOps(clock, board, w.id, "#2f9e5b"));
  assert.equal(board.withs()[0].color, "#2f9e5b");
  commit({ ops: invertBoardOps(board, clock, made.atoms, "undo") });
  assert.equal(board.withs()[0].color, null);
  commit(saveSlotOps(clock, board, 1, "m1", "첫 번째"));
  const gone = commit(emptySlotOps(clock, board, 1, "m1"));
  assert.deepEqual(board.slots(), []);
  assert.equal(board.nowSlot(), null);
  commit({ ops: invertBoardOps(board, clock, gone.atoms, "undo") });
  assert.deepEqual(board.slots().map((s) => [s.n, s.name, s.withs.length]), [[1, "첫 번째", 1]]);
});

test("cut a card that sounds with another: both halves stay where they sounded", async () => {
  const { withOps, layCards } = await joins();
  const { board, clock, commit, song } = setup();
  const a = song(0), b = song(300);
  commit(withOps(clock, board, a.id, b.id, 100, "m1"));
  commit(splitCardOps(clock, board, b.id, 450, "m1"));
  assert.deepEqual(layCards(playOrder(board), board.withs()).map((p) => [p.row, p.from]), [[0, 0], [1, 100], [1, 550]]);
  // And the one above: what lay under it stays with its first half.
  commit(splitCardOps(clock, board, a.id, 450, "m1"));
  assert.deepEqual(layCards(playOrder(board), board.withs()).map((p) => [p.row, p.from]), [[0, 0], [1, 100], [1, 550], [0, 450]]);
});

test("a line of 잇기 to a card that lay under another takes it back into the order", async () => {
  const { withOps } = await joins();
  const { board, clock, commit, song } = setup();
  const a = song(0), b = song(300);
  commit(withOps(clock, board, a.id, b.id, 0, "m1"));
  commit(linkOps(clock, board, b.id, a.id, "m1"));
  assert.equal(board.withs().length, 0);
  assert.deepEqual(playOrder(board).map((i) => i.id), [b.id, a.id]);
});

// The owner's own board (1 January): five songs in a row without a line, kept in 1 from the window, and nothing was in it.
test("an order kept in a slot is an order, lines or none: the cards moved about afterwards, it comes back as it was kept; its lines come with it", async () => {
  const { orderSlotOps } = await import("../src/core/board.js");
  const { slotOrder } = await joins().then(() => import("../src/core/board.js"));
  const { board, clock, commit, song } = setup();
  const a = song(0), b = song(300), c = song(600);
  const photo = [1, 2].map((k) => commit(addItemOps(clock, board, { kind: "photo", x: 50 * k, y: 400, data: { src: "data:image/png;base64,AAAA", w: 10, h: 10 }, by: "m1" })).id);
  commit(linkOps(clock, board, photo[0], photo[1], "m1"));
  const made = commit(orderSlotOps(clock, board, 1, "m1"));
  const pairs = () => board.links().map((l) => l.a + ">" + l.b).sort();
  const all = [[a.id, b.id], [b.id, c.id], photo].map((p) => p.join(">")).sort();
  assert.deepEqual(pairs(), all, "joined on the board as it was kept, and the photos' own line stays");
  assert.deepEqual(slotOrder(board, 1).map((i) => i.id), [a.id, b.id, c.id]);
  assert.equal(board.nowSlot(), 1);
  // One undo takes the lines away; what is kept stays kept.
  commit({ ops: invertBoardOps(board, clock, made.atoms, "undo") });
  assert.deepEqual(pairs(), [photo.join(">")]);
  commit(setItemOps(clock, board, a.id, { x: 5000 }));
  assert.deepEqual(playOrder(board).map((i) => i.id), [b.id, c.id, a.id]);
  commit(useSlotOps(clock, board, 1, "m1"));
  assert.deepEqual(playOrder(board).map((i) => i.id), [a.id, b.id, c.id]);
  assert.deepEqual(pairs(), all);
});

test("a loop takes whatever its line so much as touches, and holds it while it lies there; what comes by later is not taken by a touch", async () => {
  const { itemsInLoop, lassoOps, lassoOrder, redrawLassoOps, moveLassoOps, loopMeets, cornersOf, strokesInLoop } = await import("../src/core/board.js");
  const loop = [100, 0, 300, 0, 300, 100, 100, 100];
  assert.ok(loopMeets(loop, cornersOf([290, 20, 900, 80])), "just its beginning");
  assert.ok(loopMeets(loop, cornersOf([0, 40, 900, 60])), "right through it, no corner of it inside");
  assert.ok(loopMeets(loop, cornersOf([0, -50, 900, 200])), "it lies on it altogether");
  assert.ok(!loopMeets(loop, cornersOf([0, -50, 900, 200]), { on: false }), "(said otherwise of a photo it is drawn on)");
  assert.ok(!loopMeets(loop, cornersOf([301, 20, 900, 80])), "beside it");
  assert.ok(loopMeets(loop, cornersOf([305, 20, 405, 80], 45)) && !loopMeets(loop, cornersOf([305, 20, 405, 80])), "a turned one where it really is");

  const board = new BoardDoc();
  const clock = new Clock("t");
  const put = (made) => { for (const op of made.ops) board.apply(op); return made; };
  const song = (x, y) => put(addItemOps(clock, board, { kind: "song", x, y, w: 960, data: { dur: 180000, notes: [], peaks: "AAAA", name: "긴 노래" }, by: "a" })).ops[0].id;
  const [up, low] = [song(-288, -746), song(-64, -335)];
  // Round the right parts of both, as on the owner's own board: the middle of the lower one only.
  const pts = [356, -812, 836, -812, 836, -168, 356, -168];
  const made = put(lassoOps(clock, board, pts, "a", () => [up, low]));
  assert.deepEqual(itemsInLoop(board, made.id).map((i) => i.id).sort(), [up, low].sort());
  assert.equal(lassoOrder(board, made.id).length, 2, "and its ▶ plays both");
  const plain = put(lassoOps(clock, board, pts, "a"));
  assert.deepEqual(itemsInLoop(board, plain.id).map((i) => i.id), [low], "a loop from before has what it had");
  put(moveLassoOps(clock, board, made.id, 50, 0));
  assert.equal(itemsInLoop(board, made.id).length, 2);
  const again = put(redrawLassoOps(clock, board, made.id, pts, "a"));
  assert.equal(itemsInLoop(board, again.id).length, 2, "drawn again it is the same bundle");
  put(setItemOps(clock, board, up, { x: -2000 }));
  assert.deepEqual(itemsInLoop(board, again.id).map((i) => i.id), [low], "drawn away from it by itself, it is out");
  const by = song(800, -500);
  assert.ok(!itemsInLoop(board, again.id).some((i) => i.id === by), "one put down at its edge later is not taken");
  // A friend's app from before knows nothing of it, and a broken one is set aside.
  const other = new BoardDoc();
  other.apply({ t: "lasso", id: "1@zz", pts, by: "a", also: "no" });
  assert.equal(other.lassos().length, 0);

  const unit = 100 / 16;
  const line = (id, from, to, b) => ({ id, b, pts: [[from, 50], [(from + to) / 2, 50], [to, 50]].flatMap(([x, y]) => [x * unit, y * unit, 50]) });
  const strokes = [line("in", 150, 250), line("touch", 280, 900), line("through", -500, 1500), line("out", 320, 500), line("rub", 280, 900, "erase")];
  assert.deepEqual(strokesInLoop(strokes, loop, unit), ["in"]);
  assert.deepEqual(strokesInLoop(strokes, loop, unit, true), ["in", "touch", "through"], "what was rubbed out stays where it is");
  assert.deepEqual(strokesInLoop(strokes, loop, unit, ["touch"]), ["in", "touch"]);
});

test("the ways between songs are one count, joined or not: the way out of the song that wears 2 is way 2", () => {
  const { board, clock, commit, song, note } = setup();
  const [a, b, c, d] = [song(0), song(300), song(600), song(900)];
  const ways = () => board.ways().map((w) => [w.a, w.b, w.n, !!w.id]);
  assert.deepEqual(ways(), [[a.id, b.id, 1, false], [b.id, c.id, 2, false], [c.id, d.id, 3, false]]);
  // Joined: the same way, by a line now, with the number and the colour it had.
  commit(linkOps(clock, board, b.id, c.id, "m1"));
  assert.deepEqual(ways(), [[a.id, b.id, 1, false], [b.id, c.id, 2, true], [c.id, d.id, 3, false]]);
  assert.deepEqual(board.links().map((l) => [l.n, l.color]), [[2, ORDER_COLORS[1]]]);
  // Another order: the count goes along it (c is not played twice, and nothing dotted leads to a card a line leads to).
  commit(linkOps(clock, board, d.id, a.id, "m1"));
  assert.deepEqual(ways(), [[b.id, c.id, 1, true], [c.id, d.id, 2, false], [d.id, a.id, 3, true]]);
  // Notes joined among themselves are not in the songs' order, and count for themselves.
  const [m, n, o] = [note(-900), note(-600), note(-300)];
  commit(linkOps(clock, board, m.id, n.id, "m1"));
  commit(linkOps(clock, board, n.id, o.id, "m1"));
  assert.deepEqual(ways(), [[m.id, n.id, 1, true], [n.id, o.id, 2, true], [b.id, c.id, 1, true], [c.id, d.id, 2, false], [d.id, a.id, 3, true]]);
});

test("a song that sounds with another has no way of its own; alone on a board a song has none", async () => {
  const { withOps } = await joins();
  const { board, clock, commit, song } = setup();
  const a = song(0);
  assert.deepEqual(board.ways(), []);
  const [b, c] = [song(300), song(600)];
  commit(withOps(clock, board, a.id, b.id, 0, "m1"));
  assert.deepEqual(board.ways().map((w) => [w.a, w.b, w.n]), [[a.id, c.id, 1]]);
});

// ---- what is drawn last holds (the owner, 2 January: "지금 사용성 문제가 장난아니야.. 뭐 순서라든지") ----

test("the path one draws over cards is the path it takes, whatever lines were there before", async () => {
  const { joinOps } = await joins();
  const { board, clock, commit, song } = setup();
  const ids = [0, 100, 200, 300].map((x) => song(x).id);
  const [a, b, c, d] = ids;
  const name = (id) => "abcd"[ids.indexOf(id)];
  const row = () => playOrder(board).map((i) => name(i.id)).join("");
  const lines = () => board.links().map((l) => name(l.a) + name(l.b)).join(" ");
  const draw = (path) => { const atoms = []; for (let i = 1; i < path.length; i++) atoms.push(...commit(joinOps(clock, board, path[i - 1], path[i], "m1")).atoms); return atoms; };
  draw([a, b, c, d]);
  assert.deepEqual([row(), lines()], ["abcd", "ab bc cd"]);
  const was = draw([a, c, b, d]);
  assert.deepEqual([row(), lines()], ["acbd", "ac cb bd"], "two in the middle changed about");
  commit({ ops: invertBoardOps(board, clock, was, "undo") });
  assert.deepEqual([row(), lines()], ["abcd", "ab bc cd"], "one step back is what it was");
  draw([d, c, b, a]);
  assert.deepEqual([row(), lines()], ["dcba", "dc cb ba"], "all the way round, by going back over them");
  draw([c, d]);
  // d stood at the very front; what came after it goes on without it, and it comes after c.
  assert.deepEqual([row(), lines()], ["cbad", "cb ba cd"]);
  assert.equal(joinOps(clock, board, c, d, "m1").ops.length, 0, "there already: nothing to do");
  assert.equal(joinOps(clock, board, c, c, "m1").ops.length, 0);
});

test("a card that several follow keeps them: the later line plays after the earlier one's whole line; one taken out of the middle leaves no hole", async () => {
  const { joinOps } = await joins();
  const { board, clock, commit, song } = setup();
  const ids = [0, 100, 200, 300, 400].map((x) => song(x).id);
  const name = (id) => "abcde"[ids.indexOf(id)];
  const lines = () => board.links().map((l) => name(l.a) + name(l.b)).sort().join(" ");
  const row = () => playOrder(board).map((i) => name(i.id)).join("");
  const join = (p, q) => commit(joinOps(clock, board, ids["abcde".indexOf(p)], ids["abcde".indexOf(q)], "m1"));
  join("a", "b");
  join("a", "c");
  assert.deepEqual([row().slice(0, 3), lines()], ["abc", "ab ac"]);
  // c, in front of which a stands, goes after d: only its own line changes.
  join("d", "c");
  assert.equal(lines(), "ab dc");
  // e goes on from c; then d, the first of that line, is drawn after e: what came after it closes up.
  join("c", "e");
  join("e", "d");
  assert.equal(lines(), "ab ce ed");
  // From the middle: z → b → c → a, and a → b.
  join("b", "c");
  assert.equal(lines(), "ab bc ce ed");
  join("e", "b");
  assert.equal(lines(), "ac ce eb ed");
  assert.equal(row(), "acedb", "and the later line out of e is the later one");
});

test("what sounds together is one thing in the order: a line to or from any of it is one to or from all; drawn between two of it they sound in turn", async () => {
  const { joinOps, withOps } = await joins();
  const { board, clock, commit, song } = setup();
  const ids = [0, 100, 200, 300].map((x) => song(x).id);
  const [a, b, c, d] = ids;
  const name = (id) => "abcd"[ids.indexOf(id)];
  const said = () => [board.links().map((l) => name(l.a) + name(l.b)).join(" "), board.withs().map((w) => name(w.a) + name(w.b)).join(" ")];
  commit(withOps(clock, board, a, b, 0, "m1"));
  commit(joinOps(clock, board, b, c, "m1"));
  assert.deepEqual(said(), ["ac", "ab"], "after b is after both");
  commit(joinOps(clock, board, d, b, "m1"));
  assert.deepEqual(said(), ["da ac", "ab"], "before b is before both");
  commit(joinOps(clock, board, a, b, "m1"));
  assert.deepEqual(said(), ["da ac ab", ""], "a curve between the two: b after a now");
  commit(withOps(clock, board, a, b, 0, "m1"));
  commit(joinOps(clock, board, b, a, "m1"));
  assert.deepEqual(said(), ["db ba ac", ""], "and the other way: b before a, in a's place");
});

test("a straight line from any card to any other: they sound together from the same moment, and what sounded with the one comes along", async () => {
  const { withOps, joinOps } = await joins();
  const { board, clock, commit, song } = setup();
  const ids = [0, 100, 200, 300, 400].map((x) => song(x).id);
  const [a, b, c, d, e] = ids;
  const name = (id) => "abcde"[ids.indexOf(id)];
  const said = () => [board.links().map((l) => name(l.a) + name(l.b)).join(" "), board.withs().map((w) => name(w.a) + name(w.b) + w.at).join(" ")];
  commit(withOps(clock, board, a, b, 0, "m1"));
  commit(withOps(clock, board, b, c, 0, "m1"));
  assert.deepEqual(said(), ["", "ab0 ac0"], "drawn on from the one that lies under: with them both");
  commit(withOps(clock, board, d, e, 120, "m1"));
  commit(withOps(clock, board, a, d, 0, "m1"));
  assert.deepEqual(said(), ["", "ab0 ac0 ad0 ae120"], "d brought what sounded with it");
  assert.equal(withOps(clock, board, b, d, 0, "m1").ops.length, 0, "they do already");
});

test("taken out of a line for that, a card leaves no hole, several lines out of it too", async () => {
  const { withOps, joinOps } = await joins();
  const { board, clock, commit, song } = setup();
  const ids = [0, 100, 200, 300, 400].map((x) => song(x).id);
  const [a, b, c, d, e] = ids;
  for (const [p, q] of [[a, b], [b, c], [b, d]]) commit(joinOps(clock, board, p, q, "m1"));
  commit(withOps(clock, board, e, b, 0, "m1"));
  assert.deepEqual(board.links().map((l) => [l.a, l.b]), [[a, c], [a, d]]);
  assert.deepEqual(board.withs().map((w) => [w.a, w.b]), [[e, b]]);
});

test("put down on the way between two, a card comes between them, by itself; its old place closes", async () => {
  const { betweenOps, joinOps } = await joins();
  const { board, clock, commit, song } = setup();
  const ids = [0, 100, 200, 300, 400].map((x) => song(x).id);
  const [a, b, c, d, e] = ids;
  const name = (id) => "abcde"[ids.indexOf(id)];
  const lines = () => board.links().map((l) => name(l.a) + name(l.b)).join(" ");
  const row = () => playOrder(board).map((i) => name(i.id)).join("");
  // Nobody joined them yet: they play from the left, and the way from a to b is only dotted.
  commit(betweenOps(clock, board, d, a, b, "m1"));
  assert.deepEqual([row(), lines()], ["adbce", "ad db"]);
  for (const [p, q] of [[b, c], [c, e]]) commit(joinOps(clock, board, p, q, "m1"));
  assert.deepEqual([row(), lines()], ["adbce", "ad db bc ce"]);
  const made = commit(betweenOps(clock, board, d, c, e, "m1"));
  assert.deepEqual([row(), lines()], ["abcde", "ab bc cd de"], "from one place in the line to another");
  commit({ ops: invertBoardOps(board, clock, made.atoms, "undo") });
  assert.deepEqual([row(), lines()], ["adbce", "ad db bc ce"]);
  for (const [x, p, q] of [[a, a, d], [d, a, d], [c, b, c]]) assert.equal(betweenOps(clock, board, x, p, q, "m1").ops.length, 0, "it is at that end already");
});
