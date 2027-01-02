import type { Metadata } from 'next';

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Command, Minus, Plus } from 'lucide-react';

import { Kbd, KbdGroup, KbdIcon } from '@/components/ui/kbd';

import { CodeBlock } from '../../../../_components/code-block';
import { DocsDemo } from '../../../../_components/docs-demo';
import { DocsLink } from '../../../../_components/docs-link';
import { DocsPager } from '../../../../_components/docs-pager';
import { DocsSection, DocsShell, type DocsTocItem } from '../../../../_components/docs-shell';
import { PropSectionTitle } from '../../../../_components/prop-section-title';
import { lightboxApiHref, lightboxDocsPages } from '../../../../_content/lightbox/docs-pages';
import { lightboxExcerpts } from '../../../../_content/lightbox/excerpts/generated';
import { CloseOnEmptyClickDemo } from '../gestures-demos';

export const metadata: Metadata = {
  title: 'Gestures and pull to dismiss',
  description:
    'Swipe navigation and pull to dismiss in the ramka React lightbox: native scroll snapping, pull progress CSS variables, snap-back timing, and open/close fades.',
};

const toc: DocsTocItem[] = [
  { id: 'pull', title: 'Pull-to-dismiss' },
  { id: 'empty-click', title: 'Close on empty click' },
  { id: 'orientation', title: 'Vertical galleries' },
  { id: 'zoom', title: 'Zoom' },
  { id: 'keyboard', title: 'Keyboard & focus' },
  { id: 'matrix', title: 'Interaction matrix' },
];

export default function LightboxGesturesPage() {
  return (
    <DocsShell
      title="Gestures"
      description={
        <>
          Pull-to-dismiss, zoom/pan, and keyboard ownership. Part of{' '}
          <DocsLink href={lightboxDocsPages.overview.href}>Lightbox</DocsLink>. For the usual gallery chrome (pull,
          zoom, keyboard) see the <DocsLink href="/presets/default">Default preset</DocsLink>.
        </>
      }
      toc={toc}
    >
      <DocsSection
        id="pull"
        title={
          <PropSectionTitle partHref={lightboxApiHref.content} part="Content" prop="pullToClose" sectionId="pull" />
        }
      >
        <p>
          Content enables pull-to-close by default (<code className="text-xs">pullToClose</code>). A drag (touch) or
          two-finger swipe (trackpad) across the slides — vertical in a horizontal gallery — scales the surface and sets{' '}
          <code className="text-xs">data-pulling</code> / <code className="text-xs">data-pull-dismissing</code> plus{' '}
          <code className="text-xs">--lightbox-pull-progress</code> (0→1).
        </p>
        <p>
          Pick the axes with <code className="text-xs">pullToClose</code>: <code className="text-xs">true</code> (the
          default: across the slides track, so vertical in a horizontal gallery and sideways in a vertical feed),{' '}
          <code className="text-xs">&quot;vertical&quot;</code> or{' '}
          <code className="text-xs">&quot;horizontal&quot;</code> to pin one axis,{' '}
          <code className="text-xs">&quot;both&quot;</code> (whichever axis the drag commits to), or{' '}
          <code className="text-xs">false</code>. Every axis closes in both directions. Across the Slides track a pull
          starts from any slide. Along the track it starts only as an overscroll past the first or last slide, never on{' '}
          <code className="text-xs">loop</code>, so swiping between slides never closes the viewer. On a trackpad that
          takes a new swipe started at the edge: one that scrolled the gallery there keeps scrolling.
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Hit target is Stage-wide (or Content when Stage is omitted) — letterbox and empty Stage area can start a
            pull, matching trackpad wheel. Interactive controls (buttons, links, inputs,{' '}
            <code className="text-xs">[data-ramka-no-pull]</code>) keep their press. Side panels outside Stage do not
            start a pull.
          </li>
          <li>
            Disabled while zoomed above 1×, and while Slides is scrolling until{' '}
            <code className="text-xs">scrollend</code> (so a gallery swipe that turns vertical cannot pull mid-gesture).
          </li>
          <li>
            Backdrop is optional — when used, nest it inside <DocsLink href={lightboxApiHref.portal}>Portal</DocsLink>{' '}
            beside Content. Pull still works if you omit Backdrop.
          </li>
        </ul>
        <p>
          Open/close fades live on <code className="text-xs">.lightbox-demo-backdrop</code> /{' '}
          <code className="text-xs">.lightbox-demo-content</code> (
          <code className="text-xs">app/lightbox-demo/open-close.css</code>). Pull then modulates the open scrim (media
          stays opaque) via <code className="text-xs">pull-progress.css</code>.
        </p>
        <p>
          When a pull is released short of the threshold, the surface springs back and the library publishes{' '}
          <code className="text-xs">--lightbox-pull-snap-duration</code> /{' '}
          <code className="text-xs">--lightbox-pull-snap-easing</code> for the duration of that spring. Reference them
          in your <code className="text-xs">transition</code> (with your open/close values as the fallbacks, as below)
          and anything keyed to <code className="text-xs">--lightbox-pull-progress</code> — backdrop opacity, chrome,
          blur — eases back on the exact same curve and duration as the item, automatically.
        </p>
        <CodeBlock
          code={lightboxExcerpts['open-close-css'].code}
          title={lightboxExcerpts['open-close-css'].title}
          lang="css"
        />
        <CodeBlock
          code={lightboxExcerpts['pull-progress-css'].code}
          title={lightboxExcerpts['pull-progress-css'].title}
          lang="css"
        />
      </DocsSection>

      <DocsSection
        id="empty-click"
        title={
          <PropSectionTitle
            partHref={lightboxApiHref.content}
            part="Content"
            prop="closeOnEmptyClick"
            sectionId="empty-click"
          />
        }
      >
        <p>
          A click on Content itself always closes, like a native <code className="text-xs">&lt;dialog&gt;</code>{' '}
          backdrop. But when Slides fills the viewport (the Default preset, and any full-bleed layout) the slides cover
          Content and <DocsLink href={lightboxApiHref.backdrop}>Backdrop</DocsLink>, so a click beside the image never
          reaches either. <code className="text-xs">closeOnEmptyClick</code> (off by default) also closes on a primary
          click or tap in empty viewer space: the slide, Stage, and the letterbox around the media.
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Media keeps its click (the <DocsLink href={lightboxApiHref.media}>Media</DocsLink> box, or a bare{' '}
            <code className="text-xs">img</code> / <code className="text-xs">video</code> /{' '}
            <code className="text-xs">canvas</code>), as do buttons, links, inputs, anything focusable, Caption,
            Counter, thumbnails, and <code className="text-xs">[data-ramka-no-pull]</code> (mark custom chrome such as
            toolbar backgrounds with it). That holds even for <code className="text-xs">pointer-events: none</code>{' '}
            controls such as a disabled button the click passed through. The check is by painted box, so chrome clipped
            out of view, chrome at <code className="text-xs">opacity: 0</code>, or a{' '}
            <code className="text-xs">pointer-events: none</code> overlay drawn at the click point also keeps the viewer
            open. With Stage, side panels outside Stage never close.
          </li>
          <li>
            Never closes when a gesture owned the press: a swipe or fling between slides, a pull, a pan, a pinch, a
            pointer that moved more than 10px, or while zoomed (<code className="text-xs">data-zoomed</code>). The press
            must also start on empty space, so a drag from the image to the letterbox doesn&apos;t count.
          </li>
          <li>
            Content&apos;s <code className="text-xs">onClick</code> runs first, so calling{' '}
            <code className="text-xs">event.preventDefault()</code> there cancels the close for that click.
          </li>
          <li>
            Closes on the first click, without waiting for a possible second one. With it on, double-tap zoom only works
            on the media itself; with it off, a double-tap anywhere inside Zoom (letterbox included) zooms.
          </li>
        </ul>
        <DocsDemo
          code={lightboxExcerpts['close-on-empty-click'].code}
          title={lightboxExcerpts['close-on-empty-click'].title}
        >
          <CloseOnEmptyClickDemo />
        </DocsDemo>
      </DocsSection>

      <DocsSection
        id="orientation"
        title={
          <PropSectionTitle partHref={lightboxApiHref.root} part="Root" prop="orientation" sectionId="orientation" />
        }
      >
        <p>
          <code className="text-xs">orientation=&quot;vertical&quot;</code> on Root turns Slides into a column you swipe
          up and down, for Reels-style feeds. Slides, VirtualSlides, the thumbnail strip&apos;s scroll link, and the
          server-rendered first paint all follow it, and reading direction no longer applies to the track. Size each
          slide along the column (for example <code className="text-xs">flex: 0 0 100%</code> with{' '}
          <code className="text-xs">height: 100%</code>). Content publishes{' '}
          <code className="text-xs">data-orientation</code> so chrome can sit along the track.
        </p>
        <p>
          The default <code className="text-xs">pullToClose</code> follows the track, so a vertical feed closes with a
          sideways pull from any slide. Pass <code className="text-xs">&quot;both&quot;</code> to also close with a
          vertical pull past the first or last slide, as the{' '}
          <DocsLink href="/examples/lightbox/endless-reels">Endless reels example</DocsLink> does.
        </p>
      </DocsSection>

      <DocsSection id="zoom" title="Zoom">
        <p>
          Wrap media in <DocsLink href={lightboxApiHref.zoom}>Zoom</DocsLink> (inside Item, typically inside Slide).
          Prefer <DocsLink href={lightboxApiHref.media}>Media</DocsLink> inside Zoom so pan / maxZoom use the sized
          content box. Supports pinch, pan, double-tap, ctrl/meta+wheel (or{' '}
          <code className="text-xs">scrollToZoom</code>), and keyboard pan when focused.
        </p>
        <p>
          Zoomed media can cover the full Content surface only if Slide → Item → Zoom → Media fill that box — see{' '}
          <DocsLink href={`${lightboxDocsPages.composition.href}#media-layout`}>Composition → Media layout</DocsLink>.
        </p>
        <p>
          <DocsLink href={lightboxApiHref.zoomIn}>ZoomIn</DocsLink> /{' '}
          <DocsLink href={lightboxApiHref.zoomOut}>ZoomOut</DocsLink> can sit in toolbar chrome outside Zoom — they
          target the <em>active</em> slide via Root’s active-zoom bridge. Content reflects{' '}
          <code className="text-xs">data-zooming</code> / <code className="text-xs">data-zoomed</code> for styling.
        </p>
        <CodeBlock code={lightboxExcerpts['zoom-bridge'].code} title={lightboxExcerpts['zoom-bridge'].title} />
      </DocsSection>

      <DocsSection id="keyboard" title="Keyboard & focus">
        <p>
          <DocsLink href={lightboxApiHref.content}>Content</DocsLink> is the keyboard authority while open:
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <Kbd>Esc</Kbd> — close
          </li>
          <li>
            <KbdGroup>
              <KbdIcon label="Left arrow">
                <ArrowLeft />
              </KbdIcon>
              <KbdIcon label="Right arrow">
                <ArrowRight />
              </KbdIcon>
              <KbdIcon label="Up arrow">
                <ArrowUp />
              </KbdIcon>
              <KbdIcon label="Down arrow">
                <ArrowDown />
              </KbdIcon>
            </KbdGroup>{' '}
            — pan when zoomed, otherwise previous/next
          </li>
          <li>
            <Kbd>Page Up</Kbd> / <Kbd>Page Down</Kbd> — previous/next; <Kbd>Home</Kbd> / <Kbd>End</Kbd> — first/last
          </li>
          <li>
            <KbdIcon label="Plus">
              <Plus />
            </KbdIcon>{' '}
            /{' '}
            <KbdIcon label="Minus">
              <Minus />
            </KbdIcon>{' '}
            / <Kbd>0</Kbd> — zoom in / out / reset (active Zoom)
          </li>
        </ul>
        <p>
          Image zoom uses unmodified keys only:{' '}
          <KbdGroup>
            <KbdIcon label="Command">
              <Command />
            </KbdIcon>
            <KbdIcon label="Plus">
              <Plus />
            </KbdIcon>
          </KbdGroup>{' '}
          /{' '}
          <KbdGroup>
            <Kbd>Ctrl</Kbd>
            <KbdIcon label="Plus">
              <Plus />
            </KbdIcon>
          </KbdGroup>{' '}
          and the other modified combos are left to the browser, so page zoom (WCAG 1.4.4 text resize) keeps working
          while the dialog is open.
        </p>
        <p>
          Focus is trapped in the dialog; closing restores focus to the opening Trigger, or wherever Root{' '}
          <code className="text-xs">finalFocus</code> sends it. Native page pinch-zoom is blocked while Content is
          mounted so it does not fight <code className="text-xs">Lightbox.Zoom</code>.
        </p>
      </DocsSection>

      <DocsSection id="matrix" title="Interaction matrix">
        <div className="overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-neutral-50 text-neutral-500 dark:bg-neutral-900 dark:text-neutral-400">
              <tr>
                <th className="px-3 py-2 font-medium">State</th>
                <th className="px-3 py-2 font-medium">Pull</th>
                <th className="px-3 py-2 font-medium">Zoom chrome / buttons</th>
                <th className="px-3 py-2 font-medium">Prev / Next</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              <tr>
                <td className="px-3 py-2 text-neutral-700 dark:text-neutral-300">Idle, zoom = 1</td>
                <td className="px-3 py-2">Allowed</td>
                <td className="px-3 py-2">Allowed</td>
                <td className="px-3 py-2">Allowed</td>
              </tr>
              <tr>
                <td className="px-3 py-2 text-neutral-700 dark:text-neutral-300">Zoomed &gt; 1</td>
                <td className="px-3 py-2">Blocked</td>
                <td className="px-3 py-2">Allowed</td>
                <td className="px-3 py-2">Arrows pan; buttons still navigate</td>
              </tr>
              <tr>
                <td className="px-3 py-2 text-neutral-700 dark:text-neutral-300">Slides flinging</td>
                <td className="px-3 py-2">Blocked</td>
                <td className="px-3 py-2">Blocked</td>
                <td className="px-3 py-2">Blocked until settle</td>
              </tr>
              <tr>
                <td className="px-3 py-2 text-neutral-700 dark:text-neutral-300">Pulling</td>
                <td className="px-3 py-2">Active</td>
                <td className="px-3 py-2">Should idle</td>
                <td className="px-3 py-2">Should idle</td>
              </tr>
            </tbody>
          </table>
        </div>
      </DocsSection>

      <DocsPager prev={lightboxDocsPages.largeGalleries} next={lightboxDocsPages.zoom} />
    </DocsShell>
  );
}
