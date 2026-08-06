import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Role, User, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { authenticator } from 'otplib';
import { randomBytes } from 'crypto';
import * as QRCode from 'qrcode';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CryptoService } from '../../common/crypto/crypto.service';
import { AuditService } from '../../common/audit/audit.service';
import { AuthUser } from '../../common/decorators';
import { LoginDto, RegisterFirmDto } from './dto/auth.dto';

const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MINUTES = 15;
const BCRYPT_ROUNDS = 12;

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface LoginResult {
  mfaRequired: boolean;
  challengeToken?: string;
  tokens?: TokenPair;
  user?: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    role: Role;
    tenantId: string | null;
    mfaEnabled: boolean;
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly crypto: CryptoService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  async registerFirm(dto: RegisterFirmDto): Promise<LoginResult> {
    const slug = (dto.slug ?? dto.firmName)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60);

    const existingTenant = await this.prisma.tenant.findUnique({ where: { slug } });
    if (existingTenant) {
      throw new ConflictException('A firm with a similar name already exists — choose a slug');
    }

    const trialDays = this.config.get<number>('trialDays') ?? 14;
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    const tenant = await this.prisma.tenant.create({
      data: {
        name: dto.firmName,
        slug,
        trialEndsAt: new Date(Date.now() + trialDays * 86_400_000),
        users: {
          create: {
            email: dto.email.toLowerCase(),
            passwordHash,
            firstName: dto.firstName,
            lastName: dto.lastName,
            role: Role.FIRM_OWNER,
          },
        },
      },
      include: { users: true },
    });

    const owner = tenant.users[0];
    await this.audit.record({
      action: 'TENANT_CREATED',
      entityType: 'tenant',
      entityId: tenant.id,
      tenantId: tenant.id,
      userId: owner.id,
    });
    return {
      mfaRequired: false,
      tokens: await this.issueTokens(owner),
      user: this.publicUser(owner),
    };
  }

  async login(dto: LoginDto): Promise<LoginResult> {
    const email = dto.email.toLowerCase();
    const users = await this.prisma.user.findMany({
      where: { email, tenant: dto.tenantSlug ? { slug: dto.tenantSlug } : undefined },
      include: { tenant: { select: { slug: true, subscriptionStatus: true } } },
    });

    if (users.length > 1) {
      throw new BadRequestException('Email belongs to multiple firms — supply tenantSlug');
    }
    const user = users[0];
    if (!user) {
      await this.audit.record({
        action: 'AUTH_FAILURE',
        metadata: { email, reason: 'unknown_user' },
      });
      throw new UnauthorizedException('Invalid credentials');
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new ForbiddenException('Account temporarily locked — try again later');
    }
    if (user.status === UserStatus.SUSPENDED) {
      throw new ForbiddenException('Account suspended');
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      const failed = user.failedLogins + 1;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLogins: failed,
          lockedUntil:
            failed >= MAX_FAILED_LOGINS ? new Date(Date.now() + LOCKOUT_MINUTES * 60_000) : null,
        },
      });
      await this.audit.record({
        action: 'AUTH_FAILURE',
        tenantId: user.tenantId,
        userId: user.id,
        metadata: { reason: 'bad_password', attempt: failed },
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() },
    });

    if (user.mfaEnabled) {
      const challengeToken = await this.jwt.signAsync(
        {
          sub: user.id,
          tid: user.tenantId,
          role: user.role,
          email: user.email,
          cid: user.contactId,
          typ: 'mfa',
        },
        { expiresIn: '5m' },
      );
      return { mfaRequired: true, challengeToken };
    }

    await this.audit.record({
      action: 'AUTH_LOGIN',
      tenantId: user.tenantId,
      userId: user.id,
      metadata: { mfa: false },
    });
    return {
      mfaRequired: false,
      tokens: await this.issueTokens(user),
      user: this.publicUser(user),
    };
  }

  async verifyMfa(challengeToken: string, code: string): Promise<LoginResult> {
    let payload: { sub: string; typ: string };
    try {
      payload = await this.jwt.verifyAsync(challengeToken);
    } catch {
      throw new UnauthorizedException('MFA challenge expired');
    }
    if (payload.typ !== 'mfa') {
      throw new UnauthorizedException('Invalid MFA challenge');
    }
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: payload.sub } });
    if (!user.mfaSecret || !this.checkTotp(user.mfaSecret, code)) {
      await this.audit.record({
        action: 'AUTH_MFA_FAILURE',
        tenantId: user.tenantId,
        userId: user.id,
      });
      throw new UnauthorizedException('Invalid authentication code');
    }
    await this.audit.record({
      action: 'AUTH_LOGIN',
      tenantId: user.tenantId,
      userId: user.id,
      metadata: { mfa: true },
    });
    return {
      mfaRequired: false,
      tokens: await this.issueTokens(user),
      user: this.publicUser(user),
    };
  }

  async startMfaEnrollment(
    userId: string,
  ): Promise<{ secret: string; otpauthUrl: string; qrDataUrl: string }> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const secret = authenticator.generateSecret();
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaSecret: this.crypto.encrypt(secret), mfaEnabled: false },
    });
    const otpauthUrl = authenticator.keyuri(user.email, 'Maple Immigration CRM', secret);
    return { secret, otpauthUrl, qrDataUrl: await QRCode.toDataURL(otpauthUrl) };
  }

  async confirmMfaEnrollment(userId: string, code: string): Promise<{ enabled: true }> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.mfaSecret) {
      throw new BadRequestException('Start MFA enrollment first');
    }
    if (!this.checkTotp(user.mfaSecret, code)) {
      throw new UnauthorizedException('Invalid authentication code');
    }
    await this.prisma.user.update({ where: { id: userId }, data: { mfaEnabled: true } });
    await this.audit.record({
      action: 'AUTH_MFA_ENABLED',
      tenantId: user.tenantId,
      userId,
      entityType: 'user',
      entityId: userId,
    });
    return { enabled: true };
  }

  async disableMfa(userId: string): Promise<{ enabled: false }> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaEnabled: false, mfaSecret: null },
    });
    await this.audit.record({
      action: 'AUTH_MFA_DISABLED',
      userId,
      entityType: 'user',
      entityId: userId,
    });
    return { enabled: false };
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    const tokenHash = this.crypto.hashToken(refreshToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (!stored || stored.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token invalid');
    }
    if (stored.revokedAt) {
      // Reuse of a rotated token: revoke the whole family.
      await this.prisma.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.audit.record({
        action: 'AUTH_REFRESH_REUSE',
        tenantId: stored.user.tenantId,
        userId: stored.userId,
      });
      throw new UnauthorizedException('Refresh token already used');
    }
    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });
    return this.issueTokens(stored.user);
  }

  async logout(refreshToken: string): Promise<{ success: true }> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: this.crypto.hashToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { success: true };
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw new UnauthorizedException('Current password is incorrect');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await bcrypt.hash(newPassword, BCRYPT_ROUNDS) },
    });
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit.record({ action: 'AUTH_PASSWORD_CHANGED', userId, tenantId: user.tenantId });
    return { success: true as const };
  }

  async me(user: AuthUser) {
    const record = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      include: {
        tenant: {
          select: {
            id: true,
            name: true,
            slug: true,
            plan: true,
            subscriptionStatus: true,
            trialEndsAt: true,
            logoUrl: true,
            primaryColor: true,
          },
        },
      },
    });
    return { ...this.publicUser(record), tenant: record.tenant, contactId: record.contactId };
  }

  static async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, BCRYPT_ROUNDS);
  }

  static generateInviteToken(): { token: string; hash: string } {
    const token = randomBytes(32).toString('hex');
    return { token, hash: token };
  }

  private checkTotp(encryptedSecret: string, code: string): boolean {
    try {
      return authenticator.check(code, this.crypto.decrypt(encryptedSecret));
    } catch {
      return false;
    }
  }

  private publicUser(user: User) {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      tenantId: user.tenantId,
      mfaEnabled: user.mfaEnabled,
    };
  }

  private async issueTokens(user: User): Promise<TokenPair> {
    const accessTtl = this.config.get<string>('jwt.accessTtl') ?? '15m';
    const refreshDays = this.config.get<number>('jwt.refreshTtlDays') ?? 30;
    const accessToken = await this.jwt.signAsync(
      {
        sub: user.id,
        tid: user.tenantId,
        role: user.role,
        email: user.email,
        cid: user.contactId,
        typ: 'access',
      },
      { expiresIn: accessTtl },
    );
    const refreshToken = randomBytes(48).toString('hex');
    const ctxData: Prisma.RefreshTokenCreateInput = {
      user: { connect: { id: user.id } },
      tokenHash: this.crypto.hashToken(refreshToken),
      expiresAt: new Date(Date.now() + refreshDays * 86_400_000),
    };
    await this.prisma.refreshToken.create({ data: ctxData });
    return { accessToken, refreshToken, expiresIn: 15 * 60 };
  }
}
