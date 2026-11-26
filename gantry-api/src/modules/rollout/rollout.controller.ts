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
import { MergeRunDto, RolloutPolicyDto } from './rollout.dto';
import { RolloutService } from './rollout.service';

@ApiTags('rollout')
@Controller()
export class RolloutController {
  constructor(private readonly rollout: RolloutService) {}

  /** Policy, approval validity, gate status and configuration blockers. */
  @Get('repos/:repoId/rollout')
  policy(@Param('repoId', ParseUUIDPipe) repoId: string) {
    return this.rollout.getPolicy(repoId);
  }

  @Patch('repos/:repoId/rollout/policy')
  configure(
    @Param('repoId', ParseUUIDPipe) repoId: string,
    @Body() dto: RolloutPolicyDto,
  ) {
    return this.rollout.configure(repoId, dto);
  }

  /** Records that the run's PR merged; the deploy and health gate run automatically. */
  @Post('runs/:runId/merge')
  merge(
    @Param('runId', ParseUUIDPipe) runId: string,
    @Body() dto: MergeRunDto,
  ) {
    return this.rollout.mergeAndRollout(runId, dto);
  }
}
