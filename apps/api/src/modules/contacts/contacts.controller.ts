import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { ContactsService } from './contacts.service';
import { CurrentUser, Roles, TenantId, AuthUser } from '../../common/decorators';
import {
  AssignTelecallerDto,
  CreateContactDto,
  CreateFamilyMemberDto,
  CreateNoteDto,
  ListContactsQuery,
  PortalInviteDto,
  UpdateContactDto,
} from './dto/contacts.dto';

@ApiTags('contacts')
@Roles(
  Role.FIRM_OWNER,
  Role.LAWYER,
  Role.CONSULTANT,
  Role.CASE_MANAGER,
  Role.TELECALLER,
  Role.FILING_MANAGER,
  Role.ASSISTANT,
)
@Controller('contacts')
export class ContactsController {
  constructor(private readonly contacts: ContactsService) {}

  @Get()
  list(@TenantId() tenantId: string, @Query() query: ListContactsQuery) {
    return this.contacts.list(tenantId, query);
  }

  @Get('segments')
  segments(@TenantId() tenantId: string) {
    return this.contacts.segments(tenantId);
  }

  @Get(':id')
  get(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.contacts.get(tenantId, id);
  }

  @Get(':id/timeline')
  timeline(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.contacts.timeline(tenantId, id);
  }

  @Get(':id/export')
  export(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.contacts.exportContact(tenantId, id);
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateContactDto,
  ) {
    return this.contacts.create(tenantId, dto, user.id);
  }

  @Patch(':id')
  update(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateContactDto,
  ) {
    return this.contacts.update(tenantId, id, dto, user.id);
  }

  @Post(':id/convert')
  convert(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.contacts.convertToClient(tenantId, id, user.id);
  }

  @Post(':id/assign')
  assign(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: AssignTelecallerDto,
  ) {
    return this.contacts.assignTelecaller(tenantId, id, dto.telecallerId, user.id);
  }

  @Post(':id/auto-assign')
  autoAssign(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.contacts.autoAssignTelecaller(tenantId, id, user.id);
  }

  @Post(':id/family')
  addFamily(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: CreateFamilyMemberDto,
  ) {
    return this.contacts.addFamilyMember(tenantId, id, dto);
  }

  @Delete('family/:id')
  removeFamily(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.contacts.removeFamilyMember(tenantId, id);
  }

  @Post(':id/notes')
  addNote(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CreateNoteDto,
  ) {
    return this.contacts.addNote(tenantId, id, dto, user.id);
  }

  @Post(':id/portal-invite')
  invitePortal(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: PortalInviteDto,
  ) {
    return this.contacts.invitePortalUser(tenantId, id, dto.email);
  }

  @Roles(Role.FIRM_OWNER)
  @Delete(':id')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.contacts.remove(tenantId, id);
  }
}
