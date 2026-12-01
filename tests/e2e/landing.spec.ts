/**
 * Browser tests for the home page and the "Learn ECC" topic pages: the introduction, the
 * three cards leading into the app, the team, the hero animation, the screenshots in both
 * themes, and each topic's worked example matching the engine.
 */
import { chooseTheme, expect, test } from './fixtures.ts';

test.describe('landing page', () => {
  test('introduces the app, leads into its three parts, and shows the team', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('OnCurve · Elliptic Curve Explorer');
    for (const name of ['Where would you like to start?', 'Who made OnCurve']) {
      await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
    }
    const doors = page.getByTestId('doors');
    for (const [title, button, path] of [
      ['Explore a curve', 'Open the Explorer', /\/explorer$/],
      ['Encrypt a message', 'Open Encrypt', /\/encrypt$/],
      ['Learn ECC', 'Start learning', /\/learn/],
    ] as const) {
      await expect(doors.getByRole('heading', { level: 3, name: title })).toBeVisible();
      await doors.getByRole('link', { name: button }).click();
      await expect(page).toHaveURL(path);
      await page.goBack();
    }
    await expect(page.getByText('A student project for EECE 455/632 at AUB')).toBeVisible();
    const team = page.getByTestId('team').locator('li');
    await expect(team).toHaveCount(4);
    for (const [index, name] of [
      'Mostafa Hamdan',
      'Maroune El Hage',
      'Dimitri Antypas',
      'Maher Karam',
    ].entries()) {
      await expect(team.nth(index)).toContainText(name);
    }
    await expect(page.getByTestId('course')).toHaveText(
      'EECE 455/632 Cryptography and Network Security, Fall 2026, American University of Beirut',
    );
    // No contact form anywhere on the page (the assistant's closed panel is not part of it).
    await expect(page.locator('main form')).toHaveCount(0);
  });

  test('has a link preview and icons that load', async ({ page, request }) => {
    await page.goto('/');
    const meta = (property: string) =>
      page.locator(`meta[property="${property}"]`).getAttribute('content');
    expect(await meta('og:title')).toBe('OnCurve · Elliptic Curve Explorer');
    expect(await meta('og:description')).toContain('step by step');
    expect(await meta('og:image')).toBe('https://oncurve-iota.vercel.app/og-image.png');
    for (const [path, type] of [
      ['/og-image.png', 'image/png'],
      ['/favicon.svg', 'image/svg+xml'],
      ['/favicon-32.png', 'image/png'],
      ['/apple-touch-icon.png', 'image/png'],
    ] as const) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(200);
      expect(response.headers()['content-type'], path).toContain(type);
    }
  });

  test('an unknown page shows Page not found, and a missing file is a 404', async ({
    page,
    request,
  }) => {
    // A missing file is not answered with the website's HTML.
    expect((await request.get('/favicon.ico')).status()).toBe(404);
    expect((await request.get('/missing-picture.png')).status()).toBe(404);
    await page.goto('/no-such-page');
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    await expect(page).toHaveTitle('Page not found · OnCurve');
    await page.goto('/encrypt/no-such-part');
    await expect(page).toHaveTitle('Page not found · OnCurve');
    await page.goto('/encrypt/manipulate');
    await expect(page).toHaveTitle('Manipulate · Encrypt · OnCurve');
  });

  test('the contact link is in Help, under About', async ({ page }) => {
    await page.goto('/help/about');
    await expect(page.getByRole('link', { name: /Open an issue on GitHub/ })).toHaveAttribute(
      'href',
      'https://github.com/mostafa-hamdan/elliptic-curve-explorer/issues',
    );
  });

  test('the hero animation can be paused and played again', async ({ page }) => {
    await page.goto('/');
    const hero = page.getByTestId('curve-hero');
    await expect(hero.getByRole('img')).toBeVisible();
    await page.getByRole('button', { name: 'Pause the animation' }).click();
    await expect(page.getByRole('button', { name: 'Play the animation' })).toBeVisible();
    await page.getByRole('button', { name: 'Play the animation' }).click();
    await expect(page.getByRole('button', { name: 'Pause the animation' })).toBeVisible();
  });

  test('with reduced motion the hero is a still picture without a pause button', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.getByTestId('curve-hero').getByText('R = P + Q')).toBeVisible();
    await expect(page.getByTestId('hero-pause')).toHaveCount(0);
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`the screenshots load in the ${theme} theme`, async ({ page }) => {
      await chooseTheme(page, theme);
      await page.goto('/');
      const shots = page.locator(`img[src$="-${theme}.jpg"]`);
      await expect(shots).toHaveCount(3);
      for (const shot of await shots.all()) {
        await shot.scrollIntoViewIfNeeded();
        await expect(shot).toBeVisible();
        await expect
          .poll(() => shot.evaluate((image: HTMLImageElement) => image.naturalWidth))
          .toBe(1280);
      }
      // The other theme's pictures stay hidden.
      const other = theme === 'light' ? 'dark' : 'light';
      for (const shot of await page.locator(`img[src$="-${other}.jpg"]`).all()) {
        await expect(shot).toBeHidden();
      }
    });
  }
});

/** The Learn topics in reading order: address and title. */
const TOPICS: ReadonlyArray<[string, string]> = [
  ['elliptic-curves', 'What is an elliptic curve?'],
  ['point-addition', 'Adding points'],
  ['infinity-and-inverses', 'The point at infinity and inverses'],
  ['scalar-multiplication', 'Scalar multiplication'],
  ['hard-to-reverse', 'Why it is hard to reverse'],
  ['key-exchange', 'Key exchange (ECDH)'],
  ['encryption-with-ecc', 'Encryption with ECC'],
  ['tampering-lab', 'The tampering lab'],
  ['ecc-in-real-life', 'ECC in real life'],
  ['test-yourself', 'Test yourself'],
];

test.describe('Learn ECC topics', () => {
  test('Learn opens the first topic, and Next walks through all ten in order', async ({ page }) => {
    await page.goto('/learn');
    await expect(page).toHaveURL(/\/learn\/elliptic-curves$/);
    await expect(page.getByTestId('learn-topic')).toContainText('E23(1, 1) has 28 points');
    const side = page.getByRole('navigation', { name: 'Learn' });
    await expect(side.getByRole('link')).toHaveCount(TOPICS.length);

    for (const [index, [slug, title]] of TOPICS.entries()) {
      await expect(page).toHaveURL(new RegExp(`/learn/${slug}$`));
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
      await expect(page.getByText(`Topic ${index + 1} of ${TOPICS.length}`)).toBeVisible();
      // The side list marks where you are.
      await expect(
        side.getByRole('link', { name: new RegExp(`^${index + 1}\\. `) }),
      ).toHaveAttribute('aria-current', 'page');
      // Each new topic starts at the top of the page.
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      const next = page.getByTestId('topic-pager').getByRole('link', { name: /Next/ });
      if (index < TOPICS.length - 1) await next.click();
      else await expect(next).toHaveCount(0);
    }
    await page
      .getByTestId('topic-pager')
      .getByRole('link', { name: /Previous/ })
      .click();
    await expect(page).toHaveURL(/\/learn\/ecc-in-real-life$/);
  });

  test('on a phone the topics are in a drop-down', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/learn/elliptic-curves');
    await expect(page.getByRole('navigation', { name: 'Learn' })).toBeHidden();
    await page
      .getByLabel('Learn: choose a section')
      .selectOption({ label: '6. Key exchange (ECDH)' });
    await expect(page).toHaveURL(/\/learn\/key-exchange$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Key exchange (ECDH)');
  });

  test('the old Practice address opens Test yourself', async ({ page }) => {
    await page.goto('/practice');
    await expect(page).toHaveURL(/\/learn\/test-yourself$/);
    await expect(page.getByTestId('practice-prompt')).toBeVisible();
  });

  test('the inverse topic opens P + (−P) in the Explorer, which gives O', async ({ page }) => {
    await page.goto('/learn/infinity-and-inverses');
    await expect(page.getByTestId('learn-topic')).toContainText('2 · (4, 0) = O');
    await page.getByRole('button', { name: 'Open in the Explorer' }).click();
    await expect(page).toHaveURL(/\/explorer$/);
    await expect(page.getByLabel('y of Q')).toHaveValue('13');
    await page.getByRole('button', { name: 'Calculate P + Q' }).click();
    await expect(page.getByTestId('add-result')).toHaveText('O');
  });

  test('the discrete logarithm topic opens Find k in the Explorer', async ({ page }) => {
    await page.goto('/learn/hard-to-reverse');
    await expect(page.getByTestId('dlog-table').locator('tbody tr')).toHaveCount(9);
    await page.getByRole('button', { name: 'Open Find k' }).click();
    await expect(page).toHaveURL(/\/explorer#backwards$/);
    await expect(page.getByTestId('backwards')).toBeInViewport();
    await expect(page.getByTestId('dlog-q')).toHaveValue('(4, 5)');
    await page.getByTestId('dlog-find').click();
    await expect(page.getByTestId('dlog-result')).toContainText('k = 9');
  });

  test('the key exchange topic opens the key exchange on the Encrypt page', async ({ page }) => {
    await page.goto('/learn/key-exchange');
    await page.getByRole('button', { name: 'Open Key exchange' }).click();
    await expect(page).toHaveURL(/\/encrypt\/key-exchange$/);
    await expect(page.getByRole('heading', { name: /Key exchange \(ECDH\)/ })).toBeInViewport();
  });

  test('the worked examples match the engine and open in the Explorer', async ({ page }) => {
    await page.goto('/learn/point-addition');
    const topic = page.getByTestId('learn-topic');
    await expect(topic).toContainText('P + Q = (17, 20)');
    await expect(topic).toContainText('2P = (7, 12)');
    await page.getByRole('button', { name: 'Open in the Explorer' }).click();
    await expect(page).toHaveURL(/\/explorer$/);
    await expect(page.getByRole('tab', { name: 'Add points' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.getByRole('button', { name: 'Calculate P + Q' }).click();
    await expect(page.getByTestId('add-result')).toHaveText('(17, 20)');

    await page.goto('/learn/scalar-multiplication');
    await expect(page.getByTestId('learn-topic')).toContainText('19P = O');
    await page.getByRole('button', { name: 'Open in the Explorer' }).click();
    await expect(page.getByLabel('k', { exact: true })).toHaveValue('13');
    await page.getByRole('button', { name: 'Calculate kP' }).click();
    // 13P on E17(2, 2) with P = (5, 1), checked by repeated addition in the engine tests.
    await expect(page.getByTestId('multiply-result')).toHaveText('(16, 4)');
  });

  test('an unknown topic shows Page not found', async ({ page }) => {
    await page.goto('/learn/no-such-topic');
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  });
});
