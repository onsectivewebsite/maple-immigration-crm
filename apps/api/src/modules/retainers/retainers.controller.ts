import { Body, Controller, Get, Ip, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { RetainersService } from './retainers.service';
import { AuthUser, CurrentUser, Public, Roles, TenantId } from '../../common/decorators';
import { CreateRetainerDto, SignRetainerDto } from './dto/retainers.dto';

@ApiTags('retainers')
@Controller('retainers')
export class RetainersController {
  constructor(private readonly retainers: RetainersService) {}

  /** Public signing surface used by the client's emailed link. */
  @Public()
  @Get('public/:token')
  view(@Param('token') token: string) {
    return this.retainers.viewByToken(token);
  }

  @Public()
  @Post('public/:token/sign')
  sign(@Param('token') token: string, @Body() dto: SignRetainerDto, @Ip() ip: string) {
    return this.retainers.signByToken(token, dto, ip);
  }

  @Roles(Role.FIRM_OWNER, Role.LAWYER, Role.CONSULTANT, Role.CASE_MANAGER)
  @Get()
  list(@TenantId() tenantId: string, @Query('contactId') contactId?: string) {
    return this.retainers.list(tenantId, contactId);
  }

  @Roles(Role.FIRM_OWNER, Role.LAWYER, Role.CONSULTANT, Role.CASE_MANAGER)
  @Get(':id')
  get(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.retainers.get(tenantId, id);
  }

  @Roles(Role.FIRM_OWNER, Role.LAWYER, Role.CONSULTANT)
  @Post()
  create(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateRetainerDto,
  ) {
    return this.retainers.create(tenantId, dto, user.id);
  }

  @Roles(Role.FIRM_OWNER, Role.LAWYER, Role.CONSULTANT)
  @Post(':id/send')
  send(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.retainers.send(tenantId, id, user.id);
  }
}
