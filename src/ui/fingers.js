// Two fingers on a surface always mean zoom, never an edit.
//
// A screen's one-finger gestures (drag a clip, move a note, move a card, tap,
// double tap) check `pinching` before they begin and follow only their own
// pointer. onPinch() runs the moment a second finger lands, so the screen can
// put back whatever the first finger had begun. `pinching` then stays true
// until a fresh touch starts, so the lifts that end a pinch are never read as
// taps or double taps.

/**
 * Two or three fingers that land together and lift without moving: Procreate's taps (two =
 * 되돌리기, three = 다시하기), the way people who draw on a tablet already undo. A pinch moves, so
 * it is never one; fingers that land far apart in time are a hold and a tap, not one either; fingers
 * held a while are no tap (two held still are 스포이트, ui/ink.js watchPick, and holding never goes on
 * undoing by itself: the owner, 27 November, did not want a finger at rest to set anything off).
 * Four fingers tapped together hide or show the tools (`four`). Returns stop().
 */
// The pen on the glass, as the drawing layer tells (ui/ink.js): while it draws, the hand resting on the
// screen is no gesture (no zoom, no pan, no undo tap) - on an iPad the palm touches down beside the
// Apple Pencil, and read as a second finger it moved the board under the line being drawn (the owner,
// 11 December: "애플 펜슬로… 자꾸 끊겨", "펜으로 그리면 더 그럼"). Pen moves keep it fresh; it lapses
// by itself should the pen's lift never come.
let penAt = 0;
let penSeen = -Infinity;
const PEN_LAPSE_MS = 2500;
export function notePen(down) {
  penAt = down ? performance.now() : 0;
  penSeen = performance.now();
}
export function penDrawing() {
  return penAt > 0 && performance.now() - penAt < PEN_LAPSE_MS;
}
/** The pen was on or near the glass within the last `ms`: a hand on it now is likelier resting than gesturing. */
export function penRecently(ms = 1500) {
  return performance.now() - penSeen < ms;
}

let pullAt = -Infinity;
/** Two fingers are making what is in hand larger or turning it (ui/size-frame.js): however short it was, their lift is no tap. */
export function notePull() {
  pullAt = performance.now();
}

export function watchFingerTaps(el, { two = null, three = null, four = null, slop = 14, within = 360, together = 160 } = {}) {
  const down = new Map();
  let most = 0;
  let start = 0;
  let spoiled = false;
  const press = (e) => {
    if (e.pointerType !== "touch" || penDrawing()) return;
    if (!down.size) {
      start = e.timeStamp;
      most = 0;
      spoiled = false;
    } else if (e.timeStamp - start > together) spoiled = true;
    down.set(e.pointerId, [e.clientX, e.clientY]);
    most = Math.max(most, down.size);
  };
  const move = (e) => {
    const at = down.get(e.pointerId);
    if (at && Math.hypot(e.clientX - at[0], e.clientY - at[1]) > slop) spoiled = true;
  };
  const lift = (e) => {
    if (!el.isConnected) return stop();
    if (!down.has(e.pointerId)) return;
    if (e.type === "pointercancel") spoiled = true;
    down.delete(e.pointerId);
    if (down.size) return;
    if (!spoiled && e.timeStamp - start <= within && performance.now() - pullAt > 200) {
      if (most === 2) two?.();
      else if (most === 3) three?.();
      else if (most === 4) four?.();
    }
    most = 0;
  };
  function stop() {
    el.removeEventListener("pointerdown", press, true);
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", lift, true);
    window.removeEventListener("pointercancel", lift, true);
  }
  el.addEventListener("pointerdown", press, true);
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", lift, true);
  window.addEventListener("pointercancel", lift, true);
  return stop;
}

/**
 * Four fingers tapped together (Procreate's 전체 화면): the room's tools step out of the way and
 * come back the same way. Only when asked, never on its own while drawing.
 */
export function toggleBare(room, hint) {
  if (!room) return;
  const bare = room.classList.toggle("bare");
  hint?.(bare ? "네 손가락으로 톡: 도구 다시 보기" : "도구 보기");
}

/**
 * The fingers on the glass now (e.touches) that began on el. A finger resting on a bar beside it (the
 * size bar held while the other hand draws, a tool, the room's top bar) is not one of el's: the owner,
 * 4 December, "먼저 크기조절 누르고 브러쉬 이동하면 이상하게" — a finger held on the size bar and one
 * drawing were read as two on the whiteboard, and it zoomed. A finger whose element has gone (drawn
 * again under it) began on el's own content, so it stays one of el's.
 */
export function touchesOn(el, e) {
  const out = [];
  if (penDrawing()) return out;
  for (let i = 0; i < e.touches.length; i++) {
    const t = e.touches[i];
    // On an iPad the Apple Pencil is a touch too (touchType "stylus"): a pen, never a finger.
    if (t.touchType === "stylus") continue;
    const at = t.target;
    if (!at?.isConnected || el.contains(at)) out.push(t);
  }
  return out;
}

/** Watches the touch points that begin on el. Returns { pinching, stop }. */
export function watchFingers(el, onPinch = () => {}) {
  const down = new Set();
  let pinching = false;
  const press = (e) => {
    // The pen always draws: the touches down as it comes are a hand resting on the glass, no zoom (the
    // owner, 12 December: "펜을 잠시 왔다가… 펜을 인식을 안 해": a palm in two places was "two fingers",
    // and the pen's line never began until the next fresh touch).
    if (e.pointerType === "pen") {
      down.clear();
      pinching = false;
      return;
    }
    if (e.pointerType !== "touch") {
      if (!down.size) pinching = false;
      return;
    }
    if (e.isPrimary || !down.size) {
      // The first finger of a new touch on el: anything counted before is over, even if its lift was
      // never heard. (Not always the page's primary finger: one may be resting on the size bar.)
      down.clear();
      pinching = false;
    }
    down.add(e.pointerId);
    if (down.size >= 2 && !pinching) {
      pinching = true;
      onPinch();
    }
  };
  const lift = (e) => {
    if (!el.isConnected) return stop();
    down.delete(e.pointerId);
  };
  // Lifts are heard on the window: a finger may leave the surface before it lets go.
  function stop() {
    el.removeEventListener("pointerdown", press, true);
    window.removeEventListener("pointerup", lift, true);
    window.removeEventListener("pointercancel", lift, true);
  }
  el.addEventListener("pointerdown", press, true);
  window.addEventListener("pointerup", lift, true);
  window.addEventListener("pointercancel", lift, true);
  return {
    /** From a second finger landing until the next fresh touch. */
    get pinching() {
      return pinching;
    },
    stop,
  };
}
