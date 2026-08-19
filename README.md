# Maple Immigration CRM

AI-powered CRM and workflow automation SaaS for Canadian immigration law firms and RCIC
consulting practices.

- `apps/api` — NestJS + Prisma + PostgreSQL multi-tenant backend
- `apps/web` — Next.js (App Router) + Tailwind staff console and client portal
- `docs/` — PRD, database schema, API architecture, security architecture, UX flows, deployment

See [`docs/prd.md`](docs/prd.md) for product scope and [`docs/deployment.md`](docs/deployment.md)
for how to run it.

## Quick start

```bash
npm install
cp .env.example .env            # docker-compose credentials (no defaults are baked in)
cp apps/api/.env.example apps/api/.env
docker compose up -d postgres
npm run db:push --workspace=@maple/api
npm run db:seed --workspace=@maple/api
npm run dev
```

API: http://localhost:4000/api (Swagger at `/api/docs`) — Web: http://localhost:3000
