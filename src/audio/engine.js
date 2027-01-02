// Plays a song: every clip on every row at once, from the playhead on, as
// piano notes or as the recorded sound.
//
// Sounds are booked a little ahead on the audio engine's own clock, so a busy
// screen never shakes the rhythm. The app keeps one audio context; browsers
// only allow sound after a tap, so it is made (or woken) from a tap.

import { PianoVoice, reverbImpulse, reverbMix } from "./piano.js";
import { Stretcher } from "./stretch.js";

const LOOKAHEAD = 0.25; // seconds booked ahead
const TICK_MS = 40;
const TAIL_MS = 400; // after the last clip ends, before stopping
const STILL_MS = 1600; // a clock that has not gone on for so long has lost its sound
const FADE = 0.006; // a recording's clip comes in over this, and goes out over this after its end
// A recording at another speed is made as it plays: its first moment at once, then a piece at a time,
// far enough ahead that a page in the background (whose timers run once a second) never runs dry.
const FIRST_PIECE = 0.4;
const PIECE = 1;
const AHEAD = 2.5;
const CLOSE = 0.35; // when less than this is made, the next piece is not left for the next tick
const JOIN = 0.005; // what two pieces share, one fading into the other

let shared = null;
/**
 * The page was away, or the phone took the sound: it may never come back to this one. An app opened from an iPhone's or iPad's home screen does not get
 * its sound back at all: resume() never answers (WebKit 291892, 281566), or the context says it runs and its clock stands still. Nobody looked whether
 * the clock went, so ▶ did nothing at times, and then it did again (the owner, 2 January: "되다가 안 돼 지금. 뭐 나갔다 들어왔다던가").
 */
let doubt = false;
let dead = false; // none went at the last press: the next one begins with another
const SPARE_MS = 200; // a clock that has not gone on after this may have stopped for good: another is opened beside it (while the press still counts)
const WAIT_MS = 2600; // and no longer than this is any of them waited for
const LATER_MS = 900; // one that the phone had taken is used again only when the new one has not begun by then (its clock may go and nothing be heard)
const older = new Map(); // contexts that may still come round → from when they count; the first whose clock goes is used, the others are let go

function make() {
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Ctx) return null;
  const ctx = new Ctx({ latencyHint: "interactive" });
  // iOS also stops a context when a call or another app takes the sound ("interrupted").
  ctx.addEventListener?.("statechange", () => { if (ctx === shared && ctx.state === "interrupted") doubt = true; });
  return ctx;
}
if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => { if (document.hidden && shared) doubt = true; });

/** Another one in its place. The one before is not shut yet: it may only have been slow. Where none can be made the one there is stays. */
function beside(later = 0) {
  const next = make();
  if (!next) return;
  if (shared) older.set(shared, performance.now() + later);
  shared = next;
  doubt = dead = false;
}
const shut = (ctx) => ctx.close?.()?.catch?.(() => { /* it is shut already */ });

/** Asks a context that sleeps to go on. All of it is done within the press itself: nothing is waited for before. */
function rouse(ctx) {
  if (ctx.state !== "suspended" && ctx.state !== "interrupted") return;
  // Some phone app views begin making sound only once a sound has started inside the tap itself
  // (resume alone is not enough there): a silent sample, started before anything is awaited.
  try {
    const blip = ctx.createBufferSource();
    blip.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    blip.connect(ctx.destination);
    blip.start(0);
  } catch {
    // Nothing to wake with: resume below still tries.
  }
  try {
    ctx.resume()?.catch?.(() => { /* refused outside a tap; the next tap tries again */ });
  } catch {
    // (As above.)
  }
}

/**
 * Resolves to the one whose clock goes: the newest, or one before it that has come round after all. Nothing that is only slow is thrown away for another
 * (a speaker by Bluetooth may take longer than a moment to begin; what was opened in its stead, no longer within a press, never began either), and two
 * presses one after the other do not take it from each other. null: none goes.
 */
function going() {
  const began = performance.now();
  const from = new Map();
  return new Promise((done) => {
    const answer = (ctx) => {
      clearTimeout(spare);
      for (const other of older.keys()) shut(other);
      older.clear();
      done(ctx);
    };
    const look = () => {
      for (const ctx of [shared, ...older.keys()]) {
        if (ctx.state === "closed") { older.delete(ctx); continue; }
        if (performance.now() < (older.get(ctx) || 0)) continue;
        if (!from.has(ctx)) from.set(ctx, ctx.currentTime);
        if (ctx.state === "suspended" || ctx.currentTime <= from.get(ctx)) continue;
        if (ctx !== shared) { older.delete(ctx); older.set(shared, 0); shared = ctx; }
        return answer(ctx);
      }
      if (performance.now() - began > WAIT_MS) return answer(null);
      setTimeout(look, 12);
    };
    // (A timer of its own, begun in the press: what a phone allows a press it still allows when that one ends, but not one begun within another.)
    const spare = setTimeout(() => {
      if (older.size || !(shared.state === "running" || isApple())) return;
      beside();
      rouse(shared);
    }, SPARE_MS);
    look();
  });
}

/**
 * The app's audio context; null where the browser has none. To make sound it
 * must be woken from inside a tap (`wake`): then it is one whose clock goes. Reading files does not need that,
 * so importing never waits on it.
 */
export async function audioContext({ wake = true } = {}) {
  shared ||= make();
  if (!shared || !wake) return shared;
  soundFor(recordingNow ? "recording" : "playing");
  // (Before anything is awaited: a phone gives sound only to what begins in the press. Not while the mic is on: the take runs on this one.)
  if (((doubt && isApple()) || dead) && !recordingNow) beside(LATER_MS);
  doubt = false;
  rouse(shared);
  for (const ctx of older.keys()) rouse(ctx);
  if (recordingNow) return shared;
  dead = !(await going());
  return shared;
}

let recordingNow = false;
let silentLoop = null;

export const isApple = () => {
  const n = globalThis.navigator;
  return !!n && (/iP(hone|ad|od)/.test(n.userAgent || "") || (n.platform === "MacIntel" && n.maxTouchPoints > 1));
};

/**
 * iPhone and iPad play a page's sound through the silent switch (and the iPad's
 * silent mode) as "ambient": muted. A page that plays music says so ("playback");
 * while the mic records, "play-and-record". Older iOS without that switch learns it
 * from a silent sound looping in an audio element, started from the same tap.
 * Elsewhere this does nothing.
 */
export function soundFor(kind) {
  recordingNow = kind === "recording";
  try {
    const session = globalThis.navigator?.audioSession;
    if (session) {
      const want = recordingNow ? "play-and-record" : "playback";
      if (session.type !== want) session.type = want;
      return;
    }
    if (!isApple() || typeof Audio === "undefined" || recordingNow) return;
    if (!silentLoop) {
      // 0.1 s of silence, as an 8 kHz 8-bit WAV.
      const n = 800;
      const bytes = new Uint8Array(44 + n);
      const v = new DataView(bytes.buffer);
      const text = (at, str) => { for (let i = 0; i < str.length; i++) bytes[at + i] = str.charCodeAt(i); };
      text(0, "RIFF"); v.setUint32(4, 36 + n, true); text(8, "WAVEfmt "); v.setUint32(16, 16, true);
      v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true);
      v.setUint16(32, 1, true); v.setUint16(34, 8, true); text(36, "data"); v.setUint32(40, n, true);
      bytes.fill(128, 44);
      silentLoop = new Audio(URL.createObjectURL(new Blob([bytes], { type: "audio/wav" })));
      silentLoop.loop = true;
      silentLoop.setAttribute("playsinline", "");
      document.addEventListener("visibilitychange", () => { if (document.hidden) silentLoop.pause(); });
    }
    if (silentLoop.paused) silentLoop.play().catch(() => {});
  } catch {
    // Never in the way of the sound itself.
  }
}

/** For tests: use this context instead of making one. */
export function useAudioContext(ctx) {
  shared = ctx;
  older.clear();
  doubt = dead = false;
}

/**
 * One player per open song room.
 *   song()        the SongDoc to play
 *   audioFor(id)  the decoded AudioBuffer of a sound, or null when this device
 *                 does not have the recording (its clips then play as piano)
 */
import { clicksIn } from "../core/beat.js";

export class SongPlayer {
  /** onEnd(): the song has come to its end. onCut(): its sound was taken away (a call, another app, the page put away): it has stopped where it was. */
  constructor(ctx, { song, audioFor, onEnd = () => {}, onCut = onEnd }) {
    this.ctx = ctx;
    this.song = song;
    this.audioFor = audioFor;
    this.onEnd = onEnd;
    this.onCut = onCut;
    this.voice = new PianoVoice(ctx);
    this.mode = "piano";
    this.tone = "bright";
    this.speed = 1;
    this.playing = false;
    this.nodes = new Set();
    this.timer = null;
    this.keepGoing = false;
    this.fallback = new Set();
    this.waiting = new Map(); // clip → its part of the song, while its recording is not here yet
    this.reading = []; // recordings at another speed, made as they play
    this.metronome = null; // 박자: { bpm, beats, unit } to click on the beats, or null
    this.clicked = 0;
    // Recorded sound → dry → out. The piano has its own way there, made with its first note.
    this.out = ctx.createGain();
    this.out.gain.value = 0.9;
    this.dry = ctx.createGain();
    this.dry.connect(this.out);
    this.out.connect(ctx.destination);
    this.bus = null;
    this.setTone(this.tone);
  }

  /** The piano's way out: bus → its body and air → (dry, and the room's echo) → out. */
  pianoBus() {
    if (this.bus) return this.bus;
    const ctx = this.ctx;
    this.bus = ctx.createGain();
    this.wet = ctx.createGain();
    this.reverb = ctx.createConvolver();
    // The piano's body: a little warmth low down, and air on top for 밝게 (rounded off for 어둡게).
    this.body = ctx.createBiquadFilter ? ctx.createBiquadFilter() : null;
    this.air = ctx.createBiquadFilter ? ctx.createBiquadFilter() : null;
    if (this.body && this.air) {
      this.body.type = "lowshelf";
      this.body.frequency.value = 240;
      this.body.gain.value = 2.5;
      this.air.type = "highshelf";
      this.air.frequency.value = 6500;
      this.bus.connect(this.body);
      this.body.connect(this.air);
      this.air.connect(this.dry);
      this.air.connect(this.reverb);
    } else {
      this.bus.connect(this.dry);
      this.bus.connect(this.reverb);
    }
    this.reverb.connect(this.wet);
    this.wet.connect(this.out);
    this.voiceTone();
    return this.bus;
  }

  /** The piano's room and air for the tone chosen. */
  voiceTone() {
    if (!this.bus) return;
    const [l, r] = reverbImpulse(this.ctx.sampleRate, this.tone);
    const ir = this.ctx.createBuffer(2, l.length, this.ctx.sampleRate);
    ir.getChannelData(0).set(l);
    ir.getChannelData(1).set(r);
    this.reverb.buffer = ir;
    this.wet.gain.value = reverbMix(this.tone);
    if (this.air) this.air.gain.value = this.tone === "dark" ? -4 : 1.5;
  }

  setTone(tone) {
    this.tone = tone;
    this.dry.gain.value = 1 - reverbMix(tone) * 0.5;
    this.voiceTone();
    if (this.playing) this.restart();
  }

  setMode(mode) {
    this.mode = mode;
    if (this.playing) this.restart();
  }

  /** 0.5 to 3: notes come closer together; recordings are stretched so their pitch stays. */
  setSpeed(speed) {
    if (this.playing) {
      const at = this.position;
      this.speed = speed;
      this.play(at, { keepGoing: this.keepGoing });
    } else this.speed = speed;
  }

  /** Where the playhead is, in ms of the song. */
  get position() {
    if (!this.playing) return this.from;
    return this.from + (this.ctx.currentTime - this.startedAt) * 1000 * this.speed;
  }

  /**
   * Starts at `fromMs`. `keepGoing` keeps the clock running past the last clip
   * (while recording, the take may be longer than the song).
   */
  play(fromMs, { keepGoing = false } = {}) {
    this.stop();
    this.from = Math.max(0, fromMs);
    this.keepGoing = keepGoing;
    this.startedAt = this.ctx.currentTime + 0.03;
    this.booked = this.from;
    this.fallback = new Set();
    this.waiting = new Map();
    this.playing = true;
    // Notes already sounding at the playhead are picked up from where it is.
    this.book(true);
    this.timer = setInterval(() => this.book(false), TICK_MS);
  }

  restart() {
    const at = this.position;
    const keep = this.keepGoing;
    this.play(at, { keepGoing: keep });
  }

  /** Ctx time of a timeline position in ms. */
  when(ms) {
    return this.startedAt + (ms - this.from) / 1000 / this.speed;
  }

  book(first) {
    if (!this.playing) return;
    // A clock that stands still makes no sound: playing is over, and whoever shows it says so.
    const now = performance.now();
    const clock = this.ctx.currentTime;
    if (first || clock !== this.clock) { this.clock = clock; this.went = now; }
    else if (now - this.went > STILL_MS) {
      this.stop();
      return void this.onCut();
    }
    const song = this.song();
    const until = this.from + (this.ctx.currentTime - this.startedAt + LOOKAHEAD) * 1000 * this.speed;
    if (until > this.booked) {
      this.bookSpan(song, this.booked, until, { ongoing: first });
      this.booked = until;
    }
    for (const seg of [...this.waiting.values()]) this.hear(seg);
    this.readOn();
    if (!this.keepGoing && this.position > song.end() + TAIL_MS) {
      this.stop();
      this.onEnd();
    }
  }

  /** What begins between two times of the song: piano notes, recordings, metronome clicks. */
  bookSpan(song, from, until, opts) {
    // 같이 ("both"): the recording and its piano at once, so one hears whether they agree (the owner, 21
    // November: "그거랑 내가 준 원본이랑 맞는지"). A clip without its recording here plays as piano alone.
    const piano = this.mode !== "original";
    for (const seg of song.audioSegments(from, until, opts)) {
      // 피아노: only a recording in which no notes were found (it would be silent as piano) plays as recorded.
      if (this.mode === "piano" && !this.bare(song, seg.clip)) continue;
      // 원본: a clip whose recording is not on this device plays as piano, where the piano is on.
      if (!piano && this.pianoFallback !== false && !this.audioFor(seg.src)) this.fallback.add(seg.clip);
      else this.hear(seg);
    }
    if (piano || this.fallback.size) for (const ev of song.noteEvents(from, until, opts)) if (piano || this.fallback.has(ev.clip)) this.playNote(ev);
    if (this.metronome) for (const c of clicksIn(from, until, this.metronome)) this.click(c);
  }

  /**
   * A clip's recording from its place on. One that is not here yet is waited for while its clip lasts
   * (`waiting`): once it comes it is heard from the place being played.
   */
  hear(seg) {
    if (this.when(seg.at + seg.d) < this.ctx.currentTime) return void this.waiting.delete(seg.clip);
    const buf = this.audioFor(seg.src);
    if (!buf) return void this.waiting.set(seg.clip, seg);
    this.waiting.delete(seg.clip);
    this.playAudio(buf, seg);
  }

  /** Whether a clip's stretch of its recording holds no notes at all. */
  bare(song, clipId) {
    const clip = song.clip(clipId);
    if (!clip) return false;
    const lo = clip.offset;
    const hi = clip.offset + clip.length;
    return !song.notesOf(clip.src).some((n) => n.t < hi && n.t + n.d > lo);
  }

  /** 박자: click on the beats while playing (null: no clicks). Takes effect from the next beat. */
  setMetronome(tempo) {
    this.metronome = tempo || null;
  }

  /** One metronome click: a short high tick, higher on a bar's first beat. */
  click({ at, accent }) {
    const ctx = this.ctx;
    const t = this.when(at);
    if (t < ctx.currentTime - 0.005) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = accent ? 1760 : 1320;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(accent ? 0.5 : 0.3, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(t);
    osc.stop(t + 0.06);
    osc.onended = () => gain.disconnect();
    this.track(osc);
    this.clicked++;
  }

  playNote(ev) {
    this.track(this.voice.play(this.pianoBus(), ev.p, this.when(ev.at), ev.d / 1000 / this.speed, ev.v, this.tone));
  }

  playAudio(buf, seg) {
    const ctx = this.ctx;
    // seg.d is song time; seg.offset is the recording's own, read this much faster than it was made.
    const pace = this.speed * (seg.speed || 1);
    const due = this.when(seg.at);
    const end = this.when(seg.at + seg.d);
    // Booked late (a busy screen, a page in the background, a recording that has only just come): from
    // where it would be by now, never later than its place.
    const at = Math.max(due, ctx.currentTime + 0.005);
    const offset = seg.offset / 1000 + (at - due) * pace;
    const left = buf.duration - offset; // the recording itself may end before its clip does
    if (end - at < 0.02 || left <= 0) return;
    // It comes in and goes out over a few ms, so a cut does not click; it goes out after the clip's end,
    // so the two halves of a cut recording cross over into each other and the cut is not heard.
    const out = Math.max(at + FADE, Math.min(end, at + left / pace - FADE));
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(1, at + FADE);
    gain.gain.setValueAtTime(1, out);
    gain.gain.linearRampToValueAtTime(0, out + FADE);
    gain.connect(this.dry);
    const seconds = end - at + 0.01;
    if (pace === 1) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(gain);
      src.start(at, offset, seconds);
      src.onended = () => gain.disconnect();
      this.track(src);
      return;
    }
    const rate = buf.sampleRate;
    this.reading.push({
      reader: new Stretcher(buf.getChannelData(0), rate, pace, { from: Math.round(offset * rate) }),
      rate, gain, at, made: 0, total: Math.ceil(seconds * rate), shared: null,
    });
  }

  /** Recordings at another speed are made as they play, each a piece further ahead. */
  readOn() {
    const now = this.ctx.currentTime;
    for (const r of this.reading) {
      let ahead = r.at + r.made / r.rate - now;
      while (r.made < r.total && ahead < AHEAD) {
        this.playPiece(r, r.made ? PIECE : FIRST_PIECE);
        ahead = r.at + r.made / r.rate - now;
        if (ahead > CLOSE) break; // the next one can wait for the next tick
      }
    }
    this.reading = this.reading.filter((r) => r.made < r.total);
  }

  /** The next piece of a recording at another speed. Two pieces share a few ms, one fading into the other. */
  playPiece(r, seconds) {
    const { rate, made } = r;
    const join = Math.round(JOIN * rate);
    let n = Math.min(Math.round(seconds * rate), r.total - made);
    if (r.total - made - n < 2 * join) n = r.total - made;
    const last = made + n >= r.total;
    const buf = this.ctx.createBuffer(1, last ? n : n + join, rate);
    const x = buf.getChannelData(0);
    const have = r.shared ? r.shared.length : 0;
    if (have) x.set(r.shared);
    x.set(r.reader.read(x.length - have), have);
    r.shared = last ? null : x.slice(n);
    for (let i = 0; i < have; i++) x[i] *= (i + 0.5) / have;
    if (!last) for (let i = 0; i < join; i++) x[n + i] *= 1 - (i + 0.5) / join;
    r.made += n;
    const at = r.at + made / rate;
    const late = Math.max(0, this.ctx.currentTime - at);
    if (late >= buf.duration) return; // its time has passed: only the reading goes on
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(r.gain);
    src.start(at + late, late);
    if (last) src.onended = () => r.gain.disconnect();
    this.track(src);
  }

  track(node) {
    this.nodes.add(node);
    const done = node.onended;
    node.onended = (e) => {
      this.nodes.delete(node);
      done?.(e);
    };
  }

  stop() {
    if (this.playing) this.from = this.position;
    this.playing = false;
    clearInterval(this.timer);
    this.timer = null;
    this.reading = [];
    this.waiting = new Map();
    for (const node of this.nodes) {
      try {
        node.stop();
      } catch {
        // Already stopped.
      }
    }
    this.nodes.clear();
  }

  /** Moves the playhead; playing continues from there. */
  seek(ms) {
    if (this.playing) this.play(ms, { keepGoing: this.keepGoing });
    else this.from = Math.max(0, ms);
  }

  /** Sounds one note now, for trying a note out. */
  preview(midi, seconds = 0.6, velocity = 0.8) {
    this.track(this.voice.play(this.pianoBus(), midi, this.ctx.currentTime + 0.01, seconds, velocity, this.tone));
  }

  close() {
    this.stop();
    try {
      this.out.disconnect();
    } catch {
      // Nothing connected.
    }
  }
}
