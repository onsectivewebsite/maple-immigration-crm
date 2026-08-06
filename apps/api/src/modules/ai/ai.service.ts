import { Injectable, NotFoundException } from '@nestjs/common';
import { CaseStatus, CaseType, ContactType, Priority, TaskStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { isRequirementSatisfied } from '../cases/requirement-status';
import { ActivityService } from '../../common/audit/activity.service';
import { CASE_TEMPLATES, CASE_TYPE_LABELS } from '../cases/checklist-templates';
import { ClaudeClient } from './claude.client';
import { RulesEngine } from './rules-engine';
import {
  CASE_SUMMARY_SYSTEM_PROMPT,
  CHECKLIST_SYSTEM_PROMPT,
  COMMUNICATION_SYSTEM_PROMPT,
  CRM_ASSISTANT_SYSTEM_PROMPT,
  DOCUMENT_REVIEW_SYSTEM_PROMPT,
  INTAKE_SYSTEM_PROMPT,
} from './prompts';
import {
  CaseSummaryResult,
  ChecklistSuggestion,
  CommunicationDraft,
  CrmAnswer,
  DocumentReviewResult,
  IntakeTriageResult,
} from './ai.types';

@Injectable()
export class AiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly claude: ClaudeClient,
    private readonly activity: ActivityService,
  ) {}

  get modelAvailable(): boolean {
    return this.claude.available;
  }

  /** AI Intake Assistant — categorize, prioritize, score and propose next actions. */
  async triageContact(
    tenantId: string,
    contactId: string,
    userId: string | null,
    persist = true,
  ): Promise<IntakeTriageResult> {
    const db = this.prisma.forTenant(tenantId);
    const contact = await db.contact.findFirst({ where: { id: contactId } });
    if (!contact) {
      throw new NotFoundException('Contact not found');
    }
    const intake = (contact.intakeAnswers as { inquiry?: string } | null)?.inquiry ?? '';
    const started = Date.now();

    const completion = await this.claude.complete(
      INTAKE_SYSTEM_PROMPT,
      JSON.stringify({
        name: `${contact.firstName} ${contact.lastName}`,
        email: contact.email,
        countryOfCitizenship: contact.countryOfCitizenship,
        countryOfResidence: contact.countryOfResidence,
        source: contact.source,
        inquiry: intake,
      }),
    );

    const fallback = RulesEngine.triageIntake({
      inquiry: intake || 'General immigration inquiry',
      contactName: `${contact.firstName} ${contact.lastName}`,
      email: contact.email ?? undefined,
      countryOfCitizenship: contact.countryOfCitizenship ?? undefined,
    });

    let result = fallback;
    if (completion?.json) {
      const json = completion.json as Partial<IntakeTriageResult>;
      result = {
        caseType: this.asCaseType(json.caseType) ?? fallback.caseType,
        priority: this.asPriority(json.priority) ?? fallback.priority,
        leadScore:
          typeof json.leadScore === 'number'
            ? Math.max(0, Math.min(100, json.leadScore))
            : fallback.leadScore,
        rationale: typeof json.rationale === 'string' ? json.rationale : fallback.rationale,
        nextActions: this.asStringArray(json.nextActions) ?? fallback.nextActions,
        missingInformation:
          this.asStringArray(json.missingInformation) ?? fallback.missingInformation,
        redFlags: this.asStringArray(json.redFlags) ?? fallback.redFlags,
        generatedBy: 'claude',
      };
    }

    if (persist) {
      await db.contact.update({
        where: { id: contactId },
        data: {
          score: result.leadScore,
          segment: contact.segment ?? CASE_TYPE_LABELS[result.caseType],
        },
      });
      await this.activity.log({
        tenantId,
        entityType: 'contact',
        entityId: contactId,
        action: 'ai_triage',
        summary: `AI intake triage: ${CASE_TYPE_LABELS[result.caseType]}, priority ${result.priority}, score ${result.leadScore}`,
        actorId: null,
        actorLabel: 'AI Assistant',
        metadata: { ...result },
      });
    }
    await this.recordUsage(tenantId, userId, 'intake', completion, started, 'contact', contactId);
    return result;
  }

  /** AI Case Assistant — summary, risks, next steps and a client-ready update. */
  async summarizeCase(
    tenantId: string,
    caseId: string,
    userId: string | null,
  ): Promise<CaseSummaryResult> {
    const db = this.prisma.forTenant(tenantId);
    const record = await db.case.findFirst({
      where: { id: caseId },
      include: {
        contact: true,
        requirements: true,
        deadlines: { where: { completedAt: null }, orderBy: { dueAt: 'asc' } },
        tasks: { where: { status: { notIn: [TaskStatus.DONE, TaskStatus.CANCELED] } } },
      },
    });
    if (!record) {
      throw new NotFoundException('Case not found');
    }
    const recentActivity = await this.activity.timeline(tenantId, 'case', caseId, 10);
    const outstanding = record.requirements
      .filter((requirement) => requirement.required && !isRequirementSatisfied(requirement.status))
      .map((requirement) => requirement.name);

    const payload = {
      fileNumber: record.fileNumber,
      caseTypeLabel: CASE_TYPE_LABELS[record.caseType],
      status: record.status,
      clientName: `${record.contact.firstName} ${record.contact.lastName}`,
      outstandingRequirements: outstanding,
      upcomingDeadlines: record.deadlines.map((deadline) => ({
        title: deadline.title,
        dueAt: deadline.dueAt.toISOString(),
        isStatutory: deadline.isStatutory,
      })),
      openTasks: record.tasks.map((task) => task.title),
      recentActivity: recentActivity.map((entry) => entry.summary),
    };

    const started = Date.now();
    const completion = await this.claude.complete(
      CASE_SUMMARY_SYSTEM_PROMPT,
      JSON.stringify(payload),
      2000,
    );
    const fallback = RulesEngine.summarizeCase(payload);
    let result = fallback;
    if (completion?.json) {
      const json = completion.json as Partial<CaseSummaryResult>;
      result = {
        summary: typeof json.summary === 'string' ? json.summary : fallback.summary,
        keyFacts: this.asStringArray(json.keyFacts) ?? fallback.keyFacts,
        risks: this.asStringArray(json.risks) ?? fallback.risks,
        recommendedNextSteps:
          this.asStringArray(json.recommendedNextSteps) ?? fallback.recommendedNextSteps,
        clientUpdateDraft:
          typeof json.clientUpdateDraft === 'string'
            ? json.clientUpdateDraft
            : fallback.clientUpdateDraft,
        generatedBy: 'claude',
      };
    }

    await db.case.update({ where: { id: caseId }, data: { summary: result.summary } });
    await this.recordUsage(tenantId, userId, 'case', completion, started, 'case', caseId);
    return result;
  }

  async draftCommunication(
    tenantId: string,
    input: { caseId?: string; contactId?: string; purpose: string; points?: string[] },
    userId: string | null,
  ): Promise<CommunicationDraft> {
    const db = this.prisma.forTenant(tenantId);
    const record = input.caseId
      ? await db.case.findFirst({
          where: { id: input.caseId },
          include: { contact: true, requirements: true },
        })
      : null;
    const contact =
      record?.contact ??
      (input.contactId ? await db.contact.findFirst({ where: { id: input.contactId } }) : null);
    if (!contact) {
      throw new NotFoundException('Contact or case not found');
    }
    const outstanding =
      record?.requirements
        .filter(
          (requirement) => requirement.required && !isRequirementSatisfied(requirement.status),
        )
        .map((requirement) => requirement.name) ?? [];
    const points = input.points?.length
      ? input.points
      : outstanding.length
        ? outstanding
        : ['Current status update'];

    const payload = {
      purpose: input.purpose,
      clientName: `${contact.firstName} ${contact.lastName}`,
      caseTypeLabel: record ? CASE_TYPE_LABELS[record.caseType] : undefined,
      fileNumber: record?.fileNumber,
      status: record?.status,
      points,
      preferredLanguage: contact.preferredLanguage,
    };
    const started = Date.now();
    const completion = await this.claude.complete(
      COMMUNICATION_SYSTEM_PROMPT,
      JSON.stringify(payload),
    );
    const fallback = RulesEngine.draftCommunication(payload);
    let result = fallback;
    if (completion?.json) {
      const json = completion.json as Partial<CommunicationDraft>;
      result = {
        subject: typeof json.subject === 'string' ? json.subject : fallback.subject,
        body: typeof json.body === 'string' ? json.body : fallback.body,
        tone: typeof json.tone === 'string' ? json.tone : fallback.tone,
        disclaimers: this.asStringArray(json.disclaimers) ?? fallback.disclaimers,
        generatedBy: 'claude',
      };
    }
    await this.recordUsage(
      tenantId,
      userId,
      'communication',
      completion,
      started,
      input.caseId ? 'case' : 'contact',
      input.caseId ?? contact.id,
    );
    return result;
  }

  /** AI Document Assistant — classify, spot missing information, suggest corrections. */
  async reviewDocument(
    tenantId: string,
    documentId: string,
    userId: string | null,
  ): Promise<DocumentReviewResult> {
    const db = this.prisma.forTenant(tenantId);
    const document = await db.document.findFirst({ where: { id: documentId } });
    if (!document) {
      throw new NotFoundException('Document not found');
    }
    const payload = {
      filename: document.name,
      mimeType: document.mimeType,
      expectedType: document.category ?? undefined,
      text: document.ocrText?.slice(0, 8000) ?? null,
    };
    const started = Date.now();
    const completion = await this.claude.complete(
      DOCUMENT_REVIEW_SYSTEM_PROMPT,
      JSON.stringify(payload),
    );
    const fallback = RulesEngine.reviewDocument(payload);
    let result = fallback;
    if (completion?.json) {
      const json = completion.json as Partial<DocumentReviewResult>;
      result = {
        documentType:
          typeof json.documentType === 'string' ? json.documentType : fallback.documentType,
        isAcceptable:
          typeof json.isAcceptable === 'boolean' ? json.isAcceptable : fallback.isAcceptable,
        confidence: typeof json.confidence === 'number' ? json.confidence : fallback.confidence,
        expiryDate: typeof json.expiryDate === 'string' ? json.expiryDate : fallback.expiryDate,
        missingInformation:
          this.asStringArray(json.missingInformation) ?? fallback.missingInformation,
        suggestedCorrections:
          this.asStringArray(json.suggestedCorrections) ?? fallback.suggestedCorrections,
        notes: typeof json.notes === 'string' ? json.notes : fallback.notes,
        generatedBy: 'claude',
      };
    }

    await db.document.update({
      where: { id: documentId },
      data: {
        aiReview: { ...result },
        category: document.category ?? result.documentType,
        expiresAt: result.expiryDate ? new Date(result.expiryDate) : document.expiresAt,
      },
    });
    if (document.caseId) {
      await this.activity.log({
        tenantId,
        entityType: 'case',
        entityId: document.caseId,
        action: 'ai_document_review',
        summary: `AI reviewed "${document.name}": ${result.isAcceptable ? 'acceptable' : `${result.missingInformation.length} issue(s)`}`,
        actorId: null,
        actorLabel: 'AI Assistant',
      });
    }
    await this.recordUsage(
      tenantId,
      userId,
      'document',
      completion,
      started,
      'document',
      documentId,
    );
    return result;
  }

  /** AI CRM Assistant — answers questions over a tenant-scoped snapshot. */
  async answerCrmQuestion(
    tenantId: string,
    question: string,
    userId: string | null,
  ): Promise<CrmAnswer> {
    const db = this.prisma.forTenant(tenantId);
    const [leads, activeCases, overdueTasks, deadlines, byCaseType, topContacts] =
      await Promise.all([
        db.contact.count({ where: { type: ContactType.LEAD } }),
        db.case.count({ where: { status: { notIn: [CaseStatus.CLOSED, CaseStatus.WITHDRAWN] } } }),
        db.task.count({
          where: {
            dueAt: { lt: new Date() },
            status: { notIn: [TaskStatus.DONE, TaskStatus.CANCELED] },
          },
        }),
        db.caseDeadline.findMany({
          where: { completedAt: null, dueAt: { lte: new Date(Date.now() + 30 * 86_400_000) } },
          orderBy: { dueAt: 'asc' },
          take: 10,
          include: { case: { select: { fileNumber: true } } },
        }),
        db.case.groupBy({ by: ['caseType'], _count: { _all: true } }),
        db.contact.findMany({
          orderBy: { lastActivityAt: 'desc' },
          take: 5,
          select: {
            firstName: true,
            lastName: true,
            status: true,
            _count: { select: { cases: true } },
          },
        }),
      ]);

    const snapshot = {
      leads,
      activeCases,
      overdueTasks,
      upcomingDeadlines: deadlines.map((deadline) => ({
        title: deadline.title,
        dueAt: deadline.dueAt.toISOString(),
        fileNumber: deadline.case.fileNumber,
      })),
      byCaseType: byCaseType.map((row) => ({ caseType: row.caseType, count: row._count._all })),
      topContacts: topContacts.map((contact) => ({
        name: `${contact.firstName} ${contact.lastName}`,
        status: contact.status,
        caseCount: contact._count.cases,
      })),
    };

    const started = Date.now();
    const completion = await this.claude.complete(
      CRM_ASSISTANT_SYSTEM_PROMPT,
      JSON.stringify({ question, snapshot }),
    );
    const fallback = RulesEngine.answerCrmQuestion(question, snapshot);
    let result = fallback;
    if (completion?.json) {
      const json = completion.json as Partial<CrmAnswer>;
      result = {
        answer: typeof json.answer === 'string' ? json.answer : fallback.answer,
        referencedRecords: this.asStringArray(json.referencedRecords) ?? fallback.referencedRecords,
        suggestedFollowUps:
          this.asStringArray(json.suggestedFollowUps) ?? fallback.suggestedFollowUps,
        generatedBy: 'claude',
      };
    }
    await this.recordUsage(tenantId, userId, 'crm', completion, started);
    return result;
  }

  /** Checklist generation, optionally written straight onto the case. */
  async generateChecklist(
    tenantId: string,
    input: { caseType: CaseType; facts?: string; caseId?: string; apply?: boolean },
    userId: string | null,
  ): Promise<ChecklistSuggestion & { applied: number }> {
    const started = Date.now();
    const completion = await this.claude.complete(
      CHECKLIST_SYSTEM_PROMPT,
      JSON.stringify({
        program: CASE_TEMPLATES[input.caseType].label,
        baselineRequirements: CASE_TEMPLATES[input.caseType].requirements.map((item) => item.name),
        facts: input.facts ?? '',
      }),
      2000,
    );
    const fallback = RulesEngine.suggestChecklist(input.caseType, input.facts ?? '');
    let result: ChecklistSuggestion = fallback;
    const items = completion?.json?.items;
    if (Array.isArray(items)) {
      const parsed = items
        .map((item) => item as Record<string, unknown>)
        .filter((item) => typeof item.name === 'string')
        .map((item) => ({
          name: item.name as string,
          required: typeof item.required === 'boolean' ? item.required : true,
          dueInDays: typeof item.dueInDays === 'number' ? item.dueInDays : 30,
          reason: typeof item.reason === 'string' ? item.reason : 'Suggested by AI case assistant',
        }));
      if (parsed.length) {
        result = { items: parsed, generatedBy: 'claude' };
      }
    }

    let applied = 0;
    if (input.apply && input.caseId) {
      const db = this.prisma.forTenant(tenantId);
      const existing = await db.caseRequirement.findMany({
        where: { caseId: input.caseId },
        select: { name: true },
      });
      const known = new Set(existing.map((item) => item.name.toLowerCase()));
      const toCreate = result.items.filter((item) => !known.has(item.name.toLowerCase()));
      if (toCreate.length) {
        await db.caseRequirement.createMany({
          data: toCreate.map((item) => ({
            tenantId,
            caseId: input.caseId as string,
            name: item.name,
            description: item.reason,
            required: item.required,
            dueAt: new Date(Date.now() + item.dueInDays * 86_400_000),
          })),
        });
        applied = toCreate.length;
        await this.activity.log({
          tenantId,
          entityType: 'case',
          entityId: input.caseId,
          action: 'ai_checklist',
          summary: `AI added ${applied} checklist item(s)`,
          actorId: null,
          actorLabel: 'AI Assistant',
        });
      }
    }
    await this.recordUsage(
      tenantId,
      userId,
      'checklist',
      completion,
      started,
      'case',
      input.caseId,
    );
    return { ...result, applied };
  }

  async usage(tenantId: string) {
    const db = this.prisma.forTenant(tenantId);
    const [byFeature, total] = await Promise.all([
      db.aiInteraction.groupBy({
        by: ['feature'],
        _count: { _all: true },
        _sum: { inputTokens: true, outputTokens: true },
      }),
      db.aiInteraction.count(),
    ]);
    return { byFeature, total, modelAvailable: this.claude.available };
  }

  private async recordUsage(
    tenantId: string,
    userId: string | null,
    feature: string,
    completion: { inputTokens: number; outputTokens: number; model: string } | null,
    startedAt: number,
    entityType?: string,
    entityId?: string,
  ) {
    await this.prisma.aiInteraction.create({
      data: {
        tenantId,
        userId,
        feature,
        model: completion?.model ?? 'rules-engine',
        inputTokens: completion?.inputTokens ?? 0,
        outputTokens: completion?.outputTokens ?? 0,
        latencyMs: Date.now() - startedAt,
        entityType,
        entityId,
      },
    });
  }

  private asCaseType(value: unknown): CaseType | null {
    return typeof value === 'string' && value in CaseType ? (value as CaseType) : null;
  }

  private asPriority(value: unknown): Priority | null {
    return typeof value === 'string' && value in Priority ? (value as Priority) : null;
  }

  private asStringArray(value: unknown): string[] | null {
    if (!Array.isArray(value)) {
      return null;
    }
    const strings = value.filter((item): item is string => typeof item === 'string');
    return strings.length ? strings : null;
  }
}
