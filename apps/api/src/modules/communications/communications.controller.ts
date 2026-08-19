import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Channel, Role } from '@prisma/client';
import { IsEnum, IsOptional, IsString, Length } from 'class-validator';
import { CommunicationsService } from './communications.service';
import { CurrentUser, Roles, TenantId, AuthUser } from '../../common/decorators';

class SendMessageDto {
  @IsEnum(Channel)
  channel: Channel;

  @IsOptional()
  @IsString()
  contactId?: string;

  @IsOptional()
  @IsString()
  caseId?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @IsString()
  @Length(1, 200)
  subject?: string;

  @IsString()
  @Length(1, 20000)
  body: string;
}

@ApiTags('communications')
@Roles(
  Role.FIRM_OWNER,
  Role.LAWYER,
  Role.CONSULTANT,
  Role.CASE_MANAGER,
  Role.TELECALLER,
  Role.FILING_MANAGER,
  Role.ASSISTANT,
)
@Controller('communications')
export class CommunicationsController {
  constructor(private readonly communications: CommunicationsService) {}

  @Get()
  list(
    @TenantId() tenantId: string,
    @Query('contactId') contactId?: string,
    @Query('caseId') caseId?: string,
    @Query('channel') channel?: Channel,
  ) {
    return this.communications.list(tenantId, { contactId, caseId, channel });
  }

  @Post()
  send(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: SendMessageDto) {
    return this.communications.send(tenantId, dto, user.id);
  }
}
