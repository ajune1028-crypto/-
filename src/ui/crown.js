// The 방장's crown (the owner, 2 January: "왕관 같은 거 씌웠는데 모래 붙은… 그 사람 색깔 보석"; of three drawn, "1번과 3번을 한번 장점그런거
// 섞어서"): soft points of sand on a band that follows the head, one tall stone held up in the middle, two small on the band; the sand like a sandcastle's, as if strewn on ("모래성 같은 느낌… 모래를 뿌려서 한 느낌"). Stones in the colour of whoever wears it (--gem, theme.css .face > .crown). The sand is one picture, drawn once for each theme
// and shared by every crown; only the stones are drawn for each.

import { currentTheme } from "./theme.js";

const SVG = "http://www.w3.org/2000/svg";
const BODY = "M6.5 36 L4 14 Q11 20.6 17.5 20.4 Q22.4 16.6 23.4 8 Q32 22 40.6 8 Q41.6 16.6 46.5 20.4 Q53 20.6 60 14 L57.5 36 Q32 15.5 6.5 36Z";
const TIPS = [[4, 12, 3.6], [60, 12, 3.6], [23.2, 7.2, 2.2], [40.8, 7.2, 2.2]];
const SAND = {
  light: { hi: "#fffaf0", a: "#f6dfb4", b: "#dcb275", lo: "#b98648", e: "#8d6230" },
  dark: { hi: "#fff3d8", a: "#efcf95", b: "#c79a58", lo: "#8a6434", e: "#5d4220" },
};
const GRAINS = 380;

const pictures = new Map(); // theme → data: URL
function sand(theme) {
  if (pictures.has(theme)) return pictures.get(theme);
  const c = SAND[theme];
  // The same grains every time. Alike ones are one path of dots, so the picture is a few shapes and not hundreds.
  let s = 5;
  const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) >>> 8) / 16777216;
  const heaps = new Map();
  const cols = [c.hi, c.lo, c.hi, c.b, "#fff", c.e];
  for (let i = 0; i < GRAINS; i++) {
    // Strewn: most along the band and lower in the points, a few rolled off below its ends.
    const t = rnd() * 2 - 1;
    const on = rnd() < 0.94;
    const up = Math.pow(rnd(), 1.5);
    const foot = 25.8 + t * t * 9.6; // (the band's lower edge)
    const peak = Math.min(1, 0.45 + Math.abs(Math.cos(t * Math.PI * 1.5)) * 0.5);
    const y = on ? foot + 0.8 - up * 17 * peak : foot + 1 + rnd() * 3.2;
    const at = `M${(32 + t * 26.5).toFixed(1)} ${y.toFixed(1)}h0`;
    const key = [cols[i % cols.length], [0.5, 0.85, 1.25][Math.floor(rnd() * 3)], [0.45, 0.85][Math.floor(rnd() * 2)]].join("|");
    heaps.set(key, (heaps.get(key) || "") + at);
  }
  const grains = [...heaps].map(([key, d]) => { const [col, w, o] = key.split("|"); return `<path d='${d}' stroke='${col}' stroke-width='${w}' opacity='${o}'/>`; }).join("");
  const svg = `<svg xmlns='${SVG}' viewBox='0 0 64 46' width='256' height='184'><defs>` +
    `<linearGradient id='g' x1='.25' y1='0' x2='.6' y2='1'><stop offset='0' stop-color='${c.hi}'/><stop offset='.45' stop-color='${c.a}'/><stop offset='1' stop-color='${c.b}'/></linearGradient>` +
    `<radialGradient id='b' cx='.35' cy='.3'><stop offset='0' stop-color='${c.hi}'/><stop offset='.6' stop-color='${c.a}'/><stop offset='1' stop-color='${c.b}'/></radialGradient>` +
    // Packed wet sand: its edge crumbles, and every grain of it catches the light from the upper left.
    `<filter id='s' x='-4' y='-4' width='72' height='54' filterUnits='userSpaceOnUse' color-interpolation-filters='sRGB'>` +
    `<feTurbulence type='fractalNoise' baseFrequency='1.15' numOctaves='2' seed='4' result='n'/><feDisplacementMap in='SourceGraphic' in2='n' scale='1.5' xChannelSelector='R' yChannelSelector='G' result='d'/>` +
    `<feDiffuseLighting in='n' surfaceScale='.62' lighting-color='#fff' result='l'><feDistantLight azimuth='235' elevation='56'/></feDiffuseLighting>` +
    `<feComposite in='d' in2='l' operator='arithmetic' k1='.92' k2='.27' result='m'/><feComposite in='m' in2='d' operator='in'/></filter></defs>` +
    `<g filter='url(#s)'><path d='${BODY}' fill='url(#g)' stroke='url(#g)' stroke-width='3.4' stroke-linejoin='round'/>` +
    `<path d='M5.9 27.6Q32 7.4 58.1 27.6' fill='none' stroke='${c.lo}' stroke-opacity='.42'/><path d='M6 28.8Q32 8.6 58 28.8' fill='none' stroke='white' stroke-opacity='.7' stroke-width='.9'/>` +
    TIPS.map(([x, y, r]) => `<circle cx='${x}' cy='${y}' r='${r}' fill='url(#b)'/>`).join("") + `</g><g fill='none' stroke-linecap='round'>${grains}</g></svg>`;
  const url = "data:image/svg+xml," + encodeURIComponent(svg);
  pictures.set(theme, url);
  return url;
}

const mix = (part, other) => `color-mix(in oklab, var(--gem) ${part.toFixed(0)}%, ${other})`;
const DROP = [[0, -1.25], [0.72, -0.35], [0.8, 0.35], [0, 1], [-0.8, 0.35], [-0.72, -0.35]];
const ROUND = [[-0.5, -1], [0.5, -1], [1, -0.35], [1, 0.35], [0.5, 1], [-0.5, 1], [-1, 0.35], [-1, -0.35]];
/** A stone as its cut faces, [path, colour] each, the light from the upper left. */
function stone(P, x, y, r) {
  const out = P.map(([a, b]) => `${x + a * r} ${y + b * r}`);
  const top = P.map(([a, b]) => `${x + a * r * 0.52} ${y + b * r * 0.5 - 0.04 * r}`);
  const faces = P.map(([a, b], i) => {
    const j = (i + 1) % P.length;
    const lit = -((b + P[j][1]) / 2) * 0.75 - ((a + P[j][0]) / 2) * 0.45;
    return [`M${out[i]}L${out[j]}L${top[j]}L${top[i]}Z`, lit > 0 ? mix(100 - lit * 58, "white") : mix(100 + lit * 42, "#140a24")];
  });
  return [...faces, [`M${top.join("L")}Z`, mix(86, "white")], [`M${top[0]}L${top[1]}L${top.at(-1)}Z`, "rgb(255 255 255 / 0.55)"]];
}
const STONES = [...stone(DROP, 32, 10.5, 8.8), ...stone(ROUND, 15, 27.2, 2.5), ...stone(ROUND, 49, 27.2, 2.5)];

export function crownOf() {
  const make = (tag, attrs, fill = null) => {
    const el = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (fill) el.style.fill = fill;
    return el;
  };
  const svg = make("svg", { viewBox: "0 0 64 46", class: "crown", "aria-hidden": "true" });
  svg.append(make("image", { href: sand(currentTheme() === "dark" ? "dark" : "light"), width: 64, height: 46 }),
    ...STONES.map(([d, fill]) => make("path", { d }, fill)),
    make("circle", { cx: 28.3, cy: 5.7, r: 1.4 }, "white"));
  return svg;
}
