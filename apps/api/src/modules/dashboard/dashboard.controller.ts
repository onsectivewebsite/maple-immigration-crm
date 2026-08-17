import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { DashboardService } from './dashboard.service';
import { AuditService } from '../../common/audit/audit.service';
import { CurrentUser, Roles, TenantId, AuthUser } from '../../common/decorators';

@ApiTags('dashboard')
@Roles(
  Role.FIRM_OWNER,
  Role.LAWYER,
  Role.CONSULTANT,
  Role.CASE_MANAGER,
  Role.FILING_MANAGER,
  Role.TELECALLER,
  Role.ASSISTANT,
)
@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly dashboard: DashboardService,
    private readonly audit: AuditService,
  ) {}

  @Roles(Role.FIRM_OWNER, Role.LAWYER, Role.CONSULTANT)
  @Get('firm')
  firm(@TenantId() tenantId: string) {
    return this.dashboard.firm(tenantId);
  }

  @Roles(Role.FIRM_OWNER, Role.LAWYER, Role.CONSULTANT, Role.CASE_MANAGER)
  @Get('pipeline')
  pipeline(@TenantId() tenantId: string) {
    return this.dashboard.pipeline(tenantId);
  }

  @Get('me')
  me(@TenantId() tenantId: string, @CurrentUser() user: AuthUser) {
    return this.dashboard.me(tenantId, user.id);
  }

  @Roles(Role.FIRM_OWNER)
  @Get('admin')
  admin(@TenantId() tenantId: string) {
    return this.dashboard.admin(tenantId);
  }

  @Roles(Role.FIRM_OWNER)
  @Get('audit-log')
  auditLog(
    @TenantId() tenantId: string,
    @Query('skip') skip?: number,
    @Query('take') take?: number,
    @Query('userId') userId?: string,
  ) {
    return this.audit.list(tenantId, { skip, take, userId });
  }
}
