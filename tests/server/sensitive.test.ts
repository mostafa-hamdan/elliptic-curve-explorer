/**
 * Server tests for "Confirm it's you": changing the password, turning two-factor
 * authentication on or off, making new recovery codes and deleting the account are refused
 * unless this session confirmed the password (and a code when 2FA is on) in the last 10
 * minutes. Also checks the limits on wrong confirmations, the activity log, the shown-once
 * secrets, and that lockouts work the same when the website asks for "normal answer"
 * refusals.
 */
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CODE_NEEDED,
  CONFIRM_FAILURES_ALLOWED,
  CONFIRM_FIRST,
  CONFIRM_STATUS,
  CONFIRMED_FOR_MS,
} from '../../server/auth/confirm.ts';
import type { Database } from '../../server/db/client.ts';
import { sessions, users } from '../../server/db/schema.ts';
import { open } from '../../server/security/crypto.ts';
import { currentTotp } from '../../server/security/totp.ts';
import { createTestApp, GOOD_PASSWORD, TEST_CONFIG, TestBrowser } from './helpers.ts';

let app: FastifyInstance;
let db: Database;

beforeEach(async () => {
  ({ app, db } = await createTestApp());
});

afterEach(async () => {
  await app.close();
});

/** The pending (not yet confirmed) authenticator secret of an account, from the database. */
async function pendingSecret(email: string): Promise<string> {
  const row = (await db.select().from(users).where(eq(users.email, email)))[0]!;
  return open(TEST_CONFIG.sessionSecret, row.totpPending!);
}

/** End every confirmation, as if 10 minutes had passed. */
async function forgetConfirmations(): Promise<void> {
  await db.update(sessions).set({ confirmedAt: Date.now() - CONFIRMED_FOR_MS - 1 });
}

/** An account with 2FA on, its authenticator secret and its ten recovery codes. */
async function accountWithTwoFactor(email: string) {
  const browser = new TestBrowser(app);
  const codes = await browser.signUp(email);
  await browser.confirmed('POST', '/api/auth/2fa/setup');
  const secret = await pendingSecret(email);
  const enabled = await browser.request('POST', '/api/auth/2fa/enable', {
    code: currentTotp(secret),
  });
  expect(enabled.statusCode).toBe(200);
  await forgetConfirmations();
  return { browser, secret, codes };
}

const NEW_PASSWORD = 'Another-strong-secret-55';

/** The sensitive actions: name, route and body (none needs the password any more). */
const ACTIONS: Array<[string, string, Record<string, string> | undefined]> = [
  ['changing the password', '/api/auth/password', { newPassword: NEW_PASSWORD }],
  ['starting to turn 2FA on', '/api/auth/2fa/setup', undefined],
  ['finishing turning 2FA on', '/api/auth/2fa/enable', { code: '123456' }],
  ['making new recovery codes', '/api/auth/recovery-codes', {}],
  ['deleting the account', '/api/account/delete', {}],
];

describe('sensitive changes need a recent confirmation', () => {
  for (const [name, url, body] of ACTIONS) {
    it(`refuses ${name} without one`, async () => {
      const browser = new TestBrowser(app);
      await browser.signUp(`${url.replaceAll('/', '-')}@example.com`);
      const refused = await browser.request('POST', url, body);
      expect(refused.statusCode).toBe(CONFIRM_STATUS);
      expect(refused.json().error).toBe(CONFIRM_FIRST);
    });
  }

  it('refuses turning 2FA off without one', async () => {
    const { browser } = await accountWithTwoFactor('off@example.com');
    const refused = await browser.request('POST', '/api/auth/2fa/disable', {});
    expect(refused.statusCode).toBe(CONFIRM_STATUS);
    expect((await browser.start()).json().user.twoFactor).toBe(true);
  });

  it('allows them for 10 minutes after confirming, then asks again', async () => {
    const browser = new TestBrowser(app);
    await browser.signUp('window@example.com');
    expect((await browser.start()).json().confirmedUntil).toBeNull();

    const before = Date.now();
    const confirmed = await browser.confirm();
    expect(confirmed.statusCode).toBe(200);
    const until = confirmed.json().confirmedUntil as number;
    expect(until).toBeGreaterThanOrEqual(before + CONFIRMED_FOR_MS);
    expect(until).toBeLessThanOrEqual(Date.now() + CONFIRMED_FOR_MS);
    expect((await browser.start()).json().confirmedUntil).toBe(until);

    // Two sensitive changes in a row, without asking again.
    expect((await browser.request('POST', '/api/auth/recovery-codes', {})).statusCode).toBe(200);
    expect((await browser.request('POST', '/api/auth/recovery-codes', {})).statusCode).toBe(200);

    await forgetConfirmations();
    expect((await browser.start()).json().confirmedUntil).toBeNull();
    expect((await browser.request('POST', '/api/auth/recovery-codes', {})).statusCode).toBe(
      CONFIRM_STATUS,
    );
  });

  it('can be ended early with "Ask again now"', async () => {
    const browser = new TestBrowser(app);
    await browser.signUp('end-early@example.com');
    await browser.confirm();
    const ended = await browser.request('POST', '/api/auth/confirm/end');
    expect(ended.statusCode).toBe(200);
    expect((await browser.start()).json().confirmedUntil).toBeNull();
    expect((await browser.request('POST', '/api/auth/recovery-codes', {})).statusCode).toBe(
      CONFIRM_STATUS,
    );
  });

  it('counts only for the browser that confirmed', async () => {
    const mine = new TestBrowser(app, '198.51.100.30');
    await mine.signUp('two-browsers@example.com');
    const theirs = new TestBrowser(app, '198.51.100.31');
    await theirs.start();
    await theirs.request('POST', '/api/auth/signin', {
      email: 'two-browsers@example.com',
      password: GOOD_PASSWORD,
    });
    expect((await mine.confirm()).statusCode).toBe(200);
    expect((await theirs.start()).json().confirmedUntil).toBeNull();
    expect((await theirs.request('POST', '/api/account/delete', {})).statusCode).toBe(
      CONFIRM_STATUS,
    );
  });

  it('refuses a wrong password with a clear message', async () => {
    const browser = new TestBrowser(app);
    await browser.signUp('wrong@example.com');
    const wrong = await browser.confirm('Not-the-password-123');
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json().error).toBe('Your password is not right.');
    expect((await browser.start()).json().confirmedUntil).toBeNull();
  });
});

describe('confirming with two-factor authentication on', () => {
  it('needs a code, refuses a wrong one, and accepts a recovery code once', async () => {
    const { browser, codes } = await accountWithTwoFactor('codes@example.com');
    const missing = await browser.confirm();
    expect(missing.statusCode).toBe(400);
    expect(missing.json().error).toBe(CODE_NEEDED);

    const wrong = await browser.confirm(GOOD_PASSWORD, '000000');
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json().error).toMatch(/code is not right/);

    expect((await browser.confirm(GOOD_PASSWORD, codes[0]!)).statusCode).toBe(200);
    expect((await browser.confirm(GOOD_PASSWORD, codes[0]!)).statusCode).toBe(400);
    expect((await browser.start()).json().recoveryCodesLeft).toBe(9);
  });

  it('accepts the current authenticator code, once', async () => {
    const { browser, secret } = await accountWithTwoFactor('totp@example.com');
    const code = currentTotp(secret, Date.now() + 30_000);
    expect((await browser.confirm(GOOD_PASSWORD, code)).statusCode).toBe(200);
    expect((await browser.confirm(GOOD_PASSWORD, code)).statusCode).toBe(400);
  });

  it('still needs the right password, even with a good code', async () => {
    const { browser, codes } = await accountWithTwoFactor('pw@example.com');
    const response = await browser.confirm('Not-the-password-123', codes[1]!);
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe('Your password is not right.');
  });
});

describe('limits on confirming', () => {
  it(`pause after ${CONFIRM_FAILURES_ALLOWED} wrong attempts, even for the right details`, async () => {
    const { browser, codes } = await accountWithTwoFactor('guess@example.com');
    for (let attempt = 0; attempt < CONFIRM_FAILURES_ALLOWED; attempt += 1) {
      const wrong = await browser.confirm(GOOD_PASSWORD, `${100000 + attempt}`);
      expect(wrong.statusCode).toBe(400);
    }
    const blocked = await browser.confirm(GOOD_PASSWORD, codes[2]!);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error).toMatch(/Too many wrong attempts/);
  });

  it('limit each network address like sign-in', async () => {
    ({ app, db } = await createTestApp({ signinsPerWindow: 3 }));
    const browser = new TestBrowser(app, '198.51.100.50');
    await browser.signUp('per-address@example.com');
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 4; attempt += 1) {
      statuses.push((await browser.confirm()).statusCode);
    }
    expect(statuses).toEqual([200, 200, 200, 429]);
  });

  it('a missing code does not count as a wrong guess', async () => {
    const { browser, codes } = await accountWithTwoFactor('missing@example.com');
    for (let attempt = 0; attempt < CONFIRM_FAILURES_ALLOWED + 2; attempt += 1) {
      expect((await browser.confirm()).json().error).toBe(CODE_NEEDED);
    }
    expect((await browser.confirm(GOOD_PASSWORD, codes[3]!)).statusCode).toBe(200);
  });
});

describe('changing the password', () => {
  it('signs out every other browser and ends this one’s confirmation', async () => {
    const mine = new TestBrowser(app, '198.51.100.60');
    await mine.signUp('change@example.com');
    const other = new TestBrowser(app, '198.51.100.61');
    await other.start();
    await other.request('POST', '/api/auth/signin', {
      email: 'change@example.com',
      password: GOOD_PASSWORD,
    });
    expect((await other.start()).json().user).not.toBeNull();

    const changed = await mine.confirmed('POST', '/api/auth/password', {
      newPassword: NEW_PASSWORD,
    });
    expect(changed.statusCode).toBe(200);
    expect((await other.start()).json().user).toBeNull();
    const after = (await mine.start()).json();
    expect(after.user.email).toBe('change@example.com');
    expect(after.confirmedUntil).toBeNull();
    expect((await mine.request('POST', '/api/auth/recovery-codes', {})).statusCode).toBe(
      CONFIRM_STATUS,
    );
    // Only the new password confirms from now on.
    expect((await mine.confirm(GOOD_PASSWORD)).statusCode).toBe(400);
    expect((await mine.confirm(NEW_PASSWORD)).statusCode).toBe(200);
  });

  it('no longer accepts the current password in the request', async () => {
    const browser = new TestBrowser(app);
    await browser.signUp('old-shape@example.com');
    await browser.confirm();
    const response = await browser.request('POST', '/api/auth/password', {
      currentPassword: GOOD_PASSWORD,
      newPassword: NEW_PASSWORD,
    });
    expect(response.statusCode).toBe(400);
  });
});

describe('secrets shown only once', () => {
  it('never sends recovery codes or the authenticator secret again', async () => {
    const browser = new TestBrowser(app);
    const codes = await browser.signUp('once@example.com');
    const setup = (await browser.confirmed('POST', '/api/auth/2fa/setup')).json();
    const firstSecret = await pendingSecret('once@example.com');
    expect(setup.secret).toBe(firstSecret);

    const answers = [
      await browser.start(),
      await browser.request('GET', '/api/account/sessions'),
      await browser.request('GET', '/api/account/activity'),
      await browser.request('GET', '/api/settings'),
    ];
    for (const answer of answers) {
      for (const code of codes) expect(answer.body).not.toContain(code);
      expect(answer.body).not.toContain(firstSecret);
    }

    // Starting again makes a new secret; the first one can no longer turn 2FA on.
    await browser.request('POST', '/api/auth/2fa/setup');
    const secondSecret = await pendingSecret('once@example.com');
    expect(secondSecret).not.toBe(firstSecret);
    const stale = await browser.request('POST', '/api/auth/2fa/enable', {
      code: currentTotp(firstSecret),
    });
    expect(stale.statusCode).toBe(400);
  });
});

describe('the security log', () => {
  it('records every security change, confirmation and failed attempt', async () => {
    const { browser, codes, secret } = await accountWithTwoFactor('log@example.com');
    expect((await browser.confirm(GOOD_PASSWORD, '000000')).statusCode).toBe(400);
    expect((await browser.confirm(GOOD_PASSWORD, codes[0]!)).statusCode).toBe(200);
    await browser.request('POST', '/api/auth/password', { newPassword: NEW_PASSWORD });
    await browser.confirm(NEW_PASSWORD, currentTotp(secret, Date.now() + 30_000));
    const renewed = await browser.request('POST', '/api/auth/recovery-codes', {});
    const newCodes = renewed.json().recoveryCodes as string[];
    expect(newCodes).toHaveLength(10);
    expect((await browser.request('POST', '/api/auth/2fa/disable', {})).statusCode).toBe(200);

    // A second browser: a wrong password, then a sign-in that the first browser ends.
    const other = new TestBrowser(
      app,
      '198.51.100.70',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
    );
    await other.start();
    await other.request('POST', '/api/auth/signin', {
      email: 'log@example.com',
      password: 'Wrong-password-123',
    });
    await other.request('POST', '/api/auth/signin', {
      email: 'log@example.com',
      password: NEW_PASSWORD,
    });
    const theirs = (await browser.request('GET', '/api/account/sessions'))
      .json()
      .sessions.find((row: { current: boolean }) => !row.current).id;
    expect((await browser.request('DELETE', `/api/account/sessions/${theirs}`)).statusCode).toBe(
      200,
    );
    await browser.request('POST', '/api/auth/signout-all');
    await browser.start();
    await browser.request('POST', '/api/auth/signin', {
      email: 'log@example.com',
      password: NEW_PASSWORD,
    });

    const events = (await browser.request('GET', '/api/account/activity'))
      .json()
      .activity.map((row: { event: string }) => row.event);
    for (const event of [
      'Two-factor authentication turned on',
      'Failed to confirm it’s you',
      'Used a recovery code to confirm it’s you',
      'Confirmed it’s you',
      'Password changed',
      'New recovery codes created',
      'Two-factor authentication turned off',
      'Failed sign-in: wrong password',
      'Signed out another browser (Safari on macOS)',
      'Signed out of all devices',
      'Signed in',
    ]) {
      expect(events, event).toContain(event);
    }
  });

  it('records signing out', async () => {
    const browser = new TestBrowser(app);
    await browser.signUp('bye@example.com');
    await browser.request('POST', '/api/auth/signout');
    await browser.request('POST', '/api/auth/signin', {
      email: 'bye@example.com',
      password: GOOD_PASSWORD,
    });
    const events = (await browser.request('GET', '/api/account/activity'))
      .json()
      .activity.map((row: { event: string }) => row.event);
    expect(events).toContain('Signed out');
  });
});

describe('the website’s "normal answer" refusals', () => {
  it('send the confirmation refusal as 200 with 428 in the header', async () => {
    const browser = new TestBrowser(app);
    await browser.signUp('web-428@example.com');
    browser.web = true;
    const refused = await browser.request('POST', '/api/auth/recovery-codes', {});
    expect(refused.statusCode).toBe(200);
    expect(refused.headers['x-oncurve-status']).toBe(String(CONFIRM_STATUS));
    expect(refused.json().error).toBe(CONFIRM_FIRST);
  });

  it('lock an account after five wrong passwords, exactly like API clients', async () => {
    for (const web of [false, true]) {
      const email = `lock-${web}@example.com`;
      const owner = new TestBrowser(app, '203.0.113.9');
      await owner.signUp(email);
      const attacker = new TestBrowser(app, web ? '203.0.113.10' : '203.0.113.11');
      attacker.web = web;
      await attacker.start();
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const wrong = await attacker.request('POST', '/api/auth/signin', {
          email,
          password: 'Wrong-password-123',
        });
        // The website gets 200 with the real status in a header; API clients get the 401.
        expect(wrong.statusCode).toBe(web ? 200 : 401);
        if (web) expect(wrong.headers['x-oncurve-status']).toBe('401');
      }
      const locked = await attacker.request('POST', '/api/auth/signin', {
        email,
        password: GOOD_PASSWORD,
      });
      expect(locked.statusCode).toBe(web ? 200 : 429);
      expect(locked.json().error).toMatch(/Too many|locked/i);
      if (web) expect(locked.headers['x-oncurve-status']).toBe('429');
    }
  });

  it('count against the per-address sign-in limit, exactly like API clients', async () => {
    ({ app, db } = await createTestApp({ signinsPerWindow: 3 }));
    for (const web of [false, true]) {
      const visitor = new TestBrowser(app, web ? '198.51.100.20' : '198.51.100.21');
      visitor.web = web;
      await visitor.start();
      const statuses: string[] = [];
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const response = await visitor.request('POST', '/api/auth/signin', {
          email: `nobody-${attempt}@example.com`,
          password: 'Wrong-password-123',
        });
        statuses.push(String(response.headers['x-oncurve-status'] ?? response.statusCode));
      }
      expect(statuses).toEqual(['401', '401', '401', '429']);
    }
  });
});
