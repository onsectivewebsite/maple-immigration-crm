import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { TasksService } from './tasks.service';
import { CurrentUser, Roles, TenantId, AuthUser } from '../../common/decorators';
import { CreateTaskDto, ListTasksQuery, UpdateTaskDto } from './dto/tasks.dto';

@ApiTags('tasks')
@Roles(
  Role.FIRM_OWNER,
  Role.LAWYER,
  Role.CONSULTANT,
  Role.CASE_MANAGER,
  Role.TELECALLER,
  Role.FILING_MANAGER,
  Role.ASSISTANT,
)
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  list(@TenantId() tenantId: string, @Query() query: ListTasksQuery) {
    return this.tasks.list(tenantId, query);
  }

  @Get('mine')
  mine(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: ListTasksQuery,
  ) {
    return this.tasks.list(tenantId, { ...query, assignedToId: user.id });
  }

  @Post()
  create(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateTaskDto) {
    return this.tasks.create(tenantId, dto, user.id);
  }

  @Patch(':id')
  update(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateTaskDto,
  ) {
    return this.tasks.update(tenantId, id, dto, user.id);
  }

  @Delete(':id')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.tasks.remove(tenantId, id);
  }
}
