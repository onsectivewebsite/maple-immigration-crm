import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';

export class CreateOfficeDto {
  @IsString()
  @Length(2, 120)
  name: string;

  @IsOptional()
  @IsString()
  @Length(2, 200)
  addressLine?: string;

  @IsOptional()
  @IsString()
  @Length(2, 80)
  city?: string;

  @IsOptional()
  @IsString()
  @Length(2, 40)
  province?: string;

  @IsOptional()
  @IsString()
  @Length(3, 12)
  postalCode?: string;

  @IsOptional()
  @IsString()
  @Length(2, 60)
  country?: string;

  @IsOptional()
  @IsString()
  @Length(7, 30)
  phone?: string;

  @IsOptional()
  @IsString()
  @Length(3, 60)
  timezone?: string;

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class UpdateOfficeDto extends CreateOfficeDto {
  @IsOptional()
  @IsString()
  @Length(2, 120)
  declare name: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
