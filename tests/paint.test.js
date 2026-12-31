import test from "node:test";
import assert from "node:assert/strict";
import {
  PALETTE, INK, PAPER, memberColor, hexToOklch, oklchToHex, contrast, mixColors,
  splitWords, paintFor, paintCss, hsvToHex, hexToHsv, rememberColor, clearTone, playTone, personColor,
} from "../src/core/paint.js";

const THEMES = ["light", "dark"];
const hueGap = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

/** Visible chars for a string; `who` maps each index to an author, ids rise with `order`. */
function chars(text, who = () => "A", order = (i) => i + 1) {
  return [...text].map((v, i) => ({ id: order(i) + "@x", v, by: who(i), at: 0 }));
}
const opts = (over = {}) => ({
  color: (by) => ({ A: "#aa0000", B: "#0000aa", C: "#00aa00", D: "#aaaa00" })[by],
  level: 0, colors: true, mixing: true, ink: "#111111", theme: "light", ...over,
});

test("every palette colour reads at 4.5:1 on paper, light and dark", () => {
  assert.equal(PALETTE.length, 8);
  for (const theme of THEMES) {
    for (let i = 0; i < 8; i++) assert.ok(contrast(memberColor(i, theme), PAPER[theme]) >= 4.5, `${theme} ${i}`);
    assert.ok(contrast(INK[theme], PAPER[theme]) >= 7);
  }
});

test("palette colours are at least 30 degrees of hue apart and wrap after eight", () => {
  for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) assert.ok(hueGap(PALETTE[i].h, PALETTE[j].h) >= 30, `${i} ${j}`);
  assert.equal(memberColor(8, "light"), memberColor(0, "light"));
});

test("hex ↔ oklch round-trips within 1/255", () => {
  for (const hex of ["#000000", "#ffffff", "#d83a34", "#2f6fde", "#e5b800", "#3aa57a", "#808080"]) {
    const { l, c, h } = hexToOklch(hex);
    const back = oklchToHex(l, c, h);
    for (let k = 1; k < 7; k += 2) assert.ok(Math.abs(parseInt(hex.slice(k, k + 2), 16) - parseInt(back.slice(k, k + 2), 16)) <= 1, hex + " " + back);
  }
});

test("red and blue mix to purple, blue and yellow mix to green", () => {
  const purple = hexToOklch(mixColors(["#d83a34", "#2f6fde"], "light")).h;
  assert.ok(purple >= 280 && purple <= 345, "purple hue " + purple);
  const green = hexToOklch(mixColors(["#2f6fde", "#e5b800"], "light")).h;
  assert.ok(green >= 125 && green <= 200, "green hue " + green);
  assert.equal(mixColors(["#d83a34", "#2f6fde"], "light"), mixColors(["#d83a34", "#2f6fde"], "light"));
});

test("a mixed colour still reads at 4.5:1 in both themes", () => {
  for (const theme of THEMES) {
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) for (let k = 0; k < 8; k += 3) {
      const mixed = mixColors([memberColor(i, theme), memberColor(j, theme), memberColor(k, theme)], theme);
      assert.ok(contrast(mixed, PAPER[theme]) >= 4.5, `${theme} ${i} ${j} ${k} ${mixed}`);
    }
  }
});

test("splitWords: spaces and newlines separate, lines count up", () => {
  const words = splitWords(chars("ab cd\nef"));
  assert.deepEqual(words.map((w) => [w.start, w.end, w.line]), [[0, 2, 0], [3, 5, 0], [6, 8, 1]]);
  assert.equal(words[0].anchor, "1@x");
  assert.deepEqual(splitWords(chars("  \n ")), []);
});

test("authors are ordered by who wrote first, top is whoever wrote most", () => {
  // "abcd": B wrote b,c,d later; A wrote a first.
  const [w] = splitWords(chars("abcd", (i) => (i === 0 ? "A" : "B")));
  assert.deepEqual(w.authors, ["A", "B"]);
  assert.equal(w.top, "B");
  // B's char has the lowest id although it stands last.
  const [v] = splitWords(chars("ab", (i) => (i === 0 ? "A" : "B"), (i) => (i === 0 ? 9 : 2)));
  assert.deepEqual(v.authors, ["B", "A"]);
  assert.equal(v.top, "B");
});

test("one author is solid, two split with the first writer on top, three or more a wheel", () => {
  const one = splitWords(chars("ab"))[0];
  assert.deepEqual(paintFor(one, null, null, opts()), { k: "solid", c: "#aa0000" });
  const two = splitWords(chars("ab", (i) => "AB"[i]))[0];
  assert.deepEqual(paintFor(two, null, null, opts()), { k: "split", top: "#aa0000", bottom: "#0000aa" });
  const four = splitWords(chars("abcd", (i) => "ABCD"[i]))[0];
  assert.deepEqual(paintFor(four, null, null, opts()), { k: "wheel", cs: ["#aa0000", "#0000aa", "#00aa00", "#aaaa00"] });
});

test("mixing off gives the majority colour and ignores levels", () => {
  const w = splitWords(chars("abc", (i) => "ABB"[i]))[0];
  assert.deepEqual(paintFor(w, null, null, opts({ mixing: false, level: 2 })), { k: "solid", c: "#0000aa" });
});

test("colours off gives ink", () => {
  const w = splitWords(chars("ab", (i) => "AB"[i]))[0];
  assert.deepEqual(paintFor(w, null, null, opts({ colors: false, level: 1 })), { k: "ink" });
});

test("level 1 seeps the neighbours in; a missing side stays as it is", () => {
  const [l, m, r] = splitWords(chars("b a c", (i) => "B A C"[i]));
  assert.deepEqual(paintFor(m, l, r, opts({ level: 1 })), { k: "seep", base: { k: "solid", c: "#aa0000" }, l: "#0000aa", r: "#00aa00" });
  assert.deepEqual(paintFor(m, null, r, opts({ level: 1 })), { k: "seep", base: { k: "solid", c: "#aa0000" }, l: null, r: "#00aa00" });
  assert.deepEqual(paintFor(m, null, null, opts({ level: 1 })), { k: "solid", c: "#aa0000" });
});

test("a neighbour written by several people lends its first writer's colour", () => {
  const [l, m] = splitWords(chars("bc a", (i) => "BC A"[i]));
  assert.equal(paintFor(m, l, null, opts({ level: 1 })).l, "#0000aa");
});

test("level 2 is one solid colour mixed from the word and its neighbours", () => {
  const [l, m, r] = splitWords(chars("b a c", (i) => "B A C"[i]));
  const p = paintFor(m, l, r, opts({ level: 2 }));
  assert.equal(p.k, "solid");
  assert.equal(p.c, mixColors(["#aa0000", "#0000aa", "#00aa00"], "light"));
  assert.deepEqual(paintFor(m, null, null, opts({ level: 2 })), { k: "solid", c: "#aa0000" });
});

test("paintCss: ink is empty, solid a colour, split vertical, wheel conic, seep layered", () => {
  assert.deepEqual(paintCss({ k: "ink" }), {});
  assert.deepEqual(paintCss({ k: "solid", c: "#aa0000" }), { color: "#aa0000" });
  const split = paintCss({ k: "split", top: "#aa0000", bottom: "#0000aa" }).background;
  assert.match(split, /^linear-gradient\(to bottom, #aa0000 0%, #aa0000 \d+%, #0000aa \d+%, #0000aa 100%\)$/);
  const wheel = paintCss({ k: "wheel", cs: ["#aa0000", "#0000aa", "#00aa00"] }).background;
  assert.equal(wheel, "conic-gradient(from var(--spin, 0deg) at 50% 50%, #aa0000 0deg, #aa0000 30deg, #0000aa 90deg, #0000aa 150deg, #00aa00 210deg, #00aa00 270deg, #aa0000 330deg, #aa0000 360deg)");
  const seep = paintCss({ k: "seep", base: { k: "solid", c: "#aa0000" }, l: "#0000aa", r: null }).background;
  assert.match(seep, /^linear-gradient\(to right, #0000aa 0%, #0000aa00 \d+%\), linear-gradient\(#aa0000, #aa0000\)$/);
});

/** Share of a w×h box that each colour of a conic gradient covers (blends split at their midpoint). */
function wheelShares(css, w, h) {
  const stops = [...css.matchAll(/(#[0-9a-f]{6}) ([\d.]+)deg/g)].map((m) => ({ c: m[1], a: Number(m[2]) }));
  const share = new Map();
  let total = 0;
  for (let x = -w / 2 + 0.25; x < w / 2; x += 0.5) {
    for (let y = -h / 2 + 0.25; y < h / 2; y += 0.5) {
      const angle = ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;
      let k = 0;
      while (k < stops.length - 2 && stops[k + 1].a < angle) k++;
      const c = angle - stops[k].a < stops[k + 1].a - angle ? stops[k].c : stops[k + 1].c;
      share.set(c, (share.get(c) || 0) + 1);
      total++;
    }
  }
  return [...share.values()].map((n) => n / total);
}

test("a wheel on a wide word still gives every writer a fair share of the letters", () => {
  const colours = ["#aa0000", "#0000aa", "#00aa00", "#aaaa00", "#00aaaa"];
  for (const n of [3, 4, 5]) {
    for (const aspect of [1, 2.5, 4, 7]) {
      const css = paintCss({ k: "wheel", cs: colours.slice(0, n) }, aspect).background;
      const shares = wheelShares(css, 20 * aspect, 20);
      assert.equal(shares.length, n);
      // Fair means no slivers: on a square, equal angles already differ a little because corners reach further.
      for (const s of shares) assert.ok(s > 0.6 / n && s < 1.5 / n, `n=${n} aspect=${aspect} shares=${shares.map((x) => x.toFixed(2))}`);
    }
  }
});

test("a seeping wheel keeps its fair shares too", () => {
  const css = paintCss({ k: "seep", base: { k: "wheel", cs: ["#aa0000", "#0000aa", "#00aa00"] }, l: "#aaaa00", r: null }, 4).background;
  assert.match(css, /^linear-gradient\(to right, #aaaa00 0%, #aaaa0000 \d+%\), conic-gradient\(/);
  assert.notEqual(css, paintCss({ k: "seep", base: { k: "wheel", cs: ["#aa0000", "#0000aa", "#00aa00"] }, l: "#aaaa00", r: null }, 1).background);
});

test("an accent of your own: text on it reads, and its icons show on both papers", async () => {
  const { accentColors, contrast, PAPER } = await import("../src/core/paint.js");
  for (const hex of ["#2466dc", "#6d4ae0", "#d03d78", "#16865a", "#c8550f", "#0d7d8f", "#3a3d46", "#ffe14d", "#a0f0ff", "#000000", "#ffffff"]) {
    const c = accentColors(hex);
    assert.equal(c["--accent"], hex, "the colour itself is kept as chosen");
    // White or near-black, whichever reads better; a mid-grey can reach no more than about 4.4.
    assert.ok(contrast(c["--on-accent"], hex) >= 4.4, `${hex}: text on it ${contrast(c["--on-accent"], hex).toFixed(2)}`);
    for (const [ink, paper] of [["--accent-ink-light", PAPER.light], ["--accent-ink-dark", PAPER.dark]]) {
      if (hex === "#000000" || hex === "#ffffff") continue;
      assert.ok(contrast(c[ink], paper) >= 3, `${hex}: icon colour ${c[ink]} on ${paper} is ${contrast(c[ink], paper).toFixed(2)}`);
    }
  }
  assert.equal(accentColors("#2466dc")["--on-accent"], "#ffffff");
  assert.equal(accentColors("#ffe14d")["--on-accent"], "#111216", "dark text on a light yellow");
});

// The owner, 6 December, on 흑백 in 밝게: "왼쪽 위… 글자인 것까지 합쳐지니까 더 지저분해 보임", "양 끝부분의
// 지정색이 검정색으로 할 때 보이듯… 지저분해 보여", "다 해결할 수 있는 클래식 버전으로". The corners keep my
// glass colour, as light from the corner: never a grey or dark cloud behind the titles.
test("the corners' glass colour in 밝게 is a light: as light as it can be (L 0.9) while it stays itself, never a grey cloud", async () => {
  const { fieldSky, hexToOklch, SKY_LIGHT } = await import("../src/core/paint.js");
  // What the corners were: my colour mixed into white, 38% of it (theme.css), so a dark colour made a grey cloud.
  const before = (hex, amount = 1) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.38 * amount + 255 * (1 - 0.38 * amount)).toString(16).padStart(2, "0")).join("");
  assert.equal(SKY_LIGHT, 0.9);
  // 흑백 and 투명: a grey (L 0.77) became a silver light.
  assert.ok(hexToOklch(before("#3a3d46")).l < 0.8, "it was a grey cloud");
  for (const grey of ["#3a3d46", "#8c919c", "#000000"]) {
    const g = hexToOklch(fieldSky(grey));
    assert.ok(g.l >= SKY_LIGHT - 0.005 && g.c < 0.02, `${grey} is a silver light: ` + JSON.stringify(g));
  }
  // Every glass colour: lighter than it was, still itself (the same hue, no less colour), and either as light
  // as SKY_LIGHT or as light as that colour can be on a screen (one of red, green, blue at full).
  for (const hex of ["#d93a3a", "#e0701f", "#d4a514", "#2e9a4f", "#2466dc", "#3346b8", "#7a4ad8", "#8a5a36", "#e05298", "#123456"]) {
    const was = hexToOklch(before(hex));
    const sky = fieldSky(hex);
    const now = hexToOklch(sky);
    assert.ok(now.l >= was.l - 0.002, `${hex}: never darker (${was.l.toFixed(3)} → ${now.l.toFixed(3)})`);
    assert.ok(now.l >= SKY_LIGHT - 0.005 || /ff/.test(sky.slice(1, 3) + "," + sky.slice(3, 5) + "," + sky.slice(5)), `${hex}: as light as it can be (${sky}, L ${now.l.toFixed(3)})`);
    assert.ok(now.c >= was.c * 0.95 - 0.002, `${hex}: its colour kept (${was.c.toFixed(3)} → ${now.c.toFixed(3)})`);
    if (was.c > 0.02) assert.ok(Math.abs(((now.h - was.h + 540) % 360) - 180) < 4, `${hex}: its hue kept (${was.h.toFixed(1)} → ${now.h.toFixed(1)})`);
  }
  // Already light enough: exactly as before.
  assert.equal(fieldSky("#a0f0ff"), before("#a0f0ff"));
  // 색 세기 takes the colour out: none at all is white, and less is never darker.
  assert.equal(fieldSky("#3a3d46", 0), "#ffffff");
  assert.ok(hexToOklch(fieldSky("#3a3d46", 0.5)).l >= SKY_LIGHT - 0.005);
  assert.equal(fieldSky("#2466dc", 1.7), fieldSky("#2466dc", 1), "no more than all of it");
  // Nothing chosen (or nonsense): the app's own blue.
  assert.equal(fieldSky(null), fieldSky("#2466dc"));
  assert.equal(fieldSky("red"), fieldSky("#2466dc"));
});

test("my people colour is the one nearest my glass colour, among those nobody has; grey has no preference", async () => {
  const { nearestPeopleColor } = await import("../src/core/paint.js");
  const index = (key) => PALETTE.findIndex((p) => p.key === key);
  assert.equal(nearestPeopleColor("#2466dc"), index("blue"), "파랑 glass: blue");
  assert.equal(nearestPeopleColor("#e05298"), index("pink"), "핑크 glass: pink");
  assert.equal(nearestPeopleColor("#d93a3a"), index("coral"), "빨강 glass: coral");
  assert.equal(nearestPeopleColor("#2e9a4f"), index("green"), "초록 glass: green");
  const next = nearestPeopleColor("#2466dc", new Set([index("blue")]));
  assert.ok(next !== index("blue") && next >= 0, "blue taken: the next nearest");
  assert.equal(nearestPeopleColor("#3a3d46"), null, "흑백: no preference");
  assert.equal(nearestPeopleColor(null), null);
});

test("in a room I begin in my own colour; where somebody there has it, in another one drawn at random that is nobody's", async () => {
  const { beginColor, alikeColors, personColor } = await import("../src/core/paint.js");
  const own = { color: 1, hex: null };
  assert.deepEqual(beginColor(own, []), { color: 1, hex: null, own: true });
  assert.deepEqual(beginColor(own, [{ color: 3 }]), { color: 1, hex: null, own: true }, "nobody there has it");
  // The palette's eight are never taken for one another.
  for (let i = 0; i < PALETTE.length; i++) for (let j = i + 1; j < PALETTE.length; j++) assert.ok(!alikeColors({ color: i }, { color: j }), `${i} and ${j}`);
  // Somebody has it: any other, a different one from time to time.
  const seen = new Set();
  for (let k = 0; k < 60; k++) {
    const c = beginColor(own, [{ color: 1 }, { color: 4 }]);
    assert.equal(c.own, false);
    assert.ok(!alikeColors(c, { color: 1 }) && !alikeColors(c, { color: 4 }));
    seen.add(c.color);
  }
  assert.ok(seen.size >= 3, "at random: " + [...seen]);
  // A colour of one's own that is as good as the palette's blue is the same colour to whoever reads.
  const blue = personColor({ color: 1 }, "light");
  assert.equal(beginColor({ color: 1, hex: blue }, [{ color: 1 }]).own, false);
  assert.deepEqual(beginColor({ color: 0, hex: "#7a5cff" }, [{ color: 4 }]), { color: 0, hex: "#7a5cff", own: true });
  // With none of my own, any that is free; with all eight taken, one between them that is still told apart.
  assert.equal(beginColor(null, [{ color: 0 }]).own, false);
  const all = PALETTE.map((_, i) => ({ color: i, hex: null }));
  const between = beginColor(own, all);
  assert.match(between.hex, /^#[0-9a-f]{6}$/);
  assert.ok(all.filter((p) => alikeColors(p, between)).length <= 1, "told apart from (nearly) everybody");
});

test("모래 필름: grains in my colour and its neighbour, with pale (light) or bright (dark) sand; a picture the browser can tile", async () => {
  const { filmImage } = await import("../src/core/paint.js");
  const light = filmImage("#e0559a", "#e07a55", false);
  const dark = filmImage("#e0559a", "#e07a55", true);
  assert.match(light, /^url\("data:image\/svg\+xml;utf8,<svg /);
  assert.ok(light.endsWith('</svg>")'));
  // My colour (0.878 0.333 0.604) and its neighbour are in it.
  assert.ok(light.includes("0.878") && light.includes("0.333") && light.includes("0.604"), "my colour's grains");
  assert.ok(light.includes("0.878 ") && light.includes("0.478"), "the neighbour's grains");
  assert.notEqual(light, dark, "the dark film has bright sand");
  assert.ok(!/[#"]/.test(light.slice(5, -2)), "nothing that would end the picture early (# as %23, no double quotes)");
  assert.equal(filmImage("nonsense", "#000000", false), filmImage("#8c919c", "#000000", false), "a colour it cannot read is grey");
});

// 사람 색을 직접 고르기 (roadmap 7): a colour of my own, not only the palette's eight. It keeps its hue
// and strength; only its lightness moves, as far as it must, for the words to read on either paper.
test("personColor: a member's own colour reads on the light and the dark paper (4.5:1), keeps its hue, and without one the palette colour is used", async () => {
  const { personColor, memberColor, contrast, PAPER, hexToOklch } = await import("../src/core/paint.js");
  for (const hex of ["#ff7a00", "#00c2a8", "#8a2be2", "#ffe066", "#111111", "#f5f5f5"]) {
    for (const theme of ["light", "dark"]) {
      const c = personColor({ color: 2, hex }, theme);
      assert.ok(contrast(c, PAPER[theme]) >= 4.5, `${hex} on ${theme}: ${c} ${contrast(c, PAPER[theme]).toFixed(2)}`);
      const a = hexToOklch(hex), b = hexToOklch(c);
      if (a.c > 0.04) assert.ok(Math.abs(((a.h - b.h + 540) % 360) - 180) < 12, `${hex} keeps its hue on ${theme}: ${c}`);
    }
  }
  assert.equal(personColor({ color: 3 }, "light"), memberColor(3, "light"));
  assert.equal(personColor({ color: 3, hex: null }, "dark"), memberColor(3, "dark"));
  assert.equal(personColor(null, "light"), memberColor(0, "light"));
});

// 색 원판: a hue ring and a saturation/brightness square give a #rrggbb, and back.
test("hsv → hex: the ring's corners and the square's edges", () => {
  assert.equal(hsvToHex(0, 1, 1), "#ff0000");
  assert.equal(hsvToHex(120, 1, 1), "#00ff00");
  assert.equal(hsvToHex(240, 1, 1), "#0000ff");
  assert.equal(hsvToHex(60, 1, 1), "#ffff00");
  assert.equal(hsvToHex(200, 0, 1), "#ffffff", "no saturation is white at the top");
  assert.equal(hsvToHex(200, 1, 0), "#000000", "no brightness is black whatever the hue");
  assert.equal(hsvToHex(360, 1, 1), "#ff0000", "the ring closes");
  assert.equal(hsvToHex(-120, 1, 1), "#0000ff");
});

test("hex → hsv → hex comes back the same", () => {
  for (const hex of ["#e5484d", "#2f9e5b", "#4b4fd8", "#111111", "#ffffff", "#808080", "#f2802a"]) {
    const { h, s, v } = hexToHsv(hex);
    assert.ok(h >= 0 && h < 360 && s >= 0 && s <= 1 && v >= 0 && v <= 1, hex);
    assert.equal(hsvToHex(h, s, v), hex);
  }
  // A grey keeps no hue of its own (0), black no saturation.
  assert.deepEqual(hexToHsv("#000000"), { h: 0, s: 0, v: 0 });
});

test("recent colours: newest first, no repeats, at most eight, only #rrggbb", () => {
  let list = [];
  for (const c of ["#111111", "#222222", "#111111"]) list = rememberColor(list, c);
  assert.deepEqual(list, ["#111111", "#222222"]);
  for (let i = 0; i < 12; i++) list = rememberColor(list, "#0000" + String(i).padStart(2, "0"));
  assert.equal(list.length, 8);
  assert.equal(list[0], "#000011");
  assert.deepEqual(rememberColor(["#abcdef"], "red"), ["#abcdef"], "names are not kept (they have their own dots)");
  assert.deepEqual(rememberColor(["#abcdef"], "#ABCDEF"), ["#abcdef"], "case does not make a new one");
});

test("my colour as light: the same hue, clear on both papers; brown glows gold, never mud; black and grey stay", () => {
  for (const hex of ["#8a5a2b", "#7a4b1f", "#1f3a93", "#e04848", "#2f9e75", "#8b5cf6", "#f0c93a"]) {
    const was = hexToOklch(hex);
    for (const theme of THEMES) {
      const now = hexToOklch(clearTone(hex, theme));
      assert.ok(hueGap(was.h, now.h) < 3, `${hex} ${theme}: hue ${was.h} -> ${now.h}`);
      assert.ok(now.l >= (theme === "light" ? 0.69 : 0.77) && now.c >= 0.09, `${hex} ${theme}: ${JSON.stringify(now)}`);
    }
    assert.ok(contrast(clearTone(hex, "light"), "#ffffff") >= 1.9, "still seen as a line on white");
  }
  for (const [hex, on] of [["#111216", ["light"]], ["#888888", THEMES], ["#ffffff", ["dark"]]]) for (const theme of on) assert.equal(clearTone(hex, theme), hex);
});

// "이건 예시인데. 이렇게 옅은색을 하면 이렇게. 별도 그렇고. 막 녹음 직사각형 그리고 등등 다 문제가 생겨" (the owner, 31 December, of a star and a
// recording's rectangle on a card, gone on its white with a very pale blue).
test("my colour as a mark: whatever I choose shows on both papers; one that shows is itself; a pale one is the same paint laid on thicker, never grey", async () => {
  const { markTone, accentColors } = await import("../src/core/paint.js");
  const own = ["#d93a3a", "#e0701f", "#d4a514", "#2e9a4f", "#2466dc", "#3346b8", "#7a4ad8", "#8a5a36", "#e05298", "#3a3d46"]; // ui/theme.js ACCENTS
  for (const hex of own) for (const theme of THEMES) assert.equal(markTone(hex, theme), hex, `${hex} ${theme}: the app's own colours stay to the letter`);
  for (const hex of ["#e3eefe", "#fff7d6", "#fde8f0", "#e6f7ea", "#f1ecff", "#dffbf6", "#ffe9d9"]) {
    const [was, now] = [hexToOklch(hex), hexToOklch(markTone(hex, "light"))];
    assert.ok(contrast(markTone(hex, "light"), PAPER.light) >= 2.1, `${hex} -> ${markTone(hex, "light")}`);
    assert.ok(now.c >= 0.07 && now.c > was.c && hueGap(was.h, now.h) < 24, `${hex} is still its own colour: ${JSON.stringify([was, now])}`);
    assert.ok(hexToOklch(accentColors(hex)["--accent-ink-light"]).c >= 0.07, `${hex}: its icons are no grey`);
    assert.ok(hexToOklch(personColor({ hex }, "light")).c >= 0.07, `${hex}: words and takes of whoever has it are no grey: ${personColor({ hex }, "light")}`);
    assert.ok(contrast(clearTone(hex, "light"), PAPER.light) >= 1.8, `${hex}: its line shows`);
    assert.equal(markTone(hex, "dark"), hex);
  }
  for (const hex of ["#0d1a44", "#2a0a12", "#06210f", "#14161c", "#1d0f2e"]) {
    assert.ok(contrast(markTone(hex, "dark"), PAPER.dark) >= (hexToOklch(hex).c < 0.025 ? 1.75 : 2.45), `${hex} -> ${markTone(hex, "dark")}`);
    assert.ok(contrast(clearTone(hex, "dark"), PAPER.dark) >= 1.75, `${hex}: its line shows`);
    assert.equal(markTone(hex, "light"), hex);
  }
  assert.ok(contrast(markTone("#ffffff", "light"), PAPER.light) >= 2.1 && contrast(markTone("#000000", "dark"), PAPER.dark) >= 1.75);
});

// The owner (25 December, two photos): while it played, a green recording glowed cyan ("너무 쨍하고") and a red one
// tomato orange ("너무 오줌똥 토마토 색깔느낌"); the blue was the one they had chosen ("파랑색깔과 비슷하게… 통일성있게").
// Shown three ranges of lightness side by side they chose the middle one: "밝기 45~68이 나은것 같다".
test("what sounds is lit up in its own colour, exactly as in the sample that was chosen", () => {
  const lit = (theme) => PALETTE.map((_, i) => playTone(memberColor(i, theme), theme));
  assert.deepEqual(lit("light"), ["#ff002c", "#0100fe", "#14b800", "#9200fe", "#f36800", "#00adb5", "#fd00dd", "#aa9b00"]);
  assert.deepEqual(lit("dark"), ["#ff4043", "#1394ff", "#19f400", "#bd59ff", "#fd6b00", "#00e6ef", "#fe00dc", "#d5d300"]);
  // A colour of one's own follows the same rule: its own hue, never a neighbour's.
  for (const theme of THEMES) {
    for (const hex of ["#1d5bd0", "#c62b2f", "#2e8b57", "#8a5a2b"]) {
      const own = personColor({ color: 0, hex }, theme);
      assert.ok(hueGap(hexToOklch(own).h, hexToOklch(playTone(own, theme)).h) <= 10, `${theme} ${hex}`);
    }
    assert.ok(hexToOklch(playTone("#6b6b6b", theme)).c < 0.03, "grey stays grey");
  }
});

// The owner's own glass is brown and their screen dark: 완료, 넣기 and the chosen modes were hard to see there. They had asked
// for that brown to shine ("갈색 → 구릿빛 금색"), not to be another colour.
test("my colour written on the dark: the same hue, light enough to read at a glance; grey stays grey", async () => {
  const { accentColors, contrast, hexToOklch, PAPER } = await import("../src/core/paint.js");
  for (const hex of ["#8a5a33", "#8a5a36", "#3346b8", "#2466dc", "#d93a3a", "#7a4ad8", "#16865a", "#4a1010", "#d4a514", "#e05298"]) {
    const ink = accentColors(hex)["--accent-ink-dark"];
    assert.ok(contrast(ink, PAPER.dark) >= 6, `${hex}: ${ink} ${contrast(ink, PAPER.dark).toFixed(2)}`);
    const [a, b] = [hexToOklch(hex), hexToOklch(ink)];
    const turn = Math.abs(((a.h - b.h + 540) % 360) - 180);
    assert.ok(turn < 9, `${hex}: turned ${turn.toFixed(1)}`);
    assert.ok(b.c > 0.05, `${hex}: washed out ${b.c.toFixed(3)}`);
  }
  assert.ok(hexToOklch(accentColors("#3a3d46")["--accent-ink-dark"]).c < 0.03);
});
