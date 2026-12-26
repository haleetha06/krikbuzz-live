import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function signUp(page: Page) {
  await page.getByRole('button', { name: 'Log in' }).first().click();
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Your name').fill('Test fan');
  await page.getByLabel('Email').fill(`${crypto.randomUUID()}@example.com`);
  await page.getByLabel('Password').fill('a-test-password');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.ball').first()).toBeVisible();
});

test('the whole scoreboard and the newest ball fit on a small phone', async ({ page }) => {
  await expect(page.getByText('Live simulation')).toBeInViewport({ ratio: 1 });
  for (const part of ['.team', '.total', '.players', '.bowler', '.latest', '.boundary-board', '.tabs']) {
    await expect(page.locator(part)).toBeInViewport({ ratio: 1 });
  }
  await expect(page.locator('.ball').first()).toBeInViewport({ ratio: 1 });
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(sideways).toBe(0);
});

test('the screen fills a big window, and keeps two columns in half of it', async ({ page }) => {
  for (const width of [1920, 905]) {
    await page.setViewportSize({ width, height: 950 });
    const feed = (await page.locator('.feed-column').boundingBox())!;
    const panel = (await page.locator('.panel').boundingBox())!;
    expect(feed.x).toBe(0);
    expect(panel.x).toBeGreaterThan(feed.width);
    expect(panel.x + panel.width).toBeCloseTo(width);
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(sideways).toBe(0);
  }
  // Narrower than that, it is the phone screen again.
  await page.setViewportSize({ width: 600, height: 950 });
  await expect(page.getByRole('tab', { name: 'Live' })).toBeVisible();
  await expect(page.locator('.feed-column')).toHaveCount(0);
  // A phone held sideways is short, but it still needs its tabs.
  await page.setViewportSize({ width: 740, height: 360 });
  await expect(page.getByRole('tab', { name: 'Chat' })).toBeVisible();
});

test('nothing moves when the phone asks for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.scene')).toBeVisible();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test('a phone that loses its network shows every ball it missed', async ({ page }) => {
  // Playwright cannot cut an open WebSocket, so this one passes through the test.
  let isOffline = false;
  const seen: number[] = [];
  await page.routeWebSocket('**/ws**', (socket) => {
    if (isOffline) return void socket.close();
    const server = socket.connectToServer();
    server.onMessage((text) => {
      if (isOffline) return void socket.close();
      const message = JSON.parse(text.toString()) as { type: string; seq: number };
      if (message.type === 'ball') seen.push(message.seq);
      socket.send(text);
    });
  });
  await page.reload();
  await expect.poll(() => seen.length).toBeGreaterThan(0);

  isOffline = true;
  await expect(page.getByText('Reconnecting…')).toBeVisible();
  await expect(page.locator('.total')).toBeVisible();
  await page.waitForTimeout(6_000);
  isOffline = false;

  await expect(page.getByText(/You missed \d+ balls?:/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Reconnecting…')).toBeHidden();
  const expected = Array.from(seen, (_, place) => seen[0] + place);
  expect(seen).toEqual(expected);
  const summary = await page.getByText(/You missed/).innerText();
  await expect(page.locator('.was-missed')).toHaveCount(Number(summary.match(/\d+/)![0]));
});

test('a fan can sign up and predict with the keyboard alone', async ({ page }) => {
  await signUp(page);
  await page.getByRole('tab', { name: 'Live' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Predict' })).toHaveAttribute('aria-selected', 'true');
  const bucket = page.getByRole('button', { name: '6–10 runs' });
  await expect(bucket).toBeEnabled();
  await bucket.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.picks li').first()).toContainText('6–10');
});

test('a fan can chat, and sees why a message was blocked', async ({ page }) => {
  await signUp(page);
  await page.getByRole('tab', { name: 'Chat' }).click();
  const text = `Hello ${crypto.randomUUID()}`;
  await page.getByLabel('Your message').fill(text);
  await page.keyboard.press('Enter');
  await expect(page.getByText(text)).toHaveCount(1);
  // The app sends one message at a time.
  await expect(page.getByText('Sending…')).toBeHidden();

  await page.getByLabel('Your message').fill('you are an idiot');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText('blocked');
  await expect(page.getByLabel('Your message')).toHaveValue('you are an idiot');
});

test('a fan can ask about the match', async ({ page }) => {
  await signUp(page);
  await page.getByRole('tab', { name: 'Ask' }).click();
  await page.getByRole('button', { name: 'Who is the top scorer?' }).click();
  await expect(page.locator('dd').first()).toContainText(/\d/);
  await expect(page.locator('dd').first()).toBeInViewport({ ratio: 1 });
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`every tab passes the accessibility check in ${colorScheme} colours`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    for (const name of ['Live', 'Predict', 'Leaders', 'Chat', 'Ask']) {
      await page.getByRole('tab', { name }).click();
      await expect(page.getByText(/^Loading/)).toHaveCount(0);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(({ id, nodes }) => [name, id, nodes[0].html])).toEqual([]);
    }
  });
}

test('the log-in window says what is wrong beside each field', async ({ page }) => {
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByLabel('Email')).toHaveAccessibleDescription('Enter a valid email');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('a failed load offers another try', async ({ page }) => {
  // Without this, the scorecard saved by the first visit would show instead.
  await page.addInitScript(() => localStorage.clear());
  await page.route('**/api/matches', (route) => route.abort());
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('couldn’t load the match');
  await page.unroute('**/api/matches');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.ball').first()).toBeVisible();
});
