import test from "node:test";
import assert from "node:assert/strict";
import { Clock } from "../src/core/crdt.js";
import { SongDoc, sourceOp, addClipOps, setClipOps } from "../src/core/song.js";
import { BoardDoc, addItemOps, songCardData } from "../src/core/board.js";
import { textPreview, songPreview, boardPreview, validPreview, waveDigits, nearBoard, nearCards, NEAR_GRID, lastDone, knowsLengths } from "../src/core/preview.js";
import { toBase64 } from "../src/core/b64.js";

test("a text room shows the last line written on the latest sheet that has words", () => {
  assert.deepEqual(textPreview(["옛날 글", "첫 줄\n\n  둘째 줄  \n", ""]), { t: "text", line: "둘째 줄" });
  assert.deepEqual(textPreview(["어제 쓴 것", "   \n"]), { t: "text", line: "어제 쓴 것" });
  assert.equal(textPreview(["", "\n"]), null);
  const long = textPreview(["가".repeat(200)]);
  assert.ok(long.line.length <= 60 && long.line.endsWith("…"), long.line);
});

function song() {
  const doc = new SongDoc();
  const clock = new Clock("a");
  const commit = (ops) => { for (const op of ops) doc.apply(op); };
  const notes = [{ t: 0, d: 0.5, p: 60, v: 0.8 }, { t: 0.5, d: 0.5, p: 67, v: 0.8 }, { t: 1, d: 1, p: 64, v: 0.8 }];
  const src = sourceOp(clock, doc, { duration: 2, notes, peaks: "", by: "m1", at: 1 });
  commit([src]);
  return { doc, clock, commit, src: src.id };
}

test("a song room shows its notes as bars along the song, the highest at the top", () => {
  const { doc, clock, commit, src } = song();
  assert.equal(songPreview(doc), null, "nothing yet");
  commit(addClipOps(clock, doc, { src, row: 0, start: 0, length: 2000, by: "m1", at: 2 }).ops);
  const p = songPreview(doc);
  assert.equal(p.t, "song");
  // [x, width, y]: x and width in thousandths of the shown length, y 0 (top) to 100 (bottom).
  assert.deepEqual(p.notes, [[0, 250, 100], [250, 250, 0], [500, 500, 43]]);
});

test("a song preview leaves out muted clips, and a song with no notes shows its clips", () => {
  const { doc, clock, commit, src } = song();
  const a = addClipOps(clock, doc, { src, row: 0, start: 0, length: 2000, by: "m1", at: 2 });
  commit(a.ops);
  commit(setClipOps(clock, doc, a.id, { muted: true }).ops);
  const p = songPreview(doc);
  assert.deepEqual(p.notes, []);
  assert.deepEqual(p.clips, [[0, 1000, 0]]);
});

test("a long song shows its first 24 seconds, at most 48 bars", () => {
  const doc = new SongDoc();
  const clock = new Clock("a");
  const notes = Array.from({ length: 120 }, (_, i) => ({ t: i * 0.5, d: 0.4, p: 60 + (i % 5), v: 0.8 }));
  const src = sourceOp(clock, doc, { duration: 60, notes, peaks: "", by: "m1", at: 1 });
  doc.apply(src);
  for (const op of addClipOps(clock, doc, { src: src.id, row: 0, start: 0, length: 60000, by: "m1", at: 2 }).ops) doc.apply(op);
  const p = songPreview(doc);
  assert.equal(p.notes.length, 48);
  assert.ok(p.notes.every(([x, w]) => x >= 0 && x + w <= 1000));
});

test("a board shows its cards as a small map that keeps their places", () => {
  const board = new BoardDoc();
  const clock = new Clock("a");
  const commit = (made) => { for (const op of made.ops) board.apply(op); return made; };
  assert.equal(boardPreview(board), null);
  commit(addItemOps(clock, board, { kind: "song", x: 0, y: 0, data: songCardData({ duration: 2, notes: [], peaks: "" }), by: "m1" }));
  commit(addItemOps(clock, board, { kind: "note", x: 400, y: 300, data: { text: "메모" }, by: "m1" }));
  const p = boardPreview(board);
  assert.equal(p.t, "board");
  assert.equal(p.cards.length, 2);
  const [songCard, note] = p.cards;
  assert.equal(songCard[4], "s");
  assert.equal(note[4], "n");
  assert.ok(note[0] > songCard[0] && note[1] > songCard[1], "the note stays right of and below the song");
  assert.ok(p.cards.every(([x, y, w, h]) => x >= 0 && y >= 0 && x + w <= 100 && y + h <= 60), JSON.stringify(p.cards));
  // A board smaller than the map sits in its middle.
  const left = Math.min(...p.cards.map((c) => c[0]));
  const right = 100 - Math.max(...p.cards.map((c) => c[0] + c[2]));
  assert.ok(Math.abs(left - right) <= 1, `centred: ${left} | ${right}`);
});

test("a kept preview is checked before home draws it", () => {
  assert.ok(validPreview({ t: "text", line: "안녕" }));
  assert.ok(validPreview({ t: "song", notes: [[0, 10, 50]], clips: [] }));
  assert.ok(validPreview({ t: "board", cards: [[0, 0, 10, 10, "s"]] }));
  assert.ok(!validPreview({ t: "text", line: 5 }));
  assert.ok(!validPreview({ t: "song", notes: "x" }));
  assert.ok(!validPreview({ t: "board", cards: [[0, 0, 10, 10, "zz"]] }));
  assert.ok(!validPreview({ t: "other" }));
  assert.ok(!validPreview(null));
});

// The owner (21 November): "그림 모드나 애니 모드도 미리보기도 나오게 해 줘라".
test("a drawing shows a few of its lines in its own colours, fitted into the small box; hidden layers and erasing are left out", async () => {
  const { drawPreview } = await import("../src/core/preview.js");
  const line = (x0, y0, x1, y1, extra = {}) => ({ pts: Array.from({ length: 30 }, (_, i) => [x0 + ((x1 - x0) * i) / 29, y0 + ((y1 - y0) * i) / 29, 50]).flat(), c: "#d93a3a", w: 1, ...extra });
  const p = drawPreview([
    { visible: true, strokes: [line(100, 100, 1100, 600), line(100, 600, 1100, 100, { c: "blue" }), line(300, 300, 400, 400, { b: "erase" })] },
    { visible: false, strokes: [line(0, 0, 2000, 2000, { c: "green" })] },
  ]);
  assert.equal(p.t, "draw");
  assert.equal(p.lines.length, 2, "the hidden layer and the eraser are left out");
  assert.deepEqual(p.lines.map((l) => l[0]), ["#d93a3a", "blue"], "each line its own colour, bottom first");
  for (const l of p.lines) {
    const pts = l.slice(3);
    assert.ok(pts.length / 2 <= 16, "a few points each: " + pts.length / 2);
    for (let i = 0; i < pts.length; i += 2) assert.ok(pts[i] >= 0 && pts[i] <= 100 && pts[i + 1] >= 0 && pts[i + 1] <= 60, "inside the box: " + pts.slice(i, i + 2));
  }
  // The first line runs from the top left of what is drawn to the bottom right, ends included.
  const first = p.lines[0].slice(3);
  assert.ok(first[0] < first[first.length - 2] && first[1] < first[first.length - 1]);
  assert.ok(validPreview(p), "home may draw it");
  assert.equal(drawPreview([{ visible: true, strokes: [] }]), null, "nothing drawn, nothing shown");
});

test("a drawing with many lines keeps the newest ones; a kept drawing preview is checked before home draws it", async () => {
  const { drawPreview } = await import("../src/core/preview.js");
  const strokes = Array.from({ length: 70 }, (_, i) => ({ pts: [i * 10, 0, 50, i * 10 + 5, 50, 50], c: i < 30 ? "red" : "black", w: 0 }));
  const p = drawPreview([{ visible: true, strokes }]);
  assert.ok(p.lines.length <= 40 && p.lines.every((l) => l[0] === "black"), "the newest " + p.lines.length);
  assert.ok(!validPreview({ t: "draw", lines: [["red", 1, 0, "x", 2]] }));
  assert.ok(!validPreview({ t: "draw", lines: Array.from({ length: 60 }, () => ["red", 1, 0, 1, 2, 3, 4]) }));
});

// The owner (27 November): "미리보기 홈화면 ui에서 선이 이상하게 끊겨 보인다던가, 어디는 약간 업데이트가 안
// 돼었다던가, 직관적이게". Home's pictures of drawings are painted with the room's own brushes now; this is
// where on the small picture the lines go.
test("a drawing's picture on home: the box its lines take (widths included, rubbing out is no place) fitted into the map, a small one larger", async () => {
  const { inkBox, boxMap } = await import("../src/core/preview.js");
  const line = (x0, y0, x1, y1, extra = {}) => ({ pts: [x0, y0, 50, (x0 + x1) / 2, (y0 + y1) / 2, 50, x1, y1, 50], c: "red", w: 2, ...extra });
  assert.equal(inkBox([[]]), null, "nothing drawn");
  assert.equal(inkBox([[line(0, 0, 50, 50, { b: "erase" })]]), null, "rubbing out alone is nothing to show");
  const box = inkBox([[line(100, 100, 1100, 600)], [line(200, 700, 300, 800, { z: 400 })]]);
  // A width-2 line (4 px = 25 units across) reaches 15 units past its points; the 40 px one 150.
  assert.deepEqual(box, [50, 85, 1115, 950]);
  const m = boxMap(box);
  const at = (x, y) => [m.ox + (x - m.x0) * m.scale, m.oy + (y - m.y0) * m.scale];
  const [ax, ay] = at(box[0], box[1]);
  const [bx, by] = at(box[2], box[3]);
  assert.ok(ax >= 4 - 1e-9 && ay >= 4 - 1e-9 && bx <= 96 + 1e-9 && by <= 56 + 1e-9, "inside the map, a little room round it: " + [ax, ay, bx, by]);
  assert.ok(Math.abs(ax - (100 - bx)) < 1e-6 && Math.abs(ay - (60 - by)) < 1e-6, "in its middle");
  // A doodle is drawn larger, never above 0.2 of the map per page unit.
  assert.equal(boxMap([0, 0, 20, 10]).scale, 0.2);
});

test("a board's map takes in what is drawn on it (a board with only a drawing has a map too); home checks it", async () => {
  const { boardPreview, validPreview: valid } = await import("../src/core/preview.js");
  const board = new BoardDoc();
  const clock = new Clock("a");
  const commit = (made) => { for (const op of made.ops) board.apply(op); return made; };
  const onlyInk = boardPreview(board, [1000, 500, 1400, 700]);
  assert.equal(onlyInk.t, "board");
  assert.deepEqual(onlyInk.cards, []);
  assert.equal(onlyInk.map.length, 5, "[x0, y0, scale, ox, oy]");
  assert.ok(valid(onlyInk));
  commit(addItemOps(clock, board, { kind: "note", x: 0, y: 0, data: { text: "메모" }, by: "m1" }));
  const both = boardPreview(board, [1000, 500, 1400, 700]);
  const [x0, y0, scale, ox, oy] = both.map;
  const at = (x, y) => [ox + (x - x0) * scale, oy + (y - y0) * scale];
  const [ix, iy] = at(1400, 700);
  assert.ok(ix <= 100 + 1e-6 && iy <= 60 + 1e-6, "the drawing's far corner is on the map: " + [ix, iy]);
  assert.ok(both.cards[0][0] < 30, "the note is at the left of the map, the drawing to its right");
  assert.ok(!valid({ t: "board", cards: [], map: [0, 0, "x", 0, 0] }));
});

test("a flipbook's picture on home plays its frames: at most twelve, spread evenly from the first to the last, as long as one pass", async () => {
  const { filmPlan } = await import("../src/core/preview.js");
  assert.equal(filmPlan([], 12), null);
  const two = filmPlan([{ id: "a", hold: 1 }, { id: "b", hold: 1 }], 12);
  assert.deepEqual(two.ids, ["a", "b"]);
  assert.equal(two.ms, 400, "a very short one plays at least 0.4 s a pass");
  const many = Array.from({ length: 30 }, (_, i) => ({ id: "f" + i, hold: i === 0 ? 3 : 1 }));
  const film = filmPlan(many, 8);
  assert.equal(film.ids.length, 12);
  assert.equal(film.ids[0], "f0");
  assert.equal(film.ids[11], "f29");
  assert.equal(film.ms, Math.round((32 / 8) * 1000), "32 ticks at 8 a second");
});

test("empty pages before the first drawn one and after the last are no part of a film; one between is", async () => {
  const { filmPlan } = await import("../src/core/preview.js");
  const frames = ["a", "b", "c", "d", "e"].map((id) => ({ id, hold: 1 }));
  const drawn = (...ids) => (id) => ids.includes(id);
  assert.deepEqual(filmPlan(frames, 4, 12, drawn("b", "d")), { ids: ["b", "c", "d"], ms: 750 });
  assert.deepEqual(filmPlan(frames, 4, 12, drawn("a", "e")).ids, ["a", "b", "c", "d", "e"]);
  assert.equal(filmPlan(frames, 4, 12, drawn()), null, "nothing drawn: no film");
});

// 25 December: "방에 뭐가 있는지". The window of a card shows the room's own face: who wrote which words, whose voice.
const said = (text, by) => [...text].map((v) => ({ v, by }));
const toneOf = (by) => ({ m1: 0, m2: 3, m3: "#a0522d" })[by] ?? 0;

test("words come with whose they are: the last lines of the latest day, each stretch in its writer's colour", () => {
  const day = [...said("어제 쓴 것\n", "m1"), ...said("오늘 바다 ", "m1"), ...said("또 가자!", "m2"), ...said("\n\n", "m1"), ...said("좋아", "m3")];
  const p = textPreview([said("옛날", "m1"), day, said("  \n", "m1")], { toneOf });
  assert.equal(p.line, "좋아");
  assert.deepEqual(p.runs, [["어제 쓴 것\n오늘 바다 ", 0], ["또 가자!\n", 3], ["좋아", "#a0522d"]], "empty lines are left out, the rest as written");
  assert.ok(validPreview(p));
  const long = textPreview([[...said("첫 줄은 길다 ".repeat(20) + "\n", "m1"), ...said("끝".repeat(300), "m2")]], { toneOf });
  assert.equal(long.runs.map((r) => r[0]).join("").length, 160, "a long line from its beginning, not from its middle");
  assert.ok(long.runs.every((r) => r[1] === 3), "and no room for the line before it");
  assert.ok(validPreview(long));
  assert.equal(textPreview([said(" \n", "m1")], { toneOf }), null);
});

test("a recording is its own wave: as many bars as it is wide, each 0 to 9", () => {
  assert.equal(waveDigits(Uint8Array.from([0, 255, 0, 128]), 0, 160, 4), "0905");
  assert.equal(waveDigits(Uint8Array.from([0, 255, 0, 128]), 80, 160, 1), "5", "only the part asked for");
  assert.equal(waveDigits(new Uint8Array(0), 0, 1000, 4), "0000", "nothing is known of it");
  const doc = new SongDoc();
  const clock = new Clock("a");
  const src = sourceOp(clock, doc, { duration: 2, notes: [], peaks: toBase64(Uint8Array.from({ length: 50 }, (_, i) => (i < 25 ? 255 : 0))), by: "m2", at: 1 });
  doc.apply(src);
  const a = addClipOps(clock, doc, { src: src.id, row: 0, start: 0, length: 2000, by: "m2", at: 2 });
  for (const op of a.ops) doc.apply(op);
  for (const op of addClipOps(clock, doc, { src: src.id, row: 1, start: 2000, offset: 1000, length: 1000, by: "m2", at: 3 }).ops) doc.apply(op);
  for (const op of setClipOps(clock, doc, a.id, { tint: 5, muted: true }).ops) doc.apply(op);
  const p = songPreview(doc, { toneOf });
  assert.equal(p.waves.length, 2);
  const [first, second] = p.waves;
  assert.deepEqual([first[0], first[2]], [5, 1], "in the colour it was given, and silent");
  assert.ok(/^9+0+$/.test(first[1]) && first[1].length > second[1].length, "loud, then still; the longer has more bars: " + first[1] + " / " + second[1]);
  assert.deepEqual([second[0], second[2]], [3, 0], "in its singer's colour");
  assert.ok(/^0+$/.test(second[1]), "a cut one shows its own part: " + second[1]);
  assert.ok(validPreview(p));
  assert.ok(!validPreview({ ...p, waves: [["x".repeat(3), "09", 0], second] }) && !validPreview({ ...p, waves: [first] }) && !validPreview({ ...p, waves: [[0, "09<b>", 0], second] }));
});

test("a board's cards keep what they are: a recording its wave, words their first words and size, both in their colour", () => {
  const board = new BoardDoc();
  const clock = new Clock("a");
  const commit = (o) => { for (const op of o.ops || o) board.apply(op); };
  commit(addItemOps(clock, board, { kind: "note", x: 0, y: 0, data: { text: "비행기 3일 오전\n숙소" }, by: "m2", at: 1 }));
  commit(addItemOps(clock, board, { kind: "song", x: 0, y: 200, data: { ...songCardData({ notes: [], duration: 2, peaks: toBase64(Uint8Array.from({ length: 50 }, () => 255)), name: "밤", blob: "b1" }) }, by: "m1", at: 2 }));
  commit(addItemOps(clock, board, { kind: "photo", x: 300, y: 0, data: { src: "data:image/png;base64,AA", w: 4, h: 3 }, by: "m1", at: 3 }));
  const p = boardPreview(board, null, { toneOf });
  assert.equal(p.looks.length, p.cards.length);
  const by = Object.fromEntries(p.cards.map((c, i) => [c[4], p.looks[i]]));
  assert.deepEqual(by.n.slice(0, 3), [3, "비행기 3일 오전\n숙소", 2]);
  assert.ok(by.n[3] > 2 && by.n[3] < 6, "how large they stand on the map: " + by.n[3]);
  assert.equal(by.s[0], 0);
  assert.ok(/^9+$/.test(by.s[1]), by.s[1]);
  assert.equal(by.p, 0);
  assert.ok(validPreview(p));
  assert.ok(!validPreview({ ...p, looks: p.looks.slice(1) }));
});


// The owner, 25 December, of rooms as small as an icon: "저거 작은 거로 했을 때 화이트보드는 어떻게 나오는지 한번 봐줄래?" All of a
// board on a page that small is only specks, so it is seen from near. Having lived with it: "그게 무슨 방인지 잘 모르니까…
// 내가 하던 거를 중심으로 쪼끔 더 멀리", "근처에 사진이 있다? 그러면 사진까지 같이".
const has = ([x, y, side], [cx, cy, w, h]) => x <= cx + 0.01 && y <= cy + 0.01 && x + side >= cx + w - 0.01 && y + side >= cy + h - 0.01;
test("a board on a small page: one thing alone from near - a long recording with both its ends, words from where they begin", () => {
  const long = { t: "board", cards: [[0, 26, 100, 8, "s"]] };
  const near = nearBoard(long);
  assert.ok(near[2] <= 40, "near enough to see its wave: " + near);
  const [card] = nearCards(long, near);
  assert.ok(card.x >= near[0] && card.x + card.w <= near[0] + near[2] && card.w > near[2] * 0.7, "a whole recording: " + JSON.stringify(card));
  const said = { t: "board", cards: [[24, 27, 52, 6, "n"]] };
  const from = nearBoard(said);
  assert.ok(from[2] <= 33 && from[0] <= 24 && from[0] > 18 && from[1] <= 27 && from[1] + from[2] >= 33, "from their first letter: " + from);
  assert.equal(nearCards(said, from).length, 1, "and they are drawn there");
  // Few letters in a wide card stand in the middle, as wide as they are.
  const few = { ...said, looks: [[5, "도레미", 2, 4.2]] };
  const at = nearBoard(few);
  assert.ok(nearCards(few, at).length === 1 && Math.abs(at[0] + at[2] / 2 - 30.3) < 2.5, "their middle: " + at);
  // Words that begin outside it are left out (half letters are dirt); a photo may run off its edge.
  const side = nearCards({ cards: [[0, 10, 30, 4, "n"], [12, 10, 10, 4, "n"], [0, 20, 20, 20, "p"]] }, [10, 5, 30]);
  assert.deepEqual(side.map((c) => c.i), [1, 2]);
});

test("a board on a small page: with more on it, from a little farther - round what was last done, and a photo close by whole", () => {
  const trip = { t: "board", cards: [[0, 6, 46, 34, "p"], [54, 28, 34, 15, "s"], [54, 6, 46, 5, "n"], [0, 49, 46, 5, "n"]] };
  const photo = nearBoard(trip);
  assert.ok(photo[2] >= 50 && photo[2] < 80 && has(photo, trip.cards[0]), "the photo, all of it, and what is round it: " + photo);
  assert.ok(nearCards(trip, photo).length > 1, "with words under it: " + JSON.stringify(nearCards(trip, photo)));
  // Many small things over a wide board, the last one done at the right: it looks there, not at the crowd at the left.
  const cards = [];
  for (let i = 0; i < 12; i++) cards.push([2 + (i % 4) * 7, 8 + Math.floor(i / 4) * 9, 6, 5, "s"]);
  cards.push([78, 40, 8, 4, "s"]);
  const crowd = nearBoard({ t: "board", cards });
  assert.ok(crowd[0] < 6, "where most is, while nothing says what was last done: " + crowd);
  const mine = nearBoard({ t: "board", cards, at: [82, 42] });
  assert.ok(has(mine, cards.at(-1)) && mine[0] > 25 && mine[2] <= 64, "round what was last done: " + mine);
  // A photo just outside is taken in whole, the square no smaller for it; one far off is not run after.
  const near = nearBoard({ t: "board", at: [65, 32], cards: [...cards, [60, 28, 10, 8, "s"], [30, 22, 14, 18, "p"]] });
  assert.ok(has(near, [30, 22, 14, 18]) && has(near, [60, 28, 10, 8]) && near[2] <= 60, "the photo beside it too: " + near);
  const far = nearBoard({ t: "board", at: [84, 40], cards: [...cards, [0, 2, 9, 9, "p"]] });
  assert.ok(!has(far, [0, 2, 9, 9]) && has(far, cards.at(-1)), "a photo at the other end stays there: " + far);
});

test("what is drawn on a board draws the look to where most of it is", () => {
  const [cols, rows] = NEAR_GRID;
  const ink = new Array(cols * rows).fill(0);
  const put = (x, y, v) => { ink[Math.floor(y / 2) * cols + Math.floor(x / 2)] = v; };
  for (let x = 66; x < 84; x += 2) for (let y = 12; y < 28; y += 2) put(x, y, 0.8);
  put(4, 50, 0.6); put(20, 4, 0.5);
  const near = nearBoard({ t: "board", map: [0, 0, 1, 0, 0], cards: [] }, ink);
  assert.ok(near[0] <= 66 && near[0] + near[2] >= 84 && near[1] <= 12 && near[1] + near[2] >= 28 && near[2] <= 62, String(near));
  // Nothing on it at all: the middle, not an error.
  assert.equal(nearBoard({ t: "board", cards: [] }).length, 3);
});

test("what was last done on a board: the newest things on it that lie together, whoever made them", () => {
  const item = (id, at, x, y) => ({ id, at, kind: "song", x, y, w: 40, data: { dur: 1000 } });
  const items = [item("3.a", 1, 0, 0), item("9.b", 5e6, 900, 500), item("40.a", 5.2e6, 880, 560)];
  const at = lastDone(items, []);
  assert.ok(at[0] > 880 && at[0] < 960 && at[1] > 500 && at[1] < 640, "the two of one sitting, at the right: " + at);
  // A line drawn after them (page units, BOARD_INK_UNIT a px) is newer; what was rubbed out is nothing to look at.
  const drawn = lastDone(items, [{ id: "41.a", at: 9e6, pts: [100, 100, 0.5, 200, 220, 0.5] }, { id: "42.a", at: 9e6, b: "erase", pts: [900, 900, 0.5] }], 1);
  assert.deepEqual(drawn, [150, 160]);
  assert.equal(lastDone([], []), null);
  const board = { items: () => items };
  const p = boardPreview(board, null, { last: at });
  assert.ok(p.at[0] > 80 && p.at[1] > 40 && validPreview(p), JSON.stringify(p.at));
});

test("what was kept before the recordings' lengths were is known by that", () => {
  assert.equal(knowsLengths(null), true);
  assert.equal(knowsLengths({ t: "text", lines: [] }), true);
  assert.equal(knowsLengths({ t: "song", clips: [[0, 10, 0]], waves: [[1, "123", 0]] }), false);
  assert.equal(knowsLengths({ t: "song", clips: [[0, 10, 0]], waves: [[1, "123", 0, 0]] }), true, "known, though it is nothing");
  assert.equal(knowsLengths({ t: "board", cards: [[0, 0, 9, 9, "n"], [0, 0, 9, 9, "s"]], looks: [[1, "말", 2, 4], [1, "123", 0]] }), false);
  assert.equal(knowsLengths({ t: "board", cards: [[0, 0, 9, 9, "s"]], looks: [[1, "123", 0, 2.4]] }), true);
});
