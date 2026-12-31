// Little sounds and touches that say something happened (the owner: "효과음도 색이 섞이는 띠리링").
// Each can be turned off in the settings (효과음, 진동). Sound only after a tap (browsers allow
// sound from a tap); the vibration only where the phone can.
//
// On the owner's phone the first of them was heard and none after it (26 and 27 December, twice: the first mending only saw to it that each was
// made, not that it came out). A browser lets go of the speaker once an outlet has been silent for half a minute (Chromium's
// SilentSinkSuspender) and opens it again when something sounds: by then a sound of a tenth of a second is over. The first was heard because
// its outlet had just been opened and was waited for. So each is a first one now: the small sounds have an outlet of their own, opened under
// the hand, waited for, and shut again soon after. Players keep theirs (audio/engine.js).

import { audioContext, isApple } from "../audio/engine.js";
import { encodeWav } from "../audio/wav.js";
import { getSettings } from "../identity.js";

const RATE = 24000;
const REST = 2200; // ms of quiet after which the outlet is shut

/** One bell or drop into `out`: from f to `to` Hz within `glide` s, up in `attack` s, gone `until` s after it began. */
function tone(out, { at = 0, f, to = f, glide = 0.06, level = 1, attack = 0.006, until }) {
  let turn = 0;
  const first = Math.round(at * RATE);
  for (let i = 0; i < (until + 0.02) * RATE && first + i < out.length; i++) {
    const s = i / RATE;
    turn += (2 * Math.PI * f * (to / f) ** Math.min(1, s / glide)) / RATE;
    const loud = s < attack ? s / attack : (0.0001 / level) ** Math.min(1, (s - attack) / (until - attack));
    out[first + i] += level * loud * Math.sin(turn);
  }
  return out;
}
// The first ones were bare sines on an even beat with a bell's harsh overtones, and sounded like a machine (the owner, 26 December: "지금
// 효과음 너무 기계적이야"; what they should be: "찌링뿅 뾰로롱 빙빵… 좀 작게"). These are struck as something small and wooden is: a soft knock,
// a warm tone of two strings a hair apart, overtones that die first, a small room round it; and no two notes come quite evenly.
/** One plucked note into `out`. at: s; f: Hz; level; long: s until it is gone. */
function pluck(out, { at, f, level = 1, long = 0.7 }) {
  for (const [mult, part, life] of [[1, 0.62, 1], [1.0025, 0.4, 0.9], [2.003, 0.13, 0.45], [3.93, 0.09, 0.12]]) {
    if (f * mult < RATE / 2.3) tone(out, { at, f: f * mult, level: level * part, attack: 0.007 / Math.sqrt(mult), until: long * life });
  }
  return knock(out, at, level * 0.05);
}
/** The knock of the finger: a few ms of dull noise. */
function knock(out, at, level) {
  const first = Math.round(at * RATE);
  let dull = 0;
  let seed = 7 + first;
  for (let i = 0; i < 0.012 * RATE && first + i < out.length; i++) {
    seed = (seed * 16807) % 2147483647;
    dull += 0.22 * (seed / 1073741823.5 - 1 - dull);
    out[first + i] += level * 3 * dull * (1 - i / (0.012 * RATE));
  }
  return out;
}
/** The small room it is in: a few soft echoes, each duller than the one before. */
function roomy(dry, wet = 0.2) {
  const out = Float32Array.from(dry);
  for (const [ms, much] of [[23, 0.7], [37, 0.6], [53, 0.45], [79, 0.34], [113, 0.24], [151, 0.15]]) {
    const late = Math.round((ms / 1000) * RATE);
    let dull = 0;
    for (let i = late; i < out.length; i++) {
      dull += 0.35 * (dry[i - late] - dull);
      out[i] += wet * much * dull;
    }
  }
  return out;
}
/** A drop: it goes from f to `to` as it closes, round, with a little of its octave. */
const drop = (out, { at = 0, f, to, level = 1, glide = 0.07, until = 0.16 }) => {
  tone(out, { at, f, to, glide, level, attack: 0.009, until });
  return tone(out, { at, f: f * 2, to: to * 2, glide, level: level * 0.12, attack: 0.009, until: until * 0.55 });
};
const SOUNDS = {
  // "찌링": two notes together with a breath between them, and a third over them that rings on.
  chime: () => roomy([[0, 784, 0.8, 0.5], [0.075, 987.8, 0.75, 0.6], [0.165, 1174.7, 0.8, 0.75], [0.285, 1568, 0.55, 1.05]].reduce((out, [at, f, level, long]) => pluck(out, { at, f, level, long }), new Float32Array(RATE * 1.5)), 0.24),
  // "뾰롱": a round drop going up and a smaller one after it (two things came together); "뿅" down, one (they came apart).
  up: () => roomy(drop(drop(new Float32Array(RATE * 0.42), { f: 392, to: 698, level: 0.95 }), { at: 0.085, f: 587, to: 1046, level: 0.5, until: 0.2 })),
  down: () => roomy(drop(new Float32Array(RATE * 0.36), { f: 660, to: 392, glide: 0.09, until: 0.19 })),
};
const made = {};
/** The sound itself, 24 kHz (made once). */
export const samplesOf = (name) => (made[name] ||= SOUNDS[name]());

let outlet = null; // { ctx }
let shutting = 0;
function shut() {
  const was = outlet;
  outlet = null;
  was?.ctx.close?.().catch(() => { /* it is shut already */ });
}
/** Resolves to it once it sounds, or to null. */
function open(ms = REST) {
  clearTimeout(shutting);
  shutting = setTimeout(shut, ms);
  if (outlet?.ctx.state === "running") return Promise.resolve(outlet.ctx);
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Ctx) return Promise.resolve(null);
  // (To a page inside another one, as in the Claude app, a phone gives sound only within a press, and a finger that is still down is none
  // yet: what was refused then is asked for again now.)
  if (!outlet || outlet.ctx.state === "closed") outlet = { ctx: new Ctx({ latencyHint: "interactive" }) };
  const { ctx } = outlet;
  try {
    // (Some apps' pages begin to sound only with something started inside the press itself.)
    const blip = ctx.createBufferSource();
    blip.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    blip.connect(ctx.destination);
    blip.start(0);
  } catch { /* resume still tries */ }
  return Promise.race([ctx.resume().catch(() => {}), new Promise((done) => setTimeout(done, 450))]).then(() => (ctx.state === "running" ? ctx : null));
}
/** A hand is on something that will sound: the speaker is opened now, so that it sounds in time. */
export function ready(app) {
  if (!isApple() && getSettings(app.store).soundEffects !== false) open();
}

const urls = {};
/** The other way out: as a small recording, played by the page's own player. */
function aloud(name, level) {
  try {
    // (A little quiet before it: the speaker wakes meanwhile.)
    const all = () => { const s = samplesOf(name); const out = new Float32Array(s.length + RATE * 0.12); out.set(s, RATE * 0.12); return out; };
    const player = new Audio((urls[name] ||= URL.createObjectURL(new Blob([encodeWav(all(), RATE)], { type: "audio/wav" }))));
    player.volume = Math.min(1, level);
    player.play().catch(() => { /* not even so */ });
  } catch { /* no player here */ }
}

async function sound(app, name, level, apple) {
  if (getSettings(app.store).soundEffects === false) return;
  const samples = samplesOf(name);
  const long = (1000 * samples.length) / RATE;
  // On an iPhone it is heard only when the app is making sound already (but for what is asked for): waking the sound there would stop the
  // music or the video someone has on while they tidy their home.
  const ctx = isApple() ? await audioContext({ wake: apple }) : await open(long + REST);
  if (!ctx || ctx.state !== "running") return void (isApple() || aloud(name, level));
  const from = ctx.createBufferSource();
  from.buffer = ctx.createBuffer(1, samples.length, RATE);
  from.buffer.copyToChannel(samples, 0);
  const loud = ctx.createGain();
  loud.gain.value = level;
  from.connect(loud);
  loud.connect(ctx.destination);
  const at = Math.max(ctx.currentTime + 0.02, 0.1); // (never in the outlet's very first moment)
  from.start(at);
  from.onended = () => loud.disconnect();
  if (isApple()) return;
  // Seen to: the outlet's clock only goes on while the speaker takes what is given to it.
  setTimeout(() => {
    if (ctx.state === "running" && ctx.currentTime > at) return;
    if (outlet?.ctx === ctx) shut();
    aloud(name, level);
  }, 320);
}

/** "띠리링", softly, with a little shimmer. soft: half as loud. */
export const chime = (app, { soft = false } = {}) => sound(app, "chime", soft ? 0.075 : 0.15, !soft);
/** "뿅". */
export const pop = (app, { up = true } = {}) => sound(app, up ? "up" : "down", up ? 0.12 : 0.1, false);

/** A short buzz (a thing lifted or put in its place), where the phone can. */
export function buzz(app, ms = 8) {
  if (getSettings(app.store).haptics === false) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    // Not every device can buzz.
  }
}
