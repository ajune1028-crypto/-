// 레퍼런스: this person's own notes and recordings, on this device only.
// Opened from home and from every room's bar. Notes can be copied or put into
// a room; recordings (made in the app, in the phone's recorder app, or picked
// from files) can be heard, and put into a song room as a clip or onto a
// whiteboard as a song card. Nothing here is sent anywhere until it is put in.
// Removing a recording from the list keeps its sound on the device: a clip or
// card made from it may still play it.

import { h, icon, openFloat, openSheet, segmented, toast, mount } from "./dom.js";
import { exampleTake } from "../audio/example.js";
import { putSoundInto, reachableRooms } from "./room-actions.js";
import { getSettings, setSetting, roomEntry } from "../identity.js";
import { dayKey, sayDay } from "../core/time.js";
import { kindInfo } from "./kinds.js";
import { openRoom } from "../sync/open-room.js";
import { cardFromClip, soundFromCard } from "../core/board.js";
import { soundFromRoom } from "./originals.js";
import { timeText } from "./song-view.js";
import { KEEP_RATE, soundPickers, pickerHelp, micRefused, micReason, elsewhere, isApple, importHelp } from "./sound-in.js";
import { refSounds, addRefSound, soundWentTo, throwRefSound, thrownSounds, bringBackSound, refNote, setRefNote, noteFromMemos, addToNote, toggleTodo, flipTodoAt, lineAt } from "../reference.js";
import { basketItems, takeFromBasket, removeFromBasket, putBackInBasket, describeItem, onBasketChange } from "../clipboard.js";
import { MAX_TAKE_MS, noteInSeconds } from "../core/song.js";
import { audioContext } from "../audio/engine.js";
import { soundShape } from "../audio/analyze.js";
import { decodeAudioFile } from "../audio/decode.js";
import { MicRecorder, micSupport } from "../audio/recorder.js";
import { encodeWav, decodeWav } from "../audio/wav.js";
import { resample, louder } from "../audio/dsp.js";
import { fromBase64, toBase64 } from "../audio/peaks.js";
import { waveBars, waveView } from "./playing.js";
import { newBlobId } from "../sync/blobs.js";
import { takeBytes, isExample } from "./my-sounds.js";
import { soundFile, saveToPhone } from "./takes.js";
import { warnIfFleeting } from "./keep-take.js";
import { solfege } from "../audio/notes.js";
import { startNote } from "../notes.js";
import { openNoteFloat } from "./note-float.js";
import { roomThings } from "./room-things.js";
import { secretaryHouse } from "./secretary-house.js";

/**
 * insert(text): the room takes a note; insertSound(sound): the room takes a recording
 * (a song room as a clip, a whiteboard as a card). Either may be missing. takes(item) / put(item):
 * whether the room takes a thing from the 바구니, and puts it down in its own form.
 */
export function openReference(app, { insert = null, insertSound = null, roomId = null, tab = null, incoming = null, takes = null, put = null, write = false } = {}) {
  // Its button opens it and, pressed again, closes it. Asked for a tab (home's 녹음, 노트), it opens there; asked for the
  // one it is on, it closes as well.
  const open = document.getElementById("reference");
  if (open && !incoming?.length && (!tab || open.dataset.tab === tab)) return void open.close?.();
  app.root.querySelector(".toast.to-secretary")?.remove(); // "비서에 두었어요": it is being looked at now
  const mic = micSupport();
  // It floats over the room (top left at first, wherever it was moved since), so the room
  // stays in reach: look at one, work in the other.
  const pos = { get: () => getSettings(app.store).refPos || null, set: (p) => setSetting(app.store, "refPos", p) };
  // On a wide screen lying down it can be pinned at the side (옆 패널), remembered on this device.
  const dock = { get: () => !!getSettings(app.store).refDock, set: (on) => setSetting(app.store, "refDock", !!on) };
  // What it opens on: asked for, else what this room takes (a song room: recordings; a page of
  // words: notes), else where I was last.
  const here = insertSound && !insert ? "sounds" : insert && !insertSound ? "notes" : null;
  const was = getSettings(app.store).refTab;
  const first = tab || here || (roomId && ["notes", "basket", "sounds", "rooms"].includes(was) ? was : "notes");
  openFloat(app.root, { id: "reference", title: "비서", pos, dock }, (panel, close, onClose) => {
    const basket = h("div", { class: "ref-list ref-basket", id: "ref-basket" });
    const sounds = h("div", { class: "ref-sounds", id: "ref-sounds" });
    const status = h("p", { class: "help", id: "ref-status", role: "status", hidden: true });
    // 노트: one sheet of my own, written straight on (the old memos move into it once).
    noteFromMemos(app.store);
    const sheet = h("textarea", { class: "note-sheet", id: "ref-note", rows: 6, spellcheck: false, "aria-label": "노트", placeholder: "떠오른 것, 가사, 할 일… 그냥 이어 써요." });
    sheet.value = refNote(app.store);
    let busy = false;
    let audio = null; // the recording being heard: { id, el, url }

    const say = (text) => {
      status.textContent = text || "";
      status.hidden = !text;
    };

    let saving = 0;
    const saveNote = () => {
      clearTimeout(saving);
      saving = setTimeout(() => setRefNote(app.store, sheet.value), 250);
    };
    sheet.addEventListener("input", saveNote);
    sheet.addEventListener("blur", () => setRefNote(app.store, sheet.value));
    // A tap on a line's □ ticks it, on ☑ unticks it (as in Apple's and Samsung's notes).
    sheet.addEventListener("click", () => {
      const at = sheet.selectionStart;
      if (at !== sheet.selectionEnd) return;
      const flipped = flipTodoAt(sheet.value, at);
      if (flipped === null) return;
      sheet.value = flipped;
      sheet.setSelectionRange(at, at);
      setRefNote(app.store, flipped);
    });
    const stay = (e) => e.preventDefault(); // the buttons leave the keyboard and the caret where they are
    // What 비서 opens on: my houses, and under each day all I wrote, sang and took along (ui/secretary-house.js).
    const from = roomId ? location.hash.slice(1) : "";
    const house = secretaryHouse(app, { here: roomId, calls: {
      // In a room a note comes beside it, in a small window; from home it is the whole screen.
      newNote: () => { close(); if (roomId && app.here) openNoteFloat(app); else startNote(app, { from }); },
      open: (t) => {
        if (t.kind === "sound") return void hear(t.sound);
        if (t.kind === "note" && roomId && app.here) { close(); return void openNoteFloat(app, t.id); }
        if (t.kind === "note") { close(); app.noteFrom = from; return void app.go("n-" + t.id); }
        if (t.kind === "room") { close(); return void app.go("r-" + (t.item.room || t.id)); }
        const put = putOf(t);
        if (put) put();
        else document.getElementById("ref-tab-basket")?.click();
      },
      put: putOf,
      playing: () => audio?.id,
    } });
    onClose(() => house.stop());
    /** What puts this thing into the room I am in, or null: a recording, a note's words (all of them are on the list), what I took along. */
    function putOf(t) {
      const done = (run) => () => {
        try {
          run();
          toast(app.root, "여기에 놓았어요");
        } catch (err) {
          console.warn(err);
          toast(app.root, "놓지 못했어요", 3000);
        }
      };
      if (t.kind === "sound") return insertSound && done(() => { stopHearing(); insertSound(t.sound); went(t.sound, roomEntry(app.store, roomId)); });
      if (t.kind === "note") {
        // All of it, however many papers: its words with what is hidden in them, and what is drawn on it.
        if (!(put && takes && takes({ kind: "text", text: "가" }) && (String(t.note.page || "").trim() || t.note.ink || (t.note.pages || 1) > 1))) return null;
        return async () => {
          try {
            const { whole } = await roomThings(app, { id: t.id, kind: "note" });
            const mine = whole.filter((item) => takes(item));
            // (What cannot be read here just now goes as the list knows it.)
            const known = String(t.note.page || "").trim();
            if (!mine.length && known) mine.push({ kind: "text", text: known });
            for (const item of mine) await put(item);
            toast(app.root, mine.length ? "여기에 놓았어요" : "아직 적은 것이 없어요");
          } catch (err) {
            console.warn(err);
            toast(app.root, "놓지 못했어요", 3000);
          }
        };
      }
      return t.item && t.kind !== "room" && takes && put && takes(t.item) ? done(() => put(takeFromBasket(app.store, t.id))) : null;
    }
    function drawNotes() {
      sheet.value = refNote(app.store);
      house.draw();
    }
    const offPapers = app.events.on("notes", () => house.draw());
    onClose(() => offPapers());

    /** 바구니: what I copied anywhere, newest first; 여기에 놓기 where this room takes it. */
    function drawBasket() {
      const all = basketItems(app.store);
      mount(basket, ...(all.length ? all.map((e) => {
        const what = describeItem(e.item);
        const can = !!(takes && put && takes(e.item));
        return h("div", { class: "ref-basket-item", data: { id: e.id } },
          h("div", { class: "pick-head" }, h("span", { class: "basket-icon", "aria-hidden": "true" }, icon(what.icon)), h("span", { class: "pick-name", text: what.text })),
          h("p", { class: "ref-from", text: [e.from?.name && `'${e.from.name}'에서`, new Date(e.at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" })].filter(Boolean).join(" · ") }),
          h("div", { class: "ref-actions" },
            can && h("button", { class: "chip primary", type: "button", data: { putBasket: e.id }, onclick: () => {
              const item = takeFromBasket(app.store, e.id);
              if (!item) return;
              try {
                put(item);
                toast(app.root, "여기에 놓았어요");
              } catch (err) {
                console.warn(err);
                toast(app.root, "놓지 못했어요", 3000);
              }
              drawBasket();
            } }, icon("plus"), "여기에 놓기"),
            h("button", { class: "chip danger", type: "button", data: { dropBasket: e.id }, "aria-label": "바구니에서 빼기", onclick: () => {
              const out = removeFromBasket(app.store, e.id);
              drawBasket();
              toast(app.root, "바구니에서 뺐어요", 4000, { label: "되돌리기", run: () => { putBackInBasket(app.store, out); drawBasket(); } });
            } }, "빼기")));
      }) : [h("p", { class: "help ref-empty", id: "ref-basket-empty", text: "방에서 '복사'한 것이 여기 모여요. 다른 방에서 '여기에 놓기'로 꺼내요." })]));
    }
    // A copy made while it is open shows at once.
    const offBasket = onBasketChange(() => {
      if (!basketPart.hidden) drawBasket();
    });

    /** A recording's own shape, as in the rooms; with the piano on, its notes as small bars by pitch, named when there is room. */
    function bars(s) {
      if (!getSettings(app.store).piano || !s.notes?.length) return waveView(waveBars(fromBase64(s.peaks || ""), 0, s.dur * 1000, 72), "pick-wave");
      const ps = s.notes.map((n) => n.p);
      const lo = ps.length ? Math.min(...ps) : 60;
      const hi = ps.length ? Math.max(...ps) : 60;
      const span = Math.max(10, hi - lo + 2);
      return h("div", { class: "pick-notes" }, s.notes.map((n) => h("i", {
        class: "note",
        text: n.d / s.dur >= 0.09 ? solfege(Math.round(n.p)) : "",
        style: { left: (n.t / s.dur) * 100 + "%", width: `max(3px, ${(n.d / s.dur) * 100}%)`, top: `calc(${((hi + (span - (hi - lo)) / 2 - n.p) / span) * 100}% - 0.4rem)`, height: "0.8rem" },
      })));
    }

    /** Thrown out, and taken out again (on my other devices too). */
    function bringBack(s) {
      if (!bringBackSound(app.store, s.id)) return;
      if (!isExample(s)) app.mySounds?.unforget(s.blob);
      drawSounds();
    }
    /** 지운 녹음: one line at the foot of the list while there are any; pressed, they open under it. */
    let thrownOpen = false;
    function thrownPart() {
      const thrown = thrownSounds(app.store);
      if (!thrown.length) return null;
      return h("div", { class: "ref-thrown", id: "ref-thrown" },
        h("button", { class: "link-btn", type: "button", id: "ref-thrown-open", "aria-expanded": String(thrownOpen), onclick: () => { thrownOpen = !thrownOpen; drawSounds(); } }, `지운 녹음 ${thrown.length}`),
        thrownOpen && h("p", { class: "help", text: "지운 지 30일까지 여기 있어요." }),
        thrownOpen && thrown.map((s) => h("div", { class: "ref-sound", data: { thrown: s.id } },
          h("div", { class: "pick-head" }, h("span", { class: "pick-name", text: s.name }), h("span", { class: "pick-len", text: timeText(s.dur * 1000) })),
          h("div", { class: "ref-actions" },
            h("button", { class: "chip play" + (audio?.id === s.id ? " on" : ""), type: "button", text: audio?.id === s.id ? "■ 멈춤" : "▶ 듣기", onclick: () => hear(s) }),
            h("button", { class: "chip primary", type: "button", data: { bringBack: s.id }, text: "되살리기", onclick: () => bringBack(s) })))));
    }

    /** A room by its name, which opens it (one of mine; else only the name). */
    function roomName(where) {
      const text = where.name ? `'${where.name}'` : "방";
      const mine = where.room !== roomId && roomEntry(app.store, where.room);
      return mine ? h("button", { class: "ref-where", type: "button", data: { openRoom: where.room }, onclick: () => { close(); app.go("r-" + where.room); } }, mine.name ? `'${mine.name}'` : text) : text;
    }
    function went(s, room) {
      soundWentTo(app.store, s.id, room);
      drawSounds();
    }

    function drawSounds() {
      drawSoundList();
      house.light();
      const thrown = thrownPart();
      if (thrown) sounds.append(thrown);
    }
    function drawSoundList() {
      // The newest first, under the day they were made on.
      const all = [...refSounds(app.store)].sort((a, b) => (b.at || 0) - (a.at || 0));
      let day = null;
      const dayLine = (s) => {
        const key = dayKey(s.at || 0);
        if (key === day) return null;
        day = key;
        return h("h3", { class: "ref-day", text: s.at ? sayDay(key) : "전에" });
      };
      sounds.replaceChildren(...(all.length ? all.flatMap((s) => [dayLine(s), h("div", { class: "ref-sound", data: { id: s.id } },
        h("div", { class: "pick-head" }, h("span", { class: "pick-name", text: s.name }), h("span", { class: "pick-len", text: timeText(s.dur * 1000) })),
        // Made in a room: which one (every take is kept here too).
        s.from && h("p", { class: "ref-from" }, roomName(s.from), "에서"),
        // And the rooms it was put into from here.
        s.to?.length > 0 && h("p", { class: "ref-from" }, s.to.flatMap((t, i) => [i ? ", " : "", roomName(t)]), "에 보냈어요"),
        bars(s),
        h("div", { class: "ref-actions" },
          h("button", { class: "chip play" + (audio?.id === s.id ? " on" : ""), type: "button", id: "ref-play-" + s.id, text: audio?.id === s.id ? "■ 멈춤" : "▶ 듣기", onclick: () => hear(s) }),
          insertSound && h("button", { class: "chip primary", type: "button", data: { putSound: s.id }, onclick: () => { stopHearing(); insertSound(s); went(s, roomEntry(app.store, roomId)); toast(app.root, "여기에 놓았어요"); } }, icon("plus"), "여기에 놓기"),
          h("button", { class: "chip", type: "button", data: { sendSound: s.id }, text: "보내기", onclick: () => sendSound(s) }),
          s.blob && h("button", { class: "chip", type: "button", data: { saveSound: s.id }, text: "폰에 저장", onpointerdown: () => soundFile(app, s), onclick: () => saveToPhone(app, s) }),
          h("button", { class: "chip danger", type: "button", "aria-label": "지우기", onclick: () => {
            if (audio?.id === s.id) stopHearing();
            throwRefSound(app.store, s.id);
            // Out of 비서 on my other devices too (an example is each device's own).
            if (!isExample(s)) app.mySounds?.forget(s.blob);
            drawSounds();
            toast(app.root, "녹음을 지웠어요", 4000, { label: "되돌리기", run: () => bringBack(s) });
          } }, "지우기")))]).filter(Boolean)
        : [h("p", { class: "help ref-empty", text: "흥얼거림을 모아 두면, 노래 방이나 화이트보드에 바로 놓을 수 있어요." }),
          h("button", { class: "chip", type: "button", id: "ref-example", text: "예시 녹음 넣어 보기", onclick: () => addExample() })]));
    }

    /**
     * An example take (a sung 도레미파솔미도 made here), so a recording can be tried where nothing
     * can be recorded (the Claude page). It goes in once by itself, the first time the list is empty.
     */
    async function addExample() {
      if (busy) return;
      busy = true;
      try {
        app.store.set("exampleTake", true);
        await keep(exampleTake(KEEP_RATE), KEEP_RATE, "예시 녹음 · 도레미파솔미도", { example: true });
      } finally {
        busy = false;
      }
    }

    /** 보내기: a kept recording into one of my song rooms (a clip after what it holds) or whiteboards (a card). */
    function sendSound(s) {
      stopHearing();
      openSheet(app.root, "어느 방으로 보낼까요?", async (sheet, close) => {
        // My song rooms and whiteboards here, and the ones made on my other devices.
        const found = await reachableRooms(app, ["creative-song", "creative-board"]);
        const rooms = [...found.mine, ...found.others].filter((r) => r.id !== roomId);
        if (!rooms.length) return void sheet.append(h("p", { class: "help", id: "send-none", text: "노래 방이나 화이트보드가 아직 없어요. 홈의 창작 +에서 만들 수 있어요." }));
        sheet.append(h("div", { class: "kinds", id: "send-rooms" }, rooms.map((r) => h("button", { class: "kind", type: "button", data: { sendTo: r.id }, onclick: async () => {
          close();
          try {
            await putSoundInto(app, r, s);
            went(s, r);
            toast(app.root, `'${r.name}'에 보냈어요`);
          } catch (err) {
            console.warn(err);
            toast(app.root, "보내지 못했어요. 그 방을 한 번 열었다가 다시 해 주세요", 3600);
          }
        } }, h("span", { class: "kind-name", text: r.name }), h("span", { class: "kind-note", text: kindInfo(r.kind)?.name || "" })))));
      });
    }

    let hearing = 0; // counts ▶ and ■: a ▶ still loading when another comes (or ■, or 비서 closes) gives way
    function stopHearing() {
      hearing++;
      if (!audio) return;
      audio.el.pause();
      URL.revokeObjectURL(audio.url);
      audio = null;
      drawSounds();
    }

    /**
     * A take's sound wherever it is (the owner, 3 December: "원본이 없다고 뜬다고"): this device, else my
     * place (ui/my-sounds.js). The app's own 예시 녹음 is simply made again.
     */
    async function soundOf(s) {
      const kept = (await takeBytes(app, s.blob)) || (isExample(s) ? null : await fromItsRoom(s));
      if (kept?.data) return partOf(kept, s);
      if (!isExample(s) || !s.blob) return null;
      const wav = encodeWav(exampleTake(KEEP_RATE), KEEP_RATE);
      await app.blobs.put(s.blob, wav, "audio/wav");
      return { data: wav.buffer.slice(wav.byteOffset, wav.byteOffset + wav.byteLength), type: "audio/wav" };
    }
    /** Out of the room it was made in, where everyone's originals are; from now on it is kept here and in my place too. */
    async function fromItsRoom(s) {
      const got = await soundFromRoom(app, s.from?.room, s.blob);
      if (!got) return null;
      const wav = encodeWav(got.samples, got.rate);
      await app.blobs.put(s.blob, wav, "audio/wav");
      app.mySounds?.keep(s.blob);
      return { data: wav.buffer.slice(wav.byteOffset, wav.byteOffset + wav.byteLength), type: "audio/wav" };
    }
    /** A sound that is a part of its recording: just that part of the file. */
    function partOf(kept, s) {
      const wav = s.offset && decodeWav(kept.data);
      if (!wav) return kept;
      const from = Math.round((s.offset / 1000) * wav.rate);
      const cut = encodeWav(wav.channels[0].subarray(from, from + Math.round(s.dur * wav.rate)), wav.rate);
      return { data: cut.buffer.slice(cut.byteOffset, cut.byteOffset + cut.byteLength), type: "audio/wav" };
    }
    /** Not found anywhere: still on its way from my place, or truly gone (kept before there was one). */
    function missing(s) {
      const part = app.mySounds?.progress(s.blob);
      toast(app.root, part !== null && part !== undefined && part < 1 ? "곧 들려요 · 다른 기기에서 오고 있어요" : "이 녹음의 소리가 남아 있지 않아요", 2600);
    }

    async function hear(s) {
      const again = audio?.id === s.id;
      stopHearing();
      if (again) return;
      const mine = hearing;
      const kept = await soundOf(s);
      if (mine !== hearing) return; // stopped, or another ▶, while it was found
      if (!kept) return void missing(s);
      const url = URL.createObjectURL(new Blob([kept.data], { type: kept.type || "audio/wav" }));
      const el = new Audio(url);
      const me = { id: s.id, el, url };
      audio = me;
      // Only its own end or refusal stops it. One stopped before its sound began settles late (play()
      // refuses then), and that must not stop the one heard now.
      el.onended = () => audio === me && stopHearing();
      el.play().catch(() => audio === me && stopHearing());
      drawSounds();
    }

    /** The sound kept on this device and in my place, a line in the list. (Its notes are found in a room, where the piano is on.) */
    async function keep(samples, rate, name, { example = false } = {}) {
      samples = louder(samples).samples;
      const result = soundShape(samples, rate);
      const kept = rate === KEEP_RATE ? samples : resample(samples, rate, KEEP_RATE);
      const blob = newBlobId();
      await app.blobs.put(blob, encodeWav(kept, KEEP_RATE), "audio/wav");
      addRefSound(app.store, { name, dur: result.duration, notes: result.notes, peaks: toBase64(result.peaks), blob, example });
      if (!example) {
        app.mySounds?.keep(blob);
        warnIfFleeting(app);
      }
      say(null);
      drawSounds();
    }

    async function importFile(file) {
      if (busy) return;
      busy = true;
      say("소리를 읽는 중…");
      try {
        const ctx = await audioContext({ wake: false });
        if (!ctx) throw new Error("no audio");
        let { samples, rate } = await decodeAudioFile(ctx, file);
        if (samples.length > (rate * MAX_TAKE_MS) / 1000) samples = samples.subarray(0, Math.round((rate * MAX_TAKE_MS) / 1000));
        await keep(samples, rate, file.name);
      } catch (err) {
        console.warn(err);
        say(null);
        toast(app.root, "이 파일은 읽을 수 없어요", 3600);
      } finally {
        busy = false;
      }
    }

    let recording = null;
    async function record() {
      if (busy || !mic.ok) return;
      const ctx = await audioContext();
      if (!ctx) return;
      const recorder = new MicRecorder(ctx);
      try {
        await recorder.start();
      } catch (err) {
        return void micRefused({ app, root: app.root, err, retry: () => record() });
      }
      busy = true;
      const time = h("span", { class: "ref-rec-time", id: "ref-rec-time", text: "0:00.0" });
      const stop = h("button", { class: "btn", id: "ref-stop", type: "button", text: "멈추고 남기기", onclick: () => finish() });
      const row = h("div", { class: "ref-recording" }, h("span", { class: "dot-rec" }), time, stop);
      ways.before(row);
      const timer = setInterval(() => {
        time.textContent = timeText(recorder.seconds * 1000);
        if (recorder.seconds * 1000 >= MAX_TAKE_MS) finish();
      }, 200);
      recording = { recorder, finish };
      async function finish() {
        if (recording?.recorder !== recorder) return;
        clearInterval(timer);
        row.remove();
        recording = null;
        const take = await recorder.stop();
        try {
          if (take.samples.length < take.rate * 0.25) toast(app.root, "녹음이 너무 짧아요");
          else await keep(take.samples, take.rate, null);
        } finally {
          busy = false;
        }
      }
    }

    const { inputs, stop: stopPickers } = soundPickers("ref", {
      onFile: (file) => importFile(file),
      onSilent: () => pickerHelp({ app, roomId, root: app.root, mic }),
    });
    // Two ways in, side by side and plain to see: 녹음 (this app) and what the phone's recorder app
    // (음성 메모 on iPhone and iPad) keeps. The owner: the old stacked buttons were "너무 조심스럽다…
    // 촌스러워"; and a tile called 폰 녹음 앱 opened the Files app ("그것부터 고쳐 줘", 3 December): no page
    // can open the recorder, so the tile says what it does (sound-in.js).
    const apple = isApple();
    const ways = h("div", { class: "ref-ways", id: "ref-ways" },
      h("button", { type: "button", class: "ref-tile ref-tile-rec", id: "ref-record", disabled: !mic.ok, onclick: () => record() },
        icon("record"), h("span", { class: "ref-tile-label", text: "녹음" })),
      h("label", { class: "ref-tile", id: "ref-file-way", for: "ref-file", title: importHelp() },
        icon("wave"), h("span", { class: "ref-tile-label", text: apple ? "음성 메모·파일" : "녹음 앱·파일" })));
    const waysWhy = !mic.ok && h("div", { class: "ref-why" },
      h("p", { class: "help warn", id: "ref-mic-reason", text: micReason(mic.reason) }),
      mic.reason === "blocked" && h("div", { class: "elsewhere" }, ...elsewhere({ app, roomId, root: app.root, prefix: "ref-" })));
    // 노트: the sheet, □ 할 일 for the caret's line, and 여기에 놓기 (the chosen words, or the caret's line).
    const notesPart = h("div", { class: "ref-part", id: "ref-notes" },
      house.el, sheet,
      h("div", { class: "ref-actions note-actions" },
        h("button", { class: "chip", type: "button", id: "ref-todo", onpointerdown: stay, onclick: () => {
          const r = toggleTodo(sheet.value, sheet.selectionStart);
          sheet.value = r.text;
          sheet.setSelectionRange(r.caret, r.caret);
          setRefNote(app.store, r.text);
        } }, "□ 할 일"),
        insert && h("button", { class: "chip primary", type: "button", id: "ref-note-put", onpointerdown: stay, onclick: () => {
          const chosen = sheet.value.slice(sheet.selectionStart, sheet.selectionEnd).trim();
          const words = chosen ? chosen.replace(/^[□☑] /gm, "") : lineAt(sheet.value, sheet.selectionStart);
          if (!words) return void toast(app.root, "놓을 줄에 커서를 두거나 글을 골라 주세요", 2600);
          insert(words);
          toast(app.root, "여기에 놓았어요");
        } }, icon("plus"), "여기에 놓기")));
    const soundsPart = h("div", { class: "ref-part", id: "ref-sounds-part" }, ...inputs, ways, waysWhy, status, sounds);
    const roomsPart = h("div", { class: "ref-part", id: "ref-rooms" });
    const basketPart = h("div", { class: "ref-part", id: "ref-basket-part" }, basket);
    const parts = { notes: notesPart, basket: basketPart, sounds: soundsPart, rooms: roomsPart };
    const show = (which) => {
      for (const [k, el] of Object.entries(parts)) el.hidden = k !== which;
      const float = document.getElementById("reference") || panel.closest("#reference");
      if (float) float.dataset.tab = which;
      setSetting(app.store, "refTab", which);
      if (which === "rooms" && !roomsPart.childElementCount) drawRooms();
      if (which === "basket") drawBasket();
      if (which === "notes") house.draw();
      // The first time the recordings are looked at and there are none, the example goes in.
      if (which === "sounds" && !refSounds(app.store).length && !app.store.get("exampleTake", false)) addExample();
    };
    const tabs = segmented([["notes", "모두", "ref-tab-notes"], ["basket", "바구니", "ref-tab-basket"], ["sounds", "녹음", "ref-tab-sounds"], ["rooms", "내 방", "ref-tab-rooms"]], first, (v) => show(v), "refTab");
    tabs.classList.add("ref-tabs");
    // What it is, in a line: mine alone, at hand while together (the owner: "나 혼자만 볼 수 있는 거…
    // 같이 하면서도 도움되게… 비서 느낌").
    panel.append(h("p", { class: "ref-sub", text: roomId ? "나만 보는 주머니 · 꺼내서 이 방에 놓아요" : "나만 보는 주머니 · 모아 두고 방으로 보내요" }), tabs, notesPart, basketPart, soundsPart, roomsPart);
    show(first);
    drawNotes();
    drawSounds();
    // 노트 pressed on home: one goes straight on writing, at the end of what is there.
    if (write) requestAnimationFrame(() => {
      sheet.focus({ preventScroll: true });
      sheet.setSelectionRange(sheet.value.length, sheet.value.length);
      sheet.scrollTop = sheet.scrollHeight;
    });

    // 공유로 받기: sounds sent here from the phone's recorder app ('공유' → this app) go in one after
    // another, as a picked file does (ui/share-in.js); then '보내기' takes them into a room.
    if (incoming?.length) {
      (async () => {
        let came = 0;
        for (const file of incoming) {
          while (busy) await new Promise((r) => setTimeout(r, 120));
          const before = refSounds(app.store).length;
          await importFile(file);
          if (refSounds(app.store).length > before) came++;
        }
        if (came) toast(app.root, came > 1 ? `녹음 앱에서 ${came}개를 받았어요. '보내기'로 방에 넣어요` : "녹음 앱에서 받았어요. '보내기'로 방에 넣어요", 3600);
      })();
    }

    // 내 방: my other rooms, to look into and bring things from into this room.
    function drawRooms() {
      const rooms = app.store.get("rooms", []).filter((r) => r.id !== roomId).sort((a, b) => b.at - a.at);
      roomsPart.replaceChildren(...(rooms.length ? rooms.map((r) => {
        const items = h("div", { class: "ref-room-items" });
        const row = h("div", { class: "ref-room", data: { room: r.id } },
          h("div", { class: "pick-head" }, h("span", { class: "pick-name", text: r.name }), h("span", { class: "pick-len", text: kindInfo(r.kind)?.name || "" })),
          h("button", { class: "chip", type: "button", id: "ref-open-" + r.id, text: "보기", onclick: (e) => { e.currentTarget.remove(); lookInto(r, items); } }),
          items);
        return row;
      }) : [h("p", { class: "help", text: "다른 방이 아직 없어요." })]));
    }

    /** A room's words, clips and cards, each with 여기에 놓기 where this room can take it. */
    async function lookInto(room, box) {
      box.replaceChildren(h("p", { class: "help", text: "불러오는 중…" }));
      let other = null;
      const found = [];
      try {
        other = await openRoom(app, room.id);
        // Its sounds as they are there (a part of a recording stays that part), each knowing the room its
        // original can be had from.
        const from = { room: room.id, name: room.name, kind: room.kind };
        if (room.kind === "creative-song") {
          const song = await other.load("song");
          song.layout().forEach((clip, i) => {
            const src = song.source(clip.src);
            if (!src) return;
            const source = { duration: src.dur / 1000, notes: song.notesOf(src.id).map(noteInSeconds), peaks: src.peaks, blob: src.blob, name: src.name || "녹음 " + (i + 1), scale: song.scaleOf(src.id) };
            found.push({ sound: { ...soundFromCard(cardFromClip({ source, offset: clip.offset, length: clip.length })), from } });
          });
        } else if (room.kind === "creative-board") {
          const board = await other.load("board");
          for (const item of board.items()) {
            if (item.kind === "note" && (item.text || "").trim()) found.push({ text: item.text });
            else if (item.kind === "song") {
              found.push({ sound: { ...soundFromCard({ ...item.data, name: item.data.name || "노래" }), from } });
            }
          }
        } else {
          // A text room: the lines of its last days, newest first.
          const days = other.days().slice(-3).reverse();
          for (const day of days) {
            const sheet = await other.loadSheet(day);
            for (const line of sheet.text().split("\n").reverse()) if (line.trim()) found.push({ text: line.trim() });
          }
        }
      } catch (err) {
        console.warn(err);
        box.replaceChildren(h("p", { class: "help", text: "이 방을 열지 못했어요" }));
        return;
      } finally {
        other?.close();
      }
      const take = (f) => (f.text ? insert && (() => { insert(f.text); toast(app.root, "여기에 놓았어요"); }) : insertSound && (() => { insertSound(f.sound); toast(app.root, "여기에 놓았어요"); }));
      box.replaceChildren(...(found.length ? found.slice(0, 40).map((f, i) => {
        const act = take(f);
        return h("div", { class: "ref-item" },
          h("p", { text: f.text || `♪ ${f.sound.name} · ${timeText(f.sound.dur * 1000)}` }),
          act && h("button", { class: "chip", type: "button", data: { take: String(i) }, text: "여기에 놓기", onclick: act }),
          f.text && h("button", { class: "chip", type: "button", text: "노트에", onclick: () => { addToNote(app.store, f.text); drawNotes(); toast(app.root, "노트에 적었어요"); } }));
      }) : [h("p", { class: "help", text: "가져올 것이 아직 없어요" })]));
    }
    // Takes made on my other devices arrive (or leave) while it is open.
    const offSounds = app.events?.on("ref-sounds", () => drawSounds());
    onClose(() => {
      offSounds?.();
      offBasket();
      clearTimeout(saving);
      setRefNote(app.store, sheet.value);
      stopPickers();
      stopHearing();
      // Closed in the middle of a take: what was sung so far is kept all the same.
      recording?.finish();
    });
  });
}
