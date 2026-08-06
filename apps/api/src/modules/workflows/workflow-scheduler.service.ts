import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { TriggerType } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { DomainEventsService } from '../../common/events/domain-events.service';
import { TasksService } from '../tasks/tasks.service';

const REMINDER_WINDOW_DAYS = 7;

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
    }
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
