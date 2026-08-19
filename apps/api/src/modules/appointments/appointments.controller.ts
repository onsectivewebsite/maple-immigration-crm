import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AppointmentsService } from './appointments.service';
import { CurrentUser, Roles, TenantId, AuthUser } from '../../common/decorators';
import { CreateAppointmentDto, UpdateAppointmentDto } from './dto/appointments.dto';

@ApiTags('appointments')
@Roles(
  Role.FIRM_OWNER,
  Role.LAWYER,
  Role.CONSULTANT,
  Role.CASE_MANAGER,
  Role.TELECALLER,
  Role.FILING_MANAGER,
  Role.ASSISTANT,
)
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get()
  list(
    @TenantId() tenantId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('hostId') hostId?: string,
    @Query('contactId') contactId?: string,
  ) {
    return this.appointments.list(tenantId, { from, to, hostId, contactId });
  }

  @Get('availability')
  availability(
    @TenantId() tenantId: string,
    @Query('hostId') hostId: string,
    @Query('date') date: string,
  ) {
    return this.appointments.availability(tenantId, hostId, date);
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateAppointmentDto,
  ) {
    return this.appointments.create(tenantId, dto, user.id);
  }

  @Patch(':id')
  update(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: UpdateAppointmentDto) {
    return this.appointments.update(tenantId, id, dto);
  }

  @Post(':id/mark-paid')
  markPaid(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body('paymentRef') paymentRef?: string,
  ) {
    return this.appointments.markPaid(tenantId, id, paymentRef);
  }

  @Post(':id/cancel')
  cancel(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.appointments.cancel(tenantId, id);
  }
}
