import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { TenantContextService } from '../tenant/tenant-context.service';

/** Opens an AsyncLocalStorage scope for the request; the auth guard fills it in. */
@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  constructor(private readonly tenantContext: TenantContextService) {}

  use(req: Request, _res: Response, next: NextFunction): void {
    const forwarded = req.headers['x-forwarded-for'];
    const ip = Array.isArray(forwarded)
      ? forwarded[0]
      : (forwarded?.split(',')[0].trim() ?? req.socket.remoteAddress ?? undefined);
    this.tenantContext.run(
      {
        tenantId: null,
        userId: null,
        role: null,
        contactId: null,
        ip,
        userAgent: req.headers['user-agent'],
      },
      () => next(),
    );
  }
}
