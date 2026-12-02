# Reels

A vertical video feed: orientation="vertical" stacks the slides in a column you swipe up and down, and pullToClose="both" closes on a sideways pull from any reel or a vertical pull past the first or last.

## Source

```tsx examples/lightbox/reels/page.tsx
'use client';

import * as React from 'react';
import Image from 'next/image';
import * as Lightbox from '@ramka/react/lightbox';
import { ChevronDown, ChevronLeft, ChevronUp, Play, Volume2, VolumeX } from 'lucide-react';

import { ExampleShell } from '../../../../_components/example-shell';
import { triggerFocusClass } from '../../../../_components/lightbox-chrome';
import {
  reel40066Poster,
  reel43000Poster,
  reel43785Poster,
  reel44600Poster,
  reel44852Poster,
  reel50000Poster,
} from './images.generated';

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
 *
 * Each poster is its clip's opening frame, and it also paints behind the
 * video: a reel scrolling in shows that frame until playback starts, never
 * a blank box. The reels next to the active one preload in full.
 */
function mixkit(id: number): string {
  return `https://assets.mixkit.co/videos/${id}/${id}-720.mp4`;
}

const reels = [
  { id: 'hilltop', author: '@wanderlina', caption: 'Golden hour from the top', poster: reel43785Poster, clip: 43785 },
  { id: 'matchday', author: '@kenji.fc', caption: 'Matchday ready', poster: reel44600Poster, clip: 44600 },
  { id: 'neon', author: '@uvstudio', caption: 'Glow paint, one take', poster: reel50000Poster, clip: 50000 },
  { id: 'offroad', author: '@dustroads', caption: 'Nothing but desert', poster: reel40066Poster, clip: 40066 },
  { id: 'violet', author: '@mo.frames', caption: 'Portrait in violet', poster: reel43000Poster, clip: 43000 },
  { id: 'letters', author: '@inkandpaper', caption: 'Writing letters again', poster: reel44852Poster, clip: 44852 },
].map((reel) => ({ ...reel, video: mixkit(reel.clip) }));

const itemIds = reels.map((reel) => reel.id);

// Bare icons: no glass, shadow or transition, so nothing repaints inside the morph snapshot.
const reelIconButton =
  'pointer-events-auto inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white ' +
  'hover:opacity-80 ' +
  'outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:opacity-30';

// Portrait frame: full-bleed on phones, a centered 9:16 column on desktop.
const FRAME_WIDTH = 720;
const FRAME_HEIGHT = 1280;

function ReelVideo({
  reel,
  playing,
  paused,
  preload,
  muted,
  onTogglePause,
}: {
  reel: (typeof reels)[number];
  /** Active reel, after the open morph has finished. */
  playing: boolean;
  paused: boolean;
  preload: 'auto' | 'metadata';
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
    // Same box Media computes for itself, so the caption lines up with the video.
    <div
      className="relative overflow-hidden"
      style={{ width: `min(100cqw, calc(100cqh * ${FRAME_WIDTH / FRAME_HEIGHT}))` }}
    >
      <Lightbox.Media
        width={FRAME_WIDTH}
        height={FRAME_HEIGHT}
        className="bg-black bg-cover bg-center"
        style={{ backgroundImage: `url(${reel.poster.src})` }}
      >
        <video
          ref={videoRef}
          src={reel.video}
          poster={reel.poster.src}
          width={FRAME_WIDTH}
          height={FRAME_HEIGHT}
          playsInline
          muted
          loop
          preload={preload}
          aria-label={reel.caption}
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
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] pt-16 text-white">
        <div className="text-sm font-semibold">{reel.author}</div>
        <div className="text-sm text-white/80">{reel.caption}</div>
      </div>
    </div>
  );
}

export default function ReelsPage() {
  // Root starts on the first item, and opening that one isn't a change, so
  // there's no `onValueChange` until the viewer moves.
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const activeId = selectedId ?? reels[0]!.id;
  const [ready, setReady] = React.useState(false);
  const [muted, setMuted] = React.useState(true);
  const [pausedId, setPausedId] = React.useState<string | null>(null);
  const togglePause = (id: string) => setPausedId((current) => (current === id ? null : id));
  const activeIndex = reels.findIndex((reel) => reel.id === activeId);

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
        scrollTriggerIntoView={[
          { type: 'onChange', behavior: 'instant' },
          { type: 'onOpenComplete', behavior: 'instant' },
        ]}
        onValueChange={(id) => {
          setSelectedId(id);
          setPausedId(null);
        }}
        onOpenChange={(open) => {
          if (open) return;
          setReady(false);
          setPausedId(null);
        }}
        onOpenChangeComplete={(open) => setReady(open)}
      >
        <div className="grid max-w-xl grid-cols-2 gap-3 py-5 sm:grid-cols-3">
          {reels.map((reel) => (
            <Lightbox.Trigger
              key={reel.id}
              itemId={reel.id}
              // The tile and the reel each carry their own caption overlay, so
              // dissolve between them both ways rather than stretching one.
              crossfade="both"
              // Breathing room for scrollTriggerIntoView: `block: 'nearest'` would
              // otherwise leave the tile flush with the viewport edge.
              className={`group relative block scroll-my-12 cursor-pointer overflow-hidden rounded-xl border-none bg-transparent p-0 ${triggerFocusClass}`}
            >
              {({ morphRef, imageRef }) => (
                <div ref={morphRef} className="relative overflow-hidden rounded-xl">
                  <Image
                    ref={imageRef}
                    src={reel.poster}
                    alt={`${reel.author}: ${reel.caption}`}
                    placeholder="blur"
                    sizes="(min-width: 640px) 180px, 50vw"
                    className="block aspect-[9/16] w-full object-cover"
                    loading="lazy"
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 pb-2 pt-8 text-start text-xs text-white">
                    <div className="flex items-center gap-1 font-semibold">
                      <Play aria-hidden className="h-3 w-3 fill-current" />
                      {reel.author}
                    </div>
                    <div className="truncate text-white/80">{reel.caption}</div>
                  </div>
                </div>
              )}
            </Lightbox.Trigger>
          ))}
        </div>

        <Lightbox.Portal>
          <Lightbox.Backdrop className="lightbox-demo-backdrop fixed inset-0 bg-black/50" />
          <Lightbox.Content
            aria-label="Reels"
            pullToClose="both"
            className="lightbox-demo-content fixed inset-0 flex items-center justify-center overscroll-contain outline-none md:gap-4"
          >
            {/* Keeps the frame centered next to the Up / Down column. */}
            <div aria-hidden className="hidden w-10 shrink-0 md:block" />

            {/* One frame for every reel: the morph lands on it, and the controls
                inside it travel with the morph, so nothing on the page needs to
                paint above the flying snapshot. */}
            <Lightbox.Stage className="h-full w-full min-w-0 md:h-[calc(100%-2rem)] md:w-auto md:max-w-[calc(100%-8rem)] md:aspect-[9/16]">
              {({ morphRef }) => (
                <div ref={morphRef} className="relative h-full w-full overflow-hidden md:rounded-xl">
                  <Lightbox.Slides
                    aria-roledescription="carousel"
                    aria-label="Reels"
                    className="h-full [&::-webkit-scrollbar]:hidden"
                  >
                    {reels.map((reel, index) => (
                      // Neighbours sit inside the live morph snapshot; hiding them for the
                      // transition keeps iOS from repainting their videos every frame.
                      <Lightbox.Slide
                        key={reel.id}
                        className="h-full shrink-0 grow-0 basis-full [:root[data-ramka-view-transition]_&:not(:has([data-active]))]:invisible"
                      >
                        {/* No Zoom here, so Item is the size container Media fits itself to. */}
                        <Lightbox.Item
                          index={index}
                          itemId={reel.id}
                          aria-roledescription="slide"
                          aria-label={`${index + 1} of ${reels.length}`}
                          className="flex h-full items-center justify-center [container-type:size]"
                        >
                          <ReelVideo
                            reel={reel}
                            playing={ready && activeId === reel.id}
                            paused={pausedId === reel.id}
                            preload={activeIndex !== -1 && Math.abs(index - activeIndex) <= 1 ? 'auto' : 'metadata'}
                            muted={muted}
                            onTogglePause={() => togglePause(reel.id)}
                          />
                        </Lightbox.Item>
                      </Lightbox.Slide>
                    ))}
                  </Lightbox.Slides>

                  {/* Own layer: iOS otherwise blanks these for a frame when the pull snap-back starts. */}
                  <div className="pointer-events-none absolute inset-x-2 will-change-transform top-[calc(0.5rem+env(safe-area-inset-top,0px))] z-30 flex justify-between">
                    <Lightbox.Close className={reelIconButton} aria-label="Close">
                      <ChevronLeft aria-hidden className="h-7 w-7" strokeWidth={2.25} />
                    </Lightbox.Close>
                    <button
                      type="button"
                      className={reelIconButton}
                      aria-label="Mute"
                      aria-pressed={muted}
                      onClick={() => setMuted((value) => !value)}
                    >
                      {muted ? (
                        <VolumeX aria-hidden className="h-6 w-6" strokeWidth={2.25} />
                      ) : (
                        <Volume2 aria-hidden className="h-6 w-6" strokeWidth={2.25} />
                      )}
                    </button>
                  </div>
                </div>
              )}
            </Lightbox.Stage>

            {/* Up / Down — desktop only, beside the frame; touch swipes. */}
            <div className="hidden shrink-0 flex-col gap-2 md:flex">
              <Lightbox.Previous className={reelIconButton} aria-label="Previous reel">
                <ChevronUp aria-hidden className="h-7 w-7" strokeWidth={2.25} />
              </Lightbox.Previous>
              <Lightbox.Next className={reelIconButton} aria-label="Next reel">
                <ChevronDown aria-hidden className="h-7 w-7" strokeWidth={2.25} />
              </Lightbox.Next>
            </div>
          </Lightbox.Content>
        </Lightbox.Portal>
      </Lightbox.Root>
    </ExampleShell>
  );
}
```
