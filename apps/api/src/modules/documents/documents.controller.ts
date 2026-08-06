import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { Response } from 'express';
import { IsOptional, IsString } from 'class-validator';
import { DocumentsService } from './documents.service';
import { CurrentUser, Roles, TenantId, AuthUser } from '../../common/decorators';

class UploadMetadataDto {
  @IsOptional()
  @IsString()
  contactId?: string;

  @IsOptional()
  @IsString()
  caseId?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  requirementId?: string;

  @IsOptional()
  @IsString()
  expiresAt?: string;
}

@ApiTags('documents')
@Roles(
  Role.FIRM_OWNER,
  Role.LAWYER,
  Role.CONSULTANT,
  Role.CASE_MANAGER,
  Role.TELECALLER,
  Role.FILING_MANAGER,
  Role.ASSISTANT,
)
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get()
  list(
    @TenantId() tenantId: string,
    @Query('caseId') caseId?: string,
    @Query('contactId') contactId?: string,
    @Query('expiringInDays') expiringInDays?: number,
  ) {
    return this.documents.list(tenantId, { caseId, contactId, expiringInDays });
  }

  @Get('expiring')
  expiring(@TenantId() tenantId: string, @Query('withinDays') withinDays?: number) {
    return this.documents.expiring(tenantId, withinDays ?? 60);
  }

  @Get(':id')
  get(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.documents.get(tenantId, id);
  }

  @Get(':id/versions')
  versions(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.documents.versions(tenantId, id);
  }

  @Get(':id/download')
  async download(@TenantId() tenantId: string, @Param('id') id: string, @Res() res: Response) {
    const result = await this.documents.download(tenantId, id);
    if ('redirectUrl' in result && result.redirectUrl) {
      return res.redirect(302, result.redirectUrl);
    }
    res.setHeader('Content-Type', result.document.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${result.document.name}"`);
    return res.send(result.buffer);
  }

  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 50 * 1024 * 1024 } }))
  upload(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() metadata: UploadMetadataDto,
  ) {
    if (!file) {
      throw new BadRequestException('A file is required');
    }
    return this.documents.upload(
      tenantId,
      {
        filename: file.originalname,
        mimeType: file.mimetype,
        buffer: file.buffer,
        ...metadata,
      },
      user.id,
    );
  }

  @Roles(Role.FIRM_OWNER, Role.LAWYER)
  @Delete(':id')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.documents.remove(tenantId, id);
  }
}
