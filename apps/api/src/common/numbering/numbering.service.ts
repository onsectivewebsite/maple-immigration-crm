import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Issues human-readable, gap-free sequences per tenant (LEAD-000123, CL-000045).
 * The counter row is locked by the atomic upsert/increment so concurrent intake
 * submissions never collide.
 */
@Injectable()
export class NumberingService {
  constructor(private readonly prisma: PrismaService) {}

  private async next(tenantId: string, name: string): Promise<number> {
    const counter = await this.prisma.tenantCounter.upsert({
      where: { tenantId_name: { tenantId, name } },
      create: { tenantId, name, value: 1 },
      update: { value: { increment: 1 } },
    });
    return counter.value;
  }

  async leadNumber(tenantId: string): Promise<string> {
    const value = await this.next(tenantId, 'lead');
    return `LEAD-${String(value).padStart(6, '0')}`;
  }

  async clientNumber(tenantId: string): Promise<string> {
    const value = await this.next(tenantId, 'client');
    return `CL-${String(value).padStart(6, '0')}`;
  }
}
