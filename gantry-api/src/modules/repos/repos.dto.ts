import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

/** Create a new GitHub repo and connect it (new-project workflow). */
export class CreateProjectDto {
  @IsString()
  @Matches(/^[\w.-]+\/[\w.-]+$/, {
    message: 'name must look like owner/name',
  })
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class ConnectRepoDto {
  /** owner/name, e.g. wayabank/kyc-service */
  @IsString()
  @Matches(/^[\w.-]+\/[\w.-]+$/, {
    message: 'fullName must look like owner/name',
  })
  fullName: string;
}

/** Run config overrides when the indexer guessed a command wrong. Null clears it. */
export class UpdateRepoDto {
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(500)
  installCommand?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(500)
  buildCommand?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(500)
  testCommand?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(500)
  deployCommand?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(100)
  deployEnvironment?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(500)
  rollbackCommand?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(2048)
  healthCheckUrl?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(500)
  healthCheckCommand?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @IsUrl({ require_tld: false, require_protocol: true })
  @MaxLength(2048)
  runtimeCheckUrl?: string | null;

  @IsOptional()
  @IsBoolean()
  runtimeCheckEnabled?: boolean;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(500)
  previewCommand?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(1024)
  @Max(65535)
  previewPort?: number | null;
}

/** Who is deploying or rolling back, plus the four-eyes override for rollbacks. */
export class DeployDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  actor?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  approvedBy?: string;

  @IsOptional()
  @IsBoolean()
  override?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
