import { Injectable, NotFoundException } from '@nestjs/common';
import {
  CaseStatus,
  CaseType,
  Prisma,
  Priority,
  RequirementStatus,
  RiskLevel,
  TriggerType,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { isRequirementSatisfied } from './requirement-status';
import { ActivityService } from '../../common/audit/activity.service';
import { DomainEventsService } from '../../common/events/domain-events.service';
import { CASE_TEMPLATES } from './checklist-templates';
import {
  CreateCaseDto,
  CreateDeadlineDto,
  CreateRequirementDto,
  ListCasesQuery,
  UpdateCaseDto,
  UpdateRequirementDto,
} from './dto/cases.dto';

const days = (n: number) => new Date(Date.now() + n * 86_400_000);

@Injectable()
export class CasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly events: DomainEventsService,
  ) {}

  async list(tenantId: string, query: ListCasesQuery) {
    const db = this.prisma.forTenant(tenantId);
    const where: Prisma.CaseWhereInput = {
      status: query.status,
      caseType: query.caseType,
      assignedToId: query.assignedToId,
      contactId: query.contactId,
      filingManagerId: query.filingManagerId,
      filingStage: query.filingStage,
      officeId: query.officeId,
      OR: query.search
        ? [
            { fileNumber: { contains: query.search, mode: 'insensitive' } },
            { applicationNumber: { contains: query.search, mode: 'insensitive' } },
            { contact: { lastName: { contains: query.search, mode: 'insensitive' } } },
            { contact: { firstName: { contains: query.search, mode: 'insensitive' } } },
          ]
        : undefined,
    };
    const [items, total] = await Promise.all([
      db.case.findMany({
        where,
        orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
        skip: query.skip ?? 0,
        take: query.take ?? 25,
        include: {
          contact: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              clientNumber: true,
            },
          },
          assignedTo: { select: { id: true, firstName: true, lastName: true } },
          filingManager: { select: { id: true, firstName: true, lastName: true } },
          office: { select: { id: true, name: true } },
          deadlines: {
            where: { completedAt: null },
            orderBy: { dueAt: 'asc' },
            take: 1,
          },
          _count: { select: { requirements: true, tasks: true, documents: true } },
        },
      }),
      db.case.count({ where }),
    ]);
    return { items, total };
  }

  async get(tenantId: string, id: string) {
    const record = await this.prisma.forTenant(tenantId).case.findFirst({
      where: { id },
      include: {
        contact: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            countryOfCitizenship: true,
            preferredLanguage: true,
          },
        },
        assignedTo: { select: { id: true, firstName: true, lastName: true, role: true } },
        filingManager: { select: { id: true, firstName: true, lastName: true, role: true } },
        office: { select: { id: true, name: true } },
        deadlines: { orderBy: { dueAt: 'asc' } },
        requirements: {
          orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
          include: { document: true },
        },
        tasks: { orderBy: { dueAt: 'asc' } },
        documents: { orderBy: { createdAt: 'desc' } },
        notes: {
          orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
          include: { author: { select: { firstName: true, lastName: true } } },
        },
        communications: { orderBy: { createdAt: 'desc' }, take: 20 },
        appointments: { orderBy: { startsAt: 'asc' } },
      },
    });
    if (!record) {
      throw new NotFoundException('Case not found');
    }
    const timeline = await this.activity.timeline(tenantId, 'case', id);
    return { ...record, timeline, completion: this.completion(record.requirements) };
  }

  async create(tenantId: string, dto: CreateCaseDto, actorId: string | null) {
    const db = this.prisma.forTenant(tenantId);
    const contact = await db.contact.findFirst({ where: { id: dto.contactId } });
    if (!contact) {
      throw new NotFoundException('Contact not found');
    }
    const template = CASE_TEMPLATES[dto.caseType];
    const applyTemplate = dto.applyTemplate !== false;
    const fileNumber = await this.nextFileNumber(tenantId, dto.caseType);

    const created = await db.case.create({
      data: {
        tenantId,
        contactId: dto.contactId,
        caseType: dto.caseType,
        priority: dto.priority ?? Priority.MEDIUM,
        assignedToId: dto.assignedToId,
        fileNumber,
        summary: dto.summary,
        feeQuotedCents: dto.feeQuotedCents ?? 0,
        targetDecisionAt: dto.targetDecisionAt ? new Date(dto.targetDecisionAt) : undefined,
        requirements: applyTemplate
          ? {
              create: template.requirements.map((requirement) => ({
                tenantId,
                name: requirement.name,
                description: requirement.description,
                required: requirement.required,
                dueAt: requirement.dueInDays ? days(requirement.dueInDays) : undefined,
              })),
            }
          : undefined,
        deadlines: applyTemplate
          ? {
              create: template.deadlines.map((deadline) => ({
                tenantId,
                title: deadline.title,
                description: deadline.description,
                isStatutory: deadline.isStatutory,
                dueAt: days(deadline.dueInDays),
              })),
            }
          : undefined,
        tasks: applyTemplate
          ? {
              create: template.tasks.map((task) => ({
                tenantId,
                title: task.title,
                description: task.description,
                dueAt: days(task.dueInDays),
                assignedToId: dto.assignedToId,
                automated: true,
              })),
            }
          : undefined,
      },
      include: { requirements: true, deadlines: true, tasks: true },
    });

    await this.activity.log({
      tenantId,
      entityType: 'case',
      entityId: created.id,
      action: 'created',
      summary: `${template.label} case ${created.fileNumber} opened${applyTemplate ? ` with ${created.requirements.length} checklist items` : ''}`,
      actorId,
      metadata: { caseType: dto.caseType, templateApplied: applyTemplate },
    });
    await this.activity.log({
      tenantId,
      entityType: 'contact',
      entityId: dto.contactId,
      action: 'case_opened',
      summary: `${template.label} case ${created.fileNumber} opened`,
      actorId,
    });

    this.events.emit({
      tenantId,
      type: TriggerType.CASE_CREATED,
      payload: {
        caseId: created.id,
        fileNumber: created.fileNumber,
        caseType: created.caseType,
        contactId: contact.id,
        contactName: `${contact.firstName} ${contact.lastName}`,
        email: contact.email,
        assignedToId: created.assignedToId,
      },
      actorId,
    });
    return created;
  }

  async update(tenantId: string, id: string, dto: UpdateCaseDto, actorId: string | null) {
    const db = this.prisma.forTenant(tenantId);
    const before = await db.case.findFirst({ where: { id }, include: { contact: true } });
    if (!before) {
      throw new NotFoundException('Case not found');
    }
    const updated = await db.case.update({
      where: { id },
      data: {
        ...dto,
        targetDecisionAt: dto.targetDecisionAt ? new Date(dto.targetDecisionAt) : undefined,
        submittedAt: dto.submittedAt ? new Date(dto.submittedAt) : undefined,
        decisionAt: dto.decisionAt ? new Date(dto.decisionAt) : undefined,
      },
    });

    if (dto.filingStage && dto.filingStage !== before.filingStage) {
      await this.activity.log({
        tenantId,
        entityType: 'case',
        entityId: id,
        action: 'filing_stage_changed',
        summary: `Filing stage ${before.filingStage} → ${dto.filingStage}`,
        actorId,
      });
    }

    if (dto.status && dto.status !== before.status) {
      await this.activity.log({
        tenantId,
        entityType: 'case',
        entityId: id,
        action: 'status_changed',
        summary: `Case status ${before.status} → ${dto.status}`,
        actorId,
      });
      this.events.emit({
        tenantId,
        type: TriggerType.CASE_STATUS_CHANGED,
        payload: {
          caseId: id,
          fileNumber: updated.fileNumber,
          caseType: updated.caseType,
          contactId: before.contactId,
          contactName: `${before.contact.firstName} ${before.contact.lastName}`,
          email: before.contact.email,
          fromStatus: before.status,
          toStatus: dto.status,
          assignedToId: updated.assignedToId,
        },
        actorId,
      });
    } else {
      await this.activity.log({
        tenantId,
        entityType: 'case',
        entityId: id,
        action: 'updated',
        summary: 'Case details updated',
        actorId,
      });
    }
    return updated;
  }

  async remove(tenantId: string, id: string) {
    await this.prisma.forTenant(tenantId).case.delete({ where: { id } });
    return { success: true as const };
  }

  async board(tenantId: string, assignedToId?: string) {
    const db = this.prisma.forTenant(tenantId);
    const grouped = await db.case.groupBy({
      by: ['status'],
      where: { assignedToId },
      _count: { _all: true },
    });
    const cases = await db.case.findMany({
      where: { assignedToId, status: { notIn: [CaseStatus.CLOSED, CaseStatus.WITHDRAWN] } },
      orderBy: { updatedAt: 'desc' },
      take: 200,
      include: {
        contact: { select: { firstName: true, lastName: true } },
        assignedTo: { select: { firstName: true, lastName: true } },
        deadlines: { where: { completedAt: null }, orderBy: { dueAt: 'asc' }, take: 1 },
      },
    });
    return { counts: grouped, cases };
  }

  async addDeadline(
    tenantId: string,
    caseId: string,
    dto: CreateDeadlineDto,
    actorId: string | null,
  ) {
    const db = this.prisma.forTenant(tenantId);
    const deadline = await db.caseDeadline.create({
      data: {
        tenantId,
        caseId,
        title: dto.title,
        description: dto.description,
        isStatutory: dto.isStatutory ?? false,
        dueAt: new Date(dto.dueAt),
      },
    });
    await this.activity.log({
      tenantId,
      entityType: 'case',
      entityId: caseId,
      action: 'deadline_added',
      summary: `Deadline "${dto.title}" due ${new Date(dto.dueAt).toISOString().slice(0, 10)}`,
      actorId,
    });
    return deadline;
  }

  async completeDeadline(tenantId: string, id: string) {
    return this.prisma
      .forTenant(tenantId)
      .caseDeadline.update({ where: { id }, data: { completedAt: new Date() } });
  }

  async addRequirement(tenantId: string, caseId: string, dto: CreateRequirementDto) {
    return this.prisma.forTenant(tenantId).caseRequirement.create({
      data: {
        tenantId,
        caseId,
        name: dto.name,
        description: dto.description,
        required: dto.required ?? true,
        dueAt: dto.dueAt ? new Date(dto.dueAt) : undefined,
      },
    });
  }

  async updateRequirement(
    tenantId: string,
    id: string,
    dto: UpdateRequirementDto,
    actorId: string | null,
  ) {
    const db = this.prisma.forTenant(tenantId);
    const requirement = await db.caseRequirement.update({
      where: { id },
      data: {
        status: dto.status,
        documentId: dto.documentId,
        dueAt: dto.dueAt ? new Date(dto.dueAt) : undefined,
        requestedAt: dto.status === RequirementStatus.REQUESTED ? new Date() : undefined,
      },
    });
    if (dto.status) {
      await this.activity.log({
        tenantId,
        entityType: 'case',
        entityId: requirement.caseId,
        action: 'requirement_updated',
        summary: `Checklist item "${requirement.name}" marked ${dto.status}`,
        actorId,
      });
    }
    return requirement;
  }

  async requestMissingDocuments(tenantId: string, caseId: string, actorId: string | null) {
    const db = this.prisma.forTenant(tenantId);
    const record = await db.case.findFirst({
      where: { id: caseId },
      include: { contact: true, requirements: true },
    });
    if (!record) {
      throw new NotFoundException('Case not found');
    }
    // Anything not yet supplied is chased again, so a follow-up reminder works
    // on items that were already requested once.
    const missing = record.requirements.filter(
      (requirement) =>
        requirement.required &&
        (requirement.status === RequirementStatus.PENDING ||
          requirement.status === RequirementStatus.REQUESTED),
    );
    if (missing.length === 0) {
      return { requested: 0, items: [] as string[] };
    }
    await db.caseRequirement.updateMany({
      where: { id: { in: missing.map((item) => item.id) } },
      data: { status: RequirementStatus.REQUESTED, requestedAt: new Date() },
    });
    this.events.emit({
      tenantId,
      type: TriggerType.DOCUMENT_MISSING,
      payload: {
        caseId,
        fileNumber: record.fileNumber,
        contactId: record.contactId,
        contactName: `${record.contact.firstName} ${record.contact.lastName}`,
        email: record.contact.email,
        missingDocuments: missing.map((item) => item.name),
      },
      actorId,
    });
    await this.activity.log({
      tenantId,
      entityType: 'case',
      entityId: caseId,
      action: 'documents_requested',
      summary: `Requested ${missing.length} outstanding document(s) from the client`,
      actorId,
    });
    return { requested: missing.length, items: missing.map((item) => item.name) };
  }

  /** Deterministic risk scoring used by the UI and refreshed by the AI case assistant. */
  async recalculateRisk(tenantId: string, caseId: string) {
    const db = this.prisma.forTenant(tenantId);
    const record = await db.case.findFirst({
      where: { id: caseId },
      include: { requirements: true, deadlines: true },
    });
    if (!record) {
      throw new NotFoundException('Case not found');
    }
    const factors: string[] = [];
    const now = Date.now();
    const overdueDeadlines = record.deadlines.filter(
      (deadline) => !deadline.completedAt && deadline.dueAt.getTime() < now,
    );
    const imminentStatutory = record.deadlines.filter(
      (deadline) =>
        !deadline.completedAt &&
        deadline.isStatutory &&
        deadline.dueAt.getTime() - now < 14 * 86_400_000,
    );
    const missingRequired = record.requirements.filter(
      (requirement) =>
        requirement.required &&
        requirement.status !== RequirementStatus.APPROVED &&
        requirement.status !== RequirementStatus.RECEIVED,
    );
    if (overdueDeadlines.length) factors.push(`${overdueDeadlines.length} overdue deadline(s)`);
    if (imminentStatutory.length)
      factors.push(`${imminentStatutory.length} statutory deadline(s) within 14 days`);
    if (missingRequired.length > 3)
      factors.push(`${missingRequired.length} required documents outstanding`);
    if (record.status === CaseStatus.ADDITIONAL_INFO_REQUESTED)
      factors.push('IRCC requested additional information');

    const riskLevel =
      overdueDeadlines.length > 0 || imminentStatutory.length > 0
        ? RiskLevel.HIGH
        : factors.length > 0
          ? RiskLevel.MEDIUM
          : RiskLevel.LOW;

    return db.case.update({
      where: { id: caseId },
      data: { riskLevel, riskFactors: factors },
      select: { id: true, riskLevel: true, riskFactors: true },
    });
  }

  private completion(requirements: { status: RequirementStatus; required: boolean }[]) {
    const required = requirements.filter((item) => item.required);
    const satisfied = required.filter((item) => isRequirementSatisfied(item.status));
    return {
      requiredTotal: required.length,
      requiredSatisfied: satisfied.length,
      percent: required.length === 0 ? 100 : Math.round((satisfied.length / required.length) * 100),
    };
  }

  private async nextFileNumber(tenantId: string, caseType: CaseType): Promise<string> {
    const prefix = caseType
      .split('_')
      .map((part) => part[0])
      .join('');
    const year = new Date().getFullYear();
    const count = await this.prisma.case.count({ where: { tenantId } });
    return `${prefix}-${year}-${String(count + 1).padStart(4, '0')}`;
  }
}
