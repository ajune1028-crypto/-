// Puts dist/ on Firebase Hosting by its REST API (no firebase-tools): node tools/host.mjs <site>
// HOST_TOKEN is a short-lived access token (the workflow gets one without any stored key).
// Steps: https://firebase.google.com/docs/hosting/api-deploy
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { pathToFileURL } from "node:url";

/** The app is for whoever knows its address: search engines are asked to stay away, and a new version is seen at once. */
export const CONFIG = {
  headers: [
    { glob: "**", headers: { "Cache-Control": "no-cache", "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" } },
  ],
};

export async function host(site, dir, token, { api = "https://firebasehosting.googleapis.com/v1beta1", fetchFn = fetch } = {}) {
  const ask = async (method, url, body, type = "application/json") => {
    const res = await fetchFn(url, { method, headers: { authorization: "Bearer " + token, "content-type": type }, body: body === undefined ? undefined : type === "application/json" ? JSON.stringify(body) : body });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${new URL(url).pathname}: ${res.status} ${text.slice(0, 400)}`);
    return text && type === "application/json" ? JSON.parse(text) : null;
  };
  const files = {};
  const bytes = new Map();
  for (const name of (await readdir(dir)).sort()) {
    const zipped = gzipSync(await readFile(join(dir, name)), { level: 9 });
    const hash = createHash("sha256").update(zipped).digest("hex");
    files["/" + name] = hash;
    bytes.set(hash, zipped);
  }
  if (!files["/index.html"]) throw new Error("no index.html in " + dir);
  const version = await ask("POST", `${api}/sites/${site}/versions`, { config: CONFIG });
  const want = await ask("POST", `${api}/${version.name}:populateFiles`, { files });
  for (const hash of want.uploadRequiredHashes || []) await ask("POST", `${want.uploadUrl}/${hash}`, bytes.get(hash), "application/octet-stream");
  await ask("PATCH", `${api}/${version.name}?update_mask=status`, { status: "FINALIZED" });
  await ask("POST", `${api}/sites/${site}/releases?versionName=${encodeURIComponent(version.name)}`, {});
  return Object.keys(files);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const site = process.argv[2];
  if (!site || !process.env.HOST_TOKEN) throw new Error("usage: HOST_TOKEN=… node tools/host.mjs <site>");
  console.log("put up:", (await host(site, "dist", process.env.HOST_TOKEN)).join(" "));
}
