import { expect, test } from '@playwright/test';
import { skipOpening } from './pretendMatch.ts';

// A 390 px phone with its text at 150% lays out like a 260 px one.
test.use({ viewport: { width: 260, height: 507 } });

test('with big text, the page and the login box still fit the screen', async ({ page }) => {
  await skipOpening(page);
  await page.goto('/');
  await expect(page.locator('.ball').first()).toBeVisible();
  const logIn = page.getByRole('banner').getByRole('button', { name: 'Log in' });
  await expect(logIn).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(260);

  await logIn.click();
  await page.getByRole('button', { name: 'Create an account' }).click();
  const dialog = page.getByRole('dialog');
  // The box may scroll down, but never sideways.
  for (const name of ['Show password', 'Not now']) {
    const button = dialog.getByRole('button', { name });
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport({ ratio: 1 });
  }
  expect(await dialog.evaluate((box) => box.scrollWidth <= box.clientWidth)).toBe(true);
});
