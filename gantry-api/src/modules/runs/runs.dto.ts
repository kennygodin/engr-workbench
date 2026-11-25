import {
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
}

export class RevisePlanDto {
  @IsString()
  @MinLength(3)
  @MaxLength(4000)
  feedback: string;
}

/** Approver's user id on approve endpoints (auth-lite). */
export class ApproveDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  approvedBy?: string;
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
