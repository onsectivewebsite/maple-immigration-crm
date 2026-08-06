import { CallOutcome } from '@prisma/client';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';

export class PlaceCallDto {
  @IsString()
  contactId: string;

  /** Number Twilio should ring first (the agent's phone). Defaults to their profile caller id. */
  @IsOptional()
  @IsString()
  @Length(7, 30)
  agentNumber?: string;
}

export class LogCallDto {
  @IsString()
  contactId: string;

  @IsOptional()
  @IsEnum(CallOutcome)
  outcome?: CallOutcome;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60 * 60 * 8)
  durationSeconds?: number;

  @IsOptional()
  @IsString()
  @Length(1, 5000)
  notes?: string;

  @IsOptional()
  @IsDateString()
  followUpAt?: string;
}

export class ListCallsQuery {
  @IsOptional()
  @IsString()
  contactId?: string;

  @IsOptional()
  @IsString()
  userId?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  take?: number;
}
