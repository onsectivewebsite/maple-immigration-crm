import { CaseType } from '@prisma/client';
import { IsEnum, IsInt, IsOptional, IsString, Length, Min } from 'class-validator';

export class CreateRetainerDto {
  @IsString()
  contactId: string;

  @IsEnum(CaseType)
  caseType: CaseType;

  @IsOptional()
  @IsInt()
  @Min(0)
  feeCents?: number;

  /** Optional override of the generated agreement text. */
  @IsOptional()
  @IsString()
  @Length(50, 50000)
  body?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  expiresInDays?: number;
}

export class SignRetainerDto {
  @IsString()
  @Length(2, 120)
  signerName: string;
}
