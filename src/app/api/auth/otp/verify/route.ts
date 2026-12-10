import { NextResponse } from 'next/server';
import { trackEvent } from '@/lib/smartytap';
import { verifyCode } from '@/lib/otp-store';

// POST /api/auth/otp/verify  {"requestId": "<the same uuid>", "code": "123456"}
//
// Checks the code emailed by POST /api/auth/otp. On success this starter only answers
// {"verified": true}; create your own session or cookie here.

const MESSAGES = {
  not_found: 'That code has expired or was never sent. Ask for a new one.',
  expired: 'That code has expired. Ask for a new one.',
  too_many_attempts: 'Too many wrong codes. Ask for a new one.',
  wrong_code: 'That code is not right. Check the email and try again.',
} as const;

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const requestId = typeof body?.requestId === 'string' ? body.requestId : '';
  const code = typeof body?.code === 'string' ? body.code.trim() : '';
  if (!requestId || !/^\d{6}$/.test(code)) {
    return NextResponse.json({ error: 'Send the requestId and the 6-digit code.' }, { status: 400 });
  }

  const outcome = verifyCode(requestId, code);
  if (!outcome.ok) {
    return NextResponse.json({ error: MESSAGES[outcome.reason] }, { status: outcome.reason === 'wrong_code' ? 401 : 410 });
  }

  const { email, userId } = outcome.challenge;

  // Start any "Custom event" flow on "Signed in". Keyed by the request, so a retry counts once.
  // Tracking must never block sign-in, so a failure is logged and ignored.
  try {
    await trackEvent({
      name: 'Signed in',
      email,
      userId,
      idempotencyKey: `signed-in:${requestId}`,
      properties: { method: 'email_code' },
    });
  } catch (error) {
    console.error('SmartyTap event not recorded', error);
  }

  // TODO: create your session here (e.g. set an HttpOnly cookie for `email` / `userId`).
  return NextResponse.json({ verified: true, email });
}
