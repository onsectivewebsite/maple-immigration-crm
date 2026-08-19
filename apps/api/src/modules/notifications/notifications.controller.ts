import { Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { NotificationsService } from './notifications.service';
import { CurrentUser, TenantId, AuthUser } from '../../common/decorators';

@ApiTags('notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Query('unreadOnly') unreadOnly?: string,
  ) {
    return this.notifications.list(tenantId, user.id, unreadOnly === 'true');
  }

  @Post(':id/read')
  markRead(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.notifications.markRead(tenantId, user.id, id);
  }

  @Post('read-all')
  markAllRead(@TenantId() tenantId: string, @CurrentUser() user: AuthUser) {
    return this.notifications.markAllRead(tenantId, user.id);
  }
}
