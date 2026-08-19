import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Channel, ContactType, LeadSource } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ContactsService } from '../contacts/contacts.service';
import { CommunicationsService } from '../communications/communications.service';
import { AiService } from '../ai/ai.service';
import { CASE_TYPE_LABELS } from '../cases/checklist-templates';
import { CaptureLeadDto } from './dto/leads.dto';

/** Sources where the lead reached us on a WhatsApp-capable number. */
const WHATSAPP_SOURCES: LeadSource[] = [
  LeadSource.WHATSAPP,
  LeadSource.META_ADS,
  LeadSource.FACEBOOK,
  LeadSource.INSTAGRAM,
];

/**
 * Top of the funnel. Every channel — website, Meta lead ads, WhatsApp, social DMs,
 * walk-ins and phone — lands here so each lead gets an ID, an AI first touch and a
 * tele-caller, no matter where it came from.
 */
@Injectable()
export class LeadIngestService {
  private readonly logger = new Logger(LeadIngestService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly contacts: ContactsService,
    private readonly communications: CommunicationsService,
    private readonly ai: AiService,
  ) {}

  async tenantBySlug(slug: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { slug } });
    if (!tenant) {
      throw new NotFoundException('Firm not found');
    }
    return tenant;
  }

  async capture(tenantId: string, dto: CaptureLeadDto) {
    const existing = await this.findExisting(tenantId, dto.email, dto.phone);
    if (existing) {
      await this.prisma.activity.create({
        data: {
          tenantId,
          entityType: 'contact',
          entityId: existing.id,
          action: 'duplicate_lead_received',
          summary: `Repeat enquiry via ${dto.leadSource}`,
          actorLabel: 'Lead ingestion',
        },
      });
      return { contactId: existing.id, leadNumber: existing.leadNumber, duplicate: true as const };
    }

    const contact = await this.contacts.create(
      tenantId,
      {
        firstName: dto.firstName,
        lastName: dto.lastName ?? '-',
        email: dto.email,
        phone: dto.phone,
        type: ContactType.LEAD,
        leadSource: dto.leadSource,
        source: dto.sourceDetail ?? dto.leadSource.toLowerCase(),
        countryOfCitizenship: dto.countryOfCitizenship,
        officeId: dto.officeId,
        consentToContact: true,
        inquiry: dto.inquiry,
      },
      null,
    );

    // AI first touch, then a human tele-caller owns the follow-up.
    await this.firstTouch(tenantId, contact.id, dto);
    const assigned = await this.contacts
      .autoAssignTelecaller(tenantId, contact.id, null)
      .catch((error: Error) => {
        this.logger.warn(
          `No tele-caller assigned for lead ${contact.leadNumber}: ${error.message}`,
        );
        return null;
      });

    return {
      contactId: contact.id,
      leadNumber: contact.leadNumber,
      telecallerId: assigned?.telecallerId ?? null,
      duplicate: false as const,
    };
  }

  /** AI triage + instant acknowledgement on the channel the lead arrived on. */
  private async firstTouch(tenantId: string, contactId: string, dto: CaptureLeadDto) {
    let intro = `Hello ${dto.firstName}, thank you for contacting us about your Canadian immigration matter. One of our advisors will call you shortly.`;
    if (dto.inquiry) {
      const triage = await this.ai.triageContact(tenantId, contactId, null).catch(() => null);
      if (triage) {
        const asks = triage.missingInformation.slice(0, 3);
        intro = `Hello ${dto.firstName}, thank you for your enquiry about ${CASE_TYPE_LABELS[triage.caseType]}. An advisor will call you shortly.${
          asks.length ? `\n\nTo speed things up, please have ready:\n- ${asks.join('\n- ')}` : ''
        }`;
      }
    }

    const whatsappCapable = Boolean(dto.phone) && WHATSAPP_SOURCES.includes(dto.leadSource);
    const channel = whatsappCapable ? Channel.WHATSAPP : dto.email ? Channel.EMAIL : Channel.SMS;
    const to = channel === Channel.EMAIL ? dto.email : dto.phone;
    if (!to) {
      return;
    }
    await this.communications
      .send(
        tenantId,
        {
          channel,
          contactId,
          to,
          subject: 'We received your immigration enquiry',
          body: intro,
          automated: true,
        },
        null,
      )
      .catch((error: Error) => this.logger.warn(`First touch failed: ${error.message}`));
  }

  /** Meta lead-ads webhook payload → leads. */
  async ingestMetaLeadgen(tenantId: string, payload: MetaWebhookPayload) {
    const results: string[] = [];
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const fields = change.value?.field_data ?? [];
        const read = (names: string[]): string | undefined => {
          const match = fields.find((field) => names.includes(field.name));
          return match?.values?.[0];
        };
        const fullName = read(['full_name', 'name']) ?? '';
        const [firstName, ...restName] = fullName.split(' ');
        const captured = await this.capture(tenantId, {
          firstName: read(['first_name']) ?? firstName ?? 'Unknown',
          lastName: read(['last_name']) ?? (restName.join(' ') || undefined),
          email: read(['email']),
          phone: read(['phone_number', 'phone']),
          leadSource: LeadSource.META_ADS,
          sourceDetail: change.value?.form_id ? `meta-form-${change.value.form_id}` : 'meta-ads',
          inquiry: read(['inquiry', 'message', 'what_are_you_interested_in']),
        });
        results.push(captured.contactId);
      }
    }
    return { received: true as const, leads: results.length };
  }

  /** Twilio WhatsApp inbound webhook → lead (or activity on an existing contact). */
  async ingestWhatsappInbound(tenantId: string, payload: Record<string, string>) {
    const phone = (payload.From ?? '').replace('whatsapp:', '');
    const body = payload.Body ?? '';
    if (!phone) {
      return { received: false as const };
    }
    const existing = await this.findExisting(tenantId, undefined, phone);
    if (existing) {
      await this.communications.recordInbound(tenantId, {
        channel: Channel.WHATSAPP,
        contactId: existing.id,
        from: phone,
        body,
      });
      return { received: true as const, contactId: existing.id, duplicate: true as const };
    }
    const captured = await this.capture(tenantId, {
      firstName: payload.ProfileName?.split(' ')[0] ?? 'WhatsApp',
      lastName: payload.ProfileName?.split(' ').slice(1).join(' ') || undefined,
      phone,
      leadSource: LeadSource.WHATSAPP,
      sourceDetail: 'whatsapp-inbound',
      inquiry: body,
    });
    return { received: true as const, ...captured };
  }

  private async findExisting(tenantId: string, email?: string, phone?: string) {
    const or: { email?: string; phone?: string }[] = [];
    if (email) {
      or.push({ email });
    }
    if (phone) {
      or.push({ phone });
    }
    if (!or.length) {
      return null;
    }
    return this.prisma.contact.findFirst({
      where: { tenantId, OR: or },
      select: { id: true, leadNumber: true },
    });
  }
}

export interface MetaWebhookPayload {
  entry?: {
    changes?: {
      value?: {
        form_id?: string;
        field_data?: { name: string; values?: string[] }[];
      };
    }[];
  }[];
}
