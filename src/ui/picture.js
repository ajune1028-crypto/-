// Dots worked out here, shown as an image.
//
// The sand in a recording's glass is laid dot by dot into a canvas. Put on a page, a canvas is a sheet of its own there, which the browser puts
// together with all the others at every frame, however it was asked for; an image is painted into whatever it lies on. A board is one picture that
// the graphics card moves by itself (ui/plane.js): with sixteen recordings on it as canvases it was eighty sheets, and on a phone made wide it
// stood still for a moment again and again (the owner, 24 December: "화이트보드에서 축소하면 렉 개걸림"; measured anew 1 January).
//
// So what was laid is handed over as a file: the plainest kind there is, a bitmap as it stands in memory, which nobody has to pack or unpack. Where
// such an image loses its clearness (a browser may not know that part of it) the canvas itself is shown.

const HEAD = 122;
/** A bitmap file of w by h dots, four bytes each: red, green, blue, and how solid. */
function fileOf(dots, w, h) {
  const head = new DataView(new ArrayBuffer(HEAD));
  const say = (at, v) => head.setUint32(at, v, true);
  head.setUint16(0, 0x4d42, true); // "BM"
  say(2, HEAD + dots.byteLength);
  say(10, HEAD);
  say(14, HEAD - 14); // the fourth make of its header, the first that knows of clearness
  say(18, w);
  head.setInt32(22, -h, true); // from the top down
  head.setUint16(26, 1, true);
  head.setUint16(28, 32, true);
  say(30, 3); // each colour is where the next four say
  say(34, dots.byteLength);
  say(54, 0x000000ff);
  say(58, 0x0000ff00);
  say(62, 0x00ff0000);
  say(66, 0xff000000);
  say(70, 0x73524742); // sRGB
  return new Blob([head, dots], { type: "image/bmp" });
}

/** An <img> of those dots, and when it can be shown without a gap. */
async function imageOf(dots, w, h) {
  const url = URL.createObjectURL(fileOf(dots, w, h));
  const img = new Image(w, h);
  img.alt = "";
  img.draggable = false;
  img.decoding = "sync"; // (never a moment without it where it is put)
  img.src = url;
  try { await img.decode(); } finally { URL.revokeObjectURL(url); }
  return img;
}

let sure = null;
let fine = null;
/** Whether images made so are shown as they are here. Asked once. */
function sureOf() {
  return (sure ||= (async () => {
    try {
      const dots = new Uint8Array(8 * 8 * 4);
      for (let i = 0; i < 64; i++) dots.set([30, 200, 40, i % 2 ? 255 : 0], i * 4);
      const img = await imageOf(dots, 8, 8);
      const canvas = document.createElement("canvas");
      [canvas.width, canvas.height] = [8, 8];
      const pen = canvas.getContext("2d", { willReadFrequently: true });
      pen.drawImage(img, 0, 0);
      const d = pen.getImageData(0, 0, 2, 1).data;
      return d[3] === 0 && d[7] === 255 && d[4] < 60 && d[5] > 180 && d[6] < 70;
    } catch {
      return false;
    }
  })().then((yes) => (fine = yes)));
}

/** w by h dots (packed as a canvas's own are: red in the lowest byte, how solid in the highest) as something to put on a page: an image, or a canvas where images will not do. A promise. */
export async function pictureOf(dots, w, h) {
  const bytes = new Uint8ClampedArray(dots.buffer, dots.byteOffset, dots.byteLength);
  if (fine ?? (await sureOf())) {
    try { return await imageOf(bytes, w, h); } catch { /* the canvas, then */ }
  }
  return canvasOf(dots, w, h);
}

/** Those dots on a canvas: for what is moved or cut by itself, while it is. */
export function canvasOf(dots, w, h) {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [w, h];
  canvas.getContext("2d", { willReadFrequently: true }).putImageData(new ImageData(new Uint8ClampedArray(dots.buffer, dots.byteOffset, dots.byteLength), w, h), 0, 0);
  return canvas;
}
