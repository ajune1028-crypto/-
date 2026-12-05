import { test } from "node:test";
import assert from "node:assert/strict";
import { keyboardFrom, editableNow } from "../src/ui/keyboard.js";

const phone = { layoutH: 780, vvTop: 0, vvH: 780, scale: 1, tallest: 780, typing: true };

test("nothing over the page: no keyboard, the whole page is seen", () => {
  assert.deepEqual(keyboardFrom(phone), { up: false, top: 0, height: 780, inset: 0 });
});

test("the visible part shrinks while writing (keyboard over the page): up, with what is still seen", () => {
  const kb = keyboardFrom({ ...phone, vvH: 430 });
  assert.deepEqual(kb, { up: true, top: 0, height: 430, inset: 350 });
});

test("the browser slid the page up to show the line: the seen part starts lower, the keyboard is what is under it", () => {
  const kb = keyboardFrom({ ...phone, vvTop: 210, vvH: 430 });
  assert.deepEqual(kb, { up: true, top: 210, height: 430, inset: 140 });
});

test("the whole window got shorter while writing (an app's frame, a web view): up, the page as it is", () => {
  const kb = keyboardFrom({ ...phone, layoutH: 450, vvH: 450 });
  assert.deepEqual(kb, { up: true, top: 0, height: 450, inset: 0 });
});

test("not writing: a smaller visible part or window is not a keyboard", () => {
  assert.equal(keyboardFrom({ ...phone, typing: false, vvH: 430 }).up, false);
  assert.equal(keyboardFrom({ ...phone, typing: false, layoutH: 450, vvH: 450 }).up, false);
});

test("a browser bar coming and going (a few dozen px) is not a keyboard", () => {
  assert.equal(keyboardFrom({ ...phone, vvH: 724 }).up, false);
  assert.equal(keyboardFrom({ ...phone, layoutH: 724, vvH: 724 }).up, false);
});

test("a page zoomed by two fingers sees less of itself: not a keyboard", () => {
  const kb = keyboardFrom({ ...phone, vvH: 390, vvTop: 100, scale: 2 });
  assert.equal(kb.up, false);
  assert.equal(kb.top, 0);
  assert.equal(kb.height, 780);
});

test("a short landscape phone: a keyboard taking more than half still counts, what is left is given", () => {
  const kb = keyboardFrom({ layoutH: 360, vvTop: 0, vvH: 160, scale: 1, tallest: 360, typing: true });
  assert.deepEqual(kb, { up: true, top: 0, height: 160, inset: 200 });
});

test("only fields one writes into count as writing", () => {
  const el = (tagName, extra = {}) => ({ tagName, isContentEditable: false, readOnly: false, disabled: false, type: "", ...extra });
  assert.equal(editableNow(el("TEXTAREA")), true);
  assert.equal(editableNow(el("TEXTAREA", { readOnly: true })), false);
  assert.equal(editableNow(el("INPUT", { type: "text" })), true);
  assert.equal(editableNow(el("INPUT", { type: "search" })), true);
  assert.equal(editableNow(el("INPUT", { type: "range" })), false);
  assert.equal(editableNow(el("INPUT", { type: "file" })), false);
  assert.equal(editableNow(el("INPUT", { type: "checkbox" })), false);
  assert.equal(editableNow(el("INPUT", { type: "text", disabled: true })), false);
  assert.equal(editableNow(el("DIV", { isContentEditable: true })), true);
  assert.equal(editableNow(el("BUTTON")), false);
  assert.equal(editableNow(null), false);
});
