import crypto from 'node:crypto';

// Server-only helpers for the Chargezen API (https://api.chargezen.com/v1).
// Never import this file from a Client Component: it reads your API key's secret.

const API_BASE = (process.env.SMARTYTAP_API_BASE_URL || 'https://api.chargezen.com/v1').replace(/\/$/, '');
const WEBHOOK_TOLERANCE_SECONDS = 300;

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

// Every request sends both halves of the API key: the key ID and the secret.
function authHeaders(): Record<string, string> {
  return {
    'X-Chargezen-Key-Id': requiredEnv('SMARTYTAP_KEY_ID'),
    Authorization: `Bearer ${requiredEnv('SMARTYTAP_API_KEY')}`,
    'Content-Type': 'application/json',
  };
}

export class SmartyTapApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    message: string,
    readonly body: unknown,
  ) {
    super(message);
    this.name = 'SmartyTapApiError';
  }
}

// POST /email/messages answers errors as {"error": "message"}; the other endpoints answer
// {"error": {"code", "message", "failure"}}.
function apiError(status: number, body: unknown): SmartyTapApiError {
  const error = (body as { error?: unknown } | null)?.error;
  if (typeof error === 'string') return new SmartyTapApiError(status, null, error, body);
  if (error && typeof error === 'object') {
    const { code, message } = error as { code?: string; message?: string };
    return new SmartyTapApiError(status, code ?? null, message ?? `HTTP ${status}`, body);
  }
  return new SmartyTapApiError(status, null, `HTTP ${status}`, body);
}

export interface SendEmailInput {
  to: string[];
  subject: string;
  bodyText: string;
  bodyHtml: string;
  /** The same key on a retry sends the email once. Derive it from the thing you are emailing about. */
  idempotencyKey: string;
  sourceRecordType?: string;
  sourceRecordId?: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface EmailResult {
  created: boolean;
  duplicate: boolean;
  dispatched: boolean;
  approval_required: boolean;
  [key: string]: unknown;
}

/**
 * POST /email/messages. Resolves on 201 (sent), 200 (already sent with this idempotency key)
 * and 202 (held until a teammate approves it in Chargezen).
 */
export async function sendTransactionalEmail(input: SendEmailInput): Promise<EmailResult> {
  const from = requiredEnv('SMARTYTAP_FROM_EMAIL');
  const replyTo = process.env.SMARTYTAP_REPLY_TO?.trim();

  const res = await fetch(`${API_BASE}/email/messages`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      message: {
        lane_type: 'application_service',
        from,
        to: input.to,
        ...(replyTo ? { reply_to: [replyTo] } : {}),
        subject: input.subject,
        body_text: input.bodyText,
        body_html: input.bodyHtml,
        idempotency_key: input.idempotencyKey,
        source_record_type: input.sourceRecordType || 'nextjs_app',
        source_record_id: input.sourceRecordId || input.idempotencyKey,
        metadata: input.metadata || {},
      },
    }),
  });

  const data = await res.json().catch(() => null);
  if (![200, 201, 202].includes(res.status)) throw apiError(res.status, data);
  return data as EmailResult;
}

export interface TrackEventInput {
  name: string;
  userId?: string;
  email?: string;
  phone?: string;
  /** Repeat a request with the same key and its events count once. */
  idempotencyKey: string;
  properties?: Record<string, string | number | boolean | null>;
}

/** POST /events (answers 202 with created_count and duplicate_count). */
export async function trackEvent(input: TrackEventInput): Promise<{ created_count: number; duplicate_count: number }> {
  const res = await fetch(`${API_BASE}/events`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Idempotency-Key': input.idempotencyKey },
    body: JSON.stringify({
      events: [
        {
          name: input.name,
          ...(input.userId ? { user_id: input.userId } : {}),
          ...(input.email ? { email: input.email } : {}),
          ...(input.phone ? { phone: input.phone } : {}),
          properties: input.properties || {},
        },
      ],
    }),
  });

  const data = await res.json().catch(() => null);
  if (res.status !== 202) throw apiError(res.status, data);
  return data as { created_count: number; duplicate_count: number };
}

/**
 * Verifies a Standard Webhooks signature: headers `webhook-id`, `webhook-timestamp` and
 * `webhook-signature` (`v1,<base64>`), signed over `${webhookId}.${webhookTimestamp}.${rawBody}`
 * with the base64-decoded `whsec_` secret.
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
