import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, TriggerType } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { WorkflowEngineService } from './workflow-engine.service';
import { WORKFLOW_TEMPLATES } from './workflow-templates';
import { ACTION_TYPES, WorkflowGraph } from './workflow.types';
import { CreateWorkflowDto, UpdateWorkflowDto } from './dto/workflows.dto';

@Injectable()
export class WorkflowsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: WorkflowEngineService,
  ) {}

  async list(tenantId: string) {
    return this.prisma.forTenant(tenantId).workflow.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        _count: { select: { runs: true } },
        runs: {
          orderBy: { startedAt: 'desc' },
          take: 1,
          select: { status: true, startedAt: true },
        },
      },
    });
  }

  async get(tenantId: string, id: string) {
    const workflow = await this.prisma.forTenant(tenantId).workflow.findFirst({
      where: { id },
      include: {
        runs: {
          orderBy: { startedAt: 'desc' },
          take: 20,
          include: { steps: { orderBy: { startedAt: 'asc' } } },
        },
      },
    });
    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }
    return workflow;
  }

  async create(tenantId: string, dto: CreateWorkflowDto, createdById: string | null) {
    this.validateGraph(dto.graph as unknown as WorkflowGraph);
    return this.prisma.forTenant(tenantId).workflow.create({
      data: {
        tenantId,
        name: dto.name,
        description: dto.description,
        triggerType: dto.triggerType,
        triggerConfig: (dto.triggerConfig ?? {}) as Prisma.InputJsonValue,
        graph: dto.graph as unknown as Prisma.InputJsonValue,
        enabled: dto.enabled ?? true,
        createdById,
      },
    });
  }

  async update(tenantId: string, id: string, dto: UpdateWorkflowDto) {
    if (dto.graph) {
      this.validateGraph(dto.graph as unknown as WorkflowGraph);
    }
    const db = this.prisma.forTenant(tenantId);
    const existing = await db.workflow.findFirst({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Workflow not found');
    }
    return db.workflow.update({
      where: { id },
      data: {
        name: dto.name,
        description: dto.description,
        triggerType: dto.triggerType,
        triggerConfig: dto.triggerConfig as Prisma.InputJsonValue | undefined,
        graph: dto.graph as unknown as Prisma.InputJsonValue | undefined,
        enabled: dto.enabled,
        version: dto.graph ? existing.version + 1 : existing.version,
      },
    });
  }

  async remove(tenantId: string, id: string) {
    await this.prisma.forTenant(tenantId).workflow.delete({ where: { id } });
    return { success: true as const };
  }

  async setEnabled(tenantId: string, id: string, enabled: boolean) {
    return this.prisma.forTenant(tenantId).workflow.update({ where: { id }, data: { enabled } });
  }

  /** Test-run a workflow with a synthetic payload without waiting for a real trigger. */
  async testRun(tenantId: string, id: string, payload: Record<string, unknown>) {
    const workflow = await this.prisma.forTenant(tenantId).workflow.findFirst({ where: { id } });
    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }
    return this.engine.execute(id, {
      tenantId,
      type: workflow.triggerType,
      payload,
      actorId: null,
    });
  }

  async runs(tenantId: string, params: { workflowId?: string; take?: number }) {
    return this.prisma.forTenant(tenantId).workflowRun.findMany({
      where: { workflowId: params.workflowId },
      orderBy: { startedAt: 'desc' },
      take: Math.min(params.take ?? 25, 100),
      include: {
        workflow: { select: { id: true, name: true, triggerType: true } },
        steps: { orderBy: { startedAt: 'asc' } },
      },
    });
  }

  templates() {
    return WORKFLOW_TEMPLATES.map((template) => ({
      key: template.key,
      name: template.name,
      description: template.description,
      triggerType: template.triggerType,
      nodeCount: template.graph.nodes.length,
      graph: template.graph,
    }));
  }

  async createFromTemplate(tenantId: string, key: string, createdById: string | null) {
    const template = WORKFLOW_TEMPLATES.find((candidate) => candidate.key === key);
    if (!template) {
      throw new NotFoundException('Template not found');
    }
    const existing = await this.prisma.workflow.findFirst({
      where: { tenantId, name: template.name },
    });
    const name = existing ? `${template.name} (copy)` : template.name;
    return this.prisma.forTenant(tenantId).workflow.create({
      data: {
        tenantId,
        name,
        description: template.description,
        triggerType: template.triggerType,
        graph: template.graph as unknown as Prisma.InputJsonValue,
        createdById,
      },
    });
  }

  /** Applied to every new firm during registration/seeding. */
  async installDefaults(tenantId: string) {
    let installed = 0;
    for (const template of WORKFLOW_TEMPLATES) {
      const existing = await this.prisma.workflow.findFirst({
        where: { tenantId, name: template.name },
      });
      if (existing) {
        continue;
      }
      await this.prisma.workflow.create({
        data: {
          tenantId,
          name: template.name,
          description: template.description,
          triggerType: template.triggerType,
          graph: template.graph as unknown as Prisma.InputJsonValue,
        },
      });
      installed += 1;
    }
    return { installed };
  }

  metadata() {
    return {
      triggers: Object.values(TriggerType),
      actions: ACTION_TYPES,
    };
  }

  private validateGraph(graph: WorkflowGraph): void {
    if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
      throw new BadRequestException('Graph must contain nodes and edges arrays');
    }
    const triggers = graph.nodes.filter((node) => node.type === 'trigger');
    if (triggers.length !== 1) {
      throw new BadRequestException('Graph must contain exactly one trigger node');
    }
    const ids = new Set(graph.nodes.map((node) => node.id));
    if (ids.size !== graph.nodes.length) {
      throw new BadRequestException('Node ids must be unique');
    }
    for (const edge of graph.edges) {
      if (!ids.has(edge.source) || !ids.has(edge.target)) {
        throw new BadRequestException(`Edge ${edge.id} references an unknown node`);
      }
    }
    for (const node of graph.nodes) {
      if (node.type === 'action') {
        const action = (node.config as { action?: unknown }).action;
        if (typeof action !== 'string' || !ACTION_TYPES.includes(action as never)) {
          throw new BadRequestException(
            `Node ${node.id} has an unsupported action: ${String(action)}`,
          );
        }
      }
      if (node.type === 'condition') {
        const config = node.config as { field?: unknown; operator?: unknown };
        if (typeof config.field !== 'string' || typeof config.operator !== 'string') {
          throw new BadRequestException(`Condition node ${node.id} requires field and operator`);
        }
      }
    }
  }
}
