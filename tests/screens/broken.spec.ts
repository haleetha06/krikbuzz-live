import { expect, test } from '@playwright/test';
import { openAt, twoMatches } from './pretendMatch.ts';

const balls = twoMatches(1, 2);
const lastBall = balls.findLast(({ run }) => run === 1)!;

test.use({ serviceWorkers: 'block' });

test('a tab that breaks leaves the score and the other tabs working', async ({ page }) => {
  await page.route('**/ChatTab-*.js', (route) => route.abort());
  const { send } = await openAt(page, balls, balls[20]);
  await page.getByRole('tab', { name: 'Chat' }).click();
  await expect(page.getByRole('alert')).toContainText('This part isn’t working, but the score still is.');

  const next = balls[21];
  send(next);
  await expect(page.locator('.overs')).toContainText(next.score.overs);
  await expect(page.locator('.total')).toHaveText(`${next.score.runs}/${next.score.wickets}`);
  await page.getByRole('tab', { name: 'Ask' }).click();
  await expect(page.getByRole('textbox')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.unroute('**/ChatTab-*.js');
  await page.getByRole('tab', { name: 'Chat' }).click();
  await page.getByRole('button', { name: 'Reload' }).click();
  await page.locator('.ball').first().waitFor();
  await page.getByRole('tab', { name: 'Chat' }).click();
  await expect(page.getByRole('group', { name: 'Chats' })).toBeVisible();
});

test('a win card that breaks leaves the score and the feed', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('krikbuzz.team', JSON.stringify({ team: 'Harbour Kites' }));
    navigator.canShare = () => {
      throw new Error('Broken on purpose');
    };
  });
  const { send } = await openAt(page, balls, balls[lastBall.seq - 2]);
  send(lastBall);
  const card = page.getByRole('region', { name: 'Match result' });
  await expect(card).toBeVisible();
  await expect(card).toHaveCount(0); // It breaks when its picture is ready.
  send(balls[lastBall.seq]);
  await expect(page.locator('.overs')).toContainText('0.1');
  await expect(page.locator('.ball').first()).toBeInViewport({ ratio: 1 });
});

test('an ad that breaks goes away, and leaves the score and the feed', async ({ page }) => {
  await page.addInitScript(() => {
    const { showModal } = HTMLDialogElement.prototype;
    HTMLDialogElement.prototype.showModal = function () {
      showModal.call(this); // The ad is on the screen when it breaks.
      document.title = 'the ad opened';
      throw new Error('Broken on purpose');
    };
  });
  const { send } = await openAt(page, balls, balls[20]);
  await page.getByRole('button', { name: 'See a demo ad' }).click();
  await expect(page).toHaveTitle('the ad opened');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const next = balls[21];
  send(next);
  await expect(page.locator('.total')).toHaveText(`${next.score.runs}/${next.score.wickets}`);
  await expect(page.locator('.ball').first()).toContainText(next.commentary.text);
  // The page can be used again.
  await page.getByRole('tab', { name: 'Ask' }).click();
  await expect(page.getByRole('textbox')).toBeVisible();
});
