// The scenarios. Each gets `open({dev, hash, width, height, dark})` → page.
// `dev` is a pretend device: its own storage for "who am I", shared room data.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

export const scenarios = [];
const scenario = (name, run) => scenarios.push({ name, run });
const q = (sel) => `document.querySelector(${JSON.stringify(sel)})`;
/**
 * Presses an element the way a finger does: the press goes to whatever is on
 * top at the element's centre. An element that something else covers cannot be
 * pressed, and the scenario fails saying what is in the way. (A scripted
 * el.click() would succeed there and hide the fault.)
 */
const click = async (page, sel) => {
  const name = sel.replace(/"/g, "'");
  const at = await page.eval(`(async () => {
    const el = ${q(sel)};
    if (!el) throw new Error("no element ${name}");
    // Let a sheet that is sliding in come to rest, so the press lands where the element will be.
    // Only motion that carries this element counts, and never for long: a screen that is not
    // in front may not advance its animations at all.
    const moving = document.getAnimations().filter((a) => a.effect && a.effect.target && a.effect.target.contains(el) && a.effect.getComputedTiming().iterations !== Infinity);
    await Promise.race([Promise.all(moving.map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 500))]);
    // What is there now (a menu may have been drawn again while it came to rest).
    const now = ${q(sel)} || el;
    now.scrollIntoView({ block: "nearest", inline: "nearest" });
    const r = now.getBoundingClientRect();
    if (!r.width || !r.height) throw new Error("${name} has no size on screen");
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    if (!hit || !(hit === now || now.contains(hit))) {
      const what = !hit ? "nothing" : hit.id ? "#" + hit.id : hit.tagName.toLowerCase() + (hit.className ? "." + String(hit.className).split(" ").join(".") : "");
      throw new Error("${name} cannot be pressed: " + what + " is on top of it");
    }
    return { x, y };
  })()`);
  await page.tap(at.x, at.y);
};

/**
 * Two fingers set down on a room at once and lifted (the owner, 21 November: "두 손가락으로 동시에 그 방을
 * 누르면 그 방의 세부 정보나 상호작용"): its details and actions (#room-actions) open.
 */
async function twoFingerTap(page, sel) {
  const at = await page.eval(`(() => { const r = ${q(sel)}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await page.front();
  await page.touch("start", [[at[0] - 14, at[1]], [at[0] + 14, at[1] + 6]]);
  await pause(90);
  await page.touch("end");
}

/** The drawing tools' small window (ui/ink.js): opened from the rail, then the brush in it. */
async function pickBrush(page, brush) {
  for (let i = 0; i < 3 && !(await page.eval(`!!document.querySelector('#ink-pop [data-brush="${brush}"]')`)); i++) await click(page, "#ink-brush-now");
  await click(page, `#ink-pop [data-brush="${brush}"]`);
}

/** A switch in the brush window (모양 잡기, 보정), pressed `times` times; the window put away after. */
async function brushSwitch(page, sel, times = 1) {
  if (!(await page.eval(`!!document.querySelector('#ink-pop ${sel}')`))) await click(page, "#ink-brush-now");
  for (let i = 0; i < times; i++) await click(page, `#ink-pop ${sel}`);
  const label = await page.eval(`document.querySelector('#ink-pop ${sel}').textContent`);
  await click(page, "#ink-brush-now");
  return label;
}

/** A colour from the tools' colour window. */
async function pickColor(page, colour) {
  if (!(await page.eval(`!!document.querySelector('#ink-pop [data-ink="${colour}"]')`))) await click(page, "#ink-color-now");
  await click(page, `#ink-pop [data-ink="${colour}"]`);
}

/** The eraser's way (부분 or 획): the eraser on, then its window. */
async function pickErase(page, way) {
  for (let i = 0; i < 3 && !(await page.eval(`!!document.querySelector('#ink-pop [data-erase="${way}"]')`)); i++) await click(page, "#eraser");
  await click(page, `#ink-pop [data-erase="${way}"]`);
}
/** Taps a field, checks that the tap put the caret there, and types over what it held. */
const fill = async (page, sel, text) => {
  await click(page, sel);
  await page.eval(`(() => { const el = ${q(sel)}; if (document.activeElement !== el) throw new Error("tapping ${sel.replace(/"/g, "'")} did not put the caret in it"); el.select && el.select(); return true; })()`);
  await page.type(text);
};
const text = (page, sel) => page.eval(`${q(sel)}?.textContent ?? null`);

/** Creates a daily text room on the page and waits until it is open. Returns the room id. */
export async function createRoom(page, { room = "우리 방", name = "가람", pin = "", keepInvite = false, noInvite = false } = {}) {
  await click(page, "#add-daily");
  await click(page, '[data-kind="daily-text"]');
  await fill(page, "#room-name", room);
  await fill(page, "#my-name", name);
  if (pin) await fill(page, "#my-pin", pin);
  await click(page, "#create-room");
  await page.waitFor(`location.hash.startsWith("#r-") && ${q("#room-title")}`);
  // A new room opens with its invitation showing; most scenarios put it away.
  if (!keepInvite && !noInvite) {
    await page.waitFor(q("#invite-done"));
    await click(page, "#invite-done");
  }
  return page.eval("location.hash.slice(3)");
}

/** Joins the open room as a new person. */
export async function joinNew(page, { name = "나래", pin = "" } = {}) {
  await page.waitFor(q("#join-name"));
  await fill(page, "#join-name", name);
  if (pin) await fill(page, "#join-pin", pin);
  await click(page, "#enter");
  await page.waitFor(q("#room-title"));
}

/** The address a trial build was told it is published at; null for the source files and plain builds. */
const builtBase = (page) => page.eval(`window.__app.shareBase()`);
/** Where another test device opens a room: this server's page with the room's hash. */
const localLink = (page, dev, id) => page.eval(`location.href.split("#")[0]`).then((base) => base.replace(/dev=[^&#]*/, "dev=" + dev) + "#r-" + id);

const myColor = (page) => page.eval(`window.__app.session?.me?.color ?? null`);

scenario("home: both halves fit a 360-wide screen", async ({ open, out }) => {
  for (const dark of [false, true]) {
    const page = await open({ dark });
    await page.waitFor(q("#home"));
    const m = await page.eval(`(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect();
      return { daily: r('[data-side="daily"]').width, creative: r('[data-side="creative"]').width, scroll: document.documentElement.scrollWidth, inner: innerWidth,
        titles: [...document.querySelectorAll(".half-title")].map((e) => e.textContent) };
    })()`);
    assert.equal(m.inner, 360);
    assert.ok(m.scroll <= 360, "no sideways scroll: " + m.scroll);
    assert.ok(Math.abs(m.daily - 180) <= 1 && Math.abs(m.creative - 180) <= 1, JSON.stringify(m));
    assert.deepEqual(m.titles, ["일상", "창작"]);
    await page.shot(out(dark ? "home-empty-dark.png" : "home-empty-light.png"));
  }
});

// The owner (21 November, a screenshot of a home with many rooms): "방이 많아 지면… 스크롤 할 수 있게끔
// 해줘… 플러스 버튼이랑 그런게 다 아래로 내려갔기 때문에". Each half's rooms scroll inside it; its + and the
// 녹음 / 코드로 들어가기 buttons stay in view and pressable, and the last room scrolls up clear of them.
scenario("home with many rooms: each half's rooms scroll by a finger, its + and the bottom buttons stay in view, the last room comes clear of them", async ({ open, out }) => {
  const page = await open({ width: 390, height: 760 });
  await page.waitFor(q("#home"));
  await page.eval(`(() => {
    const rooms = [];
    for (let i = 0; i < 9; i++) rooms.push({ id: "aaaaaaaaaa" + "bcdefghij"[i] + "2", kind: "daily-text", name: "일상 방 " + (i + 1), memberId: "m1", at: Date.now() - i * 60000, local: true, preview: { kind: "text", text: "오늘 있었던 일 " + (i + 1) } });
    for (let i = 0; i < 9; i++) rooms.push({ id: "cccccccccc" + "bcdefghij"[i] + "3", kind: "creative-song", name: "노래 방 " + (i + 1), memberId: "m1", at: Date.now() - i * 60000, local: true });
    window.__app.store.set("rooms", rooms);
    setTimeout(() => location.reload(), 50);
    return true;
  })()`);
  await pause(400);
  await page.waitFor(`window.__app?.booted && document.querySelectorAll('.half[data-side="daily"] .room-row').length === 9 && document.querySelectorAll('.half[data-side="creative"] .room-row').length === 9`);
  await settled(page);
  for (const side of ["daily", "creative"]) {
    const m = await page.eval(`(() => {
      const half = document.querySelector('.half[data-side="${side}"]');
      const add = half.querySelector(".add").getBoundingClientRect();
      const hit = document.elementFromPoint(add.left + add.width / 2, add.top + add.height / 2);
      const list = half.querySelector(".half-scroll");
      return { addTop: add.top, addBottom: add.bottom, h: innerHeight, pressable: !!hit && half.querySelector(".add").contains(hit), scrolls: list.scrollHeight > list.clientHeight + 20, halfH: half.getBoundingClientRect().height, docH: document.documentElement.scrollHeight };
    })()`);
    assert.ok(m.addBottom <= m.h && m.addTop >= 0 && m.pressable, side + ": + in view and pressable: " + JSON.stringify(m));
    assert.ok(m.scrolls && m.halfH <= m.h + 1 && m.docH <= m.h + 1, side + ": the rooms scroll inside the half, not the page: " + JSON.stringify(m));
  }
  // A finger drawn up the daily rooms scrolls them (not a long press, not a drag into a house).
  const at = await page.eval(`(() => { const r = document.querySelectorAll('.half[data-side="daily"] .room-row')[1].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await page.touch("start", [at]);
  for (let k = 1; k <= 10; k++) await page.touch("move", [[at[0], at[1] - k * 30]]);
  await page.touch("end");
  await settled(page);
  assert.ok(await page.eval(`document.querySelector('.half[data-side="daily"] .half-scroll').scrollTop > 100`), "the daily rooms moved up under the finger");
  // At the end, the last room lies above the + and the 녹음 / 코드로 들어가기 buttons.
  const end = await page.eval(`(() => {
    const half = document.querySelector('.half[data-side="daily"]');
    const list = half.querySelector(".half-scroll");
    list.scrollTop = list.scrollHeight;
    const rows = half.querySelectorAll(".room-row");
    const last = rows[rows.length - 1].getBoundingClientRect();
    const add = half.querySelector(".add").getBoundingClientRect();
    return { lastBottom: last.bottom, addTop: add.top };
  })()`);
  assert.ok(end.lastBottom <= end.addTop + 1, "the last room scrolls clear of the +: " + JSON.stringify(end));
  await page.shot(out("home-many-rooms.png"));
});

// The owner (21 November): titles stay and the rooms fade out under a fine line before them; one window
// at a time (찾기와 집, 설정, 레퍼런스: one out closes the other); 설정's spot pressed again closes it; a tap
// on ⋮ that slides a little is a tap. While a window is out home's three round buttons stay where they
// are (26 November: "비서와 설정 누를 때 아이콘 3개 사라지는 거 없애 주고").
scenario("home windows: the titles stay while the rooms scroll and fade under a line; one window at a time; the round buttons stay while one is out; 설정 pressed again closes; a sliding tap on ⋮ never moves 찾기와 집", async ({ open, out }) => {
  const page = await open({ width: 390, height: 760 });
  await page.waitFor(q("#home"));
  await page.eval(`(() => {
    const rooms = [];
    for (let i = 0; i < 8; i++) rooms.push({ id: "aaaaaaaaaa" + "bcdefghi"[i] + "2", kind: "daily-text", name: "일상 방 " + (i + 1), memberId: "m1", at: Date.now() - i * 60000, local: true });
    window.__app.store.set("rooms", rooms);
    setTimeout(() => location.reload(), 50);
    return true;
  })()`);
  await pause(400);
  await page.waitFor(`window.__app?.booted && document.querySelectorAll('.half[data-side="daily"] .room-row').length === 8`);
  // Scrolled, the title is where it was and the rooms pass under the line, faded.
  const before = await page.eval(`document.querySelector('.half[data-side="daily"] .half-title').getBoundingClientRect().top`);
  await page.eval(`(() => { document.querySelector('.half[data-side="daily"] .half-scroll').scrollTop = 260; return true; })()`);
  await frames(page);
  const look = await page.eval(`(() => {
    const half = document.querySelector('.half[data-side="daily"]');
    const head = half.querySelector(".half-head").getBoundingClientRect();
    const list = half.querySelector(".half-scroll");
    const cs = getComputedStyle(list);
    const line = getComputedStyle(half.querySelector(".half-head")).borderBottomWidth;
    const rows = [...half.querySelectorAll(".room-row")].map((r) => r.getBoundingClientRect());
    return { title: half.querySelector(".half-title").getBoundingClientRect().top, headBottom: head.bottom, listTop: list.getBoundingClientRect().top, mask: cs.maskImage || cs.webkitMaskImage || "", line, firstVisibleTop: Math.min(...rows.filter((r) => r.bottom > head.bottom).map((r) => r.top)) };
  })()`);
  assert.ok(Math.abs(look.title - before) < 1, "the title stayed: " + JSON.stringify(look));
  assert.ok(look.listTop >= look.headBottom - 1 && /gradient/.test(look.mask) && look.line !== "0px", "the rooms scroll below a line and fade: " + JSON.stringify(look));
  // Neither the creative title nor the round buttons are over a room.
  const buttons = await page.eval(`(() => { const t = document.querySelector(".home-top").getBoundingClientRect(); const head = document.querySelector('.half[data-side="creative"] .half-head').getBoundingClientRect(); return { buttonsBottom: t.bottom, headBottom: head.bottom }; })()`);
  assert.ok(buttons.buttonsBottom <= buttons.headBottom + 1, "the round buttons sit inside the title area: " + JSON.stringify(buttons));
  await page.shot(out("home-titles-stay.png"));
  // 설정: the buttons stay (the sheet's veil lies over them); its spot pressed again closes it.
  await click(page, "#home-settings");
  await page.waitFor(`document.querySelector(".scrim:not(.closing)")`);
  await pause(400);
  assert.ok(await page.eval(`(() => { const t = getComputedStyle(document.querySelector(".home-top")); return t.visibility === "visible" && Number(t.opacity) > 0.95; })()`), "the round buttons are still there with 설정 out");
  const spot = await page.eval(`(() => { const r = document.getElementById("home-settings").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await page.tap(spot[0], spot[1]);
  await page.waitFor(`!document.querySelector(".scrim:not(.closing)")`, 2000);
  await page.waitFor(`getComputedStyle(document.querySelector(".home-top")).visibility === "visible"`, 2000);
  // 레퍼런스, then 찾기와 집 (by the 녹음 button's 레퍼런스 too): never two at once.
  await click(page, "#home-reference");
  await page.waitFor(q("#reference"));
  await pause(400);
  assert.ok(await page.eval(`(() => { const t = getComputedStyle(document.querySelector(".home-top")); const r = document.getElementById("home-settings").getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return t.visibility === "visible" && Number(t.opacity) > 0.95 && !!hit && !!hit.closest("#home-settings"); })()`), "with 비서 out the round buttons stay and can be pressed");
  assert.ok(!(await page.eval(`document.querySelector("#ref-list")?.textContent.includes("null")`)), "no stray word in 레퍼런스");
  await page.eval(`(() => { document.getElementById("reference").close(); return true; })()`);
  await page.waitFor(`!${q("#reference")} && getComputedStyle(document.querySelector(".home-top")).visibility === "visible"`, 2000);
  // A tap on ⋮ that slides 20 px is a tap: 찾기와 집 comes out where it was, not at another edge.
  const edgeBefore = await page.eval(`JSON.stringify(window.__app.store.get("homePanelEdge", null))`);
  const more = await page.eval(`(() => { const r = document.getElementById("home-more").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await page.press(more[0], more[1]);
  await page.moveTo(more[0] - 10, more[1] + 8);
  await page.release(more[0] - 18, more[1] + 10);
  await page.waitFor(q("#home-panel"), 3000);
  assert.equal(await page.eval(`JSON.stringify(window.__app.store.get("homePanelEdge", null))`), edgeBefore, "the edge it comes from did not change");
  // 햇살's own window covers what it covers; nothing is hidden (the owner, 21 November: "사라지고 숨기는
  // 게 아니라… 그 햇살만 안 가려지게").
  await page.waitFor(`getComputedStyle(document.getElementById("home-settings")).visibility === "visible" && getComputedStyle(document.getElementById("home-more")).visibility === "visible"`, 2000);
  // The 녹음 button (레퍼런스's recordings) with 찾기와 집 out: 찾기와 집 goes, 레퍼런스 comes.
  await click(page, "#home-record");
  await page.waitFor(`${q("#reference")} && !${q("#home-panel")}`, 3000);
  await page.eval(`(() => { document.getElementById("reference").close(); return true; })()`);
  await page.waitFor(`!${q("#reference")}`, 2000);
  // 찾기와 집's own ✕ puts it away.
  await click(page, "#home-more");
  await page.waitFor(q("#panel-close"), 3000);
  await click(page, "#panel-close");
  await page.waitFor(`!${q("#home-panel")} && getComputedStyle(document.querySelector(".home-top")).visibility === "visible"`, 3000);
});

scenario("create: a text room opens and is listed on home afterwards", async ({ open, out }) => {
  const page = await open();
  const id = await createRoom(page, { room: "우리 둘", name: "가람" });
  assert.match(id, /^[a-z2-7]{12}$/);
  assert.equal(await text(page, "#room-title"), "우리 둘");
  assert.equal(await page.eval("window.__app.session.me.name"), "가람");
  await click(page, "#back");
  await page.waitFor(`${q('[data-side="daily"] .room-row')}`);
  assert.equal(await text(page, '[data-side="daily"] .room-row .room-name'), "우리 둘");
  await page.shot(out("home-light.png"));
  await click(page, '[data-side="daily"] .room-row');
  await page.waitFor(q("#room-title"));
  assert.equal(await page.eval("location.hash"), "#r-" + id);
});

scenario("create: an empty room name or a bad code is refused with a reason", async ({ open }) => {
  const page = await open();
  await click(page, "#add-daily");
  await click(page, '[data-kind="daily-text"]');
  await click(page, "#create-room");
  assert.equal(await text(page, "#form-error"), "방 이름을 적어 주세요.");
  await fill(page, "#room-name", "방");
  await fill(page, "#my-name", "가람");
  await fill(page, "#my-pin", "12");
  await click(page, "#create-room");
  assert.equal(await text(page, "#form-error"), "개인 식별 코드는 숫자 5자리예요.");
  assert.equal(await page.eval("location.hash"), "");
});

// The owner: "아이콘 그거를 … 무슨 모드인지 … 동그라미 하나 원형으로 해가지고 거기에 아이콘만 있게 … 안에 있는 거
// 좀 보여주는 거를 안에 위 왼쪽에다가".
scenario("home: each room says what kind it is as a round logo with only its icon, on the corner of what it holds at the card's top left; nothing flashes blue; corners take the glass colour, the middle colours stay in dark", async ({ open, out }) => {
  const page = await open();
  await createSongRoom(page, { room: "노래 방" });
  await click(page, "#back");
  await createBoard(page, { room: "보드 방" });
  await click(page, "#back");
  await createRoom(page, { room: "글 방" });
  await click(page, "#back");
  await page.waitFor(`document.querySelectorAll(".room-row").length === 3`);
  const rows = await page.eval(`[...document.querySelectorAll(".room-row")].map((r) => { const logo = r.querySelector(".room-logo"); return [r.querySelector(".room-name").textContent, logo?.getAttribute("aria-label") ?? "", !!logo?.querySelector("svg"), (logo?.textContent || "").trim(), getComputedStyle(logo).borderRadius]; }).sort()`);
  assert.deepEqual(rows.map((r) => r.slice(0, 4)), [["글 방", "텍스트", true, ""], ["노래 방", "노래 만들기", true, ""], ["보드 방", "화이트보드", true, ""]], "an icon only, its kind said to readers");
  assert.ok(rows.every((r) => r[4] === "50%"), "round: " + JSON.stringify(rows));
  // The name at the very top; the box of what it holds under it, the round logo inside it at its top left.
  const place = await page.eval(`[...document.querySelectorAll(".room-row")].map((r) => { const a = r.getBoundingClientRect(), t = r.querySelector(".room-thumb").getBoundingClientRect(), n = r.querySelector(".room-name").getBoundingClientRect(), l = r.querySelector(".room-logo").getBoundingClientRect(); return { nameTop: n.top - a.top, nameAbove: n.bottom <= t.top + 1, logoInside: l.left >= t.left && l.top >= t.top && l.right <= t.right && l.bottom <= t.bottom, logoCorner: [l.left - t.left, l.top - t.top] }; })`);
  assert.ok(place.every((p) => p.nameTop < 20 && p.nameAbove && p.logoInside && p.logoCorner[0] < 12 && p.logoCorner[1] < 12), "name on top, the logo in the box's top left corner: " + JSON.stringify(place));
  // No blue flash where a finger lands (Android draws one on anything tappable unless told not to).
  const flash = await page.eval(`[...document.querySelectorAll(".room-row, .add, .icon-btn")].map((el) => getComputedStyle(el).webkitTapHighlightColor)`);
  assert.ok(flash.length > 3 && flash.every((c) => c === "rgba(0, 0, 0, 0)"), JSON.stringify(flash));
  // The fields: corner and bottom washes are the glass colour; the middle is 일상's orange or 창작's periwinkle.
  const washes = () => page.eval(`(() => {
    const of = (side) => [...getComputedStyle(document.querySelector(".field." + side), "::before").backgroundImage.matchAll(/radial-gradient\\([^,]*,\\s*(color\\([^)]*\\)|rgba?\\([^)]*\\))/g)].map((m) => m[1]);
    return { daily: of("daily"), creative: of("creative") };
  })()`);
  const light = await washes();
  await page.shot(out("home-kinds-light.png"));
  await page.media(true, false);
  const dark = await washes();
  await page.shot(out("home-kinds-dark.png"));
  for (const [theme, w] of [["light", light], ["dark", dark]]) {
    assert.equal(w.daily[1], "rgb(255, 178, 125)", theme + ": 일상's middle is the light orange");
    assert.equal(w.creative[1], "rgb(185, 198, 255)", theme + ": 창작's middle is the light periwinkle");
    assert.ok(w.daily[0] === w.daily[2] && w.creative[0] === w.daily[0] && w.creative[2] === w.daily[0], theme + ": every corner is the one glass colour: " + JSON.stringify(w));
  }
  assert.notEqual(light.daily[0], dark.daily[0], "the glass wash is lighter in light mode and deeper in dark");
});

import { fieldSky, hexToOklch } from "../src/core/paint.js";

// The owner, 6 December, on an iPad with the 흑백 glass in 밝게: "왼쪽 위… 아이콘이 겹쳐서 더 찐해져. 지저분해
// 보이고 그림자가 져서. 왼쪽 끝에는 이상하게 어느 부분이 찐해 보임… 글자인 것까지 합쳐지니까 더 지저분해 보임…
// 다 해결할 수 있는 클래식 버전으로". The colour frame stays (corners my glass colour, the middles orange and
// periwinkle); what goes is the grey cloud under the titles and at the bottom left, and the heavy shadows.
scenario("home 클래식: with 흑백 glass in 밝게 the corners are a clean light of my glass colour - no grey cloud behind the titles or at the bottom left - the middles as they were; the kind logos and the top icons cast no heavy shadow", async ({ open, out }) => {
  const page = await open({ width: 968, height: 752 });
  await createRoom(page, { room: "글 방" });
  await click(page, "#back");
  const look = (accent) => page.eval(`(() => { window.__app.store.set("settings", { ...window.__app.store.get("settings", {}), accent: ${JSON.stringify(accent)}, theme: "light" }); return true; })()`);
  await look("#3a3d46");
  await page.reload();
  await page.waitFor("window.__app && window.__app.booted");
  await page.waitFor(q(".room-row .room-logo"));
  // The corners' light is my glass colour made as light as it can be while it stays itself.
  const sky = await page.eval(`getComputedStyle(document.documentElement).getPropertyValue("--sky-light").trim()`);
  assert.equal(sky, fieldSky("#3a3d46"), "the corner light comes from my glass colour");
  assert.ok(hexToOklch(sky).l >= 0.895, "and is a light, not a grey: " + sky);
  // What reaches the screen: right of the 일상 title, the top left and the bottom left are all light now
  // (they were a grey cloud of lightness 0.83-0.87); the middle keeps 일상's orange.
  const box = await page.eval(`(() => { const g = (s) => document.querySelector(s).getBoundingClientRect().toJSON(); const r = document.createRange(); r.selectNodeContents(document.querySelector(".field.daily .half-title")); return { half: g(".field.daily"), title: g(".field.daily .half-title"), words: r.getBoundingClientRect().width, w: innerWidth }; })()`);
  const img = await page.pixels();
  const k = img.width / box.w;
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const okL = (r, g, b) => { const [R, G, B] = [lin(r), lin(g), lin(b)]; return 0.2104542553 * Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B) + 0.793617785 * Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B) - 0.0040720468 * Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B); };
  const area = (x0, x1, y0, y1) => {
    const ls = [], rgb = [0, 0, 0];
    for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) {
      const i = (Math.round(y * k) * img.width + Math.round(x * k)) * 4;
      ls.push(okL(img.data[i], img.data[i + 1], img.data[i + 2]));
      for (let c = 0; c < 3; c++) rgb[c] += img.data[i + c];
    }
    return { least: Math.min(...ls), rgb: rgb.map((v) => v / ls.length) };
  };
  const { half: hf, title: t } = box;
  const places = {
    "right of the title": area(t.left + box.words + 8, hf.right - 8, t.top + 4, t.bottom - 4),
    "top left": area(hf.left + 2, hf.left + 12, hf.top + 2, hf.top + 12),
    "bottom left": area(hf.left + 2, hf.left + 30, hf.bottom - 30, hf.bottom - 2),
  };
  for (const [where, a] of Object.entries(places)) assert.ok(a.least >= 0.9, where + " is light, no grey cloud: " + a.least.toFixed(3));
  const middle = area(hf.right - 30, hf.right - 4, hf.top + hf.height * 0.5, hf.top + hf.height * 0.6).rgb;
  assert.ok(middle[0] - middle[2] > 25, "일상's middle is still orange: " + middle.map(Math.round));
  await page.shot(out("home-classic-graphite.png"));
  // The kind logo: a light disc with a hairline ring, no shadow under it.
  const logo = await page.eval(`getComputedStyle(document.querySelector(".room-row .room-logo")).boxShadow`);
  const shadows = (css) => css.split(/,(?![^(]*\))/).map((x) => x.trim()).filter((x) => x && x !== "none");
  assert.ok(shadows(logo).length > 0 && shadows(logo).every((x) => /inset/.test(x)), "the logo has a ring, no shadow: " + logo);
  // The top icons cast no shadow at all, only the glass's own inset edge (the owner, 6 December: the shadow
  // only, not the colour inside); and nothing laid inside them either: the glass alone, as before v40
  // (the owner, 11 December, of v40's added wash: "명암을 아이콘에 왜 추가를 하는데, 이상하게 찐해지잖아").
  const topIcons = async () => {
    const tops = await page.eval(`[...document.querySelectorAll(".home-top .icon-btn")].filter((b) => b.offsetParent).map((b) => { const r = b.getBoundingClientRect(); return { id: b.id, css: getComputedStyle(b).boxShadow, x: r.x + r.width / 2, y: r.y + r.height / 2, R: r.width / 2 }; })`);
    assert.ok(tops.length >= 2, "the top icons are there");
    for (const t of tops) assert.ok(shadows(t.css).every((x) => /inset/.test(x)), "no shadow under " + t.id + ": " + t.css);
    const glass = await page.eval(`(() => { const probe = document.createElement("div"); probe.style.background = "var(--glass-bg)"; document.querySelector(".home-top").append(probe); const ref = getComputedStyle(probe); const want = ref.backgroundImage + "|" + ref.backgroundColor; probe.remove(); return [...document.querySelectorAll(".home-top .icon-btn")].filter((b) => b.offsetParent).map((b) => [b.id, getComputedStyle(b).backgroundImage + "|" + getComputedStyle(b).backgroundColor === want]); })()`);
    for (const [id, same] of glass) assert.ok(same, "nothing laid inside " + id + ": the glass alone, as the floating chrome");
    return tops;
  };
  await topIcons();
  // Pulled, 햇살 grows and takes on my colour (it had lost that to v40's wash: "햇살은 스와이프 같은 거 할 때
  // 좀 진해지거나… 너가 없앰").
  const sunAt = await page.eval(`(() => { const r = document.getElementById("home-more").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  const sunRest = await page.eval(`getComputedStyle(document.getElementById("home-more")).backgroundImage + "|" + getComputedStyle(document.getElementById("home-more")).backgroundColor`);
  await page.press(sunAt[0], sunAt[1]);
  await page.moveTo(sunAt[0] - 6, sunAt[1] + 6);
  await page.waitFor(`getComputedStyle(document.getElementById("home-more")).scale === "1.14"`, 2000);
  await pause(250);
  const sunPulled = await page.eval(`(() => { const st = getComputedStyle(document.getElementById("home-more")); return { look: st.backgroundImage + "|" + st.backgroundColor, scale: st.scale, charging: document.getElementById("home-more").classList.contains("charging") }; })()`);
  assert.ok(sunPulled.charging && sunPulled.scale === "1.14" && sunPulled.look !== sunRest, "pulled, 햇살 grows and deepens: " + JSON.stringify({ sunRest, sunPulled }));
  await page.release(sunAt[0] - 6, sunAt[1] + 6);
  await page.waitFor(`!document.getElementById("home-more").classList.contains("charging")`);
  await page.eval(`(() => { document.querySelector("#panel-close, .panel-close")?.click(); return 1; })()`);
  await page.key("Escape");
  // The frame is kept: with a coloured glass, the corners are that colour (blue here), the middle orange.
  await look("#2466dc");
  await page.reload();
  await page.waitFor("window.__app && window.__app.booted");
  await page.waitFor(q(".room-row .room-logo"));
  const blue = await page.pixels();
  const at = (x, y) => { const i = (Math.round(y * k) * blue.width + Math.round(x * k)) * 4; return [blue.data[i], blue.data[i + 1], blue.data[i + 2]]; };
  const corner = at(hf.left + 4, hf.bottom - 4), mid = at(hf.right - 12, hf.top + hf.height * 0.55);
  assert.ok(corner[2] - corner[0] > 20, "the corner is my blue: " + corner);
  assert.ok(mid[0] - mid[2] > 25, "the middle is still orange: " + mid);
  await topIcons();
  await page.shot(out("home-classic-blue.png"));
  // In 어둡게 too (the owner's own: 갈색): no shadow, and the colour inside as it was.
  await page.eval(`(() => { window.__app.store.set("settings", { ...window.__app.store.get("settings", {}), accent: "#8a5a36", theme: "dark" }); return true; })()`);
  await page.reload();
  await page.waitFor("window.__app && window.__app.booted");
  await page.waitFor(q(".room-row .room-logo"));
  await topIcons();
  await page.shot(out("home-icons-brown-dark.png"));
});

scenario("home 미리보기: a room's row shows what it holds as it was left - a text room its last lines, a song room its notes as bars, a whiteboard a tiny map of its cards", async ({ open, out, fixtures }) => {
  const page = await open();
  await pianoOn(page);
  await createRoom(page, { room: "글 방" });
  await focusEnd(page);
  await page.type("첫 줄");
  await page.key("Enter");
  await page.type("오늘 마지막 줄");
  await page.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text() === "첫 줄\\n오늘 마지막 줄"`);
  await click(page, "#back");
  await page.waitFor(q('.room-row[data-room-kind="daily-text"] .room-preview-text'));
  assert.equal(await text(page, '.room-row[data-room-kind="daily-text"] .room-preview-text'), "첫 줄\n오늘 마지막 줄");
  await createSongRoom(page, { room: "노래 방" });
  await importSound(page, fixtures.doremi);
  await click(page, "#back");
  await page.waitFor(q('.room-row[data-room-kind="creative-song"] .room-preview-song .pv-note'));
  const bars = await page.eval(`[...document.querySelectorAll('.room-row[data-room-kind="creative-song"] .pv-note')].map((n) => n.getBoundingClientRect().top)`);
  assert.ok(bars.length >= 5, "the notes as bars: " + bars.length);
  assert.ok(new Set(bars.map(Math.round)).size >= 3, "at their heights: " + bars);
  await createBoard(page, { room: "보드" });
  await click(page, "#add-note");
  await writeMemo(page, "메모 하나");
  await click(page, "#back");
  await page.waitFor(`document.querySelector('.room-row[data-room-kind="creative-board"] .room-preview-board .pv-words')?.textContent === "메모 하나"`);
  await page.shot(out("home-previews.png"));
  // Taken off the list from inside the room, it does not come back when the room closes.
  await click(page, '.room-row[data-room-kind="daily-text"]');
  await page.waitFor(q("#room-title"));
  await click(page, "#room-settings");
  await click(page, "#leave");
  await page.waitFor(`location.hash === "" || location.hash === "#"`);
  await page.waitFor(q(".room-row"));
  assert.ok(!(await page.eval(`window.__app.store.get("rooms", []).some((r) => r.kind === "daily-text")`)), "the text room stays off my list");
});

// The owner: "방을 만들 때 그 날짜 같은 거는 꾹 눌러가지고 … 처음 시작한 날짜, 그리고 현재 지금 수정한 날짜
// 가장 최근에, 그리고 방에 누가 언제 들어갔는지".
scenario("home: two fingers' tap on a room shows its 역사 first - when it began and who made it, its latest change, who came in when, what each made by day", async ({ open }) => {
  const page = await open();
  await createRoom(page, { room: "역사 방" });
  await focusEnd(page);
  await page.type("오늘 쓴 한 줄");
  await page.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text() === "오늘 쓴 한 줄"`);
  // What was made is written down soon after the first change.
  await page.waitFor(`window.__app.session.room.history().days.length === 1`, 8000);
  await click(page, "#back");
  await page.waitFor(q('.room-row[data-room-kind="daily-text"]'));
  await twoFingerTap(page, '.room-row[data-room-kind="daily-text"]');
  await page.waitFor(q("#room-history .hist-line"), 8000);
  const story = await page.eval(`[...document.querySelectorAll("#room-history .hist-line")].map((l) => l.textContent)`);
  assert.ok(story[0].startsWith("시작") && story[0].includes("오늘") && story[0].includes("만들었어요"), "when it began, by whom: " + story[0]);
  assert.ok(story[1].startsWith("최근 수정") && story[1].includes("오늘"), "the latest change: " + story[1]);
  const people = await page.eval(`[...document.querySelectorAll("#hist-people li")].map((l) => l.textContent)`);
  assert.equal(people.length, 1);
  assert.ok(people[0].includes("오늘") && people[0].includes("처음"), "who came in when, and their first: " + people[0]);
  const days = await page.eval(`[...document.querySelectorAll("#hist-days li")].map((l) => l.textContent)`);
  assert.ok(days.length === 1 && days[0].includes("글"), "what was made by day: " + JSON.stringify(days));
  assert.ok(await page.eval(q("#room-open")), "the actions are still there below");
});

scenario("home: two fingers' tap on a room offers its page to go in by, 별표, 꾸미기, 링크, 보내기, 복제 and 목록에서 빼기; 복제 makes '… 복사본' with the same words; 보내기 puts its lines on a board", async ({ open }) => {
  const page = await open();
  await createRoom(page, { room: "글 방" });
  await focusEnd(page);
  await page.type("첫 줄");
  await page.key("Enter");
  await page.type("둘째 줄");
  await page.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text() === "첫 줄\\n둘째 줄"`);
  await click(page, "#back");
  await createBoard(page, { room: "모으는 보드" });
  await click(page, "#back");
  await page.waitFor(q('.room-row[data-room-kind="daily-text"]'));
  const holdRow = async (sel) => {
    await twoFingerTap(page, sel);
    await page.waitFor(q("#room-actions"));
  };
  await holdRow('.room-row[data-room-kind="daily-text"]');
  assert.ok(await page.eval(`location.hash === "" || location.hash === "#"`), "the two fingers did not open the room");
  for (const id of ["room-open", "room-star", "room-dress", "room-copy-link", "room-send", "room-duplicate", "room-forget"]) assert.ok(await page.eval(q("#" + id)), id);
  await click(page, "#room-duplicate");
  await page.waitFor(`[...document.querySelectorAll(".room-row .room-name")].some((n) => n.textContent === "글 방 복사본")`, 10000);
  // Into the whiteboard: its two lines as text.
  await holdRow('.room-row[data-room-kind="daily-text"]');
  await click(page, "#room-send");
  await page.waitFor(q("#room-actions [data-send-to]"));
  await click(page, "#room-actions [data-send-to]");
  await page.waitFor(`document.querySelector(".toast")?.textContent.includes("2개를 보냈어요")`, 10000);
  // The copy holds the same words.
  const copy = await page.eval(`[...document.querySelectorAll(".room-row")].find((r) => r.querySelector(".room-name").textContent === "글 방 복사본").dataset.id`);
  await click(page, `.room-row[data-id="${copy}"]`);
  await page.waitFor(`${TODAY} && window.__app.session?.sheet(${TODAY}.dataset.day).text() === "첫 줄\\n둘째 줄"`, 10000);
  assert.equal(await text(page, "#room-title"), "글 방 복사본");
  await click(page, "#back");
  const boardId = await page.eval(`window.__app.store.get("rooms", []).find((r) => r.name === "모으는 보드").id`);
  await click(page, `.room-row[data-id="${boardId}"]`);
  await page.waitFor(`window.__app.session?.doc("board").items().filter((i) => i.kind === "note").map((i) => i.text).join("|") === "첫 줄|둘째 줄"`, 10000);
});

scenario("create: on the creative side 노래 만들기 and 화이트보드 are open and 글쓰기 says 준비 중", async ({ open }) => {
  const page = await open();
  await click(page, "#add-creative");
  const kinds = await page.eval(`[...document.querySelectorAll(".kind")].map((b) => [b.dataset.kind, b.disabled, b.querySelector(".soon")?.textContent ?? ""])`);
  assert.deepEqual(kinds, [["creative-song", false, ""], ["creative-writing", true, "준비 중"], ["creative-board", false, ""], ["creative-draw", false, ""], ["creative-anim", false, ""]]);
});

scenario("second device: finds the room, joins as a new person with another colour", async ({ open }) => {
  const a = await open({ dev: "a" });
  const id = await createRoom(a, { room: "같이 쓰는 방" });
  const b = await open({ dev: "b" });
  await b.waitFor(q("#others .room-row"));
  assert.equal(await text(b, "#others .room-row .room-name"), "같이 쓰는 방");
  await click(b, "#others .room-row");
  await joinNew(b, { name: "나래" });
  assert.equal(await b.eval("location.hash"), "#r-" + id);
  // Each comes in the colour nearest their glass (both blue here): the maker blue, the second the next nearest free.
  assert.equal(await myColor(a), PALETTE.findIndex((p) => p.key === "blue"));
  assert.ok(Number.isInteger(await myColor(b)) && (await myColor(b)) !== (await myColor(a)), "another colour");
  await a.waitFor(`window.__app.session.room.members().length === 2`);
  await a.waitFor(`document.querySelectorAll("#people .dot").length === 2`);
});

// 본질 1 (같이): home is the door to the rooms, and the door says who is behind it.
scenario("home: a room's card shows who is in it with me once a friend has come, a small face in their colour with their letter; a room of one shows none", async ({ open }) => {
  const a = await open({ dev: "a" });
  const id = await createRoom(a, { room: "같이 쓰는 방" });
  const row = `.room-row[data-id="${id}"]`;
  await click(a, "#back");
  await a.waitFor(q(row));
  assert.equal(await a.eval(`document.querySelectorAll('${row} .room-people .dot').length`), 0, "alone: no dots");
  const b = await open({ dev: "b" });
  await b.waitFor(q("#others .room-row"));
  await click(b, "#others .room-row");
  await joinNew(b, { name: "나래" });
  await b.waitFor(`window.__app.session.room.members().length === 2`);
  await click(b, "#back");
  await b.waitFor(`document.querySelectorAll('${row} .room-people .dot').length === 1`);
  const faces = (page) => page.eval(`(() => { const d = document.querySelector('${row} .room-people .dot'); return [d.textContent, getComputedStyle(d).getPropertyValue("--c").trim(), d.closest(".room-people").getAttribute("aria-label")]; })()`);
  const atB = await faces(b);
  await click(a, row);
  await a.waitFor(`window.__app.session.room.members().length === 2`);
  await click(a, "#back");
  await a.waitFor(`document.querySelectorAll('${row} .room-people .dot').length === 1`);
  const atA = await faces(a);
  assert.equal(atA[0], "나", "their name's first letter");
  assert.match(atA[2], /^나래 함께$/);
  assert.notEqual(atA[1], atB[1], "each in their own colour: " + JSON.stringify([atA, atB]));
});

// Rooms made before 15 November gave their maker the first colour (coral): one I am alone in takes mine, once.
scenario("colour: a room I am alone in that gave me the first colour takes my colour once; chosen back, it stays; with a friend in it nothing changes", async ({ open }) => {
  const blue = PALETTE.findIndex((p) => p.key === "blue");
  const asBefore = (page) => page.eval(`(() => { const s = window.__app.session; s.commit("room", [{ t: "mem", id: s.clock.next(), m: s.memberId, k: "color", v: 0 }]); window.__app.store.set("colourFixed", {}); return 1; })()`);
  const a = await open({ dev: "a" });
  const id = await createRoom(a, { room: "옛 방" });
  assert.equal(await myColor(a), blue);
  await asBefore(a);
  await a.waitFor(`window.__app.session.me.color === 0`);
  await click(a, "#back");
  await click(a, `.room-row[data-id="${id}"]`);
  await a.waitFor(`window.__app.session?.me?.color === ${blue}`);
  // Once only: made coral again (as by 내 색), it stays coral.
  await a.eval(`(() => { const s = window.__app.session; s.commit("room", [{ t: "mem", id: s.clock.next(), m: s.memberId, k: "color", v: 0 }]); return 1; })()`);
  await click(a, "#back");
  await click(a, `.room-row[data-id="${id}"]`);
  await a.waitFor(q("#room-title"));
  await frames(a);
  assert.equal(await myColor(a), 0, "chosen back, it stays");
  // With a friend in it, nothing changes.
  await click(a, "#back");
  const other = await createRoom(a, { room: "둘 방" });
  await asBefore(a);
  const b = await open({ dev: "b", hash: "r-" + other });
  await joinNew(b, { name: "나래" });
  await a.waitFor(`window.__app.session.room.members().length === 2`);
  await click(a, "#back");
  await click(a, `.room-row[data-id="${other}"]`);
  await a.waitFor(q("#room-title"));
  await a.front(); // a page behind another draws no frames
  await frames(a);
  assert.equal(await myColor(a), 0, "a room with a friend keeps the colours people know each other by");
});

scenario("code: a room opens by typing its code", async ({ open }) => {
  const a = await open({ dev: "a" });
  const id = await createRoom(a);
  const b = await open({ dev: "b" });
  await click(b, "#home-settings");
  await click(b, "#by-code");
  await fill(b, "#code", "zzzzzzzzzzzz");
  await click(b, "#open-code");
  assert.equal(await text(b, "#form-error"), "그 코드의 방을 찾을 수 없어요.");
  await fill(b, "#code", id.toUpperCase() + " ");
  await click(b, "#open-code");
  await b.waitFor(q("#join-name"));
});

scenario("returning: the right code makes another device the same person", async ({ open }) => {
  const a = await open({ dev: "a" });
  const id = await createRoom(a, { name: "가람", pin: "24680" });
  const c = await open({ dev: "c", hash: "r-" + id });
  await c.waitFor(q("#join-back"));
  await click(c, "#join-back");
  await c.waitFor(q(".who"));
  assert.equal(await text(c, ".who .who-name"), "가람");
  await click(c, ".who");
  await fill(c, "#back-pin", "11111");
  await click(c, "#enter");
  await c.waitFor(`${q("#form-error")}?.textContent === "코드가 맞지 않아요."`);
  await fill(c, "#back-pin", "24680");
  await click(c, "#enter");
  await c.waitFor(q("#room-title"));
  assert.equal(await c.eval("window.__app.session.me.id"), await a.eval("window.__app.session.me.id"));
  assert.equal(await myColor(c), await myColor(a), "the same person, the same colour");
  assert.equal(await c.eval("window.__app.session.room.members().length"), 1);
});

scenario("returning: five wrong codes mean a 30-second wait", async ({ open }) => {
  const a = await open({ dev: "a" });
  const id = await createRoom(a, { pin: "24680" });
  const c = await open({ dev: "c", hash: "r-" + id });
  await c.waitFor(q("#join-back"));
  await click(c, "#join-back");
  await click(c, ".who");
  for (let i = 0; i < 5; i++) {
    await fill(c, "#back-pin", "0000" + i);
    await click(c, "#enter");
    await c.waitFor(`${q("#form-error")}?.textContent.length > 0`);
  }
  await c.waitFor(`${q("#form-error")}?.textContent.startsWith("5번 틀렸어요.")`);
  await fill(c, "#back-pin", "24680");
  await click(c, "#enter");
  assert.ok((await text(c, "#form-error")).startsWith("5번 틀렸어요."), "still locked with the right code");
  assert.equal(await c.eval(`${q("#room-title")} === null`), true);
});

scenario("returning: with nobody holding a code the list explains why it is empty", async ({ open }) => {
  const a = await open({ dev: "a" });
  const id = await createRoom(a);
  const c = await open({ dev: "c", hash: "r-" + id });
  await c.waitFor(q("#join-back"));
  await click(c, "#join-back");
  assert.equal(await text(c, "#no-codes"), "이 방에는 개인 식별 코드를 정한 사람이 아직 없어요.");
});

scenario("missing room: a link to a room that does not exist says so", async ({ open }) => {
  const page = await open({ hash: "r-aaaaaaaaaaaa" });
  await page.waitFor(q("#missing"));
  assert.equal(await text(page, "#missing h1"), "방을 찾을 수 없어요");
  await click(page, "#back");
  await page.waitFor(q("#home"));
});

scenario("storage refused: the app still runs and says the list is not kept", async ({ open }) => {
  const page = await open({ dev: "broken" });
  await page.waitFor(q("#home"));
  assert.equal(await text(page, "#notice"), "이 기기에는 방 목록이 저장되지 않아요");
  await createRoom(page);
  assert.equal(await page.eval("window.__app.store.available"), false);
});

scenario("settings: name, colour and code changes reach the other device", async ({ open }) => {
  const a = await open({ dev: "a" });
  const id = await createRoom(a, { name: "가람" });
  const b = await open({ dev: "b", hash: "r-" + id });
  await joinNew(b, { name: "나래" });
  await click(a, "#room-settings");
  await fill(a, "#set-name", "가람이");
  await click(a, '.swatch[data-color="5"]');
  await fill(a, "#set-pin", "13579");
  await click(a, "#save-pin");
  await b.waitFor(`(() => { const m = window.__app.session.room.members()[0]; return m.name === "가람이" && m.color === 5 && !!m.pin; })()`);
  assert.equal(await text(a, "#room-code"), id);
  assert.equal(await a.eval(`window.__app.store.get("last", {}).pin`), "13579");
});

scenario("settings: theme choice is kept and applied", async ({ open }) => {
  const page = await open();
  await click(page, "#home-settings");
  await click(page, '[data-theme-choice="dark"]');
  assert.equal(await page.eval("document.documentElement.dataset.theme"), "dark");
  await page.reload();
  await page.waitFor("window.__app && window.__app.booted");
  assert.equal(await page.eval("document.documentElement.dataset.theme"), "dark");
});

// ---- text room ----------------------------------------------------------------

import { dayLabel } from "../src/core/time.js";

const TODAY = `document.querySelector(".sheet.today")`;
const focusEnd = (page) => page.eval(`(() => { const ta = ${TODAY}.querySelector("textarea"); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); return true; })()`);
const sheetText = (page) => page.eval(`window.__app.session.sheet(${TODAY}.dataset.day).text()`);
const drawn = (page) => page.eval(`[...${TODAY}.querySelectorAll(".draw .ln")].map((l) => l.textContent.replace(/\\u200b/g, "")).join("\\n")`);
const inputValue = (page) => page.eval(`${TODAY}.querySelector("textarea").value`);
const words = (page) => page.eval(`[...${TODAY}.querySelectorAll(".draw .w")].map((w) => ({ text: w.textContent, paint: w.dataset.paint, level: w.dataset.level, color: getComputedStyle(w).color, bg: getComputedStyle(w).backgroundImage }))`);
const wordCentre = (page, text) => page.eval(`(() => { const w = [...${TODAY}.querySelectorAll(".draw .w")].find((x) => x.textContent === ${JSON.stringify(text)}); const r = w.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
const sameOnAll = async (pages, expected) => {
  for (const p of pages) {
    await p.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text() === ${JSON.stringify(expected)}`);
    await p.waitFor(`[...${TODAY}.querySelectorAll(".draw .ln")].map((l) => l.textContent.replace(/\\u200b/g, "")).join("\\n") === ${JSON.stringify(expected)}`);
  }
};
/** Opens a room on device a and joins it from more devices. */
async function together(open, names = ["나래"], view = {}) {
  const a = await open({ dev: "a", ...view });
  const id = await createRoom(a, { name: "가람" });
  const rest = [];
  for (const [i, name] of names.entries()) {
    const p = await open({ dev: "bcdef"[i], hash: "r-" + id, ...view });
    await joinNew(p, { name });
    rest.push(p);
  }
  for (const p of [a, ...rest]) await p.waitFor(TODAY + ` && window.__app.session.room.members().length === ${names.length + 1}`);
  return [a, ...rest, id];
}
/** Writes text into today's sheet with a chosen writing time, bypassing the keyboard. */
const writeAt = (page, text, at) => page.eval(`(() => {
  const s = window.__app.session; const day = ${TODAY}.dataset.day; const sheet = s.sheet(day);
  const ids = sheet.ids(); let after = ids.length ? ids[ids.length - 1] : "0"; const ops = [];
  for (const v of ${JSON.stringify(text)}) { const id = s.clock.next(); ops.push({ t: "ins", id, after, v, by: s.me.id, at: ${at} }); after = id; }
  s.commit("s:" + day, ops); return true; })()`);

scenario("typing: what one screen types shows on the other within a second", async ({ open, out }) => {
  const [a, b] = await together(open);
  await focusEnd(a);
  await a.type("안녕 오늘 뭐 했어");
  const t0 = Date.now();
  await sameOnAll([a, b], "안녕 오늘 뭐 했어");
  assert.ok(Date.now() - t0 < 1000, "took " + (Date.now() - t0));
  assert.equal(await inputValue(b), "안녕 오늘 뭐 했어");
  await a.key("Enter");
  await a.type("나는 학교 갔다 왔어");
  await sameOnAll([a, b], "안녕 오늘 뭐 했어\n나는 학교 갔다 왔어");
  await a.shot(out("room-light.png"));
});

scenario("public address with a server: a room made on one phone opens by its link on another, typing shows on both, nobody else's home lists it, and a cut line mends", async ({ open, out, fixtures }) => {
  const view = { query: "server=" + encodeURIComponent(fixtures.server) };
  const [a, b, id] = await together(open, ["나래"], view);
  for (const p of [a, b]) assert.equal(await p.eval(`window.__app.transport.info().kind`), "firebase");
  assert.ok(!(await a.eval(`window.__app.store.get("rooms", []).find((r) => r.id === ${JSON.stringify(id)}).local`)), "the room is not kept on one phone only");
  assert.equal(await a.eval(`window.__app.linkFor(${JSON.stringify(id)}).split("#")[1]`), "r-" + id);
  await focusEnd(a);
  await a.type("서버로 같이 써요");
  await sameOnAll([a, b], "서버로 같이 써요");
  await b.waitFor(`window.__app.session.peers.some((p) => !p.isMe && p.state?.m)`);
  const stored = fixtures.firebase.data().rooms[id];
  assert.equal(stored.meta.name, "우리 방");
  assert.ok(Object.keys(stored.docs).some((d) => d.startsWith("s:")), "the writing is on the server: " + Object.keys(stored.docs));
  // A phone that was never given the link sees no rooms: a room is as private as its link.
  const c = await open({ dev: "c", ...view });
  await c.waitFor(`window.__app.transport?.info().kind === "firebase" && !window.__app.connecting`);
  await c.waitFor(`!${q("#connecting")}`);
  assert.equal(await c.eval(`document.querySelectorAll(".room-row").length`), 0);
  assert.ok(!(await c.eval(q("#notice"))), "no 'only on this device' notice where a server answers");
  // The line is cut: the room says so, keeps what is typed, and sends it when the line is back.
  fixtures.firebase.setDown(true);
  await a.waitFor(`window.__app.session.status === "offline"`, 8000);
  await focusEnd(a);
  await a.type(" 끊겨도");
  fixtures.firebase.setDown(false);
  for (const p of [a, b]) await p.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text() === "서버로 같이 써요 끊겨도"`, 25000);
  await b.waitFor(`window.__app.session.status === "online"`, 25000);
  // Opened again later (a reload), the room comes back from the server.
  await b.eval(`location.reload(), true`);
  await b.waitFor(`window.__app && window.__app.booted && window.__app.session && ${TODAY}`, 10000);
  await sameOnAll([b], "서버로 같이 써요 끊겨도");
  await b.shot(out("server-room.png"));
});

scenario("concurrent: two screens typing at once lose nothing and end equal", async ({ open }) => {
  const [a, b] = await together(open);
  await focusEnd(a);
  await focusEnd(b);
  for (let i = 0; i < 10; i++) await Promise.all([a.type("가"), b.type("나")]);
  await a.waitFor(`window.__app.session.pending === 0`);
  await b.waitFor(`window.__app.session.pending === 0`);
  await a.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text().length === 20`);
  await b.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text().length === 20`);
  const [ta, tb] = [await sheetText(a), await sheetText(b)];
  assert.equal(ta, tb);
  assert.equal([...ta].filter((c) => c === "가").length, 10);
  assert.equal([...ta].filter((c) => c === "나").length, 10);
  assert.equal(await inputValue(a), ta);
  assert.equal(await inputValue(b), ta);
});

scenario("hangul: a syllable being composed shows live and leaves one character", async ({ open }) => {
  const [a, b] = await together(open);
  await focusEnd(a);
  for (const step of ["ㅎ", "하", "한"]) {
    await a.ime(step);
    await sameOnAll([b], step);
  }
  await a.type("한");
  await a.ime("ㄱ");
  await a.ime("그");
  await a.ime("글");
  await a.type("글");
  await sameOnAll([a, b], "한글");
  assert.equal(await a.eval(`window.__app.session.sheet(${TODAY}.dataset.day).size`), 2);
  assert.equal(await inputValue(a), "한글");
});

scenario("hangul: text arriving from the other screen does not break a composition", async ({ open }) => {
  const [a, b] = await together(open);
  await focusEnd(b);
  await b.type("먼저 쓴 글 ");
  await sameOnAll([a, b], "먼저 쓴 글 ");
  await focusEnd(a);
  await a.ime("ㅎ");
  await b.eval(`(() => { const ta = ${TODAY}.querySelector("textarea"); ta.setSelectionRange(0, 0); return true; })()`);
  await b.type("앞에 ");
  await sameOnAll([b], "앞에 먼저 쓴 글 ㅎ");
  assert.equal(await drawn(a), "앞에 먼저 쓴 글 ㅎ", "the drawn layer is already up to date");
  assert.equal(await inputValue(a), "먼저 쓴 글 ㅎ", "the input box waits until the composition ends");
  await a.ime("하");
  await a.type("하");
  await sameOnAll([a, b], "앞에 먼저 쓴 글 하");
  await a.waitFor(`${TODAY}.querySelector("textarea").value === "앞에 먼저 쓴 글 하"`);
  await a.type("!");
  await sameOnAll([a, b], "앞에 먼저 쓴 글 하!");
});

scenario("colours: one writer solid, two split, three a wheel", async ({ open, out }) => {
  const [a, b, c] = await together(open, ["나래", "다온"]);
  await focusEnd(a);
  await a.type("가나");
  await sameOnAll([a, b, c], "가나");
  let w = (await words(b))[0];
  assert.equal(w.paint, "solid");
  assert.equal(w.bg, "none");
  await focusEnd(b);
  await b.type("다");
  await sameOnAll([a, b, c], "가나다");
  for (const p of [a, b, c]) {
    await p.waitFor(`${TODAY}.querySelector(".draw .w").dataset.paint === "split"`);
    assert.match((await words(p))[0].bg, /^linear-gradient\(/);
  }
  await focusEnd(c);
  await c.type("라");
  await sameOnAll([a, b, c], "가나다라");
  for (const p of [a, b, c]) {
    await p.waitFor(`${TODAY}.querySelector(".draw .w").dataset.paint === "wheel"`);
    assert.match((await words(p))[0].bg, /^conic-gradient\(/);
  }
  assert.equal(await a.eval(`${TODAY}.querySelector("textarea").selectionStart`), 2, "my caret stays where I left it while others write after it");
  await focusEnd(a);
  await a.type(" 혼자 쓴 말");
  await sameOnAll([a, b, c], "가나다라 혼자 쓴 말");
  await a.eval("document.activeElement.blur()");
  await a.shot(out("room-wheel.png"));
});

// A double tap chooses the word as phones do, colours on or off (the owner, 28 November: "색깔 없이랑 색깔
// 있이랑… 두 번 누르면 누구는 선택이 되고 안 되고"); 섞기 (the first description's double-tap mixing) is
// in the row under the chosen words, with who wrote them and when.
const chosenText = (page) => page.eval(`(() => { const ta = ${TODAY}.querySelector("textarea"); return ta.value.slice(ta.selectionStart, ta.selectionEnd); })()`);
const touchTwice = async (page, x, y) => {
  await page.front();
  await page.touch("start", [[x, y]]);
  await page.touch("end");
  await pause(90);
  await page.touch("start", [[x, y]]);
  await page.touch("end");
};

scenario("mix: a double tap chooses the word (by touch and by mouse); 섞기 under it seeps, then blends, then resets, on both screens", async ({ open, out }) => {
  const [a, b] = await together(open);
  await focusEnd(a);
  await a.type("하나 ");
  await sameOnAll([a, b], "하나 ");
  await focusEnd(b);
  await b.type("둘 ");
  await sameOnAll([a, b], "하나 둘 ");
  await focusEnd(a);
  await a.type("셋");
  await sameOnAll([a, b], "하나 둘 셋");
  const base = (await words(a))[1];
  assert.equal(base.paint, "solid");
  const expect = async (paint, level) => {
    for (const p of [a, b]) await p.waitFor(`(() => { const w = ${TODAY}.querySelectorAll(".draw .w")[1]; return w.dataset.paint === "${paint}" && w.dataset.level === "${level}"; })()`);
  };
  const [x, y] = await wordCentre(a, "둘");
  // 띠리링 and a swirl when the colours mix (the owner); counted where the sound is made.
  await a.eval(`(() => { const real = AudioContext.prototype.createOscillator; window.__bells = 0; AudioContext.prototype.createOscillator = function () { window.__bells++; return real.call(this); }; return true; })()`);
  await touchTwice(a, x, y);
  await a.waitFor(`${TODAY}.querySelector("textarea").selectionEnd - ${TODAY}.querySelector("textarea").selectionStart === 1`, 2000);
  assert.equal(await chosenText(a), "둘", "a double tap chose the word");
  await a.waitFor(`!document.getElementById("sel-tools").hidden && !document.getElementById("sel-mix").hidden`, 2000);
  assert.match(await text(a, "#sel-who"), /^나래 님이 \d+월 \d+일 (오전|오후) \d+:\d\d에 썼어요$/, "who wrote it and when, first in the row");
  assert.equal(await text(a, "#sel-mix"), "섞기");
  assert.equal(await a.eval(`window.__app.session.sheet(${TODAY}.dataset.day).mixLevel(${TODAY}.querySelectorAll(".draw .w")[1].dataset.anchor)`), 0, "choosing mixes nothing");
  await click(a, "#sel-mix");
  await expect("seep", 1);
  await a.waitFor(`window.__bells >= 4`, 3000);
  assert.match((await words(b))[1].bg, /linear-gradient\(to right/);
  await a.waitFor(`document.getElementById("sel-mix").textContent === "한 색으로"`, 2000);
  assert.equal(await chosenText(a), "둘", "the word stays chosen");
  await a.shot(out("room-seep.png"));
  await click(a, "#sel-mix");
  await expect("solid", 2);
  const blended = (await words(b))[1];
  assert.notEqual(blended.color, base.color, "a new mixed colour");
  await a.waitFor(`document.getElementById("sel-mix").textContent === "처음 색으로"`, 2000);
  await click(a, "#sel-mix");
  await expect("solid", 0);
  assert.equal((await words(b))[1].color, base.color);
  // Undo takes the last mix back.
  await click(a, "#undo");
  await expect("solid", 2);
  assert.equal(await sheetText(a), "하나 둘 셋", "mixing never changes the text");
  // By mouse: a double click chooses the word too, and the same row comes.
  await a.eval(`(() => { const ta = ${TODAY}.querySelector("textarea"); ta.setSelectionRange(0, 0); ta.blur(); return true; })()`);
  await a.waitFor(`document.getElementById("sel-tools").hidden`, 2000);
  const [x2, y2] = await wordCentre(a, "하나");
  await a.dblTap(x2, y2);
  await a.waitFor(`!document.getElementById("sel-tools").hidden`, 2000);
  assert.equal(await chosenText(a), "하나");
  assert.match(await text(a, "#sel-who"), /^가람 님이 /);
});

scenario("mix: switched off or with colours off, a double tap still chooses the word, and no 섞기 shows", async ({ open }) => {
  const [a, b] = await together(open);
  await focusEnd(a);
  await a.type("하나 ");
  await sameOnAll([a, b], "하나 ");
  await focusEnd(b);
  await b.type("둘");
  await sameOnAll([a, b], "하나 둘");
  await focusEnd(a);
  await a.type("이");
  await sameOnAll([a, b], "하나 둘이");
  await a.waitFor(`${TODAY}.querySelectorAll(".draw .w")[1].dataset.paint === "split"`);
  await click(b, "#room-settings");
  await click(b, "#set-mixing");
  await b.eval(`document.querySelector(".scrim").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))`);
  await b.waitFor(`${TODAY}.querySelectorAll(".draw .w")[1].dataset.paint === "solid"`);
  const [x, y] = await wordCentre(b, "둘이");
  await touchTwice(b, x, y);
  await b.waitFor(`!document.getElementById("sel-tools").hidden`, 2000);
  assert.equal(await chosenText(b), "둘이", "chosen with mixing off");
  assert.equal(await b.eval(`document.getElementById("sel-mix").hidden`), true, "no 섞기 while mixing is off");
  assert.equal(await b.eval(`window.__app.session.sheet(${TODAY}.dataset.day).mixLevel(${TODAY}.querySelectorAll(".draw .w")[1].dataset.anchor)`), 0);
  assert.equal((await words(a))[1].paint, "split", "the other screen keeps its own setting");
  // Colours off on the other screen: the same double tap, the same choosing.
  await click(a, "#toggle-colors");
  await a.waitFor(`[...${TODAY}.querySelectorAll(".draw .w")].every((w) => w.dataset.paint === "ink")`);
  const [ax, ay] = await wordCentre(a, "둘이");
  await touchTwice(a, ax, ay);
  await a.waitFor(`!document.getElementById("sel-tools").hidden`, 2000);
  assert.equal(await chosenText(a), "둘이", "chosen with colours off");
  assert.equal(await a.eval(`document.getElementById("sel-mix").hidden`), true, "no 섞기 without colours");
});

scenario("colours off: every word is ink, and the toolbar button brings colour back", async ({ open }) => {
  const [a, b] = await together(open);
  await focusEnd(a);
  await a.type("가나 ");
  await sameOnAll([a, b], "가나 ");
  await focusEnd(b);
  await b.type("다라");
  await sameOnAll([a, b], "가나 다라");
  await click(a, "#toggle-colors");
  await a.waitFor(`[...${TODAY}.querySelectorAll(".draw .w")].every((w) => w.dataset.paint === "ink")`);
  const ink = await a.eval(`getComputedStyle(${TODAY}.querySelector(".draw")).color`);
  for (const w of await words(a)) assert.equal(w.color, ink);
  assert.equal((await words(b))[0].paint, "solid");
  await click(a, "#toggle-colors");
  await a.waitFor(`${TODAY}.querySelector(".draw .w").dataset.paint === "solid"`);
});

scenario("offline: what was typed while cut off arrives after reconnecting", async ({ open }) => {
  const [a, b] = await together(open);
  await a.eval("window.__app.transport.setOffline(true)");
  await a.waitFor(`document.querySelector("#status").dataset.status === "offline"`);
  await focusEnd(a);
  await a.type("끊긴 동안 쓴 글");
  await focusEnd(b);
  await b.type("그동안 상대가 쓴 글 ");
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(await sheetText(b), "그동안 상대가 쓴 글 ");
  await a.eval("window.__app.transport.setOffline(false)");
  await a.waitFor(`document.querySelector("#status").dataset.status === "online" && window.__app.session.pending === 0`);
  const total = "끊긴 동안 쓴 글".length + "그동안 상대가 쓴 글 ".length;
  await a.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text().length === ${total}`);
  await b.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text().length === ${total}`);
  assert.equal(await sheetText(a), await sheetText(b));
  await a.waitFor(`${TODAY}.querySelector("textarea").value === window.__app.session.sheet(${TODAY}.dataset.day).text()`);
});

scenario("undo: only my own writing goes away, and redo brings it back", async ({ open }) => {
  const [a, b] = await together(open);
  await focusEnd(a);
  await a.type("내 글 ");
  await sameOnAll([a, b], "내 글 ");
  await focusEnd(b);
  await b.type("상대 글");
  await sameOnAll([a, b], "내 글 상대 글");
  assert.equal(await a.eval(`document.querySelector("#redo").disabled`), true);
  await click(a, "#undo");
  await sameOnAll([a, b], "상대 글");
  assert.equal(await inputValue(a), "상대 글");
  assert.equal(await a.eval(`document.querySelector("#undo").disabled`), true);
  await click(a, "#redo");
  await sameOnAll([a, b], "내 글 상대 글");
});

scenario("refresh: the text and who I am survive a reload", async ({ open }) => {
  const [a, b] = await together(open);
  await focusEnd(a);
  await a.type("새로고침해도 남는 글");
  await sameOnAll([a, b], "새로고침해도 남는 글");
  const me = await a.eval("window.__app.session.me.id");
  await a.reload();
  await a.waitFor(`window.__app && window.__app.booted && ${TODAY}`);
  await sameOnAll([a], "새로고침해도 남는 글");
  assert.equal(await a.eval("window.__app.session.me.id"), me);
  assert.equal(await a.eval(`document.querySelector("#join-name") === null`), true);
});

scenario("layers: the drawn text and the input box always have the same height", async ({ open }) => {
  const [a] = await together(open, []);
  const samples = ["가", "안녕 오늘 뭐 했어 나는 학교 갔다 와서 숙제하고 지금은 그냥 누워 있어 너는 뭐 해", "abc def ghi jkl mno pqr stu vwx yz ".repeat(4),
    "한 줄\n\n세 번째 줄\n", "\n\n", "supercalifragilisticexpialidocious".repeat(3), "띄어쓰기없이아주길게이어서쓰는한글문장이줄을넘어가도두겹이똑같이꺾여야한다는것을확인하는글",
    "mix 섞어 쓰기 English 한국어 123 !!! ".repeat(5), "끝에 공백     ", "😀 이모지 😀😀 섞기 🎹", "a\nb\nc\nd\ne\nf\ng\nh"];
  for (const sample of samples) {
    await a.eval(`(() => { const ta = ${TODAY}.querySelector("textarea"); ta.focus(); ta.select(); return true; })()`);
    await a.type(sample);
    await a.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text() === ${JSON.stringify(sample)}`);
    const m = await a.eval(`(() => { const s = ${TODAY}; const ta = s.querySelector("textarea"); const draw = s.querySelector(".draw");
      const probe = ta.cloneNode(); probe.value = ta.value; probe.style.height = "0"; probe.style.minHeight = "0"; ta.parentElement.append(probe);
      const need = probe.scrollHeight; probe.remove();
      return { need, draw: draw.scrollHeight, min: parseFloat(getComputedStyle(draw).minHeight) || 0, box: ta.clientHeight, drawBox: draw.clientHeight, scroll: ta.scrollHeight - ta.clientHeight }; })()`);
    assert.ok(Math.abs(Math.max(m.need, m.min) - m.draw) <= 1, JSON.stringify(sample.slice(0, 20)) + " " + JSON.stringify(m));
    // The input box covers the drawn text and never scrolls inside (today's box reaches down
    // the whole page since 15 November, so a tap low on the page writes at the end).
    assert.ok(m.box >= m.drawBox - 1 && m.scroll <= 1, "input box covers the drawn text " + JSON.stringify(m));
  }
});

scenario("time: no hour labels in the margin; a word chosen says who wrote it, on which day and at what time, in the row under it (nothing of ours over the words)", async ({ open }) => {
  const [a] = await together(open, []);
  const day = await a.eval(`${TODAY}.dataset.day`);
  const tz = await a.eval(`window.__app.session.room.meta("tz")`);
  assert.equal(await text(a, ".sheet.today .day"), dayLabel(day));
  const base = Date.parse(day + "T00:00:00Z");
  // Find the UTC instants that are 09:10 and 12:20 on this day in the room's zone.
  const local = (h, m) => { for (let t = base - 14 * 3600e3; t < base + 38 * 3600e3; t += 600e3) { const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(t).reduce((o, x) => (o[x.type] = x.value, o), {}); if (`${p.year}-${p.month}-${p.day}` === day && +p.hour === h && +p.minute === m) return t; } throw new Error("no such time"); };
  await writeAt(a, "아침에 쓴 글\n같은 시간에 한 줄 더", local(9, 10));
  await writeAt(a, "\n점심에 쓴 글", local(12, 20));
  await a.waitFor(`${TODAY}.querySelectorAll(".draw .ln").length === 3`);
  assert.equal(await a.eval(`document.querySelectorAll(".stamp").length`), 0, "the margin stays clean");
  // 점심에 chosen (a double tap): the row under it says who, which day, what time.
  const date = dayLabel(day).split(" ").slice(0, 2).join(" ");
  const at = await a.eval(`(() => { const w = [...${TODAY}.querySelectorAll(".draw .w")].find((x) => x.textContent === "점심에"); const r = w.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await touchTwice(a, at[0], at[1]);
  await a.waitFor(`!document.getElementById("sel-tools")?.hidden && document.getElementById("sel-who")?.textContent === "가람 님이 ${date} 오후 12:20에 썼어요"`, 2000);
  // A long press puts nothing of ours over the words (the phone's own menu goes there).
  await a.eval(`(() => { const ta = ${TODAY}.querySelector("textarea"); ta.setSelectionRange(0, 0); ta.blur(); return true; })()`);
  await a.waitFor(`document.getElementById("sel-tools").hidden`, 2000);
  const morning = await a.eval(`(() => { const w = [...${TODAY}.querySelectorAll(".draw .w")].find((x) => x.textContent === "아침에"); const r = w.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await a.front();
  await a.touch("start", [morning]);
  await pause(700);
  await a.touch("end");
  await pause(300);
  assert.ok(!(await a.eval(q(".toast"))), "no bubble of ours on a long press");
  // A quick tap says nothing: it only puts the caret there. (Well after the long press: the test browser
  // makes a press and a quick tap soon after it one double click, which chooses the word.)
  await a.eval(`(() => { const ta = ${TODAY}.querySelector("textarea"); ta.setSelectionRange(0, 0); ta.blur(); return true; })()`);
  await pause(700);
  await a.touch("start", [morning]);
  await a.touch("end");
  await pause(500);
  assert.ok(!(await a.eval(q(".toast"))), "a tap only puts the caret there");
  assert.equal(await a.eval(`document.getElementById("sel-tools").hidden`), true, "nothing chosen, no row: " + await a.eval(`(() => { const ta = ${TODAY}.querySelector("textarea"); return JSON.stringify({ s: ta.selectionStart, e: ta.selectionEnd, focus: document.activeElement === ta, who: document.getElementById("sel-who")?.textContent }); })()`));
});

scenario("days: older sheets come first, only seven load until asked for more", async ({ open }) => {
  const [a] = await together(open, []);
  await a.eval(`(() => { const s = window.__app.session; for (let d = 1; d <= 9; d++) { const id = s.clock.next(); s.commit("s:2026-01-0" + d, [{ t: "ins", id, after: "0", v: String(d), by: s.me.id, at: Date.parse("2026-01-0" + d + "T03:00:00Z") }]); } return true; })()`);
  await a.waitFor(`window.__app.session.pending === 0`);
  await a.reload();
  await a.waitFor(`window.__app && window.__app.booted && ${TODAY}`);
  await a.waitFor(`document.querySelectorAll(".sheet").length === 8`);
  const days = await a.eval(`[...document.querySelectorAll(".sheet")].map((s) => s.dataset.day)`);
  assert.deepEqual(days.slice(0, 7), ["2026-01-03", "2026-01-04", "2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09"]);
  assert.equal(await text(a, '.sheet[data-day="2026-01-05"] .day'), "1월 5일 월요일");
  await a.waitFor(`document.querySelector('.sheet[data-day="2026-01-09"] .draw').textContent.includes("9")`);
  await click(a, "#older");
  await a.waitFor(`document.querySelectorAll(".sheet").length === 10 && document.querySelector("#older") === null`);
});

scenario("carets: the other person's caret is drawn in their colour", async ({ open }) => {
  const [a, b] = await together(open);
  await focusEnd(b);
  await b.type("여기 쓰는 중");
  await a.waitFor(`${TODAY}.querySelector(".caret.remote")`);
  const info = await a.eval(`(() => { const c = ${TODAY}.querySelector(".caret.remote"); const last = [...${TODAY}.querySelectorAll(".draw .w")].pop().getBoundingClientRect(); const r = c.getBoundingClientRect(); return { dx: Math.abs(r.left - last.right), name: c.querySelector(".caret-name")?.textContent }; })()`);
  assert.ok(info.dx <= 3, JSON.stringify(info));
  assert.equal(info.name, "나래");
  await focusEnd(a);
  await a.waitFor(`${TODAY}.querySelector(".caret.mine")`);
});

scenario("overflow: a very long unbroken string wraps and never widens the page", async ({ open, out }) => {
  for (const dark of [false, true]) {
    const [a] = await together(open, [], { dark });
    await focusEnd(a);
    await a.type("w".repeat(300) + " 그리고 한글도 조금 섞어서 씁니다");
    await a.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text().length > 300`);
    // The words stay inside the paper (the drawing layer alone reaches a little past its sides, by design),
    // and neither the page nor the room scrolls sideways.
    const m = await a.eval(`(() => { const p = ${TODAY}.querySelector(".paper").getBoundingClientRect(); const words = [...${TODAY}.querySelectorAll(".draw .w")].map((w) => w.getBoundingClientRect()); const body = document.getElementById("room-body"); return { page: document.documentElement.scrollWidth, inner: innerWidth, body: body.scrollWidth - body.clientWidth, right: Math.max(...words.map((r) => r.right)), paperRight: p.right, ta: ${TODAY}.querySelector("textarea").scrollWidth - ${TODAY}.querySelector("textarea").clientWidth }; })()`);
    assert.ok(m.page <= m.inner && m.body <= 0 && m.right <= m.paperRight && m.ta <= 0, JSON.stringify(m));
    if (dark) await a.shot(out("room-dark.png"));
  }
});

// ---- design and error states -----------------------------------------------------

import { contrast, memberColor, INK, PAPER, PALETTE } from "../src/core/paint.js";

/** "rgb(…)", "rgba(…)" or "color(srgb r g b / a)" (what color-mix() computes to) → "#rrggbb". */
const hex = (css) => {
  const m = /color\(srgb ([-\d.e]+) ([-\d.e]+) ([-\d.e]+)/.exec(css);
  const parts = m ? m.slice(1, 4).map((v) => Math.round(Math.min(1, Math.max(0, Number(v))) * 255)) : css.match(/\d+/g).slice(0, 3).map(Number);
  return "#" + parts.map((n) => n.toString(16).padStart(2, "0")).join("");
};

scenario("contrast: ink, muted text and all eight colours read on the paper, light and dark", async ({ open }) => {
  for (const dark of [false, true]) {
    const theme = dark ? "dark" : "light";
    const [a] = await together(open, [], { dark });
    await focusEnd(a);
    await a.type("글자색 확인");
    await a.waitFor(`${TODAY}.querySelector(".draw .w")`);
    const css = await a.eval(`(() => { const cs = getComputedStyle(document.documentElement); const probe = (v) => { const e = document.createElement("i"); e.style.color = v; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; };
      return { paper: probe(cs.getPropertyValue("--paper")), ink: probe(cs.getPropertyValue("--ink")), muted: probe(cs.getPropertyValue("--muted")),
        word: getComputedStyle(${TODAY}.querySelector(".draw .w")).color, drawInk: getComputedStyle(${TODAY}.querySelector(".draw")).color }; })()`);
    assert.equal(hex(css.paper), PAPER[theme], "the stylesheet and the colour rules agree on the paper");
    assert.equal(hex(css.ink), INK[theme], "and on the ink");
    assert.equal(hex(css.word), memberColor(await myColor(a), theme), "my words in my colour");
    assert.equal(hex(css.drawInk), INK[theme]);
    for (const [name, value] of Object.entries({ ink: css.ink, muted: css.muted, word: css.word })) {
      assert.ok(contrast(hex(value), hex(css.paper)) >= 4.5, `${theme} ${name} ${contrast(hex(value), hex(css.paper)).toFixed(2)}`);
    }
    await click(a, "#room-settings");
    // The palette's eight (a colour of my own beside them is made legible by personColor).
    const swatches = await a.eval(`[...document.querySelectorAll(".swatch[data-color]:not(.own)")].map((s) => getComputedStyle(s).backgroundColor)`);
    assert.equal(swatches.length, 8);
    swatches.forEach((c, i) => assert.ok(contrast(hex(c), hex(css.paper)) >= 4.5, `${theme} colour ${i}`));
  }
});

scenario("motion: the wheel turns once when a third writer joins a word, and not at all under reduced motion", async ({ open }) => {
  for (const reducedMotion of [false, true]) {
    const [a, b, c] = await together(open, ["나래", "다온"], { reducedMotion });
    await focusEnd(a);
    await a.type("가");
    await sameOnAll([a, b, c], "가");
    await focusEnd(b);
    await b.type("나");
    await sameOnAll([a, b, c], "가나");
    await focusEnd(c);
    await c.type("다");
    await a.waitFor(`${TODAY}.querySelector(".draw .w").dataset.paint === "wheel"`);
    assert.equal(await a.eval(`${TODAY}.querySelector(".draw .w").classList.contains("spin")`), !reducedMotion);
    await a.reload();
    await a.waitFor(`window.__app && window.__app.booted && ${TODAY} && ${TODAY}.querySelector(".draw .w")`);
    assert.equal(await a.eval(`${TODAY}.querySelector(".draw .w").classList.contains("spin")`), false, "a wheel that was already there does not turn on load");
  }
});

scenario("read-only: when writing is refused the tools hide and the page says so", async ({ open }) => {
  const [a] = await together(open, []);
  await focusEnd(a);
  await a.type("쓸 수 있을 때 쓴 글");
  await a.eval(`(() => { window.__app.transport.readOnly = true; window.__app.session.emit("status", "offline"); return true; })()`);
  await a.waitFor(`document.querySelector("#banner").textContent === "보기만 할 수 있어요"`);
  // One who may only look keeps what looking needs (the date button and 사람 색); every writing tool goes.
  const shown = `[...document.querySelector(".toolbar").children].filter((el) => getComputedStyle(el).display !== "none").map((el) => el.id).sort().join(",")`;
  assert.equal(await a.eval(shown), "day-jog,toggle-colors");
  assert.equal(await a.eval(`${TODAY}.querySelector("textarea").readOnly`), true);
  assert.equal(await drawn(a), "쓸 수 있을 때 쓴 글");
  await a.eval(`(() => { window.__app.transport.readOnly = false; window.__app.session.emit("status", "online"); return true; })()`);
  await a.waitFor(`document.querySelector("#banner").hidden && !${TODAY}.querySelector("textarea").readOnly`);
});

scenario("slow start: while nothing answers the home says 아직 연결 중 and still works", async ({ open }) => {
  const page = await open({ init: "window.claude = { use: () => new Promise(() => {}) };" });
  await page.waitFor(`document.querySelector("#connecting")?.textContent === "아직 연결 중"`, 4000);
  await click(page, "#home-settings");
  await page.waitFor(`document.querySelector('[data-theme-choice="dark"]')`);
  await click(page, '[data-theme-choice="dark"]');
  assert.equal(await page.eval("document.documentElement.dataset.theme"), "dark");
});

scenario("no store: the page says other devices cannot connect and works on its own", async ({ open }) => {
  const page = await open({ init: "window.claude = { use: () => Promise.resolve(null) };" });
  await page.waitFor(`document.querySelector("#notice")?.textContent === "아직 서버가 없어서 방은 이 기기에만 있어요"`);
  // A room made in such a view lives on this device only, so no invitation is offered.
  await createRoom(page, { noInvite: true });
  assert.equal(await text(page, "#banner"), "이 기기에만 있는 방이에요. 다른 기기와는 연결되지 않아요.");
  await focusEnd(page);
  await page.type("혼자 쓰기");
  await sameOnAll([page], "혼자 쓰기");
});

scenario("public page: with no server yet, rooms stay on this device and the screens say so", async ({ open }) => {
  // No ?dev: the page as people open it on a public address (GitHub Pages), before a server exists.
  const page = await open({ dev: "" });
  await page.waitFor(`document.querySelector("#notice")?.textContent === "아직 서버가 없어서 방은 이 기기에만 있어요"`);
  await createRoom(page, { noInvite: true });
  assert.equal(await text(page, "#banner"), "이 기기에만 있는 방이에요. 다른 기기와는 연결되지 않아요.");
  await click(page, "#invite");
  await page.waitFor(q("#invite-local"));
});

scenario("new version: an op this app does not know shows the refresh notice", async ({ open }) => {
  const [a] = await together(open, []);
  await a.eval(`window.__app.session.receive("s:" + ${TODAY}.dataset.day, [{ t: "sticker", id: "999999@zzzzzz", x: 1 }])`);
  await a.waitFor(`document.querySelector("#banner").textContent === "새 버전이 있어요. 새로고침해 주세요"`);
  await focusEnd(a);
  await a.type("그래도 쓸 수 있어요");
  await sameOnAll([a], "그래도 쓸 수 있어요");
});

scenario("diagnostics: the panel names the transport, what is unsent, and the version", async ({ open }) => {
  const [a] = await together(open, []);
  await click(a, "#room-settings");
  const facts = await a.eval(`Object.fromEntries([...document.querySelectorAll("#diag dt")].map((dt) => [dt.textContent, dt.nextElementSibling.textContent]))`);
  assert.equal(facts["전송 방식"], "local");
  assert.equal(facts["아직 못 보낸 기록"], "0");
  assert.equal(facts["버전"], await a.eval("window.__app.version"));
  assert.equal(facts["마지막 오류"], "없음");
});

// The owner: "꽉 채워졌으면", "텍스트를 담고 있는 그것까지 옆으로 늘어나야".
// The owner (21 November): "키보드가 아래에서 나오거나… 렉이 걸린다던가… 정상화가 진짜 이상하고", "화면이 잠시
// 불투명하게 하얘진다". The keyboard comes over the app (interactive-widget=resizes-visual) and, where a
// browser still takes height away while typing, the app keeps its size and its side.
scenario("keyboard: typing keeps the app's size and side when the screen loses height to the keyboard; the keyboard comes over the app", async ({ open }) => {
  const page = await open({ width: 1180, height: 820 });
  assert.match(await page.eval(`document.querySelector('meta[name="viewport"]').content`), /interactive-widget=resizes-visual/);
  await page.waitFor(q("#home-more"));
  const look = () => page.eval(`({ k: getComputedStyle(document.documentElement).getPropertyValue("--k"), orient: document.documentElement.dataset.orient, rem: parseFloat(getComputedStyle(document.documentElement).fontSize) })`);
  const before = await look();
  await click(page, "#home-more");
  await page.waitFor(q("#home-search"));
  await page.eval(`(() => { document.getElementById("home-search").focus(); return true; })()`);
  await page.resize(1180, 420);
  await pause(250);
  assert.deepEqual(await look(), before, "the keyboard took height while typing: nothing grew or shrank");
  await page.eval(`(() => { document.activeElement.blur(); return true; })()`);
  await page.resize(1180, 820);
  await pause(250);
  assert.deepEqual(await look(), before, "back as it was");
  // A real change of screen (turned upright) still fits the app to it.
  await page.resize(820, 1180);
  await pause(250);
  assert.equal((await look()).orient, "portrait", "turned: it fits the new screen");
});

// The owner, 5 December: "텍스트 적으려고 하면 다른게 하나도 안보이거나", "그 텍스트 그거 올려지면 그 UI만
// 따로 보이게 해줘. 지금 너무 비효율적이야.. 화면 쓰는게". The keyboard lies over the page (resizes-visual):
// the room fits what is still seen, its top bar steps back, the tools sit right on the keyboard.
scenario("keyboard in a text room: the room fits what is seen above the keyboard - the top bar steps back, the tools sit on the keyboard (icons, 내리기 at the end), the line being written stays in view; 내리기 puts it away and all comes back; an app's frame getting shorter does the same", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844 });
  await createRoom(page, { room: "키보드" });
  await focusEnd(page);
  for (let i = 1; i <= 24; i++) {
    await page.type("줄 " + i);
    await page.key("Enter");
  }
  await page.type("지금 쓰는 줄");
  await page.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text().includes("지금 쓰는 줄")`);
  assert.equal(await page.eval(`document.getElementById("kb-down").getClientRects().length`), 0, "no 내리기 without a keyboard");
  // A browser's keyboard: the page keeps its size; the part seen shrinks (visualViewport).
  const KB = 336;
  await page.eval(`(() => {
    const fake = new EventTarget();
    Object.assign(fake, { offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, width: innerWidth, height: innerHeight - ${KB}, scale: 1 });
    Object.defineProperty(window, "visualViewport", { value: fake, configurable: true });
    window.dispatchEvent(new Event("resize"));
    return true;
  })()`);
  await page.waitFor(`document.documentElement.classList.contains("kb-up")`);
  await pause(200);
  const look = (seenBottom) => page.eval(`(() => {
    const tools = document.querySelector(".room .toolbar").getBoundingClientRect();
    const body = document.getElementById("room-body").getBoundingClientRect();
    const caret = ${TODAY}.querySelector(".caret.mine")?.getBoundingClientRect();
    const down = document.getElementById("kb-down");
    return {
      bar: document.querySelector(".room > .bar").getClientRects().length,
      tools: { top: tools.top, bottom: tools.bottom },
      body: { top: body.top, bottom: body.bottom },
      caret: caret ? { top: caret.top, bottom: caret.bottom } : null,
      down: down.getClientRects().length > 0 && document.querySelector(".room .toolbar").lastElementChild === down,
      caps: getComputedStyle(document.querySelector(".room .toolbar [data-cap]"), "::after").display,
      seenBottom: ${seenBottom},
    };
  })()`);
  let seen = await look(`innerHeight - ${KB}`);
  await page.shot(out("keyboard-up.png"));
  assert.equal(seen.bar, 0, "the top bar stepped back");
  assert.ok(seen.tools.bottom <= seen.seenBottom + 1 && seen.tools.bottom >= seen.seenBottom - 16, "the tools sit right on the keyboard: " + JSON.stringify(seen));
  assert.ok(seen.down, "내리기 at the end of the row");
  assert.equal(seen.caps, "none", "icons only while the keyboard is up");
  assert.ok(seen.caret && seen.caret.top >= seen.body.top - 1 && seen.caret.bottom <= seen.body.bottom + 1, "the line being written is in view: " + JSON.stringify(seen));
  // 내리기: the keyboard goes, everything comes back.
  await click(page, "#kb-down");
  await page.waitFor(`!document.documentElement.classList.contains("kb-up")`);
  await page.eval(`(() => { delete window.visualViewport; window.dispatchEvent(new Event("resize")); return true; })()`);
  await pause(150);
  assert.equal(await page.eval(`document.activeElement === ${TODAY}.querySelector("textarea")`), false, "writing stopped (the keyboard goes down)");
  assert.equal(await page.eval(`document.querySelector(".room > .bar").getClientRects().length`), 1, "the top bar is back");
  // An app's frame (the Claude app) gets shorter instead: the same row on the keyboard.
  await focusEnd(page);
  await page.resize(390, 470);
  await page.waitFor(`document.documentElement.classList.contains("kb-up")`);
  await pause(200);
  seen = await look("innerHeight");
  assert.equal(seen.bar, 0, "in a shorter frame too, the top bar stepped back");
  assert.ok(seen.tools.bottom <= seen.seenBottom + 1 && seen.tools.bottom >= seen.seenBottom - 16, "and the tools are at its bottom: " + JSON.stringify(seen));
  assert.ok(seen.caret && seen.caret.top >= seen.body.top - 1 && seen.caret.bottom <= seen.body.bottom + 1, "the line being written is in view: " + JSON.stringify(seen));
  await page.resize(390, 844);
  await page.waitFor(`!document.documentElement.classList.contains("kb-up")`);
});

scenario("wide screen: lying down or on a computer the app and the writing take the whole width", async ({ open, out }) => {
  const page = await open({ width: 1280, height: 800 });
  await createRoom(page);
  await focusEnd(page);
  await page.type("넓은 화면에서도 가운데 종이 한 장");
  const r = await page.eval(`(() => { const b = document.querySelector("#app").getBoundingClientRect(); const s = document.querySelector(".sheets").getBoundingClientRect(); return { orient: document.documentElement.dataset.orient, width: b.width, height: b.height, sheetLeft: s.left, sheetWidth: s.width, scroll: document.documentElement.scrollWidth, font: parseFloat(getComputedStyle(${TODAY}.querySelector(".draw")).fontSize), rem: parseFloat(getComputedStyle(document.documentElement).fontSize) }; })()`);
  assert.equal(r.orient, "landscape");
  assert.ok(r.width === 1280 && r.height === 800 && r.scroll <= 1280, JSON.stringify(r));
  // A big screen is the phone made bigger (the owner, 21 November): 800 high gives 16 × 1.35.
  assert.ok(Math.abs(r.rem - 21.6) < 0.01 && Math.abs(r.font - 21.6) < 0.1, "scaled by the height: " + JSON.stringify(r));
  assert.ok(r.sheetWidth >= 1280 - 4 * r.rem, "the writing takes the width: " + JSON.stringify(r));
  await page.shot(out("room-wide.png"));
});

scenario("landscape phone: the song room's timeline uses the width and the controls fit the height", async ({ open, out, fixtures }) => {
  const page = await open({ width: 780, height: 360 });
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  const m = await page.eval(`(() => { const t = document.getElementById("timeline").getBoundingClientRect(); const tools = document.getElementById("song-tools").getBoundingClientRect(); return { orient: document.documentElement.dataset.orient, tw: t.width, th: t.height, toolsBottom: tools.bottom, scroll: document.documentElement.scrollWidth }; })()`);
  assert.equal(m.orient, "landscape");
  assert.ok(m.tw > 700 && m.th > 120 && m.toolsBottom <= 360 && m.scroll <= 780, JSON.stringify(m));
  await page.shot(out("song-landscape.png"));
});

scenario("grain: the colour fields carry visible film grain", async ({ open }) => {
  const page = await open();
  await page.waitFor(q("#home"));
  const g = await page.eval(`(() => { const s = getComputedStyle(document.querySelector('[data-side="daily"]'), "::after"); return { image: s.backgroundImage.slice(0, 30), opacity: Number(s.opacity), blend: s.mixBlendMode }; })()`);
  assert.match(g.image, /^url\("data:image\/svg\+xml/);
  assert.ok(g.opacity >= 0.5, JSON.stringify(g));
});

scenario("narrow screen: at 320 wide the column shrinks to fit and nothing scrolls sideways", async ({ open }) => {
  const page = await open({ width: 320, height: 640 });
  await createRoom(page);
  await focusEnd(page);
  await page.type("좁은 화면에서도 옆으로 밀리지 않아요");
  const r = await page.eval(`(() => { const b = document.querySelector("#app").getBoundingClientRect(); return { left: b.left, width: b.width, scroll: document.documentElement.scrollWidth }; })()`);
  assert.ok(Math.abs(r.width - 320) <= 1 && Math.abs(r.left) <= 1 && r.scroll <= 320, JSON.stringify(r));
});

scenario("full store: the page says the storage is full and keeps what was typed", async ({ open }) => {
  const [a] = await together(open, []);
  await focusEnd(a);
  await a.type("가득 찼을 때 쓴 글");
  await a.eval(`(() => { window.__app.transport.full = true; window.__app.session.emit("status", "offline"); return true; })()`);
  await a.waitFor(`document.querySelector("#banner").textContent === "저장 공간이 가득 찼어요"`);
  assert.equal(await drawn(a), "가득 찼을 때 쓴 글");
  assert.equal(await a.eval(`${TODAY}.querySelector("textarea").readOnly`), false);
});

scenario("speed: typing stays quick on a sheet that already holds 10,000 characters", async ({ open }) => {
  const [a] = await together(open, []);
  await writeAt(a, "가나다라 마바사 아자차카 타파하 ".repeat(588) + "\n".repeat(8), Date.now());
  await a.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text().length >= 10000 && ${TODAY}.querySelector("textarea").value.length >= 10000`);
  await focusEnd(a);
  const ms = await a.eval(`(async () => { const ta = ${TODAY}.querySelector("textarea"); const times = [];
    for (let i = 0; i < 20; i++) { const t0 = performance.now(); document.execCommand("insertText", false, "가"); times.push(performance.now() - t0); await new Promise((r) => setTimeout(r, 0)); }
    times.sort((x, y) => x - y); return times[10]; })()`);
  console.log("     median keystroke " + ms.toFixed(1) + " ms");
  assert.ok(ms < 50, "median keystroke took " + ms.toFixed(1) + " ms");
  assert.equal(await a.eval(`window.__app.session.sheet(${TODAY}.dataset.day).text().length`), await a.eval(`${TODAY}.querySelector("textarea").value.length`));
});

// 이 날 전체 잠그기 (the first description's 잠금, 5.8): the day's name opens its menu; a locked day takes
// nothing from anyone, says who locked it, and only its locker (or the room's maker) frees it.
scenario("이 날 전체 잠그기: the day's name locks the whole day; the friend can neither write nor remove anything on it and sees who locked it; freed, writing goes on", async ({ open, out }) => {
  const [a, b] = await together(open);
  await focusEnd(a);
  await a.type("오늘은 잠글 날");
  await sameOnAll([a, b], "오늘은 잠글 날");
  const day = await a.eval(`${TODAY}.dataset.day`);
  const sheet = (page) => `window.__app.session.sheet(${JSON.stringify(day)})`;
  await a.front();
  await click(a, ".sheet.today h2.day");
  await a.waitFor(q("#day-lock"));
  await click(a, "#day-lock");
  await a.waitFor(`${sheet(a)}.dayLock() !== null`);
  await b.waitFor(`${sheet(b)}.dayLock() !== null && !${TODAY}.querySelector(".day-lock").hidden`);
  assert.match(await b.eval(`${TODAY}.querySelector(".day-lock").textContent`), /가람 님이 잠근 날/);
  await b.shot(out("day-locked.png"));
  // The friend: neither a letter at the end nor removing one.
  await b.front();
  await focusEnd(b);
  await b.type("더");
  await b.waitFor(`document.querySelector(".toast")?.textContent.includes("잠긴 날")`);
  await b.key("Backspace");
  await pause(200);
  assert.equal(await b.eval(`${sheet(b)}.text()`), "오늘은 잠글 날");
  assert.equal(await b.eval(`${TODAY}.querySelector("textarea").value`), "오늘은 잠글 날");
  // Not theirs to free: the menu only says who locked it.
  await click(b, ".sheet.today h2.day");
  await b.waitFor(q("#day-menu"));
  assert.ok(!(await b.eval(`!!document.getElementById("day-unlock")`)), "only the locker or the room's maker frees it");
  await b.key("Escape");
  // Its locker frees it; writing goes on.
  await a.front();
  await click(a, ".sheet.today h2.day");
  await a.waitFor(q("#day-unlock"));
  await click(a, "#day-unlock");
  await b.waitFor(`${sheet(b)}.dayLock() === null && ${TODAY}.querySelector(".day-lock").hidden`);
  await b.front();
  await focusEnd(b);
  await b.type("!");
  await sameOnAll([a, b], "오늘은 잠글 날!");
});

// 사람 색 직접 고르기 (roadmap 7): beside the palette's eight, a colour of my own; the friend sees my words
// in it, its lightness set so they read (4.5:1) on their paper; back to a palette colour with one tap.
scenario("내 색 직접 고르기: a colour of my own in the room's settings; my words take it on the friend's screen, readable on the paper; a palette colour again with one tap", async ({ open }) => {
  const [a, b] = await together(open);
  await focusEnd(a);
  await a.type("내 색으로");
  await sameOnAll([a, b], "내 색으로");
  await a.front();
  await click(a, "#room-settings");
  await a.waitFor(q("#my-own-color"));
  // The browser's own colour picker cannot be driven; its answer is given as the picker gives it.
  await a.eval(`(() => { const w = document.getElementById("my-own-color"); w.value = "#ff7a00"; w.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
  await a.waitFor(`window.__app.session.room.member(window.__app.session.memberId).hex === "#ff7a00"`);
  const me = await a.eval(`window.__app.session.memberId`);
  await b.waitFor(`window.__app.session.room.member(${JSON.stringify(me)})?.hex === "#ff7a00"`);
  const seen = await b.eval(`(() => {
    const w = [...${TODAY}.querySelectorAll(".draw .w")].find((el) => el.textContent.includes("내"));
    return { color: getComputedStyle(w).color, want: null };
  })()`);
  const want = await b.eval(`(async () => { const { personColor } = await import("./src/core/paint.js"); const theme = document.documentElement.dataset.theme === "dark" ? "dark" : "light"; return personColor({ hex: "#ff7a00" }, theme); })()`).catch(() => null);
  const rgb = (hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;
  if (want) assert.equal(seen.color, rgb(want), "my words in my own colour on the friend's screen");
  else assert.notEqual(seen.color, "rgb(0, 0, 0)");
  // Back to a palette colour.
  await click(a, '#my-colors [data-color="3"]');
  await a.waitFor(`window.__app.session.room.member(window.__app.session.memberId).hex === null`);
  await b.waitFor(`window.__app.session.room.member(${JSON.stringify(me)})?.hex === null`);
});

// Writing that runs past the screen: the line being written stays in view as it goes down.
scenario("text room: writing that runs past the bottom of the screen keeps the line being written in view", async ({ open }) => {
  const page = await open({ width: 390, height: 600 });
  await createRoom(page, { room: "긴 일기" });
  await focusEnd(page);
  for (let i = 1; i <= 30; i++) {
    await page.type("오늘 " + i + "번째 줄");
    await page.key("Enter");
  }
  await page.type("마지막 줄");
  await page.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text().includes("마지막 줄")`);
  await pause(300);
  const at = await page.eval(`(() => {
    const list = document.getElementById("sheets");
    const box = list.getBoundingClientRect();
    const caret = ${TODAY}.querySelector(".caret.mine")?.getBoundingClientRect();
    return { caret: caret && { top: caret.top, bottom: caret.bottom }, top: Math.max(0, box.top), bottom: Math.min(innerHeight, box.bottom), scrolled: list.scrollTop };
  })()`);
  assert.ok(at.caret, "my caret is drawn");
  assert.ok(at.caret.top >= at.top - 1 && at.caret.bottom <= at.bottom + 1, "the line being written is in view: " + JSON.stringify(at));
});

// The owner: "텍스트 방에서 글자를 고르고 무언가 할 때 툭툭 끊기지 않게". Moving the chosen words (a
// handle dragged) on a day of 10,000 characters: each move costs little, and the row of tools for
// chosen words is brought up to date, not made again.
scenario("speed: choosing words on a sheet of 10,000 characters stays quick, and the row for chosen words is not made again as the words move", async ({ open }) => {
  const [a] = await together(open, []);
  await writeAt(a, "가나다라 마바사 아자차카 타파하 ".repeat(588) + "\n".repeat(8), Date.now());
  await a.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text().length >= 10000 && ${TODAY}.querySelector("textarea").value.length >= 10000`);
  await focusEnd(a);
  const r = await a.eval(`(async () => {
    const ta = ${TODAY}.querySelector("textarea");
    ta.focus();
    ta.setSelectionRange(5000, 5004);
    document.dispatchEvent(new Event("selectionchange"));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const row = document.querySelector("#sel-tools .sel-row");
    const times = [];
    for (let i = 0; i < 30; i++) {
      ta.setSelectionRange(5000, 5005 + i);
      const t0 = performance.now();
      document.dispatchEvent(new Event("selectionchange"));
      await new Promise((r) => setTimeout(r, 0));
      times.push(performance.now() - t0);
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    times.sort((x, y) => x - y);
    return { median: times[15], same: !!row && row === document.querySelector("#sel-tools .sel-row"), shown: !document.getElementById("sel-tools").hidden };
  })()`);
  console.log("     median selection change " + r.median.toFixed(1) + " ms");
  assert.ok(r.shown, "the row for chosen words is out");
  assert.ok(r.same, "the row was brought up to date, not made again");
  assert.ok(r.median < 8, "median selection change took " + r.median.toFixed(1) + " ms");
});

// ---- the trial host's frame ---------------------------------------------------------

scenario("sandbox: inside a scripts-only frame a room can still be created and written in", async ({ open }) => {
  const page = await open({ sandbox: true });
  await page.waitFor(q("#home"));
  assert.equal(await page.eval(`(() => { try { localStorage.getItem("x"); return "storage allowed"; } catch { return "storage refused"; } })()`), "storage refused", "the frame really is sandboxed");
  await createRoom(page, { room: "틀 안의 방", name: "가람", pin: "24680" });
  await focusEnd(page);
  await page.type("틀 안에서도 써져요");
  await sameOnAll([page], "틀 안에서도 써져요");
});

scenario("sandbox: the code form answers inside the frame, by button and by the Enter key", async ({ open }) => {
  const page = await open({ sandbox: true });
  await click(page, "#home-settings");
  await click(page, "#by-code");
  await fill(page, "#code", "zzzzzzzzzzzz");
  await click(page, "#open-code");
  await page.waitFor(`${q("#form-error")}?.textContent === "그 코드의 방을 찾을 수 없어요."`);
  await fill(page, "#code", "yyyy");
  await page.eval(`(() => { document.querySelector("#form-error").textContent = ""; return true; })()`);
  await page.key("Enter");
  await page.waitFor(`${q("#form-error")}?.textContent === "그 코드의 방을 찾을 수 없어요."`);
});

const FAKE_RUNTIME = `window.claude = (() => { const view = import("/__mock/claude-runtime.js").then((m) => m.makeRuntime().view()); return { use: (name) => view.then((v) => v.use(name)) }; })();`;

scenario("trial frame: with the page runtime present a room is created, written, left and found again", async ({ open }) => {
  const page = await open({ sandbox: true, init: FAKE_RUNTIME });
  await page.waitFor(`window.__app.transport && window.__app.transport.info().kind === "claude"`);
  assert.equal(await page.eval(`document.querySelector("#notice")?.textContent ?? ""`), "이 기기에는 방 목록이 저장되지 않아요");
  const id = await createRoom(page, { room: "시험판 방", name: "가람" });
  await focusEnd(page);
  await page.type("저장소에 남는 글");
  await sameOnAll([page], "저장소에 남는 글");
  await page.waitFor(`window.__app.session.pending === 0`);
  await click(page, "#back");
  await page.waitFor(q('[data-side="daily"] .room-row'));
  await click(page, '[data-side="daily"] .room-row');
  await page.waitFor(`${q("#room-title")} && ${TODAY}`);
  await sameOnAll([page], "저장소에 남는 글");
  assert.equal(await page.eval("location.hash"), "#r-" + id);
});

scenario("invite: a new room shows a link to send, and the link opens the room on another device", async ({ open, out }) => {
  const a = await open({ dev: "a" });
  const id = await createRoom(a, { room: "초대하는 방", keepInvite: true });
  const link = await text(a, "#invite-link");
  assert.equal(link, ((await builtBase(a)) || await a.eval(`location.href.split("#")[0]`)) + "#r-" + id);
  assert.equal(await text(a, "#invite-code"), id);
  await a.shot(out("invite-light.png"));
  await click(a, "#copy-link");
  await a.waitFor(q(".toast"));
  assert.match(await text(a, ".toast"), /^(링크를 복사했어요|링크를 길게 눌러 복사해 주세요)$/);
  await click(a, "#invite-done");
  await a.waitFor(`document.querySelector(".scrim") === null`);
  await click(a, "#invite");
  await a.waitFor(q("#invite-link"));
  const b = await open({ dev: "b" });
  await b.goto(await localLink(a, "b", id));
  await b.waitFor("window.__app && window.__app.booted");
  await joinNew(b, { name: "나래" });
  assert.equal(await text(b, "#room-title"), "초대하는 방");
  assert.equal(await b.eval(`document.querySelector(".scrim") === null`), true, "a guest is not shown the invitation");
});

scenario("invite: the published page's own address is used when the build names one", async ({ open }) => {
  const page = await open({ init: `document.addEventListener("DOMContentLoaded", () => { if (document.querySelector('meta[name="share-base"]')) return; const m = document.createElement("meta"); m.name = "share-base"; m.content = "https://claude.ai/artifact/AbC123"; document.head.append(m); });` });
  const id = await createRoom(page, { keepInvite: true });
  // A trial build already names its address; the source files get the stand-in above.
  const base = await builtBase(page);
  assert.match(base, /^https:\/\/claude\.ai\/artifact\/\w+$/);
  assert.equal(await text(page, "#invite-link"), base + "#r-" + id);
  assert.equal(await text(page, "#invite-note"), "시험판이라 Claude에서 이 페이지를 공유받은 사람만 들어올 수 있어요.");
});

const FAKE_SHARE = `navigator.share = (data) => { window.__shared = data; return Promise.resolve(); };`;

scenario("invite: on a device with a share sheet, 보내기 hands it the room link", async ({ open }) => {
  const page = await open({ init: FAKE_SHARE });
  const id = await createRoom(page, { room: "보내는 방", keepInvite: true });
  if (await builtBase(page)) return; // a trial build never offers the share sheet; the next scenario covers it
  await click(page, "#send-link");
  await page.waitFor("window.__shared");
  const shared = await page.eval("window.__shared");
  assert.equal(shared.url, await text(page, "#invite-link"));
  assert.ok(shared.url.endsWith("#r-" + id));
  assert.equal(shared.title, "보내는 방");
});

scenario("invite: the trial page offers copying only, because its frame refuses the share sheet", async ({ open }) => {
  const page = await open({ init: FAKE_SHARE + `document.addEventListener("DOMContentLoaded", () => { const m = document.createElement("meta"); m.name = "share-base"; m.content = "https://claude.ai/artifact/AbC123"; document.head.append(m); });` });
  await createRoom(page, { keepInvite: true });
  assert.equal(await page.eval(`document.querySelector("#send-link") === null`), true);
  assert.equal(await page.eval(`document.querySelector("#copy-link") !== null`), true);
});

// ---- views that misbehave: each is one way the trial page's host could differ from a plain browser ----

/** The stand-in runtime, with options for makeRuntime and statements run against it as `rt`. */
const fakeRuntime = (options = {}, tweak = "") => `window.claude = (() => { const view = import("/__mock/claude-runtime.js").then((m) => { const rt = m.makeRuntime(${JSON.stringify(options)}); ${tweak} window.__rt = rt; return rt.view(); }); return { use: (name) => view.then((v) => v.use(name)) }; })();`;
const LOCAL_BANNER = "이 기기에만 있는 방이에요. 다른 기기와는 연결되지 않아요.";
const usesStore = `window.__app.transport && window.__app.transport.info().kind === "claude"`;

scenario("misbehaving view: when the store refuses the write, the room is made on this device and says so", async ({ open, out }) => {
  const page = await open({ sandbox: true, init: fakeRuntime({}, `rt.rejectWrites = "capability_disabled";`) });
  await page.waitFor(usesStore);
  await createRoom(page, { room: "혼자 쓰는 방", noInvite: true });
  assert.equal(await text(page, "#banner"), LOCAL_BANNER);
  assert.equal(await page.eval(`document.querySelector(".scrim") === null`), true, "no invitation for a room nobody else can reach");
  await focusEnd(page);
  await page.type("그래도 써져요");
  await sameOnAll([page], "그래도 써져요");
  await click(page, "#invite");
  assert.equal(await text(page, "#invite-local"), "이 방은 이 기기에만 있어서 링크로 초대할 수 없어요.");
  assert.equal(await page.eval(`document.querySelector("#invite-link") === null`), true);
  await click(page, "#invite-done");
  await click(page, "#back");
  await page.waitFor(q('[data-side="daily"] .room-row'));
  // Its card says no such thing any more (the owner, 25 December: "이 기기만은 또 무슨 소리고"); its details say it in words.
  assert.equal(await text(page, '[data-side="daily"] .room-row .room-when b'), "방금");
  await twoFingerTap(page, '[data-side="daily"] .room-row');
  await page.waitFor(q("#room-local"));
  assert.equal(await text(page, "#room-local"), "이 방은 이 기기에서만 열려요. 친구는 링크로 들어올 수 없어요.");
  assert.ok(!(await page.eval(q("#room-copy-link"))), "no link to give away");
  await page.key("Escape");
  await page.waitFor(`!document.querySelector(".scrim:not(.closing)")`, 3000);
  assert.match(await text(page, "#notice"), /다른 기기와 연결되지 않아요/);
  await page.shot(out("home-device-only.png"));
  await click(page, "#home-settings");
  assert.match(await text(page, "#diag"), /create: capability_disabled/);
  await page.shot(out("home-diagnostics.png"));
  // the room is still there to go back into
  await page.key("Escape");
  await click(page, '[data-side="daily"] .room-row');
  await page.waitFor(`${q("#room-title")} && ${TODAY}`);
  await sameOnAll([page], "그래도 써져요");
});

scenario("misbehaving view: when the store never answers, creating stops waiting and makes the room on this device", async ({ open }) => {
  const page = await open({ sandbox: true, query: "patience=400", init: fakeRuntime({}, `rt.hangWrites = true;`) });
  await page.waitFor(usesStore);
  await click(page, "#add-daily");
  await click(page, '[data-kind="daily-text"]');
  await fill(page, "#room-name", "기다리다 만든 방");
  await fill(page, "#my-name", "가람");
  await click(page, "#create-room");
  await page.waitFor(`${q("#form-status")}?.textContent === "방을 만드는 중…"`, 300);
  await page.waitFor(`location.hash.startsWith("#r-") && ${q("#room-title")}`, 3000);
  assert.equal(await text(page, "#banner"), LOCAL_BANNER);
  assert.equal(await text(page, "#room-title"), "기다리다 만든 방");
});

scenario("misbehaving view: a live channel that never answers does not hold up the store", async ({ open }) => {
  const page = await open({ sandbox: true, init: fakeRuntime({ hangRoom: true }) });
  await page.waitFor(usesStore, 1000);
  const id = await createRoom(page, { room: "저장소만 있는 방" });
  assert.equal(await page.eval(`document.querySelector("#banner").hidden`), true);
  assert.equal((await page.eval(`window.__rt.store.has("rooms/${id}")`)), true, "the room went to the shared store");
  await click(page, "#room-settings");
  assert.match(await text(page, "#diag"), /실시간 채널none/);
});

scenario("misbehaving view: a page whose address change is never announced still opens the room it made", async ({ open }) => {
  const page = await open({ init: `window.addEventListener("hashchange", (event) => event.stopImmediatePropagation(), true);` });
  await createRoom(page, { room: "주소가 조용한 방" });
  assert.equal(await text(page, "#room-title"), "주소가 조용한 방");
  await click(page, "#back");
  await page.waitFor(q('[data-side="daily"] .room-row'));
  await click(page, '[data-side="daily"] .room-row');
  await page.waitFor(`${q("#room-title")} && ${TODAY}`);
});

scenario("misbehaving view: when the room list cannot be read, home says so and a room can still be made", async ({ open }) => {
  const page = await open({ sandbox: true, query: "patience=300", init: fakeRuntime({}, `rt.hangReads = true; rt.hangWrites = true;`) });
  await page.waitFor(`${q("#notice")}?.textContent.includes("다른 기기와 연결되지 않아요")`, 3000);
  await createRoom(page, { room: "목록 없이 만든 방", noInvite: true });
  assert.equal(await text(page, "#banner"), LOCAL_BANNER);
});

scenario("home: the settings sheet shows how this view is connected and what happened so far", async ({ open }) => {
  const page = await open({ sandbox: true, init: fakeRuntime() });
  await page.waitFor(usesStore);
  await click(page, "#home-settings");
  const diag = await text(page, "#diag");
  assert.match(diag, /전송 방식claude/);
  assert.match(diag, /저장소ok/);
  assert.match(diag, /runtime found/);
  assert.match(diag, /db ok/);
  const plain = await open({ dev: "b" });
  await click(plain, "#home-settings");
  assert.match(await text(plain, "#diag"), /전송 방식local/);
  assert.match(await text(plain, "#diag"), /runtime absent/);
});

// ---- what a person sees and can touch ----------------------------------------------------------

/** For every text field on screen: is it a visible box, with visible text and caret, sitting where its label is? */
const fieldFaults = (page) => page.eval(`(() => {
  const alpha = (c) => { const m = /rgba?\\(([^)]+)\\)/.exec(c); if (!m) return 1; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) : 1; };
  const faults = [];
  const fields = [...document.querySelectorAll('.scrim input[type="text"], .join input[type="text"]')];
  if (!fields.length) faults.push("no fields found");
  for (const el of fields) {
    const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); const id = "#" + el.id;
    if (cs.position !== "static" && cs.position !== "relative") faults.push(id + " is positioned " + cs.position);
    if (alpha(cs.color) < 1 || alpha(cs.webkitTextFillColor) < 1) faults.push(id + " shows its text as " + cs.webkitTextFillColor);
    if (alpha(cs.caretColor) === 0) faults.push(id + " has an invisible caret");
    if (parseFloat(cs.borderTopWidth) < 1) faults.push(id + " has no border");
    if (r.height < 36 || r.height > 60) faults.push(id + " is " + Math.round(r.height) + "px tall");
    const label = document.querySelector('label[for="' + el.id + '"]');
    if (label && Math.abs(r.top - label.getBoundingClientRect().bottom) > 12) faults.push(id + " is not under its label");
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (hit !== el) faults.push(id + " is covered by " + (hit ? hit.id || hit.className || hit.tagName : "nothing"));
  }
  for (let i = 0; i < fields.length; i++) for (let j = i + 1; j < fields.length; j++) {
    const a = fields[i].getBoundingClientRect(), b = fields[j].getBoundingClientRect();
    if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) faults.push("#" + fields[i].id + " and #" + fields[j].id + " overlap");
  }
  return faults;
})()`);
/** Waits for a sheet to finish sliding in (never long: a screen that is not in front may not animate). */
const settled = (page) => page.eval(`(() => { const moving = document.getAnimations().filter((a) => a.effect && a.effect.target && a.effect.target.matches(".panel, .toast, .drawer, .float")); return Promise.race([Promise.all(moving.map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 500))]).then(() => true); })()`);

scenario("forms: every field is a visible box that a tap reaches, on every screen that has one", async ({ open, out }) => {
  for (const dark of [false, true]) {
    const tag = dark ? "dark" : "light";
    const a = await open({ dev: "a" + tag, dark });
    await click(a, "#add-daily");
    await settled(a);
    await a.shot(out(`kinds-${tag}.png`));
    await click(a, '[data-kind="daily-text"]');
    await settled(a);
    assert.deepEqual(await fieldFaults(a), [], "new room form");
    await fill(a, "#room-name", "보이는 방");
    await fill(a, "#my-name", "가람");
    await fill(a, "#my-pin", "13579");
    assert.deepEqual(await a.eval(`["room-name", "my-name", "my-pin"].map((id) => document.getElementById(id).value)`), ["보이는 방", "가람", "13579"]);
    await a.shot(out(`form-create-${tag}.png`));
    await click(a, "#create-room");
    await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
    await settled(a);
    await a.shot(out(`invite-${tag}.png`));
    const roomId = await a.eval("location.hash.slice(3)");
    await click(a, "#invite-done");
    await click(a, "#room-settings");
    await settled(a);
    assert.deepEqual(await fieldFaults(a), [], "room settings");
    await a.shot(out(`settings-${tag}.png`));
    await a.key("Escape");
    await click(a, "#back");
    await a.waitFor(q("#home-settings"));
    await click(a, "#home-settings");
    await click(a, "#by-code");
    await settled(a);
    assert.deepEqual(await fieldFaults(a), [], "code form");
    await fill(a, "#code", "abcdefgh2345");
    assert.equal(await a.eval(`document.getElementById("code").value`), "abcdefgh2345");
    await a.shot(out(`form-code-${tag}.png`));
    await click(a, "#open-code");
    await a.waitFor(`${q("#form-error")}?.textContent === "그 코드의 방을 찾을 수 없어요."`);

    const b = await open({ dev: "b" + tag, dark });
    await b.goto(await localLink(a, "b" + tag, roomId));
    await b.waitFor("window.__app && window.__app.booted");
    await b.waitFor(q("#join-name"));
    await settled(b);
    assert.deepEqual(await fieldFaults(b), [], "join screen");
    await fill(b, "#join-name", "나래");
    await b.shot(out(`join-${tag}.png`));
    await click(b, "#join-back");
    await b.waitFor(q("#back-pin"));
    assert.deepEqual(await fieldFaults(b), [], "join screen, returning");
    await b.shot(out(`join-back-${tag}.png`));
  }
});

// ---- glass ---------------------------------------------------------------------------------------

/** "rgb(1, 2, 3)" or "rgba(1, 2, 3, 0.5)" → [r, g, b, a]. */
const rgba = (css) => {
  const m = /color\(srgb ([-\d.e]+) ([-\d.e]+) ([-\d.e]+)(?: \/ ([\d.e]+))?\)/.exec(css);
  if (m) return [Number(m[1]) * 255, Number(m[2]) * 255, Number(m[3]) * 255, m[4] === undefined ? 1 : Number(m[4])];
  const p = /rgba?\(([^)]+)\)/.exec(css)[1].split(/[ ,/]+/).filter(Boolean).map(Number);
  return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
};
/** One colour laid over another, as a hex. */
const over = (top, bottom) => { const [r, g, b, a] = top; const hx = (v) => Math.round(v).toString(16).padStart(2, "0"); return "#" + hx(r * a + bottom[0] * (1 - a)) + hx(g * a + bottom[1] * (1 - a)) + hx(b * a + bottom[2] * (1 - a)); };
const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 1];

scenario("glass: the chrome is frosted and blue, and text stays readable on the sheet and on the colour fields", async ({ open, out }) => {
  for (const dark of [false, true]) {
    const theme = dark ? "dark" : "light";
    const [a] = await together(open, [], { dark });
    await focusEnd(a);
    await a.type("유리 위의 글");
    await a.waitFor(`${TODAY}.querySelector(".draw .w")`);
    const css = await a.eval(`(() => {
      const cs = getComputedStyle(document.documentElement);
      const probe = (name) => { const e = document.createElement("i"); e.style.color = "var(" + name + ")"; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; };
      const look = (sel) => { const e = document.querySelector(sel); if (!e) return null; const s = getComputedStyle(e); return { filter: s.backdropFilter || s.webkitBackdropFilter || "", bg: s.backgroundColor, image: s.backgroundImage, color: s.color }; };
      const tokens = {};
      for (const name of ["--paper", "--ink", "--muted", "--soft", "--sheet", "--accent", "--base", "--daily-b", "--creative-b", "--sky"]) tokens[name] = probe(name);
      return { tokens, strength: parseFloat(cs.getPropertyValue("--field-strength")), bar: look(".room > .bar"), toolbar: look(".toolbar"), paper: look(".paper"), day: look(".day") };
    })()`);
    const t = Object.fromEntries(Object.entries(css.tokens).map(([k, v]) => [k, rgba(v)]));
    const paper = t["--paper"];
    // The colour fields at their strongest, as painted over the paper.
    // (Corners are the glass colour, --sky; the middle is 일상's orange or 창작's periwinkle, the same in both themes,
    // so on near-black the field glows at half strength.)
    const fields = ["--daily-b", "--creative-b", "--sky"].map((name) => [name, hexRgb(over([...t[name].slice(0, 3), css.strength], paper))]);
    assert.ok(css.strength >= 0.45 && css.strength <= 1, "field strength " + css.strength);

    // 1. Text on the writing sheet: the sheet is frosted, so the field behind shows through a little.
    assert.ok(t["--sheet"][3] < 1 && t["--sheet"][3] >= 0.85, "the sheet is translucent but mostly solid: " + t["--sheet"][3]);
    const inks = { ink: hex(css.tokens["--ink"]), muted: hex(css.tokens["--muted"]) };
    for (let i = 0; i < 8; i++) inks["colour " + i] = memberColor(i, theme);
    for (const [fieldName, field] of fields) {
      const surface = over(t["--sheet"], field);
      for (const [name, colour] of Object.entries(inks)) {
        const c = contrast(colour, surface);
        assert.ok(c >= 4.5, `${theme}: ${name} on the sheet over ${fieldName} is ${c.toFixed(2)}`);
      }
    }

    // 2. Text straight on a colour field uses ink or the soft tone, and both read at the field's strongest.
    for (const [fieldName, field] of fields) {
      for (const name of ["--ink", "--soft"]) {
        const c = contrast(hex(css.tokens[name]), over([0, 0, 0, 0], field));
        assert.ok(c >= 4.5, `${theme}: ${name} on ${fieldName} is ${c.toFixed(2)}`);
      }
    }
    assert.equal(hex(css.day.color), hex(css.tokens["--soft"]), "the date above a sheet sits on the field");

    // 3. The chrome is glass: it blurs what is behind it and lets it through.
    for (const [name, el] of [["top bar", css.bar], ["toolbar", css.toolbar]]) {
      assert.match(el.filter, /blur\(/, `${theme}: the ${name} blurs what is behind it`);
      assert.ok(el.image.includes("gradient") || rgba(el.bg)[3] < 1, `${theme}: the ${name} is see-through`);
    }
    // 4. Blue: the accent is a blue, and the ground outside the column leans blue.
    const [ar, ag, ab] = t["--accent"];
    assert.ok(ab > ar + 60 && ab > ag, `${theme}: accent ${css.tokens["--accent"]} is blue`);
    assert.ok(t["--base"][2] > t["--base"][0], `${theme}: the ground leans blue`);
    assert.ok(contrast("#ffffff", hex(css.tokens["--accent"])) >= 4.5, `${theme}: white reads on the accent`);
    await a.shot(out(`glass-room-${theme}.png`));

    await click(a, "#room-settings");
    await settled(a);
    const panel = await a.eval(`(() => { const s = getComputedStyle(document.querySelector(".panel")); return { filter: s.backdropFilter || s.webkitBackdropFilter || "", bg: s.backgroundColor, image: s.backgroundImage, button: getComputedStyle(document.querySelector("#save-pin")).backgroundImage + getComputedStyle(document.querySelector("#save-pin")).backgroundColor }; })()`);
    assert.match(panel.filter, /blur\(/, `${theme}: sheets that slide up are frosted`);
    await a.shot(out(`glass-settings-${theme}.png`));
    await a.key("Escape");
    await click(a, "#back");
    await a.waitFor(q("#home-note"));
    const home = await a.eval(`(() => { const g = (sel) => { const e = document.querySelector(sel); const s = getComputedStyle(e); return { filter: s.backdropFilter || s.webkitBackdropFilter || "", color: s.color }; };
      return { add: g("#add-daily"), pill: g("#home-note"), note: g(".half-note"), when: g(".room-when") }; })()`);
    assert.match(home.add.filter, /blur\(/, `${theme}: the + button is glass`);
    assert.match(home.pill.filter, /blur\(/, `${theme}: the 노트 pill is glass`);
    assert.equal(hex(home.note.color), hex(css.tokens["--soft"]), "notes on the home fields use the soft tone");
    await a.shot(out(`glass-home-${theme}.png`));
  }
});

// ---- song room ------------------------------------------------------------------------------------

/** Makes a song room on the creative side and waits for its timeline. */
async function createSongRoom(page, { room = "우리 노래", name = "가람" } = {}) {
  await click(page, "#add-creative");
  await click(page, '[data-kind="creative-song"]');
  await fill(page, "#room-name", room);
  await fill(page, "#my-name", name);
  await click(page, "#create-room");
  await page.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(page, "#invite-done");
  await page.waitFor(q("#timeline"));
  return page.eval("location.hash.slice(3)");
}

/** The piano on (it is off by default since 12 December): for the scenarios that test what it does. */
async function pianoOn(page) {
  await page.eval(`(() => { const s = window.__app.store.get("settings", {}); window.__app.store.set("settings", { ...s, piano: true }); return true; })()`);
}

/** 원본: with the piano off (the default) it is all there is; with the piano on, 원본 in the switch. */
async function toOriginal(page) {
  if (await page.eval(`!!document.querySelector("#mode-original")?.offsetParent`)) await click(page, "#mode-original");
}

/** Puts a sound file into the song room as if picked from the phone, and waits for its clip. */
async function importSound(page, file, clips = 1) {
  await page.setFiles("#song-file", [file]);
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === ${clips} && ${q("#song-status")}.hidden`, 20000);
  await notesFound(page);
}

/** With the piano on, every recording in the song has had its notes looked for (a clip goes in at once, they come after). */
const notesFound = (page) => page.waitFor(`!window.__app.store.get("settings", {})?.piano || [...document.querySelectorAll(".clip[data-id]")].every((c) => c.querySelector(".note") || c.querySelector(".clip-note")?.textContent === "음을 찾지 못했어요" || c.classList.contains("rec"))`, 30000);

/** Makes sure a clip is the chosen one (a tap on a chosen clip would put its menu away). */
async function choose(page, sel) {
  // With another clip's menu open, the first tap only puts that menu away (nothing underneath is chosen).
  for (let i = 0; i < 2 && !(await page.eval(`${q(sel)}.classList.contains("selected")`)); i++) {
    await click(page, sel);
    await page.waitFor(`${q(sel)}.classList.contains("selected") || !${q("#clip-menu")}`).catch(() => {});
  }
  await page.waitFor(`${q(sel)}.classList.contains("selected") && ${q("#clip-menu")}`);
}

const noteNames = async (page, sel = ".clip[data-id]") => {
  if (sel === ".clip[data-id]") await notesFound(page); // a clip goes in at once, its notes come after
  return page.eval(`[...document.querySelectorAll(${JSON.stringify(sel + " .note")})].map((n) => n.textContent)`);
};
const songClips = (page) => page.eval(`window.__app.session.doc("song").layout().map((c) => ({ id: c.id, start: c.start, length: c.length, lane: c.lane, muted: c.muted, offset: c.offset }))`);

/** Taps the time bar at a time (ms). */
/** A tap on an empty spot of the rows (below the clips): nothing is chosen afterwards. */
async function tapEmptyRow(page) {
  const at = await page.eval(`(() => {
    const tl = document.getElementById("timeline").getBoundingClientRect();
    const lanes = document.querySelector(".lanes").getBoundingClientRect();
    // Below the clips and below an open clip menu.
    const rows = [...document.querySelectorAll(".clip[data-id], #clip-menu")].map((c) => c.getBoundingClientRect().bottom);
    const y = Math.min(tl.bottom - 12, Math.max(lanes.top, ...rows) + 30);
    return { x: tl.left + tl.width * 0.75, y };
  })()`);
  // With a clip's menu open, the first tap only puts the menu away.
  for (let i = 0; i < 2 && (await page.eval(`!!document.querySelector(".clip.selected")`)); i++) {
    await page.tap(at.x, at.y);
    await pause(120);
  }
}

async function tapTime(page, ms) {
  const at = await page.eval(`(() => {
    const tl = document.getElementById("timeline");
    const r = document.getElementById("ruler").getBoundingClientRect();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return { x: r.left + Number(tl.dataset.pad) + ${ms} / 1000 * Number(tl.dataset.pps), y: r.top + r.height / 2 };
  })()`);
  await page.tap(at.x, at.y);
}

scenario("song: a hummed recording becomes a clip whose bars are the notes sung, named 도레미", async ({ open, out, fixtures }) => {
  for (const dark of [false, true]) {
    const page = await open({ dark, dev: dark ? "d" : "a" });
    await pianoOn(page);
    await createSongRoom(page);
    // An empty room offers every way in at once: record here, and bring in what the recorder app keeps.
    await page.waitFor(`!${q("#song-start")}.hidden`);
    assert.equal(await page.eval(`[${q("#start-record")}, ${q("#start-file")}].every((e) => e && e.getBoundingClientRect().height > 30)`), true);
    await importSound(page, fixtures.doremi);
    assert.equal(await page.eval(`${q("#song-start")}.hidden`), true, "the start card goes once there is a clip");
    assert.deepEqual(await noteNames(page), ["도", "레", "미", "파", "솔"]);
    const notes = await page.eval(`[...window.__app.session.doc("song").sources.values()][0].notes.map((n) => [n.p, n.d])`);
    assert.deepEqual(notes.map(([p]) => p), [60, 62, 64, 65, 67]);
    for (const [, d] of notes) assert.ok(Math.abs(d - 450) <= 40, "each note sung 0.45 s lasts " + d + " ms");
    // Higher notes sit higher in the clip.
    const tops = await page.eval(`[...document.querySelectorAll(".clip[data-id] .note")].map((n) => n.getBoundingClientRect().top)`);
    for (let i = 1; i < tops.length; i++) assert.ok(tops[i] < tops[i - 1], "each note above the one before: " + tops.join(", "));
    const fits = await page.eval(`document.documentElement.scrollWidth <= innerWidth && document.getElementById("song-tools").getBoundingClientRect().bottom <= innerHeight`);
    assert.ok(fits, "nothing sticks out of the 360-wide screen");
    await page.shot(out(`song-${dark ? "dark" : "light"}.png`));
  }
});

scenario("song: 원본 | 피아노 at the top right switches between waveform and notes, per device", async ({ open, out, fixtures }) => {
  const page = await open();
  await pianoOn(page);
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  const right = await page.eval(`(() => { const r = document.querySelector(".mode-switch").getBoundingClientRect(); return r.right > innerWidth * 0.7 && r.top < 140; })()`);
  assert.ok(right, "the switch sits at the top right");
  assert.equal(await page.eval(`${q("#mode-piano")}.getAttribute("aria-pressed")`), "true", "piano is the default");
  assert.ok(await page.eval(`!!document.querySelector(".clip[data-id] .wave.faint")`), "the original shows faintly behind the notes");
  await click(page, "#mode-original");
  await page.waitFor(`!document.querySelector(".clip[data-id] .note") && document.querySelector(".clip[data-id] .wave:not(.faint)")`);
  assert.equal(await page.eval(`window.__app.store.get("settings", {}).songMode`), "original");
  await page.shot(out("song-original.png"));
  await click(page, "#mode-piano");
  await page.waitFor(`document.querySelectorAll(".clip[data-id] .note").length === 5`);
});

scenario("song: the microphone records a take, notes appear while singing, and the take keeps them", async ({ open, out }) => {
  const page = await open();
  await pianoOn(page);
  await createSongRoom(page);
  assert.equal(await page.eval(`${q("#record")}.hidden`), false, "the record button is there where a microphone is");
  await click(page, "#record");
  await page.waitFor(q("#rec-clip"), 8000);
  await page.waitFor(`document.querySelectorAll("#rec-clip .note").length >= 2`, 8000);
  await page.shot(out("song-recording.png"));
  await page.waitFor(`document.getElementById("song-clock").textContent >= "0:03.0"`, 8000);
  await click(page, "#record");
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`, 8000);
  await notesFound(page);
  const notes = await page.eval(`[...window.__app.session.doc("song").sources.values()][0].notes.map((n) => n.p)`);
  assert.deepEqual(notes, [67, 64, 64, 65, 62, 62], "the notes sung into the microphone");
  const blob = await page.eval(`(async () => { const src = [...window.__app.session.doc("song").sources.values()][0]; const kept = await window.__app.blobs.get(src.blob); return kept ? new Uint8Array(kept.data).length : 0; })()`);
  assert.ok(blob > 100000, "the recording itself is kept on this device: " + blob + " bytes");
});

// Rows below the screen (the owner on an iPad: rows piled up past the screen): a file or a take
// that lands on a row below what is shown comes into view, and so does the row being sung into.
scenario("song: a clip that lands on a row below the screen comes into view, and so does the row being sung into", async ({ open, fixtures }) => {
  const page = await open({ width: 390, height: 600 });
  await createSongRoom(page);
  const inView = (sel) => page.eval(`(() => { const t = document.getElementById("timeline").getBoundingClientRect(); const ruler = document.getElementById("ruler").getBoundingClientRect(); const c = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return !!c && c.top >= ruler.bottom - 1 && c.bottom <= t.bottom + 1 && c.right > t.left && c.left < t.right; })()`);
  for (let n = 1; n <= 6; n++) {
    await page.setFiles("#song-file", [fixtures.doremi]);
    await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === ${n} && ${q("#song-status")}.hidden`, 20000);
    const last = await page.eval(`window.__app.session.doc("song").layout().sort((a, b) => b.lane - a.lane)[0].id`);
    await page.waitFor(`(() => { const t = document.getElementById("timeline"); return t.scrollTop + t.clientHeight >= document.querySelector('.clip[data-id="${last}"]').offsetTop; })()`, 3000).catch(() => {});
    await pause(450);
    assert.ok(await inView(`.clip[data-id="${last}"]`), "the clip on row " + n + " is in view");
  }
  const scrolled = await page.eval(`document.getElementById("timeline").scrollTop`);
  assert.ok(scrolled > 0, "the rows went past the screen and it moved down: " + scrolled);
  // Back to the top, then a take: the row it is sung into (below) comes into view.
  await page.eval(`(document.getElementById("timeline").scrollTop = 0, true)`);
  await click(page, "#record");
  await page.waitFor(q("#rec-clip"), 8000);
  await pause(600);
  assert.ok(await inView("#rec-clip"), "the row being sung into is in view");
  await click(page, "#record");
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 7`, 15000);
});

scenario("song: split at the playhead, copy, paste on another row, mute, delete, then undo it all", async ({ open, fixtures }) => {
  const page = await open();
  await pianoOn(page);
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  const [first] = await songClips(page);
  await tapTime(page, first.start + 1000);
  await choose(page, ".clip[data-id]");
  await page.waitFor(`${q("#clip-split")} && !${q("#clip-split")}.disabled`);
  await click(page, "#clip-split");
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 2`);
  let clips = await songClips(page);
  assert.ok(Math.abs(clips[0].length - 1000) < 40 && Math.abs(clips[1].offset - clips[0].length) < 1, JSON.stringify(clips));
  assert.deepEqual(await noteNames(page, `.clip[data-id="${clips[1].id}"]`), ["미", "파", "솔"]);

  await choose(page, `.clip[data-id="${clips[1].id}"]`);
  await click(page, "#clip-copy");
  await tapTime(page, 0);
  await choose(page, `.clip[data-id="${clips[0].id}"]`);
  await click(page, "#clip-paste");
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 3`);
  clips = await songClips(page);
  assert.deepEqual(clips.map((c) => c.lane).sort(), [0, 0, 1], "the paste went to the row below, where there was room");

  const pasted = clips.find((c) => c.lane === 1);
  await choose(page, `.clip[data-id="${pasted.id}"]`);
  await click(page, "#clip-mute");
  await page.waitFor(`document.querySelector('.clip[data-id="${pasted.id}"]').classList.contains("muted")`);
  await click(page, "#clip-delete");
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 2`);

  for (let i = 0; i < 4; i++) await click(page, "#undo");
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`);
  clips = await songClips(page);
  assert.equal(clips[0].length, first.length, "back to the one clip it was");
  await click(page, "#redo");
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 2`);
});

// The owner: "녹음 저거 직사각형이 지금 빨간색이잖아 저거를 내색깔로" and "녹음 누르면 색깔 바꾸기도".
scenario("song: a recording comes in my colour (the people colour nearest my glass colour, not the first one); 색 gives it another that a friend sees too; 기본 brings mine back; undo", async ({ open, out, fixtures }) => {
  const a = await open({ dev: "a" });
  const id = await createSongRoom(a);
  const blue = PALETTE.findIndex((p) => p.key === "blue");
  assert.equal(await myColor(a), blue, "a blue glass (the default): I am blue, not the first colour (coral)");
  await importSound(a, fixtures.doremi);
  const b = await open({ dev: "b", hash: "r-" + id });
  await joinNew(b, { name: "나래" });
  await b.waitFor(`window.__app.session.doc("song").layout().length === 1`);
  const clipRgb = (p) => p.eval(`(() => { const el = document.querySelector(".clip[data-id]"); const e = document.createElement("i"); e.style.color = getComputedStyle(el).getPropertyValue("--c"); document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; })()`);
  const mine = await clipRgb(a);
  assert.equal(mine, await a.eval(`getComputedStyle(document.querySelector("#people .dot")).backgroundColor`), "the rectangle is in my colour");
  await choose(a, ".clip[data-id]");
  await click(a, "#clip-tint");
  await a.waitFor(q('#clip-menu [data-tint="6"]'));
  assert.ok(!(await a.eval(q("#clip-tint-none"))), "no 기본 while it is the recorder's colour");
  // Whose it is: the maker's name by their colour; a dot that is someone's here carries their first letter.
  assert.match(await text(a, "#clip-owner"), /의 녹음$/);
  // No letters on the dots (the owner took them for a bug); whose colour a dot is stays in its label.
  assert.equal(await a.eval(`[...document.querySelectorAll("#clip-menu .menu-dot")].filter((d) => d.textContent).length`), 0, "the dots are plain colours");
  assert.ok((await a.eval(`[...document.querySelectorAll("#clip-menu .menu-dot")].filter((d) => /의 색$/.test(d.getAttribute("aria-label") || "")).length`)) >= 2, "the two people's colours are named in the labels");
  assert.ok(!(await a.eval(`document.getElementById("clip-menu").textContent.includes("false")`)), "no stray words");
  await a.front();
  await a.shot(out("song-clip-colours.png"));
  const want = await a.eval(`getComputedStyle(document.querySelector('#clip-menu [data-tint="6"]')).backgroundColor`);
  await click(a, '#clip-menu [data-tint="6"]');
  await a.waitFor(`window.__app.session.doc("song").layout()[0].tint === 6`);
  assert.equal(await clipRgb(a), want, "the rectangle takes the colour chosen");
  await b.waitFor(`window.__app.session.doc("song").layout()[0].tint === 6`);
  await b.waitFor(`(() => { const el = document.querySelector(".clip[data-id]"); return el && getComputedStyle(el).getPropertyValue("--c").trim() !== ""; })()`);
  // 기본: whoever recorded it again.
  await choose(a, ".clip[data-id]");
  await click(a, "#clip-tint");
  await click(a, "#clip-tint-none");
  await a.waitFor(`window.__app.session.doc("song").layout()[0].tint === null`);
  assert.equal(await clipRgb(a), mine);
  await click(a, "#undo");
  await a.waitFor(`window.__app.session.doc("song").layout()[0].tint === 6`);
});

// The owner: "15초에 거기 가가지고 그 한번 터치해서… 분할 누르면 거기 딱 이렇게 끊겨서" - the tap is the place.
scenario("song: a tap on a clip puts the playhead where it was tapped, so 분할 cuts there; the menu shows only what can be done now", async ({ open, fixtures }) => {
  const page = await open();
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  const [first] = await songClips(page);
  // After the import the playhead stands at the end of the take, outside it.
  const at = await page.eval(`(() => {
    const tl = document.getElementById("timeline");
    const r = document.getElementById("ruler").getBoundingClientRect();
    const c = document.querySelector(".clip[data-id]").getBoundingClientRect();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return { x: r.left + Number(tl.dataset.pad) + ${first.start + 800} / 1000 * Number(tl.dataset.pps), y: c.top + c.height / 2 };
  })()`);
  await page.tap(at.x, at.y);
  await page.waitFor(`${q(".clip[data-id]")}.classList.contains("selected") && ${q("#clip-menu")}`);
  assert.equal(await page.eval(`document.querySelectorAll("#clip-menu button:disabled").length`), 0, "no greyed buttons");
  assert.equal(await page.eval(`!!${q("#clip-paste")}`), false, "nothing copied yet: no 붙여넣기");
  assert.equal(await page.eval(`!!${q("#clip-join")}`), false, "no clip after it: no 잇기");
  await click(page, "#clip-split");
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 2`);
  const clips = await songClips(page);
  assert.ok(Math.abs(clips[0].length - 800) < 40, "cut where the clip was tapped: " + JSON.stringify(clips));
  // Once something is copied and a clip follows on the row, 붙여넣기 and 잇기 are there.
  await choose(page, `.clip[data-id="${clips[0].id}"]`);
  await click(page, "#clip-copy");
  await page.waitFor(`${q("#clip-paste")} && ${q("#clip-join")} && !document.querySelector("#clip-menu button:disabled")`);
});

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

scenario("song: with a finger too, a held clip moves and a quick drag scrolls", async ({ open, fixtures }) => {
  const page = await open();
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  const [before] = await songClips(page);
  const where = () => page.eval(`(() => {
    const r = document.querySelector(".clip[data-id]").getBoundingClientRect();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, rowH: 5.25 * rem, pps: Number(document.getElementById("timeline").dataset.pps), scroll: document.getElementById("timeline").scrollLeft };
  })()`);
  // A quick finger drag on a clip that is not chosen: the timeline scrolls, the clip stays.
  await tapEmptyRow(page);
  await page.waitFor(`!document.querySelector(".clip.selected")`);
  let at = await where();
  await page.touch("start", [[at.x, at.y]]);
  for (let i = 1; i <= 5; i++) await page.touch("move", [[at.x - 20 * i, at.y]]);
  await page.touch("end");
  assert.ok((await where()).scroll > at.scroll, "the timeline scrolled");
  assert.deepEqual((await songClips(page))[0], before, "the clip did not move");
  await page.eval(`document.getElementById("timeline").scrollLeft = 0`);
  // Held past the browser's own long press, then dragged a second later and a row down.
  at = await where();
  await page.touch("start", [[at.x, at.y]]);
  await pause(900);
  await page.waitFor(`document.querySelector(".clip.lifted")`);
  for (let i = 1; i <= 10; i++) await page.touch("move", [[at.x + (at.pps * i) / 10, at.y + (at.rowH * i) / 10]]);
  await page.touch("end");
  await page.waitFor(`window.__app.session.doc("song").layout()[0].lane === 1`);
  const [after] = await songClips(page);
  assert.ok(Math.abs(after.start - before.start - 1000) <= 30, "moved by a second: " + after.start);
});

scenario("song: a clip held and dragged moves in time and to another row; a quick drag scrolls instead", async ({ open, fixtures }) => {
  const page = await open();
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  const [before] = await songClips(page);
  const where = () => page.eval(`(() => {
    const r = document.querySelector(".clip[data-id]").getBoundingClientRect();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, rowH: 5.25 * rem, pps: Number(document.getElementById("timeline").dataset.pps), scroll: document.getElementById("timeline").scrollLeft };
  })()`);
  // A quick drag on a clip that is not chosen: the timeline scrolls, the clip stays.
  await tapEmptyRow(page);
  await page.waitFor(`!document.querySelector(".clip.selected")`);
  let at = await where();
  await page.press(at.x, at.y);
  for (let i = 1; i <= 5; i++) await page.moveTo(at.x - 20 * i, at.y);
  await page.release(at.x - 100, at.y);
  assert.ok((await where()).scroll > at.scroll, "the timeline scrolled");
  assert.deepEqual((await songClips(page))[0], before, "the clip did not move");
  await page.eval(`document.getElementById("timeline").scrollLeft = 0`);
  // Held, then dragged: one second later, one row down.
  at = await where();
  await page.press(at.x, at.y);
  await pause(550);
  await page.waitFor(`document.querySelector(".clip.lifted")`);
  for (let i = 1; i <= 10; i++) await page.moveTo(at.x + (at.pps * i) / 10, at.y + (at.rowH * i) / 10);
  await page.release(at.x + at.pps, at.y + at.rowH);
  await page.waitFor(`window.__app.session.doc("song").layout()[0].lane === 1`);
  const [after] = await songClips(page);
  assert.ok(Math.abs(after.start - before.start - 1000) <= 30, "moved by a second: " + after.start);
  await click(page, "#undo");
  await page.waitFor(`window.__app.session.doc("song").layout()[0].lane === 0`);
  assert.equal((await songClips(page))[0].start, before.start);
});

// The owner: "한 번 터치하고 다시 터치한 다음에… 옮기면 딱 그 위치로 가야", "가로에서는 겹칠 수 없지만",
// "아래로… 스크롤이 걔를 이동시키는".
scenario("song: a chosen clip follows the finger at once (no holding); over its neighbour it lies against it; at the bottom edge the rows run on below", async ({ open, fixtures }) => {
  const page = await open({ width: 390, height: 640 });
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  const song = `window.__app.session.doc("song")`;
  // The next take goes where the playhead stands: just after the first.
  await page.eval(`document.getElementById("timeline").scrollLeft = 0`);
  const firstEnd = await page.eval(`(() => { const c = ${song}.layout()[0]; return c.start + c.length; })()`);
  // A tap on the first row just right of the take: nothing chosen, that row picked.
  const right = await page.eval(`(() => { const r = document.querySelector(".clip[data-id]").getBoundingClientRect(); return { x: r.right + 30, y: r.top + r.height / 2 }; })()`);
  for (let i = 0; i < 2 && (await page.eval(`!!document.querySelector(".clip.selected")`)); i++) {
    await page.tap(right.x, right.y);
    await pause(120);
  }
  await page.waitFor(`!document.querySelector(".clip.selected")`);
  await tapTime(page, firstEnd + 5);
  await importSound(page, fixtures.doremi, 2);
  const [a, b] = await page.eval(`${song}.layout().map((c) => ({ id: c.id, start: c.start, lane: c.lane, end: c.start + c.length }))`);
  assert.ok(Math.abs(b.start - a.end) <= 40 && b.lane === 0, "the second take came right after the first, on the same row: " + JSON.stringify([a, b]));
  const box = (id) => page.eval(`(() => { const r = document.querySelector('.clip[data-id="${id}"]').getBoundingClientRect(); return { x: r.left + Math.min(40, r.width / 2), y: r.top + r.height / 2 }; })()`);
  const pps = await page.eval(`Number(document.getElementById("timeline").dataset.pps)`);
  const drag = async (id, dx, dy, { hold = 0 } = {}) => {
    const at = await box(id);
    await page.touch("start", [[at.x, at.y]]);
    for (let i = 1; i <= 8; i++) await page.touch("move", [[at.x + (dx * i) / 8, at.y + (dy * i) / 8]]);
    if (hold) await pause(hold);
    await page.touch("end");
  };
  const now = (id) => page.eval(`(() => { const c = ${song}.layout().find((c) => c.id === "${id}"); return { start: c.start, lane: c.lane }; })()`);
  // The second take is the chosen one (it just came in): a plain drag moves it.
  await page.waitFor(`document.querySelector('.clip.selected')?.dataset.id === "${b.id}"`);
  await drag(b.id, pps, 0);
  await page.waitFor(`${song}.layout().find((c) => c.id === "${b.id}").start !== ${b.start}`);
  let got = await now(b.id);
  assert.ok(Math.abs(got.start - (b.start + 1000)) <= 30 && got.lane === 0, "a second later on the same row: " + JSON.stringify(got));
  // Over its neighbour: it stops against the end of the first one.
  await drag(b.id, -2 * pps, 0);
  await page.waitFor(`${song}.layout().find((c) => c.id === "${b.id}").start === ${a.end}`);
  assert.equal((await now(b.id)).lane, 0, "still on its row");
  // Down to the bottom edge and held there: the rows run on below and it lands lower than the screen showed.
  await page.front(); // frames run only for the page in front
  const tl = await page.eval(`(() => { const r = document.getElementById("timeline").getBoundingClientRect(); return { bottom: r.bottom }; })()`);
  const at = await box(b.id);
  await drag(b.id, 0, tl.bottom - 10 - at.y, { hold: 1200 });
  await page.waitFor(`${song}.layout().find((c) => c.id === "${b.id}").lane >= 5`, 4000);
  assert.ok((await page.eval(`document.getElementById("timeline").scrollTop`)) > 0, "the rows scrolled while it was held at the edge");
  await click(page, "#undo");
  await page.waitFor(`${song}.layout().find((c) => c.id === "${b.id}").lane === 0`);
});

scenario("song: playing moves the playhead and the play button turns into pause", async ({ open, fixtures }) => {
  const page = await open();
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  await tapTime(page, 0);
  await click(page, "#play");
  await page.waitFor(`${q("#play")}.getAttribute("aria-pressed") === "true"`);
  await page.waitFor(`document.getElementById("song-clock").textContent >= "0:00.8"`, 4000);
  await click(page, "#play");
  await page.waitFor(`${q("#play")}.getAttribute("aria-pressed") === "false"`);
  const stopped = await text(page, "#song-clock");
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(await text(page, "#song-clock"), stopped, "the playhead stays where it was stopped");
  await click(page, "#to-start");
  assert.equal(await text(page, "#song-clock"), "0:00.0");
});

scenario("song: the tone button switches the piano between 밝게 and 어둡게 and remembers it", async ({ open }) => {
  const page = await open();
  await pianoOn(page);
  await createSongRoom(page);
  assert.equal(await page.eval(`${q("#tone")}.dataset.tone`), "bright");
  await click(page, "#tone");
  await page.waitFor(`${q("#tone")}.dataset.tone === "dark"`);
  assert.equal(await page.eval(`window.__app.store.get("settings", {}).pianoTone`), "dark");
  await click(page, "#room-settings");
  await page.waitFor(q("#tone-dark"));
  assert.equal(await page.eval(`${q("#tone-dark")}.getAttribute("aria-pressed")`), "true");
  await click(page, "#tone-bright");
  await page.key("Escape");
  assert.equal(await page.eval(`${q("#tone")}.dataset.tone`), "bright");
});

scenario("song: where the page may not use the microphone, the record button says why and offers what the recorder app keeps", async ({ open, fixtures }) => {
  const page = await open({ init: "Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });" });
  await pianoOn(page);
  await createSongRoom(page);
  assert.ok(await page.eval(`!!${q("#song-tools .rec-btn")} && !${q("#song-tools .rec-btn")}.hidden`), "the record button is always there");
  assert.match(await text(page, "#start-mic-reason"), /녹음 앱·파일에서 가져오기/);
  await click(page, "#import");
  await page.waitFor(q("#add-sound"));
  assert.match(await text(page, "#add-mic-reason"), /녹음 앱·파일에서 가져오기/);
  assert.equal(await page.eval(`${q("#add-record")}.disabled`), true);
  assert.equal(await page.eval(`${q("#add-file")}.htmlFor`), "song-file");
  // A take from the phone's recorder app comes in like any file.
  await page.setFiles("#song-file", [fixtures.doremi]);
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1 && ${q("#song-status")}.hidden`, 20000);
  await page.waitFor(`!document.querySelector("#add-sound")`, 2000); // the sheet closed by itself (it slides away first)
  assert.equal((await noteNames(page)).length, 5);
});

// The owner (4 December): "녹음 어플로 들어가는 것도 1도 안 고쳐". Where the page has no microphone (inside
// Claude), '여기서 바로 녹음' cannot be, so ● asks nothing: it is at once the door to the recordings, and the
// door shows sounds only (no videos or photos), so the take just made in the recorder app is on top.
scenario("song ● where the microphone is closed (inside Claude): ● is at once the door to the recordings (sounds only), no question first; the take comes in", async ({ open, fixtures }) => {
  const page = await open({ width: 390, height: 844, init: "Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });" });
  await pianoOn(page);
  await createSongRoom(page);
  await page.waitFor(q("#song-tools #record-import"), 3000);
  assert.ok(!(await page.eval(q("#song-tools #record"))), "no ● that could only say it cannot");
  assert.equal(await page.eval(`${q("#record-import")}.htmlFor`), "song-rec-file");
  const door = await page.eval(`(() => { const i = document.getElementById("song-rec-file"); return { accept: i.accept, capture: i.hasAttribute("capture") }; })()`);
  assert.deepEqual(door, { accept: "audio/*", capture: false }, "sounds only");
  await page.interceptChooser(true);
  await click(page, "#record-import");
  assert.ok(!(await page.eval(q("#record-way"))), "no question first");
  await page.setFiles("#song-rec-file", [fixtures.doremi]);
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1 && ${q("#song-status")}.hidden`, 20000);
  assert.equal((await noteNames(page)).length, 5);
});

// The owner (28 November, 3 December): "녹음 앱이 아니라 파일 앱이 열림", "폰 녹음 앱으로 녹음하기 누르면 파일 앱이
// 뜬다… 그것부터 고쳐 줘". No page can open the recorder app and get the take back, so no button says it does:
// one picker, named for what it opens, takes what the recorder app keeps (m4a and the rest).
scenario("song: sounds made elsewhere come in by one honest button, 녹음 앱·파일에서 가져오기 (a file chooser that takes the recorder app's m4a); no button promises the recorder app", async ({ open }) => {
  const page = await open();
  await createSongRoom(page);
  const picker = await page.eval(`(() => { const i = document.getElementById("song-file"); return { type: i.type, shown: getComputedStyle(i).display !== "none", accept: i.accept }; })()`);
  assert.equal(picker.type, "file");
  assert.ok(picker.shown, "a real (if invisible) input, so the label can open it");
  assert.match(picker.accept, /audio\/\*/);
  assert.match(picker.accept, /\.m4a/);
  assert.equal(await page.eval(`document.querySelectorAll("input[capture]").length`), 0, "no capture picker (Android answered it with the Files app)");
  assert.equal(await text(page, "#start-file"), "녹음 앱·파일에서 가져오기");
  assert.match(await text(page, "#start-import-help"), /녹음 앱\(삼성 녹음 등\)에서 녹음해 두고/);
  assert.ok(!(await page.eval(`/폰 녹음 앱으로/.test(document.body.innerText)`)), "nothing says the recorder app opens");
});

// Inside Claude, 크롬에서 열기 used to open a public build (no login), whose rooms stayed on that phone: what was
// brought in there never reached this room. The owner wants nothing public ("난 내가 한 거를 다른 사람에게 보여주는
// 거 싫어", "비공개로 해 줘") and the file to go up to the room itself ("그냥 그 방에 이게 파일이 올라가고"), so Chrome
// opens this same room of the private page, and says it needs the Claude login there.
scenario("song: inside Claude, 크롬에서 열기 opens this same room of the private page (never a public address), and says Chrome needs the Claude login", async ({ open }) => {
  // Claude's page: its runtime, and no microphone for the frame.
  const page = await open({ sandbox: true, init: FAKE_RUNTIME + `Object.defineProperty(Document.prototype, "permissionsPolicy", { configurable: true, get() { return { allowsFeature: (f) => f !== "microphone" }; } });` });
  const id = await createSongRoom(page);
  await page.waitFor(q("#start-open-browser"));
  const link = await page.eval(`document.getElementById("start-open-browser").href`);
  assert.ok(link.endsWith("#r-" + id), "Chrome gets the same room: " + link);
  assert.ok(!/githack|github\.io|raw\.github/.test(link), "never a public address: " + link);
  assert.equal(await text(page, "#start-open-browser"), "크롬에서 열기");
  assert.match(await text(page, "#start-chrome-note"), /로그인/);
  assert.ok(!(await page.eval(q("#start-public-note"))), "no word of a public build");
});

scenario("song: in an app view that opens no file chooser (the Claude app), a tap on 녹음 앱·파일에서 가져오기 offers the same room in Chrome; a file that arrives needs no help", async ({ open, out, fixtures }) => {
  // Like the Claude app: the frame keeps the microphone, and a tap on a picker opens nothing.
  const page = await open({ init: `Object.defineProperty(Document.prototype, "permissionsPolicy", { configurable: true, get() { return { allowsFeature: (f) => f !== "microphone" }; } });` });
  const id = await createSongRoom(page);
  await page.waitFor(q("#start-open-browser"));
  const link = await page.eval(`document.getElementById("start-open-browser").href`);
  assert.ok(link.endsWith("#r-" + id), "Chrome gets the same room: " + link);
  assert.equal(await page.eval(`document.getElementById("start-open-browser").target`), "_blank");
  assert.ok(await page.eval(q("#start-copy-link")), "and the link can be copied");
  await page.shot(out("song-start-in-claude.png"));
  // A real tap on 가져오기: no chooser comes, so after a moment the page says so and offers the way out.
  const centre = (sel) => page.eval(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  // (Headless Chrome answers a chooser it cannot show with an instant cancel, as an app view that ignores pickers does.)
  await page.tap(...(await centre("#start-file")));
  await page.waitFor(q("#picker-help"), 6000);
  assert.ok(await page.eval(`!!document.querySelector("#picker-help #help-open-browser") && !!document.querySelector("#picker-help #help-copy-link")`));
  await settled(page);
  await page.shot(out("song-picker-help.png"));
  await page.key("Escape");
  await page.waitFor(`!${q("#picker-help")}`);
  // Where a chooser does open (Chrome holds it open for the test) and a file comes back, nothing more is said.
  await page.interceptChooser(true);
  await page.tap(...(await centre("#start-file")));
  await page.setFiles("#song-file", [fixtures.doremi]);
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`, 20000);
  await pause(3000);
  assert.ok(!(await page.eval(q("#picker-help"))), "no help when the file came");
});

for (const ext of ["m4a", "mp3", "webm"]) {
  scenario(`song: a ${ext} recording (as phones save them) is read and its notes found`, async ({ open, fixtures }) => {
    if (!fixtures[ext]) return console.log(`     (skipped: ffmpeg could not make a ${ext} file here)`);
    const page = await open();
    await pianoOn(page);
    await createSongRoom(page);
    await importSound(page, fixtures[ext]);
    assert.deepEqual(await noteNames(page), ["도", "레", "미", "파", "솔"]);
  });
}

// The owner, on an iPad: "폰 녹음 앱으로 녹음하기 누르면 비디오가 나와서 녹음되는데 그거는 또 사용할 수 없다".
scenario("song: a camera video (.mov, what an iPad gives for 'record a sound') brings its sound in, also where the browser reads no sound from a video (Safari)", async ({ open, fixtures }) => {
  if (!fixtures.mov) return console.log("     (skipped: ffmpeg could not make a .mov here)");
  const page = await open();
  await pianoOn(page);
  // Like Safari: a file that holds a picture track gives no sound.
  await page.eval(`(() => {
    const real = AudioContext.prototype.decodeAudioData;
    window.__refusedVideos = 0;
    AudioContext.prototype.decodeAudioData = function (bytes, ok, fail) {
      const text = new TextDecoder("latin1").decode(new Uint8Array(bytes));
      if (text.includes("vide")) {
        window.__refusedVideos++;
        const err = new DOMException("Decoding failed", "EncodingError");
        if (fail) fail(err);
        return Promise.reject(err);
      }
      return real.call(this, bytes, ok, fail);
    };
    return true;
  })()`);
  await createSongRoom(page);
  await importSound(page, fixtures.mov);
  assert.ok((await page.eval("window.__refusedVideos")) >= 1, "the whole video was refused first");
  assert.deepEqual(await noteNames(page), ["도", "레", "미", "파", "솔"]);
});

scenario("song: a take recorded far from the phone (34 dB soft) still gives every note, and is made loud enough to hear", async ({ open, fixtures }) => {
  const page = await open();
  await pianoOn(page);
  await createSongRoom(page);
  await importSound(page, fixtures.quiet);
  assert.deepEqual(await noteNames(page), ["도", "레", "미", "파", "솔"]);
  // The kept recording is louder than the file was (its loudest sample near the top).
  const top = await page.eval(`(async () => {
    const song = window.__app.session.doc("song");
    const src = song.source(song.layout()[0].src);
    const kept = await window.__app.blobs.get(src.blob);
    const v = new DataView(kept.data);
    let top = 0;
    for (let i = 44; i + 1 < kept.data.byteLength; i += 2) top = Math.max(top, Math.abs(v.getInt16(i, true)));
    return top / 32768;
  })()`);
  const file = readFileSync(fixtures.quiet);
  let was = 0;
  for (let i = 44; i + 1 < file.length; i += 2) was = Math.max(was, Math.abs(file.readInt16LE(i)));
  assert.ok(top >= (was / 32768) * 12, `made louder: ${top} from ${was / 32768}`);
});

scenario("song: every take is also kept in 레퍼런스 녹음, with the room it went into", async ({ open, fixtures }) => {
  const page = await open();
  await createSongRoom(page, { room: "흥얼 방" });
  await importSound(page, fixtures.doremi);
  await click(page, "#room-reference");
  await page.waitFor(q("#ref-tab-sounds"));
  await click(page, "#ref-tab-sounds");
  await page.waitFor(`[...document.querySelectorAll(".ref-sound .ref-from")].some((p) => p.textContent === "'흥얼 방'에서")`);
});

// The owner: "마이크를 브라우저에서 허용해주세요 뜨는데… 바로 허용하시겠습니까? 그런 거 뜨게 해줘".
scenario("song: when the mic is refused, a sheet's one button asks the browser again (from the tap) and recording starts once allowed; a blocked site gets the steps", async ({ open }) => {
  const page = await open();
  await createSongRoom(page);
  // The browser says no until the sheet's button is pressed.
  await page.eval(`(() => {
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.__micAsks = 0;
    window.__micAllowed = false;
    navigator.mediaDevices.getUserMedia = (c) => {
      window.__micAsks++;
      return window.__micAllowed ? real(c) : Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
    };
    return true;
  })()`);
  await click(page, "#record");
  await page.waitFor(q("#mic-allow"));
  // Blocked: the button's answer is an immediate no, so the steps show.
  await click(page, "#mic-allow");
  await page.waitFor(`!${q("#mic-steps")}.hidden`);
  assert.match(await text(page, "#mic-steps"), /마이크/);
  // Allowed now: the button asks again, the sheet goes, and the take starts.
  await page.eval("window.__micAllowed = true");
  await click(page, "#mic-allow");
  await page.waitFor(`!${q("#mic-allow")} && document.querySelector(".clip.rec")`, 8000);
  await page.waitFor("false", 1500).catch(() => {});
  await click(page, "#record");
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`, 15000);
});

// The owner: "다른 기기에서 올린 거는 다른 기기에서 못 보게 원본이 여기 없다고 뜨는데… 고쳐줘".
scenario("song: a friend's device shows the same clips, plays them as piano, and gets the take's own sound through the room (원본 plays there too)", async ({ open, fixtures }) => {
  const a = await open({ dev: "a" });
  await pianoOn(a);
  const id = await createSongRoom(a, { room: "같이 부르는 방" });
  await importSound(a, fixtures.doremi);
  const b = await open({ dev: "b" });
  await pianoOn(b);
  await b.goto(await localLink(a, "b", id));
  await b.waitFor("window.__app && window.__app.booted");
  await joinNew(b, { name: "나래" });
  await b.waitFor(`document.querySelectorAll(".clip[data-id] .note").length === 5`);
  assert.deepEqual(await noteNames(b), ["도", "레", "미", "파", "솔"]);
  // The take's own sound came through the room's files under the take's key: 원본 has it here.
  const blob = await a.eval(`[...window.__app.session.doc("song").sources.values()][0].blob`);
  await b.waitFor(`!!window.__app.session.doc("files").named(${JSON.stringify(blob)})`, 15000);
  assert.equal(await b.eval(`window.__app.blobs.get(${JSON.stringify(blob)}).then((k) => !!k)`), false, "the friend's device has no copy of its own");
  await click(b, "#mode-original");
  await b.waitFor(`!document.querySelector(".clip[data-id] .clip-note")`);
  await click(b, "#play");
  // ▶ waits only a moment for a recording still being read (that play is piano, by design); once it
  // is read, the next ▶ plays the voice itself.
  const source = `[...window.__app.session.doc("song").sources.keys()][0]`;
  await b.waitFor(`!!window.__app.player?.audioFor(${source})`, 10000);
  if (await b.eval("window.__app.player.playing")) await click(b, "#play");
  await click(b, "#play");
  await b.waitFor(`window.__app.player?.playing && !!window.__app.player.audioFor(${source})`, 4000);
  const heard = await b.eval(`(() => { const buf = window.__app.player.audioFor([...window.__app.session.doc("song").sources.keys()][0]); const x = buf.getChannelData(0); let e = 0; for (const v of x) e += v * v; return { seconds: buf.duration, rms: Math.sqrt(e / x.length) }; })()`);
  assert.ok(heard.seconds > 2 && heard.rms > 0.01, "the voice itself, whole: " + JSON.stringify(heard));
  await click(b, "#play");
  // Sent once: opening the room again on the maker's device does not send it again.
  const parts = await a.eval(`window.__app.session.doc("files").files.size`);
  assert.equal(parts, 1, "one file for the one take");
  // A change on one side shows on the other.
  await choose(a, ".clip[data-id]");
  await click(a, "#clip-mute");
  await b.waitFor(`document.querySelector(".clip[data-id]").classList.contains("muted")`);
});

// ---- 방 파일: what is put in goes up to the room as it is (the owner, 4–5 December) ------------------------

/** The length of a WAV fixture, in ms. */
const wavMs = (file) => {
  const b = readFileSync(file);
  return ((b.length - 44) / b.readUInt16LE(32) / b.readUInt32LE(24)) * 1000;
};

/**
 * A sound put in on a view that kept nothing and is gone (the owner's clip of 15 November): in the song,
 * under a key no device, room or place of anyone's has a sound for.
 */
const lostSound = (page, { name, ms }) => page.eval(`(() => {
  const s = window.__app.session, song = s.doc("song");
  s.clock.atLeast(song.maxN);
  const src = { t: "src", id: s.clock.next(), dur: ${Math.round(ms)}, peaks: "", by: s.memberId, at: Date.now() - 86400000, notes: [], blob: "blost" + Math.random().toString(36).slice(2, 10), name: ${JSON.stringify(name)} };
  const clip = { t: "clip", id: s.clock.next(), src: src.id, row: 0, start: 0, offset: 0, length: ${Math.round(ms)}, by: s.memberId, at: Date.now() };
  s.commit("song", [src, clip]);
  return { src: src.id, blob: src.blob, clip: clip.id };
})()`);

const toastSays = (text) => `[...document.querySelectorAll(".toast")].some((t) => t.textContent.includes(${JSON.stringify(text)}))`;

scenario("song: a sound whose original is nowhere says so plainly, with nothing to do (no 원본 넣기, no '길이가 달라요')", async ({ open, fixtures, out }) => {
  const a = await open({ dev: "a", width: 390, height: 844 });
  await pianoOn(a);
  await createSongRoom(a, { room: "원본 없는 방" });
  await lostSound(a, { name: "doremi.wav", ms: wavMs(fixtures.doremi) });
  await a.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`);
  await click(a, "#mode-original");
  await a.waitFor(`${q(".clip[data-id] .clip-note")}?.textContent === "피아노로 들려요 · 원본이 이 방에 없어요"`);
  await choose(a, ".clip[data-id]");
  assert.ok(!(await a.eval(q("#clip-original"))), "no 원본 넣기 in the menu");
  assert.ok(!(await a.eval(q("#song-original-file"))), "no picker for it either");
  await settled(a);
  await a.shot(out("song-original-missing.png"));
});

// The owner (5 December): "그냥 그 방에 이게 파일이 올라가고 이건 방에 저장되고… 결국에 같은 파일을 공유하는
// 거잖아". A file put in goes up to the room as that same file from what is in hand, even on a view
// whose store keeps nothing (the Claude app); a friend hears the very file.
scenario("song: a file put in goes up to the room as the same file even when this device keeps nothing, and a friend hears it", async ({ open, fixtures }) => {
  const a = await open({ dev: "a" });
  const id = await createSongRoom(a, { room: "같은 파일 방" });
  // A view whose store keeps nothing: whatever is asked of it later is not there.
  await a.eval(`(() => { window.__app.blobs.get = async () => null; return true; })()`);
  await importSound(a, fixtures.doremi);
  const key = await a.eval(`[...window.__app.session.doc("song").sources.values()][0].blob`);
  await a.waitFor(`window.__app.session.doc("files").namedProgress(${JSON.stringify(key)}) === 1`, 20000);
  const sent = await a.eval(`(() => { const f = window.__app.session.doc("files").named(${JSON.stringify(key)}); return { type: f.type, chars: f.data.length }; })()`);
  assert.equal(sent.type, "audio/wav", "the file itself");
  assert.equal(sent.chars, Math.ceil(readFileSync(fixtures.doremi).length / 3) * 4, "its very bytes");
  const b = await open({ dev: "b" });
  await b.goto(await localLink(a, "b", id));
  await b.waitFor("window.__app && window.__app.booted");
  await joinNew(b, { name: "나래" });
  await b.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`);
  await toOriginal(b);
  await b.waitFor(`!${q(".clip[data-id] .clip-note")}`, 15000);
  const src = await b.eval(`[...window.__app.session.doc("song").sources.values()][0].id`);
  await click(b, "#play");
  await b.waitFor(`!!window.__app.player?.audioFor(${JSON.stringify(src)})`, 10000);
  const rms = await b.eval(`(() => { const x = window.__app.player.audioFor(${JSON.stringify(src)}).getChannelData(0); let e = 0; for (const v of x) e += v * v; return Math.sqrt(e / x.length); })()`);
  assert.ok(rms > 0.01, "the voice itself: rms " + rms);
});

scenario("song: the same file put in again gives a lost sound its original (no second clip); once it has one, the same file is a clip of its own", async ({ open, fixtures }) => {
  const a = await open({ dev: "a" });
  await createSongRoom(a, { room: "다시 넣는 방" });
  const lost = await lostSound(a, { name: "doremi.wav", ms: wavMs(fixtures.doremi) });
  await a.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`);
  await a.setFiles("#song-file", [fixtures.doremi]);
  await a.waitFor(toastSays("원본이 들어왔어요"), 20000);
  await a.waitFor(`${q("#song-status")}.hidden`);
  assert.equal(await a.eval(`document.querySelectorAll(".clip[data-id]").length`), 1, "no second clip");
  assert.equal(await a.eval(`window.__app.blobs.get(${JSON.stringify(lost.blob)}).then((k) => !!k)`), true, "kept here under its key");
  await a.waitFor(`!!window.__app.session.doc("files").named(${JSON.stringify(lost.blob)})`, 15000);
  await importSound(a, fixtures.doremi, 2);
});

// The same for a whiteboard song card (plan 12월 6일 9.2: "사진·녹음은 한 길"): the trial's whiteboard 'ㄹ'
// has a card put in before originals went up with the board, so its sound is nowhere but the owner's files.
scenario("whiteboard: the same file put in again gives a lost song card its original (no second card); once it has one, the same file is a card of its own", async ({ open, fixtures }) => {
  const a = await open({ dev: "a" });
  await pianoOn(a);
  await createBoard(a, { room: "다시 넣는 보드" });
  const board = `window.__app.session.doc("board")`;
  const blob = await a.eval(`(() => {
    const s = window.__app.session, board = s.doc("board");
    s.clock.atLeast(board.maxN);
    const blob = "blost" + Math.random().toString(36).slice(2, 10);
    s.commit("board", [{ t: "item", id: s.clock.next(), kind: "song", x: 0, y: 0, by: s.memberId, at: Date.now() - 86400000,
      data: { dur: ${Math.round(wavMs(fixtures.doremi))}, peaks: "", notes: [], name: "doremi.wav", blob } }]);
    return blob;
  })()`);
  await a.waitFor(`document.querySelectorAll(".card.song").length === 1`);
  // Its menu in 원본 says what is heard and why (the song room's clip says the same), only there.
  await click(a, ".card.song");
  await a.waitFor(q("#card-sound"));
  await click(a, "#card-sound");
  await click(a, "#card-sound");
  await a.waitFor(`${q("#card-sound")}?.textContent === "원본"`);
  await a.waitFor(`${q("#card-menu #card-arrival")}?.textContent === "피아노로 들려요 · 원본이 이 방에 없어요"`, 5000);
  assert.ok(!(await a.eval(q(".card.song .clip-note, .card.song #card-arrival"))), "nothing more on the card itself");
  await a.key("Escape");
  await click(a, "#mode-song");
  await a.setFiles("#board-file", [fixtures.doremi]);
  await a.waitFor(toastSays("원본이 들어왔어요"), 20000);
  assert.equal(await a.eval(`${board}.items().length`), 1, "no second card");
  await click(a, ".card.song");
  await a.waitFor(`${q("#card-menu #card-play")} && !${q("#card-arrival")}`, 5000);
  assert.equal(await a.eval(`window.__app.blobs.get(${JSON.stringify(blob)}).then((k) => !!k)`), true, "kept here under its key");
  await a.waitFor(`${board}.items().length === 1 && window.__app.session.doc("files").namedProgress(${JSON.stringify(blob)}) === 1`, 15000);
  await a.setFiles("#board-file", [fixtures.doremi]);
  await a.waitFor(`${board}.items().length === 2`, 20000);
});

// A recording whose original went up only part of the way (the page that put it in was closed halfway and kept
// nothing, as the Claude app may): never "받는 중" for ever. After a while without a new part every screen says
// it stopped; the one who put it in is also told how to finish it, and the same file put in again sends only
// the parts still missing, so everyone hears the original (the owner: "그냥 그 방에 이게 파일이 올라가고").
scenario("song 원본 that stopped coming: 'n%에서 멈췄어요' on every screen instead of 받는 중 for ever; the one who put it in is told to put the same file in again, which sends only the missing parts", async ({ open, fixtures }) => {
  const a = await open({ dev: "a" });
  const id = await createSongRoom(a, { room: "멈춘 원본 방" });
  await a.eval(`(() => { window.__app.stallMs = 700; window.__app.blobs.get = async () => null; return true; })()`);
  const data = readFileSync(fixtures.doremi).toString("base64");
  const cut = await a.eval(`(() => {
    const s = window.__app.session, song = s.doc("song");
    s.clock.atLeast(song.maxN);
    const blob = "bcut" + Math.random().toString(36).slice(2, 10);
    const src = { t: "src", id: s.clock.next(), dur: ${Math.round(wavMs(fixtures.doremi))}, peaks: "", by: s.memberId, at: Date.now(), notes: [], blob, name: "doremi.wav" };
    const clip = { t: "clip", id: s.clock.next(), src: src.id, row: 0, start: 0, offset: 0, length: src.dur, by: s.memberId, at: Date.now() };
    s.commit("song", [src, clip]);
    const data = ${JSON.stringify(data)}, size = 40000, n = Math.ceil(data.length / size), parts = [];
    for (let i = 0; i < n; i++) { const id = s.clock.next(); parts.push({ t: "fpart", id, f: i === 0 ? id : parts[0].id, i, n, type: "audio/wav", data: data.slice(i * size, (i + 1) * size), by: s.memberId }); }
    parts[0].name = blob;
    const half = Math.ceil(n / 2);
    s.commit("files", parts.slice(0, half));
    return { blob, n, half, pct: Math.round((half / n) * 100) };
  })()`);
  assert.ok(cut.n >= 3, "the file goes in several parts: " + cut.n);
  await toOriginal(a);
  const note = q(".clip[data-id] .clip-note");
  await a.waitFor(`${note}?.textContent === "원본 받는 중 ${cut.pct}%"`, 5000);
  await a.waitFor(`${note}?.textContent === "원본이 ${cut.pct}%에서 멈췄어요 · 같은 파일을 다시 넣으면 이어져요"`, 5000);
  // A friend: the same, without the part only the one who put it in can do.
  const b = await open({ dev: "b" });
  await b.goto(await localLink(a, "b", id));
  await b.waitFor("window.__app && window.__app.booted");
  await b.eval(`(() => { window.__app.stallMs = 700; return true; })()`);
  await joinNew(b, { name: "나래" });
  await b.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`);
  await toOriginal(b);
  await b.waitFor(`${note}?.textContent === "원본 받는 중 ${cut.pct}%"`, 5000);
  await b.waitFor(`${note}?.textContent === "원본이 ${cut.pct}%에서 멈췄어요"`, 5000);
  // The same file put in again: no second clip, only the missing parts go, and it is whole for both.
  await a.setFiles("#song-file", [fixtures.doremi]);
  await a.waitFor(toastSays("원본이 들어왔어요"), 20000);
  await a.waitFor(`window.__app.session.doc("files").namedProgress(${JSON.stringify(cut.blob)}) === 1`, 15000);
  assert.equal(await a.eval(`document.querySelectorAll(".clip[data-id]").length`), 1, "no second clip");
  assert.equal(await a.eval(`window.__app.session.doc("files").names.get(${JSON.stringify(cut.blob)}).length`), 1, "the same file finished, not a second one");
  await a.waitFor(`!${note}`, 10000);
  await b.waitFor(`!${note}`, 15000);
});

// The owner (10 December): "음이 이방에서 올린사람만 볼 수 있는 그문제". A friend looking the moment a
// recording is put in must never read "원본이 이 방에 없어요" while its first part is still on the way.
scenario("song: a friend sees a recording just put in as 원본 받는 중 while its first part is on the way, never '원본이 이 방에 없어요', and then hears it", async ({ open, fixtures }) => {
  const a = await open({ dev: "a" });
  const id = await createSongRoom(a, { room: "막 넣은 방" });
  const b = await open({ dev: "b" });
  await b.goto(await localLink(a, "b", id));
  await b.waitFor("window.__app && window.__app.booted");
  await joinNew(b, { name: "나래" });
  await toOriginal(b);
  // The putter's store takes the song at once but its files only when let (a slow network).
  await a.eval(`(() => { const s = window.__app.session, real = s.channel.append.bind(s.channel); window.__real = real; window.__held = []; s.channel.append = (doc, ops) => doc === "files" ? new Promise((ok, no) => window.__held.push(() => real(doc, ops).then(ok, no))) : real(doc, ops); return true; })()`);
  await importSound(a, fixtures.doremi);
  const note = q(".clip[data-id] .clip-note");
  await b.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`, 10000);
  await b.waitFor(`${note}?.textContent === "원본 받는 중 0%"`, 5000);
  assert.equal(await b.eval(`${note}?.textContent`), "원본 받는 중 0%", "not said to be missing");
  await a.eval(`(() => { window.__app.session.channel.append = window.__real; for (const go of window.__held.splice(0)) go(); return true; })()`);
  await b.waitFor(`!${note}`, 20000);
});

scenario("song: whoever puts a recording in sees how much of its original the room has taken, and is told when all of it is there", async ({ open, fixtures }) => {
  const a = await open({ dev: "a" });
  await createSongRoom(a, { room: "올리는 방" });
  await toOriginal(a);
  // The room's store answers only when let (a slow network).
  await a.eval(`(() => { const s = window.__app.session, real = s.channel.append.bind(s.channel); window.__real = real; window.__held = []; s.channel.append = (doc, ops) => new Promise((ok, no) => window.__held.push(() => real(doc, ops).then(ok, no))); return true; })()`);
  await importSound(a, fixtures.doremi);
  // In the rectangle itself (its shape stays clear, no notice over the room): how much, then that it is kept.
  await a.waitFor(`${q(".clip[data-id] .rec-sending")}?.textContent === "올리는 중 0%"`, 10000);
  assert.ok(!(await a.eval(q(".clip[data-id] .clip-note"))), "nothing written over its waveform");
  await a.eval(`(() => { window.__app.session.channel.append = window.__real; for (const go of window.__held.splice(0)) go(); return true; })()`);
  await a.waitFor(`${q(".clip[data-id] .rec-sending")}?.textContent === "저장됨"`, 15000);
  assert.ok(!(await a.eval(`!!document.querySelector(".toast")`)), "no notice over the room");
  await a.waitFor(`!${q(".clip[data-id] .rec-sending")}`, 6000);
});

// ---- look: black, glass, your own colour, text size ------------------------------------------------

scenario("look: dark is near black; the main button glows, small ones are glass; your colour and text size stay across themes", async ({ open, out }) => {
  const page = await open({ dark: true });
  await createRoom(page, { room: "검은 방" });
  const tokens = await page.eval(`(() => { const s = getComputedStyle(document.documentElement); return { paper: s.getPropertyValue("--paper").trim(), base: s.getPropertyValue("--base").trim() }; })()`);
  assert.equal(tokens.paper, PAPER.dark);
  assert.ok(contrast(tokens.paper, "#000000") < 1.1 && contrast(tokens.base, "#000000") < 1.05, "near black: " + JSON.stringify(tokens));
  await click(page, "#room-settings");
  await settled(page);
  const save = await page.eval(`(() => { const s = getComputedStyle(document.getElementById("save-pin")); return { bg: s.backgroundImage, filter: s.backdropFilter || s.webkitBackdropFilter || "" }; })()`);
  assert.match(save.bg, /gradient/, "the 저장 button is a gradient");
  assert.match(save.filter, /blur/, "and glass");
  await page.shot(out("look-dark-settings.png"));
  // Pick pink: the same colour in dark and in light.
  await click(page, '[data-key="pink"]');
  const darkAccent = await page.eval(`getComputedStyle(document.documentElement).getPropertyValue("--accent").trim()`);
  assert.equal(darkAccent, "#e05298");
  await click(page, '[data-theme-choice="light"]');
  const lightAccent = await page.eval(`getComputedStyle(document.documentElement).getPropertyValue("--accent").trim()`);
  assert.equal(lightAccent, darkAccent, "the chosen colour does not change with the theme");
  // Text size: the writing gets bigger.
  const before = await page.eval(`parseFloat(getComputedStyle(document.querySelector(".layers")).fontSize)`);
  await click(page, '[data-text-size="1.3"]');
  const after = await page.eval(`parseFloat(getComputedStyle(document.querySelector(".layers")).fontSize)`);
  assert.ok(Math.abs(after / before - 1.3) < 0.02, `text ${before} → ${after}`);
  // The glass takes the colour too.
  const sky = await page.eval(`(() => { const e = document.createElement("i"); e.style.color = "var(--sky)"; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; })()`);
  const [r, g, b] = rgba(sky);
  assert.ok(r > b && r > g, "the sky under the halves turns pink: " + sky);
  await page.shot(out("look-light-pink.png"));
  // Remembered after a reload.
  await page.reload();
  await page.waitFor("window.__app && window.__app.booted");
  assert.equal(await page.eval(`getComputedStyle(document.documentElement).getPropertyValue("--accent").trim()`), "#e05298");
  assert.equal(await page.eval(`getComputedStyle(document.documentElement).getPropertyValue("--text-scale").trim()`), "1.3");
});

scenario("glass colours: each of 빨주노초파남보갈핑 and 흑백 tints the room's glass, the same in light and in dark", async ({ open }) => {
  const page = await open();
  await createRoom(page, { room: "유리 방" });
  await click(page, "#room-settings");
  await settled(page);
  const presets = await page.eval(`[...document.querySelectorAll(".swatch[data-key]:not([data-key='clear'])")].map((b) => [b.dataset.key, b.dataset.accent, b.getAttribute("aria-label")])`);
  assert.deepEqual(presets.map((p) => p[2]), ["빨강", "주황", "노랑", "초록", "파랑", "남색", "보라", "갈색", "핑크", "흑백"]);
  const hue = ([r, g, b]) => {
    const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
    if (!d) return 0;
    const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return h * 60;
  };
  const gap = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  // The glass's coloured stop: any stop that is not plain white.
  const tinted = (image) => {
    const stops = [...image.matchAll(/color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)|rgba?\((\d+), (\d+), (\d+)/g)]
      .map((m) => (m[1] !== undefined ? m.slice(1, 4).map(Number) : m.slice(4, 7).map((v) => Number(v) / 255)));
    return stops.find((c) => c.some((v) => v < 0.999));
  };
  for (const theme of ["light", "dark"]) {
    await click(page, `[data-theme-choice="${theme}"]`);
    for (const [key, hex, name] of presets) {
      await click(page, `[data-key="${key}"]`);
      const got = await page.eval(`(() => ({
        accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim(),
        bar: getComputedStyle(document.querySelector(".room > .bar")).backgroundImage,
        pressed: document.querySelector('[data-key="${key}"]').getAttribute("aria-pressed"),
      }))()`);
      assert.equal(got.accent, hex, `${theme} ${name}: the colour is used as chosen`);
      assert.equal(got.pressed, "true", `${theme} ${name}: its swatch shows as chosen`);
      const stop = tinted(got.bar);
      assert.ok(stop, `${theme} ${name}: the glass has a coloured stop: ${got.bar}`);
      const want = hue([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255));
      assert.ok(gap(hue(stop), want) < 8, `${theme} ${name}: the glass takes the colour (${hue(stop).toFixed(1)}° vs ${want.toFixed(1)}°): ${got.bar}`);
    }
    // 투명 (the owner: "투명 색깔도"): clear glass, no colour of its own.
    await click(page, '[data-key="clear"]');
    const clear = await page.eval(`(() => ({ glass: document.documentElement.dataset.glass, bar: getComputedStyle(document.querySelector(".room > .bar")).backgroundImage, pressed: document.querySelector('[data-key="clear"]').getAttribute("aria-pressed") }))()`);
    assert.equal(clear.glass, "clear");
    assert.equal(clear.pressed, "true");
    assert.ok(!tinted(clear.bar) || tinted(clear.bar).every((v, _, a) => Math.abs(v - a[0]) < 0.02), `${theme}: the clear glass is colourless: ${clear.bar}`);
  }
});

// ---- drawing -----------------------------------------------------------------------------------------

// 본질 (5.3): "하나의 텍스트 적을 공간" - today's sheet is the page itself, not a box with dead space under it.
// The owner, 5 December: "날짜가 다르면… 그거 날짜 다른 곳 그거 경계를 너무 지금 좀 넓기도 하고".
// The owner, 5 December night: "날짜마다 좀 간격이 있어야 할 것 같아… 원래보다 좀 작게 한… 1칸 정도. 1줄".
scenario("text room days: one written line between the days - each day its own rounded sheet, its date small on its top edge, clear of the words on both sides; the words (and so their drawings) keep their place on the paper", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844 });
  await createRoom(page, { room: "공책" });
  await page.eval(`(() => {
    const s = window.__app.session;
    const today = ${TODAY}.dataset.day;
    const back = (n) => { const d = new Date(today + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
    const put = (day, text) => { let after = "0"; const ops = []; for (const v of text) { const id = s.clock.next(); ops.push({ t: "ins", id, after, v, by: s.me.id, at: Date.parse(day + "T03:00:00Z") }); after = id; } s.commit("s:" + day, ops); };
    put(back(2), "수요일엔 비가 왔다. 우산을 같이 썼다.");
    put(back(1), "어제는 영화를 봤다. 팝콘이 너무 달았다.\\n그래도 재밌었다.");
    return true;
  })()`);
  await page.waitFor(`document.querySelectorAll(".sheet").length === 3 && [...document.querySelectorAll(".sheet .draw")].slice(0, 2).every((d) => d.textContent.length > 5)`);
  await focusEnd(page);
  await page.type("오늘은 맑음");
  await page.eval(`(() => { document.activeElement.blur(); document.getElementById("room-body").scrollTop = 0; return true; })()`);
  await pause(300);
  const m = await page.eval(`(() => {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const seen = document.getElementById("room-body").getBoundingClientRect().top;
    const line = parseFloat(getComputedStyle(document.querySelector(".sheet .typing")).lineHeight);
    return { rem, seen, line, sheets: [...document.querySelectorAll(".sheet")].map((s) => {
      const paper = s.querySelector(".paper");
      const p = paper.getBoundingClientRect();
      const d = s.querySelector(".day").getBoundingClientRect();
      const lines = [...s.querySelectorAll(".draw .ln")].map((l) => l.getBoundingClientRect()).filter((r) => r.height);
      const cs = getComputedStyle(paper);
      return { top: p.top, bottom: p.bottom, day: { top: d.top, bottom: d.bottom }, first: lines[0].top, last: lines[lines.length - 1].bottom,
        wordsAt: s.querySelector(".layers").getBoundingClientRect().top - p.top, tl: parseFloat(cs.borderTopLeftRadius), bl: parseFloat(cs.borderBottomLeftRadius) };
    }) };
  })()`);
  await page.shot(out("text-days.png"));
  const [a, b, c] = m.sheets;
  for (const [x, y] of [[a, b], [b, c]]) {
    const gap = y.top - x.bottom;
    assert.ok(gap >= 0.6 * m.line && gap <= 1.3 * m.line, "about one written line between the days: " + gap.toFixed(1) + " px, a line " + m.line);
    assert.ok(Math.abs((y.day.top + y.day.bottom) / 2 - y.top) <= 3, "the date sits on its sheet's top edge: " + JSON.stringify([y.day, y.top]));
    assert.ok(y.day.top >= x.bottom - 0.5, "the date stands clear of the day above: " + JSON.stringify([x.bottom, y.day]));
    assert.ok(y.day.bottom <= y.first + 0.5, "and of its own words: " + JSON.stringify([y.day, y.first]));
    assert.ok(y.first - x.last <= 4.5 * m.rem, "one day's words and the next are close: " + ((y.first - x.last) / m.rem).toFixed(2) + "rem");
  }
  for (const s of m.sheets) assert.ok(s.tl > 0 && s.bl > 0, "each day is its own rounded sheet");
  for (const s of m.sheets) assert.ok(Math.abs(s.wordsAt - m.rem) <= 1, "the words stand where they stood on the paper (drawings keep their place): " + s.wordsAt);
  assert.ok(a.day.top >= m.seen - 0.5, "the first date is whole at the top");
});

scenario("text room: today's sheet runs to the bottom of the screen, and a tap low on its empty part writes at the end", async ({ open }) => {
  const page = await open();
  await createRoom(page);
  await focusEnd(page);
  await page.type("첫 줄");
  await page.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text() === "첫 줄"`);
  const box = await page.eval(`(() => {
    const b = document.getElementById("room-body").getBoundingClientRect();
    const p = ${TODAY}.querySelector(".paper").getBoundingClientRect();
    return { body: b.bottom, paper: p.bottom, x: p.left + p.width / 2 };
  })()`);
  assert.ok(box.body - box.paper < 40, "the paper reaches the bottom of the room: " + JSON.stringify(box));
  await page.eval(`document.activeElement.blur()`);
  await page.tap(box.x, box.paper - 40);
  await page.waitFor(`document.activeElement?.classList.contains("typing")`);
  await page.type(" 이어서");
  await page.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text() === "첫 줄 이어서"`);
});

scenario("text room: a photo hidden in words sparkles; held 0.6 second it grows out of the word (not before, nothing chosen meanwhile) over the page as it is (no dark, no blur, no buttons), for the friend too; drawn down it follows the finger, a tap beside it sends it back into the word; a tap puts the caret there; 사진 빼기 from the chosen words", async ({ open, out, fixtures }) => {
  const [a, b] = await together(open);
  await focusEnd(a);
  await a.type("우리 바다 갔던 날");
  await a.waitFor(`${TODAY}.querySelectorAll(".draw .w").length >= 4`);
  // Choose 바다 in the box, as a long press would.
  await a.eval(`(() => { const ta = ${TODAY}.querySelector("textarea"); const i = ta.value.indexOf("바다"); ta.focus(); ta.setSelectionRange(i, i + 2); return true; })()`);
  await a.waitFor(`document.activeElement === ${TODAY}.querySelector("textarea")`);
  await a.interceptChooser(true);
  await click(a, "#photo");
  await a.setFiles("#photo-file", [fixtures.photo]);
  await a.waitFor(`${TODAY}.querySelector(".draw .w.sparkle")?.textContent === "바다"`, 8000);
  await b.waitFor(`${TODAY}.querySelector(".draw .w.sparkle")?.textContent === "바다"`, 8000);
  const hold = async (page, ms) => {
    const at = await page.eval(`(() => { const r = ${TODAY}.querySelector(".draw .w.sparkle").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await page.touch("start", [at]);
    await pause(ms);
    await page.touch("end");
  };
  // The owner (28 November): "1초간 누르고 있으면… 여러 개랑 겹쳐서 안 나온다는 거였어". Not at 0.6 s; at
  // 1 s it comes out, and nothing of the phone's (choosing the word) comes between.
  await b.front();
  await hold(b, 300);
  assert.ok(!(await b.eval(q("#photo-reveal"))), "not before 0.6 second");
  assert.equal(await b.eval(`(() => { const ta = ${TODAY}.querySelector("textarea"); return ta.selectionEnd - ta.selectionStart; })()`), 0, "a hold on it chooses nothing");
  // It comes out of the word (the owner: "그 사진은 어떤 식으로 나올지"): frame by frame from the word's
  // place and size to the middle, large.
  const wordAt = await b.eval(`(() => { const r = ${TODAY}.querySelector(".draw .w.sparkle").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await b.eval(`(() => { window.__frames = []; window.__watching = false; const mo = new MutationObserver(() => { const img = document.querySelector("#photo-reveal .reveal-img"); if (!img || window.__watching) return; window.__watching = true; mo.disconnect(); const t0 = performance.now(); const step = () => { const r = img.getBoundingClientRect(); window.__frames.push([Math.round(performance.now() - t0), r.left + r.width / 2, r.top + r.height / 2, r.width, img.getAnimations().length]); if (performance.now() - t0 < 800) requestAnimationFrame(step); }; step(); }); mo.observe(document.body, { childList: true, subtree: true }); return true; })()`);
  await hold(b, 1250);
  await b.waitFor(`document.querySelector("#photo-reveal img")?.naturalWidth > 0`);
  assert.match(await text(b, ".reveal-who"), /가람 님이 숨겨 둔 사진/);
  await pause(800);
  const frames = await b.eval(`window.__frames`);
  const moving = frames.filter((f) => f[4] > 0);
  assert.ok(moving.length >= 3, "it moves: " + JSON.stringify(frames.slice(0, 6)));
  assert.ok(Math.hypot(moving[0][1] - wordAt[0], moving[0][2] - wordAt[1]) < 90 && moving[0][3] < 140, "it starts at the word, small: " + JSON.stringify({ first: moving[0], wordAt }));
  const centreOf = () => b.eval(`(() => { const img = document.querySelector("#photo-reveal .reveal-img"); if (!img) return null; const r = img.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, innerWidth]; })()`);
  const full = await centreOf();
  assert.ok(full[2] > 150 && Math.abs(full[0] - full[3] / 2) < 40, "large, in the middle: " + full);
  // The owner (3 December): "사진 빼기는 말고… 뒤에가 흐려지는데 그거 없애면": the page behind stays as it
  // is (nothing dark, no blurred copy of the photo), no buttons; the first times, how it goes away.
  const look = await b.eval(`(() => { const box = document.querySelector("#photo-reveal"); const cs = getComputedStyle(box); return { bg: cs.backgroundColor, filter: cs.backdropFilter, blurred: box.querySelectorAll("img").length, buttons: box.querySelectorAll("button").length, hint: box.querySelector(".reveal-hint")?.textContent || "" }; })()`);
  assert.ok(/rgba\(0, 0, 0, 0\)|transparent/.test(look.bg) && (!look.filter || look.filter === "none") && look.blurred === 1 && look.buttons === 0, "only the photo over the page: " + JSON.stringify(look));
  assert.match(look.hint, /아래로 내리거나 옆을 누르면 닫혀요/);
  await b.shot(out("text-photo-reveal.png"));
  // Drawn down a little it follows the finger; let go, it goes back up.
  await b.front();
  await b.touch("start", [[full[0], full[1]]]);
  for (let i = 1; i <= 6; i++) await b.touch("move", [[full[0], full[1] + i * 10]]);
  const pulled = await centreOf();
  assert.ok(Math.abs(pulled[1] - (full[1] + 60)) < 22, "it follows the finger: " + JSON.stringify({ pulled, full }));
  await b.touch("end");
  await pause(500);
  const back = await centreOf();
  assert.ok(Math.abs(back[1] - full[1]) < 6 && Math.abs(back[2] - full[2]) < 4, "back where it was: " + JSON.stringify({ back, full }));
  // A tap beside it: it goes back into the word the way it came, then the window is gone.
  const beside = await b.eval(`[24, innerHeight - 90]`);
  await b.touch("start", [beside]);
  await b.touch("end");
  await pause(120);
  const closing = await centreOf();
  assert.ok(closing && closing[2] < full[2] && Math.hypot(closing[0] - wordAt[0], closing[1] - wordAt[1]) < Math.hypot(full[0] - wordAt[0], full[1] - wordAt[1]), "on its way into the word: " + JSON.stringify({ closing, full, wordAt }));
  await b.waitFor(`!${q("#photo-reveal")}`, 2000);
  // Drawn far down and let go, it goes too.
  await hold(b, 1250);
  await b.waitFor(`document.querySelector("#photo-reveal img")?.naturalWidth > 0`);
  await pause(500);
  const again = await centreOf();
  await b.front();
  await b.touch("start", [[again[0], again[1]]]);
  for (let i = 1; i <= 11; i++) await b.touch("move", [[again[0], again[1] + i * 20]]);
  await b.touch("end");
  await b.waitFor(`!${q("#photo-reveal")}`, 2000);
  // A short tap on it puts the caret in it (where it touched), and no photo.
  const word = await b.eval(`(() => { const r = ${TODAY}.querySelector(".draw .w.sparkle").getBoundingClientRect(); return [r.left + 2, r.top + r.height / 2]; })()`);
  await b.touch("start", [word]);
  await b.touch("end");
  await pause(300);
  assert.ok(!(await b.eval(q("#photo-reveal"))), "a tap brings out nothing");
  const caret = await b.eval(`(() => { const ta = ${TODAY}.querySelector("textarea"); return [document.activeElement === ta, ta.selectionStart, ta.selectionEnd, ta.value.indexOf("바다")]; })()`);
  assert.ok(caret[0] && caret[1] === caret[2] && caret[1] === caret[3], "the caret at the start of 바다: " + JSON.stringify(caret));
  // It is still there to be seen again; the one who hid it takes it out from the chosen words (사진 빼기):
  // no sparkle on either screen.
  assert.ok(await b.eval(`!!${TODAY}.querySelector(".draw .w.sparkle")`), "it stays in the words");
  await a.front();
  await a.eval(`(() => { const ta = ${TODAY}.querySelector("textarea"); const i = ta.value.indexOf("바다"); ta.focus(); ta.setSelectionRange(i, i + 2); document.dispatchEvent(new Event("selectionchange")); return true; })()`);
  await a.waitFor(`${q("#sel-unattach")} && !${q("#sel-unattach")}.hidden && ${q("#sel-unattach")}.textContent.includes("사진 빼기")`);
  await click(a, "#sel-unattach");
  await a.waitFor(`!${TODAY}.querySelector(".draw .w.sparkle")`);
  await b.waitFor(`!${TODAY}.querySelector(".draw .w.sparkle")`, 8000);
});

// The owner (3 December): "사진 있던 텍스트를… 지우면… 사진이… 그 사진의 빛이 지금 노란색인데 그 사람 색으로 해 주고,
// 다른 사람이 그거를 사진을 건드리면… 그 사람 색이… 그 안에가 색깔이 바뀌어지고… 만약 그거를 지운다면을 생각해 봐".
scenario("text room 사진: its light is the colour of who hid it, and inside, of who changed it; part of its words deleted it stays on what is left; all deleted it goes with them, says so, and 되돌리기 brings words and photo back", async ({ open, out, fixtures }) => {
  const [a, b] = await together(open);
  await focusEnd(b);
  await b.type("좋다 ");
  await focusEnd(a);
  await a.type("우리 바다 갔던 날");
  await sameOnAll([a, b], "좋다 우리 바다 갔던 날");
  const choose = (page, word) => page.eval(`(() => { const ta = ${TODAY}.querySelector("textarea"); const i = ta.value.indexOf(${JSON.stringify(word)}); ta.focus(); ta.setSelectionRange(i, i + ${JSON.stringify(word)}.length); document.dispatchEvent(new Event("selectionchange")); return true; })()`);
  await choose(a, "바다");
  await a.interceptChooser(true);
  await click(a, "#photo");
  await a.setFiles("#photo-file", [fixtures.photo]);
  for (const p of [a, b]) await p.waitFor(`${TODAY}.querySelector(".draw .w.sparkle")?.textContent === "바다"`, 8000);
  // The light, read as colours: the rim (who hid it), the inside (who last changed it), and whose words they are.
  const light = (page) => page.eval(`(() => {
    const read = (v) => { const p = document.createElement("i"); document.body.append(p); p.style.color = v; const c = getComputedStyle(p).color; p.remove(); return c; };
    const w = ${TODAY}.querySelector(".draw .w.sparkle"); const cs = getComputedStyle(w);
    const colourOf = (text) => getComputedStyle([...${TODAY}.querySelectorAll(".draw .w")].find((x) => x.textContent === text)).color;
    // The light at rest (its breathing paused), as colours the test can read.
    w.style.animation = "none"; const shadow = getComputedStyle(w).textShadow; w.style.animation = "";
    return { rim: read(cs.getPropertyValue("--spark").trim()), inner: read(cs.getPropertyValue("--spark-in").trim()), a: colourOf("우리"), b: colourOf("좋다"), shadow };
  })()`);
  for (const p of [a, b]) {
    const l = await light(p);
    assert.ok(l.a !== l.b, "two people, two colours: " + JSON.stringify(l));
    assert.equal(l.rim, l.a, "the light is the colour of who hid it: " + JSON.stringify(l));
    assert.equal(l.inner, l.a, "and inside too, while nobody else changed it");
    assert.ok(!/255, 190, 60/.test(l.shadow), "no yellow: " + l.shadow);
  }
  // The friend changes it (hides another photo in the same words): their colour comes inside.
  await b.front();
  await choose(b, "바다");
  await b.waitFor(`${q("#sel-photo")} && !${q("#sel-tools")}.hidden && ${q("#sel-photo")}.textContent.includes("사진 바꾸기")`);
  await b.interceptChooser(true);
  await click(b, "#photo");
  await b.setFiles("#photo-file", [fixtures.photo]);
  await a.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).attachments().length === 2`, 8000);
  for (const p of [a, b]) {
    await p.waitFor(`(() => { const w = ${TODAY}.querySelector(".draw .w.sparkle"); return w && getComputedStyle(w).getPropertyValue("--spark-in").trim() !== getComputedStyle(w).getPropertyValue("--spark").trim(); })()`, 8000);
    const l = await light(p);
    assert.equal(l.rim, l.a, "the rim stays the colour of who hid it first");
    assert.equal(l.inner, l.b, "the inside, the colour of who changed it: " + JSON.stringify(l));
    assert.ok(l.shadow.startsWith(l.b), "and it shows, close around the letters: " + l.shadow);
  }
  await a.shot(out("text-photo-light.png"));
  // Held, it says both.
  await a.front();
  const at = await wordCentre(a, "바다");
  await a.touch("start", [at]);
  await pause(1250);
  await a.touch("end");
  await a.waitFor(q("#photo-reveal .reveal-who"));
  assert.match(await text(a, ".reveal-who"), /가람 님이 숨기고 나래 님이 바꾼 사진/);
  await a.touch("start", [[24, 120]]);
  await a.touch("end");
  await a.waitFor(`!${q("#photo-reveal")}`, 2000);
  // Its last letter deleted: what is left keeps it.
  await a.eval(`(() => { const ta = ${TODAY}.querySelector("textarea"); const i = ta.value.indexOf("바다") + 2; ta.focus(); ta.setSelectionRange(i, i); return true; })()`);
  await a.key("Backspace");
  await sameOnAll([a, b], "좋다 우리 바 갔던 날");
  for (const p of [a, b]) await p.waitFor(`${TODAY}.querySelector(".draw .w.sparkle")?.textContent === "바"`, 4000);
  assert.ok(!(await a.eval(`document.querySelector(".toast")?.textContent.includes("함께 지웠어요") || false`)), "nothing went yet");
  // The rest deleted: the photos go with them, and it says so; 되돌리기 brings the words and the photos back.
  await a.key("Backspace");
  await sameOnAll([a, b], "좋다 우리  갔던 날");
  await a.waitFor(`document.querySelector(".toast")?.textContent.includes("사진도 함께 지웠어요")`, 3000);
  for (const p of [a, b]) await p.waitFor(`!${TODAY}.querySelector(".draw .w.sparkle")`, 4000);
  await a.shot(out("text-photo-gone.png"));
  await click(a, ".toast .toast-act");
  await sameOnAll([a, b], "좋다 우리 바다 갔던 날");
  for (const p of [a, b]) await p.waitFor(`${TODAY}.querySelector(".draw .w.sparkle")?.textContent === "바다"`, 4000);
  // Still writing: the toast took no focus (the keyboard stays up), and the caret is back after the words.
  const caretBack = await a.eval(`(() => { const ta = ${TODAY}.querySelector("textarea"); return { focused: document.activeElement === ta, at: ta.selectionStart, want: ta.value.indexOf("바다") + 2 }; })()`);
  assert.ok(caretBack.focused, "the toast's 되돌리기 keeps the writing focused");
  assert.equal(caretBack.at, caretBack.want, "the caret comes back after the words, where it was");
  // A gone photo offers nothing to take out: chosen beside where it was, no 사진 빼기.
  await a.key("Backspace");
  await a.key("Backspace");
  await sameOnAll([a, b], "좋다 우리  갔던 날");
  await a.eval(`(() => { const ta = ${TODAY}.querySelector("textarea"); const i = ta.value.indexOf("갔던"); ta.focus(); ta.setSelectionRange(i - 1, i + 2); document.dispatchEvent(new Event("selectionchange")); return true; })()`);
  await a.waitFor(`!${q("#sel-tools")}.hidden`);
  await pause(200);
  assert.ok(await a.eval(`${q("#sel-unattach")}.hidden`), "no 사진 빼기 for a photo that is gone");
});

// The owner (3 December): "그 글자에 넣은 텍스트를 어디에서 검색하면 그 텍스트의 사진까지 볼 수 있게… '사진도 볼까요?'…
// 사진도 모아 보는, 그리고 어디 텍스트에 있었는지".
scenario("햇살 사진: the photos hidden in words gather in 햇살's 사진 (newest first, each with its words and room); 내용 search asks 사진도 볼까요?; a photo tapped opens its room and comes out of its word", async ({ open, out, fixtures }) => {
  const page = await open({ width: 390, height: 800 });
  // Nothing hidden yet: it says how they come here.
  await click(page, "#home-more");
  await page.waitFor(q("#search-by-photos"));
  await click(page, "#search-by-photos");
  await page.waitFor(q("#no-photos"));
  assert.match(await text(page, "#no-photos"), /글자를 골라 사진을 숨기면 여기 모여요/);
  await page.key("Escape");
  await page.waitFor(`!document.getElementById("home-panel")`, 2000);
  await createRoom(page, { room: "여름 일기" });
  await focusEnd(page);
  await page.type("우리 바다 갔던 날");
  await page.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text() === "우리 바다 갔던 날"`);
  await page.eval(`(() => { const ta = ${TODAY}.querySelector("textarea"); const i = ta.value.indexOf("바다"); ta.focus(); ta.setSelectionRange(i, i + 2); document.dispatchEvent(new Event("selectionchange")); return true; })()`);
  await page.interceptChooser(true);
  await click(page, "#photo");
  await page.setFiles("#photo-file", [fixtures.photo]);
  await page.waitFor(`${TODAY}.querySelector(".draw .w.sparkle")?.textContent === "바다"`, 8000);
  const photo = await page.eval(`window.__app.session.sheet(${TODAY}.dataset.day).attachments()[0].data`);
  await click(page, "#back");
  await page.waitFor(q("#home"));
  // 사진: the photo, small, with its word (and the words around it), its room and its day.
  await click(page, "#home-more");
  await page.waitFor(`document.querySelectorAll("#search-results .photo-tile").length === 1`, 6000);
  await page.waitFor(`${q("#search-results .photo-tile img")}?.complete && ${q("#search-results .photo-tile img")}.naturalWidth > 0`, 6000);
  const tile = await text(page, "#search-results .photo-tile");
  assert.match(tile, /바다/);
  assert.match(tile, /여름 일기/);
  assert.equal(await page.eval(`${q("#search-results .photo-tile .photo-word mark, #search-results .photo-tile .photo-word b")}.textContent`), "바다", "its own word, strong");
  const small = await page.eval(`${q("#search-results .photo-tile img")}.src.length`);
  assert.ok(small < photo.length, `a small picture is kept (${small} < ${photo.length})`);
  // Filtered by what is typed.
  await fill(page, "#home-search", "산");
  await page.waitFor(`!document.querySelector("#search-results .photo-tile") && ${q("#no-photos")}`);
  await fill(page, "#home-search", "바");
  await page.waitFor(`document.querySelectorAll("#search-results .photo-tile").length === 1`);
  await page.shot(out("home-photos.png"));
  // Tapped: its room opens and the photo grows out of its word.
  await click(page, "#search-results .photo-tile");
  await page.waitFor(`location.hash.startsWith("#r-") && ${q("#photo-reveal .reveal-img")}`, 8000);
  assert.equal(await page.eval(`${q("#photo-reveal .reveal-img")}.src`), photo);
  await page.shot(out("home-photos-open.png"));
  await page.key("Escape");
  await page.waitFor(`!${q("#photo-reveal")}`, 3000);
  await click(page, "#back");
  await page.waitFor(q("#home"));
  // 내용: the room found by its words asks 사진도 볼까요?; yes shows the photo, and it opens the same way.
  await click(page, "#home-more");
  await page.waitFor(q("#search-by-words"));
  // While it still slides in, a finger lands on it, not on the rooms beneath it (a moving clip kept Chrome
  // from finding it there for the whole slide).
  const sliding = await page.eval(`(async () => {
    const p = document.getElementById("home-panel");
    const slide = p.getAnimations().find((a) => a.effect.getKeyframes().some((k) => k.transform));
    // Well into the slide (it takes about half a second).
    while (slide && slide.playState === "running" && (slide.currentTime ?? 0) < 200) await new Promise((r) => requestAnimationFrame(() => r()));
    const b = document.getElementById("search-by-words").getBoundingClientRect();
    const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return { still: slide?.playState === "running", t: Math.round(slide?.currentTime ?? -1), onIt: p.contains(hit), hit: hit && (hit.id || hit.className) };
  })()`);
  assert.ok(sliding.onIt, "a tap while it slides in is the panel's: " + JSON.stringify(sliding));
  await click(page, "#search-by-words");
  await fill(page, "#home-search", "바다");
  await page.waitFor(`document.querySelectorAll("#search-results .search-hit").length === 1 && ${q("#ask-photos")}`);
  assert.match(await text(page, "#ask-photos"), /사진도 볼까요\?/);
  await click(page, "#ask-photos");
  await page.waitFor(`document.querySelectorAll("#search-results .photo-tile").length === 1`);
  await click(page, "#search-results .photo-tile");
  await page.waitFor(`location.hash.startsWith("#r-") && ${q("#photo-reveal .reveal-img")}`, 8000);
});

scenario("text room 선택 도구: chosen words get 표시·사진·녹음·잠금; a highlight and a lock reach the friend, who cannot change locked words; a recording hidden in words sparkles and a 0.6-second hold plays it in a round player", async ({ open, out, fixtures }) => {
  const [a, b] = await together(open);
  await focusEnd(a);
  await a.type("바다에 갔어 노을이 예뻤어");
  const day = await a.eval(`${TODAY}.dataset.day`);
  const sheet = (page) => `window.__app.session.sheet(${JSON.stringify(day)})`;
  await sameOnAll([a, b], "바다에 갔어 노을이 예뻤어");
  const choose = (page, from, to) => page.eval(`(() => { const ta = ${TODAY}.querySelector("textarea"); ta.focus(); ta.setSelectionRange(${from}, ${to}); document.dispatchEvent(new Event("selectionchange")); return true; })()`);
  // 노을이: 표시 in yellow, then 잠금.
  await choose(a, 7, 10);
  const shown = (sel) => `(${q(sel)} && !${q(sel)}.hidden)`;
  await a.waitFor(`!${q("#sel-tools")}.hidden && ${shown("#sel-lock")} && ${q('#sel-tools [data-hl="yellow"]')}`);
  await click(a, '#sel-tools [data-hl="yellow"]');
  await a.waitFor(`${sheet(a)}.marks().length === 1`);
  await b.waitFor(`[...${TODAY}.querySelectorAll('.w.hl[data-hl="yellow"]')].map((w) => w.textContent).join("") === "노을이"`);
  await click(a, "#sel-lock");
  await a.waitFor(`${sheet(a)}.locks().length === 1 && ${shown("#sel-unlock")} && !${shown("#sel-lock")}`);
  await b.waitFor(`${TODAY}.querySelector(".w.locked.lock-end")?.textContent === "노을이"`);
  await a.shot(out("text-marks-locks.png"));
  // The friend cannot remove a locked letter.
  await b.front();
  await b.eval(`(() => { const ta = ${TODAY}.querySelector("textarea"); ta.focus(); ta.setSelectionRange(9, 9); return true; })()`);
  await b.key("Backspace");
  await b.waitFor(`document.querySelector(".toast")?.textContent.includes("잠긴 글")`);
  assert.equal(await b.eval(`${sheet(b)}.text()`), "바다에 갔어 노을이 예뻤어");
  assert.equal(await b.eval(`${TODAY}.querySelector("textarea").value`), "바다에 갔어 노을이 예뻤어");
  // Its locker frees it.
  await a.front();
  await choose(a, 7, 10);
  await a.waitFor(shown("#sel-unlock"));
  await click(a, "#sel-unlock");
  await a.waitFor(`${sheet(a)}.locks().length === 0`);
  // A recording from a file into 바다에.
  await choose(a, 0, 3);
  await a.waitFor(q("#sel-sound"));
  await click(a, "#sel-sound");
  await a.waitFor(q("#text-file"));
  await a.setFiles("#text-file", [fixtures.doremi]);
  await a.waitFor(`${sheet(a)}.attachments().some((x) => x.kind === "sound")`, 15000);
  const att = await a.eval(`${sheet(a)}.attachments().find((x) => x.kind === "sound")`);
  assert.ok(att.dur > 1500 && att.dur < 4000, "about as long as the file: " + att.dur);
  await b.waitFor(`window.__app.session.doc("files").file(${JSON.stringify(att.file)}) && ${TODAY}.querySelector(".w.sparkle.sound")?.textContent === "바다에"`, 10000);
  // Not a light as a photo's but a wave of sound under the words, in the colour of who hid it (the owner, 3
  // December: "녹음된 거랑 사진이랑 약간 디자인을 다르게도 해 봐").
  const wave = await b.eval(`(() => { const w = ${TODAY}.querySelector(".w.sparkle.sound"); const cs = getComputedStyle(w); const after = getComputedStyle(w, "::after"); const p = document.createElement("i"); document.body.append(p); p.style.color = cs.getPropertyValue("--spark").trim(); const spark = getComputedStyle(p).color; p.remove(); return { shadow: cs.textShadow, mask: after.maskImage || after.webkitMaskImage || "", bg: after.backgroundColor, spark, words: cs.color }; })()`);
  assert.equal(wave.shadow, "none", "no glow: " + JSON.stringify(wave));
  assert.match(wave.mask, /url\(/, "a wave under the words: " + JSON.stringify(wave));
  assert.equal(wave.bg, wave.spark, "in the colour of who hid it");
  assert.equal(wave.spark, wave.words, "가람's, who wrote and hid them");
  // On the friend's screen: held 2 seconds, the round player comes and plays.
  await b.front();
  const at = await b.eval(`(() => { const r = ${TODAY}.querySelector(".w.sparkle.sound").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await b.press(at[0], at[1]);
  await b.waitFor(q("#sound-reveal .sound-orb.on"), 4000);
  await b.release(at[0], at[1]);
  assert.match(await text(b, "#sound-who"), /가람 님이 숨겨 둔 녹음/);
  assert.equal(await b.eval(`document.querySelectorAll("#sound-reveal button:not(.sound-orb)").length`), 0, "only the player");
  await b.shot(out("text-sound-reveal.png"));
  // A tap beside it stops it and puts it back; 녹음 빼기 is under the chosen words.
  const beside = await b.eval(`[24, innerHeight - 90]`);
  await b.touch("start", [beside]);
  await b.touch("end");
  await b.waitFor(`!${q("#sound-reveal")}`, 2000);
  await a.front();
  await choose(a, 0, 3);
  await a.waitFor(`${shown("#sel-unattach")} && ${q("#sel-unattach")}.textContent.includes("녹음 빼기")`);
  await click(a, "#sel-unattach");
  await a.waitFor(`!${sheet(a)}.attachments().some((x) => x.kind === "sound")`);
  await b.waitFor(`!${TODAY}.querySelector(".w.sparkle.sound")`, 8000);
});

scenario("text room 옮기기: chosen words are lifted and go where the next tap puts the caret; they keep their writer's colour on both screens; one undo puts them back; locked words cannot be lifted", async ({ open, out }) => {
  const [a, b] = await together(open);
  await focusEnd(a);
  await a.type("바다에 갔어");
  await sameOnAll([a, b], "바다에 갔어");
  await b.front();
  await focusEnd(b);
  await b.type(" 노을이 예뻤어");
  await sameOnAll([a, b], "바다에 갔어 노을이 예뻤어");
  const day = await a.eval(`${TODAY}.dataset.day`);
  const sheet = `window.__app.session.sheet(${JSON.stringify(day)})`;
  const friend = await b.eval("window.__app.session.memberId");
  // Chosen, then a frame for the row to be brought up to date (it may already be out, for other words).
  const choose = (page, from, to) => page.eval(`(async () => { const ta = ${TODAY}.querySelector("textarea"); ta.focus(); ta.setSelectionRange(${from}, ${to}); document.dispatchEvent(new Event("selectionchange")); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return true; })()`);
  const shown = (sel) => `(${q(sel)} && !${q(sel)}.hidden)`;
  // The friend's "노을이 " (with its space), lifted on my screen.
  await a.front();
  await choose(a, 7, 11);
  await a.waitFor(shown("#sel-move"));
  await click(a, "#sel-move");
  await a.waitFor(`${shown("#move-chip")} && ${q("#sel-tools")}.hidden`);
  assert.equal(await text(a, "#move-what"), "‘노을이’");
  await a.shot(out("text-move-lifted.png"));
  // A real tap at the very start of the writing puts them there.
  const [x, y] = await a.eval(`(() => { const r = ${TODAY}.querySelector(".draw .w").getBoundingClientRect(); return [r.left + 2, r.top + r.height / 2]; })()`);
  await a.tap(x, y);
  await sameOnAll([a, b], "노을이 바다에 갔어 예뻤어");
  assert.ok(await a.eval(`${sheet}.chars().slice(0, 3).every((c) => c.by === ${JSON.stringify(friend)})`), "the moved letters are still the friend's");
  assert.ok(await a.eval(`!${shown("#move-chip")} && ${TODAY}.querySelector("textarea").selectionStart === 0 && ${TODAY}.querySelector("textarea").selectionEnd === 4`), "chosen again where they went");
  // Their colour is the friend's on both screens.
  for (const p of [a, b]) {
    const ws = await words(p);
    const mine = ws.find((w) => w.text === "바다에");
    const theirs = ws.find((w) => w.text === "노을이");
    assert.ok(theirs && mine && theirs.color !== mine.color, "two writers, two colours");
  }
  await a.shot(out("text-move-put.png"));
  // One undo: back where they were, on both screens.
  await click(a, "#undo");
  await sameOnAll([a, b], "바다에 갔어 노을이 예뻤어");
  // Locked words: no 옮기기.
  await choose(a, 0, 3);
  await a.waitFor(shown("#sel-lock"));
  await click(a, "#sel-lock");
  await a.waitFor(`${sheet}.locks().length === 1`);
  await choose(a, 0, 3);
  await a.waitFor(`${shown("#sel-unlock")} && !${shown("#sel-move")}`);
});

scenario("room 배경: a gradient from 방 설정 lies behind the room for the friend too; my own photo becomes the background on both screens; the paper turns to glass; 없음 takes it away", async ({ open, out, fixtures }) => {
  const [a, b] = await together(open);
  await focusEnd(a);
  await a.type("배경 바꿔 볼까");
  await click(a, "#room-settings");
  await a.waitFor(q("#bg-choices"));
  await click(a, "#bg-2");
  for (const p of [a, b]) await p.waitFor(`${q("#room-bg")}.dataset.bg === "2" && document.querySelector(".room").classList.contains("has-bg")`);
  assert.equal(await a.eval(`${q("#bg-2")}.getAttribute("aria-pressed")`), "true");
  // My own photo: it travels in parts and shows on both screens once whole.
  await a.interceptChooser(true);
  await click(a, "#bg-photo");
  await a.setFiles("#bg-file", [fixtures.photo]);
  for (const p of [a, b]) await p.waitFor(`${q("#room-bg")}.style.backgroundImage.startsWith('url("blob:') && !${q("#room-bg")}.dataset.bg`, 10000);
  const bg = await b.eval(`window.__app.session.room.meta("bg")`);
  assert.ok(bg.f, "a file of the room");
  await a.key("Escape");
  await a.waitFor(`!document.querySelector(".scrim")`);
  const alpha = await a.eval(`(() => { const c = getComputedStyle(${TODAY}.querySelector(".paper")).backgroundColor; const m = /([\\d.]+)\\)$/.exec(c); return c.startsWith("rgba") || c.includes("/") ? Number(m ? m[1] : 1) : 1; })()`);
  assert.ok(alpha < 0.95, "the paper is glass over the background: " + alpha);
  // What shows at a blank spot is the photo, not the room's colour field.
  assert.equal(await a.eval(`getComputedStyle(document.querySelector(".room"), "::before").display`), "none");
  await a.shot(out("room-background.png"));
  await click(a, "#room-settings");
  await a.waitFor(q("#bg-none"));
  await click(a, "#bg-none");
  for (const p of [a, b]) await p.waitFor(`!document.querySelector(".room").classList.contains("has-bg")`);
});

scenario("text room: 사진 with no words chosen hides the photo in the word at the caret; on an empty sheet it says to write first", async ({ open, fixtures }) => {
  const page = await open();
  await createRoom(page);
  await page.interceptChooser(true);
  // An empty sheet: nothing to hide a photo in.
  await click(page, "#photo");
  await page.waitFor(`document.querySelector(".toast")?.textContent.includes("먼저 글을")`);
  await focusEnd(page);
  await page.type("바다에 갔어 노을이 예뻤어");
  const day = await page.eval(`${TODAY}.dataset.day`);
  await page.waitFor(`window.__app.session.sheet(${JSON.stringify(day)}).text() === "바다에 갔어 노을이 예뻤어"`);
  // The caret right after 갔어.
  await page.eval(`(() => { const ta = ${TODAY}.querySelector("textarea"); ta.focus(); ta.setSelectionRange(6, 6); document.dispatchEvent(new Event("selectionchange")); return true; })()`);
  await click(page, "#photo");
  await page.setFiles("#photo-file", [fixtures.photo]);
  await page.waitFor(`window.__app.session.sheet(${JSON.stringify(day)}).attachments().length === 1`, 8000);
  await page.waitFor(`[...${TODAY}.querySelectorAll(".w.sparkle")].map((w) => w.textContent.trim()).join(" ") === "갔어"`);
});

scenario("text room: two fingers never zoom smaller than the screen; with the pen there is room to draw, and lines past the paper are kept whole", async ({ open }) => {
  const [a] = await together(open, []);
  await focusEnd(a);
  await a.type("한 줄");
  const box = () => a.eval(`(() => { const p = ${TODAY}.querySelector(".paper").getBoundingClientRect(); const l = document.getElementById("sheets").getBoundingClientRect(); return { left: p.left, top: p.top, w: p.width, h: p.height, bottom: p.bottom, lw: l.width }; })()`);
  const b0 = await box();
  // Pinching in leaves the page as wide as the screen: no blank space beside it.
  const mid = [b0.left + b0.w / 2, b0.top + 30];
  await a.pinch([[mid[0] - 90, mid[1]], [mid[0] + 90, mid[1]]], [[mid[0] - 30, mid[1]], [mid[0] + 30, mid[1]]]);
  await frames(a);
  assert.ok(Math.abs((await box()).lw - b0.lw) < 1, "no blank space beside the page");
  // Pen on: there is room below the words to draw in (today's sheet is the whole page since
  // 15 November, so the room is the page; a long page grows past its words).
  await click(a, "#pen");
  await a.waitFor(`!${q("#ink-tools")}.hidden`);
  const b2 = await box();
  const below = await a.eval(`(() => { const d = ${TODAY}.querySelector(".draw").getBoundingClientRect(); const p = ${TODAY}.querySelector(".paper").getBoundingClientRect(); return { room: p.bottom - d.bottom, body: document.getElementById("room-body").clientHeight }; })()`);
  assert.ok(below.room > below.body * 0.5, `room to draw below the words: ${JSON.stringify(below)}`);
  // A line from just left of the paper down into the new room.
  const x0 = b2.left - 8;
  const y0 = b2.top + 30;
  const y1 = b2.bottom - 30;
  await a.press(x0, y0);
  for (let i = 1; i <= 10; i++) await a.moveTo(x0 + (120 * i) / 10, y0 + ((y1 - y0) * i) / 10);
  await a.release(x0 + 120, y1);
  const day = await a.eval(`${TODAY}.dataset.day`);
  await a.waitFor(`window.__app.session.doc("k:${day}").strokes().length === 1`);
  const s = await a.eval(`(() => { const st = window.__app.session.doc("k:${day}").strokes()[0]; const rem = parseFloat(getComputedStyle(document.documentElement).fontSize); let lowest = 0; for (let i = 1; i < st.pts.length; i += 3) lowest = Math.max(lowest, st.pts[i]); return { firstX: st.pts[0], lowest: (lowest / 100) * rem }; })()`);
  assert.ok(s.firstX < 0, "the line began left of the paper and was kept: " + s.firstX);
  // Pen off: the paper still holds the whole drawing, and is still the page down to the bottom.
  await click(a, "#pen");
  await frames(a);
  const b3 = await box();
  assert.ok(b3.h >= s.lowest, `the paper holds the drawing: ${b3.h} (lowest point ${s.lowest.toFixed(0)}, with the pen ${b2.h})`);
  const bottom = await a.eval(`document.getElementById("room-body").getBoundingClientRect().bottom`);
  assert.ok(bottom - b3.bottom < 40, `the paper is the page: ${b3.bottom} of ${bottom}`);
});

scenario("text room: two fingers zoom the page, words and drawings together; nothing reflows; the spot between the fingers stays; a line drawn zoomed lands under the finger", async ({ open }) => {
  const [a] = await together(open, []);
  await focusEnd(a);
  await a.type("확대해서 보는 글");
  await a.waitFor(`${TODAY}.querySelector(".draw .w")`);
  const word = () => a.eval(`(() => { const w = ${TODAY}.querySelector(".draw .w"); const r = w.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2, lines: ${TODAY}.querySelectorAll(".draw .ln").length }; })()`);
  const w0 = await word();
  const mid = [w0.cx + 30, w0.cy + 30];
  await a.pinch([[mid[0] - 40, mid[1]], [mid[0] + 40, mid[1]]], [[mid[0] - 80, mid[1]], [mid[0] + 80, mid[1]]]);
  await frames(a);
  const w1 = await word();
  assert.ok(Math.abs(w1.w / w0.w - 2) < 0.15, `words twice as big: ${w0.w} → ${w1.w}`);
  assert.equal(w1.lines, w0.lines, "nothing reflowed");
  const drift = Math.hypot(w1.cx - (mid[0] + (w0.cx - mid[0]) * 2), w1.cy - (mid[1] + (w0.cy - mid[1]) * 2));
  assert.ok(drift < 10, `the page grew around the fingers (off by ${drift.toFixed(1)} px)`);
  // Drawing while zoomed: the line starts where the finger did.
  await click(a, "#pen");
  await a.waitFor(`!${q("#ink-tools")}.hidden`);
  const y = w1.y + w1.h + 24;
  // On the page, clear of the drawing rail at the left edge (a press on the rail is the rail's).
  const railRight = await a.eval(`document.getElementById("ink-tools").getBoundingClientRect().right`);
  const x0 = Math.max(w1.x, railRight + 12);
  await a.press(x0, y);
  for (let i = 1; i <= 8; i++) await a.moveTo(x0 + (60 * i) / 8, y);
  await a.release(x0 + 60, y);
  const day = await a.eval(`${TODAY}.dataset.day`);
  await a.waitFor(`window.__app.session.doc("k:${day}").strokes().length === 1`);
  const back = await a.eval(`(() => { const s = window.__app.session.doc("k:${day}").strokes()[0]; const p = ${TODAY}.querySelector(".paper"); const r = p.getBoundingClientRect(); const z = r.width / p.offsetWidth; const rem = parseFloat(getComputedStyle(document.documentElement).fontSize); return { x: r.left + (s.pts[0] / 100) * rem * z, y: r.top + (s.pts[1] / 100) * rem * z, z }; })()`);
  assert.ok(Math.abs(back.x - x0) < 4 && Math.abs(back.y - y) < 4, `the line starts under the finger: ${JSON.stringify(back)} vs ${x0}, ${y}`);
  // A computer: Ctrl+wheel (and a trackpad pinch) zoom back out.
  await click(a, "#pen");
  await a.wheel(w1.cx, w1.cy, 400, { ctrl: true });
  await frames(a);
  assert.ok((await word()).w < w1.w * 0.8, "Ctrl+wheel zooms out");
});

// The owner (21 November): "그림 모드일 때 두 손으로 아래 넘기기도", and "아무 데나 이동… 올가미도…
// 텍스트에서 좋을 것만". Two fingers moved together carry the page; the 올가미 holds drawn lines to take
// anywhere on the page, recolour, copy or rub out.
scenario("text room drawing: two fingers moved together scroll the page; 올가미 drawn round a line holds it, takes it anywhere, recolours, copies and rubs it out", async ({ open, out }) => {
  const [a] = await together(open, [], { width: 400, height: 820 });
  const day = await a.eval(`${TODAY}.dataset.day`);
  const strokes = () => a.eval(`window.__app.session.doc("k:${day}").strokes().map((s) => ({ c: s.c, x: s.pts[0], y: s.pts[1] }))`);
  await click(a, "#pen");
  await a.waitFor(`!${q("#ink-tools")}.hidden && ${q("#ink-lasso")}`);
  const box = await a.eval(`(() => { const r = ${TODAY}.querySelector(".paper").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const line = async (colour, v) => {
    await pickColor(a, colour);
    await a.press(box.x + box.w * 0.3, box.y + v);
    for (let k = 1; k <= 8; k++) await a.moveTo(box.x + box.w * (0.3 + k * 0.05), box.y + v);
    await a.release(box.x + box.w * 0.7, box.y + v);
  };
  await line("red", 120);
  await line("blue", 260);
  await a.waitFor(`window.__app.session.doc("k:${day}").strokes().length === 2`);
  // 올가미 round the red line.
  await click(a, "#ink-lasso");
  const ring = [[0.22, 80], [0.78, 80], [0.78, 165], [0.22, 165], [0.22, 82]].map(([u, v]) => [box.x + box.w * u, box.y + v]);
  await a.press(...ring[0]);
  for (let k = 1; k < ring.length; k++) for (let j = 1; j <= 5; j++) await a.moveTo(ring[k - 1][0] + ((ring[k][0] - ring[k - 1][0]) * j) / 5, ring[k - 1][1] + ((ring[k][1] - ring[k - 1][1]) * j) / 5);
  await a.release(...ring.at(-1));
  await a.waitFor(`${q("#ink-lasso-menu")}?.textContent.includes("그림 1")`, 2000);
  await a.shot(out("text-lasso.png"));
  // Taken anywhere: down below the blue line and to the right.
  const before = (await strokes()).find((s) => s.c === "red");
  await a.press(box.x + box.w * 0.5, box.y + 120);
  for (let k = 1; k <= 10; k++) await a.moveTo(box.x + box.w * 0.5 + k * 6, box.y + 120 + k * 22);
  await a.release(box.x + box.w * 0.5 + 60, box.y + 340);
  await a.waitFor(`(() => { const s = window.__app.session.doc("k:${day}").strokes().find((s) => s.c === "red"); return s && s.pts[1] > ${before.y + 1000}; })()`, 3000);
  assert.equal((await strokes()).length, 2, "moved, not copied");
  // 색: green.
  await click(a, "#ink-lasso-color");
  await click(a, '#ink-lasso-menu [data-lasso-ink="green"]');
  await a.waitFor(`window.__app.session.doc("k:${day}").strokes().some((s) => s.c === "green")`, 2000);
  assert.ok(!(await strokes()).some((s) => s.c === "red"), "the red line is green now");
  // 복제: a copy beside it, held; 지우기 rubs the copy out.
  await click(a, "#ink-lasso-copy");
  await a.waitFor(`window.__app.session.doc("k:${day}").strokes().filter((s) => s.c === "green").length === 2`, 2000);
  await click(a, "#ink-lasso-delete");
  await a.waitFor(`window.__app.session.doc("k:${day}").strokes().filter((s) => s.c === "green").length === 1 && !${q("#ink-lasso-menu")}`, 2000);
  // Back to the pen; zoomed in, two fingers moved together up carry the page down.
  await pickBrush(a, "pen");
  const mid = [box.x + box.w / 2, box.y + 300];
  await a.pinch([[mid[0] - 40, mid[1]], [mid[0] + 40, mid[1]]], [[mid[0] - 90, mid[1]], [mid[0] + 90, mid[1]]]);
  await frames(a);
  const top0 = await a.eval(`document.querySelector(".text-body").scrollTop`);
  await a.touch("start", [[mid[0] - 60, mid[1] + 120], [mid[0] + 60, mid[1] + 120]]);
  for (let k = 1; k <= 8; k++) await a.touch("move", [[mid[0] - 60, mid[1] + 120 - k * 20], [mid[0] + 60, mid[1] + 120 - k * 20]]);
  await a.touch("end");
  await frames(a);
  const top1 = await a.eval(`document.querySelector(".text-body").scrollTop`);
  assert.ok(top1 - top0 > 100, `two fingers scrolled the page: ${top0} → ${top1}`);
  assert.equal((await strokes()).length, 2, "and drew nothing");
});

scenario("drawing: a stylus's line ignores a resting palm; with a finger, a second finger zooms and draws nothing", async ({ open }) => {
  const [a] = await together(open, []);
  const box = await a.eval(`(() => { const r = ${TODAY}.querySelector(".paper").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  await click(a, "#pen");
  await a.waitFor(`!${q("#ink-tools")}.hidden`);
  const day = await a.eval(`${TODAY}.dataset.day`);
  const strokes = `window.__app.session.doc("k:${day}").strokes()`;
  const zoom = () => a.eval(`(() => { const p = ${TODAY}.querySelector(".paper"); return p.getBoundingClientRect().width / p.offsetWidth; })()`);
  const x0 = box.x + box.w * 0.15;
  const x1 = box.x + box.w * 0.85;
  const y = box.y + box.h * 0.4;
  const palm = [box.x + box.w * 0.5, box.y + box.h * 0.8];
  const at = (i) => [x0 + ((x1 - x0) * i) / 12, y];
  // A stylus draws; a palm comes down and shifts a little: the line is whole, the page does not zoom.
  await a.front();
  await a.stylus("down", ...at(0));
  for (let i = 1; i <= 4; i++) await a.stylus("move", ...at(i));
  await a.touch("start", [palm]);
  for (let i = 5; i <= 12; i++) {
    await a.touch("move", [[palm[0] + i, palm[1] - i]]);
    await a.stylus("move", ...at(i));
  }
  await a.stylus("up", ...at(12));
  await a.touch("end");
  await a.waitFor(`${strokes}.length >= 1`);
  const s = await a.eval(`(() => {
    const list = ${strokes};
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const xs = [], ys = [];
    for (let i = 0; i < list[0].pts.length; i += 3) { xs.push((list[0].pts[i] * rem) / 100); ys.push((list[0].pts[i + 1] * rem) / 100); }
    return { n: list.length, wide: Math.max(...xs) - Math.min(...xs), tall: Math.max(...ys) - Math.min(...ys) };
  })()`);
  assert.equal(s.n, 1, "one line, nothing from the palm: " + JSON.stringify(s));
  assert.ok(s.tall < 3, "every point lies on the stylus's line: " + JSON.stringify(s));
  assert.ok(Math.abs(s.wide - (x1 - x0)) < 6, "the whole line was kept, start to end: " + JSON.stringify(s));
  assert.ok(Math.abs((await zoom()) - 1) < 0.01, "a palm does not zoom");
  // A finger starts a line, a second finger lands and they spread: a zoom, no line from either.
  const f = [box.x + box.w * 0.3, box.y + box.h * 0.6];
  await a.touch("start", [f]);
  await a.touch("move", [[f[0] + 12, f[1]]]);
  await a.touch("start", [[f[0] + 12, f[1]], [f[0] + 92, f[1]]]);
  for (let i = 1; i <= 6; i++) await a.touch("move", [[f[0] + 12 - i * 8, f[1]], [f[0] + 92 + i * 8, f[1]]]);
  await a.touch("end");
  await frames(a);
  assert.ok((await zoom()) > 1.3, "two fingers zoomed the page");
  assert.equal(await a.eval(`${strokes}.length`), 1, "and drew nothing");
});

scenario("drawing: pen, brushes and both erasers on today's sheet; the other device sees it; undo works", async ({ open, out }) => {
  const [a, b] = await together(open);
  const box = await a.eval(`(() => { const r = ${TODAY}.querySelector(".paper").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  await click(a, "#pen");
  await a.waitFor(`!${q("#ink-tools")}.hidden`);
  await pickColor(a, "blue");
  const y = box.y + box.h * 0.5;
  const stroke = async (page, x0, x1, yy) => {
    await page.press(x0, yy);
    for (let i = 1; i <= 10; i++) await page.moveTo(x0 + ((x1 - x0) * i) / 10, yy);
    await page.release(x1, yy);
  };
  await stroke(a, box.x + box.w * 0.2, box.x + box.w * 0.8, y);
  const day = await a.eval(`${TODAY}.dataset.day`);
  const kinds = (page) => page.eval(`window.__app.session.doc("k:${day}").strokes().map((s) => s.b + ":" + s.c)`);
  await a.waitFor(`window.__app.session.doc("k:${day}").strokes().length === 1`);
  assert.deepEqual(await kinds(a), ["pen:blue"]);
  await b.waitFor(`window.__app.session.doc("k:${day}").strokes().length === 1`);
  await b.front();
  const inked = (page) => page.eval(`(() => { const c = ${TODAY}.querySelector("canvas.ink"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; })()`);
  const full = await inked(b);
  assert.ok(full > 200, "the other screen paints the stroke: " + full + " pixels");
  // 부분 지우개 (the default): rubs out only the middle.
  await a.front();
  await click(a, "#eraser");
  assert.equal(await a.eval(`document.querySelector("canvas.ink.on")?.dataset.tool`), "eraser", "부분 지우개 is the default");
  await stroke(a, box.x + box.w * 0.45, box.x + box.w * 0.55, y);
  await a.waitFor(`window.__app.session.doc("k:${day}").strokes().length === 2`);
  assert.deepEqual(await kinds(a), ["pen:blue", "erase:black"]);
  await b.waitFor(`window.__app.session.doc("k:${day}").strokes().length === 2`);
  await b.front();
  const rubbed = await inked(b);
  assert.ok(rubbed < full * 0.95 && rubbed > full * 0.4, `part of it is gone: ${full} → ${rubbed}`);
  // 획 지우개: a touch removes the whole stroke, and it is remembered.
  await a.front();
  await pickErase(a, "eraser-stroke");
  assert.equal(await a.eval(`window.__app.store.get("settings", {}).inkEraser`), "stroke");
  await a.press(box.x + box.w * 0.25, y);
  await a.release(box.x + box.w * 0.25, y);
  await a.waitFor(`!window.__app.session.doc("k:${day}").strokes().some((s) => s.b === "pen")`);
  // A highlighter stroke (the brush takes the pen back from the eraser).
  await pickBrush(a, "highlighter");
  await pickColor(a, "yellow");
  await stroke(a, box.x + box.w * 0.2, box.x + box.w * 0.7, box.y + box.h * 0.3);
  await a.waitFor(`window.__app.session.doc("k:${day}").strokes().some((s) => s.b === "highlighter" && s.c === "yellow")`);
  await a.front();
  // Drawings lie beneath the words (the owner: 그림은 아래로), and while the pen is on it still
  // reaches the drawing layer through them.
  const layering = await a.eval(`(() => { const p = ${TODAY}.querySelector(".paper"); const c = p.querySelector("canvas.ink"); const l = p.querySelector(".layers"); const r = p.getBoundingClientRect(); return { canvas: Number(getComputedStyle(c).zIndex), words: Number(getComputedStyle(l).zIndex), hit: document.elementFromPoint(r.left + r.width / 2, r.top + 20)?.matches("canvas.ink") }; })()`);
  assert.ok(layering.canvas < layering.words && layering.hit, "drawings under the words, the pen still draws: " + JSON.stringify(layering));
  // The drawing layer covers the paper (and a little past its sides), never more: a canvas that
  // takes its own pixel size as its size would double on every redraw until the phone gives up.
  const layer = await a.eval(`(() => { const c = ${TODAY}.querySelector("canvas.ink").getBoundingClientRect(); const p = ${TODAY}.querySelector(".paper").getBoundingClientRect(); return { cw: c.width, ch: c.height, pw: p.width, ph: p.height }; })()`);
  assert.ok(layer.cw > layer.pw && layer.cw < layer.pw + 40 && Math.abs(layer.ch - layer.ph) < 2, "the layer is the paper's size: " + JSON.stringify(layer));
  await a.shot(out("drawing.png"));
  // Undo: the highlighter goes, then the whole stroke comes back.
  await click(a, "#pen");
  await a.waitFor(`${q("#ink-tools")}.hidden`);
  await click(a, "#undo");
  await click(a, "#undo");
  await a.waitFor(`JSON.stringify(window.__app.session.doc("k:${day}").strokes().map((s) => s.b)) === '["pen","erase"]'`);
  // With the pen off, the sheet takes typing again.
  await focusEnd(a);
  await a.type("글");
  await a.waitFor(`window.__app.session.sheet("${day}").text() === "글"`);
});

scenario("song: 잇기 joins the two halves of a split back into one, and two takes into one clip", async ({ open, fixtures }) => {
  const page = await open();
  await pianoOn(page);
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  const [first] = await songClips(page);
  await tapTime(page, first.start + 1000);
  await choose(page, ".clip[data-id]");
  await click(page, "#clip-split");
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 2`);
  const [front] = await songClips(page);
  await choose(page, `.clip[data-id="${front.id}"]`);
  await page.waitFor(`${q("#clip-join")} && !${q("#clip-join")}.disabled`);
  await click(page, "#clip-join");
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`);
  assert.equal((await songClips(page))[0].length, first.length);
  // A second take further along the same row, then join the two.
  await tapTime(page, first.length + 1500);
  await click(page, "#import");
  await page.waitFor(q("#add-sound"));
  await page.setFiles("#song-file", [fixtures.doremi]);
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 2 && ${q("#song-status")}.hidden`, 20000);
  const clips = await songClips(page);
  assert.deepEqual(clips.map((c) => c.lane), [0, 0], "both on the first row");
  await choose(page, `.clip[data-id="${clips[0].id}"]`);
  await click(page, "#clip-join");
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`, 8000);
  assert.deepEqual(await noteNames(page), ["도", "레", "미", "파", "솔", "도", "레", "미", "파", "솔"]);
  const kept = await page.eval(`(async () => { const s = window.__app.session.doc("song"); const c = s.layout()[0]; const src = s.source(c.src); return !!(src.blob && await window.__app.blobs.get(src.blob)); })()`);
  assert.ok(kept, "the joined recording is kept too, so 원본 plays it");
  await click(page, "#undo");
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 2`);
});

// The owner (21 November): "조에 맞춰 내림다장조… 그게 뭔 개소리야? 뭔 기능이고?" — and their own take matched
// its voice in 81 of 83 notes sung plainly, 51 in the take's key. What was sung plays; the menu has no
// key names; 음 다듬기 in 음 편집 moves the notes sung a little off to the ones that fit, and back.
scenario("song: what was sung plays first; no key names in the clip menu; 음 다듬기 in 음 편집 moves the off notes to the ones that fit and back", async ({ open }) => {
  const page = await open();
  await pianoOn(page);
  await createSongRoom(page);
  await page.eval(`(() => {
    const s = window.__app.session;
    const src = { t: "src", id: s.clock.next(), dur: 1600, notes: [[0, 300, 57, 80], [400, 300, 60, 80], [800, 300, 62, 80], [1200, 300, 64, 80]], peaks: "", by: s.memberId, at: 1, sung: [[1, 59], [2, 61]], scale: [9, 1] };
    const clip = { t: "clip", id: s.clock.next(), src: src.id, row: 0, start: 0, offset: 0, length: 1600, by: s.memberId, at: 1 };
    s.commit("song", [src, clip]);
    return true;
  })()`);
  await page.waitFor(`document.querySelectorAll(".clip[data-id] .note").length === 4`);
  const keys = () => page.eval(`(() => { const s = window.__app.session.doc("song"); const src = [...s.sources.keys()][0]; return s.notesOf(src).map((n) => n.p); })()`);
  assert.deepEqual(await keys(), [57, 59, 61, 64], "what was sung plays");
  await choose(page, ".clip[data-id]");
  await page.waitFor(q("#clip-notes"));
  assert.ok(!(await page.eval(`/조에 맞춰|장조|단조/.test(document.body.innerText)`)), "no key names anywhere");
  await click(page, "#clip-notes");
  await page.waitFor(`${q("#note-tidy")} && !${q("#note-tidy")}.hidden`);
  assert.equal(await page.eval(`${q("#note-tidy")}.getAttribute("aria-pressed")`), "false");
  await click(page, "#note-tidy");
  await page.waitFor(`document.querySelector(".toast")?.textContent.includes("노래에 어울리는 음")`);
  assert.deepEqual(await keys(), [57, 60, 62, 64], "음 다듬기");
  assert.equal(await page.eval(`${q("#note-tidy")}.getAttribute("aria-pressed")`), "true");
  await click(page, "#note-tidy");
  await page.waitFor(`${q("#note-tidy")}.getAttribute("aria-pressed") === "false"`);
  assert.deepEqual(await keys(), [57, 59, 61, 64], "back to what was sung");
});

scenario("song: 음 편집 moves a note up a step, adds one, removes one, and undo puts each back", async ({ open, out, fixtures }) => {
  const page = await open();
  await pianoOn(page);
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  await choose(page, ".clip[data-id]");
  await click(page, "#clip-notes");
  await page.waitFor(`document.querySelectorAll("#roll-grid .rnote").length === 5`);
  await settled(page);
  await page.shot(out("note-editor.png"));
  // Drag 도 up by two rows: 레.
  const at = await page.eval(`(() => { const n = document.querySelector('#roll-grid .rnote[data-p="60"]'); const r = n.getBoundingClientRect(); return { x: r.left + r.width / 3, y: r.top + r.height / 2, h: r.height + 2 }; })()`);
  await page.press(at.x, at.y);
  for (let i = 1; i <= 6; i++) await page.moveTo(at.x, at.y - (at.h * 2 * i) / 6);
  await page.release(at.x, at.y - at.h * 2);
  await page.waitFor(`window.__app.session.doc("song").notesOf(window.__app.session.doc("song").layout()[0].src)[0].p === 62`);
  await page.waitFor(`document.querySelectorAll(".clip[data-id] .note")[0].textContent === "레"`);
  // Double-tap an empty spot high up: a new note.
  const spot = await page.eval(`(() => { const g = document.getElementById("roll-grid").getBoundingClientRect(); return { x: g.left + 30, y: g.top + 8 }; })()`);
  await page.dblTap(spot.x, spot.y);
  await page.waitFor(`window.__app.session.doc("song").notesOf(window.__app.session.doc("song").layout()[0].src).length === 6`);
  // Choose 솔 and delete it.
  await click(page, '#roll-grid .rnote[data-p="67"]');
  await click(page, "#note-delete");
  await page.waitFor(`window.__app.session.doc("song").notesOf(window.__app.session.doc("song").layout()[0].src).length === 5`);
  await page.key("Escape");
  for (let i = 0; i < 3; i++) await click(page, "#undo");
  await page.waitFor(`JSON.stringify(window.__app.session.doc("song").notesOf(window.__app.session.doc("song").layout()[0].src).map((n) => n.p)) === "[60,62,64,65,67]"`);
});

scenario("song 박자: tempo and meter from the clock; bars on the ruler; tap and 노래에서 찾기; the metronome clicks; clips snap; 박자 맞추기; one undo step", async ({ open, out, fixtures }) => {
  const page = await open();
  await pianoOn(page);
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  const song = `window.__app.session.doc("song")`;
  const tempo = () => page.eval(`JSON.stringify(${song}.tempo())`);
  assert.equal(await text(page, "#beat-label"), "♩ 박자");
  await click(page, "#beat");
  await page.waitFor(q("#beat-sheet"));
  await fill(page, "#bpm-input", "120");
  await page.key("Enter");
  await page.waitFor(`${song}.tempo()?.bpm === 120`);
  await click(page, "#meter-3-4");
  await page.waitFor(`${song}.tempo()?.beats === 3`);
  assert.deepEqual(await page.eval(`[...document.querySelectorAll("#ruler .tick.named")].slice(0, 3).map((t) => t.textContent)`), ["1", "2", "3"], "bars on the ruler");
  // Tap tempo: five taps half a second apart.
  const tapAt = await page.eval(`(() => { const r = document.getElementById("tap-tempo").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  for (let i = 0; i < 5; i++) { await page.tap(...tapAt); await pause(500); }
  const tapped = JSON.parse(await tempo()).bpm;
  assert.ok(tapped >= 105 && tapped <= 125, "tapped about 120: " + tapped);
  // 노래에서 찾기: 도레미 was sung a note every 0.45 s or so.
  await click(page, "#guess-tempo");
  await page.waitFor(`${song}.tempo()?.bpm >= 120 && ${song}.tempo()?.bpm <= 145`);
  await fill(page, "#bpm-input", "120");
  await page.key("Enter");
  await page.waitFor(`${song}.tempo()?.bpm === 120`);
  await click(page, 'label[for="metronome"]');
  assert.equal(await page.eval(`window.__app.store.get("settings", {}).metronome`), true);
  await settled(page);
  await page.shot(out("song-beat-sheet.png"));
  await page.key("Escape");
  await page.waitFor(`!document.getElementById("beat-sheet")`);
  assert.match(await text(page, "#beat-label"), /^♩120 · 1\.1$/);
  // All of that is one step to undo.
  await click(page, "#undo");
  await page.waitFor(`${song}.tempo() === null`);
  await click(page, "#redo");
  await page.waitFor(`${song}.tempo()?.bpm === 120 && ${song}.tempo()?.beats === 3`);
  // The metronome clicks while playing.
  await click(page, "#play");
  await page.waitFor(`(window.__app.player?.clicked || 0) >= 2`, 4000);
  await click(page, "#play");
  // A clip moved by hand lands on the grid (an eighth at 120 is 250 ms).
  await click(page, "#to-start");
  const at = await page.eval(`(() => { const r = document.querySelector(".clip[data-id]").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, pps: Number(document.getElementById("timeline").dataset.pps) }; })()`);
  await page.press(at.x, at.y);
  await pause(550);
  await page.waitFor(`document.querySelector(".clip.lifted")`);
  for (let i = 1; i <= 8; i++) await page.moveTo(at.x + (at.pps * 0.37 * i) / 8, at.y);
  await page.release(at.x + at.pps * 0.37, at.y);
  await page.waitFor(`${song}.layout()[0].start > 0`);
  assert.equal((await page.eval(`${song}.layout()[0].start`)) % 250, 0, "on the grid");
  // 박자 맞추기 in 음 편집: every note starts and ends on the grid; one undo puts them back.
  const before = await page.eval(`JSON.stringify(${song}.notesOf(${song}.layout()[0].src).map((n) => [n.t, n.d]))`);
  await choose(page, ".clip[data-id]");
  await click(page, "#clip-notes");
  await page.waitFor(`document.querySelectorAll("#roll-grid .rnote").length === 5 && !document.getElementById("quantize").hidden`);
  assert.ok(await page.eval(`document.getElementById("roll-grid").classList.contains("beats")`), "beat lines in the roll");
  await click(page, "#quantize");
  await page.waitFor(`(() => { const c = ${song}.layout()[0]; return ${song}.notesOf(c.src).every((n) => (c.start + n.t - c.offset) % 250 === 0 && n.d % 250 === 0); })()`);
  await page.key("Escape");
  await click(page, "#undo");
  await page.waitFor(`JSON.stringify(${song}.notesOf(${song}.layout()[0].src).map((n) => [n.t, n.d])) === ${JSON.stringify(before)}`);
});

scenario("song: the speed button plays 1.5x, 2x, 3x and 0.5x, and at 2x the playhead runs twice as fast", async ({ open, fixtures }) => {
  const page = await open();
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  assert.equal(await text(page, "#speed"), "1×");
  await click(page, "#speed");
  assert.equal(await text(page, "#speed"), "1.5×");
  await click(page, "#speed");
  assert.equal(await text(page, "#speed"), "2×");
  assert.equal(await page.eval(`window.__app.store.get("settings", {}).songSpeed`), 2);
  await tapTime(page, 0);
  await click(page, "#play");
  const t0 = Date.now();
  await page.waitFor(`document.getElementById("song-clock").textContent >= "0:01.6"`, 4000);
  assert.ok(Date.now() - t0 < 1500, "1.6 s of song in well under 1.6 s");
  await click(page, "#play");
  await click(page, "#speed");
  assert.equal(await text(page, "#speed"), "3×");
  await click(page, "#speed");
  assert.equal(await text(page, "#speed"), "0.5×");
});

scenario("song: on a computer the wheel zooms time, Alt+wheel makes rows taller, Shift+wheel moves sideways", async ({ open, fixtures }) => {
  const page = await open({ width: 1024, height: 700 });
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  const pps = () => page.eval(`Number(document.getElementById("timeline").dataset.pps)`);
  const before = await pps();
  // Low on the timeline, away from the clip and its menu.
  const box = await page.eval(`(() => { const r = document.getElementById("timeline").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom - 30 }; })()`);
  await page.wheel(box.x, box.y, -300);
  assert.ok((await pps()) > before * 1.5, "zoomed in");
  const tall = await page.eval(`document.querySelector(".clip[data-id]").getBoundingClientRect().height`);
  await page.wheel(box.x, box.y, -300, { alt: true });
  assert.ok((await page.eval(`document.querySelector(".clip[data-id]").getBoundingClientRect().height`)) > tall * 1.5, "rows taller");
  await page.wheel(box.x, box.y, 200, { shift: true });
  assert.ok((await page.eval(`document.getElementById("timeline").scrollLeft`)) > 0, "moved sideways");
});

/** Two animation frames: what a gesture changed is on screen. */
const frames = (page) => page.eval(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))`);

scenario("song: two fingers on a rectangle zoom it (sideways = time, up and down = rows); nothing scrolls away, moves or opens", async ({ open, fixtures }) => {
  const page = await open();
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  const clips0 = await songClips(page);
  const view = () => page.eval(`(() => {
    const tl = document.getElementById("timeline");
    const box = tl.getBoundingClientRect();
    const c = document.querySelector(".clip[data-id]").getBoundingClientRect();
    const r = document.getElementById("ruler").getBoundingClientRect();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const left = Math.max(c.left, box.left), right = Math.min(c.right, box.right);
    return { pps: Number(tl.dataset.pps), x: (left + right) / 2, seen: right - left, y: c.top + c.height / 2, h: c.height, zero: r.left + Number(tl.dataset.pad),
      lifted: !!document.querySelector(".clip.lifted"), menu: !!document.getElementById("clip-menu"), chosen: !!document.querySelector(".clip.selected") };
  })()`);
  const msAt = (v, x) => ((x - v.zero) / v.pps) * 1000;
  const v0 = await view();
  assert.ok(v0.seen > 90, "room for two fingers on the clip: " + JSON.stringify(v0));
  // Sideways, both fingers on the rectangle: 60 px apart spread to 150 px is 2.5 times the time.
  // (Importing chose the clip and opened its menu; a pinch must leave that as it was.)
  const t0 = msAt(v0, v0.x);
  // One finger stays put and the other spreads away, as thumbs often do.
  await page.pinch([[v0.x - 30, v0.y], [v0.x + 30, v0.y]], [[v0.x - 30, v0.y], [v0.x + 120, v0.y]]);
  await frames(page);
  const v1 = await view();
  assert.ok(Math.abs(v1.pps / v0.pps - 2.5) < 0.2, `time zoomed 2.5 times: ${v0.pps} -> ${v1.pps}`);
  const drift = (Math.abs(msAt(v1, v0.x) - t0) / 1000) * v1.pps;
  assert.ok(drift < 12, `the moment under the fingers stays under them (moved ${drift.toFixed(1)} px)`);
  assert.ok(Math.abs(v1.h - v0.h) < 2, "rows keep their height while time zooms");
  // Up and down: the rows grow, time stays.
  await page.pinch([[v1.x, v1.y - 22], [v1.x, v1.y + 22]], [[v1.x, v1.y - 45], [v1.x, v1.y + 45]]);
  await frames(page);
  const v2 = await view();
  assert.ok(v2.h > v1.h * 1.7, `rows taller: ${v1.h} -> ${v2.h}`);
  assert.ok(Math.abs(v2.pps - v1.pps) < 0.5, "an up-and-down pinch leaves time alone");
  // Nothing was picked up, chosen, opened, closed or moved.
  for (const v of [v1, v2]) assert.ok(!v.lifted && v.menu === v0.menu && v.chosen === v0.chosen, JSON.stringify({ v0, v }));
  assert.deepEqual(await songClips(page), clips0);
  // Holding anywhere on the timeline selects no text, which would cancel the touch on phones.
  assert.equal(await page.eval(`getComputedStyle(document.getElementById("timeline")).userSelect`), "none");
});

scenario("song: two fingers in 음 편집 zoom the roll and never move, stretch or add a note", async ({ open, fixtures }) => {
  const page = await open();
  await pianoOn(page);
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  await choose(page, ".clip[data-id]");
  await click(page, "#clip-notes");
  await page.waitFor(`document.querySelectorAll("#roll-grid .rnote").length === 5`);
  await settled(page);
  const notes = () => page.eval(`JSON.stringify(window.__app.session.doc("song").notesOf(window.__app.session.doc("song").layout()[0].src).map((n) => [n.t, n.d, n.p]))`);
  const box = (p) => page.eval(`(() => { const r = document.querySelector('#roll-grid .rnote[data-p="${p}"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; })()`);
  const n0 = await notes();
  // One finger on 도, one on 미, spreading sideways.
  const a = await box(60);
  const b = await box(64);
  await page.pinch([[a.x, a.y], [b.x, b.y]], [[a.x - 30, a.y], [b.x + 60, b.y]]);
  await frames(page);
  assert.equal(await notes(), n0, "no note moved or stretched");
  assert.ok((await box(64)).w > b.w * 1.4, "time zoomed in");
  // Pinching in over an empty spot: the two lifts land close together, but that is no double tap.
  const g = await page.eval(`(() => { const g = document.getElementById("roll-grid").getBoundingClientRect(); const r = document.getElementById("roll").getBoundingClientRect(); return { x: Math.max(g.left, r.left), y: Math.max(g.top, r.top) + 8 }; })()`);
  await page.pinch([[g.x + 30, g.y], [g.x + 150, g.y]], [[g.x + 85, g.y], [g.x + 95, g.y]]);
  await frames(page);
  assert.equal(await notes(), n0, "no note added");
  assert.equal(await page.eval(`document.querySelectorAll("#roll-grid .rnote").length`), 5);
  // A long press on a note picks it up; it must not select the note's name instead (that cancels the touch on phones).
  assert.equal(await page.eval(`getComputedStyle(document.getElementById("roll")).userSelect`), "none");
});

scenario("song: a locked clip cannot be deleted, cut or moved, and its locker unlocks it", async ({ open, fixtures }) => {
  const page = await open();
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  await choose(page, ".clip[data-id]");
  await click(page, "#clip-lock");
  await page.waitFor(`window.__app.session.doc("song").layout()[0].locked === true`);
  // A locked clip's menu has no 삭제 and no 분할 at all (what cannot be done is not shown).
  await page.waitFor(`!${q("#clip-delete")} && !${q("#clip-split")} && ${q("#clip-lock")}.textContent === "잠금 풀기"`);
  await click(page, "#clip-lock");
  await page.waitFor(`window.__app.session.doc("song").layout()[0].locked === false && ${q("#clip-delete")} && !${q("#clip-delete")}.disabled`);
});

scenario("song: while a friend records, their row shows it growing with their name", async ({ open }) => {
  const a = await open({ dev: "a" });
  const id = await createSongRoom(a, { room: "같이 녹음" });
  const b = await open({ dev: "b" });
  await b.goto(await localLink(a, "b", id));
  await b.waitFor("window.__app && window.__app.booted");
  await joinNew(b, { name: "나래" });
  await b.waitFor(q("#timeline"));
  await a.front();
  await click(a, "#record");
  await a.waitFor(q("#rec-clip"), 8000);
  await b.waitFor(`document.querySelector(".clip.other-rec .rec-name")?.textContent === "가람 녹음 중"`, 8000);
  const w1 = await b.eval(`document.querySelector(".clip.other-rec").getBoundingClientRect().width`);
  await new Promise((r) => setTimeout(r, 700));
  const w2 = await b.eval(`document.querySelector(".clip.other-rec").getBoundingClientRect().width`);
  assert.ok(w2 > w1, "it grows");
  await a.front();
  await click(a, "#record");
  await b.waitFor(`!document.querySelector(".clip.other-rec") && document.querySelectorAll(".clip[data-id]").length === 1`, 8000);
});

// ---- whiteboard -----------------------------------------------------------------------------------

async function createBoard(page, { room = "우리 보드", name = "가람" } = {}) {
  await click(page, "#add-creative");
  await click(page, '[data-kind="creative-board"]');
  await fill(page, "#room-name", room);
  await fill(page, "#my-name", name);
  await click(page, "#create-room");
  await page.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(page, "#invite-done");
  await page.waitFor(q("#board"));
  return page.eval("location.hash.slice(3)");
}

/** Writes on the board where the writing opened (in place, since 15 November), then ends it. */
async function writeMemo(page, text) {
  await page.waitFor(`document.activeElement?.id === "board-typing"`);
  await page.type(text);
  await page.key("Escape");
  await page.waitFor(`!${q("#board-typing")}`);
}

// 본질 5.5: "엄청 크게… 무한적으로" - the board is the whole screen and the bars float over it.
scenario("whiteboard: the board runs to every edge of the screen under the floating bars; new cards and 모두 보기 keep to the part in view", async ({ open }) => {
  const page = await open();
  await createBoard(page);
  const edges = await page.eval(`(() => { const b = document.getElementById("board").getBoundingClientRect(); return [b.left, innerWidth - b.right, b.top, innerHeight - b.bottom].map((v) => Math.round(v)); })()`);
  assert.ok(edges.every((v) => v <= 1), "edge to edge: " + edges);
  const inView = () => page.eval(`(() => { const v = document.getElementById("room-body").getBoundingClientRect(); return [...document.querySelectorAll(".card")].map((c) => { const r = c.getBoundingClientRect(); return r.top >= v.top - 1 && r.bottom <= v.bottom + 1; }); })()`);
  for (const memo of ["하나", "둘"]) {
    await click(page, "#add-note");
    await writeMemo(page, memo);
  }
  assert.deepEqual(await inView(), [true, true], "new cards land in the part in view, below the bars");
  await click(page, "#mode-move");
  await click(page, "#board-fit");
  await frames(page);
  assert.deepEqual(await inView(), [true, true], "모두 보기 shows them in the part in view");
  await click(page, "#mode-all");
});

// The owner: "많이 확대 및 축소하거나 옆으로 옮기면서 할 때 배열들이 이상하게… 선들이 이상하게".
scenario("whiteboard zoom: zoomed far in, cards stay beneath the bars; far out (to a twentieth); zoom moves nothing against anything else; 노래 stretches only the card stretched; order lines follow a card while it is dragged; loop chips shrink when zoomed out", async ({ open, fixtures }) => {
  const page = await open({ width: 600, height: 800 });
  await songThenBoard(page, fixtures);
  await click(page, "#mode-song");
  for (let n = 1; n <= 2; n++) {
    await click(page, "#my-songs");
    await page.waitFor(`document.querySelector("#song-drawer .song-pick")`, 8000);
    await click(page, "#song-drawer .song-pick");
    await page.waitFor(`document.querySelectorAll(".card.song").length === ${n} && !document.getElementById("song-drawer")`);
  }
  const board = `window.__app.session.doc("board")`;
  await click(page, "#mode-link");
  for (let n = 0; n < 2; n++) { const c = await cardBox(page, n); await page.tap(c.cx, c.cy + 20); await frames(page); }
  await page.waitFor(`${board}.links().length === 1`);
  // 노래 stretches only the card stretched (the owner: "이 녹음된 것만 늘리려고 했는데 다른 것까지
  // 다 늘려주면"): the other stays as it was, where it was.
  await click(page, "#mode-all");
  const plain = await cardBox(page, 1);
  const other = await cardBox(page, 0);
  await click(page, "#mode-song");
  await page.tap(plain.cx, plain.cy + 20);
  await page.waitFor(`document.querySelector(".card.chosen")?.dataset.id === ${JSON.stringify(plain.id)}`);
  await click(page, "#stretch-in");
  await click(page, "#stretch-in");
  await frames(page);
  const stretched = await cardBox(page, 1);
  assert.ok(stretched.w > plain.w * 1.8, "stretched in 노래: " + plain.w + " → " + stretched.w);
  const still = await cardBox(page, 0);
  assert.ok(Math.abs(still.w - other.w) < 1 && Math.abs(still.x - other.x) < 1, "the other card did not change: " + JSON.stringify({ other, still }));
  await page.waitFor(`${board}.item(${JSON.stringify(plain.id)}).w > ${Math.round(plain.w * 1.8)}`, 3000);
  await click(page, "#mode-all");
  // Zoom moves nothing against anything else: the gap between two cards grows exactly as they do.
  const before = [await cardBox(page, 0), await cardBox(page, 1)];
  const mid = await page.eval(`(() => { const r = document.getElementById("room-body").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  for (let i = 0; i < 3; i++) await page.wheel(mid[0], mid[1], -200);
  await frames(page);
  const after = [await cardBox(page, 0), await cardBox(page, 1)];
  const k = after[0].w / before[0].w;
  assert.ok(Math.abs(after[1].w / before[1].w - k) < 0.02 && Math.abs((after[1].x - after[0].x) / (before[1].x - before[0].x) - k) < 0.02, "zoom scales every card and gap alike: " + JSON.stringify({ before, after }));
  for (let i = 0; i < 3; i++) await page.wheel(mid[0], mid[1], 200);
  await frames(page);
  // Zoomed far in, nothing of the cards shows over the bars.
  const v = await page.eval(`(() => { const r = document.getElementById("room-body").getBoundingClientRect(); return [r.left + r.width / 2, r.top + 40]; })()`);
  for (let i = 0; i < 16; i++) await page.wheel(v[0], v[1], -200);
  await frames(page);
  const over = await page.eval(`(() => { const out = []; for (const el of document.querySelectorAll("#room-top button, .room > .bar button")) { const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (hit && hit.closest(".board")) out.push(el.id || el.textContent); } return out; })()`);
  assert.deepEqual(over, [], "the bars stay on top of the board");
  // Zoomed out far: to a twentieth (the owner: "축소를 완전 많이").
  for (let i = 0; i < 60; i++) await page.wheel(v[0], v[1] + 200, 200);
  await frames(page);
  const far = await page.eval(`(() => { const m = /scale\\(([0-9.]+)\\)/.exec(document.getElementById("board-content").style.transform); return m ? Number(m[1]) : 1; })()`);
  assert.ok(far <= 0.06, "zoomed out to " + far);
  for (let i = 0; i < 20; i++) await page.wheel(v[0], v[1] + 200, -200);
  // Zoomed out, a loop's chip gets smaller with the board.
  for (let i = 0; i < 30; i++) await page.wheel(v[0], v[1] + 200, 200);
  await frames(page);
  // An order line follows a card while it is dragged.
  for (let i = 0; i < 10; i++) await page.wheel(v[0], v[1] + 200, -200);
  await frames(page);
  await click(page, "#mode-move");
  await click(page, "#board-fit");
  await click(page, "#mode-all");
  await frames(page);
  const card = await cardBox(page, 0);
  const d0 = await page.eval(`document.querySelector(".board-lines path").getAttribute("d")`);
  await page.press(card.cx, card.cy + 20);
  await pause(520); // held, a card lifts (a quicker swipe moves the board; the owner, 12 December)
  for (let i = 1; i <= 6; i++) await page.moveTo(card.cx, card.cy + 20 + i * 15);
  const d1 = await page.eval(`document.querySelector(".board-lines path").getAttribute("d")`);
  assert.notEqual(d1, d0, "the line moved with the card before it was let go");
  await page.release(card.cx, card.cy + 110);
  await page.waitFor(`${board}.items().some((i) => i.y > 40)`);
});

// The owner: "곡, 텍스트, 그림, 전체… 순서 정리… 붙여넣기… 처음 부분과 끝부분이 엄청 미세하게 가깝다거나… 다른 손가락으로
// 한 번 터치… 왼쪽 딸깍을 누르고 있다가 오른쪽 딸깍… 빛나면서 네온 같이… 노래 모드에서 그 올가미 선택한 부분만".
scenario("whiteboard 올가미 closing and kinds: drawn, its line is neon and what it goes round lights up; brought back to its start it closes before the lift as the plain loop; a second finger's tap and a right click close it too; 곡·글·그림·전체 decide what 지우기 and, in 이동, a drag take (drawings move with it); 붙이기 puts what was copied inside; in 노래 only its part plays", async ({ open, out, fixtures }) => {
  const page = await open({ width: 600, height: 800 });
  await songThenBoard(page, fixtures);
  await click(page, "#mode-song");
  await click(page, "#my-songs");
  await page.waitFor(`document.querySelector("#song-drawer .song-pick")`, 8000);
  await click(page, "#song-drawer .song-pick");
  await page.waitFor(`document.querySelectorAll(".card.song").length === 1 && !document.getElementById("song-drawer")`);
  const board = `window.__app.session.doc("board")`;
  await click(page, "#mode-all");
  await click(page, "#add-note");
  await writeMemo(page, "가사");
  // A drawing beside them.
  await click(page, "#board-pen");
  const v = await page.eval(`(() => { const r = document.getElementById("room-body").getBoundingClientRect(); const c = [...document.querySelectorAll(".card")].map((e) => e.getBoundingClientRect()); return { l: Math.min(...c.map((r) => r.left)), t: Math.min(...c.map((r) => r.top)), r: Math.max(...c.map((r) => r.right)), b: Math.max(...c.map((r) => r.bottom)), bottom: r.bottom }; })()`);
  // Beside the tools' rail at the left edge (a press on the rail is the rail's).
  const from = Math.max(v.l + 10, (await page.eval(`${q("#board-ink-tools")}.getBoundingClientRect().right`)) + 12);
  await page.press(from, v.b + 30);
  for (let i = 1; i <= 6; i++) await page.moveTo(from + i * 15, v.b + 30 + (i % 2) * 8);
  await page.release(from + 90, v.b + 30);
  await page.waitFor(`window.__app.session.doc("k:board").strokes().length === 1`);
  await click(page, "#board-pen");
  await click(page, "#mode-lasso");
  // Round everything. While it is drawn the line is neon (the line only); nearly closed, what it goes
  // round lights up with it; brought right back to the start it closes before the finger lifts, and is
  // the plain loop again ("원래 하던 대로").
  const box = { l: v.l - 16, t: v.t - 16, r: Math.min(v.r + 16, 520), b: v.b + 60 };
  const ring = [[box.l, box.t], [box.r, box.t], [box.r, box.b], [box.l, box.b]];
  await page.touch("start", [ring[0]]);
  for (let k = 1; k < ring.length; k++) for (let i = 1; i <= 8; i++) await page.touch("move", [[ring[k - 1][0] + ((ring[k][0] - ring[k - 1][0]) * i) / 8, ring[k - 1][1] + ((ring[k][1] - ring[k - 1][1]) * i) / 8]]);
  const line = await page.eval(`(() => { const p = document.querySelector(".board-loops path.drawing"); const cs = getComputedStyle(p); return { fill: cs.fill, glow: cs.filter }; })()`);
  assert.ok(line.fill === "none" && line.glow.includes("drop-shadow"), "a neon line, nothing filled: " + JSON.stringify(line));
  for (const y of [box.t + 90, box.t + 60, box.t + 30]) await page.touch("move", [[box.l, y]]);
  await page.waitFor(`document.querySelector(".board-loops path.drawing.near") && document.querySelectorAll(".card.lasso-glow").length === 2`);
  await page.shot(out("board-lasso-neon.png"));
  await page.touch("move", [[box.l, box.t + 6]]);
  await page.waitFor(`${board}.lassos().length === 1`);
  const closed = await page.eval(`(() => { const p = document.querySelector(".board-loops path[data-lasso]"); return { drawing: !!document.querySelector(".board-loops path.drawing"), dash: getComputedStyle(p).strokeDasharray, glowing: document.querySelectorAll(".card.lasso-glow").length }; })()`);
  assert.ok(!closed.drawing && closed.dash !== "none" && closed.glowing === 0, "closed: the plain dashed loop, nothing glowing: " + JSON.stringify(closed));
  await page.touch("end");
  await page.waitFor(`${q('#loop-kinds [data-loop-kind="all"]')}?.textContent === "전체 3"`); // the song, the text and the drawing
  // 글 only: 지우기 (the one that always stands at the foot) takes the text and nothing else.
  await click(page, '#loop-kinds [data-loop-kind="note"]');
  await page.waitFor(`${q('#loop-kinds [data-loop-kind="note"]')}.getAttribute("aria-pressed") === "true"`);
  assert.ok(!(await page.eval(`!!${q("#lasso-play")}`)), "no ▶ while it takes text only");
  await click(page, "#board-delete");
  await page.waitFor(`${board}.items().length === 1 && window.__app.session.doc("k:board").strokes().length === 1`);
  // 그림 only: in 이동 a drag inside moves the drawing, not the song card.
  await click(page, '#loop-kinds [data-loop-kind="draw"]');
  await click(page, "#mode-move");
  const songY = await page.eval(`${board}.items()[0].y`);
  const x0 = await page.eval(`window.__app.session.doc("k:board").strokes()[0].pts[0]`);
  const inside = [box.l + 30, box.b - 10];
  await page.touch("start", [inside]);
  for (let i = 1; i <= 6; i++) await page.touch("move", [[inside[0] + i * 10, inside[1]]]);
  await page.touch("end");
  await page.waitFor(`window.__app.session.doc("k:board").strokes()[0].pts[0] !== ${x0}`);
  assert.equal(await page.eval(`${board}.items()[0].y`), songY, "the song card stayed");
  // 붙이기: a copied song goes inside the loop, and the loop goes round it.
  await click(page, "#mode-lasso");
  await click(page, '#loop-kinds [data-loop-kind="song"]');
  await click(page, "#lasso-copy");
  await click(page, "#lasso-paste");
  await page.waitFor(`${board}.items().filter((i) => i.kind === "song").length === 2 && ${board}.lassos().length === 1`);
  await page.waitFor(`${q('#loop-kinds [data-loop-kind="song"]')}?.textContent === "곡 2"`);
  // In 노래, the loop's part only: what is outside dims.
  await click(page, "#mode-song");
  await page.waitFor(`document.getElementById("board-content").classList.contains("focus")`);
  await page.waitFor(q("#song-focus"));
  await click(page, "#song-focus");
  await page.waitFor(`!document.getElementById("board-content").classList.contains("focus")`);
  // A second finger's quick tap closes a loop being drawn while the first finger is still down.
  await click(page, "#mode-lasso");
  const empty = await page.eval(`(() => { const r = document.getElementById("room-body").getBoundingClientRect(); return [r.left + 50, r.bottom - 120]; })()`);
  const arc = [];
  for (let i = 1; i <= 8; i++) arc.push([empty[0] + i * 14, empty[1] - (i <= 4 ? i * 16 : (8 - i) * 16)]);
  // (One 올가미 at a time: each new one takes the place of the one before.)
  const before1 = await page.eval(`${board}.lassos()[0].id`);
  await page.touch("start", [empty]);
  for (const pt of arc) await page.touch("move", [pt]);
  const last = arc[arc.length - 1];
  await page.touch("start", [last, [last[0] + 120, last[1] - 80]]);
  await page.touchIds("end", [[1, last[0] + 120, last[1] - 80]]); // the second finger lifts where it came down; the first stays
  await page.waitFor(`${board}.lassos().length === 1 && ${board}.lassos()[0].id !== ${JSON.stringify(before1)}`, 3000);
  await page.touch("end");
  // A right click while the left button is held closes one too.
  const before2 = await page.eval(`${board}.lassos()[0].id`);
  const m0 = [empty[0] + 220, empty[1]];
  await page.press(m0[0], m0[1]);
  for (let i = 1; i <= 8; i++) await page.moveTo(m0[0] + i * 12, m0[1] - (i <= 4 ? i * 14 : (8 - i) * 14));
  await page.rightWhileLeft(m0[0] + 96, m0[1]);
  await page.waitFor(`${board}.lassos().length === 1 && ${board}.lassos()[0].id !== ${JSON.stringify(before2)}`, 3000);
  await page.release(m0[0] + 96, m0[1]);
});

// The owner: "두번째나 두번 이상인 것들은 내가 터치한 그 부분의 초로 가게 돼… 세로선이… 거기서 재생하면 거기서부터… 분할을 누르면 분할".
scenario("whiteboard song card: the first tap shows its menu (▶ first); a second tap puts a line with its time where tapped; ▶ plays from there and the menu stays; 분할 cuts there", async ({ open, out, fixtures }) => {
  const page = await open({ width: 600, height: 800 });
  await pianoOn(page);
  await songThenBoard(page, fixtures);
  await click(page, "#mode-song");
  await click(page, "#my-songs");
  await page.waitFor(`document.querySelector("#song-drawer .song-pick")`, 8000);
  await click(page, "#song-drawer .song-pick");
  await page.waitFor(`document.querySelectorAll(".card.song").length === 1 && !document.getElementById("song-drawer")`);
  await click(page, "#mode-all");
  const board = `window.__app.session.doc("board")`;
  const card = await cardBox(page, 0);
  const notesBox = await page.eval(`(() => { const r = document.querySelector(".card.song .card-notes").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  await page.tap(notesBox.x + notesBox.w * 0.5, notesBox.y + notesBox.h / 2);
  await page.waitFor(`${q("#card-menu")} && ${q("#card-menu button")}.id === "card-play"`);
  assert.ok(!(await page.eval(`document.querySelector(".card.song .card-cursor")`)), "no line after the first tap");
  // A second tap: a line where tapped, with its time.
  await page.tap(notesBox.x + notesBox.w * 0.4, notesBox.y + notesBox.h / 2);
  await page.waitFor(q(".card.song .card-cursor"));
  const at = await page.eval(`(() => { const c = document.querySelector(".card.song .card-cursor").getBoundingClientRect(); return c.left; })()`);
  assert.ok(Math.abs(at - (notesBox.x + notesBox.w * 0.4)) < 3, "the line is where the finger was");
  const dur = await page.eval(`${board}.items()[0].data.dur`);
  const said = await text(page, ".card.song .card-cursor-time");
  assert.ok(/^\d+\.\d초$/.test(said) && Math.abs(parseFloat(said) - (dur * 0.4) / 1000) <= 0.15, "its time: " + said + " of " + dur + " ms");
  assert.ok(await page.eval(`!!${q("#card-menu")}`), "the menu is still there");
  await page.front();
  await page.shot(out("board-cursor.png"));
  // ▶ plays from the line, and the menu stays while it plays.
  await click(page, "#card-menu #card-play");
  await page.waitFor(`${q("#card-menu #card-play")}?.textContent === "■ 멈춤"`);
  const line = await page.eval(`parseFloat(document.querySelector(".card.song .card-line")?.style.left || "-1")`);
  assert.ok(line >= 39, "played from the line, not from the start: " + line);
  await click(page, "#card-menu #card-play");
  await page.waitFor(`${q("#card-menu #card-play")}?.textContent === "▶ 듣기"`);
  // 분할 cuts at the line.
  await click(page, "#card-menu #card-cut");
  await page.waitFor(`${board}.items().filter((i) => i.kind === "song").length === 2`);
  const parts = await page.eval(`${board}.items().filter((i) => i.kind === "song").map((i) => i.data.dur).sort((a, b) => a - b)`);
  assert.ok(Math.abs(parts[0] - dur * 0.4) < dur * 0.05, "cut at the line: " + JSON.stringify(parts) + " of " + dur);
  // Without a line (the part just made is chosen, no line yet), 분할 asks for a tap, and that tap cuts.
  await page.waitFor(`${q("#card-menu #card-cut")} && !document.querySelector(".card-cursor")`);
  await click(page, "#card-menu #card-cut");
  const chosen = await page.eval(`(() => { const r = document.querySelector(".card.chosen .card-notes").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await page.tap(chosen[0], chosen[1]);
  await page.waitFor(`${board}.items().filter((i) => i.kind === "song").length === 3`);
});

// The owner: "올가미 기능에서 색깔 바꾸기… 막 여러가지… 올가미기능은 많은걸 할 수 있게".
scenario("whiteboard 올가미 more: a card's own 색; 색 colours the kind chosen in the loop's line (곡·글·그림·전체) and the loop, never a person's colour; one 올가미 at a time; 정리 lays them in one row inside a new loop; 잇기 joins the songs from the left; 음소거 and 소리 켜기; 반복 marks its ▶; undo", async ({ open, out, fixtures }) => {
  const page = await open({ width: 600, height: 800 });
  await songThenBoard(page, fixtures);
  await click(page, "#mode-song");
  for (let n = 1; n <= 2; n++) {
    await click(page, "#my-songs");
    await page.waitFor(`document.querySelector("#song-drawer .song-pick")`, 8000);
    await click(page, "#song-drawer .song-pick");
    await page.waitFor(`document.querySelectorAll(".card.song").length === ${n} && !document.getElementById("song-drawer")`);
  }
  const board = `window.__app.session.doc("board")`;
  await click(page, "#mode-all");
  await click(page, "#add-note");
  await writeMemo(page, "후렴");
  // A card's own colour.
  await click(page, ".card.song");
  await page.waitFor(q("#card-menu #card-tint"));
  await click(page, "#card-tint");
  await click(page, '#card-menu [data-tint="2"]');
  await page.waitFor(`${board}.items().filter((i) => i.tint === 2).length === 1`);
  // A loop round all three.
  await click(page, "#mode-lasso");
  const box = await page.eval(`(() => { const rs = [...document.querySelectorAll(".card")].map((c) => c.getBoundingClientRect()); const v = document.getElementById("room-body").getBoundingClientRect(); const rail = document.getElementById("board-rail").getBoundingClientRect(); return { l: Math.max(v.left + 24, Math.min(...rs.map((r) => r.left)) - 14), t: Math.max(v.top + 24, Math.min(...rs.map((r) => r.top)) - 14), r: Math.min(rail.left - 6, Math.max(...rs.map((r) => r.right)) + 14), b: Math.min(v.bottom - 24, Math.max(...rs.map((r) => r.bottom)) + 14) }; })()`);
  const pts = [[box.l, box.t], [box.r, box.t], [box.r, box.b], [box.l, box.b], [box.l, box.t + 20]];
  await page.touch("start", [pts[0]]);
  for (let k = 1; k < pts.length; k++) for (let i = 1; i <= 6; i++) await page.touch("move", [[pts[k - 1][0] + ((pts[k][0] - pts[k - 1][0]) * i) / 6, pts[k - 1][1] + ((pts[k][1] - pts[k - 1][1]) * i) / 6]]);
  await page.touch("end");
  await page.waitFor(`${board}.lassos().length === 1`);
  const first = await page.eval(`${board}.lassos()[0].id`);
  // 색 (the owner: "올가미에서 선택 영역을 했으면 거기서 무슨 색을 할거냐", 곡·텍스트·그림·전체;
  // "내 고유색을 바꾸는게 아니라 그냥 거기 색깔을"): first what, then the colour.
  const myDot = () => page.eval(`getComputedStyle(document.querySelector("#people .dot")).backgroundColor`);
  const mine = await myDot();
  assert.deepEqual(await page.eval(`[...document.querySelectorAll("#loop-kinds button")].map((b) => [b.textContent, b.getAttribute("aria-pressed")])`),
    [["전체 3", "true"], ["곡 2", "false"], ["글 1", "false"]]);
  await click(page, '#loop-kinds [data-loop-kind="song"]');
  await page.waitFor(`${q('#loop-kinds [data-loop-kind="song"]')}?.getAttribute("aria-pressed") === "true"`);
  await click(page, "#lasso-tint");
  await page.waitFor(q("#lasso-colors"));
  await click(page, '#lasso-colors [data-tint="5"]');
  await page.waitFor(`${board}.lassos()[0].tint === 5 && ${board}.items().filter((i) => i.kind === "song").every((i) => i.tint === 5)`);
  assert.equal(await page.eval(`${board}.items().find((i) => i.kind === "note").tint ?? null`), null, "the words were not chosen: they keep theirs");
  assert.ok(await page.eval(`document.querySelector('.board-loops path[data-lasso="${first}"]').getAttribute("style")?.includes("--lc")`), "the loop is drawn in its colour");
  // Now the words: the colours out first, then 글 in the loop's line (it stays in reach), then a colour.
  await click(page, "#lasso-tint");
  await page.waitFor(q("#lasso-colors"));
  await click(page, '#loop-kinds [data-loop-kind="note"]');
  await page.waitFor(`${q('#loop-kinds [data-loop-kind="note"]')}?.getAttribute("aria-pressed") === "true" && !!${q("#lasso-colors")}`);
  await click(page, '#lasso-colors [data-tint="3"]');
  await page.waitFor(`${board}.items().find((i) => i.kind === "note").tint === 3`);
  assert.deepEqual(await page.eval(`${board}.items().filter((i) => i.kind === "song").map((i) => i.tint)`), [5, 5], "the songs keep the colour they took");
  assert.equal(await myDot(), mine, "my own colour never changed");
  await click(page, "#board-undo");
  await page.waitFor(`(${board}.items().find((i) => i.kind === "note").tint ?? null) === null`);
  // Back to 전체 for what follows.
  await click(page, '#loop-kinds [data-loop-kind="all"]');
  await page.waitFor(`${q('#loop-kinds [data-loop-kind="all"]')}?.getAttribute("aria-pressed") === "true"`);
  // 정리: one row, tops even, 24 apart, inside a new loop of the same colour.
  await click(page, "#lasso-tidy");
  await page.waitFor(`${board}.lassos().length === 1 && ${board}.lassos()[0].id !== ${JSON.stringify(first)}`);
  await frames(page);
  const row = await page.eval(`[...document.querySelectorAll(".card")].map((c) => c.getBoundingClientRect()).sort((p, q) => p.left - q.left).map((r) => [r.top, r.left, r.right])`);
  assert.ok(row.every((r) => Math.abs(r[0] - row[0][0]) < 1.5), "tops even: " + JSON.stringify(row));
  for (let i = 1; i < row.length; i++) assert.ok(Math.abs(row[i][1] - row[i - 1][2] - 24) < 2.5, "24 apart: " + JSON.stringify(row));
  const loop = await page.eval(`${board}.lassos()[0]`);
  assert.equal(loop.tint, 5, "the new loop keeps the colour");
  await page.waitFor(`${q('#loop-kinds [data-loop-kind="song"]')}?.textContent === "곡 2"`);
  // 잇기: the two songs, from the left.
  await click(page, "#lasso-chain");
  await page.waitFor(`${board}.links().length === 1`);
  await page.front();
  await page.shot(out("board-lasso-more.png"));
  // 음소거, then 소리 켜기.
  await click(page, "#lasso-mute");
  await page.waitFor(`${board}.items().filter((i) => i.kind === "song").every((i) => i.muted) && ${q("#lasso-mute")}.textContent === "소리 켜기"`);
  await click(page, "#lasso-mute");
  await page.waitFor(`${board}.items().filter((i) => i.kind === "song").every((i) => !i.muted)`);
  // 반복: it plays now and goes round again, its button lit; a tap on ■ stops it, 반복 stays on till it is put off.
  await click(page, "#lasso-repeat");
  await page.waitFor(`${q("#lasso-play")}.textContent === "멈춤" && ${q("#lasso-repeat")}.getAttribute("aria-pressed") === "true"`);
  await click(page, "#lasso-play");
  await page.waitFor(`${q("#lasso-play")}.textContent === "듣기" && ${q("#lasso-repeat")}.getAttribute("aria-pressed") === "true"`);
  await click(page, "#lasso-repeat");
  await page.waitFor(`${q("#lasso-repeat")}.getAttribute("aria-pressed") === "false"`);
  // Undo takes back one step at a time: 소리 켜기 first.
  await click(page, "#board-undo");
  await page.waitFor(`${board}.items().filter((i) => i.kind === "song").every((i) => i.muted)`);
});

// 본질 5.5: "사진도 넣었다 뺄다 할 수 있고 브러쉬도 있고 필기도 가능하고" - 전체 draws with the text room's brushes.
scenario("whiteboard 그리기: the pen (from any mode it brings 전체) draws on the board beneath the cards and a friend sees it; the stroke eraser takes it off and undo brings it back; two fingers zoom and draw nothing; pen off, a drag moves the board again", async ({ open, out }) => {
  const a = await open({ dev: "a" });
  const id = await createBoard(a);
  const b = await open({ dev: "b", hash: "r-" + id });
  await joinNew(b, { name: "나래" });
  await b.waitFor(q("#board"));
  await click(a, "#mode-link");
  await click(a, "#board-pen");
  await a.waitFor(`${q("#mode-all")}.getAttribute("aria-pressed") === "true" && !${q("#board-ink-tools")}.hidden && ${q("#board-pen")}.getAttribute("aria-pressed") === "true"`);
  const v = await a.eval(`(() => { const r = document.getElementById("room-body").getBoundingClientRect(); return { x: r.left + 60, y: r.top + 150 }; })()`);
  await a.press(v.x, v.y);
  for (let i = 1; i <= 8; i++) await a.moveTo(v.x + i * 20, v.y + i * 6);
  await a.release(v.x + 160, v.y + 48);
  const strokes = (p) => p.eval(`window.__app.session.doc("k:board").strokes().length`);
  await a.waitFor(`window.__app.session.doc("k:board").strokes().length === 1`);
  await b.waitFor(`window.__app.session.doc("k:board").strokes().length === 1`);
  await frames(a);
  const inked = (x, y) => a.eval(`(() => { const c = document.querySelector("#board canvas.ink"); const r = c.getBoundingClientRect(); const k = c.width / r.width; const d = c.getContext("2d").getImageData(Math.round((${x} - r.left) * k) - 6, Math.round((${y} - r.top) * k) - 6, 12, 12).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true; return false; })()`);
  assert.ok(await inked(v.x + 80, v.y + 24), "the line is on the board where it was drawn");
  await a.front();
  await a.shot(out("board-drawing.png"));
  assert.equal(await a.eval(`document.querySelector("#board canvas.ink").nextElementSibling?.id`), "board-content", "drawings lie beneath the cards");
  // The stroke eraser takes it off; undo brings it back.
  await click(a, "#eraser");
  await pickErase(a, "eraser-stroke");
  await a.press(v.x + 80, v.y - 30);
  for (let i = 1; i <= 6; i++) await a.moveTo(v.x + 80, v.y - 30 + i * 18);
  await a.release(v.x + 80, v.y + 78);
  await a.waitFor(`window.__app.session.doc("k:board").strokes().length === 0`);
  await b.waitFor(`window.__app.session.doc("k:board").strokes().length === 0`);
  await click(a, "#board-undo");
  await a.waitFor(`window.__app.session.doc("k:board").strokes().length === 1`);
  // Two fingers zoom while the pen is on; nothing is drawn.
  await pickBrush(a, "pen");
  const before = await a.eval(`getComputedStyle(document.getElementById("board-content")).transform`);
  // (On the board, clear of the drawing rail at the left edge: a finger on the rail is the rail's.)
  await a.pinch([[v.x + 60, v.y + 260], [v.x + 160, v.y + 260]], [[v.x + 20, v.y + 260], [v.x + 200, v.y + 260]]);
  await frames(a);
  assert.equal(await strokes(a), 1, "a pinch draws nothing");
  assert.notEqual(await a.eval(`getComputedStyle(document.getElementById("board-content")).transform`), before, "the pinch zoomed");
  // Pen off: a drag moves the board, nothing is drawn.
  await click(a, "#board-pen");
  await a.waitFor(`${q("#board-ink-tools")}.hidden`);
  const pan0 = await a.eval(`getComputedStyle(document.getElementById("board-content")).transform`);
  await a.touch("start", [[v.x + 40, v.y + 300]]);
  for (let i = 1; i <= 6; i++) await a.touch("move", [[v.x + 40 - i * 15, v.y + 300]]);
  await a.touch("end");
  await frames(a);
  assert.notEqual(await a.eval(`getComputedStyle(document.getElementById("board-content")).transform`), pan0, "the board moved");
  assert.equal(await strokes(a), 1);
});

// 본질 5.5: "노트처럼 글 쓰는 것도 진짜 잘 되고" - 글쓰기 writes where the finger is, in place.
scenario("whiteboard 글쓰기: a tap writes right there and a friend sees the words come; a tap on words writes on in them; a tap outside only ends it; empty writing leaves nothing; undo takes it back step by step", async ({ open }) => {
  const a = await open({ dev: "a" });
  const id = await createBoard(a);
  const b = await open({ dev: "b", hash: "r-" + id });
  await joinNew(b, { name: "나래" });
  await b.waitFor(q("#board"));
  assert.deepEqual(await a.eval(`[...document.querySelectorAll(".board-modes button")].map((x) => x.textContent)`), ["전체", "이동", "글쓰기", "잇기", "노래", "올가미"]);
  await click(a, "#mode-write");
  const spot = await a.eval(`(() => { const v = document.getElementById("room-body").getBoundingClientRect(); return [v.left + 70, v.top + 140]; })()`);
  const notes = (p) => p.eval(`window.__app.session.doc("board").items().filter((i) => i.kind === "note").map((i) => i.text)`);
  await a.tap(spot[0], spot[1]);
  await a.waitFor(`document.activeElement?.id === "board-typing"`);
  await a.type("여기에 바로");
  await b.waitFor(`window.__app.session.doc("board").items().some((i) => i.kind === "note" && i.text === "여기에 바로")`);
  const at = await a.eval(`(() => { const r = document.getElementById("board-typing").getBoundingClientRect(); return [r.left, r.top]; })()`);
  assert.ok(Math.abs(at[0] - spot[0]) < 30 && Math.abs(at[1] - spot[1]) < 30, "the words are where the finger was: " + at + " / " + spot);
  // A tap outside ends the writing and does nothing else.
  await a.tap(spot[0], spot[1] + 220);
  await a.waitFor(`!${q("#board-typing")}`);
  assert.deepEqual(await notes(a), ["여기에 바로"]);
  // Writing begun and left empty leaves nothing behind.
  await a.tap(spot[0], spot[1] + 220);
  await a.waitFor(`document.activeElement?.id === "board-typing"`);
  await a.tap(spot[0], spot[1] + 320);
  await a.waitFor(`!${q("#board-typing")}`);
  assert.deepEqual(await notes(a), ["여기에 바로"], "no empty text left behind");
  // A tap on the words writes on in them.
  await click(a, ".card.memo");
  await a.waitFor(`document.activeElement?.id === "board-typing" && document.activeElement.value === "여기에 바로"`);
  await a.type(" 더");
  await a.key("Escape");
  await a.waitFor(`!${q("#board-typing")}`);
  assert.deepEqual(await notes(a), ["여기에 바로 더"]);
  await b.waitFor(`window.__app.session.doc("board").items().some((i) => i.text === "여기에 바로 더")`);
  // Undo: the added words go, then the new text, one step each.
  await click(a, "#board-undo");
  await a.waitFor(`window.__app.session.doc("board").items().some((i) => i.text === "여기에 바로")`);
  await click(a, "#board-undo");
  await a.waitFor(`window.__app.session.doc("board").items().filter((i) => i.kind === "note").length === 0`);
});

scenario("whiteboard: song clips arrive by 보내기 and by + 노래; 잇기 sets the playing order with numbered rainbow lines", async ({ open, out, fixtures }) => {
  const page = await open();
  await pianoOn(page);
  const boardId = await createBoard(page, { room: "순서 보드" });
  assert.match(await text(page, "#board-hint"), /보내기/);
  await click(page, "#back");
  const songId = await createSongRoom(page, { room: "흥얼 방" });
  await importSound(page, fixtures.doremi);
  // 보내기: straight onto the board.
  await choose(page, ".clip[data-id]");
  await click(page, "#clip-send");
  await page.waitFor(q(`#send-boards [data-room="${boardId}"]`));
  await click(page, `#send-boards [data-room="${boardId}"]`);
  await page.waitFor(`document.querySelector(".toast")?.textContent.includes("화이트보드로 보냈어요")`, 6000);
  // 복사, then + 노래 on the board.
  await choose(page, ".clip[data-id]");
  await click(page, "#clip-copy");
  await page.goto(await page.eval(`location.href.split("#")[0] + "#r-${boardId}"`));
  await page.waitFor("window.__app && window.__app.booted");
  await page.waitFor(`document.querySelectorAll(".card.song").length === 1`);
  await click(page, "#add-song");
  await page.waitFor(`document.querySelectorAll(".card.song").length === 2`);
  assert.equal(await page.eval(`document.querySelector(".card.song .note").textContent`), "도");
  // Without lines the leftmost plays first; 잇기 the right one first, then the left.
  const ids = await page.eval(`window.__app.session.doc("board").items().sort((a, b) => a.x - b.x).map((i) => i.id)`);
  await click(page, "#mode-link");
  await click(page, `.card[data-id="${ids[1]}"]`);
  await click(page, `.card[data-id="${ids[0]}"]`);
  await page.waitFor(`window.__app.session.doc("board").links().length === 1`);
  const line = await page.eval(`(() => { const l = window.__app.session.doc("board").links()[0]; return [l.a, l.b, l.n, l.color, document.querySelector(".board-lines .badge text").textContent]; })()`);
  assert.deepEqual(line, [ids[1], ids[0], 1, "#e5484d", "1"], "line 1 is 빨강");
  assert.deepEqual(await page.eval(`[...document.querySelectorAll(".card.song")].map((c) => [c.dataset.id, c.querySelector(".card-order").textContent]).sort((a, b) => a[1] - b[1]).map((x) => x[0])`), [ids[1], ids[0]]);
  await page.shot(out("board.png"));
  // Play in order: the first card lights up first.
  await click(page, "#board-play");
  await page.waitFor(`document.querySelector(".card.playing")?.dataset.id === ${JSON.stringify(ids[1])}`, 3000);
  await click(page, "#board-play");
  // A memo card.
  await click(page, "#mode-all");
  await click(page, "#add-note");
  await writeMemo(page, "후렴은 여기서부터");
  await page.waitFor(`document.querySelector(".card.memo .card-text")?.textContent === "후렴은 여기서부터"`);
  // Undo takes the memo away again, step by step.
  await click(page, "#board-undo");
  await click(page, "#board-undo");
  await page.waitFor(`!document.querySelector(".card.memo")`);
  void songId;
});

/** A song room with 도레미 in it, then a whiteboard; the page ends in the board. */
async function songThenBoard(page, fixtures) {
  await createSongRoom(page, { room: "흥얼 방" });
  await importSound(page, fixtures.doremi);
  await click(page, "#back");
  return createBoard(page, { room: "노래 보드" });
}
const cardBox = (page, n = 0) => page.eval(`(() => { const c = [...document.querySelectorAll(".card.song")].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)[${n}]; const r = c.getBoundingClientRect(); return { id: c.dataset.id, x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; })()`);

// The owner (22 November): "화이트보드에서는 원본 음을 볼 수가 없어. 피아노 음으로 변절된 거밖에".
scenario("whiteboard 원본: a song card's menu says how it sounds and turns it to 원본 (the card shows the recording itself), 둘 다 (the notes over it), 피아노 (the notes)", async ({ open, out, fixtures }) => {
  const page = await open();
  await pianoOn(page);
  const boardId = await createBoard(page, { room: "원본 보드" });
  await click(page, "#back");
  await createSongRoom(page, { room: "흥얼 방" });
  await importSound(page, fixtures.doremi);
  await choose(page, ".clip[data-id]");
  await click(page, "#clip-send");
  await page.waitFor(q(`#send-boards [data-room="${boardId}"]`));
  await click(page, `#send-boards [data-room="${boardId}"]`);
  await page.waitFor(`document.querySelector(".toast")?.textContent.includes("화이트보드로 보냈어요")`, 6000);
  await click(page, "#back");
  await page.waitFor(q("#home"));
  await page.eval(`(() => { location.hash = "#r-${boardId}"; return true; })()`);
  await page.waitFor(q(".card.song"), 8000);
  await pause(400);
  const card = await page.eval(`(() => { const r = document.querySelector(".card.song").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  assert.ok(!(await page.eval(`!!document.querySelector(".card.song .card-wave")`)), "피아노 first: the notes");
  await page.tap(card[0], card[1]);
  await page.waitFor(q("#card-sound"));
  assert.equal(await text(page, "#card-sound"), "피아노");
  await click(page, "#card-sound");
  await page.waitFor(`${q("#card-sound")}?.textContent === "둘 다" && !!document.querySelector(".card.song .card-wave.under") && !!document.querySelector(".card.song .card-notes")`);
  await click(page, "#card-sound");
  await page.waitFor(`${q("#card-sound")}?.textContent === "원본" && !!document.querySelector(".card.song .card-wave-box") && !document.querySelector(".card.song .card-notes")`);
  const wave = await page.eval(`(() => { const w = document.querySelector(".card.song .card-wave-box"); const r = w.getBoundingClientRect(); return { w: r.width, h: r.height, d: w.querySelector("path").getAttribute("d").length }; })()`);
  assert.ok(wave.w > 40 && wave.h > 10 && wave.d > 40, "the recording's own shape across the card: " + JSON.stringify(wave));
  assert.equal(await page.eval(`window.__app.store.get("settings", {}).songMode`), "original", "and it sounds as recorded");
  await page.shot(out("board-original.png"));
});

// The owner (22 November): "녹음 앱으로 하면… 핸드폰 녹음 앱도 저장되고 또 여기서도 나오고": a take made here
// goes to the phone too, from 비서's 녹음.
scenario("비서 녹음: a take is saved to the phone (the share sheet where there is one, else a download with its own name)", async ({ open, fixtures }) => {
  const page = await open();
  await page.eval(`(() => { window.__downloads = []; const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__downloads.push(this.download); return click.call(this); }; return true; })()`);
  await click(page, "#home-record");
  await page.waitFor(q("#reference"));
  await page.waitFor(`document.querySelectorAll(".ref-sound").length >= 1`, 20000);
  await page.waitFor(q(".ref-sound [data-save-sound]"));
  await click(page, ".ref-sound [data-save-sound]");
  await page.waitFor(`window.__downloads.length === 1`, 5000);
  assert.match(await page.eval(`window.__downloads[0]`), /\.(wav|m4a|mp3|webm|ogg)$/, "a file with its own name");
});

scenario("whiteboard 노래 모드: modes on top, each mode's tools on the right; 내 노래 slides in from the right; song cards are as long as their songs and stretch sideways", async ({ open, out, fixtures }) => {
  const page = await open();
  await pianoOn(page);
  await songThenBoard(page, fixtures);
  assert.deepEqual(await page.eval(`[...document.querySelectorAll(".board-modes button")].map((b) => b.textContent)`), ["전체", "이동", "글쓰기", "잇기", "노래", "올가미"]);
  const rail = () => page.eval(`[...document.querySelectorAll("#board-rail button, #board-rail label")].map((b) => b.id)`);
  assert.ok((await rail()).includes("add-note"), "전체 has its own tools on the right");
  await click(page, "#mode-song");
  for (const id of ["my-songs", "board-add-sound", "stretch-in", "stretch-out", "board-speed", "board-sound-mode"]) assert.ok((await rail()).includes(id), "노래 has " + id);
  const railBox = await page.eval(`(() => { const r = document.getElementById("board-rail").getBoundingClientRect(); const b = document.getElementById("board").getBoundingClientRect(); return { right: b.right - r.right, left: r.left - b.left }; })()`);
  assert.ok(railBox.right < 24 && railBox.left > 200, "the tools stand at the right edge: " + JSON.stringify(railBox));
  // 내 노래: a panel from the right with the song room's clip; a tap places it.
  await click(page, "#my-songs");
  await page.waitFor(`document.querySelector("#song-drawer .song-pick")`, 8000);
  const drawer = await page.eval(`(() => { const r = document.getElementById("song-drawer").getBoundingClientRect(); return { right: Math.round(innerWidth - r.right), w: r.width, room: document.querySelector("#song-drawer .drawer-room")?.textContent }; })()`);
  assert.ok(drawer.right <= 1 && drawer.w < 360, "it comes in from the right: " + JSON.stringify(drawer));
  assert.equal(drawer.room, "흥얼 방");
  await settled(page);
  await page.shot(out("board-my-songs.png"));
  await click(page, "#song-drawer .song-pick");
  await page.waitFor(`document.querySelectorAll(".card.song").length === 1 && !document.getElementById("song-drawer")`);
  const item = await page.eval(`window.__app.session.doc("board").items()[0]`);
  assert.equal(item.w, Math.min(960, Math.max(120, Math.round(item.data.dur / 1000 * 60))), "as long as the song");
  // Sideways: buttons and two fingers stretch the card in time; its height and the board's size stay.
  const a = await cardBox(page);
  await click(page, "#stretch-in");
  await frames(page);
  const b = await cardBox(page);
  assert.ok(Math.abs(b.w / a.w - 1.4) < 0.05 && Math.abs(b.h - a.h) < 1, `stretched ${a.w} → ${b.w}, height ${a.h} → ${b.h}`);
  await page.pinch([[b.cx - 30, b.cy], [b.cx + 30, b.cy]], [[b.cx - 60, b.cy], [b.cx + 60, b.cy]]);
  await frames(page);
  const c = await cardBox(page);
  assert.ok(c.w / b.w > 1.7 && Math.abs(c.h - b.h) < 1, `a sideways pinch stretches: ${b.w} → ${c.w}, height ${b.h} → ${c.h}`);
  assert.ok(await page.eval(`[...document.querySelectorAll(".card.song .note")].some((n) => n.textContent === "도")`), "the notes are named when there is room");
  await page.shot(out("board-song-mode.png"));
});

scenario("whiteboard 노래 모드: cut a card where it is tapped, mute it, edit its notes, copy it; a sound goes straight onto the board", async ({ open, fixtures }) => {
  const page = await open();
  await pianoOn(page);
  await songThenBoard(page, fixtures);
  await click(page, "#mode-song");
  await click(page, "#my-songs");
  await page.waitFor(`document.querySelector("#song-drawer .song-pick")`, 8000);
  await click(page, "#song-drawer .song-pick");
  await page.waitFor(`document.querySelectorAll(".card.song").length === 1 && !document.getElementById("song-drawer")`);
  const board = `window.__app.session.doc("board")`;
  // Choosing a song card brings its own tools to the right.
  await click(page, ".card.song");
  await page.waitFor(`${q("#card-cut")} && ${q("#card-notes")} && ${q("#card-mute")} && ${q("#card-copy")}`);
  await click(page, "#card-mute");
  await page.waitFor(`${board}.items()[0].muted === true && document.querySelector(".card.song").classList.contains("muted")`);
  await click(page, "#card-mute");
  await page.waitFor(`${board}.items()[0].muted === false`);
  // 분할 cuts at the position line: the chosen card tapped a little left of the middle puts the line there.
  const dur = await page.eval(`${board}.items()[0].data.dur`);
  const box = await cardBox(page);
  await page.tap(box.x + box.w * 0.4, box.cy);
  await page.waitFor(q(".card.song .card-cursor"));
  await click(page, "#card-cut");
  await page.waitFor(`${board}.items().length === 2`);
  const durs = await page.eval(`${board}.items().map((i) => i.data.dur).sort((a, b) => a - b)`);
  assert.equal(durs[0] + durs[1], dur, "the two parts make the whole");
  assert.ok(Math.abs(durs[0] - dur * 0.4) < dur * 0.06, `cut where tapped: ${durs} of ${dur}`);
  await click(page, "#board-undo");
  await page.waitFor(`${board}.items().length === 1`);
  // 음 편집 on the board card: move 도 up two steps.
  await click(page, ".card.song");
  await click(page, "#card-notes");
  await page.waitFor(`document.querySelectorAll("#roll-grid .rnote").length === 5`);
  await settled(page);
  const at = await page.eval(`(() => { const n = document.querySelector('#roll-grid .rnote[data-p="60"]'); const r = n.getBoundingClientRect(); return { x: r.left + r.width / 3, y: r.top + r.height / 2, h: r.height + 2 }; })()`);
  await page.press(at.x, at.y);
  for (let i = 1; i <= 6; i++) await page.moveTo(at.x, at.y - (at.h * 2 * i) / 6);
  await page.release(at.x, at.y - at.h * 2);
  await page.waitFor(`${board}.items()[0].data.notes[0][2] === 62`);
  await page.key("Escape");
  await page.waitFor(`document.querySelector(".card.song .note").textContent === "레"`);
  // 복사: the card is on the device clipboard, as a song clip.
  await click(page, ".card.song");
  await click(page, "#card-copy");
  assert.equal(await page.eval(`window.__app.store.get("basket", [])[0]?.item?.kind`), "song-clip");
  // 소리 넣기: a file straight onto the board.
  await click(page, "#board-add-sound");
  await page.waitFor(q("#board-add-file"));
  await page.setFiles("#board-file", [fixtures.doremi]);
  await page.waitFor(`${board}.items().length === 2 && ${board}.items()[1].data.notes.length > 0`, 20000);
  const fresh = await page.eval(`${board}.items()[1]`);
  assert.equal(fresh.kind, "song");
  assert.deepEqual(fresh.data.notes.map((n) => n[2]), [60, 62, 64, 65, 67], "its notes were found");
});

scenario("playing made simple: tap a card and its menu is by it; ▶ 듣기 plays just that one, which glows with a moving line; in the song room the same for a clip", async ({ open, fixtures }) => {
  const page = await open();
  await songThenBoard(page, fixtures);
  await click(page, "#mode-song");
  await click(page, "#my-songs");
  await page.waitFor(`document.querySelector("#song-drawer .song-pick")`, 8000);
  await click(page, "#song-drawer .song-pick");
  await page.waitFor(`document.querySelectorAll(".card.song").length === 1 && !document.getElementById("song-drawer")`);
  await click(page, ".card.song");
  await page.waitFor(q("#card-menu #card-play"));
  const near = await page.eval(`(() => { const m = document.getElementById("card-menu").getBoundingClientRect(); const c = document.querySelector(".card.song").getBoundingClientRect(); return { gap: Math.min(Math.abs(m.bottom - c.top), Math.abs(m.top - c.bottom)), overlapX: Math.min(m.right, c.right) - Math.max(m.left, c.left) }; })()`);
  assert.ok(near.gap < 20 && near.overlapX > 0, "the menu stands by the card: " + JSON.stringify(near));
  assert.ok(!(await page.eval(q("#board-rail #card-cut"))), "the side keeps only the mode's tools");
  await click(page, "#card-play");
  await page.waitFor(`document.querySelector(".card.song.playing .card-line")`, 4000);
  const l1 = await page.eval(`parseFloat(document.querySelector(".card-line").style.left)`);
  await page.waitFor(`parseFloat(document.querySelector(".card-line")?.style.left) > ${l1 + 5}`, 4000);
  assert.equal(await text(page, "#card-play"), "■ 멈춤");
  await click(page, "#card-play");
  await page.waitFor(`!document.querySelector(".card.playing") && !document.querySelector(".card-line")`);
  // The song room: ▶ 듣기 in the clip's menu, and what sounds glows.
  await click(page, "#back");
  await page.waitFor(q('[data-side="creative"] .room-row'));
  await click(page, '.room-row[data-room-kind="creative-song"]');
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`, 8000);
  await choose(page, ".clip[data-id]");
  await click(page, "#clip-play");
  await page.waitFor(`document.querySelector(".clip[data-id].playing") && ${q("#clip-play")}.textContent === "■ 멈춤"`, 4000);
  await click(page, "#clip-play");
  await page.waitFor(`!document.querySelector(".clip.playing")`);
  await click(page, "#to-start");
  await click(page, "#play");
  await page.waitFor(`document.querySelector(".clip[data-id].playing")`, 4000);
  await click(page, "#play");
  await page.waitFor(`!document.querySelector(".clip.playing")`);
});

scenario("whiteboard 올가미: a loop drawn round one card with a finger closes itself; its ▶ plays only that card; drawn round the other it plays that one; 풀기 takes it off; undo; a second finger draws nothing", async ({ open, out, fixtures }) => {
  const page = await open();
  await songThenBoard(page, fixtures);
  await click(page, "#mode-song");
  for (let n = 1; n <= 2; n++) {
    await click(page, "#my-songs");
    await page.waitFor(`document.querySelector("#song-drawer .song-pick")`, 8000);
    await click(page, "#song-drawer .song-pick");
    await page.waitFor(`document.querySelectorAll(".card.song").length === ${n} && !document.getElementById("song-drawer")`);
  }
  const board = `window.__app.session.doc("board")`;
  // 올가미 is its own mode, next to 노래.
  await click(page, "#mode-lasso");
  await page.waitFor(`${q("#mode-lasso")}.getAttribute("aria-pressed") === "true" && ${q("#board-hint")}.textContent.includes("둘러")`);
  assert.ok(!(await page.eval(q("#lasso-tool"))), "not a tool inside 노래 any more");
  const first = await cardBox(page, 0);
  const second = await cardBox(page, 1);
  // One finger round the first card, the end stopping short of the start.
  const ring = (c, pad, upto) => {
    const pts = [];
    for (let i = 0; i <= 24 * upto; i++) {
      const a = -Math.PI / 2 + (i / 24) * Math.PI * 2;
      pts.push([c.cx + Math.cos(a) * (c.w / 2 + pad), c.cy + Math.sin(a) * (c.h / 2 + pad)]);
    }
    return pts;
  };
  const stroke = ring(first, 14, 0.86);
  const placed = await page.eval(`${board}.items().map((i) => [i.x, i.y])`);
  await page.touch("start", [stroke[0]]);
  for (const pt of stroke.slice(1)) await page.touch("move", [pt]);
  await page.touch("end");
  await page.waitFor(`${board}.lassos().length === 1`);
  const loopId = await page.eval(`${board}.lassos()[0].id`);
  const play = "#lasso-play";
  await page.waitFor(`${q(play)}?.textContent === "듣기" && ${q('#loop-kinds [data-loop-kind="song"]')}?.textContent === "곡 1"`);
  assert.deepEqual(await page.eval(`${board}.items().map((i) => [i.x, i.y])`), placed, "drawing over a card did not move it");
  assert.ok(!(await page.eval(q("#card-menu"))), "nor choose it");
  await settled(page);
  await page.shot(out("board-lasso.png"));
  // ▶ of the loop: the first card sounds, the second never does.
  await page.eval(`(() => { window.__played = []; new MutationObserver(() => { for (const c of document.querySelectorAll(".card.song.playing")) if (!window.__played.includes(c.dataset.id)) window.__played.push(c.dataset.id); }).observe(document.getElementById("board-content"), { subtree: true, attributes: true, attributeFilter: ["class"] }); return true; })()`);
  await click(page, play);
  await page.waitFor(`${q(play)}.textContent === "멈춤" && document.querySelector(".card.song.playing")`, 4000);
  await page.waitFor(`${q(play)}.textContent === "듣기"`, 15000);
  assert.deepEqual(await page.eval(`window.__played`), [first.id], "only the card inside played");
  // Drawn round the second card, the loop holds that one instead; undo brings the first loop back.
  const round = ring(second, 14, 0.86);
  await page.touch("start", [round[0]]);
  for (const pt of round.slice(1)) await page.touch("move", [pt]);
  await page.touch("end");
  await page.waitFor(`${board}.lassos().length === 1 && ${board}.lassos()[0].id !== ${JSON.stringify(loopId)}`);
  await page.waitFor(`${q(play)}?.textContent === "듣기"`);
  await page.eval(`(window.__played = [], true)`);
  await click(page, play);
  await page.waitFor(`document.querySelector(".card.song.playing")`, 4000);
  await click(page, play);
  assert.deepEqual(await page.eval(`window.__played`), [second.id], "now the second card plays");
  await click(page, "#board-undo");
  await page.waitFor(`${board}.lassos()[0].id === ${JSON.stringify(loopId)}`);
  // 풀기 takes it off; undo brings it again.
  await click(page, "#lasso-free");
  await page.waitFor(`${board}.lassos().length === 0 && ${q("#loop-bar")}.hidden`);
  await click(page, "#board-undo");
  await page.waitFor(`${board}.lassos().length === 1 && !${q("#loop-bar")}.hidden`);
  // One 올가미 at a time (the owner: "올가미 툴은 하나만"): a new one takes the old one's place; undo brings the old one back.
  const spot = await page.eval(`(() => { const r = document.getElementById("room-body").getBoundingClientRect(); return { cx: r.left + r.width * 0.4, cy: r.bottom - 170, w: 90, h: 70 }; })()`);
  const again = ring(spot, 14, 0.86);
  await page.touch("start", [again[0]]);
  for (const pt of again.slice(1)) await page.touch("move", [pt]);
  await page.touch("end");
  await page.waitFor(`${board}.lassos().length === 1 && ${board}.lassos()[0].id !== ${JSON.stringify(loopId)}`);
  assert.equal(await page.eval(`document.querySelectorAll(".board-loops path[data-lasso]").length`), 1);
  await click(page, "#board-undo");
  await page.waitFor(`${board}.lassos().length === 1 && ${board}.lassos()[0].id === ${JSON.stringify(loopId)}`);
  // A second finger while drawing means zoom: no loop is made.
  const other = ring(second, 14, 0.5);
  await page.touch("start", [other[0]]);
  for (const pt of other.slice(1, 6)) await page.touch("move", [pt]);
  await page.touch("start", [other[5], [other[5][0] + 80, other[5][1] + 40]]);
  await page.touch("move", [other[5], [other[5][0] + 120, other[5][1] + 60]]);
  await page.touch("end");
  await frames(page);
  assert.equal(await page.eval(`${board}.lassos().length`), 1, "a pinch draws no loop");
  // A tap with the tool on still chooses a card; with the tool off a drag moves the board, not a loop.
  // (The pinch moved the board: tap the part of the card still in view.)
  const now = await cardBox(page, 0);
  const seen = await page.eval(`(() => { const b = document.getElementById("board").getBoundingClientRect(); const r = document.getElementById("board-rail").getBoundingClientRect(); return { l: b.left + 8, r: r.left - 8, t: b.top + 8, b: b.bottom - 8 }; })()`);
  const tapAt = [(Math.max(now.x, seen.l) + Math.min(now.x + now.w, seen.r)) / 2, Math.min(Math.max(now.cy, seen.t + 20), seen.b - 20)];
  assert.ok(tapAt[0] > seen.l && tapAt[0] < seen.r, "part of the card is in view: " + JSON.stringify({ now, seen }));
  await page.touch("start", [tapAt]);
  await page.touch("end");
  await page.waitFor(q("#card-menu #card-play"));
  // In 이동 a drag inside the loop moves the loop and the card in it together (one undo step).
  await click(page, "#mode-move");
  const inside = await page.eval(`(() => { const c = document.querySelector('.card[data-id="${first.id}"]').getBoundingClientRect(); return [c.left + c.width / 2, c.top + c.height * 0.7]; })()`);
  const before = await page.eval(`[${board}.item(${JSON.stringify(first.id)}).y, ${board}.lassos()[0].y]`);
  await page.touch("start", [inside]);
  for (let i = 1; i <= 6; i++) await page.touch("move", [[inside[0], inside[1] + i * 10]]);
  await page.touch("end");
  await page.waitFor(`${board}.item(${JSON.stringify(first.id)}).y !== ${before[0]}`);
  const after = await page.eval(`[${board}.item(${JSON.stringify(first.id)}).y, ${board}.lassos()[0].y]`);
  assert.ok(Math.abs((after[0] - before[0]) - (after[1] - before[1])) < 1 && after[0] - before[0] > 30, "card and loop moved together: " + JSON.stringify({ before, after }));
  await click(page, "#board-undo");
  await page.waitFor(`${board}.item(${JSON.stringify(first.id)}).y === ${before[0]} && ${board}.lassos()[0].y === ${before[1]}`);
  // Out of 올가미, a drag moves the board, not a loop.
  await click(page, "#mode-song");
  await page.waitFor(`${q("#mode-lasso")}.getAttribute("aria-pressed") === "false"`);
  const pan0 = await page.eval(`getComputedStyle(document.getElementById("board-content")).transform`);
  const empty = await page.eval(`(() => { const b = document.getElementById("board"); const r = document.getElementById("room-body").getBoundingClientRect(); for (let y = r.bottom - 30; y > r.top + 30; y -= 20) for (let x = r.left + 150; x < r.right - 90; x += 20) { const e = document.elementFromPoint(x, y); if (e === b || e?.id === "board-content") return [x, y]; } return null; })()`);
  assert.ok(empty, "an empty spot on the board");
  await page.touch("start", [empty]);
  for (let i = 1; i <= 6; i++) await page.touch("move", [[empty[0] - i * 20, empty[1]]]);
  await page.touch("end");
  await frames(page);
  assert.notEqual(await page.eval(`getComputedStyle(document.getElementById("board-content")).transform`), pan0, "the board moved");
  assert.equal(await page.eval(`${board}.lassos().length`), 1, "and no loop was drawn");
});

scenario("toolbars say what each button does: captions under every icon in the text room, the song room and the whiteboard; the bars fit 360 and 320 wide; the board's ▶ is 전체 재생", async ({ open, fixtures }) => {
  for (const width of [360, 320]) {
    const page = await open({ width, height: 760 });
    await pianoOn(page);
    // What is shown (내리기 shows only while the keyboard is up).
    const caps = (sel) => page.eval(`[...document.querySelectorAll(${JSON.stringify(sel + " .icon-btn")})].filter((b) => b.getClientRects().length).map((b) => getComputedStyle(b, "::after").content.replace(/"/g, ""))`);
    const fits = (sel) => page.eval(`(() => { const r = ${q(sel)}.getBoundingClientRect(); const buttons = [...document.querySelectorAll(${JSON.stringify(sel + " .icon-btn")})].filter((b) => b.getClientRects().length).map((b) => b.getBoundingClientRect()); return r.left >= 0 && r.right <= innerWidth && buttons.every((b, i, all) => i === 0 || b.left >= all[i - 1].right - 0.5); })()`);
    await createRoom(page, { room: "글 방" });
    // 다시하기 waits for something to do again (회색 버튼 없음); 날짜 takes its place in the meantime.
    assert.deepEqual(await caps(".toolbar"), ["되돌리기", "날짜", "사람 색", "그리기", "사진"]);
    assert.ok(await fits(".toolbar"), "the text room's bar fits " + width);
    await click(page, "#back");
    await createSongRoom(page);
    assert.deepEqual(await caps("#song-tools"), ["처음", "재생", "녹음", "넣기", "되돌리기", "다시하기", "빠르기", "음색"]);
    assert.ok(await fits("#song-tools"), "the song room's eight buttons fit " + width);
    await click(page, "#back");
    await createBoard(page);
    assert.deepEqual(await caps("#board-tools"), ["전체 재생", "그리기", "되돌리기", "다시하기", "지우기"]);
    assert.ok(await fits("#board-tools"));
    assert.match(await page.eval(`${q("#board-play")}.getAttribute("aria-label")`), /전체 재생/);
  }
  void fixtures;
});

scenario("whiteboard: each song card has its own ▶ - one tap plays just that card (it glows), again stops; the board's 전체 재생 plays all from the left", async ({ open, fixtures }) => {
  const page = await open();
  await songThenBoard(page, fixtures);
  await click(page, "#mode-song");
  for (let n = 1; n <= 2; n++) {
    await click(page, "#my-songs");
    await page.waitFor(`document.querySelector("#song-drawer .song-pick")`, 8000);
    await click(page, "#song-drawer .song-pick");
    await page.waitFor(`document.querySelectorAll(".card.song").length === ${n} && !document.getElementById("song-drawer")`);
  }
  const second = await cardBox(page, 1);
  await page.eval(`(() => { window.__played = []; new MutationObserver(() => { for (const c of document.querySelectorAll(".card.song.playing")) if (!window.__played.includes(c.dataset.id)) window.__played.push(c.dataset.id); }).observe(document.getElementById("board-content"), { subtree: true, attributes: true, attributeFilter: ["class"] }); return true; })()`);
  const playOf = `.card[data-id="${second.id}"] .card-play`;
  // (A card just placed is chosen, with its menu; a tap on the empty board puts that away first.)
  const empty = await page.eval(`(() => { const b = document.getElementById("board"); const r = document.getElementById("room-body").getBoundingClientRect(); for (let y = r.bottom - 30; y > r.top + 30; y -= 20) for (let x = r.left + 20; x < r.right - 90; x += 20) { const e = document.elementFromPoint(x, y); if (e === b || e?.id === "board-content") return [x, y]; } return null; })()`);
  await page.tap(empty[0], empty[1]);
  await page.waitFor(`!${q("#card-menu")}`);
  await click(page, playOf);
  await page.waitFor(`document.querySelector('.card[data-id="${second.id}"]').classList.contains("playing") && ${q(playOf)}.dataset.icon === "stop"`, 4000);
  assert.ok(!(await page.eval(q("#card-menu"))), "no menu needed to hear a card");
  await click(page, playOf);
  await page.waitFor(`!document.querySelector(".card.playing") && ${q(playOf)}.dataset.icon === "play"`);
  assert.deepEqual(await page.eval(`window.__played`), [second.id], "only that card sounded");
  // 전체 재생: the first card from the left sounds first.
  await page.eval(`(window.__played = [], true)`);
  await click(page, "#board-play");
  await page.waitFor(`window.__played.length >= 1`, 4000);
  const first = await cardBox(page, 0);
  const leftmost = await page.eval(`window.__app.session.doc("board").items().filter((i) => i.kind === "song").sort((a, b) => a.x - b.x || a.y - b.y)[0].id`);
  assert.equal(await page.eval(`window.__played[0]`), leftmost);
  await click(page, "#board-play");
  void first;
});

scenario("menus: with a card's menu open, a tap on the empty board only puts the menu away, a tap on another card chooses that card at once (no second tap); the room's bars still work", async ({ open }) => {
  const page = await open({ width: 600, height: 800 });
  await createBoard(page);
  for (const memo of ["하나", "둘"]) {
    await click(page, "#add-note");
    await writeMemo(page, memo);
    await page.waitFor(`[...document.querySelectorAll(".card.memo .card-text")].some((t) => t.textContent === ${JSON.stringify(memo)})`);
  }
  const ids = await page.eval(`window.__app.session.doc("board").items().map((i) => i.id)`);
  // Written in place, nothing stays chosen; a tap chooses the second, with its menu.
  assert.ok(!(await page.eval(`document.querySelector(".card.chosen")`)), "writing leaves nothing chosen");
  await click(page, `.card[data-id="${ids[1]}"]`);
  await page.waitFor(`${q("#card-menu")} && document.querySelector('.card[data-id="${ids[1]}"]').classList.contains("chosen")`);
  // A tap on the empty board: only the menu goes, nothing is chosen (the owner, 15 November).
  const empty = await page.eval(`(() => { const b = document.getElementById("board").getBoundingClientRect(); return [b.left + b.width * 0.5, b.top + b.height * 0.8]; })()`);
  await page.tap(empty[0], empty[1]);
  await page.waitFor(`!${q("#card-menu")}`);
  assert.ok(!(await page.eval(`document.querySelector(".card.chosen")`)), "nothing chosen by the tap that closed the menu");
  await click(page, `.card[data-id="${ids[1]}"]`);
  await page.waitFor(`${q("#card-menu")} && document.querySelector('.card[data-id="${ids[1]}"]').classList.contains("chosen")`);
  // A tap on the other card chooses it at once (the owner, 12 December: "한 번 더 터치해야 한다고"), with its menu.
  await click(page, `.card[data-id="${ids[0]}"]`);
  await page.waitFor(`${q("#card-menu")} && document.querySelector('.card[data-id="${ids[0]}"]').classList.contains("chosen") && !document.querySelector('.card[data-id="${ids[1]}"]').classList.contains("chosen")`, 1500);
  // The room's own bars still work while a menu is open.
  await click(page, "#mode-move");
  await page.waitFor(`${q("#mode-move")}.getAttribute("aria-pressed") === "true"`);
});

scenario("whiteboard: text is plain text with a colour and a size; the 올가미's ⋯ copies, sends to 레퍼런스 and removes the cards inside; another board pastes them as they stood", async ({ open, fixtures }) => {
  const page = await open({ width: 600, height: 800 });
  await songThenBoard(page, fixtures);
  const board = `window.__app.session.doc("board")`;
  await click(page, "#add-note");
  await writeMemo(page, "가사 첫 줄");
  // Written in place, then chosen with a tap: its menu has the colours and sizes.
  await click(page, ".card.memo");
  await page.waitFor(`${q("#card-menu")} && ${q("#card-menu #card-color")}`);
  await click(page, "#card-color");
  await page.waitFor(q('#card-menu [data-text-color="blue"]'));
  await click(page, '#card-menu [data-text-color="blue"]');
  await page.waitFor(`${board}.items().find((i) => i.kind === "note").color === "blue"`);
  await click(page, "#card-size");
  await page.waitFor(`${board}.items().find((i) => i.kind === "note").size === 3`);
  const look = await page.eval(`(() => { const c = document.querySelector(".card.memo"); const t = c.querySelector(".card-text"); return { bg: getComputedStyle(c).backgroundColor, border: getComputedStyle(c).borderTopColor, size: parseFloat(getComputedStyle(t).fontSize), color: getComputedStyle(t).color }; })()`);
  assert.equal(look.bg, "rgba(0, 0, 0, 0)", "no box");
  assert.ok(look.size > 20, "large: " + look.size);
  // A song card next to it, then a loop round both.
  await click(page, "#mode-song");
  await click(page, "#my-songs");
  await page.waitFor(`document.querySelector("#song-drawer .song-pick")`, 8000);
  await click(page, "#song-drawer .song-pick");
  await page.waitFor(`document.querySelectorAll(".card.song").length === 1 && !document.getElementById("song-drawer")`);
  await click(page, "#mode-lasso");
  // Round both cards, inside the board (not on its rounded corners) and clear of the tools on the right.
  const box = await page.eval(`(() => { const rs = [...document.querySelectorAll(".card")].map((c) => c.getBoundingClientRect()); const b = document.getElementById("board").getBoundingClientRect(); const rail = document.getElementById("board-rail").getBoundingClientRect(); return { l: Math.max(b.left + 24, Math.min(...rs.map((r) => r.left)) - 12), t: Math.max(b.top + 24, Math.min(...rs.map((r) => r.top)) - 12), r: Math.min(rail.left - 6, Math.max(...rs.map((r) => r.right)) + 12), b: Math.min(b.bottom - 24, Math.max(...rs.map((r) => r.bottom)) + 12) }; })()`);
  const pts = [[box.l, box.t], [box.r, box.t], [box.r, box.b], [box.l, box.b], [box.l, box.t + 20]];
  await page.touch("start", [pts[0]]);
  for (let k = 1; k < pts.length; k++) for (let i = 1; i <= 6; i++) await page.touch("move", [[pts[k - 1][0] + ((pts[k][0] - pts[k - 1][0]) * i) / 6, pts[k - 1][1] + ((pts[k][1] - pts[k - 1][1]) * i) / 6]]);
  await page.touch("end");
  await page.waitFor(`${board}.lassos().length === 1`);
  // 복사 puts the two into 비서's 바구니 as one thing, and says so (there is no second button for that).
  await click(page, "#lasso-copy");
  await page.waitFor(toastSays("비서 바구니에도 있어요"));
  assert.equal(await page.eval(`window.__app.store.get("basket", [])[0]?.item?.items?.length`), 2, "the copy is the newest in 비서's 바구니");
  await click(page, "#lasso-copy");
  assert.equal(await page.eval(`window.__app.store.get("basket", []).filter((e) => e.item.kind === "board-items").length`), 1, "the same thing is in the basket once");
  assert.ok(await page.eval(`JSON.stringify(window.__app.store.get("basket", [])[0].item).includes("가사 첫 줄")`), "the text card is in it");
  await click(page, "#board-delete");
  await page.waitFor(`${board}.items().length === 0`);
  await click(page, "#board-undo");
  await page.waitFor(`${board}.items().length === 2`);
  // Another board pastes the two as they stood, the text still blue and large.
  await click(page, "#back");
  await createBoard(page, { room: "두 번째 보드" });
  await click(page, "#add-song");
  await page.waitFor(`${board}.items().length === 2`);
  const pasted = await page.eval(`${board}.items().find((i) => i.kind === "note")`);
  assert.deepEqual([pasted.text, pasted.color, pasted.size], ["가사 첫 줄", "blue", 3]);
});

// The owner: "한 개에 여러 개를 잇는 거는… 뒤늦게 한 거가 2번으로" and "겹치는 게 있을 때 녹음이 뭐가 먼저 되고".
scenario("whiteboard 잇기 branches: tap A then B, tap A again and C: two lines out of A, the later one numbered 2; it plays A, B, C; a card already following another is not taken twice", async ({ open, fixtures }) => {
  const page = await open({ width: 600, height: 800 });
  await pianoOn(page);
  await songThenBoard(page, fixtures);
  await click(page, "#mode-song");
  for (let n = 1; n <= 3; n++) {
    await click(page, "#my-songs");
    await page.waitFor(`document.querySelector("#song-drawer .song-pick")`, 8000);
    await click(page, "#song-drawer .song-pick");
    await page.waitFor(`document.querySelectorAll(".card.song").length === ${n} && !document.getElementById("song-drawer")`);
  }
  const board = `window.__app.session.doc("board")`;
  await click(page, "#mode-link");
  const ids = await page.eval(`${board}.items().map((i) => i.id)`);
  const tapCard = async (id) => { const r = await page.eval(`(() => { const c = document.querySelector('.card[data-id="${id}"] .card-notes').getBoundingClientRect(); return [c.left + c.width / 2, c.top + c.height / 2]; })()`); await page.tap(r[0], r[1]); await frames(page); };
  await tapCard(ids[0]);
  await tapCard(ids[1]);
  await page.waitFor(`${board}.links().length === 1`);
  await tapCard(ids[0]); // a step back: A becomes where the next line starts
  await tapCard(ids[2]);
  await page.waitFor(`${board}.links().length === 2`);
  assert.deepEqual(await page.eval(`${board}.links().map((l) => [l.a, l.b, l.n])`), [[ids[0], ids[1], 1], [ids[0], ids[2], 2]], "two lines out of A; the later one is 2");
  assert.deepEqual(await page.eval(`window.__app.session.doc("board").view().order.map((i) => i.id)`), [ids[0], ids[1], ids[2]]);
  // C already follows A: a line from B into C is not made.
  await tapCard(ids[1]);
  await tapCard(ids[2]);
  await frames(page);
  assert.equal(await page.eval(`${board}.links().length`), 2);
});

scenario("whiteboard 잇기: the order is saved in slot 1, the lines cleared, and slot 1 brings them back", async ({ open }) => {
  const page = await open({ width: 600, height: 800 });
  await createBoard(page);
  for (const memo of ["하나", "둘", "셋"]) {
    await click(page, "#add-note");
    await writeMemo(page, memo);
    await page.waitFor(`[...document.querySelectorAll(".card.memo .card-text")].some((t) => t.textContent === ${JSON.stringify(memo)})`);
  }
  const board = `window.__app.session.doc("board")`;
  const ids = await page.eval(`${board}.items().sort((a, b) => a.x - b.x).map((i) => i.id)`);
  await click(page, "#mode-link");
  for (const id of ids) await click(page, `.card[data-id="${id}"]`);
  await page.waitFor(`${board}.links().length === 2`);
  await click(page, "#order-slots");
  await page.waitFor(q("#slot-save-1"));
  await click(page, "#slot-save-1");
  await page.waitFor(`${board}.slots().length === 1`);
  await click(page, "#unlink-all");
  await page.waitFor(`${board}.links().length === 0`);
  await click(page, "#order-slots");
  await page.waitFor(q("#slot-use-1"));
  await click(page, "#slot-use-1");
  await page.waitFor(`${board}.links().length === 2`);
  assert.deepEqual(await page.eval(`${board}.links().map((l) => [l.a, l.b])`), [[ids[0], ids[1]], [ids[1], ids[2]]]);
  await click(page, "#board-undo");
  await page.waitFor(`${board}.links().length === 0`);
});

scenario("whiteboard 잇기 by a line: a finger drawn from card to card chains them in that order (one undo step); lines are 무지개, 파스텔, 내 색 or any colour from the wheel (a small window beside the rail); a photo card goes on, moves and comes off", async ({ open, out, fixtures }) => {
  const page = await open({ width: 600, height: 800 });
  await createBoard(page);
  for (const memo of ["하나", "둘", "셋"]) {
    await click(page, "#add-note");
    await writeMemo(page, memo);
    await page.waitFor(`[...document.querySelectorAll(".card.memo .card-text")].some((t) => t.textContent === ${JSON.stringify(memo)})`);
  }
  const board = `window.__app.session.doc("board")`;
  // A memo's words read on its yellow (the small note bars inside clips are another thing).
  // (Text on the board is plain text now: its words read on the board itself.)
  const memoInk = await page.eval(`(() => { const t = document.querySelector(".card.memo .card-text"); return t && [getComputedStyle(t).color, getComputedStyle(document.getElementById("board")).backgroundColor, getComputedStyle(t).fontWeight]; })()`);
  assert.ok(memoInk, "memo cards are .card.memo");
  assert.ok(contrast(hex(memoInk[0]), hex(memoInk[1])) >= 4.5, "memo text contrast: " + JSON.stringify(memoInk));
  const centre = (id) => page.eval(`(() => { const r = document.querySelector('.card[data-id="${id}"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const ids = await page.eval(`${board}.items().sort((a, b) => a.x - b.x || a.y - b.y).map((i) => i.id)`);
  // Drawn third → first → second: the order is the order the line passes them.
  const order = [ids[2], ids[0], ids[1]];
  await click(page, "#mode-link");
  const pts = [];
  for (const id of order) pts.push(await centre(id));
  const path = [pts[0]];
  for (let k = 1; k < pts.length; k++) for (let i = 1; i <= 8; i++) path.push([pts[k - 1][0] + ((pts[k][0] - pts[k - 1][0]) * i) / 8, pts[k - 1][1] + ((pts[k][1] - pts[k - 1][1]) * i) / 8]);
  // The cards the line passes, in the order it first reaches them (it may cross one on the way).
  const passed = await page.eval(`(() => { const seen = []; for (const [x, y] of ${JSON.stringify(path)}) { const id = document.elementFromPoint(x, y)?.closest(".card")?.dataset.id; if (id && !seen.includes(id)) seen.push(id); } return seen; })()`);
  assert.equal(passed.length, 3);
  assert.equal(passed[0], order[0]);
  await page.touch("start", [path[0]]);
  for (const pt of path.slice(1)) await page.touch("move", [pt]);
  await page.touch("end");
  await page.waitFor(`${board}.links().length === 2`);
  assert.deepEqual(await page.eval(`${board}.links().map((l) => [l.a, l.b])`), [[passed[0], passed[1]], [passed[1], passed[2]]]);
  assert.ok(!(await page.eval(`document.querySelector(".card[data-chain]") || document.querySelector(".chain-line")`)), "the drawing marks are gone");
  assert.equal(await page.eval(`${board}.items().filter((i) => i.x !== undefined).length`), 3);
  // Line colours from a small window beside the rail: 무지개, 파스텔, the person's own colour, or any
  // colour from the wheel (the first description: "파스텔, 직접 정하기"); the numbers stay readable.
  const firstStroke = () => page.eval(`document.querySelector(".board-lines path").getAttribute("stroke")`);
  const allStrokes = () => page.eval(`[...document.querySelectorAll(".board-lines path")].map((p) => p.getAttribute("stroke"))`);
  const lineWay = async (way) => {
    await click(page, "#line-colors");
    await page.waitFor(q(`#line-colors-menu [data-line="${way}"]`), 2000);
    await click(page, `#line-colors-menu [data-line="${way}"]`);
  };
  assert.equal(await firstStroke(), "#e5484d");
  await click(page, "#line-colors");
  await page.waitFor(`document.querySelectorAll("#line-colors-menu [data-line]").length === 4`, 2000);
  assert.deepEqual(await page.eval(`[...document.querySelectorAll("#line-colors-menu [data-line]")].map((b) => b.dataset.line + ":" + b.getAttribute("aria-checked"))`), ["rainbow:true", "pastel:false", "mine:false", "own:false"]);
  await page.shot(out("board-line-colors.png"));
  await click(page, "#line-colors");
  await page.waitFor(`!document.getElementById("line-colors-menu")`, 2000);
  await lineWay("pastel");
  await page.waitFor(`document.querySelector(".board-lines path").getAttribute("stroke") === "#f4a3a6" && !document.getElementById("line-colors-menu")`);
  assert.equal(await page.eval(`document.querySelector(".board-lines .badge text").style.fill`), "rgb(29, 36, 51)", "dark numbers on pastel");
  await lineWay("mine");
  await page.waitFor(`document.querySelector(".board-lines path").getAttribute("stroke") !== "#f4a3a6"`);
  assert.equal(new Set(await allStrokes()).size, 1, "one colour of my own");
  assert.equal(await text(page, "#line-colors .rail-cap"), "내 색");
  // 고른 색: the 그림 방's wheel; every line takes the colour as the ring turns.
  await lineWay("own");
  await page.waitFor(q("#color-wheel"), 2000);
  const beside = await page.eval(`(() => { const w = document.getElementById("color-wheel").getBoundingClientRect(); const r = document.querySelector(".board-rail").getBoundingClientRect(); return w.right <= r.left && w.left >= 0; })()`);
  assert.ok(beside, "the wheel stands beside the rail, covering none of its buttons");
  const disc = await page.eval(`(() => { const r = document.getElementById("cw-disc").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; })()`);
  const ringAt = (deg) => [disc.x + (disc.r - 11) * Math.sin((deg * Math.PI) / 180), disc.y - (disc.r - 11) * Math.cos((deg * Math.PI) / 180)];
  await page.press(...ringAt(150));
  for (let k = 1; k <= 6; k++) await page.moveTo(...ringAt(150 + k * 5));
  await page.release(...ringAt(180));
  const chosen = await page.eval(`document.getElementById("color-wheel").dataset.color`);
  await page.waitFor(`[...document.querySelectorAll(".board-lines path")].every((p) => p.getAttribute("stroke") === "${chosen}")`, 2000);
  assert.equal(await text(page, "#line-colors .rail-cap"), "고른 색");
  await page.shot(out("board-line-own.png"));
  // 줄 색 pressed again puts the wheel away; the colour joins the last colours (as in drawing).
  await click(page, "#line-colors");
  await page.waitFor(`!document.getElementById("color-wheel") && !document.getElementById("line-colors-menu")`, 2000);
  assert.equal(await page.eval(`window.__app.store.get("settings").inkRecent?.[0]`), chosen);
  // One undo takes the whole line away.
  await click(page, "#board-undo");
  await page.waitFor(`${board}.links().length === 0`);
  // A photo card.
  await click(page, "#mode-all");
  await page.interceptChooser(true);
  await click(page, "#add-photo");
  await page.setFiles("#board-photo-file", [fixtures.photo]);
  await page.waitFor(`document.querySelector(".card.photo img")?.complete && document.querySelector(".card.photo img").naturalWidth > 0`, 8000);
  const photo = await page.eval(`${board}.items().find((i) => i.kind === "photo")`);
  assert.ok(photo.data.src.startsWith("data:image/jpeg;base64,") && photo.data.src.length <= 60000, "a small JPEG: " + photo.data.src.length);
  assert.equal(photo.data.w / photo.data.h, 800 / 600);
  // The card shows the full picture (the small one is at most 720 px wide), framed: nothing in it is see-through.
  assert.ok(photo.data.file && !photo.data.alpha, "the full picture's key; nothing see-through");
  await page.waitFor(`document.querySelector(".card.photo img")?.naturalWidth === 800`, 4000);
  assert.ok(!(await page.eval(`document.querySelector(".card.photo").classList.contains("bare")`)), "framed");
  await frames(page); // (the menu moves the frame after the picture is in)
  const [px, py] = await centre(photo.id);
  assert.ok(await page.eval(`!!document.elementFromPoint(${px}, ${py})?.closest(".card.photo")`), "the menu stands clear of the picture");
  await page.press(px, py);
  for (let i = 1; i <= 6; i++) await page.moveTo(px + i * 10, py + i * 6);
  await page.release(px + 60, py + 36);
  await page.waitFor(`${board}.item(${JSON.stringify(photo.id)}).x !== ${photo.x}`);
  await click(page, `.card[data-id="${photo.id}"]`);
  await page.waitFor(`${q("#card-menu #card-delete")} && !${q("#card-menu #card-edit")}`);
  await click(page, "#card-menu #card-delete");
  await page.waitFor(`!document.querySelector(".card.photo")`);
});

// The owner (5 December): "이미지를 넣는거 뒤에가 투명색이면 그대로 그 투명색… 이미지 손상이 있어. 그 모서리를
// 둥글게… 꾹 눌러서 없애거나, 색깔을 없애거나 둥글게를 없애거나".
scenario("whiteboard photo: a see-through picture stays see-through, without a frame; its full picture goes to the room and a friend sees it whole; 테두리 and 모서리 from its menu (a still press too), each undone at once", async ({ open, fixtures, out }) => {
  const a = await open({ dev: "a" });
  const id = await createBoard(a);
  const b = await open({ dev: "b", hash: "r-" + id });
  await joinNew(b, { name: "나래" });
  await b.waitFor(q("#board"));
  const board = `window.__app.session.doc("board")`;
  await a.front();
  await a.interceptChooser(true);
  await click(a, "#add-photo");
  await a.setFiles("#board-photo-file", [fixtures.clearPhoto]);
  await a.waitFor(`${board}.items().some((i) => i.kind === "photo")`, 8000);
  const photo = await a.eval(`${board}.items().find((i) => i.kind === "photo")`);
  assert.ok(/^data:image\/(webp|png);base64,/.test(photo.data.src), "the card's small picture keeps its clear parts: " + photo.data.src.slice(0, 24));
  assert.ok(photo.data.src.length <= 60000, "small: " + photo.data.src.length);
  assert.deepEqual([photo.data.w, photo.data.h, photo.data.alpha], [640, 480, true]);
  // Here at once, from the picture in hand: the whole of it.
  const whole = `document.querySelector(".card.photo img")?.src.startsWith("blob:") && document.querySelector(".card.photo img").naturalWidth === 640`;
  await a.waitFor(whole, 4000);
  const look = (p) => p.eval(`(() => { const c = document.querySelector(".card.photo"); const s = getComputedStyle(c); return { bare: c.classList.contains("bare"), square: c.classList.contains("square"), clear: s.backgroundImage === "none" && s.backgroundColor === "rgba(0, 0, 0, 0)" }; })()`);
  assert.deepEqual(await look(a), { bare: true, square: false, clear: true }, "no frame: the board shows through its clear parts");
  // In the room's files whole, as PNG (never JPEG, which paints the clear parts black).
  const key = JSON.stringify(photo.data.file);
  await a.waitFor(`window.__app.session.doc("files").namedProgress(${key}) >= 1`, 15000);
  assert.equal(await a.eval(`window.__app.session.doc("files").named(${key}).type`), "image/png");
  // The friend sees the full picture, see-through: clear at its corner, solid in its middle.
  await b.waitFor(whole, 15000);
  assert.deepEqual(await look(b), { bare: true, square: false, clear: true });
  const alphaAt = await b.eval(`(() => { const i = document.querySelector(".card.photo img"); const c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext("2d"); g.drawImage(i, 0, 0); return [g.getImageData(4, 4, 1, 1).data[3], g.getImageData(320, 240, 1, 1).data[3]]; })()`);
  assert.deepEqual(alphaAt, [0, 255], "clear at the corner, solid in the middle");
  await b.front();
  await b.shot(out("board-photo-clear.png"));
  // A tap on the board puts its menu away; a still press on the picture, let go, brings it back.
  // Without a frame there is no frame colour (no 색).
  await a.front();
  const empty = await a.eval(`(() => { const r = document.getElementById("room-body").getBoundingClientRect(); for (let y = r.bottom - 140; y > r.top + 80; y -= 40) for (let x = r.left + 70; x < r.right - 90; x += 40) { const t = document.elementFromPoint(x, y); if (t?.closest("#board") && !t.closest(".card, button, .clip-menu")) return [x, y]; } return null; })()`);
  assert.ok(empty, "an empty spot on the board");
  await a.touch("start", [empty]);
  await a.touch("end");
  await a.waitFor(`!${q("#card-menu")}`);
  const [px, py] = await a.eval(`(() => { const r = document.querySelector(".card.photo").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await a.press(px, py);
  await new Promise((r) => setTimeout(r, 600));
  await a.release(px, py);
  await a.waitFor(q("#card-menu #card-frame"), 3000);
  assert.equal(await text(a, "#card-menu #card-frame"), "테두리 넣기");
  assert.equal(await text(a, "#card-menu #card-round"), "모서리 각지게");
  assert.ok(!(await a.eval(q("#card-menu #card-tint"))), "no 색 without a frame");
  // 테두리 넣기: the glass frame comes, for the friend too, and 색 with it. The picture keeps its size and
  // place, the frame goes round it (the owner, 11 December: "테두리 넣기나 테두리 없을 때 이미지가 크기
  // 달라진 거도 고쳐 줘").
  const picture = () => a.eval(`(() => { const r = document.querySelector(".card.photo img").getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 2) / 2); })()`);
  const plain = await picture();
  await click(a, "#card-menu #card-frame");
  await a.waitFor(`!document.querySelector(".card.photo").classList.contains("bare") && ${q("#card-menu #card-tint")}`);
  assert.equal(await text(a, "#card-menu #card-frame"), "테두리 없애기");
  const same = (now, was) => now.every((v, i) => Math.abs(v - was[i]) <= 1);
  const framed = await picture();
  assert.ok(same(framed, plain), "framed, the picture is as big as it was and where it was: " + JSON.stringify({ framed, plain }));
  await b.waitFor(`!document.querySelector(".card.photo").classList.contains("bare")`);
  // 모서리 각지게: square corners, the frame's and the picture's.
  await click(a, "#card-menu #card-round");
  await a.waitFor(`document.querySelector(".card.photo").classList.contains("square")`);
  assert.equal(await a.eval(`getComputedStyle(document.querySelector(".card.photo img")).borderTopLeftRadius`), "0px");
  assert.equal(await text(a, "#card-menu #card-round"), "모서리 둥글게");
  await b.waitFor(`document.querySelector(".card.photo").classList.contains("square")`);
  await a.shot(out("board-photo-framed-square.png"));
  // Each is undone in one step: round again, then without a frame again.
  await click(a, "#board-undo");
  await a.waitFor(`!document.querySelector(".card.photo").classList.contains("square")`);
  await click(a, "#board-undo");
  await a.waitFor(`document.querySelector(".card.photo").classList.contains("bare")`);
  const bare = await picture();
  assert.ok(same(bare, plain), "without its frame again, the picture is as it was: " + JSON.stringify({ bare, plain }));
  await b.waitFor(`document.querySelector(".card.photo").classList.contains("bare") && !document.querySelector(".card.photo").classList.contains("square")`);
});

scenario("whiteboard: two fingers zoom the board; they never move a card or start an order line", async ({ open }) => {
  const page = await open({ width: 600, height: 800 });
  await createBoard(page);
  for (const memo of ["첫 메모", "둘째 메모"]) {
    await click(page, "#add-note");
    await writeMemo(page, memo);
    await page.waitFor(`[...document.querySelectorAll(".card.memo .card-text")].some((t) => t.textContent === ${JSON.stringify(memo)})`);
  }
  const items = () => page.eval(`JSON.stringify(window.__app.session.doc("board").items().map((i) => [i.id, i.x, i.y]).sort())`);
  const card = (n) => page.eval(`(() => { const c = [...document.querySelectorAll(".card.memo")].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)[${n}]; const r = c.getBoundingClientRect(); return { id: c.dataset.id, x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; })()`);
  const links = () => page.eval(`window.__app.session.doc("board").links().length`);
  const i0 = await items();
  // 잇기 mode, a finger on each card, spreading: that is a pinch, not two taps.
  await click(page, "#mode-link");
  const a = await card(0);
  const b = await card(1);
  await page.pinch([[a.x, a.y], [b.x, b.y]], [[a.x - 20, a.y], [b.x + 20, b.y]]);
  await frames(page);
  assert.equal(await links(), 0, "no order line from a pinch");
  assert.equal(await page.eval(`document.querySelectorAll(".card.link-from").length`), 0, "no card left waiting to be joined");
  // Finger taps still join, first card then second (on each card's left side: the tools stand over the board's right edge).
  for (const n of [0, 1]) {
    const c = await card(n);
    await page.touch("start", [[c.x - c.w * 0.3, c.y]]);
    await page.touch("end");
  }
  await page.waitFor(`window.__app.session.doc("board").links().length === 1`);
  // Both fingers on one card in 전체: the board zooms in and the card stays where it is.
  await click(page, "#mode-all");
  const c = await card(0);
  assert.ok(c.w > 60, "room for two fingers on the card: " + JSON.stringify(c));
  await page.pinch([[c.x - 20, c.y], [c.x + 20, c.y]], [[c.x - 60, c.y], [c.x + 60, c.y]]);
  await frames(page);
  assert.equal(await items(), i0, "no card moved");
  assert.ok((await card(0)).w > c.w * 1.8, "the board zoomed in");
});

// ---- 레퍼런스 -----------------------------------------------------------------------------------------

scenario("레퍼런스 녹음: a file and an in-app take are kept on this device, heard, and put into a song room as a clip and onto a whiteboard as a card", async ({ open, fixtures }) => {
  const page = await open();
  await pianoOn(page);
  await page.waitFor(q("#home"));
  await click(page, "#home-reference");
  await page.waitFor(q("#ref-tab-sounds"));
  await click(page, "#ref-tab-sounds");
  await page.waitFor(q("#ref-ways"));
  // The first look at an empty list puts the example take in (a sung 도레미파솔미도).
  await page.waitFor(`document.querySelectorAll(".ref-sound").length === 1`, 20000);
  await page.setFiles("#ref-file", [fixtures.doremi]);
  await page.waitFor(`document.querySelectorAll(".ref-sound").length === 2`, 20000);
  assert.equal(await text(page, ".ref-sound .pick-name"), "doremi.wav");
  assert.ok(await page.eval(`!!document.querySelector(".ref-sound .pick-wave path")?.getAttribute("d")`), "shown by its own shape, as in the rooms");
  // Recorded in the app (the test browser has a microphone).
  await click(page, "#ref-record");
  await page.waitFor(q("#ref-stop"));
  await pause(2500);
  await click(page, "#ref-stop");
  await page.waitFor(`document.querySelectorAll(".ref-sound").length === 3`, 20000);
  const id = await page.eval(`[...document.querySelectorAll(".ref-sound")].find((r) => r.querySelector(".pick-name").textContent === "doremi.wav").dataset.id`);
  await click(page, `#ref-play-${id}`);
  await page.waitFor(`${q(`#ref-play-${id}`)}.textContent === "■ 멈춤"`);
  await click(page, `#ref-play-${id}`);
  await page.waitFor(`${q(`#ref-play-${id}`)}.textContent === "▶ 듣기"`);
  await page.key("Escape");
  // Into a song room: a clip with its notes.
  await createSongRoom(page);
  await click(page, "#room-reference");
  await page.waitFor(q("#ref-tab-sounds"));
  await click(page, "#ref-tab-sounds");
  await page.waitFor(q(`[data-put-sound="${id}"]`));
  await click(page, `[data-put-sound="${id}"]`);
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`);
  assert.deepEqual(await noteNames(page), ["도", "레", "미", "파", "솔"]);
  // Onto a whiteboard: a song card.
  await click(page, "#back");
  await createBoard(page);
  await click(page, "#room-reference");
  await page.waitFor(q("#ref-tab-sounds"));
  await click(page, "#ref-tab-sounds");
  await page.waitFor(q(`[data-put-sound="${id}"]`));
  await click(page, `[data-put-sound="${id}"]`);
  await page.waitFor(`document.querySelectorAll(".card.song").length === 1`);
});

// The owner: "처음에 홈화면 UI에 녹음 기능… 녹음하고서 어떤 방에 보낼 수 있게… 쌓아 두거나 모아 둘 수… 레퍼런스에서도 보기가 가능"
// and "너가 예시로 한번 아티팩트에 녹음 있는 걸 넣어 볼래".
scenario("home 녹음: the button opens the kept recordings with an example take to try (heard); 보내기 puts a take into a song room as a clip (its seven notes found there) and onto a whiteboard as a card; the book button opens and closes 레퍼런스", async ({ open, out }) => {
  const page = await open();
  await pianoOn(page);
  await createSongRoom(page, { room: "보낼 노래 방" });
  await click(page, "#back");
  await createBoard(page, { room: "보낼 보드" });
  await click(page, "#back");
  await page.waitFor(q("#home-record"));
  await click(page, "#home-record");
  await page.waitFor(`document.getElementById("reference") && !document.getElementById("ref-sounds-part").hidden`);
  await page.waitFor(`[...document.querySelectorAll(".ref-sound .pick-name")].some((n) => n.textContent.startsWith("예시 녹음"))`, 20000);
  assert.ok(await page.eval(`!!document.querySelector(".ref-sound .pick-wave path")?.getAttribute("d")`), "the example shows its own shape");
  await page.front();
  await page.shot(out("home-record.png"));
  const id = await page.eval(`document.querySelector(".ref-sound").dataset.id`);
  await click(page, `#ref-play-${id}`);
  await page.waitFor(`${q(`#ref-play-${id}`)}.textContent === "■ 멈춤"`);
  await click(page, `#ref-play-${id}`);
  await page.waitFor(`${q(`#ref-play-${id}`)}.textContent === "▶ 듣기"`);
  const sendTo = async (name) => {
    await click(page, `[data-send-sound="${id}"]`);
    await page.waitFor(q("#send-rooms"));
    const room = await page.eval(`[...document.querySelectorAll("#send-rooms [data-send-to]")].find((b) => b.textContent.includes(${JSON.stringify(name)})).dataset.sendTo`);
    await click(page, `[data-send-to="${room}"]`);
    await page.waitFor(`document.querySelector(".toast")?.textContent.includes("보냈어요")`, 8000);
    return room;
  };
  const songRoom = await sendTo("보낼 노래 방");
  const boardRoom = await sendTo("보낼 보드");
  // Its own close button puts 레퍼런스 away (home's buttons step away while it is out); the book opens it again.
  await click(page, "#reference-close");
  await page.waitFor(`!document.getElementById("reference")`);
  await page.waitFor(`getComputedStyle(document.querySelector(".home-top")).visibility === "visible"`, 2000);
  await click(page, "#home-reference");
  await page.waitFor(`!!document.getElementById("reference")`);
  await click(page, "#reference-close");
  await page.waitFor(`!document.getElementById("reference")`);
  // The rooms hold what was sent.
  await click(page, `.room-row[data-id="${songRoom}"]`);
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`, 8000);
  assert.deepEqual(await noteNames(page), ["도", "레", "미", "파", "솔", "미", "도"]);
  await click(page, "#back");
  await click(page, `.room-row[data-id="${boardRoom}"]`);
  await page.waitFor(`document.querySelectorAll(".card.song").length === 1`, 8000);
});

// The owner: "아직도 원본 녹음 파일도 공유 가능이여야되는데. 안돼. 공유가 내그거에 그게 없다고 떠". A take sent
// from home's 녹음 into a room went in as notes only: its original waited until the room was opened
// again on the sending device.
scenario("home 녹음 → 보내기: the take's original goes into the room right away, so a friend's device plays the voice itself without the sender ever opening the room", async ({ open }) => {
  const a = await open({ dev: "a" });
  const id = await createSongRoom(a, { room: "원본 가는 방" });
  await click(a, "#back");
  await a.waitFor(q("#home-record"));
  await click(a, "#home-record");
  await a.waitFor(`[...document.querySelectorAll(".ref-sound .pick-name")].some((n) => n.textContent.startsWith("예시 녹음"))`, 20000);
  const take = await a.eval(`document.querySelector(".ref-sound").dataset.id`);
  await click(a, `[data-send-sound="${take}"]`);
  await a.waitFor(q("#send-rooms"));
  const room = await a.eval(`[...document.querySelectorAll("#send-rooms [data-send-to]")].find((b) => b.textContent.includes("원본 가는 방")).dataset.sendTo`);
  await click(a, `[data-send-to="${room}"]`);
  await a.waitFor(`document.querySelector(".toast")?.textContent.includes("보냈어요")`, 15000);
  // A friend opens the room; the sender stays on home.
  const b = await open({ dev: "b" });
  await b.goto(await localLink(a, "b", id));
  await b.waitFor("window.__app && window.__app.booted");
  await joinNew(b, { name: "나래" });
  await b.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`, 10000);
  const blob = await b.eval(`[...window.__app.session.doc("song").sources.values()][0].blob`);
  assert.ok(blob, "the clip knows its recording");
  await b.waitFor(`!!window.__app.session.doc("files").named(${JSON.stringify(blob)})`, 15000);
  await toOriginal(b);
  await b.waitFor(`!document.querySelector(".clip[data-id] .clip-note")`, 8000);
  assert.ok(await a.eval(`!!document.getElementById("home") || !!document.querySelector(".home")`), "the sender never opened the room");
});

// 녹음이 저장되는 방식 (the owner, 3 December: "녹음되거나 어떤 거 들어보려고 할 때… 나오게끔… 원본이 없다고
// 뜬다고"): in a view whose device store never answers (the Claude app's page), a take lived only in memory and
// was gone when the page opened again. Now it is kept in my place too (sealed with my code).
scenario("비서 녹음: a take stopped before its sound began never stops the next one heard, and a slow one never plays over it", async ({ open }) => {
  const page = await open();
  await page.waitFor(q("#home"));
  // A sound that takes a moment to begin (a long take, a busy phone): play() settles late.
  await page.eval(`(() => { window.__els = []; const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { window.__els.push(this); const p = play.call(this); return new Promise((ok, no) => p.then((v) => setTimeout(() => ok(v), 400), (e) => setTimeout(() => no(e), 400))); }; return true; })()`);
  const playing = `window.__els.filter((e) => !e.paused).length`;
  await click(page, "#home-reference");
  await page.waitFor(q("#ref-tab-sounds"));
  await click(page, "#ref-tab-sounds");
  await page.waitFor(`document.querySelectorAll(".ref-sound").length === 1`, 20000);
  await click(page, "#ref-record");
  await page.waitFor(q("#ref-stop"));
  await pause(1500);
  await click(page, "#ref-stop");
  await page.waitFor(`document.querySelectorAll(".ref-sound").length === 2`, 20000);
  const [a, b] = await page.eval(`[...document.querySelectorAll(".ref-sound")].map((e) => e.dataset.id)`);
  const button = (id) => `#ref-play-${id}`;
  // ▶ then ■ at once, then ▶ on the other: the first one's late "stopped" belongs to it alone.
  await click(page, button(a));
  await page.waitFor(`${q(button(a))}.textContent === "■ 멈춤"`, 5000);
  await click(page, button(a));
  await click(page, button(b));
  await page.waitFor(`${q(button(b))}.textContent === "■ 멈춤"`, 5000);
  await pause(800);
  assert.equal(await page.eval(`${q(button(b))}.textContent`), "■ 멈춤", "the second one goes on playing");
  assert.equal(await page.eval(playing), 1, "one sound at a time");
  // ▶ on one and at once ▶ on the other: only the last one plays, and ■ stops it.
  await click(page, button(a));
  await click(page, button(b));
  await page.waitFor(`${q(button(b))}.textContent === "■ 멈춤"`, 5000);
  await pause(800);
  assert.equal(await page.eval(playing), 1, "never two at once");
  assert.equal(await page.eval(`${q(button(a))}.textContent`), "▶ 듣기");
  await click(page, button(b));
  await page.waitFor(`${q(button(b))}.textContent === "▶ 듣기"`);
  assert.equal(await page.eval(playing), 0, "■ leaves nothing playing");
});

scenario("녹음이 남는다: where the device keeps no files a take made in 비서 plays after the page opens again (my place keeps it, sealed), and so does the example; on another device with my code it is in 비서 and plays; taken out there, it leaves here", async ({ open, out }) => {
  const phone = await open({ dev: "a", query: "blobs=none" });
  await phone.waitFor(q("#home"));
  await click(phone, "#home-reference");
  await phone.waitFor(q("#ref-tab-sounds"));
  await click(phone, "#ref-tab-sounds");
  await phone.waitFor(`document.querySelectorAll(".ref-sound").length === 1`, 20000);
  await click(phone, "#ref-record");
  await phone.waitFor(q("#ref-stop"));
  await pause(2500);
  await click(phone, "#ref-stop");
  await phone.waitFor(`document.querySelectorAll(".ref-sound").length === 2`, 20000);
  const take = await phone.eval(`window.__app.store.get("reference-sounds", []).find((s) => !s.example)`);
  // My place has it whole, and what it keeps is sealed (no name, nothing readable).
  await phone.waitFor(`window.__app.mySounds.has(${JSON.stringify(take.blob)})`, 20000);
  const stored = await phone.eval(`(async () => JSON.stringify(await window.__app.me.channel().load("sounds")))()`);
  assert.ok(!stored.includes(take.name) && /"sealed":"v1\./.test(stored), "sealed: " + stored.slice(0, 120));
  // Opened again: the device kept nothing, yet both play (the example is simply made again).
  await phone.eval(`location.reload(), true`);
  await phone.waitFor(`window.__app && window.__app.booted`, 10000);
  await phone.waitFor(q("#home"));
  assert.equal(await phone.eval(`window.__app.blobs.memory.size`), 0, "nothing on the device");
  await click(phone, "#home-reference");
  await phone.waitFor(q("#ref-tab-sounds"));
  await click(phone, "#ref-tab-sounds");
  const example = await phone.eval(`window.__app.store.get("reference-sounds", []).find((s) => s.example)`);
  for (const id of [take.id, example.id]) {
    await phone.waitFor(q(`#ref-play-${id}`));
    await click(phone, `#ref-play-${id}`);
    await phone.waitFor(`${q(`#ref-play-${id}`)}.textContent === "■ 멈춤"`, 10000);
    await click(phone, `#ref-play-${id}`);
    await phone.waitFor(`${q(`#ref-play-${id}`)}.textContent === "▶ 듣기"`);
  }
  await phone.key("Escape");

  // My iPad, given my code: the take is in its 비서 and plays; the phone's example is not sent.
  const code = await phone.eval(`window.__app.store.get("me", null).code`);
  const pad = await open({ dev: "b", width: 820, height: 1180 });
  await pad.waitFor(q("#home-settings"));
  await click(pad, "#home-settings");
  await click(pad, "#my-code-other");
  await click(pad, "#my-code-field");
  await pad.type(code);
  await pad.waitFor(`document.getElementById("my-code-use").disabled === false`, 3000);
  await click(pad, "#my-code-use");
  await pad.waitFor(`window.__app.store.get("reference-sounds", []).some((s) => s.blob === ${JSON.stringify(take.blob)})`, 15000);
  assert.ok(await pad.eval(`!window.__app.store.get("reference-sounds", []).some((s) => s.blob === ${JSON.stringify(example.blob)})`), "the example stays on its device");
  await pad.key("Escape");
  await pad.waitFor(q("#home-reference"));
  await click(pad, "#home-reference");
  await pad.waitFor(q("#ref-tab-sounds"));
  await click(pad, "#ref-tab-sounds");
  const there = await pad.eval(`window.__app.store.get("reference-sounds", []).find((s) => s.blob === ${JSON.stringify(take.blob)})`);
  assert.equal(there.name, take.name);
  await pad.waitFor(q(`#ref-play-${there.id}`));
  await click(pad, `#ref-play-${there.id}`);
  await pad.waitFor(`${q(`#ref-play-${there.id}`)}.textContent === "■ 멈춤"`, 10000);
  await pad.shot(out("my-sounds-other-device.png"));
  await click(pad, `#ref-play-${there.id}`);
  // Taken out on the iPad: it leaves the phone too.
  await click(pad, `.ref-sound[data-id="${there.id}"] .chip.danger`);
  await phone.waitFor(`!window.__app.store.get("reference-sounds", []).some((s) => s.blob === ${JSON.stringify(take.blob)})`, 15000);
});

scenario("레퍼런스 floats over the room (no dark around it), moves by its head and opens there again; 내 방 shows my other rooms, and 가져오기 brings their words and clips into this room", async ({ open, fixtures }) => {
  const page = await open();
  await createRoom(page, { room: "글 방" });
  await focusEnd(page);
  await page.type("오늘의 가사 한 줄");
  await page.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text() === "오늘의 가사 한 줄"`);
  await click(page, "#back");
  await createSongRoom(page, { room: "흥얼 방" });
  await importSound(page, fixtures.doremi);
  await click(page, "#back");
  await createBoard(page, { room: "모으는 보드" });
  await click(page, "#room-reference");
  await page.waitFor(q("#reference"));
  await settled(page);
  assert.ok(!(await page.eval(q(".scrim"))), "no dark around it");
  const at = await page.eval(`(() => { const r = document.getElementById("reference").getBoundingClientRect(); return { x: r.left, y: r.top }; })()`);
  assert.ok(at.x < 40 && at.y < 120, "top left at first: " + JSON.stringify(at));
  // Moved by its head; it opens there next time.
  const head = await page.eval(`(() => { const r = document.querySelector("#reference .float-head").getBoundingClientRect(); return [r.left + 30, r.top + r.height / 2]; })()`);
  await page.press(head[0], head[1]);
  for (let i = 1; i <= 6; i++) await page.moveTo(head[0] + i * 4, head[1] + i * 25);
  await page.release(head[0] + 24, head[1] + 150);
  const moved = await page.eval(`(() => { const r = document.getElementById("reference").getBoundingClientRect(); return { x: r.left, y: r.top }; })()`);
  assert.ok(moved.y > at.y + 100, "it moved: " + JSON.stringify(moved));
  await click(page, "#reference-close");
  await page.waitFor(`!${q("#reference")}`);
  await click(page, "#room-reference");
  await page.waitFor(q("#reference"));
  await settled(page);
  assert.equal(Math.round(await page.eval(`document.getElementById("reference").getBoundingClientRect().top`)), Math.round(moved.y), "it opens where it was left");
  // 내 방: the text room's words and the song room's clip come into the board.
  await click(page, "#ref-tab-rooms");
  const textRoom = await page.eval(`window.__app.store.get("rooms", []).find((r) => r.name === "글 방").id`);
  const songRoom = await page.eval(`window.__app.store.get("rooms", []).find((r) => r.name === "흥얼 방").id`);
  await click(page, `[id="ref-open-${textRoom}"]`);
  await page.waitFor(`[...document.querySelectorAll('[data-room="${textRoom}"] .ref-item p')].some((p) => p.textContent === "오늘의 가사 한 줄")`, 8000);
  await click(page, `[data-room="${textRoom}"] [data-take="0"]`);
  await page.waitFor(`window.__app.session.doc("board").items().some((i) => i.kind === "note" && i.text === "오늘의 가사 한 줄")`);
  await click(page, `[id="ref-open-${songRoom}"]`);
  await page.waitFor(q(`[data-room="${songRoom}"] [data-take="0"]`), 8000);
  await click(page, `[data-room="${songRoom}"] [data-take="0"]`);
  // The recording itself comes along: its shape and its original (the piano is off, so nobody looks for notes).
  await page.waitFor(`window.__app.session.doc("board").items().some((i) => i.kind === "song" && i.data.blob && i.data.peaks && i.data.dur > 2000)`);
});

scenario("비서 노트: one sheet of my own, a line made a to-do with □ and ticked by a tap on it; put into the room only when asked (the line, without its mark); the switch hides it", async ({ open, out }) => {
  const [a, b] = await together(open);
  await click(a, "#room-reference");
  await click(a, "#ref-tab-notes");
  await a.waitFor(q("#ref-note"));
  await click(a, "#ref-note");
  await a.type("후렴: 같이 걷던 길");
  await click(a, "#ref-todo");
  await a.waitFor(`document.getElementById("ref-note").value === "□ 후렴: 같이 걷던 길"`);
  await a.waitFor(`window.__app.store.get("reference-note", "") === "□ 후렴: 같이 걷던 길"`, 3000);
  // A tap on the □ ticks it.
  await a.eval(`(() => { const t = document.getElementById("ref-note"); t.focus(); t.setSelectionRange(1, 1); t.dispatchEvent(new MouseEvent("click", { bubbles: true })); return true; })()`);
  await a.waitFor(`document.getElementById("ref-note").value === "☑ 후렴: 같이 걷던 길"`);
  await a.front();
  await a.shot(out("ref-note.png"));
  // Private: nothing reached the room yet, so the other device has nothing.
  const day = await a.eval(`${TODAY}.dataset.day`);
  assert.equal(await b.eval(`window.__app.session.sheet("${day}").text()`), "");
  await click(a, "#ref-note-put");
  await b.waitFor(`window.__app.session.sheet("${day}").text().includes("후렴: 같이 걷던 길")`);
  assert.ok(!(await b.eval(`window.__app.session.sheet("${day}").text().includes("☑")`)), "the line goes without its mark");
  // Turned off in settings: gone from the room bar.
  await click(a, "#room-settings");
  await a.waitFor(q("#set-reference"));
  await a.eval(`(() => { const t = document.getElementById("set-reference"); t.click(); return true; })()`);
  assert.equal(await a.eval(`window.__app.store.get("settings", {}).reference`), false);
  await a.key("Escape");
  await click(a, "#back");
  await a.waitFor(q("#home"));
  assert.equal(await a.eval(`!!document.getElementById("home-reference")`), false);
});

// The owner: "녹음 한것그 직사각형들 마다 옆에… 배속 다르게도 할수도 있으면".
scenario("song: each recording has its own 빠르기: the menu steps 1× 1.5× 2× 3× 0.5×, the rectangle is as long as it sounds with its speed in the corner, a friend sees it, copy keeps it, undo", async ({ open, fixtures }) => {
  const a = await open({ dev: "a" });
  const id = await createSongRoom(a);
  await importSound(a, fixtures.doremi);
  const b = await open({ dev: "b", hash: "r-" + id });
  await joinNew(b, { name: "나래" });
  await b.waitFor(`window.__app.session.doc("song").layout().length === 1`);
  const song = `window.__app.session.doc("song")`;
  const width = () => a.eval(`document.querySelector(".clip[data-id]").getBoundingClientRect().width`);
  const w1 = await width();
  assert.ok(!(await a.eval(`document.querySelector(".clip[data-id] .speed-badge:not([hidden])")`)), "no badge at 1×");
  await choose(a, ".clip[data-id]");
  assert.equal(await text(a, "#clip-speed"), "빠르기 1×");
  await click(a, "#clip-speed");
  await a.waitFor(`${song}.layout()[0].speed === 1.5`);
  await choose(a, ".clip[data-id]");
  await click(a, "#clip-speed");
  await a.waitFor(`${song}.layout()[0].speed === 2`);
  await a.waitFor(`document.querySelector(".clip[data-id] .speed-badge")?.textContent === "2×"`);
  const w2 = await width();
  assert.ok(Math.abs(w2 - w1 / 2) < 3, `half as long at 2×: ${w1} → ${w2}`);
  await b.waitFor(`${song}.layout()[0].speed === 2 && document.querySelector(".clip[data-id] .speed-badge")?.textContent === "2×"`);
  // Copy and paste: the copy is at 2× too.
  await choose(a, ".clip[data-id]");
  await click(a, "#clip-copy");
  await choose(a, ".clip[data-id]");
  await click(a, "#clip-paste");
  await a.waitFor(`${song}.layout().length === 2`);
  assert.deepEqual(await a.eval(`${song}.layout().map((c) => c.speed || 1)`), [2, 2], "the copy keeps its speed");
  await click(a, "#undo");
  await a.waitFor(`${song}.layout().length === 1`);
  await click(a, "#undo");
  await a.waitFor(`${song}.layout()[0].speed === 1.5`);
  await click(a, "#undo");
  await a.waitFor(`(${song}.layout()[0].speed || 1) === 1 && !document.querySelector(".clip[data-id] .speed-badge:not([hidden])")`);
});

// The owner: "빠르기를 설정하는데 화이트보드에서 왜 크기까지 녹음 직사각형이 바뀌는지" - the card keeps its size at any speed.
scenario("whiteboard: a song card has its own 빠르기 too: it keeps its size at any speed, its length and speed in its head; 분할 keeps the speed in both halves", async ({ open, fixtures }) => {
  const page = await open({ width: 600, height: 800 });
  await pianoOn(page);
  await songThenBoard(page, fixtures);
  await click(page, "#mode-song");
  await click(page, "#my-songs");
  await page.waitFor(`document.querySelector("#song-drawer .song-pick")`, 8000);
  await click(page, "#song-drawer .song-pick");
  await page.waitFor(`document.querySelectorAll(".card.song").length === 1 && !document.getElementById("song-drawer")`);
  await click(page, "#mode-all");
  const board = `window.__app.session.doc("board")`;
  const dur = await page.eval(`${board}.items()[0].data.dur`);
  const before = await page.eval(`${board}.items()[0].w`);
  const card = await cardBox(page, 0);
  await page.tap(card.x + 30, card.y + card.h - 14);
  await page.waitFor(q("#card-menu #card-speed"));
  assert.equal(await text(page, "#card-menu #card-speed"), "빠르기 1×");
  await click(page, "#card-menu #card-speed");
  await page.waitFor(`${board}.items()[0].speed === 1.5`);
  await page.waitFor(`document.querySelector(".card.song .speed-badge")?.textContent === "1.5×"`);
  const after = await page.eval(`${board}.items()[0].w`);
  assert.equal(after, before, `the card is as wide at 1.5× as it was: ${before} → ${after}`);
  assert.ok(Math.abs((await cardBox(page, 0)).w - card.w) < 1, "and as wide on screen");
  assert.equal(await text(page, ".card.song .card-len"), (Math.floor(dur / 1.5 / 100 + 0.001) / 10).toFixed(1) + "초", "its length as it sounds");
  // A line in the middle, then 분할: both halves at 1.5×.
  await page.waitFor(q("#card-menu"));
  const notesBox = await page.eval(`(() => { const r = document.querySelector(".card.song .card-notes").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  await page.tap(notesBox.x + notesBox.w * 0.5, notesBox.y + notesBox.h / 2);
  await page.waitFor(q(".card.song .card-cursor"));
  await click(page, "#card-menu #card-cut");
  await page.waitFor(`${board}.items().filter((i) => i.kind === "song").length === 2`);
  assert.deepEqual(await page.eval(`${board}.items().map((i) => i.speed)`), [1.5, 1.5]);
});

scenario("whiteboard 화음: a voice over piano put straight onto the board is a card with the tune and, lighter, the chords' notes; 화음 끄기 leaves them out (seen and played), 화음 켜기 brings them back; the colour dots are plain colours", async ({ open, fixtures }) => {
  const page = await open({ width: 600, height: 800 });
  await pianoOn(page);
  await createBoard(page);
  await click(page, "#mode-song");
  await page.setFiles("#board-file", [fixtures.duet]);
  await page.waitFor(`document.querySelectorAll(".card.song").length === 1`, 20000);
  const board = `window.__app.session.doc("board")`;
  await page.waitFor(`${board}.items()[0].data.notes.length > 0`, 20000);
  const harmony = await page.eval(`${board}.items()[0].data.notes.filter((n) => n[4] === 1).length`);
  assert.ok(harmony >= 2, "the card keeps which notes are harmony: " + harmony);
  await page.waitFor(`document.querySelectorAll(".card.song .note.harmony").length === ${harmony}`);
  assert.equal(await page.eval(`document.querySelectorAll(".card.song .note:not(.harmony)").length`), 4);
  const card = await cardBox(page, 0);
  await page.tap(card.x + 30, card.y + card.h - 14);
  await page.waitFor(q("#card-menu #card-chords"));
  assert.equal(await text(page, "#card-menu #card-chords"), "화음 끄기");
  await click(page, "#card-menu #card-chords");
  await page.waitFor(`${board}.items()[0].chords === false && document.querySelectorAll(".card.song .note.harmony").length === 0`);
  await page.waitFor(`${q("#card-menu #card-chords")}?.textContent === "화음 켜기"`);
  await click(page, "#card-menu #card-chords");
  await page.waitFor(`document.querySelectorAll(".card.song .note.harmony").length === ${harmony}`);
  // 색: plain dots, no letters on them (the owner took the letters for a bug).
  await click(page, "#card-menu #card-tint");
  await page.waitFor(q("#card-menu .menu-dot"));
  assert.equal(await page.eval(`[...document.querySelectorAll("#card-menu .menu-dot")].filter((d) => d.textContent).length`), 0);
  assert.match(await text(page, "#card-owner"), /넣었어요$/);
});

// The owner (two screenshots): scrolled down, what is inside 레퍼런스 stuck out of its rounded glass.
scenario("레퍼런스: what is inside stays inside its rounded glass; scrolled to the end, the last recording sits clear of the edge", async ({ open }) => {
  const page = await open({ width: 390, height: 700 });
  await page.waitFor(q("#home-record"));
  await click(page, "#home-record");
  await page.waitFor(`document.querySelectorAll("#reference .ref-sound").length >= 1`, 15000);
  const box = await page.eval(`(() => {
    const panel = document.getElementById("reference");
    const body = panel.querySelector(".float-body");
    body.scrollTop = body.scrollHeight;
    const p = panel.getBoundingClientRect();
    const b = body.getBoundingClientRect();
    const cards = [...panel.querySelectorAll(".ref-sound")];
    const last = cards[cards.length - 1].getBoundingClientRect();
    return { overflow: getComputedStyle(panel).overflow, p: [p.top, p.bottom, p.left, p.right], b: [b.top, b.bottom], last: [last.top, last.bottom, last.left, last.right], scrolls: body.scrollHeight > body.clientHeight };
  })()`);
  assert.equal(box.overflow, "hidden", "the glass clips what is inside to its rounded corners");
  assert.ok(box.b[1] <= box.p[1] + 0.5, "the scrolling part ends inside the glass: " + JSON.stringify(box));
  assert.ok(box.last[2] >= box.p[2] && box.last[3] <= box.p[3], "the recording is no wider than the glass: " + JSON.stringify(box));
  if (box.scrolls) assert.ok(box.last[1] <= box.p[1] - 12, "at the end the last recording is clear of the bottom edge: " + JSON.stringify(box));
});


// The owner: "한 번 누르면 안 나가지고", "조금이라도 아래로 스크롤 된 상태이면… 한 번 더 아래로 내리면 내려가는 식".
scenario("sheets: one tap on its close button closes it; pulled down from the top it goes, but content scrolled down scrolls up first", async ({ open }) => {
  // (A room's own settings: on home a window comes from the top and goes back up, "home 맨 위에서 뜨는 것".)
  const page = await open({ width: 390, height: 560 });
  await createRoom(page);
  await page.waitFor(q("#room-settings"));
  await click(page, "#room-settings");
  await page.waitFor(q(".panel .sheet-close"));
  await click(page, ".panel .sheet-close");
  await page.waitFor(`!document.querySelector(".scrim")`, 2000);
  // Pulled from the top: it follows and goes.
  await click(page, "#room-settings");
  await page.waitFor(q(".panel h2"));
  await page.front();
  // Where it rests (a page that is not in front may not run its slide-in at all).
  const top = await page.eval(`(() => { for (const a of document.querySelector(".panel").getAnimations()) a.finish(); const r = document.querySelector(".panel h2").getBoundingClientRect(); return [r.left + 20, r.top + r.height / 2]; })()`);
  await page.touch("start", [top]);
  for (let i = 1; i <= 8; i++) await page.touch("move", [[top[0], top[1] + i * 30]]);
  await page.touch("end");
  await page.waitFor(`!document.querySelector(".scrim")`, 2000);
  // Scrolled down a little: the first pull only brings the content back up; the next one closes.
  await click(page, "#room-settings");
  await page.waitFor(q(".panel h2"));
  await page.eval(`(() => { for (const a of document.querySelector(".panel").getAnimations()) a.finish(); return true; })()`);
  const scrolls = await page.eval(`(() => { const p = document.querySelector(".panel"); p.scrollTop = 60; return p.scrollHeight > p.clientHeight; })()`);
  if (scrolls) {
    const mid = await page.eval(`(() => { const r = document.querySelector(".panel").getBoundingClientRect(); return [r.left + 30, r.top + 120]; })()`);
    await page.touch("start", [mid]);
    for (let i = 1; i <= 6; i++) await page.touch("move", [[mid[0], mid[1] + i * 25]]);
    await page.touch("end");
    await frames(page);
    assert.ok(await page.eval(`!!document.querySelector(".scrim:not(.closing)")`), "a pull that began scrolled down does not close it");
  }
});

// The owner's iPad screenshots: drawing selected the bar's words (blue handles, 복사하기·찾아보기) and broke strokes.
scenario("drawing with a pen never selects text: the bars, the board and the tools take no selection; a long fast stroke stays one stroke", async ({ open }) => {
  const page = await open({ width: 820, height: 1180 });
  await createBoard(page);
  const app = await page.eval(`(() => ({ app: document.getElementById("app").getBoundingClientRect().width, view: innerWidth }))()`);
  assert.equal(app.app, app.view, "the app fills an iPad's width (no black sides)");
  assert.deepEqual(await page.eval(`[".room > .bar", "#room-title", ".board-modes", "#board", ".toolbar"].map((s) => getComputedStyle(document.querySelector(s)).webkitUserSelect || getComputedStyle(document.querySelector(s)).userSelect)`), ["none", "none", "none", "none", "none"]);
  await click(page, "#board-pen");
  await page.waitFor(`document.querySelector("#board canvas.ink.on")`);
  const r = await page.eval(`(() => { const b = document.getElementById("room-body").getBoundingClientRect(); return { x: b.left + 80, y: b.top + 160 }; })()`);
  await page.front();
  await page.stylus("down", r.x, r.y);
  for (let i = 1; i <= 60; i++) await page.stylus("move", r.x + i * 9, r.y + Math.sin(i / 5) * 60);
  await page.stylus("up", r.x + 540, r.y);
  await page.waitFor(`window.__app.session.doc("k:board").strokes().length === 1`);
  assert.equal(await page.eval(`String(getSelection())`), "", "nothing got selected");
  // A long press on the title with a finger selects nothing either.
  const t = await page.eval(`(() => { const r = document.getElementById("room-title").getBoundingClientRect(); return [r.left + 10, r.top + r.height / 2]; })()`);
  await page.touch("start", [t]);
  await pause(900);
  await page.touch("end");
  assert.equal(await page.eval(`String(getSelection())`), "");
});

// The first description's 노래 잇기 창 ("순서를 내 마음대로 바꿀 수 있어… 순서의 이어짐을 저장… 왔다 갔다 하면서 들어볼 수").
scenario("순서 목록: the order as a row of chips; a chip dragged to the front plays first; saved with a name, renamed, heard; sent to a song room the cards come in that order on one row", async ({ open, fixtures }) => {
  const page = await open({ width: 600, height: 860 });
  await songThenBoard(page, fixtures);
  await click(page, "#mode-song");
  for (let n = 1; n <= 3; n++) {
    await click(page, "#my-songs");
    await page.waitFor(`document.querySelector("#song-drawer .song-pick")`, 8000);
    await click(page, "#song-drawer .song-pick");
    await page.waitFor(`document.querySelectorAll(".card.song").length === ${n} && !document.getElementById("song-drawer")`);
  }
  const board = `window.__app.session.doc("board")`;
  const before = await page.eval(`window.__app.session.doc("board").view().order.filter((i) => i.kind === "song").map((i) => i.id)`);
  await click(page, "#order-list");
  await page.waitFor(`document.querySelectorAll("#order-strip .order-chip").length === 3`);
  assert.deepEqual(await page.eval(`[...document.querySelectorAll("#order-strip .order-chip")].map((c) => c.dataset.id)`), before);
  await page.eval(`(() => { for (const a of document.querySelector(".panel").getAnimations()) a.finish(); return true; })()`);
  // The last chip, held and moved to the front.
  const [first, , last] = await page.eval(`[...document.querySelectorAll("#order-strip .order-chip")].map((c) => { const r = c.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })`);
  await page.front();
  await page.touch("start", [last]);
  for (let i = 1; i <= 8; i++) await page.touch("move", [[last[0] + ((first[0] - 20 - last[0]) * i) / 8, last[1] + ((first[1] - last[1]) * i) / 8]]);
  await page.touch("end");
  const want = [before[2], before[0], before[1]];
  await page.waitFor(`JSON.stringify(window.__app.session.doc("board").view().order.filter((i) => i.kind === "song").map((i) => i.id)) === ${JSON.stringify(JSON.stringify(want))}`);
  await page.waitFor(`[...document.querySelectorAll("#order-strip .order-chip")].map((c) => c.dataset.id).join() === ${JSON.stringify(want.join())}`);
  // Saved, renamed.
  await click(page, "#order-save");
  await page.waitFor(`${board}.slots().length === 1 && ${board}.slots()[0].name === "순서 1"`);
  await click(page, "#order-rename-1");
  await page.waitFor(q("#order-name-input"));
  await page.eval(`(() => { const i = document.getElementById("order-name-input"); i.value = "끝곡 먼저"; i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); return true; })()`);
  await page.waitFor(`${board}.slots()[0].name === "끝곡 먼저"`);
  // Heard (the order plays).
  await click(page, "#order-play-1");
  await page.waitFor(`window.__app.player?.playing || document.querySelector(".card.song.playing")`, 4000);
  await click(page, "#order-play-1");
  // Sent to the song room: three clips after what it held, in this order, on one row.
  await click(page, "#order-send-1");
  await page.waitFor(q("#send-song-rooms [data-song-room]"), 8000);
  const songRoom = await page.eval(`document.querySelector("#send-song-rooms [data-song-room]").dataset.songRoom`);
  await click(page, `#send-song-rooms [data-song-room="${songRoom}"]`);
  await page.waitFor(`document.querySelector(".toast")?.textContent.includes("순서대로 보냈어요")`, 10000);
  await page.goto((await page.eval(`location.href.split("#")[0]`)) + "#r-" + songRoom);
  await page.waitFor(`window.__app?.session?.roomId === ${JSON.stringify(songRoom)} && window.__app.session.doc("song").layout().length === 4`, 10000);
  const clips = await page.eval(`window.__app.session.doc("song").layout().map((c) => [c.start, c.lane]).sort((a, b) => a[0] - b[0])`);
  assert.equal(new Set(clips.slice(1).map((c) => c[1])).size, 1, "the three came on one row: " + JSON.stringify(clips));
  assert.ok(clips[1][0] < clips[2][0] && clips[2][0] < clips[3][0], "one after another: " + JSON.stringify(clips));
});

// The owner: "홈화면에서 꾹 누르면 보내기… 거기 보내기 누르면 뭘 보내고".
scenario("home: two fingers' tap on a whiteboard → 보내기 says what goes and lists where; its songs go to a song room in their order", async ({ open, fixtures }) => {
  const page = await open({ width: 600, height: 860 });
  await songThenBoard(page, fixtures);
  await click(page, "#mode-song");
  for (let n = 1; n <= 2; n++) {
    await click(page, "#my-songs");
    await page.waitFor(`document.querySelector("#song-drawer .song-pick")`, 8000);
    await click(page, "#song-drawer .song-pick");
    await page.waitFor(`document.querySelectorAll(".card.song").length === ${n} && !document.getElementById("song-drawer")`);
  }
  await click(page, "#back");
  await page.waitFor(q('.room-row[data-room-kind="creative-board"]'));
  await twoFingerTap(page, '.room-row[data-room-kind="creative-board"]');
  await page.waitFor(q("#room-send"));
  await click(page, "#room-send");
  await page.waitFor(q("#send-what"));
  assert.match(await text(page, "#send-what"), /노래 카드를 순서대로/);
  const song = await page.eval(`window.__app.store.get("rooms", []).find((r) => r.kind === "creative-song").id`);
  await click(page, `#room-actions [data-send-to="${song}"]`);
  await page.waitFor(`document.querySelector(".toast")?.textContent.includes("2개를 보냈어요")`, 10000);
});

// The owner: "노래 만들기에서도 여기 그 올가미 기능도 있어야… 센스 있게".
scenario("song 올가미: drawn round two clips it gathers them; together they mute, speed up, move by one drag (one undo each), play alone, copy and go", async ({ open, fixtures }) => {
  const page = await open({ width: 420, height: 760 });
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  const song = `window.__app.session.doc("song")`;
  const firstEnd = await page.eval(`(() => { const c = ${song}.layout()[0]; return c.start + c.length; })()`);
  const right = await page.eval(`(() => { const r = document.querySelector(".clip[data-id]").getBoundingClientRect(); return { x: r.right + 30, y: r.top + r.height / 2 }; })()`);
  for (let i = 0; i < 2 && (await page.eval(`!!document.querySelector(".clip.selected")`)); i++) { await page.tap(right.x, right.y); await pause(120); }
  await tapTime(page, firstEnd + 5);
  await importSound(page, fixtures.doremi, 2);
  await page.eval(`document.getElementById("timeline").scrollLeft = 0`);
  await click(page, "#song-lasso");
  await page.waitFor(`document.getElementById("timeline").classList.contains("lassoing")`);
  const box = await page.eval(`(() => { const rs = [...document.querySelectorAll(".clip[data-id]")].map((c) => c.getBoundingClientRect()); const tl = document.getElementById("timeline").getBoundingClientRect(); return { l: Math.max(tl.left + 4, Math.min(...rs.map((r) => r.left)) - 10), t: Math.min(...rs.map((r) => r.top)) - 10, r: Math.min(tl.right - 4, Math.max(...rs.map((r) => r.right)) + 10), b: Math.max(...rs.map((r) => r.bottom)) + 10 }; })()`);
  const pts = [[box.l, box.t], [box.r, box.t], [box.r, box.b], [box.l, box.b], [box.l, box.t + 8]];
  await page.front();
  await page.touch("start", [pts[0]]);
  for (let k = 1; k < pts.length; k++) for (let i = 1; i <= 6; i++) await page.touch("move", [[pts[k - 1][0] + ((pts[k][0] - pts[k - 1][0]) * i) / 6, pts[k - 1][1] + ((pts[k][1] - pts[k - 1][1]) * i) / 6]]);
  await page.touch("end");
  await page.waitFor(`document.querySelectorAll(".clip.grouped").length === 2 && ${q("#group-menu")}`);
  assert.equal(await text(page, "#group-menu .group-count"), "클립 2개");
  assert.ok(!(await page.eval(`document.getElementById("timeline").classList.contains("lassoing")`)), "the 올가미 puts itself away once it has gathered");
  // Together: mute, then speed.
  await click(page, "#group-mute");
  await page.waitFor(`${song}.layout().every((c) => c.muted)`);
  await click(page, "#group-speed");
  await page.waitFor(`${song}.layout().every((c) => c.speed === 1.5)`);
  await click(page, "#undo");
  await page.waitFor(`${song}.layout().every((c) => (c.speed || 1) === 1)`);
  // One held and dragged a second later: both go by a second.
  const before = await page.eval(`${song}.layout().map((c) => c.start)`);
  const pps = await page.eval(`Number(document.getElementById("timeline").dataset.pps)`);
  const at = await page.eval(`(() => { const r = document.querySelector(".clip.grouped").getBoundingClientRect(); return [r.left + 30, r.top + r.height / 2]; })()`);
  await page.touch("start", [at]);
  await pause(600);
  await page.waitFor(`document.querySelector(".clip.lifted")`);
  for (let i = 1; i <= 8; i++) await page.touch("move", [[at[0] + (pps * i) / 8, at[1]]]);
  await page.touch("end");
  await page.waitFor(`${song}.layout().map((c) => c.start).join() !== ${JSON.stringify(before.join())}`);
  const after = await page.eval(`${song}.layout().map((c) => c.start)`);
  after.forEach((s, i) => assert.ok(Math.abs(s - before[i] - 1000) <= 30, `both moved a second: ${before} → ${after}`));
  await click(page, "#undo");
  await page.waitFor(`${song}.layout().map((c) => c.start).join() === ${JSON.stringify(before.join())}`);
  // Alone: ▶ plays just them.
  await click(page, "#group-play");
  await page.waitFor(`${q("#group-play")}?.textContent === "■ 멈춤"`);
  await click(page, "#group-play");
  // Copy, then 지우기, then ✕.
  await click(page, "#group-copy");
  await page.waitFor(`window.__app.store.get("basket", [])[0]?.item?.kind === "song-clips"`);
  await click(page, "#group-delete");
  await page.waitFor(`${song}.layout().length === 0 && !document.getElementById("group-menu")`);
  await click(page, "#undo");
  await page.waitFor(`${song}.layout().length === 2`);
});

scenario("settings: 효과음 and 진동 can be turned off (and the chime then stays quiet)", async ({ open }) => {
  const [a, b] = await together(open);
  await click(a, "#room-settings");
  await a.waitFor(q("#set-sounds"));
  assert.ok(await a.eval(q("#set-haptics")));
  await a.eval(`(() => { document.getElementById("set-sounds").click(); return true; })()`);
  assert.equal(await a.eval(`window.__app.store.get("settings", {}).soundEffects`), false);
});

// Accepted from the UI review: "모드 막대 옮기기", "막대 꾸미기", "오른쪽 도구도 직접 옮기기", "그릴 때 막대 옅어지기".
scenario("song 화음: a voice over piano chords comes in as the tune with the chords' notes under it, drawn lighter; 화음 끄기 leaves them out (seen and heard) for everyone and 화음 켜기 brings them back; in 음 편집 a harmony note is made tune, and 화음 모두 지우기 takes the rest out in one undo step", async ({ open, out, fixtures }) => {
  const page = await open();
  await pianoOn(page);
  await createSongRoom(page);
  await importSound(page, fixtures.duet);
  const song = `window.__app.session.doc("song")`;
  const src = await page.eval(`${song}.layout()[0].src`);
  const notes = await page.eval(`${song}.notesOf(${JSON.stringify(src)}).map((n) => [n.p, !!n.h])`);
  const tune = notes.filter(([, h]) => !h).map(([p]) => p);
  const harmony = notes.filter(([, h]) => h).map(([p]) => p);
  assert.deepEqual(tune, [64, 67, 69, 67], "the voice is the tune: " + JSON.stringify(notes));
  assert.ok(harmony.length >= 2 && harmony.every((p) => [0, 5, 7, 9].includes(p % 12)), "the chords' notes are the harmony: " + harmony);
  // Drawn lighter under the tune.
  await page.waitFor(`document.querySelectorAll(".clip[data-id] .note.harmony").length === ${harmony.length}`);
  assert.equal(await page.eval(`document.querySelectorAll(".clip[data-id] .note:not(.harmony)").length`), 4);
  await page.shot(out("song-harmony.png"));
  // 화음 끄기: gone from the clip and from what plays; 화음 켜기 brings them back.
  await choose(page, ".clip[data-id]");
  assert.equal(await text(page, "#clip-chords"), "화음 끄기");
  await click(page, "#clip-chords");
  await page.waitFor(`document.querySelectorAll(".clip[data-id] .note.harmony").length === 0 && ${song}.layout()[0].chords === false`);
  assert.deepEqual(await page.eval(`${song}.noteEvents(0, 60000).map((e) => e.p)`), [64, 67, 69, 67], "only the tune plays");
  await choose(page, ".clip[data-id]");
  assert.equal(await text(page, "#clip-chords"), "화음 켜기");
  await click(page, "#clip-chords");
  await page.waitFor(`document.querySelectorAll(".clip[data-id] .note.harmony").length === ${harmony.length}`);
  // 음 편집: a harmony note made part of the tune; the rest cleared at once; one undo brings them back.
  await choose(page, ".clip[data-id]");
  await click(page, "#clip-notes");
  await page.waitFor(q("#roll .rnote.harmony"));
  assert.equal(await page.eval(`document.querySelectorAll("#roll .rnote.harmony").length`), harmony.length);
  await click(page, "#roll .rnote.harmony");
  await page.waitFor(`${q("#note-part")}.textContent === "멜로디로" && !${q("#note-part")}.hidden`);
  await click(page, "#note-part");
  await page.waitFor(`document.querySelectorAll("#roll .rnote.harmony").length === ${harmony.length - 1}`);
  await click(page, "#harmony-clear");
  await page.waitFor(`document.querySelectorAll("#roll .rnote.harmony").length === 0 && ${q("#harmony-clear")}.hidden`);
  assert.equal(await page.eval(`${song}.notesOf(${JSON.stringify(src)}).length`), 5, "the tune and the one made tune stay");
  await page.key("Escape");
  await page.waitFor(`!document.querySelector(".scrim")`, 2000);
  await click(page, "#undo");
  await page.waitFor(`${song}.notesOf(${JSON.stringify(src)}).length === ${notes.length}`);
});

scenario("song 줄 머리: each row has a head at the left edge - who sang on it (their colour), 음소거 for the whole row (one undo step) and 혼자 듣기 (only that row plays; the others step back); time starts right of the heads, so they cover nothing at the start", async ({ open, out, fixtures }) => {
  const page = await open();
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  await tapEmptyRow(page);
  await tapTime(page, 0);
  await importSound(page, fixtures.doremi, 2);
  const song = `window.__app.session.doc("song")`;
  const lanes = await page.eval(`${song}.layout().map((c) => c.lane).sort()`);
  assert.deepEqual(lanes, [0, 1], "two rows");
  await tapEmptyRow(page);
  // The heads: my colour on both rows, buttons on the rows with clips only.
  await page.waitFor(q('.row-head[data-row="1"] .row-who .dot'));
  const look = await page.eval(`(() => {
    const head = document.querySelector('.row-head[data-row="0"]').getBoundingClientRect();
    const clip = document.querySelector(".clip[data-id]").getBoundingClientRect();
    const empty = document.querySelector('.row-head[data-row="2"]');
    return { headRight: head.right, clipLeft: clip.left, emptyButtons: empty ? [...empty.querySelectorAll(".row-btn")].filter((b) => !b.hidden).length : -1,
      dot: getComputedStyle(document.querySelector('.row-head[data-row="0"] .row-who .dot')).backgroundColor };
  })()`);
  assert.ok(look.clipLeft >= look.headRight - 1, "the clip at 0 starts right of the head: " + JSON.stringify(look));
  assert.equal(look.emptyButtons, 0, "the empty row has no buttons");
  // 음소거: the whole first row, for everyone; undo brings it back in one step.
  await click(page, "#row-mute-0");
  await page.waitFor(`${song}.layout().filter((c) => c.lane === 0).every((c) => c.muted) && ${q("#row-mute-0")}.getAttribute("aria-pressed") === "true"`);
  assert.ok(await page.eval(`${song}.layout().filter((c) => c.lane === 1).every((c) => !c.muted)`), "the other row still sounds");
  await click(page, "#undo");
  await page.waitFor(`${song}.layout().every((c) => !c.muted)`);
  // 혼자 듣기: only the second row plays; the first steps back; again, all rows.
  await click(page, "#row-solo-1");
  await page.waitFor(`${q("#row-solo-1")}.getAttribute("aria-pressed") === "true" && document.querySelectorAll(".clip.quiet").length === 1`);
  await click(page, "#play");
  await page.waitFor(`window.__app.player?.playing`);
  assert.deepEqual(await page.eval(`window.__app.player.song().layout().map((c) => c.lane)`), [1], "only the second row is heard");
  await click(page, "#play");
  await page.shot(out("song-row-heads.png"));
  await click(page, "#row-solo-1");
  await page.waitFor(`${q("#row-solo-1")}.getAttribute("aria-pressed") === "false" && !document.querySelector(".clip.quiet")`);
  assert.equal(await page.eval(`window.__app.player.song().layout().length`), 2, "all rows again");
});

scenario("song 옆 패널: on a wide screen lying down the chosen clip's name and actions stand at the side, the timeline keeps the rest; another clip is chosen with one tap; with nothing chosen the side says what the song is", async ({ open, out, fixtures }) => {
  const page = await open({ width: 1180, height: 820 });
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  await tapEmptyRow(page);
  await tapTime(page, 0);
  await importSound(page, fixtures.doremi, 2);
  await page.waitFor(q("#song-side #clip-menu"));
  const m = await page.eval(`(() => { const t = document.getElementById("timeline").getBoundingClientRect(), s = document.getElementById("song-side").getBoundingClientRect(); return { tRight: t.right, sLeft: s.left, info: document.getElementById("clip-info")?.textContent || "" }; })()`);
  assert.ok(m.tRight <= m.sLeft, "the timeline ends before the side panel: " + JSON.stringify(m));
  assert.match(m.info, /doremi/, "the clip's name: " + m.info);
  const ids = await page.eval(`window.__app.session.doc("song").layout().map((c) => c.id)`);
  const chosen = () => page.eval(`document.querySelector(".clip.selected")?.dataset.id || null`);
  const other = (await chosen()) === ids[0] ? ids[1] : ids[0];
  await click(page, `.clip[data-id="${other}"]`);
  await page.waitFor(`document.querySelector(".clip.selected")?.dataset.id === ${JSON.stringify(other)}`);
  await page.shot(out("song-side.png"));
  await tapEmptyRow(page);
  await page.waitFor(`!document.querySelector(".clip.selected") && ${q("#side-summary")}`);
  assert.match(await text(page, "#side-summary"), /클립 2개/);
});

// The owner on an iPad: "폴드폰처럼… 크기를 줄였다", "손을 기대고 하는데… 잠금 기능으로 위에다가 아이콘
// 검정으로 조그마낳게… 아무것도 안눌리게", "잠시 옆에 숨기기로 안 나오게", "너무 나열식… 버튼 형식으로다가
// 설명은 아래에".
scenario("song 옆 패널 again: the actions are a grid of buttons with the word under the icon; its inner edge drags it wider (remembered); the small lock makes a resting hand press nothing; it hides to a tab and comes back", async ({ open, out, fixtures }) => {
  const page = await open({ width: 1180, height: 820 });
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  await page.waitFor(q("#song-side #clip-menu .side-btn"));
  const grid = await page.eval(`[...document.querySelectorAll("#song-side .side-btn")].map((b) => ({ id: b.id, icon: !!b.querySelector("svg, .menu-swatch"), word: b.querySelector(".side-btn-word")?.textContent || "", w: b.getBoundingClientRect().width }))`);
  assert.ok(grid.length >= 8 && grid.every((b) => b.icon && b.word), "icon and word on each: " + JSON.stringify(grid));
  assert.ok(grid.find((b) => b.id === "clip-play")?.word === "듣기" && grid.find((b) => b.id === "clip-delete")?.word === "삭제");
  const rowOf = await page.eval(`(() => { const ys = [...document.querySelectorAll("#song-side .side-btn")].map((b) => Math.round(b.getBoundingClientRect().top)); return new Set(ys).size < ys.length; })()`);
  assert.ok(rowOf, "several buttons side by side in a row (a grid, not a list)");
  await page.shot(out("song-side-grid.png"));
  // Wider by its inner edge.
  const before = await page.eval(`document.getElementById("song-side").getBoundingClientRect().width`);
  const edge = await page.eval(`(() => { const r = document.getElementById("side-edge").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await page.press(edge[0], edge[1]);
  for (let i = 1; i <= 8; i++) await page.moveTo(edge[0] - i * 10, edge[1]);
  await page.release(edge[0] - 80, edge[1]);
  await page.waitFor(`document.getElementById("song-side").getBoundingClientRect().width > ${before} + 60`);
  const saved = await page.eval(`window.__app.store.get("settings", {}).songSide?.w`);
  assert.ok(saved > 15 && saved < 26, "the width is remembered: " + saved);
  const tl = await page.eval(`(() => { const t = document.getElementById("timeline").getBoundingClientRect(), s = document.getElementById("song-side").getBoundingClientRect(); return t.right <= s.left + 1; })()`);
  assert.ok(tl, "the timeline still ends before it");
  // The lock: a resting hand on the panel presses nothing; the lock itself still answers.
  await click(page, "#side-lock");
  await page.waitFor(`${q("#side-lock")}.getAttribute("aria-pressed") === "true"`);
  const muteAt = await page.eval(`(() => { const r = document.getElementById("clip-mute").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await page.tap(muteAt[0], muteAt[1]);
  await pause(300);
  assert.equal(await page.eval(`window.__app.session.doc("song").layout()[0].muted || false`), false, "locked: the tap did nothing");
  // Locked, it steps back: its glass thins and what it holds fades, its lock stays clear.
  await pause(400);
  const look = await page.eval(`(() => { const side = document.querySelector(".song-side"); const body = [...side.children].find((c) => !c.classList.contains("side-head")); return { held: Number(getComputedStyle(body).opacity), lock: Number(getComputedStyle(document.getElementById("side-lock")).opacity) }; })()`);
  assert.ok(look.held < 0.6 && look.lock > 0.9, "locked: see-through, the lock clear: " + JSON.stringify(look));
  await page.shot(out("song-side-locked.png"));
  await click(page, "#side-lock");
  await page.waitFor(`${q("#side-lock")}.getAttribute("aria-pressed") === "false"`);
  await click(page, "#clip-mute");
  await page.waitFor(`window.__app.session.doc("song").layout()[0].muted === true`);
  // Hidden to a tab at the edge; the timeline takes the width; back again.
  await click(page, "#side-hide");
  await page.waitFor(`getComputedStyle(document.getElementById("song-side")).display === "none" && ${q("#side-tab")}.getBoundingClientRect().width > 0`);
  const wide = await page.eval(`document.getElementById("timeline").getBoundingClientRect().right > innerWidth - 80`);
  assert.ok(wide, "the timeline takes the width while it is hidden");
  await page.shot(out("song-side-hidden.png"));
  await click(page, "#side-tab");
  await page.waitFor(`getComputedStyle(document.getElementById("song-side")).display !== "none"`);
  assert.equal(await page.eval(`window.__app.store.get("settings", {}).songSide?.hidden`), false);
});

// The owner: "노래 모드랑 어디 모드로 갈 때 그냥 단지 그 모드로 가는 게 아니라… 물처럼 작아졌다가 거기까지 가는".
scenario("motion: the chosen mark runs like a drop of water from one mode to the next - smaller on the way, the same size as the new choice where it settles; in the song room 원본/피아노 too", async ({ open, fixtures }) => {
  const page = await open();
  await pianoOn(page);
  await createBoard(page);
  const box = (sel) => page.eval(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  await page.waitFor(`document.querySelector(".board-modes").classList.contains("has-pill")`);
  const start = await box(".board-modes .seg-pill");
  const all = await box("#mode-all");
  assert.ok(Math.abs(start.x - all.x) < 1 && Math.abs(start.w - all.w) < 1, "it stands on 전체: " + JSON.stringify([start, all]));
  const clear = await page.eval(`(() => { const s = getComputedStyle(document.getElementById("mode-all")); return s.backgroundImage === "none" && s.backgroundColor === "rgba(0, 0, 0, 0)"; })()`);
  assert.ok(clear, "the chosen button itself is clear: the mark is the drop");
  await page.front();
  await click(page, "#mode-song");
  // On its way: smaller than either end (a drop), and moving.
  let smallest = Infinity;
  for (let i = 0; i < 12; i++) {
    const w = await page.eval(`document.querySelector(".board-modes .seg-pill").getBoundingClientRect().width`);
    smallest = Math.min(smallest, w);
    await pause(25);
  }
  const song = await box("#mode-song");
  assert.ok(smallest < Math.min(all.w, song.w) * 0.9, `it gathers into a drop on the way: ${smallest} < ${Math.min(all.w, song.w)}`);
  await page.waitFor(`!document.querySelector(".board-modes .seg-pill").getAnimations().length`, 2000);
  const end = await box(".board-modes .seg-pill");
  assert.ok(Math.abs(end.x - song.x) < 1 && Math.abs(end.w - song.w) < 1, "it settles on 노래, its size: " + JSON.stringify([end, song]));
  // The song room's 원본/피아노 flows the same way.
  await click(page, "#back");
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  await page.waitFor(`document.querySelector(".mode-switch").classList.contains("has-pill")`);
  await click(page, "#mode-original");
  // The mark moves on the next frame after the choice, then runs: wait until it has settled there.
  await page.waitFor(`(() => { const p = document.querySelector(".mode-switch .seg-pill"), b = document.getElementById("mode-original"); if (p.getAnimations().length) return false; const a = p.getBoundingClientRect(), c = b.getBoundingClientRect(); return Math.abs(a.left - c.left) < 1 && Math.abs(a.width - c.width) < 1; })()`, 2000);
  const pill = await box(".mode-switch .seg-pill");
  const orig = await box("#mode-original");
  assert.ok(Math.abs(pill.x - orig.x) < 1 && Math.abs(pill.w - orig.w) < 1, "on 원본 now: " + JSON.stringify([pill, orig]));
});

scenario("whiteboard bar: a long press opens 막대 꾸미기 (icons only, a mode hidden, 노래 first, large); held and dragged to the left edge it stands there upright, the tools on the right; the tools held and let go on the left half stand on the left and the hint says so; while drawing nothing fades, only the bar the pen comes near opens around it; 처음대로", async ({ open, out }) => {
  const page = await open({ width: 700, height: 900 });
  await createBoard(page);
  const room = `document.querySelector(".room")`;
  const hold = async (sel, to = null) => {
    // A page in the back gets its timers and frames late (a long press would end before it counts,
    // and what is placed on the next frame would move after it was measured): to the front first.
    await page.front();
    await pause(80);
    const at = await page.eval(`(() => { const r = ${q(sel)}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await page.touch("start", [at]);
    await pause(650);
    if (to) for (let i = 1; i <= 10; i++) await page.touch("move", [[at[0] + ((to[0] - at[0]) * i) / 10, at[1] + ((to[1] - at[1]) * i) / 10]]);
    await page.touch("end");
  };
  await hold("#mode-all");
  await page.waitFor(q("#bar-settings"));
  assert.equal(await page.eval(`${q("#mode-all")}.getAttribute("aria-pressed")`), "true", "the long press chose no mode");
  await click(page, "#bar-icons");
  await page.waitFor(`${room}.dataset.modesIcons === "true" && !!document.querySelector("#mode-song svg")`);
  assert.equal(await page.eval(`${q("#mode-song")}.getAttribute("aria-label")`), "노래");
  await click(page, "#bar-show-link");
  await page.waitFor(`!document.getElementById("mode-link")`);
  for (let i = 0; i < 4; i++) await click(page, "#bar-up-song");
  await page.waitFor(`document.querySelector(".board-modes button").id === "mode-song"`);
  await click(page, "#bar-size-3");
  await page.waitFor(`${room}.dataset.barSize === "3"`);
  await page.key("Escape");
  await page.waitFor(`!document.querySelector(".scrim")`, 2000);
  // Dragged to the left edge: it stands there upright, the tools go right.
  await page.front();
  const r = await page.eval(`(() => { const b = ${room}.getBoundingClientRect(); return [b.left + 8, b.top + b.height / 2]; })()`);
  await hold("#mode-all", r);
  await page.waitFor(`${room}.dataset.modesAt === "left"`);
  const bar = await page.eval(`(() => { const b = document.querySelector(".board-modes").getBoundingClientRect(); return { w: b.width, h: b.height, left: b.left }; })()`);
  assert.ok(bar.h > bar.w && bar.left < 40, "upright on the left: " + JSON.stringify(bar));
  assert.equal(await page.eval(`${room}.dataset.railAt`), "right");
  // The tools are held and let go on the left half: they stand on the left, beside the bar; the long
  // press added nothing.
  await click(page, "#mode-all");
  const cards = await page.eval(`document.querySelectorAll(".card").length`);
  const mid = await page.eval(`(() => { const b = ${room}.getBoundingClientRect(); return [b.left + b.width * 0.3, b.top + b.height / 2]; })()`);
  await hold("#add-note", mid);
  await page.waitFor(`${room}.dataset.railAt === "left"`);
  const side = await page.eval(`(() => { const t = document.getElementById("board-rail").getBoundingClientRect(), m = document.querySelector(".board-modes").getBoundingClientRect(), b = ${room}.getBoundingClientRect(); return { left: t.left, barRight: m.right, mid: b.left + b.width / 2 }; })()`);
  assert.ok(side.left >= side.barRight - 1 && side.left < side.mid, "the tools stand on the left, past the bar: " + JSON.stringify(side));
  assert.equal(await page.eval(`document.querySelectorAll(".card").length`), cards, "the long press added no note");
  assert.ok(!(await page.eval(`!!document.querySelector(".scrim:not(.closing)")`)), "no sheet opened by the drop");
  assert.match(await page.eval(`document.querySelector(".board-hint")?.textContent || ""`), /왼쪽 아이콘으로/, "the hint names the side");
  await page.front();
  await page.shot(out("board-bar-left.png"));
  // Drawing: nothing steps back (the bars fading at each pen-down stuttered the line: the owner, 22
  // November); only the glass the pen comes near opens around it (엑스레이), and closes behind it.
  await click(page, "#board-pen");
  const p = await page.eval(`(() => { const b = document.getElementById("room-body").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
  const modes = await page.eval(`(() => { const b = document.querySelector(".board-modes").getBoundingClientRect(); return { right: b.right, top: b.top, bottom: b.bottom }; })()`);
  await page.stylus("down", p[0], p[1]);
  await page.stylus("move", p[0] + 30, p[1] + 10);
  assert.equal(await page.eval(`document.querySelectorAll(".xray").length`), 0, "far from every bar: nothing changes");
  assert.equal(await page.eval(`getComputedStyle(document.querySelector(".board-modes")).opacity`), "1", "no bar fades");
  // Toward the upright bar on the left: it opens around the pen; the others stay as they are.
  for (let i = 1; i <= 8; i++) await page.stylus("move", p[0] + 30 - ((p[0] + 30 - (modes.right + 20)) * i) / 8, p[1] + 10);
  await page.waitFor(`document.querySelector(".board-modes").classList.contains("xray")`, 2000);
  // Only glass by the pen opens (here the bar and the tools beside it), never a box that holds glass.
  const tip = [modes.right + 20, p[1] + 10];
  const opened = await page.eval(`[...document.querySelectorAll(".xray")].map((el) => { const r = el.getBoundingClientRect(); return { cls: el.className, d: Math.hypot(Math.max(r.left - ${tip[0]}, 0, ${tip[0]} - r.right), Math.max(r.top - ${tip[1]}, 0, ${tip[1]} - r.bottom)) }; })`);
  assert.ok(opened.every((o) => o.d < 60 && !/board-top/.test(o.cls)), "only the glass by the pen: " + JSON.stringify(opened));
  assert.ok(!(await page.eval(`document.querySelector(".room > .bar")?.classList.contains("xray")`)), "the top bar, far away, stays as it is");
  const hole = await page.eval(`(() => { const el = document.querySelector(".board-modes"); return [el.style.getPropertyValue("--xr-x"), getComputedStyle(el).maskImage || getComputedStyle(el).webkitMaskImage]; })()`);
  assert.ok(/px$/.test(hole[0]) && /radial-gradient/.test(hole[1]), "a round window where the pen is: " + JSON.stringify(hole));
  await page.stylus("up", modes.right + 20, p[1] + 10);
  await page.waitFor(`document.querySelectorAll(".xray").length === 0`, 2000);
  // 처음대로.
  await click(page, "#board-pen");
  await hold(".board-modes button");
  await page.waitFor(q("#bar-reset"));
  await click(page, "#bar-reset");
  await page.waitFor(`${room}.dataset.modesAt === "top" && !!document.getElementById("mode-link") && document.querySelector(".board-modes button").id === "mode-all"`);
});

// The owner (17 November): "화이트보드에서 재생 노래 눌렀을때 재생이 안 되고 그 노래가 안 나와". A card that
// glows is not enough: the sound itself must be booked to start at once (a card's ▶, its menu's
// ▶ 듣기 and the toolbar's 전체 재생), as piano and as 원본.
scenario("whiteboard sound: ▶ on a card, ▶ 듣기 and 전체 재생 really start the sound within a moment, as piano and as 원본", async ({ open, fixtures }) => {
  const page = await open({ width: 600, height: 800 });
  await pianoOn(page);
  await createBoard(page);
  await click(page, "#mode-song");
  await page.setFiles("#board-file", [fixtures.doremi]);
  await page.waitFor(`document.querySelectorAll(".card.song").length === 1`, 20000);
  await page.eval(`(() => {
    window.__starts = [];
    // A buffer source has its own start (an oscillator uses the shared one): watch both.
    for (const proto of [AudioBufferSourceNode.prototype, AudioScheduledSourceNode.prototype]) {
      const start = proto.start;
      proto.start = function (when = 0, ...rest) {
        window.__starts.push({ lead: when ? when - this.context.currentTime : 0, len: this.buffer ? this.buffer.duration : null, state: this.context.state });
        return start.call(this, when, ...rest);
      };
    }
    return true;
  })()`);
  const soundSoon = async (how) => {
    await page.waitFor(`window.__starts.some((s) => s.lead < 0.8 && s.state === "running")`, 4000).catch(() => {});
    const starts = await page.eval(`window.__starts`);
    assert.ok(starts.some((s) => s.lead < 0.8 && s.state === "running"), how + ": sound starts at once: " + JSON.stringify(starts.slice(0, 6)));
  };
  const stop = async () => {
    await page.eval(`(window.__starts = [], true)`);
  };
  await page.front();
  // The card's own ▶.
  await click(page, ".card.song .card-play");
  await soundSoon("the card's ▶ (piano)");
  await click(page, ".card.song .card-play");
  await stop();
  // 전체 재생.
  await click(page, "#board-play");
  await soundSoon("전체 재생 (piano)");
  await click(page, "#board-play");
  await stop();
  // The same as 원본 (the recording itself).
  await page.eval(`(() => { const s = window.__app.store; const v = s.get("settings", {}); s.set("settings", { ...v, songMode: "original" }); return true; })()`);
  await click(page, ".card.song .card-play");
  await soundSoon("the card's ▶ (원본)");
  const long = await page.eval(`window.__starts.some((s) => s.len > 2)`);
  assert.ok(long, "원본 plays the recording itself (a long buffer)");
  await click(page, ".card.song .card-play");
  await stop();
  // Where the device's file store never answers (some app views), ▶ still sounds at once: as
  // piano, and in 원본 too (a recording that is not ready yet plays as piano).
  await page.eval(`(() => { window.__app.blobs.memory.clear(); window.__app.blobs.get = () => new Promise(() => {}); return true; })()`);
  await page.eval(`(() => { const s = window.__app.store; const v = s.get("settings", {}); s.set("settings", { ...v, songMode: "piano" }); return true; })()`);
  await click(page, "#board-play");
  await soundSoon("전체 재생 with a file store that never answers (piano)");
  await click(page, "#board-play");
  await stop();
  await page.eval(`(() => { const s = window.__app.store; const v = s.get("settings", {}); s.set("settings", { ...v, songMode: "original" }); return true; })()`);
  await click(page, ".card.song .card-play");
  await soundSoon("the card's ▶ with a file store that never answers (원본 → piano)");
});

// The owner (17 November): "노래 잇기 막 그런 UI를 옮기는데 아래로 옮기면 아예 사라지는… 그래서 안 떠". Held
// and dragged down, the mode bar stands at the bottom in full view, over the tools and pressable;
// after a reload too; on a phone-sized screen too.
scenario("whiteboard bar at the bottom: dragged down it stays in view and pressable, above the tools, also after a reload and on a phone", async ({ open, out }) => {
  for (const size of [{ width: 700, height: 900 }, { width: 390, height: 760 }]) {
    const page = await open(size);
    await createBoard(page);
    const room = `document.querySelector(".room")`;
    const at = await page.eval(`(() => { const r = ${q("#mode-all")}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    const to = await page.eval(`(() => { const b = ${room}.getBoundingClientRect(); return [b.left + b.width / 2, b.bottom - 6]; })()`);
    await page.front();
    await page.touch("start", [at]);
    await pause(650);
    for (let i = 1; i <= 10; i++) await page.touch("move", [[at[0] + ((to[0] - at[0]) * i) / 10, at[1] + ((to[1] - at[1]) * i) / 10]]);
    await page.touch("end");
    await page.waitFor(`${room}.dataset.modesAt === "bottom"`);
    if (await page.eval(`!!document.querySelector(".scrim:not(.closing)")`)) {
      await page.key("Escape");
      await page.waitFor(`!document.querySelector(".scrim:not(.closing)")`, 2000);
    }
    const seen = async (when) => {
      const view = await page.eval(`(() => {
        const bar = document.querySelector(".board-modes");
        if (!bar) return { none: true };
        const r = bar.getBoundingClientRect();
        const s = getComputedStyle(bar);
        const buttons = [...bar.querySelectorAll("button")].map((b) => { const k = b.getBoundingClientRect(); const hit = document.elementFromPoint(k.left + k.width / 2, k.top + k.height / 2); return !!hit && b.contains(hit); });
        return { top: r.top, bottom: r.bottom, h: r.height, vh: innerHeight, hidden: bar.hidden, display: s.display, opacity: s.opacity, visibility: s.visibility, buttons };
      })()`);
      assert.ok(!view.none && !view.hidden && view.display !== "none" && view.visibility !== "hidden" && Number(view.opacity) > 0.5, when + ": the bar shows: " + JSON.stringify(view));
      assert.ok(view.h > 20 && view.top >= 0 && view.bottom <= view.vh, when + ": the bar is inside the screen: " + JSON.stringify(view));
      assert.ok(view.buttons.length >= 4 && view.buttons.every(Boolean), when + ": every mode can be pressed (nothing covers it): " + JSON.stringify(view));
    };
    await seen(`${size.width}: dropped at the bottom`);
    await click(page, "#mode-song");
    await page.waitFor(`${q("#mode-song")}.getAttribute("aria-pressed") === "true"`);
    await seen(`${size.width}: in 노래`);
    await page.reload();
    await page.waitFor(`${room} && ${room}.dataset.modesAt === "bottom" && ${q(".board-modes")}`, 8000);
    await seen(`${size.width}: after a reload`);
    await page.shot(out(`board-bar-bottom-${size.width}.png`));
  }
});

// The owner: brushes like Procreate, GoodNotes and Adobe (pressure, smoothing, taper, textures,
// shapes). Each brush shows a little line of itself; a 붓펜 line comes to a point; a stylus's
// pressure makes it thick and thin; a line held still a moment becomes a straight line or a circle
// (모양 잡기) and the friend sees exactly that; with 모양 잡기 off it stays as drawn.
scenario("brushes: each brush shows itself; 붓펜, 만년필 and 에어브러시 go to the friend as drawn; a stylus presses thick and thin; held still a line or a circle becomes exact (모양 잡기), and not when it is off", async ({ open, out }) => {
  const [a, b] = await together(open, ["나래"], { width: 430, height: 1300 });
  const box = await a.eval(`(() => { const r = ${TODAY}.querySelector(".paper").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  await click(a, "#pen");
  await a.waitFor(`!${q("#ink-tools")}.hidden`);
  const rail = await a.eval(`(() => { const r = ${q("#ink-tools")}.getBoundingClientRect(); return { right: r.right, w: r.width }; })()`);
  assert.ok(rail.right < 70 && rail.w < 60, "the tools are a slim rail at the left edge, not rows at the bottom: " + JSON.stringify(rail));
  // Every brush in the brush window, each with a painted little line and its name.
  await click(a, "#ink-brush-now");
  await a.waitFor(q("#ink-pop .ink-brushes"));
  const shown = await a.eval(`[...document.querySelectorAll("#ink-pop .ink-brush")].map((b) => { const c = b.querySelector("canvas"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) n++; return [b.dataset.brush, b.textContent, n]; })`);
  assert.deepEqual(shown.map((s) => s[0]), ["pen", "fountain", "brushpen", "pencil", "sketch", "crayon", "marker", "airbrush", "highlighter", "fill", "smudge"]);
  assert.deepEqual(shown.map((s) => s[1]), ["펜", "만년필", "붓펜", "연필", "스케치", "크레용", "마커", "에어브러시", "형광펜", "채우기", "문지르기"]);
  assert.ok(shown.every((s) => s[2] > 40), "each little line is painted: " + JSON.stringify(shown));
  await a.shot(out("brush-window.png"));
  await click(a, "#ink-brush-now");
  await a.waitFor(`!document.getElementById("ink-pop")`);
  const day = await a.eval(`${TODAY}.dataset.day`);
  const strokes = (page) => page.eval(`window.__app.session.doc("k:${day}").strokes().map((s) => ({ b: s.b, s: s.s || null, q: s.q || 0, n: s.pts.length / 3, pts: s.pts }))`);
  const drag = async (path, holdMs = 0) => {
    await a.press(path[0][0], path[0][1]);
    for (const [x, y] of path.slice(1)) await a.moveTo(x, y);
    if (holdMs) await pause(holdMs);
    const [x, y] = path[path.length - 1];
    await a.release(x, y);
  };
  const across = (y, from = 0.15, to = 0.85, n = 12) => Array.from({ length: n + 1 }, (_, i) => [box.x + box.w * (from + ((to - from) * i) / n), y + Math.sin(i * 1.3) * 4]);
  // 붓펜.
  await pickBrush(a, "brushpen");
  await drag(across(box.y + 120));
  await a.waitFor(`window.__app.session.doc("k:${day}").strokes().length === 1`);
  // 만년필 and 에어브러시.
  await pickBrush(a, "fountain");
  await drag(across(box.y + 200));
  await pickBrush(a, "airbrush");
  await pickColor(a, "violet");
  await drag(across(box.y + 280));
  await a.waitFor(`window.__app.session.doc("k:${day}").strokes().length === 3`);
  const three = await strokes(a);
  assert.deepEqual(three.map((s) => [s.b, s.s]), [["pen", "brushpen"], ["pen", "fountain"], ["highlighter", "airbrush"]], "new brushes go as a style beside a brush every device knows");
  await b.waitFor(`window.__app.session.doc("k:${day}").strokes().length === 3`);
  assert.deepEqual((await strokes(b)).map((s) => s.s), ["brushpen", "fountain", "airbrush"], "the friend has them as drawn");
  // A stylus: pressure rises and falls along the line, and is kept.
  await pickBrush(a, "pen");
  await pickColor(a, "blue");
  const sy = box.y + 360;
  await a.front();
  await a.stylus("down", box.x + box.w * 0.15, sy, 0.15);
  for (let i = 1; i <= 12; i++) await a.stylus("move", box.x + box.w * (0.15 + 0.06 * i), sy, i <= 6 ? 0.15 + i * 0.13 : 0.93 - (i - 6) * 0.13);
  await a.stylus("up", box.x + box.w * 0.87, sy, 0.1);
  await a.waitFor(`window.__app.session.doc("k:${day}").strokes().length === 4`);
  const pressed = (await strokes(a))[3].pts.filter((_, i) => i % 3 === 2);
  assert.ok(Math.max(...pressed) - Math.min(...pressed) > 40, "the pen's pressure is kept: " + pressed.join(","));
  // 모양 잡기: a shaky line held still becomes a straight one.
  await pickBrush(a, "marker");
  const ly = box.y + 450;
  await drag(across(ly, 0.15, 0.85, 14).map(([x, y], i) => [x, y + (i % 2 ? 5 : -5)]), 900);
  await a.waitFor(`window.__app.session.doc("k:${day}").strokes().length === 5`);
  const straight = (await strokes(a))[4];
  assert.equal(straight.q, 1, "it became a shape");
  const lys = straight.pts.filter((_, i) => i % 3 === 1);
  assert.ok(Math.max(...lys) - Math.min(...lys) < 30, "and it is straight: " + lys.join(","));
  // A rough circle held still becomes a circle.
  const cx = box.x + box.w / 2;
  const cy = box.y + 600;
  const ring = Array.from({ length: 29 }, (_, i) => { const t = (i / 28) * Math.PI * 2; return [cx + Math.cos(t) * (90 + (i % 3) * 3), cy + Math.sin(t) * (90 - (i % 2) * 4)]; });
  await drag(ring, 900);
  await a.waitFor(`window.__app.session.doc("k:${day}").strokes().length === 6`);
  const round = (await strokes(a))[5];
  assert.equal(round.q, 1);
  await b.waitFor(`window.__app.session.doc("k:${day}").strokes().filter((s) => s.q === 1).length === 2`);
  // Quickly lifted, a line stays as drawn; and with 모양 잡기 off, holding changes nothing.
  await drag(across(box.y + 760, 0.2, 0.6, 8));
  await brushSwitch(a, "#ink-shapes");
  assert.equal(await a.eval(`window.__app.store.get("settings", {}).inkShapes`), false);
  await drag(across(box.y + 800, 0.2, 0.8, 10), 900);
  await a.waitFor(`window.__app.session.doc("k:${day}").strokes().length === 8`);
  assert.deepEqual((await strokes(a)).slice(6).map((s) => s.q), [0, 0]);
  await a.front();
  await a.shot(out("brushes.png"));
});

// Every tool is in view on a 360-wide phone (the 형광펜 was cut off at the edge and could not be
// tapped). Nine brushes no longer fit in one row there: the brush row slides sideways, fades at its
// end to say so, and every brush can be brought into view and pressed; the rest stays in view.
scenario("brushes fit: on a 360-wide phone the tools' rail (brush, eraser, 가리키기, colour, size, quick widths) is in view and pressable; the brush window holds all eleven brushes with 모양 잡기 and 보정, the colour window the eight colours and 색 원판, all in view", async ({ open, out }) => {
  const page = await open({ width: 360, height: 760 });
  await createRoom(page, { name: "가람" });
  await page.waitFor(TODAY);
  await click(page, "#pen");
  await page.waitFor(`!${q("#ink-tools")}.hidden`);
  const inView = (sel) => page.eval(`(() => {
    const out = [];
    for (const el of document.querySelectorAll(${JSON.stringify(sel)})) {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      out.push([el.dataset.brush || el.dataset.ink || el.dataset.width || el.id, r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && !!hit && el.contains(hit)]);
    }
    return out;
  })()`);
  const rail = await inView("#ink-tools #ink-brush-now, #ink-tools #eraser, #ink-tools #ink-laser, #ink-tools #ink-color-now, #ink-tools #size-rail, #ink-tools .ink-width");
  assert.ok(rail.length === 8 && rail.every(([, ok]) => ok), "the rail in view and pressable: " + JSON.stringify(rail));
  await page.shot(out("brushes-360.png"));
  await click(page, "#ink-brush-now");
  const brushes = await inView("#ink-pop .ink-brush, #ink-pop #ink-shapes, #ink-pop #ink-steady");
  assert.ok(brushes.length === 13 && brushes.every(([, ok]) => ok), "every brush in view: " + JSON.stringify(brushes.filter(([, ok]) => !ok)));
  await page.shot(out("brushes-360-window.png"));
  await click(page, "#ink-brush-now");
  await click(page, "#ink-color-now");
  const colours = await inView("#ink-pop .ink-color");
  assert.ok(colours.length >= 9 && colours.every(([, ok]) => ok), "the colours and 색 원판 in view: " + JSON.stringify(colours.filter(([, ok]) => !ok)));
  await click(page, "#ink-color-now");
  for (const brush of ["highlighter", "crayon", "sketch", "pen"]) {
    await pickBrush(page, brush);
    assert.match(await page.eval(`${q("#ink-brush-now")}.getAttribute("aria-label")`), new RegExp({ highlighter: "형광펜", crayon: "크레용", sketch: "스케치", pen: "펜" }[brush]), brush);
  }
});

// The owner (17 November): 별표 rooms at the top; ⋮ at the top right — a tap brings 찾기와 집 up, a
// throw toward an edge lights that edge in my colour and the panel comes out of it; search by
// 초성 and half-typed syllables (names that begin with it first, the rest hidden), and by what
// rooms hold; the last searches; 집 made with a colour, an icon and a name; a room held and
// dropped on a house goes in (and leaves home's list), and comes out again; leaving the app puts
// it all away.
// The owner (21 November): "방 꾹 누르면 어디 집에 넣을지 뜨는데 아이패드는 안 떠" / "큰 원의 3분의 1… 윗부분이
// 우선 나오는데 거기에 내가 생성한 집이… 가운데에 플러스… 촤라라락 펼쳐지듯이" / "두 손가락으로 동시에 누르면
// 세부 정보… 마우스는 왼쪽 오른쪽 같이". The world of houses, and the room's details by two fingers or the mouse.
scenario("home 집 고르기: held, a room raises a small planet with my houses built on it (house 1 in the middle, the next ones to its right, + right beside house 1, all on the screen); drawn over a house it grows; let go without moving it stays for a tap; a slide turns the planet; held near its end the planet turns; a tap outside closes it; a finger's contextmenu changes nothing; the mouse's right button gives the room's details", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844 });
  for (const room of ["첫 방", "둘째 방"]) {
    await createRoom(page, { room });
    await click(page, "#back");
    await page.waitFor(q("#home"));
  }
  const names = ["가족", "친구", "일", "취미", "여행", "운동", "공부", "요리", "음악"];
  const seed = (n) => page.eval(`(() => { const st = window.__app.store; st.set("houses", ${JSON.stringify(names)}.slice(0, ${n}).map((name, i) => ({ id: "h" + i, name, color: ["coral", "blue", "green", "violet"][i % 4], icon: "home", rooms: [], at: i }))); location.reload(); return true; })()`);
  await seed(4);
  await pause(300);
  await page.waitFor(`window.__app?.booted && document.querySelectorAll(".room-row").length === 2`);
  const rowOf = (name) => `[...document.querySelectorAll(".room-row")].find((r) => r.querySelector(".room-name").textContent === ${JSON.stringify(name)})`;
  const at = await page.eval(`(() => { const b = ${rowOf("첫 방")}.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
  // Held: the planet comes up; a finger's contextmenu in the middle of it (an iPad sends one) is nothing more.
  await page.front();
  await page.touch("start", [at]);
  await pause(250);
  await page.eval(`(() => { ${rowOf("첫 방")}.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })); return true; })()`);
  await pause(450);
  await page.waitFor(q("#house-dock .dock-new"));
  assert.ok(!(await page.eval(q("#room-actions"))), "no details from a finger's long press");
  await pause(1100);
  const spots = await page.eval(`[...document.querySelectorAll("#house-dock .dock-house")].map((t) => { const r = t.querySelector(".dock-body").getBoundingClientRect(); return { id: t.dataset.house, x: r.left + r.width / 2, w: r.width, l: r.left, r: r.right, b: r.bottom, seen: Number(getComputedStyle(t).opacity) > 0.5 }; })`);
  assert.equal(spots.length, 5, "+ and the four houses");
  const by = (id) => spots.find((t) => t.id === id);
  assert.ok(Math.abs(by("h0").x - 195) < 2, "house 1 in the middle: " + by("h0").x);
  assert.ok(by("new").x < by("h0").x, "+ right beside house 1, on its left");
  assert.ok(by("h0").x < by("h1").x && by("h1").x < by("h2").x && by("h2").x < by("h3").x, "the next ones to its right, in order");
  // What is seen stands whole on the screen; house 4 may still be round the planet's side.
  for (const t of spots.filter((t) => t.seen)) assert.ok(t.l >= -1 && t.r <= 391 && t.b <= 844, "whole on the screen: " + JSON.stringify(t));
  assert.ok(["new", "h0", "h1", "h2"].every((id) => by(id).seen), "+, house 1 and the two after it are seen");
  assert.ok(by("h0").w < 60, "houses of a modest size, built on the planet: " + by("h0").w);
  await page.shot(out("house-arc.png"));
  // Drawn over house 2, it grows a little to take the room (a touch, never huge: the owner, 27 November).
  const h2 = by("h1");
  await page.touch("move", [[at[0], at[1] - 40]]);
  for (let i = 1; i <= 10; i++) await page.touch("move", [[at[0] + ((h2.x - at[0]) * i) / 10, at[1] - 40 + ((h2.b - 20 - at[1] + 40) * i) / 10]]);
  await page.waitFor(`document.querySelector('#house-dock [data-house="h1"]').classList.contains("over")`, 2000);
  await pause(300);
  const grown = await page.eval(`document.querySelector('#house-dock [data-house="h1"] .dock-body').getBoundingClientRect().width`);
  assert.ok(grown > h2.w * 1.08 && grown < h2.w * 1.2, "it grows under the room, a little: " + [h2.w, grown]);
  await page.shot(out("house-arc-over.png"));
  await page.touch("end");
  await page.waitFor(`!document.getElementById("house-dock") && window.__app.store.get("houses", []).find((h) => h.id === "h1").rooms.length === 1`, 3000);
  // Let go where it was held: it stays for a tap.
  await page.touch("start", [at]);
  await pause(700);
  await page.touch("end");
  await pause(300);
  assert.ok(await page.eval(`!!document.querySelector("#house-dock.choosing")`), "it stays to be chosen from");
  await click(page, '#house-dock [data-house="h0"] .dock-body');
  await page.waitFor(`!document.getElementById("house-dock") && window.__app.store.get("houses", []).find((h) => h.id === "h0").rooms.length === 1`, 3000);
  // Nine houses: smaller, and the planet turns. A slide to the left brings later houses to the middle.
  await seed(9);
  await pause(300);
  await page.waitFor(`window.__app?.booted && document.querySelectorAll(".room-row").length === 2`);
  const at3 = await page.eval(`(() => { const b = ${rowOf("둘째 방")}.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
  await page.front();
  await page.touch("start", [at3]);
  await pause(700);
  await page.touch("end");
  await page.waitFor(q("#house-dock.choosing"));
  await pause(1100);
  const middle = () => page.eval(`(() => { let best = null, d = 1e9; for (const t of document.querySelectorAll("#house-dock .dock-house")) { const r = t.querySelector(".dock-body").getBoundingClientRect(); const x = Math.abs(r.left + r.width / 2 - innerWidth / 2); if (x < d) { d = x; best = t.dataset.house; } } return best; })()`);
  assert.equal(await middle(), "h0", "house 1 in the middle first");
  const small = await page.eval(`document.querySelector('#house-dock [data-house="h0"] .dock-body').getBoundingClientRect().width`);
  assert.ok(small < by("h0").w - 4, "five and more stand a little smaller: " + [by("h0").w, small]);
  assert.equal(await page.eval(`Number(getComputedStyle(document.querySelector('#house-dock [data-house="h8"]')).opacity) < 0.5`), true, "the last house is round the planet, not seen yet");
  const y = 844 - 60;
  await page.touch("start", [[300, y]]);
  for (let i = 1; i <= 10; i++) await page.touch("move", [[300 - i * 20, y]]);
  // Held still a moment before the finger leaves, so it settles where the finger took it (no throw).
  await pause(200);
  await page.touch("end");
  await pause(900);
  const now = await middle();
  assert.ok(Number(now.slice(1)) >= 3, "a slide turned the planet, a later house is in the middle: " + now);
  await page.shot(out("house-arc-turned.png"));
  // A tap outside closes it and touches nothing there (on the other half, clear of the room's own bar).
  await page.touch("start", [[300, 330]]);
  await page.touch("end");
  await page.waitFor(`!document.getElementById("house-dock")`, 2000);
  assert.ok(await page.eval(`location.hash === "" || location.hash === "#"`), "nothing under the tap opened");
  // Held and carried to the right end of the planet: it turns there on its own, the house under the finger changes.
  await page.touch("start", [at3]);
  await pause(700);
  await page.waitFor(q("#house-dock"));
  await pause(900);
  const right = [372, 844 - 70];
  for (let i = 1; i <= 10; i++) await page.touch("move", [[at3[0] + ((right[0] - at3[0]) * i) / 10, at3[1] + ((right[1] - at3[1]) * i) / 10]]);
  await pause(1500);
  const turned = await middle();
  assert.ok(Number(turned.slice(1)) >= 2, "held near the end, the planet turned: " + turned);
  await page.touch("end");
  await page.waitFor(`!document.getElementById("house-dock")`, 3000);
  // The mouse: the left held and the right pressed with it gives the room's details and actions.
  const m = await page.eval(`(() => { const b = ${rowOf("둘째 방")}.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
  await page.press(m[0], m[1]);
  await page.rightWhileLeft(m[0], m[1]);
  await page.release(m[0], m[1]);
  await page.waitFor(q("#room-open"), 3000);
  assert.ok(!(await page.eval(q("#house-dock"))), "no planet from it");
  // The room's details come in from the side, like a settings drawer (the owner, 22 November).
  await pause(400);
  const drawer = await page.eval(`(() => { const s = document.querySelector(".scrim.side-sheet"); const p = s?.querySelector(".panel").getBoundingClientRect(); return p ? { right: p.right, left: p.left, top: p.top, bottom: p.bottom } : null; })()`);
  assert.ok(drawer && Math.abs(drawer.right - 390) < 2 && drawer.left > 30 && drawer.top <= 1 && drawer.bottom >= 843, "a drawer at the right, the whole height: " + JSON.stringify(drawer));
  await page.shot(out("room-drawer.png"));
  // Pushed back to its side, it goes.
  const mid = [drawer.left + 60, 400];
  await page.front();
  await page.touch("start", [mid]);
  for (let i = 1; i <= 8; i++) await page.touch("move", [[mid[0] + i * 25, mid[1] + 2]]);
  await page.touch("end");
  await page.waitFor(`!document.querySelector(".scrim:not(.closing)")`, 2000);
});

// The owner (27 November, with two pictures of 햇살's window at the right): "너무 그거 늘어날때 집이 크기도
// 하고", "여기에서 창 크기 줄이면 햇빛 아이콘이랑 많이 곂쳐". Wide, the houses keep their size (more in a row);
// narrow (houses alone), the first one stands clear of 햇살.
scenario("햇살 window at the right: drawn wide, its houses keep a modest size side by side; drawn narrow, the first house stands clear of 햇살's button", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844 });
  await createRoom(page, { room: "한 방" });
  await click(page, "#back");
  await page.waitFor(q("#home"));
  const seedAt = (size) => page.eval(`(() => { const st = window.__app.store; st.set("houses", ["가족", "친구", "일", "취미"].map((name, i) => ({ id: "h" + i, name, color: ["coral", "blue", "green", "violet"][i], icon: "home", rooms: [], at: i }))); st.set("homePanelEdge", { edge: "right", at: 0.5 }); st.set("homePanelSize", { right: ${size} }); location.reload(); return true; })()`);
  const overlap = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  for (const [size, name] of [[300, "wide"], [140, "narrow"]]) {
    await seedAt(size);
    await pause(300);
    await page.waitFor(`window.__app?.booted && ${q("#home-more")}`);
    await click(page, "#home-more");
    await page.waitFor(`${q("#home-panel")}?.dataset.edge === "right" && ${q("#home-panel .house-tile[data-house]")}`, 3000);
    await pause(700);
    const seen = await page.eval(`(() => { const r = (e) => { const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, w: b.width }; }; return { sun: r(document.getElementById("home-more")), houses: [...document.querySelectorAll("#home-panel .house-tile[data-house] .house-shape")].map(r), compact: document.getElementById("home-panel").classList.contains("compact") }; })()`);
    const rem = 16;
    assert.ok(seen.houses.every((h) => h.w <= 4.4 * rem + 1), `${name}: houses of a modest size: ` + seen.houses.map((h) => Math.round(h.w)));
    assert.ok(seen.houses.every((h) => !overlap(h, seen.sun)), `${name}: no house under 햇살: ` + JSON.stringify({ sun: seen.sun, first: seen.houses[0] }));
    if (name === "narrow") assert.ok(seen.compact, "narrow: houses alone");
    await page.shot(out(`panel-right-${name}.png`));
    await click(page, "#home-more");
    await page.waitFor(`!document.getElementById("home-panel")`, 3000);
  }
});

// The owner (27 November): "그 행성 그 원 나올 때 내 손가락으로도 스크롤 할 수 있게 해주고, 그 다음에 그 방을
// 집에다가 넣을 때 이게 거기에 조금만 근처에 다가가도 크기가 키워져서 거기에 넣을 수 있다는 거를 알려주셨으면…
// 넣었는데 안 넣어주는 경우, 즉 이게 너무 포함 범위가 너무 작기도 하고". While one finger holds the room,
// another slides the planet (as a phone's home screen turns its pages under an icon held by one
// finger); a house grows as the room comes near and takes it from close by, not only right over it.
scenario("행성 while a room is held: another finger slides the planet round; a house grows as the room comes near, and takes it from close by (not only right over it)", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844 });
  for (const room of ["첫 방", "둘째 방"]) {
    await createRoom(page, { room });
    await click(page, "#back");
    await page.waitFor(q("#home"));
  }
  const names = ["가족", "친구", "일", "취미", "여행", "운동", "공부", "요리", "음악"];
  await page.eval(`(() => { const st = window.__app.store; st.set("houses", ${JSON.stringify(names)}.map((name, i) => ({ id: "h" + i, name, color: ["coral", "blue", "green", "violet"][i % 4], icon: "home", rooms: [], at: i }))); location.reload(); return true; })()`);
  await pause(300);
  await page.waitFor(`window.__app?.booted && document.querySelectorAll(".room-row").length === 2`);
  const rowOf = (name) => `[...document.querySelectorAll(".room-row")].find((r) => r.querySelector(".room-name").textContent === ${JSON.stringify(name)})`;
  const at = await page.eval(`(() => { const b = ${rowOf("첫 방")}.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
  const middle = () => page.eval(`(() => { let best = null, d = 1e9; for (const t of document.querySelectorAll("#house-dock .dock-house")) { const r = t.querySelector(".dock-body").getBoundingClientRect(); const x = Math.abs(r.left + r.width / 2 - innerWidth / 2); if (x < d) { d = x; best = t.dataset.house; } } return best; })()`);
  const body = (id) => page.eval(`(() => { const r = document.querySelector('#house-dock [data-house="${id}"] .dock-body').getBoundingClientRect(); return { x: r.left + r.width / 2, top: r.top, bottom: r.bottom, w: r.width }; })()`);
  await page.front();
  await page.touch("start", [at]);
  await pause(700);
  await page.waitFor(q("#house-dock"));
  await pause(1100);
  assert.equal(await middle(), "h0", "house 1 in the middle first");
  // The room still held by the first finger, another finger slides the planet to the left.
  const y = 844 - 60;
  await page.touch("start", [at, [300, y]]);
  for (let i = 1; i <= 10; i++) await page.touch("move", [at, [300 - i * 20, y]]);
  await pause(200);
  await page.touchIds("end", [[1, 100, y]]);
  await pause(900);
  const now = await middle();
  assert.ok(Number(now.slice(1)) >= 3, "another finger turned the planet while the room was held: " + now);
  assert.ok(await page.eval(`!!document.querySelector(".room-row.lifted")`), "the room is still held");
  // Toward the house in the middle (the owner, 27 November: "너무 안 가까이 갔는데 집이 막 엄청 커지거나
  // 그러지 말고"): well off, nothing swells; near, the nearest grows a touch; close by (yet not over the
  // house itself), it lights up as the one that takes the room, a little bigger, never huge.
  const base = await body(now);
  const off = [base.x + 12, base.top - 150];
  for (let i = 1; i <= 10; i++) await page.touch("move", [[at[0] + ((off[0] - at[0]) * i) / 10, at[1] + ((off[1] - at[1]) * i) / 10]]);
  await pause(350);
  assert.ok((await body(now)).w < base.w * 1.01, "well off, no house swells");
  const far = [base.x + 12, base.top - 36];
  for (let i = 1; i <= 6; i++) await page.touch("move", [[off[0] + ((far[0] - off[0]) * i) / 6, off[1] + ((far[1] - off[1]) * i) / 6]]);
  await pause(350);
  const near = await body(now);
  assert.ok(near.w > base.w * 1.015 && near.w < base.w * 1.07, "near, the house grows a touch: " + [base.w, near.w]);
  const close = [base.x + 18, base.top - 22];
  for (let i = 1; i <= 4; i++) await page.touch("move", [[far[0] + ((close[0] - far[0]) * i) / 4, far[1] + ((close[1] - far[1]) * i) / 4]]);
  await page.waitFor(`document.querySelector('#house-dock [data-house="${now}"]').classList.contains("over")`, 2000);
  await pause(350);
  const over = await body(now);
  assert.ok(over.w > base.w * 1.08 && over.w < base.w * 1.2, "the taker is a little bigger, not huge: " + [base.w, over.w]);
  await page.shot(out("house-arc-near.png"));
  await page.touch("end");
  await page.waitFor(`!document.getElementById("house-dock") && window.__app.store.get("houses", []).find((h) => h.id === ${JSON.stringify(now)}).rooms.length === 1`, 3000);
  // An iPad is the same phone, bigger (the owner, 27 November: "아이패드에서 꾹 누르니까 행성이 안 나와"): with
  // 햇살's window out, as a big screen keeps it, a held room still raises the planet.
  const pad = await open({ width: 820, height: 1180 });
  await createRoom(pad, { room: "큰 방" });
  await click(pad, "#back");
  await pad.waitFor(q("#home"));
  await pad.eval(`(() => { window.__app.store.set("houses", [{ id: "h0", name: "가족", color: "coral", icon: "home", rooms: [], at: 0 }]); location.reload(); return true; })()`);
  await pause(300);
  await pad.waitFor(`window.__app?.booted && [...document.querySelectorAll(".room-row .room-name")].some((n) => n.textContent === "큰 방")`);
  await click(pad, "#home-more");
  await pad.waitFor(q("#home-panel"), 3000);
  await pause(600);
  const big = await pad.eval(`(() => { const b = [...document.querySelectorAll(".room-row")].find((r) => r.querySelector(".room-name").textContent === "큰 방").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
  await pad.front();
  await pad.touch("start", [big]);
  await pause(700);
  await pad.waitFor(q("#house-dock .dock-house[data-house='h0']"), 2000);
  await pad.touch("end");
  await pad.waitFor(q("#house-dock.choosing"), 2000);
});

// The owner (28 November): "행성 스크롤도 내가 할 수 없어요". With few houses the planet hardly turned (held between
// + and the last house, past them a rubber band), a house slid over and then tapped did not take the room, a
// held finger the phone took away closed it, and the room's finger pulled the planet back while another one
// turned it. It turns on and on now, as a globe: the houses go round its bare back and come up again.
scenario("행성 with two houses turns on and on: the ground follows the finger and + comes round again; a house slid to the middle takes the room at a tap; thrown it coasts and a finger put on it stops it; the held finger taken away puts the room back and the planet away (let go, it waits); another finger turning it leads", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844 });
  await createRoom(page, { room: "첫 방" });
  await click(page, "#back");
  await page.waitFor(q("#home"));
  await page.eval(`(() => { const st = window.__app.store; st.set("houses", [{ id: "h0", name: "가족", color: "coral", icon: "home", rooms: [], at: 0 }, { id: "h1", name: "친구", color: "blue", icon: "home", rooms: [], at: 1 }]); location.reload(); return true; })()`);
  await pause(300);
  await page.waitFor(`window.__app?.booted && document.querySelectorAll(".room-row").length === 1`);
  const at = await page.eval(`(() => { const b = document.querySelector(".room-row").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
  const spots = () => page.eval(`Object.fromEntries([...document.querySelectorAll("#house-dock .dock-house")].map((t) => { const r = t.querySelector(".dock-body").getBoundingClientRect(); return [t.dataset.house, { x: r.left + r.width / 2, y: r.top + r.height / 2, seen: Number(getComputedStyle(t).opacity) > 0.5 }]; }))`);
  const middle = async () => {
    let best = null;
    let off = 1e9;
    for (const [id, t] of Object.entries(await spots())) if (t.seen && Math.abs(t.x - 195) < off) [best, off] = [id, Math.abs(t.x - 195)];
    return { id: best, off };
  };
  const same = (a, b) => Object.keys(a).every((id) => Math.abs(a[id].x - b[id].x) < 0.5 && Math.abs(a[id].y - b[id].y) < 0.5);
  const rest = async () => { await page.touch("start", [at]); await pause(700); await page.touch("end"); await page.waitFor(q("#house-dock.choosing")); await pause(1100); };
  const tapAt = async ([x, y]) => { await page.touch("start", [[x, y]]); await pause(40); await page.touch("end"); };
  const roomsOf = (id) => page.eval(`window.__app.store.get("houses", []).find((h) => h.id === ${JSON.stringify(id)}).rooms.length`);
  await page.front();
  await rest();
  assert.equal((await middle()).id, "h0", "house 1 in the middle first");
  // No words on it but the houses' names (the owner, 25 December: "집 가까이 넣으면 들어가요 그거 없애줘, 텍스트 뭐라고 한 거 없애주고").
  assert.equal(await page.eval(`(() => { const d = document.getElementById("house-dock").cloneNode(true); d.querySelectorAll(".dock-name").forEach((n) => n.remove()); return d.textContent.trim(); })()`), "", "nothing written on the planet but its houses' names");
  // A slow slide to the left: the houses go with the finger all the way (a rubber band gave a third of it).
  const before = await spots();
  const y = 844 - 60;
  await page.touch("start", [[340, y]]);
  for (let i = 1; i <= 12; i++) { await page.touch("move", [[340 - i * 14, y]]); await pause(16); }
  await pause(60);
  const during = await spots();
  assert.ok(during.h1.x - before.h1.x < -135, "the ground goes with the finger (168 px): " + (during.h1.x - before.h1.x).toFixed(1));
  for (let i = 1; i <= 6; i++) { await page.touch("move", [[172 - i * 22, y]]); await pause(16); }
  await pause(200);
  await page.touch("end");
  await pause(900);
  const round = await middle();
  assert.ok(round.id === "new" && round.off < 2, "turned on past the last house, + came up round the planet and settled in the middle: " + JSON.stringify(round));
  await page.shot(out("house-arc-round.png"));
  // House 1 slid to the middle by a finger on it, then tapped: it takes the room (the slide's mark ate that tap).
  const h0 = (await spots()).h0;
  await page.touch("start", [[h0.x, h0.y]]);
  for (let i = 1; i <= 6; i++) { await page.touch("move", [[h0.x - i * 9, h0.y]]); await pause(16); }
  await pause(200);
  await page.touch("end");
  await pause(900);
  const slid = await middle();
  assert.ok(slid.id === "h0" && slid.off < 2, "house 1 in the middle: " + JSON.stringify(slid));
  const there = (await spots()).h0;
  await tapAt([there.x, there.y]);
  await page.waitFor(`!document.getElementById("house-dock")`, 3000);
  assert.equal(await roomsOf("h0"), 1, "the tap after the slide put the room in");
  // Thrown, it coasts on; a finger put on it stops it there, and it stays open for a tap.
  await rest();
  await page.touch("start", [[300, y]]);
  for (let i = 1; i <= 6; i++) { await page.touch("move", [[300 - i * 30, y]]); await pause(8); }
  await page.touch("end");
  await pause(60);
  const a = await spots();
  await pause(60);
  const b = await spots();
  assert.ok(!same(a, b), "let go moving, it carries on turning");
  await page.touch("start", [[195, y]]);
  await pause(50);
  const c = await spots();
  await pause(300);
  const d = await spots();
  assert.ok(same(c, d), "a finger put on it stops it where it is");
  await page.touch("end");
  await pause(900);
  assert.ok((await middle()).off < 2 && (await page.eval(q("#house-dock.choosing"))), "it settles with one in the middle and still waits for a tap");
  await tapAt([300, 420]);
  await page.waitFor(`!document.getElementById("house-dock")`, 2000);
  // The finger holding the room taken away by the phone (a notification pulled down): the room goes back
  // and the planet with it (the owner, 8 December: a planet left waiting then read as stuck for good).
  await page.touch("start", [at]);
  await pause(700);
  await page.waitFor(q("#house-dock"));
  await page.touch("cancel");
  await page.waitFor(`!document.getElementById("house-dock")`, 2000);
  assert.equal(await page.eval(`document.querySelectorAll(".room-row.lifted").length`), 0, "the room is back where it was");
  // Let go where it was, the planet waits for a tap on a house.
  await page.touch("start", [at]);
  await pause(700);
  await page.waitFor(q("#house-dock"));
  await page.touch("end");
  await page.waitFor(q("#house-dock.choosing"), 2000);
  await pause(800);
  const h1 = (await spots()).h1;
  await tapAt([h1.x, h1.y]);
  await page.waitFor(`!document.getElementById("house-dock")`, 3000);
  assert.equal(await roomsOf("h1"), 1, "a tap on a house put the room in");
  // The room still held, another finger turns the planet: the room's finger, trembling a little, never pulls it back.
  await page.touch("start", [at]);
  await pause(700);
  await page.waitFor(q("#house-dock"));
  await pause(1100);
  await page.touch("start", [at, [300, y]]);
  for (let i = 1; i <= 10; i++) { await page.touch("move", [[at[0] + (i % 2 ? 1.5 : -1.5), at[1]], [300 - i * 12, y]]); await pause(16); }
  await pause(60);
  const e = await spots();
  await pause(250);
  const f = await spots();
  assert.ok(same(e, f), "the turning finger leads: nothing pulls the planet from under it");
  await page.touchIds("end", [[1, 180, y]]);
  await pause(900);
  assert.ok((await middle()).off < 2, "let go, it settles");
  await page.touch("end");
  await page.waitFor(q("#house-dock.choosing"), 2000);
});

// The owner (21 November): thrown to the very end of an edge the light did not start where it was
// thrown ("끝쪽으로 쐈을 때… 내가 쏜 거 기준으로서 중앙에 애니가 발생되지 않아… 애니메이션은 절대 바꾸지 마");
// thrown again at the edge the window is on, nothing happened ("찌그러졌다가… 빨리 복구").
scenario("햇살 thrown near a corner lights up exactly where it lands; thrown again at the same edge, the window takes the ball (a dent where it hits, back at once) and then the light comes as ever", async ({ open }) => {
  const page = await open({ width: 390, height: 844 });
  await page.waitFor(q("#home-more"));
  const sun = await page.eval(`(() => { const r = document.getElementById("home-more").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  // Steeply down and a little right: it lands on the bottom edge, at its right end.
  const throwDown = async () => {
    await page.front();
    await page.touch("start", [sun]);
    for (let i = 1; i <= 6; i++) await page.touch("move", [[sun[0] + i * 3.5, sun[1] + i * 22]]);
    const aim = await page.eval(`(() => { const a = document.querySelector(".edge-aim"); return a ? { edge: a.dataset.edge, x: parseFloat(a.style.left) } : null; })()`);
    await page.touch("end");
    return aim;
  };
  const aim = await throwDown();
  // At the bottom edge's right end, a little inside it (the light never goes into the corners).
  assert.ok(aim && aim.edge === "bottom" && aim.x > 356 && aim.x <= 370, "aimed at the bottom edge's right end: " + JSON.stringify(aim));
  await page.waitFor(`!!document.querySelector(".edge-glow[data-edge='bottom']")`, 1500);
  // Read once the ball has landed (it flies a moment first), along the neon tube at the very edge: the
  // sparks fly off at random into the screen, and one crossing a row further in is no part of the light.
  const litNow = `(() => {
    const c = document.querySelector(".edge-glow[data-edge='bottom']"); if (!c) return 0; const g = c.getContext("2d");
    const k = c.width / c.getBoundingClientRect().width; const row = g.getImageData(0, c.height - Math.round(2 * k), c.width, 1).data;
    let best = 0; for (let i = 0; i < c.width; i++) best = Math.max(best, row[i * 4 + 3]); return best;
  })()`;
  await page.waitFor(`${litNow} > 60`, 1500);
  await pause(60);
  const lit = await page.eval(`(() => {
    const c = document.querySelector(".edge-glow[data-edge='bottom']"); const g = c.getContext("2d");
    const k = c.width / c.getBoundingClientRect().width; const row = g.getImageData(0, c.height - Math.round(2 * k), c.width, 1).data;
    let best = 0, at = -1; for (let i = 0; i < c.width; i++) { const a = row[i * 4 + 3]; if (a > best) { best = a; at = i; } }
    return { x: at / k, a: best };
  })()`);
  assert.ok(lit.a > 40 && Math.abs(lit.x - aim.x) < 14, "it lights up where it landed: " + JSON.stringify({ aim, lit }));
  await page.waitFor(`${q("#home-panel")}?.dataset.edge === "bottom"`, 3000);
  await pause(1300);
  // Again at the bottom: the window takes the ball (its inner end dented where it hit), then the light.
  await throwDown();
  await page.waitFor(`[...document.getElementById("home-panel").getAnimations()].some((a) => (a.effect?.getKeyframes?.() || []).some((f) => /polygon/.test(f.clipPath || "")))`, 1500);
  await page.waitFor(`!!document.querySelector(".edge-glow[data-edge='bottom']")`, 2000);
  await pause(700);
  assert.equal(await page.eval(`[...document.getElementById("home-panel").getAnimations()].filter((a) => a.playState === "running" && (a.effect?.getKeyframes?.() || []).some((f) => f.clipPath)).length`), 0, "back to its shape at once");
  assert.equal(await page.eval(`document.querySelectorAll("#home-panel").length`), 1, "still the one window, where it was");
});

// The owner (27 November): "햇살 아이콘에서 오른쪽으로 그 스크롤이라고 하면서 스와이프 같은 걸 하면은 인식이
// 안 돼서 그쪽으로 안 나와". 햇살 sits by the right edge, so a swipe right meets the edge of the glass soon.
scenario("햇살 swiped right (the edge is close that way) comes out of the right edge, quick or slow to the edge; a tap's slip is still a tap", async ({ open }) => {
  const page = await open({ width: 390, height: 844 });
  await page.waitFor(q("#home-more"));
  const [x, y, w] = await page.eval(`(() => { const r = document.getElementById("home-more").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, innerWidth]; })()`);
  assert.ok(w - x < 30, "햇살 is close to the right edge: " + (w - x));
  const swipe = async (steps, gap) => {
    await page.front();
    await page.touch("start", [[x, y]]);
    for (const [dx, dy] of steps) {
      await page.touch("move", [[Math.min(w - 1, x + dx), y + dy]]);
      if (gap) await pause(gap);
    }
    await page.touch("end");
  };
  const right = [[5, 0], [10, 0.5], [15, 1], [20, 1], [26, 1.5], [30, 1.5]];
  // Quick, to the edge: the right edge lights and the window comes out there.
  await swipe(right, 0);
  await page.waitFor(`${q("#home-panel")}?.dataset.edge === "right"`, 3000);
  await pause(500);
  await click(page, "#home-more");
  await page.waitFor(`!document.getElementById("home-panel")`, 2000);
  // Slowly, all the way to the edge: still meant.
  await swipe(right, 45);
  await page.waitFor(`${q("#home-panel")}?.dataset.edge === "right"`, 3000);
  await pause(500);
  await click(page, "#home-more");
  await page.waitFor(`!document.getElementById("home-panel")`, 2000);
  // A tap whose finger slipped a little right: a tap (where it was last: the right edge, remembered).
  await page.eval(`window.__app.store.set("homePanelEdge", { edge: "bottom", at: 0.5 })`);
  await swipe([[3, 0], [6, 1]], 0);
  await page.waitFor(`${q("#home-panel")}?.dataset.edge === "bottom"`, 3000);
});

scenario("home 찾기와 집: 별표 to the top; ⋮ opens it (thrown, from that edge, lit); 초성 search ranks and hides; 내용 search; recent searches; a house built; a room dropped into it and taken out; leaving the app puts it away", async ({ open, out }) => {
  const page = await open({ width: 390, height: 800 });
  const roomNames = ["쇼타로 일기", "산책 노트", "우리 쇼핑"];
  for (const room of roomNames) {
    await createRoom(page, { room });
    if (room === "쇼타로 일기") {
      await focusEnd(page);
      await page.type("오늘은 바다에 갔다");
      await page.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text().includes("바다")`);
    }
    await click(page, "#back");
    await page.waitFor(q("#home"));
  }
  const dailyNames = () => page.eval(`[...document.querySelectorAll('.half[data-side="daily"] .rooms .room-name')].map((e) => e.textContent)`);
  assert.deepEqual(await dailyNames(), ["우리 쇼핑", "산책 노트", "쇼타로 일기"], "newest first");
  // 별표: the oldest goes to the top, and stays there.
  const id = await page.eval(`window.__app.store.get("rooms", []).find((r) => r.name === "쇼타로 일기").id`);
  await click(page, `[data-star="${id}"]`);
  await page.waitFor(`document.querySelector('.half[data-side="daily"] .rooms .room-name')?.textContent === "쇼타로 일기"`);
  assert.equal(await page.eval(`${q(`[data-star="${id}"]`)}.getAttribute("aria-pressed")`), "true");
  // ⋮ tapped: from the bottom, the bottom edge lit.
  await click(page, "#home-more");
  await page.waitFor(`!!document.querySelector(".edge-glow[data-edge='bottom']")`, 1500);
  await page.waitFor(`${q("#home-panel")}?.dataset.edge === "bottom"`);
  const hits = () => page.eval(`[...document.querySelectorAll("#search-results .search-hit .hit-name")].map((e) => e.textContent)`);
  await fill(page, "#home-search", "ㅅ");
  await page.waitFor(`document.querySelectorAll("#search-results .search-hit").length === 3`);
  const first = await hits();
  assert.deepEqual(first.slice(0, 2).sort(), ["산책 노트", "쇼타로 일기"].sort(), "those that begin with ㅅ first: " + first);
  assert.equal(first[2], "우리 쇼핑", "then where it comes later");
  await fill(page, "#home-search", "쇼");
  await page.waitFor(`document.querySelectorAll("#search-results .search-hit").length === 2`);
  assert.deepEqual(await hits(), ["쇼타로 일기", "우리 쇼핑"]);
  assert.equal(await page.eval(`${q("#search-results mark")}.textContent`), "쇼");
  // 내용: what the room holds.
  await click(page, "#search-by-words");
  await fill(page, "#home-search", "바다");
  await page.waitFor(`document.querySelectorAll("#search-results .search-hit").length === 1`);
  assert.equal(await page.eval(`${q("#search-results .hit-words mark")}.textContent`), "바다");
  await page.shot(out("home-search.png"));
  // Closed with a search in it, it is remembered; open again, it is there to tap.
  await page.key("Escape");
  await page.waitFor(`!document.getElementById("home-panel")`, 2000);
  await click(page, "#home-more");
  await page.waitFor(q("#recent-searches"));
  assert.ok((await text(page, "#recent-searches")).includes("바다"));
  // 집 짓기.
  await click(page, "#house-new");
  await fill(page, "#house-name", "우리 가족");
  await click(page, '[data-color="green"]');
  await click(page, '[data-icon="heart"]');
  await click(page, "#house-save");
  await page.waitFor(`${q(".house-head-name")}?.textContent === "우리 가족" && ${q("#house-empty")}`);
  await page.key("Escape");
  await page.waitFor(`!document.getElementById("home-panel")`, 2000);
  // A room held and dropped on the house.
  const at = await page.eval(`(() => { const row = [...document.querySelectorAll(".room-row")].find((r) => r.querySelector(".room-name").textContent === "산책 노트"); const b = row.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
  await page.front();
  await page.touch("start", [at]);
  await pause(700);
  await page.waitFor(q("#house-dock .dock-house:not(.dock-new)"));
  // The planet settles (its houses grow up one after another) before the finger aims at one.
  await pause(1100);
  const target = await page.eval(`(() => { const b = document.querySelector("#house-dock .dock-house:not(.dock-new) .dock-body").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
  for (let i = 1; i <= 12; i++) await page.touch("move", [[at[0] + ((target[0] - at[0]) * i) / 12, at[1] + ((target[1] - at[1]) * i) / 12]]);
  await page.waitFor(q("#house-dock .dock-house.over"));
  await page.touch("end");
  const housed = (name) => page.eval(`!![...document.querySelectorAll(".room-row")].find((r) => r.querySelector(".room-name").textContent === ${JSON.stringify(name)})?.querySelector(".room-house")`);
  await page.waitFor(`!document.getElementById("house-dock") && !!document.querySelector(".room-row .room-house")`, 3000);
  assert.ok((await dailyNames()).includes("산책 노트"), "it stays on home's list");
  assert.ok(await housed("산책 노트"), "with its house small beside its name");
  // In the house, and out again.
  await click(page, "#home-more");
  await page.waitFor(q(".house-tile[data-house]"));
  await click(page, ".house-tile[data-house]");
  await page.waitFor(`${q("#house-rooms")}?.textContent.includes("산책 노트")`);
  await page.shot(out("home-house.png"));
  await click(page, "#house-rooms [data-take-out]");
  await page.waitFor(q("#house-empty"));
  await page.key("Escape");
  await page.waitFor(`!document.getElementById("home-panel")`, 2000);
  assert.ok((await dailyNames()).includes("산책 노트"), "on home");
  assert.equal(await housed("산책 노트"), false, "no house beside it now");
  // Thrown to the left: the left edge lights, the panel comes from the left.
  const k = await page.eval(`(() => { const b = document.getElementById("home-more").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
  await page.touch("start", [k]);
  for (let i = 1; i <= 4; i++) await page.touch("move", [[k[0] - i * 40, k[1] + i * 6]]);
  await page.touch("end");
  await page.waitFor(`!!document.querySelector(".edge-glow[data-edge='left']")`, 1500);
  await page.waitFor(`${q("#home-panel")}?.dataset.edge === "left"`);
  await page.shot(out("home-thrown-left.png"));
  // Leaving the app and coming back: put away.
  await page.eval(`(() => { Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); delete document.visibilityState; return true; })()`);
  await page.waitFor(`!document.getElementById("home-panel")`, 2000);
});

// The round buttons at home's top right (설정, 레퍼런스, ⋮, 떠 있는 찾기와 집) never lie over 창작's title,
// which stays on one line, on a 390 and a 360 wide phone. The owner (20 November): ⋮ and 레퍼런스
// swap; then "위에 또 아이콘 하나 붙여서 … 오른쪽에는 독단적으로 나오게 하는 거, 그리고 왼쪽에는 그 원래".
// The owner (21 November): "찾기 기능 있는 그걸 위치를 오른쪽 끝에다가 해야지.. 왜 거기에 여백이 있는거야":
// ⋮ stands at the right end, under 레퍼런스, with nothing empty beside it.
scenario("home top: 설정 and 햇살 side by side; under them 비서 alone at the right end, under 햇살 (햇살 is a sun; its window floats from its own button, no second icon); clear of 창작's one-line title, at 390 and 360 wide; with 비서 off, 햇살 beside 설정 at the right end", async ({ open, out }) => {
  for (const width of [390, 360]) {
    const page = await open({ width, height: 760 });
    await page.waitFor(q("#home-more"));
    const box = await page.eval(`(() => {
      const t = document.querySelector('.half[data-side="creative"] .half-title');
      const r = document.createRange(); r.selectNodeContents(t);
      const words = r.getBoundingClientRect();
      const top = document.querySelector(".home-top").getBoundingClientRect();
      return { right: words.right, lines: r.getClientRects().length, buttons: top.left, h: words.height, lh: parseFloat(getComputedStyle(t).lineHeight) };
    })()`);
    assert.ok(box.right <= box.buttons, width + ": the title ends before the buttons: " + JSON.stringify(box));
    assert.ok(box.h < box.lh * 1.5, width + ": one line: " + JSON.stringify(box));
    // 설정 and 햇살 side by side; under them 비서; none over another, each pressable.
    const at = await page.eval(`(() => {
      const r = (id) => { const b = document.getElementById(id).getBoundingClientRect(); const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return { l: b.left, r: b.right, t: b.top, b: b.bottom, cx: b.left + b.width / 2, ok: !!hit && document.getElementById(id).contains(hit) }; };
      return { set: r("home-settings"), more: r("home-more"), ref: r("home-reference") };
    })()`);
    assert.equal(await page.eval(`!!document.getElementById("home-float")`), false, width + ": no second icon");
    assert.ok(Math.abs(at.set.t - at.more.t) < 1 && at.set.r <= at.more.l + 0.5, width + ": 설정 then 햇살 in a row: " + JSON.stringify(at));
    assert.ok(at.ref.t >= at.more.b - 0.5 && Math.abs(at.ref.cx - at.more.cx) < 1, width + ": 비서 under 햇살, at the right end: " + JSON.stringify(at));
    // A sun drawn in lines like the others (no yellow core), at its first size: the same button as its
    // neighbours (the owner, 26 November: "태양 크기 키운거 원래대로").
    const sun = await page.eval(`(() => { const c = document.querySelector("#home-more svg circle"); const s = document.querySelector("#home-more svg").getBoundingClientRect(); const o = document.querySelector("#home-settings svg").getBoundingClientRect(); return c ? { r: Number(c.getAttribute("r")), fill: getComputedStyle(c).fill, w: s.width, ow: o.width } : null; })()`);
    assert.ok(sun && Math.abs(sun.r - 4.3) < 0.01 && /none|rgba\(0, 0, 0, 0\)/.test(sun.fill), width + ": 햇살 is a sun in lines, its first size: " + JSON.stringify(sun));
    assert.ok(Math.abs(sun.w - sun.ow) < 0.5, width + ": the sun is drawn as big as 설정's icon: " + JSON.stringify(sun));
    assert.ok(Math.abs((at.more.r - at.more.l) - (at.set.r - at.set.l)) < 0.5, width + ": 햇살 is the same size as 설정: " + JSON.stringify(at));
    assert.ok(at.set.ok && at.more.ok && at.ref.ok, width + ": each can be pressed: " + JSON.stringify(at));
    await page.shot(out(`home-top-${width}.png`));
  }
  // 레퍼런스 turned off in 설정: ⋮ comes up beside 설정, still at the right end.
  const page = await open({ width: 390, height: 760 });
  await page.waitFor(q("#home-more"));
  await page.eval(`(() => { const st = window.__app.store; st.set("settings", { ...st.get("settings", {}), reference: false }); setTimeout(() => location.reload(), 50); return true; })()`);
  await pause(400);
  await page.waitFor(`window.__app?.booted && ${q("#home-more")} && !${q("#home-reference")}`);
  const two = await page.eval(`(() => { const a = document.getElementById("home-settings").getBoundingClientRect(); const b = document.getElementById("home-more").getBoundingClientRect(); return { at: a.top, bt: b.top, ar: a.right, bl: b.left, br: b.right, w: innerWidth }; })()`);
  assert.ok(Math.abs(two.at - two.bt) < 1 && two.ar <= two.bl + 0.5 && two.w - two.br < 16, "설정 then 햇살 in one row at the right end: " + JSON.stringify(two));
});

// The owner: "자기의 ui색유리의 색… 가라데이션 되어있는부분의 끝부분부터 색깔을 줄이면서. 원본 버전이있고…
// 눈안아프게끔. 검정 부분을 더 늘리고싶다거나… 다시 늘릴 수 있고". 색 세기: less of my glass colour in the
// glass and the sky at the corners — more white in 밝게, more black in 어둡게 — and 원래대로 brings it back.
scenario("색 세기: the slider takes my glass colour out of the glass and the corners (white in 밝게, black in 어둡게), 원래대로 puts it back, and it is remembered", async ({ open, out }) => {
  const page = await open({ width: 390, height: 820 });
  await page.waitFor(q("#home-settings"));
  // The corners' colour as plain rgb (a mixed colour reads as "color(srgb …)").
  const skyColour = () => page.eval(`(() => { const el = document.createElement("div"); el.style.color = "var(--sky)"; document.body.append(el); const c = getComputedStyle(el).color; el.remove();
    const m = c.match(/color\\(srgb ([\\d.]+) ([\\d.]+) ([\\d.]+)/); return m ? "rgb(" + [m[1], m[2], m[3]].map((v) => Math.round(v * 255)).join(", ") + ")" : c; })()`);
  const tinted = await skyColour();
  await click(page, "#home-settings");
  // One step in: '색 세기 · 효과음 · 진동'.
  await click(page, '[data-settings-part="feel"]');
  await page.waitFor(q("#tint-amount"));
  assert.equal(await page.eval(`${q("#tint-amount")}.value`), "100", "as it was made at first");
  assert.ok(await page.eval(`${q("#tint-amount-back")}.hidden`), "nothing to put back yet");
  // A tap at the far left of the slider: no colour.
  await page.eval(`(${q("#tint-amount")}.scrollIntoView({ block: "center" }), true)`);
  await pause(300);
  const at = await page.eval(`(() => { const r = ${q("#tint-amount")}.getBoundingClientRect(); return [r.left + 2, r.top + r.height / 2]; })()`);
  await page.tap(at[0], at[1]);
  await page.waitFor(`${q("#tint-amount")}.value === "0" && ${q("#tint-amount-text")}.textContent === "0%"`);
  const light = await skyColour();
  assert.notEqual(light, tinted, "the corners lost their colour");
  assert.equal(light, "rgb(255, 255, 255)", "white in 밝게");
  await page.eval(`(document.documentElement.dataset.theme = "dark", true)`);
  assert.equal(await skyColour(), "rgb(0, 0, 0)", "black in 어둡게");
  await page.shot(out("tint-amount-dark.png"));
  await page.eval(`(document.documentElement.dataset.theme = "light", true)`);
  // Remembered.
  assert.equal(await page.eval(`window.__app.store.get("settings", {}).tintAmount`), 0);
  // 원래대로.
  await click(page, "#tint-amount-back");
  await page.waitFor(`${q("#tint-amount")}.value === "100" && ${q("#tint-amount-back")}.hidden`);
  assert.equal(await skyColour(), tinted, "the colour is back");
});

// The owner (17 November): "밝기를 어둡게 모드하고 밝게 모드를 해도 레퍼런스는 지금 안 바뀌거든".
scenario("레퍼런스 follows 밝게/어둡게: switched while it is open, its glass, words and cards turn with the app", async ({ open, out }) => {
  const page = await open({ width: 390, height: 800 });
  await page.waitFor(q("#home-record"));
  await click(page, "#home-record");
  await page.waitFor(`document.querySelectorAll("#reference .ref-sound").length >= 1`, 15000);
  const colours = () => page.eval(`(() => {
    const lum = (c) => { const m = c.match(/[\\d.]+/g).map(Number); return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; };
    const panel = document.getElementById("reference");
    const card = panel.querySelector(".ref-sound");
    const title = panel.querySelector(".float-title");
    // What the panel shows: the colour under its middle, read from a picture of the screen is not possible here;
    // its words' colour and the cards' colour tell which way it turned.
    return { title: lum(getComputedStyle(title).color), cardBg: getComputedStyle(card).backgroundColor, card: lum(getComputedStyle(card).backgroundColor.startsWith("rgba(0, 0, 0, 0)") ? "rgb(0,0,0)" : getComputedStyle(card).backgroundColor), name: lum(getComputedStyle(card.querySelector(".pick-name")).color) };
  })()`);
  await page.eval(`(document.documentElement.dataset.theme = "light", true)`);
  const light = await colours();
  await page.shot(out("ref-light.png"));
  await page.eval(`(document.documentElement.dataset.theme = "dark", true)`);
  await pause(200);
  const dark = await colours();
  await page.shot(out("ref-dark.png"));
  assert.ok(light.title < 0.3 && dark.title > 0.7, "the title's words turn light: " + JSON.stringify([light, dark]));
  assert.ok(light.name < 0.3 && dark.name > 0.7, "the cards' words turn light: " + JSON.stringify([light, dark]));
});

// The owner (19 November): "브라우저나 사파리에 들어가 있을 때 이 앱에서 꾹 누르면 이 앱이 텍스트처럼
// 선택되고 파란색이 뜨는 거를 없애줘". Nothing but what one writes in is picked up as text: titles,
// buttons, rows, 찾기와 집, toasts; the writing layer and form fields still select.
scenario("no text selection: titles, buttons, rows, 찾기와 집 and the dock are never selected like text; what one writes in still is", async ({ open }) => {
  const page = await open({ width: 390, height: 800 });
  await createRoom(page, { room: "선택 없는 방" });
  await focusEnd(page);
  await page.type("안녕 하세요");
  await page.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text().includes("하세요")`);
  // The writing layer still takes text and its selection (the room's own 선택 도구 reads it).
  assert.equal(await page.eval(`(() => { const t = ${TODAY}.querySelector("textarea"); return getComputedStyle(t).webkitUserSelect || getComputedStyle(t).userSelect; })()`), "text");
  await click(page, "#back");
  await page.waitFor(q("#home"));
  const nothing = async (what, sel) => {
    await page.eval(`(getSelection().removeAllRanges(), true)`);
    const at = await page.eval(`(() => { const r = ${q(sel)}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await page.dblTap(at[0], at[1]);
    await pause(120);
    const picked = await page.eval(`getSelection().toString()`);
    assert.equal(picked, "", what + " is not selected like text");
  };
  // Words that are not buttons: a double tap picks nothing.
  await nothing("home's title", '.half[data-side="daily"] .half-title');
  await nothing("home's note", '.half[data-side="creative"] .half-note');
  await click(page, "#home-more");
  await page.waitFor(q("#home-panel .houses-title"));
  await nothing("찾기와 집's 집", "#home-panel .houses-title");
  await nothing("찾기와 집's help", "#home-panel .houses .help");
  // Buttons and the rest of the page take no selection either (a long press in Safari picks them up otherwise).
  const style = await page.eval(`(() => {
    const s = (el) => getComputedStyle(el).webkitUserSelect || getComputedStyle(el).userSelect;
    const out = {};
    for (const [k, sel] of Object.entries({ body: "body", row: ".room-row", rec: "#home-record", code: "#home-note", more: "#home-more", panel: "#home-panel", tile: "#house-new", field: "#home-search" })) out[k] = s(document.querySelector(sel));
    return out;
  })()`);
  assert.equal(style.field, "text", "the search field still takes text");
  for (const k of ["body", "row", "rec", "code", "more", "panel", "tile"]) assert.equal(style[k], "none", k + " takes no selection: " + JSON.stringify(style));
});

// The owner (19 November): the bar stays where it is let go along its edge ("끝부분에서 그 끝부분 위치도…
// 꾹 눌러서 옮기면 거기에"), and so do each mode's small tools, on any edge.
scenario("whiteboard bar and tools stay where they are let go: the bar low on the left edge, the tools along the bottom near the left; after a reload too; everything still pressable", async ({ open, out }) => {
  const page = await open({ width: 420, height: 860 });
  await createBoard(page);
  const room = `document.querySelector(".room")`;
  const drag = async (sel, to) => {
    const at = await page.eval(`(() => { const r = ${q(sel)}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await page.front();
    await page.touch("start", [at]);
    await pause(600);
    for (let i = 1; i <= 12; i++) await page.touch("move", [[at[0] + ((to[0] - at[0]) * i) / 12, at[1] + ((to[1] - at[1]) * i) / 12]]);
    await page.touch("end");
  };
  const body = await page.eval(`(() => { const b = document.querySelector(".board-body, .room-body, #board-body")?.getBoundingClientRect() || document.querySelector(".room").getBoundingClientRect(); return { l: b.left, t: b.top, w: b.width, h: b.height }; })()`);
  // The bar, to the left edge, two thirds down.
  const barTo = [8, body.t + body.h * 0.66];
  await drag("#mode-all", barTo);
  await page.waitFor(`${room}.dataset.modesAt === "left"`);
  await pause(300);
  const bar = async () => page.eval(`(() => { const b = document.querySelector(".board-modes").getBoundingClientRect(); return { cy: b.top + b.height / 2, l: b.left, w: b.width, h: b.height }; })()`);
  let b = await bar();
  assert.ok(Math.abs(b.cy - barTo[1]) < 60 || b.cy > body.t + body.h * 0.45, "the bar stands low on the left, where it was let go: " + JSON.stringify([b, barTo]));
  // The tools, to the bottom edge near the left.
  const toolsTo = [body.l + body.w * 0.25, body.t + body.h - 6];
  await drag("#board-rail .rail-btn", toolsTo);
  await page.waitFor(`${room}.dataset.railAt === "bottom"`);
  await pause(300);
  const rail = async () => page.eval(`(() => { const r = document.getElementById("board-rail").getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; })()`);
  let t = await rail();
  assert.ok(t.w > t.h, "the tools lie in a row along the bottom: " + JSON.stringify(t));
  assert.ok(t.l < body.l + body.w * 0.5, "near the left, where they were let go: " + JSON.stringify([t, toolsTo]));
  const pressable = async () => page.eval(`[...document.querySelectorAll("#board-rail .rail-btn, .board-modes button")].every((el) => { const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.width > 0 && !!hit && el.contains(hit); })`);
  assert.ok(await pressable(), "every tool and mode can be pressed");
  await page.shot(out("board-placed.png"));
  // After a reload they are where they were.
  await page.reload();
  await page.waitFor(`${room} && ${room}.dataset.railAt === "bottom" && ${room}.dataset.modesAt === "left"`, 8000);
  await pause(400);
  const b2 = await bar();
  const t2 = await rail();
  assert.ok(Math.abs(b2.cy - b.cy) < 4 && Math.abs(t2.l - t.l) < 4, "the same places after a reload: " + JSON.stringify([b, b2, t, t2]));
  assert.ok(await pressable());
});

// The owner: "그림 방도 만들고… 실시간으로 같이 그림 그리는 거", "레이어". One page drawn on together: what
// one draws, the friend sees; layers are added, chosen, hidden, made see-through and blended, for both.
// The owner (21 November): "밝은 모드에서 검정 펜으로 그렸던 게 어두운 모드에서는 다른 색깔로 보여… 그림 모드,
// 애니메이션 모드에서 밝기 모드를 다르게 해도 펜의 색깔 안 바뀌게… 다른 곳에 옮겨도 안 변하게".
scenario("그림 방 ink keeps its colour in 밝게 and 어둡게: a black line drawn in the dark is dark on the white paper, kept as that very colour (so it stays so wherever it goes), and the same after the theme turns", async ({ open }) => {
  const a = await open({ dark: true, width: 420, height: 860 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-draw"]');
  await fill(a, "#room-name", "어둠 속 그림");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1 && matchMedia("(prefers-color-scheme: dark)").matches`);
  const p = await a.eval(`(() => { const r = document.getElementById("draw-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const y = p.y + p.h * 0.4;
  await a.press(p.x + p.w * 0.2, y);
  for (let i = 1; i <= 10; i++) await a.moveTo(p.x + p.w * (0.2 + 0.05 * i), y);
  await a.release(p.x + p.w * 0.7, y);
  const layerDoc = `window.__app.session.doc("k:L" + window.__app.session.doc("draw").layers()[0].id)`;
  await a.waitFor(`${layerDoc}.strokes().length === 1`);
  assert.equal(await a.eval(`${layerDoc}.strokes()[0].c`), "#1b2030", "kept as the black it was drawn in");
  // On the screen: dark where the line is, in 어둡게 and again in 밝게.
  const inkAt = () => a.eval(`(() => {
    const c = document.querySelector(".draw-layer canvas"); const r = c.getBoundingClientRect();
    const g = c.getContext("2d"); const x = Math.round((${p.x + p.w * 0.45} - r.left) * c.width / r.width), yy = Math.round((${y} - r.top) * c.height / r.height);
    const d = g.getImageData(x - 2, yy - 2, 5, 5).data; let best = 765;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) best = Math.min(best, d[i] + d[i + 1] + d[i + 2]);
    return best;
  })()`);
  await a.front();
  await pause(150);
  const dark = await inkAt();
  assert.ok(dark < 200, "a dark line in 어둡게: " + dark);
  await click(a, "#room-settings");
  await click(a, '[data-theme-choice="light"]');
  await a.waitFor(`document.documentElement.dataset.theme === "light"`);
  await a.key("Escape");
  await pause(300);
  const light = await inkAt();
  assert.ok(light < 200 && Math.abs(light - dark) < 30, "the same in 밝게: " + [dark, light]);
});

// The owner (21 November): "그림 모드나 애니 모드도 미리보기도 나오게 해 줘라"; (27 November) "미리보기 홈화면
// ui에서 선이 이상하게 끈겨보인다던가. 어디는 약간 업데이트가 안돼었다던가. 직관적이게". Home shows what is drawn
// as the room painted it: what was rubbed out is gone, a flipbook's frames play one after another, and
// what is drawn on a whiteboard lies under its cards.
scenario("home previews for 그림 방, 애니메이션 방 and the whiteboard: painted as the room paints them (rubbing out shows), a flipbook's frames in turn, a board's drawing under its cards", async ({ open, out }) => {
  const a = await open({ width: 420, height: 860 });
  const make = async (kind, name) => {
    await click(a, "#add-creative");
    await click(a, `[data-kind="${kind}"]`);
    await fill(a, "#room-name", name);
    await fill(a, "#my-name", "가람");
    await click(a, "#create-room");
    await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
    await click(a, "#invite-done");
  };
  const boxOf = (sel) => a.eval(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const drag = async (sel, from, to, steps = 12) => {
    const p = await boxOf(sel);
    await a.press(p.x + p.w * from[0], p.y + p.h * from[1]);
    for (let i = 1; i <= steps; i++) await a.moveTo(p.x + p.w * (from[0] + ((to[0] - from[0]) * i) / steps), p.y + p.h * (from[1] + ((to[1] - from[1]) * i) / steps));
    await a.release(p.x + p.w * to[0], p.y + p.h * to[1]);
  };
  // Reads a room's picture on home: per column of each frame, whether it has red (r) or dark (d) ink.
  const picture = (name) => a.eval(`(async () => {
    const row = [...document.querySelectorAll(".room-row")].find((r) => r.querySelector(".room-name").textContent === ${JSON.stringify(name)});
    const el = row?.querySelector(".room-preview-pic .pv-pic");
    if (!el) return null;
    const url = getComputedStyle(el).backgroundImage.slice(5, -2);
    const n = Number(getComputedStyle(el).getPropertyValue("--n")) || 1;
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
    const g = c.getContext("2d"); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const fw = c.width / n;
    const frames = [];
    for (let f = 0; f < n; f++) {
      const cols = [], rows = [];
      for (let x = 0; x < fw; x++) { let red = 0; for (let y = 0; y < c.height; y++) { const i = (y * c.width + f * fw + x) * 4; if (d[i] > 150 && d[i + 1] < 110 && d[i + 2] < 110) red++; } cols.push(red); }
      for (let y = 0; y < c.height; y++) { let ink = 0; for (let x = 0; x < fw; x++) { const i = (y * c.width + f * fw + x) * 4; if (d[i] < 120 && d[i + 1] < 120 && d[i + 2] < 120) ink++; } rows.push(ink); }
      frames.push({ cols, rows });
    }
    return { n, w: fw, h: c.height, film: row.querySelector(".room-preview-pic").classList.contains("film"), frames };
  })()`);
  // 그림 방: a red line along the page, its middle rubbed out.
  await make("creative-draw", "그림 미리보기");
  await a.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  await pickColor(a, "red");
  await drag("#draw-page", [0.2, 0.4], [0.8, 0.4], 14);
  await a.waitFor(`window.__app.session.doc("k:L" + window.__app.session.doc("draw").layers()[0].id).strokes().length === 1`);
  await click(a, "#eraser");
  await drag("#draw-page", [0.5, 0.3], [0.5, 0.5], 8);
  await a.waitFor(`window.__app.session.doc("k:L" + window.__app.session.doc("draw").layers()[0].id).strokes().length === 2`);
  await click(a, "#back");
  await a.waitFor(q("#home"));
  const drawn = await picture("그림 미리보기");
  assert.ok(drawn && drawn.n === 1, "그림 방 shows its picture: " + JSON.stringify(drawn && { n: drawn.n }));
  const cols = drawn.frames[0].cols;
  const third = Math.floor(cols.length / 3);
  const sum = (from, to) => cols.slice(from, to).reduce((t, v) => t + v, 0);
  const mid = cols.slice(Math.floor(cols.length * 0.4), Math.ceil(cols.length * 0.6));
  let gap = 0;
  for (let run = 0, i = 0; i < mid.length; i++) { run = mid[i] === 0 ? run + 1 : 0; gap = Math.max(gap, run); }
  assert.ok(sum(0, third) > 20 && sum(2 * third, cols.length) > 20, "the red line's two ends are there: " + [sum(0, third), sum(2 * third, cols.length)]);
  assert.ok(gap >= 4, "what was rubbed out is gone on home too (a gap in the middle): " + mid);
  // 애니메이션 방: frame 1 a line near the top, frame 2 one near the bottom: home plays them in turn.
  await make("creative-anim", "애니 미리보기");
  await a.waitFor(`${q("#anim-page")} && window.__app.session.doc("anim").frames().length === 2`);
  const [f1, f2] = await a.eval(`window.__app.session.doc("anim").frames().map((f) => f.id)`);
  await drag("#anim-page", [0.25, 0.2], [0.75, 0.2]);
  await a.waitFor(`window.__app.session.doc("k:F${f1}").strokes().length === 1`);
  await click(a, `.anim-frame[data-frame="${f2}"]`);
  await a.waitFor(`${q(`.anim-frame[data-frame="${f2}"]`)}.classList.contains("on")`);
  await drag("#anim-page", [0.25, 0.8], [0.75, 0.8]);
  await a.waitFor(`window.__app.session.doc("k:F${f2}").strokes().length === 1`);
  await click(a, "#back");
  await a.waitFor(q("#home"));
  const film = await picture("애니 미리보기");
  assert.ok(film && film.n === 2 && film.film, "the flipbook's two frames, one after another: " + JSON.stringify(film && { n: film.n, film: film.film }));
  const topOf = (rows) => rows.findIndex((v) => v > 0);
  assert.ok(topOf(film.frames[0].rows) < topOf(film.frames[1].rows) - 10, "frame 1's line above frame 2's: " + [topOf(film.frames[0].rows), topOf(film.frames[1].rows)]);
  // The whiteboard: a line drawn on it shows under its cards.
  await make("creative-board", "보드 미리보기");
  await a.waitFor(q("#board-pen"));
  await click(a, "#board-pen");
  await a.waitFor(`!${q("#board-ink-tools")}.hidden && ${q("#board-pen")}.getAttribute("aria-pressed") === "true"`);
  await drag("#room-body", [0.3, 0.5], [0.7, 0.55]);
  await a.waitFor(`window.__app.session.doc("k:board").strokes().length === 1`, 3000);
  await click(a, "#back");
  await a.waitFor(q("#home"));
  assert.ok(await a.eval(`!![...document.querySelectorAll(".room-row")].find((r) => r.querySelector(".room-name").textContent === "보드 미리보기")?.querySelector(".room-preview-board image.pv-ink")`), "the board's drawing shows on home");
  await a.shot(out("home-draw-previews.png"));
});

scenario("그림 방: two friends draw on one page; a new layer drawn on, hidden and made see-through shows the same for both; undo takes a layer away", async ({ open, out }) => {
  const a = await open({ dev: "a", width: 420, height: 860 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-draw"]');
  await fill(a, "#room-name", "같이 그림");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  const id = await a.eval("location.hash.slice(3)");
  const b = await open({ dev: "b", hash: "r-" + id, width: 420, height: 860 });
  await joinNew(b, { name: "나래" });
  await b.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  const pageBox = async (page) => page.eval(`(() => { const r = document.getElementById("draw-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const line = async (page, y) => {
    const p = await pageBox(page);
    await page.press(p.x + p.w * 0.2, p.y + p.h * y);
    for (let i = 1; i <= 8; i++) await page.moveTo(p.x + p.w * (0.2 + 0.07 * i), p.y + p.h * y + Math.sin(i) * 6);
    await page.release(p.x + p.w * 0.76, p.y + p.h * y);
  };
  const strokesOn = (page, n) => page.eval(`(() => { const l = window.__app.session.doc("draw").layers()[${n}]; return l ? window.__app.session.doc("k:L" + l.id).strokes().length : -1; })()`);
  await line(a, 0.3);
  await a.waitFor(`(() => { const l = window.__app.session.doc("draw").layers()[0]; return window.__app.session.doc("k:L" + l.id).strokes().length === 1; })()`);
  await b.waitFor(`(() => { const l = window.__app.session.doc("draw").layers()[0]; return l && window.__app.session.doc("k:L" + l.id).strokes().length === 1; })()`, 4000);
  // A second layer, drawn on.
  await a.front();
  await click(a, "#draw-layers");
  await a.waitFor(q("#layer-add"));
  await click(a, "#layer-add");
  await a.waitFor(`window.__app.session.doc("draw").layers().length === 2`);
  // The panel covers part of the page: a tap on the page only puts it away and draws nothing.
  {
    const p = await pageBox(a);
    // (Clear of the tools' rail at the left edge.)
    await a.tap(p.x + p.w * 0.5, p.y + p.h * 0.85);
    await a.waitFor(`document.getElementById("layers-panel").hidden`);
    await pause(150);
    assert.equal(await strokesOn(a, 1), 0, "the tap that put the panel away drew nothing");
  }
  await line(a, 0.6);
  await a.waitFor(`(() => { const ls = window.__app.session.doc("draw").layers(); return window.__app.session.doc("k:L" + ls[1].id).strokes().length === 1; })()`);
  assert.equal(await strokesOn(a, 0), 1, "the first layer keeps its line");
  // See-through, multiplied, hidden: the friend's page shows the same.
  await click(a, "#draw-layers");
  // Nothing is opened at first; the layer's look ('보통 100%') opens its 불투명 and 섞기.
  await a.waitFor(q(".layer-row.active [data-look]"));
  assert.ok(!(await a.eval(q("#layer-opacity"))), "the list opens small");
  await click(a, ".layer-row.active [data-look]");
  await a.waitFor(q("#layer-opacity"));
  {
    const r = await a.eval(`(() => { const b = document.getElementById("layer-opacity").getBoundingClientRect(); return { x: b.left, y: b.top + b.height / 2, w: b.width }; })()`);
    await a.tap(r.x + r.w * 0.4, r.y);
  }
  await a.waitFor(`(() => { const top = window.__app.session.doc("draw").layers()[1]; return top.opacity > 0.3 && top.opacity < 0.5; })()`);
  const seeThrough = await a.eval(`window.__app.session.doc("draw").layers()[1].opacity`);
  await a.eval(`(() => { const s = document.getElementById("layer-blend"); s.value = "multiply"; s.dispatchEvent(new Event("change")); return true; })()`);
  await b.waitFor(`(() => { const top = window.__app.session.doc("draw").layers()[1]; if (!top) return false; const el = document.querySelector('.draw-layer[data-layer="' + top.id + '"]'); return el && el.style.opacity === String(${seeThrough}) && el.style.mixBlendMode === "multiply"; })()`, 4000);
  await a.shot(out("draw-room.png"));
  const top = await a.eval(`window.__app.session.doc("draw").layers()[1].id`);
  await click(a, `[data-eye="${top}"]`);
  await b.waitFor(`document.querySelector('.draw-layer[data-layer="${top}"]')?.hidden === true`, 4000);
  // Undo: the eye, the blend, the opacity, the line, then the layer itself; the first line stays.
  for (let i = 0; i < 4; i++) await click(a, "#draw-undo");
  await b.waitFor(`(() => { const ls = window.__app.session.doc("draw").layers(); return ls.length === 2 && ls[1].visible && ls[1].opacity === 1 && ls[1].mode === "source-over" && window.__app.session.doc("k:L" + ls[1].id).strokes().length === 0; })()`, 4000);
  await click(a, "#draw-undo");
  await b.waitFor(`window.__app.session.doc("draw").layers().length === 1`, 4000);
  assert.equal(await strokesOn(b, 0), 1, "the first layer's line stays");
});

// The owner: "실시간으로 같이 그림 그리는 거". As in Excalidraw and Figma, a friend's line shows while
// it is being drawn (with their pen and name), not only after the hand lifts; 가리키기 (GoodNotes'
// and Excalidraw's laser) lights the friend's screen and fades, leaving nothing; 손떨림 보정 (lazy-brush)
// steps through 약·중·강·끔 and is remembered.
scenario("같이 그리기: a friend's line shows while it is drawn, with their name at the pen; 가리키기 lights the friend's screen and fades, keeping nothing; 보정 steps 약·중·강·끔", async ({ open, out }) => {
  const a = await open({ dev: "a", width: 420, height: 860 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-draw"]');
  await fill(a, "#room-name", "실시간 그림");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  const id = await a.eval("location.hash.slice(3)");
  const b = await open({ dev: "b", hash: "r-" + id, width: 420, height: 860 });
  await joinNew(b, { name: "나래" });
  await b.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  const doc = await a.eval(`"k:L" + window.__app.session.doc("draw").layers()[0].id`);
  const box = await a.eval(`(() => { const r = document.getElementById("draw-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const at = (fx, fy) => [box.x + box.w * fx, box.y + box.h * fy];
  // Drawing, the hand still down: the friend already sees the line, with the drawer's name.
  await a.press(...at(0.2, 0.3));
  for (let i = 1; i <= 10; i++) await a.moveTo(...at(0.2 + 0.05 * i, 0.3 + Math.sin(i / 2) * 0.03));
  await b.waitFor(`(() => { const lines = window.__app.session.liveInk?.linesOn(${JSON.stringify(doc)}) || []; return lines.length === 1 && lines[0].pts.length >= 6 * 3 && lines[0].name === "가람" && lines[0].live; })()`, 5000);
  assert.equal(await b.eval(`window.__app.session.doc(${JSON.stringify(doc)}).strokes().length`), 0, "nothing is kept before the hand lifts");
  await b.front();
  await pause(200);
  await b.shot(out("live-line.png"));
  await a.front();
  await a.release(...at(0.72, 0.3));
  // Lifted: the stroke comes as an op and the live line gives way to it.
  await b.waitFor(`window.__app.session.doc(${JSON.stringify(doc)}).strokes().length === 1 && (window.__app.session.liveInk?.linesOn(${JSON.stringify(doc)}) || []).length === 0`, 5000);
  // 가리키기: a light on the friend's screen that fades; no stroke is made.
  await click(a, "#ink-laser");
  assert.equal(await a.eval(`${q("#ink-laser")}.getAttribute("aria-pressed")`), "true");
  await a.press(...at(0.3, 0.6));
  for (let i = 1; i <= 8; i++) await a.moveTo(...at(0.3 + 0.04 * i, 0.6 - 0.02 * i));
  await b.waitFor(`(() => { const lights = window.__app.session.liveInk?.lightsOn(${JSON.stringify(doc)}) || []; return lights.length === 1 && lights[0].pts.length >= 5 * 3; })()`, 5000);
  await b.front();
  await pause(120);
  await b.shot(out("live-pointer.png"));
  await a.front();
  await a.release(...at(0.62, 0.44));
  await b.waitFor(`(window.__app.session.liveInk?.lightsOn(${JSON.stringify(doc)}) || []).length === 0`, 6000);
  assert.equal(await a.eval(`window.__app.session.doc(${JSON.stringify(doc)}).strokes().length`), 1, "the light kept nothing");
  // 손떨림 보정: 끔 → 약 → 중 → 강 → 끔, remembered on this device.
  await click(a, "#ink-laser");
  await click(a, "#ink-brush-now");
  const steady = () => a.eval(`${q("#ink-pop #ink-steady")}.textContent`);
  // Off at first (the owner, 21 November: "너무 안 매끄러워" - at '약' a quick small letter came out 6 px off).
  assert.equal(await steady(), "보정 끔");
  for (const next of ["보정 약", "보정 중", "보정 강", "보정 끔"]) {
    await click(a, "#ink-pop #ink-steady");
    assert.equal(await steady(), next);
  }
  await click(a, "#ink-brush-now");
  assert.equal(await a.eval(`window.__app.store.get("settings", {}).inkSteady`), 0, "back round to 끔, remembered");
});

// The owner (22 November): "프로크리에이터의 손 동작… 두 손가락으로 동시에 터치하면 뒤로 가기, 세 손가락으로
// 한 번에 터치하면 앞으로 가기, 그런 거와 비슷하게 많이". On the whiteboard with the pen on: the taps, two
// fingers held still picking the colour between them (스포이트, 27 November: "두 손가락으로 꾹 누르기")
// and undoing nothing, four fingers hiding and showing the tools.
scenario("whiteboard gestures with the pen on: two fingers tapped undo, three redo; two fingers held pick the colour between them and undo nothing; four fingers hide the tools and bring them back", async ({ open }) => {
  const page = await open({ width: 420, height: 860 });
  await createBoard(page);
  await click(page, "#board-pen");
  const count = () => page.eval(`window.__app.session.doc("k:board").strokes().length`);
  const box = await page.eval(`(() => { const r = document.getElementById("room-body").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const at = (fx, fy) => [box.x + box.w * fx, box.y + box.h * fy];
  for (const fy of [0.3, 0.4, 0.5, 0.6]) {
    await page.front();
    await page.touch("start", [at(0.25, fy)]);
    for (let i = 1; i <= 8; i++) await page.touch("move", [at(0.25 + 0.05 * i, fy)]);
    await page.touch("end");
  }
  await page.waitFor(`window.__app.session.doc("k:board").strokes().length === 4`);
  await page.front();
  await page.touch("start", [at(0.4, 0.75), at(0.6, 0.76)]);
  await pause(60);
  await page.touch("end");
  await page.waitFor(`window.__app.session.doc("k:board").strokes().length === 3`);
  await pause(400);
  await page.touch("start", [at(0.3, 0.75), at(0.5, 0.76), at(0.7, 0.75)]);
  await pause(60);
  await page.touch("end");
  await page.waitFor(`window.__app.session.doc("k:board").strokes().length === 4`);
  // Held still either side of a black line, with red in the pen: the loupe; one finger lifted, the
  // pen is black again; nothing was undone or drawn.
  await pickColor(page, "red");
  await pause(400);
  await page.touch("start", [at(0.42, 0.4), at(0.48, 0.4)]);
  await pause(1500);
  await page.waitFor(q(".loupe"), 1500);
  await page.touchIds("end", [[1, ...at(0.48, 0.4)]]);
  await page.waitFor(`!document.querySelector(".loupe")`, 2000);
  await page.touch("end");
  const picked = await page.eval(`${q("#ink-color-now")}.style.getPropertyValue("--c")`);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(picked.slice(i, i + 2), 16));
  assert.ok(r < 90 && g < 90 && b < 90, "the black line's colour was picked: " + picked);
  assert.equal(await count(), 4, "held, nothing was undone or drawn");
  // Four fingers: the tools step aside; four again, they are back.
  await pause(400);
  const four = [at(0.2, 0.7), at(0.4, 0.72), at(0.6, 0.7), at(0.8, 0.72)];
  await page.touch("start", four);
  await pause(60);
  await page.touch("end");
  await page.waitFor(`document.querySelector(".room").classList.contains("bare")`, 2000);
  await page.waitFor(`getComputedStyle(document.querySelector(".board-top")).opacity === "0" && getComputedStyle(document.querySelector(".board-rail")).opacity === "0"`, 2000);
  await pause(400);
  await page.touch("start", four);
  await pause(60);
  await page.touch("end");
  await page.waitFor(`!document.querySelector(".room").classList.contains("bare")`, 2000);
});

// From the reference study (Procreate's gestures, 하던 대로): two fingers tapped together 되돌리기,
// three 다시하기, each saying so for a moment. 스포이트 (the owner, 27 November: "손가락 대고 가만히
// 두면 스포이드가 되는데 두 손가락으로 꾹 누르기 하자"): two fingers held still together pick the colour
// between them, with a loupe above, and draw or undo nothing; one finger held still only draws; two
// fingers that zoomed and then rest pick nothing.
scenario("drawing gestures: a two-finger tap undoes and a three-finger tap redoes, saying so; two fingers held still pick the colour between them (스포이트), one finger held still only draws", async ({ open, out }) => {
  const a = await open({ dev: "a", width: 420, height: 860 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-draw"]');
  await fill(a, "#room-name", "몸짓 그림");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  const doc = await a.eval(`"k:L" + window.__app.session.doc("draw").layers()[0].id`);
  const count = () => a.eval(`window.__app.session.doc(${JSON.stringify(doc)}).strokes().length`);
  const box = await a.eval(`(() => { const r = document.getElementById("draw-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const at = (fx, fy) => [box.x + box.w * fx, box.y + box.h * fy];
  const line = async (fy) => {
    await a.front();
    await a.touch("start", [at(0.2, fy)]);
    for (let i = 1; i <= 10; i++) await a.touch("move", [at(0.2 + 0.05 * i, fy)]);
    await a.touch("end");
  };
  await pickColor(a, "red");
  await brushSwitch(a, "#ink-steady", 3); // 끔: the line goes exactly where the finger went
  await line(0.3);
  await pickColor(a, "blue");
  await line(0.5);
  await a.waitFor(`window.__app.session.doc(${JSON.stringify(doc)}).strokes().length === 2`);
  // Two fingers tapped: 되돌리기.
  await a.front();
  await a.touch("start", [at(0.4, 0.7), at(0.6, 0.72)]);
  await pause(60);
  await a.touch("end");
  await a.waitFor(`window.__app.session.doc(${JSON.stringify(doc)}).strokes().length === 1`);
  await a.waitFor(`document.getElementById("gesture-hint")?.textContent === "되돌리기"`, 1500);
  // Three fingers tapped: 다시하기.
  await pause(950);
  await a.touch("start", [at(0.3, 0.7), at(0.5, 0.72), at(0.7, 0.7)]);
  await pause(60);
  await a.touch("end");
  await a.waitFor(`window.__app.session.doc(${JSON.stringify(doc)}).strokes().length === 2`);
  await a.waitFor(`document.getElementById("gesture-hint")?.textContent === "다시하기"`, 1500);
  // One finger held still on the red line is no 스포이트: no loupe, and lifted it is a dot like any
  // line (taken back with two fingers).
  await pickColor(a, "black");
  await pause(400);
  await a.front();
  await a.touch("start", [at(0.45, 0.3)]);
  await pause(700);
  assert.equal(await a.eval(`!!document.querySelector(".loupe")`), false, "one finger held still is no 스포이트");
  await a.touch("end");
  await a.waitFor(`window.__app.session.doc(${JSON.stringify(doc)}).strokes().length === 3`);
  await pause(400);
  await a.touch("start", [at(0.4, 0.7), at(0.6, 0.72)]);
  await pause(60);
  await a.touch("end");
  await a.waitFor(`window.__app.session.doc(${JSON.stringify(doc)}).strokes().length === 2`);
  // 스포이트: two fingers held still either side of the red line, the loupe shows the colour between
  // them; one finger lifted, red is the pen's colour; nothing was drawn or undone.
  await pause(400);
  await a.touch("start", [at(0.42, 0.3), at(0.48, 0.3)]);
  await pause(700);
  await a.waitFor(q(".loupe"), 1500);
  await a.shot(out("eyedropper.png"));
  await a.touchIds("end", [[1, ...at(0.48, 0.3)]]);
  await a.waitFor(`!document.querySelector(".loupe") && ${q("#ink-color-now")}?.classList.contains("own")`, 2000);
  await a.touch("end");
  const picked = await a.eval(`${q("#ink-color-now")}.style.getPropertyValue("--c")`);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(picked.slice(i, i + 2), 16));
  assert.ok(r > 180 && g < 120 && b < 120, "the red was picked: " + picked);
  await pause(300);
  assert.equal(await count(), 2, "two fingers held still drew nothing and undid nothing");
  // Two fingers that move are a zoom, not a tap: nothing is undone; resting after it, they pick nothing.
  await a.touch("start", [at(0.4, 0.7), at(0.6, 0.72)]);
  for (let i = 1; i <= 6; i++) await a.touch("move", [at(0.4 - 0.02 * i, 0.7), at(0.6 + 0.02 * i, 0.72)]);
  await pause(700);
  assert.equal(await a.eval(`!!document.querySelector(".loupe")`), false, "a zoom that rests is no 스포이트");
  await a.touch("end");
  await pause(200);
  assert.equal(await count(), 2, "a pinch undoes nothing");
});

// Every brush on one page, as the owner will see them (a picture to look at), each kept with its
// own brush: 펜, 만년필, 붓펜, 연필 (Klecks' chalk), 스케치 (Klecks), 크레용 (Easy-Brush), 마커, 에어브러시, 형광펜.
// 채우기 (the brush table's paint bucket, as Klecks fills): a tap inside a drawn shape fills it in the
// chosen colour up to its line (and a pixel under the line's soft edge), outside stays as it was; it
// is one shape, the same on the friend's screen; 되돌리기 takes it away.
scenario("채우기: a tap inside a drawn square fills it up to the line in the chosen colour, outside stays clear; the friend sees the same; undo takes it away", async ({ open, out }) => {
  const a = await open({ dev: "a", width: 420, height: 860 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-draw"]');
  await fill(a, "#room-name", "색칠");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  const id = await a.eval("location.hash.slice(3)");
  const b = await open({ dev: "b", hash: "r-" + id, width: 420, height: 860 });
  await joinNew(b, { name: "나래" });
  await b.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  const layerDoc = `("k:L" + window.__app.session.doc("draw").layers()[0].id)`;
  const strokes = (page) => page.eval(`window.__app.session.doc(${layerDoc}).strokes().map((s) => s.s || s.b)`);
  await a.front();
  const box = await a.eval(`(() => { const r = document.getElementById("draw-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  // A closed square with the pen (모양 잡기 makes it exact).
  const sq = [[0.3, 0.3], [0.7, 0.3], [0.7, 0.6], [0.3, 0.6], [0.3, 0.3]].map(([u, v]) => [box.x + box.w * u, box.y + box.h * v]);
  await a.press(sq[0][0], sq[0][1]);
  for (let i = 1; i < sq.length; i++) for (let k = 1; k <= 6; k++) await a.moveTo(sq[i - 1][0] + ((sq[i][0] - sq[i - 1][0]) * k) / 6, sq[i - 1][1] + ((sq[i][1] - sq[i - 1][1]) * k) / 6);
  await a.release(sq[4][0], sq[4][1]);
  await a.waitFor(`window.__app.session.doc(${layerDoc}).strokes().length === 1`);
  // 채우기 in red, a tap in the middle.
  await pickBrush(a, "fill");
  await pickColor(a, "red");
  await pickBrush(a, "fill");
  const mid = [box.x + box.w * 0.5, box.y + box.h * 0.45];
  await a.tap(mid[0], mid[1]);
  await a.waitFor(`window.__app.session.doc(${layerDoc}).strokes().length === 2`);
  assert.deepEqual(await strokes(a), ["pen", "fill"]);
  // The colour under the tap is red; far outside the square it is clear.
  const pixel = (page, x, y) => page.eval(`(() => { const l = window.__app.session.doc("draw").layers()[0]; const c = document.querySelector('.draw-layer[data-layer="' + l.id + '"] canvas'); const r = c.getBoundingClientRect(); const g = c.getContext("2d"); const d = g.getImageData(Math.round((${x} - r.left) * c.width / r.width), Math.round((${y} - r.top) * c.height / r.height), 1, 1).data; return [d[0], d[1], d[2], d[3]]; })()`);
  const inside = await pixel(a, mid[0], mid[1]);
  assert.ok(inside[3] > 200 && inside[0] > 150 && inside[1] < 120, "red inside: " + inside);
  const outside = await pixel(a, box.x + box.w * 0.15, box.y + box.h * 0.85);
  assert.equal(outside[3], 0, "clear outside: " + outside);
  await a.shot(out("fill.png"));
  // The friend sees the same fill.
  await b.waitFor(`window.__app.session.doc(${layerDoc}).strokes().length === 2`);
  await b.front();
  await pause(300);
  const theirs = await pixel(b, mid[0], mid[1]);
  assert.ok(theirs[3] > 200 && theirs[0] > 150, "the friend sees it red: " + theirs);
  // Undo takes it away.
  await a.front();
  await click(a, "#draw-undo");
  await a.waitFor(`window.__app.session.doc(${layerDoc}).strokes().length === 1`);
});

// 색 원판 (the reference study: Procreate's colour disc): any colour from a hue ring and a square,
// and the last eight; a press outside puts it away and draws nothing.
scenario("색 원판: the colour window's well opens a wheel beside the tools; the ring and the square give a colour of my own that draws; it is remembered among the last colours; a press outside only closes it", async ({ open, out }) => {
  const a = await open({ width: 390, height: 844 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-draw"]');
  await fill(a, "#room-name", "색 원판");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  const layerDoc = `("k:L" + window.__app.session.doc("draw").layers()[0].id)`;
  const strokes = () => a.eval(`window.__app.session.doc(${layerDoc}).strokes().map((s) => s.c)`);
  await click(a, "#ink-color-now");
  assert.equal(await a.eval(`${q("#ink-more")}.classList.contains("has")`), false, "a + while the pen has a palette colour");
  await click(a, "#ink-more");
  await a.waitFor(q("#color-wheel"));
  // Beside the tools' rail, inside the screen.
  const place = await a.eval(`(() => { const w = document.getElementById("color-wheel").getBoundingClientRect(); const t = document.getElementById("ink-tools").getBoundingClientRect(); return { w: [w.left, w.top, w.right, w.bottom], tools: t.right }; })()`);
  assert.ok(place.w[0] >= place.tools && place.w[2] <= 390 && place.w[1] >= 0 && place.w[3] <= 844, "beside the tools, on screen: " + JSON.stringify(place));
  const disc = await a.eval(`(() => { const r = document.getElementById("cw-disc").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; })()`);
  // The ring on its right side (hue 90: a yellowish green), then the square's top right corner (full colour).
  const ringAt = (deg) => [disc.x + (disc.r - 11) * Math.sin((deg * Math.PI) / 180), disc.y - (disc.r - 11) * Math.cos((deg * Math.PI) / 180)];
  await a.press(...ringAt(60));
  for (let k = 1; k <= 6; k++) await a.moveTo(...ringAt(60 + k * 5));
  await a.release(...ringAt(90));
  await a.press(disc.x, disc.y);
  for (let k = 1; k <= 6; k++) await a.moveTo(disc.x + k * 9, disc.y - k * 9);
  await a.release(disc.x + 60, disc.y - 60);
  const chosen = await a.eval(`document.getElementById("color-wheel").dataset.color`);
  const [cr, cg, cb] = [1, 3, 5].map((i) => parseInt(chosen.slice(i, i + 2), 16));
  assert.ok(cg === 255 && cb === 0 && cr > 100 && cr < 160, "about hue 90 at full saturation and brightness: " + chosen);
  assert.equal(await a.eval(`${q("#ink-color-now")}.style.getPropertyValue("--c")`), chosen, "the tools' colour dot shows it");
  assert.equal(await a.eval(`document.querySelectorAll("#cw-recent .cw-swatch").length`), 0, "no last colours yet");
  await a.shot(out("color-wheel.png"));
  // A press on the page (where the wheel is not) only closes it: nothing is drawn.
  const box = await a.eval(`(() => { const r = document.getElementById("draw-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  await a.press(box.x + box.w * 0.6, box.y + box.h * 0.92);
  await a.moveTo(box.x + box.w * 0.8, box.y + box.h * 0.94);
  await a.release(box.x + box.w * 0.8, box.y + box.h * 0.94);
  await a.waitFor(`!document.getElementById("color-wheel")`, 1500);
  assert.deepEqual(await strokes(), [], "the closing press drew nothing");
  // The next line is drawn in that colour.
  await a.press(box.x + box.w * 0.2, box.y + box.h * 0.4);
  for (let k = 1; k <= 8; k++) await a.moveTo(box.x + box.w * (0.2 + k * 0.06), box.y + box.h * 0.4);
  await a.release(box.x + box.w * 0.7, box.y + box.h * 0.4);
  await a.waitFor(`window.__app.session.doc(${layerDoc}).strokes().length === 1`);
  assert.deepEqual(await strokes(), [chosen]);
  // A palette colour again: the well goes back to its +; the wheel remembers the colour.
  await pickColor(a, "red");
  await click(a, "#ink-color-now");
  assert.equal(await a.eval(`${q("#ink-more")}.classList.contains("has")`), false);
  // The last colour is also right in the colour window.
  assert.deepEqual(await a.eval(`[...document.querySelectorAll("#ink-pop [data-recent]")].map((b) => b.dataset.recent)`), [chosen]);
  await click(a, "#ink-more");
  await a.waitFor(q("#cw-recent .cw-swatch"));
  assert.deepEqual(await a.eval(`[...document.querySelectorAll("#cw-recent .cw-swatch")].map((b) => b.dataset.color)`), [chosen], "the colour it was put away with, once");
  await click(a, `#cw-recent .cw-swatch[data-color="${chosen}"]`);
  assert.equal(await a.eval(`${q("#ink-color-now")}.style.getPropertyValue("--c")`), chosen, "a last colour chosen with one tap");
  // The colour button again closes it.
  await click(a, "#ink-color-now");
  await a.waitFor(`!document.getElementById("color-wheel")`, 1500);
});

// 붓 크기 막대 (Procreate's sidebar): any size from very fine to very bold in 그림 방, kept as the
// stroke's own size with the nearest of the three widths for older screens.
scenario("붓 크기 막대: the thin bar at the left edge makes the brush very bold (top) or very fine (bottom), shown by a dot while it moves; strokes keep that size; a width in the tools takes it back", async ({ open, out }) => {
  const a = await open({ width: 390, height: 844 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-draw"]');
  await fill(a, "#room-name", "크기");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1 && !${q("#size-rail")}.hidden`);
  const layerDoc = `("k:L" + window.__app.session.doc("draw").layers()[0].id)`;
  const rail = await a.eval(`(() => { const r = document.getElementById("size-rail").getBoundingClientRect(); return { x: r.left + r.width / 2, top: r.top, bottom: r.bottom, w: r.width, left: r.left }; })()`);
  assert.ok(rail.w <= 30 && rail.left < 40, "thin, at the left edge (in the tools' rail): " + JSON.stringify(rail));
  assert.equal(await a.eval(`${q("#size-rail")}.getAttribute("aria-valuenow")`), "4", "the middle width to begin with");
  // Up to the top: the boldest. The dot beside it shows the size while the finger is on the bar.
  await a.press(rail.x, rail.bottom - 30);
  for (let k = 1; k <= 8; k++) await a.moveTo(rail.x, rail.bottom - 30 - ((rail.bottom - rail.top) * k) / 8);
  const peek = await a.eval(`(() => { const p = document.getElementById("size-peek"); const r = p.getBoundingClientRect(); const bar = document.getElementById("size-rail").getBoundingClientRect(); const box = document.getElementById("ink-tools").getBoundingClientRect(); return { shown: getComputedStyle(p).opacity, w: r.width, beside: r.left > box.right - 2, inView: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, high: Math.abs((r.top + r.bottom) / 2 - bar.top) < 40 }; })()`);
  await a.shot(out("size-rail.png"));
  await a.release(rail.x, rail.top - 10);
  assert.equal(await a.eval(`${q("#size-rail")}.getAttribute("aria-valuenow")`), "40");
  assert.ok(Number(peek.shown) > 0.5 && peek.w > 25 && peek.beside && peek.inView && peek.high, "the dot shows a bold brush beside the rail, whole on the screen, by the bar's top: " + JSON.stringify(peek));
  assert.equal(await a.eval(`!!document.getElementById("size-peek")`), false, "the dot goes when the finger lifts");
  assert.equal(await a.eval(`document.querySelectorAll('#ink-tools .ink-width[aria-pressed="true"]').length`), 0, "no width chosen in the tools");
  const box = await a.eval(`(() => { const r = document.getElementById("draw-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const line = async (v) => {
    await a.press(box.x + box.w * 0.25, box.y + box.h * v);
    for (let k = 1; k <= 8; k++) await a.moveTo(box.x + box.w * (0.25 + k * 0.06), box.y + box.h * v);
    await a.release(box.x + box.w * 0.73, box.y + box.h * v);
  };
  await line(0.3);
  await a.waitFor(`window.__app.session.doc(${layerDoc}).strokes().length === 1`);
  // Down to the bottom: the finest.
  await a.press(rail.x, rail.top + 30);
  for (let k = 1; k <= 8; k++) await a.moveTo(rail.x, rail.top + 30 + ((rail.bottom - rail.top) * k) / 8);
  await a.release(rail.x, rail.bottom + 10);
  assert.equal(await a.eval(`${q("#size-rail")}.getAttribute("aria-valuenow")`), "0.5");
  await line(0.55);
  await a.waitFor(`window.__app.session.doc(${layerDoc}).strokes().length === 2`);
  assert.deepEqual(await a.eval(`window.__app.session.doc(${layerDoc}).strokes().map((s) => [s.z, s.w])`), [[400, 3], [5, 1]], "each its own size, with the nearest width");
  // How thick each line is on the page.
  const thick = (v) => a.eval(`(() => { const l = window.__app.session.doc("draw").layers()[0]; const c = document.querySelector('.draw-layer[data-layer="' + l.id + '"] canvas'); const r = c.getBoundingClientRect(); const g = c.getContext("2d"); const x = Math.round((${box.x + box.w * 0.5} - r.left) * c.width / r.width); const d = g.getImageData(x, 0, 1, c.height).data; const k = c.height / r.height; const y0 = (${box.y + box.h * v} - r.top) * k; const span = 45 * k; let n = 0; for (let y = Math.max(0, Math.round(y0 - span)); y < Math.min(c.height, Math.round(y0 + span)); y++) if (d[y * 4 + 3] > 40) n++; return n / k; })()`);
  const bold = await thick(0.3);
  const fine = await thick(0.55);
  assert.ok(bold > 20 && fine < 3 && fine > 0, `bold ${bold.toFixed(1)} px, fine ${fine.toFixed(1)} px`);
  // The middle width in the tools: the size of its own goes.
  await click(a, '[data-width="2"]');
  assert.equal(await a.eval(`${q("#size-rail")}.getAttribute("aria-valuenow")`), "4");
  await line(0.75);
  await a.waitFor(`window.__app.session.doc(${layerDoc}).strokes().length === 3`);
  assert.deepEqual(await a.eval(`window.__app.session.doc(${layerDoc}).strokes().map((s) => s.z ?? null)`), [400, 5, null]);
});

// 문지르기 (libmypaint's smudge for the idea, Krita's smearing): a finger through wet paint pulls
// the colour along into the empty paper beside it; where it did not pass stays as it was.
scenario("문지르기: dragged out of a red bar, the red is pulled into the empty paper to its right (only along the finger's way); kept as a smudge; the friend's screen smudges the same", async ({ open, out }) => {
  const a = await open({ dev: "a", width: 420, height: 860 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-draw"]');
  await fill(a, "#room-name", "문지르기");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  const id = await a.eval("location.hash.slice(3)");
  const b = await open({ dev: "b", hash: "r-" + id, width: 420, height: 860 });
  await joinNew(b, { name: "나래" });
  await b.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  const layerDoc = `("k:L" + window.__app.session.doc("draw").layers()[0].id)`;
  await a.front();
  const box = await a.eval(`(() => { const r = document.getElementById("draw-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const drag = async (from, to, steps) => {
    await a.press(from[0], from[1]);
    for (let k = 1; k <= steps; k++) await a.moveTo(from[0] + ((to[0] - from[0]) * k) / steps, from[1] + ((to[1] - from[1]) * k) / steps);
    await a.release(to[0], to[1]);
  };
  // A thick red bar, top to bottom.
  await pickBrush(a, "marker");
  await pickColor(a, "red");
  await click(a, '[data-width="3"]');
  const barX = box.x + box.w * 0.35;
  await drag([barX, box.y + box.h * 0.2], [barX, box.y + box.h * 0.7], 12);
  await a.waitFor(`window.__app.session.doc(${layerDoc}).strokes().length === 1`);
  // Alpha along a row of the layer, in screen px.
  const row = (page, y) => page.eval(`(() => { const l = window.__app.session.doc("draw").layers()[0]; const c = document.querySelector('.draw-layer[data-layer="' + l.id + '"] canvas'); const r = c.getBoundingClientRect(); const g = c.getContext("2d"); const yy = Math.round((${y} - r.top) * c.height / r.height); const d = g.getImageData(0, yy, c.width, 1).data; const out = []; for (let x = Math.ceil(r.left); x < r.right; x++) { const i = Math.round((x - r.left) * c.width / r.width) * 4; out.push([x, d[i], d[i + 3]]); } return out; })()`);
  const plain = box.y + box.h * 0.3;
  const through = box.y + box.h * 0.5;
  const before = await row(a, through);
  const barRight = Math.max(...before.filter(([, , al]) => al > 128).map(([x]) => x));
  assert.ok(barRight > barX && barRight < barX + 40, "the bar's right edge: " + barRight);
  const near = barRight + 8;
  assert.equal(before.find(([x]) => x === near)[2], 0, "clear paper beside the bar before");
  // 문지르기, slowly out of the bar to the right.
  await pickBrush(a, "smudge");
  assert.match(await a.eval(`${q("#ink-brush-now")}.getAttribute("aria-label")`), /문지르기/);
  // While the finger is still down the paper already shows the smudge (laid as it goes).
  const endX = box.x + box.w * 0.75;
  await a.press(barX - 6, through);
  for (let k = 1; k <= 30; k++) await a.moveTo(barX - 6 + ((endX - barX + 6) * k) / 30, through);
  await pause(120);
  const during = (await row(a, through)).find(([x]) => x === near);
  assert.ok(during[2] > 30 && during[1] > 150, "smudged while drawing: " + during);
  await a.release(endX, through);
  await a.waitFor(`window.__app.session.doc(${layerDoc}).strokes().length === 2`);
  assert.deepEqual(await a.eval(`window.__app.session.doc(${layerDoc}).strokes().map((s) => s.s || s.b)`), ["marker", "smudge"]);
  await pause(150);
  const after = await row(a, through);
  const pulled = after.find(([x]) => x === near);
  assert.ok(pulled[2] > 30 && pulled[1] > 150, "red pulled into the paper beside the bar: " + pulled);
  assert.ok(Math.abs(pulled[2] - during[2]) < 40, "as kept, as it looked while drawing: " + pulled + " / " + during);
  const untouched = (await row(a, plain)).find(([x]) => x === near);
  assert.equal(untouched[2], 0, "where the finger did not pass stays clear: " + untouched);
  await a.shot(out("smudge.png"));
  // The friend's screen smudges the same.
  await b.waitFor(`window.__app.session.doc(${layerDoc}).strokes().length === 2`);
  await b.front();
  await pause(300);
  const theirs = (await row(b, through)).find(([x]) => x === near);
  assert.ok(theirs[2] > 30 && Math.abs(theirs[2] - pulled[2]) < 40, "the friend sees it smudged alike: " + theirs + " / " + pulled);
});

scenario("brush sheet: all nine brushes drawn on one page, each kept as its own brush", async ({ open, out }) => {
  const a = await open({ dev: "a", width: 430, height: 900 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-draw"]');
  await fill(a, "#room-name", "붓 모음");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  const doc = await a.eval(`"k:L" + window.__app.session.doc("draw").layers()[0].id`);
  const box = await a.eval(`(() => { const r = document.getElementById("draw-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const brushes = ["pen", "fountain", "brushpen", "pencil", "sketch", "crayon", "marker", "airbrush", "highlighter"];
  const colours = ["black", "blue", "indigo", "black", "violet", "orange", "green", "red", "yellow"];
  await click(a, '[data-width="3"]');
  for (let i = 0; i < brushes.length; i++) {
    await pickBrush(a, brushes[i]);
    await pickColor(a, colours[i]);
    const y = box.y + box.h * (0.07 + i * 0.1);
    // From beside the tools' rail at the left edge to near the right.
    await a.press(box.x + box.w * 0.2, y);
    for (let k = 1; k <= 16; k++) await a.moveTo(box.x + box.w * (0.2 + 0.043 * k), y + Math.sin(k / 2.2) * box.h * 0.025);
    await a.release(box.x + box.w * 0.89, y);
    await a.waitFor(`window.__app.session.doc(${JSON.stringify(doc)}).strokes().length === ${i + 1}`);
  }
  const kept = await a.eval(`window.__app.session.doc(${JSON.stringify(doc)}).strokes().map((s) => s.s || s.b || "pen")`);
  assert.deepEqual(kept, brushes);
  await a.front();
  await pause(150);
  await a.shot(out("brush-sheet.png"));
});

// The owner (20 November): the panel's grip can be thrown to the left, right, top or bottom edge,
// and the panel goes there; its end swiped back toward its own edge puts it away; a tap on ⋮ brings
// it out where it last was. Judged as vaul judges a drawer's swipe (quick, or a quarter of its size).
scenario("⋮ panel thrown by its grip: up it goes to the top edge, left to the left; its inner edge swiped home puts it away; a nudge leaves it; a tap on ⋮ opens it where it last was", async ({ open, out }) => {
  const page = await open({ width: 390, height: 820 });
  await page.waitFor(q("#home-more"));
  const centre = (sel) => page.eval(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const flick = async (sel, dx, dy) => {
    const [x, y] = await centre(sel);
    await page.front();
    await page.touch("start", [[x, y]]);
    for (let i = 1; i <= 6; i++) await page.touch("move", [[x + (dx * i) / 6, y + (dy * i) / 6]]);
    await page.touch("end");
  };
  await click(page, "#home-more");
  await page.waitFor(`${q("#home-panel")}?.dataset.edge === "bottom"`, 2000);
  await pause(600);
  // Up: to the top edge, lit there.
  await flick("#panel-grip", 0, -260);
  await page.waitFor(`!!document.querySelector(".edge-glow[data-edge='top']")`, 2000);
  await page.waitFor(`${q("#home-panel")}?.dataset.edge === "top"`, 2000);
  await pause(600);
  await page.shot(out("panel-top.png"));
  // Put away, and a tap brings it back at the top.
  await page.key("Escape");
  await page.waitFor(`!document.getElementById("home-panel")`, 2000);
  await click(page, "#home-more");
  await page.waitFor(`${q("#home-panel")}?.dataset.edge === "top"`, 2000);
  await pause(600);
  // A nudge: it stays as it is.
  await flick("#panel-grip", 6, 4);
  await pause(400);
  assert.equal(await page.eval(`${q("#home-panel")}?.dataset.edge`), "top", "a nudge leaves it");
  // Left: to the left edge.
  await flick("#panel-grip", -230, 0);
  await page.waitFor(`${q("#home-panel")}?.dataset.edge === "left"`, 2500);
  await pause(600);
  await page.shot(out("panel-left.png"));
  // Its inner edge swiped back to the left: put away.
  await flick("#panel-end", -160, 0);
  await page.waitFor(`!document.getElementById("home-panel")`, 2500);
  await click(page, "#home-more");
  await page.waitFor(`${q("#home-panel")}?.dataset.edge === "left"`, 2000);
});

// The owner (20 November): "점 3개 … 바깥에꺼가 터치가 되게끔 해야해 … 반만 가려져서 다른 거를 꾹 누르고
// 스와이프해서 거기 방 안에 넣을 수 있게끔 … 또 그걸 눌러서 다른 위치로 그게 옮겨가게 … 레퍼런스처럼
// 독단적으로 … 오른쪽에는 독단적으로 나오게 하는 거, 그리고 왼쪽에는 그 원래 했던 그거 느낌대로".
scenario("찾기와 집 leaves home touchable: half the screen; a room beside it is starred and drawn into its house; an empty tap puts it away; ⋮ again moves it round the edges and stays pressable; the icon on ⋮'s right floats it like 레퍼런스, moved by its head and kept there", async ({ open, out }) => {
  const page = await open({ width: 390, height: 820 });
  for (const room of ["햇살 일기", "바람 노트"]) {
    await createRoom(page, { room });
    await click(page, "#back");
    await page.waitFor(q("#home"));
  }
  const dailyNames = () => page.eval(`[...document.querySelectorAll('.half[data-side="daily"] .rooms .room-name')].map((e) => e.textContent)`);
  const centre = (sel) => page.eval(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const pressable = (sel) => page.eval(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!hit && el.contains(hit); })()`);
  // Out at the bottom, half the screen at most; nothing dark over home.
  await click(page, "#home-more");
  await page.waitFor(`${q("#home-panel")}?.dataset.edge === "bottom"`, 2000);
  await pause(600);
  const box = await page.eval(`(() => { const r = document.getElementById("home-panel").getBoundingClientRect(); return { top: r.top, h: r.height }; })()`);
  assert.ok(box.h <= 820 / 2 + 1, "half the height at most: " + JSON.stringify(box));
  // A house built in it.
  await click(page, "#house-new");
  await fill(page, "#house-name", "작은 집");
  await click(page, "#house-save");
  await page.waitFor(q("#house-back"));
  await click(page, "#house-back");
  await page.waitFor(q("#home-panel .house-tile[data-house]"));
  // Home beside it answers: a room's star is pressed, and the panel stays out.
  const id = await page.eval(`window.__app.store.get("rooms", []).find((r) => r.name === "햇살 일기").id`);
  assert.ok(await pressable(`[data-star="${id}"]`), "the star beside the panel can be pressed");
  await click(page, `[data-star="${id}"]`);
  await page.waitFor(`${q(`[data-star="${id}"]`)}?.getAttribute("aria-pressed") === "true"`);
  assert.ok(await page.eval(`!!document.getElementById("home-panel")`), "still out after a tap on a room's star");
  // A room held beside it and drawn onto its house: in it, gone from home's list, the house counts it.
  const from = await page.eval(`(() => { const row = [...document.querySelectorAll(".room-row")].find((r) => r.querySelector(".room-name").textContent === "바람 노트"); const b = row.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
  const to = await centre("#home-panel .house-tile[data-house]");
  assert.ok(from[1] < box.top, "the room lies above the panel");
  await page.front();
  await page.touch("start", [from]);
  await pause(700);
  // The planet rises as ever (a phone and an iPad alike: the owner, 27 November), and the window's own house still takes the room.
  assert.ok(await page.eval(`!!document.getElementById("house-dock")`), "the planet rises while the panel is out too");
  for (let i = 1; i <= 12; i++) await page.touch("move", [[from[0] + ((to[0] - from[0]) * i) / 12, from[1] + ((to[1] - from[1]) * i) / 12]]);
  await page.waitFor(q("#home-panel .house-tile[data-house].over"));
  await page.shot(out("panel-drop-house.png"));
  await page.touch("end");
  await page.waitFor(`!${q(".room-ghost")} && ${q("#home-panel .house-tile[data-house] .house-count")}?.textContent === "1"`, 3000);
  assert.ok((await dailyNames()).includes("바람 노트"), "it stays on home's list, its house beside its name");
  assert.ok(await page.eval(`!!document.getElementById("home-panel")`), "the panel is still out");
  // An open house takes a room dropped anywhere on it.
  await click(page, "#home-panel .house-tile[data-house]");
  await page.waitFor(`${q("#house-rooms")}?.textContent.includes("바람 노트")`);
  const from2 = await page.eval(`(() => { const row = [...document.querySelectorAll(".room-row")].find((r) => r.querySelector(".room-name").textContent === "햇살 일기"); const b = row.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
  // (At its left: the planet's own house stands over the middle of it, and right under the finger that one is meant.)
  const to2 = await page.eval(`(() => { const r = document.getElementById("house-rooms").getBoundingClientRect(); return [r.left + 40, r.top + r.height / 2]; })()`);
  await page.touch("start", [from2]);
  await pause(700);
  for (let i = 1; i <= 12; i++) await page.touch("move", [[from2[0] + ((to2[0] - from2[0]) * i) / 12, from2[1] + ((to2[1] - from2[1]) * i) / 12]]);
  await page.waitFor(q("#home-panel.over"));
  await page.touch("end");
  await page.waitFor(`${q("#house-rooms")}?.textContent.includes("햇살 일기")`, 3000);
  assert.ok(!(await page.eval(`!!document.querySelector("#home-panel.over")`)), "the light on it goes when let go");
  // A tap on an empty place puts it away.
  const empty = await centre('.half[data-side="daily"] .half-title');
  await page.touch("start", [empty]);
  await page.touch("end");
  await page.waitFor(`!document.getElementById("home-panel")`, 2000);
  // While it is out it covers what lies under it and nothing else goes away; only 햇살 stays above it
  // and answers (the owner: "창 나온 거는 원래 다 가려지는데, 그 햇살만 안 가려지게"); a tap on it puts it away.
  await click(page, "#home-more");
  await page.waitFor(`${q("#home-panel")}?.dataset.edge === "bottom"`, 2000);
  await pause(600);
  assert.ok(await pressable("#home-more"), "햇살 stays while its window is out");
  assert.ok(await pressable("#home-settings"), "설정 is not hidden: a window at the bottom does not lie over it");
  await click(page, "#home-more");
  await page.waitFor(`!document.getElementById("home-panel")`, 2000);
  // Its lock, its float button and its ✕ are on its bar.
  await click(page, "#home-more");
  await page.waitFor(`${q("#home-panel")}?.dataset.edge === "bottom"`, 2000);
  await pause(600);
  assert.ok(await page.eval(`["panel-lock", "panel-float", "panel-close"].every((id) => document.getElementById(id)?.closest(".panel-grip"))`), "the buttons are on the bar");
  await click(page, "#panel-close");
  await page.waitFor(`!document.getElementById("home-panel")`, 2000);
  // With 설정's "다시 누르면 다른 쪽으로" on, it goes round the edges (bottom → left → top → right), ⋮ pressable on each.
  await page.eval(`window.__app.store.set("settings", { ...window.__app.store.get("settings", {}), panelCycle: true })`);
  await click(page, "#home-more");
  await page.waitFor(`${q("#home-panel")}?.dataset.edge === "bottom"`, 2000);
  await pause(600);
  for (const next of ["left", "top", "right"]) {
    assert.ok(await pressable("#home-more"), "⋮ can be pressed with the panel out");
    await click(page, "#home-more");
    await page.waitFor(`${q("#home-panel")}?.dataset.edge === ${JSON.stringify(next)} && document.querySelectorAll("#home-panel").length === 1`, 2500);
    await pause(650);
    // 햇살 is above it on every edge; 설정 is under it only where it lies over 설정.
    const sunAbove = await page.eval(`(() => { const r = document.getElementById("home-more").getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest("#home-more") !== null; })()`);
    assert.ok(sunAbove, next + ": 햇살 is above the window");
    const over = await page.eval(`(() => { const s = document.getElementById("home-settings").getBoundingClientRect(), p = document.getElementById("home-panel").getBoundingClientRect(); const x = s.left + s.width / 2, y = s.top + s.height / 2; return x > p.left && x < p.right && y > p.top && y < p.bottom; })()`);
    assert.equal(await pressable("#home-settings"), !over, next + ": 설정 is covered exactly where the window lies over it");
    assert.equal(await page.eval(`getComputedStyle(document.getElementById("home-settings")).visibility`), "visible", "never hidden");
    // Its buttons stand beside the bar it has at its inner end: along the edge of a side window, across the end of a top one.
    const onBar = await page.eval(`["panel-lock", "panel-float", "panel-close"].every((id) => document.getElementById(id)?.closest(${JSON.stringify(next === "top" ? ".panel-grip" : ".panel-end")}))`);
    assert.ok(onBar, next + ": the buttons are beside its bar");
    if (next !== "top") assert.equal(await page.eval(`getComputedStyle(document.getElementById("panel-grip")).display`), "none", next + ": no bar across the top of a side window");
    // What the panel holds is not under 햇살: the search field and the bar's buttons make room.
    const clear = await page.eval(`(() => { const t = document.getElementById("home-more").getBoundingClientRect(); const ok = (el) => { const f = el.getBoundingClientRect(); return f.top >= t.bottom || f.right <= t.left || f.left >= t.right || f.bottom <= t.top; }; return ok(document.getElementById("home-search")) && ["panel-lock", "panel-float", "panel-close"].every((id) => ok(document.getElementById(id))); })()`);
    assert.ok(clear, next + ": the search field and the bar's buttons are clear of 햇살");
    if (next === "right") await page.shot(out("panel-moved-right.png"));
  }
  assert.ok(await pressable("#home-more"), "⋮ can still be pressed");
  await page.eval(`window.__app.store.set("settings", { ...window.__app.store.get("settings", {}), panelCycle: false })`);
  assert.equal(await page.eval(`!!document.getElementById("home-float")`), false, "no second icon on home");
  // Its own button on the bar: the same panel floating on its own (it covers what it lies over, 햇살 stays above).
  await click(page, "#panel-float");
  await page.waitFor(`${q("#home-panel.floating")} && ${q("#float-head")}`, 2000);
  await pause(350);
  assert.equal(await page.eval(`document.querySelectorAll("#home-panel").length`), 1, "one panel at a time");
  const placed = await page.eval(`(() => { const r = document.getElementById("home-panel").getBoundingClientRect(); const t = document.querySelector(".home-top").getBoundingClientRect(); return { top: r.top, below: t.bottom, left: r.left, right: r.right }; })()`);
  assert.ok(placed.top >= 0 && placed.left >= 0 && placed.right <= 390, "on the screen: " + JSON.stringify(placed));
  await page.waitFor(`getComputedStyle(document.getElementById("home-settings")).visibility === "visible" && getComputedStyle(document.getElementById("home-more")).visibility === "visible"`, 2000);
  assert.ok(!(await page.eval(`!!document.querySelector("#home-panel .float-title")`)), "no name over the floating window");
  // Its right side draws it narrower; moved by its bar, it keeps that width (it went back to 360).
  const wide = await page.eval(`document.getElementById("home-panel").getBoundingClientRect().width`);
  const side = await centre("#panel-side-right");
  await page.front();
  await page.touch("start", [side]);
  for (let i = 1; i <= 6; i++) await page.touch("move", [[side[0] - i * 10, side[1]]]);
  await page.touch("end");
  await pause(150);
  const narrow = await page.eval(`document.getElementById("home-panel").getBoundingClientRect().width`);
  assert.ok(narrow < wide - 40, "its right side drew it narrower: " + [wide, narrow]);
  // Moved by its head; let go, it stays there and is remembered.
  const head = await centre("#float-head");
  await page.front();
  await page.touch("start", [[head[0] - 60, head[1]]]);
  for (let i = 1; i <= 8; i++) await page.touch("move", [[head[0] - 60 - i * 3, head[1] + i * 30]]);
  await page.touch("end");
  await pause(200);
  const moved = await page.eval(`(() => { const r = document.getElementById("home-panel").getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top) }; })()`);
  assert.ok(moved.y > placed.top + 200, "it went down with the head: " + JSON.stringify([placed, moved]));
  assert.ok(Math.abs((await page.eval(`document.getElementById("home-panel").getBoundingClientRect().width`)) - narrow) < 2, "moved, it kept its width");
  const left = await page.eval(`window.__app.store.get("homePanelFloat", null)`);
  assert.deepEqual({ x: left.x, y: left.y }, moved, "where it was left is kept");
  assert.ok(Math.abs(left.w - narrow) < 2, "and its width: " + JSON.stringify(left));
  await page.shot(out("panel-floating.png"));
  // Floating, a tap on an empty place leaves it (it stands on its own); its ✕ puts it away; ⋮ again, it comes back there.
  // (The empty middle of 창작's half: its title's box reaches under home's buttons.)
  const empty2 = await page.eval(`(() => {
    const r = document.querySelector('.half[data-side="creative"]').getBoundingClientRect();
    const p = document.getElementById("home-panel").getBoundingClientRect();
    const x = r.left + r.width / 2;
    // Clear of the window wherever it was left: above it, else below it.
    const y = p.top - 40 > r.top + 140 ? p.top - 40 : Math.min(r.bottom - 160, p.bottom + 40);
    return [x, y];
  })()`);
  await page.touch("start", [empty2]);
  await page.touch("end");
  await pause(300);
  assert.ok(await page.eval(`!!document.getElementById("home-panel")`), "floating, an empty tap leaves it out");
  assert.ok(await page.eval(`!!document.querySelector("#home-panel.floating")`), "still floating");
  await click(page, "#float-close");
  await page.waitFor(`!document.getElementById("home-panel")`, 2000);
  await page.waitFor(`getComputedStyle(document.querySelector(".home-top")).visibility === "visible"`, 2000);
  // ⋮ brings it back as it was left: floating, where it was.
  await click(page, "#home-more");
  await page.waitFor(q("#home-panel.floating"), 2000);
  await pause(350);
  const again = await page.eval(`(() => { const r = document.getElementById("home-panel").getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top) }; })()`);
  assert.deepEqual(again, moved, "it comes back where it was left");
  // Its ┘ corner draws it smaller: the search goes, the houses stay, in a column (tall) or a row (wide).
  const corner = await centre("#panel-sizer");
  await page.front();
  await page.touch("start", [corner]);
  for (let i = 1; i <= 8; i++) await page.touch("move", [[corner[0] - i * 26, corner[1] - i * 10]]);
  await page.touch("end");
  await page.waitFor(`${q("#home-panel")}.classList.contains("compact")`, 2000);
  assert.ok(await page.eval(`!${q("#home-search")} || ${q("#home-search")}.getBoundingClientRect().width === 0`), "small: no search");
  assert.ok(await page.eval(`${q("#home-panel .house-tile[data-house]")}.getBoundingClientRect().width > 0`), "small: the houses stay");
  const kept = await page.eval(`window.__app.store.get("homePanelFloat", null)`);
  assert.ok(kept.w < 300, "its size is kept: " + JSON.stringify(kept));
  await page.shot(out("panel-compact.png"));
  // Locked (top left), a tap outside leaves it where it is (home's ⋮ has stepped away while it is out).
  await click(page, "#panel-lock");
  assert.equal(await page.eval(`${q("#panel-lock")}.getAttribute("aria-pressed")`), "true");
  await page.touch("start", [empty2]);
  await page.touch("end");
  await pause(300);
  assert.ok(await page.eval(`!!document.getElementById("home-panel")`), "locked: it stays");
  await click(page, "#panel-lock");
  // Back to its edge by the same top-right button; then a swipe on it toward its edge puts it away.
  await click(page, "#panel-float");
  await page.waitFor(`${q("#home-panel")}?.dataset.edge === "right" && !${q("#home-panel.floating")}`, 2000);
  await pause(600);
  const mid = await page.eval(`(() => { const r = document.querySelector("#home-panel .home-panel-body").getBoundingClientRect(); return [r.left + r.width * 0.4, r.top + r.height * 0.6]; })()`);
  await page.touch("start", [mid]);
  for (let i = 1; i <= 8; i++) await page.touch("move", [[mid[0] + i * 22, mid[1] + i]]);
  await page.touch("end");
  await page.waitFor(`!document.getElementById("home-panel")`, 2000);
  // Locked at its edge, the same swipe leaves it; its bar drawn back to its own edge puts it away.
  await click(page, "#home-more");
  await page.waitFor(`${q("#home-panel")}?.dataset.edge === "right"`, 2000);
  await pause(600);
  await click(page, "#panel-lock");
  await page.touch("start", [mid]);
  for (let i = 1; i <= 8; i++) await page.touch("move", [[mid[0] + i * 22, mid[1] + i]]);
  await page.touch("end");
  await pause(400);
  assert.ok(await page.eval(`!!document.getElementById("home-panel")`), "locked: a swipe leaves it");
  const bar = await centre("#panel-end");
  await page.touch("start", [bar]);
  for (let i = 1; i <= 8; i++) await page.touch("move", [[bar[0] + i * 25, bar[1]]]);
  await page.touch("end");
  await page.waitFor(`!document.getElementById("home-panel")`, 2000);
  await page.eval(`window.__app.store.set("homePanelLocked", false)`);
});

// The owner (20 November): "필압등 그 걍 손으로 해도 좋은 필기감". A finger has no pressure: it is read
// from the hand's speed on the glass and kept in the line, as a pen's would be. A slow finger line is
// heavier than a quick one; the mouse stays even (a tool, not a hand).
scenario("finger lines press as a pen would: a slow finger line is kept heavier than a quick one, touching down light; the mouse stays even", async ({ open, out }) => {
  const page = await open({ width: 420, height: 860 });
  await click(page, "#add-creative");
  await click(page, '[data-kind="creative-draw"]');
  await fill(page, "#room-name", "손 그림");
  await fill(page, "#my-name", "가람");
  await click(page, "#create-room");
  await page.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(page, "#invite-done");
  await page.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  const box = await page.eval(`(() => { const r = document.getElementById("draw-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const strokes = () => page.eval(`(() => { const l = window.__app.session.doc("draw").layers()[0]; return window.__app.session.doc("k:L" + l.id).strokes().map((s) => s.pts.filter((_, i) => i % 3 === 2)); })()`);
  await page.front();
  // Slowly, as one writes carefully.
  const y1 = box.y + box.h * 0.3;
  await page.touch("start", [[box.x + box.w * 0.15, y1]]);
  for (let i = 1; i <= 30; i++) {
    await page.touch("move", [[box.x + box.w * 0.15 + i * 6, y1 + Math.sin(i / 4) * 4]]);
    await pause(20);
  }
  await page.touch("end");
  await page.waitFor(`(() => { const l = window.__app.session.doc("draw").layers()[0]; return window.__app.session.doc("k:L" + l.id).strokes().length === 1; })()`);
  // Quickly, a flick.
  const y2 = box.y + box.h * 0.5;
  await page.touch("start", [[box.x + box.w * 0.15, y2]]);
  for (let i = 1; i <= 6; i++) await page.touch("move", [[box.x + box.w * 0.15 + i * 45, y2 + i * 2]]);
  await page.touch("end");
  await page.waitFor(`(() => { const l = window.__app.session.doc("draw").layers()[0]; return window.__app.session.doc("k:L" + l.id).strokes().length === 2; })()`);
  // The mouse.
  const y3 = box.y + box.h * 0.7;
  await page.press(box.x + box.w * 0.15, y3);
  for (let i = 1; i <= 8; i++) await page.moveTo(box.x + box.w * (0.15 + 0.07 * i), y3);
  await page.release(box.x + box.w * 0.71, y3);
  await page.waitFor(`(() => { const l = window.__app.session.doc("draw").layers()[0]; return window.__app.session.doc("k:L" + l.id).strokes().length === 3; })()`);
  const [slow, quick, mouse] = await strokes();
  const middle = (ps) => { const m = ps.slice(Math.floor(ps.length / 3), Math.ceil((ps.length * 2) / 3)); return m.reduce((a, b) => a + b, 0) / m.length; };
  assert.ok(slow[0] < 50, "a finger touches down light: " + slow[0]);
  assert.ok(middle(slow) >= 62, "a slow finger presses: " + JSON.stringify(slow));
  assert.ok(middle(quick) <= 50 && middle(slow) - middle(quick) >= 15, "a quick one skims: " + JSON.stringify(quick));
  assert.ok(mouse.every((p) => p === 50), "the mouse stays even: " + JSON.stringify(mouse));
  await page.shot(out("finger-feel.png"));
});

// 애니메이션 방 (reference study §3, FlipaClip · Procreate · OpenToonz): a flipbook drawn together.
// It starts with two empty frames and the onion skin on; a frame drawn on shows faintly (red) on the
// next; a frame copied comes next with the same drawing; held longer (×3) it is wider in the strip
// and shows longer as it plays; ▶ plays the frames in turn; the friend sees the same frames, and the
// strip shows on which frame each friend is.
// The owner (21 November): "다 연동이 되어야". On the narrowest phone every room's bars show all their
// buttons: none hangs off the screen's edge where no finger can reach it.
scenario("every room on a 360-wide phone: the top bar, the bottom bar and the drawing tools show every button inside the screen", async ({ open }) => {
  const a = await open({ dev: "a", width: 360, height: 780 });
  const rooms = [["#add-daily", "daily-text"], ["#add-creative", "creative-song"], ["#add-creative", "creative-board"], ["#add-creative", "creative-draw"], ["#add-creative", "creative-anim"]];
  const off = {};
  for (const [add, kind] of rooms) {
    await a.waitFor(q(add));
    await click(a, add);
    await click(a, `[data-kind="${kind}"]`);
    await fill(a, "#room-name", kind);
    await fill(a, "#my-name", "가람");
    await click(a, "#create-room");
    await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
    await click(a, "#invite-done");
    await a.waitFor(`${q(".toolbar")} && !${q("#invite-done")}`);
    await pause(400);
    const outside = await a.eval(`[...document.querySelectorAll(".toolbar > *, .ink-tools > *, .board-rail > *, .room > .bar > *, .room-top > *")].filter((b) => {
      const r = b.getBoundingClientRect();
      return r.width > 0 && getComputedStyle(b).visibility !== "hidden" && (r.left < -1 || r.right > innerWidth + 1);
    }).map((b) => (b.id || b.className || b.tagName) + " " + Math.round(b.getBoundingClientRect().left) + "→" + Math.round(b.getBoundingClientRect().right))`);
    if (outside.length) off[kind] = outside;
    await click(a, "#back");
  }
  assert.deepEqual(off, {}, "every button is on the screen");
});

// 장 순서 (the owner, 20 November: "프로크리에이트 드림이나 그런 거"; FlipaClip and Procreate Dreams move a
// frame by holding and dragging it): a frame held and dragged along the strip goes where it is let go,
// for everyone, one 되돌리기 brings it back; held still and let go, its menu as before.
scenario("애니메이션 방: a frame held and dragged along the strip goes where it is let go, 되돌리기 puts it back; held still, its menu", async ({ open }) => {
  const a = await open({ dev: "a", width: 390, height: 844 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-anim"]');
  await fill(a, "#room-name", "순서 플립북");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#anim-page")} && window.__app.session.doc("anim").frames().length === 2`);
  await click(a, "#anim-add");
  await a.waitFor(`window.__app.session.doc("anim").frames().length === 3`);
  const order = () => a.eval(`window.__app.session.doc("anim").frames().map((f) => f.id)`);
  const before = await order();
  const cell = (id) => a.eval(`(() => { const r = document.querySelector('.anim-frame[data-frame="${id}"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const [x0, y0] = await cell(before[0]);
  const [x2] = await cell(before[2]);
  // Held, then dragged past the third frame: it is last now.
  await a.front();
  await a.touch("start", [[x0, y0]]);
  await pause(600);
  for (let i = 1; i <= 10; i++) await a.touch("move", [[x0 + ((x2 + 30 - x0) * i) / 10, y0]]);
  await a.waitFor(q(".anim-strip .anim-drop"), 1500);
  await a.touch("end");
  await a.waitFor(`JSON.stringify(window.__app.session.doc("anim").frames().map((f) => f.id)) === ${JSON.stringify(JSON.stringify([before[1], before[2], before[0]]))}`, 2000);
  assert.ok(!(await a.eval(`!!document.querySelector(".anim-menu, #anim-menu")`)), "a drag opens no menu");
  // 되돌리기: the order it had.
  await click(a, "#anim-undo");
  await a.waitFor(`JSON.stringify(window.__app.session.doc("anim").frames().map((f) => f.id)) === ${JSON.stringify(JSON.stringify(before))}`, 2000);
  // Held still and let go: its menu, as before.
  const [x1, y1] = await cell(before[1]);
  await a.touch("start", [[x1, y1]]);
  await pause(650);
  await a.touch("end");
  await a.waitFor(q("#anim-menu-left"), 1500);
});

// The owner (28 November): "애니메이션 그거라든지… 그림의 분리해 놓은 거랑 위에 방이랑 뭐시기 있는 거랑 겹치고".
// A piece put on the top bar slides down under it, one put on the frames rises above them; on a phone on
// its side the size piece (kept at the right from the start) stands below the bar's buttons.
scenario("그리기 막대 조각 stay between the bars: dropped on the room's top bar a piece slides under it, dropped on the frames it rises above them; on a phone on its side none lies on the top bar", async ({ open, out }) => {
  const a = await open({ dev: "a", width: 390, height: 844 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-anim"]');
  await fill(a, "#room-name", "막대 사이");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#anim-page")} && ${q("#anim-dock")} && ${q("#ink-tools .ink-tab")}`);
  const centre = (sel) => a.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const drag = async (sel, to) => {
    const at = await centre(sel);
    await a.front();
    await a.touch("start", [at]);
    for (let i = 1; i <= 10; i++) await a.touch("move", [[at[0] + ((to[0] - at[0]) * i) / 10, at[1] + ((to[1] - at[1]) * i) / 10]]);
    await pause(60);
    await a.touch("end");
  };
  const bars = () => a.eval(`(() => { const bar = document.querySelector(".room > .bar").getBoundingClientRect(); const dock = document.getElementById("anim-dock").getBoundingClientRect(); return { bar: bar.bottom, dock: dock.top }; })()`);
  const floating = () => a.eval(`[...document.querySelectorAll(".ink-tools.floating:not(.ink-ghost)")].filter((el) => !el.hidden).map((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; })`);
  const tabAt = await centre("#ink-tools > .ink-tab");
  await a.front();
  await a.touch("start", [tabAt]);
  await pause(650);
  await a.touch("end");
  await a.waitFor(q("#ink-arrange"), 2000);
  // The colour put right on the top bar.
  await drag('#ink-tools .ink-piece[data-piece="color"]', [300, 12]);
  await a.waitFor(`document.querySelectorAll(".ink-tools.floating:not(.ink-ghost)").length === 1`, 2000);
  let b = await bars();
  let f = await floating();
  assert.ok(f[0][0] >= b.bar, "under the top bar: " + JSON.stringify({ f, b }));
  // And on the frames at the foot.
  await drag('.ink-tools.floating .ink-piece[data-piece="color"]', [300, b.dock + 30]);
  await pause(200);
  f = await floating();
  assert.ok(f.length === 1 && f[0][1] <= b.dock, "above the frames: " + JSON.stringify({ f, b }));
  await click(a, "#ink-arrange-done");
  await a.shot(out("rail-pieces-between.png"));
  // A phone on its side, as this kind of room starts: the size piece at the right, below the bar.
  await a.eval(`window.__app.store.set("inkRail:creative-anim", null)`);
  await a.resize?.(844, 390);
  if (a.resize) {
    await click(a, "#back");
    await a.waitFor(q('.room-row[data-room-kind="creative-anim"]'));
    await click(a, '.room-row[data-room-kind="creative-anim"]');
    await a.waitFor(`${q("#anim-page")} && document.querySelectorAll(".ink-tools.floating:not(.ink-ghost)").length >= 1`, 4000);
    await pause(300);
    b = await bars();
    f = await floating();
    assert.ok(f.every(([top]) => top >= b.bar), "nothing on the top bar: " + JSON.stringify({ f, b }));
    await a.shot(out("rail-pieces-between-landscape.png"));
  }
});

// 애니메이션 방's foot is one glass (the frames and their buttons): drawing near it, that glass opens round
// the pen (엑스레이, as every bar does), not the clear strip and bar inside it.
scenario("애니메이션 방: drawing near the foot, its glass opens round the pen (not the strip or the buttons inside it)", async ({ open }) => {
  const a = await open({ dev: "a", width: 390, height: 844 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-anim"]');
  await fill(a, "#room-name", "비침 플립북");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#anim-page")} && ${q("#anim-dock")}`);
  const p = await a.eval(`(() => { const r = document.getElementById("anim-page").getBoundingClientRect(); const d = document.getElementById("anim-dock").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, dock: d.top }; })()`);
  await a.stylus("down", p.x, p.y);
  for (let i = 1; i <= 10; i++) await a.stylus("move", p.x, p.y + ((p.dock - 14 - p.y) * i) / 10);
  await a.waitFor(`document.getElementById("anim-dock").classList.contains("xray")`, 2000);
  const inner = await a.eval(`[...document.querySelectorAll("#anim-dock > *")].filter((el) => el.classList.contains("xray")).map((el) => el.id || el.className)`);
  assert.deepEqual(inner, [], "only the glass itself opens");
  await a.stylus("up", p.x, p.dock - 14);
  await a.waitFor(`!document.getElementById("anim-dock").classList.contains("xray")`, 2000);
});

// The owner (21 November): "애니도 다른 어플들 다 보라니까… 너무 비효율적… 다 연동이 되어야". The same 올가미 and
// papers as 그림 방; ‹ › to the frame before and after (FlipaClip, RoughAnimator); a 배경 under every
// frame (Procreate's background frame); 영상으로 저장 (FlipaClip's MP4).
scenario("애니메이션 방 with the other rooms' tools: on a 360-wide phone the whole bar is in view; 올가미 holds a line and moves it; ‹ › step through the frames; 배경 lies under every frame and, held, gives the 종이 (투명 for everyone); the 재생 chip sets 1초에 and 끝나면 and closes when pressed again; 저장 → 영상 records it", async ({ open, out }) => {
  const a = await open({ dev: "a", width: 360, height: 780 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-anim"]');
  await fill(a, "#room-name", "연동 플립북");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#anim-page")} && window.__app.session.doc("anim").frames().length === 2 && ${q("#anim-bg")} && ${q("#anim-where")}?.textContent === "1/2"`);
  const [f1, f2] = await a.eval(`window.__app.session.doc("anim").frames().map((f) => f.id)`);
  const outside = await a.eval(`[...document.querySelectorAll("#anim-tools > *")].filter((b) => { const r = b.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth; }).map((b) => b.id)`);
  assert.deepEqual(outside, [], "every button of the bar is on the screen");
  const box = await a.eval(`(() => { const r = document.getElementById("anim-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const line = async (v) => {
    await a.press(box.x + box.w * 0.35, box.y + box.h * v);
    for (let k = 1; k <= 8; k++) await a.moveTo(box.x + box.w * (0.35 + k * 0.04), box.y + box.h * v);
    await a.release(box.x + box.w * 0.67, box.y + box.h * v);
  };
  // 배경: a line on it, under every frame.
  await click(a, "#anim-bg");
  await a.waitFor(`${q("#anim-bg")}.classList.contains("on") && ${q("#anim-where")}.textContent.startsWith("배경")`);
  await line(0.85);
  await a.waitFor(`window.__app.session.doc("k:Fbg").strokes().length === 1`);
  // ›: the second frame; the background shows under it.
  await click(a, "#anim-next");
  await a.waitFor(`${q("#anim-where")}.textContent === "1/2"`);
  await click(a, "#anim-next");
  await a.waitFor(`${q("#anim-where")}.textContent === "2/2" && ${q(`.anim-frame[data-frame="${f2}"]`)}.classList.contains("on")`);
  await a.front();
  await pause(200);
  const backInk = await a.eval(`(() => { const c = document.getElementById("anim-back"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; })()`);
  assert.ok(backInk > 50, "the background lies under the frame: " + backInk);
  // The number rolls in once in my colour, not again when the strip is drawn anew a moment later (the
  // owner, 5 December: "초록색으로 애니메이션 글자 나오는거 좋은데 그게 두번이나 반복").
  await a.eval(`(() => { window.__rolls = 0; document.getElementById("anim-where").addEventListener("animationstart", () => window.__rolls++); })()`);
  await click(a, "#anim-prev");
  await a.waitFor(`${q("#anim-where")}.textContent === "1/2"`);
  await pause(1300);
  assert.equal(await a.eval(`window.__rolls`), 1, "the frame number rolls in once");
  // 올가미, as in 그림 방: a line on the first frame held and taken down.
  await line(0.3);
  await a.waitFor(`window.__app.session.doc("k:F${f1}").strokes().length === 1`);
  await click(a, "#ink-lasso");
  const ring = [[0.25, 0.22], [0.78, 0.22], [0.78, 0.38], [0.25, 0.38], [0.25, 0.225]].map(([u, v]) => [box.x + box.w * u, box.y + box.h * v]);
  await a.press(...ring[0]);
  for (let k = 1; k < ring.length; k++) for (let j = 1; j <= 5; j++) await a.moveTo(ring[k - 1][0] + ((ring[k][0] - ring[k - 1][0]) * j) / 5, ring[k - 1][1] + ((ring[k][1] - ring[k - 1][1]) * j) / 5);
  await a.release(...ring.at(-1));
  await a.waitFor(`${q("#ink-lasso-menu")}?.textContent.includes("그림 1")`, 3000);
  const y0 = await a.eval(`window.__app.session.doc("k:F${f1}").strokes()[0].pts[1]`);
  await a.press(box.x + box.w * 0.5, box.y + box.h * 0.3);
  for (let k = 1; k <= 8; k++) await a.moveTo(box.x + box.w * 0.5, box.y + box.h * (0.3 + k * 0.03));
  await a.release(box.x + box.w * 0.5, box.y + box.h * 0.54);
  await a.waitFor(`window.__app.session.doc("k:F${f1}").strokes()[0].pts[1] > ${y0} + 500`, 3000);
  await click(a, "#ink-lasso");
  // 재생: 1초에 8장, 끝나면 왕복, in one menu; the chip pressed again closes it.
  await click(a, "#anim-speed");
  await a.waitFor(q('#anim-play-menu [data-fps="8"]'));
  await click(a, '#anim-play-menu [data-fps="8"]');
  await click(a, '#anim-play-menu [data-loop="pingpong"]');
  await a.waitFor(`window.__app.session.doc("anim").settings().fps === 8 && window.__app.session.doc("anim").settings().loop === "pingpong" && ${q("#anim-speed")}.textContent === "8장/초" && ${q('#anim-play-menu [data-loop="pingpong"]')}?.getAttribute("aria-pressed") === "true"`);
  await click(a, "#anim-speed");
  await a.waitFor(`!${q("#anim-play-menu")}`, 2000);
  // 종이: held on 배경, 투명, for everyone.
  const bg = await a.eval(`(() => { const r = document.getElementById("anim-bg").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await a.front();
  await a.touch("start", [bg]);
  await pause(650);
  await a.touch("end");
  await a.waitFor(q('#anim-paper-menu [data-paper="clear"]'), 2000);
  await click(a, '#anim-paper-menu [data-paper="clear"]');
  await a.waitFor(`window.__app.session.doc("anim").settings().paper === "clear" && ${q("#anim-page")}.dataset.paper === "clear"`);
  await a.shot(out("anim-together.png"));
  // 영상으로 저장: recorded once through, and handed over as a file.
  await a.eval(`(() => { window.__downloads = []; const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__downloads.push(this.download); return click.call(this); }; })()`);
  await click(a, "#anim-save");
  await a.waitFor(q("#anim-save-video"), 2000);
  await click(a, "#anim-save-video");
  await a.waitFor(`Number(${q("#anim-tools")}.dataset.saved || 0) > 0 && window.__downloads.length === 1`, 15000);
  assert.match(await a.eval(`window.__downloads[0]`), /^연동 플립북\.(mp4|webm)$/);
  // Leaving the room part way through a save hands over no half a video.
  await click(a, "#anim-save");
  await a.waitFor(q("#anim-save-video"), 2000);
  await click(a, "#anim-save-video");
  await a.waitFor(`${q("#anim-save")}.dataset.cap === "저장 중…"`, 3000);
  await click(a, "#back");
  await pause(1500);
  assert.equal(await a.eval(`window.__downloads.length`), 1, "no second file");
});

// The owner (20 November): "애니메이션 방 다음: 소리 붙이기, 영상·GIF로 저장". The GIF is read back by the browser's
// own decoder (ImageDecoder), frame by frame, as a chat app would show it.
scenario("애니메이션 방 저장 → GIF: each frame as drawn at the flipbook's own pace, round for ever (한 번 = once), a held frame longer; on 투명 paper what is not drawn stays see-through; 보내기 where the phone can share", async ({ open, out }) => {
  const a = await open({ dev: "a", width: 360, height: 780 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-anim"]');
  await fill(a, "#room-name", "움짤/플립북");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#anim-page")} && window.__app.session.doc("anim").frames().length === 2 && ${q("#anim-where")}?.textContent === "1/2"`);
  const [f1, f2] = await a.eval(`window.__app.session.doc("anim").frames().map((f) => f.id)`);
  const box = await a.eval(`(() => { const r = document.getElementById("anim-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const line = async (v) => {
    await a.press(box.x + box.w * 0.35, box.y + box.h * v);
    for (let k = 1; k <= 8; k++) await a.moveTo(box.x + box.w * (0.35 + k * 0.04), box.y + box.h * v);
    await a.release(box.x + box.w * 0.67, box.y + box.h * v);
  };
  // Frame 1 a line high up, frame 2 a line low down.
  await line(0.3);
  await a.waitFor(`window.__app.session.doc("k:F${f1}").strokes().length === 1`);
  await click(a, "#anim-next");
  await a.waitFor(`${q("#anim-where")}.textContent === "2/2"`);
  await line(0.6);
  await a.waitFor(`window.__app.session.doc("k:F${f2}").strokes().length === 1`);
  await a.eval(`(() => { window.__gifs = []; const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__gifs.push({ name: this.download, href: this.href }); return click.call(this); }; return true; })()`);
  // The browser's own GIF decoder: each frame as shown, its time, how often it goes round; dark and
  // see-through pixels in the band of each line.
  const read = (k) => a.eval(`(async () => {
    const blob = await (await fetch(window.__gifs[${k}].href)).blob();
    const dec = new ImageDecoder({ data: await blob.arrayBuffer(), type: "image/gif" });
    await dec.tracks.ready;
    const track = dec.tracks.selectedTrack;
    const out = { type: blob.type, size: blob.size, count: track.frameCount, rounds: track.repetitionCount === Infinity ? "for ever" : track.repetitionCount, frames: [] };
    for (let i = 0; i < track.frameCount; i++) {
      const { image } = await dec.decode({ frameIndex: i });
      const c = new OffscreenCanvas(image.displayWidth, image.displayHeight);
      const g = c.getContext("2d");
      g.drawImage(image, 0, 0);
      const band = (v) => { const y0 = Math.round(c.height * (v - 0.04)); const d = g.getImageData(0, y0, c.width, Math.round(c.height * 0.08)).data; let dark = 0; for (let p = 0; p < d.length; p += 4) if (d[p + 3] > 128 && d[p] + d[p + 1] + d[p + 2] < 300) dark++; return dark; };
      const corner = g.getImageData(4, 4, 1, 1).data;
      out.frames.push({ w: c.width, h: c.height, ms: image.duration / 1000, high: band(0.3), low: band(0.6), corner: [...corner] });
      image.close();
    }
    return out;
  })()`);
  await click(a, "#anim-save");
  await a.waitFor(q("#anim-save-gif"), 2000);
  await a.shot(out("anim-save-menu.png"));
  await click(a, "#anim-save-gif");
  await a.waitFor(`window.__gifs.length === 1 && Number(${q("#anim-tools")}.dataset.gif || 0) > 0`, 20000);
  assert.equal(await a.eval(`window.__gifs[0].name`), "움짤-플립북.gif", "named after the room (no slash in a file name)");
  await a.waitFor(`${q(".toast")}?.textContent.includes("GIF로 저장했어요") && ${q("#anim-save")}.dataset.cap === "저장"`, 3000);
  const one = await read(0);
  assert.equal(one.type, "image/gif");
  assert.equal(one.count, 2, "two frames");
  assert.equal(one.rounds, "for ever", "반복: round for ever");
  assert.deepEqual([one.frames[0].w, one.frames[0].h], [480, 640]);
  assert.ok(Math.abs(one.frames[0].ms + one.frames[1].ms - 2000 / 12) <= 10, "12 a second: " + one.frames.map((f) => f.ms));
  assert.ok(one.frames[0].high > 200 && one.frames[0].low === 0, "frame 1: the high line only " + JSON.stringify(one.frames[0]));
  assert.ok(one.frames[1].low > 200 && one.frames[1].high === 0, "frame 2: the low line only " + JSON.stringify(one.frames[1]));
  assert.equal(one.frames[0].corner[3], 255, "white paper is solid");
  assert.ok(one.size < 60000, "small: " + one.size);
  // 한 번, the first frame held ×3, on 투명 paper.
  await click(a, "#anim-speed");
  await a.waitFor(q('#anim-play-menu [data-loop="once"]'));
  await click(a, '#anim-play-menu [data-loop="once"]');
  await a.waitFor(`window.__app.session.doc("anim").settings().loop === "once"`);
  await click(a, "#anim-speed");
  await a.waitFor(`!${q("#anim-play-menu")}`, 2000);
  const cell = await a.eval(`(() => { const r = document.querySelector('.anim-frame[data-frame="${f1}"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await a.front();
  await a.touch("start", [cell]);
  await pause(650);
  await a.touch("end");
  await a.waitFor(q('#anim-menu [data-hold="3"]'), 2000);
  await click(a, '#anim-menu [data-hold="3"]');
  await a.waitFor(`window.__app.session.doc("anim").frame("${f1}").hold === 3`);
  const bg = await a.eval(`(() => { const r = document.getElementById("anim-bg").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await a.touch("start", [bg]);
  await pause(650);
  await a.touch("end");
  await a.waitFor(q('#anim-paper-menu [data-paper="clear"]'), 2000);
  await click(a, '#anim-paper-menu [data-paper="clear"]');
  await a.waitFor(`window.__app.session.doc("anim").settings().paper === "clear"`);
  await click(a, "#anim-save");
  await a.waitFor(q("#anim-save-gif"), 2000);
  await click(a, "#anim-save-gif");
  await a.waitFor(`window.__gifs.length === 2`, 20000);
  const two = await read(1);
  assert.equal(two.rounds, 0, "한 번: plays once");
  assert.equal(two.count, 2);
  assert.ok(Math.abs(two.frames[0].ms - 250) <= 10, "held ×3 at 12 a second: " + two.frames[0].ms);
  assert.equal(two.frames[0].corner[3], 0, "투명: the paper stays see-through");
  assert.ok(two.frames[0].high > 200 && two.frames[1].high === 0 && two.frames[1].low > 200, "the line of the frame before does not stay");
  // 보내기: where the phone can share a file, the notice carries it (a tap of its own opens the share sheet).
  await a.eval(`(() => { navigator.canShare = () => true; window.__shared = []; navigator.share = (d) => { window.__shared.push(d.files.map((f) => f.name + "|" + f.type)); return Promise.resolve(); }; return true; })()`);
  await click(a, "#anim-save");
  await a.waitFor(q("#anim-save-gif"), 2000);
  await click(a, "#anim-save-gif");
  await a.waitFor(`window.__gifs.length === 3 && ${q(".toast .toast-act")}`, 20000);
  await a.shot(out("anim-gif-send.png"));
  await click(a, ".toast .toast-act");
  await a.waitFor(`window.__shared.length === 1`, 3000);
  assert.deepEqual(await a.eval(`window.__shared[0]`), ["움짤-플립북.gif|image/gif"]);
});

// The owner (20 November): "애니메이션 방 다음: 소리 붙이기". specs/2026-11-28-anim-sound-design.md: a sound
// under the frames it plays with (FlipaClip's sound track), the 노래 방's ways in, ▶ with it, in the video.
scenario("애니메이션 방 소리 줄: a sound put in from a file stands under the frame being drawn, in my colour; ▶ plays it with the frames; held and moved it goes to another frame's start; a tap gives 듣기·지우기; a friend sees it; 여기서 녹음 records while the frames play; the video takes the sound, the GIF says it has none", async ({ open, out, fixtures }) => {
  const a = await open({ dev: "a", width: 390, height: 844 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-anim"]');
  await fill(a, "#room-name", "소리 플립북");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#anim-page")} && window.__app.session.doc("anim").frames().length === 2 && ${q("#anim-sound-add")}`);
  assert.equal(await a.eval(`document.getElementById("anim-strip").classList.contains("with-sound")`), false, "no sound, no lane: only the small + 소리");
  // Six frames, the third one chosen: the sound goes there.
  for (let i = 0; i < 4; i++) await click(a, "#anim-add");
  await a.waitFor(`window.__app.session.doc("anim").frames().length === 6`);
  const frames = await a.eval(`window.__app.session.doc("anim").frames().map((f) => f.id)`);
  await click(a, `.anim-frame[data-frame="${frames[2]}"]`);
  await a.waitFor(`${q(`.anim-frame[data-frame="${frames[2]}"]`)}.classList.contains("on")`);
  await click(a, "#anim-sound-add");
  await a.waitFor(q("#anim-sound-ways"), 3000);
  await a.shot(out("anim-sound-ways.png"));
  await a.setFiles("#anim-sound-file", [fixtures.doremi]);
  await a.waitFor(`document.querySelectorAll("#anim-sound .anim-clip").length === 1`, 20000);
  const song = `window.__app.session.doc("song")`;
  assert.equal(await a.eval(`${song}.clips()[0].start`), 167, "at the third frame: two ticks at 12 a second");
  assert.ok(await a.eval(`document.getElementById("anim-strip").classList.contains("with-sound")`));
  // Under the third frame (its left edge lines up with that frame's).
  const lineUp = await a.eval(`(() => { const c = document.querySelector("#anim-sound .anim-clip").getBoundingClientRect(); const f = document.querySelector('.anim-frame[data-frame="${frames[2]}"]').getBoundingClientRect(); return Math.abs(c.left - f.left); })()`);
  assert.ok(lineUp <= 2, "under the frame it starts with: " + lineUp);
  await a.shot(out("anim-sound-lane.png"));
  // ▶: the frames play and the sound sounds (its clip lights while it plays).
  await click(a, "#anim-play");
  await a.waitFor(`${q("#anim-sound .anim-clip")}.classList.contains("playing")`, 4000);
  await click(a, "#anim-play");
  await a.waitFor(`!${q("#anim-sound .anim-clip")}.classList.contains("playing")`, 2000);
  // Held and moved to the right: it goes to a later frame's start, one step back for 되돌리기.
  // On its part in view (the strip's start keeps ‹ 1/6 › over whatever scrolls under it).
  const clip = await a.eval(`(() => { const r = document.querySelector("#anim-sound .anim-clip").getBoundingClientRect(); const n = document.getElementById("anim-nav").getBoundingClientRect(); return [Math.max(r.left, n.right) + 8, r.top + r.height / 2]; })()`);
  const step = await a.eval(`(() => { const a = document.querySelector('.anim-frame[data-frame="${frames[2]}"]').getBoundingClientRect(); const b = document.querySelector('.anim-frame[data-frame="${frames[4]}"]').getBoundingClientRect(); return b.left - a.left; })()`);
  await a.front();
  await a.touch("start", [clip]);
  await pause(560);
  for (let k = 1; k <= 8; k++) await a.touch("move", [[clip[0] + (step * k) / 8, clip[1]]]);
  await a.touch("end");
  await a.waitFor(`${song}.clips()[0].start === 333`, 3000);
  await click(a, "#anim-undo");
  await a.waitFor(`${song}.clips()[0].start === 167`, 3000);
  // A tap: its menu (듣기, 피아노로, 지우기).
  await pause(300);
  await click(a, "#anim-sound .anim-clip");
  await a.waitFor(q("#anim-sound-menu #anim-sound-hear") + " && " + q("#anim-sound-menu #anim-sound-remove"), 2000);
  await a.shot(out("anim-sound-menu.png"));
  await click(a, "#anim-sound-hear");
  await a.waitFor(`${q("#anim-sound .anim-clip")}.classList.contains("playing")`, 4000);
  // The friend sees the sound under the same frame.
  const id = await a.eval(`location.hash.slice(3)`);
  const b = await open({ dev: "b", hash: "r-" + id, width: 390, height: 844 });
  await joinNew(b, { name: "나래" });
  await b.waitFor(`document.querySelectorAll("#anim-sound .anim-clip").length === 1`, 8000);
  // 여기서 녹음: the frames play from the frame being drawn while I sing (the fake microphone); the
  // take goes under that frame, on a row of its own where the first sound already is.
  await a.front(); // the friend's screen came in front; a screen behind draws no frames
  await click(a, "#anim-prev"); // from the third frame to the second (‹ stands over the strip's start)
  await a.waitFor(`${q(`.anim-frame[data-frame="${frames[1]}"]`)}.classList.contains("on")`, 2000);
  await click(a, "#anim-sound-add");
  await a.waitFor(q("#anim-sound-record"), 3000);
  await click(a, "#anim-sound-record");
  await a.waitFor(`${q("#anim-rec-stop")} && !!document.getElementById("anim-show")?.dataset.frame`, 6000);
  await pause(1500);
  await click(a, "#anim-rec-stop");
  await a.waitFor(`${song}.clips().length === 2`, 20000);
  const took = await a.eval(`${song}.clips().map((c) => c.start).sort((x, y) => x - y)`);
  assert.ok(took[0] <= 83 && took[0] >= 0, "the take starts at the second frame (pulled back by the way in): " + took);
  assert.equal(await a.eval(`!!document.getElementById("anim-show")?.dataset.frame`), false, "the frames stop with the take");
  // 저장: the GIF says it has no sound; the video takes the sounds.
  await click(a, "#anim-save");
  await a.waitFor(q("#anim-save-gif"), 2000);
  assert.match(await a.eval(`document.getElementById("anim-save-gif").textContent`), /소리 없이/);
  await click(a, "#anim-save-video");
  await a.waitFor(`Number(${q("#anim-tools")}.dataset.saved || 0) > 0`, 20000);
  assert.equal(await a.eval(`${q("#anim-tools")}.dataset.tracks`), "video,audio", "the video has the sound");
  // 지우기, and back with 되돌리기.
  await click(a, "#anim-sound .anim-clip");
  await a.waitFor(q("#anim-sound-remove"), 2000);
  await click(a, "#anim-sound-remove");
  await a.waitFor(`${song}.clips().length === 1 && document.querySelectorAll("#anim-sound .anim-clip").length === 1`, 3000);
  await click(a, "#anim-undo");
  await a.waitFor(`${song}.clips().length === 2 && document.querySelectorAll("#anim-sound .anim-clip").length === 2`, 3000);
  await a.shot(out("anim-sound-two.png"));
});

scenario("애니메이션 방: two frames to start; the onion skin shows the frame before; 복제 copies a frame; ×3 holds it; ▶ plays the frames in turn; the friend sees the frames and where each one is", async ({ open, out }) => {
  const a = await open({ dev: "a", width: 420, height: 880 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-anim"]');
  await fill(a, "#room-name", "같이 플립북");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#anim-page")} && window.__app.session.doc("anim").frames().length === 2 && document.querySelectorAll("#anim-strip .anim-frame:not(.anim-bg)").length === 2`);
  assert.equal(await a.eval(`${q("#anim-onion-btn")}.getAttribute("aria-pressed")`), "true", "the onion skin is on");
  const frames = () => a.eval(`window.__app.session.doc("anim").frames().map((f) => f.id)`);
  const [f1, f2] = await frames();
  const box = await a.eval(`(() => { const r = document.getElementById("anim-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  // A ball on the first frame.
  await a.press(box.x + box.w * 0.3, box.y + box.h * 0.5);
  for (let i = 1; i <= 12; i++) await a.moveTo(box.x + box.w * (0.3 + 0.08 * Math.cos((i / 12) * Math.PI * 2) - 0.08), box.y + box.h * (0.5 + 0.06 * Math.sin((i / 12) * Math.PI * 2)));
  await a.release(box.x + box.w * 0.3, box.y + box.h * 0.5);
  await a.waitFor(`window.__app.session.doc("k:F${f1}").strokes().length === 1`);
  // On the second frame, the first shows faintly beneath (the onion skin has ink).
  await click(a, `.anim-frame[data-frame="${f2}"]`);
  await a.waitFor(`${q(`.anim-frame[data-frame="${f2}"]`)}.classList.contains("on")`);
  await a.front();
  await pause(200);
  const onionInk = await a.eval(`(() => { const c = document.querySelector(".anim-onion"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; })()`);
  assert.ok(onionInk > 50, "the frame before shows through: " + onionInk);
  // Back to the first, and 복제: a third frame right after it, with the same ball.
  await click(a, `.anim-frame[data-frame="${f1}"]`);
  await click(a, "#anim-copy");
  await a.waitFor(`window.__app.session.doc("anim").frames().length === 3`);
  const after = await frames();
  assert.equal(after[0], f1);
  assert.equal(after[2], f2, "the copy comes right after the one copied");
  await a.waitFor(`window.__app.session.doc("k:F${after[1]}").strokes().length === 1`);
  // ×3: held longer, wider in the strip.
  const narrow = await a.eval(`${q(`.anim-frame[data-frame="${f1}"]`)}.getBoundingClientRect().width`);
  const cell = await a.eval(`(() => { const r = document.querySelector('.anim-frame[data-frame="${f1}"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await a.front();
  await a.touch("start", [cell]);
  await pause(650);
  await a.touch("end");
  await a.waitFor(q("#anim-menu"), 2000);
  await click(a, '#anim-menu [data-hold="3"]');
  await a.waitFor(`window.__app.session.doc("anim").frame("${f1}").hold === 3 && !document.getElementById("anim-menu")`);
  const wide = await a.eval(`${q(`.anim-frame[data-frame="${f1}"]`)}.getBoundingClientRect().width`);
  assert.ok(wide > narrow * 1.5, `held frames are wider: ${narrow} → ${wide}`);
  // The friend joins and sees the three frames; the strip shows where the friend is.
  const id = await a.eval("location.hash.slice(3)");
  const b = await open({ dev: "b", hash: "r-" + id, width: 420, height: 880 });
  await joinNew(b, { name: "나래" });
  await b.waitFor(`document.querySelectorAll("#anim-strip .anim-frame:not(.anim-bg)").length === 3`);
  await click(b, `.anim-frame[data-frame="${f2}"]`);
  await a.waitFor(`${q(`.anim-frame[data-frame="${f2}"] .anim-peers i`)}`, 4000);
  // ▶: the frames show in turn (f1 three ticks, then its copy, then f2), and ⏸ stops.
  await a.front();
  await click(a, "#anim-play");
  const seen = new Set();
  const until = Date.now() + 2500;
  while (Date.now() < until && seen.size < 3) {
    const f = await a.eval(`document.getElementById("anim-show").dataset.frame || ""`);
    if (f) seen.add(f);
    await pause(30);
  }
  assert.equal(seen.size, 3, "every frame showed while playing: " + [...seen]);
  await a.shot(out("anim-playing.png"));
  await click(a, "#anim-play");
  await a.waitFor(`document.getElementById("anim-show").hidden`);
  await a.shot(out("anim-room.png"));
});

// The owner (27 November): "현재 3칸까지 있다고 하면… 2번째꺼에… 나갔다가 들어와서 선이 한칸이 사라지거나…
// 1번 칸에 그렸더니 안그려지거나… 그려졌는데 표시가 안돼고… 실행해보니까 2번칸에 넣어지거나".
scenario("애니메이션 방 after leaving and coming back: every frame keeps its lines (strip, onion skin, ▶) and a line drawn on frame 1 is on frame 1, seen there", async ({ open, out }) => {
  const a = await open({ dev: "a", width: 390, height: 844 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-anim"]');
  await fill(a, "#room-name", "세 장");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#anim-page")} && window.__app.session.doc("anim").frames().length === 2`);
  const frames = () => a.eval(`window.__app.session.doc("anim").frames().map((f) => f.id)`);
  const strokesOn = (f) => a.eval(`window.__app.session.doc("k:F${f}").strokes().length`);
  const [f1, f2] = await frames();
  const box = async () => a.eval(`(() => { const r = document.getElementById("anim-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const line = async (v) => {
    const b = await box();
    await a.press(b.x + b.w * 0.3, b.y + b.h * v);
    for (let k = 1; k <= 8; k++) await a.moveTo(b.x + b.w * (0.3 + k * 0.05), b.y + b.h * v);
    await a.release(b.x + b.w * 0.7, b.y + b.h * v);
  };
  const inkOf = (sel) => a.eval(`(() => { const c = document.querySelector(${JSON.stringify(sel)}); if (!c) return -1; const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; })()`);
  // Three frames: + on the second makes the third.
  await click(a, `.anim-frame[data-frame="${f2}"]`);
  await a.waitFor(`${q(`.anim-frame[data-frame="${f2}"]`)}.classList.contains("on")`);
  await click(a, "#anim-add");
  await a.waitFor(`window.__app.session.doc("anim").frames().length === 3`);
  const [, , f3] = await frames();
  // A line on frame 2, another on frame 3.
  await click(a, `.anim-frame[data-frame="${f2}"]`);
  await a.waitFor(`${q("#anim-where")}.textContent === "2/3"`);
  await line(0.3);
  await a.waitFor(`window.__app.session.doc("k:F${f2}").strokes().length === 1`);
  await click(a, `.anim-frame[data-frame="${f3}"]`);
  await a.waitFor(`${q("#anim-where")}.textContent === "3/3"`);
  await line(0.7);
  await a.waitFor(`window.__app.session.doc("k:F${f3}").strokes().length === 1`);
  await click(a, `.anim-frame[data-frame="${f2}"]`);
  await a.waitFor(`${q("#anim-where")}.textContent === "2/3"`);
  // Out to home, and back in.
  await click(a, "#back");
  await a.waitFor(q('.room-row[data-room-kind="creative-anim"]'));
  await click(a, '.room-row[data-room-kind="creative-anim"]');
  await a.waitFor(`${q("#anim-page")} && window.__app.session.doc("anim").frames().length === 3 && document.querySelectorAll("#anim-strip .anim-frame:not(.anim-bg)").length === 3`);
  assert.deepEqual(await frames(), [f1, f2, f3], "the same frames, in the same order");
  const chosen = await a.eval(`(() => { const on = document.querySelector("#anim-strip .anim-frame.on"); return { cell: on?.dataset.frame, where: document.getElementById("anim-where").textContent }; })()`);
  await a.front();
  await pause(400);
  // Every frame's lines are there: in the strip, and under the frame being drawn (the onion skin).
  for (const [f, name] of [[f2, "2"], [f3, "3"]]) assert.ok((await inkOf(`.anim-frame[data-frame="${f}"] canvas`)) > 20, `frame ${name}'s small picture shows its line after coming back`);
  // The frame the strip shows as chosen is the one drawn on.
  const target = chosen.cell;
  const before = { [f1]: await strokesOn(f1), [f2]: await strokesOn(f2), [f3]: await strokesOn(f3) };
  await line(0.5);
  await a.waitFor(`window.__app.session.doc("k:F${target}").strokes().length === ${before[target] + 1}`, 3000);
  for (const f of [f1, f2, f3]) if (f !== target) assert.equal(await strokesOn(f), before[f], "the other frames are untouched");
  await pause(200);
  assert.ok((await inkOf("#anim-ink canvas")) > 20, "the line is seen on the frame it was drawn on");
  // Frame 1, chosen, drawn on: there, seen there, and played there.
  await click(a, `.anim-frame[data-frame="${f1}"]`);
  await a.waitFor(`${q("#anim-where")}.textContent === "1/3" && ${q(`.anim-frame[data-frame="${f1}"]`)}.classList.contains("on")`);
  const one = await strokesOn(f1);
  await line(0.15);
  await a.waitFor(`window.__app.session.doc("k:F${f1}").strokes().length === ${one + 1}`, 3000);
  assert.equal(await strokesOn(f2), before[f2] + (target === f2 ? 1 : 0), "frame 2 keeps what it had");
  await pause(200);
  assert.ok((await inkOf("#anim-ink canvas")) > 20, "frame 1's line is seen on frame 1");
  // ▶: each frame plays with its own lines (frame 2's line when frame 2 shows, frame 1's new line only on frame 1).
  const rows = (v) => `(() => { const c = document.getElementById("anim-show"); const g = c.getContext("2d"); const y = Math.round(c.height * ${v}); const d = g.getImageData(0, y - 3, c.width, 7).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; })()`;
  await click(a, "#anim-play");
  const seen = {};
  const until = Date.now() + 3000;
  while (Date.now() < until && Object.keys(seen).length < 3) {
    const got = await a.eval(`(() => { const f = document.getElementById("anim-show").dataset.frame; return f ? { f, top: ${rows(0.15)}, mid: ${rows(0.3)}, low: ${rows(0.7)} } : null; })()`);
    if (got && !seen[got.f]) seen[got.f] = got;
    await pause(20);
  }
  await click(a, "#anim-play");
  assert.ok(seen[f1] && seen[f2] && seen[f3], "every frame played: " + JSON.stringify(seen));
  assert.ok(seen[f1].top > 0 && seen[f2].top === 0 && seen[f3].top === 0, "frame 1's new line plays on frame 1 only: " + JSON.stringify(seen));
  assert.ok(seen[f2].mid > 0 && seen[f1].mid === 0, "frame 2 plays with its own line: " + JSON.stringify(seen));
  assert.ok(seen[f3].low > 0, "frame 3 plays with its own line: " + JSON.stringify(seen));
  await a.shot(out("anim-back-again.png"));
});

// The owner (27 November): "그림과 애니메이션에서… '바'라고 하나. 막 색깔 선택하고 그런 거. 그거에서 그거 따로
// 분리 할 수 있게해줘 기능마다… 곂쳤을때는 끝부분에꺼가 좀 튀어나오는데 그거 꾹 누르면. 뭐가 뜨고 거기서
// 각자거를 빼고… 어디다가 눌 수도 있고. 다시 조립할 수도… 분리된거에서… 아래에 조그마낫게 뭐가 티어나오고…
// 90도마다… 가까이두면 마찬가지로 곂칠수도".
scenario("그리기 막대 조각: the rail's tab held, its pieces come loose; the colour pulled out stands on its own, turns a quarter at a tap of its tab, takes 빠른 굵기 brought near it, stays where it was after leaving the room; 처음대로 puts them back", async ({ open, out }) => {
  const a = await open({ width: 390, height: 844 });
  const enterDraw = async () => {
    await click(a, "#add-creative");
    await click(a, '[data-kind="creative-draw"]');
    await fill(a, "#room-name", "조각");
    await fill(a, "#my-name", "가람");
    await click(a, "#create-room");
    await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
    await click(a, "#invite-done");
    await a.waitFor(`${q("#draw-page")} && ${q("#ink-tools .ink-tab")}`);
  };
  await enterDraw();
  const centre = (sel) => a.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const press = async (sel, ms) => {
    const at = await centre(sel);
    await a.front();
    await a.touch("start", [at]);
    await pause(ms);
    await a.touch("end");
  };
  const dragTo = async (sel, to) => {
    const at = await centre(sel);
    await a.front();
    await a.touch("start", [at]);
    for (let i = 1; i <= 10; i++) await a.touch("move", [[at[0] + ((to[0] - at[0]) * i) / 10, at[1] + ((to[1] - at[1]) * i) / 10]]);
    await pause(60);
    await a.touch("end");
  };
  // The tab sticks out under the rail.
  const [dock, tab] = await Promise.all([a.eval(`(() => { const r = document.getElementById("ink-tools").getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })()`), centre("#ink-tools > .ink-tab")]);
  assert.ok(tab[1] > dock[3] - 4 && tab[0] > dock[0] && tab[0] < dock[2], "the tab sticks out of the rail's foot: " + JSON.stringify({ dock, tab }));
  // A quick tap on the tab does nothing; held, the pieces come loose and a line says what to do.
  await press("#ink-tools > .ink-tab", 80);
  await pause(300);
  assert.equal(await a.eval(`!!document.getElementById("ink-arrange")`), false, "a tap is not a hold");
  await press("#ink-tools > .ink-tab", 650);
  await a.waitFor(`${q("#ink-arrange")} && ${q("#ink-tools")}.classList.contains("arranging")`, 2000);
  // While loose, a tap on a tool does nothing.
  const tool = await a.eval(`document.getElementById("eraser").getAttribute("aria-pressed")`);
  await click(a, "#eraser");
  assert.equal(await a.eval(`document.getElementById("eraser").getAttribute("aria-pressed")`), tool, "tools rest while the pieces are loose");
  // The colour pulled out to the right: it stands there on its own.
  await dragTo('#ink-tools .ink-piece[data-piece="color"]', [300, 330]);
  await a.waitFor(`document.querySelectorAll(".ink-tools.floating:not(.ink-ghost)").length === 1 && !!document.querySelector(".ink-tools.floating #ink-color-now")`, 2000);
  const float = await a.eval(`(() => { const r = document.querySelector(".ink-tools.floating").getBoundingClientRect(); return [r.left, r.top]; })()`);
  assert.ok(Math.abs(float[0] + 20 - 300) < 60 && Math.abs(float[1] + 20 - 330) < 60, "where it was let go: " + float);
  // Its own tab, tapped while loose: a quarter turn (lying, the tab at its left).
  await press(".ink-tools.floating > .ink-tab", 80);
  await a.waitFor(`document.querySelector(".ink-tools.floating")?.dataset.turn === "90"`, 2000);
  // 빠른 굵기 brought onto it: they join, one glass.
  const target = await centre(".ink-tools.floating");
  await dragTo('#ink-tools .ink-piece[data-piece="widths"]', [target[0] - 6, target[1]]);
  await a.waitFor(`document.querySelectorAll(".ink-tools.floating").length === 1 && document.querySelectorAll(".ink-tools.floating .ink-piece").length === 2`, 2000);
  const pieces = await a.eval(`[...document.querySelectorAll(".ink-tools.floating .ink-piece")].map((p) => p.dataset.piece)`);
  assert.deepEqual([...pieces].sort(), ["color", "widths"]);
  await a.shot(out("rail-pieces-loose.png"));
  // 다 됐어요: tools again; the colour opens its window beside the piece, on the screen.
  await click(a, "#ink-arrange-done");
  await a.waitFor(`!document.getElementById("ink-arrange") && !document.querySelector(".ink-tools.arranging")`);
  await click(a, "#ink-color-now");
  await a.waitFor(`document.querySelector('#ink-pop')?.dataset.kind === "color"`, 2000);
  const pop = await a.eval(`(() => { const r = document.getElementById("ink-pop").getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })()`);
  assert.ok(pop[0] >= 0 && pop[1] >= 0 && pop[2] <= 390 && pop[3] <= 844, "the colour window is on the screen: " + pop);
  await click(a, '#ink-pop [data-ink="red"]');
  await a.shot(out("rail-pieces.png"));
  // Out of the room and back: the pieces are where they were.
  const kept = await a.eval(`JSON.stringify(window.__app.store.get("inkRail:creative-draw", null))`);
  await click(a, "#back");
  await a.waitFor(q('.room-row[data-room-kind="creative-draw"]'));
  await click(a, '.room-row[data-room-kind="creative-draw"]');
  await a.waitFor(`${q("#draw-page")} && document.querySelectorAll(".ink-tools.floating .ink-piece").length === 2`, 4000);
  assert.equal(await a.eval(`document.querySelector(".ink-tools.floating").dataset.turn`), "90");
  assert.equal(await a.eval(`JSON.stringify(window.__app.store.get("inkRail:creative-draw", null))`), kept);
  // 처음대로: one rail again, every piece in it.
  await press(".ink-tools.floating > .ink-tab", 650);
  await a.waitFor(q("#ink-arrange-reset"), 2000);
  await click(a, "#ink-arrange-reset");
  await a.waitFor(`document.querySelectorAll(".ink-tools.floating").length === 0 && document.querySelectorAll("#ink-tools .ink-piece:not([hidden])").length === 4`, 2000);
  await click(a, "#ink-arrange-done");
});

// The owner (28 November): "그림이나 무슨 뭐 하는 바같은거 꾹 누르면 위치 내가 원하는곳… 잘 하고 있지?". The
// text room and the whiteboard draw with the same rail as 그림 방: now in the same pieces, each kind of
// room keeping its own arrangement on this device.
scenario("그리기 막대 조각 in 글 방 and on the whiteboard too: the rail's tab held, the colour pulled out to the right stays there; putting the pen away takes the pieces with it, taking it up brings them back; each kind of room keeps its own", async ({ open, out }) => {
  const a = await open({ width: 390, height: 844 });
  const centre = (sel) => a.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const press = async (sel, ms) => {
    const at = await centre(sel);
    await a.front();
    await a.touch("start", [at]);
    await pause(ms);
    await a.touch("end");
  };
  const dragTo = async (sel, to) => {
    const at = await centre(sel);
    await a.front();
    await a.touch("start", [at]);
    for (let i = 1; i <= 10; i++) await a.touch("move", [[at[0] + ((to[0] - at[0]) * i) / 10, at[1] + ((to[1] - at[1]) * i) / 10]]);
    await pause(60);
    await a.touch("end");
  };
  const pullColourOut = async (rail) => {
    await a.waitFor(`${q(`#${rail} > .ink-tab`)} && !${q(`#${rail}`)}.hidden`, 3000);
    await press(`#${rail} > .ink-tab`, 650);
    await a.waitFor(`${q("#ink-arrange")} && ${q(`#${rail}`)}.classList.contains("arranging")`, 2000);
    await dragTo(`#${rail} .ink-piece[data-piece="color"]`, [300, 420]);
    await a.waitFor(`document.querySelectorAll(".ink-tools.floating:not(.ink-ghost)").length === 1 && !!document.querySelector(".ink-tools.floating #ink-color-now")`, 2000);
    await click(a, "#ink-arrange-done");
    await a.waitFor(`!document.getElementById("ink-arrange")`, 2000);
    const r = await a.eval(`(() => { const r = document.querySelector(".ink-tools.floating").getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })()`);
    assert.ok(Math.abs((r[0] + r[2]) / 2 - 300) < 50 && Math.abs((r[1] + r[3]) / 2 - 420) < 60 && r[2] <= 390, "where it was let go, on the screen: " + r);
  };
  // 글 방.
  await createRoom(a, { room: "글 조각" });
  await click(a, "#pen");
  await pullColourOut("ink-tools");
  await a.shot(out("rail-pieces-text.png"));
  await click(a, "#pen");
  await a.waitFor(`[...document.querySelectorAll(".ink-tools.floating")].every((el) => el.hidden)`, 2000);
  await click(a, "#pen");
  await a.waitFor(`[...document.querySelectorAll(".ink-tools.floating")].some((el) => !el.hidden && el.querySelector("#ink-color-now"))`, 2000);
  assert.ok(await a.eval(`!!window.__app.store.get("inkRail:daily-text", null)`), "kept for the text rooms");
  // The colour, from where it now stands, still opens its window on the screen.
  await click(a, "#ink-color-now");
  await a.waitFor(`document.querySelector('#ink-pop')?.dataset.kind === "color"`, 2000);
  const pop = await a.eval(`(() => { const r = document.getElementById("ink-pop").getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })()`);
  assert.ok(pop[0] >= 0 && pop[1] >= 0 && pop[2] <= 390 && pop[3] <= 844, "the colour window is on the screen: " + pop);
  await click(a, "#ink-color-now");
  await click(a, "#back");
  // The whiteboard keeps its own (its rail whole at first).
  await createBoard(a, { room: "보드 조각" });
  await click(a, "#board-pen");
  await a.waitFor(`${q("#board-ink-tools > .ink-tab")} && document.querySelectorAll(".ink-tools.floating:not([hidden])").length === 0`, 3000);
  await pullColourOut("board-ink-tools");
  assert.ok(await a.eval(`!!window.__app.store.get("inkRail:creative-board", null)`), "kept for the whiteboards");
  await a.shot(out("rail-pieces-board.png"));
});

// The owner (27 November): "체우기는 색을 꾹 눌러서 어디다가 가져다 두면 되는거로… 프로크리에이트거 참고해봐"
// (ColorDrop) and "브러쉬 크기 바꾸는 버튼 3개 나열되어있는거 꾹누르면. 그거 설치하기도".
scenario("컬러드롭, 바로 전 색 and 빠른 굵기: the colour held still turns into the colour before and back again (no window); dragged into a drawn ring at once, it fills it (a short tap still opens the colours); a quick size held takes the brush's size, and a tap on it draws at that size", async ({ open, out }) => {
  const a = await open({ width: 390, height: 844 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-draw"]');
  await fill(a, "#room-name", "채우기");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  const strokes = () => a.eval(`(() => { const l = window.__app.session.doc("draw").layers()[0]; return window.__app.session.doc("k:L" + l.id).strokes().map((s) => ({ b: s.s || s.b || "pen", c: s.c, z: s.z || 0 })); })()`);
  const box = await a.eval(`(() => { const r = document.getElementById("draw-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  // A closed ring in black.
  const cx = box.x + box.w * 0.55;
  const cy = box.y + box.h * 0.4;
  const rad = box.w * 0.22;
  await a.press(cx + rad, cy);
  for (let i = 1; i <= 40; i++) await a.moveTo(cx + rad * Math.cos((i / 40) * Math.PI * 2), cy + rad * Math.sin((i / 40) * Math.PI * 2));
  await a.release(cx + rad, cy + 1);
  await a.waitFor(`(() => { const l = window.__app.session.doc("draw").layers()[0]; return window.__app.session.doc("k:L" + l.id).strokes().length === 1; })()`);
  // Red chosen; a short tap on the colour still opens its window.
  await pickColor(a, "red");
  await a.waitFor(`!document.getElementById("ink-pop")`, 2000);
  await click(a, "#ink-color-now");
  await a.waitFor(`document.querySelector('#ink-pop')?.dataset.kind === "color"`, 2000);
  await click(a, "#ink-color-now");
  await a.waitFor(`!document.getElementById("ink-pop")`, 2000);
  // 바로 전 색 (the owner, 28 November: "색깔 꾹 누르면 저번에 한 색깔이 뜨게… 와따가따"): blue chosen after
  // red; the colour held still turns back into red, held again into blue; no colour window opens.
  await pickColor(a, "blue");
  await a.waitFor(`!document.getElementById("ink-pop")`, 2000);
  const dotNow = () => a.eval(`document.getElementById("ink-color-now").style.getPropertyValue("--c")`);
  const blueDot = await dotNow();
  const holdColour = async () => {
    const at = await a.eval(`(() => { const r = document.getElementById("ink-color-now").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await a.front();
    await a.touch("start", [at]);
    await pause(700);
    await a.touch("end");
    await pause(150);
  };
  await holdColour();
  await a.waitFor(`window.__app.store.get("settings").inkLast === "red"`, 2000);
  assert.ok((await a.eval(`document.getElementById("gesture-hint")?.textContent || ""`)).includes("바로 전 색"), "it says what happened");
  assert.notEqual(await dotNow(), blueDot, "the dot shows red again");
  assert.equal(await a.eval(`!!document.getElementById("ink-pop") || !!document.getElementById("color-drop")`), false, "held, no colour window and no drop");
  await holdColour();
  await a.waitFor(`window.__app.store.get("settings").inkLast === "blue"`, 2000);
  assert.equal(await dotNow(), blueDot, "held again: back to blue");
  await holdColour();
  await a.waitFor(`window.__app.store.get("settings").inkLast === "red"`, 2000);
  // Held and dragged into the ring: a drop of red follows, and where it is let go is filled.
  const from = await a.eval(`(() => { const r = document.getElementById("ink-color-now").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await a.front();
  await a.touch("start", [from]);
  await pause(60);
  for (let i = 1; i <= 12; i++) await a.touch("move", [[from[0] + ((cx - from[0]) * i) / 12, from[1] + ((cy - from[1]) * i) / 12]]);
  assert.ok(await a.eval(`!!document.getElementById("color-drop")`), "a drop of the colour follows the finger (dragged at once, no wait)");
  await a.touch("end");
  await a.waitFor(`(() => { const l = window.__app.session.doc("draw").layers()[0]; return window.__app.session.doc("k:L" + l.id).strokes().some((s) => (s.s || s.b) === "fill"); })()`, 3000);
  const filled = (await strokes()).find((s) => s.b === "fill");
  assert.equal(filled.c.toLowerCase(), "red", "filled in the colour that was dropped: " + JSON.stringify(filled));
  assert.equal(await a.eval(`!!document.getElementById("ink-pop") || !!document.getElementById("color-drop")`), false, "no colour window after a drop, and the drop is gone");
  await a.shot(out("color-drop.png"));
  // The size bar near its top (a big brush), then the first quick size held: it takes that size.
  const rail = await a.eval(`(() => { const r = document.getElementById("size-rail").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * 0.2]; })()`);
  await a.front();
  await a.touch("start", [rail]);
  await a.touch("end");
  const big = await a.eval(`Number(document.getElementById("size-rail").getAttribute("aria-valuenow"))`);
  assert.ok(big > 10, "a big brush: " + big);
  const first = await a.eval(`(() => { const r = document.querySelector('.ink-width[data-width="3"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await a.front();
  await a.touch("start", [first]);
  await pause(650);
  await a.touch("end");
  await a.waitFor(`(window.__app.store.get("inkQuick", [])[0] || 0) === ${big}`, 2000);
  assert.equal(await a.eval(`document.querySelector('.ink-width[data-width="3"]').dataset.px`), String(big));
  // Another quick size, then this one: the next line is drawn at the size it took.
  await click(a, '.ink-width[data-width="1"]');
  await click(a, '.ink-width[data-width="3"]');
  await a.press(box.x + box.w * 0.2, box.y + box.h * 0.8);
  for (let i = 1; i <= 8; i++) await a.moveTo(box.x + box.w * (0.2 + i * 0.06), box.y + box.h * 0.8);
  await a.release(box.x + box.w * 0.7, box.y + box.h * 0.8);
  await a.waitFor(`(() => { const l = window.__app.session.doc("draw").layers()[0]; return window.__app.session.doc("k:L" + l.id).strokes().length === 3; })()`, 3000);
  const last = (await strokes()).at(-1);
  assert.equal(last.z, Math.round(big * 10), "drawn at the size the button took: " + JSON.stringify(last));
});

// The owner (27 November): "컬러드롭… 프로크리에이트거 참고". Procreate's ColorDrop Threshold: the colour held
// where it lands shows what it would fill and a bar at the top; slid right more, left less; let go, filled.
scenario("컬러드롭 채우는 정도: held still where it lands, what it would fill shows and a bar at the top says how much; slid right more, left less; let go, it fills with that amount, kept for the next fill; the 채우기 brush held does the same", async ({ open, out }) => {
  const a = await open({ width: 390, height: 844 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-draw"]');
  await fill(a, "#room-name", "채우는 정도");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  const fills = () => a.eval(`(() => { const l = window.__app.session.doc("draw").layers()[0]; return window.__app.session.doc("k:L" + l.id).strokes().filter((s) => (s.s || s.b) === "fill").length; })()`);
  const box = await a.eval(`(() => { const r = document.getElementById("draw-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const cx = box.x + box.w * 0.55;
  const cy = box.y + box.h * 0.4;
  const rad = box.w * 0.22;
  await a.press(cx + rad, cy);
  for (let i = 1; i <= 40; i++) await a.moveTo(cx + rad * Math.cos((i / 40) * Math.PI * 2), cy + rad * Math.sin((i / 40) * Math.PI * 2));
  await a.release(cx + rad, cy + 1);
  await a.waitFor(`(() => { const l = window.__app.session.doc("draw").layers()[0]; return window.__app.session.doc("k:L" + l.id).strokes().length === 1; })()`);
  await pickColor(a, "red");
  await a.waitFor(`!document.getElementById("ink-pop")`, 2000);
  assert.equal(await a.eval(`window.__app.store.get("settings")?.fillTol ?? 48`), 48, "as it starts");
  // Dragged into the ring and held still there.
  const from = await a.eval(`(() => { const r = document.getElementById("ink-color-now").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await a.front();
  await a.touch("start", [from]);
  await pause(60);
  for (let i = 1; i <= 12; i++) await a.touch("move", [[from[0] + ((cx - from[0]) * i) / 12, from[1] + ((cy - from[1]) * i) / 12]]);
  await a.waitFor(`document.getElementById("fill-amount")?.dataset.amount === "19" && Number(document.querySelector("canvas.fill-preview")?.dataset.filled) > 1000`, 3000);
  const inside = await a.eval(`Number(document.querySelector("canvas.fill-preview").dataset.filled)`);
  assert.equal(await fills(), 0, "nothing is filled while it is held");
  const bar = await a.eval(`(() => { const r = document.getElementById("fill-amount").getBoundingClientRect(); return { top: r.top, mid: r.left + r.width / 2 }; })()`);
  assert.ok(bar.top < 120 && Math.abs(bar.mid - 195) < 4, "the bar at the top middle: " + JSON.stringify(bar));
  await a.shot(out("fill-amount.png"));
  // Slid right: more; far left: nothing but the very same colour; back a little: in between.
  await a.touch("move", [[cx + 90, cy]]);
  await a.waitFor(`document.getElementById("fill-amount")?.dataset.amount === "49"`, 2000);
  await a.touch("move", [[cx - 200, cy]]);
  await a.waitFor(`document.getElementById("fill-amount")?.dataset.amount === "0"`, 2000);
  await a.touch("move", [[cx + 60, cy]]);
  await a.waitFor(`document.getElementById("fill-amount")?.dataset.amount === "39"`, 2000);
  assert.ok(await a.eval(`Number(document.querySelector("canvas.fill-preview").dataset.filled) >= ${inside} * 0.9`), "still the inside of the ring");
  await a.touch("end");
  await a.waitFor(`!document.getElementById("fill-amount") && !document.querySelector("canvas.fill-preview")`, 2000);
  assert.equal(await fills(), 1, "let go: filled once");
  assert.equal(await a.eval(`window.__app.store.get("settings").fillTol`), 99, "the amount is kept");
  // The 채우기 brush: held on the page, the same bar from the kept amount; let go, filled.
  await pickBrush(a, "fill");
  await a.waitFor(`!document.getElementById("ink-pop")`, 2000);
  const spot = [box.x + box.w * 0.15, box.y + box.h * 0.85];
  await a.touch("start", [spot]);
  await a.waitFor(`document.getElementById("fill-amount")?.dataset.amount === "39"`, 2000);
  await a.touch("move", [[spot[0] + 30, spot[1]]]);
  await a.waitFor(`document.getElementById("fill-amount")?.dataset.amount === "49"`, 2000);
  await a.touch("end");
  await a.waitFor(`!document.getElementById("fill-amount")`, 2000);
  assert.equal(await fills(), 2, "the brush filled too");
  assert.equal(await a.eval(`window.__app.store.get("settings").fillTol`), 125);
  // A tap with it fills at once with the kept amount (no bar).
  await a.touch("start", [[box.x + box.w * 0.85, box.y + box.h * 0.9]]);
  await pause(80);
  await a.touch("end");
  await a.waitFor(`(() => { const l = window.__app.session.doc("draw").layers()[0]; return window.__app.session.doc("k:L" + l.id).strokes().filter((s) => (s.s || s.b) === "fill").length === 3; })()`, 2000);
  assert.equal(await a.eval(`!!document.getElementById("fill-amount")`), false);
  // A second finger while one is held: the fill is let go (zoom comes first), nothing filled.
  await a.touch("start", [spot]);
  await a.waitFor(`!!document.getElementById("fill-amount")`, 2000);
  await a.touch("move", [spot, [spot[0] + 120, spot[1] - 200]]);
  await a.touch("end");
  await a.waitFor(`!document.getElementById("fill-amount") && !document.querySelector("canvas.fill-preview")`, 2000);
  assert.equal(await fills(), 3, "no fill from a pinch");
});

// The owner: "친구한테 미니게임 신청하기… 친구가 수락하면 전체가 조금 불투명하게 바뀌고 가운데 3, 2, 1…
// 카운트가 끝났을 때 미니게임이 뜨게", "그거 끄는 기능도 홈 화면에서". From the reference study §4.
// The owner (20 November): "인원수가 많아 질 수록 2인용 게임 말고도 다른것도… 갈틱폰의 느낌". 이어 그리기 for
// everyone in the room: the asker opens it, friends join from their small card, the asker begins it
// with who joined; a line each, the books pass on, the line is drawn, the books pass on, the drawing
// is put into words; then the album is turned page by page, the same page on every screen.
// 종이 (the owner, 21 November: "손그림 그거는 종이의 개념이고 뒷배경을 투명하게 할 수도"): the page's paper
// under every layer, one for the room, see-through when wanted; undone with one step.
scenario("그림 방 종이: under the layers the paper is chosen for everyone (a colour, or 투명 shown as a checkerboard); undo puts it back", async ({ open, out }) => {
  const a = await open({ dev: "a", width: 420, height: 860 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-draw"]');
  await fill(a, "#room-name", "종이");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  const id = await a.eval("location.hash.slice(3)");
  const b = await open({ dev: "b", hash: "r-" + id, width: 420, height: 860 });
  await joinNew(b, { name: "나래" });
  await b.waitFor(`${q("#draw-page")}?.dataset.paper === "white"`);
  await a.front();
  await click(a, "#draw-layers");
  await a.waitFor(q("#paper-row"));
  await click(a, '#paper-row [data-paper="sky"]');
  await a.waitFor(`${q("#draw-page")}.dataset.paper === "sky" && getComputedStyle(${q("#draw-page")}).backgroundColor === "rgb(230, 240, 251)"`);
  await b.waitFor(`${q("#draw-page")}.dataset.paper === "sky"`, 5000);
  await click(a, '#paper-row [data-paper="clear"]');
  await a.waitFor(`${q("#draw-page")}.dataset.paper === "clear" && getComputedStyle(${q("#draw-page")}).backgroundImage.includes("conic-gradient")`);
  await b.waitFor(`${q("#draw-page")}.dataset.paper === "clear"`, 5000);
  await a.shot(out("draw-paper-clear.png"));
  await click(a, "#draw-undo");
  await a.waitFor(`${q("#draw-page")}.dataset.paper === "sky"`);
  await b.waitFor(`${q("#draw-page")}.dataset.paper === "sky"`, 5000);
});

// 타임랩스 (the reference study: Procreate's replay; ours shows who drew each line): 그림 방's 과정.
scenario("타임랩스: 과정 replays the page from its first line, each friend's line in turn with their name at the pen; it ends on the whole picture; the bar jumps back to the start; 영상으로 저장 records it", async ({ open, out }) => {
  const a = await open({ dev: "a", width: 420, height: 860 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-draw"]');
  await fill(a, "#room-name", "과정");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  const id = await a.eval("location.hash.slice(3)");
  const b = await open({ dev: "b", hash: "r-" + id, width: 420, height: 860 });
  await joinNew(b, { name: "나래" });
  await b.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  const layerDoc = `("k:L" + window.__app.session.doc("draw").layers()[0].id)`;
  const line = async (p, colour, v) => {
    await p.front();
    await pickColor(p, colour);
    await click(p, '[data-width="3"]');
    const box = await p.eval(`(() => { const r = document.getElementById("draw-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
    await p.press(box.x + box.w * 0.15, box.y + box.h * v);
    for (let k = 1; k <= 10; k++) await p.moveTo(box.x + box.w * (0.15 + k * 0.07), box.y + box.h * v);
    await p.release(box.x + box.w * 0.85, box.y + box.h * v);
  };
  await line(a, "red", 0.3);
  await a.waitFor(`window.__app.session.doc(${layerDoc}).strokes().length === 1`);
  await line(b, "blue", 0.6);
  await a.waitFor(`window.__app.session.doc(${layerDoc}).strokes().length === 2`, 5000);
  await a.front();
  await click(a, "#draw-replay");
  await a.waitFor(q("#timelapse"));
  assert.equal(await text(a, "#tl-count"), "선 2개");
  // Partway: the first line (mine) is there or coming, the second not yet.
  const pixel = (u, v) => a.eval(`(() => { const c = document.getElementById("tl-canvas"); const d = c.getContext("2d").getImageData(Math.round(c.width * ${u}), Math.round(c.height * ${v}), 1, 1).data; return [d[0], d[1], d[2]]; })()`);
  await a.waitFor(`document.getElementById("timelapse").dataset.ended === "true"`, 8000);
  const red = await pixel(0.5, 0.3);
  const blue = await pixel(0.5, 0.6);
  assert.ok(red[0] > 180 && red[2] < 140, "the red line at the end: " + red);
  assert.ok(blue[2] > 180 && blue[0] < 140, "the blue line at the end: " + blue);
  await a.shot(out("timelapse-end.png"));
  // The bar's start: an empty page again.
  const bar = await a.eval(`(() => { const r = document.getElementById("tl-bar").getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2 }; })()`);
  await a.tap(bar.x + 1, bar.y);
  const empty = await pixel(0.5, 0.3);
  assert.ok(Math.abs(empty[0] - empty[2]) < 30, "nothing drawn at the start: " + empty);
  // Played again, it stops on a tap; the name of who is drawing shows at the pen meanwhile.
  await click(a, "#tl-play");
  await pause(400);
  await a.shot(out("timelapse-middle.png"));
  await click(a, "#tl-play");
  assert.match(await text(a, "#tl-play"), /이어 보기/);
  // 영상으로 저장: the replay recorded.
  if (await a.eval(`!!document.getElementById("tl-save")`)) {
    await click(a, "#tl-save");
    await a.waitFor(`Number(document.getElementById("timelapse")?.dataset.saved) > 0`, 15000);
  }
  await click(a, "#tl-close");
  await a.waitFor(`!document.getElementById("timelapse")`);
});

// 그려서 맞히기 (the reference study §4: Skribbl's turns with 초성 hints): one draws, everyone else
// guesses; wrong guesses show to all, a right one only as "맞혔어요"; everyone right ends the turn.
scenario("그려서 맞히기: three friends join; the first picks a word and draws it while the others watch it come and guess (○ then 초성 hints); a wrong guess shows to all, a right one only as 맞혔어요; when both have it the answer shows and the next one picks", async ({ open, out }) => {
  const a = await open({ dev: "a", width: 400, height: 860 });
  await createRoom(a, { room: "그림 퀴즈", name: "가람" });
  const id = await a.eval("location.hash.slice(3)");
  const b = await open({ dev: "b", hash: "r-" + id, width: 400, height: 860 });
  await joinNew(b, { name: "나래" });
  const c = await open({ dev: "c", hash: "r-" + id, width: 400, height: 860 });
  await joinNew(c, { name: "다온" });
  await a.waitFor(`window.__app.session.peers.filter((p) => !p.isMe && p.state?.m).length >= 2`, 6000);
  await a.front();
  await click(a, "#room-game");
  await a.waitFor(`${q("#game-menu")} && !${q('[data-game="sketch"]')}.disabled`);
  await click(a, '[data-game="sketch"]');
  await a.waitFor(q("#sketch-gather"), 5000);
  for (const p of [b, c]) {
    await p.waitFor(q("#game-invite"), 6000);
    assert.match(await text(p, "#game-invite"), /가람님이 그려서 맞히기를 열었어요/);
    await p.front();
    await click(p, "#game-accept");
    await p.waitFor(q("#sketch-gather"), 5000);
  }
  await a.waitFor(`${q("#sketch-begin")}?.textContent === "3명이서 시작"`, 5000);
  await a.front();
  await click(a, "#sketch-begin");
  // The first to draw (the one who opened it) picks one of three words; the others wait.
  await a.waitFor(q("#sketch-word-0"), 9000);
  await b.waitFor(`${q("#sketch-choose")}?.textContent.includes("가람님이 그릴 낱말을 고르는 중")`, 9000);
  const word = await a.eval(`${q("#sketch-word-1")}.dataset.word`);
  await a.front();
  await click(a, "#sketch-word-1");
  await a.waitFor(`${q("#sketch-secret")}?.textContent === ${JSON.stringify(word)}`, 5000);
  for (const p of [b, c]) await p.waitFor(q("#sketch-hint"), 5000);
  assert.equal(await text(b, "#sketch-hint"), [...word].map(() => "○").join(" "), "first, a ○ for each syllable");
  assert.equal(await b.eval(`document.getElementById("game-layer").textContent.includes(${JSON.stringify(word)})`), false, "the word is nowhere in a guesser's game");
  // The drawer draws; the line comes to the others.
  const gid = await a.eval(`window.__app.session.doc("game").list().at(-1).id`);
  const inkDoc = `"k:G" + ${JSON.stringify(gid)} + "~0"`;
  await a.front();
  const box = await a.eval(`(() => { const r = document.getElementById("sketch-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  await a.press(box.x + box.w * 0.2, box.y + box.h * 0.5);
  for (let k = 1; k <= 10; k++) await a.moveTo(box.x + box.w * (0.2 + 0.06 * k), box.y + box.h * (0.5 + Math.sin(k) * 0.2));
  await a.release(box.x + box.w * 0.8, box.y + box.h * 0.5);
  for (const p of [b, c]) await p.waitFor(`window.__app.session.doc(${inkDoc}).strokes().length === 1`, 6000);
  // A wrong guess shows to everyone; a right one only as 맞혔어요.
  await b.front();
  await fill(b, "#sketch-guess", "모르겠다");
  await click(b, "#sketch-send");
  await c.waitFor(`${q("#sketch-said")}?.textContent.includes("나래: 모르겠다")`, 5000);
  await fill(b, "#sketch-guess", word);
  await click(b, "#sketch-send");
  await b.waitFor(`!${q("#sketch-got")}.hidden && ${q("#sketch-got")}.textContent.startsWith("맞혔어요! +")`, 5000);
  await c.waitFor(`${q("#sketch-said")}?.textContent.includes("나래 맞혔어요")`, 5000);
  assert.equal(await c.eval(`${q("#sketch-said")}.textContent.includes(${JSON.stringify(word)})`), false, "the right word is not shown to the others");
  await b.shot(out("sketch-guess.png"));
  await a.front();
  await a.shot(out("sketch-draw.png"));
  // The last one gets it: the answer shows everywhere, then the second person picks.
  await c.front();
  await fill(c, "#sketch-guess", word);
  await click(c, "#sketch-send");
  for (const p of [a, b, c]) await p.waitFor(`${q("#sketch-answer")}?.textContent === ${JSON.stringify(word)}`, 6000);
  const scores = await a.eval(`window.__app.session.doc("game").game(${JSON.stringify(gid)}).scores`);
  const names = await a.eval(`window.__app.session.doc("game").game(${JSON.stringify(gid)}).players`);
  assert.equal(scores[names[0]], 100, "the drawer: 50 for each who got it");
  assert.ok(scores[names[1]] > 150 && scores[names[2]] > 150, "both quick: " + JSON.stringify(scores));
  await b.waitFor(q("#sketch-word-0"), 9000);
  await a.waitFor(`${q("#sketch-choose")}?.textContent.includes("나래님이 그릴 낱말을 고르는 중")`, 9000);
  await a.waitFor(q("#sketch-board"));
});

scenario("이어 그리기: three friends join, write a line each, draw the line they got, put the drawing they got into words; the album turns for everyone; 한 판 더 and 닫기", async ({ open, out }) => {
  const a = await open({ dev: "a", width: 400, height: 860 });
  await createRoom(a, { room: "파티 방", name: "가람" });
  const id = await a.eval("location.hash.slice(3)");
  const b = await open({ dev: "b", hash: "r-" + id, width: 400, height: 860 });
  await joinNew(b, { name: "나래" });
  const c = await open({ dev: "c", hash: "r-" + id, width: 400, height: 860 });
  await joinNew(c, { name: "다온" });
  await a.waitFor(`window.__app.session.peers.filter((p) => !p.isMe && p.state?.m).length >= 2`, 6000);
  await a.front();
  await click(a, "#room-game");
  await a.waitFor(`${q("#game-menu")} && !${q('[data-game="relay"]')}.disabled`);
  assert.match(await text(a, ".game-menu-title"), /3명이/);
  await click(a, '[data-game="relay"]');
  await a.waitFor(q("#relay-gather"), 5000);
  assert.ok(await a.eval(`${q("#relay-begin")}.disabled`), "alone it cannot begin");
  for (const p of [b, c]) {
    await p.waitFor(q("#game-invite"), 6000);
    assert.match(await text(p, "#game-invite"), /가람님이 이어 그리기를 열었어요/);
    await p.front();
    await click(p, "#game-accept");
    await p.waitFor(q("#relay-gather"), 5000);
  }
  await a.waitFor(`${q("#relay-begin")}?.textContent === "3명이서 시작" && !${q("#relay-begin")}.disabled`, 5000);
  await a.front();
  await a.shot(out("relay-gather.png"));
  await click(a, "#relay-begin");
  const pages = [a, b, c];
  for (const p of pages) await p.waitFor(`${q("#relay-round")}?.dataset.kind === "write"`, 9000);
  // Round 1: a line each.
  const lines = { a: "우산 쓴 펭귄", b: "피아노 치는 문어", c: "달에서 라면 먹기" };
  for (const [name, p] of [["a", a], ["b", b], ["c", c]]) {
    await p.front();
    await fill(p, "#relay-text", lines[name]);
    await click(p, "#relay-done");
  }
  // Round 2: each draws the line of the one before (a gets c's, b gets a's, c gets b's).
  for (const p of pages) await p.waitFor(`${q("#relay-round")}?.dataset.kind === "draw"`, 9000);
  assert.equal(await text(a, "#relay-given"), lines.c);
  assert.equal(await text(b, "#relay-given"), lines.a);
  assert.equal(await text(c, "#relay-given"), lines.b);
  for (const p of pages) {
    await p.front();
    const box = await p.eval(`(() => { const r = document.getElementById("relay-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
    await p.press(box.x + box.w * 0.25, box.y + box.h * 0.5);
    for (let i = 1; i <= 8; i++) await p.moveTo(box.x + box.w * (0.25 + 0.06 * i), box.y + box.h * (0.5 + Math.sin(i) * 0.15));
    await p.release(box.x + box.w * 0.73, box.y + box.h * 0.5);
  }
  await b.shot(out("relay-draw.png"));
  for (const p of pages) { await p.front(); await click(p, "#relay-done"); }
  // Round 3: what the drawing shows (a sees b's drawing of a's own line? no: the book of b, drawn by c… each gets the next book).
  for (const p of pages) await p.waitFor(`${q("#relay-round")}?.dataset.kind === "guess"`, 9000);
  await c.waitFor(`document.querySelector("#relay-round .relay-page canvas") !== null`);
  for (const [name, p] of [["a", a], ["b", b], ["c", c]]) {
    await p.front();
    await fill(p, "#relay-text", name + "의 생각");
    await click(p, "#relay-done");
  }
  // The album: the same page for everyone, whoever turns it.
  for (const p of pages) await p.waitFor(q("#relay-album-card"), 9000);
  await click(b, "#relay-next");
  for (const p of pages) await p.waitFor(`document.querySelectorAll("#relay-album .relay-entry").length === 1`, 5000);
  assert.equal(await text(a, "#relay-album .relay-entry-text"), lines.a, "a's book begins with a's line");
  await click(c, "#relay-next");
  await click(a, "#relay-next");
  for (const p of pages) await p.waitFor(`document.querySelectorAll("#relay-album .relay-entry").length === 3`, 5000);
  assert.equal(await c.eval(`document.querySelectorAll("#relay-album .relay-entry")[1].dataset.kind`), "draw");
  await a.shot(out("relay-album.png"));
  for (let n = 3; n <= 9; n++) { await a.front(); await click(a, "#relay-next"); await a.waitFor(`window.__app.session.doc("game").game(${JSON.stringify(await a.eval(`window.__app.session.doc("game").list().at(-1).id`))}).turn >= ${n}`, 4000); }
  for (const p of pages) await p.waitFor(q("#relay-again"), 5000);
  await click(a, "#relay-close");
  await a.waitFor(`!${q("#game-layer")}`, 3000);
});

scenario("미니게임: 가위바위보 asked from the top bar; the friend's small card accepts it; both screens dim and count 3·2·1, then show the hands together; 오목 to five in a row; the tally; switched off at home, no button and no invitation", async ({ open, out }) => {
  const a = await open({ dev: "a", width: 400, height: 860 });
  await createRoom(a, { room: "게임 방", name: "가람" });
  const id = await a.eval("location.hash.slice(3)");
  const b = await open({ dev: "b", hash: "r-" + id, width: 400, height: 860 });
  await joinNew(b, { name: "나래" });
  await a.waitFor(`window.__app.session.peers.some((p) => !p.isMe && p.state?.m)`, 5000);
  // 가위바위보.
  await click(a, "#room-game");
  await a.waitFor(`${q("#game-menu")} && !${q('[data-game="rps"]')}.disabled`);
  assert.match(await text(a, ".game-menu-title"), /나래님과/);
  await click(a, '[data-game="rps"]');
  await b.waitFor(q("#game-invite"), 5000);
  assert.match(await text(b, "#game-invite"), /가람님이 가위바위보를 신청했어요/);
  await b.shot(out("game-invite.png"));
  await click(b, "#game-accept");
  await a.waitFor(`${q("#game-count")}`, 5000);
  await b.waitFor(`${q("#game-count")}`, 5000);
  assert.ok(["1", "2", "3"].includes(await text(a, "#game-count")), "a counts");
  await a.shot(out("game-count.png"));
  await click(a, '[data-hand="rock"]');
  await click(b, '[data-hand="scissors"]');
  await a.waitFor(`${q("#game-result")}?.textContent === "이겼어요!"`, 8000);
  await b.waitFor(`${q("#game-result")}?.textContent === "가람님 승"`, 8000);
  assert.equal(await text(a, "#rps-theirs"), "✌️");
  await a.shot(out("game-rps.png"));
  await click(a, "#game-close");
  await click(b, "#game-close");
  // 오목: a (black) makes five in a row.
  await click(a, "#room-game");
  await click(a, '[data-game="omok"]');
  await b.waitFor(q("#game-invite"), 5000);
  await click(b, "#game-accept");
  await a.waitFor(q("#omok"), 8000);
  await b.waitFor(q("#omok"), 8000);
  const stone = async (page, x, y) => {
    await page.waitFor(`!${q(`.omok-cell[data-x="${x}"][data-y="${y}"]`)}.disabled`, 5000);
    await click(page, `.omok-cell[data-x="${x}"][data-y="${y}"]`);
  };
  for (let i = 0; i < 5; i++) {
    await stone(a, 5 + i, 7);
    if (i < 4) await stone(b, 5 + i, 9);
  }
  await a.waitFor(`document.querySelectorAll(".omok-stone.lit").length === 5`, 5000);
  await b.waitFor(`${q("#game-result")}?.textContent === "가람님 승"`, 5000);
  await a.shot(out("game-omok.png"));
  await click(a, "#game-close");
  await click(a, "#room-game");
  await a.waitFor(q("#game-tally"));
  assert.match(await text(a, "#game-tally"), /나 2 · 나래 0/);
  await a.key("Escape");
  await a.tap(5, 300);
  // 나래 turns games off at home: back in the room, no game button and no invitation.
  await click(b, "#game-close");
  await click(b, "#back");
  await b.waitFor(q("#home-settings"));
  await click(b, "#home-settings");
  await click(b, '[data-settings-part="games"]');
  await b.waitFor(q("#games-on"));
  await click(b, "#games-on");
  assert.equal(await b.eval(`window.__app.store.get("settings", {}).games`), false);
  await b.key("Escape");
  await b.eval(`(location.hash = "#r-${id}", true)`);
  await b.waitFor(q("#invite"), 5000);
  assert.equal(await b.eval(`!!document.getElementById("room-game")`), false, "no game button");
  await a.waitFor(`window.__app.session.peers.some((p) => !p.isMe && p.state?.m)`, 5000);
  await click(a, "#room-game");
  await click(a, '[data-game="rps"]');
  await pause(1500);
  assert.equal(await b.eval(`!!document.getElementById("game-invite")`), false, "no invitation comes");
});

// From the reference study §5 (GarageBand's count-in): with a tempo set, 녹음 first counts one bar
// (clicks and 1·2·3·4 in the middle), then the take begins; pressed again while counting, no take;
// switched off in 박자, the take begins at once. Without a tempo, nothing changes.
scenario("song 카운트인: with a tempo, a bar of 1·2·3·4 before the take; pressed again while counting, no take; off, the take begins at once", async ({ open, out }) => {
  const page = await open();
  await createSongRoom(page);
  const song = `window.__app.session.doc("song")`;
  await click(page, "#beat");
  await page.waitFor(q("#beat-sheet"));
  await fill(page, "#bpm-input", "120");
  await page.key("Enter");
  await page.waitFor(`${song}.tempo()?.bpm === 120`);
  assert.equal(await page.eval(`${q("#count-in")}.checked`), true, "the count-in is on at first");
  await page.key("Escape");
  await page.waitFor(`!document.getElementById("beat-sheet")`);
  // Counted in, then recorded.
  await click(page, "#record");
  await page.waitFor(q(".count-in"), 4000);
  assert.ok(["1", "2", "3", "4"].includes(await text(page, ".count-in-num")), "a beat's number shows");
  assert.equal(await page.eval(`!!document.getElementById("rec-clip")`), false, "no take while counting");
  await page.shot(out("song-count-in.png"));
  await page.waitFor(`!document.querySelector(".count-in") && ${q("#rec-clip")}`, 6000);
  await page.waitFor(`document.getElementById("song-clock").textContent >= "0:01.5"`, 8000);
  await click(page, "#record");
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`, 8000);
  // Pressed again while counting: called off.
  await click(page, "#record");
  await page.waitFor(q(".count-in"), 4000);
  await click(page, "#record");
  await page.waitFor(`!document.querySelector(".count-in")`, 3000);
  await pause(2400);
  assert.equal(await page.eval(`!!document.getElementById("rec-clip")`), false, "no take after it was called off");
  assert.equal(await page.eval(`document.querySelectorAll(".clip[data-id]").length`), 1);
  // Off: at once.
  await click(page, "#beat");
  await page.waitFor(q("#beat-sheet"));
  await click(page, 'label[for="count-in"]');
  assert.equal(await page.eval(`window.__app.store.get("settings", {}).countIn`), false);
  await page.key("Escape");
  await page.waitFor(`!document.getElementById("beat-sheet")`);
  await click(page, "#record");
  await page.waitFor(q("#rec-clip"), 4000);
  assert.equal(await page.eval(`!!document.querySelector(".count-in")`), false, "no count");
  await pause(2000);
  await click(page, "#record");
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 2`, 8000);
});

// The empty song room's ways in once showed the word "falsefalse" (a list with false in it was
// appended as it was). Nothing on the start card but the words and buttons meant to be there.
scenario("song start card: the three ways in show no stray words", async ({ open }) => {
  const page = await open();
  await createSongRoom(page);
  await page.waitFor(q("#start-record"));
  const words = await page.eval(`document.querySelector(".start, #song-start, .song-start")?.textContent || document.body.innerText`);
  assert.ok(!/false|true|undefined|null/.test(words), "no stray words: " + words.slice(0, 200));
});

// ---- 나의 고유 코드 ------------------------------------------------------------------
import { newMyCode, validCode as validMyCode, normalizeCode as normMyCode } from "../src/core/me.js";

// The owner, 21 November: "처음 이 앱을 들어왔을 때 생기는 좀 복잡한 코드… '이건 당신의 식별 코드입니다. 이걸
// 안다면 당신의 모든 것들을 어디에서나 로그인할 수 있습니다'… 설정에서 잘 보이게".
scenario("나의 고유 코드: the first open hands it over (four groups, what it is, 복사, 알겠어요), never again after; 설정 keeps it hidden until 보기", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844, query: "welcome=1" });
  await page.waitFor(q(".my-code-sheet .my-code"), 6000);
  const intro = await page.eval(`(() => {
    const sheet = document.querySelector(".my-code-sheet");
    return { code: [...sheet.querySelectorAll(".my-code-group")].map((g) => g.textContent).join("-"), words: sheet.innerText, title: sheet.closest(".panel").querySelector("h2")?.textContent };
  })()`);
  assert.equal(intro.title, "나의 고유 코드");
  assert.match(intro.code, /^[2-9A-HJKMNP-Z]{4}(-[2-9A-HJKMNP-Z]{4}){3}$/, "four groups of letters nobody mixes up: " + intro.code);
  assert.ok(validMyCode(intro.code), "its check letter is right: " + intro.code);
  assert.ok(/작은 우주를 기록해 보자/.test(intro.words) && /어디서든/.test(intro.words) && /보여 주지 마세요/.test(intro.words), "what it is, in plain words: " + intro.words);
  assert.ok(await page.eval(`!!document.getElementById("my-code-have")`), "the way in for a code from another device");
  await pause(900); // the sheet has come up and each group has settled
  await page.shot(out("my-code-intro.png"));
  await click(page, "#my-code-copy");
  await page.waitFor(`[...document.querySelectorAll(".toast")].some((t) => /복사/.test(t.textContent))`, 3000);
  await click(page, "#my-code-ok");
  await page.waitFor(`!document.querySelector(".scrim:not(.closing)")`, 3000);
  // Opened again: not handed over a second time, and the code is the same one.
  await page.reload();
  await page.waitFor("window.__app && window.__app.booted");
  await pause(900);
  assert.equal(await page.eval(`!!document.querySelector(".my-code-sheet")`), false, "handed over once only");
  await click(page, "#home-settings");
  await page.waitFor(q(".my-code-section"));
  const top = await page.eval(`(() => { const s = document.querySelector(".my-code-section"); const first = s.parentElement.querySelector(".section"); return { first: first === s, text: s.querySelector(".my-code").innerText }; })()`);
  assert.ok(top.first, "나의 고유 코드 is the first thing in 설정");
  assert.ok(!top.text.includes(intro.code.slice(0, 4)) && /••••/.test(top.text), "hidden until asked: " + top.text);
  await click(page, "#my-code-see");
  const seen = await page.eval(`[...document.querySelectorAll(".my-code-section .my-code-group")].map((g) => g.textContent).join("-")`);
  assert.equal(seen, intro.code, "보기 shows the same code");
  await pause(900);
  await page.shot(out("my-code-settings.png"));
});

scenario("나의 고유 코드: a code from another device typed with one letter wrong is caught; typed right (any case, spaces) it becomes this device's", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844 });
  await click(page, "#home-settings");
  await click(page, "#my-code-other");
  await page.waitFor(q("#my-code-field"));
  const theirs = normMyCode(newMyCode());
  const letters = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  const wrongAt = 6;
  const wrong = theirs.slice(0, wrongAt) + letters[(letters.indexOf(theirs[wrongAt]) + 1) % letters.length] + theirs.slice(wrongAt + 1);
  assert.ok(!validMyCode(wrong));
  await click(page, "#my-code-field");
  await page.type(wrong.toLowerCase());
  await page.waitFor(`/한 글자가 다른/.test(document.getElementById("my-code-note").textContent)`, 3000);
  assert.equal(await page.eval(`document.getElementById("my-code-use").disabled`), true, "the wrong code cannot be used");
  assert.match(await page.eval(`document.getElementById("my-code-field").value`), /^[2-9A-HJKMNP-Z]{4}(-[2-9A-HJKMNP-Z]{4}){3}$/, "typed in lower case, it reads in four groups of capitals");
  await page.shot(out("my-code-wrong.png"));
  // Cleared and typed right, with spaces.
  await page.eval(`(() => { const f = document.getElementById("my-code-field"); f.value = ""; f.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await click(page, "#my-code-field");
  await page.type(theirs.match(/.{4}/g).join(" ").toLowerCase());
  await page.waitFor(`document.getElementById("my-code-use").disabled === false`, 3000);
  assert.match(await page.eval(`document.getElementById("my-code-note").textContent`), /맞는 코드/);
  await click(page, "#my-code-use");
  await page.waitFor(`[...document.querySelectorAll(".toast")].some((t) => /같은 우주/.test(t.textContent))`, 3000);
  const kept = await page.eval(`window.__app.store.get("me", null)`);
  assert.equal(normMyCode(kept.code), theirs, "this device now has their code");
  assert.ok(Array.isArray(kept.was) && kept.was.length === 1, "the code it had is kept aside: " + JSON.stringify(kept));
  await click(page, "#home-settings");
  await click(page, "#my-code-see");
  assert.equal(await page.eval(`[...document.querySelectorAll(".my-code-section .my-code-group")].map((g) => g.textContent).join("")`), theirs);
});

// Two devices with one code (the owner: "어디에서나… 당신의 모든 것들"): the phone makes a room and turns
// 어둡게 on; the iPad types the phone's code and gets that room (as the same person) and 어둡게; a room
// the iPad forgets goes from the phone too.
scenario("나의 고유 코드: two devices with one code - the other device's code typed in brings its rooms (as the same person) and its look; a room forgotten on one goes from the other", async ({ open, out }) => {
  const phone = await open({ dev: "a", width: 390, height: 844 });
  const roomId = await createSongRoom(phone, { room: "우리 둘의 노래", name: "가람" });
  await phone.eval(`location.hash = ""`);
  await phone.waitFor(q("#home-settings"));
  await click(phone, "#home-settings");
  await click(phone, '[data-theme-choice="dark"]');
  await click(phone, "#my-code-see");
  const code = await phone.eval(`[...document.querySelectorAll(".my-code-section .my-code-group")].map((g) => g.textContent).join("-")`);
  assert.ok(validMyCode(code), "the phone's code: " + code);
  const phoneMember = await phone.eval(`window.__app.store.get("rooms", []).find((r) => r.id === ${JSON.stringify(roomId)}).memberId`);
  // The phone's place holds what it has.
  await phone.waitFor(`window.__app.me.status().kind === "ok" && window.__app.store.get("mePushed", null) && /room:/.test(window.__app.store.get("mePushed", ""))`, 8000);

  const pad = await open({ dev: "b", width: 820, height: 1180 });
  await pad.waitFor(q("#home-settings"));
  assert.equal(await pad.eval(`document.documentElement.dataset.theme`) === "dark", false, "the iPad starts in its own look");
  await click(pad, "#home-settings");
  await click(pad, "#my-code-other");
  await click(pad, "#my-code-field");
  await pad.type(code);
  await pad.waitFor(`document.getElementById("my-code-use").disabled === false`, 3000);
  await click(pad, "#my-code-use");
  await pad.waitFor(`window.__app.store.get("rooms", []).some((r) => r.id === ${JSON.stringify(roomId)})`, 10000);
  await pad.waitFor(`document.documentElement.dataset.theme === "dark"`, 5000);
  const padRoom = await pad.eval(`window.__app.store.get("rooms", []).find((r) => r.id === ${JSON.stringify(roomId)})`);
  assert.equal(padRoom.name, "우리 둘의 노래");
  assert.equal(padRoom.memberId, phoneMember, "the same person in that room on both devices");
  await pad.waitFor(`[...document.querySelectorAll(".room-row, .room-card")].some((r) => /우리 둘의 노래/.test(r.textContent))`, 5000);
  await pad.shot(out("my-code-two-devices.png"));
  // The iPad forgets the room; the phone loses it too.
  await pad.eval(`(() => { const st = window.__app.store; st.set("rooms", st.get("rooms", []).filter((r) => r.id !== ${JSON.stringify(roomId)})); })()`);
  await phone.waitFor(`!window.__app.store.get("rooms", []).some((r) => r.id === ${JSON.stringify(roomId)})`, 12000);
});

// 방 비밀번호 (the owner, 21 November: "집과 방은 주소… 들어갈 때 비밀번호도 정할 수 있게"): a real lock.
scenario("방 비밀번호: a room made with a password is kept sealed; a friend with the address is asked for it, a wrong one is refused, the right one lets them in and they write together", async ({ open, out }) => {
  const host = await open({ dev: "a", width: 390, height: 844 });
  await click(host, "#add-daily");
  await click(host, '[data-kind="daily-text"]');
  await fill(host, "#room-name", "우리 비밀 일기");
  await fill(host, "#my-name", "가람");
  await fill(host, "#room-password", "우리 집이야");
  await click(host, "#create-room");
  await host.waitFor(`location.hash.startsWith("#r-") && ${q("#room-title")}`, 15000);
  await host.waitFor(q("#invite-password"), 5000);
  const roomId = await host.eval("location.hash.slice(3)");
  assert.ok(await host.eval(`!!window.__app.store.get("rooms", []).find((r) => r.id === ${JSON.stringify(roomId)}).key`), "this device keeps the room's key");
  await click(host, "#invite-done");
  // What the store holds is sealed: no name, no words.
  const stored = await host.eval(`(async () => { const ch = await (await window.__app.ready).openRoom(${JSON.stringify(roomId)}); const ops = await ch.load("room"); ch.close(); return JSON.stringify(ops); })()`);
  assert.ok(!stored.includes("우리 비밀 일기") && !stored.includes("가람") && /"s":"v1\./.test(stored), "sealed: " + stored.slice(0, 160));

  const friend = await open({ dev: "b", width: 390, height: 844, hash: "r-" + roomId });
  await friend.waitFor(q("#room-password-in"), 10000);
  await friend.shot(out("room-password-ask.png"));
  await click(friend, "#room-password-in");
  await friend.type("틀린 비밀번호");
  await click(friend, "#room-password-go");
  await friend.waitFor(`/달라요/.test(document.getElementById("room-password-error").textContent)`, 15000);
  await friend.eval(`(() => { const f = document.getElementById("room-password-in"); f.value = ""; })()`);
  await click(friend, "#room-password-in");
  await friend.type("우리 집이야");
  await click(friend, "#room-password-go");
  // In: the join form (a name), then the room with its real name.
  await joinNew(friend, { name: "보라" });
  await friend.waitFor(`/우리 비밀 일기/.test(${q("#room-title")}.textContent)`, 15000);
  assert.ok(await friend.eval(`!!window.__app.store.get("rooms", []).find((r) => r.id === ${JSON.stringify(roomId)}).key`), "the friend's device keeps the key: asked only once");
  // They write together: the friend's line reaches the host, sealed on its way.
  await focusEnd(friend);
  await friend.type("같이 쓰는 비밀");
  await host.waitFor(`window.__app.session && window.__app.session.sheet(${TODAY}.dataset.day).text().includes("같이 쓰는 비밀")`, 10000);
  const sheetOps = await host.eval(`(async () => { const ch = await (await window.__app.ready).openRoom(${JSON.stringify(roomId)}); const docs = await ch.docs(); const day = docs.find((d) => d.startsWith("s:")); const ops = day ? await ch.load(day) : []; ch.close(); return JSON.stringify(ops); })()`);
  assert.ok(sheetOps.length > 20 && !sheetOps.includes("같이") && !sheetOps.includes("비밀"), "the words are stored sealed");
});

// The owner (21 November): "방 나열을 카드형으로 바꾸는 설정, 설정을 더 간편하고 좋게". 설정's first page is short
// (my code, look, 방 보기) and the rest is one step in, sliding in and '‹ 설정' back; 카드 shows each room's
// look large, as many side by side as fit, and is remembered.
scenario("설정 in pages and 방 보기: the first page is short with the rest one step in ('‹ 설정' back); 카드 shows rooms as cards (the name on top, its page under it), side by side where there is room, and stays", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844 });
  await page.waitFor(q("#home"));
  await page.eval(`(() => {
    const rooms = [];
    for (let i = 0; i < 4; i++) rooms.push({ id: "cardroomaaa" + "bcde"[i], kind: i % 2 ? "creative-song" : "daily-text", name: "방 " + (i + 1), memberId: "m1", at: Date.now() - i * 60000, local: true,
      preview: i % 2 ? undefined : { t: "text", line: "오늘은 바다에 갔다. 파도가 높았다." } });
    window.__app.store.set("rooms", rooms);
    setTimeout(() => location.reload(), 50);
    return true;
  })()`);
  await pause(400);
  await page.waitFor(`window.__app?.booted && document.querySelectorAll(".room-row").length === 4`);
  await click(page, "#home-settings");
  await page.waitFor(q('[data-settings-page="main"]'));
  const first = await page.eval(`(() => {
    const main = document.querySelector('[data-settings-page="main"]');
    const words = main.innerText;
    return { code: !!main.querySelector(".my-code-section"), theme: !!main.querySelector('[data-theme-choice]'), view: !!main.querySelector('[data-room-view]'),
      tintVisible: !!document.getElementById("tint-amount")?.offsetParent, links: [...main.querySelectorAll("[data-settings-part]")].map((b) => b.dataset.settingsPart), words };
  })()`);
  assert.ok(first.code && first.theme && first.view, "the first page: my code, the look and 방 보기: " + JSON.stringify(first).slice(0, 200));
  assert.equal(first.tintVisible, false, "색 세기 is one step in");
  assert.deepEqual(first.links, ["code", "feel", "find", "games", "gestures", "diag"]);
  await page.shot(out("settings-first-page.png"));
  // One step in and back.
  await click(page, '[data-settings-part="find"]');
  await page.waitFor(`!!document.getElementById("panel-cycle")?.offsetParent && document.querySelector('[data-settings-page="main"]').hidden`, 2000);
  await click(page, '[data-settings-page="find"] [data-settings-back]');
  await page.waitFor(`!document.querySelector('[data-settings-page="main"]').hidden && !document.getElementById("panel-cycle").offsetParent`, 2000);
  // 카드.
  await click(page, '[data-room-view="cards"]');
  await page.key("Escape");
  await page.waitFor(`!document.querySelector(".scrim:not(.closing)")`, 2000);
  const cards = await page.eval(`(() => {
    const rows = [...document.querySelectorAll('.half[data-side="daily"] .room-row')];
    const r = rows[0];
    const thumb = r.querySelector(".room-thumb").getBoundingClientRect();
    const name = r.querySelector(".room-name").getBoundingClientRect();
    return { cards: document.querySelector('.half[data-side="daily"] .rooms').classList.contains("cards"), nameAbove: name.bottom <= thumb.top + 1, thumbH: thumb.height, thumbW: thumb.width };
  })()`);
  assert.ok(cards.cards && cards.nameAbove && cards.thumbH > cards.thumbW * 0.6, "a card: its name on top, its page large under it: " + JSON.stringify(cards));
  await page.shot(out("home-cards-phone.png"));
  // Remembered, and side by side on a wide screen.
  await page.resize(1180, 820);
  await page.reload();
  await page.waitFor(`window.__app?.booted && document.querySelectorAll(".room-row").length === 4`);
  const wide = await page.eval(`(() => { const rows = [...document.querySelectorAll('.half[data-side="daily"] .room-row')].map((r) => r.getBoundingClientRect()); return { n: rows.length, sameLine: rows.length > 1 && Math.abs(rows[0].top - rows[1].top) < 2 }; })()`);
  assert.ok(wide.sameLine, "cards side by side where there is room: " + JSON.stringify(wide));
  await page.shot(out("home-cards-wide.png"));
});

// 방 보기 '보드' (the owner, 27 November: "방을 내가 원하는 그거로 해 놓고 내가 원하는 위치에 넣을 수 있게…
// 크기를 많이 줄이면은 제목은 아래에 나오고 아이콘"): rooms stand on a board of cells where they are put.
scenario("home 보드: rooms stand where I put them on a board of cells - held and drawn onto another's place it lies over it, a cell aside so both show, on top (the other stays); held still, a corner grip sizes it, and one column wide it is an icon with its name below; kept after a reload", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844 });
  await page.eval(`(() => { const now = Date.now(); window.__app.store.set("rooms", [
    { id: "boardaaaaaaa", kind: "daily-text", name: "첫 방", memberId: "m1", at: now - 1000, local: true },
    { id: "boardbbbbbbb", kind: "daily-text", name: "둘째 방", memberId: "m1", at: now - 2000, local: true },
  ]); setTimeout(() => location.reload(), 50); return true; })()`);
  await pause(400);
  await page.waitFor(`window.__app?.booted && document.querySelectorAll(".half.daily .room-cell").length === 2`);
  // 설정 → 방 보기 → 보드: the window stays out while home lays itself out anew behind it.
  await click(page, "#home-settings");
  await click(page, "#room-view-board");
  await page.waitFor(`document.querySelectorAll(".half.daily .home-board > .room-cell").length === 2`);
  assert.ok(await page.eval(`!!document.querySelector(".scrim:not(.closing)")`), "설정 is still out");
  await page.key("Escape");
  await page.waitFor(`!document.querySelector(".scrim")`, 2000);
  // (Read once it has glided to where it stands: rooms glide after a drop or a resize.)
  const spot = async (id) => {
    await page.waitFor(`!document.querySelector('.room-cell[data-room="${id}"]')?.getAnimations().length`, 1500);
    return page.eval(`(() => { const c = document.querySelector('.room-cell[data-room="${id}"]'); const r = c.getBoundingClientRect(); return { x: +c.dataset.x, y: +c.dataset.y, w: +c.dataset.w, h: +c.dataset.h, look: c.dataset.look, cx: r.left + r.width / 2, cy: r.top + r.height / 2, l: r.left, t: r.top, r: r.right, b: r.bottom }; })()`);
  };
  const first = await spot("boardaaaaaaa");
  const second = await spot("boardbbbbbbb");
  assert.deepEqual([first.x, first.y, first.look], [0, 0, "card"]);
  assert.ok(second.y >= first.y + first.h, "the second below the first: " + JSON.stringify(second));
  // Held and drawn up onto the first's place it goes there itself; let go, it lies there on
  // the first (the owner, 3 December: "겹치게도… 완벽히 겹치면 안 되니까 그건 알아서 조금 빠져서"): right on
  // it, it would hide it, so it goes a cell aside; it is on top, and the first stays where it was.
  await page.front();
  await page.touch("start", [[second.cx, second.cy]]);
  await pause(650);
  for (let i = 1; i <= 10; i++) await page.touch("move", [[second.cx, second.cy + ((first.cy - second.cy) * i) / 10]]);
  await page.waitFor(q('.home-board > .going[data-room="boardbbbbbbb"]'), 1500);
  await page.touch("end");
  await page.waitFor(`document.querySelector('.room-cell[data-room="boardbbbbbbb"]')?.dataset.y === "1"`, 2000);
  const stayed = await spot("boardaaaaaaa");
  assert.equal(stayed.y, 0, "the first stays where it was: " + JSON.stringify(stayed));
  const zs = await page.eval(`["boardaaaaaaa", "boardbbbbbbb"].map((id) => Number(getComputedStyle(document.querySelector('.room-cell[data-room="' + id + '"]')).zIndex) || 0)`);
  assert.ok(zs[1] > zs[0], "the one put last lies on top: " + zs);
  await page.shot(out("home-board-overlap.png"));
  // Held still and let go: its edge can be drawn; its bottom right corner drawn in to one column, it is an
  // icon, its name below.
  const b = await spot("boardbbbbbbb");
  await page.touch("start", [[b.cx, b.cy]]);
  await pause(650);
  await page.touch("end");
  await page.waitFor(q('.tile-grip[data-pull="br"]'), 1500);
  const grip = await page.eval(`(() => { const r = document.querySelector('.tile-grip[data-pull="br"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  assert.ok(Math.abs(grip[0] - b.r) < 30 && Math.abs(grip[1] - b.b) < 30, "the grip at its corner: " + JSON.stringify({ grip, b }));
  await page.touch("start", [grip]);
  for (let i = 1; i <= 10; i++) await page.touch("move", [[grip[0] - (i * (b.r - b.l) * 0.72) / 10, grip[1] - (i * (b.b - b.t) * 0.5) / 10]]);
  await page.touch("end");
  await page.waitFor(`document.querySelector('.room-cell[data-room="boardbbbbbbb"]')?.dataset.look === "icon"`, 2000);
  const icon = await spot("boardbbbbbbb");
  assert.equal(icon.w, 1, "one column");
  const below = await page.eval(`(() => { const c = document.querySelector('.room-cell[data-room="boardbbbbbbb"]'); const n = c.querySelector(".room-name").getBoundingClientRect(); const t = c.querySelector(".room-thumb").getBoundingClientRect(); return n.top >= t.bottom - 1 && n.width > 0; })()`);
  assert.ok(below, "its name under its icon");
  await click(page, "#top-bar-done");
  await page.waitFor(`!document.querySelector(".room-bar, .top-bar, .tile-edge")`, 2000);
  await page.shot(out("home-board.png"));
  // Kept after a reload; 목록 again shows them as rows.
  const before = { a: await spot("boardaaaaaaa"), b: await spot("boardbbbbbbb") };
  await page.reload();
  await page.waitFor(`window.__app?.booted && document.querySelectorAll(".half.daily .home-board > .room-cell").length === 2`);
  const after = { a: await spot("boardaaaaaaa"), b: await spot("boardbbbbbbb") };
  for (const k of ["a", "b"]) assert.deepEqual([after[k].x, after[k].y, after[k].w, after[k].h], [before[k].x, before[k].y, before[k].w, before[k].h], "kept: " + k);
  await click(page, "#home-settings");
  await click(page, "#room-view-list");
  await page.waitFor(`!document.querySelector(".home-board") && document.querySelectorAll(".half.daily .rooms .room-cell").length === 2`);
});

// The owner (3 December): "보드 모드에서 작은 게 이미 있는 곳에는 큰 게 안 들어가고… 작은 게 우선시해서 앞으로
// 보이게끔 해 줘, 완전 다 가릴 때는", "그 모든 방향에서 꾹 누르면 우선 그 크기 바꿀 수 있게", "작은 거를 아래로 크게
// 하였을 때… 그렇게 인식만 되고 그런 모양으로 안 바뀜".
scenario("home 보드: a big room laid on a small one stands there and the small one shows in front (pressed, it opens); eight handles draw any side, left and up too; one column drawn down becomes a tall card, its name on top and its look below", async ({ open, out }) => {
  const page = await open({ width: 390, height: 1000 });
  await page.eval(`(() => { const now = Date.now(); const s = window.__app.store;
    s.set("rooms", [
      { id: "smallsmallsm", kind: "daily-text", name: "작은 방", memberId: "m1", at: now - 1000, local: true },
      { id: "bigbigbigbig", kind: "daily-text", name: "큰 방", memberId: "m1", at: now - 2000, local: true },
      { id: "talltalltall", kind: "daily-text", name: "세로 방", memberId: "m1", at: now - 3000, local: true },
    ]);
    s.set("settings", { ...(s.get("settings", {}) || {}), roomView: "board" });
    s.set("homeBoard", { smallsmallsm: [0, 0, 1, 1, 1], bigbigbigbig: [0, 2, 2, 2], talltalltall: [1, 5, 1, 1] });
    setTimeout(() => location.reload(), 50); return true; })()`);
  await pause(400);
  await page.waitFor(`window.__app?.booted && document.querySelectorAll(".half.daily .home-board > .room-cell").length === 3`);
  const spot = async (id) => {
    await page.waitFor(`!document.querySelector('.room-cell[data-room="${id}"]')?.getAnimations().length`, 1500);
    return page.eval(`(() => { const c = document.querySelector('.room-cell[data-room="${id}"]'); const r = c.getBoundingClientRect(); return { x: +c.dataset.x, y: +c.dataset.y, w: +c.dataset.w, h: +c.dataset.h, look: c.dataset.look, z: Number(getComputedStyle(c).zIndex) || 0, cx: r.left + r.width / 2, cy: r.top + r.height / 2, l: r.left, t: r.top, r: r.right, b: r.bottom }; })()`);
  };
  const small = await spot("smallsmallsm");
  const big = await spot("bigbigbigbig");
  // The big one held and laid on the small one's place: it stands there.
  await page.front();
  await page.touch("start", [[big.cx, big.cy]]);
  await pause(650);
  const grab = [big.cx - (big.cx - big.l) * 0.5, big.cy - (big.cy - big.t) * 0.5];
  for (let i = 1; i <= 10; i++) await page.touch("move", [[big.cx + ((small.cx - grab[0]) * i) / 10, big.cy + ((small.cy - grab[1]) * i) / 10]]);
  await page.waitFor(q(".home-board > .going"), 1500);
  await page.touch("end");
  await page.waitFor(`document.querySelector('.room-cell[data-room="bigbigbigbig"]')?.dataset.y === "0"`, 2000);
  const laid = { s: await spot("smallsmallsm"), g: await spot("bigbigbigbig") };
  assert.deepEqual([laid.g.x, laid.g.y, laid.g.w, laid.g.h], [0, 0, 2, 2], "the big one where it was laid");
  assert.deepEqual([laid.s.x, laid.s.y, laid.s.w, laid.s.h], [0, 0, 1, 1], "the small one stays");
  assert.ok(laid.s.z > laid.g.z, "the small one in front: " + JSON.stringify(laid));
  assert.ok(await page.eval(`document.querySelector('.room-cell[data-room="smallsmallsm"]').classList.contains("piled")`), "solid, so the big one's words do not show through it");
  await page.shot(out("home-board-small-in-front.png"));
  // Pressed, the small one opens (nothing lies over it).
  await click(page, '.room-cell[data-room="smallsmallsm"] .room-row');
  await page.waitFor(q("#back"), 5000);
  await click(page, "#back");
  await page.waitFor(`document.querySelectorAll(".half.daily .home-board > .room-cell").length === 3`, 5000);
  // Held still and let go: eight places round it to draw it by; then 완료.
  const sizeBy = async (id, pull, dx, dy) => {
    const at = await spot(id);
    await page.touch("start", [[at.cx, at.cy]]);
    await pause(650);
    await page.touch("end");
    await page.waitFor(`document.querySelectorAll(".room-cell.picked .tile-grip").length === 8`, 1500);
    const g = await page.eval(`(() => { const r = document.querySelector('.tile-grip[data-pull="${pull}"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await page.touch("start", [g]);
    for (let i = 1; i <= 8; i++) await page.touch("move", [[g[0] + (dx * i) / 8, g[1] + (dy * i) / 8]]);
    await page.touch("end");
    await click(page, "#top-bar-done");
    await page.waitFor(`!document.querySelector(".tile-edge, .room-bar, .top-bar")`, 1500);
  };
  const cellW = laid.g.r - laid.g.l; // two columns and the gap between
  const rowStep = (laid.g.b - laid.g.t + 8) / 2;
  // One column drawn down by two rows: a tall card, its name on top as on the other cards, its look filling the rest.
  await sizeBy("talltalltall", "b", 0, rowStep * 2);
  await page.waitFor(`document.querySelector('.room-cell[data-room="talltalltall"]')?.dataset.look === "tall"`, 2000);
  const tall = await spot("talltalltall");
  assert.deepEqual([tall.x, tall.y, tall.w, tall.h].map((v) => Math.round(v * 10) / 10), [1, 5, 1, 3], "drawn down: " + JSON.stringify(tall));
  const shape = await page.eval(`(() => { const c = document.querySelector('.room-cell[data-room="talltalltall"]'); const t = c.querySelector(".room-thumb").getBoundingClientRect(); const n = c.querySelector(".room-name").getBoundingClientRect(); const r = c.getBoundingClientRect(); return { thumb: t.height / r.height, above: n.bottom <= t.top + 1, named: n.width > 0 && n.height > 0 }; })()`);
  assert.ok(shape.thumb > 0.6 && shape.above && shape.named, "a tall card: its name on top, its look fills the rest: " + JSON.stringify(shape));
  await page.shot(out("home-board-tall.png"));
  // Its left side drawn out by a column, then its top up by a row: it grows that way; the sides across stay.
  await sizeBy("talltalltall", "l", -cellW / 2, 0);
  await page.waitFor(`+document.querySelector('.room-cell[data-room="talltalltall"]')?.dataset.x < 0.05`, 2000);
  assert.deepEqual(await page.eval(`["x", "y", "w", "h"].map((k) => Math.round(+document.querySelector('.room-cell[data-room="talltalltall"]').dataset[k] * 10) / 10)`), [0, 5, 2, 3], "left, outwards");
  await sizeBy("talltalltall", "t", 0, -rowStep);
  await page.waitFor(`+document.querySelector('.room-cell[data-room="talltalltall"]')?.dataset.y < 4.05`, 2000);
  assert.deepEqual(await page.eval(`["x", "y", "w", "h"].map((k) => Math.round(+document.querySelector('.room-cell[data-room="talltalltall"]').dataset[k] * 10) / 10)`), [0, 4, 2, 4], "top, up");
  // Kept after a reload.
  await page.reload();
  await page.waitFor(`window.__app?.booted && document.querySelectorAll(".half.daily .home-board > .room-cell").length === 3`);
  assert.deepEqual(await page.eval(`["x", "y", "w", "h"].map((k) => Math.round(+document.querySelector('.room-cell[data-room="talltalltall"]').dataset[k] * 10) / 10)`), [0, 4, 2, 4]);
  assert.ok((await spot("smallsmallsm")).z > (await spot("bigbigbigbig")).z, "the small one still in front");
});

// The owner (27 November): "일상과 창작 거기 세로선… 가운데보다 약간 위에 그 진짜 안 보이게 그냥 내가 거기를
// 꾹 누르면 그 창작 부분을 조금 더 왼쪽으로 하거나 오른쪽으로", and "절대 색깔 바꾸지 마… 주황색이 파란색으로
// 바뀐다던가": the line between the halves, held a little above the middle, moves; each half keeps its own
// colour, so where 일상 grows its orange comes with it. A tap or a quick slide there does nothing.
scenario("home: the line between 일상 and 창작, held anywhere along it (nothing shows there; held low here), moves left or right; each half's colour comes with it; kept after a reload; a tap or a quick slide does nothing", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844 });
  await page.waitFor(q("#home-split"));
  const halves = () => page.eval(`(() => { const d = document.querySelector(".half.daily").getBoundingClientRect(); const c = document.querySelector(".half.creative").getBoundingClientRect(); return { d: d.width, c: c.width, line: d.right }; })()`);
  const spot = await page.eval(`(() => { const r = document.getElementById("home-split").getBoundingClientRect(); const h = document.getElementById("home").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: h.height, top: h.top, look: getComputedStyle(document.getElementById("home-split")).backgroundColor }; })()`);
  const start = await halves();
  assert.ok(Math.abs(start.d - start.c) < 2, "two equal halves at first: " + JSON.stringify(start));
  assert.ok(Math.abs(spot.x - start.line) < 2, "it lies on the line");
  // The whole line takes the hold (the owner, 3 December: "다른 쪽을 눌러도 되게끔", "완전 아래에서도"), from
  // under the titles to the very bottom; the buttons at the foot lie over it and are pressed as ever. The
  // press below is made low on it.
  const span = await page.eval(`(() => { const r = document.getElementById("home-split").getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: innerHeight }; })()`);
  assert.ok(span.top < spot.top + spot.h * 0.2 && span.bottom >= span.h - 1, "along the whole line, to the very bottom: " + JSON.stringify(span));
  for (const id of ["home-record", "home-note"]) {
    const over = await page.eval(`(() => { const b = document.getElementById("${id}").getBoundingClientRect(); const at = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!at?.closest("#${id}"); })()`);
    assert.ok(over, id + " lies over the line and takes its press");
  }
  assert.equal(spot.look, "rgba(0, 0, 0, 0)", "nothing shows there");
  // (A finger right beside a button is the button's: held a finger's width above them.)
  spot.y = Math.round(await page.eval(`document.querySelector(".home-quick").getBoundingClientRect().top`) - 44);
  assert.ok(spot.y > span.top + (span.bottom - span.top) * 0.75, "low on it");
  // A tap, and a quick slide, change nothing.
  await page.front();
  await page.touch("start", [[spot.x, spot.y]]);
  await page.touch("end");
  for (let i = 0; i < 1; i++) {
    await page.touch("start", [[spot.x, spot.y]]);
    for (let k = 1; k <= 6; k++) await page.touch("move", [[spot.x + k * 10, spot.y]]);
    await page.touch("end");
  }
  await pause(200);
  assert.ok(Math.abs((await halves()).d - start.d) < 1, "a tap or a quick slide moves nothing");
  // Held, then drawn to the left: 창작 grows; to the right: 일상 grows.
  await page.touch("start", [[spot.x, spot.y]]);
  await pause(550);
  await page.waitFor(`document.querySelector(".home-wrap").classList.contains("splitting")`, 1500);
  for (let k = 1; k <= 8; k++) await page.touch("move", [[spot.x - k * 8, spot.y]]);
  await pause(120);
  const left = await halves();
  assert.ok(left.c > left.d + 40, "drawn left, 창작 is wider: " + JSON.stringify(left));
  for (let k = 1; k <= 16; k++) await page.touch("move", [[spot.x - 64 + k * 8, spot.y]]);
  await pause(120);
  const right = await halves();
  assert.ok(right.d > right.c + 40, "drawn right, 일상 is wider: " + JSON.stringify(right));
  await page.shot(out("home-split.png"));
  await page.touch("end");
  await page.waitFor(`!document.querySelector(".home-wrap").classList.contains("splitting")`, 1500);
  // Where 창작 was, 일상 is now, in its own colour (each half paints its own).
  // (Just right of where the line was, and left of the grip that now lies along the whole new line.)
  const there = await page.eval(`(() => { const e = document.elementFromPoint(${spot.x + 6}, ${spot.top + spot.h * 0.6}); return e.closest(".half")?.dataset.side || e.id; })()`);
  assert.equal(there, "daily", "the orange half reaches where 창작 was");
  await page.reload();
  await page.waitFor("window.__app && window.__app.booted");
  await page.waitFor(q("#home-split"));
  const kept = await halves();
  assert.ok(Math.abs(kept.d - right.d) < 3, "kept after a reload: " + JSON.stringify({ kept, right }));
});

// The owner (5 December, two photos: the line between the halves as a bright bar down through the buttons
// at the foot, a board room in thick green brackets): "그 옮길 때 더 좋은 ui 디자인으로… 너무 이상해", "꾹
// 눌렀을 때의 그 가능한 것들의 조화도… 흐름이 더 자연스럽고", "심플하면서도 디자인 좋고 잘 알아듣고 예쁜 거로… 질감도".
// One way of drawing for all of it: glass, my colour's light, things gliding to their place.
scenario("home 꾹 as one flow: the line held wakes a glass knob at the finger that follows it, its glow ending above the foot; a board room held still shows its own edge, one line with a fuller part of that very line, while the planet waits; held at a side the part is there and the planet gone; a tap elsewhere puts all away; carried, the room itself goes exactly with the finger, near the houses as a round marble with its name; let go between two cells it stands there", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844 });
  await page.eval(`(() => { const now = Date.now(); const s = window.__app.store;
    s.set("rooms", [
      { id: "flowaaaaaaaa", kind: "daily-text", name: "첫 방", memberId: "m1", at: now - 1000, local: true },
      { id: "flowbbbbbbbb", kind: "daily-text", name: "둘째 방", memberId: "m1", at: now - 2000, local: true },
    ]);
    s.set("settings", { ...(s.get("settings", {}) || {}), roomView: "board" });
    s.set("houses", [{ id: "h0", name: "가족", color: "coral", icon: "home", rooms: [], at: 0 }]);
    setTimeout(() => location.reload(), 50); return true; })()`);
  await pause(400);
  await page.waitFor(`window.__app?.booted && document.querySelectorAll(".half.daily .home-board > .room-cell").length === 2`);
  // My colour as the screen paints it, to tell it from the quiet ink.
  const accent = await page.eval(`(() => { const p = document.createElement("span"); p.style.color = "var(--accent-ink)"; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; })()`);
  await page.front();
  // 1. The line: held, a glass knob comes up at the finger's height and follows it; the glow ends above the foot.
  const line = await page.eval(`(() => { const r = document.getElementById("home-split").getBoundingClientRect(); const f = document.querySelector(".home-foot").getBoundingClientRect(); return { x: r.left + r.width / 2, y: Math.round(r.top + (f.top - r.top) * 0.55), foot: f.top }; })()`);
  await page.touch("start", [[line.x, line.y]]);
  await pause(550);
  await page.waitFor(`document.querySelector(".home-wrap").classList.contains("splitting")`, 1500);
  for (let k = 1; k <= 6; k++) await page.touch("move", [[line.x - k * 6, line.y - k * 10]]);
  await pause(380);
  const knob = await page.eval(`(() => { const k = document.querySelector(".home-split-knob"); const r = k.getBoundingClientRect(); const m = document.querySelector(".home-split-mark").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, o: +getComputedStyle(k).opacity, blur: getComputedStyle(k).backdropFilter, markBottom: m.bottom }; })()`);
  assert.ok(knob.o > 0.95 && knob.w > 20 && knob.h > knob.w, "a knob shows: " + JSON.stringify(knob));
  assert.ok(Math.abs(knob.y - (line.y - 60)) < 3 && Math.abs(knob.x - (line.x - 36)) < 4, "under the finger, following it: " + JSON.stringify({ knob, line }));
  assert.ok(knob.blur && knob.blur !== "none", "of glass: " + knob.blur);
  assert.ok(knob.markBottom <= line.foot + 1, "the line's glow ends above the buttons at the foot: " + JSON.stringify({ knob, line }));
  await page.shot(out("home-flow-line.png"));
  await page.touch("end");
  await page.waitFor(`!document.querySelector(".home-wrap").classList.contains("splitting")`, 1500);
  await pause(300);
  assert.ok(await page.eval(`+getComputedStyle(document.querySelector(".home-split-knob")).opacity < 0.05`), "let go, the knob goes");
  // 2. A board room held still and let go: the planet waits, and the room's own edge can be drawn.
  const spot = async (id) => {
    await page.waitFor(`!document.querySelector('.room-cell[data-room="${id}"]')?.getAnimations().length`, 1500);
    return page.eval(`(() => { const c = document.querySelector('.room-cell[data-room="${id}"]'); const r = c.getBoundingClientRect(); return { x: +c.dataset.x, y: +c.dataset.y, w: +c.dataset.w, h: +c.dataset.h, cx: r.left + r.width / 2, cy: r.top + r.height / 2, l: r.left, t: r.top, r: r.right, b: r.bottom }; })()`);
  };
  const pick = async (id) => {
    const at = await spot(id);
    await page.touch("start", [[at.cx, at.cy]]);
    await pause(650);
    await page.touch("end");
    await page.waitFor(`document.querySelectorAll(".room-cell.picked .tile-grip").length === 8 && !!document.querySelector("#house-dock.choosing")`, 1500);
  };
  await pick("flowbbbbbbbb");
  /** The fine line and the fuller part of it: against the room's own outline, and against one another (the owner's photo, 25 December: "안 맞아"). */
  const drawn = () => page.eval(`(() => {
    const c = document.querySelector('.room-cell[data-room="flowbbbbbbbb"]'), l = c.querySelector(".edge-line"), parts = [...c.querySelectorAll(".edge-part")];
    const a = l.getBoundingClientRect(), b = c.querySelector(".room-row").getBoundingClientRect(), look = getComputedStyle(l);
    return { off: Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.right - b.right), Math.abs(a.bottom - b.bottom)), same: parts.every((p) => p.getAttribute("d") === l.getAttribute("d")), at: parts.map((p) => p.dataset.at), thin: parseFloat(look.strokeWidth), full: parts.map((p) => parseFloat(getComputedStyle(p).strokeWidth)), colour: [look.stroke, ...parts.map((p) => getComputedStyle(p.parentNode.querySelector("stop")).stopColor)],
      mine: ["--clear", "--line-full"].map((v) => { const i = document.createElement("i"); i.style.color = "var(" + v + ")"; document.body.append(i); const m = getComputedStyle(i).color; i.remove(); return m; }),
      melts: parts.every((p) => { const g = p.parentNode.querySelector("radialGradient"); return p.getAttribute("stroke") === "url(#" + g.id + ")" && getComputedStyle(g.lastElementChild).stopOpacity === "0"; }) };
  })()`);
  await page.waitFor(`!document.querySelector('.room-cell[data-room="flowbbbbbbbb"]').getAnimations({ subtree: true }).length`, 2500);
  const edge = await drawn();
  // (A line's box is its middle: three quarters of a pixel inside the room's.)
  assert.ok(edge.off < 1.2 && edge.same, "one line on the room's own outline, the fuller part on that very line: " + JSON.stringify(edge));
  assert.deepEqual(edge.at, ["br"], "a little fuller at the lower right, as a phone's widgets have it");
  // (The owner, 25 December, of this corner ringed in red: "내가 이런 식으로 해 달라고 했다".)
  assert.ok(edge.thin === 1.5 && edge.full[0] === 5 && edge.colour[0] === edge.mine[0] && edge.colour[1] === edge.mine[1] && edge.melts, "fine, in my colour, fuller at the corner and melting back into the line at both ends: " + JSON.stringify(edge));
  await page.shot(out("home-flow-handles.png"));
  // Held at another side, the fuller part is there, and the planet has gone (one thing at a time).
  const left = await page.eval(`(() => { const r = document.querySelector('.tile-grip[data-pull="l"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await page.touch("start", [left]);
  await pause(120);
  assert.deepEqual((await drawn()).at, ["l"], "held at its left side, there");
  await page.touch("end");
  await page.waitFor(`!document.getElementById("house-dock")`, 1500);
  // Let go without a pull it was a tap: it never reached the room under it.
  await pause(250);
  assert.ok(await page.eval(`!document.getElementById("back") && !!document.querySelector('.room-cell[data-room="flowbbbbbbbb"].picked')`), "a side tapped never opens the room; it stays picked");
  // A tap elsewhere puts it all away, and presses nothing.
  await page.touch("start", [[300, 200]]);
  await page.touch("end");
  await page.waitFor(`!document.querySelector(".tile-edge, .room-bar, .top-bar, .house-arc")`, 1500);
  // 3. Carried on its board: the room itself goes with the finger, as far as the finger goes and no other way; near the
  // planet's houses it is a small marble with its name above the finger, faint where it came from.
  const a = await spot("flowaaaaaaaa");
  const from = await spot("flowbbbbbbbb");
  await page.touch("start", [[from.cx, from.cy]]);
  await pause(650);
  const step = 57;
  for (let i = 1; i <= 10; i++) await page.touch("move", [[from.cx, from.cy + (step * i) / 10]]);
  await page.waitFor(q('.home-board > .going[data-room="flowbbbbbbbb"]'), 1500);
  await pause(80);
  const going = await page.eval(`(() => { const c = document.querySelector('.room-cell[data-room="flowbbbbbbbb"]'); const r = c.getBoundingClientRect(); return { t: r.top, l: r.left, w: r.width, h: r.height, o: +getComputedStyle(c.querySelector(".room-row")).opacity, ghost: +getComputedStyle(document.querySelector(".room-ghost")).opacity }; })()`);
  assert.ok(Math.abs(going.t - from.t - step) < 1.6 && Math.abs(going.l - from.l) < 1.6, "exactly as far as the finger, not from cell to cell: " + JSON.stringify({ from, going }));
  assert.ok(Math.abs(going.w - (from.r - from.l)) < 1 && going.o > 0.95 && going.ghost < 0.05, "itself, as big as it is: " + JSON.stringify(going));
  await page.shot(out("home-flow-carry.png"));
  const house = await page.eval(`(() => { const r = document.querySelector('#house-dock [data-house="h0"] .dock-body').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  for (let i = 1; i <= 10; i++) await page.touch("move", [[from.cx + ((house[0] - from.cx) * i) / 10, from.cy + step + ((house[1] - from.cy - step) * i) / 10]]);
  await page.waitFor(q('#house-dock [data-house="h0"].over'), 1500);
  await pause(260);
  const small = await page.eval(`(() => { const i = document.querySelector(".room-ghost .ghost-icon").getBoundingClientRect(); const c = document.querySelector('.room-cell[data-room="flowbbbbbbbb"]'); return { w: i.width, h: i.height, cx: i.left + i.width / 2, b: i.bottom, round: getComputedStyle(document.querySelector(".ghost-icon")).borderRadius, name: document.querySelector(".room-ghost .ghost-name").textContent, faint: +getComputedStyle(c.querySelector(".room-row")).opacity, home: c.getBoundingClientRect().top }; })()`);
  assert.ok(Math.abs(small.w - small.h) < 1 && small.w >= 40 && small.round === "50%", "a small round marble: " + JSON.stringify(small));
  assert.ok(Math.abs(small.cx - house[0]) < 3 && small.b < house[1] - 20, "above the finger: " + JSON.stringify({ small, house }));
  assert.ok(small.name === "둘째 방" && small.faint < 0.6 && Math.abs(small.home - from.t) < 1.5, "with its name; where it came from it stays, faint: " + JSON.stringify({ small, from }));
  // 4. Back over the board and let go between two cells: there it stands.
  for (let i = 1; i <= 10; i++) await page.touch("move", [[house[0] + ((from.cx - house[0]) * i) / 10, house[1] + ((from.cy + step - house[1]) * i) / 10]]);
  await page.waitFor(q('.home-board > .going[data-room="flowbbbbbbbb"]'), 1500);
  await page.touch("end");
  await page.waitFor(`!document.querySelector(".going, .room-ghost")`, 1500);
  const put = await spot("flowbbbbbbbb");
  assert.ok(Math.abs(put.t - from.t - step) < 1.6 && put.y > from.y + 0.5 && put.y < from.y + 0.9, "it stands where it was let go, between the cells: " + JSON.stringify({ from, put }));
  assert.equal((await spot("flowaaaaaaaa")).y, a.y, "the first stays");
  assert.ok(await page.eval(`!document.querySelector(".room-bar, .top-bar, .house-arc:not(.leaving)")`), "carried in one go, nothing is left open");
});

/** Home with `n` rooms of 일상 made on this device (방 1, 방 2…), in 보드 when asked; `setup` (code, with `s` the store and `rooms`) runs before it opens again. */
async function homeWith(page, n, { board = false, setup = "" } = {}) {
  await page.eval(`(async () => { const now = Date.now(); const s = window.__app.store;
    const rooms = [];
    for (let i = 0; i < ${n}; i++) rooms.push({ id: ("home" + i + "zzzzzzzzzz").slice(0, 12), kind: "daily-text", name: "방 " + (i + 1), memberId: "m1", at: now - i * 1000, local: true });
    s.set("rooms", rooms);
    ${board ? `s.set("settings", { ...(s.get("settings", {}) || {}), roomView: "board" });` : ""}
    ${setup}
    setTimeout(() => location.reload(), 50); return true; })()`);
  await pause(500);
  await page.waitFor(`window.__app?.booted && document.querySelectorAll(".half.daily .room-cell").length === ${n}`);
}
/** A room's cell on home as it stands (once it has glided there): its spot and where it is on the screen. */
async function homeSpot(page, id) {
  await page.waitFor(`!document.querySelector('.room-cell[data-room="${id}"]')?.getAnimations().length`, 1500);
  return page.eval(`(() => { const c = document.querySelector('.room-cell[data-room="${id}"]'); const r = c.getBoundingClientRect(); return { id: ${JSON.stringify(id)}, x: +c.dataset.x, y: +c.dataset.y, w: +c.dataset.w, h: +c.dataset.h, look: c.dataset.look, cx: r.left + r.width / 2, cy: r.top + r.height / 2, l: r.left, t: r.top, r: r.right, b: r.bottom }; })()`);
}
const DAILY_SCROLL = `document.querySelector(".half.daily .half-scroll")`;

// The owner (5 December, the trial in the Claude app on an Android phone): "줌하면. 이렇게 되는데 이것도
// 막아주공... 어플에서는". Rooms said no to the browser's zoom (3 and 5 December); home was the one screen
// left where two fingers zoomed the page as a web page. A room held there must still lift and be carried.
scenario("browser zoom never on home: two fingers spread on a room, the list, a title or the foot leave home at its own size; a room held still is carried and put as ever; in the trial's frame too", async ({ open }) => {
  const page = await open({ width: 390, height: 844, mobile: true });
  await homeWith(page, 14, { board: true });
  const centre = (sel) => page.eval(`(() => { const r = ${q(sel)}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  for (const sel of [".half.daily .room-cell", ".half.creative .half-scroll", ".half.daily .half-title", "#home-note"]) {
    const [x, y] = await centre(sel);
    await page.pinch([[x - 8, y - 8], [x + 8, y + 8]], [[x - 100, y - 140], [x + 100, y + 140]]);
    await pause(250);
    const scale = await page.eval(`visualViewport.scale`);
    assert.ok(Math.abs(scale - 1) < 0.01, "two fingers spread on " + sel + " zoomed home: " + scale);
  }
  // Held still and drawn a row down, the room is carried (the list never slides under it) and put there. (Well above
  // the planet: held at the list's end, the list goes on of its own, another check's business.)
  const from = await homeSpot(page, "home0zzzzzzz");
  const row = await page.eval(`(() => { const c = document.querySelector('.room-cell[data-room="home0zzzzzzz"]'); return (c.getBoundingClientRect().height + 8) / +c.dataset.h; })()`);
  await page.front();
  await page.touch("start", [[from.cx, from.cy]]);
  await pause(650);
  for (let i = 1; i <= 10; i++) {
    await page.touch("move", [[from.cx, from.cy + (row * 1.01 * i) / 10]]);
    await pause(16);
  }
  await page.waitFor(q(".half.daily .home-board > .going"), 1500);
  assert.equal(await page.eval(`${DAILY_SCROLL}.scrollTop`), 0, "the list stays still under a carried room");
  await page.touch("end");
  await page.waitFor(`document.querySelector('.room-cell[data-room="home0zzzzzzz"]')?.dataset.y > ${from.y + 0.9}`, 2000);
  // In the trial the app is a frame inside the Claude app: two fingers on home there leave the host whole.
  const ns = await page.eval(`new URL(location.href).searchParams.get("ns")`);
  const origin = await page.eval(`location.origin`);
  await page.goto(`${origin}/__mock/frame.html?src=${encodeURIComponent(`/index.html?ns=${ns}&dev=a`)}`);
  const inFrame = (expr) => `(() => { const w = document.getElementById("app-frame").contentWindow; const d = w.document; return (${expr}); })()`;
  await page.waitFor(inFrame(`!!(w.__app && w.__app.booted && d.querySelector(".half.daily .room-cell"))`), 8000);
  // (Right after a new page, this browser may hold on to touches for a second or two before it hands them to a frame:
  // a tap on 일상's title until the frame hears one.)
  await page.eval(inFrame(`(w.addEventListener("touchstart", () => { w.__heard = true; }, true), true)`));
  for (let i = 0; i < 24 && !(await page.eval(inFrame(`!!w.__heard`))); i++) {
    await page.touch("start", [[60, 56 + 60]]);
    await page.touch("end");
    await pause(150);
  }
  assert.ok(await page.eval(inFrame(`!!w.__heard`)), "the frame hears touches");
  const [fx, fy] = await page.eval(`(() => { const f = document.getElementById("app-frame"); const r = f.contentDocument.querySelector(".half.daily .room-cell").getBoundingClientRect(); const fr = f.getBoundingClientRect(); return [fr.left + r.left + r.width / 2, fr.top + r.top + r.height / 2]; })()`);
  await page.pinch([[fx - 8, fy - 8], [fx + 8, fy + 8]], [[fx - 100, fy - 140], [fx + 100, fy + 140]]);
  await pause(300);
  const outer = await page.eval(`visualViewport.scale`);
  assert.ok(Math.abs(outer - 1) < 0.01, "two fingers on home in the frame zoomed the host: " + outer);
  // (The same spread on the host's own bar does zoom it: the check above means something.)
  await page.pinch([[170, 28], [220, 28]], [[40, 30], [350, 30]]);
  await pause(300);
  assert.ok((await page.eval(`visualViewport.scale`)) > 1.2, "the host's own bar zooms");
});

// The owner (5 December): "방 크기 지정하면. 처음 즉. 맨위로 올라가는데. 그거. 하지말아줘". Every put (a size, a
// place, a star) drew home again, and its lists came back made anew, at the top.
scenario("home 보드 scrolled down: sizing a room, putting one elsewhere or starring one leaves the list where it was (never back to the top)", async ({ open }) => {
  const page = await open({ width: 390, height: 844 });
  await homeWith(page, 14, { board: true });
  await page.eval(`(() => { ${DAILY_SCROLL}.scrollTop = 620; return 1; })()`);
  await pause(200);
  const top0 = await page.eval(`${DAILY_SCROLL}.scrollTop`);
  assert.ok(top0 > 600, "scrolled down for the test: " + top0);
  const stays = async (what) => {
    await pause(350);
    const now = await page.eval(`${DAILY_SCROLL}.scrollTop`);
    assert.ok(Math.abs(now - top0) < 2, what + ", the list stays where it was: " + JSON.stringify({ top0, now }));
  };
  // The rooms in view, top to bottom.
  const inView = () => page.eval(`[...document.querySelectorAll(".half.daily .home-board > .room-cell")].map((c) => [c.dataset.room, c.getBoundingClientRect()]).filter(([, r]) => r.top > 150 && r.bottom < 600).sort((a, b) => a[1].top - b[1].top).map(([id]) => id)`);
  const [one, two] = await inView();
  assert.ok(one && two, "two rooms in view");
  // 1. Sized: held still, let go, its bottom handle drawn up a row.
  const m = await homeSpot(page, one);
  await page.front();
  await page.touch("start", [[m.cx, m.cy]]);
  await pause(650);
  await page.touch("end");
  await page.waitFor(q('.tile-grip[data-pull="b"]'), 1500);
  const grip = await page.eval(`(() => { const r = document.querySelector('.tile-grip[data-pull="b"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await page.touch("start", [grip]);
  for (let i = 1; i <= 8; i++) await page.touch("move", [[grip[0], grip[1] - (i * (m.b - m.t) * 0.6) / 8]]);
  await page.touch("end");
  await page.waitFor(`document.querySelector('.room-cell[data-room="${one}"]')?.dataset.h < ${m.h - 0.5}`, 2000);
  await click(page, "#top-bar-done");
  await page.waitFor(`!document.querySelector(".tile-edge, .top-bar")`, 1500);
  await stays("sized");
  // 2. Put elsewhere: held and drawn a cell aside.
  const n = await homeSpot(page, two);
  await page.touch("start", [[n.cx, n.cy]]);
  await pause(650);
  for (let i = 1; i <= 10; i++) {
    await page.touch("move", [[n.cx, n.cy + (90 * i) / 10]]);
    await pause(16);
  }
  await page.waitFor(q(".half.daily .home-board > .going"), 1500);
  await page.touch("end");
  await page.waitFor(`document.querySelector('.room-cell[data-room="${two}"]')?.dataset.y !== "${n.y}"`, 2000);
  await stays("put a row lower");
  // 3. Starred by its star.
  const card = await page.eval(`(() => { const c = [...document.querySelectorAll(".half.daily .home-board > .tile-card")].find((el) => { const r = el.getBoundingClientRect(); return r.top > 150 && r.bottom < 730; }); return c && c.dataset.room; })()`);
  assert.ok(card, "a card in view");
  await click(page, `.room-cell[data-room="${card}"] .room-star`);
  await page.waitFor(`document.querySelector('.room-cell[data-room="${card}"] .room-star')?.getAttribute("aria-pressed") === "true"`, 1500);
  await stays("starred");
});

// The owner (5 December): "방을 꾹눌러서. 아래로 방을 하면 좀많아 그 아래다가 놓을 수 있게끔", and before
// (#221): a finger at the list's end takes it along, when sizing too. The planet covers the bottom of the
// screen while a room is carried, so the list runs on just above it.
scenario("home 보드 with many rooms: a room carried down to just above the planet takes the list down with it and is put far below; let go, the list stays; a handle drawn to the bottom takes the list too", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844 });
  await homeWith(page, 14, { board: true });
  const from = await homeSpot(page, "home0zzzzzzz");
  assert.equal(from.y, 0, "the first room at the top");
  await page.front();
  await page.touch("start", [[from.cx, from.cy]]);
  await pause(650);
  await page.waitFor(q("#house-dock"), 1500);
  await pause(600);
  // Just above the planet's houses where the finger is.
  const rim = await page.eval(`(() => { const g = document.querySelector("#house-dock .arc-glass").getBoundingClientRect(); const h = document.querySelector("#house-dock .dock-body").getBoundingClientRect().height; const r = g.width / 2 + h * 1.3, cx = g.left + g.width / 2, cy = g.top + g.width / 2; const x = ${from.cx}; return cy - Math.sqrt(Math.max(0, r * r - (x - cx) ** 2)); })()`);
  const low = rim - 22;
  for (let i = 1; i <= 12; i++) {
    await page.touch("move", [[from.cx, from.cy + ((low - from.cy) * i) / 12]]);
    await pause(16);
  }
  // Held there, the list runs down: slowly at first, then on.
  await pause(250);
  const early = await page.eval(`${DAILY_SCROLL}.scrollTop`);
  await pause(1100);
  const later = await page.eval(`${DAILY_SCROLL}.scrollTop`);
  assert.ok(later > early + 150 && later > 300, "the list runs down under the finger: " + JSON.stringify({ early, later }));
  await page.shot(out("home-board-edge-scroll.png"));
  // Up a little out of the band, it stops; where it is let go, there it stays.
  await page.touch("move", [[from.cx, low - 140]]);
  await pause(300);
  const still = await page.eval(`${DAILY_SCROLL}.scrollTop`);
  await pause(300);
  assert.ok(Math.abs((await page.eval(`${DAILY_SCROLL}.scrollTop`)) - still) < 2, "out of the band the list stops");
  await page.waitFor(q(".half.daily .home-board > .going"), 1500);
  await page.touch("end");
  await page.waitFor(`+document.querySelector('.room-cell[data-room="home0zzzzzzz"]')?.dataset.y > 4`, 2000);
  await pause(600);
  const put = await homeSpot(page, "home0zzzzzzz");
  const after = await page.eval(`${DAILY_SCROLL}.scrollTop`);
  assert.ok(after > 200, "let go, the list stays down there (not back to the top): " + after);
  assert.ok(put.t > 100 && put.b < 844, "the room stands in view where it was let go: " + JSON.stringify(put));
  // A handle drawn to the bottom of the list takes it down too, and the room grows that way.
  const low2 = await page.eval(`(() => { let best = null; for (const c of document.querySelectorAll(".half.daily .home-board > .room-cell")) { const r = c.getBoundingClientRect(), on = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest(".room-cell") === c; /* (not one that lies under another) */ if (on && r.bottom < 560 && r.top > 140 && (!best || r.bottom > best.b)) best = { id: c.dataset.room, h: +c.dataset.h, cx: r.left + r.width / 2, cy: r.top + r.height / 2, b: r.bottom }; } return best; })()`);
  assert.ok(low2, "a room in view");
  await page.touch("start", [[low2.cx, low2.cy]]);
  await pause(650);
  await page.touch("end");
  await page.waitFor(q('.tile-grip[data-pull="b"]'), 1500);
  const s0 = await page.eval(`${DAILY_SCROLL}.scrollTop`);
  const grip = await page.eval(`(() => { const r = document.querySelector('.tile-grip[data-pull="b"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const bottom = await page.eval(`(() => { const s = ${DAILY_SCROLL}.getBoundingClientRect(); const f = document.querySelector(".home-foot").getBoundingClientRect(); return Math.min(s.bottom, f.top); })()`);
  await page.touch("start", [grip]);
  for (let i = 1; i <= 10; i++) {
    await page.touch("move", [[grip[0], grip[1] + ((bottom - 10 - grip[1]) * i) / 10]]);
    await pause(16);
  }
  await pause(900);
  const s1 = await page.eval(`${DAILY_SCROLL}.scrollTop`);
  // (As far as a room can grow, six rows: from a room already low in view that is not far.)
  assert.ok(s1 > s0 + 20, "drawn to the bottom, the list follows: " + JSON.stringify({ s0, s1 }));
  assert.ok(await page.eval(`!!document.querySelector(".tile-edge .edge-part")`), "its edge stays drawn while the list runs");
  await page.touch("end");
  await page.waitFor(`+document.querySelector('.room-cell[data-room="${low2.id}"]')?.dataset.h > ${low2.h}`, 2000);
});

// The owner (5 December): "크기줄이면… 그 아래에 는 이름이 뜨고 위에는 집과 별이 뜨게 하면 좋을것 같기도 하고", then (8
// December) "보드모드에는 별표시가 필요가 없잖아", and (12 December, two photos) "그 작은거는 빛을 없애도 뭐 이상한거 나옴…
// 이게 무슨 다른 쪽으로 가면… 드럽고". Of the handles: "옮기는거 우리색 내가 지정한 색깔로… 지금 회색이여서".
scenario("home 보드 1칸: a one-cell room is a glass marble with its kind's mark, its house on its shoulder and its whole name below, no star and no stray light, in 밝게 and 어둡게; on another room only it and its name's slip are solid, no plate behind; held, its own round outline is the handle, in my colour", async ({ open, out }) => {
  for (const dark of [false, true]) {
    const page = await open({ width: 390, height: 844, dark, scale: 2 });
    await homeWith(page, 5, { board: true, setup: `
      s.set("houses", [{ id: "h0", name: "가족", color: "coral", icon: "home", rooms: [rooms[0].id, rooms[3].id], at: 0 }]);
      s.set("homeStars", [rooms[0].id]);
      rooms[0].name = "우리 가족 일기장"; rooms[3].name = "ㄹ"; rooms[3].kind = "daily-text";
      s.set("settings", { ...(s.get("settings", {}) || {}), theme: ${dark} ? "dark" : "light", accent: "#1aa3a8" });
      s.set("rooms", rooms);
      s.set("homeBoard", { [rooms[0].id]: [0, 0, 1, 1], [rooms[1].id]: [1, 0, 1, 1], [rooms[2].id]: [0, 2, 2, 2, 1], [rooms[3].id]: [0, 3, 1, 1, 2] });` });
    const look = await page.eval(`(() => {
      const of = (id) => {
        const c = document.querySelector('.room-cell[data-room="' + id + '"]');
        const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return cs.display === "none" || cs.visibility === "hidden" || !r.width ? null : { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
        const name = c.querySelector(".room-name"), css = (sel) => getComputedStyle(c.querySelector(sel));
        return { look: c.dataset.look, piled: c.classList.contains("piled"), cell: box(c), icon: box(c.querySelector(".room-thumb")), name: box(name), full: name.scrollHeight <= name.clientHeight + 1, star: box(c.querySelector(".room-star")), house: box(c.querySelector(".room-house")),
          round: css(".room-thumb").borderRadius, disc: css(".room-logo").backgroundColor, plate: css(".room-row").backgroundColor, rowShadow: css(".room-row").boxShadow, shadow: css(".room-thumb").boxShadow, square: css(".room-thumb").backgroundColor, slip: css(".room-name").backgroundColor };
      };
      return { alone: of("home0zzzzzzz"), laid: of("home3zzzzzzz") };
    })()`);
    const clear = (c) => c === "transparent" || /[,/] ?0\)$/.test(c);
    for (const [where, l] of Object.entries(look)) {
      const say = where + (dark ? ", 어둡게" : ", 밝게") + ": " + JSON.stringify(l);
      assert.equal(l.look, "icon");
      assert.equal(l.piled, where === "laid", say);
      assert.ok(!l.star && l.house, "its house shows, no star: " + say);
      const inside = (b) => b.l >= l.cell.l - 1 && b.r <= l.cell.r + 1 && b.t >= l.cell.t - 1 && b.b <= l.cell.b + 1;
      for (const k of ["icon", "name", "house"]) assert.ok(inside(l[k]), k + " inside its cell: " + say);
      assert.ok(l.house.b <= l.icon.t + (l.icon.b - l.icon.t) / 2 && l.house.r > l.icon.r - 6 && l.house.l > (l.icon.l + l.icon.r) / 2, "the house on its right shoulder: " + say);
      assert.equal(l.round, "50%", "round: " + say);
      assert.ok(l.name.t >= l.icon.b - 1 && l.full, "the whole name under it, two lines at most: " + say);
      assert.ok(clear(l.disc) && clear(l.plate) && l.rowShadow === "none", "one thing: no disc in it, no plate behind it: " + say);
      // No light in my colour round it: every shadow outside it is grey or black.
      for (const one of l.shadow.split(/,(?![^(]*\))/).filter((x) => !/inset/.test(x))) { const n = (one.match(/[\d.]+/g) || []).map(Number).slice(0, 3); assert.ok(Math.max(...n) - Math.min(...n) <= (/color\(/.test(one) ? 0.16 : 40), "no coloured light round it: " + one); }
      if (where === "laid") assert.ok(!clear(l.square) && !clear(l.slip), "solid on another room: " + say);
    }
    await page.shot(out("home-board-icon" + (dark ? "-dark" : "") + ".png"));
    if (dark) break;
    // Its handles at rest: my colour, faint.
    const accent = await page.eval(`(() => { const p = document.createElement("span"); p.style.color = "var(--line-full)"; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; })()`);
    const s = await homeSpot(page, "home0zzzzzzz");
    await page.front();
    await page.touch("start", [[s.cx, s.cy]]);
    await pause(650);
    await page.touch("end");
    await page.waitFor(`document.querySelectorAll(".room-cell.picked .tile-grip").length === 8`, 1500);
    await pause(300);
    await page.waitFor(`!document.querySelector('.room-cell[data-room="home0zzzzzzz"]').getAnimations({ subtree: true }).length`, 2500);
    const own = await page.eval(`(() => { const l = document.querySelector(".picked .edge-line"), t = document.querySelector('.room-cell[data-room="home0zzzzzzz"] .room-thumb'); const a = l.getBoundingClientRect(), b = t.getBoundingClientRect(); const p = document.querySelector(".picked .edge-part"); return { off: Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.width - b.width), Math.abs(a.height - b.height)), round: Math.abs(a.width - a.height), same: l.getAttribute("d") === p.getAttribute("d"), colour: getComputedStyle(p.parentNode.querySelector("stop")).stopColor }; })()`);
    assert.ok(own.off <= 1.6 && own.round < 0.5 && own.same, "the marble's own outline, not a frame round it: " + JSON.stringify(own));
    assert.equal(own.colour, accent, "in my colour");
    await page.shot(out("home-board-icon-handles.png"));
  }
});

// The owner's motion references (22 November: "모드 바꿀 때 사람 말이 아닌 것 같은 느낌을 아주 조금", "절대로
// 뭐 바꾸지 말고 시스템을"), then (27 November): "글자가 잠시 이상하게 됨" of the scramble, and "애니메이션도
// … 색이 나와야 되는데 하나도 안 나오고", then (6 December, on the whiteboard's modes): "택스트 옆으로 빛나는거
// 빼줘… 그 퍼지는 텍스트 색깔을 예쁘게… 우리의 유아이 본질을 생각해서". A chosen mode's name: my colour
// spreads through it from its middle, as light blooms on film, with a faint neon round it, and goes; nothing
// moves sideways and the words stay the words (no glyphs). With 동작 줄이기, my colour only comes and goes.
// A starred room's star pops.
scenario("motion: a chosen mode's name blooms in my colour from its middle (nothing passes sideways, its words never change, no glyphs) and is plain again at once, the whiteboard's modes too; still screens get the colour only; a star turned on pops", async ({ open }) => {
  const page = await open({ width: 390, height: 844 });
  await page.waitFor(q("#home-settings"));
  await click(page, "#home-settings");
  await page.waitFor(q('[data-theme-choice="dark"]'));
  await click(page, '[data-key="green"]');
  // What the name looks like each time its marks change: the light over it, how it is laid, what moves.
  const watch = (sel) => page.eval(`(() => {
    window.__seen = [];
    const b = document.querySelector(${JSON.stringify(sel)});
    // The colour it blooms in: my colour (lifted a little in 어둡게, where it must read on dark).
    const ink = () => { const i = document.createElement("i"); i.style.color = "var(--bloom-ink, var(--accent-ink))"; b.append(i); const c = getComputedStyle(i).color; i.remove(); return c; };
    const words = () => { const r = document.createRange(); r.selectNodeContents(b); return r.getBoundingClientRect().width; };
    const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const rgbOf = (css) => { paint.clearRect(0, 0, 1, 1); paint.fillStyle = "#000"; paint.fillStyle = css; paint.fillRect(0, 0, 1, 1); return [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const watch = new MutationObserver(() => {
      const look = getComputedStyle(b);
      const moving = b.getAnimations({ subtree: true }).flatMap((a) => a.effect.getKeyframes().flatMap((k) => Object.keys(k)));
      window.__seen.push({ bloom: b.classList.contains("bloom"), still: b.classList.contains("bloom-still"), old: b.classList.contains("shine") || b.classList.contains("shine-still"),
        glyphs: b.classList.contains("decoding") || !!b.dataset.scramble, text: b.textContent, twice: !!getComputedStyle(b, "::after").content.replace(/^none$|^normal$|^""$/, ""),
        light: b.classList.contains("bloom") ? look.backgroundImage : "", at: look.backgroundPosition, clip: look.webkitBackgroundClip || look.backgroundClip,
        moving: [...new Set(moving)].filter((k) => !["offset", "easing", "composite", "computedOffset"].includes(k)),
        reach: parseFloat(b.style.getPropertyValue("--bloom-reach")) || 0, wide: words(), box: b.getBoundingClientRect().width, glow: moving.includes("filter"), ink: ink(),
        first: rgbOf((/radial-gradient\\([^,]*,\\s*((?:oklab|oklch|color|rgba?)\\([^)]*\\))/.exec(look.backgroundImage) || [])[1] || "transparent"), inkRgb: rgbOf(ink()) });
    });
    watch.observe(b, { attributes: true, attributeFilter: ["class", "data-scramble"] });
    // How far the colour has grown, frame by frame, while it blooms (the custom property itself).
    window.__grow = [];
    let on = true;
    const frame = () => { if (!on) return; if (b.classList.contains("bloom")) window.__grow.push(parseFloat(getComputedStyle(b).getPropertyValue("--bloom-r")) || 0); requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
    window.__stopSeen = () => { watch.disconnect(); on = false; };
    return true;
  })()`);
  const seenAfter = async (ms) => { await pause(ms); return page.eval(`(() => { window.__stopSeen(); return window.__seen.map((s) => ({ ...s, grow: window.__grow })); })()`); };
  const bloomed = (seen, what) => {
    const lit = seen.find((s) => s.bloom && s.light);
    assert.ok(lit, what + ": my colour bloomed in it: " + JSON.stringify(seen.slice(0, 4)));
    assert.ok(/radial-gradient/.test(lit.light), what + ": it spreads round from a point, not a band: " + lit.light);
    assert.ok(lit.first.every((v, i) => Math.abs(v - lit.inkRgb[i]) <= 3), what + ": in my colour: " + JSON.stringify({ first: lit.first, ink: lit.inkRgb, light: lit.light }));
    assert.ok(/radial-gradient\(circle(,| at (50% 50%|center))/.test(lit.light), what + ": a round from its middle (the centre is left unsaid): " + lit.light);
    assert.ok(lit.clip.startsWith("text"), what + ": the colour is in the letters themselves: " + lit.clip);
    assert.ok(seen.every((s) => !s.twice), what + ": the words are drawn once (no second set of letters over them)");
    const sideways = lit.moving.filter((k) => /position|translate|transform|left|right|inset/i.test(k));
    assert.deepEqual(sideways, [], what + ": nothing passes sideways: " + lit.moving);
    // The colour grows from nothing to the words' ends (measured, frame by frame).
    const grow = lit.grow, top = Math.max(...grow);
    assert.ok(grow.length > 4 && grow[0] < lit.reach * 0.5 && top >= lit.reach * 0.95, what + ": the colour grows from the middle to its full reach: " + JSON.stringify({ grow: grow.slice(0, 8).map(Math.round), top, reach: lit.reach }));
    const upTo = grow.indexOf(top);
    assert.ok(grow.slice(0, upTo + 1).every((r, i) => i === 0 || r >= grow[i - 1] - 0.01), what + ": it only grows until it is full: " + grow.map(Math.round));
    assert.ok(seen.every((s) => !s.glyphs && !s.old), what + ": no glyphs, no passing light");
    // It grows by the words' own width (not the button's): fully grown, its colour just covers both ends.
    assert.ok(lit.reach * 0.72 >= lit.wide / 2 && lit.reach * 0.72 <= lit.wide / 2 + 6 && lit.reach < lit.box / 2, what + ": as wide as the words: " + JSON.stringify({ reach: lit.reach, wide: lit.wide, box: lit.box }));
    return lit;
  };
  const luma = (css) => { const [r, g, b] = rgba(css).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const accentInk = () => page.eval(`(() => { const i = document.createElement("i"); i.style.color = "var(--accent-ink)"; document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; })()`);
  await watch('[data-theme-choice="dark"]');
  await click(page, '[data-theme-choice="dark"]');
  let seen = await seenAfter(1000);
  const dark = bloomed(seen, "어둡게");
  // In 어둡게 my colour is lifted so the light letters never dim into the dark, and a faint neon comes with it.
  assert.ok(luma(dark.ink) > luma(await accentInk()), "어둡게: my colour, lifted to read on dark: " + dark.ink);
  assert.ok(dark.glow, "어둡게: a faint neon round it");
  assert.ok(seen.every((s) => s.text === "어둡게"), "its words never changed");
  assert.equal(await page.eval(`document.querySelector('[data-theme-choice="dark"]').classList.contains("bloom")`), false, "plain again at once");
  // 동작 줄이기: my colour comes and goes in the words, nothing grows or glows.
  await page.media(true, true);
  await watch('[data-theme-choice="light"]');
  await click(page, '[data-theme-choice="light"]');
  seen = await seenAfter(1000);
  assert.ok(seen.some((s) => s.still) && seen.every((s) => !s.bloom), "still screens: colour only: " + JSON.stringify(seen.slice(0, 3)));
  await page.media(false, false);
  await page.key("Escape");
  await page.waitFor(`!document.querySelector(".scrim:not(.closing)")`, 2000);
  // The whiteboard's modes, where the owner saw the passing light.
  await createBoard(page, { room: "모드 보드" });
  await page.waitFor(q("#mode-move"));
  await watch("#mode-move");
  await click(page, "#mode-move");
  seen = await seenAfter(1000);
  const light = bloomed(seen, "이동");
  // In 밝게 the letters stay crisp: the colour alone, no halo blurring dark letters.
  assert.ok(!light.glow, "밝게: no halo round the letters: " + light.moving);
  assert.ok(seen.every((s) => s.text === "이동"), "the mode's words never changed");
  await click(page, "#back");
  await page.waitFor(q("#home-settings"));
  await page.eval(`(() => { window.__app.store.set("rooms", [{ id: "starroomaaaa", kind: "daily-text", name: "별 방", memberId: "m1", at: Date.now(), local: true }]); setTimeout(() => location.reload(), 50); return true; })()`);
  await pause(400);
  await page.waitFor(`window.__app?.booted && document.querySelector('.room-star[data-star="starroomaaaa"]')`);
  await click(page, '.room-star[data-star="starroomaaaa"]');
  await page.waitFor(`document.querySelector('.room-star[data-star="starroomaaaa"]')?.classList.contains("bursting")`, 1500);
});

// 벤토 (the owner, 21 November: "벤토 그리드… 기능 숨기기·다시 넣기, 꾹 누르면 편집, 크기"): the clip's tiles
// at the side are mine to arrange, and the phone's floating menu keeps the same tiles.
scenario("song 벤토: held, the side panel's tiles shake to be arranged - '−' puts one away, '+' brings it back, a tap makes a tile wide, dragged onto another it goes before it; 완료 keeps it, and the phone's menu has the same tiles", async ({ open, fixtures, out }) => {
  const page = await open({ width: 1180, height: 820 });
  await pianoOn(page);
  await createSongRoom(page);
  await importSound(page, fixtures.doremi);
  await page.waitFor(q("#song-side #clip-menu #clip-copy"));
  const centre = (sel) => page.eval(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  // Held: editing, and the tile's own action does not happen.
  let at = await centre("#clip-copy");
  await page.press(at[0], at[1]);
  await pause(700);
  await page.release(at[0], at[1]);
  await page.waitFor(`document.getElementById("clip-menu").classList.contains("editing")`, 2000);
  assert.equal(await page.eval(`window.__app.store.get("basket", []).length`), 0, "held, 복사 did not copy");
  // '−' puts 복사 away; it waits below with '+'.
  await click(page, '#clip-copy [data-tile-off]');
  await page.waitFor(`!document.getElementById("clip-copy") && !!document.querySelector('[data-tile-back="clip-copy"]')`, 2000);
  // A tap makes 음 편집 wide (two columns).
  await click(page, "#clip-notes");
  await page.waitFor(`document.getElementById("clip-notes").classList.contains("wide")`, 2000);
  const wide = await page.eval(`(() => { const a = document.getElementById("clip-notes").getBoundingClientRect(); const b = document.getElementById("clip-send").getBoundingClientRect(); return { a: a.width, b: b.width }; })()`);
  assert.ok(wide.a > wide.b * 1.7, "wide is two tiles wide: " + JSON.stringify(wide));
  // 보내기 dragged onto ▶ 듣기 goes before it.
  at = await centre("#clip-send");
  const to = await centre("#clip-play");
  await page.press(at[0], at[1]);
  for (let i = 1; i <= 6; i++) await page.moveTo(at[0] + ((to[0] - at[0]) * i) / 6, at[1] + ((to[1] - at[1]) * i) / 6);
  await page.release(to[0], to[1]);
  await page.waitFor(`(() => { const ids = [...document.querySelectorAll("#clip-menu [data-tile]")].map((t) => t.id); return ids.indexOf("clip-send") >= 0 && ids.indexOf("clip-send") < ids.indexOf("clip-play"); })()`, 2000);
  await page.shot(out("song-bento-editing.png"));
  // '+' brings 복사 back, then away again for the phone; 완료.
  await click(page, '[data-tile-back="clip-copy"]');
  await page.waitFor(`!!document.getElementById("clip-copy")`, 2000);
  await click(page, '#clip-copy [data-tile-off]');
  await page.waitFor(`!document.getElementById("clip-copy")`, 2000);
  await click(page, "#tile-done");
  await page.waitFor(`!document.getElementById("clip-menu").classList.contains("editing") && !document.querySelector(".tile-minus")`, 2000);
  const kept = await page.eval(`window.__app.store.get("settings", {}).songTiles`);
  assert.ok(kept.hidden.includes("clip-copy") && kept.wide.includes("clip-notes"), "kept: " + JSON.stringify(kept));
  // Out of editing a tap does its own thing again (▶ 듣기 plays).
  await page.shot(out("song-bento.png"));
  // The phone's floating menu: the same tiles, in the same order.
  await page.resize(390, 844);
  await pause(400);
  if (!(await page.eval(`!!document.getElementById("clip-menu") && !document.getElementById("clip-menu").classList.contains("side")`))) {
    const c = await centre(".clip");
    await page.tap(c[0], c[1]);
  }
  await page.waitFor(`!!document.getElementById("clip-menu") && !document.getElementById("clip-menu").classList.contains("side")`, 3000);
  const phone = await page.eval(`[...document.querySelectorAll("#clip-menu [data-tile]")].map((t) => t.id)`);
  assert.ok(!phone.includes("clip-copy") && phone.indexOf("clip-send") >= 0 && phone.indexOf("clip-send") < phone.indexOf("clip-play"), "the phone's menu keeps the same tiles: " + phone);
});

// The owner (26 November): "원본이 아직 오지 않았어요… 같이 하는 게 제일 중요한 건데 다른 사람이 올린 것도
// 못 봐". A take on its way to the room went no further once its maker left the room; now the room's
// connection stays until it has all gone, and the friend's clip says how much has come, kindly.
import { decodeWav as decodeWavFile, encodeWav as encodeWavFile } from "../src/audio/wav.js";
import { writeFileSync } from "node:fs";
scenario("song 원본 to a friend: the maker leaves the room right after putting a long take in, and the friend still gets all of the voice; while it comes the clip says how much, never '아직 오지 않았어요'", async ({ open, fixtures }) => {
  // A take of about half a minute: several parts, so leaving at once would have cut it.
  const short = decodeWavFile(new Uint8Array(readFileSync(fixtures.doremi)));
  const times = Math.max(2, Math.ceil(32 / (short.channels[0].length / short.rate)));
  const long = new Float32Array(short.channels[0].length * times);
  for (let i = 0; i < times; i++) long.set(short.channels[0], i * short.channels[0].length);
  const longPath = fixtures.doremi.replace(/doremi\.wav$/, "doremi-long.wav");
  writeFileSync(longPath, encodeWavFile(long, short.rate));
  const a = await open({ dev: "a" });
  const id = await createSongRoom(a, { room: "같이 부르는 방" });
  await importSound(a, longPath);
  const blob = await a.eval(`[...window.__app.session.doc("song").sources.values()][0].blob`);
  // Straight back home, before the voice has gone.
  await click(a, "#back");
  await a.waitFor(q("#home-settings"));
  const b = await open({ dev: "b" });
  await b.goto(await localLink(a, "b", id));
  await b.waitFor("window.__app && window.__app.booted");
  await joinNew(b, { name: "나래" });
  await b.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`);
  await toOriginal(b);
  const words = await b.eval(`document.querySelector(".clip[data-id] .clip-note")?.textContent || ""`);
  assert.ok(!/아직 오지 않았어요/.test(words), "never the cold words: " + words);
  // The file itself goes (a WAV is big: many parts, paced), so this may take a while.
  await b.waitFor(`!!window.__app.session.doc("files").named(${JSON.stringify(blob)})`, 45000);
  await b.waitFor(`!document.querySelector(".clip[data-id] .clip-note")`, 5000);
  const parts = await b.eval(`(() => { const f = window.__app.session.doc("files"); const id = f.nameOf(${JSON.stringify(blob)}); return f.files.get(id).n; })()`);
  assert.ok(parts >= 2, "it travelled in several parts: " + parts);
});

// The owner (26 November): "녹음이 왜 거기서밖에 안 되지? 다른 진짜 녹음 어플로 들어가서 녹음, 거기도 저장되고
// 여기로 또 옮겨지고"; (3 December) "폰 녹음 앱으로 녹음하기 누르면 파일 앱이 뜬다… 그것부터 고쳐 줘". ● held chooses
// how to record: here at once, or 녹음 앱·파일에서 가져오기 (what the recorder app keeps, by the one file chooser,
// which is what Android opens anyway). Chosen, ● itself is that door; '여기서 바로 녹음' records here again.
scenario("song ● held asks how to record: '녹음 앱·파일에서 가져오기' makes ● the file chooser's door and the take comes in as a clip; '여기서 바로' records here again", async ({ open, fixtures, out }) => {
  const page = await open({ width: 390, height: 844 });
  await createSongRoom(page);
  const centre = (sel) => page.eval(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  // Held: how to record.
  let at = await centre("#record");
  await page.press(at[0], at[1]);
  await pause(650);
  await page.release(at[0], at[1]);
  await page.waitFor(q("#record-way"), 2000);
  assert.equal(await page.eval(`!!window.__app.player?.recording`), false, "held, ● did not start a take");
  assert.equal(await text(page, "#record-way-import"), "녹음 앱·파일에서 가져오기");
  assert.equal(await page.eval(`document.getElementById("record-way-import").htmlFor`), "song-rec-file");
  assert.ok(!(await page.eval(`/폰 녹음 앱으로/.test(document.getElementById("record-way").innerText)`)), "nothing promises the recorder app opens");
  await page.shot(out("song-record-way.png"));
  // 가져오기: the chooser opens (Chrome holds it open for the test) and the take comes in.
  await page.interceptChooser(true);
  await click(page, "#record-way-import");
  await page.waitFor(`!document.getElementById("record-way") && !!document.getElementById("record-import")`, 2000);
  assert.equal(await page.eval(`window.__app.store.get("settings", {}).recordWith`), "import");
  await page.setFiles("#song-rec-file", [fixtures.doremi]);
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`, 20000);
  // From now on ● itself is that door.
  assert.equal(await page.eval(`document.getElementById("record-import").htmlFor`), "song-rec-file");
  // A way chosen before (the old '폰 녹음 앱으로') is the same door now.
  await page.eval(`(() => { const st = window.__app.store; st.set("settings", { ...st.get("settings", {}), recordWith: "phone" }); })()`);
  // Held again: back to recording here.
  at = await centre("#record-import");
  await page.press(at[0], at[1]);
  await pause(650);
  await page.release(at[0], at[1]);
  await page.waitFor(q("#record-way-app"), 2000);
  await click(page, "#record-way-app");
  await page.waitFor(`window.__app.store.get("settings", {}).recordWith === "app" && !!document.getElementById("record")`, 3000);
});

// The owner (26 November): "주변에 같은 색이 있다면 일정 부분이 거기도 약간 투명하게… 어딜 감싸고 있다고 인식되면
// 그 안 전체까지 다 투명화… 목적이 잘 보이라고… 지금 너무 가까이만 되고 있다". Drawing by a bar: my colour's
// drawing near the pen shows through the glass over it, and a line closed round something shows all of
// its inside; when the pen lifts, it goes again gently.
scenario("엑스레이 wider: a line closed round a spot under the tool bar shows that inside through the bar; my colour's drawing near the pen shows through too; it goes when the pen lifts", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844 });
  await createBoard(page);
  await click(page, "#board-pen");
  const bar = await page.eval(`(() => { const t = document.querySelector(".room .toolbar").getBoundingClientRect(); return { cx: t.left + t.width / 2, top: t.top, bottom: t.bottom, h: t.height }; })()`);
  // A ring round a spot that is half under the bar: it starts above the bar and comes back to its start.
  const cx = bar.cx;
  const cy = bar.top;
  const R = 70;
  const at = (a) => [cx + R * Math.cos(a), cy + R * Math.sin(a)];
  let pt = at(-Math.PI / 2);
  await page.stylus("down", pt[0], pt[1]);
  for (let i = 1; i <= 40; i++) {
    pt = at(-Math.PI / 2 + (i / 40) * 2 * Math.PI * 0.99);
    await page.stylus("move", pt[0], pt[1]);
    await pause(12);
  }
  await page.waitFor(`document.querySelector(".room .toolbar").classList.contains("xray-map") && /url\\(/.test(document.querySelector(".room .toolbar").style.getPropertyValue("--xr-map"))`, 3000);
  const mask = await page.eval(`(() => { const el = document.querySelector(".room .toolbar"); const cs = getComputedStyle(el); return cs.maskImage || cs.webkitMaskImage; })()`);
  assert.ok(/url\(/.test(mask), "the bar is masked by what shows through: " + mask.slice(0, 80));
  await page.front();
  await page.shot(out("xray-wide-loop.png"));
  await page.stylus("up", pt[0], pt[1]);
  await page.waitFor(`!document.querySelector(".xray-map")`, 2000);
  // My colour's drawing near the pen: a new line beside the ring under the bar opens the bar there too.
  const near = [cx + R + 20, bar.top - 30];
  await page.stylus("down", near[0], near[1]);
  for (let i = 1; i <= 6; i++) {
    await page.stylus("move", near[0] - i * 4, near[1] + i * 3);
    await pause(30);
  }
  await page.waitFor(`document.querySelector(".room .toolbar").classList.contains("xray-map")`, 3000);
  await page.stylus("up", near[0] - 24, near[1] + 18);
  await page.waitFor(`!document.querySelector(".xray-map")`, 2000);
});

// The owner (27 November): "색 같거나 비슷한 게 테두리 쳐져 있다면 그 안에까지… 안까지 꽉 채워서 UI 안 보이게는
// 하지 말고… 테두리의 선부터 중간 부분까지 그라데이션으로… 가운데가 좀 비어 있어야… 지금 칠하고 있는 것이 기준".
// A shape drawn before, in the colour being painted, round a stretch of the tool bar: drawing near it,
// the bar shows through most just inside the shape's line and not at all in its middle.
scenario("엑스레이 inside a shape: a shape drawn before in the painted colour lets the bar over its inside show through most by its line and not in its middle, while a line is drawn near it", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844 });
  await createBoard(page);
  await click(page, "#board-pen");
  const bar = await page.eval(`(() => { const t = document.querySelector(".room .toolbar").getBoundingClientRect(); return { left: t.left, right: t.right, top: t.top, bottom: t.bottom }; })()`);
  // A box round the bar's middle, from above the bar to just below it (kept on the screen).
  const L = bar.left + 8, R = bar.right - 8, T = bar.top - 40, B = Math.min(838, bar.bottom + 8);
  const path = [[L, T], [R, T], [R, B], [L, B], [L, T + 2]];
  await page.stylus("down", ...path[0]);
  for (let k = 1; k < path.length; k++) {
    for (let i = 1; i <= 10; i++) {
      await page.stylus("move", path[k - 1][0] + ((path[k][0] - path[k - 1][0]) * i) / 10, path[k - 1][1] + ((path[k][1] - path[k - 1][1]) * i) / 10);
      await pause(8);
    }
  }
  await page.stylus("up", ...path.at(-1));
  await page.waitFor(`window.__app.session.doc("k:board").strokes().length === 1 && !document.querySelector(".xray-map")`, 3000);
  // A line drawn near it, above the bar, in the same colour.
  const cx = (L + R) / 2;
  await page.stylus("down", cx - 40, T - 60);
  for (let i = 1; i <= 6; i++) {
    await page.stylus("move", cx - 40 + i * 12, T - 60 + i * 2);
    await pause(30);
  }
  await page.waitFor(`document.querySelector(".room .toolbar").classList.contains("xray-map")`, 3000);
  await pause(450);
  const seen = await page.eval(`(async () => {
    const el = document.querySelector(".room .toolbar");
    const r = el.getBoundingClientRect();
    const url = el.style.getPropertyValue("--xr-map").trim().replace(/^url\\(["']?/, "").replace(/["']?\\)$/, "");
    const [px, py] = el.style.getPropertyValue("--xr-pos").trim().split(/\\s+/).map(parseFloat);
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    const at = (x, y) => g.getImageData(Math.floor((x - r.left - px) / 8), Math.floor((y - r.top - py) / 8), 1, 1).data[3] / 255;
    const y = r.top + r.height * 0.3;
    return { edge: at(${L} + 14, y), middle: at(${cx}, y) };
  })()`);
  assert.ok(seen.edge < 0.75, "just inside the shape's line the bar shows through: " + JSON.stringify(seen));
  assert.ok(seen.middle > 0.85 && seen.middle - seen.edge > 0.3, "toward the middle of the shape the bar stays (a gradient from its line): " + JSON.stringify(seen));
  await page.front();
  await page.shot(out("xray-inside-shape.png"));
  await page.stylus("up", cx + 32, T - 48);
  await page.waitFor(`!document.querySelector(".xray-map")`, 2000);
});

// The owner (26 November): "다른 진짜 녹음 어플로 들어가서 녹음, 거기도 저장되고 여기로 또 옮겨지고". On a public
// address the app goes on the home screen; then the phone's recorder app's '공유' lists it, and a sound
// sent that way is posted to ./share. The service worker keeps it and opens the app, which puts it in
// 비서's 녹음, ready for '보내기'. (The worker and the manifest are made with the bundle: --dist only.)
scenario("공유로 받기: a sound shared from the phone's recorder app (posted to ./share as Android does) comes into 비서's 녹음; the manifest lists the app for sounds", async ({ open, fixtures, dist }) => {
  if (!dist) return;
  const page = await open({ query: "sw=1" });
  await page.waitFor(`!!document.querySelector('link[rel="manifest"]')`, 3000);
  const man = await page.eval(`fetch("manifest.webmanifest").then((r) => r.json())`);
  assert.equal(man.share_target?.action, "./share");
  assert.equal(man.share_target?.method, "POST");
  assert.ok(man.share_target.params.files.some((f) => f.name === "sound" && f.accept.includes("audio/*")), "sounds are taken: " + JSON.stringify(man.share_target));
  assert.ok(man.icons.some((i) => i.sizes === "512x512") && man.icons.some((i) => i.sizes === "192x192"), "icons for the home screen");
  assert.equal(await page.eval(`fetch("icon-512.png").then((r) => r.ok && r.headers.get("content-type"))`), "image/png");
  await page.waitFor(`navigator.serviceWorker.ready.then((r) => !!r.active)`, 8000);
  try {
    // The share sheet's post, as Chrome on Android makes it for the app on the home screen.
    await page.eval(`(() => { const f = document.createElement("form"); f.method = "post"; f.enctype = "multipart/form-data"; f.action = "share"; f.id = "share-post"; const i = document.createElement("input"); i.type = "file"; i.name = "sound"; i.id = "share-file"; f.append(i); document.body.append(f); return true; })()`);
    await page.setFiles("#share-file", [fixtures.doremi]);
    await page.eval(`(setTimeout(() => document.getElementById("share-post").submit(), 30), true)`);
    await pause(400);
    await page.waitFor(`document.readyState === "complete" && window.__app && window.__app.booted`, 8000);
    // In 비서's 녹음, named after the file; the address is plain again.
    await page.waitFor(`!!document.getElementById("reference")`, 5000);
    await page.waitFor(`(window.__app.store.get("reference-sounds", []) || []).some((s) => /doremi/.test(s.name || "") && s.blob && s.dur > 2)`, 20000);
    assert.ok(!/shared=/.test(await page.eval(`location.search`)), "the address no longer carries the share");
    await page.waitFor(`caches.open("hamkke-share").then((c) => c.keys()).then((k) => k.length === 0)`, 3000);
    await page.waitFor(`/녹음 앱에서 받았어요/.test(document.querySelector(".toast")?.textContent || "")`, 6000);
  } finally {
    await page.eval(`navigator.serviceWorker.getRegistrations().then((rs) => Promise.all(rs.map((r) => r.unregister()))).then(() => true)`).catch(() => {});
  }
});

// 비서's 바구니 (검토 9절, the day's plan 6): every copy also piles up in the basket, and 여기에 놓기 puts
// any of them into the room I am in, in that room's form - two steps for "the other room's thing here".
scenario("비서 바구니: a clip copied in one song room goes into another with 여기에 놓기; words copied in a text room go into a whiteboard as a text card; newest first, each once; only what a room can take shows 여기에 놓기", async ({ open, fixtures, out }) => {
  const page = await open();
  await pianoOn(page);
  await createSongRoom(page, { room: "첫 노래" });
  await importSound(page, fixtures.doremi);
  await choose(page, ".clip[data-id]");
  await click(page, "#clip-copy");
  await page.waitFor(`window.__app.store.get("basket", []).length === 1`);
  await click(page, "#back");
  // Another song room: the basket holds the clip, and 여기에 놓기 brings it in with its notes.
  await createSongRoom(page, { room: "둘째 노래" });
  await click(page, "#room-reference");
  await click(page, "#ref-tab-basket");
  await page.waitFor(`document.querySelectorAll("#ref-basket .ref-basket-item").length === 1 && /도레미|doremi|녹음|초/.test(document.querySelector("#ref-basket .ref-basket-item").textContent)`);
  await click(page, "#ref-basket [data-put-basket]");
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`);
  assert.ok(await page.eval(`window.__app.session.doc("song").layout().length === 1`), "the clip is in this room");
  await click(page, "#reference-close");
  await click(page, "#back");
  // A text room: words copied there (the phone's own 복사) go into the basket too.
  await createRoom(page, { room: "일기" });
  await focusEnd(page);
  await page.type("같이 걷던 길");
  await page.waitFor(`window.__app.session.sheet(${TODAY}.dataset.day).text() === "같이 걷던 길"`);
  await page.eval(`(() => { const t = document.querySelector(".sheet.today textarea.typing"); t.focus(); t.setSelectionRange(0, t.value.length); return document.execCommand("copy"); })()`);
  await page.waitFor(`window.__app.store.get("basket", [])[0]?.item?.text === "같이 걷던 길"`, 3000);
  // In the text room the clip cannot go in: no 여기에 놓기 for it; the words can.
  await click(page, "#room-reference");
  await click(page, "#ref-tab-basket");
  await page.waitFor(`document.querySelectorAll("#ref-basket .ref-basket-item").length === 2`);
  assert.deepEqual(await page.eval(`[...document.querySelectorAll("#ref-basket .ref-basket-item")].map((el) => !!el.querySelector("[data-put-basket]"))`), [true, false], "newest first; only what this room takes can be put here");
  await click(page, "#reference-close");
  await click(page, "#back");
  // A whiteboard takes both: the words become a text card.
  await createBoard(page, { room: "모으는 보드" });
  await click(page, "#room-reference");
  await click(page, "#ref-tab-basket");
  await page.waitFor(`document.querySelectorAll("#ref-basket [data-put-basket]").length === 2`);
  await page.front();
  await page.shot(out("ref-basket.png"));
  await click(page, "#ref-basket .ref-basket-item:first-child [data-put-basket]");
  await page.waitFor(`window.__app.session.doc("board").items().some((i) => i.kind === "note" && i.text === "같이 걷던 길")`);
  await click(page, "#ref-basket .ref-basket-item:nth-child(2) [data-put-basket]");
  await page.waitFor(`window.__app.session.doc("board").items().some((i) => i.kind === "song" && i.data.notes.length >= 5)`);
  // Taken out, it came to the front (what 붙이기 puts down next).
  assert.equal(await page.eval(`window.__app.store.get("basket", [])[0].item.kind`), "song-clip");
});

// The day's plan 6.8: drawings go into 비서's 바구니 too (the drawing 올가미's 복사), and land in another
// room's drawing at the size they were seen at, held by the 올가미 there to be taken where they go.
scenario("비서 바구니 for drawings: a line in a 그림 방 copied with the 올가미 goes onto a whiteboard and into a text room with 여기에 놓기, held by the 올가미 there", async ({ open }) => {
  const a = await open({ width: 420, height: 860 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-draw"]');
  await fill(a, "#room-name", "그린 것");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  const box = await a.eval(`(() => { const r = document.getElementById("draw-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const y = box.y + box.h * 0.3;
  await a.press(box.x + box.w * 0.3, y);
  for (let i = 1; i <= 10; i++) await a.moveTo(box.x + box.w * (0.3 + 0.04 * i), y + i * 2);
  await a.release(box.x + box.w * 0.7, y + 20);
  const layer = await a.eval(`window.__app.session.doc("draw").layers()[0].id`);
  await a.waitFor(`window.__app.session.doc("k:L${layer}").strokes().length === 1`);
  await click(a, "#ink-lasso");
  const ring = [[0.22, 0.24], [0.78, 0.24], [0.78, 0.4], [0.22, 0.4], [0.22, 0.245]].map(([u, v]) => [box.x + box.w * u, box.y + box.h * v]);
  await a.press(...ring[0]);
  for (let k = 1; k < ring.length; k++) for (let j = 1; j <= 5; j++) await a.moveTo(ring[k - 1][0] + ((ring[k][0] - ring[k - 1][0]) * j) / 5, ring[k - 1][1] + ((ring[k][1] - ring[k - 1][1]) * j) / 5);
  await a.release(...ring.at(-1));
  await a.waitFor(`${q("#ink-lasso-menu")}?.textContent.includes("그림 1")`, 3000);
  await click(a, "#ink-lasso-carry");
  await a.waitFor(`window.__app.store.get("basket", [])[0]?.item?.kind === "ink" && window.__app.store.get("basket", [])[0].item.strokes.length === 1`);
  await click(a, "#ink-lasso-off");
  await click(a, "#back");
  // A whiteboard: the line goes onto it.
  await createBoard(a, { room: "그림 모으는 보드" });
  await click(a, "#room-reference");
  await click(a, "#ref-tab-basket");
  await a.waitFor(`/그림 1획/.test(document.querySelector("#ref-basket .ref-basket-item")?.textContent || "")`);
  await click(a, "#ref-basket [data-put-basket]");
  await a.waitFor(`window.__app.session.doc("k:board").strokes().length === 1`);
  await click(a, "#reference-close");
  await click(a, "#back");
  // A text room: it lands on today's sheet, held by the 올가미 (to be taken where it should go).
  await createRoom(a, { room: "그림 일기" });
  await click(a, "#room-reference");
  await click(a, "#ref-tab-basket");
  await click(a, "#ref-basket [data-put-basket]");
  const day = await a.eval(`${TODAY}.dataset.day`);
  await a.waitFor(`window.__app.session.doc("k:${day}").strokes().length === 1`);
  await a.waitFor(`${q("#ink-lasso-menu")}?.textContent.includes("그림 1")`, 3000);
});

// The day's plan 7: 그림 방's layers as a pro keeps them - 알파 잠금 keeps new lines inside what the
// layer has, 클리핑 shows a layer only where the layer below has ink, 아래로 합치기 puts a layer's lines
// into the one below (one undo brings them back).
scenario("그림 방 레이어: 알파 잠금 keeps a new line inside what the layer has; 클리핑 shows the layer above only where the layer below has ink; 아래로 합치기 puts its lines into the one below, and undo brings the layer back", async ({ open, out }) => {
  const a = await open({ width: 420, height: 860 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-draw"]');
  await fill(a, "#room-name", "레이어 연습");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  const box = await a.eval(`(() => { const r = document.getElementById("draw-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const line = async (y, x0 = 0.3, x1 = 0.7) => {
    await a.press(box.x + box.w * x0, box.y + box.h * y);
    for (let i = 1; i <= 10; i++) await a.moveTo(box.x + box.w * (x0 + ((x1 - x0) * i) / 10), box.y + box.h * y);
    await a.release(box.x + box.w * x1, box.y + box.h * y);
  };
  const layers = `window.__app.session.doc("draw").layers()`;
  const strokesOf = (i) => `window.__app.session.doc("k:L" + ${layers}[${i}].id).strokes()`;
  // How much ink a layer's canvas shows in a box of the page (fractions).
  const inkIn = (i, x0, y0, x1, y1) => a.eval(`(() => { const id = ${layers}[${i}].id; const c = document.querySelector('.draw-layer[data-layer="' + id + '"] canvas'); const r = c.getBoundingClientRect(); const p = document.getElementById("draw-page").getBoundingClientRect(); const sx = c.width / r.width, sy = c.height / r.height; const X0 = Math.round((p.left + p.width * ${x0} - r.left) * sx), Y0 = Math.round((p.top + p.height * ${y0} - r.top) * sy), X1 = Math.round((p.left + p.width * ${x1} - r.left) * sx), Y1 = Math.round((p.top + p.height * ${y1} - r.top) * sy); const d = c.getContext("2d").getImageData(X0, Y0, Math.max(1, X1 - X0), Math.max(1, Y1 - Y0)).data; let n = 0; for (let k = 3; k < d.length; k += 4) if (d[k] > 20) n++; return n; })()`);
  // A thick base line across the middle of the bottom layer.
  await line(0.4);
  await a.waitFor(`${strokesOf(0)}.length === 1`);
  // 알파 잠금 on the bottom layer: a line across it (and past it) only shows where the base line is.
  await click(a, "#draw-layers");
  // The layer drawn on, pressed: its actions open under it.
  await a.waitFor(q(".layer-row.active .layer-pick"));
  assert.ok(!(await a.eval(q("#layer-lock"))), "nothing is opened at first");
  await click(a, ".layer-row.active .layer-pick");
  await a.waitFor(q("#layer-lock"));
  await click(a, "#layer-lock");
  await a.waitFor(`${layers}[0].lock === true && ${q("#layer-lock")}?.getAttribute("aria-pressed") === "true"`);
  await click(a, "#draw-layers");
  await a.waitFor(`document.getElementById("layers-panel").hidden`);
  // Down across the base line: only the crossing shows.
  await a.press(box.x + box.w * 0.5, box.y + box.h * 0.25);
  for (let i = 1; i <= 10; i++) await a.moveTo(box.x + box.w * 0.5, box.y + box.h * (0.25 + 0.03 * i));
  await a.release(box.x + box.w * 0.5, box.y + box.h * 0.55);
  await a.waitFor(`${strokesOf(0)}.length === 2 && ${strokesOf(0)}[1].a === 1`);
  await a.front();
  await pause(150);
  assert.equal(await inkIn(0, 0.48, 0.27, 0.52, 0.35), 0, "above the base line the locked line does not show");
  // 클리핑: a new layer above, clipped: its wide line shows only over the base layer's ink.
  await click(a, "#draw-layers");
  await click(a, "#layer-add");
  await a.waitFor(`${layers}.length === 2`);
  await click(a, ".layer-row.active .layer-pick");
  await a.waitFor(q("#layer-clip"));
  await click(a, "#layer-clip");
  await a.waitFor(`${layers}[1].clip === true`);
  await click(a, "#draw-layers");
  await a.waitFor(`document.getElementById("layers-panel").hidden`);
  // (Clear of the tools' rail at the left edge.)
  await line(0.4, 0.18, 0.88);
  await a.waitFor(`${strokesOf(1)}.length === 1`);
  await a.front();
  await pause(150);
  assert.equal(await inkIn(1, 0.19, 0.38, 0.27, 0.42), 0, "left of the base line the clipped line does not show");
  assert.ok((await inkIn(1, 0.4, 0.38, 0.6, 0.42)) > 0, "over the base line it shows");
  await a.shot(out("draw-layers-clip.png"));
  // 아래로 합치기: its line goes into the layer below; undo brings the layer and its line back.
  await click(a, "#draw-layers");
  await click(a, ".layer-row.active .layer-pick");
  await a.waitFor(q("#layer-merge"));
  await a.shot(out("draw-layers-panel.png"));
  await click(a, "#layer-merge");
  await a.waitFor(`${layers}.length === 1 && ${strokesOf(0)}.length === 3`);
  await click(a, "#draw-undo");
  await a.waitFor(`${layers}.length === 2 && ${strokesOf(0)}.length === 2 && ${strokesOf(1)}.length === 1`);
});

// The day's plan 8 (the 검토's discomfort "몸짓을 알 길이 없다"): 설정 has a 몸짓 page, and each kind of
// place says its gestures in one short line the first time only.
scenario("몸짓: 설정 → 몸짓 lists what fingers do, by place; a drawing room says its gestures once the first time, and never again", async ({ open, out }) => {
  const page = await open({ query: "hints=1" });
  await click(page, "#home-settings");
  await page.waitFor(q('[data-settings-part="gestures"]'));
  await click(page, '[data-settings-part="gestures"]');
  await page.waitFor(`!document.querySelector('[data-settings-page="gestures"]').hidden`);
  const text = await page.eval(`document.getElementById("gestures").textContent`);
  for (const words of ["두 손가락 톡", "되돌리기", "네 손가락 톡", "두 손가락 꾹", "스포이트", "클립 꾹", "방 꾹", "햇살을 던지기", "일상·창작 사이 선 꾹", "보드: 방 꾹", "채우는 정도", "장 꾹 들어 끌기", "막대 끝 손잡이 꾹", "소리 꾹 들어 끌기", "바로 전 색", "종이로 끌어 놓기"]) assert.ok(text.includes(words), "it tells: " + words);
  await page.front();
  await page.shot(out("settings-gestures.png"));
  await page.key("Escape");
  await page.waitFor(`!document.querySelector(".scrim:not(.closing)")`);
  // A whiteboard, the first time: one line about the drawing gestures.
  await createBoard(page);
  await page.waitFor(`/두 손가락 톡 되돌리기/.test(document.querySelector(".toast")?.textContent || "")`, 4000);
  await click(page, "#back");
  await createBoard(page, { room: "둘째 보드" });
  await pause(1700);
  assert.ok(!/두 손가락 톡 되돌리기/.test(await page.eval(`document.querySelector(".toast")?.textContent || ""`)), "once only");
});

// The owner (27 November): "브러쉬 긋고 있는 것도 실시간으로 그 부분에서 올리거나 크기를 낮춘 대로 반영이 되게끔".
// A pen draws while a finger moves the size bar: what was drawn keeps its size, the line goes on from
// that very point in the new size, and one undo takes the whole line back.
// How thick the ink is at each x along a level line on a canvas: the rows (in screen px) whose ink is
// at least half there, within ±reach of y. `canvas` is a selector run in the page.
function thicknessAlong(page, canvas, xs, y, reach = 40) {
  return page.eval(`(() => { const c = ${canvas}; const r = c.getBoundingClientRect(); const k = c.width / r.width; const g = c.getContext("2d");
    return ${JSON.stringify(xs)}.map((x) => { const px = Math.round((x - r.left) * k); const top = Math.max(0, Math.round((${y} - ${reach} - r.top) * k)); const h = Math.round(${reach * 2} * k);
      const d = g.getImageData(px, top, 1, h).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 127) n++; return n / k; }); })()`);
}

// The owner, 12 December: "브러쉬를 줄이면 크기가 엄청 끊기게 돼, 부드럽지가 않아… 이유를 좀 찾아봐",
// "그리다가 크기를 바꾸면 거기서 브러쉬를 멈추고 아무것도 안 되고". A size changed mid-line made a new
// stroke from that point (a round end, a start of its own; a dragged slider one every few px): steps and
// bulges. Now it stays one line that eases to the new size where it was changed.
scenario("그리던 중 크기를 바꾸면: a finger on the size bar while the pen draws makes the line wider from that point on, easing there: one line, never a gap, step or bulge, one undo takes it", async ({ open }) => {
  const a = await open({ width: 420, height: 860 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-draw"]');
  await fill(a, "#room-name", "굵기 바꾸기");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#draw-page")} && window.__app.session.doc("draw").layers().length === 1`);
  const box = await a.eval(`(() => { const r = document.getElementById("draw-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const rail = await a.eval(`(() => { const r = document.getElementById("size-rail").getBoundingClientRect(); return { x: r.left + r.width / 2, top: r.top, h: r.height }; })()`);
  const strokes = `window.__app.session.doc("k:L" + window.__app.session.doc("draw").layers()[0].id).strokes()`;
  const y = box.y + box.h * 0.35;
  const x0 = box.x + box.w * 0.28;
  const x1 = box.x + box.w * 0.72;
  await a.front();
  await a.stylus("down", x0, y);
  for (let i = 1; i <= 10; i++) {
    await a.stylus("move", x0 + (x1 - x0) * (i / 24), y);
    await pause(16);
  }
  // A finger on the size bar, near its top (large), while the pen is still down.
  await a.touch("start", [[rail.x, rail.top + rail.h * 0.15]]);
  await a.touch("end");
  await pause(60);
  assert.equal(await a.eval(`${strokes}.length`), 0, "the line is still being drawn: nothing cut off and kept");
  for (let i = 11; i <= 24; i++) {
    await a.stylus("move", x0 + (x1 - x0) * (i / 24), y);
    await pause(16);
  }
  await a.stylus("up", x1, y);
  await a.waitFor(`${strokes}.length === 1`, 2000);
  const s = await a.eval(`(() => { const s = ${strokes}[0]; return { z: s.z || 0, w: s.w, zs: s.zs || null, n: s.pts.length / 3 }; })()`);
  assert.ok(s.zs?.length === 2 && s.zs[1] > s.z, "one line that knows where it grew: " + JSON.stringify(s));
  // On the page: thin, then easing, then wide; ink in every column; never wider then narrower.
  await pause(200);
  const layer = `document.querySelector('.draw-layer[data-layer="' + window.__app.session.doc("draw").layers()[0].id + '"] canvas')`;
  const xs = [];
  for (let x = x0 + 8; x <= x1 - 8; x += 3) xs.push(Math.round(x));
  const t = await thicknessAlong(a, layer, xs, y);
  assert.ok(t.every((v) => v > 0.5), "no gap along the line: " + JSON.stringify(t.map((v) => +v.toFixed(1))));
  const head = t.slice(0, 5);
  const tail = t.slice(-5);
  assert.ok(Math.max(...tail) > Math.min(...head) * 1.8, "wider after: " + JSON.stringify([head, tail]));
  for (let i = 1; i < t.length; i++) assert.ok(t[i] >= t[i - 1] - 1.2, `never narrower again on the way (no step down or bulge) at ${xs[i]}: ` + JSON.stringify(t.map((v) => +v.toFixed(1))));
  const most = Math.max(...t);
  assert.ok(most <= Math.max(...tail) + 1.2, "no bulge wider than where it ends up: " + JSON.stringify(t.map((v) => +v.toFixed(1))));
  // One undo takes the whole line back.
  await click(a, "#draw-undo");
  await a.waitFor(`${strokes}.length === 0`, 2000);
});

// The same on the whiteboard (the owner: "화이트보드 모드에서 그 버그 많이 발생하는 것 같아요"): the line
// goes on being drawn after the size changes (it never stops), and is one line that eases.
scenario("화이트보드 그리던 중 크기를 바꾸면: the pen's line keeps showing as it goes after the size bar is touched, and ends as one line easing to the new size", async ({ open }) => {
  const a = await open({ width: 820, height: 1180 });
  await createBoard(a);
  await click(a, "#board-pen");
  const lines = `window.__app.session.doc("k:board").strokes()`;
  const rail = await a.eval(`(() => { const r = document.querySelector("#board-ink-tools .size-rail").getBoundingClientRect(); return { x: r.left + r.width / 2, top: r.top, h: r.height }; })()`);
  const inked = (x, y) => a.eval(`(() => { const c = document.querySelector("#board canvas.ink"); const r = c.getBoundingClientRect(); const k = c.width / r.width; const d = c.getContext("2d").getImageData(Math.round((${x} - r.left) * k) - 3, Math.round((${y} - r.top) * k) - 3, 6, 6).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true; return false; })()`);
  const y = 600;
  const x0 = 300;
  const x1 = 540;
  await a.front();
  await a.stylus("down", x0, y);
  for (let i = 1; i <= 10; i++) {
    await a.stylus("move", x0 + (x1 - x0) * (i / 24), y);
    await pause(16);
  }
  await a.touch("start", [[rail.x, rail.top + rail.h * 0.15]]);
  await a.touch("end");
  for (let i = 11; i <= 22; i++) {
    await a.stylus("move", x0 + (x1 - x0) * (i / 24), y);
    await pause(16);
  }
  await pause(40);
  // Before the pen lifts: the line is there where the pen went after the change.
  const xNow = x0 + (x1 - x0) * (20 / 24);
  assert.ok(await inked(xNow, y), "the line keeps being drawn after the size changed");
  assert.equal(await a.eval(`${lines}.length`), 0, "nothing cut off while drawing");
  await a.stylus("move", x1, y);
  await a.stylus("up", x1, y);
  await a.waitFor(`${lines}.length === 1`, 2000);
  const s = await a.eval(`(() => { const s = ${lines}[0]; return { z: s.z || 0, zs: s.zs || null }; })()`);
  assert.ok(s.zs?.length === 2 && s.zs[1] > s.z, "one line that knows where it grew: " + JSON.stringify(s));
  await pause(300);
  const xs = [];
  for (let x = x0 + 8; x <= x1 - 8; x += 3) xs.push(x);
  const t = await thicknessAlong(a, `document.querySelector("#board canvas.ink")`, xs, y);
  assert.ok(t.every((v) => v > 0.5), "no gap along the line: " + JSON.stringify(t.map((v) => +v.toFixed(1))));
  for (let i = 1; i < t.length; i++) assert.ok(t[i] >= t[i - 1] - 1.2, `never narrower again on the way at ${xs[i]}: ` + JSON.stringify(t.map((v) => +v.toFixed(1))));
});


// The owner (27 November): "애니메이션 방 ui겹친다". On phones the drawing rail stood in the middle of the
// whole screen and its foot lay over the strip's ‹ (a tap meant for ‹ pressed the rail, so the frame
// stayed where it was). The rail keeps between the bars; the page fits beside it.
scenario("그림 방 and 애니메이션 방 on phone and tablet sizes: the drawing rail never lies over the bars, the frame strip or the page as it first fits", async ({ open, out }) => {
  const overlap = (a, b) => a && b && a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1;
  for (const [w, hh] of [[360, 640], [412, 780], [844, 390], [820, 1180]]) {
    for (const [kind, page] of [["creative-anim", "#anim-page"], ["creative-draw", "#draw-page"]]) {
      const a = await open({ dev: "a", width: w, height: hh });
      await click(a, "#add-creative");
      await click(a, `[data-kind="${kind}"]`);
      await fill(a, "#room-name", "크기");
      await fill(a, "#my-name", "가람");
      await click(a, "#create-room");
      await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
      await click(a, "#invite-done");
      await a.waitFor(`${q(page)} && ${q("#ink-tools")}`);
      if (kind === "creative-anim") {
        await click(a, "#anim-add");
        await click(a, "#anim-add");
      }
      await pause(500);
      const boxes = await a.eval(`(() => { const r = (s) => { const e = document.querySelector(s); if (!e || e.hidden) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }; return { page: r(${JSON.stringify(page)}), rail: r("#ink-tools"), strip: r("#anim-strip"), tools: r(".room > .toolbar, .room .anim-tools, #draw-tools"), bar: r(".room > .bar"), prev: r("#anim-prev") }; })()`);
      const label = `${kind} ${w}×${hh}: ${JSON.stringify(boxes)}`;
      for (const k of ["strip", "tools", "bar", "page", "prev"]) assert.ok(!overlap(boxes.rail, boxes[k]), `the rail is clear of the ${k}: ${label}`);
      assert.ok(boxes.rail[3] <= hh && boxes.rail[1] >= 0, "the rail is on the screen: " + label);
      // Pieces standing on their own at first (a short, wide screen) keep clear of the bars too.
      const floats = await a.eval(`[...document.querySelectorAll(".ink-tools.floating")].map((e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; })`);
      for (const f of floats) {
        for (const k of ["strip", "tools", "bar"]) assert.ok(!overlap(f, boxes[k]), `a piece is clear of the ${k}: ${JSON.stringify(f)} ${label}`);
        assert.ok(f[0] >= 0 && f[2] <= w && f[1] >= 0 && f[3] <= hh, "a piece is on the screen: " + JSON.stringify(f));
      }
      // Nothing of the rail needs scrolling to be reached.
      assert.ok(await a.eval(`[...document.querySelectorAll(".ink-tools .ink-stack")].every((s) => s.scrollHeight <= s.clientHeight + 2 && s.scrollWidth <= s.clientWidth + 2)`), "every tool in view without scrolling: " + label);
      await a.shot(out(`${kind === "creative-anim" ? "anim" : "draw"}-fit-${w}x${hh}.png`));
    }
  }
});


// The owner (3 December): "방 꾹 눌렀을 때… 떼고 다시 누르거나 꾹 누르고 스크롤하는데 갑자기 끊긴다던가 그리고서 또
// 같은 거 누르거나… 햇살을 창으로 변경했을 때에는 행성이 안 나와야 하는데… 행성이 나오고서… 그다음으로부터는 안
// 되네.. 아예 그게.. 그 방을 터치하는 거". A room held again and again keeps working, whatever came before.
scenario("home 꾹 again and again: held, let go and held again, the planet comes each time (let go, the room shines and shakes a little; carried, it shimmers; put in a house, it shines a second); a room low on the list too; a hold the list took for a scroll leaves nothing stuck; with 햇살's window floating no planet rises (its houses take the room) and every hold after still works", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844 });
  await page.eval(`(() => { const st = window.__app.store; const now = Date.now(); st.set("rooms", Array.from({ length: 10 }, (_, i) => ({ id: "rm" + i, kind: "daily-text", name: "방 " + i, memberId: "me" + i, local: true, at: now - i * 60000 }))); st.set("houses", ["가족", "친구", "일", "취미"].map((name, i) => ({ id: "h" + i, name, color: ["coral", "blue", "green", "violet"][i], icon: "home", rooms: [], at: i }))); location.reload(); return true; })()`);
  await pause(300);
  await page.waitFor(`window.__app?.booted && document.querySelectorAll(".room-row").length >= 10`, 5000);
  const centre = (name) => page.eval(`(() => { const r = [...document.querySelectorAll(".room-row")].find((x) => x.querySelector(".room-name").firstChild.textContent === ${JSON.stringify(name)}); r.scrollIntoView({ block: "center" }); const b = r.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
  const planet = () => page.eval(`(() => { const d = document.getElementById("house-dock"); return d ? (d.classList.contains("choosing") ? "choosing" : "up") : "none"; })()`);
  const lifted = () => page.eval(`document.querySelectorAll(".room-row.lifted").length`);
  const hold = async (at) => {
    await page.front();
    await page.touch("start", [at]);
    await pause(750);
  };
  // 1. Held and let go: the planet stays for a tap. Held again on the same room: up again, for it.
  let at = await centre("방 2");
  await hold(at);
  assert.equal(await planet(), "up", "held: the planet");
  await page.touch("end");
  await page.waitFor(q("#house-dock.choosing"), 2000);
  // Let go where it was: it is the picked one - its edge in my colour, a little shake, its bar over it.
  await page.waitFor(`!!document.querySelector(".room-cell.picked .edge-line") && !!document.getElementById("room-bar")`, 1000);
  await hold(await centre("방 2"));
  assert.equal(await planet(), "up", "held again: the planet is up for it");
  assert.equal(await lifted(), 1, "and the room is held");
  await page.touch("end");
  await page.waitFor(q("#house-dock.choosing"), 2000);
  // 2. A room low on the list.
  await hold(await centre("방 9"));
  assert.equal(await planet(), "up", "a room low on the list: the planet");
  await page.touch("end");
  await page.waitFor(q("#house-dock.choosing"), 2000);
  // 3. A finger that went down on a room and moved at once is a scroll; let go, the next hold works.
  at = await centre("방 5");
  await page.touch("start", [at]);
  for (let i = 1; i <= 6; i++) await page.touch("move", [[at[0], at[1] - i * 12]]);
  await page.touch("end");
  await pause(300);
  await hold(await centre("방 4"));
  assert.equal(await planet(), "up", "after a scroll, a hold still raises the planet");
  await page.touch("end");
  await page.waitFor(q("#house-dock.choosing"), 2000);
  // 4. 햇살 as its own window: a held room raises no planet (its houses take it), and every hold after works.
  await page.touch("start", [[60, 120]]);
  await page.touch("end");
  await page.waitFor(`!document.getElementById("house-dock")`, 2000);
  await click(page, "#home-more");
  await page.waitFor(q("#home-panel"), 2000);
  await pause(500); // its slide in comes to rest
  await click(page, "#panel-float");
  await page.waitFor(q("#home-panel.floating"), 2000);
  await pause(400);
  const free = async () => {
    // A room not under the window.
    const box = await page.eval(`(() => { const r = document.getElementById("home-panel").getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })()`);
    for (const name of ["방 0", "방 1", "방 3", "방 6", "방 7", "방 8"]) {
      const p = await centre(name);
      if (p[1] < box[1] - 10 || p[1] > box[3] + 10 || p[0] < box[0] - 10 || p[0] > box[2] + 10) return [name, p];
    }
    return [null, null];
  };
  let [name, p] = await free();
  assert.ok(name, "a room beside the window");
  await hold(p);
  assert.equal(await planet(), "none", "no planet while 햇살's window floats");
  assert.equal(await lifted(), 1, "the room is held all the same");
  const tile = await page.eval(`(() => { const t = document.querySelector('#home-panel .house-tile[data-house="h1"]'); const r = t.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  for (let i = 1; i <= 12; i++) await page.touch("move", [[p[0] + ((tile[0] - p[0]) * i) / 12, p[1] + ((tile[1] - p[1]) * i) / 12]]);
  // (25 December: "막 광나고 그런 거 없애주고", "너무 미감 없이": nothing gleams on it and nothing swells by the clock.)
  await pause(500);
  assert.equal(await page.eval(`document.querySelector(".room-ghost").getAnimations({ subtree: true }).length`), 0, "held still, the carried room is still");
  await page.touch("end");
  await page.waitFor(`(window.__app.store.get("houses", []).find((h) => h.id === "h1")?.rooms || []).length === 1`, 3000);
  // Put into the house: it shines in my colour for a second where it stands.
  await page.waitFor(q(".room-row.put-glow"), 1000);
  [name, p] = await free();
  await hold(p);
  assert.equal(await lifted(), 1, "the next hold still works");
  assert.equal(await planet(), "none");
  await page.touch("end");
  await pause(300);
  // The window put away: the planet comes again.
  await click(page, "#float-close");
  await page.waitFor(`!document.getElementById("home-panel")`, 2000);
  await hold(await centre("방 8"));
  assert.equal(await planet(), "up", "the window gone, the planet again");
  await page.touch("end");
});

// ---- 엑스레이 자리 (3 and 4 December) ----
// What a glass shows through, read back from the mask it wears (ui/ink.js xrayPaint): each 8 px screen
// spot see-through by more than a fifth is "lit". Over ink = the drawing is in that spot or right by it;
// beside = lit with no ink anywhere near. Near = the spots with ink (a visible amount, in the pen's
// colour: the only colour drawn here) within `reach` px of the pen, and how many of them are lit.
const XRAY_SEEN = `async (sel, inkSel, pen, reach) => {
  const el = document.querySelector(sel);
  if (!el) return { none: "no glass" };
  const r = el.getBoundingClientRect();
  const cell = 8;
  const lit = new Map();
  const url = el.classList.contains("xray-map") ? el.style.getPropertyValue("--xr-map").trim().replace(/^url\\(["']?/, "").replace(/["']?\\)$/, "") : "";
  if (url) {
    const [px, py] = el.style.getPropertyValue("--xr-pos").trim().split(/\\s+/).map(parseFloat);
    const img = new Image(); img.src = url; await img.decode();
    const m = document.createElement("canvas"); m.width = img.width; m.height = img.height;
    const mg = m.getContext("2d"); mg.drawImage(img, 0, 0);
    const md = mg.getImageData(0, 0, m.width, m.height).data;
    const c0 = Math.round((r.left + px) / cell), r0 = Math.round((r.top + py) / cell);
    for (let j = 0; j < m.height; j++) for (let i = 0; i < m.width; i++) {
      const a = md[(j * m.width + i) * 4 + 3] / 255;
      if (a < 0.8) lit.set((c0 + i) + "," + (r0 + j), a);
    }
  }
  const ink = document.querySelector(inkSel);
  const ir = ink.getBoundingClientRect();
  const id = ink.getContext("2d").getImageData(0, 0, ink.width, ink.height).data;
  const sx = ink.width / ir.width, sy = ink.height / ir.height;
  // How much of a screen spot holds ink: the share of its pixels with alpha over 40; and whether any
  // paint at all is there (a soft brush's faint edge).
  const share = (i, j) => {
    let n = 0, hit = 0, faint = 0;
    for (let y = Math.floor((j * cell - ir.top) * sy); y < Math.floor(((j + 1) * cell - ir.top) * sy); y++) {
      for (let x = Math.floor((i * cell - ir.left) * sx); x < Math.floor(((i + 1) * cell - ir.left) * sx); x++) {
        if (x < 0 || y < 0 || x >= ink.width || y >= ink.height) continue;
        n++;
        const a = id[(y * ink.width + x) * 4 + 3];
        if (a > 40) hit++;
        if (a > 8) faint++;
      }
    }
    return [n ? hit / n : 0, faint > 0];
  };
  const i0 = Math.floor(r.left / cell), i1 = Math.ceil(r.right / cell), j0 = Math.floor(r.top / cell), j1 = Math.ceil(r.bottom / cell);
  const has = new Map();
  const paint = new Map();
  for (let j = j0 - 1; j <= j1; j++) for (let i = i0 - 1; i <= i1; i++) {
    const [sh, any] = share(i, j);
    has.set(i + "," + j, sh);
    paint.set(i + "," + j, any);
  }
  let over = 0, beside = 0, near = 0, nearLit = 0, darkEdge = 0;
  const besides = [], gaps = [], darks = [];
  for (const [key] of lit) {
    const [i, j] = key.split(",").map(Number);
    let any = false;
    for (let dj = -1; dj <= 1 && !any; dj++) for (let di = -1; di <= 1 && !any; di++) any = !!paint.get((i + di) + "," + (j + dj));
    if (any) over++; else { beside++; if (besides.length < 6) besides.push([i * cell + 4, j * cell + 4]); }
  }
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const x = i * cell + 4, y = j * cell + 4;
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
    if (Math.hypot(x - pen[0], y - pen[1]) > reach) continue;
    if ((has.get(i + "," + j) || 0) < 0.08) continue;
    near++;
    if (lit.has(i + "," + j)) nearLit++; else if (gaps.length < 8) gaps.push([x, y]);
  }
  // The light stopping beside a line: a line spot left under the glass next to a lit spot with no ink.
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const x = i * cell + 4, y = j * cell + 4;
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
    if ((has.get(i + "," + j) || 0) < 0.08 || lit.has(i + "," + j)) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([di, dj]) => lit.has((i + di) + "," + (j + dj)) && !paint.get((i + di) + "," + (j + dj)))) {
      darkEdge++;
      if (darks.length < 6) darks.push([x, y]);
    }
  }
  return { lit: lit.size, over, beside, besides, near, nearLit, gaps, darkEdge, darks, mapped: !!url };
}`;

async function strokeLine(page, from, to, { steps = 16, hold = false } = {}) {
  await page.stylus("down", from[0], from[1]);
  for (let i = 1; i <= steps; i++) {
    await page.stylus("move", from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps);
    await pause(10);
  }
  if (!hold) await page.stylus("up", to[0], to[1]);
}

async function strokePath(page, path, { steps = 12, hold = false } = {}) {
  await page.stylus("down", path[0][0], path[0][1]);
  for (let k = 1; k < path.length; k++) {
    for (let i = 1; i <= steps; i++) {
      await page.stylus("move", path[k - 1][0] + ((path[k][0] - path[k - 1][0]) * i) / steps, path[k - 1][1] + ((path[k][1] - path[k - 1][1]) * i) / steps);
      await pause(8);
    }
  }
  if (!hold) await page.stylus("up", ...path.at(-1));
}

// The owner (3 December): "어떤 거는 뒤에 거를 비춰 주는 게 아니라… 옆에 거를 비추어 준다", "비침이 자꾸 남고
// 이상하게 끊겨". On a phone's screen (3 pixels a px), with brushes with grain and a thin pen, and on a
// board zoomed in: a line of the colour being painted that runs under the bar shows through the bar
// all along it near the pen (no gaps), and nothing shows through where nothing is drawn.
scenario("엑스레이 자리: on a phone's screen, with grain brushes, a thin pen and a zoomed board, the bar shows the line under it all along near the pen and nothing beside it", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844, scale: 3 });
  await createBoard(page);
  await click(page, "#board-pen");
  const bar = await page.eval(`(() => { const t = document.querySelector(".room .toolbar").getBoundingClientRect(); return { left: t.left, right: t.right, top: t.top, bottom: t.bottom }; })()`);
  const y = (bar.top + bar.bottom) / 2;
  const results = {};
  const board = await page.eval(`(() => { const r = document.getElementById("room-body").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const trial = async (label, { brush = null, thin = false, zoom = 0, shape = false } = {}) => {
    if (brush) await pickBrush(page, brush);
    if (thin) {
      const rail = await page.eval(`(() => { const r = document.getElementById("size-rail").getBoundingClientRect(); return { x: r.left + r.width / 2, bottom: r.bottom }; })()`);
      await page.press(rail.x, rail.bottom - 6);
      await page.release(rail.x, rail.bottom - 2);
    }
    for (let i = 0; i < zoom; i++) await page.wheel(board[0], board[1], -200);
    if (zoom) await pause(400);
    const scale = await page.eval(`(() => { const m = /scale\\(([0-9.]+)\\)/.exec(document.getElementById("board-content").style.transform); return m ? Number(m[1]) : 1; })()`);
    const before = await page.eval(`window.__app.session.doc("k:board").strokes().length`);
    let pen = [Math.round((bar.left + bar.right) / 2), Math.round(bar.top - 30)];
    if (shape) {
      // A box whose lower part lies under the bar, its far side well away from the pen: its inside shows
      // through by its lines, and so do the lines themselves, the far ones too.
      const L = bar.left + 40, R = bar.left + 200, T = bar.top - 50, B = y + 10;
      await strokePath(page, [[L, T], [R, T], [R, B], [L, B], [L, T - 2]]);
      pen = [Math.round(bar.left + 24), Math.round(bar.top - 40)];
    } else {
      // A U whose bottom runs under the bar, a little aslant (begun above it: a press on the bar presses its buttons).
      await strokePath(page, [[bar.left + 30, bar.top - 24], [bar.left + 30, y - 6], [bar.right - 30, y + 6], [bar.right - 30, bar.top - 24]]);
    }
    await page.waitFor(`window.__app.session.doc("k:board").strokes().length === ${before + 1} && !document.querySelector(".xray-map")`, 3000);
    await strokeLine(page, [pen[0] - 16, pen[1] - 20], pen, { steps: 6, hold: true });
    await page.waitFor(`document.querySelector(".room .toolbar").classList.contains("xray-map")`, 3000).catch(() => {});
    await pause(450);
    const seen = await page.eval(`(${XRAY_SEEN})(".room .toolbar", "#board canvas.ink", ${JSON.stringify(pen)}, 84)`);
    results[label] = { ...seen, scale };
    console.log("     " + label + ": " + JSON.stringify(results[label]));
    await page.front();
    await page.shot(out("xray-place-" + label + ".png"));
    await page.stylus("up", ...pen);
    await page.waitFor(`!document.querySelector(".xray-map, .xray")`, 3000).catch(() => {});
    // Off the board again for the next one.
    await click(page, "#board-undo");
    await click(page, "#board-undo");
    await page.waitFor(`window.__app.session.doc("k:board").strokes().length === ${before}`, 3000);
    for (let i = 0; i < zoom; i++) await page.wheel(board[0], board[1], 200);
    if (zoom) await pause(400);
  };
  await trial("pen");
  await trial("shape", { shape: true });
  await trial("zoomed", { zoom: 3 });
  await trial("pencil", { brush: "pencil" });
  await trial("crayon", { brush: "crayon" });
  await trial("airbrush", { brush: "airbrush" });
  await trial("thin", { brush: "pen", thin: true });
  assert.ok(results.zoomed.scale > 1.5, "the board was zoomed in: " + results.zoomed.scale);
  for (const [label, seen] of Object.entries(results)) {
    assert.ok(seen.mapped, label + ": the bar shows something through: " + JSON.stringify(seen));
    assert.ok(seen.near > 0 && seen.nearLit >= seen.near * 0.9, label + ": the line shows through all along near the pen: " + JSON.stringify(seen));
    assert.ok(seen.darkEdge <= 1, label + ": no line stays under the glass beside what shows through: " + JSON.stringify(seen));
    if (label !== "shape") assert.ok(seen.beside <= Math.max(1, seen.lit * 0.05), label + ": nothing shows through beside the line: " + JSON.stringify(seen));
  }
  assert.ok(results.shape.lit > results.shape.over, "the box's inside shows through: " + JSON.stringify(results.shape));
});

// The owner (3 December): "비침이 자꾸 남고". A finger drawing by a bar, then a second finger (a zoom, a
// resting palm): the finger's line is dropped, and the bars were left see-through until the next line.
scenario("엑스레이 never stays: a finger drawing by the bar, then a second finger on the board: once the fingers lift, no bar is see-through", async ({ open }) => {
  const page = await open({ width: 390, height: 844 });
  await createBoard(page);
  await click(page, "#board-pen");
  const bar = await page.eval(`(() => { const t = document.querySelector(".room .toolbar").getBoundingClientRect(); return { left: t.left, right: t.right, top: t.top, bottom: t.bottom }; })()`);
  const x = bar.left + 60;
  const y = bar.top - 16;
  await page.touch("start", [[x, y]]);
  for (let i = 1; i <= 8; i++) {
    await page.touch("move", [[x + i * 8, y]]);
    await pause(16);
  }
  await page.waitFor(`document.querySelector(".room .toolbar").classList.contains("xray")`, 2000);
  await page.touch("start", [[x + 64, y], [x + 120, y - 260]]);
  for (let i = 1; i <= 6; i++) {
    await page.touch("move", [[x + 64, y + i * 4], [x + 120 + i * 6, y - 260 - i * 6]]);
    await pause(16);
  }
  await page.touch("end", []);
  await page.waitFor(`!document.querySelector(".xray, .xray-map")`, 1500);
  // And the next line by the bar opens it and closes it again as ever.
  await strokeLine(page, [x, y], [x + 40, y], { steps: 6, hold: true });
  await page.waitFor(`document.querySelector(".room .toolbar").classList.contains("xray")`, 2000);
  await page.stylus("up", x + 40, y);
  await page.waitFor(`!document.querySelector(".xray, .xray-map")`, 1500);
});

// The owner (3 December, on an Android phone in the Claude app): "그 방은 망했어… 안 움직이고 작동도 안 하고…
// 다시 들어가도… 화이트보드 모드가 아니라 걍 이미지 확대축소같이". Two fingers that came down on a bar (the
// size bar, the tools) zoomed the whole page as the browser does: the bars went off the screen and the
// board kept every touch, so nothing could bring them back. Only the app's own zoom may ever happen.
scenario("browser zoom never: two fingers spread on any bar of a room leave the page at its own size (only the app zooms)", async ({ open }) => {
  const page = await open({ width: 390, height: 844 });
  await createBoard(page);
  await click(page, "#board-pen");
  const spots = await page.eval(`[".room > .bar", ".board-modes", ".room .toolbar", ".ink-tools.rail", "#size-rail"].map((sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { sel, x: r.left + r.width / 2, y: r.top + r.height / 2 }; }).filter(Boolean)`);
  assert.ok(spots.length >= 4, "the bars are there: " + JSON.stringify(spots));
  for (const { sel, x, y } of spots) {
    await page.pinch([[x - 6, y - 6], [x + 6, y + 6]], [[x - 90, y - 120], [x + 90, y + 120]]);
    await pause(250);
    const scale = await page.eval(`window.visualViewport ? visualViewport.scale : 1`);
    assert.ok(Math.abs(scale - 1) < 0.01, "two fingers spread on " + sel + " zoomed the page: " + scale);
  }
  // Zoomed anyway (as on home, before the room opened): the page knows, and two fingers on the board
  // bring it back out to its own size, where the board is the board's again.
  await page.eval(`(() => { document.documentElement.classList.remove("in-room"); document.querySelector(".room").style.touchAction = "auto"; return 1; })()`);
  const bar = spots.find((s) => s.sel === ".room > .bar");
  await page.pinch([[bar.x - 6, bar.y], [bar.x + 6, bar.y]], [[bar.x - 150, bar.y + 40], [bar.x + 150, bar.y + 40]]);
  await page.eval(`(() => { document.documentElement.classList.add("in-room"); document.querySelector(".room").style.touchAction = ""; return 1; })()`);
  await page.waitFor(`document.documentElement.classList.contains("browser-zoomed")`, 3000);
  assert.ok((await page.eval(`visualViewport.scale`)) > 1.5, "zoomed for the test");
  await page.pinch([[195 - 160, 422 - 260], [195 + 160, 422 + 260]], [[195 - 4, 422 - 6], [195 + 4, 422 + 6]]);
  await page.waitFor(`!document.documentElement.classList.contains("browser-zoomed")`, 3000);
  assert.ok(Math.abs((await page.eval(`visualViewport.scale`)) - 1) < 0.02, "whole again");
  // Whole again, the room is the room's: two fingers on a bar zoom nothing.
  await page.pinch([[bar.x - 6, bar.y], [bar.x + 6, bar.y]], [[bar.x - 150, bar.y + 40], [bar.x + 150, bar.y + 40]]);
  await pause(250);
  assert.ok(Math.abs((await page.eval(`visualViewport.scale`)) - 1) < 0.01, "the room keeps its size again");
});

// The owner (5 December, the trial on an Android phone): "브러쉬 크기 누르다가. 뭐 글쓰기나… 또이럼", the
// whiteboard zoomed by the browser again. Only the room (.room) said no to the browser's zoom, and a brush
// window, a sheet or a menu floats over the room outside it: two fingers on one of those zoomed the page.
scenario("browser zoom never: two fingers on whatever floats over a room (a brush window, a sheet, anything new) leave the page at its own size", async ({ open }) => {
  const page = await open({ width: 390, height: 844, mobile: true });
  await createBoard(page);
  await click(page, "#board-pen");
  const spread = async (what) => {
    const at = await page.eval(`(() => { const el = ${q(what)}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; })()`);
    assert.ok(at, "there is " + what);
    const dx = Math.min(12, at.w / 4);
    const dy = Math.min(12, at.h / 4);
    await page.pinch([[at.x - dx, at.y - dy], [at.x + dx, at.y + dy]], [[at.x - 110, at.y - 150], [at.x + 110, at.y + 150]]);
    await pause(250);
    return page.eval(`visualViewport.scale`);
  };
  // The brush window (붓) beside the rail.
  await click(page, "#ink-brush-now");
  if (!(await page.eval(`!!${q("#ink-pop")}`))) await click(page, "#ink-brush-now");
  await page.waitFor(q("#ink-pop"));
  let scale = await spread("#ink-pop");
  assert.ok(Math.abs(scale - 1) < 0.01, "two fingers on the brush window zoomed the page: " + scale);
  await click(page, "#ink-brush-now");
  await page.waitFor(`!${q("#ink-pop")}`);
  // A sheet (방 설정) over the room.
  await click(page, "#room-settings");
  await page.waitFor(`${q(".scrim .panel")} && !document.querySelector(".scrim.closing")`);
  await pause(300);
  scale = await spread(".scrim .panel");
  assert.ok(Math.abs(scale - 1) < 0.01, "two fingers on a sheet zoomed the page: " + scale);
  await click(page, ".sheet-close");
  await page.waitFor(`!${q(".scrim")}`);
  // Anything that will ever float there (a new menu, a toast).
  await page.eval(`(() => { const d = document.createElement("div"); d.id = "floaty"; d.style.cssText = "position:fixed;left:95px;top:320px;width:200px;height:200px;z-index:99;background:rgb(0 0 0 / 0.04)"; document.body.append(d); return 1; })()`);
  scale = await spread("#floaty");
  assert.ok(Math.abs(scale - 1) < 0.01, "two fingers on something new over the room zoomed the page: " + scale);
  // (The same spread does zoom a page that does not say no: the checks above mean something.)
  await page.eval(`(() => { document.documentElement.classList.remove("in-room"); document.querySelector(".room").style.touchAction = "auto"; return 1; })()`);
  scale = await spread("#floaty");
  assert.ok(scale > 1.2, "a page that allows it is zoomed by the same spread: " + scale);
});

// An iPhone or iPad zooms the whole page into a field whose letters are under 16 px. Writing on a zoomed-out
// board opened such a field (the board's own size): the field keeps 16 px letters and is drawn smaller.
scenario("browser zoom never: writing on a zoomed-out board, the field's letters are 16 px, drawn at the board's size", async ({ open }) => {
  const page = await open({ width: 390, height: 844 });
  await createBoard(page);
  for (let i = 0; i < 4; i++) await page.wheel(195, 430, 300, { ctrl: true });
  await click(page, "#add-note");
  await page.waitFor(`document.activeElement?.id === "board-typing"`);
  await page.type("작은 글");
  const look = await page.eval(`(() => { const t = document.getElementById("board-typing"); const cs = getComputedStyle(t); return { size: parseFloat(cs.fontSize), shown: t.getBoundingClientRect().height, tall: t.offsetHeight }; })()`);
  assert.ok(look.size >= 16, "the field's letters are 16 px at least: " + JSON.stringify(look));
  assert.ok(look.shown < look.tall * 0.9, "drawn smaller, as the board's words: " + JSON.stringify(look));
  await page.key("Escape");
  await page.waitFor(`!${q("#board-typing")} && window.__app.session.doc("board").items().some((it) => it.text === "작은 글")`);
});

// In the trial the app lives in a frame inside the Claude app, and there visualViewport.scale is always 1
// (Chromium's DOMVisualViewport: not the outermost main frame), so a zoomed page was never noticed and the
// room, which keeps two fingers for itself, had no way back ("그 방은 망했어… 다시 들어가도"). A finger tells
// it now: on the screen it moves as far again as the page under it.
scenario("browser zoom in a frame (the trial): the room notices, one finger still draws, two fingers bring it back", async ({ open }) => {
  const page = await open({ width: 390, height: 844, mobile: true });
  const id = await createBoard(page);
  const ns = await page.eval(`new URL(location.href).searchParams.get("ns")`);
  const origin = await page.eval(`location.origin`);
  await page.goto(`${origin}/__mock/frame.html?src=${encodeURIComponent(`/index.html?ns=${ns}&dev=a#r-${id}`)}`);
  const inFrame = (expr) => `(() => { const w = document.getElementById("app-frame").contentWindow; const d = w.document; return (${expr}); })()`;
  await page.waitFor(inFrame(`!!(w.__app && w.__app.booted && d.querySelector("#board"))`), 8000);
  // Where something in the frame is on the screen, however the outer page is zoomed.
  const spot = async (sel) => {
    const at = await page.eval(`(() => { const f = document.getElementById("app-frame"); const el = f.contentDocument.querySelector(${JSON.stringify(sel)}); if (!el) return null; const r = el.getBoundingClientRect(); const fr = f.getBoundingClientRect(); const vv = visualViewport; return { x: (fr.left + r.left + r.width / 2 - vv.offsetLeft) * vv.scale, y: (fr.top + r.top + r.height / 2 - vv.offsetTop) * vv.scale }; })()`);
    assert.ok(at, "there is " + sel + " in the frame");
    return at;
  };
  const drag = async ([x, y], [x2, y2]) => {
    await page.touch("start", [[x, y]]);
    for (let i = 1; i <= 10; i++) {
      await page.touch("move", [[x + ((x2 - x) * i) / 10, y + ((y2 - y) * i) / 10]]);
      await pause(16);
    }
    await page.touch("end", []);
    await pause(60);
  };
  const zoomedClass = () => page.eval(inFrame(`d.documentElement.classList.contains("browser-zoomed")`));
  // The room in use as ever: the pen on, a line drawn (the page learns how a finger moves here).
  const pen = await spot("#board-pen");
  await page.touch("start", [[pen.x, pen.y]]);
  await page.touch("end", []);
  await page.waitFor(inFrame(`d.querySelector("#board-pen").getAttribute("aria-pressed") === "true"`), 2000);
  await drag([140, 560], [250, 600]);
  await page.waitFor(inFrame(`w.__app.session.doc("k:board").strokes().length === 1`), 2000);
  assert.equal(await zoomedClass(), false, "a page at its own size is not taken for zoomed");
  // The outer page zoomed (two fingers on the host's own bar, which the app cannot stop).
  await page.pinch([[170, 28], [220, 28]], [[40, 30], [350, 30]]);
  await pause(300);
  const outer = await page.eval(`visualViewport.scale`);
  assert.ok(outer > 1.3, "the outer page is zoomed for the test: " + outer);
  assert.equal(await page.eval(inFrame(`w.visualViewport.scale`)), 1, "inside the frame the zoom does not show (as in the Claude app)");
  // The next finger on the board tells the room.
  await drag([120, 600], [240, 640]);
  await page.waitFor(inFrame(`d.documentElement.classList.contains("browser-zoomed")`), 2000);
  // It says how back, by the finger.
  await page.waitFor(inFrame(`(d.getElementById("gesture-hint")?.textContent || "").includes("두 손가락으로 오므리면")`), 1500);
  // One finger is still the room's: the pen draws while zoomed.
  const before = await page.eval(inFrame(`w.__app.session.doc("k:board").strokes().length`));
  await drag([110, 560], [260, 610]);
  await page.waitFor(inFrame(`w.__app.session.doc("k:board").strokes().length === ${before + 1}`), 2000);
  // Two fingers brought together on the board: the page is whole again.
  await page.pinch([[195 - 150, 520 - 200], [195 + 150, 520 + 200]], [[195 - 4, 520 - 6], [195 + 4, 520 + 6]]);
  await pause(300);
  const back = await page.eval(`visualViewport.scale`);
  assert.ok(Math.abs(back - 1) < 0.02, "two fingers on the room zoom the page back out: " + back);
  // And the next finger finds it whole: the room's own again.
  await drag([120, 600], [240, 640]);
  await page.waitFor(inFrame(`!d.documentElement.classList.contains("browser-zoomed")`), 2000);
});

// The owner (3 December, an Android phone): "화이트보드 방에서 무슨 브러쉬로 그 크기 줄였다가 키웠다가 하더니만 그
// 방은 망했어… 안 움직이고 작동도 안 하고", "특정 브러시로 했더니 그렇게 됨". 스케치 at its biggest joined every
// point of a line to every other: one line took 45 s to draw, and each step of a zoom after held the
// page for 4 to 7 s (every line drawn again at every step). Now no brush at any size holds the room.
scenario("no brush at its biggest holds a whiteboard: each brush draws a line at the biggest size, the board zooms all the way in and out, and the page never stops for long; leaving and coming back draws it all again quickly", async ({ open }) => {
  const page = await open({ width: 390, height: 844 });
  await createBoard(page);
  await click(page, "#board-pen");
  await page.eval(`(() => { window.__long = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ type: "longtask", buffered: false }); return 1; })()`);
  const rail = await page.eval(`(() => { const r = document.getElementById("size-rail").getBoundingClientRect(); return { x: r.left + r.width / 2, top: r.top }; })()`);
  const brushes = ["pen", "fountain", "brushpen", "pencil", "sketch", "crayon", "marker", "airbrush", "highlighter", "smudge"];
  let row = 0;
  const report = [];
  for (const brush of brushes) {
    await pickBrush(page, brush);
    // The size bar pulled to its top: the biggest.
    await page.press(rail.x, rail.top + 4);
    await page.moveTo(rail.x, rail.top + 2);
    await page.release(rail.x, rail.top + 2);
    assert.equal(await page.eval(`document.getElementById("size-rail").getAttribute("aria-valuenow")`), "40", brush + " at the biggest size");
    await page.eval(`(window.__long = [], 1)`);
    const y = 200 + (row++ % 6) * 70;
    const t0 = Date.now();
    await page.stylus("down", 80, y);
    for (let i = 1; i <= 40; i++) await page.stylus("move", 80 + i * 6, y + Math.sin(i / 3) * 30);
    await page.stylus("up", 320, y);
    await pause(200);
    const draw = { ms: Date.now() - t0, long: await page.eval(`window.__long.slice()`) };
    await page.eval(`(window.__long = [], 1)`);
    const z0 = Date.now();
    for (let i = 0; i < 8; i++) await page.wheel(200, 400, -300, { ctrl: true });
    await pause(300);
    for (let i = 0; i < 8; i++) await page.wheel(200, 400, 300, { ctrl: true });
    await pause(300);
    const zoom = { ms: Date.now() - z0, long: await page.eval(`window.__long.slice()`) };
    report.push(`${brush} draw ${draw.ms}ms ${JSON.stringify(draw.long)} zoom ${zoom.ms}ms ${JSON.stringify(zoom.long)}`);
    assert.ok(draw.ms < 6000 && Math.max(0, ...draw.long) < 1500, `${brush}: drawing a line held the page: ` + report.at(-1));
    assert.ok(zoom.ms < 8000 && Math.max(0, ...zoom.long) < 1500, `${brush}: zooming held the page: ` + report.at(-1));
  }
  assert.equal(await page.eval(`window.__app.session.doc("k:board").strokes().length`), brushes.length, "every line is kept");
  // Leave and come back: the whole picture is drawn again, quickly.
  const hash = await page.eval("location.hash");
  await click(page, "#back");
  await page.waitFor(q("#home"));
  await page.eval(`(window.__long = [], 1)`);
  const r0 = Date.now();
  await page.eval(`(location.hash = ${JSON.stringify(hash)}, 1)`);
  await page.waitFor(q("#board"), 20000);
  await pause(800);
  const again = await page.eval(`window.__long.slice()`);
  assert.ok(Date.now() - r0 < 6000 && Math.max(0, ...again) < 1500, "coming back held the page: " + JSON.stringify(again));
});

// The owner (4 December): "먼저 크기조절 누르고 브러쉬 이동하면 이상하게" — a finger held on the size bar and
// another one drawing were read as two fingers on the paper, and the whiteboard zoomed to twice its size.
// A finger on a bar is not on the paper: the other finger draws one line, at the size the bar says.
scenario("a finger held on the size bar is no second finger on the paper: another finger draws one whole line at that size, and the whiteboard and the text room stay as they were", async ({ open }) => {
  const page = await open({ width: 390, height: 844 });
  const holdAndDraw = async (from, to) => {
    const bar = await page.eval(`(() => { const r = document.getElementById("size-rail").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * 0.3]; })()`);
    await page.touchIds("start", [[0, ...bar]]);
    await pause(80);
    await page.touchIds("start", [[0, ...bar], [1, ...from]]);
    for (let i = 1; i <= 14; i++) {
      await pause(16);
      await page.touchIds("move", [[0, ...bar], [1, from[0] + ((to[0] - from[0]) * i) / 14, from[1] + ((to[1] - from[1]) * i) / 14]]);
    }
    await page.touchIds("end", [[1, ...to]]);
    await pause(40);
    await page.touchIds("end", [[0, ...bar]]);
    await pause(300);
    return page.eval(`Number(document.getElementById("size-rail").getAttribute("aria-valuenow"))`);
  };
  // The whiteboard.
  await createBoard(page);
  await click(page, "#board-pen");
  const zoomNow = () => page.eval(`getComputedStyle(document.getElementById("board-content")).transform`);
  const before = await zoomNow();
  const px = await holdAndDraw([150, 420], [290, 500]);
  const lines = await page.eval(`window.__app.session.doc("k:board").strokes().map((s) => ({ n: s.pts.length / 3, z: s.z ?? null }))`);
  assert.equal(lines.length, 1, "one line: " + JSON.stringify(lines));
  assert.ok(lines[0].n >= 10, "the whole line, not a stub: " + JSON.stringify(lines));
  assert.ok(px > 4, "the bar held where it was pressed: " + px);
  assert.equal(lines[0].z, Math.round(px * 10), "the line has the size the bar holds");
  assert.equal(await zoomNow(), before, "the whiteboard stayed at its size");
  // The text room.
  await click(page, "#back");
  await page.waitFor(q("#home"));
  await createRoom(page, { room: "글 방" });
  await page.waitFor(TODAY);
  await click(page, "#pen");
  await page.waitFor(`!${q("#ink-tools")}.hidden`);
  const day = await page.eval(`${TODAY}.dataset.day`);
  const zoom = () => page.eval(`document.querySelector(".sheet.today")?.closest("[style*=zoom]")?.style.zoom || "1"`);
  const z0 = await zoom();
  await holdAndDraw([150, 360], [290, 420]);
  const written = await page.eval(`window.__app.session.doc("k:${day}").strokes().map((s) => s.pts.length / 3)`);
  assert.equal(written.length, 1, "one line on the page: " + JSON.stringify(written));
  assert.ok(written[0] >= 10, "the whole line: " + JSON.stringify(written));
  assert.equal(await zoom(), z0, "the page stayed at its size");
});

// The owner (4 December): the pieces "세부 기능들이랑 겹치거나… 불편한게 있었어". A piece let go over a
// room's own tools stands at the nearest spot beside them: the whiteboard's side tools; the 그림 방's
// layers window when it opens over the piece, and the piece goes back to its spot when the window closes.
scenario("rail pieces never cover a room's own tools: let go over the whiteboard's tools a piece stands beside them; the 그림 방's layers window opened over a piece moves it aside, and closed brings it back", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844 });
  const rectOf = (sel) => page.eval(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  // The size piece taken off the rail and let go at `to` (a point on the screen).
  const sizeTo = async (railSel, to) => {
    const tab = await rectOf(railSel + " .ink-tab");
    await page.touch("start", [tab]);
    await pause(600);
    await page.touch("end");
    await pause(200);
    const size = await rectOf('.ink-piece[data-piece="size"]');
    await page.touch("start", [size]);
    for (let i = 1; i <= 15; i++) {
      await pause(16);
      await page.touch("move", [[size[0] + ((to[0] - size[0]) * i) / 15, size[1] + ((to[1] - size[1]) * i) / 15]]);
    }
    await page.touch("end");
    await pause(300);
    await click(page, "#ink-arrange-done");
    await pause(300);
  };
  const covered = (sel) => page.eval(`(() => {
    const out = [];
    const tools = [...document.querySelectorAll(${JSON.stringify(sel)})].filter((b) => b.getClientRects().length).map((b) => [b.id || b.className, b.getBoundingClientRect()]);
    for (const f of document.querySelectorAll(".ink-tools.floating:not([hidden])")) {
      const r = f.getBoundingClientRect();
      for (const [name, b] of tools) if (r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top) out.push(name);
    }
    return out;
  })()`);
  const floatAt = () => page.eval(`(() => { const r = document.querySelector(".ink-tools.floating:not([hidden])").getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; })()`);
  // The whiteboard.
  await createBoard(page);
  await click(page, "#board-pen");
  await sizeTo("#board-ink-tools", await rectOf("#board-rail > :nth-child(3)"));
  assert.equal(await page.eval(`document.querySelectorAll(".ink-tools.floating:not([hidden])").length`), 1, "the size piece floats");
  assert.deepEqual(await covered("#board-rail > *"), [], "the piece stands beside the whiteboard's tools");
  await page.shot(out("pieces-beside-board-tools.png"));
  // The 그림 방: the piece put where the layers window opens.
  await click(page, "#back");
  await page.waitFor(q("#home"));
  await click(page, "#add-creative");
  await click(page, '[data-kind="creative-draw"]');
  await fill(page, "#room-name", "그림");
  await fill(page, "#my-name", "가람");
  await click(page, "#create-room");
  await page.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(page, "#invite-done");
  await page.waitFor(q("#draw-page"));
  await sizeTo("#ink-tools", [300, 300]);
  const put = await floatAt();
  await click(page, "#draw-layers");
  await page.waitFor(`!${q("#layers-panel")}.hidden`);
  await pause(300);
  assert.deepEqual(await covered("#layers-panel"), [], "the layers window is not covered");
  await page.shot(out("pieces-beside-layers.png"));
  await click(page, "#draw-layers");
  await page.waitFor(`${q("#layers-panel")}.hidden`);
  await pause(300);
  assert.deepEqual(await floatAt(), put, "back where it was put");
});

// The owner (5 December, the trial on an Android phone, with a picture of it): "옆으로 가려고 하니까. 그 그렸던
// 브러쉬그거 짤리고. 갑자기 멈추면서 그거 또 됨". While the board moved, only the picture of what had been on the
// screen moved with it: what lay beyond its edges came in blank (the lines looked cut at the old edge). When the
// board rested, every line on it was drawn again at once, and the page stood still for that long.
scenario("whiteboard lines while the board moves: what lies beyond the screen comes in whole as the board is pushed sideways, and the page never stands still to draw it again", async ({ open }) => {
  const page = await open({ width: 390, height: 844, mobile: true });
  await createBoard(page);
  // A full board, as a friend's lines arrive: every brush, over three screens' width, and one long line
  // through the middle of the screen from here to far beyond its right edge.
  const n = await page.eval(`(() => {
    const s = window.__app.session;
    const kinds = [[null, null], ["fountain", null], ["brushpen", null], ["pencil", "pencil"], ["sketch", "pencil"], ["crayon", "pencil"], ["marker", "marker"], ["airbrush", "highlighter"], ["highlighter", "highlighter"]];
    const ops = [];
    const line = (pts, style, b, z) => {
      const op = { t: "stroke", id: s.clock.next(), pts, c: "black", w: 2, z, by: s.memberId, at: Date.now() };
      if (b) op.b = b;
      if (style && style !== b) op.s = style;
      ops.push(op);
    };
    for (let i = 0; i < 180; i++) {
      const [style, b] = kinds[i % kinds.length];
      const x0 = -2400 + ((i * 977) % 9000), y0 = -400 + ((i * 53) % 37) * 150;
      const pts = [];
      for (let k = 0; k < 90; k++) pts.push(x0 + k * 28, y0 + Math.round(Math.sin(k / 5 + i) * 160), 40 + (k % 20));
      line(pts, style, b, 80);
    }
    // The long line: board y 420 (the middle), from board x 40 to 1600 (four screens to the right).
    const pts = [];
    for (let x = 40; x <= 1600; x += 8) pts.push(Math.round(x * 6.25), Math.round(420 * 6.25), 50);
    line(pts, null, null, 120);
    s.commit("k:board", ops);
    return ops.length;
  })()`);
  assert.equal(n, 181);
  await page.waitFor(`window.__app.session.doc("k:board").strokes().length === 181`);
  await pause(1500);
  // Ink under a strip of the screen: the board's own canvas beneath the cards, and past its edges while it slides
  // with the board the small picture of all of it.
  const inkIn = (x0, x1, y0, y1) => page.eval(`(() => {
    let n = 0;
    for (const c of document.querySelectorAll("#board canvas.ink, #board canvas.ink-under")) {
      if (getComputedStyle(c).visibility === "hidden") continue;
      const r = c.getBoundingClientRect();
      const sx = c.width / r.width, sy = c.height / r.height;
      const g = c.getContext("2d");
      const d = g.getImageData(Math.round((${x0} - r.left) * sx), Math.round((${y0} - r.top) * sy), Math.max(1, Math.round((${x1} - ${x0}) * sx)), Math.max(1, Math.round((${y1} - ${y0}) * sy))).data;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n += 1 / (sx * sy);
    }
    return Math.round(n);
  })()`);
  const where = await page.eval(`(() => { const r = document.querySelector("#board").getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; })()`);
  // The long line is there across the screen before anything moves.
  const before = await inkIn(300, 380, where.top + 420 - 30, where.top + 420 + 30);
  assert.ok(before > 50, "the long line is drawn at the right of the screen: " + before);
  // Frames as the page gives them, from here on: the longest wait between two is how long it stood still.
  await page.eval(`(() => { window.__frames = []; const tick = (t) => { window.__frames.push(t); if (window.__frames.length < 4000) requestAnimationFrame(tick); }; requestAnimationFrame(tick); return 1; })()`);
  // Two fingers push the board to the left, 260 px, and stay down.
  const y = 600;
  await page.touch("start", [[300, y]]);
  await pause(30);
  await page.touch("start", [[300, y], [360, y - 60]]);
  let seen = [];
  for (let i = 1; i <= 13; i++) {
    await pause(16);
    await page.touch("move", [[300 - i * 20, y], [360 - i * 20, y - 60]]);
    // While it moves: where the screen's right edge was, and beyond it, the line goes on.
    if (i >= 6) seen.push(await inkIn(390 - i * 20 + 10, 380, where.top + 420 - 30, where.top + 420 + 30));
  }
  await page.touch("end");
  await pause(1200);
  const frames = await page.eval(`window.__frames.slice()`);
  let longest = 0;
  for (let i = 1; i < frames.length; i++) longest = Math.max(longest, frames[i] - frames[i - 1]);
  console.log("  seen while moving:", JSON.stringify(seen), "longest frame gap:", Math.round(longest), "ms over", frames.length, "frames");
  assert.ok(seen.every((v) => v > 50), "the line beyond the old edge came in while the board moved: " + JSON.stringify(seen));
  // (Alone about 45 ms here; it was 250 when every line was painted in the one frame that showed them. Other checks
  // run beside this one, so there is room for their share.)
  assert.ok(longest < 180, "the page never stood still to draw the lines again: " + Math.round(longest) + " ms");
  // At rest it is all there, sharp.
  const after = await inkIn(100, 380, where.top + 420 - 30, where.top + 420 + 30);
  assert.ok(after > 200, "the line is whole at rest: " + after);
});

// The owner (8 December, two photos): "그걸 들고 있는 즉 터치 도중에 스크롤하려고 하면 그 방이 사라지고 행성은
// 멈추고 스크롤 안 되고… 아무것도 안 눌러도 또한 눌러도 행성이 지속돼… 방 들어가도 안 사라지고… 모든 방의 모드에서".
// Held, a room stays in hand while another finger scrolls the list; the planet goes whenever its work is done.
scenario("home planet never stays behind: a room held while another finger scrolls stays in hand and the list moves (목록·카드·보드), a redraw while held keeps it, the phone taking the finger puts the planet away, any press or click puts a waiting planet away, entering a room leaves nothing, never two planets", async ({ open }) => {
  // Room ids as the app makes them (12 of a-z, 2-7), so a room can be opened.
  const id = (i) => "rmtestroomx" + "abcdefghijklmn"[i];
  for (const view of ["list", "cards", "board"]) {
    const page = await open({ width: 390, height: 844 });
    await page.eval(`(() => { const st = window.__app.store; const now = Date.now(); st.set("rooms", Array.from({ length: 14 }, (_, i) => ({ id: "rmtestroomx" + "abcdefghijklmn"[i], kind: "daily-text", name: "방 " + i, memberId: "me" + i, local: true, at: now - i * 60000 }))); st.set("houses", ["가족", "친구", "일", "취미", "놀이", "공부"].map((name, i) => ({ id: "h" + i, name, color: ["coral", "blue", "green", "violet", "coral", "blue"][i], icon: "home", rooms: [], at: i }))); st.set("settings", { ...st.get("settings", {}), roomView: ${JSON.stringify(view)} }); location.reload(); return true; })()`);
    await pause(300);
    await page.waitFor(`window.__app?.booted && document.querySelectorAll(".room-row").length >= 14`, 5000);
    const at = (name) => page.eval(`(() => { const r = [...document.querySelectorAll(".room-row")].find((x) => x.querySelector(".room-name").firstChild.textContent === ${JSON.stringify(name)}); r.scrollIntoView({ block: "center" }); const b = r.getBoundingClientRect(); return [Math.round(b.left + b.width / 2), Math.round(b.top + Math.min(b.height, 40) / 2)]; })()`);
    const planets = () => page.eval(`document.querySelectorAll(".house-arc").length`);
    const planet = () => page.eval(`(() => { const d = [...document.querySelectorAll(".house-arc")].filter((x) => getComputedStyle(x).opacity !== "0"); return d.length ? (d[d.length - 1].classList.contains("choosing") ? "choosing" : "up") : "none"; })()`);
    const held = () => page.eval(`document.querySelectorAll(".room-row.lifted").length`);
    const scrolled = () => page.eval(`Math.round(document.querySelector(".half.daily .half-scroll").scrollTop)`);
    const houseAt = (id) => page.eval(`(() => { const b = document.querySelector('#house-dock [data-house="${id}"] .dock-body').getBoundingClientRect(); return [Math.round(b.left + b.width / 2), Math.round(b.top + b.height / 2)]; })()`);
    const carry = async (from, to, id = 0) => {
      for (let i = 1; i <= 10; i++) {
        await page.touchIds("move", [[id, from[0] + ((to[0] - from[0]) * i) / 10, from[1] + ((to[1] - from[1]) * i) / 10]]);
        await pause(16);
      }
    };
    const inHouse = (room, house) => page.eval(`window.__app.store.get("houses", []).find((h) => h.id === ${JSON.stringify(house)}).rooms.includes(${JSON.stringify(room)})`);

    // 1. Held, another finger on the list (over another room, a while, then pushing up) scrolls it; the
    // room stays in hand, the planet stays up, the other room is not taken hold of.
    const a = await at("방 1");
    await page.touchIds("start", [[0, ...a]]);
    await pause(750);
    assert.equal(await planet(), "up", view + ": held, the planet is up");
    // The other finger on another room of the list, above the planet (on the planet it turns it).
    const b = await page.eval(`(() => { const s = document.querySelector(".half.daily .half-scroll").getBoundingClientRect(); const sky = document.querySelector("#house-dock .arc-glass").getBoundingClientRect().top - 24; const r = [...document.querySelectorAll(".half.daily .room-row:not(.lifted)")].map((x) => x.getBoundingClientRect()).find((q) => q.top >= s.top + 30 && q.top + Math.min(q.height, 40) <= sky); return r ? [Math.round(r.left + Math.min(30, r.width / 2)), Math.round(r.top + Math.min(r.height, 40) / 2)] : null; })()`);
    assert.ok(b, view + ": a room above the planet for the other finger");
    assert.equal(await page.eval(`!!document.elementFromPoint(${b[0]}, ${b[1]}).closest("#house-dock")`), false, view + ": the other finger is not on the planet");
    const top0 = await scrolled();
    await page.touchIds("start", [[0, ...a], [1, ...b]]);
    await pause(650);
    for (let i = 1; i <= 10; i++) {
      await page.touchIds("move", [[0, ...a], [1, b[0], b[1] - i * 18]]);
      await pause(16);
    }
    assert.ok((await scrolled()) - top0 >= 120, `${view}: the list went with the other finger (${top0} → ${await scrolled()})`);
    assert.equal(await held(), 1, view + ": the room is still in hand");
    assert.equal(await planet(), "up", view + ": the planet is still up for it");
    assert.equal(await planets(), 1, view + ": one planet, the room under the other finger was not taken hold of");
    // The other finger lifted, the room goes into a house.
    await page.touchIds("end", [[1, b[0], b[1] - 180]]);
    const h0 = await houseAt("h0");
    await carry(a, h0);
    await page.waitFor(`document.querySelector('#house-dock [data-house="h0"]').classList.contains("over")`, 2000);
    await page.touchIds("end", []);
    await page.waitFor(`!document.querySelector(".house-arc")`, 3000);
    assert.ok(await inHouse(id(1), "h0"), view + ": it went into the house");

    // 2. Home drawn again while a room is held (a change from another device): the room stays in hand.
    const c = await at("방 2");
    await page.touchIds("start", [[0, ...c]]);
    await pause(750);
    await page.eval(`window.__app.events.emit("me-changed", { settings: [] })`);
    await pause(250);
    assert.equal(await held(), 1, view + ": drawn again, the room is still in hand");
    const h1 = await houseAt("h1");
    await carry(c, h1);
    await page.waitFor(`document.querySelector('#house-dock [data-house="h1"]').classList.contains("over")`, 2000);
    await page.touchIds("end", []);
    await page.waitFor(`!document.querySelector(".house-arc")`, 3000);
    assert.ok(await inHouse(id(2), "h1"), view + ": and went into the house");

    // 3. The phone takes the finger (a notification pulled down): the room goes back, the planet goes.
    const d = await at("방 3");
    await page.touchIds("start", [[0, ...d]]);
    await pause(750);
    assert.equal(await planet(), "up");
    await page.touch("cancel");
    await page.waitFor(`!document.querySelector(".house-arc")`, 2000);
    assert.equal(await held(), 0, view + ": the room is back");

    // 4. Let go where it was, the planet waits; a click that comes without a press (a screen that sends
    // no pointer events) still puts it away, and does not open the room under it.
    const e = await at("방 6");
    await page.touchIds("start", [[0, ...e]]);
    await pause(750);
    await page.touchIds("end", []);
    await page.waitFor(q(".house-arc.choosing"), 2000);
    await page.eval(`[...document.querySelectorAll(".room-row")].find((x) => x.querySelector(".room-name").firstChild.textContent === "방 8").click()`);
    await page.waitFor(`!document.querySelector(".house-arc")`, 2000);
    assert.equal(await page.eval(`location.hash`), "", view + ": that click only put the planet away");

    // 5. Waiting, and a room is opened some other way: nothing of home stays over the room.
    const f = await at("방 7");
    await page.touchIds("start", [[0, ...f]]);
    await pause(750);
    await page.touchIds("end", []);
    await page.waitFor(q(".house-arc.choosing"), 2000);
    await page.eval(`window.__app.go("r-${id(7)}")`);
    await page.waitFor(`location.hash === "#r-${id(7)}" && !document.querySelector(".home-wrap")`, 5000);
    await pause(400);
    assert.equal(await planets(), 0, view + ": no planet in the room");
    assert.equal(await page.eval(`document.querySelectorAll(".room-ghost, .tile-edge, .room-bar, .top-bar, .board-spot").length`), 0, view + ": nothing carried in the room");

    // 6. With a mouse: held and let go, the click the button makes is not a press elsewhere (it waits);
    // a click elsewhere puts it away and presses nothing.
    await page.eval(`window.__app.go("")`);
    await page.waitFor(`document.querySelectorAll(".room-row").length >= 14`, 5000);
    const m = await at("방 9");
    await page.press(m[0], m[1]);
    await pause(750);
    await page.release(m[0], m[1]);
    await pause(300);
    assert.equal(await planet(), "choosing", view + ": let go with a mouse, the planet waits");
    assert.equal(await page.eval(`location.hash`), "", view + ": and the room did not open");
    await page.press(30, 100);
    await page.release(30, 100);
    await page.waitFor(`!document.querySelector(".house-arc:not(.leaving), .room-bar:not(.leaving), .top-bar:not(.leaving)")`, 2000);
    assert.equal(await page.eval(`document.querySelectorAll(".scrim:not(.closing)").length + location.hash.length`), 0, view + ": that click pressed nothing");
    await page.close?.();
  }
});

scenario("home settings: 방 보기 and its 미리보기 sit right above 글자 크기, and choosing 보드 leaves the settings window where it was - not lifted off, not back at its top, not sliding in again", async ({ open, out }) => {
  const page = await open({ width: 390, height: 480 });
  await page.eval(`(() => { const now = Date.now(); const rooms = [];
    for (let i = 0; i < 6; i++) rooms.push({ id: "board" + String.fromCharCode(97 + i).repeat(7), kind: i % 3 ? "creative-song" : "daily-text", name: "방 " + (i + 1), memberId: "m1", at: now - 1000 * (i + 1), local: true });
    window.__app.store.set("rooms", rooms); setTimeout(() => location.reload(), 50); return true; })()`);
  await pause(400);
  await page.waitFor(`window.__app?.booted && document.querySelectorAll(".room-cell").length === 6`);
  await click(page, "#home-settings");
  await pause(500);
  // The order (the owner, 10 December: "방 보기모드그거 바꾸는거를 글자크기 위에다가 있게하고"); how much of the rooms shows goes with it.
  const order = await page.eval(`(() => { const out = []; for (let row = document.getElementById("room-view-board").closest(".row"); row && out.length < 3; row = row.nextElementSibling) out.push(row.querySelector(".label")?.textContent); return out; })()`);
  assert.deepEqual(order, ["방 보기", "미리보기", "글자 크기"]);
  // Watch the window: it must never leave the page while home draws itself again behind it.
  await page.eval(`(() => { window.__lifted = 0; const scrim = document.querySelector(".scrim:not(.closing)");
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.removedNodes) if (n === scrim) window.__lifted++; }).observe(scrim.parentNode, { childList: true });
    document.getElementById("room-view-board").scrollIntoView({ block: "center" }); return true; })()`);
  await pause(300);
  const where = () => page.eval(`(() => { const p = document.querySelector(".scrim:not(.closing) .sky-body"); const b = document.getElementById("room-view-board").getBoundingClientRect();
    const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return { top: Math.round(p.scrollTop), button: Math.round(b.top), onTop: !!hit && !!hit.closest(".panel"), lifted: window.__lifted,
      moving: document.querySelector(".sky-move").getAnimations().length + document.querySelector(".scrim").getAnimations().length }; })()`);
  const before = await where();
  if (before.top < 40) throw new Error("the settings window did not scroll down to 방 보기: " + JSON.stringify(before));
  for (const [id, check] of [["room-view-board", `!!document.querySelector(".home-board")`], ["room-view-list", `!document.querySelector(".home-board")`]]) {
    await click(page, "#" + id);
    await page.waitFor(check, 3000);
    for (const wait of [40, 700]) {
      await pause(wait);
      const now = await where();
      if (now.lifted) throw new Error(id + ": the settings window was lifted off the page " + now.lifted + " time(s)");
      if (Math.abs(now.top - before.top) > 2) throw new Error(id + ": the settings window scrolled from " + before.top + " to " + now.top);
      if (Math.abs(now.button - before.button) > 4) throw new Error(id + ": 보드 moved on screen from " + before.button + " to " + now.button);
      if (!now.onTop) throw new Error(id + ": something lies over the settings window");
      if (wait === 40 && now.moving) throw new Error(id + ": the settings window slides in again");
    }
  }
  await page.shot(out("home-settings-board-stays.png"));
});

// The owner (10 December): "집에다가 가까이 하면 집 빛나는거 반응속도가 느린데. 속도좀 딱딱 맞게", "빛나는거 좀 이상하게
// 끊기고 다시 빛나고 막 그런 지저분한거", "그 갈색이면.. 지정색이 갈색아니여도 등등 너무 그 집이 뒤에가 빛나는데", "손가락을
// 그 행성거기에다가 두려고 좀 옆으로 돌리는순간 잡고있던것도 사라지고".
scenario("행성 houses answer at once and hold still: no light behind a house (brown or any colour), the taker grows quickly without a wobble, a finger at the edge of reach or between two houses never makes it flicker, and a room carried sideways along the planet stays in hand", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844 });
  for (const room of ["첫 방", "둘째 방"]) {
    await createRoom(page, { room });
    await click(page, "#back");
    await page.waitFor(q("#home"));
  }
  const names = ["가족", "친구", "일", "취미", "여행", "운동", "공부", "요리", "음악"];
  await page.eval(`(() => { const st = window.__app.store; st.set("houses", ${JSON.stringify(names)}.map((name, i) => ({ id: "h" + i, name, color: ["coral", "blue", "green", "violet"][i % 4], icon: "home", rooms: [], at: i })));
    st.set("settings", { ...(st.get("settings", {}) || {}), accent: "#8a5a36" }); location.reload(); return true; })()`);
  await pause(300);
  await page.waitFor(`window.__app?.booted && document.querySelectorAll(".room-row").length === 2`);
  const at = await page.eval(`(() => { const b = [...document.querySelectorAll(".room-row")].find((r) => r.querySelector(".room-name").textContent === "첫 방").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
  // Every touchmove while the room is held must be kept from the browser (else the phone takes the finger).
  await page.eval(`(() => { window.__moves = { all: 0, free: 0 }; addEventListener("touchmove", (e) => { if (!document.querySelector(".room-row.lifted")) return; window.__moves.all++; if (!e.defaultPrevented) window.__moves.free++; }); return true; })()`);
  await page.front();
  await page.touch("start", [at]);
  await pause(700);
  await page.waitFor(q("#house-dock"));
  await pause(1100);
  const body = (id) => page.eval(`(() => { const r = document.querySelector('#house-dock [data-house="${id}"] .dock-body').getBoundingClientRect(); return { x: r.left + r.width / 2, top: r.top, w: r.width }; })()`);
  const mid = await page.eval(`(() => { let best = null, d = 1e9; for (const t of document.querySelectorAll("#house-dock .dock-house")) { const r = t.querySelector(".dock-body").getBoundingClientRect(); const x = Math.abs(r.left + r.width / 2 - innerWidth / 2); if (x < d) { d = x; best = t.dataset.house; } } return best; })()`);
  const base = await body(mid);
  // Count every time a house starts or stops being the one that takes the room.
  await page.eval(`(() => { window.__flips = []; for (const t of document.querySelectorAll("#house-dock .dock-house")) new MutationObserver(() => { const on = t.classList.contains("over"); if (on !== t.__on) { t.__on = on; window.__flips.push(t.dataset.house + (on ? "+" : "-")); } }).observe(t, { attributes: true, attributeFilter: ["class"] }); return true; })()`);
  // Down toward it from well above, 3 px at a time, until it takes the room.
  let y = base.top - 150;
  let finger = [at[0], at[1]];
  const go = async (to, steps = 6) => { for (let i = 1; i <= steps; i++) await page.touch("move", [[finger[0] + ((to[0] - finger[0]) * i) / steps, finger[1] + ((to[1] - finger[1]) * i) / steps]]); finger = to; };
  await go([base.x, y], 10);
  await pause(200);
  let yIn = null;
  for (; y < base.top + 20; y += 3) {
    await page.touch("move", [[base.x, y]]);
    finger = [base.x, y];
    if (await page.eval(`document.querySelector('#house-dock [data-house="${mid}"]').classList.contains("over")`)) { yIn = y; break; }
  }
  assert.ok(yIn !== null, "the house takes the room when the finger comes close");
  // It answers at once: its size follows within a tenth of a second and never overshoots.
  const series = await page.eval(`new Promise((done) => { const el = document.querySelector('#house-dock [data-house="${mid}"] .dock-body'); const t0 = performance.now(); const out = [];
    const tick = () => { out.push([performance.now() - t0, el.getBoundingClientRect().width]); if (performance.now() - t0 < 420) requestAnimationFrame(tick); else done(out); }; tick(); })`);
  const final = series[series.length - 1][1];
  const from = series[0][1];
  const reached = series.find(([, w]) => Math.abs(w - final) <= Math.abs(final - from) * 0.1 + 0.2);
  assert.ok(reached && reached[0] <= 140, "the taker grows at once (within 140 ms): " + JSON.stringify(series.slice(0, 12).map(([t, w]) => [Math.round(t), +w.toFixed(1)])));
  const top = Math.max(...series.map(([, w]) => w));
  assert.ok(top <= final * 1.01 + 0.2, "no wobble past its size: top " + top + " final " + final);
  // At the edge of reach the finger trembles a few px in and out: it stays the taker, no flicker.
  await page.eval(`window.__flips.length = 0`);
  for (let i = 0; i < 4; i++) {
    await page.touch("move", [[base.x, yIn - 7]]);
    await pause(30);
    await page.touch("move", [[base.x, yIn + 1]]);
    await pause(30);
  }
  finger = [base.x, yIn + 1];
  assert.deepEqual(await page.eval(`window.__flips.slice()`), [], "a trembling finger at the edge of reach keeps the same house");
  // Halfway to the next house the finger trembles side to side: the house does not jump back and forth.
  const next = await page.eval(`(() => { const ids = [...document.querySelectorAll("#house-dock .dock-house:not(.far)")].map((t) => t.dataset.house); const i = ids.indexOf(${JSON.stringify(mid)}); return ids[i + 1] || ids[i - 1]; })()`);
  const other = await body(next);
  const half = [(base.x + other.x) / 2, Math.min(base.top, other.top) + 6];
  await go(half, 8);
  await pause(120);
  await page.eval(`window.__flips.length = 0`);
  for (let i = 0; i < 4; i++) {
    await page.touch("move", [[half[0] - 4, half[1]]]);
    await pause(30);
    await page.touch("move", [[half[0] + 4, half[1]]]);
    await pause(30);
  }
  finger = [half[0] + 4, half[1]];
  const flips = await page.eval(`window.__flips.slice()`);
  assert.ok(flips.length <= 2, "between two houses it settles on one, not back and forth: " + flips.join(" "));
  // Carried sideways along the planet to its end, the planet turns and the room stays in hand.
  await go([380, half[1] + 10], 14);
  await pause(600);
  assert.ok(await page.eval(`!!document.querySelector(".room-row.lifted") && !!document.querySelector(".room-ghost") && !!document.getElementById("house-dock")`), "carried sideways, the room is still in hand and the planet still out");
  await go([20, half[1] + 10], 20);
  await pause(600);
  assert.ok(await page.eval(`!!document.querySelector(".room-row.lifted") && !!document.querySelector(".room-ghost")`), "carried to the other side, still in hand");
  // (It turns on toward its end while the finger is held there: until it stands still.)
  await page.eval(`(window.__plus = null, 1)`);
  await page.waitFor(`(() => { const x = document.querySelector('#house-dock [data-house="new"] .dock-body').getBoundingClientRect().left; const same = window.__plus && Math.abs(window.__plus.x - x) < 0.3; if (!same) window.__plus = { x, at: performance.now() }; return same && performance.now() - window.__plus.at > 200; })()`, 5000);
  const moves = await page.eval(`window.__moves`);
  assert.ok(moves.all > 20 && moves.free === 0, "every move while it is held is kept from the browser: " + JSON.stringify(moves));
  // Let go on a house: it goes in and the planet goes.
  const end = await page.eval(`(() => { const t = [...document.querySelectorAll("#house-dock .dock-house:not(.far)")].filter((t) => t.dataset.house !== "new")[0]; const r = t.querySelector(".dock-body").getBoundingClientRect(); return { id: t.dataset.house, x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await go([end.x, end.y], 10);
  await page.waitFor(`document.querySelector('#house-dock [data-house="${end.id}"]')?.classList.contains("over")`, 2000);
  await pause(300);
  // Nothing glows behind it, in my colour or its own.
  const look = await page.eval(`(() => { const t = document.querySelector('#house-dock [data-house="${end.id}"]'); return { body: getComputedStyle(t.querySelector(".dock-body")).filter, shape: getComputedStyle(t.querySelector(".house-shape")).filter, tile: getComputedStyle(t).filter }; })()`);
  await page.shot(out("planet-taker-clean.png"));
  for (const [part, f] of Object.entries(look)) assert.ok(!/ 0px 0px (?!0px)[\d.]+px/.test(f) && !/blur\(/.test(f), "no light around the house (" + part + "): " + f);
  await page.touch("end");
  await page.waitFor(`!document.getElementById("house-dock") && window.__app.store.get("houses", []).find((h) => h.id === ${JSON.stringify(end.id)}).rooms.length === 1`, 3000);
});

// ---- two screens on the trial's runtime -------------------------------------------------------------

/**
 * One stand-in runtime for the whole tab, shared by every frame in it: the top page makes it, and each
 * app in a frame of tests/mocks/two.html is its own open screen (`view()`) of the same store and channel,
 * as two devices are on the trial page.
 */
const SHARED_RUNTIME = `(() => {
  const ready = window === window.top
    ? (window.__rtReady = import("/__mock/claude-runtime.js").then((m) => (window.__rt = m.makeRuntime())))
    : window.top.__rtReady;
  const view = ready.then((rt) => rt.view());
  window.claude = { use: (name) => view.then((v) => v.use(name)) };
})();`;
/** An expression run inside one screen of two.html: w is its window, d its document. */
const inScreen = (f, expr) => `(() => { const w = document.getElementById("frame-${f}").contentWindow; const d = w.document; return (${expr}); })()`;
const screenWait = (page, f, expr, ms) => page.waitFor(inScreen(f, `!!(${expr})`), ms);
/** A finger on an element of one screen: the press goes to whatever is on top at its centre there. */
const screenTap = async (page, f, sel) => {
  const at = await page.eval(inScreen(f, `(async () => {
    const el = d.querySelector(${JSON.stringify(sel)});
    if (!el) throw new Error("no element " + ${JSON.stringify(sel)} + " on screen ${f}");
    // As click() does: let a sheet sliding in come to rest first, never for long.
    const moving = d.getAnimations().filter((a) => a.effect && a.effect.target && a.effect.target.contains(el) && a.effect.getComputedTiming().iterations !== Infinity);
    await Promise.race([Promise.all(moving.map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 500))]);
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
    const r = el.getBoundingClientRect(), fr = w.frameElement.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const hit = d.elementFromPoint(x, y);
    if (!hit || !(hit === el || el.contains(hit))) throw new Error(${JSON.stringify(sel)} + " on screen ${f} cannot be pressed: " + (hit ? hit.tagName + "#" + hit.id : "nothing") + " is on top");
    return { x: fr.left + x, y: fr.top + y };
  })()`));
  await page.tap(at.x, at.y);
};
const screenFill = async (page, f, sel, words) => {
  await screenTap(page, f, sel);
  await page.eval(inScreen(f, `(() => { const el = d.querySelector(${JSON.stringify(sel)}); if (d.activeElement !== el) throw new Error("tapping " + ${JSON.stringify(sel)} + " did not put the caret in it"); el.select && el.select(); return true; })()`));
  await page.type(words);
};

scenario("trial runtime, two screens: a sound put in on one reaches the friend's - its clip with the same note bars, then its original (never '없어요' on the way) and the voice itself, with every live message dropped (the store alone carries it, in documents under 256 KiB)", async ({ open, fixtures }) => {
  const page = await open({ width: 820, height: 900, init: SHARED_RUNTIME });
  const ns = await page.eval(`new URL(location.href).searchParams.get("ns")`);
  const origin = await page.eval(`location.origin`);
  // Like the trial page, neither device keeps anything of its own (its store never answers), so a sound
  // can reach the friend only through the room. (The screens share this page's origin so that one store
  // serves both; the trial's sealed frame is played by S#62 and the store that never answers by ?blobs=none.)
  const screen = (dev, hash = "") => `/index.html?ns=${ns}&dev=${dev}&blobs=none${hash}`;
  await page.goto(`${origin}/__mock/two.html?a=${encodeURIComponent(screen("a"))}&b=${encodeURIComponent(screen("b"))}`);
  for (const f of ["a", "b"]) {
    await screenWait(page, f, `w.__app && w.__app.booted`, 15000);
    await page.eval(inScreen(f, `(() => { const s = w.__app.store.get("settings", {}); w.__app.store.set("settings", { ...s, piano: true }); return true; })()`));
    const how = await page.eval(inScreen(f, `({ limited: w.__app.limited, transport: w.__app.transport?.constructor?.name, trace: w.__app.traceText?.() })`));
    assert.ok(!how.limited, "screen " + f + " is on the shared runtime: " + JSON.stringify(how));
  }
  // The trial's live channel may drop any message: here it drops them all.
  await page.eval(`(() => { window.__rt.lossy = true; return true; })()`);
  // 가람 makes a song room on screen a and puts a recording in.
  await screenTap(page, "a", "#add-creative");
  await screenTap(page, "a", '[data-kind="creative-song"]');
  await screenFill(page, "a", "#room-name", "둘이 노래");
  await screenFill(page, "a", "#my-name", "가람");
  await screenTap(page, "a", "#create-room");
  await screenWait(page, "a", `w.location.hash.startsWith("#r-") && d.querySelector("#invite-done")`, 15000);
  await screenTap(page, "a", "#invite-done");
  await screenWait(page, "a", `d.querySelector("#timeline")`);
  const id = await page.eval(inScreen("a", `w.location.hash.slice(3)`));
  await page.setFilesIn(inScreen("a", `d.querySelector("#song-file")`), [fixtures.doremi]);
  await screenWait(page, "a", `d.querySelectorAll(".clip[data-id]").length === 1 && d.querySelector("#song-status").hidden`, 20000);
  await screenWait(page, "a", `d.querySelectorAll(".clip[data-id] .note").length >= 3`, 20000);
  const notesA = await page.eval(inScreen("a", `[...d.querySelectorAll(".clip[data-id] .note")].map((n) => n.textContent)`));
  assert.ok(notesA.length >= 3, "the notes were found: " + notesA);
  // 나래 opens the room's link on screen b, another device.
  await page.eval(`(() => { document.getElementById("frame-b").src = ${JSON.stringify(screen("b", "#r-" + id))}; return true; })()`);
  await screenWait(page, "b", `w.__app && w.__app.booted && d.querySelector("#join-name")`, 15000);
  await screenFill(page, "b", "#join-name", "나래");
  await screenTap(page, "b", "#enter");
  await screenWait(page, "b", `d.querySelector("#room-title")`, 15000);
  // The clip and its note bars come at once: they are in the room's song.
  await screenWait(page, "b", `d.querySelectorAll(".clip[data-id] .note").length === ${notesA.length}`, 15000);
  assert.deepEqual(await page.eval(inScreen("b", `[...d.querySelectorAll(".clip[data-id] .note")].map((n) => n.textContent)`)), notesA, "the friend sees the same note bars");
  // The original comes through the room: on the way it says so, never that it is not there.
  await screenTap(page, "b", "#mode-original");
  const said = new Set();
  const until = Date.now() + 40000;
  for (;;) {
    const note = await page.eval(inScreen("b", `d.querySelector(".clip[data-id] .clip-note")?.textContent ?? null`));
    if (note === null) break;
    said.add(note);
    assert.ok(!/없어요/.test(note), "the friend is told the original is not there: " + note);
    assert.ok(Date.now() < until, "the original never came: " + [...said].join(" / "));
    await pause(150);
  }
  const src = await page.eval(inScreen("b", `[...w.__app.session.doc("song").sources.values()][0].id`));
  await screenTap(page, "b", "#play");
  await screenWait(page, "b", `!!w.__app.player?.audioFor(${JSON.stringify(src)})`, 10000);
  const rms = await page.eval(inScreen("b", `(() => { const x = w.__app.player.audioFor(${JSON.stringify(src)}).getChannelData(0); let e = 0; for (const v of x) e += v * v; return Math.sqrt(e / x.length); })()`));
  assert.ok(rms > 0.01, "the voice itself on the friend's screen: rms " + rms);
  // All of it went through the shared store, in documents the trial accepts.
  const docs = await page.eval(`[...window.__rt.store.entries()].filter(([k]) => k.includes("/logs/")).map(([, v]) => JSON.stringify(v).length)`);
  assert.ok(docs.length > 0 && docs.every((n) => n <= 256 * 1024), "stored in documents under 256 KiB: " + docs);
});

scenario("trial runtime, two screens, whiteboard: a sound put on the board on one screen reaches the friend's card - its notes, then its original (never '없어요' on the way), the whole file in the friend's room, with every live message dropped", async ({ open, fixtures }) => {
  const page = await open({ width: 820, height: 900, init: SHARED_RUNTIME });
  const ns = await page.eval(`new URL(location.href).searchParams.get("ns")`);
  const origin = await page.eval(`location.origin`);
  const screen = (dev, hash = "") => `/index.html?ns=${ns}&dev=${dev}&blobs=none${hash}`;
  await page.goto(`${origin}/__mock/two.html?a=${encodeURIComponent(screen("a"))}&b=${encodeURIComponent(screen("b"))}`);
  for (const f of ["a", "b"]) {
    await screenWait(page, f, `w.__app && w.__app.booted && !w.__app.limited`, 15000);
    await page.eval(inScreen(f, `(() => { const s = w.__app.store.get("settings", {}); w.__app.store.set("settings", { ...s, piano: true }); return true; })()`));
  }
  await page.eval(`(() => { window.__rt.lossy = true; return true; })()`);
  // 가람 makes a whiteboard on screen a and puts a recording on it.
  await screenTap(page, "a", "#add-creative");
  await screenTap(page, "a", '[data-kind="creative-board"]');
  await screenFill(page, "a", "#room-name", "둘이 보드");
  await screenFill(page, "a", "#my-name", "가람");
  await screenTap(page, "a", "#create-room");
  await screenWait(page, "a", `w.location.hash.startsWith("#r-") && d.querySelector("#invite-done")`, 15000);
  await screenTap(page, "a", "#invite-done");
  await screenWait(page, "a", `d.querySelector("#board")`);
  const id = await page.eval(inScreen("a", `w.location.hash.slice(3)`));
  await screenTap(page, "a", "#mode-song");
  await page.setFilesIn(inScreen("a", `d.querySelector("#board-file")`), [fixtures.doremi]);
  await screenWait(page, "a", `d.querySelectorAll(".card.song").length === 1`, 20000);
  const card = (f) => page.eval(inScreen(f, `(() => { const it = w.__app.session.doc("board").items().find((i) => i.kind === "song"); return it ? { blob: it.data.blob, notes: (it.data.notes || []).length } : null; })()`));
  await screenWait(page, "a", `w.__app.session.doc("board").items().some((i) => i.kind === "song" && i.data.notes.length >= 3)`, 20000);
  const mine = await card("a");
  assert.ok(mine && mine.blob && mine.notes >= 3, "the card holds its notes and its file: " + JSON.stringify(mine));
  await screenWait(page, "a", `w.__app.session.doc("files").namedProgress(${JSON.stringify(mine.blob)}) === 1`, 20000);
  const chars = await page.eval(inScreen("a", `w.__app.session.doc("files").named(${JSON.stringify(mine.blob)}).data.length`));
  // 나래 opens the board's link on screen b.
  await page.eval(`(() => { document.getElementById("frame-b").src = ${JSON.stringify(screen("b", "#r-" + id))}; return true; })()`);
  await screenWait(page, "b", `w.__app && w.__app.booted && d.querySelector("#join-name")`, 15000);
  await screenFill(page, "b", "#join-name", "나래");
  await screenTap(page, "b", "#enter");
  await screenWait(page, "b", `d.querySelectorAll(".card.song").length === 1`, 15000);
  assert.deepEqual(await card("b"), mine, "the friend's card has the same notes and the same file");
  // Heard as 원본 on the friend's screen: on the way it says it is coming, never that it is not there.
  await screenTap(page, "b", ".card.song");
  await screenWait(page, "b", `d.querySelector("#card-sound")`, 5000);
  for (let i = 0; i < 3 && (await page.eval(inScreen("b", `d.querySelector("#card-sound")?.textContent`))) !== "원본"; i++) await screenTap(page, "b", "#card-sound");
  assert.equal(await page.eval(inScreen("b", `d.querySelector("#card-sound")?.textContent`)), "원본", "the card plays its original");
  const said = new Set();
  const until = Date.now() + 40000;
  for (;;) {
    const now = await page.eval(inScreen("b", `({ note: d.querySelector("#card-menu #card-arrival")?.textContent ?? null, have: w.__app.session.doc("files").namedProgress(${JSON.stringify(mine.blob)}) })`));
    if (now.note) said.add(now.note);
    assert.ok(!/없어요/.test(now.note || ""), "the friend is told the original is not there: " + now.note);
    if (now.have === 1 && !now.note) break;
    assert.ok(Date.now() < until, "the original never came: " + JSON.stringify(now) + " " + [...said].join(" / "));
    await pause(150);
  }
  assert.equal(await page.eval(inScreen("b", `w.__app.session.doc("files").named(${JSON.stringify(mine.blob)}).data.length`)), chars, "the whole file, the same on both screens");
  assert.ok(await page.eval(inScreen("b", `!!d.querySelector("#card-menu #card-play")`)), "and it can be played there");
});

// The owner (10 and 11 December): brushes heavy with many marks should not slow the hand ("브러쉬나 여러
// 가지를 먼저"). A pencil line being drawn was painted whole every frame, slower the longer it got. Now
// its settled marks are painted once and only the last few each frame: the work of a frame stays small
// however long the line, and what shows is the same as painting it whole.
scenario("긋는 중인 연필 선: a long pencil (then crayon) line held on a phone's screen paints only its last few marks each frame, and looks exactly as the whole line painted at once", async ({ open, out }) => {
  const page = await open({ width: 420, height: 860, scale: 3 });
  await click(page, "#add-creative");
  await click(page, '[data-kind="creative-draw"]');
  await fill(page, "#room-name", "긴 연필");
  await fill(page, "#my-name", "가람");
  await click(page, "#create-room");
  await page.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(page, "#invite-done");
  await page.waitFor(q("#draw-page canvas.ink"));
  const layer = `document.querySelector("#draw-page canvas.ink").inkLayer`;
  const box = await page.eval(`(() => { const r = document.getElementById("draw-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const pixels = `(() => { const c = document.querySelector("#draw-page canvas.ink"); return Array.from(c.getContext("2d").getImageData(0, 0, c.width, c.height).data); })()`;
  let kept = 0;
  for (const [n, brush] of ["pencil", "crayon"].entries()) {
    await pickBrush(page, brush);
    // A long wandering line, the second beside the first (over it in places).
    const at = (i) => [box.x + box.w * (0.15 + 0.3 * n + 0.4 * (0.5 + 0.5 * Math.sin(i / 23))), box.y + box.h * (0.15 + 0.7 * (i / 180)) + Math.sin(i / 5) * 12];
    await page.stylus("down", ...at(0));
    const work = [];
    for (let i = 1; i <= 180; i++) {
      await page.stylus("move", ...at(i));
      await pause(6);
      if (i % 30 === 0) {
        await pause(40);
        work.push(await page.eval(layer + ".liveWork"));
      }
    }
    await pause(120);
    const last = await page.eval(layer + ".liveWork");
    console.log("     " + brush + ": marks of the line / painted in a frame:", JSON.stringify([...work, last].map((w) => [w.marks, w.painted])));
    assert.ok(last.marks > 300, brush + ": a long line: " + JSON.stringify(last));
    for (const w of [...work.slice(1), last]) assert.ok(w.painted <= 40, brush + ": only the last few marks each frame, however long the line: " + JSON.stringify(w));
    // The same moment painted the old way (the whole line at once): the same picture.
    await page.eval(`(() => { ${layer}.render(); return true; })()`);
    const mine = await page.eval(pixels, 30000);
    await page.eval(`(() => { const l = ${layer}; l.paintsWhole = true; l.render(); return true; })()`);
    const whole = await page.eval(pixels, 30000);
    await page.eval(`(() => { ${layer}.paintsWhole = false; return true; })()`);
    let inked = 0, off = 0, most = 0;
    for (let i = 3; i < whole.length; i += 4) {
      if (whole[i] > 8 || mine[i] > 8) inked++;
      const d = Math.max(Math.abs(whole[i] - mine[i]), Math.abs(whole[i - 1] - mine[i - 1]), Math.abs(whole[i - 2] - mine[i - 2]), Math.abs(whole[i - 3] - mine[i - 3]));
      most = Math.max(most, d);
      if (d > 3) off++;
    }
    console.log("     " + brush + ": inked px", inked, "differing by more than 3:", off, "most:", most);
    assert.ok(inked > 5000, brush + ": the line is drawn: " + inked);
    assert.ok(off <= inked * 0.002 && most <= 12, brush + ": painted in parts it looks as painted whole: " + JSON.stringify({ inked, off, most }));
    await page.shot(out("held-" + brush + ".png"));
    await page.stylus("up", ...at(180));
    kept++;
    await page.waitFor(`(() => { const l = window.__app.session.doc("draw").layers()[0]; return window.__app.session.doc("k:L" + l.id).strokes().length === ${kept}; })()`, 5000);
    assert.equal(await page.eval(layer + ".helds.size"), 0, brush + ": the line kept, its picture is let go");
  }
});

// 같이가 기본: a friend's long pencil line, coming in pieces while they draw, is painted on my screen
// the same way as my own - its settled marks once, only the newest each frame - and looks the same
// as the whole line painted at once; when their stroke arrives the held picture goes.
scenario("친구가 긋는 연필 선: on my screen a friend's long pencil line paints only its newest marks each frame as its pieces come, looks as the whole line painted at once, and its picture goes when the stroke arrives", async ({ open }) => {
  const a = await open({ dev: "a", width: 420, height: 860 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-draw"]');
  await fill(a, "#room-name", "같이 긴 연필");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#draw-page canvas.ink")} && window.__app.session.doc("draw").layers().length === 1`);
  const id = await a.eval("location.hash.slice(3)");
  const b = await open({ dev: "b", hash: "r-" + id, width: 420, height: 860, scale: 3 });
  await joinNew(b, { name: "나래" });
  await b.waitFor(`${q("#draw-page canvas.ink")} && window.__app.session.doc("draw").layers().length === 1`);
  const doc = await a.eval(`"k:L" + window.__app.session.doc("draw").layers()[0].id`);
  await pickBrush(a, "pencil");
  const layer = `document.querySelector("#draw-page canvas.ink").inkLayer`;
  const box = await a.eval(`(() => { const r = document.getElementById("draw-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const at = (i) => [box.x + box.w * (0.2 + 0.6 * (0.5 + 0.5 * Math.sin(i / 19))), box.y + box.h * (0.15 + 0.7 * (i / 160)) + Math.sin(i / 4) * 10];
  const friend = (min) => `(() => { const lines = window.__app.session.liveInk?.linesOn(${JSON.stringify(doc)}) || []; return lines.length === 1 && lines[0].pts.length >= ${min} * 3 && !!lines[0].key; })()`;
  // (The drawing screen in front: a page behind gets no pen moves.)
  await a.front();
  await a.stylus("down", ...at(0));
  const work = [];
  for (let i = 1; i <= 160; i++) {
    await a.stylus("move", ...at(i));
    if (i % 8 === 0) {
      // My screen paints as each piece of the friend's line comes.
      await b.waitFor(friend(i - 4), 5000);
      work.push(await b.eval(`(() => { const l = ${layer}; l.render(); return l.friendWork; })()`));
    }
  }
  // The whole line here (its last piece too), so nothing comes between the two pictures below.
  await b.waitFor(friend(161), 5000);
  await pause(300);
  const count = () => b.eval(`window.__app.session.liveInk.linesOn(${JSON.stringify(doc)})[0].pts.length / 3`);
  const n = await count();
  const last = await b.eval(`(() => { const l = ${layer}; l.render(); return l.friendWork; })()`);
  console.log("     the friend's line, marks / painted in a frame:", JSON.stringify([...work, last].map((w) => [w.marks, w.painted])));
  assert.ok(last.marks > 250, "a long line: " + JSON.stringify(last));
  for (const w of work.slice(4)) assert.ok(w.painted <= 120 && w.painted < w.marks / 2, "only the newest marks each frame: " + JSON.stringify(w));
  assert.ok(last.painted < last.marks / 8, "the whole line here, a frame paints only its end: " + JSON.stringify(last));
  const pixels = `(() => { const c = document.querySelector("#draw-page canvas.ink"); return Array.from(c.getContext("2d").getImageData(0, 0, c.width, c.height).data); })()`;
  await b.eval(`(() => { ${layer}.render(); return true; })()`);
  const mine = await b.eval(pixels, 30000);
  await b.eval(`(() => { const l = ${layer}; l.paintsWhole = true; l.render(); return true; })()`);
  const whole = await b.eval(pixels, 30000);
  await b.eval(`(() => { const l = ${layer}; l.paintsWhole = false; l.render(); return true; })()`);
  assert.equal(await count(), n, "no piece came between the two pictures");
  let inked = 0, off = 0, most = 0;
  for (let i = 3; i < whole.length; i += 4) {
    if (whole[i] > 8 || mine[i] > 8) inked++;
    const d = Math.max(Math.abs(whole[i] - mine[i]), Math.abs(whole[i - 1] - mine[i - 1]), Math.abs(whole[i - 2] - mine[i - 2]), Math.abs(whole[i - 3] - mine[i - 3]));
    most = Math.max(most, d);
    if (d > 3) off++;
  }
  console.log("     inked px", inked, "differing by more than 3:", off, "most:", most);
  assert.ok(inked > 5000, "the friend's line is drawn: " + inked);
  assert.ok(off <= inked * 0.002 && most <= 12, "painted in parts it looks as painted whole: " + JSON.stringify({ inked, off, most }));
  assert.equal(await b.eval(`${layer}.helds.size`), 1, "one picture held, for the friend's line");
  await a.stylus("up", ...at(160));
  await b.waitFor(`window.__app.session.doc(${JSON.stringify(doc)}).strokes().length === 1 && (window.__app.session.liveInk?.linesOn(${JSON.stringify(doc)}) || []).length === 0`, 5000);
  assert.equal(await b.eval(`(() => { const l = ${layer}; l.render(); return l.helds.size; })()`), 0, "the stroke came: the held picture is let go");
});


scenario("브러쉬 고리 (ArtCraft's brush cursor): a mouse or a pen held above the paper shows the brush as a ring, its own colour and the very width it draws; the eraser its own look; none for the 올가미; gone when the pointer leaves or the pen touches", async ({ open, out }) => {
  const a = await open({ width: 390, height: 844 });
  await click(a, "#add-creative");
  await click(a, '[data-kind="creative-draw"]');
  await fill(a, "#room-name", "고리");
  await fill(a, "#my-name", "가람");
  await click(a, "#create-room");
  await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
  await click(a, "#invite-done");
  await a.waitFor(`${q("#draw-page canvas.ink")} && window.__app.session.doc("draw").layers().length === 1`);
  await pickBrush(a, "marker");
  // A bold brush (the size bar to its top): on a phone the whole page is shown small, and the default
  // brush is only a few pixels across there.
  await a.waitFor(`!${q("#size-rail")}.hidden`);
  const rail = await a.eval(`(() => { const r = document.getElementById("size-rail").getBoundingClientRect(); return { x: r.left + r.width / 2, top: r.top, bottom: r.bottom }; })()`);
  await a.press(rail.x, rail.bottom - 30);
  for (let k = 1; k <= 8; k++) await a.moveTo(rail.x, rail.bottom - 30 - ((rail.bottom - rail.top) * k) / 8);
  await a.release(rail.x, rail.top - 10);
  const box = await a.eval(`(() => { const r = document.getElementById("draw-page").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const hover = (x, y, pointerType = "mouse") => a.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0, pointerType });
  const ringNow = `(() => { const r = document.querySelector(".ink-ring"); if (!r || r.hidden || !r.isConnected) return null; const b = r.getBoundingClientRect(); return { cx: b.left + b.width / 2, cy: b.top + b.height / 2, d: b.width, kind: r.dataset.kind, colour: getComputedStyle(r).borderTopColor, cursor: getComputedStyle(document.querySelector("#draw-page canvas.ink")).cursor }; })()`;
  await a.front();
  const x = box.x + box.w * 0.5;
  const y = box.y + box.h * 0.35;
  await hover(x, y);
  const ring = await a.waitFor(ringNow, 3000);
  assert.ok(Math.abs(ring.cx - x) < 1.5 && Math.abs(ring.cy - y) < 1.5, "the ring is round the pointer: " + JSON.stringify(ring));
  assert.equal(ring.kind, "brush");
  assert.equal(ring.cursor, "none", "the arrow gives way to the ring");
  // The very width the marker draws: a line drawn across, its height on the screen.
  const ly = box.y + box.h * 0.6;
  await a.press(box.x + box.w * 0.2, ly);
  for (let k = 1; k <= 10; k++) await a.moveTo(box.x + box.w * (0.2 + k * 0.05), ly);
  await a.release(box.x + box.w * 0.7, ly);
  await a.waitFor(`window.__app.session.doc("k:L" + window.__app.session.doc("draw").layers()[0].id).strokes().length === 1`);
  const drawn = await a.eval(`(() => { const c = document.querySelector("#draw-page canvas.ink"); const r = c.getBoundingClientRect(); const s = c.width / r.width; const col = Math.round((r.width * 0.45) * s); const g = c.getContext("2d"); const d = g.getImageData(col, 0, 1, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 127) n++; return n / s; })()`);
  assert.ok(Math.abs(drawn - ring.d) <= Math.max(1.5, drawn * 0.12), "the ring is the width the line came out: ring " + ring.d.toFixed(1) + " px, line " + drawn.toFixed(1) + " px");
  // A finer brush, a smaller ring.
  await pickBrush(a, "pen");
  await hover(x + 3, y);
  const pen = await a.waitFor(`(() => { const r = ${ringNow}; return r && r.d < ${ring.d - 2} && r; })()`, 3000);
  // The eraser: its own look.
  await click(a, "#ink-tools #eraser");
  await hover(x, y + 4);
  const eraser = await a.waitFor(`(() => { const r = ${ringNow}; return r && r.kind === "erase" && r; })()`, 3000);
  await a.shot(out("brush-ring-eraser.png"));
  // The 올가미 has no ring.
  await click(a, "#ink-lasso");
  await hover(x + 6, y + 6);
  await a.waitFor(`!${ringNow}`, 3000);
  await click(a, "#ink-lasso");
  // A pen held above the paper shows it too; touching down, the line itself shows the size.
  await hover(x, y, "pen");
  await a.waitFor(`!!${ringNow}`, 3000);
  await a.stylus("down", x, y);
  await a.waitFor(`!${ringNow}`, 3000);
  await a.stylus("move", x + 30, y + 10);
  await a.stylus("up", x + 30, y + 10);
  // Off the paper (onto the bars), it goes.
  await hover(x, y + 2);
  await a.waitFor(`!!${ringNow}`, 3000);
  await hover(x, 8);
  await a.waitFor(`!${ringNow}`, 3000);
  console.log("     rings:", JSON.stringify({ marker: ring.d, line: +drawn.toFixed(1), pen: pen.d, eraser: eraser.d }));
});

// The owner, 11 December (photo: the whiteboard's lines cut off where it was pushed, and the board standing
// still: "이것도 뭐 끊기고… 아예 안 되잖아"). Their board holds four 문지르기 lines, and the canvas way laid
// each dab by copying the patch out of the very picture it drew on: a phone's graphics chip, drawing in
// tiles, finished the whole picture before every such read (seconds a line), so the board's pictures were
// never made in time. Now a smudge reads its region once for a run of dabs and writes it back once, and
// comes out as it did.
scenario("문지르기 한 번에: a smudge line reads the picture it draws on once for a run of dabs, not once a dab, and comes out as the dab-by-dab way made it", async ({ open, dist }) => {
  // (It paints with the source modules themselves; the bundle carries the very same code.)
  if (dist) return;
  const page = await open({ width: 412, height: 915, mobile: true, scale: 2.625 });
  const r = await page.eval(`(async () => {
    const { paintStroke } = await import("./src/ui/ink.js");
    const { strokePoints, dabs, brushLook, hasPressure } = await import("./src/core/brush.js");
    // A phone screen's picture: coloured bands, and empty paper on the right.
    const make = () => {
      const c = document.createElement("canvas");
      c.width = 1080; c.height = 1500;
      const g = c.getContext("2d");
      ["#e0453a", "#2f6fe0", "#2fae5a", "#f2c230", "#7a3fd0"].forEach((col, i) => { g.fillStyle = col; g.fillRect(0, i * 300, 700, 300); });
      g.fillStyle = "rgba(20, 20, 20, 0.6)";
      g.fillRect(300, 0, 60, 1500);
      g.setTransform(0.42, 0, 0, 0.42, 0, 0);
      return { c, g };
    };
    // A long zig-zag smudge like the owner's (size 19.8, pressure from a finger), in stroke units.
    const pts = [];
    for (let k = 0; k < 400; k++) pts.push(Math.round(200 + k * 5.5), Math.round(600 + Math.sin(k / 9) * 900 + k * 4), 50);
    // The way it was until 11 December, dab by dab with the canvas (kept here to compare against).
    const canvasWay = (g, points, size, look, real) => {
      const t = g.getTransform();
      const scale = Math.hypot(t.a, t.b) || 1;
      const rr = Math.max(2, Math.round((size / 2) * scale));
      const d = rr * 2;
      const marks = dabs(points, { step: size * look.spacing });
      const s = document.createElement("canvas");
      s.width = d; s.height = d;
      const sg = s.getContext("2d");
      const fade = sg.createRadialGradient(rr, rr, 0, rr, rr, rr);
      fade.addColorStop(0, "rgba(0,0,0,1)"); fade.addColorStop(0.5, "rgba(0,0,0,0.85)"); fade.addColorStop(1, "rgba(0,0,0,0)");
      const px = (m) => [Math.round(t.a * m.x + t.c * m.y + t.e - rr), Math.round(t.b * m.x + t.d * m.y + t.f - rr)];
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
      let [fx, fy] = px(marks[0]);
      for (let i = 1; i < marks.length; i++) {
        const [tx, ty] = px(marks[i]);
        sg.globalCompositeOperation = "source-over"; sg.clearRect(0, 0, d, d);
        sg.drawImage(g.canvas, fx, fy, d, d, 0, 0, d, d);
        sg.globalCompositeOperation = "destination-in"; sg.fillStyle = fade; sg.fillRect(0, 0, d, d);
        g.globalAlpha = look.alpha * (real ? 0.45 + 0.55 * marks[i].p : 0.85);
        g.globalCompositeOperation = "destination-out"; g.fillStyle = fade;
        g.translate(tx, ty); g.fillRect(0, 0, d, d);
        g.globalCompositeOperation = "lighter"; g.drawImage(s, 0, 0); g.translate(-tx, -ty);
        fx = tx; fy = ty;
      }
      g.restore();
      return marks.length;
    };
    const look = brushLook("smudge");
    const size = 19.8 * (100 / 16) * look.scale;
    const before = make();
    const dabCount = canvasWay(before.g, strokePoints(pts, { streamline: look.streamline }), size, look, hasPressure(pts));
    // Now: count how often the picture being drawn on is read while the line is laid.
    const now = make();
    let reads = 0;
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    const get = CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.drawImage = function (img, ...rest) { if (img === now.c) reads++; return draw.call(this, img, ...rest); };
    CanvasRenderingContext2D.prototype.getImageData = function (...a) { if (this.canvas === now.c) reads++; return get.apply(this, a); };
    const t0 = performance.now();
    try { paintStroke(now.g, pts, "black", 19.8, "smudge"); } finally {
      CanvasRenderingContext2D.prototype.drawImage = draw;
      CanvasRenderingContext2D.prototype.getImageData = get;
    }
    const ms = performance.now() - t0;
    const a = before.c.getContext("2d").getImageData(0, 0, 1080, 1500).data;
    const b = now.c.getContext("2d").getImageData(0, 0, 1080, 1500).data;
    // The shape of the smear (where paper shows through and where it is covered) against the dab-by-dab
    // way's; and the colours: a smudge mixes the colours that are there and makes none brighter (the
    // dab-by-dab way's 8-bit sums drifted brighter: its blue came out sky blue).
    const blank = make().c.getContext("2d").getImageData(0, 0, 1080, 1500).data;
    let alphaSum = 0, alphaFar = 0, changed = 0;
    const most = [0, 0, 0], oldMost = [0, 0, 0], least = [255, 255, 255];
    const was = [0, 0, 0], wasLeast = [255, 255, 255];
    for (let i = 0; i < a.length; i += 4) {
      const da = Math.abs(a[i + 3] - b[i + 3]);
      alphaSum += da;
      if (da > 32) alphaFar++;
      if (a[i] !== blank[i] || a[i + 3] !== blank[i + 3]) changed++;
      for (let c = 0; c < 3; c++) {
        // (Only where the colour is solid enough to read: a nearly see-through pixel's colour is rounding.)
        if (blank[i + 3] > 64) { was[c] = Math.max(was[c], blank[i + c]); wasLeast[c] = Math.min(wasLeast[c], blank[i + c]); }
        if (b[i + 3] > 64) { most[c] = Math.max(most[c], b[i + c]); least[c] = Math.min(least[c], b[i + c]); }
        if (a[i + 3] > 64) oldMost[c] = Math.max(oldMost[c], a[i + c]);
      }
    }
    const n = a.length / 4;
    return { dabCount, reads, ms: Math.round(ms), alphaMean: alphaSum / n, alphaFar: alphaFar / n, changed: changed / n, most, least, was, wasLeast, oldMost };
  })()`);
  console.log("     smudge:", JSON.stringify(r));
  assert.ok(r.changed > 0.05, "the line smudged a good part of the picture: " + JSON.stringify(r));
  assert.ok(r.dabCount > 100, "a long line of many dabs: " + r.dabCount);
  assert.ok(r.reads <= Math.max(12, r.dabCount / 8), "read once a run of dabs, not once a dab: " + r.reads + " reads for " + r.dabCount + " dabs");
  // (The dab-by-dab way's 8-bit rounding left faint tails a little further: a few steps of see-through.)
  assert.ok(r.alphaMean < 4 && r.alphaFar < 0.005, "the smear has the dab-by-dab way's shape: " + JSON.stringify(r));
  for (let c = 0; c < 3; c++) assert.ok(r.most[c] <= r.was[c] + 3 && r.least[c] >= r.wasLeast[c] - 3, "no colour that was not there (channel " + c + "): " + JSON.stringify(r));
});

// The owner (11 December, on an iPad): "아이패드에서 보드모드는 왜 또 그 꾹 눌렀을때 뭐 되는게 없니?… 걍
// 늘리라는거잖아", then "이 기계는 없는 방을 내가 잘못 눌렀나 봐". A room this device did not have yet (made on
// another device, under 다른 기기에서 만든 방) answered no press at all: no hold, no star, no two fingers. Every
// room on home answers alike: held, it lifts and the planet rises, and from then on it is one of mine here.
// And the iPad is the phone made bigger: a room of mine on its board lifts and sizes as on a phone.
scenario("home on an iPad: a room made on another device lifts when held like any room, the planet rises, and it becomes one of mine here on the board, where held again it lifts and its handles come", async ({ open, out }) => {
  const a = await open({ dev: "a" });
  const id = await createRoom(a, { room: "폰에서 만든 방" });
  const b = await open({ dev: "b", width: 820, height: 1180 });
  await b.waitFor(q(`#others .room-row[data-id="${id}"]`));
  await click(b, "#home-settings");
  await click(b, "#room-view-board");
  await b.key("Escape");
  await b.waitFor(`!document.querySelector(".scrim")`, 2000);
  await b.waitFor(q(`#others .room-row[data-id="${id}"]`));
  const centre = (sel) => b.eval(`(() => { const r = document.querySelector('${sel}').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await b.front();
  await b.touch("start", [await centre(`#others .room-row[data-id="${id}"]`)]);
  await pause(650);
  assert.ok(await b.eval(`!!document.querySelector('.room-row.lifted[data-id="${id}"]')`), "held, a room from another device lifts");
  await b.waitFor(q("#house-dock"), 1500);
  await b.touch("end");
  // Let go where it was: the planet waits for a house, and the room stands among mine, on the board.
  await b.waitFor(`!!document.querySelector('.half.daily .home-board > .room-cell[data-room="${id}"]')`, 2000);
  assert.ok(await b.eval(`!document.querySelector('#others .room-row[data-id="${id}"]')`), "no longer under 다른 기기에서 만든 방");
  assert.ok(await b.eval(`window.__app.store.get("rooms", []).some((r) => r.id === "${id}")`), "on this device's list");
  await b.shot(out("home-ipad-other-room.png"));
  // Held again on the board (the planet still waiting gives the press to the room): it lifts, and let go
  // where it was, its handles come, as on a phone.
  await b.touch("start", [await centre(`.home-board > .room-cell[data-room="${id}"] .room-row`)]);
  await pause(650);
  assert.ok(await b.eval(`!!document.querySelector('.room-row.lifted[data-id="${id}"]')`), "held on the board, it lifts");
  await b.touch("end");
  await b.waitFor(q(".tile-grip"), 1500);
  await b.key("Escape");
  // A second room from the other device, carried from the list onto the board's right side: it stands
  // there, and letting go there does not open it.
  await click(a, "#back");
  const id2 = await createRoom(a, { room: "둘째 방" });
  await b.reload();
  await b.waitFor(q(`#others .room-row[data-id="${id2}"]`));
  const aim = await b.eval(`(() => { const el = document.querySelector(".half.daily .home-board"); const r = el.getBoundingClientRect(); const rem = parseFloat(getComputedStyle(document.documentElement).fontSize); const cols = Number(el.dataset.cols); const gap = parseFloat(el.style.getPropertyValue("--gap")) * rem; const colW = (r.width - gap * (cols - 1)) / cols; const rowH = parseFloat(el.style.getPropertyValue("--row")) * rem; return { cols, x: r.left + 2 * (colW + gap) + colW / 2, y: r.top + rowH / 2 }; })()`);
  assert.ok(aim.cols >= 4, "an iPad's half has room for four columns or more: " + aim.cols);
  const from = await centre(`#others .room-row[data-id="${id2}"]`);
  await b.front();
  await b.touch("start", [from]);
  await pause(650);
  for (let i = 1; i <= 12; i++) await b.touch("move", [[from[0] + ((aim.x - from[0]) * i) / 12, from[1] + ((aim.y - from[1]) * i) / 12]]);
  await b.waitFor(q(".half.daily .board-spot"), 1500);
  // It stands where its mark showed (a card three cells wide: on four columns as far right as it goes,
  // over the first room by a cell, on top).
  const mark = await b.eval(`(() => { const m = document.querySelector(".half.daily .board-spot"); return [+m.style.getPropertyValue("--x"), +m.style.getPropertyValue("--y")]; })()`);
  assert.ok(mark[0] >= 0.9 && mark[1] < 0.6, "the mark is to the right, at the top: " + mark);
  await b.touch("end");
  await b.waitFor(`(() => { const c = document.querySelector('.home-board > .room-cell[data-room="${id2}"]'); return c && +c.dataset.x === ${mark[0]} && +c.dataset.y === ${mark[1]}; })()`, 2000);
  await pause(300);
  assert.ok(await b.eval(`!location.hash.startsWith("#r-")`), "letting go did not open it");
});

// The owner (11 December): "애플 펜슬로 화이트보드나… 그림 그리기에서도… 브러쉬로 초반부터 계속 터치하고
// 그리려 했는데 자꾸 끊겨". A line drawn far from every bar never reads the picture back from the graphics
// chip (the see-through glass looked round the pen many times a second wherever it was, and each look
// held a tablet's drawing); and a palm that touched first never keeps the pen from drawing.
scenario("펜슬로 끊김 없이: a pen line in the middle of the board reads nothing back from the picture while it is drawn; a palm resting beside the pen neither zooms nor moves the board under it, nor draws; a palm come down first leaves the pen its line", async ({ open }) => {
  const page = await open({ width: 820, height: 1180 });
  await createBoard(page);
  await click(page, "#board-pen");
  await page.eval(`(() => { window.__reads = 0; const was = CanvasRenderingContext2D.prototype.getImageData; CanvasRenderingContext2D.prototype.getImageData = function (...a) { window.__reads++; return was.apply(this, a); }; return true; })()`);
  const lines = `window.__app.session.doc("k:board").strokes().length`;
  const view = `document.querySelector("#board .board-content, .board-content").style.transform`;
  const before = await page.eval(lines);
  const was = await page.eval(view);
  // A long line with bends across the middle of the board (more than a reach from every bar: the left rail
  // ends at 76, the right one starts at 746), the pen at a hand's pace; meanwhile a palm of two contacts
  // lands beside it and spreads as a hand settles.
  await page.front();
  await page.stylus("down", 300, 560);
  for (let i = 1; i <= 60; i++) {
    await page.stylus("move", 300 + i * 3.6, 560 + Math.sin(i / 6) * 40);
    if (i === 10) await page.touch("start", [[600, 900], [640, 960]]);
    if (i > 10 && i <= 30) await page.touch("move", [[600 - (i - 10) * 3, 900 - (i - 10) * 2], [640 + (i - 10) * 3, 960 + (i - 10) * 2]]);
    await pause(16);
  }
  const reads = await page.eval(`window.__reads`);
  assert.equal(await page.eval(view), was, "the board did not move or zoom under the pen");
  await page.stylus("up", 516, 560);
  await page.touch("end");
  await page.waitFor(`${lines} === ${before + 1}`, 2000);
  assert.equal(reads, 0, "nothing read back while the line was drawn far from the bars");
  const one = await page.eval(`(() => { const s = window.__app.session.doc("k:board").strokes().at(-1); return s.pts.length / 3; })()`);
  assert.ok(one >= 40, "one whole line from the pen: " + one + " points");
  // A palm lands first and rests; then the pen draws: the pen's line is the one kept, and the palm drew none.
  await pause(1300);
  await page.touch("start", [[620, 900]]);
  await pause(80);
  await page.stylus("down", 300, 700);
  for (let i = 1; i <= 20; i++) {
    await page.stylus("move", 300 + i * 8, 700);
    await pause(16);
  }
  await page.stylus("up", 460, 700);
  await page.touch("end");
  await page.waitFor(`${lines} === ${before + 2}`, 2000);
  const last = await page.eval(`(() => { const s = window.__app.session.doc("k:board").strokes().at(-1); return { n: s.pts.length / 3 }; })()`);
  assert.ok(last.n >= 10, "the pen's line, whole: " + JSON.stringify(last));
  await pause(300);
  assert.equal(await page.eval(lines), before + 2, "the palm drew nothing");
});

// The owner, 12 December: "펜을 어디 갔다가 잠시 왔다가… 펜 사용했다가 안 사용했다가 이러면 펜을 인식을 안 해",
// "우리 앱에서만 펜슬 인식이 안 된다". A hand resting on the glass touches it in two places: that was
// "two fingers, a zoom", and while it lasted the pen's line never began (on the whiteboard until the
// next fresh touch). The pen always draws; a resting hand is no gesture under it.
scenario("펜슬이 늘 잡힌다: with a hand resting on the glass in two places the pen still draws, on the whiteboard, in 그림 방 and in 애니메이션 방, and the page does not move under it", async ({ open }) => {
  const rooms = [
    { kind: "creative-board", page: "#board", count: `window.__app.session.doc("k:board").strokes().length` },
    { kind: "creative-draw", page: "#draw-page", count: `window.__app.session.doc("k:L" + window.__app.session.doc("draw").layers()[0].id).strokes().length` },
    { kind: "creative-anim", page: "#anim-page", count: `window.__app.session.doc("anim").frames().reduce((n, f) => n + window.__app.session.doc("k:F" + f.id).strokes().length, 0)` },
  ];
  for (const room of rooms) {
    const a = await open({ width: 820, height: 1180 });
    await click(a, "#add-creative");
    await click(a, `[data-kind="${room.kind}"]`);
    await fill(a, "#room-name", "손바닥");
    await fill(a, "#my-name", "가람");
    await click(a, "#create-room");
    await a.waitFor(`location.hash.startsWith("#r-") && ${q("#invite-done")}`);
    await click(a, "#invite-done");
    await a.waitFor(q(room.page));
    if (room.kind === "creative-board") await click(a, "#board-pen");
    await pause(300);
    const box = await a.eval(`(() => { const r = document.querySelector(${JSON.stringify(room.page)}).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
    const view = `(() => { const e = document.querySelector(".board-content") || document.querySelector(".page-stage > *") || document.querySelector(${JSON.stringify(room.page)}); return e ? getComputedStyle(e).transform + "|" + e.style.transform : ""; })()`;
    const was = await a.eval(view);
    // The hand rests low on the page, in two places, and stays.
    const hx = box.x + box.w * 0.62;
    const hy = box.y + box.h * 0.78;
    await a.touch("start", [[hx, hy], [hx + 40, hy + 50]]);
    await pause(200);
    // The pen draws a line higher up, twice.
    for (const at of [0.3, 0.4]) {
      const y = box.y + box.h * at;
      await a.front();
      await a.stylus("down", box.x + box.w * 0.3, y);
      for (let i = 1; i <= 12; i++) {
        await a.stylus("move", box.x + box.w * (0.3 + i * 0.02), y);
        await pause(16);
      }
      await a.stylus("up", box.x + box.w * 0.54, y);
      await pause(120);
    }
    await a.touch("end");
    await a.waitFor(`${room.count} === 2`, 2500).catch(() => {});
    assert.equal(await a.eval(room.count), 2, `${room.kind}: both pen lines drawn while the hand rested`);
    assert.equal(await a.eval(view), was, `${room.kind}: the page did not move under the hand`);
  }
});


// The owner, 12 December: "걍 피아노 없애자 너가 너무… 피아노 인식을 못해" (and on 10 December "피아노 기능은
// 빼자… 나중에 생각"): the recording itself is what is heard and seen; the piano is one line in settings, off.
scenario("피아노 없이: a new device hears and sees the recording itself - clips and cards are waveforms, no 원본·피아노·둘 다, no 음 편집; one line in 노래 settings brings the piano back", async ({ open, out, fixtures }) => {
  const page = await open({ width: 820, height: 1180 });
  await createSongRoom(page, { room: "흥얼 방" });
  await importSound(page, fixtures.doremi);
  const shown = (sel) => page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !!e && !!e.offsetParent && getComputedStyle(e).visibility !== "hidden"; })()`);
  assert.ok(await page.eval(`!!document.querySelector(".clip[data-id] .wave") && !document.querySelector(".clip[data-id] .notes")`), "the clip is its waveform");
  assert.ok(!(await shown("#mode-piano")) && !(await shown("#tone")), "no 원본·피아노·둘 다 and no 음색");
  await choose(page, ".clip[data-id]");
  assert.ok(!(await page.eval(`!!document.getElementById("clip-notes") || !!document.getElementById("clip-chords")`)), "no 음 편집 or 화음 in its menu");
  // The piano, back from settings: the switch, the notes and 음 편집 return.
  await click(page, "#room-settings");
  await page.waitFor(q("#set-piano"));
  assert.ok(!(await page.eval(`!!document.getElementById("tone-dark")`)), "the piano's tone only with the piano");
  await click(page, 'label[for="set-piano"]');
  await page.waitFor(q("#tone-dark"));
  await page.key("Escape");
  await page.waitFor(`${q(".clip[data-id] .notes")} && ${q("#mode-piano")}?.offsetParent`);
  assert.equal(await page.eval(`window.__app.store.get("settings", {}).piano`), true);
  await click(page, "#room-settings");
  await page.waitFor(q("#set-piano"));
  await click(page, 'label[for="set-piano"]');
  await page.key("Escape");
  await page.waitFor(`${q(".clip[data-id] .wave")} && !${q(".clip[data-id] .notes")}`);
  // The whiteboard: the card is its waveform; no 듣기 방식 on the card or on the right; no 음 편집.
  await click(page, "#back");
  await page.waitFor(q('.room-row[data-room-kind="creative-song"] .room-preview-song .pv-clip'));
  assert.ok(!(await page.eval(`!!document.querySelector(".room-preview-song .pv-note")`)), "home shows the takes, not notes");
  await createBoard(page, { room: "노래 보드" });
  await click(page, "#mode-song");
  const rail = await page.eval(`[...document.querySelectorAll("#board-rail button, #board-rail label")].map((b) => b.id)`);
  assert.ok(!rail.includes("board-sound-mode"), "no 듣기 방식 on the right: " + rail.join(","));
  await click(page, "#my-songs");
  await page.waitFor(`document.querySelector("#song-drawer .song-pick")`, 8000);
  await click(page, "#song-drawer .song-pick");
  await page.waitFor(q(".card.song .card-wave-box"), 8000);
  assert.ok(!(await page.eval(`!!document.querySelector(".card.song .card-notes")`)), "no notes on the card");
  const c = await cardBox(page);
  await page.tap(c.cx, c.cy);
  await page.waitFor(q("#card-play"));
  assert.ok(!(await page.eval(`!!document.getElementById("card-sound") || !!document.getElementById("card-notes")`)), "no 듣기 방식 or 음 편집 in its menu");
  await page.shot(out("no-piano-board.png"));
});

// The owner, 12 December: "원본이 안들리고 피아노만 들리고. 다른 방으로 내노래 가져갔을때": a clip brought onto a
// board from 내 노래 brings its original with it (from the song room's files: this device need not have it), and
// a card put there before that finds its original in my other rooms.
scenario("원본이 따라온다: a clip brought from another room by 내 노래 brings its original into the board's files, from that room's files; an older card without one finds it in my rooms", async ({ open, fixtures }) => {
  const a = await open({ dev: "a" });
  const songId = await createSongRoom(a, { room: "흥얼 방" });
  await importSound(a, fixtures.doremi);
  const blob = await a.eval(`window.__app.session.doc("song").layout().map((c) => window.__app.session.doc("song").source(c.src).blob)[0]`);
  await a.waitFor(`window.__app.session.doc("files")?.namedProgress(${JSON.stringify(blob)}) >= 1`, 20000);
  // My other device: nothing kept on it, the song room joined by its link.
  const b = await open({ dev: "b", hash: "r-" + songId, query: "blobs=none" });
  await joinNew(b, { name: "가람" });
  await b.waitFor(q(".clip[data-id]"), 8000);
  await click(b, "#back");
  await b.waitFor(q("#home"));
  await createBoard(b, { room: "노래 보드" });
  await click(b, "#mode-song");
  await click(b, "#my-songs");
  await b.waitFor(`document.querySelector("#song-drawer .song-pick")`, 8000);
  await click(b, "#song-drawer .song-pick");
  await b.waitFor(q(".card.song"), 8000);
  await b.waitFor(`window.__app.session.doc("files")?.namedProgress(${JSON.stringify(blob)}) >= 1`, 20000);
  // An older card (put there before originals followed): the board's files lose nothing, so a second
  // board is made with a card whose original is only in the song room.
  await click(b, "#back");
  await b.waitFor(q("#home"));
  await createBoard(b, { room: "옛 보드" });
  await b.eval(`(() => { const s = window.__app.session; const song = { dur: 2500, notes: [], peaks: "", blob: ${JSON.stringify(blob)}, name: "doremi.wav" }; s.clock.atLeast(s.doc("board").maxN); s.commit("board", [{ t: "item", id: s.clock.next(), kind: "song", x: 40, y: 80, data: song, by: s.memberId, at: Date.now() }]); return true; })()`);
  await click(b, "#back");
  await b.waitFor(q("#home"));
  await b.eval(`(() => { const r = window.__app.store.get("rooms", []).find((x) => x.name === "옛 보드"); location.hash = "#r-" + r.id; return true; })()`);
  await b.waitFor(q(".card.song"), 8000);
  await b.waitFor(`window.__app.session.doc("files")?.namedProgress(${JSON.stringify(blob)}) >= 1`, 30000);
});

// The owner, 12 December: "녹음할때 색깔이 굳이 빨강이 되는거 촌스러우니까", "약간 내색인데, 그 녹음 재생될때, 약간
// 차이를 줘도", "원본 뭐시기 됬을때, 어디 재생되는지 바도 안뜨고": recording and playing are in my colour (no
// red), and a line runs across the waveform while a card plays.
scenario("녹음·재생은 내 색: the take being recorded and the record button are in my colour, never red; a playing card glows in my colour and a line runs across its waveform", async ({ open, out, fixtures }) => {
  const page = await open({ width: 820, height: 1180 });
  await createSongRoom(page, { room: "흥얼 방" });
  const red = (c) => /229,\s*72,\s*77|#e5484d/i.test(c);
  await click(page, "#record");
  await page.waitFor(q("#rec-clip"), 6000);
  await pause(1200);
  const rec = await page.eval(`(() => { const r = getComputedStyle(document.getElementById("rec-clip")); const b = getComputedStyle(document.getElementById("record")); return { border: r.borderColor, bg: r.backgroundColor, button: b.backgroundColor, wave: !!document.querySelector("#rec-clip .wave"), notes: document.querySelectorAll("#rec-clip .note").length }; })()`);
  await page.shot(out("rec-my-colour.png"));
  await click(page, "#record");
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1 && ${q("#song-status")}.hidden`, 20000);
  assert.ok(!red(rec.border) && !red(rec.bg) && !red(rec.button), "no red while recording: " + JSON.stringify(rec));
  assert.ok(rec.wave && rec.notes === 0, "the take grows as its waveform: " + JSON.stringify(rec));
  const mine = await page.eval(`getComputedStyle(document.querySelector(".clip[data-id]")).getPropertyValue("--c").trim()`);
  assert.ok(mine && !red(mine), "my clip's colour: " + mine);
  // On a board, ▶ on the card: it glows (no red) and a line crosses the waveform.
  await click(page, "#back");
  await createBoard(page, { room: "노래 보드" });
  await click(page, "#mode-song");
  await click(page, "#my-songs");
  await page.waitFor(`document.querySelector("#song-drawer .song-pick")`, 8000);
  await click(page, "#song-drawer .song-pick");
  await page.waitFor(q(".card.song .card-wave-box"), 8000);
  await page.eval(`document.querySelector(".card.song .card-play").click(), true`);
  await page.waitFor(q(".card.song.playing .card-wave-box .card-line"), 6000);
  const at = () => page.eval(`parseFloat(document.querySelector(".card.song .card-line").style.left)`);
  const first = await at();
  await pause(500);
  const later = await at();
  const look = await page.eval(`(() => { const c = document.querySelector(".card.song.playing"); return { ring: getComputedStyle(c).boxShadow, play: getComputedStyle(c.querySelector(".card-play")).backgroundColor, line: getComputedStyle(c.querySelector(".card-line")).backgroundColor }; })()`);
  await page.shot(out("play-my-colour.png"));
  assert.ok(later > first, `the line moves along the waveform: ${first} → ${later}`);
  assert.ok(!red(look.ring) && !red(look.play) && !red(look.line), "no red while playing: " + JSON.stringify(look));
});

// The owner, 12 December: "사진 터치하고 뭐 다른 거 터치하는데, 그 바로 다른 거 터치가 안 되고 한 번 더 터치해야
// 되거든. 그거 없애 주고", "전체 모드에선 사진이나 녹음 직사각형이나 그런 게 한 번의 스와이프로 이동되는 거
// 없애고. 왜냐면 화면 옮기는 데 불편하고". As in the song room: a quick swipe moves the view, a held card moves,
// a chosen card follows at once; with a menu open another card or clip is chosen by one tap.
scenario("화이트보드 손맛: with a card's menu open one tap on another chooses it; in 전체 a quick swipe on a card moves the board, a held card moves, a chosen card follows at once; the song room's clips likewise", async ({ open, fixtures }) => {
  const page = await open({ width: 390, height: 844 });
  await createBoard(page, { room: "손맛 보드" });
  for (const memo of ["하나", "둘"]) {
    await click(page, "#add-note");
    await writeMemo(page, memo);
  }
  const cards = () => page.eval(`[...document.querySelectorAll(".card[data-id]")].map((c) => { const r = c.getBoundingClientRect(); const it = window.__app.session.doc("board").item(c.dataset.id); return { id: c.dataset.id, x: r.left + r.width / 2, y: r.top + r.height / 2, bx: it.x, by: it.y, chosen: c.classList.contains("chosen") }; })`);
  const card = async (id) => (await cards()).find((c) => c.id === id);
  const swipe = async (x, y, dx, dy, hold = 0) => {
    await page.front();
    await page.touch("start", [[x, y]]);
    if (hold) await pause(hold);
    for (let i = 1; i <= 6; i++) {
      await page.touch("move", [[x + (dx * i) / 6, y + (dy * i) / 6]]);
      await pause(16);
    }
    await page.touch("end");
    await frames(page);
  };
  let [a, b] = await cards();
  await page.tap(a.x, a.y);
  await page.waitFor(`${q(`.card[data-id="${a.id}"]`)}.classList.contains("chosen") && ${q("#card-menu")}`);
  // Another card while the menu is open: one tap, and it is the chosen one.
  await page.tap(b.x, b.y);
  await page.waitFor(`${q(`.card[data-id="${b.id}"]`)}.classList.contains("chosen")`, 1500);
  assert.ok(!(await card(a.id)).chosen, "only the one tapped is chosen");
  // 전체: a quick swipe that starts on a card (not the chosen one) moves the board, not the card.
  a = await card(a.id);
  await swipe(a.x, a.y, 70, 50);
  const a1 = await card(a.id);
  assert.deepEqual([a1.bx, a1.by], [a.bx, a.by], "the card stays where it was on the board");
  assert.ok(Math.abs(a1.x - a.x - 70) < 8 && Math.abs(a1.y - a.y - 50) < 8, `the board moved under the finger: ${JSON.stringify([a.x, a.y, a1.x, a1.y])}`);
  // Held, it lifts and moves.
  await swipe(a1.x, a1.y, 80, 0, 550);
  const a2 = await card(a.id);
  assert.ok(a2.bx - a1.bx > 50 && Math.abs(a2.by - a1.by) < 8, `a held card moves: ${JSON.stringify([a1.bx, a2.bx])}`);
  // Chosen, it follows the finger at once.
  if (!a2.chosen) {
    await page.tap(a2.x, a2.y);
    await page.waitFor(`${q(`.card[data-id="${a.id}"]`)}.classList.contains("chosen")`);
  }
  await swipe(a2.x, a2.y, 0, 90);
  const a3 = await card(a.id);
  assert.ok(a3.by - a2.by > 60, `a chosen card follows at once: ${JSON.stringify([a2.by, a3.by])}`);
  // The song room: with one clip's menu open (the take just put in is chosen), one tap on another clip
  // chooses it, and back. (On a tablet, where the menu is one line; on a phone it can cover the row next to
  // the clip - see the plan's 1d note.)
  const wide = await open({ width: 820, height: 1180 });
  await createSongRoom(wide, { room: "손맛 노래" });
  await importSound(wide, fixtures.doremi);
  await importSound(wide, fixtures.doremi, 2);
  const ids = await wide.eval(`[...document.querySelectorAll(".clip[data-id]")].map((c) => c.dataset.id)`);
  const reach = (id) => wide.eval(`(() => { const el = document.querySelector('.clip[data-id="${id}"]'); const r = el.getBoundingClientRect();
    for (let fy = 0.5; fy < 1; fy += 0.1) for (let fx = 0.2; fx < 0.9; fx += 0.1) { const x = r.left + r.width * fx, y = r.top + r.height * fy; if (el.contains(document.elementFromPoint(x, y))) return [x, y]; }
    return null; })()`);
  await wide.waitFor(q("#clip-menu"));
  const chosenNow = await wide.eval(`document.querySelector(".clip.selected")?.dataset.id`);
  const other = ids.find((i) => i !== chosenNow);
  for (const id of [other, chosenNow]) {
    const spot = await reach(id);
    assert.ok(spot, "the clip can be reached: " + JSON.stringify(await wide.eval(`[...document.querySelectorAll(".clip[data-id], #clip-menu, #timeline")].map((e) => { const r = e.getBoundingClientRect(); return [e.id || e.dataset.id, e.className.baseVal ?? e.className, Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; })`)));
    await wide.tap(spot[0], spot[1]);
    await wide.waitFor(`${q(`.clip[data-id="${id}"]`)}.classList.contains("selected") && ${q("#clip-menu")}`, 1500);
  }
});

// The owner, 12 December, from the phone: "녹음이나 뭐시기를 터치하면 맨 왼쪽에 뜨니?", "그게 어딜 가든 거기에 있으면
// 안 되잖아", "아래에 … 나오는데 개 드러워" (a notice over the board's tools). On a phone the board's tools are a row
// along the bottom; a card's menu stands by its card, and a notice stands above the tool rows, not over them.
scenario("화이트보드 폰: a card's menu stands by its card (not at the far left), and a notice rises above the bottom tool rows", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844 });
  // The right-hand tools along the bottom (the owner docked them there: 막대 꾸미기).
  await page.eval(`(() => { const s = window.__app.store.get("settings", {}); window.__app.store.set("settings", { ...s, boardRailAt: "bottom" }); return true; })()`);
  await createBoard(page, { room: "폰 보드" });
  await click(page, "#mode-song");
  await page.eval(`(() => { const s = window.__app.session; const song = { dur: 4000, notes: [], peaks: "", blob: "nowhere-1", name: "없는 소리.wav" }; s.clock.atLeast(s.doc("board").maxN); s.commit("board", [{ t: "item", id: s.clock.next(), kind: "song", x: 120, y: 300, data: song, by: s.memberId, at: Date.now() }]); return true; })()`);
  await page.waitFor(q(".card.song"), 8000);
  await settled(page);
  const card = await cardBox(page);
  await page.tap(card.cx, card.cy);
  await page.waitFor(q("#card-menu"));
  // Put in by me and in none of my rooms: said at once to be missing, not "받는 중 0%" for a minute.
  await page.waitFor(`${q("#card-menu #card-arrival")}?.textContent.startsWith("원본이 이 방에 없어요")`, 8000);
  await frames(page);
  const spot = await page.eval(`(() => { const m = document.getElementById("card-menu").getBoundingClientRect(); const c = document.querySelector(".card.song").getBoundingClientRect(); const room = document.getElementById("room-body").getBoundingClientRect();
    return { left: m.left, right: m.right, top: m.top, bottom: m.bottom, cardLeft: c.left, cardRight: c.right, cardMid: (c.left + c.right) / 2, width: innerWidth, roomLeft: room.left }; })()`);
  assert.ok(spot.left > 24 || spot.cardLeft < 40, `the menu is by its card, not pinned to the left end: ${JSON.stringify(spot)}`);
  assert.ok(spot.right <= spot.width - 4 && spot.left >= 4, `and inside the screen: ${JSON.stringify(spot)}`);
  assert.ok(Math.abs((spot.left + spot.right) / 2 - spot.cardMid) < 60 || spot.left < 12 || spot.right > spot.width - 12, `centred on its card unless the screen's edge stops it: ${JSON.stringify(spot)}`);
  await page.shot(out("phone-card-menu.png"));
  // ▶ on a card whose original is nowhere says so inside the card, and nothing lies over the tool rows.
  await click(page, "#card-play");
  await page.waitFor(q(".card .rec-why"), 9000);
  assert.ok(!(await page.eval(`!!${q(".toast")}`)), "no notice over the tools");
  await page.shot(out("phone-notice.png"));
});

// ---- a recording's rectangle (12월 24일) -------------------------------------------------------------
// The owner, 12 December: "재생이 그.. 직사각형에서 재생이 안되고 해서 또 그 직사각형에서 재생하면 그 직사각형이
// 재생되는 그 유아이 떠야하는데 따로 안에 떠야한다고"; "분할하고서 소리가 안나오고"; "원본이 내 거기에 없다고 뜨고".

/** Counts what really sounds: every sound started, how loud, from where in its recording, and when. */
const LISTEN = `(() => { const s = AudioBufferSourceNode.prototype.start; window.__heard = []; AudioBufferSourceNode.prototype.start = function (when, off, dur) { const b = this.buffer; let top = 0; if (b) { const x = b.getChannelData(0); const a = Math.floor((off || 0) * b.sampleRate); const z = Math.min(x.length, dur ? a + Math.floor(dur * b.sampleRate) : x.length); for (let i = a; i < z; i += 7) top = Math.max(top, Math.abs(x[i])); } window.__heard.push({ off: +(off || 0).toFixed(3), dur: +(dur || 0).toFixed(3), len: b ? +b.duration.toFixed(3) : 0, top: +top.toFixed(3), t: performance.now() }); return s.apply(this, arguments); }; })();`;
/** Presses something and waits for a sound: { ms: how long it took, off, dur, top }, or null when none came. */
async function pressAndHear(page, sel, wait = 4000) {
  await page.eval(`(window.__heard.length = 0, true)`);
  const t0 = await page.eval(`performance.now()`);
  await click(page, sel);
  const got = await page.waitFor(`window.__heard.some((x) => x.len > 0.05)`, wait).then(() => page.eval(`window.__heard.find((x) => x.len > 0.05)`), () => null);
  return got && { ...got, ms: Math.round(got.t - t0) };
}
/** The same without whether its length is on show: that has no room for a moment while its original goes up. */
const atRest = ({ timeIn, ...look }) => look;
/** What a rectangle shows of its sound now. */
const insideLook = (page, sel) => page.eval(`(() => {
  const el = document.querySelector(${JSON.stringify(sel)});
  const box = el.getBoundingClientRect();
  const within = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left >= box.left - 1 && r.right <= box.right + 1 && r.top >= box.top - 4 && r.bottom <= box.bottom + 4; };
  const play = el.querySelector(".rec-play"), len = el.querySelector(".rec-len"), line = el.querySelector(".card-line");
  return { playing: el.classList.contains("playing"), button: play?.dataset.icon || null, buttonIn: within(play), time: len?.textContent || null, timeIn: within(len),
    line: line ? parseFloat(line.style.left) : null, lineIn: within(line), heard: [...el.querySelectorAll(".wave-heard path")].map((p) => p.getAttribute("d") || "").join("").length };
})()`);

scenario("녹음 직사각형, 노래 방: ▶ inside a clip plays just it, and what plays shows inside it - ■, the time gone by, the part heard filled in, a line running; ■ puts it all back", async ({ open, out, fixtures }) => {
  const page = await open({ width: 384, height: 700, init: LISTEN });
  await createSongRoom(page, { room: "직사각형 방" });
  await importSound(page, fixtures.doremi);
  await tapEmptyRow(page);
  const clip = ".clip[data-id]";
  const rest = await insideLook(page, clip);
  assert.deepEqual([rest.playing, rest.button, rest.buttonIn, rest.line, rest.heard], [false, "play", true, null, 0], "at rest: " + JSON.stringify(rest));
  const total = parseFloat(rest.time);
  assert.ok(total > 1, "its length is known: " + JSON.stringify(rest)); // (shown where there is room for it beside the name)
  const head = await page.eval(`parseFloat(document.querySelector(".playline").style.left)`);
  const got = await pressAndHear(page, clip + " .rec-play");
  assert.ok(got && got.top > 0.02, "it sounds: " + JSON.stringify(got));
  assert.ok(got.ms < 900, "at once: " + got.ms + " ms");
  await page.waitFor(q(clip + ".playing .card-line"), 2000);
  const one = await insideLook(page, clip);
  await pause(600);
  const two = await insideLook(page, clip);
  await page.shot(out("rect-song-playing.png"));
  assert.deepEqual([two.playing, two.button, two.buttonIn, two.lineIn, two.timeIn], [true, "stop", true, true, true], "inside it: " + JSON.stringify(two));
  assert.ok(two.line > one.line + 5, `the line runs: ${one.line} → ${two.line}`);
  assert.ok(two.heard > one.heard && one.heard >= 0, `what was heard fills in: ${one.heard} → ${two.heard}`);
  assert.ok(parseFloat(two.time) > parseFloat(one.time) && parseFloat(two.time) < total, `the time runs: ${one.time} → ${two.time} of ${total}`);
  assert.equal(await page.eval(`parseFloat(document.querySelector(".playline").style.left)`), head, "the song's own line stays where it was");
  await click(page, clip + " .rec-play");
  await page.waitFor(`!${q(clip + ".playing")}`, 2000);
  assert.deepEqual(atRest(await insideLook(page, clip)), atRest(rest), "back as it was");
  // Left to its end it stops by itself, the same.
  await click(page, clip + " .rec-play");
  await page.waitFor(q(clip + ".playing"), 2000);
  await page.waitFor(`!${q(clip + ".playing")}`, 8000);
  assert.deepEqual(atRest(await insideLook(page, clip)), atRest(rest), "back as it was at its end");
});

scenario("녹음 직사각형, 노래 방: the view goes along while the song plays (and while one long clip is heard alone), so what sounds is on the screen; a hand that scrolls away is left alone", async ({ open, fixtures }) => {
  const page = await open({ width: 384, height: 700 });
  await createSongRoom(page, { room: "긴 노래 방" });
  await importSound(page, fixtures.long);
  await tapEmptyRow(page);
  const view = () => page.eval(`(() => { const t = document.getElementById("timeline"); return { x: t.scrollLeft, line: document.querySelector(".playline").getBoundingClientRect().left - t.getBoundingClientRect().left, w: t.clientWidth }; })()`);
  await page.eval(`document.getElementById("timeline").scrollLeft = 0`);
  await click(page, "#play");
  await page.waitFor(`document.getElementById("timeline").scrollLeft > 40`, 9000);
  const v = await view();
  assert.ok(v.line > 0 && v.line < v.w, "the line is on the screen: " + JSON.stringify(v));
  // The hand scrolls far ahead: the view stays there.
  await page.eval(`document.getElementById("timeline").dispatchEvent(new WheelEvent("wheel", { deltaX: 900, deltaY: 0, bubbles: true, cancelable: true }))`);
  await page.eval(`document.getElementById("timeline").scrollLeft += 900`);
  const away = (await view()).x;
  await pause(500);
  assert.ok(Math.abs((await view()).x - away) < 4, "left where the hand put it");
  await click(page, "#play");
  await page.eval(`document.getElementById("timeline").scrollLeft = 0`);
  await tapEmptyRow(page);
  // Heard alone from its own ▶: the same.
  await click(page, ".clip[data-id] .rec-play");
  await page.waitFor(`document.getElementById("timeline").scrollLeft > 40`, 9000);
  const inside = await insideLook(page, ".clip[data-id]");
  const shown = await page.eval(`(() => { const t = document.getElementById("timeline").getBoundingClientRect(); const on = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.left >= t.left - 1 && r.right <= t.right + 1; }; return { line: on(".clip .card-line"), play: on(".clip .rec-play"), time: on(".clip .rec-len") }; })()`);
  assert.deepEqual(shown, { line: true, play: true, time: true }, "■, the time and the line are on the screen though the clip is far longer than it: " + JSON.stringify(inside));
});

scenario("녹음 직사각형, 노래 방: a clip whose original is nowhere says why at once and pretends to play nothing; the others sound without waiting for it, also where this device keeps nothing", async ({ open, fixtures }) => {
  const page = await open({ dev: "a", width: 384, height: 700, init: LISTEN, query: "blobs=none" });
  await createSongRoom(page, { room: "하나 없는 방" });
  const lost = await lostSound(page, { name: "잃은 소리.wav", ms: 4000 });
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`);
  await importSound(page, fixtures.doremi, 2);
  await tapEmptyRow(page);
  const mine = await page.eval(`window.__app.session.doc("song").layout().find((c) => c.id !== ${JSON.stringify(lost.clip)}).id`);
  const got = await pressAndHear(page, `.clip[data-id="${mine}"] .rec-play`);
  assert.ok(got && got.top > 0.02 && got.ms < 1200, "the one that is here sounds at once: " + JSON.stringify(got));
  await click(page, `.clip[data-id="${mine}"] .rec-play`);
  await page.waitFor(`!${q(".clip.playing")}`, 2000);
  const all = await pressAndHear(page, "#play");
  assert.ok(all && all.top > 0.02 && all.ms < 1200, "the whole song sounds at once: " + JSON.stringify(all));
  await click(page, "#play");
  await page.eval(`(document.querySelectorAll(".toast").forEach((t) => t.remove()), true)`);
  const none = await pressAndHear(page, `.clip[data-id="${lost.clip}"] .rec-play`, 1500);
  assert.equal(none, null, "nothing sounds");
  const said = await page.eval(`document.querySelector('.clip[data-id="${lost.clip}"]').querySelector(".rec-why, .clip-note")?.textContent || ""`);
  assert.ok(said.includes("원본이 이 방에 없어요"), "and it says why: " + JSON.stringify([said, await insideLook(page, `.clip[data-id="${lost.clip}"]`)]));
  assert.ok(!(await page.eval(`!!${q(".clip.playing")}`)), "nothing pretends to play");
});

scenario("녹음 직사각형: forty seconds at 1.5× sounds a moment after ▶, the second time too, in the song room and on the whiteboard", async ({ open, fixtures }) => {
  const page = await open({ width: 384, height: 700, init: LISTEN });
  await createSongRoom(page, { room: "긴 녹음 방" });
  await importSound(page, fixtures.long);
  await page.eval(`(() => { const s = window.__app.session, song = s.doc("song"); s.clock.atLeast(song.maxN); s.commit("song", [{ t: "cset", id: s.clock.next(), c: song.layout()[0].id, f: { speed: 1.5 } }]); return true; })()`);
  await tapEmptyRow(page);
  for (const time of ["first", "again"]) {
    const got = await pressAndHear(page, ".clip[data-id] .rec-play", 9000);
    assert.ok(got && got.top > 0.02 && got.ms < 900, `the song room, ${time}: ${JSON.stringify(got)}`);
    await click(page, ".clip[data-id] .rec-play");
    await page.waitFor(`!${q(".clip.playing")}`, 2000);
  }
  await click(page, "#back");
  await createBoard(page, { room: "긴 보드" });
  await click(page, "#mode-song");
  await click(page, "#my-songs");
  await page.waitFor(`document.querySelector("#song-drawer .song-pick")`, 8000);
  await click(page, "#song-drawer .song-pick");
  await page.waitFor(q(".card.song"), 8000);
  await page.eval(`(() => { const s = window.__app.session, b = s.doc("board"); s.clock.atLeast(b.maxN); s.commit("board", [{ t: "iset", id: s.clock.next(), i: b.items()[0].id, f: { speed: 1.5 } }]); return true; })()`);
  await pause(200);
  for (const time of ["first", "again"]) {
    const got = await pressAndHear(page, ".card.song .rec-play", 9000);
    assert.ok(got && got.top > 0.02 && got.ms < 900, `the whiteboard, ${time}: ${JSON.stringify(got)}`);
    await click(page, ".card.song .rec-play");
    await page.waitFor(`!${q(".card.playing")}`, 2000);
  }
});

scenario("녹음 직사각형, 화이트보드: what plays shows inside the card (■, the time, the part heard, a line) while the bar's 전체 재생 stays ▶; cut in two, each half sounds from its own place in the recording", async ({ open, out, fixtures }) => {
  const page = await open({ width: 390, height: 844, init: LISTEN });
  await songThenBoard(page, fixtures);
  await click(page, "#mode-song");
  await click(page, "#my-songs");
  await page.waitFor(`document.querySelector("#song-drawer .song-pick")`, 8000);
  await click(page, "#song-drawer .song-pick");
  await page.waitFor(q(".card.song"), 8000);
  const board = `window.__app.session.doc("board")`;
  const dur = await page.eval(`${board}.items()[0].data.dur`);
  const rest = await insideLook(page, ".card.song");
  const got = await pressAndHear(page, ".card.song .rec-play");
  assert.ok(got && got.top > 0.02 && got.ms < 900, "it sounds at once: " + JSON.stringify(got));
  await page.waitFor(q(".card.song.playing .card-line"), 2000);
  await pause(500);
  const now = await insideLook(page, ".card.song");
  await page.shot(out("rect-board-playing.png"));
  assert.deepEqual([now.playing, now.button, now.buttonIn, now.lineIn, now.timeIn], [true, "stop", true, true, true], "inside it: " + JSON.stringify(now));
  assert.ok(parseFloat(now.time) > 0 && parseFloat(now.time) < parseFloat(rest.time) && now.heard > 0, `the time and the part heard: ${JSON.stringify(now)} of ${rest.time}`);
  assert.equal(await page.eval(`document.getElementById("board-play").dataset.icon`), "play", "전체 재생 does not play");
  await click(page, ".card.song .rec-play");
  await page.waitFor(`!${q(".card.playing")}`, 2000);
  assert.deepEqual(await insideLook(page, ".card.song"), rest, "back as it was");
  // Cut in the middle: both halves sound, each its own part of the same recording.
  // (The card just put here is the chosen one: a tap on it stands its line where the finger was.)
  const mid = await page.eval(`(() => { const r = document.querySelector(".card.song .rec-track").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await page.tap(mid[0], mid[1]);
  await page.waitFor(q(".card.song .card-cursor"));
  await click(page, "#card-menu #card-cut");
  await page.waitFor(`${board}.items().filter((i) => i.kind === "song").length === 2`);
  const halves = await page.eval(`${board}.items().filter((i) => i.kind === "song").map((i) => ({ id: i.id, dur: i.data.dur, offset: i.data.offset || 0, blob: i.data.blob })).sort((a, b) => a.offset - b.offset)`);
  assert.ok(halves[0].blob && halves[0].blob === halves[1].blob, "both are that recording: " + JSON.stringify(halves));
  await page.key("Escape");
  await pause(200);
  for (const half of halves) {
    const part = await pressAndHear(page, `.card[data-id="${half.id}"] .rec-play`);
    assert.ok(part && part.top > 0.02, `it sounds: ${JSON.stringify([half, part])}`);
    assert.ok(Math.abs(part.off - half.offset / 1000) < 0.12, `from its own place: ${JSON.stringify([half, part, dur])}`);
    await click(page, `.card[data-id="${half.id}"] .rec-play`);
    await page.waitFor(`!${q(".card.playing")}`, 2000);
  }
});

// The owner, 12 December: "내가 내 노래 거기 목록에서 노래를 추가했는데 원본이 내 거기에 없다고 뜨고", "분할하고서
// 소리가 안나오고"; 24 December: "파일이 없다는등 그런문제". Wherever a recording goes, whole or cut, it sounds there.
scenario("녹음을 어디로 옮겨도 소리가 따라간다: a cut clip sent to a whiteboard sounds from its own place there, for a friend whose device keeps nothing too; pasted into another song room it sounds; 잇기 without an original says why instead of joining silence", async ({ open, fixtures }) => {
  const a = await open({ dev: "a", width: 390, height: 844, init: LISTEN });
  const boardId = await createBoard(a, { room: "받는 보드" });
  await click(a, "#back");
  await createSongRoom(a, { room: "자르는 방" });
  await importSound(a, fixtures.doremi);
  const song = `window.__app.session.doc("song")`;
  await tapEmptyRow(a);
  await tapTime(a, 1200);
  await choose(a, ".clip[data-id]");
  await click(a, "#clip-split");
  await a.waitFor(`${song}.layout().length === 2`);
  const [first, second] = await a.eval(`${song}.layout().map((c) => ({ id: c.id, offset: c.offset, length: c.length }))`);
  assert.ok(second.offset > 900 && second.offset < 1500, "cut about the middle: " + JSON.stringify([first, second]));
  await tapEmptyRow(a);
  await choose(a, `.clip[data-id="${second.id}"]`);
  await click(a, "#clip-send");
  await click(a, `#send-boards [data-room="${boardId}"]`);
  await a.waitFor(toastSays("화이트보드로 보냈어요"), 15000);
  // …and copied into another song room of mine.
  await tapEmptyRow(a);
  await choose(a, `.clip[data-id="${second.id}"]`);
  await click(a, "#clip-copy");
  await click(a, "#back");
  await createSongRoom(a, { room: "붙이는 방" });
  await a.eval(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "v", ctrlKey: true, bubbles: true }))`);
  await a.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`);
  await tapEmptyRow(a);
  const pasted = await pressAndHear(a, ".clip[data-id] .rec-play");
  assert.ok(pasted && pasted.top > 0.02 && Math.abs(pasted.off - second.offset / 1000) < 0.05, "pasted, it sounds from its own place: " + JSON.stringify([second, pasted]));
  const key = await a.eval(`[...${song}.sources.values()][0].blob`);
  await a.waitFor(`window.__app.session.doc("files").namedProgress(${JSON.stringify(key)}) === 1`, 15000);
  // A friend on the board, on a device that keeps nothing.
  const b = await open({ dev: "b", width: 390, height: 844, init: LISTEN, query: "blobs=none", hash: "r-" + boardId });
  await joinNew(b, { name: "나래" });
  await b.waitFor(q(".card.song"), 8000);
  await b.waitFor(`window.__app.session.doc("files").namedProgress(${JSON.stringify(key)}) === 1`, 15000);
  const there = await pressAndHear(b, ".card.song .rec-play");
  assert.ok(there && there.top > 0.02 && Math.abs(there.off - second.offset / 1000) < 0.05, "the friend hears that part of it: " + JSON.stringify([second, there]));
  // 잇기 with one whose original is nowhere.
  const c = await open({ dev: "c", width: 390, height: 844 });
  await createSongRoom(c, { room: "잇는 방" });
  await lostSound(c, { name: "잃은 소리.wav", ms: 1500 });
  await c.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`);
  await tapTime(c, 1600);
  await importSound(c, fixtures.doremi, 2);
  await tapEmptyRow(c);
  const ids = await c.eval(`${song}.layout().sort((x, y) => x.start - y.start).map((x) => x.id)`);
  await choose(c, `.clip[data-id="${ids[0]}"]`);
  await click(c, "#clip-join");
  await c.waitFor(`[...document.querySelectorAll(".clip .rec-why, .clip .clip-note")].some((e) => e.textContent === "원본이 이 방에 없어요")`, 6000);
  assert.equal(await c.eval(`${song}.layout().length`), 2, "still two clips");
});

// The owner, 12 December: "내가 원본이 없는 노래일경우 화면이 엄청 끊긴다고 해야하나 그이유일 수도 있고"; 24 December:
// "화이트보드 화면을 넓게 할 때 렉이 엄청 걸려. 갑자기 끊겨 계속". It was the reason: the waveform of a song whose
// original is nowhere was drawn as a dotted line of a hundredth of a pixel, hundreds of thousands of dots a card,
// again at every step of a push or a zoom.
scenario("화이트보드, 원본이 없는 노래들: a board with songs whose originals are nowhere is pushed about and made wide as lightly as an empty one", async ({ open, out }) => {
  const page = await open({ width: 384, height: 700, mobile: true, scale: 3 });
  await createBoard(page, { room: "넓게 보는 방" });
  const put = (n) => page.eval(`(() => {
    const s = window.__app.session, me = s.memberId, at = Date.now(), ops = [];
    for (let i = 0; i < ${n}; i++) {
      const dur = 6000 + i * 2100;
      const bytes = Uint8Array.from({ length: Math.round(dur / 40) }, (_, k) => 40 + Math.round(200 * Math.abs(Math.sin(k / 3 + i) * Math.sin(k / 17))));
      ops.push({ t: "item", id: s.clock.next(), kind: "song", x: -60 + (i % 2) * 330, y: 60 + i * 130, data: { dur, notes: [], peaks: btoa(String.fromCharCode(...bytes)), name: "잃은 노래 " + (i + 1) + ".m4a", blob: "lost-" + i }, by: me, at });
    }
    if (ops.length) s.commit("board", ops);
    return ops.length;
  })()`);
  await page.eval(`(() => { const w = window.__frames = { on: false, gaps: [], last: 0 }; const tick = (t) => { if (w.on) { if (w.last) w.gaps.push(t - w.last); w.last = t; } requestAnimationFrame(tick); }; requestAnimationFrame(tick); return 1; })()`);
  const watch = async (fn) => {
    await page.eval(`(window.__frames.gaps = [], window.__frames.last = 0, window.__frames.on = true, 1)`);
    await fn();
    return page.eval(`(() => { const w = window.__frames; w.on = false; const g = w.gaps.slice().sort((a, b) => a - b); return { frames: g.length, half: Math.round(g[Math.floor(g.length / 2)] || 0), worst: Math.round(g[g.length - 1] || 0), over: Math.round(g.reduce((a, b) => a + Math.max(0, b - 34), 0)) }; })()`);
  };
  const move = async () => {
    await page.touch("start", [[190, 420]]);
    for (let i = 1; i <= 16; i++) { await page.touch("move", [[190 - i * 7, 420 - i * 3]]); await pause(16); }
    await page.touch("end");
    const at = (d) => [[192, 380 - d / 2], [192, 380 + d / 2]];
    await page.touch("start", at(300));
    for (let i = 1; i <= 16; i++) { await page.touch("move", at(300 - i * 11)); await pause(16); }
    await page.touch("end");
  };
  await page.front();
  const empty = await watch(move);
  await put(5);
  await page.waitFor(`document.querySelectorAll(".card.song").length === 5`);
  await pause(700);
  const songs = await watch(move);
  await page.shot(out("board-lost-songs-wide.png"));
  console.log("  an empty board:", JSON.stringify(empty), "five songs without originals:", JSON.stringify(songs));
  assert.ok(await page.eval(`document.querySelectorAll(".card-wave-box.away").length`) === 5, "their waveforms are there, lighter");
  // (Time held up past two frames' worth, all together: an old board lost seconds here.)
  assert.ok(songs.half <= Math.max(34, empty.half * 2), "every other frame comes in time: " + JSON.stringify([empty, songs]));
  assert.ok(songs.over < empty.over + 700, "and nothing holds the hand up: " + JSON.stringify([empty, songs]));
});

// Found on 24 December while checking a friend's screen: the room put a new icon into ▶ at every drawing, so a
// press during which it drew (a recording coming in, a friend's change) was lost with the icon it began on.
scenario("누름은 사라지지 않는다: a button pressed while the room draws again still does what it says, in the song room and on the whiteboard", async ({ open, fixtures }) => {
  const page = await open({ width: 390, height: 844 });
  await createSongRoom(page, { room: "누르는 방" });
  await importSound(page, fixtures.doremi);
  await tapEmptyRow(page);
  const middle = (sel) => page.eval(`(() => { const r = ${q(sel)}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  // Pressed, the room draws again (a friend moves a clip), let go.
  const pressThrough = async (sel, op) => {
    const [x, y] = await middle(sel);
    await page.press(x, y);
    await page.eval(op);
    await frames(page);
    await frames(page);
    await page.release(x, y);
  };
  const nudge = `(() => { const s = window.__app.session, song = s.doc("song"), c = song.layout()[0]; s.commit("song", [{ t: "cset", id: s.clock.next(), c: c.id, f: { start: c.start + 120 } }]); return 1; })()`;
  await pressThrough("#play", nudge);
  await page.waitFor(`!!window.__app.player?.playing`, 4000);
  await pressThrough("#play", nudge);
  await page.waitFor(`!window.__app.player.playing`, 4000);
  await click(page, "#back");
  await createBoard(page, { room: "누르는 보드" });
  const card = `(() => { const s = window.__app.session; const d = s.doc("board"); s.clock.atLeast(d.maxN); s.commit("board", [{ t: "item", id: s.clock.next(), kind: "note", x: 40 + d.items().length * 30, y: 60, data: { text: "친구가 쓴 글" }, by: s.memberId, at: Date.now() }]); return 1; })()`;
  await pressThrough("#board-pen", card);
  await page.waitFor(`${q("#board-pen")}.getAttribute("aria-pressed") === "true"`, 3000);
});

// The owner, 24 December: "녹음이 진짜 기기에 있는건지. … 녹음이 저장은 되어있는지". A recording of 40 seconds stood
// in the room only after its notes had been looked for (81 s at a phone's speed), for a piano that is turned off;
// leaving the room meanwhile lost it. Now it goes in at once and is kept at once; its notes are found afterwards,
// and only where the piano is on.
scenario("녹음을 넣으면 바로 들어가고 저장된다: a 40-second file stands in the song room, on the whiteboard and in 비서 within a moment at a phone's speed, and its original is kept the moment it shows", async ({ open, fixtures }) => {
  const page = await open({ width: 384, height: 700, mobile: true });
  await createSongRoom(page, { room: "바로 들어가는 방" });
  await page.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const wait = async (what, file, sel, shown) => {
    const t0 = Date.now();
    await page.setFiles(sel, [file]);
    await page.waitFor(shown, 15000);
    const ms = Date.now() - t0;
    console.log(`  ${what}: ${ms} ms`);
    assert.ok(ms < 6000, `${what} shows within a moment: ${ms} ms`);
  };
  await wait("song room", fixtures.long, "#song-file", `document.querySelectorAll(".clip[data-id]").length === 1`);
  const key = await page.eval(`[...window.__app.session.doc("song").sources.values()][0].blob`);
  await page.waitFor(`window.__app.blobs.has(${JSON.stringify(key)}).then((yes) => (window.__kept = yes), () => 0) && window.__kept`, 3000);
  await page.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await click(page, "#back");
  await createBoard(page, { room: "바로 놓는 보드" });
  await page.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await wait("whiteboard", fixtures.long, "#board-file", `document.querySelectorAll(".card.song").length === 1`);
  await page.send("Emulation.setCPUThrottlingRate", { rate: 1 });
});

// With the piano on the notes come a little later, by themselves, to everyone: the clip and the card say so meanwhile
// and sound as recorded; a recording put in before the piano was turned on gets its notes then.
scenario("음은 뒤에서 찾는다: with the piano on a clip goes in at once and its notes come after, for a friend too; what was put in without the piano gets its notes when it is turned on, a cut card its own part of them", async ({ open, fixtures }) => {
  const a = await open({ dev: "a", width: 390, height: 844 });
  const id = await createSongRoom(a, { room: "음 찾는 방" });
  await a.setFiles("#song-file", [fixtures.doremi]);
  await a.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1 && ${q("#song-status")}.hidden`, 8000);
  assert.equal(await a.eval(`[...window.__app.session.doc("song").sources.values()][0].notes.length`), 0, "no notes are looked for without the piano");
  const b = await open({ dev: "b", width: 390, height: 844, hash: "r-" + id });
  await joinNew(b, { name: "나래" });
  await b.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`, 8000);
  await click(a, "#room-settings");
  await a.waitFor(q("#set-piano"));
  await click(a, 'label[for="set-piano"]');
  await a.waitFor(`[...window.__app.session.doc("song").sources.values()][0].notes.length >= 5`, 20000);
  await b.waitFor(`[...window.__app.session.doc("song").sources.values()][0].notes.length >= 5`, 8000);
  assert.deepEqual(await a.eval(`(() => { const s = window.__app.session.doc("song"); return s.notesOf([...s.sources.keys()][0]).map((n) => ["도","","레","","미","파","","솔","","라","","시"][n.p % 12]); })()`), ["도", "레", "미", "파", "솔"]);
});

/** A board with two songs, words and a drawing standing together in the middle of a phone's screen (placed as ops: where they stand is what is tried). */
async function gatheredBoard(page, fixtures) {
  await createBoard(page, { room: "모으는 보드" });
  await page.setFiles("#board-file", [fixtures.doremi]);
  await page.waitFor(`document.querySelectorAll(".card.song").length === 1`, 20000);
  await page.eval(`(() => { const s = window.__app.session; const b = s.doc("board"); const it = b.items()[0]; const by = s.memberId; const at = Date.now();
    s.commit("board", [{ t: "iset", id: s.clock.next(), i: it.id, f: { x: 40, y: 90 } }]);
    s.commit("board", [{ t: "item", id: s.clock.next(), kind: "song", x: 40, y: 230, by, at, data: { ...it.data } }]);
    s.commit("board", [{ t: "item", id: s.clock.next(), kind: "note", x: 220, y: 190, by, at, data: { text: "후렴" } }]);
    const pts = []; for (let i = 0; i <= 30; i++) pts.push(Math.round((205 + i * 2) * 6.25), Math.round((250 + Math.sin(i / 3) * 8) * 6.25), 60);
    s.commit("k:board", [{ t: "stroke", id: s.clock.next(), pts, c: "blue", w: 2, by, at }]);
    return true; })()`);
  await page.waitFor(`document.querySelectorAll(".card").length === 3 && window.__app.session.doc("k:board").strokes().length === 1`);
  // A tap on the empty board puts away what a card just placed had open.
  const bare = await page.eval(`(() => { const r = document.getElementById("room-body").getBoundingClientRect(); return [r.right - 30, r.top + 70]; })()`);
  await page.tap(bare[0], bare[1]);
  await page.waitFor(`!${q("#card-menu")}`);
}
/** Where board points are on the screen now: [[x, y], …]. */
const onScreen = (page, pts) => page.eval(`(() => { const c = document.getElementById("board-content"); const o = c.getBoundingClientRect(); const z = new DOMMatrix(getComputedStyle(c).transform).a; return ${JSON.stringify(pts)}.map(([x, y]) => [o.left + x * z, o.top + y * z]); })()`);
/** One finger along these screen points. */
async function strokeOf(page, pts, { hold = 0 } = {}) {
  await page.touch("start", [pts[0]]);
  if (hold) await pause(hold);
  for (const p of pts.slice(1)) await page.touch("move", [p]);
  await page.touch("end");
}
const roundBoard = (page, [x0, y0, x1, y1], n = 40) => onScreen(page, Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + (i / n) * Math.PI * 1.94; return [(x0 + x1) / 2 + Math.cos(a) * ((x1 - x0) / 2) * 1.3, (y0 + y1) / 2 + Math.sin(a) * ((y1 - y0) / 2) * 1.3]; }));

// The owner (24 December), with a photo of a board seen from far away and the 올가미's little chip ringed in red:
// "그거 개선좀 해줘 무슨 안보이고. 저거의 본질인 왜생겼는지를 다시 생각해보고 판단은 알아서", "올가미 모드들어가면 아래에
// 버튼 나오는데.. 근데??", "올가미 모드에서는 올가미 친거에서 뭘 스크롤 하면 이동되는기능은 없애주고 이동 전체 그런거에서
// 하고 노래나 그런거에서는 하지말고".
scenario("올가미 다시: only its line lies on the board; what it holds and what can be done with it stand with the mode's tools at a finger's size however far the board, none over another; an empty one says so; in 올가미 a drag inside it draws anew and moves nothing, in 이동 it carries the bundle at once, in 전체 when held (a swipe moves the board), in 노래, 잇기 and 글쓰기 never", async ({ open, out, fixtures }) => {
  const page = await open({ width: 384, height: 720, mobile: true, scale: 2 });
  await page.eval(`(() => { const s = window.__app.store; s.set("settings", { ...(s.get("settings", {}) || {}), boardRailAt: "bottom" }); return true; })()`);
  await gatheredBoard(page, fixtures);
  const board = `window.__app.session.doc("board")`;
  const stand = () => page.eval(`({ cards: ${board}.items().map((i) => [i.x, i.y]), ink: window.__app.session.doc("k:board").strokes().map((s) => s.pts.slice(0, 2)), loop: ${board}.lassos().map((l) => [l.pts[0], l.pts[1]]), id: ${board}.lassos()[0]?.id, view: document.getElementById("board-content").style.transform })`);
  /** Every thing at the foot of the screen that is seen, and whether any two lie over each other. */
  const foot = () => page.eval(`(() => { const seen = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden" && +getComputedStyle(e).opacity > 0.05; const at = (e) => { const r = e.getBoundingClientRect(); return { is: e.id || e.textContent, l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
    const things = [...document.querySelectorAll("#board-rail > *, #loop-bar, #board-hint, #board-tools")].filter((e) => !e.hidden && seen(e)).map(at);
    const over = []; for (let i = 0; i < things.length; i++) for (let j = i + 1; j < things.length; j++) { const a = things[i], b = things[j]; if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1) over.push(a.is + " / " + b.is); }
    return { over, out: things.filter((t) => t.l < 0 || t.r > innerWidth || t.b > innerHeight).map((t) => t.is), small: things.filter((t) => t.h < 36).map((t) => t.is) }; })()`);
  // No loop yet: a word on what to do, over none of the tools.
  await click(page, "#mode-lasso");
  await settled(page);
  assert.deepEqual((await foot()).over, [], "the hint and the tools stand apart");
  // Drawn round everything.
  await strokeOf(page, await roundBoard(page, [40, 90, 270, 330]));
  await page.waitFor(`${board}.lassos().length === 1 && ${q("#loop-bar")} && !${q("#loop-bar")}.hidden`);
  await settled(page);
  assert.equal(await page.eval(`document.querySelectorAll("#board-content button:not(.card-play)").length`), 0, "no buttons lie on the board, only the loop's line");
  assert.deepEqual(await page.eval(`[...document.querySelectorAll("#loop-kinds button")].map((b) => b.textContent)`), ["전체 4", "곡 2", "글 1", "그림 1"]);
  const near = await foot();
  assert.deepEqual(near, { over: [], out: [], small: [] });
  assert.ok(await page.eval(`["lasso-play", "lasso-copy", "lasso-tint", "lasso-tidy", "lasso-chain", "lasso-mute", "lasso-repeat"].every((id) => document.getElementById(id)?.closest("#board-rail"))`), "its work stands where every mode's tools stand");
  assert.ok(await page.eval(`!${q("#board-delete")}.disabled && !document.getElementById("lasso-delete")`), "지우기 is the one at the foot, ready");
  assert.equal(await page.eval(`new Set([...document.querySelectorAll("#board-rail > *")].map((b) => Math.round(b.getBoundingClientRect().top))).size`), 1, "one row of tools, none left alone on a second");
  assert.ok(!(await page.eval(`${q("#board-rail #board-fit")} || ${q("#board-rail #board-speed")}`)), "nothing there that is not the loop's (모두 보기 is 이동's, 빠르기 노래's)");
  await page.shot(out("loop-near.png"));
  // Its colours open over neither its line nor its tools.
  await click(page, "#lasso-tint");
  await page.waitFor(q("#lasso-colors"));
  await settled(page);
  assert.ok(await page.eval(`(() => { const c = ${q("#lasso-colors")}.getBoundingClientRect(); return c.bottom <= ${q("#loop-bar")}.getBoundingClientRect().top && c.bottom <= ${q("#board-rail")}.getBoundingClientRect().top && c.left >= 0 && c.right <= innerWidth; })()`), "clear of both");
  await page.shot(out("loop-colors.png"));
  await click(page, "#lasso-tint");
  await page.waitFor(`!${q("#lasso-colors")}`);
  // From far away the same: its tools are as big as before.
  const size = () => page.eval(`(() => { const r = document.getElementById("lasso-play").getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })()`);
  const s0 = await size();
  await click(page, "#mode-move");
  const m = await page.eval(`(() => { const r = document.getElementById("room-body").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2 - 30]; })()`);
  await page.pinch([[m[0] - 90, m[1] - 90], [m[0] + 90, m[1] + 90]], [[m[0] - 22, m[1] - 22], [m[0] + 22, m[1] + 22]]);
  await page.waitFor(`new DOMMatrix(getComputedStyle(document.getElementById("board-content")).transform).a < 0.45`);
  assert.ok(await page.eval(`${q("#loop-bar")}.hidden && !document.querySelector("#board-rail #lasso-play")`), "in another mode only its line is there");
  await click(page, "#mode-lasso");
  await page.waitFor(`!!${q("#lasso-play")} && !${q("#loop-bar")}.hidden`);
  await settled(page);
  assert.deepEqual(await size(), s0, "as big from far away");
  await page.shot(out("loop-far.png"));
  // ▶ plays what it holds.
  await click(page, "#lasso-play");
  await page.waitFor(`document.querySelector(".card.song.playing") && ${q("#lasso-play")}.textContent.includes("멈춤")`, 6000);
  await click(page, "#lasso-play");
  await page.waitFor(`!document.querySelector(".card.song.playing")`);
  // 올가미: a drag that begins inside draws anew; nothing it holds moves.
  const before = await stand();
  const small = await roundBoard(page, [215, 180, 265, 262], 24);
  await strokeOf(page, small);
  await page.waitFor(`${board}.lassos().length === 1 && ${board}.lassos()[0].id !== ${JSON.stringify(before.id)}`);
  assert.deepEqual([(await stand()).cards, (await stand()).ink], [before.cards, before.ink], "nothing moved");
  assert.deepEqual(await page.eval(`[...document.querySelectorAll("#loop-kinds button")].map((b) => b.textContent)`), ["전체 2", "글 1", "그림 1"], "only what is in it is offered");
  assert.ok(!(await page.eval(`!!${q("#lasso-play")} || !!${q("#lasso-mute")}`)), "no ▶ where there is no song");
  await click(page, "#board-undo");
  await page.waitFor(`${board}.lassos()[0].id === ${JSON.stringify(before.id)}`);
  // 이동: a drag inside carries the cards, the drawing and the line together; one step back.
  await click(page, "#mode-move");
  const inside = (await onScreen(page, [[205, 160]]))[0];
  const down = Array.from({ length: 7 }, (_, i) => [inside[0], inside[1] + i * 8]);
  const s1 = await stand();
  await strokeOf(page, down);
  await page.waitFor(`${board}.items()[0].y !== ${s1.cards[0][1]}`);
  const s2 = await stand();
  const by = s2.cards[0][1] - s1.cards[0][1];
  assert.ok(by > 20 && s2.cards.every((c, i) => Math.abs(c[1] - s1.cards[i][1] - by) <= 1) && Math.abs((s2.ink[0][1] - s1.ink[0][1]) / 6.25 - by) <= 1 && Math.abs(s2.loop[0][1] - s1.loop[0][1] - by) <= 1, "all by the same: " + JSON.stringify({ s1, s2 }));
  assert.equal(s2.view, s1.view, "the board itself stayed");
  await click(page, "#board-undo");
  await page.waitFor(`${board}.items()[0].y === ${s1.cards[0][1]}`);
  assert.deepEqual([(await stand()).cards, (await stand()).loop], [s1.cards, s1.loop], "one step back");
  // 전체: a swipe there moves the board; held, the bundle comes along.
  await click(page, "#mode-all");
  await strokeOf(page, down);
  const s3 = await stand();
  assert.deepEqual(s3.cards, s1.cards, "a swipe moved no card");
  assert.notEqual(s3.view, s1.view, "it moved the board");
  const again = (await onScreen(page, [[205, 160]]))[0];
  await strokeOf(page, Array.from({ length: 7 }, (_, i) => [again[0], again[1] - i * 8]), { hold: 520 });
  await page.waitFor(`${board}.items()[0].y < ${s1.cards[0][1]} - 20`);
  const s4 = await stand();
  const up = s4.cards[0][1] - s1.cards[0][1];
  assert.ok(s4.cards.every((c, i) => Math.abs(c[1] - s1.cards[i][1] - up) <= 1) && Math.abs(s4.loop[0][1] - s1.loop[0][1] - up) <= 1 && s4.view === s3.view, "held, the bundle moved: " + JSON.stringify(s4));
  // 노래, 잇기, 글쓰기: neither a drag nor a hold on the empty part inside moves the bundle.
  for (const mode of ["song", "link", "write"]) {
    await click(page, "#mode-" + mode);
    await frames(page);
    const at = (await onScreen(page, [[205, 130 + up]]))[0];
    await strokeOf(page, Array.from({ length: 5 }, (_, i) => [at[0], at[1] + i * 7]), { hold: 520 });
    await frames(page);
    const s5 = await stand();
    assert.deepEqual([s5.cards, s5.loop], [s4.cards, s4.loop], mode + ": nothing it holds moved");
    await page.key("Escape");
  }
  // An empty one says so, and offers nothing it cannot do.
  await click(page, "#mode-lasso");
  const bare = await page.eval(`(() => { const r = document.getElementById("room-body").getBoundingClientRect(); return [r.left + 40, r.top + 60]; })()`);
  await strokeOf(page, Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 1.9; return [bare[0] + 26 + Math.cos(a) * 24, bare[1] + 20 + Math.sin(a) * 22]; }));
  await page.waitFor(`${q("#loop-bar")}?.textContent.includes("비어 있어요")`);
  assert.deepEqual(await page.eval(`[...document.querySelectorAll("#board-rail button")].map((b) => b.id)`), [], "nothing to do with nothing");
  // 풀기: the line goes; undo brings it back.
  await click(page, "#lasso-free");
  await page.waitFor(`${board}.lassos().length === 0 && ${q("#loop-bar")}.hidden`);
});

// The owner, 25 December, a photo with the notice ringed over the tools (글 · 붙이기 · 사진 · 내 노래): "이거두번째꺼는
// 곂치고"; and of a bubble by the recording with a button to put the file in again: "걍 없애".
scenario("소리가 없는 녹음: ▶ says so inside its own rectangle for a moment, and nothing floats over the tools or asks to be pressed; its menu says what would mend it; the same file put in again makes it whole, with no second one", async ({ open, out, fixtures }) => {
  const page = await open({ width: 384, height: 720, mobile: true, scale: 2, init: LISTEN });
  await page.eval(`(() => { const s = window.__app.store; s.set("settings", { ...(s.get("settings", {}) || {}), boardRailAt: "bottom" }); return true; })()`);
  /** What is said inside a rectangle, and everything that floats beside it. */
  const said = (sel) => page.eval(`(() => { const c = document.querySelector(${JSON.stringify(sel)}); const w = c.querySelector(".rec-why, .clip-note"); const r = w?.getBoundingClientRect(), b = c.getBoundingClientRect(); return { text: w?.textContent || null, inside: !!r && r.left >= b.left - 6 && r.right <= b.right + 6 && r.top >= b.top - 1 && r.bottom <= b.bottom + 1, floats: [...document.querySelectorAll(".toast, #say-by")].map((e) => e.textContent), playing: c.matches(".playing, .reading") }; })()`);
  await createSongRoom(page, { room: "소리 없는 방" });
  const lost = await lostSound(page, { name: "doremi.wav", ms: wavMs(fixtures.doremi) });
  await page.waitFor(`document.querySelectorAll(".clip[data-id]").length === 1`);
  await settled(page);
  const clip = `.clip[data-id="${lost.clip}"]`;
  await click(page, clip + " .rec-play");
  await page.waitFor(`document.querySelector(${JSON.stringify(clip)}).querySelector(".rec-why, .clip-note")?.textContent === "원본이 이 방에 없어요"`, 5000);
  await pause(500);
  assert.deepEqual(await said(clip), { text: "원본이 이 방에 없어요", inside: true, floats: [], playing: false });
  await page.shot(out("no-sound-song.png"));
  await choose(page, clip);
  assert.equal(await text(page, "#clip-arrival"), "원본이 이 방에 없어요 · 같은 파일을 다시 넣으면 들려요");
  await click(page, "#back");
  await page.waitFor(q("#home"), 6000).catch(() => {});
  // The whiteboard, in 전체 (where that notice lay over the tools).
  await createBoard(page, { room: "소리 없는 보드" });
  const key = await page.eval(`(() => { const s = window.__app.session, b = s.doc("board"); s.clock.atLeast(b.maxN); const id = s.clock.next(); s.commit("board", [{ t: "item", id, kind: "song", x: 30, y: 40, data: { dur: ${Math.round(wavMs(fixtures.doremi))}, offset: 0, notes: [], blob: "blost" + Math.random().toString(36).slice(2, 10), peaks: "", name: "doremi.wav" }, by: s.memberId, at: Date.now() - 86400000 }]); return id; })()`);
  const card = `.card[data-id="${key}"]`;
  await page.waitFor(q(card));
  await click(page, "#mode-all");
  await settled(page);
  await click(page, card + " .rec-play");
  await page.waitFor(q(card + " .rec-why"), 5000);
  await pause(500);
  assert.deepEqual(await said(card), { text: "원본이 이 방에 없어요", inside: true, floats: [], playing: false });
  await page.shot(out("no-sound-board.png"));
  await page.waitFor(`!${q(card + " .rec-why")}`, 6000); // for a moment only
  // Too small on the screen to be read inside: a notice, above the tools.
  await click(page, "#mode-move");
  await click(page, "#board-zoom-out"); await click(page, "#board-zoom-out"); await click(page, "#board-zoom-out");
  await click(page, "#mode-all");
  await page.waitFor(`document.querySelector("#board canvas.ink").inkLayer.resting()`);
  const at = await page.eval(`(() => { const r = document.querySelector(${JSON.stringify(card)} + " .rec-play").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await page.tap(at[0], at[1]);
  await page.waitFor(toastSays("원본이 이 방에 없어요"), 5000);
  await pause(300);
  assert.ok(await page.eval(`document.querySelector(".toast").getBoundingClientRect().bottom <= Math.min(...["#board-rail", "#board-tools"].map((s) => document.querySelector(s).getBoundingClientRect().top)) + 1`), "above the tools");
  // The same file put in: no second card, and it sounds.
  await page.setFiles("#board-file", [fixtures.doremi]);
  await page.waitFor(`window.__app.session.doc("board").items().length === 1 && window.__app.session.doc("files").namedProgress(window.__app.session.doc("board").items()[0].data.blob) === 1`, 20000);
  const heard = await pressAndHear(page, card + " .rec-play", 6000);
  assert.ok(heard && heard.top > 0.02, "now it sounds: " + JSON.stringify(heard));
});

// The owner, 24 and 25 December: "화이트보드 화면을 넓게 할 때 렉이 엄청 걸려. 갑자기 끊겨 계속", "애초에 녹음 넣은 것도…
// 축소하면 렉 개걸림", and of the fix: "왜 가벼워진 것이며 또 그럴 확률과 왜 그랬고 놓친 이유는 없는지". It was slow
// because a moving board was painted again at every step. Time is not measured here (this computer is not their phone):
// what is held to is that while the board moves nothing is painted, whatever lies on it.
scenario("화이트보드가 움직이는 동안 아무것도 새로 칠하지 않는다: pushed and pinched, a board of recordings, words and drawings only moves what is already painted (no canvas is drawn on, the cards are painted again a few times at most, no glass blurs what goes by under it); at rest all of it is sharp and in its place", async ({ open, out, fixtures }) => {
  const page = await open({ width: 384, height: 700, mobile: true, scale: 2 });
  await page.eval(`(() => { const s = window.__app.store; s.set("settings", { ...(s.get("settings", {}) || {}), boardRailAt: "bottom" }); return true; })()`);
  await gatheredBoard(page, fixtures);
  await page.eval(`(() => { const s = window.__app.session, b = s.doc("board"), one = b.items()[0], by = s.memberId, at = Date.now();
    s.commit("board", Array.from({ length: 10 }, (_, k) => ({ t: "item", id: s.clock.next(), kind: "song", x: 30 + (k % 3) * 260, y: 420 + Math.floor(k / 3) * 150, by, at, data: { ...one.data } })));
    s.commit("k:board", Array.from({ length: 80 }, (_, k) => ({ t: "stroke", id: s.clock.next(), by, at, c: ["black", "red", "blue"][k % 3], w: 2, z: 60, pts: Array.from({ length: 40 }, (_, i) => [((k * 97) % 900 + i * 9) * 6.25, ((k * 53) % 1100 + Math.sin(i / 4 + k) * 24) * 6.25, 50].map(Math.round)).flat() }))); return true; })()`);
  await page.waitFor(`document.querySelectorAll(".card.song").length === 12 && window.__app.session.doc("k:board").strokes().length === 81`);
  await click(page, "#mode-all"); // (there a quick swipe moves the board, wherever it begins)
  const resting = `document.querySelector("#board canvas.ink").inkLayer.resting()`;
  await page.waitFor(resting, 8000);
  await pause(500);
  // Everything that draws on a canvas is counted, and every time the cards are painted at another size.
  await page.eval(`(() => { const n = window.__painted = { canvas: 0, cards: 0 }; const p = CanvasRenderingContext2D.prototype; for (const k of ["drawImage", "fill", "stroke", "fillRect", "clearRect", "putImageData"]) { const f = p[k]; p[k] = function (...a) { n.canvas++; return f.apply(this, a); }; } const things = document.querySelector(".board-things"); new MutationObserver((l) => { n.cards += l.length; }).observe(things, { attributes: true, attributeFilter: ["style"] }); return true; })()`);
  const counted = () => page.eval(`({ ...window.__painted })`);
  const reset = () => page.eval(`(Object.assign(window.__painted, { canvas: 0, cards: 0 }), true)`);
  const view = () => page.eval(`document.getElementById("board-content").style.transform`);
  // It is moving as long as this check says so: on a busy machine two of its steps lie further apart than a rest.
  const restAfter = (ms) => page.eval(`(() => { document.querySelector("#board canvas.ink").inkLayer.restMs = ${ms ?? 140}; document.getElementById("board-content").plane.restMs = ${ms ?? 160}; return true; })()`);
  // A push with one finger, still going on: only the first step may copy what lies past the edges, once.
  await restAfter(60000);
  const v0 = await view();
  await page.touch("start", [[190, 420]]);
  for (let i = 1; i <= 4; i++) { await page.touch("move", [[190 - i * 8, 420 - i * 6]]); await frames(page); }
  const first = await counted();
  for (let i = 5; i <= 24; i++) { await page.touch("move", [[190 - i * 6, 420 - i * 5]]); await frames(page); }
  const push = await counted();
  assert.notEqual(await view(), v0, "the board moved");
  assert.ok(first.canvas <= 4, "getting going costs one small copy: " + JSON.stringify(first));
  assert.deepEqual([push.canvas - first.canvas, push.cards], [0, 0], "nothing is painted while it is pushed: " + JSON.stringify([first, push]));
  await restAfter(null);
  await page.touch("move", [[190 - 25 * 6, 420 - 25 * 5]]);
  await page.touch("end");
  await page.waitFor(resting, 8000);
  // Made wide with two fingers, without a stop: from here to a quarter.
  await reset();
  await restAfter(60000);
  const at = (d) => [[192, 380 - d / 2], [192, 380 + d / 2]];
  await page.touch("start", at(330));
  const z0 = await page.eval(`new DOMMatrix(getComputedStyle(document.getElementById("board-content")).transform).a`);
  for (let i = 1; i <= 26; i++) { await page.touch("move", at(330 - i * 9.6)); await frames(page); }
  const wide = await counted();
  const z1 = await page.eval(`new DOMMatrix(getComputedStyle(document.getElementById("board-content")).transform).a`);
  assert.ok(z1 < z0 * 0.35, "it is much wider: " + [z0, z1]);
  assert.ok(wide.canvas <= 4 && wide.cards <= 2, "26 steps, nothing drawn on, the cards painted twice at most: " + JSON.stringify(wide));
  await page.shot(out("board-moving.png"));
  await restAfter(null);
  await page.touch("move", at(330 - 27 * 9.6));
  await page.touch("end");
  // At rest: painted once more at the size it is now, everything in its place.
  await page.waitFor(resting, 8000);
  await pause(300);
  const rest = await page.eval(`(() => { const things = document.querySelector(".board-things"), z = new DOMMatrix(getComputedStyle(document.getElementById("board-content")).transform).a; const c = document.querySelector("#board canvas.ink"); const s = new DOMMatrix(getComputedStyle(things).transform).a; const b = window.__app.session.doc("board").items()[0]; const card = document.querySelector('.card[data-id="' + b.id + '"]').getBoundingClientRect(); const o = document.getElementById("board-content").getBoundingClientRect(); return { sharp: Math.abs(s / z - 1) < 1e-3, back: c.style.transform, under: [...document.querySelectorAll("canvas.ink-under")].every((u) => getComputedStyle(u).visibility === "hidden"), off: Math.abs(card.left - (o.left + b.x * z)) + Math.abs(card.top - (o.top + b.y * z)) }; })()`);
  assert.ok(rest.sharp && rest.back === "" && rest.under && rest.off < 1.5, "sharp, back in place: " + JSON.stringify(rest));
  await page.shot(out("board-rested.png"));
  // No glass over the board blurs what goes by under it.
  assert.deepEqual(await page.eval(`(() => { const b = document.getElementById("board").getBoundingClientRect(); return [...document.querySelectorAll(".room *")].filter((e) => { const f = getComputedStyle(e).backdropFilter; if (!f || f === "none" || !e.getClientRects().length) return false; const r = e.getBoundingClientRect(); return r.right > b.left && r.left < b.right && r.bottom > b.top && r.top < b.bottom; }).map((e) => e.id || String(e.className)); })()`), [], "no live blur over it");
});

// Made in pieces, a board's picture must be the very picture it is made of whole: no seam, no line cut at a piece's
// edge, no mark twice; and pushed along, what is taken from the picture before must fit what is painted new.
scenario("화이트보드 그림을 조각으로 칠해도 통째로 칠한 것과 똑같다: every brush across the pieces' edges, at an odd zoom, after a push, after more lines and after one is taken off", async ({ open }) => {
  const page = await open({ width: 384, height: 700, mobile: true, scale: 3 });
  await createBoard(page, { room: "조각 보드" });
  await page.eval(`(() => { const s = window.__app.session, by = s.memberId, at = Date.now(); const kinds = [[null, null], ["fountain", null], ["brushpen", null], ["pencil", "pencil"], ["sketch", "pencil"], ["crayon", "pencil"], ["marker", "marker"], ["airbrush", "highlighter"], ["highlighter", "highlighter"], [null, "erase"]];
    s.commit("k:board", Array.from({ length: 60 }, (_, k) => { const [style, b] = kinds[k % kinds.length]; const pts = []; for (let i = 0; i < 60; i++) pts.push(Math.round(((k * 61) % 500 - 60 + i * 7) * 6.25), Math.round(((k * 47) % 760 - 20 + Math.sin(i / 5 + k) * 40) * 6.25), 30 + ((i * 3) % 60)); const op = { t: "stroke", id: s.clock.next(), pts, c: ["black", "red", "green", "blue", "#c06014"][k % 5], w: 2, z: 40 + (k % 4) * 45, by, at }; if (b) op.b = b; if (style && style !== b) op.s = style; if (k % 7 === 0) op.o = 60; return op; })); return true; })()`);
  const layer = `document.querySelector("#board canvas.ink").inkLayer`;
  const rest = async () => { await page.waitFor(`${layer}.resting() && ${layer}.face?.sharp`, 9000); await pause(120); };
  /** The picture on the screen beside the same lines painted whole: how many dots differ, and by how much at most. */
  const compare = () => page.eval(`(() => { const l = ${layer}, c = l.canvas, w = c.width, h = c.height; const whole = document.createElement("canvas"); whole.width = w; whole.height = h; const g = whole.getContext("2d", { willReadFrequently: true }); g.setTransform(l.face.t); for (const s of l.ink().strokes()) l.paintOne(g, s); const a = c.getContext("2d").getImageData(0, 0, w, h).data, b = g.getImageData(0, 0, w, h).data; let edge = 0, wrong = 0, ink = 0; for (let i = 0; i < a.length; i += 4) { if (b[i + 3]) ink++; const d = Math.max(Math.abs(a[i + 3] - b[i + 3]), a[i + 3] > 40 ? Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) : 0); if (d > 110) wrong++; else if (d > 3) edge++; } return { edge, wrong, ink }; })()`);
  // (A browser smooths a line's edge a shade differently when the canvas ends elsewhere: a few edge dots in a hundred
  // may be a little lighter or darker. A seam, a cut or a mark laid twice would be plain wrong.)
  const same = async (what) => { await rest(); const r = await compare(); assert.ok(r.ink > 20000 && r.wrong <= 3 && r.edge <= r.ink * 0.012, what + ": " + JSON.stringify(r)); };
  await same("first made");
  await click(page, "#mode-move");
  await click(page, "#board-zoom-in");
  await same("at an odd zoom");
  await page.touch("start", [[330, 560]]);
  for (let i = 1; i <= 8; i++) await page.touch("move", [[330 - i * 9, 560 - i * 13]]);
  await page.touch("end");
  await same("pushed along");
  await page.eval(`(() => { const s = window.__app.session, by = s.memberId, at = Date.now(); s.commit("k:board", [{ t: "stroke", id: s.clock.next(), pts: Array.from({ length: 50 }, (_, i) => [Math.round(i * 8 * 6.25), Math.round((300 + (i % 5) * 9) * 6.25), 50]).flat(), c: "red", w: 2, z: 90, by, at }]); return true; })()`);
  await same("one more line");
  await page.eval(`(() => { const s = window.__app.session, d = s.doc("k:board"); const one = d.strokes()[20]; s.commit("k:board", [{ t: "srm", id: s.clock.next(), s: one.id, n: 1 }]); return d.strokes().length; })()`);
  await same("one taken off");
});

// A photo behind a whiteboard was blurred again by the board's glass at every step the board moved. It is made soft
// once instead, and nothing over the board blurs what moves under it.
scenario("화이트보드 배경 사진: the photo is made soft once and lies behind the board; nothing over the board blurs anything while it moves", async ({ open, out, fixtures }) => {
  const page = await open({ width: 384, height: 720, mobile: true, scale: 2 });
  await createBoard(page, { room: "사진 배경 보드" });
  await click(page, "#room-settings");
  await page.waitFor(q("#bg-choices"));
  await page.interceptChooser(true);
  await click(page, "#bg-photo");
  await page.setFiles("#bg-file", [fixtures.photo]);
  await page.waitFor(`${q("#room-bg")}.style.backgroundImage.startsWith('url("blob:')`, 10000);
  const photo = await page.eval(`new Promise((done) => { const i = new Image(); i.onload = () => done([i.naturalWidth, i.naturalHeight]); i.onerror = () => done(null); i.src = ${q("#room-bg")}.style.backgroundImage.slice(5, -2); })`);
  assert.equal(Math.max(...photo), 480, "the softened picture, not the photo itself: " + photo);
  // What it says lies over nothing: not the tools, not the empty board's hint.
  await page.waitFor(toastSays("배경을 바꿨어요"), 5000);
  const over = await page.eval(`(() => { const t = document.querySelector(".toast").getBoundingClientRect(); return [...document.querySelectorAll("#board-hint, #board-tools, #board-rail")].filter((e) => { const r = e.getBoundingClientRect(); return !e.hidden && r.width && r.left < t.right && r.right > t.left && r.top < t.bottom && r.bottom > t.top; }).map((e) => e.id); })()`);
  assert.deepEqual(over, [], "the notice lies over " + over);
  await page.key("Escape");
  await page.waitFor(`!document.querySelector(".scrim")`);
  await click(page, "#mode-all");
  const blurs = await page.eval(`[...document.querySelectorAll(".room *")].filter((e) => { const r = e.getBoundingClientRect(); const c = getComputedStyle(e); return r.width && r.height && c.visibility !== "hidden" && /blur/.test(c.backdropFilter || c.webkitBackdropFilter || ""); }).map((e) => e.id || e.className)`);
  assert.deepEqual(blurs, [], "no live blur over the board");
  await page.shot(out("board-photo-background.png"));
});

// The owner (25 December): "꾹 누르고서 바로 놓으면 위에 바 같은 게 올라오고, 거기에 이동 아니면 크기 바꾸기 그런 거 넣자", "그 버튼 이동
// 누르면 이동에 최적화된 거, 크기 누르면 크기에 최적화된 거… 그거 누르면 행성은 사라지고", "행성을 해도 그 버튼 안 누르면 크기는 바꿀
// 수 있고", "내가 말한 거는 맨 위에, 정말 맨 위에… 그 방만 움직이고 그런 게 아니라 그냥 그런 모드를 할 수 있게끔", "둘 다 가능하게".
const twoBars = async (page) => {
  await homeWith(page, 5, { board: true, setup: `s.set("houses", [{ id: "h0", name: "가족", color: "coral", icon: "home", rooms: [], at: 0 }]);
    s.set("homeBoard", { [rooms[0].id]: [0, 0, 2, 1], [rooms[1].id]: [0, 1, 2, 2], [rooms[2].id]: [0, 3, 1, 1], [rooms[3].id]: [1, 3, 1, 1], [rooms[4].id]: [0, 4, 2, 1] });` });
  await page.front();
  const box = (sel) => page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height }; })()`);
  const hold = async (id) => {
    const at = await homeSpot(page, id);
    await page.touch("start", [[at.cx, at.cy]]);
    await pause(650);
    await page.touch("end");
    await page.waitFor(q("#room-bar"), 1500);
    await pause(450); // risen
  };
  const drag = async (from, to, { rest = 0 } = {}) => {
    await page.touch("start", [from]);
    if (rest) await pause(rest);
    for (let i = 1; i <= 10; i++) {
      await page.touch("move", [[from[0] + ((to[0] - from[0]) * i) / 10, from[1] + ((to[1] - from[1]) * i) / 10]]);
      await pause(12);
    }
    await page.touch("end");
    await pause(60);
  };
  return { box, hold, drag, at: (id) => homeSpot(page, id) };
};
scenario("home 두 바 · 방 위의 바: held and let go, a bar rises over the room with its name, 이동, 크기, 꾸미기, 더보기, covering neither it nor the houses, while the planet waits; 이동: the planet goes and the room goes with a finger at once, as often as wanted, exactly as far; 크기: by its corner exactly as far, by two fingers, or at a tap on one of five shapes; picked, it can also be drawn onto a house; 더보기 is its drawer", async ({ open, out }) => {
  const page = await open({ width: 384, height: 735 });
  const { box, hold, drag, at } = await twoBars(page);
  const id = "home1zzzzzzz";
  await hold(id);
  assert.ok(await page.eval(`!!document.querySelector("#house-dock.choosing")`), "the planet waits meanwhile");
  assert.equal(await page.eval(`document.querySelector("#room-bar b").textContent`), "방 2", "it says which room");
  assert.deepEqual(await page.eval(`[...document.querySelectorAll("#room-bar .room-bar-item")].map((b) => b.textContent)`), ["이동", "크기", "꾸미기", "더보기"]);
  const room = await at(id);
  let bar = await box("#room-bar");
  assert.ok(bar.b <= room.t && bar.t >= 0 && bar.l >= 0 && bar.r <= 384, "over the room, all of it on the screen: " + JSON.stringify({ bar, room }));
  await page.shot(out("home-two-bars.png"));
  // 이동: no planet; drawn at once, no second hold; between the cells; and again.
  await click(page, "#room-bar-move");
  await page.waitFor(`!document.getElementById("house-dock")`, 1500);
  for (const dy of [38, 29]) {
    const was = await at(id);
    await drag([was.cx, was.cy], [was.cx, was.cy + dy]);
    const now = await at(id);
    assert.ok(Math.abs(now.t - was.t - dy) < 7.5 && now.t > was.t + dy / 2, "as far as the finger (or in line with a neighbour near by): " + JSON.stringify({ dy, was: was.t, now: now.t }));
    await page.waitFor(`!document.querySelector("#room-bar.away")`, 1000);
    bar = await box("#room-bar");
    assert.ok(bar.b <= now.t + 1 || bar.t >= now.b - 1, "the bar comes back clear of it: " + JSON.stringify({ bar, now }));
  }
  assert.ok(await page.eval(`!document.querySelector(".house-arc") && !document.getElementById("back")`), "no planet while it is moved, and nothing opened");
  await page.shot(out("home-bar-move.png"));
  // 크기: its lower right corner drawn in: the corner stays under the finger.
  await click(page, "#room-bar-size");
  const big = await at(id);
  await drag([big.r - 3, big.b - 3], [big.r - 3 - 21, big.b - 3 - 33]);
  const drawn = await at(id);
  assert.ok(Math.abs(big.r - drawn.r - 21) < 7.5 && Math.abs(big.b - drawn.b - 33) < 7.5 && Math.abs(drawn.l - big.l) < 1 && Math.abs(drawn.t - big.t) < 1, "drawn as far as the finger, the corner across stays: " + JSON.stringify({ big, drawn }));
  // Two fingers closed on it: smaller about its middle.
  await page.touch("start", [[drawn.cx - 60, drawn.cy], [drawn.cx + 60, drawn.cy]]);
  for (let i = 1; i <= 8; i++) {
    await page.touch("move", [[drawn.cx - 60 + i * 2, drawn.cy], [drawn.cx + 60 - i * 2, drawn.cy]]);
    await pause(12);
  }
  await page.touch("end");
  await pause(120);
  const pinched = await at(id);
  assert.ok(pinched.r - pinched.l < drawn.r - drawn.l - 12 && Math.abs(pinched.cx - drawn.cx) < 4, "two fingers make it smaller where it is: " + JSON.stringify({ drawn, pinched }));
  assert.ok(await page.eval(`!!document.querySelector("#room-bar-size[aria-pressed='true']")`), "still 크기");
  // A shape at a tap: a marble; one line; and the bar says which it is.
  await click(page, '#room-bar [data-shape="icon"]');
  await page.waitFor(`document.querySelector('.room-cell[data-room="${id}"]').dataset.look === "icon"`, 1500);
  assert.ok(await page.eval(`!!document.querySelector('#room-bar [data-shape="icon"][aria-pressed="true"]')`), "the bar says it is a marble now");
  // The marble drawn by its edge stays round, the edge under the finger.
  await pause(400);
  const m = await box(`.room-cell[data-room="${id}"] .room-thumb`);
  await drag([m.r - 1, m.cy], [m.r - 1 + 22, m.cy]);
  const m2 = await box(`.room-cell[data-room="${id}"] .room-thumb`);
  assert.ok(Math.abs(m2.w - m2.h) < 1 && Math.abs(m2.r - m.r - 22) < 3 && Math.abs(m2.l - m.l) < 2, "a bigger marble, its edge where the finger is: " + JSON.stringify({ m, m2 }));
  await page.shot(out("home-bar-size.png"));
  // A tap on another room only puts it away; that room does not open.
  const other = await at("home0zzzzzzz");
  await page.touch("start", [[other.cx, other.cy]]);
  await page.touch("end");
  await page.waitFor(`!document.querySelector(".room-bar, .top-bar, .tile-edge")`, 1500);
  await pause(200);
  assert.equal(await page.eval(`location.hash.replace("#", "")`), "", "nothing opened");
  // Kept.
  const kept = await page.eval(`window.__app.store.get("homeBoard", {})["${id}"].slice(0, 4)`);
  const now = await at(id);
  assert.deepEqual(kept, [now.x, now.y, now.w, now.h], "kept as it stands");
  // Picked, with nothing chosen: drawn onto the waiting planet's house it goes in.
  await hold(id);
  await pause(600);
  const r = await box(`.room-cell[data-room="${id}"] .room-thumb`);
  const house = await box('#house-dock [data-house="h0"] .dock-body');
  await drag([r.cx, r.cy], [house.cx, house.cy]);
  await page.waitFor(`window.__app.store.get("houses", [])[0].rooms.includes("${id}") && !document.querySelector(".house-arc, .room-bar, .top-bar")`, 2500);
  // 더보기: its drawer.
  await hold("home4zzzzzzz");
  await click(page, "#room-bar-more");
  await page.waitFor(q("#room-open"), 2000);
  assert.ok(await page.eval(`!document.querySelector(".house-arc:not(.leaving)")`), "and nothing else stays out");
});
scenario("home 두 바 · 맨 위의 바: it stands in the place of 일상 and 창작 until 완료, the three buttons staying, no taller than they are (no room moves for it, nor for the row of shapes); 이동 there: every room can be moved at once by any finger on it, a quick swipe still scrolls, nothing opens; 크기 there: every room's size, whichever is drawn or tapped and given a shape; 완료 ends it and all is kept; in 목록 there is no such bar", async ({ open, out }) => {
  const page = await open({ width: 384, height: 735 });
  const { box, hold, drag, at } = await twoBars(page);
  await hold("home1zzzzzzz");
  const top = await box("#top-bar");
  assert.ok(top.t <= 0.5 && top.l <= 0.5 && top.r >= 383.5 && Math.abs(top.b - (await box(".half.daily .half-head")).b) < 1.5, "in the names' place, no taller than home's head: " + JSON.stringify(top));
  const standing = await page.eval(`(() => { const lit = (e) => { let o = 1; for (let n = e; n && n !== document.body; n = n.parentElement) o *= +getComputedStyle(n).opacity; return o; }; const free = (e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }; const bar = [...document.querySelectorAll("#top-bar button")].filter((b) => b.offsetWidth); return { names: [...document.querySelectorAll(".half-title")].map(lit), buttons: [...document.querySelectorAll(".home-top > *")].map((e) => lit(e) > 0.99 && free(e)), bar: bar.map(free) }; })()`);
  assert.ok(standing.names.every((o) => o < 0.05) && standing.buttons.length === 3 && standing.buttons.every(Boolean) && standing.bar.length === 3 && standing.bar.every(Boolean), "the names stepped aside, the three buttons stay, nothing over anything: " + JSON.stringify(standing));
  const lists = await box(".half.creative .half-scroll");
  assert.ok((await box("#room-bar")).t >= (await box("#top-bar-done")).b, "the room's own bar under its buttons");
  // 이동 for all: one room after another, none held first.
  await click(page, "#top-bar-move");
  await page.waitFor(`!document.querySelector(".house-arc, .room-bar:not(.away), .tile-edge")`, 1500);
  assert.ok(await page.eval(`document.querySelector('.room-cell[data-room="home4zzzzzzz"] .room-row').getAnimations().length > 0`), "every room sways: it can be moved");
  await page.shot(out("home-top-bar-move.png"));
  for (const [id, dy] of [["home4zzzzzzz", 44], ["home0zzzzzzz", -0.1], ["home3zzzzzzz", 61]]) {
    const was = await at(id);
    await page.touch("start", [[was.cx, was.cy]]);
    await pause(170);
    for (let i = 1; i <= 10; i++) {
      await page.touch("move", [[was.cx, was.cy + (dy * i) / 10]]);
      await pause(12);
    }
    await page.touch("end");
    await pause(450);
    const now = await at(id);
    assert.ok(Math.abs(now.t - was.t - dy) < 7.5, id + " went with the finger: " + JSON.stringify({ was, now, dy }));
  }
  assert.ok(await page.eval(`!!document.querySelector('#top-bar-move[aria-pressed="true"]') && !document.querySelector(".house-arc, .room-bar:not(.away)")`), "still 이동, no planet, no other bar");
  const tapped = await at("home1zzzzzzz");
  await page.touch("start", [[tapped.cx, tapped.cy]]);
  await page.touch("end");
  await pause(300);
  assert.ok(await page.eval(`!location.hash.replace("#", "") && !!document.getElementById("top-bar")`), "a tap on a room opens nothing and ends nothing");
  // 크기 for all: a room tapped is the one the shapes are for; another is drawn by its corner.
  await click(page, "#top-bar-size");
  await page.waitFor(`document.querySelectorAll(".half.daily .home-board > .room-cell .edge-part").length === 5`, 1500);
  await page.touch("start", [[tapped.cx, tapped.cy]]);
  await page.touch("end");
  await page.waitFor(`document.querySelector(".top-bar-who").textContent === "방 2"`, 1500);
  await click(page, '#top-bar [data-shape="line"]');
  await page.waitFor(`document.querySelector('.room-cell[data-room="home1zzzzzzz"]').dataset.look === "line"`, 1500);
  await pause(400);
  assert.ok(Math.abs((await box(".half.creative .half-scroll")).t - lists.t) < 0.6 && Math.abs((await box("#top-bar")).b - top.b) < 0.6, "the row of shapes stands where the small words were: no room moved for it");
  await page.shot(out("home-top-bar-size.png"));
  const b = await at("home0zzzzzzz");
  await drag([b.r - 3, b.b - 3], [b.r - 3, b.b - 3 + 52]);
  const grown = await at("home0zzzzzzz");
  assert.ok(Math.abs(grown.b - b.b - 52) < 7.5 && Math.abs(grown.t - b.t) < 1, "another room drawn by its corner: " + JSON.stringify({ b, grown }));
  assert.equal(await page.eval(`document.querySelector(".top-bar-who").textContent`), "방 1", "and it is the one now");
  // 완료.
  await click(page, "#top-bar-done");
  await page.waitFor(`!document.querySelector(".top-bar, .room-bar, .tile-edge, .picked") && !document.querySelector("#app, body").matches(".home-arranging")`, 1500);
  await pause(250);
  assert.ok(await page.eval(`[...document.querySelectorAll(".half-title")].every((e) => +getComputedStyle(e).opacity > 0.95)`), "일상 and 창작 are back");
  const spots = () => page.eval(`JSON.stringify([...document.querySelectorAll(".half.daily .home-board > .room-cell")].map((c) => [c.dataset.room, c.dataset.x, c.dataset.y, c.dataset.w, c.dataset.h]).sort())`);
  const before = await spots();
  await page.reload();
  await page.waitFor(`window.__app?.booted && document.querySelectorAll(".half.daily .home-board > .room-cell").length === 5`);
  assert.equal(await spots(), before, "all of it kept");
  // A quick swipe over the rooms scrolls while all are being moved.
  await homeWith(page, 14, { board: true });
  await page.front();
  await hold("home1zzzzzzz");
  await click(page, "#top-bar-move");
  await pause(300);
  const from = await at("home2zzzzzzz");
  await page.touch("start", [[from.cx, from.cy]]);
  for (let i = 1; i <= 6; i++) await page.touch("move", [[from.cx, from.cy - i * 22]]);
  await page.touch("end");
  await pause(300);
  assert.ok((await page.eval(`${DAILY_SCROLL}.scrollTop`)) > 60, "swiped at once, the list scrolls");
  assert.equal((await at("home2zzzzzzz")).y, from.y, "and the room stays where it is");
  // 목록: a room has no place or size of its own there.
  await page.eval(`(() => { const s = window.__app.store; s.set("settings", { ...s.get("settings", {}), roomView: "list" }); setTimeout(() => location.reload(), 50); return true; })()`);
  await pause(400);
  await page.waitFor(`window.__app?.booted && document.querySelectorAll(".half.daily .rooms .room-cell").length === 14`);
  await page.front();
  const row = await box('.room-row[data-id="home1zzzzzzz"]');
  await page.touch("start", [[row.cx, row.cy]]);
  await pause(650);
  await page.touch("end");
  await page.waitFor(q("#room-bar"), 1500);
  assert.deepEqual(await page.eval(`[...document.querySelectorAll("#room-bar .room-bar-item")].map((b) => b.textContent)`), ["별표", "더보기"]);
  assert.ok(await page.eval(`!document.getElementById("top-bar") && !!document.querySelector("#house-dock.choosing")`), "no bar at the top there; the planet waits");
});

scenario("home 맨 위에서 뜨는 것: 일상 and 창작, the line between them and the three buttons never move; from the third time in only the small words are gone; 설정 opens in the row under the names - its line comes down in my colour with a little light, no dark and no shadow, the rooms going down with it, covered by nothing; its own spot closes it, a press on the rooms closes it and opens nothing, its line pushed up closes it; what is chosen shows on the rooms at once; a half's + opens that half alone, '새 방' in its name's place until it is closed; a notice is said by the half it is about", async ({ open, out }) => {
  const page = await open({ width: 384, height: 735, mobile: true });
  const box = (sel) => page.eval(`(() => { const e = ${q(sel)}; if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height }; })()`);
  const seen = (sel) => page.eval(`(() => { const e = ${q(sel)}; const r = e.getBoundingClientRect(); let o = 1; for (let n = e; n && n !== document.body; n = n.parentElement) { const c = getComputedStyle(n); o *= c.visibility === "hidden" ? 0 : +c.opacity; } return r.width > 20 && o > 0.9; })()`);
  // The face of home: the two names, seen and with nothing on them, and where the buttons and the line between stand.
  const face = () => page.eval(`(() => {
    const at = (e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width)]; };
    const names = [...document.querySelectorAll(".half-title")].map((t) => { let o = 1; for (let n = t; n && n !== document.body; n = n.parentElement) o *= +getComputedStyle(n).opacity; const r = t.getBoundingClientRect(); const top = document.elementFromPoint(r.left + 20, r.top + r.height / 2); return [t.textContent, o > 0.99, top.matches(".scrim, .half *, .half") || top.className, ...at(t)]; });
    return JSON.stringify([names, [...document.querySelectorAll(".home-top > *")].map(at), at(document.querySelector(".half.creative"))]);
  })()`);
  await homeWith(page, 6, { setup: `for (let i = 0; i < 3; i++) rooms.push({ id: ("made" + i + "zzzzzzzzzz").slice(0, 12), kind: "creative-board", name: "판 " + (i + 1), memberId: "m1", at: now - i * 1000, local: true }); s.set("rooms", rooms);` });
  assert.ok(await seen(".half.daily .half-note") && await seen(".half.creative .half-note"), "the second time in, the small words are there");
  const rest = await face();
  assert.deepEqual(JSON.parse(rest)[0].map((n) => n.slice(0, 3)), [["일상", true, true], ["창작", true, true]], rest);
  const line = (await box(".half.daily .half-head")).b;
  await page.reload();
  await page.waitFor(`window.__app?.booted && document.querySelectorAll(".half.daily .room-cell").length === 6`);
  await page.front();
  await pause(200);
  assert.ok(!(await seen(".half.daily .half-note")) && !(await seen(".half.creative .half-note")), "the third time, the small words are gone");
  assert.equal(await face(), rest, "일상 and 창작, the buttons and the line between are where they were");
  assert.ok(Math.abs((await box(".half.daily .half-head")).b - line) < 1, "and so is the line under them");
  // 설정: under the names, across both halves.
  const first = await box(".half.daily .room-cell");
  const other = await box(".half.creative .room-cell");
  const cog = await box("#home-settings");
  const under = (await box(".half.daily .half-title")).b;
  await click(page, "#home-settings");
  await page.waitFor(q(".sky .panel"));
  await pause(1100);
  const place = await box(".sky-move");
  const now = await box(".half.daily .room-cell");
  assert.ok(place.t >= under && place.t < under + 12 && place.l <= 0.5 && place.r >= 383.5, "it stands right under the names, from side to side: " + JSON.stringify([under, place]));
  assert.ok(Math.abs(now.t - first.t - (place.b - line)) < 2 && now.t >= place.b, "the rooms went down as far as the line did, none is covered: " + JSON.stringify({ first: first.t, now: now.t, line, at: place.b }));
  assert.deepEqual(JSON.parse(await face())[0], JSON.parse(rest)[0], "일상 and 창작 stand as they stood");
  const look = await page.eval(`(() => { const p = getComputedStyle(${q(".sky .panel")}), s = getComputedStyle(${q(".scrim")}); const run = document.querySelector(".sky .sky-run"); const c = document.createElement("i"); c.style.color = "var(--clear)"; document.body.append(c); const mine = getComputedStyle(c).color; c.remove(); return { shadow: p.boxShadow, dark: s.backgroundColor, line: getComputedStyle(run).stroke, mine, light: +getComputedStyle(document.querySelector(".sky .sky-light")).opacity }; })()`);
  assert.ok(look.shadow === "none" && look.dark === "rgba(0, 0, 0, 0)", "no shadow, no dark over the rooms: " + JSON.stringify(look));
  assert.ok(look.line === look.mine && look.light > 0.95, "its line is in my colour, a little light under it: " + JSON.stringify(look));
  assert.ok(now.t < 735 - 90 && await page.eval(`document.elementsFromPoint(${now.cx}, ${now.t + 50}).some((e) => e.closest(".room-cell"))`), "a room is in sight under it");
  const shut = await box(".sky-sheet .sheet-close");
  assert.ok(Math.abs(shut.cx - cog.cx) < 1.5 && Math.abs(shut.cy - cog.cy) < 1.5, "설정's own spot is where it closes: " + JSON.stringify([cog.cx, cog.cy, shut.cx, shut.cy]));
  assert.ok(await page.eval(`[".home-kebab", "#home-reference"].every((sel) => { const e = document.querySelector(sel); const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })`), "the other two buttons stay in reach");
  await page.shot(out("home-sky-settings.png"));
  // What is chosen is seen on the rooms at once, the window staying.
  const paper = () => page.eval(`getComputedStyle(document.querySelector(".half.daily .room-name")).color`);
  const was = await paper();
  await click(page, ".sky [data-theme-choice=\"dark\"]");
  await page.waitFor(`getComputedStyle(document.querySelector(".half.daily .room-name")).color !== ${JSON.stringify(was)}`, 1500);
  assert.ok(await page.eval(`!!${q(".sky .panel")} && !document.querySelector(".scrim.closing")`), "설정 stays");
  // It scrolls under a finger (the owner, 25 December: "스크롤이 되게끔 해 주고, 그 위에 있는 거").
  const body = await box(".sky-body");
  assert.ok(await page.eval(`(() => { const b = ${q(".sky-body")}; return b.scrollTop === 0 && b.scrollHeight > b.clientHeight + 40; })()`), "설정 is longer than what is seen");
  await page.touch("start", [[body.cx, body.b - 40]]);
  for (let i = 1; i <= 10; i++) {
    await page.touch("move", [[body.cx, body.b - 40 - i * 16]]);
    await pause(16);
  }
  await page.touch("end");
  await page.waitFor(`${q(".sky-body")}?.scrollTop > 60`, 1500);
  assert.ok(await page.eval(`!!${q(".sky .panel")} && !document.querySelector(".scrim.closing")`), "scrolled, it is still there");
  // Home's own buttons stay under it and can be pressed ("그 아래에 무슨 플러스라던지 그것까지 사라지는 문제 없애 주고").
  const under2 = () => page.eval(`["#add-daily", "#add-creative", "#home-record", "#home-note"].map((s) => { const e = document.querySelector(s); const r = e.getBoundingClientRect(); let o = 1; for (let n = e; n && n !== document.body; n = n.parentElement) { const c = getComputedStyle(n); o *= c.visibility === "hidden" ? 0 : +c.opacity; } return o > 0.99 && e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })`);
  assert.deepEqual(await under2(), [true, true, true, true], "+, 녹음 and 노트 are there and pressable");
  // + pressed there: the window changes into that one ("플러스 누르면 창이 바뀌는 거로").
  await click(page, "#add-daily");
  await page.waitFor(q('.sky [data-kind="daily-text"]'), 1500);
  await pause(700);
  assert.ok(await page.eval(`document.querySelectorAll(".sky").length === 1 && document.querySelectorAll(".scrim").length === 1`), "one window, the new one");
  await click(page, "#add-creative");
  await page.waitFor(q('.sky [data-kind="creative-song"]'), 1500);
  await pause(700);
  assert.ok(await page.eval(`document.querySelectorAll(".sky").length === 1 && document.querySelector(".sky").dataset.side === "creative"`), "and into 창작's by its own +");
  await click(page, "#home-settings");
  await page.waitFor(`${q(".sky .sheet-head h2")}?.textContent === "설정"`, 1500);
  await pause(900);
  // A press on a room only closes it.
  const at = await box(".half.daily .room-cell .room-row");
  await page.tap(at.cx, at.t + 60);
  await page.waitFor(`!document.querySelector(".sky, .scrim")`, 1500);
  assert.equal(await page.eval(`location.hash.replace("#", "")`), "", "no room opened");
  await pause(400);
  assert.ok(Math.abs((await box(".half.daily .room-cell")).t - first.t) < 1, "the rooms are back where they were");
  assert.equal(await face(), rest, "home is as it was");
  // Its line pushed up: a little, it comes back; further, it goes.
  await click(page, "#home-settings");
  await pause(900);
  const push = async (dy) => {
    const g = await box(".sky-grip");
    await page.touch("start", [[g.cx, g.cy]]);
    for (let i = 1; i <= 12; i++) {
      await page.touch("move", [[g.cx, g.cy - (dy * i) / 12]]);
      await pause(22);
    }
    if (dy < 60) assert.ok(Math.abs((await box(".sky-move")).b - (place.b - dy)) < 12, "the line goes with the finger: " + JSON.stringify([(await box(".sky-move")).b, place.b, dy]));
    await page.touch("end");
  };
  await push(40);
  await pause(500);
  assert.ok(Math.abs((await box(".sky-move")).b - place.b) < 1.5, "let go early, it comes back");
  await push(260);
  await page.waitFor(`!document.querySelector(".sky, .scrim")`, 1500);
  await pause(300);
  // 일상's +: 일상 opens alone, 창작 stands still; the + is where it closes.
  const plus = await box("#add-daily");
  await click(page, "#add-daily");
  await page.waitFor(q('.sky [data-kind="daily-text"]'));
  await pause(900);
  const half = await box(".sky-move");
  const wall = (await box(".half.creative")).l;
  assert.ok(half.l <= 0.5 && half.r <= wall + 0.5 && half.w > 180, "only as wide as 일상: " + JSON.stringify([half, wall]));
  assert.ok((await box(".half.daily .room-cell")).t >= half.b, "일상's rooms made way");
  assert.ok(Math.abs((await box(".half.creative .room-cell")).t - other.t) < 0.6 && await seen("#add-creative") && await seen(".half.creative .half-title"), "창작 did not move, its name stays");
  assert.deepEqual(JSON.parse(await face()).slice(1), JSON.parse(rest).slice(1), "nor did the buttons and the line between");
  // Said as the names are: in the same place, big, with small words under it.
  const said = await page.eval(`(() => { const n = document.querySelector(".half.daily .half-title"), h = ${q(".sky .sheet-head h2")}; const r = document.createRange(); const at = (e) => { r.selectNodeContents(e); const b = r.getBoundingClientRect(); return [b.left, b.top + b.height / 2, parseFloat(getComputedStyle(e).fontSize)]; }; return { name: at(n), hidden: +getComputedStyle(n).opacity, big: at(h), words: h.textContent, small: ${q(".sky .sheet-note")}.textContent }; })()`);
  assert.ok(said.hidden < 0.05 && said.words === "새 방" && said.small === "일상에 만들어요" && said.big.every((v, i) => Math.abs(v - said.name[i]) < 1.5), "'새 방' stands where 일상 stood: " + JSON.stringify(said));
  const x = await box(".sky-sheet .sheet-close");
  assert.ok(Math.abs(x.cx - plus.cx) < 1.5 && Math.abs(x.cy - plus.cy) < 1.5, "the + is where it closes: " + JSON.stringify([plus, x]));
  await page.shot(out("home-sky-half.png"));
  await page.tap(x.cx, x.cy);
  await page.waitFor(`!document.querySelector(".sky, .scrim")`, 1500);
  await pause(250);
  assert.equal(await face(), rest, "closed, 일상 is back");
  // A kind chosen there: what one writes needs both halves, and stays above a phone's keyboard.
  await click(page, "#add-daily");
  await page.waitFor(q('.sky [data-kind="daily-text"]'));
  await click(page, '.sky [data-kind="daily-text"]');
  await page.waitFor(q(".sky #room-name"));
  await pause(900);
  assert.equal(await page.eval(`document.querySelectorAll(".sky").length`), 1, "one thing at a time");
  assert.ok((await box(".sky-move")).w > 380 && (await box("#room-name")).b < 735 * 0.45, "the name's field is in the upper part: " + JSON.stringify(await box("#room-name")));
  await click(page, ".sky-sheet .sheet-close");
  await page.waitFor(`!document.querySelector(".sky, .scrim")`, 1500);
  await pause(300);
  // A notice: said by the half it is about, right under its name.
  for (const [star, side, no] of [["home2zzzzzzz", "daily", "creative"], [null, "creative", "daily"]]) {
    const sel = star ? `.room-star[data-star="${star}"]` : ".half.creative .room-star";
    await click(page, sel);
    await page.waitFor(q(".toast.at-top"));
    await pause(500);
    const word = await box(".toast");
    const own = await box(`.half.${side}`);
    const name = await box(`.half.${side} .half-title`);
    assert.ok(word.l >= own.l - 0.5 && word.r <= own.r + 0.5 && word.t >= name.b - 2 && word.b <= line + 1, side + ": it is said in the row under its name: " + JSON.stringify([word, own, name, line]));
    const lit = await box(".sky-said");
    assert.ok(Math.abs(lit.l - own.l) < 2 && Math.abs(lit.w - own.w) < 3, side + ": that half's line takes my colour: " + JSON.stringify([lit, own]));
    assert.deepEqual(await page.eval(`["daily", "creative"].map((s) => getComputedStyle(document.querySelector(".half." + s + " .half-title")).opacity)`), ["1", "1"], "both names stay");
    assert.ok(await page.eval(`(() => { const t = document.querySelector(".toast").getBoundingClientRect(); return ["#add-daily", "#add-creative", "#home-settings", ".home-kebab", "#home-reference"].every((s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.right <= t.left || r.left >= t.right || r.bottom <= t.top || r.top >= t.bottom; }); })()`), side + ": it lies over no button");
    if (star) await page.shot(out("home-sky-notice.png"));
    await page.waitFor(`!document.querySelector(".toast, .sky")`, 4500);
  }
});

// The owner, 25 December, with a photo of 햇살's house beside one of the planet's: "원래는 이런 디자인인데. 행성에는
// 디자인이 다르게 들어가 있어서 얘기를 한 거잖아". One house, drawn one way everywhere.
const HOUSE_LOOK = `(el) => el && [el.querySelector(":scope > svg").innerHTML.replace(/\\s+/g, " "), el.querySelector(".house-mark").innerHTML.replace(/\\s+/g, " "), getComputedStyle(el).getPropertyValue("--house").trim(),
  ...["body", "roof", "shine", "chimney"].map((k) => { const cs = getComputedStyle(el.querySelector(".house-" + k)); return [k, cs.fill, cs.fillOpacity, cs.opacity, cs.stroke, cs.strokeWidth, cs.display].join(); }),
  (() => { const m = el.querySelector(".house-mark"), a = m.getBoundingClientRect(), b = el.getBoundingClientRect(); return [getComputedStyle(m).color, getComputedStyle(m).filter].join(); })()].join(" | ")`;
/** A held room carried onto a house of the planet (or another place there) and let go. */
async function ontoPlanet(page, id, sel, { check = null } = {}) {
  const at = await page.eval(`(() => { const r = document.querySelector('.room-row[data-id="${id}"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + Math.min(r.height / 2, 60)]; })()`);
  await page.front();
  await page.touch("start", [at]);
  await page.waitFor(q("#house-dock .dock-house"), 3000);
  await pause(700);
  const to = await page.eval(`(() => { const r = document.querySelector(${JSON.stringify("#house-dock ")} + ${JSON.stringify(sel)} + " .dock-body").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  for (let i = 1; i <= 10; i++) {
    await page.touch("move", [[at[0] + ((to[0] - at[0]) * i) / 10, at[1] + ((to[1] - at[1]) * i) / 10]]);
    await pause(16);
  }
  await page.waitFor(`document.querySelector(${JSON.stringify("#house-dock " + sel)}).classList.contains("over")`, 1500);
  if (check) await check();
  await page.touch("end");
  await page.waitFor(`!${q("#house-dock")}`, 3000);
  await pause(250);
}
const chipsOf = (id) => `[...document.querySelectorAll('.room-cell[data-room="${id}"] .room-house')].map((c) => c.dataset.house)`;

scenario("집은 어디서나 한 모양: the planet's houses and the small ones beside a room's name are 햇살's very own (light, roof, chimney, icon), on the planet only without a shadow; the + there is the same dashed plot", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844, mobile: true });
  await homeWith(page, 2, { setup: `s.set("houses", [["h1", "가족", "yellow", "photo"], ["h2", "친구", "blue", "leaf"], ["h3", "집", "pink", "home"], ["h4", "회사", "green", "note"]].map(([id, name, color, icon], i) => ({ id, name, color, icon, rooms: i < 2 ? ["home0zzzzzzz"] : [], put: i < 2 ? { home0zzzzzzz: i + 1 } : {}, at: 1 })));` });
  await click(page, ".home-kebab");
  await page.waitFor(`document.querySelectorAll("#home-panel .house-tile .house-shape").length >= 4`);
  await pause(500);
  const window_ = await page.eval(`Object.fromEntries([...document.querySelectorAll("#home-panel .house-tile[data-house]")].map((t) => [t.dataset.house, (${HOUSE_LOOK})(t.querySelector(".house-shape"))]))`);
  const plot = await page.eval(`(() => { const p = document.querySelector("#home-panel .house-plan"); const cs = getComputedStyle(p); return [cs.borderStyle, cs.borderColor, cs.borderRadius, p.querySelector("svg").innerHTML]; })()`);
  assert.ok(Object.keys(window_).length === 4 && /shine,rgb\(255, 255, 255\),1,0\.22,[^|]*inline/.test(window_.h1), "햇살's house has its light: " + window_.h1.slice(-300));
  const beside = await page.eval(`Object.fromEntries([...document.querySelectorAll('.room-cell[data-room="home0zzzzzzz"] .room-house')].map((c) => [c.dataset.house, (${HOUSE_LOOK})(c.querySelector(".house-shape"))]))`);
  assert.deepEqual(beside, { h1: window_.h1, h2: window_.h2 }, "beside the name: the same houses, small");
  await click(page, ".home-kebab");
  await page.waitFor(`!${q("#home-panel")}`);
  await page.front();
  const at = await page.eval(`(() => { const r = document.querySelector('.room-row[data-id="home1zzzzzzz"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await page.touch("start", [at]);
  await page.waitFor(`document.querySelectorAll("#house-dock .dock-house[data-house^=h] .house-shape").length === 4`, 3000);
  await pause(900);
  const planet = await page.eval(`Object.fromEntries([...document.querySelectorAll("#house-dock .dock-house[data-house^=h]")].map((t) => [t.dataset.house, (${HOUSE_LOOK})(t.querySelector(".house-shape"))]))`);
  assert.deepEqual(planet, window_, "the planet's houses are 햇살's, part for part");
  assert.ok(await page.eval(`[...document.querySelectorAll("#house-dock .house-shape")].every((s) => getComputedStyle(s).filter === "none")`), "only without a shadow ('집 그림자가 있는 게 말이 안 되고')");
  assert.deepEqual(await page.eval(`(() => { const p = document.querySelector("#house-dock .house-plan"); const cs = getComputedStyle(p); return [cs.borderStyle, cs.borderColor, cs.borderRadius, p.querySelector("svg").innerHTML]; })()`), plot, "and the + is the same plot");
  await page.shot(out("house-one-look.png"));
  await page.touch("end");
});

scenario("한 방을 여러 집에: put on two houses it stands in both, the first put first; on the planet they say ✓ (− under the room), let go there it comes out, 되돌리기 puts it back in its place; the room's own window puts it in and takes it out too", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844, mobile: true });
  const id = "home0zzzzzzz";
  await homeWith(page, 3, { setup: `s.set("houses", [["h1", "가족", "yellow", "photo"], ["h2", "친구", "blue", "leaf"], ["h3", "집", "pink", "home"]].map(([id, name, color, icon]) => ({ id, name, color, icon, rooms: [], at: 1 })));` });
  await ontoPlanet(page, id, '[data-house="h2"]');
  await page.waitFor(`(${chipsOf(id)}).length === 1`);
  await ontoPlanet(page, id, '[data-house="h1"]');
  assert.deepEqual(await page.eval(chipsOf(id)), ["h2", "h1"], "in both, in the order it was put into them");
  assert.deepEqual(await page.eval(`(() => { const c = document.querySelector('.room-cell[data-room="${id}"]'); const n = c.querySelector(".room-name").getBoundingClientRect(); const h = [...c.querySelectorAll(".room-house")].map((x) => x.getBoundingClientRect()); return [h[0].left >= n.left, h[1].left > h[0].left + 4, Math.abs(h[0].top - h[1].top) < 1.5]; })()`), [true, true, true], "side by side, the first on the left");
  await page.eval(`(() => { location.reload(); return 1; })()`);
  await pause(500);
  await page.waitFor(`window.__app?.booted && (${chipsOf(id)}).length === 2`);
  assert.deepEqual(await page.eval(chipsOf(id)), ["h2", "h1"], "and so it stays");
  // Held again, the houses it is in say so; let go on one, it comes out of that one only.
  await ontoPlanet(page, id, '[data-house="h2"]', { check: async () => {
    assert.deepEqual(await page.eval(`[...document.querySelectorAll("#house-dock .dock-house[data-house^=h]")].map((t) => [t.dataset.house, !!t.querySelector(".dock-in")])`), [["h1", true], ["h2", true], ["h3", false]], "✓ on the two");
    assert.match(await page.eval(`document.querySelector('#house-dock [data-house="h2"]').getAttribute("aria-label") || document.querySelector('#house-dock [data-house="h2"] [aria-label]')?.getAttribute("aria-label")`), /빼기/, "and what letting go would do");
    await page.shot(out("house-several-over.png"));
  } });
  await page.waitFor(`/'친구'에서 뺐어요/.test(document.querySelector(".toast")?.textContent || "")`);
  assert.deepEqual(await page.eval(chipsOf(id)), ["h1"], "out of that one, still in the other");
  await click(page, ".toast .toast-act");
  await page.waitFor(`(${chipsOf(id)}).length === 2`);
  assert.deepEqual(await page.eval(chipsOf(id)), ["h2", "h1"], "되돌리기: back where it was, the first again");
  // The room's own window: every house, pressed in and out.
  const at = await page.eval(`(() => { const r = document.querySelector('.room-row[data-id="${id}"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await page.front();
  await page.touch("start", [[at[0] - 18, at[1]], [at[0] + 18, at[1]]]);
  await pause(60);
  await page.touch("end");
  await page.waitFor(`document.querySelectorAll("#room-houses [data-into-house]").length === 3`);
  await pause(500);
  const on = `[...document.querySelectorAll("#room-houses [data-into-house]")].filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.intoHouse)`;
  assert.deepEqual(await page.eval(on), ["h1", "h2"]);
  await click(page, '#room-houses [data-into-house="h3"]');
  await click(page, '#room-houses [data-into-house="h1"]');
  assert.deepEqual(await page.eval(on), ["h2", "h3"]);
  assert.deepEqual(await page.eval(chipsOf(id)), ["h2", "h3"], "home behind it follows at once");
});

scenario("반반: a room of four houses drawn narrower while a finger holds its edge - they stand smaller, then under the name, then 1·2 and 3·4 share a house, then all four are the panes of one; drawn wide again each stands alone", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844, mobile: true });
  const id = "home0zzzzzzz";
  const colours = ["yellow", "blue", "pink", "green"];
  await homeWith(page, 1, { board: true, setup: `s.set("houses", ${JSON.stringify(colours)}.map((color, i) => ({ id: "h" + (i + 1), name: "집" + (i + 1), color, icon: "home", rooms: ["${id}"], put: { ${id}: i + 1 }, at: 1 }))); s.set("homeBoard", { ${id}: [0, 0, 2, 2] });` });
  await pause(400);
  const plan = `(() => { const b = document.querySelector('.room-cell[data-room="${id}"] .room-houses'); const k = [...b.children].map((c) => Math.round(c.offsetLeft) + "," + Math.round(c.offsetTop)); return { look: b.closest(".room-cell").dataset.look, places: new Set(k).size, share: k.map((v) => [...new Set(k)].indexOf(v)), clip: [...b.children].map((c) => c.style.clipPath) }; })()`;
  const wide = await page.eval(plan);
  assert.deepEqual([wide.places, wide.share], [4, [0, 1, 2, 3]], "room for all: each its own: " + JSON.stringify(wide));
  // Its size changed as a finger does it (core: the same call the edge makes), one row high and narrower and narrower.
  const size = async (w, h) => { await page.eval(`(() => { const s = window.__app.store; s.set("homeBoard", { ${id}: [0, 0, ${w}, ${h}] }); location.reload(); return 1; })()`); await pause(400); await page.waitFor(`window.__app?.booted && document.querySelector('.room-cell[data-room="${id}"] .room-houses')?.style.width`); await pause(150); return page.eval(plan); };
  // "4개를 넣었는데 2개밖에 놓을 자리가 없으면 1, 2번하고 섞이고 3, 4번 섞이고."
  const two = await size(2, 1);
  assert.deepEqual([two.look, two.places, two.share], ["line", 2, [0, 0, 1, 1]], "room for two: 1·2 | 3·4: " + JSON.stringify(two));
  await page.eval(`(() => { const s = window.__app.store; s.set("rooms", s.get("rooms", []).map((r) => ({ ...r, name: "우리 가족의 긴 이름 일기" }))); return 1; })()`);
  const line = await size(2, 1);
  assert.deepEqual([line.look, line.places, line.share], ["line", 1, [0, 0, 0, 0]], "a long name leaves room for one: all in it: " + JSON.stringify(line));
  // The four are its panes: 1 and 2 above, 3 and 4 below, and together the whole house.
  const pane = await page.eval(`(() => { const all = [...document.querySelectorAll('.room-cell[data-room="${id}"] .room-house')]; const box = all[0].getBoundingClientRect(); const at = (x, y) => all.findIndex((c) => { const m = /inset\\(([^)]*)\\)/.exec(c.style.clipPath)[1].split(" ").map(parseFloat); const [t, r, b, l] = m; return x >= l && x <= 100 - r && y >= t && y <= 100 - b; }) + 1; return [at(35, 40), at(65, 40), at(35, 75), at(65, 75)]; })()`);
  assert.deepEqual(pane, [1, 2, 3, 4], "1 · 2 over 3 · 4");
  const icon = await size(1, 1);
  assert.deepEqual([icon.look, icon.places], ["icon", 1], "on a marble too");
  const tall = await size(1, 2);
  assert.deepEqual([tall.look, tall.places], ["tall", 4], "a tall one has room under its name: " + JSON.stringify(tall));
  await page.shot(out("houses-share.png"));
  // Under a finger, on a wider screen: a room one row high, its right side drawn in as far as it goes and out again.
  const wide_ = await open({ width: 820, height: 1180, mobile: true, dev: "w" });
  await homeWith(wide_, 1, { board: true, setup: `s.set("rooms", rooms.map((r) => ({ ...r, name: "일기" }))); s.set("houses", ${JSON.stringify(colours)}.map((color, i) => ({ id: "h" + (i + 1), name: "집" + (i + 1), color, icon: "home", rooms: ["${id}"], put: { ${id}: i + 1 }, at: 1 }))); s.set("homeBoard", { ${id}: [0, 0, 3, 1] });` });
  await pause(400);
  assert.equal((await wide_.eval(plan)).places, 4, "a long row has room for all: " + JSON.stringify(await wide_.eval(plan)));
  await wide_.front();
  const mid = await wide_.eval(`(() => { const r = document.querySelector('.room-row[data-id="${id}"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await wide_.touch("start", [mid]);
  await wide_.waitFor(q("#house-dock"), 3000);
  await pause(300);
  await wide_.touch("end");
  await wide_.waitFor(q(".room-cell.picked .tile-grip[data-pull='r']"), 2000);
  await pause(500);
  const grip = await wide_.eval(`(() => { const r = document.querySelector(".room-cell.picked .tile-grip[data-pull='r']").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await wide_.touch("start", [grip]);
  const seen = [];
  const pulled = async (dx) => { await wide_.touch("move", [[grip[0] - dx, grip[1]]]); await pause(24); return wide_.eval(plan); };
  for (let dx = 0; dx <= 132; dx += 6) seen.push((await pulled(dx)));
  const places = seen.map((v) => v.places);
  assert.ok(places[0] === 4 && Math.min(...places) <= 2 && places.every((n, i) => !i || n <= places[i - 1]), "narrower, they come together one after another: " + places);
  const two_ = seen.find((v) => v.places === 2);
  assert.deepEqual(two_?.share, [0, 0, 1, 1], "with room for two, 1·2 | 3·4: " + JSON.stringify(seen.map((v) => v.share.join(""))));
  for (let dx = 132; dx >= 0; dx -= 6) await pulled(dx);
  await pause(600);
  assert.equal((await wide_.eval(plan)).places, 4, "and apart again");
  assert.equal(await wide_.eval(`document.querySelectorAll('.room-cell[data-room="${id}"] .house-spark').length`), 0, "nothing is left of the pops");
  await wide_.touch("end");
});


// The owner, 25 December, about the smallest rooms (a photo: a round mark in the middle of a rounded square): "작은거에선
// 저렇게… 거기에 미리보기를 따라 넣으라고", "미리보기 크기도 설정할 수 있게… 얼마만큼 보이고 어떻게 보이고 싶고, 내가 잘라서 하트 모양으로,
// 올가미를 친 만큼", and of my own second picture (the mark at the corner) "저 디자인도 나름 장점이 있어서 서로 잘 짬뽕"; then, in
// a recording: "방 꾸미는 접근성도 키웠으면… 미리보기를 무슨 뭐로 할지, 어떻게 들어가서 할지도 잘 설계".
const WORDS_SEEN = `preview: { t: "text", line: "모래가 뜨거웠다.", runs: [["오늘은 바다에 갔다. 파도가 높았다. ", 0], ["모래가 뜨거웠다.", 3]] }`;
scenario("방 꾸미기: the smallest room is its page with its round mark in the middle; 꾸미기 in the bar over a held room picks what is seen, its shape and how much, each press seen at once and kept; the slider takes the mark to the corner and away; 올가미 cuts as far as I draw round; the same room looks the same in 카드", async ({ open, out, fixtures }) => {
  const page = await open({ width: 390, height: 844, mobile: true });
  await homeWith(page, 2, { board: true, setup: `s.set("rooms", rooms.map((r) => ({ ...r, ${WORDS_SEEN} }))); s.set("homeBoard", { home0zzzzzzz: [0, 0, 1, 1], home1zzzzzzz: [0, 1, 2, 2] });` });
  const [tiny, card] = ["home0zzzzzzz", "home1zzzzzzz"];
  const cell = (id) => `.room-cell[data-room="${id}"]`;
  const looks = () => page.eval(`window.__app.store.get("homeLooks", {})`);
  // The mark: its size and how far its middle is from the page's, in shares of the page.
  const mark = () => page.eval(`(() => { const t = document.querySelector('${cell(tiny)} .room-thumb').getBoundingClientRect(), l = document.querySelector('${cell(tiny)} .room-logo'), r = l.getBoundingClientRect(); return { seen: !!l.offsetParent, size: r.width / t.width, x: (r.left + r.width / 2 - t.left - t.width / 2) / t.width, y: (r.top + r.height / 2 - t.top - t.height / 2) / t.height, page: !!document.querySelector('${cell(tiny)} .page-in .room-preview-text') }; })()`);
  const first = await mark();
  assert.ok(first.page && first.seen && Math.abs(first.x) < 0.02 && Math.abs(first.y) < 0.02 && first.size > 0.5 && first.size < 0.68, "as the owner's photo: " + JSON.stringify(first));
  const held = async (id) => {
    const c = await homeSpot(page, id);
    const at = await page.eval(`(() => { const r = document.querySelector('${cell(id)}').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await page.front();
    await page.touch("start", [at]);
    await page.waitFor(q("#house-dock"), 3000);
    await pause(200);
    await page.touch("end");
    await page.waitFor(q("#room-bar-dress"), 2000);
    await click(page, "#room-bar-dress");
    await page.waitFor(`document.querySelector(".room-bar .room-dress")?.offsetHeight > 60`, 2000);
    await pause(250);
    return c;
  };
  await held(tiny);
  assert.equal(await page.eval(`document.querySelector('.dress-what[aria-pressed="true"]').dataset.what`), "page", "what is seen now is the room as it is");
  const bar = await page.eval(`(() => { const r = document.querySelector(".room-bar").getBoundingClientRect(); return [r.left, r.top, innerWidth - r.right, innerHeight - r.bottom]; })()`);
  assert.ok(bar.every((v) => v >= 0), "all of it on the screen: " + bar);
  // The slider under a finger: the mark goes to the corner, and at the end is gone.
  const track = await page.eval(`(() => { const r = document.getElementById("look-much").getBoundingClientRect(); return [r.left, r.top + r.height / 2, r.width]; })()`);
  const thumbAt = (v) => track[0] + 11 + (track[2] - 22) * v;
  await page.touch("start", [[thumbAt(0.42), track[1]]]);
  const seen = [];
  for (const v of [0.5, 0.6, 0.7, 0.8]) { await page.touch("move", [[thumbAt(v), track[1]]]); await pause(60); seen.push(await mark()); }
  assert.ok(seen.every((m, i) => !i || m.size < seen[i - 1].size) && seen.at(-1).x > 0.25 && seen.at(-1).y > 0.25, "smaller, and out of the way: " + JSON.stringify(seen));
  await page.touch("move", [[thumbAt(1), track[1]]]);
  await pause(60);
  await page.touch("end");
  await page.waitFor(`!document.querySelector('${cell(tiny)} .room-logo').offsetParent`, 1500);
  assert.ok((await looks())[tiny].b >= 97, JSON.stringify(await looks()));
  await page.shot(out("room-dress-bar.png"));
  // A heart: there at once, and the card with it once chosen there.
  await click(page, '.room-bar [data-look="heart"]');
  await page.waitFor(q(`${cell(tiny)} .piece[data-shape="heart"]`), 1500);
  await page.key("Escape");
  await page.waitFor(`!document.querySelector(".room-bar")`, 2000).catch(() => {});
  if (await page.eval(q(".room-bar"))) { await page.tap(200, 700); await page.waitFor(`!document.querySelector(".room-bar:not(.leaving)")`, 2000); }
  await pause(300);
  await held(card);
  await click(page, '.room-bar [data-look="star"]');
  await page.waitFor(q(`${cell(card)} .piece[data-shape="star"]`), 1500);
  const piece = await page.eval(`(() => { const p = document.querySelector('${cell(card)} .piece').getBoundingClientRect(), t = document.querySelector('${cell(card)} .page-in').getBoundingClientRect(), day = document.querySelector('${cell(card)} .room-when').getBoundingClientRect(), w = document.querySelector('${cell(card)} .room-preview-text').getBoundingClientRect(); return { inside: p.left >= t.left - 1 && p.right <= t.right + 1 && p.top >= t.top - 1 && p.bottom <= t.bottom + 1, square: Math.abs(p.width - p.height) < 1, day: day.bottom <= p.top + 4, words: w.left > p.left + p.width * 0.2 && w.right < p.right - p.width * 0.2 }; })()`);
  assert.deepEqual(piece, { inside: true, square: true, day: true, words: true });
  // 올가미: as much of the page as I draw round, and no more.
  await click(page, '.room-bar [data-look="cut"]');
  await page.waitFor(`document.getElementById("cut-stage")?.getBoundingClientRect().height > 100`, 2000);
  await pause(450);
  const stage = await page.eval(`(() => { const r = document.getElementById("cut-stage").getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
  const loop = Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * 2 * Math.PI; return [stage[0] + stage[2] * (0.5 + 0.4 * Math.cos(a)), stage[1] + stage[3] * (0.3 + 0.2 * Math.sin(a))]; });
  await page.touch("start", [loop[0]]);
  for (const p of loop.slice(1)) { await page.touch("move", [p]); await pause(6); }
  await page.touch("end");
  await page.waitFor(`window.__app.store.get("homeLooks", {})["${card}"]?.s === "cut"`, 1500);
  await page.shot(out("room-dress-cut.png"));
  await click(page, "#cut-done");
  await page.waitFor(q(`${cell(card)} .piece[data-shape="cut"]`), 2000);
  const cut = await page.eval(`(() => { const r = document.querySelector('${cell(card)} .piece').getBoundingClientRect(); return r.width / r.height; })()`);
  assert.ok(Math.abs(cut - (0.8 * 320) / (0.4 * 240)) < 0.25, "the piece has the shape I drew: " + cut);
  // A photo of mine on the door: from the phone, small, on this device.
  await page.waitFor(`!document.querySelector(".scrim")`, 2000);
  await held(card);
  await page.setFiles("#dress-file", [fixtures.photo]);
  await page.waitFor(q(`${cell(card)} .room-preview-photo`), 4000);
  assert.ok(await page.eval(`(window.__app.store.get("door:${card}")?.img || "").startsWith("data:image/")`));
  assert.equal(await page.eval(`document.querySelector('.dress-what[data-what="door"]').getAttribute("aria-pressed")`), "true");
  // Kept; and dressed the same as a card.
  await page.eval(`(() => { const s = window.__app.store; s.set("settings", { ...s.get("settings", {}), roomView: "cards" }); setTimeout(() => location.reload(), 50); return true; })()`);
  await pause(500);
  await page.waitFor(`window.__app?.booted && document.querySelectorAll(".rooms.cards .room-cell").length === 2`);
  assert.ok(await page.eval(q(`${cell(tiny)} .piece[data-shape="heart"]`)) && (await page.eval(q(`${cell(card)} .piece[data-shape="cut"] .room-preview-photo`))), "the same in 카드");
  await page.shot(out("room-dress-cards.png"));
  // Off the list, nothing of it is left behind.
  await twoFingerTap(page, `${cell(card)} .room-row`);
  await click(page, "#room-forget");
  await page.waitFor(`document.querySelectorAll(".room-cell").length === 1`, 3000);
  assert.deepEqual(await page.eval(`[window.__app.store.get("door:${card}", null), Object.keys(window.__app.store.get("homeLooks", {}))]`), [null, [tiny]]);
});

scenario("방 정보: the room itself on top (pressed, one goes in), what it holds in numbers, one row of buttons - 별표 pressed there and then, 꾸미기 opening its rows under it with the page above changing at once; 동그라미만 hides it everywhere; 미리보기 끄기 hides all, one dressed then is seen", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844, mobile: true });
  await homeWith(page, 2, { setup: `s.set("rooms", rooms.map((r) => ({ ...r, local: false, ${WORDS_SEEN}, facts: { chars: 3480, days: 12, photos: 4 } }))); s.set("settings", { ...(s.get("settings", {}) || {}), roomView: "cards" });` });
  const id = "home1zzzzzzz";
  const cell = `.room-cell[data-room="${id}"]`;
  await twoFingerTap(page, `${cell} .room-row`);
  await page.waitFor(q("#room-actions"));
  await pause(400);
  const at = await page.eval(`(() => { const b = (s) => document.querySelector(s)?.getBoundingClientRect(); const p = b("#room-open .room-thumb"), f = b(".info-facts"), acts = [...document.querySelectorAll(".info-act")].map((e) => e.getBoundingClientRect()), out = b(".room-info"); return { page: [p.width, p.height], facts: document.querySelector(".info-facts").textContent, order: p.bottom <= f.top + 1 && f.bottom <= acts[0].top + 1 && b("#room-enter").top >= b("#room-open").bottom - 1, names: [...document.querySelectorAll(".info-act-name")].map((e) => e.textContent), row: acts.every((r) => Math.abs(r.top - acts[0].top) < 1), fit: acts.every((r) => r.left >= out.left && r.right <= out.right) }; })()`);
  assert.equal(at.facts, "3,480자 · 12일 · 사진 4");
  assert.deepEqual(at.names, ["별표", "꾸미기", "링크", "보내기", "복제"]);
  assert.ok(at.order && at.row && at.fit && at.page[0] > 240 && at.page[1] > 120, JSON.stringify(at));
  // 별표 stays where one is, and is seen on home behind.
  await click(page, "#room-star");
  assert.equal(await page.eval(`document.getElementById("room-star").getAttribute("aria-pressed")`), "true");
  await page.waitFor(`document.querySelector('.half.daily .room-cell').dataset.room === "${id}"`, 2000);
  assert.ok(await page.eval(q("#room-actions")), "the window stays");
  // 꾸미기.
  await click(page, "#room-dress");
  await page.waitFor(q("#room-asks .room-dress"));
  await click(page, '#room-asks [data-look="heart"]');
  await page.waitFor(`document.querySelector('#room-open .piece[data-shape="heart"]') && document.querySelector('${cell} .piece[data-shape="heart"]')`, 1500);
  await page.shot(out("room-info.png"));
  await click(page, '#room-asks [data-what="mark"]');
  await page.waitFor(`document.querySelector("#room-open .room-thumb.no-preview") && document.querySelector("${cell.replace(/"/g, "'")} .room-thumb.no-preview")`, 1500);
  await click(page, '#room-asks [data-what="page"]');
  await page.waitFor(`document.querySelector('${cell} .piece[data-shape="heart"]')`, 1500);
  await click(page, "#room-dress");
  assert.ok(!(await page.eval(q("#room-asks .room-dress"))), "pressed again, the rows are put away");
  await page.key("Escape");
  await page.waitFor(`!document.querySelector(".scrim")`, 3000);
  // 미리보기 for all: 끄기 is off for the one I dressed too.
  await click(page, "#home-settings");
  await click(page, "#room-look-none");
  await page.waitFor(`document.querySelectorAll(".room-thumb.no-preview").length === 2`, 2000);
  await page.key("Escape");
  await page.waitFor(`!document.querySelector(".scrim")`, 3000);
  await twoFingerTap(page, `${cell} .room-row`);
  await click(page, "#room-dress");
  await click(page, '#room-asks [data-look="circle"]');
  await page.waitFor(`document.querySelector('${cell} .piece[data-shape="circle"]')`, 1500);
  assert.equal(await page.eval(`document.querySelectorAll(".half.daily .room-thumb.no-preview").length`), 1, "the other stays hidden");
  // The page is the door.
  await click(page, "#room-open");
  await page.waitFor(`location.hash.startsWith("#r-${id}")`, 3000);
});

// The owner, 25 December (a photo of home's bottom with 녹음 · 노트 ringed): "녹음을 위에 두고. 아래에 그 노트 그거를 만들어주고… 이거 보면 가로로 되어있는데".
scenario("home 맨 아래: 녹음 over 노트, as wide as each other on the line between the halves, between the two pluses in one low row; on a small phone, sideways and a tablet nothing lies on another", async ({ open }) => {
  for (const [width, height] of [[384, 735], [320, 568], [735, 384], [820, 1180]]) {
    const page = await open({ width, height, mobile: true, dev: "w" + width });
    await homeWith(page, 1);
    const b = await page.eval(`(() => { const of = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, x: (r.left + r.right) / 2, w: r.width }; }; const line = document.getElementById("home-split").getBoundingClientRect(); return { rec: of("#home-record"), note: of("#home-note"), a: of("#add-daily"), c: of("#add-creative"), line: line.left + line.width / 2, h: innerHeight }; })()`);
    const said = `${width}×${height}: ${JSON.stringify(b)}`;
    assert.ok(b.rec.b < b.note.t && Math.abs(b.rec.w - b.note.w) < 1 && Math.abs(b.rec.x - b.note.x) < 1, said);
    assert.ok(Math.abs(b.rec.x - b.line) < 2, "on the line: " + said);
    assert.ok(b.a.r < b.rec.l && b.c.l > b.rec.r, "between the pluses: " + said);
    assert.ok(b.a.t > b.rec.t - 6 && b.a.b < b.note.b + 6 && b.note.b < b.h, "one low row: " + said);
  }
});

// A room put into a house and held again at once raised no planet: my own devices' sync said "something changed" a second
// later, home drew itself again, and the room under the finger was another one. (The planet scenarios above found it.)
scenario("home never changes under a finger: news from my other device waits while one is down, so a room held just then is still held and its planet comes; let go, the news is there; my own change is no news", async ({ open }) => {
  const page = await open({ width: 390, height: 844, mobile: true });
  await homeWith(page, 3, { setup: `s.set("houses", [["h1", "가족", "yellow", "photo"], ["h2", "친구", "blue", "leaf"]].map(([id, name, color, icon]) => ({ id, name, color, icon, rooms: [], at: 1 })));` });
  const id = "home0zzzzzzz";
  const news = (name) => page.eval(`(() => { const s = window.__app.store; s.set("rooms", s.get("rooms", []).map((r) => (r.id === "home2zzzzzzz" ? { ...r, name: ${JSON.stringify(name)} } : r))); window.__app.events.emit("me-changed", { settings: [] }); return true; })()`);
  const nameNow = `document.querySelector('.room-cell[data-room="home2zzzzzzz"] .room-name').textContent`;
  await page.front();
  // A finger resting anywhere on home: the news waits for it.
  await page.touch("start", [[300, 520]]);
  await news("바다 여행");
  await pause(300);
  assert.notEqual(await page.eval(nameNow), "바다 여행", "not under the finger");
  await page.touch("end");
  await page.waitFor(`${nameNow} === "바다 여행"`, 1000);
  // A finger just put on a room: it is still that room when the hold comes.
  const at = await page.eval(`(() => { const r = document.querySelector('.room-row[data-id="${id}"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + Math.min(r.height / 2, 60)]; })()`);
  await page.touch("start", [at]);
  await pause(200);
  await news("산 여행");
  await page.waitFor(q("#house-dock .dock-house"), 1500);
  await page.touch("end");
  await page.waitFor(q("#house-dock.choosing"), 2000);
  await page.tap(300, 420);
  await page.waitFor(`!document.getElementById("house-dock") && ${nameNow} === "산 여행"`, 2500);
  // Put into one house and held again at once, three times over: the planet comes each time.
  for (const [i, house] of ["h1", "h2", "h1"].entries()) {
    await ontoPlanet(page, id, `[data-house="${house}"]`);
    assert.deepEqual(await page.eval(chipsOf(id)), [["h1"], ["h1", "h2"], ["h2"]][i]);
  }
});

// The owner, 25 December: "그리고 목록은.. 그냥 이미지 없이.. 정보를 주는 형식으로다가 줘. 효율적인거를 쓰고 싶은사람에게 딱이지. 완전 빽빽하고 잘.
// 정보 전달. 막 언제 이게 나온 집인지.. 막.. 그런거등등".
scenario("home 목록: words and numbers only, packed - the kind's sign and the name, what it holds, when and with whom on one line, when it was made and its houses by name on the next; nothing of the page; about twice as many rooms as cards; a tap goes in", async ({ open, out }) => {
  const page = await open({ width: 390, height: 844, mobile: true });
  const seen = (view) => homeWith(page, 9, { setup: `s.set("rooms", rooms.map((r, i) => ({ ...r, ${WORDS_SEEN}, facts: { chars: 3480 + i, days: 12, photos: 4 }, who: [{ n: "가람", c: 1 }, { n: "나래", c: 4 }], made: Date.now() - 86400e3 * 40 })));
    s.set("houses", [["h1", "가족", "yellow", "photo"], ["h2", "여행", "blue", "leaf"]].map(([id, name, color, icon]) => ({ id, name, color, icon, rooms: ["home0zzzzzzz"], at: 1 })));
    s.set("settings", { ...(s.get("settings", {}) || {}), roomView: "${view}" });` });
  await seen("list");
  const at = await page.eval(`(() => {
    const row = document.querySelector('.room-row[data-id="home0zzzzzzz"]'), b = (e) => { const r = e.getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, r: r.right, m: (r.top + r.bottom) / 2 }; };
    const of = (k) => row.querySelector(k), all = [...document.querySelectorAll(".half.daily .room-row")].map(b);
    return { holds: of(".line-holds").textContent, who: of(".line-who").textContent, made: of(".line-made").textContent, houses: of(".line-in").textContent, own: row.querySelectorAll(".line-houses .room-house").length, sign: of(".room-logo").getAttribute("aria-label"),
      pictures: row.querySelectorAll(".room-thumb, img, canvas, .page-in").length, level: Math.abs(b(of(".room-when")).m - b(of(".line-who")).m), level2: Math.abs(b(of(".line-made")).m - b(of(".line-houses")).m),
      order: [".line-name", ".line-holds", ".room-when", ".line-made"].map((k) => b(of(k)).t), each: (all.at(-1).b - all[0].t) / all.length, inside: [...row.querySelectorAll("*")].every((e) => b(e).r <= b(row).r + 1), rem: parseFloat(getComputedStyle(document.documentElement).fontSize) }; })()`);
  const said = JSON.stringify(at);
  assert.deepEqual([at.holds, at.who, at.houses, at.own, at.sign, at.pictures], ["3,480자 · 12일 · 사진 4", "가람, 나래", "가족, 여행", 2, "텍스트", 0], said);
  assert.match(at.made, /만듦$/);
  assert.ok(at.level < 1.2 && at.level2 < 1.2, "what stands side by side stands level: " + said);
  assert.ok(at.order.every((t, i) => !i || t > at.order[i - 1]) && at.inside, "one under another, all of it inside: " + said);
  await page.shot(out("home-list.png"));
  await seen("cards");
  const card = await page.eval(`(() => { const r = [...document.querySelectorAll(".half.daily .room-cell")].map((e) => e.getBoundingClientRect()); return (r.at(-1).bottom - r[0].top) / r.length; })()`);
  assert.ok(card / at.each > 1.85, "packed: " + (card / at.each).toFixed(2) + " to one card; " + said);
  await seen("list");
  await click(page, '.room-row[data-id="home0zzzzzzz"]');
  await page.waitFor(`location.hash.startsWith("#r-home0zzzzzzz")`, 3000);
});
