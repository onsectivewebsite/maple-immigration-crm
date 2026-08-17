import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CallOutcome, ContactStatus, Direction, Role, TriggerType } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ActivityService } from '../../common/audit/activity.service';
import { DomainEventsService } from '../../common/events/domain-events.service';
import { TwilioClient } from './twilio.client';
import { ListCallsQuery, LogCallDto, PlaceCallDto } from './dto/calls.dto';

const OUTCOME_STATUS: Partial<Record<CallOutcome, ContactStatus>> = {
  CONNECTED: ContactStatus.CONTACTED,
  CALLBACK_REQUESTED: ContactStatus.CONTACTED,
  VOICEMAIL: ContactStatus.CONTACTED,
  CONSULTATION_BOOKED: ContactStatus.CONSULTATION_BOOKED,
  NOT_INTERESTED: ContactStatus.LOST,
};

/**
 * Click-to-call and call disposition for tele-callers. Only the tele-caller who
 * owns the lead (or a supervisor) may call it, which keeps the "assignment can't
 * change" rule meaningful.
 */
@Injectable()
export class CallsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly twilio: TwilioClient,
    private readonly activity: ActivityService,
    private readonly events: DomainEventsService,
  ) {}

  private canWorkLead(role: Role, userId: string, telecallerId: string | null): boolean {
    if (!telecallerId || telecallerId === userId) {
      return true;
    }
    const supervisors: Role[] = [Role.FIRM_OWNER, Role.LAWYER, Role.CASE_MANAGER, Role.SUPER_ADMIN];
    return supervisors.includes(role);
  }

  async list(tenantId: string, query: ListCallsQuery) {
    return this.prisma.forTenant(tenantId).callLog.findMany({
      where: { contactId: query.contactId, userId: query.userId },
      orderBy: { startedAt: 'desc' },
      take: Math.min(query.take ?? 50, 200),
      include: {
        user: { select: { id: true, firstName: true, lastName: true } },
        contact: { select: { id: true, firstName: true, lastName: true, leadNumber: true } },
      },
    });
  }

  async place(tenantId: string, dto: PlaceCallDto, actor: { id: string; role: Role }) {
    const db = this.prisma.forTenant(tenantId);
    const contact = await db.contact.findFirst({ where: { id: dto.contactId } });
    if (!contact) {
      throw new NotFoundException('Contact not found');
    }
    if (!contact.phone) {
      throw new BadRequestException('This lead has no phone number on file');
    }
    if (!this.canWorkLead(actor.role, actor.id, contact.telecallerId)) {
      throw new ForbiddenException('This lead belongs to another tele-caller');
    }
    const agent = await this.prisma.user.findFirstOrThrow({ where: { id: actor.id, tenantId } });
    const agentNumber = dto.agentNumber ?? agent.callerId ?? agent.phone;
    if (!agentNumber) {
      throw new BadRequestException('Add a phone number to your profile to place calls');
    }
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });

    const placed = await this.twilio.dial({
      agentNumber,
      leadNumber: contact.phone,
      from: tenant.twilioNumber ?? undefined,
    });

    const call = await db.callLog.create({
      data: {
        tenantId,
        contactId: contact.id,
        userId: actor.id,
        direction: Direction.OUTBOUND,
        fromNumber: tenant.twilioNumber ?? agentNumber,
        toNumber: contact.phone,
        providerCallId: placed.providerCallId,
        status: placed.status,
      },
    });
    await db.contact.update({ where: { id: contact.id }, data: { lastActivityAt: new Date() } });
    await this.activity.log({
      tenantId,
      entityType: 'contact',
      entityId: contact.id,
      action: 'call_placed',
      summary: `Call placed to ${contact.phone}${placed.simulated ? ' (simulated — Twilio not configured)' : ''}`,
      actorId: actor.id,
    });
    return { ...call, simulated: placed.simulated };
  }

  /** Disposition a call: outcome, notes and the follow-up that keeps the lead warm. */
  async log(tenantId: string, dto: LogCallDto, actor: { id: string; role: Role }) {
    const db = this.prisma.forTenant(tenantId);
    const contact = await db.contact.findFirst({ where: { id: dto.contactId } });
    if (!contact) {
      throw new NotFoundException('Contact not found');
    }
    if (!this.canWorkLead(actor.role, actor.id, contact.telecallerId)) {
      throw new ForbiddenException('This lead belongs to another tele-caller');
    }

    const call = await db.callLog.create({
      data: {
        tenantId,
        contactId: contact.id,
        userId: actor.id,
        direction: Direction.OUTBOUND,
        toNumber: contact.phone ?? 'unknown',
        status: 'completed',
        outcome: dto.outcome,
        durationSeconds: dto.durationSeconds ?? 0,
        notes: dto.notes,
        followUpAt: dto.followUpAt ? new Date(dto.followUpAt) : undefined,
        endedAt: new Date(),
      },
    });

    const nextStatus = dto.outcome ? OUTCOME_STATUS[dto.outcome] : undefined;
    await db.contact.update({
      where: { id: contact.id },
      data: { lastActivityAt: new Date(), status: nextStatus },
    });
    await this.activity.log({
      tenantId,
      entityType: 'contact',
      entityId: contact.id,
      action: 'call_logged',
      summary: `Call ${dto.outcome ?? 'logged'}${dto.durationSeconds ? ` (${dto.durationSeconds}s)` : ''}${dto.notes ? `: ${dto.notes.slice(0, 140)}` : ''}`,
      actorId: actor.id,
    });

    if (dto.followUpAt) {
      await db.task.create({
        data: {
          tenantId,
          contactId: contact.id,
          title: `Follow-up call: ${contact.firstName} ${contact.lastName}`,
          description: dto.notes,
          dueAt: new Date(dto.followUpAt),
          assignedToId: contact.telecallerId ?? actor.id,
          createdById: actor.id,
        },
      });
    }

    this.events.emit({
      tenantId,
      type: TriggerType.CALL_LOGGED,
      payload: {
        contactId: contact.id,
        leadNumber: contact.leadNumber,
        contactName: `${contact.firstName} ${contact.lastName}`,
        email: contact.email,
        phone: contact.phone,
        outcome: dto.outcome ?? null,
      },
      actorId: actor.id,
    });
    return call;
  }

  /** Twilio status webhook: keeps duration/recording data on the call record. */
  async recordProviderStatus(payload: Record<string, string>) {
    const sid = payload.CallSid;
    if (!sid) {
      return { received: false as const };
    }
    const existing = await this.prisma.callLog.findUnique({ where: { providerCallId: sid } });
    if (!existing) {
      return { received: false as const };
    }
    await this.prisma.callLog.update({
      where: { providerCallId: sid },
      data: {
        status: payload.CallStatus ?? existing.status,
        durationSeconds: Number(payload.CallDuration ?? existing.durationSeconds),
        recordingUrl: payload.RecordingUrl ?? existing.recordingUrl,
        endedAt: payload.CallStatus === 'completed' ? new Date() : existing.endedAt,
      },
    });
    return { received: true as const };
  }

  /** Call volume, connect rate and per-caller productivity for the calls console. */
  async stats(tenantId: string, since: Date) {
    const where = { tenantId, startedAt: { gte: since } };
    const [grouped, byOutcomeRaw, totalCalls, connected] = await Promise.all([
      this.prisma.callLog.groupBy({
        by: ['userId'],
        where,
        _count: { _all: true },
        _sum: { durationSeconds: true },
      }),
      this.prisma.callLog.groupBy({ by: ['outcome'], where, _count: { _all: true } }),
      this.prisma.callLog.count({ where }),
      this.prisma.callLog.count({
        where: {
          ...where,
          outcome: { in: [CallOutcome.CONNECTED, CallOutcome.CONSULTATION_BOOKED] },
        },
      }),
    ]);
    const users = await this.prisma.user.findMany({
      where: { tenantId, id: { in: grouped.map((row) => row.userId ?? '') } },
      select: { id: true, firstName: true, lastName: true, role: true },
    });
    const byAgent = grouped.map((row) => {
      const user = users.find((candidate) => candidate.id === row.userId);
      return {
        id: row.userId,
        name: user ? `${user.firstName} ${user.lastName}` : 'Unknown',
        role: user?.role ?? null,
        calls: row._count._all,
        talkTimeSeconds: row._sum.durationSeconds ?? 0,
      };
    });
    const byOutcome = byOutcomeRaw
      .map((row) => ({ outcome: row.outcome, count: row._count._all }))
      .sort((a, b) => b.count - a.count);
    return { totalCalls, connected, byOutcome, byAgent };
  }
}
