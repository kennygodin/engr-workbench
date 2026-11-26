import { Module } from '@nestjs/common';
import { AutonomyModule } from './autonomy.module';
import { AutonomyScheduler } from './autonomy.scheduler';

/** Worker-only scheduler for signal recommendations (P15). */
@Module({
  imports: [AutonomyModule],
  providers: [AutonomyScheduler],
})
export class AutonomyWorkerModule {}
