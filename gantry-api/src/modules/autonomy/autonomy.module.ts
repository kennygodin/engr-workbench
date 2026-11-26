import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity';
import { RunsModule } from '../runs';
import { AutonomyController } from './autonomy.controller';
import { AutonomyService } from './autonomy.service';

/** API surface for signal recommendations and bounded autonomous fixes (P15). */
@Module({
  imports: [ActivityModule, RunsModule],
  controllers: [AutonomyController],
  providers: [AutonomyService],
  exports: [AutonomyService],
})
export class AutonomyModule {}
