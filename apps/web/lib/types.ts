export type Role =
  | 'SUPER_ADMIN'
  | 'FIRM_OWNER'
  | 'LAWYER'
  | 'CONSULTANT'
  | 'CASE_MANAGER'
  | 'FILING_MANAGER'
  | 'TELECALLER'
  | 'ASSISTANT'
  | 'CLIENT';

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  mfaEnabled: boolean;
  tenantId: string | null;
  tenant?: { id: string; name: string; slug: string; soloPractitioner: boolean } | null;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface LoginResponse {
  mfaRequired: boolean;
  challengeToken?: string;
  tokens?: TokenPair;
  user?: AuthUser;
}

export interface Contact {
  id: string;
  leadNumber: string | null;
  clientNumber: string | null;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  type: string;
  status: string;
  leadSource: string;
  score: number;
  segment: string | null;
  countryOfCitizenship: string | null;
  telecallerId: string | null;
  telecaller?: { id: string; firstName: string; lastName: string } | null;
  officeId: string | null;
  office?: { id: string; name: string } | null;
  owner?: { id: string; firstName: string; lastName: string } | null;
  lastActivityAt: string | null;
  createdAt: string;
  tags?: { id: string; name: string; color: string }[];
  _count?: { cases: number; documents: number; tasks: number };
}

export interface CaseFile {
  id: string;
  fileNumber: string;
  caseType: string;
  status: string;
  filingStage: string;
  priority: string;
  riskLevel: string;
  summary: string | null;
  feeQuotedCents: number;
  contact: { id: string; firstName: string; lastName: string; clientNumber: string | null };
  assignedTo?: { id: string; firstName: string; lastName: string } | null;
  filingManager?: { id: string; firstName: string; lastName: string } | null;
  office?: { id: string; name: string } | null;
  createdAt: string;
  _count?: { requirements: number; documents: number; tasks: number };
}

export interface TeamMember {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  status: string;
  title: string | null;
  phone: string | null;
  callerId: string | null;
  officeId: string | null;
  office?: { id: string; name: string } | null;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  _count?: {
    assignedCases: number;
    assignedTasks: number;
    assignedLeads: number;
    filingCases: number;
  };
}

export interface Office {
  id: string;
  name: string;
  addressLine: string | null;
  city: string | null;
  province: string | null;
  postalCode: string | null;
  phone: string | null;
  isPrimary: boolean;
  active: boolean;
  _count?: { users: number; contacts: number; cases: number };
}

export interface CallLog {
  id: string;
  direction: string;
  fromNumber: string | null;
  toNumber: string;
  status: string;
  outcome: string | null;
  durationSeconds: number;
  notes: string | null;
  startedAt: string;
  contact?: { id: string; firstName: string; lastName: string; leadNumber: string | null } | null;
  user?: { id: string; firstName: string; lastName: string } | null;
}

export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  dueAt: string | null;
  assignedTo?: { id: string; firstName: string; lastName: string } | null;
  case?: { id: string; fileNumber: string } | null;
  contact?: { id: string; firstName: string; lastName: string } | null;
}

export interface Appointment {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  status: string;
  consultationType: string;
  paymentStatus: string;
  feeCents: number;
  meetingUrl: string | null;
  contact?: { id: string; firstName: string; lastName: string; email: string | null } | null;
  host?: { id: string; firstName: string; lastName: string } | null;
}

export interface Retainer {
  id: string;
  status: string;
  title: string;
  feeCents: number;
  signToken: string;
  sentAt: string | null;
  signedAt: string | null;
  signerName: string | null;
  contact: { id: string; firstName: string; lastName: string; email: string | null };
  case?: { id: string; fileNumber: string } | null;
}

export interface Workflow {
  id: string;
  name: string;
  description: string | null;
  triggerType: string;
  enabled: boolean;
  runCount: number;
  lastRunAt: string | null;
  graph: { nodes: WorkflowNode[]; edges: WorkflowEdge[] };
}

export interface WorkflowNode {
  id: string;
  type: 'trigger' | 'action' | 'condition' | 'delay';
  label: string;
  position: { x: number; y: number };
  config: Record<string, unknown>;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  branch?: 'true' | 'false';
}
