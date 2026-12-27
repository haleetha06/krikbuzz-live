import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page, type WebSocketRoute } from '@playwright/test';
import { skipOpening } from './pretendMatch.ts';

/** Opens the app on a phone of their own, signs up and goes to the chat. */
async function newFan(browser: Browser, name: string): Promise<Page> {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await skipOpening(page);
  await page.goto('/');
  await expect(page.locator('.ball').first()).toBeVisible();
  await page.getByRole('button', { name: 'Log in' }).first().click();
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(`${crypto.randomUUID()}@example.com`);
  await page.getByLabel('Password').fill('a-test-password');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
  await page.getByRole('tab', { name: 'Chat' }).click();
  return page;
}

const chats = (page: Page) => page.getByRole('group', { name: 'Chats' });
const chip = (page: Page, name: string) => chats(page).getByRole('button', { name, exact: true });

async function say(page: Page, text: string) {
  await page.getByLabel('Your message').fill(text);
  await page.keyboard.press('Enter');
  await expect(page.getByText('Sending…')).toBeHidden();
}

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes[0].html])).toEqual([]);
}

test('friends meet in a room with a code, and one leaves', async ({ browser }) => {
  const [asha, ravi] = await Promise.all([newFan(browser, 'Asha'), newFan(browser, 'Ravi')]);

  await chip(asha, '+ Room').click();
  await expectAccessible(asha);
  await asha.getByLabel('Make a room and get a code').fill('Hostel gang');
  await asha.keyboard.press('Enter');
  const code = (await asha.locator('.room-bar b').innerText()).match(/[A-Z2-9]{6}$/)![0];

  await chip(ravi, '+ Room').click();
  await ravi.getByLabel('Join your friends').fill('BCDFG');
  await ravi.keyboard.press('Enter');
  await expect(ravi.getByRole('alert').first()).toContainText('No room has this code');
  await ravi.getByLabel('Join your friends').fill(code.toLowerCase());
  await ravi.keyboard.press('Enter');
  await expect(ravi.locator('.room-bar')).toContainText('2 members');

  const text = `Only us ${crypto.randomUUID()}`;
  await say(asha, text);
  await expect(ravi.getByText(text)).toHaveCount(1);

  // Asha takes back a message, and it leaves Ravi's screen too.
  const slip = `Wrong room ${crypto.randomUUID()}`;
  await say(asha, slip);
  await expect(ravi.getByText(slip)).toBeVisible();
  await expect(ravi.getByRole('button', { name: /^Delete/ })).toHaveCount(0);
  const mine = asha.getByRole('listitem').filter({ hasText: slip });
  await mine.getByRole('button', { name: 'Delete my message' }).click();
  await expectAccessible(asha);
  await mine.getByRole('button', { name: 'Delete', exact: true }).click();
  for (const page of [asha, ravi]) {
    await expect(page.getByText(slip)).toHaveCount(0);
    await expect(page.getByText(text)).toBeVisible();
  }

  await say(ravi, 'you are an idiot');
  await expect(ravi.getByRole('alert')).toContainText('blocked');
  await expectAccessible(ravi);

  // Another tab and back is the same room. Everyone's chat does not have the message.
  await ravi.getByRole('tab', { name: 'Live' }).click();
  await ravi.getByRole('tab', { name: 'Chat' }).click();
  await expect(ravi.getByText(text)).toBeVisible();
  await chip(ravi, 'Everyone').click();
  await expect(ravi.getByLabel('Fan chat')).toBeVisible();
  await expect(ravi.getByText('Loading the chat…')).toBeHidden();
  await expect(ravi.getByText(text)).toHaveCount(0);

  await chip(ravi, 'Hostel gang').click();
  await ravi.getByRole('button', { name: 'Leave' }).click();
  await ravi.getByRole('button', { name: 'Stay' }).click();
  await ravi.getByRole('button', { name: 'Leave' }).click();
  await ravi.getByRole('group', { name: 'Leave this room?' }).getByRole('button', { name: 'Leave' }).click();
  await expect(chip(ravi, 'Hostel gang')).toHaveCount(0);
  await expect(chip(ravi, 'Everyone')).toHaveAttribute('aria-pressed', 'true');

  // Asha sees it at once, and still sees it when she comes back later.
  await expect(asha.getByText('Ravi left the room')).toHaveCount(1);
  await expect(asha.locator('.room-bar')).toContainText('1 member');
  await expectAccessible(asha);
  await asha.reload();
  await asha.getByRole('tab', { name: 'Chat' }).click();
  await chip(asha, 'Hostel gang').click();
  await expect(asha.getByText('Ravi left the room')).toHaveCount(1);
  await Promise.all([asha, ravi].map((page) => page.context().close()));
});

test('fans of a team have a room, and it comes back after a lost connection', async ({ browser }) => {
  const [asha, ravi] = await Promise.all([newFan(browser, 'Asha'), newFan(browser, 'Ravi')]);
  for (const page of [asha, ravi]) {
    await chip(page, '+ Room').click();
    await page.getByRole('group', { name: 'Your team' }).getByRole('button', { name: 'Harbour Kites' }).click();
    await page.getByRole('button', { name: 'Join Harbour Kites fans' }).click();
    await expect(chip(page, 'Harbour Kites fans')).toHaveAttribute('aria-pressed', 'true');
  }
  const connections: WebSocketRoute[] = [];
  await ravi.routeWebSocket('**/ws**', (socket) => {
    socket.connectToServer();
    connections.push(socket);
  });
  await ravi.reload();
  await ravi.getByRole('tab', { name: 'Chat' }).click();
  await chip(ravi, 'Harbour Kites fans').click();
  await expect(ravi.getByLabel('Your message')).toBeVisible();

  // The room has to be opened again on the new connection. This waits until the chat has loaded
  // again too, so the message below can only arrive live.
  const reloaded = ravi.waitForResponse(/\/api\/rooms\/.+\/chat/);
  await connections[0].close();
  await expect.poll(() => connections.length).toBe(2);
  await reloaded;
  await ravi.waitForLoadState('networkidle');
  const text = `Come on Kites ${crypto.randomUUID()}`;
  await say(asha, text);
  await expect(ravi.getByText(text)).toHaveCount(1);

  // The next person on this phone sees none of it.
  await ravi.getByRole('button', { name: 'Log out' }).click();
  await expect(chip(ravi, 'Harbour Kites fans')).toHaveCount(0);
  await expect(ravi.getByText(text)).toHaveCount(0);
  await chip(ravi, '+ Room').click();
  await expect(ravi.getByText('Chat with only your friends')).toBeVisible();
  await expectAccessible(ravi);
  await Promise.all([asha, ravi].map((page) => page.context().close()));
});
