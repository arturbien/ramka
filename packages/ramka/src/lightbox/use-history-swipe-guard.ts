'use client';

import * as React from 'react';

import { LightboxSlidesDataAttributes } from './lightbox-data-attributes';

/**
 * Block the trackpad back/forward history swipe while the lightbox is
 * mounted, without taking native horizontal scrolling away from Slides.
 *
 * Safari ignores `overscroll-behavior-x` for this: a purely horizontal delta
 * at an `overscroll-behavior` boundary is deliberately reported as unhandled
 * so the swipe can start (WebKit r291497, bug 240183). What WebKit does honor
 * is the page's verdict on the first wheel event of a gesture — only that
 * event can start a swipe, and a canceled one counts as handled. So cancel
 * the horizontal wheel events nothing under the pointer can scroll.
 *
 * WebKit only: Chrome and Firefox already stop the swipe at Content's
 * `overscroll-behavior: contain`, and canceling there would only cost the
 * rubber band at the first slide.
 *
 * The listener is only attached while Slides can't scroll left. Under a
 * non-passive wheel listener, Safari decides from the main frame alone that a
 * leftward gesture will start a back swipe whenever there is history, and
 * skips scrolling it (`willWheelEventStartSwipeGesture`) — Slides could never
 * scroll left. At the left edge, or in vertical Slides, there is nothing to
 * lose: a mostly vertical gesture is never a swipe candidate.
 *
 * `passive: false` must be explicit: WebKit and Chrome make wheel listeners
 * on `document` passive by default. Three-finger and Magic Mouse swipes are
 * a separate event type that no page can cancel.
 */
export function useHistorySwipeGuard(mounted: boolean, contentRef: React.RefObject<HTMLElement | null>): void {
  React.useEffect(() => {
    // GestureEvent has only ever shipped in WebKit.
    if (!mounted || !('GestureEvent' in window)) return;
    let attached = false;
    const setAttached = (next: boolean) => {
      if (attached === next) return;
      attached = next;
      if (next) document.addEventListener('wheel', preventHistorySwipe, { capture: true, passive: false });
      else document.removeEventListener('wheel', preventHistorySwipe, { capture: true });
    };
    const update = () => {
      const slides = contentRef.current?.querySelector(`[${LightboxSlidesDataAttributes.slides}]`);
      setAttached(!slides || !canScrollHorizontally([slides], -1));
    };
    // Slides jump to the opened item a frame or two after mount. Attaching
    // before that, at scroll position 0, leaves Safari skipping the first
    // leftward gesture even once the listener is gone again.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(update);
    });
    document.addEventListener('scroll', update, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('scroll', update, { capture: true });
      setAttached(false);
    };
  }, [mounted, contentRef]);
}

function preventHistorySwipe(event: WheelEvent): void {
  if (!event.cancelable || event.ctrlKey) return;
  const { deltaX, deltaY } = event;
  // WebKit only swipes when |deltaY| < |deltaX| / 2; Chrome's threshold is stricter.
  if (deltaX === 0 || Math.abs(deltaY) >= Math.abs(deltaX)) return;
  if (canScrollHorizontally(event.composedPath(), deltaX)) return;
  event.preventDefault();
}

const SCROLLABLE_OVERFLOW = new Set(['auto', 'scroll', 'overlay']);

function canScrollHorizontally(path: EventTarget[], deltaX: number): boolean {
  const root = document.scrollingElement;
  for (const target of path) {
    if (!(target instanceof Element)) continue;
    const style = getComputedStyle(target);
    const isRoot = target === root;
    const max = target.scrollWidth - target.clientWidth;
    const scrollable = isRoot
      ? style.overflowX !== 'hidden' && style.overflowX !== 'clip'
      : SCROLLABLE_OVERFLOW.has(style.overflowX);
    if (scrollable && max > 0) {
      // RTL scrollers run from -max to 0.
      const start = style.direction === 'rtl' ? -max : 0;
      const position = target.scrollLeft - start;
      if (deltaX < 0 ? position > 0.5 : position < max - 0.5) return true;
      if (style.overscrollBehaviorX === 'contain' || style.overscrollBehaviorX === 'none') return false;
    }
    if (isRoot) return false;
  }
  return false;
}
