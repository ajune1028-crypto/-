// 나의 자리의 녹음 (the owner, 3 December: "녹음되거나 어떤 거 들어보려고 할 때… 완성된 거 지금까지 한 거
// 들어가 보려고 할 때 나오게끔… 녹음이 저장되는 방식… 원본이 없다고 뜬다고").
//
// A take lives in three places: this device (whole, sync/blobs.js), the room it went into (a smaller
// copy for friends, share-take.js) and my place (a smaller copy sealed with my code, core/my-sounds.js).
// The device alone was not enough: in some views (the Claude app's page) the device store never
// answers, so a take lived in memory and was gone when the page opened again, and 비서 said
// "이 기기에 원본이 없어요". Now whatever I keep goes to my place too (in the background, part by part),
// 비서's list of takes is the same on every device with my code, and a take's sound is looked for here,
// then in my place.

import { MySounds, cardOp, partOps, goneOp, roadOp, cutParts, MAX_SOUND_PARTS } from "../core/my-sounds.js";
import { sealFor, openFor, placeOf } from "../core/me.js";
import { myCodeOf, roomEntry } from "../identity.js";
import { refSounds, addRefSound, throwRefSound } from "../reference.js";
import { encodeAdpcm, decodeAdpcm } from "../audio/adpcm.js";
import { decodeWav, encodeWav } from "../audio/wav.js";
import { toMono, resample } from "../audio/dsp.js";
import { toBase64, fromBase64 } from "../core/b64.js";
import { shareRateFor, payloadFor, sharedSound, stillToSend } from "./share-take.js";
import { soundFromRoom } from "./originals.js";

const DOC = "sounds";
const PART_PAUSE_MS = 120; // between parts: the store takes them one by one
const ROOM_FIRST_MS = 1200; // a take put into a room begins to go there within this
const ROOM_WAIT_MS = 60000; // ...and is waited for this long, so it is kept once and not twice
const CARD_MAX = 150000; // a card's sealed size; a very long take's notes beyond it stay on its device
const GONE = "mySoundsGone"; // takes taken out of 비서 here that my place has not heard of yet
const HELD = "mySoundsHeld"; // the same, where this screen came in with the code alone: they wait to be judged (core/held.js)
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** What 비서 shows of a take, as it travels (no device-only parts). */
export function cardOf(s) {
  const card = { name: s.name || "녹음", dur: s.dur || 0, notes: Array.isArray(s.notes) ? s.notes : [], peaks: s.peaks || "", at: s.at || Date.now() };
  if (s.offset) card.offset = s.offset;
  if (s.scale) card.scale = s.scale;
  if (s.from) card.from = s.from;
  return card;
}

/** An example take (the app's own 도레미파솔미도) is made again on each device and never travels. */
export const isExample = (s) => !!s && (s.example === true || s.name === "예시 녹음 · 도레미파솔미도");

/**
 * Starts keeping takes in my place while the app runs. `me` is my place (sync/me-place.js). Returns
 * { keep(key), forget(key), sound(key), progress(key), has(key), ready() }; every call is safe without a
 * place (nothing happens, nothing is found).
 */
export function startMySounds({ app, me }) {
  const store = app.store;
  let doc = null;
  let docOf = null; // the channel the doc was read from
  let loading = null;
  const decoded = new Map(); // key → Promise<{ samples, rate } | null>
  const queue = [];
  const looked = new Set(); // keys asked of the room they were made in
  let sending = null;

  const channel = () => me?.channel?.() || null;
  const code = () => myCodeOf(store).code;
  const deviceId = () => {
    let id = store.get("meDevice", null);
    if (typeof id !== "string" || !id) store.set("meDevice", (id = "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)));
    return id;
  };

  /** My place's sounds, read once for each channel and then kept up to date by what arrives. */
  async function current() {
    const ch = channel();
    if (!ch) return null;
    if (doc && docOf === ch) return doc;
    if (!loading || loading.ch !== ch) {
      loading = { ch, done: ch.load(DOC).then((ops) => {
        const fresh = new MySounds();
        fresh.applyAll(ops);
        if (channel() === ch) {
          doc = fresh;
          docOf = ch;
        }
        return fresh;
      }) };
    }
    return loading.done;
  }

  app.events?.on("me-ops", ({ doc: id, ops }) => {
    if (id !== DOC || !doc || docOf !== channel()) return;
    if (doc.applyAll(ops)) {
      decoded.clear();
      pull();
    }
  });
  app.events?.on("me-status", (state) => {
    if (state?.kind === "ok") sweep();
  });

  // Thrown away by somebody with the code alone: I said yes, and it goes as if I had; or no, and it is back on their screen.
  app.events?.on("me-drop", (keys) => {
    store.set(GONE, [...new Set([...store.get(GONE, []), ...keys])].slice(-200));
    sweep();
  });
  app.events?.on("me-undrop", (keys) => {
    store.set(HELD, store.get(HELD, []).filter((k) => !keys.includes(k)));
    pull();
  });

  async function append(ops) {
    const ch = channel();
    if (!ch) throw new Error("no place");
    await ch.append(DOC, ops);
    const d = await current();
    d?.applyAll(ops);
  }

  /** The take's sound from this device, as 16 kHz (or 8 kHz for a very long one) ADPCM, base64. */
  async function packed(key) {
    const kept = await app.blobs.get(key).catch(() => null);
    const wav = kept && decodeWav(kept.data);
    if (!wav) return null;
    const mono = toMono(wav.channels);
    const rate = shareRateFor(mono.length / wav.rate);
    if (!rate) return null;
    return toBase64(encodeAdpcm(wav.rate === rate ? mono : resample(mono, wav.rate, rate), rate));
  }

  async function send(key) {
    const d = await current();
    if (!d) return false;
    const entry = refSounds(store).find((s) => s.blob === key);
    if (!entry || isExample(entry) || d.isGone(key)) return false;
    const secret = code();
    if (!d.cards.has(key)) {
      let card = cardOf(entry);
      let sealed = await sealFor(secret, card);
      if (sealed.length > CARD_MAX) sealed = await sealFor(secret, (card = { ...card, notes: [] }));
      await append([cardOp(key, sealed, { at: card.at, dev: deviceId() })]);
    }
    if (d.progress(key) === 1) return true;
    const road = app.transport?.files;
    if (road) return byRoad(road, key, entry, secret);
    let data = await packed(key);
    // Not on this device (a page that kept nothing made it, or one that lost what it kept): the room it was
    // made in has its original. Asked of that room once a page.
    if (data === null && entry.from?.room && !looked.has(key)) {
      looked.add(key);
      const got = await soundFromRoom(app, entry.from.room, key);
      if (got) {
        await app.blobs.put(key, encodeWav(got.samples, got.rate), "audio/wav");
        data = await packed(key);
      }
    }
    if (data === null) return false; // nowhere here: another of my devices may send it
    const parts = cutParts(data);
    if (parts.length > MAX_SOUND_PARTS) return false;
    const begun = d.sounds.get(key);
    const missing = begun && begun.n === parts.length ? parts.map((_, i) => i).filter((i) => !begun.parts.has(i)) : parts.map((_, i) => i);
    if (begun && begun.n !== parts.length) return false;
    const all = partOps(key, parts.map(() => ""));
    for (const i of missing) {
      if (!channel()) return false;
      await append([{ ...all[i], sealed: await sealFor(secret, parts[i]) }]);
      await pause(PART_PAUSE_MS);
    }
    return true;
  }

  /**
   * By the files' own road, in a few seconds (the owner, 31 December: "내가 원하는거는.딱딱 되는거야"). A take that
   * goes into an open room is kept there once, and my place only notes that it stands on the road; any other goes
   * sealed with my code, under a name of this device's own (two devices never write into one file).
   */
  async function byRoad(road, key, entry, secret) {
    const openly = () => stillToSend(app).some((w) => w.key === key && !roomEntry(store, w.room)?.key);
    if (entry.from?.room && !roomEntry(store, entry.from.room)?.key && !(await road.has(key))) {
      await pause(ROOM_FIRST_MS);
      for (const end = Date.now() + ROOM_WAIT_MS; openly() && Date.now() < end;) await pause(300);
    }
    let name = "";
    if (!(await road.has(key))) {
      let payload = await payloadFor(app, key);
      if (!payload && entry.from?.room && !looked.has(key)) {
        looked.add(key);
        const got = await soundFromRoom(app, entry.from.room, key);
        if (got) {
          await app.blobs.put(key, encodeWav(got.samples, got.rate), "audio/wav");
          payload = await payloadFor(app, key);
        }
      }
      if (!payload) return false; // nowhere here: another of my devices may send it
      name = `me-${await placeOf(secret)}-${key}-${deviceId()}`;
      await road.put(name, { type: "sealed", data: await sealFor(secret, payload) });
    }
    if (code() !== secret) return false; // another code was put in meanwhile: that place asks for it itself
    await append([roadOp(key, name)]);
    return true;
  }

  /** The file my place names on the road, as samples; null when it is not (or no longer) to be had. */
  async function fromRoad(d, key) {
    const name = d?.road.get(key);
    const road = app.transport?.files;
    if (name === undefined || !road) return null;
    const got = await road.get(name || key);
    const file = name && got ? await openFor(code(), got.data) : got;
    const sound = file && typeof file.data === "string" && typeof file.type === "string" ? await sharedSound(file) : null;
    return sound ? { samples: sound.samples, rate: sound.rate } : null;
  }

  /** One take at a time, in the order asked; a take asked again while waiting is asked once. */
  function enqueue(key) {
    if (!key || queue.includes(key)) return;
    queue.push(key);
    if (sending) return;
    sending = (async () => {
      while (queue.length) {
        const key = queue.shift();
        try {
          await send(key);
        } catch (err) {
          console.warn(err);
        }
      }
    })().finally(() => {
      sending = null;
    });
  }

  /** What only this device knew (takes kept before, taken out while my place was away) goes there now. */
  async function sweep() {
    const d = await current().catch(() => null);
    if (!d) return;
    const gone = store.get(GONE, []);
    const still = [];
    for (const key of gone) {
      if (d.isGone(key)) continue;
      try {
        if (me.held?.()) {
          await me.hold({ [key]: true });
          store.set(HELD, [...new Set([...store.get(HELD, []), key])].slice(-200));
          continue;
        }
        await append([goneOp(key, Date.now())]);
      } catch {
        still.push(key);
      }
    }
    if (still.length !== gone.length) store.set(GONE, still);
    for (const s of refSounds(store)) if (s.blob && !isExample(s) && !d.isGone(s.blob) && d.progress(s.blob) !== 1) enqueue(s.blob);
    await pull();
  }

  /** Takes made on my other devices join 비서's list here; takes taken out elsewhere leave it. */
  let pulling = null;
  function pull() {
    if (pulling) return pulling.then(() => pull());
    pulling = (async () => {
      const d = await current().catch(() => null);
      if (!d) return;
      const secret = code();
      const forgotten = new Set([...store.get(GONE, []), ...store.get(HELD, [])]);
      let changed = false;
      for (const s of refSounds(store)) {
        if (s.blob && d.isGone(s.blob)) {
          throwRefSound(store, s.id); // (it can be taken out again here as well)
          changed = true;
        }
      }
      const here = new Set(refSounds(store).map((s) => s.blob));
      for (const c of d.list().reverse()) {
        if (here.has(c.k) || forgotten.has(c.k)) continue;
        const card = await openFor(secret, c.sealed);
        if (!card || typeof card !== "object") continue;
        addRefSound(store, { name: card.name, dur: card.dur, notes: card.notes || [], peaks: card.peaks, blob: c.k, offset: card.offset || 0, from: card.from || null, scale: card.scale || null }, Number.isSafeInteger(card.at) ? card.at : c.at);
        changed = true;
      }
      if (changed) {
        // Newest first, as they were made.
        store.set("reference-sounds", [...refSounds(store)].sort((a, b) => (b.at || 0) - (a.at || 0)));
        app.events?.emit("ref-sounds", {});
      }
    })().catch((err) => console.warn(err)).finally(() => {
      pulling = null;
    });
    return pulling;
  }

  return {
    /** A take now in 비서 goes to my place too (its card at once, its sound in the background). */
    keep(key) {
      if (!key) return;
      if (channel()) enqueue(key);
    },
    /** Taken out of 비서 here: out of it on my other devices too. */
    forget(key) {
      if (!key) return;
      store.set(GONE, [...new Set([...store.get(GONE, []), key])].slice(-200));
      if (channel()) sweep();
    },
    /** Taken out again after it was thrown away: back in 비서 on my other devices too. */
    async unforget(key) {
      if (!key) return;
      store.set(GONE, store.get(GONE, []).filter((k) => k !== key));
      if (store.get(HELD, []).includes(key)) {
        store.set(HELD, store.get(HELD, []).filter((k) => k !== key));
        await me.hold({ [key]: false }).catch((err) => console.warn(err));
      }
      const d = channel() && (await current().catch(() => null));
      const entry = refSounds(store).find((s) => s.blob === key);
      if (d?.isGone(key) && entry) {
        try {
          await append([cardOp(key, await sealFor(code(), cardOf(entry)), { at: Math.max(Date.now(), d.gone.get(key) + 1), dev: deviceId() })]);
        } catch (err) {
          console.warn(err);
        }
      }
      this.keep(key);
    },
    /** A take's sound from my place: { samples, rate } or null (not there, or not whole yet). */
    sound(key) {
      if (!key) return Promise.resolve(null);
      if (!decoded.has(key)) {
        const p = (async () => {
          const d = await current().catch(() => null);
          const whole = await fromRoad(d, key).catch(() => null);
          if (whole) return whole;
          const parts = d?.whole(key);
          if (!parts) return null;
          const secret = code();
          const plain = await Promise.all(parts.map((s) => openFor(secret, s)));
          if (plain.some((x) => typeof x !== "string")) return null;
          const pcm = decodeAdpcm(fromBase64(plain.join("")));
          return pcm ? { samples: pcm.samples, rate: pcm.rate } : null;
        })().catch(() => null);
        decoded.set(key, p);
        p.then((v) => { if (!v) decoded.delete(key); });
      }
      return decoded.get(key);
    },
    /** How much of a take's sound my place has (0 to 1), or null. */
    progress: (key) => (doc && docOf === channel() ? doc.progress(key) : null),
    /** My place has all of this take's sound. */
    has: (key) => !!(doc && docOf === channel() && doc.progress(key) === 1),
    /** My place is there (a take kept now will outlast this page). */
    ready: () => !!channel(),
    /** For the scenarios: everything asked has gone. */
    settled: async () => {
      while (sending || pulling) await (sending || pulling);
    },
    sweep,
  };
}

/**
 * A take's sound as a file's bytes: this device's own (whole), else my place's copy as a WAV.
 * { data: ArrayBuffer, type } or null.
 */
export async function takeBytes(app, key) {
  if (!key) return null;
  const kept = await app.blobs.get(key).catch(() => null);
  if (kept?.data && kept.type !== "audio/adpcm") return kept;
  // Brought from a room it may be kept here in the app's own small form, which nothing else plays: as a WAV, then.
  const small = kept?.data ? decodeAdpcm(new Uint8Array(kept.data)) : null;
  const sound = small || (await app.mySounds?.sound(key));
  if (!sound) return null;
  const wav = encodeWav(sound.samples, sound.rate);
  return { data: wav.buffer.slice(wav.byteOffset, wav.byteOffset + wav.byteLength), type: "audio/wav" };
}
