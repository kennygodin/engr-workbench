import { Transform } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  MaxLength,
} from 'class-validator';
import {
  API_KINDS,
  AUTH_TYPES,
  type ApiKind,
  type AuthType,
} from './api-registry.policy';

export class ActorDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  actor?: string;
}

/** A consumed external API: provider, auth scheme, owner and docs (P18). */
export class CreateProviderDto extends ActorDto {
  @IsString()
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  slug?: string;

  @IsOptional()
  @IsIn(AUTH_TYPES)
  auth?: AuthType;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  owner?: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && !value.trim() ? null : value,
  )
  @IsOptional()
  @IsUrl({ require_tld: false })
  @MaxLength(500)
  docsUrl?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}

export class UpdateProviderDto extends ActorDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsIn(AUTH_TYPES)
  auth?: AuthType;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  owner?: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && !value.trim() ? null : value,
  )
  @IsOptional()
  @IsUrl({ require_tld: false })
  @MaxLength(500)
  docsUrl?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}

/** Human or suggested classification of one endpoint (P18). */
export class ClassifyEndpointDto extends ActorDto {
  @IsIn(API_KINDS)
  kind: ApiKind;

  @IsOptional()
  @IsUUID()
  providerId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;
}

export class ApplySuggestionsDto extends ActorDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID(undefined, { each: true })
  endpointIds: string[];
}
