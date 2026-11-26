import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';

/** Per-repo automated rollout policy (P13). */
export class RolloutPolicyDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  actor?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(100)
  environment?: string | null;

  @IsOptional()
  @IsBoolean()
  healthGate?: boolean;

  @IsOptional()
  @IsBoolean()
  autoRollback?: boolean;

  /** Name or id of the checker/admin identity recorded as the approver. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(100)
  approvedBy?: string | null;
}

/** Records that a person (or an external system) merged the linked PR. */
export class MergeRunDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  actor?: string;
}
