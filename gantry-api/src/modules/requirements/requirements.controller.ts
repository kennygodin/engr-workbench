import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirementsService } from './requirements.service';
import {
  ActorDto,
  CreateDocumentDto,
  CreateRequirementDto,
  GenerateRequirementsDto,
  UpdateDocumentDto,
  UpdateRequirementDto,
} from './requirements.dto';

@ApiTags('requirements')
@Controller()
export class RequirementsController {
  constructor(private readonly requirements: RequirementsService) {}

  @Get('repos/:repoId/requirements')
  overview(@Param('repoId', ParseUUIDPipe) repoId: string) {
    return this.requirements.overview(repoId);
  }

  @Post('repos/:repoId/requirements')
  createRequirement(
    @Param('repoId', ParseUUIDPipe) repoId: string,
    @Body() dto: CreateRequirementDto,
  ) {
    return this.requirements.createRequirement(repoId, dto);
  }

  @Post('repos/:repoId/requirements/generate')
  generate(
    @Param('repoId', ParseUUIDPipe) repoId: string,
    @Body() dto: GenerateRequirementsDto,
  ) {
    return this.requirements.generate(repoId, dto);
  }

  @Patch('requirements/:id')
  updateRequirement(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRequirementDto,
  ) {
    return this.requirements.updateRequirement(id, dto);
  }

  @Delete('requirements/:id')
  deleteRequirement(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() actor: ActorDto,
  ) {
    return this.requirements.deleteRequirement(id, actor.actor);
  }

  @Get('repos/:repoId/documents')
  listDocuments(@Param('repoId', ParseUUIDPipe) repoId: string) {
    return this.requirements.listDocuments(repoId);
  }

  @Post('repos/:repoId/documents')
  createDocument(
    @Param('repoId', ParseUUIDPipe) repoId: string,
    @Body() dto: CreateDocumentDto,
  ) {
    return this.requirements.createDocument(repoId, dto);
  }

  @Post('repos/:repoId/documents/generate')
  generateDocuments(
    @Param('repoId', ParseUUIDPipe) repoId: string,
    @Body() dto: GenerateRequirementsDto,
  ) {
    return this.requirements.generate(repoId, {
      ...dto,
      mode: 'documentation',
    });
  }

  @Patch('documents/:id')
  updateDocument(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDocumentDto,
  ) {
    return this.requirements.updateDocument(id, dto);
  }

  @Delete('documents/:id')
  deleteDocument(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() actor: ActorDto,
  ) {
    return this.requirements.deleteDocument(id, actor.actor);
  }
}
