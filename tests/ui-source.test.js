// Checks on the screens' source that a scenario would only catch on the one screen it opens.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";

const ui = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "ui");

/** The arguments of a call as written, split at their own commas (not those inside brackets or strings). */
function argsOf(s, from) {
  let depth = 1, j = from, q = null;
  while (j < s.length && depth) {
    const c = s[j];
    if (q) { if (c === "\\") j++; else if (c === q) q = null; }
    else if (c === '"' || c === "'" || c === "`") q = c;
    else if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
    j++;
  }
  const body = s.slice(from, j - 1);
  const out = [];
  let cur = "", d = 0;
  q = null;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (q) { cur += c; if (c === "\\") { cur += body[++i]; } else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === "`") { q = c; cur += c; continue; }
    if ("([{".includes(c)) d++;
    if (")]}".includes(c)) d--;
    if (c === "," && d === 0) { out.push(cur); cur = ""; } else cur += c;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

/** The text of an argument outside its brackets and strings. */
function outside(arg) {
  let flat = "", d = 0, q = null;
  for (const c of arg) {
    if (q) { if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === "`") { q = c; continue; }
    if ("([{".includes(c)) d++;
    if (d === 0) flat += c;
    if (")]}".includes(c)) d--;
  }
  return flat;
}

test("no screen hands replaceChildren a value that can be false or null (the browser writes it out as the word)", () => {
  const found = [];
  for (const file of readdirSync(ui).filter((f) => f.endsWith(".js"))) {
    const s = readFileSync(join(ui, file), "utf8");
    for (const m of s.matchAll(/\.replaceChildren\(/g)) {
      for (const a of argsOf(s, m.index + m[0].length)) {
        const arg = a.trim();
        if (arg.startsWith("...")) continue;
        const flat = outside(arg);
        if (flat.includes("&&") || (flat.includes("?") && /:\s*null\s*$/.test(arg))) found.push(`${file}:${s.slice(0, m.index).split("\n").length}: ${arg.slice(0, 60)}`);
      }
    }
  }
  assert.deepEqual(found, [], "use mount(), which leaves out empty values");
});

test("no line is drawn as dots of a part of a pixel (each is worked out one by one, hundreds of thousands a card)", () => {
  const css = readFileSync(join(ui, "theme.css"), "utf8");
  const tiny = [...css.matchAll(/stroke-dasharray:\s*([^;}]+)/g)].filter(([, v]) => v.trim() !== "none" && !/animation|var\(/.test(v))
    .filter(([, v]) => { const parts = v.trim().split(/[\s,]+/).map(parseFloat); return parts.reduce((a, b) => a + b, 0) < 1; });
  assert.deepEqual(tiny.map((m) => m[0]), []);
});

test("no file uses a name of another file it has not brought in (an unused import taken out by mistake broke six screens)", () => {
  const src = join(ui, "..");
  const files = [];
  (function walk(dir) {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(dir, e.name));
      else if (e.name.endsWith(".js")) files.push(join(dir, e.name));
    }
  })(src);
  const plain = (s) => s.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1 ");
  const text = new Map(files.map((f) => [f, plain(readFileSync(f, "utf8"))]));
  const exported = new Set();
  for (const s of text.values()) for (const m of s.matchAll(/export (?:async )?(?:function|class|const|let) ([\w$]+)/g)) exported.add(m[1]);
  const lost = [];
  for (const [f, s] of text) {
    const mine = new Set();
    for (const m of s.matchAll(/import \{([^}]*)\}/g)) for (const n of m[1].split(",")) mine.add(n.split(" as ").at(-1).trim());
    const body = s.replace(/import \{[^}]*\} from "[^"]+";/g, " ").replaceAll("...", " ");
    for (const n of exported) {
      if (mine.has(n)) continue;
      const word = n.replaceAll("$", "\\$");
      const used = new RegExp(`(?<![\\w$.])${word}(?=\\()`).test(body) || (/^[A-Z][A-Z0-9_]+$/.test(n) && new RegExp(`(?<![\\w$.])${word}(?![\\w$:])`).test(body));
      const declared = used && new RegExp(`(?:function|class|const|let|var|async)\\s+${word}\\b|(?:const|let)\\s*[\\[{][^;=]*\\b${word}\\b|[(,{]\\s*${word}\\s*(?:=[^=>]|[,)}])|^\\s*(?:async\\s+)?${word}\\([^)]*\\)\\s*\\{|\\b${word}\\s*=>`, "m").test(body);
      if (used && !declared) lost.push(`${f.slice(src.length + 1)}: ${n}`);
    }
  }
  assert.deepEqual(lost, []);
});

test("every source file can be read by the browser at all (a name declared twice stops the whole app)", async () => {
  const src = join(ui, "..");
  const files = readdirSync(src, { recursive: true }).map(String).filter((f) => f.endsWith(".js"));
  const wrong = [];
  const next = async () => {
    for (let f = files.pop(); f; f = files.pop()) {
      await new Promise((done) => execFile(process.execPath, ["--check", join(src, f)], (error, _out, err) => {
        if (error) wrong.push(f + ": " + (err.match(/SyntaxError.*/) || [err.slice(0, 120)])[0]);
        done();
      }));
    }
  };
  await Promise.all([next(), next(), next(), next()]);
  assert.deepEqual(wrong, []);
});

// A name brought in from a module that does not give it stops the whole page from opening, and neither the linter nor the
// bundler says so (26 December: a renamed helper, twice in one evening).
test("every name brought in from another module is there", async () => {
  const { readdirSync, readFileSync, existsSync } = await import("node:fs");
  const { dirname, join, resolve } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
  const files = readdirSync(root, { recursive: true }).filter((f) => f.endsWith(".js")).map((f) => join(root, f));
  const given = new Map(files.map((f) => {
    const src = readFileSync(f, "utf8");
    return [f, new Set([...src.matchAll(/^export (?:async )?(?:function\*?|class|const|let) ([\w$]+)/gm)].map((m) => m[1]))];
  }));
  const wrong = [];
  for (const f of files) {
    for (const m of readFileSync(f, "utf8").matchAll(/^import \{([^}]*)\} from "(\.[^"]+)";/gm)) {
      const from = resolve(dirname(f), m[2]);
      if (!existsSync(from)) { wrong.push(`${f.slice(root.length + 1)}: no ${m[2]}`); continue; }
      for (const name of m[1].split(",").map((n) => n.trim().split(/\s+as\s+/)[0]).filter(Boolean)) if (!given.get(from)?.has(name)) wrong.push(`${f.slice(root.length + 1)}: ${name} is not in ${m[2]}`);
    }
  }
  assert.deepEqual(wrong, []);
});

// The phone drew its own grey bar down the home's middle line while a list moved (the owner, 2 January: "검정 뭐시기 얼룩있는 버그").
test("the home's lists scroll without the phone's own bar", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../src/ui/theme.css", import.meta.url), "utf8");
  assert.match(css, /\.half-scroll \{[^}]*scrollbar-width: none;/);
  assert.match(css, /\.half-scroll::-webkit-scrollbar \{ display: none; \}/);
});
