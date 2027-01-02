// What was done last in a room, in its own words: a list says it instead of counting letters (the owner, 26 December: "12자
// 모시기가 있는 거는 진짜 뭔 쓸데없는 건지"). As a file list says who changed a file last, and as people find a room again: by the
// line somebody just wrote, the name of the recording just sung.
//
//   { k: "words" | "sound" | "photo" | "ink", t: its words or its name ("" for a photo or a drawing), by, at }

const MOST = 80;
const flat = (t) => String(t || "").replace(/\s+/g, " ").trim().slice(0, MOST);
const newest = (list) => list.reduce((a, b) => (b && (!a || b.at > a.at) ? b : a), null);

const inkLast = (strokes) => newest(strokes.map((s) => ({ k: "ink", t: "", by: s.by, at: s.at || 0 })));

/** The line the newest letter of these sheets stands in (each { chars, photos }), or the photo hidden after it. */
function wordsLast(sheets) {
  let best = null;
  for (const { chars } of sheets) {
    let at = -1;
    chars.forEach((c, i) => { if (String(c.v).trim() && (at < 0 || (c.at || 0) >= (chars[at].at || 0))) at = i; });
    if (at < 0 || (best && best.at >= (chars[at].at || 0))) continue;
    let a = at;
    let b = at;
    while (a > 0 && chars[a - 1].v !== "\n") a--;
    while (b < chars.length - 1 && chars[b + 1].v !== "\n") b++;
    best = { k: "words", t: flat(chars.slice(a, b + 1).map((c) => c.v).join("")), by: chars[at].by, at: chars[at].at || 0 };
  }
  return best;
}

/**
 * parts: { sheets: [{ chars, photos: [{ by, at }] }], strokes: [{ by, at }], clips: [{ name, by, at }], cards: [{ kind, text, name, by, at }] },
 * whatever the room has. Null when nothing is in it.
 */
export function lastThing({ sheets = [], strokes = [], clips = [], cards = [] }) {
  return newest([
    wordsLast(sheets),
    newest(sheets.flatMap((s) => (s.photos || []).map((p) => ({ k: "photo", t: "", by: p.by, at: p.at || 0 })))),
    inkLast(strokes),
    newest(clips.map((c) => ({ k: "sound", t: flat(c.name), by: c.by, at: c.at || 0 }))),
    newest(cards.map((c) => (c.kind === "note" ? { k: "words", t: flat(c.text), by: c.by, at: c.at || 0 } : c.kind === "song" ? { k: "sound", t: flat(c.name), by: c.by, at: c.at || 0 } : { k: "photo", t: "", by: c.by, at: c.at || 0 }))
      .filter((c) => c.k !== "words" || c.t)),
  ]);
}

/** Read back with care, as a list keeps it: { k, t, n (whose), c, h } or null. */
export function validLast(d) {
  if (!d || typeof d !== "object" || !["words", "sound", "photo", "ink"].includes(d.k)) return null;
  return { k: d.k, t: flat(d.t), ...(typeof d.n === "string" && d.n ? { n: d.n.slice(0, 30), c: Number.isInteger(d.c) ? d.c : 0, ...(typeof d.h === "string" ? { h: d.h } : {}) } : {}) };
}
