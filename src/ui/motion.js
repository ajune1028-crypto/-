// Small motions on what already exists (the owner, 22 November: "애니메이션… 절대로 뭐 바꾸지 말고 시스템을…
// 그냥 뭔가 좋을 것 같은 '애니메이션'"), in my colour (27 November: "애니메이션도 막 그런 걸로 색이 나와야
// 되는데 하나도 안 나오고"). Nothing here changes what a control says or does: my colour blooms in the
// words and goes, a number is set at once and only rolls in. With 동작 줄이기 (reduce motion) on, nothing
// moves but my colour still comes and goes (a fade is not motion).
// Light in this app blooms where it is, as it does on film (halation), and glows like neon; it never sweeps
// across like a loading bar (the owner, 6 December: "택스트 옆으로 빛나는거 빼줘").
// Ideas from the references the owner sent (NumberFlow, MIT: rolling numbers), written anew for this app.

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A chosen mode's name: my colour spreads through its letters from the middle, with a faint neon round
 * them, and settles back into the plain words (under a second). Nothing passes across it (the owner, 6
 * December: "택스트 옆으로 빛나는거 빼줘… 그 퍼지는 텍스트 색깔을 예쁘게"), and the words never change shape
 * (27 November: "글자가 잠시 이상하게 됨" of a scramble that was here). Still screens: my colour comes and goes.
 */
export function bloomLabel(el, ms = 850) {
  if (!el) return;
  const text = el.textContent;
  if (!text || el.children.length) return; // icons only, or a label with parts: leave it be
  clearTimeout(el._bloom);
  el.classList.remove("bloom", "bloom-still");
  void el.offsetWidth;
  // The letters' own colour, which the bloom spreads over and gives back to, and how far it must reach
  // from the middle to colour both ends of these words.
  el.style.setProperty("--bloom-from", getComputedStyle(el).color);
  const words = document.createRange();
  words.selectNodeContents(el);
  const wide = words.getBoundingClientRect().width || el.clientWidth;
  el.style.setProperty("--bloom-reach", Math.round(wide * 0.72 + 4) + "px");
  el.classList.add(still() ? "bloom-still" : "bloom");
  el._bloom = setTimeout(() => {
    el.classList.remove("bloom", "bloom-still");
    el.style.removeProperty("--bloom-from");
    el.style.removeProperty("--bloom-reach");
  }, ms + 40);
}

/** A number or a short count changes and rolls in from below (the text is right at once). */
export function rollTo(el, text) {
  if (!el || el.textContent === text) return;
  el.textContent = text;
  el.classList.remove("rolling");
  void el.offsetWidth;
  el.classList.add("rolling");
  // Rolled in, the class goes: left on, the roll ran again whenever the number was put back in the page
  // (the animation strip drawn anew a moment later; the owner, 5 December: "두번이나 반복"). A timer, as
  // for bloomLabel: an animationcancel from the roll just replaced would take the new one away.
  clearTimeout(el._roll);
  el._roll = setTimeout(() => el.classList.remove("rolling"), 650);
}

/** Done (copied): a check draws itself at the start of the button, then goes. */
export function drawCheck(button, ms = 1400) {
  if (!button) return;
  button.querySelector(":scope > .drawn-check")?.remove();
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "drawn-check");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M4.5 12.5l4.6 4.6L19.5 6.8");
  svg.append(path);
  button.prepend(svg);
  setTimeout(() => svg.remove(), ms);
}

/** A star turned on: it springs and a ring of small lights goes out from it. */
export function burst(el) {
  if (!el) return;
  el.classList.remove("bursting");
  void el.offsetWidth;
  el.classList.add("bursting");
  setTimeout(() => el.classList.remove("bursting"), 700);
}
