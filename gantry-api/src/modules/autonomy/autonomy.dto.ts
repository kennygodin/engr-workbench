import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

/** Per-repo opt-in for the bounded autonomous resolution loop (P15). */
export class ConfigureAutoFixDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class StartAutoFixDto {
  /** Auth-lite human identity requesting the fix; must differ from the approver. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  actor?: string;
}

export class RecommendationActionDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  actor?: string;
}
