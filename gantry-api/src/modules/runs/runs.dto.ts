import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateChangeRunDto {
  @IsUUID()
  repoId: string;

  @IsOptional()
  @IsUUID()
  moduleId?: string;

  /** What to change, in plain words. */
  @IsString()
  @MinLength(5)
  @MaxLength(8000)
  prompt: string;

  /** Human identity making the request; used to enforce four-eyes approvals. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  requestedBy?: string;
}

export class RevisePlanDto {
  @IsString()
  @MinLength(3)
  @MaxLength(4000)
  feedback: string;
}

/** Approver identity on the approve endpoints (auth-lite). */
export class ApproveDto {
  /** User id or name; "checker" and "admin" identities can approve. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  approvedBy?: string;

  /** Required when approving your own work or using a maker identity. */
  @IsOptional()
  @IsBoolean()
  override?: boolean;

  /** Audited explanation for an override. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

/** Optional overrides for a preview environment (P4). */
export class StartPreviewDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  command?: string;

  @IsOptional()
  @IsInt()
  @Min(1024)
  @Max(65535)
  port?: number;
}
