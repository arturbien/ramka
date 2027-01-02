# Endless reels

An infinite vertical video feed: orientation="vertical" stacks the slides in a column you swipe up and down, a sideways pull closes from any reel and pullToClose="both" adds a pull down past the first, Lightbox.VirtualSlides mounts only the reels near the active one, and the next clips are fetched early so each reel is already playing as it scrolls in.

## Source

```tsx examples/lightbox/endless-reels/page.tsx
'use client';

import * as React from 'react';
import Image from 'next/image';
import { useWindowVirtualizer, type Virtualizer } from '@tanstack/react-virtual';
import * as Lightbox from '@ramka/react/lightbox';
import { ChevronDown, ChevronLeft, ChevronUp, LoaderCircle, Play, Volume2, VolumeX } from 'lucide-react';

import { ExampleShell } from '../../../../_components/example-shell';
import { triggerFocusClass } from '../../../../_components/lightbox-chrome';
import { prefetchClips } from './clip-prefetch';
import { CLIPS, clipPoster, clipThumb, clipVideo, type Clip } from './clips';

/**
 * Endless reels — a vertical video feed that never runs out, where every
 * reel is already moving when it scrolls in.
 *
 * `orientation="vertical"` on `Lightbox.Root` turns the slides into a column
 * you swipe up and down; ArrowUp/Down and PageUp/PageDown step through it.
 * The default pull-to-close already follows the column, closing on a
 * sideways pull from any reel; `pullToClose="both"` adds a pull down past the
 * first reel. Swiping between reels never closes.
 *
 * The feed is paged like an API: the grid asks for the next page as its end
 * nears, the open viewer as the active reel gets within `LOAD_AHEAD` of the
 * last one. `Lightbox.VirtualSlides` keeps only the reels around the active
 * one in the DOM and the grid is virtualized by rows, so the list can grow
 * without limit. When the reel being viewed has no mounted tile, `reveal`
 * scrolls its row back so the close morph has a tile to land on.
 *
 * Instant playback comes from three things:
 * - While you watch, the opening seconds of the reels around the active one
 *   download into the HTTP cache, one at a time with the next reel first
 *   (see `clip-prefetch.ts`), so a swipe starts from cache.
 * - A reel plays as soon as most of it is on screen, mid-swipe, not after
 *   the snap settles; leaving the screen rewinds it.
 * - Hovering, pressing or focusing a tile primes its clip and the one after
 *   it, so the open and the first swipe start from cache too.
 *
 * Each poster is the clip's opening frame, so nothing flashes between the
 * still and the video.
 */

interface Reel {
  id: string;
  clip: Clip;
}

const PAGE_SIZE = 12;
/** How close to the end (in reels) the viewer may get before the next page is requested. */
const LOAD_AHEAD = 6;
/** Simulated API latency. */
const FETCH_DELAY_MS = 300;
/** Share of a reel on screen at which it plays. Above half, so two never play at once. */
const PLAY_RATIO = 0.6;

// Bare icons: no glass, shadow or transition, so nothing repaints inside the morph snapshot.
const reelIconButton =
  'pointer-events-auto inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white ' +
  'hover:opacity-80 ' +
  'outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:opacity-30';

// Portrait frame: full-bleed on phones, a centered 9:16 column on desktop.
const FRAME_WIDTH = 720;
const FRAME_HEIGHT = 1280;

const GRID_GAP_PX = 12;
// Same breakpoint as Tailwind's `sm`.
const THREE_COLUMNS_QUERY = '(min-width: 640px)';

function subscribeColumns(onChange: () => void) {
  const list = window.matchMedia(THREE_COLUMNS_QUERY);
  list.addEventListener('change', onChange);
  return () => list.removeEventListener('change', onChange);
}

function useColumns() {
  return React.useSyncExternalStore(
    subscribeColumns,
    () => (window.matchMedia(THREE_COLUMNS_QUERY).matches ? 3 : 2),
    () => 2,
  );
}

/**
 * Deterministic page contents: every page is the whole clip pool in a
 * different order (7 and 11 are coprime with its length), so the feed never
 * ends. In a real app this is whatever your API returns for `?page=n`.
 */
function buildPage(page: number): Reel[] {
  return Array.from({ length: PAGE_SIZE }, (_, i) => {
    const serial = page * PAGE_SIZE + i;
    return { id: `reel-${serial}`, clip: CLIPS[(serial * 7 + page * 11) % CLIPS.length]! };
  });
}

function fetchReelsPage(page: number): Promise<Reel[]> {
  return new Promise((resolve) => {
    window.setTimeout(() => resolve(buildPage(page)), FETCH_DELAY_MS);
  });
}

function useReelFeed() {
  const [reels, setReels] = React.useState<Reel[]>(() => buildPage(0));
  const [loading, setLoading] = React.useState(false);
  const nextPageRef = React.useRef(1);
  const pendingRef = React.useRef(false);

  const loadMore = React.useCallback(() => {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setLoading(true);
    const page = nextPageRef.current;
    void fetchReelsPage(page).then((next) => {
      nextPageRef.current = page + 1;
      pendingRef.current = false;
      setLoading(false);
      setReels((prev) => [...prev, ...next]);
    });
  }, []);

  return { reels, loading, loadMore };
}

function ReelVideo({
  reel,
  open,
  active,
  paused,
  muted,
  onTogglePause,
}: {
  reel: Reel;
  /** The viewer is open or opening; false as soon as it starts closing. */
  open: boolean;
  active: boolean;
  paused: boolean;
  muted: boolean;
  onTogglePause: () => void;
}) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const [onScreen, setOnScreen] = React.useState(false);
  const poster = clipPoster(reel.clip.id);

  React.useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        setOnScreen(entry.intersectionRatio >= PLAY_RATIO);
        if (!entry.isIntersecting) video.currentTime = 0;
      },
      { threshold: [0, PLAY_RATIO] },
    );
    observer.observe(video);
    return () => {
      observer.disconnect();
      // iOS keeps a removed video's player (and its decoder) alive until GC, so
      // the next open's video stalls until those free up. Skipped when the
      // element stays mounted, as in Strict Mode's effect replay.
      queueMicrotask(() => {
        if (video.isConnected) return;
        video.removeAttribute('src');
        video.load();
      });
    };
  }, []);

  const [scrubbing, setScrubbing] = React.useState(false);
  const playing = open && onScreen && !paused && !scrubbing;
  React.useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = muted;
    if (playing) video.play().catch(() => {});
    else video.pause();
  }, [playing, muted]);

  // Written to the DOM each frame rather than through state: `timeupdate`
  // fires only a few times a second, and a re-render per frame is wasted work.
  const sliderRef = React.useRef<HTMLDivElement>(null);
  const progressRef = React.useRef<HTMLDivElement>(null);
  const thumbRef = React.useRef<HTMLDivElement>(null);
  const syncProgress = React.useCallback(() => {
    const video = videoRef.current;
    const ratio = video?.duration ? video.currentTime / video.duration : 0;
    progressRef.current?.style.setProperty('transform', `scaleX(${ratio})`);
    thumbRef.current?.style.setProperty('transform', `translateX(${ratio * 100}%)`);
    sliderRef.current?.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
  }, []);
  React.useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let frame = 0;
    const tick = () => {
      syncProgress();
      frame = requestAnimationFrame(tick);
    };
    if (playing) tick();
    else syncProgress();
    video.addEventListener('timeupdate', syncProgress);
    video.addEventListener('seeked', syncProgress);
    return () => {
      cancelAnimationFrame(frame);
      video.removeEventListener('timeupdate', syncProgress);
      video.removeEventListener('seeked', syncProgress);
    };
  }, [playing, syncProgress]);

  const seekTo = (seconds: number) => {
    const video = videoRef.current;
    if (!video?.duration) return;
    video.currentTime = Math.min(Math.max(seconds, 0), video.duration);
    syncProgress();
  };
  const seekToPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    const video = videoRef.current;
    if (!video?.duration) return;
    const rect = event.currentTarget.getBoundingClientRect();
    seekTo(((event.clientX - rect.left) / rect.width) * video.duration);
  };

  return (
    // Same box Media computes for itself, so the caption lines up with the video.
    // On portrait phones both fill the screen and the video crops to cover it.
    <div className="relative w-[min(100cqw,calc(100cqh*9/16))] overflow-hidden max-md:portrait:h-full max-md:portrait:w-full">
      <Lightbox.Media
        width={FRAME_WIDTH}
        height={FRAME_HEIGHT}
        className="bg-black bg-cover bg-center max-md:portrait:aspect-auto! max-md:portrait:h-full! max-md:portrait:w-full!"
        style={{ backgroundImage: `url(${poster})` }}
      >
        <video
          ref={videoRef}
          src={clipVideo(reel.clip.id)}
          poster={poster}
          width={FRAME_WIDTH}
          height={FRAME_HEIGHT}
          playsInline
          muted
          loop
          // Off-screen reels leave the network to the prefetcher; their own
          // downloads would split its bandwidth.
          preload={active ? 'auto' : 'none'}
          aria-label={reel.clip.caption}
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
        <div className="text-sm font-semibold">{reel.clip.author}</div>
        <div className="text-sm text-white/80">{reel.clip.caption}</div>
      </div>
      {/* A finger-sized hit area around the thin bar. `role="slider"` also
          keeps Ramka's sideways pull-to-close from claiming the drag, and
          `touch-none` keeps the browser from scrolling the reels. */}
      <div
        ref={sliderRef}
        role="slider"
        tabIndex={0}
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={0}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          setScrubbing(true);
          seekToPointer(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) seekToPointer(event);
        }}
        onPointerUp={() => setScrubbing(false)}
        onPointerCancel={() => setScrubbing(false)}
        onKeyDown={(event) => {
          const video = videoRef.current;
          if (!video) return;
          const step = { ArrowLeft: -5, ArrowRight: 5 }[event.key];
          if (step === undefined) return;
          event.preventDefault();
          seekTo(video.currentTime + step);
        }}
        className="group absolute inset-x-0 bottom-0 flex h-8 cursor-pointer touch-none items-end outline-none focus-visible:bg-white/10"
      >
        {/* While interacting the track thickens and lifts just enough to keep the thumb whole. */}
        <div
          className={`relative w-full bg-white/30 transition-[height,margin] duration-150 ${
            scrubbing ? 'mb-[3px] h-1.5' : 'h-0.5 group-hover:mb-[3px] group-hover:h-1.5'
          }`}
        >
          <div ref={progressRef} className="h-full origin-left bg-white" style={{ transform: 'scaleX(0)' }} />
          <div ref={thumbRef} className="pointer-events-none absolute inset-0" style={{ transform: 'translateX(0%)' }}>
            <div
              className={`absolute left-0 top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-sm transition-[scale] duration-150 ${
                scrubbing ? 'scale-100' : 'scale-0 group-hover:scale-100 group-focus-visible:scale-100'
              }`}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

// Its own component so scrolling re-renders only the grid, not the Root.
function ReelGrid({
  reels,
  open,
  virtualizerRef,
  columnsRef,
}: {
  reels: Reel[];
  open: boolean;
  virtualizerRef: React.RefObject<Virtualizer<Window, Element> | null>;
  columnsRef: React.RefObject<number>;
}) {
  const columns = useColumns();

  const listRef = React.useRef<HTMLDivElement>(null);
  const [layout, setLayout] = React.useState({ width: 0, top: 0 });
  React.useLayoutEffect(() => {
    const list = listRef.current!;
    const update = () => {
      const width = list.clientWidth;
      const top = list.getBoundingClientRect().top + window.scrollY;
      setLayout((prev) => (prev.width === width && prev.top === top ? prev : { width, top }));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  const tileWidth = layout.width ? (layout.width - GRID_GAP_PX * (columns - 1)) / columns : 160;
  const rowHeight = (tileWidth * FRAME_HEIGHT) / FRAME_WIDTH + GRID_GAP_PX;
  const virtualizer = useWindowVirtualizer({
    count: Math.ceil(reels.length / columns),
    estimateSize: () => rowHeight,
    overscan: 2,
    scrollMargin: layout.top,
  });

  React.useLayoutEffect(() => {
    virtualizerRef.current = virtualizer;
    columnsRef.current = columns;
  });
  React.useLayoutEffect(() => {
    virtualizer.measure();
  }, [virtualizer, rowHeight]);

  return (
    <div ref={listRef} className="relative" style={{ height: virtualizer.getTotalSize() }}>
      {virtualizer.getVirtualItems().map((row) => (
        <div
          key={row.key}
          className="absolute inset-x-0 top-0 grid gap-3"
          style={{
            gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            transform: `translateY(${row.start - layout.top}px)`,
          }}
        >
          {reels.slice(row.index * columns, (row.index + 1) * columns).map((reel, column) => (
            <ReelTile key={reel.id} reel={reel} following={reels[row.index * columns + column + 1]} open={open} />
          ))}
        </div>
      ))}
    </div>
  );
}

// Memoized so a scroll frame doesn't re-render tiles that were already mounted.
const ReelTile = React.memo(function ReelTile({
  reel,
  following,
  open,
}: {
  reel: Reel;
  following: Reel | undefined;
  open: boolean;
}) {
  const warm = () => {
    if (open) return;
    prefetchClips([clipVideo(reel.clip.id), ...(following ? [clipVideo(following.clip.id)] : [])]);
  };
  return (
    <Lightbox.Trigger
      itemId={reel.id}
      // The tile and the reel each carry their own caption overlay, so
      // dissolve between them both ways rather than stretching one.
      crossfade="both"
      onPointerEnter={warm}
      onPointerDown={warm}
      onFocus={warm}
      // Breathing room for scrollTriggerIntoView: `block: 'nearest'` would
      // otherwise leave the tile flush with the viewport edge.
      className={`group relative block scroll-my-12 cursor-pointer overflow-hidden rounded-xl border-none bg-transparent p-0 ${triggerFocusClass}`}
    >
      {({ morphRef, imageRef }) => (
        <div ref={morphRef} className="relative overflow-hidden rounded-xl bg-neutral-200 dark:bg-neutral-800">
          <Image
            ref={imageRef}
            src={clipThumb(reel.clip.id)}
            alt={`${reel.clip.author}: ${reel.clip.caption}`}
            width={FRAME_WIDTH}
            height={FRAME_HEIGHT}
            unoptimized
            loading="lazy"
            className="block aspect-[9/16] w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 pb-2 pt-8 text-start text-xs text-white">
            <div className="flex items-center gap-1 font-semibold">
              <Play aria-hidden className="h-3 w-3 fill-current" />
              {reel.clip.author}
            </div>
            <div className="truncate text-white/80">{reel.clip.caption}</div>
          </div>
        </div>
      )}
    </Lightbox.Trigger>
  );
});

export default function EndlessReelsPage() {
  const { reels, loading, loadMore } = useReelFeed();
  // Root starts on the first item, and opening that one isn't a change, so
  // there's no `onValueChange` until the viewer moves.
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [open, setOpen] = React.useState(false);
  const [muted, setMuted] = React.useState(true);
  const [pausedId, setPausedId] = React.useState<string | null>(null);
  const togglePause = (id: string) => setPausedId((current) => (current === id ? null : id));

  const itemIds = React.useMemo(() => reels.map((reel) => reel.id), [reels]);
  const reelIndexRef = React.useRef(new Map<string, number>());
  React.useLayoutEffect(() => {
    reelIndexRef.current = new Map(itemIds.map((id, index) => [id, index]));
  }, [itemIds]);

  const virtualizerRef = React.useRef<Virtualizer<Window, Element> | null>(null);
  const columnsRef = React.useRef(2);
  const reveal = React.useCallback(({ itemId }: { itemId: string }) => {
    const index = reelIndexRef.current.get(itemId);
    if (index === undefined) return;
    virtualizerRef.current?.scrollToIndex(Math.floor(index / columnsRef.current), { align: 'center' });
  }, []);

  // The active reel is already loading itself; prime what comes after it,
  // the next reel first.
  const prefetchKey = open
    ? [activeIndex + 1, activeIndex + 2, activeIndex - 1]
        .map((index) => reels[index])
        .filter((reel) => reel !== undefined)
        .map((reel) => clipVideo(reel.clip.id))
        .join(' ')
    : '';
  React.useEffect(() => {
    if (open) prefetchClips(prefetchKey.split(' '));
    else prefetchClips([]);
  }, [open, prefetchKey]);
  const countRef = React.useRef(reels.length);
  React.useLayoutEffect(() => {
    countRef.current = reels.length;
  });

  // Scrolling into the loaded end mid-fetch would rubber-band the whole page,
  // sidebar included. Only the root element's value applies to page scroll.
  React.useEffect(() => {
    const html = document.documentElement;
    const previous = html.style.overscrollBehaviorY;
    html.style.overscrollBehaviorY = 'none';
    return () => {
      html.style.overscrollBehaviorY = previous;
    };
  }, []);

  const sentinelRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && loadMore(), {
      rootMargin: '800px',
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loadMore, reels.length]);

  return (
    <ExampleShell
      title="Endless reels"
      description={
        <>
          A vertical video feed that never runs out:{' '}
          <code className="rounded bg-neutral-100 px-1 py-0.5 text-xs dark:bg-neutral-800">
            orientation=&quot;vertical&quot;
          </code>{' '}
          on Root stacks the slides in a column you swipe up and down. A sideways pull closes from any reel, and{' '}
          <code className="rounded bg-neutral-100 px-1 py-0.5 text-xs dark:bg-neutral-800">
            pullToClose=&quot;both&quot;
          </code>{' '}
          adds a pull down past the first one.{' '}
          <code className="rounded bg-neutral-100 px-1 py-0.5 text-xs dark:bg-neutral-800">Lightbox.VirtualSlides</code>{' '}
          keeps only the reels around the one you watch in the DOM, the next page loads as you near the end, and the
          reels next to the active one preload, so each one is already playing as it scrolls in. Tap a reel to pause it.
        </>
      }
    >
      <Lightbox.Root
        orientation="vertical"
        itemIds={itemIds}
        scrollTriggerIntoView={[
          { type: 'onChange', behavior: 'instant', reveal },
          { type: 'onOpenComplete', behavior: 'instant', reveal },
        ]}
        onValueChange={(_id, { index }) => {
          setActiveIndex(index);
          setPausedId(null);
          if (index >= countRef.current - LOAD_AHEAD) loadMore();
        }}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
          if (!nextOpen) setPausedId(null);
        }}
      >
        <div className="max-w-xl py-5">
          <ReelGrid reels={reels} open={open} virtualizerRef={virtualizerRef} columnsRef={columnsRef} />
        </div>
        <div ref={sentinelRef} className="flex h-16 max-w-xl items-center justify-center" aria-hidden>
          <LoaderCircle
            className={`h-5 w-5 animate-spin text-neutral-400 transition-opacity ${loading ? 'opacity-100' : 'opacity-0'}`}
          />
        </div>

        <Lightbox.Portal>
          <Lightbox.Backdrop className="lightbox-demo-backdrop fixed inset-0 bg-black" />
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
            <Lightbox.Stage className="aspect-[9/16] h-full min-w-0 max-w-full max-md:portrait:aspect-auto max-md:portrait:w-full md:h-[calc(100%-2rem)] md:max-w-[calc(100%-8rem)]">
              {({ morphRef }) => (
                <div ref={morphRef} className="relative h-full w-full overflow-hidden md:rounded-xl">
                  <Lightbox.VirtualSlides
                    aria-roledescription="carousel"
                    aria-label="Reels"
                    preload={2}
                    className="h-full [&::-webkit-scrollbar]:hidden"
                  >
                    {(index, itemId) => {
                      const reel = reels[index]!;
                      return (
                        // Neighbours sit inside the live morph snapshot; hiding them for the
                        // transition keeps iOS from repainting their videos every frame.
                        <Lightbox.Slide className="h-full shrink-0 grow-0 basis-full [:root[data-ramka-view-transition]_&:not(:has([data-active]))]:invisible">
                          {/* No Zoom here, so Item is the size container Media fits itself to. */}
                          <Lightbox.Item
                            index={index}
                            itemId={itemId}
                            aria-roledescription="slide"
                            aria-label={`${index + 1} of ${reels.length}`}
                            className="flex h-full items-center justify-center [container-type:size]"
                          >
                            <ReelVideo
                              reel={reel}
                              open={open}
                              active={index === activeIndex}
                              paused={pausedId === itemId}
                              muted={muted}
                              onTogglePause={() => togglePause(itemId)}
                            />
                          </Lightbox.Item>
                        </Lightbox.Slide>
                      );
                    }}
                  </Lightbox.VirtualSlides>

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

            {/* iOS 26 Safari tints its status bar and address bar from the background-color
                of a fixed element at the edge, and ignores a full-screen overlay for the top.
                The mask hides these strips without hiding their color from Safari. */}
            <div
              aria-hidden
              className="pointer-events-none fixed inset-x-0 top-0 z-50 h-3 bg-black [mask-image:linear-gradient(transparent,transparent)]"
            />
            <div
              aria-hidden
              className="pointer-events-none fixed inset-x-0 bottom-0 z-50 h-3 bg-black [mask-image:linear-gradient(transparent,transparent)]"
            />
          </Lightbox.Content>
        </Lightbox.Portal>
      </Lightbox.Root>
    </ExampleShell>
  );
}
```

```ts examples/lightbox/endless-reels/clips.ts
/**
 * Free portrait clips from Mixkit (720×1280 H.264, 2–6 MB). Each has a
 * `thumb-720-0` still that is its opening frame, so the tile, the poster and
 * the first decoded frame are the same picture.
 */
export interface Clip {
  id: number;
  author: string;
  caption: string;
}

export const CLIPS: Clip[] = [
  { id: 43785, author: '@wanderlina', caption: 'Golden hour from the top' },
  { id: 52079, author: '@liftwithleo', caption: 'Leg day, no excuses' },
  { id: 1213, author: '@saltyhair', caption: 'Barefoot season' },
  { id: 44600, author: '@kenji.fc', caption: 'Matchday ready' },
  { id: 1183, author: '@slowmornings', caption: 'Sun over the hills' },
  { id: 1793, author: '@desk.diaries', caption: 'Late night, one lamp' },
  { id: 50000, author: '@uvstudio', caption: 'Glow paint, one take' },
  { id: 1214, author: '@duskchaser', caption: 'Walking into the sunset' },
  { id: 1232, author: '@neonnights', caption: 'Under the neon' },
  { id: 1468, author: '@tinyjungle', caption: 'Blink and you miss it' },
  { id: 40066, author: '@dustroads', caption: 'Nothing but desert' },
  { id: 1965, author: '@smoke.lab', caption: 'Smoke study #4' },
  { id: 51501, author: '@droneday', caption: 'Over the mangroves' },
  { id: 2381, author: '@solderjoy', caption: 'Tiny city of copper' },
  { id: 1227, author: '@streetfits', caption: 'Monday fit check' },
  { id: 43000, author: '@mo.frames', caption: 'Portrait in violet' },
  { id: 1178, author: '@fieldnotes', caption: 'Weeds in the breeze' },
  { id: 1547, author: '@twocats', caption: 'Dinner is served' },
  { id: 51187, author: '@glowroutine', caption: 'Sunday skincare' },
  { id: 1181, author: '@bloomwatch', caption: 'Spring came early' },
  { id: 44852, author: '@inkandpaper', caption: 'Writing letters again' },
  { id: 1165, author: '@boardwalkbound', caption: 'Umbrella season' },
  { id: 1208, author: '@saltyhair', caption: 'Low tide walk' },
  { id: 1259, author: '@poolside.co', caption: 'Floating through August' },
  { id: 1188, author: '@fieldnotes', caption: 'Branches, swaying' },
  { id: 1968, author: '@smoke.lab', caption: 'Smoke study #7' },
  { id: 51343, author: '@northpole.post', caption: 'Checking the list twice' },
];

export function clipVideo(id: number): string {
  return `https://assets.mixkit.co/videos/${id}/${id}-720.mp4`;
}

export function clipPoster(id: number): string {
  return `https://assets.mixkit.co/videos/${id}/${id}-thumb-720-0.jpg`;
}

/** A third of the poster's bytes: enough for a grid tile, and a page of them doesn't crowd out the next clip. */
export function clipThumb(id: number): string {
  return `https://assets.mixkit.co/videos/${id}/${id}-thumb-360-0.jpg`;
}
```

```ts examples/lightbox/endless-reels/clip-prefetch.ts
/**
 * Primes the HTTP cache with the opening seconds of upcoming clips, one clip
 * at a time, in the order they're wanted.
 *
 * A paused `<video preload="auto">` doesn't buffer much: Chrome stops at
 * about half a second, so a swipe starts on that and then races the network
 * for the rest. Fetching the first megabyte (a couple of seconds of 720p)
 * ahead of time lets the video's own request start from cache, and the rest
 * streams while it plays, faster than the clip's bitrate. Only the start is
 * fetched so a slow connection still keeps up with quick swipes, and one at
 * a time so the next reel gets all the bandwidth.
 */

const PRIME_BYTES = 1024 * 1024;

const primed = new Set<string>();
let wanted: string[] = [];
let inflight: { url: string; controller: AbortController } | null = null;

function pump() {
  if (inflight) return;
  const url = wanted.find((candidate) => !primed.has(candidate));
  if (!url) return;
  const controller = new AbortController();
  inflight = { url, controller };
  void fetch(url, { headers: { Range: `bytes=0-${PRIME_BYTES - 1}` }, signal: controller.signal })
    .then((response) => (response.ok ? response.arrayBuffer() : null))
    .then((body) => {
      if (body && !controller.signal.aborted) primed.add(url);
    })
    .catch(() => {})
    .finally(() => {
      if (inflight?.controller !== controller) return;
      inflight = null;
      pump();
    });
}

/** Replaces the queue, most urgent first. A fetch no longer wanted is dropped. */
export function prefetchClips(urls: string[]) {
  wanted = urls;
  if (inflight && !urls.includes(inflight.url)) {
    inflight.controller.abort();
    inflight = null;
  }
  pump();
}
```
