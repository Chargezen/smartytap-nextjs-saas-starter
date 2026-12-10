import crypto from 'node:crypto';

const API_BASE = (process.env.SMARTYTAP_API_BASE_URL || 'https://api.chargezen.com').replace(/\/$/, '');
const WEBHOOK_TOLERANCE_SECONDS = 300;

function apiKey(): string {
  const key = process.env.SMARTYTAP_API_KEY?.trim();
  if (!key) throw new Error('SMARTYTAP_API_KEY is not configured');
  return key;
}

export interface SendEmailInput {
  to: string[];
  subject: string;
  bodyText: string;
  bodyHtml: string;
  idempotencyKey: string;
  sourceRecordType?: string;
  sourceRecordId?: string;
  metadata?: Record<string, string | number | boolean>;
}

export async function sendTransactionalEmail(input: SendEmailInput) {
  const from = process.env.SMARTYTAP_FROM_EMAIL?.trim();
  if (!from) throw new Error('SMARTYTAP_FROM_EMAIL is not configured');

  const replyTo = process.env.SMARTYTAP_REPLY_TO?.trim();
  const res = await fetch(`${API_BASE}/api/v1/external/email/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': input.idempotencyKey,
    },
    body: JSON.stringify({
      message: {
        from,
        to: input.to,
        ...(replyTo ? { reply_to: [replyTo] } : {}),
        subject: input.subject,
        body_text: input.bodyText,
        body_html: input.bodyHtml,
        source_record_type: input.sourceRecordType || 'nextjs_app',
        source_record_id: input.sourceRecordId || input.idempotencyKey,
        idempotency_key: input.idempotencyKey,
        lane_type: 'application_service',
        metadata: input.metadata || {},
      },
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (![200, 201, 202].includes(res.status)) {
    throw new Error(`SmartyTap email error (${res.status}): ${JSON.stringify(data)}`);
  }
  return data;
}

export interface TrackEventInput {
  name: string;
  userId?: string;
  email?: string;
  phone?: string;
  idempotencyKey: string;
  properties?: Record<string, string | number | boolean | null>;
}

export async function trackLifecycleEvent(input: TrackEventInput) {
  const res = await fetch(`${API_BASE}/api/v1/external/events`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': input.idempotencyKey,
    },
    body: JSON.stringify({
      events: [
        {
          name: input.name,
          ...(input.userId ? { user_id: input.userId } : {}),
          ...(input.email ? { email: input.email } : {}),
          ...(input.phone ? { phone: input.phone } : {}),
          time: new Date().toISOString(),
          properties: input.properties || {},
        },
      ],
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (res.status !== 202) {
    throw new Error(`SmartyTap events error (${res.status}): ${JSON.stringify(data)}`);
  }
  return data;
}

/**
 * Verifies Standard Webhooks signatures emitted by Chargezen WebhookEndpoint:
 * headers `webhook-id`, `webhook-timestamp`, `webhook-signature` (`v1,<base64>`),
 * signed over `${webhookId}.${webhookTimestamp}.${rawBody}` using base64-decoded `whsec_` secret.
 */
export function verifySmartyTapWebhook(params: {
  rawBody: string;
  webhookId: string;
  webhookTimestamp: string;
  webhookSignature: string;
  secret: string;
  nowSeconds?: number;
}): boolean {
  const { rawBody, webhookId, webhookTimestamp, webhookSignature, secret } = params;
  if (!webhookId || !webhookTimestamp || !webhookSignature || !secret) return false;

  const ts = Number.parseInt(webhookTimestamp, 10);
  if (!Number.isFinite(ts)) return false;
  const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - ts) > WEBHOOK_TOLERANCE_SECONDS) return false;

  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const expected = crypto
    .createHmac('sha256', key)
    .update(`${webhookId}.${webhookTimestamp}.${rawBody}`, 'utf8')
    .digest('base64');

  const expectedBuf = Buffer.from(expected, 'utf8');
  return webhookSignature.split(/\s+/).some((token) => {
    if (!token.startsWith('v1,')) return false;
    const providedBuf = Buffer.from(token.slice(3), 'utf8');
    return expectedBuf.length === providedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf);
  });
}
