import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  CreateBaselineDto,
  ConfigureTestScheduleDto,
  StartTestRunDto,
} from './tests.dto';
import { TestsService } from './tests.service';

@ApiTags('tests')
@Controller()
export class TestsController {
  constructor(private readonly tests: TestsService) {}

  /** Schedule, run history, baseline and the latest regression diff. */
  @Get('repos/:repoId/tests')
  overview(@Param('repoId', ParseUUIDPipe) repoId: string) {
    return this.tests.overview(repoId);
  }

  @Get('repos/:repoId/tests/:runId')
  run(
    @Param('repoId', ParseUUIDPipe) repoId: string,
    @Param('runId', ParseUUIDPipe) runId: string,
  ) {
    return this.tests.getRun(repoId, runId);
  }

  @Patch('repos/:repoId/tests/schedule')
  configure(
    @Param('repoId', ParseUUIDPipe) repoId: string,
    @Body() dto: ConfigureTestScheduleDto,
  ) {
    return this.tests.configure(repoId, dto);
  }

  @Post('repos/:repoId/tests/run')
  start(
    @Param('repoId', ParseUUIDPipe) repoId: string,
    @Body() dto: StartTestRunDto,
  ) {
    return this.tests.start(repoId, dto);
  }

  @Post('repos/:repoId/tests/:runId/baseline')
  acceptBaseline(
    @Param('repoId', ParseUUIDPipe) repoId: string,
    @Param('runId', ParseUUIDPipe) runId: string,
    @Body() dto: CreateBaselineDto,
  ) {
    return this.tests.acceptBaseline(repoId, runId, dto);
  }
}
