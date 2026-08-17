# User flows

## 1. Lead to filing (the firm's core pipeline)

```
Social ad / Meta lead / WhatsApp / walk-in / referral / website / phone
        │
        ▼
CRM lead created ──▶ LEAD-000123 generated ──▶ AI triage (case type, priority, score)
        │                                          │
        │                                          ▼
        │                          AI first touch: email + WhatsApp acknowledgement
        ▼
Tele-caller assigned (round-robin or manual) ──▶ assignment LOCKED (409 on any change)
        │
        ▼
Click-to-call from the lead record (Twilio) ──▶ call outcome logged
        │
        ├── not interested / follow-up later ──▶ task + reminder automation
        ▼
Consultation booked (FREE or PAID → fee + payment status)
        │
        ▼
Retainer generated ──▶ emailed as a tokenised link ──▶ client types name + consents
        │
        ▼
On signature (atomic): contact → CLIENT + CL-000045 · case opened + checklist + deadlines
        │              · filing manager assigned · filing stage = DOCUMENT_COLLECTION
        ▼
Filing manager works the checklist ──▶ document requests ──▶ client portal uploads
        │
        ▼
Submitted to IRCC ──▶ decision recorded ──▶ case closed
```

## 2. Tele-caller day

Login → dashboard shows *my* leads, today's callbacks and open tasks → open lead → call → log outcome →
book consultation or schedule follow-up. A tele-caller only sees the leads they own; supervisors and
owners see everyone's, including per-caller load and connect rates.

## 3. Filing manager day

Dashboard filing pipeline (by stage) → case → outstanding requirements → request documents (one click
emails/WhatsApps the client with the missing list) → review uploads → mark requirement received →
advance filing stage.

## 4. Client (portal)

Invitation email → set password → portal shows each file's stage, the outstanding document list with due
dates, an upload box (category-tagged, encrypted at rest) and secure messaging with the case team.

## 5. Solo lawyer

One person runs the whole firm: solo mode hides team management, assigns every new lead, case and task to
the owner, and keeps a single billable seat. Turning it off reveals invitations, offices and per-caller
reporting without any data migration.

## 6. Firm owner / admin

Sign up → firm profile (name, branding, calling and WhatsApp numbers, default consultation fee) →
offices → invite staff with roles → install automation templates → billing: pick monthly or annual,
per active user per month, with seats synced automatically as staff are added or deactivated.
