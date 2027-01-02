// 내 얼굴: what stands in the middle of my face everywhere (core/face.js) - a photo of my choice or my name - with my colour
// round it. The owner, 10 December: "사진 선택 시에 동그라미 잘리는 부분 보여 주고 거기다 내가 선택한 사진 자르고… 인스타 프로필처럼";
// 25 December: "자기가 원하는 사진이나 그런 거, 아님 자기 이름 같은 게 가운데 가고 테두리로 그 사람 색깔". Chosen once, it goes with
// me into every room (ui/room-shell.js).

import { h, icon, mount } from "./dom.js";
import { faceOf } from "./face.js";
import { watchPickers } from "./picker-watch.js";
import { photoCanvas } from "./photo.js";
import { clampCut, cutRect, cutStart, validFace, FACE_SIDE } from "../core/face.js";

const HOLE = 0.86; // how much of the view the circle is wide
const MOST = 6; // how far a photo is enlarged at the slider's end
const REST_MS = 260; // a hand on the photo this long: the lines go

/** The piece inside the circle as a small square picture; null when it would not be small enough. */
function pieceOf(photo, cut) {
  const { x, y, side } = cutRect({ w: photo.width, h: photo.height }, cut);
  const out = document.createElement("canvas");
  out.width = out.height = FACE_SIDE;
  const g = out.getContext("2d");
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.drawImage(photo, x, y, side, side, 0, 0, FACE_SIDE, FACE_SIDE);
  // (A browser that cannot write WebP gives PNG for it: JPEG then. Behind a see-through photo stands the paper.)
  const webp = out.toDataURL("image/webp", 0.5).startsWith("data:image/webp");
  for (const q of [0.86, 0.76, 0.62, 0.46]) {
    const img = out.toDataURL(webp ? "image/webp" : "image/jpeg", q);
    if (validFace(img)) return img;
  }
  return null;
}

/**
 * me(): { name, color, hex } as I am where this is shown; worn: the photo I wear now, or null (my name); photos: pictures
 * from my rooms to choose from too ([data url]); bare: the face as it is stands beside this already; onWear(photo or null); say(words).
 * Returns { el, redraw }.
 */
export function faceEditor({ me, worn = null, photos = [], bare = false, onWear, say }) {
  let now = worn;
  let photo = null; // the chosen photo on a canvas, while it is being cut
  let cut = null;
  const el = h("div", { class: "face-editor", id: "face-editor" });
  const file = h("input", { type: "file", accept: "image/*", id: "face-file", class: "vh", tabindex: "-1" });
  // (A chooser that never opens - some app views have none - is noticed only while one is asked for: ui/picker-watch.js.)
  let stop = () => {};
  const asked = () => {
    stop();
    stop = watchPickers([file], () => {
      stop();
      if (el.isConnected) say(photos.length ? "사진 고르는 창이 열리지 않았어요. 아래의 사진에서 고르거나 크롬에서 열어 주세요." : "사진 고르는 창이 열리지 않았어요. Claude 앱이라면 크롬에서 열어 주세요.");
    });
  };
  file.addEventListener("cancel", () => setTimeout(() => stop(), 0));
  file.addEventListener("change", () => {
    const f = file.files?.[0];
    file.value = "";
    stop();
    if (f) void take(f);
  });
  async function take(source) {
    const got = await photoCanvas(source);
    if (!got) return void say("이 사진은 읽을 수 없어요");
    photo = got;
    cut = cutStart({ w: photo.width, h: photo.height });
    draw();
  }
  const pick = (words) => h("label", { class: "btn small quiet", id: "face-pick", for: "face-file", role: "button", onpointerdown: asked }, icon("photo"), words);
  const wear = (img) => {
    now = img;
    photo = null;
    onWear(img);
    draw();
  };

  // ---- the photo under its circle ----
  const hole = h("span", { class: "face-hole", "aria-hidden": "true" });
  // Lines that tell the middle and the thirds (the owner, 25 December: "그리드… 가운데랑 뭐 그런 거 알려 주는 느낌"); with a hand resting on
  // the photo they go ("손을 거기다 갖다 대고 약간 누르면서 있으면 그 그리드가 좀 사라지게"), and come back as it lifts.
  const grid = h("span", { class: "face-grid", id: "face-grid", "aria-hidden": "true" });
  let resting = 0;
  const rest = (on) => {
    clearTimeout(resting);
    if (on) resting = setTimeout(() => view.classList.add("bare"), REST_MS);
    else view.classList.remove("bare");
  };
  const view = h("div", { class: "face-view", id: "face-view", role: "group", "aria-label": "사진을 밀고 벌려서 동그라미에 맞춰요" });
  const zoom = h("input", { type: "range", id: "face-zoom", min: "0", max: "100", step: "1", "aria-label": "사진 크기",
    oninput: () => { cut = clampCut(size(), { ...cut, k: Math.pow(MOST, Number(zoom.value) / 100) }); place(); } });
  const sample = h("div", { class: "face-sample", role: "img", "aria-label": "친구에게 보이는 모습" });
  const size = () => ({ w: photo.width, h: photo.height });
  const scale = (k = cut.k) => (view.clientWidth * HOLE * k) / Math.min(photo.width, photo.height);
  let sampling = 0;
  function place() {
    if (!photo) return;
    const s = scale();
    const half = view.clientWidth / 2;
    Object.assign(photo.style, { width: photo.width * s + "px", height: photo.height * s + "px", left: half - cut.x * s + "px", top: half - cut.y * s + "px" });
    zoom.value = String(Math.round((Math.log(cut.k) / Math.log(MOST)) * 100));
    // As friends will see it, large and small.
    clearTimeout(sampling);
    sampling = setTimeout(() => {
      if (!photo) return;
      const mine = { ...me(), face: pieceOf(photo, cut) };
      sample.replaceChildren(faceOf(mine, "large", { letters: 2 }), faceOf(mine));
    }, 60);
  }
  const at = new Map();
  /** Where the fingers are, from the view's middle, and how far apart. */
  const held = () => {
    const r = view.getBoundingClientRect();
    const all = [...at.values()].slice(0, 2);
    const x = all.reduce((a, p) => a + p[0], 0) / all.length - r.left - r.width / 2;
    const y = all.reduce((a, p) => a + p[1], 0) / all.length - r.top - r.height / 2;
    return { x, y, d: all.length > 1 ? Math.hypot(all[0][0] - all[1][0], all[0][1] - all[1][1]) : 0 };
  };
  /** What lay under `from` lies under `to`, `by` times as large. */
  const drag = (from, to, by) => {
    const s = scale();
    const on = { x: cut.x + from.x / s, y: cut.y + from.y / s };
    const k = clampCut(size(), { ...cut, k: cut.k * by }).k;
    const s2 = scale(k);
    cut = clampCut(size(), { x: on.x - to.x / s2, y: on.y - to.y / s2, k });
    place();
  };
  view.addEventListener("pointerdown", (e) => {
    if (!photo) return;
    e.preventDefault();
    view.setPointerCapture?.(e.pointerId);
    if (!at.size) rest(true);
    at.set(e.pointerId, [e.clientX, e.clientY]);
  });
  view.addEventListener("pointermove", (e) => {
    if (!at.has(e.pointerId)) return;
    const from = held();
    at.set(e.pointerId, [e.clientX, e.clientY]);
    const to = held();
    drag(from, to, from.d > 0 && to.d > 0 ? to.d / from.d : 1);
  });
  for (const type of ["pointerup", "pointercancel"]) view.addEventListener(type, (e) => {
    at.delete(e.pointerId);
    if (!at.size) rest(false);
  });
  view.addEventListener("wheel", (e) => {
    if (!photo) return;
    e.preventDefault();
    const r = view.getBoundingClientRect();
    const on = { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
    drag(on, on, Math.exp(-e.deltaY * 0.0016));
  }, { passive: false });
  new ResizeObserver(place).observe(view);

  function draw() {
    const mine = { ...me(), face: now };
    if (photo) {
      hole.style.setProperty("--c", faceOf(mine).style.getPropertyValue("--c"));
      mount(view, photo, grid, hole);
      mount(el, file, view, h("div", { class: "face-size" }, zoom),
        // Always in sight at the foot: how friends will see it, and what is done with it.
        h("div", { class: "face-acts foot" }, sample,
          h("button", { class: "btn small quiet", id: "face-cancel", type: "button", text: "그만", onclick: () => { photo = null; draw(); } }),
          h("button", { class: "btn small", id: "face-wear", type: "button", text: "이대로", onclick: () => {
            const img = pieceOf(photo, cut);
            if (img) wear(img);
            else say("이 사진은 넣을 수 없어요");
          } })));
      place();
      return;
    }
    const kept = photos.slice(0, 12);
    mount(el, file,
      !bare && h("div", { class: "face-now" }, faceOf(mine, "large", { letters: 2 }), h("div", {}, h("b", { text: mine.name || "나" }), h("p", { class: "help", text: "사진이나 이름이 가운데, 내 색이 테두리예요. 내 모든 방에서 이 얼굴이에요." }))),
      h("div", { class: "face-acts" }, now && h("button", { class: "btn small quiet", id: "face-plain", type: "button", text: "이름으로", onclick: () => wear(null) }), pick(now ? "사진 바꾸기" : "사진 고르기")),
      kept.length > 0 && h("div", { class: "face-kept" }, h("p", { class: "help", text: "내 방의 사진에서" }),
        h("div", { class: "face-photos", id: "face-photos" }, kept.map((url, i) => h("button", { class: "face-photo", type: "button", "aria-label": `방의 사진 ${i + 1}`, style: { backgroundImage: `url("${url}")` }, onclick: () => void take(url) })))));
  }
  draw();
  return { el, redraw: () => { if (!photo) draw(); } };
}
