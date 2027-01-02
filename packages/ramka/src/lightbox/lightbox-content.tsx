'use client';

import * as React from 'react';

import { LightboxContentCssVars } from './lightbox-css-vars';
import { LightboxContentDataAttributes } from './lightbox-data-attributes';
import { trackFlow, type LightboxPullToClose } from './lightbox-direction';
import type { PullMode, PullTrack } from './pull-math';
import { useLightboxContext } from './lightbox-context';
import { useLightboxPortalContext } from './lightbox-portal';
import { useLightboxZoomPublish } from './lightbox-zoom-context';
import { getPullRuntimeSync, loadPullRuntime, type PullRuntime } from './lightbox-pull-loader';
import { inertWhen } from '../react-compat';
import { useContentKeyboard } from './use-content-keyboard';
import { getEmptyClickRuntimeSync, loadEmptyClickRuntime, type EmptyClickRuntime } from './lightbox-empty-click-loader';
import type { EmptyClickController } from './use-empty-click-close';
import { useNativePinchGuard } from './use-native-pinch-guard';
import { useTouchScrollContainment } from './use-touch-scroll-containment';
import { mergeProps } from '../render/merge-props';

/** Imperative chrome vars (pull / zoom) — React style reconciliation must not wipe them. */
const CONTENT_CHROME_STYLE_VARS = [
  LightboxContentCssVars.pullProgress,
  LightboxContentCssVars.pullSnapDuration,
  LightboxContentCssVars.pullSnapEasing,
  LightboxContentCssVars.zoomProgress,
] as const;

function readPreservedChromeStyle(el: HTMLElement | null): React.CSSProperties | null {
  if (!el) return null;
  let preserved: React.CSSProperties | null = null;
  for (const name of CONTENT_CHROME_STYLE_VARS) {
    const value = el.style.getPropertyValue(name);
    if (!value) continue;
    if (!preserved) preserved = {};
    (preserved as Record<string, string>)[name] = value;
  }
  return preserved;
}

const useLayoutEffect = typeof window !== 'undefined' ? React.useLayoutEffect : React.useEffect;

const TABBABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'button:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

// Controls that refuse focus — disabled (incl. via a disabled `<fieldset>`),
// hidden, or inside an `inert` (inactive) item. A guard handing off to one
// would leave focus stuck on the guard.
function canTakeFocus(el: HTMLElement): boolean {
  if (el.matches(':disabled') || el.closest('[inert]')) return false;
  if (typeof el.checkVisibility === 'function') {
    // `checkVisibilityCSS` is the pre-2024 name of `visibilityProperty`
    // (Chrome 105–120, Firefox 106–124).
    return el.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true });
  }
  const visibility = getComputedStyle(el).visibility;
  if (visibility === 'hidden' || visibility === 'collapse') return false;
  for (let node: Element | null = el; node; node = node.parentElement) {
    if (getComputedStyle(node).display === 'none') return false;
  }
  return true;
}

function getTabbableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR)).filter(
    (el) =>
      !el.hasAttribute('data-focus-guard') &&
      // The selector matches natively focusable elements even when they opt
      // out with `tabindex="-1"` (roving-tabindex thumbnails, for one).
      el.tabIndex >= 0 &&
      canTakeFocus(el),
  );
}

/** Focus ejected to `<body>` when a slide goes inert — not a portaled overlay. */
function isStrandedFocus(node: Element | null | undefined): boolean {
  return !node || node === document.body || node === document.documentElement;
}

const focusGuardStyle: React.CSSProperties = {
  position: 'fixed',
  overflow: 'hidden',
  width: 1,
  height: 1,
  top: 0,
  insetInlineStart: 0,
  padding: 0,
  border: 0,
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
};

interface LightboxContentProps extends React.ComponentPropsWithRef<'div'> {
  className?: string;
  /** Dialog contents (close, slides/items, chrome). */
  children?: React.ReactNode;
  /**
   * Enable pull-to-close on touch and trackpad wheel, along the given axes.
   * `true` pulls across the slides track: `'vertical'` in a horizontal
   * gallery, `'horizontal'` in a vertical feed, so it works from any slide.
   * An axis name pins that axis whatever the orientation; either way the
   * pull closes in both directions. Starts from anywhere in Stage (or Content when
   * Stage is omitted), except interactive controls. Along a `Lightbox.Slides`
   * track a pull only starts as an overscroll past the first or last slide
   * (never on `loop`; on a trackpad, only from a new swipe started at the
   * edge), so swiping between slides never closes; across the track it starts
   * anywhere. Publishes `data-pulling`,
   * `data-pull-snapping`, `data-pull-dismissing`, and
   * `--lightbox-pull-progress` while active. The engine loads when Content
   * first mounts with this on — pass `false` to skip that download.
   * @default true
   */
  pullToClose?: LightboxPullToClose;
  /**
   * Close on a primary click or tap in empty viewer space — the slide, Stage,
   * or letterbox around the media — not only on Content itself. Media,
   * interactive or focusable controls, Caption, Counter, thumbnails and
   * `[data-ramka-no-pull]` keep their click, as do side panels outside Stage.
   * Never closes when a gesture claimed the press (swipe, pull, pan, pinch)
   * or while zoomed, and an `onClick` that calls `event.preventDefault()`
   * cancels the close. Anything ignored that is painted at the click point
   * also keeps it open — including `pointer-events: none` chrome (a disabled
   * button) and chrome hidden with `opacity: 0` or clipped out of view, which
   * err toward not closing. Closes on the first click, so double-tap zoom only
   * works on the media itself while this is on. The logic loads as a separate
   * chunk when Content first mounts with this on.
   * @default false
   */
  closeOnEmptyClick?: boolean;
}

const LightboxContent = React.forwardRef<HTMLDivElement, LightboxContentProps>(
  function LightboxContent(props, forwardedRef) {
    const { className, children, pullToClose = true, closeOnEmptyClick = false, style, ...rest } = props;

    const {
      open,
      mounted,
      preparing,
      setOpen,
      activeIndex,
      navigate,
      itemCount,
      loop,
      dialogElementRef,
      stageElementRef,
      backdropElementRef,
      activeItemElementRef,
      destinationMorphElementRef,
      navigationLockedRef,
      slidesViewportRef,
      baseId,
      dir,
      orientation,
    } = useLightboxContext();
    const { keepMounted } = useLightboxPortalContext();
    // Present while open/animating, or parked closed when Portal.keepMounted.
    const present = mounted || keepMounted;
    const parked = keepMounted && !mounted;
    // The active slide's zoom is exposed via the Root-owned bridge (not the
    // per-slide ZoomContext, which is a descendant and unreadable here).
    const { activeZoomRef } = useLightboxZoomPublish();

    const contentRef = React.useRef<HTMLDivElement | null>(null);

    // Latest `open` for use inside async callbacks (focus containment microtask)
    // so we never fight a legitimate focus move that happens while closing.
    const openRef = React.useRef(open);
    openRef.current = open;

    const mergedRef = React.useCallback(
      (node: HTMLDivElement | null) => {
        contentRef.current = node;
        dialogElementRef.current = node;
        if (typeof forwardedRef === 'function') {
          forwardedRef(node);
        } else if (forwardedRef) {
          forwardedRef.current = node;
        }
      },
      [forwardedRef, dialogElementRef],
    );

    // Focus the content element once revealed so keyboard events work
    // immediately. Held off during the VT pre-mount phase (`preparing`) so we
    // don't move focus (and possibly scroll) while the viewer is still hidden;
    // it fires when `preparing` flips false at reveal.
    //
    // `preventScroll: true` matters for perf: the content is `position: fixed`
    // covering the viewport, so it's already fully visible — but a default
    // `focus()` still runs the browser's "scroll focused element into view"
    // pass, which forces a synchronous whole-page layout right inside the reveal
    // commit (measured at ~6ms @6× / ~14ms @20× CPU). Skipping it removes that
    // forced reflow with no behavioral change. See LIGHTBOX_PERF.md.
    useLayoutEffect(() => {
      if (mounted && !preparing) {
        contentRef.current?.focus({ preventScroll: true });
      }
    }, [mounted, preparing]);

    // Dev-only: a modal dialog must have an accessible name (WAI-ARIA APG
    // Dialog pattern requires `aria-label` or `aria-labelledby`). The library
    // stays unopinionated about the wording, but a nameless dialog is a real
    // WCAG failure for screen reader users, so nudge consumers in development.
    React.useEffect(() => {
      if (process.env.NODE_ENV === 'production') return;
      if (!mounted || parked) return;
      const el = contentRef.current;
      if (!el) return;
      const hasName = !!el.getAttribute('aria-label')?.trim() || !!el.getAttribute('aria-labelledby')?.trim();
      if (!hasName) {
        // eslint-disable-next-line no-console
        console.warn(
          '[ramka] Lightbox.Content (role="dialog") has no accessible name. ' +
            'Pass `aria-label` (e.g. aria-label="Image viewer") or `aria-labelledby` ' +
            'so screen readers announce the dialog. See the WAI-ARIA APG dialog pattern.',
        );
      }
    }, [mounted, parked]);

    // Focus containment (canonical modal focus trap, completing the Tab guards
    // below). Slides are non-focusable, so normal usage never strands focus.
    // But a consumer may place a focusable control inside a slide; when that
    // slide deactivates it becomes `inert` and the browser ejects focus to
    // `<body>`. If focus lands on `<body>`, pull it back so keyboard control
    // can never be lost.
    //
    // Portaled overlays opened from inside the dialog (Base UI menu/dialog,
    // Radix popovers, etc.) live outside this element's DOM subtree — allow
    // focus to stay there so their own dismiss handlers (Escape) run first.
    React.useEffect(() => {
      if (!mounted) return;
      const el = contentRef.current;
      if (!el) return;
      const handleFocusOut = (event: FocusEvent) => {
        if (!openRef.current) return;
        const next = event.relatedTarget as Element | null;
        if (next && el.contains(next)) return;
        if (next && !isStrandedFocus(next)) return;
        queueMicrotask(() => {
          if (!openRef.current) return;
          const active = document.activeElement;
          if (active && el.contains(active)) return;
          if (active && !isStrandedFocus(active)) return;
          el.focus({ preventScroll: true });
        });
      };
      el.addEventListener('focusout', handleFocusOut);
      return () => el.removeEventListener('focusout', handleFocusOut);
    }, [mounted]);

    // NOTE: the document scroll lock lives in Lightbox.Root (not here). During
    // VT close Content stays mounted (paint-suppressed via `preparing`) until
    // `finished`, but `open` is already false — a lock tied to Content would
    // still release too early. Root holds the lock until close completes.

    useNativePinchGuard(mounted);

    // Pull-to-dismiss: drag the image to close the lightbox.
    const pullMode: PullMode | null =
      pullToClose === true ? (orientation === 'vertical' ? 'horizontal' : 'vertical') : pullToClose || null;
    // Read by the pull when it locks; a ref so navigation never churns its listeners.
    const pullTrackRef = React.useRef<PullTrack | null>(null);
    const flow = trackFlow(orientation, dir);
    useLayoutEffect(() => {
      pullTrackRef.current = { flow, activeIndex, itemCount, loop };
    }, [flow, activeIndex, itemCount, loop]);
    // The active slide's live zoom level comes from the Root-owned bridge; the
    // callback identity is stable (reads a ref) so the pull effect never churns.
    const getZoom = React.useCallback(() => activeZoomRef.current?.getZoom() ?? 1, [activeZoomRef]);
    // Pull-to-dismiss is a touch gesture — restore focus to the trigger without
    // a focus ring (the user never used the keyboard). This is the mobile case
    // where a programmatic focus would otherwise inherit `:focus-visible`.
    const stableSetOpen = React.useCallback(() => setOpen(false, { focusVisible: false }), [setOpen]);

    const cachedPull = getPullRuntimeSync();
    const [PullRuntime, setPullRuntime] = React.useState<PullRuntime['PullToDismiss'] | null>(
      () => cachedPull?.PullToDismiss ?? null,
    );
    React.useEffect(() => {
      if (!pullMode || PullRuntime) return;
      let cancelled = false;
      void loadPullRuntime().then(
        (runtime) => {
          if (!cancelled) setPullRuntime(() => runtime.PullToDismiss);
        },
        (error: unknown) => {
          // Pull-to-dismiss is additive — Close and Escape still work, so drop
          // the gesture rather than surfacing an unhandled rejection.
          if (process.env.NODE_ENV !== 'production') {
            console.warn('Lightbox: the pull-to-dismiss runtime failed to load.', error);
          }
        },
      );
      return () => {
        cancelled = true;
      };
    }, [pullMode, PullRuntime]);

    // Vertical touch drags that start on interactive chrome (Close / Prev /
    // Next / links / `[data-ramka-no-pull]`) are ignored by the pull gesture
    // above, so nothing canceled their moves — and on iOS Safari a vertical
    // pan with no scrollable ancestor is handed to the browser UI, expanding
    // the collapsed address bar over the open viewer. This containment layer
    // cancels exactly those drags (inner scroll containers and horizontal
    // gestures stay native). The backdrop scrim gets the same treatment for
    // skins where Content doesn't cover the whole viewport.
    useTouchScrollContainment({ hostRef: contentRef, disabled: !mounted });
    useTouchScrollContainment({ hostRef: backdropElementRef, disabled: !mounted });

    const handleKeyDown = useContentKeyboard({
      mounted,
      contentRef,
      setOpen,
      activeZoomRef,
      stageElementRef,
      itemCount,
      loop,
      activeIndex,
      navigate,
      flow,
      isScrollingRef: navigationLockedRef,
    });

    // Click on the content container itself (not children) closes the
    // lightbox, matching native <dialog> backdrop click behavior. A
    // visible scrim is provided by the optional `Lightbox.Backdrop`
    // primitive, which also closes on click.
    //
    // Require the press to *start* on the scrim too. Browsers retarget
    // `click` to the nearest common ancestor of mousedown/mouseup — so a
    // drag from the image onto chrome (caption, strip, sidebar, …) fires
    // `click` on Content with target === currentTarget and would otherwise
    // false-dismiss.
    //
    // `closeOnEmptyClick` widens this to empty viewer space (slide, Stage,
    // letterbox) for layouts where Slides covers Content and the scrim is
    // unreachable. Its engine is a lazy chunk (lightbox-empty-click-runtime)
    // that publishes a controller here; with the prop off nothing loads and
    // no listeners are attached.
    const dismissPressOnScrimRef = React.useRef(false);
    const emptyClickRef = React.useRef<EmptyClickController | null>(null);
    // Whether the current click sequence's first (`detail` 1) click landed in
    // Content. Kept here, not in the lazy chunk, so it is right even for clicks
    // that arrive before the chunk loads. Reset on open: the double-click that
    // opened the viewer started on the Trigger.
    const clickSequenceInsideRef = React.useRef(false);
    React.useEffect(() => {
      clickSequenceInsideRef.current = false;
    }, [open]);
    const [EmptyClickRuntime, setEmptyClickRuntime] = React.useState<EmptyClickRuntime['EmptyClickClose'] | null>(
      () => getEmptyClickRuntimeSync()?.EmptyClickClose ?? null,
    );
    React.useEffect(() => {
      if (!closeOnEmptyClick || EmptyClickRuntime) return;
      let cancelled = false;
      void loadEmptyClickRuntime().then(
        (runtime) => {
          if (!cancelled) setEmptyClickRuntime(() => runtime.EmptyClickClose);
        },
        (error: unknown) => {
          // Additive like pull-to-dismiss — Close, Escape and the scrim still work.
          if (process.env.NODE_ENV !== 'production') {
            console.warn('Lightbox: the closeOnEmptyClick runtime failed to load.', error);
          }
        },
      );
      return () => {
        cancelled = true;
      };
    }, [closeOnEmptyClick, EmptyClickRuntime]);
    const handlePointerDown = React.useCallback((event: React.PointerEvent) => {
      dismissPressOnScrimRef.current = event.target === event.currentTarget;
    }, []);
    const handleClick = React.useCallback(
      (event: React.MouseEvent) => {
        // Always consume the tracked press, even when this click won't close.
        if (event.detail <= 1) clickSequenceInsideRef.current = true;
        const emptyClickCloses =
          emptyClickRef.current?.shouldClose(event.nativeEvent, clickSequenceInsideRef.current) ?? false;
        if (!mounted) return;
        const startedOnScrim = dismissPressOnScrimRef.current;
        dismissPressOnScrimRef.current = false;
        if ((startedOnScrim && event.target === event.currentTarget) || (open && emptyClickCloses)) {
          // Background (scrim) click is a pointer interaction → no focus ring.
          setOpen(false, { focusVisible: false });
        }
      },
      [mounted, open, setOpen],
    );

    // Focus guard handlers — redirect Tab past the edges back into the content.
    // Before-guard: user Shift+Tabbed past the first element → focus the last.
    // After-guard: user Tabbed past the last element → focus the first.
    const handleBeforeGuardFocus = React.useCallback(() => {
      const el = contentRef.current;
      if (!el) return;
      const tabbables = getTabbableElements(el);
      const target = tabbables[tabbables.length - 1] ?? el;
      target.focus();
    }, []);

    const handleAfterGuardFocus = React.useCallback(() => {
      const el = contentRef.current;
      if (!el) return;
      const tabbables = getTabbableElements(el);
      const target = tabbables[0] ?? el;
      target.focus();
    }, []);

    if (!present) return null;

    // Merge internal dialog props with consumer-provided props. `mergeProps`
    // composes event handlers (consumer `onKeyDown`/`onClick` run alongside the
    // internal keyboard-nav and backdrop-close handlers rather than replacing
    // them) and merges `style`/`className`, matching the convention used by
    // every other primitive. Consumer props win for plain scalar attributes.
    // Render inside `Lightbox.Portal` — Content itself does not portal.
    const dialogProps = mergeProps<'div'>(
      {
        role: 'dialog',
        // Stable id so `Lightbox.Trigger` can point `aria-controls` at this
        // dialog (Base UI Dialog pattern). Consumer-provided `id` wins via
        // mergeProps; the Trigger derives the same default from `baseId`.
        id: `${baseId}-content`,
        'aria-modal': parked ? undefined : 'true',
        'aria-hidden': parked ? true : undefined,
        // Parked keepMounted content must not steal clicks/focus from the page.
        ...inertWhen(parked),
        className,
        // Establish a scroll-containment boundary. `overflow: hidden` makes
        // the content a scroll container that is permanently at its scroll
        // boundary, which is the prerequisite for `overscroll-behavior:
        // contain` to actually take effect (it is inert on a non-scroll
        // container). Together they stop wheel/touch scroll — and, crucially,
        // the macOS trackpad momentum tail latched to this container — from
        // chaining out to the page, including after the lightbox closes.
        // Consumers can still override via the `style` prop.
        //
        // While `preparing` (VT open pre-mount / VT close hold) or parked
        // closed with keepMounted, force `visibility: hidden` (+ pointer-events
        // none when parked) so the node can stay mounted without painting or
        // intercepting input.
        style: {
          overflow: 'hidden',
          overscrollBehavior: 'contain',
          // Prevent accidental text selection when performing touch gestures.
          // Library consumers will have to explicitly mark selectable elements in their implementations.
          userSelect: 'none',
          WebkitUserSelect: 'none',
          // Pull/zoom chrome sets these imperatively; keep them across React
          // style updates (otherwise discrete zoom-in loses --lightbox-zoom-progress).
          ...readPreservedChromeStyle(contentRef.current),
          ...style,
          ...(preparing || parked ? { visibility: 'hidden' as const } : null),
          ...(parked ? { pointerEvents: 'none' as const } : null),
        },
        ...(open ? { [LightboxContentDataAttributes.open]: '' } : { [LightboxContentDataAttributes.closed]: '' }),
        onKeyDown: handleKeyDown,
        onPointerDown: handlePointerDown,
        onClick: handleClick,
        tabIndex: parked ? undefined : -1,
      } as React.ComponentPropsWithRef<'div'>,
      // Enum-keyed attributes are a separate merge so they aren't checked as
      // excess properties on the DetailedHTMLProps cast above.
      {
        [LightboxContentDataAttributes.content]: '',
        [LightboxContentDataAttributes.orientation]: orientation,
      } as React.ComponentPropsWithRef<'div'>,
      rest as React.ComponentPropsWithRef<'div'>,
    );

    return (
      <>
        {/* Focus guards deliberately carry no `aria-hidden`: a focusable
            element inside an aria-hidden node violates ARIA (axe's
            aria-hidden-focus, WCAG 4.1.2). An empty span exposes nothing to
            the reading order anyway, and focus never rests here — onFocus
            redirects synchronously — so screen readers only ever announce
            the redirect target. Radix ships the same guard shape. */}
        {!parked ? (
          <span tabIndex={0} data-focus-guard="" style={focusGuardStyle} onFocus={handleBeforeGuardFocus} />
        ) : null}
        <div ref={mergedRef} {...dialogProps}>
          {children}
        </div>
        {pullMode && mounted && PullRuntime ? (
          <PullRuntime
            mode={pullMode}
            trackRef={pullTrackRef}
            // Opening edge resets stale dismiss state (`data-pull-dismissing`,
            // pull progress vars) when a reopen lands while Content stayed
            // mounted through an interrupted close (Android VT close hold).
            open={open}
            contentRef={contentRef}
            // Backdrop is provided by the optional `Lightbox.Backdrop` primitive.
            // When the consumer doesn't render one, `backdropElementRef.current`
            // stays null and the hook gracefully skips backdrop opacity updates.
            backdropRef={backdropElementRef}
            // The active slide element, tracked in context (Item sets it on activate).
            // The wheel/trackpad pull path reads it directly instead of re-querying
            // the DOM for `[data-ramka-item][data-active]`.
            activeItemRef={activeItemElementRef}
            // Stage `morphRef` (shared capture dest) pulls as one unit so
            // carousels don't have to unclip / hide neighbors during the drag.
            destinationMorphElementRef={destinationMorphElementRef}
            // Optional Stage scopes touch + wheel pull to the media pane; null → Content.
            stageRef={stageElementRef}
            getZoom={getZoom}
            onClose={stableSetOpen}
            // Suppress the pull gesture while a Lightbox.Slides swipe/fling is running.
            isScrollingRef={navigationLockedRef}
            slidesViewportRef={slidesViewportRef}
          />
        ) : null}
        {closeOnEmptyClick && mounted && EmptyClickRuntime ? (
          <EmptyClickRuntime
            open={open}
            contentRef={contentRef}
            stageElementRef={stageElementRef}
            activeZoomRef={activeZoomRef}
            isScrollingRef={navigationLockedRef}
            controllerRef={emptyClickRef}
          />
        ) : null}
        {!parked ? (
          <span tabIndex={0} data-focus-guard="" style={focusGuardStyle} onFocus={handleAfterGuardFocus} />
        ) : null}
      </>
    );
  },
);

LightboxContent.displayName = 'LightboxContent';

export { LightboxContent };
export type { LightboxContentProps };
