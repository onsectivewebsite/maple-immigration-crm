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
        { id: 'trigger', type: 'trigger', label: 'Lead submitted', position: { x: 0, y: 0 }, config: {} },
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
            body:
              'Hello {{payload.contactName}},\n\nThank you for contacting us about your Canadian immigration matter. A member of our intake team will review your inquiry and respond within one business day.\n\nIf your situation involves an upcoming deadline, please reply to this email so we can prioritize your file.\n\nKind regards,\nIntake team',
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
            description: 'Review the AI triage result, run a conflict check and book a consultation.',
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
    name: 'Retainer signed → open case',
    description:
      'Opens the case with the program checklist, notifies the assigned team and welcomes the client to the portal.',
    triggerType: TriggerType.RETAINER_SIGNED,
    graph: {
      nodes: [
        { id: 'trigger', type: 'trigger', label: 'Retainer signed', position: { x: 0, y: 0 }, config: {} },
        {
          id: 'promote',
          type: 'action',
          label: 'Mark as client',
          position: { x: 240, y: 0 },
          config: { action: 'UPDATE_CONTACT_STATUS', status: 'ACTIVE', type: 'CLIENT' },
        },
        {
          id: 'case',
          type: 'action',
          label: 'Create case + checklist',
          position: { x: 480, y: 0 },
          config: { action: 'CREATE_CASE', caseTypeFrom: 'triage.caseType', fallbackCaseType: 'EXPRESS_ENTRY' },
        },
        {
          id: 'welcome',
          type: 'action',
          label: 'Send welcome email',
          position: { x: 720, y: -70 },
          config: {
            action: 'SEND_EMAIL',
            subject: 'Welcome — your file is now open',
            body:
              'Hello {{payload.contactName}},\n\nThank you for retaining our firm. Your file has been opened and your document checklist is ready in your secure client portal.\n\nWe will contact you if anything is missing.\n\nKind regards,\nYour immigration team',
          },
        },
        {
          id: 'notify',
          type: 'action',
          label: 'Notify case team',
          position: { x: 720, y: 70 },
          config: {
            action: 'NOTIFY_ROLES',
            roles: ['FIRM_OWNER', 'LAWYER', 'CASE_MANAGER'],
            title: 'New case opened',
            body: 'A case was opened for {{payload.contactName}} after the retainer was signed.',
          },
        },
      ],
      edges: [
        { id: 'e1', source: 'trigger', target: 'promote' },
        { id: 'e2', source: 'promote', target: 'case' },
        { id: 'e3', source: 'case', target: 'welcome' },
        { id: 'e4', source: 'case', target: 'notify' },
      ],
    },
  },
  {
    key: 'deadline-reminder',
    name: 'Deadline approaching',
    description: 'Reminds the client, notifies the assigned lawyer and creates a preparation task.',
    triggerType: TriggerType.DEADLINE_APPROACHING,
    graph: {
      nodes: [
        { id: 'trigger', type: 'trigger', label: 'Deadline in 7 days', position: { x: 0, y: 0 }, config: {} },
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
            body:
              'Hello {{payload.contactName}},\n\nThis is a reminder that {{payload.title}} is due on {{payload.dueAt}} for file {{payload.fileNumber}}. Please make sure any outstanding items have been uploaded to your portal.\n\nKind regards,\nYour immigration team',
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
    description: 'Emails the client the outstanding checklist items and schedules a follow-up task.',
    triggerType: TriggerType.DOCUMENT_MISSING,
    graph: {
      nodes: [
        { id: 'trigger', type: 'trigger', label: 'Documents missing', position: { x: 0, y: 0 }, config: {} },
        {
          id: 'email',
          type: 'action',
          label: 'Email client',
          position: { x: 260, y: 0 },
          config: {
            action: 'SEND_EMAIL',
            subject: 'Documents still needed for your application',
            body:
              'Hello {{payload.contactName}},\n\nTo continue preparing file {{payload.fileNumber}} we still need the following:\n\n{{payload.missingDocuments}}\n\nYou can upload everything securely in your client portal.\n\nKind regards,\nYour immigration team',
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
    description: 'Runs the AI document assistant on every client upload and flags problems to staff.',
    triggerType: TriggerType.DOCUMENT_UPLOADED,
    graph: {
      nodes: [
        { id: 'trigger', type: 'trigger', label: 'Document uploaded', position: { x: 0, y: 0 }, config: {} },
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
