// How what is on a room's page (ui/room-window.js) fits a page of any shape: how many people sit on its corner, where a
// drawing stands so that it fills the page as well as it can, and how large words on a board's map are.
// Only sums, so they are the same everywhere and tested (tests/page-fit.test.js).

/** People on a page's corner lap one behind the other by this much of a face (each still shows its letter)… */
export const LAP = 0.24;
/** …and take at most this much of the page's foot. */
const FOOT = 0.78;

/**
 * How many of n people sit on the lower right corner of a page `width` rem wide, each `face` rem large and at most `most`
 * of them: { shown, more }. Where there is no place for everyone the last place says how many more there are; where there
 * is but one place, whoever was there last has it.
 */
export function sitting(n, width, face, most = 4) {
  if (!(n > 0) || !(width > 0)) return { shown: 0, more: 0 };
  const places = Math.max(1, Math.min(most, Math.floor((width * FOOT - face) / (face * (1 - LAP)) + 0.01) + 1));
  if (n <= places || places === 1) return { shown: Math.min(n, places), more: 0 };
  return { shown: places - 1, more: n - places + 1 };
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
