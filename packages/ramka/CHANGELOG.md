# Changelog

All notable changes to `@ramka/react` are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- `Lightbox.Content closeOnEmptyClick` (default `false`): close on a primary
  click or tap in empty viewer space — the slide, Stage, or letterbox around
  the media — for layouts where Slides covers Content and the scrim / Backdrop
  click can never fire (the Default preset and other full-bleed skins). Media,
  interactive or focusable controls (including `pointer-events: none` ones a
  click passed through, such as disabled buttons), Caption, Counter,
  thumbnails and `[data-ramka-no-pull]` keep their click, as do side panels
  outside Stage. It never closes when a gesture claimed the press (a swipe or
  fling between slides, pull, pan, pinch, a pointer that moved past the 10px
  tap slop), while zoomed, or while a morph is in flight, and a Content
  `onClick` that calls `event.preventDefault()` cancels the close. The close
  fires on the first click, so with it on double-tap zoom only works on the
  media itself. The logic is a separate chunk that loads only when Content
  mounts with the prop on (#99).

## [0.2.0] - 2026-12-16

### Added

- Vertical galleries for reels- and TikTok-style feeds:
  `Lightbox.Root orientation="vertical"` stacks the slides in a column.
  `Lightbox.Slides`, `Lightbox.VirtualSlides`, the server-rendered first paint
  and the thumbnail strip all follow it, and `Lightbox.Content` publishes
  `data-orientation`.
- `pullToClose` on `Lightbox.Content` also takes `"vertical"`, `"horizontal"`
  or `"both"` (the new `LightboxPullAxis` type). The default, `true`, pulls
  across the slides track: down or up in a horizontal gallery, sideways in a
  vertical feed. A pull along the track only starts as overscroll past the
  first or last slide, never with `loop`.
- PageUp and PageDown step through the slides, and move focus in the
  thumbnail strip.
- `finalFocus` on `Lightbox.Root` chooses where focus goes when the lightbox
  closes, like Base UI's Dialog `finalFocus`: `false` to leave it alone, a ref,
  or a function that gets `{ trigger }` (the default target) and returns an
  element, `true` or `null` for the default, or `false` / `undefined` for
  none. For example, return the editor a trigger chip sits in. Thanks
  [@astronautfa](https://github.com/astronautfa) (#138).

### Fixed

- A diagonal swipe between slides no longer starts a pull-to-close.
- At the first or last slide, a touch during the native overscroll bounce
  rubber-bands instead of freezing the gallery.
- Firefox: a mouse wheel no longer starts a pull when another wheel listener
  on the page reads the event's deltas before the lightbox does.

## [0.1.1] - 2026-12-05

### Fixed

- Navigating to another photo while the open view transition is still running
  no longer flies the first photo's snapshot over the new one: the open
  transition is skipped. A `Lightbox.Stage` `morphRef` morph keeps running,
  since its frame stays put and shows the new photo.
- Closing after navigating during the open view transition morphs back to the
  trigger instead of cutting. A leftover `view-transition-name` on the first
  photo made the browser skip the close, including when Escape followed an
  arrow key straight away.
- A kept-mounted viewer (`keepMounted`) no longer keeps a stale
  `view-transition-name` on a photo after an interrupted open.
- A controlled close (`open={false}`) during the open view transition no
  longer leaves `data-ramka-view-transition` and `data-ramka-vt-isolate` on
  `<html>`. The isolate rule set `view-transition-name: none` on every element,
  breaking the page's own view transitions.
- Firefox: an interrupted open no longer leaves extra padding on the slide, or
  removes the close transition's capture inset before its snapshot.

## [0.1.0] - 2026-11-27

Items are now addressed by a stable `itemId` instead of their position, and
one `Lightbox.Root` can serve many galleries. This changes the public API; see
the **Changed** and **Removed** sections to migrate.

### Added

- One `Lightbox.Root` for many galleries (a chat, a feed). Each
  `Lightbox.Trigger` can pass a `payload`, for example the message whose photos
  it opens, and the viewer reads it with `useLightboxPayload()`.
- `Lightbox.VirtualSlides`, a drop-in for `Lightbox.Slides` in galleries too
  large to mount a slide per photo. Only the slides around the active one are
  in the DOM; two empty spacers stand in for the rest, so the native
  scroll-snap track keeps its full length and every snap position. Its
  children are a function, `(index, itemId) => <Lightbox.Slide>…`, and it
  needs `itemIds` on `Lightbox.Root` (the whole gallery in viewer order), which
  is how a photo whose slide isn't mounted can still be opened, counted and
  navigated to. Appending to `itemIds` while the viewer is open grows the
  track at the end. Slides must be scrollport-wide (`flex: 0 0 100%`);
  `ssrSlideShift` is not supported. Props: `preload` and `overscan`.

### Changed

- **Breaking:** items are identified by `itemId`, a stable string, not by
  their index. Map Triggers and Items from the same array and use your data's
  id, so prepending photos (infinite scroll, a live feed) no longer shifts the
  open one, and URL state can carry the photo id directly.
  - `Lightbox.Trigger` requires `itemId`.
  - `Lightbox.Item` requires `itemId` alongside `index`.
  - `Lightbox.Root`'s `value` / `defaultValue` are the active item's `itemId`.
    `onValueChange(itemId, { index, source })` replaces
    `onValueChange(index, { source })`, and fires only when the active item
    changes.
  - The handle's `open(itemId?, { payload })` and `goTo(itemId)` replace the
    index forms. `open(itemId)` morphs from that item's mounted Trigger.
  - `Lightbox.Thumbnail` keeps `index`.
- `aria-controls` is set only on the Trigger that opened the lightbox.
- `data-popup-open` and the `open` field of `Lightbox.Trigger`'s render
  state are now set only on the trigger that opened the lightbox, as Base UI's
  dialog trigger does. Before, every trigger of the open gallery got them. Use
  `data-active` to style the trigger of the photo being viewed. Opening and
  closing no longer re-render every trigger on the page, which delayed the
  view transition's start in large grids.

### Removed

- **Breaking:** `Lightbox.Trigger`'s `index` prop (use `itemId`), the
  handle's `triggerId` open option (`open(itemId)` finds the Trigger), and
  `Lightbox.Root`'s `count` prop. `itemIds`, the gallery's ids in viewer order,
  replaces `count`; it's only needed to server-render an open lightbox and for
  `Lightbox.VirtualSlides`.
- The `--lightbox-morph-radius-trigger`, `--lightbox-morph-radius-item`,
  `--lightbox-morph-border-radius-from` and
  `--lightbox-morph-border-radius-to` CSS variables, and their
  `LightboxDocumentCssVars` members. They were written on `<html>` on every
  open and close, and in Safari each write restyled the whole page before the
  view transition could start. Rounded corners still animate in the morph. In
  the rare case the library hands the morph to the browser's own animation
  (for example a transform it can't read), corners now stay square for that
  morph.

- `Lightbox.ThumbnailStrip`'s `selectViewTransition` prop and the
  `--lightbox-select-vt-duration` / `--lightbox-select-vt-easing` CSS
  variables. Clicking a thumbnail no longer runs a view transition on
  `Lightbox.Slides`; the slides jump and the strip scrubs, the same as keyboard
  and Previous / Next navigation. The injected structural stylesheet no longer
  includes the `[data-ramka-slides]` `::view-transition-group/old/new(root)`
  rules that styled that transition.

### Fixed

- Safari: the momentum of a trackpad flick that pulls the lightbox shut no
  longer scrolls the page once the close view transition ends. A new scroll
  gesture on the page works straight away.
- Trackpad: a sideways swipe while the lightbox's open or close view
  transition is still running no longer triggers the browser's back/forward
  navigation gesture. The transition's overlay sends every wheel event to
  `<html>`, past the lightbox's `overscroll-behavior: contain`. For the
  length of the morph, wheel events are canceled and `<html>` gets
  `overscroll-behavior-x: none`.
- Safari: a trackpad swipe begun during the open or close view transition no
  longer scrolls `Lightbox.Slides` or starts a pull once the transition ends,
  so the slides no longer jump back and forth as the active slide changes. The
  rest of that swipe is ignored, as in Chrome and Firefox; a new swipe scrolls
  immediately.
- Android Chrome: an open superseded while waiting for the URL bar to settle
  no longer unmounts the viewer that the newer open or close is using.
- Trackpad: after a pull-to-dismiss springs back, the lightbox no longer
  freezes. The pull's leftover momentum is ignored, and that window used to
  restart on every wheel event, so swiping or pulling again kept
  `Lightbox.Slides` locked and every pull ignored until the trackpad went
  quiet. It now ends 50ms after the momentum stops, before the next gesture
  can begin.
- Trackpad: the momentum of a gallery swipe that curves downward no longer
  starts a pull once `Lightbox.Slides` settles. The stream stays the swipe's
  until it stops, so a pull, or a dismiss, can't start with no fingers on the
  trackpad.
- A trackpad pull-to-dismiss that turns sideways no longer scrolls
  `Lightbox.Slides` in Safari and Firefox. The pull reads wheel events without
  cancelling them, and unlike Chrome those browsers route the sideways part to
  the slides. The slides scroller is now `overflow-x: hidden` from the start of
  the pull until its momentum stops; programmatic navigation still works.
- Reopening or closing the lightbox soon after a morph no longer freezes the
  page in Safari before the view transition starts. Each morph used to
  replace the previous one's keyframes, which restyled the whole page; morphs
  now get their own keyframe names, and old ones are cleared only after 16
  morphs.
- `Lightbox.ThumbnailStrip` no longer jumps and snaps back at the end of a
  zoom-out on the last slide in Safari. WebKit keeps the zoomed media's
  overflow in the scroller's `scrollWidth` for a few frames after zoom rests;
  the strip now waits for that overflow to clear before relinking to scroll.
- `Lightbox.Slides` no longer lands on another slide when the window is
  resized or a phone is rotated. After the relayout the browser's own
  re-centring `scroll` and `scrollend` arrive before ResizeObserver callbacks,
  and were read against the old slide geometry; deep in a gallery that picked
  a slide up to a dozen or more away. Slides now notices the viewport size
  changed when those events arrive and re-measures and re-pins the active
  slide first.
- `Lightbox.Content`'s focus trap no longer wraps focus onto an inactive
  thumbnail. Tabbing past the last control (or Shift+Tabbing past the first)
  sent focus to the first or last `<button>` in the dialog even when it had
  `tabindex="-1"`, so it landed on a thumbnail outside the roving tab order.
  It also skips controls that cannot take focus (disabled, including inside a
  disabled `<fieldset>`; `display: none` on the control or an ancestor;
  `visibility: hidden`; or inside an inactive, `inert` item), where the
  hand-off silently failed. This matches the tabbable rules of Base UI's
  focus manager.
- Arrow, Home and End keys in a `Lightbox.ThumbnailStrip` no longer let the
  browser's focus scroll pan an ancestor scroller (such as `Lightbox.Slides`
  when the strip sits inside it). The strip positions its own track, so it
  now focuses the next thumbnail with `preventScroll`.

## [0.0.2] - 2026-11-09

### Added

- Server-rendered open lightboxes are now first-class: `Lightbox.Media`'s
  fill rules and the morph-target hide rule ship in server HTML (as deduped
  hoistable `<style>` tags on React 19), so a page that server-renders an open
  viewer (e.g. a Next.js deep link with `Portal container={null}`) letterboxes
  correctly and hides the active trigger on the very first paint. Strict-CSP
  environments keep the previous CSSOM-only delivery.
- `Lightbox.ThumbnailStrip` exposes `data-positioned` once the track has been
  positioned against the Slides scroller, so skins can hide the strip until it
  cannot paint at a stale offset (relevant to server-rendered open pages).
- `Lightbox.Slides ssrSlideShift`: server-rendered open lightboxes paint the
  deep-linked slide — not slide 0 — before hydration. A scroll offset cannot
  be serialized into HTML, so the server HTML instead carries a transform that
  translates every slide by `activeIndex × (100% + gap)`; the post-hydration
  commit retires the transform, writes the real scroll offset, and re-notifies
  scroll-linked chrome (ThumbnailStrip holds `data-positioned` back while the
  shift is on), all in one commit — and a stray pre-retire frame is
  pixel-identical to the real offset by construction. The real offset
  is never written while the stand-in is applied and the stand-in renders
  exclusively for server paint + hydration (a `useSyncExternalStore` hydration
  check), with scroll snap suppressed while it is on — each guard closes a
  real engine interaction: WebKit includes transformed boxes in the
  scrollable-overflow area, so under the shift `scrollWidth` shrinks and a
  jump gets clamped slides short (Safari painted the wrong slide and strip
  until a later correction); Chromium's scroll-snap target tracking captures
  the slide _visually_ at a written offset and re-aligns to it — the wrong
  slide — once the transform leaves; and Gecko restores element scroll
  offsets across reloads before first paint, so while the shift is on the
  scrollport is not a scroll container at all (`overflow: clip` on both
  axes — restored offset + transform had double-shifted Firefox reloads to
  slide 2×index, or to the blank region past the preload window). Opt-in,
  for scrollport-wide (bleed) tracks only; mirror the track's `gap` into
  `--lightbox-ssr-slide-gap`. RTL-aware.
- Independent of the opt-in, `Lightbox.Item` now marks the active item in
  server HTML (`data-ssr-active`) and `Lightbox.Slides` ships a
  `scroll-initial-target` rule for it, so engines that support the property
  (Chromium) scroll a server-rendered open lightbox to the correct slide
  before first paint for ANY slide widths — including content-sized (snug)
  layouts the transform shift cannot serve. Other engines keep the
  hydration-time jump. All SSR stamps (`data-ssr-shift`, `data-ssr-active`,
  the trigger's `data-morph-target`) are rendered by the hydration pass too
  and retired right after, so they hydrate without React 19's
  attribute-mismatch warning. **Migration note:** if you hand-rolled a first-paint
  transform stand-in for SSR-open pages (the pattern the URL-synced state example
  demonstrated before this release), delete it and pass `ssrSlideShift`
  instead — on Chromium the new native initial scroll and a custom transform
  would BOTH move the track, painting a blank until hydration. The library
  suppresses `scroll-initial-target` under its own `data-ssr-shift` only.
- `Lightbox.Root count`: the total number of items, used until the mounted
  `Lightbox.Item`s have registered themselves. Registration happens in
  effects, which never run during server rendering (and land only after the
  first client paint), so a page that renders an open lightbox before then
  painted `Lightbox.Counter` as "6 / 0" and boundary-disabled `Lightbox.Next`
  / `Lightbox.Previous` (with `loop` off). Pass the item total to make that
  first paint correct; the live registry takes over the moment any item
  mounts, so a stale value can't outlive hydration.
- `Lightbox.Caption` children are now the pre-registration fallback: rendered
  only while the caption registry is empty (server paints, and the first
  client paint of an already-open lightbox — items register captions in
  effects, which run after it). Pass the initially-active item's caption so
  deep-link pages paint it on first paint. The moment any item registers,
  the registry wins and the fallback never renders again. Previously children
  passed to `Lightbox.Caption` were silently discarded.
- `Lightbox.CSPProvider`: pass your page's per-request CSP nonce and every
  inline `<style>` tag the library renders (media fill, morph-target hide,
  SSR initial slide) carries it, so strict `style-src` policies keep the
  first-paint rules instead of falling back to post-hydration CSSOM delivery.
  Wrap it around everything that renders lightbox parts, including detached
  `Lightbox.Trigger`s outside any Root. Server-rendered tags additionally
  need the nonce on the render call (React 19.2+
  `renderToPipeableStream(el, { nonce: { style } })`); client-inserted tags
  carry it unconditionally. See the Content Security Policy docs page.

### Changed

- Navigation and open/close commits no longer re-render the whole gallery.
  `Lightbox.Item`, `Lightbox.Trigger`, and `Lightbox.Thumbnail` — the parts a
  gallery renders once per photo — used to read `open`/`activeIndex` straight
  from the root context, so every index change re-rendered all of them: O(n)
  React work per swipe, and a visible pre-transition freeze at ~1000 items
  (the view-transition open/close wraps its commit in `flushSync`, so that
  work sat directly on the morph's snapshot capture). These parts now
  subscribe to derived primitives ("am I active", "am I in the preload
  window") via `useSyncExternalStore`, so a navigation commit re-renders
  O(preload) parts regardless of gallery size, and the open/close flush drops
  the per-item work that isn't part of its contract (all triggers still
  re-render on open/close — they flip `data-*-open` and `aria-controls`).
  No API changes; render-prop timing of `active`/`visible` is unchanged
  within each commit.
- **The active trigger is now visually hidden while the lightbox is open on
  every path, including `viewTransition={false}`, browsers without the View
  Transition API, and low-end devices.** Previously the
  `[data-morph-target] { opacity: 0 }` rule only existed after the first
  morph of the session, so non-View-Transition consumers never saw the hide.
  The rule now ships eagerly, making "the trigger is hidden while its item is
  active" the contract everywhere — consistent cross-browser, and required for
  server-rendered open pages. To opt back into a visible active trigger,
  override with a higher-specificity rule (the delivered rule is
  single-attribute specificity): e.g.
  `.my-grid [data-morph-target] { opacity: 1; transition: none; }`.
- Licensed under the MIT License. The `license` prop on `Lightbox.Root` and the `LicenseType` export are removed.

### Fixed

- Safari 18.4 and earlier: morphs from a CSS multicol gallery now start
  and land on the clicked trigger, including tiles outside the first
  column. WebKit captured fragmented boxes at their pre-fragmentation
  position; the composited morph re-anchors that endpoint to the live
  element (#90).
- Android Chrome: morphs no longer open shifted up by the expanded
  address bar. The multicol correction above now runs only on WebKit.
  Blink's view-transition translate is already in snapshot space, and
  rewriting it from a viewport rect moved the morph by the bar height
  (#92).
- Open/close morphs no longer stall the main thread on pages with a large DOM
  (most visible in Safari — e.g. a docs page with thousands of links and a
  single-image lightbox). The morph pipeline used to write per-morph CSS custom
  properties inline on `<html>` and adopt/un-adopt stylesheets around every
  transition; in WebKit each of those is a full-document restyle, which showed
  up as 75–175ms freezes before, during, and after the animation. Timing
  presets and snapshot opacities now live in static rules published on the
  `::view-transition` pseudo-element (keyed off the existing root attributes),
  the border-radius pair is written inline only when its value actually
  changes, `Lightbox.Media`'s fill rules are adopted once per document instead
  of per mount, and the composited-morph WebKit path delivers its per-morph
  `@keyframes` through one persistent constructed stylesheet (keyframe inserts
  don't trigger a document restyle in WebKit) with cleanup deferred to idle
  time. No API changes.
- `scrollTriggerIntoView` `onChange` scrolls were silently cancelled when a
  consumer re-render landed inside the 120ms debounce (typical for controlled,
  URL-synced galleries passing inline config literals). The config is now read
  through a ref and resolved at fire time (#81).
- iOS Safari: touching the slides mid rubber-band bounce (e.g. overscrolling
  past the first slide, then starting a pull-to-dismiss during the bounce-back)
  froze every scroll-gated gesture — pull, pinch, thumbnails, keyboard — until
  the next gesture that happened to scroll. WebKit can drop `scrollend` when a
  bounce-back overlaps a touch that doesn't itself scroll, and that event was
  the only release for the in-flight-swipe lock. When the last finger lifts
  while the lock is held, a quiet-gap fallback now guarantees the release;
  `scrollend` remains the fast path and trackpad semantics are unchanged (#83).

## [0.0.1] - 2026-09-02

Initial public release. The API is early (`0.0.x`) and may still change.

### Added

- Headless, unstyled Lightbox primitives for React 18 and 19: `Root`, `Trigger`, `Portal`, `Backdrop`, `Content`, `Stage`, `Slides`, `Slide`, `Item`, `Media`, `Zoom`, `ZoomIn`, `ZoomOut`, `Previous`, `Next`, `Close`, `Counter`, `Caption`, `ThumbnailGroup`, `Thumbnail`, `ThumbnailStrip`, `ThumbnailStripTrack`.
- Shared-element View Transition morph from trigger to item (and back), with a crossfade fallback where the View Transition API is missing or reduced motion is requested.
- Native CSS scroll-snap slides rather than a transform-emulated carousel, including RTL.
- Pinch, double-tap, trackpad, and keyboard zoom with pan, rubber-banding, and snap-back.
- Pull-to-dismiss on touch and trackpad, interruptible and aware of zoom and in-flight swipes.
- Zero installed runtime dependencies. Morph, zoom, and pull engines lazy-load on demand.
- Dual license: GPL-3.0-only, or a paid proprietary license ([ramka.dev/license](https://ramka.dev/license)). Declare the one in use on `Lightbox.Root` with `license="gpl"` or `license="commercial"`.
- CycloneDX SBOM shipped as `sbom.cdx.json`. Releases are published from GitHub Actions with npm provenance.

[Unreleased]: https://github.com/arturbien/ramka/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/arturbien/ramka/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/arturbien/ramka/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/arturbien/ramka/compare/v0.0.2...v0.1.0
[0.0.2]: https://github.com/arturbien/ramka/compare/v0.0.1...v0.0.2
[0.0.1]: https://github.com/arturbien/ramka/releases/tag/v0.0.1
