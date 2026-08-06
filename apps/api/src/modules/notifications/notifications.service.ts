import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string, userId: string, unreadOnly = false) {
    return this.prisma.forTenant(tenantId).notification.findMany({
      where: { userId, readAt: unreadOnly ? null : undefined },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async create(input: {
    tenantId: string;
    userId: string;
    type: string;
    title: string;
    body?: string;
    link?: string;
  }) {
    return this.prisma.notification.create({ data: input });
  }

  /** Fan-out to every active member holding one of the given roles. */
  async notifyRoles(
    tenantId: string,
    roles: string[],
    payload: { type: string; title: string; body?: string; link?: string },
  ) {
    const users = await this.prisma.user.findMany({
      where: { tenantId, status: 'ACTIVE', role: { in: roles as never } },
      select: { id: true },
    });
    if (users.length === 0) {
      return 0;
    }
    await this.prisma.notification.createMany({
      data: users.map((user) => ({ tenantId, userId: user.id, ...payload })),
    });
    return users.length;
  }

  async markRead(tenantId: string, userId: string, id: string) {
    await this.prisma
      .forTenant(tenantId)
      .notification.updateMany({ where: { id, userId }, data: { readAt: new Date() } });
    return { success: true as const };
  }

  async markAllRead(tenantId: string, userId: string) {
    const result = await this.prisma
      .forTenant(tenantId)
      .notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
    return { updated: result.count };
  }
}
