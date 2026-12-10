# SmartyTap Next.js SaaS Starter (App Router + TypeScript)

Zero-dependency Next.js App Router + TypeScript starter wiring transactional OTP/welcome emails (`POST https://api.chargezen.com/api/v1/external/email/messages`), custom-event onboarding flows (`POST /api/v1/external/events`), Standard Webhooks (`whsec_*`) delivery reconciliation, and `.cursor/mcp.json` for `https://mcp.chargezen.com/mcp/smartytap`. SmartyTap plans start at **US$20/mo** (25,000 emails, 250 SMS, 2,500 contacts; zero per-seat fees).

## Environment Variables (`.env.example`)

| Variable | Required | `ShopApiKey` Scope | Description |
|---|---|---|---|
| `SMARTYTAP_API_KEY` | Yes | `email:send`, `events:write` | Workspace `ShopApiKey` (`esk_*`) from Chargezen Settings → API keys. |
| `SMARTYTAP_API_BASE_URL` | No | — | Defaults to `https://api.chargezen.com`. |
| `SMARTYTAP_FROM_EMAIL` | Yes | — | Verified sending address on your domain. |
| `SMARTYTAP_REPLY_TO` | No | — | Optional reply-to routed to your SmartyTap shared AI inbox. |
| `SMARTYTAP_WEBHOOK_SECRET` | Yes (webhooks) | — | Standard Webhooks secret (`whsec_<base64>`) from webhook creation. |

## 60-Second Quickstart

```bash
git clone https://github.com/Chargezen/smartytap-nextjs-saas-starter.git
cd smartytap-nextjs-saas-starter
cp .env.example .env.local
# Add SMARTYTAP_API_KEY and SMARTYTAP_FROM_EMAIL to .env.local

npm install
npm run typecheck
npm run dev
```

Send a smoke-test OTP email and trigger the `OTP requested` lifecycle event:

```bash
curl -X POST http://localhost:3000/api/auth/otp \
  -H "Content-Type: application/json" \
  -d '{"userId":"usr_42","email":"ada@example.com"}'
```

## Canonical Docs, Markdown Mirrors & Agent Skills

- Next.js guide: https://chargezen.com/docs/smartytap/guides/nextjs ([Markdown mirror](https://chargezen.com/docs/smartytap/guides/nextjs.md))
- Resend migration diff: https://chargezen.com/docs/smartytap/migrations/resend ([Markdown mirror](https://chargezen.com/docs/smartytap/migrations/resend.md))
- Compact AI developer spec: https://chargezen.com/llms-smartytap-dev.md
- Claude Code MCP: `claude mcp add --transport http smartytap https://mcp.chargezen.com/mcp/smartytap`
- Open Agent Skills: `npx skills add Chargezen/skills`

## Troubleshooting & Deliverability

- **Serverless / Edge / Railway port-25 blocks:** Uses HTTPS `fetch` on port 443, so it runs cleanly on Vercel, Railway, Render, Fly.io, and Cloudflare Workers without outbound SMTP ports.
- **DNS authentication:** Authenticate SPF, DKIM, and DMARC in SmartyTap via 1-click Cloudflare DNS before production traffic.
- **Error codes:** `201 Created` = queued; `200 OK` = idempotent replay; `401` = invalid or missing scope (`email:send` / `events:write`); `409 PERSON_CONFLICT` = duplicate contact identifier (do not auto-retry); `422` = unverified sender or disallowed `lane_type`.

## Honest Scope Note

If your Next.js app strictly needs lightweight transactional-only email paired with React Email and will never need lifecycle onboarding drips, SMS, or a shared reply inbox, **Resend** is a strong minimalist option. SmartyTap is built for teams who want transactional email, lifecycle flows, SMS (`POST /api/v1/external/sms/messages`), and an AI reply inbox without stitching four separate vendors.

## License

MIT — see [LICENSE](LICENSE).
