import { CaseType } from '@prisma/client';

export interface RequirementTemplate {
  name: string;
  description?: string;
  required: boolean;
  dueInDays?: number;
}

export interface CaseTemplate {
  label: string;
  requirements: RequirementTemplate[];
  deadlines: { title: string; dueInDays: number; isStatutory: boolean; description?: string }[];
  tasks: { title: string; dueInDays: number; description?: string }[];
}

const COMMON_IDENTITY: RequirementTemplate[] = [
  { name: 'Passport (all pages)', required: true, dueInDays: 7 },
  { name: 'Digital photo (IRCC specification)', required: true, dueInDays: 14 },
  { name: 'Proof of current status in country of residence', required: true, dueInDays: 14 },
];

const COMMON_FORMS: RequirementTemplate[] = [
  { name: 'Signed use of representative form (IMM 5476)', required: true, dueInDays: 5 },
  { name: 'Signed retainer agreement', required: true, dueInDays: 3 },
];

/**
 * Program checklists applied automatically when a case is created. These replace the
 * 30-minute manual checklist assembly step described in docs/prd.md §2.1.
 */
export const CASE_TEMPLATES: Record<CaseType, CaseTemplate> = {
  [CaseType.PERMANENT_RESIDENCE]: {
    label: 'Permanent Residence',
    requirements: [
      ...COMMON_FORMS,
      ...COMMON_IDENTITY,
      {
        name: 'Police certificates (all countries 6+ months since age 18)',
        required: true,
        dueInDays: 45,
      },
      { name: 'Upfront medical examination (IME) receipt', required: true, dueInDays: 45 },
      { name: 'Proof of settlement funds (6 months of statements)', required: true, dueInDays: 30 },
      { name: 'Educational credential assessment (ECA)', required: true, dueInDays: 30 },
      { name: 'Language test results (IELTS/CELPIP/TEF)', required: true, dueInDays: 30 },
      { name: 'Employment reference letters', required: true, dueInDays: 30 },
      { name: 'Marriage certificate / proof of relationship', required: false, dueInDays: 30 },
    ],
    deadlines: [
      { title: 'Complete document collection', dueInDays: 45, isStatutory: false },
      {
        title: 'Submit e-APR',
        dueInDays: 55,
        isStatutory: true,
        description: 'Within 60 days of ITA where applicable',
      },
    ],
    tasks: [{ title: 'Verify eligibility and program stream', dueInDays: 5 }],
  },
  [CaseType.EXPRESS_ENTRY]: {
    label: 'Express Entry',
    requirements: [
      ...COMMON_FORMS,
      ...COMMON_IDENTITY,
      { name: 'Language test results (IELTS/CELPIP/TEF)', required: true, dueInDays: 14 },
      { name: 'Educational credential assessment (ECA)', required: true, dueInDays: 21 },
      { name: 'Employment reference letters (NOC-aligned)', required: true, dueInDays: 21 },
      { name: 'Proof of funds', required: true, dueInDays: 21 },
      { name: 'Police certificates', required: true, dueInDays: 40 },
      { name: 'Upfront medical exam', required: true, dueInDays: 40 },
      { name: 'Provincial nomination certificate', required: false },
    ],
    deadlines: [
      { title: 'Create/refresh Express Entry profile', dueInDays: 10, isStatutory: false },
      {
        title: 'Submit e-APR after ITA',
        dueInDays: 55,
        isStatutory: true,
        description: '60-day ITA window',
      },
    ],
    tasks: [
      { title: 'Calculate CRS score and identify improvement levers', dueInDays: 5 },
      { title: 'Confirm NOC/TEER classification', dueInDays: 7 },
    ],
  },
  [CaseType.PNP]: {
    label: 'Provincial Nominee Program',
    requirements: [
      ...COMMON_FORMS,
      ...COMMON_IDENTITY,
      {
        name: 'Provincial eligibility evidence (job offer / connection)',
        required: true,
        dueInDays: 21,
      },
      { name: 'Language test results', required: true, dueInDays: 21 },
      { name: 'ECA / provincial credential recognition', required: true, dueInDays: 30 },
      { name: 'Settlement funds evidence', required: true, dueInDays: 30 },
      { name: 'Business plan (entrepreneur streams)', required: false, dueInDays: 45 },
    ],
    deadlines: [
      { title: 'Submit provincial expression of interest', dueInDays: 21, isStatutory: false },
      { title: 'Respond to nomination package request', dueInDays: 40, isStatutory: true },
    ],
    tasks: [{ title: 'Confirm stream requirements with province', dueInDays: 7 }],
  },
  [CaseType.WORK_PERMIT]: {
    label: 'Work Permit',
    requirements: [
      ...COMMON_FORMS,
      ...COMMON_IDENTITY,
      { name: 'Job offer letter / employment contract', required: true, dueInDays: 7 },
      { name: 'LMIA or LMIA-exemption evidence', required: true, dueInDays: 14 },
      { name: 'Proof of qualifications / licensing', required: true, dueInDays: 21 },
      { name: 'CV / résumé', required: true, dueInDays: 10 },
      { name: 'Medical exam (if required by occupation)', required: false, dueInDays: 30 },
    ],
    deadlines: [
      { title: 'Submit work permit application', dueInDays: 25, isStatutory: false },
      { title: 'Current status expiry — restoration risk', dueInDays: 80, isStatutory: true },
    ],
    tasks: [{ title: 'Confirm LMIA exemption code', dueInDays: 5 }],
  },
  [CaseType.STUDY_PERMIT]: {
    label: 'Study Permit',
    requirements: [
      ...COMMON_FORMS,
      ...COMMON_IDENTITY,
      { name: 'Letter of acceptance from DLI', required: true, dueInDays: 7 },
      { name: 'Provincial attestation letter (PAL/TAL)', required: true, dueInDays: 14 },
      { name: 'Proof of tuition payment', required: true, dueInDays: 14 },
      { name: 'GIC certificate / proof of funds', required: true, dueInDays: 14 },
      { name: 'Statement of purpose', required: true, dueInDays: 21 },
      { name: 'Academic transcripts', required: true, dueInDays: 21 },
      { name: 'Custodian declaration (minors)', required: false },
    ],
    deadlines: [
      { title: 'Submit study permit application', dueInDays: 21, isStatutory: false },
      { title: 'Program start date', dueInDays: 120, isStatutory: true },
    ],
    tasks: [{ title: 'Verify DLI number and PAL validity', dueInDays: 5 }],
  },
  [CaseType.VISITOR_VISA]: {
    label: 'Visitor Visa / eTA',
    requirements: [
      ...COMMON_FORMS,
      ...COMMON_IDENTITY,
      { name: 'Travel itinerary and purpose of visit', required: true, dueInDays: 7 },
      { name: 'Proof of funds for the visit', required: true, dueInDays: 10 },
      {
        name: 'Proof of ties to home country (employment/property)',
        required: true,
        dueInDays: 14,
      },
      { name: 'Invitation letter from host in Canada', required: false, dueInDays: 14 },
    ],
    deadlines: [{ title: 'Submit TRV application', dueInDays: 14, isStatutory: false }],
    tasks: [{ title: 'Assess dual-intent / refusal risk factors', dueInDays: 3 }],
  },
  [CaseType.FAMILY_SPONSORSHIP]: {
    label: 'Family Sponsorship',
    requirements: [
      ...COMMON_FORMS,
      ...COMMON_IDENTITY,
      { name: 'Sponsor proof of status (PR card / citizenship)', required: true, dueInDays: 7 },
      { name: 'Notice of Assessment (last 3 years)', required: true, dueInDays: 21 },
      {
        name: 'Relationship evidence (photos, messages, joint accounts)',
        required: true,
        dueInDays: 30,
      },
      { name: 'Marriage certificate or common-law declaration', required: true, dueInDays: 21 },
      { name: 'Police certificates for sponsored person', required: true, dueInDays: 45 },
      { name: 'Upfront medical exam', required: true, dueInDays: 45 },
      { name: 'Undertaking and sponsorship agreement (IMM 1344)', required: true, dueInDays: 14 },
    ],
    deadlines: [
      { title: 'Submit sponsorship + PR application', dueInDays: 50, isStatutory: false },
      { title: 'Respond to sponsorship eligibility request', dueInDays: 90, isStatutory: true },
    ],
    tasks: [{ title: 'Verify sponsor eligibility (LICO, bars to sponsorship)', dueInDays: 7 }],
  },
  [CaseType.CITIZENSHIP]: {
    label: 'Citizenship',
    requirements: [
      ...COMMON_FORMS,
      ...COMMON_IDENTITY,
      { name: 'PR card (front and back)', required: true, dueInDays: 7 },
      { name: 'Physical presence calculation printout', required: true, dueInDays: 14 },
      { name: 'Travel history (5 years)', required: true, dueInDays: 14 },
      { name: 'Income tax filing confirmation (3 of 5 years)', required: true, dueInDays: 21 },
      { name: 'Language proof (CLB 4+, ages 18-54)', required: true, dueInDays: 21 },
    ],
    deadlines: [
      { title: 'Submit citizenship application', dueInDays: 30, isStatutory: false },
      { title: 'Citizenship test preparation session', dueInDays: 120, isStatutory: false },
    ],
    tasks: [{ title: 'Confirm 1,095-day physical presence', dueInDays: 7 }],
  },
  [CaseType.REFUGEE_CLAIM]: {
    label: 'Refugee Claim',
    requirements: [
      ...COMMON_FORMS,
      ...COMMON_IDENTITY,
      { name: 'Basis of Claim (BOC) narrative', required: true, dueInDays: 10 },
      { name: 'Country condition evidence package', required: true, dueInDays: 30 },
      { name: 'Identity documents from country of origin', required: true, dueInDays: 14 },
      { name: 'Medical / psychological reports', required: false, dueInDays: 45 },
      { name: 'Witness declarations', required: false, dueInDays: 45 },
    ],
    deadlines: [
      {
        title: 'File Basis of Claim form',
        dueInDays: 14,
        isStatutory: true,
        description: 'Statutory BOC filing deadline',
      },
      { title: 'Disclosure to RPD (10 days before hearing)', dueInDays: 60, isStatutory: true },
    ],
    tasks: [
      { title: 'Client interview for BOC narrative', dueInDays: 5 },
      { title: 'Assemble country condition documentation', dueInDays: 25 },
    ],
  },
  [CaseType.APPEAL]: {
    label: 'Appeal / Judicial Review',
    requirements: [
      ...COMMON_FORMS,
      { name: 'Refusal letter and GCMS notes', required: true, dueInDays: 7 },
      { name: 'Complete original application record', required: true, dueInDays: 14 },
      { name: 'Written legal submissions', required: true, dueInDays: 30 },
      { name: 'Supporting affidavits', required: true, dueInDays: 30 },
      { name: 'Authorities / case law bundle', required: false, dueInDays: 35 },
    ],
    deadlines: [
      {
        title: 'File notice of appeal / application for leave',
        dueInDays: 15,
        isStatutory: true,
        description: 'Strict limitation period — verify against decision date',
      },
      { title: 'Perfect application record', dueInDays: 45, isStatutory: true },
    ],
    tasks: [{ title: 'Order GCMS notes (ATIP request)', dueInDays: 3 }],
  },
};

export const CASE_TYPE_LABELS: Record<CaseType, string> = Object.fromEntries(
  Object.entries(CASE_TEMPLATES).map(([type, template]) => [type, template.label]),
) as Record<CaseType, string>;
