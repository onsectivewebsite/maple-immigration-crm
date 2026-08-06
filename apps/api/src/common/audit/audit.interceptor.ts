import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import type { Request, Response } from 'express';
import { AuditService } from './audit.service';
import { AuthUser } from '../decorators';

const AUDITED_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

/** Writes an audit record for every mutating request. */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly audit: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request & { user?: AuthUser; tenantId?: string }>();
    if (!AUDITED_METHODS.has(request.method)) {
      return next.handle();
    }
    const response = http.getResponse<Response>();
    const entityType = request.path.split('/').filter(Boolean)[1];

    return next.handle().pipe(
      tap({
        next: () => {
          void this.audit.record({
            action: 'RECORD_WRITE',
            entityType,
            method: request.method,
            path: request.path,
            statusCode: response.statusCode,
          });
        },
        error: (error: { status?: number }) => {
          void this.audit.record({
            action: 'REQUEST_FAILED',
            entityType,
            method: request.method,
            path: request.path,
            statusCode: error?.status ?? 500,
          });
        },
      }),
    );
  }
}
