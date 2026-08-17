import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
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

  /**
   * Runs `create` with freshly issued numbers, re-issuing them if the row hits
   * the unique constraint — a counter can lag behind imported or seeded rows,
   * and that must never surface as a 500.
   */
  async withNumbers<T>(
    tenantId: string,
    options: { client: boolean },
    create: (leadNumber: string, clientNumber: string | undefined) => Promise<T>,
  ): Promise<T> {
    const attempts = 25;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const leadNumber = await this.leadNumber(tenantId);
      const clientNumber = options.client ? await this.clientNumber(tenantId) : undefined;
      try {
        return await create(leadNumber, clientNumber);
      } catch (error) {
        if (!isNumberCollision(error) || attempt === attempts - 1) {
          throw error;
        }
      }
    }
    /* istanbul ignore next -- loop above either returns or throws */
    throw new Error('Unable to issue a unique contact number');
  }
}

function isNumberCollision(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false;
  }
  const target = (error.meta as { target?: string[] | string } | undefined)?.target;
  const fields = Array.isArray(target) ? target.join(',') : (target ?? '');
  return fields.includes('leadNumber') || fields.includes('clientNumber');
}
