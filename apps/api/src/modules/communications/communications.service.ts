import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Channel, Direction, MessageStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ActivityService } from '../../common/audit/activity.service';
import { MessageTransport } from './providers/message-transport';

export interface SendMessageInput {
  channel: Channel;
  contactId?: string;
  caseId?: string;
  to?: string;
  subject?: string;
  body: string;
  automated?: boolean;
}

@Injectable()
export class CommunicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transport: MessageTransport,
    private readonly activity: ActivityService,
  ) {}

  async list(
    tenantId: string,
    filters: { contactId?: string; caseId?: string; channel?: Channel },
  ) {
    return this.prisma.forTenant(tenantId).communication.findMany({
      where: { contactId: filters.contactId, caseId: filters.caseId, channel: filters.channel },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { contact: { select: { id: true, firstName: true, lastName: true } } },
    });
  }

  async send(tenantId: string, input: SendMessageInput, actorId: string | null) {
    const db = this.prisma.forTenant(tenantId);
    let to = input.to;
    if (!to && input.contactId) {
      const contact = await db.contact.findFirst({ where: { id: input.contactId } });
      if (!contact) {
        throw new NotFoundException('Contact not found');
      }
      if (!contact.consentToContact) {
        throw new BadRequestException('Contact has withdrawn consent to be contacted');
      }
      to =
        input.channel === Channel.EMAIL
          ? (contact.email ?? undefined)
          : (contact.phone ?? undefined);
    }
    if (!to && input.channel !== Channel.PORTAL) {
      throw new BadRequestException('No destination address available for this channel');
    }

    const result =
      input.channel === Channel.PORTAL
        ? { externalId: `portal-${Date.now()}`, delivered: true, provider: 'internal' }
        : await this.transport.send({
            channel: input.channel,
            to: to as string,
            subject: input.subject,
            body: input.body,
          });

    const communication = await db.communication.create({
      data: {
        tenantId,
        channel: input.channel,
        direction: Direction.OUTBOUND,
        status: result.delivered ? MessageStatus.SENT : MessageStatus.FAILED,
        subject: input.subject,
        body: input.body,
        toAddress: to,
        externalId: result.externalId,
        automated: input.automated ?? false,
        contactId: input.contactId,
        caseId: input.caseId,
        sentAt: result.delivered ? new Date() : null,
      },
    });

    if (input.contactId) {
      await db.contact.update({
        where: { id: input.contactId },
        data: { lastActivityAt: new Date() },
      });
      await this.activity.log({
        tenantId,
        entityType: 'contact',
        entityId: input.contactId,
        action: 'message_sent',
        summary: `${input.channel} sent${input.subject ? `: ${input.subject}` : ''}`,
        actorId: input.automated ? null : actorId,
        actorLabel: input.automated ? 'Automation' : undefined,
      });
    }
    if (input.caseId) {
      await this.activity.log({
        tenantId,
        entityType: 'case',
        entityId: input.caseId,
        action: 'message_sent',
        summary: `${input.channel} sent${input.subject ? `: ${input.subject}` : ''}`,
        actorId: input.automated ? null : actorId,
        actorLabel: input.automated ? 'Automation' : undefined,
      });
    }
    return communication;
  }

  /** Inbound message arriving from an external channel (WhatsApp/SMS webhook). */
  async recordInbound(
    tenantId: string,
    input: { channel: Channel; contactId: string; from: string; body: string },
  ) {
    const communication = await this.prisma.forTenant(tenantId).communication.create({
      data: {
        tenantId,
        channel: input.channel,
        direction: Direction.INBOUND,
        status: MessageStatus.DELIVERED,
        fromAddress: input.from,
        body: input.body,
        contactId: input.contactId,
        sentAt: new Date(),
      },
    });
    await this.prisma
      .forTenant(tenantId)
      .contact.update({ where: { id: input.contactId }, data: { lastActivityAt: new Date() } });
    await this.activity.log({
      tenantId,
      entityType: 'contact',
      entityId: input.contactId,
      action: 'message_received',
      summary: `${input.channel} from ${input.from}: ${input.body.slice(0, 120)}`,
      actorId: null,
      actorLabel: 'Client',
    });
    return communication;
  }

  /** Inbound portal message from a client. */
  async receivePortalMessage(tenantId: string, contactId: string, body: string, caseId?: string) {
    const communication = await this.prisma.forTenant(tenantId).communication.create({
      data: {
        tenantId,
        channel: Channel.PORTAL,
        direction: Direction.INBOUND,
        status: MessageStatus.DELIVERED,
        body,
        contactId,
        caseId,
        sentAt: new Date(),
      },
    });
    await this.activity.log({
      tenantId,
      entityType: 'contact',
      entityId: contactId,
      action: 'message_received',
      summary: `Client portal message: ${body.slice(0, 120)}`,
      actorId: null,
      actorLabel: 'Client',
    });
    return communication;
  }
}
