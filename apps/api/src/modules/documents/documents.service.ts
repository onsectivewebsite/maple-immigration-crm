import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, RequirementStatus, TriggerType } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ActivityService } from '../../common/audit/activity.service';
import { DomainEventsService } from '../../common/events/domain-events.service';
import { StorageService } from '../storage/storage.service';
import { OcrService } from './ocr.service';

const MAX_BYTES = 50 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/tiff',
  'image/heic',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
]);

export interface UploadInput {
  filename: string;
  mimeType: string;
  buffer: Buffer;
  contactId?: string;
  caseId?: string;
  category?: string;
  requirementId?: string;
  expiresAt?: string;
}

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly activity: ActivityService,
    private readonly events: DomainEventsService,
    private readonly ocr: OcrService,
  ) {}

  async list(
    tenantId: string,
    filters: { caseId?: string; contactId?: string; expiringInDays?: number },
  ) {
    const where: Prisma.DocumentWhereInput = {
      caseId: filters.caseId,
      contactId: filters.contactId,
      expiresAt: filters.expiringInDays
        ? { lte: new Date(Date.now() + filters.expiringInDays * 86_400_000), gte: new Date() }
        : undefined,
    };
    return this.prisma.forTenant(tenantId).document.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        uploadedBy: { select: { firstName: true, lastName: true } },
        contact: { select: { id: true, firstName: true, lastName: true } },
        case: { select: { id: true, fileNumber: true } },
      },
    });
  }

  async upload(tenantId: string, input: UploadInput, actorId: string | null) {
    if (input.buffer.byteLength > MAX_BYTES) {
      throw new BadRequestException('File exceeds the 50 MB limit');
    }
    if (!ALLOWED_MIME.has(input.mimeType)) {
      throw new BadRequestException(`Unsupported file type: ${input.mimeType}`);
    }
    const db = this.prisma.forTenant(tenantId);

    // Versioning: a new upload with the same name against the same case supersedes the old one.
    const previous = await db.document.findFirst({
      where: {
        name: input.filename,
        caseId: input.caseId ?? null,
        contactId: input.contactId ?? null,
      },
      orderBy: { version: 'desc' },
    });

    const key = this.storage.buildKey(tenantId, input.filename);
    const stored = await this.storage.put(key, input.buffer, input.mimeType);
    const ocrText = await this.ocr.extractText(input.buffer, input.mimeType);

    const document = await db.document.create({
      data: {
        tenantId,
        name: input.filename,
        category: input.category,
        mimeType: input.mimeType,
        storageKey: stored.storageKey,
        checksum: stored.checksum,
        sizeBytes: stored.sizeBytes,
        version: previous ? previous.version + 1 : 1,
        supersedesId: previous?.id,
        contactId: input.contactId,
        caseId: input.caseId,
        uploadedById: actorId,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : undefined,
        ocrText,
      },
    });

    if (input.requirementId) {
      await db.caseRequirement.update({
        where: { id: input.requirementId },
        data: { status: RequirementStatus.RECEIVED, documentId: document.id },
      });
    }

    const target = input.caseId
      ? { entityType: 'case' as const, entityId: input.caseId }
      : { entityType: 'contact' as const, entityId: input.contactId ?? document.id };
    await this.activity.log({
      tenantId,
      ...target,
      action: 'document_uploaded',
      summary: `Document "${document.name}" uploaded (v${document.version})`,
      actorId,
    });

    this.events.emit({
      tenantId,
      type: TriggerType.DOCUMENT_UPLOADED,
      payload: {
        documentId: document.id,
        documentName: document.name,
        caseId: input.caseId,
        contactId: input.contactId,
        requirementId: input.requirementId,
      },
      actorId,
    });
    return document;
  }

  async get(tenantId: string, id: string) {
    const document = await this.prisma.forTenant(tenantId).document.findFirst({
      where: { id },
      include: {
        uploadedBy: { select: { firstName: true, lastName: true } },
        case: { select: { id: true, fileNumber: true } },
        contact: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    if (!document) {
      throw new NotFoundException('Document not found');
    }
    return document;
  }

  async download(tenantId: string, id: string) {
    const document = await this.get(tenantId, id);
    const url = await this.storage.signedDownloadUrl(document.storageKey, document.name);
    if (url) {
      return { redirectUrl: url, document } as const;
    }
    return { buffer: await this.storage.get(document.storageKey), document } as const;
  }

  async versions(tenantId: string, id: string) {
    const db = this.prisma.forTenant(tenantId);
    const document = await db.document.findFirst({ where: { id } });
    if (!document) {
      throw new NotFoundException('Document not found');
    }
    return db.document.findMany({
      where: { name: document.name, caseId: document.caseId, contactId: document.contactId },
      orderBy: { version: 'desc' },
      select: {
        id: true,
        version: true,
        sizeBytes: true,
        checksum: true,
        createdAt: true,
        uploadedBy: { select: { firstName: true, lastName: true } },
      },
    });
  }

  async remove(tenantId: string, id: string) {
    const db = this.prisma.forTenant(tenantId);
    const document = await db.document.findFirst({ where: { id } });
    if (!document) {
      throw new NotFoundException('Document not found');
    }
    await db.document.delete({ where: { id } });
    await this.storage.remove(document.storageKey);
    return { success: true as const };
  }

  /** Documents whose validity window is closing — drives the expiry dashboard widget. */
  async expiring(tenantId: string, withinDays = 60) {
    return this.prisma.forTenant(tenantId).document.findMany({
      where: {
        expiresAt: { lte: new Date(Date.now() + withinDays * 86_400_000) },
      },
      orderBy: { expiresAt: 'asc' },
      include: {
        contact: { select: { id: true, firstName: true, lastName: true, email: true } },
        case: { select: { id: true, fileNumber: true } },
      },
    });
  }

  async setSignatureStatus(tenantId: string, id: string, status: string) {
    return this.prisma
      .forTenant(tenantId)
      .document.update({ where: { id }, data: { signatureStatus: status } });
  }
}
