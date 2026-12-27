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
const SOUNDS = {
  // "띠리링": E6, G#6, B6, then E7 a hair later: a major arpeggio that rises like a spark.
  chime() {
    const out = new Float32Array(RATE * 1.2);
    [1318.5, 1661.2, 1975.5, 2637].forEach((f, i) => {
      for (const [mult, level] of [[1, 1], [2.76, 0.18], [5.4, 0.06]]) if (f * mult < RATE / 2.2) tone(out, { at: i * 0.065, f: f * mult, level: level * (i === 3 ? 0.6 : 1), until: (i === 3 ? 0.9 : 0.5) / mult });
    });
    return out;
  },
  // "뿅": one small round drop going up (two things came together), or down (they came apart).
  up: () => tone(new Float32Array(RATE * 0.16), { f: 430, to: 1180, attack: 0.005, until: 0.12 }),
  down: () => tone(new Float32Array(RATE * 0.16), { f: 880, to: 460, attack: 0.005, until: 0.12 }),
};
const made = {};
const samplesOf = (name) => (made[name] ||= SOUNDS[name]());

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
export const chime = (app, { soft = false } = {}) => sound(app, "chime", soft ? 0.08 : 0.18, !soft);
/** "뿅". */
export const pop = (app, { up = true } = {}) => sound(app, up ? "up" : "down", up ? 0.13 : 0.09, false);

/** A short buzz (a thing lifted or put in its place), where the phone can. */
export function buzz(app, ms = 8) {
  if (getSettings(app.store).haptics === false) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    // Not every device can buzz.
  }
}
