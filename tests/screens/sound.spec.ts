import { expect, test, type Page } from '@playwright/test';
import { openAt, twoMatches } from './pretendMatch.ts';

const balls = twoMatches(1, 2);
const six = balls.find((ball) => ball.runs === 6)!;
const before = balls[six.seq - 2];

test.use({ serviceWorkers: 'block' });

/** Counts the sounds that the page starts, leaving out the murmur, which loops. */
async function countSounds(page: Page) {
  await page.addInitScript(() => {
    const counter = window as unknown as { started: number };
    counter.started = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...when) {
      if (!this.loop) counter.started += 1;
      return start.apply(this, when);
    };
  });
  return () => page.evaluate(() => (window as unknown as { started: number }).started);
}

test('sound is off, and nothing is downloaded, until the fan taps the button', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  const started = await countSounds(page);
  const { send } = await openAt(page, balls, before);
  const button = page.getByRole('button', { name: 'Match sounds' });
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  send(six);
  await expect(page.locator('.total')).toContainText(String(six.score.runs));
  expect(await started()).toBe(0);
  expect(requests.filter((path) => path.startsWith('/sounds/'))).toEqual([]);

  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => requests.filter((path) => path.startsWith('/sounds/')).length).toBe(7);
  await page.reload();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
});

test('a six has a bat and a cheer, and balls missed while away have no sound', async ({ page }) => {
  const started = await countSounds(page);
  const { send } = await openAt(page, balls, before);
  const loaded = page.waitForEvent('requestfinished', (request) => request.url().endsWith('/crowd.mp3'));
  await page.getByRole('button', { name: 'Match sounds' }).click();
  await loaded;
  await page.waitForTimeout(500); // The browser still has to decode the files.
  send(six);
  await expect.poll(started).toBe(2);

  // What a reconnect brings: many balls at once, up to the newest.
  const newest = balls[six.seq + 40];
  send({ type: 'history', matchId: 'demo', lastSeq: newest.seq, firstSeq: six.seq + 1, truncated: false });
  for (const ball of balls.slice(six.seq, newest.seq)) send(ball);
  await expect(page.locator('.total')).toHaveText(`${newest.score.runs}/${newest.score.wickets}`);
  expect(await started()).toBe(2);
});

test('the ad is heard alone, and the crowd comes back after it', async ({ page }) => {
  const started = await countSounds(page);
  // Remembers how loud the match is: the first volume that is joined to the speaker.
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
      const store = window as unknown as { match?: AudioNode };
      if (to instanceof AudioDestinationNode) store.match ??= this;
      return connect.call(this, to);
    } as typeof AudioNode.prototype.connect;
  });
  const matchVolume = () =>
    page.evaluate(() => (window as unknown as { match: GainNode }).match.gain.value);
  const { send } = await openAt(page, balls, before);
  const loaded = page.waitForEvent('requestfinished', (request) => request.url().endsWith('/tea.mp3'));
  await page.getByRole('button', { name: 'Match sounds' }).click();
  await loaded;
  await page.waitForTimeout(500); // The browser still has to decode the files.
  expect(await matchVolume()).toBe(1);

  await page.getByRole('button', { name: 'See a demo ad' }).click();
  await expect.poll(matchVolume).toBe(0);
  expect(await started()).toBe(1); // The ad's own sound.
  send(six);
  await expect(page.locator('.mini-total')).toHaveText(`${six.score.runs}/${six.score.wickets}`);
  expect(await started()).toBe(1); // No bat and no cheer.

  await page.getByRole('button', { name: 'Close ad' }).click();
  await expect.poll(matchVolume).toBe(1);
  const nextHit = balls.slice(six.seq).find((ball) => ball.runs >= 4)!;
  for (const ball of balls.slice(six.seq, nextHit.seq)) {
    send(ball);
    await expect(page.locator('.overs')).toContainText(ball.score.overs);
  }
  expect(await started()).toBeGreaterThanOrEqual(3); // At least the bat and the cheer again.
});

test('the ad is silent while the sound is off', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  const started = await countSounds(page);
  await openAt(page, balls, before);
  await page.getByRole('button', { name: 'See a demo ad' }).click();
  await expect(page.getByRole('dialog', { name: 'Demo ad' })).toBeVisible();
  expect(await started()).toBe(0);
  expect(requests.filter((path) => path.startsWith('/sounds/'))).toEqual([]);
});

test('the score goes on when the sounds do not load', async ({ page }) => {
  await page.route('**/sounds/**', (route) => route.abort());
  const { send } = await openAt(page, balls, before);
  const button = page.getByRole('button', { name: 'Match sounds' });
  await button.click();
  await expect(page.getByText('The sound didn’t load. Try again.')).toBeVisible();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  send(six);
  await expect(page.locator('.total')).toHaveText(`${six.score.runs}/${six.score.wickets}`);
});

test('the score goes on when the browser fails to play a sound', async ({ page }) => {
  const warnings: string[] = [];
  page.on('console', (message) => message.type() === 'warning' && warnings.push(message.text()));
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...when) {
      if (!this.loop) throw new Error('Broken on purpose');
      return start.apply(this, when);
    };
  });
  const { send } = await openAt(page, balls, before);
  const loaded = page.waitForEvent('requestfinished', (request) => request.url().endsWith('/crowd.mp3'));
  await page.getByRole('button', { name: 'Match sounds' }).click();
  await loaded;
  await page.waitForTimeout(500); // The browser still has to decode the files.
  send(six);
  await expect.poll(() => warnings.join()).toContain('Broken on purpose');
  await expect(page.locator('.total')).toHaveText(`${six.score.runs}/${six.score.wickets}`);
  const next = balls[six.seq];
  send(next);
  await expect(page.locator('.overs')).toContainText(next.score.overs);
});

test.describe('on an iPhone', () => {
  test.use({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  });

  test('the first tap on the sound button mentions silent mode, and later ones do not', async ({ page }) => {
    await openAt(page, balls, before);
    const button = page.getByRole('button', { name: 'Match sounds' });
    const hint = page.getByText('Turn off silent mode.');
    await button.click();
    await expect(hint).toBeVisible();
    await page.reload();
    const loaded = page.waitForEvent('requestfinished', (request) => request.url().endsWith('/crowd.mp3'));
    await button.click();
    await loaded;
    await page.waitForTimeout(500);
    expect(await hint.count()).toBe(0); // Not toHaveCount, which would wait for it to go away.
  });
});
