// The version before and the one now, side by side on the same screens (the owner, 26 December: "내가 시키지도 않은거 자꾸 이상한거
// 건드리고… 이상한 문제 발견하는 애를 만들라고 했는데?", "쓸데없는거 또 바꾸지는 않았는지 잘 확인… 바꾸는 건 다 나한테 보고하고").
//
//   node tools/same.mjs <commit>             every stop of the tour, light and dark (the commit: what the trial shows now)
//   node tools/same.mjs <commit> home board  only the stops with these words in their names
//     --views light,dark,wide     --out out/same
//
// Both open the same made-up world (tools/look-world.js, made once by the earlier version) and go the same way through it.
// At each stop everything on the screen is measured: what is there, its words, its place and size, its colours and looks.
// Whatever differs is told, once, with the stops it was seen at, and a picture of both is kept. Each line is to be one the
// owner asked for; what is not goes back before anything is uploaded.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { launch } from "./cdp.mjs";
import { serve } from "./serve.mjs";
import { FIND, REST } from "./look.mjs";
import { compare, tell } from "./same-diff.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.SAME_PORT) || 8390;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

const VIEWS = { light: { width: 390, height: 800, dark: false }, dark: { width: 390, height: 800, dark: true }, wide: { width: 1100, height: 760, dark: false } };

/** The way through the app: [name, steps]. Every one begins at home as it was. A step: a selector or words to press, or room:, set:, hold:, wait:. */
const TOUR = [
  ["home 보드", ["set:roomView=board"]], ["home 카드", ["set:roomView=cards"]], ["home 목록", ["set:roomView=list"]],
  ["home 햇살", ["#home-panel, #home-more"]], ["home 비서", ["#home-reference"]], ["home 노트", ["#home-note"]], ["home 설정", ["#home-settings"]],
  ["home 새 방 일상", ["#add-daily"]], ["home 새 방 창작", ["#add-creative"]], ["home 방 정보", ["info:우리 가족 여행"]],
  ["글 방", ["room:우리 가족 여행"]], ["글 방 설정", ["room:우리 가족 여행", "#room-settings, #room-more"]], ["글 방 그리기", ["room:우리 가족 여행", "#pen, #draw-toggle"]],
  ["노래 방", ["room:자장가"]], ["노래 방 클립", ["room:자장가", ".clip[data-id]"]], ["노래 방 박자", ["room:자장가", "#song-clock"]],
  ["보드 전체", ["room:생각"]], ["보드 이동", ["room:생각", "#mode-move"]], ["보드 글쓰기", ["room:생각", "#mode-write"]], ["보드 잇기", ["room:생각", "#mode-link"]],
  ["보드 노래", ["room:생각", "#mode-song"]], ["보드 올가미", ["room:생각", "#mode-lasso"]], ["보드 넣기", ["room:생각", ".hand-add"]], ["보드 카드", ["room:생각", ".card.song"]],
  ["보드 순서 칸", ["room:생각", "#mode-link", "#order-slots"]], ["보드 그리기", ["room:생각", "#board-pen"]],
  ["그림 방", ["room:초록 숲"]], ["그림 붓 창", ["room:초록 숲", "#ink-brush-now"]], ["그림 색 창", ["room:초록 숲", "#ink-color-now"]], ["그림 레이어", ["room:초록 숲", "#draw-layers"]],
  ["애니 방", ["room:비 오는 날"]], ["애니 소리", ["room:비 오는 날", "#anim-sound-add"]],
];

/** In the page: everything seen, by a name that is the same in both versions. */
const MEASURE = `(() => {
  const STYLES = ["color", "backgroundColor", "backgroundImage", "borderTopWidth", "borderTopColor", "borderTopLeftRadius", "boxShadow", "opacity", "fontSize", "fontWeight", "filter", "stroke", "fill"];
  const out = [];
  const count = new Map();
  const nameOf = (e) => (e.id && !/[0-9]{3}|@/.test(e.id) ? "#" + e.id : e.tagName.toLowerCase() + [...e.classList].filter((c) => !/[0-9]{3}/.test(c)).sort().map((c) => "." + c).join(""));
  const walk = (e, path, up) => {
    const cs = getComputedStyle(e);
    if (cs.display === "none") return;
    const r = e.getBoundingClientRect();
    let here = up;
    const own = nameOf(e);
    const p = own[0] === "#" ? own : path + ">" + own;
    if (cs.visibility !== "hidden" && r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight) {
      const n = (count.get(p) || 0) + 1;
      count.set(p, n);
      const text = [...e.childNodes].filter((c) => c.nodeType === 3).map((c) => c.data.trim()).filter(Boolean).join(" ").slice(0, 80);
      here = out.length;
      out.push({ k: p + (n > 1 ? "[" + n + "]" : ""), up, text: text || e.getAttribute("aria-label") || "", box: [r.left, r.top, r.width, r.height].map(Math.round), look: Object.fromEntries(STYLES.map((s) => [s, cs[s]])) });
    }
    if (e.tagName.toLowerCase() !== "svg") for (const c of e.children) walk(c, p, here);
  };
  walk(document.getElementById("app") || document.body, "", -1);
  return out;
})()`;

async function main() {
  const args = process.argv.slice(2);
  const take = (name, fallback) => { const i = args.indexOf(name); return i < 0 ? fallback : args.splice(i, 2)[1]; };
  const views = take("--views", "light,dark").split(",");
  const out = resolve(root, take("--out", "out/same")); // (a path from the root of the disk stays one)
  const commit = args.shift();
  if (!commit) throw new Error("which version was before? node tools/same.mjs <commit>");
  const stops = TOUR.filter(([name]) => !args.length || args.some((w) => name.includes(w)));

  const was = mkdtempSync(join(tmpdir(), "same-"));
  execFileSync("tar", ["-x", "-C", was], { input: execFileSync("git", ["archive", commit], { cwd: root, maxBuffer: 512e6 }) });
  const sites = [await serve(was, PORT), await serve(root, PORT + 1)];
  const browser = await launch({ port: PORT + 700, args: ["--autoplay-policy=no-user-gesture-required"] });
  const at = (side, file) => `http://127.0.0.1:${PORT + side}/${file}`;
  const booted = (page) => page.waitFor("window.__app && window.__app.booted", 15000);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  /** The world, made by the earlier version (by this one where that is from before there was one): both read the very same storage. */
  async function world() {
    const page = await browser.page(at(existsSync(join(was, "tools/look-world.js")) ? 0 : 1, "index.html?ns=look&dev=a"), VIEWS.light);
    await booted(page);
    const made = await page.eval(`import("/tools/look-world.js").then((m) => m.makeWorld(window.__app))`);
    for (const id of Object.values(made)) {
      await page.eval(`window.__app.go("r-${id}")`);
      await page.waitFor("window.__app.session && document.querySelector('.room')", 8000);
      await pause(700);
      await page.eval(`window.__app.go("")`);
      await pause(250);
    }
    await page.eval(`import("/tools/look-world.js").then((m) => m.settleWorld(window.__app))`);
    const kept = await page.eval("JSON.stringify(Object.fromEntries(Object.entries(localStorage)))");
    await page.close();
    return kept;
  }

  /** One side goes to one stop: what it shows there, or how far it came. */
  async function visit(page, side, steps, v, kept) {
    const set = Object.fromEntries(steps.filter((s) => s.startsWith("set:")).map((s) => s.slice(4).split("=")));
    await page.goto(at(side, "package.json"));
    await page.eval(`(() => { localStorage.clear(); for (const [k, x] of Object.entries(${kept})) localStorage.setItem(k, x);
      const k = "dev-a:look:settings"; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || "{}"), theme: "${v.dark ? "dark" : "light"}", ...${JSON.stringify(set)} })); return 1; })()`);
    await page.goto(at(side, "index.html?ns=look&dev=a"));
    await booted(page);
    await pause(150);
    await page.eval(REST(900));
    let lost = "";
    for (const step of steps) {
      if (step.startsWith("set:")) continue;
      if (step.startsWith("room:")) {
        const id = await page.eval(`window.__app.store.get("rooms", []).find((r) => r.name === ${JSON.stringify(step.slice(5))})?.id || null`);
        if (!id) { lost = step; break; }
        await page.eval(`window.__app.go("r-${id}")`);
        await page.waitFor("window.__app.session && document.querySelector('.room')", 8000);
        await pause(500);
      } else {
        const info = step.startsWith("info:");
        const spot = await page.eval(`(${FIND})(${JSON.stringify(info ? step.slice(5) : "css:" + step)})`);
        if (!spot) { lost = step; break; }
        if (info) {
          await page.touch("start", [[spot[0] - 14, spot[1]], [spot[0] + 14, spot[1] + 6]]);
          await pause(90);
          await page.touch("end");
        } else await page.tap(...spot);
        await pause(200);
      }
      await page.eval(REST(1500));
    }
    // (A hint or a notice that comes and goes by itself is not a difference.)
    await page.eval(`(() => { for (const e of document.querySelectorAll(".toast, .board-hint, #board-hint")) e.remove(); return 1; })()`);
    return { lost, things: await page.eval(MEASURE) };
  }

  const kept = await world();
  const found = new Map(); // what differs → the stops it was seen at
  const missed = new Set();
  for (const view of views) {
    const v = VIEWS[view];
    const pages = [];
    for (const side of [0, 1]) {
      pages.push(await browser.page(at(side, "package.json"), { ...v, mobile: v.width < 1000, scale: 1 }));
      await pages[side].media(v.dark, true);
    }
    for (const [name, steps] of stops) {
      const both = [];
      for (const side of [0, 1]) {
        await pages[side].front();
        both.push(await visit(pages[side], side, steps, v, kept).catch((err) => ({ lost: String(err.message).slice(0, 80), things: [] })));
      }
      if (both[0].lost && both[1].lost) { missed.add(`${name} (${both[0].lost})`); continue; }
      const lines = both[1].lost ? [`이제 못 감: ${both[1].lost}`] : both[0].lost ? [`이제 갈 수 있음: ${both[0].lost}`] : compare(both[0].things, both[1].things);
      for (const line of lines) (found.get(line) || found.set(line, []).get(line)).push(`${name}·${view}`);
      if (lines.length) for (const side of [0, 1]) { await pages[side].front(); await pages[side].shot(join(out, `${name.replace(/ /g, "-")}-${view}-${side ? "지금" : "전"}.png`)); }
      process.stdout.write(lines.length ? "x" : ".");
    }
    for (const p of pages) await p.close();
  }
  console.log("");
  await browser.close();
  for (const s of sites) s.close();
  rmSync(was, { recursive: true, force: true });
  const text = tell(found);
  writeFileSync(join(out, "달라진-것.txt"), text + "\n");
  console.log(text);
  if (missed.size) console.log("둘 다 못 간 곳: " + [...missed].join(", "));
  console.log(`${stops.length * views.length}곳을 보았고 달라진 것 ${found.size}가지 (${commit} 뒤, 그림은 ${out.slice(root.length + 1)}/)`);
  process.exit(found.size ? 1 : 0);
}
main().catch((err) => { console.error(err); process.exit(2); });
