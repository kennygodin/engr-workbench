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
  ConfigureAutoFixDto,
  RecommendationActionDto,
  StartAutoFixDto,
} from './autonomy.dto';
import { AutonomyService } from './autonomy.service';

@ApiTags('autonomy')
@Controller()
export class AutonomyController {
  constructor(private readonly autonomy: AutonomyService) {}

  @Get('repos/:repoId/autonomy')
  overview(@Param('repoId', ParseUUIDPipe) repoId: string) {
    return this.autonomy.overview(repoId);
  }

  @Patch('repos/:repoId/autonomy')
  configure(
    @Param('repoId', ParseUUIDPipe) repoId: string,
    @Body() dto: ConfigureAutoFixDto,
  ) {
    return this.autonomy.configure(repoId, dto);
  }

  @Post('repos/:repoId/autonomy/refresh')
  refresh(@Param('repoId', ParseUUIDPipe) repoId: string) {
    return this.autonomy.refresh(repoId);
  }

  @Post('repos/:repoId/autonomy/recommendations/:id/accept')
  accept(
    @Param('repoId', ParseUUIDPipe) repoId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecommendationActionDto,
  ) {
    return this.autonomy.accept(repoId, id, dto);
  }

  @Post('repos/:repoId/autonomy/recommendations/:id/dismiss')
  dismiss(
    @Param('repoId', ParseUUIDPipe) repoId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecommendationActionDto,
  ) {
    return this.autonomy.dismiss(repoId, id, dto);
  }

  /** Starts the bounded fix; both human approvals and a distinct PR approver still apply. */
  @Post('repos/:repoId/autonomy/recommendations/:id/fix')
  startFix(
    @Param('repoId', ParseUUIDPipe) repoId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: StartAutoFixDto,
  ) {
    return this.autonomy.startFix(repoId, id, dto);
  }
}
