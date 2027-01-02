// The song room's timeline: a time bar on top, rows below, clips as
// rectangles of equal height whose width is their time. A clip has a head
// (its ▶, its name, its length) and under it the waveform (원본), or bars
// whose height is the note's pitch (피아노), each named 도 레 미 when there is
// room. While it plays, that is told inside it (playing.js).
//
// Touch: tap a clip to choose it; press and hold, then drag, to move it
// (sideways = time, up and down = row); drag without holding to scroll. Tap
// the time bar or an empty spot to move the playhead. Two fingers zoom.

import { h, icon } from "./dom.js";
import { watchFingers, touchesOn } from "./fingers.js";
import { wearColor, playButton, lengthLabel, showPlaying, showReading, endPlaying, onItsTime } from "./playing.js";
import { currentTheme } from "./theme.js";
import { giveOver, giveDrop, giveOff } from "./give.js";
import { solfege } from "../audio/notes.js";
import { fromBase64, PEAKS_PER_SECOND } from "../audio/peaks.js";
import { voiceView, voiceGrowing } from "./voice-view.js";
import { beatMs } from "../core/beat.js";
import { clipSpan, EDGE_SLIVER_MS } from "../core/song.js";
import { loopMeets, cornersOf } from "../core/board.js";

const LONG_PRESS_MS = 380;
const SLOP_PX = 8;
export const MIN_PPS = 12;
export const MAX_PPS = 320;

const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

/** One pitch window per sound, so a clip's bars keep their heights however it is cut. */
function pitchWindow(notes) {
  const ps = notes.map((n) => n.p);
  const lo = ps.length ? Math.min(...ps) : 60;
  const hi = ps.length ? Math.max(...ps) : 60;
  const span = Math.max(10, hi - lo + 2);
  return { top: (lo + hi) / 2 + span / 2, span };
}

function peaksOf(source) {
  if (!source.peakBytes) source.peakBytes = fromBase64(source.peaks || "");
  return source.peakBytes;
}

export function wavePath(bytes, fromMs, toMs) {
  const per = 1000 / PEAKS_PER_SECOND;
  const i0 = Math.floor(fromMs / per);
  const i1 = Math.min(bytes.length, Math.ceil(toMs / per));
  if (i1 <= i0) return null;
  const n = i1 - i0;
  let top = "";
  let bottom = "";
  for (let i = i0; i < i1; i++) {
    const v = ((bytes[i] / 255) * 0.92).toFixed(3);
    top += `${i === i0 ? "M" : "L"}${i - i0} ${-v} `;
    bottom = `L${i - i0} ${v} ` + bottom;
  }
  return { d: top + `L${n - 1} 0 ` + bottom + "Z", n };
}

/** One still on its way: seconds, by the files' own road. No figures (the owner, 31 December: "올리는중이라는게 왜 뜬거고"). */
export const SOON = "곧 들려요";
/** What ▶ says of a recording whose original is in no room, with the piano off (inside its own rectangle). */
export const NO_ORIGINAL = "원본이 이 방에 없어요";
/** And in its menu, where there is room for it, what makes it whole again for everyone. */
export const PUT_AGAIN = " · 같은 파일을 다시 넣으면 들려요";

/**
 * A clip's line about its original on a screen without it: that it will be heard in a moment; that it stopped on its way
 * (and, to the one who put it in, how to finish it: the same file again sends only what is missing); or,
 * when nothing of it ever came, that it plays as piano. Empty when there is nothing to say.
 */
export function arrivalLine(a, piano = true) {
  if (!a) return "";
  // Without the piano nothing stands in for it: what would make it heard is said instead.
  if (a.none) return piano ? "피아노로 들려요 · 원본이 이 방에 없어요" : "원본이 이 방에 없어요";
  if (a.stalled) return "원본이 다 오지 않았어요" + (a.mine ? PUT_AGAIN : "");
  return SOON;
}

export class Timeline {
  /**
   * handlers: seek(ms), tapEmpty(ms, row), select(clipId), play(clipId), move(clipId, startMs, row),
   * zoomed(pps)
   */
  constructor(handlers) {
    this.on = handlers;
    this.pps = 64;
    this.rowScale = 1; // two fingers up and down (or Alt+wheel) make rows taller for a closer look
    this.model = null;
    this.clipEls = new Map();
    this.sounds = new Map(); // clip id → what of it sounds now ({ at, of, line, stop }), or { reading: true }
    this.strayed = false; // a hand scrolled away while it played: the view does not go along
    this.drag = null;
    this.ruler = h("div", { class: "ruler", id: "ruler" });
    this.head = h("div", { class: "head", "aria-hidden": "true" });
    this.lanes = h("div", { class: "lanes", id: "lanes" });
    // Row heads stay at the left edge while the time scrolls sideways (sticky), above the rows.
    this.heads = h("div", { class: "row-heads", id: "row-heads" });
    this.lanes.append(this.heads);
    this.line = h("div", { class: "playline", "aria-hidden": "true" });
    this.empty = h("p", { class: "song-empty", id: "song-empty", hidden: true });
    this.content = h("div", { class: "song-content" }, this.ruler, this.lanes, this.line);
    // 올가미: a loop drawn over the rows gathers the clips it goes round (see setLasso).
    this.lassoOn = false;
    this.loopSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    this.loopSvg.setAttribute("class", "song-loop");
    this.loopSvg.setAttribute("aria-hidden", "true");
    this.loopPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
    this.loopSvg.append(this.loopPath);
    this.lanes.append(this.loopSvg);
    this.ruler.append(this.head);
    this.el = h("div", { class: "timeline", id: "timeline" }, this.content, this.empty);
    this.wire();
    this.wireLasso();
  }

  get rowH() {
    return 5.25 * remPx() * this.rowScale;
  }

  get rulerH() {
    return 1.9 * remPx();
  }

  /** The row heads' column on the left (who, 음소거, 혼자 듣기); time starts right of it. */
  get headW() {
    return 2.6 * remPx();
  }

  get pad() {
    return 0.9 * remPx() + this.headW;
  }

  /** Space above and below a clip inside its row. */
  get inset() {
    return 0.28 * remPx();
  }

  xOf(ms) {
    return this.pad + (ms / 1000) * this.pps;
  }

  msAt(clientX) {
    const box = this.el.getBoundingClientRect();
    return Math.max(0, ((clientX - box.left + this.el.scrollLeft - this.pad) / this.pps) * 1000);
  }

  rowAt(clientY) {
    const box = this.lanes.getBoundingClientRect();
    return Math.max(0, Math.floor((clientY - box.top) / this.rowH));
  }

  // ---- drawing -------------------------------------------------------------------

  render(model) {
    this.model = model;
    const rows = Math.max(model.rows, 1, this.drag?.lifted ? this.dragRows || 0 : 0);
    const seconds = Math.max(model.end / 1000 + 8, this.el.clientWidth / this.pps + 2, 12);
    const width = this.xOf(seconds * 1000);
    this.content.style.width = width + "px";
    // A clip longer than the screen keeps its head (its ▶, name and time) in view: it is as wide as this at most.
    this.el.style.setProperty("--view-w", Math.max(80, this.el.clientWidth - this.headW - 0.6 * remPx()) + "px");
    this.el.dataset.pps = String(this.pps);
    this.el.dataset.pad = String(this.pad);
    this.lanes.style.height = rows * this.rowH + "px";
    const tempo = model.tempo || null;
    this.drawRuler(seconds, tempo);
    // 박자: faint beat lines and stronger bar lines under the clips.
    this.lanes.classList.toggle("beats", !!tempo);
    this.lanes.classList.toggle("low", this.rowScale < 0.86);
    if (tempo) {
      const beatPx = (beatMs(tempo) / 1000) * this.pps;
      this.lanes.style.setProperty("--beat-px", beatPx + "px");
      this.lanes.style.setProperty("--bar-px", beatPx * tempo.beats + "px");
      this.lanes.style.setProperty("--grid-x", this.pad + "px");
    }
    this.drawRows(rows, model.selectedRow);
    this.drawHeads(rows, model.heads || []);
    this.drawClips(model);
    // While one row is heard alone, the clips of the others step back too.
    const solo = (model.heads || []).find((x) => x.solo);
    for (const clip of model.clips) this.clipEls.get(clip.id)?.el.classList.toggle("quiet", !!solo && clip.lane !== solo.row);
    this.empty.hidden = !model.empty;
    this.empty.textContent = model.empty || "";
    this.setPlayhead(model.playhead);
  }

  drawRuler(seconds, tempo = null) {
    const step = this.pps < 24 ? 10 : this.pps < 40 ? 5 : this.pps < 90 ? 1 : 0.5;
    const label = this.pps < 24 ? 10 : this.pps < 40 ? 5 : this.pps < 60 ? 2 : 1;
    const key = this.pps + ":" + Math.ceil(seconds) + ":" + (tempo ? `${tempo.bpm}/${tempo.beats}/${tempo.unit}` : "");
    if (this.rulerKey === key) return;
    this.rulerKey = key;
    const ticks = [];
    if (tempo) {
      // Bars numbered 1, 2, 3… (every 2nd or 4th when they are narrow), beats as small ticks.
      const beat = beatMs(tempo);
      const beatPx = (beat / 1000) * this.pps;
      const barPx = beatPx * tempo.beats;
      const every = barPx >= 26 ? 1 : barPx >= 13 ? 2 : barPx >= 6.5 ? 4 : 8;
      for (let k = 0; k * beat <= seconds * 1000 + 1e-6; k++) {
        const bar = k % tempo.beats === 0;
        if (!bar && beatPx < 6) continue;
        const n = Math.floor(k / tempo.beats) + 1;
        const named = bar && (n - 1) % every === 0;
        ticks.push(h("span", { class: "tick" + (named ? " named bar" : bar ? " bar" : " half"), style: { left: this.xOf(k * beat) + "px" }, text: named ? String(n) : "" }));
      }
      this.ruler.replaceChildren(...ticks, this.head);
      return;
    }
    for (let s = 0; s <= seconds + 1e-9; s += step) {
      const whole = Math.abs(s - Math.round(s)) < 1e-9;
      const named = whole && Math.round(s) % label === 0;
      ticks.push(h("span", { class: "tick" + (named ? " named" : whole ? "" : " half"), style: { left: this.xOf(s * 1000) + "px" }, text: named ? timeText(s * 1000, true) : "" }));
    }
    this.ruler.replaceChildren(...ticks, this.head);
  }

  drawRows(rows, selected) {
    const want = [];
    for (let r = 0; r < rows; r++) {
      let el = this.lanes.querySelector(`.row-bg[data-row="${r}"]`);
      if (!el) el = h("div", { class: "row-bg", data: { row: String(r) } });
      el.style.top = r * this.rowH + "px";
      el.style.height = this.rowH + "px";
      el.classList.toggle("chosen", r === selected);
      want.push(el);
    }
    for (const el of [...this.lanes.querySelectorAll(".row-bg")]) if (!want.includes(el)) el.remove();
    for (const el of want) if (!el.isConnected) this.lanes.prepend(el);
  }

  /**
   * Each row's head (the owner chose 줄 머리, "개러지밴드처럼"): whose recordings are on it (their
   * colours), 음소거 for the whole row (for everyone), 혼자 듣기 (only this row plays, on this device).
   * Heads are moved and updated, never made again while a finger may be on one.
   */
  drawHeads(rows, heads) {
    const byRow = new Map(heads.map((x) => [x.row, x]));
    const anySolo = heads.some((x) => x.solo);
    const want = [];
    for (let r = 0; r < rows; r++) {
      let el = this.heads.querySelector(`.row-head[data-row="${r}"]`);
      if (!el) {
        const row = r;
        const press = (e) => e.stopPropagation();
        const mute = h("button", { type: "button", class: "row-btn row-mute", id: "row-mute-" + r, onpointerdown: press, onclick: (e) => { e.stopPropagation(); this.on.rowMute?.(row); } }, icon("muted"));
        const solo = h("button", { type: "button", class: "row-btn row-solo", id: "row-solo-" + r, onpointerdown: press, onclick: (e) => { e.stopPropagation(); this.on.rowSolo?.(row); } }, icon("solo"));
        el = h("div", { class: "row-head", data: { row: String(r) } }, h("span", { class: "row-who" }), mute, solo);
      }
      const info = byRow.get(r);
      el.style.top = r * this.rowH + "px";
      el.style.height = this.rowH + "px";
      el.style.setProperty("--row-h", this.rowH + "px");
      el.classList.toggle("empty", !info);
      el.classList.toggle("quiet", anySolo && !info?.solo);
      const who = el.querySelector(".row-who");
      const key = info ? info.colors.join("|") + "#" + info.names : "";
      if (who.dataset.key !== key) {
        who.dataset.key = key;
        who.replaceChildren(...(info ? info.colors.map((c) => h("span", { class: "dot", style: { background: c } })) : []));
        who.setAttribute("aria-label", info ? info.names + "의 줄" : "");
        who.title = info ? info.names : "";
      }
      const [mute, solo] = el.querySelectorAll(".row-btn");
      mute.hidden = solo.hidden = !info;
      mute.setAttribute("aria-pressed", String(!!info?.muted));
      mute.setAttribute("aria-label", info?.muted ? `${r + 1}번 줄 소리 켜기` : `${r + 1}번 줄 음소거`);
      mute.disabled = !!info?.readOnly;
      solo.setAttribute("aria-pressed", String(!!info?.solo));
      solo.setAttribute("aria-label", info?.solo ? "모든 줄 듣기" : `${r + 1}번 줄만 듣기`);
      want.push(el);
    }
    for (const el of [...this.heads.children]) if (!want.includes(el)) el.remove();
    for (const el of want) if (!el.isConnected) this.heads.append(el);
    // The rows of the other rows step back while one is heard alone.
    this.lanes.classList.toggle("soloing", anySolo);
    for (const bg of this.lanes.querySelectorAll(".row-bg")) bg.classList.toggle("quiet", anySolo && !byRow.get(Number(bg.dataset.row))?.solo);
  }

  drawClips(model) {
    const seen = new Set();
    for (const clip of model.clips) {
      seen.add(clip.id);
      let entry = this.clipEls.get(clip.id);
      if (!entry) {
        const el = h("div", { class: "clip", data: { id: clip.id }, role: "button", tabindex: "0" });
        this.wireClip(el, clip.id);
        entry = { el, key: "" };
        this.clipEls.set(clip.id, entry);
        this.lanes.append(el);
      }
      this.placeClip(entry, clip, model);
    }
    for (const [id, entry] of this.clipEls) {
      if (seen.has(id)) continue;
      entry.el.remove();
      this.clipEls.delete(id);
    }
    this.drawRecording(model.recording);
    this.drawOthers(model.others || []);
  }

  /** Friends recording right now: a growing outline on their row, with their name. */
  drawOthers(list) {
    const old = [...this.lanes.querySelectorAll(".clip.other-rec")];
    old.slice(list.length).forEach((el) => el.remove());
    list.forEach((r, i) => {
      let el = old[i];
      if (!el) {
        el = h("div", { class: "clip other-rec", "aria-label": "친구가 녹음 중" }, h("span", { class: "rec-name" }));
        this.lanes.append(el);
      }
      el.style.left = this.xOf(r.start) + "px";
      el.style.top = r.row * this.rowH + this.inset + "px";
      el.style.width = Math.max(4, (r.ms / 1000) * this.pps) + "px";
      el.style.height = this.rowH - 2 * this.inset + "px";
      wearColor(el, r.color, currentTheme());
      el.firstChild.textContent = r.name + " 녹음 중";
    });
  }

  placeClip(entry, clip, model) {
    const el = entry.el;
    const source = model.source(clip.src);
    if (this.drag?.id === clip.id && this.drag.lifted) return;
    el.style.left = this.xOf(clip.start) + "px";
    el.style.top = clip.lane * this.rowH + this.inset + "px";
    el.style.width = Math.max(4, (clipSpan(clip) / 1000) * this.pps) + "px";
    el.style.height = this.rowH - 2 * this.inset + "px";
    wearColor(el, model.color(clip), currentTheme());
    const peer = model.peers.get(clip.id);
    el.style.setProperty("--peer", peer || "transparent");
    el.classList.toggle("selected", clip.id === model.selected);
    el.classList.toggle("grouped", !!model.group?.has(clip.id));
    el.classList.toggle("peer", !!peer);
    el.classList.toggle("muted", clip.muted);
    const notes = source ? model.notesOf(clip.src) : [];
    el.setAttribute("aria-label", clipLabel(clip, notes));
    const hasAudio = model.hasAudio(clip.src);
    const named = model.name ? model.name(clip) : null;
    const up = hasAudio ? model.sending?.(clip.src) : null;
    // Where this screen's copy of the original stands, said in a line (asked only when it is not here): the take's
    // own sound goes up to the room as it is put in and comes here from there (the owner, 5 December: "뭔 원본
    // 넣기가 있고 길이가 다르데.. 그냥 그 방에 이게 파일이 올라가고"). What it is heard as meanwhile: the piano
    // where it is on (in 원본 too, as its stand-in), else nothing.
    // With the piano on, a recording whose notes are still being looked for says so (it sounds as recorded meanwhile).
    const bare = model.mode !== "original" && !!source && !notes.some((n) => n.t < clip.offset + clip.length && n.t + n.d > clip.offset);
    const coming = (hasAudio ? "" : arrivalLine(model.arrival?.(clip.src), !!model.piano)) || (bare ? model.finding?.(clip.src) || (notes.length ? "음을 찾지 못했어요" : "") : "");
    const key = [clip.offset, clip.length, clip.speed || 1, model.mode, model.showWave, this.pps, this.rowScale, hasAudio, clip.muted, clip.locked, clip.chords !== false, model.color(clip), named?.title, named?.kind, notes.length, notes.map((n) => n.t + ":" + n.d + ":" + n.p + (n.h ? "h" : "")).join(",")].join("|");
    if (entry.key === key) return void this.tellWhere(el, clip, coming, up);
    entry.key = key;
    el.replaceChildren(...this.clipInside(clip, source, model, notes, el));
    this.tellWhere(el, clip, coming, up);
    this.tell(clip.id);
    el.classList.toggle("no-notes", bare);
    el.classList.toggle("unglazed", !el.querySelector(".voice:not(.faint)"));
  }

  /**
   * Where its original stands while it goes up to the room or comes from it: a thin line along its foot, a line of
   * words where there is no sound yet. Told in place (they change many times a second, and a
   * finger may be resting on the clip), never by making the inside again.
   */
  tellWhere(el, clip, coming, up) {
    const head = el.querySelector(".clip-head");
    const rems = this.remsOf(clip);
    head?.classList.toggle("short", rems < 8);
    let line = el.querySelector(".clip-up");
    if (typeof up !== "number") line?.remove();
    else {
      if (!line) el.append(line = h("i", { class: "clip-up", "aria-hidden": "true" }));
      line.style.width = Math.round(up * 100) + "%";
    }
    let note = el.querySelector(".clip-note");
    if (!coming || el.querySelector(".note")) note?.remove();
    else {
      if (!note) el.append(note = h("span", { class: "clip-note" }));
      if (note.textContent !== coming) note.textContent = coming;
    }
  }

  /** How wide a clip stands, in rem. */
  remsOf(clip) {
    return ((clipSpan(clip) / 1000) * this.pps) / remPx();
  }

  /**
   * A clip's head: ▶, whether it is muted or locked, its name (a file's name and kind: "노래 · mp3"; a take here:
   * "녹음 2"), its own speed when it is not 1×, and its length as it sounds. Only what there is room for.
   */
  clipHead(clip, named, el) {
    const span = clipSpan(clip);
    const rems = this.remsOf(clip);
    const speed = clip.speed || 1;
    return h("div", { class: "clip-head" + (rems < 8 ? " short" : "") },
      rems >= 2.3 && playButton("", el),
      clip.muted && iconSvg("muted"),
      clip.locked && iconSvg("lock"),
      // (How long it is stands there as soon as it has room beside ▶, and its name only where both have: the owner, 2 January, "원래 여기 녹음은 몇초인거를 알려주는게 빠지는건 에바고".)
      named?.title && rems >= 6.6 && h("span", { class: "clip-name", text: named.kind && named.kind !== "녹음" ? `${named.title} · ${named.kind}` : named.title }),
      speed !== 1 && rems >= 3.6 && h("b", { class: "speed-badge", text: speed + "×" }),
      // On a short clip the time gone by stands in its name's place while it plays (.short).
      rems >= 3.9 && lengthLabel(span));
  }

  clipInside(clip, source, model, notes, el = null) {
    if (!source) return [];
    const parts = [this.clipHead(clip, model.name ? model.name(clip) : null, el)];
    const piano = model.mode !== "original";
    const lo = clip.offset;
    const hi = clip.offset + clip.length;
    // (With the piano on, a recording without notes sounds as recorded: it is drawn so too.)
    const bare = piano && !notes.some((n) => n.t < hi && n.t + n.d > lo && !(n.h && clip.chords === false));
    if (!piano || bare || model.showWave) {
      // (Without its original here its sand is as whole as any: what was sung is the same, and a paler one only asked what it meant. ▶ says why it is silent.)
      parts.push(voiceView(peaksOf(source), lo, hi, { cls: "wave" + (piano && !bare ? " faint" : ""), speed: clip.speed || 1, had: el?.querySelector(".rec-wave"), timeline: true }));
    }
    if (piano && !bare) {
      const win = pitchWindow(notes);
      const pxPerMs = this.pps / 1000;
      const barH = this.barHeight(win.span);
      const bars = h("span", { class: "notes rec-track" });
      for (const n of notes) {
        // The harmony (화음) is drawn lighter under the tune; left out when the clip plays the tune alone.
        if (n.h && clip.chords === false) continue;
        const s = Math.max(n.t, lo);
        const e = Math.min(n.t + n.d, hi);
        if (e - s < 20 || ((s > n.t || e < n.t + n.d) && e - s < EDGE_SLIVER_MS)) continue;
        const widthPx = (e - s) * pxPerMs;
        const bar = h("i", {
          class: n.h ? "note harmony" : "note",
          data: { p: String(n.p) },
          style: {
            left: ((s - lo) / clip.length) * 100 + "%",
            width: `max(3px, ${((e - s) / clip.length) * 100}%)`,
            top: `calc(${(win.top - n.p - 1) / (win.span - 2)} * (100% - ${barH}px))`,
            height: barH + "px",
            opacity: String(0.6 + 0.4 * n.v),
          },
        });
        if (widthPx >= 14) bar.textContent = solfege(n.p);
        bars.append(bar);
      }
      parts.push(bars);
    }
    return parts;
  }

  drawRecording(rec) {
    let el = this.lanes.querySelector(".clip.rec");
    if (!rec) return void el?.remove();
    let fresh = false;
    if (!el) {
      el = h("div", { class: "clip rec", id: "rec-clip", "aria-label": "녹음 중" },
        h("div", { class: "clip-head" }, h("i", { class: "rec-dot" }), h("span", { class: "rec-time" })), h("span", { class: "notes" }));
      this.lanes.append(el);
      fresh = true;
    }
    el.style.left = this.xOf(rec.start) + "px";
    el.style.top = rec.row * this.rowH + this.inset + "px";
    el.style.width = Math.max(4, (rec.ms / 1000) * this.pps) + "px";
    el.style.height = this.rowH - 2 * this.inset + "px";
    // The row being sung into is in view (a row below the screen would be sung into unseen), and
    // its growing end stays in view as the take goes on.
    if (fresh) this.reveal(rec.row, rec.start);
    else this.follow(rec.start + rec.ms);
    el.querySelector(".rec-time").textContent = timeText(rec.ms);
    // In my colour (the owner, 12 December: "녹음할때 색깔이 굳이 빨강이 되는거 촌스러우니까").
    if (rec.color) wearColor(el, rec.color, currentTheme());
    if (rec.peaks) {
      // Without the piano the take grows as its own voice, grain by grain.
      const n = rec.peaks.length;
      if (el.dataset.peaks === String(n)) return;
      el.dataset.peaks = String(n);
      el.querySelector(".notes")?.remove();
      let voice = el.querySelector(".voice");
      if (!voice) el.append(voice = voiceGrowing("wave"));
      voice.grow(rec.peaks, this.pps);
      return;
    }
    const notes = el.querySelector(".notes");
    if (notes.dataset.n === String(rec.notes.length) && notes.dataset.w === String(Math.round(rec.ms / 200))) return;
    notes.dataset.n = String(rec.notes.length);
    notes.dataset.w = String(Math.round(rec.ms / 200));
    const ps = rec.notes.map((n) => n.p);
    const lo = ps.length ? Math.min(...ps) : 60;
    const hi = ps.length ? Math.max(...ps) : 60;
    const span = Math.max(10, hi - lo + 2);
    const top = (lo + hi) / 2 + span / 2;
    const barH = this.barHeight(span);
    notes.replaceChildren(...rec.notes.map((n) => h("i", {
      class: "note",
      text: n.d * this.pps >= 14 ? solfege(n.p) : "",
      style: {
        left: (n.t * 1000 / Math.max(1, rec.ms)) * 100 + "%",
        width: `max(3px, ${(n.d * 1000 / Math.max(1, rec.ms)) * 100}%)`,
        top: `calc(${(top - n.p - 1) / (span - 2)} * (100% - ${barH}px))`,
        height: barH + "px",
      },
    })));
  }

  /**
   * Height of a note bar. One voice sings one note at a time, so bars never sit
   * side by side and may be taller than a semitone's step: tall enough for a name.
   */
  barHeight(span) {
    const inner = this.rowH - 2 * this.inset - 2 * remPx(); // (under the clip's head)
    return Math.round(Math.max(0.62 * remPx(), Math.min(0.95 * remPx(), (inner / span) * 2.2)));
  }

  setPlayhead(ms) {
    const x = this.xOf(ms) + "px";
    this.head.style.left = x;
    this.line.style.left = x;
  }

  /**
   * Keeps a moment in view while it sounds or is being recorded: past the middle, the view goes along with
   * it. A hand that scrolled away is left alone until that moment is in view again.
   */
  follow(ms) {
    const x = this.xOf(ms);
    const left = this.el.scrollLeft;
    const width = this.el.clientWidth;
    const seen = x >= left + this.headW && x <= left + width;
    if (this.strayed) {
      if (seen) this.strayed = false;
      return;
    }
    const over = x - (left + width * 0.62);
    if (!seen) this.el.scrollLeft = Math.max(0, x - width * 0.25);
    else if (over > 0) this.el.scrollLeft = left + Math.max(1, over * 0.25);
  }

  /** ▶ was pressed: the view goes along from here. */
  goAlong() {
    this.strayed = false;
  }

  /**
   * Brings a row (and a moment on it) into view when it is not: the timeline scrolls just enough,
   * under the time bar that stays on top. Gently, unless the reader asked for less motion.
   */
  reveal(row, ms = null) {
    const el = this.el;
    const top = this.lanes.offsetTop + row * this.rowH;
    const bottom = top + this.rowH;
    const under = this.ruler.offsetHeight;
    let y = el.scrollTop;
    if (top < el.scrollTop + under) y = top - under - 4;
    else if (bottom > el.scrollTop + el.clientHeight) y = bottom - el.clientHeight + 8;
    let x = el.scrollLeft;
    if (ms !== null) {
      const at = this.xOf(ms);
      if (at < el.scrollLeft || at > el.scrollLeft + el.clientWidth * 0.85) x = at - el.clientWidth * 0.25;
    }
    x = Math.max(0, x);
    y = Math.max(0, y);
    if (Math.abs(x - el.scrollLeft) < 1 && Math.abs(y - el.scrollTop) < 1) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (el.scrollTo) el.scrollTo({ left: x, top: y, behavior: calm ? "auto" : "smooth" });
    else {
      el.scrollLeft = x;
      el.scrollTop = y;
    }
  }

  /** A clip into view (one just made: a take, a file, a paste). */
  revealClip(id) {
    const c = this.model?.clips?.find?.((x) => x.id === id) || null;
    if (c) this.reveal(c.lane ?? c.row ?? 0, c.start);
  }

  clipBox(id) {
    return this.clipEls.get(id)?.el.getBoundingClientRect() || null;
  }

  setZoom(pps, anchorMs) {
    const before = anchorMs !== undefined ? this.xOf(anchorMs) - this.el.scrollLeft : 0;
    this.pps = Math.min(MAX_PPS, Math.max(MIN_PPS, pps));
    if (this.model) this.render(this.model);
    if (anchorMs !== undefined) this.el.scrollLeft = Math.max(0, this.xOf(anchorMs) - before);
    this.on.zoomed?.(this.pps);
  }

  // ---- touch -----------------------------------------------------------------------

  wire() {
    // One-finger gestures follow their own pointer and give way to a second
    // finger, which always means zoom (see fingers.js).
    let scrub = null; // the pointer moving the playhead
    let down = null; // a press on an empty spot that may be a tap
    this.fingers = watchFingers(this.el, () => {
      scrub = null;
      down = null;
      this.dropDrag();
    });

    // The time bar: press or drag to move the playhead.
    this.ruler.addEventListener("pointerdown", (e) => {
      if (this.fingers.pinching) return;
      scrub = e.pointerId;
      this.ruler.setPointerCapture?.(e.pointerId);
      this.on.seek(this.msAt(e.clientX));
    });
    this.ruler.addEventListener("pointermove", (e) => { if (e.pointerId === scrub) this.on.seek(this.msAt(e.clientX)); });
    const endScrub = () => { scrub = null; };
    this.ruler.addEventListener("pointerup", endScrub);
    this.ruler.addEventListener("pointercancel", endScrub);

    // An empty spot: a tap moves the playhead there and picks that row.
    // (Below the rows counts too: the whole empty part of the timeline, not the time bar.)
    const notEmpty = (t) => t.closest(".clip, .row-head, .ruler");
    this.content.addEventListener("pointerdown", (e) => {
      if (notEmpty(e.target) || this.fingers.pinching) return;
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now() };
    });
    this.content.addEventListener("pointerup", (e) => {
      if (!down || e.pointerId !== down.id || notEmpty(e.target)) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved > SLOP_PX) return;
      this.on.tapEmpty(this.msAt(e.clientX), this.rowAt(e.clientY));
    });
    this.content.addEventListener("pointercancel", () => { down = null; });

    // Two fingers: spreading sideways zooms time, spreading up and down makes rows taller.
    let pinch = null;
    const spread = (t) => ({ x: Math.abs(t[0].clientX - t[1].clientX), y: Math.abs(t[0].clientY - t[1].clientY) });
    // Only the fingers that began on the timeline count (one resting on a bar or the side panel is not one).
    this.el.addEventListener("touchstart", (e) => {
      const t = touchesOn(this.el, e);
      if (t.length === 2) pinch = { ...spread(t), pps: this.pps, rows: this.rowScale, at: this.msAt((t[0].clientX + t[1].clientX) / 2) };
    }, { passive: true });
    this.el.addEventListener("touchmove", (e) => {
      const t = pinch ? touchesOn(this.el, e) : null;
      // One finger on the rows (not holding a clip, nor on the time bar) scrolls them.
      if (!t && !this.drag?.lifted && !this.ruler.contains(e.target)) this.strayed = true;
      if (!pinch || t.length !== 2) return;
      e.preventDefault();
      const now = spread(t);
      if (pinch.y > 40) this.rowScale = Math.min(2.6, Math.max(0.7, pinch.rows * (now.y / pinch.y)));
      this.setZoom(pinch.x > 40 ? pinch.pps * (now.x / pinch.x) : this.pps, pinch.at);
    }, { passive: false });
    this.el.addEventListener("touchend", (e) => { if (touchesOn(this.el, e).length < 2) pinch = null; });

    // A computer's wheel zooms time where the pointer is; Shift+wheel moves sideways,
    // Alt+wheel makes rows taller. Sideways swipes on a touchpad scroll as usual.
    this.el.addEventListener("wheel", (e) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return void (this.strayed = true);
      e.preventDefault();
      if (e.shiftKey) {
        this.strayed = true;
        this.el.scrollLeft += e.deltaY;
        return;
      }
      const f = Math.exp(-e.deltaY / 300);
      if (e.altKey) {
        this.rowScale = Math.min(2.6, Math.max(0.7, this.rowScale * f));
        this.setZoom(this.pps);
      } else this.setZoom(this.pps * f, this.msAt(e.clientX));
    }, { passive: false });

    // A mouse dragged across empty space moves the view, like a finger does.
    let pan = null;
    this.lanes.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || e.target.closest(".clip")) return;
      pan = { x: e.clientX, y: e.clientY, sl: this.el.scrollLeft, st: this.el.scrollTop };
    });
    window.addEventListener("pointermove", (e) => {
      if (!pan || e.pointerType !== "mouse") return;
      if (Math.abs(e.clientX - pan.x) > SLOP_PX) this.strayed = true;
      this.el.scrollLeft = pan.sl - (e.clientX - pan.x);
      this.el.scrollTop = pan.st - (e.clientY - pan.y);
    });
    window.addEventListener("pointerup", () => { pan = null; });
  }

  /** 올가미 on: one finger draws a loop instead of moving things; off: as before. */
  setLasso(on) {
    this.lassoOn = !!on;
    this.el.classList.toggle("lassoing", this.lassoOn);
    if (!on) this.loopPath.removeAttribute("d");
  }

  wireLasso() {
    let loop = null;
    // Anywhere on the timeline (the time bar too): while the 올가미 is on, a finger draws.
    this.el.addEventListener("pointerdown", (e) => {
      if (!this.lassoOn || this.fingers.pinching || (e.button !== undefined && e.button > 0)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.el.setPointerCapture?.(e.pointerId);
      const r = this.lanes.getBoundingClientRect();
      loop = { id: e.pointerId, pts: [e.clientX - r.left, e.clientY - r.top] };
    }, true);
    this.el.addEventListener("pointermove", (e) => {
      if (!loop || e.pointerId !== loop.id) return;
      if (this.fingers.pinching) {
        loop = null;
        this.loopPath.removeAttribute("d");
        return;
      }
      const r = this.lanes.getBoundingClientRect();
      loop.pts.push(e.clientX - r.left, e.clientY - r.top);
      let d = "M" + loop.pts[0] + " " + loop.pts[1];
      for (let i = 2; i < loop.pts.length; i += 2) d += "L" + loop.pts[i] + " " + loop.pts[i + 1];
      this.loopPath.setAttribute("d", d + "Z");
    });
    const end = (e) => {
      if (!loop || e.pointerId !== loop.id) return;
      const pts = loop.pts;
      loop = null;
      this.loopPath.removeAttribute("d");
      // Each clip as it is in view (a long one goes on far past the screen), in the lanes' own coordinates.
      const lanes = this.lanes.getBoundingClientRect();
      const view = this.el.getBoundingClientRect();
      const seen = (el) => {
        const b = el.getBoundingClientRect();
        return [Math.max(b.left, view.left + this.headW) - lanes.left, Math.max(b.top, view.top) - lanes.top, Math.min(b.right, view.right) - lanes.left, Math.min(b.bottom, view.bottom) - lanes.top];
      };
      const clips = [...this.clipEls].map(([id, entry]) => [id, seen(entry.el)]);
      // A touch, not a loop: the clip under it.
      const far = Math.max(...pts.map((v, i) => Math.abs(v - pts[i % 2])));
      if (far <= SLOP_PX) {
        const id = clips.find(([, [x0, y0, x1, y1]]) => pts[0] >= x0 && pts[0] <= x1 && pts[1] >= y0 && pts[1] <= y1)?.[0] ?? null;
        // (Its ▶ plays, as in every mode.)
        const b = this.clipEls.get(id)?.el.querySelector(".rec-play")?.getBoundingClientRect();
        const [x, y] = [pts[0] + lanes.left, pts[1] + lanes.top];
        if (b?.width && x > b.left - 6 && x < b.right + 6 && y > b.top - 6 && y < b.bottom + 6) return void this.on.play?.(id);
        return void this.on.lassoTap?.(id);
      }
      // (Whatever its line so much as touches: core/board.js loopMeets.)
      this.on.lasso?.(clips.filter(([, box]) => box[2] - box[0] > 1 && box[3] - box[1] > 1 && loopMeets(pts, cornersOf(box))).map(([id]) => id));
    };
    this.el.addEventListener("pointerup", end);
    this.el.addEventListener("pointercancel", (e) => { if (loop && e.pointerId === loop.id) { loop = null; this.loopPath.removeAttribute("d"); } });
  }

  wireClip(el, id) {
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== undefined && e.button > 0) return;
      if (this.fingers.pinching || this.lassoOn) return;
      el.setPointerCapture?.(e.pointerId);
      const box = el.getBoundingClientRect();
      const lanes = this.lanes.getBoundingClientRect();
      this.drag = {
        id, pointer: e.pointerId, x: e.clientX, y: e.clientY, sl: this.el.scrollLeft, st: this.el.scrollTop, lifted: false, panning: false,
        grabX: e.clientX - box.left, grabY: e.clientY - box.top, lanesTop: lanes.top,
        // A chosen clip follows the finger at once; any other is lifted by holding it.
        chosen: this.model?.selected === id,
        // On its ▶: a tap plays it; held or moved, it is the clip itself.
        play: !!e.target.closest?.(".rec-play"),
        timer: setTimeout(() => this.lift(el), LONG_PRESS_MS),
      };
    });
    el.addEventListener("pointermove", (e) => {
      const d = this.drag;
      if (!d || d.id !== id || d.pointer !== e.pointerId) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (!d.lifted && !d.panning && d.chosen && Math.hypot(dx, dy) > SLOP_PX) this.lift(el);
      if (d.lifted) {
        d.cx = e.clientX;
        d.cy = e.clientY;
        if (this.on.give) giveOver(e.clientX, e.clientY);
        this.drift(el);
        return;
      }
      if (!d.panning && Math.hypot(dx, dy) > SLOP_PX) {
        d.panning = true;
        clearTimeout(d.timer);
      }
      // Not held long enough: the finger scrolls the timeline instead.
      if (d.panning) {
        this.strayed = true;
        this.el.scrollLeft = d.sl - dx;
        this.el.scrollTop = d.st - dy;
      }
    });
    const end = (e, cancelled) => {
      const d = this.drag;
      if (!d || d.id !== id || d.pointer !== e.pointerId) return;
      clearTimeout(d.timer);
      cancelAnimationFrame(d.run);
      // Where it was let go, read before it is put down (putting it down may shorten the rows' scroll).
      const box = this.lanes.getBoundingClientRect();
      const left = e.clientX - d.grabX - box.left - this.pad;
      const start = Math.max(0, Math.round((left / this.pps) * 1000 / 10) * 10);
      const row = Math.max(0, Math.round((e.clientY - d.grabY - this.inset - box.top) / this.rowH));
      const keep = { top: this.el.scrollTop, left: this.el.scrollLeft };
      this.drag = null;
      this.dragRows = 0;
      el.classList.remove("lifted");
      el.style.transform = "";
      if (cancelled) return void giveOff();
      if (d.lifted && this.on.give && giveDrop(this.on.root, () => this.on.give(id))) {
        // (Given to 비서: it stays where it was.)
      } else if (d.lifted) {
        this.on.move(id, start, row);
        // The view stays where the clip was put down.
        this.el.scrollTop = keep.top;
        this.el.scrollLeft = keep.left;
      } else if (!d.panning && d.play) this.on.play?.(id);
      else if (!d.panning) this.on.select(id, this.msAt(e.clientX), onItsTime(el, e.clientY));
      if (this.model) this.render(this.model);
    };
    el.addEventListener("pointerup", (e) => end(e, false));
    el.addEventListener("pointercancel", (e) => end(e, true));
    // Its ▶ from the keyboard (a finger or a mouse presses it through the clip's own gestures above).
    el.addEventListener("click", (e) => { if (e.detail === 0 && e.target.closest?.(".rec-play")) this.on.play?.(id); });
    el.addEventListener("keydown", (e) => {
      if (e.target.closest?.(".rec-play")) return void e.stopPropagation();
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        this.on.select(id);
      }
    });
  }

  /**
   * What sounds now, told inside each rectangle: [{ id, at, of, line, stop }] (see playing.js); `reading`: the
   * clips whose recording is being read, about to sound. Everything else is as it is at rest.
   */
  showSounding(list, reading = []) {
    const now = new Map(reading.map((id) => [id, { reading: true }]));
    for (const x of list) now.set(x.id, x);
    for (const id of this.sounds.keys()) {
      const entry = !now.has(id) && this.clipEls.get(id);
      if (entry) endPlaying(entry.el);
    }
    this.sounds = now;
    for (const id of now.keys()) this.tell(id);
  }

  tell(id) {
    const x = this.sounds.get(id);
    const el = x && this.clipEls.get(id)?.el;
    if (!el) return;
    if (x.reading) showReading(el);
    else showPlaying(el, x);
  }

  /** A second finger landed: the clip under the first one is let go, back where it was. */
  dropDrag() {
    const d = this.drag;
    if (!d) return;
    clearTimeout(d.timer);
    cancelAnimationFrame(d.run);
    giveOff();
    this.drag = null;
    this.dragRows = 0;
    const el = this.clipEls.get(d.id)?.el;
    if (!el) return;
    el.classList.remove("lifted");
    el.style.transform = "";
    if (this.model) this.render(this.model);
  }

  /** A lifted clip under the finger; near an edge of the view, the view runs on (so it can go further down). */
  drift(el) {
    const d = this.drag;
    if (!d?.lifted) return;
    el.style.transform = `translate(${d.cx - d.x + this.el.scrollLeft - d.sl}px, ${d.cy - d.y + this.el.scrollTop - d.st}px)`;
    const r = this.el.getBoundingClientRect();
    const EDGE = 44;
    const push = (at, lo, hi) => (at < lo + EDGE ? -(lo + EDGE - at) : at > hi - EDGE ? at - (hi - EDGE) : 0);
    const vx = push(d.cx, r.left, r.right) * 0.35;
    const vy = push(d.cy, r.top + 32, r.bottom) * 0.35;
    cancelAnimationFrame(d.run);
    if (!vx && !vy) return;
    d.run = requestAnimationFrame(() => {
      if (this.drag !== d) return;
      const sl = this.el.scrollLeft;
      const st = this.el.scrollTop;
      this.el.scrollLeft += vx;
      // Room below the last row to go on into (kept while the clip is held, whatever is drawn meanwhile).
      if (vy > 0 && this.el.scrollTop + this.el.clientHeight >= this.el.scrollHeight - 2) {
        this.dragRows = Math.round(this.lanes.offsetHeight / this.rowH) + 1;
        this.lanes.style.height = this.dragRows * this.rowH + "px";
      }
      this.el.scrollTop += vy;
      if (this.el.scrollLeft !== sl || this.el.scrollTop !== st) this.drift(el);
    });
  }

  lift(el) {
    const d = this.drag;
    if (!d || d.panning || !this.on.canMove?.(d.id)) return;
    clearTimeout(d.timer);
    d.lifted = true;
    d.cx = d.cx ?? d.x;
    d.cy = d.cy ?? d.y;
    el.classList.add("lifted");
    this.on.buzz?.(12);
  }
}

function iconSvg(name) {
  const paths = {
    muted: '<path d="M4.5 9.5h3l4-3.5v12l-4-3.5h-3z"/><path d="M15.5 9.5l5 5M20.5 9.5l-5 5"/>',
    lock: '<rect x="5.5" y="10.5" width="13" height="9" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 017 0v2.5"/>',
  };
  const span = document.createElement("span");
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
  return span.firstChild;
}

function clipLabel(clip, notes) {
  const n = notes.filter((x) => x.t < clip.offset + clip.length && x.t + x.d > clip.offset).length;
  return `클립 ${timeText(clip.start)}부터 ${(clip.length / 1000).toFixed(1)}초, 음 ${n}개${clip.muted ? ", 음소거" : ""}`;
}

/** "0:03.4", or "0:03" with `whole`. */
export function timeText(ms, whole = false) {
  const t = Math.max(0, ms) / 1000;
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return whole ? `${m}:${String(Math.floor(s + 1e-6)).padStart(2, "0")}` : `${m}:${s.toFixed(1).padStart(4, "0")}`;
}
