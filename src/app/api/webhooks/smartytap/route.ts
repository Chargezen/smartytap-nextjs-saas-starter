import { NextResponse } from 'next/server';
import { verifySmartyTapWebhook } from '@/lib/smartytap';

// The body is {id, type, timestamp, data}; webhook-id is the same on every retry of one event.
// DEMO ONLY: this Set forgets on restart and isn't shared between instances. Record handled
// webhook ids in your database (unique index) before production.
const seenEventIds = new Set<string>();

export async function POST(req: Request) {
  const rawBody = await req.text();
  const webhookId = req.headers.get('webhook-id') || '';
  const webhookTimestamp = req.headers.get('webhook-timestamp') || '';
  const webhookSignature = req.headers.get('webhook-signature') || '';
  const secret = process.env.SMARTYTAP_WEBHOOK_SECRET || '';

  const valid = verifySmartyTapWebhook({
    rawBody,
    webhookId,
    webhookTimestamp,
    webhookSignature,
    secret,
  });

  if (!valid) {
    return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 });
  }

  if (seenEventIds.has(webhookId)) {
    return NextResponse.json({ received: true, duplicate: true, webhookId });
  }
  seenEventIds.add(webhookId);

  const event = JSON.parse(rawBody);
  return NextResponse.json({
    received: true,
    duplicate: false,
    webhookId,
    type: event.type ?? null,
  });
}
