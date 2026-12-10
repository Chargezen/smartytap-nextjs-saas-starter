import { NextResponse } from 'next/server';
import { SmartyTapApiError, sendTransactionalEmail } from '@/lib/smartytap';
import { CODE_TTL_MS, findChallenge, issueCode, markSent } from '@/lib/otp-store';

// POST /api/auth/otp  {"email": "...", "requestId": "<uuid>", "userId"?: "..."}
//
// Emails a one-time sign-in code. The client makes `requestId` once per sign-in attempt and sends
// the same one on every retry, so a retry never emails a second code once Chargezen accepted the
// first. Check the code with POST /api/auth/otp/verify.
//
// Before production: rate-limit this route per email and per IP, and replace the in-memory store
// in src/lib/otp-store.ts.

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{16,100}$/;

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const requestId = typeof body?.requestId === 'string' ? body.requestId : '';
  const userId = typeof body?.userId === 'string' && body.userId ? body.userId : undefined;

  if (!EMAIL_PATTERN.test(email) || !REQUEST_ID_PATTERN.test(requestId)) {
    return NextResponse.json({ error: 'Send an email and a requestId (16-100 letters, digits, - or _).' }, { status: 400 });
  }

  const existing = findChallenge(requestId);
  if (existing && existing.email !== email) {
    return NextResponse.json({ error: 'This requestId belongs to another email. Make a new one.' }, { status: 409 });
  }
  if (existing?.sent) {
    // A retry of a request whose email Chargezen already accepted: don't send another code.
    return NextResponse.json({ requestId, status: 'sent' }, { status: 202 });
  }

  // First try, or the earlier try never reached Chargezen: issue a code and send it.
  const { challenge, code } = issueCode(requestId, email, userId);
  const minutes = Math.round(CODE_TTL_MS / 60000);

  try {
    const result = await sendTransactionalEmail({
      to: [email],
      subject: 'Your sign-in code',
      bodyText: `Your sign-in code is ${code}. It expires in ${minutes} minutes. If you didn't ask for it, ignore this email.`,
      bodyHtml: `<p>Your sign-in code is <strong>${code}</strong>.</p><p>It expires in ${minutes} minutes. If you didn't ask for it, ignore this email.</p>`,
      // One key per code issued for this request: a retry of the same send is sent once.
      idempotencyKey: `otp:${requestId}:${challenge.issue}`,
      sourceRecordType: 'auth_otp',
      sourceRecordId: requestId,
      metadata: { flow: 'sign_in_code' },
    });
    markSent(requestId);

    if (result.approval_required) {
      // 202 from Chargezen: the email waits for a teammate's approval, so it hasn't gone out yet.
      return NextResponse.json({ requestId, status: 'held_for_approval' }, { status: 202 });
    }
    return NextResponse.json({ requestId, status: 'sent' }, { status: 202 });
  } catch (error) {
    if (error instanceof SmartyTapApiError) {
      console.error('SmartyTap email refused', error.status, error.code, error.message);
      return NextResponse.json({ error: 'We could not send the code. Try again shortly.' }, { status: 502 });
    }
    throw error;
  }
}
