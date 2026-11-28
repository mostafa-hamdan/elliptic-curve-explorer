/**
 * Browser tests for accounts: signing up (with the strength meter and recovery codes),
 * signing in and out, wrong passwords, two-factor authentication with a real TOTP code,
 * recovering a lost password, saving curves and points, the history with one-click
 * reload, the Security center, and deleting the account.
 */
import type { Page } from '@playwright/test';
import { Secret, TOTP } from 'otpauth';
import { expect, openExplorer, openTab, test, typeSecret } from './fixtures.ts';

const PASSWORD = 'Chord-tangent-reflect-23';

/** A fresh email for each test, so tests never share an account. */
function newEmail(label: string): string {
  return `${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

/** Create an account through the sign-up page and return its recovery codes. */
async function signUp(page: Page, email: string, password = PASSWORD): Promise<string[]> {
  await page.goto('/signup');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Type the password again').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByTestId('recovery-codes')).toBeVisible();
  const codes = await page.getByTestId('recovery-codes').locator('li').allTextContents();
  await page.getByLabel('I have saved my recovery codes somewhere safe.').check();
  await page.getByRole('button', { name: 'Continue to my account' }).click();
  await expect(page.getByTestId('account-email')).toContainText(email);
  return codes;
}

/** Sign in through the sign-in page (without a second factor). */
async function signIn(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.goto('/signin');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/** The code an authenticator app would show now (or one step later). */
function totp(secret: string, offsetSeconds = 0): string {
  return new TOTP({ secret: Secret.fromBase32(secret), digits: 6, period: 30 }).generate({
    timestamp: Date.now() + offsetSeconds * 1000,
  });
}

test.describe('accounts', () => {
  test('sign up with the meter, see ten recovery codes, sign out and in again', async ({
    page,
  }) => {
    const email = newEmail('signup');
    await page.goto('/');
    await page.getByRole('link', { name: 'Sign in / Create account' }).click();
    await page.getByRole('link', { name: 'Create an account' }).click();

    // The meter refuses a weak password and the form explains why.
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill('password1234');
    await expect(page.getByTestId('password-meter')).toContainText('Not accepted');
    await page.getByLabel('Type the password again').fill('password1234');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByTestId('signup-error')).toContainText('most common passwords');

    await page.getByLabel('Password', { exact: true }).fill('aaaaaasassdd');
    await expect(page.getByTestId('password-meter')).toContainText('Not accepted');
    await expect(page.getByTestId('password-meter')).toContainText('only 3 different characters');

    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await expect(page.getByTestId('password-meter')).toContainText(/Strong|Very strong/);
    await page.getByLabel('Type the password again').fill('something else entirely');
    await expect(page.getByText('The two passwords are not the same.').first()).toBeVisible();
    await page.getByLabel('Type the password again').fill(PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();

    const codes = page.getByTestId('recovery-codes').locator('li');
    await expect(codes).toHaveCount(10);
    await expect(page.getByRole('button', { name: 'Continue to my account' })).toBeDisabled();
    await page.getByLabel('I have saved my recovery codes somewhere safe.').check();
    await page.getByRole('button', { name: 'Continue to my account' }).click();
    await expect(page.getByTestId('account-email')).toContainText(email);
    await expect(page.getByTestId('account-button')).toBeVisible();

    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();

    await signIn(page, email);
    await expect(page.getByTestId('account-email')).toContainText(email);
  });

  test('a wrong password gets one plain message', async ({ page }) => {
    await signIn(page, newEmail('nobody'), 'Wrong-password-123');
    await expect(page.getByTestId('signin-error')).toHaveText('Wrong email or password.');
  });

  test('two-factor authentication with an authenticator code', async ({ page, browser }) => {
    const email = newEmail('twofactor');
    await signUp(page, email);
    await page.getByRole('tab', { name: 'Security' }).click();
    await page.getByRole('button', { name: 'Turn on two-factor authentication' }).click();
    await expect(page.getByTestId('totp-qr')).toBeVisible();
    const secret = (await page.getByTestId('totp-secret').textContent())!.trim();

    await page.getByLabel('2. Type the 6-digit code the app shows').fill('000000');
    await page.getByRole('button', { name: 'Confirm and turn on' }).click();
    await expect(page.getByTestId('twofactor-notice')).toContainText('not right');
    await page.getByLabel('2. Type the 6-digit code the app shows').fill(totp(secret));
    await page.getByRole('button', { name: 'Confirm and turn on' }).click();
    await expect(page.getByTestId('twofactor-notice')).toContainText(
      'Two-factor authentication is on',
    );

    // A second browser must now give the code as well.
    const other = await browser.newContext();
    const second = await other.newPage();
    await second.addInitScript(() => window.localStorage.setItem('oncurve.tourDone', '1'));
    await signIn(second, email);
    await expect(second.getByTestId('signin-code')).toBeVisible();
    await second.getByTestId('signin-code').fill(totp(secret, 30));
    await second.getByRole('button', { name: 'Check the code and sign in' }).click();
    await expect(second.getByTestId('account-email')).toContainText(email);

    // The first browser sees both sessions and the sign-ins in the activity list.
    await page.reload();
    await page.getByRole('tab', { name: 'Security' }).click();
    await expect(page.getByTestId('sessions-list').locator('li')).toHaveCount(2);
    await expect(page.getByTestId('activity-list')).toContainText(
      'Two-factor authentication turned on',
    );
    await other.close();
  });

  test('a recovery code resets a lost password', async ({ page }) => {
    const email = newEmail('recover');
    const codes = await signUp(page, email);
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();

    await page.goto('/recover');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Recovery code').fill('AAAAA-BBBBB');
    await page.getByLabel('New password').fill('A-completely-new-secret-77');
    await page.getByRole('button', { name: 'Set the new password' }).click();
    await expect(page.getByTestId('recover-error')).toHaveText(
      'That email and recovery code do not match.',
    );

    await page.getByLabel('Recovery code').fill(codes[0]!);
    await page.getByRole('button', { name: 'Set the new password' }).click();
    await expect(page.getByText('Your password was reset')).toBeVisible();

    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await signIn(page, email, 'A-completely-new-secret-77');
    await expect(page.getByTestId('account-email')).toContainText(email);
  });

  test('saves a curve and a point, records history, and loads them back', async ({ page }) => {
    await signUp(page, newEmail('work'));
    await openExplorer(page);

    await page.getByRole('button', { name: 'Save curve' }).click();
    const dialog = page.getByTestId('save-dialog');
    await expect(dialog.getByLabel('Name')).toHaveValue('E23(1, 1)');
    await dialog.getByLabel('Name').fill('<b>My classroom curve</b>');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();

    await openTab(page, 'Add points');
    await page.getByTestId('add-p-card').getByRole('button', { name: 'Save point' }).click();
    await page.getByTestId('save-dialog').getByRole('button', { name: 'Save' }).click();
    await page.getByRole('button', { name: 'Calculate P + Q' }).click();
    await openTab(page, 'Multiply');
    await page.getByRole('button', { name: 'Calculate kP' }).click();

    await page.getByTestId('account-button').click();
    const saved = page.getByTestId('saved-list');
    // The name is shown exactly as typed: as text, not as markup.
    await expect(saved).toContainText('<b>My classroom curve</b>');
    await expect(saved).toContainText('P = (3, 10)');
    const history = page.getByTestId('history-list');
    await expect(history.locator('li')).toHaveCount(2);
    await expect(history.locator('li').first()).toContainText('(7, 12)');
    await expect(history.locator('li').nth(1)).toContainText('(17, 20)');

    // Change the curve, then load the addition back from the history.
    await page.goto('/explorer');
    await page.getByLabel('Example curves').selectOption({ label: 'E17(2, 2)' });
    await page.getByTestId('account-button').click();
    await history.locator('li').nth(1).getByRole('button', { name: 'Open' }).click();
    await expect(page.getByLabel('Prime p')).toHaveValue('23');
    await expect(page.getByRole('tab', { name: 'Add points' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByLabel('x of Q')).toHaveValue('9');

    // Delete a saved item and clear the history.
    await page.getByTestId('account-button').click();
    await saved.getByRole('button', { name: 'Delete <b>My classroom curve</b>' }).click();
    await expect(saved).not.toContainText('My classroom curve');
    await page.getByRole('button', { name: 'Clear history' }).click();
    await page.getByRole('button', { name: 'Yes, clear it' }).click();
    await expect(history).toContainText('Every calculation you make while signed in appears here.');
  });

  test('guests are sent to sign in from the account page', async ({ page }) => {
    await page.goto('/account');
    await expect(page).toHaveURL(/\/signin$/);
  });

  test('changes the password and deletes the account', async ({ page }) => {
    const email = newEmail('delete');
    await signUp(page, email);
    await page.getByRole('tab', { name: 'Security' }).click();

    const form = page.getByTestId('password-form');
    await typeSecret(form.getByLabel('Current password'), 'not-my-password-at-all');
    await form.getByLabel('New password').fill('Another-strong-secret-55');
    await form.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByTestId('password-notice')).toContainText(
      'current password is not right',
    );
    await typeSecret(form.getByLabel('Current password'), PASSWORD);
    await form.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByTestId('password-notice')).toContainText('Password changed');

    const remove = page.getByTestId('delete-form');
    await typeSecret(remove.getByLabel('Password', { exact: true }), 'Another-strong-secret-55');
    await remove.getByRole('button', { name: 'Delete my account' }).click();
    await expect(page.getByTestId('delete-notice')).toContainText('Tick the box');
    await remove
      .getByLabel('I understand that everything in this account will be deleted for good.')
      .check();
    await remove.getByRole('button', { name: 'Delete my account' }).click();
    // Back on the landing page, as a guest.
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('link', { name: 'Sign in / Create account' })).toBeVisible();

    await signIn(page, email, 'Another-strong-secret-55');
    await expect(page.getByTestId('signin-error')).toHaveText('Wrong email or password.');
  });

  test('the Security page explains every protection', async ({ page }) => {
    await page.goto('/security');
    await expect(page).toHaveTitle('Security · OnCurve');
    await expect(page.getByTestId('protections').locator('li')).toHaveCount(10);
    // The browser tests run with no AI key, so the page must say nothing leaves the server.
    await expect(page.getByTestId('ai-provider-note')).toHaveText(
      'AI mode is off on this server, so no questions leave it.',
    );
    await expect(page.getByText(/Argon2id/)).toBeVisible();
  });
});

test.describe('sensitive actions and password fields', () => {
  test('every password box starts hidden and Show reveals only that box', async ({ page }) => {
    for (const path of ['/signin', '/signup', '/recover']) {
      await page.goto(path);
      const boxes = page.locator('input[type="password"]');
      const count = await boxes.count();
      expect(count, path).toBeGreaterThan(0);
      if (count > 1) {
        await page.getByRole('button', { name: 'Show password' }).first().click();
        await expect(page.locator('input[type="password"]')).toHaveCount(count - 1);
        await page.getByRole('button', { name: 'Hide password' }).click();
      }
      await expect(page.locator('input[type="password"]')).toHaveCount(count);
    }
    // The right hints for password managers.
    await page.goto('/signup');
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute(
      'autocomplete',
      'new-password',
    );
    await page.goto('/signin');
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute(
      'autocomplete',
      'current-password',
    );
  });

  test('with 2FA on, changing the password needs a code, and the log updates at once', async ({
    page,
  }) => {
    const email = newEmail('sensitive');
    const codes = await signUp(page, email);
    await page.getByRole('tab', { name: 'Security' }).click();
    await page.getByRole('button', { name: 'Turn on two-factor authentication' }).click();
    const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
    await page.getByLabel('2. Type the 6-digit code the app shows').fill(totp(secret));
    await page.getByRole('button', { name: 'Confirm and turn on' }).click();
    await expect(page.getByTestId('twofactor-notice')).toContainText('is on');
    await expect(page.getByTestId('activity-list')).toContainText(
      'Two-factor authentication turned on',
    );

    const form = page.getByTestId('password-form');
    await typeSecret(form.getByLabel('Current password'), PASSWORD);
    await form.getByLabel('New password').fill('Another-strong-secret-55');
    await form.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByTestId('password-notice')).toContainText(
      'Type the code from your authenticator app',
    );
    await form.getByLabel('Code from your app, or a recovery code').fill(codes[0]!);
    await form.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByTestId('password-notice')).toContainText('Password changed');
    await expect(page.getByTestId('activity-list')).toContainText('Password changed');
    // The boxes are emptied and hidden again.
    await expect(form.getByLabel('New password')).toHaveValue('');
    await expect(form.getByLabel('New password')).toHaveAttribute('type', 'password');
  });
});

test.describe('password boxes (B1)', () => {
  test('Show re-hides on leaving the box, after sending the form and after 30 seconds', async ({
    page,
  }) => {
    await page.clock.install();
    await page.goto('/signup');
    const box = page.getByLabel('Password', { exact: true });
    await box.fill('tangent chord mirror orbit');
    await expect(box).toHaveAttribute('type', 'password');

    // Show reveals only this box; leaving it masks it again.
    await page.getByRole('button', { name: 'Show password' }).first().click();
    await expect(box).toHaveAttribute('type', 'text');
    await expect(page.getByLabel('Type the password again')).toHaveAttribute('type', 'password');
    await page.getByLabel('Email').click();
    await expect(box).toHaveAttribute('type', 'password');

    // After 30 seconds it is masked even if the focus never moves.
    await page.getByRole('button', { name: 'Show password' }).first().click();
    await expect(box).toHaveAttribute('type', 'text');
    await page.clock.runFor(31_000);
    await expect(box).toHaveAttribute('type', 'password');

    // Sending the form masks it as well.
    await page.getByRole('button', { name: 'Show password' }).first().click();
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(box).toHaveAttribute('type', 'password');
  });

  test('the Security tab never lets the browser fill a password, and forgets typed ones', async ({
    page,
  }) => {
    await signUp(page, newEmail('autofill'));
    await page.getByRole('tab', { name: 'Security' }).click();
    const center = page.getByTestId('security-center');
    const boxes = center.locator('input[type="password"]');
    expect(await boxes.count()).toBeGreaterThan(0);
    for (const box of await boxes.all()) {
      await expect(box).toHaveValue('');
      // A new password may be suggested by a password manager; the current one must never
      // be filled in: no autofill, and read-only until someone clicks it.
      if ((await box.getAttribute('autocomplete')) === 'new-password') continue;
      await expect(box).toHaveAttribute('autocomplete', 'off');
      await expect(box).toHaveAttribute('readonly', '');
    }
    // No hidden username box that would make the browser treat this as a sign-in form.
    await expect(center.locator('input[autocomplete="username"]')).toHaveCount(0);

    // A typed password does not survive a switch to another tab and back.
    const current = page.getByTestId('password-form').getByLabel('Current password');
    await typeSecret(current, PASSWORD);
    await page.getByRole('tab', { name: 'My work' }).click();
    await page.getByRole('tab', { name: 'Security' }).click();
    await expect(page.getByTestId('password-form').getByLabel('Current password')).toHaveValue('');
  });
});
