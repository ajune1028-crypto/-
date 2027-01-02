// What moves in the app, compared with an earlier version of it (the owner, 26 December: "애니메이션이 막 변질되면 안 된다, 사라지고").
//   node tools/moves.mjs [commit]     (default: the last commit)
// Lists what was taken away or changed: @keyframes in the styles, the rules that run them, and in the scripts every
// element.animate(…) and the constants that time a movement. Each line is to be one the owner asked for, or put back.

import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";

const from = process.argv[2] || "HEAD";
const git = (...args) => { try { return execFileSync("git", args, { encoding: "utf8", maxBuffer: 64e6, stdio: ["ignore", "pipe", "ignore"] }); } catch { return ""; } };
const files = [...new Set([...git("ls-tree", "-r", "--name-only", from, "src").split("\n"), ...readdirSync("src", { recursive: true }).map((f) => "src/" + f)])].filter((f) => /\.(js|css)$/.test(f));
const now = (f) => { try { return readFileSync(f, "utf8"); } catch { return ""; } };

/** The moves of one file: name → what it is. */
function moves(file, text) {
  const out = new Map();
  if (file.endsWith(".css")) {
    for (const m of text.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g)) out.set("@keyframes " + m[1], m[2].replace(/\s+/g, " ").trim());
    for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const runs = [...m[2].matchAll(/(?:^|;)\s*(animation(?:-[\w]+)?|transition)\s*:\s*([^;]+)/g)].map((r) => r[1] + ": " + r[2].trim());
      const who = m[1].replace(/\/\*[^]*?\*\//g, "").replace(/\s+/g, " ").trim();
      if (runs.length && !/^(from|to|[\d.]+%)/.test(who)) out.set(who, runs.join("; "));
    }
  } else {
    let n = 0;
    for (const m of text.matchAll(/\.animate\(([^\n]{0,240})/g)) out.set("animate " + m[1].slice(0, 70), m[1]), n++;
    for (const m of text.matchAll(/^(?:export )?const ([A-Z_]+(?:_MS|_S)?) = ([^;\n]*(?:cubic-bezier|duration)[^;\n]*|[\d.]+);/gm)) if (/MS$|SETTLE|LIVELY|PACE|STANDS|IN$|OUT$|EASE/.test(m[1])) out.set("const " + m[1], m[2]);
  }
  return out;
}

let gone = 0;
let other = 0;
for (const file of files) {
  const was = moves(file, git("show", from + ":" + file));
  const is = moves(file, now(file));
  for (const [name, what] of was) {
    if (!is.has(name)) { gone++; console.log("없어짐 " + file + " | " + name.slice(0, 150)); }
    else if (is.get(name) !== what) { other++; console.log("바뀜   " + file + " | " + name.slice(0, 90) + "\n         전: " + what.slice(0, 130) + "\n         후: " + is.get(name).slice(0, 130)); }
  }
}
console.log(`없어진 것 ${gone} · 바뀐 것 ${other} (${from} 뒤)`);
