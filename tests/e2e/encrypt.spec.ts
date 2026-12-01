/**
 * Browser tests for the Encrypt page, as a guest: the lecture example in one click, round
 * trips on P-256 (Koblitz, any language) and on classroom curves (point table), Koblitz's
 * lecture example with the steps shown, the four tabs and their addresses, the warnings for a base point whose
 * order is not prime, wrong keys and damaged ciphertexts, and privacy: no request made by
 * the page may carry the private key, the message or the decrypted text.
 */
import type { Page, Request } from '@playwright/test';
import { expect, test } from './fixtures.ts';

/** The "Show the steps" switch. */
const stepsSwitch = (page: Page) => page.getByRole('switch', { name: 'Show the steps' });

/** Open the page and choose a curve. */
async function openWith(page: Page, curve: string) {
  await page.goto('/encrypt');
  await page.getByLabel('Curve', { exact: true }).selectOption({ label: curve });
}

/** Type a message, encrypt, send to Bob and decrypt; return the decrypted text box. */
async function roundTrip(page: Page, message: string) {
  // A round trip ends on the Decrypt tab, so the next one starts by going back.
  await page.getByRole('tab', { name: 'Encrypt' }).click();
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

  test('on P-256: text in any language, there and back', async ({ page }) => {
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

    await page.getByRole('tab', { name: 'Encrypt' }).click();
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
    await page.getByText('Show the steps').click();
    await expect(stepsSwitch(page)).toBeChecked();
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
    await page.getByLabel(/Bob’s private key nB/).fill('7');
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
    await page.getByLabel(/Bob’s private key nB/).fill('5');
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
    await page.getByLabel(/Bob’s private key nB/).fill('613');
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

test.describe('the tampering lab (E), a Learn topic', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/learn/tampering-lab');
    await expect(page.getByTestId('tamper-lesson')).toContainText('ECDSA');
    await page.getByTestId('lab-send').click();
    await expect(page.getByTestId('lab-bob-reads')).toHaveText('PAY 10');
  });

  test('turns PAY 10 into PAY 90 without the key, and Bob gets no warning', async ({ page }) => {
    await page.getByTestId('lab-swap').click();
    await expect(page.getByTestId('lab-bob-reads')).toHaveText('PAY 90');
    await expect(page.getByTestId('lab-no-warning')).toBeVisible();
    await expect(page.getByTestId('lab-log')).toContainText('from “1” to “9”');
    await page.getByRole('button', { name: 'Undo Eve’s changes' }).click();
    await expect(page.getByTestId('lab-bob-reads')).toHaveText('PAY 10');
  });

  test('drops, repeats and reorders pairs', async ({ page }) => {
    await page.getByRole('button', { name: 'Repeat pair 5' }).click();
    await expect(page.getByTestId('lab-bob-reads')).toHaveText('PAY 110');
    await page.getByRole('button', { name: 'Drop pair 5' }).click();
    await page.getByRole('button', { name: 'Drop pair 5' }).click();
    await expect(page.getByTestId('lab-bob-reads')).toHaveText('PAY 0');
    await page.getByRole('button', { name: 'Move pair 5 up' }).click();
    await expect(page.getByTestId('lab-bob-reads')).toHaveText('PAY0 ');
  });

  test('edits a pair by hand and adds a point D to C2', async ({ page }) => {
    await page.getByRole('button', { name: 'Edit pair 1' }).click();
    await page.getByLabel('C2', { exact: true }).fill('(1, 1)');
    await page.getByRole('button', { name: 'Save' }).click();
    // (1, 1) is not on the curve, so the edit is refused with the reason.
    await expect(page.getByRole('alert')).toContainText('is not a point of this curve');
    await page.getByRole('button', { name: 'Cancel' }).click();

    await page.getByTestId('lab-shift').click();
    await expect(page.getByTestId('lab-bob-reads')).not.toHaveText('PAY 10');
    await expect(page.getByTestId('lab-log')).toContainText('to C2 of pair 1');
  });

  test('reads the whole message when one k was reused', async ({ page }) => {
    await expect(page.getByTestId('lab-one-k')).toHaveCount(0);
    await page.getByTestId('lab-send-one-k').click();
    await expect(page.getByTestId('lab-one-k')).toBeVisible();
    await page.getByTestId('lab-recover').click();
    await expect(page.getByTestId('lab-recovered')).toHaveText('Eve reads: PAY 10');
  });

  test('replaces the message with a forged one', async ({ page }) => {
    await page.getByTestId('lab-forge').click();
    await expect(page.getByTestId('lab-bob-reads')).toHaveText('PAY 99');
  });
});

test.describe('the working tool: encrypt, manipulate, decrypt without the steps', () => {
  test('changes a P-256 ciphertext without the key and shows both messages', async ({ page }) => {
    await page.goto('/encrypt');
    await expect(stepsSwitch(page)).not.toBeChecked();
    await page.getByRole('button', { name: 'Generate' }).click();
    const nB = await page.getByLabel('Bob’s private key nB').inputValue();
    await page.getByLabel('Message', { exact: true }).fill('PAY 10 to Bob');
    await page.getByRole('button', { name: 'Encrypt', exact: true }).click();
    await expect(page.getByTestId('ciphertext')).toBeVisible({ timeout: 30_000 });
    const original = await page.getByTestId('ciphertext').inputValue();

    await page.getByTestId('manipulate-this').click();
    await expect(page).toHaveURL(/\/encrypt\/manipulate$/);
    const tool = page.getByTestId('manipulate');
    await expect(tool.getByTestId('manipulate-pairs').locator('tbody tr')).toHaveCount(1);
    // One point holds a 31-byte chunk, so the attacker must know the whole chunk.
    await expect(tool.getByTestId('manipulate-content-note')).toContainText('the whole chunk');
    await tool.getByTestId('manipulate-known').fill('PAY 10 to Bob');
    await tool.getByTestId('manipulate-chosen').fill('PAY 100 to Bob');
    await tool.getByTestId('manipulate-replace').click();
    await expect(tool.getByTestId('manipulate-problem')).toContainText('same number of bytes');
    await tool.getByTestId('manipulate-chosen').fill('PAY 90 to Bob');
    await tool.getByTestId('manipulate-replace').click();
    await expect(tool.getByTestId('manipulate-problem')).toHaveCount(0);
    const changed = await tool.getByTestId('manipulate-output').inputValue();
    expect(changed).not.toBe(original);

    // One click decrypts both, side by side, with the change marked.
    await tool.getByTestId('manipulate-decrypt').click();
    await expect(tool.getByTestId('manipulate-before')).toHaveText('PAY 10 to Bob');
    await expect(tool.getByTestId('manipulate-after')).toHaveText('PAY 90 to Bob');
    await expect(tool.getByTestId('manipulate-after').locator('mark')).toHaveText('9');
    await expect(tool.getByTestId('manipulate-verdict')).toContainText('no warning');

    // The changed ciphertext, pasted into Decrypt, is accepted as if Alice wrote it.
    await page.getByRole('tab', { name: 'Decrypt' }).click();
    await page.getByTestId('ciphertext-in').fill(changed);
    await page.getByLabel(/^Private key nB/).fill(nB);
    await page.getByRole('button', { name: 'Decrypt', exact: true }).click();
    await expect(page.getByTestId('decrypted-text')).toHaveText('PAY 90 to Bob');

    // The steps were never shown.
    await expect(stepsSwitch(page)).not.toBeChecked();
    await expect(page.getByTestId('encryption-steps')).toHaveCount(0);
    await expect(page.getByTestId('decryption-steps')).toHaveCount(0);
  });

  test('drops, repeats, reorders and edits pairs of a pasted ciphertext', async ({ page }) => {
    await openWith(page, 'E179(2, 7)');
    await page.getByRole('button', { name: 'Generate' }).click();
    await page.getByLabel('Message', { exact: true }).fill('PAY 10');
    await page.getByRole('button', { name: 'Encrypt', exact: true }).click();
    const block = await page.getByTestId('ciphertext').inputValue();

    // Paste it into Manipulate, as someone who intercepted it would.
    await page.getByRole('tab', { name: 'Manipulate' }).click();
    const tool = page.getByTestId('manipulate');
    await tool.getByTestId('manipulate-source').fill(block);
    await tool.getByTestId('manipulate-load').click();
    await expect(tool.getByTestId('manipulate-content-note')).toContainText('one character');
    await tool.getByRole('button', { name: 'Repeat pair 5' }).click();
    await tool.getByRole('button', { name: 'Move pair 1 down' }).click();
    await tool.getByRole('button', { name: 'Drop pair 7' }).click();
    await expect(tool.getByTestId('manipulate-log')).toContainText('Dropped pair 7.');

    // Swap "1" for "9" in pair 5 as well, then decrypt both.
    await tool.getByLabel('Pair', { exact: true }).first().selectOption('4');
    await tool.getByTestId('manipulate-known').fill('1');
    await tool.getByTestId('manipulate-chosen').fill('9');
    await tool.getByTestId('manipulate-replace').click();
    await tool.getByTestId('manipulate-decrypt').click();
    await expect(tool.getByTestId('manipulate-before')).toHaveText('PAY 10');
    await expect(tool.getByTestId('manipulate-after')).toHaveText('APY 91');

    // A point that is not on the curve is refused, with the reason.
    await tool.getByRole('button', { name: 'Edit pair 1' }).click();
    await tool.getByLabel('C2', { exact: true }).fill('(1, 1)');
    await tool.getByRole('button', { name: 'Save' }).click();
    await expect(tool.getByRole('alert')).toContainText('not a point of this curve');
    await expect(page.getByTestId('encryption-steps')).toHaveCount(0);
  });

  test('on a phone the four tabs stay on one line, and the guided example is one click away', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/encrypt');
    const tabs = page.getByRole('tab');
    await expect(tabs).toHaveCount(4);
    const boxes = await tabs.evaluateAll((items) =>
      items.map((item) => item.getBoundingClientRect()),
    );
    expect(new Set(boxes.map((box) => Math.round(box.top))).size).toBe(1);
    for (const box of boxes) expect(box.height).toBeLessThanOrEqual(36);
    // Every tab fits: the row never has to scroll sideways.
    const row = page.getByRole('tablist');
    const fits = await row.evaluate((list) => list.scrollWidth <= list.clientWidth);
    expect(fits).toBe(true);
    // The short label on screen; the full name for screen readers.
    await expect(page.getByRole('tab', { name: 'Key exchange' })).toHaveText('ECDH', {
      useInnerText: true,
    });
    await page.getByRole('tab', { name: 'Manipulate' }).click();
    await page.getByTestId('manipulate-guided').click();
    await expect(page).toHaveURL(/\/learn\/tampering-lab$/);
    await expect(page.getByTestId('tamper-lab')).toBeVisible();
  });

  test('each tab has its own address', async ({ page }) => {
    for (const [part, tab, heading] of [
      ['manipulate', 'Manipulate', 'Manipulate a ciphertext'],
      ['decrypt', 'Decrypt', 'Decrypt'],
      ['key-exchange', 'Key exchange', 'Key exchange (ECDH)'],
    ] as const) {
      await page.goto(`/encrypt/${part}`);
      await expect(page.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
      await expect(
        page.getByRole('heading', { level: 2, name: heading, exact: true }),
      ).toBeVisible();
    }
    await page.goto('/encrypt/no-such-part');
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  });

  test('switching tabs keeps the work in each, and Back returns to the tab before', async ({
    page,
  }) => {
    await page.goto('/encrypt');
    await page.getByLabel('Message', { exact: true }).fill('Kept while away');
    await page.getByRole('tab', { name: 'Decrypt' }).click();
    await expect(page).toHaveURL(/\/encrypt\/decrypt$/);
    await page.getByTestId('ciphertext-in').fill('not yet a ciphertext');
    // The arrow keys move between tabs too.
    await page.getByRole('tab', { name: 'Decrypt' }).press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Key exchange' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.goBack();
    await expect(page).toHaveURL(/\/encrypt\/decrypt$/);
    await expect(page.getByTestId('ciphertext-in')).toHaveValue('not yet a ciphertext');
    await page.getByRole('tab', { name: 'Encrypt' }).click();
    await expect(page).toHaveURL(/\/encrypt$/);
    await expect(page.getByLabel('Message', { exact: true })).toHaveValue('Kept while away');
  });
});

test('the Learn topic "Encryption with ECC" shows the lecture example and opens the page', async ({
  page,
}) => {
  await page.goto('/learn/encryption-with-ecc');
  const topic = page.getByTestId('learn-topic');
  await expect(topic).toContainText('PB = nB·G');
  await expect(topic).toContainText('(13, 45)');
  await expect(topic).toContainText('(21, 44)');
  await expect(topic).toContainText('(24, 26)');
  await expect(topic).toContainText('(51, 11)');
  await page.getByRole('button', { name: 'Open the Encrypt page' }).click();
  await expect(page).toHaveURL(/\/encrypt$/);
  // The same example is worked out there, every step shown.
  await expect(stepsSwitch(page)).toBeChecked();
  await expect(page.getByTestId('encryption-steps')).toBeVisible();
  await page.getByRole('tab', { name: 'Decrypt' }).click();
  await expect(page.getByTestId('decryption-steps')).toBeVisible();
  // Reloading does not load the example again: the page opens as the plain tool.
  await page.reload();
  await expect(stepsSwitch(page)).not.toBeChecked();
  await expect(page.getByTestId('decryption-steps')).toHaveCount(0);
});

test('the tampering topic opens the full tool with "PAY 10" ready to change', async ({ page }) => {
  await page.goto('/learn/tampering-lab');
  await page.getByRole('button', { name: 'Try it in the tool' }).click();
  await expect(page).toHaveURL(/\/encrypt\/manipulate$/);
  const tool = page.getByTestId('manipulate');
  await expect(tool.getByTestId('manipulate-pairs').locator('tbody tr')).toHaveCount(6);
  await tool.getByTestId('manipulate-known').fill('1');
  await tool.getByTestId('manipulate-chosen').fill('9');
  await tool.getByLabel('Pair', { exact: true }).first().selectOption('4');
  await tool.getByTestId('manipulate-replace').click();
  await tool.getByTestId('manipulate-decrypt').click();
  await expect(tool.getByTestId('manipulate-before')).toHaveText('PAY 10');
  await expect(tool.getByTestId('manipulate-after')).toHaveText('PAY 90');
});
