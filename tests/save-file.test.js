// "저장했어요" only when it is (the owner, 26 December: "자꾸 눈속임 할래?"; 31 December: "막 저장안돼고").
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { saveFile, savedWords } from "../src/ui/save-file.js";
import { packM4a, soundTrack } from "../src/audio/mp4.js";
import { takeBytes } from "../src/ui/my-sounds.js";
import { encodeAdpcm } from "../src/audio/adpcm.js";
import { decodeWav } from "../src/audio/wav.js";

const png = new File([new Uint8Array(9)], "그림.png", { type: "image/png" });
const page = (over) => ({ framed: true, share: null, download: () => { throw new Error("no download here"); }, ...over });

test("the page's own way of saving tells how it went, and only 'saved' is called saved", async () => {
  const asked = [];
  const ok = { save: async (r) => { asked.push(r.filename); return { status: "saved" }; } };
  assert.equal(await saveFile(png, page({ downloads: ok })), "saved");
  assert.deepEqual(asked, ["그림.png"]);
  const no = (code) => ({ save: async () => { throw { code, message: "" }; } });
  assert.equal(await saveFile(png, page({ downloads: no("declined") })), "declined");
  assert.equal(await saveFile(png, page({ downloads: no("host_unavailable") })), "elsewhere");
  assert.equal(await saveFile(png, page({ downloads: no("rejected_extension") })), "failed");
  assert.equal(await saveFile(png, page({ downloads: no("rate_limited") })), "busy");
});

test("inside a page that cannot save, nothing is pretended; on a page of its own the browser takes it", async () => {
  assert.equal(await saveFile(png, page({ downloads: null })), "elsewhere");
  let took = null;
  assert.equal(await saveFile(png, { framed: false, downloads: null, share: null, download: (f) => { took = f.name; } }), "handed");
  assert.equal(took, "그림.png");
  assert.equal(await saveFile(png, { framed: false, share: async () => {}, download: () => { throw 1; } }), "shared");
  assert.equal(await saveFile(png, { framed: false, share: async () => { throw Object.assign(new Error(), { name: "AbortError" }); }, download: () => { throw 1; } }), "declined");
});

test("what is said: 저장했어요 for saved alone", () => {
  assert.match(savedWords("saved", "녹음을"), /^녹음을 저장했어요/);
  for (const how of ["declined", "shared"]) assert.equal(savedWords(how, "녹음을"), "");
  for (const how of ["elsewhere", "failed", "busy", "handed"]) assert.ok(savedWords(how, "녹음을") && !/저장했어요/.test(savedWords(how, "녹음을")), how);
});

test("a take's frames become a plain .m4a a phone can play", () => {
  const dir = mkdtempSync(join(tmpdir(), "m4a-"));
  try { execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=440:d=1:r=48000", "-c:a", "aac", join(dir, "a.m4a")]); } catch { return; }
  const from = new Uint8Array(readFileSync(join(dir, "a.m4a")));
  const t = soundTrack(from);
  const frames = t.samples.map(([at, size]) => from.slice(at, at + size));
  const out = packM4a({ codec: "aac", frames, frameLength: 1024, rate: 48000, channels: 1, setup: t.asc.bytes.slice() });
  assert.deepEqual(soundTrack(out).samples.length, frames.length);
  writeFileSync(join(dir, "b.m4a"), out);
  const told = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,sample_rate,channels:format=duration", "-of", "csv=p=0", join(dir, "b.m4a")]).toString();
  assert.match(told, /aac,48000,1/);
  execFileSync("ffmpeg", ["-v", "error", "-xerror", "-i", join(dir, "b.m4a"), "-f", "null", "-"]);
});

test("a take this phone keeps in the small form is handed out as a sound others can play", async () => {
  const tone = Float32Array.from({ length: 16000 }, (_, i) => 0.3 * Math.sin(i / 9));
  const small = encodeAdpcm(tone, 16000);
  const app = { blobs: { get: async () => ({ type: "audio/adpcm", data: small.buffer.slice(small.byteOffset, small.byteOffset + small.byteLength) }) } };
  const got = await takeBytes(app, "b1");
  assert.equal(got.type, "audio/wav");
  assert.ok(Math.abs(decodeWav(got.data).channels[0].length - 16000) < 20);
});
