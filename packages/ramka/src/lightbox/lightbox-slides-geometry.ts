/**
 * Shared offset-geometry for `Lightbox.Slides` and scroll-linked chrome
 * (`Lightbox.ThumbnailStrip`). Uses layout properties (`offsetLeft` / `offsetWidth`)
 * so measurements stay reliable inside portals / dialogs on mobile Safari.
 *
 * Slides may be full-viewport or content-sized (snug around media). Snap
 * positions are stored per slide so variable widths stay correct.
 *
 * Everything here works in **track positions** — distance from the track's
 * start edge (inline-start for a horizontal track, top for a vertical one), so
 * index order and position order agree in every direction.
 * `lightbox-direction.ts` converts to and from physical `scrollLeft` /
 * `scrollTop`; nothing in this module branches on direction beyond the one
 * measurement step that needs it.
 *
 * `offsetLeft` / `offsetTop` are relative to `offsetParent`, not the scroll
 * container. A static-positioned scroller inside a positioned dialog (centered
 * stage) makes every slide's offset include the stage inset — using that as a
 * scroll position leaves index 0 occupying the first ~half-viewport of scroll.
 */

import { toInlineOffset, trackClientSize, type TrackFlow } from './lightbox-direction';

/**
 * Slide left (or, for `ttb`, top) edge in the scroller's content coordinates
 * — physical, not yet mirrored for RTL.
 */
function slideOffsetInViewport(slide: HTMLElement, viewport: HTMLElement, flow: TrackFlow): number {
  const vertical = flow === 'ttb';
  const offsetOf = (el: HTMLElement) => (vertical ? el.offsetTop : el.offsetLeft);
  if (slide.offsetParent === viewport) {
    return offsetOf(slide);
  }
  // Shared containing block (typical: both sit in a `position: fixed` dialog).
  // Offsets are scroll-invariant, so do not add the scroll position.
  if (slide.offsetParent === viewport.offsetParent) {
    return offsetOf(slide) - offsetOf(viewport);
  }
  // Rect fallback. Adding the scroll position is right in every direction: it
  // is the scroll translation applied to the content, and it is 0 at the
  // track's start edge either way (just negative-going under RTL).
  const slideRect = slide.getBoundingClientRect();
  const viewportRect = viewport.getBoundingClientRect();
  return vertical
    ? slideRect.top - viewportRect.top + viewport.scrollTop
    : slideRect.left - viewportRect.left + viewport.scrollLeft;
}

export const SLIDE_SELECTOR = '[data-ramka-slide]';

export interface SlidesGeometry {
  /**
   * Track scroll position that centers each slide (length = `count`). Prefer
   * this over `base + index * step` when slide sizes can differ.
   */
  offsets: number[];
  /** Track position that centers slide 0 (`offsets[0]`). */
  base: number;
  /**
   * Stride between slide 0 and 1 when the track is uniform. Kept for callers
   * that only need a representative step; navigation should use `offsets`.
   */
  step: number;
  /** Number of slide boxes measured. */
  count: number;
}

/**
 * Measure per-slide snap offsets from layout values, as track positions.
 */
export function measureSlidesGeometry(viewport: HTMLElement, flow: TrackFlow = 'ltr'): SlidesGeometry {
  const slides = viewport.querySelectorAll<HTMLElement>(SLIDE_SELECTOR);
  const count = slides.length;
  const clientSize = trackClientSize(viewport, flow) || 1;
  if (count === 0) return { offsets: [], base: 0, step: clientSize, count: 0 };

  // The RTL flip mirrors around the *client* box, not the scroll box.
  // `offsetLeft` is measured from the scroller's padding-box left edge, and an
  // RTL flex row packs slide 0 against the right edge and overflows leftward —
  // so slide 0 sits near `clientWidth` and later slides go *negative*.
  // Mirroring around `scrollWidth` would offset every slide by the overflow.
  const referenceSize = flow === 'rtl' ? clientSize : 0;

  const offsets = Array.from(slides, (slide) => {
    const size = (flow === 'ttb' ? slide.offsetHeight : slide.offsetWidth) || clientSize;
    const physical = slideOffsetInViewport(slide, viewport, flow);
    const start = flow === 'rtl' ? toInlineOffset(physical, size, referenceSize, 'rtl') : physical;
    // Track position that centers this slide (0 for a scrollport-sized slide
    // at the track's start edge).
    return start + size / 2 - clientSize / 2;
  });
  const base = offsets[0] ?? 0;
  const rawStep = count > 1 ? offsets[1]! - offsets[0]! : clientSize;
  const step = rawStep > 0 ? rawStep : clientSize;
  return { offsets, base, step, count };
}

/** True when two measurements describe the same snap offsets. */
export function slidesGeometryEqual(a: SlidesGeometry, b: SlidesGeometry): boolean {
  return (
    a.base === b.base &&
    a.step === b.step &&
    a.count === b.count &&
    a.offsets.length === b.offsets.length &&
    a.offsets.every((offset, i) => offset === b.offsets[i])
  );
}

/** True when snap offsets match a uniform `base + i * step` track. */
export function slidesGeometryIsUniform(geometry: SlidesGeometry): boolean {
  const { offsets, count, base, step } = geometry;
  if (count < 2 || offsets.length !== count) return true;
  return offsets.every((offset, i) => Math.abs(offset - (base + i * step)) < 1);
}

/** Track position that centers `index`, clamped to the measured range. */
export function slideTrackPositionForIndex(index: number, geometry: SlidesGeometry): number {
  const { offsets, count, base, step } = geometry;
  if (count <= 0) return 0;
  const i = Math.min(Math.max(0, index), count - 1);
  return offsets[i] ?? base + i * step;
}

/** Nearest slide index for a track scroll position. */
export function slideIndexFromTrackPosition(position: number, geometry: SlidesGeometry): number {
  const { offsets, count, base, step } = geometry;
  if (count <= 1) return 0;

  // Fast path: uniform stride (full-bleed slides). A geometry with no stored
  // offsets is uniform by construction (`Lightbox.VirtualSlides`).
  if ((offsets.length === 0 || slidesGeometryIsUniform(geometry)) && step > 0) {
    return Math.min(count - 1, Math.max(0, Math.round((position - base) / step)));
  }

  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < offsets.length; i++) {
    const dist = Math.abs(position - offsets[i]!);
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  }
  return best;
}

/**
 * Logical scroll progress 0→1 over the index range, from a track position.
 * Piecewise-linear across per-slide snap offsets so variable-size tracks stay
 * aligned with equal-offset thumbnail-strip keyframes (one stop per index).
 */
export function slidesScrollProgressAt(position: number, geometry: SlidesGeometry): number {
  const { offsets, count, base, step } = geometry;
  if (count <= 1) return 0;

  if (offsets.length === count) {
    const first = offsets[0]!;
    const last = offsets[count - 1]!;
    if (position <= first) return 0;
    if (position >= last) return 1;
    for (let i = 0; i < count - 1; i++) {
      const a = offsets[i]!;
      const b = offsets[i + 1]!;
      if (position <= b) {
        const t = (position - a) / (b - a || 1);
        return (i + t) / (count - 1);
      }
    }
    return 1;
  }

  // Legacy geometry without offsets.
  const logicalMax = Math.max(0, count - 1) * step;
  if (logicalMax <= 0) return 0;
  return Math.min(1, Math.max(0, (position - base) / logicalMax));
}
