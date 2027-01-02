import test from "node:test";
import assert from "node:assert/strict";
import { validFace, lettersOf, clampCut, cutRect, cutStart, faceKey, MAX_FACE } from "../src/core/face.js";
import { RoomState } from "../src/core/room.js";
import { withFaces, facesOf, photosToWear } from "../src/faces.js";
import { openStore } from "../src/identity.js";

// The owner, 10 December: "색깔에 이미지도… 동그라미로 잘려서… 사진 선택 시에 동그라미 잘리는 부분 보여 주고 거기다 자르고… 뒤에
// 원형으로 둘러싸게 자기 색깔"; 25 December: "자기가 원하는 사진… 아님 자기 이름 같은 게 가운데 가고 테두리로 그 사람 색깔".

test("a face is a small picture and nothing else", () => {
  assert.ok(validFace(null));
  assert.ok(validFace("data:image/webp;base64,UklGRg=="));
  for (const bad of [undefined, 3, "", "https://example.com/me.png", "data:image/svg+xml;base64,AAAA", 'data:image/png;base64,AA"onload="x', "data:image/png;base64," + "A".repeat(MAX_FACE)]) assert.ok(!validFace(bad), String(bad).slice(0, 40));
});

test("without a photo the name stands in the middle, as much of it as there is room for", () => {
  assert.equal(lettersOf("가람", 1), "가");
  assert.equal(lettersOf("가람", 2), "가람");
  assert.equal(lettersOf("  세상에서 제일 긴 별명", 2), "세상");
  assert.equal(lettersOf("J 킴", 2), "J");
  assert.equal(lettersOf("🐱고양이", 1), "🐱");
  assert.equal(lettersOf("👨‍👩‍👧 가족", 1), "👨‍👩‍👧", "a family is one letter");
  assert.equal(lettersOf("", 2), "");
});

test("the circle never leaves the photo, however it is moved or enlarged", () => {
  const photo = { w: 400, h: 300 };
  assert.deepEqual(cutStart(photo), { x: 200, y: 150, k: 1 });
  assert.deepEqual(clampCut(photo, { x: 0, y: 0, k: 1 }), { x: 150, y: 150, k: 1 }, "at 1 it is as high as the photo and only slides along it");
  assert.deepEqual(clampCut(photo, { x: 999, y: 999, k: 2 }), { x: 325, y: 225, k: 2 });
  assert.equal(clampCut(photo, { x: 200, y: 150, k: 0.2 }).k, 1);
  assert.equal(clampCut(photo, { x: 200, y: 150, k: 99 }).k, 6);
  assert.deepEqual(cutRect(photo, { x: 325, y: 225, k: 2 }), { x: 250, y: 150, side: 150 });
  // A portrait begins a little above its middle, where a face is.
  const tall = cutStart({ w: 300, h: 400 });
  assert.ok(tall.x === 150 && tall.y < 200 && tall.y >= 150, JSON.stringify(tall));
});

test("a room keeps each person's face beside their colour; the last one chosen stays, whatever the order; null takes it off", () => {
  const face = "data:image/webp;base64,UklGRg==";
  const ops = [
    { t: "mem", id: "1@a", m: "m1", k: "name", v: "가람" },
    { t: "mem", id: "2@a", m: "m1", k: "face", v: face },
    { t: "mem", id: "3@a", m: "m2", k: "name", v: "나래" },
    { t: "mem", id: "4@a", m: "m2", k: "face", v: face },
    { t: "mem", id: "5@a", m: "m2", k: "face", v: null },
    { t: "mem", id: "6@a", m: "m1", k: "face", v: "https://example.com/x.png" },
  ];
  for (const order of [ops, [...ops].reverse()]) {
    const room = new RoomState();
    room.applyAll(order);
    assert.equal(room.member("m1").face, face, "what is no picture is not taken");
    assert.equal(room.member("m2").face, null);
  }
});

test("the same picture has the same short name, another another", () => {
  assert.equal(faceKey("data:image/webp;base64,AAAA"), faceKey("data:image/webp;base64,AAAA"));
  assert.notEqual(faceKey("data:image/webp;base64,AAAA"), faceKey("data:image/webp;base64,AAAB"));
  assert.match(faceKey("x"), /^[a-z0-9]{6,16}$/);
});

const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
const pic = (n) => "data:image/webp;base64," + "AAAA".repeat(n);

test("home keeps a friend's photo once, however many rooms they are in, and lets go of it when none has them", () => {
  const store = openStore(memory(), "t");
  const first = withFaces(store, [{ n: "나래", c: 4, img: pic(1) }, { n: "다온", c: 2, img: null }, { n: "라온", c: 1, img: "https://example.com/x.png" }]);
  assert.deepEqual(first, [{ n: "나래", c: 4, f: faceKey(pic(1)) }, { n: "다온", c: 2 }, { n: "라온", c: 1 }], "only what is a picture");
  store.set("rooms", [{ id: "r1", who: first }]);
  withFaces(store, [{ n: "나래", c: 4, img: pic(1) }]);
  assert.deepEqual(Object.keys(facesOf(store)), [faceKey(pic(1))]);
  // They change it: r1 still shows the old one until I am there again; once no room does, it goes.
  store.set("rooms", [{ id: "r1", who: withFaces(store, [{ n: "나래", c: 4, img: pic(2) }]) }]);
  withFaces(store, [{ n: "마루", c: 0, img: pic(3) }]);
  assert.deepEqual(new Set(Object.keys(facesOf(store))), new Set([faceKey(pic(2)), faceKey(pic(3))]));
});

test("my face may be a photo from my rooms: hidden in words, or on a whiteboard, each once", () => {
  const store = openStore(memory(), "t");
  store.set("roomPhotos", { a: [{ id: "1", at: 5, thumb: pic(1) }, { id: "2", at: 9, thumb: pic(2) }, { id: "3", at: 7, thumb: null }] });
  store.set("rooms", [{ id: "b", kind: "creative-board", at: 3 }, { id: "c", kind: "daily-text", at: 9 }]);
  assert.deepEqual(photosToWear(store, (_, id) => (id === "b" ? { photos: [pic(2), null, pic(4)] } : null)), [pic(2), pic(1), pic(4)]);
});
