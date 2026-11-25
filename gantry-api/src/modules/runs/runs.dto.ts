import {
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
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
