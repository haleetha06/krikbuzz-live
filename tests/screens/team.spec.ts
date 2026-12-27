import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { Prediction } from '../../shared/api.ts';
import type { LeaderboardMessage } from '../../shared/messages.ts';
import { openAt, twoMatches } from './pretendMatch.ts';

// Harbour Kites bat first and beat Banyan Tigers by 6 runs.
const balls = twoMatches(1, 2);
const kitesSix = balls.find((ball) => ball.battingTeam === 'Harbour Kites' && ball.runs === 6)!;
const kitesOut = balls.find((ball) => ball.battingTeam === 'Harbour Kites' && ball.isWicket)!;
const lastBall = balls.findLast(({ run }) => run === 1)!;
const before = (ball: { seq: number }) => balls[ball.seq - 2];

// The kept app would answer in place of the pretend server.
test.use({ serviceWorkers: 'block' });

function cheerFor(page: Page, team: string) {
  return page.addInitScript((name) => {
    localStorage.setItem('krikbuzz.team', JSON.stringify({ team: name }));
  }, team);
}

test('a guest picks a side, and it is still theirs after a reload', async ({ page }) => {
  await openAt(page, balls, balls[20]);
  await expect(page.locator('.ball').first()).toBeInViewport({ ratio: 1 });
  await page.getByRole('region', { name: 'Pick a side' }).getByRole('button', { name: 'Harbour Kites' }).click();
  await expect(page.getByRole('region', { name: 'Pick a side' })).toBeHidden();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Your team: Harbour Kites' })).toBeVisible();

  await page.getByRole('button', { name: 'Your team: Harbour Kites' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Banyan Tigers' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Your team: Banyan Tigers' })).toBeVisible();
});

test('a fan whose team is resting can back another side for this match', async ({ page }) => {
  await cheerFor(page, 'Monsoon XI');
  const { send } = await openAt(page, balls, before(kitesSix));
  await expect(page.getByText('Monsoon XI aren’t playing now')).toBeVisible();
  await page.getByRole('region', { name: 'Pick a side' }).getByRole('button', { name: 'Harbour Kites' }).click();
  send(kitesSix);
  await expect(page.locator('.board')).toHaveAttribute('data-mood', 'joy');
});

test('the score shows at once and stays readable while the app celebrates', async ({ page }) => {
  await cheerFor(page, 'Harbour Kites');
  const { send } = await openAt(page, balls, before(kitesSix));
  send(kitesSix);
  await expect(page.locator('.confetti')).toBeAttached();
  const { runs, wickets } = kitesSix.score;
  await expect(page.locator('.total')).toHaveText(`${runs}/${wickets}`);
  await expect(page.locator('.reaction')).toContainText(kitesSix.batter);
  await expect(page.locator('.ball').first()).toBeInViewport({ ratio: 1 });

  // Whatever is drawn, the thing on top at the middle of the score is the score.
  const onTop = await page.locator('.total').evaluate((total) => {
    const { x, y, width, height } = total.getBoundingClientRect();
    return total.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  });
  expect(onTop).toBe(true);

  // The next ball does not wait for the celebration.
  const next = balls[kitesSix.seq];
  send(next);
  await expect(page.locator('.total')).toHaveText(`${next.score.runs}/${next.score.wickets}`);
  await expect(page.locator('.confetti')).toHaveCount(0);
});

test('a lost wicket gets kind words, seen and read out', async ({ page }) => {
  await cheerFor(page, 'Harbour Kites');
  const { send } = await openAt(page, balls, before(kitesOut));
  send(kitesOut);
  await expect(page.locator('.board')).toHaveAttribute('data-mood', 'comfort');
  const left = String(10 - kitesOut.score.wickets);
  await expect(page.locator('.reaction')).toContainText(left);
  await expect(page.locator('[aria-live="polite"].sr-only')).toContainText(`${left} wickets`);
  await expect(page.locator('.confetti')).toHaveCount(0);
});

for (const [team, title] of [['Harbour Kites', 'Hurray!'], ['Banyan Tigers', 'Not our day']]) {
  test(`the end of a match for ${team}, with the next match still in view`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await cheerFor(page, team);
    const { send } = await openAt(page, balls, before(lastBall));
    send(lastBall);
    const card = page.getByRole('region', { name: 'Match result' });
    await expect(card).toContainText(title);
    await expect(card).toContainText('Harbour Kites won by 6 runs');
    await expect(card).toContainText(/\d+ runs off \d+ balls/);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map(({ id, nodes }) => [id, nodes[0].html])).toEqual([]);

    send(balls[lastBall.seq]);
    await expect(page.locator('.overs')).toContainText('0.1');
    await expect(card).toBeVisible();
    await expect(page.locator('.ball').first()).toBeInViewport({ ratio: 1 });
    await card.getByRole('button', { name: 'Close the result' }).click();
    await expect(card).toBeHidden();
  });
}

test('a win gives the fan a picture to share or save, below the score', async ({ page }) => {
  await cheerFor(page, 'Harbour Kites');
  // Stands in for the phone's share menu, which a test cannot open.
  await page.addInitScript(() => {
    navigator.canShare = () => true;
    navigator.share = async ({ files, text }: ShareData) => {
      const { width, height } = await createImageBitmap(files![0]);
      Object.assign(window, { shared: { name: files![0].name, width, height, text } });
    };
  });
  const { send } = await openAt(page, balls, before(lastBall));
  await page.getByRole('tab', { name: 'Chat' }).click();
  send(lastBall);
  await page.getByRole('button', { name: 'See it' }).click();

  const card = page.getByRole('region', { name: 'Match result' });
  await card.getByRole('button', { name: 'Share', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as { shared?: unknown }).shared)).toEqual({
    name: 'harbour-kites-won.jpg', width: 1080, height: 1350,
    text: expect.stringContaining('Hurray! Harbour Kites won by 6 runs'),
  });
  const download = page.waitForEvent('download');
  await card.getByRole('link', { name: 'Save' }).click();
  expect((await download).suggestedFilename()).toBe('harbour-kites-won.jpg');

  await card.getByRole('button', { name: 'Make the win card bigger' }).click();
  await expect(card).toContainText('Banyan Tigers 146/');
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes[0].html])).toEqual([]);

  // The next match goes on in full view, above the picture.
  send(balls[lastBall.seq]);
  await expect(page.locator('.overs')).toContainText('0.1');
  const scoreEnd = await page.locator('.board').evaluate((board) => board.getBoundingClientRect().bottom);
  const cardStart = await card.evaluate((element) => element.getBoundingClientRect().top);
  expect(cardStart).toBeGreaterThanOrEqual(scoreEnd);
});

test('a closed win card stays closed, and so does its message', async ({ page }) => {
  await cheerFor(page, 'Harbour Kites');
  const { send } = await openAt(page, balls, before(lastBall));
  const message = page.getByText('Hurray! Your win card is ready');
  await page.getByRole('tab', { name: 'Chat' }).click();
  send(lastBall);
  await page.getByRole('button', { name: 'See it' }).click();
  const card = page.getByRole('region', { name: 'Match result' });
  await card.getByRole('button', { name: 'Close the result' }).click();
  await expect(message).toHaveCount(0);

  await page.getByRole('tab', { name: 'Chat' }).click();
  send(balls[lastBall.seq]);
  await expect(page.locator('.overs')).toContainText('0.1');
  await page.waitForTimeout(300); // Long enough for a message to appear if one was coming.
  expect(await message.count()).toBe(0); // Not toHaveCount, which would wait for it to go away.
  await page.getByRole('tab', { name: 'Live' }).click();
  await expect(card).toBeHidden();
});

test.describe('on an iPhone', () => {
  test.use({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  });

  test('Save shows the picture big, with how to put it in the photos', async ({ page }) => {
    await cheerFor(page, 'Harbour Kites');
    const { send } = await openAt(page, balls, before(lastBall));
    send(lastBall);
    const card = page.getByRole('region', { name: 'Match result' });
    await card.getByRole('link', { name: 'Save' }).click();
    await expect(card.getByText('Press and hold the picture to save it to your photos.')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Make the win card smaller' })).toBeVisible();

    // A second tap still downloads it, for a fan who prefers a file.
    const download = page.waitForEvent('download');
    await card.getByRole('link', { name: 'Save' }).click();
    expect((await download).suggestedFilename()).toBe('harbour-kites-won.jpg');
  });
});

test('without a share menu, a win can still be saved', async ({ page }) => {
  await cheerFor(page, 'Harbour Kites');
  await page.addInitScript(() => {
    navigator.canShare = () => false;
  });
  const { send } = await openAt(page, balls, before(lastBall));
  send(lastBall);
  const card = page.getByRole('region', { name: 'Match result' });
  await expect(card.getByRole('link', { name: 'Save' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Share', exact: true })).toBeHidden();
  await expect(card.getByText('Press and hold')).toHaveCount(0);
});

test('a right pick shows the points and the streak, and a wrong one the next chance', async ({ page }) => {
  const pick = (over: number, points: number | null): Prediction => ({
    matchId: 'demo', run: 1, innings: 1, over, bucket: '6-10', points,
    status: points === null ? 'pending' : 'scored', overRuns: points === null ? null : 7,
  });
  let picks = [pick(3, null), pick(2, 10)];
  await page.route('**/predictions', (route) => route.fulfill({ json: { predictions: picks } }));
  await page.addInitScript(() => {
    const user = { id: '1', email: 'fan@example.com', name: 'Test fan', role: 'fan' };
    localStorage.setItem('krikbuzz.session', JSON.stringify({ token: 'pretend', user }));
  });
  const { send } = await openAt(page, balls, balls.find(({ over, ball }) => over === 4 && ball === 2)!);
  await page.getByRole('tab', { name: 'Predict' }).click();
  await expect(page.locator('.picks li')).toHaveCount(2);

  const scored = { type: 'leaderboard', matchId: 'demo', ballSeq: 1, leaderboard: [] } satisfies LeaderboardMessage;
  picks = [pick(3, 10), pick(2, 10)];
  send(scored);
  await expect(page.getByText('Spot on! +10 points')).toBeVisible();
  await expect(page.getByText('2 right in a row!')).toBeVisible();
  await expect(page.locator('.streak')).toHaveText('2 exactly right in a row');

  picks = [pick(4, null), ...picks];
  await page.reload();
  await expect(page.locator('.ball').first()).toBeVisible();
  await page.getByRole('tab', { name: 'Predict' }).click();
  await expect(page.locator('.picks li')).toHaveCount(3);
  await page.getByRole('tab', { name: 'Live' }).click();
  picks = [pick(4, 0), ...picks.slice(1)];
  send(scored);
  await expect(page.getByText('Not this time')).toBeVisible();
  await expect(page.getByText('Next chance: over 5.')).toBeVisible();
  await page.getByRole('button', { name: 'Pick', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'How many runs in over 5?' })).toBeVisible();
  // The tab stays open when the message has gone.
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'Next chance' })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Predict' })).toHaveAttribute('aria-selected', 'true');
});
