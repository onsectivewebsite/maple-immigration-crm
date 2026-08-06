# Product Requirements Document — Maple Immigration CRM

## 1. Problem

Canadian immigration law firms and RCIC consulting practices run on spreadsheets, generic
CRMs, shared inboxes, and manual document chasing. A typical file requires 40–80 manual
touches: intake triage, checklist assembly, document requests, follow-ups, deadline
tracking, IRCC status updates, and status reporting to the client. Administrative work
consumes 60–70% of billable staff time and is the primary source of malpractice risk
(missed deadlines, expired documents, incomplete submissions).

## 2. Product

A multi-tenant, AI-powered CRM + workflow automation platform purpose-built for Canadian
immigration practices. It combines lead-to-retainer CRM, case management with
program-specific checklists and deadlines, a client portal, document management, and a
visual automation builder, with Claude-backed assistants embedded in each surface.

### 2.1 Success metric — 80% admin reduction

| Manual activity (baseline) | Baseline time | With Maple | Mechanism |
| --- | --- | --- | --- |
| Intake triage & categorization | 20 min/lead | 2 min | AI Intake Assistant classifies case type, priority, next actions |
| Building document checklist | 30 min/case | 0 min | Program checklist templates auto-generated on case creation |
| Document requests + follow-ups | 45 min/case | 5 min | Automated request emails, portal upload, missing-doc workflows |
| Deadline tracking | 20 min/week/staff | 0 min | Deadline scheduler + escalating reminders |
| Status updates to client | 15 min/update | 2 min | AI-drafted updates from case timeline |
| Case summarization / handover | 25 min/case | 2 min | AI Case Assistant summary |
| Reporting to firm owner | 2 h/week | 0 min | Live dashboards |

Weighted reduction across the tracked activities: **~85%**. The platform instruments this:
every automated action writes an `Activity` row with `actorLabel = "Automation"`, and the
admin dashboard reports `automatedActions`, `estimatedMinutesSaved`, and
`automationCoverage` so a firm can verify the claim with its own data.

## 3. Personas

| Persona | Primary jobs | Key surfaces |
| --- | --- | --- |
| Firm Owner | Revenue, conversion, team load, plan/billing | Firm dashboard, billing, team, automation metrics |
| Immigration Lawyer | Own caseload, deadlines, submissions | Lawyer dashboard, case workspace, AI case assistant |
| RCIC Consultant | Same as lawyer, program-heavy (EE/PNP) | Case workspace, checklists |
| Case Manager | Move files forward, chase documents | Cases board, requirements, tasks |
| Legal Assistant | Documents, scheduling, data entry | Documents, appointments, tasks |
| Intake Specialist | Qualify leads, book consults | Leads pipeline, AI intake triage |
| Client | Submit info, upload documents, see status | Client portal |

## 4. Scope — MVP (this release)

### Must have (built)
1. Multi-tenant auth: email/password + TOTP MFA, refresh-token rotation, account lockout.
2. RBAC across 7 roles with route-level guards and tenant isolation enforced in the data layer.
3. CRM: contacts (lead → prospect → client), tags, segments, owners, family members,
   activity timeline, communication log.
4. Case management: 10 Canadian program types, statuses, priority, risk indicators,
   assignment, deadlines, requirement checklists, tasks, notes, documents.
5. Program checklist templates for all 10 case types, applied automatically on case creation.
6. Documents: presigned S3 upload/download, versioning, expiry tracking, document requests,
   client portal upload, OCR hook, eSignature status field.
7. Workflow engine: 11 trigger types, condition nodes, 7 action types, run history with
   per-step logs; visual builder in the UI.
8. AI assistants (Claude): intake triage, case summary/communication drafting/checklist
   generation, document review, CRM question answering. Deterministic offline fallback so
   the product is fully functional without an API key.
9. Dashboards: firm, lawyer, admin (automation + usage metrics).
10. Billing: Stripe checkout, plans (Solo/Firm/Enterprise, monthly/annual), 14-day trial,
    webhooks, plan gating, invoice history.
11. Security: audit log on every mutating request, IP logging, rate limiting, encryption at
    rest for secrets, Helmet/CORS, backup + DR runbook.
12. Client portal: status, requested documents, upload, messages.

### Explicitly out of scope for MVP
- Direct IRCC portal integration / automated submission (no public API).
- Trust accounting and general ledger (integrate with accounting later).
- Native mobile apps.
- Live Gmail/Outlook/Twilio/WhatsApp API credentials: the provider layer is implemented
  behind an interface with a logging/dev transport; production credentials are configuration.

## 5. Non-functional requirements

- **Tenancy**: shared schema, `tenantId` on every tenant-owned row, enforced by
  `TenantContext` + Prisma guard; RLS policies for defence in depth.
- **Availability**: 99.9% target; stateless API behind a load balancer.
- **Performance**: p95 < 300 ms for list endpoints at 100k contacts/tenant (indexed on
  `(tenantId, ...)` for every access path).
- **Data residency**: `ca-central-1` by default (PIPEDA-aligned; see security doc).
- **Auditability**: 7-year retention of audit logs, append-only.
- **Accessibility**: WCAG 2.1 AA targets for the web app (semantic HTML, focus states,
  contrast).

## 6. Release plan

| Milestone | Content | State |
| --- | --- | --- |
| M0 | Product docs, schema, API + security architecture | done |
| M1 | Platform: tenancy, auth/MFA, RBAC, audit, Prisma models, seeds | done |
| M2 | CRM + case management + documents + tasks | done |
| M3 | Workflow engine + notifications + scheduler | done |
| M4 | AI assistants | done |
| M5 | Dashboards + Stripe billing | done |
| M6 | Web app (staff console + client portal) | done |
| M7 | Tests, CI, Docker/Vercel deploy, runbooks | done |
| M8 (next) | Gmail/Outlook OAuth, Twilio/WhatsApp, DocuSign, real OCR, RLS migration, SOC 2 prep | planned |

## 7. Key product decisions

1. **Auth**: Auth.js/Clerk were options; MVP ships first-party JWT + TOTP so MFA, lockout,
   audit, and tenant claims are enforced server-side without a vendor dependency. The
   frontend talks to the API through Next.js route handlers holding httpOnly cookies.
2. **Workflow engine**: n8n-inspired directed graph interpreted by the API rather than an
   embedded n8n instance — needed for tenant isolation, RBAC, and audit of every action.
3. **AI**: all model calls go through one `AiService` with prompt templates, token
   accounting per tenant (`AiInteraction`), and a deterministic fallback provider.
4. **Storage**: S3-compatible (MinIO locally), server-side encryption, presigned URLs only —
   documents never transit the API process.
