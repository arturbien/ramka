import { act, cleanup, render as rtlRender } from '@testing-library/react';
import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { useHistorySwipeGuard } from './use-history-swipe-guard';

function Guard({ mounted, slides }: { mounted: boolean; slides?: HTMLElement }) {
  const contentRef = React.useRef<HTMLDivElement | null>(null);
  const attach = React.useCallback(
    (node: HTMLDivElement | null) => {
      contentRef.current = node;
      if (node && slides) node.append(slides);
    },
    [slides],
  );
  useHistorySwipeGuard(mounted, contentRef);
  return <div ref={attach} />;
}

interface ScrollerOptions {
  scrollLeft: number;
  max: number;
  overflowX?: string;
  direction?: string;
  overscrollBehaviorX?: string;
}

function scroller(options: ScrollerOptions) {
  const el = document.createElement('div');
  el.style.overflowX = options.overflowX ?? 'auto';
  if (options.direction) el.style.direction = options.direction;
  if (options.overscrollBehaviorX) el.style.overscrollBehaviorX = options.overscrollBehaviorX;
  Object.defineProperty(el, 'clientWidth', { value: 100 });
  Object.defineProperty(el, 'scrollWidth', { value: 100 + options.max });
  Object.defineProperty(el, 'scrollLeft', { configurable: true, value: options.scrollLeft });
  document.body.append(el);
  return el;
}

function setScroll(el: HTMLElement, scrollLeft: number) {
  Object.defineProperty(el, 'scrollLeft', { configurable: true, value: scrollLeft });
  el.dispatchEvent(new Event('scroll'));
}

function slidesAt(scrollLeft: number, orientation = 'horizontal') {
  const el = scroller({ scrollLeft, max: 300, overscrollBehaviorX: 'contain' });
  el.setAttribute('data-ramka-slides', '');
  el.setAttribute('data-orientation', orientation);
  return el;
}

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

async function render(ui: React.ReactElement) {
  const result = rtlRender(ui);
  await act(async () => {
    await frame();
    await frame();
  });
  return result;
}

function wheel(target: EventTarget, deltaX: number, deltaY = 0, init: WheelEventInit = {}): boolean {
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX, deltaY, ...init });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

beforeEach(() => {
  Object.assign(window, { GestureEvent: class {} });
});

afterEach(() => {
  delete (window as { GestureEvent?: unknown }).GestureEvent;
  cleanup();
  document.body.replaceChildren();
});

describe('useHistorySwipeGuard', () => {
  it('cancels horizontal wheel that nothing can scroll', async () => {
    await render(<Guard mounted />);
    expect(wheel(document.body, -20)).toBe(true);
    expect(wheel(document.body, 20)).toBe(true);
  });

  it('lets a scroller consume wheel it can scroll, and cancels at its edges', async () => {
    await render(<Guard mounted />);
    const start = scroller({ scrollLeft: 0, max: 300 });
    expect(wheel(start, 20)).toBe(false);
    expect(wheel(start, -20)).toBe(true);
    const end = scroller({ scrollLeft: 300, max: 300 });
    expect(wheel(end, -20)).toBe(false);
    expect(wheel(end, 20)).toBe(true);
  });

  it('reads RTL scroll positions', async () => {
    await render(<Guard mounted />);
    const el = scroller({ scrollLeft: 0, max: 300, direction: 'rtl' });
    expect(wheel(el, 20)).toBe(true);
    expect(wheel(el, -20)).toBe(false);
  });

  it('falls through to a scrollable ancestor', async () => {
    await render(<Guard mounted />);
    const outer = scroller({ scrollLeft: 50, max: 300 });
    const inner = scroller({ scrollLeft: 0, max: 300 });
    outer.append(inner);
    expect(wheel(inner, -20)).toBe(false);
  });

  it('stops at an overscroll-behavior boundary', async () => {
    await render(<Guard mounted />);
    const outer = scroller({ scrollLeft: 50, max: 300 });
    const inner = scroller({ scrollLeft: 0, max: 300, overscrollBehaviorX: 'contain' });
    outer.append(inner);
    expect(wheel(inner, -20)).toBe(true);
  });

  it('ignores clipped overflow', async () => {
    await render(<Guard mounted />);
    const el = scroller({ scrollLeft: 50, max: 300, overflowX: 'hidden' });
    expect(wheel(el, -20)).toBe(true);
  });

  it('leaves vertical-leaning, pinch and non-cancelable wheel alone', async () => {
    await render(<Guard mounted />);
    expect(wheel(document.body, 10, 10)).toBe(false);
    expect(wheel(document.body, 0, 20)).toBe(false);
    expect(wheel(document.body, 20, 0, { ctrlKey: true })).toBe(false);
    expect(wheel(document.body, 20, 0, { cancelable: false })).toBe(false);
  });

  it('does nothing outside WebKit', async () => {
    delete (window as { GestureEvent?: unknown }).GestureEvent;
    await render(<Guard mounted />);
    expect(wheel(document.body, -20)).toBe(false);
  });

  it('only guards while mounted', async () => {
    const { rerender } = await render(<Guard mounted={false} />);
    expect(wheel(document.body, -20)).toBe(false);
    rerender(<Guard mounted />);
    await act(async () => {
      await frame();
      await frame();
    });
    expect(wheel(document.body, -20)).toBe(true);
    rerender(<Guard mounted={false} />);
    expect(wheel(document.body, -20)).toBe(false);
  });

  it('detaches while Slides can scroll left, and reattaches at the left edge', async () => {
    const slides = slidesAt(200);
    await render(<Guard mounted slides={slides} />);
    expect(wheel(document.body, -20)).toBe(false);
    setScroll(slides, 0);
    expect(wheel(slides, -20)).toBe(true);
    expect(wheel(slides, 20)).toBe(false);
    setScroll(slides, 100);
    expect(wheel(document.body, -20)).toBe(false);
  });

  it('does not attach at open before Slides jump to the opened item', async () => {
    const slides = slidesAt(0);
    rtlRender(<Guard mounted slides={slides} />);
    expect(wheel(slides, -20)).toBe(false);
    Object.defineProperty(slides, 'scrollLeft', { configurable: true, value: 200 });
    await act(async () => {
      await frame();
      await frame();
    });
    expect(wheel(document.body, -20)).toBe(false);
  });

  it('guards vertical Slides', async () => {
    const slides = slidesAt(0, 'vertical');
    slides.style.overflowX = 'hidden';
    await render(<Guard mounted slides={slides} />);
    expect(wheel(slides, -20)).toBe(true);
    expect(wheel(slides, 20)).toBe(true);
    expect(wheel(slides, 2, 20)).toBe(false);
  });
});
