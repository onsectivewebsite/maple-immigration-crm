import { CaseType, Priority } from '@prisma/client';

export interface IntakeTriageResult {
  caseType: CaseType;
  priority: Priority;
  leadScore: number;
  rationale: string;
  nextActions: string[];
  missingInformation: string[];
  redFlags: string[];
  generatedBy: 'claude' | 'rules';
}

export interface CaseSummaryResult {
  summary: string;
  keyFacts: string[];
  risks: string[];
  recommendedNextSteps: string[];
  clientUpdateDraft: string;
  generatedBy: 'claude' | 'rules';
}

export interface CommunicationDraft {
  subject: string;
  body: string;
  tone: string;
  disclaimers: string[];
  generatedBy: 'claude' | 'rules';
}

export interface DocumentReviewResult {
  documentType: string;
  isAcceptable: boolean;
  confidence: number;
  expiryDate: string | null;
  missingInformation: string[];
  suggestedCorrections: string[];
  notes: string;
  generatedBy: 'claude' | 'rules';
}

export interface CrmAnswer {
  answer: string;
  referencedRecords: string[];
  suggestedFollowUps: string[];
  generatedBy: 'claude' | 'rules';
}

export interface ChecklistSuggestion {
  items: { name: string; required: boolean; dueInDays: number; reason: string }[];
  generatedBy: 'claude' | 'rules';
}
