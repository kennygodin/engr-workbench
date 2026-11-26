import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class AssistSecurityDto {
  @IsUUID()
  findingId: string;
}

export class IgnoreSecurityFindingDto {
  @IsOptional()
  @IsBoolean()
  ignored?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  actor?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
