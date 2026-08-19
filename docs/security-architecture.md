# Security Architecture

## 1. Threat model (abbreviated)

| Asset | Threat | Control |
| --- | --- | --- |
| Client PII (passports, UCI, DOB) | Cross-tenant leakage | `tenantId` on every row, `TenantContext` guard in the Prisma layer, RLS policies, tenant-scoped tests |
| Credentials | Password stuffing, phishing | bcrypt (cost 12), TOTP MFA, lockout after 5 failures, refresh-token rotation with reuse detection |
| Documents | Unauthorized download | Presigned, short-lived (5 min) S3 URLs; SSE-S3/KMS at rest; RBAC + ownership checks before signing |
| API | Abuse / scraping | Global throttling (100 req/min/IP), stricter auth throttle (10/min), payload size limits |
| Insider access | Unlogged access to client files | Append-only `AuditLog` on every mutating request incl. IP + user agent; `Activity` timeline per record |
| Secrets (MFA seeds, provider tokens) | Database compromise | AES-256-GCM envelope encryption with `ENCRYPTION_KEY` (KMS-managed in prod) |

## 2. Identity and access

- **Authentication**: `POST /auth/login` → if `mfaEnabled`, returns `mfaRequired` + a short-lived
  MFA challenge token; `POST /auth/mfa/verify` exchanges TOTP for the token pair.
  Access token: 15 min JWT (`sub`, `tid`, `role`, `cid`). Refresh token: 30 days, stored
  hashed (SHA-256), rotated on use, revoked family on reuse.
- **MFA**: TOTP (otplib), QR provisioning, mandatory for `FIRM_OWNER` and `SUPER_ADMIN`
  (enforced by `MfaRequiredGuard` on privileged routes).
- **RBAC**: `@Roles(...)` decorator + `RolesGuard`. Matrix:

| Capability | SUPER_ADMIN | FIRM_OWNER | LAWYER | CONSULTANT | CASE_MANAGER | ASSISTANT | CLIENT |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Manage tenants/plans | ✔ | own firm | – | – | – | – | – |
| Invite/deactivate users | ✔ | ✔ | – | – | – | – | – |
| View all firm cases | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | own only |
| Edit case / status | ✔ | ✔ | ✔ | ✔ | ✔ | – | – |
| Delete records | ✔ | ✔ | – | – | – | – | – |
| Manage workflows | ✔ | ✔ | ✔ | ✔ | – | – | – |
| Upload documents | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | own only |
| Billing | ✔ | ✔ | – | – | – | – | – |
| AI assistants | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | – |

- **Client scoping**: `CLIENT` users carry `cid` (contactId); every portal query is filtered
  by `contactId`, independent of any client-supplied identifier.

## 3. Tenant isolation

Three layers:

1. **Application**: `AsyncLocalStorage`-backed `TenantContext` set by `TenantGuard` from the
   JWT `tid` claim. Services never take a tenant id from the request body or query string.
2. **Data access**: `PrismaService.forTenant()` returns a client extension that injects
   `tenantId` into every `where` clause and `data` payload for tenant-owned models, and
   throws if a query would cross tenants. Unit tests assert isolation.
3. **Database (production)**: `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` with
   `USING (tenant_id = current_setting('app.tenant_id')::text)`, and the API setting
   `app.tenant_id` per transaction. Migration template in
   `apps/api/prisma/rls/README.md`.

## 4. Encryption

- **In transit**: TLS 1.2+ terminated at the edge; HSTS (`max-age=63072000; includeSubDomains; preload`);
  secure, httpOnly, `SameSite=Lax` cookies; internal service traffic inside the VPC.
- **At rest**: RDS storage encryption (AWS KMS, CMK per environment); S3 SSE-KMS; encrypted
  automated snapshots. Field-level AES-256-GCM for MFA secrets and third-party tokens via
  `CryptoService` (random 12-byte IV, auth tag stored with the ciphertext).

## 5. Auditing and monitoring

- `AuditInterceptor` records every non-GET request: user, tenant, method, path, status,
  entity, IP (`X-Forwarded-For` aware), user agent. Reads of sensitive collections are
  logged with `RECORD_READ` at the service level.
- Audit logs are append-only (no update/delete endpoints); retention 7 years.
- Structured JSON logs; recommended sinks: CloudWatch → OpenSearch, alerting on
  `AUTH_FAILURE` spikes, `RATE_LIMIT`, `TENANT_VIOLATION` (any occurrence pages on-call).

## 6. Canadian privacy compliance (PIPEDA + provincial)

| Requirement | Implementation |
| --- | --- |
| Accountability | Named privacy officer per tenant field; audit trail |
| Limiting collection | Intake forms capture only program-relevant fields; `consentToContact` flag |
| Consent | Explicit consent captured at intake and on portal registration; withdrawal endpoint deactivates automations |
| Safeguards | Controls in §2–§4 |
| Access & correction | `GET /clients/me/export` (portal) and `GET /contacts/:id/export` produce a full JSON/CSV subject-access package |
| Retention | Configurable retention job; default purge of closed-file documents after 7 years (LSO record-keeping requirement) |
| Data residency | Default `ca-central-1` for RDS + S3; AI processing disclosed in the DPA, no training on tenant data (Anthropic zero-retention configuration) |
| Breach reporting | Runbook in `docs/deployment.md` §6 with 72h notification workflow |
| Law-society duties | Confidentiality (tenant isolation), conflict checks on contact creation (duplicate detection), file retention |

## 7. Application security controls

- Input validation with `class-validator` DTOs and a global `ValidationPipe`
  (`whitelist: true`, `forbidNonWhitelisted: true`) — no mass assignment.
- Parameterized queries only (Prisma); no raw SQL string interpolation.
- Helmet: CSP, frame-ancestors none, referrer-policy, no-sniff.
- CORS restricted to the configured web origin, credentials allowed.
- Stripe webhooks verified with signing secret over the raw body.
- Meta lead-ads webhooks verified with `X-Hub-Signature-256` (HMAC-SHA256 of the raw
  body with `META_APP_SECRET`); Twilio callbacks with `X-Twilio-Signature`
  (HMAC-SHA1 of the absolute URL plus sorted form parameters with the auth token).
  Comparisons are constant time, and with `NODE_ENV=production` an unconfigured
  provider secret rejects the request instead of trusting it.
- Rate limiting via `@nestjs/throttler`; auth endpoints have a dedicated tighter bucket.
- Upload restrictions: extension/MIME allowlist, 50 MB cap, checksum stored, AV scan hook.
- Dependency and secret scanning in CI (`npm audit`, gitleaks-style pre-commit check).

## 8. Backup and disaster recovery

- RDS automated backups, 35-day retention, PITR (5-minute RPO); nightly logical dump to a
  versioned, object-locked S3 bucket in a second region.
- S3 documents: versioning + cross-region replication.
- **RPO 5 min / RTO 1 h.** Quarterly restore drill; procedure and verification checklist in
  `docs/deployment.md` §5.
