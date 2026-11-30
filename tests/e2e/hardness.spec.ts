/**
 * Browser tests for the hard problem behind ECC and the key exchange built on it: finding
 * k from P and Q by trying (the lecture's E23(9, 17) example), the measured race between
 * double-and-add and repeated addition (measured on a small k, estimated in years on a
 * 256-bit one), and ECDH on the Encrypt page.
 */
import { choosePreset, expect, openExplorer, openTab, test } from './fixtures.ts';

test.describe('the discrete logarithm and ECDH (F)', () => {
  test('finds k = 9 on the lecture curve and times both ways of computing kP', async ({ page }) => {
    await openExplorer(page);
    await choosePreset(page, 'E23(9, 17)');
    await openTab(page, 'Multiply');
    const panel = page.getByTestId('backwards');
    await panel.getByRole('button', { name: /Going backwards/ }).click();
    await expect(panel.getByTestId('dlog-q')).toHaveValue('(4, 5)');
    await panel.getByTestId('dlog-find').click();
    await expect(panel.getByTestId('dlog-result')).toContainText('k = 9 found after 9 tries');
    await expect(panel.getByTestId('dlog-result')).toContainText('9P = (4, 5)');

    await panel.getByTestId('race-run').click();
    await expect(panel.getByTestId('race-slow')).toContainText('measured with all 8 additions');

    // A point that is not a multiple of P, or not on the curve, gets a clear answer.
    await panel.getByTestId('dlog-q').fill('(1, 1)');
    await panel.getByTestId('dlog-find').click();
    await expect(panel.getByRole('alert')).toContainText('not a point of this curve');
  });

  test('on P-256 the slow way is only estimated, in years', async ({ page }) => {
    await openExplorer(page);
    await choosePreset(page, 'NIST P-256');
    await openTab(page, 'Multiply');
    // A 256-bit k, as a real private key would be.
    await page.getByLabel('k', { exact: true }).fill('0x' + 'ab'.repeat(32));
    const panel = page.getByTestId('backwards');
    // Closed at first, to keep the tab short.
    await expect(panel.getByTestId('race-run')).toHaveCount(0);
    await panel.getByRole('button', { name: /Going backwards/ }).click();
    await panel.getByTestId('race-run').click();
    await expect(panel.getByTestId('race-slow')).toContainText('estimated from 20,000');
    await expect(panel.getByTestId('race-slow')).toContainText('years');
    await expect(panel.getByTestId('race-slow')).toContainText('256-bit k');
    await expect(panel.getByTestId('dlog-hopeless')).toContainText('years');
  });

  test('ECDH gives Alice and Bob the same point', async ({ page }) => {
    await page.goto('/encrypt');
    await page.getByRole('tab', { name: 'Key exchange' }).click();
    await expect(page).toHaveURL(/\/encrypt\/key-exchange$/);
    const card = page.getByTestId('ecdh');
    await card.getByRole('button', { name: 'Random secret for Alice' }).click();
    await card.getByRole('button', { name: 'Random secret for Bob' }).click();
    const alice = await card.getByTestId('ecdh-alice').textContent();
    expect(alice).toMatch(/^0[23][0-9a-f]{64}$/);
    await expect(card.getByTestId('ecdh-bob')).toHaveText(alice!);
    await expect(card.getByTestId('ecdh-verdict')).toContainText('the same point');
  });
});
