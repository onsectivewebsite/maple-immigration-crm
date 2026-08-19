import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { UsersService } from './users.service';
import { Public, Roles, TenantId } from '../../common/decorators';
import { AcceptInviteDto, InviteUserDto, UpdateUserDto } from './dto/users.dto';

@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(@TenantId() tenantId: string) {
    return this.users.list(tenantId);
  }

  @Get('assignable')
  assignable(@TenantId() tenantId: string) {
    return this.users.assignable(tenantId);
  }

  @Get('telecallers')
  telecallers(@TenantId() tenantId: string) {
    return this.users.telecallers(tenantId);
  }

  @Roles(Role.FIRM_OWNER)
  @Post('invite')
  invite(@TenantId() tenantId: string, @Body() dto: InviteUserDto) {
    return this.users.invite(tenantId, dto);
  }

  @Public()
  @Post('accept-invite')
  acceptInvite(@Body() dto: AcceptInviteDto) {
    return this.users.acceptInvite(dto.token, dto.password);
  }

  @Roles(Role.FIRM_OWNER)
  @Patch(':id')
  update(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: UpdateUserDto) {
    return this.users.update(tenantId, id, dto);
  }

  @Roles(Role.FIRM_OWNER)
  @Delete(':id')
  deactivate(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.users.deactivate(tenantId, id);
  }
}
