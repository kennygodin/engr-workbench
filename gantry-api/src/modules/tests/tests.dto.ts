import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

/** Per-repo cadence for the full test suite (P14). */
export class ConfigureTestScheduleDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(43200)
  intervalMinutes?: number;

  /** Optional one-off update of the command used by both verify and scheduled runs. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(2000)
  command?: string | null;
}

export class StartTestRunDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  actor?: string;
}

/** Promotes a finished run to the repo's comparison baseline. */
export class CreateBaselineDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  actor?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
