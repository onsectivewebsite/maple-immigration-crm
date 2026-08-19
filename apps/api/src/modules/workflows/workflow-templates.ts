import { TriggerType } from '@prisma/client';
import { WorkflowGraph } from './workflow.types';

export interface WorkflowTemplate {
  key: string;
  name: string;
  description: string;
  triggerType: TriggerType;
  graph: WorkflowGraph;
}

/**
 * Ready-to-use automations covering the highest-volume manual work in an immigration
 * practice. Seeded for every new firm and offered in the builder's template gallery.
 */
export const WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  {
    key: 'new-lead-intake',
    name: 'New lead intake',
    description:
      'Triages a website lead with AI, emails an acknowledgement, creates a follow-up task and notifies intake staff.',
    triggerType: TriggerType.LEAD_CREATED,
    graph: {
      nodes: [
        {
          id: 'trigger',
          type: 'trigger',
          label: 'Lead submitted',
          position: { x: 0, y: 0 },
          config: {},
        },
        {
          id: 'triage',
          type: 'action',
          label: 'AI triage',
          position: { x: 260, y: 0 },
          config: { action: 'AI_TRIAGE' },
        },
        {
          id: 'ack',
          type: 'action',
          label: 'Email acknowledgement',
          position: { x: 520, y: -80 },
          config: {
            action: 'SEND_EMAIL',
            subject: 'We received your immigration inquiry',
            body: 'Hello {{payload.contactName}},\n\nThank you for contacting us about your Canadian immigration matter. A member of our intake team will review your inquiry and respond within one business day.\n\nIf your situation involves an upcoming deadline, please reply to this email so we can prioritize your file.\n\nKind regards,\nIntake team',
          },
        },
        {
          id: 'task',
          type: 'action',
          label: 'Create qualification task',
          position: { x: 520, y: 60 },
          config: {
            action: 'CREATE_TASK',
            title: 'Qualify lead: {{payload.contactName}}',
            description:
              'Review the AI triage result, run a conflict check and book a consultation.',
            dueInDays: 1,
            assignToRole: 'ASSISTANT',
          },
        },
        {
          id: 'urgent',
          type: 'condition',
          label: 'Urgent priority?',
          position: { x: 780, y: 0 },
          config: { field: 'triage.priority', operator: 'equals', value: 'URGENT' },
        },
        {
          id: 'notify',
          type: 'action',
          label: 'Notify lawyers',
          position: { x: 1040, y: -60 },
          config: {
            action: 'NOTIFY_ROLES',
            roles: ['FIRM_OWNER', 'LAWYER'],
            title: 'Urgent lead requires review',
            body: '{{payload.contactName}} submitted a time-sensitive inquiry.',
          },
        },
        {
          id: 'tag',
          type: 'action',
          label: 'Tag lead',
          position: { x: 1040, y: 60 },
          config: { action: 'ADD_TAG', tag: 'web-lead' },
        },
      ],
      edges: [
        { id: 'e1', source: 'trigger', target: 'triage' },
        { id: 'e2', source: 'triage', target: 'ack' },
        { id: 'e3', source: 'triage', target: 'task' },
        { id: 'e4', source: 'task', target: 'urgent' },
        { id: 'e5', source: 'urgent', target: 'notify', branch: 'true' },
        { id: 'e6', source: 'urgent', target: 'tag', branch: 'false' },
      ],
    },
  },
  {
    key: 'retainer-signed',
    name: 'Retainer signed → onboard client',
    description:
      'Welcomes the client to the portal, requests the checklist documents and notifies the filing team. The case itself is opened by the retainer service.',
    triggerType: TriggerType.RETAINER_SIGNED,
    graph: {
      nodes: [
        {
          id: 'trigger',
          type: 'trigger',
          label: 'Retainer signed',
          position: { x: 0, y: 0 },
          config: {},
        },
        {
          id: 'documents',
          type: 'action',
          label: 'Request checklist documents',
          position: { x: 240, y: 0 },
          config: { action: 'REQUEST_DOCUMENTS' },
        },
        {
          id: 'welcome',
          type: 'action',
          label: 'Send welcome email',
          position: { x: 480, y: -70 },
          config: {
            action: 'SEND_EMAIL',
            subject: 'Welcome — your file {{payload.fileNumber}} is now open',
            body: 'Hello {{payload.contactName}},\n\nThank you for retaining our firm. Your file {{payload.fileNumber}} has been opened (client ID {{payload.clientNumber}}) and your document checklist is ready in your secure client portal.\n\nYour filing manager will contact you about anything still outstanding.\n\nKind regards,\nYour immigration team',
          },
        },
        {
          id: 'notify',
          type: 'action',
          label: 'Notify filing team',
          position: { x: 480, y: 70 },
          config: {
            action: 'NOTIFY_ROLES',
            roles: ['FIRM_OWNER', 'LAWYER', 'FILING_MANAGER'],
            title: 'New file to prepare: {{payload.fileNumber}}',
            body: '{{payload.contactName}} signed their retainer — start document collection.',
          },
        },
      ],
      edges: [
        { id: 'e1', source: 'trigger', target: 'documents' },
        { id: 'e2', source: 'documents', target: 'welcome' },
        { id: 'e3', source: 'documents', target: 'notify' },
      ],
    },
  },
  {
    key: 'lead-assigned-first-contact',
    name: 'Lead assigned → tele-caller first contact',
    description:
      'WhatsApps the lead an introduction from their assigned advisor and gives the tele-caller a same-day call task.',
    triggerType: TriggerType.LEAD_ASSIGNED,
    graph: {
      nodes: [
        {
          id: 'trigger',
          type: 'trigger',
          label: 'Lead assigned',
          position: { x: 0, y: 0 },
          config: {},
        },
        {
          id: 'intro',
          type: 'action',
          label: 'WhatsApp introduction',
          position: { x: 260, y: -60 },
          config: {
            action: 'SEND_WHATSAPP',
            body: 'Hello {{payload.contactName}}, this is {{payload.telecallerName}} from your immigration team (reference {{payload.leadNumber}}). I will call you shortly to understand your goals — you can reply here anytime.',
          },
        },
        {
          id: 'call-task',
          type: 'action',
          label: 'Create call task',
          position: { x: 260, y: 60 },
          config: {
            action: 'CREATE_TASK',
            title: 'Call lead {{payload.leadNumber}}: {{payload.contactName}}',
            description: 'First contact call. Qualify the enquiry and book a consultation.',
            dueInDays: 1,
            assignToRole: 'TELECALLER',
          },
        },
      ],
      edges: [
        { id: 'e1', source: 'trigger', target: 'intro' },
        { id: 'e2', source: 'trigger', target: 'call-task' },
      ],
    },
  },
  {
    key: 'consultation-booked',
    name: 'Consultation booked → confirm and prepare',
    description:
      'Confirms the consultation with the client and creates a preparation task for the advising lawyer.',
    triggerType: TriggerType.APPOINTMENT_BOOKED,
    graph: {
      nodes: [
        {
          id: 'trigger',
          type: 'trigger',
          label: 'Appointment booked',
          position: { x: 0, y: 0 },
          config: {},
        },
        {
          id: 'confirm',
          type: 'action',
          label: 'WhatsApp confirmation',
          position: { x: 260, y: -60 },
          config: {
            action: 'SEND_WHATSAPP',
            body: 'Hello {{payload.contactName}}, your consultation is confirmed. Please have your passport, education and work history handy.',
          },
        },
        {
          id: 'prep',
          type: 'action',
          label: 'Create preparation task',
          position: { x: 260, y: 60 },
          config: {
            action: 'CREATE_TASK',
            title: 'Prepare consultation: {{payload.contactName}}',
            description: 'Review the AI triage summary before the consultation.',
            dueInDays: 1,
            assignToRole: 'LAWYER',
          },
        },
      ],
      edges: [
        { id: 'e1', source: 'trigger', target: 'confirm' },
        { id: 'e2', source: 'trigger', target: 'prep' },
      ],
    },
  },
  {
    key: 'retainer-sent-followup',
    name: 'Retainer sent → follow up',
    description: 'Chases an unsigned retainer with a reminder task for the advisor.',
    triggerType: TriggerType.RETAINER_SENT,
    graph: {
      nodes: [
        {
          id: 'trigger',
          type: 'trigger',
          label: 'Retainer sent',
          position: { x: 0, y: 0 },
          config: {},
        },
        {
          id: 'follow-up',
          type: 'action',
          label: 'Create follow-up task',
          position: { x: 260, y: 0 },
          config: {
            action: 'CREATE_TASK',
            title: 'Follow up on retainer: {{payload.contactName}}',
            description: 'Confirm the client received the agreement and answer any questions.',
            dueInDays: 2,
            assignToRole: 'CONSULTANT',
          },
        },
      ],
      edges: [{ id: 'e1', source: 'trigger', target: 'follow-up' }],
    },
  },
  {
    key: 'deadline-reminder',
    name: 'Deadline approaching',
    description: 'Reminds the client, notifies the assigned lawyer and creates a preparation task.',
    triggerType: TriggerType.DEADLINE_APPROACHING,
    graph: {
      nodes: [
        {
          id: 'trigger',
          type: 'trigger',
          label: 'Deadline in 7 days',
          position: { x: 0, y: 0 },
          config: {},
        },
        {
          id: 'statutory',
          type: 'condition',
          label: 'Statutory deadline?',
          position: { x: 240, y: 0 },
          config: { field: 'payload.isStatutory', operator: 'equals', value: true },
        },
        {
          id: 'notify',
          type: 'action',
          label: 'Notify lawyer',
          position: { x: 500, y: -70 },
          config: {
            action: 'NOTIFY_ROLES',
            roles: ['FIRM_OWNER', 'LAWYER'],
            title: 'Statutory deadline approaching',
            body: '{{payload.title}} for file {{payload.fileNumber}} is due {{payload.dueAt}}.',
          },
        },
        {
          id: 'task',
          type: 'action',
          label: 'Create prep task',
          position: { x: 500, y: 70 },
          config: {
            action: 'CREATE_TASK',
            title: 'Prepare for deadline: {{payload.title}}',
            dueInDays: 3,
            priority: 'HIGH',
          },
        },
        {
          id: 'client',
          type: 'action',
          label: 'Remind client',
          position: { x: 760, y: 0 },
          config: {
            action: 'SEND_EMAIL',
            subject: 'Upcoming deadline on your file',
            body: 'Hello {{payload.contactName}},\n\nThis is a reminder that {{payload.title}} is due on {{payload.dueAt}} for file {{payload.fileNumber}}. Please make sure any outstanding items have been uploaded to your portal.\n\nKind regards,\nYour immigration team',
          },
        },
      ],
      edges: [
        { id: 'e1', source: 'trigger', target: 'statutory' },
        { id: 'e2', source: 'statutory', target: 'notify', branch: 'true' },
        { id: 'e3', source: 'statutory', target: 'task', branch: 'false' },
        { id: 'e4', source: 'notify', target: 'client' },
        { id: 'e5', source: 'task', target: 'client' },
      ],
    },
  },
  {
    key: 'missing-documents',
    name: 'Missing documents chase',
    description:
      'Emails the client the outstanding checklist items and schedules a follow-up task.',
    triggerType: TriggerType.DOCUMENT_MISSING,
    graph: {
      nodes: [
        {
          id: 'trigger',
          type: 'trigger',
          label: 'Documents missing',
          position: { x: 0, y: 0 },
          config: {},
        },
        {
          id: 'email',
          type: 'action',
          label: 'Email client',
          position: { x: 260, y: 0 },
          config: {
            action: 'SEND_EMAIL',
            subject: 'Documents still needed for your application',
            body: 'Hello {{payload.contactName}},\n\nTo continue preparing file {{payload.fileNumber}} we still need the following:\n\n{{payload.missingDocuments}}\n\nYou can upload everything securely in your client portal.\n\nKind regards,\nYour immigration team',
          },
        },
        {
          id: 'task',
          type: 'action',
          label: 'Follow-up task',
          position: { x: 520, y: 0 },
          config: {
            action: 'CREATE_TASK',
            title: 'Follow up on outstanding documents ({{payload.fileNumber}})',
            dueInDays: 5,
          },
        },
      ],
      edges: [
        { id: 'e1', source: 'trigger', target: 'email' },
        { id: 'e2', source: 'email', target: 'task' },
      ],
    },
  },
  {
    key: 'document-uploaded-review',
    name: 'Document uploaded → AI review',
    description:
      'Runs the AI document assistant on every client upload and flags problems to staff.',
    triggerType: TriggerType.DOCUMENT_UPLOADED,
    graph: {
      nodes: [
        {
          id: 'trigger',
          type: 'trigger',
          label: 'Document uploaded',
          position: { x: 0, y: 0 },
          config: {},
        },
        {
          id: 'notify',
          type: 'action',
          label: 'Notify case team',
          position: { x: 260, y: 0 },
          config: {
            action: 'NOTIFY_ROLES',
            roles: ['CASE_MANAGER', 'ASSISTANT'],
            title: 'New document uploaded',
            body: '{{payload.documentName}} was uploaded and is ready for review.',
          },
        },
      ],
      edges: [{ id: 'e1', source: 'trigger', target: 'notify' }],
    },
  },
];
