import { describe, expect, it } from 'vitest';

import { readTrackScroll, trackClientSize, trackFlow, trackScrollMax, writeTrackScroll } from './lightbox-direction';

function scroller(): HTMLElement {
  const el = document.createElement('div');
  Object.defineProperties(el, {
    clientWidth: { value: 300 },
    clientHeight: { value: 200 },
    scrollWidth: { value: 900 },
    scrollHeight: { value: 1000 },
    scrollLeft: { value: 0, writable: true },
    scrollTop: { value: 0, writable: true },
  });
  return el;
}

describe('trackFlow', () => {
  it('follows the reading direction on a horizontal track', () => {
    expect(trackFlow('horizontal', 'ltr')).toBe('ltr');
    expect(trackFlow('horizontal', 'rtl')).toBe('rtl');
  });

  it('runs top to bottom on a vertical track whatever the reading direction', () => {
    expect(trackFlow('vertical', 'ltr')).toBe('ttb');
    expect(trackFlow('vertical', 'rtl')).toBe('ttb');
  });
});

describe('track scroll', () => {
  it('reads and writes scrollTop on a vertical track', () => {
    const el = scroller();
    writeTrackScroll(el, 'ttb', 400);
    expect(el.scrollTop).toBe(400);
    expect(el.scrollLeft).toBe(0);
    expect(readTrackScroll(el, 'ttb')).toBe(400);
  });

  it('mirrors scrollLeft under RTL', () => {
    const el = scroller();
    writeTrackScroll(el, 'rtl', 250);
    expect(el.scrollLeft).toBe(-250);
    expect(readTrackScroll(el, 'rtl')).toBe(250);
    expect(Object.is(readTrackScroll(scroller(), 'rtl'), -0)).toBe(false);
  });

  it('measures the extent and client size along the track', () => {
    const el = scroller();
    expect(trackScrollMax(el, 'ltr')).toBe(600);
    expect(trackScrollMax(el, 'ttb')).toBe(800);
    expect(trackClientSize(el, 'rtl')).toBe(300);
    expect(trackClientSize(el, 'ttb')).toBe(200);
  });
});
