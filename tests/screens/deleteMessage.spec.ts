import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page, type WebSocketRoute } from '@playwright/test';
import { skipOpening } from './pretendMatch.ts';

/** Opens the chat on a phone of their own. `prepare` runs before the page loads. */
async function openChat(browser: Browser, prepare?: (page: Page) => Promise<void>): Promise<Page> {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await prepare?.(page);
  await skipOpening(page);
  await page.goto('/');
  await expect(page.locator('.ball').first()).toBeVisible();
  await page.getByRole('tab', { name: 'Chat' }).click();
  return page;
}

async function say(page: Page, text: string) {
  await page.getByLabel('Your message').fill(text);
  await page.keyboard.press('Enter');
  await expect(page.getByText(text)).toHaveCount(1);
  await expect(page.getByText('Sending…')).toBeHidden();
}

test('the admin deletes a message, and it leaves every screen', async ({ browser }) => {
  // Mona loses her connection while the message is deleted, so she never gets the notice.
  let isOffline = false;
  const connections: WebSocketRoute[] = [];
  const [fan, admin, mona] = await Promise.all([
    openChat(browser),
    openChat(browser),
    openChat(browser, (page) =>
      page.routeWebSocket('**/ws**', (socket) => {
        if (isOffline) return void socket.close();
        socket.connectToServer();
        connections.push(socket);
      }),
    ),
  ]);

  await fan.getByRole('button', { name: 'Log in' }).first().click();
  await fan.getByRole('button', { name: 'Create an account' }).click();
  await fan.getByLabel('Your name').fill('Asha');
  await fan.getByLabel('Email').fill(`${crypto.randomUUID()}@example.com`);
  await fan.getByLabel('Password').fill('a-test-password');
  await fan.getByRole('button', { name: 'Sign up' }).click();
  await expect(fan.getByRole('button', { name: 'Log out' })).toBeVisible();

  await admin.getByRole('button', { name: 'Log in' }).first().click();
  const dialog = admin.getByRole('dialog');
  await dialog.getByLabel('Email').fill(process.env.TEST_ADMIN_EMAIL!);
  await dialog.getByLabel('Password').fill(process.env.TEST_ADMIN_PASSWORD!);
  await admin.keyboard.press('Enter');
  await expect(admin.getByRole('button', { name: 'Log out' })).toBeVisible();

  const bad = `Slipped through ${crypto.randomUUID()}`;
  const good = `Good over ${crypto.randomUUID()}`;
  await say(fan, bad);
  await say(fan, good);
  for (const page of [admin, mona]) await expect(page.getByText(good)).toBeVisible();
  // Only the writer and the admin are offered it.
  const ofFan = (page: Page) => page.getByRole('listitem').filter({ hasText: bad }).getByRole('button');
  await expect(ofFan(fan)).toHaveAccessibleName('Delete my message');
  await expect(ofFan(mona)).toHaveCount(0);

  isOffline = true;
  await connections[0].close();
  await expect(mona.getByText('Reconnecting…')).toBeVisible();

  const message = admin.getByRole('listitem').filter({ hasText: bad });
  await message.getByRole('button', { name: 'Delete message from Asha' }).click();
  await expect(message.getByRole('button', { name: 'Keep' })).toBeFocused();
  const { violations } = await new AxeBuilder({ page: admin }).analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes[0].html])).toEqual([]);
  await message.getByRole('button', { name: 'Keep' }).click();
  await expect(message).toBeVisible();
  await message.getByRole('button', { name: 'Delete message from Asha' }).click();
  await message.getByRole('button', { name: 'Delete', exact: true }).click();

  for (const page of [admin, fan]) {
    await expect(page.getByText(bad)).toHaveCount(0);
    await expect(page.getByText(good)).toBeVisible();
  }
  await expect(mona.getByText(bad)).toBeVisible();
  isOffline = false;
  await expect(mona.getByText(bad)).toHaveCount(0, { timeout: 15_000 });
  await expect(mona.getByText(good)).toBeVisible();
  await Promise.all([fan, admin, mona].map((page) => page.context().close()));
});
