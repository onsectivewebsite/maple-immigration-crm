import { Body, Controller, Get, Headers, Post, RawBodyRequest, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { BillingInterval, PlanTier, Role } from '@prisma/client';
import { IsEnum } from 'class-validator';
import { BillingService } from './billing.service';
import { CurrentUser, Public, Roles, TenantId, AuthUser } from '../../common/decorators';

class CheckoutDto {
  @IsEnum(PlanTier)
  tier: Exclude<PlanTier, 'TRIAL'>;

  @IsEnum(BillingInterval)
  interval: BillingInterval;
}

@ApiTags('billing')
@Controller('billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Public()
  @Get('plans')
  plans() {
    return this.billing.plans();
  }

  @Roles(Role.FIRM_OWNER, Role.LAWYER, Role.CONSULTANT)
  @Get('subscription')
  subscription(@TenantId() tenantId: string) {
    return this.billing.subscription(tenantId);
  }

  @Roles(Role.FIRM_OWNER)
  @Post('checkout')
  checkout(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: CheckoutDto) {
    return this.billing.startCheckout(tenantId, dto.tier, dto.interval, user.email);
  }

  @Roles(Role.FIRM_OWNER)
  @Post('sync-seats')
  syncSeats(@TenantId() tenantId: string) {
    return this.billing.syncSeats(tenantId);
  }

  @Roles(Role.FIRM_OWNER)
  @Post('portal')
  portal(@TenantId() tenantId: string) {
    return this.billing.billingPortal(tenantId);
  }

  @Roles(Role.FIRM_OWNER)
  @Post('cancel')
  cancel(@TenantId() tenantId: string) {
    return this.billing.cancel(tenantId);
  }

  @Public()
  @Post('webhook')
  webhook(@Req() request: RawBodyRequest<Request>, @Headers('stripe-signature') signature: string) {
    return this.billing.handleWebhook(request.rawBody as Buffer, signature);
  }
}
