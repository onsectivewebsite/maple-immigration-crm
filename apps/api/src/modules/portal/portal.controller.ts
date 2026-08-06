import {
  Body,
  Controller,
  Get,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { IsOptional, IsString, Length } from 'class-validator';
import { PortalService } from './portal.service';
import { CurrentUser, Roles, TenantId, AuthUser } from '../../common/decorators';

class PortalMessageDto {
  @IsString()
  @Length(1, 5000)
  body: string;

  @IsOptional()
  @IsString()
  caseId?: string;
}

class PortalUploadDto {
  @IsOptional()
  @IsString()
  caseId?: string;

  @IsOptional()
  @IsString()
  requirementId?: string;

  @IsOptional()
  @IsString()
  category?: string;
}

@ApiTags('portal')
@Roles(Role.CLIENT)
@Controller('portal')
export class PortalController {
  constructor(private readonly portal: PortalService) {}

  @Get('overview')
  overview(@TenantId() tenantId: string, @CurrentUser() user: AuthUser) {
    return this.portal.overview(tenantId, user.contactId);
  }

  @Get('documents')
  documents(@TenantId() tenantId: string, @CurrentUser() user: AuthUser) {
    return this.portal.documentsList(tenantId, user.contactId);
  }

  @Post('documents')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 50 * 1024 * 1024 } }))
  upload(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: { originalname: string; mimetype: string; buffer: Buffer },
    @Body() body: PortalUploadDto,
  ) {
    return this.portal.upload(tenantId, user.contactId, file, body);
  }

  @Get('messages')
  messages(@TenantId() tenantId: string, @CurrentUser() user: AuthUser) {
    return this.portal.messages(tenantId, user.contactId);
  }

  @Post('messages')
  sendMessage(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: PortalMessageDto,
  ) {
    return this.portal.sendMessage(tenantId, user.contactId, dto.body, dto.caseId);
  }

  @Get('tasks')
  tasks(@TenantId() tenantId: string, @CurrentUser() user: AuthUser) {
    return this.portal.tasks(tenantId, user.contactId);
  }

  @Get('appointments')
  appointments(@TenantId() tenantId: string, @CurrentUser() user: AuthUser) {
    return this.portal.appointments(tenantId, user.contactId);
  }
}
