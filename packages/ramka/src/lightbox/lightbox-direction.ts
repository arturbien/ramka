/**
 * Reading-direction and orientation primitives.
 *
 * Slide snap geometry (`lightbox-slides-geometry.ts`) and thumbnail-strip
 * travels (`lightbox-thumbnail-strip-geometry.ts`) both work in a *logical
 * track* space: position 0 is the track's start edge and grows toward its
 * end, so index order and position order always agree. A horizontal track
 * runs along the inline axis (mirrored under RTL); a vertical one runs top to
 * bottom whatever the reading direction. This module is the only place that
 * maps that space onto the physical DOM — keep direction and orientation
 * checks here rather than in the measurement or navigation math.
 *
 * Per CSSOM an RTL scroller reports `scrollLeft` as `0` at the inline-start
 * (right) edge, running negative to `-(scrollWidth - clientWidth)`. Chrome 85+,
 * Firefox, and Safari all follow that; the old reversed positive-range model is
 * gone from every browser ramka supports.
 */

/** Reading direction of the text. Mirrors the HTML `dir` attribute. */
export type TextDirection = 'ltr' | 'rtl';

/** The axis slides advance along. */
export type LightboxOrientation = 'horizontal' | 'vertical';

/** The physical axis a pull-to-close travels along, in either direction. */
export type LightboxPullAxis = 'horizontal' | 'vertical';

/**
 * `Lightbox.Content` `pullToClose`: off, `true` (across the slides track),
 * one physical axis, or `'both'` for whichever axis the drag commits to.
 */
export type LightboxPullToClose = boolean | LightboxPullAxis | 'both';

/**
 * Which way a slides track advances: along the inline axis in either reading
 * direction, or top to bottom (`ttb`) for a vertical track.
 */
export type TrackFlow = TextDirection | 'ttb';

export function trackFlow(orientation: LightboxOrientation, dir: TextDirection): TrackFlow {
  return orientation === 'vertical' ? 'ttb' : dir;
}

export function trackAxis(flow: TrackFlow): LightboxOrientation {
  return flow === 'ttb' ? 'vertical' : 'horizontal';
}

/**
 * Whether a physical drag delta along the track (`+` = right / down) pulls
 * content past the track's start edge rather than its end. RTL starts on the
 * right, so a leftward drag overscrolls its start.
 */
export function overscrollsTrackStart(flow: TrackFlow, physicalDelta: number): boolean {
  return (flow === 'rtl' ? -physicalDelta : physicalDelta) > 0;
}

/**
 * Scroll position as a distance from the track's start edge (never negative).
 *
 * The `|| 0` normalizes the `-0` that negating zero yields. A scroller treats
 * the two identically, but `-0` leaks into `Object.is` comparisons and
 * serialized state, so keep it out of the track space entirely.
 */
export function readTrackScroll(viewport: HTMLElement, flow: TrackFlow): number {
  if (flow === 'ttb') return viewport.scrollTop;
  return flow === 'rtl' ? -viewport.scrollLeft || 0 : viewport.scrollLeft;
}

/** Scroll to a distance from the track's start edge. */
export function writeTrackScroll(viewport: HTMLElement, flow: TrackFlow, position: number): void {
  if (flow === 'ttb') viewport.scrollTop = position;
  else viewport.scrollLeft = flow === 'rtl' ? -position || 0 : position;
}

/** Largest track scroll position (`0` when the track doesn't overflow). */
export function trackScrollMax(viewport: HTMLElement, flow: TrackFlow): number {
  const max =
    flow === 'ttb' ? viewport.scrollHeight - viewport.clientHeight : viewport.scrollWidth - viewport.clientWidth;
  return max > 0 ? max : 0;
}

/** The scrollport's size along the track. */
export function trackClientSize(viewport: HTMLElement, flow: TrackFlow): number {
  return flow === 'ttb' ? viewport.clientHeight : viewport.clientWidth;
}

/**
 * Distance from a reference box's inline-start edge, given a physical `left`
 * offset measured from that box's *left* edge.
 *
 * RTL mirrors the axis around `referenceWidth`, so the caller has to pass the
 * box `left` is actually relative to. For `offsetLeft` inside a scroller that is
 * the client box, not the scroll box: RTL content packs against the right edge
 * of the client box and overflows leftward, giving later children negative
 * offsets. Mirroring around `scrollWidth` instead shifts every result by the
 * overflow — a bug that unit tests will happily agree with, since the fixture
 * and the implementation share the assumption.
 *
 * `referenceWidth` is ignored in LTR, where `left` is already the inline offset.
 */
export function toInlineOffset(left: number, width: number, referenceWidth: number, dir: TextDirection): number {
  return dir === 'rtl' ? referenceWidth - (left + width) : left;
}

/**
 * Index step for a navigation arrow key, or `0` for keys that don't navigate.
 * Vertical keys follow document order; horizontal keys mirror on an RTL
 * track so `ArrowLeft` advances an RTL carousel. A vertical track never
 * mirrors, so neither do its horizontal keys.
 */
export function arrowKeyIndexDelta(key: string, flow: TrackFlow): number {
  switch (key) {
    case 'ArrowRight':
      return flow === 'rtl' ? -1 : 1;
    case 'ArrowLeft':
      return flow === 'rtl' ? 1 : -1;
    case 'ArrowDown':
      return 1;
    case 'ArrowUp':
      return -1;
    default:
      return 0;
  }
}

/**
 * Sign mapping a physical x delta onto the inline axis: `+1` in LTR, `-1` in
 * RTL. Lets a caller turn measured physical distances into inline ones without
 * knowing the width of the box they sit in — the box origin cancels out of any
 * delta between two positions inside it.
 */
export function inlineAxisSign(dir: TextDirection): 1 | -1 {
  return dir === 'rtl' ? -1 : 1;
}

/**
 * Physical `translateX` that brings an inline travel distance onto the midline.
 * A track slides opposite its travel, so the sign flips with direction.
 */
export function inlineTrackTranslateX(travel: number, dir: TextDirection): number {
  return -travel * inlineAxisSign(dir);
}
