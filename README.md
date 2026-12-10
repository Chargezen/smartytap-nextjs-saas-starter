# SmartyTap Next.js SaaS Starter (App Router + TypeScript)

A small Next.js App Router + TypeScript app that uses the Chargezen API (`https://api.chargezen.com/v1`) for SmartyTap email and events:

- **Sign in with an emailed code**: `POST /api/auth/otp` emails a 6-digit code through `POST /email/messages`, and `POST /api/auth/otp/verify` checks it, then records a `Signed in` event through `POST /events` so your onboarding flows can start from it.
- **Webhooks**: `POST /api/webhooks/smartytap` verifies Standard Webhooks signatures (`whsec_...`).
- **MCP**: `.cursor/mcp.json` points Cursor at `https://mcp.chargezen.com/mcp/smartytap`.

It has no dependencies beyond Next.js and React; the API calls use `fetch`.

SmartyTap Starter is **US$20/mo** with unlimited contacts, 25,000 emails a month and 250 SMS credits, with no per-seat fees.

## Environment variables (`.env.example`)

| Variable | Required | API key scope | Description |
|---|---|---|---|
| `SMARTYTAP_KEY_ID` | Yes | — | The API key's key ID (`ekid_...`), sent as `X-Chargezen-Key-Id`. |
| `SMARTYTAP_API_KEY` | Yes | `email:send`, `events:write` | The API key's secret (`esk_...`), sent as `Authorization: Bearer`. Server-only: never prefix it with `NEXT_PUBLIC_`. |
| `SMARTYTAP_API_BASE_URL` | No | — | Defaults to `https://api.chargezen.com/v1`. |
| `SMARTYTAP_FROM_EMAIL` | Yes | — | A sending address on a domain you verified in SmartyTap. |
| `SMARTYTAP_REPLY_TO` | No | — | Optional reply-to address, for example one that lands in your SmartyTap inbox. |
| `SMARTYTAP_WEBHOOK_SECRET` | For webhooks | — | Signing secret (`whsec_...`) shown when you add the webhook. |

Create the key in Chargezen **Settings > API keys**. The key ID and the secret are shown once, when you create it; copy both.

## Quickstart

Needs Node.js 20.9 or later.

```bash
git clone https://github.com/Chargezen/smartytap-nextjs-saas-starter.git
cd smartytap-nextjs-saas-starter
cp .env.example .env.local
# Fill in SMARTYTAP_KEY_ID, SMARTYTAP_API_KEY and SMARTYTAP_FROM_EMAIL in .env.local

npm install
npm run typecheck
npm run dev
```

Open http://localhost:3000 and sign in with your own email, or call the routes directly. The client makes one `requestId` per sign-in attempt and sends the same one on a retry, so a retry never emails a second code:

```bash
REQ=$(uuidgen)
curl -X POST http://localhost:3000/api/auth/otp \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"ada@example.com\",\"requestId\":\"$REQ\"}"

# then, with the code from the email:
curl -X POST http://localhost:3000/api/auth/otp/verify \
  -H "Content-Type: application/json" \
  -d "{\"requestId\":\"$REQ\",\"code\":\"123456\"}"
```

Calling the Chargezen API directly:

```bash
curl -X POST https://api.chargezen.com/v1/events \
  -H "X-Chargezen-Key-Id: $SMARTYTAP_KEY_ID" \
  -H "Authorization: Bearer $SMARTYTAP_API_KEY" \
  -H "Idempotency-Key: signup-usr_42" \
  -H "Content-Type: application/json" \
  -d '{"events":[{"name":"Signed up","user_id":"usr_42","email":"ada@example.com"}]}'
```

### Before production

- **Replace the code store.** `src/lib/otp-store.ts` keeps codes in memory: they vanish on restart and aren't shared between serverless instances. Store the same fields (hash only) in your database or Redis.
- **Create a session** where `src/app/api/auth/otp/verify/route.ts` says `TODO`; this starter only answers `{"verified": true}`.
- **Rate-limit** `POST /api/auth/otp` per email and per IP.
- **Record handled webhook ids** in your database; the in-memory `Set` in the webhook route is for the demo only.

## Docs

- Next.js App Router guide: https://chargezen.com/docs/smartytap/guides/nextjs-app-router ([Markdown](https://chargezen.com/docs/smartytap/guides/nextjs-app-router.md))
- Migrating from Resend: https://chargezen.com/docs/smartytap/migrations/resend ([Markdown](https://chargezen.com/docs/smartytap/migrations/resend.md))
- Compact developer spec for AI agents: https://chargezen.com/llms-smartytap-dev.md
- Claude Code MCP: `claude mcp add --transport http smartytap https://mcp.chargezen.com/mcp/smartytap`
- Agent skills: `npx skills add Chargezen/skills`

## Troubleshooting

- **Serverless hosts that block SMTP ports:** everything here is HTTPS on port 443, so it runs on Vercel, Railway, Render and Fly.io.
- **Authentication:** set up SPF, DKIM and DMARC for your sending domain in SmartyTap before sending real traffic.
- **Responses from `POST /email/messages`:** `201` sent; `200` already sent with this `idempotency_key` (nothing sent again); `202` held until a teammate approves it in Chargezen. Errors come back as `{"error": "message"}`: `401` the key ID or secret is missing or wrong; `403` the key lacks `email:send`; `422` the message was refused, for example an unverified sender or a `lane_type` the key isn't allowed to use.
- **Responses from `POST /events`:** `202` recorded (with `created_count` and `duplicate_count`). Errors come back as `{"error": {"code", "message", "failure"}}`: `401` key missing or invalid; `403` `API_KEY_SCOPE_REQUIRED` (the key lacks `events:write`) or `PERMISSION_REQUIRED` (the teammate the key acts for lost access); `422` invalid events.
- **Both headers are required.** A request with only `Authorization: Bearer` and no `X-Chargezen-Key-Id` gets `401`.

## Honest scope note

If your app only needs transactional email rendered with React Email, and will never need lifecycle flows, SMS or a shared reply inbox, **Resend** is a strong minimal option. SmartyTap is for teams that want transactional email, lifecycle flows started from product events, SMS and a reply inbox in one place.

## License

MIT — see [LICENSE](LICENSE).
