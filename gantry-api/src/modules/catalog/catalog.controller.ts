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
  CreateTestCaseDto,
  RecordTestResultDto,
  UpdateEndpointDto,
  UpdateFeatureDto,
  UpdateTestCaseDto,
} from './catalog.dto';

@ApiTags('catalog')
@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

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
