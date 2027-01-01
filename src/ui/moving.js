// An animation as one small moving picture, for the rooms that hold pictures and no frames (the owner, 1 January: "애니메이션도 추가도 되게끔
// 하고… 방끼리 호환이 진짜 잘 돼야 돼"): a GIF is a picture to a card and to a paper, and plays by itself wherever it lies. Cut a little
// larger than what is drawn; see-through where its paper is.

import { onePass, frameDocOf } from "../core/anim.js";
import { PAPERS } from "../core/draw.js";
import { ColourCount, GifWriter, gifDelays } from "../core/gif.js";
import { inkBox } from "../core/preview.js";
import { toBase64 } from "../core/b64.js";
import { paintLayers, fixedInk } from "./ink.js";

const SIDES = [260, 220, 180, 150, 120, 96]; // px of its longer side, the largest that fits is taken
const FRAMES = 40;
const COLOURS = 48;
const ROOM = 0.06; // round what is drawn, of its longer side

/** { kind: "photo", src, w, h, alpha } from an open animation whose frames have been read, or null when nothing is drawn. */
export async function filmAsPhoto(session, { maxChars = 45000 } = {}) {
  const doc = session.doc("anim");
  const { fps, loop, paper } = doc.settings();
  const fill = (PAPERS.find(([k]) => k === paper) || PAPERS[0])[1];
  const lines = (id) => session.doc(frameDocOf(id)).strokes();
  const runs = [];
  for (const id of onePass(doc)) (runs.at(-1)?.id === id ? runs.at(-1).n++ : runs.push({ id, n: 1 }));
  const under = lines("bg");
  const box = inkBox([under, ...new Set(runs.map((r) => lines(r.id)))]);
  if (!box) return null;
  const room = Math.max(box[2] - box[0], box[3] - box[1]) * ROOM;
  const [x, y, w, high] = [box[0] - room, box[1] - room, box[2] - box[0] + 2 * room, box[3] - box[1] + 2 * room];
  for (const most of [FRAMES, FRAMES / 2, FRAMES / 4]) {
    // (A long one keeps its time: fewer pictures, each held for those left out.)
    const step = Math.max(1, runs.length / most);
    const kept = [];
    runs.forEach((r, i) => { const at = Math.floor(i / step); if (kept[at]) kept[at].n += r.n; else kept[at] = { ...r }; });
    const list = kept.filter(Boolean);
    const delays = gifDelays(list.map((r) => r.n), fps);
    for (const side of SIDES) {
      const k = side / Math.max(w, high);
      const [W, H] = [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(high * k))];
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      const g = c.getContext("2d", { willReadFrequently: true });
      if (!g) return null;
      const shots = [];
      const count = new ColourCount();
      for (const { id } of list) {
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, W, H);
        if (fill) { g.fillStyle = fill; g.fillRect(0, 0, W, H); }
        paintLayers(g, [{ strokes: under }, { strokes: lines(id) }], W, H, [k, 0, 0, k, -x * k, -y * k], fixedInk);
        const px = g.getImageData(0, 0, W, H).data;
        shots.push(px);
        count.add(px, !fill);
        await new Promise((r) => setTimeout(r, 0));
      }
      const writer = new GifWriter({ width: W, height: H, palette: count.palette(fill ? COLOURS : COLOURS - 1), loop: loop !== "once", clear: !fill });
      shots.forEach((px, i) => writer.frame(px, delays[i]));
      const src = "data:image/gif;base64," + toBase64(writer.finish());
      if (src.length <= maxChars) return { kind: "photo", src, w: W, h: H, ...(fill ? {} : { alpha: true }) };
    }
  }
  return null;
}
