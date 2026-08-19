import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { OfficesService } from './offices.service';
import { Roles, TenantId } from '../../common/decorators';
import { CreateOfficeDto, UpdateOfficeDto } from './dto/offices.dto';

@ApiTags('offices')
@Controller('offices')
export class OfficesController {
  constructor(private readonly offices: OfficesService) {}

  @Get()
  list(@TenantId() tenantId: string) {
    return this.offices.list(tenantId);
  }

  @Roles(Role.FIRM_OWNER)
  @Post()
  create(@TenantId() tenantId: string, @Body() dto: CreateOfficeDto) {
    return this.offices.create(tenantId, dto);
  }

  @Roles(Role.FIRM_OWNER)
  @Patch(':id')
  update(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: UpdateOfficeDto) {
    return this.offices.update(tenantId, id, dto);
  }

  @Roles(Role.FIRM_OWNER)
  @Delete(':id')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.offices.remove(tenantId, id);
  }
}
