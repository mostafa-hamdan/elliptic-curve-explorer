/**
 * "Confirm it's you": re-authentication before sensitive changes. Changing the password,
 * turning two-factor authentication on or off, making new recovery codes and deleting the
 * account are refused unless this browser's session confirmed the password (and, when 2FA
 * is on, a current authenticator code or a recovery code) within the last 10 minutes. So
 * someone at a computer that is still signed in cannot make these changes, even if the
 * browser has the password saved. Wrong confirmations are limited like sign-ins.
 */
import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { recoveryCodes, sessions, users } from '../db/schema.ts';
import { clientAddress } from '../security/clientAddress.ts';
import { keyedHash, normalizeRecoveryCode, open } from '../security/crypto.ts';
import { verifyPassword } from '../security/passwords.ts';
import {
  clearRateLimit,
  describeWait,
  hitRateLimit,
  rateLimitBlocked,
} from '../security/rateLimit.ts';
import { checkTotp } from '../security/totp.ts';
import { fail } from '../routes/shared.ts';
import { logActivity } from './activity.ts';
import type { Auth, User } from './sessions.ts';

/** How long a confirmation lasts. */
export const CONFIRMED_FOR_MS = 10 * 60 * 1000;

/** Wrong confirmations allowed per account in {@link CONFIRM_WINDOW_MS}, as for sign-in. */
export const CONFIRM_FAILURES_ALLOWED = 5;
/** The window for the confirmation limits. */
export const CONFIRM_WINDOW_MS = 15 * 60 * 1000;

/** HTTP status meaning "confirm it's you first" (428, Precondition Required). */
export const CONFIRM_STATUS = 428;

/** The answer to a sensitive request without a recent confirmation. */
export const CONFIRM_FIRST = 'Confirm it’s you first: type your password again.';

/** Shown when 2FA is on and no code was given. */
export const CODE_NEEDED =
  'Type the code from your authenticator app (or a recovery code) to confirm.';

/**
 * Use up one recovery code if it matches an unused code of the account.
 *
 * @param app - the server.
 * @param userId - the account.
 * @param code - the code as typed (spaces, dashes and case do not matter).
 * @returns true when a code was accepted (and is now marked as used).
 */
export async function useRecoveryCode(
  app: FastifyInstance,
  userId: number,
  code: string,
): Promise<boolean> {
  const { db, config } = app.ctx;
  const codeHash = keyedHash(config.sessionSecret, normalizeRecoveryCode(code));
  const updated = await db
    .update(recoveryCodes)
    .set({ usedAt: Date.now() })
    .where(
      and(
        eq(recoveryCodes.userId, userId),
        eq(recoveryCodes.codeHash, codeHash),
        isNull(recoveryCodes.usedAt),
      ),
    )
    .returning({ id: recoveryCodes.id });
  return updated.length === 1;
}

/**
 * Check a second-factor code: a 6-digit authenticator code (each one works only once), or
 * one of the recovery codes (which is then used up).
 *
 * @param app - the server.
 * @param user - the account, with 2FA on.
 * @param code - the code as typed.
 * @returns 'totp' or 'recovery' when accepted, null when not.
 */
export async function checkSecondFactor(
  app: FastifyInstance,
  user: User,
  code: string,
): Promise<'totp' | 'recovery' | null> {
  const { db, config } = app.ctx;
  if (/^\s*\d{3}\s?\d{3}\s*$/.test(code) && user.totpSecret) {
    const step = checkTotp(open(config.sessionSecret, user.totpSecret), code, user.totpLastStep);
    if (step === null) return null;
    await db.update(users).set({ totpLastStep: step }).where(eq(users.id, user.id));
    return 'totp';
  }
  return (await useRecoveryCode(app, user.id, code)) ? 'recovery' : null;
}

/**
 * Confirm it's the account owner: the password and, when 2FA is on, a code. On success the
 * session is marked as confirmed for {@link CONFIRMED_FOR_MS}. Limited like sign-in: five
 * wrong tries per account pause confirmation for 15 minutes, and each network address has
 * the sign-in limit.
 *
 * @param app - the server.
 * @param request - the request (for the network address).
 * @param reply - the reply, for a refusal.
 * @param auth - the signed-in session.
 * @param password - the password as typed.
 * @param code - the 2FA or recovery code as typed, if any.
 * @returns when the confirmation runs out (milliseconds since 1970), or null after a
 *          refusal has been sent.
 */
export async function confirmIdentity(
  app: FastifyInstance,
  request: FastifyRequest,
  reply: FastifyReply,
  auth: Auth,
  password: string,
  code: string | undefined,
): Promise<number | null> {
  const { db, config } = app.ctx;
  const user = auth.user;
  const network = await hitRateLimit(
    db,
    `confirm-ip:${clientAddress(request, config.hosted)}`,
    config.signinsPerWindow,
    CONFIRM_WINDOW_MS,
  );
  if (!network.allowed) {
    void fail(
      reply,
      429,
      `Too many attempts from this network. Try again in ${describeWait(network.retryAfterMs)}.`,
    );
    return null;
  }
  const key = `confirm-account:${user.id}`;
  const blocked = await rateLimitBlocked(db, key, CONFIRM_FAILURES_ALLOWED, CONFIRM_WINDOW_MS);
  if (blocked !== null) {
    void fail(reply, 429, `Too many wrong attempts. Try again in ${describeWait(blocked)}.`);
    return null;
  }

  // A wrong guess counts towards the pause and is written to the activity log, so the
  // owner can see that someone at a signed-in browser tried to confirm.
  const refuse = async (message: string) => {
    await hitRateLimit(db, key, Number.MAX_SAFE_INTEGER, CONFIRM_WINDOW_MS);
    await logActivity(app, request, user.id, 'Failed to confirm it’s you');
    void fail(reply, 400, message);
    return null;
  };

  if (!(await verifyPassword(user.passwordHash, password))) {
    return refuse('Your password is not right.');
  }
  if (user.totpSecret) {
    const typed = code?.trim() ?? '';
    // A missing code is not a guess, so it does not count as a wrong attempt.
    if (typed === '') {
      void fail(reply, 400, CODE_NEEDED);
      return null;
    }
    const accepted = await checkSecondFactor(app, user, typed);
    if (!accepted) {
      return refuse(
        'That code is not right. Use the current code from your app, or a recovery code.',
      );
    }
    if (accepted === 'recovery') {
      await logActivity(app, request, user.id, 'Used a recovery code to confirm it’s you');
    }
  }
  await clearRateLimit(db, key);
  const now = Date.now();
  await db.update(sessions).set({ confirmedAt: now }).where(eq(sessions.tokenHash, auth.tokenHash));
  await logActivity(app, request, user.id, 'Confirmed it’s you');
  return now + CONFIRMED_FOR_MS;
}

/**
 * When this session's confirmation runs out, or null when there is none in force.
 *
 * @param auth - the signed-in session.
 * @param now - current time (injectable for tests).
 */
export function confirmedUntil(auth: Auth, now = Date.now()): number | null {
  if (auth.confirmedAt === null) return null;
  const until = auth.confirmedAt + CONFIRMED_FOR_MS;
  return until > now ? until : null;
}

/**
 * Let a sensitive request through only after a recent confirmation in this session.
 * Sends the refusal itself (status 428), so the route only has to stop when this is false.
 *
 * @param reply - the reply, for the refusal.
 * @param auth - the signed-in session.
 * @returns true when the request may go ahead.
 */
export function requireConfirmation(reply: FastifyReply, auth: Auth): boolean {
  if (confirmedUntil(auth) !== null) return true;
  void fail(reply, CONFIRM_STATUS, CONFIRM_FIRST);
  return false;
}

/**
 * End this session's confirmation (after the password changed, for example).
 *
 * @param app - the server.
 * @param auth - the session.
 */
export async function endConfirmation(app: FastifyInstance, auth: Auth): Promise<void> {
  await app.ctx.db
    .update(sessions)
    .set({ confirmedAt: null })
    .where(eq(sessions.tokenHash, auth.tokenHash));
}
