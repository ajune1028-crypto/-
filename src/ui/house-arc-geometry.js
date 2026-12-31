// The small planet that rises when a room is held, with my houses built on it (the owner, 21
// November: "그 원형은 행성이야… 거기에 집이 지어진 거야", "큰 원의 3분의 1", "1번 집이 먼저 가운데에 있고
// 점점 늘어날수록 오른쪽으로", "플러스 버튼은 맨 옆에 1번 방 옆에", "행성을 스크롤하면 그 원이 돌아가면서",
// "5개 이상일 시 조금 더 작아져… 늘어남에 따라 약간 줄어듦", "큰 화면에서도 3분의 1 정도만"). Pure numbers,
// no screen.
//
// Slots go round the rim one step apart: slot 0 is +, slot k is house k. The planet's turn is an
// angle: at turn 0 house 1 stands at the top, + one step to its left, house 2 one step to its right.
// It turns without end (the owner, 28 November: "행성 스크롤도 내가 할 수 없어요": held between + and the
// last house it hardly turned with few houses): once round is `period`, every slot's own place and behind
// them bare ground as wide as what is seen, so + still stands at the very side of house 1 when it comes
// up ("플러스 버튼은 맨 옆에 1번 방 옆에": the last houses never show up on its other side) and a house
// going off one side comes back up on the other out of sight.

/** How big the houses stand: as they are up to four, a little smaller from five, again as they grow. */
export function houseScale(n) {
  if (n < 5) return 1;
  if (n < 12) return 0.8;
  if (n < 20) return 0.72;
  return 0.65;
}

/**
 * w, hgt: the screen; n: how many houses; house, gap: a house's width and the room between two
 * (px); low: room under a house's foot for its name. Returns { r, cap, cx, cy, scale, step, reach,
 * min, max, period, slots, start }: the circle (its upper third or so shows), how far apart the slots stand,
 * the largest angle a house is seen at (and the edge past which it goes), the turns that put + (min) or the last house (max) in the
 * middle, once round (period) and how many slots there are (+ and the houses); start puts house 1 in
 * the middle (+ when there is no house).
 */
export function planet(w, hgt, n, { house = 43, gap = 11, low = 42, margin = 8 } = {}) {
  // The upper third or so of a big circle, as high as a third of a circle that just fits a phone: a gentle hill, on
  // which the houses at the sides still stand (a circle that met the bottom corners fell away so steeply that the
  // third house lay on its side and its name no longer stood under it: the owner, 25 December, "집 배치랑 이름이 이상하게
  // 안 맞는"). A big screen: no taller than about a third of the screen, so the rooms stay in view.
  const r = Math.min(0.82 * w, (0.36 * hgt) / 0.56);
  const cap = 0.56 * r;
  const cx = w / 2;
  const cy = hgt + r - cap;
  const scale = houseScale(n);
  const step = ((house + gap) * scale) / r;
  const byBottom = Math.acos(Math.min(1, Math.max(-1, (cy - (hgt - low)) / r)));
  // A house leans out with the ground under it: its far top corner must stay on the screen too.
  const size = house * scale;
  const reachOf = (a) => r * Math.sin(a) + size * Math.sin(a) + (size / 2) * Math.cos(a);
  let lo = 0;
  let hi = Math.PI / 2;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (reachOf(mid) <= w / 2 - margin) lo = mid;
    else hi = mid;
  }
  const reach = Math.min(byBottom, lo, (75 * Math.PI) / 180);
  const min = -step;
  const max = Math.max(min, (n - 1) * step);
  // Once round: + and every house its own place one step apart, then bare ground behind the planet: as
  // wide as half of what is seen and a step (so with house 1 in the middle nothing stands left of +, and
  // with the last house in the middle nothing right of it), and when they are few, at least a step past
  // what is seen on each side, to go round out of sight.
  // A whole number of steps, so the lines of the ground (one at every step) stand under the houses' very middles all the
  // way round (25 December: "집 배치랑 이름이 이상하게 안 맞는": they drifted off house by house).
  const period = Math.ceil(Math.max((n + 1) * step + reach, 2 * (reach + step)) / step - 1e-9) * step;
  // Halfway between the last house seen on a side and the next one: at rest a house shows whole or not at all.
  const edge = (Math.floor(reach / step + 1e-9) + 0.5) * step;
  return { r, cap, cx, cy, scale, step, reach, edge, min, max, period, slots: n + 1, start: n ? 0 : min };
}

/**
 * How much of a house at `angle` shows (0..1): whole on the hill, gone past its side. It thins out all along its way from the last place
 * to the next (the owner, 26 December, of one that went at once: "사라지는 것 같으면 이제 바로 불투명해진단 말이야… 좀 별로야").
 */
export function shownAt(g, angle) {
  const t = Math.max(0, Math.min(1, (g.edge + 0.48 * g.step - Math.abs(angle)) / (0.96 * g.step)));
  return t * t * (3 - 2 * t);
}

/** Where slot `slot` stands on the rim at `turn` (0 = the top, positive to the right), within one turn round. */
export function slotAngle(g, slot, turn) {
  const a = (slot - 1) * g.step - turn;
  return a - g.period * Math.floor((a + g.period / 2) / g.period);
}

/** The turn nearest to `turn`, either way round, that leaves a house (or +) in the middle. */
export function snapTurn(g, turn) {
  let best = 0;
  for (let s = 0; s < g.slots; s++) {
    const a = slotAngle(g, s, turn);
    if (s === 0 || Math.abs(a) < Math.abs(best)) best = a;
  }
  return turn + best;
}

/** The point of the rim at `angle`. */
export function spotAt(g, angle) {
  return { x: g.cx + g.r * Math.sin(angle), y: g.cy - g.r * Math.cos(angle) };
}

/** How many houses can be seen at once: the middle one and as many on each side as the rim holds. */
export function seen(g) {
  return 1 + 2 * Math.floor(g.reach / g.step + 1e-9);
}
