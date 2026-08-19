import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { Request } from 'express';
import { CallsService } from './calls.service';
import { AuthUser, CurrentUser, Public, Roles, TenantId } from '../../common/decorators';
import { WebhookSignatureService } from '../../common/webhooks/webhook-signature.service';
import { ListCallsQuery, LogCallDto, PlaceCallDto } from './dto/calls.dto';

@ApiTags('calls')
@Controller('calls')
export class CallsController {
  constructor(
    private readonly calls: CallsService,
    private readonly signatures: WebhookSignatureService,
  ) {}

  @Roles(
    Role.FIRM_OWNER,
    Role.LAWYER,
    Role.CONSULTANT,
    Role.CASE_MANAGER,
    Role.TELECALLER,
    Role.ASSISTANT,
  )
  @Get()
  list(@TenantId() tenantId: string, @Query() query: ListCallsQuery) {
    return this.calls.list(tenantId, query);
  }

  @Roles(Role.FIRM_OWNER, Role.LAWYER, Role.CASE_MANAGER)
  @Get('stats')
  stats(@TenantId() tenantId: string, @Query('days') days?: number) {
    // An omitted `days` arrives as NaN once the validation pipe coerces types.
    const window = Number.isFinite(days) ? Number(days) : 30;
    const since = new Date(Date.now() - window * 24 * 60 * 60 * 1000);
    return this.calls.stats(tenantId, since);
  }

  @Roles(
    Role.FIRM_OWNER,
    Role.LAWYER,
    Role.CONSULTANT,
    Role.CASE_MANAGER,
    Role.TELECALLER,
    Role.ASSISTANT,
  )
  @Post()
  place(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: PlaceCallDto) {
    return this.calls.place(tenantId, dto, { id: user.id, role: user.role });
  }

  @Roles(
    Role.FIRM_OWNER,
    Role.LAWYER,
    Role.CONSULTANT,
    Role.CASE_MANAGER,
    Role.TELECALLER,
    Role.ASSISTANT,
  )
  @Post('log')
  log(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: LogCallDto) {
    return this.calls.log(tenantId, dto, { id: user.id, role: user.role });
  }

  /** Twilio status callback, authenticated by the request signature. */
  @Public()
  @Post('provider-status')
  providerStatus(@Req() request: Request) {
    this.signatures.verifyTwilio(request);
    return this.calls.recordProviderStatus(request.body as Record<string, string>);
  }
}
