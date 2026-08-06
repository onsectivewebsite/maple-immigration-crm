import { Injectable } from '@nestjs/common';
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
    const tenant = await this.prisma.tenant.update({ where: { id: tenantId }, data: dto });
    await this.audit.record({
      action: 'TENANT_UPDATED',
      entityType: 'tenant',
      entityId: tenantId,
      tenantId,
      metadata: { ...dto },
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
