// A stand-in for Google's sign-in page and Firebase's account service, as much as sync/google.js uses: /auth sends the
// page back with a signed-looking token for whoever is chosen (setPerson), /idp takes it for a lasting sign-in, /token
// renews. Hooks: setPerson(id | null = says no), setDown(true), closeAccount(id), shortLived(ms).
import { createServer } from "node:http";
import { createHash } from "node:crypto";

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");

export async function startFakeGoogle() {
  let person = "gPerson1";
  let down = false;
  let life = 3600000;
  const closed = new Set();
  const asked = [];
  const server = createServer((req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS") return void res.writeHead(204).end();
    if (down) return void req.socket.destroy();
    const url = new URL(req.url, "http://x");
    const say = (status, body) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
    if (url.pathname === "/auth") {
      const q = url.searchParams;
      asked.push(Object.fromEntries(q));
      const back = new URLSearchParams({ state: q.get("state") });
      if (person) back.set("id_token", ["h", b64({ iss: "https://accounts.google.com", sub: person, aud: q.get("client_id"), nonce: q.get("nonce") }), "s"].join("."));
      else back.set("error", "access_denied");
      return void res.writeHead(302, { Location: q.get("redirect_uri") + "#" + back }).end();
    }
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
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
    url: `http://127.0.0.1:${server.address().port}`, asked,
    setPerson: (p) => { person = p; }, setDown: (v) => { down = v; }, closeAccount: (id) => closed.add(id), shortLived: (ms) => { life = ms; },
    close: () => { server.closeAllConnections?.(); return new Promise((r) => server.close(() => r())); },
  };
}
