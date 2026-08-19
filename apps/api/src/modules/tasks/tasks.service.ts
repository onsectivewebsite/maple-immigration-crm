import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, TaskStatus, TriggerType } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ActivityService } from '../../common/audit/activity.service';
import { DomainEventsService } from '../../common/events/domain-events.service';
import { CreateTaskDto, ListTasksQuery, UpdateTaskDto } from './dto/tasks.dto';

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly events: DomainEventsService,
  ) {}

  async list(tenantId: string, query: ListTasksQuery) {
    const where: Prisma.TaskWhereInput = {
      status: query.status,
      assignedToId: query.assignedToId,
      caseId: query.caseId,
      contactId: query.contactId,
      dueAt: query.overdueOnly ? { lt: new Date() } : undefined,
      NOT: query.overdueOnly
        ? { status: { in: [TaskStatus.DONE, TaskStatus.CANCELED] } }
        : undefined,
    };
    return this.prisma.forTenant(tenantId).task.findMany({
      where,
      orderBy: [{ status: 'asc' }, { dueAt: 'asc' }],
      take: query.take ?? 100,
      include: {
        assignedTo: { select: { id: true, firstName: true, lastName: true } },
        case: { select: { id: true, fileNumber: true, caseType: true } },
        contact: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  }

  async create(tenantId: string, dto: CreateTaskDto, actorId: string | null) {
    const task = await this.prisma.forTenant(tenantId).task.create({
      data: {
        ...dto,
        tenantId,
        dueAt: dto.dueAt ? new Date(dto.dueAt) : undefined,
        createdById: actorId,
      },
    });
    if (task.caseId) {
      await this.activity.log({
        tenantId,
        entityType: 'case',
        entityId: task.caseId,
        action: 'task_created',
        summary: `Task "${task.title}" created`,
        actorId,
      });
    }
    return task;
  }

  async update(tenantId: string, id: string, dto: UpdateTaskDto, actorId: string | null) {
    const db = this.prisma.forTenant(tenantId);
    const before = await db.task.findFirst({ where: { id } });
    if (!before) {
      throw new NotFoundException('Task not found');
    }
    const task = await db.task.update({
      where: { id },
      data: {
        ...dto,
        dueAt: dto.dueAt ? new Date(dto.dueAt) : undefined,
        completedAt: dto.status === TaskStatus.DONE ? new Date() : undefined,
      },
    });
    if (dto.status === TaskStatus.DONE && before.status !== TaskStatus.DONE && task.caseId) {
      await this.activity.log({
        tenantId,
        entityType: 'case',
        entityId: task.caseId,
        action: 'task_completed',
        summary: `Task "${task.title}" completed`,
        actorId,
      });
    }
    return task;
  }

  async remove(tenantId: string, id: string) {
    await this.prisma.forTenant(tenantId).task.delete({ where: { id } });
    return { success: true as const };
  }

  /** Called by the scheduler: raises TASK_OVERDUE once per newly overdue task. */
  async emitOverdue(tenantId: string) {
    const db = this.prisma.forTenant(tenantId);
    const overdue = await db.task.findMany({
      where: {
        dueAt: { lt: new Date() },
        status: { in: [TaskStatus.TODO, TaskStatus.IN_PROGRESS, TaskStatus.BLOCKED] },
      },
      include: { assignedTo: { select: { id: true, email: true, firstName: true } } },
      take: 200,
    });
    for (const task of overdue) {
      await this.events.emitAndWait({
        tenantId,
        type: TriggerType.TASK_OVERDUE,
        payload: {
          taskId: task.id,
          title: task.title,
          caseId: task.caseId,
          assignedToId: task.assignedToId,
          assigneeEmail: task.assignedTo?.email,
          dueAt: task.dueAt?.toISOString(),
        },
        actorId: null,
      });
    }
    return overdue.length;
  }
}
