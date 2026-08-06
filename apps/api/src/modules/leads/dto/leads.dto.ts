import { LeadSource } from '@prisma/client';
import { IsEmail, IsEnum, IsOptional, IsString, Length } from 'class-validator';

export class CaptureLeadDto {
  @IsString()
  @Length(1, 80)
  firstName: string;

  @IsOptional()
  @IsString()
  @Length(1, 80)
  lastName?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @Length(7, 30)
  phone?: string;

  @IsEnum(LeadSource)
  leadSource: LeadSource;

  /** Free-text provenance, e.g. campaign or form id. */
  @IsOptional()
  @IsString()
  @Length(2, 120)
  sourceDetail?: string;

  @IsOptional()
  @IsString()
  @Length(2, 80)
  countryOfCitizenship?: string;

  @IsOptional()
  @IsString()
  officeId?: string;

  @IsOptional()
  @IsString()
  @Length(0, 5000)
  inquiry?: string;
}
