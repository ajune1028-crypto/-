// Putting the app up at its own address: only what changed is sent, and nothing goes live before all of it is there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { host } from "../tools/host.mjs";

async function folder() {
  const dir = await mkdtemp(join(tmpdir(), "host-"));
  await writeFile(join(dir, "index.html"), "<!doctype html>집");
  await writeFile(join(dir, "sw.js"), "//");
  return dir;
}
const answer = (body, status = 200) => new Response(JSON.stringify(body), { status });

test("the files that are asked for are sent, then closed, then shown", async () => {
  const asked = [];
  const fetchFn = async (url, { method, body, headers }) => {
    assert.equal(headers.authorization, "Bearer T");
    asked.push(method + " " + url.replace("https://api", ""));
    if (url.endsWith("/versions")) return answer({ name: "sites/home/versions/1" });
    if (url.endsWith(":populateFiles")) return answer({ uploadUrl: "https://api/up", uploadRequiredHashes: [JSON.parse(body).files["/index.html"]] });
    if (url.includes("/up/")) { assert.equal(gunzipSync(body).toString(), "<!doctype html>집"); return new Response(""); }
    return answer({});
  };
  assert.deepEqual(await host("home", await folder(), "T", { api: "https://api", fetchFn }), ["/index.html", "/sw.js"]);
  assert.deepEqual(asked.map((a) => a.replace(/up\/[0-9a-f]{64}$/, "up/HASH")), [
    "POST /sites/home/versions", "POST /sites/home/versions/1:populateFiles", "POST /up/HASH",
    "PATCH /sites/home/versions/1?update_mask=status", "POST /sites/home/releases?versionName=sites%2Fhome%2Fversions%2F1",
  ]);
});

test("a file that could not be sent stops it: what is up stays up", async () => {
  const asked = [];
  const fetchFn = async (url, { method, body }) => {
    asked.push(method);
    if (url.endsWith("/versions")) return answer({ name: "sites/home/versions/1" });
    if (url.endsWith(":populateFiles")) return answer({ uploadUrl: "https://api/up", uploadRequiredHashes: Object.values(JSON.parse(body).files) });
    return answer({ error: "no" }, 503);
  };
  await assert.rejects(host("home", await folder(), "T", { api: "https://api", fetchFn }), /503/);
  assert.deepEqual(asked, ["POST", "POST", "POST"]);
});
