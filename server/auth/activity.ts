/**
 * The security activity log: one row per sign-in or security change (password, two-factor
 * authentication, recovery codes, confirmations, sessions ended). The Security center shows
 * the most recent rows so the owner can spot something they did not do.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { activity } from '../db/schema.ts';
import { describeDevice } from './sessions.ts';

/**
 * Write one security event for an account.
 *
 * @param app - the server.
 * @param request - the request that caused it (its browser is recorded as the device).
 * @param userId - the account.
 * @param event - a short sentence for the Security center, for example "Password changed".
 */
export async function logActivity(
  app: FastifyInstance,
  request: FastifyRequest,
  userId: number,
  event: string,
): Promise<void> {
  await app.ctx.db.insert(activity).values({
    userId,
    event,
    device: describeDevice(request.headers['user-agent']),
    at: Date.now(),
  });
}
