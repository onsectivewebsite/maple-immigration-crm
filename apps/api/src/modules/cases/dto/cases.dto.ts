import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';
import {
  CaseStatus,
  CaseType,
  FilingStage,
  Priority,
  RequirementStatus,
  RiskLevel,
} from '@prisma/client';

export class CreateCaseDto {
  @IsString()
  contactId: string;

  @IsEnum(CaseType)
  caseType: CaseType;

  @IsOptional()
  @IsEnum(Priority)
  priority?: Priority;

  @IsOptional()
  @IsString()
  assignedToId?: string;

  @IsOptional()
  @IsDateString()
  targetDecisionAt?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  feeQuotedCents?: number;

  @IsOptional()
  @IsBoolean()
  applyTemplate?: boolean;

  @IsOptional()
  @IsString()
  @Length(0, 2000)
  summary?: string;
}

export class UpdateCaseDto {
  @IsOptional()
  @IsEnum(CaseStatus)
  status?: CaseStatus;

  @IsOptional()
  @IsEnum(Priority)
  priority?: Priority;

  @IsOptional()
  @IsEnum(RiskLevel)
  riskLevel?: RiskLevel;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  riskFactors?: string[];

  @IsOptional()
  @IsString()
  assignedToId?: string;

  @IsOptional()
  @IsString()
  @Length(3, 40)
  applicationNumber?: string;

  @IsOptional()
  @IsDateString()
  targetDecisionAt?: string;

  @IsOptional()
  @IsDateString()
  submittedAt?: string;

  @IsOptional()
  @IsDateString()
  decisionAt?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  feeQuotedCents?: number;

  @IsOptional()
  @IsString()
  @Length(0, 4000)
  summary?: string;

  @IsOptional()
  @IsString()
  filingManagerId?: string;

  @IsOptional()
  @IsEnum(FilingStage)
  filingStage?: FilingStage;

  @IsOptional()
  @IsString()
  officeId?: string;
}

export class ListCasesQuery {
  @IsOptional()
  @IsEnum(CaseStatus)
  status?: CaseStatus;

  @IsOptional()
  @IsEnum(CaseType)
  caseType?: CaseType;

  @IsOptional()
  @IsString()
  assignedToId?: string;

  @IsOptional()
  @IsString()
  contactId?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  filingManagerId?: string;

  @IsOptional()
  @IsEnum(FilingStage)
  filingStage?: FilingStage;

  @IsOptional()
  @IsString()
  officeId?: string;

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

export class CreateDeadlineDto {
  @IsString()
  @Length(2, 160)
  title: string;

  @IsDateString()
  dueAt: string;

  @IsOptional()
  @IsString()
  @Length(0, 1000)
  description?: string;

  @IsOptional()
  @IsBoolean()
  isStatutory?: boolean;
}

export class CreateRequirementDto {
  @IsString()
  @Length(2, 160)
  name: string;

  @IsOptional()
  @IsString()
  @Length(0, 1000)
  description?: string;

  @IsOptional()
  @IsBoolean()
  required?: boolean;

  @IsOptional()
  @IsDateString()
  dueAt?: string;
}

export class UpdateRequirementDto {
  @IsOptional()
  @IsEnum(RequirementStatus)
  status?: RequirementStatus;

  @IsOptional()
  @IsString()
  documentId?: string;

  @IsOptional()
  @IsDateString()
  dueAt?: string;
}
