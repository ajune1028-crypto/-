// How what is on a room's page (ui/room-window.js) fits a page of any shape: how many of its people are written under it,
// where a drawing stands so that it fills the page as well as it can, and how large words on a board's map are.
// Only sums, so they are the same everywhere and tested (tests/page-fit.test.js).

/**
 * Of n people in a room, how many faces and how many names are written on `room` rem of its card, and how many more there
 * are than are said: { faces, named, more }. Three faces at most lap one behind the other; names once at least two of them
 * (or the only one) have room beside the faces, four at most; none on a narrow door (`names` false).
 */
export function saidPeople(n, room, names = true) {
  if (!(n > 0) || !(room > 0)) return { faces: 0, named: 0, more: 0 };
  const faces = Math.min(n, room < 4.2 && !names ? 2 : 3);
  const left = room - 1.02 - (faces - 1) * 0.82 - 0.36;
  const fit = Math.min(n, 4, Math.floor((left - (n > 2 ? 1 : 0)) / 2.3));
  const named = names && fit >= Math.min(n, 2) ? fit : 0;
  return { faces, named, more: n - (named || faces) };
}

/**
 * How large a name `em` ems long is written where it has `room` rem: { size, lines }. As large as it can be on one line;
 * where that would be too small to read at a glance, on two.
 */
export function nameSize(em, room, { most = 1.04, least = 0.78, two = 0.82 } = {}) {
  const one = room / Math.max(0.1, em);
  return one >= least ? { size: Math.min(most, one), lines: 1 } : { size: two, lines: 2 };
}

/**
 * Where a picture (100 × 60) stands on a page w × h so that what is drawn on it (box: x0, y0, x1, y1 in the picture)
 * is in the middle and as large as the page lets it, a few lines never blown up beyond `most` times the whole picture's
 * own fit. { left, top, width, height } in the page's units.
 */
export function pictureSpot(box, w, h, { pad = 0, most = 2 } = {}) {
  const whole = Math.min(w / 100, h / 60);
  const [x0, y0, x1, y1] = Array.isArray(box) && box.length === 4 && box.every(Number.isFinite) && box[2] > box[0] && box[3] > box[1] ? box : [0, 0, 100, 60];
  const s = Math.max(0, Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (y1 - y0), whole * most));
  return { left: w / 2 - (s * (x0 + x1)) / 2, top: h / 2 - (s * (y0 + y1)) / 2, width: 100 * s, height: 60 * s };
}

/**
 * A wave ("0123456789…", one bar a digit) drawn with n bars: what is louder shows, and a quiet recording's shape is seen
 * as well as a loud one's (its loudest bar is full height). Heights from 0 to 1.
 */
export function waveBars(digits, n) {
  const from = [...String(digits)].map(Number).filter(Number.isFinite);
  if (!from.length || n < 1) return [];
  const top = Math.max(1, ...from);
  return Array.from({ length: n }, (_, i) => {
    const a = (i * from.length) / n;
    const b = Math.max(a + 1e-6, ((i + 1) * from.length) / n);
    let most = 0;
    let sum = 0;
    let count = 0;
    for (let k = Math.floor(a); k < Math.min(from.length, Math.ceil(b)); k++) {
      most = Math.max(most, from[k]);
      sum += from[k];
      count++;
    }
    return (most * 0.6 + (sum / count) * 0.4) / top;
  });
}

/** How wide words are, in ems: Korean letters full, others about half (enough to choose a size by). */
export function emWidth(text) {
  let w = 0;
  for (const c of String(text)) w += /[ᄀ-ᇿ⺀-꓿가-힣豈-﫿︰-﹏＀-￯]|\p{Extended_Pictographic}/u.test(c) ? 0.95 : c === " " ? 0.28 : /[A-Z]/.test(c) ? 0.68 : /[.,:;!'|il·]/.test(c) ? 0.3 : 0.57;
  return w;
}
