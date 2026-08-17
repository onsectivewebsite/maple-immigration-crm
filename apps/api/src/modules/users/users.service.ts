import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Role, UserStatus } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { AuthService } from '../auth/auth.service';
import { BillingService } from '../billing/billing.service';
import { InviteUserDto, UpdateUserDto } from './dto/users.dto';

const TEAM_SELECT = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  role: true,
  status: true,
  title: true,
  phone: true,
  callerId: true,
  officeId: true,
  mfaEnabled: true,
  lastLoginAt: true,
  createdAt: true,
} as const;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    private readonly billing: BillingService,
    private readonly config: ConfigService,
  ) {}

  async list(tenantId: string) {
    return this.prisma.user.findMany({
      where: { tenantId, role: { not: Role.CLIENT } },
      select: {
        ...TEAM_SELECT,
        office: { select: { id: true, name: true } },
        _count: {
          select: {
            assignedCases: true,
            assignedTasks: true,
            assignedLeads: true,
            filingCases: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async invite(tenantId: string, dto: InviteUserDto) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      include: { _count: { select: { users: true } } },
    });
    if (tenant._count.users >= tenant.seats) {
      throw new BadRequestException(
        `Seat limit reached (${tenant.seats}). Upgrade your plan to invite more team members.`,
      );
    }
    const email = dto.email.toLowerCase();
    const existing = await this.prisma.user.findFirst({ where: { tenantId, email } });
    if (existing) {
      throw new ConflictException('A user with that email already exists in this firm');
    }

    const user = await this.prisma.user.create({
      data: {
        tenantId,
        email,
        firstName: dto.firstName,
        lastName: dto.lastName,
        role: dto.role,
        title: dto.title,
        status: UserStatus.INVITED,
        passwordHash: await AuthService.hashPassword(randomBytes(24).toString('hex')),
      },
      select: TEAM_SELECT,
    });

    const inviteToken = await this.jwt.signAsync(
      { sub: user.id, tid: tenantId, typ: 'invite' },
      { expiresIn: '7d' },
    );
    await this.audit.record({
      action: 'USER_INVITED',
      entityType: 'user',
      entityId: user.id,
      tenantId,
      metadata: { role: dto.role },
    });
    const origin = this.config.get<string>('webOrigin') ?? 'http://localhost:3000';
    return { user, inviteToken, inviteUrl: `${origin}/invite/${inviteToken}` };
  }

  async acceptInvite(token: string, password: string) {
    let payload: { sub: string; typ: string };
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      throw new BadRequestException('Invitation link is invalid or has expired');
    }
    if (payload.typ !== 'invite') {
      throw new BadRequestException('Invalid invitation token');
    }
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || user.status !== UserStatus.INVITED) {
      throw new BadRequestException('Invitation has already been used');
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await AuthService.hashPassword(password),
        status: UserStatus.ACTIVE,
      },
    });
    await this.audit.record({
      action: 'USER_INVITE_ACCEPTED',
      entityType: 'user',
      entityId: user.id,
      tenantId: user.tenantId,
      userId: user.id,
    });
    if (user.tenantId) {
      await this.billing.syncSeats(user.tenantId);
    }
    return { success: true as const, email: user.email, tenantId: user.tenantId };
  }

  async update(tenantId: string, id: string, dto: UpdateUserDto) {
    const user = await this.prisma.user.findFirst({ where: { id, tenantId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    const updated = await this.prisma.user.update({
      where: { id },
      data: dto,
      select: TEAM_SELECT,
    });
    await this.audit.record({
      action: 'USER_UPDATED',
      entityType: 'user',
      entityId: id,
      tenantId,
      metadata: { ...dto },
    });
    if (dto.status || dto.role) {
      await this.billing.syncSeats(tenantId);
    }
    return updated;
  }

  async deactivate(tenantId: string, id: string) {
    const user = await this.prisma.user.findFirst({ where: { id, tenantId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    await this.prisma.user.update({
      where: { id },
      data: { status: UserStatus.SUSPENDED },
    });
    await this.prisma.refreshToken.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit.record({
      action: 'USER_DEACTIVATED',
      entityType: 'user',
      entityId: id,
      tenantId,
    });
    await this.billing.syncSeats(tenantId);
    return { success: true as const };
  }

  /** Staff assignable to cases and tasks. */
  async assignable(tenantId: string) {
    return this.prisma.user.findMany({
      where: {
        tenantId,
        status: UserStatus.ACTIVE,
        role: {
          in: [
            Role.FIRM_OWNER,
            Role.LAWYER,
            Role.CONSULTANT,
            Role.CASE_MANAGER,
            Role.FILING_MANAGER,
            Role.TELECALLER,
            Role.ASSISTANT,
          ],
        },
      },
      select: { id: true, firstName: true, lastName: true, role: true, officeId: true },
      orderBy: { firstName: 'asc' },
    });
  }

  /** Tele-callers available to own new leads, with their current lead load. */
  async telecallers(tenantId: string) {
    return this.prisma.user.findMany({
      where: {
        tenantId,
        status: UserStatus.ACTIVE,
        role: { in: [Role.TELECALLER, Role.ASSISTANT, Role.CONSULTANT] },
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        role: true,
        officeId: true,
        _count: { select: { assignedLeads: true } },
      },
      orderBy: { firstName: 'asc' },
    });
  }
}
