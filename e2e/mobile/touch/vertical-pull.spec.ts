import { expect, test } from '../../support/test';
import { centreOf, morphSettled, openLightbox, touchDrag } from '../../support/lightbox';

/**
 * Pull to dismiss on a vertical track (the Endless reels example, `pullToClose="both"`).
 *
 * The case jsdom cannot reach: a vertical drag on a vertical track is a native
 * pan the browser wants for itself. The pull has to leave it alone between
 * slides, and claim it — cancelling the pan — only as overscroll past the
 * first slide. Only a real touch stream shows which one won.
 */
const REELS = '/examples/lightbox/endless-reels';

test.describe('pull to dismiss on a vertical track', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(REELS);
    await openLightbox(page);
  });

  const activeItem = (page: import('@playwright/test').Page) => page.locator('[data-ramka-item][data-active]');

  const goToSecondReel = async (page: import('@playwright/test').Page) => {
    await page.keyboard.press('ArrowDown');
    const slides = page.locator('[data-ramka-slides]');
    await expect(slides).toHaveAttribute('data-active-index', '1');
    await expect.poll(() => slides.evaluate((el) => Math.abs(el.scrollTop - el.clientHeight))).toBeLessThanOrEqual(1);
  };

  test('swiping up moves to the next reel instead of pulling', async ({ page }) => {
    const centre = await centreOf(activeItem(page));
    await touchDrag(page, centre, { x: 0, y: -Math.round(centre.y * 0.9) });

    await expect(page.locator('[data-ramka-slides]')).toHaveAttribute('data-active-index', '1');
    const content = page.locator('[data-ramka-content]');
    await expect(content).toHaveAttribute('data-open', '');
    await expect(content).not.toHaveAttribute('data-pull-dismissing');
  });

  test('swiping down from a later reel goes back instead of pulling', async ({ page }) => {
    await goToSecondReel(page);
    const slides = page.locator('[data-ramka-slides]');

    const centre = await centreOf(activeItem(page));
    await touchDrag(page, centre, { x: 0, y: Math.round(centre.y * 0.9) });

    await expect(slides).toHaveAttribute('data-active-index', '0');
    await expect(page.locator('[data-ramka-content]')).not.toHaveAttribute('data-pull-dismissing');
  });

  test('pulling down past the first reel dismisses', async ({ page }) => {
    const centre = await centreOf(activeItem(page));
    await touchDrag(page, centre, { x: 0, y: 320 });

    await page.locator('[data-ramka-content]').waitFor({ state: 'detached' });
    await morphSettled(page);
  });

  test('a fast diagonal swipe between reels moves on instead of pulling sideways', async ({ page }) => {
    await goToSecondReel(page);

    const centre = await centreOf(activeItem(page));
    await touchDrag(page, centre, { x: 70, y: -Math.round(centre.y * 0.9) }, 6);

    await expect(page.locator('[data-ramka-slides]')).toHaveAttribute('data-active-index', '2');
    const content = page.locator('[data-ramka-content]');
    await expect(content).not.toHaveAttribute('data-pulling');
    await expect(content).not.toHaveAttribute('data-pull-dismissing');
  });

  test('a sideways pull dismisses from any reel', async ({ page }) => {
    await goToSecondReel(page);

    const centre = await centreOf(activeItem(page));
    await touchDrag(page, { x: Math.round(centre.x * 0.4), y: centre.y }, { x: 260, y: 0 });

    await page.locator('[data-ramka-content]').waitFor({ state: 'detached' });
    await morphSettled(page);
  });
});
