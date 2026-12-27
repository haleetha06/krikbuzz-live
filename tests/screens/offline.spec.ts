import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { skipOpening } from './pretendMatch.ts';

/** Opens the app and waits until the browser has kept everything it needs to open offline. */
async function openOnce(page: Page) {
  await skipOpening(page);
  await page.goto('/');
  await expect(page.locator('.ball').first()).toBeVisible();
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
}

test('with no network, the app opens on the last scorecard and says it is old', async ({ page, context }) => {
  // Text that is still fading in would fail the contrast check.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openOnce(page);
  await context.setOffline(true);
  await page.reload();

  const notice = page.getByText(/Offline Score at .*\d/);
  await expect(notice).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.ball').first()).toBeVisible();

  // The score on screen is the one of the saved ball whose time is shown.
  const saved = await page.evaluate(() => {
    const { balls } = JSON.parse(localStorage.getItem('krikbuzz.scorecard')!);
    return balls.at(-1).score as { runs: number; wickets: number };
  });
  await expect(page.locator('.total')).toHaveText(`${saved.runs}/${saved.wickets}`);

  // Every tab opens, and passes the accessibility check.
  for (const name of ['Predict', 'Leaders', 'Chat', 'Ask', 'Live']) {
    await page.getByRole('tab', { name }).click();
    await expect(page.getByText(/^Loading/)).toHaveCount(0);
    await expect(notice).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map(({ id, nodes }) => [name, id, nodes[0].html])).toEqual([]);
  }

  // The live match comes back without the fan doing anything.
  await context.setOffline(false);
  await expect(notice).toBeHidden({ timeout: 15_000 });
  await expect(page.locator('.ball').first()).toBeVisible();
});

test('the browser keeps the app but no API answers', async ({ page }) => {
  await openOnce(page);
  await page.reload();
  await expect(page.locator('.ball').first()).toBeVisible();
  const kept = await page.evaluate(async () => {
    const caching = await Promise.all((await caches.keys()).map((name) => caches.open(name)));
    const requests = await Promise.all(caching.map((cache) => cache.keys()));
    return requests.flat().map(({ url }) => new URL(url).pathname);
  });
  expect(kept.length).toBeGreaterThan(0);
  expect(kept.filter((path) => !path.startsWith('/assets/'))).toEqual([]);
});

test('a fan who is online gets the newest page, not the kept one', async ({ page, context }) => {
  await openOnce(page);
  // Stands in for a new deploy: the server's page now has another title.
  await context.route(
    (url) => url.pathname === '/',
    async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace('<title>', '<title>New ');
      await route.fulfill({ response, body });
    },
  );
  await page.reload();
  await expect(page).toHaveTitle('New Krikbuzz Live');
});
