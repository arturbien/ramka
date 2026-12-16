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
