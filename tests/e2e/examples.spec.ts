/**
 * Browser tests for the example curves and the two buttons that start again: "Reset to
 * example" works every time it is pressed (in every tab, after calculating, after changing
 * examples and after typing custom values), "Clear all" likewise, the menu shows "Custom
 * curve" only as a label, and every lecture example loads the slide's result in one click.
 */
import {
  choosePreset,
  expect,
  findAllPoints,
  openExplorer,
  openTab,
  setCurve,
  test,
} from './fixtures.ts';
import type { Page } from '@playwright/test';

/** Press Reset and check that the example's values are back and no result is left. */
async function resetAndCheck(page: Page, p: string, x: string) {
  await page.getByRole('button', { name: 'Reset to example' }).click();
  await expect(page.getByLabel('Prime p')).toHaveValue(p);
  await expect(page.getByTestId('points-result')).toHaveCount(0);
  await expect(page.getByTestId('add-result')).toHaveCount(0);
  await expect(page.getByTestId('multiply-result')).toHaveCount(0);
  if (x) {
    // The tabs share P; whichever tab is open shows it.
    const box = page.getByLabel('x of P');
    if (await box.count()) await expect(box).toHaveValue(x);
  }
}

test.describe('Reset to example', () => {
  test('works again and again on the All points tab', async ({ page }) => {
    await openExplorer(page);
    for (let round = 0; round < 3; round += 1) {
      await findAllPoints(page);
      await expect(page.getByTestId('points-total')).toHaveText('28');
      await resetAndCheck(page, '23', '');
      await expect(page.getByTestId('points-idle')).toBeVisible();
    }
    // Pressing it twice in a row with nothing to undo is harmless.
    await resetAndCheck(page, '23', '');
    await resetAndCheck(page, '23', '');
  });

  test('works again and again on the Add points tab', async ({ page }) => {
    await openExplorer(page);
    await openTab(page, 'Add points');
    for (let round = 0; round < 3; round += 1) {
      await page.getByLabel('x of P').fill('0');
      await page.getByLabel('y of P').fill('1');
      await page.getByRole('button', { name: 'Calculate P + Q' }).click();
      await expect(page.getByTestId('add-result')).toBeVisible();
      await resetAndCheck(page, '23', '3');
      await expect(page.getByLabel('y of P')).toHaveValue('10');
    }
  });

  test('works again and again on the Multiply tab', async ({ page }) => {
    await openExplorer(page);
    await openTab(page, 'Multiply');
    for (let round = 0; round < 3; round += 1) {
      await page.getByLabel('k', { exact: true }).fill('13');
      await page.getByRole('button', { name: 'Calculate kP' }).click();
      await expect(page.getByTestId('multiply-result')).toBeVisible();
      await resetAndCheck(page, '23', '3');
      await expect(page.getByLabel('k', { exact: true })).toHaveValue('2');
    }
  });

  test('returns to the example chosen last, also after editing and typing custom values', async ({
    page,
  }) => {
    await openExplorer(page);
    await choosePreset(page, 'E17(2, 2)');
    await findAllPoints(page);
    await resetAndCheck(page, '17', '');
    await resetAndCheck(page, '17', '');

    // Edited values of that example, then a fully custom curve.
    await page.getByLabel('Coefficient b').fill('5');
    await resetAndCheck(page, '17', '');
    await setCurve(page, '29', '4', '20');
    await expect(page.getByLabel('Example curves')).toHaveValue('');
    await findAllPoints(page);
    await resetAndCheck(page, '17', '');
    await expect(page.getByLabel('Coefficient b')).toHaveValue('2');

    // Another example becomes the one Reset returns to.
    await choosePreset(page, 'E97(2, 3)');
    await page.getByLabel('Prime p').fill('101');
    await resetAndCheck(page, '97', '');
  });
});

test.describe('Clear all', () => {
  test('empties everything every time, and Reset still brings the example back', async ({
    page,
  }) => {
    await openExplorer(page);
    for (const tab of ['All points', 'Add points', 'Multiply'] as const) {
      await openTab(page, tab);
      await page.getByRole('button', { name: 'Clear all' }).click();
      await page.getByRole('button', { name: 'Clear all' }).click();
      await expect(page.getByLabel('Prime p')).toHaveValue('');
      await expect(page.getByTestId('points-result')).toHaveCount(0);
      await resetAndCheck(page, '23', tab === 'All points' ? '' : '3');
    }
    await openTab(page, 'All points');
    await findAllPoints(page);
    await page.getByRole('button', { name: 'Clear all' }).click();
    await expect(page.getByTestId('points-result')).toHaveCount(0);
    await expect(page.getByTestId('points-empty')).toBeVisible();
  });
});

test.describe('the examples menu', () => {
  test('groups the examples and shows "Custom curve" only as a label', async ({ page }) => {
    await openExplorer(page);
    const menu = page.getByLabel('Example curves');
    await expect(menu.locator('optgroup')).toHaveCount(3);
    expect(
      await menu
        .locator('optgroup')
        .evaluateAll((groups) => groups.map((g) => g.getAttribute('label'))),
    ).toEqual(['From the lecture', 'From the textbook', 'Real-world curves']);
    // "Custom curve" cannot be chosen.
    await expect(menu.locator('option', { hasText: 'Custom curve' })).toBeDisabled();

    // It appears as the label when the values match no example…
    await page.getByLabel('Coefficient b').fill('4');
    await expect(menu).toHaveValue('');
    await expect(menu.locator('option:checked')).toHaveText('Custom curve');
    // …and the example comes back when they match one again, even written differently.
    await page.getByLabel('Coefficient b').fill('24');
    await expect(menu).toHaveValue('e23-1-1');
    await expect(page.getByTestId('preset-note')).toBeVisible();
  });

  test('each lecture example loads the slide’s result in one click', async ({ page }) => {
    await openExplorer(page);

    // The discrete logarithm example: Q = 9P.
    await choosePreset(page, 'E23(9, 17)');
    await openTab(page, 'Multiply');
    await page.getByRole('button', { name: 'Calculate kP' }).click();
    await expect(page.getByTestId('multiply-result')).toHaveText('(4, 5)');

    // The addition example on E5(4, 4).
    await choosePreset(page, 'E5(4, 4)');
    await openTab(page, 'Add points');
    await page.getByRole('button', { name: 'Calculate P + Q' }).click();
    await expect(page.getByTestId('add-result')).toHaveText('(4, 2)');

    // y² = x³ + 2x − 1 mod 5: six points and O.
    await choosePreset(page, 'E5(2, 4)');
    await expect(page.getByText('b ≡ 4 (mod p)', { exact: true })).toBeVisible();
    await openTab(page, 'All points');
    await findAllPoints(page);
    await expect(page.getByTestId('points-total')).toHaveText('7');

    // The encryption curve: G = (2, 22) has order 14 (14G = O).
    await choosePreset(page, 'E67(2, 3)');
    await openTab(page, 'Multiply');
    await page.getByLabel('k', { exact: true }).fill('14');
    await page.getByRole('button', { name: 'Calculate kP' }).click();
    await expect(page.getByTestId('multiply-result')).toHaveText('O');

    // The Koblitz curve and its point (51, 11).
    await choosePreset(page, 'E179(2, 7)');
    await openTab(page, 'Add points');
    await expect(page.getByTestId('add-p-status')).toContainText('On the curve');
    await expect(page.getByLabel('x of P')).toHaveValue('51');
  });
});
