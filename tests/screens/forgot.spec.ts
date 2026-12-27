import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { skipOpening } from './pretendMatch.ts';

// The server in these tests has no email script, so its answers about emails are pretend ones.
const canSend = (page: Page, isConfirmed: boolean | null = null) =>
  page.route('**/api/auth/email', (route) => route.fulfill({ json: { canSend: true, isConfirmed } }));
const button = (page: Page, name: string) =>
  page.getByRole('dialog').getByRole('button', { name, exact: true });

async function openLogIn(page: Page) {
  await skipOpening(page);
  await page.goto('/');
  await expect(page.locator('.ball').first()).toBeVisible();
  await page.getByRole('button', { name: 'Log in' }).first().click();
}

test('without an email script, nothing is offered', async ({ page }) => {
  const answered = page.waitForResponse('**/api/auth/email');
  await openLogIn(page);
  expect(await (await answered).json()).toEqual({ canSend: false, isConfirmed: null });
  await expect(button(page, 'Log in')).toBeVisible();
  await expect(button(page, 'Forgot password?')).toHaveCount(0);
});

test('a fan can ask for a link with the email they already typed', async ({ page }) => {
  await canSend(page);
  await page.route('**/api/auth/forgot', (route) => route.fulfill({ status: 202, json: { sent: true } }));
  await openLogIn(page);
  await page.getByLabel('Email').fill('asha@example.com');
  await button(page, 'Forgot password?').click();
  await expect(page.getByLabel('Email')).toHaveValue('asha@example.com');
  await expect(page.getByRole('textbox', { name: 'Password' })).toHaveCount(0);
  const { violations } = await new AxeBuilder({ page }).include('dialog').analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes[0].html])).toEqual([]);

  const asked = page.waitForRequest('**/api/auth/forgot');
  await button(page, 'Send me a link').click();
  expect((await asked).postDataJSON()).toEqual({ email: 'asha@example.com' });
  await expect(page.getByRole('dialog')).toContainText('If asha@example.com has an account, a link is on its way');
  await button(page, 'Back to log in').click();
  await expect(page.getByRole('textbox', { name: 'Password' })).toBeVisible();
});

test('the link opens the new password form, then the log-in form', async ({ page }) => {
  await canSend(page);
  await page.route('**/api/auth/reset', (route) => route.fulfill({ json: { changed: true } }));
  await page.goto('/#reset=a-token');
  await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
  expect(new URL(page.url()).hash).toBe(''); // So it can't be shared by accident.
  await page.getByRole('textbox', { name: 'Password' }).fill('square-cut-6');
  const saved = page.waitForRequest('**/api/auth/reset');
  await button(page, 'Save password').click();
  expect((await saved).postDataJSON()).toEqual({ password: 'square-cut-6', token: 'a-token' });
  await expect(page.getByRole('dialog')).toContainText('Your new password is saved');
  await expect(page.getByLabel('Email')).toBeFocused();
  // Closing it and opening it again is an ordinary log-in.
  await button(page, 'Not now').click();
  await page.getByRole('button', { name: 'Log in' }).first().click();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
});

test('logging in in another tab does not close the new password form', async ({ page, context }) => {
  await page.goto('/#reset=a-token');
  const other = await context.newPage();
  await skipOpening(other);
  await other.goto('/');
  const signUp = await page.request.post('/api/auth/signup', {
    data: { email: `${crypto.randomUUID()}@example.com`, password: 'square-cut-6', name: 'Asha' },
  });
  await other.evaluate((session) => localStorage.setItem('krikbuzz.session', session), await signUp.text());
  // The window covers the page, which hides the button from a screen reader but not from this test.
  await expect(page.getByRole('button', { name: 'Log out', includeHidden: true })).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
});

test('an old link is explained by the real server, with a way to get a new one', async ({ page }) => {
  await canSend(page);
  await page.goto('/#reset=made-up');
  await page.getByRole('textbox', { name: 'Password' }).fill('square-cut-6');
  await button(page, 'Save password').click();
  await expect(page.getByRole('alert')).toContainText('too old or was already used');
  await button(page, 'Send a new link').click();
  await expect(page.getByLabel('Email')).toBeFocused();
});

test('confirming an email is offered after signing up, below the score', async ({ page }) => {
  await canSend(page, false);
  await page.route('**/api/auth/confirm/send', (route) => route.fulfill({ status: 202, json: { sent: true } }));
  await openLogIn(page);
  await button(page, 'Create an account').click();
  await page.getByLabel('Your name').fill('Asha');
  await page.getByLabel('Email').fill(`${crypto.randomUUID()}@example.com`);
  await page.getByRole('textbox', { name: 'Password' }).fill('a-test-password');
  await button(page, 'Sign up').click();
  const offer = page.locator('[data-sonner-toast]', { hasText: 'Confirm your email' });
  await expect(offer).toBeVisible();
  await expect.poll(async () => {
    const [toast, total] = [await offer.boundingBox(), await page.locator('.total').boundingBox()];
    return toast!.y > total!.y + total!.height;
  }).toBe(true);
  await offer.getByRole('button', { name: 'Send link' }).click();
  await expect(page.getByText('Link sent. Look in spam too.')).toBeVisible();
});

test('the link in that email confirms it and shows the score', async ({ page }) => {
  await page.route('**/api/auth/confirm', (route) => route.fulfill({ json: { confirmed: true } }));
  await page.goto('/#confirm=a-token');
  await expect(page.getByText('Your email is confirmed')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(new URL(page.url()).hash).toBe('');
});
