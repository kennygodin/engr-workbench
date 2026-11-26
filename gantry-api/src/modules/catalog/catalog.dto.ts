import {
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MAX_ITEM_LENGTH } from './structured-editing.policy';

export class ActorDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  actor?: string;
}

/** Inline edits to a module's own stories and criteria (P8). */
export class UpdateModuleDto extends ActorDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(2000, { each: true })
  userStories?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(2000, { each: true })
  acceptanceCriteria?: string[];
}

/** One editable story or acceptance-criterion row (P17). */
export class CreateCatalogItemDto extends ActorDto {
  @IsString()
  @MaxLength(MAX_ITEM_LENGTH)
  text: string;
}

export class UpdateCatalogItemDto extends CreateCatalogItemDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000)
  position?: number;
}

export class UpdateFeatureDto extends ActorDto {
  @IsString()
  @MaxLength(300)
  name: string;

  @IsString()
  @MaxLength(4000)
  description: string;

  @IsArray()
  @IsString({ each: true })
  userStories: string[];
}

export class UpdateEndpointDto extends ActorDto {
  @IsString()
  @MaxLength(50)
  method: string;

  @IsString()
  @MaxLength(1000)
  path: string;

  @IsString()
  @MaxLength(4000)
  description: string;
}

export class CreateTestCaseDto extends ActorDto {
  @IsUUID()
  moduleId: string;

  @IsString()
  @MaxLength(300)
  name: string;

  @IsString()
  @MaxLength(4000)
  description: string;
}

export class UpdateTestCaseDto extends ActorDto {
  @IsString()
  @MaxLength(300)
  name: string;

  @IsString()
  @MaxLength(4000)
  description: string;
}

export class RecordTestResultDto extends ActorDto {
  @IsIn(['pass', 'fail', 'skipped'])
  status: string;

  @IsOptional()
  @IsString()
  @MaxLength(20000)
  output?: string;

  @IsOptional()
  @IsUUID()
  runId?: string;
}
