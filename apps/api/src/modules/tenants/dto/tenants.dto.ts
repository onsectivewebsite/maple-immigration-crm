import {
  IsBoolean,
  IsHexColor,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Min,
} from 'class-validator';

export class UpdateTenantDto {
  @IsOptional()
  @IsString()
  @Length(2, 120)
  name?: string;

  @IsOptional()
  @IsUrl()
  logoUrl?: string;

  @IsOptional()
  @IsHexColor()
  primaryColor?: string;

  @IsOptional()
  @IsString()
  @Length(3, 120)
  domain?: string;

  /** Single-lawyer firms hide team-management UI and auto-assign everything to the owner. */
  @IsOptional()
  @IsBoolean()
  soloPractitioner?: boolean;

  @IsOptional()
  @IsString()
  @Length(7, 30)
  twilioNumber?: string;

  @IsOptional()
  @IsString()
  @Length(7, 30)
  whatsappNumber?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  consultationFeeCents?: number;

  @IsOptional()
  @IsObject()
  settings?: Record<string, unknown>;
}
