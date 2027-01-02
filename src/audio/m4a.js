// A take as an .m4a, the kind every phone plays and every page may save (a page inside Claude may not save a .wav).
// The browser's own encoder does the work (WebCodecs): AAC where it has it (phones do), else Opus in the same box.

import { packM4a } from "./mp4.js";
import { resample } from "./dsp.js";

const RATE = 48000; // the one rate every encoder takes
const BLOCK = 4800;

/** The bytes of an .m4a, or null where this browser cannot make one. */
export async function encodeM4a(samples, rate) {
  const Encoder = globalThis.AudioEncoder;
  if (!Encoder || !globalThis.AudioData) return null;
  const mono = rate === RATE ? samples : resample(samples, rate, RATE);
  for (const [codec, name, extra] of [["aac", "mp4a.40.2", { aac: { format: "aac" } }], ["opus", "opus", {}]]) {
    const config = { codec: name, sampleRate: RATE, numberOfChannels: 1, bitrate: 128000, ...extra };
    try {
      if (!(await Encoder.isConfigSupported(config)).supported) continue;
      const frames = [];
      let setup = null;
      let wrong = null;
      const encoder = new Encoder({
        output: (chunk, meta) => {
          const bytes = new Uint8Array(chunk.byteLength);
          chunk.copyTo(bytes);
          frames.push(bytes);
          const d = meta?.decoderConfig?.description;
          if (d && !setup) setup = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)) : new Uint8Array(d.slice(0));
        },
        error: (err) => { wrong = err; },
      });
      encoder.configure(config);
      for (let at = 0; at < mono.length && !wrong; at += BLOCK) {
        const data = mono.slice(at, at + BLOCK);
        const block = new AudioData({ format: "f32-planar", sampleRate: RATE, numberOfFrames: data.length, numberOfChannels: 1, timestamp: Math.round((at / RATE) * 1e6), data });
        encoder.encode(block);
        block.close();
        while (encoder.encodeQueueSize > 40) await new Promise((r) => setTimeout(r, 4));
      }
      await encoder.flush();
      encoder.close();
      if (wrong || !frames.length || (codec === "aac" && !setup)) continue;
      return packM4a({ codec, frames, frameLength: codec === "aac" ? 1024 : 960, rate: RATE, channels: 1, setup });
    } catch (err) {
      console.warn(err);
    }
  }
  return null;
}
