import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  CaseType,
  Channel,
  ContactStatus,
  ContactType,
  Priority,
  Role,
  RunStatus,
  TriggerType,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { DomainEvent, DomainEventsService } from '../../common/events/domain-events.service';
import { ActivityService } from '../../common/audit/activity.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CommunicationsService } from '../communications/communications.service';
import { CasesService } from '../cases/cases.service';
import { TasksService } from '../tasks/tasks.service';
import { AiService } from '../ai/ai.service';
import {
  ActionConfig,
  ConditionConfig,
  WorkflowEdge,
  WorkflowGraph,
  WorkflowNode,
} from './workflow.types';

/** Manual minutes displaced by each automated action — powers the admin ROI dashboard. */
export const MINUTES_SAVED_BY_ACTION: Record<string, number> = {
  SEND_EMAIL: 6,
  SEND_SMS: 3,
  SEND_WHATSAPP: 3,
  CREATE_TASK: 2,
  ASSIGN_CASE: 2,
  UPDATE_CONTACT_STATUS: 1,
  CREATE_CASE: 30,
  GENERATE_CHECKLIST: 25,
  REQUEST_DOCUMENTS: 20,
  NOTIFY_ROLES: 2,
  ADD_TAG: 1,
  AI_TRIAGE: 18,
};

interface ExecutionContext {
  payload: Record<string, unknown>;
  [key: string]: unknown;
}

@Injectable()
export class WorkflowEngineService implements OnModuleInit {
  private readonly logger = new Logger(WorkflowEngineService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: DomainEventsService,
    private readonly activity: ActivityService,
    private readonly notifications: NotificationsService,
    private readonly communications: CommunicationsService,
    private readonly cases: CasesService,
    private readonly tasks: TasksService,
    private readonly ai: AiService,
  ) {}

  onModuleInit(): void {
    this.events.subscribe((event) => this.handleEvent(event));
  }

  async handleEvent(event: DomainEvent): Promise<void> {
    const workflows = await this.prisma.workflow.findMany({
      where: { tenantId: event.tenantId, triggerType: event.type, enabled: true },
    });
    for (const workflow of workflows) {
      await this.execute(workflow.id, event).catch((error) =>
        this.logger.error(`Workflow ${workflow.id} failed`, error as Error),
      );
    }
  }

  /** Runs one workflow against an event payload, recording every step. */
  async execute(workflowId: string, event: DomainEvent) {
    const workflow = await this.prisma.workflow.findUniqueOrThrow({ where: { id: workflowId } });
    const graph = workflow.graph as unknown as WorkflowGraph;
    const run = await this.prisma.workflowRun.create({
      data: {
        tenantId: workflow.tenantId,
        workflowId,
        triggerPayload: event.payload as never,
      },
    });

    const context: ExecutionContext = { payload: event.payload };
    let executed = 0;
    let minutesSaved = 0;

    try {
      const triggerNode = graph.nodes.find((node) => node.type === 'trigger');
      if (!triggerNode) {
        throw new Error('Workflow graph has no trigger node');
      }
      const queue: string[] = this.nextNodeIds(graph, triggerNode.id);
      const visited = new Set<string>();

      while (queue.length) {
        const nodeId = queue.shift() as string;
        if (visited.has(nodeId)) {
          continue;
        }
        visited.add(nodeId);
        const node = graph.nodes.find((candidate) => candidate.id === nodeId);
        if (!node) {
          continue;
        }

        const step = await this.prisma.workflowRunStep.create({
          data: { runId: run.id, nodeId: node.id, nodeType: node.type },
        });

        try {
          if (node.type === 'condition') {
            const result = this.evaluateCondition(
              node.config as unknown as ConditionConfig,
              context,
            );
            await this.prisma.workflowRunStep.update({
              where: { id: step.id },
              data: {
                status: RunStatus.SUCCEEDED,
                output: { result },
                finishedAt: new Date(),
              },
            });
            queue.push(...this.nextNodeIds(graph, node.id, result ? 'true' : 'false'));
            continue;
          }

          const output = await this.runAction(workflow.tenantId, node, context);
          executed += 1;
          const action = (node.config as unknown as ActionConfig).action;
          minutesSaved += MINUTES_SAVED_BY_ACTION[action] ?? 2;
          await this.prisma.workflowRunStep.update({
            where: { id: step.id },
            data: { status: RunStatus.SUCCEEDED, output: output as never, finishedAt: new Date() },
          });
          queue.push(...this.nextNodeIds(graph, node.id));
        } catch (error) {
          await this.prisma.workflowRunStep.update({
            where: { id: step.id },
            data: {
              status: RunStatus.FAILED,
              error: (error as Error).message,
              finishedAt: new Date(),
            },
          });
          throw error;
        }
      }

      await this.prisma.workflowRun.update({
        where: { id: run.id },
        data: { status: RunStatus.SUCCEEDED, finishedAt: new Date() },
      });
    } catch (error) {
      await this.prisma.workflowRun.update({
        where: { id: run.id },
        data: {
          status: RunStatus.FAILED,
          error: (error as Error).message,
          finishedAt: new Date(),
        },
      });
    }

    await this.prisma.workflow.update({
      where: { id: workflowId },
      data: { lastRunAt: new Date(), runCount: { increment: 1 } },
    });
    await this.activity.log({
      tenantId: workflow.tenantId,
      entityType: 'workflow',
      entityId: workflowId,
      action: 'workflow_run',
      summary: `Automation "${workflow.name}" ran ${executed} action(s), saving ~${minutesSaved} minutes of manual work`,
      actorId: null,
      actorLabel: 'Automation',
      metadata: { runId: run.id, minutesSaved, trigger: event.type },
    });
    return this.prisma.workflowRun.findUniqueOrThrow({
      where: { id: run.id },
      include: { steps: { orderBy: { startedAt: 'asc' } } },
    });
  }

  private nextNodeIds(graph: WorkflowGraph, nodeId: string, branch?: 'true' | 'false'): string[] {
    return graph.edges
      .filter(
        (edge: WorkflowEdge) => edge.source === nodeId && (branch ? edge.branch === branch : true),
      )
      .map((edge) => edge.target);
  }

  private async runAction(
    tenantId: string,
    node: WorkflowNode,
    context: ExecutionContext,
  ): Promise<Record<string, unknown>> {
    const config = node.config as unknown as ActionConfig;
    const payload = context.payload as Record<string, unknown>;
    const contactId = this.asString(payload.contactId);
    const caseId = this.asString(payload.caseId);

    switch (config.action) {
      case 'AI_TRIAGE': {
        if (!contactId) {
          throw new Error('AI_TRIAGE requires contactId in the trigger payload');
        }
        const triage = await this.ai.triageContact(tenantId, contactId, null);
        context.triage = triage;
        return { ...triage };
      }

      case 'SEND_EMAIL':
      case 'SEND_SMS':
      case 'SEND_WHATSAPP': {
        const channel =
          config.action === 'SEND_EMAIL'
            ? Channel.EMAIL
            : config.action === 'SEND_SMS'
              ? Channel.SMS
              : Channel.WHATSAPP;
        const body = this.interpolate(this.asString(config.body) ?? '', context);
        const subject = this.interpolate(this.asString(config.subject) ?? '', context) || undefined;
        // Without a contact (e.g. a builder test run) fall back to the address
        // carried on the event payload.
        const to = contactId
          ? undefined
          : ((channel === Channel.EMAIL
              ? this.asString(payload.email)
              : (this.asString(payload.phone) ?? this.asString(payload.whatsapp))) ?? undefined);
        const communication = await this.communications.send(
          tenantId,
          { channel, contactId, caseId, to, subject, body, automated: true },
          null,
        );
        return { communicationId: communication.id, status: communication.status };
      }

      case 'CREATE_TASK': {
        const dueInDays = typeof config.dueInDays === 'number' ? config.dueInDays : 3;
        const assignedToId =
          this.asString(config.assignToUserId) ??
          (config.assignToRole
            ? await this.findUserByRole(tenantId, this.asString(config.assignToRole) as Role)
            : this.asString(payload.assignedToId)) ??
          undefined;
        const task = await this.tasks.create(
          tenantId,
          {
            title: this.interpolate(this.asString(config.title) ?? 'Automated task', context),
            description: config.description
              ? this.interpolate(this.asString(config.description) ?? '', context)
              : undefined,
            priority: this.asPriority(config.priority),
            dueAt: new Date(Date.now() + dueInDays * 86_400_000).toISOString(),
            caseId,
            contactId,
            assignedToId,
          },
          null,
        );
        return { taskId: task.id };
      }

      case 'ASSIGN_CASE': {
        if (!caseId) {
          throw new Error('ASSIGN_CASE requires caseId in the trigger payload');
        }
        const assignedToId =
          this.asString(config.assignToUserId) ??
          (await this.findUserByRole(
            tenantId,
            (this.asString(config.assignToRole) ?? 'LAWYER') as Role,
          ));
        if (!assignedToId) {
          throw new Error('No eligible user found for ASSIGN_CASE');
        }
        await this.cases.update(tenantId, caseId, { assignedToId }, null);
        return { caseId, assignedToId };
      }

      case 'UPDATE_CONTACT_STATUS': {
        if (!contactId) {
          throw new Error('UPDATE_CONTACT_STATUS requires contactId');
        }
        const status = this.asContactStatus(config.status);
        const type = this.asContactType(config.type);
        await this.prisma.forTenant(tenantId).contact.update({
          where: { id: contactId },
          data: { status: status ?? undefined, type: type ?? undefined },
        });
        return { contactId, status, type };
      }

      case 'CREATE_CASE': {
        if (!contactId) {
          throw new Error('CREATE_CASE requires contactId');
        }
        const fromPath = this.asString(config.caseTypeFrom);
        const resolved = fromPath ? this.resolvePath(fromPath, context) : undefined;
        const caseType =
          this.asCaseType(resolved) ??
          this.asCaseType(config.fallbackCaseType) ??
          CaseType.PERMANENT_RESIDENCE;
        const created = await this.cases.create(
          tenantId,
          {
            contactId,
            caseType,
            assignedToId:
              this.asString(config.assignToUserId) ??
              (await this.findUserByRole(tenantId, Role.LAWYER)) ??
              undefined,
            applyTemplate: true,
          },
          null,
        );
        context.case = { id: created.id, fileNumber: created.fileNumber, caseType };
        return {
          caseId: created.id,
          fileNumber: created.fileNumber,
          checklistItems: created.requirements.length,
        };
      }

      case 'GENERATE_CHECKLIST': {
        const targetCaseId =
          caseId ?? this.asString((context.case as { id?: string } | undefined)?.id);
        if (!targetCaseId) {
          throw new Error('GENERATE_CHECKLIST requires a case');
        }
        const record = await this.prisma
          .forTenant(tenantId)
          .case.findFirstOrThrow({ where: { id: targetCaseId } });
        const result = await this.ai.generateChecklist(
          tenantId,
          {
            caseType: record.caseType,
            caseId: targetCaseId,
            facts: this.asString(payload.inquiry) ?? '',
            apply: true,
          },
          null,
        );
        return { applied: result.applied, generatedBy: result.generatedBy };
      }

      case 'REQUEST_DOCUMENTS': {
        if (!caseId) {
          throw new Error('REQUEST_DOCUMENTS requires caseId');
        }
        const result = await this.cases.requestMissingDocuments(tenantId, caseId, null);
        return { ...result };
      }

      case 'NOTIFY_ROLES': {
        const roles = Array.isArray(config.roles)
          ? (config.roles.filter((role) => typeof role === 'string') as string[])
          : [Role.FIRM_OWNER];
        const count = await this.notifications.notifyRoles(tenantId, roles, {
          type: 'automation',
          title: this.interpolate(this.asString(config.title) ?? 'Automation update', context),
          body: this.interpolate(this.asString(config.body) ?? '', context),
          link: caseId ? `/cases/${caseId}` : contactId ? `/contacts/${contactId}` : undefined,
        });
        return { notified: count, roles };
      }

      case 'ADD_TAG': {
        if (!contactId) {
          throw new Error('ADD_TAG requires contactId');
        }
        const tag = this.asString(config.tag) ?? 'automated';
        await this.prisma.forTenant(tenantId).contact.update({
          where: { id: contactId },
          data: {
            tags: {
              connectOrCreate: {
                where: { tenantId_name: { tenantId, name: tag } },
                create: { tenantId, name: tag },
              },
            },
          },
        });
        return { contactId, tag };
      }

      default:
        throw new Error(`Unsupported action: ${String(config.action)}`);
    }
  }

  evaluateCondition(config: ConditionConfig, context: ExecutionContext): boolean {
    const actual = this.resolvePath(config.field, context);
    switch (config.operator) {
      case 'equals':
        return actual === config.value;
      case 'notEquals':
        return actual !== config.value;
      case 'contains':
        return String(actual ?? '')
          .toLowerCase()
          .includes(String(config.value ?? '').toLowerCase());
      case 'greaterThan':
        return Number(actual) > Number(config.value);
      case 'lessThan':
        return Number(actual) < Number(config.value);
      case 'in':
        return Array.isArray(config.value) && config.value.includes(actual as never);
      case 'exists':
        return actual !== undefined && actual !== null && actual !== '';
      default:
        return false;
    }
  }

  /** Replaces {{path.to.value}} tokens; arrays render as newline-separated bullets. */
  interpolate(template: string, context: ExecutionContext): string {
    return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_match, path: string) => {
      const value = this.resolvePath(path, context);
      if (Array.isArray(value)) {
        return value.map((item) => `• ${String(item)}`).join('\n');
      }
      if (value instanceof Date) {
        return value.toISOString().slice(0, 10);
      }
      return value === undefined || value === null ? '' : String(value);
    });
  }

  private resolvePath(path: string, context: ExecutionContext): unknown {
    return path
      .split('.')
      .reduce<unknown>(
        (accumulator, key) =>
          accumulator && typeof accumulator === 'object'
            ? (accumulator as Record<string, unknown>)[key]
            : undefined,
        context,
      );
  }

  private async findUserByRole(tenantId: string, role: Role): Promise<string | undefined> {
    const user = await this.prisma.user.findFirst({
      where: { tenantId, role, status: 'ACTIVE' },
      orderBy: { assignedCases: { _count: 'asc' } },
      select: { id: true },
    });
    return user?.id;
  }

  private asString(value: unknown): string | undefined {
    return typeof value === 'string' && value.length ? value : undefined;
  }

  private asPriority(value: unknown): Priority | undefined {
    return typeof value === 'string' && value in Priority ? (value as Priority) : undefined;
  }

  private asCaseType(value: unknown): CaseType | undefined {
    return typeof value === 'string' && value in CaseType ? (value as CaseType) : undefined;
  }

  private asContactStatus(value: unknown): ContactStatus | undefined {
    return typeof value === 'string' && value in ContactStatus
      ? (value as ContactStatus)
      : undefined;
  }

  private asContactType(value: unknown): ContactType | undefined {
    return typeof value === 'string' && value in ContactType ? (value as ContactType) : undefined;
  }

  /** TriggerType helper used by the manual-run endpoint. */
  static manualTrigger(): TriggerType {
    return TriggerType.MANUAL;
  }
}
