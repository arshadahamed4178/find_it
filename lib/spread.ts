/** How far a better shop may pull a pick from the middle of its part. */
const QUALITY = 0.06;
/** A place without a phone number cannot be called, so look further. */
const NO_PHONE = 0.25;

/**
 * Picks `count` places split evenly along the route. The route is cut into
 * equal parts and each part gets a good place near its middle; where a part
 * has none, the nearest one is used. `list` must be in route order, and places
 * in `keep` are always picked first.
 */
export function spread<
  T extends { id: string; phone: string; along: number; score: number },
>(
  list: T[],
  count: number,
  keep: ReadonlySet<string> = new Set(),
): T[] {
  if (count <= 0) return [];
  if (list.length <= count) return list;

  const top = Math.max(...list.map((p) => p.score), Number.MIN_VALUE);
  const cost = (p: T, part: number) =>
    (p.along * count - (part + 0.5)) ** 2 +
    QUALITY * (1 - p.score / top) +
    (p.phone ? 0 : NO_PHONE) -
    (keep.has(p.id) ? 1e6 : 0);

  // best[part] is the lowest total for filling the parts before it, using only
  // the places seen so far. Going backwards uses each place at most once.
  const best = [0, ...Array<number>(count).fill(Infinity)];
  const took = list.map((p) => {
    const row = Array<boolean>(count).fill(false);
    for (let part = count - 1; part >= 0; part--) {
      const total = best[part] + cost(p, part);
      if (total < best[part + 1]) {
        best[part + 1] = total;
        row[part] = true;
      }
    }
    return row;
  });

  const picks: T[] = [];
  for (let i = list.length - 1, part = count - 1; part >= 0; i--)
    if (took[i][part]) {
      picks.unshift(list[i]);
      part--;
    }
  return picks;
}
