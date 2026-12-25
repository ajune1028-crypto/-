// The small houses beside a room's name: every house the room is in, in the order it was put into them. Pure numbers.
//
// The owner, 25 December: "공간 확보가 되면은 나열식으로… 자리에 따라서 나열식이 좀 아래로 집이 좀 있고… 공간 없다? 그러면 이제
// 애니메이션 되면서 그 뿅, 퍽, 퐁, 픽직 하면서 반반 이렇게 나눠지는 거지… 1번이 노란색, 2번이 파란색… 4개를 넣었다고 쳐봐…
// 2개밖에 놓을 자리가 없으면은 그게 1, 2번하고 섞이고 3, 4번 섞이고". So none is ever left out or counted ("+2"): what does
// not fit shares a house, each colour its own part of it.

/** How n houses share `places` places (at least one): as few together as can be, the earliest first. Four in three → [2, 1, 1]. */
export function groupSizes(n, places) {
  const k = Math.max(1, Math.min(n, Math.floor(places)));
  const each = Math.floor(n / k);
  const more = n % k;
  return Array.from({ length: k }, (_, i) => each + (i < more ? 1 : 0));
}

/**
 * The parts of one house shared by m: [left, right, top, foot] each, in fractions of the house as it is seen. Two or three
 * stand side by side, the first put on the left. From four on they are panes in two rows, the first ones above (four:
 * 1 and 2 over 3 and 4, so when they are two houses again each row is one of them); side by side the first and the last
 * would be a thread. Below, where the walls are, one more than above when they are odd.
 */
export function shares(m) {
  if (m < 4) return Array.from({ length: m }, (_, i) => [i / m, (i + 1) / m, 0, 1]);
  const above = Math.floor(m / 2);
  const row = (n, top, foot) => Array.from({ length: n }, (_, i) => [i / n, (i + 1) / n, top, foot]);
  return [...row(above, 0, 0.5), ...row(m - above, 0.5, 1)];
}

/** What a line must have to spare before houses come apart again, or go back up beside the name (px): the very edge of
 *  fitting never flickers under a finger. */
const SPARE = 3;

/**
 * Where a room's n houses stand. size, gap: one small house and the room between two (px); beside: what is free after
 * the name on its line; width: a whole line under it; rows: how many lines may stand under it; smallest: how small they
 * may get before they give up standing each on its own (a fraction of size); before: how they stand now.
 * Returns { under, cols, sizes, scale }: beside the name or under it, how many in a line, how many share each place, and
 * how big they are. Whole ones first: beside the name, a little smaller beside it, then under it the same way ("많아지면
 * 집 크기가 줄어들고 아래로 나열"); only where that cannot be do they share, at their own size.
 */
export function seatHouses({ n, size, gap, beside, width, rows, smallest = 1, before = null }) {
  const scales = [1];
  while (scales.at(-1) - 0.08 >= smallest - 1e-9) scales.push(Math.round((scales.at(-1) - 0.08) * 100) / 100);
  const at = (spare) => {
    const fit = (w, scale = 1) => Math.max(0, Math.floor((w - spare + gap * scale) / ((size + gap) * scale) + 1e-6));
    for (const scale of scales) if (n <= fit(beside, scale)) return { under: false, cols: n, sizes: groupSizes(n, n), scale };
    if (rows > 0) {
      // (Smaller ones take less of the height too, but how many lines there is room for is counted at their own size.)
      for (const scale of scales) if (n <= fit(width, scale) * rows) return { under: true, cols: Math.min(fit(width, scale), n), sizes: groupSizes(n, n), scale };
    }
    const here = fit(beside);
    const line = rows > 0 ? fit(width) : 0;
    if (line * rows > Math.max(1, here)) return { under: true, cols: line, sizes: groupSizes(n, line * rows), scale: 1 };
    const sizes = groupSizes(n, here);
    return { under: false, cols: sizes.length, sizes, scale: 1 };
  };
  const now = at(0);
  const roomier = (a, b) => a.sizes.length > b.sizes.length || (a.sizes.length === b.sizes.length && ((b.under && !a.under) || (a.under === b.under && a.scale > (b.scale ?? 1))));
  return before && roomier(now, before) ? at(SPARE) : now;
}
