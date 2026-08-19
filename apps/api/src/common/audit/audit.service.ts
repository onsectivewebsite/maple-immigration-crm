import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantContextService } from '../tenant/tenant-context.service';

export interface AuditEntry {
  action: string;
  entityType?: string;
  entityId?: string;
  method?: string;
  path?: string;
  statusCode?: number;
  tenantId?: string | null;
  userId?: string | null;
  metadata?: Prisma.InputJsonValue;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async record(entry: AuditEntry): Promise<void> {
    const ctx = this.tenantContext.get();
    try {
      await this.prisma.auditLog.create({
        data: {
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId,
          method: entry.method,
          path: entry.path,
          statusCode: entry.statusCode,
          tenantId: entry.tenantId ?? ctx?.tenantId ?? null,
          userId: entry.userId ?? ctx?.userId ?? null,
          ip: ctx?.ip,
          userAgent: ctx?.userAgent,
          metadata: entry.metadata ?? {},
        },
      });
    } catch (error) {
      // Auditing must never break the request path, but a failure is itself a signal.
      this.logger.error(`Failed to write audit log for ${entry.action}`, error as Error);
    }
  }

  async list(tenantId: string, params: { skip?: number; take?: number; userId?: string }) {
    return this.prisma.auditLog.findMany({
      where: { tenantId, userId: params.userId },
      orderBy: { createdAt: 'desc' },
      skip: params.skip ?? 0,
      take: Math.min(params.take ?? 50, 200),
      include: { user: { select: { firstName: true, lastName: true, email: true } } },
    });
  }
}
