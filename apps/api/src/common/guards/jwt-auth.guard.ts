import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import type { Request } from 'express';
import { IS_PUBLIC_KEY, AuthUser } from '../decorators';
import { TenantContextService } from '../tenant/tenant-context.service';

export interface AccessTokenPayload {
  sub: string;
  tid: string | null;
  role: Role;
  email: string;
  cid: string | null;
  typ: 'access' | 'mfa';
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser; tenantId?: string }>();
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing bearer token');
    }

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(header.slice(7));
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
    if (payload.typ !== 'access') {
      throw new UnauthorizedException('Token cannot be used for API access');
    }

    const user: AuthUser = {
      id: payload.sub,
      tenantId: payload.tid,
      role: payload.role,
      email: payload.email,
      contactId: payload.cid,
    };
    request.user = user;

    // Platform staff may operate on a specific tenant via header; everyone else is pinned.
    const headerTenant = request.headers['x-tenant-id'];
    const requestedTenant = Array.isArray(headerTenant) ? headerTenant[0] : headerTenant;
    if (user.role === Role.SUPER_ADMIN) {
      request.tenantId = requestedTenant ?? user.tenantId ?? undefined;
    } else {
      if (requestedTenant && requestedTenant !== user.tenantId) {
        throw new ForbiddenException('Cross-tenant access denied');
      }
      if (!user.tenantId) {
        throw new ForbiddenException('User is not attached to a tenant');
      }
      request.tenantId = user.tenantId;
    }

    const store = this.tenantContext.get();
    if (store) {
      store.tenantId = request.tenantId ?? null;
      store.userId = user.id;
      store.role = user.role;
      store.contactId = user.contactId;
    }
    return true;
  }
}
