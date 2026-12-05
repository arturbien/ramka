import { expect, test } from './support/test';
import { openLightbox } from './support/lightbox';

/**
 * Vertical orientation, on the Endless reels example (`orientation="vertical"`).
 *
 * The unit suite mocks `scrollTop` and slide offsets, so it proves the track
 * layer reads and writes the block axis consistently — only a browser proves
 * the column actually lays out, snaps, and scrolls on that axis, with the
 * inline axis left untouched.
 */

const REELS = '/examples/lightbox/endless-reels';
const slides = '[data-ramka-slides]';

async function scrollOffsets(page: import('@playwright/test').Page) {
  return page.evaluate((selector) => {
    const viewport = document.querySelector(selector)!;
    return { top: viewport.scrollTop, left: viewport.scrollLeft, height: viewport.clientHeight };
  }, slides);
}

test.describe('vertical orientation', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(REELS);
    await openLightbox(page);
  });

  test('lays the track out as a snapping column', async ({ page }) => {
    const viewport = page.locator(slides);
    await expect(viewport).toHaveAttribute('data-orientation', 'vertical');
    await expect(page.locator('[data-ramka-content]')).toHaveAttribute('data-orientation', 'vertical');
    const style = await page.evaluate((selector) => {
      const cs = getComputedStyle(document.querySelector(selector)!);
      return { flexDirection: cs.flexDirection, snap: cs.scrollSnapType, overflowX: cs.overflowX };
    }, slides);
    expect(style.flexDirection).toBe('column');
    expect(style.snap).toContain('y');
    expect(style.overflowX).toBe('hidden');
  });

  test('steps down the column with ArrowDown and PageDown', async ({ page }) => {
    const viewport = page.locator(slides);
    expect((await scrollOffsets(page)).top).toBe(0);

    await page.keyboard.press('ArrowDown');
    await expect(viewport).toHaveAttribute('data-active-index', '1');
    await expect(viewport).toHaveAttribute('data-direction', 'forward');
    const atOne = await scrollOffsets(page);
    // Full-height slides: one step is one viewport height, on the block axis only.
    expect(atOne.top).toBeCloseTo(atOne.height, -1);
    expect(atOne.left).toBe(0);

    await page.keyboard.press('PageDown');
    await expect(viewport).toHaveAttribute('data-active-index', '2');
    expect((await scrollOffsets(page)).top).toBeCloseTo(atOne.top * 2, -1);

    await page.keyboard.press('ArrowUp');
    await expect(viewport).toHaveAttribute('data-active-index', '1');
    await expect(viewport).toHaveAttribute('data-direction', 'backward');
  });

  test('returns exactly to the top edge at index 0', async ({ page }) => {
    // Virtualized and endless: End lands on the last loaded reel, which is
    // never one of the first few, and the next page loads behind it.
    await page.keyboard.press('End');
    await expect(page.locator(slides)).not.toHaveAttribute('data-active-index', /^[0-3]$/);
    expect((await scrollOffsets(page)).top).toBeGreaterThan(0);

    await page.keyboard.press('Home');
    await expect(page.locator(slides)).toHaveAttribute('data-active-index', '0');
    expect((await scrollOffsets(page)).top).toBe(0);
  });

  test('keeps the active slide centred in the viewport', async ({ page }) => {
    const offsetFromMidline = () =>
      page.evaluate((selector) => {
        const viewport = document.querySelector(selector)!;
        const active = document.querySelector('[data-ramka-item][data-active]');
        if (!active) return null;
        const v = viewport.getBoundingClientRect();
        const a = active.getBoundingClientRect();
        return Math.abs(a.top + a.height / 2 - (v.top + v.height / 2));
      }, slides);

    for (let index = 1; index <= 3; index++) {
      await page.keyboard.press('ArrowDown');
      await expect(page.locator(slides)).toHaveAttribute('data-active-index', String(index));
      const offset = await offsetFromMidline();
      expect(offset).not.toBeNull();
      expect(offset!).toBeLessThan(2);
    }
  });
});
