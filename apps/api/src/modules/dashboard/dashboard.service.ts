import { Injectable } from '@nestjs/common';
import { CaseStatus, ContactStatus, ContactType, RunStatus, TaskStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { MINUTES_SAVED_BY_ACTION } from '../workflows/workflow-engine.service';

const MONTH_MS = 30 * 86_400_000;

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  /** Firm dashboard: pipeline, caseload, revenue, conversion, team performance. */
  async firm(tenantId: string) {
    const db = this.prisma.forTenant(tenantId);
    const monthAgo = new Date(Date.now() - MONTH_MS);

    const [
      newLeads,
      leadsThisMonth,
      activeCases,
      casesByStatus,
      casesByType,
      wonThisMonth,
      lostThisMonth,
      revenue,
      overdueTasks,
      upcomingDeadlines,
      team,
    ] = await Promise.all([
      db.contact.count({ where: { type: ContactType.LEAD } }),
      db.contact.count({ where: { type: ContactType.LEAD, createdAt: { gte: monthAgo } } }),
      db.case.count({ where: { status: { notIn: [CaseStatus.CLOSED, CaseStatus.WITHDRAWN] } } }),
      db.case.groupBy({ by: ['status'], _count: { _all: true } }),
      db.case.groupBy({ by: ['caseType'], _count: { _all: true } }),
      db.contact.count({
        where: { status: ContactStatus.RETAINER_SIGNED, updatedAt: { gte: monthAgo } },
      }),
      db.contact.count({ where: { status: ContactStatus.LOST, updatedAt: { gte: monthAgo } } }),
      db.case.aggregate({ _sum: { feeQuotedCents: true } }),
      db.task.count({
        where: { dueAt: { lt: new Date() }, status: { notIn: [TaskStatus.DONE, TaskStatus.CANCELED] } },
      }),
      db.caseDeadline.findMany({
        where: { completedAt: null, dueAt: { lte: new Date(Date.now() + 14 * 86_400_000) } },
        orderBy: { dueAt: 'asc' },
        take: 10,
        include: {
          case: {
            select: {
              id: true,
              fileNumber: true,
              caseType: true,
              contact: { select: { firstName: true, lastName: true } },
              assignedTo: { select: { firstName: true, lastName: true } },
            },
          },
        },
      }),
      this.prisma.user.findMany({
        where: { tenantId, role: { not: 'CLIENT' } },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          role: true,
          _count: { select: { assignedCases: true, assignedTasks: true } },
        },
      }),
    ]);

    const decided = wonThisMonth + lostThisMonth;
    const closedTasks = await db.task.count({
      where: { status: TaskStatus.DONE, completedAt: { gte: monthAgo } },
    });

    return {
      pipeline: { newLeads, leadsThisMonth, activeCases },
      conversion: {
        retainersSignedThisMonth: wonThisMonth,
        lostThisMonth,
        rate: decided === 0 ? 0 : Math.round((wonThisMonth / decided) * 100),
      },
      revenue: {
        contractedCents: revenue._sum.feeQuotedCents ?? 0,
        currency: 'CAD',
      },
      casesByStatus: casesByStatus.map((row) => ({ status: row.status, count: row._count._all })),
      casesByType: casesByType.map((row) => ({ caseType: row.caseType, count: row._count._all })),
      workload: { overdueTasks, tasksCompletedThisMonth: closedTasks },
      upcomingDeadlines: upcomingDeadlines.map((deadline) => ({
        id: deadline.id,
        title: deadline.title,
        dueAt: deadline.dueAt,
        isStatutory: deadline.isStatutory,
        caseId: deadline.caseId,
        fileNumber: deadline.case.fileNumber,
        client: `${deadline.case.contact.firstName} ${deadline.case.contact.lastName}`,
        assignedTo: deadline.case.assignedTo
          ? `${deadline.case.assignedTo.firstName} ${deadline.case.assignedTo.lastName}`
          : null,
      })),
      team: team.map((member) => ({
        id: member.id,
        name: `${member.firstName} ${member.lastName}`,
        role: member.role,
        openCases: member._count.assignedCases,
        openTasks: member._count.assignedTasks,
      })),
    };
  }

  /** Lawyer/consultant dashboard: my cases, my deadlines, my tasks. */
  async me(tenantId: string, userId: string) {
    const db = this.prisma.forTenant(tenantId);
    const [cases, deadlines, tasks, appointments] = await Promise.all([
      db.case.findMany({
        where: { assignedToId: userId, status: { notIn: [CaseStatus.CLOSED, CaseStatus.WITHDRAWN] } },
        orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }],
        take: 25,
        include: {
          contact: { select: { firstName: true, lastName: true } },
          _count: { select: { requirements: true } },
        },
      }),
      db.caseDeadline.findMany({
        where: {
          completedAt: null,
          case: { assignedToId: userId },
          dueAt: { lte: new Date(Date.now() + 30 * 86_400_000) },
        },
        orderBy: { dueAt: 'asc' },
        take: 20,
        include: { case: { select: { id: true, fileNumber: true } } },
      }),
      db.task.findMany({
        where: { assignedToId: userId, status: { notIn: [TaskStatus.DONE, TaskStatus.CANCELED] } },
        orderBy: { dueAt: 'asc' },
        take: 25,
        include: { case: { select: { id: true, fileNumber: true } } },
      }),
      db.appointment.findMany({
        where: { hostId: userId, startsAt: { gte: new Date() } },
        orderBy: { startsAt: 'asc' },
        take: 10,
        include: { contact: { select: { firstName: true, lastName: true } } },
      }),
    ]);
    return { cases, deadlines, tasks, appointments };
  }

  /** Admin dashboard: automation ROI, AI usage, user activity. */
  async admin(tenantId: string) {
    const db = this.prisma.forTenant(tenantId);
    const monthAgo = new Date(Date.now() - MONTH_MS);

    const [runs, runsByStatus, workflows, automatedActivities, aiByFeature, auditByAction, activeUsers] =
      await Promise.all([
        db.workflowRun.count({ where: { startedAt: { gte: monthAgo } } }),
        db.workflowRun.groupBy({ by: ['status'], _count: { _all: true } }),
        db.workflow.findMany({
          select: { id: true, name: true, enabled: true, runCount: true, lastRunAt: true, triggerType: true },
          orderBy: { runCount: 'desc' },
        }),
        db.activity.findMany({
          where: { actorLabel: { in: ['Automation', 'AI Assistant'] }, createdAt: { gte: monthAgo } },
          select: { metadata: true, action: true },
          take: 2000,
        }),
        db.aiInteraction.groupBy({
          by: ['feature'],
          _count: { _all: true },
          _sum: { inputTokens: true, outputTokens: true },
        }),
        this.prisma.auditLog.groupBy({
          by: ['action'],
          where: { tenantId, createdAt: { gte: monthAgo } },
          _count: { _all: true },
        }),
        this.prisma.user.count({ where: { tenantId, lastLoginAt: { gte: monthAgo } } }),
      ]);

    const minutesSaved = automatedActivities.reduce((total, activity) => {
      const metadata = activity.metadata as { minutesSaved?: number } | null;
      if (metadata?.minutesSaved) {
        return total + metadata.minutesSaved;
      }
      return total + (MINUTES_SAVED_BY_ACTION[activity.action.toUpperCase()] ?? 5);
    }, 0);

    const succeeded = runsByStatus.find((row) => row.status === RunStatus.SUCCEEDED)?._count._all ?? 0;
    const failed = runsByStatus.find((row) => row.status === RunStatus.FAILED)?._count._all ?? 0;

    return {
      automation: {
        runsLast30Days: runs,
        succeeded,
        failed,
        successRate: succeeded + failed === 0 ? 100 : Math.round((succeeded / (succeeded + failed)) * 100),
        automatedActions: automatedActivities.length,
        estimatedMinutesSaved: minutesSaved,
        estimatedHoursSaved: Math.round((minutesSaved / 60) * 10) / 10,
        workflows,
      },
      ai: aiByFeature.map((row) => ({
        feature: row.feature,
        calls: row._count._all,
        inputTokens: row._sum.inputTokens ?? 0,
        outputTokens: row._sum.outputTokens ?? 0,
      })),
      usage: {
        activeUsersLast30Days: activeUsers,
        auditEvents: auditByAction.map((row) => ({ action: row.action, count: row._count._all })),
      },
    };
  }
}
