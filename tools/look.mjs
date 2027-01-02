// One word, and the app is opened in a Chrome nobody sees, used the way a person uses it, and photographed
// (the owner, 26 December: "이앱을 안 보이는 크롬 창에 띄워서, 키를 누르고 사진을 찍는 프로그램을 만들어 줘. 하나 고칠
// 때마다 그걸로 직접 보고 확인해", "정말 효율적이게… 딸깍하면 그렇게 되고").
//
//   node tools/look.mjs home                 a named look (LOOKS below): dark, light, small phone, wide - one picture
//   node tools/look.mjs home note            two of them, one under the other
//   node tools/look.mjs tap:노트 "type:오늘 산 책" shot      any steps of one's own
//   node tools/look.mjs --watch note         again at every change of the sources
//   node tools/look.mjs --stop               puts the hidden Chrome away (it goes by itself after 20 quiet minutes)
//
// The first call starts the Chrome and leaves it open, so every later one takes a few seconds. The picture is
// out/look.png (or out/<tag>.png); each window's own pictures are in out/look/.
//
// The world it opens is made up (tools/look-world.js): eight rooms of every kind with something in each, houses,
// friends. It is made once and kept (--fresh makes it again; --blank opens an empty home).
//
// Options   --views dark,light,small,wide,desk,turned or 390x844:light    --accent #hex    --home board|cards|list
//           --tag name    --bundle (the built page)    --still (no motion)
//
// Steps. <what> is a css selector (#id, .class, [data-…], css:…) or the words on something to press.
//   tap:<what>  twice:<what>  hold:<what>[@ms]  let  drag:<what>-><what or dx,dy>[@ms held first]  carry:…(not let go)
//   swipe:x,y->x,y[@ms]  pinch:<what>@<times>  type:<words>  key:<Enter Escape …>  scroll:<what>@dy  room:<name>
//   home  wait:<ms>  see:<js> (prints it)  run:<file.js> (in the page)  shot[:<name>]
//   freeze  press:<what>  lift  film:<n>@<ms>  go (how something moves: its clock stopped, n pictures <ms> apart)

import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, statSync, readdirSync, writeFileSync } from "node:fs";
import { serve } from "./serve.mjs";
import { launch } from "./cdp.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "out");
const PORT = Number(process.env.LOOK_PORT) || 8290; // the helper's; the app is served on the next, the Chromes after it
const QUIET_MS = 20 * 60 * 1000;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** Looks by name: what is worth seeing after a change there. */
export const LOOKS = {
  home: ["shot:보드", "see:(()=>{const s=window.__app.store;s.set('settings',{...s.get('settings',{}),roomView:'cards'});window.__app.go('');return 1})()", "wait:500", "shot:카드", "see:(()=>{const s=window.__app.store;s.set('settings',{...s.get('settings',{}),roomView:'list'});window.__app.go('');return 1})()", "wait:500", "shot:목록"],
  secretary: ["tap:#home-reference", "shot:비서"],
  note: ["tap:#home-note", "type:오늘 산 책", "key:Enter", "type:모래의 여자. 다 읽으면 나래에게", "shot:노트"],
  text: ["room:우리 가족 여행", "shot:글"],
  song: ["room:자장가", "shot:노래"],
  board: ["room:생각", "shot:보드"],
  draw: ["room:초록 숲", "shot:그림"],
  anim: ["room:비 오는 날", "shot:애니"],
  settings: ["tap:#home-settings", "shot:설정"],
};
const NAMES = { 홈: "home", 비서: "secretary", 노트: "note", 글: "text", 노래: "song", 보드: "board", 그림: "draw", 애니: "anim", 설정: "settings" };
const VIEWS = {
  dark: { width: 384, height: 735, dark: true }, light: { width: 384, height: 735, dark: false }, small: { width: 360, height: 640, dark: true },
  wide: { width: 1024, height: 768, dark: true }, desk: { width: 1360, height: 850, dark: false }, turned: { width: 735, height: 384, dark: true },
};
function viewOf(name) {
  if (VIEWS[name]) return VIEWS[name];
  const m = /^(\d+)x(\d+)(?::(light|dark))?$/.exec(name);
  if (!m) throw new Error("no such view: " + name);
  return { width: +m[1], height: +m[2], dark: m[3] !== "light" };
}

// ---- the helper: a Chrome for each window, kept open ---------------------------------------------------------

/** In the page: what is pressed, by its selector or its words (the last such thing that can be seen). */
export const FIND = `(what) => {
  const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
  const css = what.startsWith("css:") ? what.slice(4) : /^[#.[]/.test(what) ? what : null;
  const list = css ? [...document.querySelectorAll(css)] : (() => {
    const all = [...document.querySelectorAll("button, a, label, [role=button], [role=tab], .room-cell, summary, input, textarea")];
    const says = (e) => [e.textContent, e.getAttribute("aria-label"), e.title, e.placeholder].map((t) => (t || "").trim());
    const same = all.filter((e) => says(e).includes(what));
    return same.length ? same : all.filter((e) => says(e).some((t) => t.includes(what)));
  })();
  const e = list.filter(seen).at(-1) || list[0];
  if (!e) return null;
  const r0 = e.getBoundingClientRect();
  if (r0.bottom > innerHeight || r0.top < 0 || r0.right > innerWidth || r0.left < 0) e.scrollIntoView({ block: "nearest", inline: "nearest" });
  const r = e.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
}`;
/** In the page: resolves once what moves has come to rest (or after ms). */
export const REST = (ms) => `new Promise((done) => { const t0 = performance.now(); let ok = 0;
  const moving = (a) => { const t = a.effect?.getComputedTiming(); return a.playState === "running" && t && t.iterations !== Infinity && t.endTime < 4000; };
  const tick = () => { ok = document.getAnimations().some(moving) ? 0 : ok + 1; if (ok > 6 || performance.now() - t0 > ${ms}) done(1); else requestAnimationFrame(tick); };
  requestAnimationFrame(tick); })`;

async function helper() {
  const site = await serve(root, PORT + 1);
  const at = (file) => `http://127.0.0.1:${PORT + 1}/${file}`;
  const windows = new Map(); // view → { browser, page }
  let next = PORT + 1000;
  let last = Date.now();
  let worldNow = null;

  async function windowOf(name) {
    if (!windows.has(name)) windows.set(name, (async () => {
      const browser = await launch({ port: next++, args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
      const v = name === "sheet" ? { width: 1200, height: 800, scale: 1 } : { ...viewOf(name), mobile: viewOf(name).width < 1100, scale: viewOf(name).width < 500 ? 3 : 2 };
      return { browser, page: await browser.page(at("package.json"), v) };
    })());
    return windows.get(name);
  }
  const booted = (page) => page.waitFor("window.__app && window.__app.booted", 15000);

  /** The made-up world as the storage holds it, every room opened once so home has its picture. */
  async function world(fresh) {
    const file = join(out, "look", "world.json");
    const madeBy = statSync(join(root, "tools", "look-world.js")).mtimeMs;
    if (!fresh && existsSync(file) && statSync(file).mtimeMs > madeBy) return JSON.parse(readFileSync(file, "utf8"));
    const { page } = await windowOf("dark");
    await page.goto(at("package.json"));
    await page.eval("localStorage.clear()");
    await page.goto(at("index.html?ns=look&dev=a"));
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
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, kept);
    return JSON.parse(kept);
  }

  async function run(name, job, kept) {
    const { page } = await windowOf(name);
    const v = viewOf(name);
    const shots = [];
    const said = [];
    let filmed = 0; // ms since the clock was stopped
    page.errors.length = 0;
    const spot = async (what) => {
      for (let i = 0; i < 15; i++) {
        const p = await page.eval(`(${FIND})(${JSON.stringify(what)})`);
        if (p) return p;
        await pause(80);
      }
      throw new Error(`nothing to press for "${what}"`);
    };
    const rest = (ms = 900) => page.eval(REST(ms));
    const path = async (from, to, ms, held) => {
      await page.touch("start", [from]);
      if (held) await pause(held);
      const n = Math.max(5, Math.round(ms / 16));
      for (let i = 1; i <= n; i++) await page.touch("move", [[from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n]]);
    };
    const shoot = async (label) => {
      const file = join(out, "look", job.tag, `${name.replace(/[^\w-]/g, "-")}-${shots.length + 1}.png`);
      await page.shot(file);
      shots.push({ file, name: label, width: v.width, height: v.height });
    };
    try {
      await page.media(v.dark, job.still);
      await page.goto(at("package.json"));
      const settings = { accent: job.accent, theme: v.dark ? "dark" : "light", roomView: job.home };
      await page.eval(`(() => { localStorage.clear(); for (const [k, x] of Object.entries(${JSON.stringify(kept || {})})) localStorage.setItem(k, x);
        const k = "dev-a:look:settings"; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || "{}"), ...${JSON.stringify(settings)} })); return 1; })()`);
      await page.goto(at((job.bundle ? "dist/index.html" : "index.html") + "?ns=look&dev=a"));
      await booted(page);
      await pause(120);
      await rest(1200);
      for (const step of job.steps) {
        const cut = step.indexOf(":");
        const what = cut < 0 ? step : step.slice(0, cut);
        let arg = cut < 0 ? "" : step.slice(cut + 1);
        const tail = ["type", "see", "run", "shot"].includes(what) ? null : /^(.*)@(-?[\d.]+)$/.exec(arg);
        const n = tail ? Number(tail[2]) : null;
        if (tail) arg = tail[1];
        if (what === "tap") { await page.tap(...await spot(arg)); await pause(60); await rest(); }
        else if (what === "twice") { await page.dblTap(...await spot(arg)); await pause(60); await rest(); }
        else if (what === "hold") { await page.touch("start", [await spot(arg)]); await pause(n ?? 750); await rest(); }
        else if (what === "let") { await page.touch("end"); await pause(60); await rest(); }
        else if (what === "drag" || what === "carry") {
          const [a, b] = arg.split("->");
          const from = await spot(a);
          const d = /^(-?\d+),(-?\d+)$/.exec(b);
          await path(from, d ? [from[0] + +d[1], from[1] + +d[2]] : await spot(b), 300, n ?? 0);
          if (what === "drag") await page.touch("end");
          await pause(60);
          await rest();
        } else if (what === "swipe") {
          const [a, b] = arg.split("->").map((p) => p.split(",").map(Number));
          await path(a, b, n ?? 140, 0);
          await page.touch("end");
          await pause(60);
          await rest();
        } else if (what === "pinch") {
          const [x, y] = await spot(arg);
          await page.pinch([[x - 40, y], [x + 40, y]], [[x - 40 * (n ?? 2), y], [x + 40 * (n ?? 2), y]]);
          await rest();
        } else if (what === "scroll") { await page.wheel(...await spot(arg), n ?? 300); await rest(); }
        else if (what === "type") { await page.type(arg); await rest(300); }
        else if (what === "key") { await page.key(arg); await rest(400); }
        else if (what === "wait") await pause(Number(arg));
        else if (what === "home") { await page.eval(`window.__app.go("")`); await pause(150); await rest(1200); }
        else if (what === "room") {
          const id = await page.eval(`window.__app.store.get("rooms", []).find((r) => r.name === ${JSON.stringify(arg)})?.id || null`);
          if (!id) throw new Error("no room called " + arg);
          await page.eval(`window.__app.go("r-${id}")`);
          await page.waitFor("window.__app.session && document.querySelector('.room')", 8000);
          await pause(350);
          await rest(1500);
        } else if (what === "see") { const got = await page.eval(arg); if (got !== 1) said.push(`${name}: ${JSON.stringify(got)}`); }
        else if (what === "run") { await page.eval(`(async () => { ${readFileSync(arg, "utf8")} })()`); await pause(100); await rest(); }
        else if (what === "shot") await shoot(arg);
        // How something moves, picture by picture: `freeze` stops the page's own clock (its frames, its timers, every
        // animation), `press:<what>` and `lift` put a finger down and up, `film:<n>@<ms>` goes on <ms> and takes a picture,
        // n times; `go` lets the clock run again. (Every picture is of exactly that moment, however slow taking it is.)
        else if (what === "freeze") {
          await page.send("Animation.enable");
          await page.send("Animation.setPlaybackRate", { playbackRate: 0 });
          await page.eval(`(() => { const w = window; const c = w.__clock ||= { now: performance.now.bind(performance), raf: requestAnimationFrame.bind(w), wait: setTimeout.bind(w), drop: clearTimeout.bind(w) };
            if (c.on) return 1;
            c.on = true; c.at = c.now(); c.due = new Map(); c.next = 1e9;
            performance.now = () => c.at;
            w.requestAnimationFrame = (f) => c.raf(() => f(c.at));
            w.setTimeout = (f, ms = 0, ...a) => { c.due.set(++c.next, { at: c.at + ms, f: () => f(...a) }); return c.next; };
            w.clearTimeout = (id) => { if (!c.due.delete(id)) c.drop(id); };
            c.step = (ms) => { c.at += ms; for (const a of document.getAnimations()) { try { if (a.playState === "running") a.currentTime = (a.currentTime || 0) + ms; } catch { /* gone */ } }
              for (const [id, t] of [...c.due].sort((x, y) => x[1].at - y[1].at)) if (t.at <= c.at && c.due.delete(id)) t.f();
              return new Promise((done) => c.raf(() => c.raf(() => done(1)))); };
            return 1; })()`);
        } else if (what === "go") {
          await page.eval(`(() => { const c = window.__clock; if (!c?.on) return 1; c.on = false; const behind = c.now() - c.at; performance.now = () => c.now() - behind;
            window.requestAnimationFrame = (f) => c.raf(() => f(c.now() - behind)); window.setTimeout = c.wait; window.clearTimeout = c.drop; for (const t of c.due.values()) c.wait(t.f, Math.max(0, t.at - c.at)); c.due.clear(); return 1; })()`);
          await page.send("Animation.setPlaybackRate", { playbackRate: 1 });
        } else if (what === "press") { await page.touch("start", [await spot(arg)]); await pause(n ?? 0); }
        else if (what === "lift") await page.touch("end");
        else if (what === "film") {
          for (let i = 1; i <= Number(arg); i++) {
            await page.eval(`window.__clock.step(${n})`);
            await shoot(`${(filmed += n)}ms`);
          }
        }
        else throw new Error("no such step: " + step);
      }
      if (!shots.length) await shoot("");
    } catch (err) {
      said.push(`${name}: ${err.message.slice(0, 300)}`);
      await shoot("여기서 멈춤").catch(() => {});
    }
    if (page.errors.length) said.push(`${name}: errors in the page: ` + [...new Set(page.errors)].slice(0, 4).map((e) => e.slice(0, 240)).join(" | "));
    return { name, shots, said };
  }

  /** Everything seen, a row for each window, in one picture. */
  async function sheet(rows, file) {
    const tall = 720;
    const wide = (s) => Math.round((s.width / s.height) * tall);
    // (A film goes on in rows of six, large enough to be seen.)
    const cut = (shots) => shots.reduce((out, s, i) => { if (i % 6) out.at(-1).push(s); else out.push([s]); return out; }, []);
    rows = rows.flatMap((r) => (r.shots.length > 7 ? cut(r.shots).map((shots) => ({ ...r, shots })) : [r]));
    const width = Math.max(...rows.map((r) => r.shots.reduce((w, s) => w + wide(s) + 14, 14)));
    const height = rows.length * (tall + 34) + 6;
    const { page } = await windowOf("sheet");
    const scale = Math.min(1.5, 2600 / width);
    await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
    const html = rows.map((r) => `<div style="display:flex;gap:14px;padding:0 14px 12px">${r.shots.map((s) => `<figure style="margin:0"><figcaption style="font:13px sans-serif;color:#ddd;height:22px;line-height:22px">${r.name}${s.name ? " · " + s.name : ""}</figcaption><img style="display:block;height:${tall}px;border-radius:10px" src="data:image/png;base64,${readFileSync(s.file).toString("base64")}"></figure>`).join("")}</div>`).join("");
    await page.eval(`(async () => { document.body.style.cssText = "margin:0;background:#55585e;padding-top:4px"; document.body.innerHTML = ${JSON.stringify(html)}; await Promise.all([...document.images].map((i) => i.decode())); return 1; })()`);
    await page.shot(file);
  }

  let turn = Promise.resolve();
  const door = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => { body += d; });
    req.on("end", () => {
      last = Date.now();
      if (req.url === "/stop") {
        res.end("{}");
        return void leave();
      }
      if (req.url !== "/look") return void res.end("{}");
      turn = turn.then(async () => {
        const job = JSON.parse(body);
        try {
          const t0 = Date.now();
          const kept = job.blank ? null : job.fresh || !worldNow || statSync(join(root, "tools", "look-world.js")).mtimeMs > worldNow.at ? (worldNow = { at: Date.now(), kept: await world(job.fresh) }).kept : worldNow.kept;
          const rows = await Promise.all(job.views.map((name) => run(name, job, kept)));
          const file = join(out, job.tag + ".png");
          await sheet(rows, file);
          res.end(JSON.stringify({ said: rows.flatMap((r) => r.said), sheet: file, ms: Date.now() - t0 }));
        } catch (err) {
          res.end(JSON.stringify({ said: [String(err.stack || err).slice(0, 800)] }));
        }
        last = Date.now();
      });
    });
  });
  async function leave() {
    door.close();
    site.close();
    for (const w of windows.values()) await w.then((x) => x.browser.close()).catch(() => {});
    process.exit(0);
  }
  door.listen(PORT, "127.0.0.1");
  setInterval(() => { if (Date.now() - last > QUIET_MS) leave(); }, 30000);
  process.on("SIGTERM", leave);
}

// ---- one word from the terminal --------------------------------------------------------------------------------

async function ask(path, job) {
  const res = await fetch(`http://127.0.0.1:${PORT}${path}`, { method: "POST", body: JSON.stringify(job || {}) });
  return res.json();
}
const up = () => ask("/", null).then(() => true, () => false);

async function main() {
  const args = process.argv.slice(2);
  const take = (name, fallback = null) => { const i = args.indexOf(name); return i < 0 ? fallback : args.splice(i, 2)[1]; };
  const flag = (name) => { const i = args.indexOf(name); if (i >= 0) args.splice(i, 1); return i >= 0; };
  if (flag("--helper")) return helper();
  if (flag("--stop")) return void (await up() && await ask("/stop"));
  const job = {
    views: take("--views", "dark,light").split(","), accent: take("--accent", "#8a5a33"), home: take("--home", "board"), tag: take("--tag", "look"),
    bundle: flag("--bundle"), still: flag("--still"), blank: flag("--blank"), fresh: flag("--fresh"),
  };
  const watch = flag("--watch");
  job.steps = args.length ? args.flatMap((a) => LOOKS[NAMES[a] || a] ? [...(a === args[0] ? [] : ["home"]), ...LOOKS[NAMES[a] || a]] : [a]) : LOOKS.home;
  for (const v of job.views) viewOf(v);
  if (!await up()) {
    mkdirSync(join(out, "look"), { recursive: true });
    const log = openSync(join(out, "look", "helper.log"), "a");
    spawn(process.execPath, [fileURLToPath(import.meta.url), "--helper"], { detached: true, stdio: ["ignore", log, log], env: process.env }).unref();
    for (let i = 0; i < 100 && !await up(); i++) await pause(100);
  }
  const once = async () => {
    const got = await ask("/look", job);
    for (const line of got.said || []) console.log(line);
    if (got.sheet) console.log(`${got.sheet.slice(root.length + 1)} (${(got.ms / 1000).toFixed(1)}s)`);
  };
  await once();
  if (!watch) return;
  const stamp = (dir) => readdirSync(dir, { withFileTypes: true }).reduce((n, e) => Math.max(n, e.isDirectory() ? stamp(join(dir, e.name)) : statSync(join(dir, e.name)).mtimeMs), 0);
  for (let seen = stamp(join(root, "src")); ;) {
    await pause(400);
    const now = stamp(join(root, "src"));
    if (now === seen) continue;
    seen = now;
    await once();
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((err) => { console.error(err.message); process.exit(1); });
