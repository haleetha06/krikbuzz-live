import { expect, test, type Page } from '@playwright/test';
import type { Prediction } from '../../shared/api.ts';
import { openAt, twoMatches } from './pretendMatch.ts';

const balls = twoMatches(1, 2);
const endOfOver = balls.findLast(({ run, innings, over }) => run === 1 && innings === 1 && over === 5)!;
const pick: Prediction = {
  matchId: 'demo', run: 1, innings: 1, over: 5, bucket: '6-10', status: 'pending', overRuns: null, points: null,
};
const result: Prediction = { ...pick, status: 'scored', overRuns: 8, points: 10 };
const auth = { token: 'x', user: { id: '1', name: 'Test fan', email: 'fan@example.com', role: 'fan' } };

// The kept app would answer in place of the pretend server.
test.use({ serviceWorkers: 'block' });

const toast = (page: Page) => page.getByText('Spot on! +10 points');

type HoldingPage = Window & { isHolding: boolean; held: (() => void)[] };

/** Opens the app as a fan with one pick, and lets the test choose how its result arrives. */
async function openWithPick(page: Page) {
  let predictions = [pick];
  await page.route('**/api/matches/demo/predictions', (route) => route.fulfill({ json: { predictions } }));
  // Answers are held inside the page. Over the network, two never arrive at exactly the same moment.
  await page.addInitScript((saved) => {
    localStorage.setItem('krikbuzz.session', saved);
    const realFetch = window.fetch;
    const holding = Object.assign(window as unknown as HoldingPage, { isHolding: false, held: [] });
    window.fetch = async (...request) => {
      const answer = await realFetch(...request);
      if (!holding.isHolding || !answer.url.endsWith('/predictions')) return answer;
      // Read here already, so that both loads go on with nothing in between.
      const body: unknown = await answer.json();
      await new Promise<void>((resolve) => holding.held.push(resolve));
      return Object.assign(new Response(null, answer), { json: () => Promise.resolve(body) });
    };
  }, JSON.stringify(auth));

  const { send } = await openAt(page, balls, endOfOver);
  await page.getByRole('tab', { name: 'Predict' }).click();
  await expect(page.getByText('Over 5, 1st innings')).toBeVisible();
  await page.getByRole('tab', { name: 'Live' }).click();

  /** Every leaderboard message starts a load while a pick waits for its result. */
  const sendLeaderboard = () =>
    send({ type: 'leaderboard', matchId: 'demo', ballSeq: endOfOver.seq, leaderboard: [] });

  return {
    sendLeaderboard,
    setPicks: (next: Prediction[]) => void (predictions = next),
    /** Starts two loads and gives both the result at the same moment. */
    async overlapTwoLoads() {
      predictions = [result];
      await page.evaluate(() => void ((window as unknown as HoldingPage).isHolding = true));
      sendLeaderboard();
      sendLeaderboard();
      await expect.poll(() => page.evaluate(() => (window as unknown as HoldingPage).held.length)).toBe(2);
      await page.evaluate(() => {
        const holding = window as unknown as HoldingPage;
        holding.isHolding = false;
        holding.held.forEach((answer) => answer());
      });
    },
  };
}

test('a result shows once when two loads overlap', async ({ page }) => {
  const { overlapTwoLoads } = await openWithPick(page);
  await overlapTwoLoads();
  await expect(toast(page).first()).toBeVisible();
  await page.waitForTimeout(500); // Time for a second one to show, but not for one of two to go.
  expect(await toast(page).count()).toBe(1);
});

test('a result held back by the ad shows once when two loads overlap', async ({ page }) => {
  const { overlapTwoLoads } = await openWithPick(page);
  await page.getByRole('button', { name: 'See a demo ad' }).click();
  await overlapTwoLoads();
  await page.waitForTimeout(500);
  await expect(toast(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Close ad' }).click();
  await expect(toast(page).first()).toBeVisible();
  await page.waitForTimeout(500);
  expect(await toast(page).count()).toBe(1);
});

test('the next fan on the same phone still gets a result for the same over', async ({ page }) => {
  const { overlapTwoLoads, setPicks, sendLeaderboard } = await openWithPick(page);
  await overlapTwoLoads();
  await expect(toast(page)).toBeVisible();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(toast(page)).toHaveCount(0, { timeout: 10_000 });

  setPicks([pick]);
  await page.route('**/api/auth/login', (route) => route.fulfill({ json: auth }));
  await page.getByRole('tab', { name: 'Predict' }).click();
  await page.getByRole('button', { name: 'Log in to predict' }).click();
  await page.getByLabel('Email').fill('next@example.com');
  await page.getByRole('textbox', { name: 'Password' }).fill('a-test-password');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Over 5, 1st innings')).toBeVisible();
  setPicks([result]);
  sendLeaderboard();
  await expect(toast(page)).toBeVisible();
});
