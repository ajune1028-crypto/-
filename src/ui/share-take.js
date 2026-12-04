// A recording's own sound for everyone in the room (the owner: "다른 기기에서 올린 거는… 원본이
// 여기 없다고 뜨는데… 고쳐줘"). The take stays whole on the device that made it; a smaller copy
// (16 kHz, four bits a sample: about 8 kB a second) goes into the room's `files`, in parts, under
// the take's own key, so my other devices and my friends hear the voice itself and not only the
// piano. Whoever has the original and sees the room lacks it sends it; it is sent once.

import { encodeAdpcm, decodeAdpcm } from "../audio/adpcm.js";
import { fileOps, missingParts, partOps, FILE_PART_CHARS, MAX_FILE_PARTS } from "../core/files.js";
import { toBase64, fromBase64 } from "../core/b64.js";
import { decodeWav } from "../audio/wav.js";
import { toMono, resample } from "../audio/dsp.js";

export const SHARE_RATE = 16000;
const LONG_RATE = 8000; // a very long take (over fifteen minutes) travels at half the rate
const PART_PAUSE_MS = 120; // between parts: the room's store takes them one by one

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const queues = new WeakMap(); // session → { busy, waiting: [key], sent: Set, done: Promise }

const fits = (rate) => Math.floor((MAX_FILE_PARTS * FILE_PART_CHARS * 0.75 - 16) / (rate / 2));
/** The longest take that fits the room's files, in seconds (at the lower rate). */
export const MAX_SHARED_SECONDS = fits(LONG_RATE);
/** The rate a take this long travels at: 16 kHz while it fits, 8 kHz for a very long one; 0 when even that is too long. */
export function shareRateFor(seconds) {
  return seconds <= fits(SHARE_RATE) ? SHARE_RATE : seconds <= fits(LONG_RATE) ? LONG_RATE : 0;
}

/**
 * Makes sure the room has this take's sound: sends it (in the background) when this device has
 * the original and the room has none, or finishes it when a sending was cut short (the room was
 * left halfway). A take not found here yet (still being kept) is tried again on the next call.
 * Safe to call often. `shareDone(session)` resolves when what was asked has gone.
 */
export function shareTake(app, session, key) {
  if (!key || !session || session.transport?.readOnly || app.transport?.readOnly) return;
  // A room kept on this device only has nobody to send it to, and the take is already here: a copy
  // in its files would only fill the device's small store (localStorage) until nothing more fits.
  const local = app.local?.();
  if (local && session.transport === local && (app.limited || app.transport !== local)) return;
  let q = queues.get(session);
  if (!q) queues.set(session, (q = { busy: false, waiting: [], sent: new Set(), done: Promise.resolve() }));
  if (q.sent.has(key) || q.waiting.includes(key)) return;
  q.waiting.push(key);
  if (!q.busy) q.done = run(app, session, q);
}

/** Resolves once this session has sent every take asked of it so far. */
export function shareDone(session) {
  return queues.get(session)?.done || Promise.resolve();
}

async function run(app, session, q) {
  q.busy = true;
  try {
    const files = await session.load("files");
    while (q.waiting.length) {
      const key = q.waiting.shift();
      if (!files) continue;
      if (files.namedProgress(key) >= 1) { q.sent.add(key); continue; } // it is there
      const kept = await app.blobs.get(key).catch(() => null);
      const wav = kept && decodeWav(kept.data);
      // Not on this device (a view that keeps nothing, or made on another of my devices): my place's copy.
      const mine = wav ? null : await app.mySounds?.sound(key);
      if (!wav && !mine) continue; // not here (yet): asked again later
      q.sent.add(key);
      const mono = wav ? toMono(wav.channels) : mine.samples;
      const from = wav ? wav.rate : mine.rate;
      const rate = shareRateFor(mono.length / from);
      if (!rate) continue;
      const low = from === rate ? mono : resample(mono, from, rate);
      const data = toBase64(encodeAdpcm(low, rate));
      // Begun before (this device left the room halfway): the parts still missing, under the same file.
      // Otherwise (looked again just before sending, so two of my devices open at once send it once) whole.
      const begun = missingParts(files, key);
      if (!begun && files.namedProgress(key) > 0) continue;
      const ops = begun
        ? partOps(session.clock, { f: begun.f, n: begun.n, type: begun.type, data, by: session.memberId || "", only: begun.missing })
        : fileOps(session.clock, { type: "audio/adpcm", data, by: session.memberId || "", name: key }).ops;
      for (const op of ops) {
        if (!session.docs) return;
        session.commit("files", [op]);
        await pause(session.partPauseMs ?? PART_PAUSE_MS);
      }
    }
  } catch (err) {
    console.warn(err);
  } finally {
    q.busy = false;
  }
}

/**
 * How much of a take's sound the room's store has taken from here while it is being sent (0 to 1): its
 * parts in the room less the ones still waiting to go (the session's outbox, kept until the store takes
 * them). Null when none of it is on its way: not begun, or all of it taken.
 */
export function sendingShare(session, files, key) {
  const f = key && files?.names.get(key);
  const file = f && files.files.get(f);
  if (!file) return null;
  let waiting = 0;
  for (const entry of session.outbox || []) {
    if (entry.doc !== "files") continue;
    for (const op of entry.ops) if (op.f === f) waiting++;
  }
  const taken = file.parts.size - waiting;
  return taken >= file.n ? null : Math.max(0, taken) / file.n;
}

/**
 * A take's sound: this device's own copy if it has one, else the room's, else my place's (a take of
 * mine that this device lost or never had). { samples, rate } or null.
 * `files` is the room's files document (already loaded).
 */
export async function takeSound(app, files, key) {
  if (!key) return null;
  const kept = await app.blobs.get(key).catch(() => null);
  const wav = kept && decodeWav(kept.data);
  if (wav) return { samples: toMono(wav.channels), rate: wav.rate, own: true };
  const shared = files?.named(key);
  const sound = shared?.type === "audio/adpcm" ? decodeAdpcm(fromBase64(shared.data)) : null;
  if (sound) return { samples: sound.samples, rate: sound.rate, own: false };
  const mine = await app.mySounds?.sound(key);
  return mine ? { samples: mine.samples, rate: mine.rate, own: false } : null;
}
