import { useCallback, useState } from 'react';

/**
 * Lays any number of photographs out in rows at their own shape.
 *
 * Nothing is cropped and nothing is stretched: every photograph in a row gets
 * the same height and the width its shape asks for, and each row fills the
 * full width. The number of photographs per row is chosen so the rows come out
 * at close to the same height, whatever mix of upright and wide ones a session
 * has. That is the whole reason it exists: journal sessions run from 8
 * photographs to 31, almost all of them upright.
 */

/** Until a photograph's shape is known. Nearly all of hers are 2:3. */
const UPRIGHT = 2 / 3;

export interface SizedPhoto {
  url: string;
  width?: number | null;
  height?: number | null;
}

/** Width over height for each photograph, corrected once it has loaded. */
export function useAspects(photos: SizedPhoto[]) {
  const [seen, setSeen] = useState<Record<string, number>>({});
  const learn = useCallback((url: string, img: HTMLImageElement) => {
    const real = img.naturalWidth / img.naturalHeight;
    if (!Number.isFinite(real) || real <= 0) return;
    setSeen((prev) => (prev[url] === real ? prev : { ...prev, [url]: real }));
  }, []);
  const aspects = photos.map((p) => {
    const told = p.width && p.height ? p.width / p.height : UPRIGHT;
    const real = seen[p.url];
    // Drive reports a sideways-shot photograph by its unrotated size, so a
    // loaded picture that clearly disagrees wins. Rounding does not.
    return real && Math.abs(real - told) / told > 0.04 ? real : told;
  });
  return { aspects, learn };
}

/**
 * Splits photographs into rows, keeping their order. `target` is how wide a
 * row should be for its height: 1.4 on a phone, about 3 across a wide screen.
 * Considers every way of splitting, so there is never a lone leftover row
 * unless one photograph is all there is.
 */
export function justifyRows(aspects: number[], target: number): number[][] {
  const n = aspects.length;
  if (n === 0) return [];
  const best = new Array<number>(n + 1).fill(Infinity);
  const from = new Array<number>(n + 1).fill(0);
  best[0] = 0;
  for (let end = 1; end <= n; end++) {
    let sum = 0;
    for (let start = end - 1; start >= 0; start--) {
      sum += aspects[start];
      const off = Math.log(sum / target);
      const cost = best[start] + off * off;
      if (cost < best[end]) {
        best[end] = cost;
        from[end] = start;
      }
      if (sum > target * 2.5) break;
    }
  }
  const rows: number[][] = [];
  for (let end = n; end > 0; end = from[end]) {
    rows.unshift(Array.from({ length: end - from[end] }, (_, i) => from[end] + i));
  }
  return rows;
}
