/**
 * Browser tests for the Encrypt page, as a guest: the lecture example in one click, round
 * trips in Quick mode on P-256 (Koblitz, any language) and on classroom curves (point
 * table), Koblitz's lecture example in Learn mode, the warnings for a base point whose
 * order is not prime, wrong keys and damaged ciphertexts, and privacy: no request made by
 * the page may carry the private key, the message or the decrypted text.
 */
import type { Page, Request } from '@playwright/test';
import { expect, test } from './fixtures.ts';

/** Open the page and choose a curve. */
async function openWith(page: Page, curve: string) {
  await page.goto('/encrypt');
  await page.getByLabel('Curve', { exact: true }).selectOption({ label: curve });
}

/** Type a message, encrypt, send to Bob and decrypt; return the decrypted text box. */
async function roundTrip(page: Page, message: string) {
  await page.getByLabel('Message', { exact: true }).fill(message);
  await page.getByRole('button', { name: 'Encrypt', exact: true }).click();
  await expect(page.getByTestId('ciphertext')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('send-to-bob').click();
  await page.getByRole('button', { name: 'Decrypt', exact: true }).click();
  return page.getByTestId('decrypted-text');
}

test.describe('the Encrypt page', () => {
  test('reproduces the lecture example in one click, with every step', async ({ page }) => {
    await page.goto('/encrypt');
    await page.getByTestId('lecture-example').click();
    const block = page.getByTestId('ciphertext');
    await expect(block).toHaveValue(/curve: p=67 a=2 b=3/);
    await expect(block).toHaveValue(/base: G=\(2,22\) n=14/);
    await expect(block).toHaveValue(/public key: PB=\(13,45\)/);
    await expect(block).toHaveValue(/1: C1=\(35,1\) C2=\(21,44\)/);
    await expect(page.getByTestId('decrypted-text')).toHaveText('(24, 26)');

    const steps = page.getByTestId('encryption-steps');
    await expect(steps).toContainText('C1 = kG = (35, 1)');
    await expect(steps).toContainText('kPB = (23, 25)');
    await expect(steps).toContainText('C2 = Pm + kPB = (21, 44)');
    await expect(page.getByTestId('decryption-steps')).toContainText('Pm = C2 − nB·C1 = (24, 26)');
    // The working opens on demand.
    await steps.getByRole('button', { name: /C2 = Pm \+ kPB/ }).click();
    await expect(steps.getByText('Which rule applies').first()).toBeVisible();
    // On this small curve the working starts with the chord-and-reflect picture mod 67.
    const picture = steps.getByTestId('encrypt-mod-line');
    await expect(picture).toBeVisible();
    await expect(picture.getByTestId('mod-sum')).toHaveText('(21, 44)');
    await expect(picture.getByText('C2 = Pm + kPB')).toBeVisible();
  });

  test('Quick mode on P-256: text in any language, there and back', async ({ page }) => {
    await page.goto('/encrypt');
    await expect(page.getByLabel('Curve', { exact: true })).toHaveValue('p256');
    await page.getByRole('button', { name: 'Generate' }).click();
    await expect(page.getByTestId('encrypt-PB')).toHaveText(/^0[23][0-9a-f]{64}$/);
    const message = 'Hello, ElGamal! Ça marche, مرحبا, 日本 🙂';
    const decrypted = await roundTrip(page, message);
    await expect(decrypted).toHaveText(message);
    // Large curves write points compressed.
    await expect(page.getByTestId('ciphertext')).toHaveValue(/C1=0[23][0-9a-f]{64} C2=0[23]/);
    await expect(page.getByTestId('ciphertext')).toHaveValue(/encoding: koblitz K=128 chunk=31/);
  });

  test('classroom curves use the point table, with the alphabet the curve can carry', async ({
    page,
  }) => {
    await openWith(page, 'E23(1, 1)');
    await expect(page.getByTestId('encoding-note')).toContainText('the capital letters A to Z');
    await page.getByRole('button', { name: 'Generate' }).click();
    await expect(await roundTrip(page, 'Hello world')).toHaveText('HELLO WORLD');

    await page.getByLabel('Message', { exact: true }).fill('PAY 10');
    await page.getByRole('button', { name: 'Encrypt', exact: true }).click();
    await expect(page.getByTestId('encrypt-error')).toContainText('Not allowed: "1", "0"');

    // E751 has more than 256 points: any text, as UTF-8 bytes.
    await page.getByLabel('Curve', { exact: true }).selectOption({ label: 'E751(−1, 188)' });
    await page.getByRole('button', { name: 'Generate' }).click();
    await expect(await roundTrip(page, 'PAY 10 € — été')).toHaveText('PAY 10 € — été');
  });

  test('Koblitz’s lecture example: m = 5 with K = 10 becomes (51, 11)', async ({ page }) => {
    await openWith(page, 'E179(2, 7)');
    await page.getByTestId('encrypt-mode').getByText('Learn', { exact: true }).click();
    await page.getByRole('button', { name: 'Generate' }).click();
    await page.getByTestId('message-kind').getByText('One point').click();
    await page.getByText('A number m (Koblitz)').click();
    await page.getByLabel('m', { exact: true }).fill('5');
    await page.getByRole('button', { name: 'Encrypt', exact: true }).click();
    const tries = page.getByTestId('koblitz-tries');
    await expect(tries).toContainText('j = 0: x = 50');
    await expect(tries).toContainText('not a square');
    await expect(tries).toContainText('j = 1: x = 51');
    await expect(tries).toContainText('Pm = (51, 11)');
    await page.getByTestId('send-to-bob').click();
    await page.getByRole('button', { name: 'Decrypt', exact: true }).click();
    await expect(page.getByTestId('decrypted-text')).toHaveText('5');
  });

  test('a base point of order 14 explains keys and k that send the message unencrypted', async ({
    page,
  }) => {
    await openWith(page, 'E67(2, 3)');
    await expect(page.getByTestId('encrypt-n')).toContainText('14');
    await expect(page.getByTestId('setting-warning')).toContainText(
      'only 13 possible private keys',
    );
    await page.getByLabel(/Bob's private key nB/).fill('7');
    await expect(page.getByTestId('key-warning')).toContainText('order only 2');
    await page.getByTestId('message-kind').getByText('One point').click();
    await page.getByLabel('x of Pm').fill('24');
    await page.getByLabel('y of Pm').fill('26');
    await page.getByText('Choose k myself').click();
    await page.getByLabel('k', { exact: true }).fill('2');
    await expect(page.getByTestId('k-warning')).toContainText('sent unencrypted');
    await page.getByRole('button', { name: 'Encrypt', exact: true }).click();
    await expect(page.getByTestId('exposed-warning')).toBeVisible();
    await expect(page.getByTestId('ciphertext')).toHaveValue(/C2=\(24,26\)/);
  });

  test('wrong keys and damaged ciphertexts get plain messages, never a crash', async ({ page }) => {
    await openWith(page, 'E751(−1, 188)');
    await page.getByLabel(/Bob's private key nB/).fill('5');
    await roundTrip(page, 'HELLO');
    const input = page.getByTestId('ciphertext-in');
    const good = await input.inputValue();

    await page.getByLabel(/^Private key nB/).fill('6');
    await page.getByRole('button', { name: 'Decrypt', exact: true }).click();
    await expect(page.getByTestId('wrong-key')).toBeVisible();
    await expect(
      page.getByTestId('decrypted-text').or(page.getByTestId('decode-problem')),
    ).not.toHaveText('HELLO');

    await page.getByLabel(/^Private key nB/).fill('5');
    for (const [damaged, message] of [
      ['hello', /not an OnCurve ciphertext/],
      [good.replace(/pairs: 5/, 'pairs: 7'), /says it has 7 pairs/],
      [good.replace(/C2=\(\d+,\d+\)/, 'C2=(1,2)'), /not a point of this curve/],
    ] as const) {
      await input.fill(damaged);
      await page.getByRole('button', { name: 'Decrypt', exact: true }).click();
      await expect(page.getByTestId('decrypt-error')).toContainText(message);
    }
  });

  test('works for guests and never sends the key, the message or the decrypted text', async ({
    page,
  }) => {
    const requests: Request[] = [];
    page.on('request', (request) => requests.push(request));
    await page.goto('/encrypt');
    await page.getByLabel('Curve', { exact: true }).selectOption({ label: 'E751(−1, 188)' });
    await page.getByLabel(/Bob's private key nB/).fill('613');
    const secretMessage = 'MEET AT NOON ZEBRA';
    await roundTrip(page, secretMessage);
    await expect(page.getByTestId('decrypted-text')).toHaveText(secretMessage);
    // Also with the assistant open on this page.
    await page.getByRole('button', { name: 'Assistant' }).click();
    await page.getByLabel('Your question').fill('What is EC ElGamal?');
    await page.getByLabel('Your question').press('Enter');
    await expect(page.getByTestId('assistant-answer')).toHaveCount(1);

    expect(requests.length).toBeGreaterThan(0);
    for (const request of requests) {
      const sent = `${request.url()} ${request.postData() ?? ''}`;
      for (const secret of ['613', secretMessage, 'ZEBRA']) {
        expect(sent, `${request.method()} ${request.url()}`).not.toContain(secret);
      }
    }
  });
});
