export const ACTION_TYPES = [
  'SEND_EMAIL',
  'SEND_SMS',
  'SEND_WHATSAPP',
  'CREATE_TASK',
  'ASSIGN_CASE',
  'UPDATE_CONTACT_STATUS',
  'CREATE_CASE',
  'GENERATE_CHECKLIST',
  'REQUEST_DOCUMENTS',
  'NOTIFY_ROLES',
  'ADD_TAG',
  'AI_TRIAGE',
] as const;

export type ActionType = (typeof ACTION_TYPES)[number];

export const CONDITION_OPERATORS = [
  'equals',
  'notEquals',
  'contains',
  'greaterThan',
  'lessThan',
  'in',
  'exists',
] as const;

export type ConditionOperator = (typeof CONDITION_OPERATORS)[number];

export interface WorkflowNode {
  id: string;
  type: 'trigger' | 'condition' | 'action';
  label?: string;
  position?: { x: number; y: number };
  config: Record<string, unknown>;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  /** 'true' / 'false' for edges leaving a condition node. */
  branch?: 'true' | 'false';
}

export interface WorkflowGraph {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

export interface ActionConfig {
  action: ActionType;
  [key: string]: unknown;
}

export interface ConditionConfig {
  field: string;
  operator: ConditionOperator;
  value?: unknown;
}
