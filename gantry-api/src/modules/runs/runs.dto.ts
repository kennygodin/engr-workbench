import {
  IsArray,
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { BRANCH_NAME } from '../repos/repos.dto';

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

  /** Branch to base the change on and open the PR against. Defaults to the repo's working branch. */
  @IsOptional()
  @IsString()
  @Matches(BRANCH_NAME, { message: 'baseBranch is not a valid branch name' })
  @MaxLength(250)
  baseBranch?: string;
}

/** Structured "update a function" request (P17). */
export class FunctionUpdateDto {
  @IsUUID()
  moduleId: string;

  @IsString()
  @MaxLength(300)
  symbol: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  file?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  currentBehavior?: string;

  @IsString()
  @MinLength(5)
  @MaxLength(4000)
  desiredBehavior: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(2000, { each: true })
  criteria?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(100)
  requestedBy?: string;
}

/** In-place edit of a plan while it awaits approval (P17). */
export class EditPlanDto {
  @IsObject()
  plan: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  actor?: string;
}

/** In-place edit of the review diff while it awaits approval (P17). */
export class EditDiffDto {
  @IsString()
  @MaxLength(120_000)
  diff: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  actor?: string;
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
