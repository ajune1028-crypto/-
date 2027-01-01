// A stand-in for Google's sign-in page and Firebase's account service, as much as sync/google.js uses: /auth sends the
// page back with a signed-looking token for whoever is chosen (setPerson), /idp takes it for a lasting sign-in, /token
// renews; and for Drive's files as sync/drive.js uses them (drive: id → { name, parents, appProperties, type, bytes }). Hooks: setPerson(id | null = says no), setDown(true), closeAccount(id), shortLived(ms), noDrive(true: says no to the folder), noQuiet(true: does not answer without a page), full(true).
import { createServer } from "node:http";
import { createHash } from "node:crypto";

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");

export async function startFakeGoogle() {
  let person = "gPerson1";
  let down = false;
  let life = 3600000;
  const closed = new Set();
  const asked = [];
  const drive = new Map();
  let [noDrive, noQuiet, full, made] = [false, false, false, 0];
  const sessions = new Map();
  function driveAsked(req, url, body, say, res) {
    const no = (status, reason) => say(status, { error: { errors: [{ reason }] } });
    const [, who, till] = /^Bearer drive\.([^.]+)\.(\d+)$/.exec(req.headers.authorization || "") || [];
    if (!who || Number(till) < Date.now()) return no(401, "authError");
    const id = /files\/([^/?]+)$/.exec(url.pathname)?.[1];
    const keep = (at, about, type, bytes) => {
      if (full && bytes?.length) return no(403, "storageQuotaExceeded");
      const to = at || "f" + ++made;
      const was = drive.get(to) || { who };
      drive.set(to, { ...was, ...about, appProperties: { ...was.appProperties, ...about.appProperties }, ...(bytes ? { type, bytes } : { type: about.mimeType }) });
      return say(200, { id: to });
    };
    if (url.searchParams.get("session")) {
      const s = sessions.get(url.searchParams.get("session"));
      return keep(s.id, s.about, req.headers["content-type"], body);
    }
    if (req.method === "GET") return say(200, { files: [...drive].filter(([, f]) => f.who === who).map(([i, f]) => ({ id: i, name: f.name, size: f.bytes && String(f.bytes.length), appProperties: f.appProperties })) });
    const way = url.searchParams.get("uploadType");
    if (way === "resumable") {
      const s = "s" + ++made;
      sessions.set(s, { id, about: JSON.parse(body) });
      return void res.writeHead(200, { Location: `http://${req.headers.host}/upload/drive/v3/files?session=${s}` }).end();
    }
    if (way === "multipart") {
      const cut = Buffer.from("--" + /boundary=(.*)$/.exec(req.headers["content-type"])[1]);
      const second = body.indexOf(cut, cut.length);
      const headEnd = body.indexOf("\r\n\r\n", second);
      const about = JSON.parse(body.subarray(body.indexOf("\r\n\r\n") + 4, second - 2));
      return keep(id, about, /Content-Type: (.*)/.exec(body.subarray(second, headEnd).toString())[1], body.subarray(headEnd + 4, body.lastIndexOf(cut) - 2));
    }
    return keep(id, JSON.parse(body));
  }
  const server = createServer((req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Upload-Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT");
    res.setHeader("Access-Control-Expose-Headers", "Location");
    if (req.method === "OPTIONS") return void res.writeHead(204).end();
    if (down) return void req.socket.destroy();
    const url = new URL(req.url, "http://x");
    const say = (status, body) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
    if (url.pathname === "/auth") {
      const q = url.searchParams;
      asked.push(Object.fromEntries(q));
      const back = new URLSearchParams({ state: q.get("state") });
      const forDrive = q.get("response_type").includes("token id_token");
      if (q.get("prompt") === "none" && noQuiet) back.set("error", "interaction_required");
      else if (person) back.set("id_token", ["h", b64({ iss: "https://accounts.google.com", sub: person, aud: q.get("client_id"), nonce: q.get("nonce") }), "s"].join("."));
      else back.set("error", "access_denied");
      if (forDrive && back.get("id_token")) {
        back.set("access_token", `drive.${person}.${Date.now() + life}`);
        back.set("expires_in", String(life / 1000));
        back.set("scope", noDrive ? "openid" : "openid https://www.googleapis.com/auth/drive.file");
      }
      return void res.writeHead(302, { Location: q.get("redirect_uri") + "#" + back }).end();
    }
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const all = Buffer.concat(chunks);
      if (/^\/(upload\/)?drive\//.test(url.pathname)) return void driveAsked(req, url, all, say, res);
      const raw = all.toString("utf8");
      const until = Date.now() + life;
      if (url.pathname === "/idp") {
        const post = new URLSearchParams(JSON.parse(raw).postBody);
        const said = JSON.parse(Buffer.from(post.get("id_token").split(".")[1], "base64url").toString());
        if (said.nonce !== createHash("sha256").update(post.get("nonce") || "").digest("hex")) return say(400, { error: { message: "MISSING_OR_INVALID_NONCE : no" } });
        return say(200, { localId: said.sub, idToken: `id.${said.sub}.${until}`, refreshToken: "again." + said.sub, expiresIn: String(life / 1000) });
      }
      if (url.pathname === "/token") {
        const who = (new URLSearchParams(raw).get("refresh_token") || "").replace("again.", "");
        if (closed.has(who)) return say(400, { error: { message: "USER_DISABLED" } });
        return say(200, { id_token: `id.${who}.${until}`, refresh_token: "again." + who, expires_in: String(life / 1000), user_id: who });
      }
      say(404, {});
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return {
    url: `http://127.0.0.1:${server.address().port}`, asked, drive, noDrive: (v) => { noDrive = v; }, noQuiet: (v) => { noQuiet = v; }, full: (v) => { full = v; },
    setPerson: (p) => { person = p; }, setDown: (v) => { down = v; }, closeAccount: (id) => closed.add(id), shortLived: (ms) => { life = ms; },
    close: () => { server.closeAllConnections?.(); return new Promise((r) => server.close(() => r())); },
  };
}
