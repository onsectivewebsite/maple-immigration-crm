import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Channel,
  ContactStatus,
  ContactType,
  FilingStage,
  RetainerStatus,
  Role,
  TriggerType,
  UserStatus,
} from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { NumberingService } from '../../common/numbering/numbering.service';
import { ActivityService } from '../../common/audit/activity.service';
import { DomainEventsService } from '../../common/events/domain-events.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CommunicationsService } from '../communications/communications.service';
import { CasesService } from '../cases/cases.service';
import { CreateRetainerDto, SignRetainerDto } from './dto/retainers.dto';
import { buildRetainerBody } from './retainer-template';

/**
 * Retainer lifecycle: drafted by the consultant, e-mailed to the client with a
 * tokenised signing link, and on signature the file is opened automatically and
 * handed to a filing manager for document collection and follow-up.
 */
@Injectable()
export class RetainersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numbering: NumberingService,
    private readonly activity: ActivityService,
    private readonly events: DomainEventsService,
    private readonly notifications: NotificationsService,
    private readonly communications: CommunicationsService,
    private readonly cases: CasesService,
    private readonly config: ConfigService,
  ) {}

  async list(tenantId: string, contactId?: string) {
    return this.prisma.forTenant(tenantId).retainer.findMany({
      where: { contactId },
      orderBy: { createdAt: 'desc' },
      include: {
        contact: {
          select: { id: true, firstName: true, lastName: true, leadNumber: true, email: true },
        },
        case: { select: { id: true, fileNumber: true } },
      },
    });
  }

  async get(tenantId: string, id: string) {
    const retainer = await this.prisma.forTenant(tenantId).retainer.findFirst({
      where: { id },
      include: { contact: true, case: true },
    });
    if (!retainer) {
      throw new NotFoundException('Retainer not found');
    }
    return retainer;
  }

  async create(tenantId: string, dto: CreateRetainerDto, actorId: string | null) {
    const db = this.prisma.forTenant(tenantId);
    const contact = await db.contact.findFirst({ where: { id: dto.contactId } });
    if (!contact) {
      throw new NotFoundException('Contact not found');
    }
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const feeCents = dto.feeCents ?? 0;

    return db.retainer.create({
      data: {
        tenantId,
        contactId: contact.id,
        caseType: dto.caseType,
        feeCents,
        body:
          dto.body ??
          buildRetainerBody({
            firmName: tenant.name,
            clientName: `${contact.firstName} ${contact.lastName}`,
            caseType: dto.caseType,
            feeCents,
          }),
        signToken: randomBytes(32).toString('hex'),
        expiresAt: new Date(Date.now() + (dto.expiresInDays ?? 30) * 24 * 60 * 60 * 1000),
        createdById: actorId,
      },
    });
  }

  /** Emails the signing link to the client and moves the lead to RETAINER_SENT. */
  async send(tenantId: string, id: string, actorId: string | null) {
    const db = this.prisma.forTenant(tenantId);
    const retainer = await db.retainer.findFirst({ where: { id }, include: { contact: true } });
    if (!retainer) {
      throw new NotFoundException('Retainer not found');
    }
    if (retainer.status === RetainerStatus.SIGNED) {
      throw new BadRequestException('This retainer is already signed');
    }
    if (!retainer.contact.email) {
      throw new BadRequestException('Client has no email address on file');
    }
    const link = this.signUrl(retainer.signToken);

    await this.communications.send(
      tenantId,
      {
        channel: Channel.EMAIL,
        contactId: retainer.contactId,
        to: retainer.contact.email,
        subject: 'Your retainer agreement is ready to sign',
        body: `Hello ${retainer.contact.firstName},\n\nYour retainer agreement is ready. Please review and sign it here:\n${link}\n\nOnce signed we will open your file and send you the document checklist.\n\nThank you.`,
        automated: true,
      },
      actorId,
    );

    const updated = await db.retainer.update({
      where: { id },
      data: { status: RetainerStatus.SENT, sentAt: new Date() },
    });
    await db.contact.update({
      where: { id: retainer.contactId },
      data: { status: ContactStatus.RETAINER_SENT, lastActivityAt: new Date() },
    });
    await this.activity.log({
      tenantId,
      entityType: 'contact',
      entityId: retainer.contactId,
      action: 'retainer_sent',
      summary: 'Retainer agreement emailed for e-signature',
      actorId,
    });
    this.events.emit({
      tenantId,
      type: TriggerType.RETAINER_SENT,
      payload: {
        contactId: retainer.contactId,
        retainerId: retainer.id,
        contactName: `${retainer.contact.firstName} ${retainer.contact.lastName}`,
        email: retainer.contact.email,
      },
      actorId,
    });
    return { ...updated, signUrl: link };
  }

  /** Public: the client opening their signing link. */
  async viewByToken(token: string) {
    const retainer = await this.prisma.retainer.findUnique({
      where: { signToken: token },
      include: {
        contact: { select: { firstName: true, lastName: true, email: true } },
        tenant: { select: { name: true, logoUrl: true, primaryColor: true } },
      },
    });
    if (!retainer) {
      throw new NotFoundException('Retainer not found');
    }
    if (
      retainer.expiresAt &&
      retainer.expiresAt < new Date() &&
      retainer.status !== RetainerStatus.SIGNED
    ) {
      await this.prisma.retainer.update({
        where: { id: retainer.id },
        data: { status: RetainerStatus.EXPIRED },
      });
      throw new BadRequestException('This signing link has expired — please contact the firm');
    }
    if (retainer.status === RetainerStatus.SENT) {
      await this.prisma.retainer.update({
        where: { id: retainer.id },
        data: { status: RetainerStatus.VIEWED, viewedAt: new Date() },
      });
    }
    return {
      firm: retainer.tenant,
      client: retainer.contact,
      caseType: retainer.caseType,
      feeCents: retainer.feeCents,
      currency: retainer.currency,
      body: retainer.body,
      status: retainer.status,
      signedAt: retainer.signedAt,
    };
  }

  /**
   * Public: client signs. This is the pipeline hinge — it converts the lead to a
   * client, opens the case with its checklist, assigns the least-loaded filing
   * manager and notifies the team.
   */
  async signByToken(token: string, dto: SignRetainerDto, ip?: string) {
    const retainer = await this.prisma.retainer.findUnique({
      where: { signToken: token },
      include: { contact: true },
    });
    if (!retainer) {
      throw new NotFoundException('Retainer not found');
    }
    if (retainer.status === RetainerStatus.SIGNED) {
      throw new BadRequestException('This retainer is already signed');
    }
    const tenantId = retainer.tenantId;

    await this.prisma.retainer.update({
      where: { id: retainer.id },
      data: {
        status: RetainerStatus.SIGNED,
        signedAt: new Date(),
        signerName: dto.signerName,
        signerIp: ip,
      },
    });

    const clientNumber =
      retainer.contact.clientNumber ?? (await this.numbering.clientNumber(tenantId));
    await this.prisma.contact.update({
      where: { id: retainer.contactId },
      data: {
        type: ContactType.CLIENT,
        status: ContactStatus.RETAINER_SIGNED,
        clientNumber,
        lastActivityAt: new Date(),
      },
    });

    const filingManager = await this.pickFilingManager(tenantId);
    const created = await this.cases.create(
      tenantId,
      {
        contactId: retainer.contactId,
        caseType: retainer.caseType,
        feeQuotedCents: retainer.feeCents,
        assignedToId: filingManager?.id,
        applyTemplate: true,
      },
      null,
    );
    const openedCase = await this.prisma.case.update({
      where: { id: created.id },
      data: {
        filingManagerId: filingManager?.id,
        filingStage: FilingStage.DOCUMENT_COLLECTION,
        officeId: retainer.contact.officeId,
      },
    });
    await this.prisma.retainer.update({
      where: { id: retainer.id },
      data: { caseId: openedCase.id },
    });

    await this.activity.log({
      tenantId,
      entityType: 'contact',
      entityId: retainer.contactId,
      action: 'retainer_signed',
      summary: `Retainer signed by ${dto.signerName} — client ${clientNumber}, file ${openedCase.fileNumber} opened`,
      actorId: null,
      actorLabel: 'Client portal',
    });
    if (filingManager) {
      await this.notifications.create({
        tenantId,
        userId: filingManager.id,
        type: 'FILING_ASSIGNED',
        title: `New file to prepare: ${openedCase.fileNumber}`,
        body: `${retainer.contact.firstName} ${retainer.contact.lastName} signed their retainer. Start document collection.`,
        link: `/cases/${openedCase.id}`,
      });
    }
    await this.notifications.notifyRoles(tenantId, [Role.FIRM_OWNER, Role.LAWYER], {
      type: 'RETAINER_SIGNED',
      title: `Retainer signed — ${retainer.contact.firstName} ${retainer.contact.lastName}`,
      body: `File ${openedCase.fileNumber} opened${filingManager ? ` and assigned to ${filingManager.firstName} ${filingManager.lastName}` : ''}.`,
      link: `/cases/${openedCase.id}`,
    });

    this.events.emit({
      tenantId,
      type: TriggerType.RETAINER_SIGNED,
      payload: {
        contactId: retainer.contactId,
        caseId: openedCase.id,
        fileNumber: openedCase.fileNumber,
        clientNumber,
        contactName: `${retainer.contact.firstName} ${retainer.contact.lastName}`,
        email: retainer.contact.email,
        caseType: retainer.caseType,
      },
      actorId: null,
    });

    return {
      signed: true as const,
      clientNumber,
      fileNumber: openedCase.fileNumber,
      caseId: openedCase.id,
    };
  }

  private async pickFilingManager(tenantId: string) {
    const candidates = await this.prisma.user.findMany({
      where: {
        tenantId,
        status: UserStatus.ACTIVE,
        role: { in: [Role.FILING_MANAGER, Role.CASE_MANAGER, Role.LAWYER, Role.FIRM_OWNER] },
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        role: true,
        _count: { select: { filingCases: true } },
      },
      orderBy: { role: 'asc' },
    });
    if (!candidates.length) {
      return null;
    }
    // Prefer dedicated filing managers, then whoever has the lightest load.
    const preferred = candidates.filter((user) => user.role === Role.FILING_MANAGER);
    const pool = preferred.length ? preferred : candidates;
    return pool.reduce((least, candidate) =>
      candidate._count.filingCases < least._count.filingCases ? candidate : least,
    );
  }

  private signUrl(token: string): string {
    const origin = this.config.get<string>('webOrigin') ?? 'http://localhost:3000';
    return `${origin}/retainer/${token}`;
  }
}
