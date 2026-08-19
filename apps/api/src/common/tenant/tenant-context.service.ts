import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';
import { Role } from '@prisma/client';

export interface RequestContext {
  tenantId: string | null;
  userId: string | null;
  role: Role | null;
  contactId: string | null;
  ip?: string;
  userAgent?: string;
}

@Injectable()
export class TenantContextService {
  private readonly storage = new AsyncLocalStorage<RequestContext>();

  run<T>(context: RequestContext, fn: () => T): T {
    return this.storage.run(context, fn);
  }

  get(): RequestContext | undefined {
    return this.storage.getStore();
  }

  get tenantId(): string | null {
    return this.storage.getStore()?.tenantId ?? null;
  }
}
