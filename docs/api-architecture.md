# API architecture

REST over HTTPS, JSON only, global prefix `/api`, OpenAPI at `/api/docs`.
Every request except the explicitly public surfaces carries `Authorization: Bearer <access token>`.

## Request lifecycle

```
helmet → CORS → body parsers (raw body kept for Stripe) → ThrottlerGuard
      → JwtAuthGuard (unless @Public) → RolesGuard (@Roles) → ValidationPipe (whitelist, forbid unknown)
      → controller → service (PrismaService.forTenant(tenantId)) → AuditInterceptor → response
```

- **Tenant scoping** — `PrismaService.forTenant(tenantId)` returns a Prisma client extension that injects
  `tenantId` into every `where` and `create` for tenant-owned models. Services never take a tenant id from
  the request body; it always comes from the verified JWT via `@TenantId()`.
- **Auth** — 15-minute access tokens, rotating refresh tokens (hashed at rest, single use), TOTP MFA
  challenge tokens that cannot be used as access tokens.
- **RBAC** — `@Roles(...)` on controllers/handlers; `CLIENT` accounts can only reach `/portal/*`.
- **Rate limits** — global throttler plus stricter named buckets for `auth` and public intake routes.
- **Audit** — every mutating request records actor, tenant, action, entity, IP and user agent.

## Public (unauthenticated) surfaces

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Firm sign-up (creates tenant + owner) |
| `POST` | `/api/auth/login`, `/api/auth/mfa/verify`, `/api/auth/refresh` | Session establishment |
| `POST` | `/api/public/leads/:tenantSlug` | Website / social / walk-in form capture |
| `GET`/`POST` | `/api/public/leads/meta/:tenantSlug` | Meta lead-ads webhook: `hub.verify_token` handshake + `X-Hub-Signature-256` verified ingest |
| `POST` | `/api/public/leads/whatsapp/:tenantSlug` | WhatsApp inbound message ingest (`X-Twilio-Signature` verified) |
| `GET`/`POST` | `/api/retainers/public/:token[/sign]` | Tokenised retainer view and e-signature |
| `POST` | `/api/billing/webhook` | Stripe webhook (signature verified against raw body) |
| `POST` | `/api/calls/provider-status` | Twilio call status callback (`X-Twilio-Signature` verified) |
| `GET` | `/api/health` | Liveness + database probe |

## Authenticated resource map

| Area | Routes |
| --- | --- |
| CRM | `/contacts`, `/contacts/:id/assign`, `/contacts/:id/auto-assign`, `/contacts/:id/convert`, `/contacts/:id/notes`, `/contacts/:id/family` |
| Cases | `/cases`, `/cases/:id`, `/cases/:id/request-documents`, `/cases/requirements/:id`, `/cases/:id/summary` |
| Tasks & deadlines | `/tasks`, `/deadlines` |
| Calls | `/calls`, `/calls/log`, `/calls/stats` |
| Consultations | `/appointments`, `/appointments/:id/mark-paid` |
| Retainers | `/retainers`, `/retainers/:id/send` |
| Documents | `/documents`, `/documents/:id/download`, `/documents/requests` |
| Communications | `/communications/email`, `/communications/sms`, `/communications/whatsapp` |
| Automations | `/workflows`, `/workflows/metadata`, `/workflows/templates`, `/workflows/:id/test-run` |
| AI | `/ai/triage`, `/ai/case-summary`, `/ai/draft`, `/ai/document-review`, `/ai/ask` |
| Dashboards | `/dashboard/firm`, `/dashboard/pipeline`, `/dashboard/me` |
| Firm admin | `/tenants`, `/offices`, `/users`, `/users/invite`, `/billing/*` |
| Client portal | `/portal/overview`, `/portal/documents`, `/portal/messages` |

## Conventions

- Paginated collections return `{ items, total }`; small scoped collections return arrays.
- Enums are the Prisma enums, sent as strings (`EXPRESS_ENTRY`, `DOCUMENT_COLLECTION`, …).
- Money is always integer cents (`feeCents`), never floats.
- Errors use Nest's shape: `{ statusCode, message, error }`. `409` signals a business rule such as an
  attempt to move a locked tele-caller assignment.
- Idempotent-by-design: repeat lead capture returns `duplicate: true` with the original lead number;
  re-assigning the same tele-caller is a no-op; a signed retainer cannot be signed twice.

## Domain events and automations

Services publish domain events (`LEAD_CREATED`, `LEAD_ASSIGNED`, `CALL_LOGGED`, `APPOINTMENT_BOOKED`,
`RETAINER_SENT`, `RETAINER_SIGNED`, `CASE_CREATED`, `DOCUMENT_UPLOADED`, `DEADLINE_APPROACHING`, …).
The workflow engine resolves enabled workflows for the tenant + trigger, walks the graph
(`trigger → condition → action`), and records a `WorkflowRun` with per-node results so failures are
debuggable. Scheduled triggers are driven by `@nestjs/schedule` cron jobs.
