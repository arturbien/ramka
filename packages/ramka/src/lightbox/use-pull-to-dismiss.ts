'use client';

import * as React from 'react';

import { clamp } from './gesture-shared';
import {
  alongAxis,
  canPullAlong,
  computeAxisPullTransform,
  computePullVelocity,
  isPullModeAxis,
  resolvePullLockAxis,
  shouldDismissPull,
  springEasingLinear,
  wheelAxis,
  type PullAxis,
  type PullMode,
  type PullTrack,
} from './pull-math';
import { LightboxContentCssVars } from './lightbox-css-vars';
import { overscrollsTrackStart, readTrackScroll, trackAxis, trackScrollMax } from './lightbox-direction';
import { LightboxSlidesDataAttributes } from './lightbox-data-attributes';
import type { InitializedRef } from '../react-compat';

const useLayoutEffect = typeof window !== 'undefined' ? React.useLayoutEffect : React.useEffect;

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DIRECTION_LOCK_DISTANCE = 6;
const DISMISS_DISTANCE = 100;
const DISMISS_VELOCITY = 400;
const SNAP_DURATION = 270;
// Critically damped (no overshoot). A higher `settle` front-loads the motion so
// most of the distance is covered early and the spring arrives decisively,
// trimming the soft asymptotic tail that reads as "lazy".
const SNAP_DAMPING = 1;
const SNAP_SETTLE = 7.5;
// Fallback for engines without CSS `linear()` easing support (pre-2024 Safari).
// A firm, no-overshoot decelerating ease matching the near-critically-damped
// spring below (velocity follow-through is lost, but it won't look bouncy).
const SNAP_EASING_FALLBACK = 'cubic-bezier(0.33, 1, 0.68, 1)';
// Clamp the normalized release velocity fed into the spring so a tiny pull
// released with a quick flick can't blow up the follow-through.
const MAX_SNAP_VELOCITY = 2.5;
const MIN_SCALE = 0.85;
const VELOCITY_SAMPLES = 5;
// A same-axis pull needs the track resting at its edge, not just the edge
// slide active: a touch while the snap still settles belongs to the scroll.
// The start edge rests at exactly 0; the end is measured against
// `scrollHeight - clientHeight`, which rounds to whole pixels while the
// scroll position can be fractional.
const TRACK_END_SLACK = 1;

/**
 * Interactive / opt-out targets that must not start a touch pull. Matches the
 * Stage-wide hit target: letterbox and empty Stage area can dismiss, but
 * Close / Prev / Next / links / form controls keep their native press.
 * Authors can mark custom chrome with `data-ramka-no-pull`.
 */
const PULL_IGNORED_TARGET_SELECTOR = [
  'a[href]',
  'button',
  'input',
  'select',
  'textarea',
  'label',
  'summary',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="button"]',
  '[role="link"]',
  '[role="menuitem"]',
  '[role="option"]',
  '[role="switch"]',
  '[role="tab"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="slider"]',
  '[data-ramka-no-pull]',
].join(',');

function isPullIgnoredTarget(target: Element): boolean {
  return Boolean(target.closest(PULL_IGNORED_TARGET_SELECTOR));
}

/**
 * CSS custom property exposing pull progress (0 at rest → 1 at the dismiss
 * threshold) on both the content and backdrop elements while a drag is in
 * flight. The library deliberately does NOT hardcode a backdrop opacity
 * curve — consumers derive whatever styling they like (backdrop opacity,
 * blur, chrome fade, image scale) from this variable, e.g.
 * `opacity: calc(1 - var(--lightbox-pull-progress, 0) * 0.6)`.
 *
 * @see LightboxContentCssVars.pullProgress
 */
const PULL_PROGRESS_VAR = LightboxContentCssVars.pullProgress;

/**
 * CSS custom properties publishing the snap-back's duration and easing while a
 * cancelled pull springs back to rest. They make the item spring the single
 * source of truth for the snap-back: consumers reference these in their
 * transition so anything derived from {@link PULL_PROGRESS_VAR} (backdrop
 * opacity, chrome, blur) eases back on the exact same curve and duration.
 * Set on release, removed once at rest, so open/close fades keep their own
 * timing via the consumer's `var(..., fallback)`.
 */
const PULL_SNAP_DURATION_VAR = LightboxContentCssVars.pullSnapDuration;
const PULL_SNAP_EASING_VAR = LightboxContentCssVars.pullSnapEasing;

// Feature-detect CSS `linear()` easing once. When unsupported (pre-2024 Safari)
// both the WAAPI transform animation and the published CSS var use the static
// fallback curve, so they can never disagree.
const supportsLinearEasing =
  typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
    ? CSS.supports('transition-timing-function', 'linear(0, 1)')
    : false;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface PullToDismissOptions {
  /**
   * The Root's `open` state. A reopen can land while Content is still mounted
   * from the previous close (Android Blink holds the portal mounted through
   * the close View Transition, and a close interrupted by a reopen never
   * unmounts) — the opening edge is when leftover dismiss state from that
   * close gets reset.
   */
  open: boolean;
  contentRef: React.RefObject<HTMLElement | null>;
  backdropRef: React.RefObject<HTMLElement | null>;
  /** The currently-active slide element, tracked in context by Lightbox.Item. */
  activeItemRef: React.RefObject<HTMLElement | null>;
  /**
   * Shared capture destination from Stage `morphRef`. When set, pull
   * transforms this node (the frame / bezel) instead of the active item,
   * so the carousel can keep clipping neighbors.
   */
  destinationMorphElementRef?: React.RefObject<HTMLElement | null>;
  /**
   * Optional `Lightbox.Stage` host. When set, touch and trackpad wheel
   * pull-to-dismiss only start if the event target is inside Stage — so side
   * panels outside Stage keep native scroll / their own gestures. When
   * null/omitted, any touch or wheel over Content can pull (Content itself is
   * the stage).
   */
  stageRef?: React.RefObject<HTMLElement | null>;
  getZoom: () => number;
  onClose: () => void;
  disabled?: boolean;
  /** Axes a pull may travel along. @default 'vertical' */
  mode?: PullMode;
  /**
   * The gallery's flow and position, read when a pull locks. Only consulted
   * while `slidesViewportRef` holds a mounted `Lightbox.Slides`: a pull along
   * that track starts only as overscroll past its first or last slide (for a
   * trackpad, from a new swipe started there).
   */
  trackRef?: React.RefObject<PullTrack | null>;
  /**
   * True while a `Lightbox.Slides` user scroll/fling is in flight (until
   * `scrollend`). The pull gesture won't start (touch or trackpad) while this
   * is set, so a swipe that turns across the track mid-scroll can't become a
   * dismiss.
   * Stays `false` for non-`Slides` lightboxes, so their pull-to-dismiss is
   * never gated.
   */
  isScrollingRef?: InitializedRef<boolean>;
  /**
   * The `Lightbox.Slides` scroller. A trackpad pull makes it user-unscrollable
   * until the gesture (and its momentum tail) ends: wheel events stay passive,
   * so their along-track component would otherwise scroll the gallery in engines
   * that don't latch the gesture to Content (Safari, Firefox).
   */
  slidesViewportRef?: React.RefObject<HTMLElement | null>;
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

function usePullToDismiss({
  open,
  contentRef,
  backdropRef,
  activeItemRef,
  destinationMorphElementRef,
  stageRef,
  getZoom,
  onClose,
  disabled = false,
  isScrollingRef,
  slidesViewportRef,
  mode = 'vertical',
  trackRef,
}: PullToDismissOptions) {
  const pointerIdRef = React.useRef<number | null>(null);
  const startYRef = React.useRef(0);
  const startXRef = React.useRef(0);
  const directionRef = React.useRef<'none' | PullAxis>('none');
  const velocityHistoryRef = React.useRef<{ position: number; t: number }[]>([]);
  const lastTouchPointRef = React.useRef({ x: Number.NaN, y: Number.NaN });
  const isPullingRef = React.useRef(false);
  const animationRef = React.useRef<Animation | null>(null);
  const dragTargetRef = React.useRef<HTMLElement | null>(null);
  // The element a committed dismiss left transformed (pulled offscreen). Kept
  // so a reopen that reuses the mounted tree can clear that inline transform —
  // nothing else resets it (on a normal close the element unmounts with it).
  const dismissedTargetRef = React.useRef<HTMLElement | null>(null);
  // Last *displayed* (damped) offset along the pull axis, used as the spring
  // amplitude so the release velocity maps to a correctly-scaled follow-through.
  const lastAppliedAlongRef = React.useRef(0);

  const resolveDragTarget = React.useCallback((): HTMLElement | null => {
    return destinationMorphElementRef?.current ?? activeItemRef.current;
  }, [destinationMorphElementRef, activeItemRef]);

  // Trackpad (wheel) pull-to-dismiss state. A two-finger swipe emits a stream
  // of `wheel` events with no explicit end, so gesture completion is inferred
  // from an idle timer.
  // `ignored`: this stream is not a pull (gallery scroll, a refused axis).
  const wheelDirRef = React.useRef<'none' | 'ignored' | PullAxis>('none');
  // The pull axis drives the gesture; the other is follow-along liveliness
  // only. Cross-axis wheel input is less trustworthy than touch (axis blend,
  // jitter, momentum tails), so it is integrated exclusively from events that
  // pass the cross-axis filter below — events mostly along the pull whose
  // modest drift the user actually steered. Strongly off-axis input (a flick
  // and its momentum tail) never reaches the accumulator, and the display is
  // leashed by `computePullTransform`'s asymptotic cross-axis ceiling, so the
  // artifact class (content shoved far off-axis) stays impossible while a
  // diagonal-ish pull keeps its natural give.
  const wheelPullXRef = React.useRef(0);
  const wheelPullYRef = React.useRef(0);
  const wheelCountRef = React.useRef(0);
  const wheelIdleRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  // Once a wheel flick commits to dismissing, ignore the residual momentum
  // stream so it can't start a fresh pull and reset the item transform mid-
  // close (visible as a snap-back on Safari, whose View Transition snapshot is
  // captured a frame after the momentum event that would reset it).
  const wheelDismissedRef = React.useRef(false);
  // Same latch for a pull that resolved to a *snap-back*: the gesture's
  // stream, still flowing when the pull resolved (momentum, a sideways
  // flick's tail), is ignored so it can't restart a pull mid-snap-back.
  // Cleared once that stream stops.
  const wheelTailRef = React.useRef(false);
  // True while this wheel sequence was claimed by a Slides scroll. Outlives
  // `scrollend` until the stream itself stops.
  const wheelLockedByScrollRef = React.useRef(false);
  // Time of the previous wheel event; a gap marks a new trackpad gesture.
  const lastWheelTimeRef = React.useRef(Number.NEGATIVE_INFINITY);
  // Whether the current stream has yet to deliver an event that moves.
  const wheelStreamFreshRef = React.useRef(true);
  // The Slides scroller a trackpad pull locked, with the inline overflow on
  // its scroll axis to restore. Restored verbatim: React won't re-apply its
  // own value.
  const slidesLockRef = React.useRef<{
    viewport: HTMLElement;
    property: 'overflowX' | 'overflowY';
    value: string;
  } | null>(null);

  const slidesTrack = React.useCallback(
    (): PullTrack | null => (slidesViewportRef?.current ? (trackRef?.current ?? null) : null),
    [slidesViewportRef, trackRef],
  );

  const lockSlidesScroll = React.useCallback(() => {
    const viewport = slidesViewportRef?.current;
    // The SSR stand-in (`overflow: clip`) isn't user-scrollable anyway.
    if (slidesLockRef.current || !viewport || viewport.hasAttribute(LightboxSlidesDataAttributes.ssrShift)) return;
    const property = trackRef?.current?.flow === 'ttb' ? 'overflowY' : 'overflowX';
    slidesLockRef.current = { viewport, property, value: viewport.style[property] };
    // `hidden` keeps the scroll offset and programmatic scrolling; only user scroll stops.
    viewport.style[property] = 'hidden';
  }, [slidesViewportRef, trackRef]);

  const unlockSlidesScroll = React.useCallback(() => {
    const lock = slidesLockRef.current;
    if (!lock) return;
    slidesLockRef.current = null;
    // React may have written a new value mid-lock; it wins.
    if (lock.viewport.style[lock.property] === 'hidden') lock.viewport.style[lock.property] = lock.value;
  }, []);

  // The edge rule's physical half: whether the track is scrolled to the edge
  // a same-axis pull of this sign overscrolls.
  const isAtTrackEdge = React.useCallback(
    (track: PullTrack, signedDelta: number): boolean => {
      const viewport = slidesViewportRef?.current;
      if (!viewport) return true;
      const position = readTrackScroll(viewport, track.flow);
      return overscrollsTrackStart(track.flow, signedDelta)
        ? position <= 0
        : position >= trackScrollMax(viewport, track.flow) - TRACK_END_SLACK;
    },
    [slidesViewportRef],
  );

  const cleanup = React.useCallback(() => {
    pointerIdRef.current = null;
    directionRef.current = 'none';
    velocityHistoryRef.current = [];
    lastTouchPointRef.current = { x: Number.NaN, y: Number.NaN };
    isPullingRef.current = false;
    // dragTargetRef is intentionally NOT cleared here — snapBack() and
    // clearTransform() still need it after cleanup runs in handlePointerUp.
  }, []);

  const applyTransform = React.useCallback(
    (axis: PullAxis, rawDeltaX: number, rawDeltaY: number) => {
      const target = dragTargetRef.current;
      if (!target) return;

      const { x, y, scale, progress } = computeAxisPullTransform(
        axis,
        rawDeltaX,
        rawDeltaY,
        DISMISS_DISTANCE,
        MIN_SCALE,
      );

      target.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
      lastAppliedAlongRef.current = alongAxis(axis, x, y);

      // Publish the raw progress and let consumers decide how it maps to
      // visuals. Set it on both the content and the (separately portaled)
      // backdrop so either subtree can react to it.
      const progressValue = String(progress);
      contentRef.current?.style.setProperty(PULL_PROGRESS_VAR, progressValue);
      backdropRef.current?.style.setProperty(PULL_PROGRESS_VAR, progressValue);
    },
    [contentRef, backdropRef],
  );

  const clearTransform = React.useCallback(() => {
    const content = contentRef.current;
    const backdrop = backdropRef.current;
    if (dragTargetRef.current) {
      dragTargetRef.current.style.transform = '';
      dragTargetRef.current = null;
    }
    lastAppliedAlongRef.current = 0;
    for (const el of [content, backdrop]) {
      if (!el) continue;
      el.removeAttribute('data-pulling');
      el.removeAttribute('data-pull-snapping');
      el.style.removeProperty(PULL_PROGRESS_VAR);
      el.style.removeProperty(PULL_SNAP_DURATION_VAR);
      el.style.removeProperty(PULL_SNAP_EASING_VAR);
    }
  }, [contentRef, backdropRef]);

  const snapBack = React.useCallback(
    (velocity = 0) => {
      const target = dragTargetRef.current;
      const content = contentRef.current;
      const backdrop = backdropRef.current;
      const release = lastAppliedAlongRef.current;

      // Honor reduced-motion: snap straight to rest with no spring (mirrors the
      // zoom animations, which already collapse to a 0ms transition). The var
      // published below goes to 0ms too, so the backdrop/chrome fade is instant
      // in lockstep.
      const prefersReducedMotion =
        typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const duration = prefersReducedMotion ? 0 : SNAP_DURATION;

      // Feed the release velocity into a spring so the snap-back continues in the
      // gesture's direction (follow-through) before settling, like native iOS —
      // instead of reversing from a dead stop. Normalize the pointer velocity
      // (px/s) against the animation window and the displayed pull amplitude:
      // `d(fraction)/d(progress)|0 = velocity * durationSeconds / release`.
      // Positive means "still moving away from rest", which the spring carries on.
      const normalizedVelocity =
        duration > 0 && Math.abs(release) > 1
          ? clamp((velocity * (duration / 1000)) / release, -MAX_SNAP_VELOCITY, MAX_SNAP_VELOCITY)
          : 0;

      // Single source of truth for the snap-back timing. The same duration+easing
      // drives the item's WAAPI transform below AND is published as CSS vars so
      // consumer visuals keyed to `--lightbox-pull-progress` (backdrop opacity,
      // chrome, blur) spring back on the identical curve. The easing is a
      // normalized (dimensionless) fraction, so it maps 1:1 onto opacity despite
      // the different amplitude — follow-through and the no-overshoot guarantee
      // included.
      const snapEasing = supportsLinearEasing
        ? springEasingLinear(normalizedVelocity, SNAP_DAMPING, SNAP_SETTLE)
        : SNAP_EASING_FALLBACK;

      // Hand backdrop/chrome styling back to the consumer: publish the snap
      // timing, drop `data-pulling` (re-enabling the transition they suppressed
      // while pulling), latch `data-pull-snapping` so pull-only layout stays
      // until the item is parked, and reset progress to 0 so that transition —
      // now on the item's curve+duration — eases everything back to rest.
      for (const el of [content, backdrop]) {
        if (!el) continue;
        el.style.setProperty(PULL_SNAP_DURATION_VAR, `${duration}ms`);
        el.style.setProperty(PULL_SNAP_EASING_VAR, snapEasing);
        el.removeAttribute('data-pulling');
        el.setAttribute('data-pull-snapping', '');
        el.style.setProperty(PULL_PROGRESS_VAR, '0');
      }

      if (!target) {
        dragTargetRef.current = null;
        for (const el of [content, backdrop]) {
          el?.removeAttribute('data-pull-snapping');
        }
        return;
      }

      const currentTransform = target.style.transform;

      // Clear the inline transform BEFORE starting the animation. The WAAPI
      // animation layer overrides computed values during playback, so the
      // cleared inline style is invisible while the animation runs. When the
      // animation finishes and is cancelled, the underlying computed value is
      // already clean — no flash.
      target.style.transform = '';

      const keyframes = [{ transform: currentTransform }, { transform: 'translate(0, 0) scale(1)' }];

      let targetAnim: Animation;
      try {
        targetAnim = target.animate(keyframes, { duration, easing: snapEasing });
      } catch {
        // Easing rejected (e.g. `linear()` unsupported) — fall back to a static curve.
        targetAnim = target.animate(keyframes, { duration, easing: SNAP_EASING_FALLBACK });
      }

      animationRef.current = targetAnim;

      targetAnim.finished
        .then(() => {
          animationRef.current = null;
          targetAnim.cancel();
          dragTargetRef.current = null;
          // Fully at rest — drop the inline vars so the consumer's fallbacks
          // (`var(--lightbox-pull-progress, 0)`, and their own open/close timing)
          // take over cleanly.
          for (const el of [content, backdrop]) {
            el?.style.removeProperty(PULL_PROGRESS_VAR);
            el?.style.removeProperty(PULL_SNAP_DURATION_VAR);
            el?.style.removeProperty(PULL_SNAP_EASING_VAR);
            el?.removeAttribute('data-pull-snapping');
          }
        })
        .catch(() => {
          // Animation cancelled — cleanup already handled
        });
    },
    [contentRef, backdropRef],
  );

  const computeVelocity = React.useCallback(() => computePullVelocity(velocityHistoryRef.current), []);

  // Clear everything a committed dismiss deliberately leaves behind for the
  // close animation: `data-pull-dismissing` (chrome stays hidden through the
  // close), the pull progress + snap vars (backdrop stays faded), the wheel
  // momentum latches, and the dismissed item's inline transform. Idempotent —
  // all no-ops after a close that unmounted normally.
  const resetDismissState = React.useCallback(() => {
    wheelDismissedRef.current = false;
    wheelTailRef.current = false;
    unlockSlidesScroll();
    const dismissed = dismissedTargetRef.current;
    if (dismissed) {
      dismissed.style.transform = '';
      dismissedTargetRef.current = null;
    }
    for (const el of [contentRef.current, backdropRef.current]) {
      if (!el) continue;
      el.removeAttribute('data-pulling');
      el.removeAttribute('data-pull-snapping');
      el.removeAttribute('data-pull-dismissing');
      el.style.removeProperty(PULL_PROGRESS_VAR);
      el.style.removeProperty(PULL_SNAP_DURATION_VAR);
      el.style.removeProperty(PULL_SNAP_EASING_VAR);
    }
  }, [contentRef, backdropRef, unlockSlidesScroll]);

  // Reset on the OPENING edge, not on mount: when a reopen interrupts an
  // in-flight close, Content (and this hook) never unmounted, so the mount
  // reset below doesn't run and the previous dismiss's state would leak into
  // the new session — backdrop stuck faded at the stale pull progress, chrome
  // stuck hidden by `data-pull-dismissing`, and taps refused by the zoom
  // gesture (it treats that attribute as "pull in progress"). Never on the
  // closing edge: `data-pull-dismissing` must survive the close animation.
  // Layout effect: the reveal commit runs inside the open View Transition's
  // update callback, so the stale state has to be gone synchronously, before
  // the transition captures and paints the new state.
  useLayoutEffect(() => {
    if (!open) return;
    resetDismissState();
  }, [open, resetDismissState]);

  React.useEffect(() => {
    if (disabled) return;
    const el = contentRef.current;
    if (!el) return;

    // Fresh mount — clear any dismiss state left over from a prior close (in
    // case the same element is reused).
    resetDismissState();

    const handlePointerDown = (event: PointerEvent) => {
      // Touch-only gesture — ignore mouse and pen
      if (event.pointerType !== 'touch') return;
      if (pointerIdRef.current !== null) return;
      // A Lightbox.Slides swipe/fling is in flight — don't start a pull.
      if (isScrollingRef?.current) return;

      const target = event.target as HTMLElement | null;
      if (!target) return;

      // Match wheel: when Stage is mounted, only touches inside it can start a
      // pull — side panels outside Stage keep their own gestures.
      const stage = stageRef?.current;
      if (stage && !stage.contains(target)) return;

      // Stage-wide hit target (letterbox, empty Stage, decorative chrome) —
      // but don't steal presses on real controls.
      if (isPullIgnoredTarget(target)) return;

      // Drag the shared Stage morph target when set, else the active item —
      // even if the finger landed on Stage padding rather than the media.
      const dragTarget = resolveDragTarget();
      if (!dragTarget) return;

      // Don't activate if zoomed or if zoom gestures are in progress
      if (getZoom() > 1) return;
      if (el.hasAttribute('data-zooming')) return;

      // Cancel any in-progress snap-back
      if (animationRef.current) {
        animationRef.current.cancel();
        animationRef.current = null;
        clearTransform();
      }

      dragTargetRef.current = dragTarget;
      pointerIdRef.current = event.pointerId;
      startYRef.current = event.clientY;
      startXRef.current = event.clientX;
      directionRef.current = 'none';
      velocityHistoryRef.current = [];
    };

    // One step of a touch drag, fed by both `pointermove` and `touchmove`:
    // where the browser starts a native pan (a vertical track's own axis),
    // the pull has to lock — and cancel that pan — from whichever arrives
    // first. The pair report the same point each frame, so the second is
    // skipped. Returns whether the drag is a pull.
    const stepTouchPull = (clientX: number, clientY: number, timeStamp: number): boolean => {
      // Abort if zoom changed or zoom gesture started mid-pull
      if (getZoom() > 1 || el.hasAttribute('data-zooming')) {
        if (isPullingRef.current) {
          isPullingRef.current = false;
          snapBack();
        }
        cleanup();
        return false;
      }

      let deltaX = clientX - startXRef.current;
      let deltaY = clientY - startYRef.current;

      // Direction lock: determine gesture direction after a small movement
      if (directionRef.current === 'none') {
        const track = slidesTrack();
        let axis = resolvePullLockAxis(mode, deltaX, deltaY, DIRECTION_LOCK_DISTANCE, track);
        if (axis === 'pending') return false;
        if (
          axis !== 'none' &&
          track &&
          trackAxis(track.flow) === axis &&
          !isAtTrackEdge(track, alongAxis(axis, deltaX, deltaY))
        ) {
          axis = 'none';
        }
        if (axis === 'none') {
          cleanup();
          return false;
        }
        directionRef.current = axis;
        // Re-anchor the origin to where the pull was recognized so the image
        // starts moving from 0. Otherwise the first frame would jump by the
        // distance the finger already traveled during direction detection —
        // a visible snap that grows the faster the pull begins. From here the
        // image trails the finger smoothly from rest.
        startXRef.current = clientX;
        startYRef.current = clientY;
        deltaX = 0;
        deltaY = 0;
      }

      const axis = directionRef.current;
      const last = lastTouchPointRef.current;
      if (isPullingRef.current && last.x === clientX && last.y === clientY) return true;
      lastTouchPointRef.current = { x: clientX, y: clientY };

      // We're pulling — track velocity and apply visual feedback
      if (!isPullingRef.current) {
        isPullingRef.current = true;
        el.setAttribute('data-pulling', '');
        backdropRef.current?.setAttribute('data-pulling', '');
        try {
          el.setPointerCapture(pointerIdRef.current!);
        } catch {
          // `NotFoundError` for a pointer the engine no longer reports as
          // active. Capture only keeps moves flowing past Content's edges;
          // the pull works without it.
        }
      }

      const history = velocityHistoryRef.current;
      if (history[history.length - 1]?.t !== timeStamp) {
        history.push({ position: alongAxis(axis, clientX, clientY), t: timeStamp });
        if (history.length > VELOCITY_SAMPLES) history.shift();
      }

      applyTransform(axis, deltaX, deltaY);
      return true;
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerId !== pointerIdRef.current) return;
      stepTouchPull(event.clientX, event.clientY, event.timeStamp);
    };

    const handlePointerUp = (event: PointerEvent) => {
      if (event.pointerId !== pointerIdRef.current) return;

      const wasPulling = isPullingRef.current;
      const delta =
        directionRef.current === 'horizontal' ? event.clientX - startXRef.current : event.clientY - startYRef.current;
      const velocity = computeVelocity();

      cleanup();

      if (!wasPulling) return;

      if (shouldDismissPull(delta, velocity, DISMISS_DISTANCE, DISMISS_VELOCITY)) {
        // Hand off from "pulling" to "dismissing": `data-pulling` is dropped so
        // the backdrop can run its close fade, but chrome hidden while pulling
        // must stay hidden through the close animation (otherwise it flashes
        // back in as the content fades out). `data-pull-dismissing` carries that state.
        el.setAttribute('data-pull-dismissing', '');
        el.removeAttribute('data-pulling');
        backdropRef.current?.removeAttribute('data-pulling');
        dismissedTargetRef.current = dragTargetRef.current;
        dragTargetRef.current = null;
        onClose();
      } else {
        snapBack(velocity);
      }
    };

    const handlePointerCancel = (event: PointerEvent) => {
      if (event.pointerId !== pointerIdRef.current) return;
      const wasPulling = isPullingRef.current;
      cleanup();
      if (wasPulling) {
        snapBack();
      }
    };

    // Only prevent native scrolling once the gesture is committed to a pull.
    // Before direction is determined, allow native behavior so gallery
    // swiping works unimpeded.
    const handleTouchMove = (event: TouchEvent) => {
      if (pointerIdRef.current === null || event.touches.length !== 1) return;
      const touch = event.touches[0]!;
      // Not cancelable once a native pan has begun; its `pointercancel`
      // snaps the pull back.
      if (stepTouchPull(touch.clientX, touch.clientY, event.timeStamp) && event.cancelable) {
        event.preventDefault();
      }
    };

    // -----------------------------------------------------------------
    // Trackpad pull-to-dismiss — a two-finger swipe arrives as a stream of
    // pixel-mode wheel events. Mirror the touch gesture: move the image with
    // the swipe, then dismiss past the threshold or snap back.
    // -----------------------------------------------------------------
    const WHEEL_IDLE_END = 90;
    // Wheel silence that ends a stream: in-gesture and momentum events arrive
    // a frame apart (~8–33ms, 30Hz included); fingers lifting and landing
    // again take longer.
    const WHEEL_STREAM_GAP = 50;
    // Require several events so a single discrete mouse-wheel notch (which can
    // exceed the dismiss distance in one step) can't dismiss — trackpads emit
    // many small events per swipe.
    const MIN_WHEEL_EVENTS = 3;
    // A trackpad swipe ramps up from a few px per event; Chrome reports a
    // mouse-wheel notch as ~100px in pixel mode. Edge pulls along the track
    // need a trackpad-sized first event, so spinning a wheel past a vertical
    // gallery's last slide pages nowhere instead of closing.
    const WHEEL_EDGE_START_MAX = 40;
    // A locked pull listens to its own axis only. Events at least this ratio
    // off-axis (above the jitter floor) are foreign — a flick across the pull
    // or its momentum tail, never part of the gesture.
    const WHEEL_CROSS_AXIS_RATIO = 2;
    const WHEEL_CROSS_AXIS_FLOOR = 4;

    const resetWheel = () => {
      wheelDirRef.current = 'none';
      wheelPullXRef.current = 0;
      wheelPullYRef.current = 0;
      wheelCountRef.current = 0;
      wheelLockedByScrollRef.current = false;
      if (wheelIdleRef.current) {
        clearTimeout(wheelIdleRef.current);
        wheelIdleRef.current = null;
      }
    };

    const isWheelPulling = () => wheelDirRef.current === 'vertical' || wheelDirRef.current === 'horizontal';

    const finishWheel = (dismissNow: boolean) => {
      const wasPulling = isWheelPulling();
      const pulled = wheelDirRef.current === 'horizontal' ? wheelPullXRef.current : wheelPullYRef.current;
      const count = wheelCountRef.current;
      resetWheel();
      if (!wasPulling) return;

      const shouldDismiss = (dismissNow || Math.abs(pulled) >= DISMISS_DISTANCE) && count >= MIN_WHEEL_EVENTS;

      if (shouldDismiss) {
        // Latch: swallow the trackpad's momentum tail so it can't restart a
        // pull and reset the item mid-close. The wheel path never
        // preventDefaults, so the browser latched this gesture to Content's
        // contained scroll chain at its first event, which keeps the stream
        // off the page while Content is mounted. Safari drops that latch
        // when the lightbox unmounts; the close morph's input guard
        // swallows the rest (see vt-input-guard.ts).
        wheelDismissedRef.current = true;
        // Keep chrome hidden through the close animation (see touch path).
        el.setAttribute('data-pull-dismissing', '');
        el.removeAttribute('data-pulling');
        backdropRef.current?.removeAttribute('data-pulling');
        dismissedTargetRef.current = dragTargetRef.current;
        dragTargetRef.current = null;
        onClose();
        scheduleSlidesUnlock();
      } else {
        // The stream that drove this pull may still have a momentum tail in
        // flight — swallow it until a real idle gap so it can't restart a
        // pull or shove the gallery while the snap-back plays.
        armWheelTail();
        snapBack();
      }
    };

    const scheduleWheelIdle = () => {
      if (wheelIdleRef.current) clearTimeout(wheelIdleRef.current);
      wheelIdleRef.current = setTimeout(() => finishWheel(false), WHEEL_IDLE_END);
    };

    // Latch the momentum-tail swallow and (re)schedule its release. Reuses the
    // idle timer slot — by the time this is armed, the gesture state has been
    // reset, so no `finishWheel` is pending on it. Released as soon as the
    // stream stops, before fingers can land again: the browser picks a
    // gesture's scroller at its start, and a still-locked Slides would lose
    // the next swipe to Content.
    const armWheelTail = () => {
      wheelTailRef.current = true;
      if (wheelIdleRef.current) clearTimeout(wheelIdleRef.current);
      wheelIdleRef.current = setTimeout(() => {
        wheelTailRef.current = false;
        wheelIdleRef.current = null;
        unlockSlidesScroll();
      }, WHEEL_STREAM_GAP);
    };

    // After a dismiss, release the Slides lock once the momentum stops. The
    // close may be refused (controlled `open`), and a lock held until the
    // next open would leave the gallery unswipeable.
    const scheduleSlidesUnlock = () => {
      if (!slidesLockRef.current) return;
      if (wheelIdleRef.current) clearTimeout(wheelIdleRef.current);
      wheelIdleRef.current = setTimeout(() => {
        wheelIdleRef.current = null;
        unlockSlidesScroll();
      }, WHEEL_IDLE_END);
    };

    const handleWheel = (event: WheelEvent) => {
      // Before any delta: Firefox reports a mouse wheel's line deltas as
      // pixels (`deltaMode` 0) to a page that reads `deltaX`/`deltaY` first.
      const { deltaMode } = event;
      const wheelGap = event.timeStamp - lastWheelTimeRef.current;
      lastWheelTimeRef.current = event.timeStamp;
      // A stream stays fresh until its first event that moves: some engines
      // open a gesture with an all-zero event, which mustn't spend it.
      if (wheelGap >= WHEEL_STREAM_GAP) wheelStreamFreshRef.current = true;
      const freshStream = wheelStreamFreshRef.current;
      if (event.deltaX !== 0 || event.deltaY !== 0) wheelStreamFreshRef.current = false;
      // Already committed to dismissing — ignore the momentum tail.
      if (wheelDismissedRef.current) {
        scheduleSlidesUnlock();
        return;
      }
      // Precision devices (trackpads) report pixel-mode deltas; line/page mode
      // is a classic mouse wheel — leave those alone.
      if (deltaMode !== 0) return;
      // Defer to zoom (owns the wheel when zoomed) and to an active touch pull.
      if (getZoom() > 1 || el.hasAttribute('data-zooming')) return;
      if (pointerIdRef.current !== null) return;
      if (event.ctrlKey) return; // pinch-zoom intent

      // When a Stage is mounted, only wheels whose target is inside it can
      // start/continue a pull — side panels outside Stage keep native scroll.
      const stage = stageRef?.current;
      const wheelTarget = event.target as Node | null;
      if (stage && wheelTarget && !stage.contains(wheelTarget)) return;

      // A just-resolved pull's momentum tail: ignore it until the stream
      // stops so it can't restart a pull mid-snap-back. Native scroll stays
      // untouched — the browser latched this gesture to Content's contained
      // chain at its first event, so the tail cannot scroll anything anyway.
      if (wheelTailRef.current) {
        armWheelTail();
        return;
      }

      // Gallery scroll owns this wheel sequence until `scrollend`. Latch as
      // ignored (and keep the idle timer alive) so a mid-gesture turn across
      // the track cannot start a pull — including after the 90ms wheel-idle
      // timer reset `wheelDir` while `isScrollingRef` was still set.
      if (isScrollingRef?.current && !isWheelPulling()) {
        wheelDirRef.current = 'ignored';
        wheelLockedByScrollRef.current = true;
        scheduleWheelIdle();
        return;
      }
      // `scrollend` has fired, but the gallery's stream may not have: snap
      // settles while momentum still flows, and a cross-axis event in it
      // would pull with no fingers down. Only a new gesture is free to pull.
      if (wheelLockedByScrollRef.current) {
        if (wheelGap < WHEEL_STREAM_GAP) {
          scheduleWheelIdle();
          return;
        }
        wheelLockedByScrollRef.current = false;
        wheelDirRef.current = 'none';
      }

      if (wheelDirRef.current === 'none') {
        const axis = wheelAxis(event.deltaX, event.deltaY);
        if (axis === 'none') return;
        // Swipes along the gallery belong to it — let them scroll natively
        // (the listener is passive; we never preventDefault) — except a fresh
        // gesture that starts at the edge and pushes past it, mirroring touch
        // overscroll. Fresh matters: a stream that browsed onto the last
        // slide, momentum included, must not carry on into a close. Streams
        // claimed by a Slides scroll are already latched above; freshness
        // covers one whose earlier events were dropped before reaching here
        // (outside Stage, pinch, while zoomed).
        const track = slidesTrack();
        const alongTrack = track !== null && trackAxis(track.flow) === axis;
        const fingerDelta = -alongAxis(axis, event.deltaX, event.deltaY);
        const edgePull =
          track !== null &&
          alongTrack &&
          freshStream &&
          Math.abs(fingerDelta) <= WHEEL_EDGE_START_MAX &&
          canPullAlong(axis, fingerDelta, track) &&
          isAtTrackEdge(track, fingerDelta);
        if (!isPullModeAxis(mode, axis) || (alongTrack && !edgePull)) {
          wheelDirRef.current = 'ignored';
          scheduleWheelIdle();
          return;
        }

        const dragTarget = resolveDragTarget();
        if (!dragTarget) {
          wheelDirRef.current = 'ignored'; // nothing to pull — bail gesture
          scheduleWheelIdle();
          return;
        }

        // Cancel any in-flight snap-back and take over the drag target.
        if (animationRef.current) {
          animationRef.current.cancel();
          animationRef.current = null;
          clearTransform();
        }
        dragTargetRef.current = dragTarget;
        wheelDirRef.current = axis;
        // Stays locked until the gesture's momentum tail stops.
        lockSlidesScroll();
        wheelPullXRef.current = 0;
        wheelPullYRef.current = 0;
        wheelCountRef.current = 0;
        el.setAttribute('data-pulling', '');
        backdropRef.current?.setAttribute('data-pulling', '');
      }

      const pullAxis = wheelDirRef.current;
      if (pullAxis !== 'vertical' && pullAxis !== 'horizontal') {
        scheduleWheelIdle();
        return;
      }

      // A locked gesture listens to its own axis only. Touch gets this for
      // free — a lifted finger can't emit cross-axis input — but a trackpad
      // can: a flick across the pull streams large off-axis deltas (plus a
      // momentum tail lasting up to ~2s). Drop foreign events *without*
      // refreshing the idle timer, so the pull resolves ~90ms after the last
      // on-axis input instead of sitting shoved aside until the tail dies out.
      const along = Math.abs(alongAxis(pullAxis, event.deltaX, event.deltaY));
      const across = Math.abs(alongAxis(pullAxis, event.deltaY, event.deltaX));
      if (across > WHEEL_CROSS_AXIS_RATIO * along && across >= WHEEL_CROSS_AXIS_FLOOR) {
        return;
      }

      scheduleWheelIdle();

      // Content follows the fingers (natural-scroll: fingers down/right →
      // negative deltas). This event passed the cross-axis filter, so its
      // off-axis component is user-steered drift, safe to integrate — see
      // wheelPullXRef.
      wheelPullXRef.current += -event.deltaX;
      wheelPullYRef.current += -event.deltaY;
      wheelCountRef.current += 1;
      applyTransform(pullAxis, wheelPullXRef.current, wheelPullYRef.current);

      const pulled = alongAxis(pullAxis, wheelPullXRef.current, wheelPullYRef.current);
      if (Math.abs(pulled) >= DISMISS_DISTANCE && wheelCountRef.current >= MIN_WHEEL_EVENTS) {
        finishWheel(true);
      }
    };

    el.addEventListener('pointerdown', handlePointerDown);
    el.addEventListener('pointermove', handlePointerMove);
    el.addEventListener('pointerup', handlePointerUp);
    el.addEventListener('pointercancel', handlePointerCancel);
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    // Passive on purpose — the handler must NEVER preventDefault a wheel
    // event, and the option enforces it. The page behind the lightbox is
    // protected by the browser itself: at a wheel gesture's first event the
    // browser latches the gesture (momentum tail included) to the scroll
    // chain under the cursor, and Content's `overscroll-behavior: contain`
    // stops that chain cold. Cancelling events would forfeit exactly that
    // latch — the browser would re-target the leftover momentum at the bare
    // page and scroll it behind the lightbox.
    el.addEventListener('wheel', handleWheel, { passive: true });

    return () => {
      el.removeEventListener('pointerdown', handlePointerDown);
      el.removeEventListener('pointermove', handlePointerMove);
      el.removeEventListener('pointerup', handlePointerUp);
      el.removeEventListener('pointercancel', handlePointerCancel);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('wheel', handleWheel);
      resetWheel();
      unlockSlidesScroll();
      if (animationRef.current) {
        animationRef.current.cancel();
        animationRef.current = null;
      }
      clearTransform();
    };
  }, [
    disabled,
    contentRef,
    backdropRef,
    activeItemRef,
    destinationMorphElementRef,
    stageRef,
    getZoom,
    onClose,
    isScrollingRef,
    applyTransform,
    clearTransform,
    snapBack,
    cleanup,
    computeVelocity,
    resolveDragTarget,
    resetDismissState,
    lockSlidesScroll,
    unlockSlidesScroll,
    slidesTrack,
    isAtTrackEdge,
    mode,
  ]);
}

export { usePullToDismiss };
export type { PullToDismissOptions };
