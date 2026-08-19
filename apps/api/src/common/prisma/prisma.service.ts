import { Injectable, OnModuleDestroy, OnModuleInit, ForbiddenException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

/**
 * Models that are owned by a tenant. Queries against these models must always be
 * scoped by tenantId — enforced by the extension returned from `forTenant`.
 */
export const TENANT_OWNED_MODELS = [
  'Contact',
  'FamilyMember',
  'Case',
  'CaseDeadline',
  'CaseRequirement',
  'Task',
  'Document',
  'Note',
  'Communication',
  'Appointment',
  'Workflow',
  'WorkflowRun',
  'Notification',
  'Activity',
  'Invoice',
  'AiInteraction',
  'Tag',
  'Office',
  'CallLog',
  'Retainer',
] as const;

const TENANT_MODEL_SET: ReadonlySet<string> = new Set(TENANT_OWNED_MODELS);

const READ_OPERATIONS = new Set([
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'findUnique',
  'findUniqueOrThrow',
  'count',
  'aggregate',
  'groupBy',
  'updateMany',
  'deleteMany',
  'update',
  'delete',
  'upsert',
]);

type QueryArgs = {
  where?: Record<string, unknown>;
  data?: Record<string, unknown> | Record<string, unknown>[];
  create?: Record<string, unknown>;
};

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super({ log: process.env.PRISMA_LOG ? ['query', 'warn', 'error'] : ['warn', 'error'] });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /**
   * Returns a Prisma client whose queries on tenant-owned models are transparently
   * constrained to `tenantId`. Attempting to query another tenant's id explicitly
   * raises ForbiddenException instead of silently returning nothing.
   *
   * Callers still pass `tenantId` on writes (Prisma's generated types require it);
   * the extension verifies it matches the request's tenant, so a copy/paste mistake
   * or an attacker-supplied id fails closed rather than writing across tenants.
   */
  forTenant(tenantId: string): PrismaClient {
    if (!tenantId) {
      throw new ForbiddenException('Tenant context is required');
    }
    return this.$extends({
      query: {
        $allModels: {
          $allOperations({ model, operation, args, query }) {
            if (!model || !TENANT_MODEL_SET.has(model)) {
              return query(args);
            }
            const typed = (args ?? {}) as QueryArgs;

            if (READ_OPERATIONS.has(operation)) {
              const where = (typed.where ?? {}) as Record<string, unknown>;
              const existing = where.tenantId;
              if (typeof existing === 'string' && existing !== tenantId) {
                throw new ForbiddenException('Cross-tenant access denied');
              }
              typed.where = { ...where, tenantId };
            }

            if (operation === 'create' || operation === 'createMany' || operation === 'upsert') {
              const payload = operation === 'upsert' ? typed.create : typed.data;
              if (Array.isArray(payload)) {
                typed.data = payload.map((row) => ({ ...row, tenantId }));
              } else if (payload) {
                const existing = payload.tenantId;
                if (typeof existing === 'string' && existing !== tenantId) {
                  throw new ForbiddenException('Cross-tenant write denied');
                }
                if (operation === 'upsert') {
                  typed.create = { ...payload, tenantId };
                } else {
                  typed.data = { ...payload, tenantId };
                }
              }
            }

            return query(typed as Prisma.Args<unknown, 'findMany'>);
          },
        },
      },
    }) as unknown as PrismaClient;
  }
}

export type TenantPrisma = PrismaClient;
