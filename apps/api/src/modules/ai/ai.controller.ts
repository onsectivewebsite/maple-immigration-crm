import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CaseType, Role } from '@prisma/client';
import { Throttle } from '@nestjs/throttler';
import { IsArray, IsBoolean, IsEnum, IsOptional, IsString, Length } from 'class-validator';
import { AiService } from './ai.service';
import { CurrentUser, Roles, TenantId, AuthUser } from '../../common/decorators';

class DraftCommunicationDto {
  @IsOptional()
  @IsString()
  caseId?: string;

  @IsOptional()
  @IsString()
  contactId?: string;

  @IsString()
  @Length(3, 200)
  purpose: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  points?: string[];
}

class AskDto {
  @IsString()
  @Length(3, 500)
  question: string;
}

class ChecklistDto {
  @IsEnum(CaseType)
  caseType: CaseType;

  @IsOptional()
  @IsString()
  @Length(0, 4000)
  facts?: string;

  @IsOptional()
  @IsString()
  caseId?: string;

  @IsOptional()
  @IsBoolean()
  apply?: boolean;
}

@ApiTags('ai')
@Roles(
  Role.FIRM_OWNER,
  Role.LAWYER,
  Role.CONSULTANT,
  Role.CASE_MANAGER,
  Role.FILING_MANAGER,
  Role.ASSISTANT,
)
@Throttle({ default: { limit: 30, ttl: 60_000 } })
@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Get('status')
  status() {
    return { modelAvailable: this.ai.modelAvailable };
  }

  @Get('usage')
  usage(@TenantId() tenantId: string) {
    return this.ai.usage(tenantId);
  }

  @Post('intake/:contactId')
  triage(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('contactId') contactId: string,
  ) {
    return this.ai.triageContact(tenantId, contactId, user.id);
  }

  @Post('cases/:caseId/summary')
  summarize(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('caseId') caseId: string,
  ) {
    return this.ai.summarizeCase(tenantId, caseId, user.id);
  }

  @Post('draft')
  draft(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: DraftCommunicationDto,
  ) {
    return this.ai.draftCommunication(tenantId, dto, user.id);
  }

  @Post('documents/:documentId/review')
  review(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('documentId') documentId: string,
  ) {
    return this.ai.reviewDocument(tenantId, documentId, user.id);
  }

  @Post('ask')
  ask(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: AskDto) {
    return this.ai.answerCrmQuestion(tenantId, dto.question, user.id);
  }

  @Post('checklist')
  checklist(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ChecklistDto,
  ) {
    return this.ai.generateChecklist(tenantId, dto, user.id);
  }
}
