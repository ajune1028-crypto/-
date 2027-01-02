// How far the page is zoomed, read from fingers alone (no DOM): for a page in a frame, where
// visualViewport.scale is always 1. Used by theme.js guardZoom.

/**
 * Reads a page zoom from fingers (pointer events with screenX/Y and clientX/Y): each 16 page px a finger
 * moves gives a ratio (screen distance / page distance); two in a row that agree are a reading. The
 * smallest reading is the page's own measure; a reading 12 % above it means zoomed (back under 5 %
 * above: whole again). tell(zoomed, { x, y }) is called when that changes.
 */
export function zoomReader(tell) {
  const fingers = new Map();
  let measure = 0;
  let zoomed = false;
  return {
    down(e) {
      fingers.set(e.pointerId, { sx: e.screenX, sy: e.screenY, cx: e.clientX, cy: e.clientY, last: 0 });
    },
    move(e) {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      const page = Math.hypot(e.clientX - f.cx, e.clientY - f.cy);
      if (page < 16) return;
      const ratio = Math.hypot(e.screenX - f.sx, e.screenY - f.sy) / page;
      const before = f.last;
      Object.assign(f, { sx: e.screenX, sy: e.screenY, cx: e.clientX, cy: e.clientY, last: ratio });
      if (!(ratio > 0.2 && ratio < 12) || !before || Math.abs(ratio - before) > before * 0.04) return;
      const read = (ratio + before) / 2;
      measure = measure ? Math.min(measure, read) : read;
      const now = zoomed ? read > measure * 1.05 : read > measure * 1.12;
      if (now === zoomed) return;
      zoomed = now;
      tell(zoomed, { x: e.clientX, y: e.clientY });
    },
    up(e) {
      fingers.delete(e.pointerId);
    },
  };
}
