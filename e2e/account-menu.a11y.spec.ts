// e2e/account-menu.a11y.spec.ts
// Account menu: WCAG 2.2 AA (axe) in light/dark and LTR/RTL, keyboard contract, Sign out reachable on a short window.
// Needs a STAGING owner account: E2E_TEST_EMAIL, E2E_TEST_PASSWORD (never production).
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const EMAIL = process.env.E2E_TEST_EMAIL;
const PASSWORD = process.env.E2E_TEST_PASSWORD;

test.skip(!EMAIL || !PASSWORD, 'E2E_TEST_EMAIL / E2E_TEST_PASSWORD not set — skipping.');

async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(EMAIL!);
  await page.getByLabel('Password').fill(PASSWORD!);
  await page.getByRole('button', { name: 'Sign In' }).click();
  await page.waitForURL(/\/dashboard/);
}

for (const scheme of ['light', 'dark'] as const) {
  for (const dir of ['ltr', 'rtl'] as const) {
    test(`account menu has no WCAG 2.2 AA violations (${scheme}, ${dir})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await login(page);
      await page.evaluate((d) => document.documentElement.setAttribute('dir', d), dir);
      await page.getByTestId('account-menu-trigger').first().click();
      await expect(page.getByTestId('account-menu-panel')).toBeVisible();
      const results = await new AxeBuilder({ page })
        .include('[data-testid="account-menu-panel"]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
        .analyze();
      expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
    });
  }
}

test('keyboard: Enter opens on the first item, arrows move, Escape returns focus', async ({ page }) => {
  await login(page);
  const trigger = page.getByTestId('account-menu-trigger').first();
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('link', { name: 'My account' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('link', { name: 'Settings' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('account-menu-panel')).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('Sign out stays in view on a short window', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
  await login(page);
  await page.getByTestId('account-menu-trigger').first().click();
  await expect(page.getByRole('button', { name: /sign out/i })).toBeInViewport();
});
