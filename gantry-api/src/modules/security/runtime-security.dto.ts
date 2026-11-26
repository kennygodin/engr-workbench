import { IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';

export class StartRuntimeCheckDto {
  /** Overrides the repo's configured runtime/health URL for this one check. */
  @IsOptional()
  @IsString()
  @IsUrl({ require_tld: false, require_protocol: true })
  @MaxLength(2048)
  targetUrl?: string;
}
