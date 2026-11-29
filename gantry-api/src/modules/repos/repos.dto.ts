import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

/** Conservative git branch name: no spaces, no `..`, no leading dash. */
export const BRANCH_NAME = /^(?!-)(?!.*\.\.)[\w./-]+$/;

/** Add a repo from a folder on this machine. Gantry clones from it and never edits it. */
export class AddLocalRepoDto {
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  path: string;

  /** Branch to work on. Defaults to the folder's checked-out branch. */
  @IsOptional()
  @IsString()
  @Matches(BRANCH_NAME, { message: 'branch is not a valid branch name' })
  @MaxLength(250)
  branch?: string;
}

/** Create a new GitHub repo and connect it (new-project workflow). */
export class CreateProjectDto {
  @IsString()
  @Matches(/^([\w.-]+\/)?[\w.-]+$/, {
    message: 'name must look like owner/name, or just name',
  })
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  /**
   * Start from a fixed template. The scaffold goes through the normal approval flow and
   * opens a PR. Omit it for an empty repo that is indexed as is.
   */
  @IsOptional()
  @IsIn(['frontend', 'backend'])
  type?: 'frontend' | 'backend';

  /** GitHub visibility. Defaults to private. */
  @IsOptional()
  @IsIn(['private', 'public'])
  visibility?: 'private' | 'public';

  /** Create it as a folder on this machine instead of on GitHub (no PR; the branch stays local). */
  @IsOptional()
  @IsBoolean()
  local?: boolean;
}

export class ConnectRepoDto {
  /** owner/name, e.g. wayabank/kyc-service */
  @IsString()
  @Matches(/^[\w.-]+\/[\w.-]+$/, {
    message: 'fullName must look like owner/name',
  })
  fullName: string;

  /** Branch to clone, index and open PRs against. Defaults to GitHub's default branch. */
  @IsOptional()
  @IsString()
  @Matches(BRANCH_NAME, { message: 'branch is not a valid branch name' })
  @MaxLength(250)
  branch?: string;
}

/** Run config overrides when the indexer guessed a command wrong. Null clears it. */
export class UpdateRepoDto {
  /** Switching the working branch re-indexes the repo on it. */
  @IsOptional()
  @IsString()
  @Matches(BRANCH_NAME, { message: 'workingBranch is not a valid branch name' })
  @MaxLength(250)
  workingBranch?: string;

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
