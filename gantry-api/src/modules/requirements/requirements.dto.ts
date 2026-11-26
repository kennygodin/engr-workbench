import {
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class ActorDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  actor?: string;
}

export class CreateRequirementDto extends ActorDto {
  @IsOptional()
  @IsUUID()
  moduleId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  key?: string;

  @IsString()
  @MinLength(3)
  @MaxLength(300)
  title: string;

  @IsString()
  @MaxLength(20000)
  body: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  story?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(2000, { each: true })
  acceptanceCriteria?: string[];

  @IsOptional()
  @IsIn(['draft', 'approved', 'implemented'])
  status?: string;
}

export class UpdateRequirementDto extends ActorDto {
  @IsOptional()
  @IsUUID()
  moduleId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20000)
  body?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  story?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(2000, { each: true })
  acceptanceCriteria?: string[];

  @IsOptional()
  @IsIn(['draft', 'approved', 'implemented'])
  status?: string;
}

export class GenerateRequirementsDto extends ActorDto {
  @IsOptional()
  @IsIn(['requirements', 'documentation', 'both'])
  mode?: string;

  @IsOptional()
  @IsUUID()
  moduleId?: string;

  @IsOptional()
  @IsUUID()
  requirementId?: string;
}

export class CreateDocumentDto extends ActorDto {
  @IsOptional()
  @IsUUID()
  moduleId?: string;

  @IsOptional()
  @IsUUID()
  requirementId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  kind?: string;

  @IsString()
  @MinLength(3)
  @MaxLength(300)
  title: string;

  @IsString()
  @MaxLength(100000)
  content: string;
}

export class UpdateDocumentDto extends ActorDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  kind?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100000)
  content?: string;
}
