import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { skipOpening } from './pretendMatch.ts';

const PASSWORD = 'a-test-password';
const newEmail = () => `${crypto.randomUUID()}@example.com`;
const inDialog = (page: Page, name: string) =>
  page.getByRole('dialog').getByRole('button', { name, exact: true });

async function openLogIn(page: Page) {
  await skipOpening(page);
  await page.goto('/');
  await expect(page.locator('.ball').first()).toBeVisible();
  await page.getByRole('button', { name: 'Log in' }).first().click();
}

/** Makes an account through the API, so the page itself is still logged out. */
async function makeAccount(page: Page) {
  const email = newEmail();
  const answer = await page.request.post('/api/auth/signup', {
    data: { email, password: PASSWORD, name: 'Asha' },
  });
  return { email, session: JSON.stringify(await answer.json()) };
}

/** What a phone holds after its log-in has run out: a token the server refuses. */
async function openWithOldLogIn(page: Page, session: string) {
  const old = JSON.stringify({ ...JSON.parse(session), token: 'ran-out' });
  await page.addInitScript((value) => {
    if (sessionStorage.getItem('opened')) return;
    sessionStorage.setItem('opened', 'yes');
    localStorage.setItem('krikbuzz.session', value);
  }, old);
  await skipOpening(page);
  await page.goto('/');
  await expect(page.locator('.ball').first()).toBeVisible();
}

test('someone with no account can sign up without typing everything again', async ({ page }) => {
  await openLogIn(page);
  const email = newEmail();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await inDialog(page, 'Log in').click();
  await expect(page.getByRole('alert')).toHaveText('Wrong email or password');

  await inDialog(page, 'Sign up with this email').click();
  await expect(page.getByLabel('Your name')).toBeFocused();
  await expect(page.getByLabel('Email')).toHaveValue(email);
  await expect(page.getByLabel('Password')).toHaveValue(PASSWORD);
  await page.keyboard.type('Asha');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
});

test('signing up with an email that is taken leads to logging in', async ({ page }) => {
  const { email } = await makeAccount(page);
  await openLogIn(page);
  await inDialog(page, 'Create an account').click();
  await page.getByLabel('Your name').fill('Asha');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await inDialog(page, 'Sign up').click();
  await expect(page.getByLabel('Email')).toHaveAccessibleDescription(/already exists/);

  await inDialog(page, 'Log in with this email').click();
  await expect(page.getByLabel('Password')).toBeFocused();
  // Changing back must not lose the name either.
  await inDialog(page, 'Create an account').click();
  await expect(page.getByLabel('Your name')).toHaveValue('Asha');
  await inDialog(page, 'I have an account').click();
  await inDialog(page, 'Log in').click();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
});

test('the password can be shown and hidden, and is hidden again when sent', async ({ page }) => {
  await openLogIn(page);
  const password = page.getByLabel('Password');
  await page.getByLabel('Email').fill(newEmail());
  await page.keyboard.press('Tab');
  await expect(password).toBeFocused();
  await password.fill(PASSWORD);
  await expect(password).toHaveAttribute('type', 'password');
  await inDialog(page, 'Show password').click();
  await expect(password).toHaveAttribute('type', 'text');
  // A phone's keyboard stays open only while the box keeps the focus.
  await expect(password).toBeFocused();
  await inDialog(page, 'Hide password').click();
  await expect(password).toHaveAttribute('type', 'password');

  await inDialog(page, 'Show password').click();
  await inDialog(page, 'Log in').click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(password).toHaveAttribute('type', 'password');
  await expect(password).toHaveValue(PASSWORD);
});

test('a log-in that ran out while away never covers the score, and says why later', async ({ page }) => {
  const { email, session } = await makeAccount(page);
  await openWithOldLogIn(page, session);
  await expect(page.getByRole('button', { name: 'Log in' }).first()).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: 'Log in' }).first().click();
  await expect(page.getByRole('dialog')).toContainText('your last log-in ran out');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await inDialog(page, 'Log in').click();
  await page.getByRole('button', { name: 'Log out' }).click();
  // The fan chose to log out this time, so there is nothing to explain.
  await page.getByRole('button', { name: 'Log in' }).first().click();
  await expect(page.getByRole('dialog')).not.toContainText('ran out');
});

test('a log-in that runs out on a pick leaves no old message after logging in', async ({ page }) => {
  const { email, session } = await makeAccount(page);
  let hasRunOut = false;
  await page.route('**/predictions', (route) =>
    hasRunOut ? route.fulfill({ status: 401, json: { error: 'Please log in' } }) : route.continue());
  await page.addInitScript((value) => localStorage.setItem('krikbuzz.session', value), session);
  await skipOpening(page);
  await page.goto('/');
  await page.getByRole('tab', { name: 'Predict' }).click();
  const bucket = page.getByRole('button', { name: '6–10 runs' });
  await expect(bucket).toBeEnabled();
  hasRunOut = true;
  await bucket.click();
  await expect(page.getByRole('dialog')).toContainText('your last log-in ran out');
  hasRunOut = false;
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await inDialog(page, 'Log in').click();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
  await expect(page.getByText('Please log in')).toHaveCount(0);
});

test('logging in or out in one tab does the same in the other', async ({ page, context }) => {
  const { session } = await makeAccount(page);
  await skipOpening(page);
  await page.goto('/');
  const other = await context.newPage();
  await skipOpening(other);
  await other.goto('/');
  await other.evaluate((value) => localStorage.setItem('krikbuzz.session', value), session);
  const logOut = page.getByRole('button', { name: 'Log out' });
  await expect(logOut).toBeVisible();
  await other.evaluate(() => localStorage.removeItem('krikbuzz.session'));
  await expect(logOut).toHaveCount(0);
});

test('logging in in one tab closes the log-in window in the other', async ({ page, context }) => {
  const { email } = await makeAccount(page);
  const other = await context.newPage();
  await openLogIn(page);
  await openLogIn(other);
  await other.getByLabel('Email').fill(email);
  await other.getByLabel('Password').fill(PASSWORD);
  await inDialog(other, 'Log in').click();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // The window still opens the next time it is needed.
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.getByRole('button', { name: 'Log in' }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('the log-in window works on a small phone with its keyboard open', async ({ page }) => {
  await openLogIn(page);
  await page.getByLabel('Email').fill(newEmail());
  await page.getByLabel('Password').fill(PASSWORD);
  await inDialog(page, 'Log in').click();
  await expect(inDialog(page, 'Sign up with this email')).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).include('dialog').analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes[0].html])).toEqual([]);

  await page.setViewportSize({ width: 360, height: 330 });
  await inDialog(page, 'Sign up with this email').click();
  await expect(page.getByLabel('Your name')).toBeInViewport({ ratio: 1 });
  await inDialog(page, 'Sign up').scrollIntoViewIfNeeded();
  await expect(inDialog(page, 'Sign up')).toBeInViewport({ ratio: 1 });
  const sideways = await page.getByRole('dialog').evaluate((box) => box.scrollWidth - box.clientWidth);
  expect(sideways).toBe(0);
});
