import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const ALERT_TRIGGER_VALUES = [
  'run_failed',
  'verify_failed',
  'health_down',
  'critical_finding',
  'test_failed',
  'test_regression',
  'any',
] as const;
export const ALERT_SEVERITY_VALUES = [
  'any',
  'info',
  'warning',
  'critical',
] as const;
export const ALERT_CHANNEL_VALUES = ['in_app', 'slack'] as const;

export class CreateAlertRuleDto {
  @IsString()
  @MaxLength(120)
  name: string;

  @IsIn(ALERT_TRIGGER_VALUES)
  trigger: string;

  @IsOptional()
  @IsIn(ALERT_SEVERITY_VALUES)
  severity?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  channels?: string[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1440)
  cooldownMinutes?: number;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class UpdateAlertRuleDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsIn(ALERT_TRIGGER_VALUES)
  trigger?: string;

  @IsOptional()
  @IsIn(ALERT_SEVERITY_VALUES)
  severity?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  channels?: string[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1440)
  cooldownMinutes?: number;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class ResolveAlertDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  actor?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
