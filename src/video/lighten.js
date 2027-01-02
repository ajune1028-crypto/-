// A phone's video made light enough to travel with a room: its pictures drawn smaller and written again as H.264, which
// every phone and computer shows, its sound taken over as it is. The browser's own coders do the work (WebCodecs), much
// faster than the film runs. What is light already, and in that shape, goes as it is: not a picture of it changes.

import { readFilm, writeFilm, filmPlan, MOST_SECONDS } from "./film-file.js";
import { plainSoundEntry, soundTrack, soundTrackEntry } from "../audio/mp4.js";
import { encodeM4a } from "../audio/m4a.js";
import { toMono } from "../audio/dsp.js";

const WINDOW = 4 << 20;
const PICTURES = 30; // a second: more of them only weigh
const KEY_EVERY = 2; // seconds: how near a jump into the film lands
// What every browser shows: baseline, main and high, eight bits a colour.
const PLAIN = /^avc[13]\.(42|4d|58|64)/i;

/** A file read a window at a time (its samples lie one behind the other). */
function windowed(file) {
  let from = 0;
  let have = new Uint8Array(0);
  return async (at, n) => {
    if (at < from || at + n > from + have.length) {
      have = new Uint8Array(await file.slice(at, Math.min(file.size, at + Math.max(n, WINDOW))).arrayBuffer());
      from = at;
    }
    return have.slice(at - from, at - from + n);
  };
}

const MOST_HEARD = 200e6;
const TOO_LONG = "too long";
const NOT_READ = "not read";

/**
 * A film ready to travel: { blob, as: "is" | "same" | "light", silent } (as: the very file; its pictures and sound in a
 * plain .mp4; its pictures drawn smaller. silent: it had a sound that could not be taken over), or { wrong: "too long" |
 * "not read", seconds }. onProgress(0 … 1) while its pictures are written. signal: an AbortSignal.
 */
export async function lightFilm(file, { most, onProgress = () => {}, signal = null } = {}) {
  const film = await readFilm(async (at, n) => new Uint8Array(await file.slice(at, at + n).arrayBuffer()), file.size).catch(() => null);
  if (!film) {
    // Not an .mp4 (a .webm from a screen recorder): as it is, when it is light enough.
    return file.size <= most && /^video\/(mp4|webm)$/.test(file.type) ? { blob: file, as: "is", silent: false } : { wrong: NOT_READ };
  }
  const { video, audio, seconds } = film;
  const plain = PLAIN.test(video.codec || "");
  const sounds = !audio || !!plainSoundEntry(audio.entry);
  const brand = String.fromCharCode(...new Uint8Array(await file.slice(8, 12).arrayBuffer()));
  if (plain && sounds && file.size <= most && brand !== "qt  ") return { blob: file.type === "video/mp4" ? file : file.slice(0, file.size, "video/mp4"), as: "is", silent: false };
  if (seconds > MOST_SECONDS + 1) return { wrong: TOO_LONG, seconds };
  const sound = audio && (await soundOf(file, audio, film));
  const silent = !!audio && !sound;
  const heard = sound ? sound.frames.reduce((n, f) => n + f.data.length, 0) : 0;
  if (plain && video.size.reduce((n, s) => n + s, 0) + heard <= most * 0.98) {
    const read = windowed(file);
    const frames = [];
    for (let i = 0; i < video.pts.length; i++) frames.push({ data: await read(video.at[i], video.size[i]), at: video.pts[i], span: video.span[i], key: !!video.key[i] });
    return { blob: packed({ w: video.w, h: video.h, setup: video.setup, matrix: video.matrix, frames }, sound), as: "same", silent };
  }
  // Written smaller; once more, smaller still, should it weigh more than asked for.
  for (let room = most, tries = 0; tries < 3; tries++, room *= 0.7) {
    const plan = filmPlan({ w: video.w, h: video.h, seconds, most: room, sound: heard });
    if (!plan) return { wrong: TOO_LONG, seconds };
    const made = await smaller(file, video, plan, { seconds, onProgress, signal }).catch((err) => { if (signal?.aborted) throw err; console.warn(err); return null; });
    if (!made) return { wrong: NOT_READ, seconds };
    const blob = packed({ ...plan, setup: made.setup, matrix: video.matrix, frames: made.frames }, sound);
    if (blob.size <= most) return { blob, as: "light", silent };
  }
  return { wrong: TOO_LONG, seconds };
}

const packed = (video, audio) => new Blob(writeFilm({ video, audio }), { type: "video/mp4" });

/** The film's sound as it will stand beside its pictures: taken over where it is AAC, else heard and written again. */
async function soundOf(file, audio) {
  const entry = plainSoundEntry(audio.entry);
  if (entry) {
    const read = windowed(file);
    const frames = [];
    for (let i = 0; i < audio.pts.length; i++) frames.push({ data: await read(audio.at[i], audio.size[i]), span: Math.round(audio.span[i] * audio.scale) });
    return { entry, scale: audio.scale, start: audio.start, frames };
  }
  // (The whole file has to be in the memory for it: one of hundreds of megabytes would stop the page.)
  if (file.size > MOST_HEARD) return null;
  try {
    const Ctx = globalThis.OfflineAudioContext;
    const got = await new Ctx(1, 1, 48000).decodeAudioData(await file.arrayBuffer());
    const m4a = await encodeM4a(toMono(Array.from({ length: got.numberOfChannels }, (_, c) => got.getChannelData(c))), got.sampleRate);
    const t = m4a && soundTrack(m4a);
    return t ? { entry: soundTrackEntry(t), scale: t.timescale, start: 0, frames: t.samples.map(([at, n]) => ({ data: m4a.slice(at, at + n), span: 1024 })) } : null;
  } catch {
    return null;
  }
}

/** The track's pictures drawn on a smaller sheet, one after the other, and written again. */
async function smaller(file, track, plan, { seconds, onProgress, signal }) {
  if (!globalThis.VideoDecoder || !globalThis.VideoEncoder || !track.codec) return null;
  const reading = { codec: track.codec, description: track.setup, codedWidth: track.w, codedHeight: track.h };
  if (!(await VideoDecoder.isConfigSupported(reading)).supported) return null;
  const writing = await writerFor(plan);
  if (!writing) return null;
  const sheet = globalThis.OffscreenCanvas ? new OffscreenCanvas(plan.w, plan.h) : Object.assign(document.createElement("canvas"), { width: plan.w, height: plan.h });
  const g = sheet.getContext("2d", { alpha: false });
  const frames = [];
  let setup = null;
  let wrong = null;
  let wake = () => {};
  const fail = (err) => { wrong ||= err; wake(); };
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      frames.push({ data, at: chunk.timestamp / 1e6, span: 1 / PICTURES, key: chunk.type === "key" });
      const d = meta?.decoderConfig?.description;
      if (d && !setup) setup = new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0));
    },
    error: fail,
  });
  let last = -1;
  let key = -KEY_EVERY;
  const decoder = new VideoDecoder({
    output: (picture) => {
      try {
        const t = picture.timestamp / 1e6;
        if (wrong || t < -0.001 || t - last < 1 / PICTURES - 0.004) return;
        last = t;
        g.drawImage(picture, 0, 0, plan.w, plan.h);
        const next = new VideoFrame(sheet, { timestamp: Math.max(0, Math.round(t * 1e6)) });
        const alone = t - key >= KEY_EVERY;
        if (alone) key = t;
        encoder.encode(next, { keyFrame: alone });
        next.close();
        onProgress(Math.min(1, t / seconds));
      } catch (err) {
        fail(err);
      } finally {
        picture.close();
      }
    },
    error: fail,
  });
  try {
    encoder.configure(writing);
    decoder.configure(reading);
    encoder.ondequeue = decoder.ondequeue = () => wake();
    const read = windowed(file);
    for (let i = 0; i < track.pts.length; i++) {
      // Never many pictures in hand at once: each is as large as a screen.
      while (!wrong && !signal?.aborted && (decoder.decodeQueueSize > 5 || encoder.encodeQueueSize > 5)) {
        await new Promise((go) => { wake = go; setTimeout(go, 60); });
      }
      if (signal?.aborted) throw new Error("let go");
      if (wrong) throw wrong;
      const data = await read(track.at[i], track.size[i]);
      decoder.decode(new EncodedVideoChunk({ type: track.key[i] ? "key" : "delta", timestamp: Math.round((track.pts[i] - track.start) * 1e6), duration: Math.round(track.span[i] * 1e6), data }));
    }
    await decoder.flush();
    await encoder.flush();
    if (wrong) throw wrong;
    return frames.length && setup ? { frames, setup } : null;
  } finally {
    for (const coder of [decoder, encoder]) if (coder.state !== "closed") coder.close();
  }
}

/** The best way this browser has to write H.264 of this size. */
async function writerFor({ w, h, bits }) {
  for (const codec of ["avc1.64001f", "avc1.4d001f", "avc1.42001f"]) {
    for (const extra of [{ bitrateMode: "variable", latencyMode: "quality" }, {}]) {
      const config = { codec, width: w, height: h, bitrate: bits, framerate: PICTURES, avc: { format: "avc" }, ...extra };
      if ((await VideoEncoder.isConfigSupported(config).catch(() => null))?.supported) return config;
    }
  }
  return null;
}
