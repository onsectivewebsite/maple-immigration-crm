import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { TaskStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { isRequirementSatisfied } from '../cases/requirement-status';
import { DocumentsService } from '../documents/documents.service';
import { CommunicationsService } from '../communications/communications.service';

/**
 * Client-facing surface. Every query is filtered by the contactId embedded in the
 * client's JWT, so a portal user can only ever see their own file.
 */
@Injectable()
export class PortalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly documents: DocumentsService,
    private readonly communications: CommunicationsService,
  ) {}

  private requireContact(contactId?: string | null): string {
    if (!contactId) {
      throw new ForbiddenException('This endpoint is only available to client portal users');
    }
    return contactId;
  }

  async overview(tenantId: string, contactId?: string | null) {
    const id = this.requireContact(contactId);
    const db = this.prisma.forTenant(tenantId);
    const contact = await db.contact.findFirst({
      where: { id },
      include: {
        familyMembers: true,
        cases: {
          include: {
            requirements: { orderBy: { createdAt: 'asc' } },
            deadlines: { where: { completedAt: null }, orderBy: { dueAt: 'asc' } },
            assignedTo: { select: { firstName: true, lastName: true, email: true } },
          },
        },
      },
    });
    if (!contact) {
      throw new NotFoundException('Contact not found');
    }
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { name: true, logoUrl: true, primaryColor: true },
    });
    return {
      firm: tenant,
      client: {
        id: contact.id,
        firstName: contact.firstName,
        lastName: contact.lastName,
        email: contact.email,
        clientNumber: contact.clientNumber,
        familyMembers: contact.familyMembers,
      },
      cases: contact.cases.map((record) => ({
        id: record.id,
        fileNumber: record.fileNumber,
        caseType: record.caseType,
        status: record.status,
        filingStage: record.filingStage,
        summary: record.summary,
        assignedTo: record.assignedTo,
        deadlines: record.deadlines,
        outstandingRequirements: record.requirements.filter(
          (requirement) => !isRequirementSatisfied(requirement.status),
        ),
        completed: record.requirements.filter((requirement) =>
          isRequirementSatisfied(requirement.status),
        ).length,
        total: record.requirements.length,
      })),
    };
  }

  async documentsList(tenantId: string, contactId?: string | null) {
    const id = this.requireContact(contactId);
    return this.documents.list(tenantId, { contactId: id });
  }

  async upload(
    tenantId: string,
    contactId: string | null | undefined,
    file: { originalname: string; mimetype: string; buffer: Buffer },
    body: { caseId?: string; requirementId?: string; category?: string },
  ) {
    const id = this.requireContact(contactId);
    if (body.caseId) {
      const owned = await this.prisma
        .forTenant(tenantId)
        .case.findFirst({ where: { id: body.caseId, contactId: id }, select: { id: true } });
      if (!owned) {
        throw new ForbiddenException('Case does not belong to this client');
      }
    }
    return this.documents.upload(
      tenantId,
      {
        filename: file.originalname,
        mimeType: file.mimetype,
        buffer: file.buffer,
        contactId: id,
        caseId: body.caseId,
        requirementId: body.requirementId,
        category: body.category,
      },
      null,
    );
  }

  async messages(tenantId: string, contactId?: string | null) {
    const id = this.requireContact(contactId);
    return this.prisma.forTenant(tenantId).communication.findMany({
      where: { contactId: id, channel: { in: ['PORTAL', 'EMAIL'] } },
      orderBy: { createdAt: 'asc' },
      take: 200,
      select: {
        id: true,
        channel: true,
        direction: true,
        subject: true,
        body: true,
        createdAt: true,
      },
    });
  }

  async sendMessage(
    tenantId: string,
    contactId: string | null | undefined,
    body: string,
    caseId?: string,
  ) {
    const id = this.requireContact(contactId);
    return this.communications.receivePortalMessage(tenantId, id, body, caseId);
  }

  async tasks(tenantId: string, contactId?: string | null) {
    const id = this.requireContact(contactId);
    return this.prisma.forTenant(tenantId).task.findMany({
      where: {
        contactId: id,
        status: { notIn: [TaskStatus.DONE, TaskStatus.CANCELED] },
        clientVisible: true,
      },
      orderBy: { dueAt: 'asc' },
      select: { id: true, title: true, description: true, dueAt: true, status: true },
    });
  }

  async appointments(tenantId: string, contactId?: string | null) {
    const id = this.requireContact(contactId);
    return this.prisma.forTenant(tenantId).appointment.findMany({
      where: { contactId: id, startsAt: { gte: new Date() } },
      orderBy: { startsAt: 'asc' },
      select: {
        id: true,
        title: true,
        startsAt: true,
        endsAt: true,
        meetingUrl: true,
        location: true,
        status: true,
      },
    });
  }
}
