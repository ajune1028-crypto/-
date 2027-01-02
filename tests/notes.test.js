// 내 노트 on my devices: kept from its first letter, never twice, and on every device with my code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { notes, noteEntry, draftNote, keepNote, dropNote, quickNotes } from "../src/notes.js";
import { thingsOf, putOn, knows } from "../src/sync/me-place.js";
import { viewOf, itemsNow } from "../src/core/me.js";
import { openStore } from "../src/identity.js";
import { memoryStorage } from "../src/sync/local.js";

test("an empty note is on no list; the last three from home stand out, until they are put away", () => {
  const store = openStore(memoryStorage());
  draftNote(store, { quick: true });
  assert.equal(notes(store).length, 0);
  const made = [1, 2, 3, 4].map((n) => keepNote(store, draftNote(store, { quick: true }, n * 1000), { title: "노트 " + n, words: "노트 " + n, at: n * 1000 }));
  keepNote(store, draftNote(store, {}, 9000), { title: "방에서", words: "방에서", at: 9000 });
  assert.deepEqual(quickNotes(store).map((n) => n.title), ["노트 4", "노트 3", "노트 2"]);
  assert.deepEqual(quickNotes(store, (id) => id === made[3].id).map((n) => n.title), ["노트 3", "노트 2", "노트 1"]);
  assert.equal(new Set(notes(store).map((n) => n.me)).size, 1, "I am one person in all of them");
  const was = dropNote(store, made[0].id);
  assert.equal(noteEntry(store, made[0].id), null);
  keepNote(store, was);
  assert.equal(noteEntry(store, made[0].id).title, "노트 1");
});

test("a note goes with my code: what it is and its key, not the picture of its paper", () => {
  const here = openStore(memoryStorage());
  const n = keepNote(here, draftNote(here, { quick: true }, 5000), { title: "가사", words: "가사\n바다", page: "가사\n바다", ink: "data:image/webp;base64,AAAA", paper: { kind: "a4", letters: "m", rule: "plain" }, pages: 2, at: 5000 });
  assert.ok(knows("note:" + n.id));
  const { items } = itemsNow(thingsOf(here), {}, 6000, knows);
  assert.ok(!JSON.stringify(items).includes("AAAA"));
  const there = openStore(memoryStorage());
  putOn(there, viewOf(JSON.parse(JSON.stringify(items))));
  const got = noteEntry(there, n.id);
  assert.deepEqual([got.title, got.key, got.me, got.pages, got.quick], ["가사", n.key, n.me, 2, true]);
  // Back on the first one nothing is lost of what it knows of the paper.
  putOn(here, viewOf(items));
  assert.equal(noteEntry(here, n.id).ink, "data:image/webp;base64,AAAA");
});
