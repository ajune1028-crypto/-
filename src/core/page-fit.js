// How what is on a room's page (ui/room-window.js) fits a page of any shape: how many of its people are written under it,
// where a drawing stands so that it fills the page as well as it can, and how large words on a board's map are.
// Only sums, so they are the same everywhere and tested (tests/page-fit.test.js).

/** How wide n faces are, each lapped behind the one before, in rem (ui/theme.css .room-people). */
export const facesWide = (n) => (n > 0 ? 1.02 + (n - 1) * 0.82 : 0);
const PLUS = 1; // rem: "+3" and the gap before it
/** How wide what saidPeople() says is once it stands, in rem. */
export const saidWide = ({ faces, named, more }, said = []) => facesWide(Math.max(faces, more > 0 ? 1 : 0)) + (named ? 0.36 + said[named - 1] : 0) + (more > 0 && faces ? PLUS : 0);

/**
 * Of n people in a room, how many faces and how many names are written on `room` rem of its card, and how many more there
 * are than are said: { faces, named, more }. said: how wide the first name, the first two, … are together, in rem (none:
 * no names there). Three faces at most lap one behind the other; names once two of them (or the only one) have room beside
 * the faces; what does not fit is counted, never cut; and where not even one face has its count beside it, how many there are
 * stands in one face's place (faces 0, more: all of them).
 */
export function saidPeople(n, room, said = []) {
  if (!(n > 0) || !(room > 0)) return { faces: 0, named: 0, more: 0 };
  let named = 0;
  const all = Math.min(n, 3);
  for (let k = Math.min(n, said.length); k >= Math.min(n, 2) && k > 0 && !named; k--) {
    if (facesWide(all) + 0.36 + said[k - 1] + (n > k ? PLUS : 0) <= room) named = k;
  }
  if (named) return { faces: all, named, more: n - named };
  let faces = all;
  while (faces > 1 && facesWide(faces) + (n > faces ? PLUS : 0) > room) faces--;
  if (n > faces && facesWide(faces) + PLUS > room) faces = 0;
  return facesWide(Math.max(1, faces)) > room + 0.02 ? { faces: 0, named: 0, more: 0 } : { faces, named: 0, more: n - faces };
}

/**
 * How a day is written on `room` rem of a card's line: { size, two, lines }. day: how wide "12월 23일 수" is, in ems of the day; year:
 * how much its year adds before it (0: it says none). The same in every room (the owner, 26 December: "그 방 가로 크기에 맞춰서 그것도 맞추게",
 * "몇년 몇월 몇일 몇요일"): all of it, as large as `most` and as its line lets it be; where that would be too small to read the year
 * stands over it (two) and the rest is large again; nothing is ever cut or left out. What is left of the line at its sides is
 * drawn as one (lines) where it is long enough to be seen as a line. sides: at how many of its sides that is.
 */
export function daySize(day, year, room, { most = 0.82, least = 0.66, gap = 0.4, sides = 2, line = 0.7, two = true } = {}) {
  const fit = (ems) => Math.min(most, Math.floor((room / Math.max(0.1, ems)) * 1000) / 1000);
  const over = two && year > 0 && fit(day + year) < least;
  const size = fit(over ? day : day + year);
  return { size, two: over, lines: !over && (room - size * (day + year)) / sides - gap >= line };
}

/**
 * The day in the very middle of its line, with small ends (its year at the left, its weekday or the time of that day at the
 * right): { size, two, lines }. core: how wide the day alone is; end: the wider of its ends, both in ems of the day. Both ends
 * take as much, so the day never leaves the middle. Too narrow for that, the ends stand over the day (two).
 */
export function dayMiddle(core, end, room, { most = 0.82, least = 0.66, gap = 0.3, line = 0.45 } = {}) {
  const fit = (ems) => Math.min(most, Math.floor((room / Math.max(0.1, ems)) * 1000) / 1000);
  const across = core + 2 * (end ? end + gap : 0);
  const over = end > 0 && fit(across) < least;
  const size = fit(over ? core : across);
  return { size, two: over, lines: over || (room - size * across) / 2 >= line };
}

/**
 * How large a name `em` ems long is written where it has `room` rem: { size, lines }. As large as it can be on one line;
 * where that would be too small to read at a glance, on two.
 */
export function nameSize(em, room, { most = 1.04, least = 0.74, two = 0.8 } = {}) {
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

const ease = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
/**
 * A voice as dunes of sand (ui/voice-sand.js): how high it lies at each of `w` px along its glass, 0 (a thin layer, where nobody sings) to 1
 * (the loudest of it), round everywhere. px: how many of them are one of the page's; lead: how far from its left end a ▶ stands: about that
 * it lies low and rises after it, so the sound comes out of the ▶. far: the dune seen behind it, longer and softer.
 */
export function duneHeights(digits, w, { px = 1, lead = 0, far = false } = {}) {
  const wide = Math.ceil(w);
  const n = Math.max(far ? 2 : 3, Math.min(far ? 10 : 20, Math.round(w / px / (far ? 18 : 9))));
  const loud = waveBars(digits, n);
  const out = new Float32Array(wide);
  if (!loud.length) return out;
  const soft = loud.map((v, i) => ((loud[i - 1] ?? v) + 2 * v + (loud[i + 1] ?? v)) / 4);
  const at = (i) => soft[Math.max(0, Math.min(n - 1, i))];
  for (let x = 0; x < wide; x++) {
    // (Behind, everything stands a little further along.)
    const u = ((x + 0.5) / w) * n - 0.5 - (far ? 0.35 : 0);
    const i = Math.floor(u);
    const t = u - i;
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const v = (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t) / 2;
    const up = lead ? 0.12 + 0.88 * ease((x - lead * 0.5) / (lead * 1.5)) : 1;
    out[x] = Math.max(0, Math.min(1, (far ? 0.14 + 0.92 * v : v) * up));
  }
  return out;
}

/** How wide words are, in ems: Korean letters full, others about half (enough to choose a size by). */
export function emWidth(text) {
  let w = 0;
  for (const c of String(text)) w += /[ᄀ-ᇿ⺀-꓿가-힣豈-﫿︰-﹏＀-￯]|\p{Extended_Pictographic}/u.test(c) ? 0.95 : c === " " ? 0.28 : /[A-Z]/.test(c) ? 0.68 : /[.,:;!'|il·]/.test(c) ? 0.3 : 0.57;
  return w;
}
