/**
 * Browser tests for the pictures: the interactive points plot (hover, click to choose,
 * zoom, drag), the multiples animation, and the Learn page with the real-number view.
 */
import type { Page } from '@playwright/test';
import {
  choosePreset,
  expect,
  findAllPoints,
  openExplorer,
  openTab,
  setCurve,
  test,
} from './fixtures.ts';

/** Same margins as the plot component. */
const MARGIN = { left: 44, right: 12, top: 12 };

/**
 * Where a field point is drawn on the page, for a plot showing the whole field.
 *
 * @param page - the page.
 * @param p - the size of the field.
 * @param x - the point's x.
 * @param y - the point's y.
 */
async function plotPosition(page: Page, p: number, x: number, y: number) {
  // Mouse moves do not scroll the page, so bring the plot into the window first.
  await page.getByTestId('points-plot').scrollIntoViewIfNeeded();
  const box = (await page.getByTestId('points-plot').boundingBox())!;
  const side = box.width - MARGIN.left - MARGIN.right;
  return {
    x: box.x + MARGIN.left + ((x + 0.5) / p) * side,
    y: box.y + MARGIN.top + side - ((y + 0.5) / p) * side,
  };
}

test.describe('interactive points plot', () => {
  test.beforeEach(async ({ page }) => {
    await openExplorer(page);
    await findAllPoints(page);
  });

  test('hovering a dot shows its coordinates', async ({ page }) => {
    const spot = await plotPosition(page, 23, 1, 7);
    await page.mouse.move(spot.x, spot.y);
    await expect(page.getByTestId('plot-tooltip')).toContainText('(1, 7)');
    await expect(page.getByTestId('plot-tooltip')).toContainText('click: use as P');
    // Away from every dot the tooltip disappears.
    const empty = await plotPosition(page, 23, 2, 2);
    await page.mouse.move(empty.x, empty.y);
    await expect(page.getByTestId('plot-tooltip')).toHaveCount(0);
  });

  test('clicking a dot chooses it as P, or as Q after switching', async ({ page }) => {
    const first = await plotPosition(page, 23, 1, 7);
    await page.mouse.click(first.x, first.y);
    await expect(page.getByTestId('selected-p')).toContainText('(1, 7)');

    await page.getByTestId('plot-pick-target').getByText('Q', { exact: true }).click();
    const second = await plotPosition(page, 23, 0, 22);
    await page.mouse.click(second.x, second.y);
    await expect(page.getByTestId('selected-q')).toContainText('(0, 22)');

    await openTab(page, 'Add points');
    await page.getByRole('button', { name: 'Calculate P + Q' }).click();
    await expect(page.getByTestId('add-result')).toHaveText('(17, 3)');
  });

  test('zooms in and out, drags the view, and goes back to the whole curve', async ({ page }) => {
    const plot = page.getByTestId('points-plot');
    await expect(page.getByRole('button', { name: 'Zoom out' })).toBeDisabled();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await expect(plot).toHaveAttribute('data-view', /^\d+,\d+,12$/);
    await expect(page.getByTestId('plot-range')).toBeVisible();

    const before = await plot.getAttribute('data-view');
    await plot.scrollIntoViewIfNeeded();
    const box = (await plot.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 - 120, { steps: 6 });
    await page.mouse.up();
    expect(await plot.getAttribute('data-view')).not.toBe(before);

    await page.getByRole('button', { name: 'Whole curve' }).click();
    await expect(plot).toHaveAttribute('data-view', '0,0,23');
    await expect(page.getByTestId('plot-range')).toHaveCount(0);
  });

  test('zooming into a large curve switches from density to single dots', async ({ page }) => {
    await setCurve(page, '1009', '2', '3');
    await findAllPoints(page);
    const plot = page.getByTestId('points-plot');
    await expect(plot).toHaveAttribute('data-mode', 'density');
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await expect(plot).toHaveAttribute('data-mode', 'scatter');
  });
});

test.describe('multiples animation', () => {
  test('runs P, 2P, 3P … to O and reports the order', async ({ page }) => {
    await openExplorer(page);
    await choosePreset(page, 'E17(2, 2)');
    await openTab(page, 'Multiply');
    await page.getByRole('button', { name: 'Animate multiples of P' }).click();
    const dialog = page.getByTestId('multiples-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('multiples-current')).toHaveText('1P = (5, 1)');

    await dialog.getByRole('button', { name: 'Pause' }).click();
    await dialog.getByRole('button', { name: 'Next multiple' }).click();
    await expect(dialog.getByTestId('multiples-current')).toHaveText('2P = (6, 3)');

    await dialog.getByText('Fast', { exact: true }).click();
    await dialog.getByRole('button', { name: 'Play' }).click();
    await expect(dialog.getByTestId('multiples-summary')).toContainText('P has order 19', {
      timeout: 10_000,
    });
    await expect(dialog.getByTestId('multiples-summary')).toContainText(
      'generates the whole group',
    );
    await expect(dialog.getByTestId('multiples-current')).toHaveText('19P = O');

    await dialog.getByRole('button', { name: 'Restart' }).click();
    await expect(dialog.getByTestId('multiples-current')).toHaveText(/^\dP = /);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('steps back and forth, jumps from the list, and labels the dots', async ({ page }) => {
    await openExplorer(page);
    await choosePreset(page, 'E17(2, 2)');
    await openTab(page, 'Multiply');
    await page.getByRole('button', { name: 'Animate multiples of P' }).click();
    const dialog = page.getByTestId('multiples-dialog');
    await dialog.getByRole('button', { name: 'Pause' }).click();
    await expect(dialog.getByRole('button', { name: 'Previous' })).toBeDisabled();

    // The list holds every multiple up to O; choosing one jumps straight to it.
    await expect(dialog.getByTestId('multiples-item')).toHaveCount(19);
    await dialog.getByTestId('multiples-item').filter({ hasText: '5P = (9, 16)' }).click();
    await expect(dialog.getByTestId('multiples-current')).toHaveText('5P = (9, 16)');
    await expect(dialog.getByTestId('multiples-label')).toHaveCount(5);
    await expect(dialog.getByTestId('multiples-label').last()).toHaveText('5P');

    await dialog.getByRole('button', { name: 'Previous' }).click();
    await expect(dialog.getByTestId('multiples-current')).toHaveText('4P = (3, 1)');
    await dialog.getByRole('button', { name: 'Next multiple' }).click();
    await expect(dialog.getByTestId('multiples-current')).toHaveText('5P = (9, 16)');
    await expect(dialog.getByText('they show the order of the walk')).toBeVisible();

    // Jumping to the last line finishes the walk at O.
    await dialog.getByTestId('multiples-item').last().click();
    await expect(dialog.getByTestId('multiples-summary')).toContainText('order 19');
  });

  test('a point of order 5 on E97(2, 3) and Lagrange’s theorem', async ({ page }) => {
    await openExplorer(page);
    await choosePreset(page, 'E97(2, 3)');
    await openTab(page, 'Multiply');
    await page.getByLabel('x of P').fill('3');
    await page.getByLabel('y of P').fill('6');
    await page.getByRole('button', { name: 'Animate multiples of P' }).click();
    const dialog = page.getByTestId('multiples-dialog');
    await dialog.getByText('Fast', { exact: true }).click();
    await expect(dialog.getByTestId('multiples-summary')).toContainText('order 5', {
      timeout: 10_000,
    });
    await expect(dialog.getByTestId('multiples-summary')).toContainText('100 points');
  });

  test('is unavailable while P is not on the curve', async ({ page }) => {
    await openExplorer(page);
    await openTab(page, 'Multiply');
    await page.getByLabel('y of P').fill('11');
    await expect(page.getByRole('button', { name: 'Animate multiples of P' })).toBeDisabled();
  });
});

test.describe('Learn pictures', () => {
  test('shows the real-number picture and the mod p picture with engine numbers', async ({
    page,
  }) => {
    await page.goto('/learn/point-addition');
    await expect(page).toHaveTitle('Adding points · OnCurve');
    await expect(page.getByTestId('real-curve')).toBeVisible();
    await expect(page.getByTestId('mod-sum')).toHaveText('(17, 20)');

    // Choosing other points mod p updates the sum.
    await page.getByLabel('Q', { exact: true }).selectOption({ label: '(3, 10)' });
    await expect(page.getByTestId('mod-sum')).toHaveText('(7, 12)');

    // Doubling over the real numbers.
    const before = await page.getByTestId('real-sum').textContent();
    await page.getByTestId('real-curve').getByText('2P', { exact: true }).click();
    await expect(page.getByTestId('real-sum')).not.toHaveText(before ?? '');

    // The key exchange table agrees with itself: both sides get the same secret.
    await page.goto('/learn/key-exchange');
    const row = page.getByTestId('ecdh-example').locator('tbody tr').last();
    const cells = await row.locator('td').allTextContents();
    expect(cells[1]?.split('=').pop()?.trim()).toBe(cells[2]?.split('=').pop()?.trim());
  });
});

test.describe('real-number view and the line mod p (C)', () => {
  test('the Explorer draws the curve over the reals, with the lecture example', async ({
    page,
  }) => {
    await openExplorer(page);
    await findAllPoints(page);
    await page.getByText('Real numbers', { exact: true }).click();
    const real = page.getByTestId('explorer-real');
    await expect(real).toBeVisible();
    // E23(1, 1) is drawn as y² = x³ + x + 1.
    await expect(real.getByTestId('real-a')).toHaveValue('1');
    await expect(real.getByTestId('real-b')).toHaveValue('1');

    await real.getByTestId('real-lecture').click();
    await expect(real.getByTestId('real-p')).toHaveText('(2, 9)');
    await expect(real.getByTestId('real-q')).toHaveText('(3, 10)');
    await expect(real.getByTestId('real-lambda')).toHaveText('1');
    await expect(real.getByTestId('real-sum')).toHaveText('(−4, −3)');

    await real.getByTestId('real-double-r').click();
    await expect(real.getByTestId('real-p')).toHaveText('(−4, −3)');
    await expect(real.getByTestId('real-lambda')).toHaveText('−8');
    await expect(real.getByTestId('real-sum')).toHaveText('(72, 611)');
    // The window was fitted, so nothing is outside it.
    await expect(real.getByTestId('real-outside')).toHaveCount(0);
  });

  test('P can be dragged along the curve, and P + (−P) gives a vertical line to O', async ({
    page,
  }) => {
    await page.goto('/learn/point-addition');
    const real = page.getByTestId('real-curve');
    await real.scrollIntoViewIfNeeded();
    const before = await real.getByTestId('real-p').textContent();
    const handle = (await real.getByTestId('real-handle-p').boundingBox())!;
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(handle.x + handle.width / 2 + 60, handle.y + handle.height / 2, {
      steps: 5,
    });
    await page.mouse.up();
    await expect(real.getByTestId('real-p')).not.toHaveText(before ?? '');

    // Same x for P and Q, opposite halves: the sum is O.
    await real.getByLabel('x of P').fill('1');
    await real.getByLabel('x of Q').fill('1');
    await real.getByLabel('Q below the x-axis').check();
    await expect(real.getByTestId('real-sum')).toHaveText('O');
    await expect(real.getByText('meets the curve again at O')).toBeVisible();
  });

  test('the Add tab draws the line mod p through P, Q and −R, and can hide it', async ({
    page,
  }) => {
    await openExplorer(page);
    await openTab(page, 'Add points');
    await page.getByRole('button', { name: 'Calculate P + Q' }).click();
    const picture = page.getByTestId('add-mod-line');
    // On E23(1, 1), the line through (3, 10) and (9, 7) is y ≡ 11x + 0 (mod 23).
    await expect(picture.getByTestId('add-mod-line-equation')).toHaveText('y ≡ 11x + 0');
    await expect(picture.getByTestId('mod-sum')).toHaveText('(17, 20)');
    const lines = picture.locator('svg circle.stroke-primary');
    await expect(lines).toHaveCount(23);
    await picture.getByLabel('Show the line').uncheck();
    await expect(lines).toHaveCount(0);
  });

  test('a 256-bit curve shows its shape rescaled and no line mod p', async ({ page }) => {
    await openExplorer(page);
    await choosePreset(page, 'NIST P-256');
    await expect(page.getByTestId('points-limit')).toBeVisible();
    const real = page.getByTestId('explorer-real');
    await expect(real.getByTestId('real-rescaled')).toContainText('not the curve’s points');
    await openTab(page, 'Add points');
    await page.getByRole('button', { name: 'Calculate P + Q' }).click();
    await expect(page.getByTestId('add-mod-line-off')).toBeVisible();
  });

  test('a coefficient like 4 mod 5 is drawn as −1, as in the lecture', async ({ page }) => {
    await openExplorer(page);
    await setCurve(page, '5', '2', '4');
    await findAllPoints(page);
    await page.getByText('Real numbers', { exact: true }).click();
    await expect(page.getByTestId('explorer-real').getByTestId('real-b')).toHaveValue('-1');
  });
});

test('dragging P follows the curve through its vertical turn onto the lower half', async ({
  page,
}) => {
  await page.goto('/learn/point-addition');
  const real = page.getByTestId('real-curve');
  await real.scrollIntoViewIfNeeded();
  // y² = x³ − x + 1 turns vertical at its left end, where y = 0: the left edge of the
  // curve's outline, level with the middle of the outline (the curve is symmetric).
  const turn = await real
    .locator('svg path')
    .first()
    .evaluate((element) => {
      const path = element as SVGPathElement;
      const svg = path.ownerSVGElement!;
      const box = path.getBBox();
      const point = svg.createSVGPoint();
      point.x = box.x;
      point.y = box.y + box.height / 2;
      const screen = point.matrixTransform(svg.getScreenCTM()!);
      return { x: screen.x, y: screen.y };
    });
  const read = async () => {
    const text = (await real.getByTestId('real-p').textContent())!.replace(/−/g, '-');
    const [x, y] = text.match(/-?\d+(\.\d+)?(e[+-]?\d+)?/g)!.map(Number);
    return { x: x!, y: y! };
  };
  const ROOT = -1.3247; // the real root of x³ − x + 1

  const handle = (await real.getByTestId('real-handle-p').boundingBox())!;
  const start = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  // Glide to just left of the turn (above the axis), down past the axis, and on below it.
  const waypoints = [
    { x: turn.x - 20, y: turn.y - 45 },
    { x: turn.x - 20, y: turn.y },
    { x: turn.x - 20, y: turn.y + 45 },
  ];
  let from = start;
  const seen: Array<{ x: number; y: number }> = [];
  let atTurn: { x: number; y: number } | null = null;
  for (const [index, to] of waypoints.entries()) {
    for (let step = 1; step <= 12; step += 1) {
      await page.mouse.move(
        from.x + ((to.x - from.x) * step) / 12,
        from.y + ((to.y - from.y) * step) / 12,
      );
      seen.push(await read());
    }
    if (index === 1) atTurn = await read();
    from = to;
  }
  await page.mouse.up();

  // Level with the axis, left of the curve: P sits on the turning point itself.
  expect(atTurn!.x).toBeCloseTo(ROOT, 1);
  expect(Math.abs(atTurn!.y)).toBeLessThan(0.25);
  // It ended on the lower half, near the turn, and the boxes followed it.
  const end = await read();
  expect(end.y).toBeLessThan(0);
  expect(Math.abs(end.x - ROOT)).toBeLessThan(0.3);
  await expect(real.getByLabel('P below the x-axis')).toBeChecked();
  expect(Number(await real.getByLabel('x of P').inputValue())).toBeCloseTo(end.x, 2);
  // Around the turn it never jumped along the curve (the last two legs move 3–4 px a step).
  for (let index = 13; index < seen.length; index += 1) {
    const jump = Math.hypot(
      seen[index]!.x - seen[index - 1]!.x,
      seen[index]!.y - seen[index - 1]!.y,
    );
    expect(jump, `step ${index}`).toBeLessThan(0.4);
  }
});
