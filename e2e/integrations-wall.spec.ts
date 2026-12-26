import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function openSection(page: Page, theme: 'light' | 'dark', width: number) {
  await page.addInitScript((t) => window.localStorage.setItem('vireek-theme', t), theme);
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/');
  const section = page.getByTestId('integrations-marquee');
  await section.scrollIntoViewIfNeeded();
  return section;
}

for (const theme of ['light', 'dark'] as const) {
  for (const width of [375, 1280]) {
    test(`logo wall axe ${theme} @${width}px`, async ({ page }) => {
      await openSection(page, theme, width);
      const results = await new AxeBuilder({ page })
        .include('[data-testid="integrations-marquee"]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(results.violations).toEqual([]);
    });
  }
}

test('logos rotate, and pause stops them', async ({ page }) => {
  const section = await openSection(page, 'light', 1280);
  const wall = section.getByTestId('logo-wall');
  const first = await wall.innerText();
  await expect.poll(() => wall.innerText(), { timeout: 8000 }).not.toBe(first);
  await section.getByRole('button', { name: /pause logo motion/i }).click();
  await expect(wall).toHaveAttribute('data-running', 'false');
});
