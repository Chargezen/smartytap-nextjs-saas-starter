import crypto from 'node:crypto';

/**
 * DEMO STORE: REPLACE BEFORE PRODUCTION.
 *
 * Sign-in codes live in this process's memory, so they are lost on restart and are not shared
 * between serverless instances (on Vercel, a verify request can land on an instance that never saw
 * the code). Move this to your database or Redis: keep the same fields, store only the hash, and
 * make `recordAttempt` an atomic increment.
 */

export const CODE_TTL_MS = 10 * 60 * 1000;
export const MAX_ATTEMPTS = 5;

export interface OtpChallenge {
  requestId: string;
  email: string;
  userId?: string;
  codeHash: string;
  salt: string;
  expiresAt: number;
  attempts: number;
  /** How many codes this request has issued; part of the email's idempotency key. */
  issue: number;
  /** True once Chargezen accepted the email (201, 200 or 202). */
  sent: boolean;
}

const challenges = new Map<string, OtpChallenge>();

function hashCode(code: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

function sweepExpired(now: number) {
  for (const [id, challenge] of challenges) {
    if (challenge.expiresAt <= now) challenges.delete(id);
  }
}

export function findChallenge(requestId: string): OtpChallenge | undefined {
  const now = Date.now();
  sweepExpired(now);
  return challenges.get(requestId);
}

/** Issues a new 6-digit code for this request and returns it in plain text exactly once, to email it. */
export function issueCode(requestId: string, email: string, userId?: string): { challenge: OtpChallenge; code: string } {
  const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
  const salt = crypto.randomBytes(16).toString('hex');
  const previous = challenges.get(requestId);
  const challenge: OtpChallenge = {
    requestId,
    email,
    userId,
    codeHash: hashCode(code, salt),
    salt,
    expiresAt: Date.now() + CODE_TTL_MS,
    attempts: 0,
    issue: (previous?.issue ?? 0) + 1,
    sent: false,
  };
  challenges.set(requestId, challenge);
  return { challenge, code };
}

export function markSent(requestId: string) {
  const challenge = challenges.get(requestId);
  if (challenge) challenge.sent = true;
}

export type VerifyOutcome =
  | { ok: true; challenge: OtpChallenge }
  | { ok: false; reason: 'not_found' | 'expired' | 'too_many_attempts' | 'wrong_code' };

/** Checks a code. A correct code is used up; five wrong ones end the request. */
export function verifyCode(requestId: string, code: string): VerifyOutcome {
  const challenge = challenges.get(requestId);
  if (!challenge || !challenge.sent) return { ok: false, reason: 'not_found' };
  if (challenge.expiresAt <= Date.now()) {
    challenges.delete(requestId);
    return { ok: false, reason: 'expired' };
  }
  if (challenge.attempts >= MAX_ATTEMPTS) {
    challenges.delete(requestId);
    return { ok: false, reason: 'too_many_attempts' };
  }
  challenge.attempts += 1;

  const expected = Buffer.from(challenge.codeHash, 'hex');
  const given = Buffer.from(hashCode(code, challenge.salt), 'hex');
  if (!crypto.timingSafeEqual(expected, given)) return { ok: false, reason: 'wrong_code' };

  challenges.delete(requestId);
  return { ok: true, challenge };
}
