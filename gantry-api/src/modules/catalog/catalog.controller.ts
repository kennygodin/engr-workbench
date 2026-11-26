import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CatalogService } from './catalog.service';
import {
  ActorDto,
  CreateCatalogItemDto,
  CreateTestCaseDto,
  RecordTestResultDto,
  UpdateCatalogItemDto,
  UpdateEndpointDto,
  UpdateFeatureDto,
  UpdateModuleDto,
  UpdateTestCaseDto,
} from './catalog.dto';

@ApiTags('catalog')
@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  /** Inline edit of a module's own user stories / acceptance criteria (P8). */
  @Patch('modules/:id')
  updateModule(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateModuleDto,
  ) {
    return this.catalog.updateModule(id, dto);
  }

  /** Editable first-class story rows (P17). */
  @Get('modules/:id/stories')
  listStories(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.listCatalogItems(id, 'story');
  }

  @Post('modules/:id/stories')
  createStory(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateCatalogItemDto,
  ) {
    return this.catalog.createCatalogItem(id, 'story', dto);
  }

  @Patch('stories/:id')
  updateStory(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCatalogItemDto,
  ) {
    return this.catalog.updateCatalogItem(id, 'story', dto);
  }

  @Delete('stories/:id')
  deleteStory(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() actor: ActorDto,
  ) {
    return this.catalog.deleteCatalogItem(id, 'story', actor.actor);
  }

  /** Editable first-class acceptance-criterion rows (P17). */
  @Get('modules/:id/criteria')
  listCriteria(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.listCatalogItems(id, 'criterion');
  }

  @Post('modules/:id/criteria')
  createCriterion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateCatalogItemDto,
  ) {
    return this.catalog.createCatalogItem(id, 'criterion', dto);
  }

  @Patch('criteria/:id')
  updateCriterion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCatalogItemDto,
  ) {
    return this.catalog.updateCatalogItem(id, 'criterion', dto);
  }

  @Delete('criteria/:id')
  deleteCriterion(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() actor: ActorDto,
  ) {
    return this.catalog.deleteCatalogItem(id, 'criterion', actor.actor);
  }

  @Get('modules/:id/versions')
  listVersions(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.listVersions(id);
  }

  @Get('modules/:id/versions/diff')
  diffVersions(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('from', ParseIntPipe) from: number,
    @Query('to', ParseIntPipe) to: number,
  ) {
    return this.catalog.diffVersions(id, from, to);
  }

  @Post('modules/:id/rebuild')
  rebuildModule(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() actor: ActorDto,
  ) {
    return this.catalog.rebuildModule(id, actor.actor);
  }

  @Post('features/:id/rebuild')
  rebuildFeature(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() actor: ActorDto,
  ) {
    return this.catalog.rebuildFeature(id, actor.actor);
  }

  @Patch('features/:id')
  updateFeature(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFeatureDto,
  ) {
    return this.catalog.updateFeature(id, dto);
  }

  @Patch('endpoints/:id')
  updateEndpoint(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEndpointDto,
  ) {
    return this.catalog.updateEndpoint(id, dto);
  }

  @Post('test-cases')
  createTestCase(@Body() dto: CreateTestCaseDto) {
    return this.catalog.createTestCase(dto);
  }

  @Patch('test-cases/:id')
  updateTestCase(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTestCaseDto,
  ) {
    return this.catalog.updateTestCase(id, dto);
  }

  @Delete('test-cases/:id')
  deleteTestCase(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() actor: ActorDto,
  ) {
    return this.catalog.deleteTestCase(id, actor.actor);
  }

  @Post('test-cases/:id/results')
  recordResult(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordTestResultDto,
  ) {
    return this.catalog.recordResult(id, dto);
  }

  @Get('repos/:repoId/activity')
  activity(
    @Param('repoId', ParseUUIDPipe) repoId: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
  ) {
    return this.catalog.listActivity(repoId, limit);
  }
}
