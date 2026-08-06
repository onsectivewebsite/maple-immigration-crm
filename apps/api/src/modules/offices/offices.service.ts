import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { CreateOfficeDto, UpdateOfficeDto } from './dto/offices.dto';

/** Branch locations. A solo practitioner simply has one primary office. */
@Injectable()
export class OfficesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(tenantId: string) {
    return this.prisma.forTenant(tenantId).office.findMany({
      orderBy: [{ isPrimary: 'desc' }, { name: 'asc' }],
      include: { _count: { select: { users: true, contacts: true, cases: true } } },
    });
  }

  async create(tenantId: string, dto: CreateOfficeDto) {
    const existing = await this.prisma.office.count({ where: { tenantId } });
    const office = await this.prisma.forTenant(tenantId).office.create({
      data: { ...dto, tenantId, isPrimary: dto.isPrimary ?? existing === 0 },
    });
    if (office.isPrimary) {
      await this.demoteOtherPrimaries(tenantId, office.id);
    }
    await this.audit.record({
      action: 'OFFICE_CREATED',
      entityType: 'office',
      entityId: office.id,
      tenantId,
      metadata: { name: office.name },
    });
    return office;
  }

  async update(tenantId: string, id: string, dto: UpdateOfficeDto) {
    const db = this.prisma.forTenant(tenantId);
    const existing = await db.office.findFirst({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Office not found');
    }
    const office = await db.office.update({ where: { id }, data: dto });
    if (dto.isPrimary) {
      await this.demoteOtherPrimaries(tenantId, id);
    }
    return office;
  }

  async remove(tenantId: string, id: string) {
    await this.prisma.forTenant(tenantId).office.update({ where: { id }, data: { active: false } });
    return { success: true as const };
  }

  private async demoteOtherPrimaries(tenantId: string, keepId: string) {
    await this.prisma.office.updateMany({
      where: { tenantId, id: { not: keepId } },
      data: { isPrimary: false },
    });
  }
}
