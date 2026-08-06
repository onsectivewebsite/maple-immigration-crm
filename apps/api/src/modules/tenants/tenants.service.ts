import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { UpdateTenantDto } from './dto/tenants.dto';

@Injectable()
export class TenantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async get(tenantId: string) {
    return this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      include: { _count: { select: { users: true, contacts: true, cases: true } } },
    });
  }

  async update(tenantId: string, dto: UpdateTenantDto) {
    const { settings, ...rest } = dto;
    const tenant = await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { ...rest, settings: settings as Prisma.InputJsonValue | undefined },
    });
    await this.audit.record({
      action: 'TENANT_UPDATED',
      entityType: 'tenant',
      entityId: tenantId,
      tenantId,
      metadata: { changed: Object.keys(dto) },
    });
    return tenant;
  }

  /** Platform view for SUPER_ADMIN. */
  async listAll() {
    return this.prisma.tenant.findMany({
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { users: true, contacts: true, cases: true } } },
    });
  }
}
