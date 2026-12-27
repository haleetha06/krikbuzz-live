import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { Prediction } from '../../shared/api.ts';
import type { BallMessage } from '../../shared/messages.ts';
import { openAt, skipOpening, twoMatches } from './pretendMatch.ts';

const balls = twoMatches(1, 2);
const endOfInnings = balls.findLast(({ run, innings }) => run === 1 && innings === 1)!;
const beforeEnd = balls[endOfInnings.seq - 2];

// The kept app would answer in place of the pretend server.
test.use({ serviceWorkers: 'block' });

const ad = (page: Page) => page.getByRole('dialog', { name: 'Demo ad' });
const totalOf = ({ score }: BallMessage) => `${score.runs}/${score.wickets}`;

test('no ball is missed during the ad between the innings', async ({ page }) => {
  const { send } = await openAt(page, balls, beforeEnd);
  send(endOfInnings);
  await expect(page.locator('.board .total')).toHaveText(totalOf(endOfInnings));
  // The big scoreboard keeps the last ball of the innings to itself first.
  await expect(ad(page)).toBeHidden();
  await expect(ad(page)).toBeVisible();

  // Far enough into the chase for a boundary and a wicket.
  const chase = balls.slice(endOfInnings.seq);
  const enough = Math.max(chase.findIndex(({ isWicket }) => isWicket), chase.findIndex(({ runs }) => runs >= 4)) + 1;
  const during = chase.slice(0, enough);
  const score = ad(page).getByRole('region', { name: 'Live score' });
  for (const ball of during) {
    send(ball);
    await expect(score.locator('.mini-total')).toHaveText(totalOf(ball));
    await expect(score.locator('.mini-commentary')).toHaveText(ball.commentary.text);
    if (ball.isWicket) await expect(score).toHaveAttribute('data-moment', 'wicket');
    else if (ball.runs >= 4) await expect(score).toHaveAttribute('data-moment', 'big');
  }

  await page.getByRole('button', { name: 'Close ad' }).click();
  await expect(ad(page)).toBeHidden();
  await expect(page.locator('.board .total')).toHaveText(totalOf(during.at(-1)!));
  // Every one of them is in the feed, in order, below the newest.
  const lines = await page.locator('.ball p').allInnerTexts();
  expect(lines.slice(0, during.length)).toEqual(during.map(({ commentary }) => commentary.text).reverse());
});

test('the live server’s balls keep coming, in order, until the ad ends by itself', async ({ page }) => {
  const seen: BallMessage[] = [];
  page.on('websocket', (socket) =>
    socket.on('framereceived', ({ payload }) => {
      const message = JSON.parse(payload.toString()) as BallMessage;
      if (message.type === 'ball') seen.push(message);
    }),
  );
  await skipOpening(page);
  await page.goto('/?ad');
  await expect(ad(page)).toBeVisible();
  const before = seen.length;
  await expect(ad(page)).toBeHidden({ timeout: 20_000 });
  expect(seen.length - before).toBeGreaterThanOrEqual(4);
  expect(seen.map(({ seq }) => seq)).toEqual(seen.map((_, place) => seen[0].seq + place));
  await expect.poll(async () => (await page.locator('.board .total').innerText()) === totalOf(seen.at(-1)!)).toBe(true);
});

test('the score is whole, on top and still at every screen size', async ({ page }) => {
  await openAt(page, balls, beforeEnd);
  await page.getByRole('button', { name: 'See a demo ad' }).click();
  for (const [width, height] of [[360, 640], [740, 360], [320, 480], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    for (const part of ['.mini-line', '.mini-score > ol']) {
      await expect(page.locator(part)).toBeInViewport({ ratio: 1 });
    }
    await expect(page.getByRole('button', { name: 'Close ad' })).toBeInViewport({ ratio: 1 });
    const onTop = await page.locator('.mini-total').evaluate((total) => {
      const { x, y, width, height } = total.getBoundingClientRect();
      return total.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    });
    expect(onTop).toBe(true);
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(sideways).toBe(0);
  }
});

test('the ad does not interrupt a fan who is on another tab', async ({ page }) => {
  const { send } = await openAt(page, balls, beforeEnd);
  await page.getByRole('tab', { name: 'Chat' }).click();
  send(endOfInnings);
  await page.waitForTimeout(3_000);
  await expect(ad(page)).toBeHidden();
});

test('the ad does not open over the Predict panel of a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { send } = await openAt(page, balls, beforeEnd);
  await expect(page.getByRole('tab', { name: 'Predict' })).toHaveAttribute('aria-selected', 'true');
  send(endOfInnings);
  await page.waitForTimeout(3_000);
  await expect(ad(page)).toBeHidden();
  // It still plays when asked for.
  await page.getByRole('button', { name: 'See a demo ad' }).click();
  await expect(ad(page)).toBeVisible();
});

test('a prediction’s result waits for the ad to go', async ({ page }) => {
  const pick: Prediction = {
    matchId: 'demo', run: 1, innings: 1, over: 20, bucket: '6-10', status: 'pending', overRuns: null, points: null,
  };
  let predictions = [pick];
  const user = { id: '1', name: 'Test fan', email: 'fan@example.com', role: 'fan' };
  await page.addInitScript((auth) => localStorage.setItem('krikbuzz.session', auth), JSON.stringify({ token: 'x', user }));
  await page.route('**/api/matches/demo/predictions', (route) => route.fulfill({ json: { predictions } }));
  const { send } = await openAt(page, balls, beforeEnd);
  await page.getByRole('button', { name: 'See a demo ad' }).click();

  predictions = [{ ...pick, status: 'scored', overRuns: 8, points: 10 }];
  const answer = page.waitForResponse('**/predictions');
  send(endOfInnings);
  send({ type: 'leaderboard', matchId: 'demo', ballSeq: endOfInnings.seq, leaderboard: [] });
  await answer;
  await page.waitForTimeout(500);
  await expect(page.getByText('Spot on!')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close ad' }).click();
  await expect(page.getByText('Spot on! +10 points')).toBeVisible();
});

test('a lost connection is said beside the score, and Escape closes the ad', async ({ page }) => {
  let cut = () => {};
  let isOffline = false;
  await page.routeWebSocket('**/ws**', (socket) => {
    if (isOffline) return void socket.close();
    socket.connectToServer();
    cut = () => void socket.close();
  });
  await skipOpening(page);
  await page.goto('/?ad');
  await expect(page.locator('.mini-score .marker').first()).toBeVisible();
  await page.waitForTimeout(3_000);
  isOffline = true;
  cut();
  await expect(ad(page).getByText('Reconnecting…')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(ad(page)).toBeHidden();
  // So that a reload does not play it again.
  await expect(page).toHaveURL('/');
});

test('the ad passes the accessibility check', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAt(page, balls, beforeEnd);
  await page.getByRole('button', { name: 'See a demo ad' }).click();
  await expect(ad(page)).toHaveAccessibleName('Demo ad, ends by itself in 15 seconds');
  await expect(page.getByRole('button', { name: 'Close ad' })).toBeFocused();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes[0].html])).toEqual([]);
});
