// 구글 드라이브에도 (the owner, 1 January: "구글드라이브에도 연동하면 거기에 되기도하고"; "그 내용을 이따가 드라이브에 또 저장";
// 2 January: "원하는 방마다… 구글드라이브에 저장… 구글드라이브를 다른에이아이가 보고
// 막 그럴 수 있으니까"). The rooms one chose go into 작은 우주 in their own Drive, a folder each, as files
// anybody (and any AI) can open. The account stays the home; this is one more place it lies.
//
// Asked for by itself, after one is in: only `drive.file`, which shows this app the files it made and no others. A page
// without a server of its own gets that leave for an hour at a time. It is renewed without a word where the browser lets
// Google answer inside a frame, and by one press where it does not (Safari).
//
// Nothing in Drive is ever deleted from here, and nothing is said to be there before it was asked for again and found.

import { backTo } from "./google.js";

const KEEP = "drive"; // { on, sub, token, till, seen: { thing: { at, keys } }, savedAt, folder } — this device only
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const QUIET = "q-"; // a way out made in a frame: its way back must not start the whole app in there
export const ROOT = "작은 우주";
const FOLDER = "application/vnd.google-apps.folder";
const BIG = 4 * 1024 * 1024; // (one request takes 5 MB at most)
const fail = (code, message = code) => Object.assign(new Error(message), { code });

const random = () => [...crypto.getRandomValues(new Uint8Array(18))].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha = async (bytes) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");

/** Where Google asks for this leave. quiet: answered at once, without a page, or not at all. */
export function driveAddress(google, { state, nonce, sub = null, quiet = false, loc = location }) {
  const q = new URLSearchParams({ client_id: google.client, redirect_uri: backTo(loc), response_type: "token id_token", scope: "openid " + SCOPE, state, nonce });
  if (sub) q.set("login_hint", sub);
  if (quiet) q.set("prompt", "none");
  return google.urls.auth + "?" + q;
}

/** What an address says that Google sent back with such leave in it: { state, token, till, sub } or { state, error }; null otherwise. */
export function driveAnswer(hash, now = Date.now()) {
  const q = new URLSearchParams(String(hash || "").replace(/^#/, ""));
  const state = q.get("state");
  if (!state) return null;
  if (q.get("error")) return { state, error: q.get("error") };
  const token = q.get("access_token");
  if (!token) return null;
  // (One may say yes to who one is and no to the folder.)
  if (q.get("scope") && !q.get("scope").split(" ").includes(SCOPE)) return { state, error: "access_denied" };
  let said = {};
  try {
    said = JSON.parse(atob(q.get("id_token").split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    // no id in it
  }
  return { state, token, till: now + (Number(q.get("expires_in")) || 3600) * 1000, sub: said.sub || null, nonce: said.nonce || null };
}

/** True in a frame that only carries Google's quiet answer: the app is not started there. */
export const quietFrame = (hash = location.hash, framed = window.parent !== window) => framed && new URLSearchParams(hash.replace(/^#/, "")).get("state")?.startsWith(QUIET) === true;

export class Drive {
  constructor(google, store, { fetchFn = null, now = () => Date.now(), frame = null } = {}) {
    this.google = google;
    this.store = store;
    this.fetchFn = fetchFn || ((...a) => globalThis.fetch(...a));
    this.now = now;
    this.frame = frame || inFrame;
    this.noQuiet = false; // this browser does not let Google answer in a frame
    this.state = { kind: "idle" };
    this.busy = null;
  }

  get kept() {
    return this.store.get(KEEP, null) || {};
  }
  set(fields) {
    this.store.set(KEEP, { ...this.kept, ...fields });
  }
  get on() {
    return !!this.kept.on;
  }
  get fresh() {
    return !!this.kept.token && this.kept.till - this.now() > 60000;
  }

  /** The address to leave for, to ask for it on Google's own page. Its way back is remembered as google.js does (`drive`). */
  leave({ storage = localStorage, loc = location } = {}) {
    const going = { state: "d-" + random(), nonce: random(), back: loc.href, at: this.now(), drive: true };
    storage.setItem("hamkke-google-going", JSON.stringify(going));
    return driveAddress(this.google, { ...going, sub: this.kept.sub, loc });
  }

  /** Google's answer, taken in: true when there is leave now. */
  take(answer, nonce) {
    if (!answer?.token || answer.nonce !== nonce) return false;
    this.set({ on: true, token: answer.token, till: answer.till, sub: answer.sub || this.kept.sub || null });
    return true;
  }

  /** Leave for the next minutes, got without a word if need be; false when it has to be pressed for. */
  async ready() {
    if (!this.on) return false;
    if (this.fresh) return true;
    if (this.noQuiet || !this.kept.sub) return false;
    const state = QUIET + random();
    const nonce = random();
    const answer = driveAnswer(await this.frame(driveAddress(this.google, { state, nonce, sub: this.kept.sub, quiet: true })).catch(() => ""), this.now());
    if (answer?.state === state && this.take(answer, nonce)) return true;
    this.noQuiet = true;
    return false;
  }

  /** No more from now on. What lies in Drive stays there. */
  stop() {
    this.set({ on: false, token: null, till: 0 });
    this.state = { kind: "idle" };
  }

  // ---- Drive itself ----
  async ask(path, { method = "GET", body, headers = {} } = {}) {
    let res;
    try {
      res = await this.fetchFn(/^https?:/.test(path) ? path : this.google.urls.drive + path, { method, body, headers: { Authorization: "Bearer " + this.kept.token, ...headers } });
    } catch (err) {
      throw fail("network", String(err?.message || err));
    }
    if (res.ok) return res;
    const said = await res.json().catch(() => null);
    const why = said?.error?.errors?.[0]?.reason || "http-" + res.status;
    if (res.status === 401) this.set({ token: null, till: 0 });
    throw fail(res.status === 401 ? "again" : why === "storageQuotaExceeded" ? "full" : why === "accessNotConfigured" || why === "SERVICE_DISABLED" ? "off" : why);
  }

  /** Everything this app has in there: by its key → { id, name, mark, size }. */
  async list() {
    const all = new Map();
    let page = "";
    do {
      const q = new URLSearchParams({ q: "trashed=false", pageSize: "1000", spaces: "drive", fields: "nextPageToken,files(id,name,size,appProperties)" });
      if (page) q.set("pageToken", page);
      const got = await (await this.ask("/drive/v3/files?" + q)).json();
      for (const f of got.files || []) {
        const key = f.appProperties?.k;
        if (key && !all.has(key)) all.set(key, { id: f.id, name: f.name, mark: f.appProperties.m || "", size: Number(f.size) || 0 });
      }
      page = got.nextPageToken || "";
    } while (page);
    return all;
  }

  /** A folder by its key, made when there is none; called something else by now, it is renamed. */
  async folder(there, { key: own, name }, parent = null) {
    const key = "folder:" + own;
    const had = there.get(key);
    if (had) {
      if (had.name !== name) await this.ask("/drive/v3/files/" + had.id + "?fields=id", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
      had.name = name;
      return had.id;
    }
    const made = await (await this.ask("/drive/v3/files?fields=id", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, mimeType: FOLDER, appProperties: { k: key }, ...(parent ? { parents: [parent] } : {}) }) })).json();
    there.set(key, { id: made.id, name, mark: "", size: 0 });
    return made.id;
  }

  async put({ key, name, type, bytes, mark, parent, id }) {
    const about = { name, appProperties: { k: key, m: mark }, ...(id ? {} : { parents: [parent] }) };
    const to = "/upload/drive/v3/files" + (id ? "/" + id : "");
    const method = id ? "PATCH" : "POST";
    if (bytes.byteLength > BIG) {
      const way = await this.ask(to + "?uploadType=resumable", { method, headers: { "Content-Type": "application/json", "X-Upload-Content-Type": type }, body: JSON.stringify(about) });
      await this.ask(way.headers.get("Location"), { method: "PUT", body: bytes, headers: { "Content-Type": type } });
      return;
    }
    const cut = "cut" + random();
    await this.ask(to + "?uploadType=multipart", { method, headers: { "Content-Type": "multipart/related; boundary=" + cut },
      body: new Blob([`--${cut}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(about)}\r\n--${cut}\r\nContent-Type: ${type}\r\n\r\n`, bytes, `\r\n--${cut}--`]) });
  }

  /**
   * Brings what is new into Drive, then looks whether all of it is there. things: [{ key, at, name, folder: { key, name }, files: async () =>
   * [{ key, name, type, data (text or bytes; null: not to be had now) }] }]; one whose `at` is what it was the last time is not opened again.
   * onStep(done, all). Resolves with { sent, missing: [names] }.
   */
  async save(things, onStep = () => {}) {
    const there = await this.list();
    const seen = { ...(this.kept.seen || {}) };
    const root = await this.folder(there, { key: "root", name: ROOT });
    const due = new Map(); // key → size it has to be
    const missing = [];
    let sent = 0;
    for (const [i, thing] of things.entries()) {
      onStep(i, things.length);
      const was = seen[thing.key];
      if (was && was.at === thing.at && was.keys.every((k) => there.has(k))) continue;
      let files;
      try {
        files = await thing.files();
      } catch (err) {
        console.warn(err);
        files = null;
      }
      // (It could not be opened now: not said to be there, and asked for the next time.)
      if (!files) {
        missing.push(thing.name);
        continue;
      }
      const parent = await this.folder(there, thing.folder, root);
      // (Something in it that is nowhere to be had now: the rest goes, and it is named as missing.)
      const lacks = files.filter((f) => !f.data);
      missing.push(...lacks.map((f) => f.name));
      files = files.filter((f) => f.data);
      for (const f of files) {
        const bytes = typeof f.data === "string" ? new TextEncoder().encode(f.data) : new Uint8Array(f.data);
        const mark = await sha(bytes);
        const old = there.get(f.key);
        due.set(f.key, { size: bytes.byteLength, thing });
        if (old && old.mark === mark && old.name === f.name) continue;
        await this.put({ ...f, bytes, mark, id: old?.id, parent });
        sent++;
      }
      if (!lacks.length) seen[thing.key] = { at: thing.at, keys: files.map((f) => f.key) };
    }
    onStep(things.length, things.length);
    // Asked for again, as a stranger would: there, and as long as it was sent.
    const now = sent ? await this.list() : there;
    for (const [key, { size, thing }] of due) {
      if (now.get(key)?.size === size) continue;
      delete seen[thing.key];
      if (!missing.includes(thing.name)) missing.push(thing.name);
    }
    const mine = new Set(things.map((t) => t.key));
    for (const k of Object.keys(seen)) if (!mine.has(k)) delete seen[k];
    this.set({ seen, folder: root, ...(missing.length ? {} : { savedAt: this.now() }) });
    return { sent, missing };
  }
}

/** Google's answer in a frame nobody sees: the address it came back with; rejects when it does not come back here. */
function inFrame(address, ms = 9000) {
  return new Promise((resolve, reject) => {
    const el = document.createElement("iframe");
    el.hidden = true;
    el.src = address;
    const end = (fn, v) => { clearInterval(look); clearTimeout(late); el.remove(); fn(v); };
    const late = setTimeout(() => end(reject, fail("late")), ms);
    const look = setInterval(() => {
      let hash = "";
      try {
        hash = el.contentWindow.location.hash;
      } catch {
        return; // still on Google's side
      }
      if (hash.includes("state=")) end(resolve, hash);
    }, 60);
    document.body.append(el);
  });
}
