// A recording's own sound for everyone in the room (the owner: "다른 기기에서 올린 거는… 원본이
// 여기 없다고 뜨는데… 고쳐줘", and on 5 December: "그냥 그 방에 이게 파일이 올라가고 이건 방에
// 저장되고… 결국에 같은 파일을 공유하는 거잖아"). The sound goes into the room's `files`, in parts,
// under the take's own key, so my other devices and my friends hear the voice itself and not only
// the piano. What is put in goes up from what is in hand at that moment (`holdSound`), not read back
// from the device's store (a view whose store keeps nothing lost it before it was all sent). A file
// put in (m4a, mp3, aac, wav) goes up as that same file: everyone reads the same bytes. A take made
// in the app, or a file too big or of another kind, goes as a smaller copy (16 kHz, four bits a
// sample: about 8 kB a second). Whoever has the original and sees the room lacks it sends it; once.

import { encodeAdpcm, decodeAdpcm } from "../audio/adpcm.js";
import { fileOps, missingParts, partOps, FILE_PART_CHARS, MAX_FILE_PARTS, FILE_TYPES } from "../core/files.js";
import { toBase64, fromBase64 } from "../core/b64.js";
import { decodeWav } from "../audio/wav.js";
import { toMono, resample, louder } from "../audio/dsp.js";
import { decodeAudioFile } from "../audio/decode.js";

export const SHARE_RATE = 16000;
const LONG_RATE = 8000; // a very long take (over fifteen minutes) travels at half the rate
const PART_PAUSE_MS = 120; // between parts: the room's store takes them one by one
// A device's store that has not even opened by now is not waited for when the sound is at hand elsewhere
// (some app pages never answer, and whoever pressed ▶ first waited two and a half seconds for nothing).
const OPEN_MS = 250;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const queues = new WeakMap(); // session → { busy, waiting: [key], sent: Set, done: Promise }
const held = new Map(); // key → what was in hand when it was put in: { samples, rate, file } or { data, type }

// A sound file's kind as the room carries it, by its type or else its name; null for any other.
const KINDS = { "audio/mp4": "audio/mp4", "audio/x-m4a": "audio/mp4", "audio/m4a": "audio/mp4", "audio/mpeg": "audio/mpeg", "audio/mp3": "audio/mpeg",
  "audio/aac": "audio/aac", "audio/x-aac": "audio/aac", "audio/wav": "audio/wav", "audio/x-wav": "audio/wav", "audio/wave": "audio/wav", "audio/vnd.wave": "audio/wav" };
const ENDS = { m4a: "audio/mp4", mp3: "audio/mpeg", aac: "audio/aac", wav: "audio/wav" };
const MOST_CHARS = MAX_FILE_PARTS * FILE_PART_CHARS;
/** The type a sound file travels under as itself, or null (a video, another kind, or too big for the room's files). */
export function carriedType(file) {
  if (!file || !(file.size > 0)) return null;
  const end = String(file.name || "").toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  const type = KINDS[String(file.type || "").toLowerCase()] || (!file.type || file.type === "application/octet-stream" ? ENDS[end] : null) || null;
  if (!type || !FILE_TYPES.includes(type)) return null;
  return Math.ceil(file.size / 3) * 4 <= MOST_CHARS ? type : null;
}

/**
 * What is in hand as a sound is put in (its samples; the file it came from when it is that whole
 * file), so it goes up to the room from here and not from the device's store read back later.
 * Kept for this page's life, until the room has it whole.
 */
export function holdSound(key, { samples, rate, file = null }) {
  if (key && samples && rate) held.set(key, { samples, rate, file: carriedType(file) ? file : null });
}

/**
 * A picture (or any file) in hand as it goes up: `data` is its base64, `type` one the room's files
 * carry. Kept for this page's life, until the room has it whole, as a sound is.
 */
export function holdFile(key, { data, type }) {
  if (key && typeof data === "string" && FILE_TYPES.includes(type)) held.set(key, { data, type });
}

/**
 * A file another room carries, taken along (the owner, 12 December: "원본이 안들리고 피아노만 들리고. 다른
 * 방으로 내노래 가져갔을때"): when `files` (that room's files document) has it whole, it is held here as
 * those same bytes, so `shareTake` sends it into the room it now goes to even when this device never
 * kept it. True when it was there.
 */
export function holdFrom(files, key) {
  const f = key && files?.named?.(key);
  if (!f || typeof f.data !== "string" || !FILE_TYPES.includes(f.type)) return false;
  if (!held.has(key)) held.set(key, { data: f.data, type: f.type });
  return true;
}

/** What was put in on this page is still in hand (its samples, or the file as it goes up). */
export const inHand = (key) => held.has(key);

const isPicture = (type) => typeof type === "string" && type.startsWith("image/") && FILE_TYPES.includes(type);

/** The data to send for a sound in hand: the file itself, else the smaller copy; null when even that is too long. */
async function payloadOf(sound) {
  if (sound.data) return sound;
  if (sound.file) {
    const bytes = new Uint8Array(await sound.file.arrayBuffer());
    return { data: toBase64(bytes), type: carriedType(sound.file) };
  }
  const rate = shareRateFor(sound.samples.length / sound.rate);
  if (!rate) return null;
  const low = sound.rate === rate ? sound.samples : resample(sound.samples, sound.rate, rate);
  return { data: toBase64(encodeAdpcm(low, rate)), type: "audio/adpcm" };
}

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
  // (What was held for it is let go: nothing will send it.)
  if (local && session.transport === local && (app.limited || app.transport !== local)) return void held.delete(key);
  let q = queues.get(session);
  if (!q) queues.set(session, (q = { busy: false, waiting: [], sent: new Set(), done: Promise.resolve() }));
  if (q.sent.has(key) || q.waiting.includes(key)) return;
  q.waiting.push(key);
  if (!q.busy) q.done = run(app, session, q);
}

/**
 * Something is still to be put into this room (a take being sung as the room is left): shareDone waits for it
 * too, so the room's connection stays until it is in and has gone.
 */
export function holdOpen(session, promise) {
  let q = queues.get(session);
  if (!q) queues.set(session, (q = { busy: false, waiting: [], sent: new Set(), done: Promise.resolve() }));
  q.done = Promise.all([q.done, promise]).then(() => {}, (err) => console.warn(err));
  return promise;
}

/** Resolves once this session has sent every take asked of it, those asked meanwhile too. */
export async function shareDone(session) {
  for (let last = null; ;) {
    const done = queues.get(session)?.done;
    if (!done || done === last) return;
    last = done;
    await done;
  }
}

async function run(app, session, q) {
  q.busy = true;
  try {
    const files = await session.load("files");
    while (q.waiting.length) {
      const key = q.waiting.shift();
      if (!files) continue;
      if (files.namedProgress(key) >= 1) { q.sent.add(key); held.delete(key); continue; } // it is there
      // What was in hand when it was put in; else this device's own copy; else my place's (a view
      // that keeps nothing, or made on another of my devices).
      let sound = held.get(key) || null;
      if (!sound) {
        const kept = await app.blobs.get(key).catch(() => null);
        // A picture kept here goes as it is; a recording kept here is read (it may go as the smaller copy).
        if (kept && isPicture(kept.type)) sound = { data: toBase64(new Uint8Array(kept.data)), type: kept.type };
        const wav = !sound && kept && decodeWav(kept.data);
        if (wav) sound = { samples: toMono(wav.channels), rate: wav.rate };
      }
      if (!sound) {
        const mine = await app.mySounds?.sound(key);
        if (mine) sound = { samples: mine.samples, rate: mine.rate };
      }
      if (!sound) continue; // not here (yet): asked again later
      q.sent.add(key);
      const payload = await payloadOf(sound).catch(() => null);
      if (!payload) continue;
      if (held.has(key)) held.set(key, payload); // the samples are let go; what goes up stays until it is all there
      const { data, type } = payload;
      // Looked at again just before sending (two of my devices open at once send it once).
      if (files.namedProgress(key) >= 1) { held.delete(key); continue; }
      // Begun before (this device left the room halfway): the parts still missing, under the same file,
      // when what is here is that same file. Otherwise the whole of it (a second file under the name:
      // the room takes the first whole one, so one cut short never stands in the way).
      const begun = missingParts(files, key);
      const rest = begun && begun.type === type
        ? partOps(session.clock, { f: begun.f, n: begun.n, type, data, by: session.memberId || "", only: begun.missing })
        : [];
      const ops = rest.length ? rest : fileOps(session.clock, { type, data, by: session.memberId || "", name: key }).ops;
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
  const f = key && files?.nameOf(key);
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
 * `files` is the room's files document (already loaded). `ctx` (an audio context) reads a file that
 * went up as itself (m4a, mp3…); without one a fresh offline context does.
 */
export async function takeSound(app, files, key, ctx = null) {
  if (!key) return null;
  // What is in hand on this page first: a take just made, or a file just brought from another room
  // (heard at once, before all of it is in this room's files).
  const hand = held.get(key);
  if (hand?.samples && hand.rate) return { samples: hand.samples, rate: hand.rate, own: true };
  const going = typeof hand?.data === "string" && String(hand.type).startsWith("audio/") ? hand : null;
  // This device's own copy is the best there is; what goes up (and what the room has) may be the smaller one.
  const near = !!going || files?.namedProgress(key) >= 1;
  const kept = await app.blobs.get(key, near ? OPEN_MS : undefined).catch(() => null);
  const wav = kept && decodeWav(kept.data);
  if (wav) return { samples: wav.channels.length === 1 ? wav.channels[0] : toMono(wav.channels), rate: wav.rate, own: true };
  if (going) {
    const sound = await sharedSound(going, ctx).catch(() => null);
    if (sound) return { samples: sound.samples, rate: sound.rate, own: false };
  }
  const shared = files?.named(key);
  const sound = shared ? await sharedSound(shared, ctx).catch(() => null) : null;
  if (sound) return { samples: sound.samples, rate: sound.rate, own: false };
  const mine = await app.mySounds?.sound(key);
  return mine ? { samples: mine.samples, rate: mine.rate, own: false } : null;
}

/**
 * A file's bytes and type (a picture's full size): what is in hand on this page, else this device's
 * own copy, else the room's once it is all there. Null when none of them has it yet.
 */
export async function takeFile(app, files, key) {
  if (!key) return null;
  const mine = held.get(key);
  if (mine && typeof mine.data === "string" && mine.type) return { bytes: fromBase64(mine.data), type: mine.type };
  const kept = await app.blobs.get(key).catch(() => null);
  if (kept?.data && kept.type && kept.type !== "application/octet-stream") return { bytes: new Uint8Array(kept.data), type: kept.type };
  const shared = files?.named(key);
  return shared ? { bytes: fromBase64(shared.data), type: shared.type } : null;
}

/**
 * A sound in the room's files as samples: the smaller copy is read here; a file that went up as
 * itself is read the way it was read when it was put in (the browser's decoder), and made louder the
 * same way when it is quiet, so everyone hears what the one who put it in heard.
 */
async function sharedSound(shared, ctx) {
  if (shared.type === "audio/adpcm") return decodeAdpcm(fromBase64(shared.data));
  if (!shared.type.startsWith("audio/")) return null;
  const blob = new Blob([fromBase64(shared.data)], { type: shared.type });
  const reader = ctx || offlineContext();
  const { samples, rate } = await decodeAudioFile(reader, blob);
  return { samples: louder(samples).samples, rate };
}

function offlineContext() {
  const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  try {
    return Offline ? new Offline(1, 1, 44100) : null;
  } catch {
    return null;
  }
}
