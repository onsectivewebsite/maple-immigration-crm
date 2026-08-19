import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { RequirementStatus, TaskStatus, TriggerType } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { DomainEventsService } from '../../common/events/domain-events.service';
import { TasksService } from '../tasks/tasks.service';

const REMINDER_WINDOW_DAYS = 7;
/** A requested document is chased again once the client has had this long. */
const DOCUMENT_CHASE_AFTER_DAYS = 5;
/** Documents inside this window get a renewal task on the owning case. */
const EXPIRY_WINDOW_DAYS = 60;

/**
 * Time-based triggers. Runs hourly so reminders fire at most once per deadline
 * (`remindedAt` guards re-entry) and stay accurate across time zones.
 */
@Injectable()
export class WorkflowSchedulerService {
  private readonly logger = new Logger(WorkflowSchedulerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: DomainEventsService,
    private readonly tasks: TasksService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async runHourly(): Promise<void> {
    await this.dispatchApproachingDeadlines();
  }

  @Cron(CronExpression.EVERY_DAY_AT_7AM)
  async runDaily(): Promise<void> {
    const tenants = await this.prisma.tenant.findMany({ select: { id: true } });
    for (const tenant of tenants) {
      const overdue = await this.tasks.emitOverdue(tenant.id);
      if (overdue) {
        this.logger.log(`Tenant ${tenant.id}: ${overdue} overdue task trigger(s) dispatched`);
      }
      await this.chaseStaleDocumentRequests(tenant.id);
      await this.raiseExpiringDocumentTasks(tenant.id);
    }
  }

  /**
   * Re-fires DOCUMENT_MISSING for requirements the client has not satisfied,
   * grouped per case so one follow-up message lists every outstanding item.
   * `requestedAt` is bumped so a case is chased at most every
   * DOCUMENT_CHASE_AFTER_DAYS days.
   */
  async chaseStaleDocumentRequests(tenantId: string): Promise<number> {
    const staleBefore = new Date(Date.now() - DOCUMENT_CHASE_AFTER_DAYS * 86_400_000);
    const stale = await this.prisma.forTenant(tenantId).caseRequirement.findMany({
      where: {
        status: RequirementStatus.REQUESTED,
        requestedAt: { lte: staleBefore },
      },
      include: { case: { include: { contact: true } } },
      take: 500,
    });

    const byCase = new Map<string, typeof stale>();
    for (const requirement of stale) {
      const group = byCase.get(requirement.caseId) ?? [];
      group.push(requirement);
      byCase.set(requirement.caseId, group);
    }

    for (const group of byCase.values()) {
      const [first] = group;
      await this.events.emitAndWait({
        tenantId,
        type: TriggerType.DOCUMENT_MISSING,
        payload: {
          caseId: first.caseId,
          fileNumber: first.case.fileNumber,
          contactId: first.case.contactId,
          contactName: `${first.case.contact.firstName} ${first.case.contact.lastName}`,
          email: first.case.contact.email,
          phone: first.case.contact.phone,
          missingDocuments: group.map((requirement) => requirement.name),
          followUp: true,
        },
        actorId: null,
      });
      await this.prisma.forTenant(tenantId).caseRequirement.updateMany({
        where: { id: { in: group.map((requirement) => requirement.id) } },
        data: { requestedAt: new Date() },
      });
    }

    if (byCase.size) {
      this.logger.log(`Tenant ${tenantId}: chased documents on ${byCase.size} case(s)`);
    }
    return byCase.size;
  }

  /**
   * Turns document expiry dates into staff work: a task on the owning case, one
   * per document, so an expiring passport or police certificate cannot silently
   * invalidate a filing.
   */
  async raiseExpiringDocumentTasks(tenantId: string): Promise<number> {
    const db = this.prisma.forTenant(tenantId);
    const expiring = await db.document.findMany({
      where: {
        caseId: { not: null },
        expiresAt: {
          gte: new Date(),
          lte: new Date(Date.now() + EXPIRY_WINDOW_DAYS * 86_400_000),
        },
      },
      include: { case: { select: { id: true, assignedToId: true } } },
      take: 200,
    });

    let created = 0;
    for (const document of expiring) {
      if (!document.case || !document.expiresAt) {
        continue;
      }
      const title = `Renew expiring document: ${document.name}`;
      const existing = await db.task.findFirst({
        where: {
          caseId: document.case.id,
          title,
          status: { notIn: [TaskStatus.DONE, TaskStatus.CANCELED] },
        },
        select: { id: true },
      });
      if (existing) {
        continue;
      }
      await this.tasks.create(
        tenantId,
        {
          title,
          description: `Expires ${document.expiresAt.toISOString().slice(0, 10)} — request an updated copy from the client.`,
          caseId: document.case.id,
          contactId: document.contactId ?? undefined,
          assignedToId: document.case.assignedToId ?? undefined,
          dueAt: document.expiresAt.toISOString(),
        },
        null,
      );
      created += 1;
    }

    if (created) {
      this.logger.log(`Tenant ${tenantId}: ${created} document renewal task(s) created`);
    }
    return created;
  }

  async dispatchApproachingDeadlines(): Promise<number> {
    const horizon = new Date(Date.now() + REMINDER_WINDOW_DAYS * 86_400_000);
    const deadlines = await this.prisma.caseDeadline.findMany({
      where: { completedAt: null, remindedAt: null, dueAt: { lte: horizon, gte: new Date() } },
      include: { case: { include: { contact: true } } },
      take: 500,
    });

    for (const deadline of deadlines) {
      await this.events.emitAndWait({
        tenantId: deadline.tenantId,
        type: TriggerType.DEADLINE_APPROACHING,
        payload: {
          deadlineId: deadline.id,
          title: deadline.title,
          dueAt: deadline.dueAt.toISOString().slice(0, 10),
          isStatutory: deadline.isStatutory,
          caseId: deadline.caseId,
          fileNumber: deadline.case.fileNumber,
          contactId: deadline.case.contactId,
          contactName: `${deadline.case.contact.firstName} ${deadline.case.contact.lastName}`,
          email: deadline.case.contact.email,
          assignedToId: deadline.case.assignedToId,
        },
        actorId: null,
      });
      await this.prisma.caseDeadline.update({
        where: { id: deadline.id },
        data: { remindedAt: new Date() },
      });
    }
    if (deadlines.length) {
      this.logger.log(`Dispatched ${deadlines.length} deadline reminder trigger(s)`);
    }
    return deadlines.length;
  }
}
