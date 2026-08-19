import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { TenantsService } from './tenants.service';
import { Roles, TenantId } from '../../common/decorators';
import { UpdateTenantDto } from './dto/tenants.dto';

@ApiTags('tenants')
@Controller('tenant')
export class TenantsController {
  constructor(private readonly tenants: TenantsService) {}

  @Get()
  get(@TenantId() tenantId: string) {
    return this.tenants.get(tenantId);
  }

  @Roles(Role.FIRM_OWNER)
  @Patch()
  update(@TenantId() tenantId: string, @Body() dto: UpdateTenantDto) {
    return this.tenants.update(tenantId, dto);
  }

  @Roles(Role.SUPER_ADMIN)
  @Get('all')
  listAll() {
    return this.tenants.listAll();
  }
}
