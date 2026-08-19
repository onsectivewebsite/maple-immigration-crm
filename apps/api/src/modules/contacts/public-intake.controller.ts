import { Body, Controller, NotFoundException, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiTags } from '@nestjs/swagger';
import { ContactType } from '@prisma/client';
import { IsEmail, IsOptional, IsString, Length } from 'class-validator';
import { ContactsService } from './contacts.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Public } from '../../common/decorators';

export class PublicIntakeDto {
  @IsString()
  @Length(1, 80)
  firstName: string;

  @IsString()
  @Length(1, 80)
  lastName: string;

  @IsEmail()
  email: string;

  @IsOptional()
  @IsString()
  @Length(7, 30)
  phone?: string;

  @IsOptional()
  @IsString()
  @Length(2, 80)
  countryOfCitizenship?: string;

  @IsString()
  @Length(10, 5000)
  inquiry: string;
}

/** Website intake form: the top of the funnel that feeds the LEAD_CREATED automations. */
@ApiTags('public')
@Controller('public/intake')
export class PublicIntakeController {
  constructor(
    private readonly contacts: ContactsService,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':tenantSlug')
  async submit(@Param('tenantSlug') tenantSlug: string, @Body() dto: PublicIntakeDto) {
    const tenant = await this.prisma.tenant.findUnique({ where: { slug: tenantSlug } });
    if (!tenant) {
      throw new NotFoundException('Firm not found');
    }
    const contact = await this.contacts.create(
      tenant.id,
      { ...dto, type: ContactType.LEAD, source: 'web-form' },
      null,
    );
    return { received: true, contactId: contact.id };
  }
}
