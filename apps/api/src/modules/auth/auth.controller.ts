import { Body, Controller, Get, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { CurrentUser, Public, AuthUser } from '../../common/decorators';
import {
  ChangePasswordDto,
  LoginDto,
  MfaEnableDto,
  MfaVerifyDto,
  RefreshDto,
  RegisterFirmDto,
} from './dto/auth.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ auth: { limit: 5, ttl: 60_000 } })
  @Post('register')
  register(@Body() dto: RegisterFirmDto) {
    return this.auth.registerFirm(dto);
  }

  @Public()
  @Throttle({ auth: { limit: 10, ttl: 60_000 } })
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Public()
  @Throttle({ auth: { limit: 10, ttl: 60_000 } })
  @Post('mfa/verify')
  verifyMfa(@Body() dto: MfaVerifyDto) {
    return this.auth.verifyMfa(dto.challengeToken, dto.code);
  }

  @Post('mfa/enroll')
  enroll(@CurrentUser() user: AuthUser) {
    return this.auth.startMfaEnrollment(user.id);
  }

  @Post('mfa/enable')
  enable(@CurrentUser() user: AuthUser, @Body() dto: MfaEnableDto) {
    return this.auth.confirmMfaEnrollment(user.id, dto.code);
  }

  @Post('mfa/disable')
  disable(@CurrentUser() user: AuthUser) {
    return this.auth.disableMfa(user.id);
  }

  @Public()
  @Post('refresh')
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refreshToken);
  }

  @Public()
  @Post('logout')
  logout(@Body() dto: RefreshDto) {
    return this.auth.logout(dto.refreshToken);
  }

  @Post('password')
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(user.id, dto.currentPassword, dto.newPassword);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user);
  }
}
