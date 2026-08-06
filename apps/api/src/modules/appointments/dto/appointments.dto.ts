import { IsDateString, IsEnum, IsInt, IsOptional, IsString, Length, Min } from 'class-validator';
import { AppointmentStatus, ConsultationType, PaymentStatus } from '@prisma/client';

export class CreateAppointmentDto {
  @IsString()
  @Length(2, 160)
  title: string;

  @IsDateString()
  startsAt: string;

  @IsDateString()
  endsAt: string;

  @IsOptional()
  @IsString()
  @Length(2, 60)
  timezone?: string;

  @IsOptional()
  @IsString()
  @Length(2, 200)
  location?: string;

  @IsOptional()
  @IsString()
  meetingUrl?: string;

  @IsOptional()
  @IsString()
  hostId?: string;

  @IsOptional()
  @IsString()
  contactId?: string;

  @IsOptional()
  @IsString()
  caseId?: string;

  /** Paid consultations create a pending payment the front desk can settle. */
  @IsOptional()
  @IsEnum(ConsultationType)
  consultationType?: ConsultationType;

  @IsOptional()
  @IsInt()
  @Min(0)
  feeCents?: number;
}

export class UpdateAppointmentDto {
  @IsOptional()
  @IsString()
  @Length(2, 160)
  title?: string;

  @IsOptional()
  @IsDateString()
  startsAt?: string;

  @IsOptional()
  @IsDateString()
  endsAt?: string;

  @IsOptional()
  @IsEnum(AppointmentStatus)
  status?: AppointmentStatus;

  @IsOptional()
  @IsString()
  @Length(2, 200)
  location?: string;

  @IsOptional()
  @IsEnum(PaymentStatus)
  paymentStatus?: PaymentStatus;

  @IsOptional()
  @IsString()
  @Length(2, 120)
  paymentRef?: string;
}
