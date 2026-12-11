// Brush marks stamped on the graphics card, in its own language (GLSL on WebGL2), the way Procreate,
// Krita and ibisPaint paint. A 연필·크레용·에어브러시 line is hundreds of small pictures of the brush
// tip, each turned and sized where it lies. Stamped on the 2D canvas they are one call each, and a
// board full of pencil lines took a phone most of a second to draw again (entering it, zooming, the
// first line after a zoom). Here all the marks of a line go to the card at once and are stamped in
// one draw (instancing), then laid on the picture as one image. The picture is the same: marks laid
// over each other and then on the picture (source-over or source-atop) give what laying them one by
// one gives. Where WebGL2 is missing or lost, cardStamp says no and the caller stamps on 2D as before.

const VERTEX = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec2 at;
layout(location = 2) in vec4 axes;
layout(location = 3) in float strength;
uniform vec2 box;
out vec2 uv;
out float k;
void main() {
  vec2 p = at + axes.xy * corner.x + axes.zw * corner.y;
  uv = corner * 0.5 + 0.5;
  k = strength;
  gl_Position = vec4(p.x / box.x * 2.0 - 1.0, 1.0 - p.y / box.y * 2.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D tip;
in vec2 uv;
in float k;
out vec4 colour;
void main() { colour = texture(tip, uv) * k; }`;

/** Floats per mark: centre x, y; the tip's x axis; its y axis (device px); strength. */
export const QUAD = 7;
const MAX_SIDE = 4096;
const MAX_LOSSES = 2;

/**
 * off: never use the card - so far always, until it has been timed on a real phone against the 2D
 * canvas (plan 2026-12-11, 4.7 step 8: only for painting many lines again at once). force: use it
 * even where the graphics are drawn by the processor (SwiftShader and the like, slower than the 2D
 * canvas there; the screen scenarios run on one). What it did: marks and lines stamped; which
 * graphics it found.
 */
export const cardState = { off: true, force: false, stamped: 0, lines: 0, renderer: "" };
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

let card = null;
let gone = false;
let losses = 0;

function compile(gl, type, source) {
  const s = gl.createShader(type);
  gl.shaderSource(s, source);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader");
  return s;
}

function open() {
  if (card) return card.gl.isContextLost() ? null : card;
  if (gone || typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true });
    if (!gl) {
      gone = true;
      return null;
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || "program");
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const corners = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const marks = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, marks);
    const stride = QUAD * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 8);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 24);
    gl.vertexAttribDivisor(3, 1);
    gl.useProgram(prog);
    gl.uniform1i(gl.getUniformLocation(prog, "tip"), 0);
    gl.enable(gl.BLEND);
    // Premultiplied source-over, as the 2D canvas lays one picture on another.
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      card = null;
      if (++losses >= MAX_LOSSES) gone = true;
    });
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    cardState.renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || "");
    const soft = SOFTWARE.test(cardState.renderer);
    card = { canvas, gl, prog, vao, marks, soft, box: gl.getUniformLocation(prog, "box"), data: new Float32Array(QUAD * 256), tips: new WeakMap() };
    return card;
  } catch {
    gone = true;
    card = null;
    return null;
  }
}

function tipTexture(c, tip) {
  let tex = c.tips.get(tip);
  if (tex) return tex;
  const { gl } = c;
  tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tip);
  c.tips.set(tip, tex);
  return tex;
}

/** Whether marks are stamped on the card here (WebGL2 on a real graphics chip, not switched off). */
export function cardReady() {
  if (cardState.off) return false;
  const c = open();
  return !!c && (!c.soft || cardState.force);
}

/**
 * Marks laid on g by the card: `quads` holds n marks of QUAD floats in g's device pixels (the tip
 * picture spread over the square -1..1 by the two axes), stamped in order with g's own compositing.
 * True when done (or when none of it falls on g); false where the card cannot, and nothing is drawn.
 */
export function cardStamp(g, tip, quads, n) {
  if (cardState.off || !(n > 0)) return false;
  const c = open();
  if (!c || (c.soft && !cardState.force)) return false;
  const W = g.canvas.width;
  const H = g.canvas.height;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0, o = 0; i < n; i++, o += QUAD) {
    const ex = Math.abs(quads[o + 2]) + Math.abs(quads[o + 4]);
    const ey = Math.abs(quads[o + 3]) + Math.abs(quads[o + 5]);
    if (quads[o] - ex < x0) x0 = quads[o] - ex;
    if (quads[o] + ex > x1) x1 = quads[o] + ex;
    if (quads[o + 1] - ey < y0) y0 = quads[o + 1] - ey;
    if (quads[o + 1] + ey > y1) y1 = quads[o + 1] + ey;
  }
  const bx = Math.max(0, Math.floor(x0));
  const by = Math.max(0, Math.floor(y0));
  const bw = Math.min(W, Math.ceil(x1)) - bx;
  const bh = Math.min(H, Math.ceil(y1)) - by;
  // Nothing of it on this canvas: done, as the 2D stamps would draw nothing either.
  if (!(bw > 0 && bh > 0)) return true;
  if (bw > MAX_SIDE || bh > MAX_SIDE) return false;
  const { gl, canvas } = c;
  if (canvas.width < bw || canvas.height < bh) {
    canvas.width = Math.min(MAX_SIDE, Math.max(canvas.width, bw));
    canvas.height = Math.min(MAX_SIDE, Math.max(canvas.height, bh));
  }
  if (c.data.length < n * QUAD) c.data = new Float32Array(Math.max(n * QUAD, c.data.length * 2));
  const data = c.data;
  for (let i = 0, o = 0; i < n; i++, o += QUAD) {
    data[o] = quads[o] - bx;
    data[o + 1] = quads[o + 1] - by;
    data[o + 2] = quads[o + 2];
    data[o + 3] = quads[o + 3];
    data[o + 4] = quads[o + 4];
    data[o + 5] = quads[o + 5];
    data[o + 6] = quads[o + 6];
  }
  // The marks are drawn in the canvas's top-left corner (GL counts rows from the bottom).
  const y = canvas.height - bh;
  gl.viewport(0, y, bw, bh);
  gl.scissor(0, y, bw, bh);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(c.prog);
  gl.bindVertexArray(c.vao);
  gl.uniform2f(c.box, bw, bh);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tipTexture(c, tip));
  gl.bindBuffer(gl.ARRAY_BUFFER, c.marks);
  gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * QUAD), gl.STREAM_DRAW);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  if (gl.isContextLost()) return false;
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.drawImage(canvas, 0, 0, bw, bh, bx, by, bw, bh);
  g.restore();
  cardState.stamped += n;
  cardState.lines++;
  return true;
}
