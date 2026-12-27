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

const signatureLoaded = (page: Page) =>
  page.waitForEvent('requestfinished', (request) => request.url().endsWith('/signature.mp3'));

test('the score is live and in front while the opening plays, once per visit', async ({ page }) => {
  await stopTime(page);
  const { send } = await openAt(page, balls, first, { opening: true });
  const dark = page.locator('.opening-dark');
  await expect(dark).toHaveClass(/flight/);
  send(second);
  await expect(page.locator('.overs')).toContainText(second.score.overs);
  for (const part of ['.total', '.overs', '.latest']) {
    const isInFront = await page.locator(part).evaluate((element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      const top = document.elementFromPoint(x + width / 2, y + height / 2);
      return top?.closest('.board') !== null;
    });
    expect(isInFront, part).toBe(true);
  }

  // From the crack on, the app can be used, and the cracks are behind the score.
  await page.clock.runFor(650);
  await expect(dark).toHaveClass(/cracked/);
  const layerOf = (part: string) =>
    page.locator(part).evaluate((element) => Number(getComputedStyle(element).zIndex));
  expect(await layerOf('.opening')).toBeLessThan(await layerOf('.board'));
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.clock.runFor(750);
  await expect(page.locator('.opening')).toHaveCount(0);

  await page.reload();
  await page.locator('.ball').first().waitFor();
  await expect(page.locator('.opening')).toHaveCount(0);
});

test('the match connects before any sound engine starts, and a tap gives the crack its sound', async ({ page }) => {
  await stopTime(page);
  const sound = await watchSounds(page);
  const loaded = signatureLoaded(page);
  await openAt(page, balls, first, { opening: true });
  await loaded;
  // The match is live by now. Starting an engine holds the page up, so it must not come first.
  await expect(page.locator('.opening-dark')).toHaveClass(/flight/);
  expect(await sound()).toEqual({ engines: 0, starts: 0 });
  await page.locator('.opening-dark').click({ position: { x: 180, y: 600 } });
  await expect(page.locator('.opening')).toHaveClass(/cracked/);
  await expect.poll(sound).toEqual({ engines: 1, starts: 1 });
});

test('a fan who turned the sound off gets a silent opening', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  await openAt(page, balls, first);
  const button = page.getByRole('button', { name: 'Match sounds' });
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'false');

  const next = await page.context().newPage();
  next.on('request', (request) => requests.push(new URL(request.url()).pathname));
  await stopTime(next);
  await openAt(next, balls, first, { opening: true });
  await next.locator('.opening-dark').click({ position: { x: 180, y: 600 } });
  await expect(next.locator('.opening')).toHaveClass(/cracked/);
  expect(requests).not.toContain('/sounds/signature.mp3');
});

test('the match opens when the opening’s sound does not load', async ({ page }) => {
  await page.route('**/sounds/**', (route) => route.abort());
  await openAt(page, balls, first, { opening: true });
  await expect(page.locator('.opening')).toHaveCount(0);
  await expect(page.locator('.total')).toHaveText(`${first.score.runs}/${first.score.wickets}`);
});

test('there is no opening for a fan who asked for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await stopTime(page);
  await openAt(page, balls, first, { opening: true });
  await expect(page.locator('.opening')).toHaveCount(0);
});
