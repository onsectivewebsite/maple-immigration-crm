import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { CasesService } from './cases.service';
import { CASE_TEMPLATES } from './checklist-templates';
import { CurrentUser, Roles, TenantId, AuthUser } from '../../common/decorators';
import {
  CreateCaseDto,
  CreateDeadlineDto,
  CreateRequirementDto,
  ListCasesQuery,
  UpdateCaseDto,
  UpdateRequirementDto,
} from './dto/cases.dto';

@ApiTags('cases')
@Roles(
  Role.FIRM_OWNER,
  Role.LAWYER,
  Role.CONSULTANT,
  Role.CASE_MANAGER,
  Role.TELECALLER,
  Role.FILING_MANAGER,
  Role.ASSISTANT,
)
@Controller('cases')
export class CasesController {
  constructor(private readonly cases: CasesService) {}

  @Get()
  list(@TenantId() tenantId: string, @Query() query: ListCasesQuery) {
    return this.cases.list(tenantId, query);
  }

  @Get('templates')
  templates() {
    return Object.entries(CASE_TEMPLATES).map(([caseType, template]) => ({
      caseType,
      label: template.label,
      requirementCount: template.requirements.length,
      deadlineCount: template.deadlines.length,
      requirements: template.requirements,
      deadlines: template.deadlines,
    }));
  }

  @Get('board')
  board(@TenantId() tenantId: string, @Query('assignedToId') assignedToId?: string) {
    return this.cases.board(tenantId, assignedToId);
  }

  @Get(':id')
  get(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.cases.get(tenantId, id);
  }

  @Roles(Role.FIRM_OWNER, Role.LAWYER, Role.CONSULTANT, Role.CASE_MANAGER, Role.FILING_MANAGER)
  @Post()
  create(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateCaseDto) {
    return this.cases.create(tenantId, dto, user.id);
  }

  @Roles(Role.FIRM_OWNER, Role.LAWYER, Role.CONSULTANT, Role.CASE_MANAGER, Role.FILING_MANAGER)
  @Patch(':id')
  update(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateCaseDto,
  ) {
    return this.cases.update(tenantId, id, dto, user.id);
  }

  @Post(':id/deadlines')
  addDeadline(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CreateDeadlineDto,
  ) {
    return this.cases.addDeadline(tenantId, id, dto, user.id);
  }

  @Post('deadlines/:id/complete')
  completeDeadline(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.cases.completeDeadline(tenantId, id);
  }

  @Post(':id/requirements')
  addRequirement(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: CreateRequirementDto,
  ) {
    return this.cases.addRequirement(tenantId, id, dto);
  }

  @Patch('requirements/:id')
  updateRequirement(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateRequirementDto,
  ) {
    return this.cases.updateRequirement(tenantId, id, dto, user.id);
  }

  @Post(':id/request-documents')
  requestDocuments(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.cases.requestMissingDocuments(tenantId, id, user.id);
  }

  @Post(':id/recalculate-risk')
  recalculateRisk(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.cases.recalculateRisk(tenantId, id);
  }

  @Roles(Role.FIRM_OWNER)
  @Delete(':id')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.cases.remove(tenantId, id);
  }
}
