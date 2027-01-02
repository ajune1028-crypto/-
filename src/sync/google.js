// 구글 계정 (the owner, 10 December: "구글 계정을 연동시키면 지웠다가 깔았을 때 그 계정으로 다시 로그인하면 그 기록이 남게";
// 1 January: "우선 로컬로 되다가… 그계정에 저장이되는식으로… 어디서든 그걸로 들어오고 구글계정이 그걸 가지고 있는식").
//
// It is the way in (2 January: "구글그거 안하면 못하게 하장", ui/gate.js). One who links an account has the key to
// their home (나의 고유 코드) kept under it, where only that account can read it (sync/firebase.js myKey), so any
// screen that signs in with it finds the home whole (sync/know-me.js).
//
// No library. The page goes to Google and comes back with a signed token in the address (OpenID Connect); Firebase
// gives the person's id and a lasting key for it. Only `openid` is asked for: who it is, as an opaque number. No
// name, no address, no picture ("개인 정보 하나도 안 빼 가는데").

const PENDING = "hamkke-google-going"; // the way out, until the way back
const ACCOUNT = "account";
const GOOGLE = { auth: "https://accounts.google.com/o/oauth2/v2/auth", idp: "https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp", token: "https://securetoken.googleapis.com/v1/token", drive: "https://www.googleapis.com" };
const LATE_MS = 20 * 60 * 1000;
const fail = (code, message = code) => Object.assign(new Error(message), { code });

/**
 * What the build names (<meta name="hamkke-google" content="API_KEY CLIENT_ID">), or a test's stand-in on this machine
 * (its plain address). Anything else is null. Neither value is a secret: both are in every page that signs in.
 */
export function googleFrom(text) {
  const t = String(text || "").trim();
  if (/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(t)) return { key: "test", client: "test", urls: { auth: t + "/auth", idp: t + "/idp", token: t + "/token", drive: t } };
  const m = /^([\w-]{20,60}) ([\w-]+\.apps\.googleusercontent\.com)$/.exec(t);
  return m ? { key: m[1], client: m[2], urls: GOOGLE } : null;
}

const random = () => [...crypto.getRandomValues(new Uint8Array(18))].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (text) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");
function claims(token) {
  try {
    return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    return {};
  }
}

/** Where Google sends the page back: the app's own address, plain. */
export const backTo = (loc) => loc.origin + loc.pathname.replace(/index\.html$/, "");

/** Leaves for Google. Returns the address to go to; the way back is remembered under its `state`. */
export async function leaveFor(google, { storage = localStorage, loc = location, now = Date.now() } = {}) {
  const going = { state: random(), nonce: random(), back: loc.href, at: now };
  storage.setItem(PENDING, JSON.stringify(going));
  const q = new URLSearchParams({
    client_id: google.client, redirect_uri: backTo(loc), response_type: "id_token", scope: "openid",
    state: going.state, nonce: await sha256(going.nonce), prompt: "select_account",
  });
  return google.urls.auth + "?" + q;
}

/**
 * At the very start: whether this page is coming back from Google. Returns null (it is not), or
 * { back, token, nonce } / { back, error }. The address is given back to what it was by the caller.
 */
export function arriving({ storage = null, hash = location.hash, now = Date.now() } = {}) {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const state = q.get("state");
  if (!state || !(q.get("id_token") || q.get("error"))) return null;
  let going = null;
  try {
    storage ||= localStorage;
    going = JSON.parse(storage.getItem(PENDING));
    storage.removeItem(PENDING);
  } catch {
    // no storage: nothing of ours was on its way
  }
  // Not one this page sent off (a made-up link with somebody else's token in it): nothing is done with it.
  if (!going || going.state !== state || now - going.at > LATE_MS) return { back: null, error: "stale" };
  // Leave for the Drive, not a way in (sync/drive.js reads it).
  if (going.drive) return { back: going.back, drive: hash, nonce: going.nonce };
  if (q.get("error")) return { back: going.back, error: q.get("error") };
  return { back: going.back, token: q.get("id_token"), nonce: going.nonce };
}

export class GoogleAccount {
  constructor(google, store, { fetchFn = null, now = () => Date.now(), timeoutMs = 12000 } = {}) {
    this.google = google;
    this.store = store;
    this.fetchFn = fetchFn || ((...a) => globalThis.fetch(...a));
    this.now = now;
    this.timeoutMs = timeoutMs;
    this.asking = null;
  }

  /** The id of whoever is linked here, or null. */
  get who() {
    return this.store.get(ACCOUNT, null)?.who || null;
  }

  async post(url, body, type) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      const res = await this.fetchFn(url + "?key=" + encodeURIComponent(this.google.key), { method: "POST", headers: { "Content-Type": type }, body, signal: ctrl.signal });
      const said = await res.json().catch(() => null);
      if (!res.ok) throw fail(String(said?.error?.message || said?.error || "http-" + res.status).split(/[\s:]/)[0]);
      return said;
    } catch (err) {
      throw err?.code && typeof err.code === "string" ? err : fail("network", String(err?.message || err));
    } finally {
      clearTimeout(timer);
    }
  }

  /** The token Google gave becomes a lasting sign-in on this device. Resolves with the person's id. */
  async enter({ token, nonce, back }) {
    if (claims(token).nonce !== (await sha256(nonce))) throw fail("nonce");
    const ask = (extra) => this.post(this.google.urls.idp, JSON.stringify({
      postBody: new URLSearchParams({ id_token: token, providerId: "google.com", ...extra }).toString(),
      requestUri: back, returnSecureToken: true, returnIdpCredential: false,
    }), "application/json");
    const got = await ask({ nonce });
    if (!got?.localId || !got.refreshToken) throw fail("no-account");
    this.keep(got.localId, got.refreshToken, got.idToken, got.expiresIn);
    return got.localId;
  }

  keep(who, refresh, id, seconds) {
    this.store.set(ACCOUNT, { who, refresh, id, till: this.now() + (Number(seconds) || 3600) * 1000 });
  }

  /** A token good for the next minutes, or null when nobody is linked. */
  async token() {
    const a = this.store.get(ACCOUNT, null);
    if (!a) return null;
    if (a.id && a.till - this.now() > 120000) return a.id;
    if (a.lost) throw fail("sign-in-again");
    this.asking ||= this.post(this.google.urls.token, new URLSearchParams({ grant_type: "refresh_token", refresh_token: a.refresh }).toString(), "application/x-www-form-urlencoded")
      .then((got) => {
        // (Let go of, or another one linked, while this was on its way.)
        if (this.who !== a.who) return null;
        this.keep(a.who, got.refresh_token || a.refresh, got.id_token, got.expires_in);
        return got.id_token;
      }, (err) => {
        // Google no longer knows this sign-in (the password changed, the account was closed): it is asked for again.
        if (/^(TOKEN_EXPIRED|USER_DISABLED|USER_NOT_FOUND|INVALID_REFRESH_TOKEN)$/.test(err.code)) this.store.set(ACCOUNT, { ...a, id: null, till: 0, lost: true });
        throw err;
      })
      .finally(() => { this.asking = null; });
    return this.asking;
  }

  /** The sign-in ran out and has to be done again by hand. */
  get lost() {
    return !!this.store.get(ACCOUNT, null)?.lost;
  }

  /** This device lets go of the account. What is here stays here; what the account has stays there. */
  leave() {
    this.store.set(ACCOUNT, null);
  }
}

// One browser, two people: the home kept here belongs to one account. When another account signs in, it gets a space
// of its own on this device (nothing of the one goes into the other), and each finds its own again.
// `base`: where this device keeps the first home ("hamkke:"); another's lies under "hamkke:@<who>:".
export function spaceNow(storage, base = "hamkke:") {
  try {
    const who = JSON.parse(storage.getItem(base + "space"));
    return who ? `${base}@${who}:` : base;
  } catch {
    return base;
  }
}
/** Out of an account's own space, back to what this browser had before it: true when there was one to leave. */
export function leaveSpace(storage, base = "hamkke:") {
  if (spaceNow(storage, base) === base) return false;
  storage.setItem(base + "space", "null");
  return true;
}
/** Into a space of its own by name ("guest", "code-…"); returns where it lies. */
export function goToSpace(storage, name, base = "hamkke:") {
  storage.setItem(base + "space", JSON.stringify(name));
  return spaceNow(storage, base);
}
/**
 * The space `who` belongs in here: the one whose home is theirs, or nobody's yet; else one of their own. `apart`: what
 * is here is nobody's yet, and is not to go into theirs (somebody else's computer).
 */
export function spaceFor(storage, who, { base = "hamkke:", apart = false } = {}) {
  const read = (key) => {
    try {
      return JSON.parse(storage.getItem(base + key));
    } catch {
      return null;
    }
  };
  const main = read("meKnown")?.who || null;
  const own = read(`@${who}:meKnown`) || read(`@${who}:account`);
  const mine = main === who || (!main && !apart && !own);
  storage.setItem(base + "space", JSON.stringify(mine ? null : who));
  return spaceNow(storage, base);
}
