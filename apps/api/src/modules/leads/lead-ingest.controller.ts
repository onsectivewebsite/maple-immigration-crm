import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { LeadIngestService, MetaWebhookPayload } from './lead-ingest.service';
import { Public } from '../../common/decorators';
import { WebhookSignatureService } from '../../common/webhooks/webhook-signature.service';
import { CaptureLeadDto } from './dto/leads.dto';

/**
 * Public lead intake surfaces. Walk-ins and phone enquiries use the authenticated
 * contacts API; these endpoints exist for external channels (marketing forms,
 * Meta lead ads, WhatsApp) and are rate limited per firm slug.
 */
@ApiTags('public')
@Controller('public/leads')
export class LeadIngestController {
  constructor(
    private readonly leads: LeadIngestService,
    private readonly signatures: WebhookSignatureService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post(':tenantSlug')
  async capture(@Param('tenantSlug') slug: string, @Body() dto: CaptureLeadDto) {
    const tenant = await this.leads.tenantBySlug(slug);
    return this.leads.capture(tenant.id, dto);
  }

  /** Meta webhook subscription handshake. */
  @Public()
  @Get('meta/:tenantSlug')
  async verifyMeta(
    @Param('tenantSlug') slug: string,
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
  ) {
    await this.leads.tenantBySlug(slug);
    this.signatures.verifyMetaSubscription(mode, token);
    return challenge;
  }

  @Public()
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Post('meta/:tenantSlug')
  async meta(
    @Param('tenantSlug') slug: string,
    @Body() payload: MetaWebhookPayload,
    @Req() request: Request,
  ) {
    this.signatures.verifyMeta(request);
    const tenant = await this.leads.tenantBySlug(slug);
    return this.leads.ingestMetaLeadgen(tenant.id, payload);
  }

  @Public()
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Post('whatsapp/:tenantSlug')
  async whatsapp(@Param('tenantSlug') slug: string, @Req() request: Request) {
    this.signatures.verifyTwilio(request);
    const tenant = await this.leads.tenantBySlug(slug);
    return this.leads.ingestWhatsappInbound(tenant.id, request.body as Record<string, string>);
  }
}
