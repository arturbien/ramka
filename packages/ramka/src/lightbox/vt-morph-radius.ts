/**
 * Morph-group border-radius sampling.
 *
 * `resolveMorphBorderRadius` writes used px on each endpoint. Interpolating
 * those px directly is a no-op when both ends share a pixel value — stories'
 * `1.75rem` stage and a 56px `rounded-full` avatar are both 28px — so a
 * shrinking 9:16 stays a rounded rectangle until the box itself is tiny.
 *
 * Roundness (`r / min(w, h)`) is the shape the user sees: slightly rounded
 * rect → circle. Endpoints still match the measured px; only the mid-morph
 * path changes. It only applies when an end is a circle / pill: between two
 * rounded rects it would swell a 14px card → 14px stage corner to ~20px
 * mid-morph, so those corners interpolate px.
 *
 * The composited morph freezes the group at the destination box `(w1, h1)`
 * and scales it, so the sampled value is re-expressed as elliptical
 * `rx / ry` in that local space (same compensation as before).
 */

export type MorphRadiusCorners = [number, number, number, number];

const fmt = (n: number) => Number(n.toFixed(4));

const lerp = (a: number, b: number, q: number) => a + (b - a) * q;

/** Expand a `12px` / four-corner px list into `[tl, tr, br, bl]`. */
export function parseMorphRadiusList(value: string): MorphRadiusCorners {
  const tokens = value
    .trim()
    .split(/\s+/)
    .map((t) => Number.parseFloat(t))
    .filter((n) => Number.isFinite(n) && n >= 0);
  const [a = 0, b = a, c = a, d = b] = tokens;
  return [a, b, c, d];
}

function roundness(r: number, minSide: number): number {
  return minSide > 0 ? r / minSide : 0;
}

/** Corner is a full half-side (circle / pill), within sub-pixel rounding. */
function isPill(r: number, minSide: number): boolean {
  return minSide > 0 && r >= minSide / 2 - 0.5;
}

/**
 * Compensated `border-radius` for the frozen destination group at eased
 * progress `q`. `w`/`h` are the UA-interpolated box at `q`.
 */
export function compensatedMorphRadiusAt(
  rFrom: MorphRadiusCorners,
  rTo: MorphRadiusCorners,
  q: number,
  box: { w0: number; h0: number; w: number; h: number; w1: number; h1: number },
): string {
  const { w0, h0, w, h, w1, h1 } = box;
  const min0 = Math.min(w0, h0);
  const min1 = Math.min(w1, h1);
  const minQ = Math.min(w, h);
  const divW = w > 0 ? w : 1;
  const divH = h > 0 ? h : 1;

  const rUa = rFrom.map((r, c) => {
    const to = rTo[c]!;
    if (!isPill(r, min0) && !isPill(to, min1)) return lerp(r, to, q);
    return lerp(roundness(r, min0), roundness(to, min1), q) * minQ;
  });

  const rH = rUa.map((r) => fmt((r * w1) / divW));
  const rV = rUa.map((r) => fmt((r * h1) / divH));
  return formatElliptical(rH, rV);
}

function formatElliptical(rH: number[], rV: number[]): string {
  return `${rH.map((px) => `${px}px`).join(' ')} / ${rV.map((px) => `${px}px`).join(' ')}`;
}

/** Full while the trigger reads as solid, easing to nothing as it vanishes. */
function triggerCornerWeight(alpha: number): number {
  const t = Math.min(1, Math.max(0, alpha / 0.5));
  return t * t * (3 - 2 * t);
}

/**
 * Compensated `border-radius` for the frozen destination group while the
 * trigger and item snapshots crossfade.
 *
 * Each snapshot bakes its element's own corners and is stretched to the
 * group (`object-fit: fill`), so in the frozen `(w1, h1)` space its corner is
 * a constant ellipse: `r·w1/w0 × r·h1/h0` for the `from` snapshot, `r` for
 * the `to` one. The clip takes, per corner and axis, the larger of the two,
 * each weighted by how visible its snapshot is, so neither snapshot's corner
 * pokes outside the silhouette or leaves a gap inside it.
 *
 * The item snapshot sits underneath at full opacity and only the trigger
 * fades (see the structural styles), so while the trigger's weight eases off
 * the uncovered sliver shows the item, never the page through a crescent.
 * Endpoints land exactly on the live corners, and nothing on the live page is
 * restyled, so borders, shadows and children stay intact.
 */
export function crossfadeMorphRadiusAt(
  rFrom: MorphRadiusCorners,
  rTo: MorphRadiusCorners,
  triggerAlpha: number,
  itemSide: 'from' | 'to',
  box: { w0: number; h0: number; w1: number; h1: number },
): string {
  const { w0, h0, w1, h1 } = box;
  const sx = w0 > 0 ? w1 / w0 : 1;
  const sy = h0 > 0 ? h1 / h0 : 1;
  const kTrigger = triggerCornerWeight(triggerAlpha);
  const kItem = Math.min(1, Math.max(0, 1 - triggerAlpha));
  const kFrom = itemSide === 'from' ? kItem : kTrigger;
  const kTo = itemSide === 'to' ? kItem : kTrigger;
  const rH = rFrom.map((r, c) => fmt(Math.max(r * sx * kFrom, rTo[c]! * kTo)));
  const rV = rFrom.map((r, c) => fmt(Math.max(r * sy * kFrom, rTo[c]! * kTo)));
  return formatElliptical(rH, rV);
}
