// What differs between two screens measured by tools/same.mjs, said in words. Nothing here opens anything (tests/same-diff.test.js).

const LOOKS = {
  color: "글자색", backgroundColor: "바탕색", backgroundImage: "바탕 무늬", borderTopWidth: "테두리 굵기", borderTopColor: "테두리색", borderTopLeftRadius: "모서리",
  boxShadow: "그림자", opacity: "비침", fontSize: "글자 크기", fontWeight: "글자 굵기", filter: "효과", stroke: "선 색", fill: "채움 색",
};
const NEAR = 2; // px: less than this is the rounding of a screen
const short = (s) => (String(s).length > 60 ? String(s).slice(0, 57) + "…" : String(s));
const said = (t) => t.k.split(">").slice(-2).join(">") + (t.text ? ` "${short(t.text)}"` : "");

/**
 * The lines that tell how `now` differs from `was` (each [{ k, up, text, box: [x, y, w, h], look }], `up` the index of what
 * it stands in). A thing gone or come is told once, not each thing inside it; a thing that only went along with what it
 * stands in is not told.
 */
export function compare(was, now) {
  const lines = [];
  const [a, b] = [was, now].map((list) => new Map(list.map((t) => [t.k, t])));
  for (const t of was) if (!b.has(t.k) && !(t.up >= 0 && !b.has(was[t.up].k))) lines.push(`없어짐 ${said(t)}`);
  for (const t of now) if (!a.has(t.k) && !(t.up >= 0 && !a.has(now[t.up].k))) lines.push(`새로 생김 ${said(t)}`);
  const step = (t, o) => t.box.map((v, i) => o.box[i] - v);
  for (const t of was) {
    const o = b.get(t.k);
    if (!o) continue;
    if (t.text !== o.text) lines.push(`글이 바뀜 ${t.k.split(">").slice(-2).join(">")}: "${short(t.text)}" → "${short(o.text)}"`);
    const [dx, dy, dw, dh] = step(t, o);
    const host = t.up >= 0 ? was[t.up] : null;
    const along = host && b.has(host.k) ? step(host, b.get(host.k)) : [0, 0, 0, 0];
    const moved = [];
    if (Math.abs(dx - along[0]) >= NEAR || Math.abs(dy - along[1]) >= NEAR) moved.push(`자리 ${t.box[0]},${t.box[1]} → ${o.box[0]},${o.box[1]}`);
    if (Math.abs(dw) >= NEAR && Math.abs(dw - along[2]) >= NEAR || Math.abs(dh) >= NEAR && Math.abs(dh - along[3]) >= NEAR) moved.push(`크기 ${t.box[2]}×${t.box[3]} → ${o.box[2]}×${o.box[3]}`);
    if (moved.length) lines.push(`${moved.join(", ")} | ${said(o)}`);
    for (const [key, name] of Object.entries(LOOKS)) {
      if (t.look[key] === o.look[key]) continue;
      // A colour handed down is told where it begins.
      if (host && b.has(host.k) && host.look[key] === t.look[key] && b.get(host.k).look[key] === o.look[key]) continue;
      lines.push(`${name} ${short(t.look[key])} → ${short(o.look[key])} | ${said(o)}`);
    }
  }
  return lines;
}

/** Everything found (line → stops), each once, the ones seen at most stops first. */
export const tell = (found) => [...found].sort((p, q) => q[1].length - p[1].length).map(([line, at]) => `${line}\n    ${at.slice(0, 4).join(", ")}${at.length > 4 ? ` 등 ${at.length}곳` : ""}`).join("\n");
