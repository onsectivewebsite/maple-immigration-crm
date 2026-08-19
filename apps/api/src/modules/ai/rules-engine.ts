import { CaseType, Priority } from '@prisma/client';
import { CASE_TEMPLATES } from '../cases/checklist-templates';
import {
  CaseSummaryResult,
  ChecklistSuggestion,
  CommunicationDraft,
  CrmAnswer,
  DocumentReviewResult,
  IntakeTriageResult,
} from './ai.types';

interface Signal {
  caseType: CaseType;
  keywords: string[];
}

const SIGNALS: Signal[] = [
  {
    caseType: CaseType.EXPRESS_ENTRY,
    keywords: ['express entry', 'crs', 'ita', 'invitation to apply', 'ee pool'],
  },
  {
    caseType: CaseType.PNP,
    keywords: ['pnp', 'provincial nominee', 'oinp', 'aaip', 'bc pnp', 'nomination'],
  },
  {
    caseType: CaseType.WORK_PERMIT,
    keywords: ['work permit', 'lmia', 'job offer', 'employer', 'closed permit', 'bowp'],
  },
  {
    caseType: CaseType.STUDY_PERMIT,
    keywords: ['study permit', 'student', 'college', 'university', 'dli', 'pal'],
  },
  {
    caseType: CaseType.VISITOR_VISA,
    keywords: ['visitor', 'trv', 'tourist', 'eta', 'visit my', 'super visa'],
  },
  {
    caseType: CaseType.FAMILY_SPONSORSHIP,
    keywords: ['sponsor', 'spouse', 'wife', 'husband', 'parents', 'common-law', 'sponsorship'],
  },
  {
    caseType: CaseType.CITIZENSHIP,
    keywords: ['citizenship', 'naturalization', 'citizenship test', 'oath'],
  },
  {
    caseType: CaseType.REFUGEE_CLAIM,
    keywords: ['refugee', 'asylum', 'persecution', 'boc', 'protected person'],
  },
  {
    caseType: CaseType.APPEAL,
    keywords: ['refused', 'refusal', 'appeal', 'judicial review', 'iad', 'rad', 'reconsideration'],
  },
  {
    caseType: CaseType.PERMANENT_RESIDENCE,
    keywords: ['permanent residence', 'pr application', 'landed', 'immigrate'],
  },
];

const URGENT_SIGNALS = [
  'deadline',
  'removal order',
  'detention',
  'expires',
  'expiring',
  'deported',
  'exclusion order',
  'hearing date',
  'implied status',
];

/**
 * Deterministic implementation of every AI feature. It is the offline fallback and also the
 * regression baseline the model output is compared against in tests.
 */
export class RulesEngine {
  static triageIntake(input: {
    inquiry: string;
    contactName?: string;
    email?: string;
    countryOfCitizenship?: string;
  }): IntakeTriageResult {
    const text = input.inquiry.toLowerCase();
    let best: { caseType: CaseType; hits: number } = {
      caseType: CaseType.PERMANENT_RESIDENCE,
      hits: 0,
    };
    for (const signal of SIGNALS) {
      const hits = signal.keywords.filter((keyword) => text.includes(keyword)).length;
      if (hits > best.hits) {
        best = { caseType: signal.caseType, hits };
      }
    }
    const urgentHits = URGENT_SIGNALS.filter((keyword) => text.includes(keyword));
    const priority = urgentHits.length
      ? Priority.URGENT
      : best.caseType === CaseType.APPEAL || best.caseType === CaseType.REFUGEE_CLAIM
        ? Priority.HIGH
        : Priority.MEDIUM;

    const missing: string[] = [];
    if (!input.email) missing.push('Email address');
    if (!input.countryOfCitizenship) missing.push('Country of citizenship');
    if (text.length < 120) missing.push('Detailed description of the client situation');
    if (!/\b(19|20)\d{2}\b/.test(text))
      missing.push('Relevant dates (status expiry, refusal, travel)');

    const leadScore = Math.max(
      5,
      Math.min(
        100,
        30 +
          best.hits * 12 +
          (urgentHits.length ? 25 : 0) +
          (input.email ? 10 : 0) +
          (input.countryOfCitizenship ? 5 : 0) +
          Math.min(15, Math.floor(text.length / 120)),
      ),
    );

    return {
      caseType: best.caseType,
      priority,
      leadScore,
      rationale:
        best.hits > 0
          ? `Matched ${best.hits} ${CASE_TEMPLATES[best.caseType].label} indicator(s) in the inquiry.`
          : 'No strong program signal found; defaulted to a permanent residence assessment.',
      nextActions: [
        priority === Priority.URGENT
          ? 'Escalate to a lawyer today — time-sensitive language detected'
          : 'Book a 30-minute consultation',
        `Send the ${CASE_TEMPLATES[best.caseType].label} intake questionnaire`,
        'Run a conflict check against existing contacts',
      ],
      missingInformation: missing,
      redFlags: urgentHits.map((signal) => `Inquiry mentions "${signal}"`),
      generatedBy: 'rules',
    };
  }

  static summarizeCase(input: {
    fileNumber: string;
    caseTypeLabel: string;
    status: string;
    clientName: string;
    outstandingRequirements: string[];
    upcomingDeadlines: { title: string; dueAt: string; isStatutory: boolean }[];
    openTasks: string[];
    recentActivity: string[];
  }): CaseSummaryResult {
    const nextDeadline = input.upcomingDeadlines[0];
    const risks: string[] = [];
    if (input.outstandingRequirements.length > 3) {
      risks.push(`${input.outstandingRequirements.length} required documents still outstanding`);
    }
    for (const deadline of input.upcomingDeadlines) {
      const daysLeft = Math.ceil((new Date(deadline.dueAt).getTime() - Date.now()) / 86_400_000);
      if (deadline.isStatutory && daysLeft <= 21) {
        risks.push(`Statutory deadline "${deadline.title}" in ${daysLeft} day(s)`);
      } else if (daysLeft < 0) {
        risks.push(`Deadline "${deadline.title}" is overdue by ${Math.abs(daysLeft)} day(s)`);
      }
    }
    return {
      summary: [
        `${input.caseTypeLabel} file ${input.fileNumber} for ${input.clientName} is at status ${input.status}.`,
        `${input.outstandingRequirements.length} required document(s) outstanding and ${input.openTasks.length} open task(s).`,
        nextDeadline
          ? `Next deadline: ${nextDeadline.title} on ${nextDeadline.dueAt.slice(0, 10)}.`
          : 'No deadlines currently scheduled.',
        input.recentActivity.length
          ? `Most recent activity: ${input.recentActivity[0]}.`
          : 'No recorded activity yet.',
      ].join(' '),
      keyFacts: [
        `Program: ${input.caseTypeLabel}`,
        `Status: ${input.status}`,
        `Outstanding documents: ${input.outstandingRequirements.slice(0, 5).join(', ') || 'none'}`,
        `Open tasks: ${input.openTasks.slice(0, 5).join(', ') || 'none'}`,
      ],
      risks: risks.length ? risks : ['No elevated risk indicators detected'],
      recommendedNextSteps: [
        input.outstandingRequirements.length
          ? `Request outstanding documents: ${input.outstandingRequirements.slice(0, 3).join(', ')}`
          : 'Prepare submission package for review',
        nextDeadline
          ? `Confirm readiness for "${nextDeadline.title}"`
          : 'Set the next milestone deadline',
        'Send the client a status update',
      ],
      clientUpdateDraft: `Hello ${input.clientName.split(' ')[0]}, your ${input.caseTypeLabel.toLowerCase()} file (${input.fileNumber}) is currently at the ${input.status.toLowerCase().replace(/_/g, ' ')} stage.${
        input.outstandingRequirements.length
          ? ` To keep things moving we still need: ${input.outstandingRequirements.slice(0, 4).join(', ')}.`
          : ' No documents are outstanding from you at this time.'
      } We will update you as soon as there is news.`,
      generatedBy: 'rules',
    };
  }

  static draftCommunication(input: {
    purpose: string;
    clientName: string;
    caseTypeLabel?: string;
    fileNumber?: string;
    points: string[];
  }): CommunicationDraft {
    const firstName = input.clientName.split(' ')[0];
    const reference = input.fileNumber ? ` (file ${input.fileNumber})` : '';
    return {
      subject: `${input.caseTypeLabel ?? 'Your application'}: ${input.purpose}`,
      body: [
        `Dear ${firstName},`,
        '',
        `Regarding your ${input.caseTypeLabel?.toLowerCase() ?? 'immigration'} matter${reference}:`,
        '',
        ...input.points.map((point) => `• ${point}`),
        '',
        'Please reply to this message or upload the requested items to your secure client portal.',
        '',
        'Kind regards,',
        'Your immigration team',
      ].join('\n'),
      tone: 'professional',
      disclaimers: [
        'This message contains general information about your file and is not legal advice on matters outside it.',
      ],
      generatedBy: 'rules',
    };
  }

  static reviewDocument(input: {
    filename: string;
    mimeType: string;
    text: string | null;
    expectedType?: string;
  }): DocumentReviewResult {
    const haystack = `${input.filename} ${input.text ?? ''}`.toLowerCase();
    const typeGuesses: [string, string[]][] = [
      ['Passport', ['passport', 'p<', 'travel document']],
      ['Police certificate', ['police', 'criminal record', 'clearance']],
      [
        'Language test result',
        ['ielts', 'celpip', 'tef', 'listening', 'reading', 'writing', 'speaking'],
      ],
      ['Educational credential assessment', ['wes', 'eca', 'credential assessment']],
      ['Bank statement', ['statement', 'balance', 'account number']],
      ['Employment reference letter', ['to whom it may concern', 'employed', 'salary', 'duties']],
      ['Marriage certificate', ['marriage', 'spouse', 'solemnized']],
      ['Letter of acceptance', ['letter of acceptance', 'admission', 'tuition']],
    ];
    const documentType =
      typeGuesses.find(([, keywords]) =>
        keywords.some((keyword) => haystack.includes(keyword)),
      )?.[0] ??
      input.expectedType ??
      'Unclassified document';

    const expiryMatch = (input.text ?? '').match(
      /(?:expiry|expires|valid until|date of expiry)\D{0,20}(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})/i,
    );
    const missing: string[] = [];
    if (!input.text) {
      missing.push('No extractable text layer — confirm the scan is legible and right-side up');
    }
    if (input.text && input.text.length < 200) {
      missing.push('Very little text detected — the upload may be partial');
    }
    if (!expiryMatch && /passport|permit|certificate/i.test(documentType)) {
      missing.push('Expiry date not detected');
    }

    return {
      documentType,
      isAcceptable: missing.length === 0,
      confidence: input.text ? 0.6 : 0.3,
      expiryDate: expiryMatch ? RulesEngine.normalizeDate(expiryMatch[1]) : null,
      missingInformation: missing,
      suggestedCorrections: missing.length
        ? [
            'Re-scan at 300 dpi in colour, ensuring all four corners and the full data page are visible',
          ]
        : [],
      notes: `Heuristic review of ${input.filename} (${input.mimeType}).`,
      generatedBy: 'rules',
    };
  }

  static answerCrmQuestion(question: string, snapshot: Record<string, unknown>): CrmAnswer {
    const lower = question.toLowerCase();
    const metrics = snapshot as {
      leads?: number;
      activeCases?: number;
      overdueTasks?: number;
      upcomingDeadlines?: { title: string; dueAt: string; fileNumber: string }[];
      topContacts?: { name: string; status: string; caseCount: number }[];
      byCaseType?: { caseType: string; count: number }[];
    };
    if (lower.includes('deadline')) {
      const list = metrics.upcomingDeadlines ?? [];
      return {
        answer: list.length
          ? `There are ${list.length} deadlines in the next 30 days. The nearest is "${list[0].title}" on ${list[0].dueAt.slice(0, 10)} (file ${list[0].fileNumber}).`
          : 'No deadlines fall within the next 30 days.',
        referencedRecords: list.slice(0, 5).map((item) => item.fileNumber),
        suggestedFollowUps: [
          'Show overdue tasks',
          'Which cases have statutory deadlines this month?',
        ],
        generatedBy: 'rules',
      };
    }
    if (lower.includes('lead')) {
      return {
        answer: `The firm currently has ${metrics.leads ?? 0} open leads and ${metrics.activeCases ?? 0} active cases.`,
        referencedRecords: [],
        suggestedFollowUps: [
          'What is my lead conversion rate?',
          'Which source produces the most leads?',
        ],
        generatedBy: 'rules',
      };
    }
    if (lower.includes('case') && (lower.includes('type') || lower.includes('program'))) {
      const distribution = (metrics.byCaseType ?? [])
        .map((row) => `${row.caseType}: ${row.count}`)
        .join(', ');
      return {
        answer: distribution
          ? `Active caseload by program — ${distribution}.`
          : 'There are no active cases yet.',
        referencedRecords: [],
        suggestedFollowUps: ['Which program has the longest average processing time?'],
        generatedBy: 'rules',
      };
    }
    return {
      answer: `Firm snapshot: ${metrics.leads ?? 0} leads, ${metrics.activeCases ?? 0} active cases, ${metrics.overdueTasks ?? 0} overdue tasks. Ask about deadlines, leads, or caseload by program for a specific breakdown.`,
      referencedRecords: (metrics.topContacts ?? []).slice(0, 3).map((contact) => contact.name),
      suggestedFollowUps: [
        'What deadlines are coming up?',
        'How many leads came in this month?',
        'Show me the caseload by program',
      ],
      generatedBy: 'rules',
    };
  }

  static suggestChecklist(caseType: CaseType, facts: string): ChecklistSuggestion {
    const template = CASE_TEMPLATES[caseType];
    const lower = facts.toLowerCase();
    const items = template.requirements.map((requirement) => ({
      name: requirement.name,
      required: requirement.required,
      dueInDays: requirement.dueInDays ?? 30,
      reason: `Standard ${template.label} requirement`,
    }));
    if (/spouse|married|wife|husband|common-law/.test(lower)) {
      items.push({
        name: 'Spousal identity and relationship documents',
        required: true,
        dueInDays: 30,
        reason: 'Inquiry mentions a spouse or partner',
      });
    }
    if (/child|children|dependent|son|daughter/.test(lower)) {
      items.push({
        name: 'Dependent children birth certificates and custody documents',
        required: true,
        dueInDays: 30,
        reason: 'Inquiry mentions dependent children',
      });
    }
    if (/refus|denied|rejected/.test(lower)) {
      items.push({
        name: 'Previous refusal letters and GCMS notes',
        required: true,
        dueInDays: 14,
        reason: 'Prior refusal disclosed — required for full disclosure',
      });
    }
    return { items, generatedBy: 'rules' };
  }

  private static normalizeDate(value: string): string {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return value;
    }
    const [day, month, year] = value.split('/');
    return `${year}-${month}-${day}`;
  }
}
