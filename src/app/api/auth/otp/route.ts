import { NextResponse } from 'next/server';
import { sendTransactionalEmail, trackLifecycleEvent } from '@/lib/smartytap';

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body?.email || !body?.userId) {
    return NextResponse.json({ error: 'userId and email are required' }, { status: 400 });
  }

  const code = String(Math.floor(100000 + Math.random() * 900000));
  const idempotencyKey = body.idempotencyKey || `otp-${body.userId}-${Date.now()}`;

  const emailResult = await sendTransactionalEmail({
    to: [body.email],
    subject: `Your verification code is ${code}`,
    bodyText: `Enter ${code} within 10 minutes to finish signing in.`,
    bodyHtml: `<p>Enter <strong>${code}</strong> within 10 minutes to finish signing in.</p>`,
    idempotencyKey,
    sourceRecordType: 'auth_otp',
    sourceRecordId: String(body.userId),
    metadata: { flow: 'login_otp', user_id: String(body.userId) },
  });

  const eventResult = await trackLifecycleEvent({
    name: 'OTP requested',
    userId: String(body.userId),
    email: String(body.email),
    idempotencyKey: `evt-${idempotencyKey}`,
    properties: { channel: 'email', framework: 'nextjs-app-router' },
  });

  return NextResponse.json({ ok: true, email: emailResult, event: eventResult }, { status: 201 });
}
