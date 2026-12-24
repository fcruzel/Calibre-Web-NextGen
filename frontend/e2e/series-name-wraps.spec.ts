import { test, expect } from '@playwright/test';

/*
 * The series shares one line with the author under the title
 * ("Lewis Carroll · Las aventur… #1"). This replaces #2147, which let a long
 * name wrap to a second line: the name now stays on one line and is ellipsised,
 * while #2051 keeps the position beside it (series-index-survives-truncation).
 *
 * A short and a long name give a line of the same height: one line, never two.
 *
 * Seed-independent: the first two books of the catalog response are rewritten
 * to carry a short and a two-line series name at position 4.
 */

const SHORT_SERIES = 'Dune';
const WRAPPING_SERIES = 'Chronicles of the Seventh Kingdom';

// The page can still be asking for books when the test ends. Without this the
// rewrite below fails on a request that was cut off, and the test with it.
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

test('a long series name stays on the author line and is ellipsised', async ({ page }) => {
  const targets: Record<number, string> = {};
  await page.route(/\/api\/v1\/books(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const items: Array<{ id: number; series?: string; series_index?: number; series_id?: number }> = body.items ?? [];
    // Fix the two books on the first response; rewrite them on every later one.
    if (Object.keys(targets).length === 0) {
      if (items[0]) targets[items[0].id] = SHORT_SERIES;
      if (items[1]) targets[items[1].id] = WRAPPING_SERIES;
    }
    for (const item of items) {
      if (targets[item.id]) {
        item.series = targets[item.id];
        item.series_index = 4;
        // A series id makes the card render the series as a link to the series
        // page, which is what a real library shows. The link variant carries
        // its own min-height, so the one-line height has to hold there.
        item.series_id = 999_000 + item.id;
      }
    }
    await route.fulfill({ response, json: body });
  });

  await page.goto('/app/');
  const shortLine = page.getByTestId('book-card-series').filter({ hasText: SHORT_SERIES }).first();
  const wrapLine = page.getByTestId('book-card-series').filter({ hasText: WRAPPING_SERIES }).first();
  await expect(shortLine).toBeVisible();
  await expect(wrapLine).toBeVisible();

  const m = await wrapLine.evaluate((el) => {
    const nameEl = (Array.from(el.querySelectorAll('span')) as HTMLElement[])
      .find((s) => (s.textContent ?? '').includes('Seventh'))!;
    const lineHeight = parseFloat(getComputedStyle(nameEl).lineHeight);
    return {
      visibleLines: Math.round(nameEl.clientHeight / lineHeight),
      ellipsised: nameEl.scrollWidth > nameEl.clientWidth,
      cardWidth: el.getBoundingClientRect().width,
    };
  });

  expect(m.visibleLines, `the name shows on one line: ${JSON.stringify(m)}`).toBe(1);
  expect(m.ellipsised, `a name too long for the line is ellipsised: ${JSON.stringify(m)}`).toBe(true);

  // The series sits on the author's line, which has the same height either way.
  const meta = wrapLine.locator('xpath=..');
  await expect(meta).toHaveAttribute('data-testid', 'book-card-meta');
  const [shortBox, wrapBox] = await Promise.all([shortLine.boundingBox(), wrapLine.boundingBox()]);
  expect(shortBox && wrapBox).toBeTruthy();
  expect(Math.abs(shortBox!.height - wrapBox!.height)).toBeLessThan(1);
});
