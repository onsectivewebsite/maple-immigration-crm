import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { WorkflowsService } from './workflows.service';
import { CurrentUser, Roles, TenantId, AuthUser } from '../../common/decorators';
import { CreateWorkflowDto, TestRunDto, UpdateWorkflowDto } from './dto/workflows.dto';

@ApiTags('workflows')
@Roles(Role.FIRM_OWNER, Role.LAWYER, Role.CONSULTANT)
@Controller('workflows')
export class WorkflowsController {
  constructor(private readonly workflows: WorkflowsService) {}

  @Get()
  list(@TenantId() tenantId: string) {
    return this.workflows.list(tenantId);
  }

  @Get('metadata')
  metadata() {
    return this.workflows.metadata();
  }

  @Get('templates')
  templates() {
    return this.workflows.templates();
  }

  @Get('runs')
  runs(
    @TenantId() tenantId: string,
    @Query('workflowId') workflowId?: string,
    @Query('take') take?: number,
  ) {
    return this.workflows.runs(tenantId, { workflowId, take });
  }

  @Get(':id')
  get(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.workflows.get(tenantId, id);
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateWorkflowDto,
  ) {
    return this.workflows.create(tenantId, dto, user.id);
  }

  @Post('templates/:key')
  fromTemplate(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('key') key: string,
  ) {
    return this.workflows.createFromTemplate(tenantId, key, user.id);
  }

  @Post('install-defaults')
  installDefaults(@TenantId() tenantId: string) {
    return this.workflows.installDefaults(tenantId);
  }

  @Patch(':id')
  update(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: UpdateWorkflowDto) {
    return this.workflows.update(tenantId, id, dto);
  }

  @Post(':id/enable')
  enable(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.workflows.setEnabled(tenantId, id, true);
  }

  @Post(':id/disable')
  disable(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.workflows.setEnabled(tenantId, id, false);
  }

  @Post(':id/test-run')
  testRun(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: TestRunDto) {
    return this.workflows.testRun(tenantId, id, dto.payload ?? {});
  }

  @Roles(Role.FIRM_OWNER)
  @Delete(':id')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.workflows.remove(tenantId, id);
  }
}
