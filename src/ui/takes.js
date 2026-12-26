// My recordings, wherever they are used from (비서, a note, a writing room that hides one in a word): a take's sound is found
// wherever it is kept - this device, my place, the room it was made in (the owner, 3 December: "원본이 없다고 뜬다고") - heard,
// kept, brought in from a file, and saved to the phone.

import { h, toast } from "./dom.js";
import { KEEP_RATE } from "./sound-in.js";
import { soundFromRoom } from "./originals.js";
import { takeBytes, isExample } from "./my-sounds.js";
import { warnIfFleeting } from "./keep-take.js";
import { addRefSound } from "../reference.js";
import { MAX_TAKE_MS } from "../core/song.js";
import { exampleTake } from "../audio/example.js";
import { audioContext } from "../audio/engine.js";
import { soundShape } from "../audio/analyze.js";
import { decodeAudioFile } from "../audio/decode.js";
import { encodeWav, decodeWav } from "../audio/wav.js";
import { resample, louder } from "../audio/dsp.js";
import { toBase64 } from "../audio/peaks.js";
import { newBlobId } from "../sync/blobs.js";

const bytesOf = (wav) => wav.buffer.slice(wav.byteOffset, wav.byteOffset + wav.byteLength);

/** Its sound as a file's bytes ({ data, type }), or null when it is nowhere. A part of a recording: just that part. */
export async function soundOf(app, s) {
  if (!s.blob) return null;
  const kept = (await takeBytes(app, s.blob)) || (isExample(s) ? null : await fromItsRoom(app, s));
  if (kept?.data) {
    const wav = s.offset && decodeWav(kept.data);
    if (!wav) return kept;
    const from = Math.round((s.offset / 1000) * wav.rate);
    return { data: bytesOf(encodeWav(wav.channels[0].subarray(from, from + Math.round(s.dur * wav.rate)), wav.rate)), type: "audio/wav" };
  }
  if (!isExample(s)) return null;
  // The app's own 예시 녹음 is simply made again.
  const wav = encodeWav(exampleTake(KEEP_RATE), KEEP_RATE);
  await app.blobs.put(s.blob, wav, "audio/wav");
  return { data: bytesOf(wav), type: "audio/wav" };
}

/** Out of the room it was made in, where everyone's originals are; from now on it is kept here and in my place too. */
async function fromItsRoom(app, s) {
  const got = await soundFromRoom(app, s.from?.room, s.blob);
  if (!got) return null;
  const wav = encodeWav(got.samples, got.rate);
  await app.blobs.put(s.blob, wav, "audio/wav");
  app.mySounds?.keep(s.blob);
  return { data: bytesOf(wav), type: "audio/wav" };
}

/** Its samples: { samples, rate }, or null. */
export async function samplesOf(app, s) {
  const kept = await soundOf(app, s);
  if (!kept) return null;
  const wav = decodeWav(kept.data);
  if (wav) return { samples: wav.channels[0], rate: wav.rate };
  const ctx = await audioContext({ wake: false });
  return ctx ? decodeAudioFile(ctx, new File([kept.data], "take", { type: kept.type || "audio/wav" })).catch(() => null) : null;
}

/** Not found anywhere: still on its way from my place, or truly gone (kept before there was one). */
export function sayMissing(app, s) {
  const part = app.mySounds?.progress(s.blob);
  toast(app.root, part !== null && part !== undefined && part < 1 ? `아직 받는 중이에요 ${Math.round(part * 100)}%` : "이 녹음의 소리가 남아 있지 않아요", 2600);
}

/** One recording heard at a time. onChange(id or null), onTime(id, 0…1). */
export function takePlayer(app, { onChange = () => {}, onTime = () => {} } = {}) {
  let turn = 0; // counts ▶ and ■: a ▶ still loading when another comes (or ■) gives way
  let now = null;
  let frame = 0;
  function stop() {
    turn++;
    cancelAnimationFrame(frame);
    if (!now) return;
    const was = now;
    now = null;
    was.el.pause();
    URL.revokeObjectURL(was.url);
    onTime(was.id, 0);
    onChange(null);
  }
  async function hear(s) {
    const again = now?.id === s.id;
    stop();
    if (again) return;
    const mine = turn;
    const kept = await soundOf(app, s);
    if (mine !== turn) return; // stopped, or another ▶, while it was found
    if (!kept) return void sayMissing(app, s);
    const url = URL.createObjectURL(new Blob([kept.data], { type: kept.type || "audio/wav" }));
    const el = new Audio(url);
    const me = { id: s.id, el, url };
    now = me;
    // Only its own end or refusal stops it. One stopped before its sound began settles late (play()
    // refuses then), and that must not stop the one heard now.
    el.onended = () => now === me && stop();
    el.play().catch(() => now === me && stop());
    const tick = () => {
      if (now !== me) return;
      onTime(me.id, Math.min(1, el.currentTime / (el.duration > 0 && Number.isFinite(el.duration) ? el.duration : s.dur || 1)));
      frame = requestAnimationFrame(tick);
    };
    tick();
    onChange(me.id);
  }
  return { hear, stop, playing: () => now?.id || null };
}

/** The sound kept on this device and in my place, and a line in the list. (Its notes are found in a room, where the piano is on.) */
export async function keepSound(app, samples, rate, name, { example = false } = {}) {
  samples = louder(samples).samples;
  const result = soundShape(samples, rate);
  const kept = rate === KEEP_RATE ? samples : resample(samples, rate, KEEP_RATE);
  const blob = newBlobId();
  await app.blobs.put(blob, encodeWav(kept, KEEP_RATE), "audio/wav");
  const sound = addRefSound(app.store, { name, dur: result.duration, notes: result.notes, peaks: toBase64(result.peaks), blob, example });
  if (!example) {
    app.mySounds?.keep(blob);
    warnIfFleeting(app);
  }
  return sound;
}

/** A picked or shared sound file, kept. Null when it cannot be read. */
export async function importSoundFile(app, file) {
  try {
    const ctx = await audioContext({ wake: false });
    if (!ctx) throw new Error("no audio");
    let { samples, rate } = await decodeAudioFile(ctx, file);
    if (samples.length > (rate * MAX_TAKE_MS) / 1000) samples = samples.subarray(0, Math.round((rate * MAX_TAKE_MS) / 1000));
    return await keepSound(app, samples, rate, file.name);
  } catch (err) {
    console.warn(err);
    return null;
  }
}

/**
 * 폰에 저장 (the owner, 22 November: "녹음 앱으로 하면 핸드폰 녹음 앱도 저장되고 여기서도 나오고"): through the share sheet
 * ('파일에 저장', or any app that takes a sound) or else as a download. soundFile is called as the finger goes down, so the
 * share sheet still opens from the tap itself (Safari asks for that).
 */
const files = new Map();
export function soundFile(app, s) {
  if (!files.has(s.id)) {
    files.set(s.id, soundOf(app, s).then((kept) => {
      if (!kept?.data) {
        files.delete(s.id);
        return null;
      }
      const type = kept.type || "audio/wav";
      const ext = /wav/.test(type) ? "wav" : /mp4|m4a|aac/.test(type) ? "m4a" : /mpeg|mp3/.test(type) ? "mp3" : /webm/.test(type) ? "webm" : /ogg/.test(type) ? "ogg" : "wav";
      const name = String(s.name || "녹음").replace(/[\\/:*?"<>|]+/g, "-").slice(0, 60);
      return new File([kept.data], `${name}.${ext}`, { type });
    }, () => null));
  }
  return files.get(s.id);
}
export async function saveToPhone(app, s) {
  const file = await soundFile(app, s);
  if (!file) return void sayMissing(app, s);
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: s.name || "녹음" });
      return;
    }
  } catch (err) {
    if (err?.name === "AbortError") return;
  }
  const url = URL.createObjectURL(file);
  const a = h("a", { href: url, download: file.name, style: { display: "none" } });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  toast(app.root, "폰에 저장했어요 (다운로드한 파일)", 2400);
}
