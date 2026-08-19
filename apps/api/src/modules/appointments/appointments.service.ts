import { Injectable } from '@nestjs/common';
import {
  AppointmentStatus,
  Channel,
  ConsultationType,
  ContactStatus,
  PaymentStatus,
  TriggerType,
} from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ActivityService } from '../../common/audit/activity.service';
import { DomainEventsService } from '../../common/events/domain-events.service';
import { CommunicationsService } from '../communications/communications.service';
import { CreateAppointmentDto, UpdateAppointmentDto } from './dto/appointments.dto';

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly events: DomainEventsService,
    private readonly communications: CommunicationsService,
  ) {}

  async list(
    tenantId: string,
    filters: { from?: string; to?: string; hostId?: string; contactId?: string },
  ) {
    return this.prisma.forTenant(tenantId).appointment.findMany({
      where: {
        hostId: filters.hostId,
        contactId: filters.contactId,
        startsAt: {
          gte: filters.from ? new Date(filters.from) : undefined,
          lte: filters.to ? new Date(filters.to) : undefined,
        },
      },
      orderBy: { startsAt: 'asc' },
      include: {
        contact: { select: { id: true, firstName: true, lastName: true, email: true } },
        host: { select: { id: true, firstName: true, lastName: true } },
        case: { select: { id: true, fileNumber: true } },
      },
    });
  }

  /** Free slots for a host: 30-minute grid, 09:00–17:00 local, excluding booked time. */
  async availability(tenantId: string, hostId: string, date: string) {
    const dayStart = new Date(`${date}T09:00:00`);
    const dayEnd = new Date(`${date}T17:00:00`);
    const booked = await this.prisma.forTenant(tenantId).appointment.findMany({
      where: {
        hostId,
        status: AppointmentStatus.SCHEDULED,
        startsAt: { gte: new Date(`${date}T00:00:00`), lte: new Date(`${date}T23:59:59`) },
      },
      select: { startsAt: true, endsAt: true },
    });
    const slots: { startsAt: string; endsAt: string }[] = [];
    for (let cursor = dayStart.getTime(); cursor < dayEnd.getTime(); cursor += 30 * 60_000) {
      const start = new Date(cursor);
      const end = new Date(cursor + 30 * 60_000);
      const overlaps = booked.some(
        (appointment) => start < appointment.endsAt && end > appointment.startsAt,
      );
      if (!overlaps) {
        slots.push({ startsAt: start.toISOString(), endsAt: end.toISOString() });
      }
    }
    return slots;
  }

  async create(tenantId: string, dto: CreateAppointmentDto, actorId: string | null) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const consultationType = dto.consultationType ?? ConsultationType.FREE;
    const feeCents =
      consultationType === ConsultationType.PAID
        ? (dto.feeCents ?? tenant.consultationFeeCents)
        : 0;
    const appointment = await this.prisma.forTenant(tenantId).appointment.create({
      data: {
        tenantId,
        consultationType,
        feeCents,
        paymentStatus:
          consultationType === ConsultationType.PAID
            ? PaymentStatus.PENDING
            : PaymentStatus.NOT_REQUIRED,
        title: dto.title,
        startsAt: new Date(dto.startsAt),
        endsAt: new Date(dto.endsAt),
        timezone: dto.timezone ?? 'America/Toronto',
        location: dto.location,
        meetingUrl: dto.meetingUrl ?? `https://meet.jit.si/maple-${randomUUID().slice(0, 12)}`,
        hostId: dto.hostId ?? actorId,
        contactId: dto.contactId,
        caseId: dto.caseId,
      },
      include: { contact: true },
    });

    if (appointment.contactId) {
      await this.activity.log({
        tenantId,
        entityType: 'contact',
        entityId: appointment.contactId,
        action: 'appointment_scheduled',
        summary: `${appointment.title} on ${appointment.startsAt.toISOString().slice(0, 16).replace('T', ' ')}${
          appointment.consultationType === ConsultationType.PAID
            ? ` (paid consultation, ${(appointment.feeCents / 100).toFixed(2)} CAD)`
            : ' (free consultation)'
        }`,
        actorId,
      });
      await this.prisma.forTenant(tenantId).contact.update({
        where: { id: appointment.contactId },
        data: { status: ContactStatus.CONSULTATION_BOOKED, lastActivityAt: new Date() },
      });
      if (appointment.contact?.email) {
        await this.communications.send(
          tenantId,
          {
            channel: Channel.EMAIL,
            contactId: appointment.contactId,
            caseId: appointment.caseId ?? undefined,
            subject: `Confirmed: ${appointment.title}`,
            body: `Your appointment is confirmed for ${appointment.startsAt.toUTCString()}.\n\nJoin here: ${appointment.meetingUrl}${
              appointment.consultationType === ConsultationType.PAID
                ? `\n\nConsultation fee: ${(appointment.feeCents / 100).toFixed(2)} CAD, payable before the appointment.`
                : ''
            }`,
            automated: true,
          },
          actorId,
        );
      }
      this.events.emit({
        tenantId,
        type: TriggerType.APPOINTMENT_BOOKED,
        payload: {
          appointmentId: appointment.id,
          contactId: appointment.contactId,
          contactName: appointment.contact
            ? `${appointment.contact.firstName} ${appointment.contact.lastName}`
            : null,
          email: appointment.contact?.email ?? null,
          phone: appointment.contact?.phone ?? null,
          startsAt: appointment.startsAt.toISOString(),
          consultationType: appointment.consultationType,
          feeCents: appointment.feeCents,
        },
        actorId,
      });
    }
    return appointment;
  }

  async update(tenantId: string, id: string, dto: UpdateAppointmentDto) {
    return this.prisma.forTenant(tenantId).appointment.update({
      where: { id },
      data: {
        ...dto,
        startsAt: dto.startsAt ? new Date(dto.startsAt) : undefined,
        endsAt: dto.endsAt ? new Date(dto.endsAt) : undefined,
      },
    });
  }

  /** Marks a paid consultation as settled (front desk / online payment reference). */
  async markPaid(tenantId: string, id: string, paymentRef?: string) {
    return this.prisma.forTenant(tenantId).appointment.update({
      where: { id },
      data: { paymentStatus: PaymentStatus.PAID, paidAt: new Date(), paymentRef },
    });
  }

  async cancel(tenantId: string, id: string) {
    return this.prisma
      .forTenant(tenantId)
      .appointment.update({ where: { id }, data: { status: AppointmentStatus.CANCELED } });
  }
}
