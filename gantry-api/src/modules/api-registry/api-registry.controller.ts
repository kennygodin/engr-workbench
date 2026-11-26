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
import { ApiRegistryService } from './api-registry.service';
import {
  ActorDto,
  ApplySuggestionsDto,
  ClassifyEndpointDto,
  CreateProviderDto,
  UpdateProviderDto,
} from './api-registry.dto';

@ApiTags('api-registry')
@Controller()
export class ApiRegistryController {
  constructor(private readonly registry: ApiRegistryService) {}

  @Get('repos/:repoId/api-registry')
  overview(@Param('repoId', ParseUUIDPipe) repoId: string) {
    return this.registry.overview(repoId);
  }

  @Get('repos/:repoId/api-registry/suggestions')
  suggestions(@Param('repoId', ParseUUIDPipe) repoId: string) {
    return this.registry.suggestions(repoId);
  }

  @Post('repos/:repoId/api-registry/suggestions/apply')
  applySuggestions(
    @Param('repoId', ParseUUIDPipe) repoId: string,
    @Body() dto: ApplySuggestionsDto,
  ) {
    return this.registry.applySuggestions(repoId, dto);
  }

  @Post('repos/:repoId/api-registry/providers')
  createProvider(
    @Param('repoId', ParseUUIDPipe) repoId: string,
    @Body() dto: CreateProviderDto,
  ) {
    return this.registry.createProvider(repoId, dto);
  }

  @Patch('api-registry/providers/:id')
  updateProvider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProviderDto,
  ) {
    return this.registry.updateProvider(id, dto);
  }

  @Delete('api-registry/providers/:id')
  deleteProvider(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() actor: ActorDto,
  ) {
    return this.registry.deleteProvider(id, actor.actor);
  }

  @Patch('api-registry/endpoints/:id')
  classifyEndpoint(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ClassifyEndpointDto,
  ) {
    return this.registry.classifyEndpoint(id, dto);
  }
}
