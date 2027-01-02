# Gestures

Pull-to-dismiss, zoom/pan, and keyboard ownership. Part of [Lightbox](docs/lightbox.md). For the usual gallery chrome (pull, zoom, keyboard) see the [Default preset](presets/default.md).

## Content pullToClose

Content enables pull-to-close by default (`pullToClose`). A drag (touch) or two-finger swipe (trackpad) across the slides — vertical in a horizontal gallery — scales the surface and sets `data-pulling` / `data-pull-dismissing` plus `--lightbox-pull-progress` (0→1).

Pick the axes with `pullToClose`: `true` (the default: across the slides track, so vertical in a horizontal gallery and sideways in a vertical feed), `"vertical"` or `"horizontal"` to pin one axis, `"both"` (whichever axis the drag commits to), or `false`. Every axis closes in both directions. Across the Slides track a pull starts from any slide. Along the track it starts only as an overscroll past the first or last slide, never on `loop`, so swiping between slides never closes the viewer. On a trackpad that takes a new swipe started at the edge: one that scrolled the gallery there keeps scrolling.

- Hit target is Stage-wide (or Content when Stage is omitted) — letterbox and empty Stage area can start a pull, matching trackpad wheel. Interactive controls (buttons, links, inputs, `[data-ramka-no-pull]`) keep their press. Side panels outside Stage do not start a pull.
- Disabled while zoomed above 1×, and while Slides is scrolling until `scrollend` (so a gallery swipe that turns vertical cannot pull mid-gesture).
- Backdrop is optional — when used, nest it inside [Portal](docs/lightbox/api.md#api-portal) beside Content. Pull still works if you omit Backdrop.

Open/close fades live on `.lightbox-demo-backdrop` / `.lightbox-demo-content` ( `app/lightbox-demo/open-close.css`). Pull then modulates the open scrim (media stays opaque) via `pull-progress.css`.

When a pull is released short of the threshold, the surface springs back and the library publishes `--lightbox-pull-snap-duration` / `--lightbox-pull-snap-easing` for the duration of that spring. Reference them in your `transition` (with your open/close values as the fallbacks, as below) and anything keyed to `--lightbox-pull-progress` — backdrop opacity, chrome, blur — eases back on the exact same curve and duration as the item, automatically.

```css Open / close CSS
.lightbox-demo-backdrop {
  opacity: 0;
  /* Fade duration cascade: pull snap-back vars while a dismiss springs back,
     otherwise the library-written --lightbox-vt-duration (the Root's
     `viewTransition` preset timing, always published on the Portal host —
     with or without a running morph). */
  transition: opacity
    var(--lightbox-pull-snap-duration, var(--lightbox-vt-duration, 360ms))
    var(--lightbox-pull-snap-easing, var(--ease-out-expo));
}

/* First frame when `data-open` appears — then pull-progress.css owns open opacity. */
@starting-style {
  .lightbox-demo-backdrop[data-open] {
    opacity: 0;
  }
}

.lightbox-demo-content {
  opacity: 0;
  /* --lightbox-vt-duration keeps the surface, scrim and image resolving
     together: same preset clock during a morph (documentElement) and on the
     plain fade path (Portal host). */
  transition: opacity var(--lightbox-vt-duration, 360ms) var(--ease-out-expo);
}

.lightbox-demo-content[data-open] {
  opacity: 1;
}

@starting-style {
  .lightbox-demo-content[data-open] {
    opacity: 0;
  }
}
```

```css Pull progress CSS
.lightbox-demo-backdrop[data-open] {
  /* --lightbox-pull-progress: 0 → 1 while dragging */
  opacity: calc(1 - var(--lightbox-pull-progress, 0) * 0.6);
}

.lightbox-demo-backdrop[data-pulling] {
  transition: none; /* follow the finger */
}

/*
 * Snug gallery slides — inactive cards track pull (`--lightbox-pull-progress`)
 * and zoom (`--lightbox-zoom-progress`, 0→1 by +1× above min). Zoom filter has
 * no transition (1:1 with progress); pull opacity snaps back via snap vars.
 */
/* Filter tracks pull + zoom with no transition (would lag the finger/pinch).
   Opacity still eases with pull snap-back.
   Inactive items only; `[data-active]` opts the active item back out. */
/* md+ only: below md the snug track is one full-width slide per scrollport
   (see snug-slides.css), so the sibling dim is invisible — skip the
   per-frame restyle/repaint on mobile. */
@media (min-width: 768px) {
  .lightbox-demo-slide-snug [data-ramka-item] {
    transition: opacity var(--lightbox-pull-snap-duration, 500ms)
      var(--lightbox-pull-snap-easing, var(--ease-out-expo));
  }

  .lightbox-demo-slide-snug [data-ramka-item]:not([data-active]) {
    --lb-snug-dim: max(var(--lightbox-pull-progress, 0), var(--lightbox-zoom-progress, 0));
    opacity: calc(1 - var(--lightbox-pull-progress, 0) * 0.85);
    filter: opacity(calc(1 - var(--lb-snug-dim)))
      blur(calc(var(--lb-snug-dim) * 6px));
  }

  /* No transition while pulling or dismissing — it only serves snap-back. */
  .lightbox-demo-content:is([data-pulling], [data-pull-dismissing])
    .lightbox-demo-slide-snug
    [data-ramka-item] {
    transition: none;
  }
}

.lightbox-demo-content[data-zoomed] .lightbox-demo-slide-snug:has([data-ramka-item][data-active]) {
  z-index: 1;
}

/* Chrome fade — visibility keeps hidden controls out of tab order. */
.lightbox-demo-chrome-hide {
  opacity: 1;
  visibility: visible;
  transition:
    opacity 200ms,
    visibility 0s linear 0s;
}

@starting-style {
  .lightbox-demo-chrome-hide {
    opacity: 0;
  }
}

.lightbox-demo-content:is([data-pulling], [data-pull-dismissing]) .lightbox-demo-chrome-hide {
  opacity: 0;
  visibility: hidden;
  transition:
    opacity 200ms,
    visibility 0s linear 200ms;
}

/* A flick can release before the fade above finishes, and the close View
   Transition would freeze the half-faded chrome into its snapshot. Finish
   the fade instantly once the dismiss commits. */
.lightbox-demo-content[data-pull-dismissing] .lightbox-demo-chrome-hide {
  transition: none;
}

.lightbox-demo-content[data-zoomed] .lightbox-demo-chrome-bottom.lightbox-demo-chrome-hide {
  opacity: 0;
  visibility: hidden;
  transition:
    opacity 200ms,
    visibility 0s linear 200ms;
}

/*
 * Zoomed media must never slide under the thumbnail strip: while zoomed
 * (including the zoom-in animation — `data-zoomed` arms at commit, and stays
 * through zoom-out), the slides paint above the fading bottom band. Only the
 * bottom band drops — the top controls (zoom/close) keep their z-30 above
 * the media so they stay clickable on desktop.
 */
.lightbox-demo-content[data-zoomed] .lightbox-demo-slides {
  z-index: 10;
}

.lightbox-demo-content[data-zoomed] .lightbox-demo-chrome-bottom {
  z-index: 0;
}

@media (max-width: 767px) {
  .lightbox-demo-content[data-zoomed] .lightbox-demo-chrome-top.lightbox-demo-chrome-hide {
    opacity: 0;
    visibility: hidden;
    transition:
      opacity 200ms,
      visibility 0s linear 200ms;
  }
}

/*
 * Individual controls that bow out while zoomed even though the top chrome
 * stays (e.g. the theater/peek toggle — flipping layouts would remount the
 * track and drop the zoom). Pair with .lightbox-demo-chrome-hide for the
 * resting opacity/visibility/transition base.
 */
.lightbox-demo-content[data-zoomed] .lightbox-demo-zoom-hide {
  opacity: 0;
  visibility: hidden;
  transition:
    opacity 200ms,
    visibility 0s linear 200ms;
}

/* Light scrim used by LightboxGallery (shared docs viewer chrome). */
.lightbox-demo-backdrop-light {
  background-color: rgb(255 255 255 / 0.9);
}

html.dark .lightbox-demo-backdrop-light {
  background-color: rgb(0 0 0 / 0.9);
}
```

## Content closeOnEmptyClick

A click on Content itself always closes, like a native `<dialog>` backdrop. But when Slides fills the viewport (the Default preset, and any full-bleed layout) the slides cover Content and [Backdrop](docs/lightbox/api.md#api-backdrop), so a click beside the image never reaches either. `closeOnEmptyClick` (off by default) also closes on a primary click or tap in empty viewer space: the slide, Stage, and the letterbox around the media.

- Media keeps its click (the [Media](docs/lightbox/api.md#api-media) box, or a bare `img` / `video` / `canvas`), as do buttons, links, inputs, anything focusable, Caption, Counter, thumbnails, and `[data-ramka-no-pull]` (mark custom chrome such as toolbar backgrounds with it). That holds even for `pointer-events: none` controls such as a disabled button the click passed through. The check is by painted box, so chrome clipped out of view, chrome at `opacity: 0`, or a `pointer-events: none` overlay drawn at the click point also keeps the viewer open. With Stage, side panels outside Stage never close.
- Never closes when a gesture owned the press: a swipe or fling between slides, a pull, a pan, a pinch, a pointer that moved more than 10px, or while zoomed (`data-zoomed`). The press must also start on empty space, so a drag from the image to the letterbox doesn't count.
- Content's `onClick` runs first, so calling `event.preventDefault()` there cancels the close for that click.
- Closes on the first click, without waiting for a possible second one. With it on, double-tap zoom only works on the media itself; with it off, a double-tap anywhere inside Zoom (letterbox included) zooms.

```tsx Close on empty click
import * as Lightbox from '@ramka/react/lightbox';

<Lightbox.Root>
  <Lightbox.Portal>
    <Lightbox.Backdrop />
    <Lightbox.Content closeOnEmptyClick>
      {/* Custom chrome: mark the row so clicks between buttons don't close */}
      <div data-ramka-no-pull="">
        <Lightbox.ZoomOut aria-label="Zoom out" />
        <Lightbox.ZoomIn aria-label="Zoom in" />
        <Lightbox.Close aria-label="Close" />
      </div>
      <Lightbox.Slides>
        <Lightbox.Slide>
          <Lightbox.Item index={0} itemId={src}>
            <Lightbox.Zoom>
              <Lightbox.Media>
                <img src={src} alt={alt} />
              </Lightbox.Media>
            </Lightbox.Zoom>
          </Lightbox.Item>
        </Lightbox.Slide>
      </Lightbox.Slides>
    </Lightbox.Content>
  </Lightbox.Portal>
</Lightbox.Root>
```

## Root orientation

`orientation="vertical"` on Root turns Slides into a column you swipe up and down, for Reels-style feeds. Slides, VirtualSlides, the thumbnail strip's scroll link, and the server-rendered first paint all follow it, and reading direction no longer applies to the track. Size each slide along the column (for example `flex: 0 0 100%` with `height: 100%`). Content publishes `data-orientation` so chrome can sit along the track.

The default `pullToClose` follows the track, so a vertical feed closes with a sideways pull from any slide. Pass `"both"` to also close with a vertical pull past the first or last slide, as the [Endless reels example](examples/lightbox/endless-reels.md) does.

## Zoom

Wrap media in [Zoom](docs/lightbox/api.md#api-zoom) (inside Item, typically inside Slide). Prefer [Media](docs/lightbox/api.md#api-media) inside Zoom so pan / maxZoom use the sized content box. Supports pinch, pan, double-tap, ctrl/meta+wheel (or `scrollToZoom`), and keyboard pan when focused.

Zoomed media can cover the full Content surface only if Slide → Item → Zoom → Media fill that box — see [Composition → Media layout](docs/lightbox/composition.md#media-layout).

[ZoomIn](docs/lightbox/api.md#api-zoom-in) / [ZoomOut](docs/lightbox/api.md#api-zoom-out) can sit in toolbar chrome outside Zoom — they target the *active* slide via Root’s active-zoom bridge. Content reflects `data-zooming` / `data-zoomed` for styling.

```tsx Active-zoom bridge
import * as Lightbox from '@ramka/react/lightbox';

<Lightbox.Root>
  <Lightbox.Portal>
    <Lightbox.Backdrop />
    <Lightbox.Content>
      {/* Toolbar chrome — targets the active slide's Zoom */}
      <Lightbox.ZoomOut aria-label="Zoom out" />
      <Lightbox.ZoomIn aria-label="Zoom in" />

      <Lightbox.Slides>
        <Lightbox.Slide>
          <Lightbox.Item index={0} itemId="photo">
            <Lightbox.Zoom>
              <Lightbox.Media>
                <img src={src} alt={alt} />
              </Lightbox.Media>
            </Lightbox.Zoom>
          </Lightbox.Item>
        </Lightbox.Slide>
      </Lightbox.Slides>
    </Lightbox.Content>
  </Lightbox.Portal>
</Lightbox.Root>
```

## Keyboard & focus

[Content](docs/lightbox/api.md#api-content) is the keyboard authority while open:

- Esc — close
- — pan when zoomed, otherwise previous/next
- Page Up / Page Down — previous/next; Home / End — first/last
- / / 0 — zoom in / out / reset (active Zoom)

Image zoom uses unmodified keys only: / Ctrl and the other modified combos are left to the browser, so page zoom (WCAG 1.4.4 text resize) keeps working while the dialog is open.

Focus is trapped in the dialog; closing restores focus to the opening Trigger, or wherever Root `finalFocus` sends it. Native page pinch-zoom is blocked while Content is mounted so it does not fight `Lightbox.Zoom`.

## Interaction matrix

| State | Pull | Zoom chrome / buttons | Prev / Next |
| --- | --- | --- | --- |
| Idle, zoom = 1 | Allowed | Allowed | Allowed |
| Zoomed > 1 | Blocked | Allowed | Arrows pan; buttons still navigate |
| Slides flinging | Blocked | Blocked | Blocked until settle |
| Pulling | Active | Should idle | Should idle |
