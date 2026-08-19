# Deployment and operations

## Local development

```bash
npm install
docker compose up -d postgres minio
cp apps/api/.env.example apps/api/.env      # fill DATABASE_URL, JWT_SECRET, ENCRYPTION_KEY
npm run db:generate
npm run db:push --workspace=@maple/api      # or npm run db:migrate for the committed migration
npm run db:seed --workspace=@maple/api      # demo firm, staff, leads, cases, automations
npm run dev                                 # API :4000, web :3000
```

The whole stack also runs in containers: `docker compose up --build`.

## Environments

| Component | Target | Notes |
| --- | --- | --- |
| Web | Vercel (or the `apps/web` image) | set `NEXT_PUBLIC_API_URL` to the API's `/api` base |
| API | AWS ECS Fargate / any container host | `apps/api/Dockerfile`, health check `GET /api/health` |
| Database | Amazon RDS for PostgreSQL, Canadian region (`ca-central-1`) | encryption at rest, automated backups |
| Documents | Amazon S3, `ca-central-1`, SSE-KMS, versioning on | MinIO locally, local disk fallback |
| Secrets | AWS Secrets Manager / Vercel env vars | never committed |

## Required configuration

`DATABASE_URL`, `JWT_SECRET`, `ENCRYPTION_KEY` (64 hex chars), `WEB_ORIGIN`, `PORT`.

Optional integrations degrade gracefully to simulation/no-op so the product is fully demoable without
them: `ANTHROPIC_API_KEY` (falls back to deterministic rules), `STRIPE_SECRET_KEY` +
`STRIPE_WEBHOOK_SECRET` (falls back to simulated subscriptions), `TWILIO_*` (calls and SMS are simulated
and still logged), `S3_*` (local storage), SMTP/`RESEND_API_KEY` (messages are recorded, not sent),
`META_VERIFY_TOKEN` (Meta webhook handshake). Two of these double as webhook
authentication once set: `TWILIO_AUTH_TOKEN` verifies `X-Twilio-Signature` and
`META_APP_SECRET` verifies `X-Hub-Signature-256`, so both are required in
production — with `NODE_ENV=production` the provider endpoints reject traffic they
cannot verify. Set `PUBLIC_API_URL` when the API sits behind a proxy so the URL
Twilio signed can be reconstructed.

## Migrations

`apps/api/prisma/migrations` holds the baseline. CI runs `db:push` against a throwaway database;
production uses `npm run db:migrate` (`prisma migrate deploy`) as a release step before the new
containers take traffic.

## CI

`.github/workflows/ci.yml` runs on every PR: install → `db:generate` → `db:push` → typecheck → lint →
build → unit tests → API e2e tests against a Postgres service container, plus a job that builds both
Docker images.

## Backups and disaster recovery

- RDS automated backups, 35-day retention, point-in-time recovery; nightly logical dump to a
  cross-region, versioned, object-locked S3 bucket.
- S3 document bucket: versioning + replication to a second Canadian AZ/region.
- Targets: RPO 15 minutes, RTO 4 hours. Restore drills quarterly, documented in the runbook.

## Observability

Structured JSON logs with request id, tenant id and user id (never PII bodies), `/api/health` for
liveness/readiness, audit log as the tamper-evident record of every mutation, and workflow run records
for automation debugging.
