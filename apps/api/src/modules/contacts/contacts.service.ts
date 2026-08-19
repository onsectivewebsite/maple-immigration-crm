import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ContactStatus, ContactType, Prisma, Role, TriggerType, UserStatus } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { NumberingService } from '../../common/numbering/numbering.service';
import { ActivityService } from '../../common/audit/activity.service';
import { DomainEventsService } from '../../common/events/domain-events.service';
import { AuthService } from '../auth/auth.service';
import {
  CreateContactDto,
  CreateFamilyMemberDto,
  CreateNoteDto,
  ListContactsQuery,
  UpdateContactDto,
} from './dto/contacts.dto';

const CONTACT_LIST_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  type: true,
  status: true,
  score: true,
  source: true,
  segment: true,
  countryOfCitizenship: true,
  leadSource: true,
  leadNumber: true,
  clientNumber: true,
  lastActivityAt: true,
  assignedAt: true,
  createdAt: true,
  telecaller: { select: { id: true, firstName: true, lastName: true } },
  office: { select: { id: true, name: true } },
  owner: { select: { id: true, firstName: true, lastName: true } },
  tags: { select: { id: true, name: true, color: true } },
  _count: { select: { cases: true } },
} as const;

@Injectable()
export class ContactsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly events: DomainEventsService,
    private readonly numbering: NumberingService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async list(tenantId: string, query: ListContactsQuery) {
    const db = this.prisma.forTenant(tenantId);
    const where: Prisma.ContactWhereInput = {
      type: query.type,
      status: query.status,
      ownerId: query.ownerId,
      telecallerId: query.telecallerId,
      officeId: query.officeId,
      leadSource: query.leadSource,
      tags: query.tag ? { some: { name: query.tag } } : undefined,
      OR: query.search
        ? [
            { firstName: { contains: query.search, mode: 'insensitive' } },
            { lastName: { contains: query.search, mode: 'insensitive' } },
            { email: { contains: query.search, mode: 'insensitive' } },
            { phone: { contains: query.search } },
            { uciNumber: { contains: query.search } },
            { leadNumber: { contains: query.search, mode: 'insensitive' } },
            { clientNumber: { contains: query.search, mode: 'insensitive' } },
          ]
        : undefined,
    };
    const [items, total] = await Promise.all([
      db.contact.findMany({
        where,
        select: CONTACT_LIST_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: query.skip ?? 0,
        take: query.take ?? 25,
      }),
      db.contact.count({ where }),
    ]);
    return { items, total };
  }

  async get(tenantId: string, id: string) {
    const contact = await this.prisma.forTenant(tenantId).contact.findFirst({
      where: { id },
      include: {
        owner: { select: { id: true, firstName: true, lastName: true } },
        telecaller: { select: { id: true, firstName: true, lastName: true, email: true } },
        office: { select: { id: true, name: true } },
        tags: true,
        familyMembers: { orderBy: { createdAt: 'asc' } },
        cases: {
          select: {
            id: true,
            fileNumber: true,
            caseType: true,
            status: true,
            priority: true,
            riskLevel: true,
            targetDecisionAt: true,
            assignedTo: { select: { id: true, firstName: true, lastName: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
        notes: {
          orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
          take: 20,
          include: { author: { select: { firstName: true, lastName: true } } },
        },
        documents: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: {
            id: true,
            name: true,
            category: true,
            createdAt: true,
            expiresAt: true,
            version: true,
          },
        },
        communications: { orderBy: { createdAt: 'desc' }, take: 20 },
        appointments: { orderBy: { startsAt: 'desc' }, take: 10 },
        portalUser: { select: { id: true, email: true, status: true, lastLoginAt: true } },
      },
    });
    if (!contact) {
      throw new NotFoundException('Contact not found');
    }
    const timeline = await this.activity.timeline(tenantId, 'contact', id);
    return { ...contact, timeline };
  }

  async create(tenantId: string, dto: CreateContactDto, actorId: string | null) {
    const { tags, inquiry, ...rest } = dto;
    const db = this.prisma.forTenant(tenantId);
    const isClient = (dto.type ?? ContactType.LEAD) === ContactType.CLIENT;
    const contact = await this.numbering.withNumbers(
      tenantId,
      { client: isClient },
      (leadNumber, clientNumber) =>
        db.contact.create({
          data: {
            ...rest,
            tenantId,
            dateOfBirth: rest.dateOfBirth ? new Date(rest.dateOfBirth) : undefined,
            intakeAnswers: inquiry ? { inquiry } : undefined,
            leadNumber,
            clientNumber,
            assignedAt: dto.telecallerId ? new Date() : undefined,
            lastActivityAt: new Date(),
            tags: tags?.length
              ? {
                  connectOrCreate: tags.map((name) => ({
                    where: { tenantId_name: { tenantId, name } },
                    create: { tenantId, name },
                  })),
                }
              : undefined,
          },
          include: { tags: true },
        }),
    );

    await this.activity.log({
      tenantId,
      entityType: 'contact',
      entityId: contact.id,
      action: 'created',
      summary: `${contact.type === ContactType.LEAD ? 'Lead' : 'Contact'} ${contact.leadNumber} — ${contact.firstName} ${contact.lastName} created`,
      actorId,
      metadata: { source: contact.source ?? 'manual', leadSource: contact.leadSource },
    });

    if (contact.type === ContactType.LEAD) {
      this.events.emit({
        tenantId,
        type: TriggerType.LEAD_CREATED,
        payload: {
          contactId: contact.id,
          leadNumber: contact.leadNumber,
          contactName: `${contact.firstName} ${contact.lastName}`,
          email: contact.email,
          phone: contact.phone,
          source: contact.source,
          leadSource: contact.leadSource,
          inquiry: inquiry ?? null,
        },
        actorId,
      });
    }
    return contact;
  }

  async update(tenantId: string, id: string, dto: UpdateContactDto, actorId: string | null) {
    const db = this.prisma.forTenant(tenantId);
    const before = await db.contact.findFirst({ where: { id } });
    if (!before) {
      throw new NotFoundException('Contact not found');
    }
    const { tags, inquiry, telecallerId, ...rest } = dto;
    if (telecallerId && telecallerId !== before.telecallerId) {
      throw new ConflictException(
        'Tele-caller ownership is locked; use POST /contacts/:id/assign to set it once',
      );
    }
    const becomingClient =
      rest.type === ContactType.CLIENT &&
      before.type !== ContactType.CLIENT &&
      !before.clientNumber;
    const contact = await db.contact.update({
      where: { id },
      data: {
        ...rest,
        clientNumber: becomingClient ? await this.numbering.clientNumber(tenantId) : undefined,
        dateOfBirth: rest.dateOfBirth ? new Date(rest.dateOfBirth) : undefined,
        lastActivityAt: new Date(),
        tags: tags
          ? {
              set: [],
              connectOrCreate: tags.map((name) => ({
                where: { tenantId_name: { tenantId, name } },
                create: { tenantId, name },
              })),
            }
          : undefined,
      },
      include: { tags: true },
    });

    if (dto.status && dto.status !== before.status) {
      await this.activity.log({
        tenantId,
        entityType: 'contact',
        entityId: id,
        action: 'status_changed',
        summary: `Status changed ${before.status} → ${dto.status}`,
        actorId,
      });
      this.events.emit({
        tenantId,
        type: TriggerType.CONTACT_STATUS_CHANGED,
        payload: {
          contactId: id,
          contactName: `${contact.firstName} ${contact.lastName}`,
          email: contact.email,
          fromStatus: before.status,
          toStatus: dto.status,
        },
        actorId,
      });
      if (dto.status === ContactStatus.RETAINER_SIGNED) {
        this.events.emit({
          tenantId,
          type: TriggerType.RETAINER_SIGNED,
          payload: {
            contactId: id,
            contactName: `${contact.firstName} ${contact.lastName}`,
            email: contact.email,
          },
          actorId,
        });
      }
    } else {
      await this.activity.log({
        tenantId,
        entityType: 'contact',
        entityId: id,
        action: 'updated',
        summary: 'Contact details updated',
        actorId,
      });
    }
    return contact;
  }

  async remove(tenantId: string, id: string) {
    await this.prisma.forTenant(tenantId).contact.delete({ where: { id } });
    return { success: true as const };
  }

  async convertToClient(tenantId: string, id: string, actorId: string | null) {
    return this.update(
      tenantId,
      id,
      { type: ContactType.CLIENT, status: ContactStatus.ACTIVE } as UpdateContactDto,
      actorId,
    );
  }

  /**
   * Assigns the lead to a tele-caller. Ownership is deliberately one-way: once a
   * lead is assigned it stays with that caller, so nobody can poach a warm lead
   * or hide a bad follow-up by moving the record.
   */
  async assignTelecaller(
    tenantId: string,
    id: string,
    telecallerId: string,
    actorId: string | null,
  ) {
    const db = this.prisma.forTenant(tenantId);
    const contact = await db.contact.findFirst({ where: { id } });
    if (!contact) {
      throw new NotFoundException('Contact not found');
    }
    if (contact.telecallerId) {
      if (contact.telecallerId === telecallerId) {
        return contact;
      }
      throw new ConflictException('This lead is already assigned and cannot be reassigned');
    }
    const telecaller = await this.prisma.user.findFirst({
      where: { id: telecallerId, tenantId, status: UserStatus.ACTIVE },
    });
    if (!telecaller) {
      throw new NotFoundException('Tele-caller not found');
    }
    const updated = await db.contact.update({
      where: { id },
      data: {
        telecallerId,
        assignedAt: new Date(),
        officeId: contact.officeId ?? telecaller.officeId,
      },
    });
    await this.activity.log({
      tenantId,
      entityType: 'contact',
      entityId: id,
      action: 'lead_assigned',
      summary:
        `Lead ${contact.leadNumber ?? ''} assigned to ${telecaller.firstName} ${telecaller.lastName}`.trim(),
      actorId,
    });
    this.events.emit({
      tenantId,
      type: TriggerType.LEAD_ASSIGNED,
      payload: {
        contactId: id,
        leadNumber: contact.leadNumber,
        contactName: `${contact.firstName} ${contact.lastName}`,
        email: contact.email,
        phone: contact.phone,
        telecallerId,
        telecallerName: `${telecaller.firstName} ${telecaller.lastName}`,
      },
      actorId,
    });
    return updated;
  }

  /**
   * Round-robins an unassigned lead across active tele-callers, preferring the
   * caller with the fewest open leads so the queue stays even.
   */
  async autoAssignTelecaller(tenantId: string, id: string, actorId: string | null) {
    const callers = await this.prisma.user.findMany({
      where: {
        tenantId,
        status: UserStatus.ACTIVE,
        role: { in: [Role.TELECALLER, Role.ASSISTANT] },
      },
      select: { id: true, _count: { select: { assignedLeads: true } } },
    });
    if (!callers.length) {
      throw new BadRequestException('No active tele-callers to assign this lead to');
    }
    const target = callers.reduce((least, candidate) =>
      candidate._count.assignedLeads < least._count.assignedLeads ? candidate : least,
    );
    return this.assignTelecaller(tenantId, id, target.id, actorId);
  }

  async addFamilyMember(tenantId: string, contactId: string, dto: CreateFamilyMemberDto) {
    const db = this.prisma.forTenant(tenantId);
    const contact = await db.contact.findFirst({ where: { id: contactId } });
    if (!contact) {
      throw new NotFoundException('Contact not found');
    }
    return db.familyMember.create({
      data: {
        tenantId,
        contactId,
        ...dto,
        dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : undefined,
      },
    });
  }

  async removeFamilyMember(tenantId: string, id: string) {
    await this.prisma.forTenant(tenantId).familyMember.delete({ where: { id } });
    return { success: true as const };
  }

  async addNote(tenantId: string, contactId: string, dto: CreateNoteDto, actorId: string | null) {
    const db = this.prisma.forTenant(tenantId);
    const note = await db.note.create({
      data: {
        tenantId,
        contactId,
        caseId: dto.caseId,
        body: dto.body,
        pinned: dto.pinned ?? false,
        authorId: actorId,
      },
      include: { author: { select: { firstName: true, lastName: true } } },
    });
    await db.contact.update({ where: { id: contactId }, data: { lastActivityAt: new Date() } });
    await this.activity.log({
      tenantId,
      entityType: 'contact',
      entityId: contactId,
      action: 'note_added',
      summary: dto.body.slice(0, 140),
      actorId,
    });
    return note;
  }

  async timeline(tenantId: string, contactId: string) {
    return this.activity.timeline(tenantId, 'contact', contactId, 100);
  }

  async segments(tenantId: string) {
    const db = this.prisma.forTenant(tenantId);
    const [byStatus, byType, bySource, tags] = await Promise.all([
      db.contact.groupBy({ by: ['status'], _count: { _all: true } }),
      db.contact.groupBy({ by: ['type'], _count: { _all: true } }),
      db.contact.groupBy({ by: ['source'], _count: { _all: true } }),
      db.tag.findMany({ include: { _count: { select: { contacts: true } } } }),
    ]);
    return { byStatus, byType, bySource, tags };
  }

  /** Creates (or re-invites) a CLIENT portal login bound to this contact. */
  async invitePortalUser(tenantId: string, contactId: string, email?: string) {
    const contact = await this.prisma.forTenant(tenantId).contact.findFirst({
      where: { id: contactId },
      include: { portalUser: true },
    });
    if (!contact) {
      throw new NotFoundException('Contact not found');
    }
    const portalEmail = (email ?? contact.email)?.toLowerCase();
    if (!portalEmail) {
      throw new BadRequestException('Contact has no email address for portal access');
    }

    const user =
      contact.portalUser ??
      (await this.prisma.user.create({
        data: {
          tenantId,
          contactId,
          email: portalEmail,
          firstName: contact.firstName,
          lastName: contact.lastName,
          role: Role.CLIENT,
          status: UserStatus.INVITED,
          passwordHash: await AuthService.hashPassword(randomBytes(24).toString('hex')),
        },
      }));

    const inviteToken = await this.jwt.signAsync(
      { sub: user.id, tid: tenantId, typ: 'invite' },
      { expiresIn: '14d' },
    );
    await this.activity.log({
      tenantId,
      entityType: 'contact',
      entityId: contactId,
      action: 'portal_invited',
      summary: `Client portal invitation sent to ${portalEmail}`,
    });
    const origin = this.config.get<string>('webOrigin') ?? 'http://localhost:3000';
    return {
      userId: user.id,
      email: portalEmail,
      inviteToken,
      inviteUrl: `${origin}/invite/${inviteToken}`,
    };
  }

  /** PIPEDA subject-access export. */
  async exportContact(tenantId: string, id: string) {
    const contact = await this.get(tenantId, id);
    return {
      exportedAt: new Date().toISOString(),
      contact,
      notice:
        'Personal information export produced under PIPEDA access rights. Handle according to firm confidentiality obligations.',
    };
  }
}
