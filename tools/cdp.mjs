// Drives headless Chrome over the DevTools protocol. No dependencies.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { decodePng } from "./png.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const KEYS = {
  Escape: { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 },
  Backspace: { key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 },
  Enter: { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" },
  ArrowLeft: { key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 },
  ArrowRight: { key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 },
  End: { key: "End", code: "End", windowsVirtualKeyCode: 35 },
  Home: { key: "Home", code: "Home", windowsVirtualKeyCode: 36 },
};

/** Where a Chromium-based browser may live. CHROME_BIN comes first, so anyone can point at their own. */
export function chromeCandidates({ platform = process.platform, env = process.env } = {}) {
  const list = [];
  if (env.CHROME_BIN) list.push(env.CHROME_BIN);
  const under = (base, rest) => (base ? [`${base}\\${rest}`] : []);
  if (platform === "win32") {
    list.push(
      ...under(env.ProgramFiles, "Google\\Chrome\\Application\\chrome.exe"),
      ...under(env["ProgramFiles(x86)"], "Google\\Chrome\\Application\\chrome.exe"),
      ...under(env.LOCALAPPDATA, "Google\\Chrome\\Application\\chrome.exe"),
      ...under(env["ProgramFiles(x86)"], "Microsoft\\Edge\\Application\\msedge.exe"),
      ...under(env.ProgramFiles, "Microsoft\\Edge\\Application\\msedge.exe"),
    );
  } else if (platform === "darwin") {
    list.push(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    );
  }
  list.push("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge");
  return list;
}

/** A full path must exist as a file; a bare name is looked up on PATH. */
function isInstalled(candidate, { platform, env }) {
  if (/[\\/]/.test(candidate)) return existsSync(candidate);
  const suffixes = platform === "win32" ? ["", ".exe", ".cmd"] : [""];
  return (env.PATH || env.Path || "").split(delimiter).filter(Boolean).some((dir) => suffixes.some((s) => existsSync(join(dir, candidate + s))));
}

/** The first browser that is really there; says how to point at one when none is. */
export function findChrome({ platform = process.platform, env = process.env, exists = (c) => isInstalled(c, { platform, env }) } = {}) {
  const found = chromeCandidates({ platform, env }).find((c) => exists(c));
  if (!found) throw new Error("Chrome (or Edge) was not found. Install it, or set CHROME_BIN to the program's full path.");
  return found;
}

/**
 * phone: it draws as a phone does, on a graphics chip (here a program that stands for one), its layers put together there; else in plain
 * software, which is quicker and draws some things that a phone does not (a mask that is moving, 27 December).
 */
export async function launch({ port = 9333, args = [], phone = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "hamkke-chrome-"));
  const proc = spawn(findChrome(), [
    "--headless=new", "--no-sandbox", ...(phone ? ["--enable-features=Vulkan", "--use-vulkan=swiftshader", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"] : ["--disable-gpu"]), "--hide-scrollbars", "--no-first-run", "--disable-extensions",
    "--disable-background-networking", "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows", "--disable-dev-shm-usage", "--proxy-server=127.0.0.1:9", "--proxy-bypass-list=127.0.0.1", ...args, `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  // What Chrome says on its way up, kept to explain a start that never comes.
  let said = "";
  proc.stderr.on("data", (d) => { said = (said + d).slice(-4000); });
  let exited = null;
  proc.on("exit", (code, signal) => { exited = code ?? signal; });
  let url;
  // A cold machine (a CI runner) can take a while to bring Chrome up.
  for (let i = 0; i < 600 && !url && exited === null; i++) {
    try {
      url = (await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()).webSocketDebuggerUrl;
    } catch {
      await sleep(100);
    }
  }
  if (!url) {
    proc.kill();
    throw new Error(`Chrome did not start${exited !== null ? " (it exited: " + exited + ")" : ""}. It said:\n${said.trim().split("\n").slice(-15).join("\n")}`);
  }
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let seq = 0;
  const waiting = new Map();
  const listeners = new Set();
  socket.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    const waiter = msg.id && waiting.get(msg.id);
    if (waiter) {
      waiting.delete(msg.id);
      if (msg.error) waiter.reject(new Error(msg.error.message));
      else waiter.resolve(msg.result);
    } else for (const fn of listeners) fn(msg);
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++seq;
    waiting.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });

  async function page(target, { width = 360, height = 760, dark = false, reducedMotion = false, init = null, scale = 2, mobile = false, framed = false } = {}) {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const s = (method, params) => send(method, params, sessionId);
    const errors = [];
    // framed: the app stands in another page's frame, as in the Claude app; what is asked of the page is asked of it there.
    let frame;
    listeners.add((msg) => {
      if (msg.sessionId !== sessionId) return;
      if (framed && msg.method === "Runtime.executionContextCreated" && msg.params.context.origin.startsWith("http://127.") && msg.params.context.auxData?.isDefault) frame = msg.params.context.id;
      if (msg.method === "Runtime.exceptionThrown") errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
      if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") errors.push(msg.params.args.map((a) => a.value ?? a.description).join(" "));
    });
    await s("Page.enable");
    await s("Runtime.enable");
    // scale: the screen's pixels per CSS px (2 by default; Android phones are near 3).
    await s("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile });
    const media = (isDark, reduce) => s("Emulation.setEmulatedMedia", { features: [
      { name: "prefers-color-scheme", value: isDark ? "dark" : "light" },
      { name: "prefers-reduced-motion", value: reduce ? "reduce" : "no-preference" },
    ] });
    await media(dark, reducedMotion);
    if (init) await s("Page.addScriptToEvaluateOnNewDocument", { source: init });

    const evaluate = async (expression) => {
      const r = await s("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, ...(framed ? { contextId: frame ?? -1 } : { userGesture: true }) });
      if (r.exceptionDetails) throw new Error("in page: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + "\n  expr: " + expression.slice(0, 200));
      return r.result.value;
    };
    const waitFor = async (expression, ms = 5000) => {
      const t0 = Date.now();
      for (;;) {
        const v = await evaluate(expression).catch(() => false);
        if (v) return v;
        if (Date.now() - t0 > ms) throw new Error("waitFor timed out: " + expression.slice(0, 200));
        await sleep(25);
      }
    };
    const mouse = (type, x, y, clickCount) => s("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount, pointerType: "mouse" });
    let touchOn = false;
    const api = {
      errors,
      // A raw DevTools call on this page (e.g. Emulation.setCPUThrottlingRate to feel a phone's speed).
      send: s,
      eval: evaluate,
      waitFor,
      /** How many tiles of its picture the browser holds just now, by its own count: what a phone runs out of memory for when they are too many. */
      tiles: async () => {
        const told = [];
        let done;
        const over = new Promise((r) => { done = r; });
        const on = (msg) => {
          if (msg.method === "Tracing.dataCollected") told.push(...msg.params.value.filter((e) => e.name === "DidPrepareTiles"));
          if (msg.method === "Tracing.tracingComplete") done();
        };
        listeners.add(on);
        await s("Tracing.start", { transferMode: "ReportEvents", traceConfig: { includedCategories: ["cc", "disabled-by-default-cc.debug"] } });
        // (It counts when something changes: a dot comes and goes.)
        await evaluate(`new Promise((done) => { const dot = document.createElement("i"); dot.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;background:#234"; document.body.append(dot); setTimeout(() => { dot.remove(); setTimeout(done, 200); }, 120); })`);
        await s("Tracing.end");
        await over;
        listeners.delete(on);
        return told.pop()?.args?.state?.tile_count ?? null;
      },
      // The screen's size changed (a keyboard taking height, a phone turned): width × height in CSS px.
      resize: (w, hgt) => s("Emulation.setDeviceMetricsOverride", { width: w, height: hgt, deviceScaleFactor: scale, mobile }),
      goto: async (u) => { await s("Page.navigate", { url: u }); await waitFor("document.readyState === 'complete'"); },
      reload: async () => { await s("Page.reload", {}); await sleep(50); await waitFor("document.readyState === 'complete'"); },
      type: (text) => s("Input.insertText", { text }),
      ime: (text) => s("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length }),
      key: async (name) => {
        const k = KEYS[name];
        await s("Input.dispatchKeyEvent", { type: k.text ? "keyDown" : "rawKeyDown", ...k });
        await s("Input.dispatchKeyEvent", { type: "keyUp", ...k });
      },
      tap: async (x, y) => { await mouse("mousePressed", x, y, 1); await mouse("mouseReleased", x, y, 1); },
      // A press that is held and moved: the pieces of a drag. Chrome hands moves to a page only
      // on its animation frames, which a page in the background hardly gets: come to the front first.
      press: async (x, y) => { await s("Page.bringToFront"); await mouse("mousePressed", x, y, 1); },
      front: () => s("Page.bringToFront"),
      /** A mouse wheel turn at a point; modifiers like a held Shift or Alt. */
      wheel: async (x, y, deltaY, { shift = false, alt = false, ctrl = false } = {}) => {
        await s("Page.bringToFront");
        await s("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY, modifiers: (alt ? 1 : 0) | (ctrl ? 2 : 0) | (shift ? 8 : 0), pointerType: "mouse" });
      },
      moveTo: (x, y) => s("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "left", buttons: 1, pointerType: "mouse" }),
      /**
       * Fingers on the glass, as a phone sends them: kind is "start", "move" or "end", points
       * are [x, y] per finger (none for "end"). Chrome turns each changed finger into its own
       * pointer and touch events, one after another, like a real screen.
       */
      touch: async (kind, points = []) => {
        if (!touchOn) {
          await s("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
          touchOn = true;
        }
        await s("Page.bringToFront");
        const type = "touch" + kind[0].toUpperCase() + kind.slice(1);
        await s("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id, radiusX: 6, radiusY: 6, force: 1 })) });
      },
      /** Like touch, with each finger's own id: [[id, x, y], …] (to lift one finger and keep another). */
      touchIds: async (kind, points = []) => {
        if (!touchOn) {
          await s("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
          touchOn = true;
        }
        await s("Page.bringToFront");
        const type = "touch" + kind[0].toUpperCase() + kind.slice(1);
        await s("Input.dispatchTouchEvent", { type, touchPoints: points.map(([id, x, y]) => ({ x, y, id, radiusX: 6, radiusY: 6, force: 1 })) });
      },
      /** Two fingers set down at from (one after the other), moved in steps to to, then lifted. */
      pinch: async (from, to, { steps = 8, lift = true } = {}) => {
        await api.touch("start", [from[0]]);
        await sleep(30);
        await api.touch("start", from);
        for (let i = 1; i <= steps; i++) {
          const at = from.map(([x, y], k) => [x + ((to[k][0] - x) * i) / steps, y + ((to[k][1] - y) * i) / steps]);
          await sleep(16);
          await api.touch("move", at);
        }
        if (lift) {
          await sleep(16);
          await api.touch("end");
        }
      },
      release: (x, y) => mouse("mouseReleased", x, y, 1),
      /** A right click while the left button is held down (as when a loop is closed with the mouse). */
      rightWhileLeft: async (x, y) => {
        await s("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "right", buttons: 3, clickCount: 1, pointerType: "mouse" });
        await s("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "right", buttons: 1, clickCount: 1, pointerType: "mouse" });
      },
      /** A stylus on the glass: kind is "down", "move" or "up"; force is how hard it presses (0..1). */
      stylus: (kind, x, y, force = 0.5) => s("Input.dispatchMouseEvent", {
        type: { down: "mousePressed", move: "mouseMoved", up: "mouseReleased" }[kind], x, y, button: "left",
        buttons: kind === "up" ? 0 : 1, clickCount: 1, pointerType: "pen", force: kind === "up" ? 0 : force,
      }),
      /** On: a tapped file input opens a chooser that Chrome holds open (no dialog) until setFiles answers it. */
      interceptChooser: (on) => s("Page.setInterceptFileChooserDialog", { enabled: on }),
      /** Puts files into a file input, as if picked in the file chooser. */
      setFiles: async (selector, files) => {
        const { result } = await s("Runtime.evaluate", { expression: `document.querySelector(${JSON.stringify(selector)})` });
        if (!result.objectId) throw new Error("no element " + selector);
        await s("DOM.setFileInputFiles", { files, objectId: result.objectId });
      },
      /** The same, for a file input an expression finds (one inside a frame, say). */
      setFilesIn: async (expression, files) => {
        const { result } = await s("Runtime.evaluate", { expression });
        if (!result.objectId) throw new Error("no element from " + expression);
        await s("DOM.setFileInputFiles", { files, objectId: result.objectId });
      },
      dblTap: async (x, y) => {
        await mouse("mousePressed", x, y, 1); await mouse("mouseReleased", x, y, 1);
        await sleep(60);
        await mouse("mousePressed", x, y, 2); await mouse("mouseReleased", x, y, 2);
      },
      media,
      shot: async (file) => {
        const { data } = await s("Page.captureScreenshot", { format: "png" });
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, Buffer.from(data, "base64"));
      },
      /** What the screen shows while `during` goes on, every frame as it was shown: [{ at (ms since it began), width, height, data }]. */
      film: async (during) => {
        const got = [];
        const on = (msg) => {
          if (msg.sessionId !== sessionId || msg.method !== "Page.screencastFrame") return;
          got.push({ t: msg.params.metadata.timestamp, png: msg.params.data });
          s("Page.screencastFrameAck", { sessionId: msg.params.sessionId }).catch(() => {});
        };
        listeners.add(on);
        await s("Page.startScreencast", { format: "png", everyNthFrame: 1 });
        const t0 = Date.now() / 1000;
        try {
          await during();
        } finally {
          await s("Page.stopScreencast");
          listeners.delete(on);
        }
        return got.map(({ t, png }) => ({ at: Math.round((t - t0) * 1000), ...decodePng(Buffer.from(png, "base64")) }));
      },
      /** The screen as it is drawn, as RGBA pixels in CSS pixels' grid times the device scale. */
      pixels: async () => {
        const { data } = await s("Page.captureScreenshot", { format: "png" });
        return decodePng(Buffer.from(data, "base64"));
      },
      close: () => send("Target.closeTarget", { targetId }).catch(() => {}),
    };
    if (framed) {
      // (Another name for the same computer is another site to the browser.)
      const other = new URL(target);
      other.hostname = "localhost";
      await s("Page.navigate", { url: other.origin + "/empty-page" });
      await sleep(250);
      frame = undefined;
      await s("Runtime.evaluate", { expression: `document.body.innerHTML = ${JSON.stringify(`<iframe src="${target}" allow="clipboard-write" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>`)}` });
      await waitFor("location.hostname === '127.0.0.1' && document.readyState === 'complete'", 9000);
    } else await api.goto(target);
    return api;
  }

  return {
    page,
    close: async () => {
      try { socket.close(); } catch {}
      proc.kill("SIGKILL");
    },
  };
}
