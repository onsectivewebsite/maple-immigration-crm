# Database schema

PostgreSQL, managed with Prisma (`apps/api/prisma/schema.prisma` is the source of truth).
Single database, **shared schema with a mandatory `tenantId` on every tenant-owned table**; access is
funnelled through `PrismaService.forTenant(tenantId)`, which injects the tenant filter into every read
and write, so a missing `where` clause cannot leak another firm's data.

## Tenancy and identity

| Model | Purpose |
| --- | --- |
| `Tenant` | The firm: slug, branding, `soloPractitioner`, Twilio/WhatsApp numbers, default consultation fee, plan, billing interval, seats, trial end, Stripe ids |
| `TenantCounter` | Per-firm sequences (`lead`, `client`, case file numbers) — unique on `(tenantId, name)`, incremented atomically to produce `LEAD-000123` / `CL-000045` |
| `Office` | Multiple locations per firm; staff, leads and cases can each belong to one |
| `User` | Staff and client logins: role, status, office, password hash, TOTP secret, last login/IP |
| `RefreshToken` | Hashed, single-use, rotating refresh tokens |
| `AuditLog` | Actor, tenant, action, entity, IP, user agent, before/after metadata |

Roles: `SUPER_ADMIN`, `FIRM_OWNER`, `LAWYER`, `CONSULTANT`, `CASE_MANAGER`, `FILING_MANAGER`,
`TELECALLER`, `ASSISTANT`, `CLIENT`.

## CRM

| Model | Purpose |
| --- | --- |
| `Contact` | Lead or client: `leadNumber`, `clientNumber`, type, status, `leadSource`, `sourceDetail`, score, segment, consent flags, `telecallerId` + `assignedAt` (**ownership lock**), office, assigned staff |
| `FamilyMember` | Dependants and sponsors attached to a contact |
| `Note`, `Activity` | Free-text notes and the immutable timeline (calls, emails, status changes, AI actions) |
| `Tag`, `ContactTag` | Segmentation |
| `CallLog` | Twilio (or simulated) calls: direction, numbers, status, `outcome`, duration, recording, notes, `startedAt` |
| `Message` | Email/SMS/WhatsApp/portal messages with direction, provider id and delivery status |
| `Appointment` | Consultations: `consultationType` (FREE/PAID), `feeCents`, `paymentStatus`, `paymentReference`, location/video link |
| `Retainer` | Agreement body, `feeCents`, status, `signToken`, sent/expiry/signed timestamps, signer name + IP |

## Cases and filing

| Model | Purpose |
| --- | --- |
| `Case` | `fileNumber`, `caseType` (PR, Express Entry, PNP, work/study/visitor, sponsorship, citizenship, refugee, appeal), status, `filingStage`, `filingManagerId`, assigned lawyer, fee, risk level, AI summary, IRCC reference |
| `CaseRequirement` | Checklist item: name, description, `required`, status, due date, linked document |
| `Deadline` | Statutory and firm deadlines with reminder state |
| `Task` | Work items with assignee, due date, status, priority, links to case/contact |
| `Document` | Storage key, checksum, category, version, expiry, OCR text, uploader, signature status |
| `DocumentRequest` | Outstanding document asks sent to the client, with fulfilment tracking |

## Automation, AI and billing

| Model | Purpose |
| --- | --- |
| `Workflow` | Name, description, `triggerType`, `enabled`, JSON graph (`nodes`/`edges`), run count, last run |
| `WorkflowRun` | Per-execution record with node-level results and error detail |
| `AiInteraction` | Prompt kind, tokens, latency and outcome for AI usage analytics |
| `Invoice` | Stripe invoice mirror: number, amount, status, period, hosted URL |
| `Notification` | In-app notifications for staff |

Triggers: `LEAD_CREATED`, `LEAD_ASSIGNED`, `CONTACT_STATUS_CHANGED`, `CALL_LOGGED`,
`APPOINTMENT_BOOKED`, `RETAINER_SENT`, `RETAINER_SIGNED`, `CASE_CREATED`, `CASE_STATUS_CHANGED`,
`DEADLINE_APPROACHING`, `DOCUMENT_MISSING`, `DOCUMENT_UPLOADED`, `TASK_OVERDUE`, `SCHEDULE`, `MANUAL`.

## Invariants worth knowing

- Money is stored as integer cents everywhere (`feeCents`, `amountCents`).
- `Contact.telecallerId` is write-once: once `assignedAt` is set the API refuses a different owner (409).
- Lead and client numbers come from `TenantCounter`, never from row counts, so they are gap-free per firm
  and never collide across firms.
- Signing a retainer is one transaction: contact → `CLIENT` + client number, case + checklist + deadlines
  created, filing manager assigned, filing stage set to `DOCUMENT_COLLECTION`.
- Sensitive columns (TOTP secrets, provider credentials) are encrypted with `ENCRYPTION_KEY` (AES-256-GCM)
  on top of database-level encryption at rest.
