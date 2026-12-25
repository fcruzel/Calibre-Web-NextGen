import { test, expect } from './fixtures';
import AxeBuilder from '@axe-core/playwright';

// The Help menu shows the documentation, and the host's own support link when an
// administrator configured one. It never links to the upstream project.
test('reader help shows the host support link only when one is configured', async ({ secondaryUser }, info) => {
  const page = secondaryUser.page;
  await page.setViewportSize(info.project.name === 'mobile' ? { width: 375, height: 667 } : { width: 1280, height: 800 });
  let support: { url: string | null; label: string | null } | undefined;
  // Exercise the real menu without changing server-wide settings in parallel
  // CI. Authentication and the non-admin account remain real; only the policy
  // projection is varied.
  await page.route('**/api/v1/auth/me', async route => {
    const response = await route.fetch();
    const payload = await response.json();
    expect(payload.role.admin).toBe(false);
    delete payload.support;
    if (support) payload.support = support;
    await route.fulfill({ response, json: payload });
  });
  for (const mode of ['host', 'none'] as const) {
    support = {
      url: mode === 'host' ? 'https://example.invalid/library-help' : null,
      label: mode === 'host' ? 'Ask our library' : null,
    };
    await page.goto('/app');
    await expect(page.getByRole('button', { name: `Account: ${secondaryUser.username}`, exact: true })).toBeVisible();
    const trigger = page.getByRole('button', { name: 'Help', exact: true });
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('link', { name: 'Documentation', exact: true })).toBeVisible();
    for (const name of ['Report Issue on GitHub', 'Report Issue on Discord', 'Ask in Discord', 'Support on Ko-fi →', "What's new"]) {
      await expect(page.getByRole('link', { name, exact: true })).toHaveCount(0);
    }
    const localLink = page.getByRole('link', { name: 'Ask our library', exact: true });
    if (mode === 'host') {
      await expect(localLink).toHaveAttribute('href', support.url!);
      await expect(localLink).toHaveAttribute('rel', 'noopener noreferrer');
    } else await expect(localLink).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const theme of ['light', 'dark']) {
      await page.evaluate(value => document.documentElement.setAttribute('data-theme', value), theme);
      await expect.poll(() => page.evaluate(() => document.getAnimations().filter(a =>
        Number.isFinite(a.effect?.getComputedTiming().endTime) && (a.pending || a.playState === 'running')).length)).toBe(0);
      const axe = await new AxeBuilder({ page }).include('header').analyze();
      expect(axe.violations.filter(v => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    }
    await page.keyboard.press('Escape');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toBeFocused();
  }
});
