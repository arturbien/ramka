# Reels

A vertical video feed: orientation="vertical" stacks the slides in a column you swipe up and down, and pullToClose="both" closes on a sideways pull from any reel or a vertical pull past the first or last.

## Source

```tsx examples/lightbox/reels/page.tsx
'use client';

import * as React from 'react';
import Image from 'next/image';
import * as Lightbox from '@ramka/react/lightbox';
import { ChevronDown, ChevronUp, Pause, Play, Volume2, VolumeX, X } from 'lucide-react';

import { ExampleShell } from '../../../../_components/example-shell';
import {
  lightboxChromeButton,
  lightboxChromeButtonMd,
  triggerFocusClass,
} from '../../../../_components/lightbox-chrome';
import { bbbPoster, edPoster, sintelPoster, tosPoster } from '../film-trailers/images.generated';

/**
 * Reels — a vertical video feed. `orientation="vertical"` on `Lightbox.Root`
 * turns the Slides track into a column you swipe up and down; ArrowUp/Down
 * and PageUp/PageDown step through it, and the Previous/Next buttons are
 * the same parts as on a horizontal gallery.
 *
 * `pullToClose="both"`: a sideways pull closes from any reel, and a vertical
 * pull closes only as overscroll — down past the first reel, up past the
 * last — so swiping between reels never dismisses.
 *
 * Only the active reel plays, and only once the open morph has finished
 * (`onOpenChangeComplete`), so the poster frame stays still for the morph.
 * A pause belongs to one reel: moving to another clears it.
 */
const reels = [
  {
    id: 'bbb',
    title: 'Big Buck Bunny',
    author: '@blender',
    poster: bbbPoster,
    video: 'https://download.blender.org/peach/trailer/trailer_iphone.m4v',
  },
  {
    id: 'ed',
    title: "Elephant's Dream",
    author: '@orange',
    poster: edPoster,
    video: 'https://archive.org/download/ElephantsDream/ed_1024_512kb.mp4',
  },
  {
    id: 'sintel',
    title: 'Sintel',
    author: '@durian',
    poster: sintelPoster,
    video: 'https://download.blender.org/durian/trailer/sintel_trailer-720p.mp4',
  },
  {
    id: 'tos',
    title: 'Tears of Steel',
    author: '@mango',
    poster: tosPoster,
    video: 'https://archive.org/download/Tears-of-Steel/tears_of_steel_720p.mp4',
  },
];

const itemIds = reels.map((reel) => reel.id);

// Portrait frame: full-bleed on phones, a centered 9:16 column on desktop.
const FRAME_WIDTH = 1080;
const FRAME_HEIGHT = 1920;

function ReelVideo({
  reel,
  playing,
  paused,
  muted,
  onTogglePause,
}: {
  reel: (typeof reels)[number];
  /** Active reel, after the open morph has finished. */
  playing: boolean;
  paused: boolean;
  muted: boolean;
  onTogglePause: () => void;
}) {
  const videoRef = React.useRef<HTMLVideoElement>(null);

  React.useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = muted;
    if (playing && !paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
      if (!playing) el.currentTime = 0;
    }
  }, [playing, paused, muted]);

  return (
    // Same box Media computes for itself, so the overlays line up with the frame.
    <div className="relative" style={{ width: `min(100cqw, calc(100cqh * ${FRAME_WIDTH / FRAME_HEIGHT}))` }}>
      <Lightbox.Media width={FRAME_WIDTH} height={FRAME_HEIGHT} className="overflow-hidden bg-black md:rounded-xl">
        <video
          ref={videoRef}
          src={reel.video}
          poster={reel.poster.src}
          width={FRAME_WIDTH}
          height={FRAME_HEIGHT}
          playsInline
          muted
          loop
          preload="metadata"
          onClick={onTogglePause}
          className="object-cover"
        />
      </Lightbox.Media>
      {paused ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-black/40 text-white">
            <Play aria-hidden className="h-7 w-7 fill-current" />
          </div>
        </div>
      ) : null}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] pt-16 text-white md:rounded-b-xl">
        <div className="text-sm font-semibold">{reel.author}</div>
        <div className="text-sm text-white/80">{reel.title}</div>
      </div>
    </div>
  );
}

export default function ReelsPage() {
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [ready, setReady] = React.useState(false);
  const [muted, setMuted] = React.useState(true);
  const [pausedId, setPausedId] = React.useState<string | null>(null);
  const activePaused = activeId !== null && pausedId === activeId;
  const togglePause = (id: string) => setPausedId((current) => (current === id ? null : id));

  return (
    <ExampleShell
      title="Reels"
      description={
        <>
          A vertical video feed:{' '}
          <code className="rounded bg-neutral-100 px-1 py-0.5 text-xs dark:bg-neutral-800">
            orientation=&quot;vertical&quot;
          </code>{' '}
          on Root stacks the slides in a column you swipe up and down, and{' '}
          <code className="rounded bg-neutral-100 px-1 py-0.5 text-xs dark:bg-neutral-800">
            pullToClose=&quot;both&quot;
          </code>{' '}
          closes on a sideways pull from any reel, or on a vertical pull past the first or last one. Tap a reel to pause
          it.
        </>
      }
    >
      <Lightbox.Root
        orientation="vertical"
        itemIds={itemIds}
        onValueChange={(id) => {
          setActiveId(id);
          setPausedId(null);
        }}
        onOpenChange={(open) => {
          if (open) return;
          setReady(false);
          setPausedId(null);
        }}
        onOpenChangeComplete={(open) => setReady(open)}
      >
        <div className="grid max-w-3xl grid-cols-2 gap-3 py-5 sm:grid-cols-4">
          {reels.map((reel) => (
            <Lightbox.Trigger
              key={reel.id}
              itemId={reel.id}
              // Hard-cut open (poster → video poster), dissolve on close (live frame → tile).
              crossfade="close"
              className={`group relative block cursor-pointer overflow-hidden rounded-xl border-none bg-transparent p-0 ${triggerFocusClass}`}
            >
              {({ morphRef }) => (
                <div ref={morphRef} className="relative overflow-hidden rounded-xl">
                  <Image
                    src={reel.poster}
                    alt={reel.title}
                    placeholder="blur"
                    sizes="(min-width: 640px) 180px, 50vw"
                    className="block aspect-[9/16] w-full object-cover"
                    loading="lazy"
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/60 to-transparent px-2 pb-2 pt-8 text-xs font-medium text-white">
                    <Play aria-hidden className="h-3 w-3 fill-current" />
                    {reel.author}
                  </div>
                </div>
              )}
            </Lightbox.Trigger>
          ))}
        </div>

        <Lightbox.Portal>
          <Lightbox.Backdrop className="lightbox-demo-backdrop fixed inset-0 bg-black" />
          <Lightbox.Content
            aria-label="Reels"
            pullToClose="both"
            className="lightbox-demo-content fixed inset-0 flex flex-col overscroll-contain outline-none"
          >
            <Lightbox.Slides
              aria-roledescription="carousel"
              aria-label="Reels"
              className="flex-1 [&::-webkit-scrollbar]:hidden"
            >
              {reels.map((reel, index) => (
                <Lightbox.Slide key={reel.id} className="h-full shrink-0 grow-0 basis-full md:py-4">
                  {/* No Zoom here, so Item is the size container Media fits itself to. */}
                  <Lightbox.Item
                    index={index}
                    itemId={reel.id}
                    aria-roledescription="slide"
                    aria-label={`${index + 1} of ${reels.length}`}
                    className="flex items-center justify-center [container-type:size]"
                  >
                    <ReelVideo
                      reel={reel}
                      playing={ready && activeId === reel.id}
                      paused={pausedId === reel.id}
                      muted={muted}
                      onTogglePause={() => togglePause(reel.id)}
                    />
                  </Lightbox.Item>
                </Lightbox.Slide>
              ))}
            </Lightbox.Slides>

            <div className="lightbox-demo-chrome-hide absolute end-3 top-[calc(0.75rem+env(safe-area-inset-top,0px))] z-30 flex gap-2">
              <button
                type="button"
                className={lightboxChromeButton}
                aria-label="Pause"
                aria-pressed={activePaused}
                disabled={activeId === null}
                onClick={() => activeId !== null && togglePause(activeId)}
              >
                {activePaused ? (
                  <Play aria-hidden className="h-[18px] w-[18px] fill-current" strokeWidth={2.25} />
                ) : (
                  <Pause aria-hidden className="h-[18px] w-[18px] fill-current" strokeWidth={2.25} />
                )}
              </button>
              <button
                type="button"
                className={lightboxChromeButton}
                aria-label="Mute"
                aria-pressed={muted}
                onClick={() => setMuted((value) => !value)}
              >
                {muted ? (
                  <VolumeX aria-hidden className="h-[18px] w-[18px]" strokeWidth={2.25} />
                ) : (
                  <Volume2 aria-hidden className="h-[18px] w-[18px]" strokeWidth={2.25} />
                )}
              </button>
              <Lightbox.Close className={lightboxChromeButton} aria-label="Close">
                <X aria-hidden className="h-[18px] w-[18px]" strokeWidth={2.25} />
              </Lightbox.Close>
            </div>

            {/* Up / Down — desktop only; touch swipes. */}
            <div className="lightbox-demo-chrome-hide absolute end-3 top-1/2 z-30 flex -translate-y-1/2 flex-col gap-2">
              <Lightbox.Previous className={lightboxChromeButtonMd} aria-label="Previous reel">
                <ChevronUp aria-hidden className="h-5 w-5" strokeWidth={2.25} />
              </Lightbox.Previous>
              <Lightbox.Next className={lightboxChromeButtonMd} aria-label="Next reel">
                <ChevronDown aria-hidden className="h-5 w-5" strokeWidth={2.25} />
              </Lightbox.Next>
            </div>
          </Lightbox.Content>
        </Lightbox.Portal>
      </Lightbox.Root>
    </ExampleShell>
  );
}
```
