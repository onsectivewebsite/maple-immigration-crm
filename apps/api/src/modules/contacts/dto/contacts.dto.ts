import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';
import { ContactStatus, ContactType, LeadSource } from '@prisma/client';

export class CreateContactDto {
  @IsString()
  @Length(1, 80)
  firstName: string;

  @IsString()
  @Length(1, 80)
  lastName: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @Length(7, 30)
  phone?: string;

  @IsOptional()
  @IsEnum(ContactType)
  type?: ContactType;

  @IsOptional()
  @IsEnum(ContactStatus)
  status?: ContactStatus;

  @IsOptional()
  @IsString()
  @Length(2, 80)
  countryOfCitizenship?: string;

  @IsOptional()
  @IsString()
  @Length(2, 80)
  countryOfResidence?: string;

  @IsOptional()
  @IsString()
  @Length(2, 10)
  preferredLanguage?: string;

  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @IsOptional()
  @IsString()
  @Length(4, 20)
  uciNumber?: string;

  @IsOptional()
  @IsString()
  @Length(2, 60)
  source?: string;

  @IsOptional()
  @IsEnum(LeadSource)
  leadSource?: LeadSource;

  @IsOptional()
  @IsString()
  officeId?: string;

  @IsOptional()
  @IsString()
  telecallerId?: string;

  @IsOptional()
  @IsString()
  @Length(2, 60)
  segment?: string;

  @IsOptional()
  @IsString()
  ownerId?: string;

  @IsOptional()
  @IsBoolean()
  consentToContact?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsString()
  @Length(0, 5000)
  inquiry?: string;
}

export class UpdateContactDto extends CreateContactDto {
  @IsOptional()
  @IsString()
  @Length(1, 80)
  declare firstName: string;

  @IsOptional()
  @IsString()
  @Length(1, 80)
  declare lastName: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  score?: number;
}

export class ListContactsQuery {
  @IsOptional()
  @IsEnum(ContactType)
  type?: ContactType;

  @IsOptional()
  @IsEnum(ContactStatus)
  status?: ContactStatus;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  ownerId?: string;

  @IsOptional()
  @IsString()
  telecallerId?: string;

  @IsOptional()
  @IsString()
  officeId?: string;

  @IsOptional()
  @IsEnum(LeadSource)
  leadSource?: LeadSource;

  @IsOptional()
  @IsString()
  tag?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  skip?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  take?: number;
}

export class CreateFamilyMemberDto {
  @IsString()
  @Length(1, 80)
  firstName: string;

  @IsString()
  @Length(1, 80)
  lastName: string;

  @IsString()
  @Length(2, 30)
  relationship: string;

  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @IsOptional()
  @IsString()
  @Length(2, 80)
  citizenship?: string;

  @IsOptional()
  @IsBoolean()
  isAccompanying?: boolean;
}

export class CreateNoteDto {
  @IsString()
  @Length(1, 10000)
  body: string;

  @IsOptional()
  @IsBoolean()
  pinned?: boolean;

  @IsOptional()
  @IsString()
  caseId?: string;
}

export class PortalInviteDto {
  /** Defaults to the contact's own email address. */
  @IsOptional()
  @IsEmail()
  email?: string;
}

export class AssignTelecallerDto {
  @IsString()
  telecallerId: string;
}
