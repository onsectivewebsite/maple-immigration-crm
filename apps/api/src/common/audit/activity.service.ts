import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantContextService } from '../tenant/tenant-context.service';

export type ActivityEntity =
  | 'contact'
  | 'case'
  | 'document'
  | 'task'
  | 'workflow'
  | 'communication';

export interface ActivityInput {
  tenantId: string;
  entityType: ActivityEntity;
  entityId: string;
  action: string;
  summary: string;
  actorId?: string | null;
  actorLabel?: string | null;
  metadata?: Prisma.InputJsonValue;
}

/** Human-readable timeline shown on contact and case records. */
@Injectable()
export class ActivityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async log(input: ActivityInput): Promise<void> {
    const actorId = input.actorId === undefined ? this.tenantContext.get()?.userId : input.actorId;
    await this.prisma.activity.create({
      data: {
        tenantId: input.tenantId,
        entityType: input.entityType,
        entityId: input.entityId,
        action: input.action,
        summary: input.summary,
        actorId: actorId ?? null,
        actorLabel: input.actorLabel ?? (actorId ? null : 'System'),
        metadata: input.metadata ?? {},
      },
    });
  }

  async timeline(tenantId: string, entityType: ActivityEntity, entityId: string, take = 50) {
    return this.prisma.activity.findMany({
      where: { tenantId, entityType, entityId },
      orderBy: { createdAt: 'desc' },
      take: Math.min(take, 200),
      include: { actor: { select: { firstName: true, lastName: true } } },
    });
  }
}
