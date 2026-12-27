import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { openAt, twoMatches } from './pretendMatch.ts';

const balls = twoMatches(1, 2);
const [first, second] = [balls[20], balls[21]];

test.use({ serviceWorkers: 'block' });

/** Stops the page's timers, so a test decides how far the opening has come. */
async function stopTime(page: Page) {
  await page.clock.install({ time: new Date('2026-12-27T10:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-27T10:00:01Z'));
}

/** Counts the sound engines and the sounds that the page starts. */
async function watchSounds(page: Page) {
  await page.addInitScript(() => {
    const store = window as unknown as { sound: { engines: number; starts: number } };
    store.sound = { engines: 0, starts: 0 };
    window.AudioContext = class extends AudioContext {
      constructor() {
        super();
        store.sound.engines += 1;
      }
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...when) {
      store.sound.starts += 1;
      return start.apply(this, when);
    };
  });
  return () => page.evaluate(() => (window as unknown as { sound: object }).sound);
}

const steps = { flight: 800, cracked: 600 };

test('the match goes live under the opening, and then the log-in window opens', async ({ page }) => {
  await stopTime(page);
  const { send } = await openAt(page, balls, first, { opening: true });
  const start = page.getByRole('button', { name: 'Tap to start' });
  // It covers the whole screen, so nothing of the app shows.
  expect(await start.boundingBox()).toEqual({ x: 0, y: 0, width: 360, height: 640 });
  send(second);
  await expect(page.locator('.overs')).toContainText(second.score.overs);

  await start.click();
  const opening = page.locator('.opening');
  await expect(opening).toHaveClass(/flight/);
  await page.clock.runFor(steps.flight);
  await expect(opening).toHaveClass(/cracked/);
  await page.clock.runFor(steps.cracked);
  await expect(opening).toHaveCount(0); // Nothing is left over the score.

  // A guest can close the log-in window and watch.
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.total')).toHaveText(`${second.score.runs}/${second.score.wickets}`);

  await page.reload();
  await page.locator('.ball').first().waitFor();
  await expect(opening).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a fan who is logged in goes straight to the match', async ({ page, request }) => {
  const fan = { email: `${randomUUID()}@example.com`, password: randomUUID(), name: 'Fan' };
  const auth = await (await request.post('/api/auth/signup', { data: fan })).text();
  await page.addInitScript((saved) => localStorage.setItem('krikbuzz.session', saved), auth);
  await openAt(page, balls, first, { opening: true });
  await page.locator('.opening').click();
  await expect(page.locator('.opening')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the match connects before any sound engine starts, and the tap plays the sound', async ({ page }) => {
  await stopTime(page);
  const sound = await watchSounds(page);
  await openAt(page, balls, first, { opening: true });
  // The match is live by now. Starting an engine holds the page up, so it must not come first.
  expect(await sound()).toEqual({ engines: 0, starts: 0 });
  await page.locator('.opening').click();
  await expect.poll(sound).toEqual({ engines: 1, starts: 1 });
  await page.locator('.opening').click(); // A second tap skips the rest.
  await expect(page.locator('.opening')).toHaveCount(0);
});

test('without a tap the opening goes on by itself, in silence', async ({ page }) => {
  await stopTime(page);
  const sound = await watchSounds(page);
  await openAt(page, balls, first, { opening: true });
  await page.clock.runFor(4000);
  await expect(page.locator('.opening')).toHaveClass(/flight/);
  await page.clock.runFor(steps.flight);
  await expect(page.locator('.opening')).toHaveClass(/cracked/);
  await page.clock.runFor(steps.cracked);
  await expect(page.locator('.opening')).toHaveCount(0);
  expect(await sound()).toEqual({ engines: 0, starts: 0 });
});

test('a fan who turned the sound off gets a silent opening', async ({ page }) => {
  await openAt(page, balls, first);
  const button = page.getByRole('button', { name: 'Match sounds' });
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'false');

  const next = await page.context().newPage();
  const requests: string[] = [];
  next.on('request', (request) => requests.push(new URL(request.url()).pathname));
  const sound = await watchSounds(next);
  await openAt(next, balls, first, { opening: true });
  await next.locator('.opening').click();
  await expect(next.locator('.opening')).toHaveCount(0);
  expect(await sound()).toEqual({ engines: 0, starts: 0 });
  expect(requests).not.toContain('/sounds/signature.mp3');
});

test('the match opens when the opening’s sound does not load', async ({ page }) => {
  await page.route('**/sounds/**', (route) => route.abort());
  await openAt(page, balls, first, { opening: true });
  await page.locator('.opening').click();
  await expect(page.locator('.opening')).toHaveCount(0);
  await expect(page.locator('.total')).toHaveText(`${first.score.runs}/${first.score.wickets}`);
});

test('there is no opening for a fan who asked for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAt(page, balls, first, { opening: true });
  await expect(page.locator('.opening')).toHaveCount(0);
});

test('an ad is never covered: ?ad skips the opening, and no log-in window opens over an ad', async ({ page }) => {
  await stopTime(page);
  await openAt(page, balls, first, { opening: true });
  // The ad of an innings break can start while the opening still waits for its tap.
  await page.getByRole('button', { name: 'See a demo ad' }).evaluate((button: HTMLButtonElement) => button.click());
  const ad = page.getByRole('dialog', { name: 'Demo ad' });
  await expect(ad).toBeVisible();
  for (const lasts of [4000, steps.flight, steps.cracked]) {
    await page.clock.runFor(lasts);
    await page.waitForTimeout(100); // The next step starts its own timer.
  }
  await expect(page.locator('.opening')).toHaveCount(0);
  await expect(page.locator('dialog[open]')).toHaveCount(1);
  await expect(ad).toBeVisible();

  await page.evaluate(() => sessionStorage.clear());
  await page.goto('/?ad');
  await expect(ad).toBeVisible();
  await expect(page.locator('.opening')).toHaveCount(0);
  await expect(page.locator('dialog[open]')).toHaveCount(1);
});
