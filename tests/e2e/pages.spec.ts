/**
 * Browser tests for the app as a whole: navigation, the Limitations and not-found
 * pages, the light and dark themes, the automated accessibility check, and screenshots
 * of every screen at 1366×768 and 1920×1080 with a check that nothing overflows.
 */
import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import {
  chooseTheme,
  expect,
  expectAccessible,
  expectNoOverflow,
  findAllPoints,
  openExplorer,
  openTab,
  test,
} from './fixtures.ts';

/** Folder for the screenshots taken by these tests (not committed). */
const SHOTS = 'test-results/screens';

const VIEWPORTS = [
  { name: '1366x768', width: 1366, height: 768 },
  { name: '1920x1080', width: 1920, height: 1080 },
] as const;

const THEMES = ['light', 'dark'] as const;

/** The "Learn ECC" topic pages. */
const LEARN_TOPIC_SLUGS = [
  'elliptic-curves',
  'point-addition',
  'infinity-and-inverses',
  'scalar-multiplication',
  'hard-to-reverse',
  'key-exchange',
  'encryption-with-ecc',
  'ecc-in-real-life',
] as const;

/**
 * Scroll through the page so pictures that load only when seen are loaded, then wait for
 * every visible picture to finish, so full-page screenshots have no empty frames.
 */
async function loadAllImages(page: Page): Promise<void> {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight / 2) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForFunction(() =>
    Array.from(document.images)
      .filter((image) => image.offsetParent !== null)
      .every((image) => image.complete && image.naturalWidth > 0),
  );
}

/** The screens of the app, each with the steps that bring it into a filled-in state. */
const SCREENS: Array<{ name: string; open: (page: Page) => Promise<void> }> = [
  {
    name: 'landing',
    open: async (page) => {
      await page.goto('/');
      await expect(page.getByTestId('landing')).toBeVisible();
      await loadAllImages(page);
    },
  },
  ...LEARN_TOPIC_SLUGS.map((slug) => ({
    name: `topic-${slug}`,
    open: async (page: Page) => {
      await page.goto(`/learn/${slug}`);
      await expect(page.getByTestId('learn-topic')).toBeVisible();
    },
  })),
  {
    name: 'encrypt-quick',
    open: async (page) => {
      await page.goto('/encrypt');
      await page.getByRole('button', { name: 'Generate' }).click();
      await page.getByLabel('Message', { exact: true }).fill('Hello from Alice');
      await page.getByRole('button', { name: 'Encrypt', exact: true }).click();
      await expect(page.getByTestId('ciphertext')).toBeVisible({ timeout: 30_000 });
    },
  },
  {
    name: 'encrypt-learn',
    open: async (page) => {
      await page.goto('/encrypt');
      await page.getByTestId('lecture-example').click();
      await expect(page.getByTestId('encryption-steps')).toBeVisible();
    },
  },
  {
    name: 'encrypt-decrypt-steps',
    open: async (page) => {
      await page.goto('/encrypt');
      await page.getByTestId('lecture-example').click();
      await page.getByRole('tab', { name: 'Decrypt' }).click();
      await expect(page.getByTestId('decryption-steps')).toBeVisible();
    },
  },
  {
    name: 'encrypt-manipulate',
    open: async (page) => {
      await page.goto('/learn/tampering-lab');
      await page.getByRole('button', { name: 'Try it in the tool' }).click();
      await expect(page.getByTestId('manipulate-pairs')).toBeVisible();
    },
  },
  {
    name: 'encrypt-key-exchange',
    open: async (page) => {
      await page.goto('/encrypt/key-exchange');
      await expect(page.getByTestId('ecdh')).toBeVisible();
    },
  },
  {
    name: 'topic-tampering-lab',
    open: async (page) => {
      await page.goto('/learn/tampering-lab');
      await page.getByTestId('lab-send-one-k').click();
      await page.getByTestId('lab-recover').click();
      await expect(page.getByTestId('lab-recovered')).toBeVisible();
    },
  },
  {
    name: 'guest-save',
    open: async (page) => {
      await openExplorer(page);
      await expect(page.getByTestId('guest-banner')).toBeVisible();
      await page.getByRole('button', { name: 'Save curve' }).click();
      await expect(page.getByTestId('guest-save-dialog')).toBeVisible();
    },
  },
  {
    name: 'explorer-start',
    open: async (page) => {
      await openExplorer(page);
    },
  },
  {
    name: 'points',
    open: async (page) => {
      await openExplorer(page);
      await findAllPoints(page);
    },
  },
  {
    name: 'add',
    open: async (page) => {
      await openExplorer(page);
      await openTab(page, 'Add points');
      await page.getByRole('button', { name: 'Calculate P + Q' }).click();
      await expect(page.getByTestId('add-result')).toBeVisible();
    },
  },
  {
    name: 'add-problem',
    open: async (page) => {
      await openExplorer(page);
      await openTab(page, 'Add points');
      await page.getByLabel('y of P').fill('11');
      await page.getByLabel('x of Q').fill('abc');
      await page.getByRole('button', { name: 'Calculate P + Q' }).click();
      await expect(page.getByTestId('add-problem')).toBeVisible();
    },
  },
  {
    name: 'multiply',
    open: async (page) => {
      await openExplorer(page);
      await openTab(page, 'Multiply');
      await page.getByLabel('k', { exact: true }).fill('13');
      await page.getByRole('button', { name: 'Calculate kP' }).click();
      await page.getByRole('button', { name: 'Show the working for step 2', exact: true }).click();
      await expect(page.getByTestId('multiply-row-detail')).toBeVisible();
    },
  },
  {
    name: 'multiply-256',
    open: async (page) => {
      await openExplorer(page);
      await page.getByLabel('Example curves').selectOption({ label: 'secp256k1' });
      await openTab(page, 'Multiply');
      await page.getByRole('button', { name: 'Calculate kP' }).click();
      await expect(page.getByTestId('multiply-result')).toBeVisible();
    },
  },
  {
    name: 'curve-invalid',
    open: async (page) => {
      await openExplorer(page);
      await page.getByLabel('Prime p').fill('21');
      await page.getByLabel('Coefficient a').fill('x');
      await expect(page.getByTestId('curve-status')).toContainText('Not a valid curve yet');
    },
  },
  {
    name: 'animation',
    open: async (page) => {
      await openExplorer(page);
      await page.getByLabel('Example curves').selectOption({ label: 'E17(2, 2)' });
      await openTab(page, 'Multiply');
      await page.getByRole('button', { name: 'Animate multiples of P' }).click();
      await page.getByTestId('multiples-dialog').getByRole('button', { name: 'Pause' }).click();
      for (let step = 0; step < 6; step += 1) {
        await page
          .getByTestId('multiples-dialog')
          .getByRole('button', { name: 'Next multiple' })
          .click();
      }
    },
  },
  {
    name: 'topic-test-yourself',
    open: async (page) => {
      await page.goto('/learn/test-yourself');
      await page.getByTestId('step-numerator').getByRole('textbox').fill('0');
      await page.getByRole('button', { name: 'Check my answers' }).click();
      await expect(page.getByTestId('practice-summary')).toBeVisible();
    },
  },
  {
    name: 'report',
    open: async (page) => {
      await openExplorer(page);
      await openTab(page, 'Add points');
      await page.getByRole('button', { name: 'Calculate P + Q' }).click();
      await page
        .getByTestId('add-export')
        .getByRole('button', { name: 'Printable report' })
        .click();
      await expect(page.getByTestId('report-add-result')).toBeVisible();
    },
  },
  {
    name: 'signin',
    open: async (page) => {
      await page.goto('/signin');
      await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
    },
  },
  {
    name: 'signup',
    open: async (page) => {
      await page.goto('/signup');
      await page.getByLabel('Password', { exact: true }).fill('password1234');
      await expect(page.getByTestId('password-meter')).toContainText('Not accepted');
    },
  },
  {
    name: 'security',
    open: async (page) => {
      await page.goto('/security');
      await expect(page.getByRole('heading', { level: 1, name: 'Security' })).toBeVisible();
    },
  },
  {
    name: 'account',
    open: async (page) => {
      const email = `shot-${Date.now()}-${Math.random()}@example.com`;
      await page.goto('/signup');
      await page.getByLabel('Email').fill(email);
      await page.getByLabel('Password', { exact: true }).fill('Chord-tangent-reflect-23');
      await page.getByLabel('Type the password again').fill('Chord-tangent-reflect-23');
      await page.getByRole('button', { name: 'Create account' }).click();
      await page.getByLabel('I have saved my recovery codes somewhere safe.').check();
      await page.getByRole('button', { name: 'Continue to my account' }).click();
      await page.getByRole('tab', { name: 'Security' }).click();
      await expect(page.getByTestId('sessions-list').locator('li')).toHaveCount(1);
    },
  },
  {
    name: 'help',
    open: async (page) => {
      await page.goto('/help');
      await expect(page.getByRole('heading', { level: 1, name: 'Getting started' })).toBeVisible();
    },
  },
  {
    name: 'assistant',
    open: async (page) => {
      await openExplorer(page);
      await openTab(page, 'Add points');
      await page.getByRole('button', { name: 'Calculate P + Q' }).click();
      await page.getByRole('button', { name: 'Assistant' }).click();
      await page
        .getByTestId('assistant')
        .getByRole('button', { name: 'Explain my last result' })
        .click();
      await expect(page.getByTestId('assistant-answer')).toBeVisible();
    },
  },
  {
    name: 'settings',
    open: async (page) => {
      await openExplorer(page);
      await page.getByRole('button', { name: 'Display settings' }).click();
      await expect(page.getByTestId('settings-dialog')).toBeVisible();
    },
  },
  {
    name: 'tour',
    open: async (page) => {
      await openExplorer(page);
      await page.getByRole('button', { name: 'Display settings' }).click();
      await page.getByRole('button', { name: 'Show the guided tour' }).click();
      await page.getByTestId('tour-card').getByRole('button', { name: 'Next' }).click();
      await expect(page.getByTestId('tour-card')).toContainText('Step 2 of');
    },
  },
  {
    name: 'limitations',
    open: async (page) => {
      await page.goto('/limitations');
      await expect(page.getByRole('heading', { level: 1, name: 'Limitations' })).toBeVisible();
    },
  },
  {
    name: 'not-found',
    open: async (page) => {
      await page.goto('/no-such-page');
      await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    },
  },
];

test.describe('navigation and pages', () => {
  test('moves between the Explorer and the Limitations page and keeps the work', async ({
    page,
  }) => {
    await openExplorer(page);
    await expect(page).toHaveTitle('Explorer · OnCurve');
    await findAllPoints(page);

    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Help' })
      .click();
    await page
      .getByRole('navigation', { name: 'Help' })
      .getByRole('link', { name: 'Limitations' })
      .click();
    await expect(page).toHaveURL(/\/help\/limitations$/);
    await expect(page).toHaveTitle('Limitations · OnCurve');
    await expect(page.getByTestId('limitations-list').locator('li')).toHaveCount(8);
    await expect(page.getByTestId('limitations-list')).toContainText('only its sign-in name');
    await expect(page.getByText('Works for primes up to p = 200,000.')).toBeVisible();

    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Explorer' })
      .click();
    // The list of points found before leaving is still there.
    await expect(page.getByTestId('points-total')).toHaveText('28');
  });

  test('the footer links open Limitations, Security design and About in Help', async ({ page }) => {
    await openExplorer(page);
    const footer = page.getByRole('contentinfo');
    await footer.getByRole('link', { name: 'Limitations' }).click();
    await expect(page).toHaveURL(/\/help\/limitations$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Limitations' })).toBeVisible();
    await footer.getByRole('link', { name: 'Security design' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Security' })).toBeVisible();
    await footer.getByRole('link', { name: 'About' }).click();
    await expect(page.getByTestId('team').locator('li')).toHaveCount(4);
  });

  test('a page address opened directly works, and the old addresses redirect', async ({ page }) => {
    const response = await page.goto('/help/limitations');
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: 'Limitations' })).toBeVisible();
    await page.goto('/limitations');
    await expect(page).toHaveURL(/\/help\/limitations$/);
    await page.goto('/security');
    await expect(page).toHaveURL(/\/help\/security$/);
    await expect(page.getByTestId('protections')).toBeVisible();
  });

  test('Help has one page per section, with a menu that becomes a drop-down on phones', async ({
    page,
  }) => {
    await page.goto('/help');
    const menu = page.getByRole('navigation', { name: 'Help' });
    for (const [label, heading] of [
      ['Questions and answers', 'Questions and answers'],
      ['Troubleshooting', 'Troubleshooting'],
      ['Keyboard shortcuts', 'Keyboard shortcuts'],
      ['How it works', 'How it works'],
      ['About', 'About'],
      ['Getting started', 'Getting started'],
    ] as const) {
      await menu.getByRole('link', { name: label, exact: true }).click();
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expect(menu.getByRole('link', { name: label, exact: true })).toHaveAttribute(
        'aria-current',
        'page',
      );
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(menu).toBeHidden();
    await page.getByLabel('Help: choose a section').selectOption({ label: 'About' });
    await expect(page).toHaveURL(/\/help\/about$/);
  });

  test('an unknown address shows the not-found page with a way back', async ({ page }) => {
    await page.goto('/this/does/not/exist');
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    await page.getByRole('link', { name: 'Go to the Explorer' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Elliptic Curve Explorer' }),
    ).toBeVisible();
  });

  test('the tabs work with the keyboard', async ({ page }) => {
    await openExplorer(page);
    await page.getByRole('tab', { name: 'All points' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Add points' })).toBeFocused();
    await expect(page.getByRole('tab', { name: 'Add points' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.keyboard.press('End');
    await expect(page.getByRole('tab', { name: 'Multiply' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'All points' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('tab', { name: 'Multiply' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.keyboard.press('Home');
    await expect(page.getByRole('tab', { name: 'All points' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  test('the copy button copies the result', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openExplorer(page);
    await openTab(page, 'Add points');
    await page.getByRole('button', { name: 'Calculate P + Q' }).click();
    await page.getByRole('button', { name: 'Copy result' }).click();
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('(17, 20)');
  });
});

test.describe('themes', () => {
  test('follows the system setting on a first visit', async ({ browser }) => {
    for (const scheme of THEMES) {
      const context = await browser.newContext({ colorScheme: scheme });
      const page = await context.newPage();
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      await context.close();
    }
  });

  test('the switch changes the theme and the choice survives a reload', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await openExplorer(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByRole('button', { name: 'Switch to light theme' })).toBeVisible();

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.getByRole('button', { name: 'Switch to light theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });
});

test.describe('every screen: accessibility, overflow and screenshots', () => {
  test.beforeAll(() => {
    mkdirSync(SHOTS, { recursive: true });
  });

  for (const theme of THEMES) {
    for (const screen of SCREENS) {
      test(`${screen.name} in the ${theme} theme`, async ({ page, browserName }) => {
        await chooseTheme(page, theme);
        for (const viewport of VIEWPORTS) {
          await page.setViewportSize({ width: viewport.width, height: viewport.height });
          await screen.open(page);
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
          await expectNoOverflow(page);
          // Capture from the top, so the sticky top bar is drawn where a reader sees it.
          // The tour is pinned to the window, so it is captured as the window shows it.
          if (screen.name !== 'tour') await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({
            path: `${SHOTS}/${browserName}-${screen.name}-${theme}-${viewport.name}.png`,
            fullPage: screen.name !== 'tour',
          });
        }
        // The accessibility rules do not depend on the window size; check once.
        await expectAccessible(page);
      });
    }
  }
});
